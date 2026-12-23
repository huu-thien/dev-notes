---
title: "Networking cơ bản: IP, CIDR, DNS, routing"
status: done
---

# Networking cơ bản: IP, CIDR, DNS, routing

> [!summary] Tóm tắt 30 giây
> - **CIDR** `10.0.0.0/16`: số sau `/` là số bit cố định. Số càng **nhỏ**, dải càng **lớn**.
> - Mỗi subnet AWS mất **5 địa chỉ** dành riêng. Subnet `/24` còn 251.
> - Traffic đi được hay không phụ thuộc **hai thứ độc lập**: có **route** và được **firewall** cho phép.
> - "Public" subnet là subnet có route tới **Internet Gateway**, không phải vì tên của nó.

## Mục lục

- [1. Địa chỉ IP](#1-địa-chỉ-ip)
- [2. CIDR và cách tính](#2-cidr-và-cách-tính)
- [3. Port và protocol](#3-port-và-protocol)
- [4. Stateful và stateless](#4-stateful-và-stateless)
- [5. Routing](#5-routing)
- [6. DNS](#6-dns)
- [7. Tầng 4 và tầng 7](#7-tầng-4-và-tầng-7)
- [8. Quy trình gỡ lỗi kết nối](#8-quy-trình-gỡ-lỗi-kết-nối)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Địa chỉ IP

IPv4 dài 32 bit, viết 4 nhóm thập phân. IPv6 dài 128 bit.

| Loại | Dải | Đặc điểm |
|---|---|---|
| Private (RFC 1918) | `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` | Không định tuyến trên Internet |
| Public IPv4 | Phần còn lại (trừ các dải đặc biệt) | Định tuyến trên Internet |
| Link-local | `169.254.0.0/16` | Ví dụ IMDS `169.254.169.254`, Time Sync `169.254.169.123` |
| Loopback | `127.0.0.0/8` | Chính máy đó |
| IPv6 global unicast | Định tuyến được | Muốn chỉ cho đi ra thì dùng Egress-Only Internet Gateway |

Trên AWS:

- **Public IPv4 tự cấp**: đổi sau khi stop rồi start instance (reboot không đổi).
- **Elastic IP**: public IPv4 tĩnh, chuyển được giữa các instance. Mặc định quota 5 mỗi Region.
- **Mọi public IPv4 đều tính phí theo giờ** (từ 2/2024), kể cả đang dùng. Đây là lý do để đặt tài nguyên trong private subnet, dùng ALB chung, hoặc IPv6.

## 2. CIDR và cách tính

Số địa chỉ = `2^(32 - prefix)`.

| Prefix | Số địa chỉ | Dùng được trong subnet AWS |
|---|---|---|
| `/16` | 65.536 | 65.531 |
| `/20` | 4.096 | 4.091 |
| `/24` | 256 | 251 |
| `/26` | 64 | 59 |
| `/28` | 16 | 11 |

VPC và subnet IPv4 nằm trong khoảng **/16 đến /28**.

Năm địa chỉ AWS giữ trong subnet `10.0.1.0/24`:

| Địa chỉ | Dùng cho |
|---|---|
| `10.0.1.0` | Network address |
| `10.0.1.1` | VPC router |
| `10.0.1.2` | Dành cho DNS (resolver thật của VPC ở địa chỉ gốc VPC + 2) |
| `10.0.1.3` | Dự phòng tương lai |
| `10.0.1.255` | Broadcast (VPC không hỗ trợ broadcast nhưng vẫn giữ) |

```js
// Đếm host dùng được của một subnet AWS
const usable = (prefix) => 2 ** (32 - prefix) - 5;
console.log(usable(24)); // 251
console.log(usable(27)); // 27
```

### 2.1 Hai dải có chồng nhau không

`10.0.0.0/16` chứa `10.0.5.0/24`. Hai VPC **trùng hoặc chồng** CIDR thì **không peering được** và khó nối qua Transit Gateway hay VPN. Lên kế hoạch địa chỉ cho mọi account và on-premises ngay từ đầu. **Amazon VPC IPAM** giúp quản lý việc này.

### 2.2 Ví dụ chia VPC

```text
VPC 10.20.0.0/16
├── public   10.20.0.0/24   10.20.1.0/24   10.20.2.0/24    (ALB, NAT)
├── private  10.20.16.0/20  10.20.32.0/20  10.20.48.0/20   (app, container)
└── data     10.20.64.0/24  10.20.65.0/24  10.20.66.0/24   (RDS, cache)
```

Subnet app để lớn vì container và ENI của Lambda, EKS pod ăn nhiều địa chỉ.

## 3. Port và protocol

| Port | Dịch vụ |
|---|---|
| 22 | SSH |
| 25, 587 | SMTP |
| 53 | DNS |
| 80, 443 | HTTP, HTTPS (HTTP/3 dùng UDP 443) |
| 2049 | NFS (EFS) |
| 3306, 5432 | MySQL/MariaDB, PostgreSQL |
| 3389 | RDP |
| 445 | SMB |
| 6379 | Redis, Valkey |

| | TCP | UDP |
|---|---|---|
| Kết nối | Có bắt tay, đảm bảo thứ tự | Không |
| Dùng cho | HTTP, database | DNS, video, game, QUIC |
| Load balancer | ALB (HTTP), NLB | NLB |

**Ephemeral port**: client mở port ngẫu nhiên để nhận phản hồi. Firewall **stateless** (Network ACL) phải cho phép cả dải này ở chiều về, ví dụ 1024-65535.

## 4. Stateful và stateless

| | Security Group | Network ACL |
|---|---|---|
| Gắn vào | ENI | Subnet |
| Trạng thái | Stateful: cho chiều đi thì chiều về tự được | Stateless: khai cả hai chiều |
| Luật | Chỉ Allow | Allow và Deny, xét theo số thứ tự |

Chi tiết ở [VPC](../02-core-services/06-vpc.md).

## 5. Routing

Mỗi subnet gắn một **route table**. Route **cụ thể nhất** (prefix dài nhất) thắng.

```text
Destination      Target
10.20.0.0/16     local           # trong VPC
10.50.0.0/16     pcx-example     # VPC peering
0.0.0.0/0        nat-example     # còn lại đi ra qua NAT
```

Gói tới `10.50.1.7` đi theo peering vì `/16` cụ thể hơn `/0`.

```mermaid
flowchart LR
    I["Internet"] <--> IGW["Internet Gateway"]
    IGW <--> ALB["ALB<br/>public subnet"]
    ALB --> APP["App<br/>private subnet"]
    APP --> DB["Database<br/>data subnet"]
    APP -->|"chỉ chiều đi ra"| NAT["NAT Gateway"]
    NAT --> IGW
```

**NAT** đổi địa chỉ nguồn private thành public, cho phép máy private **chủ động ra ngoài** (cập nhật gói, gọi API) mà Internet không chủ động vào được.

## 6. DNS

| Record | Ý nghĩa |
|---|---|
| `A`, `AAAA` | Tên tới IPv4, IPv6 |
| `CNAME` | Tên tới tên khác. **Không** đặt được ở zone apex (`example.com`) |
| `Alias` (riêng Route 53) | Trỏ tới resource AWS, đặt được ở apex, tự theo IP thay đổi |
| `MX`, `TXT`, `NS`, `SOA` | Mail, xác minh, uỷ quyền zone |

**TTL** quyết định client cache câu trả lời bao lâu: TTL dài giảm truy vấn nhưng failover bằng DNS chậm. Xem [Route 53](../02-core-services/07-route53.md).

```bash
dig +short example.com A      # IP hiện tại
dig example.com NS +trace     # đi từ root tới name server có thẩm quyền
```

## 7. Tầng 4 và tầng 7

| | Layer 4 | Layer 7 |
|---|---|---|
| Nhìn thấy | IP, port | Host, path, header, cookie |
| AWS | NLB, Global Accelerator | ALB, CloudFront, API Gateway, WAF |
| Khi chọn | TCP/UDP, IP tĩnh, độ trễ rất thấp | Định tuyến theo nội dung HTTP |

## 8. Quy trình gỡ lỗi kết nối

1. Tên phân giải ra đúng IP không (`dig`)?
2. Có route cả **hai chiều** không?
3. Security Group bên đích cho phép đúng port và nguồn không?
4. NACL cho phép chiều đi và ephemeral port chiều về không?
5. Tiến trình có đang listen đúng port, đúng interface không (`ss -lntp`)?
6. Xem **VPC Flow Logs** (ACCEPT, REJECT) hoặc dùng **Reachability Analyzer**.

Timeout thường là firewall hoặc route. `Connection refused` thường là tới được máy nhưng không có gì listen.

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| `/16` nhỏ hơn `/24` | `/16` lớn hơn 256 lần |
| Quên 5 địa chỉ dành riêng | Trừ 5 ở mỗi subnet |
| Chọn CIDR trùng mạng công ty | Quy hoạch trước, không chồng lấn |
| Có public IP là ra được Internet | Cần thêm route tới IGW, Security Group, NACL |
| NAT Gateway cho Internet gọi vào server private | NAT chỉ outbound, chiều vào dùng load balancer |

## 10. Câu hỏi phỏng vấn

> [!question]- Cái gì làm một subnet thành public?
> Route table của nó có route `0.0.0.0/0` tới Internet Gateway. Instance còn cần public IP thì Internet mới tới được.

> [!question]- Subnet /27 dùng được bao nhiêu địa chỉ trên AWS?
> 32 - 5 = 27.

> [!question]- Vì sao không đặt CNAME ở zone apex?
> Chuẩn DNS không cho CNAME tồn tại cùng record khác, mà apex luôn có `SOA` và `NS`. Route 53 Alias giải quyết việc này.

> [!question]- Gọi API ra ngoài được nhưng response không về, nghĩ tới gì?
> NACL stateless chặn ephemeral port chiều vào, hoặc route chiều về thiếu.

## Tham khảo

- [VPC CIDR blocks](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-cidr-blocks.html)
- [Subnet sizing](https://docs.aws.amazon.com/vpc/latest/userguide/subnet-sizing.html)
- [RFC 1918](https://www.rfc-editor.org/rfc/rfc1918)
- [Networking trong repo (Linux, mạng)](../../../07-devops-cloud/networking/01-networking.md)

---

[← IAM](./02-iam-basics.md) | [Pricing và billing →](./04-pricing-and-billing-basics.md)
