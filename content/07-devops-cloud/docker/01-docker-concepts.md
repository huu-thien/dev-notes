---
title: "Docker: khái niệm và kiến trúc"
status: done
---

# Docker: khái niệm và kiến trúc

> [!summary] Tóm tắt 30 giây
> - **Container** là một (nhóm) process bình thường trên kernel Linux, được cô lập bằng **namespaces**, giới hạn bằng **cgroups**, nhìn thấy một filesystem riêng ghép từ các **layer** của image.
> - **Image** là gói chỉ đọc gồm filesystem và cấu hình chạy. **Container** là image cộng một lớp ghi được.
> - `docker` (CLI) chỉ gọi API. **dockerd** quản lý, **containerd** giữ image và vòng đời container, **runc** tạo process.
> - Image và runtime theo chuẩn **OCI**, nên image build bằng Docker chạy được trên Kubernetes.

## Mục lục

- [1. Docker giải quyết vấn đề gì](#1-docker-giải-quyết-vấn-đề-gì)
- [2. Container và máy ảo](#2-container-và-máy-ảo)
- [3. Kiến trúc](#3-kiến-trúc)
- [4. Ba mảnh ghép của kernel](#4-ba-mảnh-ghép-của-kernel)
- [5. Image, container, registry](#5-image-container-registry)
- [6. Vòng đời container](#6-vòng-đời-container)
- [7. Lệnh cơ bản](#7-lệnh-cơ-bản)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Docker giải quyết vấn đề gì

"Máy tôi chạy được" xảy ra vì môi trường khác nhau: phiên bản Node, thư viện hệ thống, biến môi trường. Docker đóng gói **ứng dụng cùng mọi phụ thuộc ở mức user space** thành một image. Cùng một image chạy trên laptop, CI và production, chỉ khác cấu hình truyền vào lúc chạy.

| Docker giúp | Docker không tự làm |
|---|---|
| Môi trường lặp lại được | Sao lưu dữ liệu |
| Triển khai và rollback bằng cách đổi image tag | Chạy nhiều máy, tự phục hồi (cần orchestrator) |
| Chạy nhiều phiên bản runtime trên một máy | Làm cho code an toàn hay nhanh hơn |
| Cô lập ở mức process | Cô lập mạnh như máy ảo |

Docker là một **platform**. Phần lõi (Moby, containerd, runc, BuildKit, Compose) là mã nguồn mở. **Docker Desktop** là sản phẩm đóng gói cho Windows/macOS/Linux, yêu cầu thuê bao trả phí với tổ chức lớn (từ 250 nhân viên hoặc doanh thu trên 10 triệu USD mỗi năm). Docker Engine trên Linux không bị ràng buộc này.

## 2. Container và máy ảo

```mermaid
flowchart TB
    subgraph VM["Máy ảo"]
        direction TB
        V1["App A + libs + Guest OS (kernel riêng)"]
        V2["App B + libs + Guest OS (kernel riêng)"]
        HV["Hypervisor"]
        V1 --> HV
        V2 --> HV
    end
    subgraph CT["Container"]
        direction TB
        C1["App A + libs"]
        C2["App B + libs"]
        K["MỘT kernel Linux dùng chung"]
        C1 --> K
        C2 --> K
    end
```

| Tiêu chí | Container | Máy ảo |
|---|---|---|
| Kernel | Dùng chung với host | Mỗi VM một kernel |
| Khởi động | Cỡ mili giây đến vài giây | Hàng chục giây đến phút (microVM nhanh hơn nhiều) |
| Overhead | Rất thấp | Có phần dành cho guest OS |
| Cô lập | Yếu hơn: lỗ hổng kernel ảnh hưởng mọi container | Mạnh hơn |
| Chạy OS khác kernel | Không | Được |

> [!note]
> Trên Windows và macOS, container Linux chạy **bên trong một máy ảo Linux** (WSL 2 hoặc VM của Docker Desktop). Vì thế bind mount từ filesystem Windows chậm hơn nhiều so với để code trong filesystem của WSL.

Cần cô lập mạnh mà vẫn dùng workflow container (chạy code không tin cậy, multi-tenant): gVisor, Kata Containers, Firecracker.

## 3. Kiến trúc

```mermaid
flowchart LR
    CLI["docker CLI / Compose / SDK"] -- "Engine API (unix socket hoặc TLS)" --> D["dockerd"]
    D -- "build" --> BK["BuildKit"]
    D -- "gRPC" --> CD["containerd"]
    CD --> SHIM["containerd-shim (mỗi container một shim)"]
    SHIM --> RUNC["runc (tạo xong rồi thoát)"]
    RUNC --> P["process trong container"]
    CD <-- "pull / push" --> R[("Registry")]
```

| Thành phần | Vai trò |
|---|---|
| **Docker client** (`docker`) | Nhận lệnh, gửi tới daemon qua API |
| **Docker daemon** (`dockerd`) | Quản lý images, containers, networks, volumes |
| **containerd** | Kéo image, quản lý snapshot và vòng đời container |
| **runc** | Runtime OCI, gọi kernel để tạo namespace/cgroup |
| **shim** | Giữ stdin/stdout và exit code, nên container có thể sống qua lúc daemon khởi động lại (cần bật `live-restore`) |
| **BuildKit** | Bộ build mặc định |

**OCI (Open Container Initiative)** chuẩn hoá ba thứ: định dạng image (image-spec), cách chạy (runtime-spec) và API của registry (distribution-spec). Kubernetes bỏ dockershim từ 1.24 và nói chuyện với containerd hoặc CRI-O, nhưng image Docker build vẫn chạy bình thường vì là OCI image.

### Docker Engine hiện nay

Bản mới nhất tại thời điểm viết (12/2026) là **29.x**. Thay đổi đáng nhớ từ 29.0:

- **containerd image store** là mặc định cho bản cài mới (nâng cấp từ bản cũ vẫn giữ `overlay2` cho đến khi bật thủ công). Nhờ đó lưu được image multi-platform và attestation ngay trên máy.
- Daemon yêu cầu API tối thiểu cao hơn (29.0 đặt 1.44, các bản 29.x sau hạ xuống 1.40), nên client và SDK quá cũ bị từ chối.
- **cgroup v1 bị deprecated** (còn hỗ trợ ít nhất đến 5/2029).
- **Docker Content Trust** bị gỡ khỏi CLI.
- Biến môi trường của legacy `--link` không còn được thêm tự động.

## 4. Ba mảnh ghép của kernel

| Cơ chế | Trả lời câu hỏi | Ví dụ |
|---|---|---|
| **Namespaces** | Process **thấy** gì | `pid`, `net`, `mnt`, `uts`, `ipc`, `user`, `cgroup` |
| **cgroups** | Process **dùng** được bao nhiêu | CPU, memory, số PID, I/O |
| **Union filesystem** (OverlayFS) | Filesystem ghép từ đâu | Nhiều layer chỉ đọc + 1 layer ghi |

Thêm các lớp bảo vệ: Linux **capabilities** (chia nhỏ quyền root), **seccomp** (lọc syscall), AppArmor/SELinux.

```mermaid
flowchart TB
    W["Container layer (ghi được, mất khi xoá container)"]
    L3["Layer 3: COPY dist"]
    L2["Layer 2: npm ci"]
    L1["Layer 1: base image"]
    W --> L3 --> L2 --> L1
```

Sửa một file thuộc layer dưới thì file được **copy lên** lớp ghi rồi mới sửa (**copy-on-write**). Hai hệ quả:

- 10 container cùng image chỉ tốn một bản image cộng phần ghi riêng của từng container.
- Ghi nhiều (database, upload) vào container layer vừa chậm vừa mất dữ liệu khi xoá container. Phải dùng [volume](./02-docker-core.md#4-lưu-trữ-volume-bind-mount-tmpfs).

## 5. Image, container, registry

| Khái niệm | Định nghĩa |
|---|---|
| **Image** | Mẫu chỉ đọc, bất biến: filesystem layers + config (CMD, ENV, user, port) |
| **Container** | Instance của image: process + lớp ghi + cấu hình mạng, mount |
| **Dockerfile** | File văn bản mô tả cách build image |
| **Registry** | Server lưu và phân phối image (Docker Hub, GHCR, Amazon ECR, Google Artifact Registry, Azure Container Registry, Harbor tự dựng) |
| **Repository** | Tập image cùng tên, khác tag, ví dụ `library/golang` |
| **Tag** | Nhãn **có thể bị ghi đè**, ví dụ `1.26-alpine`, `latest` |
| **Digest** | `sha256:...` của manifest, **bất biến** |
| **Volume** | Vùng lưu dữ liệu do Docker quản lý, sống độc lập với container |

Tên đầy đủ: `registry/namespace/repository:tag@digest`. Bỏ trống thì mặc định `docker.io`, `library` và `latest`. **Docker Hub** là registry mặc định; `nginx` nghĩa là `docker.io/library/nginx:latest`.

> [!warning]
> `latest` chỉ là tên tag mặc định, **không** có nghĩa là bản mới nhất. Production nên ghim tag phiên bản cụ thể, tốt nhất kèm digest.

## 6. Vòng đời container

```mermaid
stateDiagram-v2
    [*] --> Created : docker create
    Created --> Running : docker start
    Running --> Paused : docker pause
    Paused --> Running : docker unpause
    Running --> Exited : process chính thoát / docker stop
    Exited --> Running : docker start / restart policy
    Exited --> [*] : docker rm
```

`docker run` = pull (nếu chưa có) + create + start. **Container sống đúng bằng process chính (PID 1)**: process đó thoát thì container dừng, dù bên trong còn process nền.

`docker stop` gửi `SIGTERM` (hoặc `STOPSIGNAL` của image), chờ hết grace period rồi gửi `SIGKILL`. Tài liệu ghi mặc định 10 giây cho container Linux, nhưng có thể bị cấu hình khác: kiểm tra bằng `docker inspect -f '{{.Config.StopTimeout}}' <container>` hoặc đặt rõ bằng `--stop-timeout`.

| Exit code | Nghĩa thường gặp |
|---|---|
| 0 | Thoát bình thường |
| 1 | Lỗi ứng dụng |
| 125 | Chính lệnh `docker run` lỗi (flag sai) |
| 126 | Lệnh có nhưng không thực thi được |
| 127 | Không tìm thấy lệnh |
| 137 | 128 + 9: bị `SIGKILL` (OOM hoặc quá grace period) |
| 143 | 128 + 15: kết thúc do `SIGTERM` |

## 7. Lệnh cơ bản

```bash
docker --version                  # phiên bản CLI
docker version                    # cả client và server
docker info                       # storage driver, cgroup, số container

docker pull nginx:1.30-alpine     # kéo image
docker image ls                   # image trên máy
docker run -d --name web -p 127.0.0.1:8080:80 nginx:1.30-alpine
docker ps                         # đang chạy
docker ps -a                      # cả đã dừng
docker logs -f --tail 100 web
docker exec -it web sh            # shell trong container đang chạy
docker stop web
docker rm web
docker image rm nginx:1.30-alpine

docker run -it --rm ubuntu bash   # container dùng một lần
docker system df                  # xem dung lượng đang chiếm
```

`docker image ls` là dạng mới của `docker images`, `docker container ls` của `docker ps`; dạng cũ vẫn chạy.

> [!warning] Cẩn thận với prune
> `docker system prune -a --volumes` xoá image không container nào dùng, network, build cache và volume ẩn danh không dùng. Đọc kỹ danh sách trước khi đồng ý, nhất là trên máy dùng chung.

## 8. Lỗi thường gặp

❌ Coi container như máy ảo: SSH vào, cài thêm gói, sửa config tại chỗ.
✅ Container là **bất biến và dùng một lần**: sửa Dockerfile, build image mới, thay container.

❌ Lưu dữ liệu database trong container layer.
✅ Dùng volume (hoặc dịch vụ database được quản lý).

❌ `docker run ubuntu` rồi thắc mắc vì sao container thoát ngay.
✅ Không có process chạy lâu dài thì container dừng. Dùng `-it` để có shell, hoặc chạy service ở foreground.

❌ Chạy nginx/app bằng chế độ daemon (chạy nền) trong container.
✅ Chạy foreground, ví dụ `nginx -g 'daemon off;'`.

❌ Triển khai bằng tag `latest`, không biết đang chạy bản nào.
✅ Tag theo version hoặc commit SHA, ghi lại digest.

## 9. Câu hỏi phỏng vấn

> [!question]- Container khác máy ảo ở điểm cốt lõi nào?
> Container dùng chung kernel của host và chỉ cô lập ở mức process (namespaces, cgroups). VM giả lập phần cứng và chạy kernel riêng. Đổi lại container nhẹ, khởi động nhanh nhưng cô lập yếu hơn.

> [!question]- Image khác container thế nào?
> Image là mẫu chỉ đọc gồm các layer và metadata. Container là image đang được dùng: thêm một lớp ghi, network, mount và một process. Giống class và instance.

> [!question]- Gõ `docker run nginx` thì chuyện gì xảy ra?
> CLI gọi API của dockerd. Nếu chưa có image thì containerd pull manifest và layer từ registry. Tạo snapshot có lớp ghi, cấu hình network và mount, shim gọi runc tạo namespaces/cgroups rồi exec process trong `ENTRYPOINT`/`CMD`.

> [!question]- Kubernetes bỏ Docker, image cũ có chạy được không?
> Được. Kubernetes chỉ bỏ dockershim (lớp nối tới dockerd). Image theo chuẩn OCI chạy trên containerd và CRI-O.

> [!question]- Vì sao exit code 137?
> Process nhận `SIGKILL`. Kiểm tra `docker inspect -f '{{.State.OOMKilled}}'`; nếu `false` thì thường là do không tắt kịp sau `SIGTERM` trong `docker stop`.

## Tham khảo

- [Docker overview](https://docs.docker.com/get-started/docker-overview/)
- [Docker Engine release notes](https://docs.docker.com/engine/release-notes/29/)
- [containerd image store](https://docs.docker.com/engine/storage/containerd/)
- [Deprecated Engine features](https://docs.docker.com/engine/deprecated/)
- [Docker Desktop license](https://docs.docker.com/subscription/desktop-license/)
- [Open Container Initiative](https://opencontainers.org/)

Bài tiếp theo: [Docker core: container, volume, network](./02-docker-core.md)
