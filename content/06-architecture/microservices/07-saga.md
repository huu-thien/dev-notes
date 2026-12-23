---
title: "Saga: giao dịch nghiệp vụ qua nhiều service"
status: done
---

# Saga: giao dịch nghiệp vụ qua nhiều service

> [!summary] Tóm tắt 30 giây
> - Saga là chuỗi **transaction cục bộ**. Bước sau lỗi thì chạy **compensation** cho các bước đã xong.
> - Hai cách điều phối: **choreography** (qua event) và **orchestration** (một bộ điều phối ra lệnh).
> - Saga **không có isolation**: người khác thấy trạng thái giữa chừng, phải xử lý bằng trạng thái nghiệp vụ.
> - Mọi bước và compensation phải **idempotent**, trạng thái saga phải **bền vững**.

## Mục lục

- [1. Cấu trúc một saga](#1-cấu-trúc-một-saga)
- [2. Choreography và orchestration](#2-choreography-và-orchestration)
- [3. Orchestrator bằng TypeScript](#3-orchestrator-bằng-typescript)
- [4. Để chạy được thật](#4-để-chạy-được-thật)
- [5. Thiếu isolation](#5-thiếu-isolation)
- [6. Workflow engine](#6-workflow-engine)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Cấu trúc một saga

| Loại bước | Ý nghĩa | Ví dụ |
|---|---|---|
| **Compensatable** | Có thể hoàn tác về nghiệp vụ | Giữ hàng ↔ nhả hàng |
| **Pivot** | Điểm không quay lại | Trừ tiền (capture) |
| **Retryable** | Sau pivot, phải thử tới khi xong | Tạo vận đơn, gửi email |

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> StockReserved: reserve ok
    StockReserved --> Paid: charge ok
    Paid --> Confirmed: tạo vận đơn (retry tới khi được)
    Pending --> Cancelled: hết hàng
    StockReserved --> Compensating: charge fail
    Compensating --> Cancelled: release stock
```

Compensation không phải rollback: nó là một hành động **mới** (hoàn tiền, gửi thư đính chính), lịch sử cũ vẫn còn.

## 2. Choreography và orchestration

```mermaid
sequenceDiagram
    participant O as Order
    participant I as Inventory
    participant P as Payment
    Note over O,P: Choreography
    O-)I: OrderPlaced
    I-)P: StockReserved
    P-)O: PaymentFailed
    P-)I: PaymentFailed
    I-)O: StockReleased
```

```mermaid
sequenceDiagram
    participant S as Orchestrator
    participant I as Inventory
    participant P as Payment
    Note over S,P: Orchestration
    S->>I: ReserveStock
    I-->>S: ok
    S->>P: Charge
    P-->>S: failed
    S->>I: ReleaseStock
```

| | Choreography | Orchestration |
|---|---|---|
| Coupling | Lỏng, không có trung tâm | Orchestrator biết các bên |
| Nhìn thấy luồng | Rải ở nhiều nơi | Một chỗ |
| Hợp với | 2-3 bước, ít nhánh | Nhiều bước, nhiều nhánh, timeout |
| Rủi ro | Phụ thuộc vòng, khó debug | Orchestrator ôm hết logic |

## 3. Orchestrator bằng TypeScript

Bản rút gọn để thấy cơ chế (chạy được bằng Node, chưa lưu bền).

```ts
type Step = {
  name: string;
  run: () => Promise<void>;
  compensate?: () => Promise<void>;
};

export async function runSaga(steps: Step[], log: string[] = []) {
  const done: Step[] = [];
  for (const step of steps) {
    try {
      await step.run();
      done.push(step);
      log.push(`ok ${step.name}`);
    } catch (e) {
      log.push(`fail ${step.name}: ${(e as Error).message}`);
      for (const s of done.reverse()) {
        if (!s.compensate) continue;
        await s.compensate();           // production: retry tới khi thành công
        log.push(`undo ${s.name}`);
      }
      return { status: 'cancelled' as const, log };
    }
  }
  return { status: 'confirmed' as const, log };
}

const ok = async () => {};
const result = await runSaga([
  { name: 'createOrder', run: ok, compensate: ok },
  { name: 'reserveStock', run: ok, compensate: ok },
  { name: 'charge', run: async () => { throw new Error('card declined'); } },
]);
console.log(result.status); // cancelled
console.log(result.log);
// [ 'ok createOrder', 'ok reserveStock', 'fail charge: card declined',
//   'undo reserveStock', 'undo createOrder' ]
```

## 4. Để chạy được thật

1. **Lưu trạng thái** saga (bảng `saga(id, state, step, version, deadline)`) sau mỗi bước, để restart thì chạy tiếp.
2. Gửi lệnh qua **outbox**, nhận phản hồi qua **inbox** ([bài 08](./08-outbox-inbox-idempotency.md)).
3. **Timeout** cho mỗi bước: không có phản hồi **không** có nghĩa là thất bại. Phải hỏi lại trạng thái hoặc gửi lại lệnh idempotent trước khi quyết định bù.
4. Compensation lỗi: retry với backoff, quá ngưỡng thì đưa vào hàng chờ người xử lý và **cảnh báo**.
5. Phản hồi đến muộn sau khi đã huỷ: phải xử lý (ví dụ hoàn tiền).
6. Cập nhật trạng thái saga có kiểm `version` để hai phản hồi song song không ghi đè nhau.

```sql
UPDATE saga SET state = 'PAID', version = version + 1
WHERE id = $1 AND state = 'STOCK_RESERVED' AND version = $2;
-- 0 dòng nghĩa là phản hồi trùng hoặc đến sai lúc
```

## 5. Thiếu isolation

| Anomaly | Ví dụ | Biện pháp |
|---|---|---|
| Dirty read | Báo cáo đếm đơn chưa thanh toán là doanh thu | Trạng thái `PENDING` (semantic lock), bên đọc lọc ra |
| Lost update | Người dùng sửa đơn trong khi saga đang chạy | Chặn thao tác khi `PENDING`, hoặc version |
| Nonrepeatable read | Giá đổi giữa hai bước | Chụp giá vào đơn từ đầu |

Thứ tự bước cũng là công cụ: làm bước dễ thất bại và dễ bù **trước**, bước khó bù (gửi hàng, gửi email) **sau cùng**.

## 6. Workflow engine

| Công cụ | Kiểu | Ghi chú |
|---|---|---|
| Temporal | Workflow viết bằng code (có TypeScript SDK), durable execution | Workflow code phải deterministic |
| AWS Step Functions | Máy trạng thái khai báo | Gắn với AWS |
| AWS Lambda durable functions | Code tuần tự có checkpoint/replay | Một execution tối đa 1 năm |
| Camunda | BPMN | Hợp khi nghiệp vụ cần nhìn sơ đồ |

Engine lo trạng thái, retry, timer. Nó **không** tự sinh compensation đúng nghiệp vụ và không làm cho API bạn gọi trở nên idempotent.

Trong NestJS, `@nestjs/cqrs` có khái niệm Saga (stream event → command) chạy **trong bộ nhớ** của một process: không bền vững, không thay được saga phân tán.

## 7. Lỗi thường gặp

```text
❌ try/catch gọi nối tiếp trong một request handler, process chết giữa chừng là mất dấu
✅ Trạng thái saga lưu bền + outbox

❌ Coi timeout là thất bại rồi hoàn tiền ngay
✅ Truy vấn trạng thái, gửi lại lệnh idempotent

❌ Compensation giả định bước thuận đã chạy xong
✅ Compensation chịu được cả trường hợp bước thuận chưa chạy hoặc đến sau

❌ Dùng saga cho hai bảng trong cùng một database
✅ Một transaction
```

## 8. Câu hỏi phỏng vấn

> [!question]- Saga đảm bảo ACID không?
> Có atomicity về nghiệp vụ (hoàn tất hoặc bù), consistency cuối cùng, durability ở từng bước. **Không** có isolation.

> [!question]- Compensation thất bại thì sao?
> Retry vô hạn có backoff (nên được thiết kế không thể từ chối về nghiệp vụ), sau ngưỡng thì cảnh báo cho người xử lý, giữ trạng thái `COMPENSATION_FAILED` để không mất dấu.

> [!question]- Choreography hay orchestration?
> Ít bước, ít nhánh thì choreography. Khi phải hỏi "đơn này đang kẹt ở đâu" hoặc có timeout và nhiều nhánh thì orchestration.

## Tham khảo

- [Saga pattern](https://microservices.io/patterns/data/saga.html)
- [Garcia-Molina, Salem: Sagas (1987)](https://www.cs.cornell.edu/andru/cs711/2002fa/reading/sagas.pdf)
- [Temporal documentation](https://docs.temporal.io/)
- [AWS Lambda durable functions](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html)

Bài trước: [Quản lý dữ liệu](./06-data-management.md) · Bài sau: [Outbox, inbox, idempotency](./08-outbox-inbox-idempotency.md)
