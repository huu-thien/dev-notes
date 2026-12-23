---
title: "Producer: ghi dữ liệu vào Kafka"
status: done
---

# Producer: ghi dữ liệu vào Kafka

> [!summary] Tóm tắt 30 giây
> - `send()` chỉ **xếp record vào bộ đệm**. Một luồng nền gom batch và gửi tới leader. Phải chờ kết quả mới biết đã ghi.
> - Partition được chọn theo thứ tự: chỉ định tường minh, rồi hash của **key**, rồi **sticky** khi không có key.
> - Muốn các event của một thực thể đúng thứ tự: dùng key nhất quán.
> - Java client từ 3.0 mặc định `acks=all` và idempotence. Thư viện Node.js **không** mặc định bật idempotence.

## Mục lục

- [1. Một record gồm gì](#1-một-record-gồm-gì)
- [2. Đường đi của send](#2-đường-đi-của-send)
- [3. Chọn partition](#3-chọn-partition)
- [4. Batching](#4-batching)
- [5. acks và retry](#5-acks-và-retry)
- [6. Code TypeScript và NestJS](#6-code-typescript-và-nestjs)
- [7. Thứ tự](#7-thứ-tự)
- [8. Sự cố và cách chẩn đoán](#8-sự-cố-và-cách-chẩn-đoán)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Một record gồm gì

| Field | Ý nghĩa | Ảnh hưởng thực tế |
|---|---|---|
| `topic` | Topic đích | Log nào nhận record |
| `key` (tùy chọn) | Bytes | Chọn partition, nên quyết định thứ tự. Dùng cho compaction |
| `value` | Bytes, `null` là tombstone | Kích thước ảnh hưởng batch và mạng |
| `partition` (tùy chọn) | Ép partition đích | Bỏ qua partitioner. Bạn tự chịu trách nhiệm phân phối đều |
| `headers` | Cặp key/value | Tracing, phân loại. Không ảnh hưởng partition |
| `timestamp` | Mặc định lúc gửi | Retention theo thời gian, tìm offset theo thời điểm, windowing |

Kích thước mặc định bị chặn ở khoảng **1 MiB**: `max.request.size` (producer), `message.max.bytes` (broker), `max.message.bytes` (topic). Vượt ngưỡng nhận `RecordTooLargeException`, và retry không giúp được. File lớn thì lưu ở object storage, gửi đường dẫn.

## 2. Đường đi của send

```mermaid
flowchart TD
    A["send(record)"] --> B["Lấy metadata (có thể block tới max.block.ms)"]
    B --> C["Serialize key và value"]
    C --> D["Partitioner chọn partition"]
    D --> E["Xếp vào batch của partition trong bộ đệm"]
    E --> F["Luồng I/O gửi batch: đầy batch.size hoặc hết linger.ms"]
    F --> G["Leader ghi, chờ replica theo acks"]
    G --> H{"Kết quả"}
    H -- "OK" --> I["Callback hoặc Promise thành công"]
    H -- "Lỗi tạm thời" --> F
    H -- "Lỗi vĩnh viễn hoặc hết delivery.timeout.ms" --> J["Callback hoặc Promise lỗi"]
```

- Bộ đệm có giới hạn `buffer.memory` (32 MiB). Đầy thì `send()` **bị chặn** tới `max.block.ms` (60 giây) rồi ném lỗi. Đây là backpressure của producer.
- Phải **flush hoặc đóng** producer khi tắt ứng dụng, nếu không các record còn trong bộ đệm bị mất.

## 3. Chọn partition

| Trường hợp | Partition |
|---|---|
| Record chỉ định `partition` | Đúng partition đó |
| Có key | `toPositive(murmur2(key)) % số_partition` (Java) |
| Không key | **Sticky**: dồn vào một partition tới khi đủ khoảng `batch.size` byte, rồi đổi |

Kết quả tính được bằng `murmur2` cho topic 6 partition (đã đối chiếu với broker thật):

| Key | Partition (N=6) | Partition (N=8) |
|---|---|---|
| `order-1` | 4 | 6 |
| `order-2` | 3 | 3 |
| `customer-42` | 3 | 1 |

Đổi số partition là `order-1` chuyển chỗ: record mới của nó sang partition 6, record cũ vẫn ở partition 4.

**Sticky partitioner.** Trước 2.4, record không key được chia round-robin từng cái, batch nào cũng nhỏ. Sticky dồn để batch lớn, ít request hơn. Từ 3.3 (KIP-794) nó đổi partition theo **số byte** và mặc định ưu tiên broker phản hồi nhanh (`partitioner.adaptive.partitioning.enable=true`). Đừng kỳ vọng record không key chia đều tuyệt đối trong một khoảng ngắn.

> [!warning] Không phải client nào cũng băm giống nhau
> `librdkafka` thuần (Go của Confluent, Python `confluent-kafka`) mặc định `consistent_random` (CRC32). Java dùng murmur2. API kiểu KafkaJS của `@confluentinc/kafka-javascript` mặc định `murmur2_random`, tương thích Java. Nhiều ngôn ngữ cùng ghi một topic thì phải thống nhất partitioner.

## 4. Batching

Mỗi request có chi phí cố định (mạng, xử lý ở broker, `fsync` của page cache). Gộp nhiều record cùng partition vào một batch chia nhỏ chi phí đó, và nén cả batch hiệu quả hơn nén từng record.

Batch được gửi khi **đầy** (`batch.size`, mặc định 16 KiB) hoặc **hết thời gian chờ** (`linger.ms`, mặc định **5 ms** từ Kafka 4.0, trước đó là 0). Chi tiết cấu hình ở [Cấu hình producer](07-producer-configs-and-delivery-behavior.md).

## 5. acks và retry

| `acks` | Coi là thành công khi | Rủi ro |
|---|---|---|
| `0` | Đã đẩy ra socket | Mất mà không biết |
| `1` | Leader đã ghi | Mất nếu leader chết trước khi follower sao chép |
| `all` / `-1` | Mọi replica trong ISR đã có | Thấp nhất, cần đi cùng `min.insync.replicas` |

Retry gửi lại khi lỗi tạm thời (đổi leader, timeout). Retry là cần thiết để không mất dữ liệu, nhưng nếu lần trước thực ra đã ghi mà mất phản hồi thì sẽ **trùng**. Idempotent producer chặn loại trùng này.

## 6. Code TypeScript và NestJS

Ví dụ dùng API tương thích KafkaJS của `@confluentinc/kafka-javascript` (chưa chạy trong lúc viết bài):

```ts
import { KafkaJS } from '@confluentinc/kafka-javascript';

const kafka = new KafkaJS.Kafka({
  kafkaJS: { clientId: 'order-service', brokers: ['localhost:9092'] },
});

const producer = kafka.producer({
  kafkaJS: { idempotent: true, acks: -1 }, // idempotent mặc định là false
});
await producer.connect();

export async function publishOrderPlaced(order: { id: string; total: number }) {
  // ✅ await để lỗi nổi lên, không nuốt
  const [result] = await producer.send({
    topic: 'order-events',
    messages: [{
      key: order.id,                       // cùng đơn → cùng partition
      value: JSON.stringify({ type: 'order.placed', ...order }),
      headers: { eventId: crypto.randomUUID() },
    }],
  });
  return result; // { topicName, partition, baseOffset, ... }
}

process.on('SIGTERM', async () => {
  await producer.disconnect(); // đẩy hết record đang đệm
  process.exit(0);
});
```

NestJS (`@nestjs/microservices`, `Transport.KAFKA`, dùng thư viện `kafkajs`; chưa chạy):

```ts
@Module({
  imports: [
    ClientsModule.register([{
      name: 'ORDERS',
      transport: Transport.KAFKA,
      options: {
        client: { clientId: 'order', brokers: ['localhost:9092'] },
        producer: { idempotent: true },
      },
    }]),
  ],
  providers: [OrderPublisher],
})
export class OrderModule {}

@Injectable()
export class OrderPublisher implements OnModuleInit {
  constructor(@Inject('ORDERS') private readonly client: ClientKafkaProxy) {}

  async onModuleInit() {
    await this.client.connect();
  }

  async orderPlaced(order: { id: string; total: number }) {
    // emit trả Observable: phải chờ nó, nếu không lỗi bị bỏ qua
    await firstValueFrom(
      this.client.emit('order-events', { key: order.id, value: order }),
    );
  }
}
```

> [!note] KafkaJS
> `kafkajs` gần như không còn được phát triển (bản 2.2.4 từ đầu 2023). NestJS vẫn dùng nó cho transporter Kafka. Khi cần tính năng mới của broker (KIP-848, share group), hãy kiểm tra thư viện trước.

## 7. Thứ tự

Producer quyết định phần lớn khả năng giữ thứ tự:

1. **Key nhất quán** để các event liên quan vào cùng partition.
2. **Idempotence bật** để retry không đảo thứ tự. Không idempotence, `max.in.flight.requests.per.connection > 1` và có retry: batch 1 lỗi, batch 2 thành công, rồi batch 1 gửi lại → 2 đứng trước 1.
3. Ứng dụng phải `send` theo đúng thứ tự. `Promise.all` các bước nghiệp vụ rồi gửi theo thứ tự hoàn thành là đã đảo trước khi tới Kafka.
4. Nhiều instance producer cùng ghi event của một key thì thứ tự là thứ tự **đến broker**, không phải thứ tự nghiệp vụ.

## 8. Sự cố và cách chẩn đoán

| Triệu chứng | Nguyên nhân | Kiểm tra |
|---|---|---|
| `send` treo rồi `TimeoutException` | Không lấy được metadata, sai `advertised.listeners`, topic không tồn tại | Metric `record-error-rate`, thử `kafka-topics --describe` từ cùng mạng |
| `BufferExhaustedException`, `send` chậm | Gửi nhanh hơn broker nhận | `buffer-available-bytes`, `request-latency-avg` |
| `NotEnoughReplicasException` | ISR nhỏ hơn `min.insync.replicas` | `--under-min-isr-partitions` |
| `RecordTooLargeException` | Record hoặc batch vượt ngưỡng | Kích thước payload, `max.message.bytes` |
| `batch-size-avg` rất nhỏ | Traffic thưa, `linger.ms` thấp, quá nhiều partition | Tăng `linger.ms`, xem lại số partition |

## 9. Lỗi thường gặp

| ❌ Sai | Hậu quả | ✅ Cách đúng |
|---|---|---|
| Gọi `send` rồi không chờ, không bắt lỗi | Mất dữ liệu âm thầm | `await`, hoặc callback và xử lý lỗi |
| Tạo producer mới cho mỗi request | Kết nối liên tục, không gom batch | Một producer dùng chung cho cả tiến trình |
| Không đóng producer khi tắt | Mất record trong bộ đệm | Flush/disconnect khi nhận `SIGTERM` |
| Bỏ key vì "đơn giản" | Sai thứ tự khi lên nhiều partition (dev 1 partition không lộ) | Xác định nhu cầu thứ tự ngay từ đầu |
| Tự gán `partition` để "tối ưu" | Lệch tải, vỡ khi tăng partition | Để partitioner làm, trừ khi có lý do rõ |
| Tự retry `send` ở tầng ứng dụng khi timeout | Trùng, idempotence không chặn được | Để client retry, tăng `delivery.timeout.ms`, loại trùng theo `eventId` |

## 10. Tình huống thực tế

**Đơn hàng.** `OrderCreated`, `OrderPaid`, `OrderShipped` cùng key `orderId`, topic 12 partition. Mỗi đơn nằm trọn một partition nên consumer thấy đúng thứ tự mà không cần khóa gì thêm.

**Clickstream.** Không cần thứ tự: không key, `linger.ms=20`, `compression.type=lz4`. Batch lớn, ít request.

**Timeout khi mạng chập chờn.** `PaymentConfirmed` đã ghi nhưng phản hồi bị mất. Producer không idempotent retry, partition có 2 bản. Bật idempotence thì broker nhận ra sequence number đã ghi và chỉ trả ack.

## 11. Câu hỏi phỏng vấn

> [!question]- `send()` trả về rồi thì dữ liệu đã an toàn chưa?
> Chưa. Nó mới nằm trong bộ đệm của client. Chỉ khi callback hoặc Promise thành công (với `acks` phù hợp) mới biết broker đã nhận.

> [!question]- Vì sao sticky partitioner tốt hơn round-robin?
> Round-robin chia mỗi record một nơi nên batch nhỏ. Sticky dồn đủ batch rồi mới đổi: ít request hơn, latency thấp hơn, về dài hạn vẫn đều.

> [!question]- Hai service viết bằng Java và Python ghi cùng key mà vào hai partition khác nhau, vì sao?
> Khác hàm băm: Java dùng murmur2, `librdkafka` mặc định CRC32. Đặt `partitioner=murmur2_random` cho phía librdkafka.

## Tham khảo

- [Producer configs](https://kafka.apache.org/44/configuration/producer-configs/)
- [confluent-kafka-javascript: MIGRATION](https://github.com/confluentinc/confluent-kafka-javascript/blob/master/MIGRATION.md)
- [NestJS: Kafka](https://docs.nestjs.com/microservices/kafka)
- Trước đó: [Broker, Cluster, Replication](03-brokers-clusters-replication.md)
- Tiếp theo: [Consumer](05-consumers.md)
- Đào sâu: [Write path](../02-core-internals/01-write-path.md)
