---
title: "Web Storage, cookie và session"
status: done
---

# Web Storage, cookie và session

> [!summary] Tóm tắt
> - `localStorage` tồn tại tới khi bị xóa; `sessionStorage` sống theo **tab**; cookie có hạn sử dụng và **tự gửi kèm mọi request phù hợp**, kể cả request do trang khác khởi tạo.
> - Web Storage chỉ lưu **chuỗi**, API đồng bộ, và mọi script cùng origin đọc được. Không lưu token hay dữ liệu nhạy cảm ở đây.
> - Token phiên nên nằm trong cookie `HttpOnly; Secure; SameSite`, kết hợp chống CSRF. `HttpOnly` chặn XSS đọc token, nhưng không chặn XSS gửi request thay người dùng.
> - **Server session** lưu trạng thái ở server, client chỉ giữ ID. Thu hồi được ngay; đổi lại cần store chung khi có nhiều instance.

## Mục lục

- [1. So sánh](#1-so-sánh)
- [2. localStorage và sessionStorage](#2-localstorage-và-sessionstorage)
- [3. Cookie](#3-cookie)
- [4. Server session](#4-server-session)
- [5. IndexedDB và Cache API](#5-indexeddb-và-cache-api)
- [6. Bảo mật](#6-bảo-mật)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. So sánh

Ba cơ chế cùng lưu dữ liệu phía client nhưng khác nhau ở ba điểm quyết định: dữ liệu sống bao lâu, ai nhìn thấy nó, và có đi lên server không. Cookie là cơ chế duy nhất tự động gửi lên server, và đó là lý do nó vừa tiện (đăng nhập tự động) vừa là bề mặt tấn công (CSRF).

| | `localStorage` | `sessionStorage` | Cookie |
|---|---|---|---|
| Thời gian sống | Tới khi xóa (script, người dùng, hoặc browser dọn khi thiếu chỗ) | Đến khi đóng tab | Theo `Expires`/`Max-Age`; không đặt thì là cookie phiên, mất khi đóng browser |
| Phạm vi | Cùng **origin** | Cùng origin, **cùng tab** | Theo `Domain` và `Path` |
| Dung lượng | Thường khoảng 5 MB mỗi origin (MDN); giới hạn thực tế khác nhau theo trình duyệt | Tương tự `localStorage` | Khoảng 4 KB mỗi cookie (tên, giá trị và thuộc tính cộng lại) |
| Gửi lên server | Không | Không | **Tự động** theo request phù hợp |
| JavaScript đọc được | Có | Có | Không với cookie `HttpOnly` |

**Origin** là bộ ba scheme + host + port. `http://a.com` và `https://a.com` là hai origin khác nhau, vì scheme khác. Web Storage tách theo origin; cookie tách theo `Domain` và `Path`, nên không hoàn toàn trùng với origin (chi tiết ở mục 3).

## 2. localStorage và sessionStorage

Hai API có cùng giao diện: `setItem`, `getItem`, `removeItem`, `clear`. Khác biệt là vòng đời.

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

Mỗi tab có một bản `sessionStorage` riêng. Tab mới mở từ một link cùng origin có thể nhận **bản sao** của vùng này tại thời điểm mở, nhưng sau đó hai bên không đồng bộ với nhau.

Web Storage chỉ lưu chuỗi. Gán object sẽ bị gọi `String()` và thành `[object Object]`, mất toàn bộ dữ liệu. Vì vậy phải serialize:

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

Mô phỏng `Map` ở đây chỉ để minh họa việc ép kiểu chuỗi; API thật là `localStorage` trong browser. Kết quả đã chạy trên Node 26.15.1: `[object Object]`, rồi `1`.

Bọc truy cập để không crash khi dữ liệu hỏng hoặc khi vượt quota:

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

`read` có `try` vì `JSON.parse` ném lỗi nếu ai đó (hoặc một phiên bản cũ của app) ghi chuỗi không phải JSON vào key này. `write` có `try` vì `setItem` ném `QuotaExceededError` khi vượt hạn mức, và có thể bị chặn hoàn toàn trong chế độ riêng tư hoặc khi người dùng tắt lưu trữ.

Đồng bộ giữa các tab: khi một tab ghi `localStorage`, các tab **khác** cùng origin nhận sự kiện `storage`. Tab đang ghi không nhận sự kiện của chính nó.

```js
window.addEventListener('storage', (e) => {
  if (e.key === 'theme') applyTheme(e.newValue);
});
```

API này đồng bộ: mỗi lần đọc hay ghi chặn main thread, nên dữ liệu lớn làm trang đơ. Với dữ liệu nhiều, dùng IndexedDB (mục 5). Trên server (SSR), object `window` không tồn tại, nên truy cập `localStorage` phải nằm trong code chỉ chạy ở client, ví dụ trong `useEffect` của React.

## 3. Cookie

Cookie thường do server tạo qua header `Set-Cookie`. Mỗi cookie một dòng header riêng, và trình duyệt lưu lại theo các thuộc tính:

```http
Set-Cookie: sid=abc123; Path=/; Max-Age=3600; HttpOnly; Secure; SameSite=Lax
```

Các request sau tới cùng phạm vi, browser tự thêm header:

```http
Cookie: sid=abc123
```

JavaScript cũng ghi được cookie qua `document.cookie`, nhưng **không thể** đặt `HttpOnly`. Đây là chủ ý của thiết kế: nếu script đặt được `HttpOnly` thì nó đã đọc được cookie đó.

```js
document.cookie = 'yummy_cookie=choco; Path=/; SameSite=Lax';
document.cookie = 'tasty_cookie=strawberry';   // thêm, không ghi đè cái trước
console.log(document.cookie);                  // 'yummy_cookie=choco; tasty_cookie=strawberry'
document.cookie = 'tasty_cookie=; Max-Age=0';  // xóa
```

Điểm dễ hiểu sai: `document.cookie` là một chuỗi gộp mọi cookie đọc được, không phải object. Ghi vào nó không thay thế toàn bộ, mà thêm hoặc cập nhật một cookie theo tên. Nếu không khớp tên và `Path`, bạn sẽ có hai cookie cùng tên.

| Thuộc tính | Tác dụng |
|---|---|
| `Expires` / `Max-Age` | Hết hạn thì browser xóa. `Max-Age` tính bằng giây từ lúc nhận; ưu tiên hơn `Expires` khi cả hai có |
| `Domain` | Không đặt: chỉ đúng host đã đặt cookie. Đặt `example.com`: gồm mọi subdomain |
| `Path` | Giới hạn cookie gửi đi và cookie nhìn thấy trong `document.cookie` theo đường dẫn; **không phải biện pháp bảo mật**, vì trang cùng origin ở path khác vẫn có thể đặt cookie cùng tên, hoặc đọc qua iframe cùng origin |
| `Secure` | Chỉ gửi qua HTTPS |
| `HttpOnly` | JavaScript không đọc được qua `document.cookie` |
| `SameSite=Strict` | Không gửi trong request cross-site, kể cả khi người dùng điều hướng từ link ngoài vào |
| `SameSite=Lax` | Gửi cho điều hướng top-level bằng GET (click link); không gửi cho POST cross-site hay subresource cross-site |
| `SameSite=None` | Gửi trong mọi request cross-site; **bắt buộc** `Secure` |

**Site** khác **origin**. Site là scheme cộng với registrable domain (phần `example.com` trong `a.example.com`). `https://a.example.com` và `https://b.example.com` là cùng site nhưng khác origin. SameSite xét theo site, nên hai subdomain của cùng domain vẫn được coi là same-site. Đây là lý do SameSite không thay thế hoàn toàn kiểm tra `Origin` ở server.

Chrome từ phiên bản 80 coi cookie không khai `SameSite` là `Lax` mặc định. Các trình duyệt khác có thể khác thời điểm hoặc cách xử lý; chưa kiểm chứng từng phiên bản trong bài này. Vì vậy luôn khai báo `SameSite` tường minh.

Tiền tố `__Host-` là một ràng buộc thêm: trình duyệt chỉ chấp nhận cookie có tên bắt đầu bằng `__Host-` khi nó có `Secure`, `Path=/`, và **không** có `Domain`. Cookie như vậy không thể bị subdomain hay HTTP ghi đè, nên là lựa chọn tốt cho cookie phiên.

Cookie gửi theo mọi request phù hợp, nên giữ càng ít và càng nhỏ càng tốt; cookie lớn làm mọi request tốn băng thông. Với `fetch` cross-origin, cookie chỉ được gửi khi gọi với `credentials: 'include'` và server trả CORS cho phép credential; thiếu một trong hai, request không mang cookie.

## 4. Server session

Server session tách trạng thái khỏi client. Client chỉ giữ một ID không đoán được, còn dữ liệu nằm ở server.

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

- Dữ liệu nằm ở server (memory, Redis, database). Server quyết định khi nào hết phiên, và **thu hồi được ngay** bằng cách xóa bản ghi trong store (ví dụ khi người dùng đăng xuất hoặc đổi mật khẩu).
- Dung lượng không bị browser giới hạn, nhưng mỗi request tốn một lần tra store.
- Khi có nhiều instance server, mọi instance phải thấy cùng store (Redis là lựa chọn phổ biến). Nếu mỗi instance giữ session trong memory riêng, request tới instance khác sẽ không thấy phiên.

So với JWT stateless: JWT chứa thông tin trong chính token và được xác thực bằng chữ ký, nên server không cần tra store. Đổi lại, JWT khó thu hồi trước khi hết hạn, vì không có chỗ để xóa; muốn thu hồi thì phải thêm denylist, tức là lại cần store. Chọn server session khi cần thu hồi tức thì; chọn JWT khi cần xác thực không trạng thái giữa nhiều dịch vụ và chấp nhận thời gian sống token ngắn.

## 5. IndexedDB và Cache API

Hai API này phục vụ mục đích khác với Web Storage.

| | Dùng cho |
|---|---|
| IndexedDB | Dữ liệu lớn, có cấu trúc, bất đồng bộ, có index và transaction; ví dụ bản sao dữ liệu để dùng offline |
| Cache API | Lưu cặp request/response để trả lời lại khi offline; thường dùng cùng Service Worker |

IndexedDB bất đồng bộ nên không chặn main thread như `localStorage`. Transaction đảm bảo một nhóm thao tác hoặc thành công toàn bộ, hoặc không thao tác nào được áp dụng, giống transaction của database.

## 6. Bảo mật

Ba mối đe dọa chính liên quan trực tiếp đến cơ chế ở trên:

| Mối đe dọa | Ảnh hưởng | Phòng |
|---|---|---|
| **XSS** | Script độc chạy trong origin đọc được Web Storage và cookie không `HttpOnly` | Escape output, CSP, `HttpOnly` cho cookie chứa token |
| **CSRF** | Cookie tự gửi từ trang của kẻ tấn công, thực hiện thao tác thay người dùng | `SameSite`, CSRF token, kiểm tra header `Origin` |
| Nghe lén | Cookie bị lộ qua HTTP không mã hóa | `Secure`, HSTS |

Điểm quan trọng: `HttpOnly` không ngăn XSS hoàn toàn. Script độc không còn lấy được token để mang đi, nhưng vẫn có thể gửi request từ chính phiên của người dùng khi họ đang mở trang. Vì vậy `HttpOnly` chỉ ngăn việc đánh cắp token, không ngăn thao tác thay người dùng; để ngăn cả hai cần chống XSS ở gốc.

Không lưu mật khẩu, khóa bí mật, hay dữ liệu cá nhân nhạy cảm trong Web Storage. Mọi script cùng origin đọc được, kể cả script từ thư viện bên thứ ba bị nhiễm.

## 7. Câu hỏi phỏng vấn

> [!question]- Khác nhau lớn nhất giữa ba cơ chế lưu trữ?
> Thời gian sống (cookie có thể có hạn, `sessionStorage` theo tab, `localStorage` cho tới khi xóa), phạm vi (origin hay domain + path), và cookie là thứ duy nhất tự động gửi lên server.

> [!question]- Lưu access token ở đâu?
> Ưu tiên cookie `HttpOnly; Secure; SameSite`, kèm cơ chế chống CSRF. Cách khác là giữ access token trong memory của app (mất khi reload) và đặt refresh token trong cookie `HttpOnly`. `localStorage` dễ bị đọc khi có XSS, nên tránh cho token có quyền thật.

> [!question]- `sessionStorage` có dùng chung giữa các tab không?
> Không. Mỗi tab có vùng riêng. Một tab mới mở từ link cùng origin có thể nhận bản sao của vùng đó tại thời điểm mở, nhưng sau đó hai tab không đồng bộ.

> [!question]- Vì sao `SameSite` không thay thế được kiểm tra `Origin`?
> `SameSite` xét theo site (scheme + registrable domain), không theo origin. Hai subdomain khác nhau là same-site, nên một subdomain bị chiếm quyền có thể thực hiện request hợp lệ về mặt SameSite. Server vẫn nên kiểm tra `Origin` hoặc dùng CSRF token cho thao tác thay đổi dữ liệu.

## Tham khảo

- [MDN: Web Storage API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API)
- [MDN: Using HTTP cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies)
- [OWASP: Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

---

- Trước đó: [DOM và sự kiện](25-dom-events.md)
- Tiếp theo: [Câu hỏi phỏng vấn JavaScript](27-interview-questions.md)
