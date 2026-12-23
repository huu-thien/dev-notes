---
title: "Ước lượng số row và statistics"
status: done
---

# Ước lượng số row và statistics

> [!summary] Tóm tắt 30 giây
> - Plan tệ thường bắt nguồn từ **ước lượng số row sai**.
> - `ANALYZE` lấy mẫu và lưu: MCV, histogram, `n_distinct`, correlation.
> - Nhiều điều kiện được giả định **độc lập**. Cột tương quan cần `CREATE STATISTICS`.
> - Sau bulk load, chạy `ANALYZE` ngay.

## Mục lục

- [1. Planner biết gì](#1-planner-biết-gì)
- [2. Dữ liệu lệch](#2-dữ-liệu-lệch)
- [3. Cột tương quan](#3-cột-tương-quan)
- [4. Biểu thức và JSONB](#4-biểu-thức-và-jsonb)
- [5. Statistics cũ](#5-statistics-cũ)
- [6. Điều chỉnh](#6-điều-chỉnh)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Planner biết gì

```sql
SELECT attname, n_distinct, most_common_vals, most_common_freqs, correlation
FROM pg_stats
WHERE tablename = 'orders' AND attname IN ('status','created_at','user_id');
```

```text
  attname   | n_distinct |        most_common_vals         |      most_common_freqs        | correlation
------------+------------+---------------------------------+-------------------------------+-------------
 created_at |         -1 |                                 |                               |           1
 status     |          4 | {shipped,paid,cancelled,pending}| {0.4527,0.4476,0.0797,0.02}   |        0.41
 user_id    |       9938 | {4434,4796,2543,...}            | {0.00037,0.00037,...}         |       0.003
```

| Mục | Nghĩa | Dùng để |
|---|---|---|
| `n_distinct` | Dương: số giá trị khác nhau. Âm: tỷ lệ trên số row (`-1` là unique) | `=`, `GROUP BY`, join |
| `most_common_vals/freqs` (MCV) | Giá trị hay gặp và tần suất | `col = 'x'` |
| `histogram_bounds` | Chia phần còn lại thành các khoảng đều row | `<`, `>`, `BETWEEN` |
| `correlation` | Thứ tự giá trị khớp thứ tự vật lý tới đâu (-1..1) | Chi phí Index Scan |
| `null_frac`, `avg_width` | | |

```text
ước lượng status='pending' = reltuples × 0.02 = 200000 × 0.02 = 4000   (thật: 3985)
```

Tổng số row lấy từ `pg_class.reltuples`, được co giãn theo số page hiện tại của bảng.

## 2. Dữ liệu lệch

`activity_logs` có một nửa thuộc `tenant_id = 7`. MCV ghi nhận điều đó (`{7,52,48}` với `{0.50,0.012,0.012}`):

```text
EXPLAIN ANALYZE SELECT * FROM activity_logs WHERE tenant_id = 7;
 Bitmap Heap Scan ... rows=250200 ... (actual ... rows=250000)

EXPLAIN ANALYZE SELECT * FROM activity_logs WHERE tenant_id = 8;
 Bitmap Heap Scan ... rows=5067 ...   (actual ... rows=5000)
```

Ước lượng đúng cả hai vì giá trị tham số được biết. Lệch chỉ thành vấn đề khi:

- Dùng [generic plan](01-how-postgres-executes-a-query.md#4-prepared-statement-custom-và-generic-plan) (không biết giá trị).
- Số giá trị lệch nhiều hơn độ dài MCV (mặc định tối đa 100): tăng statistics target.
- Giá trị đến từ join, không phải hằng số: planner không biết tenant nào sẽ ra.

## 3. Cột tương quan

```sql
CREATE TABLE addresses(id int, city text, country text);
INSERT INTO addresses
SELECT g, 'city'||(g%100), 'country'||((g%100)/10) FROM generate_series(1,100000) g;
ANALYZE addresses;

EXPLAIN ANALYZE SELECT * FROM addresses WHERE city='city42' AND country='country4';
```

```text
 Seq Scan on addresses  (cost=0.00..2137.00 rows=100 width=19) (actual rows=1000 loops=1)
```

Planner nhân xác suất: `100000 × 0.01 × 0.1 = 100`. Thực tế `city` đã quyết định `country`, nên là 1000.

```sql
CREATE STATISTICS addr_dep (dependencies, ndistinct, mcv) ON city, country FROM addresses;
ANALYZE addresses;
```

```text
 Seq Scan on addresses  (cost=0.00..2137.00 rows=1043 width=19) (actual rows=1000 loops=1)
```

| Loại | Giúp |
|---|---|
| `dependencies` | Điều kiện `=`/`IN` trên cột phụ thuộc nhau |
| `ndistinct` | `GROUP BY` nhiều cột |
| `mcv` | Tổ hợp giá trị phổ biến, kể cả so sánh khoảng và `OR` |

Extended statistics **chỉ áp trong một bảng**. Không sửa được tương quan giữa hai bảng join.

## 4. Biểu thức và JSONB

Không có statistics cho biểu thức thì planner dùng mặc định cố định:

```sql
EXPLAIN ANALYZE SELECT * FROM activity_logs WHERE metadata->>'category' = 'c3';
```

```text
 Seq Scan on activity_logs  (... rows=2500 ...) (actual rows=25000 loops=1)
```

`2500` là 0,5% của 500 000, con số mặc định cho `=`. Cách sửa (bản 14+):

```sql
CREATE STATISTICS al_cat ON (metadata->>'category') FROM activity_logs;
ANALYZE activity_logs;
```

```text
 Seq Scan on activity_logs  (... rows=24583 ...) (actual rows=25000 loops=1)
```

Expression index cũng tự thu thập statistics cho biểu thức của nó (sau `ANALYZE`). Cách tốt nhất cho field hay lọc: tách thành cột thật.

## 5. Statistics cũ

```sql
CREATE TABLE stale_j(id int, status text) WITH (autovacuum_enabled = false);
INSERT INTO stale_j SELECT g,'succeeded' FROM generate_series(1,1000) g;
ANALYZE stale_j;
INSERT INTO stale_j SELECT g,'failed' FROM generate_series(1001,200000) g;

EXPLAIN ANALYZE SELECT * FROM stale_j WHERE status='failed';
```

```text
 Seq Scan on stale_j  (... rows=1 ...)      (actual rows=199000 loops=1)
-- sau ANALYZE stale_j:
 Seq Scan on stale_j  (... rows=199007 ...) (actual rows=199000 loops=1)
```

Autovacuum chạy `ANALYZE` khi số row đổi vượt `50 + 10% số row`, nhưng có độ trễ. Đặc biệt:

- Sau bulk load, `ALTER TABLE` đổi kiểu, tạo expression index: tự chạy `ANALYZE`.
- Autovacuum **không** analyze bảng cha của partition và bảng tạm. Phải làm thủ công.
- Cột thời gian tăng liên tục: giá trị mới nằm ngoài histogram cũ.
- Sau `pg_upgrade`: trước bản 18 statistics không được chuyển theo. Từ bản 18 phần lớn được giữ, riêng extended statistics thì không (`pg_upgrade` bản 19 chuyển được thêm). Kiểm tra release notes của cặp bản bạn nâng.

```sql
SELECT relname, last_analyze, last_autoanalyze, n_mod_since_analyze
FROM pg_stat_user_tables ORDER BY n_mod_since_analyze DESC LIMIT 10;
```

## 6. Điều chỉnh

```sql
ALTER TABLE activity_logs ALTER COLUMN tenant_id SET STATISTICS 1000;  -- mặc định 100
ANALYZE activity_logs;

-- n_distinct bị ước lượng thấp trên bảng rất lớn
ALTER TABLE activity_logs ALTER COLUMN entity_id SET (n_distinct = -0.2);
```

| Cách | Đánh đổi |
|---|---|
| Tăng statistics target | `ANALYZE` và planning tốn hơn |
| Đặt tay `n_distinct` | Dữ liệu đổi thì con số sai |
| `CREATE STATISTICS` | Phải biết cột nào tương quan |
| Viết lại query (bảng tạm rồi `ANALYZE`) | Thêm bước, nhưng cho planner số thật |

Ước lượng sai **lan lên trên**: node cha chọn join và cấp bộ nhớ dựa trên số của node con. Vì vậy sửa chỗ lệch sâu nhất trước.

## 7. Lỗi thường gặp

❌ Query chậm thì thêm index ngay.
✅ Kiểm tra ước lượng trước. Index hoàn hảo vẫn bị bỏ qua nếu planner tưởng điều kiện khớp nửa bảng.

❌ Lên lịch `ANALYZE` cả database mỗi giờ.
✅ Chỉnh `autovacuum_analyze_scale_factor` cho bảng cần thiết.

❌ Kỳ vọng extended statistics sửa được join lệch.
✅ Nó chỉ trong một bảng.

## 8. Câu hỏi phỏng vấn

> [!question]- Planner ước lượng `WHERE a=1 AND b=2` thế nào?
> Mặc định nhân selectivity như hai biến độc lập. Nếu tương quan thì ước lượng thấp, sửa bằng `CREATE STATISTICS`.

> [!question]- Query đột nhiên chậm sau đêm chạy batch, code không đổi?
> Statistics chưa cập nhật hoặc phân bố đổi. So `rows` ước lượng với thực tế, `ANALYZE`, rồi xem autovacuum có theo kịp.

## Tham khảo

- [Statistics Used by the Planner](https://www.postgresql.org/docs/current/planner-stats.html)
- [Row Estimation Examples](https://www.postgresql.org/docs/current/row-estimation-examples.html)
- [CREATE STATISTICS](https://www.postgresql.org/docs/current/sql-createstatistics.html)
- [ANALYZE](https://www.postgresql.org/docs/current/sql-analyze.html)

---

Trước: [EXPLAIN](02-explain-explain-analyze.md) · Sau: [Join strategies](04-join-strategies.md)
