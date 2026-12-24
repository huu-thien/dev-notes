---
title: "Password hashing: lưu mật khẩu đúng cách"
status: done
---

# Password hashing: lưu mật khẩu đúng cách

> [!summary] Tóm tắt
> - Không lưu mật khẩu dạng thô, không mã hoá hai chiều, không dùng hash nhanh (MD5, SHA-256).
> - Dùng hàm **cố ý chậm** có salt, tốt nhất là tốn cả bộ nhớ: **Argon2id** (ưu tiên), rồi scrypt. bcrypt chỉ cho hệ thống cũ, PBKDF2 khi cần FIPS.
> - **Salt** buộc kẻ tấn công đánh từng hash riêng. **Work factor** làm mỗi lần đoán đắt lên. Không cái nào cứu được mật khẩu quá yếu.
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

Mục tiêu thiết kế là: **giả sử database đã bị lộ**, mật khẩu vẫn khó lấy ra. Encryption không đạt mục tiêu này vì server phải giữ khoá giải mã, mà kẻ đã vào được database thường cũng với tới được khoá; lộ khoá là lộ toàn bộ mật khẩu cùng lúc. Server cũng không bao giờ cần đọc lại mật khẩu, chỉ cần kiểm tra chuỗi user vừa nhập có khớp không.

Với hash, kẻ tấn công không "giải mã", họ **đoán**: hash từng ứng viên (mật khẩu phổ biến, từ điển, biến thể như `P@ssw0rd1`) rồi so. Việc này chạy offline, không rate limit nào của bạn can thiệp được. Chi phí tổng là:

```text
thời gian = số ứng viên phải thử / số lần thử mỗi giây
```

Ví dụ minh hoạ, **giả định** một máy GPU tính 10^10 SHA-256 mỗi giây và chỉ 1.000 password hash chậm mỗi giây (con số thật tuỳ phần cứng và tham số):

| Không gian mật khẩu | SHA-256 | Password hash chậm |
|---|---|---|
| Danh sách 10^9 mật khẩu từng lộ | 0,1 giây | khoảng 11,6 ngày |
| 8 chữ thường ngẫu nhiên (26^8 ≈ 2·10^11) | khoảng 21 giây | khoảng 6,6 năm |
| 6 chữ số PIN (10^6) | dưới 1 ms | khoảng 17 phút |

Hàng cuối cho thấy giới hạn: làm chậm chỉ nhân chi phí lên một hệ số, còn độ mạnh mật khẩu quyết định số ứng viên. Mật khẩu yếu vẫn vỡ, chỉ muộn hơn.

## 2. Salt, pepper, work factor

| Thành phần | Là gì | Lưu ở đâu | Chống lại |
|---|---|---|---|
| **Salt** | Ngẫu nhiên, riêng cho từng mật khẩu, không cần bí mật | Cùng hash | Rainbow table, hai user cùng mật khẩu ra cùng hash |
| **Pepper** | Một secret chung cho toàn hệ thống | Secret manager/HSM, **không** ở DB | Chỉ lộ DB thì không đoán được |
| **Work factor** | Chi phí CPU/RAM | Trong chuỗi hash | Phần cứng ngày càng nhanh |

### Salt thay đổi bài toán thế nào

Không có salt, An và Bình cùng đặt `sunshine2024` sẽ có hai hash giống hệt:

```text
an    H("sunshine2024") = 7c1e…
binh  H("sunshine2024") = 7c1e…
```

Kẻ tấn công hash một ứng viên **một lần** rồi so với cả triệu dòng cùng lúc. Họ còn có thể tính trước bảng hash → mật khẩu (**rainbow table** là cách nén bảng đó) và tra ngay khi có dump.

Có salt ngẫu nhiên 16 byte:

```text
an    salt=a91f…  H(salt || "sunshine2024") = 3b0d…
binh  salt=44c2…  H(salt || "sunshine2024") = e85a…
```

