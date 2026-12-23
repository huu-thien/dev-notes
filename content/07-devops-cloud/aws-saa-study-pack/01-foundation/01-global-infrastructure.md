---
title: "Global Infrastructure: Region, AZ, Edge"
status: done
---

# Global Infrastructure: Region, AZ, Edge

> [!summary] Tóm tắt 30 giây
> - **Region** là một vùng địa lý độc lập. Mỗi Region có nhiều **Availability Zone (AZ)**, mỗi AZ là một hoặc nhiều data center tách biệt về điện, làm mát và mạng.
> - **High Availability** thường giải bằng **Multi-AZ**. **Disaster Recovery** cho sự cố cả vùng hoặc yêu cầu pháp lý mới cần **Multi-Region**.
> - **Edge Location** phục vụ CloudFront, Route 53, Global Accelerator: đưa điểm vào mạng AWS tới gần người dùng.
> - **Local Zone, Wavelength, Outposts** kéo compute về gần người dùng hoặc vào chính data center của bạn.

## Mục lục

- [1. Bức tranh tổng thể](#1-bức-tranh-tổng-thể)
- [2. Region](#2-region)
- [3. Availability Zone](#3-availability-zone)
- [4. Edge network](#4-edge-network)
- [5. Kéo compute ra khỏi Region](#5-kéo-compute-ra-khỏi-region)
- [6. HA, FT, DR](#6-ha-ft-dr)
- [7. Ví dụ: đọc đề và chọn phạm vi](#7-ví-dụ-đọc-đề-và-chọn-phạm-vi)
- [8. Ba kiểu triển khai đa AZ và đa Region](#8-ba-kiểu-triển-khai-đa-az-và-đa-region)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Bức tranh tổng thể

```mermaid
flowchart TB
    subgraph G["AWS Global Infrastructure"]
        subgraph R1["Region ap-southeast-1"]
            A1["AZ apse1-az1"]
            A2["AZ apse1-az2"]
            A3["AZ apse1-az3"]
        end
        subgraph R2["Region us-east-1"]
            B1["Nhiều AZ"]
        end
        E["Edge Location toàn cầu<br/>CloudFront, Route 53, Global Accelerator"]
    end
    U["Người dùng"] --> E
    E --> R1
    A1 <-->|"cáp quang riêng, độ trễ thấp"| A2
    A2 <--> A3
    R1 -.->|"replicate chủ động"| R2
```

Theo trang Global Infrastructure của AWS (tra cứu 12/2026): **40 Region** và **127 AZ** đang hoạt động, đã công bố thêm Region tại Saudi Arabia. Con số tăng liên tục và đề thi không hỏi.

## 2. Region

Region là ranh giới **cô lập**: sự cố, quota, phần lớn resource và dữ liệu đều theo Region. Dữ liệu **không tự rời Region** trừ khi bạn bật replication hoặc tự copy.

### 2.1 Chọn Region theo bốn tiêu chí

| Tiêu chí | Câu hỏi cần trả lời |
|---|---|
| Tuân thủ, data residency | Luật hoặc hợp đồng bắt dữ liệu nằm ở đâu? Đây là tiêu chí loại trừ, xét đầu tiên |
| Độ trễ | Người dùng chính ở đâu? |
| Dịch vụ sẵn có | Dịch vụ, instance type bạn cần đã có ở Region đó chưa? |
| Giá | Cùng một tài nguyên, giá khác nhau giữa các Region |

### 2.2 Region bật sẵn và opt-in

Các Region ra đời sau tháng 3/2019 mặc định **tắt**: phải bật trong account trước khi dùng. Ngoài ra có các phân vùng (partition) tách biệt như AWS China, AWS GovCloud (US) và **AWS European Sovereign Cloud**: account và IAM không dùng chung với partition thương mại.

### 2.3 Dịch vụ global và dịch vụ regional

| Phạm vi | Ví dụ |
|---|---|
| Global | IAM, AWS Organizations, Route 53, CloudFront |
| Regional | VPC, S3 bucket, Lambda, DynamoDB, RDS, SQS, KMS key (trừ multi-Region key) |
| Theo AZ | EC2 instance, EBS volume, subnet |

> [!warning]
> Certificate ACM dùng cho **CloudFront** phải tạo ở `us-east-1`, dù CloudFront là global. Certificate cho ALB thì tạo ở đúng Region của ALB.

## 3. Availability Zone

AZ gồm một hoặc nhiều data center, cách nhau đủ xa để một sự cố (cháy, ngập, mất điện) không lan sang AZ khác, nhưng đủ gần để **replicate đồng bộ** với độ trễ thấp. Đây là lý do RDS Multi-AZ ghi đồng bộ được, còn cross-Region gần như luôn **bất đồng bộ**.

### 3.1 AZ name và AZ ID

`ap-southeast-1a` là **AZ name**, được AWS ánh xạ ngẫu nhiên theo từng account. Hai account cùng nói `-1a` có thể là hai AZ vật lý khác nhau. **AZ ID** (ví dụ `apse1-az1`) thì cố định. Khi chia sẻ subnet qua AWS RAM hoặc muốn đặt hai account cùng AZ để giảm phí truyền dữ liệu, hãy so **AZ ID**.

```bash
# Xem ánh xạ AZ name -> AZ ID trong account hiện tại
aws ec2 describe-availability-zones --region ap-southeast-1 \
  --query "AvailabilityZones[].[ZoneName,ZoneId]" --output table
```

### 3.2 Multi-AZ không tự động có

| Dịch vụ | Mặc định | Bạn phải làm gì |
|---|---|---|
| S3 Standard, DynamoDB, SQS, Lambda | Đã trải nhiều AZ | Không cần gì |
| EC2 | Một instance nằm ở một AZ | Auto Scaling Group trải nhiều subnet, thêm load balancer |
| EBS | Volume nằm ở một AZ | Snapshot, replication ở tầng ứng dụng, hoặc [volume Multi-AZ](../02-core-services/02-ebs-efs-fsx.md) |
| RDS | Single-AZ | Bật Multi-AZ |
| NAT Gateway (zonal) | Một AZ | Mỗi AZ một NAT Gateway, hoặc dùng chế độ regional, xem [VPC](../02-core-services/06-vpc.md) |

### 3.3 Static stability

Kiến trúc **static stability** vẫn chạy khi một AZ chết mà **không cần gọi API tạo thêm tài nguyên**. Ví dụ cần 4 instance để chịu tải, chạy 3 AZ thì đặt sẵn 2 instance mỗi AZ (tổng 6): mất một AZ vẫn còn 4. Trade-off: trả tiền cho phần dư, đổi lại không phụ thuộc vào việc launch thành công đúng lúc đang có sự cố.

## 4. Edge network

| Thành phần | Làm gì |
|---|---|
| **Edge Location (PoP)** | Cache của CloudFront, máy chủ DNS của Route 53, điểm vào anycast của Global Accelerator |
| **Regional Edge Cache** | Lớp cache trung gian giữa PoP và origin, giữ object lâu hơn |
| **CloudFront Functions, Lambda@Edge** | Chạy logic nhỏ ở edge: rewrite URL, header, xác thực token |

Edge **không phải** nơi đặt EC2 hay database của bạn. Dữ liệu gốc vẫn ở Region. Chi tiết: [CloudFront](../02-core-services/12-cloudfront.md), [Route 53](../02-core-services/07-route53.md).

## 5. Kéo compute ra khỏi Region

| Lựa chọn | Đặt ở đâu | Dùng khi | Từ khoá trong đề |
|---|---|---|---|
| **Local Zones** | Thành phố lớn, do AWS vận hành, gắn với một Region cha | Cần độ trễ mili giây một chữ số tới người dùng một đô thị, hoặc data residency | "close to users in a specific city" |
| **Wavelength** | Trong mạng 5G của nhà mạng | Ứng dụng di động cần độ trễ cực thấp qua 5G | "5G", "mobile edge" |
| **Outposts** | Phần cứng AWS đặt tại data center của bạn | Xử lý tại chỗ, độ trễ tới hệ thống on-premises, dữ liệu không được rời cơ sở | "on-premises", "same APIs on premises" |

Local Zone được dùng như một subnet thêm của VPC: phải opt-in, rồi tạo subnet trong đó. Không phải dịch vụ nào cũng có.

## 6. HA, FT, DR

| Khái niệm | Mục tiêu | Phạm vi điển hình |
|---|---|---|
| High Availability | Gián đoạn ngắn, tự phục hồi | Multi-AZ |
| Fault Tolerance | Không gián đoạn khi một thành phần hỏng | Dư công suất sẵn, nhiều AZ |
| Disaster Recovery | Khôi phục sau sự cố lớn, đo bằng RTO và RPO | Multi-Region hoặc backup sang Region khác |

Đọc tiếp: [High Availability](../03-architecture-patterns/01-high-availability.md), [Disaster Recovery](../03-architecture-patterns/07-disaster-recovery.md).

## 7. Ví dụ: đọc đề và chọn phạm vi

> Ứng dụng web chạy ở một Region. Yêu cầu chịu được mất một data center, chi phí tối thiểu.

1. "Mất một data center" tương ứng mất một AZ, chưa phải mất Region.
2. Đáp án: ALB + Auto Scaling Group trên ít nhất 2 AZ, RDS Multi-AZ.
3. Loại "triển khai thêm ở Region thứ hai": đạt yêu cầu nhưng thừa và đắt.

> Cùng ứng dụng, thêm yêu cầu: khách hàng châu Âu phải có dữ liệu lưu trong EU, và độ trễ tải ảnh toàn cầu thấp.

- Data residency: đặt dữ liệu khách EU ở Region EU và **không** replicate ra ngoài.
- Độ trễ tải ảnh: S3 + CloudFront, không cần thêm Region compute.

## 8. Ba kiểu triển khai đa AZ và đa Region

| Kiểu | Cách hoạt động | RTO, RPO điển hình | Chi phí | Độ phức tạp |
|---|---|---|---|---|
| Multi-AZ active-active | ALB chia tải cho instance ở nhiều AZ | Gần 0 | Vừa | Thấp |
| Multi-AZ active-standby | RDS Multi-AZ, failover tự động | Một đến vài phút, RPO 0 | Vừa | Thấp |
| Multi-Region backup và restore | Copy backup sang Region khác | Giờ | Thấp | Thấp |
| Multi-Region pilot light | Dữ liệu replicate, compute tắt | Chục phút | Thấp đến vừa | Vừa |
| Multi-Region warm standby | Bản thu nhỏ luôn chạy | Phút | Cao | Vừa đến cao |
| Multi-Region active-active | Cả hai Region phục vụ | Gần 0 | Cao nhất | Cao: xung đột ghi |

```mermaid
flowchart LR
    U["Người dùng"] --> R53["Route 53<br/>failover hoặc latency routing"]
    R53 --> P["Region chính<br/>ALB, ASG, Aurora writer"]
    R53 -.->|"khi health check lỗi"| S["Region phụ<br/>ALB, ASG nhỏ, Aurora replica"]
    P -.->|"replicate bất đồng bộ"| S
```

Liên kết dịch vụ: Aurora Global Database, DynamoDB global tables, S3 Cross-Region Replication, AWS Backup copy, AMI copy.

Một điểm ít người để ý: **control plane** của một số dịch vụ global đặt ở một Region (IAM, Route 53 ở `us-east-1`), trong khi **data plane** phân tán. Kế hoạch DR nên dựa vào data plane (health check tự failover), không dựa vào việc sửa cấu hình giữa lúc sự cố.

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| "Tăng availability" là chọn Multi-Region | Mặc định là Multi-AZ, trừ khi đề nói Region failure, DR hoặc compliance |
| Một EC2 trong một AZ có SLA cao vì AWS bền | Một instance là single point of failure |
| Edge Location chứa database gần người dùng | Edge chỉ cache và chuyển tiếp |
| `-1a` của mọi account là cùng một chỗ | So bằng AZ ID |
| Dữ liệu tự có bản sao ở Region khác | Phải bật replication hoặc backup cross-Region |

## 10. Câu hỏi phỏng vấn

> [!question]- Region, AZ và data center khác nhau thế nào?
> AZ gồm một hoặc nhiều data center có hạ tầng độc lập. Region gồm nhiều AZ nối nhau bằng mạng riêng độ trễ thấp. Region cô lập với nhau.

> [!question]- Vì sao replication giữa AZ thường đồng bộ còn giữa Region thường bất đồng bộ?
> Đồng bộ phải chờ bản sao xác nhận rồi mới trả lời client. Giữa AZ vòng mạng ngắn nên chấp nhận được. Giữa Region khoảng cách lớn làm độ trễ ghi tăng mạnh, nên replicate bất đồng bộ và chấp nhận RPO lớn hơn 0.

> [!question]- Khi nào chọn Outposts thay vì Local Zone?
> Khi tài nguyên phải nằm **trong cơ sở của khách hàng**. Local Zone nằm ở hạ tầng AWS tại một đô thị.

> [!question]- Static stability là gì?
> Hệ thống giữ được hoạt động khi mất một AZ mà không cần thay đổi cấu hình hay tạo tài nguyên mới, bằng cách dự phòng công suất từ trước.

## Tham khảo

- [AWS Global Infrastructure](https://aws.amazon.com/about-aws/global-infrastructure/)
- [Regions and Availability Zones](https://docs.aws.amazon.com/global-infrastructure/latest/regions/aws-regions.html)
- [AZ IDs](https://docs.aws.amazon.com/ram/latest/userguide/working-with-az-ids.html)
- [AWS Fault Isolation Boundaries](https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/abstract-and-introduction.html)

---

[← Domain weight và trọng tâm](../00-overview/03-domain-weight-and-focus.md) | [IAM →](./02-iam-basics.md)
