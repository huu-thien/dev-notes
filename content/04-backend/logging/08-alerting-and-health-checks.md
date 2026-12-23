---
title: "Alerting, SLO và health check"
status: done
---

# Alerting, SLO và health check

> [!summary] Tóm tắt 30 giây
> - Cảnh báo theo **triệu chứng người dùng thấy** (lỗi, chậm), không theo mọi nguyên nhân.
> - **SLI** là số đo, **SLO** là mục tiêu, **error budget** là phần được phép sai.
> - **Liveness**: process còn sống không (fail thì restart). **Readiness**: nhận traffic được không (fail thì ngừng gửi request).
> - Tắt êm: nhận `SIGTERM`, báo chưa sẵn sàng, xử lý nốt, đóng kết nối.

## Mục lục

- [1. SLI, SLO, error budget](#1-sli-slo-error-budget)
- [2. Cảnh báo tốt](#2-cảnh-báo-tốt)
- [3. Liveness, readiness, startup](#3-liveness-readiness-startup)
- [4. Tự viết health check và tắt êm](#4-tự-viết-health-check-và-tắt-êm)
- [5. @nestjs/terminus](#5-nestjsterminus)
- [6. Kubernetes](#6-kubernetes)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. SLI, SLO, error budget

| | Ví dụ |
|---|---|
| SLI | Tỉ lệ request không lỗi 5xx và nhanh hơn 500 ms |
| SLO | 99,9% trong 30 ngày |
| SLA | Cam kết hợp đồng với khách, thường lỏng hơn SLO |
| Error budget | 0,1% được phép xấu |

```ts
// chạy: node budget.ts
const slo = 0.999;
const minutes = 30 * 24 * 60;
console.log(((1 - slo) * minutes).toFixed(1)); // 43.2

const errorRatio = 0.0144; // tỉ lệ lỗi đo được trong 1 giờ
const burnRate = errorRatio / (1 - slo);
console.log(burnRate.toFixed(1)); // 14.4
console.log((minutes / 60 / burnRate).toFixed(0)); // 50
```

Burn rate 14,4 nghĩa là cứ đà này budget của 30 ngày hết sau 50 giờ.

## 2. Cảnh báo tốt

| Nguyên tắc | |
|---|---|
| Hành động được | Nhận báo thì phải có việc để làm |
| Triệu chứng trước | "Checkout lỗi 5%" hơn "CPU 80%" |
| Có mức độ | Page (gọi dậy) khác ticket |
| Có runbook | Link cách xử lý ngay trong cảnh báo |
| Nhiều cửa sổ thời gian | Burn rate ngắn và dài cùng vượt để bớt báo giả |

```yaml
# Prometheus alerting rule
groups:
  - name: orders
    rules:
      - alert: HighErrorBudgetBurn
        expr: |
          (sum(rate(http_requests_total{status=~"5.."}[1h])) / sum(rate(http_requests_total[1h]))) > 14.4 * 0.001
          and
          (sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))) > 14.4 * 0.001
        labels:
          severity: page
        annotations:
          runbook_url: https://wiki.example.com/runbooks/orders-errors
```

**Alert fatigue**: cảnh báo ồn khiến người ta bỏ qua cả cảnh báo thật. Định kỳ xoá cảnh báo không ai hành động. Nên cảnh báo cả khi **mất dữ liệu** (`absent()`).

Sự kiện bảo mật cần cảnh báo: đăng nhập thất bại tăng đột biến, [refresh token reuse](../auth/05-access-and-refresh-tokens.md), thay đổi quyền admin.

## 3. Liveness, readiness, startup

| Probe | Câu hỏi | Fail thì | Kiểm gì |
|---|---|---|---|
| Liveness | Có kẹt không? | Restart container | **Không** kiểm dependency |
| Readiness | Phục vụ được không? | Rút khỏi load balancer | Dependency bắt buộc |
| Startup | Khởi động xong chưa? | Hoãn hai probe trên | App nạp chậm |

> [!warning]
> Liveness kiểm database: DB chập chờn làm **mọi** pod restart cùng lúc, biến sự cố nhỏ thành lớn.

## 4. Tự viết health check và tắt êm

```ts
// chạy: node health.ts
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

let shuttingDown = false;
let dbUp = true;

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms).unref())]);
const pingDb = async () => {
  if (!dbUp) throw new Error('down');
};

const server = createServer(async (req, res) => {
  if (req.url === '/health/live') return res.writeHead(200).end();
  try {
    if (shuttingDown) throw new Error('shutting down');
    await withTimeout(pingDb(), 500);
    res.writeHead(200).end();
  } catch {
    res.writeHead(503).end(); // không lộ chi tiết nội bộ
  }
});

server.listen(0, async () => {
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/health`;
  const status = async (p: string) => (await fetch(url + p)).status;

  console.log(await status('/ready')); // 200
  dbUp = false;
  console.log(await status('/ready'), await status('/live')); // 503 200
  dbUp = true;
  shuttingDown = true; // thật thì đặt trong process.on('SIGTERM')
  console.log(await status('/ready')); // 503
  server.close(() => console.log('closed')); // closed
});
```

## 5. @nestjs/terminus

`@nestjs/terminus` 12.2.1:

```ts
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly queue: QueueHealthIndicator,
  ) {}

  @Get('live')
  @HealthCheck()
  live() {
    return this.health.check([]);
  }

  @Get('ready')
  @HealthCheck()
  ready() {
    return this.health.check([() => this.queue.isHealthy('queue')]);
  }
}

@Injectable()
export class QueueHealthIndicator {
  constructor(
    private readonly indicators: HealthIndicatorService,
    @InjectQueue('emails') private readonly queue: Queue,
  ) {}

  isHealthy(key: string) {
    return this.indicators
      .check(key)
      .attempt(() => this.queue.getWaitingCount()) // ném lỗi thì thành down
      .withTimeout('1s');
  }
}
```

```ts
// health.module.ts
TerminusModule.forRoot({ gracefulShutdownTimeoutMs: 5000 });

// main.ts
app.enableShutdownHooks();
```

Theo tài liệu hiện hành: v12 đã **bỏ API indicator cũ** (`HealthIndicator`, `HealthCheckError`), `HttpHealthIndicator` bị deprecated (dùng `FetchHealthIndicator`), và độ trễ tắt chỉ áp dụng với `SIGTERM`. Nếu có guard toàn cục, mở route health (`@Public()`), nhưng đừng để response lộ thông tin ra internet.

## 6. Kubernetes

```yaml
livenessProbe:
  httpGet: { path: /health/live, port: 3000 }
  periodSeconds: 10
  failureThreshold: 3
readinessProbe:
  httpGet: { path: /health/ready, port: 3000 }
  periodSeconds: 5
startupProbe:
  httpGet: { path: /health/live, port: 3000 }
  failureThreshold: 30
  periodSeconds: 2
```

## 7. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Health luôn trả 200 | Readiness kiểm thật |
| Check không timeout | Timeout ngắn hơn probe |
| Readiness kiểm cả dịch vụ tuỳ chọn | Chỉ dependency bắt buộc |
| Thoát ngay khi `SIGTERM` | Drain trước |
| Mọi cảnh báo gửi một kênh | Phân mức |

## 8. Câu hỏi phỏng vấn

> [!question]- Liveness và readiness khác gì?
> Liveness quyết định restart, readiness quyết định có gửi traffic. Dependency hỏng thì ảnh hưởng readiness, không nên liveness.

> [!question]- Graceful shutdown gồm gì?
> Nhận `SIGTERM`, readiness trả lỗi, ngừng nhận kết nối mới, chờ request và job đang chạy, đóng DB, flush log và span, thoát trong thời hạn.

## Tham khảo

- [Google SRE Workbook: Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/)
- [NestJS: Terminus](https://docs.nestjs.com/recipes/terminus)
- [Kubernetes probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/)

---

← [Distributed tracing với OpenTelemetry](07-tracing-opentelemetry.md) · [Câu hỏi phỏng vấn Logging và Observability](09-interview-questions.md) →
