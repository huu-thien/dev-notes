---
title: "GitLab CI/CD"
status: done
---

# GitLab CI/CD

> [!summary] Tóm tắt 30 giây
> - Pipeline khai trong `.gitlab-ci.yml`: **job** thuộc **stage**, chạy bởi **GitLab Runner**.
> - Job cùng stage chạy song song; `needs` tạo DAG để không phải chờ cả stage.
> - Điều kiện chạy dùng `rules` (thay cho `only`/`except`); `workflow:rules` quyết định có tạo pipeline không.
> - Tái sử dụng bằng `include`, `extends` và **CI/CD component** có `inputs`.
> - Bản hiện hành là dòng **GitLab 19**.

## Mục lục

- [1. Mô hình](#1-mô-hình)
- [2. Pipeline hoàn chỉnh](#2-pipeline-hoàn-chỉnh)
- [3. Từ khoá quan trọng](#3-từ-khoá-quan-trọng)
- [4. Tái sử dụng](#4-tái-sử-dụng)
- [5. Biến, secret và OIDC](#5-biến-secret-và-oidc)
- [6. So với GitHub Actions](#6-so-với-github-actions)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

> [!note]
> Cấu hình viết theo tài liệu GitLab, **chưa chạy thử**. Dùng CI Lint hoặc pipeline editor để kiểm trên instance của bạn.

## 1. Mô hình

```mermaid
flowchart LR
    subgraph test
        L["lint"]
        U["unit"]
    end
    subgraph build
        B["build-image"]
    end
    subgraph deploy
        S["staging"]
        P["production (manual)"]
    end
    L --> B
    U --> B
    B --> S --> P
```

| Executor của runner | Đặc điểm |
|---|---|
| Docker | Mỗi job một container sạch, phổ biến nhất |
| Kubernetes | Mỗi job một pod |
| Shell | Chạy thẳng trên máy: không cô lập |
| Instance / Docker Autoscaler | Tự co giãn máy ảo |

## 2. Pipeline hoàn chỉnh

```yaml
# .gitlab-ci.yml
stages: [test, build, deploy]

workflow:
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
    - if: $CI_COMMIT_TAG
  auto_cancel:
    on_new_commit: interruptible

default:
  image: node:24
  interruptible: true

.node:
  cache:
    key:
      files: [package-lock.json]
    paths: [.npm/]
  before_script:
    - npm ci --cache .npm --prefer-offline

lint:
  extends: .node
  stage: test
  script: [npm run lint]

unit:
  extends: .node
  stage: test
  services:
    - name: postgres:18-alpine
      alias: db
  variables:
    POSTGRES_PASSWORD: test-only
    DATABASE_URL: postgres://postgres:test-only@db:5432/postgres
  script: [npm test -- --coverage]
  coverage: '/All files[^|]*\|[^|]*\s+([\d.]+)/'
  artifacts:
    when: always
    expire_in: 1 week
    reports:
      junit: junit.xml

build-image:
  stage: build
  image: docker:29
  services: [docker:29-dind]
  needs: [lint, unit]
  script:
    - echo "$CI_REGISTRY_PASSWORD" | docker login -u "$CI_REGISTRY_USER" --password-stdin "$CI_REGISTRY"
    - docker build -t "$CI_REGISTRY_IMAGE:$CI_COMMIT_SHA" .
    - docker push "$CI_REGISTRY_IMAGE:$CI_COMMIT_SHA"
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH

deploy-staging:
  stage: deploy
  needs: [build-image]
  interruptible: false
  resource_group: staging
  environment:
    name: staging
    url: https://staging.example.com
  script: [./scripts/deploy.sh staging "$CI_COMMIT_SHA"]
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH

deploy-production:
  extends: deploy-staging
  needs: [deploy-staging]
  resource_group: production
  environment:
    name: production
    url: https://example.com
  script: [./scripts/deploy.sh production "$CI_COMMIT_SHA"]
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
      when: manual
```

`docker:dind` cần runner bật `privileged`, là rủi ro lớn. Cân nhắc BuildKit rootless, Buildah, hoặc runner dùng một lần dành riêng.

## 3. Từ khoá quan trọng

| Từ khoá | Ý nghĩa |
|---|---|
| `rules` | Danh sách điều kiện, **khớp cái đầu tiên** thì dừng; không khớp thì job không tồn tại |
| `needs` | Chạy ngay khi job được nêu xong, và chỉ tải artifact của chúng |
| `artifacts` | File giữ lại và chuyển cho job sau |
| `cache` | Tăng tốc, không đảm bảo có |
| `environment` | Gắn deploy, lịch sử, rollback trên UI |
| `resource_group` | Chỉ một job cùng nhóm chạy tại một thời điểm |
| `interruptible` | Cho phép hủy khi có commit mới |
| `retry`, `timeout`, `allow_failure` | Điều khiển lỗi |
| `parallel:matrix` | Nhân job theo biến |

```yaml
integration:
  parallel:
    matrix:
      - NODE: ["22", "24"]
  image: node:$NODE
  script: [npm ci, npm run test:integration]
  retry:
    max: 2
    when: [runner_system_failure, stuck_or_timeout_failure]
```

Chỉ retry lỗi hạ tầng, không retry test đỏ.

## 4. Tái sử dụng

```yaml
include:
  - local: ci/lint.yml
  - project: platform/ci-templates
    ref: 1f4c0d2a9e5b7c3d8a6f0b1e2c4d5a7f9e8b6c01   # ghim commit
    file: deploy.yml
  - component: $CI_SERVER_FQDN/platform/components/node-test@2.1.0
    inputs:
      node_version: "24"
```

Định nghĩa component:

```yaml
# templates/node-test.yml
spec:
  inputs:
    node_version: { default: "24" }
    stage: { default: test }
---
node-test:
  stage: $[[ inputs.stage ]]
  image: node:$[[ inputs.node_version ]]
  script: [npm ci, npm test]
```

`include` từ `remote` hoặc project người khác là chạy code của họ với biến của bạn: ghim phiên bản, dùng `include:integrity` cho URL.

## 5. Biến, secret và OIDC

| Thiết lập của biến | Tác dụng |
|---|---|
| Protected | Chỉ có trên branch/tag được bảo vệ |
| Masked | Che trong log (không chống được việc cố ý in biến đổi) |
| Masked and hidden | Không xem lại được trên UI |
| File | Ghi giá trị ra file, biến chứa đường dẫn |

```yaml
deploy:
  id_tokens:
    CLOUD_TOKEN:
      aud: https://sts.example.com
  script:
    - ./scripts/exchange-token.sh "$CLOUD_TOKEN"
```

`id_tokens` phát JWT ngắn hạn để đổi lấy credential cloud hoặc Vault; trust policy ràng theo `sub`, `project_path`, `ref_protected`.

Pipeline của merge request từ fork không nhận biến protected. Đừng chạy pipeline của fork trong project cha khi chưa đọc diff.

## 6. So với GitHub Actions

| | GitLab CI | GitHub Actions |
|---|---|---|
| File | `.gitlab-ci.yml` + include | Nhiều file trong `.github/workflows/` |
| Thứ tự | `stages`, `needs` | `needs` |
| Điều kiện | `rules` | `on`, `if` |
| Tái sử dụng | include, component | action, reusable workflow |
| Khoá deploy | `resource_group` | `concurrency` |
| Phê duyệt | Protected environment, `when: manual` | Environment reviewers |

## 7. Lỗi thường gặp

❌ Pipeline chạy đôi (branch và merge request).

✅ Đặt `workflow:rules`.

❌ Trộn `only/except` với `rules` trong một job (không hợp lệ).

✅ Chỉ dùng `rules`.

❌ Dùng `cache` để đưa bản build sang job deploy.

✅ Dùng `artifacts` hoặc registry.

❌ `when: manual` cho production nhưng ai push được cũng bấm được.

✅ Protected environment với danh sách người duyệt.

❌ Deploy không có `resource_group`, job cũ hơn chạy sau đè job mới.

✅ Thêm `resource_group` và bật chặn deployment lỗi thời.

## 8. Câu hỏi phỏng vấn

> [!question]- `stages` và `needs` khác gì?
> Stage là rào chắn theo tầng; `needs` là phụ thuộc trực tiếp, cho phép job chạy sớm hơn.

> [!question]- `cache` và `artifacts`?
> Cache để tăng tốc giữa các pipeline, có thể mất. Artifact là đầu ra của job, được lưu và truyền cho job sau.

> [!question]- Bảo vệ secret production?
> Biến protected theo environment, protected branch, runner riêng cho production, OIDC thay key tĩnh.

## Tham khảo

- [CI/CD YAML reference](https://docs.gitlab.com/ci/yaml/)
- [CI/CD components](https://docs.gitlab.com/ci/components/)
- [OpenID Connect với id_tokens](https://docs.gitlab.com/ci/secrets/id_token_authentication/)
- [Pipeline security](https://docs.gitlab.com/ci/pipeline_security/)
- [GitLab Runner executors](https://docs.gitlab.com/runner/executors/)
- [GitLab releases](https://docs.gitlab.com/releases/)

---

← Bài trước: [GitHub Actions](02-github-actions.md) | Bài sau: [Bảo mật supply chain trong CI/CD](04-supply-chain-security.md) →
