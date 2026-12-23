---
title: "SSO: đăng nhập một lần, SAML, OIDC và SCIM"
status: done
---

# SSO: đăng nhập một lần

> [!summary] Tóm tắt 30 giây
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

"Một lần" đến từ **session ở IdP**, không phải cookie dùng chung giữa các app.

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

Khi buộc phải nhận SAML: **dùng thư viện được bảo trì** hoặc dịch vụ trung gian. Xử lý chữ ký XML rất dễ sai (signature wrapping). Phải kiểm chữ ký, `Audience`, thời hạn, `InResponseTo`, và chống phát lại assertion.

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
| Local logout | Xoá session của app này | Chắc chắn, nhưng IdP còn phiên |
| [RP-Initiated Logout](https://openid.net/specs/openid-connect-rpinitiated-1_0.html) | Chuyển tới `end_session_endpoint` của IdP | Kết thúc phiên IdP |
| [Back-Channel Logout](https://openid.net/specs/openid-connect-backchannel-1_0.html) | IdP gọi server-to-server tới từng app kèm logout token | Tốt nhất |
| Front-Channel Logout | Iframe ở trình duyệt | Kém do chặn cookie third-party |

Back-channel logout yêu cầu app tìm và huỷ được session theo `sid`/`sub`, nên cần session phía server. Với access token JWT đã phát, chỉ thời hạn ngắn mới giới hạn được.

## 5. Provisioning với SCIM

[SCIM 2.0](https://www.rfc-editor.org/rfc/rfc7644) là REST API chuẩn để IdP đẩy user và group sang app:

```http
POST  /scim/v2/Users          # tạo
PATCH /scim/v2/Users/{id}     # cập nhật, ví dụ active = false
```

Không có SCIM, nhân viên nghỉ việc vẫn giữ tài khoản và phiên đang mở trong app. **Just-in-time provisioning** (tạo user ở lần đăng nhập đầu) giải quyết việc tạo, không giải quyết việc khoá. Khi nhận `active: false`, phải thu hồi session, refresh token và API key.

## 6. Ưu và nhược

| Ưu | Nhược |
|---|---|
| Ít mật khẩu, chính sách MFA tập trung | IdP là điểm lỗi tập trung |
| Khoá một chỗ | Chiếm được tài khoản IdP là chiếm tất cả |
| Audit tập trung | Đăng xuất toàn cục khó |

## 7. Nhận SSO OIDC cho nhiều tổ chức: phác thảo

Mỗi tổ chức có một cấu hình, nạp theo `tenantId`. `state` gắn callback với đúng tổ chức đã bắt đầu luồng, không lấy tổ chức từ query do client gửi lên ở bước callback.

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
- **Thời hạn phiên**: phiên của app không nên sống quá lâu so với chính sách ở IdP, vì khoá tài khoản ở IdP không tự huỷ phiên đang mở.
- **Xoay chứng chỉ SAML**: cho phép hai chứng chỉ cùng hiệu lực để đổi không gián đoạn.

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
- [OWASP SAML Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/SAML_Security_Cheat_Sheet.html)
- [RFC 7644, SCIM Protocol](https://www.rfc-editor.org/rfc/rfc7644)

---

← [OAuth 2.x và OpenID Connect](07-oauth2-and-openid-connect.md) · [MFA: TOTP, mã dự phòng và các yếu tố thứ hai](09-mfa.md) →
