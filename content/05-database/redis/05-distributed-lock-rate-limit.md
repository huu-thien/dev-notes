---
title: "Distributed lock và rate limiting"
status: done
---

# Distributed lock và rate limiting

> [!summary] Tóm tắt 30 giây
> - Lock đơn giản: `SET key token NX PX ttl`, mở khoá bằng script **so token rồi mới xoá**.
> - Lock có TTL **không** đảm bảo loại trừ tuyệt đối (GC pause, failover). Cần đúng tuyệt đối thì dùng **fencing token** hoặc ràng buộc ở DB.
> - Rate limit: fixed window (dễ, bị burst ở ranh giới), sliding window (chính xác hơn), token bucket (cho phép burst có kiểm soát).
> - Mọi bước "đọc rồi quyết định rồi ghi" phải atomic: Lua, function, hoặc lệnh đơn.

## Mục lục

- [1. Lock trên một instance](#1-lock-trên-một-instance)
- [2. Vì sao lock có TTL vẫn có thể sai](#2-vì-sao-lock-có-ttl-vẫn-có-thể-sai)
- [3. Rate limiting](#3-rate-limiting)
- [4. Lỗi thường gặp](#4-lỗi-thường-gặp)
- [5. Câu hỏi phỏng vấn](#5-câu-hỏi-phỏng-vấn)
- [6. Tham khảo](#6-tham-khảo)

## 1. Lock trên một instance

```text
SET lock:order:1001 <token ngẫu nhiên> NX PX 30000
```

- `NX`: chỉ người đầu tiên thành công.
- `PX`: holder chết thì lock tự mở, không deadlock.
- Token duy nhất: để không xoá nhầm lock của người khác.

```text
> SET lock:o1 tokenA NX PX 30000
OK
> EVAL "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end" 1 lock:o1 tokenB
(integer) 0
> EVAL "...cùng script..." 1 lock:o1 tokenA
(integer) 1
```

Từ 8.4 có thể thay script bằng `DELEX lock:o1 IFEQ tokenA`.

```js
import { randomUUID } from 'node:crypto';

const RELEASE = `if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end`;

async function withLock(redis, name, ttlMs, fn) {
  const key = `lock:${name}`;
  const token = randomUUID();
  const ok = await redis.set(key, token, { condition: 'NX', expiration: { type: 'PX', value: ttlMs } });
  if (!ok) throw new Error('lock busy');
  try {
    return await fn();
  } finally {
    await redis.eval(RELEASE, { keys: [key], arguments: [token] });
  }
}
```

Việc chạy lâu hơn TTL thì gia hạn định kỳ (watchdog) bằng script tương tự gọi `PEXPIRE` khi token còn khớp. Gia hạn thất bại thì phải coi như đã mất lock.

## 2. Vì sao lock có TTL vẫn có thể sai

```mermaid
sequenceDiagram
    participant A as Client A
    participant L as Redis
    participant B as Client B
    participant S as Storage
    A->>L: SET lock NX PX 10000 (OK)
    Note over A: GC pause 15s
    Note over L: lock hết hạn
    B->>L: SET lock NX PX 10000 (OK)
    B->>S: ghi
    A->>S: ghi đè (A tưởng vẫn giữ lock)
```

Ngoài ra: replication bất đồng bộ, primary chết trước khi lock tới replica, replica được promote và cấp lock lần hai.

### 2.1. Fencing token

Mỗi lần lấy lock, lấy thêm một số tăng dần (`INCR fence:order`), gửi kèm khi ghi, và **nơi nhận ghi** từ chối số cũ:

```sql
UPDATE orders SET status = 'paid', fence = :token
WHERE id = 1001 AND fence < :token;
```

```text
> INCR fence:o1
(integer) 1
> INCR fence:o1
(integer) 2
```

Fencing chỉ có tác dụng khi tài nguyên được bảo vệ biết kiểm tra. Nếu kiểm tra được ở DB, nhiều khi optimistic locking ở DB đã đủ, không cần Redis lock.

### 2.2. Redlock

Thuật toán lấy lock trên **N (thường 5) primary độc lập**, thành công khi đa số đồng ý trong thời gian nhỏ hơn TTL. Thời hạn hiệu lực = TTL trừ thời gian đã tốn và trừ sai lệch đồng hồ. Fail thì mở khoá trên tất cả.

Martin Kleppmann phê bình: Redlock dựa vào giả định về thời gian (pause, clock jump) và không tự sinh fencing token. antirez phản biện. Trang docs Redis vẫn khuyên đọc cả hai và dùng fencing nếu cần đúng đắn.

| Nhu cầu | Giải pháp |
|---|---|
| Tránh làm trùng việc cho đỡ tốn (hiệu quả) | `SET NX PX` một instance là đủ |
| Sai là mất tiền, hỏng dữ liệu (đúng đắn) | ràng buộc/transaction ở DB, fencing, hoặc hệ consensus (etcd, ZooKeeper) |

## 3. Rate limiting

| Thuật toán | Bộ nhớ | Đặc điểm |
|---|---|---|
| Fixed window | 1 counter | đơn giản, có thể lọt gấp đôi giới hạn quanh ranh giới cửa sổ |
| Sliding window log | 1 phần tử mỗi request | chính xác, tốn bộ nhớ |
| Sliding window counter | 2 counter | xấp xỉ: `prev * (phần còn lại) + current` |
| Token bucket | 2 field | cho burst tới `capacity`, hồi theo tốc độ cố định |

### 3.1. Fixed window

```lua
-- KEYS[1]=key ARGV[1]=limit ARGV[2]=window_ms. Trả {cho phép, còn lại hoặc ms phải chờ}
local c = redis.call("INCR", KEYS[1])
if c == 1 then redis.call("PEXPIRE", KEYS[1], ARGV[2]) end
if c > tonumber(ARGV[1]) then return {0, redis.call("PTTL", KEYS[1])} end
return {1, tonumber(ARGV[1]) - c}
```

Kết quả 4 lần gọi liên tiếp với limit 3, window 60000 ms:

```text
1) 1  2) 2
1) 1  2) 1
1) 1  2) 0
1) 0  2) 59989
```

❌ Gọi `INCR` rồi `EXPIRE` như hai lệnh rời: process chết ở giữa thì key không TTL, user bị chặn mãi. ✅ Lua, hoặc `MULTI` với `EXPIRE ... NX`, hoặc `INCREX ... ENX` (từ 8.8).

### 3.2. Sliding window log

```lua
-- ARGV: now_ms, window_ms, limit, request_id
local now = tonumber(ARGV[1])
local win = tonumber(ARGV[2])
redis.call("ZREMRANGEBYSCORE", KEYS[1], 0, now - win)
if redis.call("ZCARD", KEYS[1]) >= tonumber(ARGV[3]) then return 0 end
redis.call("ZADD", KEYS[1], now, ARGV[4])
redis.call("PEXPIRE", KEYS[1], win)
return 1
```

Chạy với limit 2 trong 1000 ms:

| Thời điểm (ms) | Kết quả |
|---|---|
| 1000 | 1 |
| 1500 | 1 |
| 1900 | 0 (đã có 2 request trong cửa sổ) |
| 2001 | 1 (request lúc 1000 đã ra ngoài) |

### 3.3. Token bucket

```lua
-- ARGV: capacity, refill_per_sec, now_ms
local cap, rate, now = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local d = redis.call("HMGET", KEYS[1], "tokens", "ts")
local tokens = tonumber(d[1]) or cap
local ts = tonumber(d[2]) or now
tokens = math.min(cap, tokens + math.max(0, now - ts) / 1000 * rate)
local ok = 0
if tokens >= 1 then tokens = tokens - 1; ok = 1 end
redis.call("HSET", KEYS[1], "tokens", tokens, "ts", now)
redis.call("PEXPIRE", KEYS[1], math.ceil(cap / rate * 1000))
return {ok, math.floor(tokens)}
```

`capacity = 3`, hồi 1 token/giây, gọi tại `now` = 0, 0, 0, 0, 1000, 1000:

```text
{1,2} {1,1} {1,0} {0,0} {1,0} {0,0}
```

`now` truyền từ client nên các app server phải đồng bộ giờ. Có thể lấy giờ của Redis bằng `redis.call("TIME")` trong script.

### 3.4. Trả lời client

Trả `429 Too Many Requests` kèm `Retry-After`. Quyết định trước khi Redis lỗi thì **fail-open** (cho qua, bảo vệ trải nghiệm) hay **fail-closed** (chặn, ví dụ đăng nhập).

## 4. Lỗi thường gặp

- ❌ `SETNX` rồi `EXPIRE` (không atomic) → ✅ `SET NX PX`.
- ❌ Mở khoá bằng `DEL` thẳng → ✅ so token.
- ❌ TTL quá ngắn so với công việc → ✅ đo thời gian thật, gia hạn, có timeout cho công việc.
- ❌ Chờ lock bằng vòng lặp không delay → ✅ retry có backoff + jitter và giới hạn số lần.
- ❌ Đọc counter, kiểm tra ở app, rồi tăng → ✅ atomic trong Redis.

## 5. Câu hỏi phỏng vấn

> [!question]- Vì sao value của lock phải ngẫu nhiên?
> A bị chậm quá TTL, B lấy lock. A chạy xong gọi `DEL` sẽ xoá lock của B. So token trước khi xoá thì không.

> [!question]- So token rồi DEL bằng hai lệnh được không?
> Không, lock có thể hết hạn và đổi chủ giữa `GET` và `DEL`. Phải atomic (Lua hoặc `DELEX` từ 8.4).

> [!question]- Redlock có an toàn không?
> Tốt hơn một instance khi failover, nhưng vẫn phụ thuộc timing. Cần đúng tuyệt đối thì dùng fencing hoặc consensus.

> [!question]- Fixed window sai ở đâu?
> Limit 100/phút: 100 request ở giây 59 và 100 request ở giây 61 đều qua, tức 200 trong 2 giây.

## 6. Tham khảo

- [Distributed locks with Redis](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/)
- [Martin Kleppmann: How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html)
- [antirez: Is Redlock safe?](https://antirez.com/news/101)
- [INCREX](https://redis.io/docs/latest/commands/increx/)

---

← Bài trước: [Expiration, eviction và bộ nhớ](04-expiration-eviction-memory.md) · Bài tiếp: [Pub/Sub và Streams](06-pubsub-and-streams.md) →
