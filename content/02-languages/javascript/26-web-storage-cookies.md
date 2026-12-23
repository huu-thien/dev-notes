---
title: "Web Storage, cookie và session"
status: done
---

# Web Storage, cookie và session

> [!summary] Tóm tắt 30 giây
> - `localStorage` tồn tại tới khi bị xóa; `sessionStorage` sống theo **tab**; cookie có hạn và **tự gửi kèm request**.
> - Web Storage chỉ lưu **chuỗi**, đồng bộ, JavaScript nào trên trang cũng đọc được.
> - Token phiên nên để trong cookie `HttpOnly; Secure; SameSite`.
> - **Server session** lưu ở server, client chỉ giữ ID.

## Mục lục

- [1. So sánh](#1-so-sánh)
- [2. localStorage và sessionStorage](#2-localstorage-và-sessionstorage)
- [3. Cookie](#3-cookie)
- [4. Server session](#4-server-session)
- [5. IndexedDB và Cache API](#5-indexeddb-và-cache-api)
- [6. Bảo mật](#6-bảo-mật)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. So sánh

| | `localStorage` | `sessionStorage` | Cookie |
|---|---|---|---|
| Thời gian sống | Tới khi xóa (browser có thể dọn) | Đến khi đóng tab | Theo `Expires`/`Max-Age`; không đặt thì theo phiên browser |
| Phạm vi | Cùng **origin** | Cùng origin, **cùng tab** | Theo `Domain` và `Path` |
| Dung lượng | Khoảng 5 MiB mỗi origin | Khoảng 5 MiB mỗi origin | Khoảng 4 KB mỗi cookie |
| Gửi lên server | Không | Không | **Tự động** theo request phù hợp |
| JavaScript đọc được | Có | Có | Trừ cookie `HttpOnly` |

**Origin** = scheme + host + port. `http://a.com` và `https://a.com` là hai origin.

## 2. localStorage và sessionStorage

```js
localStorage.setItem('name', 'john');
localStorage.getItem('name');      // 'john'; không có thì null
localStorage.removeItem('name');
localStorage.clear();              // xóa mọi key của origin

sessionStorage.setItem('name', 'john');
sessionStorage.getItem('name');
sessionStorage.removeItem('name');
sessionStorage.clear();
```

Chỉ lưu chuỗi:

```js
const store = new Map();   // mô phỏng Web Storage để chạy được ngoài browser
const storage = {
  setItem: (k, v) => store.set(k, String(v)),
  getItem: (k) => store.get(k) ?? null,
};
storage.setItem('user', { id: 1 });
console.log(storage.getItem('user')); // [object Object]
storage.setItem('user', JSON.stringify({ id: 1 }));
console.log(JSON.parse(storage.getItem('user')).id); // 1
```

Bọc để an toàn với dữ liệu hỏng và quota:

```js
function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;           // QuotaExceededError hoặc bị chặn
  }
}
```

Đồng bộ giữa các tab (sự kiện chỉ bắn ở **tab khác**):

```js
window.addEventListener('storage', (e) => {
  if (e.key === 'theme') applyTheme(e.newValue);
});
```

API đồng bộ: dữ liệu lớn sẽ chặn main thread. SSR không có `localStorage`.

## 3. Cookie

Server tạo qua header (mỗi cookie một dòng `Set-Cookie`):

```http
Set-Cookie: sid=abc123; Path=/; Max-Age=3600; HttpOnly; Secure; SameSite=Lax
```

Sau đó browser tự gửi:

```http
Cookie: sid=abc123
```

JavaScript cũng tạo được, nhưng **không thể** đặt `HttpOnly`:

```js
document.cookie = 'yummy_cookie=choco; Path=/; SameSite=Lax';
document.cookie = 'tasty_cookie=strawberry';   // thêm, không ghi đè cái trước
console.log(document.cookie);                  // 'yummy_cookie=choco; tasty_cookie=strawberry'
document.cookie = 'tasty_cookie=; Max-Age=0';  // xóa
```

| Thuộc tính | Tác dụng |
|---|---|
| `Expires` / `Max-Age` | Hết hạn thì browser xóa |
| `Domain` | Không đặt: chỉ host đó. Đặt `example.com`: gồm mọi subdomain |
| `Path` | Giới hạn đường dẫn (không phải biện pháp bảo mật) |
| `Secure` | Chỉ gửi qua HTTPS |
| `HttpOnly` | JavaScript không đọc được |
| `SameSite=Strict` | Không gửi trong mọi request cross-site |
| `SameSite=Lax` | Gửi khi điều hướng top-level bằng GET |
| `SameSite=None` | Gửi cross-site, bắt buộc `Secure` |

Chia sẻ giữa subdomain: `sub1.domain.com` đặt cookie với `Domain=domain.com` thì `sub2.domain.com` nhận được. Không đặt cookie cho domain khác được, cũng không cho public suffix như `.com`.

Cookie gửi theo mọi request nên để càng ít càng tốt. Cross-origin `fetch` chỉ gửi cookie khi `credentials: 'include'` và server cho phép bằng CORS.

## 4. Server session

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    participant D as Session store
    B->>S: POST /login
    S->>D: lưu session { userId }
    S-->>B: Set-Cookie: sid=..., HttpOnly
    B->>S: GET /me (Cookie: sid)
    S->>D: tra sid
    S-->>B: dữ liệu người dùng
```

- Dữ liệu nằm ở server (memory, Redis, database); server quyết định khi nào hết phiên và **thu hồi được ngay**.
- Dung lượng không bị browser giới hạn nhưng vẫn tốn tài nguyên server.
- Nhiều instance cần store chung.

So với JWT stateless: JWT khỏi tra store nhưng khó thu hồi trước hạn.

## 5. IndexedDB và Cache API

| | Dùng cho |
|---|---|
| IndexedDB | Dữ liệu lớn, có cấu trúc, bất đồng bộ, có index và transaction |
| Cache API | Lưu cặp request/response, thường cùng Service Worker |

## 6. Bảo mật

| Mối đe dọa | Ảnh hưởng | Phòng |
|---|---|---|
| **XSS** | Đọc được Web Storage và cookie không `HttpOnly` | Escape output, CSP, `HttpOnly` |
| **CSRF** | Cookie tự gửi từ trang lạ | `SameSite`, CSRF token, kiểm tra `Origin` |
| Nghe lén | Lộ cookie qua HTTP | `Secure`, HSTS |

`HttpOnly` không ngăn được XSS gửi request **thay** người dùng; nó chỉ ngăn lấy token đi. Không lưu mật khẩu, dữ liệu nhạy cảm trong storage.

## 7. Câu hỏi phỏng vấn

> [!question]- Khác nhau lớn nhất giữa ba loại lưu trữ?
> Thời gian sống, phạm vi, dung lượng và việc cookie tự gửi lên server.

> [!question]- Lưu access token ở đâu?
> Ưu tiên cookie `HttpOnly; Secure; SameSite` (kèm chống CSRF), hoặc giữ trong memory với refresh token trong cookie. `localStorage` dễ bị lấy khi có XSS.

> [!question]- `sessionStorage` có dùng chung giữa các tab?
> Không. Tab mới có vùng riêng (tab được nhân bản hoặc mở từ link cùng origin có thể nhận **bản sao** ban đầu).

## Tham khảo

- [MDN: Web Storage API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API)
- [MDN: Using HTTP cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies)
- [OWASP: Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

---

- Trước đó: [DOM và sự kiện](25-dom-events.md)
- Tiếp theo: [Câu hỏi phỏng vấn JavaScript](27-interview-questions.md)
