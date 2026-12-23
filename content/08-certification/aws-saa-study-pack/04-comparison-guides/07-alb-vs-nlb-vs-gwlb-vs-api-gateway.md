---
title: "ALB vs NLB vs GWLB vs API Gateway"
status: done
---

# ALB vs NLB vs GWLB vs API Gateway

Đọc sau [ELB và Auto Scaling](../02-core-services/08-elb-and-auto-scaling.md) và [API Gateway](../02-core-services/10-api-gateway.md).

> [!summary] Tóm tắt 30 giây
> - **ALB**: layer 7, định tuyến theo host, path, header. Mặc định cho web và microservice.
> - **NLB**: layer 4, TCP, UDP, TLS, độ trễ thấp, **IP tĩnh mỗi AZ**, nguồn cho PrivateLink.
> - **GWLB**: chèn firewall, IDS của bên thứ ba vào đường đi (GENEVE, port 6081).
> - **API Gateway**: quản lý API (auth, throttle, API key, cache). Không phải load balancer cho server của bạn.

## Mục lục

- [Bảng so sánh nhanh](#bảng-so-sánh-nhanh)
- [Đường đi của traffic](#đường-đi-của-traffic)
- [Chi tiết từng loại](#chi-tiết-từng-loại)
- [API Gateway: REST hay HTTP API](#api-gateway-rest-hay-http-api)
- [Health check và khả năng chịu lỗi](#health-check-và-khả-năng-chịu-lỗi)
- [Khi nào chọn cái nào](#khi-nào-chọn-cái-nào)
- [Ví dụ hoàn chỉnh: listener rule của ALB](#ví-dụ-hoàn-chỉnh-listener-rule-của-alb)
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

| Tiêu chí | ALB | NLB | API Gateway |
|---|---|---|---|
| Tầng | 7 (HTTP, gRPC, WebSocket) | 4 (TCP, UDP, TLS) | 7 (REST, HTTP, WebSocket) |
| Định tuyến | Host, path, header, query | Port và protocol | Route, method |
| IP tĩnh | Không | Có, gán được Elastic IP | Không |
| AWS WAF | Có | Không | Chỉ REST API (HTTP API không) |
| Tính tiền | Giờ + LCU | Giờ + NLCU | Theo request |

GWLB không nằm trong bảng vì nó giải bài toán khác: chèn appliance vào luồng mạng ở layer 3.

## Đường đi của traffic

```mermaid
flowchart LR
  c["Client"] --> alb["ALB đọc HTTP rồi chọn target group"]
  c --> nlb["NLB chia theo flow TCP hoặc UDP"]
  c --> apigw["API Gateway xác thực và throttle"]
  alb --> t1["EC2, IP, Lambda"]
  nlb --> t2["EC2, IP, ALB"]
  apigw --> t3["Lambda, HTTP, AWS service, private integration"]
```

## Chi tiết từng loại

### Application Load Balancer

- Kết thúc connection của client rồi mở connection tới target. Target thấy IP của ALB; IP thật nằm trong `X-Forwarded-For`.
- Rule theo host, path, header, method, query, source IP. Action: forward (có weight), redirect, fixed response, xác thực OIDC hoặc Cognito.
- Target: instance, IP, **Lambda**. Cần ít nhất 2 AZ.
- Sticky session bằng cookie.

### Network Load Balancer

- Chọn target bằng flow hash, mỗi connection gắn với một target.
- Mỗi AZ một IP tĩnh. Có thể giữ source IP của client.
- Hỗ trợ Security Group (gán lúc tạo), TLS termination.
- Target có thể là **ALB**: lấy IP tĩnh của NLB kèm routing layer 7.
- Là cửa trước của **PrivateLink endpoint service**.

### Gateway Load Balancer

- Cân tải firewall, IDS/IPS, DPI. Gói tin giữ nguyên, bọc GENEVE.
- Route table đưa traffic qua **GWLB endpoint**, thường đặt trong inspection VPC.
- Cần giải pháp managed của AWS thay vì appliance bên thứ ba: **AWS Network Firewall**.

### Cross-zone load balancing

| Loại | Mặc định |
|---|---|
| ALB | Bật (tắt được ở target group) |
| NLB, GWLB | Tắt, bật được |

Khi tắt, mỗi node chỉ chia cho target trong AZ của nó. Số target lệch giữa các AZ sẽ làm tải lệch: 2 target ở AZ-a mỗi cái nhận 25%, 8 target ở AZ-b mỗi cái 6,25%.

**Classic Load Balancer** là thế hệ cũ, không chọn cho thiết kế mới.

## API Gateway: REST hay HTTP API

| Tính năng | REST API | HTTP API |
|---|---|---|
| Giá và tính năng | Đắt hơn, đầy đủ | Rẻ hơn, tối giản |
| API key, usage plan, throttle theo client | Có | Không |
| Cache, request validation | Có | Không |
| AWS WAF, resource policy | Có | Không |
| Private endpoint | Có | Không |

- Cả hai hỗ trợ IAM, Lambda authorizer, JWT.
- Integration timeout mặc định của REST API là 29 giây, tăng được cho Regional và private API. HTTP API tối đa 30 giây. REST API còn hỗ trợ response streaming.
- **WebSocket API** cho kết nối hai chiều kiểu chat.
- Việc chạy lâu: trả `202 Accepted`, đẩy vào SQS, client hỏi trạng thái sau.

## Health check và khả năng chịu lỗi

| | ALB | NLB |
|---|---|---|
| Kiểu health check | HTTP, HTTPS | TCP, HTTP, HTTPS |
| Target không khoẻ | Ngừng nhận request mới | Ngừng nhận flow mới |
| Gỡ lỗi nhanh | Mã lỗi 502, 503, 504 và access log | Metric `UnHealthyHostCount`, TCP reset |

Ý nghĩa mã lỗi thường gặp ở ALB:

- **502**: target trả response sai hoặc đóng connection giữa chừng.
- **503**: target group không có target đăng ký, hoặc không còn capacity phục vụ.
- **504**: target không trả lời trong idle timeout, hoặc không mở được connection (thường do Security Group).

Keep-alive của ứng dụng nên **dài hơn** idle timeout của ALB (mặc định 60 giây), nếu không sẽ thấy 502 lác đác.

Khi một AZ có vấn đề, **zonal shift** (qua Application Recovery Controller) đưa traffic ra khỏi AZ đó mà không phải sửa kiến trúc.

## Khi nào chọn cái nào

```mermaid
flowchart TD
  a{"Cần chèn appliance kiểm tra mọi gói tin?"} -->|"Có"| g["Gateway Load Balancer"]
  a -->|"Không"| b{"Protocol không phải HTTP, hoặc cần IP tĩnh?"}
  b -->|"Có"| n["Network Load Balancer"]
  b -->|"Không"| c{"Cần API key, quota theo client, gọi Lambda hay AWS service?"}
  c -->|"Có"| ag["API Gateway"]
  c -->|"Không"| al["Application Load Balancer"]
```

| Tín hiệu trong đề | Chọn |
|---|---|
| "route /orders và /users tới service khác nhau" | ALB |
| "hàng triệu kết nối, độ trễ cực thấp, UDP" | NLB |
| "khách hàng whitelist IP" | NLB (một Region) hoặc Global Accelerator |
| "expose service cho VPC khác mà không peering" | NLB + PrivateLink |
| "firewall của hãng thứ ba kiểm tra traffic" | GWLB |
| "usage plan cho đối tác", "serverless API" | API Gateway REST |

## Ví dụ hoàn chỉnh: listener rule của ALB

```json
{
  "Priority": 10,
  "Conditions": [
    { "Field": "path-pattern", "Values": ["/orders/*"] }
  ],
  "Actions": [
    {
      "Type": "forward",
      "ForwardConfig": {
        "TargetGroups": [
          { "TargetGroupArn": "arn:aws:elasticloadbalancing:ap-southeast-1:111122223333:targetgroup/orders-v1/aaaa", "Weight": 90 },
          { "TargetGroupArn": "arn:aws:elasticloadbalancing:ap-southeast-1:111122223333:targetgroup/orders-v2/bbbb", "Weight": 10 }
        ]
      }
    }
  ]
}
```

Đây là canary 10% trong một Region (ARN giả, chưa chạy thử). Security Group của target chỉ cho port ứng dụng từ Security Group của ALB.

## Must know for exam

- HTTP routing → ALB. TCP, UDP, IP tĩnh → NLB. Appliance → GWLB.
- ELB health check + Auto Scaling Group để thay instance lỗi: bật health check type ELB trên ASG.
- WAF gắn vào ALB, CloudFront, API Gateway REST. Không gắn vào NLB.
- **SNI** cho phép nhiều certificate trên một listener ALB hoặc NLB.

### Important

- Connection draining (deregistration delay) mặc định 300 giây.
- Lambda làm target của ALB khi chỉ cần HTTP đơn giản.

### Nice to know

- ALB xác thực người dùng qua Cognito hoặc OIDC trước khi request tới app.

## Common traps

### Trap: ALB cần IP tĩnh thì gán Elastic IP
Không làm được. Dùng NLB trước ALB hoặc Global Accelerator.

### Trap: API Gateway thay được ALB cho mọi backend
Có timeout tích hợp và tính tiền theo request. Traffic lớn, đều, tới container thì ALB thường hợp hơn.

### Trap: health check của ASG mặc định biết app chết
Mặc định ASG chỉ xem EC2 status check. Process chết mà instance vẫn chạy thì không bị thay.

## Lỗi thường gặp

- ❌ Đăng nhập lúc được lúc mất sau ALB. ✅ Đưa session ra ngoài; sticky session chỉ là giải pháp tạm.
- ❌ Ứng dụng log IP của ALB thay cho client. ✅ Đọc `X-Forwarded-For`.
- ❌ API trả 504 khi xử lý lâu. ✅ Chuyển sang xử lý bất đồng bộ.
- ❌ Health check trỏ endpoint gọi mọi dependency, một database chậm làm toàn bộ target bị loại. ✅ Health check nông, theo dõi dependency riêng.

## Mini scenario

**Tình huống:** Nhà cung cấp SaaS cần cho hàng trăm VPC khách hàng gọi dịch vụ TCP của mình mà không mở Internet, CIDR có thể trùng nhau.
**Đáp án đúng:** PrivateLink: NLB làm endpoint service, khách tạo interface endpoint.
**Vì sao:** Không cần peering, không xung đột CIDR, chỉ một chiều từ khách vào dịch vụ.

**Tình huống:** API công khai cần giới hạn số request mỗi đối tác theo gói.
**Đáp án đúng:** API Gateway REST API với API key và usage plan.
**Vì sao:** ALB và HTTP API không có usage plan.

## Key takeaways

- Chọn theo tầng giao thức trước.
- IP tĩnh và PrivateLink là dấu hiệu NLB.
- API Gateway bán tính năng quản lý API, không chỉ chuyển tiếp.

## Câu hỏi phỏng vấn

> [!question]- Layer 4 và layer 7 load balancing khác gì?
> Layer 4 quyết định theo địa chỉ và port, không đọc nội dung. Layer 7 đọc HTTP nên định tuyến theo path, header, retry, xác thực, nhưng tốn xử lý hơn.

> [!question]- Cross-zone load balancing ảnh hưởng gì?
> Cân đều theo target thay vì theo AZ. Tắt thì giảm traffic liên AZ nhưng cần số target cân bằng.

> [!question]- Connection draining để làm gì?
> Khi gỡ target, ngừng gửi request mới nhưng cho request đang chạy hoàn tất, tránh lỗi lúc deploy hay scale in.

> [!question]- API Gateway throttle thế nào?
> Token bucket theo account, stage, method, và theo usage plan cho từng API key. Vượt thì trả 429.

## Checklist tự ôn

- [ ] Nhớ mặc định cross-zone của từng loại.
- [ ] Kể được 4 tính năng REST API có mà HTTP API không.
- [ ] Vẽ được NLB + PrivateLink giữa hai account.

## Tham khảo

- [How ELB works](https://docs.aws.amazon.com/elasticloadbalancing/latest/userguide/how-elastic-load-balancing-works.html)
- [REST API và HTTP API](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html)

## Xem tiếp / Liên kết liên quan

- [High Availability](../03-architecture-patterns/01-high-availability.md)
- [Network Cheatsheet](../07-cheatsheets/06-network-cheatsheet.md)

← [Secrets Manager vs Parameter Store](./06-secrets-manager-vs-parameter-store.md) · [VPC connectivity](./08-vpc-connectivity.md) →
