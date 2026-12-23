---
title: "Access token và refresh token: rotation, reuse detection, tự động làm mới"
status: done
---

# Access token và refresh token

> [!summary] Tóm tắt 30 giây
> - **Access token**: sống ngắn (5 đến 15 phút, một số hệ thống tới 1 giờ), gửi kèm mỗi request API.
> - **Refresh token**: sống dài (vài ngày đến vài tuần), chỉ gửi tới endpoint refresh, **lưu ở server dạng hash** để thu hồi được.
> - **Rotation**: mỗi refresh token dùng một lần. **Reuse detection**: token đã dùng xuất hiện lại thì thu hồi cả "family".
> - Client phải gộp các lần refresh đồng thời thành **một** (single-flight).

## Mục lục

- [1. Vì sao cần hai token](#1-vì-sao-cần-hai-token)
- [2. Rotation và reuse detection](#2-rotation-và-reuse-detection)
- [3. Cài đặt server](#3-cài-đặt-server)
- [4. Client: tự động refresh đúng cách](#4-client-tự-động-refresh-đúng-cách)
- [5. Phía server: endpoint refresh trong NestJS](#5-phía-server-endpoint-refresh-trong-nestjs)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần hai token

| | Access token | Refresh token |
|---|---|---|
| Gửi tới | Resource server (API) | Chỉ authorization server |
| Tần suất lộ diện | Mỗi request | Thỉnh thoảng |
| Định dạng | Thường là JWT | Chuỗi ngẫu nhiên (opaque) |
| Kiểm tra | Chữ ký, không cần DB | Tra DB |
| Thu hồi | Chờ hết hạn | Ngay |

Token bị lộ nhiều nhất thì sống ngắn nhất. Token sống lâu thì ít đi lại và thu hồi được.

```mermaid
sequenceDiagram
    participant C as Client
    participant A as Auth server
    participant API as API
    C->>A: login
    A-->>C: AT1 + RT1
    C->>API: AT1
    API-->>C: 200
    Note over C,API: AT1 hết hạn
    C->>API: AT1
    API-->>C: 401
    C->>A: refresh (RT1)
    A->>A: RT1 đánh dấu đã dùng
    A-->>C: AT2 + RT2
    C->>API: AT2
    API-->>C: 200
```

## 2. Rotation và reuse detection

Khi refresh token bị sao chép, sẽ có hai bên cùng giữ nó. Với rotation, sớm muộn một bên sẽ trình ra token **đã dùng**. Server không biết ai là kẻ trộm, nên thu hồi **toàn bộ family** (mọi token sinh ra từ lần đăng nhập đó): cả hai phải đăng nhập lại.

```mermaid
flowchart TD
    R["Nhận refresh token"] --> F{"Tìm thấy hash?"}
    F -- "Không" --> X["401"]
    F -- "Có" --> E{"Hết hạn hoặc family đã thu hồi?"}
    E -- "Có" --> X
    E -- "Không" --> U{"Đã dùng?"}
    U -- "Rồi" --> K["Thu hồi cả family, ghi cảnh báo, 401"]
    U -- "Chưa" --> N["Đánh dấu đã dùng, phát token mới cùng family"]
```

[RFC 9700](https://www.rfc-editor.org/rfc/rfc9700) yêu cầu refresh token của **public client** (SPA, mobile) phải được rotation hoặc **sender-constrained** (DPoP, mTLS).

## 3. Cài đặt server

```ts
// chạy: node refresh.ts
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

const TTL_MS = 14 * 24 * 60 * 60_000;
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE refresh_tokens (
  hash TEXT PRIMARY KEY,
  family TEXT NOT NULL,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  revoked INTEGER NOT NULL DEFAULT 0
)`);

const hash = (t: string) => createHash('sha256').update(t).digest('hex');

function issue(userId: string, family = randomUUID(), expiresAt = Date.now() + TTL_MS) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO refresh_tokens (hash, family, user_id, expires_at) VALUES (?, ?, ?, ?)')
    .run(hash(token), family, userId, expiresAt);
  return token;
}

function revokeFamily(family: string) {
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE family = ?').run(family);
}

type Row = { family: string; user_id: string; expires_at: number; used_at: number | null; revoked: number };

function rotate(token: string) {
  const row = db.prepare('SELECT * FROM refresh_tokens WHERE hash = ?').get(hash(token)) as Row | undefined;
  if (!row || row.revoked || row.expires_at <= Date.now()) return { error: 'invalid' };

  // UPDATE có điều kiện: chỉ một request giành được token, kể cả khi chạy song song
  const claimed = db
    .prepare('UPDATE refresh_tokens SET used_at = ? WHERE hash = ? AND used_at IS NULL')
    .run(Date.now(), hash(token)).changes;
  if (claimed === 0) {
    revokeFamily(row.family);
    return { error: 'reuse_detected' };
  }
  // giữ nguyên expires_at: family có tuổi thọ tuyệt đối, không gia hạn mãi
  return { token: issue(row.user_id, row.family, row.expires_at) };
}

const rt1 = issue('u1');
const second = rotate(rt1);
console.log(typeof second.token); // string
console.log(rotate(rt1).error); // reuse_detected
console.log(rotate(second.token!).error); // invalid
console.log(rotate('garbage').error); // invalid
```

Dòng thứ ba: `rt2` vốn chưa dùng nhưng cũng chết vì cùng family.

Những điểm cần nhớ khi đưa vào production:

- Rotate trong **một transaction** (đánh dấu cũ và tạo mới).
- **Grace period**: mạng chập chờn làm client mất response rồi gửi lại token cũ. Một số hệ thống cho phép dùng lại trong vài giây. Đây là đánh đổi: nới càng rộng càng yếu.
- Thu hồi family khi logout, đổi mật khẩu, user bị khoá.
- Dọn bản ghi hết hạn định kỳ.

Trong NestJS 12, `TokenService` của `@nestjs/authentication` đã làm: refresh token opaque lưu dạng hash, dùng một lần, gặp token đã dùng thì thu hồi family, lỗi trả `401`.

## 4. Client: tự động refresh đúng cách

Ý tưởng: khi gặp `401` do token hết hạn, gọi refresh, rồi gửi lại request cũ. Có ba cái bẫy:

| Bẫy | Hậu quả | Cách tránh |
|---|---|---|
| 10 request cùng nhận `401` | 10 lần refresh; với rotation thì bị coi là **reuse** và bị đăng xuất | Giữ **một promise** chung |
| Không xoá promise sau khi xong | Lần hết hạn sau dùng lại kết quả cũ → lặp vô hạn | `finally` đặt về `null` |
| Retry không giới hạn, hoặc refresh cũng bị interceptor bắt | Lặp vô hạn | Đánh dấu request đã retry, loại trừ endpoint refresh |

```ts
// chạy: node single-flight.ts
let accessToken = 'expired';
let refreshCalls = 0;
let refreshPromise: Promise<string> | null = null;

async function callRefreshEndpoint(): Promise<string> {
  refreshCalls++;
  await new Promise((r) => setTimeout(r, 20));
  return `token-${refreshCalls}`;
}

function refreshOnce(): Promise<string> {
  refreshPromise ??= callRefreshEndpoint()
    .then((t) => (accessToken = t))
    .finally(() => (refreshPromise = null));
  return refreshPromise;
}

const api = async (token: string) => (token.startsWith('token-') ? 200 : 401);

async function request(): Promise<number> {
  const sentWith = accessToken;
  const status = await api(sentWith);
  if (status !== 401) return status;
  // nếu request khác đã làm mới xong trong lúc mình chờ thì không refresh nữa
  if (accessToken === sentWith) await refreshOnce();
  return api(accessToken); // chỉ thử lại MỘT lần
}

const results = await Promise.all(Array.from({ length: 10 }, request));
console.log(results.every((s) => s === 200)); // true
console.log(refreshCalls); // 1

accessToken = 'expired-again';
console.log(await request()); // 200
console.log(refreshCalls); // 2
```

### Với axios interceptor

```ts
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'; // axios 1.22.0

const api = axios.create({ baseURL: '/api' });
const auth = axios.create({ baseURL: '/api' }); // instance riêng, KHÔNG có interceptor này

let accessToken: string | null = null; // giữ trong bộ nhớ
let refreshing: Promise<string> | null = null;

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

api.interceptors.response.use(undefined, async (error: AxiosError<{ code?: string }>) => {
  const config = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
  const expired = error.response?.status === 401 && error.response.data?.code === 'ACCESS_TOKEN_EXPIRED';
  if (!config || !expired || config._retried) throw error;
  config._retried = true;

  refreshing ??= auth
    .post<{ accessToken: string }>('/auth/refresh') // refresh token đi trong cookie HttpOnly
    .then((res) => (accessToken = res.data.accessToken))
    .catch((refreshError) => {
      accessToken = null; // refresh hỏng: kết thúc phiên
      window.location.assign('/login');
      throw refreshError;
    })
    .finally(() => (refreshing = null));

  await refreshing;
  return api(config); // request interceptor gắn token mới
});
```

Chú ý header nằm ở `config.headers.Authorization` (không phải `config.Authorization`), và phải **`return`** lời gọi lại để caller nhận được kết quả.

**Nhiều tab** cùng refresh cũng gây reuse: dùng [Web Locks API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) (`navigator.locks.request`) để chỉ một tab refresh, rồi chia sẻ kết quả qua `BroadcastChannel`. Với mô hình [BFF](06-token-storage-csrf-xss.md#3-bff-backend-for-frontend), việc này nằm ở server.

## 5. Phía server: endpoint refresh trong NestJS

```ts
@Public(true)
@Post('refresh')
@HttpCode(200)
async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
  const result = await this.tokens.rotate(req.cookies['__Secure-rt']);
  if (result.error) throw new UnauthorizedException({ code: 'REFRESH_FAILED' });

  res.cookie('__Secure-rt', result.refreshToken, {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/auth', // chỉ gửi tới endpoint auth
  });
  return { accessToken: result.accessToken };
}
```

`req.cookies` cần middleware `cookie-parser`. Endpoint dùng cookie nên phải [chống CSRF](06-token-storage-csrf-xss.md#4-csrf).

## 6. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Refresh token là JWT sống 1 năm, không lưu ở server | Opaque, lưu hash, thu hồi được |
| Lưu cả hai token trong `localStorage` | Xem [bài lưu token](06-token-storage-csrf-xss.md) |
| Refresh khi gặp mọi lỗi `401` | Chỉ khi mã lỗi là token hết hạn |
| Gia hạn refresh token vô hạn mỗi lần dùng | Có absolute lifetime |
| Client tự tính hết hạn rồi tin đồng hồ máy | Refresh sớm chỉ là tối ưu, vẫn xử lý `401` |

## 7. Câu hỏi phỏng vấn

> [!question]- Trang gọi 10 API cùng lúc khi access token hết hạn, xử lý thế nào?
> Lưu promise refresh dùng chung: request đầu tạo, các request sau `await` cùng promise, xong thì đặt lại `null`, mỗi request chỉ retry một lần.

> [!question]- Reuse detection giải quyết điều gì?
> Phát hiện refresh token bị sao chép: token dùng một lần mà xuất hiện hai lần thì chắc chắn có hai nơi giữ (hoặc client gửi lại), server huỷ cả family.

> [!question]- Refresh token cũng bị lộ thì sao?
> Rotation giới hạn thời gian khai thác và giúp phát hiện. Muốn chặn dùng token lấy trộm thì dùng sender-constrained token (DPoP, mTLS).

## Tham khảo

- [RFC 9700, OAuth 2.0 Security BCP](https://www.rfc-editor.org/rfc/rfc9700)
- [OAuth 2.1 draft](https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/)
- [Axios interceptors](https://axios-http.com/docs/interceptors)

---

← [JWT: cấu trúc, ký và kiểm tra](04-jwt.md) · [Lưu token ở đâu, CSRF, XSS và CORS](06-token-storage-csrf-xss.md) →
