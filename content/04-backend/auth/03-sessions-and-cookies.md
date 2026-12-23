---
title: "Session và cookie"
status: done
---

# Session và cookie

> [!summary] Tóm tắt 30 giây
> - **Session**: server giữ trạng thái đăng nhập, client chỉ giữ một **ID ngẫu nhiên** không mang ý nghĩa.
> - Cookie session chuẩn: `__Host-sid=...; Path=/; Secure; HttpOnly; SameSite=Lax`.
> - Tạo ID mới sau khi đăng nhập (chống **session fixation**), có **idle timeout** và **absolute timeout**.
> - Ưu điểm lớn nhất so với JWT: **thu hồi ngay**.

## Mục lục

- [1. Cơ chế](#1-cơ-chế)
- [2. Thuộc tính cookie](#2-thuộc-tính-cookie)
- [3. Session ID](#3-session-id)
- [4. Ví dụ hoàn chỉnh với node:sqlite](#4-ví-dụ-hoàn-chỉnh-với-nodesqlite)
- [5. Session fixation và hijacking](#5-session-fixation-và-hijacking)
- [6. Session trong NestJS](#6-session-trong-nestjs)
- [7. Session so với JWT](#7-session-so-với-jwt)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Cơ chế

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    participant St as Session store
    B->>S: POST /login
    S->>St: lưu hash(sid) kèm userId và hạn
    S-->>B: Set-Cookie __Host-sid
    B->>S: GET /me (Cookie tự gửi)
    S->>St: tìm hash(sid)
    St-->>S: userId
    S-->>B: 200
    B->>S: POST /logout
    S->>St: xoá session
    S-->>B: Set-Cookie xoá cookie
```

| Nơi lưu session | Ưu | Nhược |
|---|---|---|
| Bộ nhớ process | Đơn giản | Mất khi restart, không chạy nhiều instance |
| Redis | Nhanh, có TTL sẵn | Thêm một hạ tầng |
| Database SQL | Bền, dễ truy vấn "thiết bị đang đăng nhập" | Mỗi request một query |

`MemoryStore` mặc định của `express-session` không dành cho production.

## 2. Thuộc tính cookie

| Thuộc tính | Tác dụng |
|---|---|
| `HttpOnly` | JavaScript không đọc được (giảm thiệt hại khi bị XSS) |
| `Secure` | Chỉ gửi qua HTTPS |
| `SameSite=Strict` | Không gửi trong mọi request cross-site, kể cả bấm link từ trang khác |
| `SameSite=Lax` | Gửi khi điều hướng top-level bằng phương thức an toàn (GET) |
| `SameSite=None` | Gửi cả cross-site, bắt buộc kèm `Secure` |
| `Domain` | Bỏ trống thì cookie chỉ thuộc đúng host đó (hẹp nhất) |
| `Path` | Phạm vi đường dẫn, **không phải** biên giới bảo mật |
| `Max-Age` / `Expires` | Không đặt thì là session cookie của trình duyệt |
| `Partitioned` | Cookie third-party tách riêng theo site nhúng (CHIPS) |

**Tiền tố tên** được trình duyệt cưỡng chế:

- `__Secure-`: bắt buộc `Secure`.
- `__Host-`: bắt buộc `Secure`, `Path=/`, **không** có `Domain`. Nhờ đó subdomain khác không ghi đè được.

> [!warning] Đừng dựa vào mặc định của trình duyệt
> Hành vi khi thiếu `SameSite` khác nhau giữa các trình duyệt. Luôn ghi rõ.

**Same-site không phải same-origin.** `app.example.com` và `api.example.com` là hai **origin** khác nhau nhưng cùng một **site**, nên `SameSite` không chặn được request từ một subdomain bị chiếm.

## 3. Session ID

- Sinh bằng CSPRNG, đủ dài (`randomBytes(32)`).
- Không chứa thông tin (không phải userId, email, timestamp).
- Lưu **hash** của ID trong store: lộ database hay backup không cho phép mạo danh.
- Không đưa lên URL.

## 4. Ví dụ hoàn chỉnh với node:sqlite

```ts
// chạy: node session-store.ts
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';

const IDLE_MS = 30 * 60_000; // không hoạt động 30 phút
const ABSOLUTE_MS = 12 * 60 * 60_000; // tối đa 12 giờ dù hoạt động liên tục

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
)`);

const hash = (sid: string) => createHash('sha256').update(sid).digest('hex');

function create(userId: string, now: number): string {
  const sid = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(hash(sid), userId, now, now);
  return sid;
}

function resolve(sid: string, now: number): string | null {
  const row = db.prepare('SELECT * FROM sessions WHERE id_hash = ?').get(hash(sid)) as
    | { user_id: string; created_at: number; last_seen_at: number }
    | undefined;
  if (!row) return null;

  if (now - row.last_seen_at > IDLE_MS || now - row.created_at > ABSOLUTE_MS) {
    db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(hash(sid));
    return null;
  }
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id_hash = ?').run(now, hash(sid));
  return row.user_id;
}

const revokeAll = (userId: string) =>
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId).changes;

const cookie = (sid: string) =>
  `__Host-sid=${sid}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${ABSOLUTE_MS / 1000}`;

const t0 = 0;
const minute = 60_000;
const laptop = create('u1', t0);
const phone = create('u1', t0);

console.log(resolve(laptop, t0 + 20 * minute)); // u1
console.log(resolve(laptop, t0 + 45 * minute)); // u1
console.log(resolve(phone, t0 + 45 * minute)); // null
console.log(resolve('forged-id', t0)); // null
console.log(revokeAll('u1')); // 1
console.log(resolve(laptop, t0 + 46 * minute)); // null
console.log(cookie('abc'));
// __Host-sid=abc; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=43200
```

`laptop` sống qua mốc 45 phút vì có hoạt động ở phút 20 (idle timeout tính từ lần cuối), còn `phone` thì không.

## 5. Session fixation và hijacking

**Fixation**: kẻ tấn công khiến nạn nhân dùng một session ID mà họ biết trước, chờ nạn nhân đăng nhập. Cách chống: **cấp ID mới** sau đăng nhập và mỗi lần nâng quyền (bật MFA, đổi mật khẩu).

**Hijacking**: ID bị lấy trộm. Giảm bằng `HttpOnly`, `Secure`, thời hạn ngắn, yêu cầu xác thực lại cho thao tác nhạy cảm và cho user xem, thu hồi các phiên. **Device Bound Session Credentials** (gắn session với khoá trong phần cứng thiết bị) đang được triển khai dần ở trình duyệt, kiểm tra mức hỗ trợ trước khi dùng.

## 6. Session trong NestJS

Với `express-session` 1.19.0:

```ts
// main.ts
import session from 'express-session';

app.set('trust proxy', 1); // khi TLS kết thúc ở reverse proxy
app.use(
  session({
    name: '__Host-sid',
    secret: process.env.SESSION_SECRET!,
    store: redisStore, // không dùng MemoryStore
    resave: false,
    saveUninitialized: false, // không tạo session cho khách chưa làm gì
    rolling: true, // gia hạn idle timeout
    cookie: { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 30 * 60_000 },
  }),
);
```

```ts
@Post('login')
async login(@Body() dto: LoginDto, @Req() req: Request) {
  const user = await this.credentials.verify(dto.email, dto.password);
  await promisify(req.session.regenerate.bind(req.session))(); // chống fixation
  req.session.userId = user.id;
}

@Post('logout')
async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
  await promisify(req.session.destroy.bind(req.session))();
  res.clearCookie('__Host-sid', { path: '/', secure: true });
}
```

`rolling` chỉ cho idle timeout. Absolute timeout phải tự kiểm tra bằng thời điểm đăng nhập lưu trong session. `@nestjs/authentication` làm sẵn cả hai qua `idleTtl` và `absoluteTtl`, đặt cookie `__Host-sid` và lưu hash của token.

> [!note]
> Cookie tự gửi kèm request, nên dùng cookie là phải nghĩ tới [CSRF](06-token-storage-csrf-xss.md#4-csrf).

## 7. Session so với JWT

| | Session | JWT access token |
|---|---|---|
| Trạng thái ở server | Có | Không cần để verify |
| Thu hồi | Ngay | Chờ hết hạn hoặc cần denylist |
| Kích thước mỗi request | Vài chục byte | Vài trăm byte đến vài KB |
| Đổi quyền của user | Có hiệu lực ngay | Phải chờ token mới |
| Nhiều service độc lập | Cần store dùng chung | Verify bằng public key |

"Stateless dễ scale" thường bị thổi phồng: một lần đọc Redis rất rẻ, và hệ thống nghiêm túc vẫn cần trạng thái để thu hồi.

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Lưu `userId` thô trong cookie không ký | ID ngẫu nhiên trỏ tới dữ liệu phía server |
| Giữ nguyên session ID sau đăng nhập | `regenerate()` |
| Logout chỉ xoá cookie ở client | Xoá session ở server |
| `Domain=.example.com` cho tiện | Bỏ `Domain`, dùng `__Host-` |
| Đổi mật khẩu nhưng phiên cũ vẫn sống | Thu hồi mọi session khác |

## 9. Câu hỏi phỏng vấn

> [!question]- Chạy nhiều instance thì session để đâu?
> Ở store dùng chung (Redis, database). Sticky session chỉ là giải pháp tạm: instance chết thì mất phiên.

> [!question]- `HttpOnly` có chống được XSS không?
> Không. Nó ngăn script **đọc** cookie, nhưng script độc vẫn gửi được request mang cookie từ chính trang của bạn. Phải chống XSS từ gốc.

## Tham khảo

- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [MDN: Using HTTP cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies)
- [express-session](https://github.com/expressjs/session)

---

← [Password hashing: lưu mật khẩu đúng cách](02-password-hashing.md) · [JWT: cấu trúc, ký và kiểm tra](04-jwt.md) →
