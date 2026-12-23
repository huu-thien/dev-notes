---
title: "Kubernetes: Helm, Kustomize và chiến lược triển khai"
status: done
---

# Kubernetes: Helm, Kustomize và chiến lược triển khai

> [!summary] Tóm tắt 30 giây
> - **Helm** đóng gói manifest thành **chart** có tham số; mỗi lần cài là một **release** có lịch sử và rollback.
> - **Helm 4** là dòng hiện hành (4.3.x); release mới mặc định dùng **server-side apply**. Helm 3 chỉ còn bản vá.
> - **Kustomize** (có sẵn trong `kubectl -k`) phủ lớp thay đổi lên YAML thuần, không template.
> - **GitOps** (Argo CD, Flux): git là nguồn sự thật, controller trong cluster tự kéo về.

## Mục lục

- [1. Helm](#1-helm)
- [2. Cấu trúc chart](#2-cấu-trúc-chart)
- [3. Lệnh Helm](#3-lệnh-helm)
- [4. Helm 3 sang Helm 4](#4-helm-3-sang-helm-4)
- [5. Kustomize](#5-kustomize)
- [6. CI/CD và GitOps](#6-cicd-và-gitops)
- [7. Chiến lược triển khai](#7-chiến-lược-triển-khai)
- [8. Database migration](#8-database-migration)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Helm

| Khái niệm | Nghĩa |
|---|---|
| **Chart** | Gói template + giá trị mặc định + metadata |
| **Values** | Tham số ghi đè theo môi trường |
| **Release** | Một lần cài chart vào cluster (lưu dạng Secret trong namespace) |
| **Repository / OCI registry** | Nơi phân phối chart |

```mermaid
flowchart LR
    C["Chart (templates)"] --> R["render"]
    V["values.yaml + values-prod.yaml"] --> R
    R --> M["Manifest"]
    M --> K["apiserver"]
    K --> H["Release revision 1, 2, 3"]
```

## 2. Cấu trúc chart

```text
shop-api/
├── Chart.yaml
├── values.yaml
├── values.schema.json     # kiểm giá trị đầu vào
├── templates/
│   ├── _helpers.tpl
│   ├── deployment.yaml
│   └── service.yaml
└── charts/                # dependency
```

```yaml
# Chart.yaml
apiVersion: v2
name: shop-api
version: 0.3.0          # phiên bản chart
appVersion: "1.4.0"     # phiên bản ứng dụng
```

```yaml
# values.yaml
replicaCount: 2
image:
  repository: ghcr.io/example/api
  tag: ""
resources:
  requests: { cpu: 200m, memory: 256Mi }
  limits: { memory: 512Mi }
```

```text
# templates/deployment.yaml (rút gọn)
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Release.Name }}-api
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels: { app: {{ .Release.Name }}-api }
  template:
    metadata:
      labels: { app: {{ .Release.Name }}-api }
      annotations:
        checksum/config: {{ toYaml .Values.config | sha256sum }}
    spec:
      containers:
        - name: api
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag | default .Chart.AppVersion }}"
          resources:
            {{- toYaml .Values.resources | nindent 12 }}
```

`chart apiVersion: v2` vẫn dùng được trên Helm 4.

## 3. Lệnh Helm

```bash
helm create shop-api
helm lint ./shop-api
helm template shop ./shop-api -f values-prod.yaml            # xem manifest, không cần cluster
helm upgrade --install shop ./shop-api -n shop --create-namespace \
  -f values-prod.yaml --set image.tag=1.4.0 \
  --rollback-on-failure --wait --timeout 5m
helm list -n shop
helm history shop -n shop
helm rollback shop 3 -n shop
helm uninstall shop -n shop

helm registry login ghcr.io
helm package ./shop-api
helm push shop-api-0.3.0.tgz oci://ghcr.io/example/charts
helm install shop oci://ghcr.io/example/charts/shop-api --version 0.3.0
```

Thứ tự ưu tiên giá trị: `values.yaml` < `-f` (file sau đè file trước) < `--set`.

## 4. Helm 3 sang Helm 4

| Thay đổi | Chi tiết |
|---|---|
| Server-side apply | Mặc định cho release **cài mới**; release cũ giữ cách apply trước đó khi upgrade, trừ khi truyền `--server-side` |
| Đổi tên flag | `--atomic` → `--rollback-on-failure`, `--force` → `--force-replace` (tên cũ còn chạy nhưng cảnh báo) |
| Post-renderer | Phải là **plugin**, không truyền thẳng file thực thi |
| Registry | `helm registry login` chỉ nhận domain |
| OCI | Cài chart theo digest, sai digest thì từ chối |

Helm 3 không còn bản minor mới, chỉ còn bản vá: lên kế hoạch chuyển và rà script CI. Server-side apply có thể báo **conflict** nếu HPA hay công cụ khác đang sở hữu cùng trường (ví dụ `replicas`).

Chart bên thứ ba: đọc manifest sinh ra, ghim version, kiểm quyền RBAC chart yêu cầu.

## 5. Kustomize

```text
k8s/
├── base/
│   ├── deployment.yaml
│   ├── service.yaml
│   └── kustomization.yaml
└── overlays/prod/
    └── kustomization.yaml
```

```yaml
# base/kustomization.yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources: [deployment.yaml, service.yaml]
---
# overlays/prod/kustomization.yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: shop
resources: [../../base]
images:
  - name: ghcr.io/example/api
    newTag: 1.4.0
replicas:
  - { name: api, count: 4 }
configMapGenerator:
  - name: api-config
    literals: [LOG_LEVEL=warn]
patches:
  - target: { kind: Deployment, name: api }
    patch: |-
      - op: add
        path: /spec/template/spec/containers/0/resources
        value: { requests: { cpu: 500m, memory: 512Mi } }
```

```bash
kubectl kustomize k8s/overlays/prod      # chỉ render
kubectl apply -k k8s/overlays/prod
```

`configMapGenerator` thêm hash vào tên và sửa tham chiếu, nên đổi config sẽ tự rollout.

| | Helm | Kustomize |
|---|---|---|
| Cách tuỳ biến | Template Go | Patch trên YAML thuần |
| Đóng gói, phân phối | Có | Không |
| Lịch sử, rollback | Có | Không (dựa vào git) |
| Hợp với | Phần mềm bên thứ ba, nhiều biến thể | Ứng dụng nội bộ, vài môi trường |

## 6. CI/CD và GitOps

```mermaid
flowchart LR
    D["Push code"] --> CI["CI: test, build image, scan, ký"]
    CI --> REG[("Registry")]
    CI --> GIT["Cập nhật tag trong repo manifest"]
    GIT --> AG["Argo CD / Flux trong cluster"]
    AG --> K["Cluster"]
```

| | Push (CI chạy `kubectl`/`helm`) | Pull (GitOps) |
|---|---|---|
| Quyền vào cluster | Nằm trên CI | Ở trong cluster |
| Phát hiện lệch (drift) | Không | Có, tự sửa được |
| Rollback | Chạy lại pipeline | `git revert` |
| Công cụ | GitHub Actions, GitLab CI, Jenkins, Tekton | Argo CD, Flux |

Tekton là pipeline chạy native trên Kubernetes. Chi tiết pipeline: [CI/CD](../ci-cd/01-ci-cd.md).

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata: { name: shop, namespace: argocd }
spec:
  project: default
  source:
    repoURL: https://github.com/example/shop-deploy.git
    targetRevision: main
    path: k8s/overlays/prod
  destination:
    server: https://kubernetes.default.svc
    namespace: shop
  syncPolicy:
    automated: { prune: true, selfHeal: true }
```

`prune: true` xoá tài nguyên không còn trong git: hiểu rõ trước khi bật.

## 7. Chiến lược triển khai

| Chiến lược | Cách làm | Rollback | Chi phí |
|---|---|---|---|
| **Rolling** | Thay dần (mặc định) | Rollout ngược | Thấp |
| **Recreate** | Tắt hết rồi bật | Như trên | Có downtime |
| **Blue/green** | Hai môi trường, đổi selector/route một lần | Tức thì | Gấp đôi tài nguyên |
| **Canary** | Cho một phần traffic vào bản mới, tăng dần | Nhanh | Cần định tuyến và metrics |

Canary đơn giản: trọng số trong [HTTPRoute](./03-services-and-networking.md#5-gateway-api). Tự động đánh giá metrics rồi promote/abort: **Argo Rollouts** hoặc **Flagger**. **Feature flag** tách việc deploy khỏi việc bật tính năng.

Zero downtime cần đủ: readiness probe đúng, `maxUnavailable` phù hợp, `preStop` và xử lý `SIGTERM`, phiên bản mới cũ chạy song song được.

## 8. Database migration

Dùng **expand/contract**:

1. **Expand**: thêm cột/bảng mới, tương thích với code cũ.
2. Deploy code ghi cả hai, backfill dữ liệu.
3. Code chỉ đọc cái mới.
4. **Contract**: xoá cái cũ ở lần phát hành sau.

Chạy migration bằng Job trước rollout (Helm hook `pre-upgrade`, Argo CD `PreSync`), idempotent, có khoá chống chạy song song.

## 9. Lỗi thường gặp

❌ `--set` mật khẩu thật trên dòng lệnh.
✅ External Secrets hoặc SOPS.

❌ Sửa tay resource do Helm/GitOps quản lý.
✅ Sửa values hoặc git.

❌ Không ghim version chart và image.
✅ Ghim cả hai.

❌ Upgrade thất bại để release kẹt `pending-upgrade`.
✅ `helm history` rồi `helm rollback`; dùng `--rollback-on-failure`.

❌ Coi `helm rollback` là hoàn tác cả dữ liệu.
✅ Migration phải tương thích ngược.

## 10. Câu hỏi phỏng vấn

> [!question]- Helm khác Kustomize?
> Helm là package manager dùng template và quản lý release. Kustomize chỉ biến đổi YAML bằng overlay.

> [!question]- GitOps là gì, lợi gì?
> Trạng thái mong muốn nằm trong git, agent trong cluster đồng bộ: có audit, rollback bằng git, không cần cấp quyền cluster cho CI.

> [!question]- Canary khác blue/green?
> Canary tăng dần tỷ lệ traffic và quan sát; blue/green chuyển toàn bộ một lần giữa hai môi trường đầy đủ.

> [!question]- Đảm bảo deploy không downtime?
> Nhiều replica, readiness, graceful shutdown, rolling có `maxUnavailable` hợp lý, migration tương thích ngược.

## Tham khảo

- [Helm docs](https://helm.sh/docs/) và [Helm 4 overview](https://helm.sh/docs/overview/)
- [Helm releases](https://github.com/helm/helm/releases)
- [Kustomize](https://kubernetes.io/docs/tasks/manage-kubernetes-objects/kustomization/)
- [Argo CD](https://argo-cd.readthedocs.io/), [Flux](https://fluxcd.io/), [Argo Rollouts](https://argoproj.github.io/rollouts/)

Bài trước: [Bảo mật và RBAC](./06-security-and-rbac.md) · Bài tiếp theo: [Debug và vận hành](./08-debugging-and-operations.md)
