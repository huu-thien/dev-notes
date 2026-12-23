---
title: "SQS vs SNS vs EventBridge (và Kinesis, Amazon MQ)"
status: done
---

# SQS vs SNS vs EventBridge

Đọc sau [SQS, SNS, EventBridge](../02-core-services/11-sqs-sns-eventbridge.md).

> [!summary] Tóm tắt 30 giây
> - **SQS**: hàng đợi, consumer **kéo** message, giữ tới 14 ngày. Dùng làm buffer.
> - **SNS**: pub/sub, **đẩy** ngay tới mọi subscriber. Dùng fanout.
> - **EventBridge**: event bus, **lọc và định tuyến theo nội dung**, nhận event từ AWS service và SaaS.
> - Fanout bền vững chuẩn: **SNS → nhiều SQS**, mỗi service một queue và một DLQ.

## Mục lục

- [Bảng so sánh nhanh](#bảng-so-sánh-nhanh)
- [SQS hoạt động thế nào](#sqs-hoạt-động-thế-nào)
- [SNS hoạt động thế nào](#sns-hoạt-động-thế-nào)
- [EventBridge: hai loại bus](#eventbridge-hai-loại-bus)
- [Kinesis Data Streams và Amazon MQ](#kinesis-data-streams-và-amazon-mq)
- [Khi nào chọn cái nào](#khi-nào-chọn-cái-nào)
- [Ví dụ hoàn chỉnh: đơn hàng mới](#ví-dụ-hoàn-chỉnh-đơn-hàng-mới)
- [Must know for exam](#must-know-for-exam)
- [Common traps](#common-traps)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Mini scenario](#mini-scenario)
- [Key takeaways](#key-takeaways)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)
- [Xem tiếp / Liên kết liên quan](#xem-tiếp--liên-kết-liên-quan)

## Bảng so sánh nhanh

| Tiêu chí | SQS | SNS | EventBridge |
|---|---|---|---|
| Mô hình | Queue | Pub/sub | Event bus |
| Phân phối | Consumer poll | Push | Push theo rule hoặc subscriber |
| Một message tới | 1 consumer xử lý | Mọi subscription | Mọi rule khớp |
| Lưu giữ | 60 giây tới 14 ngày (mặc định 4) | Không có kho để đọc lại | Classic: cần archive. Custom Event Bus mới: 1 tới 365 ngày |
| Ordering | Chỉ FIFO queue | Chỉ FIFO topic | Chỉ Custom Event Bus mới (theo event group) |
| Kích thước tối đa | 1 MiB | 256 KiB mặc định, nâng được tới 1 MiB | 1 MB |

> [!warning] Số cũ
> SQS từng giới hạn 256 KB, nay là 1 MiB. Payload lớn hơn: để dữ liệu ở S3 và gửi tham chiếu (claim check). Đề cũ có thể vẫn dùng 256 KB.

## SQS hoạt động thế nào

```mermaid
sequenceDiagram
  participant P as Producer
  participant Q as SQS queue
  participant C as Consumer
  P->>Q: SendMessage
  C->>Q: ReceiveMessage (long polling)
  Q-->>C: message, ẩn đi trong visibility timeout
  alt xử lý thành công
    C->>Q: DeleteMessage
  else lỗi hoặc quá thời gian
    Q-->>C: message hiện lại
    Q->>Q: vượt maxReceiveCount thì chuyển DLQ
  end
```

- **Visibility timeout**: mặc định 30 giây, tối đa 12 giờ. Đặt ngắn hơn thời gian xử lý thì message bị xử lý hai lần.
- **Long polling** (`WaitTimeSeconds` tới 20): giảm request rỗng và chi phí.
- **Delay queue**: tối đa 15 phút.
- **Lambda event source**: AWS khuyên đặt visibility timeout ít nhất 6 lần function timeout, và bật `ReportBatchItemFailures`.

| | Standard | FIFO |
|---|---|---|
| Thứ tự | Best effort | Đúng thứ tự trong một `MessageGroupId` |
| Trùng lặp | At-least-once | Deduplication trong cửa sổ 5 phút |
| Throughput | Gần như không giới hạn | 300 msg/s mỗi partition (3.000 với batch), high throughput mode cao hơn nhiều |
| Tên queue | Bất kỳ | Phải kết thúc bằng `.fifo` |

**Fair queues** giúp một tenant gửi ồ ạt không làm chậm tenant khác trên standard queue.

## SNS hoạt động thế nào

- Subscriber: SQS, Lambda, HTTP(S), email, SMS, mobile push, Data Firehose.
- **Filter policy** trên subscription: mỗi subscriber chỉ nhận message khớp attribute hoặc body.
- **Retry**: với SQS và Lambda, SNS thử lại tới hơn 100.000 lần trong 23 ngày. Với email, SMS, mobile push khoảng 50 lần trong 6 giờ. Hết retry thì bỏ, trừ khi subscription có **DLQ**.
- **FIFO topic**: giữ thứ tự theo message group, thường ghép với SQS FIFO.

> Câu "subscriber offline là mất message ngay" là sai: SNS có retry. Cái SNS không cho là **đọc lại** hay **kéo khi rảnh**.

## EventBridge: hai loại bus

| | Custom Event Bus - Classic và default bus | Custom Event Bus (mới) |
|---|---|---|
| Định tuyến | Rule + tối đa 5 target | Subscriber, mỗi cái 1 target |
| Lưu event | Không, bật **archive** để replay | Retention 1 tới 365 ngày |
| Ordering | Không | FIFO theo event group |
| Deduplication | Không | Có, cửa sổ 5 phút |
| Event từ AWS service | Có sẵn trên default bus | Qua event source |

Phần lớn đề SAA-C03 nói về **Classic**: rule, event pattern, default bus, archive và replay.

Thành phần liên quan:

- **EventBridge Scheduler**: lịch một lần hoặc định kỳ, hơn 270 service đích. Thay cho scheduled rule kiểu cũ.
- **EventBridge Pipes**: nối 1 nguồn (SQS, Kinesis, DynamoDB Streams, MSK) tới 1 đích, có filter và enrichment.
- **API destinations**: gọi HTTP API bên ngoài kèm xác thực và giới hạn tốc độ.
- Classic retry mặc định tới 24 giờ và 185 lần, có DLQ cho từng target.

## Kinesis Data Streams và Amazon MQ

| Tiêu chí | SQS | Kinesis Data Streams | Amazon MQ |
|---|---|---|---|
| Bản chất | Queue | Log phân shard | Broker ActiveMQ, RabbitMQ |
| Đọc lại | Không | Có, trong retention (24 giờ tới 365 ngày) | Tuỳ broker |
| Nhiều consumer độc lập | Không | Có | Có (topic) |
| Chọn khi | Phân việc cho worker | Stream real-time, replay, thứ tự theo partition key | Di chuyển ứng dụng dùng AMQP, MQTT, JMS, STOMP, không sửa code |

Kinesis provisioned: mỗi shard ghi 1 MB/s hoặc 1.000 record/s, đọc 2 MB/s. Có **on-demand mode** không cần tính shard. Kafka → **Amazon MSK**.

## Khi nào chọn cái nào

```mermaid
flowchart TD
  a{"Phải giữ nguyên protocol JMS hoặc AMQP?"} -->|"Có"| mq["Amazon MQ"]
  a -->|"Không"| b{"Cần replay stream lớn, nhiều consumer?"}
  b -->|"Có"| k["Kinesis hoặc MSK"]
  b -->|"Không"| c{"Một việc chỉ cần một worker làm?"}
  c -->|"Có"| q["SQS"]
  c -->|"Không, nhiều bên cùng nhận"| d{"Lọc theo nội dung, nguồn AWS hoặc SaaS?"}
  d -->|"Có"| eb["EventBridge"]
  d -->|"Không, fanout đơn giản và lớn"| sns["SNS, kèm SQS nếu cần bền"]
```

| Tín hiệu trong đề | Chọn |
|---|---|
| "decouple", "buffer", "xử lý sau", "tải đột biến" | SQS |
| "thông báo tới nhiều hệ thống", "email, SMS" | SNS |
| "khi trạng thái EC2 đổi", "sự kiện từ SaaS", "route theo nội dung" | EventBridge |
| "đúng thứ tự", "không xử lý trùng" | SQS FIFO |
| "cron", "chạy lúc 2 giờ sáng" | EventBridge Scheduler |
| "workflow nhiều bước, chờ, rẽ nhánh" | Step Functions, không phải ba dịch vụ này |

## Ví dụ hoàn chỉnh: đơn hàng mới

```mermaid
flowchart LR
  api["Order API"] --> t["SNS topic order-created"]
  t --> q1["SQS kho"]
  t --> q2["SQS thanh toán"]
  t --> q3["SQS email"]
  q1 --> w1["Worker kho"]
  q2 --> w2["Worker thanh toán"]
  q3 --> w3["Lambda email"]
  q2 -.-> dlq["DLQ thanh toán"]
```

Queue phải cho phép đúng topic đó gửi vào. Account ID dưới đây là giá trị giả:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "sns.amazonaws.com" },
      "Action": "sqs:SendMessage",
      "Resource": "arn:aws:sqs:ap-southeast-1:111122223333:payment",
      "Condition": {
        "ArnEquals": {
          "aws:SourceArn": "arn:aws:sns:ap-southeast-1:111122223333:order-created"
        }
      }
    }
  ]
}
```

Redrive policy của queue chính:

```json
{
  "deadLetterTargetArn": "arn:aws:sqs:ap-southeast-1:111122223333:payment-dlq",
  "maxReceiveCount": 5
}
```

Nếu dùng EventBridge thay SNS, rule lọc đơn lớn:

```json
{
  "source": ["shop.orders"],
  "detail-type": ["OrderCreated"],
  "detail": { "total": [{ "numeric": [">=", 10000000] }] }
}
```

Consumer phải **idempotent** vì cả SNS, SQS standard lẫn EventBridge đều có thể giao hơn một lần. Cách thường dùng: ghi `messageId` hoặc `orderId` vào DynamoDB với điều kiện `attribute_not_exists`.

## Must know for exam

- SQS để decouple và chịu tải đột biến. Scale consumer theo `ApproximateNumberOfMessagesVisible` (tốt hơn: backlog trên mỗi instance).
- SNS + SQS fanout.
- DLQ để cô lập message lỗi.
- FIFO khi đề yêu cầu thứ tự hoặc không trùng.
- EventBridge khi phản ứng với sự kiện AWS hoặc SaaS.

### Important

- Extended Client Library lưu payload lớn ở S3.
- S3 event notification gửi được tới SNS, SQS, Lambda, EventBridge. SQS FIFO không phải đích trực tiếp của S3 event notification; đi qua EventBridge.
- Cross-account: resource policy trên queue, topic, event bus.

### Nice to know

- DLQ redrive đưa message về queue nguồn.
- SQS và SNS hỗ trợ mã hoá SSE.

## Common traps

### Trap: hai consumer khác nhau đọc chung một queue
Mỗi message chỉ một bên xử lý, bên kia không thấy. Cần mỗi nhu cầu một queue, đứng sau SNS hoặc EventBridge.

### Trap: FIFO luôn tốt hơn
FIFO giới hạn throughput theo message group và partition. Một message group duy nhất biến queue thành xử lý tuần tự.

### Trap: exactly-once của FIFO là tuyệt đối từ đầu đến cuối
Deduplication có cửa sổ 5 phút, và consumer chết sau khi làm việc nhưng trước khi `DeleteMessage` sẽ nhận lại. Vẫn cần idempotent.

### Trap: nghĩ EventBridge không lưu được gì
Classic có archive và replay, Custom Event Bus mới có retention. Nhưng đề cần "worker kéo việc dần" vẫn là SQS.

## Lỗi thường gặp

- ❌ Visibility timeout 30 giây cho job 2 phút. ✅ Tăng timeout hoặc gọi `ChangeMessageVisibility` khi đang xử lý.
- ❌ Không có DLQ, message hỏng quay vòng mãi. ✅ Đặt `maxReceiveCount` và cảnh báo trên DLQ.
- ❌ SNS → SQS nhưng message không tới. ✅ Kiểm tra queue access policy, và quyền KMS nếu queue mã hoá bằng customer managed key.
- ❌ Lambda lỗi một record làm cả batch chạy lại. ✅ Trả `batchItemFailures`.
- ❌ DLQ có retention ngắn hơn queue nguồn. ✅ Với standard queue, tuổi message tính từ lúc gửi ban đầu, nên đặt DLQ retention dài hơn.

## Mini scenario

**Tình huống:** Website nhận đơn theo đợt, database backend quá tải khi flash sale, không được mất đơn.
**Đáp án đúng:** API ghi đơn vào SQS, worker trong Auto Scaling Group xử lý với tốc độ database chịu được.
**Vì sao:** Queue hấp thụ đỉnh tải. SNS đẩy thẳng sẽ dồn tải xuống database.

**Tình huống:** Cần chạy remediation mỗi khi một Security Group mở port 22 ra Internet.
**Đáp án đúng:** AWS Config rule (hoặc EventBridge rule bắt API call từ CloudTrail) kích hoạt automation.
**Vì sao:** Đây là phản ứng theo sự kiện thay đổi cấu hình, không phải hàng đợi.

## Key takeaways

- Kéo (SQS), đẩy (SNS), định tuyến (EventBridge).
- Bền vững và độc lập: mỗi consumer một queue.
- Giao hàng at-least-once là mặc định, thiết kế idempotent.

## Câu hỏi phỏng vấn

> [!question]- Visibility timeout giải quyết vấn đề gì?
> Ngăn consumer khác nhận message đang được xử lý, mà vẫn cho message quay lại nếu consumer chết. Đây là cơ chế at-least-once.

> [!question]- Vì sao SNS đi trước SQS thay vì producer gửi vào 3 queue?
> Producer không cần biết consumer. Thêm consumer chỉ thêm subscription, và không có trạng thái gửi được 2 trên 3 queue do code producer.

> [!question]- SNS hay EventBridge cho domain event giữa các microservice?
> EventBridge khi cần lọc phong phú, nhiều team, cross-account, schema, replay. SNS khi cần fanout rất lớn, độ trễ thấp, gửi SMS, email hoặc mobile push.

> [!question]- Làm sao bảo đảm thứ tự theo từng khách hàng mà vẫn song song?
> SQS FIFO với `MessageGroupId` là customer ID: trong một group tuần tự, các group chạy song song.

## Checklist tự ôn

- [ ] Vẽ được vòng đời message SQS kèm DLQ.
- [ ] Viết được queue policy cho SNS fanout.
- [ ] Phân biệt SQS, Kinesis, Amazon MQ bằng một tình huống mỗi loại.

## Tham khảo

- [SQS quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-quotas.html)
- [SNS message delivery retries](https://docs.aws.amazon.com/sns/latest/dg/sns-message-delivery-retries.html)
- [EventBridge Custom Event Bus](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-custom-bus-what-is.html)
- [EventBridge quotas](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-quota.html)
- [Kinesis quotas](https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html)

## Xem tiếp / Liên kết liên quan

- [Fault Tolerance](../03-architecture-patterns/02-fault-tolerance.md)
- [Service Cheatsheet](../07-cheatsheets/01-service-cheatsheet.md)

← [RDS vs Aurora vs DynamoDB](./02-rds-vs-aurora-vs-dynamodb.md) · [Lambda vs ECS vs EC2](./04-lambda-vs-ecs-vs-ec2.md) →
