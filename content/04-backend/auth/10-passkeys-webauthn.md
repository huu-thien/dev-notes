---
title: "Passkey và WebAuthn"
status: done
---

# Passkey và WebAuthn

> [!summary] Tóm tắt 30 giây
> - **Passkey** là credential khoá công khai: private key ở authenticator của user, server chỉ giữ **public key**.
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

| Thuật ngữ | Nghĩa |
|---|---|
| **Relying Party (RP)** | Website/app của bạn, xác định bằng `rpID` (domain) |
| **Authenticator** | Nơi giữ private key: Touch ID, Windows Hello, điện thoại, security key, password manager |
| **Ceremony** | Quy trình đăng ký (attestation) hoặc xác thực (assertion) |
| **User verification** | Authenticator xác nhận đúng người (PIN, sinh trắc). Dữ liệu sinh trắc **không** rời thiết bị |
| **Discoverable credential** | Authenticator tự biết user nào, cho phép đăng nhập không cần gõ username |
| **Synced passkey** | Đồng bộ qua tài khoản nền tảng hoặc password manager |
| **Device-bound** | Không rời thiết bị (nhiều security key) |

Theo NIST SP 800-63B-4, synced passkey đạt tối đa **AAL2**; AAL3 cần khoá không xuất được.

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
    A->>A: xác nhận user, tạo cặp khoá cho rpID
    A-->>B: public key, credential id
    B->>S: response
    S->>S: kiểm challenge, origin, rpID
    S->>S: lưu credential id, public key, counter
```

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

**Phishing không thành** vì trình duyệt ghi `origin` thật vào dữ liệu được ký, và không cho trang ở domain khác dùng credential của `rpID` này.

## 4. Cơ chế challenge và chữ ký

Mô phỏng rút gọn để hiểu lõi. **Không** phải WebAuthn thật (thiếu CBOR, authenticatorData, COSE key, flags).

```ts
// chạy: node challenge.ts
import { generateKeyPairSync, sign, verify, randomBytes } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ed25519'); // privateKey ở "authenticator"

// trình duyệt (không phải trang web) điền origin
const clientData = (challenge: string, origin: string) => Buffer.from(JSON.stringify({ challenge, origin }));

function serverVerify(data: Buffer, signature: Buffer, expectedChallenge: string): string {
  if (!verify(null, data, publicKey, signature)) return 'bad signature';
  const parsed = JSON.parse(data.toString());
  if (parsed.challenge !== expectedChallenge) return 'stale challenge';
  if (parsed.origin !== 'https://example.com') return 'wrong origin';
  return 'ok';
}

const challenge = randomBytes(32).toString('base64url');
const good = clientData(challenge, 'https://example.com');
console.log(serverVerify(good, sign(null, good, privateKey), challenge)); // ok

const phished = clientData(challenge, 'https://examp1e.com');
console.log(serverVerify(phished, sign(null, phished, privateKey), challenge)); // wrong origin

const replayChallenge = randomBytes(32).toString('base64url');
console.log(serverVerify(good, sign(null, good, privateKey), replayChallenge)); // stale challenge
```

## 5. Triển khai với SimpleWebAuthn

`@simplewebauthn/server` **14.2.1** ở server, `@simplewebauthn/browser` ở client. Đoạn dưới cần trình duyệt và authenticator nên chưa chạy trong repo.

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
const reg = await verifyRegistrationResponse({
  response: body,
  expectedChallenge: session.challenge,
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
const passkey = await passkeys.findById(body.id);
const auth = await verifyAuthenticationResponse({
  response: body,
  expectedChallenge: session.challenge,
  expectedOrigin: origin,
  expectedRPID: rpID,
  credential: {
    id: passkey.id,
    publicKey: passkey.publicKey,
    counter: passkey.counter,
    transports: passkey.transports,
  },
});
if (auth.verified) await passkeys.updateCounter(passkey.id, auth.authenticationInfo.newCounter);
delete session.challenge; // challenge chỉ dùng một lần
```

```ts
// client
import { startRegistration, startAuthentication } from '@simplewebauthn/browser';

const attestation = await startRegistration({ optionsJSON: options });
const assertion = await startAuthentication({ optionsJSON: authOptions });
```

`@nestjs/authentication` cũng có luồng đăng nhập bằng passkey đi qua cùng `SignInService`.

## 6. Quyết định khi thiết kế

| Câu hỏi | Gợi ý |
|---|---|
| Thay mật khẩu hay làm yếu tố thứ hai? | Có user verification thì một passkey đã gồm hai yếu tố |
| Mất hết thiết bị? | Cho đăng ký nhiều passkey, recovery code, quy trình khôi phục đủ mạnh |
| Có cần attestation? | Thường `none`. Chỉ cần khi quy định bắt biết loại thiết bị |
| Autofill? | `mediation: 'conditional'` kèm `autocomplete="username webauthn"` |
| Signature counter | Synced passkey thường trả 0; chỉ nghi ngờ khi counter đang >0 mà không tăng |
| Đổi domain | `rpID` gắn chặt domain; tính trước, xem Related Origin Requests trong Level 3 |

Level 3 còn chuẩn hoá những phần như các hàm chuyển đổi JSON (`parseCreationOptionsFromJSON`, `toJSON`), `getClientCapabilities` và signal API để báo cho password manager biết credential đã bị xoá. Kiểm tra mức hỗ trợ của trình duyệt trước khi dùng từng tính năng.

## 7. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Challenge do client tạo hoặc dùng lại | Server sinh, lưu, huỷ sau một lần |
| Không kiểm `origin`/`rpID` | Thư viện kiểm, cấu hình đúng giá trị |
| Cho thêm passkey chỉ với phiên cũ | Xác thực lại trước |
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
