---
title: "Effects"
status: done
---

# Effects

> [!summary] Tóm tắt 30 giây
> - Effect dùng để **đồng bộ component với hệ thống bên ngoài React**: network, timer, subscription, DOM API, widget.
> - `useEffect(setup, deps)`: `setup` chạy sau commit; hàm nó trả về (**cleanup**) chạy trước lần setup kế tiếp và khi unmount.
> - Dependency là **mọi giá trị reactive** mà effect đọc, không phải thứ bạn "chọn" để kích hoạt.
> - Không cần effect để tính dữ liệu từ state/props hay để xử lý sự kiện người dùng.

## Mục lục

- [1. Side effect đặt ở đâu](#1-side-effect-đặt-ở-đâu)
- [2. Cú pháp và ba dạng dependency](#2-cú-pháp-và-ba-dạng-dependency)
- [3. Thứ tự chạy](#3-thứ-tự-chạy)
- [4. Cleanup theo từng loại](#4-cleanup-theo-từng-loại)
- [5. Dependency](#5-dependency)
- [6. useEffectEvent](#6-useeffectevent)
- [7. Fetch dữ liệu và race condition](#7-fetch-dữ-liệu-và-race-condition)
- [8. Cache kết quả tìm kiếm](#8-cache-kết-quả-tìm-kiếm)
- [9. useLayoutEffect và useInsertionEffect](#9-uselayouteffect-và-useinsertioneffect)
- [10. Bạn có thể không cần effect](#10-bạn-có-thể-không-cần-effect)
- [11. Lỗi thường gặp](#11-lỗi-thường-gặp)

## 1. Side effect đặt ở đâu

Render phải thuần. Việc làm thay đổi thế giới bên ngoài (side effect) đặt ở:

| Nguyên nhân | Đặt ở |
|---|---|
| Người dùng làm gì đó (bấm mua, gửi form) | **Event handler** |
| Component **đang hiển thị** (kết nối chat, subscribe) | **Effect** |

## 2. Cú pháp và ba dạng dependency

```jsx
useEffect(() => {
  const connection = createConnection(serverUrl, roomId);   // setup
  connection.connect();
  return () => connection.disconnect();                     // cleanup
}, [serverUrl, roomId]);                                    // dependencies
```

| Viết | Setup chạy | Tương đương thô bên class |
|---|---|---|
| `useEffect(fn)` | Sau **mọi** lần commit | `componentDidMount` + `componentDidUpdate` |
| `useEffect(fn, [])` | Sau khi mount | `componentDidMount` (+ cleanup = `componentWillUnmount`) |
| `useEffect(fn, [a, b])` | Sau mount và khi `a`/`b` đổi (`Object.is`) | `didUpdate` có so sánh |

Bảng so với class chỉ để làm quen. Cách nghĩ đúng: **mỗi effect là một quá trình bắt đầu/dừng đồng bộ**, có thể lặp nhiều lần.

`setup` không được là hàm `async` (vì sẽ trả Promise thay cho cleanup):

```jsx
useEffect(() => {
  async function load() { /* ... */ }
  load();
}, []);
```

## 3. Thứ tự chạy

```mermaid
sequenceDiagram
    participant R as React
    participant D as DOM
    participant B as Browser
    R->>R: render (gọi component)
    R->>D: commit thay đổi
    R->>R: useLayoutEffect cleanup cũ rồi setup mới (đồng bộ)
    D->>B: paint
    R->>R: useEffect cleanup cũ rồi setup mới
```

- Khi deps đổi: cleanup chạy với **giá trị cũ**, rồi setup chạy với giá trị mới.
- Effect của con chạy trước effect của cha.
- Với tương tác rời rạc như click, React có thể chạy `useEffect` **trước** paint. Đừng dựa vào "luôn sau paint".
- `useEffect` không chạy khi render trên server.

**StrictMode** (dev) chạy setup → cleanup → setup khi mount để lộ cleanup thiếu. Từ 19.3 áp dụng cả khi hydrate. Effect "chạy hai lần" nghĩa là hãy sửa cleanup, đừng dùng ref để chặn.

## 4. Cleanup theo từng loại

| Effect | Cleanup |
|---|---|
| `addEventListener` | `removeEventListener` (cùng reference hàm) |
| `setInterval` / `setTimeout` | `clearInterval` / `clearTimeout` |
| Subscribe (observer pattern) | Unsubscribe |
| WebSocket, kết nối | `close()` |
| `fetch` | `AbortController.abort()` |
| Observer (`IntersectionObserver`) | `disconnect()` |
| Đổi `document.title`, ghi log | Thường không cần |

```jsx
function WindowWidth() {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return <p>{width}px</p>;
}
```

Component unmount mà listener còn thì listener giữ closure sống: **rò rỉ bộ nhớ** và handler chạy trùng nhiều lần.

```jsx
function Countdown({ from }) {
  const [left, setLeft] = useState(from);
  useEffect(() => {
    const id = setInterval(() => setLeft((n) => Math.max(n - 1, 0)), 1000);
    return () => clearInterval(id);
  }, []);              // updater nên không cần đọc `left`
  return <p>Còn {left}s</p>;
}
```

Chat giả lập: đổi phòng phải ngắt phòng cũ trước.

```jsx
function ChatRoom({ roomId }) {
  const [messages, setMessages] = useState([]);
  useEffect(() => {
    const room = chat.join(roomId);
    room.on('message', (m) => setMessages((ms) => [...ms, m]));
    return () => room.leave();
  }, [roomId]);
  return <ul>{messages.map((m) => <li key={m.id}>{m.text}</li>)}</ul>;
}
// Cha dùng <ChatRoom key={roomId} roomId={roomId} /> để tin nhắn cũ không lẫn sang phòng mới
```

## 5. Dependency

Giá trị reactive là props, state, context và mọi biến khai báo trong thân component. Đọc thì phải liệt kê.

```jsx
// ❌ stale closure: interval luôn thấy count = 0
useEffect(() => {
  const id = setInterval(() => setCount(count + 1), 1000);
  return () => clearInterval(id);
}, []);
// ✅
useEffect(() => {
  const id = setInterval(() => setCount((c) => c + 1), 1000);
  return () => clearInterval(id);
}, []);
```

Muốn bớt dependency thì **sửa code**, đừng tắt linter:

| Vấn đề | Cách giải |
|---|---|
| Object/hàm tạo trong render làm effect chạy liên tục | Đưa vào trong effect, hoặc ra ngoài component |
| Chỉ cần một trường | Đọc `options.id` ra biến rồi phụ thuộc vào biến |
| Cần giá trị cũ để tính mới | Updater function |
| Cần đọc giá trị mới nhất mà không muốn chạy lại | `useEffectEvent` |

```jsx
// ❌ options mới mỗi render
const options = { roomId };
useEffect(() => connect(options), [options]);
// ✅
useEffect(() => connect({ roomId }), [roomId]);
```

## 6. useEffectEvent

Stable từ **19.2**. Tách phần "sự kiện" khỏi phần đồng bộ của effect: hàm này luôn thấy giá trị mới nhất và không phải dependency.

```jsx
import { useEffect, useEffectEvent } from 'react';

function ChatRoom({ roomId, theme }) {
  const onConnected = useEffectEvent(() => {
    showNotification('Đã kết nối', theme);   // theme mới nhất
  });

  useEffect(() => {
    const connection = createConnection(roomId);
    connection.on('connected', () => onConnected());
    connection.connect();
    return () => connection.disconnect();
  }, [roomId]);                              // đổi theme không kết nối lại
}
```

Luật:

- Chỉ gọi **từ effect** (hoặc Effect Event khác) trong cùng component.
- Không gọi khi render, không gọi từ event handler, không truyền xuống con hay hook khác.
- Không đưa vào dependency (identity cố ý không ổn định).
- Không dùng để giấu dependency thật.

Cần `eslint-plugin-react-hooks` bản mới để linter hiểu đúng.

## 7. Fetch dữ liệu và race condition

Gõ nhanh: request cho "re" có thể về **sau** request cho "react" và đè kết quả đúng.

```jsx
function Results({ query }) {
  const [state, setState] = useState({ query: null, items: [], error: null });

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((items) => setState({ query, items, error: null }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ query, items: [], error });
      });
    return () => controller.abort();          // query mới → huỷ request cũ
  }, [query]);

  if (!query) return null;
  if (state.query !== query) return <p>Đang tìm…</p>;
  if (state.error) return <p role="alert">{state.error.message}</p>;
  return <ul>{state.items.map((i) => <li key={i.id}>{i.title}</li>)}</ul>;
}
```

| Cách xử lý | Cơ chế | Ghi chú |
|---|---|---|
| Cờ `let ignore = false` | Cleanup đặt `true`, bỏ kết quả cũ | Request vẫn chạy |
| `AbortController` | Huỷ request | Tiết kiệm băng thông, phải bỏ qua `AbortError` |
| Số thứ tự/timestamp request | Chỉ nhận kết quả mới nhất | Dùng khi gọi từ handler |
| Debounce | Gọi ít lại | Giảm nhưng **không loại bỏ** race |

```js
// Gọi từ handler: đánh số request
let latest = 0;
async function search(q) {
  const seq = ++latest;
  const data = await api.search(q);
  if (seq === latest) render(data);
}
```

Fetch trong effect còn thiếu: cache, dedupe, preload, chạy được trên server, và dễ tạo **waterfall** (con chỉ fetch sau khi cha có dữ liệu). Ưu tiên loader của framework/router, [TanStack Query](../state-management/09-tanstack-query.md), [RTK Query](../state-management/06-rtk-query.md) hoặc SWR.

## 8. Cache kết quả tìm kiếm

Đã tìm "a" rồi thì gõ lại không gọi API nữa. Tự làm:

```js
const cache = new Map();

function searchCached(query) {
  if (!cache.has(query)) {
    const promise = fetch(`/api/search?q=${encodeURIComponent(query)}`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .catch((e) => {
        cache.delete(query);      // đừng cache lỗi
        throw e;
      });
    cache.set(query, promise);    // cache promise để dedupe request đang bay
  }
  return cache.get(query);
}
```

Cache tự viết chưa có hết hạn, giới hạn kích thước, làm mới. Thư viện lo sẵn:

```jsx
// TanStack Query
const { data } = useQuery({
  queryKey: ['search', query],
  queryFn: ({ signal }) => searchApi(query, { signal }),
  enabled: query.length > 0,
  staleTime: 60_000,
});

// SWR
const { data, error } = useSWR(query ? `/api/search?q=${query}` : null, fetcher);
```

## 9. useLayoutEffect và useInsertionEffect

`useLayoutEffect` chạy **đồng bộ sau khi DOM đổi, trước khi browser vẽ**. `setState` trong đó được render xong trước khi người dùng thấy gì.

```jsx
function Tooltip({ anchorRect, children }) {
  const ref = useRef(null);
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    setHeight(ref.current.getBoundingClientRect().height);   // đo trước khi vẽ
  }, []);

  return (
    <div ref={ref} style={{ position: 'fixed', top: anchorRect.top - height, left: anchorRect.left }}>
      {children}
    </div>
  );
}
```

Dùng `useEffect` ở đây thì người dùng thấy tooltip nháy ở chỗ sai.

| | `useEffect` | `useLayoutEffect` | `useInsertionEffect` |
|---|---|---|---|
| Thời điểm | Thường sau paint | Trước paint, sau DOM | Trước khi layout effect chạy |
| Chặn vẽ | Không | **Có** | Có |
| Dùng cho | Hầu hết | Đo layout, tránh nhấp nháy | Thư viện CSS-in-JS chèn `<style>` |
| `setState` bên trong | Được | Được | Không được |

Mặc định `useEffect`; chỉ đổi khi thấy flicker hoặc cần đo DOM. Với SSR, layout effect không chạy trên server.

## 10. Bạn có thể không cần effect

| Muốn | ❌ | ✅ |
|---|---|---|
| Tính `fullName` | state + effect | Tính trong render |
| Tính đắt | state + effect | `useMemo` / React Compiler |
| Reset state khi đổi user | effect `setX('')` | `key={userId}` |
| Gửi đơn hàng khi bấm | đặt cờ, effect gửi | Gửi trong handler |
| Báo cha khi state đổi | effect gọi `onChange` | Gọi cả hai trong handler |
| Subscribe store | effect + state | `useSyncExternalStore` |
| Khởi tạo một lần cho app | effect `[]` | Code ở cấp module |

```jsx
// ❌ thêm một lần render thừa, có một khoảnh khắc sai
const [fullName, setFullName] = useState('');
useEffect(() => setFullName(`${first} ${last}`), [first, last]);
// ✅
const fullName = `${first} ${last}`;
```

## 11. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Thiếu cleanup | Trả hàm dọn dẹp đối xứng với setup |
| `useEffect(async () => ...)` | Khai báo hàm async bên trong |
| `setState` không điều kiện trong effect không có deps | Vòng lặp vô hạn |
| `// eslint-disable-line react-hooks/exhaustive-deps` | Sửa nguyên nhân |
| Dùng effect để "lắng nghe" state rồi đổi state khác | Đổi cả hai trong handler |

## Câu hỏi phỏng vấn

> [!question]- Cleanup chạy khi nào?
> Trước mỗi lần effect chạy lại (với giá trị cũ) và khi unmount. Ở dev StrictMode thêm một vòng khi mount.

> [!question]- `useEffect` khác `useLayoutEffect`?
> Layout effect chạy đồng bộ trước paint, chặn vẽ, dùng để đo và sửa DOM không nhấp nháy. `useEffect` không chặn (thường sau paint).

> [!question]- Xử lý kết quả tìm kiếm về sai thứ tự thế nào?
> Huỷ hoặc bỏ qua request cũ (`AbortController`, cờ, số thứ tự), kèm debounce để giảm số request; hoặc dùng thư viện server state.

## Tham khảo

- [useEffect](https://react.dev/reference/react/useEffect)
- [Synchronizing with Effects](https://react.dev/learn/synchronizing-with-effects)
- [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect)
- [useEffectEvent](https://react.dev/reference/react/useEffectEvent)
- [useLayoutEffect](https://react.dev/reference/react/useLayoutEffect)

---

- Bài trước: [Hooks](07-hooks.md)
- Bài sau: [Ref và DOM](09-refs-and-dom.md)
