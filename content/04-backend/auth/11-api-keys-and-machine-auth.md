---
title: "API key và xác thực máy với máy"
status: done
---

# API key và xác thực máy với máy

> [!summary] Tóm tắt 30 giây
> - **API key** định danh một **ứng dụng/tích hợp**, đơn giản nhưng là bí mật dài hạn.
> - Sinh ngẫu nhiên, có **prefix**, **lưu hash**, có scope, hạn, xoay vòng, thu hồi.
> - Mạnh hơn: **OAuth client credentials**, `private_key_jwt`, **mTLS**, **DPoP**, workload identity.
> - **Webhook**: verify chữ ký HMAC trên **raw body** kèm timestamp.

## Mục lục

- [1. Chọn cơ chế](#1-chọn-cơ-chế)
- [2. Thiết kế API key](#2-thiết-kế-api-key)
- [3. OAuth client credentials](#3-oauth-client-credentials)
- [4. mTLS và DPoP](#4-mtls-và-dpop)
- [5. Xác thực webhook](#5-xác-thực-webhook)
- [6. Vận hành API key](#6-vận-hành-api-key)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Chọn cơ chế

| Cơ chế | Bí mật đi qua mạng | Sống | Hợp với |
|---|---|---|---|
| API key | Có, mỗi request | Dài | API cho developer bên ngoài |
| Client credentials | Secret chỉ tới AS, API nhận token ngắn | Token ngắn | Service nội bộ, B2B |
| `private_key_jwt` | Không, chỉ chữ ký | Token ngắn | Client cần mức cao |
| mTLS | Không | Theo chứng chỉ | Service mesh, tài chính |
| Workload identity (cloud IAM, Kubernetes) | Không có secret tĩnh | Rất ngắn | Chạy trên cloud |

API key **không** định danh người dùng cuối. Đừng nhúng key bí mật vào app mobile hay frontend: ai cũng trích ra được.

## 2. Thiết kế API key

```mermaid
flowchart LR
  P["sk_live<br/>prefix"] --- K["3f9a1c2b7d4e<br/>key id"] --- S["32 byte ngẫu nhiên<br/>secret"]
```

Ghép lại: `sk_live_3f9a1c2b7d4e_<32 byte ngẫu nhiên>`

Prefix giúp nhận ra loại và môi trường, và cho công cụ **secret scanning** phát hiện key bị commit. `key id` để tra DB và hiện trên UI, không phải bí mật.

```ts
// chạy: node api-key.ts
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

type Record_ = { hash: Buffer; scopes: string[]; expiresAt: number; revoked: boolean };
const store = new Map<string, Record_>();
const sha = (s: string) => createHash('sha256').update(s).digest();

function createKey(scopes: string[], ttlMs: number) {
  const id = randomBytes(6).toString('hex');
  const secret = randomBytes(32).toString('base64url');
  store.set(id, { hash: sha(secret), scopes, expiresAt: Date.now() + ttlMs, revoked: false });
  return `dk_test_${id}_${secret}`; // chỉ hiển thị MỘT lần
}

function authenticate(key: string, scope: string): number {
  const match = /^dk_test_([0-9a-f]{12})_([\w-]{43})$/.exec(key);
  const record = match && store.get(match[1]);
  if (!record || !timingSafeEqual(sha(match[2]), record.hash)) return 401;
  if (record.revoked || record.expiresAt <= Date.now()) return 401;
  return record.scopes.includes(scope) ? 200 : 403;
}

const key = createKey(['orders:read'], 60_000);
console.log(authenticate(key, 'orders:read')); // 200
console.log(authenticate(key, 'orders:write')); // 403
console.log(authenticate(key.slice(0, -1) + (key.endsWith('A') ? 'B' : 'A'), 'orders:read')); // 401
store.get(key.split('_')[2])!.revoked = true;
console.log(authenticate(key, 'orders:read')); // 401
```

Hash SHA-256 là đủ vì secret có 256 bit entropy; hàm chậm chỉ cần cho mật khẩu do người đặt. Ghi thêm `lastUsedAt` để biết key nào bỏ được.

**Xoay key không gián đoạn**: cho phép hai key cùng hiệu lực → client chuyển sang key mới → thu hồi key cũ.

```ts
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly keys: ApiKeyService) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    const client = await this.keys.authenticate(req.header('x-api-key') ?? '');
    if (!client) throw new UnauthorizedException();
    req.client = client; // quyền và quota gắn theo client
    return true;
  }
}
```

## 3. OAuth client credentials

```http
POST /token HTTP/1.1
Authorization: Basic <base64(client_id:client_secret)>
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials&scope=orders.read
```

Client **cache** token đến gần hết hạn, không xin token cho mỗi request. Không có refresh token. Service A gọi B "thay mặt user" thì dùng **token exchange** (RFC 8693), đừng chuyển tiếp nguyên token của user cho mọi nơi.

## 4. mTLS và DPoP

- **mTLS**: cả hai phía trình chứng chỉ. Khó ở việc cấp và xoay chứng chỉ, nên thường giao cho service mesh.
- **DPoP**: client giữ cặp khoá, mỗi request gửi thêm header `DPoP` là JWT ký method, URL, thời điểm và hash của access token. Token lấy trộm không dùng được nếu thiếu private key.

## 5. Xác thực webhook

Bên gửi ký `timestamp.body` bằng secret chung. Bên nhận verify trên **đúng byte nhận được** (JSON parse rồi stringify lại sẽ khác).

```ts
// chạy: node webhook.ts
import { createHmac, timingSafeEqual } from 'node:crypto';

const SECRET = 'whsec_demo_only'; // giá trị giả
const sign = (body: string, ts: number) => createHmac('sha256', SECRET).update(`${ts}.${body}`).digest('hex');

function verify(rawBody: string, ts: number, signature: string, now: number): boolean {
  if (Math.abs(now - ts) > 300) return false; // chống phát lại quá 5 phút
  const expected = Buffer.from(sign(rawBody, ts), 'hex');
  const given = Buffer.from(signature, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const body = '{"event":"order.paid","id":"evt_1"}';
const ts = 1_800_000_000;
const signature = sign(body, ts);

console.log(verify(body, ts, signature, ts + 10)); // true
console.log(verify(body.replace('paid', 'free'), ts, signature, ts + 10)); // false
console.log(verify(body, ts, signature, ts + 600)); // false
```

Trong NestJS bật `NestFactory.create(AppModule, { rawBody: true })` rồi đọc `req.rawBody`. Vẫn cần **idempotency** theo event ID, vì webhook được gửi lại.

## 6. Vận hành API key

| Giai đoạn | Việc cần làm |
|---|---|
| Tạo | Yêu cầu xác thực lại, chọn scope và hạn, hiển thị một lần |
| Lưu phía client | Secret manager, không commit |
| Sử dụng | Gắn quota và rate limit theo key, log `keyId` (không log key) |
| Giám sát | `lastUsedAt`, IP bất thường, tăng đột biến |
| Xoay | Hai key song song, nhắc trước khi hết hạn |
| Thu hồi | Hiệu lực ngay, cache xác thực phải ngắn hoặc được xoá |

Cache kết quả tra key giúp giảm tải database, nhưng thời gian cache chính là **độ trễ thu hồi**. Ghi `lastUsedAt` theo lô hoặc tối đa một lần mỗi vài phút để tránh một lần ghi cho mỗi request.

Có thể giới hạn thêm theo IP nguồn hoặc môi trường (key `test` không chạm được dữ liệu thật).

## 7. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Key trong query string | Header |
| Lưu key thô | Lưu hash |
| Một key toàn quyền cho mọi tích hợp | Key riêng, scope tối thiểu |
| Verify webhook trên body đã parse | Raw body |
| Tin mạng nội bộ, không xác thực giữa service | Xác thực mọi lời gọi (zero trust) |

## 8. Câu hỏi phỏng vấn

> [!question]- API key khác access token OAuth thế nào?
> API key là bí mật tĩnh, dài hạn, thường định danh ứng dụng. Access token ngắn hạn, do AS cấp, mang scope và audience.

> [!question]- Vì sao verify webhook cần timestamp?
> Để request hợp lệ bị ghi lại không phát lại được mãi. Timestamp phải nằm trong phần được ký.

## Tham khảo

- [RFC 6749, mục 4.4 Client Credentials](https://www.rfc-editor.org/rfc/rfc6749#section-4.4)
- [RFC 9449, DPoP](https://www.rfc-editor.org/rfc/rfc9449)
- [OWASP REST Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)

---

← [Passkey và WebAuthn](10-passkeys-webauthn.md) · [Authorization: RBAC, ABAC, ReBAC](12-authorization.md) →
