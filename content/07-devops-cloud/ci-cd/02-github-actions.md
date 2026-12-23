---
title: "GitHub Actions"
status: done
---

# GitHub Actions

> [!summary] Tóm tắt 30 giây
> - **Workflow** (YAML trong `.github/workflows/`) chạy theo **event**, gồm **job** chạy trên **runner**, job gồm **step**.
> - Job chạy song song và **không chung filesystem**; nối bằng `needs`, truyền bằng output hoặc artifact.
> - Khai `permissions` tối thiểu; lên cloud bằng **OIDC**, không lưu access key.
> - Ghim action bằng **lockfile** hoặc full commit SHA.
> - 2026: `checkout@v7` chặn checkout code fork trong `pull_request_target`; từ 02/12/2026 event này bị **chặn mặc định ở repo public**.

## Mục lục

- [1. Mô hình](#1-mô-hình)
- [2. Workflow CI hoàn chỉnh](#2-workflow-ci-hoàn-chỉnh)
- [3. Event và biểu thức](#3-event-và-biểu-thức)
- [4. Deploy với environment và OIDC](#4-deploy-với-environment-và-oidc)
- [5. Tái sử dụng](#5-tái-sử-dụng)
- [6. Ghim phiên bản action](#6-ghim-phiên-bản-action)
- [7. Giới hạn đáng nhớ](#7-giới-hạn-đáng-nhớ)
- [8. Debug](#8-debug)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

> [!note]
> Workflow trong bài viết theo tài liệu GitHub, **chưa chạy thử** trên repository.

## 1. Mô hình

```mermaid
flowchart TB
    E["Event: push, pull_request, schedule, workflow_dispatch"] --> W["Workflow run"]
    W --> J1["Job test (runner 1)"]
    W --> J2["Job lint (runner 2)"]
    J1 --> J3["Job deploy (needs: test, lint)"]
    J2 --> J3
    J3 --> S["Step: uses action hoặc run shell"]
```

| Khái niệm | Ghi chú |
|---|---|
| GitHub-hosted runner | Máy ảo mới cho mỗi job |
| Self-hosted runner | Máy của bạn: tự vá, tự cô lập; **đừng dùng cho repo public** |
| Action | Đơn vị tái sử dụng ở mức step (`uses:`) |
| Reusable workflow | Tái sử dụng cả job (`workflow_call`) |
| Composite action | Gom nhiều step thành một action |

## 2. Workflow CI hoàn chỉnh

```yaml
# .github/workflows/ci.yml
name: CI
on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    strategy:
      fail-fast: false
      matrix:
        node: [22, 24]
    services:
      postgres:
        image: postgres:18-alpine
        env:
          POSTGRES_PASSWORD: test-only
        ports: ['5432:5432']
        options: >-
          --health-cmd "pg_isready -U postgres"
          --health-interval 5s --health-retries 10
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: ${{ matrix.node }}
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm test -- --coverage
        env:
          DATABASE_URL: postgres://postgres:test-only@localhost:5432/postgres
      - uses: actions/upload-artifact@v7
        if: always()
        with:
          name: coverage-${{ matrix.node }}
          path: coverage/
          retention-days: 7
```

Ví dụ dùng tag cho dễ đọc. Khi dùng thật, khoá phiên bản theo [mục 6](#6-ghim-phiên-bản-action).

## 3. Event và biểu thức

| Event | Lưu ý |
|---|---|
| `push` | Lọc bằng `branches`, `tags`, `paths` |
| `pull_request` | Chạy trên merge ref; PR từ fork: token chỉ đọc, không có secret |
| `pull_request_target` | Chạy ngữ cảnh repo gốc (có secret): nguy hiểm, bị chặn mặc định ở repo public |
| `workflow_run` | Chạy sau workflow khác, cũng có quyền cao |
| `schedule` | Cron, mặc định UTC, đặt được `timezone`; tối thiểu 5 phút, có thể trễ khi tải cao |
| `workflow_dispatch` | Chạy tay, có `inputs` |

```yaml
    if: github.ref == 'refs/heads/main' && success()
    env:
      TITLE: ${{ github.event.pull_request.title }}
```

Hàm trạng thái: `success()` (mặc định), `failure()`, `cancelled()`, `always()`.

Truyền giá trị giữa step và job:

```yaml
jobs:
  build:
    runs-on: ubuntu-latest
    outputs:
      digest: ${{ steps.push.outputs.digest }}
    steps:
      - id: push
        run: echo "digest=sha256:abc123" >> "$GITHUB_OUTPUT"
  deploy:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - run: echo "$DIGEST"
        env:
          DIGEST: ${{ needs.build.outputs.digest }}
```

`set-output` và `set-env` cũ đã bị thay bằng file `$GITHUB_OUTPUT`, `$GITHUB_ENV`.

## 4. Deploy với environment và OIDC

```yaml
name: Deploy
on:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: production
      url: https://example.com
    concurrency:
      group: deploy-production
      cancel-in-progress: false
    permissions:
      contents: read
      id-token: write          # để xin OIDC token
    steps:
      - uses: actions/checkout@v7
      - uses: aws-actions/configure-aws-credentials@v6
        with:
          role-to-assume: arn:aws:iam::123456789012:role/example-deploy
          aws-region: ap-southeast-1
      - run: ./scripts/deploy.sh "$GITHUB_SHA"
```

**Environment** cho phép: người duyệt bắt buộc, giới hạn nhánh được deploy, thời gian chờ, secret riêng.

```mermaid
sequenceDiagram
    participant J as Job
    participant G as GitHub OIDC
    participant C as Cloud IAM
    J->>G: xin token (id-token: write)
    G-->>J: JWT có sub, aud, repo, environment
    J->>C: đổi JWT lấy credential tạm
    C->>C: kiểm trust policy theo sub và aud
    C-->>J: credential ngắn hạn
```

Trust policy phải ràng `sub` cụ thể, ví dụ `repo:ORG/REPO:environment:production`. Repo tạo, đổi tên hoặc chuyển owner sau 15/07/2026 dùng **immutable subject claim** kèm ID: `repo:ORG@ID/REPO@ID:...`. Policy phải khớp đúng định dạng repo đang phát.

## 5. Tái sử dụng

```yaml
# .github/workflows/deploy-reusable.yml
on:
  workflow_call:
    inputs:
      environment: { required: true, type: string }
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: ${{ inputs.environment }}
    steps:
      - run: echo "deploy ${{ inputs.environment }}"
```

```yaml
jobs:
  staging:
    uses: ./.github/workflows/deploy-reusable.yml
    with: { environment: staging }
```

## 6. Ghim phiên bản action

Tag có thể bị dời sang commit độc hại.

| Cách | Đặc điểm |
|---|---|
| `@v7` | Tiện, tin tưởng hoàn toàn chủ action |
| `@<full commit SHA>` | Bất biến cho action đó; dependency bên trong action composite chưa chắc được ghim |
| **Lockfile** `.github/workflows/actions.lock` (GA 10/2026) | Ghi commit cho cả dependency bắc cầu, tạo bằng extension `gh actions-lock`, không sửa tay |

Lockfile chỉ bao action ở mức step; **reusable workflow** ở mức job vẫn nên ghim bằng SHA. Tổ chức có thể bắt buộc bằng Actions policy. Kèm Dependabot/Renovate để cập nhật.

## 7. Giới hạn đáng nhớ

| Giới hạn | Giá trị |
|---|---|
| Thời gian một job | 6 giờ (GitHub-hosted), 5 ngày (self-hosted) |
| Một workflow run | 35 ngày, gồm cả thời gian chờ duyệt (duyệt chờ tối đa 30 ngày) |
| Matrix | 256 job |
| Cache mỗi repo | 10 GB mặc định |
| Job đồng thời (standard runner) | 20 Free, 40 Pro, 60 Team, 500 Enterprise |
| `concurrency` | Mặc định giữ 1 run chờ; `queue: max` cho tới 100 |

## 8. Debug

- Re-run với **debug logging**, hoặc đặt secret `ACTIONS_STEP_DEBUG=true`.
- `gh run list`, `gh run view <id> --log-failed`, `gh workflow run ci.yml`.
- `actionlint` kiểm cú pháp và biểu thức trước khi push.

## 9. Lỗi thường gặp

❌ Chèn dữ liệu người ngoài vào script (script injection):

```yaml
      - run: echo "${{ github.event.issue.title }}"
```

✅ Qua biến môi trường:

```yaml
      - run: echo "$TITLE"
        env:
          TITLE: ${{ github.event.issue.title }}
```

❌ `pull_request_target` + checkout head của PR rồi `npm ci`: người lạ chạy code với secret của bạn.

✅ Dùng `pull_request`; việc cần quyền ghi tách sang workflow khác, không chạy code của PR.

❌ Không khai `permissions`, không `timeout-minutes`.

✅ Khai rõ cả hai.

❌ `cancel-in-progress: true` cho deploy: hủy giữa chừng để lại trạng thái nửa vời.

## 10. Câu hỏi phỏng vấn

> [!question]- Hai job chia sẻ file thế nào?
> Upload/download artifact (hoặc đẩy lên registry). Cache không dùng cho việc này vì không đảm bảo tồn tại.

> [!question]- OIDC hơn secret access key ở đâu?
> Không có credential dài hạn để lộ, mỗi lần chạy nhận token ngắn hạn, quyền ràng theo repo/nhánh/environment.

> [!question]- Vì sao PR từ fork không đọc được secret?
> Vì code trong PR do người ngoài kiểm soát và sẽ được chạy trên runner.

## Tham khảo

- [Workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
- [Secure use reference](https://docs.github.com/en/actions/reference/security/secure-use)
- [OpenID Connect](https://docs.github.com/en/actions/reference/security/oidc)
- [Workflow dependency lockfiles](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles)
- [Actions limits](https://docs.github.com/en/actions/reference/limits)
- [pull_request_target blocked by default](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/)
- [actions/checkout releases](https://github.com/actions/checkout/releases)

---

← Bài trước: [CI/CD: khái niệm, pipeline và chiến lược deploy](01-ci-cd.md) | Bài sau: [GitLab CI/CD](03-gitlab-ci.md) →
