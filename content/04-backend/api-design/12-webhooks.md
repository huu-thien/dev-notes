---
title: "Webhook"
status: done
---

# Webhook

> [!summary] Tóm tắt 30 giây
> - Webhook là **HTTP callback**: bên phát gọi `POST` tới URL của bên nhận khi có sự kiện.
> - Bên nhận: **xác minh chữ ký trên raw body**, kiểm timestamp, trả `2xx` nhanh, xử lý bất đồng bộ, **chống trùng**.
> - Bên phát: retry có backoff, ký, chống **SSRF**.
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

```mermaid
sequenceDiagram
    participant P as Provider
    participant R as Receiver
    participant Q as Queue
    participant W as Worker
    P->>R: POST /webhooks, chữ ký
    R->>R: kiểm chữ ký, timestamp
    R->>Q: lưu event (unique theo id)
    R-->>P: 2xx ngay
    Q->>W: xử lý
    Note over P,R: không nhận 2xx thì P gửi lại
```

Đặc điểm phải chấp nhận: **at-least-once** (có trùng), **không đảm bảo thứ tự**, có thể mất nếu bên nhận chết quá lâu. Cần job đối soát gọi API lấy trạng thái thật.

## 2. Chữ ký

Theo Standard Webhooks:

| Thành phần | Giá trị |
|---|---|
| Header | `webhook-id`, `webhook-timestamp` (giây), `webhook-signature` |
| Nội dung ký | `{id}.{timestamp}.{raw body}` |
| Thuật toán | HMAC-SHA256, base64, tiền tố `v1,` |
| Secret | Base64 của 24–64 byte ngẫu nhiên, tiền tố `whsec_` |
| Xoay khoá | `webhook-signature` chứa nhiều chữ ký, cách nhau bởi dấu cách |

Spec cũng có chữ ký bất đối xứng (ed25519). Nhiều nhà cung cấp (Stripe, GitHub) dùng tên header và format riêng: đọc tài liệu của họ, ưu tiên SDK chính thức.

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
  const expected = Buffer.from(sign(h['webhook-id']!, ts, raw));
  const ok = h['webhook-signature']!.split(' ').some((s) => {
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

Dòng cuối cho thấy: cùng dữ liệu JSON nhưng khác byte là chữ ký sai. Phải ký và kiểm trên **raw body**. Cửa sổ 5 phút là lựa chọn phổ biến, spec chỉ yêu cầu có khoảng dung sai.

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
  constructor(private readonly webhooks: WebhooksService) {}

  @Post('billing')
  @HttpCode(204)
  async billing(
    @Req() req: RawBodyRequest<Request>,
    @Headers() headers: Record<string, string>,
  ) {
    const raw = req.rawBody?.toString('utf8') ?? '';
    if (verify(headers, raw) !== 'ok') throw new UnauthorizedException();
    // INSERT ... ON CONFLICT (event_id) DO NOTHING, rồi đẩy queue
    await this.webhooks.enqueueOnce(headers['webhook-id']!, JSON.parse(raw));
  }
}
```

Route này không dùng auth bằng token người dùng, không áp CSRF. Chữ ký chính là xác thực.

## 4. Bên phát

- Ghi sự kiện bằng **outbox** cùng transaction nghiệp vụ, worker gửi sau: xem [Queue](../general/05-queue-async.md).
- Timeout ngắn (vài giây đến vài chục giây), `2xx` là thành công, **không follow redirect**.
- Retry exponential backoff + jitter, kéo dài nhiều giờ tới nhiều ngày. Tôn trọng `Retry-After`. `410 Gone` thì tắt endpoint.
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

for (const ip of ['93.184.216.34', '127.0.0.1', '169.254.169.254', '192.168.1.5', '::1']) {
  console.log(ip, isPublic(ip));
}
// 93.184.216.34 true
// 127.0.0.1 false
// 169.254.169.254 false
// 192.168.1.5 false
// ::1 false
```

Kiểm tra **IP mà kết nối thật sự dùng** (qua hàm `lookup` tuỳ biến của HTTP client), không chỉ lúc đăng ký URL: DNS rebinding đổi IP giữa hai lần phân giải. Danh sách trên chưa đầy đủ mọi dải đặc biệt, egress proxy là lớp chắc hơn.

Lịch retry ví dụ trong Standard Webhooks: ngay lập tức, rồi 5 giây, 5 phút, 30 phút, 2 giờ, 5 giờ, 10 giờ, 14 giờ, 20 giờ, 24 giờ sau lần trước đó (tổng hơn 3 ngày), mỗi mốc cộng jitter.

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

Endpoint hỏng liên tục nhiều ngày thì tự tắt và báo cho chủ sở hữu, đừng để nó chiếm hết worker. Nên giới hạn đồng thời theo từng endpoint.

## 6. Lỗi thường gặp

❌ `JSON.stringify(req.body)` để kiểm chữ ký. ✅ Raw body.

❌ So chữ ký bằng `===` (lộ thông tin qua thời gian). ✅ `timingSafeEqual`.

❌ Xử lý 30 giây rồi mới trả `200`: bên phát timeout và gửi lại. ✅ Lưu rồi trả ngay.

❌ Không chống trùng: cộng tiền hai lần. ✅ Unique theo event id.

❌ Tin thứ tự đến: `updated` cũ đè trạng thái mới. ✅ So version/timestamp, hoặc gọi API lấy bản mới nhất.

## 7. Câu hỏi phỏng vấn

> [!question]- Webhook khác polling
> Webhook đẩy khi có sự kiện, ít tốn tài nguyên, gần realtime, nhưng bên nhận phải có endpoint công khai và xử lý trùng, mất. Polling đơn giản, tự kiểm soát, tốn request. Hệ thống tài chính thường dùng cả hai (webhook + đối soát).

> [!question]- Làm sao biết webhook đúng là từ Stripe
> Kiểm chữ ký HMAC (hoặc chữ ký bất đối xứng) trên raw body với secret của endpoint, kiểm timestamp chống replay. IP allowlist chỉ là lớp phụ.

## Tham khảo

- [Standard Webhooks specification](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- [NestJS raw body](https://docs.nestjs.com/faq/raw-body)
- [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)

---

Bài trước: [WebSocket và SSE](./11-websocket-sse.md) · Bài sau: [Câu hỏi phỏng vấn](./13-interview-questions.md)
