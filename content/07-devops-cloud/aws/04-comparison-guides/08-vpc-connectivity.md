---
title: "Nối mạng: Peering, Transit Gateway, PrivateLink, VPN, Direct Connect"
status: done
---

# Nối mạng: Peering, Transit Gateway, PrivateLink, VPN, Direct Connect

> [!summary]
> Câu đầu tiên cần hỏi: hai bên cần **thông mạng** với nhau, hay chỉ cần **gọi một dịch vụ**? Chỉ gọi dịch vụ thì PrivateLink hoặc gateway endpoint, không phải lo CIDR và không mở cả mạng. Cần thông mạng thì vài VPC dùng peering, nhiều VPC dùng Transit Gateway. Nối về văn phòng thì VPN cho nhanh, Direct Connect cho ổn định. Nền tảng routing ở [bài VPC](../02-core-services/06-vpc.md).

## Mục lục

- [Vì sao CIDR trùng chặn gần như mọi cách](#vì-sao-cidr-trùng-chặn-gần-như-mọi-cách)
- [So sánh](#so-sánh)
- [Giữa các VPC](#giữa-các-vpc)
- [Chỉ cần gọi một dịch vụ](#chỉ-cần-gọi-một-dịch-vụ)
- [Từ on-premises](#từ-on-premises)
- [DNS](#dns)
- [Chọn](#chọn)
- [Cấu hình mẫu](#cấu-hình-mẫu)
- [Hỏng ở đâu](#hỏng-ở-đâu)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Vì sao CIDR trùng chặn gần như mọi cách

VPC A và VPC B cùng dùng `10.0.0.0/16`. Máy ở A gửi gói tới `10.0.5.20`. Route `local` của A khớp, nên gói đi tìm trong chính A, không bao giờ tới B. Không có route nào sửa được, vì hai địa chỉ giống hệt nhau.

PrivateLink thoát được vì nó không nối hai mạng. Nó đặt một network interface có IP *của A* ở trong A. Máy của A gọi địa chỉ của chính mình, và AWS chuyển kết nối sang dịch vụ ở B.

Đây cũng là lý do quy hoạch địa chỉ phải làm trước. Mọi đội đều lấy `10.0.0.0/16` theo mặc định, và hai năm sau không nối được với nhau.

## So sánh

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

### Chi phí

Giá tham khảo us-east-1. Peering không có phí giờ, cùng AZ miễn phí, khác AZ tính như traffic liên AZ (0,01 USD mỗi GB mỗi chiều). Transit Gateway khoảng 0,05 USD mỗi giờ cho mỗi attachment, cộng 0,02 USD mỗi GB. Hai VPC trao đổi 50 TB mỗi tháng thì riêng phần xử lý dữ liệu qua Transit Gateway khoảng 1.000 USD.

Vì vậy có mẫu kết hợp: Transit Gateway cho toàn bộ, thêm peering trực tiếp giữa đúng cặp VPC có lưu lượng rất lớn. Route của peering cụ thể hơn nên được ưu tiên.

## Chỉ cần gọi một dịch vụ

| | Gateway endpoint | Interface endpoint (PrivateLink) |
|---|---|---|
| Service | Chỉ S3 và DynamoDB | Hầu hết AWS service và service của bạn |
| Cơ chế | Route trong route table (prefix list) | ENI có private IP trong subnet |
| Phí | Không | Theo giờ mỗi AZ và theo dữ liệu |
| Từ on-premises, VPC peering | Không dùng được | Dùng được |

- Gateway endpoint chỉ áp dụng cho traffic tới service **cùng Region**.
- Endpoint policy giới hạn được bucket, hành động qua endpoint.

Interface endpoint cũng tốn tiền giờ, khoảng 0,01 USD mỗi AZ. Mười dịch vụ, ba AZ là khoảng 220 USD mỗi tháng cho *một* VPC. Có nhiều VPC thì đặt endpoint tập trung ở một VPC và chia sẻ qua Transit Gateway kèm private hosted zone.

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

## DNS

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

## Chọn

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

## Cấu hình mẫu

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

## Hỏng ở đâu

Kiểm theo thứ tự: route chiều đi, route **chiều về**, security group, NACL (cả dải ephemeral port), DNS. Reachability Analyzer làm hộ phần lớn việc này.

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Peering `active` mà không thông | Chỉ thêm route ở một phía |
| A nối B, B nối C, A không tới C | Peering không bắc cầu |
| Có interface endpoint mà SDK vẫn ra Internet | Chưa bật private DNS |
| Tạo endpoint xong thì timeout | Security group của endpoint chưa mở 443 |
| `yum`/`dnf` hỏng sau khi thêm S3 endpoint | Endpoint policy chặn bucket chứa gói cài đặt |
| Từ văn phòng gọi S3 qua gateway endpoint không được | Gateway endpoint chỉ phục vụ trong VPC. Dùng interface endpoint |
| Kết nối được nhưng treo khi gửi gói lớn | MTU trên VPN nhỏ hơn, và ICMP bị chặn |

## Tình huống

**Tình huống:** Công ty có 40 VPC trong nhiều account và 2 văn phòng, muốn kết nối tập trung.
**Đáp án đúng:** Transit Gateway chia sẻ qua AWS RAM, VPN hoặc DX gắn vào TGW.
**Vì sao:** Một hub thay cho hàng trăm peering.

**Tình huống:** Instance private tải hàng TB từ S3, chi phí NAT cao.
**Đáp án đúng:** S3 gateway endpoint.
**Vì sao:** Không phí, không đi qua NAT.

## Câu hỏi phỏng vấn

> [!question]- Vì sao peering không bắc cầu?
> Peering là quan hệ riêng giữa hai VPC, VPC ở giữa không làm router cho bên thứ ba. Muốn hub cần Transit Gateway.

> [!question]- PrivateLink khác peering về bảo mật thế nào?
> Peering mở đường IP hai chiều giữa hai mạng. PrivateLink chỉ lộ một service, consumer chủ động gọi vào.

> [!question]- Thiết kế hybrid sẵn sàng cao với chi phí vừa phải?
> Một Direct Connect chính và Site-to-Site VPN dự phòng, BGP ưu tiên DX. Lưu ý băng thông dự phòng thấp hơn.

> [!question]- BGP cần cho gì?
> Quảng bá route động, failover tự động giữa đường, và ECMP. Direct Connect bắt buộc dùng BGP.

## Tham khảo

- [Gateway endpoints](https://docs.aws.amazon.com/vpc/latest/privatelink/gateway-endpoints.html)
- [Site-to-Site VPN quotas](https://docs.aws.amazon.com/vpn/latest/s2svpn/vpn-limits.html)
- [Direct Connect](https://docs.aws.amazon.com/directconnect/latest/UserGuide/Welcome.html)
- [MACsec](https://docs.aws.amazon.com/directconnect/latest/UserGuide/MACsec.html)
