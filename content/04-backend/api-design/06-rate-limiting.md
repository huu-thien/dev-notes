---
title: "Rate limiting"
status: done
---

# Rate limiting

> [!summary] Tóm tắt
> - Giới hạn số request theo **key** (user, API key, IP) để chống lạm dụng, bảo vệ tài nguyên, chia công bằng.
> - **Token bucket** cho phép burst có kiểm soát, là lựa chọn phổ biến.
> - Vượt giới hạn trả `429` kèm `Retry-After`.
> - Nhiều instance thì counter phải nằm ở store chung (Redis) hoặc ở gateway.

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

Server có công suất hữu hạn: connection pool, CPU, hạn mức gọi dịch vụ ngoài. Không giới hạn thì một client viết vòng lặp retry lỗi có thể chiếm hết, và mọi người khác cùng chậm. Rate limiter trả lời một câu hỏi cho mỗi request: "key này còn được phép không?", và các thuật toán khác nhau ở **state nó nhớ**.

| Thuật toán | State mỗi key | Ưu | Nhược |
|---|---|---|---|
| **Fixed window** | 1 counter cho khung hiện tại | Rất đơn giản | Burst gấp đôi ở ranh giới hai khung |
| **Sliding log** | Timestamp của từng request đã nhận | Chính xác | Tốn memory theo hạn mức |
| **Sliding window counter** | 2 counter (khung trước, khung hiện tại) | Gần chính xác, nhẹ | Xấp xỉ |
| **Token bucket** | Số token và lần cập nhật cuối | Cho burst, trung bình ổn định | Cần chọn hai tham số |
| **Leaky bucket** | Queue xả đều | Đầu ra mượt | Tăng latency, queue đầy thì bỏ |

```mermaid
flowchart LR
    R["Nạp r token mỗi giây"] --> B["Bucket chứa tối đa C token"]
    Q["Request đến"] --> B
    B -- "còn token" --> OK["Cho qua"]
    B -- "hết token" --> NO["429"]
```

### Trace cùng một chuỗi request

Hạn mức "5 request mỗi 10 giây". Token bucket: `capacity = 5`, nạp `0,5` token/giây. Cùng một chuỗi thời điểm, đi ngang qua ranh giới khung ở giây 10:

| t (giây) | Fixed window | Sliding log | Sliding window counter (ước lượng) | Token bucket (trước → sau) |
|---|---|---|---|---|
| 8 | ✅ 1 | ✅ | ✅ 0 | ✅ 5,00 → 4,00 |
| 8,5 | ✅ 2 | ✅ | ✅ 1 | ✅ 4,25 → 3,25 |
| 9 | ✅ 3 | ✅ | ✅ 2 | ✅ 3,50 → 2,50 |
| 9,5 | ✅ 4 | ✅ | ✅ 3 | ✅ 2,75 → 1,75 |
| 9,8 | ✅ 5 | ✅ | ✅ 4 | ✅ 1,90 → 0,90 |
| 10,1 | ✅ 1 (khung mới) | ❌ | ✅ 4,95 | ✅ 1,05 → 0,05 |
| 10,5 | ✅ 2 | ❌ | ❌ 5,75 | ❌ 0,25 |
| 11 | ✅ 3 | ❌ | ❌ 5,50 | ❌ 0,50 |
| 11,5 | ✅ 4 | ❌ | ❌ 5,25 | ❌ 0,75 |
| 12 | ✅ 5 | ❌ | ❌ 5,00 | ✅ 1,00 → 0,00 |
| 16 | ❌ (đủ 5) | ❌ | ✅ 3,00 | ✅ 2,00 → 1,00 |

Đọc kết quả:

