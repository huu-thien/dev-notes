---
title: "Redis với Node.js và vận hành"
status: done
---

# Redis với Node.js và vận hành

> [!summary] Tóm tắt 30 giây
> - Thư viện được Redis khuyến nghị: **node-redis** (package `redis`, bản 6.x). **ioredis** vẫn được hỗ trợ và ra bản mới.
> - Cả hai từ bản 6 mặc định **RESP3** và yêu cầu **Node.js ≥ 20**.
> - Một kết nối dùng chung là đủ cho lệnh thường. Lệnh blocking, subscribe, `WATCH` cần kết nối riêng.
> - Code Node trong bài **chưa chạy**, chỉ đối chiếu với tài liệu.

## Mục lục

- [1. node-redis](#1-node-redis)
- [2. ioredis](#2-ioredis)
- [3. NestJS](#3-nestjs)
- [4. Session store](#4-session-store)
- [5. Vận hành và chẩn đoán](#5-vận-hành-và-chẩn-đoán)
- [6. Wrapper cache chịu lỗi](#6-wrapper-cache-chịu-lỗi)
- [7. Cluster và TLS](#7-cluster-và-tls)
- [8. Test](#8-test)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [11. Tham khảo](#11-tham-khảo)

## 1. node-redis

```text
npm install redis
```

```js
import { createClient } from 'redis';

const redis = createClient({
  url: process.env.REDIS_URL,                 // redis://user:pass@host:6379/0 hoặc rediss://
  socket: {
    connectTimeout: 5000,
    reconnectStrategy: (retries) => Math.min(retries * 100, 3000),
  },
});
redis.on('error', (err) => console.error('redis', err));   // thiếu handler thì process có thể crash
await redis.connect();

await redis.set('k', 'v', { expiration: { type: 'EX', value: 60 } });
await redis.set('lock', 't1', { condition: 'NX', expiration: { type: 'PX', value: 5000 } });
await redis.hSet('user:1', { name: 'An', age: '30' });
console.log(await redis.hGetAll('user:1'));
await redis.zAdd('board', [{ score: 10, value: 'an' }]);

await redis.close();
```

Tên method là tên lệnh viết camelCase (`hSet`, `zAdd`, `xReadGroup`). Dạng cũ `{ EX: 60, NX: true }` còn gặp trong code v4.

Thay đổi ở 6.0: RESP3 mặc định (chọn lại bằng `RESP: 2`), `commandTimeout` mặc định 5 giây, keep-alive 30 giây. Đọc guide v5-to-v6 trước khi nâng cấp.

### 1.1. Duyệt key, pool, script

```js
for await (const keys of redis.scanIterator({ MATCH: 'user:*', COUNT: 500 })) {
  if (keys.length) await redis.unlink(keys);        // từ v5 mỗi lần trả một mảng
}
```

```js
import { createClientPool } from 'redis';
const pool = await createClientPool({ url: process.env.REDIS_URL }).connect();
await pool.blPop('queue', 0);                       // không chiếm kết nối chung
```

```js
import { defineScript } from 'redis';
const client = createClient({
  scripts: {
    unlock: defineScript({
      NUMBER_OF_KEYS: 1,
      SCRIPT: `if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) end return 0`,
      parseCommand(parser, key, token) { parser.pushKey(key); parser.push(token); },
      transformReply: (reply) => reply,
    }),
  },
});
// await client.unlock('lock:o1', token);
```

## 2. ioredis

```js
import { Redis } from 'ioredis';
const redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 3 });
await redis.set('k', 'v', 'EX', 60, 'NX');
const [[err, v]] = await redis.pipeline().get('k').exec();
redis.disconnect();
```

Nhiều thư viện queue (ví dụ BullMQ) gắn với ioredis, đọc yêu cầu của họ (BullMQ cần `maxRetriesPerRequest: null` cho worker).

| | node-redis | ioredis |
|---|---|---|
| Tính năng mới của Redis 8 | có sớm | chậm hơn |
| API | object option | đối số phẳng giống CLI |
| Chọn khi | dự án mới | đã dùng sẵn, hoặc thư viện yêu cầu |

## 3. NestJS

```ts
@Module({
  providers: [{
    provide: 'REDIS',
    useFactory: async () => {
      const c = createClient({ url: process.env.REDIS_URL });
      c.on('error', (e) => new Logger('Redis').error(e));
      await c.connect();
      return c;
    },
  }],
  exports: ['REDIS'],
})
export class RedisModule {}
```

Đóng kết nối trong `onApplicationShutdown`.

## 4. Session store

```js
const sid = randomBytes(32).toString('base64url');
await redis.multi()
  .hSet(`sess:${sid}`, { userId: '42', role: 'user' })
  .expire(`sess:${sid}`, 1800)
  .sAdd('user:42:sessions', sid)                    // để logout mọi thiết bị
  .exec();
```

Nhiều app server dùng chung Redis nên request nào tới máy nào cũng được. Cookie chỉ chứa `sid`, đặt `HttpOnly`, `Secure`, `SameSite`.

## 5. Vận hành và chẩn đoán

| Triệu chứng | Kiểm tra |
|---|---|
| Latency cao | `SLOWLOG GET 20`, `redis-cli --latency`, `LATENCY DOCTOR` (đặt `latency-monitor-threshold`, mặc định 0 là tắt) |
| CPU 100% một core | lệnh O(N), script, big key, hot key |
| Bộ nhớ tăng | `INFO memory`, `--memkeys`, key thiếu TTL |
| Nhiều kết nối | `CLIENT LIST`, app tạo client mỗi request |
| Timeout phía app | app bị chặn event loop, mạng, `fork` |

Metric nên cảnh báo: `used_memory/maxmemory`, `evicted_keys`, hit ratio, `connected_clients`, `rejected_connections`, `master_link_status`, trạng thái RDB/AOF, latency p99. Chặn lệnh nguy hiểm bằng ACL (`-@dangerous`).

## 6. Wrapper cache chịu lỗi

```js
export async function cached(key, ttlSec, loader) {
  try {
    const hit = await redis.get(key);
    if (hit !== null) return JSON.parse(hit);
  } catch (err) {
    logger.warn({ err, key }, 'cache read failed');
  }
  const value = await loader();
  if (value !== undefined) {
    redis.set(key, JSON.stringify(value), { expiration: { type: 'EX', value: ttlSec } })
      .catch((err) => logger.warn({ err, key }, 'cache write failed'));
  }
  return value;
}
```

`Date` qua `JSON.stringify` thành chuỗi, `BigInt` ném lỗi: chuyển đổi rõ ràng khi cần.

## 7. Cluster và TLS

```js
const cluster = createCluster({
  rootNodes: [{ url: 'rediss://n1:6379' }],
  defaults: { username: 'app', password: process.env.REDIS_PASSWORD },
  useReplicas: true,               // đọc từ replica: chấp nhận dữ liệu cũ
});
```

## 8. Test

Test với Redis thật trong container (Testcontainers), mỗi bộ test dùng prefix hoặc database riêng. Mock client không phát hiện được sai TTL, sai kiểu dữ liệu hay script Lua lỗi.

## 9. Lỗi thường gặp

- ❌ `createClient` + `connect` trong mỗi request → ✅ một client dùng chung.
- ❌ Gọi `blPop`/`subscribe` trên client chung.
- ❌ Không đăng ký `on('error')`.
- ❌ Cho lệnh xếp hàng vô hạn khi mất kết nối → ✅ đặt timeout, `disableOfflineQueue` khi cần fail nhanh.
- ❌ `JSON.parse` mù quáng giá trị cache cũ sau khi đổi cấu trúc → ✅ version trong key.
- ❌ Ghi mật khẩu Redis vào source.

## 10. Câu hỏi phỏng vấn

> [!question]- Có cần connection pool cho Redis trong Node không?
> Thường không: một kết nối đã pipeline nhiều lệnh đồng thời. Cần thêm kết nối cho lệnh blocking, subscribe, `WATCH`.

> [!question]- Redis sập thì API nên làm gì?
> Timeout ngắn, fallback xuống DB có giới hạn đồng thời, circuit breaker. Với dữ liệu chỉ nằm ở Redis (session) thì trả lỗi rõ ràng.

> [!question]- Graceful shutdown?
> Ngừng nhận request, chờ việc đang dở, rồi `await client.close()` (ioredis: `quit()`).

## 11. Tham khảo

- [node-redis guide](https://redis.io/docs/latest/develop/clients/nodejs/)
- [node-redis repository](https://github.com/redis/node-redis)
- [ioredis](https://github.com/redis/ioredis)
- [Latency troubleshooting](https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/latency/)

---

← Bài trước: [Sentinel và Redis Cluster](09-sentinel-cluster.md)
