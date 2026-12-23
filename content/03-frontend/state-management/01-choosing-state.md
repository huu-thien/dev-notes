---
title: "Chọn cách quản lý state"
status: done
---

# Chọn cách quản lý state

> [!summary] Tóm tắt 30 giây
> - Câu hỏi đầu tiên không phải "dùng thư viện nào" mà là **"state này thuộc loại nào"**.
> - Dữ liệu của server là **cache**, không phải state của bạn: dùng TanStack Query, RTK Query hoặc data loader của framework.
> - Phần client state còn lại thường nhỏ: `useState` → đưa lên cha → Context → store ngoài (Zustand, Jotai, Redux Toolkit).
> - Thứ có thể **tính ra** từ state khác thì đừng lưu.
> - Phiên bản áp dụng (12/2026): React 19.3, Redux Toolkit 2.16, Zustand 5.1, Jotai 3.1, TanStack Query 5.108.

## Mục lục

- [1. Năm loại state](#1-năm-loại-state)
- [2. Cây quyết định](#2-cây-quyết-định)
- [3. Đừng lưu thứ suy ra được](#3-đừng-lưu-thứ-suy-ra-được)
- [4. URL cũng là nơi chứa state](#4-url-cũng-là-nơi-chứa-state)
- [5. So sánh các công cụ](#5-so-sánh-các-công-cụ)
- [6. Ba mô hình của store ngoài](#6-ba-mô-hình-của-store-ngoài)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Năm loại state

| Loại | Ví dụ | Nguồn sự thật | Công cụ phù hợp |
|---|---|---|---|
| **UI state cục bộ** | Dropdown đang mở, tab đang chọn | Component | `useState`, `useReducer` |
| **Client state dùng chung** | Theme, giỏ hàng chưa gửi, wizard nhiều bước | Trình duyệt | Context, Zustand, Jotai, Redux Toolkit |
| **Server state** | Danh sách sản phẩm, hồ sơ người dùng | Database ở server | TanStack Query, RTK Query, SWR, loader của router |
| **URL state** | Trang số mấy, bộ lọc, từ khóa | Thanh địa chỉ | Router (`useSearchParams`) |
| **Form state** | Giá trị input, lỗi validate | Form | DOM + `FormData`, React Hook Form, Actions |

Server state khác client state ở chỗ:

- Bạn **không sở hữu** nó: người khác có thể sửa bất cứ lúc nào, bản trong trình duyệt có thể cũ.
- Lấy nó là **bất đồng bộ**: có loading, lỗi, retry, hủy request.
- Nhiều component cần cùng một dữ liệu: phải gộp request trùng (deduplication) và cache.

Trước đây người ta đổ tất cả vào Redux rồi tự viết `isLoading`, `error`, cache cho từng API. Đó là lý do phần lớn boilerplate.

## 2. Cây quyết định

```mermaid
flowchart TD
    A["Cần lưu một giá trị"] --> B{"Tính được từ props hoặc state khác?"}
    B -- "Có" --> C["Tính khi render, không lưu"]
    B -- "Không" --> D{"Dữ liệu gốc nằm ở server?"}
    D -- "Có" --> E["TanStack Query / RTK Query / loader"]
    D -- "Không" --> F{"Cần chia sẻ qua link, giữ khi reload?"}
    F -- "Có" --> G["URL"]
    F -- "Không" --> H{"Chỉ một nhánh cây cần?"}
    H -- "Có" --> I["useState ở cha chung gần nhất"]
    H -- "Không" --> J{"Đổi thường xuyên?"}
    J -- "Hiếm" --> K["Context"]
    J -- "Thường" --> L["Zustand / Jotai / Redux Toolkit"]
```

Nguyên tắc **colocation**: đặt state gần nơi dùng nhất có thể. State đặt càng cao thì càng nhiều component render lại và càng khó biết ai sửa nó.

## 3. Đừng lưu thứ suy ra được

```jsx
// ❌ hai nguồn sự thật, phải đồng bộ bằng effect, render thừa một lần
const [items, setItems] = useState([]);
const [total, setTotal] = useState(0);
useEffect(() => {
  setTotal(items.reduce((s, i) => s + i.price * i.qty, 0));
}, [items]);
```

```jsx
// ✅ tính khi render
const [items, setItems] = useState([]);
const total = items.reduce((s, i) => s + i.price * i.qty, 0);
```

Tương tự: lưu `selectedId` thay vì lưu cả object được chọn, để khi danh sách cập nhật thì object chọn không bị cũ.

```jsx
const [selectedId, setSelectedId] = useState(null);
const selected = items.find((i) => i.id === selectedId) ?? null;
```

Nếu phép tính đắt, xem `useMemo` và React Compiler ở [Performance và Compiler](../react/13-performance-and-compiler.md).

## 4. URL cũng là nơi chứa state

Bộ lọc, phân trang, tab chính nên nằm trên URL: người dùng reload, bấm Back, gửi link cho người khác đều giữ nguyên.

```jsx
import { useSearchParams } from 'react-router';

function ProductFilter() {
  const [params, setParams] = useSearchParams();
  const category = params.get('category') ?? 'all';

  return (
    <select
      value={category}
      onChange={(e) =>
        setParams((prev) => {
          prev.set('category', e.target.value);
          prev.delete('page');          // đổi bộ lọc thì về trang đầu
          return prev;
        })
      }
    >
      <option value="all">Tất cả</option>
      <option value="book">Sách</option>
    </select>
  );
}
```

Không đưa token, dữ liệu cá nhân lên URL: URL nằm trong lịch sử trình duyệt và log server.

## 5. So sánh các công cụ

| Tiêu chí | Context | Zustand | Jotai | Redux Toolkit | TanStack Query |
|---|---|---|---|---|---|
| Mục đích | Truyền giá trị xuống cây | Store client gọn | State theo atom | Store client có quy trình chặt | Server state |
| Có sẵn trong React | Có | Không | Không | Không | Không |
| Cần Provider | Có | Không (cần khi SSR theo request) | Không bắt buộc | Có | Có |
| Render lại | Mọi consumer khi value đổi | Theo selector | Theo atom | Theo selector | Theo query và field đã đọc |
| Ghi từ ngoài React | Không | `setState` | `store.set` | `store.dispatch` | `queryClient` |
| Middleware | Không | persist, devtools, immer… | Qua utils và extension | thunk, listener, tùy biến | Không (có plugin persist) |
| DevTools | React DevTools | Redux DevTools qua middleware | Jotai DevTools | Redux DevTools | Query DevTools |
| Lượng code | Ít | Rất ít | Rất ít | Vừa | Ít |

Context **không phải** thư viện quản lý state: nó chỉ là kênh truyền. State vẫn do `useState`/`useReducer` giữ. Chi tiết ở [Local state và Context](02-local-and-context.md).

Chọn theo đội và bài toán:

| Tình huống | Gợi ý |
|---|---|
| App CRUD, gần như toàn dữ liệu server | TanStack Query + `useState`/Context |
| Cần thêm ít global state | Zustand |
| Nhiều mảnh state nhỏ phụ thuộc nhau (editor, canvas, dashboard) | Jotai |
| Nghiệp vụ client phức tạp, nhiều người cùng sửa, cần lịch sử action để debug | Redux Toolkit (kèm RTK Query) |
| Next.js App Router | Lấy dữ liệu ở Server Component, store client chỉ cho phần tương tác |

## 6. Ba mô hình của store ngoài

```mermaid
flowchart LR
    subgraph Flux["Flux: Redux"]
        A["dispatch(action)"] --> R["reducer"] --> S1["một store"]
    end
    subgraph Module["Module store: Zustand"]
        F["gọi hàm trong store"] --> S2["set() cập nhật store"]
    end
    subgraph Atomic["Atomic: Jotai"]
        P["atom gốc"] --> D["atom dẫn xuất"]
    end
```

- **Flux (Redux)**: mọi thay đổi đi qua action có tên, dễ truy vết, nhiều bước hơn.
- **Module store (Zustand)**: state và hàm sửa nằm chung một hook.
- **Atomic (Jotai)**: state chia nhỏ từ dưới lên, React chỉ render nơi đọc atom bị đổi.

Cả ba đều nối với React qua cơ chế subscribe. Zustand dùng `useSyncExternalStore` (xem [Hooks](../react/07-hooks.md)) để tránh **tearing**: hai component trong cùng một lần render thấy hai giá trị khác nhau của store khi render bị ngắt quãng.

## 7. Lỗi thường gặp

| ❌ Lỗi | ✅ Sửa |
|---|---|
| Đưa mọi thứ vào global store "cho tiện" | Bắt đầu cục bộ, chỉ nâng lên khi có nơi thứ hai cần |
| Copy dữ liệu từ query vào Redux/Zustand | Đọc thẳng từ cache query, store chỉ giữ `selectedId`, bộ lọc |
| Copy props vào state rồi đồng bộ bằng effect | Tính khi render, hoặc reset bằng `key` |
| Nhiều boolean loại trừ nhau (`isLoading`, `isError`, `isDone`) | Một biến `status: 'idle' \| 'pending' \| 'success' \| 'error'` |
| Store toàn cục dạng module khi render trên server | Tạo store theo từng request (xem [Zustand](07-zustand.md)) |

## 8. Câu hỏi phỏng vấn

> [!question]- Khi nào cần một thư viện quản lý state?
> Khi client state được nhiều nhánh xa nhau cùng đọc và ghi, đổi thường xuyên (Context sẽ render thừa), cần truy cập ngoài React, hoặc cần quy trình và DevTools cho đội lớn. Nếu vấn đề chỉ là gọi API thì cần thư viện server state, không phải global store.

> [!question]- Context có thay được Redux không?
> Với dữ liệu ít đổi thì được. Context không có selector (mọi consumer render lại khi value đổi), không có middleware, không có lịch sử action. `useReducer` + Context giống Redux về hình thức reducer nhưng không giống về subscription và công cụ.

> [!question]- Vì sao nói server state khác client state?
> Server state là bản sao có thể cũ của dữ liệu người khác sở hữu, nên cần chính sách cache, làm mới, gộp request, retry, hủy. Client state chỉ cần đọc và ghi.

## Tham khảo

- [React: Managing State](https://react.dev/learn/managing-state)
- [React: Choosing the State Structure](https://react.dev/learn/choosing-the-state-structure)
- [Redux Style Guide](https://redux.js.org/style-guide/)
- [TanStack Query: Overview](https://tanstack.com/query/latest/docs/framework/react/overview)

---

- Tiếp theo: [Local state và Context](02-local-and-context.md)
