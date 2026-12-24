---
title: "NestJS: WebSocket, microservices, CQRS và GraphQL"
status: done
---

# WebSocket, microservices, CQRS và GraphQL

> [!summary] Tóm tắt
> - **Gateway** là "controller" cho WebSocket (socket.io mặc định, hoặc `ws`).
> - **Microservices** trong Nest là lớp transport: `@MessagePattern` (request-response) và `@EventPattern` (fire-and-forget) trên TCP, Redis, NATS, MQTT, RabbitMQ, Kafka, gRPC. Đảm bảo giao hàng do **transport** quyết định.
> - **CQRS** tách đường ghi (command) và đường đọc (query). Chỉ dùng khi nghiệp vụ đủ phức tạp.

## Mục lục

- [1. WebSocket](#1-websocket)
- [2. Mở rộng nhiều instance](#2-mở-rộng-nhiều-instance)
- [3. Microservices](#3-microservices)
- [4. CQRS](#4-cqrs)
- [5. GraphQL](#5-graphql)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. WebSocket

WebSocket bắt đầu bằng một request HTTP `Upgrade`, sau đó là một kết nối TCP sống lâu cho hai chiều. Khác HTTP, server giữ **trạng thái theo kết nối** (ai, ở room nào), và đây là nguồn của phần lớn vấn đề khi scale. socket.io là một protocol riêng trên WebSocket (có fallback HTTP long-polling, room, ack, reconnect), nên client WebSocket thuần không nói chuyện được với server socket.io.

```bash
npm i @nestjs/websockets @nestjs/platform-socket.io
```

```ts
@WebSocketGateway({ namespace: 'chat', cors: { origin: 'https://app.example.com' } })
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Namespace;     // có namespace thì được tiêm Namespace, không phải Server

  handleConnection(client: Socket) {}
  handleDisconnect(client: Socket, reason?: string) {}   // NestJS 12 truyền lý do

  @SubscribeMessage('join')
  async join(@MessageBody('room') room: string, @ConnectedSocket() client: Socket) {
    await client.join(room);                  // thực tế: kiểm tra quyền vào room trước
    return { joined: room };                  // giá trị trả về = acknowledgment
  }

  @SubscribeMessage('message')
  message(@MessageBody() dto: ChatDto, @ConnectedSocket() client: Socket) {
    client.to(dto.room).emit('message', { from: client.id, text: dto.text }); // trừ người gửi
  }
}
// đăng ký: providers: [ChatGateway]
```

- Gateway dùng chung cổng HTTP nếu không chỉ định cổng.
- `@Ack()` lấy callback ack; khi đó Nest không tự gửi nữa. Ack chỉ có khi client truyền callback.
- Trả `{ event, data }` (`WsResponse`) để emit event có tên.
- Lỗi: ném `WsException` (không phải `HttpException`). Guard, pipe, interceptor, filter đều dùng được trên handler, nhưng `ValidationPipe` mặc định ném `BadRequestException`, cần `exceptionFactory` trả `WsException`.

### Xác thực kết nối

`handleConnection` **không phải cổng chặn**: Nest không chờ hàm async này, message có thể tới trước khi nó kịp ngắt client. Chặn bằng middleware mức kết nối `server.use()` của socket.io (hoặc `verifyClient` của `WsAdapter`):

```ts
afterInit(server: Namespace) {
  server.use((socket, next) => {
    try {
      socket.data.user = this.jwt.verify(socket.handshake.auth.token, { algorithms: ['HS256'] });
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });
}
```

Token chỉ được kiểm tra **một lần lúc kết nối**. Kết nối sống nhiều giờ vẫn hoạt động sau khi token hết hạn hoặc user bị khoá; cần thì kiểm tra lại trong guard theo từng message hoặc chủ động `disconnect`.

Muốn WebSocket thuần: `app.useWebSocketAdapter(new WsAdapter(app))` từ `@nestjs/platform-ws` (không có room, không có namespace).

## 2. Mở rộng nhiều instance

Room và danh sách socket nằm trong bộ nhớ từng instance: `emit` từ instance B không tới client đang nối vào instance A. Cần **backplane**: Redis adapter publish mỗi lệnh emit qua pub/sub, mỗi instance nhận rồi gửi cho client của riêng mình.

```ts
export class RedisIoAdapter extends IoAdapter {
  private adapterConstructor!: ReturnType<typeof createAdapter>;

  async connectToRedis(url: string) {
    const pub = createClient({ url });
    const sub = pub.duplicate();               // connection subscribe không chạy lệnh khác
    await Promise.all([pub.connect(), sub.connect()]);
    this.adapterConstructor = createAdapter(pub, sub);
  }

  createIOServer(port: number, options?: ServerOptions) {
    const server = super.createIOServer(port, options);
    server.adapter(this.adapterConstructor);
    return server;
  }
}
// main.ts: await adapter.connectToRedis(url); app.useWebSocketAdapter(adapter);
```

Ngoài Redis còn phải bật **sticky session** ở load balancer, hoặc client dùng `transports: ['websocket']`: với long-polling, một phiên gồm nhiều request HTTP và tất cả phải về cùng instance.

Backplane không lưu message. Client mất mạng 10 giây sẽ không nhận được những gì gửi trong lúc đó; dữ liệu quan trọng phải lưu DB và cho client tải phần thiếu sau khi reconnect (classic Redis adapter cũng không hỗ trợ connection state recovery của socket.io). Mỗi lần deploy, mọi client trên instance cũ reconnect cùng lúc, nên backoff phải có jitter.

## 3. Microservices

```ts
// service "math"
const app = await NestFactory.createMicroservice<MicroserviceOptions>(MathModule, {
  transport: Transport.TCP,
  options: { port: 4001 },   // chạy trong container: thêm host '0.0.0.0'
});
await app.listen();

@Controller()                 // decorator pattern chỉ có tác dụng trong controller
export class MathController {
  @MessagePattern({ cmd: 'sum' })
  sum(@Payload() data: number[]) {
    return data.reduce((a, b) => a + b, 0);
  }

  @EventPattern('user_created')
  onUserCreated(@Payload() data: { id: number }) {}
}
```

```ts
// phía gọi
ClientsModule.register([{ name: 'MATH', transport: Transport.TCP, options: { port: 4001 } }]);

constructor(@Inject('MATH') private readonly client: ClientProxy) {}

sum() {
  return firstValueFrom(
    this.client.send<number>({ cmd: 'sum' }, [1, 2, 3]).pipe(timeout(3000)),
  );
}
publish() {
  this.client.emit('user_created', { id: 1 });
}
```

`send` gắn một id vào message; server trả lời kèm id đó và client khớp response với request. Pattern được serialize thành chuỗi để tìm handler.

| | `send()` | `emit()` |
|---|---|---|
| Kiểu | Request-response | Event |
| Observable | **Cold**: không subscribe thì không gửi | **Hot**: gửi ngay |
| Handler | `@MessagePattern` | `@EventPattern` (nhiều handler chạy song song) |

`timeout(3000)` chỉ làm **phía gọi** ngừng chờ. Server có thể vẫn đang xử lý và hoàn tất, nên retry một thao tác ghi phải kèm idempotency key.

Transport:

| Transport | Đặc điểm chính | Consumer chết giữa chừng |
|---|---|---|
| TCP | Mặc định, không broker | Mất |
| Redis | Pub/sub; không ai subscribe thì message biến mất | Mất |
| NATS | Nhẹ; NestJS 12 dùng `@nats-io/transport-node` (v3) | Mất (pub/sub core) |
| MQTT | IoT, QoS | Tuỳ QoS và session |
| RabbitMQ | Queue, ack, routing | Giao lại nếu `noAck: false` |
| Kafka | Log bền, partition, consumer group; pattern nhận `RegExp` từ v12 | Đọc lại từ offset đã commit |
| gRPC | Contract `.proto`, streaming, HTTP/2 | Lời gọi lỗi, client tự retry |

Đổi transport thì handler gần như giữ nguyên, nhưng **ngữ nghĩa lỗi đổi hẳn**.

**Ack với RabbitMQ.** Transporter mặc định `noAck: true`: broker coi message là xong ngay khi giao, consumer crash là mất. Đặt `noAck: false` thì handler phải tự ack sau khi làm xong:

```ts
@EventPattern('order_placed')
async onOrder(@Payload() data: OrderDto, @Ctx() ctx: RmqContext) {
  await this.orders.process(data);                  // phải idempotent: có thể được giao lại
  ctx.getChannelRef().ack(ctx.getMessage());
}
```

Handler ném lỗi thì message ở trạng thái chưa ack, chiếm một slot `prefetchCount` tới khi channel đóng rồi được giao lại. Bật `nackOnInternalError` (từ `@nestjs/microservices` 12.6.1) và khai `x-dead-letter-exchange` để message lỗi nội bộ đi vào dead letter; `RpcException` không được tính là lỗi nội bộ. Với **Kafka**, event handler ném lỗi thì message được xử lý lại và cả partition phía sau phải chờ, nên message không bao giờ xử lý được cần được chuyển đi thay vì ném mãi.

**Hybrid app** (HTTP + microservice):

```ts
const app = await NestFactory.create(AppModule);
app.connectMicroservice<MicroserviceOptions>(
  { transport: Transport.RMQ, options: { urls: [url], queue: 'orders', noAck: false } },
  { inheritAppConfig: true },  // không có thì pipe/filter/guard global đăng ký qua app.useGlobalX() KHÔNG áp cho message
);
await app.startAllMicroservices();
await app.listen(3000);
```

Lỗi dùng `RpcException`; filter RPC phải trả `Observable`:

```ts
throw new RpcException({ code: 'NOT_FOUND', message: 'Không có đơn' });

@Catch(RpcException)
export class RpcFilter implements RpcExceptionFilter<RpcException> {
  catch(e: RpcException) {
    return throwError(() => e.getError());
  }
}
```

Lỗi khác `RpcException` tới phía gọi chỉ còn "Internal server error", để không lộ chi tiết.

NestJS 12 thêm **pre-request hook** chạy trước handler, hợp để mở context trace:

```ts
app.registerPreRequestHook((ctx, next) => next());
```

Network lỗi là bình thường (timeout, retry, idempotency, circuit breaker). Khi tắt, option `gracefulShutdown` của transporter cho phép các message đang xử lý chạy xong trong `gracePeriod`. Thiết kế microservice và broker thuộc phần kiến trúc.

## 4. CQRS

```bash
npm i @nestjs/cqrs
```

```ts
export class PlaceOrderCommand extends Command<{ orderId: string }> {
  constructor(readonly userId: number, readonly total: number) { super(); }
}

@CommandHandler(PlaceOrderCommand)
export class PlaceOrderHandler implements ICommandHandler<PlaceOrderCommand> {
  constructor(private readonly repo: OrderRepository, private readonly events: EventBus) {}

  async execute({ userId, total }: PlaceOrderCommand) {
    const orderId = await this.repo.insert(userId, total);
    this.events.publish(new OrderPlacedEvent(orderId));   // sau khi ghi xong
    return { orderId };
  }
}

export class GetOrderQuery extends Query<OrderView> {
  constructor(readonly id: string) { super(); }
}

@QueryHandler(GetOrderQuery)
export class GetOrderHandler implements IQueryHandler<GetOrderQuery> {
  constructor(private readonly views: OrderViewRepository) {}
  execute({ id }: GetOrderQuery) { return this.views.findById(id); }
}

// controller
const { orderId } = await this.commandBus.execute(new PlaceOrderCommand(1, 100)); // kiểu suy ra từ Command<T>
```

`CommandBus` và `QueryBus` là bảng tra "class → đúng một handler"; `EventBus` phát cho nhiều handler. Controller chỉ biết message, không biết ai xử lý.

```ts
@EventsHandler(OrderPlacedEvent)
export class SendReceipt implements IEventHandler<OrderPlacedEvent> {
  handle(event: OrderPlacedEvent) {}
}

@Injectable()
export class OrderSagas {
  @Saga()
  placed = (events$: Observable<unknown>): Observable<ICommand> =>
    events$.pipe(ofType(OrderPlacedEvent), map((e) => new ReserveStockCommand(e.orderId)));
}
```

**Saga** ở đây là một pipeline RxJS: nghe event, sinh command tiếp theo.

- `CqrsModule.forRoot()` ở root; handler khai trong `providers`.
- `AggregateRoot`: `this.apply(event)` gom event, `commit()` mới phát.
- Event handler và saga chạy **trong bộ nhớ**: `publish` không đợi chúng, lỗi không trả về người gọi (nghe `UnhandledExceptionBus`), restart là mất. Đơn đã ghi mà process chết trước khi saga chạy thì kho không bao giờ được giữ. Quy trình phải sống qua restart cần queue, outbox hoặc workflow bền.
- CQRS **không** bắt buộc event sourcing hay hai database. Có read model riêng thì phải chấp nhận nó trễ so với bên ghi.

✅ Dùng khi: nghiệp vụ nhiều bước, mô hình đọc khác xa mô hình ghi. ❌ CRUD đơn giản: thêm ba class cho một lời gọi repository.

## 5. GraphQL

GraphQL là ngôn ngữ truy vấn: client xin đúng trường cần. `@nestjs/graphql` hỗ trợ code-first (class + decorator sinh schema) và schema-first (viết SDL), driver Apollo hoặc Mercurius.

```ts
@ObjectType()
export class Author {
  @Field(() => Int) id!: number;
  @Field() name!: string;
}

@Resolver(() => Author)
export class AuthorsResolver {
  @Query(() => [Author])
  authors() {
    return this.service.findAll();
  }

  @ResolveField(() => [Book])
  books(@Parent() author: Author) {
    return this.booksLoader.load(author.id);   // DataLoader chống N+1
  }
}
```

Server gọi resolver theo **từng field của từng object**: 50 author thì `books` chạy 50 lần. DataLoader gom các `load(id)` trong cùng một tick thành một query `WHERE author_id IN (...)`. Tạo loader **theo từng request** để cache của nó không rò sang user khác, và hàm batch phải trả kết quả đúng thứ tự id.

NestJS 12: GraphiQL là IDE mặc định, `subscriptions-transport-ws` bị bỏ (dùng `graphql-ws`). Cần giới hạn độ sâu và complexity của query, vì client tự quyết định khối lượng việc.

## 6. Câu hỏi phỏng vấn

> [!question]- send và emit khác nhau?
> `send` chờ phản hồi, trả cold Observable; `emit` phát event, không chờ.

> [!question]- Scale WebSocket thế nào?
> Adapter pub/sub (Redis) để các instance chuyển tiếp cho nhau, thêm sticky session (nếu còn long-polling), và cơ chế tải bù khi reconnect.

> [!question]- Nest hỗ trợ transport nào?
> TCP, Redis, NATS, MQTT, RabbitMQ, Kafka, gRPC và custom transporter; handler gần như không đổi khi thay transport, nhưng đảm bảo giao hàng thì khác hẳn.

> [!question]- Consumer RabbitMQ crash thì message có mất không?
> Mất nếu `noAck: true` (mặc định của Nest). `noAck: false` + ack sau khi xử lý thì broker giao lại, nên handler phải idempotent.

> [!question]- CQRS là gì, khi nào dùng?
> Tách command (ghi) và query (đọc) thành handler riêng. Dùng cho domain phức tạp; CRUD thì thừa.

## Tham khảo

- [WebSockets](https://docs.nestjs.com/websockets/gateways) · [Microservices](https://docs.nestjs.com/microservices/basics) · [RabbitMQ](https://docs.nestjs.com/microservices/rabbitmq)
- [CQRS](https://docs.nestjs.com/recipes/cqrs) · [GraphQL](https://docs.nestjs.com/graphql/quick-start)

---

Bài trước: [Auth và security](./14-auth-and-security.md) · Bài tiếp: [OpenAPI](./16-openapi.md)
