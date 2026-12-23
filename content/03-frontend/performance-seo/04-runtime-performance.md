---
title: "Runtime performance: long task, worker, virtualization, memory"
status: done
---

# Runtime performance: long task, worker, virtualization, memory

> [!summary] Tóm tắt 30 giây
> - Task trên main thread **> 50ms** là **long task**: trong lúc đó trang không phản hồi.
> - Ba lựa chọn: **làm ít đi**, **chia nhỏ và nhường**, **chuyển sang worker**.
> - `debounce` đợi ngừng, `throttle` giới hạn tần suất, `requestAnimationFrame` theo nhịp vẽ.
> - Danh sách hàng nghìn dòng: virtualization hoặc `content-visibility`.

## Mục lục

- [1. Long task](#1-long-task)
- [2. Nhường main thread](#2-nhường-main-thread)
- [3. Debounce, throttle và observer](#3-debounce-throttle-và-observer)
- [4. Web Worker](#4-web-worker)
- [5. Danh sách lớn](#5-danh-sách-lớn)
- [6. Memory leak](#6-memory-leak)

## 1. Long task

```mermaid
flowchart LR
    A["0 ms: long task bắt đầu (250 ms)"] --> B["40 ms: người dùng click, event phải xếp hàng"]
    B --> C["250 ms: long task xong, handler chạy (30 ms)"]
    C --> D["280 ms: vẽ frame"]
    D --> E["296 ms: người dùng thấy phản hồi"]
```

Người dùng click ở 40ms nhưng phải đợi tới gần 300ms mới thấy phản hồi.

## 2. Nhường main thread

```js
const yieldToMain = () =>
  globalThis.scheduler?.yield?.() ?? new Promise((r) => setTimeout(r, 0));

async function processAll(items, handle) {
  let deadline = performance.now() + 40;
  for (const item of items) {
    handle(item);
    if (performance.now() >= deadline) {
      await yieldToMain();
      deadline = performance.now() + 40;
    }
  }
}
```

| Cách | Đặc điểm |
|---|---|
| `scheduler.yield()` | Phần tiếp theo được ưu tiên, chạy trước task mới xếp hàng. Chưa có ở Safari, cần fallback |
| `setTimeout(r, 0)` | Mọi nơi, xếp cuối hàng, lồng sâu bị kẹp 4ms |
| `requestIdleCallback` | Việc không gấp, chạy khi rảnh. Safari chưa bật mặc định, cần fallback |
| `await Promise.resolve()` | ❌ Microtask, **không** nhường cho render hay input |

Vì sao microtask không nhường: xem [Event loop](../../02-languages/javascript/20-event-loop.md).

`isInputPending()` từng được dùng để quyết định lúc nào nhường, nay không còn được khuyến nghị.

## 3. Debounce, throttle và observer

```js
function debounce(fn, ms) {
  let id;
  return (...args) => {
    clearTimeout(id);
    id = setTimeout(() => fn(...args), ms);
  };
}

function throttle(fn, ms) {
  let last = 0;
  let id;
  return (...args) => {
    const wait = ms - (Date.now() - last);
    clearTimeout(id);
    if (wait <= 0) {
      last = Date.now();
      fn(...args);
    } else {
      id = setTimeout(() => { last = Date.now(); fn(...args); }, wait); // trailing
    }
  };
}
```

| | Debounce | Throttle |
|---|---|---|
| Chạy khi | Ngừng gọi đủ lâu | Tối đa một lần mỗi khoảng |
| Ví dụ | Ô search, autosave, validate | Scroll tracking, resize, kéo thả |

```js
// Huỷ request cũ, tránh kết quả về sai thứ tự
let controller;
input.addEventListener('input', debounce(async (e) => {
  controller?.abort();
  controller = new AbortController();
  try {
    const q = encodeURIComponent(e.target.value);
    const res = await fetch(`/api/search?q=${q}`, { signal: controller.signal });
    render(await res.json());
  } catch (err) {
    if (err.name !== 'AbortError') throw err;
  }
}, 300));
```

Nhiều trường hợp không cần scroll/resize listener:

| Cần biết | Dùng |
|---|---|
| Phần tử có trong viewport | `IntersectionObserver` |
| Kích thước phần tử đổi | `ResizeObserver` |
| DOM đổi | `MutationObserver` |
| Hiệu ứng theo cuộn | [Scroll-driven animation](../html-css/10-transitions-animations-view-transitions.md) |

Listener `touchstart`/`wheel` có thể chặn cuộn: thêm `{ passive: true }`.

## 4. Web Worker

Worker chạy JavaScript trên thread khác, không truy cập DOM, giao tiếp bằng message.

```js
// main.js
const worker = new Worker(new URL('./stats.worker.js', import.meta.url), { type: 'module' });
worker.onmessage = (e) => { out.textContent = e.data; };
worker.postMessage({ numbers });

// stats.worker.js
self.onmessage = ({ data }) => {
  const sum = data.numbers.reduce((a, b) => a + b, 0);
  self.postMessage(sum / data.numbers.length);
};
```

- Dữ liệu được **structured clone**: object lớn tốn thời gian copy. `ArrayBuffer` có thể **transfer**: `postMessage(buf, [buf])`.
- Hợp: parse/nén file lớn, xử lý ảnh, tìm kiếm client, mã hoá.
- Không hợp: việc nhỏ (overhead lớn hơn lợi), thao tác DOM.

| | Web Worker | Service Worker |
|---|---|---|
| Mục đích | Tính toán | Proxy network, offline, push |
| Vòng đời | Theo trang | Độc lập, browser bật/tắt |

`OffscreenCanvas` cho vẽ canvas trong worker.

## 5. Danh sách lớn

10.000 dòng nghĩa là hàng chục nghìn node: style, layout, bộ nhớ đều tăng.

| Giải pháp | Ưu | Nhược |
|---|---|---|
| Phân trang / "tải thêm" | Đơn giản, tốt cho SEO | Phải bấm |
| `content-visibility: auto` | Chỉ CSS, giữ Ctrl+F | Node vẫn tồn tại trong DOM |
| Virtualization (TanStack Virtual, react-window) | DOM rất nhỏ | Ctrl+F và screen reader chỉ thấy phần render |

```css
.row { content-visibility: auto; contain-intrinsic-size: auto 48px; }
```

Ý tưởng virtualization:

```js
const ROW = 32;
const total = 100_000;
const viewport = document.querySelector('#viewport'); // height: 400px; overflow: auto
const spacer = viewport.appendChild(document.createElement('div'));
spacer.style.cssText = `height:${total * ROW}px;position:relative`;

function render() {
  const first = Math.floor(viewport.scrollTop / ROW);
  const count = Math.ceil(viewport.clientHeight / ROW) + 1;
  const nodes = [];
  for (let i = first; i < Math.min(first + count, total); i++) {
    const row = document.createElement('div');
    row.style.cssText = `position:absolute;top:${i * ROW}px;height:${ROW}px`;
    row.textContent = `Dòng ${i + 1}`;
    nodes.push(row);
  }
  spacer.replaceChildren(...nodes);
}
viewport.addEventListener('scroll', () => requestAnimationFrame(render), { passive: true });
render();
```

## 6. Memory leak

Leak là bộ nhớ không còn cần nhưng **vẫn còn tham chiếu** nên GC không dọn.

| Nguồn | Cách dọn |
|---|---|
| Event listener trên `window`/`document` | `AbortController` |
| `setInterval`, rAF | `clearInterval`, `cancelAnimationFrame` |
| Observer, WebSocket, subscription | `disconnect()`, `close()`, `unsubscribe()` |
| Cache trong `Map` tăng mãi | LRU có giới hạn, `WeakMap` |
| Node đã gỡ khỏi DOM còn biến giữ | Bỏ tham chiếu |

```js
const ac = new AbortController();
window.addEventListener('resize', onResize, { signal: ac.signal });
document.addEventListener('keydown', onKey, { signal: ac.signal });
ac.abort(); // gỡ cả hai
```

Tìm leak: DevTools → Memory, chụp heap snapshot, lặp thao tác mở/đóng vài lần, chụp lại, so sánh. Lọc "Detached" để thấy DOM bị giữ.

## Lỗi thường gặp

- ❌ Tạo debounce mới mỗi lần render (không debounce gì cả).
- ❌ Chia việc bằng `Promise.then`.
- ❌ Gửi object vài chục MB sang worker liên tục.
- ❌ Virtualize danh sách 50 dòng.

## Câu hỏi phỏng vấn

> [!question]- Debounce khác throttle?
> Debounce chạy sau khi yên lặng một khoảng. Throttle chạy đều tối đa một lần mỗi khoảng.

> [!question]- Xử lý 100.000 bản ghi ở client mà không đơ UI?
> Đẩy tính toán sang worker hoặc chia chunk và yield, chỉ render phần nhìn thấy, cân nhắc làm ở server.

## Tham khảo

- [web.dev: Optimize long tasks](https://web.dev/articles/optimize-long-tasks)
- [MDN: Web Workers API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API)
- [Chrome DevTools: Memory problems](https://developer.chrome.com/docs/devtools/memory-problems)

---

[← Loading performance](03-loading-performance.md) · [Đo đạc →](05-measuring-performance.md)
