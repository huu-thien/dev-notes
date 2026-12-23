---
title: "SQL injection"
status: done
---

# SQL injection

> [!summary] Tóm tắt 30 giây
> - Xảy ra khi **dữ liệu** người dùng bị ghép vào **mã** SQL.
> - Cách chặn chính: **parameterized query** (tham số tách khỏi câu lệnh).
> - Tên bảng, cột, hướng sắp xếp không tham số hóa được: dùng **allowlist**.
> - ORM không miễn nhiễm: raw query ghép chuỗi vẫn dính.

## Mục lục

- [1. Lỗ hổng trông thế nào](#1-lỗ-hổng-trông-thế-nào)
- [2. Các dạng tấn công](#2-các-dạng-tấn-công)
- [3. Parameterized query](#3-parameterized-query)
- [4. Phần không tham số hóa được](#4-phần-không-tham-số-hóa-được)
- [5. Dynamic SQL trong database](#5-dynamic-sql-trong-database)
- [6. Phòng thủ nhiều lớp](#6-phòng-thủ-nhiều-lớp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Lỗ hổng trông thế nào

```ts
// ❌ KHÔNG BAO GIỜ làm vậy
const sql = `SELECT * FROM users WHERE email = '${email}' AND password_hash = '${hash}'`;
```

Với `email` là `' OR '1'='1' --`, câu lệnh thành:

```sql
SELECT * FROM users WHERE email = '' OR '1'='1' --' AND password_hash = '...'
```

Phần sau `--` là comment, điều kiện mật khẩu biến mất.

Tự thử bằng Python và SQLite (chạy được ngay, không cần server):

```python
import sqlite3
db = sqlite3.connect(':memory:')
db.execute('CREATE TABLE users (id INTEGER, email TEXT)')
db.executemany('INSERT INTO users VALUES (?, ?)', [(1, 'an@example.com'), (2, 'binh@example.com')])

evil = "' OR '1'='1"
print(db.execute(f"SELECT * FROM users WHERE email = '{evil}'").fetchall())   # ghép chuỗi
print(db.execute('SELECT * FROM users WHERE email = ?', (evil,)).fetchall())  # tham số
```

```text
[(1, 'an@example.com'), (2, 'binh@example.com')]
[]
```

## 2. Các dạng tấn công

| Dạng | Cách lấy dữ liệu |
|---|---|
| Union based | Nối `UNION SELECT` để đọc bảng khác |
| Error based | Ép lỗi có chứa dữ liệu |
| Boolean blind | So sự khác nhau của trang khi điều kiện đúng / sai |
| Time blind | `pg_sleep`, `SLEEP` rồi đo thời gian |
| Stacked queries | Thêm `; DROP TABLE ...` khi driver cho chạy nhiều câu |
| Second order | Payload được lưu trước, lần sau bị ghép vào câu khác |

Vì thế dữ liệu **đọc từ database ra** cũng không được coi là an toàn để ghép chuỗi.

## 3. Parameterized query

```ts
// ✅ node-postgres
await pool.query('SELECT * FROM users WHERE email = $1', [email]);
```

```ts
// ✅ Prisma: tagged template tự tham số hóa
await prisma.$queryRaw`SELECT * FROM users WHERE email = ${email}`;
// ❌ $queryRawUnsafe với chuỗi đã ghép
```

```csharp
// ✅ EF Core
var users = db.Users.FromSql($"SELECT * FROM users WHERE email = {email}");
// ❌ FromSqlRaw("... '" + email + "'")
```

Server nhận cấu trúc câu lệnh và giá trị riêng, giá trị không bao giờ được phân tích như SQL:

```sql
PREPARE find_customer(text) AS SELECT id, name FROM customers WHERE email = $1;
EXECUTE find_customer('an@example.com');
EXECUTE find_customer($q$' OR '1'='1$q$);
```

Kết quả:

```text
 id | name
----+------
  1 | An
(1 row)

 id | name
----+------
(0 rows)
```

Danh sách `IN` có độ dài thay đổi: truyền một mảng.

```ts
await pool.query('SELECT * FROM users WHERE id = ANY($1::int[])', [ids]);
```

## 4. Phần không tham số hóa được

```ts
const SORTABLE = { name: 'name', created: 'created_at' } as const;
const column = SORTABLE[req.query.sort as keyof typeof SORTABLE] ?? 'created_at';
const dir = req.query.dir === 'asc' ? 'ASC' : 'DESC';
await pool.query(`SELECT id, name FROM products ORDER BY ${column} ${dir} LIMIT $1`, [limit]);
```

Với object thường, khóa như `toString` vẫn tra ra giá trị từ prototype; dùng `Object.hasOwn` hoặc `Map` cho chắc.

`LIKE` cần thêm một bước: `%` và `_` trong input là ký tự đại diện. Tham số hóa chặn injection nhưng không chặn việc người dùng gõ `%` để quét cả bảng.

```ts
const escaped = term.replace(/[\\%_]/g, '\\$&');
await pool.query('SELECT * FROM products WHERE name ILIKE $1', [`%${escaped}%`]);
```

## 5. Dynamic SQL trong database

Stored procedure không tự an toàn: `EXECUTE` chuỗi ghép vẫn injection.

```sql
CREATE FUNCTION count_where(p_table text, p_city text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  EXECUTE format('SELECT count(*) FROM %I WHERE city = $1', p_table) INTO n USING p_city;
  RETURN n;
END
$$;

SELECT count_where('customers', 'Hà Nội');
SELECT count_where('customers; DROP TABLE orders', 'x');
```

Kết quả:

```text
 count_where
-------------
           2
(1 row)

ERROR:  relation "customers; DROP TABLE orders" does not exist
LINE 1: SELECT count(*) FROM "customers; DROP TABLE orders" WHERE ci...
                             ^
QUERY:  SELECT count(*) FROM "customers; DROP TABLE orders" WHERE city = $1
CONTEXT:  PL/pgSQL function count_where(text,text) line 4 at EXECUTE
```

`%I` quote định danh, `%L` quote literal, `USING` truyền giá trị. Đừng dùng `%s` cho dữ liệu ngoài.

## 6. Phòng thủ nhiều lớp

| Lớp | Việc làm |
|---|---|
| Chính | Parameterized query khắp nơi, allowlist cho định danh |
| Quyền | Tài khoản ứng dụng chỉ có quyền cần thiết, không superuser |
| Input | Validate kiểu, độ dài (bổ sung, không thay thế tham số hóa) |
| Lỗi | Không trả thông báo lỗi database cho client |
| Kiểm tra | Lint rule cấm ghép chuỗi SQL, review raw query, quét SAST |

Escape thủ công và WAF chỉ là lớp phụ, dễ bị vượt. NoSQL cũng có injection (ví dụ nhận object `{ "$ne": null }` từ JSON thay cho chuỗi).

## 7. Câu hỏi phỏng vấn

> [!question]- Prepared statement chặn injection vì sao?
> Cấu trúc câu lệnh được phân tích trước, giá trị gửi riêng và luôn là dữ liệu.

> [!question]- Dùng ORM thì có cần lo không?
> Có, ở mọi chỗ viết raw SQL hoặc truyền tên cột do người dùng chọn.

> [!question]- Order by theo cột người dùng chọn?
> Ánh xạ qua allowlist sang tên cột cố định.

## Tham khảo

- [OWASP: SQL Injection Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html)
- [PostgreSQL: Executing Dynamic Commands](https://www.postgresql.org/docs/current/plpgsql-statements.html#PLPGSQL-STATEMENTS-EXECUTING-DYN)

---

- Trước đó: [Phân trang](19-pagination.md)
- Tiếp theo: [Tối ưu query](21-query-optimization.md)
