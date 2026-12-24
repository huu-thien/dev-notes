---
title: "gRPC và Protocol Buffers"
status: done
---

# gRPC và Protocol Buffers

> [!summary] Tóm tắt
> - gRPC gọi function từ xa trên **HTTP/2**, contract viết bằng **Protocol Buffers** (binary, sinh code).
> - Mỗi call là một **HTTP/2 stream**: header, các message có prefix 5 byte, rồi **trailer** chứa status.
> - Protobuf ghi **field number** và wire type, không ghi tên field.
> - Bốn kiểu: unary, server streaming, client streaming, bidirectional.
> - Luôn đặt **deadline**. Hợp giao tiếp nội bộ giữa service. Browser cần **gRPC-Web** hoặc proxy.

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

Gọi giữa các service bằng REST + JSON có ba chỗ tốn: tên field lặp lại trong mọi payload, contract không bắt buộc nên bên gọi và bên nhận dễ lệch, và streaming hai chiều không có sẵn. gRPC giải bằng một file `.proto` sinh code cho cả hai đầu, encoding binary, và dùng stream của HTTP/2.

| | REST + JSON | gRPC |
|---|---|---|
| Contract | OpenAPI (tuỳ chọn) | `.proto` (bắt buộc) |
| Payload | Text, tự mô tả | Binary, cần schema để đọc |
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

### Một unary call trên HTTP/2

HTTP/2 chia một kết nối TCP thành nhiều **stream** độc lập, mỗi stream gồm các frame (`HEADERS`, `DATA`). gRPC ánh xạ một call vào đúng một stream:

```text
Client -> Server   HEADERS   :method: POST
                             :path: /orders.v1.OrderService/GetOrder
                             content-type: application/grpc+proto
                             te: trailers
                             grpc-timeout: 2000m
                   DATA      00 00 00 00 05 | 0a 03 6f 5f 31        (END_STREAM)

Server -> Client   HEADERS   :status: 200
                             content-type: application/grpc+proto
                   DATA      00 00 00 00 0d | <13 byte Order>
                   HEADERS   grpc-status: 0                          (trailer, END_STREAM)
```

Mỗi message có prefix 5 byte: 1 byte cờ nén và 4 byte độ dài (big-endian). Cần prefix vì ranh giới `DATA` frame không trùng ranh giới message: một message có thể bị cắt thành nhiều frame, và một frame có thể chứa nhiều message. Streaming đơn giản là nhiều message như vậy nối tiếp trên cùng stream.

`:status: 200` chỉ nói tầng HTTP ổn. Kết quả thật nằm ở `grpc-status` trong **trailer**, gửi sau dữ liệu, vì một server stream có thể lỗi sau khi đã gửi 1.000 message. Lỗi ngay từ đầu được gửi gọn thành một `HEADERS` duy nhất (Trailers-Only). Hệ quả: proxy hoặc dashboard chỉ nhìn HTTP status sẽ thấy 100% thành công, và browser không đọc được trailer qua `fetch` nên cần gRPC-Web.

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

Số sau `=` là **field number**, chính là thứ được ghi lên wire (không phải tên field).

### Encoding từng byte

Mỗi field được ghi thành `tag` + giá trị, với `tag = (field_number << 3) | wire_type`. Hai wire type hay gặp: `0` VARINT (int, bool, enum) và `2` LEN (string, bytes, message lồng).

**Varint** ghi số nguyên theo từng nhóm 7 bit, nhóm thấp trước, bit cao nhất của mỗi byte bằng 1 nghĩa là "còn byte nữa". Với `150000`:

```text
150000 = 9 × 128² + 19 × 128 + 112
byte 1: 112 | 0x80 = f0
byte 2:  19 | 0x80 = 93
byte 3:   9        = 09
```

Message `Order { id: "o_1", status: PAID, total_minor: 150000, note: "" }`:

```text
0a           tag: field 1, LEN      (1<<3 | 2)
03           độ dài 3
6f 5f 31     "o_1"
10           tag: field 2, VARINT   (2<<3 | 0)
01           ORDER_STATUS_PAID
18           tag: field 3, VARINT
f0 93 09     150000
22           tag: field 4, LEN
00           độ dài 0: note có mặt và rỗng
```

13 byte, so với 60 byte của `{"id":"o_1","status":"PAID","totalMinor":"150000","note":""}`. Script sau tái tạo đúng các byte đó:

