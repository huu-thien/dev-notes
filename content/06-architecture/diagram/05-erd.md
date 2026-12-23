---
title: "ERD: sơ đồ quan hệ thực thể"
status: done
---

# ERD: sơ đồ quan hệ thực thể

> [!summary] Tóm tắt 30 giây
> - ERD mô tả **thực thể**, **thuộc tính**, **quan hệ** và **bản số** (cardinality).
> - Ký hiệu phổ biến: **crow's foot** (chân quạ).
> - Ba mức: conceptual (nghiệp vụ), logical (khoá, thuộc tính), physical (kiểu dữ liệu, index).
> - Quan hệ nhiều-nhiều trong database quan hệ cần **bảng nối**.

## Mục lục

- [1. Ký hiệu crow's foot](#1-ký-hiệu-crows-foot)
- [2. Ví dụ Mermaid](#2-ví-dụ-mermaid)
- [3. Ví dụ PlantUML](#3-ví-dụ-plantuml)
- [4. Từ ERD sang SQL](#4-từ-erd-sang-sql)
- [5. Ba mức mô hình](#5-ba-mức-mô-hình)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Ký hiệu crow's foot

| Mermaid (phía trái, phía phải) | Nghĩa |
|---|---|
| `\|\|`, `\|\|` | Đúng một |
| `\|o`, `o\|` | Không hoặc một |
| `}\|`, `\|{` | Một hoặc nhiều |
| `}o`, `o{` | Không hoặc nhiều |

`--` là quan hệ **identifying** (con không xác định được nếu thiếu cha), `..` là non-identifying.

`CUSTOMER ||--o{ ORDER` đọc là: một khách có 0 hoặc nhiều đơn, một đơn thuộc đúng một khách.

## 2. Ví dụ Mermaid

```mermaid
erDiagram
    CUSTOMER ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_LINE : contains
    PRODUCT ||--o{ ORDER_LINE : "ordered in"

    CUSTOMER {
        uuid id PK
        text email UK
        text name
    }
    ORDERS {
        uuid id PK
        uuid customer_id FK
        text status
        timestamptz created_at
    }
    ORDER_LINE {
        uuid order_id PK, FK
        uuid product_id PK, FK
        int qty
        numeric unit_price
    }
    PRODUCT {
        uuid id PK
        text sku UK
        numeric price
    }
```

`ORDER_LINE.unit_price` là giá tại lúc mua, khác `PRODUCT.price` hiện hành.

## 3. Ví dụ PlantUML

(Chưa render để kiểm chứng.)

```plantuml
@startuml
hide circle
skinparam linetype ortho

entity customer {
  * id : uuid <<PK>>
  --
  * email : text
}
entity orders {
  * id : uuid <<PK>>
  --
  * customer_id : uuid <<FK>>
}
customer ||--o{ orders
@enduml
```

## 4. Từ ERD sang SQL

```sql
CREATE TABLE customer (
  id    uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name  text NOT NULL
);
CREATE TABLE product (
  id    uuid PRIMARY KEY,
  sku   text NOT NULL UNIQUE,
  price numeric(12,2) NOT NULL CHECK (price >= 0)
);
CREATE TABLE orders (
  id          uuid PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES customer(id),   -- "đúng một" = NOT NULL
  status      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON orders (customer_id);                  -- PostgreSQL không tự index FK

CREATE TABLE order_line (                              -- bảng nối của quan hệ N-N
  order_id   uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES product(id),
  qty        int  NOT NULL CHECK (qty > 0),
  unit_price numeric(12,2) NOT NULL,
  PRIMARY KEY (order_id, product_id)
);
```

(Chưa chạy trên database.) "Một đơn có ít nhất một dòng" không ép được bằng khoá ngoại: kiểm ở tầng ứng dụng hoặc constraint trigger trì hoãn.

Thiết kế schema, chuẩn hoá và index xem phần `05-database`, ví dụ [transaction và isolation](../../05-database/sql/17-transactions-isolation.md).

## 5. Ba mức mô hình

| Mức | Chứa | Cho ai |
|---|---|---|
| Conceptual | Thực thể, quan hệ | Nghiệp vụ, PO |
| Logical | Thuộc tính, khoá, chuẩn hoá | Dev, BA |
| Physical | Kiểu, index, partition, tên thật | Dev, DBA |

Với database document, ERD vẫn hữu ích ở mức conceptual. Quyết định embed hay reference là bước thiết kế riêng.

Trong [microservices](../microservices/06-data-management.md), ERD chỉ vẽ **trong một service**. Tham chiếu sang service khác là ID thuần, không có khoá ngoại.

Sinh ERD từ database thật (SchemaSpy, tbls, công cụ của IDE, Prisma ERD generator) giúp sơ đồ không lệch.

## 6. Lỗi thường gặp

```text
❌ Cột product_ids "1,2,3" cho quan hệ nhiều-nhiều
✅ Bảng nối

❌ Vẽ cả 200 bảng trong một hình
✅ Chia theo bounded context

❌ Không ghi bản số, chỉ kẻ đường
✅ Luôn ghi, đó là thông tin chính

❌ Khoá ngoại xuyên database của hai service
✅ ID tham chiếu + đối soát
```

## 7. Câu hỏi phỏng vấn

> [!question]- Cardinality và optionality khác gì?
> Cardinality: tối đa bao nhiêu (một hay nhiều). Optionality: tối thiểu bao nhiêu (0 hay 1), thường thể hiện bằng `NULL`/`NOT NULL`.

> [!question]- Quan hệ 1-1 cài thế nào?
> Khoá ngoại có `UNIQUE`, hoặc bảng con dùng chính khoá chính của cha làm khoá chính.

> [!question]- Khi nào cố ý phi chuẩn hoá?
> Khi cần giữ giá trị tại thời điểm (giá trên đơn), hoặc tối ưu đọc đã đo được, kèm cách giữ đồng bộ.

## Tham khảo

- [Mermaid ER diagram](https://mermaid.js.org/syntax/entityRelationshipDiagram.html)
- [PlantUML IE diagrams](https://plantuml.com/ie-diagram)
- [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html)

Bài trước: [UML](./04-uml-sequence-class-state.md) · Bài sau: [Chọn loại sơ đồ](./06-choosing-diagrams.md)
