---
title: "NestJS: auth bằng guard, Passport, JWT và security"
status: done
---

# Auth và security

> [!summary] Tóm tắt
> - **Authentication** (bạn là ai) và **authorization** (được làm gì) đều cài bằng **guard**.
> - Ba cách: package chính thức mới `@nestjs/authentication` (1.x) + `@nestjs/authorization` (1.0), guard tự viết với `@nestjs/jwt`, hoặc Passport.
> - Nguyên tắc chung: guard global đóng mặc định, route mở đánh dấu `@Public()`.
> - Lý thuyết session, JWT, refresh token, OAuth: [Authentication](../auth/01-authentication.md). Bài này chỉ nói cách lắp vào Nest.

## Mục lục

- [Package chính thức mới](#package-chính-thức-mới)
- [1. Guard JWT tự viết](#1-guard-jwt-tự-viết)
- [2. Passport](#2-passport)
- [3. Phân quyền](#3-phân-quyền)
- [4. Password](#4-password)
- [5. Hardening](#5-hardening)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## Package chính thức mới

Docs NestJS hiện hành dạy auth bằng hai package mới:

```bash
npm i @nestjs/authentication @nestjs/authorization
```

```ts
@Module({
  imports: [
    // đăng ký guard global: mọi route cần đăng nhập, trừ route @Public()
    AuthenticationModule.forRoot({ session: { absoluteTtl: '14d', idleTtl: '3d' } }),
    // guard phân quyền global, từ chối mặc định: route phải khai @Can(...)
    AuthorizationModule.forRoot(),
  ],
})
export class AppModule {}

@Policy()
export class OrderPolicy {
  view(user: User, order: Order) {
    return order.userId === user.id || user.roles.includes('staff');
  }
}

@Get()
@Can.Anyone()                       // ai đã đăng nhập đều được; kiểm tra bản ghi ở service
list(@CurrentUser() user: User) {}

// trong service
await this.authorization.authorize(OrderPolicy, 'view', user, order);
```

- Cách nhận diện người dùng là các **credential provider** (session cookie, hoặc class extends `JwtBearerProvider` có hàm `validate()`), tự đăng ký vào `AuthenticationRegistry`.
- Ability chỉ cho phép khi trả đúng `true`; giá trị truthy khác vẫn bị từ chối.
- Session mặc định nằm trong bộ nhớ; với `NODE_ENV=production` module không cho khởi động nếu chưa đăng ký store.

Package còn rất mới: đọc kỹ tài liệu và changelog trước khi chuyển một hệ thống đang chạy. Hai cách dưới đây vẫn phổ biến trong code hiện có và cho thấy rõ cơ chế.

## 1. Guard JWT tự viết

### JWT được xác minh thế nào

JWT HS256 là ba đoạn base64url: `header.payload.signature`, với `signature = HMAC-SHA256(header.payload, secret)`. Server không tra DB: nó tính lại HMAC và so sánh, rồi kiểm tra `exp`. Payload **không được encrypt**. Minh hoạ cơ chế (chạy được; production dùng thư viện):

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const mac = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest('base64url');
const secret = 'dev-only-secret-dev-only-secret!';

function sign(payload: object) {
  const data = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}`;
  return `${data}.${mac(data, secret)}`;
}
function verify(token: string, now: number) {
  const [h, p, s] = token.split('.') as [string, string, string];
  const actual = Buffer.from(s), expected = Buffer.from(mac(`${h}.${p}`, secret));
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return 'chữ ký sai';
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  return claims.exp <= now ? 'hết hạn' : claims;
}

const token = sign({ sub: 7, role: 'user', exp: 1000 });
console.log(JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()));
// { sub: 7, role: 'user', exp: 1000 }   ← đọc được mà không cần secret
console.log(verify(token, 500));          // { sub: 7, role: 'user', exp: 1000 }

const [h, , s] = token.split('.');
console.log(verify(`${h}.${b64({ sub: 7, role: 'admin', exp: 1000 })}.${s}`, 500)); // chữ ký sai
console.log(verify(token, 2000));         // hết hạn
```

Hệ quả: token đã ký thì còn hiệu lực tới `exp`, kể cả khi user vừa bị khoá hoặc đổi role. Đó là lý do access token ngắn hạn.

### Lắp vào Nest

```bash
npm i @nestjs/jwt
```

```ts
export const Public = Reflector.createDecorator<boolean>();

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride(Public, [ctx.getHandler(), ctx.getClass()])) return true;

    const req = ctx.switchToHttp().getRequest();
    const [type, token] = req.headers.authorization?.split(' ') ?? [];
    if (type !== 'Bearer' || !token) throw new UnauthorizedException();
    try {
      req.user = await this.jwt.verifyAsync(token, { algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException();
    }
    return true;
  }
}

@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (c: ConfigService) => ({
        secret: c.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: '15m' },
      }),
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],   // mặc định MỌI route cần đăng nhập
})
export class AuthModule {}

@Post('login')
@Public(true)
login(@Body() dto: LoginDto) {
  return this.auth.login(dto);      // jwt.signAsync({ sub: user.id, roles: user.roles })
}
```

- Guard chạy trước interceptor và pipe: request không hợp lệ bị từ chối trước khi body được validate. `req.user` gán ở đây được các bước sau dùng.
- `getAllAndOverride` đọc metadata của handler trước, rồi tới class.
- `algorithms` ghim thuật toán server chấp nhận, không để header của token (do người gửi kiểm soát) quyết định.
- Secret HMAC phải dài và ngẫu nhiên: ai đoán được secret thì tự ký được token. Nhiều service cùng verify thì dùng RS256/ES256 để họ chỉ giữ public key, và kiểm tra thêm `iss`, `aud`.
- "Đóng mặc định" an toàn hơn: quên gắn decorator thì route bị khoá chứ không bị hở.
- `expiresIn` là **số** thì tính bằng giây; chuỗi như `'15m'` thì có đơn vị.
- Guard này chỉ xử lý HTTP (`switchToHttp`). Gateway và microservice cần lấy token từ chỗ khác ([bài 15](./15-websockets-microservices-cqrs.md#1-websocket)).

## 2. Passport

Passport tách "lấy và kiểm tra credential" thành **strategy**. `AuthGuard('jwt')` của `@nestjs/passport` chạy strategy tên `jwt`: trích token, verify chữ ký và `exp`, rồi gọi `validate(payload)`; giá trị trả về thành `req.user`, lỗi thành `401`.

```bash
npm i @nestjs/passport passport passport-jwt
npm i -D @types/passport-jwt
```

```ts
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
      algorithms: ['HS256'],
      ignoreExpiration: false,
    });
  }
  validate(payload: { sub: number; roles: string[] }) {   // chỉ chạy khi chữ ký đã hợp lệ
    return { id: payload.sub, roles: payload.roles };
  }
}

@Module({ imports: [PassportModule], providers: [JwtStrategy] })
export class PassportAuthModule {}

@UseGuards(AuthGuard('jwt'))        // AuthGuard của @nestjs/passport
@Get('me')
me(@Req() req: Request) { return req.user; }
```

Muốn khoá user có hiệu lực ngay thì tra DB trong `validate`, đổi lại mỗi request tốn một query.

| | Guard tự viết | Passport |
|---|---|---|
| Số dependency | Ít | Nhiều hơn |
| Đổi phương thức đăng nhập | Tự viết | Có sẵn hàng trăm strategy |
| Độ rõ | Thấy hết luồng | Ẩn sau strategy |

Trong docs NestJS hiện hành, Passport nằm ở mục recipe.

## 3. Phân quyền

| Mô hình | Câu hỏi | Công cụ |
|---|---|---|
| RBAC | Role có được làm không? | `RolesGuard` ([bài 05](./05-request-lifecycle.md#3-guard)) |
| ABAC / policy | User này với **bản ghi này**? | CASL hoặc policy trong service |

Thứ tự guard có ý nghĩa: guard global chạy theo thứ tự đăng ký, nên guard xác thực phải đứng trước `RolesGuard`, nếu không `req.user` chưa tồn tại.

Guard chạy trước khi dữ liệu được nạp; quyền trên **từng bản ghi** phải kiểm tra ở tầng service, nếu không sẽ bị **IDOR** (đổi id trên URL xem dữ liệu người khác):

```ts
async getInvoice(id: number, userId: number) {
  const invoice = await this.repo.findOneBy({ id, ownerId: userId }); // lọc theo chủ ngay trong query
  if (!invoice) throw new NotFoundException();
  return invoice;
}
```

Trả `404` thay vì `403` để không tiết lộ bản ghi có tồn tại. Cẩn thận `userId` là `undefined`: tuỳ ORM và cấu hình, điều kiện đó có thể bị bỏ khỏi `where`.

## 4. Password

Không lưu plaintext, không dùng SHA-256 trần: hàm nhanh cho phép thử hàng tỉ mật khẩu khi DB bị lộ. Dùng hàm **chậm, tốn bộ nhớ, có salt riêng từng user**: argon2id, scrypt hoặc bcrypt. Ví dụ với `node:crypto` và tham số OWASP khuyến nghị cho scrypt (N=2^17, r=8, p=1, khoảng 128 MiB mỗi lần):

```ts
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const params = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, params, (err, key) => (err ? reject(err) : resolve(key))));

export async function hash(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verify(password: string, stored: string) {
  const [salt, key] = stored.split(':') as [string, string];
  const actual = await derive(password, Buffer.from(salt, 'hex'));
  return timingSafeEqual(actual, Buffer.from(key, 'hex'));
}

const h = await hash('correct-horse');
console.log(await verify('correct-horse', h)); // true
console.log(await verify('wrong', h)); // false
```

Mặc định của Node là N=2^14, thấp hơn khuyến nghị; tăng N mà không tăng `maxmem` (mặc định 32 MiB) sẽ ném lỗi. Bản async chạy trên libuv thread pool nên không chặn event loop, nhưng pool mặc định chỉ 4 thread: nhiều login đồng thời sẽ xếp hàng và làm chậm cả việc khác dùng pool. Hệ thống thật nên lưu kèm tham số trong chuỗi hash để nâng cấp dần.

## 5. Hardening

```ts
const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.use(helmet());                                    // security headers
app.enableCors({ origin: ['https://app.example.com'], credentials: true });
app.set('trust proxy', 'loopback');                   // địa chỉ/dải của reverse proxy
app.useBodyParser('json', { limit: '100kb' });
```

Rate limit (`@nestjs/throttler` 6.x, `ttl` tính bằng **milliseconds**):

```ts
ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 100 }] }),
// providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }]

@Throttle({ default: { limit: 5, ttl: 60_000 } })   // siết riêng cho login
@Post('login')
login() {}

@SkipThrottle()
@Get('health')
health() {}
```

Guard đếm request theo **tracker** (mặc định là IP) và route trong cửa sổ `ttl`; vượt `limit` trả `429`. Hai chỗ hay sai:

- Sau proxy mà không cấu hình `trust proxy`, `req.ip` là IP của proxy: **mọi client chung một bộ đếm**. Tin quá rộng thì client giả `X-Forwarded-For` để né.
- Bộ đếm mặc định nằm trong bộ nhớ: nhiều instance thì giới hạn bị nhân theo số instance. Dùng storage chung (implement `ThrottlerStorage`, có provider Redis của cộng đồng).

Giới hạn theo IP không chặn được việc dò một tài khoản từ nhiều IP; login cần thêm giới hạn theo tài khoản.

Checklist:

- [ ] `ValidationPipe` với `whitelist` ([bài 06](./06-validation-and-serialization.md)).
- [ ] Query có tham số, không nối chuỗi.
- [ ] Cookie `httpOnly`, `secure`, `sameSite`; dùng cookie để xác thực thì phải chống **CSRF**.
- [ ] CORS liệt kê origin cụ thể. CORS không phải cơ chế xác thực: chỉ trình duyệt thực thi, `curl` không bị ảnh hưởng.
- [ ] Không trả stack trace, không log token.
- [ ] Cập nhật dependency (`npm audit`).

## 6. Câu hỏi phỏng vấn

> [!question]- Guard trong Nest dùng để làm gì?
> Quyết định request có được vào handler không, dựa trên `ExecutionContext` và metadata: xác thực, phân quyền.

> [!question]- Làm sao mặc định bảo vệ mọi route?
> Đăng ký guard bằng `APP_GUARD` và đánh dấu route mở bằng decorator `@Public()` đọc qua `Reflector`.

> [!question]- Payload JWT có bí mật không?
> Không. Nó chỉ được ký, ai có token đều đọc được. Chữ ký đảm bảo không bị sửa.

> [!question]- Thu hồi JWT thế nào?
> Access token ngắn hạn + refresh token lưu server để thu hồi; cần thu hồi ngay thì giữ denylist theo `jti` hoặc dùng session. Xem [Authentication](../auth/01-authentication.md).

> [!question]- RBAC đủ chưa?
> Chưa, còn phải kiểm tra quyền sở hữu từng bản ghi.

## Tham khảo

- [NestJS: Authentication](https://docs.nestjs.com/security/authentication) · [Authorization](https://docs.nestjs.com/security/authorization)
- [JWT module](https://github.com/nestjs/jwt)
- [Passport recipe](https://docs.nestjs.com/recipes/passport) · [Rate limiting](https://docs.nestjs.com/security/rate-limiting)
- [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [API Security Top 10](https://owasp.org/API-Security/)

---

Bài trước: [File upload và streaming](./13-file-upload-and-streaming.md) · Bài tiếp: [WebSocket, microservices, CQRS](./15-websockets-microservices-cqrs.md)
