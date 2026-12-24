---
title: "Session và cookie"
status: done
---

# Session và cookie

> [!summary] Tóm tắt
> - **Session**: server giữ trạng thái đăng nhập, client chỉ giữ một **ID ngẫu nhiên** không mang ý nghĩa.
> - Cookie session chuẩn: `__Host-sid=...; Path=/; Secure; HttpOnly; SameSite=Lax`.
> - Thuộc tính cookie là luật để **browser** quyết định gửi cookie khi nào và cho ai đọc; server nhận lại chỉ có `tên=giá trị`.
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

Trên dây, toàn bộ cơ chế là hai header:

```http
HTTP/1.1 200 OK
Set-Cookie: __Host-sid=Qm9x…k2; Path=/; Secure; HttpOnly; SameSite=Lax

GET /me HTTP/1.1
Cookie: __Host-sid=Qm9x…k2
```

Mỗi request có xác thực, server làm: lấy `sid` từ header `Cookie` → hash → tìm trong store theo khoá chính → kiểm tra hạn → gắn `userId` vào request. Đây là một lần tra theo khoá, O(1) với Redis hoặc O(log n) với index B-tree. Vì `sid` không chứa gì, mọi thay đổi ở store (xoá, đổi quyền, khoá user) có hiệu lực ngay ở request kế tiếp.

| Nơi lưu session | Ưu | Nhược |
|---|---|---|
| Bộ nhớ process | Đơn giản | Mất khi restart, không chạy nhiều instance |
| Redis | Nhanh, có TTL sẵn | Thêm một hạ tầng |
| Database SQL | Bền, dễ truy vấn "thiết bị đang đăng nhập" | Mỗi request một query |

`MemoryStore` mặc định của `express-session` không dành cho production: nó không dọn session hết hạn một cách triệt để nên bộ nhớ tăng dần, và hai instance không thấy session của nhau.

Store trở thành thành phần bắt buộc của mọi request: Redis chết thì không ai xác thực được, Redis không persistence bị restart thì mọi người bị đăng xuất. Với Redis, một thiết kế thường dùng là `sess:{hash}` chứa dữ liệu session kèm TTL bằng idle timeout, cộng một set `user-sess:{userId}` để thu hồi mọi phiên của một user.

## 2. Thuộc tính cookie

| Thuộc tính | Tác dụng |
|---|---|
| `HttpOnly` | JavaScript không đọc được (giảm thiệt hại khi bị XSS) |
| `Secure` | Chỉ gửi qua HTTPS |
| `SameSite=Strict` | Không gửi trong mọi request cross-site, kể cả bấm link từ trang khác |
| `SameSite=Lax` | Request cross-site chỉ gửi khi điều hướng top-level bằng phương thức an toàn (GET) |
| `SameSite=None` | Gửi cả cross-site, bắt buộc kèm `Secure` |
| `Domain` | Bỏ trống thì cookie chỉ thuộc đúng host đó (hẹp nhất) |
| `Path` | Phạm vi đường dẫn, **không phải** biên giới bảo mật |
| `Max-Age` / `Expires` | Không đặt thì là session cookie của trình duyệt |
| `Partitioned` | Cookie third-party tách riêng theo site nhúng (CHIPS) |

`SameSite` xét **site của trang khởi tạo request** so với site của đích. Với cookie của `bank.example`:

| Tình huống | `Strict` | `Lax` | `None` |
|---|---|---|---|
| Đang ở `bank.example`, gọi `POST /transfer` | Gửi | Gửi | Gửi |
| Bấm link từ trang webmail sang `bank.example` | Không | Gửi | Gửi |
| Form `POST` từ `evil.test` | Không | Không | Gửi |
| `fetch` hoặc `<img>` từ `evil.test` | Không | Không | Gửi (trừ khi browser chặn third-party cookie) |

Dòng thứ hai là lý do `Strict` gây khó chịu: user bấm link vào app và thấy như chưa đăng nhập ở lần tải đầu. Vì vậy session chính thường dùng `Lax`.

**Tiền tố tên** được trình duyệt cưỡng chế:

- `__Secure-`: bắt buộc `Secure`.
- `__Host-`: bắt buộc `Secure`, `Path=/`, **không** có `Domain`. Nhờ đó subdomain khác không ghi đè được.

Vấn đề mà `__Host-` giải quyết: header `Cookie` không cho server biết cookie được đặt bởi host nào. Nếu `blog.example.com` bị chiếm, nó có thể gửi `Set-Cookie: sid=<giá trị của kẻ tấn công>; Domain=example.com`, và `app.example.com` sẽ nhận cookie đó cùng với (hoặc thay cho) cookie thật (**cookie tossing**). Browser từ chối mọi cookie tên `__Host-...` có `Domain`, nên đường này bị đóng.

> [!warning] Đừng dựa vào mặc định của trình duyệt
> Hành vi khi thiếu `SameSite` khác nhau giữa các trình duyệt. Luôn ghi rõ.

**Same-site không phải same-origin.** `app.example.com` và `api.example.com` là hai **origin** khác nhau nhưng cùng một **site**, nên `SameSite` không chặn được request từ một subdomain bị chiếm.

Xoá cookie là gửi lại `Set-Cookie` cùng tên, cùng `Domain` và `Path`, với `Max-Age=0`. Sai `Path` thì browser coi là cookie khác và cookie cũ vẫn còn. Cookie cũng bị giới hạn kích thước (khoảng 4 KB mỗi cookie) và đi kèm mọi request khớp phạm vi.

## 3. Session ID

- Sinh bằng CSPRNG, đủ dài (`randomBytes(32)`). Đoán đúng một ID là đăng nhập được, nên nó phải không thể đoán; `Math.random()`, số tự tăng hay timestamp đều không đạt.
- Không chứa thông tin (không phải userId, email, timestamp).
- Lưu **hash** của ID trong store: lộ database hay backup không cho phép mạo danh, vì cookie phải chứa ID gốc.
- Không đưa lên URL.

