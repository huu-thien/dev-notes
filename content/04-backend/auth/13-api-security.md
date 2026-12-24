---
title: "Bảo mật API: OWASP Top 10 và API Security Top 10"
status: done
---

# Bảo mật API

> [!summary] Tóm tắt
> - Hai danh sách cần biết: **OWASP Top 10:2025** (web nói chung) và **API Security Top 10:2023** (riêng cho API, chưa có bản mới hơn).
> - Đứng đầu cả hai là **lỗi phân quyền**.
> - Nguyên tắc: không tin input, mặc định từ chối, giới hạn tài nguyên, least privilege, nhiều lớp phòng thủ.

## Mục lục

- [1. OWASP Top 10:2025](#1-owasp-top-102025)
- [2. API Security Top 10:2023](#2-api-security-top-102023)
- [3. Validate input và lọc output (API3, A05)](#3-validate-input-và-lọc-output-api3-a05)
- [4. SSRF (API7)](#4-ssrf-api7)
- [5. Rate limiting](#5-rate-limiting)
- [6. Giới hạn tài nguyên và xử lý lỗi](#6-giới-hạn-tài-nguyên-và-xử-lý-lỗi)
- [7. Chuỗi cung ứng và xử lý ngoại lệ](#7-chuỗi-cung-ứng-và-xử-lý-ngoại-lệ)
- [8. Checklist trước khi lên production](#8-checklist-trước-khi-lên-production)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. OWASP Top 10:2025

| Mã | Hạng mục | Phòng chính |
|---|---|---|
| A01 | Broken Access Control (đã gộp SSRF) | [Kiểm quyền theo object](12-authorization.md) |
| A02 | Security Misconfiguration | Cấu hình an toàn mặc định, tắt debug |
| A03 | **Software Supply Chain Failures** (mới) | Lockfile, `npm ci`, quét dependency, giới hạn install script |
| A04 | Cryptographic Failures | TLS, [hash mật khẩu đúng](02-password-hashing.md) |
| A05 | Injection | Parameterized query, validate |
| A06 | Insecure Design | Threat modeling |
| A07 | Authentication Failures | [MFA](09-mfa.md), rate limit |
| A08 | Software or Data Integrity Failures | Kiểm chữ ký, bảo vệ CI/CD |
| A09 | Security Logging and Alerting Failures | [Log](../logging/01-logging.md) và [cảnh báo](../logging/08-alerting-and-health-checks.md) |
| A10 | **Mishandling of Exceptional Conditions** (mới) | Fail closed, xử lý lỗi nhất quán |

## 2. API Security Top 10:2023

API có danh sách riêng vì client của nó không phải giao diện của bạn: ai cũng gửi được request tuỳ ý bằng `curl`, nên mọi giả định "UI không cho làm vậy" đều vô giá trị.

| Mã | Rủi ro | Ví dụ | Phòng |
|---|---|---|---|
| API1 | Broken Object Level Authorization | `GET /orders/1002` của người khác | Kiểm sở hữu |
| API2 | Broken Authentication | Token không kiểm hạn, login không giới hạn | Bài [01](01-authentication.md) đến [11](11-api-keys-and-machine-auth.md) |
| API3 | Broken Object Property Level Authorization | Trả cả `passwordHash`; cho sửa `role` | DTO vào và ra |
| API4 | Unrestricted Resource Consumption | `?limit=1000000` | Giới hạn size, thời gian, tần suất, chi phí |
| API5 | Broken Function Level Authorization | User gọi được `/admin/...` | Mặc định từ chối |
| API6 | Unrestricted Access to Sensitive Business Flows | Bot mua hết vé | Giới hạn theo nghiệp vụ |
| API7 | Server Side Request Forgery | API tải URL do user đưa | Allowlist |
| API8 | Security Misconfiguration | CORS mở, lộ stack trace | Hardening |
| API9 | Improper Inventory Management | `/v1` cũ còn chạy | Danh mục API, tắt bản cũ |
| API10 | Unsafe Consumption of APIs | Tin response của bên thứ ba | Validate, timeout |

Ba lỗi phân quyền khác nhau ở đơn vị bị hở: API1 là **bản ghi** (xem [BOLA/IDOR](12-authorization.md#5-bola--idor-lỗi-phổ-biến-nhất)), API3 là **field** trong bản ghi, API5 là **chức năng**.

## 3. Validate input và lọc output (API3, A05)

```ts
// main.ts
app.useGlobalPipes(
  new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
);

export class UpdateProfileDto {
  @IsString() @MaxLength(80) displayName!: string;
  // KHÔNG khai báo role, isAdmin: client gửi lên sẽ bị từ chối
}

export class UserResponse {
  constructor(u: User) {
    this.id = u.id;
    this.displayName = u.displayName;
  }
  id: string;
  displayName: string;
}
```

Cơ chế của **mass assignment**: handler viết `Object.assign(user, req.body)` hay `repo.update(id, req.body)`, client gửi `{ "displayName": "an", "role": "admin" }`, và ORM ghi luôn cột `role`. `whitelist` bỏ field không khai báo trong DTO, `forbidNonWhitelisted` đổi việc bỏ lặng lẽ thành lỗi `400`. `ValidationPipe` chỉ kiểm được khi tham số có kiểu là **class** DTO; khai bằng `interface` hay `any` thì không còn metadata lúc chạy để kiểm. Chiều ra cũng vậy: trả thẳng entity thì cột mới thêm sau này tự động lộ ra ngoài, còn DTO đầu ra chỉ lộ những gì được liệt kê.

NestJS 12 còn hỗ trợ schema theo Standard Schema (Zod...) qua `StandardSchemaValidationPipe`.

**SQL injection**: luôn tham số hoá, kể cả khi dùng ORM với raw query. Lỗi xảy ra vì input được ghép vào **văn bản câu lệnh** nên database parse nó như SQL. Với tham số, câu lệnh được parse trước, giá trị truyền riêng và chỉ là dữ liệu.

```ts
// chạy: node sqli.ts
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE u (name TEXT); INSERT INTO u VALUES ('an'), ('binh')`);
const input = `x' OR '1'='1`;

console.log(db.prepare(`SELECT * FROM u WHERE name = '${input}'`).all().length); // 2
console.log(db.prepare('SELECT * FROM u WHERE name = ?').all(input).length); // 0
```

Câu đầu thành `... WHERE name = 'x' OR '1'='1'`, điều kiện đúng với mọi dòng. Tên cột cho `ORDER BY` không tham số hoá được: dùng allowlist. Tương tự với NoSQL (chặn object thay cho string, ví dụ `{ "password": { "$ne": null } }`), lệnh shell (`execFile` với mảng tham số), đường dẫn file (chống path traversal).

## 4. SSRF (API7)

Server tải URL người dùng cung cấp có thể bị dùng để gọi dịch vụ nội bộ hay metadata của cloud. Nguy hiểm vì request xuất phát **từ bên trong**: firewall cho qua, dịch vụ nội bộ có thể không đòi xác thực, và `http://169.254.169.254/` trên nhiều cloud trả về credential tạm của máy (AWS IMDSv2 đòi thêm token lấy bằng `PUT`, làm kiểu SSRF đơn giản khó hơn nhiều).

```ts
// chạy: node ssrf.ts
import { BlockList, isIP } from 'node:net';

const blocked = new BlockList();
for (const [net, prefix] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12],
  ['192.168.0.0', 16], ['169.254.0.0', 16], ['0.0.0.0', 8], ['100.64.0.0', 10]] as const) {
  blocked.addSubnet(net, prefix, 'ipv4');
}
blocked.addAddress('::1', 'ipv6');
blocked.addSubnet('fc00::', 7, 'ipv6');
blocked.addSubnet('fe80::', 10, 'ipv6');

const ALLOWED_HOSTS = new Set(['images.example.com']);
const isPublicIp = (ip: string) => !blocked.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
const isAllowedUrl = (raw: string) => {
  const url = URL.parse(raw);
  return url?.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname);
};

console.log(isAllowedUrl('https://images.example.com/a.png')); // true
console.log(isAllowedUrl('https://images.example.com.evil.test/a')); // false
console.log(isAllowedUrl('http://169.254.169.254/latest')); // false
console.log(isPublicIp('169.254.169.254')); // false
console.log(isPublicIp('::ffff:127.0.0.1')); // false
console.log(isPublicIp('93.184.215.14')); // true
```

`isPublicIp` chỉ nhận chuỗi IP (không phải hostname), và danh sách dải trên mang tính minh hoạ, chưa phủ hết địa chỉ đặc biệt.

Allowlist host là chính. Nếu buộc phải nhận URL bất kỳ: kiểm **mọi IP sau khi phân giải DNS và dùng đúng IP đó để kết nối** (chống DNS rebinding), tắt tự theo redirect (`redirect: 'manual'`), đặt timeout và giới hạn kích thước, chặn thêm ở tầng mạng.

Hai bẫy giải thích cho yêu cầu đó. **DNS rebinding**: lúc kiểm, `evil.test` trả IP công khai; vài mili giây sau `fetch` phân giải lại và nhận `127.0.0.1`. **Redirect**: URL hợp lệ trả `302 Location: http://169.254.169.254/...`, client tự đi theo mà không kiểm lại.

## 5. Rate limiting

Giới hạn tần suất chặn dò mật khẩu, cào dữ liệu và một client lỗi làm cạn tài nguyên chung. Cách đếm quyết định hành vi: **fixed window** (100 request mỗi phút, reset đầu phút) cho lọt tới 200 request quanh ranh giới hai phút; **sliding window** hoặc **token bucket** (nạp đều, cho burst có kiểm soát) tránh được điều đó.

`@nestjs/throttler` 6.8.0 (`ttl` tính bằng **mili giây**):

```ts
@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: seconds(60), limit: 100 }])],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

@Post('login')
@Throttle({ default: { limit: 5, ttl: seconds(60) } })
login() {}
```

Vượt giới hạn trả `429 Too Many Requests`. Storage mặc định nằm **in-memory**: nhiều instance thì cần storage chung (Redis), nếu không 4 instance cho phép gấp khoảng 4 lần. Sau reverse proxy phải cấu hình `trust proxy` đúng, nếu không mọi client chung một IP hoặc giả được IP.

Giới hạn theo IP không chặn được botnet thử một mật khẩu trên nhiều tài khoản, và chặn nhầm cả văn phòng chung một NAT. Endpoint đăng nhập cần đếm thêm theo tài khoản; API có xác thực thì đếm theo user hoặc API key. Thao tác tốn tiền (gửi SMS, gọi dịch vụ trả phí) cần quota theo ngày ngoài giới hạn theo phút.

## 6. Giới hạn tài nguyên và xử lý lỗi

- Giới hạn body, số phần tử, `limit` phân trang tối đa, độ sâu query GraphQL.
- Timeout cho request, DB và lời gọi ra ngoài: `fetch(url, { signal: AbortSignal.timeout(3000) })`.
- **Fail closed**: kiểm quyền lỗi thì từ chối, không cho qua.
- Client nhận thông báo chung kèm request ID; chi tiết nằm trong [log](../logging/03-request-context.md).

Giới hạn kích thước phải đặt ở cả số phần tử: body 100 KB vẫn chứa được hàng nghìn ID, mỗi ID một truy vấn. Tương tự, một query GraphQL lồng sâu hoặc dùng nhiều alias tạo khối lượng lớn từ một request, nên rate limit theo số request không đủ.

## 7. Chuỗi cung ứng và xử lý ngoại lệ

Hai hạng mục mới của Top 10:2025 đáng có biện pháp cụ thể. Dependency chạy với **toàn quyền của process**: install script đọc được biến môi trường trên máy dev và CI, code runtime đọc được mọi thứ app đọc được.

| Rủi ro | Biện pháp |
|---|---|
| Dependency bị chiếm, có mã độc | Commit lockfile, `npm ci`, trì hoãn nhận bản vừa phát hành (`min-release-age`, đơn vị ngày; kiểm tra npm của bạn hỗ trợ), xem lại install script, quét trong CI |
| Publish bị giả mạo | Trusted publishing bằng OIDC, provenance |
| Lỗi làm hệ thống mở toang | Fail closed |

```ts
// ❌ dịch vụ phân quyền lỗi thì cho qua
const allowed = await policy.check(user, action).catch(() => true);

// ✅ lỗi là từ chối, và ghi lại
const allowed = await policy.check(user, action).catch((err) => {
  logger.error({ err, action }, 'policy check failed');
  return false;
});
```

Đừng để exception chưa xử lý trả nguyên stack trace, và đừng nuốt lỗi trong transaction khiến dữ liệu dang dở được commit.

## 8. Checklist trước khi lên production

- [ ] HTTPS, HSTS, `helmet`
- [ ] Guard toàn cục, route public khai báo tường minh
- [ ] Test phân quyền chéo user/tenant
- [ ] Validate và DTO đầu ra
- [ ] Rate limit, giới hạn kích thước
- [ ] CORS allowlist, [CSRF](06-token-storage-csrf-xss.md) nếu dùng cookie
- [ ] [Secrets](14-secrets-management.md) ngoài code, quét dependency
- [ ] Log sự kiện bảo mật, có cảnh báo
- [ ] Tắt Swagger/debug công khai nếu không chủ ý

## 9. Câu hỏi phỏng vấn

> [!question]- BOLA khác BFLA thế nào?
> BOLA: đúng chức năng nhưng sai **object** (đọc đơn người khác). BFLA: dùng **chức năng** không được phép (user thường gọi API admin).

> [!question]- Mass assignment là gì?
> Client gửi thêm field (`role`, `balance`) và server gán thẳng vào entity. Chống bằng DTO allowlist.

## Tham khảo

- [OWASP Top 10:2025](https://owasp.org/Top10/2025/)
- [OWASP API Security Top 10:2023](https://owasp.org/API-Security/editions/2023/en/0x11-t10/)
- [OWASP SSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- [NestJS: Rate limiting](https://docs.nestjs.com/security/rate-limiting)

---

← [Authorization: RBAC, ABAC, ReBAC](12-authorization.md) · [Quản lý secrets](14-secrets-management.md) →
