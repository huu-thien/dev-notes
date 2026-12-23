---
title: "Mô hình hóa dữ liệu và chuẩn hóa"
status: done
---

# Mô hình hóa dữ liệu và chuẩn hóa

> [!summary] Tóm tắt 30 giây
> - Mô hình hóa: tìm **thực thể**, **quan hệ** (1-1, 1-N, N-N) và **luật nghiệp vụ**, rồi chuyển thành bảng, khóa, constraint.
> - Chuẩn hóa: mỗi sự thật được ghi **một chỗ**, tránh anomaly khi thêm, sửa, xóa.
> - Câu nhớ 3NF/BCNF: cột không phải khóa phụ thuộc vào "khóa, cả khóa, và không gì ngoài khóa".
> - Denormalize khi đã **đo** thấy cần, và phải biết ai giữ các bản sao đồng bộ.

## Mục lục

- [1. Quy trình](#1-quy-trình)
- [2. Các loại quan hệ](#2-các-loại-quan-hệ)
- [3. Vì sao phải chuẩn hóa](#3-vì-sao-phải-chuẩn-hóa)
- [4. 1NF](#4-1nf)
- [5. 2NF](#5-2nf)
- [6. 3NF và BCNF](#6-3nf-và-bcnf)
- [7. 4NF, 5NF](#7-4nf-5nf)
- [8. Denormalization](#8-denormalization)
- [9. Các mẫu thiết kế hay gặp](#9-các-mẫu-thiết-kế-hay-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Quy trình

1. **Khái niệm**: liệt kê danh từ (khách, đơn, sản phẩm) và quan hệ giữa chúng, chưa cần kiểu dữ liệu.
2. **Logic**: bảng, cột, khóa, chuẩn hóa.
3. **Vật lý**: kiểu cụ thể, index, partition theo query thực tế.

```mermaid
erDiagram
    CUSTOMER {
        int id PK
        text email UK
    }
    ORDER {
        int id PK
        int customer_id FK
        timestamptz created_at
    }
    ORDER_ITEM {
        int order_id PK, FK
        int product_id PK, FK
        int qty
        numeric unit_price
    }
    PRODUCT {
        int id PK
        text name
        numeric price
    }
    CUSTOMER ||--o{ ORDER : "đặt"
    ORDER ||--|{ ORDER_ITEM : "gồm"
    PRODUCT ||--o{ ORDER_ITEM : "được mua"
```

`unit_price` nằm ở `order_items` **không phải** dư thừa: nó là giá tại thời điểm mua, một sự thật khác với giá hiện tại của sản phẩm.

## 2. Các loại quan hệ

| Quan hệ | Cách làm | Ví dụ |
|---|---|---|
| 1-N | Foreign key ở phía "nhiều" | `orders.customer_id` |
| N-N | Bảng liên kết với primary key ghép | `product_sizes(product_id, size_id)` |
| 1-1 | Foreign key kèm `UNIQUE`, hoặc dùng chung primary key | `users` và `user_profiles` |
| Tự tham chiếu | Foreign key trỏ về chính bảng | `employees.manager_id` |

```sql
CREATE TABLE sizes (id int PRIMARY KEY, code text NOT NULL UNIQUE);
CREATE TABLE product_sizes (
  product_id int NOT NULL REFERENCES products (id),
  size_id    int NOT NULL REFERENCES sizes (id),
  PRIMARY KEY (product_id, size_id)
);
CREATE INDEX ON product_sizes (size_id);

CREATE TABLE product_details (
  product_id int PRIMARY KEY REFERENCES products (id),   -- 1-1
  detail     text NOT NULL
);
```

## 3. Vì sao phải chuẩn hóa

Một bảng gom tất cả:

| order_id | customer | city | product | price | qty |
|---|---|---|---|---|---|
| 101 | An | Hà Nội | Laptop | 30000000 | 1 |
| 101 | An | Hà Nội | Chuột | 300000 | 2 |
| 102 | An | Hà Nội | Bàn phím | 900000 | 1 |

| Anomaly | Biểu hiện |
|---|---|
| Update | An chuyển nhà phải sửa 3 dòng, sót một dòng là mâu thuẫn |
| Insert | Chưa thêm được sản phẩm mới khi chưa ai mua |
| Delete | Xóa đơn 102 có thể mất luôn thông tin bàn phím |

Công cụ để suy luận là **phụ thuộc hàm** `X → Y`: biết `X` thì xác định được `Y`. Ví dụ `order_id → customer`, `customer → city`, `product → price`.

## 4. 1NF

Mỗi ô chứa **một giá trị** thuộc kiểu của cột, không có nhóm lặp, mỗi dòng phân biệt được.

```text
❌ orders(id, products)          101 | "Laptop, Chuột, Chuột"
❌ orders(id, item1, item2, item3)
✅ order_items(order_id, product_id, qty)
```

Dấu hiệu vi phạm: phải dùng `LIKE '%,5,%'` hoặc tách chuỗi trong query. Cột `jsonb` hay mảng không tự động là sai; sai khi bạn cần ràng buộc, join, lọc từng phần tử mà lại nhét chung.

## 5. 2NF

Đạt 1NF và **không** có cột không khóa nào phụ thuộc vào **một phần** của khóa ứng viên ghép.

`order_items(order_id, product_id, qty, product_name)` với khóa `(order_id, product_id)`: `product_id → product_name` chỉ cần nửa khóa. Tách `product_name` sang `products`. Bảng có khóa đơn thì tự động đạt 2NF.

## 6. 3NF và BCNF

**3NF**: đạt 2NF và cột không khóa không phụ thuộc **bắc cầu** qua cột không khóa khác.

```mermaid
flowchart TB
  subgraph X["❌ Phụ thuộc bắc cầu trong một bảng orders"]
    direction LR
    A["id"] --> B["customer_id"] --> C["customer_city"]
  end
  subgraph Y["✅ Tách thành hai bảng"]
    direction LR
    O["orders<br/>id, customer_id"] --> K["customers<br/>id, city"]
  end
  X --> Y
```

**BCNF** chặt hơn: với mọi phụ thuộc hàm không tầm thường `X → Y`, `X` phải là superkey.

Ví dụ đạt 3NF nhưng không đạt BCNF: `teaching(student, subject, teacher)`, mỗi giáo viên chỉ dạy một môn (`teacher → subject`), mỗi sinh viên học một môn với một giáo viên (`(student, subject) → teacher`). `teacher` không phải superkey nên vi phạm BCNF. Tách thành `teacher_subject(teacher, subject)` và `student_teacher(student, teacher)`, đổi lại luật `(student, subject) → teacher` không còn ép được bằng một khóa đơn giản.

Tách bảng phải **lossless**: join lại ra đúng dữ liệu gốc, không sinh dòng giả.

## 7. 4NF, 5NF

- **4NF**: không để hai quan hệ nhiều-nhiều độc lập trong một bảng. `(employee, skill, language)` phải tách `(employee, skill)` và `(employee, language)`.
- **5NF**: không còn phụ thuộc join chưa được suy ra từ khóa. Hiếm gặp.

Thực tế đa số hệ OLTP nhắm tới 3NF hoặc BCNF.

## 8. Denormalization

Denormalization là chủ động chép hoặc tính sẵn dữ liệu để đọc nhanh hơn.

| Kỹ thuật | Ai giữ đồng bộ |
|---|---|
| Cột tổng `orders.total` | Cùng transaction trong ứng dụng, hoặc trigger |
| [Materialized view](13-views.md) | Lịch `REFRESH` |
| Cột generated | Database tự tính (chỉ từ cột cùng dòng) |
| Bảng đọc riêng, search index | Event, CDC (chấp nhận trễ) |
| Star schema cho analytics | Pipeline ETL |

```sql
ALTER TABLE order_items ADD COLUMN line_total numeric GENERATED ALWAYS AS (qty * unit_price) STORED;
SELECT order_id, product_id, qty, unit_price, line_total FROM order_items WHERE order_id = 101 ORDER BY product_id;
```

Kết quả:

```text
 order_id | product_id | qty | unit_price | line_total
----------+------------+-----+------------+------------
      101 |          1 |   1 |   30000000 |   30000000
      101 |          2 |   2 |     300000 |     600000
(2 rows)
```

PostgreSQL 18 hỗ trợ generated column kiểu `VIRTUAL` (tính lúc đọc) và dùng nó làm mặc định; bản 16 chỉ có `STORED` nên phải ghi rõ.

## 9. Các mẫu thiết kế hay gặp

| Bài toán | Gợi ý |
|---|---|
| Cây (danh mục, comment) | Adjacency list + [CTE đệ quy](11-cte.md); closure table hoặc `ltree` khi đọc cây con nhiều |
| Lịch sử giá, trạng thái | Bảng phiên bản với khoảng hiệu lực (temporal) |
| Audit | Bảng append-only, ghi ai, khi nào, giá trị cũ mới |
| Multi-tenant | Cột `tenant_id` trong mọi bảng và đứng đầu index; cân nhắc Row Level Security |
| Thuộc tính động | `jsonb` thay vì EAV (`entity, attribute, value`), EAV mất kiểu và constraint |
| Polymorphic (`comment.target_type, target_id`) | Không đặt foreign key được; cân nhắc mỗi loại một cột FK kèm `CHECK` |

```sql
CREATE TABLE comments (
  id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id bigint REFERENCES posts (id),
  photo_id bigint REFERENCES photos (id),
  CHECK (num_nonnulls(post_id, photo_id) = 1)
);
```

## 10. Câu hỏi phỏng vấn

> [!question]- 1NF, 2NF, 3NF nói gì?
> 1NF: giá trị nguyên tử, không nhóm lặp. 2NF: không phụ thuộc một phần khóa ghép. 3NF: không phụ thuộc bắc cầu qua cột không khóa.

> [!question]- Khi nào denormalize?
> Khi query đọc quan trọng đã tối ưu index vẫn không đạt, hoặc cần giữ giá trị tại một thời điểm. Phải có cơ chế đồng bộ và cách phát hiện lệch.

> [!question]- Thiết kế quan hệ nhiều-nhiều thế nào?
> Bảng liên kết có hai foreign key, primary key ghép, và index thêm cho cột đứng sau.

## Tham khảo

- [PostgreSQL: Data Definition](https://www.postgresql.org/docs/current/ddl.html)
- [PostgreSQL: Generated Columns](https://www.postgresql.org/docs/current/ddl-generated-columns.html)

---

- Trước đó: [Constraint](05-constraints.md)
- Tiếp theo: [JOIN](07-joins.md)
