---
title: "Resilience: timeout, retry, circuit breaker"
status: done
---

# Resilience: timeout, retry, circuit breaker

> [!summary] Tóm tắt 30 giây
> - Mọi lời gọi qua mạng sẽ có lúc chậm hoặc lỗi. **Luôn đặt timeout.**
> - **Retry** chỉ cho lỗi tạm thời và thao tác idempotent, có **exponential backoff + jitter** và giới hạn.
> - **Circuit breaker** ngừng gọi dịch vụ đang hỏng. **Bulkhead** cô lập tài nguyên. **Fallback** giảm chức năng thay vì sập.

## Mục lục

- [1. Lỗi dây chuyền](#1-lỗi-dây-chuyền)
- [2. Timeout](#2-timeout)
- [3. Retry](#3-retry)
- [4. Circuit breaker](#4-circuit-breaker)
- [5. Bulkhead, load shedding, fallback](#5-bulkhead-load-shedding-fallback)
- [6. NestJS](#6-nestjs)
- [7. Ghép các lớp bảo vệ](#7-ghép-các-lớp-bảo-vệ)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Lỗi dây chuyền

```mermaid
flowchart LR
    A["API"] --> B["Order service"] --> C["Payment chậm 30s"]
```

Payment chậm → request dồn ở Order, giữ connection và bộ nhớ → API cũng nghẽn → cả hệ thống đứng, dù chỉ một chỗ hỏng.

## 2. Timeout

| Loại | Giới hạn |
|---|---|
| Connect timeout | Thời gian thiết lập kết nối |
| Request/total timeout | Toàn bộ một lần gọi |
| Idle timeout | Không có dữ liệu truyền |
| Server timeout | `headersTimeout`, `requestTimeout` của Node chống client chậm |

```ts
// run: timeout.ts
import { createServer } from 'node:http';
import { once } from 'node:events';

const server = createServer(() => {}); // không bao giờ trả lời
server.listen(0);
await once(server, 'listening');
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;

try {
  await fetch(url, { signal: AbortSignal.timeout(100) });
} catch (e) {
  console.log((e as Error).name); // TimeoutError
}
server.closeAllConnections();
server.close();
```

- Chọn giá trị theo latency đo được (ví dụ trên p99.9 một chút), không đoán.
- **Deadline budget**: request tổng 2 giây thì các call con dùng phần còn lại, truyền `AbortSignal` xuống: `AbortSignal.any([reqSignal, AbortSignal.timeout(500)])`.
- Timeout **không** có nghĩa là bên kia chưa làm. Với thao tác ghi cần [idempotency key](../api-design/04-errors-idempotency.md#4-idempotency-key).

## 3. Retry

| Nên retry | Không nên |
|---|---|
| Lỗi kết nối, timeout | `400`, `401`, `403`, `404`, `422` |
| `408`, `429`, `502`, `503`, `504` | Thao tác không idempotent không có key |

**Backoff + jitter** tránh mọi client thử lại cùng lúc (thundering herd). "Full jitter": `random(0, min(cap, base × 2^n))`.

```ts
// run: retry.ts
type Options = { attempts: number; baseMs: number; capMs: number; random?: () => number };

export const backoff = (n: number, o: Options) =>
  Math.floor((o.random ?? Math.random)() * Math.min(o.capMs, o.baseMs * 2 ** n));

async function retry<T>(fn: () => Promise<T>, isTransient: (e: unknown) => boolean, o: Options): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await fn();
    } catch (e) {
      if (n + 1 >= o.attempts || !isTransient(e)) throw e;
      await new Promise((r) => setTimeout(r, backoff(n, o)));
    }
  }
}

const opts = { attempts: 4, baseMs: 100, capMs: 300, random: () => 0.999 };
console.log([0, 1, 2, 3].map((n) => backoff(n, opts)).join()); // 99,199,299,299

let calls = 0;
const value = await retry(
  async () => { if (++calls < 3) throw new Error('503'); return 'ok'; },
  (e) => (e as Error).message === '503',
  { attempts: 4, baseMs: 5, capMs: 20 },
);
console.log(value, calls); // ok 3
```

**Retry khuếch đại tải**: 3 tầng, mỗi tầng thử 3 lần thì tầng cuối nhận tới 27 request. Chỉ retry ở **một tầng**, dùng **retry budget** (ví dụ retry không quá 10% lưu lượng), và tôn trọng `Retry-After`.

## 4. Circuit breaker

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: lỗi vượt ngưỡng
    Open --> HalfOpen: hết thời gian chờ
    HalfOpen --> Closed: thử thành công
    HalfOpen --> Open: thử thất bại
```

- **Closed**: gọi bình thường, đếm lỗi.
- **Open**: fail ngay, không gọi.
- **Half-open**: cho vài request thăm dò.

```ts
// run: breaker.ts
function breaker<T>(fn: () => Promise<T>, threshold: number, coolDownMs: number, now = Date.now) {
  let failures = 0;
  let openedAt = 0;
  let probing = false;
  return async (): Promise<T> => {
    const open = failures >= threshold;
    if (open && (now() - openedAt < coolDownMs || probing)) throw new Error('circuit open');
    if (open) probing = true; // half-open: chỉ một request thăm dò
    try {
      const value = await fn();
      failures = 0;
      return value;
    } catch (e) {
      failures++;
      if (failures >= threshold) openedAt = now();
      throw e;
    } finally {
      probing = false;
    }
  };
}

let clock = 0;
let healthy = false;
let calls = 0;
const call = breaker(async () => { calls++; if (!healthy) throw new Error('down'); return 'ok'; }, 2, 1000, () => clock);
const attempt = () => call().catch((e: Error) => e.message);

console.log(await attempt(), await attempt(), await attempt()); // down down circuit open
console.log(calls); // 2
healthy = true;
clock = 1500;
console.log(await attempt()); // ok
```

Bản production tính **tỉ lệ lỗi trong cửa sổ trượt** và có ngưỡng số request tối thiểu. Thư viện Node: `opossum`, `cockatiel`.

```ts
import CircuitBreaker from 'opossum';

const paymentBreaker = new CircuitBreaker((orderId: string) => payments.charge(orderId), {
  timeout: 2000,
  errorThresholdPercentage: 50,
  resetTimeout: 10_000,
});
paymentBreaker.fallback(() => ({ status: 'pending' }));
await paymentBreaker.fire('o_1');
```

`timeout` của opossum chỉ ngừng **chờ**, không huỷ request: vẫn cần `AbortSignal` ở lời gọi thật.

## 5. Bulkhead, load shedding, fallback

- **Bulkhead**: pool/giới hạn đồng thời riêng cho từng dependency, một cái chậm không ăn hết tài nguyên.
- **Load shedding**: quá tải thì từ chối sớm (`503` + `Retry-After`) hơn là nhận rồi timeout hết. Ưu tiên request quan trọng.
- **Backpressure**: hàng đợi có giới hạn. Hàng đợi vô hạn chỉ hoãn sự cố.
- **Fallback / graceful degradation**: gợi ý sản phẩm lỗi thì trả danh sách phổ biến. Thanh toán lỗi thì **không** giả vờ thành công.
- **Đo**: tỉ lệ timeout, số retry, trạng thái breaker phải có metric và cảnh báo, xem [Logging](../logging/01-logging.md).

## 6. NestJS

Interceptor giới hạn thời gian handler:

```ts
import {
  CallHandler, ExecutionContext, Injectable, NestInterceptor, RequestTimeoutException,
} from '@nestjs/common';
import { catchError, throwError, timeout, TimeoutError } from 'rxjs';

@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  intercept(_: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      timeout(5000),
      catchError((e) =>
        throwError(() => (e instanceof TimeoutError ? new RequestTimeoutException() : e)),
      ),
    );
  }
}
```

Nó chỉ trả lỗi cho client, công việc bên dưới vẫn chạy tiếp nếu không truyền `AbortSignal`. Với lỗi do upstream chậm, `504` diễn đạt đúng hơn `408` (dùng `GatewayTimeoutException`).

## 7. Ghép các lớp bảo vệ

Thứ tự từ ngoài vào: **deadline tổng → retry → circuit breaker → timeout mỗi lần thử → lời gọi**.

```mermaid
flowchart LR
    D["Deadline tổng 2s"] --> R["Retry tối đa 2 lần"] --> B["Circuit breaker"] --> T["Timeout 500ms mỗi lần"] --> C["Gọi dịch vụ"]
```

```ts
// run: deadline.ts
const slow = (ms: number, signal: AbortSignal) =>
  new Promise<string>((resolve, reject) => {
    const t = setTimeout(() => resolve('ok'), ms);
    signal.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason); }, { once: true });
  });

async function callWithBudget(totalMs: number, perTryMs: number, latencies: number[]) {
  const total = AbortSignal.timeout(totalMs);
  let tries = 0;
  for (const latency of latencies) {
    if (total.aborted) break;
    tries++;
    try {
      const signal = AbortSignal.any([total, AbortSignal.timeout(perTryMs)]);
      return `${await slow(latency, signal)} sau ${tries} lần`;
    } catch {
      // lần này quá hạn, thử tiếp nếu còn budget
    }
  }
  return `hết budget sau ${tries} lần`;
}

console.log(await callWithBudget(1000, 50, [300, 10])); // ok sau 2 lần
console.log(await callWithBudget(80, 50, [300, 300, 300])); // hết budget sau 2 lần
```

Kiểm thử resilience bằng cách chủ động tiêm lỗi (thêm latency, ngắt dependency) ở môi trường thử, và quan sát breaker, retry, cảnh báo có phản ứng như thiết kế.

## 8. Lỗi thường gặp

❌ `await fetch(url)` không signal: mặc định có thể chờ hàng phút.

❌ Retry ngay lập tức, vô hạn.

❌ Retry `POST` thanh toán không có idempotency key.

❌ Một breaker chung cho mọi dependency.

❌ Fallback che lỗi âm thầm, không ai biết hệ thống đang chạy chế độ suy giảm.

## 9. Câu hỏi phỏng vấn

> [!question]- Service phụ thuộc bị chậm, bạn bảo vệ hệ thống thế nào
> Timeout theo budget, circuit breaker, giới hạn đồng thời (bulkhead), fallback hoặc chuyển sang queue, cảnh báo.

> [!question]- Vì sao cần jitter
> Không có jitter, các client lỗi cùng lúc sẽ thử lại cùng lúc theo cùng chu kỳ, tạo đỉnh tải đánh gục dịch vụ vừa hồi phục.

> [!question]- Circuit breaker khác retry
> Retry hy vọng lỗi thoáng qua sẽ hết. Breaker giả định lỗi còn kéo dài nên ngừng gọi. Hai cái bổ sung nhau.

## Tham khảo

- [AWS Builders' Library: Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)
- [Martin Fowler: CircuitBreaker](https://martinfowler.com/bliki/CircuitBreaker.html)
- [MDN: AbortSignal.timeout](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static)
- [opossum](https://nodeshift.dev/opossum/), [cockatiel](https://github.com/connor4312/cockatiel)

---

Bài trước: [Concurrency và transaction](./06-concurrency-transactions.md) · Bài sau: [System design cơ bản](./08-system-design.md)
