---
title: "Realtime: polling, SSE và WebSocket"
status: done
---

# Realtime: polling, SSE và WebSocket

> [!summary] Tóm tắt
> - **SSE**: server đẩy một chiều qua một response HTTP không kết thúc, `EventSource` tự nối lại và gửi `Last-Event-ID`.
> - **WebSocket**: handshake HTTP rồi chuyển sang giao thức frame hai chiều. Giao thức ứng dụng, reconnect, heartbeat do bạn lo.
> - Kết nối chết có thể không báo gì: cần heartbeat. Mất kết nối có thể mất message: cần ID và phát bù.
> - Nhiều instance cần **pub/sub** chung để đẩy đúng client.
> - **WebTransport** (HTTP/3) đã có trên các browser chính từ 2026, nhưng phía server, nhất là Node.js, chưa có sẵn.

## Mục lục

- [1. Chọn cách nào](#1-chọn-cách-nào)
- [2. Server-Sent Events](#2-server-sent-events)
- [3. WebSocket](#3-websocket)
- [4. NestJS](#4-nestjs)
- [5. Scale và vận hành](#5-scale-và-vận-hành)
- [6. Giao thức message: ack và phát bù](#6-giao-thức-message-ack-và-phát-bù)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Chọn cách nào

HTTP truyền thống là client hỏi, server trả lời, nên server không tự báo được "đơn hàng vừa thanh toán". **Short polling** hỏi lại mỗi N giây: 10.000 client hỏi mỗi 5 giây là 2.000 request/giây dù không có gì mới, và độ trễ tới 5 giây. **Long polling** để server giữ request cho tới khi có dữ liệu rồi client gọi request kế tiếp: hết độ trễ chờ, nhưng mỗi message vẫn tốn một request.

| | Short polling | Long polling | SSE | WebSocket |
|---|---|---|---|---|
| Chiều | client hỏi | client hỏi, server giữ | server → client | hai chiều |
| Giao thức | HTTP | HTTP | HTTP | Upgrade từ HTTP (RFC 6455) |
| Reconnect | Tự nhiên | Tự viết | Có sẵn (`EventSource`) | Tự viết |
| Dữ liệu | Bất kỳ | Bất kỳ | Text UTF-8 | Text và binary |
| Hợp | Đổi chậm | Tương thích cũ | Notification, progress, token AI | Chat, game, cộng tác |

## 2. Server-Sent Events

Response có `Content-Type: text/event-stream` và không đóng. Server ghi dần từng block, mỗi event kết thúc bằng một dòng trống:

```text
retry: 5000
id: 42
event: order-paid
data: {"orderId":"o_1"}

: dòng bắt đầu bằng dấu hai chấm là comment, dùng làm heartbeat
```

- `data`: nội dung, nhiều dòng `data:` được nối bằng `\n`.
- `event`: tên event, client nghe bằng `addEventListener('order-paid', ...)`. Không có thì là `message`.
- `id`: client nhớ lại để resume.
- `retry`: số ms chờ trước khi nối lại.

```js
const es = new EventSource('/events', { withCredentials: true });
es.addEventListener('order-paid', (e) => render(JSON.parse(e.data), e.lastEventId));
```

### Reconnect với Last-Event-ID

```mermaid
sequenceDiagram
    participant C as EventSource
    participant S as Server
    C->>S: GET /events
    S-->>C: 200 text/event-stream
    S-->>C: id 1, id 2
    Note over C,S: mạng rớt, event 3 và 4 sinh ra lúc này
    Note over C: chờ theo retry
    C->>S: GET /events, Last-Event-ID 2
    S-->>C: phát bù id 3, id 4
    S-->>C: tiếp tục event mới
```

Browser chỉ lo một nửa: gửi lại ID cuối. Server phải **lưu được lịch sử** và phát phần sau ID đó. ID phải ổn định và tăng dần theo stream (sequence trong database, ID của Redis Stream), không phải bộ đếm riêng của từng kết nối. Script sau mô phỏng kết nối đứt giữa event 3:

```ts
// run: sse.ts
import { createServer } from 'node:http';
import { once } from 'node:events';

const history = [1, 2, 3, 4, 5].map((id) => ({ id, data: `tick ${id}` }));
let connections = 0;

const server = createServer((req, res) => {
  const last = Number(req.headers['last-event-id'] ?? 0);
  const first = ++connections === 1;
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
  for (const e of history.filter((h) => h.id > last)) {
    if (first && e.id === 3) return res.end(`id: ${e.id}\ndata: ti`); // đứt giữa event 3
    res.write(`id: ${e.id}\ndata: ${e.data}\n\n`);
  }
  res.end(); // demo. Thực tế giữ mở và dọn dẹp ở req.on('close')
});
server.listen(0);
await once(server, 'listening');
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;

let lastId = '';
const got: string[] = [];
while (got.length < history.length) {
  const res = await fetch(url, { headers: lastId ? { 'Last-Event-ID': lastId } : {} });
  console.log(`connect, Last-Event-ID=${lastId || '-'}`);
  const blocks = (await res.text()).split('\n\n').slice(0, -1); // block chưa đóng thì bỏ
  for (const block of blocks) {
    const fields = new Map(block.split('\n').map((l) => l.split(': ', 2) as [string, string]));
    lastId = fields.get('id')!;
    got.push(fields.get('data')!);
  }
}
console.log(got.join()); // tick 1,tick 2,tick 3,tick 4,tick 5
server.close();
```

Output có hai dòng `connect`, lần hai gửi `Last-Event-ID=2`: event 3 đứt trước dòng trống nên không được dispatch và ID của nó không được ghi nhận, server phát lại đầy đủ.

Trong server thật, vừa replay vừa có event mới đến: hãy **subscribe trước, đọc lịch sử sau**, rồi bỏ các ID đã gửi. Làm ngược lại sẽ mất event sinh ra giữa hai bước.

### Khi nào EventSource không tự nối lại

Theo HTML Standard, lỗi mạng hoặc stream kết thúc thì nối lại. Nhưng response **khác `200`** hoặc sai `Content-Type` thì connection fail vĩnh viễn (`readyState === 2`). Một `401` do token hết hạn hay một `502` từ proxy lúc deploy đều rơi vào đây: cần nghe `onerror` và tự tạo `EventSource` mới. Server muốn client dừng hẳn thì trả `204`.

Lưu ý khác:

- `EventSource` không đặt được header `Authorization`: dùng cookie, hoặc đọc stream bằng `fetch` (khi đó tự viết reconnect và `Last-Event-ID`).
- Trên HTTP/1.1, browser giới hạn khoảng 6 kết nối mỗi origin, và mỗi tab mở một `EventSource` chiếm một chỗ. HTTP/2 giải quyết được.
- Proxy hay buffer response nên event đến dồn cục: tắt buffering (Nginx `proxy_buffering off` hoặc header `X-Accel-Buffering: no`), gửi heartbeat để không bị cắt vì idle.

## 3. WebSocket

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: GET /chat, Upgrade websocket, Sec-WebSocket-Key
    S-->>C: 101 Switching Protocols, Sec-WebSocket-Accept
    C->>S: frame text
    S->>C: frame text
    S->>C: ping
    C-->>S: pong
    C->>S: close 1000
    S-->>C: close 1000
```

### Handshake

Kết nối bắt đầu là một request HTTP/1.1 bình thường, nên đi chung port 443, mang theo cookie, và qua được middleware xác thực:

```http
GET /chat HTTP/1.1
Host: api.example.com
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13
Origin: https://app.example.com
```

```http
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

`Sec-WebSocket-Accept` là base64 của SHA-1(key + một GUID cố định). Nó **không phải xác thực**: chỉ chứng minh server thật sự hiểu WebSocket, không phải một server HTTP trả bừa hay một response lấy từ cache. Sau `101`, cùng kết nối TCP đó không còn nói HTTP nữa.

### Frame

```text
byte 0:  FIN(1) RSV(3) opcode(4)     opcode: 1 text, 2 binary, 8 close, 9 ping, 10 pong, 0 continuation
byte 1:  MASK(1) length(7)           126: độ dài ở 2 byte sau; 127: ở 8 byte sau
[độ dài mở rộng] [masking key 4 byte, nếu MASK=1] payload
```

Client → server **bắt buộc mask** (XOR payload với key ngẫu nhiên), server → client không mask. Lý do: ngăn script chủ động tạo ra chuỗi byte trông giống request HTTP để đầu độc cache của proxy trung gian. Mask không phải mã hoá, muốn bảo mật dùng `wss://` (TLS).

```ts
// run: ws-frame.ts
import { createHash } from 'node:crypto';

const accept = (key: string) =>
  createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
console.log(accept('dGhlIHNhbXBsZSBub25jZQ==')); // s3pPLMBiTxaQ9kYGzzhZRbK+xOo=

// client gửi "Hello" (ví dụ trong RFC 6455)
const frame = Buffer.from('818537fa213d7f9f4d5158', 'hex');
const fin = (frame[0]! & 0x80) !== 0;
const opcode = frame[0]! & 0x0f;
const masked = (frame[1]! & 0x80) !== 0;
const length = frame[1]! & 0x7f;
const mask = frame.subarray(2, 6);
const payload = Buffer.from(frame.subarray(6).map((b, i) => b ^ mask[i % 4]!));
console.log(fin, opcode, masked, length, payload.toString()); // true 1 true 5 Hello
```

11 byte trên wire cho 5 byte dữ liệu. Một message lớn có thể chia thành nhiều frame (`FIN=0`, các frame sau opcode `0`), còn `ping`, `pong`, `close` không được chia và có thể chen giữa. Thư viện ghép lại cho bạn, nhưng phải giới hạn kích thước message (`maxPayload`) để một client không làm cạn memory.

### Đóng kết nối

Đóng đúng là hai bên trao đổi frame `close` kèm code: `1000` bình thường, `1001` server đi vắng (deploy), `1008` vi phạm policy, `1009` message quá lớn, `1011` lỗi server. `1006` không bao giờ được gửi: browser dùng nó để báo kết nối mất mà không có close frame.

Kết nối cũng có thể chết **im lặng**: điện thoại đổi mạng, NAT xoá mapping. TCP không biết cho tới khi gửi dữ liệu và chờ timeout rất lâu. Vì vậy cần ping/pong.

- WebSocket cũng chạy được trên HTTP/2 (RFC 8441) và HTTP/3 (RFC 9220) bằng Extended CONNECT, tuỳ hạ tầng hỗ trợ.
- Node 22+ có sẵn `WebSocket` **client** toàn cục. Server cần thư viện: `ws`, `socket.io`, `uWebSockets.js`.
- **Socket.IO không phải WebSocket thuần**: có giao thức riêng (room, ack, reconnect, fallback), client WebSocket thường không nói chuyện được với nó.

Client có reconnect với backoff và jitter:

```ts
function connect(url: string, attempt = 0) {
  const ws = new WebSocket(url);
  ws.onopen = () => (attempt = 0);
  ws.onmessage = (e) => handle(JSON.parse(e.data));
  ws.onclose = (e) => {
    if (e.code === 1000) return; // đóng chủ động
    const delay = Math.random() * Math.min(30_000, 1000 * 2 ** attempt);
    setTimeout(() => connect(url, attempt + 1), delay);
  };
}
```

**Bảo mật**: WebSocket **không bị CORS chặn**. Trang `evil.com` mở được `wss://api.example.com` và browser có thể gửi kèm cookie (tuỳ `SameSite`): đó là Cross-Site WebSocket Hijacking. Server phải kiểm tra header `Origin`, xác thực lúc handshake, validate từng message, giới hạn kích thước và tần suất.

## 4. NestJS

Phiên bản áp dụng: NestJS 12, `socket.io` 4.8.

```ts
// SSE
import { Controller, Sse, type MessageEvent } from '@nestjs/common';
import { filter, map, type Observable, Subject } from 'rxjs';

@Controller('orders')
export class OrderEventsController {
  private readonly events = new Subject<{ seq: number; userId: string; orderId: string }>();

  @Sse('events')
  stream(@CurrentUser() user: User): Observable<MessageEvent> {
    return this.events.pipe(
      filter((e) => e.userId === user.id),
      map((e) => ({ id: String(e.seq), type: 'order-paid', data: { orderId: e.orderId } })),
    );
  }
}
```

`CurrentUser` là decorator tự viết, lấy user do guard xác thực gắn vào request. Hãy **tự đặt `id`**: nếu bỏ trống, Nest đánh số bằng bộ đếm riêng của từng kết nối, sau reconnect lại bắt đầu từ 1 nên `Last-Event-ID` vô nghĩa. Muốn phát bù thì đọc `@Headers('last-event-id')` và `concat` lịch sử trước stream live (nhớ thứ tự subscribe ở mục 2).

```ts
// WebSocket gateway với socket.io: @nestjs/websockets @nestjs/platform-socket.io
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';

@WebSocketGateway({ cors: { origin: 'https://app.example.com' } })
export class ChatGateway {
  @WebSocketServer() server!: Server;

  @SubscribeMessage('message')
  handle(@MessageBody() body: { room: string; text: string }, @ConnectedSocket() client: Socket) {
    if (!client.rooms.has(body.room)) return { ok: false }; // phân quyền theo room
    this.server.to(body.room).emit('message', { from: client.id, text: body.text });
    return { ok: true }; // gửi về dưới dạng acknowledgement
  }
}
```

Tuỳ chọn `cors` áp cho HTTP long-polling của socket.io. Với transport WebSocket, chặn `Origin` lạ phải dùng tuỳ chọn `allowRequest`. Muốn WebSocket thuần thì dùng `WsAdapter` (`@nestjs/platform-ws`). Gateway phải khai trong `providers`. Nest **không chờ** `handleConnection` async xong mới nhận message: chặn kết nối bằng middleware `server.use()` của socket.io.

## 5. Scale và vận hành

```mermaid
flowchart LR
    C1["Client A"] --> I1["Instance 1"]
    C2["Client B"] --> I2["Instance 2"]
    I1 <--> P["Redis pub/sub hoặc broker"]
    I2 <--> P
```

- Kết nối gắn với một instance. Đẩy message phải qua pub/sub (Socket.IO có Redis adapter).
- Socket.IO bật fallback HTTP long-polling thì load balancer cần **sticky session**: nhiều request của một session phải về cùng instance.
- Mỗi kết nối tốn một file descriptor và memory: giới hạn thường gặp đầu tiên là `ulimit` và idle timeout của load balancer (heartbeat phải ngắn hơn timeout này).
- Deploy làm rớt hàng loạt kết nối: client reconnect có jitter để tránh dồn cục.
- Pub/sub không lưu lịch sử: cần phát bù thì lưu message có số thứ tự ở database hoặc stream.
- **Backpressure**: `send()` không chờ bên nhận. Client chậm làm `bufferedAmount` tăng và memory server phình. Đặt ngưỡng, vượt thì gộp (chỉ giữ giá trị mới nhất), bỏ message không quan trọng, hoặc đóng kết nối.

## 6. Giao thức message: ack và phát bù

WebSocket chỉ cho đường truyền. TCP bảo đảm thứ tự trong một kết nối, không bảo đảm ứng dụng đã xử lý, và khi kết nối mất thì bên gửi không biết message cuối đã tới chưa. Ứng dụng phải tự định nghĩa envelope:

```json
{ "type": "message.new", "seq": 41, "id": "m_9", "data": { "text": "hi" } }
```

- **Server → client**: client nhớ `seq` cuối đã xử lý, khi nối lại gửi lên để server phát phần thiếu.
- **Client → server**: client tự sinh `id`, giữ message cho tới khi nhận `ack`, chưa thấy thì gửi lại. Server dedupe theo `id`, vì có thể đã lưu rồi mà `ack` bị mất.

```ts
// run: resume.ts
type Msg = { seq: number; text: string };

function createRoom(keep = 100) {
  const history: Msg[] = [];
  let seq = 0;
  return {
    publish(text: string) {
      history.push({ seq: ++seq, text });
      if (history.length > keep) history.shift();
    },
    resume(lastSeq: number): Msg[] | 'full-resync' {
      const oldest = history[0]?.seq ?? seq + 1;
      if (lastSeq + 1 < oldest) return 'full-resync'; // đã cắt mất phần cần phát bù
      return history.filter((m) => m.seq > lastSeq);
    },
  };
}

const room = createRoom(3);
for (const t of ['a', 'b', 'c', 'd', 'e']) room.publish(t);
console.log(JSON.stringify(room.resume(4))); // [{"seq":5,"text":"e"}]
console.log(room.resume(1)); // full-resync
```

`full-resync` nghĩa là client phải tải lại trạng thái qua API thường rồi nghe tiếp từ `seq` mới. Lịch sử luôn có giới hạn nên đường này phải tồn tại.

Heartbeat với thư viện `ws` để dọn kết nối chết:

```ts
import { WebSocketServer } from 'ws';

const wss = new WebSocketServer({ port: 8080, maxPayload: 64 * 1024 });
const alive = new WeakSet<object>();

wss.on('connection', (ws) => {
  alive.add(ws);
  ws.on('pong', () => alive.add(ws));
});

const timer = setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.has(ws)) { ws.terminate(); continue; }
    alive.delete(ws);
    ws.ping();
  }
}, 30_000);
wss.on('close', () => clearInterval(timer));
```

Browser tự trả `pong`, nhưng JavaScript không gửi được ping và không thấy ping đến. Muốn client phát hiện server mất, server gửi thêm message heartbeat ở tầng ứng dụng.

Xác thực lúc handshake: browser không đặt được header tuỳ ý cho `new WebSocket()`, nên dùng cookie (kèm kiểm tra `Origin`) hoặc ticket ngắn hạn dùng một lần. Tránh đặt token dài hạn lên query string vì nó vào log.

## 7. Lỗi thường gặp

❌ Lưu danh sách kết nối trong `Map` rồi scale 3 instance: khoảng hai phần ba message không tới. ✅ Pub/sub.

❌ Không heartbeat: kết nối chết nửa vời tồn tại mãi. ✅ Ping/pong, đóng khi quá hạn.

❌ Không gỡ listener khi client ngắt: memory leak.

❌ Chỉ xác thực lúc connect rồi giữ mãi. ✅ Đóng kết nối khi token hết hạn hoặc bị thu hồi.

❌ Cho rằng `send()` thành công là client đã nhận. ✅ Ack và phát bù.

## 8. Câu hỏi phỏng vấn

> [!question]- SSE hay WebSocket cho thông báo
> SSE: chỉ cần server đẩy, chạy trên HTTP thường, có reconnect và `Last-Event-ID` (server vẫn phải lưu lịch sử). WebSocket khi client cũng gửi liên tục, cần binary hoặc độ trễ thấp hai chiều.

> [!question]- Làm sao gửi cho user đang nối ở server khác
> Mỗi instance subscribe channel theo user/room trên pub/sub, publisher gửi vào channel, instance giữ kết nối đẩy xuống. Message quan trọng lưu lại để client lấy bù.

> [!question]- WebSocket có đảm bảo giao hàng không
> Không ở tầng ứng dụng. TCP bảo đảm thứ tự trong một kết nối, nhưng mất kết nối thì message đang bay có thể mất. Cần ack, ID và phát lại.

## Tham khảo

- [HTML Standard: Server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html)
- [RFC 6455: WebSocket](https://www.rfc-editor.org/rfc/rfc6455)
- [NestJS SSE](https://docs.nestjs.com/techniques/server-sent-events), [Gateways](https://docs.nestjs.com/websockets/gateways)
- [MDN: WebTransport](https://developer.mozilla.org/docs/Web/API/WebTransport_API)

---

Bài trước: [gRPC](./10-grpc.md) · Bài sau: [Webhook](./12-webhooks.md)
