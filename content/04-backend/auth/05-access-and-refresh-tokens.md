---
title: "Access token và refresh token: rotation, reuse detection, tự động làm mới"
status: done
---

# Access token và refresh token

> [!summary] Tóm tắt
> - **Access token**: sống ngắn (5 đến 15 phút, một số hệ thống tới 1 giờ), gửi kèm mỗi request API.
> - **Refresh token**: sống dài (vài ngày đến vài tuần), chỉ gửi tới endpoint refresh, **lưu ở server dạng hash** để thu hồi được.
> - **Rotation**: mỗi refresh token dùng một lần. **Reuse detection**: token đã dùng xuất hiện lại thì thu hồi cả "family".
> - Reuse detection không ngăn được lần dùng trộm đầu tiên; nó giới hạn thời gian kẻ trộm giữ được quyền.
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

Một token duy nhất buộc bạn chọn giữa hai điều xấu. Sống ngắn thì user phải đăng nhập lại mỗi 15 phút. Sống dài mà verify không cần database thì token lộ dùng được nhiều tuần, không thu hồi được. Tách hai token cho phép đường đi thường xuyên thì rẻ (chỉ verify chữ ký), còn đường thu hồi (refresh) thì có trạng thái nhưng hiếm khi chạy: với hạn 15 phút, một user hoạt động liên tục chỉ chạm database cho việc này 4 lần mỗi giờ.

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

Thu hồi refresh token (logout, khoá user) không chạm tới access token đã phát: AT2 vẫn được nhận đến `exp`. Thời hạn access token chính là độ trễ thu hồi bạn chấp nhận.

## 2. Rotation và reuse detection

Refresh token là bearer token: ai cầm là dùng được, và server không phân biệt được bản gốc với bản sao. **Rotation** đổi token ở mỗi lần dùng, nên khi bị sao chép, hai bên cùng giữ một token chỉ dùng được một lần. Sớm muộn một bên sẽ trình ra token **đã dùng**. Server không biết ai là kẻ trộm, nên thu hồi **toàn bộ family** (mọi token sinh ra từ lần đăng nhập đó): cả hai phải đăng nhập lại.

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

Bản ghi đã dùng phải được **giữ lại** (đến hết hạn của family). Nếu xoá ngay khi rotate thì token cũ quay lại chỉ là "không tìm thấy", server mất khả năng phát hiện.

**Timeline A: kẻ trộm dùng trước**

| Giờ | Sự kiện | RT1 | RT2 | RT3 |
|---|---|---|---|---|
| 09:00 | Nạn nhân đăng nhập | chưa dùng | | |
| 09:05 | Kẻ trộm sao chép RT1 | chưa dùng | | |
| 09:10 | Kẻ trộm refresh RT1, nhận RT2 | **đã dùng** | chưa dùng | |
| 09:15 | Nạn nhân refresh RT1: **reuse** | thu hồi | thu hồi | |

Kẻ trộm có quyền từ 09:10. Sau 09:15 RT2 chết, họ còn lại access token đến hết hạn.

**Timeline B: nạn nhân dùng trước**

| Giờ | Sự kiện | RT1 | RT2 |
|---|---|---|---|
| 09:05 | Kẻ trộm sao chép RT1 | chưa dùng | |
| 09:10 | Nạn nhân refresh RT1, nhận RT2 | **đã dùng** | chưa dùng |
| 09:20 | Kẻ trộm refresh RT1: **reuse** | thu hồi | thu hồi |

Kẻ trộm không lấy được gì, nhưng nạn nhân bị đăng xuất.

**Điểm mù**: việc phát hiện cần **cả hai** bên cùng trình token. Nếu ở timeline A nạn nhân đóng app và không quay lại, kẻ trộm cứ rotate tiếp RT2 → RT3 → … mà không ai biết. Vì vậy cần thêm **absolute lifetime** cho family (token mới không được gia hạn vượt hạn ban đầu) và **idle timeout** (không dùng một thời gian thì chết). Nếu kẻ trộm là malware đang nằm trên máy, nó lấy được token mới nhất liên tục và rotation gần như không giúp gì.

