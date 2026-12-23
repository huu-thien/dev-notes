---
title: "Outbox, inbox và idempotency"
status: done
---

# Outbox, inbox và idempotency

> [!summary] Tóm tắt 30 giây
> - **Dual write**: ghi database rồi publish broker bằng hai lời gọi rời sẽ có lúc lệch.
> - **Outbox**: ghi dữ liệu và message vào **cùng một transaction**, một relay đẩy đi sau. Kết quả là giao **ít nhất một lần**.
> - **Inbox**: consumer ghi ID message đã xử lý trong cùng transaction với tác động, nên trùng cũng không sao.
> - "Exactly once" thực tế = at-least-once + xử lý idempotent.

## Mục lục

- [1. Vấn đề dual write](#1-vấn-đề-dual-write)
- [2. Outbox](#2-outbox)
- [3. Relay: polling hay CDC](#3-relay-polling-hay-cdc)
- [4. Inbox](#4-inbox)
- [5. Idempotency](#5-idempotency)
- [6. Mô phỏng chạy được](#6-mô-phỏng-chạy-được)
- [7. Exactly-once của Kafka](#7-exactly-once-của-kafka)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Vấn đề dual write

| Thứ tự | Lỗi ở giữa | Hậu quả |
|---|---|---|
| Commit DB rồi publish | Process chết trước publish | Đơn tồn tại, không ai biết |
| Publish rồi commit | Commit lỗi | Event về đơn không tồn tại |
| Publish trong transaction | Rollback sau khi đã publish | Như trên, lại giữ khoá lâu |

Không sắp xếp nào đúng vì DB và broker không chung transaction.

## 2. Outbox

```mermaid
sequenceDiagram
    participant S as Order service
    participant DB as Database
    participant R as Relay
    participant B as Broker
    S->>DB: BEGIN, INSERT orders, INSERT outbox, COMMIT
    R->>DB: đọc outbox chưa gửi
    R->>B: publish
    B-->>R: ack
    R->>DB: đánh dấu đã gửi
    Note over R,B: chết trước khi đánh dấu thì gửi lại (trùng)
```

```sql
CREATE TABLE outbox (
  id            uuid PRIMARY KEY,
  aggregate_type text NOT NULL,
  aggregate_id  text NOT NULL,   -- làm partition key
  type          text NOT NULL,
  payload       jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  published_at  timestamptz
);
CREATE INDEX outbox_pending ON outbox (created_at) WHERE published_at IS NULL;
```

Ví dụ NestJS với BullMQ đã có ở [Queue: Outbox pattern](../../04-backend/general/05-queue-async.md#6-outbox-pattern). Bài này bổ sung phần relay và consumer.

## 3. Relay: polling hay CDC

**Polling** với nhiều worker dùng `SKIP LOCKED` (PostgreSQL):

```sql
BEGIN;
SELECT id, aggregate_id, type, payload
FROM outbox
WHERE published_at IS NULL
ORDER BY created_at
LIMIT 100
FOR UPDATE SKIP LOCKED;
-- publish, chờ ack, rồi:
UPDATE outbox SET published_at = now() WHERE id = ANY($1);
COMMIT;
```

> [!warning]
> Nhiều relay chạy song song có thể **đảo thứ tự** event của cùng một aggregate. Cần thứ tự thì chạy một relay (leader), hoặc chia worker theo hash của `aggregate_id`. `created_at` cũng không phản ánh đúng thứ tự commit.

**CDC**: [Debezium](../kafka-study-pack/04-ecosystem/05-debezium-cdc.md) đọc WAL/binlog và có SMT `Outbox Event Router` chuyển dòng outbox thành event.

| | Polling | CDC |
|---|---|---|
| Độ trễ | Theo chu kỳ | Thấp |
| Tải lên DB | Query định kỳ | Đọc log |
| Vận hành | Đơn giản, nằm trong app | Cần Kafka Connect hoặc Debezium Server |
| Thứ tự | Phải tự lo | Theo thứ tự commit trong log |
| Cạm bẫy | Index, dọn bảng | Replication slot bị bỏ quên làm WAL đầy đĩa |

Luôn dọn outbox (xoá hoặc partition theo ngày) và cảnh báo theo **tuổi của message chưa gửi**.

## 4. Inbox

```sql
CREATE TABLE inbox (
  consumer    text NOT NULL,
  message_id  uuid NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer, message_id)
);

BEGIN;
INSERT INTO inbox (consumer, message_id) VALUES ('payment', $1)
ON CONFLICT DO NOTHING;            -- 0 dòng: đã xử lý, COMMIT và ACK
-- 1 dòng: thực hiện thay đổi nghiệp vụ trong CÙNG transaction
COMMIT;
-- chỉ ACK / commit offset sau khi COMMIT
```

Giữ dòng inbox ít nhất lâu hơn khoảng thời gian message có thể được giao lại (retention của broker, thời gian replay).

## 5. Idempotency

| Kỹ thuật | Ví dụ |
|---|---|
| Thao tác tự nhiên idempotent | `SET status = 'PAID'` thay cho `balance = balance - 10` |
| Khoá nghiệp vụ duy nhất | `UNIQUE (order_id)` trên bảng payment |
| Inbox theo message ID | Mục 4 |
| Version / điều kiện trạng thái | `UPDATE ... WHERE version = $1` |
| Idempotency key của API ngoài | Gửi key ổn định cho cổng thanh toán |

Tác động **ra ngoài database** (gọi API, gửi email) không rollback được: ghi ý định trước, gọi với idempotency key, ghi kết quả. Với API không hỗ trợ key, phải truy vấn trạng thái trước khi gọi lại. Cách làm `Idempotency-Key` cho HTTP: [Errors và idempotency](../../04-backend/api-design/04-errors-idempotency.md).

## 6. Mô phỏng chạy được

```ts
type Msg = { id: string; amount: number };
const outbox: { msg: Msg; sent: boolean }[] = [];
const processed = new Set<string>();
let charged = 0;

const placeOrder = (id: string, amount: number) =>
  outbox.push({ msg: { id, amount }, sent: false }); // cùng transaction với đơn hàng

const consume = (m: Msg) => {
  if (processed.has(m.id)) return;   // inbox
  processed.add(m.id);
  charged += m.amount;
};

function relay(crashBeforeMark: boolean) {
  for (const row of outbox.filter((r) => !r.sent)) {
    consume(row.msg);
    if (crashBeforeMark) return;     // đã gửi nhưng chưa đánh dấu
    row.sent = true;
  }
}

placeOrder('m1', 100);
relay(true);   // chết giữa chừng
relay(false);  // gửi lại
console.log(charged, outbox.every((r) => r.sent)); // 100 true
```

## 7. Exactly-once của Kafka

Idempotent producer và transaction cho exactly-once trong phạm vi **đọc Kafka → ghi Kafka**. Khi tác động là database hay API ngoài, vẫn cần inbox/idempotency. Chi tiết: [Exactly-once, idempotence, transactions](../kafka-study-pack/02-core-internals/06-exactly-once-idempotence-transactions.md).

## 8. Lỗi thường gặp

```text
❌ Outbox ghi ngoài transaction nghiệp vụ
✅ Cùng EntityManager / cùng transaction

❌ Sinh message ID mới mỗi lần relay gửi lại
✅ ID sinh một lần khi ghi outbox

❌ Kiểm tra "đã xử lý chưa" rồi mới insert, tách hai bước
✅ INSERT ... ON CONFLICT trong transaction

❌ Chống trùng bằng Set trong bộ nhớ
✅ Lưu bền, chia sẻ giữa instance
```

## 9. Câu hỏi phỏng vấn

> [!question]- Outbox có đảm bảo exactly-once không?
> Không. Đảm bảo message không mất (miễn DB còn) và được gửi ít nhất một lần. Trùng do consumer xử lý.

> [!question]- Vì sao không dùng 2PC giữa DB và Kafka?
> Kafka transaction không tham gia XA với database. Outbox chỉ cần transaction cục bộ và giữ service chạy được khi broker chết.

> [!question]- Broker chết một giờ thì outbox ra sao?
> Request vẫn thành công, bảng outbox dày lên, khi broker sống lại relay đẩy dần. Cần theo dõi dung lượng và tốc độ xả.

## Tham khảo

- [Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
- [Idempotent consumer](https://microservices.io/patterns/communication-style/idempotent-consumer.html)
- [Debezium Outbox Event Router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html)
- [PostgreSQL SELECT: SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html)

Bài trước: [Saga](./07-saga.md) · Bài sau: [CQRS và event sourcing](./09-cqrs-event-sourcing.md)
