---
title: "NestJS: caching với cache-manager và Redis"
status: done
---

# Caching

> [!summary] Tóm tắt
> - `@nestjs/cache-manager` (12.x) dùng `cache-manager` 7, lưu trữ qua **Keyv**. Mặc định: trong bộ nhớ process, giới hạn 5.000 entry.
> - **TTL tính bằng milliseconds**. Không đặt `ttl` (hoặc `0`) là không hết hạn.
> - `CacheInterceptor` mặc định chỉ cache `GET`, key là URL. Cái khó không phải ghi cache mà là **invalidate** đúng.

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

Ba lớp xếp chồng lên nhau, và nhiều hành vi khó hiểu đến từ việc nhầm lớp:

| Lớp | Việc của nó |
|---|---|
| `@nestjs/cache-manager` | Tạo provider `CACHE_MANAGER`, `CacheInterceptor`, đóng kết nối store khi app tắt |
| `cache-manager` | API `get/set/del/wrap`, điều phối **nhiều store** |
| `Keyv` + adapter | Namespace, serialize, tính thời điểm hết hạn, nói chuyện với Redis hoặc `Map` |

Store mặc định là một `Map` trong process. Module giới hạn nó ở 5.000 entry (option `max`; `0` là bỏ giới hạn) để key sinh từ input người dùng không làm bộ nhớ tăng mãi. Store bạn tự truyền vào `stores` thì tự lo giới hạn.

## 2. Cache-aside thủ công

```mermaid
flowchart LR
    A["Đọc"] --> B{"Cache có?"}
    B -- "hit" --> C["Trả về"]
    B -- "miss" --> D["Đọc DB"] --> E["Ghi cache kèm TTL"] --> C
    W["Ghi"] --> X["Cập nhật DB"] --> Y["XOÁ key cache"]
```

Cache không tự biết DB đã đổi. Trong **cache-aside**, ứng dụng giữ cả hai đầu: đọc thì nạp cache khi miss, ghi thì xoá key để lần đọc sau nạp lại.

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

Version trong key (`v1`) giải quyết chuyện rolling deploy: nếu shape của `Product` đổi mà giữ key cũ, instance mới đọc phải object do code cũ ghi.

Xoá sau commit vẫn còn một cửa sổ race: một lần đọc đã lấy giá trị cũ từ DB nhưng ghi vào cache **sau** khi bạn xoá. Chạy được:

```ts
import { setTimeout as sleep } from 'node:timers/promises';

const db = { price: 100 };
const cache = new Map<string, number>();

async function read(dbDelay: number) {
  if (cache.has('p')) return cache.get('p');
  const value = db.price;      // SELECT thấy giá cũ
  await sleep(dbDelay);        // kết quả về chậm
  cache.set('p', value);       // ghi SAU khi writer đã xoá
  return value;
}
async function write(price: number) {
  db.price = price;
  cache.delete('p');
}

const pending = read(30);
await sleep(10);
await write(200);
console.log(await pending);              // 100
console.log(cache.get('p'), db.price);   // 100 200  ← cache cũ cho đến hết TTL
```

Vì vậy **luôn đặt TTL**, kể cả khi đã invalidate: TTL là giới hạn trên của thời gian dữ liệu sai. Dữ liệu không được phép sai (số dư, tồn kho lúc đặt hàng) thì đọc thẳng DB trong transaction.

`cache.wrap(key, fn, ttl)` gộp get → tính → set, và hơn thế: nhiều lời gọi `wrap` cùng key đang chạy đồng thời **trong một instance** chỉ chạy `fn` một lần.

```ts
return this.cache.wrap(`product:v1:${id}`, () => this.repo.findById(id), 60_000);
```

`cache-manager` 7.2 còn có option `preventStaleWrapWrites` (truyền cùng `stores`): `set`/`del` cùng key trong lúc `fn` đang chạy sẽ huỷ việc ghi kết quả cũ. Nó chỉ thấy các lệnh trong cùng process, không chặn được race giữa các instance.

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

Với mỗi request, interceptor làm: tính key bằng `trackBy()` → `get` → có giá trị thì trả luôn, không thì chạy handler rồi `set`. Hệ quả cần biết:

