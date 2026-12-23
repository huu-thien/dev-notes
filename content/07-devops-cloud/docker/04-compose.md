---
title: "Docker Compose"
status: done
---

# Docker Compose

> [!summary] Tóm tắt 30 giây
> - Compose khai cả ứng dụng (services, networks, volumes) trong `compose.yaml` rồi `docker compose up`.
> - Định dạng hiện hành là **Compose Specification**: **không viết `version:`** nữa.
> - Lệnh là `docker compose` (plugin, viết bằng Go), không phải `docker-compose` (v1 đã ngừng từ 2023). Dòng mới nhất là **v5.x**.
> - `depends_on` chỉ chờ "sẵn sàng thật" khi dùng `condition: service_healthy`.

## Mục lục

- [1. Dockerfile và Compose khác nhau](#1-dockerfile-và-compose-khác-nhau)
- [2. Ví dụ hoàn chỉnh](#2-ví-dụ-hoàn-chỉnh)
- [3. Cấu trúc file](#3-cấu-trúc-file)
- [4. Thứ tự khởi động](#4-thứ-tự-khởi-động)
- [5. Biến môi trường và interpolation](#5-biến-môi-trường-và-interpolation)
- [6. Phát triển với watch](#6-phát-triển-với-watch)
- [7. Tách cấu hình](#7-tách-cấu-hình)
- [8. Tính năng mới](#8-tính-năng-mới)
- [9. Lệnh hay dùng](#9-lệnh-hay-dùng)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Dockerfile và Compose khác nhau

| | Dockerfile | compose.yaml |
|---|---|---|
| Mô tả | Cách **build một image** | Cách **chạy nhiều container** cùng nhau |
| Đơn vị | Instruction, layer | Service, network, volume |
| Lệnh | `docker build` | `docker compose up` |

Hai thứ nối với nhau qua khoá `build`: `docker compose up --build` đọc Dockerfile trong `context` để build image cho service, rồi chạy. Service gọi nhau bằng **tên service**.

## 2. Ví dụ hoàn chỉnh

API Node, Postgres, Redis, job migrate.

```yaml
name: shop

services:
  api:
    build:
      context: .
      target: runtime
    ports:
      - "127.0.0.1:3000:3000"
    environment:
      NODE_ENV: production
      DATABASE_HOST: db
      REDIS_URL: redis://cache:6379
      DATABASE_PASSWORD_FILE: /run/secrets/db_password
    secrets: [db_password]
    depends_on:
      db: { condition: service_healthy }
      cache: { condition: service_started }
      migrate: { condition: service_completed_successfully }
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/health/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
      interval: 10s
      timeout: 3s
      retries: 3
      start_period: 20s
    restart: unless-stopped
    init: true
    stop_grace_period: 30s
    deploy:
      resources:
        limits: { cpus: "1", memory: 512M }
    networks: [front, back]

  migrate:
    build: { context: ., target: build }
    command: ["npm", "run", "migration:run"]
    environment:
      DATABASE_HOST: db
      DATABASE_PASSWORD_FILE: /run/secrets/db_password
    secrets: [db_password]
    depends_on:
      db: { condition: service_healthy }
    networks: [back]

  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_USER: shop
      POSTGRES_DB: shop
      POSTGRES_PASSWORD_FILE: /run/secrets/db_password
    secrets: [db_password]
    volumes:
      - pg-data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U shop -d shop"]
      interval: 5s
      retries: 10
    networks: [back]

  cache:
    image: redis:8-alpine
    networks: [back]

networks:
  front:
  back:
    internal: true

volumes:
  pg-data:

secrets:
  db_password:
    file: ./secrets/db_password.txt
```

```mermaid
flowchart LR
    U["Client"] -- "127.0.0.1:3000" --> A["api"]
    A --> D[("db")]
    A --> C[("cache")]
    M["migrate"] --> D
    D --- V["volume pg-data"]
```

`internal: true` làm network `back` không có đường ra ngoài. `*_FILE` là quy ước của image postgres; code của bạn phải tự đọc file cho biến `DATABASE_PASSWORD_FILE`. File `./secrets/` phải nằm trong `.gitignore` và `.dockerignore`.

## 3. Cấu trúc file

| Khoá cấp cao | Nội dung |
|---|---|
| `name` | Tên project (tiền tố cho container, network, volume) |
| `services` | Các container |
| `networks`, `volumes` | Khai báo mạng và volume |
| `configs`, `secrets` | File cấu hình và secret gắn vào service |
| `include` | Nhúng file Compose khác |
| `models` | Khai báo AI model cho service dùng |
| `jobs` | Tác vụ chạy một lần hoặc theo lịch (mới) |

| Khoá trong service | Ý nghĩa |
|---|---|
| `image` / `build` | Kéo image hoặc build |
| `command`, `entrypoint` | Ghi đè CMD, ENTRYPOINT |
| `ports` / `expose` | Publish ra host / chỉ ghi chú |
| `volumes`, `tmpfs` | Mount |
| `environment`, `env_file` | Biến môi trường trong container |
| `depends_on` | Thứ tự khởi động |
| `healthcheck`, `restart` | Sức khoẻ và chạy lại |
| `profiles` | Chỉ bật khi chọn profile |
| `deploy.replicas`, `deploy.resources` | Số bản và giới hạn tài nguyên |
| `post_start`, `pre_stop` | Hook vòng đời |
| `user`, `read_only`, `cap_drop`, `security_opt` | Hardening |

Tên file ưu tiên là `compose.yaml`; `docker-compose.yml` vẫn được nhận.

## 4. Thứ tự khởi động

```yaml
# ❌ chỉ chờ container db START, Postgres chưa nhận kết nối
services:
  api:
    image: my-api
    depends_on: [db]
  db:
    image: postgres:18-alpine
```

| `condition` | Chờ đến khi |
|---|---|
| `service_started` | Container đã start (mặc định) |
| `service_healthy` | Health check báo healthy |
| `service_completed_successfully` | Container thoát với exit 0 (job migrate, seed) |

```mermaid
sequenceDiagram
    participant C as Compose
    participant D as db
    participant M as migrate
    participant A as api
    C->>D: start
    D-->>C: healthy
    C->>M: start
    M-->>C: exit 0
    C->>A: start
```

Dù vậy app vẫn phải **tự retry kết nối**: database có thể khởi động lại bất kỳ lúc nào.

## 5. Biến môi trường và interpolation

Hai việc khác nhau, hay bị nhầm:

| | Dùng cho | Nguồn |
|---|---|---|
| **Interpolation** `${VAR}` trong file YAML | Compose đọc trước khi tạo container | Shell, rồi file `.env` cạnh project, hoặc `--env-file` |
| `environment` / `env_file` | Biến **bên trong** container | Khai trong service |

File `.env` **không tự động** đi vào container.

```yaml
services:
  api:
    image: ghcr.io/example/api:${TAG:-latest}            # mặc định nếu trống
    environment:
      DATABASE_URL: ${DATABASE_URL:?DATABASE_URL required} # bắt buộc
      LITERAL: $$HOME                                      # ký tự $ thật
```

`docker compose config` in ra file sau khi đã interpolation và gộp: cách kiểm tra cú pháp nhanh nhất.

## 6. Phát triển với watch

Bind mount cả source dễ làm `node_modules` của host đè lên của container và chậm trên Windows/macOS. **Compose Watch** đồng bộ file theo quy tắc:

```yaml
services:
  api:
    build: { context: ., target: build }
    command: ["npm", "run", "start:dev"]
    develop:
      watch:
        - action: sync
          path: ./src
          target: /app/src
        - action: sync+restart
          path: ./config
          target: /app/config
        - action: rebuild
          path: package.json
```

```bash
docker compose up --watch
```

| `action` | Làm gì |
|---|---|
| `sync` | Copy file vào container (hợp với hot reload) |
| `sync+restart` | Copy rồi restart container |
| `sync+exec` | Copy rồi chạy một lệnh trong container |
| `restart` | Restart service |
| `rebuild` | Build lại image |

## 7. Tách cấu hình

```yaml
# compose.yaml: phần chung
services:
  api:
    image: ghcr.io/example/api:1.0.0

  adminer:
    image: adminer:5
    profiles: [debug]
    ports: ["127.0.0.1:8081:8080"]
```

```bash
docker compose --profile debug up -d                     # bật thêm adminer
docker compose -f compose.yaml -f compose.prod.yaml up -d # file sau ghi đè file trước
```

- `compose.override.yaml` được tự nạp cùng `compose.yaml`, hợp cho cấu hình dev.
- Khi gộp, giá trị đơn bị ghi đè; danh sách như `ports` được **nối thêm**. Dùng tag `!reset` hoặc `!override` khi muốn thay hẳn.
- `include:` kéo vào file Compose của module khác; `extends:` kế thừa một service.

**Compose trong production**: ổn cho một máy. Thiếu tự phục hồi đa máy, rolling update không downtime và autoscaling; cần những thứ đó thì dùng [Kubernetes](../kubernetes/01-k8s.md) hoặc dịch vụ managed.

## 8. Tính năng mới

**Models** (chạy LLM cục bộ qua Docker Model Runner hoặc provider):

```yaml
services:
  app:
    image: my-app
    models: [llm]
models:
  llm:
    model: ai/smollm2
```

**Jobs** (Compose 5.6 chạy thủ công, 5.8 thêm lịch): khai ở khoá `jobs:` cấp cao, chạy bằng `docker compose run <job>`. Chạy **theo lịch** cần Docker Engine 29.10+ và bật extension jobs của engine (mặc định tắt, còn thử nghiệm). Xem tài liệu trước khi dùng cho production.

## 9. Lệnh hay dùng

```bash
docker compose config                 # kiểm cú pháp, xem cấu hình cuối
docker compose up -d --build --wait   # chạy nền, chờ healthy
docker compose ps
docker compose logs -f api
docker compose exec api sh
docker compose run --rm api npm test  # container mới, dùng một lần
docker compose pull && docker compose up -d
docker compose down                   # xoá container, network
docker compose down -v                # xoá CẢ volume: mất dữ liệu
docker compose --dry-run up           # xem sẽ làm gì
```

`up -d` chỉ tạo lại service có cấu hình hoặc image thay đổi.

## 10. Lỗi thường gặp

❌ Giữ `version: "3.8"`: bị bỏ qua và in cảnh báo.
✅ Xoá dòng `version`.

❌ Đặt `container_name` rồi scale: trùng tên, không scale được.
✅ Để Compose đặt tên.

❌ Publish port database `"5432:5432"`.
✅ Không publish, hoặc bind `127.0.0.1`.

❌ Mật khẩu viết thẳng trong `compose.yaml` rồi commit.
✅ `secrets`, hoặc biến từ môi trường của CI.

❌ `healthcheck` dùng `curl` trong image không có `curl`: luôn unhealthy.
✅ Dùng công cụ có sẵn (`node -e`, `pg_isready`, `redis-cli ping`, `wget` trên Alpine).

❌ Chạy `down -v` theo thói quen.
✅ `down` thường; chỉ thêm `-v` khi chủ đích reset dữ liệu.

## 11. Câu hỏi phỏng vấn

> [!question]- `depends_on` có đảm bảo database sẵn sàng không?
> Chỉ khi có `condition: service_healthy` và database khai health check. Dạng danh sách chỉ đảm bảo thứ tự start.

> [!question]- File `.env` có vào container không?
> Không tự động. Nó dùng để thay `${VAR}` trong file Compose. Muốn vào container phải khai `env_file` hoặc `environment`.

> [!question]- `docker compose run` khác `exec`?
> `run` tạo container mới từ cấu hình service. `exec` chạy lệnh trong container đang chạy.

> [!question]- Dùng Compose cho production được không?
> Được cho hệ một máy chịu được downtime ngắn khi deploy. Không cho HA nhiều máy.

## Tham khảo

- [Compose file reference](https://docs.docker.com/reference/compose-file/)
- [Startup order](https://docs.docker.com/compose/how-tos/startup-order/)
- [Environment variables in Compose](https://docs.docker.com/compose/how-tos/environment-variables/)
- [Compose Watch](https://docs.docker.com/compose/how-tos/file-watch/)
- [Merge và include](https://docs.docker.com/compose/how-tos/multiple-compose-files/)
- [Compose releases](https://github.com/docker/compose/releases)

Bài trước: [Dockerfile và BuildKit](./03-dockerfile-and-buildkit.md) · Bài tiếp theo: [Bảo mật và registry](./05-security-and-registry.md)
