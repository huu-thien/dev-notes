---
title: "NestJS: caching với cache-manager và Redis"
status: done
---

# Caching

> [!summary] Tóm tắt 30 giây
> - `@nestjs/cache-manager` (12.x) dùng `cache-manager`, lưu trữ qua **Keyv**. Mặc định: trong bộ nhớ process.
> - **TTL tính bằng milliseconds**. Không đặt `ttl` (hoặc `0`) là không hết hạn.
> - `CacheInterceptor` chỉ cache `GET`. Cái khó không phải ghi cache mà là **invalidate** đúng.

## Mục lục

- [1. Cài đặt](#1-cài-đặt)
- [2. Cache-aside thủ công](#2-cache-aside-thủ-công)
- [3. CacheInterceptor](#3-cacheinterceptor)
- [4. Redis](#4-redis)
- [5. Stampede và các bẫy](#5-stampede-và-các-bẫy)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Cài đặt

```bash
npm i @nestjs/cache-manager cache-manager
```

```ts
@Module({ imports: [CacheModule.register({ isGlobal: true, ttl: 30_000 })] })
export class AppModule {}
```

## 2. Cache-aside thủ công

```mermaid
flowchart LR
    A["Đọc"] --> B{"Cache có?"}
    B -- "hit" --> C["Trả về"]
    B -- "miss" --> D["Đọc DB"] --> E["Ghi cache kèm TTL"] --> C
    W["Ghi"] --> X["Cập nhật DB"] --> Y["XOÁ key cache"]
```

```ts
import { CACHE_MANAGER, type Cache } from '@nestjs/cache-manager';

@Injectable()
export class ProductsService {
  constructor(
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly repo: ProductRepository,
  ) {}

  async findOne(id: number) {
    const key = `product:v1:${id}`;          // có version để đổi shape an toàn
    const hit = await this.cache.get<Product>(key);
    if (hit !== undefined) return hit;       // miss là undefined

    const product = await this.repo.findById(id);
    if (product) await this.cache.set(key, product, 60_000);
    return product;
  }

  async update(id: number, patch: Partial<Product>) {
    const product = await this.repo.update(id, patch);
    await this.cache.del(`product:v1:${id}`); // xoá SAU khi DB đã commit
    return product;
  }
}
```

Có sẵn `cache.wrap(key, fn, ttl)` gộp get → tính → set.

## 3. CacheInterceptor

```ts
@Controller('catalog')
@UseInterceptors(CacheInterceptor)
export class CatalogController {
  @Get()
  @CacheKey('catalog:all')
  @CacheTTL(10_000)
  findAll() { return this.service.findAll(); }
}
```

Giới hạn:

- Chỉ cache `GET`.
- Route tiêm `@Res()` không dùng được.
- Key mặc định là URL. Response phụ thuộc user mà key chỉ theo URL thì **lộ dữ liệu người khác**.
- WebSocket/microservice phải khai `@CacheKey()`.
- Không hoạt động đúng với GraphQL (interceptor chạy theo từng field resolver).

Đổi key theo user hoặc tenant:

```ts
@Injectable()
export class TenantCacheInterceptor extends CacheInterceptor {
  protected trackBy(context: ExecutionContext): string | undefined {
    const key = super.trackBy(context);
    const req = context.switchToHttp().getRequest();
    return key && `${req.user?.tenantId ?? 'anon'}:${key}`;
  }
}
```

## 4. Redis

Nhiều instance thì cache trong bộ nhớ mỗi nơi một bản khác nhau. Dùng store dùng chung:

```bash
npm i @keyv/redis keyv cacheable
```

```ts
CacheModule.registerAsync({
  isGlobal: true,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => {
    const redis = new KeyvRedis(config.getOrThrow<string>('REDIS_URL'));
    const l2 = new Keyv({ store: redis, namespace: 'shop' });
    l2.on('error', (e) => console.error('Redis cache', e.message));  // thiếu listener có thể crash app
    return {
      stores: [
        new Keyv({ store: new CacheableMemory({ ttl: 5_000, lruSize: 1000 }) }), // L1 trong process
        l2,                                                                    // L2 Redis
      ],
    };
  },
});
```

Store đầu là store chính, các store sau là dự phòng. L1 của instance khác **không** bị xoá khi bạn `del`, nên TTL L1 phải ngắn.

Keyv serialize sang JSON: class instance quay về thành object thường, `Date` thành chuỗi. Store trong bộ nhớ mặc định giữ **reference**, sửa object lấy ra là sửa luôn cache; coi giá trị cache là read-only.

## 5. Stampede và các bẫy

**Cache stampede**: key nóng hết hạn, hàng trăm request cùng miss và cùng đập vào DB. Gộp request trong một process (chạy được):

```ts
import { setTimeout as sleep } from 'node:timers/promises';

const store = new Map<string, { value: unknown; expires: number }>();
const inflight = new Map<string, Promise<unknown>>();

async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;

  let p = inflight.get(key) as Promise<T> | undefined;
  if (!p) {
    p = load()
      .then((value) => {
        store.set(key, { value, expires: Date.now() + ttlMs });
        return value;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}

let dbCalls = 0;
const loadUser = async () => {
  dbCalls++;
  await sleep(20);
  return { id: 1, name: 'An' };
};

await Promise.all(Array.from({ length: 50 }, () => cached('user:1', 1000, loadUser)));
console.log(dbCalls); // 1
await cached('user:1', 1000, loadUser);
console.log(dbCalls); // 1
```

| Vấn đề | Biểu hiện | Cách giảm |
|---|---|---|
| Stampede | DB tăng vọt khi key hết hạn | Gộp request, lock, refresh trước hạn |
| Avalanche | Nhiều key hết hạn cùng lúc | Cộng jitter ngẫu nhiên vào TTL |
| Penetration | Hỏi id không tồn tại liên tục | Cache cả kết quả rỗng TTL ngắn, rate limit |
| Stale | Dữ liệu cũ sau khi ghi | Xoá key sau commit, TTL làm lưới an toàn |

## 6. Lỗi thường gặp

❌ `ttl: 60` nghĩ là 60 giây → 60 ms. ✅ `60_000`.

❌ Cache response của `/me` theo URL. ✅ Key chứa user id, hoặc không cache.

❌ Cập nhật cache rồi mới ghi DB. ✅ Ghi DB, commit, rồi xoá key.

❌ Cache mọi thứ không TTL trong bộ nhớ → memory leak.

❌ Cache thao tác có tác dụng phụ (`POST` tạo đơn).

Chi tiết Redis (eviction, persistence, cluster) thuộc phần database.

## 7. Câu hỏi phỏng vấn

> [!question]- Cache-aside là gì?
> Ứng dụng đọc cache trước, miss thì đọc DB rồi ghi cache; khi ghi thì cập nhật DB và xoá key.

> [!question]- Vì sao xoá key thay vì ghi đè?
> Hai lần ghi đồng thời có thể ghi cache theo thứ tự ngược với DB. Xoá key đơn giản hơn, tuy vẫn còn cửa sổ race nhỏ nên cần TTL.

> [!question]- Nhiều instance thì cache thế nào?
> Store dùng chung (Redis). Cache trong process chỉ làm L1 với TTL ngắn.

## Tham khảo

- [NestJS: Caching](https://docs.nestjs.com/data/caching)
- [cache-manager](https://github.com/jaredwray/cacheable/tree/main/packages/cache-manager) · [Keyv](https://keyv.org/)

---

Bài trước: [Transaction, migration, N+1](./10-transactions-migrations-n-plus-one.md) · Bài tiếp: [Queue, scheduling, event](./12-queues-scheduling-events.md)
