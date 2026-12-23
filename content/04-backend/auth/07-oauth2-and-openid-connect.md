---
title: "OAuth 2.x và OpenID Connect"
status: done
---

# OAuth 2.x và OpenID Connect

> [!summary] Tóm tắt 30 giây
> - **OAuth 2.0** = **uỷ quyền**: cho app A truy cập tài nguyên của bạn ở B mà không đưa mật khẩu.
> - **OpenID Connect (OIDC)** = lớp **đăng nhập** trên OAuth, thêm **ID token**.
> - Flow mặc định cho mọi app có người dùng: **authorization code + PKCE**.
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

Một app in ảnh cần đọc ảnh của bạn trên một dịch vụ lưu trữ. Đưa mật khẩu cho nó là giao toàn quyền, không giới hạn, không thu hồi riêng được. OAuth cấp cho app một token có **phạm vi** (`scope`) và **thời hạn**.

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

**PKCE** giải quyết việc `code` bị chặn lấy: kẻ lấy được code không có `code_verifier` nên không đổi được token.

| Tham số | Chống |
|---|---|
| `state` | CSRF vào redirect callback, đồng thời giữ ngữ cảnh |
| `code_challenge` (S256) | Đánh cắp và tiêm authorization code |
| `nonce` | Phát lại ID token |
| `iss` trong response (RFC 9207) | Mix-up giữa nhiều AS |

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

| | ID token | Access token |
|---|---|---|
| Dành cho | **Client** | **Resource server** |
| Trả lời | Ai vừa đăng nhập, lúc nào, bằng cách gì | Được làm gì |
| Định dạng | Luôn là JWT | Tuỳ AS |
| Gửi tới API? | ❌ Không | ✅ |

Scope `openid` bật OIDC. Thêm `profile`, `email` để lấy claim. Metadata ở `/.well-known/openid-configuration`, public key ở `jwks_uri`, thêm thông tin ở endpoint UserInfo.

**Kiểm tra ID token**: chữ ký, `iss` đúng AS, `aud` là `client_id` của bạn, `exp`, `nonce` khớp.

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

Sau callback, thường tạo [session](03-sessions-and-cookies.md) của riêng app và giữ token ở server.

## 7. Bảo vệ API (resource server)

API nhận access token phải:

1. Verify chữ ký theo JWKS (hoặc gọi **introspection**, [RFC 7662](https://www.rfc-editor.org/rfc/rfc7662), với opaque token).
2. Kiểm `iss`, `exp`, `aud` là chính API này.
3. Kiểm `scope`, **rồi vẫn kiểm quyền trên tài nguyên**: `orders:read` không có nghĩa là đọc được đơn của mọi người.

```ts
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
export const Scopes = Reflector.createDecorator<string[]>();
```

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