[RFC 9700](https://www.rfc-editor.org/rfc/rfc9700) yêu cầu refresh token của **public client** (SPA, mobile) phải được rotation hoặc **sender-constrained** (DPoP, mTLS). Với sender-constrained, request refresh phải kèm bằng chứng giữ private key, nên chuỗi token bị sao chép một mình là vô dụng.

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

function issue(userId: string, family: string = randomUUID(), expiresAt = Date.now() + TTL_MS) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO refresh_tokens (hash, family, user_id, expires_at) VALUES (?, ?, ?, ?)')
    .run(hash(token), family, userId, expiresAt);
  return token;
}

function revokeFamily(family: string) {
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE family = ?').run(family);
}

type Row = { family: string; user_id: string; expires_at: number; used_at: number | null; revoked: number };

function rotate(token: string): { token?: string; error?: 'invalid' | 'reuse_detected' } {
  const row = db.prepare('SELECT * FROM refresh_tokens WHERE hash = ?').get(hash(token)) as Row | undefined;
  if (!row || row.revoked || row.expires_at <= Date.now()) return { error: 'invalid' };

  db.exec('BEGIN IMMEDIATE'); // đánh dấu cũ và tạo mới: cùng thành công hoặc cùng huỷ
  try {
    // UPDATE có điều kiện: chỉ một request giành được token, kể cả khi chạy song song
    const claimed = db
      .prepare('UPDATE refresh_tokens SET used_at = ? WHERE hash = ? AND used_at IS NULL')
      .run(Date.now(), hash(token)).changes;
    if (claimed === 0) {
      revokeFamily(row.family);
      db.exec('COMMIT');
      return { error: 'reuse_detected' };
    }
    // giữ nguyên expires_at: family có tuổi thọ tuyệt đối, không gia hạn mãi
    const next = issue(row.user_id, row.family, row.expires_at);
    db.exec('COMMIT');
    return { token: next };
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

const rt1 = issue('u1');
const second = rotate(rt1);
console.log(typeof second.token); // string
console.log(rotate(rt1).error); // reuse_detected
console.log(rotate(second.token!).error); // invalid
console.log(rotate('garbage').error); // invalid
```

Dòng thứ ba: `rt2` vốn chưa dùng nhưng cũng chết vì cùng family.

Hai chi tiết quyết định tính đúng đắn:

- **Không** viết `if (row.used_at === null) { ... UPDATE ... }`. Hai request song song đều đọc thấy `null` rồi cùng phát token, family tách làm hai nhánh mà không ai bị phát hiện. Điều kiện `used_at IS NULL` nằm trong `UPDATE` khiến database tuần tự hoá: một request nhận `changes = 1`, request kia nhận `0`.
- Thiếu transaction, process chết giữa `UPDATE` và `INSERT` để lại token cũ đã dùng mà không có token mới; lần thử lại của client bị coi là reuse.

Những điểm cần nhớ khi đưa vào production:

- **Grace period**: mạng chập chờn làm client mất response rồi gửi lại token cũ. Server đã rotate, client chưa biết:

| Bước | Client giữ | Server |
|---|---|---|
| Gửi refresh(RT1) | RT1 | RT1 đã dùng, phát RT2 |
| Response mất trên đường | RT1 | RT2 chưa ai nhận |
| Gửi lại RT1 | RT1 | Không có grace: reuse, đăng xuất |

  Một số hệ thống cho phép dùng lại trong vài giây, phát thêm token trong cùng family (vì chỉ lưu hash nên không trả lại RT2 cũ được). Đây là đánh đổi: nới càng rộng càng yếu, kẻ trộm dùng lại trong cửa sổ đó không bị phát hiện.
- Thu hồi family khi logout, đổi mật khẩu, user bị khoá.
- Dọn bản ghi **hết hạn** định kỳ (không dọn bản ghi đã dùng mà còn hạn).
- Log sự kiện reuse kèm `userId`, `family`, IP, User-Agent. Reuse tăng đột biến thường là bug client (refresh song song) hơn là bị tấn công; đối chiếu hai lần gọi cách nhau bao lâu và có cùng IP/User-Agent không.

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

Diễn biến với 10 request: cả 10 gửi `expired`, cả 10 nhận `401`. Request đầu tiên xử lý `401` thấy `refreshPromise` là `null` nên tạo nó; 9 request sau nhận lại đúng promise đó vì JavaScript chạy một thread, không ai chen giữa phép kiểm tra và phép gán của `??=`. Phép so `accessToken === sentWith` xử lý request có `401` về **muộn**, sau khi promise đã bị xoá: token đã đổi nên chỉ cần gửi lại.

### Với axios interceptor

```ts
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'; // axios 1.22.0

const api = axios.create({ baseURL: '/api' });
const auth = axios.create({ baseURL: '/api' }); // instance riêng, KHÔNG có interceptor này

let accessToken: string | null = null; // giữ trong bộ nhớ
let refreshing: Promise<unknown> | null = null;

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

api.interceptors.response.use(undefined, async (error: AxiosError<{ code?: string }>) => {
  const config = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
  const expired = error.response?.status === 401 && error.response.data?.code === 'ACCESS_TOKEN_EXPIRED';
  if (!config || !expired || config._retried) throw error;
  config._retried = true;

  // 401 của một request gửi bằng token cũ: token đã được làm mới thì chỉ gửi lại
  if (accessToken && config.headers.Authorization !== `Bearer ${accessToken}`) return api(config);

  refreshing ??= auth
    .post<{ accessToken: string }>('/auth/refresh') // refresh token đi trong cookie HttpOnly
    .then((res) => (accessToken = res.data.accessToken))
    .catch((refreshError: AxiosError) => {
      // chỉ kết thúc phiên khi server từ chối; lỗi mạng hay 5xx thì giữ nguyên
      if (refreshError.response?.status === 401) {
        accessToken = null;
        window.location.assign('/login');
      }
      throw refreshError;
    })
    .finally(() => (refreshing = null));

  await refreshing;
  return api(config); // request interceptor gắn token mới
});
```

Chú ý header nằm ở `config.headers.Authorization` (không phải `config.Authorization`), và phải **`return`** lời gọi lại để caller nhận được kết quả. Server phải trả mã `ACCESS_TOKEN_EXPIRED` riêng cho token hết hạn; `401` vì chữ ký sai hay user bị khoá thì refresh không giải quyết được. Khi trang vừa tải lại, `accessToken` là `null`, nên app cần gọi refresh một lần lúc khởi động.

**Nhiều tab** cùng refresh cũng gây reuse, vì mỗi tab có biến `refreshing` riêng nhưng dùng chung cookie. Dùng [Web Locks API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) để các tab refresh lần lượt:

```ts
const refreshAcrossTabs = () =>
  navigator.locks.request('auth-refresh', () => auth.post<{ accessToken: string }>('/auth/refresh'));
```

Tab B chờ tab A nhả lock, lúc đó browser đã lưu cookie RT2, nên B trình RT2 (hợp lệ) chứ không phải RT1. Muốn bớt số lần rotate thì chia sẻ access token mới qua `BroadcastChannel`. Với mô hình [BFF](06-token-storage-csrf-xss.md#3-bff-backend-for-frontend), việc này nằm ở server, và nhiều instance BFF cần lock phân tán theo session.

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
    path: '/api/auth', // chỉ gửi tới endpoint auth
    maxAge: result.expiresInMs, // thời gian còn lại của family
  });
  return { accessToken: result.accessToken };
}
```

`this.tokens` là service của bạn, bọc hàm `rotate` ở mục 3 và ký access token. `req.cookies` cần middleware `cookie-parser`, và phải trả `401` sớm khi không có cookie. `path` phải khớp đường dẫn **browser nhìn thấy**: ở đây client gọi `/api/auth/refresh`, đặt `path: '/auth'` thì browser không bao giờ gửi cookie. Endpoint dùng cookie nên phải [chống CSRF](06-token-storage-csrf-xss.md#4-csrf).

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
> Phát hiện refresh token bị sao chép: token dùng một lần mà xuất hiện hai lần thì có hai nơi giữ (hoặc client gửi lại), server huỷ cả family.

> [!question]- Refresh token cũng bị lộ thì sao?
> Rotation giới hạn thời gian khai thác và giúp phát hiện. Muốn chặn dùng token lấy trộm thì dùng sender-constrained token (DPoP, mTLS).

## Tham khảo

- [RFC 9700, OAuth 2.0 Security BCP](https://www.rfc-editor.org/rfc/rfc9700)
- [OAuth 2.1 draft](https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/)
- [Axios interceptors](https://axios-http.com/docs/interceptors)

---

← [JWT: cấu trúc, ký và kiểm tra](04-jwt.md) · [Lưu token ở đâu, CSRF, XSS và CORS](06-token-storage-csrf-xss.md) →
