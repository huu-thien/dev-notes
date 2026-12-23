---
title: "Password hashing: lưu mật khẩu đúng cách"
status: done
---

# Password hashing: lưu mật khẩu đúng cách

> [!summary] Tóm tắt 30 giây
> - Không lưu mật khẩu dạng thô, không mã hoá hai chiều, không dùng hash nhanh (MD5, SHA-256).
> - Dùng hàm **chậm và tốn bộ nhớ** có salt: **Argon2id** (ưu tiên), rồi scrypt. bcrypt chỉ cho hệ thống cũ, PBKDF2 khi cần FIPS.
> - Lưu **thuật toán + tham số + salt + hash** trong một chuỗi để nâng cấp dần.
> - Độ dài quan trọng hơn "có chữ hoa và ký tự đặc biệt". Đừng bắt đổi mật khẩu định kỳ.

## Mục lục

- [1. Vì sao không dùng encryption hay SHA-256](#1-vì-sao-không-dùng-encryption-hay-sha-256)
- [2. Salt, pepper, work factor](#2-salt-pepper-work-factor)
- [3. Tham số khuyến nghị](#3-tham-số-khuyến-nghị)
- [4. Argon2id với node:crypto](#4-argon2id-với-nodecrypto)
- [5. Chính sách mật khẩu theo NIST SP 800-63B-4](#5-chính-sách-mật-khẩu-theo-nist-sp-800-63b-4)
- [6. Luồng đăng ký và đăng nhập](#6-luồng-đăng-ký-và-đăng-nhập)
- [7. Đặt lại mật khẩu](#7-đặt-lại-mật-khẩu)
- [8. Chống brute force và credential stuffing](#8-chống-brute-force-và-credential-stuffing)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Vì sao không dùng encryption hay SHA-256

| | Encoding | Encryption | Hash | Password hash |
|---|---|---|---|---|
| Đảo ngược được | Có, không cần khoá | Có, cần khoá | Không | Không |
| Tốc độ mong muốn | Nhanh | Nhanh | Nhanh | **Cố ý chậm** |
| Ví dụ | Base64 | AES-GCM | SHA-256 | Argon2id |

Giả sử database bị lộ. Kẻ tấn công không "giải mã" hash, họ **đoán**: hash từng mật khẩu phổ biến rồi so. SHA-256 trên GPU thử được hàng tỉ lần mỗi giây, nên mật khẩu yếu bị dò ra gần như ngay. Hàm password hashing làm mỗi lần đoán tốn thời gian và bộ nhớ, khiến việc đoán hàng loạt trở nên đắt.

## 2. Salt, pepper, work factor

| Thành phần | Là gì | Lưu ở đâu | Chống lại |
|---|---|---|---|
| **Salt** | Ngẫu nhiên, riêng cho từng mật khẩu, không cần bí mật | Cùng hash | Rainbow table, hai user cùng mật khẩu ra cùng hash |
| **Pepper** | Một secret chung cho toàn hệ thống | Secret manager/HSM, **không** ở DB | Chỉ lộ DB thì không đoán được |
| **Work factor** | Chi phí CPU/RAM | Trong chuỗi hash | Phần cứng ngày càng nhanh |

Pepper chỉ là lớp phòng thủ bổ sung. Đổi pepper không thể thực hiện lặng lẽ (cần mật khẩu gốc), nên phải tính trước việc gắn version cho pepper.

## 3. Tham số khuyến nghị

Theo [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) (mức **tối thiểu**):

| Thuật toán | Tham số tối thiểu | Ghi chú |
|---|---|---|
| **Argon2id** | m = 19 MiB, t = 2, p = 1 | Ưu tiên. Chuẩn hoá trong [RFC 9106](https://www.rfc-editor.org/rfc/rfc9106) |
| scrypt | N = 2^17, r = 8, p = 1 | Khi không có Argon2id |
| bcrypt | cost ≥ 10 | Hệ thống cũ. Chỉ dùng **72 byte đầu** |
| PBKDF2-HMAC-SHA256 | 600.000 vòng | Khi yêu cầu FIPS-140 |

Đo trên chính server của bạn rồi tăng dần đến mức chấp nhận được (thường vài chục đến vài trăm ms mỗi lần verify). Nhớ nhân với số đăng nhập đồng thời: 19 MiB x 100 request = gần 2 GiB.

> [!warning] bcrypt và 72 byte
> bcrypt bỏ qua phần sau byte thứ 72. Một passphrase tiếng Việt có dấu (UTF-8 nhiều byte) chạm giới hạn này sớm hơn bạn nghĩ. Đừng tự "chữa" bằng `bcrypt(sha256(password))`: cách pre-hash đó có lỗ hổng. Nếu buộc phải pre-hash, dùng HMAC với pepper rồi base64 như OWASP mô tả.

## 4. Argon2id với node:crypto

Node.js 24.7+ có sẵn `crypto.argon2`, không cần package native (kiểm tra mức stability của API trong tài liệu bản bạn dùng). Chuỗi lưu trữ dưới đây theo dạng PHC: `$argon2id$v=19$m=...,t=...,p=...$salt$hash`.

```ts
// chạy: node argon2.ts
import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const argon2Async = promisify(argon2);
const PARAMS = { memory: 19456, passes: 2, parallelism: 1 }; // memory tính bằng KiB

const b64 = (b: Buffer) => b.toString('base64').replace(/=+$/, '');

async function derive(password: string, salt: Buffer, p: typeof PARAMS, length = 32) {
  return argon2Async('argon2id', {
    message: password.normalize('NFC'), // cùng ký tự Unicode ra cùng byte
    nonce: salt,
    tagLength: length,
    ...p,
  });
}

async function hashPassword(password: string, params = PARAMS): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, params);
  const { memory: m, passes: t, parallelism: p } = params;
  return `$argon2id$v=19$m=${m},t=${t},p=${p}$${b64(salt)}$${b64(hash)}`;
}

function parse(stored: string) {
  const [, id, , options, salt, hash] = stored.split('$');
  if (id !== 'argon2id') throw new Error('Unsupported hash');
  const o = Object.fromEntries(options.split(',').map((kv) => kv.split('=')));
  return {
    params: { memory: Number(o.m), passes: Number(o.t), parallelism: Number(o.p) },
    salt: Buffer.from(salt, 'base64'),
    hash: Buffer.from(hash, 'base64'),
  };
}

async function verifyPassword(stored: string, password: string): Promise<boolean> {
  const { params, salt, hash } = parse(stored);
  const actual = await derive(password, salt, params, hash.length);
  return timingSafeEqual(actual, hash);
}

const needsRehash = (stored: string) =>
  JSON.stringify(parse(stored).params) !== JSON.stringify(PARAMS);

const a = await hashPassword('correct horse battery staple');
const b = await hashPassword('correct horse battery staple');
console.log(a.startsWith('$argon2id$v=19$m=19456,t=2,p=1$')); // true
console.log(a === b); // false
console.log(await verifyPassword(a, 'correct horse battery staple')); // true
console.log(await verifyPassword(a, 'Correct horse battery staple')); // false

const old = await hashPassword('x'.repeat(15), { memory: 12288, passes: 3, parallelism: 1 });
console.log(await verifyPassword(old, 'x'.repeat(15))); // true
console.log(needsRehash(old)); // true
```

Trong dự án thật, package `argon2` (0.45.3) cho API `argon2.hash()` / `argon2.verify()` gọn hơn. `bcrypt` hiện là 6.0.0. `PasswordHasher` của `@nestjs/authentication` dùng scrypt từ `node:crypto`.

## 5. Chính sách mật khẩu theo NIST SP 800-63B-4

[NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) (bản chính thức, tháng 8/2025):

| Quy tắc | Yêu cầu |
|---|---|
| Độ dài tối thiểu | **15** ký tự khi mật khẩu là yếu tố duy nhất, có thể 8 khi là một phần của MFA |
| Độ dài tối đa | Nên cho ít nhất 64 ký tự, không được cắt ngầm |
| Ký tự | Nhận ASCII in được, khoảng trắng, Unicode |
| Quy tắc thành phần (hoa, số, ký tự đặc biệt) | **Không được áp đặt** |
| Đổi định kỳ | **Không được bắt**, chỉ bắt khi có dấu hiệu bị lộ |
| Blocklist | Chặn mật khẩu phổ biến, đã lộ, liên quan ngữ cảnh (tên app, username) |
| UX | Cho paste và password manager, nên có nút hiện mật khẩu |
| Câu hỏi bí mật | Không dùng |
| Chống dò | Bắt buộc rate limit |

## 6. Luồng đăng ký và đăng nhập

```ts
@Injectable()
export class CredentialsService {
  constructor(private readonly users: UsersRepository) {}

  private readonly dummyHash = hashPassword('dummy-password-for-timing'); // tạo một lần

  async verify(email: string, password: string) {
    const user = await this.users.findByEmail(email.trim().toLowerCase());

    // Luôn chạy một lần verify, để email không tồn tại cũng tốn thời gian tương đương
    const stored = user?.passwordHash ?? (await this.dummyHash);
    const ok = await verifyPassword(stored, password);

    if (!user || !ok) throw new UnauthorizedException('Invalid email or password');

    if (needsRehash(user.passwordHash)) {
      await this.users.updateHash(user.id, await hashPassword(password));
    }
    return user;
  }
}
```

`hashPassword`, `verifyPassword`, `needsRehash` là các hàm ở mục 4.

Chống **user enumeration** phải làm ở cả ba nơi: đăng nhập, đăng ký và quên mật khẩu. Ví dụ quên mật khẩu luôn trả "Nếu email tồn tại, chúng tôi đã gửi hướng dẫn".

## 7. Đặt lại mật khẩu

```mermaid
sequenceDiagram
    participant U as User
    participant S as Server
    participant M as Email
    U->>S: POST /forgot-password (email)
    S-->>U: cùng một thông báo cho mọi email
    S->>S: tạo token 32 byte, lưu HASH và hạn ngắn
    S->>M: gửi link chứa token
    U->>S: POST /reset-password (token, mật khẩu mới)
    S->>S: hash token, tìm, kiểm tra hạn, đánh dấu đã dùng
    S->>S: hash mật khẩu mới, huỷ mọi session và refresh token
```

- Token sinh bằng `randomBytes(32)`, dùng **một lần**, sống ngắn (15 đến 60 phút).
- Lưu `sha256(token)`, không lưu token thô. Token đã đủ entropy nên hash nhanh là ổn.
- Link reset phải dựng từ domain cấu hình sẵn, không lấy từ header `Host` của request.

## 8. Chống brute force và credential stuffing

**Credential stuffing** dùng cặp email/mật khẩu bị lộ ở nơi khác, mỗi tài khoản chỉ thử một hai lần nên rate limit theo tài khoản không đủ. Kết hợp:

1. Rate limit theo IP, theo tài khoản và toàn cục ([`@nestjs/throttler`](13-api-security.md#5-rate-limiting)).
2. Tăng độ trễ luỹ tiến thay vì khoá cứng tài khoản (khoá cứng là công cụ DoS người khác).
3. Đối chiếu mật khẩu đã lộ lúc đặt mật khẩu.
4. Bật [MFA](09-mfa.md) hoặc [passkey](10-passkeys-webauthn.md).
5. Log sự kiện đăng nhập thất bại và cảnh báo khi tăng đột biến.

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| `sha256(password)` | Argon2id với salt riêng |
| `if (hash === computed)` | `timingSafeEqual` hoặc hàm `verify` của thư viện |
| Một salt chung cho cả bảng | Salt ngẫu nhiên từng bản ghi |
| Log cả body của request đăng nhập | [Redact](../logging/04-sensitive-data.md) `password` |
| Gửi mật khẩu qua email | Gửi link đặt lại một lần |
| Giới hạn mật khẩu 16 ký tự | Cho phép tối thiểu 64 |

**Di chuyển hash cũ** (ví dụ MD5): bọc thêm một lớp `argon2id(md5(password))` cho toàn bộ bản ghi ngay, rồi thay bằng `argon2id(password)` khi user đăng nhập lần kế tiếp.

## 10. Câu hỏi phỏng vấn

> [!question]- Salt có cần giữ bí mật không?
> Không. Salt chỉ cần duy nhất và ngẫu nhiên, để mỗi hash phải bị tấn công riêng. Bí mật là việc của pepper.

> [!question]- Vì sao hàm hash càng chậm càng tốt?
> Server chỉ hash một lần mỗi lần đăng nhập, còn kẻ tấn công phải hash hàng tỉ lần. Làm mỗi lần đắt lên thì chi phí của họ tăng gấp bội. Giới hạn là năng lực server và nguy cơ bị DoS bằng request đăng nhập.

> [!question]- Đổi từ bcrypt sang Argon2id thế nào mà không bắt user đặt lại mật khẩu?
> Chuỗi hash cho biết thuật toán. Lúc đăng nhập đúng, ta đang có mật khẩu thô trong bộ nhớ, verify bằng bcrypt rồi hash lại bằng Argon2id và ghi đè.

## Tham khảo

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html)
- [Node.js crypto.argon2](https://nodejs.org/api/crypto.html)

---

← [Authentication: tổng quan xác thực và phân quyền](01-authentication.md) · [Session và cookie](03-sessions-and-cookies.md) →
