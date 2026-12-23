---
title: "DDD: anti-pattern và cách áp dụng dần"
status: done
---

# DDD: anti-pattern và cách áp dụng dần

> [!summary] Tóm tắt 30 giây
> - Lỗi phổ biến nhất: chép **hình thức** (folder, tên class) mà bỏ **ngôn ngữ và ranh giới**.
> - Aggregate quá to, anemic model, repository theo bảng là ba lỗi code hay gặp.
> - Với code cũ: không viết lại toàn bộ, tách dần một context bằng **strangler fig** và **ACL**.

## Mục lục

- [1. Anti-pattern strategic](#1-anti-pattern-strategic)
- [2. Anti-pattern tactical](#2-anti-pattern-tactical)
- [3. Khi nào không dùng](#3-khi-nào-không-dùng)
- [4. Đưa DDD vào code cũ](#4-đưa-ddd-vào-code-cũ)
- [5. Checklist review](#5-checklist-review)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Anti-pattern strategic

| Anti-pattern | Dấu hiệu | Cách sửa |
|---|---|---|
| **DDD-lite** | Có Entity, Repository nhưng không ai nói chuyện với expert | Bắt đầu từ glossary và Event Storming |
| Một model cho cả công ty | Class `Customer` 80 field | Tách theo bounded context |
| Chia service theo danh từ | `UserService`, `ProductService` gọi nhau chằng chịt | Chia theo năng lực nghiệp vụ |
| Đầu tư đều mọi nơi | Trang cấu hình cũng có aggregate | Phân loại core/supporting/generic |
| Microservice trước khi hiểu ranh giới | Mỗi tính năng sửa năm repo | Modular monolith trước |

## 2. Anti-pattern tactical

### Anemic model + service phình to

```ts
// ❌
type Order = { status: string; total: number };
function cancel(order: Order) {
  if (order.status !== 'SHIPPED') order.status = 'CANCELLED'; // nơi khác quên if là xong
}
```

```ts
// ✅
class Order {
  #status: 'PLACED' | 'SHIPPED' | 'CANCELLED' = 'PLACED';
  get status() { return this.#status; }
  ship(): void {
    if (this.#status !== 'PLACED') throw new Error('Chỉ giao đơn đã đặt');
    this.#status = 'SHIPPED';
  }
  cancel(): void {
    if (this.#status === 'SHIPPED') throw new Error('Đã giao, không huỷ được');
    this.#status = 'CANCELLED';
  }
}

const o = new Order();
o.ship();
try { o.cancel(); } catch (e) { console.log((e as Error).message); } // Đã giao, không huỷ được
```

Bản ❌ còn im lặng khi không huỷ được, người gọi tưởng đã xong.

### Các lỗi khác

| ❌ | Hậu quả | ✅ |
|---|---|---|
| Aggregate chứa cả lịch sử | Chậm, xung đột version | Aggregate nhỏ, lịch sử là dữ liệu riêng |
| Quan hệ ORM hai chiều giữa aggregate | Nạp cả đồ thị, sửa xuyên ranh giới | Tham chiếu bằng ID |
| Repository cho từng bảng | Lách aggregate root | Một repository mỗi root |
| Getter trả mảng nội bộ | Bên ngoài `push` phá invariant | Trả bản sao hoặc `readonly` |
| Setter cho mọi field | Không còn luật | Method theo ý định nghiệp vụ |
| Domain inject `HttpService`, `ConfigService` | Test khó, lệ thuộc framework | Truyền giá trị hoặc dùng port |
| Value Object bọc mọi string | Boilerplate, không thêm an toàn | Chỉ bọc khi có luật hoặc dễ nhầm |
| Domain event kiểu `OrderUpdated` | Consumer phải đoán đổi gì | `OrderCancelled`, `AddressChanged` |
| Gửi cả aggregate vào integration event | Lộ model nội bộ, khó đổi | Hợp đồng riêng, có version |
| Mỗi lớp một DTO và mapper giống hệt | Sửa một field đụng sáu file | Bớt tầng ở phần CRUD |

## 3. Khi nào không dùng

- Ứng dụng chủ yếu CRUD, ít luật.
- Prototype, script, công cụ nội bộ tuổi thọ ngắn.
- Team chưa quen và deadline sát: chi phí học rơi đúng lúc tệ nhất.
- Không có ai hiểu nghiệp vụ để hỏi.
- Bài toán khó về **kỹ thuật** (xử lý luồng dữ liệu, hiệu năng) hơn là về nghiệp vụ.

Ngay cả khi đó, hai thứ rẻ và vẫn đáng dùng: **đặt tên theo ngôn ngữ nghiệp vụ** và **Value Object cho tiền, thời gian, mã định danh**.

## 4. Đưa DDD vào code cũ

```mermaid
flowchart TD
    A["Chọn một luật hay sửa và hay lỗi"] --> B["Viết test mô tả hành vi hiện tại"]
    B --> C["Gom luật vào một module domain"]
    C --> D["Chặn đường ghi khác: chỉ qua use case mới"]
    D --> E["Đặt ACL giữa phần mới và phần cũ"]
    E --> F["Lặp lại với phần kế tiếp"]
```

1. Test **characterization** trước: ghi lại cái đang chạy, kể cả hành vi lạ.
2. Tìm mọi nơi ghi vào dữ liệu đó (API, cron, script, trigger). Còn một đường lách là invariant chưa được bảo vệ.
3. Bảng cũ có thể giữ nguyên, repository dịch giữa bảng và aggregate.
4. **Strangler fig**: route từng chức năng sang phần mới, phần cũ teo dần.
5. Ghi quyết định bằng [ADR](../application-architecture/05-adr-quality-attributes.md).

## 5. Checklist review

- [ ] Tên class, method, event có đúng từ người làm nghiệp vụ dùng?
- [ ] Domain có import framework, ORM, HTTP không?
- [ ] Có đường nào đổi trạng thái mà không qua aggregate root?
- [ ] Một use case sửa mấy aggregate? Nếu hơn một, lý do đã ghi?
- [ ] Ghi đồng thời được xử lý (version, lock, constraint)?
- [ ] Event có thể mất hoặc lặp không? Consumer chịu được?
- [ ] Context này có đang đọc thẳng bảng của context khác?

## 6. Câu hỏi phỏng vấn

> [!question]- Kể một lần DDD không phù hợp.
> Trang quản trị danh mục: chỉ thêm, sửa, xoá, không có luật ngoài validate. Thêm aggregate, repository, mapper chỉ tăng số file. Dùng controller → service → ORM.

> [!question]- Làm sao thuyết phục team áp dụng DDD?
> Không áp cả bộ. Chọn một chỗ đau có thật, giới thiệu glossary và một aggregate, đo bằng lỗi nghiệp vụ và thời gian sửa.

> [!question]- Aggregate hay bị xung đột khi ghi, làm gì?
> Xem có chứa dữ liệu không liên quan đến invariant không để tách ra. Retry khi an toàn. Điểm nóng thật thì đổi mô hình (giữ chỗ theo lô, hàng đợi theo key) hoặc khoá bi quan.

> [!question]- Refactor hệ cũ sang DDD bắt đầu từ đâu?
> Từ nơi hay thay đổi và quan trọng nhất, có test bao trước, tách một context với ACL, không viết lại toàn bộ.

## Tham khảo

- [Martin Fowler: Anemic Domain Model](https://martinfowler.com/bliki/AnemicDomainModel.html)
- [Martin Fowler: Strangler Fig](https://martinfowler.com/bliki/StranglerFigApplication.html)
- [Martin Fowler: Monolith First](https://martinfowler.com/bliki/MonolithFirst.html)
- [DDD Reference](https://www.domainlanguage.com/ddd/reference/)

---

Bài trước: [Ví dụ NestJS](06-nestjs-ordering-example.md) · Bài sau: [Kiến trúc ứng dụng](../application-architecture/01-overview.md)
