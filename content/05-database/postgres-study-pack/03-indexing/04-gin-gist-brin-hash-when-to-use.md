---
title: "GIN, GiST, SP-GiST, BRIN, Hash: chọn loại index"
status: done
---

# GIN, GiST, SP-GiST, BRIN, Hash: chọn loại index

> [!summary] Tóm tắt 30 giây
> - **GIN**: một row chứa nhiều phần tử (JSONB, array, full-text, trigram).
> - **GiST**: quan hệ "chồng lấn, chứa, gần" (range, hình học), exclusion constraint.
> - **BRIN**: bảng lớn mà giá trị tăng theo vị trí vật lý. Cực nhỏ.
> - **Hash**: chỉ `=`.
> - Không chắc thì B-tree.

## Mục lục

- [1. Bảng chọn nhanh](#1-bảng-chọn-nhanh)
- [2. GIN](#2-gin)
- [3. GiST và exclusion constraint](#3-gist-và-exclusion-constraint)
- [4. SP-GiST](#4-sp-gist)
- [5. BRIN](#5-brin)
- [6. Hash](#6-hash)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Bảng chọn nhanh

| Nhu cầu | Index |
|---|---|
| `=`, range, sort, unique | B-tree |
| `jsonb @>`, `?`, `array @>`, `&&`, `tsvector @@` | GIN |
| `LIKE '%x%'` | GIN + `gin_trgm_ops` |
| Range chồng lấn, "không trùng lịch", nearest neighbor | GiST |
| Range thời gian trên bảng append-only khổng lồ | BRIN |
| Chỉ `=` trên giá trị rất dài | Hash (hoặc B-tree) |

## 2. GIN

GIN là **inverted index**: phần tử → danh sách row.

```text
tags: "vip"   -> (3,1) (7,4) ...
tags: "web"   -> (0,1) (0,2) ...
```

```sql
CREATE INDEX idx_ep_gin      ON event_payloads USING gin (payload);                 -- jsonb_ops
CREATE INDEX idx_ep_gin_path ON event_payloads USING gin (payload jsonb_path_ops);
```

| | `jsonb_ops` (mặc định) | `jsonb_path_ops` |
|---|---|---|
| Toán tử | `@>`, `@?`, `@@`, `?`, `?\|`, `?&` | `@>`, `@?`, `@@` |
| Kích thước (300k row) | 4440 kB | 3568 kB |
| Buffer phần index khi tìm `tags: ["vip"]` | 85 | 3 |

```text
SELECT count(*) FROM event_payloads WHERE payload @> '{"tags":["vip"]}';

jsonb_path_ops:  Bitmap Index Scan (rows=300)  Buffers: shared hit=3     Execution 1.2 ms
jsonb_ops:       Bitmap Index Scan (rows=300)  Buffers: shared hit=85    Execution 2.4 ms
```

`jsonb_path_ops` băm cả đường dẫn nên tra chọn lọc hơn, đổi lại không trả lời được câu "có key này không".

GIN **không** phục vụ `->>` so sánh bằng:

```text
WHERE payload->>'user_id' = '42'        -> Seq Scan on event_payloads
CREATE INDEX ON event_payloads ((payload->>'user_id'));
                                        -> Bitmap Index Scan on idx_ep_user
```

Viết thành `payload @> '{"user_id": 42}'` thì GIN dùng được.

Đặc điểm:

- Ghi đắt: một row sinh nhiều entry. `fastupdate` gom vào pending list, sau đó vacuum (hoặc khi list đầy) mới trộn vào, có thể gây độ trễ bất chợt.
- Không trả theo thứ tự, không Index Only Scan, luôn đi qua Bitmap scan.
- Bản 18 build GIN song song được.
- `btree_gin` cho phép ghép cột thường (`tenant_id`) với cột JSONB trong một GIN index.

Full-text search:

```sql
ALTER TABLE products ADD COLUMN search tsvector
  GENERATED ALWAYS AS (to_tsvector('simple', name)) STORED;
CREATE INDEX ON products USING gin (search);
SELECT id FROM products WHERE search @@ websearch_to_tsquery('simple', 'product 42');
```

`STORED` là bắt buộc ở đây: từ bản 18 generated column mặc định là virtual.

## 3. GiST và exclusion constraint

GiST là khung cây tổng quát cho dữ liệu có khái niệm "bao chứa". Ứng dụng đáng giá nhất: **không cho đặt trùng lịch** ở mức database.

```sql
CREATE EXTENSION btree_gist;   -- để dùng "=" của int trong GiST
CREATE TABLE room_bookings (
  room_id int NOT NULL,
  during  tstzrange NOT NULL,
  EXCLUDE USING gist (room_id WITH =, during WITH &&)
);
INSERT INTO room_bookings VALUES (1, '[2026-01-01 09:00, 2026-01-01 10:00)');
INSERT INTO room_bookings VALUES (1, '[2026-01-01 10:00, 2026-01-01 11:00)');  -- OK: [) không chồng
INSERT INTO room_bookings VALUES (1, '[2026-01-01 09:30, 2026-01-01 10:30)');
```

```text
ERROR:  conflicting key value violates exclusion constraint "room_bookings_room_id_during_excl"
```

Không có race condition: hai transaction chèn chồng lịch cùng lúc thì một cái phải chờ rồi lỗi. Bản 18 có thêm cú pháp `PRIMARY KEY (room_id, during WITHOUT OVERLAPS)`.

GiST còn dùng cho PostGIS, `inet`, và tìm gần nhất `ORDER BY location <-> point LIMIT 10`.

> [!warning] Bản 19: `inet`/`cidr` với btree_gist
> Operator class `inet`/`cidr` của `btree_gist` bị lỗi (có thể bỏ sót row) và không còn là mặc định, `pg_upgrade` từ chối cluster còn index loại đó. Kiểm tra trước khi nâng cấp.

## 4. SP-GiST

Cho cấu trúc phân hoạch không cân: quadtree, radix tree. Hay dùng với `inet`, điểm 2D, tiền tố chuỗi (`^@`). Ít gặp trong app thông thường.

## 5. BRIN

**Block Range Index** chỉ lưu min/max cho mỗi dải page (mặc định 128 page).

```sql
CREATE INDEX idx_events_brin ON events USING brin (occurred_at);
```

| Trên 300 000 event | Kích thước |
|---|---|
| Bảng `events` | 22 MB |
| B-tree trên `occurred_at` | 6600 kB |
| BRIN | **24 kB** |

```text
SELECT count(*) FROM events
WHERE occurred_at >= '2025-03-01' AND occurred_at < '2025-03-02';

 Bitmap Heap Scan on events  (actual rows=1440)
   Rows Removed by Index Recheck: 12256
   Heap Blocks: lossy=128
   Buffers: shared hit=133
   ->  Bitmap Index Scan on idx_events_brin  Buffers: shared hit=5
 Execution Time: 1.351 ms
```

BRIN chỉ chỉ ra **dải page có thể chứa**, nên luôn `lossy` và phải recheck.

Cùng dữ liệu nhưng xáo trộn thứ tự vật lý (`CREATE TABLE events_shuf AS SELECT * FROM events ORDER BY random()`):

```text
 correlation: -0.00009
 Planner chọn Seq Scan
 Ép dùng BRIN:  Heap Blocks: lossy=2816   <- đọc toàn bộ bảng
```

BRIN chỉ có giá trị khi `pg_stats.correlation` gần 1 hoặc -1. Update và delete rồi insert vào chỗ trống sẽ làm hỏng tính chất này.

- Page mới chưa được tóm tắt cho tới khi vacuum (hoặc bật `autosummarize`).
- `pages_per_range` nhỏ hơn: chính xác hơn, index to hơn.
- Bản 17 build BRIN song song được. Bản 14 thêm operator class `bloom` và `minmax_multi` chịu được dữ liệu kém tương quan hơn.

## 6. Hash

```sql
CREATE INDEX idx_users_email_hash ON users USING hash (email);
```

528 kB so với 680 kB của B-tree unique trên cùng cột. Chỉ hỗ trợ `=`: không range, không sort, không unique, không nhiều cột. Từ bản 10 đã ghi WAL nên an toàn khi crash và replicate. Lợi ích đủ rõ để chọn thay B-tree chỉ khi key dài và đã đo.

## 7. Lỗi thường gặp

❌ GIN trên cả cột JSONB trong khi chỉ lọc một key.
✅ Expression B-tree trên key đó: nhỏ và nhanh hơn, có range và sort.

❌ BRIN trên `user_id` phân bố ngẫu nhiên.
✅ Kiểm tra `correlation` trước.

❌ Kiểm tra trùng lịch bằng `SELECT` rồi `INSERT`.
✅ Exclusion constraint.

## 8. Câu hỏi phỏng vấn

> [!question]- Index cho JSONB thế nào?
> Containment nhiều key tuỳ ý thì GIN (`jsonb_path_ops` nếu chỉ cần `@>`). Một vài key cố định thì expression index hoặc tách cột.

> [!question]- Bảng log 1 tỷ row, lọc theo thời gian?
> Partition theo thời gian, trong partition dùng BRIN hoặc B-tree tuỳ độ chọn lọc. BRIN cần dữ liệu chèn theo thứ tự thời gian.

## Tham khảo

- [GIN](https://www.postgresql.org/docs/current/gin.html), [GiST](https://www.postgresql.org/docs/current/gist.html), [SP-GiST](https://www.postgresql.org/docs/current/spgist.html)
- [BRIN](https://www.postgresql.org/docs/current/brin.html)
- [JSONB indexing](https://www.postgresql.org/docs/current/datatype-json.html#JSON-INDEXING)
- [Exclusion constraints](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-EXCLUSION)

---

Trước: [Partial, expression](03-partial-expression-and-specialized-indexes.md) · Sau: [Anti-pattern](05-index-anti-patterns.md)
