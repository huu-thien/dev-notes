---
title: "Resilience: timeout, retry, circuit breaker"
status: done
---

# Resilience: timeout, retry, circuit breaker

> [!summary] Tóm tắt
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

Payment **chậm** nguy hiểm hơn payment **chết**: connection bị từ chối thì lỗi trả về trong vài mili giây, còn chậm thì mỗi request giữ tài nguyên suốt thời gian chờ. Theo Little's law (số request đang xử lý = throughput × latency): 100 request/giây, payment bình thường 0,2 giây thì có khoảng 20 request đang chờ; tăng lên 30 giây thì có 3000. Order service hết connection và memory, các endpoint không liên quan tới payment cũng đứng, rồi API gọi Order cũng nghẽn theo. Một chỗ hỏng kéo sập cả chuỗi.

## 2. Timeout

| Loại | Giới hạn |
|---|---|
| Connect timeout | Thời gian thiết lập connection |
| Request/total timeout | Toàn bộ một lần gọi |
| Idle timeout | Khoảng im lặng không có dữ liệu truyền |
| Server timeout | `headersTimeout`, `requestTimeout` của Node chống client gửi chậm |

Mặc định thường quá dài cho một API: `fetch` của Node (undici) có connect timeout 10 giây, headers timeout và body timeout 300 giây. Idle timeout không thay được total timeout: server nhỏ giọt 1 byte mỗi vài giây thì không bao giờ "idle".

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

