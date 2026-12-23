---
title: "Kubernetes: bảo mật và RBAC"
status: done
---

# Kubernetes: bảo mật và RBAC

> [!summary] Tóm tắt 30 giây
> - Mỗi request tới API đi qua **authentication → authorization (RBAC) → admission**.
> - RBAC: **Role/ClusterRole** liệt kê quyền, **RoleBinding/ClusterRoleBinding** gán cho user, group, ServiceAccount. Chỉ có cho phép, không có deny.
> - **PodSecurityPolicy đã bị gỡ (1.25)**; thay bằng **Pod Security Admission** với ba mức privileged, baseline, restricted.
> - Phòng thủ nhiều lớp: securityContext, NetworkPolicy, image tin cậy, audit.

## Mục lục

- [1. Luồng kiểm soát truy cập](#1-luồng-kiểm-soát-truy-cập)
- [2. ServiceAccount](#2-serviceaccount)
- [3. RBAC](#3-rbac)
- [4. securityContext](#4-securitycontext)
- [5. Pod Security Admission](#5-pod-security-admission)
- [6. Admission policy](#6-admission-policy)
- [7. Checklist](#7-checklist)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Luồng kiểm soát truy cập

```mermaid
flowchart LR
    R["Request"] --> A["Authentication: bạn là ai"]
    A --> Z["Authorization: được làm gì (RBAC)"]
    Z --> M["Mutating admission"]
    M --> S["Kiểm schema"]
    S --> V["Validating admission"]
    V --> E[("etcd")]
```

- **User** (con người) không phải object trong K8s: đến từ chứng chỉ, OIDC, IAM của cloud.
- **ServiceAccount** là danh tính cho workload trong cluster.

## 2. ServiceAccount

Mỗi namespace có SA `default`. Token hiện hành là **token ngắn hạn, gắn với Pod**, được kubelet tự xoay (projected volume); từ 1.24 không còn tự tạo Secret token dài hạn.

```yaml
apiVersion: v1
kind: ServiceAccount
metadata: { name: api, namespace: shop }
automountServiceAccountToken: false     # app không gọi K8s API thì đừng mount
```

```bash
kubectl create token api -n shop --duration=10m
```

Quyền trên cloud: dùng workload identity gắn với ServiceAccount, không lưu access key.

## 3. RBAC

| Object | Phạm vi |
|---|---|
| `Role` | Quyền trong một namespace |
| `ClusterRole` | Quyền toàn cluster, hoặc khuôn dùng lại cho nhiều namespace |
| `RoleBinding` | Gán Role/ClusterRole trong **một namespace** |
| `ClusterRoleBinding` | Gán ClusterRole trên **toàn cluster** |

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata: { name: deployer, namespace: shop }
rules:
  - apiGroups: ["apps"]
    resources: ["deployments"]
    verbs: ["get", "list", "watch", "create", "update", "patch"]
  - apiGroups: [""]                       # core group
    resources: ["pods", "pods/log"]
    verbs: ["get", "list", "watch"]
  - apiGroups: [""]
    resources: ["configmaps"]
    resourceNames: ["api-config"]
    verbs: ["get", "update"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata: { name: ci-deployer, namespace: shop }
subjects:
  - kind: ServiceAccount
    name: ci
    namespace: cicd
  - kind: Group
    name: shop-developers
    apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: Role
  name: deployer
  apiGroup: rbac.authorization.k8s.io
```

```bash
kubectl auth can-i update deployments -n shop --as=system:serviceaccount:cicd:ci
kubectl auth can-i --list -n shop
kubectl auth whoami
```

Quyền nguy hiểm, cấp rất dè dặt:

| Quyền | Vì sao |
|---|---|
| `*` trên `*`, ClusterRole `cluster-admin` | Toàn quyền |
| Tạo Pod/Deployment | Mount Secret, chạy với SA khác trong namespace |
| `get`/`list` secrets | Đọc mọi mật khẩu, token |
| `pods/exec`, `pods/ephemeralcontainers` | Vào bên trong workload |
| `escalate`, `bind`, `impersonate` | Tự nâng quyền |
| `nodes/proxy` | Gọi thẳng kubelet; 1.36 có quyền chi tiết hơn để thay cho giám sát |

## 4. securityContext

```yaml
apiVersion: v1
kind: Pod
metadata: { name: hardened }
spec:
  hostUsers: false                 # user namespace: root trong container không phải root trên node
  automountServiceAccountToken: false
  securityContext:
    runAsNonRoot: true
    runAsUser: 1000
    fsGroup: 1000
    seccompProfile: { type: RuntimeDefault }
  containers:
    - name: api
      image: ghcr.io/example/api:1.4.0
      securityContext:
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities: { drop: ["ALL"] }
      volumeMounts: [{ name: tmp, mountPath: /tmp }]
  volumes:
    - { name: tmp, emptyDir: {} }
```

`hostUsers: false` (user namespaces, stable 1.36) cần kernel và runtime hỗ trợ. Tránh `privileged`, `hostNetwork`, `hostPID`, `hostPath`.

## 5. Pod Security Admission

PSP deprecated ở 1.21 và **gỡ ở 1.25**. Cơ chế thay thế bật bằng label trên namespace:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: shop
  labels:
    pod-security.kubernetes.io/enforce: restricted
    pod-security.kubernetes.io/warn: restricted
    pod-security.kubernetes.io/audit: restricted
```

| Mức | Nội dung |
|---|---|
| `privileged` | Không hạn chế |
| `baseline` | Chặn các cách leo quyền đã biết (privileged, host namespace…) |
| `restricted` | Thêm: non-root, `allowPrivilegeEscalation: false`, drop ALL capability, seccomp, hạn chế loại volume |

Lộ trình an toàn: bật `warn` và `audit` trước, sửa workload, rồi mới `enforce`.

## 6. Admission policy

Luật riêng ("image phải từ registry công ty", "bắt buộc có resource requests"):

- **ValidatingAdmissionPolicy** (stable 1.30) và **MutatingAdmissionPolicy** (stable 1.36): viết bằng CEL, chạy ngay trong API server.
- **Kyverno**, **OPA Gatekeeper**: nhiều tính năng hơn (kiểm chữ ký image, sinh tài nguyên).

```yaml
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicy
metadata: { name: require-registry }
spec:
  failurePolicy: Fail
  matchConstraints:
    resourceRules:
      - apiGroups: ["apps"]
        apiVersions: ["v1"]
        operations: ["CREATE", "UPDATE"]
        resources: ["deployments"]
  validations:
    - expression: "object.spec.template.spec.containers.all(c, c.image.startsWith('ghcr.io/example/'))"
      message: "Image phải đến từ ghcr.io/example/"
---
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicyBinding
metadata: { name: require-registry }
spec:
  policyName: require-registry
  validationActions: [Deny]
  matchResources:
    namespaceSelector:
      matchLabels: { kubernetes.io/metadata.name: shop }
```

Ví dụ trên chỉ kiểm `containers` của Deployment; luật thật cần bao cả `initContainers` và các loại workload khác.

## 7. Checklist

- [ ] Đăng nhập người dùng qua SSO/OIDC, không dùng chung kubeconfig admin.
- [ ] RBAC tối thiểu; rà `cluster-admin` định kỳ.
- [ ] Pod Security `restricted` cho namespace ứng dụng.
- [ ] NetworkPolicy default-deny ([bài 03](./03-services-and-networking.md#7-networkpolicy)).
- [ ] Secret mã hoá at rest ([bài 04](./04-config-and-storage.md#2-secret)).
- [ ] Image được scan, ký, ghim digest ([Docker security](../docker/05-security-and-registry.md#6-scan-sbom-ký-image)).
- [ ] API server không mở công khai; bật audit log.
- [ ] Nâng cấp đúng hạn, gỡ thành phần đã ngừng hỗ trợ.

## 8. Lỗi thường gặp

❌ Cấp `cluster-admin` cho CI.
✅ Role theo namespace, đúng verb cần.

❌ Dùng SA `default` rồi gán quyền cho nó.
✅ Mỗi ứng dụng một SA.

❌ Vẫn viết `PodSecurityPolicy` theo tài liệu cũ.
✅ Pod Security Admission.

❌ Nghĩ namespace là ranh giới bảo mật cứng.
✅ Kết hợp RBAC, NetworkPolicy, Pod Security; multi-tenant không tin cậy thì tách node hoặc cluster.

## 9. Câu hỏi phỏng vấn

> [!question]- Role khác ClusterRole?
> Role giới hạn một namespace; ClusterRole định nghĩa quyền toàn cluster hoặc dùng lại được. RoleBinding tới ClusterRole chỉ cấp trong namespace của binding.

> [!question]- Làm sao biết một SA có quyền gì?
> `kubectl auth can-i --list --as=system:serviceaccount:ns:name`.

> [!question]- Thay PSP bằng gì?
> Pod Security Admission cho ba mức chuẩn; ValidatingAdmissionPolicy, Kyverno hoặc Gatekeeper cho luật riêng.

> [!question]- Attacker chiếm được một Pod, hạn chế lan rộng thế nào?
> Không mount token thừa, RBAC tối thiểu, NetworkPolicy, non-root và không capability, filesystem chỉ đọc, giám sát bất thường.

## Tham khảo

- [Controlling access](https://kubernetes.io/docs/concepts/security/controlling-access/)
- [RBAC](https://kubernetes.io/docs/reference/access-authn-authz/rbac/) và [Good practices](https://kubernetes.io/docs/concepts/security/rbac-good-practices/)
- [Pod Security Standards](https://kubernetes.io/docs/concepts/security/pod-security-standards/)
- [User namespaces](https://kubernetes.io/docs/concepts/workloads/pods/user-namespaces/)
- [ValidatingAdmissionPolicy](https://kubernetes.io/docs/reference/access-authn-authz/validating-admission-policy/)

Bài trước: [Probe và autoscaling](./05-probes-resources-autoscaling.md) · Bài tiếp theo: [Helm và triển khai](./07-helm-and-deployment.md)
