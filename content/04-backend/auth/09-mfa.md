---
title: "MFA: TOTP, mã dự phòng và các yếu tố thứ hai"
status: done
---

# MFA: xác thực đa yếu tố

> [!summary] Tóm tắt 30 giây
> - MFA yêu cầu ≥ 2 yếu tố **khác loại**, nên lộ mật khẩu chưa đủ để vào.
> - Độ mạnh: **passkey / security key** (chống phishing) > TOTP, push có number matching > SMS. Email không được NIST chấp nhận làm yếu tố out-of-band.
> - **TOTP** = HMAC(secret, số khoảng 30 giây), lấy 6 chữ số.
> - Phải có **recovery code**, rate limit, và chặn dùng lại mã.

## Mục lục

- [1. So sánh các phương thức](#1-so-sánh-các-phương-thức)
- [2. Luồng đăng nhập](#2-luồng-đăng-nhập)
- [3. TOTP](#3-totp)
- [4. Recovery code](#4-recovery-code)
- [5. Điểm yếu thường nằm ở đâu](#5-điểm-yếu-thường-nằm-ở-đâu)
- [6. Endpoint xác minh trong NestJS](#6-endpoint-xác-minh-trong-nestjs)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. So sánh các phương thức

| Phương thức | Chống phishing | Rủi ro chính |
|---|---|---|
| Passkey, security key ([WebAuthn](10-passkeys-webauthn.md)) | ✅ | Mất thiết bị (cần phương án khôi phục) |
| TOTP | ❌ | Bị lừa nhập mã vào trang giả, secret bị lộ |
| Push | ❌ | **MFA fatigue**: spam thông báo đến khi user bấm đồng ý |
| SMS / gọi điện | ❌ | SIM swap, chặn tin. NIST xếp vào loại **restricted** |
| Email OTP | ❌ | Email bị chiếm; NIST SP 800-63B-4 không cho dùng |

"Phishing-resistant" nghĩa là bằng chứng **gắn với domain**: trang giả không thể lấy nó đem dùng cho trang thật. Mã gõ tay thì chuyển tiếp được.

## 2. Luồng đăng nhập

```mermaid
stateDiagram-v2
    [*] --> Anonymous
    Anonymous --> PendingMFA: mật khẩu đúng
    Anonymous --> Anonymous: sai
    PendingMFA --> Authenticated: mã đúng
    PendingMFA --> Anonymous: quá số lần thử hoặc hết hạn
    Authenticated --> [*]: logout
```

Trạng thái **PendingMFA** chỉ được gọi endpoint xác minh. Lỗi phổ biến là phát access token đầy đủ ngay sau mật khẩu rồi để frontend quyết định có hỏi mã hay không.

## 3. TOTP

[RFC 4226 (HOTP)](https://www.rfc-editor.org/rfc/rfc4226) và [RFC 6238 (TOTP)](https://www.rfc-editor.org/rfc/rfc6238): server và app authenticator chia sẻ một secret. Cả hai tính `HMAC(secret, floor(unixTime / 30))`, cắt 4 byte theo offset động rồi lấy dư để được 6 số.

```ts
// chạy: node totp.ts
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

function hotp(secret: Buffer, counter: number, digits = 6): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', secret).update(message).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

const step = (seconds: number) => Math.floor(seconds / 30);

// Trả về time step đã khớp, hoặc null. lastUsed chặn dùng lại mã.
function verifyTotp(secret: Buffer, code: string, seconds: number, lastUsed = -1): number | null {
  const now = step(seconds);
  for (const s of [now - 1, now, now + 1]) { // chấp nhận lệch đồng hồ ±30s
    const expected = hotp(secret, s);
    if (s > lastUsed && code.length === 6 && timingSafeEqual(Buffer.from(code), Buffer.from(expected))) {
      return s;
    }
  }
  return null;
}

// Test vector của RFC 6238 (SHA-1, 8 chữ số)
const rfcSecret = Buffer.from('12345678901234567890');
console.log(hotp(rfcSecret, step(59), 8)); // 94287082
console.log(hotp(rfcSecret, step(1111111109), 8)); // 07081804

const secret = randomBytes(20);
const t = 1_800_000_000;
const code = hotp(secret, step(t));
const used = verifyTotp(secret, code, t);
console.log(used === step(t)); // true
console.log(verifyTotp(secret, code, t, used!)); // null
console.log(verifyTotp(secret, code, t + 30) !== null); // true
console.log(verifyTotp(secret, code, t + 90)); // null
```

Chuỗi để tạo QR khi đăng ký (secret mã hoá **base32**):

```txt
otpauth://totp/Example:user@example.com?secret=<BASE32>&issuer=Example
```

Trong code thật có thể dùng `otplib` (13.x).

**Đăng ký đúng cách**:

1. Yêu cầu xác thực lại (mật khẩu).
2. Sinh secret, hiện QR, lưu ở trạng thái **chưa kích hoạt**.
3. User nhập một mã đúng thì mới kích hoạt.
4. Phát recovery code.
5. Cấp session mới, thông báo qua email.

Secret TOTP phải **mã hoá** khi lưu (server cần đọc lại nên không hash được), khoá để ở KMS.

## 4. Recovery code

```ts
// chạy: node recovery.ts
import { createHash, randomBytes } from 'node:crypto';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const codes = Array.from({ length: 10 }, () => randomBytes(10).toString('hex')); // 80 bit mỗi mã
const stored = new Set(codes.map(sha)); // chỉ lưu hash

const use = (code: string) => stored.delete(sha(code.trim().toLowerCase())); // xoá = dùng một lần

console.log(use(codes[0])); // true
console.log(use(codes[0])); // false
console.log(stored.size); // 9
```

Hash nhanh chấp nhận được vì mã có entropy cao. Mã ngắn hơn thì phải dùng hàm băm chậm.

## 5. Điểm yếu thường nằm ở đâu

| Điểm yếu | Cách xử lý |
|---|---|
| Đoán 6 số | Giới hạn số lần thử theo tài khoản, không reset khi gửi mã mới |
| Tắt MFA quá dễ | Bắt xác thực lại bằng chính MFA, gửi thông báo |
| Khôi phục qua email đơn giản | Đây là đường vòng làm MFA vô nghĩa: cần quy trình mạnh tương đương |
| "Nhớ thiết bị này" | Token riêng, có hạn, thu hồi được |
| Push spam | Number matching, giới hạn số push |
| Đăng nhập OAuth/API cũ bỏ qua MFA | Áp chính sách ở mọi đường vào |

**Step-up authentication**: đã đăng nhập nhưng làm thao tác nhạy cảm (đổi email, chuyển tiền) thì yêu cầu xác thực lại. OIDC dùng `acr_values`, `max_age` và claim `amr`/`auth_time`. `@nestjs/authentication` có `@Authenticate({ mfa: true })`.

## 6. Endpoint xác minh trong NestJS

Bước hai nhận một phiên **đang chờ**, không nhận `userId` từ body.

```ts
@Public()
@Post('mfa/verify')
@Throttle({ default: { limit: 5, ttl: seconds(60) } })
async verifyMfa(@Body() dto: MfaDto, @Req() req: Request) {
  const pending = req.session.pendingMfa; // đặt sau khi mật khẩu đúng
  if (!pending || pending.expiresAt < Date.now()) throw new UnauthorizedException();

  const user = await this.users.getForMfa(pending.userId);
  const secret = this.crypto.open(user.totpSecretEncrypted);
  const step = verifyTotp(secret, dto.code, Math.floor(Date.now() / 1000), user.lastTotpStep);

  // cập nhật có điều kiện để hai request song song không cùng dùng một mã
  if (step === null || !(await this.users.claimTotpStep(user.id, step))) {
    await this.users.countMfaFailure(user.id);
    throw new UnauthorizedException('Invalid code');
  }

  await promisify(req.session.regenerate.bind(req.session))();
  req.session.userId = user.id;
  req.session.mfaAt = Date.now(); // dùng cho step-up
}
```

`claimTotpStep` là câu `UPDATE ... SET last_totp_step = ? WHERE id = ? AND last_totp_step < ?`. Rate limit theo IP của throttler chưa đủ, nên đếm lỗi theo tài khoản.

## 7. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Kiểm MFA ở frontend | Server giữ trạng thái pending |
| Mã dùng lại được trong cửa sổ 90 giây | Lưu time step đã dùng |
| Log mã OTP | Redact |
| Không có đường khôi phục | Recovery code, nhiều phương thức |

## 8. Câu hỏi phỏng vấn

> [!question]- TOTP hoạt động offline bằng cách nào?
> Hai bên có chung secret và đồng hồ, tự tính cùng một HMAC theo khoảng 30 giây, không cần liên lạc.

> [!question]- Vì sao passkey tốt hơn OTP?
> OTP có thể bị trang giả thu và chuyển tiếp ngay. Passkey ký challenge kèm origin, credential gắn với RP ID nên không dùng được ở domain khác.

## Tham khảo

- [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html)
- [OWASP MFA Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html)
- [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238)

---

← [SSO: đăng nhập một lần, SAML, OIDC và SCIM](08-sso.md) · [Passkey và WebAuthn](10-passkeys-webauthn.md) →
