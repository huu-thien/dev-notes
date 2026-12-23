---
title: "Domain-Driven Design: tổng quan"
status: done
---

# Domain-Driven Design: tổng quan

> [!summary] Tóm tắt 30 giây
> - **DDD** là cách thiết kế phần mềm xoay quanh **mô hình của nghiệp vụ**, xây cùng người hiểu nghiệp vụ (domain expert).
> - **Strategic design**: chia bài toán lớn thành **subdomain** và **bounded context**, thống nhất **ubiquitous language**.
> - **Tactical design**: các khối để viết code bên trong một context: Entity, Value Object, Aggregate, Repository, Domain Event…
> - Phần strategic có giá trị nhất và hay bị bỏ qua nhất.
> - Nghiệp vụ đơn giản (CRUD) thì **không cần** tactical DDD.

## Mục lục

- [1. DDD giải quyết vấn đề gì](#1-ddd-giải-quyết-vấn-đề-gì)
- [2. Strategic và tactical](#2-strategic-và-tactical)
- [3. Các layer trong một bounded context](#3-các-layer-trong-một-bounded-context)
- [4. Anemic và rich model](#4-anemic-và-rich-model)
- [5. Khi nào dùng, khi nào không](#5-khi-nào-dùng-khi-nào-không)
- [6. Lộ trình bộ bài](#6-lộ-trình-bộ-bài)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. DDD giải quyết vấn đề gì

Phần khó của nhiều hệ thống không nằm ở framework hay database, mà ở **luật nghiệp vụ**: khi nào được huỷ đơn, hạn mức tính ra sao, hoàn tiền một phần xử lý thế nào. Nếu lập trình viên hiểu sai, code chạy đúng kỹ thuật vẫn sai nghiệp vụ.

Triệu chứng quen thuộc:

- Cùng một chữ "khách hàng" nhưng phòng bán hàng, kế toán và CSKH hiểu ba kiểu.
- Một luật ("đơn đã giao thì không sửa") bị chép ở controller, cron job và script import, rồi lệch nhau.
- Class `User` hay `Order` có vài chục field, mọi team cùng sửa.
- Đổi một luật phải đọc cả hệ thống để biết nó nằm ở đâu.

DDD (Eric Evans, sách *Domain-Driven Design*, 2003) đưa ra ba ý gốc:

1. Tập trung công sức vào **core domain**, phần tạo ra lợi thế của doanh nghiệp.
2. Xây **model** cùng domain expert, và để code thể hiện đúng model đó.
3. Dùng **ubiquitous language** bên trong một **bounded context** rõ ràng.

> [!note] DDD không phải là cấu trúc thư mục
> Tạo folder `domain/`, `application/`, `infrastructure/` chưa phải DDD. Một project không có folder nào tên như vậy nhưng code nói đúng ngôn ngữ nghiệp vụ và giữ ranh giới context vẫn đang làm DDD.

## 2. Strategic và tactical

| | Strategic design | Tactical design |
|---|---|---|
| Câu hỏi | Chia hệ thống thế nào? Đầu tư vào đâu? | Viết model trong một context thế nào? |
| Khái niệm | Domain, subdomain, bounded context, context map, ubiquitous language | Entity, value object, aggregate, repository, domain service, domain event, factory, specification |
| Người tham gia | Domain expert, product, architect, dev | Chủ yếu dev, có domain expert kiểm tra |
| Sai thì | Ranh giới service sai, rất tốn để sửa | Code khó bảo trì trong một module |

```mermaid
flowchart TD
    D["Domain: toàn bộ lĩnh vực kinh doanh"] --> S["Chia thành subdomain"]
    S --> B["Vẽ bounded context và context map"]
    B --> T["Trong từng context: chọn mức tactical phù hợp"]
    T --> C["Code và test"]
    C -- "học thêm từ domain expert" --> S
```

Vòng lặp ở sơ đồ là điều quan trọng: model không làm một lần rồi xong.

## 3. Các layer trong một bounded context

DDD thường tách code thành bốn lớp.

| Layer | Trách nhiệm | Chứa gì | Không chứa |
|---|---|---|---|
| **Domain** | Luật và khái niệm nghiệp vụ | Entity, Value Object, Aggregate, Domain Service, Domain Event, **interface** của Repository | HTTP, SQL, decorator của ORM |
| **Application** | Điều phối use case | Application Service (command/query handler), transaction, phân quyền theo use case, port ra ngoài | Luật nghiệp vụ |
| **Infrastructure** | Chi tiết kỹ thuật | **Cài đặt** Repository, ORM, message broker, email, API ngoài | Quyết định nghiệp vụ |
| **Interface** (presentation, UI) | Giao tiếp với bên ngoài | Controller, resolver, consumer, CLI, DTO, giao diện người dùng | Truy vấn database trực tiếp |

```mermaid
flowchart LR
    I["Interface: controller, consumer, UI"] --> A["Application"]
    A --> D["Domain"]
    F["Infrastructure: database, broker, API ngoài"] -- "implements interface của" --> D
    F -- "implements port của" --> A
```

Mũi tên là **chiều phụ thuộc trong code**: mọi thứ hướng vào domain, domain không phụ thuộc ai. Đây là **dependency inversion**, xem [SOLID](../../01-fundamentals/oop/02-solid.md) và [các kiến trúc hexagonal, onion, clean](../application-architecture/02-layered-hexagonal-onion-clean.md).

> [!warning] Repository nằm ở đâu
> **Interface** của repository thuộc domain (hoặc application), còn **class cài đặt** bằng SQL/ORM thuộc infrastructure. Nói gọn "Repository nằm ở infrastructure" làm mất đúng phần giúp domain không phụ thuộc database.

## 4. Anemic và rich model

```ts
// ❌ Anemic: object chỉ là túi dữ liệu, ai cũng sửa được, luật nằm rải rác
class Order {
  status = 'DRAFT';
  items: { price: number; quantity: number }[] = [];
}

const order = new Order();
order.status = 'PLACED'; // đơn rỗng mà vẫn "đã đặt"
console.log(order.status, order.items.length); // PLACED 0
```

```ts
// ✅ Rich: trạng thái chỉ đổi qua hành vi, luật đi cùng dữ liệu
class Order {
  #status: 'DRAFT' | 'PLACED' = 'DRAFT';
  #items: { price: number; quantity: number }[] = [];

  get status() { return this.#status; }

  add(price: number, quantity: number): void {
    if (this.#status !== 'DRAFT') throw new Error('Đơn đã đặt, không thêm được');
    this.#items.push({ price, quantity });
  }

  place(): void {
    if (this.#items.length === 0) throw new Error('Đơn chưa có sản phẩm');
    this.#status = 'PLACED';
  }
}

const order = new Order();
try {
  order.place();
} catch (error) {
  console.log((error as Error).message); // Đơn chưa có sản phẩm
}
order.add(100, 2);
order.place();
console.log(order.status); // PLACED
```

Martin Fowler gọi kiểu đầu là **Anemic Domain Model**. Nó không sai với CRUD, nhưng là anti-pattern khi bạn đã trả chi phí dựng các layer DDD mà domain không giữ luật nào.

> [!tip] Phong cách hàm cũng làm được DDD
> Rich model không bắt buộc dùng class. Kiểu bất biến + hàm thuần (`place(order): Result<PlacedOrder, Error>`) vẫn giữ luật ở domain, và discriminated union của TypeScript giúp trạng thái sai không biểu diễn được.

## 5. Khi nào dùng, khi nào không

| Tình huống | Gợi ý |
|---|---|
| Nhiều luật, nhiều trạng thái, ngoại lệ chồng chéo (bảo hiểm, ngân hàng, logistics, đặt chỗ) | DDD đầy đủ cho **core domain** |
| Nhiều team, một hệ thống lớn, thuật ngữ dễ nhầm | Strategic design, dù code đơn giản |
| CRUD: danh mục, trang quản trị, CMS | Không dùng tactical DDD, controller → service → ORM là đủ |
| Hệ thống chủ yếu biến đổi dữ liệu (ETL, pipeline) | Mô hình pipeline, không cần aggregate |
| MVP chưa rõ nghiệp vụ, sẽ vứt đi nếu sai | Giữ đơn giản, chỉ ghi lại thuật ngữ |
| Không tiếp cận được domain expert | Khó làm DDD đúng nghĩa, model sẽ là phỏng đoán |

Không cần chọn một kiểu cho cả hệ thống: core domain đáng được model kỹ, phần phụ trợ viết CRUD hoặc mua ngoài.

## 6. Lộ trình bộ bài

| Bài | Nội dung |
|---|---|
| [02. Strategic design](02-strategic-design.md) | Domain, subdomain, bounded context, ubiquitous language, context map |
| [03. Event Storming](03-event-storming.md) | Workshop khám phá nghiệp vụ |
| [04. Tactical: các khối xây dựng](04-tactical-building-blocks.md) | Entity, Value Object, Aggregate, Domain Event, Domain Service, Factory, Specification |
| [05. Repository và Application Service](05-repository-application-service.md) | Repository, transaction, Unit of Work, outbox, CQRS |
| [06. Ví dụ NestJS](06-nestjs-ordering-example.md) | Module đặt hàng hoàn chỉnh, có test |
| [07. Anti-pattern](07-anti-patterns.md) | Lỗi hay gặp, cách đưa DDD vào code cũ |

## 7. Câu hỏi phỏng vấn

> [!question]- DDD là gì? Giải thích trong một phút.
> Cách thiết kế phần mềm lấy model của nghiệp vụ làm trung tâm. Ở mức strategic, chia domain thành subdomain và bounded context, mỗi context có ubiquitous language riêng. Ở mức tactical, dùng entity, value object, aggregate… để giữ luật trong code. Đáng dùng khi độ phức tạp nằm ở nghiệp vụ.

> [!question]- Strategic và tactical khác nhau thế nào, cái nào quan trọng hơn?
> Strategic quyết định ranh giới và nơi đầu tư, tactical quyết định cách viết code trong ranh giới. Ranh giới sai tốn kém hơn nhiều so với một class viết chưa đẹp, nên strategic thường quan trọng hơn. Dùng tactical mà bỏ strategic hay bị gọi là "DDD-lite".

> [!question]- Anemic domain model là gì, có luôn xấu không?
> Model chỉ có getter/setter, luật nằm hết ở service. Với CRUD thì chấp nhận được. Với nghiệp vụ phức tạp thì luật bị lặp và không có gì ngăn trạng thái không hợp lệ.

> [!question]- Có cần microservices để làm DDD không?
> Không. Bounded context là ranh giới **model**, microservice là ranh giới **triển khai**. Nhiều context sống tốt trong một modular monolith, xem [vertical slice và modular monolith](../application-architecture/03-vertical-slice-modular-monolith.md).

## Tham khảo

- [DDD Reference, Eric Evans](https://www.domainlanguage.com/ddd/reference/)
- [Martin Fowler: Domain Driven Design](https://martinfowler.com/bliki/DomainDrivenDesign.html)
- [Martin Fowler: Anemic Domain Model](https://martinfowler.com/bliki/AnemicDomainModel.html)
- [DDD Crew: starter modelling process](https://github.com/ddd-crew/ddd-starter-modelling-process)

---

Bài sau: [Strategic design](02-strategic-design.md)
