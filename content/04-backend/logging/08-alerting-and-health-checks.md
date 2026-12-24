---
title: "Alerting, SLO và health check"
status: done
---

# Alerting, SLO và health check

> [!summary] Tóm tắt
> - Alert theo **symptom người dùng thấy** (lỗi, chậm), không theo mọi nguyên nhân.
> - **SLI** là số đo, **SLO** là mục tiêu, **error budget** là phần được phép sai.
> - **Liveness**: process còn sống không (fail thì restart). **Readiness**: nhận traffic được không (fail thì ngừng gửi request).
> - Graceful shutdown: nhận `SIGTERM`, báo not ready, xử lý nốt, đóng connection.

## Mục lục

- [1. SLI, SLO, error budget](#1-sli-slo-error-budget)
- [2. Alert tốt](#2-alert-tốt)
- [3. Liveness, readiness, startup](#3-liveness-readiness-startup)
- [4. Tự viết health check và graceful shutdown](#4-tự-viết-health-check-và-graceful-shutdown)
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

Không có SLO thì không biết "1% lỗi" là chuyện nhỏ hay sự cố. Error budget biến nó thành số: với 10 triệu request một tháng và SLO 99,9%, được phép hỏng 10.000 request. **Burn rate** là tốc độ tiêu budget: 1 nghĩa là vừa hết đúng cuối kỳ.

```ts
// chạy: node budget.ts
const slo = 0.999;
const minutes = 30 * 24 * 60;
console.log(((1 - slo) * minutes).toFixed(1)); // 43.2

const errorRatio = 0.0144; // tỉ lệ lỗi đo được trong 1 giờ
const burnRate = errorRatio / (1 - slo);
console.log(burnRate.toFixed(1)); // 14.4
console.log((minutes / 60 / burnRate).toFixed(0)); // 50
console.log(((burnRate * 1) / (30 * 24)).toFixed(2)); // 0.02
```

Burn rate 14,4 nghĩa là cứ đà này budget của 30 ngày hết sau 50 giờ; riêng 1 giờ đã tiêu 2% budget.

## 2. Alert tốt

| Nguyên tắc | |
|---|---|
| Actionable | Nhận alert thì phải có việc để làm |
| Symptom trước | "Checkout lỗi 5%" hơn "CPU 80%" |
| Có severity | Page (gọi dậy) khác ticket |
| Có runbook | Link cách xử lý ngay trong alert |
| Nhiều time window | Window dài và ngắn cùng vượt ngưỡng |

Ngưỡng cố định một cửa sổ luôn đánh đổi: cửa sổ ngắn báo nhanh nhưng kêu vì một spike 30 giây; cửa sổ dài ít báo giả nhưng phát hiện muộn và còn kêu lâu sau khi đã sửa. Ghép hai cửa sổ: window **dài** chứng minh đủ budget đã bị đốt, window **ngắn** chứng minh việc đó **vẫn đang** xảy ra. SRE Workbook gợi ý cho SLO 99,9%:

| Severity | Window dài / ngắn | Burn rate | Budget đã tiêu |
|---|---|---|---|
| Page | 1 giờ / 5 phút | 14,4 | 2% |
| Page | 6 giờ / 30 phút | 6 | 5% |
| Ticket | 3 ngày / 6 giờ | 1 | 10% |

Hàng đầu viết thành rule:

```yaml
# Prometheus alerting rule
groups:
  - name: orders
    rules:
      - alert: HighErrorBudgetBurn
        expr: |
          (
            sum(rate(http_request_duration_seconds_count{status=~"5.."}[1h]))
              / sum(rate(http_request_duration_seconds_count[1h]))
          ) > 14.4 * 0.001
          and
          (
            sum(rate(http_request_duration_seconds_count{status=~"5.."}[5m]))
              / sum(rate(http_request_duration_seconds_count[5m]))
          ) > 14.4 * 0.001
        labels:
          severity: page
        annotations:
          runbook_url: https://wiki.example.com/runbooks/orders-errors
```

Lỗi 100% thì tỉ lệ của window 1 giờ vượt 1,44% sau chưa tới 1 phút. Sửa xong, window 5 phút tụt trước, alert tắt. Service rất ít traffic cần thêm điều kiện số request tối thiểu, vì 1 lỗi trong 3 request là 33%.

**Alert fatigue**: alert ồn khiến người ta bỏ qua cả alert thật. Định kỳ xoá alert không ai hành động. Cần alert cả khi **mất dữ liệu** (`absent()`): target chết thì không có series, biểu thức so sánh không trả kết quả và không kêu.

Security event cần alert: đăng nhập thất bại tăng đột biến, [refresh token reuse](../auth/05-access-and-refresh-tokens.md), thay đổi quyền admin.

## 3. Liveness, readiness, startup

| Probe | Câu hỏi | Fail thì | Kiểm gì |
|---|---|---|---|
| Liveness | Có kẹt không? | Restart container | **Không** kiểm dependency |
| Readiness | Phục vụ được không? | Rút khỏi Service endpoints | Dependency bắt buộc |
| Startup | Khởi động xong chưa? | Restart nếu quá hạn; hoãn hai probe trên | App nạp chậm |

kubelet gọi probe định kỳ (`periodSeconds`, mặc định 10), chờ tối đa `timeoutSeconds` (mặc định 1), và chỉ hành động sau `failureThreshold` lần fail liên tiếp (mặc định 3). Với mặc định, phát hiện một process kẹt mất khoảng 20 đến 30 giây.

Liveness **restart** để thoát trạng thái mà chỉ restart mới sửa được: deadlock, event loop kẹt vĩnh viễn. Readiness **không restart**: pod vẫn chạy, chỉ không nhận traffic mới, và tự quay lại khi probe pass.

> [!warning]
> Liveness kiểm database: DB chập chờn làm **mọi** pod restart cùng lúc. Restart không sửa được database, các pod khởi động lại còn dồn connection vào nó, biến sự cố nhỏ thành lớn.

Hai trường hợp khó:

- **Quá tải:** event loop bận làm liveness timeout, pod bị restart, traffic dồn sang pod còn lại, chúng lại timeout. Cho liveness ngưỡng rộng hơn readiness, và endpoint liveness phải làm gần như không gì cả.
- **Dependency chung hỏng:** mọi pod cùng not ready thì Service không còn endpoint, mọi route đều lỗi, kể cả route không cần dependency đó. Chỉ đưa vào readiness thứ mà thiếu nó pod **không phục vụ được gì**; phần còn lại xử lý bằng timeout, circuit breaker và trả lỗi cho đúng route.

## 4. Tự viết health check và graceful shutdown

Khi pod bị xoá trên Kubernetes, hai việc diễn ra **song song**: kubelet chạy `preStop` rồi gửi `SIGTERM`; control plane đánh dấu endpoint của pod là terminating (`ready: false`) và load balancer dần cập nhật. Vì không đợi nhau, trong vài giây sau `SIGTERM` pod vẫn có thể nhận request mới. Hết `terminationGracePeriodSeconds` (mặc định 30, tính cả `preStop`) thì `SIGKILL`.

Trình tự đúng:

1. Nhận `SIGTERM`, readiness trả `503`.
2. Chờ vài giây cho load balancer rút pod (trong app, hoặc bằng `preStop` sleep).
3. `server.close()`: ngừng nhận connection mới, đóng keep-alive idle (Node 19+), request đang chạy được hoàn tất.
4. Dừng consumer, chờ job đang chạy.
5. Đóng database, flush log và span, thoát.

```ts
// chạy: node health.ts
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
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
  if (req.url === '/slow') {
    await sleep(100);
    return res.end('done');
  }
  try {
    if (shuttingDown) throw new Error('shutting down');
    await withTimeout(pingDb(), 500);
    res.writeHead(200).end();
  } catch {
    res.writeHead(503).end(); // không lộ chi tiết nội bộ
  }
});

await new Promise<void>((r) => server.listen(0, r));
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const status = async (p: string) => (await fetch(url + p)).status;

console.log(await status('/health/ready')); // 200
dbUp = false;
console.log(await status('/health/ready'), await status('/health/live')); // 503 200
dbUp = true;

async function shutdown() {
  shuttingDown = true;
  await sleep(50); // thật thì vài giây, chờ load balancer
  await new Promise((r) => server.close(r)); // chờ request đang chạy
}

const inFlight = fetch(url + '/slow').then((r) => r.text());
await sleep(10);
const done = shutdown(); // thật thì gọi trong process.once('SIGTERM', ...)
console.log(await status('/health/ready')); // 503
console.log(await inFlight); // done
await done;
console.log(await status('/health/live').catch(() => 'refused')); // refused
```

Đặt thêm deadline trong app (ví dụ tự thoát sau 25 giây) để một request treo không đẩy bạn tới `SIGKILL` mà chưa kịp flush. App phải thật sự nhận được signal: nếu process 1 trong container là shell (`CMD npm start` hay dạng shell form), `SIGTERM` có thể không tới Node.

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
      .attempt(() => this.queue.getWaitingCount()) // throw thì thành down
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

`check([...])` chạy các indicator, một cái down thì trả `503`. `enableShutdownHooks()` cần để Nest nghe signal và gọi lifecycle hook (`onModuleDestroy`, `onApplicationShutdown`). `gracefulShutdownTimeoutMs` là khoảng trễ trước khi tắt, ứng với bước 2 ở mục 4.

Theo tài liệu hiện hành: v12 đã **bỏ API indicator cũ** (`HealthIndicator`, `HealthCheckError`), `HttpHealthIndicator` bị deprecated (dùng `FetchHealthIndicator`), và độ trễ tắt chỉ áp dụng với `SIGTERM`. Nếu có global guard, mở route health (`@Public()`), nhưng đừng để response lộ thông tin ra internet.

Timeout trong indicator (1s) bằng `timeoutSeconds` mặc định của probe: nên đặt timeout trong app **ngắn hơn**, hoặc tăng `timeoutSeconds`, để app kịp trả `503` thay vì bị tính là không phản hồi.

## 6. Kubernetes

```yaml
terminationGracePeriodSeconds: 30
containers:
  - name: api
    livenessProbe:
      httpGet: { path: /health/live, port: 3000 }
      periodSeconds: 10
      failureThreshold: 3
    readinessProbe:
      httpGet: { path: /health/ready, port: 3000 }
      periodSeconds: 5
      timeoutSeconds: 2
    startupProbe:
      httpGet: { path: /health/live, port: 3000 }
      failureThreshold: 30
      periodSeconds: 2
```

`startupProbe` này cho app tối đa 30 × 2 = 60 giây để lên; trong lúc đó liveness chưa chạy, nên không cần đặt `initialDelaySeconds` dài. Nếu chờ load balancer bằng `lifecycle.preStop.sleep.seconds` (cần cluster đủ mới, kiểm tra version), thì không chờ lần nữa trong app.

## 7. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Health luôn trả 200 | Readiness kiểm thật |
| Check không timeout | Timeout ngắn hơn probe |
| Readiness kiểm cả dependency tuỳ chọn | Chỉ dependency bắt buộc |
| Thoát ngay khi `SIGTERM` | Drain trước |
| Mọi alert gửi một channel | Phân severity |

## 8. Câu hỏi phỏng vấn

> [!question]- Liveness và readiness khác gì?
> Liveness quyết định restart, readiness quyết định có gửi traffic. Dependency hỏng thì ảnh hưởng readiness, không nên ảnh hưởng liveness.

> [!question]- Graceful shutdown gồm gì?
> Nhận `SIGTERM`, readiness trả lỗi, chờ load balancer rút, ngừng nhận connection mới, chờ request và job đang chạy, đóng DB, flush log và span, thoát trong grace period.

> [!question]- Vì sao alert cần hai time window?
> Window dài lọc spike ngắn, window ngắn xác nhận sự cố còn đang diễn ra và giúp alert tắt nhanh sau khi sửa.

## Tham khảo

- [Google SRE Workbook: Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/)
- [NestJS: Terminus](https://docs.nestjs.com/recipes/terminus)
- [Kubernetes probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/)
- [Kubernetes: Pod termination](https://kubernetes.io/docs/concepts/workloads/pods/pod-termination/)

---

← [Distributed tracing với OpenTelemetry](07-tracing-opentelemetry.md) · [Câu hỏi phỏng vấn Logging và Observability](09-interview-questions.md) →
