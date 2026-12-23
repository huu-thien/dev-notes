---
title: "Vì sao index không được dùng"
status: done
---

# Vì sao index không được dùng

> [!summary] Tóm tắt 30 giây
> - Hai nhóm: index **không dùng được** (điều kiện không khớp) và **không đáng dùng** (planner thấy Seq Scan rẻ hơn).
> - Phân biệt bằng `SET LOCAL enable_seqscan = off` trong một transaction thử.
> - Hay gặp: bọc hàm quanh cột, lệch kiểu, `LIKE` với collation, thiếu cột dẫn đầu, statistics cũ.

## Mục lục

- [1. Chẩn đoán](#1-chẩn-đoán)
- [2. Bọc hàm hoặc ép kiểu trên cột](#2-bọc-hàm-hoặc-ép-kiểu-trên-cột)
- [3. Lệch kiểu tham số](#3-lệch-kiểu-tham-số)
- [4. LIKE](#4-like)
- [5. Cột dẫn đầu và OR](#5-cột-dẫn-đầu-và-or)
- [6. Độ chọn lọc thấp](#6-độ-chọn-lọc-thấp)
- [7. Checklist](#7-checklist)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Chẩn đoán

```sql
BEGIN;
SET LOCAL enable_seqscan = off;       -- chỉ để hỏi planner
EXPLAIN (ANALYZE, BUFFERS) SELECT ...;
ROLLBACK;
```

| Kết quả | Kết luận |
|---|---|
| Vẫn Seq Scan | Index không dùng được cho điều kiện này |
| Index Scan và **chậm hơn** | Planner đúng |
| Index Scan và nhanh hơn | Ước lượng hoặc tham số cost sai |

## 2. Bọc hàm hoặc ép kiểu trên cột

```sql
EXPLAIN SELECT * FROM users WHERE lower(email) = 'user1@example.com';   -- Seq Scan
CREATE INDEX users_lower ON users (lower(email));
-- sau ANALYZE: Index Scan using users_lower
```

`WHERE created_at::date = '2026-03-01'` cũng là Seq Scan. Viết lại thành khoảng nửa mở trên cột gốc:

```sql
WHERE created_at >= '2026-03-01' AND created_at < '2026-03-02'
```

## 3. Lệch kiểu tham số

```sql
EXPLAIN SELECT * FROM orders WHERE user_id = 5::numeric;
-- Parallel Seq Scan, Filter: ((user_id)::numeric = '5'::numeric)
EXPLAIN SELECT * FROM orders WHERE user_id = 5;
-- Bitmap Index Scan on idx_orders_user_created
```

Cột `bigint` bị ép sang `numeric` để so sánh. Gặp khi driver gửi số thập phân (`double`, `BigDecimal`). `int` so với `bigint` thì không sao.

## 4. LIKE

Với collation khác `C` (ví dụ `en_US.utf8`), B-tree thường không phục vụ `LIKE 'abc%'`:

```sql
EXPLAIN SELECT * FROM users WHERE email LIKE 'user12%';          -- Seq Scan
CREATE INDEX users_pat ON users (email text_pattern_ops);
EXPLAIN SELECT * FROM users WHERE email LIKE 'user12%';          -- Bitmap Index Scan on users_pat
EXPLAIN SELECT * FROM users WHERE email LIKE '%@example.com';    -- Seq Scan
```

`%` ở đầu thì B-tree bó tay. Dùng trigram (`pg_trgm` + GIN) hoặc index trên `reverse(email)`.

## 5. Cột dẫn đầu và OR

Index `(tenant_id, status, created_at)` phục vụ tốt điều kiện có `tenant_id`. Chỉ lọc `status` thì trước PG18 phải quét toàn index hoặc Seq Scan. **PostgreSQL 18** có **B-tree skip scan**, dùng được khi cột dẫn đầu có ít giá trị khác nhau. Đừng dựa vào nó để bỏ qua việc thiết kế thứ tự cột.

`OR` trên hai cột cần **mỗi** nhánh có index thì mới `BitmapOr` được:

```sql
EXPLAIN SELECT * FROM orders WHERE user_id = 5 OR total_cents = 12300;  -- total_cents không index: Seq Scan
```

## 6. Độ chọn lọc thấp

```sql
EXPLAIN SELECT * FROM users WHERE id > 100;    -- Seq Scan dù id là primary key
```

Lấy 99% bảng thì đọc tuần tự rẻ hơn. Không phải lỗi. Trên SSD, `random_page_cost = 4` (mặc định) thường hơi cao, giảm về khoảng 1.1-1.5 sau khi đo.

Nếu chỉ một giá trị hiếm cần nhanh, dùng partial index: `WHERE status = 'queued'`. Với generic plan, planner không biết tham số có thoả điều kiện của partial index không, nên có thể bỏ qua nó.

## 7. Checklist

| Kiểm tra | Câu lệnh |
|---|---|
| Index có tồn tại, hợp lệ | `\d tên_bảng`, `pg_index.indisvalid` |
| Điều kiện khớp cột và toán tử | Operator class (GIN, `text_pattern_ops`) |
| Kiểu tham số | Xem `Filter:` có `::` trên cột không |
| Statistics | `last_autoanalyze`, `pg_stats` |
| Partial index | Điều kiện query phải **suy ra** được điều kiện index |
| Collation | Index và so sánh cùng collation |
| Bảng nhỏ | Vài page thì Seq Scan là đúng |

## 8. Câu hỏi phỏng vấn

> [!question]- Có index mà vẫn Seq Scan, kể 4 lý do?
> Hàm trên cột, lệch kiểu, điều kiện lấy phần lớn bảng, statistics cũ. Thêm: `LIKE` với collation, thiếu cột dẫn đầu, partial index không khớp.

> [!question]- Có nên `enable_seqscan = off` trên production?
> Không. Nó chỉ là công cụ chẩn đoán và che mất nguyên nhân.

## Tham khảo

- [Indexes](https://www.postgresql.org/docs/current/indexes.html)
- [Operator classes](https://www.postgresql.org/docs/current/indexes-opclass.html)

Thêm: [index anti-pattern](../03-indexing/05-index-anti-patterns.md).

---

⬅️ Trước: [Điều tra slow query](01-slow-query-investigation.md) · ➡️ Sau: [Lock contention](03-lock-contention.md)
