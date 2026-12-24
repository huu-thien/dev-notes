---
title: "Distributed tracing với OpenTelemetry"
status: done
---

# Distributed tracing với OpenTelemetry

> [!summary] Tóm tắt
> - **Trace** = hành trình một request; gồm nhiều **span** (mỗi operation), nối nhau parent-child.
> - **OpenTelemetry (OTel)** là chuẩn vendor-neutral: API, SDK, protocol **OTLP**, Collector. Đổi backend không phải sửa code.
> - Qua network, liên kết được giữ bằng header `traceparent`; trong process, bằng `AsyncLocalStorage`.
> - Node: `NodeSDK` + auto-instrumentation, **nạp trước** application bằng `--import`.
> - **Head sampling** quyết định lúc bắt đầu, **tail sampling** quyết định sau khi đã thấy cả trace.

## Mục lục

- [1. Khái niệm](#1-khái-niệm)
- [2. traceparent](#2-traceparent)
- [3. Cài đặt](#3-cài-đặt)
- [4. Span thủ công](#4-span-thủ-công)
- [5. Gắn log với trace](#5-gắn-log-với-trace)
- [6. Truyền context qua message queue](#6-truyền-context-qua-message-queue)
- [7. Collector và sampling](#7-collector-và-sampling)
- [8. NestJS Observe](#8-nestjs-observe)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Khái niệm

Log cho biết service A gọi B mất 2 giây, nhưng không cho biết 2 giây đó nằm ở đâu bên trong B, và B lại gọi ai. Trace ghi mỗi operation thành một span có điểm đầu, điểm cuối và span cha:

```mermaid
flowchart TD
    A["POST /orders 420ms (api)"] --> B["AuthGuard 5ms"]
    A --> C["INSERT orders 30ms"]
    A --> D["HTTP POST payment 350ms"]
    D --> E["charge 340ms (payment service)"]
```

Đọc cây: 420 ms thì 350 ms là call payment, trong đó 340 ms nằm ở service payment, network chỉ khoảng 10 ms.

| Khái niệm | Nghĩa |
|---|---|
| Span | `traceId`, `spanId`, `parentSpanId`, tên, start/end, kind, attribute, event, status |
| Trace ID | Chung cho cả cây |
| Context propagation | Chuyển `traceId` và span hiện tại sang nơi tiếp theo |
| Resource | Mô tả nguồn phát: `service.name`, version, environment |
| Sampling | Chọn trace để giữ |
| Instrumentation | Code tạo span: tự động hoặc thủ công |

Các service không gửi "cả cây" cho nhau. Mỗi process gửi riêng span của mình về backend; backend ghép lại theo `traceId` và `parentSpanId`. Vì thế một service không propagate header là trace bị đứt làm hai.

Trong process, span đang **active** được giữ trong context dựa trên [`AsyncLocalStorage`](03-request-context.md#3-asynclocalstorage): span mới tạo ra tự lấy span active làm cha, và mất context thì span mới thành root của trace khác.

Vòng đời export: `span.end()` chỉ đưa span vào queue trong memory; `BatchSpanProcessor` gửi theo lô (mặc định theo spec: mỗi 5 giây hoặc đủ 512 span, queue tối đa 2048). Request không phải chờ network. Đổi lại, queue đầy thì span bị **drop**, và process chết đột ngột thì span chưa gửi bị mất.

## 2. traceparent

```txt
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
             │  │                                │                └ trace-flags
             │  │                                └ parent-id: span ID của caller
             │  └ trace-id: 16 byte hex
             └ version
```

| Field | Quy tắc |
|---|---|
| `trace-id` | 32 ký tự hex thường, không được toàn 0 |
| `parent-id` | 16 ký tự hex, không được toàn 0; mỗi hop thay bằng span của mình |
| `trace-flags` | 8 bit; bit thấp nhất là `sampled` |

Cùng đi có header `tracestate`: danh sách `key=value` để từng vendor mang thêm dữ liệu (tối đa 32 entry).

```ts
// chạy: node traceparent.ts
import { randomBytes } from 'node:crypto';

function parse(header: string) {
  const m = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/.exec(header);
  if (!m || /^0+$/.test(m[1]) || /^0+$/.test(m[2])) return null;
  return { traceId: m[1], parentId: m[2], sampled: (parseInt(m[3], 16) & 1) === 1 };
}

const incoming = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
const ctx = parse(incoming)!;
console.log(ctx.traceId); // 4bf92f3577b34da6a3ce929d0e0e4736
console.log(ctx.sampled); // true

const outgoing = `00-${ctx.traceId}-${randomBytes(8).toString('hex')}-01`; // cùng trace, span mới
console.log(parse(outgoing)!.traceId === ctx.traceId); // true
console.log(parse('00-' + '0'.repeat(32) + '-00f067aa0ba902b7-01')); // null
```

SDK làm việc này tự động; đoạn trên chỉ để hiểu và chỉ xử lý version `00`. Đọc flag phải kiểm từng bit, không so cả byte: `01` và `03` đều có `sampled`. Header không hợp lệ thì bỏ qua và bắt đầu trace mới. [Trace Context Level 1](https://www.w3.org/TR/trace-context/) là Recommendation; [Level 2](https://www.w3.org/TR/trace-context-2/) (còn là Candidate Recommendation Draft) thêm bit `02` báo trace-id được sinh ngẫu nhiên.

`traceparent` từ client bên ngoài là input không tin được: họ có thể ép `sampled=1` làm tăng chi phí. Ở edge, cân nhắc bỏ header này và tạo trace mới.

## 3. Cài đặt

```bash
npm i @opentelemetry/api @opentelemetry/sdk-node @opentelemetry/auto-instrumentations-node @opentelemetry/exporter-trace-otlp-http
```

```ts
// instrumentation.ts
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';

const sdk = new NodeSDK({
  traceExporter: new OTLPTraceExporter(), // đọc OTEL_EXPORTER_OTLP_ENDPOINT
  instrumentations: [getNodeAutoInstrumentations()],
});
sdk.start();

process.once('SIGTERM', () => void sdk.shutdown()); // đẩy nốt span còn trong queue
```

```bash
OTEL_SERVICE_NAME=orders \
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 \
node --import ./dist/instrumentation.js dist/main.js
```

Auto-instrumentation hoạt động bằng cách **patch** module lúc nạp (bọc `http.request`, driver database...), nên phải chạy trước mọi `import` của app. `import './instrumentation'` giữa file là quá muộn, nhất là với ESM, nơi các `import` được resolve trước khi code chạy.

NestJS 12 phát hành package dạng ESM. Với app ESM, patch `import` cần thêm loader hook; tài liệu ESM của opentelemetry-js ghi:

```bash
node --experimental-loader=@opentelemetry/instrumentation/hook.mjs --import ./dist/instrumentation.js dist/main.js
```

Sau khi cấu hình, kiểm tra bằng `OTEL_TRACES_EXPORTER=console` hoặc trên backend xem span HTTP và database có thật sự xuất hiện: instrumentation không patch được thì **im lặng**, không báo lỗi.

Khi shutdown, `sdk.shutdown()` phải chạy xong trước khi process thoát; gộp nó vào trình tự [graceful shutdown](08-alerting-and-health-checks.md#4-tự-viết-health-check-và-graceful-shutdown), sau khi request đã xử lý hết.

| Environment variable | Ý nghĩa |
|---|---|
| `OTEL_SERVICE_NAME` | Tên service |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Địa chỉ Collector |
| `OTEL_TRACES_EXPORTER=console` | In ra để debug |
| `OTEL_TRACES_SAMPLER`, `..._ARG` | Ví dụ `parentbased_traceidratio` và `0.1` |
| `OTEL_SDK_DISABLED=true` | Tắt |

Version: theo thông báo OpenTelemetry JavaScript SDK 3.0, traces, metrics và logs đều stable, yêu cầu Node 22.15+ (trang docs getting started có thể vẫn ghi logs là Development). Code trong bài chưa chạy với SDK 3.x; xem migration guide khi nâng từ 2.x.

## 4. Span thủ công

Auto-instrumentation thấy HTTP và query, không thấy business step. Thêm span cho đoạn bạn muốn đo:

```ts
import { trace, SpanStatusCode } from '@opentelemetry/api';

const tracer = trace.getTracer('orders');

async checkout(order: Order) {
  return tracer.startActiveSpan('checkout', async (span) => {
    try {
      span.setAttribute('app.order.id', order.id); // không đặt PII, secret
      return await this.pay(order);
    } catch (err) {
      span.recordException(err as Error);
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw err;
    } finally {
      span.end(); // quên là span không bao giờ được export
    }
  });
}
```

`startActiveSpan` đặt span làm active cho mọi việc async bên trong callback, nên query trong `pay` thành con của `checkout`. `startSpan` chỉ tạo span, không đổi context. `recordException` chỉ thêm event; phải gọi `setStatus` thì span mới được đánh dấu lỗi.

Tên span ít giá trị (`GET /orders/:id`, `checkout`), ID để trong attribute.

## 5. Gắn log với trace

```ts
import { trace } from '@opentelemetry/api';
import pino from 'pino';

export const logger = pino({
  mixin() {
    const ctx = trace.getActiveSpan()?.spanContext();
    return ctx ? { trace_id: ctx.traceId, span_id: ctx.spanId } : {};
  },
});
```

`mixin` chạy ở mỗi dòng log, đọc span active tại đúng thời điểm đó. Auto-instrumentation cho Pino cũng tự chèn các field này. Log vẫn có `trace_id` kể cả khi trace không được sample, nên tìm log theo ID được dù backend không có trace.

## 6. Truyền context qua message queue

HTTP được auto-instrumentation lo. Với transport không được hỗ trợ, tự `inject` và `extract`:

```ts
import { context, propagation, trace } from '@opentelemetry/api';

// producer
const carrier: Record<string, string> = {};
propagation.inject(context.active(), carrier); // điền traceparent
await queue.add('send-email', { orderId, carrier });

// consumer
const parent = propagation.extract(context.active(), job.data.carrier);
await context.with(parent, () =>
  trace.getTracer('worker').startActiveSpan('send-email', async (span) => {
    try {
      await this.send(job.data.orderId);
    } finally {
      span.end();
    }
  }),
);
```

`carrier` chỉ là object chứa chuỗi, đi theo message. Job chạy sau nhiều phút vẫn nối vào trace cũ, làm trace rất dài; consumer xử lý batch nhiều message thì dùng **span link** thay vì chọn một parent.

## 7. Collector và sampling

```mermaid
flowchart LR
    A["Service"] -- "OTLP" --> C["OTel Collector"]
    C --> T["Jaeger / Tempo"]
    C --> M["Prometheus"]
    C --> L["Loki / OpenSearch"]
```

| Sampling | Quyết định lúc | Ưu | Nhược |
|---|---|---|---|
| Head (trong SDK) | Tạo root span | Rẻ, không tạo dữ liệu thừa | Không biết trước trace nào sẽ lỗi |
| Tail (ở Collector) | Sau khi đã gom trace | Giữ được lỗi và trace chậm | Mọi span phải được gửi và buffer |

### Head sampling

`traceidratio` không tung xúc xắc ở mỗi service: nó quyết định **từ chính trace-id** (so một phần ID với ngưỡng theo tỉ lệ), nên cùng tỉ lệ cho cùng kết quả ở mọi nơi. `parentbased_*` còn đơn giản hơn: có parent thì theo flag `sampled` của parent, chỉ root mới tự quyết.

```ts
// chạy: node sampler.ts  (minh hoạ ý tưởng, không đúng thuật toán của SDK)
const sampleByRatio = (traceId: string, ratio: number) =>
  parseInt(traceId.slice(-8), 16) / 0x1_0000_0000 < ratio;

const shouldSample = (traceId: string, parentSampled: boolean | undefined, ratio: number) =>
  parentSampled ?? sampleByRatio(traceId, ratio);

const id = '4bf92f3577b34da6a3ce929d0e0e4736'; // đuôi 0e0e4736, khoảng 0.055
console.log(shouldSample(id, undefined, 0.1)); // true   (root, 0.055 < 0.1)
console.log(shouldSample(id, undefined, 0.01)); // false
console.log(shouldSample(id, true, 0.01)); // true   (theo parent)
console.log(shouldSample(id, false, 1)); // false
```

Nếu mỗi service quyết định độc lập bằng random với 10%, trace qua 3 service chỉ trọn vẹn 0,1% số lần, còn lại là các mảnh.

Với head sampling 1%, 99 trong 100 request lỗi không có trace. Số đếm từ trace đã sample cũng bị lệch: request rate và error rate phải lấy từ [metric](06-metrics.md), được đếm trên 100% request.

### Tail sampling

`tail_sampling` processor (Collector contrib) giữ span của mỗi trace trong memory, hết `decision_wait` (mặc định 30s) thì áp policy (`status_code`, `latency`, `probabilistic`...). Số trace giữ tối đa là `num_traces` (mặc định 50.000).

- 2.000 trace/s × 30 s = 60.000 trace đang chờ, vượt 50.000: trace bị đẩy ra trước khi được quyết định. Phải tính `num_traces` và memory theo traffic.
- Mọi span của một trace phải tới **cùng một** Collector instance. Scale ngang cần hai tầng: tầng trước dùng load balancing exporter chia theo trace ID, tầng sau tail sampling.
- Span đến sau khi đã quyết định (job async, span rất dài) có thể bị xử lý như trace mới, trừ khi cấu hình decision cache.

Tail sampling chỉ giữ được thứ SDK đã gửi tới: SDK đã bỏ ở head thì Collector không thể lấy lại.

## 8. NestJS Observe

NestJS 12 có SDK `@nestjs/observe`: tracing theo controller, provider, resolver, queue consumer, gắn trace ID vào `ConsoleLogger`, gửi log lên dashboard của nó. Đây là service riêng của hệ sinh thái Nest, không phải OTel; cân nhắc theo nhu cầu vendor-neutral.

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Nạp SDK sau khi import app | `--import` |
| Không `shutdown` | Mất batch span cuối |
| Bật mọi instrumentation (`fs`) | Tắt cái gây noise |
| Mỗi service sample độc lập | `parentbased_*` để theo quyết định của parent |
| Tail sampling sau load balancer chia ngẫu nhiên | Route theo trace ID |

```ts
getNodeAutoInstrumentations({ '@opentelemetry/instrumentation-fs': { enabled: false } });
```

## 10. Câu hỏi phỏng vấn

> [!question]- Trace khác log?
> Trace có cấu trúc parent-child và duration, cho thấy thời gian nằm ở đâu qua nhiều service. Log là event chi tiết. Liên kết nhau bằng trace ID.

> [!question]- `traceparent` gồm gì?
> `version-traceid-parentid-flags`. Trace ID giữ nguyên qua mọi hop, parent ID đổi theo span của caller, flag `sampled` báo caller có ghi trace.

> [!question]- Head sampling khác tail sampling?
> Head quyết định lúc bắt đầu, rẻ nhưng mù với kết quả. Tail quyết định sau khi gom trace, giữ được lỗi/chậm, đổi bằng memory và yêu cầu routing theo trace.

> [!question]- OpenTelemetry giải quyết gì?
> Chuẩn hoá cách tạo và truyền telemetry, tránh vendor lock-in.

## Tham khảo

- [OpenTelemetry JavaScript](https://opentelemetry.io/docs/languages/js/)
- [OpenTelemetry JavaScript SDK 3.0](https://opentelemetry.io/blog/2026/otel-js-sdk-3-0/)
- [opentelemetry-js: ESM support](https://github.com/open-telemetry/opentelemetry-js/blob/main/doc/esm-support.md)
- [Tail sampling processor](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/processor/tailsamplingprocessor)
- [NestJS: Observability](https://docs.nestjs.com/observability/distributed-tracing)

---

← [Metrics: counter, gauge, histogram và golden signals](06-metrics.md) · [Alerting, SLO và health check](08-alerting-and-health-checks.md) →
