---
title: "Bảng quyết định: index, isolation, pooling, partitioning, replication"
status: done
---

# Bảng quyết định: index, isolation, pooling, partitioning, replication

> [!summary] Tóm tắt 30 giây
> Mỗi bảng đi từ **điều kiện** tới **lựa chọn mặc định**. Đây là điểm khởi đầu, luôn kiểm chứng bằng `EXPLAIN` và số đo.

## Mục lục

- [1. Chọn index](#1-chọn-index)
- [2. Chọn isolation và cách khoá](#2-chọn-isolation-và-cách-khoá)
- [3. Chọn chế độ pooling](#3-chọn-chế-độ-pooling)
- [4. Có nên partition](#4-có-nên-partition)
- [5. Replication, backup, HA](#5-replication-backup-ha)
- [6. Kiểu dữ liệu](#6-kiểu-dữ-liệu)
- [7. Khi nào cần hệ thống khác](#7-khi-nào-cần-hệ-thống-khác)

## 1. Chọn index

| Query | Index | Bài |
|---|---|---|
| `=`, range, `ORDER BY` | B-tree | [B-tree](../03-indexing/01-btree-basics.md) |
| `WHERE a = ? AND b > ? ORDER BY b` | B-tree `(a, b)`: cột bằng trước, range và sort sau | [Composite](../03-indexing/02-multicolumn-covering-and-order.md) |
| Chỉ một tập nhỏ hay được hỏi | Partial index | [Partial, expression](../03-indexing/03-partial-expression-and-specialized-indexes.md) |
| `lower(x) = ?` | Expression index | như trên |
| `jsonb @>`, mảng `@>`/`&&`, full-text | GIN | [GIN, GiST, BRIN](../03-indexing/04-gin-gist-brin-hash-when-to-use.md) |
| Range chồng lấn, geometry, nearest neighbour | GiST | |
| Bảng append-only rất lớn, lọc theo thời gian | BRIN | |
| `LIKE '%abc%'` | GIN + `pg_trgm` | |

```mermaid
flowchart TD
    A["Query chậm"] --> B{"Điều kiện chọn lọc?"}
    B -->|"không"| C["Index ít giúp, xem lại query"]
    B -->|"có"| D{"Toán tử"}
    D -->|"= , range, sort"| E["B-tree"]
    D -->|"chứa, giao, full-text"| F["GIN"]
    D -->|"chồng lấn, khoảng cách"| G["GiST"]
```

## 2. Chọn isolation và cách khoá

| Tình huống | Cách làm mặc định |
|---|---|
| CRUD thường | `READ COMMITTED` |
| Trừ kho, cộng số dư một dòng | `UPDATE ... WHERE điều_kiện` |
| Đọc rồi quyết định trên một vài dòng | `SELECT ... FOR UPDATE` (hoặc `FOR NO KEY UPDATE`) |
| Duy nhất | Unique constraint + `ON CONFLICT` |
| Không trùng khoảng thời gian | Exclusion constraint, hoặc `WITHOUT OVERLAPS` (PG18) |
| Bất biến trải trên nhiều dòng | `SERIALIZABLE` + retry |
| Báo cáo cần một ảnh nhất quán | `REPEATABLE READ READ ONLY` |
| Nhiều worker lấy job | `FOR UPDATE SKIP LOCKED` |
| Khoá khái niệm không có dòng | Advisory lock theo transaction |

## 3. Chọn chế độ pooling

| Ứng dụng | Chế độ |
|---|---|
| Web/API, transaction ngắn, không dùng session state | `transaction` |
| Cần `LISTEN`, temp table qua nhiều transaction, session `SET` | `session` hoặc kết nối thẳng |
| Chỉ autocommit, cần gom rất mạnh | `statement` (hiếm) |
| Migration, `pg_dump`, `CREATE INDEX CONCURRENTLY` | Kết nối thẳng |
| Một instance ứng dụng, ít connection | Pool của driver là đủ |

## 4. Có nên partition

| Câu hỏi | Nếu "không" |
|---|---|
| Có vòng đời theo thời gian hoặc tenant cần drop/archive? | Khó có lợi về retention |
| Phần lớn query lọc theo partition key? | Sẽ quét mọi partition |
| Bảng hoặc index đã lớn tới mức vacuum, cache là vấn đề? | Index là đủ |
| Chấp nhận primary key phải chứa partition key? | Không làm được |

Không đạt cả hai câu đầu thì đừng partition. [Chi tiết](../06-partitioning-and-large-tables/01-when-partitioning-helps-and-when-it-does-not.md).

## 5. Replication, backup, HA

| Cần | Chọn |
|---|---|
| Chịu hỏng một máy | Streaming standby + công cụ failover (ví dụ Patroni) hoặc dịch vụ managed |
| Không mất transaction đã commit | Synchronous replication với `ANY 1` trên ≥ 2 standby |
| Chia tải đọc chấp nhận trễ | Read replica |
| Lỡ tay xoá dữ liệu | Base backup + WAL archive (PITR). Replica **không** cứu được |
| Đồng bộ một phần, khác major version | Logical replication |
| Backup nhanh cho database lớn | Incremental backup (PG17+) |

## 6. Kiểu dữ liệu

| Dữ liệu | Kiểu |
|---|---|
| Tiền | `numeric` hoặc `bigint` đơn vị nhỏ nhất |
| Thời điểm | `timestamptz` |
| Ngày sinh, ngày lịch | `date` |
| Khoá chính | `bigint` identity, hoặc `uuid` v7 khi cần sinh phía client |
| Chuỗi | `text` |
| Trạng thái ít giá trị | `text` + `CHECK`, bảng tra cứu, hoặc `enum` |
| Thuộc tính biến động | `jsonb` |

## 7. Khi nào cần hệ thống khác

| Nhu cầu | Cân nhắc |
|---|---|
| Phân tích hàng tỷ dòng | Kho cột (ClickHouse, BigQuery...) |
| Tìm kiếm văn bản phức tạp | Search engine |
| Cache độ trễ sub-ms | [Redis](../../redis/01-cache.md) |
| Stream nhiều consumer, lưu giữ lâu | Kafka |

Trước đó đọc [khi nào PostgreSQL là đủ](../00-overview/03-when-postgres-is-enough.md).

## Tham khảo

- [PostgreSQL documentation](https://www.postgresql.org/docs/current/)

---

⬅️ Trước: [Cheatsheet](01-cheatsheet.md) · ➡️ Sau: [Sai lầm hay gặp](03-common-mistakes.md)
