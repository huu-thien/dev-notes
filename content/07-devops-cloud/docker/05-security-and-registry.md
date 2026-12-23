---
title: "Docker: bảo mật và registry"
status: done
---

# Docker: bảo mật và registry

> [!summary] Tóm tắt 30 giây
> - Container **không phải hàng rào bảo mật tuyệt đối**: chung kernel với host.
> - Bộ tối thiểu: chạy **non-root**, image nhỏ và cập nhật, `cap_drop: ALL`, `no-new-privileges`, filesystem chỉ đọc, không `--privileged`, **không mount docker socket**.
> - Secret không nằm trong image.
> - Đẩy image theo version hoặc commit, triển khai theo **digest**, kèm SBOM, provenance và chữ ký.

## Mục lục

- [1. Mô hình mối đe doạ](#1-mô-hình-mối-đe-doạ)
- [2. Chạy non-root](#2-chạy-non-root)
- [3. Giảm quyền lúc chạy](#3-giảm-quyền-lúc-chạy)
- [4. Secret](#4-secret)
- [5. Chọn base image](#5-chọn-base-image)
- [6. Scan, SBOM, ký image](#6-scan-sbom-ký-image)
- [7. Registry](#7-registry)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Mô hình mối đe doạ

| Mối đe doạ | Ví dụ | Phòng |
|---|---|---|
| Image chứa lỗ hổng | OpenSSL cũ, dependency npm | Cập nhật base, scan, giảm số gói |
| Image độc hại | Tag lạ trên Hub, typosquatting | Image chính thức hoặc đã xác minh, ghim digest |
| Lộ secret | Token nằm trong layer | BuildKit secret, `.dockerignore` |
| Thoát container | Lỗ hổng kernel/runtime, `--privileged` | Non-root, giảm capability, cập nhật host |
| Chiếm daemon | Mount `/var/run/docker.sock`, API TCP không TLS | Không mount socket, không mở port 2375 |

> [!warning]
> Ai gọi được Docker API thì **tương đương root trên host** (có thể mount `/` vào container). Thành viên nhóm `docker` cũng vậy. Mount socket kiểu `:ro` **không** hạn chế được lệnh gọi API.

## 2. Chạy non-root

Mặc định process trong container là **root**, và đó là uid 0 thật trên host nếu không dùng user namespace.

```dockerfile
# image node đã có sẵn user node (uid 1000)
COPY --chown=node:node . .
USER node
```

```dockerfile
# image chưa có user
RUN groupadd --system --gid 10001 app && useradd --system --uid 10001 --gid app app
USER 10001:10001
```

Nên ghi `USER` bằng **số**: Kubernetes `runAsNonRoot: true` không xác minh được tên user.

Ba mức sâu hơn:

| Cơ chế | Ý nghĩa |
|---|---|
| `USER` | Process trong container không phải root |
| `userns-remap` | Root trong container ánh xạ thành user thường trên host |
| **Rootless mode** | Cả daemon chạy không cần root; một số tính năng mạng và storage bị hạn chế |

## 3. Giảm quyền lúc chạy

```bash
docker run \
  --user 10001:10001 \
  --cap-drop ALL \
  --security-opt no-new-privileges \
  --read-only --tmpfs /tmp \
  --pids-limit 200 --memory 512m \
  ghcr.io/example/api:1.4.0
```

Kiểm chứng bên trong một container chạy với `--read-only --cap-drop ALL --security-opt no-new-privileges`: `touch` báo `Read-only file system`, `/proc/self/status` cho `CapEff: 0000000000000000`, `NoNewPrivs: 1`, `Seccomp: 2` (đang lọc syscall).

```yaml
services:
  api:
    image: ghcr.io/example/api:1.4.0
    user: "10001:10001"
    read_only: true
    tmpfs: [/tmp]
    cap_drop: [ALL]
    security_opt: [no-new-privileges:true]
    pids_limit: 200
```

| Flag | Chặn được gì |
|---|---|
| `--cap-drop ALL` | Quyền đặc biệt của root; thêm lại đúng cái cần bằng `--cap-add` |
| `no-new-privileges` | Leo quyền qua binary setuid |
| `--read-only` | Ghi mã độc, sửa file ứng dụng |
| seccomp mặc định | Một loạt syscall nguy hiểm; đừng đặt `unconfined` |

`--privileged` bỏ gần hết các lớp trên và cho truy cập thiết bị của host: chỉ dùng cho công cụ hạ tầng thật sự cần.

## 4. Secret

| Thời điểm | ❌ | ✅ |
|---|---|---|
| Build | `ARG NPM_TOKEN`, `COPY .npmrc` | `RUN --mount=type=secret` |
| Chạy (Compose) | `environment: PASSWORD=...` trong git | `secrets:` gắn vào `/run/secrets/` |
| Production | File `.env` nằm trên server, không kiểm soát | Secret manager của cloud, Vault, Kubernetes Secret có mã hoá |

Đã lỡ build secret vào image và push: **thu hồi và đổi secret ngay**. Xoá tag không đủ vì layer có thể đã bị kéo về. Chi tiết: [quản lý secret](../../04-backend/auth/14-secrets-management.md).

## 5. Chọn base image

| Loại | Ví dụ | Ưu | Nhược |
|---|---|---|---|
| Đầy đủ | `node:24` (~1.6 GB trên đĩa) | Có sẵn công cụ build | Rất lớn, nhiều CVE |
| Slim | `node:24-trixie-slim` | Cân bằng, glibc | Thiếu công cụ build |
| Alpine | `node:24-alpine` | Rất nhỏ | **musl**: native module có thể phải biên dịch lại, hành vi DNS/hiệu năng khác; Node coi musl là hỗ trợ mức experimental |
| Distroless | `gcr.io/distroless/nodejs24-debian13` | Không shell, không package manager | Khó debug |
| Hardened | **Docker Hardened Images** (`dhi.io/...`) | Tối giản, non-root, có SBOM/provenance, vá nhanh | Phải đăng nhập registry riêng; bản FIPS/STIG và SLA vá là gói trả phí |
| `scratch` | binary Go/Rust tĩnh | Gần như rỗng | Tự copy CA certificates, timezone |

Docker Hardened Images có gói Community miễn phí (Apache 2.0).

Ghim digest để build lặp lại được, và để bot (Renovate, Dependabot) mở PR khi có digest mới:

```dockerfile
FROM node:24-trixie-slim@sha256:<digest-thật-của-bạn>
```

```bash
docker buildx imagetools inspect node:24-trixie-slim   # xem digest
```

## 6. Scan, SBOM, ký image

```mermaid
flowchart LR
    C["Code"] --> B["Build (SBOM + provenance)"]
    B --> S["Scan CVE"]
    S --> P["Push registry"]
    P --> G["Ký bằng cosign"]
    G --> D["Deploy: chỉ nhận image đã ký"]
```

```bash
docker scout cves ghcr.io/example/api:1.4.0      # hoặc: trivy image, grype

docker buildx build --sbom=true --provenance=mode=max \
  -t ghcr.io/example/api:1.4.0 --push .
docker buildx imagetools inspect ghcr.io/example/api:1.4.0 --format '{{ json .SBOM }}'

cosign sign ghcr.io/example/api@sha256:<digest>
cosign verify \
  --certificate-identity-regexp 'https://github.com/example/.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  ghcr.io/example/api@sha256:<digest>
```

- **SBOM**: danh sách thành phần trong image. **Provenance**: image được build từ đâu, bằng gì.
- **Docker Content Trust** (`DOCKER_CONTENT_TRUST=1`) đã bị gỡ khỏi CLI từ Docker 29; dùng Sigstore cosign hoặc Notation.
- Công cụ scan và GitHub Action cũng là chuỗi cung ứng: ghim chúng theo version/SHA.

## 7. Registry

```bash
echo "$REGISTRY_TOKEN" | docker login ghcr.io -u example-user --password-stdin
docker tag my-api:dev ghcr.io/example/api:1.4.0
docker push ghcr.io/example/api:1.4.0
docker pull ghcr.io/example/api@sha256:<digest>
```

Dùng `--password-stdin` và access token, không gõ `-p` (lộ trong history). Cấu hình credential helper để token không nằm dạng base64 trong `~/.docker/config.json`.

| Chiến lược tag | Ví dụ | Đánh giá |
|---|---|---|
| Commit SHA | `api:9f2c1ab` | Truy vết chính xác |
| SemVer | `api:1.4.0` | Dễ đọc, không nên ghi đè |
| Theo môi trường | `api:prod` | ❌ Không biết đang chạy gì, rollback khó |

Bật **tag immutability** nếu registry hỗ trợ (ECR, Harbor, Artifact Registry). Đặt lifecycle policy để dọn image cũ.

**Build một lần, chạy nhiều môi trường**: cùng một digest đi qua dev, staging, production; khác nhau ở cấu hình.

**Giới hạn pull của Docker Hub** (theo cửa sổ 6 giờ, tra 12/2026): chưa đăng nhập 100 lần mỗi IP, tài khoản Personal 200, gói Pro/Team/Business không giới hạn (vẫn có chặn lạm dụng). CI nên đăng nhập hoặc dùng registry mirror, nếu không sẽ gặp lỗi `429`.

Registry ở `localhost` kèm cấu hình `insecure-registries`: từ Docker 29.10, khi đã khai `insecure-registries` thì địa chỉ loopback không còn tự được coi là insecure.

## 8. Lỗi thường gặp

❌ `-v /var/run/docker.sock:/var/run/docker.sock` cho một app web "để tiện".
✅ Không cấp; nếu CI cần build image thì dùng builder rootless hoặc dịch vụ build riêng.

❌ `--privileged` để hết lỗi permission.
✅ Tìm đúng capability hoặc sửa quyền file.

❌ `chmod -R 777`.
✅ `COPY --chown`, chỉ cho ghi đúng thư mục cần.

❌ Mở Docker API `tcp://0.0.0.0:2375`.
✅ Dùng SSH: `docker context create prod --docker "host=ssh://deploy@server.example.com"`.

❌ Scan một lần lúc build rồi quên.
✅ Scan định kỳ image đang chạy: CVE mới xuất hiện hằng ngày.

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao không chạy container bằng root?
> Khi có lỗ hổng cho phép thoát container, root trong container là root trên host (nếu không dùng user namespace). Non-root giảm thiệt hại.

> [!question]- Mount docker socket nguy hiểm thế nào?
> Cho container toàn quyền gọi Docker API, tức là tạo được container privileged mount toàn bộ host.

> [!question]- Làm sao biết image production đúng là do CI build?
> Ký image (cosign keyless), đính provenance, và chặn image không xác minh được bằng admission policy.

> [!question]- Tag và digest khác nhau thế nào?
> Tag là con trỏ có thể đổi. Digest là hash nội dung, không đổi.

> [!question]- Alpine hay slim?
> Slim (glibc) ít bất ngờ với native module. Alpine nhỏ hơn nhưng phải kiểm thử với musl. Quyết định theo đo đạc, không chỉ theo kích thước.

## Tham khảo

- [Docker Engine security](https://docs.docker.com/engine/security/)
- [Rootless mode](https://docs.docker.com/engine/security/rootless/)
- [Docker Hardened Images](https://docs.docker.com/dhi/)
- [Build attestations](https://docs.docker.com/build/metadata/attestations/)
- [Docker Hub usage and limits](https://docs.docker.com/docker-hub/usage/)
- [Sigstore cosign](https://docs.sigstore.dev/cosign/signing/overview/)
- [OWASP Docker Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html)

Bài trước: [Docker Compose](./04-compose.md) · Bài tiếp theo: [Node/NestJS và debug](./06-node-optimization-and-debugging.md)
