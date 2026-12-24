---
title: "Quản lý bộ nhớ và profiling"
status: done
---

# Quản lý bộ nhớ và profiling

> [!summary] Tóm tắt
> - `rss` là tổng RAM của process, `heapUsed` là object JS, `external` / `arrayBuffers` là bộ nhớ ngoài heap (Buffer).
> - Memory leak trong Node thường do: cache không giới hạn, listener không gỡ, timer, closure giữ object lớn.
> - Tìm leak: so sánh **heap snapshot** trước và sau tải, rồi lần theo **retainers**. Tìm CPU nóng: `--cpu-prof`.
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
| `rss` | Phần RAM vật lý process đang giữ (code, stack, heap, Buffer, native) |
| `heapTotal` | Heap V8 đã xin |
| `heapUsed` | Heap đang dùng (gồm cả object chết chưa được GC) |
| `external` | Bộ nhớ C++ gắn với object JS |
| `arrayBuffers` | `ArrayBuffer`, `Buffer` (nằm trong `external`) |

Phân biệt này quyết định hướng điều tra. Buffer 30 MB chỉ để lại một object nhỏ trên heap, nên heap snapshot và `--max-old-space-size` gần như không "thấy" nó. `heapUsed` đi ngang mà `rss` tăng thì tìm ở Buffer, addon native, hoặc fragmentation của allocator. Với worker threads, `rss` là của cả process còn các trường heap là của thread đang gọi.

## 2. Heap V8 và GC

```mermaid
flowchart LR
    N["Object mới<br/>young generation"] -- "sống qua vài lần Scavenge" --> O["old generation"]
    N -- "chết sớm" --> X["thu hồi nhanh"]
    O -- "Mark-Sweep-Compact" --> Y["thu hồi"]
```

- **Scavenge** (minor GC): chỉ quét young generation, copy object còn sống sang vùng mới. Chi phí tỉ lệ số object **sống**, nên rẻ khi phần lớn chết sớm (object của một request).
- **Mark-Compact** (major GC): quét old generation, tốn hơn; phần lớn việc marking chạy đồng thời hoặc tăng dần để giảm thời gian dừng.
- Object được giữ khi còn **đường reference từ GC root** (global, stack đang chạy, handle của timer và socket đang mở). Hai object trỏ vòng vào nhau nhưng không ai từ root tới thì vẫn được thu hồi.

"Memory leak" trong ngôn ngữ có GC vì thế nghĩa là: chương trình **vô tình còn giữ** đường tới dữ liệu không bao giờ dùng nữa. GC làm đúng việc của nó.

Khi heap gần đầy, V8 chạy major GC liên tục mà thu được rất ít: CPU tăng, latency tăng trước khi process chết. Một service chậm dần theo thời gian rồi restart là dấu hiệu kinh điển.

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

Có hai trần độc lập, và cái nào chạm trước quyết định bạn thấy gì:

| | Vượt heap limit của V8 | Vượt memory limit của container |
|---|---|---|
| Ai giết | V8 (abort) | Kernel OOM killer (`SIGKILL`) |
| Dấu vết | `JavaScript heap out of memory` kèm stack | Không có gì trong log app, exit code 137 |
| Điều tra | Heap snapshot | `rss`, metric của container |

Container có limit 2 GB thì để old space khoảng 75%: phần còn lại cho young generation, Buffer, stack, code native. Nhiều process trong một container (cluster) hay nhiều worker thì mỗi cái có heap riêng, phải cộng lại.

Tăng heap không sửa được leak, chỉ làm chết muộn hơn.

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

// ❌ promise không bao giờ settle, nằm trong một Map "đang chờ" kèm resolve
// ✅ timeout cho mọi thao tác chờ, xoá entry khi timeout

// ❌ mảng log, metric trong RAM cứ dài ra
// ✅ flush định kỳ, có trần
```

Điểm chung: một collection **sống lâu** (module-level, emitter, timer) nhận thêm phần tử mỗi request và không ai lấy ra. `MaxListenersExceededWarning` (hơn 10 listener cùng event) thường là cảnh báo sớm của leak này, đừng dập bằng `setMaxListeners(0)` khi chưa hiểu.

`WeakMap` phù hợp khi muốn gắn dữ liệu vào một object mà không kéo dài đời sống của nó: key không còn ai khác giữ thì entry được thu hồi. Nó không thay được cache theo id, vì key phải là object (hoặc symbol chưa đăng ký), string và number không dùng được.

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

### 5.1 Quy trình

Heap snapshot là ảnh chụp đồ thị mọi object trên heap: node là object, cạnh là reference. Một ảnh đơn lẻ khó đọc vì phần lớn là dữ liệu hợp lệ. Thứ có giá trị là **hiệu** giữa hai ảnh:

1. Khởi động, chạy tải nhẹ để warm-up (module, cache, JIT), chụp ảnh A.
2. Chạy tải với số request biết trước, chờ request xong, chụp ảnh B.
3. Mở cả hai trong Chrome DevTools (tab **Memory**, Load, chế độ **Comparison**), sắp theo `# Delta`.

