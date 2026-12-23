---
title: "Tách service: ranh giới theo nghiệp vụ"
status: done
---

# Tách service: ranh giới theo nghiệp vụ

> [!summary] Tóm tắt 30 giây
> - Cắt theo **năng lực nghiệp vụ** và **bounded context**, không theo tầng (controller/DB) hay theo bảng.
> - Ranh giới tốt: cohesion cao bên trong, coupling thấp ra ngoài, một thay đổi nghiệp vụ thường chỉ đụng một service.
> - Kiểm tra bằng dữ liệu thật: lịch sử commit, luồng nghiệp vụ, transaction nào phải nguyên tử.

## Mục lục

- [1. Cắt theo cái gì](#1-cắt-theo-cái-gì)
- [2. Tìm ranh giới](#2-tìm-ranh-giới)
- [3. Kích thước](#3-kích-thước)
- [4. Ví dụ: hệ thống đặt hàng](#4-ví-dụ-hệ-thống-đặt-hàng)
- [5. Đo coupling từ lịch sử thay đổi](#5-đo-coupling-từ-lịch-sử-thay-đổi)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Cắt theo cái gì

| Cách cắt | Ví dụ | Kết quả |
|---|---|---|
| Theo tầng kỹ thuật | `ui-service`, `logic-service`, `data-service` | ❌ Mọi tính năng đụng cả ba |
| Theo bảng/entity | `user-service`, `order-item-service` | ❌ Service vụn, gọi qua lại, thành CRUD qua mạng |
| Theo năng lực nghiệp vụ | Đặt hàng, Thanh toán, Kho, Giao vận | ✅ Ổn định vì nghiệp vụ đổi chậm hơn kỹ thuật |
| Theo subdomain (DDD) | core, supporting, generic | ✅ Biết chỗ nào đáng đầu tư, chỗ nào mua sẵn |

Trong [DDD](../ddd/01-ddd.md), cùng một từ mang nghĩa khác ở mỗi context: "Product" của Catalog (mô tả, ảnh) khác "Product" của Kho (vị trí, số lượng). Đó là dấu hiệu nên có hai model, **không** phải một bảng `products` dùng chung.

## 2. Tìm ranh giới

```mermaid
flowchart LR
    A["Event storming: liệt kê sự kiện nghiệp vụ"] --> B["Nhóm theo aggregate và chủ thể ra quyết định"]
    B --> C["Vẽ context map: ai phụ thuộc ai"]
    C --> D["Kiểm tra: transaction nào bắt buộc nguyên tử"]
    D --> E["Gộp nếu hai bên luôn đổi cùng nhau"]
```

Câu hỏi kiểm tra một ranh giới:

1. Service này trả lời được yêu cầu chính của nó khi service khác **đang chết** không?
2. Invariant quan trọng (không bán quá tồn kho) nằm trọn trong một service chưa?
3. Một đội có thể sở hữu nó không?
4. Để hiển thị một màn hình phải gọi bao nhiêu service?
5. Thay đổi gần đây có hay phải sửa hai phía cùng lúc không?

Quy tắc chắc nhất: **thứ phải nhất quán tức thời thì ở chung một service**.

## 3. Kích thước

Không có số dòng "đúng". Dấu hiệu quá to: nhiều đội cùng sửa, lý do thay đổi không liên quan nhau. Dấu hiệu quá nhỏ: không làm được gì nếu không gọi service khác, luôn deploy cặp, saga chỉ để thay một transaction.

Gộp lại là một quyết định hợp lệ, không phải thất bại.

## 4. Ví dụ: hệ thống đặt hàng

```mermaid
flowchart LR
    CAT["Catalog"] -- "ProductPublished" --> ORD["Ordering"]
    ORD -- "OrderPlaced" --> INV["Inventory"]
    ORD -- "OrderPlaced" --> PAY["Payment"]
    INV -- "StockReserved" --> ORD
    PAY -- "PaymentCaptured" --> ORD
    ORD -- "OrderConfirmed" --> SHIP["Shipping"]
    ORD -- "OrderConfirmed" --> NOTI["Notification"]
```

| Service | Sở hữu | Không sở hữu |
|---|---|---|
| Ordering | Đơn hàng, trạng thái, **bản chụp** tên và giá tại lúc đặt | Danh mục sản phẩm |
| Inventory | Tồn kho, giữ chỗ | Đơn hàng |
| Payment | Giao dịch, tích hợp cổng thanh toán | Giá sản phẩm |
| Catalog | Mô tả, giá hiện hành | Tồn kho thực |

Đơn hàng **chép** giá vào dòng đơn. Đó không phải trùng lặp xấu: nghiệp vụ yêu cầu giá tại thời điểm mua.

Phụ thuộc vào hệ thống ngoài hoặc legacy thì đặt **Anti-Corruption Layer** để model của họ không lan vào model của mình.

## 5. Đo coupling từ lịch sử thay đổi

Hai module hay được sửa cùng nhau là ứng viên để gộp, hoặc ranh giới đang sai.

```ts
export function coChange(commits: string[][]): [string, number][] {
  const count = new Map<string, number>();
  for (const files of commits) {
    const mods = [...new Set(files.map((f) => f.split('/')[0]))].sort();
    for (let i = 0; i < mods.length; i++)
      for (let j = i + 1; j < mods.length; j++) {
        const key = `${mods[i]}+${mods[j]}`;
        count.set(key, (count.get(key) ?? 0) + 1);
      }
  }
  return [...count].sort((a, b) => b[1] - a[1]);
}

console.log(coChange([
  ['order/a.ts', 'pricing/b.ts'],
  ['order/c.ts', 'pricing/b.ts', 'auth/d.ts'],
  ['catalog/e.ts'],
]));
// [ [ 'order+pricing', 2 ], [ 'auth+order', 1 ], [ 'auth+pricing', 1 ] ]
```

Dữ liệu đầu vào lấy từ `git log --name-only`. Đây chỉ là gợi ý: commit dọn dẹp hàng loạt làm nhiễu số liệu.

## 6. Lỗi thường gặp

```text
❌ "Entity service": UserService, ProductService chỉ có CRUD, logic nằm ở nơi gọi
✅ Service sở hữu hành vi: đặt hàng, hoàn tiền

❌ Thư viện domain dùng chung giữa các service
✅ Chỉ chia sẻ thứ kỹ thuật (logging, auth client) và contract (schema)

❌ Tách vì ngôn ngữ/framework mới
✅ Tách vì nghiệp vụ, scale, cô lập, tổ chức

❌ Tách code trước, database để sau và để mãi
✅ Kế hoạch tách dữ liệu là một phần của việc tách service
```

## 7. Câu hỏi phỏng vấn

> [!question]- Bạn xác định ranh giới service thế nào?
> Bắt đầu từ nghiệp vụ: event storming, bounded context, invariant phải nguyên tử, cấu trúc đội. Kiểm tra bằng luồng thật xem một thay đổi hoặc một request đụng bao nhiêu service.

> [!question]- Service A cần dữ liệu của B trong mọi request, làm gì?
> Ba lựa chọn: gọi API (đơn giản, coupling lúc chạy), giữ bản sao cập nhật qua event (độc lập hơn, dữ liệu trễ), hoặc nhận ra ranh giới sai và gộp.

> [!question]- Shared library có phải coupling không?
> Có nếu chứa model hay logic nghiệp vụ: đổi một chỗ buộc nhiều service nâng cấp. Thư viện kỹ thuật ổn định, versioned thì chấp nhận được.

## Tham khảo

- [Decompose by business capability](https://microservices.io/patterns/decomposition/decompose-by-business-capability.html)
- [Decompose by subdomain](https://microservices.io/patterns/decomposition/decompose-by-subdomain.html)
- [Martin Fowler: BoundedContext](https://martinfowler.com/bliki/BoundedContext.html)

Bài trước: [Tổng quan](./01-overview.md) · Bài sau: [Giao tiếp](./03-communication.md)
