---
title: "Logging: nền tảng, log level và nội dung cần ghi"
status: done
---

# Logging: nền tảng và log level

> [!summary] Tóm tắt
> - **Log** trả lời "chuyện gì đã xảy ra"; **metrics** trả lời "bao nhiêu, nhanh chậm ra sao"; **traces** trả lời "request đi qua đâu".
> - Production: log **có cấu trúc (JSON)** ra **stdout**, để hạ tầng thu gom.
> - Level: `fatal` > `error` > `warn` > `info` > `debug` > `trace`. Mặc định `info`.
> - Ghi log không miễn phí: serialize chạy trên main thread, còn việc ghi ra stdout có thể **sync hoặc async** tuỳ đích và hệ điều hành.
> - Mỗi log cần **context** (request ID, user ID, entity ID). Không ghi secret và dữ liệu cá nhân thừa.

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

Observability là khả năng trả lời câu hỏi về trạng thái bên trong hệ thống chỉ từ những gì nó phát ra, kể cả câu hỏi bạn chưa nghĩ tới lúc viết code. Ba tín hiệu khác nhau ở **đơn vị dữ liệu**, và chính đơn vị đó quyết định chi phí:

| Tín hiệu | Đơn vị | Dung lượng tăng theo | Câu hỏi |
|---|---|---|---|
| **Logs** | Một event | Số event × kích thước event | Chính xác lỗi gì? |
| **Metrics** | Số đã cộng dồn theo thời gian | Số tổ hợp label, **không** theo traffic | Hệ thống có đang ổn không? |
| **Traces** | Cây span của một request | Số request được giữ × số span | Chậm ở đâu? |

Ví dụ service nhận 1.000 request/s, mỗi request sinh 2 dòng log 500 byte: log là 1 MB/s, khoảng 86 GB một ngày, và traffic gấp đôi thì dung lượng gấp đôi. Một counter `http_requests_total` thì vẫn chỉ là một con số trong memory, dù có 1 hay 1 triệu request; mỗi lần scrape lấy đúng một sample. Đổi lại metric đã mất thông tin chi tiết: biết có 40 lỗi nhưng không biết đơn hàng nào.

Vì vậy ba tín hiệu bổ sung nhau theo thứ tự điều tra: **alert từ metric → mở trace của request chậm hoặc lỗi → đọc log theo `trace_id`**. Chi tiết ở [Metrics](06-metrics.md) và [Tracing](07-tracing-opentelemetry.md).

## 2. Log level

| Level | Dùng khi | Ví dụ |
|---|---|---|
| `fatal` | Process không thể tiếp tục | Không đọc được config bắt buộc |
| `error` | Một thao tác thất bại, cần người xem | Payment lỗi, không tự phục hồi |
| `warn` | Bất thường nhưng vẫn chạy | Retry mới thành công, gần hết quota |
| `info` | Business event, lifecycle | Đơn hàng tạo, service khởi động |
| `debug` | Chi tiết để debug | Tham số, nhánh được chọn |
| `trace` | Rất chi tiết | Từng bước trong vòng lặp |

