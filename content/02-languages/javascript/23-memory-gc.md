---
title: "Bộ nhớ và garbage collection"
status: done
---

# Bộ nhớ và garbage collection

> [!summary] Tóm tắt
> - Bộ nhớ được cấp phát tự động và thu hồi khi object **không còn reachable** từ root. Bạn không giải phóng thủ công; bạn chỉ bỏ reference.
> - GC của V8 là **mark-and-sweep** có phân thế hệ, không phải đếm tham chiếu, nên vòng tham chiếu không gây leak. Thế hệ trẻ dọn bằng scavenge; thế hệ già dùng mark-sweep-compact.
> - **Leak** trong JavaScript là còn giữ reference tới thứ không cần nữa. Closure có thể giữ nhiều hơn những gì nó dùng, vì chúng chia sẻ cùng một context.
> - Tìm leak bằng cách so sánh **heap snapshot** và theo dõi heap **sau GC** theo thời gian.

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

Mỗi giá trị được cấp phát khi tạo: literal `{}` và `[]`, lời gọi `new`, closure, chuỗi nối, và cả các object nội bộ của engine. Chương trình dùng giá trị đó, rồi không còn truy cập nó nữa. Với C, lập trình viên gọi `free`. Với JavaScript, engine tự tìm những giá trị không còn truy cập được và thu hồi vùng nhớ của chúng. Việc của bạn là đảm bảo không còn đường nào trỏ tới giá trị đã hết dùng.

Đây là lý do `delete obj.key` hay gán `obj = null` không "giải phóng" trực tiếp. Hai thao tác đó chỉ cắt một đường tham chiếu. Vùng nhớ chỉ được thu khi GC chạy và xác định không còn gì trỏ tới nó.

## 2. Reachability

GC không đếm số reference. Nó bắt đầu từ tập **root** rồi đi theo các reference để đánh dấu mọi thứ đến được. Root gồm: biến global, biến trên call stack của các frame đang chạy, các closure đang được giữ bởi engine, và các nơi giữ callback như queue timer và listener đã đăng ký.

```mermaid
flowchart TD
    R["Root"] --> A["cache"] --> B["user"]
    R --> C["listener"] --> D["closure data"]
    E["object X"] --> F["object Y"]
    F --> E
```

`X` và `Y` trỏ lẫn nhau, nhưng không có đường nào từ root tới chúng, nên cả cụm bị thu hồi. Đây là chỗ mark-and-sweep khác với đếm tham chiếu. Với đếm tham chiếu, `X` và `Y` mỗi cái có count bằng 1 và không bao giờ về 0, nên leak. Mark-and-sweep không quan tâm đến số lượng reference mà chỉ quan tâm đến việc có đến được từ root hay không.

```js
let a = { name: 'a' };
let b = { friend: a };
a.friend = b;
a = null;
b = null;              // cả cụm không còn reachable
```

Sau dòng cuối, không còn biến nào giữ `a` hoặc `b`, nên không có đường từ root tới cả hai. Chúng đủ điều kiện để thu hồi, dù vẫn trỏ lẫn nhau.

## 3. GC của V8

V8 dựa trên **giả thuyết thế hệ**: phần lớn object chết rất trẻ, ví dụ biến tạm trong một vòng lặp hay object trung gian trong một request. Nếu GC quét toàn bộ heap mỗi lần sẽ tốn kém, vì phần lớn thời gian đi quét object sắp bị bỏ. Vì vậy heap được chia thành hai vùng với hai thuật toán:

| Vùng | Thuật toán | Đặc điểm |
|---|---|---|
| Young generation | **Scavenge**: sao chép object còn sống sang nửa trống, nửa cũ được xóa toàn bộ | Chạy thường xuyên, nhanh, chi phí tỷ lệ với số object **sống**, không phải tổng số |
| Old generation | **Mark-Sweep-Compact**: đánh dấu, quét, rồi dồn các vùng trống | Chạy ít hơn, nặng hơn |

