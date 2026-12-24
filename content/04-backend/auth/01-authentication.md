---
title: "Authentication: tổng quan xác thực và phân quyền"
status: done
---

# Authentication: tổng quan xác thực và phân quyền

> [!summary] Tóm tắt
> - **Authentication** (AuthN) trả lời "bạn là ai". **Authorization** (AuthZ) trả lời "bạn được làm gì". AuthN chạy trước.
> - HTTP là stateless, nên sau khi đăng nhập mỗi request phải mang theo **bằng chứng**: session cookie, access token, API key hoặc client certificate (mTLS).
> - Bằng chứng có hai kiểu: **tham chiếu** (server tra store, thu hồi ngay) và **tự chứa** (server chỉ verify chữ ký, khó thu hồi). Hầu hết trade-off đến từ đây.
> - `401 Unauthorized` nghĩa là chưa xác thực được. `403 Forbidden` nghĩa là biết bạn là ai nhưng không cho làm.
> - Web app của chính bạn: **session cookie** là mặc định tốt. Đăng nhập qua bên thứ ba: **OpenID Connect**. Đừng tự phát minh giao thức.

## Mục lục

- [1. Ba khái niệm cần tách bạch](#1-ba-khái-niệm-cần-tách-bạch)
- [2. Các yếu tố xác thực](#2-các-yếu-tố-xác-thực)
- [3. Vì sao phải gửi bằng chứng ở mỗi request](#3-vì-sao-phải-gửi-bằng-chứng-ở-mỗi-request)
- [4. HTTP authentication framework](#4-http-authentication-framework)
- [5. So sánh các cơ chế](#5-so-sánh-các-cơ-chế)
- [6. Chọn cơ chế nào](#6-chọn-cơ-chế-nào)
- [7. Luồng token cơ bản](#7-luồng-token-cơ-bản)
- [8. Trong NestJS 12](#8-trong-nestjs-12)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Lộ trình các bài](#10-lộ-trình-các-bài)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Ba khái niệm cần tách bạch

| Khái niệm | Câu hỏi | Ví dụ |
|---|---|---|
| **Identification** | Bạn tự xưng là ai | Nhập email |
| **Authentication** | Chứng minh điều đó | Mật khẩu, mã OTP, passkey |
| **Authorization** | Được phép làm gì | Chỉ chủ đơn hàng mới xem được đơn |

Thêm hai khái niệm hay đi cùng: **accounting/audit** (ghi lại ai đã làm gì) và **session** (khoảng thời gian server còn nhớ bạn đã đăng nhập).

Tách ba bước này ra vì chúng hỏng theo ba cách khác nhau. Ví dụ An (user id `7`) gọi `GET /orders/1001`, trong khi đơn `1001` thuộc user id `9`:

1. Server đọc session cookie, tìm thấy `userId = 7`. Authentication **thành công**.
2. Server truy vấn đơn `1001`, thấy `owner_id = 9`. Authorization **thất bại**.

Nếu code chỉ làm bước 1 rồi trả dữ liệu, đăng nhập vẫn "đúng" nhưng An đọc được đơn của người khác chỉ bằng cách đổi số trên URL. Đây là lỗi **IDOR** (Insecure Direct Object Reference), OWASP API Security gọi là **BOLA** (Broken Object Level Authorization). Cách viết an toàn là đưa điều kiện sở hữu vào ngay câu query:

```sql
SELECT id, total FROM orders WHERE id = $1 AND owner_id = $2;  -- 1001, 7: không có dòng nào
```

```mermaid
flowchart LR
    R["Request"] --> A{"Có bằng chứng hợp lệ?"}
    A -- "Không" --> E1["401 Unauthorized"]
    A -- "Có" --> Z{"Được phép làm hành động này trên tài nguyên này?"}
    Z -- "Không" --> E2["403 Forbidden hoặc 404"]
    Z -- "Có" --> H["Handler xử lý"]
```

> [!tip] 403 hay 404
> Nếu việc tài nguyên **tồn tại** cũng là thông tin nhạy cảm (hồ sơ của người khác, repo private), trả `404` để không lộ sự tồn tại.

Phân biệt `401` và `403` cũng quyết định hành vi của client: `401` nghĩa là "xác thực lại rồi thử tiếp" (refresh token, chuyển tới trang login), còn `403` nghĩa là thử lại với cùng danh tính là vô ích. Trả `401` cho lỗi phân quyền dễ khiến client refresh rồi retry lặp lại.

## 2. Các yếu tố xác thực

| Yếu tố | Là gì | Ví dụ |
|---|---|---|
| Knowledge | Thứ bạn **biết** | Mật khẩu, PIN |
| Possession | Thứ bạn **có** | Điện thoại chạy TOTP, security key, thiết bị giữ passkey |
| Inherence | Thứ **là chính bạn** | Vân tay, khuôn mặt |

**MFA** là dùng từ hai yếu tố **khác loại** trở lên. Mật khẩu cộng câu hỏi bí mật không phải MFA vì cả hai đều là thứ bạn biết, cùng bị lấy bằng một trang phishing. Sinh trắc học trên điện thoại thường chỉ **mở khoá** private key nằm trong máy: thứ server kiểm tra là chữ ký, vân tay không rời thiết bị. Chi tiết ở [MFA](09-mfa.md).

## 3. Vì sao phải gửi bằng chứng ở mỗi request

HTTP là **stateless**: request thứ hai không tự biết gì về request thứ nhất. Cùng một kết nối TCP cũng không đủ để suy ra danh tính, vì proxy và load balancer có thể gộp request của nhiều user vào một kết nối. Do đó đăng nhập luôn gồm hai nửa:

1. **Xác thực ban đầu** (mật khẩu, passkey, OIDC): tốn kém (password hashing cố ý chậm), làm một lần.
2. **Duy trì đăng nhập**: server phát ra một "dấu hiệu", client gửi lại ở mỗi request, server kiểm tra. Bước này phải rất rẻ vì chạy ở mọi request.

Với mọi cơ chế bạn luôn phải trả lời ba câu hỏi: dấu hiệu **là gì**, **lưu ở đâu**, **kiểm tra thế nào** (và thu hồi ra sao).

Câu trả lời cho "dấu hiệu là gì" chia làm hai họ:

| | Tham chiếu (session ID, opaque token) | Tự chứa (JWT) |
|---|---|---|
| Client giữ | Chuỗi ngẫu nhiên không mang nghĩa | Claims kèm chữ ký |
| Server kiểm tra bằng | Tra store theo chuỗi đó | Verify chữ ký, hạn, không cần tra |
| Admin khoá user lúc 10:00 | Request lúc 10:00:01 bị từ chối | Token phát lúc 09:55, hạn 15 phút, vẫn được nhận tới 10:10 |
| Khi store chết | Không request nào xác thực được | Vẫn verify được |

Không có cách nào miễn phí cả hai: muốn thu hồi ngay thì mỗi request phải hỏi một nguồn trạng thái, tức là quay về tra cứu.

## 4. HTTP authentication framework

[RFC 9110](https://www.rfc-editor.org/rfc/rfc9110#section-11) định nghĩa header `Authorization: <scheme> <credentials>` và `WWW-Authenticate` trong response `401`. Server dùng `WWW-Authenticate` để báo nó chấp nhận scheme nào:

```http
GET /reports HTTP/1.1
Host: internal.example.com

HTTP/1.1 401 Unauthorized
WWW-Authenticate: Basic realm="demo", charset="UTF-8"

GET /reports HTTP/1.1
Host: internal.example.com
Authorization: Basic ZGVtbzpkZW1vLXBhc3N3b3Jk
```

| Scheme | Credentials | Ghi chú |
|---|---|---|
| `Basic` | `base64(user:password)` | Base64 **không phải mã hoá**. Chỉ dùng qua HTTPS, hợp với công cụ nội bộ |
| `Bearer` | Một token ([RFC 6750](https://www.rfc-editor.org/rfc/rfc6750)) | Ai cầm token là dùng được |
| `DPoP` | Token gắn với khoá của client ([RFC 9449](https://www.rfc-editor.org/rfc/rfc9449)) | Lấy trộm token không đủ để dùng |
| `Digest` | Hash theo challenge | Hiếm gặp trong API hiện đại |

Token không bắt buộc đi trong `Authorization` (có hệ thống dùng header riêng hoặc body), nhưng dùng đúng header chuẩn giúp proxy, log filter và thư viện hiểu đúng. **Đừng đặt token trong query string**: URL bị ghi vào access log, browser history và header `Referer`.

```ts
// chạy: node basic-auth.ts
import { createServer } from 'node:http';
import { timingSafeEqual, createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';

const digest = (s: string) => createHash('sha256').update(s).digest();
const expected = digest('demo:demo-password'); // giá trị giả cho demo

const server = createServer((req, res) => {
  const [scheme, value] = (req.headers.authorization ?? '').split(' ');
  const given = digest(Buffer.from(value ?? '', 'base64').toString());

  // So sánh hằng thời gian, hai buffer luôn cùng 32 byte
  if (scheme !== 'Basic' || !timingSafeEqual(given, expected)) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="demo", charset="UTF-8"' });
    return res.end();
  }
  res.end('ok');
});

server.listen(0, async () => {
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const anonymous = await fetch(url);
  console.log(anonymous.status); // 401
  console.log(anonymous.headers.get('www-authenticate')); // Basic realm="demo", charset="UTF-8"

  const authorization = `Basic ${Buffer.from('demo:demo-password').toString('base64')}`;
  console.log((await fetch(url, { headers: { authorization } })).status); // 200
  server.close();
});
```

Vì sao demo hash cả hai phía trước khi so: `===` trên string có thể dừng ở ký tự khác đầu tiên, thời gian trả lời lộ ra dần phần đã đoán đúng (**timing attack**). `timingSafeEqual` so đủ mọi byte, nhưng nó ném lỗi nếu hai buffer khác độ dài; hash SHA-256 đưa cả hai về 32 byte. SHA-256 ở đây chỉ để so sánh, **không** phải cách lưu mật khẩu (xem [password hashing](02-password-hashing.md)).

## 5. So sánh các cơ chế

| Cơ chế | Bằng chứng | Server có lưu trạng thái | Thu hồi ngay | Hợp với |
|---|---|---|---|---|
| Basic | Mật khẩu mỗi request | Hash mật khẩu | Đổi mật khẩu | Công cụ nội bộ |
| [Session cookie](03-sessions-and-cookies.md) | ID ngẫu nhiên | Có | Có | Web app, BFF |
| [JWT access token](04-jwt.md) | Token tự chứa, có chữ ký | Không (để verify) | Không, chờ hết hạn | API cho service và mobile |
| Opaque token | ID ngẫu nhiên | Có (hoặc introspection) | Có | API cần thu hồi ngay |
| [API key](11-api-keys-and-machine-auth.md) | Chuỗi bí mật dài hạn | Hash của key | Có | Máy gọi máy, tích hợp đơn giản |
| [OAuth 2.x + OIDC](07-oauth2-and-openid-connect.md) | Token do authorization server cấp | Tuỳ | Tuỳ | Uỷ quyền, "Sign in with…", SSO |
| [Passkey](10-passkeys-webauthn.md) | Chữ ký bằng private key | Public key | Xoá credential | Đăng nhập chống phishing |

Basic gửi mật khẩu ở **mọi** request, nên server phải verify hash chậm ở mọi request, và mật khẩu đi qua nhiều chỗ có thể bị log. Đổi nó lấy session hoặc token giải quyết cả hai vấn đề: mật khẩu chỉ xuất hiện một lần lúc đăng nhập.

> [!note] Những thứ đã cũ
> - **OAuth 1.0** đã bị OAuth 2.0 (RFC 6749) thay thế. Chỉ còn gặp ở vài API đời cũ.
> - **OAuth 2.0** là framework **uỷ quyền**, không phải giao thức đăng nhập. Đăng nhập là việc của OpenID Connect.
> - "Token based authentication" không tự động tốt hơn session. Chúng giải quyết hai ràng buộc khác nhau (xem [bài JWT](04-jwt.md)).

## 6. Chọn cơ chế nào

```mermaid
flowchart TD
    A["Ai gọi API?"] --> B{"Con người hay máy?"}
    B -- "Máy" --> C{"Cùng hạ tầng của bạn?"}
    C -- "Có" --> C1["mTLS hoặc OAuth client credentials"]
    C -- "Không" --> C2["API key hoặc OAuth client credentials"]
    B -- "Con người" --> D{"Dùng tài khoản của IdP bên ngoài?"}
    D -- "Có" --> D1["OIDC authorization code + PKCE"]
    D -- "Không" --> E{"Client là gì?"}
    E -- "Web của bạn" --> E1["Session cookie HttpOnly"]
    E -- "Mobile hoặc third party" --> E2["Access token ngắn hạn + refresh token"]
```

Các nhánh không loại trừ nhau. Một hệ thống thường có session cho web, token cho mobile, API key cho đối tác. Điều nên giữ chung là **một chỗ** quy đổi bằng chứng thành `{ userId, quyền }`, để phần authorization phía sau không cần biết request đến bằng đường nào.

Với "Sign in with…", OIDC chỉ lo bước xác thực ban đầu. Sau callback, app vẫn phải tự duy trì đăng nhập, thường bằng session của chính nó.

## 7. Luồng token cơ bản

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    participant DB as Database
    C->>S: POST /auth/login (email, password)
    S->>DB: tìm user, lấy password hash
    S->>S: verify mật khẩu với hash
    S-->>C: access token (ngắn) + refresh token (dài)
    C->>S: GET /orders (Authorization Bearer)
    S->>S: verify chữ ký, hạn, issuer, audience
    S-->>C: 200 dữ liệu
```

Điểm quan trọng: server **không** tìm mật khẩu trong database để so chuỗi. Nó chỉ lưu [hash](02-password-hashing.md) và verify. Client cũng không nên coi "có token trong máy" là "đang đăng nhập": token có thể đã hết hạn hoặc bị thu hồi, nguồn sự thật là server.

Đăng xuất cũng phải tác động vào server. Nếu client chỉ xoá token cục bộ, bản sao đã bị lấy trộm vẫn dùng được tới khi hết hạn; server cần [thu hồi refresh token](05-access-and-refresh-tokens.md).

## 8. Trong NestJS 12

Guard là nơi đặt authentication. Thứ tự xử lý một request là middleware, guard, interceptor, pipe, handler, nên request chưa xác thực bị chặn trước khi tốn công validate body. Xem thêm [NestJS](../nestjs/01-introduction.md).

| Cách | Gói (phiên bản tra ngày 2026-12-22) | Khi nào |
|---|---|---|
| Module chính thức mới | `@nestjs/authentication` 1.0.0, `@nestjs/authorization` 1.0.0 | Dự án mới: guard toàn cục, session, token có rotation, password hashing, passkey có sẵn |
| Tự viết guard | `@nestjs/jwt` 12.0.5 | Cần hiểu và kiểm soát từng bước, rất phổ biến trong code hiện có |
| Passport | `@nestjs/passport` 12.0.2, `passport` 0.7.0 | Codebase cũ, cần strategy có sẵn |

Tài liệu NestJS hiện hướng dẫn authentication bằng `@nestjs/authentication`, còn Passport được chuyển sang mục recipe. Đoạn dưới rút từ tài liệu đó (chưa chạy trong repo này):

```ts
@Module({
  imports: [
    // đăng ký guard toàn cục: mọi route cần đăng nhập, trừ route có @Public()
    AuthenticationModule.forRoot({ session: { absoluteTtl: '14d', idleTtl: '3d' } }),
  ],
})
export class AppModule {}

@Controller('me')
export class MeController {
  @Get()
  me(@CurrentUser() user: User) {
    return user;
  }
}
```

> [!tip] Mặc định từ chối
> Dùng gói nào cũng vậy: bảo vệ **toàn cục** rồi mở riêng route public. Cách ngược lại (gắn guard từng route) sớm muộn cũng quên một route, và route bị quên vẫn chạy bình thường nên không test chức năng nào phát hiện ra.

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Coi Base64 (Basic, payload JWT) là mã hoá | Base64 chỉ là encoding, ai cũng đọc được |
| Trả "email không tồn tại" khi đăng nhập sai | Trả một thông báo chung cho mọi trường hợp sai |
| Chỉ kiểm tra đăng nhập, quên kiểm tra quyền sở hữu | Kiểm tra [authorization](12-authorization.md) trên từng tài nguyên |
| Kiểm tra quyền ở frontend | Frontend chỉ ẩn nút, server mới là nơi chặn |
| Không giới hạn số lần đăng nhập | Rate limit theo tài khoản **và** IP |
| Gửi token qua HTTP | HTTPS mọi nơi, bật HSTS |
| Tin `userId` client gửi trong body | Lấy `userId` từ bằng chứng đã verify |

Khi debug "sao bị 401/403", log ở server nên ghi **lý do** cụ thể (không có credential, token hết hạn, sai audience, session không tồn tại, thiếu quyền), còn response cho client giữ chung chung. Không log token hay mật khẩu; cần đối chiếu thì log hash rút gọn hoặc ID của session.

## 10. Lộ trình các bài

1. Tổng quan (bài này)
2. [Password hashing](02-password-hashing.md)
3. [Session và cookie](03-sessions-and-cookies.md)
4. [JWT](04-jwt.md)
5. [Access token và refresh token](05-access-and-refresh-tokens.md)
6. [Lưu token, CSRF, XSS](06-token-storage-csrf-xss.md)
7. [OAuth 2.x và OpenID Connect](07-oauth2-and-openid-connect.md)
8. [SSO](08-sso.md)
9. [MFA](09-mfa.md)
10. [Passkey và WebAuthn](10-passkeys-webauthn.md)
11. [API key và xác thực máy với máy](11-api-keys-and-machine-auth.md)
12. [Authorization: RBAC, ABAC, ReBAC](12-authorization.md)
13. [Bảo mật API](13-api-security.md)
14. [Quản lý secrets](14-secrets-management.md)
15. [Câu hỏi phỏng vấn](15-interview-questions.md)

## 11. Câu hỏi phỏng vấn

> [!question]- Authentication khác authorization thế nào?
> Authentication xác minh danh tính (bạn là ai), sai thì `401`. Authorization quyết định quyền trên một hành động và tài nguyên cụ thể, sai thì `403`. Authorization cần kết quả của authentication.

> [!question]- Vì sao API cần gửi token ở mỗi request?
> Vì HTTP không giữ trạng thái giữa các request. Server cần một bằng chứng đi kèm để biết request thuộc về ai.

> [!question]- Chữ `Bearer` để làm gì?
> Là tên authentication scheme trong header `Authorization`, cho server biết cách diễn giải phần phía sau. "Bearer" nghĩa là ai đang cầm token thì được dùng, nên phải bảo vệ token như mật khẩu.

## Tham khảo

- [RFC 9110, HTTP Authentication](https://www.rfc-editor.org/rfc/rfc9110#section-11)
- [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
- [NestJS: Authentication](https://docs.nestjs.com/security/authentication)

---

[Password hashing: lưu mật khẩu đúng cách](02-password-hashing.md) →
