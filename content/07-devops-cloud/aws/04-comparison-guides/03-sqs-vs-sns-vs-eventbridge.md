---
title: "SQS, SNS, EventBridge, Kinesis: gửi message bằng gì"
status: done
---

# SQS, SNS, EventBridge, Kinesis: gửi message bằng gì

> [!summary]
> Hỏi ai giữ message và ai quyết định tốc độ. SQS giữ hộ, bên nhận tự kéo theo sức mình. SNS và EventBridge đẩy đi ngay tới nhiều nơi, trong đó EventBridge chọn nơi nhận theo nội dung. Kinesis giữ cả dòng dữ liệu để nhiều bên đọc lại. Trong thực tế chúng đi cùng nhau, phổ biến nhất là đẩy vào nhiều queue. Cơ chế chi tiết ở [bài SQS, SNS, EventBridge](../02-core-services/11-sqs-sns-eventbridge.md).

## Mục lục

- [Bên nhận chết một tiếng thì sao](#bên-nhận-chết-một-tiếng-thì-sao)
- [So sánh](#so-sánh)
- [Từng loại](#từng-loại)
- [Chọn](#chọn)
- [Ví dụ: đơn hàng mới](#ví-dụ-đơn-hàng-mới)
- [Hỏng ở đâu](#hỏng-ở-đâu)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Bên nhận chết một tiếng thì sao

Câu này phân biệt các dịch vụ rõ hơn mọi bảng tính năng.

| | Message trong một tiếng đó | Khi sống lại |
|---|---|---|
| SQS | Nằm trong queue | Kéo tiếp, không mất gì |
| SNS → HTTP endpoint | Thử lại theo chính sách, hết lượt thì bỏ (hoặc vào DLQ) | Phần đã bỏ không quay lại |
| SNS → SQS | Nằm trong queue | Kéo tiếp |
| EventBridge → Lambda | Thử lại tới 24 giờ, rồi DLQ hoặc bỏ | Phần còn trong thời gian thử lại vẫn tới |
| Kinesis | Nằm trong stream theo retention | Đọc tiếp từ vị trí cũ |

Bên nhận quan trọng thì đặt một SQS queue ngay trước nó, bất kể nguồn là SNS hay EventBridge. Đó là lý do mẫu "một topic, nhiều queue" xuất hiện khắp nơi.

## So sánh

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

## Từng loại

### SQS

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

### SNS

- Subscriber: SQS, Lambda, HTTP(S), email, SMS, mobile push, Data Firehose.
- **Filter policy** trên subscription: mỗi subscriber chỉ nhận message khớp attribute hoặc body.
- **Retry**: với SQS và Lambda, SNS thử lại tới hơn 100.000 lần trong 23 ngày. Với email, SMS, mobile push khoảng 50 lần trong 6 giờ. Hết retry thì bỏ, trừ khi subscription có **DLQ**.
- **FIFO topic**: giữ thứ tự theo message group, thường ghép với SQS FIFO.

> Câu "subscriber offline là mất message ngay" là sai: SNS có retry. Cái SNS không cho là **đọc lại** hay **kéo khi rảnh**.

### EventBridge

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

### Kinesis và Amazon MQ

| Tiêu chí | SQS | Kinesis Data Streams | Amazon MQ |
|---|---|---|---|
| Bản chất | Queue | Log phân shard | Broker ActiveMQ, RabbitMQ |
| Đọc lại | Không | Có, trong retention (24 giờ tới 365 ngày) | Tuỳ broker |
| Nhiều consumer độc lập | Không | Có | Có (topic) |
| Chọn khi | Phân việc cho worker | Stream real-time, replay, thứ tự theo partition key | Di chuyển ứng dụng dùng AMQP, MQTT, JMS, STOMP, không sửa code |

Kinesis provisioned: mỗi shard ghi 1 MB/s hoặc 1.000 record/s, đọc 2 MB/s. Có **on-demand mode** không cần tính shard. Kafka → **Amazon MSK**.

SQS và Kinesis hay bị đặt cạnh nhau. Khác nhau ở **message hỏng**: với SQS, một message lỗi quay lại queue còn các message khác vẫn chạy. Với Kinesis, thứ tự trong shard phải giữ, nên một record lỗi có thể chặn cả shard phía sau cho tới khi xử lý được, hết hạn, hoặc được đẩy sang chỗ khác. Việc rời rạc thì SQS, dòng sự kiện cần thứ tự và đọc lại thì Kinesis.

## Chọn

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

SNS hay EventBridge cho sự kiện nội bộ? EventBridge khi cần lọc theo nhiều trường, nhiều team, nhiều account, hoặc nghe sự kiện của AWS. SNS khi số người nhận rất lớn, cần độ trễ thấp nhất, hoặc gửi SMS, email. Chi phí mỗi triệu message của EventBridge cao hơn SNS, chỉ đáng để ý khi lưu lượng lớn.

## Ví dụ: đơn hàng mới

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

## Hỏng ở đâu

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Một việc chạy hai lần | Visibility timeout ngắn hơn thời gian xử lý, hoặc chưa idempotent |
| Hai service cùng đọc một queue, mỗi bên thiếu một nửa | Mỗi message chỉ một bên nhận. Cần mỗi bên một queue |
| SNS gửi mà queue không nhận | Queue policy chưa cho topic, hoặc thiếu quyền KMS |
| Một record lỗi làm cả batch chạy lại | Chưa bật `ReportBatchItemFailures` |
| FIFO chậm bất thường | Mọi message dùng chung một `MessageGroupId`, thành tuần tự |
| Message trong DLQ biến mất sớm | Standard queue tính tuổi từ lần gửi đầu, DLQ cần retention dài hơn |

## Tình huống

**Tình huống:** Website nhận đơn theo đợt, database backend quá tải khi flash sale, không được mất đơn.
**Đáp án đúng:** API ghi đơn vào SQS, worker trong Auto Scaling Group xử lý với tốc độ database chịu được.
**Vì sao:** Queue hấp thụ đỉnh tải. SNS đẩy thẳng sẽ dồn tải xuống database.

**Tình huống:** Cần chạy remediation mỗi khi một Security Group mở port 22 ra Internet.
**Đáp án đúng:** AWS Config rule (hoặc EventBridge rule bắt API call từ CloudTrail) kích hoạt automation.
**Vì sao:** Đây là phản ứng theo sự kiện thay đổi cấu hình, không phải hàng đợi.

## Câu hỏi phỏng vấn

> [!question]- Visibility timeout giải quyết vấn đề gì?
> Ngăn consumer khác nhận message đang được xử lý, mà vẫn cho message quay lại nếu consumer chết. Đây là cơ chế at-least-once.

> [!question]- Vì sao SNS đi trước SQS thay vì producer gửi vào 3 queue?
> Producer không cần biết consumer. Thêm consumer chỉ thêm subscription, và không có trạng thái gửi được 2 trên 3 queue do code producer.

> [!question]- SNS hay EventBridge cho domain event giữa các microservice?
> EventBridge khi cần lọc phong phú, nhiều team, cross-account, schema, replay. SNS khi cần fanout rất lớn, độ trễ thấp, gửi SMS, email hoặc mobile push.

> [!question]- Làm sao bảo đảm thứ tự theo từng khách hàng mà vẫn song song?
> SQS FIFO với `MessageGroupId` là customer ID: trong một group tuần tự, các group chạy song song.

## Tham khảo

- [SQS quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-quotas.html)
- [SNS message delivery retries](https://docs.aws.amazon.com/sns/latest/dg/sns-message-delivery-retries.html)
- [EventBridge Custom Event Bus](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-custom-bus-what-is.html)
- [EventBridge quotas](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-quota.html)
- [Kinesis quotas](https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html)
