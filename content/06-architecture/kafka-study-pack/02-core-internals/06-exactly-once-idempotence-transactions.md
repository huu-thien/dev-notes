---
title: "Idempotence, transaction và exactly-once"
status: done
---

# Idempotence, transaction và exactly-once

> [!summary] Tóm tắt 30 giây
> - **Idempotent producer**: client retry không tạo bản trùng trong **một partition**, trong một phiên producer. Mặc định bật.
> - **Transaction**: ghi nhiều partition và commit offset **cùng thành công hoặc cùng bị huỷ**.
> - **Exactly-once (EOS)** = transaction + consumer `read_committed`, chỉ đúng cho luồng **Kafka sang Kafka**.
> - Gọi API, ghi database, gửi email **nằm ngoài** EOS. Phần đó cần idempotency riêng.
> - Kafka 4.0 thêm **transaction protocol v2** (KIP-890): epoch tăng sau mỗi transaction.

## Mục lục

- [1. Ba lớp](#1-ba-lớp)
- [2. Idempotent producer](#2-idempotent-producer)
- [3. Transaction](#3-transaction)
- [4. Fencing và transaction protocol v2](#4-fencing-và-transaction-protocol-v2)
- [5. Exactly-once và giới hạn của nó](#5-exactly-once-và-giới-hạn-của-nó)
- [6. Xử lý lỗi](#6-xử-lý-lỗi)
- [7. Cấu hình](#7-cấu-hình)
- [8. Tự kiểm chứng](#8-tự-kiểm-chứng)
- [9. Ví dụ TypeScript](#9-ví-dụ-typescript)
- [10. Failure mode và cách debug](#10-failure-mode-và-cách-debug)
- [11. Lỗi thường gặp](#11-lỗi-thường-gặp)
- [12. Mini scenario](#12-mini-scenario)
- [13. Câu hỏi phỏng vấn](#13-câu-hỏi-phỏng-vấn)

## 1. Ba lớp

```mermaid
flowchart TD
    A["Idempotent producer: không trùng do retry, 1 partition"] --> B["Transaction: atomic nhiều partition và offset"]
    B --> C["EOS: thêm consumer read_committed"]
```

| Cơ chế | Giải quyết | Không giải quyết |
|---|---|---|
| Idempotent producer | Retry nội bộ của client | Producer restart, code gọi `send()` lại, nhiều partition |
| Transaction | Ghi nhiều partition + offset một cách atomic | Side effect ngoài Kafka |
| `read_committed` | Ẩn dữ liệu chưa commit hoặc đã abort | Consumer tự xử lý trùng do crash |
| EOS | Read-process-write trong Kafka | Mọi thứ ngoài Kafka |

## 2. Idempotent producer

Khi khởi tạo, producer được cấp **producer ID (PID)** và epoch. Mỗi record mang **sequence number** tăng dần theo từng partition. Leader giữ thông tin **5 batch gần nhất** của mỗi PID trên mỗi partition.

```mermaid
sequenceDiagram
    participant P as Producer PID 42
    participant L as Leader
    P->>L: batch seq 5..9
    L->>L: append
    L--xP: response bị mất
    P->>L: retry batch seq 5..9
    L->>L: batch này đã ghi
    L-->>P: thành công, trả offset cũ
```

| Sequence nhận được | Broker làm gì |
|---|---|
| Liền sau sequence cuối | Append |
| Trùng một batch đang nhớ | Không append, trả thành công |
| Nhảy cóc (thiếu batch ở giữa) | `OutOfOrderSequenceException`, batch sau phải chờ batch trước |

Nhờ kiểm tra nhảy cóc, in-flight tới 5 vẫn giữ đúng thứ tự. Đó cũng là lý do giới hạn là 5.

**Ranh giới:** producer restart nhận PID mới, sequence về 0. Gửi lại dữ liệu cũ là dữ liệu "mới" đối với broker.

Điều kiện: `acks=all`, `retries > 0`, `max.in.flight.requests.per.connection <= 5`. Mặc định bật trên Java client từ 3.0. `@confluentinc/kafka-javascript` mặc định **tắt**.

## 3. Transaction

Bài toán read-process-write: đọc topic A, ghi topic B, commit offset của A. Ba việc phải cùng xảy ra hoặc cùng không.

```mermaid
sequenceDiagram
    participant App as Processor
    participant TC as Transaction coordinator
    participant B as Partition của topic B
    participant GC as Group coordinator
    App->>TC: initTransactions, lấy PID và epoch
    App->>App: beginTransaction, chỉ đổi trạng thái ở client
    App->>B: ghi record
    App->>GC: gửi offset của topic A trong transaction
    App->>TC: commitTransaction
    TC->>TC: ghi PREPARE_COMMIT vào __transaction_state
    TC->>B: marker COMMIT
    TC->>GC: marker COMMIT
    TC->>TC: CompleteCommit
```

- **Transaction coordinator** là broker giữ partition của `__transaction_state` ứng với `transactional.id`. Đây là two-phase commit **nội bộ Kafka**.
- Sau khi `PREPARE_COMMIT` đã ghi bền, transaction chắc chắn sẽ hoàn tất kể cả khi coordinator chết.
- Offset gửi bằng `sendOffsetsToTransaction()` chỉ có hiệu lực khi commit. Abort thì offset cũ vẫn nguyên, input được xử lý lại.
- Record nằm trên đĩa ngay khi ghi. Marker quyết định consumer `read_committed` có thấy hay không.
- Transaction mở quá `transaction.timeout.ms` (60 giây) bị coordinator abort.

Chi phí: thêm RPC và marker cho mỗi transaction. Transaction rất nhỏ thì overhead lớn, transaction rất dài thì consumer `read_committed` trễ theo. Kafka Streams bản `exactly_once_v2` commit mỗi 100 ms theo mặc định.

## 4. Fencing và transaction protocol v2

**Zombie:** instance cũ tưởng đã chết (GC pause dài) tỉnh lại và ghi tiếp. Cách chặn: `transactional.id` cố định. Instance mới gọi `initTransactions()` sẽ **tăng epoch**, abort transaction dở, và mọi request mang epoch cũ bị từ chối (`ProducerFencedException` hoặc `InvalidProducerEpochException`).

`transactional.id` phải:

- **ổn định** qua restart của cùng một "vai xử lý",
- **khác nhau** giữa các instance chạy song song.

Với read-process-write, coordinator của group còn kiểm tra generation hoặc member epoch khi nhận offset (truyền `consumer.groupMetadata()`), nên không cần gắn `transactional.id` với từng partition như cách cũ (KIP-447).

### Transaction protocol v2 (KIP-890)

Với giao thức cũ, một request cũ đến muộn có thể chui vào **transaction kế tiếp** của cùng producer, gây transaction treo hoặc dữ liệu lọt sai chỗ. Từ Kafka 4.0:

| | v1 | v2 |
|---|---|---|
| Epoch | Đổi khi `initTransactions` | **Tăng sau mỗi commit hoặc abort** |
| Thêm partition vào transaction | Client gọi `AddPartitionsToTxn` | Broker tự thêm khi nhận produce |
| Yêu cầu | | Broker bật feature `transaction.version=2`, producer 4.0 trở lên |

```bash
kafka-features.sh --bootstrap-server localhost:9092 describe
kafka-features.sh --bootstrap-server localhost:9092 upgrade --feature transaction.version=2
```

Producer tự chuyển sang v2 ở transaction kế tiếp, không cần restart.

## 5. Exactly-once và giới hạn của nó

"Exactly-once" ở đây nghĩa là: **kết quả** nhìn từ consumer `read_committed` của output như thể mỗi input được xử lý đúng một lần. Code xử lý vẫn có thể **chạy** nhiều lần.

| Luồng | EOS của Kafka có bao phủ? | Cần thêm |
|---|---|---|
| Topic sang topic, offset trong transaction | Có | |
| Kafka Streams `processing.guarantee=exactly_once_v2` | Có | Mặc định của Streams là `at_least_once` |
| Topic sang PostgreSQL | Không | Unique key, hoặc lưu offset trong cùng transaction DB |
| Topic sang gọi API, gửi email | Không | Idempotency key phía nhận |
| Database sang topic | Không | [Outbox hoặc CDC](../04-ecosystem/05-debezium-cdc.md) |

KIP-939 (cho Kafka tham gia two-phase commit với database ngoài) đã được chấp nhận. Hãy coi là **chưa dùng được** cho tới khi bản phát hành của bạn ghi rõ hỗ trợ.

## 6. Xử lý lỗi

| Loại lỗi | Ví dụ | Làm gì |
|---|---|---|
| Retriable | Đổi leader, timeout ngắn | Client tự retry |
| Abortable | `TransactionAbortableException`, timeout khi commit | `abortTransaction()`, đưa consumer về offset đã commit, xử lý lại |
| Fatal | `ProducerFencedException`, lỗi quyền | Đóng producer, tạo lại hoặc thoát process |

> [!warning]
> Sau khi abort, **position của consumer vẫn đã tiến**. Không `seek` về committed offset (hoặc restart consumer) thì lô đó bị bỏ qua: mất dữ liệu.

## 7. Cấu hình

| Config | Mặc định | Đặt sai thì |
|---|---|---|
| `enable.idempotence` | `true` (Java) | Tắt: trùng và đảo thứ tự khi retry |
| `transactional.id` | trống | Dùng chung: fence lẫn nhau. Đổi mỗi lần start: không chặn được zombie |
| `transaction.timeout.ms` | `60000` | Ngắn: transaction lớn bị abort. Dài: transaction treo giữ LSO lâu |
| `transaction.max.timeout.ms` (broker) | 15 phút | Trần cho giá trị trên |
| `isolation.level` | `read_uncommitted` (Java) | Downstream đọc dữ liệu bị abort |
| `enable.auto.commit` | `true` | **Phải tắt** trong EOS, offset đi theo transaction |
| `transaction.state.log.replication.factor` | `3` | Cluster dưới 3 broker phải hạ, nếu không transaction không khởi tạo được |

## 8. Tự kiểm chứng

Đã chạy trên `cp-kafka:7.8.7` (nền 3.8, nên đây là giao thức **v1**).

**Marker là một record chiếm offset.** Ghi 5 record trong một transaction:

```text
baseOffset: 0 lastOffset: 4 count: 5 producerId: 6 isTransactional: true isControl: false
baseOffset: 5 lastOffset: 5 count: 1 producerId: 6 isTransactional: true isControl: true
| offset: 5 ... endTxnMarker: COMMIT coordinatorEpoch: 0
```

`kafka-get-offsets` trả 6 cho 5 record.

**Producer chết giữa transaction, rồi khởi động lại cùng `transactional.id`:**

```bash
timeout -s KILL 8 kafka-producer-perf-test --topic demo.tx --num-records 100000 --record-size 20 \
  --throughput 5 --transactional-id demo-tx --transaction-duration-ms 3000 \
  --producer-props bootstrap.servers=localhost:9092 transaction.timeout.ms=600000
kafka-transactions --bootstrap-server localhost:9092 describe --transactional-id demo-tx
# ProducerEpoch 0, TransactionState Ongoing
# read_uncommitted: 37 record, read_committed: 33
```

Chạy producer mới cùng id, trong log xuất hiện `endTxnMarker: ABORT` với `producerEpoch: 1`, còn record mới mang `producerEpoch: 2`. Bản cũ bị fence và transaction dở bị huỷ ngay, không phải chờ 10 phút timeout.

**Hai producer cùng `transactional.id` chạy song song**, bản cũ nhận:

```text
InvalidProducerEpochException: ... (producerId=40, epoch=0) attempted to produce with an old epoch
```

## 9. Ví dụ TypeScript

Mô phỏng quy tắc sequence của broker:

```ts
// mô phỏng: broker lọc batch trùng theo sequence
class PartitionLog {
  private records: string[] = [];
  private nextSeq = new Map<number, number>();

  append(pid: number, seq: number, value: string): 'appended' | 'duplicate' | 'out-of-order' {
    const expected = this.nextSeq.get(pid) ?? 0;
    if (seq < expected) return 'duplicate';
    if (seq > expected) return 'out-of-order';
    this.records.push(value);
    this.nextSeq.set(pid, seq + 1);
    return 'appended';
  }

  get size(): number { return this.records.length; }
}

const log = new PartitionLog();
console.log(log.append(42, 0, 'pay'));  // appended
console.log(log.append(42, 0, 'pay'));  // duplicate      (retry của client)
console.log(log.append(42, 2, 'ship')); // out-of-order   (seq 1 chưa tới)
console.log(log.append(77, 0, 'pay'));  // appended       (producer restart, PID mới)
console.log(log.size);                  // 2
```

Read-process-write với `@confluentinc/kafka-javascript` (chưa chạy):

```ts
import { KafkaJS } from '@confluentinc/kafka-javascript';

const kafka = new KafkaJS.Kafka({ kafkaJS: { brokers: ['localhost:9092'] } });
const producer = kafka.producer({ kafkaJS: { transactionalId: `points-${process.env.POD_NAME}` } });
const consumer = kafka.consumer({ kafkaJS: { groupId: 'points', autoCommit: false } });

await producer.connect();
await consumer.connect();
await consumer.subscribe({ topics: ['order-placed'] });
await consumer.run({
  eachMessage: async ({ topic, partition, message }) => {
    const tx = await producer.transaction();
    try {
      await tx.send({ topic: 'points-awarded', messages: [{ key: message.key, value: toPoints(message.value) }] });
      await tx.sendOffsets({
        consumer,
        topics: [{ topic, partitions: [{ partition, offset: (BigInt(message.offset) + 1n).toString() }] }],
      });
      await tx.commit();
    } catch (error) {
      await tx.abort();
      consumer.seek({ topic, partition, offset: message.offset }); // xử lý lại record này
      throw error;
    }
  },
});

declare function toPoints(value: Buffer | null): string;
```

Một transaction cho mỗi record dễ đọc nhưng chậm. Hệ tải cao gom theo `eachBatch`.

Ghi ra database (ngoài phạm vi EOS): để database tự chống trùng.

```ts
await db.transaction(async (trx) => {
  const inserted = await trx.query(
    'INSERT INTO processed_event (event_id) VALUES ($1) ON CONFLICT DO NOTHING', [eventId],
  );
  if (inserted.rowCount === 0) return; // đã xử lý
  await trx.query('UPDATE account SET points = points + $1 WHERE id = $2', [points, accountId]);
});
```

## 10. Failure mode và cách debug

| Triệu chứng | Nguyên nhân | Kiểm tra |
|---|---|---|
| Vẫn trùng dù bật idempotence | Producer restart hoặc tầng ứng dụng gửi lại | So `producerId` trong `kafka-dump-log` |
| `ProducerFencedException` | Hai instance chung `transactional.id` | Cách sinh id khi deploy |
| Consumer `read_committed` đứng | Transaction treo | `kafka-transactions find-hanging`, `describe-producers`, `abort` |
| Offset nhảy cóc | Marker và record bị abort | Bình thường |
| `initTransactions` timeout | `__transaction_state` không tạo được | RF và số broker |

```bash
kafka-transactions --bootstrap-server localhost:9092 list
kafka-transactions --bootstrap-server localhost:9092 describe-producers --topic demo.tx --partition 0
```

## 11. Lỗi thường gặp

❌ Bật `enable.idempotence` và tuyên bố hệ thống exactly-once. ✅ Nói rõ phạm vi, thêm idempotency ở consumer.

❌ `transactional.id = randomUUID()` mỗi lần start. ✅ Id ổn định theo instance.

❌ Gửi email bên trong transaction Kafka. Abort và xử lý lại thì user nhận hai email. ✅ Ghi sự kiện `EmailRequested` vào topic, một consumer `read_committed` riêng gửi email với idempotency key.

❌ Producer dùng transaction nhưng consumer downstream để mặc định Java. ✅ Đặt `isolation.level=read_committed`.

## 12. Mini scenario

**Retry mạng.** Response bị mất, client gửi lại, broker nhận ra sequence: log vẫn một bản, ứng dụng không phải làm gì.

**Cộng điểm thưởng.** Service đọc `OrderPlaced`, ghi `PointsAwarded` và offset trong một transaction. Crash trước commit: coordinator abort, service đọc lại từ offset cũ, consumer `read_committed` chỉ thấy đúng một `PointsAwarded`.

**Thêm push notification vào luồng trên.** Gọi API push trước khi commit, rồi transaction abort: Kafka vẫn đúng, user vẫn nhận hai thông báo. Tách việc gửi ra consumer đọc topic output.

## 13. Câu hỏi phỏng vấn

> [!question]- Kafka có exactly-once không?
> Có, cho read-process-write trong Kafka: idempotent producer, transaction chứa cả offset, consumer `read_committed`. Side effect bên ngoài cần idempotency riêng.

> [!question]- Idempotence khác transaction thế nào?
> Idempotence chống trùng do retry trên từng partition trong một phiên. Transaction thêm atomicity giữa nhiều partition và offset, cùng fencing qua `transactional.id`, và được xây trên idempotence.

> [!question]- Fencing để làm gì?
> Chặn instance zombie. Instance mới tăng epoch, request epoch cũ bị từ chối, transaction dở bị abort.

> [!question]- Protocol v2 sửa gì?
> Tăng epoch sau mỗi transaction, nên message đến muộn của transaction trước không lọt vào transaction sau, đồng thời bớt RPC thêm partition.

## Tham khảo

- [Kafka design: message delivery semantics, transactions](https://kafka.apache.org/44/design/design/)
- [Transaction protocol](https://kafka.apache.org/44/operations/transaction-protocol/)
- [KIP-890: Transactions server-side defense](https://cwiki.apache.org/confluence/display/KAFKA/KIP-890%3A+Transactions+Server-Side+Defense)
- [Producer configs](https://kafka.apache.org/44/configuration/producer-configs/)

---

Bài trước: [Storage](05-storage-segments-indexes.md) · Bài sau: [Topic design](../03-design-and-architecture/01-topic-design.md)
