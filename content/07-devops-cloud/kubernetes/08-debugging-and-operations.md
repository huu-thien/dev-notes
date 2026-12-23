---
title: "Kubernetes: debug và vận hành"
status: done
---

# Kubernetes: debug và vận hành

> [!summary] Tóm tắt 30 giây
> - Trình tự: `get` → `describe` (đọc **Events**) → `logs --previous` → `exec`/`debug` → Service và mạng → node.
> - `Pending` là vấn đề xếp lịch; `ImagePullBackOff` là image; `CrashLoopBackOff` là app; `OOMKilled` là memory.
> - Quan sát: **Prometheus + Grafana** cho metrics, **Fluent Bit / OpenTelemetry** đẩy log tới Elasticsearch hoặc Loki.
> - Kubernetes Dashboard đã **archive (1/2026)**; thay bằng **Headlamp**, hoặc k9s.

## Mục lục

- [1. Quy trình](#1-quy-trình)
- [2. Bảng trạng thái lỗi](#2-bảng-trạng-thái-lỗi)
- [3. kubectl debug](#3-kubectl-debug)
- [4. Service không gọi được](#4-service-không-gọi-được)
- [5. Node và bảo trì](#5-node-và-bảo-trì)
- [6. Quan sát](#6-quan-sát)
- [7. Sao lưu và chi phí](#7-sao-lưu-và-chi-phí)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Quy trình

```mermaid
flowchart TD
    A["kubectl get pods"] --> B{"Trạng thái?"}
    B -- "Pending" --> C["describe: thiếu CPU/RAM, taint, PVC, quota"]
    B -- "ImagePullBackOff" --> D["Tên image, tag, quyền registry"]
    B -- "CrashLoopBackOff" --> E["logs --previous, exit code"]
    B -- "Running nhưng 0/1" --> F["readiness probe"]
    B -- "Running 1/1 nhưng lỗi" --> G["logs, Service, NetworkPolicy"]
```

```bash
kubectl get pods -n shop -o wide
kubectl describe pod <pod> -n shop            # phần Events cuối cùng rất quan trọng
kubectl events -n shop --for pod/<pod>
kubectl logs <pod> -n shop -c api --previous  # log của lần chạy đã chết
kubectl logs -n shop -l app=api --prefix --tail=100
kubectl get pod <pod> -n shop -o jsonpath='{.status.containerStatuses[0].lastState.terminated}'
kubectl get events -n shop --sort-by=.lastTimestamp
kubectl top pod -n shop --containers          # cần metrics-server
```

Event chỉ được giữ trong thời gian ngắn (mặc định khoảng 1 giờ): xem sớm, hoặc thu về hệ thống log.

## 2. Bảng trạng thái lỗi

| Trạng thái | Nguyên nhân hay gặp | Kiểm tra |
|---|---|---|
| `Pending` | Không node nào đủ request, taint, affinity, PVC chưa bind | `describe pod` |
| `ContainerCreating` lâu | Mount volume, thiếu Secret/ConfigMap, lỗi CNI | `describe pod` |
| `CreateContainerConfigError` | Key trong ConfigMap/Secret không tồn tại | Events |
| `ErrImagePull`, `ImagePullBackOff` | Sai tên/tag, thiếu `imagePullSecrets`, rate limit | Events |
| `CrashLoopBackOff` | App lỗi lúc khởi động, thiếu env, liveness sai | `logs --previous` |
| `OOMKilled` (137) | Vượt memory limit | `lastState`, đồ thị memory |
| `Error` 126/127 | Sai `command` hoặc file không chạy được | Image, manifest |
| `exec format error` | Sai kiến trúc CPU | Build multi-platform |
| `Evicted` | Node thiếu memory/đĩa | `describe node` |
| `Terminating` mãi | Finalizer, node mất liên lạc, volume kẹt | `-o yaml` xem `finalizers` |
| Rollout đứng | Pod mới không Ready, quota hết | `rollout status`, `describe deploy/rs` |

## 3. kubectl debug

Image distroless không có shell, `exec` không dùng được. **Ephemeral container** gắn thêm vào Pod đang chạy:

```bash
kubectl exec -it <pod> -n shop -- sh

kubectl debug -it <pod> -n shop --image=busybox:1.37 --target=api
# --target: chung process namespace với container api

kubectl debug <pod> -n shop -it --copy-to=<pod>-dbg \
  --container=api -- sh            # bản sao để thử lệnh khởi động khác

kubectl debug node/<node> -it --image=ubuntu:24.04
# filesystem của node nằm ở /host

kubectl port-forward svc/api 8080:80 -n shop
kubectl cp shop/<pod>:/tmp/heap.heapsnapshot ./heap.heapsnapshot
```

Debug node và ephemeral container là quyền mạnh: hạn chế bằng RBAC, dọn Pod debug sau khi xong.

## 4. Service không gọi được

```bash
kubectl get svc,endpointslices -n shop
kubectl get pods -n shop -l app=api --show-labels
kubectl run tmp --rm -it --restart=Never -n shop --image=busybox:1.37 -- sh
# trong đó: nslookup api ; wget -qO- http://api/health/live
```

Đi từ trong ra:

1. Trong chính Pod: app có nghe đúng port trên `0.0.0.0`?
2. Gọi IP Pod từ Pod khác.
3. Gọi Service: endpoint có trống không (selector, readiness)?
4. DNS: CoreDNS chạy không?
5. NetworkPolicy có chặn?
6. Gateway/Ingress: `kubectl describe httproute` xem condition `Accepted`, `ResolvedRefs`; log controller.

`502` thường là upstream từ chối hoặc đóng kết nối (keep-alive của app ngắn hơn của proxy); `503` là không có endpoint; `504` là upstream chậm.

## 5. Node và bảo trì

```bash
kubectl get nodes
kubectl describe node <node>          # conditions, allocatable, tài nguyên đã cấp
kubectl cordon <node>                 # không nhận Pod mới
kubectl drain <node> --ignore-daemonsets --delete-emptydir-data
kubectl uncordon <node>
```

`drain` tôn trọng [PDB](./05-probes-resources-autoscaling.md#6-poddisruptionbudget). `--delete-emptydir-data` **mất dữ liệu emptyDir**.

Node `NotReady`: kiểm kubelet, container runtime, đĩa, mạng, chứng chỉ. Từ 1.36 đọc được log kubelet qua API (node log query) mà không cần SSH.

Nâng cấp cluster: đọc release notes, kiểm API bị gỡ, nâng control plane trước, rồi từng node pool; kiểm cgroup v2 và phiên bản containerd được hỗ trợ.

## 6. Quan sát

| Trụ cột | Công cụ phổ biến |
|---|---|
| Metrics | **Prometheus** (thường qua kube-prometheus-stack), **Grafana**, kube-state-metrics, node-exporter |
| Alert | Alertmanager |
| Log | **Fluent Bit** hoặc Fluentd, OpenTelemetry Collector → Elasticsearch (xem bằng **Kibana**), OpenSearch, hoặc Loki |
| Trace | OpenTelemetry → Tempo, Jaeger |

Bộ **EFK** (Elasticsearch, Fluentd, Kibana) vẫn dùng được; agent mới thường chọn Fluent Bit hoặc OTel Collector vì nhẹ. App chỉ cần ghi JSON ra stdout.

```mermaid
flowchart LR
    P["Pod stdout"] --> F["DaemonSet: Fluent Bit / OTel"]
    F --> E[("Elasticsearch / Loki")]
    E --> K["Kibana / Grafana"]
    P2["/metrics"] --> PR["Prometheus"] --> G["Grafana"]
    PR --> AM["Alertmanager"]
```

Chi tiết phía ứng dụng: [metrics](../../04-backend/logging/06-metrics.md), [tracing](../../04-backend/logging/07-tracing-opentelemetry.md), [log tập trung](../../04-backend/logging/05-centralized-logging.md). Hạ tầng giám sát: [Monitoring](../monitoring/01-monitoring.md).

Cảnh báo tối thiểu: Pod restart liên tục, Pod Pending lâu, deployment thiếu replica, node NotReady, đĩa/PVC gần đầy, chứng chỉ sắp hết hạn, tỉ lệ lỗi và p99.

**Giao diện**: Headlamp (thuộc Kubernetes SIG UI), k9s, Lens. Đừng cài Dashboard cũ cho cluster mới.

## 7. Sao lưu và chi phí

- Sao lưu etcd (cluster tự quản), manifest trong git, volume bằng snapshot/Velero, database bằng công cụ riêng. **Thử restore định kỳ.**
- Chi phí: request quá tay làm node dư thừa. So request với mức dùng thật (VPA ở chế độ gợi ý, OpenCost), dùng autoscaler node, spot instance cho workload chịu gián đoạn.

## 8. Lỗi thường gặp

❌ `kubectl delete pod` rồi coi như đã sửa.
✅ Thu log, events, `describe` trước; tìm nguyên nhân.

❌ Đọc log container mới, không dùng `--previous`.
✅ `--previous` cho lần crash.

❌ `--force --grace-period=0` theo thói quen.
✅ Tìm finalizer/volume đang kẹt.

❌ Không giám sát gì cho tới khi khách báo.
✅ Metrics và alert từ ngày đầu.

## 9. Câu hỏi phỏng vấn

> [!question]- Pod CrashLoopBackOff, làm gì?
> `describe` lấy exit code và events, `logs --previous`, kiểm env/secret, probe, limit. Cần thì chạy bản sao với lệnh khác bằng `kubectl debug --copy-to`.

> [!question]- Pod Pending, nguyên nhân?
> Thiếu tài nguyên theo request, taint/affinity không khớp, PVC chưa bind, quota.

> [!question]- Service trả lỗi kết nối, kiểm gì?
> EndpointSlice có địa chỉ không, label và targetPort, readiness, NetworkPolicy, DNS.

> [!question]- Drain bị kẹt?
> Thường do PDB không cho phép đuổi, Pod không có controller, hoặc finalizer.

> [!question]- Monitoring K8s gồm gì?
> Metrics cluster và ứng dụng (Prometheus), log tập trung, trace, alert theo triệu chứng người dùng.

## Tham khảo

- [Debug Pods](https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/) và [Debug Services](https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/)
- [Debug running Pods](https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/)
- [Safely drain a node](https://kubernetes.io/docs/tasks/administer-cluster/safely-drain-node/)
- [From Dashboard to Headlamp](https://kubernetes.io/blog/2026/06/01/dashboard-to-headlamp/)
- [Prometheus](https://prometheus.io/docs/), [Fluent Bit](https://docs.fluentbit.io/)

Bài trước: [Helm và triển khai](./07-helm-and-deployment.md) · Bài tiếp theo: [Nginx](../nginx/01-nginx.md)
