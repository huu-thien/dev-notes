---
title: "Logging: nền tảng, log level và nội dung cần ghi"
status: done
---

# Logging: nền tảng và log level

> [!summary] Tóm tắt 30 giây
> - **Log** trả lời "chuyện gì đã xảy ra"; **metrics** trả lời "bao nhiêu, nhanh chậm ra sao"; **traces** trả lời "request đi qua đâu".
> - Production: log **có cấu trúc (JSON)** ra **stdout**, để hạ tầng thu gom.
> - Level: `fatal` > `error` > `warn` > `info` > `debug` > `trace`. Mặc định `info`.
> - Mỗi log cần **ngữ cảnh** (request ID, user ID, entity ID). Không ghi secret và dữ liệu cá nhân thừa.

## Mục lục

- [1. Ba tín hiệu observability](#1-ba-tín-hiệu-observability)
- [2. Log level](#2-log-level)
- [3. console và stream](#3-console-và-stream)
- [4. Logger tối giản để hiểu cơ chế](#4-logger-tối-giản-để-hiểu-cơ-chế)
- [5. Nên ghi gì](#5-nên-ghi-gì)
- [6. Log lỗi một lần](#6-log-lỗi-một-lần)
- [7. Log injection](#7-log-injection)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Lộ trình](#9-lộ-trình)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Ba tín hiệu observability

| Tín hiệu | Đơn vị | Chi phí | Câu hỏi |
|---|---|---|---|
| **Logs** | Sự kiện rời rạc | Cao khi lượng lớn | Chính xác lỗi gì? |
| **Metrics** | Số tổng hợp theo thời gian | Thấp | Hệ thống có đang ổn không? |
| **Traces** | Cây các span của một request | Trung bình, thường sampling | Chậm ở đâu? |

Quy trình điều tra điển hình: **cảnh báo từ metric → mở trace của request chậm/lỗi → đọc log theo `trace_id`**.

## 2. Log level

| Level | Dùng khi | Ví dụ |
|---|---|---|
| `fatal` | Process không thể tiếp tục | Không đọc được cấu hình bắt buộc |
| `error` | Một thao tác thất bại, cần xem | Thanh toán lỗi không tự phục hồi |
| `warn` | Bất thường nhưng vẫn chạy | Retry thành công, gần hết quota |
| `info` | Sự kiện nghiệp vụ, vòng đời | Đơn hàng tạo, service khởi động |
| `debug` | Chi tiết để gỡ lỗi | Tham số, nhánh được chọn |
| `trace` | Rất chi tiết | Từng bước trong vòng lặp |

Đặt level `info` thì `debug` và `trace` bị bỏ qua. Nên đổi được level bằng cấu hình (`LOG_LEVEL`), không cần build lại.

> [!tip] Phân biệt `warn` và `error`
> Hỏi: "Có ai cần làm gì không?" Lỗi do client (validate sai, `404`) thường là `info`/`debug`, không phải `error`. Nếu `error` đầy tiếng ồn, không ai còn nhìn nó.

Node/NestJS dùng tên hơi khác: Nest có `verbose` và `log` (tương đương `info`); Pino dùng `trace`…`fatal`.

## 3. console và stream

`console.log` / `console.info` / `console.debug` ghi ra **stdout**; `console.error` / `console.warn` ghi ra **stderr**. Trong Node, ghi ra stdout/stderr **đồng bộ hay bất đồng bộ tuỳ đích** (file, TTY, pipe), nên log quá nhiều có thể chặn [event loop](../../02-languages/javascript/20-event-loop.md).

`console` đủ cho script. Server cần thêm: level, JSON, ngữ cảnh, redact, hiệu năng. Theo nguyên tắc 12-factor, ứng dụng **ghi ra stdout**, việc xoay file và chuyển đi do hạ tầng lo.

## 4. Logger tối giản để hiểu cơ chế

```ts
// chạy: node mini-logger.ts
const LEVELS = { trace: 10, debug: 20, info: 30, warn: 40, error: 50, fatal: 60 } as const;
type Level = keyof typeof LEVELS;

function createLogger(min: Level, write: (line: string) => void, base: object = {}) {
  const log = (level: Level) => (msg: string, fields: object = {}) => {
    if (LEVELS[level] < LEVELS[min]) return;
    write(JSON.stringify({ level, time: new Date().toISOString(), ...base, ...fields, msg }));
  };
  return {
    debug: log('debug'),
    info: log('info'),
    error: log('error'),
    child: (extra: object) => createLogger(min, write, { ...base, ...extra }),
  };
}

const lines: string[] = [];
const logger = createLogger('info', (l) => lines.push(l), { service: 'orders' });
logger.debug('ignored');
logger.child({ requestId: 'r-1' }).info('order created', { orderId: 'o-9' });

console.log(lines.length); // 1
const entry = JSON.parse(lines[0]);
console.log(entry.level, entry.service, entry.requestId, entry.orderId, entry.msg);
// info orders r-1 o-9 order created
```

## 5. Nên ghi gì

| Nên ghi | Không ghi |
|---|---|
| Request: method, route, status, duration | Mật khẩu, token, cookie, API key |
| Lỗi kèm stack và `cause` | Số thẻ, giấy tờ tuỳ thân |
| Sự kiện bảo mật: đăng nhập sai, đổi quyền | Toàn bộ request/response body |
| Sự kiện nghiệp vụ: đơn tạo, thanh toán | Dữ liệu cá nhân không cần cho gỡ lỗi |
| Lời gọi ra ngoài chậm hoặc lỗi | Log trong vòng lặp nóng |

Một log tốt trả lời được: **khi nào, ở đâu, ai, làm gì, kết quả ra sao**.

```ts
// ❌ không tìm kiếm được, không biết đơn nào
logger.error('Error!!!');
logger.info(`User ${userId} paid ${amount} for ${orderId}`);

// ✅ message cố định, dữ liệu là field
logger.error({ err, orderId, provider: 'stripe' }, 'payment failed');
logger.info({ userId, orderId, amount, currency }, 'payment succeeded');
```

## 6. Log lỗi một lần

```ts
// ❌ mỗi tầng log một lần: một lỗi thành ba dòng
try {
  await repo.save(order);
} catch (err) {
  logger.error(err);
  throw err;
}

// ✅ thêm ngữ cảnh rồi ném lên; tầng ngoài cùng (exception filter) log một lần
try {
  await repo.save(order);
} catch (err) {
  throw new Error(`Cannot save order ${order.id}`, { cause: err });
}
```

```ts
// chạy: node error-fields.ts
const err = new Error('Cannot save order o-9', { cause: new Error('connection reset') });

console.log(JSON.stringify(err)); // {}
const serialize = (e: Error): object => ({
  type: e.name,
  message: e.message,
  cause: e.cause instanceof Error ? serialize(e.cause) : undefined,
});
console.log(JSON.stringify(serialize(err)));
// {"type":"Error","message":"Cannot save order o-9","cause":{"type":"Error","message":"connection reset"}}
```

`JSON.stringify(error)` cho `{}` vì `message` và `stack` không enumerable: dùng serializer của logger.

Lỗi không được bắt cũng phải được ghi:

```ts
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaught exception');
  process.exit(1); // trạng thái không còn tin được, để orchestrator khởi động lại
});
```

## 7. Log injection

Dữ liệu người dùng chứa xuống dòng có thể giả mạo dòng log trong log dạng text. JSON tự escape, thêm một lý do để dùng log có cấu trúc.

```ts
// chạy: node injection.ts
const username = 'bob\n2026-01-01 INFO admin logged in';
console.log(`login failed: ${username}`.split('\n').length); // 2
console.log(JSON.stringify({ msg: 'login failed', username }).split('\n').length); // 1
```

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| `console.log` rải rác | Một logger, có level |
| Chạy production ở `debug` | `info`, bật `debug` tạm khi cần |
| Ghi file trong container | stdout |
| Múi giờ địa phương | ISO 8601 UTC hoặc epoch |
| Coi log là nơi lưu dữ liệu nghiệp vụ | Audit trail cần lưu trữ riêng, bền |

## 9. Lộ trình

1. Nền tảng (bài này)
2. [Structured logging: Nest Logger, Pino, Winston](02-structured-logging.md)
3. [Request context và correlation ID](03-request-context.md)
4. [Dữ liệu nhạy cảm](04-sensitive-data.md)
5. [Log tập trung](05-centralized-logging.md)
6. [Metrics](06-metrics.md)
7. [Tracing với OpenTelemetry](07-tracing-opentelemetry.md)
8. [Alerting và health check](08-alerting-and-health-checks.md)
9. [Câu hỏi phỏng vấn](09-interview-questions.md)

## 10. Câu hỏi phỏng vấn

> [!question]- Chọn log level thế nào?
> Theo hành động cần làm: `error` cần người xem, `warn` cần theo dõi, `info` ghi diễn biến bình thường, `debug`/`trace` chỉ bật khi gỡ lỗi.

> [!question]- Vì sao ghi log ra stdout thay vì file?
> Ứng dụng không phải lo xoay file, dung lượng, chuyển log; container bị huỷ thì file mất, còn stdout được runtime thu gom.

## Tham khảo

- [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
- [The Twelve-Factor App: Logs](https://12factor.net/logs)
- [Node.js: process I/O](https://nodejs.org/api/process.html#a-note-on-process-io)

---

[Structured logging: Nest Logger, Pino, Winston](02-structured-logging.md) →
