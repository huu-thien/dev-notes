---
title: "Caching trong backend"
status: done
---

# Caching trong backend

> [!summary] Tóm tắt
> - Cache lưu bản sao dữ liệu ở nơi đọc nhanh hơn, đổi lấy nguy cơ **dữ liệu cũ**.
> - Mẫu phổ biến: **cache-aside** + **TTL** + xoá key khi ghi.
> - Phải tính tới **stampede**, **penetration**, **avalanche**, hot key.
> - Luôn hỏi: dữ liệu được phép cũ bao lâu, và database có chịu nổi khi cache trống không?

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

Cache có ích khi **đọc nhiều hơn ghi**, kết quả được dùng lại, và tính lại thì đắt. Thiếu một trong ba (mỗi key chỉ đọc một lần, dữ liệu đổi liên tục) thì cache chỉ thêm độ phức tạp.

| Tầng | Ví dụ | Nhanh | Chia sẻ |
|---|---|---|---|
| Browser | [HTTP cache](../api-design/05-caching-etag.md) | Nhất, không ra mạng | Một người dùng |
| CDN | Edge | Rất nhanh | Mọi người |
| In-process | `Map`, LRU | Dưới micro giây | Một instance |
| Distributed | Redis, Valkey, Memcached | Dưới mili giây tới vài mili giây (một network hop) | Mọi instance |
| Database | Buffer pool, materialized view | | |

Memory có hạn nên khi đầy phải **evict**: LRU (lâu nhất chưa được dùng), LFU (ít được dùng nhất), FIFO. **TTL** là chuyện khác: hết hạn theo thời gian dù còn chỗ. Redis mặc định `maxmemory-policy noeviction`: đầy thì lệnh ghi báo lỗi, dùng làm cache phải đặt `maxmemory` và policy như `allkeys-lru` hoặc `allkeys-lfu`.

## 2. Chiến lược đọc ghi

| Chiến lược | Cách làm | Đánh đổi |
|---|---|---|
| **Cache-aside** | App đọc cache, miss thì đọc DB rồi ghi cache | Phổ biến nhất; lần đầu luôn miss; app tự lo invalidate |
| Read-through | Lớp cache tự nạp khi miss | Logic nạp nằm trong cache layer |
| Write-through | Ghi qua lớp cache, lớp cache ghi DB đồng bộ | Ghi chậm hơn; cache ấm cả với dữ liệu không ai đọc |
| Write-behind | Ghi cache trước, DB sau | Ghi nhanh, mất dữ liệu nếu cache chết trước khi flush |
| Refresh-ahead | Làm mới trước khi hết hạn | Cho key nóng; tốn công nếu key không được đọc nữa |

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

Cache-aside phổ biến vì cache chết thì app vẫn chạy được bằng DB, và chỉ dữ liệu thật sự được đọc mới chiếm memory.

## 3. Cache-aside chạy được

Kèm **single-flight**: nhiều request cùng miss một key chỉ nạp một lần, các request còn lại chờ chung một promise.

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
const load = async () => { dbReads++; const snapshot = name; await sleep(10); return snapshot; };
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

