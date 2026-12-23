---
title: "Kubernetes: Pod và workload"
status: done
---

# Kubernetes: Pod và workload

> [!summary] Tóm tắt 30 giây
> - **Pod** là đơn vị triển khai nhỏ nhất: một hay vài container chung IP và volume, luôn nằm cùng một node.
> - **Deployment** cho app stateless, **StatefulSet** khi cần danh tính và ổ đĩa riêng, **DaemonSet** mỗi node một bản, **Job/CronJob** cho việc chạy xong là thôi.
> - Rolling update điều khiển bằng `maxSurge` và `maxUnavailable`.
> - Xếp Pod bằng affinity, taint/toleration, topology spread.

## Mục lục

- [1. Pod](#1-pod)
- [2. Vòng đời Pod](#2-vòng-đời-pod)
- [3. Init và sidecar container](#3-init-và-sidecar-container)
- [4. Chọn workload](#4-chọn-workload)
- [5. Deployment và ReplicaSet](#5-deployment-và-replicaset)
- [6. StatefulSet](#6-statefulset)
- [7. DaemonSet](#7-daemonset)
- [8. Job và CronJob](#8-job-và-cronjob)
- [9. Xếp lịch Pod](#9-xếp-lịch-pod)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Pod

Các container trong một Pod:

- Chung **network namespace**: một IP, gọi nhau qua `localhost`, không trùng port.
- Chung **IPC** và có thể chung **volume**.
- **Không** tự chung filesystem hay bộ nhớ; muốn chia sẻ file phải mount cùng volume.
- Được xếp lịch cùng node, sống chết cùng Pod.

Pod là thứ **dùng một lần**: không được "di chuyển", chỉ bị xoá và tạo mới (tên, IP mới).

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: demo
spec:
  containers:
    - name: app
      image: ghcr.io/example/api:1.4.0
      ports: [{ containerPort: 3000 }]
```

`command` trong manifest ghi đè `ENTRYPOINT`, `args` ghi đè `CMD`.

## 2. Vòng đời Pod

| Phase | Nghĩa |
|---|---|
| `Pending` | Đã nhận, đang chờ xếp lịch hoặc kéo image |
| `Running` | Đã gán node, có container đang chạy |
| `Succeeded` / `Failed` | Mọi container đã kết thúc |
| `Unknown` | Không lấy được trạng thái (thường do mất liên lạc node) |

`CrashLoopBackOff` không phải phase mà là trạng thái chờ của container: cứ crash là kubelet khởi động lại với thời gian chờ tăng dần.

`restartPolicy`: `Always` (mặc định, bắt buộc với Deployment), `OnFailure`, `Never` (cho Job).

### Kết thúc Pod

```mermaid
sequenceDiagram
    participant A as apiserver
    participant E as EndpointSlice
    participant K as kubelet
    participant C as container
    A->>K: Pod chuyển Terminating
    A->>E: đánh dấu endpoint không ready (song song)
    K->>C: preStop hook
    K->>C: SIGTERM
    C-->>K: thoát
    Note over K,C: quá terminationGracePeriodSeconds (mặc định 30s) thì SIGKILL
```

Việc gỡ endpoint và gửi `SIGTERM` chạy **song song**, nên trong vài giây đầu traffic vẫn có thể tới. Vì vậy thường thêm:

```yaml
spec:
  terminationGracePeriodSeconds: 45
  containers:
    - name: api
      image: ghcr.io/example/api:1.4.0
      lifecycle:
        preStop:
          sleep: { seconds: 5 }
```

Thời gian `preStop` tính vào grace period. Ứng dụng vẫn phải xử lý `SIGTERM` ([graceful shutdown](../docker/06-node-optimization-and-debugging.md#3-pid-1-và-graceful-shutdown)).

## 3. Init và sidecar container

- **Init container** chạy tuần tự, phải thành công hết rồi container chính mới chạy.
- **Sidecar** (stable từ 1.33) là init container có `restartPolicy: Always`: khởi động trước app, chạy suốt đời Pod, tắt sau app, và không làm Job treo.

```yaml
apiVersion: v1
kind: Pod
metadata: { name: with-sidecar }
spec:
  initContainers:
    - name: wait-db
      image: busybox:1.37
      command: ["sh", "-c", "until nc -z db 5432; do sleep 2; done"]
    - name: log-shipper
      image: fluent/fluent-bit:4.0
      restartPolicy: Always
      volumeMounts: [{ name: logs, mountPath: /var/log/app }]
  containers:
    - name: app
      image: ghcr.io/example/api:1.4.0
      volumeMounts: [{ name: logs, mountPath: /var/log/app }]
  volumes:
    - name: logs
      emptyDir: {}
```

Cần gỡ lỗi Pod đang chạy thì dùng **ephemeral container** ([bài 08](./08-debugging-and-operations.md#3-kubectl-debug)).

## 4. Chọn workload

| Workload | Dùng cho | Danh tính Pod | Ổ đĩa |
|---|---|---|---|
| **Deployment** | API, web, worker stateless | Ngẫu nhiên, thay thế được | Thường không |
| **StatefulSet** | Database, broker, cluster cần thành viên cố định | `name-0`, `name-1` | Mỗi Pod một PVC |
| **DaemonSet** | Agent log, metrics, CNI | Mỗi node một Pod | Thường hostPath |
| **Job** | Migration, xử lý batch | Chạy đến khi xong | Tuỳ |
| **CronJob** | Việc định kỳ | Tạo Job theo lịch | Tuỳ |

## 5. Deployment và ReplicaSet

**ReplicaSet** giữ đúng số Pod. **Deployment** quản lý các ReplicaSet để rollout và rollback; bạn hầu như không tạo ReplicaSet trực tiếp.

```mermaid
flowchart LR
    D["Deployment"] --> R2["ReplicaSet v2 (3 Pod)"]
    D -.-> R1["ReplicaSet v1 (0 Pod, giữ để rollback)"]
    R2 --> P1["Pod"]
    R2 --> P2["Pod"]
    R2 --> P3["Pod"]
```

Ví dụ hoàn chỉnh cho production:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  namespace: shop
spec:
  replicas: 3
  revisionHistoryLimit: 5
  selector:
    matchLabels: { app: api }
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  template:
    metadata:
      labels: { app: api }
    spec:
      serviceAccountName: api
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        runAsUser: 1000
        seccompProfile: { type: RuntimeDefault }
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: kubernetes.io/hostname
          whenUnsatisfiable: ScheduleAnyway
          labelSelector:
            matchLabels: { app: api }
      containers:
        - name: api
          image: ghcr.io/example/api:1.4.0
          ports: [{ name: http, containerPort: 3000 }]
          envFrom:
            - configMapRef: { name: api-config }
            - secretRef: { name: api-secret }
          resources:
            requests: { cpu: 200m, memory: 256Mi }
            limits: { memory: 512Mi }
          startupProbe:
            httpGet: { path: /health/live, port: http }
            periodSeconds: 2
            failureThreshold: 30
          readinessProbe:
            httpGet: { path: /health/ready, port: http }
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /health/live, port: http }
            periodSeconds: 10
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: { drop: ["ALL"] }
          volumeMounts: [{ name: tmp, mountPath: /tmp }]
      volumes:
        - name: tmp
          emptyDir: {}
```

| Tham số | Ý nghĩa |
|---|---|
| `maxSurge` | Được tạo dư bao nhiêu Pod khi update (mặc định 25%) |
| `maxUnavailable` | Được thiếu bao nhiêu Pod (mặc định 25%) |
| `type: Recreate` | Xoá hết rồi tạo mới, có downtime, dùng khi hai phiên bản không chạy chung được |

```bash
kubectl rollout status deploy/api -n shop
kubectl rollout history deploy/api -n shop
kubectl rollout undo deploy/api -n shop --to-revision=3
kubectl rollout restart deploy/api -n shop
kubectl scale deploy/api --replicas=5 -n shop
```

Rollout chỉ kích hoạt khi **pod template** đổi. Đổi ConfigMap không tự restart Pod. `kubectl rollout undo` không đảo ngược migration database.

## 6. StatefulSet

```yaml
apiVersion: v1
kind: Service
metadata: { name: pg }
spec:
  clusterIP: None          # headless: DNS cho từng Pod
  selector: { app: pg }
  ports: [{ port: 5432 }]
---
apiVersion: apps/v1
kind: StatefulSet
metadata: { name: pg }
spec:
  serviceName: pg
  replicas: 3
  selector:
    matchLabels: { app: pg }
  template:
    metadata:
      labels: { app: pg }
    spec:
      containers:
        - name: postgres
          image: postgres:18-alpine
          env:
            - name: POSTGRES_PASSWORD
              valueFrom:
                secretKeyRef: { name: pg-secret, key: password }
          volumeMounts: [{ name: data, mountPath: /var/lib/postgresql }]
  volumeClaimTemplates:
    - metadata: { name: data }
      spec:
        accessModes: [ReadWriteOnce]
        resources: { requests: { storage: 20Gi } }
```

- Pod có tên và DNS ổn định: `pg-0.pg.shop.svc.cluster.local`.
- Tạo, cập nhật theo thứ tự (0, 1, 2), giảm theo thứ tự ngược.
- PVC **không bị xoá** khi scale down (mặc định).

> [!warning]
> Ví dụ trên tạo **3 database độc lập**, không tự có replication hay failover. Database HA cần operator (CloudNativePG, …) hoặc dịch vụ managed.

## 7. DaemonSet

```yaml
apiVersion: apps/v1
kind: DaemonSet
metadata: { name: node-agent }
spec:
  selector:
    matchLabels: { app: node-agent }
  template:
    metadata:
      labels: { app: node-agent }
    spec:
      tolerations:
        - operator: Exists      # chạy cả trên node có taint
      containers:
        - name: agent
          image: prom/node-exporter:v1.10.2
```

## 8. Job và CronJob

```yaml
apiVersion: batch/v1
kind: Job
metadata: { name: db-migrate }
spec:
  backoffLimit: 3
  activeDeadlineSeconds: 600
  ttlSecondsAfterFinished: 3600
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: migrate
          image: ghcr.io/example/api:1.4.0
          command: ["node", "dist/migrate.js"]
---
apiVersion: batch/v1
kind: CronJob
metadata: { name: nightly-report }
spec:
  schedule: "30 1 * * *"
  timeZone: "Asia/Ho_Chi_Minh"
  concurrencyPolicy: Forbid
  startingDeadlineSeconds: 600
  successfulJobsHistoryLimit: 3
  failedJobsHistoryLimit: 3
  jobTemplate:
    spec:
      template:
        spec:
          restartPolicy: OnFailure
          containers:
            - name: report
              image: ghcr.io/example/api:1.4.0
              command: ["node", "dist/report.js"]
```

- `completions` và `parallelism` cho việc chia mảnh; `completionMode: Indexed` cấp số thứ tự cho từng Pod.
- CronJob có thể chạy **hai lần hoặc bỏ lỡ** trong tình huống lỗi: job phải **idempotent**.

## 9. Xếp lịch Pod

Scheduler dựa trên **requests**, không phải mức dùng thực tế.

| Cơ chế | Chiều | Dùng để |
|---|---|---|
| `nodeSelector` | Pod chọn node | Đơn giản, theo label |
| **Node affinity** | Pod chọn node | Bắt buộc (`required...`) hoặc ưu tiên (`preferred...`) |
| **Pod affinity / anti-affinity** | Theo Pod khác | Đặt gần cache, hoặc tách replica |
| **Taint và toleration** | Node đẩy Pod | Dành node cho GPU, cho team |
| **Topology spread** | Rải đều | Trải replica qua zone, node |
| **PriorityClass** | Ưu tiên | Pod quan trọng được giành chỗ (preemption) |

```yaml
apiVersion: v1
kind: Pod
metadata: { name: trainer }
spec:
  tolerations:
    - { key: gpu, operator: Equal, value: "true", effect: NoSchedule }
  affinity:
    nodeAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        nodeSelectorTerms:
          - matchExpressions:
              - { key: node-type, operator: In, values: [gpu] }
  containers:
    - name: t
      image: ghcr.io/example/trainer:1.0.0
```

Toleration chỉ **cho phép** Pod lên node có taint, không **kéo** Pod về đó; muốn dành riêng cần cả toleration và affinity. Effect: `NoSchedule`, `PreferNoSchedule`, `NoExecute` (đuổi Pod đang chạy).

Với GPU và thiết bị đặc biệt, **Dynamic Resource Allocation (DRA)** là cơ chế mới đã stable. Với job phân tán cần "tất cả hoặc không" (gang scheduling), Workload-aware scheduling đang ở beta trong 1.38.

## 10. Lỗi thường gặp

❌ `replicas: 1` cho service quan trọng.
✅ Tối thiểu 2, rải qua node/zone, kèm [PDB](./05-probes-resources-autoscaling.md#6-poddisruptionbudget).

❌ Selector trùng giữa hai Deployment.
✅ Label riêng; `selector` là bất biến sau khi tạo.

❌ Dùng Deployment cho database rồi chung một PVC.
✅ StatefulSet hoặc operator.

❌ Tag `latest`: rollback không biết về bản nào.
✅ Tag bất biến hoặc digest.

❌ Chạy migration trong init container của Deployment nhiều replica.
✅ Một Job riêng trong pipeline.

## 11. Câu hỏi phỏng vấn

> [!question]- Vì sao có Pod mà không chạy thẳng container?
> Để nhóm các container gắn chặt (app và sidecar) chung mạng, volume và vòng đời; đồng thời là đơn vị xếp lịch thống nhất.

> [!question]- Deployment khác StatefulSet?
> StatefulSet cho danh tính ổn định, thứ tự triển khai và PVC riêng từng Pod. Deployment coi các Pod như nhau.

> [!question]- `maxUnavailable: 0, maxSurge: 1` nghĩa là gì?
> Tạo thêm một Pod mới, chờ Ready rồi mới bỏ một Pod cũ. Không giảm năng lực phục vụ nhưng cần dư tài nguyên.

> [!question]- Xoá Pod đang Terminating mãi thì sao?
> Xem finalizer, volume đang tháo, node mất liên lạc. `--force --grace-period=0` chỉ xoá bản ghi API, container có thể vẫn chạy, rất nguy hiểm với StatefulSet.

> [!question]- Taint khác affinity?
> Taint đặt ở node để từ chối Pod; affinity đặt ở Pod để chọn node.

## Tham khảo

- [Pods](https://kubernetes.io/docs/concepts/workloads/pods/) và [Pod lifecycle](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)
- [Sidecar containers](https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/)
- [Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)
- [StatefulSets](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/)
- [CronJob](https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/)
- [Assigning Pods to Nodes](https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/)

Bài trước: [Kiến trúc](./01-k8s.md) · Bài tiếp theo: [Service, Ingress và Gateway API](./03-services-and-networking.md)
