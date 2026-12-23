---
title: "Câu hỏi phỏng vấn state management"
status: done
---

# Câu hỏi phỏng vấn state management

> [!summary] Tóm tắt 30 giây
> - Trả lời theo trục: **loại state → công cụ → đánh đổi**.
> - Phải giải thích được cơ chế: subscription, so sánh reference, cache key, invalidation.
> - Câu hỏi về riêng mỗi thư viện nằm cuối từng bài; câu hỏi React ở [phỏng vấn React](../react/21-interview-questions.md) và [phỏng vấn React, Redux, HTTP client](../../02-languages/javascript/28-interview-react.md).

## Mục lục

- [1. Thiết kế](#1-thiết-kế)
- [2. Context](#2-context)
- [3. Redux](#3-redux)
- [4. Zustand và Jotai](#4-zustand-và-jotai)
- [5. Server state](#5-server-state)
- [6. Tình huống](#6-tình-huống)

## 1. Thiết kế

> [!question]- Bạn quyết định state nằm ở đâu thế nào?
> Suy ra được thì không lưu. Dữ liệu server để thư viện cache. Cần chia sẻ qua link thì để URL. Còn lại đặt ở cha chung gần nhất; nhiều nhánh xa và đổi thường xuyên mới dùng store. Xem [Chọn cách quản lý state](01-choosing-state.md).

> [!question]- Derived state là gì?
> Giá trị tính được từ state hoặc props. Lưu riêng tạo hai nguồn sự thật và cần effect đồng bộ, render thừa.

> [!question]- Immutability quan trọng vì sao?
> React và các store phát hiện thay đổi bằng so reference. Sửa tại chỗ thì UI không cập nhật, `memo` và DevTools sai.

## 2. Context

> [!question]- Context dùng để làm gì?
> Đưa giá trị xuống cây sâu mà không truyền qua từng tầng: theme, ngôn ngữ, người dùng đăng nhập.

> [!question]- Context có vấn đề hiệu năng gì?
> Không có selector: value đổi thì mọi consumer render, `memo` không chặn. Khắc phục: value ổn định, tách context, hoặc đưa store vào context rồi subscribe bằng selector.

> [!question]- Context, Redux, Zustand khác nhau chính ở đâu?
> | | Context | Redux Toolkit | Zustand |
> |---|---|---|---|
> | Bản chất | Kênh truyền giá trị | Store theo Flux | Store dạng module |
> | Boilerplate | Ít | Vừa | Rất ít |
> | Async | Tự làm | thunk, listener, RTK Query | Hàm async |
> | DevTools | Không riêng | Mạnh | Qua middleware |
> | Render | Mọi consumer | Theo selector | Theo selector |

## 3. Redux

> [!question]- Mô tả luồng từ click tới UI.
> Component `dispatch(action)` → middleware → root reducer → store giữ state mới → báo subscriber → `useSelector` so kết quả → render lại.

> [!question]- Ba thành phần cốt lõi?
> Store, action, reducer. View chỉ đọc qua selector và ghi qua dispatch.

> [!question]- `useSelector` làm component render khi nào?
> Khi kết quả selector khác lần trước theo `===` (hoặc hàm so sánh bạn truyền), hoặc khi component render vì lý do khác.

> [!question]- Cần normalize state khi nào?
> Khi cùng entity xuất hiện nhiều nơi hoặc cần tra theo id. Dùng `createEntityAdapter`.

> [!question]- Redux Toolkit khác Redux thuần?
> | Redux thuần | Redux Toolkit |
> |---|---|
> | Viết action type, creator, reducer riêng | `createSlice` sinh tự động |
> | `createStore` + tự ghép middleware | `configureStore` bật sẵn |
> | Tự copy bất biến | Immer |
> | Tự quản loading/error | RTK Query, `createAsyncThunk` |

> [!question]- Thunk, saga, listener, RTK Query khác nhau?
> Thunk: hàm async được dispatch. Saga: generator và effect mô tả. Listener: phản ứng với action hoặc state. RTK Query: cache dữ liệu API.

## 4. Zustand và Jotai

> [!question]- Vì sao selector của Zustand trả object mới bị lặp vô hạn?
> v5 dựa trên `useSyncExternalStore`, yêu cầu snapshot ổn định. Object mới mỗi lần bị coi là state đổi liên tục. Dùng `useShallow`.

> [!question]- Tearing là gì?
> Trong concurrent rendering, store đổi giữa chừng làm các component thấy giá trị khác nhau. `useSyncExternalStore` buộc render đồng bộ lại để nhất quán.

> [!question]- Vì sao store toàn cục nguy hiểm khi SSR?
> Module sống qua nhiều request nên state có thể lộ giữa người dùng. Tạo store theo request rồi truyền qua Context.

> [!question]- Atomic state khác store đơn?
> State chia thành atom, phụ thuộc khai báo bằng `get`, render theo atom thay vì theo selector.

## 5. Server state

> [!question]- Vì sao không nên tự fetch trong `useEffect`?
> Phải tự lo race condition, hủy, cache, dedupe, retry, loading; request chỉ bắt đầu sau khi render nên dễ waterfall.

> [!question]- Invalidation so với cập nhật cache thủ công?
> Invalidation đơn giản và đúng, tốn thêm request. Ghi cache nhanh hơn nhưng phải giữ đúng cấu trúc của mọi query liên quan.

> [!question]- Optimistic update cần những bước gì?
> Hủy refetch đang chạy, lưu snapshot, ghi tạm, rollback khi lỗi, đồng bộ lại với server.

## 6. Tình huống

> [!question]- Gõ nhanh ô tìm kiếm thì kết quả cũ đè kết quả mới, xử lý sao?
> Debounce để bớt request, `AbortController` để hủy request trước, hoặc chỉ nhận kết quả của request mới nhất (`requestId`). TanStack Query và RTK Query tách cache theo tham số nên không đè nhau.

> [!question]- Tìm "A" rồi, lần sau gõ lại không muốn gọi API?
> Cache theo từ khóa: `staleTime` của TanStack Query, `keepUnusedDataFor` của RTK Query, hoặc một `Map` nếu tự viết.

> [!question]- App chậm vì mọi thứ render lại khi giỏ hàng đổi. Bạn làm gì?
> Đo bằng React DevTools Profiler; tách context hoặc chuyển sang store có selector; kiểm tra selector trả reference mới; đặt state thấp xuống.

> [!question]- Logout cần dọn gì?
> Store client, cache server (`queryClient.clear()` hoặc `api.util.resetApiState()`), dữ liệu đã persist.

## Tham khảo

- [React: Managing State](https://react.dev/learn/managing-state)
- [Redux FAQ](https://redux.js.org/faq)
- [TanStack Query docs](https://tanstack.com/query/latest/docs/framework/react/overview)
- [Zustand docs](https://zustand.docs.pmnd.rs/)

---

- Trước đó: [TanStack Query](09-tanstack-query.md)
