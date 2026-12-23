---
title: "B-tree index"
status: done
---

# B-tree index

> [!summary] Tóm tắt 30 giây
> - B-tree là loại mặc định, phục vụ `=`, `<`, `>`, `BETWEEN`, `IN`, `IS NULL`, `ORDER BY`, unique.
> - Cây cân bằng, vài tầng là đủ cho hàng triệu key. Các lá nối nhau nên quét khoảng và sắp xếp rẻ.
> - Index lưu `(key, ctid)`, không biết tuple còn sống không.
> - Selectivity quyết định: khớp nhiều row thì `Seq Scan` hoặc Bitmap scan hợp lý hơn.

## Mục lục

- [1. Cấu trúc](#1-cấu-trúc)
- [2. B-tree phục vụ gì](#2-b-tree-phục-vụ-gì)
- [3. Index Scan, Index Only Scan, Bitmap Scan](#3-index-scan-index-only-scan-bitmap-scan)
- [4. Selectivity](#4-selectivity)
- [5. Deduplication và các cải tiến theo bản](#5-deduplication-và-các-cải-tiến-theo-bản)
- [6. Cái giá](#6-cái-giá)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Cấu trúc

```mermaid
flowchart TB
    R["Root: 100k | 200k"] --> I1["Internal"]
    R --> I2["Internal"]
    I1 --> L1["Leaf: key + ctid"]
    I1 --> L2["Leaf: key + ctid"]
    I2 --> L3["Leaf: key + ctid"]
    L1 <--> L2
    L2 <--> L3
```

```sql
CREATE EXTENSION pageinspect;
SELECT root, level FROM bt_metap('orders_pkey');
--  root | level
--   412 |     2        -> 3 tầng cho 200 000 key
```

```text
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE id = 150000;
 Index Scan using orders_pkey on orders  (actual rows=1 loops=1)
   Index Cond: (id = 150000)
   Buffers: shared hit=6 read=1
```

7 page (vài page index, 1 page heap và metadata) thay vì 1886 page của cả bảng.

Primary key và `UNIQUE` tự tạo B-tree. Foreign key **không** tự tạo index.

## 2. B-tree phục vụ gì

| Điều kiện | Dùng được |
|---|---|
| `=`, `<`, `<=`, `>`, `>=`, `BETWEEN` | Có |
| `IN (...)`, `= ANY(array)` | Có |
| `IS NULL`, `IS NOT NULL` | Có |
| `LIKE 'abc%'` | Có nếu collation `C` hoặc dùng [`text_pattern_ops`](03-partial-expression-and-specialized-indexes.md#4-operator-class-và-like) |
| `LIKE '%abc'` | Không (xem trigram) |
| `ORDER BY`, `min`, `max` | Có, quét xuôi hoặc ngược |
| `<>`, `NOT IN` | Hầu như không có ích |

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM orders WHERE id BETWEEN 100 AND 1100;
```

```text
 Aggregate
   ->  Index Only Scan using orders_pkey on orders  (actual rows=1001 loops=1)
         Index Cond: ((id >= 100) AND (id <= 1100))
         Heap Fetches: 7
         Buffers: shared hit=5 read=3
```

## 3. Index Scan, Index Only Scan, Bitmap Scan

| | Index Scan | Bitmap Index + Heap | Index Only Scan |
|---|---|---|---|
| Đọc heap | Mỗi entry một lần, theo thứ tự key | Mỗi page một lần, theo thứ tự vật lý | Chỉ khi page chưa all-visible |
| Giữ thứ tự key | Có | Không | Có |
| Hợp | Ít row, cần thứ tự, `LIMIT` | Số row vừa, nhiều row cùng page, kết hợp nhiều index | Index đủ cột, bảng được vacuum |

```mermaid
flowchart LR
    A["Bitmap Index Scan A"] --> C["BitmapAnd hoặc BitmapOr"]
    B["Bitmap Index Scan B"] --> C
    C --> H["Bitmap Heap Scan: đọc page theo thứ tự"]
```

`Recheck Cond` luôn hiện với Bitmap Heap Scan. Nó chỉ thật sự phải kiểm tra lại khi bitmap bị `lossy` (chỉ nhớ page, không nhớ tuple) do thiếu `work_mem`.

## 4. Selectivity

```sql
CREATE INDEX idx_orders_status ON orders(status);
ANALYZE orders;
```

```text
status='shipped' (45% bảng):
 Bitmap Heap Scan on orders  (actual rows=90485)
   Heap Blocks: exact=1886          <- vẫn phải đọc MỌI page của bảng

status='pending' (2%):
 Bitmap Heap Scan on orders  (actual rows=3985)
   Heap Blocks: exact=1681          <- 2% row nhưng nằm rải trên 89% page
```

Với 2% row mà đã phải đọc 1681 trong 1886 page, vì các row `pending` rải khắp nơi. Lợi ích của index không chỉ phụ thuộc tỷ lệ row mà còn **row nằm cụm hay rải** (`correlation`). Trường hợp này [partial index](03-partial-expression-and-specialized-indexes.md) hoặc covering index tốt hơn.

Không có con số "dưới X% thì dùng index". Planner tính theo cost.

## 5. Deduplication và các cải tiến theo bản

Từ bản 13, B-tree gộp các key trùng thành một entry chứa danh sách `ctid`:

```sql
SELECT itemlen, array_length(tids, 1) AS tids_in_entry
FROM bt_page_items('idx_orders_status', 1) ORDER BY itemoffset OFFSET 1 LIMIT 3;
--  itemlen | tids_in_entry
--      808 |           130
```

Một entry 808 byte chỉ tới 130 row. Kết quả: index trên `status` (1368 kB) nhỏ hơn index trên `user_id` (1568 kB, ít trùng) và nhỏ hơn nhiều primary key (4408 kB).

| Bản | Cải tiến B-tree |
|---|---|
| 13 | Deduplication |
| 14 | Xoá sớm entry chết khi sắp phải tách page, giảm bloat do update |
| 17 | `IN (...)`/`= ANY` duyệt index hiệu quả hơn hẳn |
| 18 | **Skip scan**: dùng được index nhiều cột khi thiếu điều kiện ở cột đầu (chưa chạy thử) |

## 6. Cái giá

- Mỗi `INSERT` và `UPDATE` không HOT phải ghi vào index.
- Index chiếm đĩa và RAM, làm vacuum lâu hơn.
- Cột được index mà thay đổi thì mất [HOT update](../01-storage-and-mvcc/02-mvcc-row-versions.md#5-hot-update).

Số đo cụ thể ở [anti-pattern](05-index-anti-patterns.md#3-quá-nhiều-index).

## 7. Lỗi thường gặp

❌ `CREATE INDEX` thường trên bảng production đang ghi.
✅ `CREATE INDEX CONCURRENTLY`. Lệnh thường chặn mọi `INSERT/UPDATE/DELETE` tới khi xong.

❌ Tạo index trên `id` đã là primary key.
✅ Đã có rồi.

❌ Cho rằng index giảm số row planner phải trả.
✅ Trả 90% bảng thì index không giúp. Cần `LIMIT`, phân trang hoặc bảng tổng hợp.

## 8. Câu hỏi phỏng vấn

> [!question]- Vì sao B-tree tốt cho range query mà Hash thì không?
> Lá B-tree sắp thứ tự và nối nhau: tìm điểm đầu rồi đi tuần tự. Hash phá mất thứ tự.

> [!question]- Index trên cột boolean có ích không?
> Index đầy đủ hiếm khi có ích. Partial index trên giá trị hiếm (`WHERE is_deleted`) thì có.

> [!question]- Vì sao Index Only Scan vẫn đọc heap?
> Index không lưu thông tin visibility. Page chưa được đánh dấu all-visible thì phải kiểm tra trong heap (`Heap Fetches`).

## Tham khảo

- [B-Tree Indexes](https://www.postgresql.org/docs/current/btree.html)
- [Index Types](https://www.postgresql.org/docs/current/indexes-types.html)
- [Combining Multiple Indexes](https://www.postgresql.org/docs/current/indexes-bitmap-scans.html)
- [Index-Only Scans](https://www.postgresql.org/docs/current/indexes-index-only-scans.html)

---

Trước: [Mục lục chương](README.md) · Sau: [Composite, covering, thứ tự](02-multicolumn-covering-and-order.md)
