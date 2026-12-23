---
title: "Mermaid: sơ đồ ngay trong Markdown"
status: done
---

# Mermaid: sơ đồ ngay trong Markdown

> [!summary] Tóm tắt 30 giây
> - Mermaid render sơ đồ từ code bằng JavaScript. GitHub, GitLab, Obsidian và website này hiển thị trực tiếp block `mermaid`.
> - Loại hay dùng: `flowchart`, `sequenceDiagram`, `classDiagram`, `stateDiagram-v2`, `erDiagram`, `gantt`, `C4Context`.
> - **Phiên bản khác nhau giữa các nơi hiển thị**: cú pháp mới có thể chạy ở máy bạn mà lỗi trên GitHub.
> - Mermaid 13.0.0 ra ngày 16/12/2026 với thay đổi lớn về kiến trúc plugin.

## Mục lục

- [1. Flowchart](#1-flowchart)
- [2. Sequence](#2-sequence)
- [3. State, class, ERD](#3-state-class-erd)
- [4. Gantt và gitGraph](#4-gantt-và-gitgraph)
- [5. Cấu hình và theme](#5-cấu-hình-và-theme)
- [6. Nhúng và kiểm tra](#6-nhúng-và-kiểm-tra)
- [7. Phiên bản 13](#7-phiên-bản-13)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Flowchart

````markdown
```mermaid
flowchart LR
    A["Request"] --> B["Cache có dữ liệu?"]
```
````

```mermaid
flowchart LR
    A["Request"] --> B{"Cache có dữ liệu?"}
    B -- "có" --> C(["Trả về"])
    B -- "không" --> D[("Database")]
    D --> E["Ghi cache"]
    E --> C
    subgraph Data["Tầng dữ liệu"]
        D
    end
```

| Thành phần | Cú pháp |
|---|---|
| Hướng | `TB`, `TD`, `BT`, `LR`, `RL` |
| Hình | `A["chữ nhật"]`, `A("bo góc")`, `A{"thoi"}`, `A(["viên thuốc"])`, `A[("database")]`, `A(("tròn"))` |
| Cạnh | `-->` mũi tên, `---` không đầu, `-.->` đứt, `==>` đậm, `<-->` hai chiều |
| Nhãn cạnh | `A -- "chữ" --> B` |
| Nhóm | `subgraph id["Tên"] ... end` |

Luôn đặt nhãn trong nháy kép để dấu ngoặc và ký tự đặc biệt không phá cú pháp.

## 2. Sequence

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant A as API
    participant D as Database
    U->>+A: POST /login
    A->>+D: tìm user
    D-->>-A: user
    alt mật khẩu đúng
        A-->>U: 200 và cookie
    else sai
        A-->>U: 401
    end
    deactivate A
    Note over A,D: rate limit theo IP và tài khoản
```

`->>` gọi, `-->>` trả lời, `-)` bất đồng bộ, `-x` thất bại. `+`/`-` bật tắt thanh hoạt động. Khối: `alt`, `opt`, `loop`, `par`, `critical`, `break`, `rect`.

## 3. State, class, ERD

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Paid: payment ok
    Pending --> Cancelled: hết hạn
    Paid --> [*]
    Cancelled --> [*]
```

```mermaid
classDiagram
    class PaymentGateway {
        <<interface>>
        +charge(amount) Receipt
    }
    class StripeGateway
    class OrderService {
        -gateway PaymentGateway
        +place(order) void
    }
    PaymentGateway <|.. StripeGateway
    OrderService --> PaymentGateway
```

```mermaid
erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ ORDER_LINE : contains
    PRODUCT ||--o{ ORDER_LINE : "appears in"
```

Chi tiết ở [UML](./04-uml-sequence-class-state.md) và [ERD](./05-erd.md). C4 ở [bài C4](./03-c4-model.md).

## 4. Gantt và gitGraph

```mermaid
gantt
    title Kế hoạch tách service
    dateFormat YYYY-MM-DD
    section Chuẩn bị
    Observability     :a1, 2027-01-04, 10d
    section Tách
    Notification      :a2, after a1, 15d
    Chuyển traffic    :milestone, after a2, 0d
```

```mermaid
gitGraph
    commit
    branch feature
    commit
    checkout main
    merge feature
    commit
```

Còn có `mindmap`, `timeline`, `journey`, `pie`, `quadrantChart`, `architecture-beta`… Loại có hậu tố `-beta` có thể đổi cú pháp.

## 5. Cấu hình và theme

Cấu hình riêng cho một sơ đồ đặt trong front matter của block:

```mermaid
---
title: Ví dụ cấu hình
config:
  theme: neutral
---
flowchart LR
    A --> B
    classDef warn stroke:#c00,stroke-width:2px
    class B warn
```

> [!tip]
> Đừng cố định màu nền/chữ nếu sơ đồ được xem ở cả chế độ sáng và tối.

`securityLevel` mặc định `strict`: chặn script và callback khi click. Chỉ nới lỏng với nội dung tin cậy.

## 6. Nhúng và kiểm tra

```ts
import mermaid from 'mermaid';

mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
await mermaid.parse('flowchart LR\n A --> B');            // ném lỗi nếu sai cú pháp
const { svg } = await mermaid.render('d1', 'flowchart LR\n A --> B');
```

Bản 13 có sẵn CLI ngay trong package, render không cần trình duyệt:

```bash
npx mermaid render diagram.mmd --format svg > diagram.svg
npx mermaid render diagram.mmd --format ascii        # một số loại hỗ trợ, ra text
```

Nên chạy bước render này trong CI để bắt lỗi cú pháp. Toàn bộ block Mermaid trong các bài của phần microservices, MQTT và diagram đã được render thử bằng CLI này (13.0.0).

## 7. Phiên bản 13

Những điểm ảnh hưởng khi nâng cấp (xem changelog đầy đủ trước khi nâng):

- Lõi không phụ thuộc DOM, diagram và tính năng tách thành package plugin.
- Plugin phải đăng ký bằng `registerPlugins` (không còn tự phát hiện).
- Callback `click ... call` và menu actor chỉ chạy với `securityLevel: 'loose'`.
- Thêm CLI và đầu ra ASCII.

GitHub tự quyết phiên bản Mermaid họ dùng. Muốn biết, render block chỉ chứa chữ `info`.

## 8. Lỗi thường gặp

```text
❌ Dấu ";" trong nhãn hoặc message của sequence (bị hiểu là hết câu lệnh)
✅ Dùng dấu phẩy

❌ Node tên "end" viết thường trong flowchart
✅ "End" hoặc đặt nhãn: e["end"]

❌ A[Xử lý (bước 1)]
✅ A["Xử lý (bước 1)"]

❌ Một flowchart 50 node
✅ Chia thành nhiều sơ đồ theo mức chi tiết
```

## 9. Câu hỏi phỏng vấn

> [!question]- Mermaid hay PlantUML?
> Mermaid khi cần hiện ngay trong Markdown trên GitHub/wiki, không cài gì. PlantUML khi cần nhiều loại UML và tuỳ biến sâu, chấp nhận bước render.

> [!question]- Giữ sơ đồ không lỗi thời bằng cách nào?
> Đặt cạnh code, sửa trong cùng pull request, chỉ vẽ mức ổn định, sinh tự động phần sinh được (ví dụ ERD từ schema).

## Tham khảo

- [Mermaid documentation](https://mermaid.js.org/)
- [Flowchart](https://mermaid.js.org/syntax/flowchart.html)
- [Sequence diagram](https://mermaid.js.org/syntax/sequenceDiagram.html)
- [Mermaid releases](https://github.com/mermaid-js/mermaid/releases)
- [GitHub: tạo sơ đồ](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams)

Bài trước: [PlantUML](./01-plantuml-guide.md) · Bài sau: [C4 model](./03-c4-model.md)
