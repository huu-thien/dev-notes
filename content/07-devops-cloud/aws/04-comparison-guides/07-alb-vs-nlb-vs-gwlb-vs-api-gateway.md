---
title: "ALB, NLB, GWLB, API Gateway: đặt gì trước ứng dụng"
status: done
---

# ALB, NLB, GWLB, API Gateway: đặt gì trước ứng dụng

> [!summary]
> ALB đọc hiểu HTTP nên chia theo từng request. NLB chỉ thấy kết nối nên chia theo kết nối, đổi lại nhanh, giữ IP tĩnh và chạy được mọi giao thức TCP, UDP. API Gateway lo phần quản lý API: xác thực, hạn mức, gọi thẳng dịch vụ AWS, tính tiền theo request. GWLB dành cho việc chèn tường lửa vào giữa đường. Chi tiết ở [ELB và Auto Scaling](../02-core-services/08-elb-and-auto-scaling.md) và [API Gateway](../02-core-services/10-api-gateway.md).

## Mục lục

- [Chia request và chia kết nối](#chia-request-và-chia-kết-nối)
- [So sánh](#so-sánh)
- [Từng loại](#từng-loại)
- [Chi phí đổi theo lưu lượng](#chi-phí-đổi-theo-lưu-lượng)
- [Health check và mã lỗi](#health-check-và-mã-lỗi)
- [Chọn](#chọn)
- [Ví dụ: chuyển dần sang bản mới](#ví-dụ-chuyển-dần-sang-bản-mới)
- [Hỏng ở đâu](#hỏng-ở-đâu)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Chia request và chia kết nối

Dịch vụ gRPC có 4 client, mỗi client mở một kết nối HTTP/2 và giữ mãi. Phía sau có 10 máy.

Đặt sau **NLB**: 4 kết nối rơi vào tối đa 4 máy. Sáu máy còn lại ngồi không, thêm máy cũng vô ích vì kết nối cũ không di chuyển.

Đặt sau **ALB**: nó tách từng request trong kết nối HTTP/2 và chia đều ra 10 máy.

Chiều ngược lại: giao thức riêng trên TCP, MQTT, game UDP thì ALB không hiểu, NLB chuyển được. Bản chất hai loại nằm ở chỗ này, không phải ở "layer 4 nhanh hơn".

## So sánh

| Tiêu chí | ALB | NLB | API Gateway |
|---|---|---|---|
| Tầng | 7 (HTTP, gRPC, WebSocket) | 4 (TCP, UDP, TLS) | 7 (REST, HTTP, WebSocket) |
| Định tuyến | Host, path, header, query | Port và protocol | Route, method |
| IP tĩnh | Không | Có, gán được Elastic IP | Không |
| AWS WAF | Có | Không | Chỉ REST API (HTTP API không) |
| Tính tiền | Giờ + LCU | Giờ + NLCU | Theo request |

GWLB không nằm trong bảng vì nó giải bài toán khác: chèn appliance vào luồng mạng ở layer 3.

```mermaid
flowchart LR
  c["Client"] --> alb["ALB đọc HTTP rồi chọn target group"]
  c --> nlb["NLB chia theo flow TCP hoặc UDP"]
  c --> apigw["API Gateway xác thực và throttle"]
  alb --> t1["EC2, IP, Lambda"]
  nlb --> t2["EC2, IP, ALB"]
  apigw --> t3["Lambda, HTTP, AWS service, private integration"]
```

## Từng loại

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

### REST API hay HTTP API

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

## Chi phí đổi theo lưu lượng

Giá tham khảo us-east-1: HTTP API khoảng 1 USD mỗi triệu request, REST API khoảng 3,5 USD. ALB khoảng 16 USD mỗi tháng tiền giờ cộng LCU.

| Request mỗi tháng | HTTP API | REST API | ALB (request nhỏ) |
|---|---|---|---|
| 1 triệu | 1 | 3,5 | ~17 |
| 100 triệu | 100 | 350 | ~25 |
| 1 tỉ | ~930 | ~3.000 | ~100 |

Cột ALB là ước lượng thô, vì LCU còn phụ thuộc kết nối và dung lượng. Hướng thì rõ: tải thưa chọn API Gateway, tải lớn và đều tới container chọn ALB.

## Health check và mã lỗi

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

## Chọn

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

Ghép với nhau là bình thường. NLB trước ALB để có IP tĩnh mà vẫn chia theo đường dẫn. API Gateway qua VPC link vào ALB nội bộ để có quản lý API trước container.

## Ví dụ: chuyển dần sang bản mới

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

## Hỏng ở đâu

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| 502 lác đác, không theo quy luật | Keep-alive của app ngắn hơn idle timeout 60 giây của ALB |
| Tải lệch giữa các AZ sau NLB | Cross-zone tắt mặc định, số target mỗi AZ khác nhau |
| Log app toàn IP nội bộ | Đọc IP kết nối thay vì `X-Forwarded-For` |
| 504 ở giây thứ 29 hoặc 30 | Timeout tích hợp của API Gateway. Chuyển việc lâu sang bất đồng bộ |
| Mọi target unhealthy cùng lúc | Health check gọi cả database |

## Tình huống

**Tình huống:** Nhà cung cấp SaaS cần cho hàng trăm VPC khách hàng gọi dịch vụ TCP của mình mà không mở Internet, CIDR có thể trùng nhau.
**Đáp án đúng:** PrivateLink: NLB làm endpoint service, khách tạo interface endpoint.
**Vì sao:** Không cần peering, không xung đột CIDR, chỉ một chiều từ khách vào dịch vụ.

**Tình huống:** API công khai cần giới hạn số request mỗi đối tác theo gói.
**Đáp án đúng:** API Gateway REST API với API key và usage plan.
**Vì sao:** ALB và HTTP API không có usage plan.

## Câu hỏi phỏng vấn

> [!question]- Layer 4 và layer 7 load balancing khác gì?
> Layer 4 quyết định theo địa chỉ và port, không đọc nội dung. Layer 7 đọc HTTP nên định tuyến theo path, header, retry, xác thực, nhưng tốn xử lý hơn.

> [!question]- Cross-zone load balancing ảnh hưởng gì?
> Cân đều theo target thay vì theo AZ. Tắt thì giảm traffic liên AZ nhưng cần số target cân bằng.

> [!question]- Connection draining để làm gì?
> Khi gỡ target, ngừng gửi request mới nhưng cho request đang chạy hoàn tất, tránh lỗi lúc deploy hay scale in.

> [!question]- API Gateway throttle thế nào?
> Token bucket theo account, stage, method, và theo usage plan cho từng API key. Vượt thì trả 429.

## Tham khảo

- [How ELB works](https://docs.aws.amazon.com/elasticloadbalancing/latest/userguide/how-elastic-load-balancing-works.html)
- [REST API và HTTP API](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html)
