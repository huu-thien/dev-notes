---
title: "ElastiCache và các database chuyên dụng"
status: done
---

# ElastiCache và các database chuyên dụng

> [!summary] Tóm tắt 30 giây
> - **ElastiCache** (Valkey, Redis OSS, Memcached): cache trong RAM, độ trễ dưới mili giây.
> - **MemoryDB**: tương thích Valkey/Redis nhưng **bền vững**, dùng làm database chính.
> - **DAX**: cache riêng cho DynamoDB, gần như không sửa code.
> - Chọn theo mô hình dữ liệu: document là **DocumentDB**, wide-column (Cassandra) là **Keyspaces**, graph là **Neptune**, data warehouse là **Redshift**.
> - **QLDB** đã ngừng hẳn (31/07/2025), Timestream for LiveAnalytics không nhận khách mới.

## Mục lục

- [1. Vì sao cần cache](#1-vì-sao-cần-cache)
- [2. ElastiCache](#2-elasticache)
- [3. MemoryDB và DAX](#3-memorydb-và-dax)
- [4. DocumentDB](#4-documentdb)
- [5. Keyspaces, Neptune, Timestream](#5-keyspaces-neptune-timestream)
- [6. Redshift và OpenSearch](#6-redshift-và-opensearch)
- [7. Bảng chọn nhanh](#7-bảng-chọn-nhanh)
- [8. Tình huống thiết kế](#8-tình-huống-thiết-kế)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Vì sao cần cache

Đọc lặp cùng một dữ liệu từ database làm tốn CPU, I/O và kết nối. Cache giữ kết quả trong RAM.

```mermaid
sequenceDiagram
    participant A as App
    participant C as ElastiCache
    participant D as Database
    A->>C: GET product:42
    alt Hit
        C-->>A: dữ liệu
    else Miss
        C-->>A: null
        A->>D: SELECT
        D-->>A: row
        A->>C: SET product:42 EX 300
    end
```

## 2. ElastiCache

| | Valkey / Redis OSS | Memcached |
|---|---|---|
| Cấu trúc dữ liệu | string, hash, list, set, sorted set, stream | key-value đơn giản |
| Replication, Multi-AZ failover | có | không |
| Snapshot, restore | có | chỉ ở bản serverless |
| Đa luồng | hạn chế | có |
| Pub/sub, transaction, script | có | không |

AWS khuyến khích **Valkey** (fork mã nguồn mở của Redis, giá thấp hơn trên ElastiCache).

- **Serverless**: không chọn node, tự scale, nhiều AZ.
- **Node-based**: **cluster mode disabled** (1 shard, tối đa 5 replica) hoặc **enabled** (nhiều shard, chia key theo hash slot).
- **Global Datastore**: replicate sang region khác để đọc gần và làm DR.
- Bảo mật: trong VPC, security group, mã hoá at rest và in transit, **RBAC** hoặc IAM authentication.

### 2.1 Chiến lược cache

| Chiến lược | Cách làm | Được | Mất |
|---|---|---|---|
| Cache-aside (lazy loading) | đọc miss thì nạp | chỉ cache thứ được dùng | miss đầu chậm, dữ liệu có thể cũ |
| Write-through | ghi DB thì ghi cache | cache luôn mới | ghi chậm hơn, cache thứ không ai đọc |
| TTL | tự hết hạn | giới hạn độ cũ | chọn TTL khó |

```js
export async function getProduct(id) {
  const key = `product:${id}`;
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit);
  const row = await db.products.findById(id);
  const ttl = 300 + Math.floor(Math.random() * 60); // jitter chống hết hạn đồng loạt
  await redis.set(key, JSON.stringify(row), 'EX', ttl);
  return row;
}
```

Use case đề thi: cache query đọc nhiều, **session store** cho web tầng stateless, leaderboard (sorted set), rate limit, pub/sub. Xem [Redis](../../../05-database/redis/02-redis-overview.md) để hiểu engine.

## 3. MemoryDB và DAX

| | ElastiCache | MemoryDB | DAX |
|---|---|---|---|
| Vai trò | cache | database bền vững | cache cho DynamoDB |
| Độ bền | có thể mất dữ liệu khi failover | transaction log nhiều AZ | cache |
| Đọc | sub-millisecond | microsecond | microsecond |
| Sửa code | có (logic cache) | dùng như Redis | ít, đổi client |

MemoryDB có **Multi-Region** ghi nhiều nơi. DAX chỉ tăng tốc eventually consistent read, không giúp workload ghi nhiều. Chi tiết DynamoDB ở [05](./05-dynamodb.md).

## 4. DocumentDB

Document database **tương thích API MongoDB**, storage tách compute, 6 bản sao qua 3 AZ, tối đa 15 read replica. Có **global cluster** và **serverless**. Chọn khi app đang dùng MongoDB muốn dịch vụ được quản lý. Lưu ý chỉ tương thích một phần API: kiểm tra tính năng trước khi migrate.

## 5. Keyspaces, Neptune, Timestream

| Dịch vụ | Mô hình | Dấu hiệu trong đề |
|---|---|---|
| **Amazon Keyspaces** | wide-column, tương thích Cassandra (CQL), serverless, on-demand hoặc provisioned, multi-region | "đang chạy Apache Cassandra" |
| **Amazon Neptune** | graph (Gremlin, openCypher, SPARQL), tối đa 15 replica, có serverless và global database. **Neptune Analytics** cho phân tích graph trong RAM | mạng xã hội, gợi ý, phát hiện gian lận theo quan hệ |
| **Timestream for InfluxDB** | time series | IoT, metric theo thời gian |

Đã ngừng: **QLDB** (ledger, hết hỗ trợ 31/07/2025, hướng chuyển thường là Aurora PostgreSQL). **Timestream for LiveAnalytics** ngừng nhận khách mới.

## 6. Redshift và OpenSearch

- **Redshift** là data warehouse cột cho phân tích (OLAP), không phải OLTP. Chi tiết ở [18](./18-analytics-and-streaming.md).
- **OpenSearch** cho full-text search, phân tích log, vector search. Thường nạp dữ liệu từ DynamoDB Streams, Firehose, hoặc zero-ETL.

## 7. Bảng chọn nhanh

| Yêu cầu | Chọn |
|---|---|
| Giảm tải đọc RDS, session | ElastiCache |
| Đọc DynamoDB độ trễ microsecond | DAX |
| Redis làm nguồn dữ liệu chính, không được mất | MemoryDB |
| MongoDB | DocumentDB |
| Cassandra | Keyspaces |
| Quan hệ nhiều bước | Neptune |
| Tìm kiếm văn bản | OpenSearch |
| Báo cáo trên TB dữ liệu | Redshift |
| SQL giao dịch | [RDS, Aurora](./04-rds-aurora.md) |
| Key-value quy mô lớn, serverless | [DynamoDB](./05-dynamodb.md) |

## 8. Tình huống thiết kế

### Trang sản phẩm đọc nhiều làm RDS quá tải

1. Đo trước: query nào tốn nhất (Database Insights). Thiếu index thì sửa index.
2. Đọc lặp lại cùng dữ liệu: thêm ElastiCache kiểu cache-aside, TTL vài phút.
3. Query đa dạng, ít lặp: **read replica** hợp hơn cache.
4. Nội dung giống nhau cho mọi người: cache ngay ở [CloudFront](./12-cloudfront.md).

### Bảng xếp hạng thời gian thực

```bash
ZINCRBY leaderboard:2026-12 50 user:42
ZREVRANGE leaderboard:2026-12 0 9 WITHSCORES
ZREVRANK leaderboard:2026-12 user:42
```

Sorted set cho top N và thứ hạng mà không phải `ORDER BY` trên bảng lớn.

### Rate limit cửa sổ cố định

```js
export async function allow(userId, limit = 100) {
  const key = `rl:${userId}:${Math.floor(Date.now() / 60_000)}`;
  const [[, count]] = await redis.multi().incr(key).expire(key, 60).exec();
  return count <= limit;
}
```

### Ứng dụng dùng nhiều database (polyglot)

```mermaid
flowchart LR
    APP[Ứng dụng thương mại] --> AU[(Aurora: đơn hàng)]
    APP --> DDB[(DynamoDB: giỏ hàng)]
    APP --> EC[(ElastiCache: cache, session)]
    APP --> OS[(OpenSearch: tìm kiếm)]
    APP --> NE[(Neptune: gợi ý)]
```

Mỗi database thêm vào là thêm một thứ phải backup, giám sát, đồng bộ. Chỉ thêm khi có mẫu truy cập mà database hiện tại không đáp ứng được.

## 9. Lỗi thường gặp

- ❌ Coi cache là nguồn sự thật duy nhất. ✅ Phải dựng lại được từ database, hoặc dùng MemoryDB.
- ❌ Không TTL, không invalidation. ✅ Xoá key khi ghi, cộng TTL.
- ❌ Nhiều key hết hạn cùng lúc (cache stampede). ✅ TTL jitter, khoá khi nạp lại.
- ❌ Chọn Memcached khi cần failover. ✅ Valkey có replica Multi-AZ.
- ❌ Dùng Neptune hay Redshift cho CRUD thường. ✅ RDS hoặc DynamoDB.
- ❌ Đề xuất QLDB cho ledger. ✅ Dịch vụ đã ngừng.

## 10. Câu hỏi phỏng vấn

> [!question]- Đưa session ra khỏi EC2 thì chọn gì?
> ElastiCache (nhanh, TTL) hoặc DynamoDB (bền, serverless, TTL). Nhờ vậy instance stateless, ALB không cần sticky session.

> [!question]- Invalidate cache thế nào khi ghi?
> Phổ biến: ghi DB trước, rồi xoá key. Vẫn có cửa sổ race nhỏ, chấp nhận bằng TTL ngắn hoặc dùng stream thay đổi của DB để invalidate.

> [!question]- Hot key làm một shard quá tải?
> Thêm read replica, cache cục bộ trong process, hoặc tách key thành nhiều bản.

## Tham khảo

- [ElastiCache User Guide](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.html)
- [MemoryDB Developer Guide](https://docs.aws.amazon.com/memorydb/latest/devguide/what-is-memorydb.html)
- [DocumentDB Developer Guide](https://docs.aws.amazon.com/documentdb/latest/developerguide/what-is.html)
- [Neptune User Guide](https://docs.aws.amazon.com/neptune/latest/userguide/intro.html)
- [Keyspaces Developer Guide](https://docs.aws.amazon.com/keyspaces/latest/devguide/what-is-keyspaces.html)

---

← [15. ECS, EKS, Fargate](./15-ecs-eks-fargate.md) · [17. Bảo mật và định danh](./17-security-identity-services.md) →
