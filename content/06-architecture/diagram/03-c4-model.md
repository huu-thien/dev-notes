---
title: "C4 model: vẽ kiến trúc theo mức zoom"
status: done
---

# C4 model: vẽ kiến trúc theo mức zoom

> [!summary] Tóm tắt 30 giây
> - C4 (Simon Brown) có 4 mức: **System Context → Container → Component → Code**, như zoom bản đồ.
> - "Container" là thứ **chạy được hoặc lưu dữ liệu** (app, service, database), **không phải** Docker container.
> - Phần lớn đội chỉ cần mức 1 và 2.
> - C4 không quy định ký hiệu: quan trọng là mỗi hộp, mỗi mũi tên có nhãn rõ.

## Mục lục

- [1. Vì sao cần C4](#1-vì-sao-cần-c4)
- [2. Bốn mức](#2-bốn-mức)
- [3. Ví dụ](#3-ví-dụ)
- [4. Sơ đồ bổ sung](#4-sơ-đồ-bổ-sung)
- [5. Công cụ](#5-công-cụ)
- [6. Quy tắc vẽ tốt](#6-quy-tắc-vẽ-tốt)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần C4

Sơ đồ "hộp và mũi tên" thường trộn lẫn mức độ: cạnh một hệ thống ngoài là một class, mũi tên không ghi nghĩa. C4 buộc mỗi sơ đồ trả lời một câu hỏi cho một đối tượng đọc.

## 2. Bốn mức

| Mức | Trả lời | Thành phần | Người đọc | Nên vẽ |
|---|---|---|---|---|
| 1. System Context | Hệ thống này dùng bởi ai, nối với gì | Người, hệ thống | Mọi người | Luôn luôn |
| 2. Container | Gồm những ứng dụng, kho dữ liệu nào | Web app, API, DB, queue | Dev, ops | Luôn luôn |
| 3. Component | Bên trong một container có gì | Module, nhóm class | Dev của container đó | Khi có ích |
| 4. Code | Class cụ thể | UML class | Dev | Hiếm, để IDE sinh |

## 3. Ví dụ

Mức 1:

```mermaid
C4Context
    title Context - Hệ thống đặt hàng
    Person(customer, "Khách hàng", "Đặt và theo dõi đơn")
    System(shop, "Hệ thống đặt hàng", "Quản lý đơn")
    System_Ext(psp, "Cổng thanh toán", "Xử lý thẻ")
    System_Ext(mail, "Dịch vụ email", "Gửi thông báo")
    Rel(customer, shop, "Đặt hàng", "HTTPS")
    Rel(shop, psp, "Thu tiền", "HTTPS")
    Rel(shop, mail, "Gửi email", "API")
```

Mức 2:

```mermaid
C4Container
    title Container - Hệ thống đặt hàng
    Person(customer, "Khách hàng")
    System_Boundary(shop, "Hệ thống đặt hàng") {
        Container(web, "Web app", "Next.js", "Giao diện")
        Container(api, "Order API", "NestJS", "Nghiệp vụ đơn hàng")
        ContainerDb(db, "Order DB", "PostgreSQL", "Đơn, outbox")
        ContainerQueue(mq, "Event broker", "Kafka", "Sự kiện đơn")
        Container(worker, "Worker", "NestJS", "Thông báo")
    }
    System_Ext(psp, "Cổng thanh toán")
    Rel(customer, web, "Dùng", "HTTPS")
    Rel(web, api, "Gọi", "JSON/HTTPS")
    Rel(api, db, "Đọc ghi", "SQL")
    Rel(api, mq, "Phát OrderPlaced", "Kafka")
    Rel(worker, mq, "Tiêu thụ", "Kafka")
    Rel(api, psp, "Thu tiền", "HTTPS")
```

Mức 3 (bên trong Order API), dùng flowchart cho dễ kiểm soát bố cục:

```mermaid
flowchart TB
    subgraph API["Container: Order API"]
        C["OrderController"] --> S["PlaceOrderUseCase"]
        S --> D["Order aggregate"]
        S --> R["OrderRepository"]
        S --> P["PaymentClient"]
    end
    R --> DB[("Order DB")]
    P --> X["Cổng thanh toán"]
```

Cách chia component bên trong xem [Kiến trúc ứng dụng](../application-architecture/01-overview.md) và [DDD](../ddd/01-ddd.md).

## 4. Sơ đồ bổ sung

| Loại | Dùng khi |
|---|---|
| System Landscape | Nhìn nhiều hệ thống trong tổ chức |
| Dynamic | Một kịch bản cụ thể chạy qua các phần tử (đánh số) |
| Deployment | Container chạy trên hạ tầng nào theo từng môi trường |

```mermaid
C4Deployment
    title Deployment - production
    Deployment_Node(cloud, "Cloud region") {
        Deployment_Node(k8s, "Kubernetes cluster") {
            Container(api, "Order API", "NestJS", "3 replica")
        }
        Deployment_Node(managed, "Managed database") {
            ContainerDb(db, "Order DB", "PostgreSQL")
        }
    }
    Rel(api, db, "SQL qua TLS")
```

## 5. Công cụ

| Công cụ | Kiểu | Ghi chú |
|---|---|---|
| Structurizr DSL | **Mô hình** một lần, sinh nhiều view | Công cụ tham chiếu của tác giả C4, xuất được PlantUML, Mermaid |
| C4-PlantUML | Macro PlantUML | Từng sơ đồ riêng |
| Mermaid `C4Context`… | Trong Markdown | Bố cục phụ thuộc thứ tự câu lệnh, styling hạn chế, nhiều tính năng chưa có |
| draw.io, Excalidraw | Kéo thả | Nhanh, khó review |

Structurizr DSL (minh hoạ, chưa chạy):

```text
workspace {
  model {
    customer = person "Khách hàng"
    shop = softwareSystem "Hệ thống đặt hàng" {
      web = container "Web app" "" "Next.js"
      api = container "Order API" "" "NestJS"
    }
    customer -> web "Đặt hàng"
    web -> api "Gọi" "HTTPS"
  }
  views {
    systemContext shop { include * autolayout lr }
    container shop { include * autolayout lr }
  }
}
```

Lợi thế của mô hình hoá: đổi tên một container thì mọi view đổi theo.

## 6. Quy tắc vẽ tốt

- Mỗi sơ đồ có **tiêu đề** nói rõ mức và phạm vi.
- Mỗi hộp: tên, loại, công nghệ, một câu trách nhiệm.
- Mỗi mũi tên: **một chiều**, nhãn là động từ cụ thể, kèm giao thức. Tránh nhãn "uses".
- Thống nhất một mức trừu tượng trong một sơ đồ.
- Có chú giải nếu dùng màu hoặc kiểu nét.
- Ghi quyết định và lý do trong **ADR** (Architecture Decision Record): sơ đồ cho biết *cái gì*, ADR cho biết *vì sao*.

```text
# ADR 007: Dùng outbox cho sự kiện đơn hàng
Trạng thái: accepted
Bối cảnh: cần phát event không lệch với dữ liệu
Quyết định: outbox + relay polling
Hệ quả: giao ít nhất một lần, consumer phải idempotent
```

## 7. Lỗi thường gặp

```text
❌ Hiểu "container" là Docker image
✅ Đơn vị chạy hoặc lưu dữ liệu

❌ Vẽ mỗi Kafka topic... hoặc cả "Kafka" như một mũi tên
✅ Broker/topic là container dữ liệu, thể hiện ai phát, ai tiêu thụ

❌ Vẽ hết mức 3, 4 cho mọi service
✅ Mức 1-2 luôn có, sâu hơn khi cần

❌ Sơ đồ nằm trong slide cũ
✅ Code trong repo, cập nhật cùng thay đổi
```

## 8. Câu hỏi phỏng vấn

> [!question]- Bốn mức của C4 là gì?
> System Context, Container, Component, Code. Kèm các sơ đồ bổ sung Landscape, Dynamic, Deployment.

> [!question]- Trong phỏng vấn system design nên vẽ mức nào?
> Bắt đầu context để chốt phạm vi, chủ yếu làm việc ở container, đào component cho phần được hỏi sâu.

> [!question]- C4 có thay UML không?
> Không. C4 tổ chức các mức kiến trúc, UML sequence/state/class vẫn dùng cho hành vi và chi tiết.

## Tham khảo

- [c4model.com](https://c4model.com/)
- [Structurizr DSL](https://docs.structurizr.com/dsl)
- [C4-PlantUML](https://github.com/plantuml-stdlib/C4-PlantUML)
- [Mermaid C4 diagrams](https://mermaid.js.org/syntax/c4.html)
- [ADR](https://adr.github.io/)

Bài trước: [Mermaid](./02-mermaid.md) · Bài sau: [UML sequence, class, state](./04-uml-sequence-class-state.md)
