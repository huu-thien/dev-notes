---
title: "Kubernetes: Service, Ingress, Gateway API và NetworkPolicy"
status: done
---

# Kubernetes: Service, Ingress, Gateway API và NetworkPolicy

> [!summary] Tóm tắt 30 giây
> - Mỗi Pod một IP, gọi nhau không cần NAT. IP Pod đổi liên tục nên dùng **Service** (IP ảo + DNS).
> - **ClusterIP** (nội bộ), **NodePort**, **LoadBalancer**, headless, ExternalName.
> - HTTP từ ngoài vào: **Gateway API** là hướng phát triển chính. **Ingress** API vẫn dùng được nhưng đã đóng băng.
> - **ingress-nginx (bản của cộng đồng Kubernetes) đã ngừng từ 3/2026**: không còn vá lỗi, phải chuyển đi.
> - Mặc định mọi Pod nói chuyện được với nhau; siết bằng **NetworkPolicy**.

## Mục lục

- [1. Mô hình mạng](#1-mô-hình-mạng)
- [2. Service](#2-service)
- [3. DNS](#3-dns)
- [4. Ingress](#4-ingress)
- [5. Gateway API](#5-gateway-api)
- [6. Rời ingress-nginx](#6-rời-ingress-nginx)
- [7. NetworkPolicy](#7-networkpolicy)
- [8. Service mesh](#8-service-mesh)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Mô hình mạng

Yêu cầu của Kubernetes: mỗi Pod có IP riêng; Pod gọi Pod trực tiếp qua IP, kể cả khác node. **CNI plugin** hiện thực điều này.

| CNI | Đặc điểm |
|---|---|
| **Cilium** | eBPF, NetworkPolicy tới tầng 7, thay được kube-proxy, quan sát bằng Hubble |
| **Calico** | NetworkPolicy mạnh, BGP, nhiều chế độ dataplane |
| **Flannel** | Đơn giản, **không** thực thi NetworkPolicy |
| CNI của cloud | Pod lấy IP từ VPC (ví dụ Amazon VPC CNI) |

(Weave Net, từng phổ biến, đã ngừng phát triển.)

## 2. Service

Service chọn Pod theo label; control plane ghi danh sách địa chỉ vào **EndpointSlice**; kube-proxy (hoặc CNI) cân bằng tải ở tầng 4 trên từng node. API `Endpoints` cũ đã deprecated từ 1.33.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: api
  namespace: shop
spec:
  type: ClusterIP
  selector: { app: api }
  ports:
    - name: http
      port: 80            # port của Service
      targetPort: http    # tên hoặc số port của container
```

```mermaid
flowchart LR
    C["Pod gọi api:80"] --> S["Service (ClusterIP ảo)"]
    S --> P1["Pod api 10.0.1.5:3000"]
    S --> P2["Pod api 10.0.2.7:3000"]
    S -.->|"chưa Ready: không nhận traffic"| P3["Pod api"]
```

| Type | Truy cập từ | Ghi chú |
|---|---|---|
| `ClusterIP` | Trong cluster | Mặc định |
| `NodePort` | `<IP node>:30000-32767` | Thử nghiệm, hoặc làm nền cho LB ngoài |
| `LoadBalancer` | Load balancer của cloud | Mỗi Service một LB, tốn tiền nếu lạm dụng |
| Headless (`clusterIP: None`) | DNS trả thẳng IP các Pod | StatefulSet, client tự cân bằng |
| `ExternalName` | CNAME ra tên ngoài | Không proxy |

Lưu ý:

- Cân bằng tải ở L4 theo **kết nối**: HTTP/2 và gRPC giữ một kết nối lâu nên dồn vào một Pod. Cần client-side load balancing, headless Service, hoặc proxy L7/mesh.
- `trafficDistribution: PreferClose` ưu tiên endpoint cùng zone, giảm chi phí liên zone.
- `externalTrafficPolicy: Local` giữ IP client, đổi lại phân tải có thể lệch.
- kube-proxy: chế độ **nftables** đã stable (1.33); **IPVS** deprecated từ 1.35 và có lịch gỡ bỏ, đừng chọn cho cluster mới.

## 3. DNS

```text
<service>.<namespace>.svc.cluster.local
```

- Cùng namespace: `http://api`.
- Khác namespace: `http://api.shop`.
- StatefulSet: `pg-0.pg.shop.svc.cluster.local`.

Pod mặc định có `ndots:5`, nên tên ngoài như `api.example.com` bị thử ghép hậu tố cluster trước. Gọi ra ngoài nhiều thì thêm dấu chấm cuối (`api.example.com.`) hoặc chỉnh `dnsConfig`.

## 4. Ingress

**Ingress** khai luật HTTP(S) theo host/path tới Service. Nó chỉ là khai báo; cần **Ingress controller** chạy trong cluster mới có tác dụng (Traefik, HAProxy, F5 NGINX Ingress Controller, controller của cloud…).

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop
  namespace: shop
spec:
  ingressClassName: traefik
  tls:
    - hosts: [shop.example.com]
      secretName: shop-tls
  rules:
    - host: shop.example.com
      http:
        paths:
          - path: /api
            pathType: Prefix
            backend:
              service: { name: api, port: { number: 80 } }
```

Ingress API **stable nhưng đóng băng**: không bị gỡ, không thêm tính năng. Hạn chế cũ: tính năng nâng cao (rewrite, canary, timeout) phải viết bằng **annotation riêng của từng controller**.

## 5. Gateway API

Bộ CRD chính thức (cài riêng, bản mới nhất dòng **v1.7**), tách vai trò rõ:

| Tài nguyên | Ai quản | Ý nghĩa |
|---|---|---|
| `GatewayClass` | Nhà cung cấp hạ tầng | Loại gateway, controller nào xử lý |
| `Gateway` | Đội platform | Điểm vào: listener, port, TLS |
| `HTTPRoute`, `GRPCRoute`, `TLSRoute`, `TCPRoute`, `UDPRoute` | Đội ứng dụng | Định tuyến tới Service |
| `ReferenceGrant` | Chủ namespace đích | Cho phép tham chiếu chéo namespace |

```mermaid
flowchart LR
    U["Client"] --> G["Gateway (listener 443)"]
    GC["GatewayClass"] -.-> G
    R["HTTPRoute"] -.-> G
    G --> S1["Service api"]
    G --> S2["Service api-canary"]
```

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata: { name: public, namespace: infra }
spec:
  gatewayClassName: example-class     # theo controller bạn cài
  listeners:
    - name: https
      protocol: HTTPS
      port: 443
      hostname: "*.example.com"
      tls:
        certificateRefs: [{ name: wildcard-tls }]
      allowedRoutes:
        namespaces:
          from: Selector
          selector:
            matchLabels: { gateway-access: "true" }
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata: { name: api, namespace: shop }
spec:
  parentRefs: [{ name: public, namespace: infra }]
  hostnames: [shop.example.com]
  rules:
    - matches:
        - path: { type: PathPrefix, value: /api }
      filters:
        - type: URLRewrite
          urlRewrite:
            path: { type: ReplacePrefixMatch, replacePrefixMatch: / }
      backendRefs:
        - { name: api, port: 80, weight: 90 }
        - { name: api-canary, port: 80, weight: 10 }
```

Canary theo trọng số, match theo header, redirect, rewrite, timeout là trường chuẩn, không còn phụ thuộc annotation. Controller phổ biến: Envoy Gateway, Istio, Cilium, Traefik, NGINX Gateway Fabric, kgateway và gateway controller của các cloud. Mức hỗ trợ tính năng khác nhau: xem bảng conformance.

| | Ingress | Gateway API |
|---|---|---|
| Trạng thái | Đóng băng | Đang phát triển |
| Giao thức | HTTP/HTTPS | HTTP, gRPC, TLS, TCP, UDP |
| Tính năng nâng cao | Annotation riêng | Trường chuẩn |
| Phân vai | Một đối tượng | Nhiều đối tượng, theo team |

## 6. Rời ingress-nginx

Dự án `kubernetes/ingress-nginx` được công bố ngừng ngày 11/2025 và kết thúc bảo trì **3/2026**: repo chỉ đọc, không còn bản vá bảo mật. Dự án kế nhiệm dự kiến InGate cũng dừng. Cluster đang dùng vẫn chạy, nhưng là **rủi ro bảo mật** với thành phần đứng ngay cửa vào.

Đừng nhầm với **F5 NGINX Ingress Controller** (`nginx/kubernetes-ingress`), sản phẩm khác, vẫn được duy trì.

```bash
# tìm xem cluster còn dùng không (chỉ đọc)
kubectl get pods -A -l app.kubernetes.io/name=ingress-nginx
kubectl get ingressclass
```

Lộ trình:

1. Liệt kê Ingress và **mọi annotation** `nginx.ingress.kubernetes.io/*` đang dùng.
2. Chọn đích: Gateway API (khuyến nghị) hoặc Ingress controller khác.
3. Chuyển đổi nháp bằng [`ingress2gateway`](https://github.com/kubernetes-sigs/ingress2gateway), đọc kỹ cảnh báo về trường không dịch được.
4. Chạy song song với địa chỉ riêng, test hành vi (regex path, rewrite, redirect, body size, timeout, header).
5. Chuyển DNS dần, giữ đường lùi, rồi gỡ controller cũ.

## 7. NetworkPolicy

Mặc định **mở hết**. Khi một Pod bị bất kỳ policy nào chọn theo một chiều (Ingress/Egress), chiều đó chuyển thành **chặn, trừ những gì được cho phép**. Các policy cộng dồn, không có luật deny.

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: default-deny, namespace: shop }
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: api, namespace: shop }
spec:
  podSelector:
    matchLabels: { app: api }
  policyTypes: [Ingress, Egress]
  ingress:
    - from:
        - namespaceSelector:
            matchLabels: { kubernetes.io/metadata.name: infra }
      ports: [{ protocol: TCP, port: 3000 }]
  egress:
    - to:
        - podSelector:
            matchLabels: { app: pg }
      ports: [{ protocol: TCP, port: 5432 }]
    - to:                                   # đừng quên DNS
        - namespaceSelector:
            matchLabels: { kubernetes.io/metadata.name: kube-system }
      ports:
        - { protocol: UDP, port: 53 }
        - { protocol: TCP, port: 53 }
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: pg, namespace: shop }
spec:
  podSelector:
    matchLabels: { app: pg }
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector:
            matchLabels: { app: api }
      ports: [{ protocol: TCP, port: 5432 }]
```

`namespaceSelector` và `podSelector` trong **cùng một phần tử** `from` nghĩa là AND; tách thành hai phần tử nghĩa là OR.

> [!warning]
> CNI không hỗ trợ NetworkPolicy thì object vẫn tạo thành công nhưng **không có tác dụng**. Luôn thử kết nối để kiểm chứng.

## 8. Service mesh

Thêm mTLS, retry, timeout, traffic shifting, metrics tầng 7 giữa các service mà không sửa code. **Istio** (mô hình sidecar hoặc **ambient** không sidecar), **Linkerd**, Cilium. Chỉ thêm khi thật sự cần: thêm độ trễ, tài nguyên và thứ phải vận hành.

## 9. Lỗi thường gặp

❌ Selector của Service không khớp label Pod: Service không có endpoint.
✅ `kubectl get endpointslices -l kubernetes.io/service-name=api`.

❌ `targetPort` sai, hoặc app chỉ lắng nghe `127.0.0.1`.
✅ Nghe `0.0.0.0`, đặt tên port.

❌ Dùng IP Pod trong cấu hình.
✅ Tên Service.

❌ Bật default-deny egress rồi quên DNS.
✅ Cho phép port 53.

❌ Một `LoadBalancer` cho mỗi microservice.
✅ Một Gateway/Ingress chung.

## 10. Câu hỏi phỏng vấn

> [!question]- Service tìm Pod thế nào?
> Theo label selector; EndpointSlice controller ghi địa chỉ các Pod khớp và Ready; kube-proxy/CNI cài luật chuyển tiếp.

> [!question]- ClusterIP có ping được không?
> Thường không: đó là IP ảo chỉ được dịch cho port đã khai. Kiểm bằng `curl` đúng port.

> [!question]- Ingress khác Service LoadBalancer?
> LoadBalancer là L4 cho một Service. Ingress/Gateway định tuyến L7 theo host, path cho nhiều Service qua một điểm vào.

> [!question]- Vì sao Gateway API?
> Biểu đạt chuẩn các tính năng từng nằm trong annotation, phân tách quyền giữa đội platform và ứng dụng, nhiều giao thức.

> [!question]- gRPC không cân bằng tải qua Service, vì sao?
> Một kết nối HTTP/2 sống lâu, mà Service cân bằng theo kết nối. Dùng headless + client LB hoặc proxy L7.

## Tham khảo

- [Service](https://kubernetes.io/docs/concepts/services-networking/service/)
- [Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/)
- [Gateway API](https://gateway-api.sigs.k8s.io/)
- [Ingress NGINX retirement](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/)
- [Network Policies](https://kubernetes.io/docs/concepts/services-networking/network-policies/)
- [Virtual IPs and kube-proxy](https://kubernetes.io/docs/reference/networking/virtual-ips/)

Bài trước: [Pod và workload](./02-workloads.md) · Bài tiếp theo: [Config, Secret và storage](./04-config-and-storage.md)
