---
title: "Kafka vs RabbitMQ vs SQS vs Pulsar"
status: done
---

# Kafka vs RabbitMQ vs SQS vs Pulsar

> [!summary] Tóm tắt 30 giây
> - Câu hỏi đầu tiên: cần **log đọc lại được** hay **hàng đợi giao việc**?
> - Ranh giới đã mờ: Kafka có **share group** (queue), RabbitMQ có **streams** (log). Nhưng mỗi bên vẫn mạnh nhất ở mô hình gốc.
> - Kafka: fan-out, replay, throughput, hệ sinh thái stream. RabbitMQ: routing và tính năng queue. SQS: không phải vận hành. Pulsar: tách compute/storage, multi-tenancy.
> - Năng lực vận hành của team là tiêu chí ngang hàng với tính năng.

## Mục lục

- [1. Hai mô hình gốc](#1-hai-mô-hình-gốc)
- [2. Kafka](#2-kafka)
- [3. RabbitMQ](#3-rabbitmq)
- [4. Amazon SQS](#4-amazon-sqs)
- [5. Apache Pulsar](#5-apache-pulsar)
- [6. Bảng so sánh](#6-bảng-so-sánh)
- [7. Nghe thấy X thì nghiêng về Y](#7-nghe-thấy-x-thì-nghiêng-về-y)
- [8. Failure mode](#8-failure-mode)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

> Phiên bản tại thời điểm viết (tháng 12/2026): Kafka 4.4, RabbitMQ 4.4, Pulsar 5.0 (LTS). Giới hạn của dịch vụ cloud đổi thường xuyên, kiểm tra lại trang quota.

## 1. Hai mô hình gốc

```mermaid
flowchart LR
    subgraph Log["Log"]
        L["Record ở lại theo retention"] --> G1["Group A đọc tại offset 90"]
        L --> G2["Group B đọc tại offset 10"]
    end
    subgraph Queue["Hàng đợi"]
        Q["Message chờ được nhận"] --> W1["Worker 1 ack rồi xoá"]
        Q --> W2["Worker 2 ack rồi xoá"]
    end
```

- **Log** (Kafka, Pulsar, RabbitMQ streams): đọc không làm mất dữ liệu; mỗi người đọc giữ vị trí riêng; replay được.
- **Queue** (RabbitMQ queue, SQS): broker theo dõi từng message; ack xong thì xoá; chia việc cho worker tự nhiên.

Fan-out trong hệ queue vẫn làm được (exchange, SNS → nhiều SQS), nhưng mỗi người nhận là **một bản sao** và người đến sau không thấy lịch sử.

## 2. Kafka

- Throughput cao nhờ partition, ghi tuần tự, page cache, zero-copy.
- Nhiều consumer group độc lập, replay, compaction, tiered storage.
- Thứ tự theo key.
- Kafka Streams, Connect (trong Apache Kafka); Schema Registry, ksqlDB (của Confluent).
- **Share group** (production-ready từ 4.2): ack từng record, số consumer vượt số partition, DLQ từ 4.4. Đây là queue semantics trên log, không có routing, priority hay delay.
- Yếu: phải hiểu partition, offset, rebalance, replication; không routing theo nội dung ở broker.

## 3. RabbitMQ

- **Exchange** (direct, topic, fanout, headers): routing phong phú ngay ở broker.
- **Quorum queue** (queue nhân bản): giới hạn giao lại mặc định 20 (từ 4.0), dead-letter exchange, message TTL, priority 0-31 và delayed retry (từ 4.3).
- **Streams**: log có retention, đọc lại được.
- Nhiều giao thức: AMQP 1.0, AMQP 0-9-1, MQTT, STOMP.
- Yếu: hệ sinh thái xử lý luồng nhỏ; queue dài kéo dài không phải trạng thái thoải mái như log; muốn scale một luồng có thứ tự phải tự chia queue (super streams cho streams).

## 4. Amazon SQS

- Managed hoàn toàn, không có cluster, scale tự động, trả theo request.
- Message tối đa **1 MiB**; lớn hơn dùng Extended Client Library (đẩy payload sang S3).
- Retention mặc định 4 ngày, tối đa **14 ngày**. Visibility timeout mặc định 30 giây, tối đa 12 giờ. Delay tối đa 15 phút. DLQ qua redrive policy.
- **Standard**: throughput gần như không giới hạn, có thể giao trùng và sai thứ tự.
- **FIFO**: thứ tự theo `MessageGroupId`, dedup trong cửa sổ 5 phút. Không high throughput: 300 request/s mỗi action (3.000 message/s với batch 10). High throughput mode cao hơn nhiều, tuỳ region (tới 70.000 request/s không batch ở vài region).
- Yếu: không replay message đã xoá, không fan-out sẵn (cần SNS hoặc EventBridge), gắn với AWS.

## 5. Apache Pulsar

- Broker không giữ dữ liệu; **BookKeeper** lưu: scale compute và storage độc lập.
- Bốn kiểu subscription: `exclusive`, `shared`, `failover`, `key_shared`: vừa giống log vừa giống queue.
- Ack từng message, negative ack, dead letter topic, delayed delivery (chỉ với `shared`/`key_shared`).
- Multi-tenancy (tenant, namespace) và geo-replication có sẵn.
- ⚠️ Mặc định message đã được mọi subscription ack **bị xoá**: muốn replay phải đặt retention policy.
- Yếu: nhiều thành phần phải vận hành, hệ sinh thái và nguồn nhân lực nhỏ hơn Kafka.

Kafka cần MirrorMaker 2 (đi kèm Apache Kafka) cho replication giữa cluster.

## 6. Bảng so sánh

| Tiêu chí | Kafka | RabbitMQ | SQS | Pulsar |
|---|---|---|---|---|
| Mô hình gốc | Log | Queue (+ streams) | Queue | Log (+ queue qua subscription) |
| Replay | Có | Chỉ với streams | Không | Có, nếu đặt retention |
| Thứ tự | Theo partition/key | Theo queue (vỡ khi nhiều consumer và requeue) | FIFO theo message group | Theo partition; theo key với `key_shared` |
| Ack từng message | Share group | Có | Có (delete) | Có |
| Delay, priority | Không | Có | Delay có, priority không | Delay có |
| Routing ở broker | Không | Mạnh | Không (dùng SNS/EventBridge) | Hạn chế |
| Vận hành | Nặng (hoặc thuê MSK, Confluent Cloud...) | Vừa | Gần như không | Nặng |
| Hệ sinh thái stream | Rất lớn | Nhỏ | Gắn AWS (Lambda) | Vừa |

Không đưa bảng "throughput bao nhiêu" vì nó phụ thuộc hoàn toàn cấu hình, độ bền yêu cầu và phần cứng. Benchmark bằng tải của bạn.

## 7. Nghe thấy X thì nghiêng về Y

| Yêu cầu | Nghiêng về |
|---|---|
| Audit, replay, nhiều bên đọc cùng luồng | Kafka hoặc Pulsar |
| Join, window, aggregate liên tục | Kafka (Kafka Streams) hoặc stream processor như Flink |
| Job cho worker pool, routing theo loại, priority | RabbitMQ |
| Team nhỏ, đã ở AWS, không muốn vận hành | SQS (+ SNS nếu fan-out) |
| Đã có Kafka, thêm vài hàng đợi công việc | Kafka share group, kiểm tra client hỗ trợ |
| Nhiều tenant cần cách ly ở tầng messaging | Pulsar |
| FIFO đơn giản, tải thấp | SQS FIFO hoặc RabbitMQ |
| Tách 2 service, volume thấp | SQS hoặc RabbitMQ, Kafka là thừa |

Quyết định theo thứ tự:

```mermaid
flowchart TD
    A{"Cần replay hoặc nhiều bên đọc độc lập cả lịch sử?"}
    A -- "Có" --> B{"Cần multi-tenancy hoặc tách storage?"}
    B -- "Có" --> P["Pulsar"]
    B -- "Không" --> K["Kafka"]
    A -- "Không" --> C{"Muốn tự vận hành?"}
    C -- "Không, ở AWS" --> S["SQS và SNS"]
    C -- "Có" --> R["RabbitMQ"]
```

## 8. Failure mode

| Sự kiện | Nguyên nhân | Hệ quả |
|---|---|---|
| Team nhỏ kiệt sức vì cluster | Kafka cho tải thấp không cần replay | Chi phí vận hành vượt giá trị |
| Không rebuild được service | Chọn queue cho dữ liệu cần lịch sử | Đổi tầng messaging giữa chừng |
| Chi phí cloud tăng vọt | Trả theo request ở volume rất lớn, không batch | Phải tối ưu hoặc đổi |
| Tự chế routing, delay, priority trên Kafka | Ép log làm queue giàu tính năng | Code phức tạp, nhiều lỗi |
| Giao trùng gây side effect | Mọi hệ ở đây đều có thể giao lại | Cần idempotency dù chọn gì |

## 9. Lỗi thường gặp

❌ **Chọn Kafka vì phổ biến.** ✅ Chỉ ra được nhu cầu cụ thể: replay, nhiều consumer, throughput, stream processing.

❌ **Dùng queue cho event sourcing hoặc CDC cần lịch sử**, rồi tự ghi log song song ra DB. ✅ Chọn log từ đầu (hoặc RabbitMQ streams nếu đã dùng RabbitMQ).

❌ **Dùng SQS khi cần lịch sử dài**: tối đa 14 ngày và xoá sau khi xử lý. ✅ Lưu event ở kho riêng hoặc dùng log.

❌ **Tin "exactly-once" là thuộc tính của broker.** Side effect ngoài broker luôn cần idempotency.

❌ **So tính năng mà quên ai trực đêm.** ✅ Tính cả kinh nghiệm, on-call, dịch vụ managed.

## 10. Tình huống thực tế

**Xử lý ảnh.** Upload → job resize → worker pool, không ai đọc lại. SQS nếu ở AWS, RabbitMQ nếu cần ưu tiên theo loại.

**Event backbone thương mại điện tử.** 8 service, fan-out order/payment/inventory, cần audit và dựng service mới từ lịch sử. Kafka.

**Startup 4 người trên AWS.** Đặt hàng → gửi thông báo, không ai chuyên hạ tầng. SQS kết hợp Lambda.

**Analytics thời gian thực.** Doanh thu theo cửa hàng mỗi 5 phút, join với khuyến mãi đang chạy. Kafka + [Kafka Streams](../04-ecosystem/03-kafka-streams.md).

## 11. Câu hỏi phỏng vấn

> [!question]- Vì sao chọn Kafka thay vì RabbitMQ hay SQS cho hệ này?
> Gắn với bài toán: có cần replay, bao nhiêu consumer độc lập, throughput, thứ tự theo gì, ai vận hành. Nếu không cần những thứ đó thì queue đơn giản hơn.

> [!question]- Kafka có làm queue được không?
> Consumer group: chỉ tới số partition, không ack từng message. Share group (4.2+): ack từng record, nhiều consumer hơn partition, không thứ tự, không priority/delay.

> [!question]- Khác nhau gốc giữa log và queue?
> Ai giữ trạng thái đọc và dữ liệu có mất khi đọc không. Log: consumer giữ offset, dữ liệu ở lại. Queue: broker theo dõi từng message và xoá khi ack.

> [!question]- "Cứ dùng Kafka cho mọi thứ vì nó mạnh nhất" sai ở đâu?
> Mạnh về throughput và lịch sử không đồng nghĩa phù hợp. Chi phí vận hành và độ phức tạp là thật.

## Tham khảo

- [Apache Kafka: Design](https://kafka.apache.org/44/design/design/)
- [RabbitMQ: Quorum queues](https://www.rabbitmq.com/docs/quorum-queues) và [Release information](https://www.rabbitmq.com/release-information)
- [Amazon SQS: Message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html) và [FIFO quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-fifo.html)
- [Apache Pulsar: Messaging concepts](https://pulsar.apache.org/docs/next/concepts-messaging/) và [Download](https://pulsar.apache.org/download/)

---

- ← Trước: [Kafka cho microservices](08-kafka-for-microservices.md)
- → Sau: [Kafka Connect](../04-ecosystem/01-kafka-connect.md)
