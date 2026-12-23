---
title: "Nginx: kiến trúc, cấu hình và phục vụ file tĩnh"
status: done
---

# Nginx: kiến trúc, cấu hình và phục vụ file tĩnh

> [!summary] Tóm tắt 30 giây
> - Nginx là **web server, reverse proxy, load balancer, HTTP cache** và proxy TCP/UDP, mail.
> - Một **master** quản lý vài **worker**; mỗi worker xử lý hàng nghìn kết nối bằng event loop.
> - Cấu hình là cây **context**: `main → events / http → server → location`.
> - Chọn `server` theo `listen` rồi `server_name`; chọn `location` theo exact → prefix dài nhất → regex.
> - Bản mới nhất (12/2026): mainline **1.31.11**, stable **1.30.9**.

## Mục lục

- [1. Kiến trúc](#1-kiến-trúc)
- [2. Cấu trúc file cấu hình](#2-cấu-trúc-file-cấu-hình)
- [3. Chọn server block](#3-chọn-server-block)
- [4. location](#4-location)
- [5. File tĩnh và SPA](#5-file-tĩnh-và-spa)
- [6. Biến, return, rewrite, map](#6-biến-return-rewrite-map)
- [7. Basic auth, chặn IP](#7-basic-auth-chặn-ip)
- [8. Chạy bằng Docker](#8-chạy-bằng-docker)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

> [!note]
> Các cấu hình trong chủ đề này được đối chiếu với tài liệu nginx.org, **chưa chạy thử** bằng binary nginx.

## 1. Kiến trúc

```mermaid
flowchart TB
    M["Master (root): đọc config, mở port, quản lý worker"] --> W1["Worker 1: event loop (epoll)"]
    M --> W2["Worker 2"]
    M --> CM["Cache manager, cache loader"]
    W1 --> C1["Hàng nghìn kết nối client và upstream"]
    W1 -.-> SHM["Shared memory: upstream zone, limit, cache keys"]
    W2 -.-> SHM
```

Worker không chặn chờ một kết nối: kernel báo socket nào sẵn sàng thì xử lý. Vì vậy số worker chỉ cần bằng số CPU (`worker_processes auto;`), khác mô hình mỗi kết nối một thread/process.

**Reload không rớt request**: master kiểm cấu hình, mở worker mới, worker cũ xử lý xong kết nối đang có rồi thoát. Cấu hình lỗi thì giữ nguyên bản cũ.

```bash
nginx -t                 # kiểm cú pháp
nginx -T                 # in toàn bộ cấu hình đã gộp include
nginx -s reload          # hoặc: systemctl reload nginx
nginx -s quit            # tắt êm (SIGQUIT); -s stop là tắt ngay
nginx -V                 # phiên bản và module đã build
```

| Nhánh | Đặc điểm | Chọn khi |
|---|---|---|
| **mainline** (số lẻ: 1.31.x) | Nhận tính năng mới và mọi bản sửa | Mặc định nên dùng |
| **stable** (số chẵn: 1.30.x) | Chỉ sửa lỗi nghiêm trọng, bảo mật | Cần ít thay đổi |

Gói của distro thường cũ hơn nhiều; kiểm `nginx -v` trước khi copy cấu hình.

## 2. Cấu trúc file cấu hình

```text
user nginx;
worker_processes auto;
error_log /var/log/nginx/error.log warn;

events {
    worker_connections 4096;
}

http {
    include       mime.types;
    default_type  application/octet-stream;

    log_format main '$remote_addr "$request" $status $body_bytes_sent '
                    'rt=$request_time urt=$upstream_response_time rid=$request_id';
    access_log /var/log/nginx/access.log main;

    sendfile on;
    tcp_nopush on;
    keepalive_timeout 65s;
    server_tokens off;

    include conf.d/*.conf;
}
```

- **Directive đơn** kết thúc bằng `;`, **block** dùng `{}`.
- Con **kế thừa** cha, trừ khi khai lại. Với các directive dạng mảng (`add_header`, `proxy_set_header`), khai một dòng ở con là **mất toàn bộ** dòng ở cha.
- Kết nối tối đa xấp xỉ `worker_processes × worker_connections`, tính cả kết nối tới upstream và bị chặn bởi `ulimit -n` (`worker_rlimit_nofile`).

## 3. Chọn server block

1. Khớp địa chỉ và port theo `listen`.
2. So `Host`/SNI với `server_name`: tên chính xác → wildcard đầu dài nhất (`*.example.com`) → wildcard cuối dài nhất (`www.example.*`) → regex đầu tiên.
3. Không khớp: dùng `default_server` của port đó (nếu không chỉ định là block đầu tiên).

```text
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    return 444;                      # đóng kết nối với Host lạ
}

server {
    listen 80;
    server_name example.com www.example.com;
    return 301 https://example.com$request_uri;
}
```

## 4. location

| Cú pháp | Kiểu | Ghi chú |
|---|---|---|
| `location = /path` | Khớp chính xác | Dừng ngay |
| `location ^~ /path/` | Prefix, chặn regex | |
| `location ~ regex` | Regex phân biệt hoa thường | Xét theo **thứ tự viết** |
| `location ~* regex` | Regex không phân biệt | |
| `location /path/` | Prefix thường | Chọn cái dài nhất |
| `location @name` | Nội bộ | Cho `try_files`, `error_page` |
| `location $biến` | Predicate (từ 1.31.5) | Khớp khi biến khác rỗng và khác `0` |

```mermaid
flowchart TD
    A["URI đã chuẩn hoá"] --> B{"Có location = khớp?"}
    B -- "có" --> Z["Dùng nó"]
    B -- "không" --> C["Nhớ prefix dài nhất"]
    C --> D{"Prefix đó có ^~?"}
    D -- "có" --> P["Dùng prefix"]
    D -- "không" --> E{"Regex nào khớp đầu tiên?"}
    E -- "có" --> R["Dùng regex"]
    E -- "không" --> F["Predicate (1.31.5+), nếu không thì prefix đã nhớ"]
```

Ví dụ:

```text
location = /            { }   # A
location /              { }   # B
location /documents/    { }   # C
location ^~ /images/    { }   # D
location ~* \.(gif|jpg|jpeg)$ { }  # E
```

| Request | Chọn |
|---|---|
| `/` | A |
| `/index.html` | B |
| `/documents/document.html` | C |
| `/images/1.gif` | D (`^~` bỏ qua regex) |
| `/documents/1.jpg` | E (regex thắng prefix thường) |

## 5. File tĩnh và SPA

### 5.1. root và alias

```text
location /static/ { root  /var/www/app; }     # /static/a.css → /var/www/app/static/a.css
location /static/ { alias /var/www/assets/; } # /static/a.css → /var/www/assets/a.css
```

`root` **nối thêm** URI vào đường dẫn; `alias` **thay** phần khớp của location.

> [!warning] Path traversal với alias
> `location /static { alias /var/www/assets/; }` (location thiếu `/` cuối) cho phép request `/static../secret` thoát ra thư mục cha. Luôn để location và alias cùng kết thúc bằng `/`.

### 5.2. Single Page Application

```text
server {
    listen 80;
    server_name app.example.com;
    root /var/www/app/dist;
    index index.html;

    location /assets/ {                 # file có hash trong tên
        try_files $uri =404;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
    }

    location / {
        try_files $uri $uri/ /index.html;
        add_header Cache-Control "no-cache" always;
    }
}
```

`try_files` thử lần lượt từng đường dẫn; tham số cuối là URI chuyển hướng nội bộ hoặc `=404`. `no-cache` nghĩa là được lưu nhưng phải hỏi lại server trước khi dùng.

### 5.3. Nén

```text
gzip on;
gzip_comp_level 5;
gzip_min_length 1024;
gzip_vary on;
gzip_proxied any;
gzip_types text/css application/javascript application/json image/svg+xml;   # text/html luôn được nén
```

Brotli và zstd cần module ngoài. Hoặc nén sẵn lúc build rồi bật `gzip_static on;`.

## 6. Biến, return, rewrite, map

```text
map $http_accept_language $lang {
    default en;
    ~^vi    vi;
}

location = / { return 302 /$lang/; }
location /old/ { rewrite ^/old/(.*)$ /new/$1 permanent; }
```

| | `return` | `rewrite` |
|---|---|---|
| Dùng | Redirect, trả status đơn giản | Cần regex biến đổi URI |
| Hiệu năng | Rẻ, rõ ràng | Đắt hơn, dễ lặp |

`if` trong `location` hành xử khó đoán (chỉ an toàn với `return` và `rewrite ... last`). Ưu tiên `map` và `try_files`.

## 7. Basic auth, chặn IP

```text
location /internal/ {
    satisfy all;
    allow 10.0.0.0/8;
    deny all;
    auth_basic "Internal";
    auth_basic_user_file /etc/nginx/.htpasswd;   # tạo bằng htpasswd, không commit
}
```

`satisfy all` yêu cầu qua cả IP lẫn mật khẩu, `satisfy any` chỉ cần một. Basic auth phải đi trên HTTPS.

## 8. Chạy bằng Docker

```yaml
# compose.yaml
services:
  web:
    image: nginx:1.30
    ports: ["8080:80"]
    volumes:
      - ./nginx.conf:/etc/nginx/nginx.conf:ro
      - ./dist:/var/www/app/dist:ro
```

Image chính thức ghi access log ra stdout, error log ra stderr. Image chạy không cần root: `nginxinc/nginx-unprivileged` (nghe port 8080).

Trong Kubernetes: **`ingress-nginx`** (controller của cộng đồng Kubernetes) đã ngừng phát triển từ 03/2026. Đó là dự án khác với nginx và với NGINX Ingress Controller của F5. Cụm mới nên xem Gateway API, chi tiết ở [Kubernetes](../kubernetes/01-k8s.md).

## 9. Lỗi thường gặp

❌ Sửa cấu hình rồi `restart` luôn: lỗi cú pháp làm chết cả dịch vụ.

✅ `nginx -t && systemctl reload nginx`.

❌ Khai `add_header` trong `location` và tưởng header bảo mật ở `server` vẫn còn.

✅ Khai lại, hoặc gom vào file `include`.

❌ Đặt `root` trong từng `location` rồi quên một chỗ (rơi về thư mục mặc định).

✅ Đặt `root` ở `server`.

❌ `403 Forbidden` thì `chmod 777`.

✅ Xem `error.log`, kiểm quyền `x` của mọi thư mục cha với user `nginx` (`namei -l`), và SELinux.

## 10. Câu hỏi phỏng vấn

> [!question]- Vì sao nginx chịu được nhiều kết nối đồng thời với ít RAM?
> Mỗi worker dùng event loop không chặn, một kết nối chỉ tốn một cấu trúc nhỏ và buffer, không tốn một thread.

> [!question]- Reload hoạt động thế nào?
> Master đọc và kiểm cấu hình mới, mở worker mới, báo worker cũ ngừng nhận và thoát khi xong. Kết nối dài (WebSocket) có thể giữ worker cũ rất lâu; giới hạn bằng `worker_shutdown_timeout`.

> [!question]- `root` khác `alias`?
> `root` ghép cả URI vào sau, `alias` thay phần prefix.

## Tham khảo

- [Beginner's guide](https://nginx.org/en/docs/beginners_guide.html)
- [How nginx processes a request](https://nginx.org/en/docs/http/request_processing.html)
- [ngx_http_core_module](https://nginx.org/en/docs/http/ngx_http_core_module.html)
- [Download và phiên bản](https://nginx.org/en/download.html)
- [CHANGES](https://nginx.org/en/CHANGES)

---

← Bài trước: [Kubernetes](../kubernetes/01-k8s.md) | Bài sau: [Nginx làm reverse proxy và load balancer](02-reverse-proxy-load-balancing.md) →
