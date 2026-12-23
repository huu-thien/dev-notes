---
title: "Distributed tracing với OpenTelemetry"
status: done
---

# Distributed tracing với OpenTelemetry

> [!summary] Tóm tắt 30 giây
> - **Trace** = hành trình một request; gồm nhiều **span** (mỗi thao tác), nối nhau cha-con.
> - **OpenTelemetry (OTel)** là chuẩn trung lập: API, SDK, giao thức **OTLP**, Collector. Đổi backend không phải sửa code.
> - Node: `NodeSDK` + auto-instrumentation, **nạp trước** ứng dụng bằng `--import`.
> - Trạng thái ở JavaScript: traces và metrics ổn định; logs còn đang hoàn thiện.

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

```mermaid
flowchart TD
    A["POST /orders 420ms (api)"] --> B["AuthGuard 5ms"]
    A --> C["INSERT orders 30ms"]
    A --> D["HTTP POST payment 350ms"]
    D --> E["charge 340ms (payment service)"]
```

| Khái niệm | Nghĩa |
|---|---|
| Span | Tên, thời điểm bắt đầu/kết thúc, attribute, event, status |
| Trace ID | Chung cho cả cây |
| Context propagation | Truyền `traceparent` sang service sau |
| Resource | Mô tả nguồn phát: `service.name`, version, môi trường |
| Sampling | Chọn trace để giữ |
| Instrumentation | Code tạo span: tự động hoặc thủ công |

## 2. traceparent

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

SDK làm việc này tự động; đoạn trên chỉ để hiểu. Đây là [W3C Trace Context](https://www.w3.org/TR/trace-context/) Level 1.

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

process.once('SIGTERM', () => void sdk.shutdown()); // đẩy nốt span còn trong bộ đệm
```

```bash
OTEL_SERVICE_NAME=orders \
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 \
node --import ./dist/instrumentation.js dist/main.js
```

Instrumentation hoạt động bằng cách **vá** module khi nạp, nên phải chạy trước mọi `import` của app. `import './instrumentation'` ở giữa file là quá muộn, nhất là với ESM. NestJS 12 phát hành gói dạng ESM: với app ESM, vá import cần thêm loader hook (`@opentelemetry/instrumentation/hook.mjs`), xem tài liệu ESM của opentelemetry-js và kiểm tra thực tế là span có xuất hiện.

| Biến môi trường | Ý nghĩa |
|---|---|
| `OTEL_SERVICE_NAME` | Tên service |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Địa chỉ Collector |
| `OTEL_TRACES_EXPORTER=console` | In ra để gỡ lỗi |
| `OTEL_TRACES_SAMPLER`, `..._ARG` | Ví dụ `parentbased_traceidratio` và `0.1` |
| `OTEL_SDK_DISABLED=true` | Tắt |

## 4. Span thủ công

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
      span.end(); // quên là span không bao giờ được gửi
    }
  });
}
```

Span đặt tên ít giá trị (`GET /orders/:id`), ID để trong attribute.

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

Auto-instrumentation cho Pino cũng tự chèn các field này.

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
| Head | Bắt đầu trace | Rẻ | Có thể bỏ lỡ trace lỗi |
| Tail (ở Collector) | Sau khi trace xong | Giữ được lỗi và trace chậm | Tốn bộ nhớ, cần gom đủ span |

## 8. NestJS Observe

NestJS 12 có SDK `@nestjs/observe`: tracing theo controller, provider, resolver, queue consumer, gắn trace ID vào `ConsoleLogger`, gửi log lên dashboard của nó. Đây là dịch vụ riêng của hệ sinh thái Nest, không phải OTel; cân nhắc theo nhu cầu trung lập nhà cung cấp.

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Nạp SDK sau khi import app | `--import` |
| Không `shutdown` | Mất span cuối |
| Bật mọi instrumentation (`fs`) | Tắt cái gây ồn |
| Mỗi service sample độc lập | `parentbased_*` để theo quyết định của cha |

```ts
getNodeAutoInstrumentations({ '@opentelemetry/instrumentation-fs': { enabled: false } });
```

## 10. Câu hỏi phỏng vấn

> [!question]- Trace khác log?
> Trace có cấu trúc cha-con và thời lượng, cho thấy thời gian nằm ở đâu qua nhiều service. Log là sự kiện chi tiết. Liên kết nhau bằng trace ID.

> [!question]- OpenTelemetry giải quyết gì?
> Chuẩn hoá cách tạo và truyền telemetry, tránh khoá vào một nhà cung cấp.

## Tham khảo

- [OpenTelemetry JavaScript](https://opentelemetry.io/docs/languages/js/)
- [opentelemetry-js: ESM support](https://github.com/open-telemetry/opentelemetry-js/blob/main/doc/esm-support.md)
- [NestJS: Observability](https://docs.nestjs.com/observability/distributed-tracing)

---

← [Metrics: counter, gauge, histogram và golden signals](06-metrics.md) · [Alerting, SLO và health check](08-alerting-and-health-checks.md) →
