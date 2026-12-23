---
title: "Dockerfile, layer, cache và BuildKit"
status: done
---

# Dockerfile, layer, cache và BuildKit

> [!summary] Tóm tắt 30 giây
> - `RUN`, `COPY`, `ADD` tạo **layer**; các lệnh như `ENV`, `CMD`, `USER` chỉ đổi metadata.
> - Cache bị mất từ layer đầu tiên thay đổi trở xuống. Đặt thứ **ít đổi lên trước**.
> - **Multi-stage** tách môi trường build khỏi image chạy.
> - **BuildKit** cho secret mount, cache mount, build song song, multi-platform, SBOM/provenance.
> - `ENTRYPOINT`/`CMD` dùng **exec form** (JSON array) để app nhận được signal.

## Mục lục

- [1. Dockerfile đầy đủ đầu tiên](#1-dockerfile-đầy-đủ-đầu-tiên)
- [2. Các instruction](#2-các-instruction)
- [3. CMD và ENTRYPOINT](#3-cmd-và-entrypoint)
- [4. Layer và cache](#4-layer-và-cache)
- [5. Build context và .dockerignore](#5-build-context-và-dockerignore)
- [6. Multi-stage](#6-multi-stage)
- [7. Tính năng BuildKit](#7-tính-năng-buildkit)
- [8. Multi-platform và buildx](#8-multi-platform-và-buildx)
- [9. Kiểm tra Dockerfile](#9-kiểm-tra-dockerfile)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Dockerfile đầy đủ đầu tiên

```dockerfile
# syntax=docker/dockerfile:1
ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-trixie-slim
WORKDIR /app
ENV NODE_ENV=production

# phần ít đổi: khai báo phụ thuộc
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# phần đổi thường xuyên: mã nguồn
COPY --chown=node:node . .

USER node
EXPOSE 3000
CMD ["node", "server.js"]
```

```bash
docker build -t my-api:1.0.0 .
docker run --rm -p 3000:3000 my-api:1.0.0
```

Dòng `# syntax=docker/dockerfile:1` phải ở **đầu file**; nó chọn frontend mới nhất của dòng 1.x mà không cần nâng Docker (BuildKit sẽ tải frontend này từ registry).

Node 26 đã là LTS mới nhất (từ 10/2026), Node 24 vẫn được hỗ trợ. Đổi `NODE_VERSION` khi project đã kiểm thử với bản mới.

## 2. Các instruction

| Instruction | Tác dụng | Ghi chú |
|---|---|---|
| `FROM` | Image gốc, mở một stage | `FROM scratch` là image rỗng |
| `WORKDIR` | Thư mục làm việc, tự tạo nếu chưa có | Dùng đường dẫn tuyệt đối, đừng `RUN cd` |
| `COPY` | Copy từ build context hoặc stage khác | `--chown`, `--chmod`, `--from`, `--link`, `--exclude` |
| `ADD` | Như `COPY`, thêm tải URL/git và tự giải nén tar local | Dùng `--checksum` khi tải từ URL |
| `RUN` | Chạy lệnh lúc **build** | `--mount`, `--network` |
| `ENV` | Biến môi trường lúc build **và** lúc chạy | Nằm lại trong image |
| `ARG` | Biến chỉ lúc build (`--build-arg`) | Vẫn lộ trong `docker history` |
| `CMD` | Lệnh hoặc tham số mặc định khi chạy | Chỉ dòng cuối có hiệu lực |
| `ENTRYPOINT` | Chương trình cố định của container | |
| `EXPOSE` | Ghi chú port | Không publish |
| `USER` | User cho các lệnh sau và lúc chạy | |
| `VOLUME` | Đánh dấu thư mục là volume | Nên tránh: tạo volume ẩn danh ngoài ý muốn |
| `HEALTHCHECK` | Lệnh kiểm tra sức khoẻ | `--start-period`, `--start-interval` |
| `LABEL` | Metadata, ví dụ `org.opencontainers.image.source` | Thay cho `MAINTAINER` đã deprecated |
| `STOPSIGNAL` | Signal khi stop | nginx dùng `SIGQUIT` |
| `ONBUILD`, `SHELL` | Hiếm dùng | |

### RUN, heredoc, ARG

```dockerfile
# gộp cập nhật và cài đặt trong MỘT layer, xoá danh sách gói ngay trong layer đó
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# heredoc: dễ đọc hơn chuỗi && \
RUN <<EOF
set -eu
mkdir -p /data
chown node:node /data
EOF
```

`ARG` khai trước `FROM` chỉ dùng được trong dòng `FROM`; muốn dùng trong stage phải khai lại `ARG NODE_VERSION`.

## 3. CMD và ENTRYPOINT

| Dạng | Viết | Thực tế chạy |
|---|---|---|
| **Exec form** | `CMD ["node","server.js"]` | `node` là PID 1 |
| **Shell form** | `CMD node server.js` | `/bin/sh -c "node server.js"`, shell có thể là PID 1 và **không chuyển signal** |

| Kết hợp | Kết quả khi `docker run img` | Khi `docker run img X` |
|---|---|---|
| Chỉ `CMD ["a","b"]` | `a b` | `X` |
| Chỉ `ENTRYPOINT ["a"]` | `a` | `a X` |
| `ENTRYPOINT ["a"]` + `CMD ["b"]` | `a b` | `a X` |
| `ENTRYPOINT a` (shell form) | `sh -c a` | `X` bị bỏ qua |

Mẫu entrypoint script, chú ý `exec` để app thay thế shell:

```bash
#!/bin/sh
set -eu
: "${DATABASE_URL:?DATABASE_URL is required}"
exec "$@"
```

```dockerfile
COPY --chmod=755 entrypoint.sh /usr/local/bin/entrypoint.sh
ENTRYPOINT ["entrypoint.sh"]
CMD ["node", "server.js"]
```

File script soạn trên Windows phải dùng line ending LF, nếu không sẽ gặp lỗi "no such file or directory" rất khó hiểu.

## 4. Layer và cache

Với mỗi lệnh, BuildKit tính khoá cache: `RUN` dựa trên **chuỗi lệnh** (và layer cha), `COPY`/`ADD` dựa trên **checksum nội dung và metadata** file. Trượt một bước thì các bước sau phụ thuộc vào nó phải chạy lại.

```mermaid
flowchart LR
    F["FROM"] --> P["COPY package*.json (không đổi: CACHED)"]
    P --> I["RUN npm ci (CACHED)"]
    I --> S["COPY . . (code đổi: chạy lại)"]
    S --> B["RUN npm run build (chạy lại)"]
```

```dockerfile
# ❌ sửa một dòng code là cài lại toàn bộ dependency
COPY . .
RUN npm ci

# ✅ dependency chỉ cài lại khi package*.json đổi
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
```

> [!note]
> `RUN apt-get update` được cache theo chuỗi lệnh, không biết repo đã có bản vá mới. Build định kỳ với `--pull --no-cache` để lấy bản vá bảo mật.

### File đã xoá vẫn chiếm chỗ

Layer là bất biến: xoá ở layer sau chỉ đánh dấu che đi.

```dockerfile
RUN dd if=/dev/zero of=/big bs=1M count=50   # layer 52.4 MB
RUN rm /big                                  # image KHÔNG nhỏ đi
```

`docker history <image>` cho thấy layer 52.4 MB vẫn còn. Muốn xoá thật: tạo và xoá trong cùng một `RUN`, hoặc dùng multi-stage.

## 5. Build context và .dockerignore

Tham số `.` trong `docker build .` là **build context**: tập file gửi cho builder. `.dockerignore` loại bớt để build nhanh, cache ổn định và **không lọt secret** vào image.

```text
# .dockerignore
node_modules
dist
coverage
.git
.env*
*.log
Dockerfile*
compose*.yaml
```

Muốn chắc file nào được gửi vào context, build thử một stage `COPY . /ctx` rồi `ls -a`.

Context cũng có thể là URL git, và thêm được **named context**: `--build-context shared=../shared` rồi `COPY --from=shared . ./shared` (hữu ích cho monorepo).

## 6. Multi-stage

```dockerfile
# syntax=docker/dockerfile:1
FROM node:24-trixie-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM deps AS build
COPY . .
RUN npm run build

FROM deps AS test
COPY . .
RUN npm test

FROM node:24-trixie-slim AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev

FROM node:24-trixie-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
CMD ["node", "dist/main.js"]
```

```mermaid
flowchart LR
    deps --> build --> runtime
    deps --> test
    prod["prod-deps"] --> runtime
```

- BuildKit **chỉ build stage mà target cần** và chạy song song các stage độc lập.
- `docker build --target test .` để chạy test trong CI. Build mặc định (stage cuối) **bỏ qua** `test`.
- `COPY --from=nginx:1.30-alpine /etc/nginx/nginx.conf .` lấy file từ image bất kỳ.

Frontend tĩnh: stage build bằng Node, stage chạy chỉ là Nginx, image cuối không còn Node.

```dockerfile
FROM node:24-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.30-alpine
COPY --from=build /app/dist /usr/share/nginx/html
```

Cấu hình Nginx cho SPA: [Nginx](../nginx/01-nginx.md).

## 7. Tính năng BuildKit

### Cache mount

`--mount=type=cache` giữ cache của package manager **giữa các lần build** mà không đưa vào image.

```dockerfile
RUN --mount=type=cache,target=/root/.npm npm ci
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked apt-get update && apt-get install -y curl
```

### Secret mount

```dockerfile
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc npm ci
RUN --mount=type=secret,id=token,env=NPM_TOKEN npm ci
```

```bash
docker build --secret id=npmrc,src="$HOME/.npmrc" -t app .
docker build --secret id=token,env=NPM_TOKEN -t app .
```

Secret chỉ tồn tại trong lúc lệnh `RUN` đó chạy, không nằm trong layer hay history. Ngược lại, `ARG` thì lộ: build với `--build-arg API_KEY=fake-key-xyz` rồi `docker history --no-trunc` sẽ thấy nguyên giá trị ở mọi dòng `RUN` sau đó.

Clone repo riêng: `RUN --mount=type=ssh git clone ...` với `docker build --ssh default`.

### Cache cho CI

Runner CI thường sạch nên cần đẩy cache ra ngoài:

```bash
docker buildx build \
  --cache-from type=registry,ref=ghcr.io/example/app:buildcache \
  --cache-to type=registry,ref=ghcr.io/example/app:buildcache,mode=max \
  -t ghcr.io/example/app:1.0.0 --push .
```

`mode=max` cache cả các stage trung gian. GitHub Actions có backend `type=gha`. Xem [CI/CD](../ci-cd/01-ci-cd.md). Driver `docker` mặc định với image store kiểu cũ không xuất được một số loại cache; dùng containerd image store hoặc builder `docker-container`.

### COPY --link

`COPY --link` tạo layer độc lập với layer bên dưới, nên khi base image đổi, layer này được tái sử dụng thay vì copy lại.

## 8. Multi-platform và buildx

Laptop ARM (Apple Silicon) build mặc định ra image `arm64`, chạy trên server `amd64` sẽ lỗi `exec format error`.

```bash
docker buildx build --platform linux/amd64,linux/arm64 -t ghcr.io/example/app:1.0.0 --push .
```

| Cách | Tốc độ | Ghi chú |
|---|---|---|
| Emulation QEMU | Chậm | Không cần sửa Dockerfile |
| Cross-compile | Nhanh | `FROM --platform=$BUILDPLATFORM` rồi dùng `TARGETARCH` |
| Nhiều builder native | Nhanh | Cần máy ARM và x86 |

```dockerfile
FROM --platform=$BUILDPLATFORM golang:1.26 AS build
ARG TARGETOS TARGETARCH
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -o /out/app .

FROM scratch
COPY --from=build /out/app /app
ENTRYPOINT ["/app"]
```

**Buildx Bake** khai nhiều target trong một file (`docker-bake.hcl`) rồi `docker buildx bake`, thay cho script shell dài.

## 9. Kiểm tra Dockerfile

```bash
docker build --check .
```

Chạy lint có sẵn mà không build. Ví dụ với một Dockerfile cố tình viết ẩu, nó báo: `WorkdirRelativePath`, `SecretsUsedInArgOrEnv`, `MaintainerDeprecated`, `ConsistentInstructionCasing`, `JSONArgsRecommended`. Đặt `# check=error=true` ở đầu file để cảnh báo làm build thất bại. Hadolint là linter bên ngoài kiểm kỹ hơn phần shell.

## 10. Lỗi thường gặp

❌ `FROM node:14` (hay bất kỳ bản đã hết hỗ trợ).
✅ Dùng bản LTS đang được hỗ trợ và cập nhật định kỳ.

❌ `npm install` trong build: có thể đổi lock file, kết quả không lặp lại.
✅ `npm ci`.

❌ `COPY . .` không có `.dockerignore`: kéo theo `node_modules` của Windows và `.env`.
✅ Viết `.dockerignore` ngay từ đầu.

❌ `CMD npm start`.
✅ `CMD ["node", "dist/main.js"]` (xem [bài 06](./06-node-optimization-and-debugging.md#3-pid-1-và-graceful-shutdown)).

❌ `RUN apt-get update` và `RUN apt-get install` ở hai layer: cache cũ làm cài lỗi.
✅ Gộp một `RUN`.

❌ Truyền token bằng `ARG`/`ENV`.
✅ `--secret`.

## 11. Câu hỏi phỏng vấn

> [!question]- Vì sao copy `package.json` trước mã nguồn?
> Để layer cài dependency được cache: nó chỉ chạy lại khi file khai báo phụ thuộc đổi.

> [!question]- Multi-stage giải quyết gì?
> Image chạy không chứa compiler, devDependencies, source: nhỏ hơn, ít lỗ hổng hơn, vẫn một Dockerfile.

> [!question]- CMD khác ENTRYPOINT?
> ENTRYPOINT là chương trình cố định, CMD là tham số mặc định có thể thay bằng tham số của `docker run`.

> [!question]- ARG khác ENV?
> ARG chỉ có lúc build, ENV tồn tại cả trong container. Cả hai đều không được chứa secret.

> [!question]- Build trên CI không dùng được cache, xử lý thế nào?
> Xuất cache ra registry hoặc cache của CI (`--cache-to`, `--cache-from`, `mode=max`), sắp xếp lệnh theo tần suất thay đổi, thu hẹp context.

## Tham khảo

- [Dockerfile reference](https://docs.docker.com/reference/dockerfile/)
- [Building best practices](https://docs.docker.com/build/building/best-practices/)
- [Build cache](https://docs.docker.com/build/cache/) và [Cache backends](https://docs.docker.com/build/cache/backends/)
- [Build secrets](https://docs.docker.com/build/building/secrets/)
- [Multi-platform builds](https://docs.docker.com/build/building/multi-platform/)
- [Build checks](https://docs.docker.com/build/checks/)

Bài trước: [Docker core](./02-docker-core.md) · Bài tiếp theo: [Docker Compose](./04-compose.md)