```ts
// run: protobuf.ts
const varint = (n: bigint): number[] => {
  const out: number[] = [];
  let v = BigInt.asUintN(64, n); // số âm thành bù 2 trên 64 bit
  do {
    const byte = Number(v & 0x7fn);
    v >>= 7n;
    out.push(v > 0n ? byte | 0x80 : byte);
  } while (v > 0n);
  return out;
};
const num = (field: number, v: bigint) => [...varint(BigInt(field << 3)), ...varint(v)];
const str = (field: number, s: string) => {
  const b = Buffer.from(s);
  return [...varint(BigInt((field << 3) | 2)), ...varint(BigInt(b.length)), ...b];
};
const hex = (bytes: number[]) => Buffer.from(bytes).toString('hex').match(/../g)!.join(' ');

const order = [...str(1, 'o_1'), ...num(2, 1n), ...num(3, 150000n), ...str(4, '')];
console.log(order.length, hex(order)); // 13 0a 03 6f 5f 31 10 01 18 f0 93 09 22 00

const frame = Buffer.alloc(5); // prefix của gRPC: cờ nén = 0, độ dài big-endian
frame.writeUInt32BE(order.length, 1);
console.log(hex([...frame])); // 00 00 00 00 0d

console.log(num(3, -1n).length); // 11: 1 byte tag + 10 byte varint
```

Những hệ quả rút ra từ cách ghi này:

- Receiver gặp field number lạ vẫn **bỏ qua được**, vì wire type cho biết phải nhảy bao nhiêu byte. Đây là nền của tương thích ngược.
- Field 1–15 có tag 1 byte, từ 16 trở lên cần 2 byte: dành số nhỏ cho field xuất hiện nhiều.
- `int32`/`int64` âm luôn tốn 10 byte. Field hay âm nên dùng `sint32`/`sint64` (ZigZag: -1 thành 1, 1 thành 2).
- Scalar proto3 không có `optional` và bằng giá trị mặc định (`0`, `""`) thì **không được ghi**. Bên nhận không phân biệt được "gửi 0" với "không gửi". `optional` cho phép phân biệt.
- Thứ tự byte không được bảo đảm ổn định giữa các thư viện hay version: đừng hash hoặc so byte để kết luận hai message giống nhau.

Protobuf hiện có **Editions** (`edition = "2023";`, `edition = "2024";`) thay cho việc chọn `proto2`/`proto3`. `proto3` vẫn chạy bình thường. Kiểm tra thư viện bạn dùng (ví dụ `@grpc/proto-loader`) hỗ trợ edition nào trước khi chuyển.

## 3. Tiến hoá schema

Server và client không deploy cùng lúc, nên message của version này luôn có thể được đọc bởi version khác.

| Được | Không được |
|---|---|
| Thêm field với số mới | Đổi field number |
| Xoá field và `reserved 4; reserved "note";` | Dùng lại số đã xoá |
| Đổi tên field (an toàn với binary) | Đổi type không tương thích |

Ví dụ lỗi khi dùng lại số: xoá `int64 total_minor = 3` rồi thêm `int64 discount_minor = 3`. Service cũ vẫn gửi `18 f0 93 09`, service mới đọc thành **giảm giá 150000**. Không có exception nào vì byte hoàn toàn hợp lệ. `reserved` khiến compiler từ chối dùng lại.

Đổi tên field vẫn phá JSON mapping và code đã sinh. Giá trị `0` của enum nên là `UNSPECIFIED`, vì đó là thứ bên nhận thấy khi field không được gửi. Code đọc enum phải xử lý được giá trị chưa biết.

`int64` sang JavaScript: cấu hình loader trả `string` (`longs: String`) để không mất độ chính xác trên 2^53.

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

Mặc định **không có deadline**: một call có thể chờ mãi, giữ stream và memory ở cả chuỗi service. Deadline đi trên wire dưới dạng thời lượng còn lại (`grpc-timeout: 2000m` là 2000 ms) và phải được truyền tiếp:

```text
t=0ms     A gọi B, deadline 2000ms
t=300ms   B gọi C, truyền phần còn lại: 1700ms
t=2000ms  A nhận DEADLINE_EXCEEDED, huỷ stream (RST_STREAM CANCEL)
          B thấy call bị huỷ, phải dừng việc và huỷ call tới C
```

Không truyền tiếp thì C vẫn làm việc cho một kết quả không còn ai chờ. Việc truyền có tự động hay không tuỳ ngôn ngữ, với Node.js bạn phải tự truyền. Lưu ý `DEADLINE_EXCEEDED` không cho biết server đã thực hiện thao tác hay chưa: thao tác ghi cần idempotency key trước khi retry.

**Metadata** tương đương header (token, trace id), gửi trong `HEADERS` hoặc trailer.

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

// service (import { Metadata } from '@grpc/grpc-js')
onModuleInit() {
  this.svc = this.client.getService<OrderServiceClient>('OrderService');
}

get(id: string) {
  const deadline = new Date(Date.now() + 2000);
  return firstValueFrom(this.svc.getOrder({ id }, new Metadata(), { deadline }));
}
```

`deadline` trong call options được gửi tới server. Toán tử `timeout` của RxJS thì chỉ làm client thôi chờ, server không biết deadline. Phía server đọc deadline và event huỷ từ object `call` (tham số thứ ba của handler). Streaming từ client hoặc hai chiều dùng `@GrpcStreamMethod()`.

## 6. Load balancing

gRPC giữ **một kết nối HTTP/2 lâu dài** và nhét mọi RPC vào đó. Load balancer tầng 4 (kể cả `Service` ClusterIP của Kubernetes) chọn backend **một lần lúc mở kết nối**:

```text
client ──1 kết nối TCP──> L4 LB ──> pod 1   (nhận 100% RPC)
                                    pod 2   (0%)
                                    pod 3   (0%, kể cả khi vừa scale thêm)
