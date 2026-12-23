---
title: "Metrics: counter, gauge, histogram và golden signals"
status: done
---

# Metrics

> [!summary] Tóm tắt 30 giây
> - **Metric** là số đo tổng hợp theo thời gian, rẻ và phù hợp để cảnh báo.
> - Ba loại chính: **counter** (chỉ tăng), **gauge** (lên xuống), **histogram** (phân bố).
> - Theo dõi **RED** cho service (Rate, Errors, Duration), **USE** cho tài nguyên.
> - Nhìn **percentile** (p95, p99), không nhìn trung bình. Tránh label nhiều giá trị.

## Mục lục

- [1. Loại metric](#1-loại-metric)
- [2. Đo cái gì](#2-đo-cái-gì)
- [3. Vì sao percentile](#3-vì-sao-percentile)
- [4. Đo event loop](#4-đo-event-loop)
- [5. Định dạng Prometheus](#5-định-dạng-prometheus)
- [6. Đo HTTP trong NestJS](#6-đo-http-trong-nestjs)
- [7. Cardinality](#7-cardinality)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Loại metric

| Loại | Đặc điểm | Ví dụ |
|---|---|---|
| Counter | Chỉ tăng (reset khi restart) | Số request, số lỗi |
| Gauge | Giá trị tức thời | Số kết nối, độ dài queue, RAM |
| Histogram | Đếm vào các bucket | Latency, kích thước |
| Summary | Tính quantile ở client | Không gộp được giữa instance |

## 2. Đo cái gì

| Bộ | Chỉ số |
|---|---|
| **Four golden signals** (Google SRE) | Latency, traffic, errors, saturation |
| **RED** (cho service) | Rate, errors, duration |
| **USE** (cho tài nguyên) | Utilization, saturation, errors |
| Riêng Node.js | Event loop delay/utilization, heap, GC, số handle |
| Nghiệp vụ | Đơn tạo, thanh toán thất bại |

## 3. Vì sao percentile

```ts
// chạy: node percentile.ts
const latencies = [...Array(95).fill(100), ...Array(5).fill(3000)]; // ms

const average = latencies.reduce((a, b) => a + b, 0) / latencies.length;
const percentile = (values: number[], p: number) =>
  values.toSorted((a, b) => a - b)[Math.ceil((p / 100) * values.length) - 1];

console.log(average); // 245
console.log(percentile(latencies, 50)); // 100
console.log(percentile(latencies, 95)); // 100
console.log(percentile(latencies, 99)); // 3000
```

Trung bình 245 ms trông ổn, trong khi 5% người dùng chờ 3 giây. Không lấy trung bình các p99 của nhiều instance: gộp **histogram** rồi mới tính.

## 4. Đo event loop

```ts
// chạy: node loop-delay.ts
import { monitorEventLoopDelay } from 'node:perf_hooks';

const h = monitorEventLoopDelay({ resolution: 10 });
h.enable();

setTimeout(() => {
  const end = Date.now() + 200;
  while (Date.now() < end); // cố tình chặn event loop 200 ms
  setTimeout(() => {
    h.disable();
    console.log(h.max / 1e6 > 150); // true
  }, 30);
}, 30);
```

Event loop bị chặn là nguyên nhân latency đặc trưng của Node: xem [event loop](../../02-languages/javascript/20-event-loop.md).

## 5. Định dạng Prometheus

Prometheus **kéo** (scrape) endpoint `/metrics`:

```txt
# TYPE http_requests_total counter
http_requests_total{method="GET",route="/orders/:id",status="200"} 1027
```

```ts
// chạy: node mini-metrics.ts
const counters = new Map<string, number>();

function inc(route: string, status: number) {
  const key = `http_requests_total{route="${route}",status="${status}"}`;
  counters.set(key, (counters.get(key) ?? 0) + 1);
}
const expose = () => ['# TYPE http_requests_total counter', ...[...counters].map(([k, v]) => `${k} ${v}`)].join('\n');

inc('/orders/:id', 200);
inc('/orders/:id', 200);
inc('/orders/:id', 500);
console.log(expose());
// # TYPE http_requests_total counter
// http_requests_total{route="/orders/:id",status="200"} 2
// http_requests_total{route="/orders/:id",status="500"} 1
```

Với `prom-client` 15.1.3:

```ts
import { Histogram, register, collectDefaultMetrics } from 'prom-client';

collectDefaultMetrics(); // CPU, heap, event loop lag, GC

export const httpDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
});

const end = httpDuration.startTimer();
// ... xử lý
end({ method: 'GET', route: '/orders/:id', status: '200' });

@Controller('metrics')
export class MetricsController {
  @Get()
  async metrics(@Res() res: Response) {
    res.set('Content-Type', register.contentType).send(await register.metrics());
  }
}
```

Không công khai `/metrics` ra internet. Đơn vị cơ sở (giây, byte) nằm trong tên.

```promql
sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))

histogram_quantile(0.99, sum by (le, route) (rate(http_request_duration_seconds_bucket[5m])))
```

Lựa chọn khác: phát metric bằng [OpenTelemetry](07-tracing-opentelemetry.md) qua OTLP.

## 6. Đo HTTP trong NestJS

Middleware bao cả request bị guard từ chối:

```ts
@Injectable()
export class HttpMetricsMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const end = httpDuration.startTimer();
    res.once('finish', () => {
      end({
        method: req.method,
        route: req.route?.path ?? 'unmatched', // 404 ngẫu nhiên không tạo chuỗi mới
        status: String(res.statusCode),
      });
    });
    next();
  }
}
```

Với Histogram, Prometheus tự sinh `_bucket`, `_sum` và `_count`. `_count` chính là số request, nên thường không cần thêm counter riêng.

## 7. Cardinality

Mỗi tổ hợp label là một chuỗi thời gian riêng. 5 method x 50 route x 10 status = 2.500 chuỗi: ổn. Thêm `userId` với 100.000 user là bùng nổ.

| ❌ Label | ✅ Label |
|---|---|
| `url="/orders/123"` | `route="/orders/:id"` |
| `userId`, `requestId`, `email` | Đưa vào log và trace |
| Nội dung lỗi | Mã lỗi thuộc tập hữu hạn |

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Vẽ counter thô | `rate()` |
| Chỉ theo dõi CPU, RAM | Thêm latency và tỉ lệ lỗi người dùng thấy |
| Bucket không quanh ngưỡng SLO | Đặt bucket tại ngưỡng |

## 9. Câu hỏi phỏng vấn

> [!question]- Counter khác gauge?
> Counter chỉ tăng, đọc bằng tốc độ thay đổi. Gauge là giá trị hiện tại, tăng giảm được.

> [!question]- Latency trung bình thấp nhưng user phàn nàn?
> Xem p95/p99 theo route, kiểm tra event loop delay, pool kết nối, phụ thuộc ngoài.

## Tham khảo

- [Prometheus: metric types](https://prometheus.io/docs/concepts/metric_types/)
- [Google SRE: Monitoring Distributed Systems](https://sre.google/sre-book/monitoring-distributed-systems/)
- [prom-client](https://github.com/siimon/prom-client)

---

← [Log tập trung: thu thập, lưu trữ, truy vấn](05-centralized-logging.md) · [Distributed tracing với OpenTelemetry](07-tracing-opentelemetry.md) →
