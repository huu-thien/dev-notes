---
title: "gRPC và Protocol Buffers"
status: done
---

# gRPC và Protocol Buffers

> [!summary] Tóm tắt 30 giây
> - gRPC gọi hàm từ xa trên **HTTP/2**, contract viết bằng **Protocol Buffers** (binary, sinh code).
> - Bốn kiểu: unary, server streaming, client streaming, bidirectional.
> - Luôn đặt **deadline**. Lỗi là **status code riêng** của gRPC.
> - Hợp giao tiếp nội bộ giữa service. Browser cần **gRPC-Web** hoặc proxy.

## Mục lục

- [1. So với REST](#1-so-với-rest)
- [2. File proto](#2-file-proto)
- [3. Tiến hoá schema](#3-tiến-hoá-schema)
- [4. Status code và deadline](#4-status-code-và-deadline)
- [5. NestJS](#5-nestjs)
- [6. Load balancing](#6-load-balancing)
- [7. Vận hành: debug, health check, retry](#7-vận-hành-debug-health-check-retry)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. So với REST

| | REST + JSON | gRPC |
|---|---|---|
| Contract | OpenAPI (tuỳ chọn) | `.proto` (bắt buộc) |
| Payload | Text, tự mô tả | Binary, gọn |
| Streaming | SSE, WebSocket | Có sẵn 4 kiểu |
| Browser | Trực tiếp | Cần gRPC-Web/proxy |
| Debug bằng tay | Dễ (curl) | Cần `grpcurl` |

```mermaid
sequenceDiagram
    participant C as Client stub
    participant S as Server
    C->>S: Unary: 1 request
    S-->>C: 1 response
    C->>S: Server streaming: 1 request
    S-->>C: nhiều response
    C->>S: Client streaming: nhiều request
    S-->>C: 1 response
    C->>S: Bidirectional: nhiều request
    S-->>C: nhiều response, độc lập
```

## 2. File proto

```proto
syntax = "proto3";

package orders.v1;

service OrderService {
  rpc GetOrder (GetOrderRequest) returns (Order);
  rpc WatchOrder (GetOrderRequest) returns (stream Order);
}

message GetOrderRequest { string id = 1; }

message Order {
  string id = 1;
  OrderStatus status = 2;
  int64 total_minor = 3;
  optional string note = 4;
}

enum OrderStatus {
  ORDER_STATUS_UNSPECIFIED = 0;
  ORDER_STATUS_PAID = 1;
}
```

Số sau `=` là **field number**, chính là thứ được ghi lên dây (không phải tên field).

Protobuf hiện có **Editions** (`edition = "2023";`, `edition = "2024";`) thay cho việc chọn `proto2`/`proto3`. `proto3` vẫn chạy bình thường. Kiểm tra thư viện bạn dùng (ví dụ `@grpc/proto-loader`) hỗ trợ edition nào trước khi chuyển.

## 3. Tiến hoá schema

| Được | Không được |
|---|---|
| Thêm field với số mới | Đổi field number |
| Xoá field và `reserved 4; reserved "note";` | Dùng lại số đã xoá |
| Đổi tên field (an toàn với binary) | Đổi kiểu không tương thích |

Đổi tên field vẫn phá JSON mapping và code đã sinh. Giá trị `0` của enum nên là `UNSPECIFIED`. Field scalar trong proto3 không có `optional` thì không phân biệt được "không gửi" với giá trị mặc định.

`int64` sang JavaScript: cấu hình loader trả `string` (`longs: String`) để không mất độ chính xác.

## 4. Status code và deadline

| gRPC | Số | Gần giống HTTP |
|---|---|---|
| `OK` | 0 | 200 |
| `CANCELLED` | 1 | |
| `INVALID_ARGUMENT` | 3 | 400 |
| `DEADLINE_EXCEEDED` | 4 | 504 |
| `NOT_FOUND` | 5 | 404 |
| `ALREADY_EXISTS` | 6 | 409 |
| `PERMISSION_DENIED` | 7 | 403 |
| `RESOURCE_EXHAUSTED` | 8 | 429 |
| `UNAVAILABLE` | 14 | 503 (thường retry được) |
| `UNAUTHENTICATED` | 16 | 401 |

Mặc định **không có deadline**: một call có thể chờ mãi. Deadline nên được truyền tiếp xuống các service phía sau, và server nên dừng việc khi call bị huỷ. **Metadata** tương đương header (token, trace id).

## 5. NestJS

Phiên bản áp dụng: NestJS 12, `@grpc/grpc-js` 1.14. Thêm `"assets": ["**/*.proto"]` trong `nest-cli.json` để file proto được copy khi build.

```ts
// main.ts (ESM)
import { NestFactory } from '@nestjs/core';
import { Transport, type MicroserviceOptions } from '@nestjs/microservices';
import { join } from 'node:path';

const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
  transport: Transport.GRPC,
  options: {
    package: 'orders.v1',
    protoPath: join(import.meta.dirname, 'orders.proto'),
    url: '0.0.0.0:50051',
    loader: { longs: String },
  },
});
await app.listen();
```

```ts
import { Controller } from '@nestjs/common';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { status } from '@grpc/grpc-js';

@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @GrpcMethod('OrderService', 'GetOrder')
  async getOrder({ id }: { id: string }) {
    const order = await this.orders.findById(id);
    if (!order) throw new RpcException({ code: status.NOT_FOUND, message: 'Order not found' });
    return order;
  }
}
```

Client:

```ts
// module
ClientsModule.register([{
  name: 'ORDERS',
  transport: Transport.GRPC,
  options: { package: 'orders.v1', protoPath, url: 'orders:50051' },
}]);

// service
onModuleInit() {
  this.svc = this.client.getService<OrderServiceClient>('OrderService');
}

get(id: string) {
  return firstValueFrom(this.svc.getOrder({ id }).pipe(timeout(2000)));
}
```

`timeout` của RxJS chỉ giới hạn việc chờ ở client. Muốn server biết hạn chót, truyền `deadline` trong call options của gRPC. Streaming dùng `@GrpcStreamMethod()`.

## 6. Load balancing

HTTP/2 giữ **một kết nối lâu dài**, load balancer tầng 4 chia theo kết nối nên mọi RPC của một client dồn vào một pod. Cần proxy tầng 7 hiểu HTTP/2 (Envoy, service mesh) hoặc client-side load balancing.

## 7. Vận hành: debug, health check, retry

```bash
# liệt kê service (server phải bật reflection)
grpcurl -plaintext localhost:50051 list
# gọi một method
grpcurl -plaintext -d '{"id":"o_1"}' localhost:50051 orders.v1.OrderService/GetOrder
```

- **Health checking protocol** chuẩn: service `grpc.health.v1.Health`, Kubernetes hỗ trợ probe kiểu `grpc`.
- **Retry** có thể khai trong *service config* thay vì viết tay:

```json
{
  "methodConfig": [{
    "name": [{ "service": "orders.v1.OrderService", "method": "GetOrder" }],
    "timeout": "2s",
    "retryPolicy": {
      "maxAttempts": 3,
      "initialBackoff": "0.1s",
      "maxBackoff": "1s",
      "backoffMultiplier": 2,
      "retryableStatusCodes": ["UNAVAILABLE"]
    }
  }]
}
```

Truyền chuỗi JSON này qua channel option `grpc.service_config`.

- **Keepalive**: ping giữ kết nối qua NAT, load balancer. Ping quá dày sẽ bị server ngắt (`GOAWAY`).
- **Kích thước message**: mặc định nhận tối đa 4 MB ở nhiều thư viện. File lớn thì chia chunk bằng stream hoặc dùng object storage.
- **Browser**: gRPC-Web qua proxy (Envoy), hoặc [Connect](https://connectrpc.com/) nói được cả gRPC và HTTP + JSON.

Server streaming trong NestJS chỉ cần trả `Observable`:

```ts
@GrpcMethod('OrderService', 'WatchOrder')
watchOrder({ id }: { id: string }): Observable<Order> {
  return this.orders.changes$.pipe(filter((o) => o.id === id));
}
```

## 8. Lỗi thường gặp

❌ Không đặt deadline. ✅ Đặt cho mọi call.

❌ Dùng lại field number đã xoá: dữ liệu cũ bị hiểu sai âm thầm. ✅ `reserved`.

❌ Retry mọi lỗi. ✅ Chỉ retry `UNAVAILABLE` và thao tác idempotent, có backoff.

❌ Mở channel mới cho mỗi request. ✅ Dùng lại client.

❌ Chạy `createInsecure` ngoài mạng tin cậy. ✅ TLS hoặc mTLS.

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao gRPC nhanh hơn REST
> Protobuf gọn và parse rẻ hơn JSON, HTTP/2 multiplex và nén header, giữ kết nối. Mức chênh phụ thuộc payload: đo trước khi kết luận.

> [!question]- Chọn REST hay gRPC giữa các service
> gRPC khi cần contract chặt đa ngôn ngữ, streaming, lưu lượng lớn. REST khi cần đơn giản, dễ debug, có client bên ngoài.

> [!question]- Đổi proto thế nào để không vỡ service cũ
> Chỉ thêm field số mới, không đổi số/kiểu, `reserved` số đã xoá, deploy theo thứ tự bên đọc chịu được field lạ. CI chạy `buf breaking`.

## Tham khảo

- [gRPC docs](https://grpc.io/docs/)
- [gRPC status codes](https://grpc.io/docs/guides/status-codes/)
- [Protocol Buffers](https://protobuf.dev/), [Editions](https://protobuf.dev/editions/overview/)
- [NestJS gRPC](https://docs.nestjs.com/microservices/grpc)

---

Bài trước: [GraphQL](./09-graphql.md) · Bài sau: [WebSocket và SSE](./11-websocket-sse.md)
