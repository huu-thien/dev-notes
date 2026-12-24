---
title: "Metrics: counter, gauge, histogram và golden signals"
status: done
---

# Metrics

> [!summary] Tóm tắt
> - **Metric** là số đo aggregate theo thời gian, rẻ và phù hợp để alert.
> - Ba loại chính: **counter** (chỉ tăng), **gauge** (lên xuống), **histogram** (phân bố theo bucket).
> - Theo dõi **RED** cho service (Rate, Errors, Duration), **USE** cho resource.
> - Nhìn **percentile** (p95, p99), không nhìn trung bình. Percentile từ histogram là **ước lượng** theo ranh giới bucket.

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
| Counter | Chỉ tăng (về 0 khi process restart) | Số request, số lỗi |
| Gauge | Giá trị tức thời | Số connection, độ dài queue, RAM |
| Histogram | Đếm observation vào bucket, kèm tổng | Latency, kích thước |
| Summary | Tính quantile ở client | Không gộp được giữa instance |

Với Prometheus, app chỉ giữ **số hiện tại** trong memory; Prometheus định kỳ **scrape** endpoint và lưu mỗi giá trị thành một sample `(thời điểm, số)`. Phép tính theo thời gian diễn ra lúc query.

Đó là lý do counter chỉ tăng: mất một lần scrape cũng không mất event, vì lần sau vẫn đọc được tổng cộng dồn. `rate()` lấy mức tăng chia cho thời gian, và coi việc giá trị **giảm** là counter đã reset:

```ts
// chạy: node rate.ts
function increase(samples: number[]) {
  let total = 0;
  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1];
    const cur = samples[i];
    total += cur >= prev ? cur - prev : cur; // giảm nghĩa là restart, đếm lại từ 0
  }
  return total;
}

const samples = [100, 160, 220, 30, 90]; // scrape mỗi 15s, restart giữa mẫu 3 và 4
console.log(increase(samples)); // 210
console.log(increase(samples) / 60); // 3.5  (request/giây)
```

Số event xảy ra giữa lần scrape cuối trước restart và lúc restart bị mất. Prometheus thật còn ngoại suy tới hai biên của cửa sổ, nên `increase()` có thể ra số lẻ.

Gauge thì ngược lại: chỉ thấy giá trị tại thời điểm scrape, spike nằm giữa hai lần scrape biến mất. Muốn bắt được, đếm bằng counter hoặc histogram.

## 2. Đo cái gì

| Bộ | Chỉ số |
|---|---|
| **Four golden signals** (Google SRE) | Latency, traffic, errors, saturation |
| **RED** (cho service) | Rate, errors, duration |
| **USE** (cho resource) | Utilization, saturation, errors |
| Riêng Node.js | Event loop delay/utilization, heap, GC, số handle |
| Business | Đơn tạo, payment thất bại |

**Saturation** là phần việc đang phải chờ (độ dài queue, request chờ connection pool), thường tăng trước khi latency vỡ, khác utilization là mức đang dùng.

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

Trung bình 245 ms trông ổn, trong khi 5% request chờ 3 giây. Lưu ý p95 vẫn là 100 ở đây: phần chậm đúng 5% nên nằm ngay trên ngưỡng, hãy xem nhiều percentile.

Không lấy trung bình các p99 của nhiều instance: instance ít traffic và instance nhiều traffic được tính ngang nhau, và percentile không cộng được. Phải gộp **phân bố** rồi mới tính, đó là việc của histogram.

### Histogram lưu gì

Lưu từng latency thì quá đắt. Histogram chọn trước các ranh giới và chỉ đếm. Trong Prometheus, bucket là **cumulative**: bucket `le="0.25"` đếm mọi observation `≤ 0.25`, kể cả những cái đã nằm trong bucket nhỏ hơn.

```txt
http_request_duration_seconds_bucket{le="0.1"}  50
http_request_duration_seconds_bucket{le="0.25"} 80
http_request_duration_seconds_bucket{le="0.5"}  95
http_request_duration_seconds_bucket{le="1"}    99
http_request_duration_seconds_bucket{le="+Inf"} 100
http_request_duration_seconds_sum   18.4
http_request_duration_seconds_count 100
```

Mỗi observation chỉ tăng vài counter, memory cố định, và vì là counter nên gộp giữa instance bằng phép cộng theo `le`.

`histogram_quantile(q, ...)` làm ba bước: tính rank = `q × tổng`; tìm bucket đầu tiên có count tích luỹ đạt rank; **nội suy tuyến tính** trong bucket đó, tức giả định observation rải đều.

```ts
// chạy: node quantile.ts
const buckets: [le: number, count: number][] = [
  [0.1, 50], [0.25, 80], [0.5, 95], [1, 99], [Infinity, 100],
];

function quantile(q: number) {
  const rank = q * buckets.at(-1)![1];
  const i = buckets.findIndex(([, count]) => count >= rank);
  if (buckets[i][0] === Infinity) return buckets[i - 1][0]; // không biết trên đó xa tới đâu
  const [lower, below] = i === 0 ? [0, 0] : buckets[i - 1];
  const [upper, count] = buckets[i];
  return lower + (upper - lower) * ((rank - below) / (count - below));
}

console.log(quantile(0.5)); // 0.1
console.log(quantile(0.9).toFixed(3)); // 0.417
console.log(quantile(0.99).toFixed(3)); // 1.000
console.log(quantile(0.999)); // 1
```

p90: rank 90 rơi vào bucket `(0.25, 0.5]` chứa 15 observation, cần cái thứ 10, nên ước lượng `0.25 + 0.25 × 10/15 ≈ 0.417`. Giá trị thật có thể là bất cứ đâu trong khoảng đó.

