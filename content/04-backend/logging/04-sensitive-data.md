---
title: "Che dữ liệu nhạy cảm trong log"
status: done
---

# Che dữ liệu nhạy cảm trong log

> [!summary] Tóm tắt 30 giây
> - Log được sao chép sang nhiều nơi, nhiều người đọc, giữ lâu: coi như **dữ liệu có thể lộ**.
> - Tốt nhất là **không đưa vào log**; che (redact) là lưới an toàn.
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

| Loại | Ví dụ | Xử lý |
|---|---|---|
| Bí mật xác thực | Mật khẩu, token, cookie, API key, OTP | **Không bao giờ** ghi |
| Tài chính, định danh mạnh | Số thẻ, số giấy tờ | Không ghi, hoặc vài số cuối |
| PII | Email, điện thoại, địa chỉ, IP | Tối thiểu, che, hoặc dùng ID nội bộ |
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
      '*.password', // một cấp lồng
      '*.token',
    ],
    censor: '[REDACTED]', // hoặc remove: true
  },
});
```

`*` chỉ khớp **một cấp**. Field nằm sâu hơn sẽ lọt: cần liệt kê đường dẫn, hoặc không log object lớn. Đừng để đường dẫn redact đến từ input người dùng.

NestJS 12 `ConsoleLogger` có tuỳ chọn `redact`; xem tài liệu để biết cú pháp của phiên bản đang dùng.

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

Hàm trả bản sao, không sửa object gốc (dòng cuối). Che theo tên field vẫn lọt khi secret nằm trong chuỗi message hay dưới tên lạ.

## 4. Allowlist

```ts
// ❌ DTO thêm field mới là tự động lọt vào log
logger.info({ body: req.body }, 'register');

// ✅ chỉ ghi thứ cần
logger.info({ userId: user.id, plan: dto.plan }, 'user registered');
```

Pseudonymization để vẫn tương quan được mà không lưu giá trị thật:

```ts
// chạy: node pseudonym.ts
import { createHmac } from 'node:crypto';

const KEY = 'demo-log-key'; // thật thì lấy từ secret manager
const pseudonym = (v: string) => createHmac('sha256', KEY).update(v.toLowerCase()).digest('hex').slice(0, 12);

console.log(pseudonym('Demo@example.com') === pseudonym('demo@example.com')); // true
console.log(pseudonym('demo@example.com').length); // 12
```

Dùng HMAC (có khoá) thay vì SHA-256 trơn, vì email và số điện thoại đoán được.

## 5. Những đường rò dễ quên

| Đường rò | Cách chặn |
|---|---|
| Query string (`?token=`) | Không đặt secret trên URL; log route mẫu |
| Error của HTTP client chứa header `Authorization` | Serializer lọc `err.config` |
| Câu SQL kèm tham số | Tắt log tham số ở production |
| `console.log(process.env)` | Cấm bằng lint |
| Span attribute, breadcrumb của APM | Lọc ở SDK hoặc collector |
| Heap dump, core dump | Coi là dữ liệu nhạy cảm |

## 6. Bảo vệ kho log

- Phân quyền đọc, ghi lại ai đã truy cập.
- Mã hoá khi truyền và khi lưu.
- **Retention** theo loại, tự xoá.
- Audit log: chỉ cho ghi thêm, lưu tách biệt để kẻ tấn công không xoá dấu vết.

Đã lỡ ghi secret: **xoay secret** trước, rồi xoá log ở mọi nơi nhận bản sao.

## 7. Test rằng secret không lọt vào log

Cách chắc nhất là đưa một chuỗi đánh dấu vào input rồi khẳng định nó không xuất hiện trong output.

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

Chạy test này với logger thật (ghi vào một stream trong bộ nhớ) để bắt cả trường hợp ai đó đổi cấu hình `redact`.

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Che ở giao diện xem log | Che **tại nguồn** |
| Base64 rồi coi như đã che | Base64 đọc lại được |
| Log body để debug rồi quên | Cờ debug có hạn |
| Không test redact | Unit test kiểm chuỗi secret không xuất hiện trong output |

## 9. Câu hỏi phỏng vấn

> [!question]- Đảm bảo không log mật khẩu thế nào?
> Không log body thô, allowlist field, redact ở logger làm lưới an toàn, test tự động, và quét log tìm mẫu secret.

## Tham khảo

- [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
- [Pino redaction](https://getpino.io/#/docs/redaction)

---

← [Request context: correlation ID và AsyncLocalStorage](03-request-context.md) · [Log tập trung: thu thập, lưu trữ, truy vấn](05-centralized-logging.md) →
