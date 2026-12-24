---
title: "SSO: đăng nhập một lần, SAML, OIDC và SCIM"
status: done
---

# SSO: đăng nhập một lần

> [!summary] Tóm tắt
> - **SSO**: đăng nhập một lần ở **Identity Provider (IdP)**, dùng được nhiều ứng dụng (**Service Provider / Relying Party**).
> - Hai giao thức chính: **SAML 2.0** (XML, doanh nghiệp) và **OpenID Connect** (JSON, hiện đại).
> - Mỗi app vẫn có **session riêng**: đăng xuất ở một nơi không tự đăng xuất nơi khác.
> - **SCIM** lo việc tạo, khoá, xoá tài khoản; SSO chỉ lo đăng nhập.

## Mục lục

- [1. Cơ chế](#1-cơ-chế)
- [2. SAML và OIDC](#2-saml-và-oidc)
- [3. SSO đa tổ chức (B2B)](#3-sso-đa-tổ-chức-b2b)
- [4. Đăng xuất](#4-đăng-xuất)
- [5. Provisioning với SCIM](#5-provisioning-với-scim)
- [6. Ưu và nhược](#6-ưu-và-nhược)
- [7. Nhận SSO OIDC cho nhiều tổ chức: phác thảo](#7-nhận-sso-oidc-cho-nhiều-tổ-chức-phác-thảo)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Cơ chế

Không có SSO, mỗi app tự giữ mật khẩu: một người có 20 mật khẩu, chính sách MFA phải cài 20 lần, nhân viên nghỉ việc phải khoá 20 chỗ. SSO chuyển việc "chứng minh bạn là ai" về một nơi là IdP. App không còn thấy mật khẩu; nó chỉ nhận một **lời khẳng định có chữ ký** từ IdP ("người này là `u-123`, vừa đăng nhập lúc 09:00") và tin lời đó vì đã cấu hình trước public key của IdP.

```mermaid
sequenceDiagram
    participant U as Browser
    participant A as App A
    participant I as IdP
    participant B as App B
    U->>A: truy cập
    A-->>U: redirect sang IdP
    U->>I: đăng nhập và MFA
    I-->>U: cookie session của IdP, redirect về App A
    U->>A: code hoặc assertion
    A-->>U: cookie session của App A
    U->>B: truy cập
    B-->>U: redirect sang IdP
    U->>I: đã có session của IdP
    I-->>U: redirect về App B ngay, không hỏi lại
    U->>B: code hoặc assertion
    B-->>U: cookie session của App B
```

"Một lần" đến từ **session ở IdP**, không phải cookie dùng chung giữa các app. Sau flow trên trình duyệt giữ ba cookie độc lập:

| Cookie | Chỉ gửi tới | Khi mất hoặc hết hạn |
|---|---|---|
| Session của IdP | `idp.example.com` | Lần redirect sau phải đăng nhập lại; session của A và B vẫn sống |
| Session của App A | `a.example.com` | A redirect sang IdP, nếu IdP còn session thì vào lại ngay |
| Session của App B | `b.example.org` | Tương tự, không ảnh hưởng A |

Vì ba session có vòng đời riêng, hai hành vi hay gây bất ngờ: bấm "đăng xuất" ở A rồi bấm "đăng nhập" lại thì vào thẳng (session IdP còn), và khoá user ở IdP không đá họ khỏi A cho tới khi A hỏi lại IdP hoặc nhận thông báo (mục 4, 5).

> [!note] Cookie chung domain
> `Domain=.example.com` cho các app cùng domain cũng tạo cảm giác SSO, nhưng mọi subdomain đều nhận được session: một app yếu làm lộ tất cả. Nên dùng OIDC.

## 2. SAML và OIDC

| | SAML 2.0 | OpenID Connect |
|---|---|---|
| Ra đời | 2005 | 2014 |
| Định dạng | XML assertion, ký XML | JSON, JWT |
| Truyền | Redirect và form POST | Redirect và gọi HTTP |
| Mobile, SPA, API | Bất tiện | Phù hợp |
| Gặp ở | Hệ thống doanh nghiệp, yêu cầu của khách B2B | Ứng dụng mới |

**Thuật ngữ tương ứng**: SP ↔ Relying Party, Assertion ↔ ID token, Metadata XML ↔ discovery document.

Khác biệt cơ chế quan trọng nhất: với SAML, lời khẳng định **đi qua trình duyệt** nên toàn bộ niềm tin nằm ở chữ ký XML; với authorization code flow của OIDC, trình duyệt chỉ mang một `code` dùng một lần, còn ID token được server của app lấy **trực tiếp** từ IdP.

### SAML theo từng message (SP-initiated)

**Bước 0, cấu hình trước.** Hai bên trao đổi metadata. SP cần `entityID`, SSO URL và chứng chỉ ký của IdP. IdP cần `entityID` và **ACS URL** (Assertion Consumer Service, nơi nhận response) của SP.

**Bước 1, `AuthnRequest`** đi qua HTTP-Redirect binding: XML được DEFLATE, base64, URL-encode rồi đặt vào query `SAMLRequest`; `RelayState` mang thông tin để quay lại đúng trang.

```xml
<samlp:AuthnRequest ID="_req8f1c" Version="2.0" IssueInstant="2026-12-24T09:00:00Z"
    Destination="https://idp.example.com/sso"
    AssertionConsumerServiceURL="https://app.example.org/saml/acs"
    xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol">
  <saml:Issuer xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">https://app.example.org</saml:Issuer>
</samlp:AuthnRequest>
```

SP **lưu `_req8f1c`** để đối chiếu ở bước 3.

**Bước 2.** IdP xác thực người dùng (hoặc dùng session sẵn có), rồi trả một trang HTML chứa form tự submit, `POST` `SAMLResponse` (base64) tới ACS URL.

**Bước 3, `Response`** (đã lược namespace và phần bên trong chữ ký):

```xml
<Response InResponseTo="_req8f1c" Destination="https://app.example.org/saml/acs">
  <Issuer>https://idp.example.com</Issuer>
  <Status><StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></Status>
  <Assertion ID="_as77">
    <Issuer>https://idp.example.com</Issuer>
    <Signature><!-- Reference URI="#_as77" --></Signature>
    <Subject>
      <NameID>u-123</NameID>
      <SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer">
        <SubjectConfirmationData InResponseTo="_req8f1c"
            Recipient="https://app.example.org/saml/acs" NotOnOrAfter="2026-12-24T09:05:00Z"/>
      </SubjectConfirmation>
    </Subject>
    <Conditions NotBefore="2026-12-24T08:59:00Z" NotOnOrAfter="2026-12-24T09:05:00Z">
      <AudienceRestriction><Audience>https://app.example.org</Audience></AudienceRestriction>
    </Conditions>
    <AuthnStatement AuthnInstant="2026-12-24T09:00:05Z" SessionIndex="s-42"/>
  </Assertion>
</Response>
```

SP kiểm lần lượt, mỗi kiểm tra chặn một kiểu tấn công:

| Kiểm | Bỏ qua thì |
|---|---|
| Chữ ký bằng chứng chỉ **đã cấu hình** (không dùng chứng chỉ gửi kèm trong message) | Ai cũng tự ký được assertion |
| `Issuer` đúng IdP của tổ chức này | IdP khác đăng nhập thay |
| `Audience` là `entityID` của mình | Assertion cấp cho app khác được đem dùng ở đây |
| `Recipient`, `Destination` là ACS URL của mình | Chuyển hướng response |
| `NotBefore`, `NotOnOrAfter` (chừa lệch đồng hồ nhỏ) | Dùng lại assertion cũ |
| `InResponseTo` khớp request đang chờ | Nhét response không ai yêu cầu (login CSRF) |
| `ID` của assertion chưa từng dùng (lưu tới khi hết hạn) | Phát lại trong cửa sổ còn hiệu lực |

Một chi tiết hay làm flow hỏng: bước 3 là **cross-site POST**, nên cookie `SameSite=Lax` hoặc `Strict` không được gửi kèm. Cookie giữ request đang chờ cần `SameSite=None; Secure`, hoặc lưu request ID phía server và tra theo giá trị trong message. Flow **IdP-initiated** (bấm icon app trên portal của IdP) không có `AuthnRequest` nên không có `InResponseTo` để đối chiếu; chỉ bật khi khách thật sự cần.

**Signature wrapping** là lý do không tự viết phần này. Chữ ký XML không ký "cả file" mà ký phần tử được trỏ tới bởi `Reference URI="#_as77"`. Kẻ tấn công giữ nguyên assertion hợp lệ (chữ ký vẫn đúng) rồi chèn thêm một assertion giả ở vị trí mà code đọc dữ liệu sẽ lấy trước. Code kiểm chữ ký xác minh phần tử này, code lấy `NameID` đọc phần tử kia. Phòng bằng thư viện được bảo trì (hoặc dịch vụ trung gian) và nguyên tắc: chỉ đọc dữ liệu từ đúng phần tử vừa được verify.

### OIDC theo từng message

OIDC chạy trên [authorization code + PKCE](07-oauth2-and-openid-connect.md#4-authorization-code--pkce); đây là phần nhìn thấy trên đường truyền khi dùng cho SSO.

```http
# 1. App redirect trình duyệt tới IdP
GET /authorize?response_type=code&client_id=app-a&redirect_uri=https%3A%2F%2Fa.example.com%2Fcallback
    &scope=openid%20email&state=xyz&nonce=n-77&code_challenge=<S256>&code_challenge_method=S256

# 2. IdP xác thực (hoặc dùng session sẵn có) rồi redirect về
GET /callback?code=c-91&state=xyz

# 3. Server của app gọi thẳng IdP, trình duyệt không tham gia
POST /token
grant_type=authorization_code&code=c-91&redirect_uri=...&code_verifier=<verifier>
# (kèm xác thực client, ví dụ client secret)
```

Payload của ID token trả về ở bước 3:

```json
{
  "iss": "https://idp.example.com",
  "sub": "u-123",
  "aud": "app-a",
  "exp": 1798103100,
  "iat": 1798102800,
  "auth_time": 1798102795,
  "nonce": "n-77",
  "sid": "s-42"
}
```

`state` gắn callback với trình duyệt đã bắt đầu flow, `nonce` gắn ID token với đúng lần đăng nhập đó, PKCE làm `code` bị chộp giữa đường trở nên vô dụng. App kiểm `iss`, `aud`, `exp`, `nonce` rồi tạo session **của riêng mình**; `sid` nên lưu kèm session để logout được (mục 4).

Cũng là request ở bước 1, thêm `prompt=none` để hỏi "còn session ở IdP không" mà không hiện UI (không còn thì nhận lỗi `login_required`), `prompt=login` hoặc `max_age` để buộc xác thực lại.

## 3. SSO đa tổ chức (B2B)

```mermaid
flowchart LR
    E["Nhập email"] --> D{"Domain đã cấu hình SSO?"}
    D -- "Có" --> I["Chuyển tới IdP của tổ chức đó"]
    D -- "Không" --> P["Đăng nhập thường"]
    I --> C["Callback: kiểm issuer đúng tổ chức"]
    C --> M["Tìm user theo issuer và sub"]
```

Điểm bảo mật quan trọng:

- Tổ chức chỉ được cấu hình domain **đã xác minh quyền sở hữu** (DNS TXT).
- IdP của tổ chức A **không** được đăng nhập vào user của tổ chức B, kể cả khi nó khẳng định cùng email.
- **Account linking**: không tự gộp tài khoản chỉ vì trùng email, trừ khi IdP đáng tin, `email_verified` đúng và domain thuộc tổ chức đó. Tốt nhất yêu cầu người dùng đăng nhập cách cũ rồi mới liên kết.

Vì sao email nguy hiểm: admin của tổ chức B điều khiển IdP của B, nên cho IdP trả về `email: ceo@tochuc-a.com` là việc dễ. Nếu app tìm user bằng `WHERE email = ?`, admin B vừa đăng nhập vào tài khoản của CEO bên A. Khoá `(tenant, issuer, sub)` không bị như vậy, vì B không phát được token mang `issuer` của A.

```ts
async findUser(tenantId: string, claims: { iss: string; sub: string }) {
  const tenant = await this.tenants.get(tenantId);
  if (claims.iss !== tenant.issuer) throw new UnauthorizedException();
  // khoá định danh gồm cả issuer lẫn sub
  return this.identities.findOne({ tenantId, issuer: claims.iss, subject: claims.sub });
}
```

## 4. Đăng xuất

| Kiểu | Cơ chế | Độ tin cậy |
|---|---|---|
| Local logout | Xoá session của app này | Chắc chắn, nhưng IdP còn session |
| [RP-Initiated Logout](https://openid.net/specs/openid-connect-rpinitiated-1_0.html) | Chuyển tới `end_session_endpoint` của IdP | Kết thúc session của IdP |
| [Back-Channel Logout](https://openid.net/specs/openid-connect-backchannel-1_0.html) | IdP gọi server-to-server tới từng app kèm logout token | Đáng tin nhất |
| Front-Channel Logout | Iframe ở trình duyệt | Kém do chặn cookie third-party |

Với back-channel logout, IdP gửi `POST` form chứa `logout_token` (một JWT) tới URL mà app đã đăng ký:

```json
{
  "iss": "https://idp.example.com",
  "aud": "app-a",
  "iat": 1798106400,
  "exp": 1798106520,
  "jti": "lt-5",
  "sid": "s-42",
  "events": { "http://schemas.openid.net/event/backchannel-logout": {} }
}
```

App verify chữ ký, `iss`, `aud`, thời hạn, kiểm có `events` đúng loại, **không** có `nonce` (để ID token không bị dùng làm logout token), rồi xoá mọi session mang `sid` đó (hoặc mọi session của `sub` nếu token chỉ có `sub`). Request này không kèm cookie của người dùng, nên app phải tra được session theo `sid`/`sub`, tức là cần session phía server. App đang offline lúc IdP gọi thì lỡ thông báo (việc gửi lại tuỳ IdP), nên session của app vẫn cần thời hạn hữu hạn. Với access token JWT đã phát, chỉ thời hạn ngắn mới giới hạn được.

SAML có Single Logout với message `LogoutRequest` mang `SessionIndex`; mức hỗ trợ giữa các IdP và SP không đồng đều, cần thử thật trước khi hứa với khách.

## 5. Provisioning với SCIM

SSO chỉ chạy khi người dùng **chủ động đăng nhập**. Người vừa nghỉ việc không đăng nhập lại, nên app không hề biết. [SCIM 2.0](https://www.rfc-editor.org/rfc/rfc7644) là REST API chuẩn do **app cung cấp** để IdP đẩy user và group sang:

```http
POST  /scim/v2/Users          # tạo
PATCH /scim/v2/Users/{id}     # cập nhật, ví dụ active = false
```

Body khi khoá một user:

```json
{
  "schemas": ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
  "Operations": [{ "op": "replace", "path": "active", "value": false }]
}
```

Không có SCIM, nhân viên nghỉ việc vẫn giữ tài khoản và session đang mở trong app. **Just-in-time provisioning** (tạo user ở lần đăng nhập đầu) giải quyết việc tạo, không giải quyết việc khoá. Khi nhận `active: false`, phải thu hồi session, refresh token và API key.

Hai điểm khi triển khai: endpoint SCIM là API quản trị user nên mỗi tổ chức có token riêng và chỉ thao tác được user của tổ chức đó; IdP có thể gửi lại cùng thao tác, nên xử lý phải idempotent.

## 6. Ưu và nhược

| Ưu | Nhược |
|---|---|
| Ít mật khẩu, chính sách MFA tập trung | IdP là điểm lỗi tập trung |
| Khoá một chỗ | Chiếm được tài khoản IdP là chiếm tất cả |
| Audit tập trung | Đăng xuất toàn cục khó |

Khi IdP ngừng hoạt động, session đang mở ở các app vẫn chạy tới khi hết hạn, nhưng không ai đăng nhập mới được. Thời hạn session vì vậy là một đánh đổi: dài thì chịu sự cố tốt hơn, ngắn thì việc khoá tài khoản có hiệu lực sớm hơn.

## 7. Nhận SSO OIDC cho nhiều tổ chức: phác thảo

Mỗi tổ chức có một cấu hình, nạp theo `tenantId`. `state` gắn callback với đúng tổ chức đã bắt đầu flow, không lấy tổ chức từ query do client gửi lên ở bước callback.

```ts
type SsoConnection = {
  tenantId: string;
  issuer: string;
  clientId: string;
  clientSecretRef: string; // tên secret trong secret manager, không lưu giá trị
  domains: string[]; // chỉ domain đã xác minh
  enforced: boolean; // bắt buộc SSO, tắt đăng nhập mật khẩu
};

@Get('sso/start')
async start(@Query('email') email: string, @Session() session: SessionData, @Res() res: Response) {
  const connection = await this.sso.findByVerifiedDomain(email.split('@')[1]?.toLowerCase());
  if (!connection) throw new NotFoundException();

  const { url, state, nonce, codeVerifier } = await this.sso.buildAuthorization(connection);
  session.sso = { tenantId: connection.tenantId, state, nonce, codeVerifier };
  res.redirect(url.href);
}

@Get('sso/callback')
async callback(@Req() req: Request) {
  const flow = req.session.sso;
  if (!flow) throw new UnauthorizedException();
  delete req.session.sso; // dùng một lần

  const claims = await this.sso.exchange(flow, req); // kiểm state, nonce, issuer, aud
  const user = await this.users.findOrProvision(flow.tenantId, claims.iss, claims.sub);
  // tạo session mới cho app
}
```

Những điểm hay bị bỏ sót:

- **Enforce SSO**: khi tổ chức bật bắt buộc, phải chặn cả đăng nhập mật khẩu, đặt lại mật khẩu và API key cá nhân nếu chính sách yêu cầu.
- **Tài khoản break-glass**: giữ một quản trị viên đăng nhập được khi IdP hỏng, bảo vệ bằng passkey và cảnh báo mỗi lần dùng.
- **Thời hạn session**: session của app không nên sống quá lâu so với chính sách ở IdP, vì khoá tài khoản ở IdP không tự huỷ session đang mở.
- **Xoay chứng chỉ SAML**: cho phép hai chứng chỉ cùng hiệu lực để đổi không gián đoạn.

Debug khi đăng nhập hỏng: ghi log `tenantId`, `issuer`, request ID và **kiểm tra nào thất bại** (audience, thời hạn, chữ ký), không ghi nguyên token hay assertion. Lỗi thời hạn xuất hiện đồng loạt thường do đồng hồ server lệch; lỗi chữ ký đồng loạt ở một tổ chức thường do IdP vừa đổi khoá.

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Liên kết tài khoản theo email | Theo `issuer + sub` |
| Tin mọi issuer có JWKS hợp lệ | Allowlist issuer theo tổ chức |
| Chỉ JIT, không deprovision | SCIM |
| Tự viết parser SAML | Thư viện hoặc dịch vụ |

## 9. Câu hỏi phỏng vấn

> [!question]- SSO hoạt động thế nào giữa hai domain khác nhau?
> Cả hai app redirect trình duyệt tới IdP. IdP có cookie session của riêng nó nên lần thứ hai không hỏi lại mật khẩu, rồi trả code hoặc assertion về từng app.

> [!question]- Đăng xuất khỏi mọi app làm sao?
> Back-channel logout cộng session phía server ở mỗi app, access token ngắn hạn, và thu hồi refresh token ở IdP.

## Tham khảo

- [OpenID Connect specifications](https://openid.net/developers/specs/)
- [SAML 2.0 specifications (OASIS)](https://docs.oasis-open.org/security/saml/v2.0/)
- [OWASP SAML Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/SAML_Security_Cheat_Sheet.html)
- [RFC 7644, SCIM Protocol](https://www.rfc-editor.org/rfc/rfc7644)

---

← [OAuth 2.x và OpenID Connect](07-oauth2-and-openid-connect.md) · [MFA: TOTP, mã dự phòng và các yếu tố thứ hai](09-mfa.md) →
