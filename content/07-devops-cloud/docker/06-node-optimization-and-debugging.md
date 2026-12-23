---
title: "Docker cho Node/NestJS: tối ưu và debug"
status: done
---

# Docker cho Node/NestJS: tối ưu và debug

> [!summary] Tóm tắt 30 giây
> - Image gọn: multi-stage, `npm ci --omit=dev`, base slim, `.dockerignore`.
> - Chạy `node` trực tiếp bằng exec form và **tự xử lý `SIGTERM`**.
> - Đặt giới hạn memory, kiểm tra heap và số CPU mà process thực sự thấy.
> - Debug theo thứ tự: `ps -a` → `logs` → `inspect` → `exec` → container phụ.

## Mục lục

- [1. Dockerfile NestJS cho production](#1-dockerfile-nestjs-cho-production)
- [2. Giảm kích thước và thời gian build](#2-giảm-kích-thước-và-thời-gian-build)
- [3. PID 1 và graceful shutdown](#3-pid-1-và-graceful-shutdown)
- [4. Memory và CPU trong container](#4-memory-và-cpu-trong-container)
- [5. Quy trình debug](#5-quy-trình-debug)
- [6. Triệu chứng và nguyên nhân](#6-triệu-chứng-và-nguyên-nhân)
- [7. Debug Node bằng inspector](#7-debug-node-bằng-inspector)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Dockerfile NestJS cho production

```dockerfile
# syntax=docker/dockerfile:1
ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-trixie-slim AS base
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --start-interval=2s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/main.js"]
```

- Dự án dùng **Prisma**: chạy `npx prisma generate` trong stage `build` (cùng nền glibc/musl với runtime).
- Dùng pnpm/yarn: Node 25 trở lên **không còn kèm Corepack**, hãy cài package manager tường minh với version cố định.
- Migration là job riêng chạy trước khi rollout, không chạy trong `CMD`.
- `node_modules` phải được cài **trong image**, không copy từ máy Windows/macOS.

Cấu hình phía ứng dụng (health check, shutdown hook, checklist): [NestJS performance và deployment](../../04-backend/nestjs/18-performance-and-deployment.md).

## 2. Giảm kích thước và thời gian build

| Việc | Tác dụng |
|---|---|
| Multi-stage | Bỏ compiler, devDependencies, source |
| `-slim` thay vì bản đầy đủ | Giảm hàng trăm MB |
| `npm ci --omit=dev` | Không mang công cụ test/build |
| Copy lock file trước | Cache bước cài đặt |
| `--mount=type=cache` | Cài lại nhanh hơn khi lock file đổi |
| `.dockerignore` | Context nhỏ, không làm mất cache oan |
| Gộp dọn dẹp trong cùng `RUN` | Không để rác nằm trong layer |

```bash
docker image ls ghcr.io/example/api
docker history --no-trunc ghcr.io/example/api:1.4.0   # layer nào nặng
docker scout cves ghcr.io/example/api:1.4.0
```

`dive` là công cụ ngoài để xem từng file trong từng layer.

## 3. PID 1 và graceful shutdown

Kernel đối xử đặc biệt với PID 1: **signal không có handler thì bị bỏ qua**, kể cả `SIGTERM`.

```js
// server.js
const http = require('node:http');

const server = http.createServer((req, res) => res.end('ok\n'));
server.listen(3000, '0.0.0.0');

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    server.close(() => process.exit(0));        // ngừng nhận mới, chờ request dở
    server.closeIdleConnections();              // đóng keep-alive đang rảnh
    setTimeout(() => process.exit(1), 10_000).unref(); // chốt chặn
  });
}
```

NestJS: `app.enableShutdownHooks()`. Chi tiết: [error handling và shutdown](../../04-backend/nodejs/15-error-handling-shutdown.md).

Kết quả chạy thử trên `node:24` với `docker stop`:

| Cách chạy | PID của app | Handler chạy? | Exit code |
|---|---|---|---|
| `CMD ["node","server.js"]` có handler | 1 | ✅ | 0 |
| `sh -c 'node server.js; echo end'` | 8 | ❌ (shell là PID 1, không chuyển signal) | 137 |
| `npm start` | 20 | ❌ | 1 |
| Node không có handler, là PID 1 | 1 | (không có) | 137 |
| Như trên, thêm `--init` | không phải 1 | (không có) | 143 |

`--init` (Compose: `init: true`) giúp chuyển signal và dọn zombie process, nhưng **không thay** được handler: app vẫn bị ngắt giữa chừng.

```mermaid
sequenceDiagram
    participant O as docker stop
    participant A as node (PID 1)
    O->>A: SIGTERM
    A->>A: server.close, đóng DB, flush log
    A-->>O: exit 0
    Note over O,A: quá grace period thì SIGKILL, exit 137
```

## 4. Memory và CPU trong container

Node (từ 12+, dựa trên cgroup) tính heap mặc định theo giới hạn memory của container. Đo trên `node:24`:

| Cấu hình | `heap_size_limit` |
|---|---|
| Không giới hạn (máy ảo ~5.8 GB) | khoảng 2240 MB |
| `-m 512m` | khoảng 259 MB |

```bash
docker run -m 1g node:24 node -p "require('v8').getHeapStatistics().heap_size_limit / 2**20"
```

Muốn chỉnh:

```dockerfile
ENV NODE_OPTIONS=--max-old-space-size-percentage=70
# hoặc số tuyệt đối (MB): --max-old-space-size=768
```

Chừa phần cho `Buffer`, stack, native memory: heap bằng đúng limit là chắc chắn bị OOM kill.

**CPU**: `--cpus` là quota thời gian, không giảm số core mà hệ điều hành báo. Trên máy thử (4 CPU, cgroup v1) với `--cpus 1`, `os.availableParallelism()` vẫn trả `4`. Đừng tự sinh số worker theo giá trị đó; truyền cấu hình rõ ràng (`WEB_CONCURRENCY`), hoặc đơn giản: **một process mỗi container** và tăng số replica. `UV_THREADPOOL_SIZE` (mặc định 4) ảnh hưởng `fs`, `crypto`, `dns.lookup`.

## 5. Quy trình debug

```mermaid
flowchart TD
    A["Container có chạy không? docker ps -a"] --> B["docker logs"]
    B --> C["docker inspect: exit code, OOMKilled, mounts, env, network"]
    C --> D{"Container còn chạy?"}
    D -- "Có" --> E["docker exec, docker stats, docker top"]
    D -- "Không" --> F["Chạy image với entrypoint sh"]
    E --> G["Thiếu công cụ: container phụ hoặc docker debug"]
```

```bash
docker ps -a --no-trunc
docker logs --tail 200 -t api
docker inspect -f '{{.State.ExitCode}} {{.State.OOMKilled}} {{.State.Error}}' api
docker inspect -f '{{json .State.Health}}' api
docker inspect -f '{{json .NetworkSettings.Networks}}' api
docker events --since 10m --filter container=api
docker top api
docker stats --no-stream
docker diff api                       # file nào bị ghi trong container layer
docker cp api:/app/dist ./dist-copy   # lấy file ra, kể cả container đã dừng

# container chết ngay: vào xem bên trong image
docker run --rm -it --entrypoint sh my-api:1.0.0

# image không có công cụ mạng: mượn namespace của nó
docker run --rm -it --network container:api --pid container:api nicolaka/netshoot
```

`docker debug` (Docker Desktop) mở shell có sẵn công cụ vào cả image distroless mà không sửa image. `docker build --progress=plain --no-cache .` xem đầy đủ output khi build lỗi.

## 6. Triệu chứng và nguyên nhân

| Triệu chứng | Nguyên nhân hay gặp | Cách kiểm |
|---|---|---|
| `exec format error` | Sai kiến trúc (arm64 trên amd64) | `docker image inspect -f '{{.Architecture}}'` |
| `no such file or directory` khi chạy script có thật | CRLF, hoặc thiếu interpreter, hoặc glibc/musl | `head -1 file`, kiểm line ending |
| Exit 137 | OOM hoặc không tắt kịp | `State.OOMKilled` |
| `EACCES` | User non-root không có quyền trên mount | `id`, `ls -ln` |
| `ECONNREFUSED 127.0.0.1:5432` | Dùng localhost thay vì tên service | Env kết nối |
| `ENOTFOUND db` | Không cùng network, hoặc dùng bridge mặc định | `docker network inspect` |
| Publish port nhưng không vào được | App bind `127.0.0.1` | Sửa thành `0.0.0.0` |
| `port is already allocated` | Port host đang bị chiếm | `docker ps`, `ss -ltnp` |
| `no space left on device` | Image, cache, log phình | `docker system df` |
| Dev: sửa code không reload trên Windows | Sự kiện file không truyền qua mount | Để code trong WSL, hoặc Compose Watch |

## 7. Debug Node bằng inspector

```yaml
services:
  api:
    build: { context: ., target: build }
    command: ["node", "--inspect=0.0.0.0:9229", "dist/main.js"]
    ports:
      - "127.0.0.1:9229:9229"
      - "127.0.0.1:3000:3000"
```

Mở `chrome://inspect` hoặc attach từ VS Code. Cổng inspector cho phép **chạy code tuỳ ý**: chỉ publish trên `127.0.0.1`, không bật ở production.

## 8. Lỗi thường gặp

❌ `CMD ["npm","start"]`.
✅ `CMD ["node","dist/main.js"]`.

❌ Chạy PM2 cluster trong container chỉ để restart.
✅ Để orchestrator restart và scale.

❌ Ghi log ra file trong container.
✅ Ghi JSON ra stdout ([structured logging](../../04-backend/logging/02-structured-logging.md)).

❌ Health check liveness gọi database.
✅ Liveness chỉ kiểm process; readiness mới kiểm phụ thuộc.

❌ `docker exec` vào sửa file để "hotfix".
✅ Sửa code, build image mới.

## 9. Câu hỏi phỏng vấn

> [!question]- Image Node 1.5 GB, giảm thế nào?
> Xem `docker history` để biết layer nặng, chuyển multi-stage với base slim, bỏ devDependencies, thêm `.dockerignore`, xoá cache trong cùng layer. Đo lại sau mỗi bước.

> [!question]- Vì sao `docker stop` mất đúng bằng grace period?
> App không phản ứng với `SIGTERM`: chạy qua shell hoặc npm, hoặc là PID 1 mà không đăng ký handler.

> [!question]- App trong container bị OOM kill dù heap còn thấp?
> Memory ngoài heap: `Buffer`, native module, stack, nhiều worker. So RSS với limit, không chỉ `heapUsed`.

> [!question]- Debug container distroless ra sao?
> Đọc log và inspect; chạy container phụ chung network/pid namespace; `docker debug`; hoặc tạm dùng biến thể image có shell ở môi trường thử.

## Tham khảo

- [Containerize a Node.js application](https://docs.docker.com/guides/nodejs/)
- [docker-node best practices](https://github.com/nodejs/docker-node/blob/main/docs/BestPractices.md)
- [Node.js CLI options](https://nodejs.org/api/cli.html)
- [docker debug](https://docs.docker.com/reference/cli/docker/debug/)
- [docker init và PID 1](https://docs.docker.com/engine/containers/multi-service_container/)

Bài trước: [Bảo mật và registry](./05-security-and-registry.md) · Bài tiếp theo: [Kubernetes: kiến trúc](../kubernetes/01-k8s.md)
