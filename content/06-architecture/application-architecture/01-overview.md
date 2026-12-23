---
title: "Kiến trúc ứng dụng: coupling, cohesion và dependency rule"
status: done
---

# Kiến trúc ứng dụng: coupling, cohesion và dependency rule

> [!summary] Tóm tắt 30 giây
> - **Kiến trúc** là các quyết định **khó đổi**: ranh giới, chiều phụ thuộc, cách các phần giao tiếp.
> - Mục tiêu: **low coupling, high cohesion**. Thứ thay đổi cùng nhau thì ở cùng nhau.
> - **Dependency rule**: chi tiết kỹ thuật phụ thuộc vào nghiệp vụ, không ngược lại.
> - Không có kiến trúc tốt nhất, chỉ có đánh đổi phù hợp với **quality attributes** đang cần.

## Mục lục

- [1. Kiến trúc là gì](#1-kiến-trúc-là-gì)
- [2. Coupling](#2-coupling)
- [3. Cohesion](#3-cohesion)
- [4. Dependency rule](#4-dependency-rule)
- [5. Bản đồ các kiểu kiến trúc](#5-bản-đồ-các-kiểu-kiến-trúc)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

Nền tảng cần có: [OOP](../../01-fundamentals/oop/01-oop.md) và [SOLID](../../01-fundamentals/oop/02-solid.md).

## 1. Kiến trúc là gì

Câu hỏi để nhận ra một quyết định kiến trúc: **"nếu sai, sửa tốn bao nhiêu?"** Tên biến sửa trong một phút. Ranh giới service, mô hình dữ liệu, giao tiếp đồng bộ hay bất đồng bộ sửa mất nhiều tháng.

| Mức | Câu hỏi | Ví dụ |
|---|---|---|
| Code | Hàm, class viết thế nào | SOLID, design pattern |
| **Application architecture** (bộ bài này) | Một ứng dụng tổ chức bên trong ra sao | Layered, hexagonal, vertical slice, modular monolith |
| System architecture | Nhiều ứng dụng nối với nhau ra sao | [Microservices](../microservices/01-overview.md), event-driven |

| Bài | Nội dung |
|---|---|
| 01 | Coupling, cohesion, dependency rule (bài này) |
| [02](02-layered-hexagonal-onion-clean.md) | Layered, Hexagonal, Onion, Clean |
| [03](03-vertical-slice-modular-monolith.md) | Vertical Slice, Modular Monolith |
| [04](04-nestjs-structure-testing.md) | Cấu trúc thư mục NestJS và testing |
| [05](05-adr-quality-attributes.md) | Quality attributes, ADR, cách chọn |

## 2. Coupling

Mức độ một phần **bị ảnh hưởng khi phần khác đổi**.

| Loại (xấu dần) | Ví dụ | Vì sao đau |
|---|---|---|
| Qua dữ liệu tối thiểu | `send(email, subject)` | Chấp nhận được |
| Qua cấu trúc thừa (stamp) | Truyền cả `User` để lấy email | Đổi `User` ảnh hưởng nơi không liên quan |
| Qua cờ điều khiển | `render(data, isPdf)` | Người gọi điều khiển bên trong |
| Qua dữ liệu chung | Biến global, **bảng database dùng chung** | Không biết ai phụ thuộc |
| Qua nội tạng | Sửa field private, patch prototype | Vỡ bất kỳ lúc nào |

Còn có coupling **theo thời gian** (phải gọi `init()` trước `run()`), **theo runtime** (A gọi HTTP sang B, B chết thì A chết) và **theo triển khai** (phải deploy cùng nhau).

```ts
type User = { id: string; email: string; passwordHash: string };

// ❌ cần cả User dù chỉ dùng email
const greetingBad = (user: User) => `Gửi tới ${user.email}`;
// ✅ chỉ đòi thứ mình cần: test dễ, đổi User không ảnh hưởng
const greeting = (recipient: { email: string }) => `Gửi tới ${recipient.email}`;

const user: User = { id: '1', email: 'a@example.com', passwordHash: 'x' };
console.log(greetingBad(user), '|', greeting({ email: 'b@example.com' }));
// Gửi tới a@example.com | Gửi tới b@example.com
```

Không thể và không nên có coupling bằng 0: phần mềm là các phần làm việc với nhau. Cái cần tránh là phụ thuộc vào thứ **hay đổi** và **không công khai**.

## 3. Cohesion

Mức độ các thứ trong một module **thuộc về nhau**.

```text
❌ Cohesion thấp: chia theo loại kỹ thuật      ✅ Cohesion cao: chia theo nghiệp vụ
src/                                           src/
├─ controllers/  (order, user, product)        ├─ ordering/   (controller, service, repo)
├─ services/     (order, user, product)        ├─ catalog/
└─ repositories/ (order, user, product)        └─ identity/
```

Thêm field vào đơn hàng: bên trái sửa ba thư mục xen với code không liên quan, bên phải sửa một thư mục và một team sở hữu.

Phép thử cohesion: những file trong module có **thay đổi cùng nhau** không? Lịch sử git trả lời được:

```bash
# các file được sửa nhiều nhất trong 6 tháng
git log --since="6 months ago" --format= --name-only | grep . | sort | uniq -c | sort -rn | head -20
```

`utils/`, `common/`, `helpers/` là nơi cohesion đi để chết: mọi thứ phụ thuộc vào chúng và chúng không thuộc về ai.

## 4. Dependency rule

Code **chính sách** (luật nghiệp vụ) không được phụ thuộc code **chi tiết** (database, framework, giao thức). Chi tiết hay đổi và khó test, chính sách là thứ cần giữ.

```mermaid
flowchart LR
    subgraph Bad["Phụ thuộc trực tiếp"]
        S1["OrderService"] --> M1["MySqlClient"]
    end
    subgraph Good["Đảo ngược phụ thuộc"]
        S2["OrderService"] --> P["OrderStore (interface)"]
        M2["MySqlOrderStore"] -- implements --> P
    end
```

Điểm mấu chốt của đảo ngược: **interface thuộc về bên dùng** và được viết theo nhu cầu của bên dùng, không sao chép API của thư viện.

```ts
// thuộc về nghiệp vụ
interface PriceSource {
  priceOf(sku: string): Promise<number>;
}

async function quote(source: PriceSource, sku: string, quantity: number) {
  return (await source.priceOf(sku)) * quantity;
}

// thuộc về hạ tầng: bản thật gọi HTTP, bản test trả hằng số
const fixed: PriceSource = { priceOf: async () => 50 };
console.log(await quote(fixed, 'sku-1', 3)); // 150
```

Ba khái niệm hay bị lẫn:

| Khái niệm | Là gì |
|---|---|
| **Dependency Inversion** (nguyên tắc) | Phụ thuộc vào abstraction do tầng cao định nghĩa |
| **Dependency Injection** (kỹ thuật) | Đưa dependency từ ngoài vào |
| **IoC container** (công cụ) | Tự tạo và nối object, như DI của NestJS |

Inject `PrismaService` thẳng vào use case là có DI nhưng **không** có dependency inversion.

## 5. Bản đồ các kiểu kiến trúc

```mermaid
flowchart TD
    Q["Muốn tổ chức theo trục nào?"] --> H["Theo tầng kỹ thuật"]
    Q --> V["Theo tính năng và nghiệp vụ"]
    H --> L["Layered"]
    H --> D["Hexagonal, Onion, Clean: thêm đảo ngược phụ thuộc"]
    V --> VS["Vertical Slice"]
    V --> MM["Modular Monolith"]
    MM --> MS["Microservices khi thật sự cần deploy độc lập"]
```

Chúng **kết hợp được**: modular monolith, module core dùng hexagonal, module CRUD dùng layered, bên trong chia theo slice.

## 6. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Chọn kiến trúc theo độ nổi tiếng | Chọn theo vấn đề và ràng buộc |
| Gom đoạn code **trông** giống nhau vào một hàm chung | Chỉ gom khi chúng đổi vì **cùng lý do** |
| Interface cho mọi class | Interface ở ranh giới cần thay hoặc cần fake |
| Import vòng rồi chữa bằng `forwardRef` mãi | Tách phần chung hoặc dùng event |

## 7. Câu hỏi phỏng vấn

> [!question]- Coupling và cohesion là gì?
> Coupling là mức phụ thuộc **giữa** các module, cohesion là mức liên quan **bên trong** một module. Muốn coupling thấp, cohesion cao để một thay đổi chỉ chạm một chỗ.

> [!question]- DRY có làm tăng coupling không?
> Có thể. Gom hai đoạn giống nhau nhưng thuộc hai nghiệp vụ tạo phụ thuộc giả, rồi hàm chung mọc thêm cờ. DRY là về **tri thức** không lặp, không phải ký tự không lặp.

> [!question]- Dependency Inversion khác Dependency Injection thế nào?
> Inversion là chiều phụ thuộc trong code, injection là cách truyền object vào. Có thể inject một class cụ thể mà không đảo ngược gì.

## Tham khảo

- [Martin Fowler: Software Architecture Guide](https://martinfowler.com/architecture/)
- [Martin Fowler: Reducing Coupling](https://martinfowler.com/ieeeSoftware/coupling.pdf)
- [Robert C. Martin: The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html)

---

Bài trước: [DDD: anti-pattern](../ddd/07-anti-patterns.md) · Bài sau: [Layered, Hexagonal, Onion, Clean](02-layered-hexagonal-onion-clean.md)
