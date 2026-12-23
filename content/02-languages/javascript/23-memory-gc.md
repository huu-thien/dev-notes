---
title: "Bộ nhớ và garbage collection"
status: done
---

# Bộ nhớ và garbage collection

> [!summary] Tóm tắt 30 giây
> - Bộ nhớ được cấp phát tự động và thu hồi khi giá trị **không còn reachable** từ root.
> - GC là **mark-and-sweep** có phân thế hệ, không phải đếm tham chiếu, nên vòng tham chiếu không gây leak.
> - **Leak** trong JavaScript = còn giữ reference tới thứ không cần nữa.
> - Tìm leak bằng cách so sánh **heap snapshot**.

## Mục lục

- [1. Vòng đời bộ nhớ](#1-vòng-đời-bộ-nhớ)
- [2. Reachability](#2-reachability)
- [3. GC của V8](#3-gc-của-v8)
- [4. Các kiểu memory leak](#4-các-kiểu-memory-leak)
- [5. Tham chiếu yếu](#5-tham-chiếu-yếu)
- [6. Đo và tìm leak](#6-đo-và-tìm-leak)
- [7. Giảm áp lực lên GC](#7-giảm-áp-lực-lên-gc)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vòng đời bộ nhớ

Cấp phát (literal, `new`, closure) → dùng → thu hồi. Bạn không giải phóng thủ công; bạn chỉ **bỏ reference**.

## 2. Reachability

**Root** gồm: biến global, biến trên call stack, closure đang được giữ, hàng đợi timer/listener. Object nào đi từ root tới được thì sống.

```mermaid
flowchart TD
    R["Root"] --> A["cache"] --> B["user"]
    R --> C["listener"] --> D["closure data"]
    E["object X"] --> F["object Y"]
    F --> E
```

`X` và `Y` trỏ lẫn nhau nhưng không tới được từ root → bị thu hồi.

```js
let a = { name: 'a' };
let b = { friend: a };
a.friend = b;
a = null;
b = null;              // cả cụm không còn reachable
```

`delete obj.key` hoặc gán `null` không "giải phóng ngay"; chỉ cắt một đường tham chiếu.

## 3. GC của V8

Dựa trên giả thuyết thế hệ: **đa số object chết trẻ**.

| Vùng | Thuật toán | Đặc điểm |
|---|---|---|
| Young generation | **Scavenge** (sao chép object sống) | Thường xuyên, nhanh, tỷ lệ với số object sống |
| Old generation | **Mark-Sweep-Compact** | Ít hơn, nặng hơn |

Object sống qua vài lần scavenge được **promote** sang old generation. Bộ thu (Orinoco) chạy song song, tăng dần và đồng thời để giảm thời gian dừng, nhưng vẫn có pause.

Heap của Node bị giới hạn; vượt quá sẽ crash `JavaScript heap out of memory`. Chỉnh bằng `node --max-old-space-size=4096` (MB). Tăng giới hạn chỉ **trì hoãn** leak.

## 4. Các kiểu memory leak

### Biến global vô tình

```js
function f() { result = new Array(1e6); }   // ❌ sloppy mode: thành globalThis.result
```

### Cache không giới hạn

```js
// ❌ tăng mãi
const cache = new Map();
const get = (k) => cache.get(k) ?? cache.set(k, load(k)).get(k);
```

✅ Giới hạn kích thước (LRU, xem [Map](12-collections.md#1-map)), TTL, hoặc `WeakMap` khi key là object.

### Listener, timer, subscription không gỡ

```js
function mount(el) {
  const data = loadBig();
  const timer = setInterval(() => refresh(data), 1000);
  const ac = new AbortController();
  el.addEventListener('click', () => show(data), { signal: ac.signal });
  return () => { clearInterval(timer); ac.abort(); };   // ✅ cleanup
}
```

Trong React: trả hàm cleanup từ `useEffect`.

### Detached DOM

Element đã xóa khỏi trang nhưng biến JavaScript còn giữ, kéo theo cả cây con.

```js
let saved = document.querySelector('#table');
saved.remove();      // vẫn còn trong bộ nhớ
saved = null;        // ✅
```

### Closure chia sẻ context

Các closure cùng một scope dùng chung một context. Biến lớn được **một** closure dùng sẽ sống chừng nào **bất kỳ** closure nào còn sống.

```js
function make() {
  const huge = new Array(1e6).fill(0);
  const useHuge = () => huge.length;
  useHuge();
  return () => 'nhỏ';          // vẫn có thể giữ huge
}
```

### Promise không bao giờ settle

Callback gắn vào promise treo giữ closure cho tới khi promise bị bỏ reference. Luôn có timeout.

## 5. Tham chiếu yếu

| API | Dùng để |
|---|---|
| `WeakMap`, `WeakSet` | Metadata gắn theo vòng đời object |
| `WeakRef` | Cache có thể bị thu hồi |
| `FinalizationRegistry` | Dọn tài nguyên phụ sau khi object bị thu |

```js
let target = { big: true };
const ref = new WeakRef(target);
console.log(ref.deref()?.big); // true
target = null;                 // từ đây GC ĐƯỢC PHÉP thu, không biết lúc nào
```

Không viết logic phụ thuộc thời điểm GC. Tài nguyên quan trọng (file, connection) phải đóng tường minh.

## 6. Đo và tìm leak

```js
const mb = (n) => Math.round(n / 1024 / 1024);
const { heapUsed, rss } = process.memoryUsage();
console.log(typeof mb(heapUsed), rss >= heapUsed); // number true
```

Quy trình:

1. Xác nhận heap **sau GC** tăng đều theo thời gian (không phải dao động răng cưa bình thường).
2. Chụp heap snapshot A, lặp thao tác nghi ngờ nhiều lần, chụp B.
3. So sánh (Comparison), xem loại object tăng.
4. Xem **Retainers** để biết ai đang giữ.

| Công cụ | Môi trường |
|---|---|
| DevTools → Memory | Browser |
| `node --inspect` + DevTools | Node |
| `v8.writeHeapSnapshot()` | Node, ghi snapshot trong code |
| `node --heapsnapshot-signal=SIGUSR2` | Node, chụp khi nhận tín hiệu (không hỗ trợ Windows) |
| `node --trace-gc` | Xem hoạt động GC |

Heap snapshot chứa dữ liệu thật trong bộ nhớ (token, thông tin người dùng), không chia sẻ tùy tiện.

## 7. Giảm áp lực lên GC

Chỉ tối ưu sau khi profile:

- Xử lý file lớn bằng **stream**, không đọc hết vào RAM.
- Tránh tạo mảng trung gian trong hot loop; iterator helpers hoặc một vòng `for`.
- Không `[...acc, x]` trong `reduce`.
- Dữ liệu số lớn dùng TypedArray.

## 8. Câu hỏi phỏng vấn

> [!question]- JavaScript thu hồi bộ nhớ thế nào?
> Đánh dấu mọi thứ reachable từ root, thu phần còn lại; V8 chia thế hệ trẻ/già.

> [!question]- Vòng tham chiếu có gây leak?
> Không với mark-and-sweep, trừ khi cả vòng vẫn reachable.

> [!question]- Nguyên nhân leak phổ biến?
> Cache không giới hạn, listener/timer không gỡ, global, detached DOM, closure giữ dữ liệu lớn.

## Tham khảo

- [MDN: Memory management](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Memory_management)
- [V8 blog: Trash talk, the Orinoco garbage collector](https://v8.dev/blog/trash-talk)
- [Node.js: Memory diagnostics](https://nodejs.org/en/learn/diagnostics/memory)

---

- Trước đó: [Module](22-modules.md)
- Tiếp theo: [Tính năng ES2015 đến ES2026](24-es2015-es2026.md)
