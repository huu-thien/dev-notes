---
title: AWS Lambda
status: done
---

# AWS Lambda

> [!summary] Tóm tắt 30 giây
> - Serverless compute chạy theo event; trả theo request và thời gian chạy.
> - Giới hạn (12/2026): timeout **30 phút** (trước đây 15), memory 128 MB–10.240 MB (CPU tỉ lệ theo memory), `/tmp` tới 10 GB, payload sync 6 MB / async 1 MB, concurrency mặc định **1.000 mỗi Region**.
> - 3 kiểu gọi: **synchronous**, **asynchronous** (tự retry 2 lần), **event source mapping** (Lambda poll SQS, Kinesis, DynamoDB Streams...).
> - Mọi kiểu đều có thể chạy trùng → code phải **idempotent**.
> - Cold start: **SnapStart** (Java, Python, .NET) hoặc **provisioned concurrency**.

## Mục lục

- [Mục tiêu học](#mục-tiêu-học)
- [Execution environment](#execution-environment)
- [Giới hạn cần nhớ](#giới-hạn-cần-nhớ)
- [Ba kiểu invocation](#ba-kiểu-invocation)
- [Concurrency](#concurrency)
- [Cold start](#cold-start)
- [Lambda trong VPC và database](#lambda-trong-vpc-và-database)
- [Đóng gói, version và triển khai](#đóng-gói-version-và-triển-khai)
- [Ví dụ: xử lý SQS idempotent](#ví-dụ-xử-lý-sqs-idempotent)
- [Các biến thể mới](#các-biến-thể-mới)
- [Chọn compute nào](#chọn-compute-nào)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Exam focus](#exam-focus)
- [Mini scenarios](#mini-scenarios)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)

## Mục tiêu học

- Hiểu vòng đời execution environment và hệ quả (state, cold start).
- Biết retry/lỗi của từng kiểu invocation.
- Tính concurrency và dùng reserved/provisioned đúng chỗ.

## Execution environment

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

- Một environment xử lý **một request tại một thời điểm** (trừ Managed Instances).
- Code ngoài handler chạy lúc Init và được dùng lại khi warm → đặt SDK client, connection, config ở đó.
- Không được dựa vào memory hay `/tmp` để giữ state giữa các lần gọi.
- Thời gian Init của function on-demand được tính phí (từ 08/2025), nên package gọn là tiết kiệm thật.

```javascript
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

const db = new DynamoDBClient({}); // Init: dùng lại khi warm

export const handler = async (event, context) => {
  console.log("request", context.awsRequestId);
  return { statusCode: 200, body: "ok" };
};
```

## Giới hạn cần nhớ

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

> Nhiều câu hỏi và tài liệu cũ vẫn ghi timeout 15 phút. Quy tắc làm đề: việc kéo dài hàng giờ → không phải một invocation Lambda thường (chọn ECS/Fargate, AWS Batch, hoặc Step Functions chia nhỏ).

Kiến trúc: `x86_64` hoặc `arm64` (Graviton, giá trên hiệu năng tốt hơn). Tăng memory thường làm function chạy nhanh hơn, đôi khi **rẻ hơn** — đo bằng AWS Lambda Power Tuning.

## Ba kiểu invocation

| | Synchronous | Asynchronous | Event source mapping |
|---|---|---|---|
| Ví dụ | API Gateway, ALB, Function URL, SDK | S3, SNS, EventBridge | SQS, Kinesis, DynamoDB Streams, MSK, Amazon MQ |
| Ai retry | Caller | Lambda: thêm 2 lần (chờ 1 rồi 2 phút) | Theo nguồn |
| Lỗi cuối đi đâu | Trả về caller | On-failure destination hoặc DLQ | SQS DLQ; stream: on-failure destination |
| Payload | 6 MB | 1 MB | Theo batch |

**Async:** event vào hàng đợi nội bộ. Bị throttle hoặc lỗi hệ thống thì Lambda thử lại tới **6 giờ** (backoff 1 s → 5 phút). Cấu hình được số lần retry (0–2) và max event age. **Destinations** (on-success/on-failure) giàu thông tin hơn DLQ.

**SQS:**

- Visibility timeout của queue ≥ **6 lần** function timeout (cộng batch window).
- Batch: standard tới 10.000, FIFO tới 10. Lỗi một message thì **cả batch** quay lại — bật **ReportBatchItemFailures**.
- DLQ đặt ở **queue**, `maxReceiveCount` ≥ 5.
- **Maximum concurrency** của mapping để không nuốt hết concurrency; **provisioned mode** khi cần scale nhanh.

**Stream (Kinesis, DynamoDB):** xử lý theo thứ tự trong shard; một record lỗi có thể **chặn cả shard** — dùng bisect batch, maximum retry/age, on-failure destination. **Event filtering** loại event không cần trước khi invoke.

## Concurrency

```
Concurrency = request mỗi giây × thời gian xử lý trung bình (giây)
```

5.000 rps × 0,2 s = **1.000** environment đồng thời.

| | Reserved concurrency | Provisioned concurrency |
|---|---|---|
| Làm gì | Giữ riêng **và** giới hạn trần cho function | Khởi tạo sẵn environment |
| Giảm cold start | Không | Có |
| Phí | Không | Có |

- Function không reserved chia nhau phần còn lại; luôn phải chừa ít nhất 100 unreserved.
- Reserved = 0 → tắt function (dùng khẩn cấp).
- Ngoài concurrency còn trần **request/giây = 10 × concurrency quota**: hàm 20 ms vẫn có thể bị throttle.
- Vượt trần → `429 TooManyRequestsException`.
- Provisioned concurrency auto scale được theo lịch hoặc utilization.

## Cold start

| Cách giảm | Ghi chú |
|---|---|
| Package nhỏ, ít dependency, init lười | Luôn làm trước |
| Tăng memory (thêm CPU khi init) | Đơn giản |
| **SnapStart** | Java 11+, Python 3.12+, .NET 8+; snapshot sau init. Không đi cùng provisioned concurrency, EFS, `/tmp` > 512 MB. Java không tính thêm; Python/.NET có phí cache và restore. Chỉ trên version đã publish |
| **Provisioned concurrency** | Khi cần độ trễ ổn định hai chữ số mili giây |

Với SnapStart, giá trị ngẫu nhiên, ID duy nhất, connection tạo lúc init bị sao chép sang nhiều environment — phải tạo lại sau restore.

## Lambda trong VPC và database

- Mặc định function ở mạng do Lambda quản lý: gọi được Internet và AWS API, **không** vào được resource private.
- Gắn VPC (subnet + SG) để vào RDS/ElastiCache. Khi đó muốn ra Internet cần **NAT Gateway** ở private subnet (đặt function vào public subnet **không** cho nó public IP). Gọi S3/DynamoDB qua Gateway Endpoint — xem [VPC](./06-vpc.md).
- RDS: dùng [RDS Proxy](./04-rds-aurora.md#rds-proxy).
- File dùng chung/model lớn: mount **EFS** (hoặc S3 Files).

Quyền: **execution role** (function được làm gì) khác **resource-based policy** (ai được invoke). Bí mật lấy từ [Secrets Manager / Parameter Store](./14-kms-secrets-manager-parameter-store.md), không để plaintext trong env var.

## Đóng gói, version và triển khai

- Runtime hỗ trợ gồm Node.js, Python, Java, .NET, Ruby, và OS-only (`provided.al2023`) cho Go, Rust. Kiểm tra bảng deprecation trước khi chọn.
- **Version** bất biến; **alias** trỏ tới version, chia trọng số được → canary, rollback tức thì. CodeDeploy tự động hoá việc này.
- IaC: **AWS SAM**, CloudFormation, CDK, Terraform.
- **Function URL**: HTTPS endpoint đơn giản, auth IAM hoặc public. **Lambda@Edge / CloudFront Functions** chạy logic ở edge.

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

Quan sát: log vào CloudWatch Logs (nên JSON), metric `Errors`, `Throttles`, `Duration`, `ConcurrentExecutions`, `IteratorAge`; trace bằng X-Ray/OpenTelemetry.

## Ví dụ: xử lý SQS idempotent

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

Khi side effect nằm ngoài DynamoDB (gọi cổng thanh toán), cần lưu trạng thái `IN_PROGRESS`/`DONE` hoặc truyền idempotency key cho bên thứ ba. Powertools for AWS Lambda có sẵn utility này.

## Các biến thể mới

| Tính năng | Giải quyết | Ghi chú |
|---|---|---|
| **Durable functions** | Workflow nhiều bước ngay trong code, chạy tới **1 năm**, chờ không tốn compute | Checkpoint/replay; code giữa các step phải deterministic. So với [Step Functions](./11-sqs-sns-eventbridge.md): gắn chặt code vs điều phối trực quan nhiều service |
| **Lambda Managed Instances** | Chạy function trên EC2 trong account, giá kiểu EC2, một environment xử lý đồng thời nhiều request | Async/event source tới 90 phút |
| **Lambda MicroVMs** | Môi trường cô lập chạy tới 8 giờ | Ví dụ chạy code do AI sinh |
| **Lambda Web Functions** | Chạy web server HTTP serverless | Mới ra cuối 2026 |

Các tính năng này rất mới, chưa nên giả định đề thi hỏi tới.

## Chọn compute nào

| Tiêu chí | Lambda | ECS/EKS trên Fargate | EC2 |
|---|---|---|---|
| Quản lý server | Không | Không | Có |
| Thời gian chạy | ≤ 30 phút mỗi invocation | Không giới hạn | Không giới hạn |
| Scale về 0 | Có | Được với ECS service desired 0 | Được, chậm |
| Tải đều 24/7 lớn | Thường đắt hơn | Hợp | Rẻ nhất khi tối ưu |
| Kiểm soát OS, GPU | Hạn chế | Trung bình | Đầy đủ |

Xem [Lambda vs ECS vs EC2](../04-comparison-guides/04-lambda-vs-ecs-vs-ec2.md) và [ECS, EKS, Fargate](./15-ecs-eks-fargate.md).

## Lỗi thường gặp

❌ Function ghi vào chính bucket/queue kích hoạt nó → vòng lặp vô hạn.
✅ Tách bucket/prefix (Lambda có phát hiện loop cho một số nguồn, đừng dựa vào nó).

❌ Lambda gọi Lambda đồng bộ để nối chuỗi.
✅ SQS, Step Functions, hoặc durable functions.

❌ Visibility timeout bằng function timeout.
✅ Gấp 6 lần.

❌ Gắn VPC rồi hỏi vì sao không ra Internet.
✅ NAT Gateway hoặc VPC Endpoint.

❌ Nghĩ reserved concurrency làm hết cold start.
✅ Đó là việc của provisioned concurrency/SnapStart.

❌ Lambda tự gọi mình liên tục làm worker nền.
✅ Event source mapping, hoặc ECS/Fargate.

## Exam focus

### Must know for exam

- Stateless, event-driven; không hợp job quá dài hay giữ kết nối lâu.
- Sync vs async vs poll; DLQ/destination.
- Reserved (giới hạn/bảo đảm) vs provisioned (làm ấm).
- Lambda + RDS → RDS Proxy; Lambda trong VPC → NAT/endpoint.

### Important

- CPU theo memory, layers, alias canary, SnapStart.

### Nice to know

- Durable functions, Managed Instances, MicroVMs, Web Functions.

## Mini scenarios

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

> [!question]- Cold start gồm những gì?
> Tạo environment, tải code, khởi động runtime và extension, chạy code ngoài handler. Phần bạn kiểm soát được chủ yếu là kích thước package và code init.

> [!question]- Vì sao phải idempotent dù hàm không lỗi?
> Hàng đợi async và SQS standard giao at-least-once; timeout hay mất response cũng khiến caller retry.

> [!question]- Lambda đẩy quá tải database, xử lý sao?
> RDS Proxy, giới hạn concurrency (reserved hoặc maximum concurrency của mapping), đặt SQS làm đệm, batch ghi.

## Checklist tự ôn

- [ ] Tôi nhớ các giới hạn chính và biết chỗ tra lại.
- [ ] Tôi nói được retry của cả ba kiểu invocation.
- [ ] Tôi tính được concurrency từ rps và duration.
- [ ] Tôi chọn đúng SnapStart, provisioned, reserved.

## Tham khảo

- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [Concurrency](https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html)
- [Async error handling](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html)
- [SQS event source mapping](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html)
- [SnapStart](https://docs.aws.amazon.com/lambda/latest/dg/snapstart.html)
- [Durable functions](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html)

---

← [ELB và Auto Scaling](./08-elb-and-auto-scaling.md) · [API Gateway](./10-api-gateway.md) → · Liên quan: [SQS, SNS, EventBridge](./11-sqs-sns-eventbridge.md) · [S3](./03-s3.md) · [DynamoDB](./05-dynamodb.md)