Delta bằng đúng (hoặc bội số của) số request là nghi phạm. Đoạn dưới làm bước so sánh bằng code để thấy cái DevTools đang tính:

```js
// leak.mjs
import { writeHeapSnapshot } from 'node:v8';
import { readFileSync, rmSync } from 'node:fs';
import { EventEmitter } from 'node:events';

const bus = new EventEmitter().setMaxListeners(0);
class RequestContext { constructor(id) { this.id = id; this.body = `${id}:`.repeat(100); } }
function handle(id) {
  const ctx = new RequestContext(id);
  bus.on('config', () => ctx.id);          // ❌ không bao giờ off
}

function count(file) {
  const { snapshot, nodes, strings } = JSON.parse(readFileSync(file, 'utf8'));
  const fields = snapshot.meta.node_fields;
  const t = fields.indexOf('type'), n = fields.indexOf('name');
  const result = new Map();
  for (let i = 0; i < nodes.length; i += fields.length) {   // nodes là mảng phẳng
    if (snapshot.meta.node_types[0][nodes[i + t]] !== 'object') continue;
    const name = strings[nodes[i + n]];
    result.set(name, (result.get(name) ?? 0) + 1);
  }
  rmSync(file);
  return result;
}

for (let i = 0; i < 100; i++) handle(i);                    // warm-up
const a = count(writeHeapSnapshot('a.heapsnapshot'));
for (let i = 0; i < 5000; i++) handle(i);                   // tải
const b = count(writeHeapSnapshot('b.heapsnapshot'));

console.log(b.get('RequestContext') - a.get('RequestContext')); // 5000
console.log(bus.listenerCount('config'));                       // 5100
```

### 5.2 Đọc retainers

Biết **cái gì** tăng rồi thì cần biết **ai giữ** nó. Chọn một `RequestContext` trong ảnh B, panel **Retainers** cho chuỗi reference ngược về GC root. Với ví dụ trên, đọc từ object đi lên:

```text
RequestContext
 └ ctx      in system / Context      (scope mà closure capture)
   └ context in closure ()           (arrow function đăng ký làm listener)
     └ phần tử của mảng listener 'config'
       └ _events của EventEmitter
         └ bus                        (biến cấp module, sống cùng process)
```

Chỗ cần sửa thường là mắt xích đầu tiên mà bạn nhận ra là code của mình: ở đây là closure đăng ký vào `bus`. Hai cột kích thước:

- **Shallow size**: bản thân object.
- **Retained size**: tổng bộ nhớ sẽ được giải phóng nếu object này mất đi. Một `Map` shallow vài chục byte có thể retained hàng trăm MB. Sắp theo retained size để tìm "gốc" của khối lớn.

Đặt tên class và tên function giúp snapshot đọc được: object literal chỉ hiện là `Object`.

### 5.3 Lấy snapshot ở production

```js
// snapshot.mjs
import { writeHeapSnapshot } from 'node:v8';
import { statSync, rmSync } from 'node:fs';

const file = writeHeapSnapshot('demo.heapsnapshot');
console.log(file, statSync(file).size > 100_000); // demo.heapsnapshot true
rmSync(file);
```

```bash
node --heapsnapshot-signal=SIGUSR2 app.js          # chụp khi nhận signal (không dùng được trên Windows)
node --heapsnapshot-near-heap-limit=2 app.js       # tự chụp khi sắp hết heap
node --heap-prof app.js                            # sampling: nơi nào cấp phát
```

`--heap-prof` rẻ hơn nhiều và trả lời câu hỏi khác: dòng code nào cấp phát phần bộ nhớ còn sống, không cho biết ai đang giữ.

> [!warning]
> Chụp snapshot **chặn event loop** (heap lớn có thể mất hàng chục giây, đủ để liveness probe fail) và cần thêm bộ nhớ khoảng gấp đôi heap, có thể gây OOM. Gỡ instance khỏi load balancer trước khi chụp. File chứa dữ liệu thật trong RAM (token, thông tin người dùng): bảo vệ như dữ liệu nhạy cảm.