- **Fixed window** cho qua 10 request trong 4 giây (8 → 12), gấp đôi ý định, rồi lại chặn ở giây 16. Counter reset về 0 ở giây 10 nên nó quên 5 request vừa xảy ra.
- **Sliding log** nhìn đúng 10 giây gần nhất: tới giây 16 vẫn thấy đủ 5 request (8 → 9,8) nên chặn. Request ở giây 8 chỉ rời cửa sổ ở giây 18.
- **Sliding window counter** ước lượng `trước × phần còn chồng + hiện tại`. Ở giây 10,5: `5 × 0,95 + 1 = 5,75 ≥ 5`, chặn. Nó giả định request của khung trước phân bố đều; ở đây chúng dồn cuối khung nên ước lượng thấp hơn thực tế, và giây 16 được cho qua trong khi sliding log chặn.
- **Token bucket** cho dùng phần tích luỹ, sau đó ép về đúng tốc độ nạp: mỗi 2 giây một request. Ở giây 10,5 còn 0,25 token, cần thêm `(1 − 0,25) / 0,5 = 1,5` giây, chính là giá trị cho `Retry-After`.

## 2. Token bucket chạy được

Không cần timer nạp token: chỉ lưu `tokens` và thời điểm cập nhật, rồi **tính bù** khi request đến (lazy refill). Đồng hồ được truyền vào để test deterministic.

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

`Math.min(capacity, ...)` là chỗ quyết định burst: client im lặng một giờ cũng chỉ tích được `capacity` token. `capacity` là burst tối đa, `refillPerSec` là tốc độ trung bình dài hạn.

### Phân tán bằng Redis

Với nhiều instance, state phải ở store chung, và đọc, tính, ghi phải **atomic**. Nếu không, hai instance cùng đọc `tokens = 1`, cùng cho qua, cùng ghi `0`: hạn mức bị vượt đúng lúc tải cao. Lua script hoặc Redis Functions chạy trọn vẹn không bị lệnh khác chen vào. Fixed window đơn giản:

```ts
const n = await redis.incr(key);
if (n === 1) await redis.expire(key, 60); // nên gộp vào Lua: chết giữa hai lệnh thì key không bao giờ hết hạn
if (n > 100) throw new HttpException('Too Many Requests', 429);
```

`INCR` tự nó atomic nên counter đúng. Lỗ hổng nằm giữa `INCR` và `EXPIRE`: process chết ở đó thì key không có TTL, counter chỉ tăng và user bị chặn vĩnh viễn.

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

Ngoài số request còn nên giới hạn **đồng thời** (concurrency), kích thước body, `limit` pagination, độ phức tạp query GraphQL. Khi quá tải toàn hệ thống, bỏ tải sớm bằng `503` (load shedding).

### Lấy IP đúng khi đứng sau proxy

Proxy **nối thêm** địa chỉ nó nhìn thấy vào cuối `X-Forwarded-For`, phần đứng trước là do client gửi và giả được:

```text
Client 198.51.100.7 gửi sẵn:       X-Forwarded-For: 1.2.3.4
Qua proxy của bạn (10.0.0.5), app nhận:
                                   X-Forwarded-For: 1.2.3.4, 198.51.100.7
TCP connection tới app đến từ:     10.0.0.5
```

App phải đọc từ **phải sang trái**, bỏ qua các địa chỉ proxy tin cậy, lấy địa chỉ đầu tiên không tin cậy: `198.51.100.7`. Lấy phần tử trái nhất là cho kẻ tấn công chọn key tuỳ ý, mỗi request một IP mới.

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

Phía client: chờ theo `Retry-After`, backoff có jitter, xem [Resilience](../general/07-resilience.md). Nếu 1000 client cùng bị chặn và cùng chờ đúng 30 giây, chúng lại đổ về cùng một lúc; jitter rải chúng ra.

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

Request phải qua được **cả hai**: `short` chặn burst trong một giây, `long` chặn việc gọi đều đặn quá nhiều.

```ts
import { SkipThrottle, Throttle } from '@nestjs/throttler';

@Throttle({ short: { limit: 1, ttl: seconds(1) }, long: { limit: 5, ttl: minutes(1) } })
@Post('login')
login() {}

@SkipThrottle({ short: true, long: true })
@Get('health')
health() {}
```

