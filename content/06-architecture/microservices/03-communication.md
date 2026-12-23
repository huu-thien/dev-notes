---
title: "Giao tiếp giữa service: đồng bộ và bất đồng bộ"
status: done
---

# Giao tiếp giữa service: đồng bộ và bất đồng bộ

> [!summary] Tóm tắt 30 giây
> - **Đồng bộ** (HTTP, gRPC): người gọi chờ kết quả, đơn giản, nhưng hai bên phải cùng sống.
> - **Bất đồng bộ** (queue, log, pub/sub): tách thời gian, chịu lỗi tốt hơn, đổi lại eventual consistency và khó debug hơn.
> - Phân biệt **command** (yêu cầu làm, một người nhận), **event** (việc đã xảy ra, ai quan tâm thì nghe), **query**.
> - Contract phải tương thích ngược vì hai bên không deploy cùng lúc.

## Mục lục

- [1. Hai trục phân loại](#1-hai-trục-phân-loại)
- [2. Đồng bộ](#2-đồng-bộ)
- [3. Bất đồng bộ](#3-bất-đồng-bộ)
- [4. Command, event, query](#4-command-event-query)
- [5. Thiết kế event](#5-thiết-kế-event)
- [6. Tiến hoá contract](#6-tiến-hoá-contract)
- [7. Việc dài qua API](#7-việc-dài-qua-api)
- [8. NestJS](#8-nestjs)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Hai trục phân loại

| | Một người nhận | Nhiều người nhận |
|---|---|---|
| Đồng bộ | HTTP/gRPC request | (hiếm) |
| Bất đồng bộ | Queue (command) | Pub/sub, log (event) |

```mermaid
sequenceDiagram
    participant O as Order
    participant P as Payment
    participant K as Broker
    Note over O,P: Đồng bộ
    O->>P: POST /charges
    P-->>O: 201 (O phải chờ, P chết thì O lỗi)
    Note over O,K: Bất đồng bộ
    O->>K: OrderPlaced
    O-->>O: trả 202 cho client
    K->>P: giao khi P sẵn sàng
```

## 2. Đồng bộ

| | [REST/HTTP](../../04-backend/api-design/02-rest.md) | [gRPC](../../04-backend/api-design/10-grpc.md) | [GraphQL](../../04-backend/api-design/09-graphql.md) |
|---|---|---|---|
| Hợp với | API công khai, tích hợp rộng | Nội bộ, hiệu năng, streaming | Lớp tổng hợp cho client |
| Contract | OpenAPI | Protobuf | Schema |
| Lưu ý | Dễ debug, cache HTTP | Cần load balancing L7 | Ít khi dùng giữa các service backend |

Mọi lời gọi đồng bộ cần: timeout, xử lý lỗi, và quyết định khi bên kia chết. Xem [resilience](./10-resilience.md).

gRPC dùng HTTP/2 với kết nối sống lâu: load balancer tầng 4 sẽ dồn mọi request của một client vào một pod. Cần balancing theo request (mesh, proxy L7, hoặc client-side).

## 3. Bất đồng bộ

| | Queue (RabbitMQ, SQS, BullMQ) | Log (Kafka) | Pub/sub nhẹ (NATS core, Redis pub/sub) |
|---|---|---|---|
| Sau khi tiêu thụ | Xoá | Giữ theo retention | Không lưu |
| Đọc lại | Không (trừ DLQ) | Được | Không |
| Thứ tự | Theo queue, yếu khi nhiều consumer | Theo partition | Không bảo đảm mạnh |
| Hợp với | Task, command | Event, nhiều consumer, audit | Tín hiệu tức thời, mất được |

Khái niệm queue và delivery guarantee đã có ở [Queue và xử lý bất đồng bộ](../../04-backend/general/05-queue-async.md). Phần Kafka xem [Kafka cho microservices](../kafka-study-pack/03-design-and-architecture/08-kafka-for-microservices.md), [retry, DLQ, idempotency](../kafka-study-pack/03-design-and-architecture/07-retry-dlq-idempotency.md) và [so sánh broker](../kafka-study-pack/03-design-and-architecture/09-kafka-vs-rabbitmq-vs-sqs-pulsar.md). Từ Kafka 4.2, **share group** cho phép dùng Kafka kiểu queue (production-ready).

## 4. Command, event, query

| | Command | Event |
|---|---|---|
| Tên | Mệnh lệnh: `ReserveStock` | Quá khứ: `OrderPlaced` |
| Người nhận | Đúng một, có thể từ chối | Không giới hạn, không từ chối được |
| Phụ thuộc | Bên gửi biết bên nhận | Bên nhận biết bên gửi |
| Chủ contract | Bên nhận | Bên phát |

Event giả dạng command (`UserNeedsWelcomeEmail`) là coupling trá hình: bên phát đang chỉ đạo bên nhận.

Ba kiểu event:

| Kiểu | Nội dung | Đánh đổi |
|---|---|---|
| Notification | Chỉ ID | Nhỏ, nhưng consumer gọi lại API (coupling, tải) |
| Event-carried state transfer | Đủ dữ liệu consumer cần | Độc lập, nhưng payload to, lộ nhiều dữ liệu |
| Domain event nội bộ | Chi tiết model | Đừng phát ra ngoài service, hãy dịch sang **integration event** |

## 5. Thiết kế event

Phong bì theo CloudEvents (đặc tả CNCF) giúp các service thống nhất metadata:

```ts
type CloudEvent<T> = {
  specversion: '1.0';
  id: string;       // duy nhất, dùng để chống trùng
  source: string;
  type: string;     // vd com.acme.order.placed.v1
  time: string;
  subject?: string; // aggregate id, thường cũng là partition key
  data: T;
};

export function orderPlaced(orderId: string, total: number): CloudEvent<{ total: number }> {
  return {
    specversion: '1.0',
    id: crypto.randomUUID(),
    source: '/ordering',
    type: 'com.acme.order.placed.v1',
    time: new Date().toISOString(),
    subject: orderId,
    data: { total },
  };
}

console.log(orderPlaced('o-1', 100).type); // com.acme.order.placed.v1
```

Tiền nên biểu diễn bằng số nguyên đơn vị nhỏ nhất hoặc chuỗi thập phân, kèm mã tiền tệ.

## 6. Tiến hoá contract

| Thay đổi | An toàn? |
|---|---|
| Thêm field tuỳ chọn | ✅ nếu consumer bỏ qua field lạ (tolerant reader) |
| Xoá hoặc đổi tên field | ❌ |
| Đổi kiểu, đổi ý nghĩa, đổi đơn vị | ❌ |
| Thêm giá trị enum | ⚠️ consumer phải có nhánh mặc định |
| Thêm field bắt buộc vào request | ❌ |

Đổi phá vỡ theo kiểu **expand and contract**: thêm cái mới, chạy song song, chuyển consumer, rồi mới xoá cái cũ. Với event: phát cả `v1` và `v2` một thời gian. Schema registry kiểm tra tương thích tự động, xem [Schema Registry](../kafka-study-pack/04-ecosystem/02-schema-registry.md).

## 7. Việc dài qua API

Đừng giữ request mở cho việc mất hàng phút:

```text
POST /exports            → 202 Accepted, Location: /exports/42
GET  /exports/42         → 200 { "status": "running" }
GET  /exports/42         → 200 { "status": "done", "url": "..." }
```

Hoặc báo kết quả bằng [webhook](../../04-backend/api-design/12-webhooks.md) hay [SSE](../../04-backend/api-design/11-websocket-sse.md).

## 8. NestJS

`@nestjs/microservices` có transporter cho TCP, Redis, NATS, MQTT, RabbitMQ, Kafka, gRPC. `@MessagePattern` cho request/response, `@EventPattern` cho event. Chi tiết: [NestJS WebSocket, microservices, CQRS](../../04-backend/nestjs/15-websockets-microservices-cqrs.md). NestJS 12 chuyển transporter NATS sang client NATS v3 (`@nats-io/*`): đọc migration guide khi nâng cấp.

> [!warning]
> Request/response qua message broker vẫn là **đồng bộ về mặt logic**: người gọi vẫn chờ, vẫn cần timeout, chỉ đổi đường truyền.

## 9. Lỗi thường gặp

```text
❌ A → B → C → D đồng bộ để trả một request
✅ Gọi song song, giữ bản sao dữ liệu, hoặc chuyển bước sau sang event

❌ Vừa ghi database vừa publish event bằng hai lời gọi rời
✅ Outbox (bài 08)

❌ Publish nguyên entity ORM làm payload event
✅ Contract riêng, có version

❌ Giả định message đến đúng một lần và đúng thứ tự
✅ Idempotent, mang version của aggregate
```

## 10. Câu hỏi phỏng vấn

> [!question]- Khi nào chọn đồng bộ?
> Khi người dùng cần câu trả lời ngay (query, kiểm tra quyền), luồng đơn giản, và chấp nhận lỗi khi bên kia chết. Phần việc làm sau được thì đẩy bất đồng bộ.

> [!question]- Bất đồng bộ có làm mất coupling không?
> Mất coupling về thời gian, không mất coupling về dữ liệu. Consumer vẫn phụ thuộc schema và ý nghĩa của event.

> [!question]- Làm sao đảm bảo thứ tự event?
> Cùng partition key (aggregate ID) để giữ thứ tự trong partition, một consumer xử lý tuần tự mỗi key, thêm version để bỏ event cũ. Thứ tự toàn cục hiếm khi cần và rất đắt.

## Tham khảo

- [Messaging pattern](https://microservices.io/patterns/communication-style/messaging.html)
- [CloudEvents](https://cloudevents.io/)
- [Martin Fowler: What do you mean by Event-Driven?](https://martinfowler.com/articles/201701-event-driven.html)

Bài trước: [Tách service](./02-service-decomposition.md) · Bài sau: [API gateway và BFF](./04-api-gateway-bff.md)
