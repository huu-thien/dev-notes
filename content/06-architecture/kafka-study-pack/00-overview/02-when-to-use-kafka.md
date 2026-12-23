---
title: "Khi nào nên dùng Kafka?"
status: done
---

# Khi nào nên dùng Kafka?

> [!summary] Tóm tắt 30 giây
> - Dấu hiệu mạnh nhất: **nhiều bên độc lập** cần cùng dữ liệu, **tốc độ khác nhau**, và/hoặc cần **replay**.
> - Sáu nhóm bài toán hợp: event-driven, decoupling quy mô lớn, audit/event log, stream processing, CDC và data pipeline, fan-out có replay.
> - Đúng bài toán vẫn phải trả giá: vận hành cluster, thiết kế partition, quản lý schema.

## Mục lục

- [1. Dấu hiệu hệ thống cần Kafka](#1-dấu-hiệu-hệ-thống-cần-kafka)
- [2. Sáu nhóm use case](#2-sáu-nhóm-use-case)
- [3. Cái giá theo từng use case](#3-cái-giá-theo-từng-use-case)
- [4. Ví dụ: tracking hành vi người dùng](#4-ví-dụ-tracking-hành-vi-người-dùng)
- [5. Lỗi khi đánh giá](#5-lỗi-khi-đánh-giá)
- [6. Mini scenario](#6-mini-scenario)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Dấu hiệu hệ thống cần Kafka

Càng nhiều câu trả lời "có", Kafka càng đáng cân nhắc:

- Có **nhiều hơn một bên độc lập** cần biết cùng một sự kiện?
- Các bên tiêu thụ có **tốc độ khác nhau nhiều** (real-time và batch hằng ngày)?
- Có khả năng **thêm bên đọc mới** mà không muốn sửa producer?
- Cần **đọc lại dữ liệu cũ** để dựng lại state, sửa bug, nạp hệ thống mới?
- Cần **lịch sử** "điều gì đã xảy ra, theo thứ tự nào"?
- Throughput từ hàng nghìn event mỗi giây trở lên, để scale ngang có ý nghĩa?

```mermaid
flowchart TD
    A{"Nhiều bên đọc độc lập hoặc cần replay?"}
    A -- "Có" --> B{"Có người vận hành hoặc dùng được Kafka managed?"}
    A -- "Không" --> C{"Throughput vượt sức queue hay database?"}
    C -- "Có" --> B
    C -- "Không" --> D["Chọn giải pháp đơn giản hơn"]
    B -- "Có" --> E["Kafka là ứng viên tốt"]
    B -- "Không" --> D
```

Throughput không phải điều kiện bắt buộc: một hệ thống vài chục event mỗi giây vẫn có thể cần Kafka vì replay và CDC. Ngược lại, throughput cao mà chỉ có một bên đọc thì vẫn có lựa chọn khác.

## 2. Sáu nhóm use case

### 2.1 Event-driven architecture

Service publish `OrderCreated`, `PaymentFailed`. Service khác tự nghe và phản ứng. **Producer không biết consumer nào tồn tại**, nên thêm bớt service không phải sửa nơi phát sự kiện. Xem [Kafka cho microservices](../03-design-and-architecture/08-kafka-for-microservices.md).

### 2.2 Decoupling bất đồng bộ quy mô lớn

Nhiều consumer độc lập, throughput lớn, vẫn cần thứ tự theo entity. Mỗi group scale ngang bằng cách thêm instance (tối đa bằng số partition).

### 2.3 Audit log và event sourcing

Log bất biến, có thứ tự, giữ lịch sử thay đổi. Lưu ý giới hạn: Kafka không query được theo key và không có optimistic concurrency theo aggregate, nên **event store** chính của event sourcing thường vẫn là database, Kafka lo phần phân phối.

### 2.4 Stream processing

Tính tổng chạy, phát hiện bất thường, join các stream. [Kafka Streams](../04-ecosystem/03-kafka-streams.md) và [ksqlDB](../04-ecosystem/04-ksqldb.md) lo state và offset thay bạn.

### 2.5 CDC và data pipeline

Đọc thay đổi từ transaction log của database ([Debezium](../04-ecosystem/05-debezium-cdc.md)) rồi đẩy tới search index, warehouse, cache bằng [Kafka Connect](../04-ecosystem/01-kafka-connect.md). Các đích không phải tự poll database.

### 2.6 Fan-out kèm replay

Cùng một luồng cho nhiều hệ thống đọc ở tốc độ khác nhau, hệ thống mới sau này cần "bắt kịp" lịch sử.

> [!note] Task queue cần scale worker
> Trước đây đây là điểm yếu: số consumer bị chặn bởi số partition. **Share group** (production từ 4.2) cho phép nhiều consumer hơn partition, ack từng record, có đếm số lần giao lại, và từ 4.4 có DLQ. Nếu bạn **đã** vận hành Kafka, có thể dùng nó thay vì dựng thêm một broker thứ hai. Đó chưa phải lý do đủ mạnh để dựng Kafka chỉ cho task queue.

## 3. Cái giá theo từng use case

| Use case | Vì sao Kafka hợp | Cái giá |
|---|---|---|
| Event-driven | Hai đầu không phụ thuộc nhau | Phải giữ [schema](../03-design-and-architecture/04-schema-design-avro-protobuf-json.md) tương thích lâu dài, lần theo luồng khó hơn gọi trực tiếp |
| Decoupling quy mô lớn | Scale bằng partition và group | Phải tránh hot partition, xử lý trùng phải idempotent |
| Audit / event log | Bất biến, có thứ tự | Retention dài tốn storage, dữ liệu cá nhân khó xoá riêng lẻ |
| Stream processing | Xử lý liên tục thay vì batch | Thêm state store, changelog topic, vận hành ứng dụng stateful |
| CDC / pipeline | Một nguồn, nhiều đích | Vận hành Connect và connector, schema đổi theo database |
| Fan-out + replay | Group độc lập, đọc lại được | Consumer phải chịu được việc xử lý lại |

## 4. Ví dụ: tracking hành vi người dùng

**Đề:** 10 triệu người dùng hoạt động mỗi ngày. Cần dashboard real-time, pipeline ML chạy đêm, và hệ thống gửi thông báo gần real-time.

**Ước lượng** (giả định 50 event mỗi người mỗi ngày, 1 KB mỗi event, đỉnh gấp 3 trung bình):

```ts
const events = 10_000_000 * 50;            // 500 triệu event/ngày
const avgPerSec = events / 86_400;
const peakMBps = (avgPerSec * 3 * 1024) / 1024 / 1024;
const storageTB = (events * 1024 * 7 * 3) / 1024 ** 4; // 7 ngày, RF=3, chưa nén
console.log(Math.round(avgPerSec), peakMBps.toFixed(1), storageTB.toFixed(1));
// 5787 17.0 9.8
```

**Thiết kế:**

- Một topic `user-activity-events`, key là `user_id` để event của một người giữ đúng thứ tự.
- Ba consumer group: `dashboard`, `ml-export`, `notification`.
- Retention đủ dài để job đêm trễ vẫn không mất (ví dụ 7 ngày).
- Bật nén (`lz4` hoặc `zstd`) ở producer để giảm network và disk.

**Trade-off nên nói ra:** đỉnh 17 MB/s không lớn với Kafka, số partition quyết định bởi **tốc độ consumer** chứ không phải broker. Kafka chỉ vận chuyển và lưu event, logic nghiệp vụ nằm ở từng consumer. Xem [Capacity planning](../05-operations/01-capacity-planning.md).

## 5. Lỗi khi đánh giá

| ❌ Sai | Hậu quả | ✅ Nên làm |
|---|---|---|
| Chọn vì "công ty lớn đều dùng" | Công cụ không khớp bài toán | Viết ra yêu cầu rồi mới chọn |
| Chỉ nhìn throughput | Dựng Kafka cho một producer một consumer | Đếm số bên đọc độc lập, hỏi về replay |
| Không hỏi "có cần replay không" | Đặt retention sai từ đầu, mất dữ liệu cần dùng lại | Chốt retention theo độ trễ tối đa và nhu cầu dựng lại |
| Quên chuyện consumer xử lý lại | Gửi email hai lần khi replay | Thiết kế [idempotent](../03-design-and-architecture/07-retry-dlq-idempotency.md) ngay từ đầu |

## 6. Mini scenario

**E-commerce.** `orders`, `billing`, `inventory`, `shipping`, `notification`. `orders` publish `order-events`, bốn service còn lại là bốn group. Sau này thêm `analytics`: thêm một group, không đổi gì ở `orders`.

**CDC.** PostgreSQL cần đồng bộ sang Elasticsearch và data warehouse. Hai job poll database vừa trễ vừa tốn tải. Debezium đọc WAL, đẩy vào Kafka, hai sink connector đẩy tiếp.

**Phát hiện gian lận.** Topic `transactions` key theo số thẻ đã băm. Một ứng dụng Kafka Streams đếm giao dịch theo time window, phát cảnh báo sang `fraud-alerts`. Ví dụ luật: 5 giao dịch trong 1 phút ở nhiều địa điểm.

## 7. Câu hỏi phỏng vấn

> [!question]- Khi nào bạn chọn Kafka thay vì RabbitMQ?
> Khi nhiều hệ thống cần cùng dữ liệu một cách độc lập, cần replay, throughput lớn, hoặc dữ liệu là nguồn cho stream processing và CDC. RabbitMQ hợp hơn khi cần routing linh hoạt qua exchange, priority, delay, hoặc task queue thuần. Xem [bảng so sánh](../03-design-and-architecture/09-kafka-vs-rabbitmq-vs-sqs-pulsar.md).

> [!question]- Thiết kế hệ thống tracking cho 10 triệu người dùng, Kafka nằm ở đâu?
> Nêu loại bài toán trước (fan-out, nhiều tốc độ, cần replay), ước lượng throughput và storage, chọn key theo `user_id`, ba group, retention, rồi nói trade-off: partition tính theo consumer, xử lý phải idempotent, cần giám sát lag. Chỉ vẽ sơ đồ có hộp "Kafka" ở giữa là chưa đủ.

> [!question]- Kafka có thay được database không?
> Không cho truy vấn nghiệp vụ. Kafka đọc theo offset, không query theo điều kiện, không có index theo key. Compacted topic giữ giá trị mới nhất theo key nhưng muốn tra cứu phải nạp vào một store khác.

## Tham khảo

- [Kafka: Use cases](https://kafka.apache.org/uses)
- [Kafka Documentation: Design](https://kafka.apache.org/documentation/#design)

---

← [Kafka là gì](01-what-is-kafka.md) | Bài sau: [Khi nào không nên dùng](03-when-not-to-use-kafka.md) →
