---
title: "MQTT 5: property, reason code, shared subscription, request/response"
status: done
---

# MQTT 5: property, reason code, shared subscription, request/response

> [!summary] Tóm tắt 30 giây
> - MQTT 5 thêm **property** vào hầu hết gói tin và **reason code** vào mọi ACK.
> - **Shared subscription** `$share/{group}/{filter}` chia message cho các consumer trong nhóm, tương tự competing consumers.
> - **Request/response** chuẩn hoá bằng `Response Topic` và `Correlation Data`.
> - **Receive Maximum**, **Maximum Packet Size**, **Topic Alias** giúp bảo vệ thiết bị yếu và tiết kiệm băng thông.

## Mục lục

- [1. Property](#1-property)
- [2. Reason code](#2-reason-code)
- [3. Shared subscription](#3-shared-subscription)
- [4. Request/response](#4-requestresponse)
- [5. Topic alias và flow control](#5-topic-alias-và-flow-control)
- [6. Tuỳ chọn subscription](#6-tuỳ-chọn-subscription)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Property

| Property | Gói | Dùng để |
|---|---|---|
| `User Property` (cặp key/value, lặp được) | Hầu hết | Metadata tuỳ ý: tenant, trace context, phiên bản schema |
| `Content Type`, `Payload Format Indicator` | PUBLISH, will | Cho consumer biết cách giải mã |
| `Message Expiry Interval` | PUBLISH, will | Hết hạn message |
| `Response Topic`, `Correlation Data` | PUBLISH, will | Request/response |
| `Subscription Identifier` | SUBSCRIBE, PUBLISH | Biết message đến từ subscription nào |
| `Session Expiry Interval` | CONNECT, CONNACK, DISCONNECT | Tuổi thọ session |
| `Receive Maximum`, `Maximum Packet Size`, `Topic Alias Maximum` | CONNECT, CONNACK | Giới hạn của mỗi bên |
| `Server Keep Alive`, `Assigned Client Identifier`, `Server Reference` | CONNACK, DISCONNECT | Broker điều chỉnh hoặc chuyển hướng client |

```bash
mosquitto_sub -V 5 -t arch/up -F '%p props=%P ct=%C' -C 1 &
sleep 1
mosquitto_pub -V 5 -t arch/up -m hi \
  -D publish user-property traceparent 00-abc \
  -D publish content-type application/json
# hi props=traceparent:00-abc ct=application/json
```

User property là chỗ tự nhiên để truyền [trace context](../microservices/12-observability.md) qua MQTT.

## 2. Reason code

Mã nhỏ hơn `0x80` là thành công, từ `0x80` trở lên là lỗi.

| Mã | Tên | Gặp ở |
|---|---|---|
| `0x00` | Success / Normal disconnection / Granted QoS 0 | mọi ACK |
| `0x04` | Disconnect with Will Message | DISCONNECT |
| `0x10` (16) | No matching subscribers | PUBACK, PUBREC |
| `0x86` (134) | Bad User Name or Password | CONNACK |
| `0x87` (135) | Not authorized | CONNACK, PUBACK, SUBACK |
| `0x8E` (142) | Session taken over | DISCONNECT |
| `0x93` (147) | Receive Maximum exceeded | DISCONNECT |
| `0x95` (149) | Packet too large | DISCONNECT |
| `0x97` (151) | Quota exceeded | nhiều ACK |
| `0x9C` / `0x9D` | Use another server / Server moved | CONNACK, DISCONNECT |

> [!warning]
> `PUBACK` không có nghĩa là thành công. Publish vào topic bị ACL cấm, Mosquitto trả `PUBACK RC:135`; `mosquitto_pub` chỉ in cảnh báo và **thoát mã 0**. Code phải đọc reason code. Với 3.1.1 thì không có mã nào để đọc: message bị bỏ im lặng.

## 3. Shared subscription

Cú pháp filter: `$share/{ShareName}/{TopicFilter}`. Mỗi message khớp được giao cho **một** client trong nhóm. Nhóm khác và subscription thường vẫn nhận bản riêng.

```mermaid
flowchart LR
    P["Publisher"] --> B(("Broker"))
    B -- "1, 3, 5" --> W1["ingest-1"]
    B -- "2, 4, 6" --> W2["ingest-2"]
    B -- "1..6" --> A["audit (subscription thường)"]
    subgraph G["share group: workers"]
        W1
        W2
    end
```

```bash
mosquitto_sub -V 5 -i g1 -t '$share/workers/arch/jobs' -q 1 -F 'w1 %p' -W 3 &
mosquitto_sub -V 5 -i g2 -t '$share/workers/arch/jobs' -q 1 -F 'w2 %p' -W 3 &
mosquitto_sub -V 5 -i n1 -t 'arch/jobs'               -q 1 -F 'audit %p' -W 3 &
sleep 1; for i in 1 2 3 4 5 6; do mosquitto_pub -V 5 -t arch/jobs -q 1 -m $i; done
# w1: 2 4 6 | w2: 1 3 5 | audit: đủ 6 message
```

Lưu ý:

- Cách chia **không được chuẩn quy định**: round-robin, ngẫu nhiên, sticky hay theo hash tuỳ broker. Đừng phụ thuộc vào nó.
- Không đảm bảo thứ tự xử lý giữa các consumer. Cần thứ tự theo thiết bị thì chia nhóm theo nhánh topic, hoặc dùng broker có chiến lược hash.
- Không nhận retained lúc subscribe (đã thử).
- Thành viên offline nhưng còn session: hành vi tuỳ broker. Với Mosquitto, khi **cả nhóm** offline, message QoS 1 được giữ lại cho thành viên có session và giao khi nó quay lại (đã thử).
- Đặt session expiry ngắn cho worker, nếu không một worker đã chết có thể giữ message không ai xử lý.

## 4. Request/response

```mermaid
sequenceDiagram
    participant A as Service
    participant B as Broker
    participant D as Thiết bị
    A->>B: SUBSCRIBE rpc/res/svc1
    D->>B: SUBSCRIBE rpc/req
    A->>B: PUBLISH rpc/req (responseTopic=rpc/res/svc1, correlationData=abc)
    B->>D: chuyển request
    D->>B: PUBLISH rpc/res/svc1 (correlationData=abc)
    B->>A: chuyển response
```

`mosquitto_rr` làm sẵn vai người gọi:

```bash
# Bên trả lời: xem response topic (%R) và correlation data (%D)
mosquitto_sub -V 5 -t arch/rpc/req -F '%R %D %p' -C 1 &
# arch/rpc/res/c1 abc ping

mosquitto_rr -V 5 -t arch/rpc/req -e arch/rpc/res/c1 -m ping \
  -D publish correlation-data abc -W 5 -F 'resp %p cd=%D' &

mosquitto_pub -V 5 -t arch/rpc/res/c1 -m pong -D publish correlation-data abc
# resp pong cd=abc
```

Phía gọi cần thêm những thứ giao thức không cho sẵn: **timeout**, map `correlationData → promise`, bỏ response đến muộn, và ACL để thiết bị chỉ publish được vào response topic hợp lệ.

```ts
import { randomUUID } from 'node:crypto';

export class PendingRequests {
  private map = new Map<string, (value: string) => void>();

  create(timeoutMs: number): { id: string; result: Promise<string> } {
    const id = randomUUID();
    const result = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.map.delete(id);
        reject(new Error('timeout'));
      }, timeoutMs);
      this.map.set(id, (v) => { clearTimeout(timer); this.map.delete(id); resolve(v); });
    });
    return { id, result };
  }

  /** false nếu không còn ai chờ (response muộn hoặc lạ) */
  settle(id: string, value: string): boolean {
    const resolve = this.map.get(id);
    resolve?.(value);
    return resolve !== undefined;
  }
}

const pending = new PendingRequests();
const a = pending.create(100);
console.log(pending.settle(a.id, 'pong'));  // true
console.log(await a.result);                // pong
console.log(pending.settle(a.id, 'pong'));  // false
const b = pending.create(10);
console.log(await b.result.catch((e: Error) => e.message)); // timeout
```

## 5. Topic alias và flow control

**Topic alias**: gửi topic dài một lần kèm số alias, các lần sau gửi topic rỗng + alias. Alias chỉ có giá trị trong **một kết nối** và một chiều. Bên nhận công bố `Topic Alias Maximum`, mặc định 0 (không dùng).

```text
PUBLISH topic="v1/acme/hn01/d9/telemetry/temperature" alias=1
PUBLISH topic=""                                      alias=1
```

**Receive Maximum**: số PUBLISH QoS 1/2 tối đa chưa hoàn tất mà một bên chịu nhận. Thiết bị ít RAM khai `10` để broker không dội.

**Maximum Packet Size**: bên nhận khai giới hạn, broker không gửi gói lớn hơn cho client đó (message bị bỏ với client đó).

## 6. Tuỳ chọn subscription

| Tuỳ chọn | Ý nghĩa |
|---|---|
| `QoS` | Mức tối đa muốn nhận |
| `No Local` | Không nhận lại message do chính mình publish (cần cho bridge hai chiều) |
| `Retain As Published` | Giữ nguyên cờ retain khi chuyển tiếp |
| `Retain Handling` | 0, 1, 2: xem [retained](./04-session-retained-will.md#3-retained-message) |

## 7. Lỗi thường gặp

```text
❌ Quên nháy đơn: -t $share/g/a  (shell thay $share bằng rỗng)
✅ -t '$share/g/a'

❌ Publish vào "$share/g/a"
✅ Publish vào "a", "$share" chỉ dùng khi subscribe

❌ Request/response không timeout
✅ Timeout + dọn map, coi như không biết kết quả (lệnh vẫn có thể đã chạy)

❌ Cho rằng client nào cũng hỗ trợ MQTT 5
✅ Kiểm tra protocolVersion của client và khả năng của broker (CONNACK property)
```

## 8. Câu hỏi phỏng vấn

> [!question]- Shared subscription khác consumer group của Kafka thế nào?
> Kafka gán **partition** cho consumer, giữ thứ tự trong partition, message lưu lại và có offset để đọc lại. MQTT chia **từng message** tại broker, không giữ lịch sử, thuật toán chia tuỳ broker, không có thứ tự giữa các consumer.

> [!question]- Reason code `No matching subscribers` có phải lỗi không?
> Không (nhỏ hơn 0x80). Broker đã nhận nhưng hiện không có subscription khớp. Hữu ích để phát hiện gõ sai topic, nhưng broker không bắt buộc phải gửi.

> [!question]- Khi nào cần Correlation Data nếu mỗi request đã có response topic riêng?
> Response topic riêng theo từng request tốn subscribe liên tục. Thường dùng một response topic cho mỗi client và phân biệt request bằng Correlation Data.

## Tham khảo

- [MQTT 5.0: Appendix C, tóm tắt tính năng mới](https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html#_Toc3901293)
- [MQTT 5.0, mục 4.8 Shared Subscriptions](https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html#_Toc3901250)
- [mosquitto_rr(1)](https://mosquitto.org/man/mosquitto_rr-1.html)

Bài trước: [Session, retained, will](./04-session-retained-will.md) · Bài sau: [Bảo mật](./06-security.md)
