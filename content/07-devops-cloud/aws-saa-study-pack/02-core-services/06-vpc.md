---
title: Amazon VPC và kết nối mạng
status: done
---

# Amazon VPC và kết nối mạng

> [!summary] Tóm tắt 30 giây
> - VPC là mạng riêng trong một Region; subnet nằm trọn trong một AZ. "Public" hay "private" do **route table** quyết định.
> - **Security Group** stateful, gắn ENI, chỉ allow. **NACL** stateless, gắn subnet, có allow và deny.
> - Ra Internet từ private subnet: **NAT Gateway** (nay có chế độ **regional**). Gọi AWS service riêng tư: **VPC Endpoint** (Gateway cho S3/DynamoDB miễn phí, Interface qua PrivateLink).
> - Nối VPC: **Peering** (1-1, không bắc cầu), **Transit Gateway** (hub), **PrivateLink** (chỉ expose một service).
> - Nối on-premises: **Site-to-Site VPN** (nhanh triển khai, qua Internet), **Direct Connect** (đường riêng), **Client VPN** (người dùng từ xa).

## Mục lục

- [Mục tiêu học](#mục-tiêu-học)
- [VPC, CIDR và subnet](#vpc-cidr-và-subnet)
- [Route table và cổng ra Internet](#route-table-và-cổng-ra-internet)
- [NAT Gateway](#nat-gateway)
- [Security Group và NACL](#security-group-và-nacl)
- [VPC Endpoint và PrivateLink](#vpc-endpoint-và-privatelink)
- [Nối nhiều VPC](#nối-nhiều-vpc)
- [Kết nối hybrid](#kết-nối-hybrid)
- [DNS, quan sát và phòng thủ](#dns-quan-sát-và-phòng-thủ)
- [Layout kiến trúc chuẩn](#layout-kiến-trúc-chuẩn)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Exam focus](#exam-focus)
- [Mini scenarios](#mini-scenarios)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)

## Mục tiêu học

- Đọc được route table và suy ra đường đi của gói tin.
- Phân biệt SG/NACL, IGW/NAT, các loại endpoint.
- Chọn đúng cách nối VPC và nối on-premises.

## VPC, CIDR và subnet

- VPC IPv4 CIDR từ `/16` đến `/28`; thêm được secondary CIDR (mặc định 5 block) và IPv6. Ôn CIDR ở [Networking cơ bản](../01-foundation/03-networking-basics.md).
- Dùng dải RFC 1918 (`10/8`, `172.16/12`, `192.168/16`) và **không chồng lấn** giữa các VPC và on-premises — trùng CIDR thì không peering hay route được.
- Mỗi subnet giữ lại **5 IP**: với `10.0.1.0/24` là `.0` (network), `.1` (router), `.2` (DNS), `.3` (dự phòng), `.255` (broadcast). Còn 251.
- Quota mặc định: 5 VPC mỗi Region, 200 subnet mỗi VPC (tăng được).

```text
VPC 10.0.0.0/16
  AZ a: public 10.0.0.0/24   private-app 10.0.16.0/20   private-db 10.0.64.0/24
  AZ b: public 10.0.1.0/24   private-app 10.0.32.0/20   private-db 10.0.65.0/24
```

**Default VPC** có sẵn mỗi Region, subnet đều public và tự gán public IP — tiện thử nghiệm, không dùng cho production.

## Route table và cổng ra Internet

Mỗi subnet gắn đúng một route table (nếu không chỉ định thì dùng main route table). Route **cụ thể nhất (longest prefix)** thắng. Route `local` cho CIDR của VPC luôn tồn tại.

| Destination | Target | Ý nghĩa |
|---|---|---|
| `10.0.0.0/16` | `local` | Trong VPC |
| `0.0.0.0/0` | `igw-...` | Subnet public |
| `0.0.0.0/0` | `nat-...` | Private, chỉ đi ra |
| `pl-s3...` | `vpce-...` | S3 qua Gateway Endpoint |

**Internet Gateway (IGW):** gắn vào VPC, HA sẵn, thực hiện NAT 1:1 giữa private IP và public IPv4.

Một resource truy cập được từ Internet cần **đủ cả 4**:

1. Subnet có route `0.0.0.0/0` → IGW.
2. Resource có public IPv4 hoặc Elastic IP (hoặc IPv6).
3. Security Group cho phép inbound.
4. NACL cho phép cả chiều vào và chiều ra.

> Mọi public IPv4 đều bị tính phí theo giờ (từ 02/2024), kể cả đang gắn vào tài nguyên đang chạy. Đặt ALB ở public, máy chủ ở private để giảm cả chi phí lẫn bề mặt tấn công.

**Egress-only Internet Gateway:** tương đương "NAT" cho IPv6 — chỉ cho đi ra.

**VPC Block Public Access:** công tắc cấp account/Region chặn traffic qua IGW (chế độ bidirectional hoặc ingress-only), có exclusion cho VPC/subnet cần ngoại lệ.

## NAT Gateway

Cho private subnet chủ động đi ra, không cho bên ngoài chủ động đi vào.

| | Zonal NAT Gateway | Regional NAT Gateway |
|---|---|---|
| Phạm vi | Một AZ | Tự mở rộng theo AZ có workload |
| Cần public subnet | Có | **Không** |
| HA | Tự tạo mỗi AZ một cái và route riêng | Tự động (mở sang AZ mới có thể mất tới 60 phút, trong lúc đó đi cross-AZ) |
| Private NAT | Có | Không |
| Số IP | Tối đa 8 | Tối đa 32 mỗi AZ |

- Băng thông 5 Gbps, tự scale tới 100 Gbps; 1–10 triệu packet/giây.
- Mỗi IP chịu 55.000 kết nối đồng thời tới cùng một đích.
- Không gắn được security group.
- Tính phí theo giờ **và** theo GB xử lý.
- **NAT instance** (EC2 tự quản) là lựa chọn cũ; phải tắt source/destination check, tự lo HA.

## Security Group và NACL

| Tiêu chí | Security Group | Network ACL |
|---|---|---|
| Gắn vào | ENI (instance, ALB, RDS...) | Subnet |
| Trạng thái | **Stateful** | **Stateless** |
| Loại rule | Chỉ Allow | Allow và Deny |
| Đánh giá | Gộp tất cả rule | Theo số thứ tự, khớp đầu tiên thắng |
| Mặc định (tạo mới) | Không inbound, allow mọi outbound | Custom NACL: deny tất cả. Default NACL: allow tất cả |
| Tham chiếu SG khác | Được | Không (chỉ CIDR) |
| Quota mặc định | 60 rule mỗi chiều, 5 SG mỗi ENI | 20 rule mỗi chiều |

Chuỗi SG theo tầng — cách viết đúng là tham chiếu SG, không phải IP:

```text
sg-alb : inbound 443 từ 0.0.0.0/0
sg-app : inbound 8080 từ sg-alb
sg-db  : inbound 5432 từ sg-app
```

NACL stateless nên phải mở **ephemeral port** cho chiều về:

```text
Inbound  100 ALLOW tcp 443        0.0.0.0/0
Inbound   90 DENY  tcp all        203.0.113.0/24   (chặn dải xấu, số nhỏ hơn nên thắng)
Outbound 100 ALLOW tcp 1024-65535 0.0.0.0/0
```

> Cần **chặn** một IP cụ thể → NACL (hoặc [AWS WAF](./17-security-identity-services.md) ở tầng HTTP). Security Group không có deny.

## VPC Endpoint và PrivateLink

| Loại | Dùng cho | Cơ chế | Chi phí |
|---|---|---|---|
| **Gateway** | Chỉ S3 và DynamoDB | Thêm route (prefix list) | Miễn phí |
| **Interface** (PrivateLink) | Đa số AWS service, service của bên khác | ENI có private IP trong subnet | Theo giờ mỗi AZ + GB |
| **Gateway Load Balancer** | Chèn appliance kiểm tra traffic | Route tới endpoint | Theo giờ + GB |
| **Resource / Service network / Tunnel** | Truy cập resource hoặc mạng được chia sẻ (cùng VPC Lattice) | ENI | Theo giá PrivateLink/Lattice |

- Gateway Endpoint **không dùng được** từ on-premises, peering hay Transit Gateway; từ đó muốn vào S3 riêng tư phải dùng **Interface Endpoint cho S3**.
- Interface Endpoint: bật **private DNS** để tên mặc định (ví dụ `sqs.ap-southeast-1.amazonaws.com`) phân giải ra private IP; nhớ mở SG của endpoint cổng 443.
- **Endpoint policy** giới hạn được principal/bucket — chống đưa dữ liệu ra bucket lạ.
- **PrivateLink endpoint service**: bạn đặt NLB trước service của mình, VPC khách tạo Interface Endpoint. Traffic một chiều, **CIDR trùng vẫn dùng được**.

```bash
aws ec2 create-vpc-endpoint --vpc-id vpc-EXAMPLE \
  --service-name com.amazonaws.ap-southeast-1.s3 \
  --vpc-endpoint-type Gateway --route-table-ids rtb-EXAMPLE
```

## Nối nhiều VPC

```mermaid
flowchart LR
  A["VPC A"] --- T{{"Transit Gateway"}}
  B["VPC B"] --- T
  C["VPC C"] --- T
  T --- V["Site-to-Site VPN"]
  T --- D["Direct Connect gateway"]
  V --- O["On-premises"]
  D --- O
```

| | VPC Peering | Transit Gateway | PrivateLink |
|---|---|---|---|
| Mô hình | 1-1 | Hub-and-spoke | Consumer → 1 service |
| Bắc cầu | **Không** | Có (theo TGW route table) | Không áp dụng |
| CIDR trùng | Không | Không (về cơ bản) | Được |
| Cross-Region / account | Có | Có (peering giữa TGW) | Có |
| Phí | Chỉ data transfer | Theo attachment-giờ + GB | Endpoint-giờ + GB |

- Peering mesh cần n(n−1)/2 kết nối: 10 VPC = 45.
- Peering **không** cho dùng chung IGW/NAT/VPN của VPC bên kia (không edge-to-edge routing).
- TGW: tới 5.000 attachment, mỗi VPC attachment tới 100 Gbps mỗi AZ, nhiều route table để tách môi trường (prod không thấy dev), hỗ trợ ECMP cho VPN và multicast.
- **VPC sharing** (AWS RAM): nhiều account dùng chung subnet của một VPC.
- **AWS Cloud WAN**: quản lý mạng toàn cầu bằng policy. **VPC Lattice**: nối service ở tầng ứng dụng.

## Kết nối hybrid

| | Site-to-Site VPN | Direct Connect | Client VPN |
|---|---|---|---|
| Ai kết nối | Mạng công ty → AWS | Mạng công ty → AWS | Từng người dùng → AWS/on-prem |
| Đường truyền | IPsec qua Internet | Cáp riêng tại DX location | OpenVPN |
| Triển khai | Vài phút đến vài giờ | Vài tuần đến vài tháng | Nhanh |
| Băng thông | 1,25 Gbps/tunnel; tunnel băng thông lớn tới 5 Gbps (TGW/Cloud WAN) | Dedicated 1/10/100/400 Gbps; hosted nhỏ hơn qua partner | Theo người dùng |
| Mã hoá | Có sẵn | **Không mặc định** (dùng MACsec ở port hỗ trợ, hoặc VPN chạy trên DX) | Có |
| Độ ổn định | Phụ thuộc Internet | Ổn định | — |

**Site-to-Site VPN:** phía AWS là Virtual Private Gateway hoặc TGW; phía bạn là Customer Gateway. Mỗi connection có **2 tunnel** ở 2 AZ. Tăng băng thông bằng TGW + ECMP (cần BGP). **Accelerated VPN** đi vào AWS backbone sớm qua Global Accelerator. **CloudHub** nối nhiều chi nhánh qua một VGW. **VPN Concentrator** gom tới 100 site nhỏ.

**Direct Connect:** ba loại virtual interface — **private VIF** (vào VPC), **public VIF** (tới endpoint public như S3), **transit VIF** (tới TGW). **Direct Connect gateway** nối một kết nối tới VPC ở nhiều Region. HA: hai kết nối ở hai location khác nhau; rẻ hơn thì DX chính + VPN backup.

**AWS Interconnect** (GA 2026): kết nối riêng managed giữa AWS và cloud khác; chưa nằm trong danh sách in-scope của đề SAA.

## DNS, quan sát và phòng thủ

- DNS của VPC là **Route 53 Resolver** tại địa chỉ base + 2. Cần `enableDnsSupport` và `enableDnsHostnames` cho private hosted zone và private DNS của endpoint.
- DNS hybrid: Resolver inbound/outbound endpoint — xem [Route 53](./07-route53.md).
- **VPC Flow Logs**: metadata kết nối (không có payload), gửi CloudWatch Logs, S3 hoặc Data Firehose. Dùng tìm traffic bị `REJECT`.
- **Reachability Analyzer**: phân tích cấu hình xem A có tới được B không. **Traffic Mirroring**: sao chép gói tin để phân tích sâu.
- **AWS Network Firewall**: firewall managed stateful trong VPC, lọc theo domain, IPS rule tương thích Suricata; thường đặt ở VPC inspection tập trung sau TGW. Quản lý hàng loạt bằng Firewall Manager ([Security services](./17-security-identity-services.md)).

| Lớp | Công cụ | Chặn gì |
|---|---|---|
| Edge / HTTP | WAF, Shield | SQLi, XSS, rate, DDoS |
| Biên VPC | Network Firewall | Domain, chữ ký IPS, egress |
| Subnet | NACL | CIDR, port (có deny) |
| ENI | Security Group | Least privilege theo tầng |

**Quản trị máy trong private subnet:** ưu tiên **Systems Manager Session Manager** (không mở port, không SSH key, có log) hoặc **EC2 Instance Connect Endpoint**; bastion host là cách cũ.

## Layout kiến trúc chuẩn

```mermaid
flowchart TB
  U["Internet"] --> IGW["Internet Gateway"]
  IGW --> ALB["Public subnet: ALB"]
  ALB --> APP["Private subnet: App ASG hoac ECS"]
  APP --> DB[("Isolated subnet: Aurora Multi-AZ")]
  APP --> NAT["NAT Gateway"]
  NAT --> IGW
  APP --> GWE["Gateway Endpoint"] --> S3[("S3")]
```

- ALB là điểm duy nhất nhận traffic Internet.
- Subnet database không có route ra Internet.
- Mỗi tầng trải ít nhất 2 AZ.

## Lỗi thường gặp

❌ NAT Gateway để Internet gọi vào instance.
✅ NAT chỉ đi ra. Dùng ALB/NLB ở public subnet.

❌ Private subnet gọi S3 qua NAT Gateway.
✅ Gateway Endpoint: miễn phí, không ra public IP.

❌ Một zonal NAT Gateway cho cả 3 AZ.
✅ Mỗi AZ một NAT, hoặc regional NAT Gateway. AZ chứa NAT chết thì AZ khác mất Internet, lại còn phí cross-AZ.

❌ Chuỗi peering A–B–C làm transit.
✅ Transit Gateway.

❌ Chặn IP tấn công bằng Security Group.
✅ SG không có deny. Dùng NACL hoặc WAF.

❌ Mở NACL inbound 443 mà quên ephemeral outbound.
✅ Stateless: khai báo cả hai chiều.

## Exam focus

### Must know for exam

- SG stateful/allow-only; NACL stateless/allow+deny.
- Public subnet = route tới IGW; vẫn cần public IP và SG.
- Gateway Endpoint chỉ S3 và DynamoDB.
- Peering không bắc cầu; TGW cho hub.
- DX không mã hoá mặc định; VPN triển khai nhanh; DX + VPN backup.

### Important

- PrivateLink khi chỉ expose một service hoặc CIDR trùng.
- Flow Logs, Network Firewall, Session Manager.

### Nice to know

- Regional NAT, VPC BPA, Cloud WAN, VPC Lattice.

## Mini scenarios

**Tình huống:** Lambda trong private subnet ghi S3, yêu cầu không đi Internet và chi phí thấp nhất.
**Đáp án đúng:** Gateway VPC Endpoint cho S3.
**Vì sao:** Không cần NAT, không mất phí xử lý dữ liệu.

**Tình huống:** 40 VPC của nhiều account cần nói chuyện với nhau và với data center, prod tách khỏi dev.
**Đáp án đúng:** Transit Gateway với nhiều TGW route table, gắn Direct Connect gateway.
**Vì sao:** Một hub, phân đoạn bằng route table.

**Tình huống:** Nhà cung cấp SaaS cần cho hàng trăm khách truy cập API riêng tư, CIDR khách trùng nhau.
**Đáp án đúng:** PrivateLink (NLB + endpoint service).
**Vì sao:** Không cần định tuyến giữa hai mạng.

**Tình huống:** Cần đường truyền riêng băng thông ổn định, nhưng phải chạy trong tuần này.
**Đáp án đúng:** Dựng Site-to-Site VPN ngay, đặt Direct Connect song song.
**Vì sao:** DX cần thời gian lắp đặt.

## Câu hỏi phỏng vấn

> [!question]- Instance trong public subnet không truy cập được từ Internet, kiểm tra gì?
> Public IP, route `0.0.0.0/0` tới IGW, SG inbound, NACL cả hai chiều, firewall trong OS, ứng dụng có listen đúng cổng và địa chỉ. Dùng Reachability Analyzer và Flow Logs.

> [!question]- Stateful và stateless khác nhau thế nào về thực hành?
> Stateful nhớ kết nối nên gói trả về tự được phép. Stateless xét từng gói độc lập nên phải mở cả port đích chiều đi và dải ephemeral chiều về.

> [!question]- Vì sao hoá đơn NAT Gateway cao bất thường và cách giảm?
> Thường do kéo image, ghi S3/DynamoDB, log qua NAT, hoặc traffic cross-AZ. Thêm Gateway/Interface Endpoint, đặt NAT cùng AZ, xem Flow Logs tìm nguồn.

> [!question]- Peering, TGW, PrivateLink chọn sao?
> Ít VPC và cần thông mạng hai chiều: peering. Nhiều VPC/on-prem: TGW. Chỉ cần dùng một service, hoặc CIDR trùng: PrivateLink.

## Checklist tự ôn

- [ ] Tôi vẽ được VPC 3 tầng 2 AZ kèm route table.
- [ ] Tôi phân biệt SG/NACL theo ít nhất 5 tiêu chí.
- [ ] Tôi chọn đúng loại endpoint.
- [ ] Tôi chọn đúng VPN / Direct Connect / Client VPN.

## Tham khảo

- [VPC User Guide — quotas](https://docs.aws.amazon.com/vpc/latest/userguide/amazon-vpc-limits.html)
- [NAT gateway basics](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-basics.html)
- [Regional NAT gateways](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html)
- [PrivateLink concepts](https://docs.aws.amazon.com/vpc/latest/privatelink/concepts.html)
- [Transit Gateway quotas](https://docs.aws.amazon.com/vpc/latest/tgw/transit-gateway-quotas.html)
- [Site-to-Site VPN quotas](https://docs.aws.amazon.com/vpn/latest/s2svpn/vpn-limits.html)
- [What is Direct Connect](https://docs.aws.amazon.com/directconnect/latest/UserGuide/Welcome.html)
- [VPC Block Public Access](https://docs.aws.amazon.com/vpc/latest/userguide/security-vpc-bpa.html)

---

← [DynamoDB](./05-dynamodb.md) · [Route 53](./07-route53.md) → · Liên quan: [Migration và hybrid](../03-architecture-patterns/08-migration-and-hybrid.md) · [Security architecture](../03-architecture-patterns/06-security-architecture.md)