// invalidate trong lúc đang load: kết quả cũ không được ghi vào cache
clock = 10_000;
const old = cache.get('u:1', load); // chụp 'Bình'
name = 'Chi';
cache.invalidate('u:1');
console.log(await old, await cache.get('u:1', load)); // Bình Chi
```

Dòng `if (inflight.get(key) === p)` là chỗ quan trọng: `invalidate` xoá promise đang bay, nên khi nó hoàn thành muộn sẽ không ghi giá trị cũ vào `store`. Lỗi của `load` không được cache (`finally` xoá promise), lần sau thử lại.

Single-flight này chỉ trong **một instance**. Với 20 instance, một key hết hạn vẫn có tối đa 20 lần đọc DB, thường chấp nhận được. Muốn chặt hơn thì dùng lock ngắn trong Redis (mục 5).

## 4. Invalidation và race

Khi dữ liệu đổi có hai lựa chọn: **cập nhật** key hay **xoá** key. Cập nhật có lỗi khi hai writer đan xen:

| Thời điểm | Writer A (giá = 10) | Writer B (giá = 20) | DB | Cache |
|---|---|---|---|---|
| t1 | `UPDATE` = 10 | | 10 | cũ |
| t2 | | `UPDATE` = 20 | 20 | cũ |
| t3 | | `SET` cache = 20 | 20 | 20 |
| t4 | `SET` cache = 10 (đến muộn) | | 20 | **10** |

Cache sai cho tới khi hết TTL. Xoá thì thứ tự nào cũng cho kết quả là "không có key", lần đọc sau nạp lại từ DB.

Thứ tự phải là **ghi DB trước, xoá cache sau**. Xoá trước thì reader chen vào giữa sẽ đọc giá trị cũ (chưa commit cái mới) và nạp lại đúng cái vừa xoá.

Xoá sau khi ghi vẫn còn một race hẹp hơn:

| Thời điểm | Reader | Writer | DB | Cache |
|---|---|---|---|---|
| t1 | miss, `SELECT` được 10 | | 10 | trống |
| t2 | | `UPDATE` = 20, commit | 20 | trống |
| t3 | | `DEL` | 20 | trống |
| t4 | `SET` = 10 | | 20 | **10** |

Cần reader bị chậm giữa t1 và t4 lâu hơn cả thao tác ghi (GC pause, mạng chậm, hoặc đọc từ replica bị lag, khi đó cửa sổ rộng hơn nhiều). Cách giảm:

- TTL làm lưới an toàn: sai cũng chỉ sai có hạn.
- **Version trong giá trị**: lưu kèm version của row, `SET` bằng Lua script chỉ khi version mới hơn bản đang có (nhớ rằng nếu writer xoá hẳn key thì không còn gì để so, nên writer phải để lại version tối thiểu thay vì xoá).
- **Delayed double delete**: xoá, chờ vài giây, xoá lại. Đơn giản nhưng chỉ giảm xác suất.
- Invalidate theo change stream của database (**CDC**): một consumer đọc WAL/binlog và xoá key, không phụ thuộc app có nhớ xoá hay không.

Một lỗ hổng khác: commit thành công nhưng lệnh `DEL` lỗi (Redis timeout, process crash). Không có transaction chung giữa DB và cache, nên muốn chắc phải retry việc xoá qua queue/[outbox](./05-queue-async.md#6-outbox-pattern) hoặc CDC.

Dữ liệu quyết định tiền, tồn kho, quyền truy cập: đọc từ nguồn gốc trong transaction, đừng quyết định dựa trên cache.

## 5. Ba sự cố kinh điển

| Sự cố | Chuyện gì | Cách chống |
|---|---|---|
| **Stampede** | Key nóng hết hạn, hàng loạt request cùng đổ vào DB | Single-flight, lock, stale-while-revalidate, refresh-ahead |
| **Penetration** | Hỏi liên tục key **không tồn tại** | Cache kết quả rỗng TTL ngắn, Bloom filter, validate ID |
| **Avalanche** | Rất nhiều key hết hạn cùng lúc, hoặc cache sập | TTL cộng jitter, HA, circuit breaker, giới hạn tải vào DB |

### Stampede theo timeline

Giả sử key `home:feed` được đọc 1000 lần/giây, tính lại mất 500 ms, TTL 60 giây.

| Thời điểm | Không bảo vệ | Stale-while-revalidate |
|---|---|---|
| t = 60,000 s | Key hết hạn | Hết hạn "mềm", bản cũ vẫn còn |
| t = 60,001 s | Request 1 miss, chạy query | Request 1 lấy lock, nạp lại ở nền, trả bản cũ |
| t = 60,001 đến 60,500 s | Khoảng 500 request cùng miss, cùng chạy query nặng | Tất cả nhận bản cũ ngay |
| t = 60,500 s | DB quá tải, query không còn xong trong 500 ms, miss tiếp tục dồn | Ghi bản mới |

Cột trái là vòng phản hồi dương: DB càng chậm, cửa sổ miss càng dài, càng nhiều query. **Stale-while-revalidate** tách hai mốc thời gian: hết `freshUntil` thì làm mới, chỉ hết `staleUntil` mới bắt người đọc chờ.

```ts
// run: swr.ts
import { setTimeout as sleep } from 'node:timers/promises';

let clock = 0;
let version = 0;
const load = async () => { await sleep(10); return `v${++version}`; };

type Entry = { value: string; freshUntil: number; staleUntil: number };
let entry: Entry | undefined;
let refreshing: Promise<string> | undefined;

function refresh() {
  refreshing ??= load()
    .then((value) => {
      entry = { value, freshUntil: clock + 60, staleUntil: clock + 360 };
      return value;
    })
    .finally(() => { refreshing = undefined; });
  return refreshing;
}

async function get() {
  if (entry && clock < entry.freshUntil) return entry.value;
  if (entry && clock < entry.staleUntil) {
    refresh().catch(() => {}); // lỗi thì vẫn còn bản cũ để trả
    return entry.value;
  }
  return refresh(); // không còn gì để trả: phải chờ
}