Giờ mỗi ứng viên phải tính lại cho từng salt: 1 triệu user là gấp 1 triệu lần công sức nếu muốn thử hết, và bảng tính trước vô dụng vì không thể biết salt từ trước. Salt **không** làm chậm việc đánh một tài khoản cụ thể; đó là việc của work factor. Salt không cần bí mật: kẻ có hash thì đã có salt nằm cạnh, giá trị của nó nằm ở tính duy nhất.

### Work factor của bcrypt, scrypt, Argon2id

- **bcrypt** có một tham số `cost`. Phần đắt là key setup của Blowfish lặp 2^cost lần, nên tăng cost 1 đơn vị thì thời gian **gấp đôi** (cost 10 là 1.024 vòng, cost 12 là 4.096 vòng). Nó chỉ dùng khoảng 4 KiB bộ nhớ, nên GPU/FPGA vẫn chạy song song được nhiều.
- **scrypt** có `N`, `r`, `p`. Nó điền một mảng khoảng `128 * N * r` byte rồi đọc lại theo thứ tự phụ thuộc dữ liệu. `N = 2^17, r = 8` là 128 MiB. `p` là số lần làm độc lập như vậy, tăng CPU.
- **Argon2id** có `m` (bộ nhớ, KiB), `t` (số lượt đi qua bộ nhớ), `p` (số lane song song). Biến thể `id` chạy nửa đầu của lượt đầu theo kiểu `Argon2i` (thứ tự truy cập không phụ thuộc mật khẩu, khó bị side-channel), phần còn lại theo kiểu `Argon2d` (phụ thuộc dữ liệu, khó tối ưu bằng GPU).

Vì sao bộ nhớ quan trọng: GPU có hàng nghìn core nhưng VRAM có hạn. Nếu mỗi lần thử cần 19 MiB, một card 24 GB chỉ giữ được khoảng 1.290 lần thử cùng lúc (băng thông bộ nhớ còn siết thêm). Hàm chỉ tốn CPU không có nút thắt này.

### Pepper

Pepper được trộn bằng một phép có khoá: HMAC lên hash kết quả, hoặc tham số `secret` của `crypto.argon2`. Kẻ chỉ lấy được database (SQL injection, backup thất lạc) thì không thể kiểm tra ứng viên nào. Kẻ chiếm được cả app server thì lấy được pepper, lúc đó chỉ còn work factor.

Đổi pepper không thể thực hiện lặng lẽ (với kiểu trộn trước khi hash thì cần mật khẩu gốc), nên phải tính trước việc gắn version cho pepper, ví dụ cột `pepper_version`, và giữ pepper cũ đến khi user đăng nhập lại. Pepper chỉ là lớp phòng thủ bổ sung.

## 3. Tham số khuyến nghị

Theo [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) (mức **tối thiểu**, tra ngày 2026-12-24):