- **Chọn giá trị** theo latency đo được: đặt trên p99 hoặc p99.9 của dependency một khoảng, tuỳ bạn chấp nhận bao nhiêu request bị cắt oan. Quá ngắn thì tự tạo lỗi và retry thêm tải; quá dài thì tài nguyên bị giữ.
- **Deadline budget**: request tổng 2 giây, đã mất 1,5 giây ở bước trước thì bước sau chỉ còn 0,5 giây. Truyền `AbortSignal` xuống: `AbortSignal.any([reqSignal, AbortSignal.timeout(500)])`. Giữa các service, truyền phần còn lại qua header hoặc gRPC deadline.
- Timeout **không** có nghĩa là bên kia chưa làm. Request có thể đã tới và đang trừ tiền, chỉ response là chưa về. Với thao tác ghi cần [idempotency key](../api-design/04-errors-idempotency.md#4-idempotency-key).
- Huỷ ở client không tự dừng việc ở server. Server phải nghe sự kiện đóng connection và truyền signal tới query, nếu không vẫn làm xong một kết quả không ai nhận.

## 3. Retry

| Nên retry | Không nên |
|---|---|
| Lỗi connection, timeout | `400`, `401`, `403`, `404`, `422` |
| `408`, `429`, `502`, `503`, `504` | Thao tác không idempotent không có key |

Retry giúp khi lỗi **thoáng qua và độc lập**: một instance vừa restart, một gói tin mất. Nó làm hại khi lỗi do **quá tải**: mỗi lần thử là thêm tải cho thứ đang không chịu nổi.

**Backoff + jitter**. Exponential backoff giãn khoảng chờ để bên kia có thời gian hồi phục. Nhưng 1000 client cùng lỗi lúc t = 0 sẽ cùng thử lại đúng lúc t = 100 ms, 300 ms, 700 ms: những đợt sóng đồng bộ (thundering herd). "Full jitter" lấy khoảng chờ ngẫu nhiên `random(0, min(cap, base × 2^n))` để rải đều ra.

```ts
// run: retry.ts
type Options = { attempts: number; baseMs: number; capMs: number; random?: () => number };

const backoff = (n: number, o: Options) =>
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

`attempts: 4` là **tổng** số lần gọi (1 lần đầu + 3 retry).

**Retry khuếch đại tải**: A gọi B gọi C gọi D, mỗi tầng thử tối đa 3 lần. D lỗi thì một request của người dùng thành 3 × 3 × 3 = 27 lời gọi vào D. Chỉ retry ở **một tầng**, dùng **retry budget** (ví dụ retry không quá 10% lưu lượng: bình thường đủ dùng, khi mọi thứ lỗi thì tải chỉ tăng 10%), và tôn trọng `Retry-After`.

## 4. Circuit breaker

Timeout giới hạn **mỗi** lời gọi. Khi dependency hỏng hẳn, vẫn có hàng nghìn request mỗi cái chờ đủ timeout để nhận cùng một lỗi. Circuit breaker nhớ kết quả gần đây và **fail fast**.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: lỗi vượt ngưỡng
    Open --> HalfOpen: hết thời gian chờ
    HalfOpen --> Closed: thử thành công
    HalfOpen --> Open: thử thất bại
```

| Trạng thái | Lời gọi | Đếm | Rời đi khi |
|---|---|---|---|
| **Closed** | Đi bình thường | Lỗi trong cửa sổ | Tỉ lệ lỗi vượt ngưỡng |
| **Open** | Fail ngay, không chạm mạng | Không | Hết `resetTimeout` |
| **Half-open** | Chỉ vài request thăm dò | Kết quả thăm dò | Thành công → Closed; lỗi → Open |

Half-open cần giới hạn số thăm dò: mở hết cổng ngay thì toàn bộ tải dồn vào một dịch vụ vừa ngóc dậy.

```ts
// run: breaker.ts
function breaker<T>(fn: () => Promise<T>, threshold: number, coolDownMs: number, now = Date.now) {
  let failures = 0;
  let openedAt = 0;
  let probing = false;
  return async (): Promise<T> => {
    const open = failures >= threshold;
    if (open && (now() - openedAt < coolDownMs || probing)) throw new Error('circuit open');
    const isProbe = open; // half-open: chỉ một request thăm dò
    if (isProbe) probing = true;
    try {
      const value = await fn();
      failures = 0;
      return value;
    } catch (e) {
      failures++;
      if (failures >= threshold) openedAt = now();
      throw e;
    } finally {
      if (isProbe) probing = false;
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
clock = 1500;
console.log(await attempt()); // down  (thăm dò thất bại: mở lại)
console.log(await attempt(), calls); // circuit open 3
healthy = true;
clock = 3000;
console.log(await attempt()); // ok
```

Demo đếm lỗi **liên tiếp** cho dễ hiểu. Bản production tính **tỉ lệ lỗi trong cửa sổ trượt** và có ngưỡng số request tối thiểu, để 1 lỗi trên 1 request lúc nửa đêm không mở mạch. Cũng nên chọn lỗi nào được tính: `404` hay lỗi validation là dependency đang hoạt động đúng. Trạng thái breaker nằm trong memory của từng instance, mỗi instance tự phát hiện.

Thư viện Node: `opossum`, `cockatiel`.

```ts
import CircuitBreaker from 'opossum';

const paymentBreaker = new CircuitBreaker((orderId: string) => payments.charge(orderId), {
  timeout: 2000,
  errorThresholdPercentage: 50,
  volumeThreshold: 20,
  resetTimeout: 10_000,
});
paymentBreaker.fallback(() => ({ status: 'pending' }));
await paymentBreaker.fire('o_1');
```

`timeout` của opossum chỉ ngừng **chờ**, không huỷ request: vẫn cần `AbortSignal` ở lời gọi thật. Fallback trả `pending` chỉ đúng khi có cơ chế xử lý tiếp (queue, đối soát theo idempotency key); không thì đó là nói dối người dùng.

## 5. Bulkhead, load shedding, fallback

- **Bulkhead**: pool/giới hạn đồng thời riêng cho từng dependency. Payment được tối đa 20 lời gọi đồng thời; chậm thì 20 slot đó bị chiếm, request thứ 21 fail ngay, còn catalog vẫn chạy.
- **Load shedding**: quá tải thì từ chối sớm (`503` + `Retry-After`) hơn là nhận hết rồi timeout hết. Ưu tiên request quan trọng (checkout trước gợi ý sản phẩm).
- **Backpressure**: queue có giới hạn. Queue vô hạn chỉ hoãn sự cố: request chờ 30 giây trong queue thì client đã bỏ đi, server vẫn làm việc vô ích.
- **Fallback / graceful degradation**: gợi ý sản phẩm lỗi thì trả danh sách phổ biến. Thanh toán lỗi thì **không** giả vờ thành công.
- **Đo**: tỉ lệ timeout, số retry, trạng thái breaker phải có metric và cảnh báo, xem [Logging](../logging/01-logging.md).

```ts
// run: bulkhead.ts
import { setTimeout as sleep } from 'node:timers/promises';

function bulkhead(limit: number) {
  let active = 0;
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= limit) throw new Error('bulkhead full');
    active++;
    try { return await fn(); } finally { active--; }
  };
}

const payment = bulkhead(2);
const slow = () => sleep(20).then(() => 'ok');
const results = await Promise.allSettled([payment(slow), payment(slow), payment(slow)]);
console.log(results.map((r) => (r.status === 'fulfilled' ? r.value : r.reason.message)).join()); // ok,ok,bulkhead full
```

Ở mức nhiều service, xem [Resilience trong hệ nhiều service](../../06-architecture/microservices/10-resilience.md).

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

Nó chỉ trả lỗi cho client, công việc bên dưới vẫn chạy tiếp nếu không truyền `AbortSignal`. `408` nghĩa là client gửi request quá chậm; lỗi do upstream chậm thì `504` diễn đạt đúng hơn (dùng `GatewayTimeoutException`).

## 7. Ghép các lớp bảo vệ

Thứ tự từ ngoài vào: **deadline tổng → retry → circuit breaker → timeout mỗi lần thử → lời gọi**.

```mermaid
flowchart LR
    D["Deadline tổng 2s"] --> R["Retry, tối đa 3 lần gọi"] --> B["Circuit breaker"] --> T["Timeout 500ms mỗi lần"] --> C["Gọi dịch vụ"]
```

Thứ tự này có lý do: breaker nằm **trong** retry nên mỗi lần thử đều được đếm, và khi mạch mở thì lỗi `circuit open` không được coi là transient (retry ngay cũng vô ích). Timeout nằm trong cùng để breaker thấy được lần chậm như một lỗi. Deadline ở ngoài để tổng thời gian không vượt mức client còn chờ, dù còn lượt retry.

```ts
// run: deadline.ts
const slow = (ms: number, signal: AbortSignal) =>
  new Promise<string>((resolve, reject) => {
    signal.throwIfAborted();
    const onAbort = () => { clearTimeout(t); reject(signal.reason); };
    const t = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve('ok'); }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });

async function callWithBudget(totalMs: number, perTryMs: number, latencies: number[]) {
  const total = AbortSignal.timeout(totalMs);
  let tries = 0;
  for (const latency of latencies) { // bỏ backoff cho gọn
    if (total.aborted) break;
    tries++;
    try {
      const signal = AbortSignal.any([total, AbortSignal.timeout(perTryMs)]);
      return `${await slow(latency, signal)} sau ${tries} lần`;
    } catch {
      // lần này quá hạn, thử tiếp nếu còn budget
    }
  }
  return `thất bại sau ${tries} lần`;
}

console.log(await callWithBudget(1000, 50, [300, 10])); // ok sau 2 lần
console.log(await callWithBudget(80, 50, [300, 300, 300])); // thất bại sau 2 lần
```

Dòng thứ hai: lần 1 dùng 50 ms, lần 2 chỉ còn 30 ms budget, không có lần 3.

Kiểm thử resilience bằng cách chủ động tiêm lỗi (thêm latency, ngắt dependency) ở môi trường thử, và quan sát breaker, retry, cảnh báo có phản ứng như thiết kế.

## 8. Lỗi thường gặp

❌ `await fetch(url)` không signal: có thể chờ hàng phút.

❌ Retry ngay lập tức, vô hạn.

❌ Retry `POST` thanh toán không có idempotency key.

❌ Một breaker chung cho mọi dependency: một cái hỏng làm cắt cả những cái khoẻ.

❌ Timeout của tầng ngoài ngắn hơn tổng retry của tầng trong: client đã bỏ đi mà server vẫn retry.

❌ Fallback che lỗi âm thầm, không ai biết hệ thống đang chạy chế độ suy giảm.

## 9. Câu hỏi phỏng vấn

> [!question]- Service phụ thuộc bị chậm, bạn bảo vệ hệ thống thế nào
> Timeout theo budget, circuit breaker, giới hạn đồng thời (bulkhead), fallback hoặc chuyển sang queue, cảnh báo.

> [!question]- Vì sao cần jitter
> Không có jitter, các client lỗi cùng lúc sẽ thử lại cùng lúc theo cùng chu kỳ, tạo đỉnh tải đánh gục dịch vụ vừa hồi phục.

> [!question]- Circuit breaker khác retry
> Retry hy vọng lỗi thoáng qua sẽ hết. Breaker giả định lỗi còn kéo dài nên ngừng gọi. Hai cái bổ sung nhau.

> [!question]- Timeout rồi, thao tác đã được thực hiện chưa
> Không biết. Cần idempotency key để gọi lại an toàn, hoặc API tra trạng thái để đối soát.

## Tham khảo

- [AWS Builders' Library: Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)
- [Martin Fowler: CircuitBreaker](https://martinfowler.com/bliki/CircuitBreaker.html)
- [MDN: AbortSignal.timeout](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static)
- [opossum](https://nodeshift.dev/opossum/), [cockatiel](https://github.com/connor4312/cockatiel)

---

Bài trước: [Concurrency và transaction](./06-concurrency-transactions.md) · Bài sau: [System design cơ bản](./08-system-design.md)
