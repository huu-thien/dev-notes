---
title: "SQL: tổng quan và lộ trình"
status: done
---

# SQL: tổng quan và lộ trình

> [!summary] Tóm tắt 30 giây
> - SQL là ngôn ngữ **khai báo**: bạn mô tả kết quả muốn có, database tự chọn cách lấy.
> - Dữ liệu nằm trong **bảng** (quan hệ): mỗi dòng là một bản ghi, mỗi cột có một kiểu. Bảng liên kết với nhau bằng **khóa**.
> - Câu `SELECT` được xử lý theo thứ tự logic `FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY → LIMIT`, khác thứ tự bạn viết.
> - Mọi ví dụ trong phần này chạy trên **PostgreSQL** với database `be_sql`. Chỗ MySQL khác được ghi riêng.

## Mục lục

- [1. Lộ trình](#1-lộ-trình)
- [2. Mô hình quan hệ](#2-mô-hình-quan-hệ)
- [3. Các nhóm lệnh](#3-các-nhóm-lệnh)
- [4. Dữ liệu mẫu dùng chung](#4-dữ-liệu-mẫu-dùng-chung)
- [5. Một câu SELECT đầy đủ](#5-một-câu-select-đầy-đủ)
- [6. Thứ tự xử lý logic](#6-thứ-tự-xử-lý-logic)
- [7. Phiên bản](#7-phiên-bản)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Lộ trình

| # | Bài | Học được gì |
|---|---|---|
| 02 | [Chọn database](02-choosing-a-database.md) | Quan hệ, document, key-value, cột, vector |
| 03 | [DDL và DML](03-ddl-dml.md) | Tạo bảng, thêm, sửa, xóa, upsert, `MERGE`, phân quyền |
| 04 | [Kiểu dữ liệu và NULL](04-data-types-null.md) | Chọn kiểu đúng, logic ba giá trị |
| 05 | [Constraint](05-constraints.md) | Để database giữ dữ liệu đúng |
| 06 | [Mô hình hóa và chuẩn hóa](06-data-modeling-normalization.md) | ER, 1NF đến BCNF, denormalize |
| 07 | [JOIN](07-joins.md) | Mọi loại join và cái bẫy |
| 08 | [Set operation](08-set-operations.md) | `UNION`, `INTERSECT`, `EXCEPT` |
| 09 | [Aggregate, GROUP BY, HAVING](09-aggregate-group-by-having.md) | Gom nhóm và thống kê |
| 10 | [Subquery](10-subqueries.md) | Scalar, `IN`, `EXISTS`, correlated, `LATERAL` |
| 11 | [CTE và đệ quy](11-cte.md) | `WITH`, `WITH RECURSIVE` |
| 12 | [Window function](12-window-functions.md) | Xếp hạng, lũy kế, so với dòng trước |
| 13 | [View và materialized view](13-views.md) | Đóng gói query, cache kết quả |
| 14 | [Function, procedure, trigger](14-functions-procedures-triggers.md) | Logic nằm trong database |
| 15 | [Index](15-indexes.md) | B-tree, index nhiều cột, partial, covering |
| 16 | [Execution plan](16-execution-plan.md) | Đọc `EXPLAIN ANALYZE` |
| 17 | [Transaction và isolation](17-transactions-isolation.md) | ACID, anomaly, MVCC |
| 18 | [Lock và deadlock](18-locks-deadlocks.md) | Khóa dòng, khóa bảng, hàng đợi |
| 19 | [Phân trang](19-pagination.md) | `OFFSET` và keyset |
| 20 | [SQL injection](20-sql-injection.md) | Lỗ hổng và cách chặn |
| 21 | [Tối ưu query](21-query-optimization.md) | Quy trình, N+1, sargable |
| 22 | [PostgreSQL và MySQL](22-postgresql-vs-mysql.md) | Khác biệt cần biết khi chuyển |
| 23 | [Bài tập thực hành](23-exercises.md) | Đề và lời giải |
| 24 | [Câu hỏi phỏng vấn](24-interview-questions.md) | Ôn nhanh |

Muốn đi sâu vào bên trong PostgreSQL (page, MVCC, WAL, planner, vacuum, replication), đọc [PostgreSQL study pack](../postgres-study-pack/00-overview/00-how-to-use-this-pack.md).

## 2. Mô hình quan hệ

| Thuật ngữ lý thuyết | Trong SQL | Ý nghĩa |
|---|---|---|
| Relation | Table | Tập các bộ có cùng cấu trúc |
| Tuple | Row | Một bản ghi |
| Attribute | Column | Một thuộc tính, có tên và kiểu |
| Domain | Data type + constraint | Tập giá trị hợp lệ |
| Candidate key | `PRIMARY KEY`, `UNIQUE` | Nhóm cột tối thiểu xác định duy nhất một dòng |
| Referential integrity | `FOREIGN KEY` | Giá trị tham chiếu phải tồn tại |

Hai điểm SQL khác lý thuyết và hay gây bất ngờ:

- Bảng SQL **cho phép dòng trùng** (relation trong toán thì không), nên mới cần `DISTINCT`.
- Bảng **không có thứ tự**. Không có `ORDER BY` thì thứ tự trả về không được bảo đảm, dù hôm nay trông có vẻ ổn định.

```mermaid
erDiagram
    customers ||--o{ orders : "đặt"
    customers ||--o{ customers : "giới thiệu"
    orders ||--|{ order_items : "gồm"
    products ||--o{ order_items : "nằm trong"
    categories ||--o{ products : "phân loại"
    categories ||--o{ categories : "cha"
```

## 3. Các nhóm lệnh

SQL (Structured Query Language) dùng để truy vấn, thay đổi dữ liệu, định nghĩa cấu trúc và cấp quyền.

| Nhóm | Viết tắt của | Lệnh |
|---|---|---|
| DQL | Data Query Language | `SELECT` (nhiều tài liệu xếp chung vào DML) |
| DML | Data Manipulation Language | `INSERT`, `UPDATE`, `DELETE`, `MERGE` |
| DDL | Data Definition Language | `CREATE`, `ALTER`, `DROP`, `TRUNCATE` |
| DCL | Data Control Language | `GRANT`, `REVOKE` |
| TCL | Transaction Control Language | `BEGIN` / `START TRANSACTION`, `COMMIT`, `ROLLBACK`, `SAVEPOINT` |

## 4. Dữ liệu mẫu dùng chung

Tạo database rồi chạy script dưới. Mọi bài (trừ khi ghi khác) bắt đầu từ đúng trạng thái này.

```bash
createdb be_sql
psql -d be_sql -f seed.sql
```

```sql
-- seed.sql
CREATE TABLE customers (
  id          int PRIMARY KEY,
  name        text NOT NULL,
  email       text NOT NULL UNIQUE,
  city        text,                              -- có thể chưa biết (NULL)
  referrer_id int REFERENCES customers (id),     -- ai giới thiệu
  created_at  timestamptz NOT NULL
);
CREATE TABLE categories (
  id        int PRIMARY KEY,
  name      text NOT NULL,
  parent_id int REFERENCES categories (id)
);
CREATE TABLE products (
  id          int PRIMARY KEY,
  name        text NOT NULL,
  category_id int NOT NULL REFERENCES categories (id),
  price       numeric(12,0) NOT NULL CHECK (price >= 0),
  stock       int NOT NULL CHECK (stock >= 0)
);
CREATE TABLE orders (
  id          int PRIMARY KEY,
  customer_id int REFERENCES customers (id),     -- NULL = khách vãng lai
  status      text NOT NULL CHECK (status IN ('new', 'paid', 'cancelled')),
  created_at  timestamptz NOT NULL
);
CREATE TABLE order_items (
  order_id   int NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  product_id int NOT NULL REFERENCES products (id),
  qty        int NOT NULL CHECK (qty > 0),
  unit_price numeric(12,0) NOT NULL,             -- giá tại thời điểm mua
  PRIMARY KEY (order_id, product_id)
);

INSERT INTO customers VALUES
  (1, 'An',   'an@example.com',   'Hà Nội', NULL, '2026-01-05 09:00+07'),
  (2, 'Bình', 'binh@example.com', 'Đà Nẵng', 1,   '2026-02-10 10:00+07'),
  (3, 'Chi',  'chi@example.com',  NULL,      1,   '2026-03-15 11:00+07'),
  (4, 'Dũng', 'dung@example.com', 'Hà Nội',  2,   '2026-04-20 12:00+07');
INSERT INTO categories VALUES
  (1, 'Điện tử', NULL), (2, 'Máy tính', 1), (3, 'Laptop', 2),
  (4, 'Phụ kiện', 1), (5, 'Sách', NULL);
INSERT INTO products VALUES
  (1, 'Laptop Pro', 3, 30000000, 5),
  (2, 'Chuột',      4,   300000, 100),
  (3, 'Bàn phím',   4,   900000, 40),
  (4, 'Sách SQL',   5,   200000, 0);
INSERT INTO orders VALUES
  (101, 1,    'paid',      '2026-05-01 08:00+07'),
  (102, 1,    'paid',      '2026-05-03 09:30+07'),
  (103, 2,    'new',       '2026-05-03 14:00+07'),
  (104, NULL, 'paid',      '2026-05-04 16:00+07'),
  (105, 4,    'cancelled', '2026-05-06 10:00+07');
INSERT INTO order_items VALUES
  (101, 1, 1, 30000000), (101, 2, 2, 300000),
  (102, 3, 1,   900000),
  (103, 2, 1,   300000), (103, 3, 1, 900000),
  (104, 2, 3,   300000),
  (105, 1, 1, 30000000);
```

## 5. Một câu SELECT đầy đủ

"Khách nào đã trả tiền nhiều hơn 500.000, xếp từ cao xuống":

```sql
SELECT c.name,
       count(DISTINCT o.id)        AS so_don,
       sum(i.qty * i.unit_price)   AS tong_tien
FROM customers c
JOIN orders o      ON o.customer_id = c.id
JOIN order_items i ON i.order_id = o.id
WHERE o.status = 'paid'
GROUP BY c.id, c.name
HAVING sum(i.qty * i.unit_price) > 500000
ORDER BY tong_tien DESC
LIMIT 10;
```

Kết quả:

```text
 name | so_don | tong_tien
------+--------+-----------
 An   |      2 |  31500000
(1 row)
```

## 6. Thứ tự xử lý logic

```mermaid
flowchart TB
    subgraph A["Lấy và lọc dòng"]
        direction LR
        F["FROM, JOIN"] --> W["WHERE"] --> G["GROUP BY"] --> H["HAVING"]
    end
    subgraph B["Tính cột và gộp kết quả"]
        direction LR
        S["SELECT + window"] --> D["DISTINCT"] --> U["UNION..."]
    end
    subgraph C["Sắp xếp và cắt"]
        direction LR
        O["ORDER BY"] --> L["LIMIT, OFFSET"]
    end
    A --> B --> C
```

Đây là thứ tự **ý nghĩa**. Planner được phép chạy theo cách khác miễn là kết quả như nhau, ví dụ lọc sớm bằng index.

Hệ quả:

```sql
SELECT price * 2 AS gap_doi FROM products WHERE gap_doi > 1000000;
```

Kết quả:

```text
ERROR:  column "gap_doi" does not exist
LINE 1: SELECT price * 2 AS gap_doi FROM products WHERE gap_doi > 10...
                                                        ^
```

`WHERE` chạy trước `SELECT` nên chưa biết alias. Phải lặp lại biểu thức hoặc bọc trong subquery. `ORDER BY` thì dùng được alias.

```sql
SELECT name, price * 2 AS gap_doi
FROM products
WHERE price * 2 > 1000000
ORDER BY gap_doi;
```

Kết quả:

```text
    name    | gap_doi
------------+----------
 Bàn phím   |  1800000
 Laptop Pro | 60000000
(2 rows)
```

## 7. Phiên bản

Tính đến tháng 12/2026:

| Database | Bản đang hỗ trợ / mới nhất |
|---|---|
| PostgreSQL | 19 (phát hành 19/11/2026), còn hỗ trợ 15, 16, 17, 18. Bản 14 đã hết hỗ trợ |
| MySQL | LTS: 8.4 và 9.7. Innovation đặt tên theo năm.tháng: 26.7, 26.10 |

Ví dụ trong phần này được chạy trên **PostgreSQL 16.15**. Tính năng chỉ có từ bản mới hơn được ghi "từ bản N" và không có kết quả chạy kèm theo.

## 8. Lỗi thường gặp

```sql
-- ❌ tin vào thứ tự ngầm định
SELECT * FROM orders LIMIT 1;           -- "đơn đầu tiên" nào?

-- ✅
SELECT * FROM orders ORDER BY created_at, id LIMIT 1;
```

```sql
-- ❌ quên WHERE: xóa sạch bảng
DELETE FROM orders;

-- ✅ xem trước, rồi xóa trong transaction
BEGIN;
SELECT * FROM orders WHERE status = 'cancelled';
DELETE FROM orders WHERE status = 'cancelled';
COMMIT;   -- hoặc ROLLBACK nếu số dòng không như mong đợi
```

## 9. Câu hỏi phỏng vấn

> [!question]- SQL khác ngôn ngữ lập trình thông thường ở đâu?
> SQL khai báo kết quả mong muốn, không mô tả từng bước. Planner chọn thuật toán dựa trên thống kê, nên cùng một câu query có thể chạy khác nhau khi dữ liệu thay đổi.

> [!question]- Primary key và unique constraint khác nhau thế nào?
> Mỗi bảng chỉ có một primary key và các cột của nó không được `NULL`. Unique constraint có thể có nhiều cái và mặc định cho phép nhiều dòng `NULL`.

> [!question]- Vì sao không dùng được alias của SELECT trong WHERE?
> Vì về logic `WHERE` được xử lý trước `SELECT`.

## Tham khảo

- [PostgreSQL: The SQL Language](https://www.postgresql.org/docs/current/sql.html)
- [PostgreSQL: Versioning Policy](https://www.postgresql.org/support/versioning/)
- [MySQL Reference Manual](https://dev.mysql.com/doc/refman/9.7/en/)

---

- Tiếp theo: [Chọn database](02-choosing-a-database.md)
