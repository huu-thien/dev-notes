---
title: "Passkey và WebAuthn"
status: done
---

# Passkey và WebAuthn

> [!summary] Tóm tắt
> - **Passkey** là credential dùng public key cryptography: private key ở authenticator của user, server chỉ giữ **public key**.
> - Đăng nhập = ký một **challenge** ngẫu nhiên. Database lộ cũng không có gì để đăng nhập.
> - Credential gắn với **RP ID** (domain) nên **chống phishing**.
> - Chuẩn: **WebAuthn Level 3** (W3C Recommendation, 25/8/2026) và CTAP của FIDO.

## Mục lục

- [1. Thuật ngữ](#1-thuật-ngữ)
- [2. Đăng ký](#2-đăng-ký)
- [3. Đăng nhập](#3-đăng-nhập)
- [4. Cơ chế challenge và chữ ký](#4-cơ-chế-challenge-và-chữ-ký)
- [5. Triển khai với SimpleWebAuthn](#5-triển-khai-với-simplewebauthn)
- [6. Quyết định khi thiết kế](#6-quyết-định-khi-thiết-kế)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Thuật ngữ

Mật khẩu và OTP là **shared secret**: người dùng phải gửi chính bí mật (hoặc thứ suy ra từ nó) qua mạng, nên trang giả hứng được và server phải giữ thứ để đối chiếu. Passkey thay bằng key pair bất đối xứng: bí mật không bao giờ rời authenticator, thứ đi qua mạng chỉ là một chữ ký dùng được đúng một lần cho đúng một website.

| Thuật ngữ | Nghĩa |
|---|---|
| **Relying Party (RP)** | Website/app của bạn, xác định bằng `rpID` (domain) |
| **Authenticator** | Nơi giữ private key: Touch ID, Windows Hello, điện thoại, security key, password manager |
| **Ceremony** | Quy trình đăng ký (registration, trả attestation) hoặc xác thực (authentication, trả assertion) |
| **User verification** | Authenticator xác nhận đúng người (PIN, sinh trắc). Dữ liệu sinh trắc **không** rời thiết bị |
| **Discoverable credential** | Authenticator tự biết user nào, cho phép đăng nhập không cần gõ username |
| **Synced passkey** | Đồng bộ qua tài khoản nền tảng hoặc password manager |
| **Device-bound** | Không rời thiết bị (nhiều security key) |

WebAuthn là API giữa website và trình duyệt; CTAP là giao thức giữa trình duyệt/hệ điều hành và authenticator bên ngoài (security key, điện thoại). Theo NIST SP 800-63B-4, synced passkey đạt tối đa **AAL2**; AAL3 cần key không xuất được.

## 2. Đăng ký

```mermaid
sequenceDiagram
    participant A as Authenticator
    participant B as Browser
    participant S as Server
    B->>S: xin options (user đã đăng nhập)
    S->>S: tạo challenge, lưu vào session
    S-->>B: challenge, rp, user, excludeCredentials
    B->>A: navigator.credentials.create
    A->>A: xác nhận user, tạo key pair cho rpID
    A-->>B: public key, credential id
    B->>S: response
    S->>S: kiểm challenge, origin, rpID
    S->>S: lưu credential id, public key, counter
```

Mỗi credential là một key pair **riêng cho một `rpID` và một user**, nên hai website không liên kết được người dùng qua public key. Server lưu tối thiểu:

| Cột | Dùng để |
|---|---|
| `credential_id` (unique) | Tìm đúng public key khi đăng nhập |
| `user_id` | Biết credential của ai |
| `public_key` | Verify chữ ký |
| `counter` | Phát hiện bản sao (mục 6) |
| `transports` | Gợi ý trình duyệt cách liên lạc (USB, NFC, internal...) |
| `device_type`, `backed_up` | Synced hay device-bound, đã sao lưu chưa |

`excludeCredentials` liệt kê credential đã có để một authenticator không đăng ký trùng cho cùng tài khoản. Đăng ký là thời điểm nhạy cảm nhất: ai thêm được passkey thì có đường vào lâu dài, nên phải yêu cầu xác thực lại và gửi thông báo.

## 3. Đăng nhập

```mermaid
sequenceDiagram
    participant A as Authenticator
    participant B as Browser
    participant S as Server
    B->>S: xin options
    S-->>B: challenge, rpId
    B->>A: navigator.credentials.get
    A->>A: xác nhận user, ký bằng private key
    A-->>B: chữ ký, authenticatorData, credential id
    B->>S: response
    S->>S: tìm public key, verify chữ ký, challenge, origin, rpID
    S-->>B: tạo session
```

### Cái gì được ký

Response gồm hai khối dữ liệu và một chữ ký. **`clientDataJSON`** do **trình duyệt** tạo, JavaScript của trang không sửa được nội dung sẽ được ký:

```json
{ "type": "webauthn.get", "challenge": "p3J9…", "origin": "https://example.com", "crossOrigin": false }
```

**`authenticatorData`** do authenticator tạo, dạng binary:

| Byte | Trường | Nội dung |
|---|---|---|
| 0–31 | `rpIdHash` | SHA-256 của `rpID` mà credential thuộc về |
| 32 | `flags` | `UP` user có mặt, `UV` đã xác minh user, `BE` được phép sao lưu, `BS` đang được sao lưu |
| 33–36 | `signCount` | Bộ đếm, big-endian |

Chữ ký tính trên `authenticatorData ‖ SHA-256(clientDataJSON)`. Vì vậy sửa bất cứ chỗ nào (challenge, origin, rpID, cờ) đều làm chữ ký sai.

### Vì sao phishing không thành

Giả sử nạn nhân mở `https://examp1e.com`, trang này lấy challenge thật từ `example.com` và chuyển cho nạn nhân. Có ba lớp chặn:

1. Trình duyệt chỉ cho một trang dùng `rpID` bằng domain của nó hoặc hậu tố domain đăng ký được của nó. `https://login.example.com` dùng được `rpID` `example.com`; `examp1e.com` xin `rpID` `example.com` thì nhận lỗi `SecurityError`.
2. Trang giả xin `rpID` của chính nó thì authenticator **không có credential nào** cho domain đó. Không có gì để người dùng lỡ tay chọn.
3. Kể cả lấy được một chữ ký bằng cách nào đó, `origin` thật nằm trong dữ liệu đã ký và server từ chối.

Khác với OTP, phòng thủ này không phụ thuộc việc người dùng nhìn kỹ thanh địa chỉ. Giới hạn của nó: **XSS trên chính origin thật** vẫn gọi được API và dùng session; session cookie bị lấy sau đăng nhập vẫn dùng được; và nếu tài khoản còn cho đăng nhập bằng mật khẩu + SMS, kẻ tấn công chỉ cần đẩy nạn nhân sang đường đó.

## 4. Cơ chế challenge và chữ ký

**Challenge** là ít nhất 16 byte ngẫu nhiên do server sinh cho từng ceremony. Không có nó, một response bắt được hôm nay phát lại ngày mai vẫn verify đúng. Server lưu challenge gắn với session, và **huỷ khi nhận response**, dù verify thành công hay thất bại.

Mô phỏng rút gọn để hiểu lõi. **Không** phải WebAuthn thật (thiếu CBOR, COSE key, đăng ký, nhiều kiểm tra khác).

```ts
// chạy: node challenge.ts
import { createHash, generateKeyPairSync, sign, verify, randomBytes } from 'node:crypto';

const sha = (data: string | Buffer) => createHash('sha256').update(data).digest();
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }); // ES256

// trình duyệt điền origin, authenticator điền rpIdHash và flags
function assert(challenge: string, origin: string, rpId: string, counter: number) {
  const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin }));
  const authData = Buffer.alloc(37);
  sha(rpId).copy(authData, 0);
  authData[32] = 0x01 | 0x04; // UP | UV
  authData.writeUInt32BE(counter, 33);
  const signature = sign('sha256', Buffer.concat([authData, sha(clientDataJSON)]), privateKey);
  return { clientDataJSON, authData, signature };
}

function serverVerify(r: ReturnType<typeof assert>, expectedChallenge: string): string {
  const signed = Buffer.concat([r.authData, sha(r.clientDataJSON)]);
  if (!verify('sha256', signed, publicKey, r.signature)) return 'bad signature';
  const client = JSON.parse(r.clientDataJSON.toString());
  if (client.type !== 'webauthn.get') return 'wrong type';
  if (client.challenge !== expectedChallenge) return 'stale challenge';
  if (client.origin !== 'https://example.com') return 'wrong origin';
  if (!r.authData.subarray(0, 32).equals(sha('example.com'))) return 'wrong rpId';
  if ((r.authData[32] & 0x04) === 0) return 'user not verified';
  return 'ok';
}

const challenge = randomBytes(32).toString('base64url');
const good = assert(challenge, 'https://example.com', 'example.com', 1);
console.log(serverVerify(good, challenge)); // ok

const phished = assert(challenge, 'https://examp1e.com', 'examp1e.com', 2);
console.log(serverVerify(phished, challenge)); // wrong origin

console.log(serverVerify(good, randomBytes(32).toString('base64url'))); // stale challenge

const forged = Buffer.from(phished.clientDataJSON.toString().replace('examp1e', 'example'));
console.log(serverVerify({ ...phished, clientDataJSON: forged }, challenge)); // bad signature
```

Trường hợp cuối cho thấy vì sao sửa `origin` trên đường đi không có tác dụng: kẻ tấn công không có private key để ký lại.

## 5. Triển khai với SimpleWebAuthn

`@simplewebauthn/server` **14.2.1** ở server, `@simplewebauthn/browser` ở client (bản 14 yêu cầu Node 22 LTS trở lên). Đoạn dưới cần trình duyệt và authenticator nên chưa chạy trong repo.

```ts
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';

const rpID = 'example.com';
const origin = 'https://example.com';

// đăng ký: bước 1
const options = await generateRegistrationOptions({
  rpName: 'Example',
  rpID,
  userName: user.email,
  excludeCredentials: user.passkeys.map((p) => ({ id: p.id, transports: p.transports })),
  authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
});
session.challenge = options.challenge;

// đăng ký: bước 2
const regChallenge = session.challenge;
delete session.challenge; // dùng một lần, kể cả khi verify ném lỗi
const reg = await verifyRegistrationResponse({
  response: body,
  expectedChallenge: regChallenge,
  expectedOrigin: origin,
  expectedRPID: rpID,
});
if (reg.verified && reg.registrationInfo) {
  const { credential, credentialDeviceType, credentialBackedUp } = reg.registrationInfo;
  await passkeys.save({ userId: user.id, ...credential, credentialDeviceType, credentialBackedUp });
}

// đăng nhập: bước 1
const authOptions = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
session.challenge = authOptions.challenge;

// đăng nhập: bước 2
const authChallenge = session.challenge;
delete session.challenge;
const passkey = await passkeys.findById(body.id);
if (!passkey) throw new Error('unknown credential');
const auth = await verifyAuthenticationResponse({
  response: body,
  expectedChallenge: authChallenge,
  expectedOrigin: origin,
  expectedRPID: rpID,
  credential: {
    id: passkey.id,
    publicKey: passkey.publicKey,
    counter: passkey.counter,
    transports: passkey.transports,
  },
});
if (auth.verified) {
  await passkeys.updateCounter(passkey.id, auth.authenticationInfo.newCounter);
  // người được đăng nhập là passkey.userId (chủ credential), không phải username do client gửi
}
```

Đăng nhập không gõ username (discoverable credential) không gửi `allowCredentials`: authenticator tự đưa ra danh sách tài khoản cho `rpID`. Nếu flow của bạn biết user từ trước (yếu tố thứ hai), phải kiểm `passkey.userId` đúng là user đó, nếu không passkey của người khác sẽ qua được bước hai.

```ts
// client
import { startRegistration, startAuthentication } from '@simplewebauthn/browser';

const attestation = await startRegistration({ optionsJSON: options });
const assertion = await startAuthentication({ optionsJSON: authOptions });
```

`@nestjs/authentication` cũng có flow đăng nhập bằng passkey đi qua cùng `SignInService`.

Khi verify thất bại lúc mới triển khai, nguyên nhân hay gặp là `expectedOrigin` thiếu port (`http://localhost:3000` khác `http://localhost`), `rpID` kèm nhầm scheme, hoặc challenge mất vì cookie session không được gửi giữa hai request. WebAuthn chỉ chạy trong secure context (HTTPS, riêng `localhost` được ngoại lệ).

## 6. Quyết định khi thiết kế

| Câu hỏi | Gợi ý |
|---|---|
| Thay mật khẩu hay làm yếu tố thứ hai? | Có user verification thì một passkey đã gồm hai yếu tố |
| Mất hết thiết bị? | Cho đăng ký nhiều passkey, recovery code, quy trình khôi phục đủ mạnh |
| Có cần attestation? | Thường `none`. Chỉ cần khi quy định bắt biết loại thiết bị |
| Autofill? | `mediation: 'conditional'` kèm `autocomplete="username webauthn"` |
| Signature counter | Synced passkey thường trả 0; chỉ nghi ngờ khi counter đang >0 mà không tăng |
| Đổi domain | `rpID` gắn chặt domain; tính trước, xem Related Origin Requests trong Level 3 |

Vài lựa chọn cần hiểu hệ quả:

- **`userVerification: 'preferred'`** chấp nhận cả response không có cờ `UV`, lúc đó passkey chỉ chứng minh "có thiết bị". Muốn tính là hai yếu tố thì đặt `required` và server phải kiểm cờ.
- **Signature counter** dùng để phát hiện authenticator bị sao chép: bản gốc đã lên 41 mà nhận được 30 nghĩa là có hai bản đếm riêng. SimpleWebAuthn ném lỗi trong trường hợp này.
- **Chọn `rpID`**: `example.com` cho phép mọi subdomain dùng chung passkey, đồng thời một subdomain bị chiếm cũng xin được chữ ký. Server vì thế phải so `origin` với danh sách chính xác, không so hậu tố.

Level 3 còn chuẩn hoá những phần như các hàm chuyển đổi JSON (`parseCreationOptionsFromJSON`, `toJSON`), `getClientCapabilities` và signal API để báo cho password manager biết credential đã bị xoá. Kiểm tra mức hỗ trợ của trình duyệt trước khi dùng từng tính năng.

## 7. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Challenge do client tạo hoặc dùng lại | Server sinh, lưu, huỷ sau một lần |
| Không kiểm `origin`/`rpID` | Thư viện kiểm, cấu hình đúng giá trị |
| Cho thêm passkey chỉ với session cũ | Xác thực lại trước |
| Bỏ mật khẩu nhưng khôi phục bằng email đơn giản | Khôi phục mạnh tương đương |

## 8. Câu hỏi phỏng vấn

> [!question]- Server lộ database passkey thì sao?
> Chỉ lộ public key và credential ID, không ký được challenge nên không đăng nhập được.

> [!question]- Vì sao passkey chống phishing?
> Credential gắn với RP ID, trình duyệt chỉ cho đúng domain sử dụng và đưa origin vào dữ liệu được ký.

## Tham khảo

- [W3C Web Authentication Level 3](https://www.w3.org/TR/webauthn-3/)
- [passkeys.dev](https://passkeys.dev/)
- [SimpleWebAuthn](https://simplewebauthn.dev/docs/packages/server)

---

← [MFA: TOTP, mã dự phòng và các yếu tố thứ hai](09-mfa.md) · [API key và xác thực máy với máy](11-api-keys-and-machine-auth.md) →