- Store mặc định nằm trong **memory của từng instance**. Chạy 4 instance thì giới hạn thực tế gấp tới 4 lần. Cung cấp `storage` dùng chung (ví dụ package cộng đồng `@nest-lab/throttler-storage-redis`).
- Đứng sau proxy phải cấu hình trust proxy, nếu không mọi client chung một IP (IP của proxy): `app.set('trust proxy', 'loopback')` (khai báo địa chỉ proxy tin cậy).

## 6. Sliding window và giới hạn đồng thời

**Sliding window counter** ước lượng số request trong cửa sổ trượt từ hai counter cố định:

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

So với fixed window, ngay đầu cửa sổ mới (giây thứ 1) không được thêm 10 request nữa. Ở 1500 ms, khung trước còn chồng 50% nên được tính như 5 request, còn chỗ cho 5.

**Token bucket atomic trong Redis** (Lua chạy không bị chen ngang):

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

Dùng đồng hồ của Redis để các instance không lệch giờ nhau. TTL bằng thời gian nạp đầy: key hết hạn tương đương bucket đầy, nên xoá không làm sai kết quả.

**Giới hạn đồng thời** chặn số việc đang chạy, hợp với tác vụ nặng (xuất báo cáo, gọi AI). Rate limit không thay được: 10 request/giây mà mỗi cái chạy 60 giây thì sau một phút có 600 việc đang chạy.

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

`limit_req` dùng leaky bucket. `rate=10r/s` nghĩa là một request mỗi 100 ms, không phải "10 cái bất kỳ trong một giây". `burst=20 nodelay` cho 21 request đến cùng lúc đi thẳng (1 theo rate + 20 burst), cái thứ 22 bị từ chối, sau đó cứ 100 ms mở lại một chỗ. Bỏ `nodelay` thì 20 request dư được xếp queue và thả ra cách nhau 100 ms.

## 7. Lỗi thường gặp

❌ Tin `X-Forwarded-For` bất kỳ: đổi header là có hạn mức mới. ✅ Chỉ tin proxy của mình.

❌ Đếm trong `Map` khi chạy nhiều instance. ✅ Store chung hoặc gateway.

❌ Store chứa counter chết thì cả API chết, không ai quyết trước. ✅ Chọn **fail-open** (API thường) hay **fail-closed** (đăng nhập, OTP), đặt timeout ngắn cho lệnh Redis và ghi rõ.

❌ Trả `429` không kèm thời gian chờ.

## 8. Câu hỏi phỏng vấn

> [!question]- Thiết kế rate limiter cho API 10 instance
> Hỏi: theo key nào, hạn mức, chính xác tới đâu. Token bucket trong Redis, thao tác bằng Lua cho atomic, key có TTL. Trả `429` + `Retry-After`. Redis lỗi thì fail-open có cảnh báo, riêng endpoint nhạy cảm fail-closed. Lưu lượng rất lớn: thêm hạn mức cục bộ xấp xỉ để giảm round trip.

> [!question]- Fixed window sai ở đâu
> Giới hạn 100/phút: 100 request ở giây 59 và 100 request ở giây 61 đều qua, tức 200 request trong 2 giây.

> [!question]- Rate limiting khác throttling, quota
> Rate limiting từ chối khi vượt tốc độ. Throttling thường chỉ làm chậm lại. Quota là tổng hạn mức theo chu kỳ dài (ngày, tháng), gắn với gói dịch vụ. Trong thực tế các từ này hay dùng lẫn.

## Tham khảo

- [RFC 6585: 429](https://www.rfc-editor.org/rfc/rfc6585#section-4)
- [Draft: RateLimit header fields](https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/)
- [NestJS Rate limiting](https://docs.nestjs.com/security/rate-limiting)
- [Nginx: ngx_http_limit_req_module](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html)

---

Bài trước: [Caching và ETag](./05-caching-etag.md) · Bài sau: [CORS](./07-cors.md)
