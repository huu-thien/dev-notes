---
title: "Page, tuple, heap: row nằm ở đâu trên đĩa"
status: done
---

# Page, tuple, heap: row nằm ở đâu trên đĩa

> [!summary] Tóm tắt 30 giây
> - Bảng là **heap**: file chia thành page **8 KB**.
> - Mỗi page có header, mảng **line pointer** (mọc từ đầu) và tuple (mọc từ cuối).
> - `ctid = (page, line pointer)` là địa chỉ vật lý, **không ổn định**.
> - Giá trị lớn được nén hoặc đẩy sang bảng **TOAST**.
> - Một row không nằm vắt qua hai page.

## Mục lục

- [1. Từ bảng tới file](#1-từ-bảng-tới-file)
- [2. Cấu trúc một page](#2-cấu-trúc-một-page)
- [3. Tuple header](#3-tuple-header)
- [4. ctid](#4-ctid)
- [5. TOAST: giá trị lớn](#5-toast-giá-trị-lớn)
- [6. Fillfactor, FSM, visibility map](#6-fillfactor-fsm-visibility-map)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Từ bảng tới file

```sql
CREATE TABLE demo_acc (id int PRIMARY KEY, balance int NOT NULL, note text);
INSERT INTO demo_acc VALUES (1,100,'a'), (2,200,'b'), (3,300,'c');

SELECT pg_relation_filepath('demo_acc');   -- base/16388/16701
SELECT current_setting('block_size');      -- 8192
```

`base/<OID database>/<filenode>`. File lớn hơn 1 GB được cắt thành `16701.1`, `16701.2`... Đi kèm có `16701_fsm` (free space map) và `16701_vm` (visibility map).

| Fork | Chứa gì |
|---|---|
| main | Dữ liệu |
| `_fsm` | Page nào còn chỗ trống |
| `_vm` | Page nào all-visible, all-frozen |

Heap **không có thứ tự**. Insert vào bất cứ page nào còn chỗ. Không có `ORDER BY` thì thứ tự trả về không được đảm bảo.

## 2. Cấu trúc một page

```text
┌──────────────────────────────────────────────┐
│ Page header (24 byte)                        │
│ lp1 lp2 lp3 ...   →  (mỗi cái 4 byte)        │
│                    lower                     │
│               vùng trống                     │
│                    upper                     │
│                  ← tuple3  tuple2  tuple1    │
│ special space (index dùng, heap để trống)    │
└──────────────────────────────────────────────┘
```

Xem thật bằng `pageinspect`:

```sql
CREATE EXTENSION pageinspect;

SELECT lower, upper, special, pagesize
FROM page_header(get_raw_page('demo_acc', 0));
```

```text
 lower | upper | special | pagesize
-------+-------+---------+----------
    36 |  8072 |    8192 |     8192
```

`lower = 24 + 3 × 4 = 36`. `upper = 8072` là chỗ tuple cuối cùng bắt đầu. Phần giữa là trống.

```sql
SELECT lp, lp_off, lp_flags, lp_len, t_xmin, t_xmax, t_ctid
FROM heap_page_items(get_raw_page('demo_acc', 0));
```

```text
 lp | lp_off | lp_flags | lp_len | t_xmin | t_xmax | t_ctid
----+--------+----------+--------+--------+--------+--------
  1 |   8152 |        1 |     34 |    825 |      0 | (0,1)
  2 |   8112 |        1 |     34 |    825 |      0 | (0,2)
  3 |   8072 |        1 |     34 |    825 |      0 | (0,3)
```

| `lp_flags` | Nghĩa |
|---|---|
| 0 | unused, dùng lại được |
| 1 | normal, trỏ tới tuple |
| 2 | redirect, trỏ sang line pointer khác (sau khi prune chuỗi HOT) |
| 3 | dead |

Mỗi tuple dài 34 byte nhưng cách nhau 40 byte vì được căn lề 8 byte.

## 3. Tuple header

Header mỗi tuple tối thiểu **23 byte**, cộng null bitmap và padding.

| Trường | Ý nghĩa |
|---|---|
| `t_xmin` | XID đã insert |
| `t_xmax` | XID đã delete, update, **hoặc đang khoá** row. 0 nghĩa là không |
| `t_ctid` | Trỏ tới chính nó, hoặc tới phiên bản mới hơn |
| `t_infomask`, `t_infomask2` | Cờ: xmin đã commit chưa, HOT, frozen... |

Hệ quả thực tế: bảng nhiều row nhỏ tốn đáng kể cho header. Một bảng chỉ có hai cột `int` vẫn tốn khoảng 36 byte mỗi row (kể cả line pointer).

> [!tip] Thứ tự cột ảnh hưởng kích thước
> Kiểu 8 byte (`bigint`, `timestamptz`) cần căn lề 8 byte. Xen kẽ `boolean` và `bigint` tạo padding. Với bảng rất lớn, xếp cột cố định độ rộng từ lớn tới nhỏ rồi mới tới `text`.

## 4. ctid

```sql
SELECT ctid, * FROM demo_acc ORDER BY id;

UPDATE demo_acc SET balance = 150 WHERE id = 1;

SELECT ctid, xmin, xmax, * FROM demo_acc ORDER BY id;
```

```text
 ctid  | xmin | xmax | id | balance | note
-------+------+------+----+---------+------
 (0,4) |  826 |    0 |  1 |     150 | a      <- trước đó là (0,1)
 (0,2) |  825 |    0 |  2 |     200 | b
 (0,3) |  825 |    0 |  3 |     300 | c
```

`id` là định danh của bạn. `ctid` là chi tiết triển khai: đổi khi update (kể cả HOT update), đổi khi `VACUUM FULL`/`REPACK`, và chỗ cũ có thể được row khác dùng lại.

Chỗ dùng `ctid` hợp lệ là thao tác ngắn trong **cùng một câu lệnh**, ví dụ xoá bản trùng của bảng không có khoá:

```sql
DELETE FROM t a USING t b
WHERE a.ctid > b.ctid AND a.email = b.email;
```

❌ Lưu `ctid` vào cache rồi dùng ở request sau.
✅ Dùng primary key.

## 5. TOAST: giá trị lớn

Một tuple phải nằm gọn trong một page. Khi row vượt khoảng **2 KB**, PostgreSQL **nén** các cột độ dài thay đổi, và nếu vẫn lớn thì **chuyển ra bảng TOAST** (cắt thành chunk), trong row chỉ còn con trỏ.

```sql
CREATE TABLE demo_toast(id int, doc text);
INSERT INTO demo_toast VALUES
  (1, repeat('x', 100000)),
  (2, (SELECT string_agg(md5(g::text), '') FROM generate_series(1,3000) g));

SELECT id, length(doc), pg_column_size(doc) AS stored, pg_column_compression(doc)
FROM demo_toast;
```

```text
 id | length | stored | pg_column_compression
----+--------+--------+-----------------------
  1 | 100000 |   1156 | pglz
  2 |  96000 |  96000 |
```

```sql
SELECT pg_relation_size('demo_toast') AS heap, pg_table_size('demo_toast') AS with_toast;
--  heap | with_toast
--  8192 |     155648
```

Chuỗi lặp nén còn 1156 byte. Chuỗi md5 gần ngẫu nhiên không nén được nên nằm nguyên ở bảng TOAST.

| Cột storage | Nén | Đẩy ra ngoài |
|---|---|---|
| `EXTENDED` (mặc định cho `text`, `jsonb`) | Có | Có |
| `EXTERNAL` | Không | Có. `substring` nhanh hơn |
| `MAIN` | Có | Chỉ khi hết cách |
| `PLAIN` | Không | Không |

Thuật toán nén là `default_toast_compression`: mặc định `pglz` tới bản 18, **`lz4` từ bản 19**. Bản 14 trở lên đặt được theo cột: `ALTER TABLE t ALTER COLUMN doc SET COMPRESSION lz4` (chỉ áp cho dữ liệu ghi mới).

Hệ quả:

- `SELECT *` trên bảng có JSONB lớn phải đọc và giải nén TOAST. Chỉ chọn cột cần.
- Sửa một key trong JSONB lớn **ghi lại toàn bộ** giá trị.
- `UPDATE` không đụng cột TOAST thì dùng lại con trỏ cũ, không sao chép.

## 6. Fillfactor, FSM, visibility map

- **fillfactor** (heap mặc định 100): insert chỉ lấp page tới tỷ lệ này, phần còn lại dành cho update cùng page. Xem [HOT update](02-mvcc-row-versions.md#5-hot-update).
- **FSM**: nơi tra page còn chỗ cho tuple mới.
- **Visibility map**: 2 bit mỗi page (all-visible, all-frozen). All-visible cho phép Index Only Scan và để vacuum bỏ qua page.

```sql
CREATE EXTENSION pg_visibility;
SELECT * FROM pg_visibility_map('demo_acc');
--  blkno | all_visible | all_frozen
--      0 | t           | f            (sau VACUUM)
```

Kích thước:

```sql
SELECT pg_size_pretty(pg_relation_size('orders'))       AS heap,
       pg_size_pretty(pg_table_size('orders'))          AS heap_toast_maps,
       pg_size_pretty(pg_indexes_size('orders'))        AS indexes,
       pg_size_pretty(pg_total_relation_size('orders')) AS total;
```

## 7. Lỗi thường gặp

❌ Nghĩ `Seq Scan` tốn theo số row còn sống.
✅ Nó đọc **mọi page**, kể cả page toàn dead tuple hoặc trống. Bảng bloat 10 lần thì quét chậm gần 10 lần.

❌ Lưu file lớn (ảnh, video) trong `bytea` rồi ngạc nhiên backup chậm.
✅ Lưu ở object storage, database giữ đường dẫn và metadata.

❌ Đoán kích thước bảng bằng `pg_relation_size` khi bảng có JSONB lớn.
✅ Hàm đó không tính TOAST. Dùng `pg_table_size` hoặc `pg_total_relation_size`.

## 8. Câu hỏi phỏng vấn

> [!question]- `ctid` là gì, dùng làm khoá được không?
> Địa chỉ vật lý (page, line pointer) của một phiên bản row. Không dùng làm khoá vì đổi khi update hoặc viết lại bảng, và chỗ cũ được tái sử dụng.

> [!question]- Line pointer để làm gì, sao index không trỏ thẳng offset byte?
> Gián tiếp một cấp cho phép dồn tuple trong page (prune, vacuum) mà `ctid` không đổi, và cho phép redirect trong chuỗi HOT.

> [!question]- Một row chứa JSON 5 MB được lưu thế nào?
> Nén, rồi cắt thành chunk khoảng 2 KB trong bảng TOAST. Row chính giữ con trỏ. Một giá trị tối đa 1 GB.

## Tham khảo

- [Database Page Layout](https://www.postgresql.org/docs/current/storage-page-layout.html)
- [TOAST](https://www.postgresql.org/docs/current/storage-toast.html)
- [pageinspect](https://www.postgresql.org/docs/current/pageinspect.html)
- [Free Space Map](https://www.postgresql.org/docs/current/storage-fsm.html), [Visibility Map](https://www.postgresql.org/docs/current/storage-vm.html)

---

Trước: [Mục lục chương](README.md) · Sau: [MVCC và phiên bản row](02-mvcc-row-versions.md)
