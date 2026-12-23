---
title: "Chọn database"
status: done
---

# Chọn database

> [!summary] Tóm tắt 30 giây
> - Mặc định hợp lý cho ứng dụng nghiệp vụ: **một database quan hệ** (PostgreSQL hoặc MySQL).
> - Thêm hệ khác khi có **nhu cầu đo được** mà database hiện tại không đáp ứng, không phải vì xu hướng.
> - Chọn theo **cách đọc ghi dữ liệu** (access pattern), yêu cầu nhất quán và khả năng vận hành của đội.

## Mục lục

- [1. Các câu cần trả lời trước](#1-các-câu-cần-trả-lời-trước)
- [2. Các họ database](#2-các-họ-database)
- [3. OLTP và OLAP](#3-oltp-và-olap)
- [4. Nhất quán, CAP và PACELC](#4-nhất-quán-cap-và-pacelc)
- [5. Cây quyết định](#5-cây-quyết-định)
- [6. PostgreSQL làm được nhiều việc](#6-postgresql-làm-được-nhiều-việc)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Các câu cần trả lời trước

1. Dữ liệu có **quan hệ** với nhau không, và có cần ghép lại khi đọc không?
2. Thao tác nào phải **nguyên tử** (trừ tiền và tạo đơn cùng lúc)?
3. Đọc nhiều hay ghi nhiều? Bao nhiêu request mỗi giây, bao nhiêu GB sau 1 đến 3 năm?
4. Query biết trước hay người dùng phân tích tùy ý?
5. Độ trễ chấp nhận được là bao nhiêu? Đọc dữ liệu cũ vài giây có sao không?
6. Ai vận hành, backup, nâng cấp? Có dịch vụ managed không?

## 2. Các họ database

| Họ | Ví dụ | Mạnh về | Yếu về |
|---|---|---|---|
| Quan hệ | PostgreSQL, MySQL, SQL Server, Oracle, SQLite | Transaction, ràng buộc, query linh hoạt | Scale ghi ngang phải tự shard hoặc dùng hệ phân tán |
| Quan hệ phân tán | CockroachDB, Spanner, TiDB, YugabyteDB | SQL và scale ngang | Độ trễ cao hơn, vận hành phức tạp |
| Document | [MongoDB](../mongodb/01-mongodb-basic.md) | Đọc ghi cả một aggregate lồng nhau, schema linh hoạt | Join nhiều chiều, ràng buộc chéo collection |
| Key-value, in-memory | [Redis](../redis/01-cache.md), Valkey, Memcached | Độ trễ rất thấp, cache, counter, queue nhẹ | Query theo giá trị, dung lượng bị giới hạn bởi RAM |
| Wide-column | Cassandra, ScyllaDB, HBase | Ghi rất lớn, phân tán nhiều node | Phải thiết kế bảng theo từng query |
| Cột (analytics) | ClickHouse, BigQuery, Snowflake, Redshift, DuckDB | Quét và gom hàng tỷ dòng | Sửa từng dòng, transaction OLTP |
| Search engine | Elasticsearch, OpenSearch | Full-text, ranking, facet | Không nên là nguồn dữ liệu gốc |
| Time-series | TimescaleDB, InfluxDB | Dữ liệu theo thời gian, nén, retention | Quan hệ phức tạp |
| Graph | Neo4j | Duyệt quan hệ nhiều bước | Thống kê trên toàn tập |
| Vector | pgvector, Qdrant, Milvus | Tìm lân cận theo embedding | Thường chỉ là phần bổ trợ |

## 3. OLTP và OLAP

| | OLTP (giao dịch) | OLAP (phân tích) |
|---|---|---|
| Ví dụ | Đặt hàng, đăng nhập | Doanh thu theo vùng trong 2 năm |
| Mỗi query | Vài dòng | Hàng triệu dòng, ít cột |
| Đồng thời | Rất nhiều query ngắn | Ít query dài |
| Lưu trữ hợp | Theo dòng (row store) | Theo cột (column store) |
| Schema | Chuẩn hóa | Star / snowflake |

Row store giữ các cột của một dòng cạnh nhau: lấy trọn một đơn hàng rất rẻ. Column store giữ một cột của mọi dòng cạnh nhau: tính tổng một cột chỉ đọc đúng cột đó và nén tốt.

Chạy báo cáo nặng ngay trên database OLTP sẽ tranh CPU, I/O và cache với người dùng. Bước đầu thường là **read replica**, sau đó mới đến kho dữ liệu riêng.

## 4. Nhất quán, CAP và PACELC

CAP: khi mạng bị **phân vùng** (P), hệ phân tán phải chọn giữa **Consistency** (mọi nơi thấy dữ liệu mới nhất, có thể từ chối phục vụ) và **Availability** (vẫn trả lời, có thể trả dữ liệu cũ). CAP không nói gì về lúc mạng bình thường.

PACELC bổ sung: **E**lse (không phân vùng) vẫn phải đánh đổi giữa **L**atency và **C**onsistency. Ví dụ replication đồng bộ cho nhất quán nhưng mỗi commit phải chờ replica.

> [!note]
> Chữ C trong CAP (linearizability) khác chữ C trong ACID (dữ liệu thỏa ràng buộc sau transaction).

## 5. Cây quyết định

```mermaid
flowchart TD
    A{"Cần transaction và<br/>quan hệ giữa dữ liệu?"} -- "có" --> B["Database quan hệ"]
    A -- "không" --> C{"Truy cập chủ yếu<br/>theo một key?"}
    C -- "có, cần cực nhanh" --> K["Redis làm cache<br/>nguồn gốc vẫn ở DB bền"]
    C -- "không" --> D{"Mỗi lần đọc ghi<br/>cả một document?"}
    D -- "có" --> M["Document DB"]
    D -- "không" --> E{"Phân tích khối lớn?"}
    E -- "có" --> O["Column store"]
    E -- "không" --> B
    B --> F{"Đã tối ưu query, index,<br/>replica mà vẫn quá tải?"}
    F -- "có" --> G["Cache, partition, shard<br/>hoặc SQL phân tán"]
```

## 6. PostgreSQL làm được nhiều việc

Trước khi thêm một hệ mới, kiểm tra xem PostgreSQL đã đủ chưa:

| Nhu cầu | Trong PostgreSQL |
|---|---|
| Dữ liệu bán cấu trúc | `jsonb` + GIN index |
| Full-text search cơ bản | `tsvector`, `tsquery`, GIN |
| Hàng đợi job | `FOR UPDATE SKIP LOCKED` ([bài 18](18-locks-deadlocks.md)) |
| Pub/sub nhẹ | `LISTEN` / `NOTIFY` (không lưu tin nhắn) |
| Vector search | extension `pgvector` |
| Dữ liệu theo thời gian | partitioning, BRIN |

Đọc thêm: [khi PostgreSQL là đủ](../postgres-study-pack/00-overview/03-when-postgres-is-enough.md) và [khi cần hỗ trợ thêm](../postgres-study-pack/00-overview/04-when-postgres-needs-help.md).

## 7. Lỗi thường gặp

- ❌ Chọn NoSQL "vì scale" khi dữ liệu vài chục GB. ✅ Đo tải thật, một máy quan hệ xử lý được rất nhiều.
- ❌ Dùng Redis làm nơi duy nhất giữ dữ liệu quan trọng với cấu hình mặc định. ✅ Hiểu persistence và có nguồn gốc bền.
- ❌ Ghi cùng lúc vào DB và search engine trong code (dual write), một bên lỗi là lệch. ✅ Outbox pattern hoặc CDC.
- ❌ Mỗi microservice một loại database khác nhau mà không ai biết backup. ✅ Tính cả chi phí vận hành.

## 8. Câu hỏi phỏng vấn

> [!question]- Khi nào chọn SQL, khi nào chọn NoSQL?
> Không phải hai phe đối lập. SQL khi cần quan hệ, transaction, query linh hoạt. NoSQL chọn theo từng họ: document cho aggregate tự chứa, key-value cho truy cập theo khóa, wide-column cho ghi khối lượng rất lớn với query biết trước.

> [!question]- NoSQL có nghĩa là không có transaction?
> Không. Ví dụ MongoDB hỗ trợ multi-document transaction, Redis có `MULTI` và script Lua. Phạm vi và đảm bảo khác nhau giữa các hệ, phải đọc tài liệu từng hệ.

> [!question]- Đọc chậm thì đổi database ngay?
> Không. Đo trước, sửa query và index, thêm cache hoặc read replica, rồi mới xét partition, shard hay hệ khác.

## Tham khảo

- [PostgreSQL: Full Text Search](https://www.postgresql.org/docs/current/textsearch.html)
- [PostgreSQL: JSON Types](https://www.postgresql.org/docs/current/datatype-json.html)
- [pgvector](https://github.com/pgvector/pgvector)

---

- Trước đó: [Tổng quan](01-overview.md)
- Tiếp theo: [DDL và DML](03-ddl-dml.md)
