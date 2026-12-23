---
title: "Service discovery và service mesh"
status: done
---

# Service discovery và service mesh

> [!summary] Tóm tắt 30 giây
> - Instance đến rồi đi, nên phải **tìm địa chỉ lúc chạy**. Trên Kubernetes, `Service` + DNS đã làm sẵn.
> - **Service mesh** đưa mTLS, retry, timeout, metric xuống tầng hạ tầng, không cần sửa code.
> - Hai kiểu data plane: **sidecar** (proxy cạnh mỗi pod) và **sidecarless/ambient** (proxy theo node).
> - Mesh không thay cho idempotency, saga hay thiết kế ranh giới.

## Mục lục

- [1. Service discovery](#1-service-discovery)
- [2. Trên Kubernetes](#2-trên-kubernetes)
- [3. Service mesh](#3-service-mesh)
- [4. Sidecar và ambient](#4-sidecar-và-ambient)
- [5. Cấu hình ví dụ](#5-cấu-hình-ví-dụ)
- [6. Có nên dùng mesh](#6-có-nên-dùng-mesh)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Service discovery

```mermaid
flowchart TB
    subgraph CS["Client-side"]
        C1["Client"] -- "1. hỏi" --> R1["Registry"]
        C1 -- "2. tự chọn instance" --> I1["instance A"]
    end
    subgraph SS["Server-side"]
        C2["Client"] --> LB["Load balancer hoặc proxy"]
        LB -- "biết danh sách từ registry" --> I2["instance B"]
    end
```

| | Client-side | Server-side |
|---|---|---|
| Ai chọn instance | Thư viện trong client | Proxy/LB |
| Ưu | Ít hop, thuật toán linh hoạt | Client đơn giản, đa ngôn ngữ |
| Nhược | Mỗi ngôn ngữ một thư viện | Thêm hop, LB phải HA |
| Ví dụ | gRPC xDS, Eureka + client | Kubernetes Service, cloud LB |

Registry (Consul, etcd, Eureka) cần health check và TTL, nếu không sẽ trả địa chỉ đã chết.

## 2. Trên Kubernetes

```ts
// Gọi service bằng tên DNS, không cần registry riêng
const base = process.env.PAYMENT_URL ?? 'http://payment.shop.svc.cluster.local';
const res = await fetch(`${base}/charges`, { signal: AbortSignal.timeout(2000) });
```

- `Service` ClusterIP cho một địa chỉ ổn định, chia **kết nối** tới các pod đã ready.
- `readinessProbe` quyết định pod có nhận traffic không.
- Headless Service trả IP từng pod cho client tự cân bằng.
- Kết nối sống lâu (HTTP/2, gRPC) không được chia lại theo request: cần proxy L7.
- DNS có cache: client giữ kết nối tới pod cũ cho tới khi đóng.

Khi tắt pod, có khoảng trễ giữa lúc bị gỡ khỏi endpoint và lúc nhận `SIGTERM`: cần graceful shutdown, xem [stateless và scaling](../../04-backend/general/03-stateless-scaling.md#4-health-check-và-graceful-shutdown).

## 3. Service mesh

Mesh gồm **data plane** (proxy chặn traffic) và **control plane** (phân phối cấu hình, cấp certificate).

| Khả năng | Ý nghĩa |
|---|---|
| mTLS tự động | Mã hoá và định danh workload |
| Authorization policy | Service nào được gọi service nào |
| Retry, timeout, circuit breaking | Cấu hình ngoài code |
| Traffic splitting | Canary, blue/green, mirroring |
| Telemetry | Metric và access log đồng nhất |

> [!note]
> Mesh sinh span ở proxy, nhưng muốn nối thành một trace thì ứng dụng vẫn phải **chuyển tiếp header trace context** (`traceparent`) từ request vào sang request ra.

## 4. Sidecar và ambient

```mermaid
flowchart LR
    subgraph Sidecar
        A["app A"] --> PA["proxy"] --> PB["proxy"] --> B["app B"]
    end
    subgraph Ambient
        C["app C"] --> Z1["ztunnel trên node"] --> W["waypoint (L7, tuỳ chọn)"] --> Z2["ztunnel trên node"] --> D["app D"]
    end
```

| | Sidecar | Ambient / sidecarless |
|---|---|---|
| Proxy | Một bên cạnh mỗi pod | Một trên mỗi node cho L4, thêm waypoint khi cần L7 |
| Tài nguyên | Tăng theo số pod | Thấp hơn |
| Nâng cấp | Restart pod | Ít đụng pod |
| Cô lập | Theo pod | Proxy L4 dùng chung trong node |
| Sản phẩm | Istio, Linkerd | Istio ambient, Cilium (eBPF + Envoy) |

Kubernetes 1.33 đưa **native sidecar container** (init container có `restartPolicy: Always`) lên stable, giải quyết thứ tự khởi động và việc Job không kết thúc vì sidecar.

Ghi chú về sản phẩm (tra lại trước khi chọn): Istio đang hỗ trợ 1.31 và 1.32. Linkerd vẫn Apache 2.0 nhưng dự án mã nguồn mở chỉ phát hành **edge release** từ 2024, bản stable do nhà cung cấp (Buoyant) phát hành.

## 5. Cấu hình ví dụ

Retry và timeout bằng Istio (minh hoạ, chưa chạy trên cluster):

```yaml
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata:
  name: payment
spec:
  hosts: [payment]
  http:
    - timeout: 2s
      retries:
        attempts: 2
        perTryTimeout: 800ms
        retryOn: connect-failure,refused-stream,503
      route:
        - destination: { host: payment }
```

Hai cạm bẫy: retry ở mesh **cộng** với retry trong code (3 × 3 = 9 lần gọi), và retry request không idempotent (`POST /charges`) gây trừ tiền hai lần.

## 6. Có nên dùng mesh

| Nên | Chưa cần |
|---|---|
| Yêu cầu mTLS và policy giữa nhiều service | Dưới chục service |
| Nhiều ngôn ngữ, muốn hành vi mạng đồng nhất | Một ngôn ngữ, thư viện chung là đủ |
| Cần canary và telemetry đồng nhất | Đội chưa vững Kubernetes |

Phương án nhẹ hơn: NetworkPolicy + thư viện client chung (timeout, retry) + OpenTelemetry.

## 7. Lỗi thường gặp

```text
❌ Hard-code IP của pod
✅ Dùng tên Service

❌ Liveness probe kiểm tra database → DB chậm thì cả đội pod bị restart
✅ Liveness chỉ kiểm tra chính process, phụ thuộc để ở readiness (cân nhắc kỹ)

❌ Bật retry ở client, gateway và mesh
✅ Chọn một tầng chịu trách nhiệm retry

❌ Cài mesh để "sửa" kiến trúc chuỗi gọi dài
✅ Sửa thiết kế
```

## 8. Câu hỏi phỏng vấn

> [!question]- Service discovery trên Kubernetes hoạt động ra sao?
> Controller duy trì EndpointSlice gồm IP các pod ready khớp selector. DNS trả ClusterIP, kube-proxy (hoặc eBPF) chuyển kết nối tới một pod trong danh sách.

> [!question]- Mesh giải quyết được gì và không giải quyết được gì?
> Được: mTLS, policy, metric, retry/timeout ở mạng. Không: nhất quán dữ liệu, idempotency, chống trùng, lỗi logic.

> [!question]- Vì sao gRPC bị lệch tải sau ClusterIP?
> Cân bằng ở tầng kết nối, mà gRPC ghép nhiều request trên một kết nối HTTP/2. Cần cân bằng L7 hoặc client-side.

## Tham khảo

- [Kubernetes Service](https://kubernetes.io/docs/concepts/services-networking/service/)
- [Kubernetes sidecar containers](https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/)
- [Istio ambient mode](https://istio.io/latest/docs/ambient/overview/)
- [Istio supported releases](https://istio.io/latest/docs/releases/supported-releases/)
- [Linkerd releases](https://linkerd.io/releases/)

Bài trước: [API gateway và BFF](./04-api-gateway-bff.md) · Bài sau: [Quản lý dữ liệu](./06-data-management.md)
