---
title: "Network Cheatsheet"
status: done
---

# Network Cheatsheet

VPC, đi ra vào Internet, load balancer, DNS, hybrid.

> [!summary] Tóm tắt 30 giây
> - Subnet **public** khi route table có đường tới Internet Gateway. Instance ra vào được còn cần public IP và SG, NACL cho phép.
> - **NAT gateway** chỉ cho chiều khởi tạo từ trong ra.
> - Mỗi subnet thuộc 1 AZ và mất **5 địa chỉ** cho AWS.

## Mục lục

- [VPC và địa chỉ](#vpc-và-địa-chỉ)
- [Cổng ra vào](#cổng-ra-vào)
- [SG và NACL](#sg-và-nacl)
- [Endpoint và kết nối](#endpoint-và-kết-nối)
- [Load balancer](#load-balancer)
- [Route 53 và edge](#route-53-và-edge)
- [Port hay gặp](#port-hay-gặp)
- [Debug kết nối](#debug-kết-nối)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## VPC và địa chỉ

| Mục | Giá trị |
|---|---|
| CIDR IPv4 của VPC | /16 tới /28 |
| Địa chỉ AWS giữ mỗi subnet | 4 đầu và 1 cuối (/24 còn 251) |
| Public IPv4 | Tính phí theo giờ, kể cả đang dùng |
| IPv6 chiều ra | Egress-only internet gateway |

```mermaid
flowchart TD
  i["Internet"] --> igw["Internet Gateway"]
  igw --> alb["ALB ở public subnet"]
  alb --> app["App ở private subnet"]
  app --> db["Database ở isolated subnet"]
  app --> nat["NAT gateway"]
  nat --> igw
  app --> ep["Gateway endpoint tới S3"]
```

## Cổng ra vào

| | Chiều | Ghi nhớ |
|---|---|---|
| Internet Gateway | Hai chiều | Gắn vào VPC, không phí theo giờ |
| NAT gateway zonal | Ra | Đặt ở public subnet, mỗi AZ một cái để HA |
| NAT gateway regional (mới) | Ra | Một ID, tự trải AZ, không cần public subnet, không hỗ trợ private NAT |
| NAT instance | Ra | Tự quản, phải tắt source/destination check |

NAT gateway: 5 Gbps, tự scale tới 100 Gbps, không gắn SG. Đề cũ luôn coi NAT gateway là tài nguyên theo AZ.

## SG và NACL

| | SG | NACL |
|---|---|---|
| Cấp | ENI | Subnet |
| Stateful | Có | Không |
| Deny | Không | Có |

Chi tiết: [Security Cheatsheet](./03-security-cheatsheet.md).

## Endpoint và kết nối

| Cần | Dùng |
|---|---|
| S3, DynamoDB từ VPC | Gateway endpoint (không phí) |
| AWS service khác, service riêng | Interface endpoint (PrivateLink) |
| 2 VPC | Peering (không bắc cầu) |
| Nhiều VPC, on-premises | Transit Gateway |
| On-premises nhanh | Site-to-Site VPN, 1,25 Gbps mỗi tunnel (large bandwidth 5 Gbps) |
| On-premises ổn định | Direct Connect (không mã hoá mặc định) |
| Người dùng cá nhân | Client VPN |

Xem [bài so sánh kết nối mạng](../04-comparison-guides/08-vpc-connectivity.md).

## Load balancer

| | Dùng | Cross-zone mặc định |
|---|---|---|
| ALB | HTTP, host và path routing | Bật |
| NLB | TCP, UDP, TLS, IP tĩnh | Tắt |
| GWLB | Appliance, GENEVE 6081 | Tắt |

Xem [bài so sánh load balancer](../04-comparison-guides/07-alb-vs-nlb-vs-gwlb-vs-api-gateway.md).

## Route 53 và edge

| Policy | Một câu |
|---|---|
| Simple | Một đích |
| Weighted | Chia tỉ lệ |
| Latency | Region nhanh nhất |
| Failover | Primary, secondary |
| Geolocation | Theo nơi người dùng |
| Geoproximity | Theo khoảng cách và bias |
| Multivalue | Nhiều IP healthy |
| IP-based | Theo dải IP |

| | Cache | IP tĩnh |
|---|---|---|
| CloudFront | Có | Tuỳ chọn Anycast static IP |
| Global Accelerator | Không | Có |

- Alias dùng được ở zone apex, CNAME thì không.
- Private hosted zone cần `enableDnsSupport` và `enableDnsHostnames`.
- DNS hybrid: **Route 53 Resolver** inbound và outbound endpoint.

## Port hay gặp

| Port | Dịch vụ |
|---|---|
| 22, 3389 | SSH, RDP |
| 80, 443 | HTTP, HTTPS |
| 3306, 5432 | MySQL, PostgreSQL |
| 1433, 1521 | SQL Server, Oracle |
| 2049 | NFS (EFS) |
| 445 | SMB |
| 6379 | Redis, Valkey |

## Debug kết nối

1. Route table của subnet nguồn **và** đích.
2. SG inbound của đích, SG outbound của nguồn.
3. NACL cả hai chiều, gồm ephemeral port.
4. Public IP, DNS resolve.
5. **Reachability Analyzer** để kiểm tra cấu hình, **VPC Flow Logs** để xem ACCEPT, REJECT.

## Lỗi thường gặp

- ❌ NAT gateway đặt ở private subnet. ✅ Public NAT gateway zonal phải ở public subnet.
- ❌ Một NAT gateway cho 3 AZ. ✅ Mỗi AZ một cái, hoặc regional NAT gateway.
- ❌ Instance có public IP nhưng route không tới IGW. ✅ Kiểm tra route table.
- ❌ Mở `0.0.0.0/0` cho port database. ✅ Chỉ cho SG của tầng app.

## Câu hỏi phỏng vấn

> [!question]- Điều gì làm một subnet là public?
> Route table gắn với nó có route tới Internet Gateway. Tên subnet không có ý nghĩa kỹ thuật.

> [!question]- Instance private tải bản cập nhật thế nào?
> Route `0.0.0.0/0` tới NAT gateway. Traffic tới S3 nên đi gateway endpoint.

## Tham khảo

- [NAT gateway basics](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-basics.html)
- [Regional NAT gateway](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html)
- [Subnet sizing](https://docs.aws.amazon.com/vpc/latest/userguide/subnet-sizing.html)
- [Route 53 routing policy](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy.html)

← [Database Cheatsheet](./05-database-cheatsheet.md) · [Mục lục study pack](../README.md) →
