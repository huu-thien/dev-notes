---
title: "Nginx làm reverse proxy và load balancer"
status: done
---

# Nginx làm reverse proxy và load balancer

> [!summary] Tóm tắt 30 giây
> - `proxy_pass` chuyển request tới backend; phải đặt đúng `Host` và `X-Forwarded-*`.
> - Có hay không URI (dấu `/`) sau địa chỉ trong `proxy_pass` làm đường dẫn khác nhau.
> - Từ **1.29.7** mặc định đã là HTTP/1.1 và keepalive tới upstream; bản cũ phải tự cấu hình.
> - `upstream` hỗ trợ round robin, `least_conn`, `ip_hash`, `hash`, `random`, `least_time` (mã nguồn mở từ 1.31.0).
> - Sticky session và `server ... resolve` nay có trong bản mã nguồn mở.

## Mục lục

- [1. Reverse proxy](#1-reverse-proxy)
- [2. Load balancing](#2-load-balancing)
- [3. WebSocket và SSE](#3-websocket-và-sse)
- [4. Upload, buffer, gRPC](#4-upload-buffer-grpc)
- [5. Đọc lỗi upstream](#5-đọc-lỗi-upstream)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Reverse proxy

```mermaid
sequenceDiagram
    participant C as Client
    participant N as Nginx
    participant A as App
    C->>N: HTTPS GET /api/users
    N->>A: HTTP GET /users (Host, X-Forwarded-For, X-Forwarded-Proto)
    A-->>N: 200 (nhanh)
    N->>N: Đệm response
    N-->>C: 200 (theo tốc độ của client)
```

Lợi ích: TLS một chỗ, cân bằng tải, cache, giới hạn tốc độ, che backend, gánh client chậm.

```text
upstream api {
    server 127.0.0.1:3000;
}

server {
    listen 80;
    server_name api.example.com;

    location / {
        proxy_pass http://api;

        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Request-ID      $request_id;

        proxy_connect_timeout 5s;
        proxy_send_timeout    30s;
        proxy_read_timeout    30s;
    }
}
```

Mặc định `Host` gửi đi là `$proxy_host` (tên trong `proxy_pass`), không phải tên client gọi. App phải cấu hình tin proxy (ví dụ Express `app.set('trust proxy', 1)`), nếu không sẽ thấy IP của nginx và tưởng kết nối là HTTP.

### 1.1. Dấu gạch chéo trong proxy_pass

| Cấu hình | Request `/api/users` thành |
|---|---|
| `location /api/ { proxy_pass http://app; }` | `/api/users` (giữ nguyên) |
| `location /api/ { proxy_pass http://app/; }` | `/users` (thay `/api/` bằng `/`) |
| `location /api/ { proxy_pass http://app/v2/; }` | `/v2/users` |

Quy tắc: `proxy_pass` **có phần URI** thì phần khớp của location bị thay bằng URI đó; không có thì chuyển nguyên URI. Trong location regex không được ghi URI.

### 1.2. Mặc định đã đổi ở 1.29.7

| | Trước 1.29.7 | Từ 1.29.7 (gồm stable 1.30) |
|---|---|---|
| `proxy_http_version` | `1.0` | `1.1` |
| Header `Connection` gửi đi | `close` | Không gửi |
| `keepalive` trong `upstream` | Tắt | `keepalive 32 local;` mỗi worker |

Với bản cũ (rất phổ biến trong gói distro), muốn tái sử dụng kết nối phải ghi:

```text
upstream api {
    server 127.0.0.1:3000;
    keepalive 32;
}
location / {
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_pass http://api;
}
```

Khi nâng cấp, kiểm tra backend có chịu được kết nối sống lâu không, và đặt idle timeout của backend **dài hơn** `keepalive_timeout` trong `upstream` (mặc định 60s) để tránh `502` ngẫu nhiên.

## 2. Load balancing

```text
upstream app {
    zone app 64k;
    least_conn;

    server app1.internal:3000 weight=3 max_fails=3 fail_timeout=15s;
    server app2.internal:3000;
    server app3.internal:3000 backup;
}
```

| Phương pháp | Cách chia | Lưu ý |
|---|---|---|
| (mặc định) | Round robin có trọng số | |
| `least_conn` | Ít kết nối đang mở nhất | Hợp request dài ngắn lệch nhau |
| `ip_hash` | Theo IP client | IPv4 chỉ dùng 3 octet đầu; nhiều người sau một NAT dồn vào một node |
| `hash $key consistent` | Theo khoá tự chọn | `consistent` giảm xáo trộn khi đổi node |
| `random two least_conn` | Chọn ngẫu nhiên 2, lấy cái ít tải | Tốt khi nhiều LB độc lập |
| `least_time header` | Trễ thấp và ít kết nối | Mã nguồn mở từ 1.31.0 |

`backup` không dùng được với `hash`, `ip_hash`, `random`.

`zone` đặt trạng thái nhóm vào shared memory để các worker cùng thấy số kết nối và lỗi.

### 2.1. Health check thụ động và retry

Nginx mã nguồn mở đánh giá backend từ **traffic thật**: trong `fail_timeout` (mặc định 10s) có `max_fails` (mặc định 1) lần lỗi thì tạm loại trong `fail_timeout`. Nhóm chỉ có một server thì không bao giờ bị loại. Active health check (`health_check`) là tính năng NGINX Plus.

```text
location / {
    proxy_pass http://app;
    proxy_next_upstream error timeout http_502 http_503;
    proxy_next_upstream_tries 2;
    proxy_next_upstream_timeout 10s;
}
```

Mặc định `proxy_next_upstream error timeout`, số lần và thời gian thử **không giới hạn** (0). Request không idempotent (POST, PATCH, LOCK) đã gửi đi thì **không** được thử lại, trừ khi thêm `non_idempotent`. Đừng thêm nếu không có idempotency key: có thể trừ tiền hai lần.

### 2.2. Sticky session và DNS động

```text
upstream app {
    zone app 64k;
    resolver 10.0.0.2 valid=30s;
    server app.internal:3000 resolve;          # theo dõi thay đổi DNS (mã nguồn mở từ 1.27.3)
    sticky cookie srv_id expires=1h httponly;  # mã nguồn mở từ 1.29.6
}
```

Không có `resolve`, tên trong `upstream` chỉ được phân giải lúc nạp cấu hình: backend đổi IP là `502` đến khi reload.

## 3. WebSocket và SSE

WebSocket cần chuyển tiếp header `Upgrade` (là hop-by-hop nên mặc định không được chuyển):

```text
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      '';
}

location /ws/ {
    proxy_pass http://app;
    proxy_set_header Upgrade    $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
    proxy_set_header Host       $host;
    proxy_read_timeout 1h;       # mặc định 60s sẽ cắt kết nối im lặng
}
```

App nên gửi ping định kỳ thay vì dựa hoàn toàn vào timeout dài.

Server-Sent Events và stream response phải tắt đệm:

```text
location /events {
    proxy_pass http://app;
    proxy_buffering off;
    proxy_read_timeout 1h;
}
```

Hoặc app tự trả header `X-Accel-Buffering: no`.

## 4. Upload, buffer, gRPC

```text
location /upload {
    client_max_body_size 100m;     # mặc định 1m, vượt trả 413
    proxy_request_buffering off;   # đẩy thẳng lên backend thay vì ghi đĩa trước
    proxy_pass http://app;
}

location / {                       # header lớn: cookie, JWT dài
    proxy_buffer_size 16k;
    proxy_buffers 8 16k;
    proxy_pass http://app;
}

server {                           # gRPC cần HTTP/2 phía client
    listen 443 ssl;
    http2 on;
    location / { grpc_pass grpc://grpc_backend; }
}
```

Tắt `proxy_request_buffering` thì request đã bắt đầu gửi không thử lại sang backend khác được.

Proxy TCP/UDP thuần (PostgreSQL, MQTT) dùng block `stream`, nằm ngoài `http`:

```text
stream {
    upstream pg { server db1.internal:5432; server db2.internal:5432 backup; }
    server { listen 5432; proxy_pass pg; proxy_timeout 1h; }
}
```

## 5. Đọc lỗi upstream

| Dòng trong `error.log` | Nguyên nhân | Mã |
|---|---|---|
| `connect() failed (111: Connection refused)` | Backend không nghe | 502 |
| `upstream prematurely closed connection` | Backend crash hoặc đóng sớm | 502 |
| `upstream timed out (110) while reading response header` | Xử lý quá `proxy_read_timeout` | 504 |
| `no live upstreams` | Tất cả bị đánh dấu lỗi | 502 |
| `upstream sent too big header` | Tăng `proxy_buffer_size` | 502 |
| `(13: Permission denied) while connecting to upstream` | SELinux chặn kết nối ra | 502 |

Log thêm `$upstream_addr`, `$upstream_status`, `$upstream_response_time` để biết backend nào chậm.

## 6. Lỗi thường gặp

❌ Quên `proxy_set_header Host`: app nhận `Host: api` (tên upstream), sinh link sai.

✅ `proxy_set_header Host $host;`

❌ Khai một `proxy_set_header` trong `location` và mất toàn bộ header đã khai ở `server`.

✅ Gom vào `snippets/proxy.conf` rồi `include` ở từng location.

❌ `proxy_read_timeout 3600s` cho mọi route để hết 504.

✅ Chỉ nới cho route cần; việc dài chuyển sang xử lý nền và trả `202`.

❌ `proxy_pass http://$backend;` với biến lấy từ header người dùng (SSRF).

✅ Dùng `map` với danh sách cho phép.

## 7. Câu hỏi phỏng vấn

> [!question]- `proxy_pass` có và không có `/` cuối khác gì?
> Có URI thì thay phần location khớp, không có thì giữ nguyên đường dẫn gốc.

> [!question]- Vì sao app thấy mọi client cùng một IP?
> App đọc IP socket (của nginx). Gửi `X-Forwarded-For` và cấu hình app tin proxy. Nếu trước nginx còn CDN/LB, dùng `set_real_ip_from` và `real_ip_header`.

> [!question]- Backend chết thì request đang gửi ra sao?
> Theo `proxy_next_upstream`: lỗi kết nối được chuyển sang node khác nếu chưa trả byte nào cho client; request không idempotent đã gửi thì không.

## Tham khảo

- [ngx_http_proxy_module](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)
- [ngx_http_upstream_module](https://nginx.org/en/docs/http/ngx_http_upstream_module.html)
- [WebSocket proxying](https://nginx.org/en/docs/http/websocket.html)
- [ngx_stream_proxy_module](https://nginx.org/en/docs/stream/ngx_stream_proxy_module.html)
- [CHANGES](https://nginx.org/en/CHANGES)

---

← Bài trước: [Nginx: kiến trúc, cấu hình và phục vụ file tĩnh](01-nginx.md) | Bài sau: [Nginx: TLS, HTTP/2, HTTP/3, cache và rate limit](03-tls-cache-rate-limit.md) →
