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

Mỗi partition có trục offset riêng bắt đầu từ 0. Offset 3 của partition 0 và offset 3 của partition 1 là hai record khác nhau.

## 2. Thử nghiệm

Gửi record với các key khác nhau, đổi số partition và số consumer để quan sát.

```demo
kafka-partition
```

## 3. Partition được chọn thế nào

| Trường hợp | Java client (partitioner mặc định) |
|---|---|
| Chỉ định partition trong record | Dùng đúng partition đó |
| Có key | `toPositive(murmur2(keyBytes)) % numPartitions` |
| Không có key | **Sticky**: dồn vào một partition đến khi đủ khoảng `batch.size` byte rồi đổi, không phải round-robin từng record |

> [!warning] Client khác nhau có thể băm khác nhau
> Java client dùng **murmur2**. Thư viện dựa trên `librdkafka` (Go của Confluent, Python `confluent-kafka`, `node-rdkafka`) mặc định dùng **CRC32** (`consistent_random`). Nếu nhiều service viết bằng nhiều ngôn ngữ cùng ghi một topic, đặt `partitioner=murmur2_random` cho phía `librdkafka` để cùng key vào cùng partition.

## 4. Thứ tự (ordering)

Kafka chỉ đảm bảo thứ tự **trong một partition**.

```ts
// ✅ Mọi event của một đơn hàng có cùng key → cùng partition → đúng thứ tự
await producer.send({
  topic: 'order-events',
  messages: [{ key: order.id, value: JSON.stringify(event) }],
});
```

Để thứ tự không bị đảo khi producer retry, bật **idempotent producer** (`enable.idempotence=true`, mặc định trong Java client từ 3.0) với `max.in.flight.requests.per.connection` không quá 5.

## 5. Offset và consumer group

| Khái niệm | Ý nghĩa |
|---|---|
| **Log start offset** | Offset cũ nhất còn giữ (dữ liệu trước đó đã bị xóa theo retention) |
| **Committed offset** | Vị trí group đã ghi nhận, là offset của record **kế tiếp** cần đọc |
| **High watermark** | Ranh giới dữ liệu đã được replicate đủ; consumer chỉ đọc được đến đây |
| **Log end offset** | Offset sẽ gán cho record tiếp theo |
| **Consumer lag** | Log end offset trừ committed offset (xấp xỉ số record còn tồn) |

Committed offset được lưu trong topic nội bộ `__consumer_offsets`, riêng cho từng group. Đọc record **không xóa** nó: group khác vẫn đọc lại được.

```mermaid
sequenceDiagram
    participant C as Consumer
    participant K as Broker
    C->>K: poll()
    K-->>C: record offset 5, 6, 7
    C->>C: xử lý
    C->>K: commit offset 8
    Note over C,K: Crash trước khi commit → đọc lại từ 5 (at-least-once)
```

> [!tip]
> Vì có thể đọc lại, logic xử lý nên **idempotent**, ví dụ lưu `eventId` với ràng buộc `UNIQUE`.

## 6. Chọn số partition

Ước lượng tối thiểu:

```text
số partition ≥ max( T / P , T / C )
T = throughput mục tiêu
P = throughput ghi của một partition
C = throughput xử lý của một consumer
```

Ví dụ: cần 50 MB/s, mỗi consumer xử lý 5 MB/s thì cần ít nhất 10 partition, nên chừa dư (ví dụ 12).

| Nhiều partition | Được | Mất |
|---|---|---|
| Song song | Nhiều consumer cùng làm việc | |
| Vận hành | | Nhiều file và metadata, failover lâu hơn |
| Producer | | Nhiều batch nhỏ, tốn bộ nhớ hơn |

> [!warning] Không giảm được số partition
> Kafka chỉ cho **tăng**. Tăng partition làm `hash(key) % N` đổi kết quả: record mới của một key có thể sang partition khác, thứ tự giữa record cũ và mới không còn được đảm bảo.

## 7. Hiểu lầm thường gặp

| Hiểu lầm | Thực tế |
|---|---|
| Offset là ID toàn cục | Chỉ có nghĩa cùng với topic và partition |
| Offset luôn liên tục | Có thể có khoảng trống do **compaction** hoặc marker của transaction |
| Partition là bản sao | Partition là **chia** dữ liệu; replica mới là **sao chép** |
| Thêm consumer luôn nhanh hơn | Trong một consumer group, consumer dư hơn số partition sẽ **ngồi không** |

> [!note] Share group (Queues for Kafka)
> Giới hạn "mỗi partition một consumer" áp dụng cho **consumer group**. Các bản Kafka 4.x bổ sung **share group** (KIP-932), cho nhiều consumer cùng nhận record của một partition, đổi lại không còn đảm bảo thứ tự. Kiểm tra phiên bản broker và client trước khi dùng.

## 8. Câu hỏi phỏng vấn

> [!question]- Vì sao partition quan trọng?
> Vì nó đồng thời là đơn vị của thứ tự, của song song hóa và của lưu trữ/replication. Chọn key và số partition là quyết định cả ba.

> [!question]- Một key chiếm 80% traffic thì sao?
> Đó là **hot partition**: thêm consumer không giúp được. Hướng xử lý: chọn key mịn hơn (ví dụ `tenantId:orderId`) nếu chỉ cần thứ tự ở mức đơn hàng, hoặc tách key nóng ra topic riêng.

## Tham khảo

- [Apache Kafka documentation](https://kafka.apache.org/documentation/)
- Tiếp theo: [Brokers, Clusters, Replication](03-brokers-clusters-replication.md)
- Trước đó: [Events và Event Streaming](01-events-and-event-streaming.md)
