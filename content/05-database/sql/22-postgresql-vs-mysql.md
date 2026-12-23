---
title: "PostgreSQL và MySQL: khác biệt cần biết"
status: done
---

# PostgreSQL và MySQL: khác biệt cần biết

> [!summary] Tóm tắt 30 giây
> - Cả hai đều tốt cho OLTP. Chọn theo đội ngũ, hệ sinh thái, tính năng cần dùng.
> - Khác biệt hay gây lỗi khi chuyển: **isolation mặc định**, **phân biệt hoa thường**, `||`, DDL có rollback được không, cú pháp upsert, không có `FULL JOIN` / `RETURNING` ở MySQL.
> - Lưu trữ: PostgreSQL dùng heap + MVCC trong bảng (cần vacuum); InnoDB dùng clustered index + undo log.

## Mục lục

- [1. Phiên bản](#1-phiên-bản)
- [2. Kiến trúc](#2-kiến-trúc)
- [3. Cú pháp](#3-cú-pháp)
- [4. Tính năng SQL](#4-tính-năng-sql)
- [5. Hành vi dễ gây lỗi](#5-hành-vi-dễ-gây-lỗi)
- [6. Chọn cái nào](#6-chọn-cái-nào)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

> [!note]
> Cột PostgreSQL đã được chạy thử trên 16.15 ở các bài trước. Cột MySQL dựa trên tài liệu chính thức, **chưa chạy thử**.

## 1. Phiên bản

Tính đến tháng 12/2026:

| | Đang dùng | Ghi chú |
|---|---|---|
| PostgreSQL | 19 (mới nhất), 15 đến 18 còn hỗ trợ | Mỗi major được hỗ trợ 5 năm |
| MySQL | 8.4 LTS, 9.7 LTS, Innovation 26.7 và 26.10 | Sau 9.7, bản Innovation đánh số theo năm.tháng. Production nên chọn LTS |

## 2. Kiến trúc

| | PostgreSQL | MySQL (InnoDB) |
|---|---|---|
| Mô hình kết nối | Một **process** mỗi kết nối, hay cần pooler | Một **thread** mỗi kết nối |
| Lưu bảng | Heap; mọi index trỏ tới vị trí dòng | Clustered index theo primary key |
| Secondary index | Trỏ TID | Chứa primary key, tra thêm một lần |
| Phiên bản cũ | Nằm trong bảng, `VACUUM` dọn | Undo log, purge |
| Storage engine | Một (có table access method) | Nhiều, mặc định InnoDB |
| Mở rộng | Extension mạnh (`PostGIS`, `pgvector`, `TimescaleDB`) | Plugin, component |

Hệ quả: với InnoDB, primary key ngẫu nhiên hoặc dài ảnh hưởng cả bảng và mọi index. Đọc thêm [PostgreSQL khác gì](../postgres-study-pack/00-overview/01-what-makes-postgres-different.md).

## 3. Cú pháp

| Việc | PostgreSQL | MySQL |
|---|---|---|
| Tự tăng | `GENERATED ALWAYS AS IDENTITY` | `AUTO_INCREMENT` |
| Quote định danh | `"name"` | `` `name` `` (hoặc `"` khi bật `ANSI_QUOTES`) |
| Nối chuỗi | `a \|\| b` | `CONCAT(a, b)`; `\|\|` mặc định là OR |
| Upsert | `ON CONFLICT (...) DO UPDATE` | `ON DUPLICATE KEY UPDATE` |
| Trả dòng vừa ghi | `RETURNING` | Không có; `LAST_INSERT_ID()` |
| Gộp chuỗi | `string_agg` | `GROUP_CONCAT` |
| Ép kiểu | `x::int`, `CAST` | `CAST(x AS SIGNED)` |
| Thay NULL | `coalesce` | `COALESCE`, `IFNULL` |
| Regex | `~`, `~*` | `REGEXP` |
| Không phân biệt hoa thường | `ILIKE` | `LIKE` theo collation `_ci` |
| So sánh an toàn với NULL | `IS NOT DISTINCT FROM` | `<=>` |
| JSON | `jsonb`, `->`, `->>`, `@>` | `JSON`, `->`, `->>`, `JSON_CONTAINS` |

## 4. Tính năng SQL

| Tính năng | PostgreSQL | MySQL |
|---|---|---|
| `FULL OUTER JOIN` | Có | Không |
| CTE, window function | Có | Từ 8.0 |
| CTE ghi dữ liệu | Có | Không |
| `INTERSECT`, `EXCEPT` | Có | Từ 8.0.31 |
| `LATERAL` | Có | Từ 8.0.14 |
| `CHECK` được thực thi | Có | Từ 8.0.16 |
| `MERGE` | Từ 15 | Không |
| Materialized view | Có | Không (bản Community) |
| Partial index | Có | Không (dùng generated column) |
| Expression index | Có | Từ 8.0.13 (functional key part) |
| Exclusion constraint | Có | Không |
| Transactional DDL | Có | Không (DDL commit ngầm, chỉ atomic từng câu) |
| `SKIP LOCKED` | Từ 9.5 | Từ 8.0 |

## 5. Hành vi dễ gây lỗi

| Chủ đề | PostgreSQL | MySQL |
|---|---|---|
| Isolation mặc định | Read Committed | Repeatable Read |
| So sánh chuỗi | Phân biệt hoa thường và dấu | Collation mặc định `utf8mb4_0900_ai_ci`: không phân biệt |
| `7 / 2` | `3` | `3.5000` |
| `NULL` khi `ORDER BY ... ASC` | Cuối | Đầu |
| Một lỗi trong transaction | Cả transaction hỏng đến khi rollback | Thường chỉ rollback câu lỗi |
| Chèn sai kiểu / quá dài | Lỗi | Lỗi khi strict mode (mặc định), ngược lại cắt bớt |
| Index cho foreign key | Phải tự tạo | InnoDB tự tạo |
| `GROUP BY` thiếu cột | Lỗi (trừ group theo PK) | Lỗi do `ONLY_FULL_GROUP_BY` mặc định |
| Phân biệt hoa thường tên bảng | Không quote thì gấp về chữ thường | Phụ thuộc hệ điều hành và `lower_case_table_names` |

Kiểm tra nhanh trên PostgreSQL:

```sql
SELECT 7 / 2 AS chia, 'a' || 'b' AS noi, 'An' = 'an' AS bang_nhau;
SELECT x FROM (VALUES (2), (NULL), (1)) t(x) ORDER BY x;
```

Kết quả:

```text
 chia | noi | bang_nhau
------+-----+-----------
    3 | ab  | f
(1 row)

  x
------
    1
    2
 NULL
(3 rows)
```

## 6. Chọn cái nào

| Nghiêng về PostgreSQL | Nghiêng về MySQL |
|---|---|
| Query phức tạp, báo cáo ngay trên OLTP | Đọc ghi đơn giản theo primary key |
| Cần extension (GIS, vector), kiểu dữ liệu phong phú | Đội đã vận hành MySQL lâu |
| Cần ràng buộc chặt (exclusion, partial unique) | Hệ sinh thái sẵn (nhiều CMS, Vitess để shard) |

Khi chuyển đổi: chạy lại test trên database đích, rà collation, `NULL` ordering, isolation, hàm ngày giờ. Đừng test trên SQLite rồi chạy production trên database khác.

## 7. Câu hỏi phỏng vấn

> [!question]- Khác biệt lớn nhất về lưu trữ?
> InnoDB gom dòng theo primary key; PostgreSQL lưu heap và index trỏ vào, MVCC cần vacuum.

> [!question]- Chuyển MySQL sang PostgreSQL hay vấp gì?
> Phân biệt hoa thường, backtick, `||`, `GROUP_CONCAT`, `ON DUPLICATE KEY`, chia số nguyên, transaction hỏng sau lỗi.

## Tham khảo

- [PostgreSQL: Versioning Policy](https://www.postgresql.org/support/versioning/)
- [PostgreSQL 19 release notes](https://www.postgresql.org/docs/19/release-19.html)
- [MySQL 9.7 Reference Manual](https://dev.mysql.com/doc/refman/9.7/en/)
- [MySQL 26.10 release notes](https://dev.mysql.com/doc/relnotes/mysql/26.10/en/news-26-10-0.html)

---

- Trước đó: [Tối ưu query](21-query-optimization.md)
- Tiếp theo: [Bài tập thực hành](23-exercises.md)
