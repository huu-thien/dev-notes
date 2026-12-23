---
title: "Strategic design: subdomain, bounded context, context map"
status: done
---

# Strategic design: subdomain, bounded context, context map

> [!summary] Tóm tắt 30 giây
> - **Domain** là lĩnh vực doanh nghiệp hoạt động, chia thành **core**, **supporting** và **generic subdomain**.
> - **Ubiquitous language**: một bộ thuật ngữ mà expert, tài liệu, code và test cùng dùng.
> - **Bounded context**: ranh giới trong đó một từ chỉ có **một nghĩa** và một model nhất quán.
> - **Context map**: các context nối với nhau ra sao, ai phụ thuộc ai.
> - Subdomain thuộc **bài toán**, bounded context thuộc **lời giải**.

## Mục lục

- [1. Domain và subdomain](#1-domain-và-subdomain)
- [2. Ubiquitous language](#2-ubiquitous-language)
- [3. Bounded context](#3-bounded-context)
- [4. Context map](#4-context-map)
- [5. Anticorruption Layer bằng code](#5-anticorruption-layer-bằng-code)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

Ví dụ xuyên suốt: một cửa hàng online bán sách.

## 1. Domain và subdomain

| Loại | Ý nghĩa | Đầu tư | Ví dụ cửa hàng sách |
|---|---|---|---|
| **Core** | Thứ làm doanh nghiệp khác đối thủ | Người giỏi nhất, model kỹ, tự viết | Gợi ý sách, định giá và khuyến mãi |
| **Supporting** | Cần cho core nhưng không tạo khác biệt | Tự viết đơn giản hoặc thuê ngoài | Quản lý kho, đổi trả |
| **Generic** | Bài toán ai cũng giống nhau | Mua hoặc dùng sẵn | Đăng nhập, thanh toán, gửi email, kế toán |

```mermaid
quadrantChart
    title Chọn mức đầu tư cho subdomain
    x-axis "Phức tạp thấp" --> "Phức tạp cao"
    y-axis "Ít khác biệt" --> "Khác biệt cao"
    quadrant-1 "Core: tự xây, DDD đầy đủ"
    quadrant-2 "Tự xây, giữ đơn giản"
    quadrant-3 "Supporting: CRUD"
    quadrant-4 "Generic: mua ngoài"
    "Định giá": [0.8, 0.85]
    "Kho": [0.55, 0.35]
    "Danh mục": [0.25, 0.3]
    "Thanh toán": [0.8, 0.15]
```

Phân loại phụ thuộc **doanh nghiệp**: thanh toán là generic với cửa hàng sách nhưng là core với một công ty cổng thanh toán. Phân loại cũng đổi theo thời gian.

## 2. Ubiquitous language

Ngôn ngữ chung không phải bảng dịch giữa business và dev. Mục tiêu là **không cần dịch**.

| Người dùng nói | ❌ Code | ✅ Code |
|---|---|---|
| "Khách **đặt** đơn" | `updateStatus(order, 2)` | `order.place()` |
| "Kho **giữ** hàng" | `product.qty -= n` | `stock.reserve(n, orderId)` |
| "Đơn **hết hạn** giữ chỗ" | `isFlag === true` | `reservation.isExpired(now)` |

Cách xây dựng:

1. Ghi thuật ngữ khi nghe domain expert nói, kèm định nghĩa và ví dụ, **theo từng context**.
2. Nghe thấy hai nghĩa cho một từ thì tách từ, hoặc nhận ra đó là hai context.
3. Đặt tên class, method, event, endpoint, test theo đúng thuật ngữ.
4. Thuật ngữ đổi thì đổi code. Để lại tên cũ là bắt đầu lại việc dịch.

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';

type Reservation = { expiresAt: Date };
const isExpired = (r: Reservation, now: Date) => now >= r.expiresAt;

// tên test là câu domain expert đọc hiểu được
test('chỗ giữ hết hạn đúng thời điểm expiresAt', () => {
  const r = { expiresAt: new Date('2026-01-01T10:00:00Z') };
  assert.equal(isExpired(r, new Date('2026-01-01T09:59:59Z')), false);
  assert.equal(isExpired(r, new Date('2026-01-01T10:00:00Z')), true);
});
```

> [!tip] Ngôn ngữ của team dùng tiếng Việt
> Code thường viết tiếng Anh, nghiệp vụ nói tiếng Việt. Hãy giữ một **glossary** hai cột (tiếng Việt ↔ tên trong code) ngay trong repo, mỗi khái niệm đúng một tên.

## 3. Bounded context

Chữ "Product" trong cửa hàng:

| Context | "Product" là | Thuộc tính quan trọng |
|---|---|---|
| Catalog | Thứ để khách xem | tên, mô tả, ảnh, tác giả |
| Pricing | Thứ có giá | giá niêm yết, quy tắc giảm |
| Inventory | Thứ nằm trên kệ | SKU, tồn, vị trí kho |
| Shipping | Kiện hàng | cân nặng, kích thước |

Cố làm một class `Product` chứa tất cả sẽ tạo ra class khổng lồ mà mọi team phải phối hợp mỗi lần sửa. Mỗi context có model riêng, liên hệ nhau qua **ID** (`productId`).

```mermaid
flowchart LR
    subgraph C["Catalog"]
        P1["Product: title, author"]
    end
    subgraph PR["Pricing"]
        P2["PricedItem: productId, listPrice"]
    end
    subgraph INV["Inventory"]
        P3["StockItem: productId, onHand"]
    end
    P1 -. "cùng productId" .- P2
    P1 -. "cùng productId" .- P3
```

Dấu hiệu tìm ranh giới:

- Cùng một từ nhưng nghĩa hoặc vòng đời khác nhau.
- Các phòng ban, expert khác nhau chịu trách nhiệm.
- Luật nhất quán chỉ cần trong nhóm dữ liệu đó.
- Nhịp thay đổi và yêu cầu tải khác nhau.
- Trên Event Storming: **pivotal event** đánh dấu chuyển giai đoạn, xem [Event Storming](03-event-storming.md).

Quan hệ với những thứ khác:

| Khái niệm | Là ranh giới của | Ghi chú |
|---|---|---|
| Subdomain | Bài toán nghiệp vụ | Được khám phá |
| Bounded context | Model và ngôn ngữ | Được thiết kế. Lý tưởng là khớp một subdomain, thực tế hệ cũ hay lệch |
| Module | Code | Một context thường là một hoặc vài module |
| Microservice | Triển khai | Không nên cắt nhỏ hơn mức cần. Một context không nên bị chia đôi cho hai team |
| Team | Quyền sở hữu | Một context có **một** team sở hữu |

## 4. Context map

Trong mỗi quan hệ, **upstream** là bên có thay đổi ảnh hưởng bên kia, **downstream** là bên chịu ảnh hưởng. Đây không phải chiều của request.

| Pattern | Ý nghĩa | Dùng khi | Cái giá |
|---|---|---|---|
| **Partnership** | Hai team cùng thành bại, lập kế hoạch chung | Hai context phải phát hành cùng nhau | Tốn phối hợp |
| **Shared Kernel** | Dùng chung một phần model nhỏ | Phần chung ổn định, team tin nhau | Đổi phải hỏi nhau |
| **Customer/Supplier** | Upstream đưa nhu cầu downstream vào kế hoạch | Upstream chịu phục vụ | Cần đàm phán |
| **Conformist** | Downstream dùng nguyên model upstream | Model upstream đủ tốt, không có tiếng nói | Bị kéo theo mọi thay đổi |
| **Anticorruption Layer (ACL)** | Downstream dịch model ngoài sang model mình | Hệ cũ, API bên thứ ba | Thêm code dịch |
| **Open Host Service** | Upstream mở API chung cho nhiều bên | Nhiều consumer | Phải giữ tương thích |
| **Published Language** | Ngôn ngữ trao đổi được tài liệu hoá | Schema event, OpenAPI, AsyncAPI, chuẩn ngành | Quản lý version schema |
| **Separate Ways** | Không tích hợp | Tích hợp đắt hơn lợi ích | Có thể trùng lặp |
| **Big Ball of Mud** | Vùng model lẫn lộn | Để **đánh dấu** và cách ly hệ cũ | Không phải mục tiêu |

```mermaid
flowchart LR
    Pay["Cổng thanh toán bên thứ ba"] -- "U → D, ACL" --> Ordering
    Catalog -- "Open Host Service + Published Language" --> Ordering
    Ordering -- "Customer/Supplier" --> Shipping
    Legacy["Kho cũ: Big Ball of Mud"] -- "ACL" --> Inventory
    Ordering -- "event" --> Inventory
```

Context map mô tả **thực tế đang có**, kể cả quan hệ xấu. Nó cũng là bản đồ tổ chức: định luật Conway nói thiết kế hệ thống phản ánh cách các nhóm giao tiếp.

## 5. Anticorruption Layer bằng code

```ts
// Dữ liệu từ hệ cũ: tên và mã riêng của họ
interface LegacyStockRow { MA_HH: string; SL_TON: string; TRANG_THAI: 'A' | 'X' }

// Model của context Inventory
interface StockItem { productId: string; onHand: number; sellable: boolean }

// ACL: chỗ duy nhất biết MA_HH, 'A', 'X'
function toStockItem(row: LegacyStockRow): StockItem {
  const onHand = Number(row.SL_TON);
  if (!Number.isInteger(onHand)) throw new Error(`SL_TON không hợp lệ: ${row.SL_TON}`);
  return { productId: row.MA_HH.trim(), onHand, sellable: row.TRANG_THAI === 'A' && onHand > 0 };
}

console.log(toStockItem({ MA_HH: 'S001 ', SL_TON: '7', TRANG_THAI: 'A' }));
// { productId: 'S001', onHand: 7, sellable: true }
```

Giữa các context trong cùng một codebase, giao tiếp qua **public API của module** hoặc event, không import entity của nhau, không join bảng của nhau.

```ts
// inventory/index.ts: mặt tiền công khai
export interface InventoryApi {
  reserve(orderId: string, lines: { productId: string; quantity: number }[]): Promise<{ ok: boolean }>;
}
```

## 6. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Một model dùng chung toàn công ty ("canonical model") cho mọi thứ | Model theo context, dịch ở ranh giới |
| Mỗi bảng hay mỗi entity là một service (`UserService`, `OrderItemService`) | Cắt theo năng lực nghiệp vụ |
| Thư mục `shared/` chứa entity dùng chung | Chỉ chia sẻ ID, kiểu rất ổn định (Money) nếu thật cần |
| Glossary viết một lần trên wiki rồi bỏ | Glossary trong repo, sửa cùng code |
| Coi context map là sơ đồ deploy | Context map nói về model và quan hệ team |

## 7. Câu hỏi phỏng vấn

> [!question]- Subdomain khác bounded context thế nào?
> Subdomain là một phần của **bài toán** nghiệp vụ, tồn tại dù có phần mềm hay không. Bounded context là ranh giới của một **model** trong lời giải. Lý tưởng là 1-1 nhưng hệ cũ thường có một context trùm nhiều subdomain.

> [!question]- Làm sao biết ranh giới context đang sai?
> Một thay đổi nghiệp vụ thường phải sửa nhiều context cùng lúc, hai context gọi qua lại liên tục, phải dùng distributed transaction, hoặc một từ vẫn mang hai nghĩa trong cùng context.

> [!question]- Anticorruption Layer để làm gì?
> Ngăn model của hệ ngoài lan vào model của mình. Mọi phép dịch nằm một chỗ, hệ ngoài đổi chỉ sửa chỗ đó.

> [!question]- Shared Kernel và thư viện utils chung khác gì?
> Shared Kernel là một phần **model nghiệp vụ** được hai team cùng sở hữu, đổi phải thống nhất. Thư viện kỹ thuật (logger, retry) không mang nghĩa nghiệp vụ.

## Tham khảo

- [DDD Reference: Strategic design](https://www.domainlanguage.com/ddd/reference/)
- [DDD Crew: Context Mapping](https://github.com/ddd-crew/context-mapping)
- [DDD Crew: Bounded Context Canvas](https://github.com/ddd-crew/bounded-context-canvas)
- [Martin Fowler: Bounded Context](https://martinfowler.com/bliki/BoundedContext.html)
- [Martin Fowler: Ubiquitous Language](https://martinfowler.com/bliki/UbiquitousLanguage.html)

---

Bài trước: [Tổng quan DDD](01-ddd.md) · Bài sau: [Event Storming](03-event-storming.md)
