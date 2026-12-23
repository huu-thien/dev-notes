---
title: "NestJS: WebSocket, microservices, CQRS và GraphQL"
status: done
---

# WebSocket, microservices, CQRS và GraphQL

> [!summary] Tóm tắt 30 giây
> - **Gateway** là "controller" cho WebSocket (socket.io mặc định, hoặc `ws`).
> - **Microservices** trong Nest là lớp transport: `@MessagePattern` (request-response) và `@EventPattern` (fire-and-forget) trên TCP, Redis, NATS, MQTT, RabbitMQ, Kafka, gRPC.
> - **CQRS** tách đường ghi (command) và đường đọc (query). Chỉ dùng khi nghiệp vụ đủ phức tạp.

## Mục lục

- [1. WebSocket](#1-websocket)
- [2. Mở rộng nhiều instance](#2-mở-rộng-nhiều-instance)
- [3. Microservices](#3-microservices)
- [4. CQRS](#4-cqrs)
- [5. GraphQL](#5-graphql)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. WebSocket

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
    await client.join(room);
    return { joined: room };                  // giá trị trả về = acknowledgment
  }

  @SubscribeMessage('message')
  message(@MessageBody() dto: ChatDto, @ConnectedSocket() client: Socket) {
    client.to(dto.room).emit('message', { from: client.id, text: dto.text });
  }
}
// đăng ký: providers: [ChatGateway]
```

- Gateway dùng chung cổng HTTP nếu không chỉ định cổng.
- `@Ack()` lấy callback ack; khi đó Nest không tự gửi nữa.
- Trả `{ event, data }` (`WsResponse`) để emit event có tên.
- Lỗi: ném `WsException` (không phải `HttpException`). Guard, pipe, interceptor, filter đều dùng được trên handler.
- `handleConnection` **không phải cổng chặn**: message có thể tới trước khi nó xong. Xác thực lúc kết nối bằng `server.use()` của socket.io (hoặc `verifyClient` của `WsAdapter`).

```ts
afterInit(server: Namespace) {
  server.use((socket, next) => {
    try {
      socket.data.user = this.jwt.verify(socket.handshake.auth.token);
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });
}
```

Muốn WebSocket thuần: `app.useWebSocketAdapter(new WsAdapter(app))` từ `@nestjs/platform-ws` (không có room, namespace kiểu socket.io).

## 2. Mở rộng nhiều instance

Client ở instance A không nhận được `emit` từ instance B nếu không có backplane:

```ts
export class RedisIoAdapter extends IoAdapter {
  private adapterConstructor!: ReturnType<typeof createAdapter>;

  async connectToRedis(url: string) {
    const pub = createClient({ url });
    const sub = pub.duplicate();
    await Promise.all([pub.connect(), sub.connect()]);
    this.adapterConstructor = createAdapter(pub, sub);
  }

  createIOServer(port: number, options?: ServerOptions) {
    const server = super.createIOServer(port, options);
    server.adapter(this.adapterConstructor);
    return server;
  }
}
```

Ngoài Redis còn phải bật **sticky session** ở load balancer, hoặc client dùng `transports: ['websocket']`.

## 3. Microservices

```ts
// service "math"
const app = await NestFactory.createMicroservice<MicroserviceOptions>(MathModule, {
  transport: Transport.TCP,
  options: { port: 4001 },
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

| | `send()` | `emit()` |
|---|---|---|
| Kiểu | Request-response | Event |
| Observable | **Cold**: không subscribe thì không gửi | **Hot**: gửi ngay |
| Handler | `@MessagePattern` | `@EventPattern` (nhiều handler chạy song song) |

Transport:

| Transport | Đặc điểm chính |
|---|---|
| TCP | Mặc định, không broker |
| Redis | Pub/sub, không lưu message |
| NATS | Nhẹ, nhanh; NestJS 12 dùng `@nats-io/transport-node` (v3) |
| MQTT | IoT, QoS |
| RabbitMQ | Queue, ack, routing |
| Kafka | Log bền, partition, consumer group; pattern nhận `RegExp` từ v12 |
| gRPC | Contract `.proto`, streaming, HTTP/2 |

**Hybrid app** (HTTP + microservice):

```ts
const app = await NestFactory.create(AppModule);
app.connectMicroservice<MicroserviceOptions>(
  { transport: Transport.RMQ, options: { urls: [url], queue: 'orders', noAck: false } },
  { inheritAppConfig: true },  // không có thì pipe/filter/guard global KHÔNG áp cho message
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

NestJS 12 thêm **pre-request hook** chạy trước handler, hợp để mở context trace:

```ts
app.registerPreRequestHook((ctx, next) => next());
```

Nhớ: network lỗi là bình thường (timeout, retry, idempotency, circuit breaker); message lỗi mãi thì đưa vào dead letter. Thiết kế microservice và broker thuộc phần kiến trúc.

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
    this.events.publish(new OrderPlacedEvent(orderId));
    return { orderId };
  }
}

export class GetOrderQuery extends Query<OrderView> {
  constructor(readonly id: string) { super(); }
}

@QueryHandler(GetOrderQuery)
export class GetOrderHandler implements IQueryHandler<GetOrderQuery> {
  execute({ id }: GetOrderQuery) { return this.views.findById(id); }
}

// controller
const { orderId } = await this.commandBus.execute(new PlaceOrderCommand(1, 100)); // kiểu suy ra từ Command<T>
```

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

- `CqrsModule.forRoot()` ở root; handler khai trong `providers`.
- `AggregateRoot`: `this.apply(event)` rồi `commit()` để phát.
- Event handler và saga chạy **trong bộ nhớ**: lỗi không trả về người gọi (nghe `UnhandledExceptionBus`), restart là mất. Quy trình phải sống qua restart thì cần queue, outbox hoặc workflow bền.
- CQRS **không** bắt buộc event sourcing hay hai database.

✅ Dùng khi: nghiệp vụ nhiều bước, mô hình đọc khác xa mô hình ghi. ❌ CRUD đơn giản.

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
  @Query(() => Author, { nullable: true })
  author(@Args('id', { type: () => Int }) id: number) {
    return this.service.findById(id);
  }

  @ResolveField(() => [Book])
  books(@Parent() author: Author) {
    return this.booksLoader.load(author.id);   // DataLoader chống N+1
  }
}
```

NestJS 12: GraphiQL là IDE mặc định, `subscriptions-transport-ws` bị bỏ (dùng `graphql-ws`). Cần giới hạn độ sâu và complexity của query.

## 6. Câu hỏi phỏng vấn

> [!question]- send và emit khác nhau?
> `send` chờ phản hồi, trả cold Observable; `emit` phát event, không chờ.

> [!question]- Scale WebSocket thế nào?
> Adapter pub/sub (Redis) để các instance chuyển tiếp cho nhau, thêm sticky session.

> [!question]- Nest hỗ trợ transport nào?
> TCP, Redis, NATS, MQTT, RabbitMQ, Kafka, gRPC và custom transporter; handler gần như không đổi khi thay transport, nhưng đảm bảo giao hàng thì khác hẳn.

> [!question]- CQRS là gì, khi nào dùng?
> Tách command (ghi) và query (đọc) thành handler riêng. Dùng cho domain phức tạp; CRUD thì thừa.

## Tham khảo

- [WebSockets](https://docs.nestjs.com/websockets/gateways) · [Microservices](https://docs.nestjs.com/microservices/basics)
- [CQRS](https://docs.nestjs.com/recipes/cqrs) · [GraphQL](https://docs.nestjs.com/graphql/quick-start)

---

Bài trước: [Auth và security](./14-auth-and-security.md) · Bài tiếp: [OpenAPI](./16-openapi.md)
