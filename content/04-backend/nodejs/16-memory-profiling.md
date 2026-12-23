---
title: "Quản lý bộ nhớ và profiling"
status: done
---

# Quản lý bộ nhớ và profiling

> [!summary] Tóm tắt 30 giây
> - `rss` là tổng RAM của process, `heapUsed` là object JS, `external` / `arrayBuffers` là Buffer.
> - Rò bộ nhớ trong Node thường do: cache không giới hạn, listener không gỡ, timer, closure giữ object lớn.
> - Tìm rò: so sánh **hai heap snapshot**. Tìm CPU nóng: `--cpu-prof`.
> - Trong container, đặt giới hạn heap **thấp hơn** memory limit.

Nguyên lý garbage collection của JavaScript xem [Bộ nhớ và GC](../../02-languages/javascript/23-memory-gc.md).

## Mục lục

- [1. Bộ nhớ của một process](#1-bộ-nhớ-của-một-process)
- [2. Heap V8 và GC](#2-heap-v8-và-gc)
- [3. Giới hạn heap](#3-giới-hạn-heap)
- [4. Các kiểu rò bộ nhớ](#4-các-kiểu-rò-bộ-nhớ)
- [5. Heap snapshot](#5-heap-snapshot)
- [6. CPU profile](#6-cpu-profile)
- [7. Đo trong code](#7-đo-trong-code)
- [8. Công cụ và quy trình](#8-công-cụ-và-quy-trình)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Bộ nhớ của một process

```js
// usage.mjs
const mb = (n) => Math.round(n / 1024 / 1024);
const before = process.memoryUsage();
const objects = Array.from({ length: 200_000 }, (_, i) => ({ i, name: `u${i}` }));
const buffer = Buffer.alloc(30 * 1024 * 1024, 1);
const after = process.memoryUsage();

console.log(mb(after.heapUsed - before.heapUsed) > 5);     // true  (object nằm trên heap)
console.log(mb(after.arrayBuffers - before.arrayBuffers)); // 30    (Buffer nằm ngoài heap)
console.log(objects.length, buffer.length > 0);            // 200000 true
```

| Trường | Gồm |
|---|---|
| `rss` | Toàn bộ RAM process đang giữ (code, stack, heap, Buffer, native) |
| `heapTotal` | Heap V8 đã xin |
| `heapUsed` | Heap đang dùng |
| `external` | Bộ nhớ C++ gắn với object JS |
| `arrayBuffers` | `ArrayBuffer`, `Buffer` (nằm trong `external`) |

## 2. Heap V8 và GC

```mermaid
flowchart LR
    N["Object mới<br/>young generation"] -- "sống qua vài lần Scavenge" --> O["old generation"]
    N -- "chết sớm" --> X["thu hồi nhanh"]
    O -- "Mark-Sweep-Compact" --> Y["thu hồi"]
```

- **Scavenge** (minor GC): nhanh, chạy thường xuyên.
- **Mark-Compact** (major GC): tốn hơn, phần lớn chạy đồng thời hoặc tăng dần để giảm thời gian dừng.
- Object được giữ khi còn **đường tham chiếu từ root**. Tham chiếu vòng không phải rò.

## 3. Giới hạn heap

```bash
node --max-old-space-size=1536 app.js        # MB
node --max-old-space-size-percentage=75 app.js
NODE_OPTIONS="--max-old-space-size=1536" node app.js
```

```js
// limit.mjs
import { getHeapStatistics } from 'node:v8';
console.log(getHeapStatistics().heap_size_limit > 0); // true
```

Container có limit 2 GB thì để heap khoảng 75%: phần còn lại cho Buffer, stack, code native. Vượt heap limit: lỗi `JavaScript heap out of memory`. Vượt limit container: kernel giết process (exit 137), **không** có stack trace.

Tăng heap không sửa được rò, chỉ làm chết muộn hơn.

## 4. Các kiểu rò bộ nhớ

```js
// ❌ cache không giới hạn
const cache = new Map();
app.get('/u/:id', async (req, res) => {
  cache.set(req.params.id, await load(req.params.id));
});
// ✅ giới hạn số phần tử (LRU) và TTL, hoặc dùng Redis

// ❌ listener cộng dồn
emitter.on('data', handler);   // mỗi request
// ✅ once hoặc off khi xong

// ❌ timer không bao giờ xoá, giữ cả closure
const t = setInterval(() => use(bigObject), 1000);
// ✅ clearInterval

// ❌ promise không bao giờ settle giữ closure
// ✅ timeout cho mọi thao tác chờ

// ❌ mảng log, metric trong RAM cứ dài ra
// ✅ flush định kỳ, có trần
```

Cache theo object nên dùng `WeakMap`: khoá không còn ai giữ thì entry được thu hồi.

LRU tối giản dựa trên thứ tự chèn của `Map`:

```js
// lru.mjs
class LRU {
  #map = new Map();
  constructor(max) { this.max = max; }
  get(k) {
    if (!this.#map.has(k)) return undefined;
    const v = this.#map.get(k);
    this.#map.delete(k);
    this.#map.set(k, v);       // đưa lên mới nhất
    return v;
  }
  set(k, v) {
    this.#map.delete(k);
    this.#map.set(k, v);
    if (this.#map.size > this.max) this.#map.delete(this.#map.keys().next().value);
  }
  keys() { return [...this.#map.keys()]; }
}

const c = new LRU(2);
c.set('a', 1); c.set('b', 2); c.get('a'); c.set('c', 3);
console.log(c.keys()); // [ 'a', 'c' ]
```

## 5. Heap snapshot

Quy trình ba bước: chụp sau khi khởi động ổn định → chạy tải → chụp lại, so sánh trong Chrome DevTools (tab **Memory**, chế độ **Comparison**). Loại object nào tăng theo số request là nghi phạm, xem **Retainers** để biết ai giữ.

```js
// snapshot.mjs
import { writeHeapSnapshot } from 'node:v8';
import { statSync, rmSync } from 'node:fs';

const file = writeHeapSnapshot('demo.heapsnapshot');
console.log(file, statSync(file).size > 100_000); // demo.heapsnapshot true
rmSync(file);
```

```bash
node --heapsnapshot-signal=SIGUSR2 app.js          # chụp khi nhận signal (không hỗ trợ Windows)
node --heapsnapshot-near-heap-limit=2 app.js       # tự chụp khi sắp hết heap
node --heap-prof app.js                            # lấy mẫu nơi cấp phát
```

> [!warning]
> Chụp snapshot **chặn event loop** và cần thêm bộ nhớ cỡ gấp đôi heap. File chứa dữ liệu thật trong RAM (token, thông tin người dùng): bảo vệ như dữ liệu nhạy cảm.

## 6. CPU profile

```bash
node --cpu-prof --cpu-prof-dir=./prof app.js   # ghi file .cpuprofile khi process thoát
node --inspect app.js                          # mở chrome://inspect, tab Performance
```

Mở `.cpuprofile` bằng DevTools hoặc VS Code, xem **flame chart**: hàm chiếm bề ngang lớn là nơi tốn thời gian. `--inspect` chỉ nghe `127.0.0.1`, **không** mở ra internet (ai nối được là chạy được code tuỳ ý).

## 7. Đo trong code

```js
// timing.mjs
import { performance, PerformanceObserver } from 'node:perf_hooks';

const obs = new PerformanceObserver((list) => {
  for (const e of list.getEntries()) console.log(e.name, e.duration >= 0); // tinh-tong true
  obs.disconnect();
});
obs.observe({ entryTypes: ['measure'] });

performance.mark('a');
for (let i = 0, s = 0; i < 1e6; i++) s += i;
performance.measure('tinh-tong', 'a');
```

## 8. Công cụ và quy trình

| Công cụ | Dùng để |
|---|---|
| `process.memoryUsage`, `v8.getHeapStatistics` | Metric định kỳ |
| `--trace-gc` | Xem GC chạy khi nào, giải phóng bao nhiêu |
| Heap snapshot, `--heap-prof` | Rò bộ nhớ |
| `--cpu-prof`, `--inspect` | CPU |
| `--report-on-fatalerror` | Báo cáo chẩn đoán khi sập |
| `autocannon` | Tạo tải HTTP |
| OpenTelemetry, APM | Theo dõi production |

Trước khi tối ưu: đo, tìm nút thắt, sửa một thứ, đo lại.

**Đọc đồ thị**: răng cưa quay về cùng mức là bình thường. Đáy răng cưa **tăng dần** qua nhiều giờ mới là rò. `rss` không giảm ngay sau GC cũng là bình thường, vì allocator giữ lại vùng nhớ.

## 9. Câu hỏi phỏng vấn

> [!question]- Service bị restart liên tục vì OOM, bạn điều tra thế nào?
> Xem exit code và metric để biết vượt heap hay vượt limit container, kiểm tra cấu hình heap, so `heapUsed` với `rss` / `external`, rồi so hai heap snapshot.

> [!question]- Nguyên nhân rò bộ nhớ phổ biến?
> Cache không trần, event listener, timer, biến global, promise treo.

> [!question]- `heapUsed` ổn mà `rss` tăng thì sao?
> Bộ nhớ ngoài heap: Buffer, addon native, hoặc phân mảnh allocator. Xem `external`, `arrayBuffers`.

## Tham khảo

- [Node.js: Memory diagnostics](https://nodejs.org/en/learn/diagnostics/memory)
- [Node.js: Profiling](https://nodejs.org/en/learn/getting-started/profiling)
- [Node.js: V8 module](https://nodejs.org/api/v8.html)
- [Chrome DevTools: Heap snapshots](https://developer.chrome.com/docs/devtools/memory-problems/heap-snapshots)

---

- Trước đó: [Error handling và graceful shutdown](15-error-handling-shutdown.md)
- Tiếp theo: [Bảo mật](17-security.md)
