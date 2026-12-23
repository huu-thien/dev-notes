---
title: "Nginx: TLS, HTTP/2, HTTP/3, cache và rate limit"
status: done
---

# Nginx: TLS, HTTP/2, HTTP/3, cache và rate limit

> [!summary] Tóm tắt 30 giây
> - TLS terminate tại nginx; mặc định đã chỉ bật TLS 1.2 và 1.3. Dùng `http2 on;`, không dùng `listen ... http2` nữa.
> - HTTP/3 có từ 1.25 nhưng module vẫn ghi là **thử nghiệm**.
> - Certificate tự động bằng certbot hoặc module **ACME** của nginx (`nginx-module-acme`).
> - `proxy_cache` cần đúng cache key, tuyệt đối không cache response riêng tư.
> - `limit_req` là leaky bucket: `rate`, `burst`, `nodelay`; nên trả `429`.

## Mục lục

- [1. TLS](#1-tls)
- [2. HTTP/2 và HTTP/3](#2-http2-và-http3)
- [3. Cache](#3-cache)
- [4. Rate limit và giới hạn kết nối](#4-rate-limit-và-giới-hạn-kết-nối)
- [5. Lỗi thường gặp](#5-lỗi-thường-gặp)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. TLS

```text
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name example.com;

    ssl_certificate     /etc/nginx/certs/example.com/fullchain.pem;  # leaf + intermediate
    ssl_certificate_key /etc/nginx/certs/example.com/privkey.pem;

    ssl_protocols TLSv1.2 TLSv1.3;         # đúng bằng mặc định hiện tại
    ssl_session_cache shared:SSL:10m;      # mặc định là none
    ssl_session_timeout 1d;

    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Content-Type-Options "nosniff" always;

    root /var/www/app;
}

server {
    listen 443 ssl default_server;
    ssl_reject_handshake on;               # từ chối SNI lạ, không lộ certificate
}
```

Chọn bộ cipher và curve theo [Mozilla SSL Configuration Generator](https://ssl-config.mozilla.org/) đúng với phiên bản nginx và OpenSSL của bạn.

### 1.1. Certificate tự động

| Cách | Đặc điểm |
|---|---|
| **certbot** hoặc acme.sh | Client ngoài, gia hạn bằng timer, hook `nginx -s reload` |
| **ngx_http_acme_module** | Nginx tự xin và gia hạn; gói `nginx-module-acme` (dynamic module) |
| Load balancer/CDN của cloud | TLS kết thúc trước nginx |

```text
load_module modules/ngx_http_acme_module.so;

http {
    resolver 1.1.1.1;
    acme_issuer le {
        uri        https://acme-v02.api.letsencrypt.org/directory;
        contact    ops@example.test;
        state_path /var/cache/nginx/acme-le;
        accept_terms_of_service;
    }
    acme_shared_zone zone=ngx_acme_shared:1M;

    server {
        listen 443 ssl;
        server_name app.example.test;
        acme_certificate le;
        ssl_certificate       $acme_certificate;
        ssl_certificate_key   $acme_certificate_key;
        ssl_certificate_cache max=2;
    }

    server { listen 80; location / { return 301 https://$host$request_uri; } }  # cần cho HTTP-01
}
```

Challenge mặc định `http-01` cần port 80 truy cập được từ Internet. Không cấp được wildcard theo cách này. `state_path` phải bền vững, nếu không mỗi lần khởi động lại xin mới và chạm rate limit của CA.

Lý do phải tự động: hạn certificate đang ngắn dần, xem [TLS](../networking/02-dns-http-tls.md).

## 2. HTTP/2 và HTTP/3

`http2 on;` thay cho tham số `listen ... http2` (đã deprecated). HTTP/2 Server Push đã bị gỡ khỏi nginx.

```text
server {
    listen 443 quic reuseport;   # UDP
    listen 443 ssl;              # TCP, vẫn cần
    http2 on;
    server_name example.com;
    ssl_certificate     fullchain.pem;
    ssl_certificate_key privkey.pem;

    add_header Alt-Svc 'h3=":443"; ma=86400' always;
}
```

Cần: build có `ngx_http_v3_module` (không build mặc định khi tự biên dịch), mở **UDP 443** trên firewall/LB, `reuseport` chỉ khai một lần cho mỗi địa chỉ:port. Đo lợi ích thật trước khi bật trên production.

## 3. Cache

```mermaid
flowchart LR
    R["Request"] --> K{"Key có trong cache?"}
    K -- "HIT" --> S["Trả ngay"]
    K -- "MISS" --> L{"Đang có người nạp key này?"}
    L -- "có" --> W["Chờ (proxy_cache_lock)"]
    L -- "không" --> U["Gọi upstream, lưu lại"]
    K -- "STALE và upstream lỗi" --> ST["Trả bản cũ (use_stale)"]
```

```text
proxy_cache_path /var/cache/nginx/api levels=1:2 keys_zone=api:10m
                 max_size=1g inactive=10m use_temp_path=off;

location /api/public/ {
    proxy_pass http://app;
    proxy_cache api;
    proxy_cache_key "$scheme$host$request_uri";
    proxy_cache_valid 200 301 1m;
    proxy_cache_valid 404 10s;
    proxy_cache_lock on;                      # chống thundering herd
    proxy_cache_use_stale error timeout updating http_500 http_502 http_503 http_504;
    proxy_cache_background_update on;
    proxy_cache_bypass $http_authorization $cookie_session;
    proxy_no_cache     $http_authorization $cookie_session;
    add_header X-Cache-Status $upstream_cache_status always;
}
```

| `$upstream_cache_status` | Nghĩa |
|---|---|
| `HIT` / `MISS` | Lấy từ cache / phải gọi upstream |
| `BYPASS` | Bỏ qua cache theo `proxy_cache_bypass` |
| `EXPIRED` | Hết hạn, đã gọi lại |
| `STALE` / `UPDATING` | Trả bản cũ |
| `REVALIDATED` | Upstream trả 304 |

- `keys_zone` chứa **khoá** trong RAM; `max_size` giới hạn đĩa; `inactive` xoá mục không ai đọc.
- Header `Cache-Control`, `Expires`, `X-Accel-Expires` của upstream **ưu tiên hơn** `proxy_cache_valid`. Response có `Set-Cookie` mặc định không được cache.
- Key mặc định `$scheme$proxy_host$request_uri`. Nội dung khác nhau theo ngôn ngữ, tenant, thiết bị thì phải đưa vào key.
- Xoá chủ động (`proxy_cache_purge`) là tính năng NGINX Plus; bản mở dùng TTL ngắn hoặc đổi URL theo phiên bản.

> [!warning]
> `proxy_ignore_headers Set-Cookie Cache-Control` để "cache cho được" rất dễ làm user này thấy dữ liệu của user khác.

## 4. Rate limit và giới hạn kết nối

### 4.1. limit_req

```text
http {
    limit_req_zone $binary_remote_addr zone=perip:10m rate=10r/s;
    limit_req_zone $binary_remote_addr zone=login:10m rate=5r/m;
    limit_req_status 429;

    server {
        location /api/  { limit_req zone=perip burst=20 nodelay; proxy_pass http://app; }
        location /login { limit_req zone=login burst=3 nodelay;  proxy_pass http://app; }
    }
}
```

Hiểu `rate=10r/s` là **một request mỗi 100 ms**, không phải "10 request bất kỳ trong một giây".

| Cấu hình | 25 request đến cùng lúc, `rate=10r/s` |
|---|---|
| không `burst` | 1 được xử lý, 24 bị từ chối |
| `burst=20` | 1 ngay, 20 xếp hàng ra mỗi 100 ms, 4 bị từ chối |
| `burst=20 nodelay` | 21 xử lý ngay, 4 bị từ chối, chỗ trống hồi dần 100 ms một |
| `burst=20 delay=8` | khoảng 9 ngay, phần tiếp theo bị làm chậm, 4 bị từ chối |

Zone 10 MB giữ khoảng 80 nghìn trạng thái trên máy 64 bit. Thử trước khi bật thật bằng `limit_req_dry_run on;`. Mã mặc định khi từ chối là `503`, nên đổi thành `429`.

### 4.2. Kết nối, băng thông, client chậm

```text
limit_conn_zone $binary_remote_addr zone=conn:10m;
location /download/ {
    limit_conn conn 3;
    limit_rate_after 10m;
    limit_rate 2m;
}
client_header_timeout 10s;
client_body_timeout   10s;
send_timeout          30s;
```

### 4.3. Sau CDN hoặc load balancer

Lúc này `$remote_addr` là IP của proxy, mọi người dùng chung một hạn mức. Khôi phục IP thật, chỉ tin đúng dải của proxy:

```text
set_real_ip_from 10.0.0.0/8;
real_ip_header X-Forwarded-For;
real_ip_recursive on;
```

Rate limit ở nginx là theo **từng instance**. Nhiều instance cần giới hạn chung thì làm ở gateway hoặc Redis. Nó giảm lạm dụng, không chống được DDoS lớn: cần CDN/WAF phía trước.

## 5. Lỗi thường gặp

❌ Chỉ cấu hình `ssl_certificate` bằng certificate lá, thiếu intermediate.

✅ Dùng `fullchain.pem`.

❌ Cache cả `/api/` kể cả response theo người dùng.

✅ Chỉ cache đường dẫn công khai; bypass khi có `Authorization` hoặc cookie phiên.

❌ Đặt `add_header` HSTS ở `server` nhưng `location` có `add_header` riêng.

✅ Gom header vào snippet và include ở mọi nơi có `add_header`.

❌ `limit_req` không `burst` cho trang web: một lần tải trang có nhiều request, người dùng thật bị chặn.

✅ Đặt `burst` theo hành vi thật, đo bằng dry run.

❌ Cài certificate tự động nhưng không reload hoặc không giám sát hạn.

✅ Deploy hook reload, cảnh báo ngày hết hạn từ bên ngoài.

## 6. Câu hỏi phỏng vấn

> [!question]- TLS termination là gì, traffic phía sau có cần mã hoá không?
> Nginx giải mã rồi gọi backend. Trong một máy hoặc mạng tin cậy có thể dùng HTTP; yêu cầu tuân thủ hoặc zero trust thì `proxy_pass https://` kèm `proxy_ssl_verify on` và `proxy_ssl_trusted_certificate` (mặc định **không** kiểm certificate upstream).

> [!question]- `burst` và `nodelay` làm gì?
> `burst` là số request vượt được chấp nhận; mặc định chúng bị làm chậm cho đúng rate, `nodelay` cho chạy ngay nhưng vẫn chiếm chỗ.

> [!question]- Chống cache stampede?
> `proxy_cache_lock`, `use_stale updating`, `background_update`.

## Tham khảo

- [ngx_http_ssl_module](https://nginx.org/en/docs/http/ngx_http_ssl_module.html)
- [ngx_http_acme_module](https://nginx.org/en/docs/http/ngx_http_acme_module.html)
- [ngx_http_v3_module](https://nginx.org/en/docs/http/ngx_http_v3_module.html)
- [ngx_http_limit_req_module](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html)
- [ngx_http_proxy_module](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)

---

← Bài trước: [Nginx làm reverse proxy và load balancer](02-reverse-proxy-load-balancing.md) | Bài sau: [Phỏng vấn Nginx: câu hỏi và tình huống](04-nginx-interview.md) →
