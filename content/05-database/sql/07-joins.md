---
title: "SQL JOIN: các loại, bẫy thường gặp và thuật toán"
status: done
---

# SQL JOIN: các loại, bẫy thường gặp và thuật toán

> [!summary] Tóm tắt 30 giây
> - JOIN ghép **từng cặp dòng** thỏa điều kiện `ON`.
> - `INNER` chỉ giữ cặp khớp. `LEFT` / `RIGHT` / `FULL` giữ thêm dòng **không khớp**, điền `NULL`.
> - Một dòng khớp N dòng thì xuất hiện **N lần**.
> - Với `LEFT JOIN`, lọc bảng phải ở `WHERE` sẽ vô tình biến nó thành `INNER JOIN`.

## Mục lục

- [1. Dữ liệu dùng trong bài](#1-dữ-liệu-dùng-trong-bài)
- [2. JOIN hoạt động thế nào](#2-join-hoạt-động-thế-nào)
- [3. Thử từng loại JOIN](#3-thử-từng-loại-join)
- [4. Chi tiết từng loại](#4-chi-tiết-từng-loại)
- [5. Join nhiều bảng](#5-join-nhiều-bảng)
- [6. Các mẫu hay dùng](#6-các-mẫu-hay-dùng)
- [7. Sáu cái bẫy](#7-sáu-cái-bẫy)
- [8. Database thực hiện JOIN ra sao](#8-database-thực-hiện-join-ra-sao)
- [9. Đọc EXPLAIN ANALYZE](#9-đọc-explain-analyze)
- [10. Index cho JOIN](#10-index-cho-join)
- [11. Bài tập](#11-bài-tập)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)

## 1. Dữ liệu dùng trong bài

Bài này dùng bộ bảng rút gọn riêng (khác [dữ liệu mẫu chung](01-overview.md#4-dữ-liệu-mẫu-dùng-chung)) để thấy rõ từng loại join. Tạo trong một schema riêng để không đụng bảng cùng tên:

```sql
CREATE SCHEMA join_demo;
SET search_path = join_demo;
```

```sql
CREATE TABLE customers (
  id          int PRIMARY KEY,
  name        text NOT NULL,
  referrer_id int              -- khách nào giới thiệu
);
CREATE TABLE orders (
  id          int PRIMARY KEY,
  customer_id int,             -- NULL = khách vãng lai
  total       int NOT NULL
);
CREATE TABLE payments (
  id       int PRIMARY KEY,
  order_id int,
  amount   int
);

INSERT INTO customers VALUES (1, 'An', NULL), (2, 'Bình', 1), (3, 'Chi', 1);
INSERT INTO orders VALUES (101, 1, 500), (102, 1, 300), (103, 2, 200), (104, NULL, 900);
INSERT INTO payments VALUES (1, 101, 200), (2, 101, 300), (3, 102, 300), (4, 103, 100);
```

```mermaid
erDiagram
    customers ||--o{ orders : "đặt"
    orders ||--o{ payments : "được trả"
    customers ||--o{ customers : "giới thiệu"
```

## 2. JOIN hoạt động thế nào

Về **ý nghĩa logic** (không phải cách database chạy thật), `A JOIN B ON cond` gồm:

1. Lấy mọi cặp (dòng của A, dòng của B).
2. Giữ cặp có `cond` là `TRUE` (không phải `FALSE`, cũng không phải `UNKNOWN`).
3. Với outer join: thêm lại những dòng không có cặp nào, cột bên kia điền `NULL`.

Thứ tự **logic** của cả câu query:

```text
1. FROM + JOIN ... ON
2. WHERE
3. GROUP BY
4. HAVING
5. SELECT (gồm cả window function)
6. DISTINCT
7. ORDER BY
8. LIMIT
```

Hiểu thứ tự này giải thích được: vì sao `WHERE` không dùng được alias ở `SELECT`, và vì sao lọc ở `ON` khác lọc ở `WHERE`.

## 3. Thử từng loại JOIN

```demo
sql-join
```

| Loại | Giữ lại | Số dòng với dữ liệu trên |
|---|---|---|
| `INNER JOIN` | Chỉ cặp khớp | 3 |
| `LEFT JOIN` | Cặp khớp + mọi dòng bảng trái | 4 (thêm Chi) |
| `RIGHT JOIN` | Cặp khớp + mọi dòng bảng phải | 4 (thêm đơn 104) |
| `FULL JOIN` | Cặp khớp + dòng lẻ của cả hai | 5 |
| `CROSS JOIN` | Mọi tổ hợp, không có `ON` | 3 × 4 = 12 |

```mermaid
flowchart LR
    Q{"Cần giữ dòng<br/>không khớp?"} -- "không" --> I["INNER JOIN"]
    Q -- "của một bảng" --> L["LEFT JOIN<br/>đặt bảng đó bên trái"]
    Q -- "của cả hai" --> F["FULL JOIN"]
```

## 4. Chi tiết từng loại

### INNER JOIN

```sql
SELECT c.name, o.id, o.total
FROM customers c
JOIN orders o ON o.customer_id = c.id;   -- "JOIN" mặc định là INNER
```

| name | id | total |
|---|---|---|
| An | 101 | 500 |
| An | 102 | 300 |
| Bình | 103 | 200 |

**Dùng khi:** chỉ quan tâm dữ liệu có đủ hai phía, ví dụ đơn hàng kèm tên khách.

### LEFT JOIN

```sql
SELECT c.name, o.id, o.total
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id;
```

Như trên, thêm dòng `Chi | NULL | NULL`. **Dùng khi:** danh sách chính phải đầy đủ, dữ liệu phụ có thì hiện.

### RIGHT JOIN

`A RIGHT JOIN B` cho kết quả giống `B LEFT JOIN A` (chỉ khác thứ tự cột khi `SELECT *`). Thực tế nên viết `LEFT JOIN` cho thống nhất, đọc từ trái sang phải.

### FULL JOIN

```sql
SELECT c.name, o.id, o.total
FROM customers c
FULL JOIN orders o ON o.customer_id = c.id;
```

| name | id | total |
|---|---|---|
| An | 101 | 500 |
| An | 102 | 300 |
| Bình | 103 | 200 |
| Chi | NULL | NULL |
| NULL | 104 | 900 |

**Dùng khi:** đối soát hai nguồn dữ liệu, tìm dòng chỉ có ở một bên:

```sql
SELECT c.name, o.id
FROM customers c
FULL JOIN orders o ON o.customer_id = c.id
WHERE c.id IS NULL OR o.id IS NULL;
```

MySQL **không có** `FULL JOIN`, thay bằng:

```sql
SELECT c.name, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
UNION ALL
SELECT c.name, o.id FROM customers c RIGHT JOIN orders o ON o.customer_id = c.id
WHERE c.id IS NULL;
```

### CROSS JOIN

Sinh mọi tổ hợp. Công dụng thực tế: tạo "khung" để báo cáo không bị thiếu dòng.

```sql
-- Doanh thu theo từng ngày, kể cả ngày không bán được gì (giả sử orders có created_at)
SELECT d::date AS day, COALESCE(SUM(o.total), 0) AS revenue
FROM generate_series('2026-01-01'::date, '2026-01-07', '1 day') d
LEFT JOIN orders o ON o.created_at >= d AND o.created_at < d + interval '1 day'
GROUP BY d
ORDER BY d;
```

### SELF JOIN

Bảng join với chính nó, bắt buộc đặt alias:

```sql
SELECT c.name, r.name AS referred_by
FROM customers c
LEFT JOIN customers r ON r.id = c.referrer_id;
```

| name | referred_by |
|---|---|
| An | NULL |
| Bình | An |
| Chi | An |

Cây nhiều cấp (tổ chức, danh mục lồng nhau) thì dùng `WITH RECURSIVE`.

### Non-equi join

Điều kiện không nhất thiết là `=`:

```sql
-- Xếp hạng đơn theo khoảng giá trị
SELECT o.id, t.name
FROM orders o
JOIN (VALUES ('nhỏ', 0, 300), ('vừa', 300, 600), ('lớn', 600, 100000)) AS t(name, lo, hi)
  ON o.total >= t.lo AND o.total < t.hi;
```

Hash join và merge join cần điều kiện bằng, nên non-equi join thường chỉ chạy được bằng nested loop.

### USING và NATURAL

```sql
SELECT * FROM orders JOIN payments ON payments.order_id = orders.id;  -- rõ ràng
SELECT * FROM a JOIN b USING (tenant_id);      -- cột cùng tên, chỉ xuất hiện một lần
```

> [!warning] Tránh `NATURAL JOIN`
> Nó tự join theo **mọi cột trùng tên**. Ai đó thêm cột `created_at` vào cả hai bảng là kết quả đổi mà không có lỗi nào.

## 5. Join nhiều bảng

Join được thực hiện theo cặp, từ trái sang: `(customers ⋈ orders) ⋈ payments`.

### INNER sau LEFT làm mất tác dụng LEFT

```sql
-- ❌ Chi biến mất: order_id của Chi là NULL nên không khớp payments
SELECT c.name, o.id, p.amount
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
JOIN payments p ON p.order_id = o.id;
```

```sql
-- ✅ giữ LEFT cho cả chuỗi
SELECT c.name, o.id, p.amount
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
LEFT JOIN payments p ON p.order_id = o.id;
```

```sql
-- ✅ hoặc: inner join orders với payments trước, rồi mới left join
SELECT c.name, o.id, p.amount
FROM customers c
LEFT JOIN (orders o JOIN payments p ON p.order_id = o.id)
  ON o.customer_id = c.id;
```

## 6. Các mẫu hay dùng

### Semi-join: "có ít nhất một"

```sql
-- ❌ An bị lặp 2 lần vì có 2 đơn
SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.id;

-- ✅ mỗi khách một lần, dừng ngay khi tìm thấy đơn đầu tiên
SELECT c.name FROM customers c
WHERE EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
```

Thêm `DISTINCT` vào câu đầu cũng ra đúng, nhưng là sinh dòng thừa rồi mới khử.

### Anti-join: "không có cái nào"

```sql
SELECT c.name FROM customers c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);   -- Chi

-- tương đương
SELECT c.name FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.id IS NULL;
```

Với cách `LEFT JOIN`, hãy kiểm tra `IS NULL` trên cột **không thể NULL** của bảng phải (khóa chính).

### LATERAL: top N theo từng nhóm

`LATERAL` cho subquery bên phải dùng cột của dòng bên trái, giống một vòng `for`:

```sql
-- Đơn lớn nhất của mỗi khách
SELECT c.name, t.id, t.total
FROM customers c
LEFT JOIN LATERAL (
  SELECT id, total FROM orders o
  WHERE o.customer_id = c.id
  ORDER BY total DESC
  LIMIT 1
) t ON true;
```

| name | id | total |
|---|---|---|
| An | 101 | 500 |
| Bình | 103 | 200 |
| Chi | NULL | NULL |

Đổi `LIMIT 1` thành `LIMIT 3` là được top 3. Index `orders (customer_id, total DESC)` giúp mỗi lần lặp chỉ đọc đúng số dòng cần.

## 7. Sáu cái bẫy

### Bẫy 1: lọc bảng phải ở `WHERE`

```sql
-- ❌ Chỉ còn An: Bình bị lọc vì 200, Chi bị lọc vì NULL > 250 không phải TRUE
SELECT c.name, o.id
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.total > 250;
```

```sql
-- ✅ Điều kiện của bảng phải đặt trong ON: vẫn đủ 3 khách
SELECT c.name, o.id
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id AND o.total > 250;
```

> [!tip] Quy tắc nhớ
> `ON` quyết định **cặp nào khớp**. `WHERE` chạy **sau** khi join xong và lọc bỏ dòng.

### Bẫy 2: điều kiện bảng trái đặt trong `ON`

```sql
-- ❌ tưởng là "chỉ lấy An", thực ra vẫn ra đủ 3 khách, Bình và Chi có đơn = NULL
SELECT c.name, o.id
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id AND c.name = 'An';
```

Lọc bảng trái thì đặt ở `WHERE`.

### Bẫy 3: nhân dòng làm sai phép tổng

```sql
-- ❌ An: total = 1300 (đúng phải là 800) vì đơn 101 có 2 lần thanh toán
SELECT c.name, SUM(o.total) AS total, SUM(p.amount) AS paid
FROM customers c
JOIN orders o   ON o.customer_id = c.id
JOIN payments p ON p.order_id = o.id
GROUP BY c.id, c.name;
```

```sql
-- ✅ gom payments về một dòng mỗi đơn trước khi join: An total = 800, paid = 800
SELECT c.name, SUM(o.total) AS total, SUM(p.paid) AS paid
FROM customers c
JOIN orders o ON o.customer_id = c.id
LEFT JOIN (
  SELECT order_id, SUM(amount) AS paid FROM payments GROUP BY order_id
) p ON p.order_id = o.id
GROUP BY c.id, c.name;
```

`SUM(DISTINCT o.total)` **không phải** cách sửa: hai đơn khác nhau có cùng giá trị sẽ chỉ được cộng một lần.

### Bẫy 4: `COUNT(*)` sau `LEFT JOIN`

```sql
SELECT c.name,
       COUNT(*)                  AS sai,   -- Chi ra 1
       COUNT(o.id)               AS dung,  -- Chi ra 0
       COALESCE(SUM(o.total), 0) AS total
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
GROUP BY c.id, c.name;
```

### Bẫy 5: `NULL` không bằng `NULL`

`NULL = NULL` cho kết quả `UNKNOWN`, nên đơn 104 không khớp với ai. Nếu thật sự cần coi hai `NULL` là bằng nhau, dùng `IS NOT DISTINCT FROM` (PostgreSQL) hoặc `<=>` (MySQL).

### Bẫy 6: `NOT IN` với cột có `NULL`

```sql
-- ❌ Trả về 0 dòng, vì orders.customer_id có chứa NULL
SELECT name FROM customers
WHERE id NOT IN (SELECT customer_id FROM orders);
```

`3 NOT IN (1, 2, NULL)` nghĩa là `3<>1 AND 3<>2 AND 3<>NULL`, vế cuối là `UNKNOWN` nên cả biểu thức không bao giờ `TRUE`. Dùng `NOT EXISTS`.

## 8. Database thực hiện JOIN ra sao

Bạn mô tả **kết quả muốn có**; planner chọn **cách làm** dựa trên thống kê của bảng.

| Thuật toán | Cách làm | Chi phí gần đúng | Hợp khi |
|---|---|---|---|
| **Nested Loop** | Mỗi dòng bảng ngoài, tìm trong bảng trong | N × M, hoặc N × log M nếu có index | Bảng ngoài ít dòng |
| **Hash Join** | Dựng hash table từ tập nhỏ, quét tập lớn để dò | N + M | Hai tập lớn, điều kiện `=` |
| **Merge Join** | Duyệt song song hai tập đã sắp xếp | N + M, cộng chi phí sort nếu chưa có thứ tự | Đã có thứ tự, hoặc cần output có thứ tự |

```text
Nested Loop                  Hash Join                        Merge Join
for a in A:                  h = {}                           sort A, B theo khóa
  for b in B khớp a.key:     for a in A(nhỏ): h[a.key] += a   đi hai con trỏ song song,
    emit(a, b)               for b in B:                      bên nào nhỏ hơn thì tiến
                               for a in h[b.key]: emit(a, b)
```

- Hash table lớn hơn bộ nhớ cho phép (`work_mem` × `hash_mem_multiplier`) thì bị chia thành nhiều **batch** và ghi ra đĩa.
- **Thứ tự join** do planner chọn, không theo thứ tự bạn viết (với inner join). Khi số bảng vượt `join_collapse_limit` (mặc định 8), planner không xét hết mọi thứ tự nữa.

## 9. Đọc EXPLAIN ANALYZE

Chuẩn bị 10.000 user và 200.000 đơn:

```sql
CREATE TABLE u  (id int PRIMARY KEY, city text);
CREATE TABLE o2 (id int PRIMARY KEY, user_id int, total int);
INSERT INTO u  SELECT g, CASE WHEN g % 100 = 0 THEN 'Huế' ELSE 'HCM' END
  FROM generate_series(1, 10000) g;
INSERT INTO o2 SELECT g, 1 + (g * 7919) % 10000, g % 1000
  FROM generate_series(1, 200000) g;
ANALYZE;
```

Các plan dưới đây chạy bằng `EXPLAIN (ANALYZE, TIMING OFF)`, đã lược vài dòng. Chi phí và cách chọn có thể khác theo phiên bản và cấu hình.

### Lấy toàn bộ → Hash Join

```text
Hash Join  (cost=270.00..3877.22 rows=200000) (actual rows=200000 loops=1)
  Hash Cond: (o2.user_id = u.id)
  ->  Seq Scan on o2  (actual rows=200000 loops=1)
  ->  Hash  (actual rows=10000 loops=1)
        Buckets: 16384  Batches: 1  Memory Usage: 519kB
        ->  Seq Scan on u  (actual rows=10000 loops=1)
```

Cần gần hết dữ liệu thì quét tuần tự là hợp lý. Bảng nhỏ (`u`) được dùng để dựng hash. `Batches: 1` nghĩa là không tràn ra đĩa.

### Một user, chưa có index trên `o2.user_id`

```text
Nested Loop  (cost=0.29..3590.50 rows=20) (actual rows=20 loops=1)
  ->  Index Scan using u_pkey on u  (actual rows=1 loops=1)
        Index Cond: (id = 42)
  ->  Seq Scan on o2  (actual rows=20 loops=1)
        Filter: (user_id = 42)
        Rows Removed by Filter: 199980     ← đọc 200.000 dòng để lấy 20
```

### Thêm index

```sql
CREATE INDEX ON o2 (user_id);
ANALYZE;
```

```text
Nested Loop  (cost=4.74..85.05 rows=20) (actual rows=20 loops=1)
  ->  Index Scan using u_pkey on u  (actual rows=1 loops=1)
  ->  Bitmap Heap Scan on o2  (actual rows=20 loops=1)
        Heap Blocks: exact=20
        ->  Bitmap Index Scan on o2_user_id_idx  (actual rows=20 loops=1)
```

Chi phí ước lượng giảm từ 3590 xuống 85.

### `ORDER BY ... LIMIT` → Merge Join dừng sớm

```sql
SELECT * FROM u JOIN o2 ON o2.user_id = u.id ORDER BY u.id LIMIT 10;
```

```text
Limit  (actual rows=10 loops=1)
  ->  Merge Join  (rows=199501) (actual rows=10 loops=1)
        ->  Index Scan using u_pkey on u            (actual rows=1 loops=1)
        ->  Index Scan using o2_user_id_idx on o2   (actual rows=10 loops=1)
```

Hai index đã cho sẵn thứ tự, nên lấy đủ 10 dòng là dừng.

### Cần nhìn gì trong plan

| Dấu hiệu | Ý nghĩa | Hướng xử lý |
|---|---|---|
| `rows` ước lượng lệch `actual rows` hàng chục lần | Thống kê sai | `ANALYZE`, extended statistics |
| `Rows Removed by Filter` rất lớn | Đọc nhiều, giữ ít | Index theo điều kiện lọc |
| `loops` hàng trăm nghìn ở nhánh trong | Nested loop bị chọn nhầm | Kiểm tra ước lượng; số thực = `actual rows × loops` |
| `Batches` > 1, `Sort Method: external merge` | Tràn ra đĩa | Tăng `work_mem` cho query đó, bớt cột |

> [!warning]
> `EXPLAIN ANALYZE` **chạy thật** câu lệnh. Với `UPDATE`/`DELETE`, bọc trong `BEGIN; ... ROLLBACK;`.

## 10. Index cho JOIN

- PostgreSQL chỉ tự tạo index cho `PRIMARY KEY` và `UNIQUE`, **không** tạo cho foreign key.
- Index phía "nhiều" của quan hệ: `CREATE INDEX ON orders (customer_id);`. Nó cũng giúp `DELETE` trên bảng cha không phải quét bảng con.
- Vừa join vừa lọc thì dùng index nhiều cột, cột so sánh bằng đứng trước: `(customer_id, created_at)`.
- Hai cột join nên **cùng kiểu dữ liệu**; lệch kiểu (ví dụ `text` với `uuid`) buộc phải cast và có thể mất index.
- Trên bảng đang chạy production dùng `CREATE INDEX CONCURRENTLY` để không chặn ghi.

Đi sâu hơn về thuật toán trong PostgreSQL: [join strategies](../postgres-study-pack/02-query-planner-and-execution/04-join-strategies.md).

## 11. Bài tập

> [!question]- Bài 1: tổng tiền mỗi khách đã đặt, khách chưa đặt hiện 0
> ```sql
> SELECT c.name, COALESCE(SUM(o.total), 0) AS total
> FROM customers c
> LEFT JOIN orders o ON o.customer_id = c.id
> GROUP BY c.id, c.name;
> ```
> An 800, Bình 200, Chi 0.

> [!question]- Bài 2: đơn nào chưa trả đủ tiền?
> ```sql
> SELECT o.id, o.total, COALESCE(SUM(p.amount), 0) AS paid
> FROM orders o
> LEFT JOIN payments p ON p.order_id = o.id
> GROUP BY o.id, o.total
> HAVING COALESCE(SUM(p.amount), 0) < o.total;
> ```
> Đơn 103 (trả 100/200) và đơn 104 (trả 0/900).

> [!question]- Bài 3: khách nào giới thiệu được nhiều người nhất?
> ```sql
> SELECT r.name, COUNT(*) AS so_nguoi
> FROM customers c
> JOIN customers r ON r.id = c.referrer_id
> GROUP BY r.id, r.name
> ORDER BY so_nguoi DESC
> LIMIT 1;
> ```
> An, 2 người.

## 12. Câu hỏi phỏng vấn

> [!question]- `ON` và `WHERE` khác nhau thế nào?
> Với `INNER JOIN`, kết quả như nhau. Với outer join thì khác: `ON` chỉ quyết định việc khớp (dòng không khớp vẫn được giữ và điền `NULL`), còn `WHERE` loại hẳn dòng khỏi kết quả.

> [!question]- `JOIN` hay subquery nhanh hơn?
> Không có câu trả lời chung: planner thường biến `IN`/`EXISTS` thành semi-join. Chọn theo ý nghĩa (cần cột của bảng kia thì `JOIN`, chỉ kiểm tra tồn tại thì `EXISTS`) rồi đo bằng `EXPLAIN ANALYZE`.

> [!question]- Khi nào nested loop tốt hơn hash join?
> Khi tập ngoài rất nhỏ và tập trong có index, hoặc khi chỉ cần vài dòng đầu. Hash join phải dựng xong hash table mới trả được dòng đầu tiên.

> [!question]- Join chậm thì kiểm tra gì?
> (1) Ước lượng số dòng có lệch không; (2) thiếu index trên cột join hoặc cột lọc; (3) hash hoặc sort tràn đĩa; (4) lấy thừa dòng rồi mới lọc; (5) join nhân dòng rồi `DISTINCT`.

## Tham khảo

- [PostgreSQL: Joined Tables](https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-JOIN)
- [PostgreSQL: Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)
- [PostgreSQL: Planner and Optimizer](https://www.postgresql.org/docs/current/planner-optimizer.html)
- [MySQL: JOIN Clause](https://dev.mysql.com/doc/refman/9.7/en/join.html)

---

- Trước đó: [Mô hình hóa và chuẩn hóa](06-data-modeling-normalization.md)
- Tiếp theo: [Set operation](08-set-operations.md)