Hai hệ quả thực tế:

- Sai số tỉ lệ với độ rộng bucket: đặt ranh giới dày quanh vùng bạn quan tâm, và đặt **đúng ngưỡng SLO** (SLO 300 ms thì có bucket `0.3`), khi đó tỉ lệ "nhanh hơn 300 ms" là con số chính xác, không nội suy.
- Quantile rơi vào bucket `+Inf` trả về ranh giới lớn nhất: p99.9 ở trên hiện là `1` dù thực tế có thể là 30 giây. Bucket cuối hữu hạn phải cao hơn latency xấu nhất hay gặp.

Prometheus từ 3.8 còn có **native histogram** (bucket theo cấp số nhân, không phải chọn ranh giới trước), ổn định nhưng phải bật scrape bằng `scrape_native_histograms`, và client library phải hỗ trợ.

## 4. Đo event loop

```ts
// chạy: node loop-delay.ts
import { monitorEventLoopDelay } from 'node:perf_hooks';

const h = monitorEventLoopDelay({ resolution: 10 });
h.enable();

setTimeout(() => {
  const end = Date.now() + 200;
  while (Date.now() < end); // cố tình block event loop 200 ms
  setTimeout(() => {
    h.disable();
    console.log(h.max / 1e6 > 150); // true
  }, 30);
}, 30);
```

Nó đặt timer lặp theo `resolution` và đo timer bị trễ bao lâu; đơn vị là nanosecond. Trễ cao nghĩa là có code sync chiếm main thread, mọi request cùng chậm: xem [event loop](../../02-languages/javascript/20-event-loop.md).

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
  buckets: [0.01, 0.05, 0.1, 0.25, 0.3, 0.5, 1, 2.5, 5],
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

Registry nằm trong memory của **một process**. Chạy cluster mode thì mỗi lần scrape trúng một worker ngẫu nhiên, số nhảy lung tung; dùng `AggregatorRegistry` của `prom-client` hoặc scrape từng process. Không public `/metrics` ra internet. Đơn vị cơ sở (giây, byte) nằm trong tên.

```promql
# tỉ lệ lỗi 5xx trong 5 phút
sum(rate(http_request_duration_seconds_count{status=~"5.."}[5m]))
  / sum(rate(http_request_duration_seconds_count[5m]))

# p99 theo route, gộp mọi instance: rate trước, sum theo le, rồi mới quantile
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
    res.once('close', () => {
      end({
        method: req.method,
        route: req.route?.path ?? 'unmatched', // 404 ngẫu nhiên không tạo series mới
        status: res.writableFinished ? String(res.statusCode) : 'aborted',
      });
    });
    next();
  }
}
```

Dùng `close` chứ không phải `finish`: request bị client bỏ ngang (thường vì quá chậm) không phát `finish`, bỏ sót chúng làm p99 đẹp hơn thực tế.

Với Histogram, Prometheus có `_bucket`, `_sum` và `_count`. `_count` chính là số request, nên không cần thêm counter riêng.

## 7. Cardinality

Mỗi tổ hợp label là một **time series** riêng, có chi phí memory và index ở cả app lẫn Prometheus. 5 method × 50 route × 10 status = 2.500 tổ hợp. Với histogram ở trên, mỗi tổ hợp thành 12 series (9 bucket, `+Inf`, `_sum`, `_count`): tối đa 30.000, nhân tiếp với số instance. Thêm `userId` với 100.000 user là bùng nổ.

| ❌ Label | ✅ Label |
|---|---|
| `url="/orders/123"` | `route="/orders/:id"` |
| `userId`, `requestId`, `email` | Đưa vào log và trace |
| Error message | Error code thuộc tập hữu hạn |

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Vẽ counter thô | `rate()` |
| `sum` trước rồi mới `rate` | `rate` từng series trước, để phát hiện reset |
| Trung bình các p99 | Gộp bucket rồi `histogram_quantile` |
| Chỉ theo dõi CPU, RAM | Thêm latency và error rate người dùng thấy |
| Bucket không quanh ngưỡng SLO | Đặt bucket tại ngưỡng |

## 9. Câu hỏi phỏng vấn

> [!question]- Counter khác gauge?
> Counter chỉ tăng, đọc bằng tốc độ thay đổi, không mất event khi lỡ scrape. Gauge là giá trị hiện tại, tăng giảm được.

> [!question]- Prometheus tính p99 từ histogram thế nào?
> Lấy `rate` các bucket, cộng theo `le`, tìm bucket chứa rank 0,99 rồi nội suy tuyến tính trong đó. Kết quả chỉ chính xác tới độ rộng bucket.

> [!question]- Latency trung bình thấp nhưng user phàn nàn?
> Xem p95/p99 theo route, kiểm tra event loop delay, connection pool, dependency ngoài.

## Tham khảo

- [Prometheus: metric types](https://prometheus.io/docs/concepts/metric_types/)
- [Prometheus: histogram_quantile](https://prometheus.io/docs/prometheus/latest/querying/functions/#histogram_quantile)
- [Prometheus: native histograms](https://prometheus.io/docs/specs/native_histograms/)
- [Google SRE: Monitoring Distributed Systems](https://sre.google/sre-book/monitoring-distributed-systems/)
- [prom-client](https://github.com/siimon/prom-client)

---

← [Log tập trung: thu thập, lưu trữ, truy vấn](05-centralized-logging.md) · [Distributed tracing với OpenTelemetry](07-tracing-opentelemetry.md) →
