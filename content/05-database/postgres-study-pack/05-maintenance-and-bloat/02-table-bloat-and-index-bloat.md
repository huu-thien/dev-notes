---
title: "Table bloat và index bloat"
status: done
---

# Table bloat và index bloat

> [!summary] Tóm tắt 30 giây
> - Bảng "to" có ba nguyên nhân: **dữ liệu thật**, **free space có chủ đích**, hoặc **bloat**. Chỉ cái cuối cần xử lý.
> - Table bloat đến từ dead tuple không được dọn kịp. Index bloat còn đến từ **page thưa** sau xoá và page split.
> - `VACUUM` không co file. Index bloat chữa bằng `REINDEX CONCURRENTLY`, table bloat nặng bằng cách viết lại bảng.
> - **Đo** bằng `pgstattuple` / `pgstatindex` trước khi làm gì.

## Mục lục

- [1. Bloat là gì](#1-bloat-là-gì)
- [2. Table bloat](#2-table-bloat)
- [3. Index bloat](#3-index-bloat)
- [4. Đo bloat](#4-đo-bloat)
- [5. Khi nào bloat làm chậm](#5-khi-nào-bloat-làm-chậm)
- [6. Xử lý](#6-xử-lý)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Bloat là gì

**Bloat** là phần dung lượng của bảng hoặc index không chứa dữ liệu còn sống **và** vượt quá mức dự phòng hợp lý. Bảng được ghi liên tục luôn có một ít free space, đó là trạng thái ổn định.

```mermaid
flowchart TD
    B["Bảng chiếm nhiều đĩa"] --> A["Dữ liệu sống thật sự nhiều"]
    B --> C["Free space do fillfactor hoặc chu kỳ update-vacuum"]
    B --> D["Bloat: chỗ trống lớn kéo dài, không được dùng lại"]
```

## 2. Table bloat

Hình thành khi tốc độ sinh dead tuple vượt tốc độ dọn, hoặc việc dọn bị chặn ([mục 8 bài trước](01-autovacuum-vacuum-analyze-freeze.md#8-điều-gì-chặn-việc-dọn)). Ba kịch bản hay gặp:

| Kịch bản | Ví dụ | Vì sao chỗ trống không co lại |
|---|---|---|
| Một job `UPDATE` cả bảng | Migration backfill cột mới | Bảng phình gấp đôi, free space chỉ được dùng nếu còn ghi tiếp |
| Xoá hàng loạt dữ liệu cũ | `DELETE` log 1 năm trước | Page rỗng nằm giữa file, không truncate được |
| Update dồn vào ít dòng khi vacuum bị chặn | `products.stock` trong lúc có transaction dài | Chuỗi phiên bản dài ra |

Số đo thật từ bảng 100.000 dòng ([ví dụ đầy đủ](01-autovacuum-vacuum-analyze-freeze.md#3-chạy-thử-dead-tuple-và-kích-thước-file)): update toàn bảng làm heap từ 13 MB lên 27 MB. Sau `VACUUM` file vẫn 27 MB với `free_percent = 50.08`.

Backfill không gây phình: chia lô nhỏ, commit từng lô, để autovacuum dùng lại chỗ giữa các lô.

```sql
-- chạy lặp lại đến khi "UPDATE 0", mỗi lần là một transaction
UPDATE orders SET updated_at = created_at
WHERE id IN (SELECT id FROM orders WHERE updated_at <> created_at LIMIT 5000);
```

## 3. Index bloat

B-tree không tự gộp các page thưa. Page chỉ được trả lại cho index khi **rỗng hoàn toàn**. Nguồn gốc:

- **Xoá rải rác**: mỗi leaf page còn vài entry.
- **Update không HOT**: mỗi phiên bản mới thêm entry vào **mọi** index.
- **Page split** với key chèn ngẫu nhiên (ví dụ UUIDv4). Key tăng dần (identity, `uuidv7()` từ PG18) split ở mép phải nên đặc hơn.

Hai cơ chế giảm bloat có sẵn: **deduplication** (PostgreSQL 13) gộp key trùng, và **bottom-up deletion** (PostgreSQL 14) dọn phiên bản cũ ngay trước khi phải split.

Ví dụ thật: chèn 200.000 dòng, xoá 90% rải đều, vacuum.

```sql
CREATE TABLE ib (id int PRIMARY KEY) WITH (autovacuum_enabled = off);
INSERT INTO ib SELECT generate_series(1, 200000);
DELETE FROM ib WHERE id % 10 <> 0;
VACUUM ib;

SELECT pg_size_pretty(pg_relation_size('ib_pkey')) AS size,
       (SELECT avg_leaf_density FROM pgstatindex('ib_pkey')) AS density;

REINDEX INDEX CONCURRENTLY ib_pkey;
```

| | Kích thước | `avg_leaf_density` |
|---|---:|---:|
| Sau `DELETE` + `VACUUM` | 4408 kB | 9.26 |
| Sau `REINDEX CONCURRENTLY` | 456 kB | 89.5 |

Đối chiếu: nếu xoá **một dải liền** (90% id nhỏ nhất) thì nhiều leaf page rỗng hẳn, được đưa vào danh sách dùng lại, mật độ phần còn lại vẫn cao.

## 4. Đo bloat

| Công cụ | Đo được | Chi phí |
|---|---|---|
| `pg_relation_size`, `pg_total_relation_size` | Kích thước thô | Rất rẻ, không nói được có bloat không |
| `pg_stat_user_tables.n_dead_tup` | Ước lượng dead tuple chưa dọn | Rẻ, **không** thấy free space |
| `pgstattuple_approx('t')` | Dead và free, dựa trên visibility map | Vừa |
| `pgstattuple('t')` | Chính xác | Đọc toàn bộ bảng |
| `pgstatindex('i')` | Mật độ leaf của B-tree | Đọc toàn bộ index |
| Query ước lượng bloat (cộng đồng) | Suy từ statistics | Rẻ, sai số lớn |

```sql
SELECT * FROM pgstattuple_approx('jobs_demo');
SELECT avg_leaf_density, leaf_fragmentation FROM pgstatindex('jobs_demo_pkey');
```

Cách đọc: B-tree mới xây có `avg_leaf_density` gần 90 (fillfactor mặc định của B-tree là 90). Khoảng 70 là bình thường với index đang được ghi. Dưới 50 và bảng không còn lấp lại thì đáng xây lại. Với bảng, `free_percent` cao **kéo dài** và size không giảm nhu cầu mới là bloat.

> [!tip]
> Theo dõi kích thước theo thời gian có giá trị hơn một con số tại một thời điểm: bảng ổn định ở 30% free khác hẳn bảng tăng đều trong khi số dòng đứng yên.

## 5. Khi nào bloat làm chậm

| Tác động | Cơ chế |
|---|---|
| Seq Scan chậm | Đọc cả page rỗng |
| Cache kém hiệu quả | `shared_buffers` chứa page loãng, working set không còn vừa RAM |
| Index-only scan phải về heap | Visibility map chưa cập nhật khi vacuum không theo kịp |
| Backup, restore vật lý, replica lâu hơn | Dung lượng lớn hơn |

Nếu query chính đi qua index trên tập nhỏ và dữ liệu vẫn nằm trong cache, bloat có thể chỉ là chi phí lưu trữ.

## 6. Xử lý

| Cách | Áp dụng | Lock | Cần thêm đĩa |
|---|---|---|---|
| Sửa nguyên nhân (ngưỡng autovacuum, transaction dài, fillfactor) | Luôn làm trước | Không | Không |
| `REINDEX INDEX CONCURRENTLY` | Index bloat | Không chặn đọc/ghi | Cỡ index mới |
| `VACUUM FULL` | Table bloat, chấp nhận downtime | `ACCESS EXCLUSIVE` | Cỡ bảng + index mới |
| `REPACK (CONCURRENTLY)` (**PostgreSQL 19**) | Table bloat, hệ thống đang chạy | `ACCESS EXCLUSIVE` chỉ ở bước tráo file | Cỡ bảng + index, và một replication slot |
| `pg_repack` (extension) | Như trên, cho PG18 trở về trước | Lock ngắn đầu và cuối | Cỡ bảng + index |
| Partition rồi `DROP` partition cũ | Dữ liệu theo vòng đời | Xem [chương 06](../06-partitioning-and-large-tables/04-retention-archival-and-drop-partition-patterns.md) | Không |

`REPACK` và `pg_repack` yêu cầu bảng có primary key (hoặc replica identity là unique index).

## 7. Lỗi thường gặp

- ❌ Thấy bảng 50 GB là chạy `VACUUM FULL`. ✅ Đo `pgstattuple_approx` trước, kiểm tra xem bảng còn ghi tiếp không.
- ❌ Cron `REINDEX DATABASE` hằng tuần. ✅ Chỉ reindex index có mật độ thấp đo được.
- ❌ `REINDEX` không có `CONCURRENTLY` trên production. ✅ Dùng `CONCURRENTLY`. Nếu nó thất bại sẽ để lại index `INVALID` hậu tố `_ccnew`, phải `DROP INDEX`.
- ❌ Xoá 100 triệu dòng trong một `DELETE`. ✅ Xoá theo lô, hoặc partition và drop.
- ❌ Coi `n_dead_tup = 0` là không bloat. ✅ Sau vacuum, bloat nằm ở free space, cột này không thấy.

## 8. Câu hỏi phỏng vấn

> [!question]- Bảng 50 GB nhưng chỉ 2 triệu dòng, làm gì?
> Xác nhận trước: dòng rộng hay TOAST lớn (`pg_total_relation_size` so `pg_relation_size`), free space bao nhiêu (`pgstattuple`). Nếu là bloat: tìm vì sao sinh ra, sửa, rồi mới viết lại bảng bằng `REPACK CONCURRENTLY` hoặc `pg_repack`.

> [!question]- Vì sao index phình nhanh hơn bảng?
> Update không HOT thêm entry vào mọi index, và B-tree không gộp page thưa, chỉ tái dùng page rỗng hoàn toàn.

> [!question]- `VACUUM` dọn index bloat không?
> Nó xoá entry chết và tái dùng page rỗng, nhưng không nén các page thưa. Cần `REINDEX`.

## Tham khảo

- [pgstattuple](https://www.postgresql.org/docs/current/pgstattuple.html)
- [REINDEX](https://www.postgresql.org/docs/current/sql-reindex.html)
- [REPACK (PostgreSQL 19)](https://www.postgresql.org/docs/19/sql-repack.html)

---

⬅️ Trước: [Autovacuum, VACUUM, ANALYZE, FREEZE](01-autovacuum-vacuum-analyze-freeze.md) · ➡️ Sau: [Statistics freshness](03-statistics-freshness-and-planner-health.md)