console.log(await get()); // v1
clock = 61;
console.log(await get(), await get(), version); // v1 v1 1
await sleep(30);
console.log(await get(), version); // v2 2
```

Cái giá: người đọc có thể thấy dữ liệu cũ thêm một khoảng, không dùng cho số dư hay quyền.

Với nhiều instance, lock ở Redis: `SET lock:home:feed <token> NX PX 5000`. Ai nhận `OK` thì nạp, người khác trả bản cũ hoặc chờ ngắn rồi đọc lại. Lock phải có TTL để instance crash không giữ lock vĩnh viễn, và khi nhả chỉ xoá nếu token còn là của mình, xem [distributed lock](./06-concurrency-transactions.md#6-distributed-lock-và-saga).

### Penetration và avalanche

Penetration: ai đó gọi `/products/abc123` với ID ngẫu nhiên, mỗi lần đều miss cache và chạm DB, cache không giúp gì. Kiểm tra định dạng ID chặn được phần rác; negative caching (mục 7) chặn việc hỏi lặp; Bloom filter trả lời "chắc chắn không có" mà không cần lưu từng ID (đổi lại có false positive và khó xoá phần tử).

Avalanche: nạp 100 nghìn sản phẩm lúc khởi động cùng TTL 300 giây thì đúng 300 giây sau tất cả cùng hết hạn. Cộng jitter để rải ra:

```ts
const ttlSeconds = 300 + Math.floor(Math.random() * 60); // jitter
```

Khi cả cache sập, toàn bộ traffic đọc đổ vào DB. Nếu DB chỉ chịu được 10% lượng đó thì "coi lỗi cache là miss" là chưa đủ: phải giới hạn số query đồng thời và từ chối phần còn lại. Sau khi Redis khởi động lại, cache trống (**cold cache**) cũng gây hiệu ứng tương tự.

**Hot key**: một key nhận quá nhiều traffic, dồn vào một node Redis. Thêm cache local TTL vài giây, hoặc nhân bản key (`key#1..key#N`, chọn ngẫu nhiên khi đọc, xoá tất cả khi ghi).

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

- `wrap` là cache-aside gói sẵn: có thì trả, không thì gọi hàm rồi lưu.
- `CacheInterceptor` chỉ cache `GET`, key theo URL: **không** gắn cho endpoint trả dữ liệu theo người dùng nếu không đưa user vào key.
- Store Redis serialize sang JSON: `Date` quay lại thành chuỗi, class instance thành object thường (mất method).

Xem thêm [Caching trong NestJS](../nestjs/11-caching.md).

## 7. Negative caching

Cache cả kết quả "không tồn tại" để chặn penetration, với TTL ngắn hơn vì bản ghi có thể được tạo ngay sau đó:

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
  cache.set(id, { value, expires: now + (value !== null ? 60_000 : 5_000) });
  return value;
}

console.log(find('999', 0), find('999', 1000), dbReads); // null null 1
console.log(find('999', 6000), dbReads); // null 2
```

Phải phân biệt được "chưa có trong cache" với "đã biết là không có": ở đây `hit` khác `undefined` và `value` là `null`. Nhớ xoá key "không tồn tại" khi bản ghi được tạo. Kẻ tấn công dùng ID luôn mới thì negative caching chỉ làm đầy cache, lúc đó cần rate limit hoặc Bloom filter.

Đo **hit ratio**, latency khi hit và miss, số eviction và memory để biết cache có thật sự giúp. Hit ratio 90% nghĩa là DB nhận 10% lượng đọc; tụt còn 80% là tải vào DB **gấp đôi**.

## 8. Lỗi thường gặp

❌ Key thiếu tenant/user: người này thấy dữ liệu người kia. ✅ `tenant:1:user:2:orders`.

❌ Không TTL: dữ liệu sai sống mãi.

❌ Redis chết làm API chết theo. ✅ Timeout ngắn, coi lỗi cache là miss, nhưng phải bảo đảm DB chịu nổi.

❌ Cache mọi thứ. ✅ Đo hit ratio, chỉ cache chỗ đọc nhiều, tính tốn kém.

❌ Đổi cấu trúc object nhưng giữ key cũ: lúc rolling deploy, code mới đọc dữ liệu cũ. ✅ Có version trong key.

❌ Invalidate trước khi transaction commit: reader nạp lại giá trị cũ.

## 9. Câu hỏi phỏng vấn

> [!question]- Làm sao giữ cache và database nhất quán
> Không đảm bảo tuyệt đối được nếu không có transaction chung. Cache-aside + xoá sau khi commit + TTL, tăng cường bằng CDC/version tuỳ mức yêu cầu. Nêu rõ cửa sổ dữ liệu cũ chấp nhận được.

> [!question]- Vì sao xoá cache thay vì cập nhật
> Hai writer đan xen có thể ghi cache theo thứ tự ngược với DB. Xoá không phụ thuộc thứ tự, lần đọc sau lấy từ nguồn.

> [!question]- Cache stampede là gì
> Nhiều request cùng miss một key và cùng tính lại, DB quá tải làm cửa sổ miss dài thêm. Chống bằng single-flight/lock, phục vụ bản cũ trong khi làm mới.

> [!question]- Cache local hay Redis
> Local nhanh nhất nhưng mỗi instance một bản, khó invalidate. Redis thống nhất, thêm một network hop. Có thể dùng hai tầng.

## Tham khảo

- [NestJS Caching](https://docs.nestjs.com/techniques/caching)
- [AWS: Caching challenges and strategies](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/)
- [Redis: key eviction](https://redis.io/docs/latest/develop/reference/eviction/)

---

Bài trước: [Stateless và scaling](./03-stateless-scaling.md) · Bài sau: [Queue và xử lý bất đồng bộ](./05-queue-async.md)