| Thuật toán | Tham số tối thiểu | Ghi chú |
|---|---|---|
| **Argon2id** | m = 19 MiB, t = 2, p = 1 | Ưu tiên. Chuẩn hoá trong [RFC 9106](https://www.rfc-editor.org/rfc/rfc9106) |
| scrypt | N = 2^17, r = 8, p = 1 | Khi không có Argon2id |
| bcrypt | cost ≥ 10 | Hệ thống cũ. Chỉ dùng **72 byte đầu** |
| PBKDF2-HMAC-SHA256 | 600.000 vòng | Khi yêu cầu FIPS-140 |

OWASP còn liệt kê các bộ tương đương để đổi CPU lấy RAM:

| Argon2id (m, t, p=1) | scrypt (N, p; r=8) |
|---|---|
| 46 MiB, 1 | 2^17, 1 |
| 19 MiB, 2 | 2^16, 2 |
| 12 MiB, 3 | 2^15, 3 |
| 9 MiB, 4 | 2^14, 5 |
| 7 MiB, 5 | 2^13, 10 |

Đo trên chính server của bạn rồi tăng dần đến mức chấp nhận được (thường vài chục đến vài trăm ms mỗi lần verify). Nhớ tính cả lúc đăng nhập đồng thời. Trong Node, `argon2`, `scrypt` và `pbkdf2` bản async chạy trên **libuv threadpool** (mặc định 4 thread), nên không chặn event loop nhưng cũng chỉ có 4 lần hash chạy cùng lúc, phần còn lại chờ. Đo thử trên một máy 16 core với Node 26.15, Argon2id 19 MiB, t = 2: một lần khoảng 45 ms, còn 16 lần gọi cùng lúc mất khoảng 245 ms mới xong hết. Hệ quả:

- Bộ nhớ cho hashing xấp xỉ `min(số request đồng thời, UV_THREADPOOL_SIZE) × m`.
- Khi tải đăng nhập vượt công suất, latency tăng vì chờ, và việc khác dùng chung threadpool (`fs`, `dns.lookup`) cũng chậm theo.
- Endpoint đăng nhập là chỗ dễ bị DoS bằng cách ép server hash liên tục, nên cần rate limit đặt **trước** bước hash.

Với runtime cấp một thread cho mỗi request thì phép nhân là `số request × m` (100 × 19 MiB gần 2 GiB).

> [!warning] bcrypt và 72 byte
> bcrypt bỏ qua phần sau byte thứ 72. Một passphrase tiếng Việt có dấu (UTF-8 nhiều byte, `ệ` là 3 byte) chạm giới hạn này sớm hơn bạn nghĩ. Đừng tự "chữa" bằng `bcrypt(sha256(password))`: hash thô có thể chứa byte `0x00` làm một số implementation cắt chuỗi tại đó, và kẻ có sẵn `sha256(password)` từ vụ lộ khác có thể dùng nó làm ứng viên (**password shucking**). Nếu buộc phải pre-hash, dùng HMAC với pepper rồi base64: `bcrypt(base64(HMAC-SHA384(pepper, password)))` như OWASP mô tả.

## 4. Argon2id với node:crypto

Node.js 24.7+ có sẵn `crypto.argon2`, không cần package native (kiểm tra mức stability của API trong tài liệu bản bạn dùng). Chuỗi lưu trữ dưới đây theo dạng PHC: `$argon2id$v=19$m=...,t=...,p=...$salt$hash`. Mọi thứ cần để verify nằm trong chuỗi, nên các user có tham số khác nhau cùng tồn tại được.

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

Verify không giải mã gì cả: nó đọc salt và tham số từ chuỗi đã lưu, chạy lại đúng phép tính với mật khẩu vừa nhập, rồi so hai kết quả bằng `timingSafeEqual`. `a === b` là `false` vì mỗi lần hash sinh salt mới.

Nếu dùng scrypt của `node:crypto`, có một chỗ dễ vấp: `maxmem` mặc định là 32 MiB, nên tham số OWASP `N = 2^17` (128 MiB) ném `ERR_CRYPTO_INVALID_SCRYPT_PARAMS` cho tới khi bạn nâng giới hạn, ví dụ `{ N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }`.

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

Lý do bỏ quy tắc thành phần và đổi định kỳ: người dùng đáp ứng chúng theo cách đoán được (`Matkhau@1`, rồi `Matkhau@2`), và những biến thể đó nằm sẵn trong danh sách ứng viên của kẻ tấn công. Blocklist chặn đúng nhóm ứng viên được thử đầu tiên.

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

Nếu bỏ `dummyHash`, email không tồn tại trả lời sau vài ms còn email tồn tại mất vài chục ms: kẻ tấn công đo latency là biết email nào đã đăng ký, dù thông báo lỗi giống hệt. Cân bằng này chỉ gần đúng: user có hash theo tham số cũ vẫn lệch thời gian một chút.

`needsRehash` là cách nâng work factor theo thời gian: lúc đăng nhập đúng là lúc duy nhất server có mật khẩu thô, nên hash lại ngay tại đó. Giới hạn độ dài tối đa của input (ví dụ vài trăm byte đến vài KB) để không ai gửi chuỗi vài MB vào hàm hash.

Chống **user enumeration** phải làm ở cả ba nơi: đăng nhập, đăng ký và quên mật khẩu. Ví dụ quên mật khẩu luôn trả "Nếu email tồn tại, chúng tôi đã gửi hướng dẫn". Với đăng ký, cách tương ứng là luôn trả "hãy kiểm tra email" và gửi nội dung khác nhau cho email đã có tài khoản.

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
- Lưu `sha256(token)`, không lưu token thô. Token có 256 bit ngẫu nhiên nên không đoán được dù hash nhanh; khác hẳn mật khẩu do người chọn.
- "Đánh dấu đã dùng" phải là một câu lệnh có điều kiện, để hai request song song không cùng dùng được một token:

```sql
UPDATE password_resets SET used_at = now()
WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
RETURNING user_id;  -- không có dòng nào thì token không hợp lệ
```

- Link reset phải dựng từ domain cấu hình sẵn, không lấy từ header `Host` của request. Nếu lấy từ `Host`, kẻ tấn công gửi yêu cầu reset cho email nạn nhân kèm `Host: evil.example`, email thật sẽ chứa link trỏ về máy của họ.

## 8. Chống brute force và credential stuffing

Đây là tấn công **online**, đi qua endpoint của bạn, khác với dò offline ở mục 1 nên cần phòng thủ khác. **Credential stuffing** dùng cặp email/mật khẩu bị lộ ở nơi khác, mỗi tài khoản chỉ thử một hai lần nên rate limit theo tài khoản không đủ. Kết hợp:

1. Rate limit theo IP, theo tài khoản và toàn cục ([`@nestjs/throttler`](13-api-security.md#5-rate-limiting)). Nhiều instance thì bộ đếm phải nằm ở store dùng chung.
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

**Di chuyển hash cũ** (ví dụ MD5): bọc thêm một lớp `argon2id(md5(password))` cho toàn bộ bản ghi ngay, để database không còn MD5 trần, rồi thay bằng `argon2id(password)` khi user đăng nhập lần kế tiếp. Phải đánh dấu bản ghi đang ở dạng bọc để verify đúng cách. Dạng bọc yếu hơn hash trực tiếp (vẫn bị shucking), nên chỉ là bước chuyển tiếp; tài khoản lâu không đăng nhập thì xoá hash và bắt đặt lại.

## 10. Câu hỏi phỏng vấn

> [!question]- Salt có cần giữ bí mật không?
> Không. Salt chỉ cần duy nhất và ngẫu nhiên, để mỗi hash phải bị tấn công riêng. Bí mật là việc của pepper.

> [!question]- Vì sao hàm hash càng chậm càng tốt?
> Server chỉ hash một lần mỗi lần đăng nhập, còn kẻ tấn công phải hash hàng tỉ lần. Làm mỗi lần đắt lên thì chi phí của họ tăng theo. Giới hạn là năng lực server và nguy cơ bị DoS bằng request đăng nhập.

> [!question]- Đổi từ bcrypt sang Argon2id thế nào mà không bắt user đặt lại mật khẩu?
> Chuỗi hash cho biết thuật toán. Lúc đăng nhập đúng, ta đang có mật khẩu thô trong bộ nhớ, verify bằng bcrypt rồi hash lại bằng Argon2id và ghi đè.

## Tham khảo

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html)
- [Node.js crypto.argon2](https://nodejs.org/api/crypto.html)

---

← [Authentication: tổng quan xác thực và phân quyền](01-authentication.md) · [Session và cookie](03-sessions-and-cookies.md) →
