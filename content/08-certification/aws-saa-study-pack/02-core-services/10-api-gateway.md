---
title: Amazon API Gateway
status: done
---

# Amazon API Gateway

> [!summary] Tóm tắt 30 giây
> - "Cửa vào" managed cho API: routing, auth, throttling, caching, transform. Không chạy business logic.
> - 3 loại: **REST API** (đầy đủ tính năng), **HTTP API** (gọn, rẻ hơn), **WebSocket API** (hai chiều).
> - API key + usage plan, cache, WAF, request validation, private endpoint → **REST API**.
> - Throttle mặc định account/Region: **10.000 rps, burst 5.000** → vượt thì `429`.
> - Payload 10 MB; timeout tích hợp 29 s (REST, tăng được cho Regional/private) và 30 s (HTTP API).

## Mục lục

- [Mục tiêu học](#mục-tiêu-học)
- [Request đi qua API Gateway](#request-đi-qua-api-gateway)
- [REST, HTTP và WebSocket](#rest-http-và-websocket)
- [Endpoint type và custom domain](#endpoint-type-và-custom-domain)
- [Integration](#integration)
- [Authorization](#authorization)
- [Throttling, usage plan và cache](#throttling-usage-plan-và-cache)
- [Triển khai, quan sát và lỗi](#triển-khai-quan-sát-và-lỗi)
- [Chi phí và lựa chọn thay thế](#chi-phí-và-lựa-chọn-thay-thế)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Exam focus](#exam-focus)
- [Mini scenarios](#mini-scenarios)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)

## Mục tiêu học

- Chọn đúng loại API, endpoint type, cơ chế auth.
- Hiểu throttling nhiều tầng và giới hạn timeout.
- Biết khi nào ALB, Function URL, AppSync hợp hơn.

## Request đi qua API Gateway

```mermaid
flowchart LR
  C["Client"] --> W["WAF (REST)"]
  W --> A["Authorization"]
  A --> T["Throttling / usage plan"]
  T --> CA{"Cache hit?"}
  CA -->|co| C
  CA -->|khong| V["Validate + transform"]
  V --> I["Integration: Lambda, HTTP, AWS service, VPC"]
```

## REST, HTTP và WebSocket

| Tính năng | REST API | HTTP API |
|---|---|---|
| Endpoint edge-optimized / private | Có | Không (chỉ Regional) |
| API key, usage plan, giới hạn theo client | Có | Không |
| AWS WAF, resource policy | Có | Không |
| Request validation, body transform (VTL) | Có | Không (chỉ parameter mapping) |
| Caching, canary release | Có | Không |
| X-Ray, execution log | Có | Không |
| Response streaming, mock integration | Có | Không |
| JWT, IAM, Lambda authorizer, mTLS | Có | Có |
| Auto deploy | Không | Có |
| Giá và độ trễ | Cao hơn | Thấp hơn |

**WebSocket API:** kết nối hai chiều cho chat, thông báo realtime. Route theo nội dung message (`$connect`, `$disconnect`, `$default`, route tuỳ chỉnh); backend đẩy ngược bằng `@connections` API. Message tối đa 128 KB (frame 32 KB), kết nối tối đa 2 giờ, idle 10 phút. Lưu `connectionId` trong DynamoDB.

## Endpoint type và custom domain

| Endpoint | Đặc điểm | Dùng khi |
|---|---|---|
| **Edge-optimized** | Đi qua CloudFront do AWS quản lý | Client rải khắp thế giới |
| **Regional** | Trong một Region | Client cùng Region, hoặc tự đặt CloudFront phía trước; multi-Region với Route 53 |
| **Private** | Chỉ truy cập qua Interface VPC Endpoint | API nội bộ |

- **Custom domain** + chứng chỉ ACM (edge: chứng chỉ ở `us-east-1`; Regional: cùng Region). Có private custom domain và routing rule.
- Multi-Region active-active: hai Regional API cùng custom domain + [Route 53](./07-route53.md) latency/failover.

## Integration

| Loại | Làm gì |
|---|---|
| Lambda proxy | Chuyển nguyên request vào event, function trả đúng cấu trúc |
| Lambda non-proxy | Transform bằng mapping template |
| HTTP (proxy) | Forward tới endpoint HTTP |
| AWS service | Gọi thẳng SQS, SNS, DynamoDB, Step Functions... không cần Lambda |
| Private (VPC link) | Vào ALB, NLB, (HTTP API thêm Cloud Map) trong VPC |
| Mock | Trả cứng, không backend |

Lambda proxy phải trả:

```json
{
  "statusCode": 200,
  "headers": { "content-type": "application/json" },
  "body": "{\"id\": 1}"
}
```

`body` là **string**; sai cấu trúc → client nhận `502`.

**Pattern đệm tải:** API Gateway → SQS (AWS service integration) → Lambda/worker. Trả `202 Accepted` ngay, hấp thụ spike, không mất request.

```mermaid
sequenceDiagram
  participant C as Client
  participant G as API Gateway
  participant Q as SQS
  participant W as Worker
  C->>G: POST /orders
  G->>Q: SendMessage
  G-->>C: 202 Accepted
  W->>Q: poll
  W->>W: xu ly
```

## Authorization

| Cơ chế | Khi nào | REST | HTTP |
|---|---|---|---|
| **IAM (SigV4)** | Service/nội bộ AWS, cross-account | Có | Có |
| **Cognito user pool** | Người dùng ứng dụng đăng ký/đăng nhập | Cognito authorizer hoặc JWT | JWT authorizer |
| **JWT authorizer** | IdP OIDC/OAuth 2.0 bất kỳ | Có | Có |
| **Lambda authorizer** | Logic riêng: token lạ, header, tra DB | Có (TOKEN/REQUEST) | Có |
| **mTLS** | Client có chứng chỉ (B2B, IoT) | Có | Có |
| **Resource policy** | Giới hạn IP, VPC endpoint, account | Có | Không |

> **API key không phải cơ chế xác thực.** Nó để nhận diện client cho usage plan; luôn kết hợp với một authorizer.

CORS phải bật khi browser gọi khác origin: trả `Access-Control-Allow-*` và xử lý preflight `OPTIONS` (với proxy integration, function phải tự trả header ở response thật).

## Throttling, usage plan và cache

Token bucket, áp từ rộng tới hẹp:

1. Account/Region: 10.000 rps, burst 5.000 (một số Region mới: 2.500/1.250), dùng chung mọi API.
2. Stage / route / method.
3. Usage plan theo API key: rate, burst, **quota** ngày/tuần/tháng (REST).

Vượt → `429 Too Many Requests`; client retry với exponential backoff và jitter. Quota usage plan là best-effort, không dùng làm hàng rào chi phí tuyệt đối.

```bash
aws apigateway create-usage-plan --name partner-basic \
  --throttle rateLimit=50,burstLimit=100 \
  --quota limit=100000,period=MONTH \
  --api-stages apiId=abc123,stage=prod
```

**Cache (REST):** theo stage, TTL mặc định 300 s, tối đa 3600 s, response ≤ 1 MB, tính phí theo dung lượng cache. Cache key phải gồm tham số làm thay đổi kết quả (kể cả danh tính người dùng), nếu không sẽ trả nhầm dữ liệu người khác.

| Cache ở đâu | Lợi ích |
|---|---|
| CloudFront | Gần người dùng nhất |
| API Gateway | Giảm gọi backend trong Region |
| DAX / ElastiCache | Giảm tải database |

## Triển khai, quan sát và lỗi

- REST: sửa xong phải **deploy** ra **stage** (`dev`, `prod`); stage variable trỏ Lambda alias khác nhau; **canary** chia % traffic.
- IaC bằng SAM/CloudFormation/Terraform, import OpenAPI.
- Metric: `Count`, `4XXError`, `5XXError`, `Latency`, `IntegrationLatency` (chênh lệch = overhead của gateway).

| Mã | Nguyên nhân hay gặp |
|---|---|
| 401 / 403 | Token sai; thiếu quyền, WAF chặn, sai API key |
| 429 | Throttle hoặc hết quota |
| 502 | Lambda trả sai định dạng |
| 504 | Backend quá integration timeout |

Việc lâu hơn timeout: trả `202` + job id rồi poll/webhook, dùng WebSocket, hoặc response streaming (REST).

## Chi phí và lựa chọn thay thế

API Gateway tính theo số request (WebSocket: message và phút kết nối). Traffic rất lớn và đều thì ALB thường rẻ hơn.

| Nhu cầu | Chọn |
|---|---|
| API key, quota theo khách, validate, WAF | REST API |
| Proxy rẻ tới Lambda, JWT | HTTP API |
| Backend container, routing path/host, traffic lớn đều | [ALB](./08-elb-and-auto-scaling.md) |
| Một function, webhook đơn giản | Lambda Function URL |
| GraphQL, subscription | AWS AppSync |
| Request dài hơn giới hạn, giao thức TCP riêng | ALB/NLB |

## Lỗi thường gặp

❌ Coi API key là bảo mật.
✅ Thêm IAM/JWT/Lambda authorizer.

❌ Chọn HTTP API rồi cần usage plan hoặc WAF.
✅ Chọn REST API (hoặc đặt CloudFront + WAF trước HTTP API).

❌ Chờ đồng bộ tác vụ 2 phút.
✅ Bất đồng bộ qua SQS/Step Functions.

❌ Chỉ nâng throttle API mà quên concurrency Lambda (10.000 rps × 0,5 s = 5.000 > 1.000).
✅ Tính cả chuỗi, đặt throttle bảo vệ backend.

❌ Private API không có Interface Endpoint và resource policy.
✅ Cần cả hai.

## Exam focus

### Must know for exam

- Serverless API = API Gateway + Lambda + DynamoDB.
- Throttling/usage plan/API key bảo vệ backend và phân hạng khách.
- Cognito authorizer cho người dùng cuối; IAM cho service; Lambda authorizer cho logic riêng.
- Edge-optimized vs Regional vs Private.

### Important

- Cache giảm gọi backend; SQS đệm spike; HTTP API rẻ hơn.

### Nice to know

- Response streaming, developer portal, routing rule.

## Mini scenarios

**Tình huống:** Bán API cho đối tác theo gói, mỗi đối tác một hạn mức tháng.
**Đáp án đúng:** REST API, usage plan + API key, thêm authorizer.
**Vì sao:** Chỉ REST API có usage plan.

**Tình huống:** Flash sale tạo spike làm database quá tải, không được mất đơn.
**Đáp án đúng:** API Gateway → SQS → consumer có giới hạn concurrency.
**Vì sao:** Queue đệm; throttle đơn thuần sẽ từ chối đơn.

**Tình huống:** API nội bộ chỉ cho VPC công ty gọi.
**Đáp án đúng:** Private REST API + Interface Endpoint + resource policy.
**Vì sao:** Không lộ ra Internet.

## Câu hỏi phỏng vấn

> [!question]- Vì sao có 29 giây và xử lý tác vụ dài thế nào?
> Đó là integration timeout mặc định. Chuyển sang mô hình job: nhận request, đẩy queue, trả job id, client poll hoặc nhận webhook/WebSocket. Tăng quota được cho REST Regional/private nhưng đánh đổi throttle account.

> [!question]- Throttling và authorization khác gì?
> Authorization trả lời "ai được gọi"; throttling trả lời "gọi bao nhiêu".

> [!question]- Khi nào không cần API Gateway trước Lambda?
> Gọi nội bộ bằng SDK/event, webhook đơn giản dùng Function URL, hoặc đã có ALB.

## Checklist tự ôn

- [ ] Tôi chọn đúng REST/HTTP/WebSocket.
- [ ] Tôi chọn đúng endpoint type và authorizer.
- [ ] Tôi giải thích các tầng throttle và mã 429/502/504.
- [ ] Tôi biết khi nào ALB hoặc Function URL hợp hơn.

## Tham khảo

- [REST vs HTTP APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html)
- [Account quotas](https://docs.aws.amazon.com/apigateway/latest/developerguide/limits.html)
- [REST API quotas](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-execution-service-limits-table.html)
- [HTTP API quotas](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-quotas.html)
- [WebSocket quotas](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-execution-service-websocket-limits-table.html)

---

← [Lambda](./09-lambda.md) · [SQS, SNS, EventBridge](./11-sqs-sns-eventbridge.md) → · Liên quan: [CloudFront](./12-cloudfront.md) · [Security services](./17-security-identity-services.md)
