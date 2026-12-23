---
title: "Fillfactor, HOT update và kiểu ghi dữ liệu"
status: done
---

# Fillfactor, HOT update và kiểu ghi dữ liệu

> [!summary] Tóm tắt 30 giây
> - Mỗi `UPDATE` tạo phiên bản dòng mới. Bình thường phải thêm entry vào **mọi index**.
> - **HOT** (Heap-Only Tuple) bỏ qua việc đó khi: không đổi cột được index **và** page còn chỗ.
> - `fillfactor` thấp hơn 100 chừa chỗ sẵn cho phiên bản mới. Đổi lại bảng to hơn.
> - Đo bằng `n_tup_hot_upd / n_tup_upd`, đừng đoán.

## Mục lục

- [1. Chi phí của một UPDATE](#1-chi-phí-của-một-update)
- [2. Điều kiện của HOT](#2-điều-kiện-của-hot)
- [3. Chạy thử ba bảng](#3-chạy-thử-ba-bảng)
- [4. Chọn fillfactor theo kiểu ghi](#4-chọn-fillfactor-theo-kiểu-ghi)
- [5. Thiết kế để giảm churn](#5-thiết-kế-để-giảm-churn)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Chi phí của một UPDATE

`UPDATE` một cột của bảng có 6 index có thể phải ghi: 1 tuple heap mới, 6 entry index, WAL cho tất cả, và để lại 1 dead tuple cùng 6 entry chết. Đây là **write amplification**.

```mermaid
flowchart TD
    U["UPDATE"] --> Q{"Đổi cột nằm trong index?"}
    Q -->|"có"| N["Update thường: thêm entry vào mọi index"]
    Q -->|"không"| R{"Page cũ còn chỗ?"}
    R -->|"không"| N
    R -->|"có"| H["HOT: phiên bản mới cùng page, không đụng index"]
```

## 2. Điều kiện của HOT

1. Không cột nào bị đổi giá trị được tham chiếu bởi index, kể cả cột trong biểu thức hay điều kiện partial index. Ngoại lệ từ PostgreSQL 16: index **summarizing** như BRIN không cản HOT.
2. Phiên bản mới **vừa cùng page** với phiên bản cũ.

Lợi ích thêm: chuỗi HOT được **page pruning** dọn ngay trong lúc đọc/ghi page, không cần chờ `VACUUM`.

> [!note]
> Điều kiện xét theo **giá trị thay đổi**, không theo cột có xuất hiện trong `SET`. ORM ghi lại cột index với đúng giá trị cũ vẫn được HOT.

## 3. Chạy thử ba bảng

```sql
CREATE TABLE h100 (id int PRIMARY KEY, stock int, pad text) WITH (autovacuum_enabled = off, fillfactor = 100);
CREATE TABLE h80  (id int PRIMARY KEY, stock int, pad text) WITH (autovacuum_enabled = off, fillfactor = 80);
CREATE TABLE hidx (id int PRIMARY KEY, stock int, pad text) WITH (autovacuum_enabled = off, fillfactor = 80);
CREATE INDEX ON hidx (stock);            -- cột bị update có index

INSERT INTO h100 SELECT g, 0, repeat('x', 80) FROM generate_series(1, 10000) g;
INSERT INTO h80  SELECT * FROM h100;
INSERT INTO hidx SELECT * FROM h100;

UPDATE h100 SET stock = stock + 1 WHERE id % 10 = 0;
UPDATE h80  SET stock = stock + 1 WHERE id % 10 = 0;
UPDATE hidx SET stock = stock + 1 WHERE id % 10 = 0;

SELECT pg_stat_force_next_flush();   -- PG15+
SELECT relname, n_tup_upd, n_tup_hot_upd, n_tup_newpage_upd,
       pg_size_pretty(pg_relation_size(relid)) AS size
FROM pg_stat_user_tables WHERE relname IN ('h100','h80','hidx') ORDER BY 1;
```

```text
 relname | n_tup_upd | n_tup_hot_upd | n_tup_newpage_upd |  size
 h100    |      1000 |             0 |              1000 | 1360 kB
 h80     |      1000 |          1000 |                 0 | 1544 kB
 hidx    |      1000 |             0 |                 0 | 1544 kB
```

- `h100`: page đầy, cả 1.000 bản mới phải sang page khác (`n_tup_newpage_upd`, có từ PG16).
- `h80`: 100% HOT, đổi lại bảng to hơn.
- `hidx`: page có chỗ (`newpage = 0`) nhưng `stock` có index, nên **0 HOT**.

## 4. Chọn fillfactor theo kiểu ghi

| Kiểu ghi | Ví dụ trong pack | Fillfactor gợi ý | Ghi chú |
|---|---|---|---|
| Chỉ `INSERT` | `events`, `activity_logs` | 100 (mặc định) | Chừa chỗ là lãng phí |
| Update thường xuyên cột **không** index | `products.stock` | 80-90 | Hưởng HOT rõ nhất |
| Update cột **có** index | `tasks.status` | Để mặc định, xem lại index | Fillfactor không giúp HOT |
| Update một hai lần trong đời dòng | `payments` | 90-100 | Đo trước khi chỉnh |
| Vòng đời trạng thái nhiều bước | `processing_jobs` | 70-90 nếu cột đổi không index | Cân nhắc partial index |

```sql
ALTER TABLE products SET (fillfactor = 85);
```

Đổi fillfactor **chỉ áp dụng cho dữ liệu ghi sau đó**. Muốn áp cho dữ liệu cũ phải viết lại bảng (`VACUUM FULL`, `REPACK` từ PG19, `pg_repack`). Index có fillfactor riêng, B-tree mặc định 90.

Theo dõi tỷ lệ:

```sql
SELECT relname, n_tup_upd, n_tup_hot_upd,
       round(100.0 * n_tup_hot_upd / NULLIF(n_tup_upd, 0), 1) AS hot_pct
FROM pg_stat_user_tables WHERE n_tup_upd > 0 ORDER BY n_tup_upd DESC LIMIT 10;
```

## 5. Thiết kế để giảm churn

- **Bỏ index không dùng** (`pg_stat_user_indexes.idx_scan = 0` trên mọi node, sau một chu kỳ nghiệp vụ đủ dài). Mỗi index bớt đi là bớt write amplification.
- **Tách cột đổi liên tục** (bộ đếm, `last_seen_at`) sang bảng phụ hẹp.
- **Không update khi không đổi**:

```sql
UPDATE users SET full_name = 'Lan'
WHERE id = 1 AND full_name IS DISTINCT FROM 'Lan';
```

`UPDATE` ghi giá trị y như cũ vẫn tạo phiên bản mới.

- **Gom bộ đếm**: cộng dồn ở ứng dụng hoặc Redis rồi ghi theo lô.
- **Cột `jsonb` lớn**: đổi một key là ghi lại cả giá trị. Tách field nóng ra cột riêng ([JSONB](../09-advanced-sql-patterns/03-jsonb-practical-usage.md)).

## 6. Lỗi thường gặp

- ❌ Đặt `fillfactor = 70` cho mọi bảng. ✅ Chỉ bảng update nhiều và có đo đạc.
- ❌ Index trên `updated_at` cho bảng update liên tục "để phòng khi cần". ✅ Nó làm **mọi** update mất HOT.
- ❌ Kỳ vọng fillfactor chữa bloat do vacuum bị chặn. ✅ Transaction dài cũng chặn page pruning.
- ❌ Đổi fillfactor rồi đo ngay. ✅ Dữ liệu cũ chưa đổi, so sau một chu kỳ ghi.

## 7. Câu hỏi phỏng vấn

> [!question]- HOT update là gì?
> Phiên bản mới nằm cùng page và không cần entry index mới, vì không cột index nào đổi. Index trỏ tới đầu chuỗi trong page.

> [!question]- Vì sao thêm một index có thể làm chậm update không liên quan?
> Nếu index chứa cột hay đổi, mọi update cột đó mất HOT và phải ghi vào tất cả index.

> [!question]- Fillfactor thấp có hại gì?
> Bảng nhiều page hơn: Seq Scan và cache tốn hơn, backup lớn hơn.

## Tham khảo

- [Heap-Only Tuples](https://www.postgresql.org/docs/current/storage-hot.html)
- [CREATE TABLE, storage parameters](https://www.postgresql.org/docs/current/sql-createtable.html#SQL-CREATETABLE-STORAGE-PARAMETERS)

---

⬅️ Trước: [Statistics freshness](03-statistics-freshness-and-planner-health.md) · ➡️ Sau: [Thao tác maintenance an toàn](05-safe-maintenance-operations-and-anti-patterns.md)
