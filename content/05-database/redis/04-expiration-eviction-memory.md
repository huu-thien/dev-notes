---
title: "Expiration, eviction và bộ nhớ"
status: done
---

# Expiration, eviction và bộ nhớ

> [!summary] Tóm tắt 30 giây
> - **Expiration**: key có TTL tự biến mất. **Eviction**: Redis chủ động xoá key khi chạm `maxmemory`. Hai chuyện khác nhau.
> - Key hết hạn được xoá **lười** (khi truy cập) và **chủ động** (lấy mẫu định kỳ).
> - Mặc định `maxmemory-policy` là `noeviction`: đầy thì lệnh ghi bị lỗi `OOM`. Làm cache thì đổi sang `allkeys-lru` hoặc `allkeys-lfu`.

## Mục lục

- [1. Đặt và xem TTL](#1-đặt-và-xem-ttl)
- [2. Redis xoá key hết hạn như thế nào](#2-redis-xoá-key-hết-hạn-như-thế-nào)
- [3. Eviction](#3-eviction)
- [4. Bộ nhớ](#4-bộ-nhớ)
- [5. Mỗi key tốn bao nhiêu](#5-mỗi-key-tốn-bao-nhiêu)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)
- [8. Tham khảo](#8-tham-khảo)

## 1. Đặt và xem TTL

```text
> EXPIRE user:1 100
(integer) 1
> TTL user:1
(integer) 100
> TTL page:views
(integer) -1
> TTL nokey
(integer) -2
> PERSIST user:1
(integer) 1
> TTL user:1
(integer) -1
> EXPIRE user:1 50 NX
(integer) 1
> EXPIRE user:1 10 GT
(integer) 0
> EXPIRE user:1 10 LT
(integer) 1
```

| Kết quả `TTL` | Nghĩa |
|---|---|
| `-2` | key không tồn tại |
| `-1` | tồn tại, không có TTL |
| `n ≥ 0` | còn n giây (`PTTL` tính mili giây) |

Cờ của `EXPIRE` (từ 7.0): `NX` chỉ khi chưa có TTL, `XX` chỉ khi đã có, `GT` chỉ khi dài hơn, `LT` chỉ khi ngắn hơn. Key không TTL được coi là TTL vô hạn khi so `GT`/`LT`.

### 1.1. Lệnh nào giữ, lệnh nào xoá TTL

| Lệnh | TTL |
|---|---|
| `SET` (không `KEEPTTL`), `GETSET` | **bị xoá** |
| `INCR`, `HSET`, `LPUSH`, `SADD`, `ZADD`, `APPEND` | giữ nguyên |
| `DEL`, `UNLINK` | mất cùng key |
| `RENAME` | TTL đi theo key nguồn |
| `PERSIST` | xoá TTL |

### 1.2. TTL cho phần tử bên trong

- Hash field: `HEXPIRE`, `HPEXPIRE`, `HTTL`, `HPERSIST` (từ 7.4).
- Set member: `SEXPIRE`, `STTL` (từ 8.12, chưa chạy).
- List, Sorted Set, Stream: không có TTL theo phần tử. Mô phỏng bằng Sorted Set với score là thời điểm hết hạn rồi `ZREMRANGEBYSCORE`.

## 2. Redis xoá key hết hạn như thế nào

```mermaid
flowchart TD
    A["Client truy cập key"] --> B{"Đã hết hạn?"}
    B -- có --> C["Xoá, trả về nil (passive)"]
    B -- không --> D["Trả giá trị"]
    E["Chu kỳ nền (hz lần mỗi giây)"] --> F["Lấy mẫu key có TTL, xoá key hết hạn"]
    F --> G{"Tỉ lệ hết hạn trong mẫu còn cao?"}
    G -- có --> F
    G -- không --> H["Dừng tới chu kỳ sau"]
```

Hệ quả:

- Key hết hạn có thể **còn chiếm RAM** một thời gian.
- Rất nhiều key hết hạn cùng thời điểm làm chu kỳ active expire tốn CPU, latency tăng: thêm jitter.
- Trên replica, việc xoá do primary quyết định: primary gửi `DEL`/`UNLINK` xuống. Replica không tự xoá nhưng khi đọc vẫn trả như đã hết hạn.
- **Keyspace notification** `expired` chỉ phát khi Redis thực sự xoá key, không đúng thời điểm TTL về 0, và gửi qua Pub/Sub nên có thể mất. Đừng dùng làm bộ hẹn giờ tin cậy.

```text
CONFIG SET notify-keyspace-events Ex
SUBSCRIBE __keyevent@0__:expired
```

## 3. Eviction

Kích hoạt khi một lệnh cần thêm bộ nhớ mà `used_memory` đã vượt `maxmemory`.

| Policy | Chọn trong | Tiêu chí |
|---|---|---|
| `noeviction` (mặc định) | | không xoá, lệnh ghi trả lỗi |
| `allkeys-lru` | mọi key | lâu không **truy cập** nhất |
| `allkeys-lfu` | mọi key | ít được truy cập nhất |
| `allkeys-lrm` (từ 8.6) | mọi key | lâu không **bị sửa** nhất |
| `allkeys-random` | mọi key | ngẫu nhiên |
| `volatile-lru` / `lfu` / `lrm` / `random` | key **có TTL** | như trên |
| `volatile-ttl` | key có TTL | TTL còn lại ngắn nhất |

Nhóm `volatile-*` mà không key nào có TTL thì hành xử như `noeviction`.

Chọn nhanh:

| Vai trò của instance | Policy |
|---|---|
| Cache thuần | `allkeys-lru` (hoặc `allkeys-lfu` nếu có nhóm key nóng ổn định và hay bị quét một lần) |
| Vừa cache vừa dữ liệu cần giữ | `volatile-lru`, nhưng tốt hơn là tách 2 instance |
| Queue, lock, session quan trọng | `noeviction` và cảnh báo bộ nhớ |

```text
maxmemory 2gb
maxmemory-policy allkeys-lfu
maxmemory-samples 5
```

**Từ 8.12**: `BLESS SET key NO-EVICT` cấm evict một key cụ thể (chưa chạy).

### 3.1. LRU và LFU là xấp xỉ

Redis không giữ danh sách LRU đầy đủ. Nó lấy ngẫu nhiên `maxmemory-samples` key và bỏ ứng viên tệ nhất (có giữ một pool ứng viên). Tăng sample thì sát LRU thật hơn, tốn CPU hơn.

LFU dùng bộ đếm xác suất 8 bit (tăng theo log, giảm dần theo thời gian), chỉnh bằng `lfu-log-factor` (10) và `lfu-decay-time` (1 phút). Lệnh `OBJECT FREQ` chỉ dùng được khi đang bật LFU:

```text
> OBJECT FREQ orders
(error) ERR An LFU maxmemory policy is not selected, access frequency not tracked. ...
```

## 4. Bộ nhớ

```text
redis-cli INFO memory
redis-cli MEMORY USAGE orders
redis-cli MEMORY STATS
redis-cli --bigkeys
redis-cli --memkeys
```

| Số liệu | Ý nghĩa |
|---|---|
| `used_memory` | Redis đã cấp phát |
| `used_memory_rss` | OS đang cấp cho process |
| `mem_fragmentation_ratio` | rss / used. Cao (trên ~1.5 với dataset lớn) là phân mảnh, dưới 1 là đang swap |
| `evicted_keys`, `expired_keys` | số key bị evict / hết hạn |

Nguyên tắc:

- Đặt `maxmemory` thấp hơn RAM máy: cần chỗ cho copy-on-write khi `fork`, replication backlog, buffer client (các buffer này không tính vào phần so với `maxmemory` để evict).
- `activedefrag yes` giúp giảm phân mảnh (mặc định tắt).
- Tắt swap hoặc đặt `vm.swappiness` thấp. Linux nên đặt `vm.overcommit_memory = 1` để `fork` không thất bại.

Tiết kiệm bộ nhớ: key ngắn gọn, gom field nhỏ vào Hash (listpack), dùng số nguyên, nén value lớn ở app, luôn có TTL, dùng Bitmap/HyperLogLog khi hợp.

## 5. Mỗi key tốn bao nhiêu

```text
> SET session:1 abc
OK
> MEMORY USAGE session:1
(integer) 64
> HSET obj:1 a 1 b 2
(integer) 2
> MEMORY USAGE obj:1
(integer) 72
```

Value 3 byte nhưng key tốn hàng chục byte vì overhead của key, object và allocator. Một triệu key nhỏ riêng lẻ tốn hơn nhiều so với gom vào các Hash nhỏ (mỗi Hash dưới ngưỡng listpack):

```js
const bucket = `u:${Math.floor(userId / 100)}`;
await redis.hSet(bucket, String(userId % 100), value);
```

Đổi lại: TTL theo key áp cho cả bucket (cần TTL theo field thì dùng `HEXPIRE`), và code khó đọc hơn. Chỉ làm khi đã đo thấy bộ nhớ là vấn đề.

### 5.1. Lập kế hoạch dung lượng

1. Nạp mẫu 10.000 bản ghi thật, đọc chênh lệch `used_memory`.
2. Nhân lên theo số bản ghi dự kiến.
3. Cộng dư cho replication backlog, client buffer, copy-on-write khi `fork`, phân mảnh.
4. Đặt `maxmemory` và cảnh báo ở khoảng 80%.

## 6. Lỗi thường gặp

- ❌ Dùng Redis làm cache mà để `maxmemory 0` → ✅ đặt trần và policy.
- ❌ Để `noeviction` cho cache → lỗi `OOM command not allowed when used memory > 'maxmemory'`.
- ❌ `volatile-lru` nhưng quên đặt TTL → ✅ đặt TTL hoặc dùng `allkeys-*`.
- ❌ `SET` ghi đè làm mất TTL, key sống mãi → ✅ `KEEPTTL` hoặc truyền lại TTL.
- ❌ Đặt TTL giống hệt cho cả mẻ nạp → ✅ jitter.

## 7. Câu hỏi phỏng vấn

> [!question]- Key có TTL 10s, sau 10s có chắc bộ nhớ được trả lại không?
> Đọc sẽ không còn thấy, nhưng bộ nhớ chỉ được trả khi Redis thực sự xoá (truy cập tới, hoặc chu kỳ active expire bốc trúng).

> [!question]- Expiration khác eviction?
> Expiration theo TTL do người ghi đặt. Eviction do thiếu bộ nhớ, theo policy, có thể xoá cả key chưa hết hạn.

> [!question]- LRU với LFU chọn cái nào?
> LRU dễ bị một đợt quét (đọc mọi key một lần) đẩy key nóng ra. LFU giữ key hay dùng tốt hơn, nhưng thích nghi chậm hơn khi mẫu truy cập đổi.

## 8. Tham khảo

- [EXPIRE](https://redis.io/docs/latest/commands/expire/)
- [Key eviction](https://redis.io/docs/latest/develop/reference/eviction/)
- [Memory optimization](https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/memory-optimization/)

---

← Bài trước: [Kiểu dữ liệu và lệnh Redis](03-data-types.md) · Bài tiếp: [Distributed lock và rate limiting](05-distributed-lock-rate-limit.md) →
