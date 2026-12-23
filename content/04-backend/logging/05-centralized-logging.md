---
title: "Log tập trung: thu thập, lưu trữ, truy vấn"
status: done
---

# Log tập trung

> [!summary] Tóm tắt 30 giây
> - Nhiều instance, container sống ngắn: phải gom log về **một nơi tìm kiếm được**.
> - Đường ống: **app → stdout → collector/agent → storage → UI và cảnh báo**.
> - Stack phổ biến: **ELK/OpenSearch**, **Grafana Loki**, dịch vụ cloud hoặc SaaS.
> - Chi phí là vấn đề thật: chọn level, sampling, retention, cardinality của label.

## Mục lục

- [1. Đường ống](#1-đường-ống)
- [2. Full-text index và label index](#2-full-text-index-và-label-index)
- [3. Field chung nên có](#3-field-chung-nên-có)
- [4. Đọc log bằng tay](#4-đọc-log-bằng-tay)
- [5. Kiểm soát chi phí](#5-kiểm-soát-chi-phí)
- [6. Cấu hình OpenTelemetry Collector tối thiểu](#6-cấu-hình-opentelemetry-collector-tối-thiểu)
- [7. Audit log](#7-audit-log)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Đường ống

```mermaid
flowchart LR
    A1["App 1 stdout"] --> C["Collector / agent"]
    A2["App 2 stdout"] --> C
    C --> P["Parse, lọc, redact, gắn metadata"]
    P --> S["Storage"]
    S --> UI["Tìm kiếm và dashboard"]
    S --> AL["Cảnh báo"]
```

| Tầng | Công cụ hay gặp |
|---|---|
| Thu thập | OpenTelemetry Collector, Fluent Bit, Vector, Grafana Alloy, Filebeat |
| Lưu và tìm | Elasticsearch, OpenSearch, Loki, ClickHouse |
| Xem | Kibana, OpenSearch Dashboards, Grafana |
| Trọn gói | CloudWatch, Google Cloud Logging, Azure Monitor, Datadog |

App không nên tự gửi log thẳng tới storage: storage chậm hay chết sẽ kéo theo app. Ghi stdout, agent lo đệm và gửi lại.

## 2. Full-text index và label index

| | Elasticsearch / OpenSearch | Loki |
|---|---|---|
| Index | Gần như mọi field | Chỉ **label** (nội dung không index full-text) |
| Tìm kiếm | Nhanh, linh hoạt | Lọc theo label rồi quét nội dung |
| Chi phí lưu | Cao hơn | Thấp hơn |

Với Loki, label chỉ nên có ít giá trị (`service`, `env`, `level`). Đặt `requestId` hay `userId` làm label gây **high cardinality**, làm hệ thống chậm và đắt.

```logql
{service="orders", env="prod"} | json | requestId="r-1"
{service="orders"} | json | level="error" | durationMs > 3000
```

## 3. Field chung nên có

```json
{
  "time": "2026-12-22T10:00:01.000Z",
  "level": "error",
  "service": "orders",
  "env": "prod",
  "version": "1.8.2",
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "span_id": "00f067aa0ba902b7",
  "msg": "payment failed",
  "orderId": "o-9"
}
```

`version` giúp biết lỗi bắt đầu từ bản deploy nào. Một field phải luôn cùng **kiểu** (`orderId` lúc số lúc chuỗi làm index từ chối bản ghi).

## 4. Đọc log bằng tay

Định dạng mỗi dòng một JSON (NDJSON) xử lý được bằng vài dòng script:

```ts
// chạy: node query.ts
const raw = `{"level":"info","requestId":"a","msg":"start","durationMs":5}
{"level":"error","requestId":"b","msg":"payment failed","durationMs":3200}
not-json
{"level":"error","requestId":"a","msg":"timeout","durationMs":900}`;

const entries = raw.split('\n').flatMap((line) => {
  try {
    return [JSON.parse(line) as { level: string; requestId: string; msg: string; durationMs: number }];
  } catch {
    return []; // bỏ qua dòng hỏng, đừng làm hỏng cả lần đọc
  }
});

const errors = entries.filter((e) => e.level === 'error');
console.log(entries.length, errors.length); // 3 2
console.log(errors.filter((e) => e.durationMs > 3000).map((e) => e.requestId)); // [ 'b' ]
console.log(Object.keys(Object.groupBy(errors, (e) => e.msg))); // [ 'payment failed', 'timeout' ]
```

```bash
docker logs -f api | jq -c 'select(.level == "error")'
kubectl logs deploy/api --since=10m
```

## 5. Kiểm soát chi phí

| Biện pháp | Ghi chú |
|---|---|
| `info` ở production | `debug` tăng dung lượng nhiều lần |
| Bỏ log health check | `pino-http` có `autoLogging.ignore` |
| Sampling log thành công | Giữ **100%** lỗi và log bảo mật |
| Retention theo tầng | Nóng vài ngày, lạnh vài tháng |
| Chuyển số đếm thành [metric](06-metrics.md) | Rẻ hơn đếm từ log |

```ts
LoggerModule.forRoot({
  pinoHttp: { autoLogging: { ignore: (req) => req.url === '/health/live' } },
});
```

## 6. Cấu hình OpenTelemetry Collector tối thiểu

Collector đọc file log của container, bỏ field nhạy cảm và gửi đi. Cấu hình minh hoạ, chưa chạy:

```yaml
receivers:
  filelog:
    include: [/var/log/pods/*/*/*.log]
    operators:
      - type: container
processors:
  memory_limiter:
    check_interval: 1s
    limit_mib: 400
  attributes/scrub:
    actions:
      - key: http.request.header.authorization
        action: delete
  batch: {}
exporters:
  otlphttp:
    endpoint: http://logs-backend.internal:4318
service:
  pipelines:
    logs:
      receivers: [filelog]
      processors: [memory_limiter, attributes/scrub, batch]
      exporters: [otlphttp]
```

`processors` chạy theo đúng thứ tự khai báo. `filelog` nằm trong bản phân phối **contrib** của Collector. Kiểm tra cấu hình với phiên bản bạn dùng.

## 7. Audit log

| | Application log | Audit log |
|---|---|---|
| Mục đích | Gỡ lỗi | Chứng minh ai làm gì |
| Được phép mất | Một phần | Không |
| Lưu | Hệ thống log | Database hoặc kho append-only, cùng transaction nghiệp vụ |
| Nội dung | Tự do | `actor`, `action`, `target`, `time`, `result`, giá trị cũ/mới |

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| SSH vào từng máy đọc file | Tập trung |
| Mỗi service một định dạng | Quy ước chung |
| Label Loki chứa ID | Đưa vào nội dung |
| Không theo dõi chính pipeline log | Cảnh báo khi log ngừng đến |

## 9. Câu hỏi phỏng vấn

> [!question]- Thiết kế hệ thống log cho microservices?
> Log JSON ra stdout, agent thu gom và gắn metadata, lọc dữ liệu nhạy cảm, lưu vào Loki hoặc OpenSearch, correlation bằng trace ID, retention và phân quyền, cảnh báo.

> [!question]- Collector chết thì sao?
> App vẫn chạy vì chỉ ghi stdout. Agent đọc tiếp từ file log của runtime khi sống lại, trong giới hạn rotation.

## Tham khảo

- [OpenTelemetry Collector](https://opentelemetry.io/docs/collector/)
- [Grafana Loki](https://grafana.com/docs/loki/latest/)
- [OpenSearch](https://opensearch.org/docs/latest/)

---

← [Che dữ liệu nhạy cảm trong log](04-sensitive-data.md) · [Metrics: counter, gauge, histogram và golden signals](06-metrics.md) →
