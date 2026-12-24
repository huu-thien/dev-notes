---
title: "Che dữ liệu nhạy cảm trong log"
status: done
---

# Che dữ liệu nhạy cảm trong log

> [!summary] Tóm tắt
> - Log được copy sang nhiều nơi, nhiều người đọc, giữ lâu: coi như **dữ liệu có thể lộ**.
> - Tốt nhất là **không đưa vào log**; redact là lưới an toàn.
> - Ưu tiên **allowlist** field được ghi hơn là denylist.
> - Kiểm soát cả URL, error object, APM, span attribute.

## Mục lục

- [1. Phân loại](#1-phân-loại)
- [2. Redact của Pino](#2-redact-của-pino)
- [3. Tự viết để hiểu](#3-tự-viết-để-hiểu)
- [4. Allowlist](#4-allowlist)
- [5. Những đường rò dễ quên](#5-những-đường-rò-dễ-quên)
- [6. Bảo vệ kho log](#6-bảo-vệ-kho-log)
- [7. Test rằng secret không lọt vào log](#7-test-rằng-secret-không-lọt-vào-log)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Phân loại

Một dòng log đi từ stdout sang file trên node, sang agent, sang storage, vào backup, vào ảnh chụp màn hình trong chat lúc xử lý sự cố. Mỗi bản sao có quyền đọc và thời hạn lưu riêng, và thường rộng hơn quyền đọc database. Một token lọt vào log là lọt vào tất cả những chỗ đó.

| Loại | Ví dụ | Xử lý |
|---|---|---|
| Authentication secret | Password, token, cookie, API key, OTP | **Không bao giờ** ghi |
| Tài chính, định danh mạnh | Số thẻ, số giấy tờ | Không ghi, hoặc vài số cuối |
| PII | Email, điện thoại, địa chỉ, IP | Tối thiểu, mask, hoặc dùng internal ID |
| Sức khoẻ, sinh trắc | | Tránh hoàn toàn |

Quy định bảo vệ dữ liệu cá nhân (GDPR, Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 của Việt Nam có hiệu lực từ 1/1/2026) áp dụng cả cho log. Hỏi bộ phận pháp lý về thời hạn lưu.

## 2. Redact của Pino

```ts
const logger = pino({
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'password',
      '*.password', // một level lồng
      '*.token',
    ],
    censor: '[REDACTED]', // hoặc remove: true
  },
});
```

Pino chuẩn bị các path **một lần lúc tạo logger**; khi log, redact được áp dụng ở bước serialize từng field, sau serializer (nên path phải khớp hình dạng **sau** serializer, ví dụ `req.headers.authorization` của `req` đã qua `pino-http`). Object gốc của bạn không bị sửa.

Quy tắc khớp path quyết định cái gì lọt:

| Path | Khớp | Không khớp |
|---|---|---|
| `password` | `{ password }` | `{ user: { password } }` |
| `*.password` | `{ user: { password } }` | `{ a: { b: { password } } }` |
| `items[*].token` | `{ items: [{ token }] }` | `{ items: [{ auth: { token } }] }` |

`*` chỉ khớp **một level**, và path phân biệt hoa thường (`Authorization` khác `authorization`). Field sâu hơn sẽ lọt: liệt kê đủ path, hoặc đừng log object lớn. Tài liệu Pino cũng cảnh báo wildcard tốn hơn path tường minh, và **không bao giờ** để path đến từ input người dùng.

Message dạng chuỗi không được redact theo field: `` logger.info(`token=${token}`) `` in ra nguyên văn.

NestJS 12 `ConsoleLogger` cũng có `redact`, nhưng quy tắc khớp khác (khớp key ở mọi độ sâu, không phân biệt hoa thường; xem [bài structured logging](02-structured-logging.md#2-logger-của-nestjs)). Đổi logger phải kiểm tra lại redact.

## 3. Tự viết để hiểu

```ts
// chạy: node redact.ts
const SENSITIVE = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|otp/i;

function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value !== 'object' || value === null) return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((v) => redact(v, seen));
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, SENSITIVE.test(k) ? '[REDACTED]' : redact(v, seen)]),
  );
}

const maskEmail = (email: string) => email.replace(/^(.).*(@.*)$/, '$1***$2');

const input = { email: 'demo@example.com', password: 'p', nested: [{ refreshToken: 'abc', id: 1 }] };
console.log(JSON.stringify(redact({ ...input, email: maskEmail(input.email) })));
// {"email":"d***@example.com","password":"[REDACTED]","nested":[{"refreshToken":"[REDACTED]","id":1}]}
console.log(input.password); // p
```

Hàm trả bản copy, không sửa object gốc (dòng cuối). Cách này đi hết object ở mọi độ sâu, đổi lại tốn CPU tỉ lệ với kích thước object ở mỗi dòng log. Hai giới hạn: tập `seen` làm object xuất hiện hai lần (không vòng) cũng bị ghi là `[Circular]`; và che theo tên field vẫn lọt khi secret nằm trong chuỗi hay dưới tên lạ (`jwt`, `sid`, `pin`).

## 4. Allowlist

Denylist hỏng theo hướng **lộ**: ai thêm field mới có tên không nằm trong danh sách thì nó ra log. Allowlist hỏng theo hướng **thiếu**: field mới không xuất hiện cho tới khi có người thêm vào.

```ts
// ❌ DTO thêm field mới là tự động lọt vào log
logger.info({ body: req.body }, 'register');

// ✅ chỉ ghi thứ cần
logger.info({ userId: user.id, plan: dto.plan }, 'user registered');
```

Cách thực thi ở một chỗ thay vì nhờ mọi người nhớ: serializer chỉ chọn field (`serializers: { user: (u) => ({ id: u.id }) }`).

Khi cần biết "các dòng này cùng một email" mà không lưu email, dùng pseudonymization:

```ts
// chạy: node pseudonym.ts
import { createHmac } from 'node:crypto';

const KEY = 'demo-log-key'; // thật thì lấy từ secret manager
const pseudonym = (v: string) => createHmac('sha256', KEY).update(v.toLowerCase()).digest('hex').slice(0, 12);

console.log(pseudonym('Demo@example.com') === pseudonym('demo@example.com')); // true
console.log(pseudonym('demo@example.com').length); // 12
```

Dùng HMAC (có key) thay vì SHA-256 trơn vì email và số điện thoại đoán được: kẻ có log chỉ cần hash một danh sách email rồi so khớp. Có key thì không làm được. Pseudonym vẫn là dữ liệu cá nhân nếu bên nào đó giữ key có thể liên kết lại.

## 5. Những đường rò dễ quên

| Đường rò | Vì sao | Cách chặn |
|---|---|---|
| Query string (`?token=`) | URL nằm trong access log của proxy, load balancer, app | Không đặt secret trên URL; log route pattern |
| Error của HTTP client | Error object mang theo config, gồm header `Authorization` và body | Serializer chỉ lấy `message`, `status`, `code` |
| SQL kèm parameter | Log query của ORM in cả giá trị | Tắt log parameter ở production |
| `console.log(process.env)` | Toàn bộ secret một lần | Cấm bằng lint |
| Span attribute, breadcrumb của APM | Đi đường riêng, không qua logger | Lọc ở SDK hoặc collector |
| Heap dump, core dump | Chứa mọi thứ đang trong memory | Coi là dữ liệu nhạy cảm |

Trường hợp error object đáng xem kỹ, vì redact theo path của `headers` không chạm tới nó:

```ts
// chạy: node error-leak.ts
const err = Object.assign(new Error('401 from provider'), {
  config: { headers: { Authorization: 'Bearer CANARY-1' } },
});

const naive = (e: object) => JSON.stringify({ ...e, message: (e as Error).message });
const safe = (e: Error & { status?: number }) =>
  JSON.stringify({ type: e.name, message: e.message, status: e.status });

console.log(naive(err).includes('CANARY')); // true
console.log(safe(err).includes('CANARY')); // false
```

Serializer `err` chuẩn của Pino cũng chép các property riêng của error, nên với HTTP client phải tự viết serializer hoặc thêm path redact và kiểm tra output.

## 6. Bảo vệ kho log

- Phân quyền đọc theo team/service, ghi lại ai đã truy cập.
- Encrypt khi truyền và khi lưu.
- **Retention** theo loại log, tự xoá.
- [Audit log](05-centralized-logging.md#7-audit-log): append-only, lưu tách biệt để kẻ tấn công không xoá được dấu vết.

Đã lỡ ghi secret: **rotate secret trước** (từ thời điểm log rời process, coi như đã lộ), sau đó xoá log ở mọi nơi nhận bản sao, rồi vá đường rò và thêm test.

## 7. Test rằng secret không lọt vào log

Cách chắc nhất là đưa một chuỗi đánh dấu (canary) vào input rồi assert nó không xuất hiện trong output.

```ts
// chạy: node redact-test.ts
import assert from 'node:assert/strict';

const lines: string[] = [];
const safeHeaders = (headers: Record<string, string>) => {
  const ALLOWED = ['user-agent', 'content-type', 'x-request-id'];
  return Object.fromEntries(Object.entries(headers).filter(([k]) => ALLOWED.includes(k.toLowerCase())));
};
const logRequest = (headers: Record<string, string>) =>
  lines.push(JSON.stringify({ msg: 'request', headers: safeHeaders(headers) }));

logRequest({ Authorization: 'Bearer CANARY-123', Cookie: 'sid=CANARY-456', 'User-Agent': 'test' });

assert.equal(lines.join().includes('CANARY'), false);
console.log(lines[0]); // {"msg":"request","headers":{"User-Agent":"test"}}
```

Test này có ý nghĩa khi chạy với **logger và config thật** của app: tạo Pino với destination là một stream trong memory, gửi request có canary ở header, body và error của client, rồi kiểm toàn bộ output. Như vậy đổi config `redact`, nâng version logger hay thêm serializer đều bị bắt. Bổ sung thêm job quét storage log theo pattern (`Bearer `, `eyJ` của JWT) để phát hiện đường rò test không phủ.

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Mask ở UI xem log | Redact **tại nguồn** |
| Base64 rồi coi như đã che | Base64 đọc lại được |
| Log body để debug rồi quên | Debug flag có thời hạn |
| Không test redact | Test canary |
| Chỉ lo log, quên trace và error tracker | Áp cùng quy tắc cho mọi telemetry |

## 9. Câu hỏi phỏng vấn

> [!question]- Đảm bảo không log password thế nào?
> Không log body thô, allowlist field, redact ở logger làm lưới an toàn, test canary tự động, và quét log tìm pattern secret.

> [!question]- Vì sao allowlist tốt hơn denylist?
> Khi có field mới, denylist mặc định để lộ, allowlist mặc định giấu.

## Tham khảo

- [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
- [Pino redaction](https://getpino.io/#/docs/redaction)

---

← [Request context: correlation ID và AsyncLocalStorage](03-request-context.md) · [Log tập trung: thu thập, lưu trữ, truy vấn](05-centralized-logging.md) →
