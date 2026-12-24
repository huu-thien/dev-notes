---
title: "OAuth 2.x và OpenID Connect"
status: done
---

# OAuth 2.x và OpenID Connect

> [!summary] Tóm tắt
> - **OAuth 2.0** = **uỷ quyền**: cho app A truy cập tài nguyên của bạn ở B mà không đưa mật khẩu.
> - **OpenID Connect (OIDC)** = lớp **đăng nhập** trên OAuth, thêm **ID token**.
> - Flow mặc định cho mọi app có người dùng: **authorization code + PKCE**. Code đi qua browser, token đi thẳng từ authorization server tới client.
> - Implicit và password grant: **không dùng nữa**.
> - **OAuth 2.1** tính đến 12/2026 vẫn là **Internet-Draft** (`draft-ietf-oauth-v2-1-18`), chưa phải RFC.

## Mục lục

- [1. Bài toán và các vai trò](#1-bài-toán-và-các-vai-trò)
- [2. Bối cảnh chuẩn](#2-bối-cảnh-chuẩn)
- [3. Các grant type](#3-các-grant-type)
- [4. Authorization code + PKCE](#4-authorization-code--pkce)
- [5. OpenID Connect](#5-openid-connect)
- [6. Ví dụ với openid-client](#6-ví-dụ-với-openid-client)
- [7. Bảo vệ API (resource server)](#7-bảo-vệ-api-resource-server)
- [8. Phần mở rộng đáng biết](#8-phần-mở-rộng-đáng-biết)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Bài toán và các vai trò

Một app in ảnh cần đọc ảnh của bạn trên một dịch vụ lưu trữ. Đưa mật khẩu cho nó là giao toàn quyền, không giới hạn, không thu hồi riêng được. OAuth để bạn đăng nhập **tại dịch vụ lưu trữ**, đồng ý một phạm vi cụ thể, rồi dịch vụ cấp cho app một token có **phạm vi** (`scope`) và **thời hạn**. App không bao giờ thấy mật khẩu.

| Vai trò | Ví dụ |
|---|---|
| Resource owner | Bạn |
| Client | App in ảnh |
| Authorization server (AS) | Máy chủ đăng nhập và cấp token |
| Resource server | API ảnh |

| Loại client | Giữ được secret | Ví dụ |
|---|---|---|
| **Confidential** | Được | Backend, BFF |
| **Public** | Không (code nằm trên máy user) | SPA, mobile, CLI |

## 2. Bối cảnh chuẩn

| Tài liệu | Trạng thái | Nội dung |
|---|---|---|
| [RFC 6749](https://www.rfc-editor.org/rfc/rfc6749), 6750 | OAuth 2.0 gốc (2012) | Framework và Bearer token |
| RFC 7636 | Proposed Standard | PKCE |
| [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700) | BCP (2025) | Security Best Current Practice |
| [RFC 10017](https://www.rfc-editor.org/rfc/rfc10017) | BCP (8/2026) | Ứng dụng chạy trong trình duyệt |
| [OAuth 2.1](https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/) | Draft -18 (11/12/2026) | Gộp 2.0 và các BCP, sẽ thay RFC 6749/6750 khi được duyệt |

Thay đổi chính OAuth 2.1 gom lại: PKCE cho authorization code flow, so khớp `redirect_uri` **chính xác từng ký tự**, bỏ implicit và password grant, không đưa bearer token vào query string, refresh token của public client phải rotation hoặc sender-constrained.

## 3. Các grant type

| Grant | Dùng cho | Trạng thái |
|---|---|---|
| Authorization code + PKCE | Mọi app có người dùng | ✅ Mặc định |
| Client credentials | Máy gọi máy, không có user | ✅ |
| Refresh token | Làm mới access token | ✅ |
| Device authorization ([RFC 8628](https://www.rfc-editor.org/rfc/rfc8628)) | TV, CLI không tiện gõ | ✅ (cảnh giác phishing bằng device code) |
| Token exchange (RFC 8693) | Service đổi token để gọi service khác | ✅ |
| Implicit | SPA đời cũ | ❌ Token lộ trên URL |
| Resource owner password | App tự thu mật khẩu | ❌ RFC 9700: MUST NOT |

**Client credentials** chỉ có một lượt: service gửi `POST /token` với `grant_type=client_credentials` kèm danh tính của chính nó, nhận access token. Không có user, nên `sub` đại diện cho client. **Device flow**: thiết bị xin một `device_code` và `user_code`, user mở URL trên điện thoại rồi nhập `user_code`, thiết bị poll `/token` cho tới khi được duyệt. Điểm yếu là user có thể bị dụ nhập mã do kẻ tấn công tạo.

## 4. Authorization code + PKCE

```mermaid
sequenceDiagram
    participant U as Browser
    participant C as Client
    participant AS as Authorization server
    participant API as Resource server
    C->>C: tạo code_verifier, state, nonce
    C->>U: redirect tới /authorize kèm code_challenge
    U->>AS: đăng nhập và đồng ý
    AS-->>U: redirect về redirect_uri kèm code và state
    U->>C: code, state
    C->>C: kiểm tra state
    C->>AS: POST /token (code, code_verifier)
    AS->>AS: SHA-256(verifier) phải khớp challenge
    AS-->>C: access token, id token, refresh token
    C->>API: Authorization Bearer access token
```

Có hai kênh. **Front channel** (redirect qua browser) không kín: URL nằm trong history, log, và trên mobile có thể bị app khác nhận. **Back channel** (client gọi thẳng AS qua TLS) kín hơn. Flow này chỉ cho một `code` ngắn hạn, dùng một lần đi qua front channel; token đi back channel.

### Từng message

**(0)** Client tạo ba giá trị ngẫu nhiên, lưu gắn với phiên của browser đang đăng nhập (server session hoặc `sessionStorage`): `code_verifier`, `state`, `nonce`.

**(1) Client → Browser**: redirect sang AS.

```http
HTTP/1.1 302 Found
Location: https://auth.example.com/authorize?response_type=code&client_id=web-app
  &redirect_uri=https%3A%2F%2Fapp.example.com%2Fcallback&scope=openid%20profile%20orders%3Aread
  &state=Zk3…&nonce=Hq9…&code_challenge=E9Mel…&code_challenge_method=S256
```

(Xuống dòng chỉ để dễ đọc.) AS kiểm `client_id` tồn tại và `redirect_uri` khớp **chính xác** giá trị đã đăng ký, rồi mới hiện màn hình đăng nhập.

**(2) User ↔ AS**: đăng nhập (mật khẩu, MFA, passkey) và đồng ý scope. Client không tham gia. AS tạo `code`, lưu kèm `client_id`, `redirect_uri`, `code_challenge`, user, scope, hạn ngắn.

**(3) AS → Browser → Client**:

```http
HTTP/1.1 302 Found
Location: https://app.example.com/callback?code=SplxlOB…&state=Zk3…&iss=https%3A%2F%2Fauth.example.com
```

Client so `state` với giá trị đã lưu cho **browser này**; không khớp thì dừng, không gọi `/token`.

**(4) Client → AS** (back channel):

```http
POST /token HTTP/1.1
Host: auth.example.com
Content-Type: application/x-www-form-urlencoded
Authorization: Basic d2ViLWFwcDo8c2VjcmV0Pg==

grant_type=authorization_code&code=SplxlOB…
&redirect_uri=https%3A%2F%2Fapp.example.com%2Fcallback&code_verifier=dBjft…
```

Header `Authorization` chỉ có ở confidential client; public client gửi `client_id` trong body. AS kiểm: code tồn tại, chưa dùng, chưa hết hạn, đúng client, đúng `redirect_uri`, và `BASE64URL(SHA256(code_verifier)) == code_challenge`.

**(5) AS → Client**:

```json
{
  "access_token": "eyJ…",
  "token_type": "Bearer",
  "expires_in": 900,
  "refresh_token": "8xLOx…",
  "id_token": "eyJ…",
  "scope": "openid profile orders:read"
}
```

Sai thì trả `400` với `{"error":"invalid_grant"}`. `scope` được cấp có thể hẹp hơn scope xin. Code bị đổi lần thứ hai là dấu hiệu bị đánh cắp: AS nên thu hồi các token đã cấp từ code đó.

**(6) Client → Resource server**: `Authorization: Bearer <access_token>`.

### PKCE chống gì

**PKCE** giải quyết việc `code` bị chặn lấy: kẻ lấy được code không có `code_verifier` nên không đổi được token.

| Bước | Không có PKCE (public client) | Có PKCE |
|---|---|---|
| Kẻ tấn công lấy được `code` (app độc đăng ký cùng URL scheme, log) | Có code | Có code |
| Gọi `/token` với `client_id` công khai | **Nhận token** | Thiếu `code_verifier`: `invalid_grant` |
| Đã thấy `code_challenge` trên URL bước 1 | | Không đảo ngược SHA-256 để ra verifier được |

PKCE cũng chặn **code injection**: kẻ tấn công nhét code của nạn nhân vào callback trong phiên của mình; client gửi verifier của phiên đó, không khớp challenge gắn với code, AS từ chối. Vì vậy confidential client cũng nên dùng. `code_challenge_method=plain` gửi thẳng verifier lên URL nên gần như mất tác dụng; dùng `S256`.

`state` chống việc khác: kẻ tấn công tự đăng nhập tài khoản **của họ**, lấy callback URL chứa code, rồi dụ nạn nhân mở. Không kiểm `state`, app sẽ gắn tài khoản của kẻ tấn công vào phiên nạn nhân (login CSRF); nạn nhân tải dữ liệu lên tài khoản đó.

| Tham số | Chống |
|---|---|
| `state` | CSRF vào redirect callback, đồng thời giữ ngữ cảnh |
| `code_challenge` (S256) | Đánh cắp và tiêm authorization code |
| `nonce` | Phát lại ID token |
| `iss` trong response (RFC 9207) | Mix-up giữa nhiều AS: client gửi code của AS này sang `/token` của AS khác |

```ts
// chạy: node pkce.ts
import { createHash, randomBytes } from 'node:crypto';

const challengeOf = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

// Test vector trong RFC 7636, phụ lục B
console.log(challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'));
// E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM

const verifier = randomBytes(32).toString('base64url');
const url = new URL('https://auth.example.com/authorize');
url.search = new URLSearchParams({
  response_type: 'code',
  client_id: 'web-app',
  redirect_uri: 'https://app.example.com/callback',
  scope: 'openid profile orders:read',
  state: randomBytes(16).toString('base64url'),
  nonce: randomBytes(16).toString('base64url'),
  code_challenge: challengeOf(verifier),
  code_challenge_method: 'S256',
}).toString();

console.log(verifier.length); // 43
console.log(url.searchParams.get('code_challenge')!.length); // 43
console.log(url.searchParams.has('code_verifier')); // false
```

`code_verifier` chỉ rời client ở bước gọi `/token`.

## 5. OpenID Connect

OAuth chỉ trao quyền gọi API; access token không hứa gì với client về "ai vừa đăng nhập", và nó có thể được cấp cho app khác. Một app nhận access token bất kỳ rồi gọi `/me` để "đăng nhập" sẽ tin cả token mà một app độc đã lấy được từ chính nạn nhân. **ID token** là JWT có `aud` là `client_id` của bạn, nên token cấp cho app khác bị từ chối.

| | ID token | Access token |
|---|---|---|
| Dành cho | **Client** | **Resource server** |
| Trả lời | Ai vừa đăng nhập, lúc nào, bằng cách gì | Được làm gì |
| Định dạng | Luôn là JWT | Tuỳ AS |
| Gửi tới API? | ❌ Không | ✅ |

Payload ID token ví dụ:

```json
{
  "iss": "https://auth.example.com",
  "sub": "248289761001",
  "aud": "web-app",
  "exp": 1798100900,
  "iat": 1798100000,
  "auth_time": 1798099990,
  "nonce": "Hq9…"
}
```

Scope `openid` bật OIDC. Thêm `profile`, `email` để lấy claim. Metadata ở `/.well-known/openid-configuration`, public key ở `jwks_uri`, thêm thông tin ở endpoint UserInfo.

**Kiểm tra ID token**: chữ ký, `iss` đúng AS, `aud` là `client_id` của bạn, `exp`, `nonce` khớp. `nonce` đi vào ở bước (1) và quay ra **bên trong** token đã ký, nên ID token của một lần đăng nhập khác không dùng lại được.

> [!warning] Định danh người dùng bằng `iss` + `sub`
> Không dùng `email` làm khoá: email đổi được, có thể được cấp lại cho người khác, và có IdP không xác minh email.

## 6. Ví dụ với openid-client

`openid-client` 6.9.1 (chứng nhận OpenID). Đoạn này cần một AS thật nên chưa chạy trong repo.

```ts
import * as client from 'openid-client';

const config = await client.discovery(
  new URL('https://auth.example.com'),
  process.env.CLIENT_ID!,
  process.env.CLIENT_SECRET!,
);

// GET /login
const codeVerifier = client.randomPKCECodeVerifier();
const state = client.randomState();
const nonce = client.randomNonce();
// lưu codeVerifier, state, nonce vào session
const redirectTo = client.buildAuthorizationUrl(config, {
  redirect_uri: 'https://app.example.com/callback',
  scope: 'openid profile email',
  code_challenge: await client.calculatePKCECodeChallenge(codeVerifier),
  code_challenge_method: 'S256',
  state,
  nonce,
});

// GET /callback
const tokens = await client.authorizationCodeGrant(config, currentUrl, {
  pkceCodeVerifier: codeVerifier,
  expectedState: state,
  expectedNonce: nonce,
});
const { iss, sub } = tokens.claims()!;
```

Thư viện làm bước (3) đến (5): kiểm `state`, gửi request `/token`, kiểm claims của ID token. `currentUrl` là URL callback đầy đủ **như browser thấy**; sau reverse proxy, dựng nó từ origin công khai đã cấu hình, nếu không `redirect_uri` gửi đi sẽ lệch và AS trả `invalid_grant`. Xoá `codeVerifier`, `state`, `nonce` sau khi dùng.

Sau callback, thường tạo [session](03-sessions-and-cookies.md) của riêng app (cấp session ID mới) và giữ token ở server. Đăng xuất khỏi app không tự đăng xuất khỏi AS; phần đó thuộc [SSO](08-sso.md).

## 7. Bảo vệ API (resource server)

API nhận access token phải:

1. Verify chữ ký theo JWKS (hoặc gọi **introspection**, [RFC 7662](https://www.rfc-editor.org/rfc/rfc7662), với opaque token).
2. Kiểm `iss`, `exp`, `aud` là chính API này.
3. Kiểm `scope`, **rồi vẫn kiểm quyền trên tài nguyên**: `orders:read` không có nghĩa là đọc được đơn của mọi người.

[Verify JWT tại chỗ](04-jwt.md#5-dùng-jose) thì nhanh nhưng không biết token đã bị thu hồi. Introspection biết, đổi lại mỗi request thêm một lượt gọi AS; cache kết quả thì độ trễ thu hồi bằng TTL của cache.

```ts
export const Scopes = Reflector.createDecorator<string[]>();

@Injectable()
export class ScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.get(Scopes, context.getHandler()) ?? [];
    const { user } = context.switchToHttp().getRequest(); // claims đã verify ở AuthGuard
    const granted = new Set<string>(user?.scope?.split(' ') ?? []);
    return required.every((s) => granted.has(s));
  }
}
```

Token hợp lệ nhưng thiếu scope thì trả `403`; theo RFC 6750 kèm `WWW-Authenticate: Bearer error="insufficient_scope"`.

## 8. Phần mở rộng đáng biết

| Chuẩn | Giải quyết |
|---|---|
| **PAR** (RFC 9126) | Gửi tham số authorize qua back channel, không bị sửa trên URL |
| **DPoP** (RFC 9449) | Gắn token với khoá của client |
| mTLS (RFC 8705) | Gắn token với chứng chỉ client |
| Resource indicators (RFC 8707) | Chỉ rõ token dùng cho API nào |
| Protected resource metadata (RFC 9728) | API tự công bố AS của nó |
| Revocation (RFC 7009) | Thu hồi token |

**OAuth 1.0** (ký từng request) đã bị thay thế.

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Dùng access token để "đăng nhập" người dùng | Dùng OIDC ID token |
| `redirect_uri` khớp theo tiền tố hoặc wildcard | Khớp chính xác |
| Không kiểm `state` | Sinh ngẫu nhiên, gắn với phiên, kiểm một lần |
| Nhúng `client_secret` trong SPA hay mobile | Public client + PKCE |
| Mở trang đăng nhập trong WebView nhúng của app | Dùng trình duyệt hệ thống (RFC 8252) |
| Tự viết authorization server | Dùng sản phẩm hoặc thư viện đã được chứng nhận |

Vì sao `redirect_uri` phải khớp chính xác: nếu AS nhận mọi URL dưới `https://app.example.com/`, chỉ cần app có một trang open redirect là kẻ tấn công đặt `redirect_uri` trỏ tới đó và `code` bị chuyển tiếp ra ngoài.

Khi debug, xem `error` và `error_description` trên callback và trong response của `/token`. `invalid_grant` thường do code đã dùng (callback bị gọi hai lần), hết hạn, `redirect_uri` lệch, hoặc mất `code_verifier` vì request callback đến instance không chung session store.

## 10. Câu hỏi phỏng vấn

> [!question]- OAuth 2.0 khác OIDC thế nào?
> OAuth cấp quyền truy cập tài nguyên, không quy định cách nói cho client biết user là ai. OIDC thêm ID token, UserInfo và discovery để đăng nhập chuẩn hoá.

> [!question]- PKCE chống gì, confidential client có cần không?
> Chống đánh cắp và tiêm authorization code. RFC 9700 bắt buộc với public client và khuyến nghị cả confidential client.

> [!question]- Vì sao bỏ implicit flow?
> Access token nằm ngay trên URL của redirect, lộ qua history, log, referrer, và không gắn được với client. CORS hiện đại cho SPA gọi thẳng `/token` nên không còn lý do dùng.

## Tham khảo

- [oauth.net: danh mục đặc tả](https://oauth.net/specs/)
- [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html)
- [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700)
- [openid-client](https://github.com/panva/openid-client)

---

← [Lưu token ở đâu, CSRF, XSS và CORS](06-token-storage-csrf-xss.md) · [SSO: đăng nhập một lần, SAML, OIDC và SCIM](08-sso.md) →
