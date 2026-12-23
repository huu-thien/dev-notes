---
title: "Rate limiting"
status: done
---

# Rate limiting

> [!summary] Tóm tắt 30 giây
> - Giới hạn số request theo **key** (user, API key, IP) để chống lạm dụng, bảo vệ tài nguyên, chia công bằng.
> - **Token bucket** cho phép burst có kiểm soát, là lựa chọn phổ biến.
> - Vượt giới hạn trả `429` kèm `Retry-After`.
> - Nhiều instance thì bộ đếm phải nằm ở kho chung (Redis) hoặc ở gateway.

## Mục lục

- [1. Các thuật toán](#1-các-thuật-toán)
- [2. Token bucket chạy được](#2-token-bucket-chạy-được)
- [3. Giới hạn ở đâu, theo key nào](#3-giới-hạn-ở-đâu-theo-key-nào)
- [4. Header trả cho client](#4-header-trả-cho-client)
- [5. NestJS Throttler](#5-nestjs-throttler)
- [6. Sliding window và giới hạn đồng thời](#6-sliding-window-và-giới-hạn-đồng-thời)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Các thuật toán

| Thuật toán | Cách làm | Ưu | Nhược |
|---|---|---|---|
| **Fixed window** | Đếm trong mỗi khung cố định (mỗi phút) | Rất đơn giản | Burst gấp đôi ở ranh giới hai khung |
| **Sliding log** | Lưu timestamp từng request | Chính xác | Tốn bộ nhớ |
| **Sliding window counter** | Nội suy giữa khung trước và khung hiện tại | Gần chính xác, nhẹ | Xấp xỉ |
| **Token bucket** | Token nạp đều, mỗi request tiêu token | Cho burst, trung bình ổn định | Cần chọn hai tham số |
| **Leaky bucket** | Hàng đợi xả đều | Đầu ra mượt | Tăng latency, hàng đợi đầy thì bỏ |

```mermaid
flowchart LR
    R["Nạp r token mỗi giây"] --> B["Bucket chứa tối đa C token"]
    Q["Request đến"] --> B
    B -- "còn token" --> OK["Cho qua"]
    B -- "hết token" --> NO["429"]
```

## 2. Token bucket chạy được

Đồng hồ được truyền vào để test tất định.

```ts
// run: token-bucket.ts
type Bucket = { tokens: number; updated: number };

function createLimiter(capacity: number, refillPerSec: number, now = () => performance.now()) {
  const buckets = new Map<string, Bucket>(); // thực tế cần dọn key cũ
  return (key: string) => {
    const t = now();
    const b = buckets.get(key) ?? { tokens: capacity, updated: t };
    b.tokens = Math.min(capacity, b.tokens + ((t - b.updated) / 1000) * refillPerSec);
    b.updated = t;
    buckets.set(key, b);
    if (b.tokens >= 1) {
      b.tokens -= 1;
      return { ok: true, retryAfter: 0 };
    }
    return { ok: false, retryAfter: Math.ceil((1 - b.tokens) / refillPerSec) };
  };
}

let clock = 0;
const limit = createLimiter(3, 1, () => clock);
console.log([1, 2, 3, 4].map(() => limit('u1').ok).join()); // true,true,true,false
console.log(limit('u1').retryAfter); // 1
console.log(limit('u2').ok); // true
clock = 2000; // 2 giây sau: nạp 2 token
console.log([1, 2, 3].map(() => limit('u1').ok).join()); // true,true,false
```

Phân tán bằng Redis: đọc, tính, ghi phải **nguyên tử** (Lua script hoặc Redis Functions). Fixed window đơn giản:

```ts
const n = await redis.incr(key);
if (n === 1) await redis.expire(key, 60); // nên gộp vào Lua: chết giữa hai lệnh thì key không bao giờ hết hạn
if (n > 100) throw new HttpException('Too Many Requests', 429);
```

## 3. Giới hạn ở đâu, theo key nào

| Vị trí | Hợp cho |
|---|---|
| CDN, WAF | Chống lạm dụng thô, DDoS |
| Reverse proxy, API gateway (Nginx `limit_req`, Envoy) | Giới hạn chung, không tốn tài nguyên app |
| Application | Theo user, gói dịch vụ, chi phí nghiệp vụ |

| Key | Lưu ý |
|---|---|
| IP | NAT khiến nhiều người chung IP, kẻ tấn công đổi IP được |
| User ID, API key | Công bằng nhất sau khi xác thực |
| Endpoint | Đăng nhập, OTP, quên mật khẩu cần giới hạn chặt riêng, theo cả IP và tài khoản |

Ngoài số request còn nên giới hạn **đồng thời** (concurrency), kích thước body, `limit` phân trang, độ phức tạp query GraphQL. Khi quá tải toàn hệ thống, bỏ tải sớm bằng `503` (load shedding).

## 4. Header trả cho client

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 30
Content-Type: application/problem+json
```

`429` định nghĩa ở RFC 6585. `Retry-After` là số giây hoặc HTTP-date.

Công bố hạn mức: nhiều API dùng header không chuẩn `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` (ý nghĩa `Reset` khác nhau giữa các nhà cung cấp). IETF đang chuẩn hoá, **vẫn là draft** (bản -12, tháng 11/2026), cú pháp đã đổi nhiều lần:

```http
RateLimit-Policy: "burst";q=100;w=60, "daily";q=1000;w=86400
RateLimit: "burst";a=50;w=30
```

`q` là hạn mức, `w` là cửa sổ (giây), `a` là phần còn dùng được. Có `Retry-After` thì nó được ưu tiên.

Phía client: chờ theo `Retry-After`, backoff có jitter, xem [Resilience](../general/07-resilience.md).

## 5. NestJS Throttler

Phiên bản áp dụng: `@nestjs/throttler` 6.8. `ttl` tính bằng **mili giây**.

```ts
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule, minutes, seconds } from '@nestjs/throttler';

@Module({
  imports: [
    ThrottlerModule.forRoot([
      { name: 'short', ttl: seconds(1), limit: 5 },
      { name: 'long', ttl: minutes(1), limit: 100 },
    ]),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
```

```ts
import { SkipThrottle, Throttle } from '@nestjs/throttler';

@Throttle({ short: { limit: 1, ttl: seconds(1) }, long: { limit: 5, ttl: minutes(1) } })
@Post('login')
login() {}

@SkipThrottle({ short: true, long: true })
@Get('health')
health() {}
```

- Kho mặc định nằm trong **bộ nhớ từng instance**. Chạy 4 instance thì giới hạn thực tế gấp tới 4 lần. Cung cấp `storage` dùng chung (ví dụ package cộng đồng `@nest-lab/throttler-storage-redis`).
- Đứng sau proxy phải cấu hình trust proxy, nếu không mọi client chung một IP: `app.set('trust proxy', 'loopback')` (khai báo địa chỉ proxy tin cậy).

## 6. Sliding window và giới hạn đồng thời

**Sliding window counter** ước lượng số request trong cửa sổ trượt từ hai bộ đếm cố định:

```ts
// run: sliding-window.ts
function createWindow(limit: number, windowMs: number) {
  let current = { start: 0, count: 0 };
  let previous = 0;
  return (now: number) => {
    const start = Math.floor(now / windowMs) * windowMs;
    if (start !== current.start) {
      previous = start - current.start === windowMs ? current.count : 0;
      current = { start, count: 0 };
    }
    const weight = 1 - (now - start) / windowMs; // phần cửa sổ trước còn chồng lên
    if (previous * weight + current.count >= limit) return false;
    current.count++;
    return true;
  };
}

const allow = createWindow(10, 1000);
const burst = (t: number) => Array.from({ length: 10 }, () => allow(t)).filter(Boolean).length;
console.log(burst(900)); // 10
console.log(burst(1000)); // 0
console.log(burst(1500)); // 5
```

So với fixed window, ngay đầu cửa sổ mới (giây thứ 1) không được thêm 10 request nữa.

**Token bucket nguyên tử trong Redis** (Lua chạy không bị chen ngang):

```lua
-- KEYS[1] = bucket, ARGV = capacity, refill_per_sec
local t = redis.call('TIME')
local now = tonumber(t[1]) + tonumber(t[2]) / 1000000
local b = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local capacity, rate = tonumber(ARGV[1]), tonumber(ARGV[2])
local tokens = tonumber(b[1]) or capacity
local ts = tonumber(b[2]) or now
tokens = math.min(capacity, tokens + (now - ts) * rate)
local allowed = 0
if tokens >= 1 then tokens = tokens - 1; allowed = 1 end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('EXPIRE', KEYS[1], math.ceil(capacity / rate) + 1)
return allowed
```

Dùng đồng hồ của Redis để các instance không lệch giờ nhau.

**Giới hạn đồng thời** chặn số việc đang chạy, hợp với tác vụ nặng (xuất báo cáo, gọi AI):

```ts
// run: concurrency-limit.ts
function createSemaphore(max: number) {
  let active = 0;
  return async <T>(fn: () => Promise<T>): Promise<T | 'rejected'> => {
    if (active >= max) return 'rejected';
    active++;
    try {
      return await fn();
    } finally {
      active--;
    }
  };
}

const run = createSemaphore(2);
const job = () => new Promise<string>((r) => setTimeout(() => r('done'), 20));
console.log((await Promise.all([run(job), run(job), run(job)])).join()); // done,done,rejected
console.log(await run(job)); // done
```

Ở tầng Nginx:

```nginx
limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;

server {
  location /api/ {
    limit_req zone=api burst=20 nodelay;
    limit_req_status 429;   # mặc định là 503
    proxy_pass http://app;
  }
}
```

## 7. Lỗi thường gặp

❌ Tin `X-Forwarded-For` bất kỳ: đổi header là có hạn mức mới. ✅ Chỉ tin proxy của mình.

❌ Đếm trong `Map` khi chạy nhiều instance. ✅ Kho chung hoặc gateway.

❌ Kho đếm chết thì cả API chết, không ai quyết trước. ✅ Chọn **fail-open** (API thường) hay **fail-closed** (đăng nhập, OTP) và ghi rõ.

❌ Trả `429` không kèm thời gian chờ.

## 8. Câu hỏi phỏng vấn

> [!question]- Thiết kế rate limiter cho API 10 instance
> Hỏi: theo key nào, hạn mức, chính xác tới đâu. Token bucket trong Redis, thao tác bằng Lua cho nguyên tử, key có TTL. Trả `429` + `Retry-After`. Redis lỗi thì fail-open có cảnh báo, riêng endpoint nhạy cảm fail-closed. Lưu lượng rất lớn: thêm hạn mức cục bộ xấp xỉ để giảm round trip.

> [!question]- Fixed window sai ở đâu
> Giới hạn 100/phút: 100 request ở giây 59 và 100 request ở giây 61 đều qua, tức 200 request trong 2 giây.

> [!question]- Rate limiting khác throttling, quota
> Rate limiting từ chối khi vượt tốc độ. Throttling thường chỉ làm chậm lại. Quota là tổng hạn mức theo chu kỳ dài (ngày, tháng), gắn với gói dịch vụ. Trong thực tế các từ này hay dùng lẫn.

## Tham khảo

- [RFC 6585: 429](https://www.rfc-editor.org/rfc/rfc6585#section-4)
- [Draft: RateLimit header fields](https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/)
- [NestJS Rate limiting](https://docs.nestjs.com/security/rate-limiting)

---

Bài trước: [Caching và ETag](./05-caching-etag.md) · Bài sau: [CORS](./07-cors.md)
