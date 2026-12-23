---
title: "Bảo mật supply chain trong CI/CD"
status: done
---

# Bảo mật supply chain trong CI/CD

> [!summary] Tóm tắt 30 giây
> - Pipeline có quyền lên production, nên là mục tiêu tấn công: **dependency, action, runner, token, artifact**.
> - Giảm quyền, bỏ credential dài hạn (**OIDC**, **trusted publishing**), ghim phiên bản, cô lập code không tin cậy.
> - Tạo **SBOM** và **provenance**, ký artifact, và quan trọng nhất là **kiểm chứng trước khi deploy**.
> - **SLSA** (bản 1.2) là thang mức độ để đánh giá, có Build track và Source track.

## Mục lục

- [1. Các điểm tấn công](#1-các-điểm-tấn-công)
- [2. Dependency](#2-dependency)
- [3. Danh tính và quyền](#3-danh-tính-và-quyền)
- [4. SBOM, provenance, chữ ký](#4-sbom-provenance-chữ-ký)
- [5. SLSA](#5-slsa)
- [6. Checklist](#6-checklist)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Các điểm tấn công

```mermaid
flowchart LR
    D["Developer"] --> S["Source repo"]
    DEP["Dependency, action, base image"] --> B["Build trên runner"]
    S --> B
    B --> A["Registry"]
    A --> P["Production"]
    X1["Chiếm tài khoản"] -.-> D
    X2["Gói độc, typosquat, tag bị dời"] -.-> DEP
    X3["Script injection, đầu độc cache"] -.-> B
    X4["Thay artifact"] -.-> A
```

| Kiểu tấn công | Ví dụ | Giảm thiểu |
|---|---|---|
| Gói độc hại | Gói bị chiếm, `postinstall` đánh cắp token | Lockfile, chậm cập nhật vài ngày, tắt script |
| Typosquatting, dependency confusion | Tên gần giống, gói nội bộ bị công khai đè | Scope riêng, cấu hình registry rõ |
| Action bị đổi tag | Tag trỏ sang commit mới | Lockfile hoặc SHA |
| Pwn request | `pull_request_target` chạy code của fork | Không checkout code không tin cậy |
| Đánh cắp secret | Key dài hạn trong CI | OIDC |
| Runner bị nhiễm | Self-hosted dùng lại | Runner dùng một lần |

## 2. Dependency

```bash
npm ci                     # cài đúng lockfile, lỗi nếu lệch package.json
npm ci --ignore-scripts    # không chạy lifecycle script (kiểm tra gói nào cần build)
npm audit --omit=dev
npm audit signatures       # kiểm chữ ký registry và provenance
```

- Commit lockfile. Review diff lockfile như review code.
- Cập nhật tự động (Dependabot, Renovate) kèm **thời gian chờ** (cooldown): nhiều gói độc bị gỡ trong vài giờ hoặc ngày đầu.
- npm, pnpm bản mới có tuỳ chọn hạn chế script cài đặt và tuổi tối thiểu của gói; kiểm mặc định theo đúng phiên bản bạn dùng.
- Base image ghim theo digest: `FROM node:24-slim@sha256:...`, cập nhật bằng bot.

`npm audit` chỉ biết lỗ hổng **đã công bố**; không phát hiện mã độc mới.

## 3. Danh tính và quyền

| Cũ | Mới |
|---|---|
| Access key cloud trong secret | OIDC federation, token theo từng lần chạy |
| `NPM_TOKEN` để publish | **npm trusted publishing** |
| Token quyền `write-all` | `permissions` tối thiểu theo job |
| Một runner cho mọi việc | Tách runner build PR và runner deploy |

npm trusted publishing: cần npm CLI 11.5.1+ và Node 22.14+, hỗ trợ GitHub Actions, GitLab.com và CircleCI (runner của nhà cung cấp, chưa hỗ trợ self-hosted). Từ GitHub Actions và GitLab, **provenance được tạo tự động** khi repo và package công khai.

```yaml
# publish.yml
on:
  release:
    types: [published]
jobs:
  publish:
    runs-on: ubuntu-latest
    environment: npm
    permissions:
      contents: read
      id-token: write
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          registry-url: https://registry.npmjs.org
      - run: npm ci
      - run: npm publish
```

## 4. SBOM, provenance, chữ ký

| Thứ | Trả lời câu hỏi | Công cụ |
|---|---|---|
| **SBOM** (SPDX, CycloneDX) | Bên trong có gì? | Syft, `docker buildx build --sbom=true`, `npm sbom` |
| **Provenance** | Được build từ đâu, bởi ai, thế nào? | SLSA provenance, `actions/attest` |
| **Chữ ký** | Có đúng do ta phát hành và chưa bị sửa? | Sigstore `cosign`, Notation |
| **VEX** | CVE này có ảnh hưởng thật không? | OpenVEX |

```yaml
jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
      id-token: write
      attestations: write
    steps:
      - uses: actions/checkout@v7
      - uses: docker/setup-buildx-action@v4   # cần cho sbom, provenance
      - uses: docker/login-action@v4
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - id: build
        uses: docker/build-push-action@v7
        with:
          push: true
          tags: ghcr.io/example-org/app:${{ github.sha }}
          sbom: true
          provenance: mode=max
      - uses: actions/attest@v4
        with:
          subject-name: ghcr.io/example-org/app
          subject-digest: ${{ steps.build.outputs.digest }}
          push-to-registry: true
```

`actions/attest` đã gộp chức năng của `attest-build-provenance` và `attest-sbom`. Artifact attestation cho repo private cần gói phù hợp.

Kiểm chứng **trước khi deploy**:

```bash
gh attestation verify oci://ghcr.io/example-org/app@sha256:<digest> --repo example-org/app
cosign verify \
  --certificate-identity-regexp '^https://github.com/example-org/app/' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  ghcr.io/example-org/app@sha256:<digest>
```

Ký mà không ai kiểm thì không bảo vệ gì. Trong Kubernetes, ép bằng admission policy (Kyverno, Sigstore policy-controller).

## 5. SLSA

| Build level | Ý nghĩa |
|---|---|
| L0 | Không đảm bảo |
| L1 | Có provenance mô tả cách build |
| L2 | Build trên nền tảng hosted, provenance được ký |
| L3 | Build cô lập, khó bị can thiệp kể cả từ bên trong job |

Source track đánh giá cách quản lý mã nguồn (lịch sử, review). SLSA không chứng minh code không có lỗ hổng hay mã độc do chính tác giả viết.

## 6. Checklist

| Hạng mục | Tối thiểu |
|---|---|
| Nhánh chính | Bắt buộc review và status check, chặn force push |
| Đăng nhập | MFA chống phishing (passkey) |
| Secret | Secret scanning và push protection |
| Token CI | Read-only mặc định |
| Action/component | Ghim, có lockfile, danh sách được phép |
| Scan | SCA, SAST, image scan; quy định mức nào chặn merge |
| Artifact | Digest, SBOM, provenance, kiểm khi deploy |
| Ứng phó | Biết cách xoay mọi secret và truy gói nào đang chạy |

Khi lộ secret: **thu hồi và cấp mới trước**, xoá khỏi lịch sử Git sau. Coi như đã bị đọc.

## 7. Lỗi thường gặp

❌ Chặn merge vì mọi CVE, kể cả không có bản vá: cả đội học cách bỏ qua.

✅ Ngưỡng theo mức độ, khả năng khai thác, có ngoại lệ kèm hạn.

❌ `ARG NPM_TOKEN` trong Dockerfile: token nằm lại trong history.

✅ `RUN --mount=type=secret,id=npmrc,target=/root/.npmrc npm ci`.

❌ Cache chung giữa workflow từ PR và workflow release.

✅ Không dùng cache không tin cậy trong bản phát hành.

## 8. Câu hỏi phỏng vấn

> [!question]- SBOM khác provenance?
> SBOM liệt kê thành phần. Provenance mô tả quá trình tạo ra artifact.

> [!question]- Dependency bị phát hiện có mã độc, làm gì?
> Xác định bản đã cài và pipeline đã chạy (lockfile, SBOM, log), cô lập runner, xoay mọi secret runner đó chạm tới, ghim bản an toàn, rà dấu hiệu khai thác.

> [!question]- OIDC đã an toàn tuyệt đối chưa?
> Chưa. Code độc chạy **trong** job vẫn dùng được token trong thời gian sống. Cần trust policy hẹp, environment có duyệt và quyền tối thiểu.

## Tham khảo

- [SLSA specification](https://slsa.dev/spec/)
- [Sigstore](https://docs.sigstore.dev/)
- [GitHub artifact attestations](https://docs.github.com/en/actions/concepts/security/artifact-attestations)
- [npm trusted publishing](https://docs.npmjs.com/trusted-publishers)
- [OWASP Top 10 CI/CD Security Risks](https://owasp.org/www-project-top-10-ci-cd-security-risks/)
- [OpenSSF Scorecard](https://github.com/ossf/scorecard)

---

← Bài trước: [GitLab CI/CD](03-gitlab-ci.md) | Bài sau: [Phỏng vấn CI/CD: câu hỏi và tình huống](05-ci-cd-interview.md) →
