---
title: "Kafka Streams"
status: done
---

# Kafka Streams

> [!summary] Tóm tắt 30 giây
> - Kafka Streams là **thư viện Java** chạy trong ứng dụng của bạn, không phải cluster riêng.
> - Điểm đáng giá là **xử lý có trạng thái**: state store cục bộ được sao lưu vào **changelog topic** nên phục hồi được.
> - Đơn vị song song là **task**, số task theo **số partition**.
> - `exactly_once_v2` chỉ bao phủ **Kafka đến Kafka**. Gọi API hay ghi DB ngoài vẫn có thể lặp.

## Mục lục

- [1. Khác consumer viết tay ở đâu](#1-khác-consumer-viết-tay-ở-đâu)
- [2. Topology, task, thread](#2-topology-task-thread)
- [3. KStream, KTable, GlobalKTable](#3-kstream-ktable-globalktable)
- [4. State store và changelog](#4-state-store-và-changelog)
- [5. Window và join](#5-window-và-join)
- [6. Ví dụ](#6-ví-dụ)
- [7. Exactly-once](#7-exactly-once)
- [8. Rebalance và phục hồi](#8-rebalance-và-phục-hồi)
- [9. Người dùng Node.js thì sao](#9-người-dùng-nodejs-thì-sao)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Khác consumer viết tay ở đâu

Consumer thường là vòng lặp poll, xử lý, commit. Khi cần **nhớ** (đếm, cộng dồn, join) bạn phải tự lo: lưu state ở đâu, khôi phục sau khi chết, giữ state khớp với offset đã commit. Streams làm sẵn các việc đó.

| Nhu cầu | Công cụ phù hợp |
|---|---|
| Chép dữ liệu, sửa nhẹ từng record | [Connect + SMT](01-kafka-connect.md) |
| Filter, map, gọi service ngoài | Consumer thường |
| Aggregate, join, window trên luồng Kafka, ngôn ngữ JVM | Kafka Streams |
| Như trên, viết bằng SQL | [ksqlDB](04-ksqldb.md) hoặc Flink SQL |
| Nhiều nguồn ngoài Kafka, state rất lớn, xử lý theo event time phức tạp | Apache Flink |

## 2. Topology, task, thread

**Topology** là đồ thị các processor từ topic vào tới topic ra.

```mermaid
flowchart LR
    IN["orders"] --> F["filter"] --> RK["selectKey merchantId"] --> RP["repartition topic"] --> AG["aggregate"] --> OUT["merchant-revenue"]
    AG <--> S["state store"]
    S -.-> CL["changelog topic"]
```

- Đổi key (`selectKey`, `map`, `groupBy`) rồi aggregate hoặc join sẽ tạo **repartition topic** để record cùng key mới về cùng partition. Đây là chi phí mạng và đĩa dễ bị quên. Chỉ cần đổi value thì dùng `mapValues` để không kích hoạt nó.
- Topology được chia thành **task**, mỗi task phụ trách một nhóm partition và state riêng.
- Mỗi instance chạy `num.stream.threads` thread (mặc định 1), task được chia cho thread. Nhiều thread hơn số task thì thread thừa ngồi không.

## 3. KStream, KTable, GlobalKTable

| Kiểu | Ý nghĩa của record | Phân bố state | Ví dụ |
|---|---|---|---|
| `KStream` | Sự kiện độc lập, cộng dồn | | `OrderPlaced` |
| `KTable` | Cập nhật: giá trị mới ghi đè theo key, `null` là xoá | Mỗi instance giữ partition của mình | Trạng thái khách hàng |
| `GlobalKTable` | Như KTable | Mỗi instance giữ **toàn bộ** dữ liệu | Bảng tham chiếu nhỏ, join theo khoá bất kỳ |

Join KStream với KTable yêu cầu **co-partitioning**: cùng số partition, cùng key, cùng cách partition. `GlobalKTable` không cần, đổi lại tốn đĩa trên mọi instance.

## 4. State store và changelog

State store mặc định dùng RocksDB trên đĩa cục bộ. Mỗi thay đổi được ghi thêm vào changelog topic (compacted). Instance khác nhận task sẽ replay changelog để dựng lại. Ý tưởng, viết bằng TypeScript thuần:

```ts
type Order = { merchantId: string; amount: number };
type Change = { key: string; value: number };

const changelog: Change[] = [];
const store = new Map<string, number>();

function process(order: Order): void {
  const total = (store.get(order.merchantId) ?? 0) + order.amount;
  store.set(order.merchantId, total);
  changelog.push({ key: order.merchantId, value: total });
}

[{ merchantId: 'm1', amount: 100 }, { merchantId: 'm2', amount: 50 }, { merchantId: 'm1', amount: 25 }].forEach(process);

// Instance chết: instance khác dựng lại state bằng cách replay changelog
const restored = new Map<string, number>();
for (const c of changelog) restored.set(c.key, c.value);

console.log(changelog.length); // 3
console.log([...restored]); // [ [ 'm1', 125 ], [ 'm2', 50 ] ]
```

Sau compaction, changelog chỉ cần giữ bản mới nhất của mỗi key, nên thời gian phục hồi tỷ lệ với kích thước state chứ không với số sự kiện đã xử lý.

## 5. Window và join

| Window | Hình dạng | Câu hỏi mẫu |
|---|---|---|
| Tumbling | Liền nhau, không chồng | Doanh thu mỗi giờ |
| Hopping | Cỡ cố định, trượt theo bước, chồng nhau | 5 phút gần nhất, cập nhật mỗi phút |
| Sliding | Theo khoảng cách giữa các record | Hơn 3 giao dịch trong 10 giây bất kỳ |
| Session | Đóng khi im lặng quá gap | Phiên hoạt động của user |

Window tính theo **event time** (timestamp của record). Record đến muộn sau **grace period** bị bỏ. API hiện tại buộc chọn rõ: `ofSizeWithNoGrace` hoặc `ofSizeAndGrace`. Join stream-stream luôn cần window.

## 6. Ví dụ

Streams chỉ có cho JVM nên đoạn này là Java (Kafka 4.x). **Chưa chạy**: môi trường kiểm chứng không có Java build.

```java
Properties props = new Properties();
props.put(StreamsConfig.APPLICATION_ID_CONFIG, "merchant-revenue"); // cũng là group.id và tiền tố topic nội bộ
props.put(StreamsConfig.BOOTSTRAP_SERVERS_CONFIG, "localhost:9092");
props.put(StreamsConfig.PROCESSING_GUARANTEE_CONFIG, StreamsConfig.EXACTLY_ONCE_V2);
props.put(StreamsConfig.NUM_STANDBY_REPLICAS_CONFIG, 1);

StreamsBuilder builder = new StreamsBuilder();
builder.stream("orders", Consumed.with(Serdes.String(), Serdes.Long())) // key = merchantId, value = amount
    .groupByKey()
    .windowedBy(TimeWindows.ofSizeAndGrace(Duration.ofHours(1), Duration.ofMinutes(5)))
    .reduce(Long::sum, Materialized.as("revenue-by-hour"))
    .toStream((window, total) -> window.key() + "@" + window.window().startTime())
    .to("merchant-revenue", Produced.with(Serdes.String(), Serdes.Long()));

KafkaStreams streams = new KafkaStreams(builder.build(), props);
Runtime.getRuntime().addShutdownHook(new Thread(streams::close));
streams.start();
```

**Interactive queries** cho phép đọc thẳng state store (`revenue-by-hour`) qua API của chính ứng dụng. Mỗi instance chỉ có phần dữ liệu của mình, nên cần tự chuyển request sang instance đang giữ key.

## 7. Exactly-once

`processing.guarantee=exactly_once_v2` (mặc định là `at_least_once`) gộp ghi output, ghi changelog và commit offset vào một [transaction](../02-core-internals/06-exactly-once-idempotence-transactions.md). Consumer của topic output phải đặt `isolation.level=read_committed`.

Giới hạn: gọi API, ghi database, gửi email trong processor **không** nằm trong transaction. Những việc đó cần idempotency riêng, xem [Retry, DLQ, idempotency](../03-design-and-architecture/07-retry-dlq-idempotency.md).

Từ Kafka 4.4 có thể bật `enable.transactional.statestores` (mặc định `false`): khi crash, ứng dụng EOS bỏ phần ghi chưa commit thay vì dựng lại toàn bộ state từ changelog. Chưa chạy thử.

## 8. Rebalance và phục hồi

- `num.standby.replicas` > 0 giữ bản sao state nóng ở instance khác, failover nhanh hơn, đổi lại thêm đĩa và lưu lượng.
- Giữ state directory trên đĩa bền (StatefulSet + PVC trên Kubernetes) để restart không phải dựng lại.
- Từ Kafka 4.2, **Streams rebalance protocol** (`group.protocol=streams`, KIP-1071) đã production-ready cho phần tính năng cốt lõi: broker điều phối việc chia task. Mặc định client vẫn là `classic`. Kiểm tra danh sách tính năng được hỗ trợ trước khi chuyển; tài liệu nâng cấp khuyên không migrate từ classic ở 4.2.0 do một lỗi đã sửa ở 4.2.1.
- Cập nhật topology (thêm bước có state) có thể đổi tên tự sinh của store và topic nội bộ, làm mất liên kết với dữ liệu cũ. Đặt tên tường minh cho store và repartition. Công cụ `kafka-streams-application-reset` dùng khi muốn xử lý lại từ đầu.

## 9. Người dùng Node.js thì sao

Không có Kafka Streams chính thức cho Node.js. Các lựa chọn thực tế:

- Viết một service Streams bằng JVM, NestJS chỉ consume topic kết quả.
- Dùng [ksqlDB](04-ksqldb.md) hoặc Flink SQL.
- State đơn giản thì lưu trong database, cập nhật idempotent trong consumer. Tự dựng state trong RAM của consumer mà không có changelog là mất dữ liệu khi rebalance.

## 10. Lỗi thường gặp

❌ Dùng Streams chỉ để đổi tên field.
✅ SMT hoặc consumer thường.

❌ Join hai topic khác số partition rồi thắc mắc vì sao lỗi hoặc thiếu kết quả.
✅ Đảm bảo co-partitioning, hoặc dùng GlobalKTable cho bảng nhỏ.

❌ Không tính đĩa cho state và topic nội bộ.
✅ Tính cả changelog, repartition và standby vào [capacity planning](../05-operations/01-capacity-planning.md).

❌ Tin EOS bảo vệ cả lời gọi thanh toán trong `foreach`.
✅ Gửi idempotency key cho hệ thống ngoài.

❌ Chạy 10 instance cho topic 6 partition.
✅ Chỉ 6 task có việc (với một sub-topology). Tăng partition từ đầu nếu cần scale.

❌ Kết quả window "thiếu" record.
✅ Kiểm tra timestamp và grace period trước khi nghi code.

## 11. Câu hỏi phỏng vấn

> [!question]- Kafka Streams khác consumer viết tay ở điểm cốt lõi nào?
> Quản lý state: store cục bộ, changelog để phục hồi, phân task và chuyển state khi rebalance, window và join theo event time, transaction.

> [!question]- KStream và KTable khác nhau thế nào?
> KStream coi mỗi record là một sự kiện. KTable coi record là bản cập nhật của key. Hai record `(a,1)`, `(a,2)`: tổng trên stream là 3, giá trị trên table là 2.

> [!question]- Restart mất 20 phút, làm gì?
> State lớn đang restore từ changelog. Giữ state dir bền, thêm standby replica, kiểm tra changelog có được compact, giảm state (window, retention).

> [!question]- Bật exactly_once_v2 là hết xử lý trùng?
> Chỉ trong phạm vi Kafka. Side effect ngoài Kafka vẫn lặp được.

## Tham khảo

- [Kafka Streams (4.4)](https://kafka.apache.org/44/streams/)
- [Streams upgrade guide](https://kafka.apache.org/44/streams/upgrade-guide/)
- [KIP-1071: Streams rebalance protocol](https://cwiki.apache.org/confluence/display/KAFKA/KIP-1071%3A+Streams+Rebalance+Protocol)

---

← [Schema Registry](02-schema-registry.md) · [ksqlDB](04-ksqldb.md) →
