---
title: "Phỏng vấn mạng: câu hỏi và tình huống"
status: done
---

# Phỏng vấn mạng: câu hỏi và tình huống

> [!summary] Tóm tắt 30 giây
> - Trả lời theo **tầng** và nói rõ cách kiểm chứng.
> - Câu kinh điển: "gõ URL rồi Enter", `refused` vs `timeout`, chia subnet, 502/504, DNS đổi chưa ăn.

## Mục lục

- [1. Từ URL tới màn hình](#1-từ-url-tới-màn-hình)
- [2. Câu hỏi nhanh](#2-câu-hỏi-nhanh)
- [3. Tình huống](#3-tình-huống)
- [4. Bài thiết kế](#4-bài-thiết-kế)
- [5. Lỗi trả lời thường gặp](#5-lỗi-trả-lời-thường-gặp)
- [6. Ôn nhanh](#6-ôn-nhanh)
- [Tham khảo](#tham-khảo)

## 1. Từ URL tới màn hình

```mermaid
flowchart LR
    A["Parse URL, HSTS"] --> B["DNS"]
    B --> C["TCP hoặc QUIC"]
    C --> D["TLS"]
    D --> E["CDN, LB, reverse proxy"]
    E --> F["App, cache, DB"]
    F --> G["Response, cache, render"]
```

Người trả lời tốt nêu được **độ trễ nằm ở đâu** (RTT của DNS, TCP, TLS, xử lý) và cách giảm: CDN, keep-alive, TLS 1.3, cache.

## 2. Câu hỏi nhanh

> [!question]- TCP và UDP, khi nào chọn UDP?
> Khi trễ quan trọng hơn đủ dữ liệu (voice, game), truy vấn một gói (DNS), multicast, hoặc khi giao thức tự làm tin cậy tốt hơn (QUIC).

> [!question]- `/27` có bao nhiêu host dùng được?
> 32 địa chỉ, trừ network và broadcast còn 30. Trên AWS còn 27.

> [!question]- `10.1.2.130/25` thuộc mạng nào?
> Khối 128: network `10.1.2.128`, broadcast `10.1.2.255`.

> [!question]- Hai VPC cùng dải `10.0.0.0/16` peering được không?
> Không, không thể định tuyến dải trùng. Đổi địa chỉ, hoặc dùng NAT/PrivateLink để chỉ phơi từng dịch vụ.

> [!question]- CNAME và A record?
> A trỏ tới IP. CNAME trỏ tới tên khác, resolver phân giải tiếp; không đặt ở apex.

> [!question]- SNI dùng để làm gì?
> Một IP phục vụ nhiều tên miền có certificate khác nhau: client gửi tên muốn gọi ngay trong ClientHello.

> [!question]- Forward proxy và reverse proxy?
> Forward proxy đứng phía client và đại diện client. Reverse proxy đứng trước server và đại diện server.

> [!question]- L4 và L7 load balancer?
> Xem [load balancing](03-nat-firewall-lb-debug.md). Nêu được ví dụ gRPC trên L4 bị lệch tải là điểm cộng.

## 3. Tình huống

### 3.1. API chậm chỉ từ một khu vực

Đo `curl -w` từ khu vực đó và nơi khác, so từng pha. DNS chậm: resolver hoặc record trỏ sai vùng. TCP/TLS chậm: khoảng cách, cần edge/CDN. TTFB chậm: backend hoặc DB xa. `mtr` để xem mất gói theo chặng (router trung gian hạ ưu tiên ICMP có thể trông như mất gói: chỉ tin khi các chặng sau cũng mất).

### 3.2. 502 và 504 sau load balancer

| Mã | Kiểm |
|---|---|
| 502 | Backend có chạy, đúng port, có RST hay đóng sớm, header quá lớn, sai HTTP/HTTPS |
| 504 | Thời gian xử lý so với timeout của proxy, DB lock, gọi ra ngoài không có timeout |
| 503 | Không còn target khoẻ: xem health check |

```bash
curl -sv http://10.0.1.11:3000/health     # gọi thẳng backend, bỏ qua LB
ss -lntp | grep 3000
tail -f /var/log/nginx/error.log          # "upstream prematurely closed connection"
```

### 3.3. Container gọi được IP nhưng không gọi được tên

Kiểm `cat /etc/resolv.conf` trong container. Trong user-defined network của Docker, resolver nội bộ là `127.0.0.11`; network `bridge` mặc định không phân giải tên container. Trong Kubernetes kiểm CoreDNS và `NetworkPolicy` cho port 53 cả UDP lẫn TCP.

### 3.4. Sau khi bật VPN thì không vào được vài dịch vụ

Route của VPN trùng dải mạng Docker hoặc LAN, hoặc MTU nhỏ. Kiểm `ip route get <ip>` và thử `ping -M do -s 1400 <ip>` để tìm MTU.

### 3.5. Certificate "đã gia hạn" mà client vẫn báo hết hạn

Web server chưa reload, còn node khác dùng file cũ, hoặc server gửi intermediate cũ. Kiểm trực tiếp:

```bash
echo | openssl s_client -connect example.com:443 -servername example.com 2>/dev/null \
  | openssl x509 -noout -dates -issuer
```

Nhớ kiểm cả **giờ hệ thống** của client.

## 4. Bài thiết kế

**Đề:** web app cần truy cập từ Internet, database không được lộ.

```mermaid
flowchart TB
    I["Internet"] --> C["CDN và WAF"]
    C --> LB["L7 load balancer, public subnet"]
    LB --> APP["App, private subnet"]
    APP --> DB["Database, private subnet riêng"]
    APP --> NAT["NAT gateway"] --> I
```

| Lớp | Cho phép vào |
|---|---|
| LB | 443 (và 80 để redirect) từ Internet hoặc từ CDN |
| App | Port app, chỉ từ security group của LB |
| DB | 5432, chỉ từ security group của app |
| Quản trị | Qua SSM/VPN, không mở SSH ra Internet |

Nêu thêm: nhiều AZ, health check, log truy cập, egress giới hạn, mã hoá giữa LB và app nếu yêu cầu.

## 5. Lỗi trả lời thường gặp

❌ "Ping không được nên server chết." ✅ ICMP thường bị chặn, kiểm đúng port của dịch vụ.

❌ "502 và 504 giống nhau." ✅ 502 là response sai hoặc bị từ chối, 504 là chờ quá hạn.

❌ "DNS đổi chậm vì phải lan truyền." ✅ Chủ yếu là cache còn trong TTL ở các lớp.

❌ "HTTPS thì không cần lo gì thêm." ✅ TLS bảo vệ đường truyền, không sửa lỗi phân quyền hay injection của ứng dụng.

## 6. Ôn nhanh

| Câu | Một dòng |
|---|---|
| Ba bước TCP | SYN, SYN-ACK, ACK |
| `CLOSE-WAIT` nhiều | App quên đóng socket |
| `TIME-WAIT` nhiều | Bên chủ động đóng, nên tái sử dụng kết nối |
| TTL DNS | Thời gian được cache |
| TTL IP | Số chặng còn lại |
| HSTS | Trình duyệt tự ép HTTPS |
| Anycast | Nhiều nơi quảng bá cùng một IP, gói đi tới nơi gần theo routing |

## Tham khảo

- [RFC 9293: TCP](https://www.rfc-editor.org/rfc/rfc9293)
- [RFC 9110: HTTP](https://www.rfc-editor.org/rfc/rfc9110)
- [MDN: An overview of HTTP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview)
- [Cloudflare Learning Center](https://www.cloudflare.com/learning/)

---

← Bài trước: [NAT, firewall, load balancing và debug mạng](03-nat-firewall-lb-debug.md) | Bài sau: [Docker: khái niệm](../docker/01-docker-concepts.md) →
