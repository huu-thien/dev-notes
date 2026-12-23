---
title: "CloudFront vs Route 53 vs Global Accelerator"
status: done
---

# CloudFront vs Route 53 vs Global Accelerator

Đọc sau [Route 53](../02-core-services/07-route53.md) và [CloudFront](../02-core-services/12-cloudfront.md).

> [!summary] Tóm tắt 30 giây
> - **Route 53** trả lời DNS: client nên đến **đâu**. Không đụng vào traffic.
> - **CloudFront** là CDN: proxy HTTP ở edge, **cache** nội dung.
> - **Global Accelerator** đưa traffic TCP, UDP vào mạng AWS sớm nhất qua **2 static anycast IPv4**, không cache.
> - Ba dịch vụ bổ sung nhau, thường dùng cùng nhau.

## Mục lục

- [Bảng so sánh nhanh](#bảng-so-sánh-nhanh)
- [Đường đi của request](#đường-đi-của-request)
- [Route 53](#route-53)
- [CloudFront](#cloudfront)
- [Global Accelerator](#global-accelerator)
- [Khi nào chọn cái nào](#khi-nào-chọn-cái-nào)
- [Ví dụ hoàn chỉnh: website toàn cầu](#ví-dụ-hoàn-chỉnh-website-toàn-cầu)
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

| Tiêu chí | Route 53 | CloudFront | Global Accelerator |
|---|---|---|---|
| Tầng | DNS | HTTP, HTTPS (kể cả WebSocket, gRPC) | TCP, UDP |
| Trên đường đi của data | Không | Có, proxy | Có, proxy |
| Cache | Không (chỉ TTL của DNS) | Có | Không |
| IP cố định | Trả về IP của bạn | Mặc định thay đổi, có tuỳ chọn Anycast static IP | 2 IPv4 (4 địa chỉ nếu dual-stack) |
| Chuyển đổi khi lỗi | Health check, chờ TTL | Origin failover theo từng request | Đổi endpoint nhanh, client giữ nguyên IP |

## Đường đi của request

```mermaid
sequenceDiagram
  participant U as Client
  participant R as Route 53
  participant E as Edge AWS
  participant O as Origin trong Region
  U->>R: hỏi IP của app.example.com
  R-->>U: trả record theo routing policy
  U->>E: kết nối tới edge gần nhất
  alt CloudFront cache hit
    E-->>U: trả từ cache
  else cache miss hoặc Global Accelerator
    E->>O: chuyển qua mạng backbone AWS
    O-->>E: response
    E-->>U: response
  end
```

## Route 53

### Routing policy

| Policy | Quyết định theo | Ví dụ |
|---|---|---|
| Simple | Một record | Một website |
| Weighted | Tỉ lệ | Canary 90/10 |
| Latency | Region có độ trễ thấp nhất | API đa Region |
| Failover | Primary còn healthy không | Active-passive |
| Geolocation | Vị trí người dùng | Nội dung theo quốc gia, tuân thủ |
| Geoproximity | Khoảng cách, chỉnh bằng bias | Dời tải giữa các Region |
| Multivalue answer | Trả tới 8 record healthy | Cân bằng thô phía client |
| IP-based | Dải IP nguồn | Định tuyến theo ISP |

Ngoài ra có **AZ-affinity** cho private hosted zone (mới, ít khả năng xuất hiện trong đề cũ).

- **Alias record**: trỏ tới ALB, CloudFront, S3 website, Global Accelerator. Dùng được ở **zone apex** (`example.com`), không tính phí query tới tài nguyên AWS. CNAME không đặt được ở apex.
- **Health check** có thể theo endpoint, theo CloudWatch alarm, hoặc tổng hợp nhiều health check.
- Failover chịu ảnh hưởng **TTL** và cache của resolver, client.

## CloudFront

- **Origin**: S3, ALB, custom HTTP server, Lambda function URL, API Gateway.
- **Cache behavior** theo path pattern, mỗi behavior có cache policy riêng.
- **Origin Access Control (OAC)** để S3 bucket chỉ cho CloudFront đọc. OAI là cách cũ.
- **VPC origins**: origin là ALB, NLB, EC2 trong private subnet, không cần public.
- **Signed URL, signed cookie** cho nội dung riêng tư. **Geo restriction** chặn theo quốc gia.
- **AWS WAF** gắn được vào distribution. Certificate ACM cho CloudFront phải ở **us-east-1**.
- Nội dung không cache được vẫn hưởng lợi một phần: TLS kết thúc ở edge, connection tới origin được tái sử dụng, đi qua backbone AWS.

### Code chạy ở edge

| | CloudFront Functions | Lambda@Edge |
|---|---|---|
| Ngôn ngữ | JavaScript | Node.js, Python |
| Sự kiện | Viewer request, response | Viewer và origin, request và response |
| Thời gian | Dưới 1 ms | Tới 30 giây |
| Dùng cho | Rewrite URL, header, redirect, check token | Gọi AWS SDK, xử lý body, logic nặng |

## Global Accelerator

- Endpoint: **ALB, NLB, EC2, Elastic IP** ở một hoặc nhiều Region. ALB có thể là internal.
- **Endpoint group** theo Region, có **traffic dial** (phần trăm) và **weight** cho từng endpoint. Dùng cho blue/green đa Region.
- Health check tự chuyển traffic sang endpoint lành mạnh mà không phụ thuộc DNS cache.
- Giữ được client IP với ALB, EC2 (tuỳ cấu hình).
- **Custom routing accelerator**: ánh xạ người dùng tới đúng một EC2 cụ thể (game, VoIP).

## Khi nào chọn cái nào

```mermaid
flowchart TD
  a{"Traffic là HTTP và nội dung cache được?"} -->|"Có"| cf["CloudFront"]
  a -->|"Không"| b{"UDP, TCP không phải HTTP, hoặc cần IP tĩnh?"}
  b -->|"Có"| ga["Global Accelerator"]
  b -->|"Không, chỉ cần chọn endpoint"| r["Route 53 routing policy"]
  cf --> dns["Vẫn dùng Route 53 alias cho domain"]
  ga --> dns
```

| Tín hiệu trong đề | Chọn |
|---|---|
| "static content toàn cầu", "giảm tải origin" | CloudFront |
| "whitelist 2 IP cố định trên firewall", "game UDP", "VoIP", "failover đa Region trong vài giây" | Global Accelerator |
| "người dùng EU vào Region EU vì luật" | Route 53 geolocation |
| "chuyển 10% traffic sang phiên bản mới" | Route 53 weighted, hoặc ALB weighted target group trong một Region |
| "upload file lớn từ xa vào S3" | S3 Transfer Acceleration (dùng edge CloudFront) |

## Ví dụ hoàn chỉnh: website toàn cầu

```mermaid
flowchart LR
  u["Người dùng"] --> dns["Route 53 alias"]
  u --> cf["CloudFront kèm WAF"]
  cf -->|"/static/*"| s3["S3 riêng tư qua OAC"]
  cf -->|"/api/*"| alb["ALB qua VPC origin"]
  alb --> app["ECS tasks"]
```

Bucket policy cho OAC (ID giả):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "cloudfront.amazonaws.com" },
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::example-static-assets/*",
      "Condition": {
        "StringEquals": {
          "AWS:SourceArn": "arn:aws:cloudfront::111122223333:distribution/E1EXAMPLE"
        }
      }
    }
  ]
}
```

CloudFront function thêm `index.html` cho URL dạng thư mục:

```javascript
function handler(event) {
  var request = event.request;
  if (request.uri.endsWith('/')) {
    request.uri += 'index.html';
  }
  return request;
}
```

## Must know for exam

- CloudFront = cache ở edge. Global Accelerator = IP tĩnh và mạng AWS cho TCP, UDP. Route 53 = DNS.
- S3 riêng tư sau CloudFront dùng OAC.
- Alias cho zone apex.
- Failover DNS không tức thời.

### Important

- ALB không có IP tĩnh cố định theo cách NLB có Elastic IP. Cần IP tĩnh cho ứng dụng HTTP: Global Accelerator trước ALB, hoặc NLB trước ALB.
- CloudFront origin group cho failover origin.

### Nice to know

- CloudFront có Anycast static IP (phải xin cấp, price class toàn bộ edge) và gói giá flat-rate. Đề cũ coi CloudFront là không có IP tĩnh.
- Application Recovery Controller cho failover chủ động qua data plane.

## Common traps

### Trap: Route 53 tăng tốc đường truyền
Latency routing chỉ chọn endpoint. Gói tin vẫn đi Internet công cộng tới đó.

### Trap: CloudFront chỉ cho static
CloudFront dùng được cho API và nội dung động, chỉ là lợi ích cache thấp.

### Trap: Global Accelerator là CDN
Không lưu gì cả, mọi request đều tới origin.

### Trap: invalidation là cách deploy bình thường
Đặt tên file kèm hash để cache lâu và không cần invalidate. Invalidation dành cho sửa khẩn.

## Lỗi thường gặp

- ❌ Bucket public để CloudFront đọc. ✅ Block Public Access bật, dùng OAC.
- ❌ Certificate cho CloudFront tạo ở ap-southeast-1 và không chọn được. ✅ Tạo ở us-east-1.
- ❌ Cache trang cá nhân hoá mà cache key không gồm thông tin user, người này thấy dữ liệu người kia. ✅ Không cache, hoặc đưa đúng header, cookie vào cache key.
- ❌ TTL DNS 1 ngày rồi mong failover trong 1 phút. ✅ TTL thấp (ví dụ 60 giây), hoặc dùng Global Accelerator.

## Mini scenario

**Tình huống:** Ứng dụng giao dịch dùng TCP riêng ở 2 Region, khách hàng doanh nghiệp chỉ cho phép IP cố định, cần failover nhanh.
**Đáp án đúng:** Global Accelerator trước NLB ở mỗi Region.
**Vì sao:** Static anycast IP, không phụ thuộc DNS TTL, hỗ trợ TCP không phải HTTP.

**Tình huống:** Người dùng toàn cầu tải video đã lưu ở S3, chi phí và tải S3 cao.
**Đáp án đúng:** CloudFront trước S3.
**Vì sao:** Cache ở edge giảm request tới S3 và rút ngắn đường tải.

## Key takeaways

- Hỏi: chỉ cần chọn đích, cần cache, hay cần đường truyền và IP tĩnh.
- Route 53 thường vẫn có mặt dù dùng CloudFront hay Global Accelerator.
- Dữ liệu cá nhân hoá không tự nhanh hơn nhờ CDN.

## Câu hỏi phỏng vấn

> [!question]- Anycast khác gì DNS latency routing?
> Anycast quảng bá cùng một IP từ nhiều điểm, mạng định tuyến client tới điểm gần. Latency routing trả IP khác nhau qua DNS và chịu ảnh hưởng cache.

> [!question]- CloudFront giúp gì cho nội dung không cache được?
> TLS handshake ở edge gần client, giữ sẵn connection tới origin, đi backbone AWS, và chặn tấn công bằng WAF, Shield ở edge.

> [!question]- OAC giải quyết gì?
> Cho CloudFront ký request tới S3, bucket không cần public và người dùng không bỏ qua được CDN.

> [!question]- Active-active đa Region cần gì ngoài routing?
> Dữ liệu cũng phải đa Region (DynamoDB global tables, Aurora Global Database) và ứng dụng chịu được độ trễ, xung đột ghi.

## Checklist tự ôn

- [ ] Kể được 8 routing policy.
- [ ] Phân biệt CloudFront Functions và Lambda@Edge.
- [ ] Giải thích được khi nào cần Global Accelerator thay Route 53 failover.

## Tham khảo

- [Route 53 routing policy](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy.html)
- [CloudFront Functions và Lambda@Edge](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/edge-functions-choosing.html)
- [CloudFront Anycast static IP](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/request-static-ips.html)
- [Global Accelerator components](https://docs.aws.amazon.com/global-accelerator/latest/dg/introduction-components.html)

## Xem tiếp / Liên kết liên quan

- [High Availability](../03-architecture-patterns/01-high-availability.md)
- [Network Cheatsheet](../07-cheatsheets/06-network-cheatsheet.md)
- [Nginx](../../../07-devops-cloud/nginx/01-nginx.md)

← [Lambda vs ECS vs EC2](./04-lambda-vs-ecs-vs-ec2.md) · [Secrets Manager vs Parameter Store](./06-secrets-manager-vs-parameter-store.md) →