Young generation được chia hai nửa bằng nhau. Object mới được cấp phát ở một nửa. Khi nửa đó đầy, scavenge chỉ sao chép object còn reachable sang nửa kia, rồi xóa nguyên nửa cũ. Vì không quét object chết, chi phí scavenge gần như chỉ phụ thuộc vào lượng dữ liệu còn sống. Object sống sót qua một số lần scavenge thì được **promote** sang old generation. Ngưỡng promote và chi tiết cấu hình thay đổi theo phiên bản V8; phần này chưa kiểm chứng số cụ thể trong bài.

Log thật khi chạy một vòng lặp tạo object tạm (Node 26.15.1, `node --trace-gc`) cho thấy các dòng `Scavenge` lặp lại với heap từ khoảng 5 MB xuống khoảng 4 MB: mỗi lần chỉ thu phần object chết, phần còn lại được giữ. Mark-Compact xuất hiện khi old generation phình lên.

Phần lớn công việc đánh dấu của old generation chạy đồng thời với code JavaScript (concurrent marking), phần khác chạy song song trên nhiều thread phụ, và phần dồn bộ nhớ có thể tăng dần (incremental). Đó là ý của tên Orinoco, bộ thu của V8. Nhờ vậy thời gian dừng luồng chính giảm, nhưng vẫn có những pha dừng ngắn, và cộng dồn lại vẫn đáng kể khi heap lớn.

Heap của Node bị giới hạn. Vượt quá sẽ crash với `JavaScript heap out of memory`. Giới hạn phụ thuộc phiên bản và bộ nhớ máy; trên máy đang dùng, Node 26.15.1 báo `heap_size_limit` khoảng 4192 MB (xem `v8.getHeapStatistics()`). Có thể chỉnh bằng `node --max-old-space-size=4096` (đơn vị MB). Nhưng tăng giới hạn chỉ **trì hoãn** leak: heap vẫn tăng, chỉ crash muộn hơn.

## 4. Các kiểu memory leak

Leak trong JavaScript không phải là bộ nhớ mất hẳn. Nó là bộ nhớ còn reachable mãi vì một reference bị quên. Mỗi kiểu dưới đây đều là một đường từ root tới thứ không còn cần.

### Biến global vô tình

```js
function f() { result = new Array(1e6); }   // ❌ sloppy mode: thành globalThis.result
```

Trong sloppy mode, gán tới biến chưa khai báo tạo ra thuộc tính trên global object. Global object là root, nên mảng một triệu phần tử không bao giờ được thu. Strict mode (`'use strict'`, module luôn strict) ném `ReferenceError` ngay, nên lỗi lộ ra sớm.

### Cache không giới hạn

```js
// ❌ tăng mãi
const cache = new Map();
const get = (k) => cache.get(k) ?? cache.set(k, load(k)).get(k);
```

`Map` giữ key và value mạnh (strong), nên mọi entry là root gián tiếp. Với key ngẫu nhiên, khi thử 2.000 lần mỗi lượt trong 300 ms, Node đã tạo 158.000 entry (đo cục bộ, Buffer 1 KB mỗi entry). Cache không cần giới hạn sẽ tăng đều theo số key khác nhau.

