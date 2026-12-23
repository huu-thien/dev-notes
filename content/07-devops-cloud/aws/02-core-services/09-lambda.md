---
title: "AWS Lambda: vòng đời, concurrency và cách nó hỏng"
status: done
---

# AWS Lambda: vòng đời, concurrency và cách nó hỏng

> [!summary]
> Lambda chạy một bản sao code của bạn cho **mỗi request đồng thời**. Không có hàng đợi trong tiến trình, không có hai request chia nhau một bản. Từ quy tắc này suy ra cách tính concurrency, vì sao có cold start, vì sao database hết kết nối. Phần còn lại phải nắm là ai chịu trách nhiệm retry khi lỗi, vì nó khác nhau ở từng kiểu gọi.

## Mục lục

- [Vòng đời một execution environment](#vòng-đời-một-execution-environment)
- [Bộ nhớ và CPU](#bộ-nhớ-và-cpu)
- [Concurrency](#concurrency)
- [Cold start](#cold-start)
- [Ai retry khi lỗi](#ai-retry-khi-lỗi)
- [Lambda và mạng](#lambda-và-mạng)
- [Quyền và đóng gói](#quyền-và-đóng-gói)
- [Các biến thể mới](#các-biến-thể-mới)
- [Khi nào Lambda không hợp](#khi-nào-lambda-không-hợp)
- [Gỡ lỗi](#gỡ-lỗi)
- [Khi yêu cầu nói tới](#khi-yêu-cầu-nói-tới)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Vòng đời một execution environment

```mermaid
sequenceDiagram
  participant E as Event
  participant L as Lambda service
  participant X as Execution environment
  E->>L: invoke
  L->>X: Init (tai code, khoi dong runtime, chay code ngoai handler)
  L->>X: Invoke handler
  X-->>L: response
  Note over X: dong bang, co the tai su dung
  E->>L: invoke tiep
  L->>X: Invoke handler (warm)
```

Mỗi môi trường là một microVM riêng (Firecracker). Khi cần thêm, Lambda tạo microVM, tải code, khởi động runtime, chạy phần code **ngoài handler**, rồi gọi handler. Toàn bộ phần trước handler là **cold start**.

Handler trả về thì môi trường bị **đóng băng**, không bị xoá. CPU dừng hẳn, bộ nhớ giữ nguyên. Có request tiếp theo thì rã đông và gọi handler luôn. Điều này giải thích nhiều hành vi trông kỳ quặc:

- Client SDK, kết nối database tạo ngoài handler dùng lại được giữa các lần gọi.
- **Biến toàn cục cũng sống qua các lần gọi.** Lưu thông tin người dùng vào biến module là để lộ sang request của người khác.
- `setTimeout` hay promise không `await` bị dừng giữa chừng khi handler trả về, rồi chạy tiếp ở *lần gọi sau*, có khi vài phút sau. Log xuất hiện nhầm request, kết nối thì đã chết.
- Kết nối TCP để đông lạnh lâu bị phía kia đóng. Lần gọi sau dùng nó thì gặp `ECONNRESET`.
- `/tmp` cũng còn lại. Ghi file mà không xoá thì tới một ngày nó đầy.

Không có gì đảm bảo môi trường sống bao lâu, nên chỉ được coi chúng là cache.

```javascript
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

const db = new DynamoDBClient({}); // Init: dùng lại khi warm

export const handler = async (event, context) => {
  console.log("request", context.awsRequestId);
  return { statusCode: 200, body: "ok" };
};
```

Pha Init bị giới hạn 10 giây với function thường. Quá thì Lambda chạy lại Init trong lần gọi đầu, tính vào timeout của function. Thời gian Init được tính tiền.

## Bộ nhớ và CPU

CPU cấp theo tỉ lệ bộ nhớ: 1.769 MB tương đương một vCPU. Function 128 MB chỉ được khoảng 7% một vCPU. Vì tính tiền theo GB-giây, tăng bộ nhớ gấp đôi mà chạy nhanh gấp đôi thì **giá không đổi**:

| Bộ nhớ | Thời gian (việc nặng CPU) | GB-giây |
|---|---|---|
| 128 MB | 11,0 giây | 1,38 |
| 512 MB | 2,8 giây | 1,40 |
| 1.769 MB | 0,8 giây | 1,38 |

Quá 1.769 MB thì phải có code chạy nhiều luồng mới hưởng thêm. Function chủ yếu ngồi chờ mạng thì tăng bộ nhớ không giúp gì, và bạn đang trả tiền cho việc chờ. Bảng trên là số minh hoạ. Dùng AWS Lambda Power Tuning để đo function thật.

| Tài nguyên | Giá trị |
|---|---|
| Timeout | Tối đa 1.800 s (30 phút); mặc định 3 s |
| Memory | 128–10.240 MB; 1.769 MB ≈ 1 vCPU |
| `/tmp` | 512 MB–10.240 MB |
| Payload | Sync 6 MB mỗi chiều; async 1 MB; response streaming 200 MB |
| Package | zip 50 MB (upload trực tiếp), 250 MB giải nén; container image 10 GB |
| Layers | 5 mỗi function |
| Environment variables | 4 KB tổng |
| Concurrency | 1.000 mỗi Region (tăng được); account mới thấp hơn |
| Tốc độ scale | +1.000 environment mỗi 10 giây, mỗi function |

Timeout tối đa hiện là 30 phút. Rất nhiều tài liệu và câu hỏi thi vẫn ghi 15 phút, và con số đó đúng cho tới năm 2026.

## Concurrency

```text
concurrency = số request mỗi giây × thời gian xử lý (giây)
```

5.000 request mỗi giây, mỗi cái 200 ms, cần 1.000 môi trường cùng lúc, vừa đúng quota mặc định của cả account trong một Region. Điều đáng sợ của công thức là vế sau. API bên thứ ba chậm từ 200 ms lên 2 giây thì concurrency cần **tăng gấp 10** dù traffic không đổi. Quota cạn, và mọi function khác trong account cũng bị `429`. Vì vậy phải đặt timeout ngắn cho mọi lời gọi ra ngoài.

Mỗi function tăng được tối đa 1.000 môi trường mỗi 10 giây. Ngoài ra còn trần request mỗi giây bằng 10 lần concurrency, nên function chạy 20 ms có thể bị throttle dù concurrency còn dư.

| | Reserved concurrency | Provisioned concurrency |
|---|---|---|
| Làm gì | Giữ riêng **và** giới hạn trần cho function | Khởi tạo sẵn environment |
| Giảm cold start | Không | Có |
| Phí | Không | Có |

**Reserved** vừa giữ phần vừa là trần. Dùng nó để bảo vệ hệ thống phía sau (database chỉ chịu 50 kết nối thì reserved 50), để một function batch không ăn hết phần của API, và đặt bằng 0 là công tắc ngắt khẩn cấp. **Provisioned** giữ sẵn môi trường đã Init xong và tính tiền kể cả khi rảnh.

## Cold start

Cold start xảy ra khi *số request đồng thời tăng*, không chỉ khi function lâu không dùng. Hệ thống đang chạy 100 môi trường mà đợt tải đẩy lên 300 thì 200 request gặp cold start. Mẹo "ping mỗi 5 phút" chỉ giữ ấm **một** môi trường nên gần như vô dụng với API có tải.

Thứ tự nên làm: bớt dependency và chỉ import phần cần, tăng bộ nhớ (Init cũng dùng CPU), rồi mới tới tính năng trả tiền:

| Cách giảm | Ghi chú |
|---|---|
| Package nhỏ, ít dependency, init lười | Luôn làm trước |
| Tăng memory (thêm CPU khi init) | Đơn giản |
| **SnapStart** | Java 11+, Python 3.12+, .NET 8+; snapshot sau init. Không đi cùng provisioned concurrency, EFS, `/tmp` > 512 MB. Java không tính thêm; Python/.NET có phí cache và restore. Chỉ trên version đã publish |
| **Provisioned concurrency** | Khi cần độ trễ ổn định hai chữ số mili giây |

SnapStart chụp lại bộ nhớ sau Init rồi phục hồi bản chụp cho mọi môi trường mới. Vì tất cả sinh ra từ một bản, những gì đáng lẽ duy nhất sẽ trùng nhau: hạt giống số ngẫu nhiên, UUID, token tạm, kết nối. Tạo chúng trong handler hoặc trong hook sau restore.

## Ai retry khi lỗi

Đây là phần quyết định bạn có mất dữ liệu hay không.

| | Synchronous | Asynchronous | Event source mapping |
|---|---|---|---|
| Ví dụ | API Gateway, ALB, Function URL, SDK | S3, SNS, EventBridge | SQS, Kinesis, DynamoDB Streams, MSK, Amazon MQ |
| Ai retry | Caller | Lambda: thêm 2 lần (chờ 1 rồi 2 phút) | Theo nguồn |
| Lỗi cuối đi đâu | Trả về caller | On-failure destination hoặc DLQ | SQS DLQ; stream: on-failure destination |
| Payload | 6 MB | 1 MB | Theo batch |

### Gọi đồng bộ

Lambda không retry. Lỗi trả thẳng cho người gọi. Bẫy nằm ở phía client: API Gateway timeout ở 29 giây, client thấy lỗi và gửi lại, trong khi function vẫn chạy tiếp và ghi database thành công. Thế là có hai đơn hàng.

### Gọi bất đồng bộ

S3, SNS, EventBridge đưa event vào hàng đợi nội bộ của Lambda và nhận 202 ngay. Code ném lỗi thì Lambda thử lại 2 lần nữa, chờ 1 phút rồi 2 phút. Bị throttle thì thử lại tới 6 giờ. Hết lượt thì event **bị vứt im lặng**, trừ khi có on-failure destination hoặc DLQ. Function bất đồng bộ nào ở production cũng nên có một trong hai.

### Lambda tự đi lấy (event source mapping)

Với **SQS**, một đội poller của Lambda long-poll queue, gom batch rồi gọi function. Bắt đầu với 5 lần gọi song song, tăng tới 300 mỗi phút. Thành công thì Lambda xoá message. Có lỗi thì không xoá, và message hiện lại khi hết visibility timeout.

- Mặc định một message lỗi làm **cả batch** quay lại, 9 message đã xử lý xong bị làm lại. Bật `ReportBatchItemFailures`.
- Visibility timeout nên gấp 6 lần timeout của function, để Lambda còn chỗ thử lại khi bị throttle.
- `maxReceiveCount` quá thấp (1 hoặc 2) đẩy message tốt vào DLQ chỉ vì function bị throttle. Đặt từ 5.
- Bảo vệ database bằng **maximum concurrency** của mapping, tốt hơn reserved concurrency, vì poller sẽ lấy chậm lại thay vì lấy rồi bị từ chối.

Với **Kinesis và DynamoDB Streams**, thứ tự trong shard phải giữ, nên một record lỗi chặn mọi record sau nó. Mặc định thử lại cho tới khi record hết hạn: một bản ghi hỏng làm đứng cả luồng nhiều giờ, thậm chí nhiều ngày. Luôn đặt số lần retry tối đa, bật bisect batch để cô lập record hỏng, và có on-failure destination. Theo dõi `IteratorAge`, số này tăng dần nghĩa là đang tụt lại.

### Vì vậy phải idempotent

Cả ba đường đều có thể chạy một event hai lần, kể cả khi không có lỗi nào. Function phải cho cùng kết quả khi nhận trùng:

```javascript
import { DynamoDBClient, PutItemCommand } from "@aws-sdk/client-dynamodb";
const db = new DynamoDBClient({});

export const handler = async (event) => {
  const batchItemFailures = [];
  for (const record of event.Records) {
    const { paymentId, amount } = JSON.parse(record.body);
    try {
      await db.send(new PutItemCommand({
        TableName: process.env.TABLE,
        Item: { PK: { S: `PAY#${paymentId}` }, amount: { N: String(amount) } },
        ConditionExpression: "attribute_not_exists(PK)",
      }));
    } catch (error) {
      if (error.name === "ConditionalCheckFailedException") continue; // đã xử lý
      console.error(error);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
};
```

Đoạn trên đúng khi việc cần làm *chính là* lần ghi vào DynamoDB. Nếu còn gọi cổng thanh toán thì có thể chết giữa hai bước. Khi đó ghi trạng thái `IN_PROGRESS` trước, gọi với idempotency key, rồi ghi `DONE`. Powertools for AWS Lambda đã làm sẵn phần này.

## Lambda và mạng

Mặc định function chạy trong mạng của Lambda: ra được Internet, không vào được VPC của bạn. Gắn VPC thì ngược lại. Lambda dùng chung **Hyperplane ENI** cho mỗi cặp subnet và security group, nên gắn VPC không còn làm cold start chậm thêm 10 giây như trước 2019.

Gắn function vào *public* subnet cũng không ra được Internet, vì ENI đó không có public IP. Cần private subnet cộng NAT Gateway, hoặc VPC endpoint nếu chỉ gọi dịch vụ AWS. Chỉ gắn VPC khi thật sự cần vào tài nguyên private.

Hyperplane ENI không bị xoá ngay khi xoá function, nên xoá subnet hoặc security group (hoặc `terraform destroy`) có thể kẹt một lúc.

Với RDS thì dùng [RDS Proxy](./04-rds-aurora.md#kết-nối-và-rds-proxy) và để pool trong mỗi môi trường bằng 1, vì mỗi môi trường chỉ xử lý một request.

## Quyền và đóng gói

Hai chiều quyền dễ lẫn: **execution role** nói function được làm gì, **resource-based policy** của function nói ai được gọi nó. S3 không kích hoạt được function thường do thiếu vế thứ hai.

**Version** là bản đóng băng của code và cấu hình, **alias** là con trỏ tới version. Trỏ API vào alias `live` thì deploy là chuyển con trỏ, chia được 5% cho bản mới, và quay lại trong vài giây. Trỏ thẳng vào `$LATEST` thì mỗi lần cập nhật code là lên production ngay.

```yaml
Resources:
  ResizeFn:
    Type: AWS::Serverless::Function
    Properties:
      Runtime: nodejs24.x
      Handler: index.handler
      Timeout: 60
      MemorySize: 1024
      Events:
        Upload:
          Type: SQS
          Properties:
            Queue: !GetAtt UploadQueue.Arn
            FunctionResponseTypes: [ReportBatchItemFailures]
```

Bí mật lấy từ Secrets Manager hoặc Parameter Store lúc Init và cache lại, đặt TTL để nhận giá trị mới khi xoay vòng. Biến môi trường hiện rõ với ai có quyền đọc cấu hình function.

## Các biến thể mới

| Tính năng | Giải quyết | Ghi chú |
|---|---|---|
| **Durable functions** | Workflow nhiều bước ngay trong code, chạy tới **1 năm**, chờ không tốn compute | Checkpoint/replay; code giữa các step phải deterministic. So với [Step Functions](./11-sqs-sns-eventbridge.md): gắn chặt code vs điều phối trực quan nhiều service |
| **Lambda Managed Instances** | Chạy function trên EC2 trong account, giá kiểu EC2, một environment xử lý đồng thời nhiều request | Async/event source tới 90 phút |
| **Lambda MicroVMs** | Môi trường cô lập chạy tới 8 giờ | Ví dụ chạy code do AI sinh |
| **Lambda Web Functions** | Chạy web server HTTP serverless | Mới ra cuối 2026 |

## Khi nào Lambda không hợp

| Tiêu chí | Lambda | ECS/EKS trên Fargate | EC2 |
|---|---|---|---|
| Quản lý server | Không | Không | Có |
| Thời gian chạy | ≤ 30 phút mỗi invocation | Không giới hạn | Không giới hạn |
| Scale về 0 | Có | Được với ECS service desired 0 | Được, chậm |
| Tải đều 24/7 lớn | Thường đắt hơn | Hợp | Rẻ nhất khi tối ưu |
| Kiểm soát OS, GPU | Hạn chế | Trung bình | Đầy đủ |

Về chi phí, Lambda thắng khi có nhiều thời gian không có request. Tải đều cả ngày với một function chạy gần như liên tục thì container rẻ hơn, có khi vài lần. Các dấu hiệu khác là việc dài hơn 30 phút, giữ kết nối lâu, cần GPU, hoặc latency đuôi phải rất ổn định. So sánh: [Lambda, ECS, EC2](../04-comparison-guides/04-lambda-vs-ecs-vs-ec2.md).

## Gỡ lỗi

| Triệu chứng | Nghĩ tới |
|---|---|
| `Task timed out` khi gọi AWS API | Function trong VPC không có NAT hoặc endpoint |
| `Runtime exited ... signal: killed` | Hết bộ nhớ, xem `Max Memory Used` ở dòng REPORT |
| p99 cao, p50 thấp | Cold start: lọc log có `Init Duration` |
| Event mất không dấu vết | Gọi async, hết retry, không có destination: xem `AsyncEventsDropped` |
| `429` ở function không có tải | Function khác dùng hết concurrency của account |
| Chạy mãi, hoá đơn tăng | Function ghi vào chính nguồn kích hoạt nó. Đặt reserved concurrency bằng 0 rồi mới điều tra |

## Khi yêu cầu nói tới

**Tình huống:** Upload ảnh lên S3 cần tạo thumbnail, tải rất giật.
**Đáp án đúng:** S3 event → (SQS) → Lambda.
**Vì sao:** Event-driven, scale theo số file; SQS làm đệm và cho phép retry/DLQ.

**Tình huống:** API thanh toán dùng Java, giờ cao điểm p99 vọt do cold start.
**Đáp án đúng:** SnapStart; nếu cần độ trễ chặt hơn thì provisioned concurrency.
**Vì sao:** Giải quyết init mà vẫn giữ serverless.

**Tình huống:** Một function xử lý hàng loạt làm API quan trọng bị throttle.
**Đáp án đúng:** Đặt reserved concurrency cho API, hoặc giới hạn concurrency của function batch.
**Vì sao:** Cả account dùng chung pool.

**Tình huống:** Job ETL chạy 3 giờ.
**Đáp án đúng:** AWS Batch hoặc ECS/Fargate.
**Vì sao:** Vượt timeout của một invocation.

## Câu hỏi phỏng vấn

> [!question]- Traffic không đổi mà Lambda bị throttle, vì sao?
> Concurrency bằng request mỗi giây nhân thời gian chạy. Một phụ thuộc chậm đi làm thời gian chạy dài ra. Kiểm tra `Duration`, đặt timeout cho lời gọi ngoài, và reserved concurrency cho function quan trọng.

> [!question]- Reserved khác provisioned concurrency thế nào?
> Reserved chia phần và đặt trần trong quota, miễn phí, không giảm cold start. Provisioned tạo sẵn môi trường đã Init, trả tiền theo giờ.

> [!question]- Lambda có xử lý đúng một lần không?
> Không. Hàng đợi async và SQS standard giao ít nhất một lần, và timeout phía client cũng gây gọi lại. Đúng một lần là kết quả của code idempotent, không phải của dịch vụ.

> [!question]- Một message SQS cứ lỗi mãi, chuyện gì xảy ra?
> Nó hiện lại sau mỗi visibility timeout tới khi vượt `maxReceiveCount` rồi sang DLQ. Không có DLQ thì quay vòng tới khi hết retention. Với FIFO, nó còn chặn cả message group.

> [!question]- Tăng memory có làm đắt hơn không?
> Không nhất thiết. Việc nặng CPU chạy nhanh lên tương ứng nên giá gần như không đổi, có khi rẻ hơn. Việc chờ mạng thì đắt hơn. Phải đo.

## Tham khảo

- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [Concurrency](https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html)
- [Async error handling](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html)
- [SQS event source mapping](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html)
- [SnapStart](https://docs.aws.amazon.com/lambda/latest/dg/snapstart.html)
- [Durable functions](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html)

---

← [ELB và Auto Scaling](./08-elb-and-auto-scaling.md) · [API Gateway](./10-api-gateway.md) → · Liên quan: [SQS, SNS, EventBridge](./11-sqs-sns-eventbridge.md) · [S3](./03-s3.md) · [DynamoDB](./05-dynamodb.md)
- [Execution environment lifecycle](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html)
- [Concurrency và scaling](https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html)
- [SQS event source mapping: scaling](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-scaling.html)
- [Async error handling](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html)

---

← [ELB và Auto Scaling](./08-elb-and-auto-scaling.md) · [API Gateway](./10-api-gateway.md) → · Liên quan: [SQS, SNS, EventBridge](./11-sqs-sns-eventbridge.md) · [S3](./03-s3.md) · [DynamoDB](./05-dynamodb.md)
