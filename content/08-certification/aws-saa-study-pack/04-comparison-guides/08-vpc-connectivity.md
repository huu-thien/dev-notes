---
title: "Kết nối mạng: Peering, Transit Gateway, PrivateLink, VPN, Direct Connect"
status: done
---

# Peering vs Transit Gateway vs PrivateLink vs VPN vs Direct Connect

Đọc sau [VPC](../02-core-services/06-vpc.md) và [Networking basics](../01-foundation/03-networking-basics.md).

> [!summary] Tóm tắt 30 giây
> - 2 VPC, ít kết nối → **VPC Peering** (không bắc cầu, CIDR không trùng).
> - Nhiều VPC và on-premises → **Transit Gateway**.
> - Chỉ cần gọi **một service** → **PrivateLink** (interface endpoint). S3, DynamoDB trong cùng Region → **gateway endpoint** miễn phí.
> - On-premises: **Site-to-Site VPN** (nhanh, qua Internet, có IPsec), **Direct Connect** (riêng, ổn định, mặc định không mã hoá).

## Mục lục

- [Bảng so sánh nhanh](#bảng-so-sánh-nhanh)
- [Giữa các VPC](#giữa-các-vpc)
- [VPC endpoint](#vpc-endpoint)
- [Từ on-premises](#từ-on-premises)
- [DNS trong mạng hybrid](#dns-trong-mạng-hybrid)
- [Khi nào chọn cái nào](#khi-nào-chọn-cái-nào)
- [Ví dụ hoàn chỉnh](#ví-dụ-hoàn-chỉnh)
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

| Lựa chọn | Nối cái gì | Bắc cầu | CIDR trùng |
|---|---|---|---|
| VPC Peering | VPC với VPC | Không | Không được |
| Transit Gateway | Nhiều VPC, VPN, DX | Có, theo route table | Không nên, không route được |
| PrivateLink | Consumer tới một service | Không áp dụng | Được |
| Site-to-Site VPN | On-premises tới AWS | Qua TGW thì có | Không được |
| Direct Connect | On-premises tới AWS | Qua TGW thì có | Không được |

## Giữa các VPC

```mermaid
flowchart TD
  subgraph mesh["Peering dạng mesh"]
    a["VPC A"] --- b["VPC B"]
    b --- c["VPC C"]
    a --- c
  end
  subgraph hub["Transit Gateway"]
    t["TGW"] --- d["VPC D"]
    t --- e["VPC E"]
    t --- f["VPN hoặc DX"]
  end
```

- Peering nối N VPC đầy đủ cần N(N-1)/2 kết nối: 10 VPC là 45.
- Peering dùng được cross-account, cross-Region. Phải thêm route ở **cả hai phía**.
- Peering không cho đi nhờ IGW, NAT gateway, VPN của VPC bên kia.
- Transit Gateway có nhiều route table để cô lập (ví dụ prod không thấy dev), peering giữa TGW khác Region, tính phí theo attachment và dữ liệu.
- **Cloud WAN**: quản mạng toàn cầu bằng policy. **VPC Lattice**: kết nối và phân quyền ở tầng ứng dụng giữa service.

## VPC endpoint

| | Gateway endpoint | Interface endpoint (PrivateLink) |
|---|---|---|
| Service | Chỉ S3 và DynamoDB | Hầu hết AWS service và service của bạn |
| Cơ chế | Route trong route table (prefix list) | ENI có private IP trong subnet |
| Phí | Không | Theo giờ mỗi AZ và theo dữ liệu |
| Từ on-premises, VPC peering | Không dùng được | Dùng được |

- Gateway endpoint chỉ áp dụng cho traffic tới service **cùng Region**.
- Endpoint policy giới hạn được bucket, hành động qua endpoint.

## Từ on-premises

| Tiêu chí | Site-to-Site VPN | Direct Connect |
|---|---|---|
| Đường truyền | Internet, mã hoá IPsec | Cáp riêng |
| Thời gian dựng | Phút tới giờ | Thường vài tuần |
| Băng thông | 1,25 Gbps mỗi tunnel, có tuỳ chọn large bandwidth 5 Gbps | Dedicated 1, 10, 100, 400 Gbps; hosted qua partner |
| Độ trễ | Biến động | Ổn định |
| Mã hoá | Có | Không mặc định (MACsec ở 10, 100, 400 Gbps dedicated, hoặc VPN chạy trên DX) |

- Mỗi VPN connection có **2 tunnel**. Cần **customer gateway** phía bạn, phía AWS là **virtual private gateway** hoặc Transit Gateway.
- Vượt băng thông một tunnel: nhiều VPN trên Transit Gateway với **ECMP** (cần BGP).
- **Accelerated VPN** đi qua hạ tầng Global Accelerator.
- **Client VPN** cho người dùng cá nhân kết nối vào.

### Virtual interface của Direct Connect

| VIF | Đến đâu |
|---|---|
| Private | VPC (qua virtual private gateway hoặc Direct Connect gateway) |
| Public | Endpoint public của AWS service |
| Transit | Transit Gateway qua Direct Connect gateway |

**Direct Connect gateway** cho một kết nối tới VPC ở nhiều Region.

### Độ sẵn sàng

| Mức | Thiết kế |
|---|---|
| Rẻ, chấp nhận giảm băng thông | 1 DX + VPN backup |
| Cao | 2 connection ở 2 DX location |
| Tối đa | Nhiều connection trên nhiều thiết bị ở nhiều location |

## DNS trong mạng hybrid

Nối được mạng chưa đủ, hai phía còn phải phân giải được tên của nhau.

```mermaid
flowchart LR
  op["DNS on-premises"] -->|"hỏi tên trong private hosted zone"| inb["Resolver inbound endpoint"]
  ec2["EC2 trong VPC"] --> r["Route 53 Resolver"]
  r -->|"rule cho corp.example"| out["Resolver outbound endpoint"]
  out --> op
```

| Hướng | Cần gì |
|---|---|
| On-premises phân giải tên trong AWS | Inbound endpoint, DNS on-premises forward tới IP của nó |
| AWS phân giải tên on-premises | Outbound endpoint và forwarding rule |
| Nhiều VPC dùng chung rule | Chia sẻ rule qua AWS RAM |

Endpoint nên đặt ở ít nhất 2 AZ. Traffic DNS đi qua VPN hoặc Direct Connect đã có.

## Khi nào chọn cái nào

```mermaid
flowchart TD
  a{"Đầu kia là on-premises?"} -->|"Có"| b{"Cần ổn định, băng thông lớn, chờ được vài tuần?"}
  b -->|"Có"| dx["Direct Connect, thêm VPN dự phòng"]
  b -->|"Không"| v["Site-to-Site VPN"]
  a -->|"Không"| c{"Chỉ cần dùng một service?"}
  c -->|"S3 hoặc DynamoDB"| ge["Gateway endpoint"]
  c -->|"Service khác"| pl["PrivateLink"]
  c -->|"Không, cần mạng thông nhau"| d{"Nhiều VPC?"}
  d -->|"Ít"| p["VPC Peering"]
  d -->|"Nhiều"| t["Transit Gateway"]
```

## Ví dụ hoàn chỉnh

Route table của private subnet có NAT, S3 gateway endpoint, peering và on-premises (ID giả):

```text
Destination        Target
10.0.0.0/16        local
10.20.0.0/16       pcx-0123456789abcdef0
192.168.0.0/16     tgw-0123456789abcdef0
pl-EXAMPLE (S3)    vpce-0123456789abcdef0
0.0.0.0/0          nat-0123456789abcdef0
```

Route cụ thể nhất thắng (longest prefix match).

Endpoint policy chỉ cho truy cập một bucket:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": "*",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::example-app-data/*"
    }
  ]
}
```

Lưu ý: policy chặt như trên cũng chặn việc tải gói cài đặt từ các bucket khác của AWS qua endpoint này.

## Must know for exam

- Peering không transitive.
- Nhiều VPC + on-premises, đơn giản hoá → Transit Gateway.
- Giảm phí NAT cho traffic S3 → gateway endpoint.
- DX không mã hoá mặc định. Cần mã hoá: VPN qua DX hoặc MACsec.
- Cần kết nối **ngay** → VPN, không phải DX.

### Important

- CIDR trùng mà chỉ cần dùng service → PrivateLink.
- VPN qua Transit Gateway mới dùng được ECMP.

### Nice to know

- Egress-only internet gateway cho IPv6 chiều ra.
- VPC sharing qua AWS RAM: nhiều account dùng chung subnet.

## Common traps

### Trap: A peer B, B peer C nên A tới được C
Không. Cần peering A tới C hoặc Transit Gateway.

### Trap: Direct Connect là an toàn vì riêng nên đã mã hoá
Riêng không có nghĩa là mã hoá.

### Trap: gateway endpoint cho on-premises truy cập S3 qua VPN
Không được. Dùng S3 interface endpoint hoặc DX public VIF.

## Lỗi thường gặp

- ❌ Tạo peering xong không ping được. ✅ Thêm route hai phía, mở Security Group, NACL.
- ❌ Chọn CIDR `10.0.0.0/16` cho mọi VPC. ✅ Quy hoạch không trùng ngay từ đầu (có thể dùng VPC IPAM).
- ❌ Chỉ cấu hình 1 tunnel VPN. ✅ Cấu hình cả 2 để chịu được bảo trì phía AWS.
- ❌ Interface endpoint tạo rồi nhưng SDK vẫn đi đường public. ✅ Bật private DNS và cho port 443 vào endpoint.

## Mini scenario

**Tình huống:** Công ty có 40 VPC trong nhiều account và 2 văn phòng, muốn kết nối tập trung.
**Đáp án đúng:** Transit Gateway chia sẻ qua AWS RAM, VPN hoặc DX gắn vào TGW.
**Vì sao:** Một hub thay cho hàng trăm peering.

**Tình huống:** Instance private tải hàng TB từ S3, chi phí NAT cao.
**Đáp án đúng:** S3 gateway endpoint.
**Vì sao:** Không phí, không đi qua NAT.

## Key takeaways

- Hỏi: cần thông mạng hay chỉ cần một service.
- VPN nhanh để dựng, DX ổn định để chạy lâu dài.
- Quy hoạch CIDR quyết định lựa chọn về sau.

## Câu hỏi phỏng vấn

> [!question]- Vì sao peering không bắc cầu?
> Peering là quan hệ riêng giữa hai VPC, VPC ở giữa không làm router cho bên thứ ba. Muốn hub cần Transit Gateway.

> [!question]- PrivateLink khác peering về bảo mật thế nào?
> Peering mở đường IP hai chiều giữa hai mạng. PrivateLink chỉ lộ một service, consumer chủ động gọi vào.

> [!question]- Thiết kế hybrid sẵn sàng cao với chi phí vừa phải?
> Một Direct Connect chính và Site-to-Site VPN dự phòng, BGP ưu tiên DX. Lưu ý băng thông dự phòng thấp hơn.

> [!question]- BGP cần cho gì?
> Quảng bá route động, failover tự động giữa đường, và ECMP. Direct Connect bắt buộc dùng BGP.

## Checklist tự ôn

- [ ] So sánh được gateway và interface endpoint theo 4 tiêu chí.
- [ ] Biết cách mã hoá traffic qua Direct Connect.
- [ ] Chọn đúng khi CIDR trùng.

## Tham khảo

- [Gateway endpoints](https://docs.aws.amazon.com/vpc/latest/privatelink/gateway-endpoints.html)
- [Site-to-Site VPN quotas](https://docs.aws.amazon.com/vpn/latest/s2svpn/vpn-limits.html)
- [Direct Connect](https://docs.aws.amazon.com/directconnect/latest/UserGuide/Welcome.html)
- [MACsec](https://docs.aws.amazon.com/directconnect/latest/UserGuide/MACsec.html)

## Xem tiếp / Liên kết liên quan

- [Migration và Hybrid](../03-architecture-patterns/08-migration-and-hybrid.md)
- [Networking](../../../07-devops-cloud/networking/01-networking.md)
- [Network Cheatsheet](../07-cheatsheets/06-network-cheatsheet.md)

← [ALB vs NLB vs GWLB vs API Gateway](./07-alb-vs-nlb-vs-gwlb-vs-api-gateway.md) · [05 Exam Drills](../05-exam-drills/README.md) →
