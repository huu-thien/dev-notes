---
title: "NestJS: auth bằng guard, Passport, JWT và security"
status: done
---

# Auth và security

> [!summary] Tóm tắt 30 giây
> - **Authentication** (bạn là ai) và **authorization** (được làm gì) đều cài bằng **guard**.
> - Ba cách: package chính thức mới `@nestjs/authentication` + `@nestjs/authorization` (1.0, từ 9/2026), guard tự viết với `@nestjs/jwt`, hoặc Passport.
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

Docs NestJS hiện hành dạy auth bằng hai package mới, đều ở bản **1.0**:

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

- Cách nhận diện người dùng là các **credential provider** (session cookie, hoặc class kế thừa `JwtBearerProvider` có hàm `validate()`), đăng ký vào `AuthenticationRegistry`.
- Session mặc định nằm trong bộ nhớ; với `NODE_ENV=production` module không cho khởi động nếu chưa đăng ký store.

Package còn rất mới: đọc kỹ tài liệu và changelog trước khi chuyển một hệ thống đang chạy. Hai cách dưới đây vẫn phổ biến trong code hiện có và cho thấy rõ cơ chế.

## 1. Guard JWT tự viết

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

"Đóng mặc định" an toàn hơn: quên gắn decorator thì route bị khoá chứ không bị hở.

Lưu ý: `expiresIn` là **số** thì tính bằng giây; chuỗi như `'15m'` thì có đơn vị.

## 2. Passport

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
  validate(payload: { sub: number; roles: string[] }) {
    return { id: payload.sub, roles: payload.roles };   // gán vào req.user
  }
}

@Module({ imports: [PassportModule], providers: [JwtStrategy] })
export class PassportAuthModule {}

@UseGuards(AuthGuard('jwt'))        // AuthGuard của @nestjs/passport
@Get('me')
me(@Req() req: Request) { return req.user; }
```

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

Guard chỉ thấy role; quyền trên **từng bản ghi** phải kiểm tra sau khi nạp dữ liệu, nếu không sẽ bị **IDOR** (đổi id trên URL xem dữ liệu người khác):

```ts
async getInvoice(id: number, userId: number) {
  const invoice = await this.repo.findOneBy({ id, ownerId: userId }); // lọc theo chủ ngay trong query
  if (!invoice) throw new NotFoundException();
  return invoice;
}
```

## 4. Password

Không lưu plaintext, không dùng SHA-256 trần. Dùng hàm chậm có salt: argon2id, scrypt hoặc bcrypt. Ví dụ với `node:crypto`:

```ts
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;

export async function hash(password: string) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verify(password: string, stored: string) {
  const [salt, key] = stored.split(':') as [string, string];
  const actual = await scryptAsync(password, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(actual, Buffer.from(key, 'hex'));
}

const h = await hash('correct-horse');
console.log(await verify('correct-horse', h)); // true
console.log(await verify('wrong', h)); // false
```

## 5. Hardening

```ts
const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.use(helmet());                                    // security headers
app.enableCors({ origin: ['https://app.example.com'], credentials: true });
app.set('trust proxy', 'loopback');                   // sau reverse proxy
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

Nhiều instance cần storage dùng chung (implement `ThrottlerStorage`, có provider Redis của cộng đồng), nếu không giới hạn bị nhân theo số instance.

Checklist:

- [ ] `ValidationPipe` với `whitelist` ([bài 06](./06-validation-and-serialization.md)).
- [ ] Query có tham số, không nối chuỗi.
- [ ] Cookie `httpOnly`, `secure`, `sameSite`; dùng cookie để xác thực thì phải chống **CSRF**.
- [ ] CORS liệt kê origin cụ thể. CORS không phải cơ chế xác thực.
- [ ] Không trả stack trace, không log token.
- [ ] Cập nhật dependency (`npm audit`).

## 6. Câu hỏi phỏng vấn

> [!question]- Guard trong Nest dùng để làm gì?
> Quyết định request có được vào handler không, dựa trên `ExecutionContext` và metadata: xác thực, phân quyền.

> [!question]- Làm sao mặc định bảo vệ mọi route?
> Đăng ký guard bằng `APP_GUARD` và đánh dấu route mở bằng decorator `@Public()` đọc qua `Reflector`.

> [!question]- Thu hồi JWT thế nào?
> Access token ngắn hạn + refresh token lưu server để thu hồi; cần thu hồi ngay thì giữ denylist theo `jti` hoặc dùng session. Xem [Authentication](../auth/01-authentication.md).

> [!question]- RBAC đủ chưa?
> Chưa, còn phải kiểm tra quyền sở hữu từng bản ghi.

## Tham khảo

- [NestJS: Authentication](https://docs.nestjs.com/security/authentication) · [Authorization](https://docs.nestjs.com/security/authorization)
- [JWT module](https://github.com/nestjs/jwt)
- [Passport recipe](https://docs.nestjs.com/recipes/passport) · [Rate limiting](https://docs.nestjs.com/security/rate-limiting)
- [OWASP API Security Top 10](https://owasp.org/API-Security/)

---

Bài trước: [File upload và streaming](./13-file-upload-and-streaming.md) · Bài tiếp: [WebSocket, microservices, CQRS](./15-websockets-microservices-cqrs.md)
