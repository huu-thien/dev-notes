---
title: "NAT, firewall, load balancing và debug mạng"
status: done
---

# NAT, firewall, load balancing và debug mạng

> [!summary] Tóm tắt 30 giây
> - **NAT** viết lại địa chỉ/port; máy riêng đi ra được, bên ngoài không tự đi vào được.
> - Firewall **stateful** tự cho gói trả lời; **stateless** phải mở cả hai chiều.
> - Load balancer **L4** chuyển kết nối, **L7** hiểu HTTP và chia theo request.
> - Debug theo tầng: DNS → route → TCP → TLS → HTTP. Đọc đúng lỗi: `refused` khác `timeout`.

## Mục lục

- [1. NAT](#1-nat)
- [2. Firewall](#2-firewall)
- [3. Load balancing](#3-load-balancing)
- [4. VPN, proxy](#4-vpn-proxy)
- [5. Quy trình debug](#5-quy-trình-debug)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. NAT

| Loại | Đổi gì | Ví dụ |
|---|---|---|
| SNAT / masquerade | IP (và port) **nguồn** | Máy private ra Internet, NAT gateway |
| DNAT / port forward | IP/port **đích** | `docker run -p 8080:80` |

```mermaid
sequenceDiagram
    participant H as Máy 10.0.1.5
    participant N as NAT (203.0.113.7)
    participant S as Server
    H->>N: 10.0.1.5:40000 tới S:443
    N->>S: 203.0.113.7:61001 tới S:443
    S-->>N: trả về 203.0.113.7:61001
    N-->>H: trả về 10.0.1.5:40000
```

NAT giữ **bảng kết nối** (conntrack). Hệ quả:

- Kết nối rỗi lâu bị xoá khỏi bảng, gói sau đó bị bỏ: kết nối DB "treo" sau giờ nghỉ.
- Một IP public chỉ có khoảng 64 nghìn port cho mỗi đích: gọi ồ ạt tới một API có thể **cạn port SNAT**.
- Server phía sau thấy IP của NAT, không phải IP client.
- Bảng conntrack đầy: kernel báo `nf_conntrack: table full, dropping packet`.

NAT **không phải** firewall, dù tình cờ chặn kết nối vào.

## 2. Firewall

| | Stateful | Stateless |
|---|---|---|
| Nhớ kết nối | Có | Không |
| Gói trả lời | Tự cho qua | Phải có rule riêng (dải ephemeral) |
| Ví dụ | nftables với conntrack, AWS Security Group | AWS Network ACL, ACL trên router |

Trên Linux, nền tảng là **nftables** (lệnh `iptables` trên distro mới thường là lớp tương thích trên nft). `ufw` (Ubuntu) và `firewalld` (RHEL) là giao diện dễ dùng.

```text
# /etc/nftables.conf
table inet filter {
  chain input {
    type filter hook input priority 0; policy drop;
    iif "lo" accept
    ct state established,related accept
    ct state invalid drop
    meta l4proto { icmp, ipv6-icmp } accept
    ip saddr 203.0.113.0/24 tcp dport 22 accept
    tcp dport { 80, 443 } accept
    udp dport 443 accept
  }
  chain forward { type filter hook forward priority 0; policy drop; }
}
```

```bash
sudo nft -c -f /etc/nftables.conf     # chỉ kiểm cú pháp
sudo nft list ruleset
sudo ufw default deny incoming; sudo ufw allow from 203.0.113.0/24 to any port 22 proto tcp
```

> [!warning] Docker và firewall của host
> Port publish bằng Docker đi qua chain NAT/FORWARD do Docker quản lý, **có thể bỏ qua** rule `ufw` ở INPUT. Chỉ publish trên loopback (`-p 127.0.0.1:5432:5432`) hoặc thêm rule ở chain `DOCKER-USER`.

> [!warning]
> Đặt `policy drop` từ xa khi chưa cho phép SSH sẽ tự khoá mình. Chuẩn bị console hoặc lệnh hẹn giờ hoàn tác.

Chặn cả chiều ra (egress) giúp giảm thiệt hại khi bị chiếm: kẻ tấn công khó tải công cụ hoặc gửi dữ liệu ra ngoài.

## 3. Load balancing

```mermaid
flowchart LR
    U["Client"] --> D["DNS hoặc Anycast"]
    D --> L4["L4 LB: TCP, UDP"]
    L4 --> L7["L7 LB: TLS, route theo host, path"]
    L7 --> A["App 1"]
    L7 --> B["App 2"]
    L7 --> C["App 3"]
```

| | L4 | L7 |
|---|---|---|
| Nhìn thấy | IP, port | Method, path, header, cookie |
| Đơn vị chia | Kết nối | Request |
| TLS | Thường chuyển nguyên | Thường terminate |
| Chi phí | Thấp | Cao hơn, nhiều tính năng |

Với HTTP/2 và gRPC, một kết nối mang rất nhiều request: L4 có thể dồn hết tải vào một backend. Cần L7 hoặc client-side balancing.

| Thuật toán | Khi dùng |
|---|---|
| Round robin (có trọng số) | Request đều nhau |
| Least connections | Thời gian xử lý chênh lệch, kết nối dài |
| Hash (IP, header), consistent hash | Cần dính (cache cục bộ); thêm bớt node ít xáo trộn |
| Power of two choices | Cụm lớn, tránh dồn vào một node |

**Health check**: *active* (LB tự gọi `/health`) và *passive* (đánh dấu lỗi từ traffic thật). Health check nên phản ánh "node này phục vụ được không". Nếu nó kiểm cả DB dùng chung, DB chập chờn sẽ loại **toàn bộ** node cùng lúc.

**Connection draining**: trước khi tắt node, ngừng giao request mới và chờ request cũ xong. **Sticky session** che vấn đề state nằm trong process; tốt hơn là đưa session ra Redis hoặc token.

## 4. VPN, proxy

| Thành phần | Vai trò |
|---|---|
| Forward proxy | Đại diện client đi ra (lọc, cache, audit) |
| Reverse proxy | Đại diện server nhận vào, xem [Nginx](../nginx/01-nginx.md) |
| VPN (WireGuard, IPsec) | Đường hầm mã hoá nối mạng |
| Bastion | Điểm vào SSH duy nhất, xem [SSH](../linux/04-ssh.md) |

## 5. Quy trình debug

```mermaid
flowchart TD
    A["Không gọi được dịch vụ"] --> B{"Tên phân giải đúng IP?"}
    B -- "không" --> B1["DNS, /etc/hosts"]
    B -- "có" --> C{"TCP connect được?"}
    C -- "refused" --> C1["Không ai nghe port đó, hoặc bind sai interface"]
    C -- "timeout" --> C2["Firewall drop, sai route, máy chết"]
    C -- "được" --> D{"TLS ổn?"}
    D -- "không" --> D1["Chain, tên, hạn, giờ hệ thống"]
    D -- "có" --> E["HTTP status, log proxy và app"]
```

```bash
getent hosts api.example.com; dig +short api.example.com
ip route get 203.0.113.10
nc -vz -w 3 203.0.113.10 443
curl -sv -o /dev/null https://api.example.com/health
traceroute -T -p 443 api.example.com    # hoặc: mtr -T -P 443 api.example.com
sudo ss -lntup                          # phía server: ai đang nghe, ở địa chỉ nào
sudo tcpdump -ni any 'tcp port 443 and host 203.0.113.10' -c 50
```

### 5.1. Đọc lỗi

| Lỗi | Ý nghĩa | curl exit |
|---|---|---|
| `Could not resolve host` | DNS | 6 |
| `Connection refused` | Nhận RST | 7 |
| `Connection timed out` | Không có hồi đáp | 28 |
| `SSL certificate problem` | Không tin được certificate | 60 |
| `Connection reset by peer` | Bên kia hoặc thiết bị giữa gửi RST khi đang truyền | 56 |
| `Network is unreachable` | Không có route | 7 |

Đã thử trong container không có mạng: tên `.invalid` cho exit 6; port loopback đóng và IP không có route đều cho exit 7, trả về ngay.

### 5.2. Đo thời gian từng pha

```bash
curl -s -o /dev/null -w 'dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total} code=%{http_code}\n' https://api.example.com/
```

```text
dns=0.000011 tcp=0.000163 tls=0.002698 ttfb=0.003178 total=0.003239 code=200
```

Mỗi số là **mốc tích luỹ** từ lúc bắt đầu. `tcp - dns` là thời gian bắt tay, `ttfb - tls` chủ yếu là server xử lý.

### 5.3. Đọc tcpdump

| Thấy gì | Kết luận |
|---|---|
| `SYN` lặp lại, không có trả lời | Gói bị drop ở đường đi hoặc chiều về |
| `SYN` rồi `RST` | Tới nơi nhưng không ai nghe (hoặc firewall reject) |
| Bắt tay xong, gói lớn gửi lại mãi | MTU |
| Server gửi `FIN` trước sau đúng N giây rỗi | Idle timeout phía server |

Chụp ở **cả hai đầu** để biết gói mất ở đâu. File pcap có thể chứa dữ liệu nhạy cảm.

## 6. Lỗi thường gặp

❌ Mở `0.0.0.0/0` cho port database "để test".

✅ Chỉ cho phép từ security group của app, truy cập tay qua tunnel.

❌ Timeout của app ngắn hơn hay dài hơn proxy một cách ngẫu nhiên.

✅ Thiết kế chuỗi deadline giảm dần từ ngoài vào trong, và idle timeout keep-alive của backend **dài hơn** của proxy đứng trước để tránh `502` ngẫu nhiên.

❌ Health check chỉ kiểm port TCP mở.

✅ Gọi endpoint HTTP phản ánh khả năng phục vụ.

## 7. Câu hỏi phỏng vấn

> [!question]- `Connection refused` khác `timeout` ra sao?
> Refused: có phản hồi RST, mạng thông nhưng không có listener. Timeout: im lặng, thường do firewall drop hoặc sai route.

> [!question]- Security Group và Network ACL?
> SG gắn vào interface, stateful, chỉ có allow. NACL gắn vào subnet, stateless, có allow và deny, đánh giá theo số thứ tự.

> [!question]- Máy trong private subnet ra Internet bằng cách nào mà Internet không gọi vào được?
> Route mặc định tới NAT gateway đặt ở public subnet. NAT chỉ có mục cho kết nối khởi tạo từ trong.

> [!question]- Thỉnh thoảng 502, app không có log lỗi?
> Nghi race keep-alive: backend đóng kết nối rỗi đúng lúc proxy gửi request lên đó. Node.js `server.keepAliveTimeout` mặc định 5 giây, ngắn hơn đa số proxy: tăng nó lên.

## Tham khảo

- [nftables wiki](https://wiki.nftables.org/)
- [Docker: packet filtering và firewall](https://docs.docker.com/engine/network/packet-filtering-firewalls/)
- [AWS: Security groups](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-security-groups.html)
- [curl man page](https://curl.se/docs/manpage.html)
- [tcpdump man page](https://www.tcpdump.org/manpages/tcpdump.1.html)

---

← Bài trước: [DNS, HTTP và TLS](02-dns-http-tls.md) | Bài sau: [Phỏng vấn mạng: câu hỏi và tình huống](04-networking-interview.md) →
