---
title: "DNS, HTTP và TLS"
status: done
---

# DNS, HTTP và TLS

> [!summary] Tóm tắt 30 giây
> - **DNS** đổi tên thành địa chỉ theo cây phân cấp, có **cache theo TTL**. "DNS chưa cập nhật" thường là cache.
> - **HTTP** có cùng ngữ nghĩa qua các phiên bản. HTTP/2 ghép nhiều stream trên một TCP, HTTP/3 chạy trên QUIC.
> - **TLS 1.3** bắt tay 1 RTT, xác thực server bằng certificate chain, khoá phiên sinh từ trao đổi khoá tạm thời.
> - Certificate công khai đang **ngắn hạn dần** (tối đa 47 ngày vào 2029): bắt buộc tự động gia hạn.

## Mục lục

- [1. DNS](#1-dns)
- [2. HTTP](#2-http)
- [3. TLS](#3-tls)
- [4. Lỗi thường gặp](#4-lỗi-thường-gặp)
- [5. Câu hỏi phỏng vấn](#5-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. DNS

### 1.1. Đường đi của một truy vấn

```mermaid
sequenceDiagram
    participant A as App
    participant R as Recursive resolver
    participant Root as Root
    participant TLD as TLD .com
    participant Auth as Authoritative example.com
    A->>R: A của api.example.com?
    R->>Root: ai quản .com?
    Root-->>R: NS của .com
    R->>TLD: ai quản example.com?
    TLD-->>R: NS của example.com
    R->>Auth: api.example.com?
    Auth-->>R: 203.0.113.10, TTL 300
    R-->>A: 203.0.113.10
```

Cache tồn tại ở nhiều lớp: browser, app/runtime, OS (`systemd-resolved`), resolver. Trên Linux, app thường đi qua `getaddrinfo` nên chịu `/etc/hosts` và `/etc/nsswitch.conf`; `dig` hỏi thẳng DNS nên có thể cho kết quả khác.

### 1.2. Loại record

| Record | Ý nghĩa | Lưu ý |
|---|---|---|
| `A` / `AAAA` | Tên → IPv4 / IPv6 | Nhiều record để phân tải thô |
| `CNAME` | Bí danh sang tên khác | Không đặt được ở apex zone và không đi cùng record khác cùng tên |
| `ALIAS`/`ANAME` | Tính năng riêng của nhà cung cấp cho apex | Không phải record chuẩn |
| `MX` | Máy nhận mail | Có độ ưu tiên |
| `TXT` | Văn bản | SPF, DKIM, DMARC, xác minh sở hữu |
| `NS` / `SOA` | Ai quản zone | |
| `SRV` | Host và port của dịch vụ | Dùng trong service discovery |
| `CAA` | CA nào được cấp certificate | Nên đặt |
| `PTR` | IP → tên | Reverse DNS |
| `SVCB` / `HTTPS` | Tham số kết nối (ALPN `h3`, ECH) | RFC 9460 |

```bash
dig api.example.com A +noall +answer
dig +trace example.com            # đi từ root
dig @1.1.1.1 example.com MX +short
dig -x 203.0.113.10
getent hosts api.example.com      # theo đúng cách app phân giải
resolvectl status
```

### 1.3. TTL và đổi địa chỉ

TTL là thời gian resolver được giữ kết quả. Kế hoạch chuyển đổi:

1. Hạ TTL xuống 60 giây, **trước** ít nhất bằng TTL cũ.
2. Đổi record, giữ hệ cũ chạy song song.
3. Theo dõi traffic hệ cũ giảm hết rồi mới tắt. Một số client giữ IP lâu hơn TTL (kết nối keep-alive, cache trong runtime).
4. Trả TTL về mức cũ.

Kết quả "không tồn tại" (NXDOMAIN) cũng được cache, theo tham số trong SOA.

### 1.4. Bảo mật DNS

| Cơ chế | Bảo vệ | Không bảo vệ |
|---|---|---|
| **DNSSEC** | Tính toàn vẹn, nguồn gốc dữ liệu (chữ ký) | Không mã hoá truy vấn |
| **DoT** (853), **DoH** (443) | Mã hoá giữa client và resolver | Không kiểm chứng dữ liệu từ authoritative |

Record trỏ tới tài nguyên đã xoá (CNAME tới bucket, app service cũ) có thể bị người khác chiếm lại: **subdomain takeover**. Xoá record cùng lúc với tài nguyên.

## 2. HTTP

### 2.1. Ngữ nghĩa

| Method | Safe | Idempotent | Dùng |
|---|---|---|---|
| GET, HEAD | Có | Có | Đọc |
| PUT, DELETE | Không | Có | Thay thế, xoá |
| POST | Không | Không | Tạo, hành động |
| PATCH | Không | Không bắt buộc | Sửa một phần |
| OPTIONS | Có | Có | Hỏi khả năng, CORS preflight |

Chỉ tự retry request **idempotent**, hoặc dùng idempotency key.

| Status | Ai thường gây ra |
|---|---|
| `301`/`308`, `302`/`307` | Redirect vĩnh viễn / tạm; `308` và `307` giữ nguyên method |
| `401` / `403` | Chưa xác thực / không đủ quyền |
| `429` | Vượt rate limit, xem `Retry-After` |
| `499` | Mã riêng của nginx: client đóng trước khi có response |
| `502` | Proxy nhận response sai hoặc bị từ chối từ upstream |
| `503` | Không có backend khoẻ, hoặc đang bảo trì |
| `504` | Proxy chờ upstream quá hạn |

### 2.2. HTTP/1.1, HTTP/2, HTTP/3

| | HTTP/1.1 | HTTP/2 | HTTP/3 |
|---|---|---|---|
| Nền | TCP | TCP (browser yêu cầu TLS) | QUIC/UDP |
| Song song | Nhiều kết nối | Nhiều stream trên một kết nối | Stream độc lập |
| Nén header | Không | HPACK | QPACK |
| Head-of-line blocking | Ở tầng HTTP | Còn ở tầng TCP | Hết ở tầng transport |

Trình duyệt biết server có HTTP/3 qua header `Alt-Svc` hoặc DNS record `HTTPS`, và vẫn lùi về TCP khi UDP 443 bị chặn.

### 2.3. Header hạ tầng cần biết

| Header | Ý nghĩa |
|---|---|
| `Host` | Chọn virtual host |
| `X-Forwarded-For`, `-Proto`, `-Host` | Thông tin gốc qua proxy (de facto); `Forwarded` là chuẩn RFC 7239 |
| `Cache-Control`, `ETag`, `Vary` | Điều khiển cache |
| `Strict-Transport-Security` | Bắt trình duyệt chỉ dùng HTTPS |

> [!warning]
> `X-Forwarded-For` do client gửi được. Chỉ tin phần do proxy **của bạn** thêm vào: cấu hình danh sách trusted proxy, lấy IP từ phải sang.

## 3. TLS

### 3.1. Bắt tay TLS 1.3

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: ClientHello (SNI, ALPN, key share)
    S-->>C: ServerHello (key share)
    Note over C,S: từ đây đã mã hoá
    S-->>C: EncryptedExtensions, Certificate, CertificateVerify, Finished
    C->>C: Kiểm chain, tên miền, hạn
    C->>S: Finished + request đầu tiên
    S-->>C: response
```

- **SNI**: client nói muốn tên nào, để server chọn certificate. **ECH** mã hoá cả phần này.
- **ALPN**: thương lượng `h2`, `http/1.1`, `h3`.
- **Forward secrecy**: khoá trao đổi là tạm thời, lộ private key của certificate không giải mã được traffic cũ.
- **0-RTT**: gửi dữ liệu ngay khi nối lại, nhưng có thể bị **phát lại**; chỉ cho request idempotent.

TLS 1.3 hiện được định nghĩa ở RFC 9846 (07/2026, thay RFC 8446, tương thích ngược). TLS 1.0/1.1 đã bị khai tử (RFC 8996). Các stack mới hỗ trợ trao đổi khoá lai hậu lượng tử `X25519MLKEM768`.

### 3.2. Certificate chain

```mermaid
flowchart LR
    R["Root CA (có sẵn trong trust store)"] --> I["Intermediate CA"]
    I --> L["Certificate của api.example.com (SAN)"]
```

Server phải gửi **leaf + intermediate**. Thiếu intermediate: browser có thể vẫn chạy (tự tìm), còn `curl`, app backend báo `unable to get local issuer certificate`. Tên được kiểm theo **SAN**, không theo CN.

### 3.3. Thời hạn certificate

CA/Browser Forum (ballot SC-081) giảm dần hạn tối đa của certificate TLS công khai:

| Cấp từ | Hạn tối đa |
|---|---|
| trước 15/03/2026 | 398 ngày |
| 15/03/2026 | 200 ngày |
| 15/03/2027 | 100 ngày |
| 15/03/2029 | 47 ngày |

Let's Encrypt cũng rút từ 90 xuống 64 ngày (02/2027) và 45 ngày (02/2028). Kết luận: gia hạn bằng **ACME** tự động, ưu tiên client hỗ trợ ARI, và cảnh báo khi còn dưới một phần ba thời hạn.

### 3.4. Thực hành với openssl và curl

Đã chạy trong container: tạo certificate tự ký cho `app.test`, chạy HTTPS server bằng Node.

```bash
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 1 \
  -subj /CN=app.test -addext subjectAltName=DNS:app.test -keyout k.pem -out c.pem
openssl x509 -in c.pem -noout -subject -dates -ext subjectAltName
```

```text
$ curl https://app.test:8443/          # chưa tin CA
curl: (60) SSL certificate problem: self-signed certificate
$ curl --cacert c.pem https://app.test:8443/
ok
$ curl --cacert c.pem https://other.test:8443/     # sai tên
curl: (60) SSL: no alternative certificate subject name matches target host name 'other.test'
$ openssl s_client -connect 127.0.0.1:8443 -servername app.test -CAfile c.pem
Server Temp Key: X25519, 253 bits
New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
Verify return code: 0 (ok)
```

(Dùng thêm `--resolve app.test:8443:127.0.0.1` để khỏi sửa `/etc/hosts`.)

### 3.5. mTLS

Cả hai phía đều trình certificate. Dùng giữa các service (service mesh), API đối tác, thiết bị IoT. Chi phí nằm ở cấp phát, xoay vòng và thu hồi certificate.

## 4. Lỗi thường gặp

❌ `curl -k` / `NODE_TLS_REJECT_UNAUTHORIZED=0` để hết lỗi certificate. Mất toàn bộ xác thực server.

✅ Thêm đúng CA (`--cacert`, `NODE_EXTRA_CA_CERTS`), sửa chain trên server.

❌ Đặt CNAME ở apex `example.com`.

✅ Dùng ALIAS/ANAME của nhà cung cấp hoặc A/AAAA.

❌ Gia hạn certificate bằng lịch nhắc thủ công.

✅ ACME tự động, giám sát ngày hết hạn từ bên ngoài, reload web server sau khi gia hạn.

❌ Bật HSTS `includeSubDomains; preload` khi còn subdomain chỉ chạy HTTP.

✅ Tăng dần `max-age` và kiểm kê subdomain trước.

## 5. Câu hỏi phỏng vấn

> [!question]- Gõ `https://example.com` rồi Enter, chuyện gì xảy ra?
> Phân giải DNS (qua các lớp cache), mở TCP (hoặc QUIC), bắt tay TLS với SNI/ALPN, kiểm certificate, gửi HTTP request qua CDN/load balancer/proxy tới app, app gọi DB/cache, trả response, trình duyệt cache và render.

> [!question]- Đổi A record mà người dùng vẫn vào server cũ?
> Cache còn trong TTL, kết nối keep-alive cũ, cache trong runtime, `/etc/hosts`. So `dig @authoritative` với `dig` qua resolver.

> [!question]- TLS dùng mã hoá đối xứng hay bất đối xứng?
> Cả hai: bất đối xứng để xác thực và trao đổi khoá, đối xứng (AES-GCM, ChaCha20-Poly1305) cho dữ liệu.

> [!question]- HTTP/2 nhanh hơn HTTP/1.1 ở mọi mạng?
> Không. Mạng mất gói nhiều thì một kết nối TCP duy nhất bị chặn toàn bộ stream. HTTP/3 giải quyết điểm này.

## Tham khảo

- [RFC 1034](https://www.rfc-editor.org/rfc/rfc1034) và [RFC 1035](https://www.rfc-editor.org/rfc/rfc1035): DNS
- [RFC 9110: HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110)
- [RFC 9113: HTTP/2](https://www.rfc-editor.org/rfc/rfc9113), [RFC 9114: HTTP/3](https://www.rfc-editor.org/rfc/rfc9114)
- [RFC 9846: TLS 1.3](https://www.rfc-editor.org/rfc/rfc9846)
- [CA/B Forum SC-081](https://cabforum.org/2025/04/11/ballot-sc081v3-introduce-schedule-of-reducing-validity-and-data-reuse-periods/)
- [Let's Encrypt: từ 90 xuống 45 ngày](https://letsencrypt.org/2025/12/02/from-90-to-45)

---

← Bài trước: [Mạng cho DevOps: TCP/IP, port và subnet](01-networking.md) | Bài sau: [NAT, firewall, load balancing và debug mạng](03-nat-firewall-lb-debug.md) →
