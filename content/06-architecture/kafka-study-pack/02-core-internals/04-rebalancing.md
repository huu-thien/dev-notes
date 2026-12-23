---
title: "Rebalancing: classic, giao thức mới (KIP-848) và share groups"
status: done
---

# Rebalancing: classic, giao thức mới (KIP-848) và share groups

> [!summary] Tóm tắt 30 giây
> - Rebalance là việc **chia lại partition** giữa các consumer của một group.
> - Có hai giao thức. **Classic** (mặc định phía client) tính assignment ở client. **Consumer** (KIP-848, GA từ 4.0) tính ở broker và chỉ động tới phần cần đổi.
> - Bật giao thức mới bằng `group.protocol=consumer`.
> - `session.timeout` phát hiện consumer **chết**. `max.poll.interval.ms` phát hiện consumer **kẹt khi xử lý**.
> - **Share group** (GA từ 4.2) là mô hình khác: nhiều consumer cùng đọc một partition và ack từng record.

## Mục lục

- [1. Khi nào có rebalance](#1-khi-nào-có-rebalance)
- [2. Giao thức classic: eager và cooperative](#2-giao-thức-classic-eager-và-cooperative)
- [3. Giao thức consumer (KIP-848)](#3-giao-thức-consumer-kip-848)
- [4. Phát hiện consumer hỏng](#4-phát-hiện-consumer-hỏng)
- [5. Static membership](#5-static-membership)
- [6. Rebalance storm](#6-rebalance-storm)
- [7. Share groups](#7-share-groups)
- [8. Cấu hình](#8-cấu-hình)
- [9. Tự kiểm chứng](#9-tự-kiểm-chứng)
- [10. Ví dụ TypeScript và NestJS](#10-ví-dụ-typescript-và-nestjs)
- [11. Triệu chứng và cách xử lý](#11-triệu-chứng-và-cách-xử-lý)
- [12. Lỗi thường gặp](#12-lỗi-thường-gặp)
- [13. Mini scenario](#13-mini-scenario)
- [14. Câu hỏi phỏng vấn](#14-câu-hỏi-phỏng-vấn)

## 1. Khi nào có rebalance

- Consumer **vào** group (deploy, scale out).
- Consumer **rời** group (đóng chủ động, hết session, quá `max.poll.interval.ms`).
- Số partition của topic đang subscribe **thay đổi**, hoặc có topic mới khớp regex. Việc này ảnh hưởng **mọi group** đang đọc topic, kể cả của team khác.
- Consumer đổi danh sách subscribe.

**Group coordinator** là broker quản lý một group, chính là leader của partition `__consumer_offsets` mà `group.id` hash vào.

Cái giá của rebalance: thời gian ngừng xử lý, cache và state theo partition phải dựng lại, và record chưa kịp commit bị xử lý lại.

## 2. Giao thức classic: eager và cooperative

Trong classic, coordinator chỉ điều phối: một consumer được chọn làm **group leader** và tự tính assignment.

```mermaid
sequenceDiagram
    participant C1 as Consumer 1 leader
    participant C2 as Consumer 2 mới
    participant GC as Coordinator
    C2->>GC: JoinGroup
    GC-->>C1: rebalance đang diễn ra
    C1->>GC: JoinGroup
    GC-->>C1: danh sách thành viên
    C1->>C1: tính assignment
    C1->>GC: SyncGroup kèm assignment
    C2->>GC: SyncGroup
    GC-->>C1: phần của C1
    GC-->>C2: phần của C2
```

| | Eager | Cooperative (incremental) |
|---|---|---|
| Assignor | `RangeAssignor`, `RoundRobinAssignor`, `StickyAssignor` | `CooperativeStickyAssignor` |
| Trước khi join lại | Trả **toàn bộ** partition | Giữ nguyên, tiếp tục xử lý |
| Ngừng xử lý | Cả group | Chỉ các partition đổi chủ |
| Số vòng | 1 | 2: vòng 1 biết cần thu hồi gì, vòng 2 giao chúng |

> [!warning] Mặc định của Java client vẫn là eager
> `partition.assignment.strategy` mặc định là `[RangeAssignor, CooperativeStickyAssignor]`: group dùng assignor **đầu tiên** mà mọi thành viên hỗ trợ, tức là Range. Danh sách này để nâng cấp lên cooperative bằng một lần rolling restart (bỏ Range ra). librdkafka mặc định `range,roundrobin` và không cho trộn cooperative với eager.

## 3. Giao thức consumer (KIP-848)

Broker tính assignment và điều khiển từng consumer qua **một loại heartbeat** (`ConsumerGroupHeartbeat`). Không còn JoinGroup/SyncGroup, không còn group leader phía client, không còn rào chắn cả group.

```mermaid
sequenceDiagram
    participant C1 as Consumer 1
    participant GC as Coordinator
    participant C2 as Consumer 2 mới
    C2->>GC: Heartbeat: xin vào group
    GC->>GC: tính assignment đích
    GC-->>C1: Heartbeat response: trả partition 2 và 3
    C1->>C1: commit rồi thu hồi 2 và 3, vẫn chạy 0 và 1
    C1->>GC: Heartbeat: đã trả 2 và 3
    GC-->>C2: Heartbeat response: nhận 2 và 3
```

| | Classic | Consumer (KIP-848) |
|---|---|---|
| Ai tính assignment | Group leader (client) | Coordinator (broker) |
| Assignor | `partition.assignment.strategy` | `group.remote.assignor`: `uniform` (mặc định) hoặc `range` |
| Heartbeat và session timeout | Client cấu hình | Broker cấu hình: 5 s và 45 s |
| Đơn vị đồng bộ | Cả group theo generation | Từng member theo member epoch |
| Consumer chậm | Có thể giữ chân cả group | Chỉ ảnh hưởng partition liên quan |

Khi dùng giao thức mới, `session.timeout.ms`, `heartbeat.interval.ms`, `partition.assignment.strategy` và `enforceRebalance()` **không còn dùng được**. Muốn đổi theo group:

```bash
kafka-configs.sh --bootstrap-server localhost:9092 --alter --group billing \
  --add-config consumer.session.timeout.ms=60000
```

**Chuyển đổi không downtime:** rolling restart consumer với `group.protocol=consumer`. Group tự chuyển khi member đầu tiên dùng giao thức mới vào, và quay lại classic khi member mới cuối cùng rời đi. Điều kiện: assignor classic đang dùng không nhúng metadata riêng.

Lộ trình theo tài liệu chính thức (KIP-1274): 5.0 đổi mặc định của `KafkaConsumer` sang `consumer`, 6.0 bỏ classic ở client. Kiểm chứng ở bài này dùng broker 3.8, nơi giao thức mới còn là early access, nên **KIP-848 chưa được chạy**.

## 4. Phát hiện consumer hỏng

| | Session timeout | `max.poll.interval.ms` |
|---|---|---|
| Tín hiệu | Heartbeat từ thread nền | Khoảng cách giữa hai `poll()` |
| Bắt được | Process chết, mất mạng, GC pause rất dài | Process sống nhưng kẹt xử lý |
| Mặc định | 45 s | 5 phút |
| Ai hành động | Coordinator loại member | **Consumer tự rời group** |
| Cách chỉnh | Classic: `session.timeout.ms`. Mới: `group.consumer.session.timeout.ms` | `max.poll.interval.ms`, `max.poll.records` |

Xử lý chậm mà đi tăng session timeout là **sửa nhầm chỗ**: heartbeat vẫn đều, vấn đề nằm ở `poll()`.

Consumer bị loại rồi mới commit sẽ nhận `CommitFailedException` (classic) hoặc lỗi member epoch cũ: phần việc đó đã thuộc consumer khác.

## 5. Static membership

Đặt `group.instance.id` cố định cho mỗi instance (ví dụ tên pod của StatefulSet). Khi instance đóng rồi quay lại **trước khi hết session timeout**, nó lấy lại đúng partition cũ, không ai khác bị rebalance.

Đổi lại: khi instance chết hẳn, partition của nó **đứng yên** cho tới khi hết session timeout. Hai instance trùng `group.instance.id` sẽ đá nhau.

## 6. Rebalance storm

```mermaid
flowchart LR
    A["Xử lý chậm"] --> B["Quá max.poll.interval.ms"]
    B --> C["Consumer rời group, rebalance"]
    C --> D["Ngừng xử lý, lag tăng"]
    D --> E["Partition dồn sang consumer còn lại"]
    E --> A
```

Đây là vòng lặp tự nuôi: thêm consumer không giúp nếu downstream mới là nút thắt, thậm chí mỗi lần thêm lại gây thêm một rebalance. Phá vòng bằng cách giảm việc mỗi lần `poll()`, đặt timeout cho lời gọi ra ngoài, `pause()` partition khi downstream nghẽn, và chuyển sang cooperative hoặc giao thức mới.

## 7. Share groups

Consumer group gắn chặt "một partition, một consumer". **Share group** (KIP-932, early access ở 4.0, preview ở 4.1, **production-ready từ 4.2**) bỏ ràng buộc đó, cho kiểu hàng đợi công việc.

| | Consumer group | Share group |
|---|---|---|
| Một partition được đọc bởi | Đúng 1 member | Nhiều member cùng lúc |
| Số consumer hữu ích | Tối đa số partition | Có thể nhiều hơn số partition |
| Đơn vị tiến độ | Committed offset | Trạng thái từng record |
| Thứ tự | Theo partition | **Không đảm bảo** |
| Record lỗi | Tự xử lý (retry topic, DLQ) | Đếm số lần giao, tự loại, DLQ từ 4.4 |
| Replay | `seek`, reset offset | Đặt lại start offset của share group, không seek theo consumer |
| Client | Mọi ngôn ngữ | Java `KafkaShareConsumer`. Chưa thấy hỗ trợ trong client Node.js |

```mermaid
stateDiagram-v2
    [*] --> Available
    Available --> Acquired: được giao, khoá 30 giây
    Acquired --> Acknowledged: accept
    Acquired --> Available: release hoặc hết khoá
    Acquired --> Archived: reject hoặc hết số lần giao
    Acknowledged --> [*]
    Archived --> [*]
```

| Thao tác của consumer | Nghĩa |
|---|---|
| `ACCEPT` | Xử lý xong |
| `RELEASE` | Trả lại để giao lần nữa |
| `REJECT` | Record hỏng, không giao lại |
| `RENEW` | Xin giữ khoá lâu hơn (từ 4.2) |

| Group config | Mặc định | Nghĩa |
|---|---|---|
| `share.record.lock.duration.ms` | `30000` | Thời gian khoá một record đã giao |
| `share.delivery.count.limit` | `5` | Số lần giao tối đa |
| `share.partition.max.record.locks` | `2000` | Trần record đang khoá trên một partition |
| `share.auto.offset.reset` | `latest` | Điểm bắt đầu của share group mới |
| `share.isolation.level` | `read_uncommitted` | |
| `errors.deadletterqueue.topic.name` | trống | Topic DLQ (cần `share.version=2`, từ 4.4, tên mặc định phải bắt đầu bằng `dlq.`) |

```bash
kafka-share-groups.sh --bootstrap-server localhost:9092 --describe --group thumbnails
```

Cluster dưới 3 broker phải hạ `share.coordinator.state.topic.replication.factor` và `share.coordinator.state.topic.min.isr` xuống 1. Share groups **chưa được chạy** ở đây vì broker kiểm chứng là 3.8.

Share group vẫn là **at-least-once**: hết khoá khi đang xử lý thì record được giao cho consumer khác. Chọn nó khi các việc độc lập với nhau (gửi email, tạo thumbnail). Cần thứ tự theo đơn hàng hay tài khoản thì dùng consumer group.

## 8. Cấu hình

| Config | Mặc định | Đặt sai thì |
|---|---|---|
| `group.protocol` | `classic` | Để classic + Range: mỗi deploy dừng cả group |
| `partition.assignment.strategy` | Range, CooperativeSticky | Trộn assignor không tương thích: không join được |
| `session.timeout.ms` (classic) | `45000` | Thấp: mạng chớp cũng rebalance |
| `heartbeat.interval.ms` (classic) | `3000` | Gần bằng session timeout: lỡ một nhịp là bị loại. Giữ tối đa 1/3 |
| `max.poll.interval.ms` | `300000` | Thấp: storm. Cao: consumer treo lâu mới bị thay |
| `max.poll.records` | `500` | Cao: lô xử lý vượt hạn |
| `group.instance.id` | trống | Trùng nhau: fence lẫn nhau |
| `group.initial.rebalance.delay.ms` (broker, classic) | `3000` | 0: group khởi động rebalance nhiều lần |

## 9. Tự kiểm chứng

Đã chạy trên `cp-kafka:7.8.7`, giao thức classic.

**Cooperative: thêm consumer thứ hai.**

```bash
kafka-console-consumer --bootstrap-server localhost:9092 --topic demo.rb --group demo.g \
  --consumer-property partition.assignment.strategy=org.apache.kafka.clients.consumer.CooperativeStickyAssignor
kafka-consumer-groups --bootstrap-server localhost:9092 --describe --group demo.g --members --verbose
# một member: (0,1,2,3)  -> hai member: (0,1) và (2,3)
```

Log broker cho thấy **hai vòng** (đã rút gọn):

```text
Stabilized group demo.g generation 2 with 2 members
Preparing to rebalance ... (reason: Leader re-joining group during Stable; client reason: need to revoke partitions and re-join)
Stabilized group demo.g generation 3 with 2 members
```

**Static membership: tắt rồi bật lại một member** (`--consumer-property group.instance.id=pod-b`). Trong lúc vắng, group vẫn `Stable`, 2 member. Khi quay lại:

```text
Static member with groupInstanceId=pod-b and unknown member id joins group in Stable state.
Replacing previously mapped member pod-b-... with this groupInstanceId.
```

Không có dòng `Preparing to rebalance` nào.

## 10. Ví dụ TypeScript và NestJS

`@confluentinc/kafka-javascript` (chưa chạy). `group.protocol` là thuộc tính librdkafka nên nằm **ngoài** khối `kafkaJS`:

```ts
import { KafkaJS } from '@confluentinc/kafka-javascript';

const kafka = new KafkaJS.Kafka({ kafkaJS: { brokers: ['localhost:9092'] } });
const consumer = kafka.consumer({
  kafkaJS: { groupId: 'billing' },
  'group.protocol': 'consumer',
  'group.instance.id': process.env.POD_NAME,
  'max.poll.interval.ms': 300_000,
});

await consumer.connect();
await consumer.subscribe({ topics: ['order-events'] });
await consumer.run({
  eachMessage: async ({ message }) => {
    await handle(message.value?.toString() ?? '');
  },
});

process.on('SIGTERM', async () => {
  await consumer.disconnect(); // rời group ngay, không bắt group chờ session timeout
  process.exit(0);
});

declare function handle(payload: string): Promise<void>;
```

NestJS (`Transport.KAFKA`, nền kafkajs, **chỉ có giao thức classic**, chưa chạy):

```ts
const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
  transport: Transport.KAFKA,
  options: {
    client: { brokers: ['localhost:9092'] },
    consumer: { groupId: 'billing', sessionTimeout: 45_000, heartbeatInterval: 3_000 },
  },
});
app.enableShutdownHooks();
```

Nest thêm hậu tố vào group id (`billing-server`). Với kafkajs, handler chạy lâu phải tự gọi heartbeat:

```ts
@EventPattern('report.requested')
async build(@Payload() job: ReportJob, @Ctx() ctx: KafkaContext) {
  const heartbeat = ctx.getHeartbeat();
  for (const part of job.parts) {
    await this.render(part);
    await heartbeat();
  }
}
```

## 11. Triệu chứng và cách xử lý

| Triệu chứng | Nguyên nhân hay gặp | Hướng xử lý |
|---|---|---|
| Throughput tụt theo chu kỳ | Một pod bị OOM-kill lặp lại | Sửa resource limit, xem lịch sử restart |
| Lag tăng cùng số lần rebalance | Xử lý vượt `max.poll.interval.ms` | Giảm `max.poll.records`, timeout downstream |
| Rebalance đúng lúc deploy | Mỗi restart là leave + join | Static membership, cooperative hoặc giao thức mới |
| Duplicate ngay sau rebalance | Partition bị thu hồi khi chưa commit | Commit trong `onPartitionsRevoked`, xử lý idempotent |
| Rebalance dù không ai vào ra | Partition count đổi | Thống nhất quy trình đổi partition |

Tìm lý do trong log coordinator (`reason:`) và metric client `rebalance-rate-per-hour`, `last-rebalance-seconds-ago`.

## 12. Lỗi thường gặp

❌ Tăng `session.timeout.ms` để chữa xử lý chậm. ✅ Giảm lô hoặc tăng `max.poll.interval.ms`.

❌ Dựng state theo partition rồi không dọn khi bị revoke. ✅ Dọn và commit trong callback revoke.

❌ Chạy vòng retry dài (ngủ vài phút) ngay trong handler. ✅ Dùng retry topic hoặc `pause`/`resume`. Xem [Retry, DLQ, idempotency](../03-design-and-architecture/07-retry-dlq-idempotency.md).

❌ Dùng share group cho sự kiện cần thứ tự. ✅ Consumer group với key phù hợp.

## 13. Mini scenario

**Downstream chậm.** Thời gian xử lý một lô tăng từ 2 giây lên 40 giây trong khi `max.poll.interval.ms=30000`. Consumer rời group, partition sang instance khác cũng gọi cùng dịch vụ chậm, rồi nó cũng rời. Sửa cả hai: giảm `max.poll.records`, tăng hạn, và đặt circuit breaker cho dịch vụ.

**Deploy 10 instance.** Mỗi instance restart mất 15 giây, classic + Range: 20 lần rebalance toàn group. Sau khi bật static membership (session 45 giây): không rebalance, mỗi nhóm partition chỉ đứng khoảng 15 giây.

**Team khác tăng partition** từ 6 lên 12. Group analytics rebalance ngay, thứ tự theo key bị đứt tại thời điểm đó. Đổi partition count cần thông báo cho mọi consumer.

## 14. Câu hỏi phỏng vấn

> [!question]- Cooperative và KIP-848 khác nhau thế nào?
> Cooperative vẫn là giao thức classic: client tính assignment, cả group vẫn đi qua các vòng JoinGroup/SyncGroup, chỉ là không trả hết partition. KIP-848 chuyển việc tính sang broker, từng member tự hội tụ qua heartbeat, không có rào chắn toàn group.

> [!question]- Làm sao biết nên chỉnh session timeout hay max.poll.interval.ms?
> Hỏi process còn heartbeat không. Còn mà vẫn bị loại thì là `max.poll.interval.ms`. Chết hoặc đứng hình hoàn toàn mới là session timeout.

> [!question]- Share group có thay được RabbitMQ?
> Nó cho ack từng record, số consumer vượt số partition và giới hạn số lần giao. Không có routing kiểu exchange, priority hay delayed message có sẵn, và không đảm bảo thứ tự. Xem [so sánh](../03-design-and-architecture/09-kafka-vs-rabbitmq-vs-sqs-pulsar.md).

## Tham khảo

- [Consumer rebalance protocol](https://kafka.apache.org/44/operations/consumer-rebalance-protocol/)
- [Group configs](https://kafka.apache.org/44/configuration/group-configs/)
- [Consumer configs](https://kafka.apache.org/44/configuration/consumer-configs/)
- [KIP-1191: DLQ cho share groups](https://cwiki.apache.org/confluence/display/KAFKA/KIP-1191%3A+Dead-letter+queues+for+share+groups)

---

Bài trước: [Replication, ISR, leader election](03-replication-isr-leader-election.md) · Bài sau: [Storage](05-storage-segments-indexes.md)
