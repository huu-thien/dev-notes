---
title: "Distributed tracing và observability"
status: done
---

# Distributed tracing và observability

> [!summary] Tóm tắt 30 giây
> - Một request đi qua nhiều service thì log rời rạc không đủ: cần **trace** nối chúng lại.
> - **Trace** gồm các **span** quan hệ cha con, truyền ngữ cảnh bằng header `traceparent` (W3C Trace Context).
> - Chuẩn đo đạc: **OpenTelemetry**. Cài đặt cụ thể xem [Tracing với OpenTelemetry](../../04-backend/logging/07-tracing-opentelemetry.md).
> - Ba tín hiệu (metric, log, trace) phải liên kết được qua `trace_id`.

## Mục lục

- [1. Trace nhìn như thế nào](#1-trace-nhìn-như-thế-nào)
- [2. Truyền context](#2-truyền-context)
- [3. Qua message broker](#3-qua-message-broker)
- [4. Sampling](#4-sampling)
- [5. Metric cho từng service](#5-metric-cho-từng-service)
- [6. Quy trình điều tra](#6-quy-trình-điều-tra)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Trace nhìn như thế nào

```mermaid
gantt
    title Trace POST /orders (ms)
    dateFormat x
    axisFormat %L
    section gateway
    POST /orders :0, 480
    section order
    handler :10, 470
    INSERT order :20, 40
    section payment
    POST /charges :50, 450
    gọi cổng thanh toán :60, 440
```

Nhìn một lần thấy ngay: thời gian nằm ở lời gọi cổng thanh toán, không phải database.

## 2. Truyền context

```mermaid
flowchart LR
  V["00<br/>version"] --- T["4bf92f35...0e0e4736<br/>trace-id (32 hex)"] --- P["00f067aa0ba902b7<br/>parent-id (16 hex)"] --- F["01<br/>flags: sampled"]
```

Header đầy đủ: `traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01`

`tracestate` mang dữ liệu riêng của nhà cung cấp. `baggage` mang cặp key/value đi cùng request: không đưa dữ liệu nhạy cảm vào đó vì nó lan tới mọi service, kể cả bên thứ ba.

```ts
export function parseTraceparent(h: string) {
  const m = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/.exec(h);
  if (!m || /^0+$/.test(m[1]) || /^0+$/.test(m[2])) return null;
  return { traceId: m[1], parentId: m[2], sampled: (parseInt(m[3], 16) & 1) === 1 };
}

console.log(parseTraceparent('00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01')?.sampled); // true
console.log(parseTraceparent('00-00000000000000000000000000000000-00f067aa0ba902b7-01'));          // null
```

Thư viện OpenTelemetry làm việc này tự động cho HTTP, gRPC, nhiều driver. Service ở biên công khai nên tạo trace mới thay vì tin `traceparent` từ Internet.

## 3. Qua message broker

```mermaid
sequenceDiagram
    participant O as order
    participant K as broker
    participant P as payment
    Note over O: span "send orders"
    O-)K: message + header traceparent
    K-)P: giao message
    Note over P: span "process orders" trỏ về context của O
```

Producer ghi context vào header message, consumer trích ra. Khi xử lý theo lô nhiều message từ nhiều trace, dùng **span link** thay vì một cha duy nhất. Outbox cần **lưu `traceparent` cùng dòng outbox**, nếu không trace đứt ở relay.

Semantic convention cho messaging của OpenTelemetry vẫn ở trạng thái **Development** (chưa stable): tên attribute có thể đổi, chọn phiên bản bằng `OTEL_SEMCONV_STABILITY_OPT_IN` theo tài liệu thư viện.

MQTT 5 dùng user property, xem [tính năng MQTT 5](../mqtt/05-mqtt5-features.md#1-property).

## 4. Sampling

| | Head sampling | Tail sampling |
|---|---|---|
| Quyết định khi | Bắt đầu trace | Trace đã xong |
| Ưu | Rẻ, đơn giản | Giữ được toàn bộ trace lỗi/chậm |
| Nhược | Có thể bỏ mất đúng trace cần | Collector phải giữ span trong bộ nhớ, mọi span của một trace phải về cùng một collector |

Mọi service phải tôn trọng quyết định của cha (`parentbased`), nếu không trace thủng lỗ.

```mermaid
flowchart LR
    S1["service A"] --> C["OTel Collector"]
    S2["service B"] --> C
    C --> T["trace backend"]
    C --> M["metric backend"]
    C --> L["log backend"]
```

## 5. Metric cho từng service

| Khuôn mẫu | Đo | Dùng cho |
|---|---|---|
| RED | Rate, Errors, Duration | Service nhận request |
| USE | Utilization, Saturation, Errors | Tài nguyên |
| Bốn golden signals | Latency, traffic, errors, saturation | Tổng quát |

Theo dõi p95/p99 chứ không chỉ trung bình. Không đưa `userId`, `orderId` vào label metric (bùng nổ cardinality), đưa vào span attribute và log. Alert theo SLO, xem [alerting và health check](../../04-backend/logging/08-alerting-and-health-checks.md).

## 6. Quy trình điều tra

```mermaid
flowchart LR
    A["Alert: SLO burn"] --> B["Dashboard RED: service nào"]
    B --> C["Exemplar: mở một trace chậm"]
    C --> D["Span nào tốn thời gian"]
    D --> E["Log theo trace_id"]
```

Mỗi service cần: tên, phiên bản, môi trường trong resource attribute, log có `trace_id` ([context của request](../../04-backend/logging/03-request-context.md)), và đánh dấu deploy trên dashboard.

## 7. Lỗi thường gặp

```text
❌ Mỗi service tự sinh correlation id mới
✅ Truyền tiếp traceparent

❌ Khởi tạo OpenTelemetry sau khi đã import http/express → không instrument được
✅ Nạp instrumentation trước ứng dụng

❌ Ghi token, mật khẩu, PII vào attribute hoặc baggage
✅ Lọc ở SDK hoặc Collector, xem bài dữ liệu nhạy cảm

❌ Lưu 100% trace ở tải lớn rồi tắt tracing vì đắt
✅ Sampling có chủ đích
```

Dữ liệu nhạy cảm: [logging an toàn](../../04-backend/logging/04-sensitive-data.md).

## 8. Câu hỏi phỏng vấn

> [!question]- Monitoring khác observability?
> Monitoring theo dõi điều đã biết trước sẽ hỏng. Observability là khả năng trả lời câu hỏi mới về hệ thống từ dữ liệu nó phát ra.

> [!question]- Trace bị đứt giữa hai service, kiểm gì?
> Header có được chuyển tiếp qua proxy không, consumer có extract context không, sampling có nhất quán không, hai bên dùng cùng định dạng propagator không, span có kịp export khi process tắt không.

> [!question]- Debug một request chậm khi có 10 service?
> Tìm trace theo id hoặc exemplar, xem critical path, phân biệt chờ tuần tự có thể song song hoá, rồi xem log và metric của span chậm nhất.

## Tham khảo

- [OpenTelemetry: Traces](https://opentelemetry.io/docs/concepts/signals/traces/)
- [W3C Trace Context](https://www.w3.org/TR/trace-context/)
- [OpenTelemetry messaging semantic conventions](https://opentelemetry.io/docs/specs/semconv/messaging/messaging-spans/)

Bài trước: [Contract testing](./11-contract-testing.md) · Bài sau: [Strangler fig](./13-migration-strangler-fig.md)
