---
title: "ElastiCache và các database chuyên dụng"
status: done
---

# ElastiCache và các database chuyên dụng

> [!summary]
> Cache đánh đổi tính đúng để lấy tốc độ: bạn chấp nhận dữ liệu cũ trong một khoảng thời gian. Vì vậy câu hỏi đầu tiên không phải "Redis hay Memcached" mà là "dữ liệu này cũ bao lâu thì vẫn chấp nhận được, và khi cache mất thì database có chịu nổi không". Nửa sau của bài nói về các database được làm cho một kiểu dữ liệu cụ thể.

## Mục lục

- [Khi nào cache có ích](#khi-nào-cache-có-ích)
- [Giữ cache đúng](#giữ-cache-đúng)
- [ElastiCache](#elasticache)
- [MemoryDB và DAX](#memorydb-và-dax)
- [Database theo kiểu dữ liệu](#database-theo-kiểu-dữ-liệu)
- [Bảng chọn nhanh](#bảng-chọn-nhanh)
- [Tình huống thiết kế](#tình-huống-thiết-kế)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Khi nào cache có ích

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

Cache hiệu quả khi cùng một thứ được đọc lặp lại nhiều lần giữa hai lần đổi. Tỉ lệ trúng cho thấy điều đó rõ hơn cảm giác. Cache trả lời trong 1 ms, database trong 50 ms:

| Tỉ lệ trúng | Latency trung bình | Tải còn lại trên database |
|---|---|---|
| 50% | 26 ms | 50% |
| 90% | 6 ms | 10% |
| 99% | 1,5 ms | 1% |

Nhìn cột cuối theo chiều ngược lại. Hệ thống quen chạy với tỉ lệ trúng 99% nghĩa là database chỉ được chuẩn bị cho **1% tải**. Cache khởi động lại rỗng là database nhận gấp 100 lần. Vì vậy phải biết trước database chịu được bao nhiêu khi không có cache, và có cách nạp ấm hoặc giới hạn tải.

Trước khi thêm cache, kiểm tra xem truy vấn chậm có phải chỉ thiếu index không. Sửa index không để lại hệ thống nào phải vận hành thêm.

## Giữ cache đúng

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

### Vì sao xoá key thay vì ghi giá trị mới

Hai request cùng sửa một sản phẩm. Request A ghi database trước, B ghi sau. Nhưng do mạng, B cập nhật cache trước rồi A ghi đè. Database có giá trị của B, cache có giá trị của A, và sai cho tới hết TTL. **Xoá key** thì thứ tự không quan trọng, lần đọc sau sẽ lấy bản đúng từ database.

Ghi database trước, xoá cache sau. Làm ngược lại thì giữa hai bước có người đọc, nạp lại giá trị cũ vào cache. Cách đúng vẫn còn khe hở rất hẹp, và lệnh xoá cũng có thể thất bại, nên TTL luôn phải có như lưới an toàn.

### Khi cache tự gây sự cố

**Stampede.** Key trang chủ hết hạn, 5.000 request cùng thấy miss và cùng chạy một truy vấn nặng. Giải bằng khoá để một request nạp còn các request khác chờ hoặc dùng bản cũ, hoặc làm mới trước khi hết hạn. Nhiều key nạp cùng lúc thì hết hạn cùng lúc, nên cộng thêm một khoảng ngẫu nhiên vào TTL.

**Hỏi thứ không tồn tại.** Bot quét `product:999999` liên tục, lần nào cũng miss và xuống database. Cache luôn kết quả "không có" với TTL ngắn.

**Hot key.** Một sản phẩm viral dồn hết vào một shard. Thêm shard không giúp, vì key đó vẫn nằm ở một nơi. Dùng thêm một cache nhỏ trong RAM của ứng dụng với TTL một hai giây.

**Cache chết làm ứng dụng chết.** Client chờ kết nối 10 giây rồi mới báo lỗi, thread cạn dần. Đặt timeout vài chục mili giây và coi lỗi cache như một lần miss, *với điều kiện* database chịu được.

## ElastiCache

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

Valkey và Redis thực thi lệnh trên **một luồng**. Lệnh `KEYS *` trên 10 triệu key chặn mọi client khác trong nhiều giây. Dùng `SCAN`, và tránh giữ hash hay set hàng triệu phần tử rồi lấy hết một lần.

Replica nhận dữ liệu bất đồng bộ. Failover có thể mất những lần ghi cuối, nên khoá phân tán hoặc bộ đếm tiền không nên chỉ dựa vào ElastiCache.

Khi đầy bộ nhớ, **eviction policy** quyết định. Mặc định `volatile-lru` chỉ xoá key *có TTL*. Quên đặt TTL thì không có gì để xoá, và lệnh ghi bắt đầu lỗi `OOM`. Cache thuần nên dùng `allkeys-lru`. Theo dõi `Evictions` và `DatabaseMemoryUsagePercentage`, và chừa khoảng 25% bộ nhớ cho snapshot và replication.

Bật **cluster mode** thì key chia theo hash slot, và thao tác nhiều key chỉ chạy khi chúng cùng slot. Ép cùng slot bằng hash tag: `{user:42}:cart` và `{user:42}:profile`.

Kiến thức về engine: [Redis](../../../05-database/redis/02-redis-overview.md).

## MemoryDB và DAX

| | ElastiCache | MemoryDB | DAX |
|---|---|---|---|
| Vai trò | cache | database bền vững | cache cho DynamoDB |
| Độ bền | có thể mất dữ liệu khi failover | transaction log nhiều AZ | cache |
| Đọc | sub-millisecond | microsecond | microsecond |
| Sửa code | có (logic cache) | dùng như Redis | ít, đổi client |

MemoryDB ghi mọi thay đổi vào transaction log trải nhiều AZ trước khi trả lời, nên ghi chậm hơn ElastiCache (vài mili giây) mà không mất dữ liệu. Chọn nó khi cấu trúc dữ liệu kiểu Redis *chính là* database. Nếu dữ liệu dựng lại được từ nơi khác thì ElastiCache rẻ hơn. DAX xem ở [bài DynamoDB](./05-dynamodb.md#dax).

## Database theo kiểu dữ liệu

PostgreSQL làm được JSON, tìm kiếm văn bản, đồ thị đơn giản, time series ở quy mô vừa. Mỗi database mới là thêm một thứ phải backup, giám sát, nâng cấp, và phải *đồng bộ* với nguồn chính. Chỉ tách ra khi đã đo được rằng cái đang có không đáp ứng nổi.

### DocumentDB

Document database **tương thích API MongoDB**, storage tách compute, 6 bản sao qua 3 AZ, tối đa 15 read replica. Có **global cluster** và **serverless**. Chọn khi app đang dùng MongoDB muốn dịch vụ được quản lý. Lưu ý chỉ tương thích một phần API: kiểm tra tính năng trước khi migrate.

Nó là một engine riêng nói giao thức MongoDB, xây trên tầng lưu trữ kiểu Aurora, không phải MongoDB được AWS chạy hộ. Các toán tử aggregation và loại index mới có thể thiếu. Chạy công cụ kiểm tra tương thích trên code thật trước khi hứa hẹn thời gian.

### Keyspaces, Neptune, Timestream

| Dịch vụ | Mô hình | Dấu hiệu trong đề |
|---|---|---|
| **Amazon Keyspaces** | wide-column, tương thích Cassandra (CQL), serverless, on-demand hoặc provisioned, multi-region | "đang chạy Apache Cassandra" |
| **Amazon Neptune** | graph (Gremlin, openCypher, SPARQL), tối đa 15 replica, có serverless và global database. **Neptune Analytics** cho phân tích graph trong RAM | mạng xã hội, gợi ý, phát hiện gian lận theo quan hệ |
| **Timestream for InfluxDB** | time series | IoT, metric theo thời gian |

Đã ngừng: **QLDB** (ledger, hết hỗ trợ 31/07/2025, hướng chuyển thường là Aurora PostgreSQL). **Timestream for LiveAnalytics** ngừng nhận khách mới.

Database đồ thị đáng dùng khi truy vấn đi qua **nhiều bước quan hệ với độ sâu không biết trước**: "tài khoản nào dùng chung thiết bị với người dùng chung thẻ với tài khoản này". Trong SQL mỗi bước là một lần self-join, và chi phí tăng theo cấp số nhân. Quan hệ một hai bước thì JOIN là đủ.

### Redshift và OpenSearch

- **Redshift** là data warehouse cột cho phân tích (OLAP), không phải OLTP. Chi tiết ở [18](./18-analytics-and-streaming.md).
- **OpenSearch** cho full-text search, phân tích log, vector search. Thường nạp dữ liệu từ DynamoDB Streams, Firehose, hoặc zero-ETL.

OpenSearch không nên là nơi lưu chính. Coi nó là một index dựng lại được từ database, đồng bộ qua change stream, và chấp nhận trễ khoảng một giây do cơ chế refresh.

## Bảng chọn nhanh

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

## Tình huống thiết kế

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

## Câu hỏi phỏng vấn

> [!question]- Khi ghi dữ liệu nên cập nhật cache hay xoá key?
> Xoá. Cập nhật thì hai lần ghi đồng thời có thể tới cache sai thứ tự và để lại giá trị cũ. Ghi database trước, xoá sau, và luôn có TTL phòng khi lệnh xoá thất bại.

> [!question]- Redis sập, chuyện gì xảy ra với hệ thống của bạn?
> Câu trả lời tốt nêu được số: database chịu được bao nhiêu phần tải không cache, timeout client bao lâu, có giới hạn tải để database không sập theo không. Có replica Multi-AZ thì failover khoảng chục giây tới một phút.

> [!question]- Hot key làm quá tải một shard, thêm shard có được không?
> Không, key đó vẫn ở một shard. Đọc nhiều thì thêm replica hoặc cache trong tiến trình. Ghi nhiều thì tách key thành nhiều mảnh rồi cộng lại.

> [!question]- Để session ở đâu khi có nhiều máy?
> ElastiCache nếu ưu tiên tốc độ và chấp nhận hiếm khi người dùng phải đăng nhập lại. DynamoDB với TTL nếu muốn bền và không vận hành gì.

> [!question]- Khi nào thật sự cần graph database?
> Khi truy vấn đi nhiều bước với độ sâu thay đổi và đó là truy vấn chính, như phát hiện gian lận. "Dữ liệu của tôi có quan hệ" thì database quan hệ đã làm tốt.

## Tham khảo

- [ElastiCache User Guide](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.html)
- [MemoryDB Developer Guide](https://docs.aws.amazon.com/memorydb/latest/devguide/what-is-memorydb.html)
- [DocumentDB Developer Guide](https://docs.aws.amazon.com/documentdb/latest/developerguide/what-is.html)
- [Neptune User Guide](https://docs.aws.amazon.com/neptune/latest/userguide/intro.html)
- [Keyspaces Developer Guide](https://docs.aws.amazon.com/keyspaces/latest/devguide/what-is-keyspaces.html)

---

← [15. ECS, EKS, Fargate](./15-ecs-eks-fargate.md) · [17. Bảo mật và định danh](./17-security-identity-services.md) →
- [ElastiCache caching strategies](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html)
- [Caching challenges and strategies](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/)

---

← [15. ECS, EKS, Fargate](./15-ecs-eks-fargate.md) · [17. Bảo mật và định danh](./17-security-identity-services.md) →
