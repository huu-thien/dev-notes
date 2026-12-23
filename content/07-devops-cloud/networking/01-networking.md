---
title: "Mạng cho DevOps: TCP/IP, port và subnet"
status: done
---

# Mạng cho DevOps: TCP/IP, port và subnet

> [!summary] Tóm tắt 30 giây
> - Mạng chia tầng: **link → IP → TCP/UDP → ứng dụng**. Debug thì đi từng tầng.
> - IP lo đưa gói tới đúng máy, port đưa tới đúng process.
> - TCP: tin cậy, có thứ tự, cần bắt tay. UDP: gửi là xong, ứng dụng tự lo. QUIC (nền của HTTP/3) chạy trên UDP.
> - `10.0.1.0/24` nghĩa là 24 bit đầu là phần mạng, còn 8 bit cho host: 256 địa chỉ.
> - Một kết nối được xác định bởi `(giao thức, IP nguồn, port nguồn, IP đích, port đích)`.

## Mục lục

- [1. Mô hình phân tầng](#1-mô-hình-phân-tầng)
- [2. IP, MAC, ARP và định tuyến](#2-ip-mac-arp-và-định-tuyến)
- [3. TCP](#3-tcp)
- [4. Port](#4-port)
- [5. CIDR và subnet](#5-cidr-và-subnet)
- [6. IPv6 tối thiểu](#6-ipv6-tối-thiểu)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Mô hình phân tầng

| Tầng TCP/IP | Tầng OSI | Đơn vị | Ví dụ | Thiết bị, thành phần |
|---|---|---|---|---|
| Ứng dụng | 5-7 | message | HTTP, DNS, SSH, TLS | proxy, L7 load balancer, WAF |
| Vận chuyển | 4 | segment / datagram | TCP, UDP, QUIC | L4 load balancer, firewall stateful |
| Internet | 3 | packet | IPv4, IPv6, ICMP | router, NAT |
| Liên kết | 1-2 | frame | Ethernet, Wi-Fi, ARP | switch, card mạng |

```mermaid
flowchart LR
    D["Dữ liệu HTTP"] --> T["+ header TCP: port, seq"]
    T --> I["+ header IP: địa chỉ, TTL"]
    I --> E["+ header Ethernet: MAC"]
    E --> W["Lên dây"]
```

Cách nói "L4" và "L7" trong hạ tầng lấy theo số của OSI.

## 2. IP, MAC, ARP và định tuyến

- **MAC** dùng trong một mạng LAN. Mỗi chặng router thay MAC nguồn/đích.
- **IP** dùng end-to-end (trừ khi qua NAT).
- **ARP** (IPv4) / **NDP** (IPv6) hỏi "IP này ở MAC nào".

Máy gửi so IP đích với subnet của mình: cùng subnet thì gửi thẳng, khác thì gửi cho **gateway**. Chọn route theo **longest prefix match**.

```bash
ip addr                 # địa chỉ trên từng interface
ip route                # bảng định tuyến
ip route get 8.8.8.8    # gói tới đây sẽ đi đường nào
ip neigh                # bảng ARP/NDP
```

```text
default via 192.168.1.1 dev eth0
10.8.0.0/16 via 10.8.0.1 dev tun0
192.168.1.0/24 dev eth0 proto kernel scope link src 192.168.1.50
```

Gói tới `10.8.3.4` đi qua `tun0` vì `/16` cụ thể hơn `default` (`/0`).

**TTL** (Hop Limit trong IPv6) giảm 1 mỗi router, về 0 thì bị bỏ và gửi ICMP Time Exceeded. `traceroute` khai thác điều này.

**MTU** là kích thước gói lớn nhất trên một link (Ethernet thường 1500 byte). Qua VPN, overlay network, MTU hiệu dụng nhỏ hơn. Nếu ICMP "Packet Too Big" bị chặn, gói lớn mất âm thầm: bắt tay được, request nhỏ chạy, response lớn treo.

## 3. TCP

### 3.1. Bắt tay và đóng kết nối

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server (LISTEN)
    C->>S: SYN (seq=x)
    S-->>C: SYN-ACK (seq=y, ack=x+1)
    C->>S: ACK (ack=y+1)
    Note over C,S: ESTABLISHED
    C->>S: dữ liệu
    S-->>C: ACK
    C->>S: FIN
    S-->>C: ACK
    S->>C: FIN
    C-->>S: ACK
    Note over C: TIME-WAIT
```

| Trạng thái | Ý nghĩa và khi đáng lo |
|---|---|
| `LISTEN` | Đang chờ kết nối |
| `SYN-SENT` nhiều | Không nhận được SYN-ACK: firewall drop, đích chết |
| `SYN-RECV` nhiều | Hàng đợi bắt tay đầy hoặc SYN flood |
| `ESTABLISHED` tăng mãi | Leak kết nối, pool không trả |
| `TIME-WAIT` | Bình thường ở bên **đóng trước**; quá nhiều có thể cạn port nguồn |
| `CLOSE-WAIT` tăng | Bên kia đã đóng nhưng **app của bạn chưa `close()`**: bug trong code |

### 3.2. Cơ chế tin cậy

- **Sequence number** và ACK: phát hiện mất, truyền lại, sắp đúng thứ tự.
- **Flow control** (receive window): bên nhận báo còn chứa được bao nhiêu.
- **Congestion control** (CUBIC, BBR): bên gửi tự giảm tốc khi mạng nghẽn.
- **Head-of-line blocking**: mất một segment thì dữ liệu phía sau phải chờ.

TCP là **luồng byte**, không giữ ranh giới message. Một lần `send` có thể thành nhiều lần `recv` và ngược lại, nên giao thức tầng trên phải tự đóng khung (độ dài, delimiter).

| | TCP | UDP | QUIC |
|---|---|---|---|
| Thiết lập | 1 RTT | Không | 1 RTT gồm cả TLS; 0-RTT khi nối lại |
| Tin cậy, thứ tự | Có | Không | Có, theo từng stream |
| Mã hoá | Thêm TLS | Không | Luôn có (TLS 1.3) |
| Đổi IP (Wi-Fi sang 4G) | Đứt | Không có khái niệm | Giữ được nhờ connection ID |
| Dùng cho | HTTP/1.1, HTTP/2, DB | DNS, game, voice | HTTP/3 |

### 3.3. Timeout và keepalive

| Loại | Canh cái gì |
|---|---|
| Connect timeout | Bắt tay không xong |
| Read/idle timeout | Không có byte nào giữa hai lần đọc |
| Total deadline | Tổng thời gian của request |
| TCP keepalive | Phát hiện peer chết khi kết nối rỗi (mặc định Linux chờ 7200 giây) |
| HTTP keep-alive | Tái sử dụng kết nối cho nhiều request (khái niệm khác TCP keepalive) |

NAT và load balancer âm thầm xoá kết nối rỗi sau vài phút. Connection pool phải có thời gian rỗi **ngắn hơn** thiết bị ở giữa, hoặc gửi keepalive.

## 4. Port

| Dải (IANA) | Tên | Ghi chú |
|---|---|---|
| 0-1023 | System ports | Cần quyền để bind trên Linux |
| 1024-49151 | Registered | App thường dùng |
| 49152-65535 | Dynamic | Linux mặc định dùng dải ephemeral 32768-60999 (`net.ipv4.ip_local_port_range`) |

| Port | Dịch vụ | Port | Dịch vụ |
|---|---|---|---|
| 22 | SSH, SFTP | 443 | HTTPS (TCP), HTTP/3 (UDP) |
| 21, 990 | FTP/FTPS | 5432 | PostgreSQL |
| 25, 587, 465 | SMTP | 6379 | Redis |
| 53 | DNS | 27017 | MongoDB |
| 80 | HTTP | 9090 | Prometheus |

Bind `127.0.0.1` chỉ nhận từ chính máy đó. Bind `0.0.0.0` (hoặc `::`) nhận trên mọi interface. App trong container bind `127.0.0.1` thì publish port cũng không vào được.

## 5. CIDR và subnet

`a.b.c.d/n`: `n` bit đầu là phần mạng. Số địa chỉ = `2^(32-n)`.

| Prefix | Netmask | Số địa chỉ | Host dùng được (mạng thường) |
|---|---|---|---|
| `/32` | 255.255.255.255 | 1 | một máy |
| `/30` | 255.255.255.252 | 4 | 2 |
| `/28` | 255.255.255.240 | 16 | 14 |
| `/26` | 255.255.255.192 | 64 | 62 |
| `/24` | 255.255.255.0 | 256 | 254 |
| `/20` | 255.255.240.0 | 4096 | 4094 |
| `/16` | 255.255.0.0 | 65536 | 65534 |

Mạng thường trừ 2 địa chỉ (network, broadcast). Cloud trừ nhiều hơn: AWS VPC giữ 5 địa chỉ mỗi subnet.

### 5.1. Tính tay

`192.168.10.77/26`: mỗi khối 64 địa chỉ (0, 64, 128, 192). `77` nằm trong khối 64, nên network `192.168.10.64`, broadcast `192.168.10.127`.

Đoạn code tính và kết quả chạy thật:

```js
const ip2n = s => s.split('.').reduce((a, o) => ((a << 8) | Number(o)) >>> 0, 0);
const n2ip = n => [24, 16, 8, 0].map(s => (n >>> s) & 255).join('.');

function cidr(c) {
  const [ip, p] = c.split('/'); const len = Number(p);
  const mask = len === 0 ? 0 : (~0 << (32 - len)) >>> 0;
  const net = (ip2n(ip) & mask) >>> 0;
  const bcast = (net | (~mask >>> 0)) >>> 0;
  return { network: n2ip(net), mask: n2ip(mask), broadcast: n2ip(bcast), total: 2 ** (32 - len) };
}
```

```text
192.168.10.77/26 → network 192.168.10.64, broadcast 192.168.10.127, 64 địa chỉ
10.0.5.200/20    → network 10.0.0.0,      broadcast 10.0.15.255,    4096 địa chỉ
172.31.255.1/12  → network 172.16.0.0,    broadcast 172.31.255.255, 1048576 địa chỉ
```

### 5.2. Dải đặc biệt

| Dải | Dùng cho |
|---|---|
| `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` | Địa chỉ riêng (RFC 1918) |
| `127.0.0.0/8`, `::1/128` | Loopback |
| `169.254.0.0/16`, `fe80::/10` | Link-local; `169.254.169.254` là metadata service trên nhiều cloud |
| `100.64.0.0/10` | Carrier-grade NAT |
| `192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24` | Dùng trong tài liệu |
| `fc00::/7` | Unique local IPv6 |

Chia VPC: chọn dải **không trùng** với mạng công ty, VPC khác sẽ peering, và mạng Docker (`172.17.0.0/16` mặc định). Trùng dải thì không định tuyến được giữa hai bên.

```mermaid
flowchart TB
    V["VPC 10.20.0.0/16"] --> A["AZ a"]
    V --> B["AZ b"]
    A --> A1["public 10.20.0.0/24"]
    A --> A2["private app 10.20.16.0/20"]
    A --> A3["private db 10.20.32.0/24"]
    B --> B1["public 10.20.1.0/24"]
    B --> B2["private app 10.20.48.0/20"]
    B --> B3["private db 10.20.33.0/24"]
```

## 6. IPv6 tối thiểu

128 bit, viết hex 8 nhóm, `::` thay một chuỗi nhóm 0 (một lần duy nhất). Subnet LAN chuẩn là `/64`. Không cần NAT vì đủ địa chỉ, nên firewall là lớp chặn bắt buộc. Trong URL phải đặt trong ngoặc vuông: `http://[2001:db8::1]:8080/`.

## 7. Lỗi thường gặp

❌ Nghĩ `ping` được nghĩa là dịch vụ chạy (ping dùng ICMP, không chạm port TCP). Và ngược lại, ping fail chưa chắc máy chết: ICMP thường bị chặn.

✅ Kiểm đúng port: `nc -vz host 443` hoặc `curl -v`.

❌ Đặt VPC `172.17.0.0/16` rồi container không gọi được máy trong VPC.

✅ Lập kế hoạch địa chỉ trước, tránh dải mặc định của Docker và VPN.

❌ Gọi `localhost` từ container để tới dịch vụ trên host hoặc container khác.

✅ Dùng tên service trong cùng network, hoặc `host.docker.internal` (Linux cần `--add-host=host.docker.internal:host-gateway`).

## 8. Câu hỏi phỏng vấn

> [!question]- Vì sao TCP bắt tay 3 bước, không phải 2?
> Mỗi chiều cần thống nhất sequence number khởi đầu và được xác nhận. Hai bước thì server không biết client đã nhận được số của mình, và SYN cũ lạc đến muộn có thể tạo kết nối ma.

> [!question]- `TIME-WAIT` để làm gì?
> Để ACK cuối có thể gửi lại nếu bị mất, và để segment cũ không lẫn vào kết nối mới cùng 4-tuple. Cách giảm số lượng là tái sử dụng kết nối, không phải tắt cơ chế.

> [!question]- Server nghe một port 443, sao phục vụ được hàng vạn client?
> Kết nối phân biệt bằng cả 4 thành phần địa chỉ, không chỉ port đích. Giới hạn thực tế là fd, bộ nhớ.

> [!question]- Client gọi nhiều kết nối ngắn tới cùng một đích bị `EADDRNOTAVAIL`?
> Cạn port ephemeral (nhiều `TIME-WAIT`). Dùng connection pool, keep-alive.

## Tham khảo

- [RFC 9293: TCP](https://www.rfc-editor.org/rfc/rfc9293)
- [RFC 768: UDP](https://www.rfc-editor.org/rfc/rfc768)
- [RFC 9000: QUIC](https://www.rfc-editor.org/rfc/rfc9000)
- [RFC 1918: Private addresses](https://www.rfc-editor.org/rfc/rfc1918)
- [IANA Service Name and Port Number Registry](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml)
- [Linux ip-sysctl](https://docs.kernel.org/networking/ip-sysctl.html)

---

← Bài trước: [Phỏng vấn Linux: câu hỏi và tình huống](../linux/05-linux-interview.md) | Bài sau: [DNS, HTTP và TLS](02-dns-http-tls.md) →
