---
title: "Microservices: khi nào nên, khi nào không"
status: done
---

# Microservices: khi nào nên, khi nào không

> [!summary] Tóm tắt 30 giây
> - Microservices là các service **deploy độc lập**, mỗi service sở hữu dữ liệu của nó, chia theo **năng lực nghiệp vụ**.
> - Thứ mua được: đội nhóm làm việc độc lập, scale và cô lập lỗi theo phần. Thứ phải trả: mạng, nhất quán dữ liệu, vận hành.
> - Mặc định hợp lý: bắt đầu bằng **modular monolith**, tách khi có lý do đo được.

## Mục lục

- [1. Ba kiểu kiến trúc](#1-ba-kiểu-kiến-trúc)
- [2. Đặc trưng thật sự](#2-đặc-trưng-thật-sự)
- [3. Cái giá của mạng](#3-cái-giá-của-mạng)
- [4. Khi nào nên và không nên](#4-khi-nào-nên-và-không-nên)
- [5. Điều kiện tiên quyết](#5-điều-kiện-tiên-quyết)
- [6. Modular monolith trong NestJS](#6-modular-monolith-trong-nestjs)
- [7. Distributed monolith](#7-distributed-monolith)
- [8. Bản đồ phần này](#8-bản-đồ-phần-này)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Ba kiểu kiến trúc

```mermaid
flowchart TB
    subgraph M["Monolith"]
        M1["Order + Payment + Catalog"] --> MDB[("1 database")]
    end
    subgraph MM["Modular monolith"]
        O["module Order"] --> MMDB[("1 database, schema riêng")]
        P["module Payment"] --> MMDB
    end
    subgraph MS["Microservices"]
        SO["order-service"] --> D1[("order db")]
        SP["payment-service"] --> D2[("payment db")]
        SO <-- "API hoặc event" --> SP
    end
```

| | Monolith | Modular monolith | Microservices |
|---|---|---|---|
| Đơn vị deploy | 1 | 1 | Nhiều |
| Gọi giữa các phần | Hàm | Hàm qua interface công khai | Mạng |
| Transaction xuyên phần | ACID | ACID (nên hạn chế) | Saga, eventual consistency |
| Scale | Cả khối | Cả khối | Từng service |
| Lỗi một phần | Có thể kéo sập cả khối | Như trên | Cô lập được **nếu** thiết kế resilience |
| Debug | Một stack trace | Một stack trace | Distributed tracing |
| Hạ tầng cần | Ít | Ít | CI/CD, orchestration, observability |

## 2. Đặc trưng thật sự

Một hệ thống là microservices khi:

1. **Deploy độc lập**: phát hành `payment` mà không phải phát hành `order` cùng lúc.
2. **Sở hữu dữ liệu**: không service nào đọc thẳng database của service khác.
3. **Ranh giới theo nghiệp vụ** ([bounded context](../ddd/01-ddd.md)), không theo tầng kỹ thuật.
4. **Một đội sở hữu** trọn vòng đời: code, deploy, on-call.

"Nhỏ" không phải tiêu chí. Số dòng code không quyết định ranh giới.

> [!note] Conway's Law
> Kiến trúc có xu hướng phản chiếu cấu trúc giao tiếp của tổ chức. Một đội 5 người vận hành 30 service là dấu hiệu ranh giới đi ngược với tổ chức.

## 3. Cái giá của mạng

Lời gọi hàm trở thành lời gọi mạng, kéo theo những giả định sai kinh điển (fallacies of distributed computing): mạng tin cậy, độ trễ bằng 0, băng thông vô hạn, mạng an toàn, topology không đổi…

Hai con số nên tự tính trước khi tách.

```ts
// Availability của một request phải đi qua N service nối tiếp
const chain = (availability: number, n: number) => availability ** n;
console.log((chain(0.999, 1) * 100).toFixed(2));  // 99.90
console.log((chain(0.999, 5) * 100).toFixed(2));  // 99.50
console.log((chain(0.999, 20) * 100).toFixed(2)); // 98.02

// Xác suất một request gặp ít nhất một lời gọi chậm khi fan-out n lời gọi song song,
// mỗi lời gọi có 1% khả năng chậm
const slow = (n: number) => 1 - 0.99 ** n;
console.log((slow(1) * 100).toFixed(1));   // 1.0
console.log((slow(10) * 100).toFixed(1));  // 9.6
console.log((slow(100) * 100).toFixed(1)); // 63.4
```

Giả định ở đây là lỗi độc lập và không có retry hay fallback, nhưng xu hướng thì rõ: chuỗi đồng bộ dài làm giảm độ sẵn sàng, fan-out lớn khuếch đại đuôi độ trễ.

## 4. Khi nào nên và không nên

| Dấu hiệu **nên** tách | Dấu hiệu **chưa nên** |
|---|---|
| Nhiều đội giẫm chân nhau khi release | Một đội nhỏ |
| Một phần cần scale rất khác (ví dụ xử lý ảnh, ingest) | Tải thấp và đều |
| Yêu cầu cô lập (PCI, dữ liệu nhạy cảm, tech stack khác) | Domain chưa rõ, ranh giới còn đổi liên tục |
| Ranh giới module đã ổn định, ít thay đổi chéo | Chưa có CI/CD, monitoring, tracing |
| Đã có nền tảng vận hành | Lý do là "để hiện đại" hoặc để CV đẹp |

```mermaid
flowchart TD
    A["Có vấn đề cụ thể về tốc độ phát hành, scale hoặc cô lập?"] -- "không" --> Z["Giữ modular monolith"]
    A -- "có" --> B["Đã thử giải quyết trong monolith chưa (module, cache, tách worker)?"]
    B -- "chưa" --> C["Thử trước"]
    B -- "rồi, không đủ" --> D["Ranh giới nghiệp vụ đã ổn định?"]
    D -- "chưa" --> C
    D -- "có" --> E["Đủ năng lực vận hành?"]
    E -- "chưa" --> F["Xây nền tảng trước"]
    E -- "có" --> G["Tách dần từng service (strangler fig)"]
```

Bước trung gian hay bị bỏ qua: **một codebase, nhiều loại process** (API và worker). Được scale độc lập mà chưa phải chia dữ liệu.

## 5. Điều kiện tiên quyết

- CI/CD tự động, rollback nhanh, mỗi service một pipeline.
- Log tập trung, metric, [tracing](./12-observability.md), alert.
- Quản lý cấu hình và [secret](../../04-backend/auth/14-secrets-management.md).
- Timeout, retry, circuit breaker là mặc định ([resilience](./10-resilience.md)).
- Chiến lược version API và event, [contract test](./11-contract-testing.md).
- Cách chạy hệ thống khi dev: chạy một service, phần còn lại dùng môi trường chung hoặc stub.

## 6. Modular monolith trong NestJS

Module chỉ lộ một facade, module khác không import repository của nó.

```ts
// payment/payment.module.ts
import { Module } from '@nestjs/common';
import { PaymentFacade } from './payment.facade';
import { PaymentRepository } from './payment.repository';

@Module({
  providers: [PaymentFacade, PaymentRepository],
  exports: [PaymentFacade], // KHÔNG export repository
})
export class PaymentModule {}
```

```text
src/
  modules/
    order/     { api, application, domain, infra, index.ts }
    payment/   { api, application, domain, infra, index.ts }
  main.ts      # HTTP
  worker.ts    # consumer, cùng codebase
```

Kỷ luật cần có để sau này tách được: mỗi module một schema database, không join chéo schema, giao tiếp bất đồng bộ qua event nội bộ, chặn import sai bằng lint rule. Cách tổ chức bên trong module xem [Kiến trúc ứng dụng](../application-architecture/01-overview.md).

## 7. Distributed monolith

Tệ nhất của cả hai thế giới: trả giá của mạng mà không được độc lập.

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Phải deploy nhiều service cùng lúc theo thứ tự | Contract không tương thích ngược |
| Một thay đổi nghiệp vụ sửa 5 repo | Cắt theo tầng kỹ thuật hoặc theo bảng |
| Đổi một cột làm hỏng service khác | Dùng chung database |
| Một request đi 8 bước đồng bộ | Service quá vụn |
| Thư viện "common" chứa logic domain | Coupling qua code dùng chung |

## 8. Bản đồ phần này

| Bài | Nội dung |
|---|---|
| [02](./02-service-decomposition.md) | Tách service |
| [03](./03-communication.md) | Sync, async, event |
| [04](./04-api-gateway-bff.md) | API gateway, BFF |
| [05](./05-service-discovery-mesh.md) | Service discovery, service mesh |
| [06](./06-data-management.md) | Database per service, truy vấn chéo |
| [07](./07-saga.md) | Saga |
| [08](./08-outbox-inbox-idempotency.md) | Outbox, inbox, idempotency |
| [09](./09-cqrs-event-sourcing.md) | CQRS, event sourcing |
| [10](./10-resilience.md) | Resilience |
| [11](./11-contract-testing.md) | Contract testing |
| [12](./12-observability.md) | Tracing và observability |
| [13](./13-migration-strangler-fig.md) | Migration |
| [14](./14-serverless.md) | Serverless |
| [15](./15-interview-questions.md) | Câu hỏi phỏng vấn tổng hợp |

## 9. Câu hỏi phỏng vấn

> [!question]- Bạn sẽ bắt đầu dự án mới bằng microservices chứ?
> Thường là không. Domain chưa rõ thì ranh giới sai, sửa ranh giới giữa service đắt hơn nhiều so với giữa module. Bắt đầu modular monolith với ranh giới rõ, tách khi có nhu cầu đo được. Ngoại lệ: đã hiểu domain rõ, nhiều đội ngay từ đầu, có sẵn nền tảng.

> [!question]- Microservices có làm hệ thống nhanh hơn không?
> Thường làm mỗi request chậm hơn vì thêm hop mạng và serialize. Cái cải thiện được là khả năng scale từng phần và tốc độ phát hành của nhiều đội.

> [!question]- Dấu hiệu nhận ra distributed monolith?
> Không deploy riêng được, dùng chung database, chuỗi gọi đồng bộ dài, thay đổi nhỏ lan qua nhiều service.

## Tham khảo

- [Martin Fowler: Microservices](https://martinfowler.com/articles/microservices.html)
- [Martin Fowler: MonolithFirst](https://martinfowler.com/bliki/MonolithFirst.html)
- [microservices.io patterns](https://microservices.io/patterns/index.html)

Bài sau: [Tách service](./02-service-decomposition.md)
