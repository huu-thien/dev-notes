---
title: "Realtime: polling, SSE và WebSocket"
status: done
---

# Realtime: polling, SSE và WebSocket

> [!summary] Tóm tắt 30 giây
> - **SSE**: server đẩy một chiều qua HTTP thường, browser tự nối lại. Đủ cho thông báo, tiến độ, stream token AI.
> - **WebSocket**: hai chiều, giữ kết nối, tự lo giao thức ứng dụng, reconnect, heartbeat.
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

| | Short polling | Long polling | SSE | WebSocket |
|---|---|---|---|---|
| Chiều | client hỏi | client hỏi, server giữ | server → client | hai chiều |
| Giao thức | HTTP | HTTP | HTTP | Nâng cấp từ HTTP (RFC 6455) |
| Reconnect | Tự nhiên | Tự viết | Có sẵn (`EventSource`) | Tự viết |
| Dữ liệu | Bất kỳ | Bất kỳ | Text UTF-8 | Text và binary |
| Hợp | Đổi chậm | Tương thích cũ | Notification, progress | Chat, game, cộng tác |

## 2. Server-Sent Events

Response `Content-Type: text/event-stream`, mỗi sự kiện kết thúc bằng một dòng trống:

```text
retry: 5000
id: 42
event: order-paid
data: {"orderId":"o_1"}

: dòng bắt đầu bằng dấu hai chấm là comment, dùng làm heartbeat
```

Mất kết nối, `EventSource` tự nối lại và gửi `Last-Event-ID` để server phát tiếp phần thiếu.

```ts
// run: sse.ts
import { createServer } from 'node:http';
import { once } from 'node:events';

const server = createServer((req, res) => {
  const last = Number(req.headers['last-event-id'] ?? 0);
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
  for (let id = last + 1; id <= 3; id++) res.write(`id: ${id}\ndata: tick ${id}\n\n`);
  res.end(); // demo: kết thúc ngay. Thực tế giữ mở và dọn dẹp ở req.on('close')
});
server.listen(0);
await once(server, 'listening');
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;

const res = await fetch(url, { headers: { 'Last-Event-ID': '1' } });
console.log((await res.text()).trim().split('\n\n').join(' | ').replaceAll('\n', ' '));
// id: 2 data: tick 2 | id: 3 data: tick 3
server.close();
```

Lưu ý:

- `EventSource` không đặt được header `Authorization`: dùng cookie, hoặc đọc stream bằng `fetch` (khi đó tự viết reconnect).
- Trên HTTP/1.1, browser giới hạn khoảng 6 kết nối mỗi origin. HTTP/2 giải quyết được.
- Proxy hay buffer response: tắt buffering (Nginx `proxy_buffering off` hoặc header `X-Accel-Buffering: no`), gửi heartbeat để không bị cắt vì idle.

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

- WebSocket cũng chạy được trên HTTP/2 (RFC 8441) và HTTP/3 (RFC 9220) bằng Extended CONNECT, tuỳ hạ tầng hỗ trợ.
- `wss://` là WebSocket trên TLS.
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

**Bảo mật**: WebSocket **không bị CORS chặn**. Server phải kiểm tra header `Origin` (chống Cross-Site WebSocket Hijacking), xác thực lúc handshake, validate từng message, giới hạn kích thước và tần suất.

## 4. NestJS

Phiên bản áp dụng: NestJS 12, `socket.io` 4.8.

```ts
// SSE
import { Controller, Sse, type MessageEvent } from '@nestjs/common';
import { filter, map, type Observable, Subject } from 'rxjs';

@Controller('orders')
export class OrderEventsController {
  private readonly events = new Subject<{ userId: string; orderId: string }>();

  @Sse('events')
  stream(@CurrentUser() user: User): Observable<MessageEvent> {
    return this.events.pipe(
      filter((e) => e.userId === user.id),
      map((e) => ({ type: 'order-paid', data: { orderId: e.orderId } })),
    );
  }
}
```

`CurrentUser` là decorator tự viết, lấy user do guard xác thực gắn vào request.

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

Muốn WebSocket thuần thì dùng `WsAdapter` (`@nestjs/platform-ws`). Gateway phải khai trong `providers`. Nest **không chờ** `handleConnection` async xong mới nhận message: chặn kết nối bằng middleware `server.use()` của socket.io.

## 5. Scale và vận hành

```mermaid
flowchart LR
    C1["Client A"] --> I1["Instance 1"]
    C2["Client B"] --> I2["Instance 2"]
    I1 <--> P["Redis pub/sub hoặc broker"]
    I2 <--> P
```

- Kết nối gắn với một instance. Đẩy message phải qua pub/sub (Socket.IO có Redis adapter).
- Socket.IO bật fallback HTTP long-polling thì load balancer cần **sticky session**.
- Deploy làm rớt hàng loạt kết nối: client reconnect có jitter để tránh dồn cục.
- Pub/sub không lưu lịch sử: cần phát bù thì lưu message có số thứ tự ở database hoặc stream.
- **Backpressure**: client chậm làm buffer phình. Theo dõi `bufferedAmount`, bỏ hoặc gộp message.

## 6. Giao thức message: ack và phát bù

WebSocket chỉ cho ống truyền. Ứng dụng phải tự định nghĩa envelope:

```json
{ "type": "message.new", "seq": 41, "id": "m_9", "data": { "text": "hi" } }
```

Client nhớ `seq` cuối đã xử lý, khi nối lại gửi lên để server phát phần thiếu.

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

Xác thực lúc handshake: browser không đặt được header cho `new WebSocket()`, nên dùng cookie (kèm kiểm tra `Origin`) hoặc ticket ngắn hạn dùng một lần. Tránh đặt token dài hạn lên query string vì nó vào log.

## 7. Lỗi thường gặp

❌ Lưu danh sách kết nối trong `Map` rồi scale 3 instance: hai phần ba message không tới. ✅ Pub/sub.

❌ Không heartbeat: kết nối chết nửa vời tồn tại mãi. ✅ Ping/pong, đóng khi quá hạn.

❌ Không gỡ listener khi client ngắt: memory leak.

❌ Chỉ xác thực lúc connect rồi giữ mãi. ✅ Đóng kết nối khi token hết hạn hoặc bị thu hồi.

## 8. Câu hỏi phỏng vấn

> [!question]- SSE hay WebSocket cho thông báo
> SSE: chỉ cần server đẩy, chạy trên HTTP thường, có reconnect và `Last-Event-ID`. WebSocket khi client cũng gửi liên tục, cần binary hoặc độ trễ thấp hai chiều.

> [!question]- Làm sao gửi cho user đang nối ở server khác
> Mỗi instance subscribe kênh theo user/room trên pub/sub, publisher gửi vào kênh, instance giữ kết nối đẩy xuống. Message quan trọng lưu lại để client lấy bù.

> [!question]- WebSocket có đảm bảo giao hàng không
> TCP đảm bảo thứ tự trong một kết nối, không đảm bảo ứng dụng đã xử lý, và mất kết nối thì message đang bay có thể mất. Cần ack, ID và phát lại.

## Tham khảo

- [HTML Standard: Server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html)
- [RFC 6455: WebSocket](https://www.rfc-editor.org/rfc/rfc6455)
- [NestJS SSE](https://docs.nestjs.com/techniques/server-sent-events), [Gateways](https://docs.nestjs.com/websockets/gateways)
- [MDN: WebTransport](https://developer.mozilla.org/docs/Web/API/WebTransport_API)

---

Bài trước: [gRPC](./10-grpc.md) · Bài sau: [Webhook](./12-webhooks.md)
