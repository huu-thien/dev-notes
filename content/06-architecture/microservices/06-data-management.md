---
title: "Database per service và nhất quán dữ liệu"
status: done
---

# Database per service và nhất quán dữ liệu

> [!summary] Tóm tắt 30 giây
> - Mỗi service **sở hữu** dữ liệu của mình, nơi khác chỉ truy cập qua API hoặc event.
> - Hệ quả: mất join và transaction xuyên service. Thay bằng **API composition**, **bản sao cục bộ/CQRS**, **saga**.
> - Chấp nhận **eventual consistency** là quyết định nghiệp vụ, phải thể hiện cả ở UI.

## Mục lục

- [1. Vì sao không dùng chung database](#1-vì-sao-không-dùng-chung-database)
- [2. Mức độ tách](#2-mức-độ-tách)
- [3. Truy vấn dữ liệu của nhiều service](#3-truy-vấn-dữ-liệu-của-nhiều-service)
- [4. Giao dịch phân tán](#4-giao-dịch-phân-tán)
- [5. CAP và nhất quán](#5-cap-và-nhất-quán)
- [6. Báo cáo và phân tích](#6-báo-cáo-và-phân-tích)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vì sao không dùng chung database

Dùng chung database nghĩa là schema thành API công khai mà không ai quản lý: đổi cột phải hỏi mọi đội, một query nặng làm chậm tất cả, không chọn được loại database phù hợp, và không biết ai được phép sửa bảng nào.

```mermaid
flowchart LR
    subgraph Bad["Shared database"]
        A1["order"] --> S[("db chung")]
        B1["payment"] --> S
    end
    subgraph Good["Database per service"]
        A2["order"] --> D1[("order db")]
        B2["payment"] --> D2[("payment db")]
        A2 <-. "API / event" .-> B2
    end
```

## 2. Mức độ tách

"Database per service" là về **quyền sở hữu**, không bắt buộc mỗi service một máy chủ.

| Mức | Cách làm | Cô lập tài nguyên | Chi phí |
|---|---|---|---|
| Schema riêng, user riêng | Một PostgreSQL, `GRANT` theo schema | Thấp | Thấp |
| Database riêng, cùng server | | Trung bình | Thấp |
| Server riêng | | Cao | Cao |

Bắt buộc bằng quyền, không chỉ bằng quy ước:

```sql
CREATE SCHEMA payment AUTHORIZATION payment_app;
REVOKE ALL ON SCHEMA payment FROM PUBLIC;
-- order_app không được GRANT USAGE trên schema payment
```

## 3. Truy vấn dữ liệu của nhiều service

**API composition**: gọi từng service rồi ghép trong bộ nhớ. Đơn giản, dữ liệu mới. Kém khi cần lọc, sắp xếp, phân trang theo cột của service khác.

**Bản sao cục bộ (materialized view)**: nghe event, giữ đúng phần cần.

```mermaid
flowchart LR
    C["customer-service"] -- "CustomerRenamed" --> K["event stream"]
    O["order-service"] -- "OrderPlaced" --> K
    K --> P["projector"]
    P --> V[("order_search: order + tên khách")]
    Q["GET /orders/search"] --> V
```

```ts
type Ev =
  | { type: 'CustomerRenamed'; id: string; name: string; version: number }
  | { type: 'OrderPlaced'; orderId: string; customerId: string };

const customers = new Map<string, { name: string; version: number }>();
const orders: { orderId: string; customerId: string }[] = [];

export function project(e: Ev) {
  if (e.type === 'OrderPlaced') orders.push(e);
  else if (e.version > (customers.get(e.id)?.version ?? 0))
    customers.set(e.id, { name: e.name, version: e.version }); // bỏ event đến muộn
}

export const search = () =>
  orders.map((o) => ({ orderId: o.orderId, customer: customers.get(o.customerId)?.name ?? null }));

project({ type: 'OrderPlaced', orderId: 'o1', customerId: 'c1' });
console.log(search()); // [ { orderId: 'o1', customer: null } ]
project({ type: 'CustomerRenamed', id: 'c1', name: 'An B', version: 2 });
project({ type: 'CustomerRenamed', id: 'c1', name: 'An A', version: 1 });
console.log(search()); // [ { orderId: 'o1', customer: 'An B' } ]
```

Projection phải chịu được: event trùng, đến sai thứ tự, và **dựng lại từ đầu** (cần event còn lưu hoặc API snapshot).

## 4. Giao dịch phân tán

| | 2PC (XA) | [Saga](./07-saga.md) |
|---|---|---|
| Nhất quán | Nguyên tử | Eventual |
| Khoá | Giữ tới khi commit, coordinator chết thì treo | Không giữ khoá toàn cục |
| Hỗ trợ | Cần mọi bên hỗ trợ XA, nhiều broker/NoSQL/API ngoài không có | Chỉ cần transaction cục bộ |
| Cô lập | Có | Không, phải tự xử lý |

Lựa chọn đầu tiên vẫn là: **đừng để một nghiệp vụ nguyên tử bị cắt đôi**.

## 5. CAP và nhất quán

CAP: khi mạng bị phân mảnh (P), một hệ phân tán phải chọn giữa trả lời chắc chắn đúng (C, theo nghĩa linearizability) và luôn trả lời (A). PACELC bổ sung: kể cả khi không phân mảnh, vẫn đánh đổi độ trễ và nhất quán.

Với người dùng, điều cụ thể hơn là:

- **Read your own writes**: vừa tạo đơn, mở danh sách phải thấy. Cách làm: đọc từ service sở hữu, trả dữ liệu ngay trong response ghi, hoặc đợi projection đạt version đó.
- **Trạng thái trung gian**: hiển thị "Đang xử lý" thay vì giả vờ xong.
- **Đối soát (reconciliation)**: job định kỳ so sánh hai bên và báo lệch. Đây là lưới an toàn cuối cho mọi hệ eventual.

## 6. Báo cáo và phân tích

Không join trực tiếp các database production. Đẩy dữ liệu sang kho phân tích bằng event hoặc CDC ([Debezium](../kafka-study-pack/04-ecosystem/05-debezium-cdc.md)).

> [!warning]
> CDC đọc thẳng bảng biến schema nội bộ thành contract. Với tích hợp giữa các service, hãy phát event qua [outbox](./08-outbox-inbox-idempotency.md). CDC trên bảng thô chỉ nên phục vụ phân tích do chính đội đó quản.

Chọn loại database theo nhu cầu từng service, xem phần [SQL](../../05-database/sql/17-transactions-isolation.md) và các bài trong `05-database`.

## 7. Lỗi thường gặp

```text
❌ "Tạm thời" đọc thẳng bảng của service khác
✅ API hoặc event, khoá bằng quyền database

❌ Sao chép cả bảng khách hàng sang mọi service
✅ Chỉ chép field cần, biết rõ ai là nguồn sự thật, lưu ý dữ liệu cá nhân và yêu cầu xoá

❌ Distributed lock để giả lập transaction toàn cục
✅ Saga, hoặc gộp ranh giới

❌ Không có cách dựng lại projection
✅ Có replay hoặc snapshot, và đã tập thử
```

## 8. Câu hỏi phỏng vấn

> [!question]- Làm sao join dữ liệu giữa hai service?
> API composition cho trường hợp đơn giản, read model cập nhật qua event khi cần lọc/sắp xếp, kho phân tích cho báo cáo.

> [!question]- Eventual consistency ảnh hưởng UI thế nào?
> Hiển thị trạng thái đang xử lý, trả kết quả ghi ngay trong response, thông báo khi hoàn tất, không để người dùng bấm lại tạo trùng (idempotency key).

> [!question]- Khi nào shared database chấp nhận được?
> Giai đoạn chuyển đổi có kế hoạch kết thúc, hoặc một đội sở hữu cả hai "service" (khi đó nên hỏi có cần tách không).

## Tham khảo

- [Database per service](https://microservices.io/patterns/data/database-per-service.html)
- [API composition](https://microservices.io/patterns/data/api-composition.html)
- [Martin Kleppmann: Please stop calling databases CP or AP](https://martin.kleppmann.com/2015/05/11/please-stop-calling-databases-cp-or-ap.html)

Bài trước: [Discovery và mesh](./05-service-discovery-mesh.md) · Bài sau: [Saga](./07-saga.md)
