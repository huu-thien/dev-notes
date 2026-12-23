---
title: "JSON và JSONB: kiểu dữ liệu, toán tử, hàm và index"
status: done
---

# JSON và JSONB: kiểu dữ liệu, toán tử, hàm và index

> [!summary] Tóm tắt 30 giây
> - `json` lưu **nguyên văn text**. `jsonb` lưu **dạng nhị phân đã phân tích**, có toán tử chứa và index GIN. Mặc định chọn `jsonb`.
> - `->` trả `jsonb`, `->>` trả `text`.
> - Index GIN phục vụ `@>`, `?`. Nó **không** phục vụ `data->>'k' = 'v'`: cái đó cần expression index.
> - Đổi một key là ghi lại cả giá trị. Field nóng và field cần ràng buộc nên là cột thật.

## Mục lục

- [1. json so với jsonb](#1-json-so-với-jsonb)
- [2. Khi nào dùng JSONB](#2-khi-nào-dùng-jsonb)
- [3. Toán tử đọc](#3-toán-tử-đọc)
- [4. Toán tử kiểm tra](#4-toán-tử-kiểm-tra)
- [5. Sửa dữ liệu](#5-sửa-dữ-liệu)
- [6. Hàm mở JSON thành dòng và cột](#6-hàm-mở-json-thành-dòng-và-cột)
- [7. Hàm dựng JSON](#7-hàm-dựng-json)
- [8. SQL/JSON path và JSON_TABLE](#8-sqljson-path-và-json_table)
- [9. Index](#9-index)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. json so với jsonb

```sql
SELECT '{"a":1,  "b":2, "a":3}'::json AS json, '{"a":1,  "b":2, "a":3}'::jsonb AS jsonb;
--  {"a":1,  "b":2, "a":3}   |   {"a": 3, "b": 2}
```

| | `json` | `jsonb` |
|---|---|---|
| Lưu trữ | Bản sao text | Nhị phân |
| Khoảng trắng, thứ tự key, key trùng | Giữ nguyên | Bỏ khoảng trắng, không giữ thứ tự, key trùng lấy giá trị **cuối** |
| Ghi | Rẻ hơn (chỉ kiểm tra cú pháp) | Tốn chi phí chuyển đổi |
| Đọc, truy vấn | Phân tích lại mỗi lần | Nhanh |
| `@>`, `?`, GIN | Không | Có |
| `=` | Không có | Có |

Với `json` vẫn tạo được **expression index** trên `(col->>'k')`, chỉ là không có GIN. Dùng `json` khi phải giữ nguyên văn (lưu payload để đối chiếu chữ ký).

## 2. Khi nào dùng JSONB

| Hợp | Không hợp |
|---|---|
| Thuộc tính khác nhau theo loại sản phẩm | Field luôn có, hay lọc, hay join → cột thường |
| Payload webhook, event cần giữ nguyên cấu trúc | Cần foreign key, `NOT NULL`, kiểu chặt |
| Cấu hình, preference ít khi truy vấn sâu | Bộ đếm update liên tục |

Trong pack: `products.metadata`, `event_payloads.payload`. Ràng buộc tối thiểu:

```sql
ALTER TABLE products ADD CONSTRAINT metadata_is_object CHECK (jsonb_typeof(metadata) = 'object');
```

## 3. Toán tử đọc

Bảng ví dụ:

```sql
CREATE TABLE u2 (id int, name text, metadata jsonb);
INSERT INTO u2 VALUES
 (1,'Alice','{"age":30,"preferences":{"color":"blue","category":["electronics","books"]}}'),
 (2,'Bob',  '{"age":40,"preferences":{"color":"red","category":["home","garden"]}}');
```

| Toán tử | Nhận | Trả | Ý nghĩa |
|---|---|---|---|
| `->` | `text` hoặc `int` | json/jsonb | Lấy field, hoặc phần tử mảng (số âm đếm từ cuối) |
| `->>` | `text` hoặc `int` | `text` | Như trên, ra text |
| `#>` | `text[]` (đường dẫn) | json/jsonb | Đi sâu theo đường dẫn |
| `#>>` | `text[]` | `text` | Như trên, ra text |
| `jb['a']['b']` | subscript (PG14+) | `jsonb` | Đọc và **gán** |

```sql
SELECT metadata->'preferences'->>'color' AS color,
       metadata#>>'{preferences,category,0}' AS first_cat,
       pg_typeof(metadata->'age') AS t1, pg_typeof(metadata->>'age') AS t2
FROM u2 WHERE id = 1;
-- blue | electronics | jsonb | text

SELECT '[10,20,30]'::jsonb->-1 AS last, '[10,20,30]'::jsonb->>1 AS second;   -- 30 | 20
```

Đường dẫn không tồn tại trả `NULL`, không lỗi. So sánh số phải ép kiểu: `(metadata->>'age')::int > 35`.

## 4. Toán tử kiểm tra

Chỉ có ở `jsonb`:

| Toán tử | Ý nghĩa |
|---|---|
| `a @> b` | `a` chứa `b` (đệ quy theo cấu trúc) |
| `b <@ a` | `b` nằm trong `a` |
| `jb ? 'k'` | Có key (hoặc phần tử chuỗi trong mảng) `k` ở **tầng trên cùng** |
| `jb ?\| array['a','b']` | Có ít nhất một |
| `jb ?& array['a','b']` | Có tất cả |
| `a = b` | Bằng nhau |

```sql
SELECT id FROM u2 WHERE metadata @> '{"preferences":{"category":["books"]}}';   -- 1
SELECT id FROM u2 WHERE metadata->'preferences'->'category' ? 'electronics';    -- 1
SELECT metadata ? 'age', metadata ?| array['x','age'], metadata ?& array['x','age']
FROM u2 WHERE id = 1;                                                           -- t | t | f
```

> [!note]
> Trong `psql` viết `?` bình thường. Ghi chú cũ dùng `\?` trong câu SQL là sai. Một số driver (JDBC, PDO) hiểu `?` là placeholder: escape thành `??` hoặc dùng hàm `jsonb_exists()`.

## 5. Sửa dữ liệu

| Thao tác | Cách viết |
|---|---|
| Gộp object (**nông**) | `a \|\| b` |
| Xoá key | `jb - 'k'`, `jb - array['a','b']` |
| Xoá phần tử mảng theo vị trí | `jb - 1` |
| Xoá theo đường dẫn | `jb #- '{a,b}'` |
| Đặt giá trị | `jsonb_set(jb, path, value, create_if_missing default true)` |
| Chèn mới | `jsonb_insert(jb, path, value, insert_after default false)` |

```sql
SELECT '{"a":1,"n":{"x":1}}'::jsonb || '{"n":{"y":2}}';   -- {"a": 1, "n": {"y": 2}}   key x MẤT
SELECT '{"a":1,"b":2}'::jsonb - 'a';                       -- {"b": 2}
SELECT jsonb_set('{"name":"A","age":30}', '{age}', '35');  -- {"age": 35, "name": "A"}
SELECT jsonb_insert('{"tags":["a","c"]}', '{tags,1}', '"b"'); -- {"tags": ["a", "b", "c"]}
SELECT jsonb_insert('{"age":30}', '{age}', '31');          -- ERROR: cannot replace existing key
```

Hai bẫy của `jsonb_set`:

```sql
SELECT jsonb_set('{}', '{x,y}', '1');       -- {}     không tự tạo object cha
SELECT jsonb_set('{"a":1}', '{a}', NULL);   -- NULL   SQL NULL làm MẤT cả giá trị
SELECT jsonb_set_lax('{"a":1}', '{a}', NULL, true, 'delete_key');  -- {}
```

`UPDATE` bằng subscript và `||`:

```sql
UPDATE u2 SET metadata['preferences']['color'] = '"green"', metadata['vip'] = 'true'
WHERE id = 1 RETURNING metadata;
-- {"age": 30, "vip": true, "preferences": {"color": "green", "category": [...]}}

UPDATE products SET metadata = metadata || '{"address":"DN"}'
WHERE sku = 'SKU-1' RETURNING metadata;
```

Giá trị gán phải là JSON hợp lệ: chuỗi viết `'"green"'`.

## 6. Hàm mở JSON thành dòng và cột

Mỗi hàm `jsonb_*` có bản `json_*` tương ứng.

| Hàm | Trả về |
|---|---|
| `jsonb_each(jb)` / `jsonb_each_text` | Cặp `key, value` (`jsonb` / `text`) |
| `jsonb_object_keys` | Danh sách key |
| `jsonb_array_elements` / `_text` | Từng phần tử mảng |
| `jsonb_array_length` | Độ dài mảng |
| `jsonb_extract_path` / `_text` | Như `#>` / `#>>` |
| `jsonb_to_record` / `jsonb_to_recordset` | Object / mảng object thành cột, phải khai báo kiểu |
| `jsonb_populate_record(NULL::kiểu, jb)` | Đổ vào composite type có sẵn |
| `jsonb_strip_nulls` | Bỏ field có giá trị `null` (không bỏ `null` trong mảng) |
| `jsonb_typeof` | `object`, `array`, `string`, `number`, `boolean`, `null` |

```sql
SELECT e.key, e.value FROM u2, jsonb_each(metadata) e WHERE id = 2;
-- age | 40  ;  preferences | {"color": "red", "category": ["home", "garden"]}

SELECT * FROM jsonb_to_recordset('[{"a":1,"b":"foo"},{"a":"2","c":"bar"}]') AS x(a int, b text);
-- 1 | foo  ;  2 | NULL

SELECT u2.id, c.cat
FROM u2 CROSS JOIN LATERAL jsonb_array_elements_text(metadata#>'{preferences,category}') AS c(cat);

SELECT jsonb_strip_nulls('[{"f1":1,"f2":null},2,null,3]');   -- [{"f1": 1}, 2, null, 3]
```

## 7. Hàm dựng JSON

```sql
SELECT jsonb_build_object('user', name, 'age', (metadata->>'age')::int) FROM u2;
-- {"age": 30, "user": "Alice"}

SELECT jsonb_build_object(
         'order_id', o.id,
         'user', jsonb_build_object('name', u.full_name, 'email', u.email),
         'items', jsonb_agg(jsonb_build_object('product', p.name, 'qty', i.quantity) ORDER BY i.id)
       ) AS detail
FROM orders o
JOIN users u       ON u.id = o.user_id
JOIN order_items i ON i.order_id = o.id
JOIN products p    ON p.id = i.product_id
WHERE o.id = 2
GROUP BY o.id, u.id;
```

Cùng nhóm: `to_jsonb(row)`, `jsonb_agg`, `jsonb_object_agg`.

## 8. SQL/JSON path và JSON_TABLE

```sql
SELECT jsonb_path_query_array(metadata, '$.preferences.category[*] ? (@ starts with "b")')
FROM u2 WHERE id = 1;                       -- ["books"]
SELECT id FROM u2 WHERE metadata @@ '$.age > 35';   -- 2
```

PostgreSQL 16 thêm vị từ `IS JSON` và các constructor chuẩn `JSON_OBJECT`, `JSON_ARRAY`. **PostgreSQL 17** thêm `JSON_TABLE`, `JSON_QUERY`, `JSON_VALUE`, `JSON_EXISTS` (chưa chạy thử ở đây, môi trường kiểm chứng là 16):

```sql
SELECT jt.*
FROM u2, JSON_TABLE(metadata, '$'
       COLUMNS (age int PATH '$.age', color text PATH '$.preferences.color')) AS jt;
```

PostgreSQL 19 thêm các method chuỗi trong jsonpath (`lower`, `trim`, `replace`, `split_part`...) và `COPY TO ... (FORMAT json)`.

## 9. Index

Số đo trên 200.000 dòng `{"type":..., "uid":..., "x":...}`:

```sql
CREATE INDEX ev_gin      ON ev USING gin (data);                  -- 25 MB
CREATE INDEX ev_gin_path ON ev USING gin (data jsonb_path_ops);   -- 12 MB
CREATE INDEX ev_uid      ON ev (((data->>'uid')::int));           -- 1400 kB
```

| Index | Hỗ trợ | Không hỗ trợ |
|---|---|---|
| GIN `jsonb_ops` (mặc định) | `@>`, `?`, `?\|`, `?&`, `@?`, `@@` | `->>` so sánh, `<`, `>` |
| GIN `jsonb_path_ops` | `@>`, `@?`, `@@` | `?` và các toán tử key |
| B-tree trên biểu thức | `=`, range, `ORDER BY` cho **đúng biểu thức đó** | Key khác |

| Câu lệnh | Plan |
|---|---|
| `WHERE data @> '{"uid":42}'` | Bitmap Index Scan on `ev_gin_path` |
| `WHERE (data->>'uid')::int = 42` | Bitmap Index Scan on `ev_uid` |
| `WHERE data->>'uid' = '42'` | Parallel Seq Scan (không khớp biểu thức) |

Planner không có statistics cho từng key bên trong `jsonb`, nên ước lượng `@>` có thể sai nhiều. Key dùng để lọc thường xuyên nên tách thành cột (hoặc generated column) để có statistics.

## 10. Lỗi thường gặp

- ❌ Nhét mọi thứ vào một cột `data jsonb`. ✅ Cột thật cho field ổn định, JSONB cho phần biến động.
- ❌ Tạo GIN rồi truy vấn bằng `->>`. ✅ Viết `@>` hoặc tạo expression index.
- ❌ `||` để cập nhật object lồng nhau. ✅ `jsonb_set` hoặc subscript.
- ❌ Đọc, sửa ở ứng dụng rồi ghi đè cả document: mất cập nhật đồng thời. ✅ Sửa trong một câu `UPDATE`.
- ❌ Document hàng MB cập nhật liên tục: nằm trong TOAST, ghi lại toàn bộ, sinh bloat.

## 11. Câu hỏi phỏng vấn

> [!question]- Chọn `json` hay `jsonb`?
> Gần như luôn `jsonb`. `json` chỉ khi cần giữ nguyên văn bản đã nhận.

> [!question]- Vì sao có GIN mà query vẫn Seq Scan?
> Toán tử không thuộc operator class, ví dụ `->>`. Hoặc điều kiện quá ít chọn lọc.

> [!question]- Nhược điểm của JSONB so với cột?
> Không có kiểu và foreign key cho field, statistics kém, lặp tên key tốn chỗ, đổi một key ghi lại cả giá trị.

## Tham khảo

- [JSON types](https://www.postgresql.org/docs/current/datatype-json.html)
- [JSON functions and operators](https://www.postgresql.org/docs/current/functions-json.html)
- [GIN](https://www.postgresql.org/docs/current/gin.html)

---

⬅️ Trước: [LATERAL và CTE](02-lateral-and-set-returning-patterns.md) · ➡️ Sau: [Window function](04-window-functions.md)
