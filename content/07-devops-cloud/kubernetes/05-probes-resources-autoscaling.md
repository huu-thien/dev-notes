---
title: "Kubernetes: probe, tài nguyên và autoscaling"
status: done
---

# Kubernetes: probe, tài nguyên và autoscaling

> [!summary] Tóm tắt 30 giây
> - **startupProbe** cho app khởi động chậm, **readinessProbe** quyết định nhận traffic, **livenessProbe** quyết định restart.
> - **requests** dùng để xếp lịch, **limits** là trần: vượt CPU bị throttle, vượt memory bị OOM kill.
> - **HPA** tăng số Pod, **VPA** chỉnh request của Pod, **Cluster Autoscaler/Karpenter** thêm node.
> - **PDB** bảo vệ số Pod tối thiểu khi drain node.

## Mục lục

- [1. Ba loại probe](#1-ba-loại-probe)
- [2. Requests và limits](#2-requests-và-limits)
- [3. QoS và eviction](#3-qos-và-eviction)
- [4. In-place resize](#4-in-place-resize)
- [5. Autoscaling](#5-autoscaling)
- [6. PodDisruptionBudget](#6-poddisruptionbudget)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Ba loại probe

| Probe | Câu hỏi | Thất bại thì |
|---|---|---|
| `startupProbe` | Đã khởi động xong chưa? | Restart container. Trong lúc nó chạy, hai probe kia tạm ngưng |
| `readinessProbe` | Nhận traffic được chưa? | Gỡ khỏi Service, **không** restart |
| `livenessProbe` | Có bị treo không? | Restart container |

Cách kiểm: `httpGet`, `tcpSocket`, `exec`, `grpc`. Kubernetes **bỏ qua** `HEALTHCHECK` trong Dockerfile.

| Trường | Mặc định |
|---|---|
| `initialDelaySeconds` | 0 |
| `periodSeconds` | 10 |
| `timeoutSeconds` | 1 |
| `failureThreshold` | 3 |
| `successThreshold` | 1 |

```yaml
apiVersion: v1
kind: Pod
metadata: { name: probes-demo }
spec:
  containers:
    - name: api
      image: ghcr.io/example/api:1.4.0
      ports: [{ name: http, containerPort: 3000 }]
      startupProbe:                       # cho tối đa 30 × 2 = 60s để khởi động
        httpGet: { path: /health/live, port: http }
        periodSeconds: 2
        failureThreshold: 30
      readinessProbe:
        httpGet: { path: /health/ready, port: http }
        periodSeconds: 5
        timeoutSeconds: 2
      livenessProbe:
        httpGet: { path: /health/live, port: http }
        periodSeconds: 10
        timeoutSeconds: 2
```

```mermaid
stateDiagram-v2
    [*] --> Starting
    Starting --> Ready : startup OK rồi readiness OK
    Ready --> NotReady : readiness fail
    NotReady --> Ready : readiness OK
    Ready --> Restart : liveness fail
    Starting --> Restart : startup hết failureThreshold
    Restart --> Starting
```

Nguyên tắc:

- `liveness` chỉ kiểm **chính process**. Gọi database trong liveness thì database chập chờn làm mọi Pod restart cùng lúc.
- `readiness` được kiểm phụ thuộc **thiết yếu**, nhưng nhớ: phụ thuộc chung hỏng sẽ làm tất cả Pod NotReady cùng lúc.
- Không chắc thì đừng đặt liveness; liveness sai gây hại hơn không có.

Code health check: [NestJS terminus](../../04-backend/nestjs/18-performance-and-deployment.md#6-health-check).

## 2. Requests và limits

```yaml
resources:
  requests: { cpu: 200m, memory: 256Mi }
  limits:   { memory: 512Mi }
```

| Đơn vị | Nghĩa |
|---|---|
| `1` CPU / `1000m` | Một core |
| `256Mi` | 256 × 1024² byte (khác `256M` = 256 × 10⁶) |

| | CPU | Memory |
|---|---|---|
| Request | Bảo đảm tỷ lệ chia khi tranh chấp, dùng xếp lịch | Dùng xếp lịch, ảnh hưởng thứ tự eviction |
| Vượt limit | **Throttle**: chậm, không chết | **OOMKilled** |

Khuyến nghị thực tế: đặt request theo mức dùng đo được (p90 đến p95); đặt memory limit; với service nhạy độ trễ thường **không đặt CPU limit** để tận dụng CPU rảnh (trừ khi cần công bằng hoặc dự đoán được, ví dụ multi-tenant).

Node.js: đặt `--max-old-space-size-percentage` để heap nằm dưới limit ([chi tiết](../docker/06-node-optimization-and-debugging.md#4-memory-và-cpu-trong-container)).

Ngoài mức container, **Pod-level resources** (stable 1.38) cho đặt một ngân sách chung cho cả Pod qua `spec.resources`.

## 3. QoS và eviction

| QoS class | Điều kiện | Bị đuổi |
|---|---|---|
| `Guaranteed` | Mọi container có CPU và memory, request = limit | Sau cùng |
| `Burstable` | Có ít nhất một request hoặc limit | Giữa |
| `BestEffort` | Không đặt gì | Trước tiên |

Node thiếu memory hoặc đĩa thì kubelet **evict** Pod (xét mức vượt request và priority). Khác với OOM kill của kernel khi một container vượt limit của chính nó.

## 4. In-place resize

Từ 1.35 (stable), đổi CPU/memory của Pod đang chạy **không cần tạo lại**:

```yaml
containers:
  - name: api
    image: ghcr.io/example/api:1.4.0
    resources:
      requests: { cpu: 200m, memory: 256Mi }
      limits: { memory: 512Mi }
    resizePolicy:
      - { resourceName: cpu, restartPolicy: NotRequired }
      - { resourceName: memory, restartPolicy: RestartContainer }
```

```bash
kubectl patch pod api-abc --subresource resize --type merge -p \
  '{"spec":{"containers":[{"name":"api","resources":{"requests":{"cpu":"500m"}}}]}}'
```

Sửa trực tiếp Pod của Deployment chỉ có tác dụng đến khi Pod được tạo lại; thay đổi lâu dài phải sửa template.

## 5. Autoscaling

```mermaid
flowchart LR
    M["Metrics (metrics-server, custom, external)"] --> H["HPA: số Pod"]
    M --> V["VPA: request mỗi Pod"]
    H --> D["Deployment"]
    D -- "Pod Pending vì thiếu chỗ" --> CA["Cluster Autoscaler / Karpenter: số node"]
```

### HPA

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: { name: api, namespace: shop }
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: api }
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target: { type: Utilization, averageUtilization: 70 }
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
        - { type: Percent, value: 50, periodSeconds: 60 }
```

Công thức:

```text
desiredReplicas = ceil(currentReplicas × currentMetric / targetMetric)
```

Ví dụ 4 Pod, CPU trung bình 90%, mục tiêu 60%: `ceil(4 × 90/60) = 6`.

- Cần **metrics-server** cho CPU/memory; metric riêng cần adapter.
- Utilization tính theo **request**: không đặt request thì HPA theo CPU không hoạt động.
- Vòng kiểm mặc định 15s; dung sai 10% (từ 1.37 chỉnh được theo từng HPA bằng `behavior.scaleUp/scaleDown.tolerance`); cửa sổ ổn định khi giảm 300s.
- `ContainerResource` cho phép bỏ qua sidecar khi tính.
- **Scale về 0** (`minReplicas: 0`) là beta bật mặc định từ 1.37, chỉ với metric `Object` hoặc `External`.
- Deployment có HPA thì **bỏ `replicas`** trong manifest, tránh mỗi lần apply lại đè số Pod.

**KEDA** scale theo sự kiện (độ dài queue, Kafka lag, cron) và scale về 0, hợp cho worker.

### VPA

Cài riêng. Theo dõi mức dùng rồi gợi ý hoặc áp request mới. Chế độ `Off` (chỉ gợi ý, an toàn để bắt đầu), `Initial`, `Recreate`, `InPlaceOrRecreate` (dùng in-place resize, cần bản VPA mới). Không cho VPA và HPA cùng điều khiển theo CPU/memory của một workload.

### Node autoscaling

| | Cluster Autoscaler | Karpenter |
|---|---|---|
| Cách làm | Tăng giảm node group định sẵn | Tạo node đúng cỡ theo Pod đang chờ |
| Linh hoạt loại máy | Theo group | Cao |

Cả hai phản ứng với **Pod Pending**, không phải % CPU của node. Node mới mất vài chục giây đến vài phút.

## 6. PodDisruptionBudget

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata: { name: api, namespace: shop }
spec:
  maxUnavailable: 1
  unhealthyPodEvictionPolicy: AlwaysAllow
  selector:
    matchLabels: { app: api }
```

PDB chỉ chặn **gián đoạn tự nguyện** qua eviction API (drain node, nâng cấp, autoscaler thu hẹp). Không chặn node chết, OOM, hay rolling update của Deployment (cái đó do `maxUnavailable` của Deployment).

`minAvailable` bằng đúng số replica, hoặc `maxUnavailable: 0`, làm `kubectl drain` **kẹt vĩnh viễn**. `AlwaysAllow` cho phép đuổi Pod đang hỏng sẵn để không kẹt.

## 7. Lỗi thường gặp

❌ Liveness và readiness giống hệt, gọi database.
✅ Tách hai endpoint.

❌ Liveness với `initialDelaySeconds` đoán mò cho app chậm: restart vòng lặp.
✅ `startupProbe`.

❌ Không đặt requests: node quá tải, HPA không chạy.
✅ Đo và đặt.

❌ `memory` request nhỏ hơn nhiều mức dùng thật.
✅ Request gần mức dùng ổn định.

❌ HPA theo CPU cho worker chờ I/O (CPU thấp dù queue dài).
✅ Scale theo độ dài queue hoặc lag (KEDA).

❌ Tin rằng autoscaling cứu được spike tức thời.
✅ Giữ dư năng lực, đặt `minReplicas` đủ.

## 8. Câu hỏi phỏng vấn

> [!question]- Khác nhau giữa ba probe?
> Startup bảo vệ lúc khởi động, readiness điều khiển traffic, liveness điều khiển restart.

> [!question]- Requests khác limits?
> Request là phần bảo đảm và cơ sở xếp lịch; limit là trần thực thi bằng cgroup.

> [!question]- HPA không scale dù CPU cao?
> Kiểm metrics-server, request có đặt chưa, `kubectl describe hpa` xem event, đã chạm `maxReplicas`, tỷ lệ còn trong dung sai.

> [!question]- Pod OOMKilled thì làm gì?
> Xem mức dùng theo thời gian để phân biệt rò rỉ với đặt limit thấp; tăng limit chỉ là giảm đau nếu rò rỉ.

> [!question]- PDB có bảo vệ khi node hỏng đột ngột không?
> Không. Cần nhiều replica trải qua nhiều node/zone.

## Tham khảo

- [Liveness, Readiness, Startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/)
- [Resource management](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)
- [Resize CPU and memory](https://kubernetes.io/docs/tasks/configure-pod-container/resize-container-resources/)
- [Horizontal Pod Autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/)
- [HPA scale to zero (1.37)](https://kubernetes.io/blog/2026/09/02/kubernetes-v1-37-hpa-scale-to-zero-beta/)
- [Disruptions và PDB](https://kubernetes.io/docs/concepts/workloads/pods/disruptions/)
- [KEDA](https://keda.sh/), [Karpenter](https://karpenter.sh/)

Bài trước: [Config và storage](./04-config-and-storage.md) · Bài tiếp theo: [Bảo mật và RBAC](./06-security-and-rbac.md)
