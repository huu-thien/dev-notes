---
title: "Amazon API Gateway: request đi qua những cửa nào"
status: done
---

# Amazon API Gateway: request đi qua những cửa nào

> [!summary]
> API Gateway đứng trước backend và làm những việc API nào cũng cần: kiểm tra danh tính, giới hạn tốc độ, định tuyến, chuyển đổi request. Nó không chạy logic nghiệp vụ. Khi dùng, hai câu cần trả lời sớm là có cần tính năng chỉ REST API mới có không, và có request nào chạy lâu hơn 29 giây không.

## Mục lục

- [Đường đi của một request](#đường-đi-của-một-request)
- [REST, HTTP và WebSocket](#rest-http-và-websocket)
- [Endpoint](#endpoint)
- [Integration](#integration)
- [Giới hạn 29 giây](#giới-hạn-29-giây)
- [Xác thực](#xác-thực)
- [Throttle, usage plan và cache](#throttle-usage-plan-và-cache)
- [Triển khai](#triển-khai)
- [Chi phí và lựa chọn khác](#chi-phí-và-lựa-chọn-khác)
- [Đọc mã lỗi](#đọc-mã-lỗi)
- [Khi yêu cầu nói tới](#khi-yêu-cầu-nói-tới)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Đường đi của một request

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

Thứ tự này có ý nghĩa khi gỡ lỗi. Request bị chặn ở cửa nào thì các cửa sau không biết gì về nó. Lambda không có log nào mà client nhận 403 hoặc 429 nghĩa là request dừng ở WAF, authorizer hoặc throttle, và phải xem access log của API Gateway chứ không phải log của function.

Hai metric cho biết thời gian mất ở đâu: `Latency` là toàn bộ, `IntegrationLatency` là phần backend. Hiệu của chúng là phần của gateway và authorizer. Hiệu lớn thường do Lambda authorizer bị cold start.

## REST, HTTP và WebSocket

Tên gọi gây nhầm: cả "REST API" và "HTTP API" đều là HTTP. HTTP API ra sau, viết lại cho gọn, nhanh hơn và rẻ hơn khoảng 70%, nhưng bỏ nhiều tính năng.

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

Cách chọn nhanh: chỉ cần chuyển request tới Lambda kèm kiểm JWT thì HTTP API. Cần hạn mức theo từng khách, WAF gắn trực tiếp, kiểm tra request theo schema, cache, hoặc API private thì REST API. Đổi từ loại này sang loại kia về sau là tạo API mới, nên quyết từ đầu.

**WebSocket API** giữ kết nối thay cho bạn. Lambda không giữ được socket, nên gateway giữ, và gọi function ở mỗi message. Muốn đẩy xuống client thì gọi `@connections/{connectionId}`. Bạn phải tự lưu `connectionId` vào DynamoDB, và tự dọn khi gửi mà nhận `410 Gone`, vì `$disconnect` không đảm bảo luôn được gọi. Kết nối tối đa 2 giờ, rảnh 10 phút là đóng, nên client phải biết nối lại và gửi ping.

## Endpoint

| Endpoint | Đặc điểm | Dùng khi |
|---|---|---|
| **Edge-optimized** | Đi qua CloudFront do AWS quản lý | Client rải khắp thế giới |
| **Regional** | Trong một Region | Client cùng Region, hoặc tự đặt CloudFront phía trước; multi-Region với Route 53 |
| **Private** | Chỉ truy cập qua Interface VPC Endpoint | API nội bộ |

Edge-optimized có CloudFront phía trước nhưng là của AWS, bạn không cấu hình được. Muốn tự điều khiển cache hay WAF ở edge thì tạo Regional rồi đặt CloudFront của mình. Khi đó phải chặn việc gọi thẳng vào API, ví dụ bằng header bí mật do CloudFront thêm.

Private API cần **đủ hai thứ**: interface endpoint `execute-api` trong VPC và resource policy cho phép endpoint đó. Thiếu resource policy thì nhận 403 dù mạng đã thông.

## Integration

| Loại | Làm gì |
|---|---|
| Lambda proxy | Chuyển nguyên request vào event, function trả đúng cấu trúc |
| Lambda non-proxy | Transform bằng mapping template |
| HTTP (proxy) | Forward tới endpoint HTTP |
| AWS service | Gọi thẳng SQS, SNS, DynamoDB, Step Functions... không cần Lambda |
| Private (VPC link) | Vào ALB, NLB, (HTTP API thêm Cloud Map) trong VPC |
| Mock | Trả cứng, không backend |

Với Lambda proxy, function phải trả đúng khuôn:

```json
{
  "statusCode": 200,
  "headers": { "content-type": "application/json" },
  "body": "{\"id\": 1}"
}
```

`body` là chuỗi. Trả thẳng object thì client nhận `502 Bad Gateway` trong khi log của Lambda ghi thành công. Đây là lỗi 502 phổ biến nhất ở đây.

Tích hợp **thẳng với dịch vụ AWS** hay bị bỏ quên. Nhận webhook rồi đẩy vào SQS thì không cần Lambda ở giữa: bớt một thứ để hỏng, để trả tiền và để cold start.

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

Client nhận 202 khi message đã nằm bền trong SQS. Backend chết vài giờ cũng không mất đơn.

## Giới hạn 29 giây

Integration timeout mặc định là 29 giây với REST và 30 giây với HTTP API. REST Regional và private xin tăng được, thường phải đổi bằng quota throttle. Nhưng nâng con số này thường là chữa sai chỗ: trình duyệt, proxy, mạng di động đều có thể cắt trước, và client không phân biệt được "đang chạy" với "đã chết".

Lambda **không dừng** khi gateway bỏ cuộc. Client thấy 504 rồi gửi lại, và việc được làm hai lần. Việc lâu nên chuyển thành job: trả `202` kèm ID, client hỏi trạng thái, hoặc báo về qua webhook hay WebSocket. Cần trả dần từng phần, như chữ sinh ra từ mô hình AI, thì REST API có response streaming.

## Xác thực

| Cơ chế | Khi nào | REST | HTTP |
|---|---|---|---|
| **IAM (SigV4)** | Service/nội bộ AWS, cross-account | Có | Có |
| **Cognito user pool** | Người dùng ứng dụng đăng ký/đăng nhập | Cognito authorizer hoặc JWT | JWT authorizer |
| **JWT authorizer** | IdP OIDC/OAuth 2.0 bất kỳ | Có | Có |
| **Lambda authorizer** | Logic riêng: token lạ, header, tra DB | Có (TOKEN/REQUEST) | Có |
| **mTLS** | Client có chứng chỉ (B2B, IoT) | Có | Có |
| **Resource policy** | Giới hạn IP, VPC endpoint, account | Có | Không |

**JWT authorizer** kiểm chữ ký, hạn, issuer, audience ngay tại gateway mà không gọi code của bạn. Nó chỉ nói token hợp lệ. Người này có được xem đơn hàng số 42 hay không thì vẫn phải kiểm trong code. Bỏ quên bước này là lỗ hổng API phổ biến nhất (IDOR).

**Lambda authorizer** trả về một IAM policy và gateway cache lại, mặc định 300 giây theo token. Cache này gây một lỗi khó hiểu: authorizer trả policy chỉ cho đúng path đang gọi, người dùng gọi path thứ hai với cùng token và bị 403 từ cache. Hoặc trả policy bao trọn những gì token được phép, hoặc đưa path vào cache key.

**API key không phải xác thực.** Nó là chuỗi cố định gửi trong header, dùng để nhận ra khách thuộc gói nào.

### CORS

Trình duyệt gửi `OPTIONS` hỏi trước khi gửi request có header `Authorization` hoặc JSON. `OPTIONS` không mang token, nên đặt authorizer lên cả `OPTIONS` thì mọi thứ hỏng. Với proxy integration, *function* phải tự trả `Access-Control-Allow-Origin` trong response thật. Còn một ca làm lệch hướng điều tra: gateway trả 4xx, 5xx không kèm header CORS, và trình duyệt báo "CORS error" trong khi lỗi thật là 401 hoặc 502. Cấu hình CORS cho cả gateway response.

## Throttle, usage plan và cache

Throttle dùng **token bucket**. Xô chứa tối đa `burst` token, được rót thêm `rate` token mỗi giây, mỗi request lấy một. Mặc định 10.000 mỗi giây, burst 5.000, dùng chung cho **mọi API trong account ở Region đó** (một số Region mới thấp hơn). API nội bộ bị gọi dồn dập có thể khiến API của khách bị 429, nên hãy đặt throttle riêng cho từng stage.

Con số của gateway phải khớp với phía sau. 10.000 request mỗi giây với Lambda chạy 0,5 giây cần 5.000 concurrency, trong khi quota mặc định là 1.000. Đặt throttle ở mức mà mắt xích yếu nhất chịu được, để từ chối sớm và rẻ thay vì để database sập.

```bash
aws apigateway create-usage-plan --name partner-basic \
  --throttle rateLimit=50,burstLimit=100 \
  --quota limit=100000,period=MONTH \
  --api-stages apiId=abc123,stage=prod
```

Usage plan áp theo nguyên tắc cố gắng, không phải hàng rào tuyệt đối, nên đừng dùng làm cơ sở tính tiền khách.

Cache của REST API nằm ở stage, TTL mặc định 300 giây, tính tiền theo giờ kể cả khi rỗng. Mặc định cache key chỉ gồm path. Response phụ thuộc query string hoặc người dùng mà không khai báo vào key thì người này nhận dữ liệu của người kia.

## Triển khai

REST API có một điểm bẫy người mới: sửa trong console **chưa có tác dụng** cho tới khi deploy ra stage. Dùng IaC thì cũng phải chắc chắn có deployment mới được tạo mỗi khi định nghĩa đổi. Với Terraform là `triggers` trong `aws_api_gateway_deployment`. Canary chia phần trăm traffic của stage cho bản mới.

## Chi phí và lựa chọn khác

Tính theo request nên lúc ít tải gần như miễn phí, còn lúc tải lớn và đều thì đắt hơn ALB nhiều lần. ALB trả theo giờ cộng lượng sử dụng, lại không có trần 29 giây, nhưng không có usage plan, kiểm schema, chuyển đổi request.

| Nhu cầu | Chọn |
|---|---|
| API key, quota theo khách, validate, WAF | REST API |
| Proxy rẻ tới Lambda, JWT | HTTP API |
| Backend container, routing path/host, traffic lớn đều | [ALB](./08-elb-and-auto-scaling.md) |
| Một function, webhook đơn giản | Lambda Function URL |
| GraphQL, subscription | AWS AppSync |
| Request dài hơn giới hạn, giao thức TCP riêng | ALB/NLB |

## Đọc mã lỗi

| Client thấy | Kiểm tra |
|---|---|
| `403 {"message":"Missing Authentication Token"}` | Thường là **sai path hoặc method**, không phải thiếu token |
| `403 Forbidden` | WAF, resource policy, API key, authorizer trả Deny |
| `401 Unauthorized` | Thiếu hoặc sai token với Cognito, JWT authorizer |
| `429` | Throttle ở account, stage, usage plan, hoặc Lambda hết concurrency |
| `500` | Gateway không có quyền gọi Lambda, authorizer lỗi, mapping template sai |
| `502` | Function trả sai khuôn |
| `504` | Backend vượt integration timeout |

## Khi yêu cầu nói tới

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

> [!question]- Client nhận 504 nhưng dữ liệu vẫn được ghi, giải thích?
> Gateway ngừng chờ ở 29 giây, Lambda không biết và chạy tới cùng. Client retry thì ghi trùng. Cần idempotency key, và chuyển việc lâu sang mô hình job.

> [!question]- HTTP API hay REST API?
> HTTP API nếu chỉ cần proxy và JWT, rẻ và nhanh hơn. REST API khi cần usage plan, WAF gắn trực tiếp, validate, cache, private endpoint.

> [!question]- Đã có JWT authorizer thì backend còn phải kiểm gì?
> Quyền trên từng đối tượng. Authorizer chỉ chứng minh token hợp lệ, không biết đơn hàng 42 thuộc về ai.

> [!question]- Khi nào không cần API Gateway trước Lambda?
> Webhook đơn giản dùng Function URL. Đã có ALB cho dịch vụ khác thì thêm target Lambda. Gọi nội bộ giữa dịch vụ AWS thì dùng SDK hoặc event.

> [!question]- Vì sao đặt throttle thấp hơn quota lại có ích?
> Vì backend thường yếu hơn gateway. Từ chối sớm bằng 429 giữ cho phần request còn lại chạy bình thường, thay vì mọi request cùng chậm rồi cùng lỗi.

## Tham khảo

- [REST vs HTTP APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html)
- [Account quotas](https://docs.aws.amazon.com/apigateway/latest/developerguide/limits.html)
- [REST API quotas](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-execution-service-limits-table.html)
- [HTTP API quotas](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-quotas.html)
- [WebSocket quotas](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-execution-service-websocket-limits-table.html)

---

← [Lambda](./09-lambda.md) · [SQS, SNS, EventBridge](./11-sqs-sns-eventbridge.md) → · Liên quan: [CloudFront](./12-cloudfront.md) · [Security services](./17-security-identity-services.md)

---

← [Lambda](./09-lambda.md) · [SQS, SNS, EventBridge](./11-sqs-sns-eventbridge.md) → · Liên quan: [CloudFront](./12-cloudfront.md) · [Security services](./17-security-identity-services.md)
