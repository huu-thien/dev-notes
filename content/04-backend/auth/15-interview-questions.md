---
title: "Câu hỏi phỏng vấn Authentication và Security"
status: done
---

# Câu hỏi phỏng vấn Authentication và Security

> [!summary] Tóm tắt
> Câu trả lời tốt thường đi theo: **định nghĩa → cơ chế → đánh đổi → cách bạn triển khai**. Đừng chỉ nói "dùng JWT": hãy nói lưu ở đâu, hết hạn bao lâu, thu hồi thế nào.

## Mục lục

- [1. Cơ bản](#1-cơ-bản)
- [2. Session, JWT, token](#2-session-jwt-token)
- [3. Tấn công và phòng thủ](#3-tấn-công-và-phòng-thủ)
- [4. OAuth, SSO, MFA](#4-oauth-sso-mfa)
- [5. Thiết kế hệ thống](#5-thiết-kế-hệ-thống)
- [6. Câu hỏi đào sâu](#6-câu-hỏi-đào-sâu)
- [7. Bài tập tìm lỗi](#7-bài-tập-tìm-lỗi)

## 1. Cơ bản

> [!question]- Authentication và authorization?
> Xác minh danh tính (`401`) và quyết định quyền (`403`). [Chi tiết](01-authentication.md).

> [!question]- Token based authentication hoạt động ra sao?
> Đăng nhập, server verify mật khẩu với hash, phát token. Client gửi token ở mỗi request, server kiểm chữ ký hoặc tra store rồi mới xử lý.

> [!question]- Vì sao không lưu mật khẩu bằng SHA-256?
> Quá nhanh, dò offline dễ. Dùng Argon2id/scrypt với salt. [Chi tiết](02-password-hashing.md).

> [!question]- Hash, encrypt, encode khác nhau thế nào?
> Encode đổi biểu diễn, ai cũng đảo được. Encrypt đảo được khi có key. Hash một chiều.

## 2. Session, JWT, token

> [!question]- Session hay JWT?
> Một web app và cần thu hồi ngay: session. Nhiều service verify độc lập: JWT ngắn hạn kèm refresh token. [So sánh](03-sessions-and-cookies.md#7-session-so-với-jwt).

> [!question]- JWT gồm gì, payload có bí mật không?
> Header, payload, signature. Payload chỉ base64url, ai cũng đọc được.

> [!question]- Access token và refresh token?
> Ngắn hạn cho API, dài hạn chỉ để lấy access token mới, lưu hash ở server, rotation. [Chi tiết](05-access-and-refresh-tokens.md).

> [!question]- Làm sao logout ngay với JWT?
> Thu hồi refresh token, access token chờ hết hạn. Lý do: API verify JWT bằng chữ ký mà không hỏi ai, nên không biết token đã bị thu hồi. Cần hiệu lực ngay thì mỗi request phải kiểm session ID hoặc denylist, nghĩa là chấp nhận có trạng thái.

> [!question]- Nhiều request cùng hết hạn token?
> Single-flight: một promise refresh dùng chung, xoá trong `finally`, retry một lần.

> [!question]- Lưu token ở đâu trên web?
> Cookie `HttpOnly` và BFF: JavaScript không đọc được cookie, token nằm ở server. Đổi lại phải chống CSRF. [Chi tiết](06-token-storage-csrf-xss.md).

## 3. Tấn công và phòng thủ

> [!question]- CSRF là gì, chống thế nào?
> Trang khác khiến trình duyệt gửi request kèm cookie. Kiểm `Sec-Fetch-Site`/`Origin` hoặc CSRF token, `SameSite`, không đổi dữ liệu bằng GET.

> [!question]- CORS có bảo vệ API không?
> Không. Nó chỉ quyết định script trên trình duyệt có được đọc response cross-origin.

> [!question]- XSS ảnh hưởng gì tới authentication?
> Đọc được token trong storage, hoặc thao tác thay user dù cookie `HttpOnly`.

> [!question]- Session fixation?
> Kẻ tấn công cài sẵn session ID. Cấp ID mới sau đăng nhập.

> [!question]- SQL injection chống thế nào?
> Tham số hoá truy vấn, allowlist cho tên cột.

> [!question]- BOLA/IDOR?
> Đổi ID để đọc dữ liệu người khác. Kiểm sở hữu trong truy vấn. [Chi tiết](12-authorization.md#5-bola--idor-lỗi-phổ-biến-nhất).

## 4. OAuth, SSO, MFA

> [!question]- OAuth có phải đăng nhập không?
> Không, là uỷ quyền: access token cho biết được gọi API nào, không nói cho client ai vừa đăng nhập. Đăng nhập là OIDC với ID token có `aud` là chính client.

> [!question]- Kể authorization code + PKCE.
> Client tạo verifier, gửi challenge khi authorize, nhận code, đổi code kèm verifier. [Sơ đồ](07-oauth2-and-openid-connect.md#4-authorization-code--pkce).

> [!question]- OAuth 2.1 đã phát hành chưa?
> Chưa: đến 12/2026 vẫn là Internet-Draft (-18). Nên theo RFC 9700 ngay từ bây giờ.

> [!question]- SSO là gì?
> Một session ở IdP, nhiều app tin IdP qua OIDC hoặc SAML. Mỗi app vẫn giữ session riêng, nên đăng xuất và khoá tài khoản không tự lan sang. [Chi tiết](08-sso.md).

> [!question]- Response SAML phải kiểm những gì?
> Chữ ký bằng chứng chỉ đã cấu hình, `Issuer`, `Audience`, `Recipient`, thời hạn, `InResponseTo`, và assertion `ID` chưa từng dùng. Chỉ đọc dữ liệu từ phần tử vừa được verify để tránh signature wrapping.

> [!question]- TOTP tính thế nào?
> `HMAC-SHA1(secret, floor(time/30))`, lấy 4 bit cuối làm offset, đọc 4 byte từ đó, bỏ bit dấu, lấy dư cho 10⁶. Server chấp nhận lệch ±1 step và lưu step đã dùng.

> [!question]- Đã có rate limit 5 lần mỗi phút, mã 6 số còn đoán được không?
> Còn. Mỗi lúc có 3 mã hợp lệ, thử liên tục một ngày (7 200 lần) có khoảng 2% cơ hội trúng. Cần thêm trần số lần sai liên tiếp theo tài khoản. [Chi tiết](09-mfa.md).

> [!question]- Vì sao trang phishing lấy được OTP mà không lấy được passkey?
> OTP là chuỗi nạn nhân gõ được vào bất cứ đâu rồi bị chuyển tiếp. Passkey bị trình duyệt giới hạn theo `rpID`, và `origin` nằm trong dữ liệu được ký. [Chi tiết](10-passkeys-webauthn.md).

> [!question]- Passkey khác mật khẩu?
> Key pair bất đối xứng gắn với domain: server không giữ bí mật, chống phishing.

> [!question]- RBAC, ABAC, ReBAC chọn thế nào?
> Theo dữ liệu cần để quyết định: chỉ chức danh thì RBAC; điều kiện trên thuộc tính (tenant, trạng thái, hạn mức) thì ABAC; quyền lan theo quan hệ (folder, team, chia sẻ riêng) thì ReBAC. Thường kết hợp. [Chi tiết](12-authorization.md).

## 5. Thiết kế hệ thống

> [!question]- Thiết kế đăng nhập cho web và mobile dùng chung API.
> Web: BFF hoặc cookie session cộng chống CSRF. Mobile: authorization code + PKCE qua trình duyệt hệ thống, refresh token trong Keychain/Keystore, rotation. API verify access token theo `iss`, `aud`, `exp`. Thêm rate limit, MFA, audit log, quản lý thiết bị.

> [!question]- Microservice xác thực với nhau thế nào?
> Workload identity hoặc client credentials, mTLS qua mesh. Ngữ cảnh người dùng truyền bằng token có audience đúng (token exchange). Gateway kiểm thô, service vẫn kiểm quyền.

> [!question]- Đổi mật khẩu database không downtime?
> Dùng hai user: cấp mật khẩu mới cho user đang rảnh, chuyển app sang, chờ connection cũ đóng, rồi mới vô hiệu user cũ. [Chi tiết](14-secrets-management.md).

> [!question]- Khách hàng yêu cầu SSO, cần làm gì ngoài đăng nhập?
> Cấu hình IdP theo tenant, xác minh domain, định danh theo `issuer + sub`, deprovision qua SCIM, chính sách bắt buộc SSO và tài khoản break-glass.

> [!question]- Phát hiện tài khoản bị tấn công?
> Log đăng nhập thất bại, reuse refresh token, đăng nhập bất thường; [cảnh báo](../logging/08-alerting-and-health-checks.md) theo ngưỡng.

## 6. Câu hỏi đào sâu

> [!question]- Argon2id khác Argon2i và Argon2d?
> Argon2d mạnh trước GPU nhưng có rủi ro side-channel, Argon2i chống side-channel tốt hơn, Argon2id kết hợp cả hai và là lựa chọn mặc định.

> [!question]- `aud` và `iss` để làm gì?
> `iss` xác định ai phát token, `aud` xác định token dành cho ai. Thiếu kiểm tra thì token của dịch vụ này dùng được ở dịch vụ khác.

> [!question]- Vì sao dùng `timingSafeEqual`?
> So chuỗi thường dừng ở byte khác đầu tiên, thời gian phản hồi có thể lộ thông tin về giá trị bí mật.

> [!question]- SameSite=Strict có đủ chống CSRF?
> Không hoàn toàn: subdomain cùng site vẫn gửi được cookie, và Strict ảnh hưởng trải nghiệm khi đi từ link ngoài vào.

> [!question]- Người dùng đổi quyền, JWT cũ vẫn còn quyền cũ?
> Đúng, đến khi hết hạn. Giảm TTL, hoặc kiểm quyền từ database/cache cho thao tác nhạy cảm.

> [!question]- Rate limit đăng nhập theo gì?
> Theo cả IP, tài khoản và tổng thể; tăng độ trễ luỹ tiến để không biến khoá tài khoản thành công cụ quấy phá.

> [!question]- Token trong URL của email magic link có ổn không?
> Chấp nhận được nếu dùng một lần, sống ngắn, lưu hash, và chỉ đăng nhập sau một thao tác POST để công cụ quét link không tiêu thụ mất.

## 7. Bài tập tìm lỗi

```ts
const user = await this.users.findByEmail(dto.email);
if (!user) throw new NotFoundException('Email not found');
if (user.password !== dto.password) throw new BadRequestException('Wrong password');
return { token: this.jwt.sign({ ...user }) };
```

> [!question]- Có bao nhiêu lỗi?
> Lộ email tồn tại qua hai thông báo khác nhau, lưu và so mật khẩu thô, nhét toàn bộ user (cả mật khẩu) vào payload đọc được, không rate limit, chưa rõ token có hạn hay không, mã lỗi nên là `401` chung.

```ts
refreshPromise = refreshPromise ?? refresh();
const token = await refreshPromise;
```

> [!question]- Thiếu gì?
> Không đặt lại `refreshPromise = null` khi xong, nên lần hết hạn sau nhận lại token cũ.

## Tham khảo

- [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/)

---

← [Quản lý secrets](14-secrets-management.md)
