---
title: "Networking cơ bản: một gói tin đi như thế nào"
status: done
---

# Networking cơ bản: một gói tin đi như thế nào

> [!summary]
> Để máy A nói chuyện với máy B cần đúng bốn điều: tên phân giải ra đúng địa chỉ, có đường đi **và** đường về, firewall hai phía cho qua, và có chương trình đang nghe ở cổng đó. Gỡ lỗi mạng là kiểm bốn điều này theo thứ tự. Bài này là nền cho [bài VPC](../02-core-services/06-vpc.md).

## Mục lục

- [Địa chỉ IP](#địa-chỉ-ip)
- [CIDR](#cidr)
- [TCP và UDP](#tcp-và-udp)
- [Stateful và stateless](#stateful-và-stateless)
- [Routing](#routing)
- [DNS](#dns)
- [TLS trong ba câu](#tls-trong-ba-câu)
- [Tầng 4 và tầng 7](#tầng-4-và-tầng-7)
- [Gỡ lỗi theo thứ tự](#gỡ-lỗi-theo-thứ-tự)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Địa chỉ IP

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

Router trên Internet vứt gói tin có địa chỉ private, vì hàng triệu mạng cùng dùng `10.0.0.5`. Vì vậy máy private muốn ra ngoài phải có thứ đổi địa chỉ hộ nó.

## CIDR

`10.20.16.0/20` nghĩa là 20 bit đầu cố định, 12 bit còn lại tự do, tức 4.096 địa chỉ. Để biết dải kết thúc ở đâu, viết octet thứ ba ra nhị phân:

```text
10.20.16.0/20
octet 3 = 16 = 0001 0000
               ^^^^ 4 bit đầu cố định (16 + 4 = 20)
                    ^^^^ 4 bit tự do: 0000 → 1111
→ octet 3 chạy từ 16 đến 31
→ dải: 10.20.16.0 – 10.20.31.255
→ dải /20 kế tiếp bắt đầu ở 10.20.32.0
```

Mẹo tính nhanh: `/20` nhảy theo bước 16 ở octet thứ ba, `/21` bước 8, `/22` bước 4, `/23` bước 2. Địa chỉ bắt đầu phải chia hết cho bước, nên `10.20.10.0/20` không hợp lệ.

| Prefix | Số địa chỉ | Dùng được trong subnet AWS |
|---|---|---|
| `/16` | 65.536 | 65.531 |
| `/20` | 4.096 | 4.091 |
| `/24` | 256 | 251 |
| `/26` | 64 | 59 |
| `/28` | 16 | 11 |

| Địa chỉ | Dùng cho |
|---|---|
| `10.0.1.0` | Network address |
| `10.0.1.1` | VPC router |
| `10.0.1.2` | Dành cho DNS (resolver thật của VPC ở địa chỉ gốc VPC + 2) |
| `10.0.1.3` | Dự phòng tương lai |
| `10.0.1.255` | Broadcast (VPC không hỗ trợ broadcast nhưng vẫn giữ) |

Dải DNS đáng nhớ là "gốc VPC cộng 2": với VPC `10.20.0.0/16` là `10.20.0.2`. Đó là resolver mà mọi máy trong VPC hỏi.

### Chồng lấn

`10.0.0.0/16` chứa `10.0.5.0/24`. Hai VPC **trùng hoặc chồng** CIDR thì **không peering được** và khó nối qua Transit Gateway hay VPN. Lên kế hoạch địa chỉ cho mọi account và on-premises ngay từ đầu. **Amazon VPC IPAM** giúp quản lý việc này.

Lý do kỹ thuật rất đơn giản: route table chỉ biết đích đến. Nếu `10.0.0.0/16` vừa là mạng của mình vừa là mạng bên kia thì gói tới `10.0.5.7` luôn đi vào `local`. Đổi CIDR sau khi đã có hệ thống chạy gần như là dựng lại, nên bỏ nửa giờ lập bảng địa chỉ từ đầu là khoản đầu tư tốt.

```mermaid
flowchart TB
  subgraph V["VPC 10.20.0.0/16"]
    subgraph P["public: ALB, NAT"]
      direction LR
      P1["10.20.0.0/24"] ~~~ P2["10.20.1.0/24"] ~~~ P3["10.20.2.0/24"]
    end
    subgraph A["private: app, container"]
      direction LR
      A1["10.20.16.0/20"] ~~~ A2["10.20.32.0/20"] ~~~ A3["10.20.48.0/20"]
    end
    subgraph D["data: RDS, cache"]
      direction LR
      D1["10.20.64.0/24"] ~~~ D2["10.20.65.0/24"] ~~~ D3["10.20.66.0/24"]
    end
    P --> A --> D
  end
```

Subnet app để lớn vì container và ENI của Lambda, EKS pod ăn nhiều địa chỉ.

## TCP và UDP

TCP bắt tay ba bước trước khi gửi dữ liệu: SYN, SYN-ACK, ACK. Biết điều đó thì đọc được lỗi:

- **Timeout**: gửi SYN mà không ai trả lời. Gói bị vứt im lặng (security group, NACL) hoặc không có đường đi hay đường về.
- **Connection refused**: nhận RST. Tới được máy, nhưng cổng đó không có chương trình nào nghe.
- **Connection reset**: đã nối được rồi bị cắt. Ứng dụng chết, hoặc thiết bị ở giữa quên mất kết nối vì nhàn rỗi quá lâu.
- **Nối được mà treo khi gửi nhiều**: nghi MTU. Gói nhỏ qua lọt, gói lớn bị vứt và thông báo ICMP bị chặn.

Mỗi kết nối được nhận diện bằng năm thành phần: giao thức, IP nguồn, cổng nguồn, IP đích, cổng đích. Client dùng một **cổng tạm** (ephemeral) cho cổng nguồn, và phản hồi quay về cổng đó. Đây là lý do firewall stateless phải mở 1024 tới 65535 ở chiều về, và cũng là lý do NAT Gateway có trần khoảng 55.000 kết nối đồng thời tới *cùng một* đích.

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

## Stateful và stateless

| | Security Group | Network ACL |
|---|---|---|
| Gắn vào | ENI | Subnet |
| Trạng thái | Stateful: cho chiều đi thì chiều về tự được | Stateless: khai cả hai chiều |
| Luật | Chỉ Allow | Allow và Deny, xét theo số thứ tự |

Security group ghi nhớ kết nối nên phản hồi tự được cho qua. NACL xét từng gói độc lập, không biết gói này là phản hồi của gói nào.

## Routing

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

Định tuyến là chuyện **hai chiều độc lập**. Gói đi tới nơi, nhưng nếu route table bên kia không có đường về dải của bạn thì phản hồi mất, và phía bạn thấy đúng như bị firewall chặn. Peering, VPN và Transit Gateway hỏng vì chuyện này nhiều nhất.

NAT cũng có thể hiểu qua cổng: `10.20.16.5:43210` được đổi thành `54.x.x.x:12345`, và NAT ghi vào bảng. Phản hồi về cổng 12345 thì tra bảng đổi lại. Gói từ ngoài gửi tới mà không có trong bảng thì bị vứt, nên không ai chủ động vào được.

## DNS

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

## TLS trong ba câu

Client và server thống nhất khoá, server đưa chứng chỉ chứng minh nó là chủ của tên miền, rồi mọi thứ sau đó được mã hoá. Tên miền được gửi dạng rõ trong bước đầu (SNI), nên load balancer chọn đúng chứng chỉ và Network Firewall lọc theo tên miền được mà không cần giải mã. Chứng chỉ sai tên, hết hạn, hoặc thiếu chứng chỉ trung gian là ba lỗi TLS hay gặp.

## Tầng 4 và tầng 7

| | Layer 4 | Layer 7 |
|---|---|---|
| Nhìn thấy | IP, port | Host, path, header, cookie |
| AWS | NLB, Global Accelerator | ALB, CloudFront, API Gateway, WAF |
| Khi chọn | TCP/UDP, IP tĩnh, độ trễ rất thấp | Định tuyến theo nội dung HTTP |

Thiết bị tầng 4 chuyển gói mà không hiểu nội dung. Thiết bị tầng 7 phải kết thúc kết nối, giải mã, đọc request rồi mở kết nối khác. Vì vậy nó làm được nhiều hơn, tốn hơn, và phải giữ chứng chỉ.

## Gỡ lỗi theo thứ tự

```bash
dig +short api.internal.example.com      # 1. tên ra đúng IP chưa?
nc -vz 10.20.16.5 5432                   # 2. cổng tới được không? timeout hay refused?
ss -lntp                                 # 3. trên máy đích: có ai nghe, trên 0.0.0.0 hay 127.0.0.1?
curl -v https://api.internal.example.com # 4. TLS và HTTP
```

1. Tên phân giải ra đúng IP không (`dig`)?
2. Có route cả **hai chiều** không?
3. Security Group bên đích cho phép đúng port và nguồn không?
4. NACL cho phép chiều đi và ephemeral port chiều về không?
5. Tiến trình có đang listen đúng port, đúng interface không (`ss -lntp`)?
6. Xem **VPC Flow Logs** (ACCEPT, REJECT) hoặc dùng **Reachability Analyzer**.

Timeout thường là firewall hoặc route. `Connection refused` thường là tới được máy nhưng không có gì listen.

Dòng `127.0.0.1:3000` ở bước 3 là lỗi rất hay gặp với container: ứng dụng chỉ nghe trong nội bộ máy, nên từ ngoài luôn bị refused.

## Câu hỏi phỏng vấn

> [!question]- Timeout và connection refused khác nhau thế nào khi điều tra?
> Refused nghĩa là đường đi, đường về và firewall đều ổn, chỉ thiếu chương trình nghe. Timeout nghĩa là gói mất ở đâu đó, nên kiểm tra SG, NACL, route hai chiều.

> [!question]- Cái gì làm một subnet thành public?
> Route table có `0.0.0.0/0` trỏ tới Internet Gateway. Tên subnet không có ý nghĩa gì. Máy trong đó còn cần public IP thì Internet mới tới được.

> [!question]- Dải 10.20.16.0/20 kết thúc ở đâu, dùng được bao nhiêu địa chỉ trên AWS?
> Kết thúc ở `10.20.31.255`. 4.096 trừ 5 còn 4.091.

> [!question]- Vì sao NACL phải mở cổng cao ở chiều về?
> Phản hồi quay về cổng tạm mà client đã chọn. NACL không nhớ kết nối nên phải cho phép dải đó một cách tường minh.

> [!question]- Vì sao không đặt CNAME ở zone apex?
> CNAME không được đứng chung với record khác, mà apex luôn có SOA và NS. Alias của Route 53 trả thẳng record A nên tránh được.

## Tham khảo

- [VPC CIDR blocks](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-cidr-blocks.html)
- [Subnet sizing](https://docs.aws.amazon.com/vpc/latest/userguide/subnet-sizing.html)
- [RFC 1918](https://www.rfc-editor.org/rfc/rfc1918)
- [Networking trong repo (Linux, mạng)](../../../07-devops-cloud/networking/01-networking.md)

---

[← IAM](./02-iam-basics.md) | [Pricing và billing →](./04-pricing-and-billing-basics.md)

---

[← IAM](./02-iam-basics.md) | [Pricing và billing →](./04-pricing-and-billing-basics.md)