Cách sửa: giới hạn kích thước theo LRU (xem [Map](12-collections.md#1-map)), đặt TTL, hoặc dùng `WeakMap` khi key là object: khi object key không còn reachable từ nơi khác, entry tự biến mất khỏi `WeakMap`.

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

Timer đang chạy nằm trong queue timer, là root. Callback của nó giữ closure, closure giữ `data`. Nếu component bị gỡ mà timer không dừng, `data` sống mãi. Listener trên `el` tương tự: `el` còn sống thì callback còn sống. `AbortController` với `signal` gỡ listener cùng lúc khi `abort()`, nên một lệnh dọn dẹp xử lý cả hai.

Trong React: trả hàm cleanup từ `useEffect`, React gọi nó khi component unmount và trước khi effect chạy lại.

### Detached DOM

```js
let saved = document.querySelector('#table');
saved.remove();      // vẫn còn trong bộ nhớ
saved = null;        // ✅
```

`remove()` gỡ element khỏi cây hiển thị, nhưng biến `saved` vẫn giữ element, và element giữ cả cây con của nó. Một lỗi phổ biến là lưu DOM vào biến ở một nơi lâu sống (ví dụ một Map cache các phần tử đã render) rồi quên gỡ khi phần tử bị xóa.

### Closure chia sẻ context

Đây là kiểu leak khó nhất vì code trông vô hại. Khi một hàm tạo nhiều closure trong cùng scope, các closure đó dùng chung một object context chứa các biến mà ít nhất một closure dùng. Biến lớn được **một** closure dùng sẽ sống chừng nào **bất kỳ** closure nào trong scope đó còn sống, kể cả closure không hề dùng biến đó.

```js
function make() {
  const huge = new Array(2e6).fill(0);
  const useHuge = () => huge.length;
  useHuge();
  return { keep: () => 'nhỏ' };      // keep không dùng huge, nhưng cùng context
}
```

Thử cục bộ với Node 26.15.1 và `--expose-gc`: giữ một `WeakRef` tới `huge` cùng một closure `keep`, sau `gc()` `huge` vẫn sống. Khi cùng `huge` được tạo trong hàm không có closure nào, sau `gc()` nó được thu. Đó là bằng chứng cho cơ chế context dùng chung: `keep` không tham chiếu `huge`, nhưng vẫn giữ nó sống vì chung context.

Cách sửa: tách phần cần giữ ra hàm không chung scope với phần lớn, hoặc gán `null` cho biến lớn sau khi xong việc, nếu cấu trúc cho phép.

### Promise không bao giờ settle

Callback gắn vào Promise treo giữ closure của nó cho tới khi Promise bị bỏ reference. Nếu Promise không bao giờ settle (ví dụ chờ một sự kiện không xảy ra), phần closure đó không bao giờ được giải phóng. Vì vậy các thao tác chờ quan trọng luôn cần timeout (xem [async/await](21-async-await-concurrency.md#6-timeout-và-retry)).

## 5. Tham chiếu yếu

Reference yếu không tính vào reachability. Object chỉ được giữ bởi `WeakRef` có thể bị thu bất cứ lúc nào, và engine không hứa khi nào.

| API | Dùng để |
|---|---|
| `WeakMap`, `WeakSet` | Metadata gắn theo vòng đời object: entry tự mất khi key không còn dùng |
| `WeakRef` | Cache có thể bị thu hồi; `deref()` trả object hoặc `undefined` |
| `FinalizationRegistry` | Dọn tài nguyên phụ (ví dụ handle) sau khi object bị thu; callback không đảm bảo được gọi |

```js
let target = { big: true };
const ref = new WeakRef(target);
console.log(ref.deref()?.big); // true
target = null;                 // từ đây GC ĐƯỢC PHÉP thu, không biết lúc nào
```

Lưu ý: `deref()` trong cùng một job đồng bộ luôn trả object, vì spec giữ object sống đến hết job hiện tại. Thời điểm thu thật sự là không xác định. Đừng viết logic phụ thuộc vào việc GC đã chạy hay chưa. Tài nguyên quan trọng như file hay connection phải đóng tường minh bằng `close()`, không dựa vào `FinalizationRegistry`.

## 6. Đo và tìm leak

Bước đầu là đo đúng thứ cần đo. `process.memoryUsage()` cho `heapUsed` (đang dùng), `rss` (tổng bộ nhớ tiến trình chiếm), và các trường khác. Một con số đơn lẻ không chứng minh gì, vì heap luôn dao động. Điều cần quan sát là **heap sau GC** tăng đều theo thời gian khi lặp lại cùng một thao tác.

```js
const mb = (n) => Math.round(n / 1024 / 1024);
const { heapUsed, rss } = process.memoryUsage();
console.log(typeof mb(heapUsed), rss >= heapUsed); // number true
```

Quy trình tìm leak có bốn bước:

1. Xác nhận heap **sau GC** tăng đều theo thời gian, không phải dao động răng cưa bình thường. Trong DevTools, nút thu gom rác (trash icon) buộc GC trước khi đo.
2. Chụp heap snapshot A, lặp thao tác nghi ngờ nhiều lần (ví dụ mở rồi đóng một component 20 lần), chụp snapshot B.
3. So sánh A và B bằng chế độ Comparison, xem loại object nào tăng số lượng.
4. Xem **Retainers** của một object đáng ngờ: chuỗi reference từ root đến nó. Chuỗi này chỉ ra chính xác đường giữ, ví dụ một listener hoặc một mảng toàn cục.

| Công cụ | Môi trường |
|---|---|
| DevTools → Memory | Browser |
| `node --inspect` + DevTools | Node |
| `v8.writeHeapSnapshot()` | Node, ghi snapshot trong code |
| `node --heapsnapshot-signal=SIGUSR2` | Node, chụp khi nhận tín hiệu (không hỗ trợ trên Windows) |
| `node --trace-gc` | Xem hoạt động GC, đã kiểm chứng log Scavenge trên Node 26.15.1 |

Heap snapshot chứa dữ liệu thật trong bộ nhớ, gồm token, mật khẩu tạm, thông tin người dùng. Không đính kèm snapshot vào ticket hay chia sẻ công khai.

## 7. Giảm áp lực lên GC

Chỉ tối ưu sau khi profile. Tối ưu sớm thường làm code khó đọc mà không giảm thời gian thật. Khi đã đo và thấy GC chiếm phần lớn thời gian, các hướng sau có tác dụng vì giảm số object cần cấp phát hoặc số object sống lâu:

- Xử lý file lớn bằng **stream** (`for await` trên stream hoặc `pipeline`), không đọc hết vào RAM. Khi đó chỉ một chunk sống tại mỗi thời điểm, thay vì toàn bộ file.
- Tránh tạo mảng trung gian trong vòng nóng (hot loop). Một `for` đơn giản không tạo mảng; `map().filter()` tạo mảng mới mỗi bước.
- Không dùng `[...acc, x]` trong `reduce`. Mỗi lần lặp tạo mảng mới và sao chép toàn bộ phần đã có, nên chi phí tăng theo bình phương số phần tử. Dùng `acc.push(x)` hoặc `for`.
- Dữ liệu số lớn dùng TypedArray (`Float64Array`, `Uint8Array`): dữ liệu nằm trong vùng liên tục, không có object cho từng phần tử, nên GC không phải quét từng số.

## 8. Câu hỏi phỏng vấn

> [!question]- JavaScript thu hồi bộ nhớ thế nào?
> Engine đánh dấu mọi thứ reachable từ root (biến global, call stack, closure và callback đang được giữ), rồi thu phần không được đánh dấu. V8 chia heap thành young (scavenge, sao chép object sống, chạy thường xuyên) và old (mark-sweep-compact, chạy ít hơn).

> [!question]- Vòng tham chiếu có gây leak không?
> Không với mark-and-sweep, vì reachability không đếm số reference. Một cụm object trỏ lẫn nhau vẫn bị thu nếu không có đường nào từ root. Chỉ leak khi một phần của vòng vẫn reachable từ root, ví dụ được một listener toàn cục giữ.

> [!question]- Nguyên nhân leak phổ biến nhất khi làm frontend?
> Listener, timer hoặc subscription không gỡ khi component unmount; cache không giới hạn; detached DOM được giữ trong biến; và closure giữ dữ liệu lớn qua context chung. Cách kiểm tra là so sánh heap snapshot và xem Retainers.

> [!question]- Closure giữ bộ nhớ thế nào, và sửa ra sao?
> Các closure cùng scope chung một context. Một biến lớn được bất kỳ closure nào dùng sẽ sống chừng nào bất kỳ closure nào trong scope còn sống. Sửa bằng cách tách scope, hoặc đặt biến lớn ra ngoài khi không cần, để chỉ closure cần thiết nằm chung context.

## Tham khảo

- [MDN: Memory management](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Memory_management)
- [V8 blog: Trash talk, the Orinoco garbage collector](https://v8.dev/blog/trash-talk)
- [Node.js: Memory diagnostics](https://nodejs.org/en/learn/diagnostics/memory)

---

- Trước đó: [Module](22-modules.md)
- Tiếp theo: [Tính năng ES2015 đến ES2026](24-es2015-es2026.md)
