---
title: "SQS, SNS, EventBridge và các dịch vụ tích hợp ứng dụng"
status: done
---

# SQS, SNS, EventBridge và các dịch vụ tích hợp ứng dụng

> [!summary] Tóm tắt 30 giây
> - **SQS** là hàng đợi: consumer **kéo** message, xử lý xong thì xoá. Dùng để đệm tải và không mất việc khi consumer chậm.
> - **SNS** là pub/sub: **đẩy** một message tới mọi subscriber. **SNS → nhiều SQS** (fanout) là pattern kinh điển.
> - **EventBridge** định tuyến sự kiện theo **nội dung**, nhận từ AWS service, ứng dụng của bạn và SaaS.
> - **Step Functions** điều phối quy trình nhiều bước. **Amazon MQ** để chuyển broker ActiveMQ/RabbitMQ có sẵn lên AWS. **AppFlow** đồng bộ dữ liệu SaaS không cần code.
> - Mọi kênh "at-least-once" đều có thể giao trùng: consumer phải **idempotent**.

## Mục lục

- [1. Vì sao cần tách rời producer và consumer](#1-vì-sao-cần-tách-rời-producer-và-consumer)
- [2. Amazon SQS](#2-amazon-sqs)
- [3. Amazon SNS](#3-amazon-sns)
- [4. Amazon EventBridge](#4-amazon-eventbridge)
- [5. AWS Step Functions](#5-aws-step-functions)
- [6. Amazon MQ và Amazon AppFlow](#6-amazon-mq-và-amazon-appflow)
- [7. Chọn dịch vụ nào](#7-chọn-dịch-vụ-nào)
- [8. Tình huống thiết kế](#8-tình-huống-thiết-kế)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Vì sao cần tách rời producer và consumer

Gọi đồng bộ `API → dịch vụ thanh toán → dịch vụ email` khiến độ trễ cộng dồn, và một khâu lỗi làm cả request lỗi. **Decoupling** đặt một lớp trung gian để hai bên scale, deploy và hỏng độc lập.

| Mô hình | Cách giao | Dịch vụ | Câu hỏi nó trả lời |
|---|---|---|---|
| Queue | Consumer kéo, mỗi message do một consumer xử lý | SQS | "Việc này ai rảnh thì làm, không được mất" |
| Pub/sub | Đẩy bản sao cho mọi subscriber | SNS | "Chuyện này vừa xảy ra, ai quan tâm thì nhận" |
| Event bus | Lọc theo nội dung rồi giao tới target | EventBridge | "Sự kiện loại nào đi đâu" |
| Orchestration | Một state machine gọi từng bước | Step Functions | "Bước 1 xong mới bước 2, lỗi thì bù trừ" |

```mermaid
flowchart LR
    API[API đặt hàng] --> T[SNS topic order-created]
    T --> Q1[SQS kho]
    T --> Q2[SQS thanh toán]
    T --> Q3[SQS email]
    Q1 --> W1[Lambda kho]
    Q2 --> W2[ECS worker thanh toán]
    Q3 --> W3[Lambda email]
    Q2 -. lỗi quá số lần .-> DLQ[Dead letter queue]
```

## 2. Amazon SQS

### 2.1 Vòng đời một message

```mermaid
sequenceDiagram
    participant P as Producer
    participant Q as SQS
    participant C as Consumer
    P->>Q: SendMessage
    C->>Q: ReceiveMessage (long polling)
    Q-->>C: Message kèm receipt handle
    Note over Q: Message bị ẩn trong visibility timeout
    alt Xử lý thành công
        C->>Q: DeleteMessage
    else Consumer chết hoặc quá hạn
        Note over Q: Message hiện lại và được giao lần nữa
    end
```

### 2.2 Giới hạn và mặc định cần nhớ

| Thuộc tính | Giá trị |
|---|---|
| Kích thước message | tối đa **1 MiB**. Lớn hơn: lưu payload ở S3, gửi con trỏ (Extended Client Library, tới 2 GB) |
| Retention | mặc định **4 ngày**, từ 60 giây đến **14 ngày** |
| Visibility timeout | mặc định **30 giây**, tối đa **12 giờ** |
| Delay (delay queue, message timer) | 0 đến **15 phút** |
| Long polling `WaitTimeSeconds` | tối đa 20 giây |
| Batch | tối đa 10 message mỗi request |

> [!note]
> Nhiều tài liệu cũ ghi giới hạn 256 KB. Con số hiện tại của SQS là 1 MiB.

**Long polling** giữ request mở tới khi có message, giảm số lần gọi rỗng (rẻ hơn) và giảm độ trễ. Đặt ở queue (`ReceiveMessageWaitTimeSeconds`) hoặc từng request.

### 2.3 Standard và FIFO

| Tiêu chí | Standard | FIFO (tên kết thúc `.fifo`) |
|---|---|---|
| Giao message | at-least-once, có thể trùng | exactly-once processing trong cửa sổ dedup 5 phút |
| Thứ tự | best-effort | đúng thứ tự **trong một `MessageGroupId`** |
| Throughput | gần như không giới hạn | 300 request/giây mỗi API, 3.000 message/giây với batch. **High throughput mode** tới 70.000 TPS (700.000 message/giây khi batch) ở us-east-1, us-west-2, eu-west-1, region khác thấp hơn |
| Song song | tuỳ số consumer | số message group đang hoạt động |

- **Deduplication**: gửi `MessageDeduplicationId`, hoặc bật content-based deduplication (hash nội dung).
- **Fair queues**: trên Standard queue, gắn `MessageGroupId` theo tenant để một tenant gửi ồ ạt không làm tenant khác phải chờ lâu. Đây không phải cơ chế giữ thứ tự.

### 2.4 Dead-letter queue và redrive

`RedrivePolicy` chuyển message sang DLQ sau khi bị nhận quá `maxReceiveCount` lần. DLQ của FIFO queue phải là FIFO. Đặt retention của DLQ dài hơn queue gốc. Sau khi sửa lỗi, dùng **DLQ redrive** để trả message về.

```json
{
  "RedrivePolicy": {
    "deadLetterTargetArn": "arn:aws:sqs:ap-southeast-1:123456789012:orders-dlq",
    "maxReceiveCount": "5"
  }
}
```

### 2.5 SQS làm nguồn cho Lambda và Auto Scaling

- Lambda **event source mapping** tự poll queue. Đặt visibility timeout ít nhất **6 lần** timeout của function.
- Bật `ReportBatchItemFailures` để chỉ message lỗi quay lại queue, không phải cả batch.
- Giới hạn `maximum concurrency` của mapping để bảo vệ database phía sau.
- Với EC2/ECS worker: scale theo metric **backlog trên mỗi instance** (`ApproximateNumberOfMessagesVisible` chia số instance), tốt hơn scale theo CPU.

```js
// Lambda xử lý SQS: chỉ trả lại message lỗi
export const handler = async (event) => {
  const batchItemFailures = [];
  for (const record of event.Records) {
    try {
      const order = JSON.parse(record.body);
      await processOnce(order.orderId, order); // idempotent theo orderId
    } catch (err) {
      console.error({ messageId: record.messageId, err: String(err) });
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
};
```

## 3. Amazon SNS

- **Standard topic**: throughput cao, không đảm bảo thứ tự. **FIFO topic**: giữ thứ tự và dedup, thường đi cùng SQS FIFO.
- Subscriber: SQS, Lambda, HTTP/HTTPS, email, SMS, mobile push, Amazon Data Firehose.
- **Message size**: mặc định 256 KiB, có thể nâng tới **1 MiB** bằng thuộc tính `MaximumMessageSize`. Khi nâng quá 256 KiB, topic chỉ hỗ trợ SQS, Lambda, Firehose và tối đa 100 subscription.
- **Filter policy** (theo message attribute hoặc theo body): mỗi subscriber chỉ nhận phần nó cần, không phải tự lọc.
- SNS **không phải kho chứa**: giao thất bại sẽ retry theo delivery policy, hết lượt thì mất trừ khi subscription có **DLQ**.

```json
{ "country": ["VN", "SG"], "amount": [{ "numeric": [">=", 100] }] }
```

> [!tip] Fanout SNS → SQS
> Publisher chỉ biết topic. Thêm một consumer mới chỉ cần thêm queue và subscription. Mỗi consumer có buffer, retry và DLQ riêng. Nhớ cấp quyền `sqs:SendMessage` cho SNS trong queue policy, và nếu queue mã hoá bằng customer managed key thì key policy phải cho phép SNS.

## 4. Amazon EventBridge

### 4.1 Hai loại event bus

- **Default bus và Custom Event Bus - Classic**: rule + target. Default bus nhận sự kiện của AWS service. Đây là mô hình đề thi mô tả.
- **Custom Event Bus** (loại mới): consumer tạo **subscriber**, bus lưu sự kiện 1 đến 365 ngày, hỗ trợ giao đúng thứ tự, đọc lại từ quá khứ, payload không phải JSON. AWS khuyên dùng cho ứng dụng mới, còn Classic vẫn hoạt động.

### 4.2 Rule, pattern, target

```json
{
  "source": ["com.example.orders"],
  "detail-type": ["OrderCreated"],
  "detail": { "total": [{ "numeric": [">", 1000] }] }
}
```

| Mục | Classic bus |
|---|---|
| Kích thước sự kiện | tối đa **1 MB** (một vài region còn 256 KB) |
| Target mỗi rule | 5 (không tăng được). Cần nhiều hơn thì target vào SNS |
| Rule mỗi bus | mặc định 300 (một vài region 100) |
| Retry mặc định tới target | tối đa 24 giờ và 185 lần, hết thì vào DLQ nếu có cấu hình |

Tính năng khác: **archive và replay**, **schema registry**, **API destinations** (gọi HTTP API bên ngoài có quản lý auth và rate limit), chia sẻ cross-account bằng resource policy.

### 4.3 Scheduler và Pipes

- **EventBridge Scheduler**: lịch cron, rate hoặc một lần, có timezone, hàng triệu schedule, gọi trực tiếp nhiều API AWS. Ưu tiên nó hơn "scheduled rule" cho việc mới.
- **EventBridge Pipes**: nối **một** nguồn (SQS, Kinesis, DynamoDB Streams, MSK...) tới **một** đích, có lọc và enrichment, thay cho Lambda "keo dán".

## 5. AWS Step Functions

State machine viết bằng Amazon States Language (hỗ trợ biểu thức JSONata). Có sẵn `Retry`, `Catch`, `Parallel`, `Map`, `Choice`, `Wait`.

| Tiêu chí | Standard | Express |
|---|---|---|
| Thời gian tối đa | **1 năm** | **5 phút** |
| Ngữ nghĩa | exactly-once cho mỗi bước | at-least-once (async), at-most-once (sync) |
| Tính tiền | theo state transition | theo số lần chạy, thời gian, bộ nhớ |
| Lịch sử | xem được trong console | gửi CloudWatch Logs |
| Dùng cho | đơn hàng, phê duyệt, ETL dài | xử lý sự kiện tần suất cao |

Payload giữa các state tối đa 256 KiB. Pattern **`.waitForTaskToken`** dừng workflow chờ con người hoặc hệ thống ngoài. **Distributed Map** xử lý song song hàng triệu object trong S3.

```mermaid
flowchart TD
    A[Giữ hàng] --> B[Trừ tiền]
    B -->|thành công| C[Gửi email]
    B -->|Catch lỗi| D[Trả lại hàng]
    D --> E[Đơn thất bại]
```

## 6. Amazon MQ và Amazon AppFlow

### Amazon MQ

Managed broker **Apache ActiveMQ** hoặc **RabbitMQ**, hỗ trợ giao thức chuẩn (AMQP, MQTT, STOMP, OpenWire, JMS). Chọn khi **migrate ứng dụng đang dùng broker** và không muốn sửa code. Ứng dụng viết mới trên AWS thì SQS/SNS đơn giản hơn.

- HA: ActiveMQ dùng cặp active/standby ở hai AZ, RabbitMQ dùng cluster 3 node.
- Broker chạy trong VPC, tính tiền theo instance giờ, không serverless.

### Amazon AppFlow

Chuyển dữ liệu giữa SaaS (Salesforce, SAP, Slack, Zendesk...) và AWS (S3, Redshift) theo lịch, theo sự kiện hoặc chạy tay, có lọc, map trường, mã hoá, hỗ trợ PrivateLink với nguồn phù hợp. Đề nói "đồng bộ dữ liệu Salesforce vào S3, không viết code" thì chọn AppFlow.

## 7. Chọn dịch vụ nào

| Yêu cầu trong đề | Chọn |
|---|---|
| Đệm tải đột biến, worker xử lý dần | SQS |
| Đúng thứ tự, không trùng | SQS FIFO |
| Một sự kiện, nhiều hệ thống nhận | SNS, thường fanout sang SQS |
| Gửi SMS, email đơn giản | SNS |
| Lọc theo nội dung, sự kiện AWS hoặc SaaS | EventBridge |
| Chạy theo lịch | EventBridge Scheduler |
| Nhiều bước, retry, bù trừ, chờ duyệt | Step Functions |
| Đang dùng RabbitMQ/ActiveMQ, không sửa code | Amazon MQ |
| Đọc lại nhiều lần, nhiều consumer, dữ liệu stream | Kinesis Data Streams hoặc MSK ([18](./18-analytics-and-streaming.md)) |

## 8. Tình huống thiết kế

### Đặt hàng không mất đơn khi service phía sau sập

Yêu cầu: API phản hồi nhanh, kho, thanh toán, email xử lý độc lập, email hỏng 2 giờ cũng không mất việc.

- API ghi đơn vào database rồi publish `OrderCreated` vào SNS. Để tránh "ghi DB được mà publish lỗi", dùng **transactional outbox**: ghi sự kiện cùng transaction rồi có tiến trình đẩy đi (với DynamoDB thì dùng Streams và EventBridge Pipes).
- Mỗi service một SQS queue, DLQ riêng, alarm trên `ApproximateAgeOfOldestMessage`.
- Email hỏng 2 giờ: message nằm chờ trong queue (retention đặt 14 ngày), khi service sống lại thì xử lý tiếp.

```yaml
Resources:
  OrderTopic:
    Type: AWS::SNS::Topic
  EmailDlq:
    Type: AWS::SQS::Queue
    Properties: { MessageRetentionPeriod: 1209600 }
  EmailQueue:
    Type: AWS::SQS::Queue
    Properties:
      VisibilityTimeout: 180
      MessageRetentionPeriod: 1209600
      RedrivePolicy:
        deadLetterTargetArn: !GetAtt EmailDlq.Arn
        maxReceiveCount: 5
  EmailSubscription:
    Type: AWS::SNS::Subscription
    Properties:
      TopicArn: !Ref OrderTopic
      Protocol: sqs
      Endpoint: !GetAtt EmailQueue.Arn
      RawMessageDelivery: true
  EmailQueuePolicy:
    Type: AWS::SQS::QueuePolicy
    Properties:
      Queues: [!Ref EmailQueue]
      PolicyDocument:
        Version: '2012-10-17'
        Statement:
          - Effect: Allow
            Principal: { Service: sns.amazonaws.com }
            Action: sqs:SendMessage
            Resource: !GetAtt EmailQueue.Arn
            Condition: { ArnEquals: { 'aws:SourceArn': !Ref OrderTopic } }
```

### Định tuyến sự kiện từ nhiều nguồn cho nhiều đội

Sự kiện đổi trạng thái EC2, sự kiện ứng dụng nội bộ và webhook SaaS cần tới đúng đội. Dùng EventBridge: partner event source cho SaaS, mỗi đội sở hữu rule của mình theo `source` và `detail-type`, target là queue của đội đó. Producer không biết có bao nhiêu người nghe.

## 9. Lỗi thường gặp

- ❌ Cho ba service cùng đọc một queue để "ai cũng nhận": mỗi message chỉ một bên lấy được. ✅ SNS fanout, mỗi service một queue.
- ❌ Visibility timeout ngắn hơn thời gian xử lý: message bị xử lý song song hai lần. ✅ Đặt đủ dài hoặc gọi `ChangeMessageVisibility` làm heartbeat.
- ❌ Không có DLQ: message độc quay vòng mãi. ✅ `maxReceiveCount` và alarm trên DLQ.
- ❌ Chọn FIFO "cho chắc". ✅ Chỉ khi thật sự cần thứ tự. Standard cộng idempotency rẻ và nhanh hơn.
- ❌ Coi EventBridge Classic là hàng đợi. ✅ Cần đệm thì đặt SQS làm target.
- ❌ Lambda gọi Lambda nối tiếp và tự chờ. ✅ Step Functions.

## 10. Câu hỏi phỏng vấn

> [!question]- SQS Standard có thể giao trùng. Xử lý thế nào?
> Thiết kế consumer idempotent: dùng khoá nghiệp vụ (orderId), ghi có điều kiện (ví dụ `attribute_not_exists` trong DynamoDB hoặc unique constraint) trước khi tạo tác dụng phụ. FIFO dedup chỉ có cửa sổ 5 phút và không chống được việc xử lý lại do visibility timeout hết hạn.

> [!question]- FIFO queue chậm, làm sao tăng throughput?
> Bật high throughput mode, dùng batch 10, và chia nhiều `MessageGroupId`. Nếu mọi message cùng một group thì xử lý buộc phải tuần tự.

> [!question]- Orchestration hay choreography?
> Choreography (EventBridge/SNS) ghép lỏng, thêm consumer dễ nhưng khó nhìn toàn luồng. Orchestration (Step Functions) thấy rõ trạng thái, có bù trừ tập trung nhưng state machine biết hết các bước. Giao dịch nhiều bước cần rollback thường chọn orchestration.

> [!question]- Khi nào Kinesis thay vì SQS?
> Cần nhiều consumer đọc cùng dữ liệu, đọc lại được, giữ thứ tự theo partition key ở lưu lượng lớn. SQS xoá message sau khi xử lý và không replay.

## Tham khảo

- [SQS message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html)
- [SNS large message payloads](https://docs.aws.amazon.com/sns/latest/dg/large-message-payloads.html)
- [EventBridge quotas](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-quota.html)
- [EventBridge Custom Event Bus](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-custom-bus.html)
- [Step Functions quotas](https://docs.aws.amazon.com/step-functions/latest/dg/service-quotas.html)

---

← [10. API Gateway](./10-api-gateway.md) · [12. CloudFront](./12-cloudfront.md) →
