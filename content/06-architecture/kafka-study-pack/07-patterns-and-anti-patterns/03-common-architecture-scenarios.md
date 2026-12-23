---
title: "Kịch bản kiến trúc thường gặp"
status: done
---

# Kịch bản kiến trúc thường gặp

> [!summary] Tóm tắt 30 giây
> Mỗi kịch bản đọc theo cùng khung: yêu cầu, pattern, anti-pattern dễ mắc, quyết định phải chốt, thứ cần theo dõi. Chốt danh sách theo dõi **trước** khi go-live.

## Mục lục

- [1. Backbone event-driven giữa microservices](#1-backbone-event-driven-giữa-microservices)
- [2. Đồng bộ dữ liệu bằng CDC](#2-đồng-bộ-dữ-liệu-bằng-cdc)
- [3. Đồng bộ search index](#3-đồng-bộ-search-index)
- [4. Đổ event vào data lake](#4-đổ-event-vào-data-lake)
- [5. Fan-out thông báo](#5-fan-out-thông-báo)
- [6. Thanh toán cần thứ tự theo entity](#6-thanh-toán-cần-thứ-tự-theo-entity)
- [7. Pipeline enrichment](#7-pipeline-enrichment)
- [8. Thiết kế mẫu: đặt hàng](#8-thiết-kế-mẫu-đặt-hàng)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Backbone event-driven giữa microservices

| Mục | Nội dung |
|---|---|
| Yêu cầu | Service biết chuyện xảy ra ở service khác mà không gọi trực tiếp |
| Pattern | Integration event (`OrderPlaced`), outbox, state transfer vừa đủ, schema compatibility |
| Tránh | Topic `events`, ép request/response qua Kafka, topic không owner |
| Phải chốt | Topic theo domain nào, key, compatibility mode, choreography hay orchestration |
| Theo dõi | Lỗi schema, lag theo từng service, rebalance |

## 2. Đồng bộ dữ liệu bằng CDC

| Mục | Nội dung |
|---|---|
| Yêu cầu | Đưa thay đổi từ database sang hệ khác mà không sửa ứng dụng nguồn |
| Pattern | [Debezium](../04-ecosystem/05-debezium-cdc.md), upsert theo primary key, xử lý delete |
| Tránh | Công khai row change làm API, snapshot lớn giờ cao điểm, downstream chỉ append |
| Phải chốt | Snapshot mode, quy trình đổi DDL, `REPLICA IDENTITY`, giới hạn WAL của slot |
| Theo dõi | Task `FAILED`, độ trễ so với nguồn, WAL bị giữ, lỗi schema |

## 3. Đồng bộ search index

```mermaid
flowchart LR
    DB[("PostgreSQL")] --> DZ["Debezium"] --> K["shop.public.products"] --> SINK["Elasticsearch sink"] --> ES[("Search")]
```

| Mục | Nội dung |
|---|---|
| Yêu cầu | Index theo kịp database, không reindex định kỳ |
| Pattern | Document id = primary key (ghi lại nhiều lần vẫn đúng), version chống ghi đè bằng dữ liệu cũ, tombstone xoá document |
| Tránh | Connector không giám sát, nhồi logic vào SMT |
| Phải chốt | Xử lý delete, bản ghi bị index từ chối (DLQ), cách dựng lại index (đọc lại topic compacted vào index mới rồi đổi alias) |
| Theo dõi | Lag của sink, tỷ lệ lỗi ghi, độ trễ từ DB tới lúc tìm được |

## 4. Đổ event vào data lake

| Mục | Nội dung |
|---|---|
| Yêu cầu | Giữ đầy đủ event để phân tích, chấp nhận trễ vài phút |
| Pattern | Sink connector ghi file theo lô (Parquet), consumer group riêng, tiered storage nếu cần replay lâu |
| Tránh | Mỗi record một file, over-partition vì "big data" |
| Phải chốt | Retention, cách phân vùng theo ngày, tiến hoá schema, dữ liệu cá nhân |
| Theo dõi | Lag so với retention (lag vượt retention là mất dữ liệu), số file nhỏ, tăng trưởng dung lượng |

Đọc khối lượng lớn dữ liệu cũ có thể ảnh hưởng page cache của luồng realtime. Đặt quota cho consumer phân tích.

## 5. Fan-out thông báo

```mermaid
flowchart LR
    O["Order service"] --> T["order.events"]
    T --> E["group email"]
    T --> P["group push"]
    T --> S["group sms"]
```

| Mục | Nội dung |
|---|---|
| Yêu cầu | Một sự kiện, nhiều kênh, nguồn không biết có kênh nào |
| Pattern | Mỗi kênh một consumer group, DLQ riêng, khử trùng theo `eventId` và kênh |
| Tránh | Gửi trùng sau restart, một kênh chậm kéo kênh khác (do chung group) |
| Phải chốt | Key (thường `userId`), thông báo quá hạn thì bỏ hay vẫn gửi |
| Theo dõi | Tỷ lệ gửi trùng, DLQ từng kênh, độ trễ tới người dùng |

Nếu mỗi thông báo độc lập và nhà cung cấp chậm, share group (Kafka 4.2+) cho phép số consumer nhiều hơn số partition.

## 6. Thanh toán cần thứ tự theo entity

| Mục | Nội dung |
|---|---|
| Yêu cầu | Trạng thái một tài khoản hay đơn hàng không được xử lý lộn xộn, không trừ tiền hai lần |
| Pattern | Key theo entity, `acks=all` với RF 3 và `min.insync.replicas=2`, idempotent consumer, state machine chỉ nhận chuyển trạng thái hợp lệ, outbox |
| Tránh | Một partition cho tất cả, retry topic làm message sau vượt message đang lỗi |
| Phải chốt | Entity nào cần thứ tự, khi lỗi thì dừng partition hay gạt riêng key đó |
| Theo dõi | Hot partition, event bị state machine từ chối, đối soát định kỳ |

## 7. Pipeline enrichment

| Mục | Nội dung |
|---|---|
| Yêu cầu | Nhiều consumer cần order kèm thông tin khách |
| Pattern | [Streams](../04-ecosystem/03-kafka-streams.md) hoặc [ksqlDB](../04-ecosystem/04-ksqldb.md) join stream với table, ghi derived topic |
| Tránh | Gọi API đồng bộ cho mỗi event, derived topic chỉ có một consumer |
| Phải chốt | Co-partitioning, dữ liệu khách đến muộn thì sao, kích thước state |
| Theo dõi | Lag, thời gian restore state, số record join hụt |

## 8. Thiết kế mẫu: đặt hàng

Yêu cầu giả định: 500 đơn mỗi giây lúc cao điểm, mỗi event khoảng 2 KB, cần xử lý thanh toán, kho, thông báo, phân tích.

```mermaid
sequenceDiagram
    participant U as Client
    participant O as Order service
    participant K as Kafka
    participant P as Payment service
    U->>O: POST /orders
    O->>O: Ghi order và outbox
    O-->>U: 202 Accepted
    O->>K: OrderPlaced (qua CDC)
    K->>P: OrderPlaced
    P->>P: Khử trùng theo eventId
    P->>K: PaymentCompleted hoặc PaymentFailed
    K->>O: Cập nhật trạng thái đơn
```

| Quyết định | Lựa chọn | Lý do |
|---|---|---|
| Topic | `order.events`, `payment.events` | Mỗi topic một owner |
| Key | `orderId` | Thứ tự theo đơn, phân phối đều |
| Partition | 36 | Xem phép tính bên dưới |
| Độ bền | RF 3, `min.insync.replicas=2`, `acks=all` | Không được mất đơn |
| Phản hồi cho client | 202 kèm trạng thái để hỏi lại | Thanh toán là bất đồng bộ |
| Bù trừ | `PaymentFailed` huỷ giữ hàng | Saga kiểu choreography |

**Phép tính partition.** Theo dung lượng: 500 × 2 KB = 1 MB/s, không phải ràng buộc. Theo thời gian xử lý: nếu mỗi lần thanh toán mất 50 ms thì một consumer xử lý tuần tự được 20 đơn mỗi giây, nên cần ít nhất 500 × 0,05 = **25** consumer, tức ít nhất 25 partition. Chọn 36 để có biên. Chỉ nhìn MB/s rồi chọn 12 partition là hệ thống không theo kịp.

Cách khác là xử lý song song nhiều message trong một partition, đổi lại phải tự giữ thứ tự theo key và commit đúng offset.

## 9. Câu hỏi phỏng vấn

> [!question]- Thiết kế fan-out thông báo cho sự kiện đặt hàng.
> Integration event chứ không phải lệnh "gửi email", mỗi kênh một group, key theo user nếu cần thứ tự, khử trùng theo event và kênh, DLQ từng kênh, chính sách cho thông báo quá hạn.

> [!question]- CDC và event-driven khác gì nhau khi thiết kế?
> CDC là cơ chế chuyển thay đổi dữ liệu ở mức hàng. Event-driven là cách các service giao tiếp bằng sự kiện nghiệp vụ. Outbox nối hai thứ: dùng CDC để chuyển event được thiết kế có chủ đích.

> [!question]- Ước lượng số partition cho consumer chậm thế nào?
> Lấy số lớn hơn giữa hai cách tính: theo throughput mỗi partition, và theo tốc độ đến nhân thời gian xử lý. Cộng biên và kiểm tra phân phối key.

## Tham khảo

- [Apache Kafka: Use cases](https://kafka.apache.org/44/getting-started/uses/)
- [Debezium architecture](https://debezium.io/documentation/reference/stable/architecture.html)

---

← [Anti-patterns](02-anti-patterns.md) · [Cheatsheet](../08-learning-aids/01-cheatsheet.md) →
