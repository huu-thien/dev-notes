---
title: "PlantUML: vẽ sơ đồ bằng code"
status: done
---

# PlantUML: vẽ sơ đồ bằng code

> [!summary] Tóm tắt 30 giây
> - PlantUML sinh sơ đồ từ văn bản: sequence, class, use case, activity, component, state, deployment, ERD và nhiều loại khác.
> - Sơ đồ là code: diff được, review được, đặt cạnh mã nguồn.
> - Cần Java (khuyến nghị từ 11) hoặc PlantUML Server. GitHub và website này **không** tự render PlantUML, cần xuất ra SVG/PNG.
> - Muốn render thẳng trong Markdown thì dùng [Mermaid](./02-mermaid.md).

## Mục lục

- [1. Cài đặt và chạy](#1-cài-đặt-và-chạy)
- [2. Cấu trúc cơ bản](#2-cấu-trúc-cơ-bản)
- [3. Sequence diagram](#3-sequence-diagram)
- [4. Class diagram](#4-class-diagram)
- [5. Use case, activity, component, state](#5-use-case-activity-component-state)
- [6. Giao diện: theme, style, skinparam](#6-giao-diện-theme-style-skinparam)
- [7. Tái sử dụng và CI](#7-tái-sử-dụng-và-ci)
- [8. Bảng tra nhanh](#8-bảng-tra-nhanh)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

> [!note]
> Các đoạn PlantUML dưới đây **chưa được render để kiểm chứng** (máy viết bài không có PlantUML). Chúng theo cú pháp trong tài liệu chính thức.

## 1. Cài đặt và chạy

```bash
java -jar plantuml.jar diagram.puml          # sinh diagram.png
java -jar plantuml.jar -tsvg docs/*.puml     # sinh SVG
docker run -d -p 127.0.0.1:8080:8080 plantuml/plantuml-server:jetty
```

Trong VS Code và IntelliJ có extension/plugin PlantUML xem trước trực tiếp. Một số loại sơ đồ cần Graphviz để dàn trang (bản Windows đã nhúng sẵn).

> [!warning]
> Server công khai `plantuml.com` nhận toàn bộ nội dung sơ đồ (mã hoá trong URL, không phải mã hoá bảo mật). Sơ đồ nội bộ thì dùng jar hoặc server tự host.

## 2. Cấu trúc cơ bản

```plantuml
@startuml
title Chào hỏi
Alice -> Bob : Hello
Bob --> Alice : Hi
@enduml
```

- `@startuml` / `@enduml` bao một sơ đồ. Loại khác có `@startmindmap`, `@startgantt`, `@startjson`…
- `'` là comment một dòng, `/' ... '/` là comment nhiều dòng.

## 3. Sequence diagram

```plantuml
@startuml
actor User
participant "Web App" as App
database "PostgreSQL" as DB

User -> App : Đăng nhập
App -> DB : Truy vấn tài khoản
DB --> App : Kết quả
App --> User : Trang chính
@enduml
```

| Cú pháp | Ý nghĩa |
|---|---|
| `actor`, `participant`, `boundary`, `control`, `entity`, `database`, `queue` | Loại thành phần |
| `->` | Mũi tên nét liền (message) |
| `-->` | Nét đứt, theo quy ước là **trả về** |
| `->>` | Đầu mũi tên mảnh, theo quy ước là **bất đồng bộ** |
| `->x` | Message bị mất |
| `as Alias` | Bí danh |
| `activate` / `deactivate`, hoặc `++` / `--` | Thanh hoạt động |
| `note left of` / `right of` / `over` | Ghi chú |
| `alt` / `else` / `end`, `opt`, `loop`, `par`, `critical`, `group` | Khối điều khiển |
| `autonumber` | Đánh số message |
| `== Giai đoạn ==` | Ngăn đoạn |

Ví dụ đầy đủ hơn:

```plantuml
@startuml
autonumber
actor Client
participant API
participant AuthService as Auth
queue "Audit queue" as Q

Client -> API ++ : POST /login
note right of API : Kiểm tra đầu vào
API -> Auth ++ : verify(email, password)

alt thông tin đúng
  Auth --> API : token
  API ->> Q : LoginSucceeded
  API --> Client : 200
else sai thông tin
  Auth --> API -- : lỗi
  API --> Client -- : 401
end
@enduml
```

## 4. Class diagram

```plantuml
@startuml
abstract class Animal {
  +name: string
  +{abstract} makeSound(): void
}

class Dog {
  +breed: string
  +makeSound(): void
}

interface Feedable {
  +feed(food: string): void
}

class Owner

Animal <|-- Dog
Feedable <|.. Dog
Owner "1" o-- "0..*" Dog : nuôi
@enduml
```

| Ký hiệu | Quan hệ | Đọc là |
|---|---|---|
| `A <\|-- B` | Generalization (kế thừa) | B là một A |
| `I <\|.. B` | Realization | B implement I |
| `A *-- B` | Composition | B chết theo A |
| `A o-- B` | Aggregation | A gom B, B sống độc lập |
| `A --> B` | Association có hướng | A giữ tham chiếu tới B |
| `A ..> B` | Dependency | A dùng B tạm thời |

Visibility: `+` public, `-` private, `#` protected, `~` package.

## 5. Use case, activity, component, state

```plantuml
@startuml
left to right direction
actor Customer
actor Admin
rectangle "Cửa hàng" {
  Customer --> (Đặt hàng)
  Admin --> (Quản lý sản phẩm)
  (Đặt hàng) ..> (Thanh toán) : <<include>>
}
@enduml
```

```plantuml
@startuml
start
:Nhập thông tin;
if (Hợp lệ?) then (có)
  fork
    :Lưu vào DB;
  fork again
    :Ghi audit;
  end fork
else (không)
  :Hiển thị lỗi;
endif
stop
@enduml
```

```plantuml
@startuml
node "Cluster" {
  component WebApp
  component Backend
}
database PostgreSQL
queue Broker

WebApp --> Backend : HTTPS
Backend --> PostgreSQL : SQL
Backend ..> Broker : event
@enduml
```

```plantuml
@startuml
[*] --> Pending
Pending --> Paid : payment ok
Pending --> Cancelled : hết hạn
Paid --> Shipped : giao hàng
Shipped --> [*]
Cancelled --> [*]
@enduml
```

ERD xem [bài ERD](./05-erd.md).

## 6. Giao diện: theme, style, skinparam

```plantuml
@startuml
!theme plain
skinparam shadowing false
skinparam classAttributeIconSize 0

<style>
classDiagram {
  class {
    BackgroundColor #FAFAFA
  }
}
</style>

class User {
  +id: int
  +name: string
}
@enduml
```

| Cách | Ghi chú |
|---|---|
| `!theme <tên>` | Đổi toàn bộ giao diện, liệt kê bằng `help themes` |
| `<style>` | Cách cấu hình mới, giống CSS |
| `skinparam` | Cách cũ, vẫn dùng được và còn rất phổ biến |

Một số `skinparam` hay gặp: `backgroundColor` (màu nền), `classAttributeIconSize 0` (bỏ icon visibility), `shadowing` (bóng), `ArrowColor`, `ActorBorderColor`.

## 7. Tái sử dụng và CI

```plantuml
@startuml
!include common/style.puml
!define SERVICE(name) component name <<service>>
SERVICE(order)
SERVICE(payment)
@enduml
```

- `!include` chia sẻ style và phần tử. Tránh include từ URL không kiểm soát.
- [C4-PlantUML](https://github.com/plantuml-stdlib/C4-PlantUML) cung cấp macro C4, xem [C4 model](./03-c4-model.md).
- Trong CI: render `.puml` ra SVG, commit hoặc publish cùng tài liệu, fail build nếu render lỗi.

## 8. Bảng tra nhanh

| Cú pháp | Ý nghĩa |
|---|---|
| `->`, `-->` | Message, trả lời |
| `class`, `interface`, `abstract`, `enum` | Khai báo kiểu |
| `<\|--`, `--\|>` | Kế thừa |
| `*--`, `o--` | Composition, aggregation |
| `..>`, `--` | Dependency, liên kết thường |
| `actor`, `component`, `database`, `node` | Thành phần hệ thống |
| `alt`, `loop`, `group` | Khối điều kiện, lặp, gom |
| `skinparam`, `<style>`, `!theme` | Giao diện |

## 9. Lỗi thường gặp

```text
❌ Vẽ một sequence 60 message cho cả hệ thống
✅ Một sơ đồ một câu chuyện, tách bằng ref hoặc nhiều file

❌ Vừa "class Dog extends Animal" vừa "Animal <|-- Dog"
✅ Khai quan hệ một lần

❌ Gửi sơ đồ nội bộ lên server công khai
✅ Render cục bộ

❌ Chỉnh màu tay ở từng phần tử
✅ Theme hoặc file style chung
```

## 10. Câu hỏi phỏng vấn

> [!question]- Vì sao dùng diagram as code?
> Version control, review trong pull request, sửa nhanh, dễ tự động hoá. Đánh đổi: ít kiểm soát bố cục hơn công cụ kéo thả.

> [!question]- Composition khác aggregation?
> Composition: phần tử con thuộc về đúng một cha và bị huỷ cùng cha (đơn hàng và dòng đơn). Aggregation: chỉ gom nhóm, con tồn tại độc lập (đội và thành viên).

## Tham khảo

- [PlantUML](https://plantuml.com/)
- [Bắt đầu với PlantUML](https://plantuml.com/starting)
- [Sequence diagram](https://plantuml.com/sequence-diagram)
- [Class diagram](https://plantuml.com/class-diagram)
- [Theme](https://plantuml.com/theme)

Bài sau: [Mermaid](./02-mermaid.md)
