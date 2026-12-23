---
title: "Serverless trong kiến trúc service"
status: done
---

# Serverless trong kiến trúc service

> [!summary] Tóm tắt 30 giây
> - Serverless: nhà cung cấp lo máy chủ và co giãn, bạn trả theo mức dùng. Gồm FaaS (Lambda), container serverless (Cloud Run, Fargate) và dịch vụ quản lý (SQS, DynamoDB).
> - Mạnh: tải thất thường, việc theo event, ít vận hành. Yếu: cold start, giới hạn thời gian và kết nối, khoá nhà cung cấp, chi phí khi tải đều và cao.
> - Vẫn là hệ phân tán: cần idempotency, timeout, tracing như mọi nơi.

## Mục lục

- [1. Các dạng](#1-các-dạng)
- [2. Vòng đời một Lambda](#2-vòng-đời-một-lambda)
- [3. Giới hạn cần biết](#3-giới-hạn-cần-biết)
- [4. Handler idempotent](#4-handler-idempotent)
- [5. Cold start](#5-cold-start)
- [6. Kết nối database](#6-kết-nối-database)
- [7. Workflow dài](#7-workflow-dài)
- [8. Khi nào dùng](#8-khi-nào-dùng)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Các dạng

| Dạng | Ví dụ | Đơn vị |
|---|---|---|
| FaaS | AWS Lambda, Azure Functions, Cloud Run functions | Hàm theo event |
| Container serverless | Cloud Run, AWS Fargate, Azure Container Apps | Container |
| Edge | Cloudflare Workers, Lambda@Edge | Hàm gần người dùng |
| Backend quản lý | SQS, EventBridge, DynamoDB, Step Functions | Dịch vụ |

## 2. Vòng đời một Lambda

```mermaid
sequenceDiagram
    participant E as Event
    participant L as Lambda service
    participant X as Execution environment
    E->>L: invoke
    L->>X: tạo môi trường (cold start): tải code, init
    X->>X: chạy handler
    X-->>L: kết quả
    E->>L: invoke tiếp
    L->>X: tái dùng môi trường ấm: chỉ chạy handler
```

Code ngoài handler chạy lúc init và được tái dùng: đặt client SDK, connection ở đó. Đừng để trạng thái của request trước rò sang request sau.

## 3. Giới hạn cần biết

Theo tài liệu AWS Lambda tại thời điểm viết (12/2026):

| Mục | Giá trị |
|---|---|
| Timeout một lần gọi | Tối đa **30 phút**. Lambda Managed Instances: tới 90 phút cho gọi bất đồng bộ và phần lớn event source mapping |
| Memory | 128 MB – 10.240 MB, 1.769 MB ≈ 1 vCPU |
| Payload đồng bộ | 6 MB request và response, streamed response tới 200 MB |
| Payload bất đồng bộ | 1 MB |
| Concurrency mặc định | 1.000 mỗi Region (tài khoản mới thấp hơn) |
| `/tmp` | 512 MB – 10.240 MB |

Giá trị này thay đổi theo thời gian (timeout từng là 15 phút): luôn tra lại trang quota. API Gateway đứng trước có timeout riêng, thường ngắn hơn nhiều.

## 4. Handler idempotent

Gọi bất đồng bộ và queue đều giao **ít nhất một lần**. Với SQS, trả về danh sách message lỗi để chỉ gửi lại phần đó (bật `ReportBatchItemFailures`).

```ts
type Record = { messageId: string; body: string };
type BatchResult = { batchItemFailures: { itemIdentifier: string }[] };

// store thật: DynamoDB conditional write hoặc unique constraint
const done = new Set<string>();

export async function handler(event: { Records: Record[] }): Promise<BatchResult> {
  const failures: BatchResult['batchItemFailures'] = [];
  for (const r of event.Records) {
    try {
      const { orderId } = JSON.parse(r.body) as { orderId: string };
      if (done.has(orderId)) continue;
      // ...tác động nghiệp vụ, với idempotency key = orderId
      done.add(orderId);
    } catch {
      failures.push({ itemIdentifier: r.messageId });
    }
  }
  return { batchItemFailures: failures };
}

const out = await handler({ Records: [
  { messageId: '1', body: '{"orderId":"a"}' },
  { messageId: '2', body: 'không phải json' },
  { messageId: '3', body: '{"orderId":"a"}' },
] });
console.log(out.batchItemFailures, done.size); // [ { itemIdentifier: '2' } ] 1
```

`Set` trong bộ nhớ chỉ để minh hoạ. Powertools for AWS Lambda có tiện ích idempotency dùng DynamoDB. Queue FIFO cần dừng ở lỗi đầu tiên để giữ thứ tự.

Cấu hình thêm: DLQ hoặc failure destination, visibility timeout lớn hơn nhiều timeout của hàm (AWS khuyên ít nhất 6 lần với SQS).

## 5. Cold start

Giảm bằng: gói nhỏ, ít dependency nạp lúc init, đủ memory (kèm CPU), **provisioned concurrency** cho đường nhạy độ trễ, hoặc **SnapStart** (chụp môi trường đã init).

SnapStart hỗ trợ Java 11+, Python 3.12+, .NET 8+. **Node.js không được hỗ trợ.** Với Node: bundle, tree-shake, khởi tạo lười phần ít dùng.

NestJS trong Lambda: khởi tạo app một lần ngoài handler, cân nhắc thời gian bootstrap DI, hoặc dùng hàm mỏng không framework cho việc nhỏ.

## 6. Kết nối database

Mỗi môi trường xử lý một request một lúc (mặc định), nên 500 invocation đồng thời có thể là 500 kết nối.

- Pool cỡ 1 trong mỗi môi trường.
- **RDS Proxy** hoặc PgBouncer để gom kết nối.
- **Reserved concurrency** để chặn hàm đè chết database.
- Cân nhắc database truy cập qua HTTP.

## 7. Workflow dài

| | Step Functions | Lambda durable functions |
|---|---|---|
| Định nghĩa | Máy trạng thái (ASL), có giao diện | Code tuần tự trong hàm |
| Cơ chế | Service điều phối | Checkpoint và replay |
| Thời lượng | Standard tới 1 năm | Một execution tới 1 năm |
| Chờ không tốn compute | Có | Có |

Với durable functions, code bị **replay**: phần ngoài step phải deterministic, side effect nằm trong step và vẫn nên idempotent. Đây là công cụ tốt cho [saga](./07-saga.md).

## 8. Khi nào dùng

| Hợp | Không hợp |
|---|---|
| Tải thất thường, có lúc bằng 0 | Tải cao đều 24/7 (tính lại chi phí) |
| Xử lý file, cron, webhook, ETL nhỏ | Kết nối sống lâu tự quản (MQTT, game server) |
| Đội nhỏ, muốn ít vận hành | Cần độ trễ đuôi rất thấp và ổn định |
| Keo dán giữa các dịch vụ cloud | Phải chạy được đa cloud/on-prem |

Container serverless là điểm giữa: giữ Dockerfile và framework, một instance phục vụ nhiều request đồng thời, co về 0 được.

## 9. Lỗi thường gặp

```text
❌ Hàm gọi hàm đồng bộ thành chuỗi (trả tiền cho thời gian chờ)
✅ Queue/event hoặc workflow

❌ Lambda ghi vào bucket rồi chính event đó kích hoạt lại → vòng lặp tốn tiền
✅ Tách bucket/prefix, đặt cảnh báo chi phí

❌ "Một Lambda cho mỗi endpoint" không tiêu chí
✅ Gom theo service, quyền IAM và cách deploy

❌ Secret trong biến môi trường dạng rõ trong repo
✅ Secrets Manager / Parameter Store
```

## 10. Câu hỏi phỏng vấn

> [!question]- Cold start là gì, giảm thế nào?
> Thời gian tạo và khởi tạo môi trường mới. Giảm package và init, tăng memory, provisioned concurrency, SnapStart cho runtime hỗ trợ.

> [!question]- Serverless có phải microservices không?
> Không. Serverless là cách **chạy**, microservices là cách **chia**. Monolith chạy trên Cloud Run vẫn là monolith.

> [!question]- Kiểm thử và debug ra sao?
> Tách logic khỏi handler để unit test, integration test với tài nguyên cloud thật trong môi trường riêng, structured log và tracing. Emulator chỉ gần đúng.

## Tham khảo

- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [Lambda SnapStart](https://docs.aws.amazon.com/lambda/latest/dg/snapstart.html)
- [Lambda với SQS: xử lý lỗi](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-errorhandling.html)
- [Lambda durable functions](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html)
- [Cloud Run](https://cloud.google.com/run/docs)

Bài trước: [Strangler fig](./13-migration-strangler-fig.md) · Bài sau: [Câu hỏi phỏng vấn](./15-interview-questions.md)
