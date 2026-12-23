---
title: "Phỏng vấn Nginx: câu hỏi và tình huống"
status: done
---

# Phỏng vấn Nginx: câu hỏi và tình huống

> [!summary] Tóm tắt 30 giây
> - Hay hỏi: event-driven, thứ tự `location`, `proxy_pass`, thuật toán LB, 502/504, TLS, cache, rate limit.
> - Luôn nhắc phiên bản khi nói về mặc định: hành vi upstream đã đổi ở 1.29.7.

## Mục lục

- [1. Câu hỏi nền tảng](#1-câu-hỏi-nền-tảng)
- [2. Đoán kết quả](#2-đoán-kết-quả)
- [3. Tình huống](#3-tình-huống)
- [4. Đọc access log](#4-đọc-access-log)
- [5. Checklist review cấu hình](#5-checklist-review-cấu-hình)
- [Tham khảo](#tham-khảo)

## 1. Câu hỏi nền tảng

> [!question]- Nginx dùng làm gì?
> Web server file tĩnh, reverse proxy, load balancer, TLS termination, HTTP cache, rate limit, proxy TCP/UDP (`stream`), mail proxy. Ở hệ microservice có thể làm cổng vào đơn giản; nhu cầu API gateway đầy đủ (auth phức tạp, quota theo khách hàng) thì cần sản phẩm chuyên.

> [!question]- Master và worker làm gì?
> Master đọc cấu hình, mở port, quản lý worker, chạy với quyền cao. Worker (user thường) xử lý request bằng event loop.

> [!question]- Nginx và Apache khác gì?
> Nginx event-driven, ít bộ nhớ mỗi kết nối, cấu hình tập trung. Apache có nhiều MPM (gồm `event`), hỗ trợ `.htaccess` và module động phong phú. Khác biệt hiệu năng phụ thuộc cấu hình và tải, đừng khẳng định tuyệt đối.

> [!question]- Nginx có chạy được code Node.js/PHP không?
> Không tự chạy. Nó chuyển tiếp qua `proxy_pass`, `fastcgi_pass` (PHP-FPM), `uwsgi_pass`, `grpc_pass`. (njs cho phép viết logic nhỏ bằng JavaScript, khác với chạy app Node.)

## 2. Đoán kết quả

Cho cấu hình:

```text
location = /          { return 200 "A"; }
location /            { return 200 "B"; }
location /api/        { return 200 "C"; }
location ^~ /static/  { return 200 "D"; }
location ~ \.json$    { return 200 "E"; }
```

| Request | Đáp án | Lý do |
|---|---|---|
| `/` | A | exact |
| `/about` | B | chỉ prefix `/` |
| `/api/users` | C | prefix dài nhất, không regex nào khớp |
| `/api/users.json` | E | regex thắng prefix thường |
| `/static/data.json` | D | `^~` chặn regex |
| `/API/x` | B | prefix phân biệt hoa thường (trên Linux) |

## 3. Tình huống

### 3.1. Sau deploy, người dùng gặp 502

1. `tail error.log` để phân loại (refused, closed early, too big header).
2. Gọi thẳng backend bằng `curl` từ máy chạy nginx.
3. Backend có đang lắng nghe đúng địa chỉ (không phải chỉ `127.0.0.1` khi nginx ở container khác)?
4. Tên upstream đổi IP (container mới) mà không có `resolve`: reload.

### 3.2. Deploy không rớt request

```mermaid
sequenceDiagram
    participant O as Script deploy
    participant N as Nginx
    participant G as App mới (green)
    O->>G: khởi động ở port 3001
    O->>G: health check tới khi đạt
    O->>N: đổi upstream sang 3001, nginx -t
    O->>N: reload
    Note over N: worker cũ xử lý nốt request tới app cũ
    O->>O: chờ rồi tắt app cũ
```

### 3.3. F5 trang SPA bị 404

Thiếu fallback: `try_files $uri $uri/ /index.html;`. Nhưng đừng để fallback nuốt `/api/` và asset thiếu: tách `location` riêng.

### 3.4. Upload báo 413

`client_max_body_size` (mặc định `1m`). Kiểm cả CDN, LB và giới hạn của app.

### 3.5. WebSocket đứt đúng 60 giây

`proxy_read_timeout` mặc định 60s và không có dữ liệu qua lại. Thêm ping ở app, tăng timeout cho location đó.

### 3.6. CPU cao ở nginx

Kiểm: số bắt tay TLS mới (bật session cache, keep-alive), mức gzip quá cao, regex nhiều, log quá chi tiết, bị quét hoặc tấn công (xem access log theo IP).

## 4. Đọc access log

```bash
awk '{print $9}' access.log | sort | uniq -c | sort -rn          # phân bố status (định dạng combined)
grep -o 'urt=[0-9.]*' access.log | cut -d= -f2 | sort -rn | head # upstream chậm nhất (log_format có urt=)
```

`$request_time` tính từ lúc đọc byte đầu của client đến khi gửi xong; `$upstream_response_time` chỉ phần backend. `request_time` lớn mà `urt` nhỏ: client hoặc mạng chậm.

Trạng thái cơ bản:

```text
location = /nginx_status {
    stub_status;
    allow 127.0.0.1;
    deny all;
}
```

Đưa vào Prometheus bằng `nginx-prometheus-exporter`, xem [monitoring](../monitoring/02-prometheus.md).

## 5. Checklist review cấu hình

| Kiểm | ❌ | ✅ |
|---|---|---|
| Phiên bản | Cũ, có CVE | Stable/mainline mới |
| Default server | Phục vụ app cho Host lạ | `return 444`, `ssl_reject_handshake` |
| `alias` | Thiếu `/` cuối ở location | Cặp `/` khớp nhau |
| Proxy header | Thiếu `Host`, `X-Forwarded-*` | Đủ, qua snippet |
| Timeout | Mặc định hoặc vô hạn | Theo từng route |
| Upload | Không giới hạn (`0`) | Giới hạn hợp lý |
| TLS | Cho TLS 1.0/1.1 | 1.2 và 1.3 |
| Thông tin | `server_tokens on` | `off` |
| Status, admin | Mở công khai | `allow`/`deny` |

## Tham khảo

- [Tài liệu nginx](https://nginx.org/en/docs/)
- [Converting rewrite rules](https://nginx.org/en/docs/http/converting_rewrite_rules.html)
- [ngx_http_stub_status_module](https://nginx.org/en/docs/http/ngx_http_stub_status_module.html)
- [Security advisories](https://nginx.org/en/security_advisories.html)

---

← Bài trước: [Nginx: TLS, HTTP/2, HTTP/3, cache và rate limit](03-tls-cache-rate-limit.md) | Bài sau: [Truyền file an toàn: FTPS và SFTP](../ftps/01-ftps.md) →
