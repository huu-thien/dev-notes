---
title: "Sentinel và Redis Cluster"
status: done
---

# Sentinel và Redis Cluster

> [!summary] Tóm tắt 30 giây
> - **Sentinel**: giám sát và **failover tự động** cho mô hình một primary + replica. Không chia dữ liệu.
> - **Cluster**: chia dữ liệu thành **16384 hash slot** trên nhiều primary, mỗi primary có replica, failover tích hợp.
> - Lệnh nhiều key trong Cluster chỉ chạy khi các key **cùng slot**: dùng hash tag `{...}`.

## Mục lục

- [1. Chọn mô hình](#1-chọn-mô-hình)
- [2. Sentinel](#2-sentinel)
- [3. Cluster](#3-cluster)
- [4. Lệnh đa key trong Cluster](#4-lệnh-đa-key-trong-cluster)
- [5. Hỏi Sentinel](#5-hỏi-sentinel)
- [6. Thêm, bớt node Cluster](#6-thêm-bớt-node-cluster)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [9. Tham khảo](#9-tham-khảo)
- [10. Ghi chú kiểm chứng](#10-ghi-chú-kiểm-chứng)

## 1. Chọn mô hình

| | Standalone | Replica + Sentinel | Cluster |
|---|---|---|---|
| HA tự động | không | có | có |
| Scale ghi / dung lượng | không | không | có |
| Lệnh đa key | đầy đủ | đầy đủ | chỉ cùng slot |
| Số database | 16 | 16 | 1 (Redis) |
| Độ phức tạp | thấp | vừa | cao |

## 2. Sentinel

```mermaid
flowchart TB
    S1["Sentinel 1"] --- S2["Sentinel 2"] --- S3["Sentinel 3"]
    S1 -.giám sát.-> P["Primary"]
    S2 -.-> P
    S3 -.-> P
    P --> R1["Replica 1"]
    P --> R2["Replica 2"]
    App["Client"] -- "hỏi primary là ai" --> S1
    App --> P
```

```text
sentinel monitor mymaster 10.0.0.10 6379 2
sentinel down-after-milliseconds mymaster 5000
sentinel failover-timeout mymaster 60000
sentinel parallel-syncs mymaster 1
```

(Địa chỉ là ví dụ.) Số `2` là **quorum**: cần 2 sentinel đồng ý primary chết để đánh dấu `objectively down`. Để thực sự failover còn cần **đa số** sentinel bầu một leader. Vì vậy chạy ít nhất 3 sentinel trên 3 máy/zone độc lập.

Quy trình: một sentinel thấy không phản hồi (SDOWN) → đủ quorum (ODOWN) → bầu leader → chọn replica (theo `replica-priority`, offset) → promote → cấu hình lại các replica còn lại → báo client.

Client phải **hỗ trợ Sentinel**, không trỏ thẳng IP primary:

```js
import { createSentinel } from 'redis';
const client = await createSentinel({
  name: 'mymaster',
  sentinelRootNodes: [{ host: 'sentinel-1', port: 26379 }],
}).on('error', console.error).connect();
```

## 3. Cluster

### 3.1. Hash slot

```text
slot = CRC16(key) mod 16384
```

Nếu key có `{...}` không rỗng, chỉ phần trong ngoặc đầu tiên được hash:

| Key | Slot |
|---|---|
| `foo` | 12182 |
| `user:{42}:cart` | 8000 |
| `user:{42}:profile` | 8000 |
| `user:42:cart` | 12984 |
| `{}x` | 10595 (ngoặc rỗng: hash cả key) |

Giá trị trên tính bằng CRC16 (XMODEM). Trên cluster thật kiểm tra bằng `CLUSTER KEYSLOT` (instance standalone trả lỗi cluster support disabled).

❌ Gắn mọi key vào cùng một tag → một shard gánh tất cả. ✅ Tag theo đơn vị nhỏ (userId, orderId).

### 3.2. MOVED và ASK

```mermaid
sequenceDiagram
    participant C as Client
    participant A as Node A
    participant B as Node B
    C->>A: GET user:42:cart
    A-->>C: -MOVED 12984 node-b:6379
    C->>B: GET user:42:cart
    B-->>C: value
```

- `MOVED`: slot thuộc node khác, client cập nhật bảng slot.
- `ASK`: slot đang di chuyển, hỏi node kia một lần (kèm `ASKING`), chưa cập nhật bảng.

Client cluster-aware xử lý tự động. Thử tay bằng `redis-cli -c`.

### 3.3. Failover và độ an toàn

- Node trao đổi qua **cluster bus** (mặc định port dữ liệu + 10000) bằng gossip.
- Primary không phản hồi quá `cluster-node-timeout` (15000 ms) và đa số primary xác nhận thì replica được bầu lên.
- `cluster-require-full-coverage yes` (mặc định): thiếu slot nào thì cả cluster ngừng phục vụ.
- Phía thiểu số khi phân mảnh ngừng nhận ghi sau node timeout, các ghi trong cửa sổ đó có thể mất.
- Tối thiểu 3 primary, khuyến nghị mỗi primary 1 replica.

```text
redis-cli --cluster create n1:6379 n2:6379 n3:6379 n4:6379 n5:6379 n6:6379 --cluster-replicas 1
redis-cli --cluster reshard n1:6379
redis-cli -c -p 6379 CLUSTER SHARDS
```

Từ 8.4 có **atomic slot migration** (`CLUSTER MIGRATION`), di chuyển slot không cần giai đoạn `ASK` theo từng key. Từ 8.10 `redis-cli --cluster reshard` dùng cơ chế này.

```js
import { createCluster } from 'redis';
const cluster = await createCluster({
  rootNodes: [{ url: 'redis://n1:6379' }, { url: 'redis://n2:6379' }],
}).on('error', console.error).connect();
```

`SCAN` và `KEYS` chỉ thấy key của **một node**: phải duyệt từng primary.

## 4. Lệnh đa key trong Cluster

```text
MGET user:{42}:cart user:{42}:profile    # cùng slot 8000: chạy được
MGET user:1:name user:2:name             # khác slot: (error) CROSSSLOT
```

Cách xử lý:

- Hash tag cho các key cần thao tác cùng nhau.
- Để client tách theo slot và chạy song song (không còn atomic).
- Đổi mô hình: gom vào một Hash.

Lua và `MULTI` cũng chịu ràng buộc cùng slot. Pub/Sub thường lan toàn cluster, dùng sharded Pub/Sub để giảm lưu lượng bus.

## 5. Hỏi Sentinel

```text
redis-cli -p 26379 SENTINEL get-master-addr-by-name mymaster
redis-cli -p 26379 SENTINEL replicas mymaster
redis-cli -p 26379 SENTINEL ckquorum mymaster
redis-cli -p 26379 SENTINEL failover mymaster    # ép failover để diễn tập
```

Diễn tập failover trước khi tin vào nó: đo thời gian gián đoạn, xem client có tự nối lại và có mất ghi không.

## 6. Thêm, bớt node Cluster

```text
redis-cli --cluster add-node new:6379 n1:6379
redis-cli --cluster add-node new2:6379 n1:6379 --cluster-slave
redis-cli --cluster rebalance n1:6379 --cluster-use-empty-masters
redis-cli --cluster del-node n1:6379 <node-id>      # node phải hết slot
redis-cli --cluster check n1:6379
```

Primary mới thêm chưa giữ slot nào cho tới khi reshard/rebalance.

## 7. Lỗi thường gặp

- ❌ 2 sentinel: mất một cái là không còn đa số.
- ❌ Đặt primary và replica cùng một máy.
- ❌ `MGET`/`MULTI`/Lua trên key khác slot → `CROSSSLOT`.
- ❌ Chạy sau NAT/Docker mà không cấu hình `announce-ip`: client nhận địa chỉ không tới được.
- ❌ Nghĩ Cluster tự chia big key: một key luôn nằm trọn trên một node.

## 8. Câu hỏi phỏng vấn

> [!question]- Vì sao 16384 slot chứ không hash thẳng theo số node?
> Slot là lớp trung gian: thêm node chỉ cần chuyển một số slot, không phải phân lại mọi key.

> [!question]- Sentinel khác Cluster?
> Sentinel chỉ lo HA cho một dataset. Cluster vừa sharding vừa HA.

> [!question]- Redis Cluster có strong consistency không?
> Không. Replication bất đồng bộ, có thể mất ghi khi failover hoặc phân mảnh.

## 9. Tham khảo

- [Sentinel](https://redis.io/docs/latest/operate/oss_and_stack/management/sentinel/)
- [Scale with Redis Cluster](https://redis.io/docs/latest/operate/oss_and_stack/management/scaling/)
- [Cluster specification](https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/)

## 10. Ghi chú kiểm chứng

Sentinel và Cluster chưa được dựng để chạy thử, nội dung dựa trên tài liệu chính thức. Riêng bảng slot được tính lại bằng CRC16.

---

← Bài trước: [Persistence và replication](08-persistence-replication.md) · Bài tiếp: [Redis với Node.js và vận hành](10-nodejs-client-operations.md) →
