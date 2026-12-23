---
title: "Kafka: Topic, Partition, Offset"
status: done
---

# Kafka: Topic, Partition, Offset

> [!summary] Tóm tắt 30 giây
> - **Topic** là tên logic để phân loại event. Dữ liệu thật nằm trong các **partition**.
> - **Partition** là một log chỉ ghi nối đuôi (append-only). Đây là đơn vị của **thứ tự**, **song song** và **replication**.
> - **Offset** là số thứ tự của record **trong một partition**. Định danh đầy đủ là `(topic, partition, offset)`.
> - Cùng **key** thì vào cùng partition, **miễn là số partition không đổi**.

Các giá trị mặc định trong bài đối chiếu theo tài liệu Apache Kafka **4.4**.

## Mục lục

- [1. Bức tranh tổng thể](#1-bức-tranh-tổng-thể)
- [2. Bên trong một record và một partition](#2-bên-trong-một-record-và-một-partition)
- [3. Thử nghiệm](#3-thử-nghiệm)
- [4. Partition được chọn thế nào](#4-partition-được-chọn-thế-nào)
- [5. Thiết kế key](#5-thiết-kế-key)
- [6. Ghi: acks, ISR và độ bền](#6-ghi-acks-isr-và-độ-bền)
- [7. Thứ tự (ordering)](#7-thứ-tự-ordering)
- [8. Offset](#8-offset)
- [9. Consumer group và rebalance](#9-consumer-group-và-rebalance)
- [10. Commit và xử lý lỗi](#10-commit-và-xử-lý-lỗi)
- [11. Retention và compaction](#11-retention-và-compaction)
- [12. Chọn số partition](#12-chọn-số-partition)
- [13. Lệnh CLI thường dùng](#13-lệnh-cli-thường-dùng)
- [14. Sự cố thường gặp](#14-sự-cố-thường-gặp)
- [15. Câu hỏi phỏng vấn](#15-câu-hỏi-phỏng-vấn)

## 1. Bức tranh tổng thể

```mermaid
flowchart LR
    P["Producer"] -- "hash(key) % N" --> T
    subgraph T["Topic order-events (N = 3)"]
        direction TB
        P0["Partition 0 : 0 1 2 3 4 5"]
        P1["Partition 1 : 0 1 2 3"]
        P2["Partition 2 : 0 1 2 3 4 5 6 7"]
    end
    P0 --> C1["Consumer A"]
    P1 --> C1
    P2 --> C2["Consumer B"]
```

| Khái niệm | Là gì |
|---|---|
| **Broker** | Một server Kafka |
| **Cluster** | Nhiều broker; metadata được quản lý bởi **KRaft** controller (Kafka 4.0 đã bỏ ZooKeeper) |
| **Topic** | Tên logic, gồm nhiều partition |
| **Partition** | Log được lưu trên broker, có các bản sao |
| **Producer / Consumer** | Ứng dụng ghi / đọc |
| **Consumer group** | Nhóm consumer chia nhau các partition |

Khác với message queue truyền thống: đọc xong **không xóa** record. Record tồn tại đến khi hết hạn retention, nên nhiều group đọc độc lập và đọc lại được.

## 2. Bên trong một record và một partition

Một record gồm:

| Trường | Ghi chú |
|---|---|
| `key` | Bytes, có thể null. Quyết định partition và dùng cho compaction |
| `value` | Bytes. Kafka không hiểu nội dung: JSON, Avro, Protobuf đều được |
| `headers` | Cặp key/value phụ, ví dụ `traceId`, `eventType` |
| `timestamp` | Lúc producer tạo (mặc định) hoặc lúc broker ghi |
| `offset` | Broker gán khi ghi |

Trên đĩa, mỗi partition là một thư mục chia thành nhiều **segment**:

```text
order-events-0/
  00000000000000000000.log        ← dữ liệu, từ offset 0
  00000000000000000000.index      ← offset → vị trí byte
  00000000000000000000.timeindex  ← timestamp → offset
  00000000000000524288.log        ← segment mới, tên = offset đầu tiên
```

- Chỉ segment cuối (**active segment**) được ghi.
- Segment đóng khi đạt `segment.bytes` (mặc định 1 GiB) hoặc quá tuổi.
- Retention xóa **cả segment**, không xóa từng record.

Kafka nhanh chủ yếu nhờ: ghi tuần tự, dựa vào **page cache** của hệ điều hành, gom batch (kèm nén), và `sendfile` (zero-copy) khi gửi cho consumer không qua TLS.

## 3. Thử nghiệm

Gửi record với các key khác nhau, đổi số partition và số consumer để quan sát.

```demo
kafka-partition
```

## 4. Partition được chọn thế nào

| Trường hợp | Java client (partitioner mặc định) |
|---|---|
| Chỉ định partition trong record | Dùng đúng partition đó |
| Có key | `toPositive(murmur2(keyBytes)) % numPartitions` |
| Không có key | **Sticky**: dồn vào một partition đến khi đủ khoảng `batch.size` byte rồi đổi, không phải round-robin từng record |

> [!warning] Client khác nhau có thể băm khác nhau
> Java client dùng **murmur2**. `librdkafka` thuần (Go của Confluent, Python `confluent-kafka`, `node-rdkafka`) mặc định dùng **CRC32** (`consistent_random`). Riêng API kiểu KafkaJS của `@confluentinc/kafka-javascript` mặc định `murmur2_random`. Nếu nhiều service viết bằng nhiều ngôn ngữ cùng ghi một topic, đặt `partitioner=murmur2_random` cho phía `librdkafka` để cùng key vào cùng partition.

## 5. Thiết kế key

| Nhu cầu | Key nên chọn | Hệ quả |
|---|---|---|
| Thứ tự theo đơn hàng | `orderId` | Phân bố đều, thứ tự theo từng đơn |
| Thứ tự theo tài khoản (nạp/rút) | `accountId` | Tài khoản lớn có thể thành điểm nóng |
| Chỉ cần throughput (log, click) | Không key | Đều nhất, không đảm bảo thứ tự |
| Multi-tenant | `tenantId:entityId` | Tránh một tenant lớn chiếm một partition |

Key **xấu**: ít giá trị khác nhau (`country`, `status`), vì dữ liệu dồn vào vài partition và thêm partition cũng vô ích.

## 6. Ghi: acks, ISR và độ bền

Mỗi partition có `replication.factor` bản sao: một **leader** nhận đọc/ghi, các **follower** kéo dữ liệu về. **ISR** (in-sync replicas) là tập bản sao đang theo kịp leader.

```mermaid
sequenceDiagram
    participant P as Producer
    participant L as Leader (broker 1)
    participant F1 as Follower (broker 2)
    participant F2 as Follower (broker 3)
    P->>L: produce(batch)
    L->>L: append vào log
    F1->>L: fetch
    F2->>L: fetch
    L-->>F1: batch
    L-->>F2: batch
    F1->>L: fetch kế tiếp (xác nhận đã có)
    F2->>L: fetch kế tiếp
    L-->>P: ack (khi acks=all)
```

| `acks` | Producer chờ | Rủi ro mất dữ liệu |
|---|---|---|
| `0` | Không chờ | Cao |
| `1` | Leader ghi xong | Mất nếu leader chết trước khi follower kịp kéo |
| `all` (mặc định) | Mọi replica trong ISR | Thấp nhất |

`acks=all` chỉ có ý nghĩa đầy đủ khi đi cùng `min.insync.replicas`. Cấu hình phổ biến cho dữ liệu quan trọng:

```properties
replication.factor=3
min.insync.replicas=2                  # mặc định là 1
acks=all
unclean.leader.election.enable=false   # mặc định
```

| Số broker còn sống (RF=3, min ISR=2) | Ghi với `acks=all` |
|---|---|
| 3 | Được |
| 2 | Được |
| 1 | Bị từ chối (`NotEnoughReplicas`): chọn an toàn hơn sẵn sàng |

### Cấu hình producer đáng biết

| Cấu hình | Mặc định | Ý nghĩa |
|---|---|---|
| `enable.idempotence` | `true` | Broker loại bản ghi trùng do retry |
| `linger.ms` | `5` (trước 4.0 là `0`) | Chờ để gom batch |
| `batch.size` | `16384` | Cỡ batch tối đa mỗi partition (byte) |
| `delivery.timeout.ms` | `120000` | Tổng thời gian cho một lần gửi, gồm cả retry |
| `compression.type` | `none` | `lz4` hoặc `zstd` thường đáng bật |

## 7. Thứ tự (ordering)

Kafka chỉ đảm bảo thứ tự **trong một partition**.

```ts
// @confluentinc/kafka-javascript, API kiểu KafkaJS (chưa chạy trong lúc viết bài)
import { KafkaJS } from '@confluentinc/kafka-javascript';

const kafka = new KafkaJS.Kafka({
  kafkaJS: { clientId: 'order-service', brokers: ['localhost:9092'] },
});
const producer = kafka.producer({ kafkaJS: { idempotent: true, acks: -1 } });
await producer.connect();

// ✅ Mọi event của một đơn hàng có cùng key → cùng partition → đúng thứ tự
await producer.send({
  topic: 'order-events',
  messages: [{
    key: order.id,
    value: JSON.stringify(event),
    headers: { eventId: event.id, eventType: event.type },
  }],
});
```

> [!note]
> `kafkajs` (thư viện mà NestJS `Transport.KAFKA` dùng) gần như không còn được phát triển. Code mới gọi Kafka trực tiếp nên cân nhắc `@confluentinc/kafka-javascript`.

Những thứ có thể phá thứ tự:

1. **Tăng số partition**: key chuyển sang partition khác.
2. **Retry khi không bật idempotence** và `max.in.flight.requests.per.connection` > 1. Với idempotence, thứ tự được giữ khi giá trị này không quá 5.
3. **Consumer xử lý song song** các record của cùng một partition (ví dụ `Promise.all` trên cả batch).
4. **Đẩy record lỗi sang retry topic**: record sau được xử lý trước nó.

## 8. Offset

```text
partition 0:
  [ đã bị xóa ][ 120 ... 180 ... 195 ... 200 ]→ ghi tiếp
                 ↑        ↑        ↑      ↑
         log start   committed     HW    LEO
```

| Khái niệm | Ý nghĩa |
|---|---|
| **Log start offset** | Offset cũ nhất còn giữ |
| **Current position** | Offset mà consumer sẽ fetch tiếp (trong bộ nhớ) |
| **Committed offset** | Vị trí group đã ghi nhận: offset của record **kế tiếp** cần đọc |
| **High watermark (HW)** | Ranh giới đã replicate đủ; consumer chỉ đọc được đến đây |
| **Log end offset (LEO)** | Offset sẽ gán cho record tiếp theo |
| **Consumer lag** | LEO (hoặc HW) trừ committed offset |

Committed offset được lưu trong topic nội bộ `__consumer_offsets`, riêng cho từng cặp (group, partition).

`auto.offset.reset` **chỉ áp dụng khi group chưa có committed offset hợp lệ**:

| Giá trị | Bắt đầu từ |
|---|---|
| `latest` (mặc định) | Record mới; bỏ qua dữ liệu cũ |
| `earliest` | Offset cũ nhất còn lại |
| `none` | Ném lỗi |

> [!warning]
> Với `latest`, khi topic được thêm partition, group có thể **bỏ sót** record đã ghi vào partition mới trước khi consumer nhận partition đó. Dữ liệu quan trọng nên dùng `earliest`.

## 9. Consumer group và rebalance

- Mỗi partition được giao cho **đúng một** consumer trong group.
- Một consumer có thể giữ nhiều partition.
- Consumer dư hơn số partition sẽ **ngồi không**.
- Nhiều group đọc cùng topic thì độc lập với nhau.

```mermaid
flowchart LR
    T["order-events<br/>P0 P1 P2"] --> G1
    T --> G2
    subgraph G1["group: billing"]
        a["c1: P0, P1"]
        b["c2: P2"]
    end
    subgraph G2["group: analytics"]
        c["c1: P0, P1, P2"]
    end
```

**Rebalance** là chia lại partition, xảy ra khi consumer vào/rời group, bị coi là chết, hoặc số partition đổi.

| Cơ chế | Hành vi |
|---|---|
| Eager (classic) | Mọi consumer trả hết partition rồi nhận lại: cả group dừng |
| Cooperative (classic) | Chỉ thu hồi partition cần chuyển |
| Giao thức mới (KIP-848, GA từ 4.0) | Broker điều phối, rebalance tăng dần; bật bằng `group.protocol=consumer` (mặc định vẫn là `classic`) |

Ba cấu hình quyết định consumer có bị đá khỏi group không:

| Cấu hình | Mặc định | Ý nghĩa |
|---|---|---|
| `heartbeat.interval.ms` | 3000 | Nhịp báo còn sống (giao thức classic) |
| `session.timeout.ms` | 45000 | Không có heartbeat quá lâu → coi là chết (classic) |
| `max.poll.interval.ms` | 300000 | Hai lần `poll()` cách nhau quá lâu → bị coi là kẹt |

Với `group.protocol=consumer`, heartbeat và session timeout do **broker** cấu hình.

> [!tip] Xử lý chậm gây rebalance liên tục
> Nếu một lô `max.poll.records` (mặc định 500) record xử lý lâu hơn `max.poll.interval.ms`, hãy giảm số record mỗi lần, tăng timeout, hoặc làm việc xử lý nhanh hơn.

## 10. Commit và xử lý lỗi

| Cách làm | Nếu crash giữa chừng | Đảm bảo |
|---|---|---|
| Commit **trước** khi xử lý | Record bị bỏ qua | at-most-once |
| Commit **sau** khi xử lý | Record được xử lý lại | at-least-once (phổ biến) |
| Transaction Kafka (đọc → xử lý → ghi Kafka) | Kết quả và offset commit cùng nhau | exactly-once **trong phạm vi Kafka** |

`enable.auto.commit=true` (mặc định) commit định kỳ mỗi 5 giây; nếu bạn xử lý bất đồng bộ ngoài vòng poll thì có thể commit record chưa xong.

```ts
const consumer = kafka.consumer({
  kafkaJS: { groupId: 'billing', fromBeginning: true, autoCommit: false },
});
await consumer.connect();
await consumer.subscribe({ topics: ['order-events'] });

await consumer.run({
  eachMessage: async ({ topic, partition, message }) => {
    try {
      await handleWithRetry(message);           // retry ngắn, có backoff
    } catch (err) {
      await producer.send({                     // hết lượt → dead letter
        topic: `${topic}.DLQ`,
        messages: [{
          key: message.key,
          value: message.value,
          headers: { ...message.headers, error: String(err) },
        }],
      });
    }
    await consumer.commitOffsets([
      { topic, partition, offset: (BigInt(message.offset) + 1n).toString() }, // record KẾ TIẾP
    ]);
  },
});
```

Commit từng record dễ hiểu nhưng tốn một round-trip mỗi record; throughput cao thì commit theo lô.

Vì có thể nhận lại, xử lý phải **idempotent**:

```sql
CREATE TABLE processed_events (event_id uuid PRIMARY KEY);

BEGIN;
INSERT INTO processed_events VALUES ($1) ON CONFLICT DO NOTHING;
-- nếu không có dòng nào được chèn thì đã xử lý rồi: bỏ qua phần dưới
UPDATE accounts SET balance = balance - $2 WHERE id = $3;
COMMIT;
```

### Ghi database và gửi Kafka cùng lúc

```ts
await db.save(order);          // ✅ thành công
await producer.send(event);    // ❌ crash ở đây → database có đơn, Kafka không có event
```

Giải pháp phổ biến là **transactional outbox**: ghi event vào bảng `outbox` trong cùng transaction với dữ liệu, rồi một tiến trình khác (hoặc CDC như Debezium) đẩy sang Kafka.

## 11. Retention và compaction

| `cleanup.policy` | Giữ lại gì | Ví dụ |
|---|---|---|
| `delete` (mặc định) | Theo thời gian `retention.ms` (mặc định 7 ngày) hoặc dung lượng `retention.bytes` | Event, log |
| `compact` | Ít nhất **giá trị mới nhất của mỗi key** | Trạng thái hiện tại: profile, cấu hình |
| `compact,delete` | Cả hai | Trạng thái có hạn |

```text
trước:  0:(u1,A) 1:(u2,B) 2:(u1,C) 3:(u2,null)
sau:                      2:(u1,C) 3:(u2,null)   ← offset giữ nguyên, có khoảng trống
```

Record có value `null` là **tombstone**: đánh dấu xóa key, được giữ một thời gian rồi mới dọn. Compaction chạy nền trên các segment đã đóng, nên vẫn có thể thấy giá trị cũ.

## 12. Chọn số partition

Ước lượng tối thiểu:

```text
số partition ≥ max( T / P , T / C )
T = throughput mục tiêu
P = throughput ghi của một partition
C = throughput xử lý của một consumer
```

Ví dụ: cần 50 MB/s; đo được một partition ghi 20 MB/s, một consumer xử lý 5 MB/s. `max(50/20, 50/5) = 10`, chừa dư thành **12** (chia đều được cho 2, 3, 4, 6 consumer). Số `P` và `C` phải **đo trên hệ thống của bạn**.

| Nhiều partition hơn | Được | Mất |
|---|---|---|
| Consumer | Song song nhiều hơn | |
| Broker | | Nhiều file và metadata, failover lâu hơn |
| Producer | | Nhiều batch nhỏ, tốn bộ nhớ hơn |

> [!warning] Không giảm được số partition
> Kafka chỉ cho **tăng**. Tăng partition làm `hash(key) % N` đổi kết quả. Cần giữ thứ tự tuyệt đối thì tạo topic mới rồi chuyển dữ liệu sang.

## 13. Lệnh CLI thường dùng

```bash
# Tạo topic
kafka-topics.sh --bootstrap-server localhost:9092 --create \
  --topic order-events --partitions 6 --replication-factor 3 \
  --config min.insync.replicas=2

# Xem leader, replica, ISR của từng partition
kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic order-events

# Gửi và đọc kèm key
kafka-console-producer.sh --bootstrap-server localhost:9092 --topic order-events \
  --property parse.key=true --property key.separator=:
kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic order-events \
  --from-beginning --property print.key=true --property print.partition=true

# Xem lag của group
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group billing

# Đọc lại từ đầu (phải dừng hết consumer của group; bỏ --execute để xem trước)
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group billing \
  --topic order-events --reset-offsets --to-earliest --execute
```

Chạy thử một broker ở máy local:

```bash
docker run -d --name kafka -p 9092:9092 apache/kafka:latest
```

Broker đơn này chỉ dùng được `--replication-factor 1` và các script nằm trong `/opt/kafka/bin/`.

## 14. Sự cố thường gặp

| Triệu chứng | Nguyên nhân hay gặp | Kiểm tra và xử lý |
|---|---|---|
| Lag tăng đều | Consumer chậm hơn producer | Thêm consumer (≤ số partition), tối ưu xử lý, ghi database theo lô |
| Lag chỉ ở một partition | Hot key hoặc một record lỗi bị retry mãi | Xem phân bố key; đưa record lỗi sang DLQ |
| Rebalance liên tục | Vượt `max.poll.interval.ms`, GC pause, deploy liên tục | Giảm `max.poll.records`, dùng static membership (`group.instance.id`) |
| Xử lý trùng | Commit sau xử lý và bị rebalance/crash | Làm xử lý idempotent |
| Mất record | Commit trước khi xử lý xong; `acks=1`; retention hết trước khi đọc | Xem lại commit, `acks`, retention và lag |

### Hiểu lầm thường gặp

| Hiểu lầm | Thực tế |
|---|---|
| Offset là ID toàn cục | Chỉ có nghĩa cùng với topic và partition |
| Offset luôn liên tục | Có khoảng trống do compaction hoặc marker của transaction |
| Partition là bản sao | Partition là **chia** dữ liệu; replica mới là **sao chép** |
| Thêm consumer luôn nhanh hơn | Vượt số partition thì consumer ngồi không |

> [!note] Share group (Queues for Kafka)
> Giới hạn "mỗi partition một consumer" áp dụng cho **consumer group**. **Share group** (KIP-932, sẵn sàng cho production từ **4.2**) cho nhiều consumer cùng nhận record của một partition và xác nhận từng record, đổi lại không còn đảm bảo thứ tự. Kiểm tra phiên bản broker và client trước khi dùng.

## 15. Câu hỏi phỏng vấn

> [!question]- Vì sao partition quan trọng?
> Vì nó đồng thời là đơn vị của thứ tự, của song song hóa và của lưu trữ/replication. Chọn key và số partition là quyết định cả ba.

> [!question]- `acks=all` đã đủ để không mất dữ liệu chưa?
> Chưa. Nếu `min.insync.replicas=1` và ISR chỉ còn leader, `all` chỉ là một bản. Cần RF=3, `min.insync.replicas=2`, và phía consumer chỉ commit sau khi xử lý xong.

> [!question]- Một key chiếm 80% traffic thì sao?
> Đó là **hot partition**: thêm consumer không giúp được. Hướng xử lý: chọn key mịn hơn (ví dụ `tenantId:orderId`) nếu chỉ cần thứ tự ở mức đơn hàng, hoặc tách key nóng ra topic riêng.

> [!question]- Kafka có exactly-once không?
> Có, trong phạm vi đọc từ Kafka rồi ghi vào Kafka nhờ idempotent producer và transaction (consumer đặt `isolation.level=read_committed`). Khi có side effect bên ngoài như database hay email, bạn vẫn phải tự làm idempotent.

> [!question]- Khi nào không nên dùng Kafka?
> Khi cần request/response tức thời, cần định tuyến phức tạp hoặc hẹn giờ từng message, hoặc lượng việc nhỏ mà chi phí vận hành cluster không đáng. Queue trong database, RabbitMQ hay SQS có thể hợp hơn.

## Tham khảo

- [Apache Kafka documentation](https://kafka.apache.org/documentation/)
- [Producer configs](https://kafka.apache.org/44/configuration/producer-configs/) · [Consumer configs](https://kafka.apache.org/44/configuration/consumer-configs/)
- Trước đó: [Event và Event Streaming](01-events-and-event-streaming.md)
- Tiếp theo: [Broker, Cluster, Replication](03-brokers-clusters-replication.md)
- Thuật ngữ: [Glossary](../99-glossary.md)
