---
title: "Log tập trung: thu thập, lưu trữ, truy vấn"
status: done
---

# Log tập trung

> [!summary] Tóm tắt
> - Nhiều instance, container sống ngắn: phải gom log về **một nơi search được**.
> - Pipeline: **app → stdout → file trên node → agent → storage → UI và alert**.
> - Mỗi chặng có buffer hữu hạn: đầu sau chậm thì đầu trước phải chờ, hoặc mất log.
> - Chi phí là vấn đề thật: chọn level, sampling, retention, cardinality của label.

## Mục lục

- [1. Pipeline](#1-pipeline)
- [2. Full-text index và label index](#2-full-text-index-và-label-index)
- [3. Field chung nên có](#3-field-chung-nên-có)
- [4. Đọc log bằng tay](#4-đọc-log-bằng-tay)
- [5. Kiểm soát chi phí](#5-kiểm-soát-chi-phí)
- [6. Config OpenTelemetry Collector tối thiểu](#6-config-opentelemetry-collector-tối-thiểu)
- [7. Audit log](#7-audit-log)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Pipeline

```mermaid
flowchart LR
    A1["App 1 stdout"] --> F["File log trên node"]
    A2["App 2 stdout"] --> F
    F --> C["Agent / collector"]
    C --> P["Parse, lọc, redact, gắn metadata"]
    P --> S["Storage"]
    S --> UI["Search và dashboard"]
    S --> AL["Alert"]
```

| Tầng | Công cụ hay gặp |
|---|---|
| Thu thập | OpenTelemetry Collector, Fluent Bit, Vector, Grafana Alloy, Filebeat |
| Lưu và search | Elasticsearch, OpenSearch, Loki, ClickHouse |
| Xem | Kibana, OpenSearch Dashboards, Grafana |
| Trọn gói | CloudWatch, Google Cloud Logging, Azure Monitor, Datadog |

App không nên tự gửi log thẳng tới storage: storage chậm hay chết sẽ kéo theo app, và log lúc app crash không kịp gửi. Ghi stdout, để hạ tầng lo buffer và retry.

### Từng chặng trên Kubernetes

1. App ghi vào stdout, là một pipe.
2. Container runtime đọc pipe, ghi từng dòng (kèm timestamp, stream) vào file trên node.
3. kubelet rotate file đó: mặc định `containerLogMaxSize: 10Mi`, `containerLogMaxFiles: 5`.
4. Agent (thường là DaemonSet, một instance mỗi node) tail file, ghi nhớ **offset** đã đọc (checkpoint), parse, gom thành batch.
5. Agent gửi batch; storage trả ACK thì agent mới coi là xong, lỗi thì retry với backoff.

Từ đó suy ra hành vi khi có sự cố:

- **Storage chậm hoặc chết:** agent giữ batch trong queue (memory hoặc disk). Queue đầy thì agent ngừng đọc file; app không bị ảnh hưởng vì nó chỉ ghi stdout. Nhưng file vẫn bị rotate, phần agent chưa đọc kịp bị xoá là **mất**.
- **Agent restart:** có checkpoint trên disk thì đọc tiếp từ offset cũ. Restart sau khi gửi nhưng trước khi lưu checkpoint thì gửi lại: pipeline thường là **at-least-once**, có thể trùng dòng.
- **Pod bị evict hoặc node chết:** file log đi theo, phần chưa gửi mất.

Tính thử buffer mà rotation cho bạn: service 5.000 request/s, 2 dòng 500 byte mỗi request là 5 MB/s. File 10 MiB đầy sau khoảng 2 giây, 5 file chỉ giữ chừng 10 giây. Agent đứng 30 giây là mất log. Muốn chịu được lâu hơn: log ít đi, tăng kích thước rotation, hoặc queue bền ở agent.

Docker thuần khác một chút: driver `json-file` mặc định **không rotate** (đầy disk), nên đặt `max-size`/`max-file` hoặc dùng driver `local`. Delivery mode mặc định là `blocking`: log driver không theo kịp thì container phải chờ. Với Node trên Linux, stdout là pipe async nên phần chờ biến thành [buffer trong memory](01-logging.md#3-console-và-stream); runtime dùng write sync thì bị chặn thật. Mode `non-blocking` dùng buffer (`max-buffer-size`, mặc định 1 MB), đầy thì **bỏ** log mới.

## 2. Full-text index và label index

| | Elasticsearch / OpenSearch | Loki |
|---|---|---|
| Index | Inverted index trên hầu hết field | Chỉ **label**; nội dung không index full-text |
| Search | Tra index ra ngay document chứa giá trị | Chọn stream theo label và khoảng thời gian, rồi quét nội dung |
| Chi phí ghi và lưu | Cao hơn | Thấp hơn |

**Inverted index** ánh xạ từ mỗi giá trị tới danh sách document chứa nó. Tìm `requestId="r-1"` là một lần tra, không phụ thuộc nhiều vào tổng dung lượng, nhưng index phải xây khi ghi và chiếm chỗ đáng kể.

**Loki** gom log có cùng bộ label thành một **stream**, nén nội dung thành chunk. Query `{service="orders"}` trong 1 giờ chọn đúng các chunk đó, giải nén và quét. Rẻ khi ghi, chi phí query tỉ lệ với lượng dữ liệu phải quét: thu hẹp bằng label và khoảng thời gian.

Vì mỗi bộ label là một stream riêng, đặt `requestId` hay `userId` làm label tạo ra hàng triệu stream tí hon (**high cardinality**), index phình và query chậm. Label chỉ nên ít giá trị (`service`, `env`, `level`); ID để trong nội dung dòng, hoặc **structured metadata** (không index, filter được, cần schema v13+ với index `tsdb`).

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

`version` giúp biết lỗi bắt đầu từ bản deploy nào. Một field phải luôn cùng **type**: nếu `orderId` lần đầu được index là number, bản ghi sau gửi chuỗi sẽ bị Elasticsearch/OpenSearch từ chối (mapping conflict), và dòng bị mất đó thường chỉ thấy trong log của agent.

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
kubectl logs my-pod --previous   # instance trước khi container restart
```

`kubectl logs deploy/api` chỉ lấy từ **một** pod của deployment; muốn nhiều pod dùng selector (`-l app=api`).

## 5. Kiểm soát chi phí

| Biện pháp | Ghi chú |
|---|---|
| `info` ở production | `debug` tăng dung lượng nhiều lần |
| Bỏ log health check | `pino-http` có `autoLogging.ignore` |
| Sampling log thành công | Giữ **100%** lỗi và security log |
| Retention theo tầng | Hot vài ngày, cold vài tháng |
| Chuyển số đếm thành [metric](06-metrics.md) | Rẻ hơn đếm từ log |

```ts
LoggerModule.forRoot({
  pinoHttp: { autoLogging: { ignore: (req) => req.url === '/health/live' } },
});
```

Khi sampling, quyết định theo **request**, không theo từng dòng: chọn theo hash của `trace_id` để một request được giữ thì giữ trọn, và ghi `sampleRate` vào log để biết mỗi dòng đại diện bao nhiêu.

## 6. Config OpenTelemetry Collector tối thiểu

Collector tail file log của container, parse JSON của app, bỏ field nhạy cảm và gửi đi. Config minh hoạ, chưa chạy:

```yaml
extensions:
  file_storage:
    directory: /var/lib/otelcol
receivers:
  filelog:
    include: [/var/log/pods/*/*/*.log]
    storage: file_storage          # checkpoint offset qua restart
    operators:
      - type: container            # bóc format của container runtime
      - type: json_parser          # đưa field JSON của app vào attributes
        if: 'body matches "^\\{"'
processors:
  memory_limiter:
    check_interval: 1s
    limit_mib: 400
  attributes/scrub:
    actions:
      - key: authorization
        action: delete
  batch: {}
exporters:
  otlphttp:
    endpoint: http://logs-backend.internal:4318
    retry_on_failure:
      enabled: true
    sending_queue:
      storage: file_storage        # queue trên disk
service:
  extensions: [file_storage]
  pipelines:
    logs:
      receivers: [filelog]
      processors: [memory_limiter, attributes/scrub, batch]
      exporters: [otlphttp]
```

`processors` chạy theo thứ tự khai báo trong pipeline; `memory_limiter` đứng đầu để từ chối dữ liệu trước khi Collector hết memory. Processor `attributes` chỉ thấy **attribute**: nếu không parse JSON, secret vẫn nằm trong `body` dạng chuỗi và không bị xoá. Nó cũng khớp theo tên key, field lồng sâu cần operator hoặc processor khác. Redact ở Collector là lớp dự phòng, không thay [redact tại nguồn](04-sensitive-data.md). `filelog` nằm trong bản phân phối **contrib**. Kiểm tra config với version bạn dùng.

## 7. Audit log

| | Application log | Audit log |
|---|---|---|
| Mục đích | Debug | Chứng minh ai làm gì |
| Được phép mất | Một phần | Không |
| Lưu | Hệ thống log | Database hoặc storage append-only |
| Nội dung | Tự do | `actor`, `action`, `target`, `time`, `result`, giá trị cũ/mới |

Pipeline ở mục 1 có thể mất và trùng, nên không dùng được cho audit. Ghi audit record trong **cùng database transaction** với thay đổi nghiệp vụ: transaction rollback thì record cũng mất, commit thì chắc chắn có. Cần chuyển sang kho khác thì dùng transactional outbox, không ghi hai nơi độc lập.

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| SSH vào từng máy đọc file | Tập trung |
| Mỗi service một định dạng | Quy ước chung |
| Label Loki chứa ID | Đưa vào nội dung hoặc structured metadata |
| Agent không lưu checkpoint | Gửi trùng hoặc bỏ sót sau restart |
| Không monitor chính pipeline log | Alert khi log ngừng đến, khi agent drop hay retry tăng |

## 9. Câu hỏi phỏng vấn

> [!question]- Thiết kế hệ thống log cho microservices?
> Log JSON ra stdout, agent mỗi node tail và gắn metadata, lọc dữ liệu nhạy cảm, queue bền và retry, lưu vào Loki hoặc OpenSearch, correlation bằng trace ID, retention, phân quyền, alert.

> [!question]- Collector chết thì sao?
> App vẫn chạy vì chỉ ghi stdout. Collector đọc tiếp từ checkpoint khi sống lại, miễn là file chưa bị rotate mất và pod còn trên node.

> [!question]- Vì sao có dòng log bị trùng?
> At-least-once: agent gửi lại batch khi không nhận ACK hoặc restart trước khi lưu checkpoint.

## Tham khảo

- [Kubernetes: logging architecture](https://kubernetes.io/docs/concepts/cluster-administration/logging/)
- [Docker: configure logging drivers](https://docs.docker.com/engine/logging/configure/)
- [OpenTelemetry Collector](https://opentelemetry.io/docs/collector/)
- [Grafana Loki](https://grafana.com/docs/loki/latest/)
- [OpenSearch](https://opensearch.org/docs/latest/)

---

← [Che dữ liệu nhạy cảm trong log](04-sensitive-data.md) · [Metrics: counter, gauge, histogram và golden signals](06-metrics.md) →
