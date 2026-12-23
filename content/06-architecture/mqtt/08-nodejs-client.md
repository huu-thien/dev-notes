---
title: "MQTT với Node.js, TypeScript và NestJS"
status: done
---

# MQTT với Node.js, TypeScript và NestJS

> [!summary] Tóm tắt 30 giây
> - Thư viện phổ biến: **MQTT.js** (package `mqtt`, dòng 5.x, có sẵn type TypeScript).
> - Mặc định cần nhớ: `protocolVersion: 4` (3.1.1), `clean: true`, `reconnectPeriod: 1000` ms.
> - Kết nối một lần, dùng chung. Xử lý lỗi, subscribe lại, will, đóng gọn khi shutdown.
> - NestJS có transporter MQTT dựng trên MQTT.js cho kiểu `@MessagePattern` / `@EventPattern`.

> [!note]
> Code dùng thư viện `mqtt` và NestJS trong bài **chưa chạy thử** (không cài package trong lúc viết). Phần logic TypeScript thuần thì đã chạy bằng Node.

## Mục lục

- [1. Cài đặt và kết nối](#1-cài-đặt-và-kết-nối)
- [2. Publish và subscribe](#2-publish-và-subscribe)
- [3. Reconnect](#3-reconnect)
- [4. Router theo topic](#4-router-theo-topic)
- [5. Xử lý chậm và ACK](#5-xử-lý-chậm-và-ack)
- [6. NestJS](#6-nestjs)
- [7. Test](#7-test)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Cài đặt và kết nối

```bash
npm install mqtt
```

```ts
import mqtt from 'mqtt';

const deviceId = 'd9';
const statusTopic = `v1/acme/hn01/${deviceId}/status`;

const client = await mqtt.connectAsync('mqtt://localhost:1883', {
  protocolVersion: 5,
  clientId: `gateway-${deviceId}`,
  clean: false,                                  // MQTT 5: Clean Start = 0
  properties: { sessionExpiryInterval: 3600, receiveMaximum: 20 },
  keepalive: 60,
  username: process.env.MQTT_USERNAME,
  password: process.env.MQTT_PASSWORD,
  will: {
    topic: statusTopic,
    payload: Buffer.from('offline'),
    qos: 1,
    retain: true,
    properties: { willDelayInterval: 10 },
  },
});
```

TLS: dùng URL `mqtts://...` và truyền `ca`, `cert`, `key` (mTLS). Browser dùng `ws://` hoặc `wss://`. Giữ nguyên `rejectUnauthorized` mặc định.

## 2. Publish và subscribe

```ts
await client.subscribeAsync(`v1/acme/hn01/${deviceId}/cmd/#`, { qos: 1 });
await client.publishAsync(statusTopic, 'online', { qos: 1, retain: true });

client.on('message', (topic, payload, packet) => {
  // payload là Buffer, luôn coi là dữ liệu không tin cậy
  let command: unknown;
  try {
    command = JSON.parse(payload.toString('utf8'));
  } catch {
    return console.warn('payload không phải JSON', topic);
  }
  console.log(topic, command, packet.properties?.userProperties);
});

await client.publishAsync(
  `v1/acme/hn01/${deviceId}/telemetry/temp`,
  JSON.stringify({ v: 26.7, ts: new Date().toISOString() }),
  { qos: 1, properties: { messageExpiryInterval: 60, contentType: 'application/json' } },
);
```

Tắt ứng dụng:

```ts
async function shutdown() {
  await client.publishAsync(statusTopic, 'offline', { qos: 1, retain: true });
  await client.endAsync();          // gửi DISCONNECT, will bị huỷ
}
process.once('SIGTERM', () => void shutdown());
```

## 3. Reconnect

MQTT.js tự nối lại sau `reconnectPeriod` (mặc định 1000 ms, `0` là tắt).

```mermaid
stateDiagram-v2
    [*] --> Connecting
    Connecting --> Connected: connect
    Connected --> Offline: close hoặc offline
    Offline --> Connecting: reconnect sau reconnectPeriod
    Connected --> Ended: end()
    Ended --> [*]
```

```ts
client.on('connect', (connack) => {
  // Chạy cả ở mọi lần nối lại
  if (!connack.sessionPresent) client.subscribe(`v1/acme/hn01/${deviceId}/cmd/#`, { qos: 1 });
  client.publish(statusTopic, 'online', { qos: 1, retain: true });
});
client.on('error', (err) => console.error('mqtt error', err.message));
client.on('offline', () => console.warn('mqtt offline'));
```

Lưu ý:

- `connectAsync` chỉ resolve sau CONNACK đầu tiên, nên listener `connect` đăng ký sau đó chỉ thấy các lần **nối lại**. Vì vậy ví dụ mục 2 vẫn subscribe tường minh cho lần đầu.
- Khi offline, message publish được xếp hàng trong bộ nhớ: mất khi process chết, và phình nếu offline lâu. Kiểm tra `client.connected` hoặc giới hạn ở tầng ứng dụng.
- `reconnectPeriod` cố định. Hàng nghìn client nên có backoff + jitter, ví dụ đổi `client.options.reconnectPeriod` trong sự kiện `reconnect`.

```ts
export function backoffMs(attempt: number, random = Math.random, base = 1000, max = 60_000) {
  return Math.floor(random() * Math.min(max, base * 2 ** attempt)); // full jitter
}
console.log([0, 3, 10].map((a) => backoffMs(a, () => 0.5))); // [ 500, 4000, 30000 ]
```

## 4. Router theo topic

Một sự kiện `message` nhận mọi topic, nên cần router. Bỏ tiền tố `$share/{group}/` trước khi so khớp vì topic đến là topic thật.

```ts
type Handler = (params: string[], payload: Uint8Array) => void;

export class TopicRouter {
  private routes: { parts: string[]; handler: Handler }[] = [];

  on(filter: string, handler: Handler): void {
    this.routes.push({ parts: filter.replace(/^\$share\/[^/]+\//, '').split('/'), handler });
  }

  dispatch(topic: string, payload: Uint8Array): number {
    const t = topic.split('/');
    let hits = 0;
    for (const { parts, handler } of this.routes) {
      const params: string[] = [];
      const ok = parts.every((p, i) => {
        if (p === '#') { params.push(t.slice(i).join('/')); return true; }
        if (p === '+' && i < t.length) { params.push(t[i]); return true; }
        return p === t[i];
      });
      if (ok && (parts.at(-1) === '#' || parts.length === t.length)) {
        handler(params, payload);
        hits++;
      }
    }
    return hits;
  }
}

const router = new TopicRouter();
router.on('$share/ingest/v1/+/telemetry/#', ([device, metric]) => console.log(device, metric));
console.log(router.dispatch('v1/d9/telemetry/temp', new Uint8Array())); // d9 temp  rồi 1
console.log(router.dispatch('v1/d9/status', new Uint8Array()));         // 0
```

## 5. Xử lý chậm và ACK

Sự kiện `message` không chờ Promise của bạn: thư viện ACK mà không biết bạn xử lý xong chưa. Muốn chỉ ACK sau khi lưu thành công, ghi đè `handleMessage`:

```ts
client.handleMessage = (packet, done) => {
  saveToDb(packet.topic, packet.payload as Buffer)
    .then(() => done())                 // gửi PUBACK
    .catch((err: Error) => done(err));  // xem tài liệu: hành vi khi lỗi
};
declare function saveToDb(topic: string, payload: Buffer): Promise<void>;
```

`handleMessage` xử lý **tuần tự**: nó chặn luồng gói tin đến cho tới khi gọi `done`. Thông lượng cao thì đẩy vào queue có giới hạn, hoặc tăng số consumer bằng shared subscription. Luôn viết handler [idempotent](./03-qos.md#7-chống-trùng-ở-consumer).

## 6. NestJS

```bash
npm install @nestjs/microservices mqtt
```

```ts
// main.ts
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';

const app = await NestFactory.create(AppModule);
app.connectMicroservice<MicroserviceOptions>({
  transport: Transport.MQTT,
  options: { url: 'mqtt://localhost:1883', subscribeOptions: { qos: 1 } },
});
await app.startAllMicroservices();
await app.listen(3000);
```

```ts
// telemetry.controller.ts
import { Controller } from '@nestjs/common';
import { Ctx, EventPattern, MqttContext, Payload } from '@nestjs/microservices';

@Controller()
export class TelemetryController {
  @EventPattern('v1/+/telemetry/+')
  handle(@Payload() data: { v: number; ts: string }, @Ctx() ctx: MqttContext) {
    const [, deviceId, , metric] = ctx.getTopic().split('/');
    console.log({ deviceId, metric, data });
  }
}
```

Transporter NestJS có định dạng gói tin riêng cho request/response (`@MessagePattern`, `ClientProxy.send`): thiết bị không viết bằng NestJS phải theo đúng định dạng đó, hoặc dùng serializer/deserializer tuỳ chỉnh. Với thiết bị, thường nên tự bọc MQTT.js trong một provider để kiểm soát will, property và ACK:

```ts
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import mqtt, { MqttClient } from 'mqtt';

@Injectable()
export class MqttService implements OnModuleInit, OnModuleDestroy {
  private client!: MqttClient;

  async onModuleInit() {
    this.client = await mqtt.connectAsync(process.env.MQTT_URL!, { protocolVersion: 5 });
  }

  publish(topic: string, body: unknown) {
    return this.client.publishAsync(topic, JSON.stringify(body), { qos: 1 });
  }

  async onModuleDestroy() {
    await this.client.endAsync();
  }
}
```

Nhớ bật `app.enableShutdownHooks()` để `onModuleDestroy` chạy khi nhận tín hiệu tắt. Xem thêm [NestJS microservices](../../04-backend/nestjs/15-websockets-microservices-cqrs.md).

## 7. Test

- Unit test: tách logic (parse, router, dedup) khỏi client, test không cần broker.
- Integration test: chạy broker thật bằng Testcontainers (`eclipse-mosquitto`), chờ message bằng Promise có timeout, không dùng `sleep`.
- Mỗi test dùng tiền tố topic và client ID riêng, dọn retained sau test.

## 8. Lỗi thường gặp

```text
❌ Tạo kết nối mới cho mỗi lần publish
✅ Một client dùng chung

❌ Không nghe sự kiện 'error' (EventEmitter ném lỗi, process chết)
✅ Luôn client.on('error', ...)

❌ Đăng ký client.on('message') bên trong on('connect') → mỗi lần nối lại thêm một listener
✅ Đăng ký handler một lần

❌ Để mặc protocolVersion rồi dùng properties của MQTT 5
✅ protocolVersion: 5

❌ Scale 3 instance, mỗi instance subscribe thường → xử lý 3 lần
✅ Shared subscription
```

## 9. Câu hỏi phỏng vấn

> [!question]- Scale một service Node.js consumer MQTT thế nào?
> Chạy nhiều instance, client ID khác nhau, subscribe cùng `$share/group/filter`, handler idempotent, chấp nhận không có thứ tự giữa instance.

> [!question]- Đảm bảo không mất message khi lưu database lỗi?
> Chỉ ACK sau khi ghi thành công, session bền với client ID ổn định, giới hạn hàng đợi đủ lớn. Chắc hơn: ghi nhanh vào log bền (Kafka) rồi xử lý ở bước sau.

## Tham khảo

- [MQTT.js](https://github.com/mqttjs/MQTT.js)
- [NestJS: MQTT transporter](https://docs.nestjs.com/microservices/mqtt)
- [Testcontainers for Node.js](https://node.testcontainers.org/)

Bài trước: [Broker, bridge và so sánh](./07-brokers-bridge-comparison.md) · Bắt đầu lại: [Tổng quan](./01-mqtt.md)
