---
title: "Caching trong backend"
status: done
---

# Caching trong backend

> [!summary] Tóm tắt 30 giây
> - Cache lưu bản sao dữ liệu ở nơi đọc nhanh hơn, đổi lấy nguy cơ **dữ liệu cũ**.
> - Mẫu phổ biến: **cache-aside** + **TTL** + xoá key khi ghi.
> - Phải tính tới **stampede**, **penetration**, **avalanche**, hot key.
> - Luôn hỏi: dữ liệu được phép cũ bao lâu?

## Mục lục

- [1. Cache ở đâu](#1-cache-ở-đâu)
- [2. Chiến lược đọc ghi](#2-chiến-lược-đọc-ghi)
- [3. Cache-aside chạy được](#3-cache-aside-chạy-được)
- [4. Invalidation và race](#4-invalidation-và-race)
- [5. Ba sự cố kinh điển](#5-ba-sự-cố-kinh-điển)
- [6. NestJS](#6-nestjs)
- [7. Negative caching](#7-negative-caching)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Cache ở đâu

| Tầng | Ví dụ | Nhanh | Chia sẻ |
|---|---|---|---|
| Browser | [HTTP cache](../api-design/05-caching-etag.md) | Nhất | Một người dùng |
| CDN | Edge | Rất nhanh | Mọi người |
| In-process | `Map`, LRU | Nano/micro giây | Một instance |
| Distributed | Redis, Valkey, Memcached | Dưới mili giây tới vài mili giây | Mọi instance |
| Database | Buffer pool, materialized view | | |

**Eviction** khi đầy: LRU (ít dùng gần đây nhất), LFU (ít dùng nhất), FIFO, TTL.

## 2. Chiến lược đọc ghi

| Chiến lược | Cách làm | Lưu ý |
|---|---|---|
| **Cache-aside** | App đọc cache, miss thì đọc DB rồi ghi cache | Phổ biến nhất |
| Read-through | Lớp cache tự nạp khi miss | Logic nạp nằm trong cache layer |
| Write-through | Ghi cache và DB đồng bộ | Ghi chậm hơn, cache luôn ấm |
| Write-behind | Ghi cache trước, DB sau | Nhanh, có thể mất dữ liệu |
| Refresh-ahead | Làm mới trước khi hết hạn | Cho key nóng |

```mermaid
sequenceDiagram
    participant A as App
    participant C as Cache
    participant D as Database
    A->>C: GET user:1
    C-->>A: miss
    A->>D: SELECT
    D-->>A: row
    A->>C: SET user:1 TTL 60s
    Note over A,D: khi cập nhật
    A->>D: UPDATE
    A->>C: DEL user:1
```

## 3. Cache-aside chạy được

Kèm **single-flight**: nhiều request cùng miss một key chỉ nạp một lần.

```ts
// run: cache-aside.ts
import { setTimeout as sleep } from 'node:timers/promises';

function createCache<V>(ttlMs: number, now = Date.now) {
  const store = new Map<string, { value: V; expires: number }>(); // thực tế cần giới hạn kích thước
  const inflight = new Map<string, Promise<V>>();
  return {
    async get(key: string, load: () => Promise<V>): Promise<V> {
      const hit = store.get(key);
      if (hit && hit.expires > now()) return hit.value;
      let p = inflight.get(key);
      if (!p) {
        p = load()
          .then((value) => {
            if (inflight.get(key) === p) store.set(key, { value, expires: now() + ttlMs });
            return value;
          })
          .finally(() => { if (inflight.get(key) === p) inflight.delete(key); });
        inflight.set(key, p);
      }
      return p;
    },
    invalidate(key: string) { store.delete(key); inflight.delete(key); },
  };
}

let dbReads = 0;
let name = 'An';
const load = async () => { dbReads++; await sleep(10); return name; };
let clock = 0;
const cache = createCache<string>(1000, () => clock);

await Promise.all(Array.from({ length: 100 }, () => cache.get('u:1', load)));
console.log(dbReads); // 1
name = 'Bình';
console.log(await cache.get('u:1', load)); // An
cache.invalidate('u:1');
console.log(await cache.get('u:1', load), dbReads); // Bình 2
clock = 5000;
await cache.get('u:1', load);
console.log(dbReads); // 3
```

Single-flight này chỉ trong **một instance**. Nhiều instance muốn chặt hơn thì dùng lock ngắn trong Redis (`SET lock token NX PX 5000`).

## 4. Invalidation và race

"Ghi DB rồi **xoá** cache" tốt hơn "ghi DB rồi ghi cache": hai writer đan xen có thể để lại giá trị cũ.

Vẫn còn một race hiếm: reader đọc DB (giá trị cũ) → writer cập nhật và xoá cache → reader ghi giá trị cũ vào cache. Giảm thiểu:

- TTL làm lưới an toàn (dữ liệu sai cũng chỉ sai có hạn).
- Key theo version: `product:1:v7`.
- Xoá lần hai sau một độ trễ ngắn, hoặc invalidate theo luồng thay đổi của database (CDC).

Dữ liệu quyết định tiền, tồn kho, quyền truy cập: đọc từ nguồn gốc trong transaction, đừng quyết định dựa trên cache.

## 5. Ba sự cố kinh điển

| Sự cố | Chuyện gì | Cách chống |
|---|---|---|
| **Stampede** | Key nóng hết hạn, hàng nghìn request cùng đổ vào DB | Single-flight, lock, stale-while-revalidate, refresh-ahead |
| **Penetration** | Hỏi liên tục key **không tồn tại** | Cache kết quả rỗng TTL ngắn, Bloom filter, validate ID |
| **Avalanche** | Rất nhiều key hết hạn cùng lúc, hoặc cache sập | TTL cộng jitter, HA, circuit breaker, giới hạn tải vào DB |

```ts
const ttlSeconds = 300 + Math.floor(Math.random() * 60); // jitter
```

**Hot key**: một key nhận quá nhiều traffic. Thêm cache local TTL vài giây, hoặc nhân bản key.

## 6. NestJS

Phiên bản áp dụng: `@nestjs/cache-manager` 12, `cache-manager` 7 (store dựa trên Keyv). TTL tính bằng **mili giây**.

```ts
import { CacheModule } from '@nestjs/cache-manager';
import { createKeyv } from '@keyv/redis';

@Module({
  imports: [
    CacheModule.registerAsync({
      useFactory: () => {
        const redis = createKeyv(process.env.REDIS_URL);
        redis.on('error', (err) => console.error(err)); // thiếu listener có thể làm sập app
        return { stores: [redis], ttl: 60_000 };
      },
    }),
  ],
})
export class AppModule {}
```

```ts
import { CACHE_MANAGER, type Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';

@Injectable()
export class ProductsService {
  constructor(
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly repo: ProductsRepository,
  ) {}

  findOne(id: string) {
    return this.cache.wrap(`product:v1:${id}`, () => this.repo.findById(id), 30_000);
  }

  async update(id: string, patch: ProductPatch) {
    await this.repo.update(id, patch);
    await this.cache.del(`product:v1:${id}`);
  }
}
```

- `CacheInterceptor` chỉ cache `GET`, key theo URL: **không** gắn cho endpoint trả dữ liệu theo người dùng nếu không đưa user vào key.
- Store Redis serialize JSON: `Date` quay lại thành chuỗi, class instance thành object thường.

## 7. Negative caching

Cache cả kết quả "không tồn tại" để chặn penetration, với TTL ngắn hơn:

```ts
// run: negative-cache.ts
const cache = new Map<string, { value: string | null; expires: number }>();
let dbReads = 0;
const db = new Map([['1', 'An']]);

function find(id: string, now: number) {
  const hit = cache.get(id);
  if (hit && hit.expires > now) return hit.value;
  dbReads++;
  const value = db.get(id) ?? null;
  cache.set(id, { value, expires: now + (value ? 60_000 : 5_000) });
  return value;
}

console.log(find('999', 0), find('999', 1000), dbReads); // null null 1
console.log(find('999', 6000), dbReads); // null 2
```

Nhớ xoá key "không tồn tại" khi bản ghi được tạo. Đo **hit ratio**, latency khi hit và miss, số eviction và bộ nhớ để biết cache có thật sự giúp.

## 8. Lỗi thường gặp

❌ Key thiếu tenant/user: người này thấy dữ liệu người kia. ✅ `tenant:1:user:2:orders`.

❌ Không TTL: dữ liệu sai sống mãi.

❌ Redis chết làm API chết theo. ✅ Timeout ngắn, coi lỗi cache là miss, nhưng phải bảo đảm DB chịu nổi.

❌ Cache mọi thứ. ✅ Đo hit ratio, chỉ cache chỗ đọc nhiều, tính tốn kém.

❌ Đổi cấu trúc object nhưng giữ key cũ. ✅ Có version trong key.

## 9. Câu hỏi phỏng vấn

> [!question]- Làm sao giữ cache và database nhất quán
> Không đảm bảo tuyệt đối được nếu không có transaction chung. Cache-aside + xoá sau khi ghi + TTL, tăng cường bằng CDC/version tuỳ mức yêu cầu. Nêu rõ cửa sổ dữ liệu cũ chấp nhận được.

> [!question]- Cache stampede là gì
> Nhiều request cùng miss một key và cùng tính lại. Chống bằng single-flight/lock, phục vụ bản cũ trong khi làm mới.

> [!question]- Cache local hay Redis
> Local nhanh nhất nhưng mỗi instance một bản, khó invalidate. Redis thống nhất, thêm một hop mạng. Có thể dùng hai tầng.

## Tham khảo

- [NestJS Caching](https://docs.nestjs.com/techniques/caching)
- [AWS: Caching challenges and strategies](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/)
- [Redis: key eviction](https://redis.io/docs/latest/develop/reference/eviction/)

---

Bài trước: [Stateless và scaling](./03-stateless-scaling.md) · Bài sau: [Queue và xử lý bất đồng bộ](./05-queue-async.md)