```

Hai cách sửa:

- **Proxy tầng 7** hiểu HTTP/2 (Envoy, service mesh): chia theo từng stream. Thêm một hop nhưng client không phải biết gì.
- **Client-side load balancing**: client resolve ra danh sách địa chỉ pod (Kubernetes headless service) và dùng policy `round_robin`. Không thêm hop, nhưng client phải phân giải lại khi pod đổi. Phía server đặt tuổi tối đa cho kết nối (`grpc.max_connection_age_ms`) để buộc nối lại.

Server giới hạn số stream đồng thời trên một kết nối (`SETTINGS_MAX_CONCURRENT_STREAMS`). Vượt giới hạn thì RPC mới xếp hàng ở client, latency tăng trong khi server trông rảnh. Stream sống lâu (watch) chiếm chỗ này.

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

Truyền chuỗi JSON này qua channel option `grpc.service_config` (trong NestJS là `options.channelOptions`). Theo tài liệu gRPC: backoff được cộng jitter ±20%, `timeout` là hạn cho cả call gồm mọi lần thử, và khi server đã gửi response header thì call được coi là **committed**, không retry nữa. Nên bật thêm `retryThrottling` để retry tự dừng khi tỉ lệ lỗi cao, tránh nhân tải lên một server đang quá tải.

- **Backpressure khi streaming**: HTTP/2 có flow control, bên nhận chậm thì bên gửi hết window. Code Node.js phải tôn trọng tín hiệu đó (`write()` trả `false` thì chờ `drain`), nếu không message dồn trong memory.
- **Keepalive**: ping giữ kết nối qua NAT, load balancer và phát hiện kết nối chết. Ping quá dày sẽ bị server ngắt (`GOAWAY`).
- **Kích thước message**: `grpc-js` mặc định nhận tối đa 4 MB, vượt thì `RESOURCE_EXHAUSTED`. File lớn chia chunk bằng stream hoặc dùng object storage.
- **Browser**: gRPC-Web qua proxy (Envoy), hoặc [Connect](https://connectrpc.com/) nói được cả gRPC và HTTP + JSON.

Server streaming trong NestJS chỉ cần trả `Observable`:

```ts
@GrpcMethod('OrderService', 'WatchOrder')
watchOrder({ id }: { id: string }): Observable<Order> {
  return this.orders.changes$.pipe(filter((o) => o.id === id));
}
```

## 8. Lỗi thường gặp

❌ Không đặt deadline. ✅ Đặt cho mọi call và truyền tiếp.

❌ Dùng lại field number đã xoá: dữ liệu cũ bị hiểu sai âm thầm. ✅ `reserved`.

❌ Retry mọi lỗi. ✅ Chỉ retry `UNAVAILABLE` và thao tác idempotent, có backoff.

❌ Mở channel mới cho mỗi request: trả lại chi phí TCP + TLS mỗi lần. ✅ Dùng lại client.

❌ Chạy `createInsecure` ngoài mạng tin cậy. ✅ TLS hoặc mTLS.

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao gRPC nhanh hơn REST
> Protobuf không gửi tên field và parse rẻ hơn JSON, HTTP/2 multiplex nhiều call trên một kết nối và nén header. Mức chênh phụ thuộc payload: đo trước khi kết luận. REST trên HTTP/2 cũng hưởng phần transport.

> [!question]- Chọn REST hay gRPC giữa các service
> gRPC khi cần contract chặt đa ngôn ngữ, streaming, lưu lượng lớn. REST khi cần đơn giản, dễ debug, có client bên ngoài.

> [!question]- Đổi proto thế nào để không vỡ service cũ
> Chỉ thêm field số mới, không đổi số/type, `reserved` số đã xoá, bên đọc chịu được field và enum value lạ. CI chạy `buf breaking`.

## Tham khảo

- [gRPC docs](https://grpc.io/docs/), [gRPC over HTTP/2](https://github.com/grpc/grpc/blob/master/doc/PROTOCOL-HTTP2.md), [Retry](https://grpc.io/docs/guides/retry/)
- [gRPC status codes](https://grpc.io/docs/guides/status-codes/)
- [Protocol Buffers](https://protobuf.dev/), [Encoding](https://protobuf.dev/programming-guides/encoding/), [Editions](https://protobuf.dev/editions/overview/)
- [NestJS gRPC](https://docs.nestjs.com/microservices/grpc)

---

Bài trước: [GraphQL](./09-graphql.md) · Bài sau: [WebSocket và SSE](./11-websocket-sse.md)