## 6. CPU profile

```bash
node --cpu-prof --cpu-prof-dir=./prof app.js   # ghi file .cpuprofile khi process thoát bình thường
node --inspect app.js                          # mở chrome://inspect, tab Performance
```

CPU profiler là **sampling**: cứ một khoảng ngắn lại ghi call stack hiện tại. Mở `.cpuprofile` bằng DevTools hoặc VS Code, xem **flame chart**: thanh càng rộng là càng nhiều sample rơi vào đó. Phân biệt **self time** (tốn trong chính hàm) và **total time** (gồm hàm con). Thời gian chờ I/O hiện là idle: profile CPU không giải thích được request chậm vì database.

`--cpu-prof` chỉ ghi khi process thoát bình thường, bị signal giết thì mất: cần graceful shutdown. `--inspect` mặc định chỉ nghe `127.0.0.1`, **không** mở ra internet (ai nối được là chạy được code tuỳ ý).

## 7. Đo trong code

```js
// timing.mjs
import { performance, PerformanceObserver, monitorEventLoopDelay } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';

const obs = new PerformanceObserver((list) => {
  for (const e of list.getEntries()) console.log(e.name, e.duration >= 0); // tinh-tong true
  obs.disconnect();
});
obs.observe({ entryTypes: ['measure'] });

performance.mark('a');
for (let i = 0, s = 0; i < 1e6; i++) s += i;
performance.measure('tinh-tong', 'a');

const delay = monitorEventLoopDelay({ resolution: 10 });
delay.enable();
await sleep(30);
const end = Date.now() + 200;
while (Date.now() < end) {}             // chặn event loop 200 ms
await sleep(30);
delay.disable();
console.log(delay.max / 1e6 > 100);     // true  (đơn vị gốc là ns)
```

**Event loop delay** là metric đáng theo dõi nhất bên cạnh memory: nó tăng nghĩa là có việc đồng bộ đang chiếm thread, điều mà CPU trung bình của cả máy không cho thấy.

## 8. Công cụ và quy trình

| Công cụ | Dùng để |
|---|---|
| `process.memoryUsage`, `v8.getHeapStatistics` | Metric định kỳ |
| `--trace-gc` | Xem GC chạy khi nào, giải phóng bao nhiêu |
| Heap snapshot, `--heap-prof` | Memory leak |
| `--cpu-prof`, `--inspect` | CPU |
| `--report-on-fatalerror` | Diagnostic report khi sập |
| `autocannon` | Tạo tải HTTP |
| OpenTelemetry, APM | Theo dõi production |

Trước khi tối ưu: đo, tìm bottleneck, sửa một thứ, đo lại.

**Đọc đồ thị** `heapUsed`: răng cưa quay về cùng mức là bình thường. Đáy răng cưa **tăng dần** qua nhiều chu kỳ tải mới là dấu hiệu leak; tăng rồi đi ngang có thể chỉ là cache đang đầy tới trần. `rss` không giảm ngay sau GC cũng là bình thường, vì V8 và allocator giữ lại vùng nhớ.

## 9. Câu hỏi phỏng vấn

> [!question]- Service bị restart liên tục vì OOM, bạn điều tra thế nào?
> Xem exit code và metric để biết vượt heap limit hay vượt limit container, kiểm tra cấu hình heap, so `heapUsed` với `rss` / `external`, rồi so hai heap snapshot.

> [!question]- Nguyên nhân memory leak phổ biến?
> Cache không trần, event listener, timer, biến global, promise treo.

> [!question]- Shallow size và retained size?
> Shallow là bản thân object. Retained là phần được giải phóng khi object đó mất, gồm mọi thứ chỉ tới được qua nó.

> [!question]- `heapUsed` ổn mà `rss` tăng thì sao?
> Bộ nhớ ngoài heap: Buffer, addon native, hoặc fragmentation của allocator. Xem `external`, `arrayBuffers`.

## Tham khảo

- [Node.js: Memory diagnostics](https://nodejs.org/en/learn/diagnostics/memory)
- [Node.js: Profiling](https://nodejs.org/en/learn/getting-started/profiling)
- [Node.js: V8 module](https://nodejs.org/api/v8.html)
- [Chrome DevTools: Heap snapshots](https://developer.chrome.com/docs/devtools/memory-problems/heap-snapshots)

---

- Trước đó: [Error handling và graceful shutdown](15-error-handling-shutdown.md)
- Tiếp theo: [Bảo mật](17-security.md)
