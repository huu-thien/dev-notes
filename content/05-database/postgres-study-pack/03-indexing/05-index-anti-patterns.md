---
title: "Anti-pattern về index và cách tạo index an toàn"
status: done
---

# Anti-pattern về index và cách tạo index an toàn

> [!summary] Tóm tắt 30 giây
> - Index không miễn phí: 5 index phụ làm insert chậm hơn hơn 4 lần trong thử nghiệm dưới đây.
> - Tìm index thừa, trùng, không dùng. Tìm foreign key **thiếu** index.
> - Production: `CREATE INDEX CONCURRENTLY`, và kiểm tra index `INVALID`.

## Mục lục

- [1. Index không được dùng: checklist](#1-index-không-được-dùng-checklist)
- [2. OR và nhiều điều kiện](#2-or-và-nhiều-điều-kiện)
- [3. Quá nhiều index](#3-quá-nhiều-index)
- [4. Tìm index thừa và thiếu](#4-tìm-index-thừa-và-thiếu)
- [5. Tạo và xây lại index an toàn](#5-tạo-và-xây-lại-index-an-toàn)
- [6. Danh sách anti-pattern](#6-danh-sách-anti-pattern)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Index không được dùng: checklist

```mermaid
flowchart TB
    A["Có index mà vẫn Seq Scan"] --> B{"Khớp nhiều row hoặc bảng nhỏ?"}
    B -- Có --> B1["Đúng rồi, không cần sửa"]
    B -- Không --> C{"Cột bị bọc hàm hoặc ép kiểu?"}
    C -- Có --> C1["Viết lại hoặc expression index"]
    C -- Không --> D{"Thiếu cột đầu của composite?"}
    D -- Có --> D1["Index khác thứ tự"]
    D -- Không --> E{"LIKE, collation, partial predicate, generic plan?"}
    E -- Có --> E1["Xem bài 03"]
    E -- Không --> F["ANALYZE, kiểm tra indisvalid, random_page_cost"]
```

Kiểm tra index **có thể** được dùng không: `SET enable_seqscan = off;` trong session, chạy `EXPLAIN`. Nếu vẫn `Seq Scan` thì query và index không khớp. Nếu dùng index nhưng cost cao hơn thì planner đang đánh giá đắt.

## 2. OR và nhiều điều kiện

```text
WHERE id=5 OR total_cents=1000       (cả hai có index)
 Bitmap Heap Scan on orders
   ->  BitmapOr
         ->  Bitmap Index Scan on orders_pkey
         ->  Bitmap Index Scan on idx_o_total

WHERE id=5 OR updated_at='2025-01-01'   (updated_at không có index)
 Seq Scan on orders
```

`OR` cần index cho **mọi** nhánh. Một nhánh thiếu là quét cả bảng. Có thể viết lại bằng `UNION ALL` và loại trùng. Bản 18 đổi một số `OR` cùng cột thành `= ANY` để quét index một lần.

## 3. Quá nhiều index

`w0` chỉ có primary key. `w5` có thêm index trên `a`, `b`, `c`, `d`, `(a,b,c)`. Chèn 100 000 row:

```sql
EXPLAIN (ANALYZE, WAL, TIMING OFF, COSTS OFF) INSERT INTO ...
```

| | `w0` | `w5` |
|---|---|---|
| WAL records | 200 274 | 705 380 |
| WAL bytes | 14 MB | 50 MB |
| Thời gian | 130 ms | 575 ms |
| Tổng kích thước index | 2,2 MB | 13 MB |

Cộng thêm: replica nhận nhiều WAL hơn, vacuum quét nhiều index hơn, mất HOT update.

## 4. Tìm index thừa và thiếu

**Không được dùng** (từ lần reset statistics gần nhất):

```sql
SELECT relname, indexrelname, idx_scan,
       pg_size_pretty(pg_relation_size(indexrelid)) AS size
FROM pg_stat_user_indexes
ORDER BY idx_scan, pg_relation_size(indexrelid) DESC;
```

Trước khi xoá, kiểm tra: statistics đã tích luỹ đủ lâu (cả job cuối tháng), **mọi replica** (mỗi server đếm riêng), index có đang đảm bảo unique hay constraint không. Bản 16+ có thêm cột `last_idx_scan`.

**Trùng nhau**:

```sql
SELECT a.indrelid::regclass, a.indexrelid::regclass AS dup1, b.indexrelid::regclass AS dup2
FROM pg_index a
JOIN pg_index b ON a.indrelid = b.indrelid AND a.indexrelid < b.indexrelid
 AND a.indkey = b.indkey AND a.indclass = b.indclass
 AND coalesce(pg_get_expr(a.indexprs, a.indrelid),'') = coalesce(pg_get_expr(b.indexprs, b.indrelid),'')
 AND coalesce(pg_get_expr(a.indpred,  a.indrelid),'') = coalesce(pg_get_expr(b.indpred,  b.indrelid),'');
```

```text
 indrelid |   dup1   |   dup2
----------+----------+-----------
 w5       | w5_d_idx | idx_w5_d2
```

Ngoài trùng hệt, `(a)` thường thừa khi đã có `(a, b)`.

**Foreign key thiếu index** (chỉ xét cột đầu của FK):

```sql
SELECT c.conrelid::regclass AS table, a.attname
FROM pg_constraint c
JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
WHERE c.contype = 'f'
  AND NOT EXISTS (SELECT 1 FROM pg_index i
                  WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1])
ORDER BY 1, 2;
```

Thiếu index ở bảng con làm `DELETE`/`UPDATE` khoá ở bảng cha phải quét cả bảng con, giữ lock lâu.

## 5. Tạo và xây lại index an toàn

| Lệnh | Chặn ghi? | Ghi chú |
|---|---|---|
| `CREATE INDEX` | **Có** (lock `SHARE`) | Nhanh hơn |
| `CREATE INDEX CONCURRENTLY` | Không | Quét hai lần, chờ transaction cũ, **không** chạy trong transaction block |
| `DROP INDEX CONCURRENTLY` | Không | |
| `REINDEX INDEX CONCURRENTLY` | Không | Sửa bloat hoặc index hỏng |

Thất bại giữa chừng để lại index **INVALID**:

```sql
CREATE UNIQUE INDEX CONCURRENTLY idx_w0_a ON w0(a);
-- ERROR:  could not create unique index "idx_w0_a"
-- DETAIL:  Key (a)=(1) is duplicated.

SELECT indexrelid::regclass, indisvalid, indisready FROM pg_index
WHERE indrelid = 'w0'::regclass;
```

```text
 indexrelid | indisvalid | indisready
------------+------------+------------
 w0_pkey    | t          | t
 idx_w0_a   | f          | f
```

Index invalid không phục vụ query (và ở một số giai đoạn vẫn tốn chi phí ghi). Xoá bằng `DROP INDEX CONCURRENTLY` rồi làm lại.

Migration an toàn:

```sql
SET lock_timeout = '2s';   -- không xếp hàng lâu làm nghẽn mọi query phía sau
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_user ON orders(user_id);
```

`IF NOT EXISTS` bỏ qua cả index invalid cùng tên, phải kiểm tra `indisvalid`. Tiến độ xem ở `pg_stat_progress_create_index`.

Bảng partition: `CREATE INDEX CONCURRENTLY` không chạy trực tiếp trên bảng cha. Tạo `ON ONLY` bảng cha, tạo concurrently từng partition rồi `ALTER INDEX ... ATTACH PARTITION`.

## 6. Danh sách anti-pattern

| ❌ | ✅ |
|---|---|
| Index mọi cột "cho chắc" | Index theo query thật |
| Index riêng cho cột boolean hoặc status ít giá trị | Partial hoặc composite |
| `WHERE lower(x)=?` với index trên `x` | Expression index |
| Thiếu index cột FK | Tạo index bảng con |
| Index cột update liên tục (`updated_at`, `last_seen_at`) khi không query theo nó | Bỏ, giữ HOT |
| Tạo index trong giờ cao điểm không `CONCURRENTLY` | `CONCURRENTLY` + `lock_timeout` |
| Thêm index khi chưa chạy `EXPLAIN` | Đo trước và sau |

## 7. Câu hỏi phỏng vấn

> [!question]- Làm sao biết index nào xoá được?
> `idx_scan = 0` trong thời gian đủ dài trên primary và mọi replica, không phục vụ constraint. Xoá bằng `DROP INDEX CONCURRENTLY`, giữ lại câu lệnh tạo.

> [!question]- Vì sao thêm index làm ứng dụng treo?
> `CREATE INDEX` thường chặn ghi. Kể cả `CONCURRENTLY` cũng phải chờ các transaction dài kết thúc.

## Tham khảo

- [CREATE INDEX](https://www.postgresql.org/docs/current/sql-createindex.html)
- [REINDEX](https://www.postgresql.org/docs/current/sql-reindex.html)
- [Examining Index Usage](https://www.postgresql.org/docs/current/indexes-examine.html)
- [Monitoring statistics](https://www.postgresql.org/docs/current/monitoring-stats.html)

---

Trước: [GIN, GiST, BRIN](04-gin-gist-brin-hash-when-to-use.md) · Sau: [04: Concurrency và locking](../04-concurrency-and-locking/README.md)