Ở đây dùng SHA-256 là đủ, khác với [mật khẩu](02-password-hashing.md): đầu vào có 256 bit ngẫu nhiên, không có "từ điển" nào để thử, và phép hash phải rẻ vì chạy ở mọi request. Hash cũng cho phép tra thẳng bằng index mà không cần salt.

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

Trạng thái bảng theo thời gian (phút):

| Thời điểm | Thao tác | `laptop.last_seen` | `phone.last_seen` | Kết quả |
|---|---|---|---|---|
| 0 | tạo hai session | 0 | 0 | |
| 20 | laptop request | 20 | 0 | 20 ≤ 30: hợp lệ |
| 45 | laptop request | 45 | 0 | 45 − 20 = 25 ≤ 30: hợp lệ |
| 45 | phone request | 45 | (xoá) | 45 − 0 > 30: hết idle |
| sau đó | `revokeAll('u1')` | (xoá) | | chỉ còn 1 dòng để xoá |

`laptop` sống qua mốc 45 phút vì có hoạt động ở phút 20 (idle timeout tính từ lần cuối), còn `phone` thì không. Absolute timeout chặn trường hợp kẻ lấy trộm cookie cứ gửi request đều đặn để giữ phiên sống mãi.

`Max-Age` trên cookie chỉ để browser tự dọn; server mới là nơi quyết định hạn, vì client có thể giữ cookie bao lâu tuỳ ý. Khi tải lớn, việc ghi `last_seen_at` ở **mọi** request thành điểm nghẽn: chỉ ghi khi giá trị cũ hơn một ngưỡng (ví dụ 1 phút), đổi lại idle timeout sai số tối đa bằng ngưỡng đó.

## 5. Session fixation và hijacking

**Fixation**: kẻ tấn công khiến nạn nhân dùng một session ID mà họ biết trước, chờ nạn nhân đăng nhập:

| Bước | Kẻ tấn công | Nạn nhân | Store |
|---|---|---|---|
| 1 | Mở app, nhận `sid=S1` | | `S1 → khách` |
| 2 | Cài `S1` vào browser nạn nhân (qua subdomain bị chiếm, XSS, hoặc URL nếu app nhận sid từ URL) | cookie `sid=S1` | |
| 3 | | Đăng nhập | Nếu giữ nguyên ID: `S1 → nạn nhân` |
| 4 | Gửi request với `sid=S1` | | Được coi là nạn nhân |

Cách chống: **cấp ID mới** sau đăng nhập và mỗi lần nâng quyền (bật MFA, đổi mật khẩu). Ở bước 3, server huỷ `S1` và tạo `S2`, chỉ browser nạn nhân nhận được `S2`.

**Hijacking**: ID bị lấy trộm sau khi đã đăng nhập (malware đọc cookie trên máy, log ghi cả header `Cookie`, XSS khi thiếu `HttpOnly`). Server không phân biệt được hai người cùng gửi một ID. Giảm bằng `HttpOnly`, `Secure`, thời hạn ngắn, yêu cầu xác thực lại cho thao tác nhạy cảm và cho user xem, thu hồi các phiên. Gắn cứng session với IP thì user di động bị đăng xuất liên tục, nên thường chỉ dùng thay đổi IP hay User-Agent làm tín hiệu cảnh báo. **Device Bound Session Credentials** (gắn session với khoá trong phần cứng thiết bị) đang được triển khai dần ở trình duyệt, kiểm tra mức hỗ trợ trước khi dùng.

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

Ba điểm về cơ chế:

- `secret` dùng để **ký** cookie (giá trị dạng `s:<sid>.<hmac>`), giúp loại ID bịa mà không cần hỏi store. Nó không mã hoá gì.
- `express-session` đưa ID **nguyên dạng** cho store, không tự hash. Muốn store chỉ giữ hash thì phải làm trong lớp store.
- Thiếu `trust proxy` khi proxy kết thúc TLS, Express thấy kết nối là HTTP và **không gửi** cookie `secure`: đăng nhập trả `200` nhưng request sau vẫn là khách.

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

`express-session` đọc cả object session đầu request và ghi lại cả object ở cuối nếu có thay đổi. Hai request song song của cùng user (một thêm vào giỏ, một đổi ngôn ngữ) có thể đè mất thay đổi của nhau (**lost update**). Chỉ để trong session những thứ về danh tính; dữ liệu nghiệp vụ để ở database.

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

"Stateless dễ scale" thường bị thổi phồng: một lần đọc Redis rất rẻ, và hệ thống nghiêm túc vẫn cần trạng thái để thu hồi. JWT đáng dùng khi bên verify không nên hoặc không thể truy cập store của bên phát hành, ví dụ nhiều service hoặc API của tổ chức khác.

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Lưu `userId` thô trong cookie không ký | ID ngẫu nhiên trỏ tới dữ liệu phía server |
| Giữ nguyên session ID sau đăng nhập | `regenerate()` |
| Logout chỉ xoá cookie ở client | Xoá session ở server |
| `Domain=.example.com` cho tiện | Bỏ `Domain`, dùng `__Host-` |
| Đổi mật khẩu nhưng phiên cũ vẫn sống | Thu hồi mọi session khác |

Khi cookie "không hoạt động", kiểm tra theo thứ tự trong DevTools: response có `Set-Cookie` không; browser có đánh dấu cookie bị chặn không và vì lý do gì; request sau có header `Cookie` không; với `fetch` cross-origin đã đặt `credentials: 'include'` và CORS cho phép credentials chưa; store có key tương ứng không.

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
