---
title: "SQS, SNS, EventBridge, Step Functions: tách hệ thống ra mà không mất việc"
status: done
---

# SQS, SNS, EventBridge, Step Functions: tách hệ thống ra mà không mất việc

> [!summary]
> Khi dịch vụ A gọi thẳng B, A phải chờ B và hỏng theo B. Đặt một lớp trung gian ở giữa thì A chỉ cần giao việc xong là đi tiếp. SQS giữ việc cho tới khi có người làm, SNS báo tin cho nhiều người, EventBridge chuyển tin theo nội dung, Step Functions giữ trình tự các bước. Cái giá chung là việc có thể đến trùng, đến trễ, đến sai thứ tự.

## Mục lục

- [Bài toán](#bài-toán)
- [SQS](#sqs)
- [SNS](#sns)
- [EventBridge](#eventbridge)
- [Step Functions](#step-functions)
- [Amazon MQ và Amazon AppFlow](#amazon-mq-và-amazon-appflow)
- [Chọn dịch vụ nào](#chọn-dịch-vụ-nào)
- [Tình huống thiết kế](#tình-huống-thiết-kế)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Bài toán

API đặt hàng gọi lần lượt kho, thanh toán, email. Mỗi dịch vụ sẵn sàng 99,9% thì cả chuỗi chỉ còn khoảng 99,7%, và latency là tổng của ba. Dịch vụ email chết thì khách không đặt được hàng, dù email không liên quan gì tới việc bán.

Câu hỏi để quyết định là: *người gọi có cần kết quả ngay để trả lời không?* Trừ tiền có thể cần. Gửi email, cập nhật báo cáo, tạo hoá đơn PDF thì không, và nên ra khỏi luồng đồng bộ.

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

## SQS

### Nhận message không phải là lấy nó đi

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

`ReceiveMessage` chỉ **che** message trong thời gian visibility timeout. Consumer làm xong phải tự gọi `DeleteMessage`. Chết giữa chừng thì không ai xoá, hết thời gian che thì message hiện lại cho người khác. Nhờ vậy không mất việc, và cũng vì vậy mà việc có thể được làm hai lần:

- Consumer cần 40 giây, visibility timeout là 30. Giây thứ 30 message hiện lại, consumer khác làm song song. Đây là lỗi hay gặp nhất, và triệu chứng là "thỉnh thoảng email gửi hai lần".
- Làm xong rồi chết ngay trước khi xoá.
- Standard queue lưu nhiều bản trên nhiều máy. Một máy vắng mặt lúc bạn xoá có thể giao lại message đó sau này.

Đặt timeout dài hơn thời gian xử lý tệ nhất. Việc có thời gian khó đoán thì gọi `ChangeMessageVisibility` định kỳ như nhịp tim. Đặt quá dài cũng có giá: consumer chết thì phải chờ từng ấy mới có người khác làm.

Vì không loại bỏ được việc giao trùng, consumer phải **idempotent**. Cách chắc nhất là ghi ID nghiệp vụ vào bảng có ràng buộc unique, *trong cùng transaction* với việc cần làm. Kiểm tra trước rồi làm sau thì hai consumer vẫn có thể cùng lọt qua.

| Thuộc tính | Giá trị |
|---|---|
| Kích thước message | tối đa **1 MiB**. Lớn hơn: lưu payload ở S3, gửi con trỏ (Extended Client Library, tới 2 GB) |
| Retention | mặc định **4 ngày**, từ 60 giây đến **14 ngày** |
| Visibility timeout | mặc định **30 giây**, tối đa **12 giờ** |
| Delay (delay queue, message timer) | 0 đến **15 phút** |
| Long polling `WaitTimeSeconds` | tối đa 20 giây |
| Batch | tối đa 10 message mỗi request |

### Long polling

Short polling (mặc định) chỉ hỏi *một phần* số máy của SQS, nên có thể trả về rỗng dù queue có message. Consumer hỏi liên tục, tốn tiền cho hàng triệu câu trả lời rỗng. Đặt `WaitTimeSeconds` bằng 20 thì request được giữ lại tới khi có message và hỏi mọi máy. Gần như không có lý do gì để không bật.

### Hàng đợi dài ra thì sao

Hàng đợi hấp thụ được đợt tải ngắn, không chữa được tình trạng thiếu năng lực kéo dài. Nhận 1.000 message mỗi giây, xử lý được 900, thì mỗi giờ tồn thêm 360.000. Sau sự cố 1 giờ, hệ thống có năng lực gấp đôi lượng vào cần thêm 1 giờ nữa mới hết tồn, còn nếu chỉ dư 10% thì cần 10 giờ. Vì vậy phải có năng lực dư để đuổi kịp.

Metric cần đặt alarm là `ApproximateAgeOfOldestMessage`, vì nó nói đúng điều người dùng cảm nhận: việc cũ nhất đã chờ bao lâu. Số lượng message thì không nói được điều đó.

Với worker EC2, ECS thì scale theo backlog trên mỗi máy, xem [Auto Scaling](./08-elb-and-auto-scaling.md). Với Lambda, xem [phần event source mapping](./09-lambda.md#ai-retry-khi-lỗi).

### Dead-letter queue

Một message mà code không bao giờ xử lý được (JSON hỏng, đơn không tồn tại) sẽ quay vòng tới khi hết retention. Đặt `maxReceiveCount` để sau vài lần nó sang DLQ.

```json
{
  "RedrivePolicy": {
    "deadLetterTargetArn": "arn:aws:sqs:ap-southeast-1:123456789012:orders-dlq",
    "maxReceiveCount": "5"
  }
}
```

DLQ không ai xem thì chỉ là chỗ mất dữ liệu chậm hơn. Đặt alarm khi nó có *một* message. Với standard queue, tuổi message tính từ lúc vào queue **gốc**, nên message nằm 3 ngày rồi mới sang DLQ có retention 4 ngày thì chỉ còn 1 ngày để cứu. Đặt retention DLQ 14 ngày. Sửa lỗi xong thì redrive trả về queue gốc.

### Standard hay FIFO

| Tiêu chí | Standard | FIFO (tên kết thúc `.fifo`) |
|---|---|---|
| Giao message | at-least-once, có thể trùng | exactly-once processing trong cửa sổ dedup 5 phút |
| Thứ tự | best-effort | đúng thứ tự **trong một `MessageGroupId`** |
| Throughput | gần như không giới hạn | 300 request/giây mỗi API, 3.000 message/giây với batch. **High throughput mode** tới 70.000 TPS (700.000 message/giây khi batch) ở us-east-1, us-west-2, eu-west-1, region khác thấp hơn |
| Song song | tuỳ số consumer | số message group đang hoạt động |

FIFO giữ thứ tự **trong từng `MessageGroupId`**. Khi một message của nhóm đang được xử lý, các message sau của nhóm đó bị giữ lại. Suy ra số nhóm chính là mức song song: dùng một group ID cho tất cả thì chỉ một consumer làm được việc. Dùng `orderId` làm group thì mỗi đơn đúng thứ tự còn các đơn chạy song song. Một message lỗi cũng chặn cả nhóm của nó.

"Exactly-once" của FIFO nói về phía *gửi*: gửi lại cùng deduplication ID trong 5 phút thì không tạo bản thứ hai. Phía nhận, visibility timeout hết hạn giữa chừng thì vẫn bị xử lý lại. Nên FIFO không miễn cho bạn việc viết idempotent.

Thường thì điều cần không phải là thứ tự mà là "đừng để bản cũ ghi đè bản mới". Gắn số phiên bản vào message và bỏ qua bản cũ hơn cái đã lưu thì standard queue là đủ.

**Fair queue** là tính năng của standard queue: gắn `MessageGroupId` theo khách, một khách đổ vào 1 triệu message sẽ không làm khách khác phải chờ hết. Nó không giữ thứ tự.

## SNS

SNS nhận một message và đẩy bản sao cho mọi subscriber. Nó không lưu lại để đọc sau. Subscriber giao không được thì SNS thử lại: với SQS và Lambda là hơn 100.000 lần trong 23 ngày, với HTTP endpoint của bạn chỉ 50 lần trong khoảng 6 giờ. Hết lượt thì message bị bỏ, trừ khi *subscription* có DLQ.

Mẫu dùng chính là **SNS sang nhiều SQS**. Publisher chỉ biết một topic, mỗi đội có queue riêng với tốc độ, retry, DLQ của mình. Thêm đội thứ tư không phải sửa publisher.

```json
{ "country": ["VN", "SG"], "amount": [{ "numeric": [">=", 100] }] }
```

Filter policy cho subscriber chỉ nhận thứ nó cần. Khi queue im lặng không nhận gì, có ba chỗ cần xem: queue policy chưa cho `sns.amazonaws.com` gửi vào, queue mã hoá bằng `aws/sqs` hoặc customer key mà key policy chưa cho SNS dùng, hoặc filter policy không khớp. Riêng `aws/sqs` không sửa policy được nên phải chuyển sang customer managed key.

`RawMessageDelivery` bỏ lớp vỏ JSON của SNS. Quên bật thì consumer phải parse hai lần, và lỗi `undefined` ở consumer thường do đây.

## EventBridge

SNS lọc theo thuộc tính và có throughput rất lớn. EventBridge mạnh hơn ở phần định tuyến: khớp mẫu trên toàn bộ nội dung sự kiện, nhận sẵn sự kiện của dịch vụ AWS và đối tác SaaS, gửi tới nhiều loại đích hơn, có archive và replay. Đổi lại, độ trễ cao hơn và giá mỗi sự kiện cao hơn.

```json
{
  "source": ["com.example.orders"],
  "detail-type": ["OrderCreated"],
  "detail": { "total": [{ "numeric": [">", 1000] }] }
}
```

Mẫu khớp là AND giữa các trường, OR giữa các giá trị trong mảng. Thiếu trường nghĩa là không quan tâm trường đó. Mẫu chỉ có `source` thì nhận *mọi* sự kiện của nguồn ấy, kể cả loại thêm vào năm sau.

| Mục | Classic bus |
|---|---|
| Kích thước sự kiện | tối đa **1 MB** (một vài region còn 256 KB) |
| Target mỗi rule | 5 (không tăng được). Cần nhiều hơn thì target vào SNS |
| Rule mỗi bus | mặc định 300 (một vài region 100) |
| Retry mặc định tới target | tối đa 24 giờ và 185 lần, hết thì vào DLQ nếu có cấu hình |

Đích lỗi thì EventBridge thử lại trong 24 giờ, tối đa 185 lần, rồi **bỏ sự kiện**. Không có DLQ trên target thì bạn không biết đã mất. Muốn chắc chắn và có đệm thì đặt SQS làm target.

### Hai loại event bus

- **Default bus và Custom Event Bus - Classic**: rule + target. Default bus nhận sự kiện của AWS service. Đây là mô hình đề thi mô tả.
- **Custom Event Bus** (loại mới): consumer tạo **subscriber**, bus lưu sự kiện 1 đến 365 ngày, hỗ trợ giao đúng thứ tự, đọc lại từ quá khứ, payload không phải JSON. AWS khuyên dùng cho ứng dụng mới, còn Classic vẫn hoạt động.

**Scheduler** dùng cho cron và lịch một lần, có múi giờ, chịu được hàng triệu lịch. "Nhắc khách sau 30 ngày" là tạo một lịch rồi quên đi, không cần job quét bảng mỗi phút. **Pipes** nối một nguồn với một đích kèm lọc và làm giàu dữ liệu, thay cho Lambda chỉ có việc chuyển tiếp.

### Ghi database rồi mới gửi sự kiện

```js
await db.insert(order);
await sns.publish(orderCreated); // tiến trình chết ngay trước dòng này thì sao?
```

Đơn đã có mà kho không bao giờ biết. Đảo thứ tự cũng sai: sự kiện đã gửi mà ghi đơn thất bại. Không có transaction nào bao được cả hai hệ thống. Cách giải là **transactional outbox**: ghi đơn và một dòng sự kiện vào bảng `outbox` trong *cùng* transaction, rồi một tiến trình khác đọc bảng đó và gửi. Có thể gửi trùng nhưng không bao giờ mất. Với DynamoDB, Streams chính là outbox có sẵn.

## Step Functions

Quy trình gồm giữ hàng, trừ tiền, gửi email, trong đó trừ tiền lỗi thì phải trả hàng lại. Viết bằng các Lambda gọi nhau thì trạng thái nằm rải rác, không ai trả lời được "đơn 42 đang ở bước nào". Step Functions giữ trạng thái đó ở một chỗ, tự retry theo khai báo, và lưu lịch sử từng bước.

```mermaid
flowchart TD
    A[Giữ hàng] --> B[Trừ tiền]
    B -->|thành công| C[Gửi email]
    B -->|Catch lỗi| D[Trả lại hàng]
    D --> E[Đơn thất bại]
```

Nhánh trả hàng là **bù trừ** (saga). Không rollback được giao dịch trải trên nhiều dịch vụ, chỉ có thể làm hành động ngược lại. Hành động bù cũng có thể lỗi, nên nó phải retry được và idempotent.

| Tiêu chí | Standard | Express |
|---|---|---|
| Thời gian tối đa | **1 năm** | **5 phút** |
| Ngữ nghĩa | exactly-once cho mỗi bước | at-least-once (async), at-most-once (sync) |
| Tính tiền | theo state transition | theo số lần chạy, thời gian, bộ nhớ |
| Lịch sử | xem được trong console | gửi CloudWatch Logs |
| Dùng cho | đơn hàng, phê duyệt, ETL dài | xử lý sự kiện tần suất cao |

Standard tính tiền theo số lần chuyển trạng thái. Vòng lặp 1 triệu phần tử, mỗi phần tử 5 bước là 5 triệu lần chuyển, tốn khoảng 125 USD theo giá us-east-1. Với việc nhiều và ngắn thì dùng Express. Payload giữa các bước tối đa 256 KiB, lớn hơn thì để trong S3 và truyền key.

`.waitForTaskToken` dừng quy trình chờ con người duyệt mà không tốn compute. Luôn đặt timeout cho bước này, nếu không quy trình có thể treo tới 1 năm.

### Orchestration và choreography

Choreography: mỗi dịch vụ tự phản ứng với sự kiện. Thêm người nghe rất dễ, nhưng không nơi nào mô tả toàn bộ luồng, và khi hỏng phải ghép log của năm dịch vụ. Orchestration: một nơi biết mọi bước, dễ theo dõi và bù trừ, nhưng nơi đó phải sửa mỗi khi luồng đổi. Thực tế thường kết hợp: bên trong một nghiệp vụ dùng Step Functions, giữa các nghiệp vụ dùng sự kiện.

## Amazon MQ và Amazon AppFlow

### Amazon MQ

Managed broker **Apache ActiveMQ** hoặc **RabbitMQ**, hỗ trợ giao thức chuẩn (AMQP, MQTT, STOMP, OpenWire, JMS). Chọn khi **migrate ứng dụng đang dùng broker** và không muốn sửa code. Ứng dụng viết mới trên AWS thì SQS/SNS đơn giản hơn.

- HA: ActiveMQ dùng cặp active/standby ở hai AZ, RabbitMQ dùng cluster 3 node.
- Broker chạy trong VPC, tính tiền theo instance giờ, không serverless.

### Amazon AppFlow

Chuyển dữ liệu giữa SaaS (Salesforce, SAP, Slack, Zendesk...) và AWS (S3, Redshift) theo lịch, theo sự kiện hoặc chạy tay, có lọc, map trường, mã hoá, hỗ trợ PrivateLink với nguồn phù hợp. Đề nói "đồng bộ dữ liệu Salesforce vào S3, không viết code" thì chọn AppFlow.

## Chọn dịch vụ nào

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

SQS xoá message sau khi xử lý, nên không đọc lại được và không cho nhiều nhóm cùng đọc. Cần hai điều đó thì là bài toán stream, xem [Kinesis và MSK](./18-analytics-and-streaming.md). So sánh kỹ hơn ở [đây](../04-comparison-guides/03-sqs-vs-sns-vs-eventbridge.md).

## Tình huống thiết kế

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

## Câu hỏi phỏng vấn

> [!question]- Khách báo nhận email hai lần, tìm nguyên nhân ở đâu?
> So thời gian xử lý với visibility timeout, xem `ApproximateReceiveCount` trong log. Batch Lambda có một message lỗi cũng làm các message kia chạy lại. Sửa cấu hình, và vẫn phải làm consumer idempotent vì không có cấu hình nào loại bỏ hết.

> [!question]- FIFO queue chậm, làm sao tăng?
> Kiểm tra số message group trước. Một group thì buộc phải tuần tự. Chia group theo thực thể, dùng batch, rồi mới bật high throughput mode.

> [!question]- Ba dịch vụ cùng đọc một queue để cùng nhận đơn, đúng không?
> Sai. Mỗi message chỉ một bên nhận, nên mỗi dịch vụ được khoảng một phần ba số đơn. Cần SNS fan-out sang ba queue.

> [!question]- Làm sao không mất sự kiện giữa database và message broker?
> Transactional outbox, hoặc đọc change stream của database. Ghi hai nơi độc lập luôn có khoảng hở.

> [!question]- Khi nào chọn EventBridge thay vì SNS?
> Khi cần khớp theo nội dung, nhận sự kiện AWS hoặc SaaS, replay, nhiều loại đích. SNS khi cần đẩy lượng rất lớn với độ trễ thấp, hoặc gửi SMS, email, push.

## Tham khảo

- [SQS message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html)
- [SNS large message payloads](https://docs.aws.amazon.com/sns/latest/dg/large-message-payloads.html)
- [EventBridge quotas](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-quota.html)
- [EventBridge Custom Event Bus](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-custom-bus.html)
- [Step Functions quotas](https://docs.aws.amazon.com/step-functions/latest/dg/service-quotas.html)

---

← [10. API Gateway](./10-api-gateway.md) · [12. CloudFront](./12-cloudfront.md) →
- [SQS at-least-once delivery](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html)
- [Avoiding insurmountable queue backlogs](https://aws.amazon.com/builders-library/avoiding-insurmountable-queue-backlogs/)
- [SNS message delivery retries](https://docs.aws.amazon.com/sns/latest/dg/sns-message-delivery-retries.html)

---

← [10. API Gateway](./10-api-gateway.md) · [12. CloudFront](./12-cloudfront.md) →
