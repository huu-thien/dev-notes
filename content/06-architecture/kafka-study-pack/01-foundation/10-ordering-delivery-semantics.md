---
title: "Thứ tự và delivery semantics"
status: done
---

# Thứ tự và delivery semantics

> [!summary] Tóm tắt 30 giây
> - Kafka chỉ đảm bảo thứ tự **trong một partition**.
> - **At-most-once**: có thể mất. **At-least-once**: có thể trùng. **Exactly-once**: hiệu lực đúng một lần, trong phạm vi Kafka.
> - Không chắc một việc đã thành công chưa thì chỉ có hai lựa chọn: làm lại (rủi ro trùng) hoặc bỏ qua (rủi ro mất).
> - Thực dụng nhất: **at-least-once + xử lý idempotent**.

## Mục lục

- [1. Kafka đảm bảo thứ tự ở đâu](#1-kafka-đảm-bảo-thứ-tự-ở-đâu)
- [2. Những thứ phá thứ tự](#2-những-thứ-phá-thứ-tự)
- [3. Ba delivery semantics](#3-ba-delivery-semantics)
- [4. Trùng, mất, xử lý lại](#4-trùng-mất-xử-lý-lại)
- [5. Exactly-once làm bằng gì](#5-exactly-once-làm-bằng-gì)
- [6. Xử lý idempotent](#6-xử-lý-idempotent)
- [7. Chọn mức nào](#7-chọn-mức-nào)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Tình huống thực tế](#9-tình-huống-thực-tế)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Kafka đảm bảo thứ tự ở đâu

Trong **một partition**: record được lưu theo thứ tự leader nhận, consumer đọc theo offset tăng dần. Giữa các partition: **không** có đảm bảo gì.

"Thứ tự theo đơn hàng" đạt được gián tiếp: mọi event của một đơn dùng cùng key nên vào cùng partition. Cần thứ tự **toàn topic** thì phải dùng 1 partition, và chấp nhận không scale.

## 2. Những thứ phá thứ tự

| Phía | Nguyên nhân | Cách giữ |
|---|---|---|
| Producer | Không key, hoặc key không nhất quán | Key theo thực thể |
| Producer | Retry khi tắt idempotence và `max.in.flight > 1` | Bật idempotence |
| Producer | Nhiều instance cùng phát event của một thực thể | Một chủ sở hữu, gắn `version` vào event |
| Cluster | Tăng số partition | Dự trù đủ từ đầu, hoặc chuyển sang topic mới |
| Consumer | Xử lý song song các record **cùng partition** | Tuần tự theo key |
| Consumer | Đẩy record lỗi sang retry topic | Dừng partition, hoặc kiểm tra `version` |
| Consumer | Consumer bị loại khỏi group vẫn đang ghi database trong khi chủ mới đã xử lý | Fencing bằng `version` trong `WHERE` |

Song song mà vẫn giữ thứ tự theo key, chạy được bằng `node`:

```ts
// run
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const batch = [
  { key: 'o1', step: 'created', ms: 30 },
  { key: 'o2', step: 'created', ms: 5 },
  { key: 'o1', step: 'paid', ms: 1 },
];
type Rec = (typeof batch)[number];

async function handle(r: Rec, done: string[]) {
  await sleep(r.ms);
  done.push(`${r.key}:${r.step}`);
}

async function unordered() {
  const done: string[] = [];
  await Promise.all(batch.map((r) => handle(r, done)));
  return done;
}

async function orderedPerKey() {
  const done: string[] = [];
  const chains = new Map<string, Promise<void>>();
  for (const r of batch) {
    chains.set(r.key, (chains.get(r.key) ?? Promise.resolve()).then(() => handle(r, done)));
  }
  await Promise.all(chains.values());
  return done;
}

console.log((await unordered()).join(' '));     // o1:paid o2:created o1:created
console.log((await orderedPerKey()).join(' ')); // o2:created o1:created o1:paid
```

Chỉ commit offset của lô **sau khi mọi chuỗi xong**.

## 3. Ba delivery semantics

| | At-most-once | At-least-once | Exactly-once |
|---|---|---|---|
| Producer | `acks=0`, không retry | `acks=all`, retry | Idempotence + transaction |
| Consumer | Commit trước khi xử lý | Commit sau khi xử lý | Offset commit **trong** transaction, `read_committed` |
| Mất | Có thể | Không (nếu cấu hình bền) | Không |
| Trùng | Không | Có thể | Không về hiệu lực |
| Chi phí | Thấp nhất | Vừa, cần idempotent | Cao nhất |

Mặc định của bộ cấu hình Java (`acks=all`, idempotence, auto commit với xử lý đồng bộ) cho ra at-least-once. Một thư viện hay cách viết code khác có thể cho kết quả khác.

## 4. Trùng, mất, xử lý lại

```mermaid
sequenceDiagram
    participant P as Producer (không idempotence)
    participant B as Broker
    P->>B: gửi m
    B->>B: ghi ở offset 10
    B--xP: ack bị mất
    P->>B: gửi lại m
    B->>B: ghi ở offset 11
    B->>P: ack
    Note over B: offset 10 và 11 là hai bản của cùng m
```

| Khái niệm | Xảy ra khi | Gốc |
|---|---|---|
| **Trùng** | Làm lại một việc đã thành công mà không biết | Ưu tiên không mất |
| **Mất** | Bỏ qua một việc đã thất bại, hoặc ack quá sớm | Ưu tiên nhanh, đơn giản |
| **Xử lý lại** | Restart, rebalance, hoặc chủ động replay | Log giữ dữ liệu sau khi đọc |

Xử lý lại là **tính năng** (sửa bug rồi chạy lại, dựng read model mới). Đã là tính năng thì logic phải chịu được việc chạy lần thứ N.

## 5. Exactly-once làm bằng gì

1. **Idempotent producer**: retry không sinh bản trùng.
2. **Transaction**: ghi nhiều partition và **offset đã đọc** một cách nguyên tử.
3. **`read_committed`**: bên đọc không thấy dữ liệu bị abort.

```mermaid
flowchart LR
    I["topic orders"] --> A["App: đọc, tính"]
    subgraph TX["một transaction"]
        O["topic invoices"]
        F["offset của orders"]
    end
    A --> O
    A --> F
    O --> C["Consumer read_committed"]
```

`transactional.id` cho phép producer mới **chặn** (fence) phiên cũ còn sống dở. Từ 4.0, giao thức được gia cố phía broker (KIP-890). Kafka Streams bật toàn bộ bằng `processing.guarantee=exactly_once_v2`.

```ts
// @confluentinc/kafka-javascript (chưa chạy)
const producer = kafka.producer({ kafkaJS: { transactionalId: `billing-${instanceId}` } });
await producer.connect();

await consumer.run({
  eachMessage: async ({ topic, partition, message }) => {
    const tx = await producer.transaction();
    try {
      await tx.send({ topic: 'invoices', messages: [{ key: message.key, value: toInvoice(message.value) }] });
      await tx.sendOffsets({
        consumer, // API của Confluent nhận consumer, không nhận consumerGroupId
        topics: [{ topic, partitions: [{ partition, offset: (BigInt(message.offset) + 1n).toString() }] }],
      });
      await tx.commit();
    } catch (error) {
      await tx.abort();
      throw error;
    }
  },
});
```

> [!warning] Giới hạn
> Exactly-once chỉ bao **Kafka sang Kafka**. Email, HTTP call, database ngoài **không** nằm trong transaction: abort rồi làm lại thì email gửi hai lần. Kafka 4.4 chưa cung cấp 2-phase commit với database (KIP-939 chưa phát hành theo tài liệu tra được).

## 6. Xử lý idempotent

| Cách | Ví dụ | Ghi chú |
|---|---|---|
| Thao tác vốn idempotent | `SET status = 'PAID'`, upsert theo ID | Rẻ nhất |
| Bảng đã xử lý | `processed_events(event_id)` cùng transaction | Cần dọn định kỳ |
| So phiên bản | `UPDATE ... WHERE version < :v` | Chặn cả dữ liệu cũ đến muộn |
| Idempotency key của bên thứ ba | Header khi gọi cổng thanh toán | Cho side effect bên ngoài |

```ts
// NestJS + TypeORM (chưa chạy)
@Injectable()
export class InventoryService {
  constructor(private readonly dataSource: DataSource) {}

  async reserve(event: { eventId: string; sku: string; qty: number }) {
    await this.dataSource.transaction(async (m) => {
      const inserted = await m.query(
        `INSERT INTO processed_events(event_id) VALUES ($1)
         ON CONFLICT DO NOTHING RETURNING event_id`,
        [event.eventId],
      );
      if (inserted.length === 0) return; // đã xử lý
      await m.query('UPDATE stock SET qty = qty - $1 WHERE sku = $2', [event.qty, event.sku]);
    });
  }
}
```

Chèn ID và thay đổi dữ liệu phải **cùng một transaction**. Kiểm tra bằng `SELECT` trước rồi ghi sau có race condition.

## 7. Chọn mức nào

| Dữ liệu | Chọn |
|---|---|
| Metric, mẫu log mất một ít không sao | At-most-once hoặc best-effort |
| Đơn hàng, email, tồn kho | At-least-once + idempotent |
| Biến đổi topic sang topic cần số liệu chính xác | Exactly-once (transaction, Streams) |
| Có side effect ngoài | At-least-once + idempotency key, kể cả khi dùng transaction |

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Cách đúng |
|---|---|
| Tin thứ tự đúng toàn topic vì dev chạy 1 partition | Test với nhiều partition |
| "Không thấy lỗi nên không có trùng" | Coi trùng là **sẽ** xảy ra |
| "Kafka mặc định exactly-once" | Phải cấu hình transaction tường minh |
| `Promise.all` cả lô rồi commit | Tuần tự theo key |
| Dùng offset làm ID chống trùng xuyên hệ thống | Producer gửi lại tạo offset mới. Dùng `eventId` nghiệp vụ |

## 9. Tình huống thực tế

**Thiếu key.** `OrderCreated` và `OrderPaid` không key, vào hai partition. Consumer xử lý `OrderPaid` trước, báo "đơn không tồn tại". Sửa: key `orderId`.

**Sự kiện xem sản phẩm** (dùng cho gợi ý). Ba phương án: `acks=1` ít retry (nhanh, mất hoặc trùng hiếm), `acks=all` + idempotence (bền, thêm chút latency), transaction (thừa). Chọn một trong hai phương án đầu theo giá trị dữ liệu. Vì idempotence gần như miễn phí, thường giữ mặc định.

**Ảo tưởng exactly-once.** `orders → invoices` dùng transaction, nhưng handler còn gửi email. Transaction abort, chạy lại: `invoices` đúng một bản, khách nhận 2 email. Sửa: đưa việc gửi email thành consumer riêng của `invoices` (`read_committed`), loại trùng theo `invoiceId`.

## 10. Câu hỏi phỏng vấn

> [!question]- Kafka có exactly-once không?
> Có, khi cấu hình idempotent producer, transaction và `read_committed`, trong phạm vi Kafka sang Kafka. Ra ngoài Kafka phải tự làm idempotent.

> [!question]- Vì sao dùng Kafka rồi vẫn phải xử lý trùng?
> Retry của producer (khi phát lại ở tầng ứng dụng), consumer crash trước khi commit, rebalance, và replay chủ động.

> [!question]- Thứ tự và throughput có đánh đổi không?
> Có, ở mức thiết kế: một key bị ghim vào một partition và xử lý tuần tự. Ở mức producer, idempotence cho giữ thứ tự mà vẫn gửi song song tới 5 request.

## Tham khảo

- [Design: message delivery semantics và transaction](https://kafka.apache.org/44/design/design/)
- [Upgrade notes (KIP-890)](https://kafka.apache.org/44/getting-started/upgrade/)
- [confluent-kafka-javascript: MIGRATION](https://github.com/confluentinc/confluent-kafka-javascript/blob/master/MIGRATION.md)
- Trước đó: [Rebalancing cơ bản](09-rebalancing-and-group-behavior-basics.md)
- Tiếp theo: [Retention và Compaction](11-retention-compaction.md)
- Đào sâu: [Exactly-once, idempotence, transaction](../02-core-internals/06-exactly-once-idempotence-transactions.md)
- Thuật ngữ: [Glossary](../99-glossary.md)
