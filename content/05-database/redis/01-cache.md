---
title: "Caching với Redis: chiến lược, invalidation và các sự cố"
status: done
---

# Caching với Redis: chiến lược, invalidation và các sự cố

> [!summary] Tóm tắt 30 giây
> - **Cache** là bản sao tạm của dữ liệu, đặt gần nơi dùng hơn để giảm latency và giảm tải cho nguồn gốc (DB, API).
> - Mặc định nên dùng **cache-aside**: đọc cache, miss thì đọc DB rồi ghi cache kèm TTL. Khi ghi: **cập nhật DB trước, rồi xoá key**.
> - Cache không bao giờ tự nhất quán tuyệt đối với DB. TTL là lưới an toàn bắt buộc.
> - Ba sự cố kinh điển: **stampede** (một key nóng hết hạn), **penetration** (hỏi thứ không tồn tại), **avalanche** (rất nhiều key hết hạn cùng lúc hoặc Redis sập).

## Mục lục

- [1. Cache nằm ở đâu](#1-cache-nằm-ở-đâu)
- [2. Các chiến lược đọc và ghi](#2-các-chiến-lược-đọc-và-ghi)
- [3. Invalidation và tính nhất quán](#3-invalidation-và-tính-nhất-quán)
- [4. Stampede, penetration, avalanche](#4-stampede-penetration-avalanche)
- [5. Hot key và big key](#5-hot-key-và-big-key)
- [6. Đo lường](#6-đo-lường)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [9. Tham khảo](#9-tham-khảo)

## 1. Cache nằm ở đâu

```mermaid
flowchart LR
    B["Browser cache"] --> C["CDN"] --> R["Reverse proxy"] --> A["App: in-process cache"] --> X["Redis: distributed cache"] --> D["Database: buffer cache"]
```

| Tầng | Latency điển hình | Dùng chung giữa các instance | Ghi chú |
|---|---|---|---|
| CPU cache | nanosecond | không | phần cứng quản lý |
| In-process (Map, LRU trong app) | dưới microsecond | không | nhanh nhất ở tầng app, mỗi instance một bản, khó invalidate |
| Redis / Valkey | dưới millisecond trong cùng mạng | có | tốn một network round trip |
| Database | millisecond trở lên | có | nguồn sự thật |

Các con số chỉ là bậc độ lớn, phải đo trên hệ thống thật.

Chỉ cache khi dữ liệu **đọc nhiều hơn ghi**, chấp nhận được việc cũ trong một khoảng thời gian, và việc tính/đọc lại đắt. Query 1 ms chạy vài lần mỗi phút thì cache chỉ thêm độ phức tạp.

## 2. Các chiến lược đọc và ghi

### 2.1. Cache-aside (lazy loading)

Ứng dụng tự điều khiển cả cache lẫn DB.

```mermaid
sequenceDiagram
    participant App
    participant Redis
    participant DB
    App->>Redis: GET product:42
    Redis-->>App: (nil)
    App->>DB: SELECT ... WHERE id = 42
    DB-->>App: row
    App->>Redis: SET product:42 json EX 300
    App-->>App: trả kết quả
```

```js
import { createClient } from 'redis';
const redis = createClient();
redis.on('error', console.error);
await redis.connect();

async function getProduct(id) {
  const key = `product:v1:${id}`;
  const cached = await redis.get(key);
  if (cached !== null) return JSON.parse(cached);

  const row = await db.products.findById(id);          // hàm của bạn
  if (row) {
    const ttl = 300 + Math.floor(Math.random() * 60);  // jitter
    await redis.set(key, JSON.stringify(row), { expiration: { type: 'EX', value: ttl } });
  }
  return row;
}

async function updateProduct(id, data) {
  await db.products.update(id, data);                  // 1. DB trước
  await redis.del(`product:v1:${id}`);                 // 2. xoá cache
}
```

Ưu điểm: chỉ cache thứ được đọc, Redis chết thì vẫn đọc được DB (nếu code bắt lỗi). Nhược điểm: miss đầu tiên chậm, logic cache nằm trong ứng dụng.

> [!note] Cache không được làm sập request
> Bọc thao tác cache bằng `try/catch` và đặt timeout ngắn. Cache là tối ưu: lỗi cache nên dẫn tới đọc DB (kèm giới hạn đồng thời để DB không bị dồn), không phải lỗi 500.

### 2.2. Read-through

Ứng dụng chỉ nói chuyện với lớp cache, lớp đó **tự nạp từ DB** khi miss (thư viện hoặc proxy có "loader"). Hành vi dữ liệu giống cache-aside, khác ở chỗ logic nạp được gom một chỗ. Redis tự nó không biết DB của bạn, nên read-through phải do thư viện hoặc sản phẩm phía ngoài cung cấp.

### 2.3. Write-through

Mỗi lần ghi, lớp cache ghi xuống DB **đồng bộ** rồi mới báo thành công, đồng thời giữ bản mới trong cache.

- Đọc ngay sau ghi trúng cache và thấy bản mới.
- Ghi chậm hơn (hai nơi). Cache cả dữ liệu có thể không bao giờ đọc.
- Không phải transaction: nếu một trong hai bước lỗi, hai nơi vẫn lệch nhau. Cần TTL và cách sửa.

### 2.4. Write-around

Ghi thẳng DB, bỏ qua cache (thường kèm `DEL` key cũ). Cache được nạp ở lần đọc sau. Hợp với dữ liệu ghi nhiều nhưng ít đọc lại ngay.

### 2.5. Write-back (write-behind)

Ghi vào cache rồi trả lời ngay, một worker gom lại ghi xuống DB sau.

- Ghi rất nhanh, gộp được nhiều lần cập nhật (ví dụ đếm lượt xem).
- **Có thể mất dữ liệu** nếu Redis crash trước khi flush. DB luôn trễ.
- Phải xử lý thứ tự, retry, idempotency.

```js
// đếm lượt xem: ghi Redis, mỗi phút đẩy xuống DB
await redis.hIncrBy('views:pending', String(postId), 1);

async function flush() {
  if (!(await redis.exists('views:pending'))) return;
  await redis.rename('views:pending', 'views:flushing');   // tách mẻ, ghi mới đi vào key mới
  const batch = await redis.hGetAll('views:flushing');
  await db.posts.addViews(batch);                          // phải idempotent nếu có retry
  await redis.del('views:flushing');
}
```

Đoạn trên giả sử chỉ có **một** worker flush và mẻ trước đã xử lý xong. Nếu `views:flushing` còn sót do lỗi, phải xử lý nó trước khi `RENAME` (vì `RENAME` ghi đè key đích).

### 2.6. So sánh

| Chiến lược | Ai ghi DB | Độ tươi | Tốc độ ghi | Rủi ro | Dùng khi |
|---|---|---|---|---|---|
| Cache-aside | app | cũ tối đa TTL nếu invalidate hụt | bình thường | race giữa đọc và ghi | mặc định, đọc nhiều |
| Read-through | (chỉ đọc) | như cache-aside | bình thường | phụ thuộc thư viện | muốn gom logic nạp |
| Write-through | lớp cache, đồng bộ | tốt | chậm hơn | hai nơi lệch khi lỗi | đọc ngay sau ghi |
| Write-around | app | miss sau mỗi lần ghi | nhanh | miss đầu | ghi nhiều, ít đọc lại |
| Write-back | worker, bất đồng bộ | DB trễ | nhanh nhất | mất dữ liệu | counter, metric |

Chiến lược đọc và ghi ghép được với nhau, ví dụ cache-aside để đọc + write-around để ghi là cặp phổ biến nhất.

## 3. Invalidation và tính nhất quán

### 3.1. Vì sao xoá key thay vì cập nhật

Nếu hai request cùng ghi, thứ tự ghi DB và thứ tự ghi cache có thể ngược nhau, để lại giá trị cũ trong cache **vô thời hạn**. `DEL` thì tệ nhất chỉ gây thêm một lần miss.

### 3.2. Vì sao DB trước, xoá sau

```mermaid
sequenceDiagram
    participant W as Writer
    participant Redis
    participant DB
    participant R as Reader
    W->>Redis: DEL key (xoá trước, SAI)
    R->>Redis: GET key: miss
    R->>DB: đọc giá trị CŨ
    R->>Redis: SET key = CŨ
    W->>DB: UPDATE giá trị mới
```

Xoá trước để lộ một cửa sổ rộng (bằng thời gian ghi DB). Ghi DB trước rồi xoá thu hẹp cửa sổ lại nhiều, nhưng vẫn còn một race hiếm: reader đọc DB **trước** khi writer commit, rồi `SET` **sau** khi writer đã `DEL`.

Các cách giảm tiếp, theo mức đầu tư:

| Cách | Ý tưởng | Đánh đổi |
|---|---|---|
| TTL | dữ liệu cũ tự hết | đơn giản nhất, luôn nên có |
| Delayed double delete | `DEL`, rồi `DEL` lần nữa sau vài trăm ms | chỉ giảm xác suất |
| Version trong value | chỉ ghi cache nếu version mới hơn (Lua) | cần cột version |
| CDC / outbox | đọc WAL/binlog/change stream rồi xoá cache | tin cậy hơn khi `DEL` bị lỗi, thêm hạ tầng |

```lua
-- chỉ ghi nếu version mới hơn. KEYS[1]=key ARGV[1]=version ARGV[2]=json ARGV[3]=ttl
local cur = tonumber(redis.call("HGET", KEYS[1], "v") or "-1")
if tonumber(ARGV[1]) <= cur then return 0 end
redis.call("HSET", KEYS[1], "v", ARGV[1], "data", ARGV[2])
redis.call("EXPIRE", KEYS[1], ARGV[3])
return 1
```

Cách này chỉ chặn được race nếu writer **ghi version mới vào cache** (hoặc để lại "tombstone" mang version) thay vì `DEL` trơn, vì sau `DEL` không còn version nào để so.

Nếu nghiệp vụ không chấp nhận dữ liệu cũ (số dư, tồn kho lúc trừ), **đọc thẳng DB trong transaction**, đừng dựa vào cache.

### 3.3. Đặt tên key và đổi schema

- Dạng `app:entity:v1:{id}`. Đổi cấu trúc JSON thì tăng `v1` → `v2`, key cũ tự hết hạn.
- Cache theo nhóm (danh sách, trang tìm kiếm): đưa số thế hệ vào key `list:products:g{n}:page:1`. Muốn huỷ cả nhóm thì `INCR list:products:gen`. Không dùng `KEYS pattern` để tìm mà xoá.

## 4. Stampede, penetration, avalanche

| Sự cố | Nguyên nhân | Triệu chứng | Phòng |
|---|---|---|---|
| **Stampede** (breakdown, dogpile) | một key **nóng** hết hạn, hàng nghìn request cùng miss | DB nhận một đợt query giống hệt nhau | single-flight, lock, refresh sớm |
| **Penetration** | hỏi key **không tồn tại** ở cả cache lẫn DB | miss liên tục, thường do bot quét id | cache giá trị rỗng, validate, Bloom filter |
| **Avalanche** | **nhiều key** hết hạn cùng lúc, hoặc Redis sập | DB quá tải toàn diện | jitter TTL, HA, circuit breaker, giới hạn đồng thời |

### 4.1. Chống stampede

**Single-flight trong một process**: các request cùng key dùng chung một Promise.

```js
const inflight = new Map();
function singleFlight(key, fn) {
  if (!inflight.has(key)) {
    inflight.set(key, fn().finally(() => inflight.delete(key)));
  }
  return inflight.get(key);
}
// getProductOnce = id => singleFlight(`p:${id}`, () => getProduct(id))
```

Với N instance thì DB nhận tối đa N query, thường đã đủ tốt. Muốn chặt hơn thì dùng **lock trong Redis** (chi tiết ở [05-distributed-lock-rate-limit.md](05-distributed-lock-rate-limit.md)):

```js
async function getWithLock(key, loader, ttl = 300, retries = 50) {
  const hit = await redis.get(key);
  if (hit !== null) return JSON.parse(hit);

  const token = crypto.randomUUID();
  const locked = await redis.set(`lock:${key}`, token, {
    condition: 'NX', expiration: { type: 'PX', value: 5000 },
  });
  if (!locked) {
    if (retries === 0) throw new Error('cache busy');
    await new Promise(r => setTimeout(r, 50));
    return getWithLock(key, loader, ttl, retries - 1);
  }
  try {
    const again = await redis.get(key);              // double-check
    if (again !== null) return JSON.parse(again);
    const value = await loader();
    await redis.set(key, JSON.stringify(value), { expiration: { type: 'EX', value: ttl } });
    return value;
  } finally {
    await redis.eval(
      `if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) end return 0`,
      { keys: [`lock:${key}`], arguments: [token] },
    );
  }
}
```

**Stale-while-revalidate (logical expiry)**: lưu `{ data, softExpireAt }` với TTL vật lý dài hơn. Quá `softExpireAt` thì trả bản cũ ngay và chỉ một request (giữ lock) làm mới ở nền. Người dùng không phải chờ.

**Refresh sớm ngẫu nhiên (XFetch)**: mỗi lần đọc, với xác suất tăng dần khi gần hết hạn, một request tự tính lại trước khi key thật sự hết hạn.

### 4.2. Chống penetration

```js
const NULL_MARK = '__null__';
const v = await redis.get(key);
if (v === NULL_MARK) return null;
// ... sau khi DB trả về không có:
await redis.set(key, NULL_MARK, { expiration: { type: 'EX', value: 30 } });  // TTL ngắn
```

- Validate input trước (id âm, sai định dạng thì từ chối luôn).
- Rate limit theo IP/user.
- **Bloom filter** chứa các id tồn tại: trả lời "chắc chắn không có" hoặc "có thể có". Redis 8 tích hợp sẵn (`BF.RESERVE`, `BF.ADD`, `BF.EXISTS`). Bản 7.x cần module RedisBloom.
- Nhớ xoá mark khi bản ghi được tạo.

### 4.3. Chống avalanche

- TTL = base + random.
- Redis chạy có replica + Sentinel/Cluster.
- Circuit breaker và giới hạn số query đồng thời xuống DB, có fallback (dữ liệu cũ, trang rút gọn).
- Sau khi flush hoặc restart, **warm-up** key nóng trước khi nhận traffic.

## 5. Hot key và big key

- **Hot key**: một key chiếm phần lớn traffic, làm một shard quá tải. Xử lý: thêm cache in-process TTL ngắn (vài giây), nhân bản key `k:1..k:N` rồi đọc ngẫu nhiên, hoặc đọc từ replica. Tìm bằng `redis-cli --hotkeys` (cần policy LFU) hoặc lệnh `HOTKEYS` (từ 8.6).
- **Big key**: value lớn (chuỗi nhiều MB, collection hàng triệu phần tử) làm lệnh chạy lâu và nghẽn thread chính. Tìm bằng `redis-cli --bigkeys` / `--memkeys`. Chia nhỏ, đọc bằng `HSCAN`/`SSCAN`/`ZSCAN`, xoá bằng `UNLINK` thay cho `DEL`.

**Client-side caching**: Redis (từ 6) có thể theo dõi key client đã đọc và gửi thông báo invalidate (`CLIENT TRACKING`, cần RESP3 hoặc kết nối redirect), cho phép giữ cache in-process mà vẫn được báo khi dữ liệu đổi.

## 6. Đo lường

```text
redis-cli INFO stats | grep -E "keyspace_hits|keyspace_misses|evicted_keys|expired_keys"
hit ratio = hits / (hits + misses)
```

`keyspace_hits/misses` tính trên toàn instance. Muốn biết theo từng loại dữ liệu thì đếm trong ứng dụng. Theo dõi thêm: `used_memory`, latency p99, số query xuống DB.

## 7. Lỗi thường gặp

- ❌ `SET` không kèm TTL cho dữ liệu cache → ✅ luôn có TTL, kể cả khi đã invalidate chủ động.
- ❌ `SET key value` lại một key đang có TTL (TTL bị xoá) → ✅ truyền lại `EX` hoặc dùng `KEEPTTL`.
- ❌ Xoá cache trước khi ghi DB → ✅ ghi DB, commit, rồi mới `DEL`.
- ❌ `DEL` cache bên trong transaction DB chưa commit → ✅ `DEL` sau commit.
- ❌ Cache dữ liệu theo user bằng key không có userId → ✅ key phải chứa mọi thứ làm kết quả khác đi (user, tenant, locale, quyền).
- ❌ Coi Redis là nơi duy nhất giữ dữ liệu khi chưa cấu hình persistence.

## 8. Câu hỏi phỏng vấn

> [!question]- Cache-aside khi ghi thì nên cập nhật hay xoá cache?
> Xoá. Cập nhật dễ để lại giá trị cũ khi hai writer chạy xen kẽ. Thứ tự: commit DB rồi `DEL`, kèm TTL.

> [!question]- DB đã cập nhật nhưng DEL cache bị lỗi thì sao?
> Cache cũ tới khi hết TTL. Muốn chắc hơn: ghi sự kiện vào outbox trong cùng transaction, hoặc dùng CDC, rồi worker retry việc xoá.

> [!question]- Phân biệt stampede, penetration, avalanche?
> Stampede: một key nóng hết hạn. Penetration: key không tồn tại nên luôn lọt xuống DB. Avalanche: nhiều key hết hạn hoặc cache sập cùng lúc.

> [!question]- Làm sao đảm bảo cache và DB nhất quán tuyệt đối?
> Với hai hệ thống độc lập và không có distributed transaction thì không đảm bảo được ở mức cache-aside. Chỉ thu hẹp cửa sổ (TTL, version, CDC). Chỗ cần đúng tuyệt đối thì không đọc từ cache.

> [!question]- Write-back nguy hiểm ở đâu?
> Dữ liệu chỉ nằm trong RAM cho tới khi flush. Redis crash hoặc failover (replication bất đồng bộ) làm mất phần chưa ghi.

## 9. Tham khảo

- [Redis: client-side caching](https://redis.io/docs/latest/develop/reference/client-side-caching/)
- [Redis: key eviction](https://redis.io/docs/latest/develop/reference/eviction/)
- [AWS: caching strategies](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html)

---

Bài tiếp: [Redis: kiến trúc, phiên bản, license và Valkey](02-redis-overview.md) →