Cơ chế chỉ là so sánh số: mỗi level có một trọng số (Pino: `trace`=10 đến `fatal`=60), lời gọi có trọng số nhỏ hơn ngưỡng trong config thì bị bỏ. Điểm hay bị hiểu nhầm: **lời gọi bị bỏ không có nghĩa là miễn phí**. JavaScript tính toàn bộ argument trước khi gọi hàm, nên `logger.debug(JSON.stringify(bigObject))` vẫn serialize object đó dù `debug` đang tắt (cách tránh ở [bài structured logging](02-structured-logging.md#3-pino)).

Level phải đổi được bằng config (`LOG_LEVEL`), không cần build lại. Khi điều tra sự cố, bật `debug` cho một service trong thời gian ngắn, rồi tắt.

> [!tip] Phân biệt `warn` và `error`
> Hỏi: "Có ai cần làm gì không?" Lỗi do client (validate sai, `404`) thường là `info`/`debug`, không phải `error`. Nếu `error` đầy noise, không ai còn nhìn nó. Muốn phát hiện tỉ lệ `4xx` tăng bất thường thì dùng metric.

Node/NestJS dùng tên hơi khác: Nest có `verbose` và `log` (tương đương `info`); Pino dùng `trace`…`fatal`.

## 3. console và stream

`console.log`, `console.info`, `console.debug` ghi ra **stdout**; `console.error`, `console.warn` ghi ra **stderr**. Phía dưới là `process.stdout.write`. Điều quyết định ảnh hưởng tới [event loop](../../02-languages/javascript/20-event-loop.md) là stream đó nối với gì và chạy trên OS nào. Theo tài liệu Node.js:

| Đích | Windows | POSIX (Linux, macOS) |
|---|---|---|
| File (`node app.js > app.log`) | sync | sync |
| TTY (terminal) | async | sync |
| Pipe, socket (`node app.js \| tee`, container) | sync | **async** |

**Sync** nghĩa là lời gọi `write` chỉ trả về khi OS đã nhận dữ liệu. Với file local thường rất nhanh, nhưng nếu đầu đọc của pipe đọc chậm hoặc disk bị nghẽn, main thread đứng chờ và **mọi request khác trong process đứng theo**.

**Async** nghĩa là `write` trả về ngay; phần OS chưa nhận được nằm trong buffer ở memory của process. Trong container Linux, stdout là pipe nên là trường hợp này. Hai hệ quả:

- Nếu đầu đọc chậm hơn tốc độ ghi, event loop không bị chặn nhưng buffer phình ra. `write()` trả `false` để báo backpressure, còn `console.log` không trả gì cho bạn để mà giảm tốc.
- `process.exit()` có thể kết thúc process khi buffer chưa ghi hết, mất đúng những dòng cuối, thường là những dòng giải thích vì sao crash.

Đoạn sau mô phỏng đầu đọc chậm bằng một `Writable` mất 5 ms cho mỗi chunk (không dùng stdout thật để kết quả giống nhau trên mọi OS):

```ts
// chạy: node slow-sink.ts
import { Writable } from 'node:stream';

let written = 0;
const sink = new Writable({
  highWaterMark: 1024,
  write(_chunk, _enc, done) {
    setTimeout(() => { written++; done(); }, 5);
  },
});

const line = 'x'.repeat(100) + '\n';
let ok = true;
for (let i = 0; i < 200; i++) ok = sink.write(line); // không chờ 'drain'

console.log(ok, sink.writableLength, written); // false 20200 0
sink.end(() => console.log(written)); // 200
```

Vòng lặp chạy xong khi **chưa dòng nào** được ghi: 20.200 byte đang nằm trong memory, `write` trả `false` mà không ai quan tâm. Ghi nhanh hơn đầu đọc trong thời gian dài thì memory tăng mãi.

Dù sync hay async, phần **chuẩn bị** dòng log (format, `JSON.stringify`, redact) luôn chạy trên thread gọi nó. Log một object vài MB là chặn event loop đúng bằng thời gian serialize object đó.

`console` đủ cho script. Server cần thêm level, JSON, context, redact và kiểm soát buffer. Theo nguyên tắc 12-factor, application **ghi ra stdout**, còn xoay file và chuyển log đi là việc của hạ tầng ([log tập trung](05-centralized-logging.md)).

## 4. Logger tối giản để hiểu cơ chế

Một logger có ba việc: lọc theo level, gộp context với field, ghi một dòng JSON. `child` chỉ là logger mới có `base` rộng hơn.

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

Hàm `write` được truyền từ ngoài vào: đó là chỗ quyết định sync hay async, và cũng giúp test dễ.

## 5. Nên ghi gì

| Nên ghi | Không ghi |
|---|---|
| Request: method, route, status, duration | Password, token, cookie, API key |
| Error kèm stack và `cause` | Số thẻ, giấy tờ tuỳ thân |
| Security event: đăng nhập sai, đổi quyền | Toàn bộ request/response body |
| Business event: đơn tạo, payment | Dữ liệu cá nhân không cần cho debug |
| Call ra ngoài chậm hoặc lỗi | Log trong hot loop |

Một log tốt trả lời được: **khi nào, ở đâu, ai, làm gì, kết quả ra sao**.

```ts
// ❌ không search được, không biết đơn nào
logger.error('Error!!!');
logger.info(`User ${userId} paid ${amount} for ${orderId}`);

// ✅ message cố định, dữ liệu là field (cú pháp Pino)
logger.error({ err, orderId, provider: 'stripe' }, 'payment failed');
logger.info({ userId, orderId, amount, currency }, 'payment succeeded');
```

Message cố định cho phép đếm "payment failed xảy ra bao nhiêu lần" bằng một phép so sánh bằng. Message nội suy tạo ra mỗi lần một chuỗi khác nhau, không nhóm được.

## 6. Log lỗi một lần

Nếu mỗi layer đều log rồi throw lại, một lỗi thành ba dòng `error`, đếm sai tỉ lệ lỗi và người đọc tưởng có ba sự cố.

```ts
// ❌ mỗi layer log một lần
try {
  await repo.save(order);
} catch (err) {
  logger.error(err);
  throw err;
}

// ✅ thêm context rồi throw lên; layer ngoài cùng (exception filter) log một lần
try {
  await repo.save(order);
} catch (err) {
  throw new Error(`Cannot save order ${order.id}`, { cause: err });
}
```

`cause` giữ nguyên error gốc và stack của nó, nên layer ngoài cùng vẫn thấy cả chuỗi. Nhưng serialize phải đúng cách:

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

`JSON.stringify(error)` cho `{}` vì `message`, `stack` và `cause` ở đây không enumerable: dùng serializer của logger (Pino: key `err`), và kiểm tra output thật xem `cause` có xuất hiện không.

Error không được catch cũng phải được ghi:

```ts
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaught exception');
  process.exit(1); // state không còn tin được, để orchestrator restart
});
```

Đây là chỗ sync/async quan trọng: `process.exit` không chờ I/O async. Logger phải flush sync lúc thoát (Pino đăng ký handler khi process exit để làm việc này với destination mặc định). Không handler nào chạy được khi process bị `SIGKILL` hay OOM killer giết, nên phần log còn trong buffer mất hẳn.

## 7. Log injection

Dữ liệu người dùng chứa ký tự xuống dòng có thể giả mạo một dòng log trong log dạng text. JSON escape `\n`, thêm một lý do để dùng structured log.

```ts
// chạy: node injection.ts
const username = 'bob\n2026-01-01 INFO admin logged in';
console.log(`login failed: ${username}`.split('\n').length); // 2
console.log(JSON.stringify({ msg: 'login failed', username }).split('\n').length); // 1
```

JSON chỉ bảo vệ cấu trúc dòng. Giá trị vẫn là input không tin được: giới hạn độ dài (một header 1 MB thành một dòng log 1 MB), và công cụ hiển thị log phải escape khi render HTML.

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| `console.log` rải rác | Một logger, có level |
| Chạy production ở `debug` | `info`, bật `debug` tạm khi cần |
| Log cả response lớn | Log ID, kích thước, status |
| Ghi file trong container | stdout |
| Timestamp theo timezone local | ISO 8601 UTC hoặc epoch |
| Coi log là nơi lưu business data | [Audit log](05-centralized-logging.md#7-audit-log) lưu riêng, durable |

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
> Theo hành động cần làm: `error` cần người xem, `warn` cần theo dõi, `info` ghi diễn biến bình thường, `debug`/`trace` chỉ bật khi debug.

> [!question]- `console.log` có block event loop không?
> Tuỳ đích và OS. File luôn sync; pipe sync trên Windows, async trên Linux; TTY ngược lại. Async thì không block nhưng buffer trong memory và có thể mất khi process thoát. Serialize thì luôn chạy trên main thread.

> [!question]- Vì sao ghi log ra stdout thay vì file?
> Application không phải lo xoay file, dung lượng, chuyển log; container bị xoá thì file bên trong mất, còn stdout được runtime thu gom.

## Tham khảo

- [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
- [The Twelve-Factor App: Logs](https://12factor.net/logs)
- [Node.js: process I/O](https://nodejs.org/api/process.html#a-note-on-process-io)

---

[Structured logging: Nest Logger, Pino, Winston](02-structured-logging.md) →