- Response HTTP có header `X-Cache: HIT` hoặc `MISS`, dùng để kiểm tra nhanh.
- Guard chạy **trước** interceptor nên vẫn được kiểm tra khi hit. Pipe và handler thì không chạy.
- Đọc cache lỗi thì interceptor gọi handler như miss; ghi lỗi chỉ được log.
- `StreamableFile`, response dạng stream và `@Sse()` không được cache.
- Kết quả `null`/`undefined` không bao giờ được tính là hit.

Giới hạn:

- Mặc định chỉ cache `GET` (khai `@CacheKey()` thì bỏ qua kiểm tra này).
- Route tiêm `@Res()` không dùng được.
- Key mặc định là URL, gồm cả query string. Response phụ thuộc user mà key chỉ theo URL thì **lộ dữ liệu người khác**.
- WebSocket/microservice phải khai `@CacheKey()`, không có key thì không cache gì.
- Không hoạt động đúng với GraphQL (interceptor chạy theo từng field resolver).

`@CacheKey('catalog:all')` là key cố định: nếu route sau này nhận thêm `?page=2`, mọi trang dùng chung một entry. Đổi key theo tenant thì override `trackBy`:

```ts
@Injectable()
export class TenantCacheInterceptor extends CacheInterceptor {
  protected trackBy(context: ExecutionContext): string | undefined {
    const key = super.trackBy(context) as string | undefined; // undefined khi không phải GET
    const req = context.switchToHttp().getRequest();
    return key && `${req.user?.tenantId ?? 'anon'}:${key}`;
  }
}
```

Interceptor không tự invalidate. Muốn `del` khi ghi thì phải biết key; với key theo URL (nhiều biến thể query) thì thường chỉ còn TTL. Dữ liệu cần invalidate chính xác hãy dùng cache thủ công ở mục 2.

## 4. Redis

Nhiều instance thì cache trong bộ nhớ mỗi nơi một bản, `del` ở instance A không đụng tới bản ở instance B. Dùng store dùng chung:

```bash
npm i @keyv/redis keyv cacheable
```

```ts
import { createKeyv } from '@keyv/redis';
import { KeyvCacheableMemory } from 'cacheable';
import { Keyv } from 'keyv';

CacheModule.registerAsync({
  isGlobal: true,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => {
    const l1 = new Keyv({ store: new KeyvCacheableMemory({ lruSize: 1000 }), ttl: 5_000 });
    const l2 = createKeyv(config.getOrThrow<string>('REDIS_URL'));
    l2.on('error', (e) => console.error('Redis cache', e.message)); // thiếu listener có thể crash app
    return { stores: [l1, l2] };   // không đặt ttl ở module: xem giải thích bên dưới
  },
});
```

`cache-manager` xử lý danh sách `stores` như sau (đọc từ source 7.2):

| Thao tác | Hành vi |
|---|---|
| `get` | Hỏi lần lượt L1 → L2, lấy giá trị đầu tiên. **Không** chép giá trị từ L2 lên L1 |
| `set` | Ghi vào **tất cả** store |
| `del` | Xoá ở tất cả store của instance này |
| `wrap` | Như `get`, nhưng hit ở L2 thì ghi ngược lên L1 |

Hai bẫy đi kèm:

- **TTL truyền vào đè TTL của từng store.** `set(key, value, 60_000)`, `@CacheTTL` hay `ttl` của module đều làm L1 giữ 60 giây. Muốn L1 ngắn, L2 dài thì không đặt `ttl` ở module và không truyền `ttl` khi ghi, để mỗi `Keyv` dùng `ttl` riêng (khi đó L2 ở ví dụ trên cũng cần `ttl` riêng, ví dụ `l2.ttl = 60_000`).
- **L1 của instance khác không bị xoá** khi bạn `del`. Instance B còn trả giá cũ cho đến khi entry L1 của nó hết hạn. Không chấp nhận được thì bỏ L1, hoặc phát tín hiệu invalidate qua pub/sub.

**Khi Redis lỗi**, Keyv không ném ra mà phát event `error`: `get` trả `undefined` (thành miss, toàn bộ tải đổ xuống DB), còn `set`/`del` thất bại mà lời gọi vẫn resolve. Một `del` thất bại nghĩa là dữ liệu cũ sống đến hết TTL, không ai được báo ngoài log. Vì vậy cần alert trên event `error` và DB phải chịu được lúc mất cache. Lệnh gửi đi khi mất kết nối có thể bị treo chờ tuỳ cấu hình Redis client; hành vi này với `@keyv/redis` 6.2 chưa được kiểm chứng ở đây, hãy tắt Redis ở staging để xem.

