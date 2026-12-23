---
title: "Retry, DLQ và idempotency"
status: done
---

# Retry, DLQ và idempotency

> [!summary] Tóm tắt 30 giây
> - **Retry** cho lỗi tạm thời, **DLQ** cho message không xử lý được, **idempotency** để xử lý lại không gây hiệu ứng trùng. Cần cả ba.
> - **Consumer group không có retry hay DLQ sẵn**: bạn tự viết. **Share group** có đếm số lần giao (mặc định 5) và, từ 4.4, có DLQ.
> - Retry tại chỗ giữ thứ tự nhưng chặn partition. Retry topic không chặn nhưng mất thứ tự.
> - `enable.idempotence` chỉ chống ghi trùng do producer retry. Nó **không** chống consumer xử lý trùng.

## Mục lục

- [1. Ba cơ chế, ba vấn đề](#1-ba-cơ-chế-ba-vấn-đề)
- [2. Phân loại lỗi](#2-phân-loại-lỗi)
- [3. Retry tại chỗ](#3-retry-tại-chỗ)
- [4. Retry topic và DLQ](#4-retry-topic-và-dlq)
- [5. NestJS](#5-nestjs)
- [6. Share group và DLQ có sẵn](#6-share-group-và-dlq-có-sẵn)
- [7. Vận hành DLQ](#7-vận-hành-dlq)
- [8. Hai loại idempotency](#8-hai-loại-idempotency)
- [9. Chống xử lý trùng](#9-chống-xử-lý-trùng)
- [10. Trade-off và failure mode](#10-trade-off-và-failure-mode)
- [11. Lỗi thường gặp](#11-lỗi-thường-gặp)
- [12. Tình huống thực tế](#12-tình-huống-thực-tế)
- [13. Câu hỏi phỏng vấn](#13-câu-hỏi-phỏng-vấn)

## 1. Ba cơ chế, ba vấn đề

| Cơ chế | Giải quyết | Thiếu nó thì |
|---|---|---|
| Retry | Lỗi tạm thời (timeout, DB failover, rate limit) | Lỗi thoáng qua thành mất việc hoặc vào DLQ oan |
| DLQ | Message retry mãi vẫn lỗi | Một message chặn cả partition |
| Idempotency | Xử lý lại do retry, crash, rebalance | Trừ tiền hai lần |

Có retry mà không có idempotency thì retry tạo side effect trùng. Có DLQ mà không ai xử lý thì chỉ là hoãn vấn đề.

## 2. Phân loại lỗi

```mermaid
flowchart TD
    M["Xử lý record"] --> R{"Kết quả"}
    R -- "thành công" --> OK["Commit offset"]
    R -- "sai schema, vi phạm rule" --> D["DLQ ngay"]
    R -- "lỗi tạm thời" --> T["Retry có backoff"]
    T -- "quá số lần" --> D
    R -- "downstream sập hẳn" --> P["Pause và chờ"]
```

| Loại | Ví dụ | Xử lý |
|---|---|---|
| Vĩnh viễn (**poison message**) | Không parse được, thiếu field, `amount` là chữ | DLQ ngay, retry chỉ tốn thời gian |
| Tạm thời, ngắn | Network blip, deadlock | Retry tại chỗ vài lần |
| Tạm thời, dài | Đối tác bảo trì 10 phút | Retry topic có delay |
| Toàn hệ thống | Database của chính service sập | **Pause consumer**, không đẩy hàng triệu message vào DLQ |

## 3. Retry tại chỗ

```ts
class PermanentError extends Error {}

async function withRetry<T>(job: () => Promise<T>, delays = [200, 500, 1000]): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await job();
    } catch (err) {
      if (err instanceof PermanentError || i >= delays.length) throw err;
      const jitter = Math.random() * 100;
      await new Promise(r => setTimeout(r, delays[i] + jitter));
    }
  }
}
```

Trong lúc đợi, partition đứng yên, thứ tự được giữ. Giới hạn thời gian tuỳ client:

| Client | Giới hạn khi xử lý lâu |
|---|---|
| Java, `@confluentinc/kafka-javascript` | Quá `max.poll.interval.ms` (mặc định 5 phút) thì bị rời group. Heartbeat chạy nền |
| KafkaJS (NestJS đang dùng) | Không heartbeat trong `sessionTimeout` thì bị coi là chết: gọi `heartbeat()` giữa các bước dài |

## 4. Retry topic và DLQ

```mermaid
flowchart LR
    Main["payments"] --> C["Consumer chính"]
    C -- "lỗi tạm thời" --> R1["payments.retry.30s"]
    R1 --> C1["Consumer retry 30s"]
    C1 -- "vẫn lỗi" --> R2["payments.retry.5m"]
    R2 --> C2["Consumer retry 5m"]
    C2 -- "hết lượt" --> DLQ["payments.dlq"]
    C -- "poison" --> DLQ
    DLQ --> Ops["Alert, điều tra, replay"]
```

Consumer chính publish sang topic kế tiếp rồi mới commit offset gốc. Kafka không có "giao sau N giây", nên consumer retry phải tự chờ. Mỗi mức delay một topic, để mọi record trong một topic cùng thời gian chờ và record đầu hàng luôn đến hạn sớm nhất.

Hàm quyết định tách riêng cho dễ test (đã chạy bằng Node):

```ts
type Msg = { eventId: string; attempt: number; notBefore: number };
const DELAYS_MS = [1_000, 30_000, 300_000];

function route(msg: Msg, permanent: boolean, now: number) {
  if (permanent || msg.attempt >= DELAYS_MS.length) return { topic: 'payments.dlq', msg };
  const delay = DELAYS_MS[msg.attempt];
  return {
    topic: `payments.retry.${delay / 1000}s`,
    msg: { ...msg, attempt: msg.attempt + 1, notBefore: now + delay },
  };
}

let m: Msg = { eventId: 'e2', attempt: 0, notBefore: 0 };
for (let i = 0; i < 4; i++) {
  const r = route(m, false, 0);
  console.log(r.topic, r.msg.attempt);
  m = r.msg;
}
// payments.retry.1s 1
// payments.retry.30s 2
// payments.retry.300s 3
// payments.dlq 3
```

Consumer retry chờ bằng `pause`, không `sleep` trong handler (chưa chạy):

```ts
await retryConsumer.run({
  eachMessage: async ({ topic, partition, message }) => {
    const notBefore = Number(message.headers?.['x-not-before']?.toString() ?? 0);
    const wait = notBefore - Date.now();
    if (wait > 0) {
      const tp = [{ topic, partitions: [partition] }];
      retryConsumer.pause(tp);
      setTimeout(() => retryConsumer.resume(tp), wait);
      retryConsumer.seek({ topic, partition, offset: message.offset });
      throw new Error('chưa đến hạn'); // không để offset này được commit
    }
    await handleOrForward(topic, message);
  },
});
```

Cách xử lý "chưa đến hạn" (throw, `seek`, commit) khác nhau giữa các client: phải test kỹ với đúng thư viện bạn dùng.

Giữ lại trong header: topic, partition, offset gốc, số lần thử, loại lỗi, stack rút gọn. Giữ nguyên **key** và value để replay được.

⚠️ Cần thứ tự theo key thì retry topic phá nó. Lựa chọn: retry tại chỗ, hoặc đánh dấu key đang lỗi và chuyển **mọi** record sau của key đó theo cùng đường.

## 5. NestJS

`Transport.KAFKA` của NestJS dùng KafkaJS (thư viện đã nhiều năm không phát hành bản mới, cân nhắc khi chọn). Theo tài liệu NestJS hiện hành:

- `@EventPattern`: exception không được bắt khiến KafkaJS **giao lại** record và không commit offset. Hãy kiểm tra hành vi này với đúng phiên bản bạn dùng.
- `@MessagePattern` (request-response): muốn giao lại thì throw `KafkaRetriableException`.

Vì giao lại không có giới hạn theo ý nghiệp vụ, một poison message sẽ chặn partition nếu bạn không tự bắt (chưa chạy):

```ts
@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    @Inject('KAFKA') private readonly client: ClientKafkaProxy,
  ) {}

  @EventPattern('payments')
  async onPayment(@Payload() data: unknown, @Ctx() ctx: KafkaContext) {
    try {
      await this.payments.applyOnce(data);
    } catch (err) {
      if (!(err instanceof PermanentError)) throw err; // để giao lại
      const source = ctx.getMessage();
      await firstValueFrom(this.client.emit('payments.dlq', {
        key: source.key?.toString(),
        value: data,
        headers: {
          'x-origin': `${ctx.getTopic()}/${ctx.getPartition()}/${source.offset}`,
          'x-error': String(err.message).slice(0, 500),
        },
      }));
    }
  }
}
```

`firstValueFrom` là bắt buộc: `emit` trả Observable, cần chờ DLQ ghi xong trước khi coi record gốc đã xử lý.

## 6. Share group và DLQ có sẵn

Share group (KIP-932, production-ready từ Kafka 4.2) theo dõi **từng record**:

| Thao tác | Ý nghĩa |
|---|---|
| accept | Xử lý xong |
| release | Trả lại để giao lần nữa |
| reject | Không xử lý được, không giao lại |
| renew | Gia hạn khoá khi còn đang xử lý |
| Không làm gì | Hết khoá (mặc định 30 giây) thì record được giao lại |

Mỗi record chỉ được giao tối đa `share.delivery.count.limit` lần (mặc định 5). Từ **4.4** (nâng `share.version=2`) có DLQ (KIP-1191):

- Đặt `errors.deadletterqueue.topic.name` cho group; tên mặc định phải bắt đầu bằng `dlq.`; topic DLQ phải có `errors.deadletterqueue.group.enable=true`.
- Record DLQ mang header `__dlq.errors.*` (topic, partition, offset, group, số lần giao, lý do).
- Mặc định **chỉ có header**; bật `errors.deadletterqueue.copy.record.enable=true` để chép cả key và value.

Đánh đổi: không có thứ tự, không có delay tăng dần giữa các lần giao lại, và cần client hỗ trợ share consumer (Java có; kiểm tra client Node trước khi thiết kế dựa vào nó). Phần này **chưa chạy** vì broker kiểm chứng là 3.8.

Ngoài ra: **Kafka Connect** sink connector có DLQ riêng (`errors.tolerance=all`, `errors.deadletterqueue.topic.name`), chỉ bắt lỗi convert và transform hoặc lỗi connector chủ động báo.

## 7. Vận hành DLQ

- Alert khi có record mới hoặc DLQ tăng nhanh.
- Có người chịu trách nhiệm và thời hạn xử lý.
- Retention DLQ **dài hơn** topic gốc.
- Công cụ replay: sau khi sửa lỗi gốc, đẩy lại có chọn lọc, giới hạn tốc độ.
- ACL chặt: DLQ chứa cùng dữ liệu nhạy cảm như topic gốc.
- Replay message lỗi giữa chừng một luồng nhiều bước sẽ chạy lại các bước đã xong: các bước đó phải idempotent.

## 8. Hai loại idempotency

| | Idempotent producer | Idempotency ở ứng dụng |
|---|---|---|
| Chống | Ghi trùng vào log do producer retry | Side effect trùng khi consumer xử lý lại |
| Cơ chế | Producer ID + sequence | ID nghiệp vụ ổn định + lưu trạng thái đã xử lý |
| Phạm vi | Một phiên producer, ghi vào Kafka | Toàn luồng, gồm DB, HTTP, email |
| Ai làm | Client, bật sẵn ở Java | Bạn |

**Transactions** cho exactly-once theo chuỗi đọc → xử lý → ghi **trong Kafka**. Chúng không rollback được email đã gửi.

## 9. Chống xử lý trùng

Tình huống kinh điển: gọi API xong, crash **trước khi** commit offset, restart đọc lại đúng record đó.

**Bảng processed_events**, cùng transaction với thay đổi nghiệp vụ:

```ts
// Prisma-like, chưa chạy. processed_events có khoá duy nhất (consumer, eventId)
async function applyOnce(e: PaymentCaptured) {
  await db.transaction(async tx => {
    const inserted = await tx.query(
      `INSERT INTO processed_events (consumer, event_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING RETURNING 1`, ['billing', e.eventId]);
    if (inserted.rowCount === 0) return; // đã làm rồi
    await tx.query('UPDATE accounts SET balance = balance + $1 WHERE id = $2', [e.amountMinor, e.accountId]);
  });
}
```

- ❌ `SELECT` kiểm tra rồi mới `INSERT` ngoài transaction: hai lần xử lý song song cùng lọt.
- Dọn bảng theo thời gian dài hơn retention/khoảng replay.

**Thao tác tự idempotent:** `UPSERT` theo khoá, gán giá trị tuyệt đối kèm `version` thay vì cộng dồn.

**Hệ thống ngoài:** gửi idempotency key **ổn định qua mọi lần giao lại**, lấy từ event (`orderId:paymentAttemptId`), không sinh mới trong consumer.

```ts
await gateway.charge({ amount: e.amountMinor, idempotencyKey: `${e.orderId}:${e.paymentAttemptId}` });
```

**Phía ghi:** tránh "ghi DB rồi publish" bằng **transactional outbox**: ghi event vào bảng outbox trong cùng transaction, một relay (hoặc [Debezium](../04-ecosystem/05-debezium-cdc.md)) đọc và publish. Relay vẫn có thể gửi trùng, nên consumer vẫn cần dedup.

## 10. Trade-off và failure mode

| Cách | Được | Mất |
|---|---|---|
| Retry tại chỗ | Đơn giản, giữ thứ tự | Chặn partition |
| Retry topic | Partition chính chạy tiếp | Mất thứ tự, thêm topic và consumer |
| Share group | Ack từng record, có sẵn đếm lần và DLQ (4.4) | Không thứ tự |
| Bảng dedup | An toàn cho mọi nguồn trùng | Thêm ghi DB mỗi record |

| Failure mode | Nguyên nhân | Hệ quả |
|---|---|---|
| Rebalance liên tục khi downstream lỗi | Retry tại chỗ quá lâu | Sự cố chồng sự cố |
| Khách bị trừ tiền hai lần | Chỉ dựa vào `enable.idempotence` | Sự cố tài chính |
| DLQ đầy hàng nghìn record | Không alert, không owner | Mất dữ liệu trên thực tế |
| DLQ nuốt cả topic | Downstream sập nhưng xử lý như poison | Phải replay hàng loạt |
| Downstream không hồi phục | Retry dày, không backoff, không jitter | Tự làm nặng thêm |

## 11. Lỗi thường gặp

❌ **Retry vô hạn.** ✅ Giới hạn lần, backoff tăng dần, có đích DLQ.

❌ **`catch` rồi log, coi như xong.** Offset được commit, record mất. ✅ Hoặc xử lý được, hoặc DLQ, hoặc để giao lại.

❌ **Commit offset gốc trước khi ghi xong retry/DLQ topic.** ✅ Ghi xong rồi mới commit.

❌ **Idempotency key sinh bằng `randomUUID()` trong consumer.** Mỗi lần giao lại một key mới, vô dụng. ✅ Lấy từ event.

❌ **Coi DLQ là thùng rác.** ✅ Alert, owner, replay.

## 12. Tình huống thực tế

**SMS gateway timeout.** Retry tại chỗ 3 lần (200 ms, 500 ms, 1 s); vẫn lỗi thì sang `...retry.2m` để rate limit reset; thêm 3 lần rồi vào DLQ.

**Poison message.** `amount` là chuỗi không parse được do bug producer đã sửa, record cũ vẫn còn. Lỗi này ném `PermanentError`, vào DLQ ngay kèm vị trí gốc.

**Cổng thanh toán.** Consumer crash sau khi API trả thành công, trước khi commit. Lần giao lại gửi cùng `orderId:paymentAttemptId`, cổng trả kết quả cũ, không trừ tiền lần nữa.

## 13. Câu hỏi phỏng vấn

> [!question]- enable.idempotence=true có hết duplicate không?
> Không. Chỉ hết bản ghi trùng do producer retry trong một phiên. Consumer crash trước commit vẫn xử lý lại; cần dedup hoặc thao tác idempotent.

> [!question]- Thiết kế DLQ cho hệ thống throughput cao?
> Phân loại lỗi, retry có giới hạn, DLQ giữ key, value, vị trí gốc và lỗi; alert, owner, replay; downstream sập thì pause thay vì đổ vào DLQ.

> [!question]- Kafka có DLQ sẵn không?
> Consumer group thường thì không. Share group có từ 4.4. Kafka Connect sink có DLQ riêng.

> [!question]- Cần retry có delay mà vẫn giữ thứ tự?
> Không dùng retry topic cho từng record. Retry tại chỗ với pause partition, hoặc chuyển cả chuỗi của key đang lỗi đi cùng đường.

## Tham khảo

- [Apache Kafka: Design (share groups, delivery semantics)](https://kafka.apache.org/44/design/design/)
- [KIP-1191: Dead-letter queues for share groups](https://cwiki.apache.org/confluence/display/KAFKA/KIP-1191%3A+Dead-letter+queues+for+share+groups)
- [Apache Kafka: Group configs](https://kafka.apache.org/44/configuration/group-configs/)
- [NestJS: Kafka](https://docs.nestjs.com/microservices/kafka)

---

- ← Trước: [Ordering và scalability](06-ordering-vs-scalability-tradeoffs.md)
- → Sau: [Kafka cho microservices](08-kafka-for-microservices.md)
