---
title: "JWT: cấu trúc, ký và kiểm tra"
status: done
---

# JWT: cấu trúc, ký và kiểm tra

> [!summary] Tóm tắt
> - **JWT** ([RFC 7519](https://www.rfc-editor.org/rfc/rfc7519)) là định dạng token chứa **claims** dạng JSON. Dạng hay gặp là JWS: `header.payload.signature`.
> - Payload chỉ được **ký**, không được mã hoá: ai cầm token cũng đọc được.
> - Verify phải kiểm tra **chữ ký với thuật toán và khoá do server chỉ định**, rồi `exp`, `iss`, `aud` và loại token.
> - Header là dữ liệu do người gửi kiểm soát. Gần như mọi lỗ hổng JWT kinh điển đến từ việc tin nó.
> - JWT không thu hồi được tự nhiên, nên access token phải sống ngắn.

## Mục lục

- [1. Cấu trúc](#1-cấu-trúc)
- [2. Claims](#2-claims)
- [3. Thuật toán ký](#3-thuật-toán-ký)
- [4. Tự ký và verify để hiểu cơ chế](#4-tự-ký-và-verify-để-hiểu-cơ-chế)
- [5. Dùng jose](#5-dùng-jose)
- [6. Guard với @nestjs/jwt](#6-guard-với-nestjsjwt)
- [7. Các lỗi bảo mật kinh điển](#7-các-lỗi-bảo-mật-kinh-điển)
- [8. Xoay khoá và thu hồi](#8-xoay-khoá-và-thu-hồi)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Cấu trúc

```mermaid
flowchart LR
  H["header (base64url)<br/>eyJhbGciOiJI..."] ---|dấu chấm| P["payload (base64url)<br/>eyJzdWIiOiJ1MSJ9"] ---|dấu chấm| S["signature<br/>3n0..."]
```

Cách tạo một token HS256:

```text
header  = base64url('{"alg":"HS256","typ":"at+jwt"}')     -> eyJhbGciOiJIUzI1NiIsInR5cCI6ImF0K2p3dCJ9
payload = base64url('{"sub":"u1"}')                        -> eyJzdWIiOiJ1MSJ9
sig     = base64url(HMAC-SHA256(secret, header + "." + payload))
token   = header + "." + payload + "." + sig
```

| Phần | Nội dung | Ai đọc được |
|---|---|---|
| Header | `alg` (thuật toán), `typ` (loại), `kid` (ID khoá) | Mọi người |
| Payload | Claims | Mọi người |
| Signature | Chữ ký trên `base64url(header) + "." + base64url(payload)` | Kiểm tra được khi có khoá |

`base64url` là Base64 dùng `-` và `_` thay `+` và `/`, bỏ padding `=`, để đặt được trong URL và header. Chuỗi bắt đầu bằng `eyJ` chỉ vì JSON bắt đầu bằng `{"`.

Chữ ký **không phải mã hoá**: nó không che giấu gì, chỉ bảo đảm nội dung không bị sửa. Đổi một ký tự ở header hay payload thì chữ ký không còn khớp. Chữ ký tính trên **chuỗi đã encode**, nên bên verify không cần serialize lại JSON (thứ tự field hay khoảng trắng không gây sai lệch).

| Chuẩn | Tên | Làm gì |
|---|---|---|
| RFC 7515 | **JWS** | Ký (toàn vẹn) |
| RFC 7516 | **JWE** | Mã hoá (bí mật), 5 phần |
| RFC 7517 | **JWK** | Biểu diễn khoá, JWKS là tập khoá public |

## 2. Claims

| Claim | Ý nghĩa | Bỏ kiểm tra thì sao |
|---|---|---|
| `iss` | Ai phát hành | Token từ issuer khác (tenant khác, môi trường test) được nhận |
| `sub` | Chủ thể (thường là user ID, ổn định, không tái sử dụng) | |
| `aud` | Token dành cho API nào | Token cấp cho API ít quan trọng dùng được ở API quan trọng |
| `exp` | Hết hạn (giây, Unix time) | Token sống mãi |
| `nbf` | Chưa dùng được trước thời điểm này | |
| `iat` | Thời điểm phát hành | |
| `jti` | ID duy nhất, dùng cho denylist | |

`exp` tính bằng **giây**, trong khi `Date.now()` trả mili giây; nhầm đơn vị tạo ra token sống hàng chục nghìn năm. Đồng hồ giữa issuer và verifier có thể lệch vài giây, nên thư viện cho phép đặt độ dung sai nhỏ (`clockTolerance`).

Ngoài claim chuẩn bạn có thể thêm `scope`, `roles`. Giữ payload nhỏ: token đi theo **mọi** request, quá lớn thì proxy hoặc server từ chối vì header quá dài. **Không** đặt mật khẩu, số giấy tờ, dữ liệu nhạy cảm.

## 3. Thuật toán ký

| `alg` | Loại | Khoá ký | Khoá verify | Khi nào |
|---|---|---|---|---|
| `HS256` | HMAC (đối xứng) | Secret | **Cùng secret** | Một service vừa ký vừa verify. Secret ≥ 256 bit ngẫu nhiên |
| `RS256` / `PS256` | RSA | Private | Public | Nhiều service verify, tương thích rộng |
| `ES256` | ECDSA P-256 | Private | Public | Chữ ký ngắn |
| `EdDSA` / `Ed25519` | Edwards | Private | Public | Hiện đại, nhanh, kiểm tra thư viện hỗ trợ |
| `none` | Không ký | | | **Luôn từ chối** |

HMAC verify bằng cách **tính lại** MAC rồi so sánh, nên ai verify được thì cũng tạo được. Thuật toán bất đối xứng verify bằng một phép toán riêng trên public key, không tính ra được chữ ký. Vì vậy với HMAC, mọi service verify được cũng **giả mạo được** token: một service bị chiếm là kẻ tấn công cấp được token admin cho cả hệ thống. Có nhiều service thì dùng khoá bất đối xứng và công bố public key qua JWKS. Đổi lại, chữ ký RSA 2048 dài 256 byte (ES256 là 64 byte, HS256 là 32 byte).

## 4. Tự ký và verify để hiểu cơ chế

Đoạn này để **học**. Production dùng thư viện đã được kiểm định (`jose`).

```ts
// chạy: node jwt.ts
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const secret = randomBytes(32);
const encode = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const decode = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString());
const mac = (data: string) => createHmac('sha256', secret).update(data).digest();

function sign(claims: object, ttlSeconds: number, now = Math.floor(Date.now() / 1000)) {
  const head = encode({ alg: 'HS256', typ: 'at+jwt' });
  const body = encode({ ...claims, iat: now, exp: now + ttlSeconds });
  return `${head}.${body}.${mac(`${head}.${body}`).toString('base64url')}`;
}

function verify(token: string, expect: { iss: string; aud: string }, now = Math.floor(Date.now() / 1000)) {
  const [head, body, signature, extra] = token.split('.');
  if (!signature || extra !== undefined) throw new Error('malformed');

  const header = decode(head);
  // Thuật toán do SERVER quyết định, header chỉ được phép khớp
  if (header.alg !== 'HS256' || header.typ !== 'at+jwt') throw new Error('unexpected alg/typ');

  const given = Buffer.from(signature, 'base64url');
  const wanted = mac(`${head}.${body}`);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) throw new Error('bad signature');

  const claims = decode(body);
  if (typeof claims.exp !== 'number' || now >= claims.exp) throw new Error('expired');
  if (claims.iss !== expect.iss) throw new Error('wrong iss');
  if (claims.aud !== expect.aud) throw new Error('wrong aud');
  return claims;
}

const expect = { iss: 'https://auth.example.com', aud: 'orders-api' };
const token = sign({ sub: 'u1', role: 'user', ...expect }, 900);
const attempt = (t: string, now?: number) => {
  try {
    return verify(t, expect, now).sub;
  } catch (e) {
    return (e as Error).message;
  }
};

console.log(attempt(token)); // u1
console.log(decode(token.split('.')[1]).role); // user

const [h, , s] = token.split('.');
console.log(attempt(`${h}.${encode({ sub: 'u1', role: 'admin' })}.${s}`)); // bad signature
console.log(attempt(`${encode({ alg: 'none', typ: 'at+jwt' })}.${token.split('.')[1]}.x`)); // unexpected alg/typ
console.log(attempt(token, Math.floor(Date.now() / 1000) + 901)); // expired
console.log(attempt(sign({ sub: 'u1', iss: expect.iss, aud: 'admin-api' }, 900))); // wrong aud
```

Dòng thứ hai cho thấy payload đọc được mà **không cần khoá**.

Thứ tự trong `verify` có chủ đích: kiểm cấu trúc → chốt thuật toán → verify chữ ký → **rồi mới** đọc claims. Trước khi chữ ký khớp, payload chỉ là input chưa tin cậy.

## 5. Dùng jose

`jose` 6.3.1 (chạy được trên Node, trình duyệt, edge). Ví dụ verify token do authorization server cấp:

```ts
import { createRemoteJWKSet, jwtVerify } from 'jose';

// tải và cache public key, tự chọn theo kid
const jwks = createRemoteJWKSet(new URL('https://auth.example.com/.well-known/jwks.json'));

export async function verifyAccessToken(token: string) {
  const { payload } = await jwtVerify(token, jwks, {
    issuer: 'https://auth.example.com',
    audience: 'orders-api',
    algorithms: ['ES256'],
    typ: 'at+jwt', // RFC 9068: tránh nhầm ID token với access token
    requiredClaims: ['exp', 'sub'], // mặc định jose chỉ kiểm exp KHI token có exp
  });
  return payload;
}
```

Điều xảy ra khi gọi: đọc `kid` trong header → tìm khoá tương ứng trong cache → nếu không có thì tải lại JWKS → verify chữ ký → kiểm claims. Theo mã nguồn `jose`, mặc định cache được coi là cũ sau 10 phút, và hai lần tải lại do gặp `kid` lạ cách nhau ít nhất 30 giây. Khoảng cách tối thiểu này ngăn kẻ gửi token với `kid` ngẫu nhiên biến API của bạn thành công cụ dội request vào authorization server.

`jsonwebtoken` 9.0.3 vẫn gặp nhiều; `decode()` của nó **không** verify gì cả.

## 6. Guard với @nestjs/jwt

```ts
@Module({
  imports: [
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: '15m', issuer: 'https://api.example.com', audience: 'web' },
      verifyOptions: { algorithms: ['HS256'], issuer: 'https://api.example.com', audience: 'web' },
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AuthModule {}

export const Public = Reflector.createDecorator<boolean>();

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride(Public, [context.getHandler(), context.getClass()])) return true;

    const request = context.switchToHttp().getRequest();
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    if (type !== 'Bearer' || !token) throw new UnauthorizedException();

    try {
      request.user = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException();
    }
    return true;
  }
}
```

Route công khai gắn `@Public(true)`. `JWT_SECRET` phải được kiểm tra có tồn tại lúc khởi động (xem [secrets](14-secrets-management.md)). `verifyOptions` này không kiểm `typ` trong header, nên nếu hệ thống phát nhiều loại token cùng secret thì phải phân biệt bằng `audience` khác nhau hoặc tự kiểm.

Khi debug `401`, decode token (không cần khoá) và đối chiếu lần lượt: `exp` so với giờ server, `iss`, `aud`, `alg`, `kid` có trong JWKS không. Log lý do lỗi của thư viện ở server, đừng log nguyên token.

## 7. Các lỗi bảo mật kinh điển

Theo [RFC 8725, JWT Best Current Practices](https://www.rfc-editor.org/rfc/rfc8725) (có bản cập nhật đang soạn là `rfc8725bis`):

| Lỗi | Cơ chế | Cách chống |
|---|---|---|
| `alg: none` | Server chấp nhận token không chữ ký | Allowlist thuật toán |
| Algorithm confusion | Ép RS256 thành HS256, dùng public key làm HMAC secret | Allowlist, mỗi khoá gắn một thuật toán |
| Secret yếu | Dò offline từ một token bất kỳ | Secret ngẫu nhiên ≥ 32 byte |
| Không kiểm `aud`/`iss` | Token của API này dùng được ở API khác | Bắt buộc kiểm |
| Nhầm loại token | ID token hoặc refresh token được nhận như access token | Kiểm `typ`, dùng khoá hoặc `aud` khác |
| Tin `jku`, `jwk`, `kid` từ header | Server tải khoá do kẻ tấn công chỉ định, hoặc `kid` bị chèn vào query | Chỉ dùng khoá từ nguồn cấu hình sẵn |

### `alg: none`

RFC 7519 cho phép "unsecured JWT" có `alg: none` và phần chữ ký rỗng. Một verifier chọn cách kiểm theo header sẽ làm: thấy `none` → không có gì để kiểm → nhận. Kẻ tấn công chỉ cần sửa header thành `{"alg":"none"}`, sửa payload thành `{"sub":"admin"}`, bỏ chữ ký. So chuỗi `!== 'none'` không đủ vì có implementation nhận cả `nOnE`; phải allowlist giá trị được phép.

### Algorithm confusion

Server dùng RS256 và public key vốn công khai. Lỗi xảy ra khi code verify đưa **cùng một khoá** cho thuật toán lấy từ header:

```ts
// chạy: node confusion.ts
import { createHmac, createVerify, createSign, generateKeyPairSync, timingSafeEqual } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const hs = (data: string, key: string) => createHmac('sha256', key).update(data).digest();

// SAI: header quyết định thuật toán
function vulnerableVerify(token: string, key: string): boolean {
  const [h, p, s] = token.split('.');
  const { alg } = JSON.parse(Buffer.from(h, 'base64url').toString());
  const sig = Buffer.from(s, 'base64url');
  if (alg === 'HS256') {
    const mac = hs(`${h}.${p}`, key);
    return mac.length === sig.length && timingSafeEqual(mac, sig);
  }
  return createVerify('RSA-SHA256').update(`${h}.${p}`).verify(key, sig);
}

// ĐÚNG: khoá này chỉ dùng cho RS256
function safeVerify(token: string, key: string): boolean {
  const [h] = token.split('.');
  const { alg } = JSON.parse(Buffer.from(h, 'base64url').toString());
  return alg === 'RS256' && vulnerableVerify(token, key);
}

const real = `${enc({ alg: 'RS256' })}.${enc({ sub: 'u1' })}`;
const realToken = `${real}.${createSign('RSA-SHA256').update(real).sign(privateKey).toString('base64url')}`;

// Kẻ tấn công chỉ có PUBLIC key
const fake = `${enc({ alg: 'HS256' })}.${enc({ sub: 'admin' })}`;
const forged = `${fake}.${hs(fake, publicKey).toString('base64url')}`;

console.log(vulnerableVerify(realToken, publicKey)); // true
console.log(vulnerableVerify(forged, publicKey)); // true  <- token giả được nhận
console.log(safeVerify(realToken, publicKey)); // true
console.log(safeVerify(forged, publicKey)); // false
```

Với HS256, `publicKey` chỉ là một chuỗi byte mà cả hai bên cùng biết, nên MAC khớp. Truyền `algorithms: ['RS256']` cho thư viện đóng lỗ này.

### Secret yếu

Một token HS256 bất kỳ là đủ để thử offline: với mỗi ứng viên, tính `HMAC(ứng viên, header.payload)` và so với chữ ký. HMAC rất nhanh và không có work factor, nên secret kiểu `secret123` hay tên dự án vỡ gần như ngay. Tìm được secret là ký được mọi token. Sinh secret bằng `randomBytes(32)`, không gõ tay.

### `kid` và `jku`

`kid` chỉ là gợi ý chọn khoá. Nếu code ghép nó vào câu SQL hoặc đường dẫn file (`keys/${kid}.pem`), kẻ tấn công điều khiển được khoá dùng để verify (SQL injection, path traversal tới một file có nội dung biết trước). `jku`/`jwk` nguy hiểm hơn: header tự đưa khoá, kẻ tấn công ký bằng khoá của họ rồi bảo server dùng đúng khoá đó.

## 8. Xoay khoá và thu hồi

**Key rotation** với JWKS phải tính tới cache của verifier và token cũ còn hạn. Ví dụ cache 10 phút, access token sống 15 phút:

| Thời điểm | JWKS công bố | Ký bằng | Ghi chú |
|---|---|---|---|
| T | K1, K2 | K1 | Công bố K2 trước, chờ verifier tải về |
| T + 10 phút trở đi | K1, K2 | K2 | Token mới mang `kid: K2` |
| Sau lần ký K1 cuối + 15 phút | K2 | K2 | Mọi token K1 đã hết hạn, gỡ K1 |

Ký bằng K2 ngay khi vừa công bố thì verifier chưa tải lại sẽ trả `401`; gỡ K1 quá sớm thì token còn hạn bị từ chối. Khi **lộ private key** thì làm ngược: gỡ ngay, chấp nhận mọi user phải lấy token mới. Verifier còn cache vẫn nhận token giả đến khi cache hết hạn.

**Thu hồi** trước hạn, theo thứ tự nên cân nhắc:

1. Access token sống ngắn (5 đến 15 phút), thu hồi ở [refresh token](05-access-and-refresh-tokens.md). Cửa sổ rủi ro bằng thời gian sống còn lại.
2. `tokenVersion` hoặc `sessionId` trong token, kiểm tra với cache cho endpoint nhạy cảm. Đổi mật khẩu thì tăng `tokenVersion`, mọi token mang số cũ bị từ chối.
3. Denylist theo `jti` với TTL bằng thời gian còn lại của token. Danh sách nhỏ vì tự hết hạn, nhưng mọi verifier phải tra được nó.

Cần thu hồi ngay ở **mọi** request thì JWT không còn lợi thế, hãy dùng [session](03-sessions-and-cookies.md) hoặc opaque token.

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| `jwt.decode()` rồi tin kết quả | `verify()` |
| Access token sống 30 ngày | 5 đến 15 phút, kèm refresh token |
| Đặt email, số điện thoại trong payload cho tiện | Chỉ `sub` và claim cần cho phân quyền |
| Cho rằng quyền trong token luôn đúng | Token phản ánh quyền **lúc phát hành** |
| Tin role từ token để bỏ qua kiểm tra chủ sở hữu | Vẫn kiểm tra theo tài nguyên |

## 10. Câu hỏi phỏng vấn

> [!question]- Sửa `role` trong payload JWT được không?
> Sửa được chuỗi, nhưng chữ ký không còn khớp nên server từ chối, miễn là server thực sự verify với thuật toán cố định và khoá không bị lộ.

> [!question]- HS256 khác RS256/ES256 ở điểm nào khi chọn?
> HS256 dùng một secret cho cả ký và verify. RS256/ES256 ký bằng private key, verify bằng public key, nên service verify không thể tạo token.

> [!question]- Logout với JWT làm thế nào?
> Thu hồi refresh token ở server và xoá token ở client. Access token còn lại vẫn hợp lệ đến `exp`, trừ khi có denylist hoặc kiểm tra session ID.

## Tham khảo

- [RFC 7519](https://www.rfc-editor.org/rfc/rfc7519), [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725), [RFC 9068](https://www.rfc-editor.org/rfc/rfc9068)
- [jose](https://github.com/panva/jose)
- [@nestjs/jwt](https://github.com/nestjs/jwt)

---

← [Session và cookie](03-sessions-and-cookies.md) · [Access token và refresh token: rotation, reuse detection, tự động làm mới](05-access-and-refresh-tokens.md) →
