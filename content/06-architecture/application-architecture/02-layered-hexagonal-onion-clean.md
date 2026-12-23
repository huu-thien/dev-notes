---
title: "Layered, Hexagonal, Onion và Clean Architecture"
status: done
---

# Layered, Hexagonal, Onion và Clean Architecture

> [!summary] Tóm tắt 30 giây
> - **Layered**: trên gọi dưới, database nằm đáy. Đơn giản, nhưng nghiệp vụ phụ thuộc hạ tầng.
> - **Hexagonal** (Ports and Adapters): ứng dụng ở giữa, thế giới ngoài nối qua **port** bằng **adapter**.
> - **Onion** và **Clean**: cùng ý, vẽ thành các vòng đồng tâm, **phụ thuộc chỉ hướng vào trong**.
> - Ba kiểu sau khác nhau về từ vựng và chi tiết hơn là về bản chất.

## Mục lục

- [1. Layered architecture](#1-layered-architecture)
- [2. Hexagonal](#2-hexagonal)
- [3. Onion](#3-onion)
- [4. Clean Architecture](#4-clean-architecture)
- [5. So sánh](#5-so-sánh)
- [6. Một ví dụ, nhiều adapter](#6-một-ví-dụ-nhiều-adapter)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Layered architecture

```mermaid
flowchart TD
    P["Presentation: controller"] --> B["Business: service"]
    B --> D["Data access: repository"]
    D --> DB[("Database")]
```

Quy tắc: tầng trên chỉ gọi tầng dưới. Biến thể **strict** chỉ cho gọi tầng ngay dưới, **relaxed** cho nhảy tầng.

Đây là mặc định của đa số dự án NestJS: controller → service → repository.

| Ưu | Nhược |
|---|---|
| Ai cũng hiểu, ít file | Business phụ thuộc data access, khó test nếu không mock |
| Đủ cho CRUD | Dễ thành **database-driven design**: model là bảng |
| Onboard nhanh | **Sinkhole**: tầng chỉ chuyển tiếp, không làm gì |
| | Service phình thành vài nghìn dòng |

> [!note] Layer khác tier
> **Layer** là phân chia logic trong code. **Tier** là phân chia vật lý khi chạy (browser, app server, database). Ba layer có thể nằm trong một tier.

## 2. Hexagonal

Alistair Cockburn, khoảng 2005, tên chính thức **Ports and Adapters**. Hình lục giác chỉ để vẽ được nhiều cạnh, con số sáu không có ý nghĩa.

```mermaid
flowchart LR
    REST["REST controller"] --> IP["Driving port: use case"]
    CLI["CLI, cron, consumer"] --> IP
    T["Test"] --> IP
    subgraph App["Ứng dụng"]
        IP --> Core["Nghiệp vụ"]
        Core --> OP["Driven port: cần lưu, cần gửi"]
    end
    PG["Adapter PostgreSQL"] -- implements --> OP
    Mail["Adapter email"] -- implements --> OP
    Fake["Adapter in-memory"] -- implements --> OP
```

| | Driving (primary) | Driven (secondary) |
|---|---|---|
| Ai chủ động | Bên ngoài gọi vào ứng dụng | Ứng dụng gọi ra ngoài |
| Port | API của ứng dụng | Thứ ứng dụng cần |
| Adapter | Controller, consumer, CLI, test | Repository SQL, client HTTP, publisher |

Mục tiêu ban đầu của Cockburn: chạy và test được ứng dụng **không cần** UI và database thật.

## 3. Onion

Jeffrey Palermo, 2008. Vòng từ trong ra: **Domain Model** → **Domain Services** (gồm interface repository) → **Application Services** → ngoài cùng là UI, infrastructure, test.

Điểm nhấn so với layered: database không còn ở đáy mà ở **vành ngoài**. Onion gắn với từ vựng DDD hơn hexagonal.

## 4. Clean Architecture

Robert C. Martin, 2012, tổng hợp hexagonal, onion và vài ý khác.

```mermaid
flowchart LR
    F["Frameworks và Drivers: web, DB"] --> A["Interface Adapters: controller, presenter, gateway"]
    A --> U["Use Cases: luật của ứng dụng"]
    U --> E["Entities: luật của doanh nghiệp"]
```

**The Dependency Rule**: phụ thuộc trong source code chỉ hướng vào trong. Vòng trong không biết **tên** bất kỳ thứ gì ở vòng ngoài.

Những điểm hay gây hiểu lầm:

- "Entity" của Clean là object chứa luật cốt lõi, không phải entity của ORM.
- Bốn vòng chỉ là **sơ đồ minh hoạ**, không bắt buộc đúng bốn.
- **Luồng điều khiển** và **chiều phụ thuộc** khác nhau: use case gọi presenter/repository ở ngoài qua interface khai báo ở trong.
- Input/output boundary và presenter đầy đủ thường thừa với API JSON: trả thẳng DTO là đủ.

## 5. So sánh

| | Layered | Hexagonal | Onion | Clean |
|---|---|---|---|---|
| Trung tâm | Không có, đáy là DB | Ứng dụng | Domain model | Entities |
| Đảo ngược phụ thuộc | Không bắt buộc | Có | Có | Có |
| Bên trong lõi | Không quy định | **Không quy định** | Domain/Application | Entities/Use cases |
| Từ vựng | Controller, service, repo | Port, adapter | Vòng, domain service | Use case, gateway, presenter |
| Số file, ánh xạ | Ít | Vừa | Vừa đến nhiều | Nhiều nếu làm đủ |

Trong thực tế, một "clean architecture" viết gọn và một "hexagonal" có thư mục domain/application thường là **cùng một code**.

## 6. Một ví dụ, nhiều adapter

```ts
// lõi
interface NotificationPort { send(to: string, message: string): Promise<void> }

class RegisterUser {
  readonly #notify: NotificationPort;
  readonly #emails = new Set<string>();
  constructor(notify: NotificationPort) { this.#notify = notify; }

  async execute(email: string): Promise<'created' | 'exists'> {
    if (this.#emails.has(email)) return 'exists';
    this.#emails.add(email);
    await this.#notify.send(email, 'Chào mừng');
    return 'created';
  }
}

// driven adapter
const sent: string[] = [];
const useCase = new RegisterUser({ send: async (to) => void sent.push(to) });

// driving adapter: dịch "dòng lệnh" sang lời gọi use case. REST controller làm việc tương tự
async function cli(args: string[]) {
  console.log(await useCase.execute(args[0]!));
}

await cli(['a@example.com']); // created
await cli(['a@example.com']); // exists
console.log(sent); // [ 'a@example.com' ]
```

Trong hệ thật, tính duy nhất phải do database đảm bảo bằng unique constraint, `Set` ở đây chỉ để minh hoạ. Ví dụ đầy đủ với NestJS: [domain đặt hàng](../ddd/06-nestjs-ordering-example.md).

## 7. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Port trả kiểu của Prisma, `Response` của HTTP | Port dùng kiểu của lõi |
| Port sao y API thư viện (`findMany(args)`) | Port theo nhu cầu (`findOverdue(date)`) |
| Áp bốn tầng, ba lần mapping cho bảng cấu hình | Module CRUD dùng layered |
| Domain có `@Entity`, `@ApiProperty` rồi gọi là clean | Chấp nhận thực dụng và gọi đúng tên, hoặc tách |
| Controller gọi thẳng repository ở module hexagonal | Đi qua use case |
| Mock mọi port rồi tin SQL đúng | Thêm integration test cho adapter |

## 8. Câu hỏi phỏng vấn

> [!question]- Layered khác hexagonal ở điểm cốt lõi nào?
> Chiều phụ thuộc giữa nghiệp vụ và dữ liệu. Layered: nghiệp vụ phụ thuộc data access. Hexagonal: data access implement port do lõi định nghĩa.

> [!question]- Port và adapter là gì?
> Port là interface ở ranh giới ứng dụng, theo ngôn ngữ của ứng dụng. Adapter nối một công nghệ cụ thể vào port.

> [!question]- Hexagonal, onion, clean khác nhau thế nào?
> Cùng nguyên tắc phụ thuộc hướng vào lõi. Hexagonal nói trong/ngoài và không quy định cấu trúc lõi, onion chia lõi theo DDD, clean đặt tên use case, entity, adapter.

> [!question]- Nhược điểm của clean architecture?
> Nhiều file, mapping lặp, gián tiếp khó lần theo, dễ áp máy móc. Chỉ đáng khi có luật nghiệp vụ cần bảo vệ.

## Tham khảo

- [Alistair Cockburn: Hexagonal Architecture](https://alistair.cockburn.us/hexagonal-architecture/)
- [Jeffrey Palermo: The Onion Architecture](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/)
- [Robert C. Martin: The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html)
- [Martin Fowler: PresentationDomainDataLayering](https://martinfowler.com/bliki/PresentationDomainDataLayering.html)

---

Bài trước: [Tổng quan](01-overview.md) · Bài sau: [Vertical Slice và Modular Monolith](03-vertical-slice-modular-monolith.md)
