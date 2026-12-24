---
title: "Webhook"
status: done
---

# Webhook

> [!summary] Tóm tắt
> - Webhook là **HTTP callback**: bên phát gọi `POST` tới URL của bên nhận khi có event.
> - Bên phát không biết bên nhận đã xử lý hay chưa nếu mất response, nên phải retry: giao hàng là **at-least-once**.
> - Bên nhận: **xác minh chữ ký trên raw body**, kiểm timestamp, lưu bền vững rồi trả `2xx`, xử lý bất đồng bộ, **chống trùng**.
> - Bên phát: outbox, retry có backoff, ký, chống **SSRF**.
> - Quy ước tham khảo: [Standard Webhooks](https://www.standardwebhooks.com/) (không phải RFC).

## Mục lục

- [1. Luồng đúng](#1-luồng-đúng)
- [2. Chữ ký](#2-chữ-ký)
- [3. Bên nhận với NestJS](#3-bên-nhận-với-nestjs)
- [4. Bên phát](#4-bên-phát)
- [5. Chống SSRF và lịch retry](#5-chống-ssrf-và-lịch-retry)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Luồng đúng

Thanh toán hoàn tất vài phút sau khi người dùng rời trang. Bạn có thể hỏi provider liên tục, hoặc để provider gọi bạn khi có kết quả. Cách thứ hai là webhook.

```mermaid
sequenceDiagram
    participant P as Provider
    participant R as Receiver
    participant Q as Inbox hoặc queue
    participant W as Worker
    P->>R: POST /webhooks, chữ ký
    R->>R: kiểm chữ ký, timestamp
    R->>Q: lưu event (unique theo id)
    R-->>P: 2xx ngay
    Q->>W: xử lý
    Note over P,R: không nhận 2xx thì P gửi lại
```

Vì sao trùng là điều không tránh được:

```text
10:00:00.0  P gửi evt_1 (lần 1)
10:00:00.2  R xử lý xong, đã cộng tiền
10:00:00.3  R trả 200, nhưng kết nối rớt, P không nhận được
10:00:05    P thấy thất bại, gửi evt_1 (lần 2)
10:00:05.1  R phải nhận ra evt_1 đã xử lý, trả 2xx, KHÔNG cộng lần nữa
```

P không phân biệt được "R chưa nhận" với "R làm xong nhưng mất response". Đặc điểm phải chấp nhận: có trùng, **không đảm bảo thứ tự** (event đang retry bị event sau vượt), và có thể mất hẳn nếu bên nhận chết lâu hơn lịch retry. Cần job đối soát gọi API lấy trạng thái thật.

## 2. Chữ ký

URL webhook là công khai, ai cũng `POST` được `invoice.paid` giả. Chữ ký HMAC giải quyết: hai bên chung một secret, provider tính HMAC trên nội dung, bên nhận tính lại và so. Kẻ không có secret không tạo được chữ ký đúng.

Theo Standard Webhooks:

| Thành phần | Giá trị |
|---|---|
| Header | `webhook-id`, `webhook-timestamp` (giây), `webhook-signature` |
| Nội dung ký | `{id}.{timestamp}.{raw body}` |
| Thuật toán | HMAC-SHA256, base64, tiền tố `v1,` |
| Secret | Base64 của 24–64 byte ngẫu nhiên, tiền tố `whsec_` |
| Xoay khoá | `webhook-signature` chứa nhiều chữ ký, cách nhau bởi dấu cách |

- `id` nằm trong nội dung ký nên không đổi được để qua mặt bước chống trùng. Nó **giữ nguyên qua các lần retry**.
- `timestamp` chống **replay**: request hợp lệ bị bắt lại và gửi sau một giờ sẽ bị từ chối. Trong cửa sổ cho phép thì chống trùng theo `id` chặn tiếp.
- Khi xoay secret, provider ký bằng cả khoá cũ và mới, bên nhận đổi khoá lúc nào cũng không mất event.

Spec cũng có chữ ký bất đối xứng (Ed25519). Nhiều nhà cung cấp dùng tên header và format riêng. Ví dụ Stripe dùng header `Stripe-Signature: t=...,v1=...`, ký `{t}.{body}`, mã hoá hex, SDK mặc định dung sai 5 phút. Đọc tài liệu của họ, ưu tiên SDK chính thức.

```ts
// run: webhook.ts
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';

const secret = `whsec_${randomBytes(32).toString('base64')}`; // secret giả, sinh lúc chạy
const key = Buffer.from(secret.slice('whsec_'.length), 'base64');
const sign = (id: string, ts: number, body: string) =>
  `v1,${createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64')}`;

function verify(h: Record<string, string>, raw: string, nowSec = Math.floor(Date.now() / 1000)) {
  const ts = Number(h['webhook-timestamp']);
  if (!Number.isInteger(ts) || Math.abs(nowSec - ts) > 300) return 'stale';
  const expected = Buffer.from(sign(h['webhook-id'] ?? '', ts, raw));
  const ok = (h['webhook-signature'] ?? '').split(' ').some((s) => {
    const got = Buffer.from(s);
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
  return ok ? 'ok' : 'bad signature';
}

const now = 1_000_000;
const body = '{"type":"invoice.paid","amount":1}';
const headers = { 'webhook-id': 'msg_1', 'webhook-timestamp': String(now), 'webhook-signature': sign('msg_1', now, body) };

console.log(verify(headers, body, now)); // ok
console.log(verify(headers, body.replace('1', '9'), now)); // bad signature
console.log(verify(headers, body, now + 3600)); // stale
console.log(verify(headers, JSON.stringify(JSON.parse(body), null, 1), now)); // bad signature
```

Dòng cuối cho thấy: cùng dữ liệu JSON nhưng khác byte là chữ ký sai. Phải ký và kiểm trên **raw body**. Cửa sổ 5 phút là lựa chọn phổ biến, spec chỉ yêu cầu có khoảng dung sai. `timingSafeEqual` cần thiết vì `===` dừng ở ký tự khác đầu tiên, thời gian so sánh có thể để lộ dần chữ ký đúng.

## 3. Bên nhận với NestJS

Bật `rawBody` để giữ nguyên byte:

```ts
const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
```

```ts
import {
  Controller, Headers, HttpCode, Post, RawBodyRequest, Req, UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';

@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly inbox: InboxService) {}

  @Post('billing')
  @HttpCode(204)
  async billing(
    @Req() req: RawBodyRequest<Request>,
    @Headers() headers: Record<string, string>,
  ) {
    const raw = req.rawBody?.toString('utf8') ?? '';
    if (verify(headers, raw) !== 'ok') throw new UnauthorizedException();
    // INSERT INTO webhook_inbox ... ON CONFLICT (event_id) DO NOTHING
    await this.inbox.save(headers['webhook-id']!, JSON.parse(raw));
  }
}
```

Route này không dùng auth bằng token người dùng, không áp CSRF. Chữ ký chính là xác thực.

### Chống trùng phải nguyên tử

Các cách làm sai đều hỏng ở khoảng giữa hai bước:

| Cách làm | Hỏng khi |
|---|---|
| `SELECT` kiểm tra rồi `INSERT` | Hai lần giao đến cùng lúc, cả hai thấy "chưa có" |
| Đánh dấu đã nhận, sau đó đẩy vào queue | Đẩy queue lỗi: retry bị coi là trùng, **mất event** |
| Cộng tiền, sau đó đánh dấu | Crash ở giữa: retry cộng lần nữa |

Cách đúng: unique constraint làm trọng tài, và ghi dấu cùng transaction với thứ cần bảo vệ.

```sql
CREATE TABLE webhook_inbox (
  event_id     text PRIMARY KEY,
  payload      jsonb NOT NULL,
  received_at  timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

-- HTTP handler: một câu INSERT, commit xong mới trả 2xx
INSERT INTO webhook_inbox (event_id, payload) VALUES ($1, $2)
ON CONFLICT (event_id) DO NOTHING;

-- Worker: lấy và xử lý trong cùng một transaction
BEGIN;
SELECT event_id, payload FROM webhook_inbox
 WHERE processed_at IS NULL
 LIMIT 1 FOR UPDATE SKIP LOCKED;
-- cập nhật nghiệp vụ ở đây, rồi:
UPDATE webhook_inbox SET processed_at = now() WHERE event_id = $1;
COMMIT;
```

Chính bảng inbox làm queue nên không có khoảng hở giữa "đã ghi" và "đã đẩy". Worker crash thì transaction rollback, dòng đó được worker khác lấy lại. Nếu tác dụng phụ nằm ngoài database (gửi email, gọi API khác), transaction không bảo vệ được: truyền `event_id` làm idempotency key cho bên kia. Xem [lỗi và idempotency](./04-errors-idempotency.md).

### Thứ tự

```text
10:00  sinh evt_a (subscription = active),   giao thất bại, chờ retry
10:01  sinh evt_b (subscription = canceled), giao thành công
10:05  evt_a giao lại -> nếu ghi đè, subscription đã huỷ sống lại
```

Dedupe theo id không chặn được vì hai event khác nhau. Dùng version của object trong payload (`UPDATE ... WHERE version < $new`), hoặc coi event chỉ là tín hiệu rồi gọi API lấy trạng thái mới nhất. So timestamp cũng được khi đủ độ phân giải: timestamp theo giây có thể trùng giữa hai event.

## 4. Bên phát

- Ghi event bằng **outbox** cùng transaction nghiệp vụ, worker gửi sau: xem [Queue](../general/05-queue-async.md). Gọi HTTP ngay trong transaction thì endpoint chậm của khách giữ lock database, và rollback sau khi đã gửi tạo ra event không có thật.
- Đặt timeout (Standard Webhooks khuyến nghị 15–30 giây), `2xx` là thành công, **không follow redirect** (`3xx` tính là thất bại).
- Retry exponential backoff + jitter, kéo dài nhiều giờ tới nhiều ngày. Tôn trọng `Retry-After`. `410 Gone` thì tắt endpoint.
- Mỗi lần thử: giữ nguyên `webhook-id` và body, ký lại với timestamp mới.
- Cho khách hàng xem lịch sử gửi và **replay** thủ công.
- Payload gọn, có `type`, `timestamp`, ID. Dữ liệu nhạy cảm: chỉ gửi ID, bên nhận gọi API lấy chi tiết.
- **SSRF**: URL do người dùng nhập có thể trỏ vào `localhost`, IP nội bộ, metadata của cloud. Chặn dải IP nội bộ **sau khi resolve DNS**, chỉ cho `https`, chạy worker ở mạng cô lập hoặc qua egress proxy.

## 5. Chống SSRF và lịch retry

```ts
// run: ssrf.ts
import { BlockList, isIP } from 'node:net';

const blocked = new BlockList();
for (const [ip, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) {
  blocked.addSubnet(ip, prefix, 'ipv4');
}
blocked.addAddress('::1', 'ipv6');
blocked.addSubnet('fc00::', 7, 'ipv6');
blocked.addSubnet('fe80::', 10, 'ipv6');

const isPublic = (ip: string) => {
  const v = isIP(ip);
  return v !== 0 && !blocked.check(ip, v === 4 ? 'ipv4' : 'ipv6');
};

for (const ip of ['93.184.216.34', '127.0.0.1', '169.254.169.254', '192.168.1.5', '::1', '::ffff:127.0.0.1']) {
  console.log(ip, isPublic(ip));
}
// 93.184.216.34 true
// 127.0.0.1 false
// 169.254.169.254 false
// 192.168.1.5 false
// ::1 false
// ::ffff:127.0.0.1 false
```

Kiểm tra **IP mà kết nối thật sự dùng** (qua hàm `lookup` tuỳ biến của HTTP client), không chỉ lúc đăng ký URL: DNS rebinding đổi IP giữa hai lần phân giải. Khi URL chứa sẵn IP thì không có bước DNS nên `lookup` không được gọi, phải kiểm riêng. Danh sách trên chưa đầy đủ mọi dải đặc biệt, egress proxy là lớp chắc hơn.

Lịch retry ví dụ trong Standard Webhooks: ngay lập tức, rồi 5 giây, 5 phút, 30 phút, 2 giờ, 5 giờ, 10 giờ, 14 giờ, 20 giờ, 24 giờ sau lần trước đó (tổng hơn 3 ngày), mỗi mốc cộng jitter. Các mốc đầu ngắn để vượt lỗi thoáng qua, các mốc sau dài để chịu được sự cố cả ngày. Jitter tránh việc mọi event tồn đọng cùng đập vào endpoint vừa sống lại.

Bảng lưu việc giao hàng phía phát:

```sql
CREATE TABLE webhook_delivery (
  id              uuid PRIMARY KEY,
  endpoint_id     uuid NOT NULL,
  event_id        uuid NOT NULL,
  attempt         int  NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL,
  last_status     int,
  delivered_at    timestamptz,
  UNIQUE (endpoint_id, event_id)
);
```

Worker lấy các dòng `delivered_at IS NULL AND next_attempt_at <= now()`, gửi, rồi ghi `last_status` và dời `next_attempt_at` theo lịch. Endpoint hỏng liên tục nhiều ngày thì tự tắt và báo cho chủ sở hữu, đừng để nó chiếm hết worker. Giới hạn đồng thời theo từng endpoint, nếu không một khách hàng trả lời sau 30 giây làm chậm webhook của mọi khách khác. Metric nên có: tỉ lệ thành công theo endpoint và tuổi của delivery chưa giao lâu nhất.

## 6. Lỗi thường gặp

❌ `JSON.stringify(req.body)` để kiểm chữ ký. ✅ Raw body.

❌ So chữ ký bằng `===` (lộ thông tin qua thời gian). ✅ `timingSafeEqual`.

❌ Xử lý 30 giây rồi mới trả `200`: bên phát timeout và gửi lại, hai lần xử lý chạy chồng nhau. ✅ Lưu rồi trả ngay.

❌ Trả `2xx` trước khi lưu bền vững: process chết là mất event, bên phát không gửi lại. ✅ Commit rồi mới trả.

❌ Không chống trùng: cộng tiền hai lần. ✅ Unique theo event id.

❌ Tin thứ tự đến: `updated` cũ đè trạng thái mới. ✅ So version, hoặc gọi API lấy bản mới nhất.

## 7. Câu hỏi phỏng vấn

> [!question]- Webhook khác polling
> Webhook đẩy khi có event, ít tốn request, gần realtime, nhưng bên nhận phải có endpoint công khai và xử lý trùng, mất. Polling đơn giản, tự kiểm soát, tốn request. Hệ thống tài chính thường dùng cả hai (webhook + đối soát).

> [!question]- Làm sao biết webhook đúng là từ Stripe
> Kiểm chữ ký HMAC trong `Stripe-Signature` trên raw body với secret của endpoint, kiểm timestamp chống replay. IP allowlist chỉ là lớp phụ.

> [!question]- Vì sao không đảm bảo được exactly-once
> Bên phát không phân biệt được request mất với response mất, nên hoặc gửi lại (có trùng) hoặc không (có thể mất). Cách làm là at-least-once cộng xử lý idempotent.

## Tham khảo

- [Standard Webhooks specification](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- [Stripe: Webhooks](https://docs.stripe.com/webhooks)
- [NestJS raw body](https://docs.nestjs.com/faq/raw-body)
- [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)

---

Bài trước: [WebSocket và SSE](./11-websocket-sse.md) · Bài sau: [Câu hỏi phỏng vấn](./13-interview-questions.md)