Keyv serialize sang JSON: class instance quay về thành object thường, `Date` thành chuỗi. Store trong bộ nhớ mặc định giữ **reference**, sửa object lấy ra là sửa luôn cache; coi giá trị cache là read-only.

Để Redis đóng kết nối gọn khi nhận `SIGTERM`, cần `app.enableShutdownHooks()`; module ngắt store ở `onApplicationShutdown`.

## 5. Stampede và các bẫy

**Cache stampede**: key nóng hết hạn, hàng trăm request cùng miss và cùng đập vào DB. Cơ chế gộp request trong một process mà `wrap` dùng, viết lại cho dễ thấy (chạy được):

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

Mấu chốt là lưu **Promise đang chạy**, không chỉ kết quả: request thứ 2 đến trước khi DB trả lời vẫn có thứ để `await`. Với 10 instance thì tối đa 10 query đồng thời; nếu vậy vẫn quá nhiều mới cần distributed lock.

Cách khác là **làm mới trước khi hết hạn**: `wrap(key, fn, ttl, refreshThreshold)`. Khi TTL còn lại nhỏ hơn `refreshThreshold`, caller nhận ngay giá trị cũ còn hạn, `fn` chạy nền để ghi giá trị mới. Key nóng không bao giờ rơi vào miss; key ít dùng vẫn hết hạn bình thường.

| Vấn đề | Biểu hiện | Cách giảm |
|---|---|---|
| Stampede | DB tăng vọt khi key hết hạn | `wrap`, lock, refresh trước hạn |
| Avalanche | Nhiều key hết hạn cùng lúc (nạp đồng loạt sau deploy) | Cộng jitter: `60_000 + Math.random() * 6_000` |
| Penetration | Hỏi id không tồn tại liên tục | Cache một giá trị đánh dấu `{ found: false }` với TTL ngắn, rate limit |
| Stale | Dữ liệu cũ sau khi ghi | Xoá key sau commit, TTL làm lưới an toàn |

Theo dõi production bằng hit ratio, latency của lệnh Redis và số query DB. Hit ratio thấp nghĩa là cache đang tốn thêm một round trip mà không tiết kiệm gì.

## 6. Lỗi thường gặp

❌ `ttl: 60` nghĩ là 60 giây → 60 ms. ✅ `60_000`.

❌ Cache response của `/me` theo URL. ✅ Key chứa user id, hoặc không cache.

❌ Cập nhật cache rồi mới ghi DB. ✅ Ghi DB, commit, rồi xoá key.

❌ Ghi không TTL vào Redis → key sống mãi, dữ liệu sai cũng sống mãi.

❌ Cache thao tác có tác dụng phụ (`POST` tạo đơn).

Chi tiết Redis (eviction, persistence, cluster) thuộc phần database.

## 7. Câu hỏi phỏng vấn

> [!question]- Cache-aside là gì?
> Ứng dụng đọc cache trước, miss thì đọc DB rồi ghi cache; khi ghi thì cập nhật DB và xoá key.

> [!question]- Vì sao xoá key thay vì ghi đè?
> Hai lần ghi đồng thời có thể ghi cache theo thứ tự ngược với DB. Xoá key đơn giản hơn, tuy vẫn còn cửa sổ race nhỏ (đọc chậm ghi lại giá trị cũ) nên cần TTL.

> [!question]- Nhiều instance thì cache thế nào?
> Store dùng chung (Redis). Cache trong process chỉ làm L1 với TTL ngắn, vì `del` không tới được L1 của instance khác.

> [!question]- Redis chết thì sao?
> Với Keyv, đọc thành miss và ghi/xoá thất bại chỉ phát event `error`. Cần alert, giới hạn tải xuống DB, và TTL để dữ liệu chưa được xoá tự hết hạn.

## Tham khảo

- [NestJS: Caching](https://docs.nestjs.com/data/caching)
- [cache-manager](https://github.com/jaredwray/cacheable/tree/main/packages/cache-manager) · [Keyv](https://keyv.org/)

---

Bài trước: [Transaction, migration, N+1](./10-transactions-migrations-n-plus-one.md) · Bài tiếp: [Queue, scheduling, event](./12-queues-scheduling-events.md)
