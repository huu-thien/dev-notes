---
title: "JWT: cấu trúc, ký và kiểm tra"
status: done
---

# JWT: cấu trúc, ký và kiểm tra

> [!summary] Tóm tắt 30 giây
> - **JWT** ([RFC 7519](https://www.rfc-editor.org/rfc/rfc7519)) là định dạng token chứa **claims** dạng JSON. Dạng hay gặp là JWS: `header.payload.signature`.
> - Payload chỉ được **ký**, không được mã hoá: ai cầm token cũng đọc được.
> - Verify phải kiểm tra **chữ ký với thuật toán do server chỉ định**, rồi `exp`, `iss`, `aud` và loại token.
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

Token đầy đủ: `eyJhbGciOiJIUzI1NiIsInR5cCI6ImF0K2p3dCJ9.eyJzdWIiOiJ1MSJ9.3n0…`

| Phần | Nội dung | Ai đọc được |
|---|---|---|
| Header | `alg` (thuật toán), `typ` (loại), `kid` (ID khoá) | Mọi người |
| Payload | Claims | Mọi người |
| Signature | Chữ ký trên `base64url(header) + "." + base64url(payload)` | Kiểm tra được khi có khoá |

Chữ ký **không phải mã hoá**: nó không che giấu gì, chỉ bảo đảm nội dung không bị sửa. Đổi một ký tự ở header hay payload thì chữ ký không còn khớp.

| Chuẩn | Tên | Làm gì |
|---|---|---|
| RFC 7515 | **JWS** | Ký (toàn vẹn) |
| RFC 7516 | **JWE** | Mã hoá (bí mật), 5 phần |
| RFC 7517 | **JWK** | Biểu diễn khoá, JWKS là tập khoá public |

## 2. Claims

| Claim | Ý nghĩa |
|---|---|
| `iss` | Ai phát hành |
| `sub` | Chủ thể (thường là user ID, ổn định, không tái sử dụng) |
| `aud` | Token dành cho API nào |
| `exp` | Hết hạn (giây, Unix time) |
| `nbf` | Chưa dùng được trước thời điểm này |
| `iat` | Thời điểm phát hành |
| `jti` | ID duy nhất, dùng cho denylist |

Ngoài claim chuẩn bạn có thể thêm `scope`, `roles`. Giữ payload nhỏ: token đi theo **mọi** request. **Không** đặt mật khẩu, số giấy tờ, dữ liệu nhạy cảm.

## 3. Thuật toán ký

| `alg` | Loại | Khoá ký | Khoá verify | Khi nào |
|---|---|---|---|---|
| `HS256` | HMAC (đối xứng) | Secret | **Cùng secret** | Một service vừa ký vừa verify. Secret ≥ 256 bit ngẫu nhiên |
| `RS256` / `PS256` | RSA | Private | Public | Nhiều service verify, tương thích rộng |
| `ES256` | ECDSA P-256 | Private | Public | Chữ ký ngắn |
| `EdDSA` / `Ed25519` | Edwards | Private | Public | Hiện đại, nhanh, kiểm tra thư viện hỗ trợ |
| `none` | Không ký | | | **Luôn từ chối** |

Với HMAC, mọi service verify được cũng **giả mạo được** token. Có nhiều service thì dùng khoá bất đối xứng và công bố public key qua JWKS.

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
  });
  return payload;
}
```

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

Route công khai gắn `@Public(true)`. `JWT_SECRET` phải được kiểm tra có tồn tại lúc khởi động (xem [secrets](14-secrets-management.md)).

## 7. Các lỗi bảo mật kinh điển

Theo [RFC 8725, JWT Best Current Practices](https://www.rfc-editor.org/rfc/rfc8725) (bản cập nhật `rfc8725bis` đang chờ xuất bản):

| Lỗi | Cơ chế | Cách chống |
|---|---|---|
| `alg: none` | Server chấp nhận token không chữ ký | Allowlist thuật toán |
| Algorithm confusion | Ép RS256 thành HS256, dùng public key làm HMAC secret | Allowlist, mỗi khoá gắn một thuật toán |
| Secret yếu | Dò offline từ một token bất kỳ | Secret ngẫu nhiên ≥ 32 byte |
| Không kiểm `aud`/`iss` | Token của API này dùng được ở API khác | Bắt buộc kiểm |
| Nhầm loại token | ID token hoặc refresh token được nhận như access token | Kiểm `typ`, dùng khoá hoặc `aud` khác |
| Tin `jku`, `jwk`, `kid` từ header | Server tải khoá do kẻ tấn công chỉ định, hoặc `kid` bị chèn vào query | Chỉ dùng khoá từ nguồn cấu hình sẵn |

## 8. Xoay khoá và thu hồi

**Key rotation** với JWKS: công bố khoá mới (chưa ký) → chờ cache của verifier cập nhật → ký bằng khoá mới → giữ khoá cũ để verify đến khi mọi token cũ hết hạn → gỡ.

**Thu hồi** trước hạn, theo thứ tự nên cân nhắc:

1. Access token sống ngắn (5 đến 15 phút), thu hồi ở [refresh token](05-access-and-refresh-tokens.md).
2. `tokenVersion` hoặc `sessionId` trong token, kiểm tra với cache cho endpoint nhạy cảm.
3. Denylist theo `jti` với TTL bằng thời gian còn lại của token.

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
