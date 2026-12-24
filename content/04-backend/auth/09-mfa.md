---
title: "MFA: TOTP, mã dự phòng và các yếu tố thứ hai"
status: done
---

# MFA: xác thực đa yếu tố

> [!summary] Tóm tắt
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

Ba loại yếu tố: thứ bạn **biết** (mật khẩu, PIN), thứ bạn **có** (điện thoại, security key), thứ bạn **là** (vân tay, khuôn mặt). "Khác loại" là điều kiện quan trọng: mật khẩu cộng câu hỏi bí mật đều là thứ bạn biết, cùng bị lấy bởi một trang phishing hay một lần lộ database, nên gần như không tăng gì.

| Phương thức | Chống phishing | Rủi ro chính |
|---|---|---|
| Passkey, security key ([WebAuthn](10-passkeys-webauthn.md)) | ✅ | Mất thiết bị (cần phương án khôi phục) |
| TOTP | ❌ | Bị lừa nhập mã vào trang giả, secret bị lộ |
| Push | ❌ | **MFA fatigue**: spam thông báo đến khi user bấm đồng ý |
| SMS / gọi điện | ❌ | SIM swap, chặn tin. NIST xếp vào loại **restricted** |
| Email OTP | ❌ | Email bị chiếm; NIST SP 800-63B-4 không cho dùng |

"Phishing-resistant" nghĩa là bằng chứng **gắn với domain**: trang giả không thể lấy nó đem dùng cho trang thật. Mã gõ tay thì chuyển tiếp được. Kịch bản **adversary-in-the-middle** diễn ra như sau: nạn nhân mở trang giả, trang giả chuyển tiếp mật khẩu sang trang thật, trang thật đòi mã, trang giả hỏi nạn nhân mã đó và gửi tiếp ngay trong vài giây, rồi giữ **session cookie** mà trang thật trả về. Mã đúng, còn hạn, dùng đúng một lần, và vẫn mất tài khoản.

**Number matching** (màn hình đăng nhập hiện một số, user phải gõ đúng số đó vào app) chữa MFA fatigue, vì kẻ tấn công tự khởi tạo đăng nhập thì user không biết số. Nó không chữa được trang giả: trang giả chỉ cần hiển thị lại con số.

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

Trạng thái **PendingMFA** chỉ được gọi endpoint xác minh. Lỗi phổ biến là phát access token đầy đủ ngay sau mật khẩu rồi để frontend quyết định có hỏi mã hay không: kẻ có mật khẩu chỉ cần bỏ qua màn hình nhập mã và gọi thẳng API. PendingMFA nên lưu `userId`, thời điểm hết hạn vài phút, và không được guard thông thường coi là đã đăng nhập.

## 3. TOTP

