---
title: "Replica set và sharding"
status: done
---

# Replica set và sharding

> [!summary] Tóm tắt 30 giây
> - **Replica set**: một primary nhận ghi, secondary sao chép qua **oplog**, tự bầu primary mới. Cho HA.
> - **Sharding**: chia collection theo **shard key** ra nhiều replica set, qua `mongos`. Cho scale ngang.
> - Shard key quyết định tất cả: cardinality cao, phân bố đều, xuất hiện trong query, không tăng đơn điệu.

## Mục lục

- [1. Replica set](#1-replica-set)
- [2. Sharding](#2-sharding)
- [3. Bầu chọn và rollback](#3-bầu-chọn-và-rollback)
- [4. Cửa sổ oplog](#4-cửa-sổ-oplog)
- [5. Targeted và scatter-gather](#5-targeted-và-scatter-gather)
- [6. Vận hành sharded cluster](#6-vận-hành-sharded-cluster)
- [7. Khi nào shard](#7-khi-nào-shard)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [10. Tham khảo](#10-tham-khảo)

## 1. Replica set

```mermaid
flowchart LR
    App["Driver"] --> P["Primary"]
    P -- oplog --> S1["Secondary"]
    P -- oplog --> S2["Secondary"]
    S1 -. heartbeat .- S2
```

- Tối đa 50 thành viên, 7 thành viên có quyền vote. Nên số lẻ, tối thiểu 3 node chứa dữ liệu.
- **Oplog** là capped collection `local.oplog.rs` ghi các thay đổi idempotent. Secondary kéo về và áp dụng.
- Primary mất liên lạc quá `electionTimeoutMillis` (10 giây) thì bầu lại. Trong lúc bầu không ghi được.
- Thành viên đặc biệt: priority 0, hidden, delayed (phòng lỗi người dùng), **arbiter** (chỉ vote, không dữ liệu, nên tránh).
- Replication lag lớn hơn cửa sổ oplog thì secondary phải initial sync lại.

```js
rs.initiate({ _id: "rs0", members: [
  { _id: 0, host: "mongo1:27017" }, { _id: 1, host: "mongo2:27017" }, { _id: 2, host: "mongo3:27017" }
] })
rs.status()
rs.printReplicationInfo()            // cửa sổ oplog
rs.printSecondaryReplicationInfo()   // lag
rs.stepDown()
```

Ghi chỉ trên secondary đã bị ngắt kết nối có thể bị **rollback** nếu chưa được majority xác nhận.

## 2. Sharding

```mermaid
flowchart TB
    A["App"] --> R["mongos"]
    R --> C["Config server replica set"]
    R --> S1["Shard 1 (replica set)"]
    R --> S2["Shard 2 (replica set)"]
    R --> S3["Shard 3 (replica set)"]
```

Dữ liệu chia thành **range (chunk)** theo giá trị shard key, mỗi range nằm trên một shard. **Balancer** di chuyển range khi chênh lệch dữ liệu giữa shard vượt ngưỡng (3 × kích thước range, mặc định 128 MB nên là 384 MB).

```js
sh.shardCollection("shop.orders", { customerId: 1, _id: 1 })   // ranged
sh.shardCollection("shop.events", { deviceId: "hashed" })      // hashed
sh.status()
db.orders.getShardDistribution()
```

| | Ranged | Hashed |
|---|---|---|
| Range query theo key | chỉ tới shard liên quan | broadcast |
| Key tăng đơn điệu | dồn vào một shard | trải đều |

Sharded cluster từ 8.0 có thể dùng **config shard** (config server kiêm shard).

### 2.1. Chọn shard key

| Tiêu chí | Vì sao |
|---|---|
| Cardinality cao | số giá trị giới hạn số range và số shard hữu ích |
| Tần suất đều | giá trị quá phổ biến tạo **jumbo chunk** không chia được |
| Không tăng đơn điệu | timestamp/ObjectId dồn ghi vào một chỗ |
| Có trong query chính | query thiếu key phải **scatter-gather** mọi shard |

Ví dụ: `{ customerId: 1, createdAt: 1 }` tốt cho SaaS nhiều khách đều nhau. `{ status: 1 }` rất tệ.

Ràng buộc: unique index trên sharded collection phải có shard key làm tiền tố (trừ `_id`, vốn chỉ unique trong từng shard nếu không phải shard key). Index shard key không thể là multikey, text, geo, partial.

### 2.2. Đổi shard key và di chuyển collection

```js
db.adminCommand({ reshardCollection: "shop.orders", key: { region: 1, customerId: 1 } })        // từ 5.0
db.adminCommand({ refineCollectionShardKey: "shop.orders", key: { customerId: 1, _id: 1, createdAt: 1 } })
db.adminCommand({ analyzeShardKey: "shop.orders", key: { customerId: 1 } })                    // từ 7.0
```

Từ 8.0 có thể `moveCollection` (chuyển collection chưa shard sang shard khác) và `unshardCollection`. Resharding tốn I/O và dung lượng tạm.

`zone` gắn dải key với shard (ví dụ giữ dữ liệu theo vùng địa lý).

## 3. Bầu chọn và rollback

```mermaid
sequenceDiagram
    participant P as Primary cũ
    participant S1 as Secondary 1
    participant S2 as Secondary 2
    Note over P: mất mạng
    S1->>S2: xin vote (term mới)
    S2-->>S1: đồng ý
    Note over S1: thành primary mới
    Note over P: quay lại, thấy term cao hơn
    P->>P: hạ xuống secondary, rollback các ghi chưa được majority
```

Giao thức bầu chọn dựa trên Raft. Node phía thiểu số khi phân mảnh tự hạ xuống secondary. Dữ liệu bị rollback được ghi ra thư mục `rollback` để khôi phục tay.

## 4. Cửa sổ oplog

Oplog có kích thước hữu hạn. Cửa sổ = khoảng thời gian giữa entry cũ nhất và mới nhất. Nó phải dài hơn thời gian bảo trì một node và thời gian dừng tối đa của consumer change stream.

```js
db.adminCommand({ replSetResizeOplog: 1, size: 16000 })     // MB
db.adminCommand({ replSetResizeOplog: 1, minRetentionHours: 24 })
```

## 5. Targeted và scatter-gather

Với shard key `{ customerId: 1, createdAt: 1 }`:

| Query | Định tuyến |
|---|---|
| `{ customerId: 5 }` | một shard (hoặc ít) |
| `{ customerId: 5, createdAt: { $gte: d } }` | một shard |
| `{ createdAt: { $gte: d } }` | mọi shard |
| `{ _id: x }` | mọi shard |

`explain` cho biết: `SINGLE_SHARD` hay `SHARD_MERGE`.

## 6. Vận hành sharded cluster

- Backup phải nhất quán **giữa các shard** (dùng công cụ backup hỗ trợ sharded).
- `sh.getBalancerState()`, `sh.stopBalancer()`, đặt balancing window vào giờ thấp điểm.
- Thêm shard không tức thì: dữ liệu di chuyển dần, tốn I/O.
- Tạo index trên mọi shard và theo dõi lệch dữ liệu bằng `getShardDistribution()`.

## 7. Khi nào shard

Trước khi shard: tối ưu index/schema, tăng RAM và đĩa (scale dọc), archive dữ liệu cũ. Shard khi dataset hoặc working set, throughput ghi vượt một replica set. Sharding tăng nhiều độ phức tạp vận hành.

## 8. Lỗi thường gặp

- ❌ Shard key `_id` ObjectId dạng ranged.
- ❌ Key cardinality thấp (`country`, `status`).
- ❌ App kết nối thẳng vào shard thay vì `mongos`.
- ❌ PSA rồi mất một secondary: write `majority` bị treo.
- ❌ Coi replica là backup: lệnh xoá cũng được sao chép.

## 9. Câu hỏi phỏng vấn

> [!question]- Primary chết thì sao?
> Secondary đủ điều kiện ứng cử, đa số vote chọn primary mới trong vài giây. Driver phát hiện và chuyển, retryable write thử lại.

> [!question]- Replica set khác sharding?
> Replica: bản sao cùng dữ liệu (HA). Sharding: mỗi shard một phần dữ liệu (scale). Mỗi shard vẫn là replica set.

> [!question]- Shard key tốt là gì?
> Cardinality cao, không lệch, không đơn điệu, có trong query.

## 10. Tham khảo

- [Replication](https://www.mongodb.com/docs/manual/replication/)
- [Sharding](https://www.mongodb.com/docs/manual/sharding/)
- [Choose a shard key](https://www.mongodb.com/docs/manual/core/sharding-choose-a-shard-key/)
- [Balancer](https://www.mongodb.com/docs/manual/core/sharding-balancer-administration/)

---

← Bài trước: [Transaction, read concern, write concern](06-transactions-consistency.md) · Bài tiếp: [Change streams, Search và Vector Search](08-change-streams-search-vector.md) →
