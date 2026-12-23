---
title: "Câu hỏi phỏng vấn microservices"
status: done
---

# Câu hỏi phỏng vấn microservices

> [!summary] Tóm tắt 30 giây
> - Người phỏng vấn muốn nghe **trade-off** và cách xử lý khi **hỏng**, không phải danh sách pattern.
> - Khung trả lời: bối cảnh → lựa chọn → đánh đổi → khi lỗi thì sao → đo bằng gì.
> - Câu hỏi theo từng chủ đề nằm cuối mỗi bài, trang này là câu tổng hợp và tình huống.

## Mục lục

- [1. Khung trả lời](#1-khung-trả-lời)
- [2. Tổng quan và ranh giới](#2-tổng-quan-và-ranh-giới)
- [3. Dữ liệu](#3-dữ-liệu)
- [4. Độ tin cậy](#4-độ-tin-cậy)
- [5. Tình huống thiết kế: đặt hàng](#5-tình-huống-thiết-kế-đặt-hàng)
- [6. Câu hỏi bẫy](#6-câu-hỏi-bẫy)

## 1. Khung trả lời

```mermaid
flowchart LR
    A["Hỏi lại yêu cầu và quy mô"] --> B["Đề xuất đơn giản nhất"] --> C["Nêu đánh đổi"] --> D["Kịch bản lỗi"] --> E["Cách quan sát"]
```

## 2. Tổng quan và ranh giới

> [!question]- Ưu nhược của microservices?
> Ưu: deploy và scale độc lập, đội tự chủ, cô lập lỗi, chọn công nghệ. Nhược: mạng, nhất quán dữ liệu, vận hành, debug. Ưu điểm chỉ có khi ranh giới đúng và có tự động hoá. Xem [tổng quan](./01-overview.md).

> [!question]- Tách service theo tiêu chí nào?
> Năng lực nghiệp vụ và bounded context, thứ cần nguyên tử ở chung, một đội sở hữu. Xem [tách service](./02-service-decomposition.md).

> [!question]- Hai service gọi nhau qua lại nghĩa là gì?
> Phụ thuộc vòng: ranh giới sai hoặc thiếu event. Gộp, hoặc đảo một chiều thành event.

> [!question]- REST, gRPC hay message queue?
> Cần trả lời ngay: REST (công khai) hoặc gRPC (nội bộ, hiệu năng). Việc làm sau được hoặc nhiều bên quan tâm: message. Xem [giao tiếp](./03-communication.md).

## 3. Dữ liệu

> [!question]- Transaction xuyên service làm thế nào?
> Trước hết tránh. Không tránh được thì saga, mỗi bước idempotent, trạng thái bền, outbox/inbox. Xem [saga](./07-saga.md).

> [!question]- Ghi DB và gửi event, làm sao không lệch?
> Outbox trong cùng transaction, relay polling hoặc CDC, consumer idempotent. Xem [outbox](./08-outbox-inbox-idempotency.md).

> [!question]- Message bị xử lý hai lần?
> Coi là bình thường. Inbox hoặc unique constraint theo khoá nghiệp vụ, idempotency key khi gọi ngoài.

> [!question]- Message đến sai thứ tự?
> Partition theo aggregate ID, mang version, bỏ bản cũ. Với máy trạng thái, từ chối chuyển trạng thái không hợp lệ và thử lại sau.

> [!question]- Khi nào dùng event sourcing?
> Cần lịch sử đầy đủ là yêu cầu nghiệp vụ. Không dùng chỉ để có audit log. Xem [CQRS và ES](./09-cqrs-event-sourcing.md).

## 4. Độ tin cậy

> [!question]- Một service chậm làm sập cả hệ, phòng thế nào?
> Timeout, bulkhead, circuit breaker, deadline propagation, retry budget, load shedding. Xem [resilience](./10-resilience.md).

> [!question]- Deploy mà không downtime khi đổi schema?
> Expand/contract: thêm cột mới, ghi cả hai, backfill, chuyển đọc, bỏ cột cũ. Code mới và cũ phải chạy đồng thời được.

> [!question]- Debug lỗi xuyên service?
> Trace theo `traceparent`, log có `trace_id`, metric RED. Xem [observability](./12-observability.md).

> [!question]- Test một hệ nhiều service?
> Unit, integration với DB/broker thật, contract test, ít E2E, canary và giám sát ở production. Xem [contract testing](./11-contract-testing.md).

## 5. Tình huống thiết kế: đặt hàng

**Đề**: người dùng đặt hàng, cần giữ kho, trừ tiền, gửi email. Payment là cổng bên ngoài, đôi khi chậm 20 giây.

```mermaid
sequenceDiagram
    participant U as Client
    participant O as Order
    participant I as Inventory
    participant P as Payment
    participant N as Notification
    U->>O: POST /orders (Idempotency-Key)
    O->>O: lưu PENDING + outbox
    O-->>U: 202, orderId
    O-)I: ReserveStock
    I-)O: StockReserved
    O-)P: Charge (key = orderId)
    P-)O: PaymentCaptured
    O-)N: OrderConfirmed
    U->>O: GET /orders/id (hoặc SSE)
```

Ý cần nêu:

1. Trả `202` vì không chắc hoàn tất nhanh, client theo dõi trạng thái.
2. `Idempotency-Key` chống bấm hai lần.
3. Payment timeout: **không biết** đã trừ chưa. Truy vấn theo key, không tự huỷ ngay.
4. Giữ kho có hạn (TTL), tiền về sau khi đã nhả kho thì hoàn tiền.
5. Email nằm ngoài saga: lỗi email không huỷ đơn.
6. Đối soát hằng ngày giữa đơn và giao dịch của cổng.
7. Đo: tỷ lệ đơn kẹt `PENDING` quá ngưỡng.

## 6. Câu hỏi bẫy

> [!question]- "Kafka bảo đảm exactly-once nên không cần idempotency?"
> Sai với tác động ra ngoài Kafka. Database, API, email vẫn cần.

> [!question]- "Có service mesh rồi thì không cần retry trong code?"
> Mesh không biết thao tác có idempotent không. Phải quyết định rõ tầng nào retry gì.

> [!question]- "Mỗi service một database nghĩa là mỗi service một server?"
> Không, là quyền sở hữu. Schema riêng với quyền riêng đã đạt yêu cầu logic.

> [!question]- "Circuit breaker mở thì trả dữ liệu mặc định là xong?"
> Chỉ khi dữ liệu mặc định đúng về nghiệp vụ. Trả số dư 0 hoặc quyền mặc định là nguy hiểm.

## Tham khảo

- [microservices.io patterns](https://microservices.io/patterns/index.html)
- [Google SRE Book](https://sre.google/sre-book/table-of-contents/)

Bài trước: [Serverless](./14-serverless.md) · Bắt đầu lại: [Tổng quan](./01-overview.md)
