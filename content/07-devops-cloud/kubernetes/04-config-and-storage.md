---
title: "Kubernetes: ConfigMap, Secret và lưu trữ"
status: done
---

# Kubernetes: ConfigMap, Secret và lưu trữ

> [!summary] Tóm tắt 30 giây
> - **ConfigMap** cho cấu hình thường, **Secret** cho dữ liệu nhạy cảm; cả hai đưa vào Pod qua env hoặc file.
> - Secret mặc định chỉ **base64, không phải mã hoá**. Cần mã hoá etcd, RBAC chặt, hoặc secret manager ngoài.
> - Env **không tự cập nhật** khi ConfigMap đổi; file mount thì có (trễ một lúc, trừ `subPath`).
> - Dữ liệu bền: **PVC** xin, **StorageClass** cấp **PV** tự động qua **CSI**.

## Mục lục

- [1. ConfigMap](#1-configmap)
- [2. Secret](#2-secret)
- [3. Secret manager bên ngoài](#3-secret-manager-bên-ngoài)
- [4. Các loại volume](#4-các-loại-volume)
- [5. PV, PVC, StorageClass](#5-pv-pvc-storageclass)
- [6. Mở rộng và snapshot](#6-mở-rộng-và-snapshot)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. ConfigMap

```yaml
apiVersion: v1
kind: ConfigMap
metadata: { name: api-config, namespace: shop }
data:
  LOG_LEVEL: info
  FEATURE_CHECKOUT: "true"       # giá trị luôn là chuỗi
  app.yaml: |
    server:
      timeoutMs: 5000
---
apiVersion: v1
kind: Pod
metadata: { name: api-demo, namespace: shop }
spec:
  containers:
    - name: api
      image: ghcr.io/example/api:1.4.0
      envFrom:
        - configMapRef: { name: api-config }
      env:
        - name: POD_NAME                    # downward API
          valueFrom:
            fieldRef: { fieldPath: metadata.name }
      volumeMounts:
        - { name: cfg, mountPath: /app/config, readOnly: true }
  volumes:
    - name: cfg
      configMap:
        name: api-config
        items: [{ key: app.yaml, path: app.yaml }]
```

| Cách đưa vào | Tự cập nhật | Ghi chú |
|---|---|---|
| `env` / `envFrom` | Không, phải restart Pod | Đơn giản |
| Volume mount | Có, sau một khoảng trễ | App phải tự đọc lại file |
| Volume mount với `subPath` | Không | Bẫy hay gặp |

Giới hạn 1 MiB mỗi object. Để đổi config kích hoạt rollout: dùng Kustomize `configMapGenerator` (tên kèm hash) hoặc annotation checksum trong Helm. `immutable: true` chống sửa nhầm và giảm tải API server.

## 2. Secret

```yaml
apiVersion: v1
kind: Secret
metadata: { name: api-secret, namespace: shop }
type: Opaque
stringData:                       # viết chữ thường, API tự base64
  DATABASE_PASSWORD: change-me-not-a-real-password
```

```bash
echo -n 'change-me' | base64      # Y2hhbmdlLW1l  (ai cũng giải mã được)
```

| Type | Dùng cho |
|---|---|
| `Opaque` | Tuỳ ý |
| `kubernetes.io/tls` | `tls.crt`, `tls.key` |
| `kubernetes.io/dockerconfigjson` | Kéo image từ registry riêng (`imagePullSecrets`) |
| `kubernetes.io/service-account-token` | Token dài hạn kiểu cũ, hạn chế dùng |

Bảo vệ Secret:

- Bật **encryption at rest** cho etcd (tốt nhất dùng KMS). Dịch vụ managed thường có tuỳ chọn này.
- RBAC: quyền `get`/`list`/`watch` secrets rất mạnh. **Ai tạo được Pod trong namespace thì đọc được Secret của namespace đó**, dù không có quyền `get secret`.
- Ưu tiên mount dạng file hơn env (env dễ lọt log, crash dump).
- **Không commit** manifest Secret chứa giá trị thật.

## 3. Secret manager bên ngoài

| Cách | Cơ chế |
|---|---|
| **External Secrets Operator** | Đồng bộ từ AWS Secrets Manager, GCP, Azure, Vault thành Secret |
| **Secrets Store CSI Driver** | Mount secret thành file, có thể không tạo object Secret |
| **Vault Secrets Operator / Agent** | Tích hợp HashiCorp Vault |
| **Sealed Secrets**, **SOPS** | Mã hoá để lưu được trong git (GitOps) |

```mermaid
flowchart LR
    V[("Secret manager")] --> E["External Secrets Operator"]
    E --> S["Secret trong cluster"]
    S --> P["Pod"]
    W["Workload identity"] -.->|"không cần key tĩnh"| E
```

Trên cloud, cấp quyền cho Pod bằng **workload identity** (EKS Pod Identity hoặc IRSA, GKE Workload Identity, Azure Workload ID) thay vì nhét access key vào Secret. Xem thêm [quản lý secret](../../04-backend/auth/14-secrets-management.md).

## 4. Các loại volume

| Volume | Sống đến | Dùng cho |
|---|---|---|
| `emptyDir` | Pod bị xoá khỏi node (restart container không mất) | Cache tạm, chia file giữa container. `medium: Memory` là tmpfs, tính vào memory |
| `hostPath` | Theo node | Agent hệ thống. Rủi ro bảo mật cao, tránh cho app |
| `configMap`, `secret`, `downwardAPI`, `projected` | Theo object | Cấu hình, danh tính |
| `persistentVolumeClaim` | Theo PV | Dữ liệu bền |
| `image` | Theo Pod | Mount nội dung một OCI image chỉ đọc (stable từ 1.36), ví dụ model, dữ liệu tĩnh |
| `ephemeral` | Theo Pod | PVC tạm tạo cùng Pod |

`gitRepo` đã bị tắt vĩnh viễn từ 1.36; dùng init container hoặc `git-sync`.

## 5. PV, PVC, StorageClass

```mermaid
flowchart LR
    POD["Pod"] --> PVC["PersistentVolumeClaim (yêu cầu 20Gi)"]
    PVC --> PV["PersistentVolume"]
    SC["StorageClass"] -- "dynamic provisioning qua CSI" --> PV
    PV --> D[("Ổ đĩa thật")]
```

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata: { name: fast }
provisioner: ebs.csi.aws.com          # theo CSI driver của bạn
parameters: { type: gp3, encrypted: "true" }
reclaimPolicy: Retain
allowVolumeExpansion: true
volumeBindingMode: WaitForFirstConsumer
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata: { name: uploads, namespace: shop }
spec:
  storageClassName: fast
  accessModes: [ReadWriteOnce]
  resources:
    requests: { storage: 20Gi }
```

| Access mode | Nghĩa |
|---|---|
| `ReadWriteOnce` (RWO) | Ghi được từ **một node** (nhiều Pod trên node đó vẫn dùng được) |
| `ReadWriteOncePod` | Đúng một Pod |
| `ReadOnlyMany` | Nhiều node chỉ đọc |
| `ReadWriteMany` | Nhiều node đọc ghi (cần NFS, EFS, CephFS…) |

| `reclaimPolicy` | Khi xoá PVC |
|---|---|
| `Delete` (mặc định khi cấp động) | Xoá luôn ổ đĩa |
| `Retain` | Giữ ổ đĩa, xử lý tay |

`WaitForFirstConsumer` chờ Pod được xếp lịch mới tạo đĩa, tránh đĩa nằm khác zone với Pod. Đĩa khối (EBS và tương tự) gắn với một zone: node ở zone khác không mount được.

## 6. Mở rộng và snapshot

- Tăng dung lượng: sửa `spec.resources.requests.storage` của PVC (cần `allowVolumeExpansion`). **Không giảm được**.
- `VolumeSnapshot` chụp ổ đĩa (cần CSI driver và CRD snapshot). `VolumeGroupSnapshot` (stable 1.36) chụp nhất quán nhiều volume.
- `VolumeAttributesClass` cho đổi IOPS/throughput mà không tạo lại volume (nếu driver hỗ trợ).
- Snapshot **không thay** backup ở mức ứng dụng. Dùng Velero cho tài nguyên cluster và volume, và công cụ của database cho dữ liệu. Luôn thử restore.

## 7. Lỗi thường gặp

❌ Nghĩ base64 là mã hoá, commit Secret vào git.
✅ SOPS/Sealed Secrets hoặc External Secrets.

❌ Sửa ConfigMap rồi chờ app tự đổi trong khi dùng env.
✅ `kubectl rollout restart`, hoặc tên có hash.

❌ PVC `Pending` mãi.
✅ `kubectl describe pvc`: thiếu StorageClass mặc định, driver, hoặc đang chờ Pod (`WaitForFirstConsumer`).

❌ Deployment nhiều replica chung một PVC RWO.
✅ Object storage cho file upload, hoặc RWX, hoặc StatefulSet.

❌ Lưu file upload vào `emptyDir`.
✅ Object storage (S3…).

## 8. Câu hỏi phỏng vấn

> [!question]- Secret khác ConfigMap ở đâu?
> Khác về ý định và cách đối xử: RBAC riêng, mã hoá at rest tuỳ chọn, mount bằng tmpfs. Dữ liệu chỉ base64.

> [!question]- PV và PVC?
> PV là tài nguyên lưu trữ; PVC là yêu cầu của người dùng. Binding nối hai bên; StorageClass cho phép tạo PV tự động.

> [!question]- Pod chuyển node thì dữ liệu PVC đi theo không?
> Với network volume thì tháo và gắn lại được, trong cùng zone nếu là đĩa khối. Local volume thì Pod bị buộc vào node đó.

> [!question]- Làm sao xoay (rotate) secret?
> Cập nhật ở secret manager, đồng bộ xuống cluster, app đọc lại file hoặc rollout restart; hỗ trợ hai giá trị song song trong lúc chuyển.

## Tham khảo

- [ConfigMaps](https://kubernetes.io/docs/concepts/configuration/configmap/)
- [Secrets](https://kubernetes.io/docs/concepts/configuration/secret/) và [Good practices](https://kubernetes.io/docs/concepts/security/secrets-good-practices/)
- [Volumes](https://kubernetes.io/docs/concepts/storage/volumes/)
- [Persistent Volumes](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)
- [Encrypting data at rest](https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/)
- [External Secrets Operator](https://external-secrets.io/)

Bài trước: [Service và mạng](./03-services-and-networking.md) · Bài tiếp theo: [Probe, tài nguyên, autoscaling](./05-probes-resources-autoscaling.md)
