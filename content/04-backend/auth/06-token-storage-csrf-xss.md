---
title: "Lưu token ở đâu, CSRF, XSS và CORS"
status: done
---

# Lưu token ở đâu, CSRF, XSS và CORS

> [!summary] Tóm tắt 30 giây
> - Trình duyệt không có chỗ lưu token nào an toàn trước **XSS**. Cái khác nhau là kẻ tấn công **mang token đi** được hay không.
> - Tốt nhất cho web: **BFF**, token nằm ở server, trình duyệt chỉ có cookie `HttpOnly`.
> - Dùng cookie thì phải chống **CSRF**: kiểm `Sec-Fetch-Site`/`Origin`, hoặc CSRF token, cộng `SameSite`.
> - **CORS không phải** cơ chế chống CSRF hay xác thực.

## Mục lục

- [1. Các chỗ lưu trong trình duyệt](#1-các-chỗ-lưu-trong-trình-duyệt)
- [2. Client không phải trình duyệt](#2-client-không-phải-trình-duyệt)
- [3. BFF (Backend for Frontend)](#3-bff-backend-for-frontend)
- [4. CSRF](#4-csrf)
- [5. XSS](#5-xss)
- [6. CORS](#6-cors)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Các chỗ lưu trong trình duyệt

| Chỗ lưu | XSS đọc được token | Tự gửi (nguy cơ CSRF) | Còn sau reload | Nhận xét |
|---|---|---|---|---|
| `localStorage` | Có | Không | Có | Tiện nhưng lộ lâu dài |
| `sessionStorage` | Có | Không | Trong tab | Không khá hơn về XSS |
| `IndexedDB` | Có (khoá `CryptoKey` non-extractable thì không xuất được) | Không | Có | Dùng cho khoá DPoP |
| Biến trong bộ nhớ | Khó hơn | Không | Không | Cần refresh qua cookie khi reload |
| Cookie `HttpOnly` | **Không** | **Có** | Có | Cần chống CSRF |

> [!warning]
> "`HttpOnly` an toàn" chỉ đúng với việc **đọc trộm**. Script độc chạy trên trang của bạn vẫn gọi API thay user. XSS phải được chặn từ gốc.

## 2. Client không phải trình duyệt

| Client | Nơi lưu |
|---|---|
| iOS | Keychain |
| Android | Dữ liệu mã hoá bằng khoá trong Android Keystore |
| Desktop, CLI | Credential store của hệ điều hành |
| Server | Secret manager, không nằm trong code |

## 3. BFF (Backend for Frontend)

[RFC 10017, OAuth 2.0 for Browser-Based Applications](https://www.rfc-editor.org/rfc/rfc10017) (BCP, tháng 8/2026) xếp ba kiến trúc theo độ an toàn giảm dần:

| Kiến trúc | Token ở đâu | Ghi chú |
|---|---|---|
| **BFF** | Chỉ ở server | Khuyến nghị mạnh cho ứng dụng doanh nghiệp và dữ liệu nhạy cảm |
| Token-mediating backend | Server lấy token, browser nhận access token | Khi không proxy được mọi API |
| Browser là OAuth client | Toàn bộ ở browser | Phơi nhiễm nhất, bắt buộc PKCE |

```mermaid
sequenceDiagram
    participant B as Browser
    participant F as BFF
    participant A as Authorization server
    participant API as API
    B->>F: GET /login
    F->>A: authorization code + PKCE (confidential client)
    A-->>F: access token, refresh token
    F-->>B: Set-Cookie session HttpOnly
    B->>F: GET /api/orders (cookie)
    F->>API: gắn Authorization Bearer
    API-->>F: dữ liệu
    F-->>B: dữ liệu
```

## 4. CSRF

**Cross-Site Request Forgery**: trang độc khiến trình duyệt của nạn nhân gửi request tới site của bạn, cookie tự đính kèm. Kẻ tấn công không cần đọc response, chỉ cần hành động được thực hiện. Token trong header `Authorization` do JavaScript tự gắn thì không bị CSRF.

### 4.1. Các lớp phòng thủ

| Cách | Cơ chế | Cần state |
|---|---|---|
| **Fetch Metadata** | Trình duyệt gửi `Sec-Fetch-Site`, trang web không giả được | Không |
| Kiểm `Origin` | So với origin cho phép, dùng làm fallback | Không |
| Synchronizer token | Token lưu trong session, client gửi lại | Có |
| Signed double-submit cookie | HMAC gắn với session ID, gửi cả cookie và header | Không |
| `SameSite=Lax/Strict` | Trình duyệt không gửi cookie cross-site | Chỉ là **lớp bổ sung** |
| Xác thực lại | Cho thao tác rất nhạy cảm | |

Quy tắc kèm theo: **không** đổi dữ liệu bằng `GET`; API JSON nên từ chối `Content-Type` dạng form hoặc `text/plain`; form đăng nhập cũng cần bảo vệ (login CSRF).

### 4.2. Middleware Fetch Metadata

```ts
// chạy: node csrf.ts
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

const TRUSTED = new Set(['https://admin.example.com']);
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

function allowed(req: IncomingMessage): boolean {
  if (SAFE.has(req.method!)) return true;
  const origin = req.headers.origin;
  if (origin && TRUSTED.has(origin)) return true;

  const site = req.headers['sec-fetch-site'];
  if (site) return site === 'same-origin' || site === 'none';
  if (!origin) return true; // không phải trình duyệt (curl, server): không có cookie để lợi dụng
  return URL.canParse(origin) && new URL(origin).host === req.headers.host;
}

const server = createServer((req, res) => {
  res.writeHead(allowed(req) ? 200 : 403).end();
});

server.listen(0, async () => {
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/transfer`;
  const post = async (headers: Record<string, string>) =>
    (await fetch(url, { method: 'POST', headers })).status;

  // fetch của Node cho đặt các header này, trình duyệt thì không cho script đặt
  console.log(await post({ 'sec-fetch-site': 'same-origin' })); // 200
  console.log(await post({ 'sec-fetch-site': 'cross-site' })); // 403
  console.log(await post({ 'sec-fetch-site': 'same-site' })); // 403
  console.log(await post({ 'sec-fetch-site': 'cross-site', origin: 'https://admin.example.com' })); // 200
  console.log(await post({ origin: 'https://evil.example' })); // 403
  console.log(await post({ origin: 'null' })); // 403
  server.close();
});
```

NestJS 12.1+ có sẵn đúng logic này (mặc định từ chối cả `same-site`):

```ts
app.enableCsrfProtection({
  trustedOrigins: ['https://admin.example.com'],
  exclude: [{ path: 'webhooks/stripe', method: RequestMethod.POST }], // webhook xác thực bằng chữ ký
});
```

Gọi ngay sau `NestFactory.create()`. Origin được CORS cho phép **không** tự động được tin. WebSocket upgrade không được kiểm tra, phải tự kiểm `Origin`.

## 5. XSS

**Cross-Site Scripting**: dữ liệu không tin cậy được trình duyệt chạy như code. Ba dạng: stored (lưu trong DB), reflected (phản chiếu từ request), DOM-based (JavaScript phía client tự chèn).

| Nguồn gốc | Phòng |
|---|---|
| Ghép chuỗi HTML | Template tự escape (React, Angular), không `innerHTML` |
| `dangerouslySetInnerHTML`, `bypassSecurityTrust*` | Sanitize bằng thư viện (DOMPurify) |
| `href` do user nhập (`javascript:`) | Chỉ cho `http:`/`https:` |
| Script bên thứ ba | Giảm số lượng, Subresource Integrity |
| Lớp phòng thủ cuối | **Content-Security-Policy** dùng nonce, Trusted Types |

```http
Content-Security-Policy: default-src 'self'; script-src 'nonce-R4nd0m' 'strict-dynamic'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
```

Nonce phải ngẫu nhiên **cho mỗi response**. API Nest gắn security header bằng `helmet` (9.0.0): `app.use(helmet())`.

## 6. CORS

**Same-origin policy** chặn JavaScript của origin A đọc response từ origin B. **CORS** là cách B **nới lỏng** quy tắc đó.

```ts
app.enableCors({
  origin: ['https://app.example.com'], // allowlist, không phản chiếu Origin tuỳ ý
  credentials: true, // khi cần cookie; không dùng được cùng '*'
});
```

- CORS do **trình duyệt** thực thi. curl hay server khác không bị ảnh hưởng, nên nó không bảo vệ API.
- "Simple request" (form POST) vẫn được gửi đi dù CORS không cho đọc response. Đó là lý do CORS không chống được CSRF.
- Request có header tự đặt (như `Authorization`) hoặc `Content-Type: application/json` sẽ có **preflight** `OPTIONS`.

## 7. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Lưu refresh token trong `localStorage` | Cookie `HttpOnly` hoặc BFF |
| `origin: true` cùng `credentials: true` | Allowlist |
| Nghĩ `SameSite=Lax` là đủ | Thêm Fetch Metadata hoặc token |
| `GET /delete-account` | `POST`/`DELETE` |
| Double-submit cookie không ký | Ký HMAC gắn với session |
| Truyền token qua query khi redirect | Authorization code hoặc cookie |

## 8. Câu hỏi phỏng vấn

> [!question]- Nên lưu token ở localStorage hay cookie?
> Với web của chính bạn: cookie `HttpOnly; Secure; SameSite` cộng chống CSRF, tốt nhất theo mô hình BFF. `localStorage` cho XSS lấy token đem đi dùng nơi khác.

> [!question]- XSS và CSRF khác nhau ra sao?
> XSS chạy code của kẻ tấn công **trong** origin của bạn, đọc và làm được mọi thứ user làm được. CSRF chỉ **gửi** request từ ngoài vào, lợi dụng cookie tự đính kèm, không đọc được response. XSS vô hiệu hoá mọi cách chống CSRF.

## Tham khảo

- [OWASP CSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- [OWASP XSS Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
- [NestJS: CSRF protection](https://docs.nestjs.com/security/csrf)
- [MDN: CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)

---

← [Access token và refresh token: rotation, reuse detection, tự động làm mới](05-access-and-refresh-tokens.md) · [OAuth 2.x và OpenID Connect](07-oauth2-and-openid-connect.md) →
