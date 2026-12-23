---
title: "Write path: từ producer.send() đến log đã replicate"
status: done
---

# Write path: từ producer.send() đến log đã replicate

> [!summary] Tóm tắt 30 giây
> - `send()` chỉ đưa record vào **bộ đệm của producer**. Một thread nền mới gửi batch đi.
> - Mọi ghi đều tới **leader** của partition. Follower **tự fetch** từ leader để sao chép.
> - `acks=all` (mặc định từ Kafka 3.0) trả ack khi **mọi replica trong ISR** đã có record, không phải mọi replica được khai báo.
> - Consumer chỉ thấy record **dưới high watermark**, tức phần đã được cả ISR sao chép.
> - Idempotence (mặc định bật) chặn duplicate do **client tự retry**, không chặn việc code của bạn gọi `send()` hai lần.

## Mục lục

- [1. Toàn cảnh](#1-toàn-cảnh)
- [2. Trong producer: serialize, chọn partition, gom batch](#2-trong-producer-serialize-chọn-partition-gom-batch)
- [3. Gửi request và ghi vào leader log](#3-gửi-request-và-ghi-vào-leader-log)
- [4. Replication, high watermark và acks](#4-replication-high-watermark-và-acks)
- [5. Retry, timeout và thứ tự](#5-retry-timeout-và-thứ-tự)
- [6. Cấu hình](#6-cấu-hình)
- [7. Tự kiểm chứng](#7-tự-kiểm-chứng)
- [8. Ví dụ TypeScript và NestJS](#8-ví-dụ-typescript-và-nestjs)
- [9. Failure mode và cách debug](#9-failure-mode-và-cách-debug)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Mini scenario](#11-mini-scenario)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)

## 1. Toàn cảnh

```mermaid
flowchart LR
    A["send()"] --> S["Serializer"]
    S --> P["Partitioner"]
    P --> B["Record accumulator<br/>batch theo partition"]
    B --> IO["Sender thread"]
    IO -- "Produce request" --> L["Leader log"]
    F["Follower"] -- "Fetch request" --> L
    L -- "response theo acks" --> IO
    IO -- "resolve Future / Promise" --> A
```

| Bước | Ở đâu | Có tốn network không |
|---|---|---|
| Serialize key, value, headers | Producer | Không (trừ lần đầu lấy schema từ Schema Registry) |
| Chọn partition | Producer | Không (cần metadata đã cache) |
| Gom batch, nén | Producer | Không |
| Gửi Produce request | Producer tới leader | Có |
| Append vào log | Leader | Không |
| Replicate | Follower fetch từ leader | Có |
| Trả response | Leader tới producer | Có |

## 2. Trong producer: serialize, chọn partition, gom batch

### 2.1. Serialize

Kafka chỉ biết **mảng byte**. Lỗi serialize (sai schema, object không chuyển được) xảy ra ngay trong producer, trước khi có gì rời khỏi máy. Đây là loại lỗi rẻ nhất.

### 2.2. Chọn partition

| Trường hợp | Java client 4.x làm gì |
|---|---|
| Chỉ định `partition` khi gửi | Dùng đúng partition đó |
| Có key | `murmur2(key) mod số partition` |
| Không có key | **Sticky**: dồn record vào một partition đến khi đủ khoảng `batch.size` byte rồi đổi (KIP-794), ưu tiên broker đang phản hồi nhanh hơn |

Partition đã chọn là vĩnh viễn: record không bao giờ được chuyển sang partition khác. Công thức theo key phụ thuộc **số partition**, nên tăng partition làm cùng một key rơi vào chỗ mới (xem [Partition strategy](../03-design-and-architecture/02-partition-strategy.md)).

> [!warning] Client khác nhau có thể hash khác nhau
> Java client và `@confluentinc/kafka-javascript` (mặc định `murmur2_random`) cho cùng kết quả. Các client dựa trên librdkafka ở ngôn ngữ khác thường mặc định `consistent_random` (CRC32). Khi nhiều ngôn ngữ cùng ghi một topic, hãy kiểm tra cấu hình `partitioner`.

### 2.3. Record accumulator

Record cùng partition được xếp vào một batch trong bộ nhớ (`buffer.memory`, mặc định 32 MiB). Batch được gửi khi một trong hai điều kiện đến trước:

- batch đạt `batch.size` (mặc định 16 KiB), hoặc
- đã chờ đủ `linger.ms` (mặc định **5 ms từ Kafka 4.0**, trước đó là 0).

Khi broker đang bận và chưa gửi được, batch tiếp tục đầy thêm: tải càng cao thì batch tự lớn hơn. Nén (`compression.type`) áp dụng cho **cả batch**, nên batch lớn thì nén tốt hơn.

Bộ đệm đầy (sản xuất nhanh hơn gửi) thì `send()` bị **chặn** tối đa `max.block.ms` (60 giây) rồi báo lỗi. Đây là backpressure của producer.

## 3. Gửi request và ghi vào leader log

- Producer biết leader của từng partition nhờ **metadata**. Gửi nhầm broker sẽ nhận `NOT_LEADER_OR_FOLLOWER`, client refresh metadata và gửi lại.
- Một request có thể chứa batch của nhiều partition mà broker đó làm leader.
- `max.in.flight.requests.per.connection` (mặc định 5) giới hạn số request chưa được trả lời trên một kết nối.
- Leader kiểm tra batch (CRC, kích thước `max.message.bytes`, quyền, producer ID và sequence) rồi **append** vào cuối segment đang active.

"Append" nghĩa là ghi vào **page cache** của hệ điều hành. Mặc định Kafka **không `fsync`** từng record. Độ bền đến từ việc có **nhiều bản sao trên nhiều máy**, không đến từ việc ép xuống đĩa. Nếu mọi replica mất điện cùng lúc trước khi OS flush, dữ liệu vừa ack vẫn có thể mất. Đó là lý do nên đặt replica ở các rack hoặc availability zone khác nhau (`broker.rack`).

## 4. Replication, high watermark và acks

Mỗi replica có **LEO** (log end offset: offset kế tiếp sẽ ghi). **High watermark (HW)** là mốc mà mọi replica trong ISR đã đạt tới. Consumer chỉ đọc được record **dưới HW**.

```mermaid
sequenceDiagram
    participant P as Producer
    participant L as Leader
    participant F as Follower trong ISR
    P->>L: Produce offset 10
    L->>L: append, LEO = 11
    Note over L: HW vẫn là 10
    alt acks = 1
        L-->>P: ack ngay
    end
    F->>L: Fetch từ offset 10
    L-->>F: record 10
    F->>F: append, LEO = 11
    F->>L: Fetch từ offset 11
    Note over L: Follower đã có record 10, HW = 11
    alt acks = all
        L-->>P: ack
    end
```

Leader biết follower đã có record 10 khi follower **hỏi tiếp từ offset 11**. Không có message xác nhận riêng.

| `acks` | Leader trả lời khi | Mất dữ liệu khi | Dùng cho |
|---|---|---|---|
| `0` | Không trả lời, producer gửi xong là coi như thành công | Bất kỳ lỗi nào, producer không hề biết | Telemetry chấp nhận mất. Không dùng được với idempotence |
| `1` | Leader đã append | Leader chết trước khi follower kịp fetch | Log ít quan trọng |
| `all` (`-1`) | Mọi replica **trong ISR** đã có | Mọi bản sao trong ISR mất cùng lúc | Mặc định, dữ liệu nghiệp vụ |

`acks=all` phải đi cùng `min.insync.replicas`. Công thức hay dùng: replication factor 3, `min.insync.replicas=2`. Khi ISR nhỏ hơn mức này, leader từ chối ghi với `NOT_ENOUGH_REPLICAS`. Chi tiết ở [Replication, ISR, leader election](03-replication-isr-leader-election.md).

## 5. Retry, timeout và thứ tự

### 5.1. Timeout không có nghĩa là thất bại

Producer gửi, broker append, response bị mất trên đường về. Producer không phân biệt được với "broker chưa nhận". Nó retry, và nếu không có cơ chế chống trùng thì log có hai bản.

`enable.idempotence=true` (mặc định từ 3.0) giải quyết: mỗi producer có **producer ID**, mỗi record có **sequence number** theo từng partition, broker bỏ batch đã ghi. Chi tiết ở [Exactly-once](06-exactly-once-idempotence-transactions.md).

### 5.2. Ba timeout lồng nhau

| Config | Mặc định | Giới hạn cái gì |
|---|---|---|
| `request.timeout.ms` | 30 s | Một lần request chờ response |
| `delivery.timeout.ms` | 120 s | Toàn bộ từ lúc `send()` tới lúc báo thành công hoặc thất bại, gồm linger và mọi lần retry |
| `max.block.ms` | 60 s | `send()` bị chặn khi chờ metadata hoặc bộ đệm |

`retries` mặc định là 2147483647. Nên điều khiển bằng `delivery.timeout.ms`, không chỉnh `retries`.

### 5.3. Thứ tự

| Cấu hình | Retry có đảo thứ tự trong partition không |
|---|---|
| Idempotence bật, in-flight tối đa 5 | Không |
| Idempotence tắt, in-flight lớn hơn 1 | Có thể |
| Idempotence tắt, in-flight bằng 1 | Không, nhưng throughput thấp |

> [!warning] Đổi từ Kafka 4.0
> Nếu bật idempotence mà đặt in-flight lớn hơn 5, client báo lỗi cấu hình. Nó không còn tự tắt idempotence một cách im lặng.

## 6. Cấu hình

| Config | Mặc định (4.4) | Quyết định gì | Trade-off | Đặt sai thì |
|---|---|---|---|---|
| `acks` | `all` | Khi nào coi là ghi xong | Latency đổi lấy độ bền | `1` mất record đã ack khi leader chết |
| `enable.idempotence` | `true` | Chống trùng do retry | Gần như miễn phí | Tắt đi thì có duplicate và đảo thứ tự |
| `linger.ms` | `5` | Chờ gom batch | Vài ms đổi lấy throughput | Quá cao thì latency tăng khi tải thấp |
| `batch.size` | `16384` | Trần của một batch | Bộ nhớ đổi lấy throughput | Quá nhỏ thì nhiều request vụn |
| `compression.type` | `none` | Nén batch | CPU đổi lấy network và đĩa | Để `none` với JSON lớn là lãng phí |
| `buffer.memory` | `33554432` | Tổng bộ đệm | Hấp thụ đợt tăng tải | Đầy thì `send()` bị chặn |
| `max.request.size` | `1048576` | Trần một request và một record chưa nén | | Record lớn bị từ chối ngay ở client |
| `delivery.timeout.ms` | `120000` | Hạn chót của một lần gửi | Chịu lỗi lâu đổi lấy báo lỗi muộn | Quá ngắn thì failover bình thường cũng thành lỗi |

## 7. Tự kiểm chứng

Đã chạy trên `confluentinc/cp-kafka:7.8.7` (nền Apache Kafka 3.8, một broker).

**Batching và nén.** 200 000 record 1 KiB, `acks=all`:

```bash
kafka-producer-perf-test --topic demo --num-records 200000 --record-size 1024 --throughput -1 \
  --producer-props bootstrap.servers=localhost:9092 acks=all linger.ms=0
# 34674 records/sec, latency trung bình 705 ms

kafka-producer-perf-test --topic demo --num-records 200000 --record-size 1024 --throughput -1 \
  --producer-props bootstrap.servers=localhost:9092 acks=all linger.ms=20 batch.size=131072 compression.type=lz4
# 49056 records/sec, latency trung bình 93 ms
```

Batch lớn hơn làm latency **giảm**, vì khi producer đang bão hoà, record chủ yếu chờ trong hàng đợi. Đây là số đo trên một máy, một lần chạy: hãy đo lại trên hệ của bạn.

**Nhìn batch trên đĩa.** Producer mặc định đã gắn producer ID và sequence:

```bash
kafka-dump-log --files /var/lib/kafka/data/demo-0/00000000000000000000.log
# baseOffset: 0 lastOffset: 6 count: 7 baseSequence: 0 lastSequence: 6 producerId: 21 producerEpoch: 0 ...
# baseOffset: 7 lastOffset: 13 count: 7 baseSequence: 7 lastSequence: 13 producerId: 21 producerEpoch: 0 ...
```

**Record quá lớn.** Topic có `max.message.bytes=200`, gửi 500 byte thì nhận `RecordTooLargeException`.

## 8. Ví dụ TypeScript và NestJS

Client dùng API tương thích KafkaJS của `@confluentinc/kafka-javascript` (chưa chạy trong lần kiểm chứng này). Lưu ý client này để `idempotent: false` mặc định, khác Java client.

```ts
import { KafkaJS } from '@confluentinc/kafka-javascript';

const kafka = new KafkaJS.Kafka({ kafkaJS: { brokers: ['localhost:9092'] } });

const producer = kafka.producer({
  kafkaJS: { idempotent: true, acks: -1, compression: KafkaJS.CompressionTypes.LZ4 },
  'linger.ms': 10,
  'delivery.timeout.ms': 120_000,
});

await producer.connect();

export async function publishOrderPaid(order: { id: string; total: number }) {
  // await để lỗi nổi lên đúng chỗ gọi
  const [meta] = await producer.send({
    topic: 'order-events',
    messages: [{ key: order.id, value: JSON.stringify({ type: 'OrderPaid', ...order }) }],
  });
  return { partition: meta.partition, offset: meta.baseOffset };
}

process.on('SIGTERM', async () => {
  await producer.disconnect(); // gửi nốt record còn trong bộ đệm
  process.exit(0);
});
```

Trong NestJS, transporter `Transport.KAFKA` dùng thư viện `kafkajs` (chưa chạy):

```ts
import { Inject, Injectable, Module } from '@nestjs/common';
import { ClientKafka, ClientsModule, Transport } from '@nestjs/microservices';
import { lastValueFrom } from 'rxjs';

@Injectable()
export class OrderPublisher {
  constructor(@Inject('KAFKA') private readonly client: ClientKafka) {}

  async paid(orderId: string, total: number): Promise<void> {
    // emit() trả Observable: phải chờ nó, nếu không lỗi ghi bị bỏ qua
    await lastValueFrom(this.client.emit('order-events', { key: orderId, value: { total } }));
  }
}

@Module({
  imports: [
    ClientsModule.register([
      { name: 'KAFKA', transport: Transport.KAFKA, options: { client: { brokers: ['localhost:9092'] } } },
    ]),
  ],
  providers: [OrderPublisher],
  exports: [OrderPublisher],
})
export class MessagingModule {}
```

## 9. Failure mode và cách debug

| Sự cố | Điều xảy ra | Cách nhận ra và xử lý |
|---|---|---|
| Leader chết sau ack, `acks=1` | Record mất | Chỉ phòng được: `acks=all` + `min.insync.replicas=2` |
| Response mất, idempotence tắt | Duplicate | Hai record giống nhau ở hai offset. Bật idempotence |
| ISR dưới `min.insync.replicas` | `NOT_ENOUGH_REPLICAS` | `kafka-topics --describe --under-min-isr-partitions` |
| Bộ đệm đầy | `send()` chặn rồi lỗi | Metric `buffer-available-bytes`, broker chậm hoặc tải vượt khả năng |
| Latency produce tăng | Follower chậm hoặc đĩa bận | Metric broker `RemoteTimeMs` (chờ replica) và `LocalTimeMs` (ghi đĩa) của request Produce |
| Throughput thấp dù còn CPU | Batch nhỏ | Metric `batch-size-avg`, `records-per-request-avg` |

## 10. Lỗi thường gặp

❌ Gọi `send()` rồi bỏ qua kết quả. Lỗi ghi biến mất, dữ liệu "mất" mà không có log nào.

✅ `await` Promise (hoặc xử lý callback), log và có phương án cho record không gửi được (ví dụ [outbox pattern](../03-design-and-architecture/08-kafka-for-microservices.md)).

❌ Tự viết vòng retry gọi lại `send()` khi timeout. Mỗi lần gọi lại là một record **mới** với sequence mới.

✅ Để client retry, chỉnh `delivery.timeout.ms`. Consumer vẫn nên idempotent theo một `eventId`.

❌ `acks=all` nhưng để `min.insync.replicas=1`.

✅ Đặt ở cấp topic hoặc cluster: RF 3, `min.insync.replicas=2`.

❌ Tạo producer mới cho mỗi request HTTP.

✅ Một producer dùng chung cho cả process: batching và idempotence chỉ có ý nghĩa khi producer sống lâu.

## 11. Mini scenario

**Sự kiện click quảng cáo (20 000 event/giây, mất 0,1% chấp nhận được).** `acks=1`, `linger.ms=20`, `compression.type=lz4`. Vì sao không `acks=0`: vẫn muốn biết khi broker từ chối ghi. Lưu ý idempotence phải tắt khi `acks=1`.

**Giao dịch chuyển tiền nội bộ.** RF 3 trên 3 zone, `min.insync.replicas=2`, giữ `acks=all` và idempotence. Mất một broker: vẫn ghi được. Mất hai: ngừng ghi, producer lỗi sau `delivery.timeout.ms`, ứng dụng giữ sự kiện trong bảng outbox.

**Đảo thứ tự khó hiểu.** Một service cũ đặt `enable.idempotence=false`, in-flight 5. Sau đợt mạng chập chờn, `OrderUpdated` nằm trước `OrderCreated` cùng key. Sửa: bật lại idempotence.

## 12. Câu hỏi phỏng vấn

> [!question]- `send()` trả về rồi thì dữ liệu đã an toàn chưa?
> Chưa. Record mới nằm trong bộ đệm. Chỉ khi Promise/Future hoàn thành với `acks=all` và ISR đủ lớn (`min.insync.replicas` từ 2) thì mới chịu được việc mất một broker.

> [!question]- Vì sao consumer không thấy record ngay khi leader vừa ghi?
> Consumer chỉ đọc dưới high watermark. Record phải được cả ISR sao chép trước, để một lần failover không làm "biến mất" record mà consumer đã đọc.

> [!question]- Kafka không fsync thì dựa vào đâu để bền?
> Dựa vào replication trên nhiều máy, nhiều rack. Rủi ro còn lại là nhiều máy mất điện đồng thời. Ép fsync được (`flush.messages`) nhưng trả giá lớn về throughput.

> [!question]- Tăng `linger.ms` có luôn làm tăng latency không?
> Không. Khi tải thấp thì có, tối đa khoảng bằng `linger.ms`. Khi producer đang bão hoà, batch lớn hơn giảm số request và giảm thời gian chờ trong hàng đợi, latency tổng có thể giảm.

## Tham khảo

- [Producer configs](https://kafka.apache.org/44/configuration/producer-configs/)
- [Kafka design: producer, replication, delivery semantics](https://kafka.apache.org/44/design/design/)
- [Confluent JavaScript client: migration từ KafkaJS](https://github.com/confluentinc/confluent-kafka-javascript/blob/master/MIGRATION.md)
- [NestJS: Kafka microservice](https://docs.nestjs.com/microservices/kafka)

---

Bài trước: [Retention và compaction](../01-foundation/11-retention-compaction.md) · Bài sau: [Read path](02-read-path.md)
