---
title: "API gateway và Backend for Frontend"
status: done
---

# API gateway và Backend for Frontend

> [!summary] Tóm tắt 30 giây
> - **API gateway** là cửa vào chung: routing, TLS, xác thực, rate limit, log. Không chứa nghiệp vụ.
> - **BFF**: một backend riêng cho mỗi loại client (web, mobile), tổng hợp dữ liệu đúng nhu cầu màn hình.
> - Trên Kubernetes, chuẩn mới cho traffic vào là **Gateway API**, project `ingress-nginx` đã nghỉ hưu (03/2026).

## Mục lục

- [1. Vì sao cần cửa vào chung](#1-vì-sao-cần-cửa-vào-chung)
- [2. Việc nên và không nên đặt ở gateway](#2-việc-nên-và-không-nên-đặt-ở-gateway)
- [3. BFF](#3-bff)
- [4. Tổng hợp dữ liệu](#4-tổng-hợp-dữ-liệu)
- [5. Công cụ](#5-công-cụ)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần cửa vào chung

Không có gateway, client phải biết địa chỉ từng service, gọi nhiều lần, và mỗi service tự lo TLS, CORS, rate limit.

```mermaid
flowchart LR
    W["Web"] --> WB["BFF web"]
    M["Mobile"] --> MB["BFF mobile"]
    T["Đối tác"] --> GW["API gateway công khai"]
    WB --> O["order"]
    WB --> C["catalog"]
    MB --> O
    MB --> C
    GW --> O
```

Thực tế thường có cả hai lớp: gateway (hạ tầng) ở ngoài cùng, BFF (ứng dụng) phía sau.

## 2. Việc nên và không nên đặt ở gateway

| Nên | Không nên |
|---|---|
| TLS termination, routing theo host/path | Quy tắc nghiệp vụ (giảm giá, duyệt đơn) |
| Xác thực token (chữ ký, hạn) | **Toàn bộ** phân quyền, service vẫn phải kiểm quyền trên tài nguyên |
| [Rate limit](../../04-backend/api-design/06-rate-limiting.md), giới hạn kích thước | Biến đổi payload phức tạp |
| [CORS](../../04-backend/api-design/07-cors.md), header bảo mật | Gọi nhiều service rồi ghép (để BFF làm) |
| Access log, gắn trace id | Truy cập database |
| Canary, chia traffic | |

> [!warning]
> Service không được tin mù header như `X-User-Id` do gateway gắn, trừ khi mạng đảm bảo chỉ gateway gọi tới được (mTLS, network policy). Cách an toàn hơn: chuyển tiếp token đã ký để service tự xác minh, hoặc đổi sang token nội bộ có audience hẹp (token exchange). Xem [API security](../../04-backend/auth/13-api-security.md).

## 3. BFF

Web admin cần bảng dày cột, mobile cần payload gọn và ít round trip. Một API dùng chung cho cả hai dễ phình ra với cờ `?fields=`, `?platform=`.

- Mỗi BFF do **đội frontend tương ứng sở hữu**.
- BFF chỉ tổng hợp và định dạng. Logic nghiệp vụ nằm ở service.
- Với SPA, BFF còn là nơi giữ OAuth token phía server và đưa cho browser cookie `HttpOnly`, xem [lưu token, CSRF, XSS](../../04-backend/auth/06-token-storage-csrf-xss.md).

Không cần BFF khi chỉ có một client và ít service.

## 4. Tổng hợp dữ liệu

Gọi song song, đặt timeout, và phân biệt phần **bắt buộc** với phần **tuỳ chọn**.

```ts
type Section<T> = { ok: true; data: T } | { ok: false };

async function optional<T>(p: (signal: AbortSignal) => Promise<T>, ms: number): Promise<Section<T>> {
  try {
    return { ok: true, data: await p(AbortSignal.timeout(ms)) };
  } catch {
    return { ok: false };
  }
}

const delay = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason); });
  });

async function orderPage() {
  const [order, recommendations] = await Promise.all([
    (async () => ({ id: 'o-1', total: 100 }))(),          // bắt buộc: lỗi thì cả trang lỗi
    optional(async (s) => { await delay(500, s); return ['x']; }, 50), // tuỳ chọn
  ]);
  return { order, recommendations };
}

console.log(await orderPage());
// { order: { id: 'o-1', total: 100 }, recommendations: { ok: false } }
```

Trong NestJS, `signal` truyền thẳng vào `fetch(url, { signal })`.

Gọi N+1 qua mạng (lấy 50 đơn rồi gọi 50 lần lấy khách hàng) là lỗi phổ biến: service phải có endpoint lấy theo lô (`GET /customers?ids=...`).

GraphQL (kể cả federation) là một cách làm lớp tổng hợp: linh hoạt cho client, đổi lại phải lo giới hạn độ phức tạp, cache và N+1.

## 5. Công cụ

| Loại | Ví dụ | Ghi chú |
|---|---|---|
| Gateway tự vận hành | Kong, Apache APISIX, Traefik, Envoy Gateway, KrakenD | Nhiều plugin, tự lo HA |
| Cloud | AWS API Gateway, Azure API Management, Apigee | Ít vận hành, có quota và phí |
| Reverse proxy | Nginx, HAProxy | Đủ cho routing đơn giản |
| Kubernetes | **Gateway API** (`Gateway`, `HTTPRoute`, `GRPCRoute`) cùng một controller | Thay thế Ingress cho nhu cầu mới |

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: orders
spec:
  parentRefs:
    - name: public-gateway
  hostnames: ["api.example.com"]
  rules:
    - matches:
        - path: { type: PathPrefix, value: /orders }
      backendRefs:
        - { name: order-v1, port: 80, weight: 90 }
        - { name: order-v2, port: 80, weight: 10 }   # canary 10%
```

(Manifest minh hoạ, chưa chạy trên cluster.)

Kubernetes `Ingress` API **vẫn tồn tại**. Thứ đã ngừng bảo trì là controller `ingress-nginx` của cộng đồng Kubernetes: cluster còn dùng nên lên kế hoạch chuyển (có công cụ `ingress2gateway`).

## 6. Lỗi thường gặp

```text
❌ Gateway thành "ESB mới": chứa logic, ai cũng phải sửa nó
✅ Gateway mỏng, cấu hình theo từng đội (route nằm cùng service)

❌ Một BFF cho mọi client
✅ BFF theo trải nghiệm

❌ Timeout gateway ngắn hơn timeout service phía sau
✅ Timeout giảm dần từ ngoài vào trong

❌ Service vẫn mở công khai, đi vòng qua gateway được
✅ Chặn bằng mạng
```

## 7. Câu hỏi phỏng vấn

> [!question]- API gateway khác load balancer thế nào?
> Load balancer phân phối kết nối/request tới các instance giống nhau. Gateway hiểu API: định tuyến tới nhiều service, xác thực, giới hạn, biến đổi. Một sản phẩm có thể làm cả hai.

> [!question]- Gateway có thành điểm chết đơn không?
> Có nếu chạy một instance. Chạy nhiều bản stateless sau load balancer, cấu hình quản lý như code, và giữ nó đơn giản.

> [!question]- Xác thực ở gateway hay ở service?
> Cả hai tầng: gateway loại sớm token không hợp lệ, service kiểm quyền theo tài nguyên (BOLA là lỗi phổ biến nhất khi chỉ tin gateway).

## Tham khảo

- [API Gateway / BFF pattern](https://microservices.io/patterns/apigateway.html)
- [Sam Newman: Backends For Frontends](https://samnewman.io/patterns/architectural/bff/)
- [Kubernetes Gateway API](https://gateway-api.sigs.k8s.io/)
- [Ingress NGINX retirement](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/)

Bài trước: [Giao tiếp](./03-communication.md) · Bài sau: [Service discovery và mesh](./05-service-discovery-mesh.md)
