---
title: "Prometheus và PromQL"
status: done
---

# Prometheus và PromQL

> [!summary] Tóm tắt 30 giây
> - Prometheus **kéo** (scrape) metric qua HTTP, lưu time series, truy vấn bằng **PromQL**.
> - Bốn kiểu: **counter, gauge, histogram, summary**. Counter phải xem qua `rate()`.
> - Latency dùng **histogram**; **native histogram** đã stable từ 3.8.
> - Bản mới nhất **3.17** (12/2026); bản LTS hiện tại **3.13** (hỗ trợ tới 31/07/2027).
> - Prometheus đơn là một node; cần lưu lâu hoặc HA thì dùng remote write tới Mimir, Thanos, VictoriaMetrics...

## Mục lục

- [1. Kiến trúc](#1-kiến-trúc)
- [2. Định dạng và kiểu metric](#2-định-dạng-và-kiểu-metric)
- [3. Cấu hình](#3-cấu-hình)
- [4. App Node.js phơi metric](#4-app-nodejs-phơi-metric)
- [5. PromQL](#5-promql)
- [6. Recording và alerting rule](#6-recording-và-alerting-rule)
- [7. Thay đổi từ 3.0 cần biết khi nâng cấp](#7-thay-đổi-từ-30-cần-biết-khi-nâng-cấp)
- [8. Vận hành](#8-vận-hành)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

> [!note]
> Cấu hình và rule trong bài **chưa chạy** bằng Prometheus/promtool.

## 1. Kiến trúc

```mermaid
flowchart LR
    SD["Service discovery"] --> P["Prometheus: scrape, TSDB, rule"]
    T["Target /metrics"] --> P
    PG["Pushgateway (chỉ cho batch job)"] --> P
    P --> AM["Alertmanager"]
    P --> G["Grafana"]
    P --> RW["remote write: lưu dài hạn"]
```

Mô hình pull: biết ngay target chết (`up == 0`), dễ chạy thử bằng `curl /metrics`. Job ngắn đẩy vào Pushgateway, nhưng nó **giữ giá trị mãi** và không phải cách biến Prometheus thành push.

## 2. Định dạng và kiểu metric

```text
# HELP http_requests_total Tổng số request
# TYPE http_requests_total counter
http_requests_total{method="GET",route="/users/:id",status="200"} 1027
```

| Kiểu | Đặc điểm | Ví dụ | Truy vấn |
|---|---|---|---|
| Counter | Chỉ tăng, về 0 khi restart | `http_requests_total` | `rate`, `increase` |
| Gauge | Lên xuống | `memory_usage_bytes` | dùng trực tiếp, `avg_over_time` |
| Histogram | Đếm theo bucket (`_bucket`, `_sum`, `_count`) | `http_request_duration_seconds` | `histogram_quantile` |
| Summary | Percentile tính ở client | | Không gộp được giữa instance |

Đặt tên theo đơn vị cơ bản: `_seconds`, `_bytes`, `_total`.

## 3. Cấu hình

```yaml
# prometheus.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

rule_files: ["rules/*.yml"]

alerting:
  alertmanagers:
    - static_configs:
        - targets: ["alertmanager:9093"]

scrape_configs:
  - job_name: api
    scrape_native_histograms: true
    static_configs:
      - targets: ["api:3000"]
        labels: { environment: prod }
  - job_name: node
    static_configs:
      - targets: ["node-exporter:9100"]
  - job_name: blackbox-https
    metrics_path: /probe
    params: { module: [http_2xx] }
    static_configs:
      - targets: ["https://example.com/health"]
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target
      - source_labels: [__param_target]
        target_label: instance
      - target_label: __address__
        replacement: blackbox-exporter:9115
```

```bash
promtool check config prometheus.yml
promtool check rules rules/*.yml
```

| Exporter | Cho |
|---|---|
| node_exporter | CPU, RAM, đĩa, mạng của máy |
| cAdvisor / kubelet | Container |
| kube-state-metrics | Trạng thái object Kubernetes |
| blackbox_exporter | Probe HTTP, TCP, DNS, ICMP, hạn certificate |
| postgres_exporter, redis_exporter, nginx-prometheus-exporter | Dịch vụ |

## 4. App Node.js phơi metric

```js
import http from 'node:http';
import client from 'prom-client';

client.collectDefaultMetrics();
const duration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Thời gian xử lý request',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
});

http.createServer(async (req, res) => {
  if (req.url === '/metrics') {
    res.setHeader('Content-Type', client.register.contentType);
    return res.end(await client.register.metrics());
  }
  const route = req.url.startsWith('/users/') ? '/users/:id' : 'other';
  const end = duration.startTimer({ method: req.method, route });
  res.on('finish', () => end({ status: res.statusCode }));
  res.end('ok');
}).listen(3000);
```

Đặt một mốc bucket đúng bằng ngưỡng SLO (ví dụ `0.25`). Đừng mở `/metrics` ra Internet.

## 5. PromQL

```text
http_requests_total{job="api", status=~"5.."}          # instant vector
http_requests_total{job="api"}[5m]                     # range vector
rate(http_requests_total{job="api"}[5m])               # tốc độ mỗi giây
sum by (route) (rate(http_requests_total[5m]))         # gộp theo route
```

Tỷ lệ lỗi:

```text
sum(rate(http_requests_total{job="api",status=~"5.."}[5m]))
/
sum(rate(http_requests_total{job="api"}[5m]))
```

p95 từ classic histogram (giữ nhãn `le` khi gộp):

```text
histogram_quantile(0.95,
  sum by (le, route) (rate(http_request_duration_seconds_bucket[5m])))
```

p95 từ native histogram (không cần `_bucket`, không cần `le`):

```text
histogram_quantile(0.95,
  sum by (route) (rate(http_request_duration_seconds[5m])))
```

Truy vấn máy:

```text
1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m]))     # CPU bận
node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes               # RAM còn
predict_linear(node_filesystem_avail_bytes{fstype!~"tmpfs|overlay"}[6h], 24*3600) < 0   # đầy trong 24h
(probe_ssl_earliest_cert_expiry - time()) / 86400                         # ngày còn lại của cert
```

| Hàm | Dùng cho |
|---|---|
| `rate` | Counter, trung bình trên cả cửa sổ; dùng cho alert và đồ thị |
| `irate` | Hai điểm cuối, rất nhạy |
| `increase` | Số tăng trong cửa sổ (có ngoại suy nên có thể lẻ) |
| `sum/avg/max by` | Gộp |
| `absent` | Cảnh báo khi series biến mất |

Cửa sổ `rate` nên ít nhất gấp 4 lần `scrape_interval`. Luôn `rate` **trước** rồi mới `sum`, vì counter reset.

## 6. Recording và alerting rule

```yaml
# rules/api.yml
groups:
  - name: api
    rules:
      - record: job:http_errors:ratio_rate5m
        expr: |
          sum by (job) (rate(http_requests_total{status=~"5.."}[5m]))
          / sum by (job) (rate(http_requests_total[5m]))

      - alert: ApiHighErrorRate
        expr: job:http_errors:ratio_rate5m{job="api"} > 0.05
        for: 5m
        keep_firing_for: 5m
        labels: { severity: page }
        annotations:
          summary: "API lỗi trên 5%"
          description: "Tỷ lệ hiện tại {{ $value | humanizePercentage }}"
          runbook_url: "https://runbooks.example.com/api-errors"

      - alert: TargetDown
        expr: up == 0
        for: 5m
        labels: { severity: ticket }
```

`for` là thời gian điều kiện phải đúng liên tục trước khi bắn.

## 7. Thay đổi từ 3.0 cần biết khi nâng cấp

| Thay đổi | Ảnh hưởng |
|---|---|
| Bỏ Alertmanager API v1 | Dùng `api_version: v2` |
| Cửa sổ range là mở trái, đóng phải | Subquery hẹp có thể ít điểm hơn |
| `.` trong regex khớp cả xuống dòng | |
| `holt_winters` đổi thành `double_exponential_smoothing` | Sau feature flag thử nghiệm |
| Tên metric/nhãn cho phép UTF-8 | Có tuỳ chọn về luật cũ |
| Nhãn `le`, `quantile` được chuẩn hoá (`le="1.0"`) | Truy vấn khớp `le="1"` sẽ hỏng |
| TSDB v3 chỉ hạ cấp được về 2.55+ | Sao lưu trước khi nâng |

## 8. Vận hành

- Retention mặc định 15 ngày (`--storage.tsdb.retention.time`).
- Theo dõi `prometheus_tsdb_head_series`; đặt `sample_limit` cho scrape config để chặn bùng nổ cardinality.
- HA: chạy hai Prometheus giống nhau, Alertmanager cụm sẽ khử trùng lặp.

## 9. Lỗi thường gặp

❌ `sum(rate(x_bucket[5m]))` rồi `histogram_quantile`: mất `le`.

✅ `sum by (le) (...)`.

❌ Vẽ counter thô.

✅ `rate()`.

❌ `rate(x[15s])` với scrape 15s: không đủ điểm, đồ thị rỗng.

✅ Cửa sổ từ `1m` trở lên.

❌ Alert `expr: errors_total > 100`: counter tích luỹ, bắn mãi.

✅ Dùng `rate` hoặc tỷ lệ.

## 10. Câu hỏi phỏng vấn

> [!question]- Pull khác push?
> Pull: server chủ động, biết target chết, cần discovery. Push: hợp job ngắn và mạng chỉ đi ra.

> [!question]- Histogram khác summary?
> Histogram gộp được giữa instance và tính percentile lúc truy vấn, sai số theo bucket. Summary tính sẵn ở client, không gộp được.

> [!question]- Vì sao `rate(sum(x))` không được?
> Phải `rate` từng series để xử lý counter reset, rồi mới cộng.

## Tham khảo

- [Prometheus docs](https://prometheus.io/docs/introduction/overview/)
- [Querying basics](https://prometheus.io/docs/prometheus/latest/querying/basics/)
- [Native histograms](https://prometheus.io/docs/specs/native_histograms/)
- [Release cycle và LTS](https://prometheus.io/docs/introduction/release-cycle/)
- [Migration 3.0](https://prometheus.io/docs/prometheus/latest/migration/)
- [Instrumentation best practices](https://prometheus.io/docs/practices/instrumentation/)

---

← Bài trước: [Monitoring và observability cho hạ tầng](01-monitoring.md) | Bài sau: [Grafana, alerting, SLO và xử lý sự cố](03-grafana-alerting-slo.md) →
