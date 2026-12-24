---
title: "CloudFront, Route 53, Global Accelerator: đưa người dùng tới ứng dụng"
status: done
---

# CloudFront, Route 53, Global Accelerator: đưa người dùng tới ứng dụng

> [!summary]
> Route 53 chỉ trả lời "đi tới đâu" rồi đứng sang một bên. CloudFront đứng giữa đường, hiểu HTTP và giữ bản sao. Global Accelerator cũng đứng giữa đường nhưng chỉ chuyển gói TCP, UDP vào mạng AWS cho sớm. Vì vậy đổi hướng bằng DNS phải chờ cache, còn hai dịch vụ kia thì không. Chi tiết ở [Route 53](../02-core-services/07-route53.md) và [CloudFront](../02-core-services/12-cloudfront.md).

## Mục lục

- [Tính thời gian một request](#tính-thời-gian-một-request)
- [So sánh](#so-sánh)
- [Từng loại](#từng-loại)
- [Khi một Region chết](#khi-một-region-chết)
- [Chọn](#chọn)
- [Ví dụ: website toàn cầu](#ví-dụ-website-toàn-cầu)
- [Hỏng ở đâu](#hỏng-ở-đâu)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Tính thời gian một request

Người dùng ở Hà Nội, server ở Virginia, một lượt đi về khoảng 220 ms. Kết nối mới cần một lượt cho TCP, một lượt cho TLS 1.3, một lượt cho request. Edge gần người dùng cách 20 ms.

```text
Đi thẳng (kể cả có latency routing của Route 53)
  TCP 220 + TLS 220 + request 220                        ≈ 660 ms

CloudFront, cache hit
  TCP 20 + TLS 20 + request 20                           ≈  60 ms

CloudFront, không cache được, kết nối tới origin có sẵn
  TCP 20 + TLS 20 + (20 + 220)                           ≈ 280 ms

Global Accelerator (TCP kết thúc ở edge, TLS vẫn ở server)
  TCP 20 + TLS 220 + request 220                         ≈ 460 ms
  và đường dài đi mạng AWS nên ổn định hơn
```

Số chỉ để minh hoạ, nhưng nó cho thấy vì sao CloudFront giúp cả API động, và vì sao với HTTP thì CloudFront thường nhanh hơn Global Accelerator. Nó cũng cho thấy Route 53 không làm đường truyền nhanh lên: nó chỉ giúp chọn Region gần, nếu bạn *có* Region gần.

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

## So sánh

| Tiêu chí | Route 53 | CloudFront | Global Accelerator |
|---|---|---|---|
| Tầng | DNS | HTTP, HTTPS (kể cả WebSocket, gRPC) | TCP, UDP |
| Trên đường đi của data | Không | Có, proxy | Có, proxy |
| Cache | Không (chỉ TTL của DNS) | Có | Không |
| IP cố định | Trả về IP của bạn | Mặc định thay đổi, có tuỳ chọn Anycast static IP | 2 IPv4 (4 địa chỉ nếu dual-stack) |
| Chuyển đổi khi lỗi | Health check, chờ TTL | Origin failover theo từng request | Đổi endpoint nhanh, client giữ nguyên IP |

## Từng loại

### Route 53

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

### CloudFront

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

### Global Accelerator

- Endpoint: **ALB, NLB, EC2, Elastic IP** ở một hoặc nhiều Region. ALB có thể là internal.
- **Endpoint group** theo Region, có **traffic dial** (phần trăm) và **weight** cho từng endpoint. Dùng cho blue/green đa Region.
- Health check tự chuyển traffic sang endpoint lành mạnh mà không phụ thuộc DNS cache.
- Giữ được client IP với ALB, EC2 (tuỳ cấu hình).
- **Custom routing accelerator**: ánh xạ người dùng tới đúng một EC2 cụ thể (game, VoIP).

## Khi một Region chết

- **Route 53**: health check phát hiện (30 giây × 3 lần, hoặc 10 giây × 3), rồi chờ TTL. Client giữ IP cũ lâu hơn TTL thì vẫn kẹt. Thực tế vài phút, có phần đuôi dài hơn.
- **Global Accelerator**: IP không đổi, nên khi health check báo hỏng là traffic mới sang endpoint khác ngay, không có bước chờ TTL. Với ALB và NLB, Global Accelerator dùng kết quả health check của chính load balancer.
- **CloudFront origin group**: thử origin phụ ngay trong request đó, nhưng chỉ với `GET`, `HEAD`, `OPTIONS`. `POST` không được chuyển.

## Chọn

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

## Ví dụ: website toàn cầu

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

## Hỏng ở đâu

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Người này thấy dữ liệu của người kia | Trang cá nhân hoá bị cache mà cache key thiếu thông tin người dùng |
| Không chọn được chứng chỉ cho CloudFront | ACM certificate phải ở `us-east-1` |
| Failover xong vẫn có người vào chỗ cũ | TTL dài, hoặc client cache DNS |
| Deploy xong người dùng vẫn thấy bản cũ | Tên file không kèm hash nên phải chờ TTL hoặc invalidate |
| S3 trả 403 qua CloudFront | Bucket policy cho OAC sai distribution, hoặc object không tồn tại |

## Tình huống

**Tình huống:** Ứng dụng giao dịch dùng TCP riêng ở 2 Region, khách hàng doanh nghiệp chỉ cho phép IP cố định, cần failover nhanh.
**Đáp án đúng:** Global Accelerator trước NLB ở mỗi Region.
**Vì sao:** Static anycast IP, không phụ thuộc DNS TTL, hỗ trợ TCP không phải HTTP.

**Tình huống:** Người dùng toàn cầu tải video đã lưu ở S3, chi phí và tải S3 cao.
**Đáp án đúng:** CloudFront trước S3.
**Vì sao:** Cache ở edge giảm request tới S3 và rút ngắn đường tải.

## Câu hỏi phỏng vấn

> [!question]- Anycast khác gì DNS latency routing?
> Anycast quảng bá cùng một IP từ nhiều điểm, mạng định tuyến client tới điểm gần. Latency routing trả IP khác nhau qua DNS và chịu ảnh hưởng cache.

> [!question]- CloudFront giúp gì cho nội dung không cache được?
> TLS handshake ở edge gần client, giữ sẵn connection tới origin, đi backbone AWS, và chặn tấn công bằng WAF, Shield ở edge.

> [!question]- OAC giải quyết gì?
> Cho CloudFront ký request tới S3, bucket không cần public và người dùng không bỏ qua được CDN.

> [!question]- Active-active đa Region cần gì ngoài routing?
> Dữ liệu cũng phải đa Region (DynamoDB global tables, Aurora Global Database) và ứng dụng chịu được độ trễ, xung đột ghi.

## Tham khảo

- [Route 53 routing policy](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy.html)
- [CloudFront Functions và Lambda@Edge](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/edge-functions-choosing.html)
- [CloudFront Anycast static IP](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/request-static-ips.html)
- [Global Accelerator components](https://docs.aws.amazon.com/global-accelerator/latest/dg/introduction-components.html)