[RFC 4226 (HOTP)](https://www.rfc-editor.org/rfc/rfc4226) và [RFC 6238 (TOTP)](https://www.rfc-editor.org/rfc/rfc6238): server và app authenticator chia sẻ một secret. Cả hai tính `HMAC(secret, floor(unixTime / 30))`, cắt 4 byte theo offset động rồi lấy dư để được 6 số. Mã đổi theo thời gian mà không cần liên lạc, vì đầu vào thay đổi duy nhất là đồng hồ.

### Tính từng bước

Dùng secret của test vector trong RFC (chuỗi ASCII `12345678901234567890`, 20 byte) tại `unixTime = 59`:

| Bước | Phép tính | Kết quả |
|---|---|---|
| 1. Time step | `floor(59 / 30)` | `1` |
| 2. Đóng gói counter | 8 byte big-endian | `00 00 00 00 00 00 00 01` |
| 3. HMAC-SHA1 | `HMAC(secret, counter)`, 20 byte | `75a48a19d4cbe100644e8ac1397eea747a2d33ab` |
| 4. Offset | 4 bit thấp của byte cuối `0xab` | `0xb` = 11 |
| 5. Lấy 4 byte từ vị trí 11 | byte 11 đến 14 | `c1 39 7e ea` |
| 6. Xoá bit cao nhất | `0xc1397eea & 0x7fffffff` | `0x41397eea` = 1094287082 |
| 7. Lấy 6 chữ số cuối | `1094287082 % 1_000_000` | `287082` |

Offset lấy từ chính HMAC (**dynamic truncation**) nên 4 byte được chọn thay đổi theo mỗi counter. Bước 6 bỏ bit dấu để mọi ngôn ngữ đọc ra cùng một số dương.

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
console.log(createHmac('sha1', rfcSecret).update(Buffer.from('0000000000000001', 'hex')).digest('hex'));
// 75a48a19d4cbe100644e8ac1397eea747a2d33ab
console.log(hotp(rfcSecret, step(59))); // 287082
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

### Đăng ký

Chuỗi để tạo QR (secret mã hoá **base32**):

```txt
otpauth://totp/Example:user@example.com?secret=<BASE32>&issuer=Example
```

Ảnh QR chứa nguyên secret, nên phải tạo QR ở server hoặc trình duyệt của mình, không gửi chuỗi này cho một dịch vụ tạo QR bên ngoài. Trong code thật có thể dùng `otplib` (13.x).

**Đăng ký đúng cách**:

1. Yêu cầu xác thực lại (mật khẩu).
2. Sinh secret, hiện QR, lưu ở trạng thái **chưa kích hoạt**.
3. User nhập một mã đúng thì mới kích hoạt.
4. Phát recovery code.
5. Cấp session mới, thông báo qua email.

Bước 3 tồn tại vì nếu kích hoạt ngay, user quét QR hỏng (hoặc đóng trang) sẽ bị khoá ngoài tài khoản của chính mình.

Secret TOTP phải **mã hoá** khi lưu (server cần đọc lại nên không hash được), key để ở KMS. Đây là khác biệt so với passkey: database lộ cùng key giải mã thì kẻ tấn công tự sinh được mã hợp lệ mãi mãi.

### Khi mã đúng mà vẫn bị từ chối

Gần như luôn do đồng hồ. Kiểm NTP của server trước, rồi tới giờ trên điện thoại. Nới cửa sổ từ ±1 lên nhiều step che được lỗi nhưng tăng số mã hợp lệ cùng lúc, tức tăng xác suất đoán trúng.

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

Hash nhanh chấp nhận được vì mã có entropy cao: thử hết không gian 80 bit là bất khả thi dù mỗi lần thử rất rẻ. Mã ngắn hơn thì phải dùng hàm băm chậm. Trong database, việc "xoá" phải là một câu `DELETE` (hoặc `UPDATE ... WHERE used_at IS NULL`) và kiểm số dòng bị ảnh hưởng, để hai request song song không cùng dùng được một mã. Cho user sinh bộ mới (bộ cũ mất hiệu lực) và báo khi sắp hết.

## 5. Điểm yếu thường nằm ở đâu

### Đoán 6 số dễ hơn tưởng

Cửa sổ ±1 step nghĩa là mỗi lúc có 3 mã hợp lệ trong 1 000 000, xác suất trúng một lần thử khoảng 3/10⁶. Giới hạn 5 lần mỗi phút nghe chặt, nhưng kẻ đã có mật khẩu thử suốt ngày được 7 200 lần, xác suất trúng trong ngày là `1 - (1 - 3/10⁶)^7200 ≈ 2,1%`, và tăng tiếp nếu kéo dài nhiều ngày. Vì vậy ngoài rate limit theo phút phải đếm **tổng số lần sai liên tiếp theo tài khoản** rồi khoá yếu tố đó; NIST SP 800-63B-4 đặt trần không quá 100 lần, thực tế nên thấp hơn nhiều và cảnh báo cho chủ tài khoản.

| Điểm yếu | Cách xử lý |
|---|---|
| Đoán 6 số | Giới hạn số lần thử theo tài khoản, không reset khi gửi mã mới |
| Tắt MFA quá dễ | Bắt xác thực lại bằng chính MFA, gửi thông báo |
| Khôi phục qua email đơn giản | Đây là đường vòng làm MFA vô nghĩa: cần quy trình mạnh tương đương |
| "Nhớ thiết bị này" | Token riêng, có hạn, thu hồi được |
| Push spam | Number matching, giới hạn số push |
| Đăng nhập OAuth/API cũ bỏ qua MFA | Áp chính sách ở mọi đường vào |

**Step-up authentication**: đã đăng nhập nhưng làm thao tác nhạy cảm (đổi email, chuyển tiền) thì yêu cầu xác thực lại. Lý do: session cookie bị lấy trộm vẫn mang dấu "đã qua MFA". Với OIDC, app gửi `acr_values` hoặc `max_age` và **kiểm lại** claim `acr`/`amr`/`auth_time` trong ID token, vì tham số trong request có thể bị sửa. `@nestjs/authentication` có `@Authenticate({ mfa: true })`.

## 6. Endpoint xác minh trong NestJS

Bước hai nhận một session **đang chờ**, không nhận `userId` từ body.

```ts
@Public()
@Post('mfa/verify')
@Throttle({ default: { limit: 5, ttl: seconds(60) } })
async verifyMfa(@Body() dto: MfaDto, @Req() req: Request) {
  const pending = req.session.pendingMfa; // đặt sau khi mật khẩu đúng
  if (!pending || pending.expiresAt < Date.now()) throw new UnauthorizedException();

  const user = await this.users.getForMfa(pending.userId);
  if (user.mfaLockedAt) throw new UnauthorizedException();
  const secret = this.crypto.open(user.totpSecretEncrypted);
  const step = verifyTotp(secret, dto.code, Math.floor(Date.now() / 1000), user.lastTotpStep);

  // cập nhật có điều kiện để hai request song song không cùng dùng một mã
  if (step === null || !(await this.users.claimTotpStep(user.id, step))) {
    await this.users.countMfaFailure(user.id); // đủ ngưỡng thì đặt mfaLockedAt
    throw new UnauthorizedException('Invalid code');
  }

  await this.users.resetMfaFailures(user.id);
  await promisify(req.session.regenerate.bind(req.session))();
  req.session.userId = user.id;
  req.session.mfaAt = Date.now(); // dùng cho step-up
}
```

`claimTotpStep` là câu `UPDATE ... SET last_totp_step = ? WHERE id = ? AND last_totp_step < ?` (cột này khởi tạo bằng 0, không để `NULL`, vì so sánh với `NULL` không bao giờ đúng). Hai request cùng mã đến đồng thời đều qua được `verifyTotp`, nhưng chỉ một câu `UPDATE` sửa được dòng. Rate limit theo IP của throttler chưa đủ, nên đếm lỗi theo tài khoản. `regenerate` cấp session ID mới để chặn session fixation.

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
