---
title: "Docker core: container, volume, network"
status: done
---

# Docker core: container, volume, network

> [!summary] Tóm tắt 30 giây
> - `docker run` quyết định mọi thứ lúc chạy: env, port, mount, network, giới hạn tài nguyên, restart policy.
> - Dữ liệu cần giữ để trong **volume**; code khi dev dùng **bind mount**; dữ liệu tạm hoặc nhạy cảm dùng **tmpfs**.
> - Container cùng một **user-defined network** gọi nhau bằng tên. `-p` mặc định mở ra **mọi interface** của host.
> - Nhiều container: dùng [Compose](./04-compose.md). Nhiều máy: Swarm hoặc [Kubernetes](../kubernetes/01-k8s.md).

## Mục lục

- [1. Bản đồ chủ đề Docker](#1-bản-đồ-chủ-đề-docker)
- [2. Chạy container](#2-chạy-container)
- [3. Biến môi trường](#3-biến-môi-trường)
- [4. Lưu trữ: volume, bind mount, tmpfs](#4-lưu-trữ-volume-bind-mount-tmpfs)
- [5. Networking](#5-networking)
- [6. Giới hạn tài nguyên](#6-giới-hạn-tài-nguyên)
- [7. Restart policy, health check, log](#7-restart-policy-health-check-log)
- [8. Swarm và Kubernetes](#8-swarm-và-kubernetes)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Bản đồ chủ đề Docker

| Bài | Nội dung |
|---|---|
| [01. Khái niệm](./01-docker-concepts.md) | Container, image, kiến trúc, vòng đời |
| 02. Core (bài này) | run, volume, network, tài nguyên, Swarm |
| [03. Dockerfile và BuildKit](./03-dockerfile-and-buildkit.md) | Layer, cache, multi-stage, multi-platform |
| [04. Compose](./04-compose.md) | Ứng dụng nhiều container |
| [05. Bảo mật và registry](./05-security-and-registry.md) | Non-root, secret, scan, ký image, push/pull |
| [06. Node/NestJS và debug](./06-node-optimization-and-debugging.md) | Image tối ưu, graceful shutdown, gỡ lỗi |

## 2. Chạy container

```bash
docker run -d \
  --name api \
  -p 127.0.0.1:3000:3000 \
  -e NODE_ENV=production \
  --env-file ./api.env \
  -v api-uploads:/app/uploads \
  --network backend \
  --memory 512m --cpus 1 \
  --restart unless-stopped \
  --init \
  ghcr.io/example/api:1.4.0
```

| Flag | Ý nghĩa |
|---|---|
| `-d` | Chạy nền |
| `-it` | Giữ stdin và cấp TTY, dùng cho shell tương tác |
| `--rm` | Tự xoá container khi thoát |
| `-p host:container` | Publish port |
| `-e`, `--env-file` | Biến môi trường |
| `-v`, `--mount` | Gắn volume hoặc thư mục |
| `--init` | Chèn init nhỏ làm PID 1 để chuyển signal và dọn zombie |
| `-w`, `-u` | Thư mục làm việc, user chạy |
| `--entrypoint` | Ghi đè ENTRYPOINT |

Phần sau tên image là **CMD mới**: `docker run node:24 node -v` thay CMD của image bằng `node -v`.

## 3. Biến môi trường

```dockerfile
ENV NODE_ENV=production
```

```bash
docker run -e NODE_ENV=development my-image   # ghi đè giá trị trong image
docker run -e API_URL my-image                # lấy từ shell hiện tại
```

Thứ tự ưu tiên khi chạy: `-e` trên dòng lệnh, rồi `--env-file`, rồi `ENV` trong image.

> [!warning]
> Biến môi trường **không phải chỗ cất secret an toàn**: `docker inspect` đọc được, process con kế thừa, dễ lọt vào log hoặc crash report. Ưu tiên secret dạng file (xem [bảo mật](./05-security-and-registry.md#4-secret) và [quản lý secret](../../04-backend/auth/14-secrets-management.md)).

## 4. Lưu trữ: volume, bind mount, tmpfs

```mermaid
flowchart LR
    subgraph Host
        V["Volume (/var/lib/docker/volumes/...)"]
        B["Thư mục bất kỳ trên host"]
        M["RAM"]
    end
    subgraph C["Container"]
        P1["/var/lib/postgresql"]
        P2["/app/src"]
        P3["/tmp"]
    end
    V --- P1
    B --- P2
    M --- P3
```

| | Named volume | Bind mount | tmpfs |
|---|---|---|---|
| Ai quản lý | Docker | Bạn | Kernel (RAM) |
| Sống sau khi xoá container | Có | Có (là file trên host) | Không |
| Dùng cho | Database, upload | Code khi dev, file config | Cache tạm, dữ liệu nhạy cảm |
| Phụ thuộc đường dẫn host | Không | Có | Không |

```bash
docker volume create pg-data
docker volume ls
docker volume inspect pg-data

# cú pháp ngắn
docker run -v pg-data:/var/lib/postgresql postgres:18
# cú pháp dài, rõ ràng hơn
docker run --mount type=volume,src=pg-data,dst=/var/lib/postgresql postgres:18
docker run --mount type=bind,src="$PWD"/config,dst=/app/config,readonly my-image
docker run --tmpfs /tmp:rw,size=64m my-image
```

> [!warning] Postgres 18 đổi vị trí dữ liệu
> Image chính thức từ `postgres:18` đặt mount point là `/var/lib/postgresql` (dữ liệu nằm trong thư mục con theo phiên bản). Bản 17 trở về trước mount vào `/var/lib/postgresql/data`. Mount sai chỗ là mất dữ liệu khi tạo lại container.

Khác biệt cần nhớ:

- **Volume rỗng** mount vào thư mục đã có file trong image thì Docker **copy** file từ image vào volume (một lần). **Bind mount** thì che hẳn nội dung trong image.
- `-v` với đường dẫn host chưa tồn tại sẽ **tự tạo thư mục rỗng**; `--mount type=bind` báo lỗi. Vì vậy `--mount` an toàn hơn.
- UID trong container phải có quyền trên dữ liệu được mount. Image chạy `USER node` (uid 1000) thì thư mục bind trên Linux cũng phải cho uid 1000 ghi.

Sao lưu một volume:

```bash
docker run --rm -v pg-data:/data:ro -v "$PWD":/backup alpine \
  tar czf /backup/pg-data.tgz -C /data .
```

Với database đang chạy, copy file như trên có thể ra bản sao hỏng. Dùng công cụ của database (`pg_dump`, `pg_basebackup`) hoặc dừng container trước.

## 5. Networking

| Driver | Mô tả | Khi nào dùng |
|---|---|---|
| `bridge` | Mạng ảo riêng trên một host, ra ngoài qua NAT | Mặc định, đa số trường hợp |
| `host` | Dùng thẳng network stack của host, không NAT, `-p` bị bỏ qua | Cần hiệu năng mạng, rất nhiều port |
| `none` | Chỉ có loopback | Job xử lý offline, chạy code không tin cậy |
| `overlay` | Nối container trên nhiều host | Swarm |
| `macvlan` / `ipvlan` | Container có địa chỉ trên mạng vật lý | Tích hợp hệ thống mạng cũ |

```bash
docker network create backend
docker run -d --name db --network backend -e POSTGRES_PASSWORD=change-me postgres:18
docker run -d --name api --network backend -p 8080:3000 my-api
# trong api: kết nối tới db:5432
```

```mermaid
flowchart LR
    U["Client"] -- "host:8080" --> H["Host (NAT)"]
    H -- "3000" --> A["api"]
    subgraph N["network backend (DNS theo tên)"]
        A -- "db:5432" --> D["db"]
    end
```

- **User-defined bridge** có DNS nội bộ (127.0.0.11) phân giải theo tên container và network alias. Bridge mặc định (`bridge`) thì **không**, chỉ có `--link` đã lỗi thời.
- Trong container, `localhost` là **chính container đó**, không phải host. Gọi về host: `host.docker.internal` (có sẵn trên Docker Desktop, trên Linux thêm `--add-host=host.docker.internal:host-gateway`).
- Ứng dụng phải lắng nghe `0.0.0.0`; bind `127.0.0.1` trong container thì publish port cũng không vào được.
- `EXPOSE` chỉ là tài liệu, không mở port. Container cùng network gọi nhau được mà không cần `-p`.

> [!warning] `-p 5432:5432` mở database ra ngoài
> Mặc định publish trên `0.0.0.0`, và Docker tự viết luật iptables/nftables nên **bỏ qua ufw/firewalld** kiểu thông thường. Chỉ cần dùng tại chỗ thì ghi `-p 127.0.0.1:5432:5432`.

Kiến thức nền (NAT, DNS, port): [Networking](../networking/01-networking.md).

## 6. Giới hạn tài nguyên

Mặc định container được dùng **toàn bộ** CPU và RAM của host.

```bash
docker run --memory 512m --memory-swap 512m --cpus 1.5 --pids-limit 200 my-image
docker stats --no-stream
```

| Flag | Tác dụng | Vượt ngưỡng |
|---|---|---|
| `--memory` | Trần RAM | Kernel OOM kill (exit 137) |
| `--memory-swap` | Tổng RAM + swap; bằng `--memory` là tắt swap | |
| `--memory-reservation` | Mức mềm khi host thiếu RAM | |
| `--cpus` | Số CPU tối đa | Bị throttle, không bị kill |
| `--cpu-shares` | Trọng số chia CPU khi tranh chấp | |
| `--pids-limit` | Số process/thread | Không fork được |

Chạy thử `-m 64m` với script cấp phát liên tục: exit code `137`, `State.OOMKilled=true`. Với Node, xem cách chỉnh heap ở [bài 06](./06-node-optimization-and-debugging.md#4-memory-và-cpu-trong-container).

## 7. Restart policy, health check, log

| `--restart` | Hành vi |
|---|---|
| `no` | Mặc định, không tự chạy lại |
| `on-failure[:n]` | Chạy lại khi exit code khác 0, tối đa n lần |
| `always` | Luôn chạy lại, kể cả sau khi daemon khởi động lại dù trước đó bạn đã stop |
| `unless-stopped` | Như `always` nhưng tôn trọng việc bạn chủ động stop |

**Health check** khai bằng `HEALTHCHECK` trong image hoặc `--health-cmd`. Trạng thái `starting` → `healthy` hoặc `unhealthy`.

> [!note]
> Docker Engine đơn lẻ **không tự restart** container `unhealthy`; restart policy chỉ phản ứng khi process thoát. Swarm thì thay task unhealthy. Kubernetes bỏ qua `HEALTHCHECK` và dùng [probe](../kubernetes/05-probes-resources-autoscaling.md).

**Log**: ứng dụng ghi ra stdout/stderr, logging driver thu lại. Driver mặc định `json-file` **không xoay vòng**, có thể làm đầy đĩa.

```json
{
  "log-driver": "local",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
```

Đặt trong `/etc/docker/daemon.json`, áp dụng cho container tạo **sau** khi daemon khởi động lại. Thu log tập trung: [centralized logging](../../04-backend/logging/05-centralized-logging.md).

## 8. Swarm và Kubernetes

**Swarm mode** là orchestrator tích hợp sẵn trong Docker Engine, vẫn được duy trì. (Đừng nhầm với "Classic Swarm" cũ đã ngừng phát triển.)

| Khái niệm | Nghĩa |
|---|---|
| **Manager node** | Giữ trạng thái cluster (Raft), phân công việc. Nên dùng số lẻ: 3 hoặc 5 |
| **Worker node** | Chạy container |
| **Service** | Khai báo: image, số replica, port, chiến lược update |
| **Task** | Một đơn vị của service, ứng với một container |
| **Stack** | Nhiều service khai trong file kiểu Compose |

```bash
docker swarm init
docker service create --name web --replicas 3 -p 80:80 nginx:1.30-alpine
docker service update --image nginx:1.31-alpine web   # rolling update
docker service scale web=5
docker service rollback web
docker stack deploy -c stack.yaml shop
```

| Tiêu chí | Swarm | Kubernetes |
|---|---|---|
| Học và vận hành | Đơn giản | Phức tạp |
| Autoscaling có sẵn | Không | HPA |
| Hệ sinh thái, dịch vụ managed | Nhỏ | Rất lớn (EKS, GKE, AKS) |
| Mở rộng API | Không | CRD, operator |
| Hợp với | Ít máy, team nhỏ | Hệ thống lớn, nhiều team |

`docker stack deploy` dùng định dạng Compose file phiên bản 3 cũ, không hỗ trợ đầy đủ Compose Specification mới.

## 9. Lỗi thường gặp

❌ API trong container nối `localhost:5432` tới database ở container khác.
✅ Cùng user-defined network, nối `db:5432`.

❌ `docker run -v ./data:/var/lib/mysql` trên Windows cho database: chậm, lỗi quyền.
✅ Named volume cho database.

❌ Xoá container rồi mất dữ liệu vì không khai volume (hoặc image tự tạo volume ẩn danh khó tìm lại).
✅ Đặt tên volume rõ ràng.

❌ Không giới hạn memory, một container rò rỉ làm cả host treo.
✅ Đặt `--memory` cho mọi container production.

❌ `--network host` để "cho nhanh qua lỗi kết nối".
✅ Sửa DNS/port; `host` bỏ mất cô lập mạng.

## 10. Câu hỏi phỏng vấn

> [!question]- Volume khác bind mount thế nào?
> Volume do Docker quản lý, độc lập đường dẫn host, được khởi tạo từ nội dung image khi còn rỗng, hợp cho dữ liệu lâu dài. Bind mount gắn thư mục cụ thể của host, hợp cho dev và file config.

> [!question]- Hai container gọi nhau bằng cách nào?
> Đặt chung một user-defined network và gọi theo tên nhờ DNS nội bộ. Không cần publish port.

> [!question]- `EXPOSE` và `-p` khác nhau thế nào?
> `EXPOSE` là metadata khai báo port ứng dụng dùng. `-p` mới tạo ánh xạ từ host vào container. `-P` publish mọi port đã `EXPOSE` ra port ngẫu nhiên.

> [!question]- `--cpus` và `--memory` khi vượt thì sao?
> CPU bị throttle (chậm đi). Memory không nén được nên process bị OOM kill.

> [!question]- Container `unhealthy` có tự khởi động lại không?
> Không, nếu chỉ dùng Docker Engine hoặc Compose. Cần Swarm, Kubernetes hoặc công cụ ngoài.

## Tham khảo

- [Volumes](https://docs.docker.com/engine/storage/volumes/) và [Bind mounts](https://docs.docker.com/engine/storage/bind-mounts/)
- [Networking overview](https://docs.docker.com/engine/network/)
- [Resource constraints](https://docs.docker.com/engine/containers/resource_constraints/)
- [Restart policies](https://docs.docker.com/engine/containers/start-containers-automatically/)
- [Logging drivers](https://docs.docker.com/engine/logging/configure/)
- [Swarm mode](https://docs.docker.com/engine/swarm/)
- [Postgres image: PGDATA](https://hub.docker.com/_/postgres)

Bài trước: [Khái niệm và kiến trúc](./01-docker-concepts.md) · Bài tiếp theo: [Dockerfile và BuildKit](./03-dockerfile-and-buildkit.md)
