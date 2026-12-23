---
title: "MQTT QoS 0, 1, 2 và thứ tự message"
status: done
---

# MQTT QoS 0, 1, 2 và thứ tự message

> [!summary] Tóm tắt 30 giây
> - QoS 0: gửi một lần, không ACK. QoS 1: ít nhất một lần (có thể trùng). QoS 2: đúng một lần **trên một chặng** giữa hai bên của giao thức.
> - QoS áp **riêng từng chặng**: publisher→broker và broker→subscriber. QoS giao tới subscriber là `min(QoS publish, QoS được cấp cho subscription)`.
> - QoS không bảo đảm subscriber đã **xử lý** xong. Nghiệp vụ vẫn cần idempotency.

## Mục lục

- [1. Ba mức QoS](#1-ba-mức-qos)
- [2. Hai chặng độc lập](#2-hai-chặng-độc-lập)
- [3. Gửi lại khi nào](#3-gửi-lại-khi-nào)
- [4. Thứ tự message](#4-thứ-tự-message)
- [5. Flow control và hàng đợi](#5-flow-control-và-hàng-đợi)
- [6. Chọn QoS](#6-chọn-qos)
- [7. Chống trùng ở consumer](#7-chống-trùng-ở-consumer)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Ba mức QoS

```mermaid
sequenceDiagram
    participant S as Bên gửi
    participant R as Bên nhận
    Note over S,R: QoS 0 - at most once
    S->>R: PUBLISH
    Note over S,R: QoS 1 - at least once
    S->>R: PUBLISH id=1
    R-->>S: PUBACK id=1
    Note over S,R: QoS 2 - exactly once
    S->>R: PUBLISH id=2
    R-->>S: PUBREC id=2
    S->>R: PUBREL id=2
    R-->>S: PUBCOMP id=2
```

| QoS | Số gói | Bên gửi phải giữ gì | Rủi ro |
|---|---|---|---|
| 0 | 1 | Không | Mất message |
| 1 | 2 | Message tới khi có PUBACK | Trùng |
| 2 | 4 | Message tới PUBREC, rồi packet ID tới PUBCOMP | Chậm hơn, tốn trạng thái |

Vì sao QoS 2 không trùng: bên nhận nhớ packet ID từ lúc nhận PUBLISH đến lúc nhận PUBREL. PUBLISH lặp lại trong khoảng đó bị nhận ra. Sau PUBREL, bên gửi cam kết không gửi lại PUBLISH đó nữa nên ID được giải phóng.

Xem tận mắt bằng `-d`:

```text
mosquitto_pub -V 5 -t arch/q2 -q 2 -m x -d
  sending PUBLISH (d0, q2, r0, m1, 'arch/q2', ... (1 bytes))
  received PUBREC (Mid: 1)
  sending PUBREL (m1)
  received PUBCOMP (Mid: 1, RC:0)
```

## 2. Hai chặng độc lập

```mermaid
flowchart LR
    P["Publisher"] -- "QoS publish = 2" --> B(("Broker"))
    B -- "giao QoS 1 = min(2, 1)" --> S1["Sub xin QoS 1"]
    B -- "giao QoS 0 = min(2, 0)" --> S2["Sub xin QoS 0"]
```

```bash
mosquitto_sub -V 5 -t arch/q -q 1 -F 'recv qos=%q %p' -C 2 &
sleep 1
mosquitto_pub -V 5 -t arch/q -q 2 -m from2     # recv qos=1 from2
mosquitto_pub -V 5 -t arch/q -q 0 -m from0     # recv qos=0 from0
```

Subscribe QoS 2 cũng không "nâng" được message QoS 0 lên. Broker cũng có thể cấp QoS thấp hơn yêu cầu trong SUBACK.

## 3. Gửi lại khi nào

Trong một kết nối TCP đang sống, TCP đã lo truyền lại. Chuẩn MQTT 5 quy định PUBLISH chưa được ACK **chỉ gửi lại khi kết nối lại** với session còn giữ (`Clean Start = 0`), đặt cờ `DUP=1` và giữ nguyên packet ID. Không có "gửi lại sau N giây" trên kết nối đang mở.

Hệ quả:

- Kết nối mới với `Clean Start = 1` thì message đang bay bị bỏ ở phía session cũ.
- Thư viện client giữ message chưa ACK trong bộ nhớ. Process chết thì mất, trừ khi có store ghi đĩa.
- `DUP=0` không có nghĩa là "chắc chắn chưa từng nhận": broker không chuyển cờ DUP của chặng vào sang chặng ra.

## 4. Thứ tự message

Chuẩn đảm bảo thứ tự theo **từng topic, từng publisher, từng QoS**, với điều kiện không gửi nhiều message song song trong lúc có gửi lại. Cụ thể:

- Không đảm bảo thứ tự giữa hai topic khác nhau, hai publisher khác nhau, hay hai QoS khác nhau.
- Muốn thứ tự chặt kể cả khi gửi lại: chỉ cho 1 message đang bay (`max_inflight_messages 1` phía broker, `Receive Maximum = 1` phía client), đổi lại thông lượng giảm mạnh.
- [Shared subscription](./05-mqtt5-features.md#3-shared-subscription) chia message cho nhiều consumer nên **mất thứ tự xử lý** giữa các consumer.

Cách bền vững: payload mang `seq` hoặc timestamp của thiết bị, consumer bỏ bản cũ hơn.

## 5. Flow control và hàng đợi

| Cơ chế | Ai đặt | Ý nghĩa |
|---|---|---|
| `Receive Maximum` (MQTT 5) | Mỗi bên khai cho bên kia | Số PUBLISH QoS > 0 tối đa chưa hoàn tất. Mặc định 65.535 |
| `max_inflight_messages` (Mosquitto) | Broker | Mặc định 20 cho mỗi client |
| `max_queued_messages` (Mosquitto) | Broker | Mặc định 1000 message xếp hàng mỗi client, vượt thì **bị bỏ** |

> [!warning]
> Consumer chậm hoặc offline lâu: hàng đợi đầy và message mới mất **dù đã dùng QoS 1**. QoS không phải lời hứa lưu trữ vô hạn. Theo dõi `$SYS/broker/publish/messages/dropped`.

## 6. Chọn QoS

| Dữ liệu | QoS | Lý do |
|---|---|---|
| Đo đạc tần suất cao | 0 | Mẫu sau thay mẫu trước |
| Trạng thái, cảnh báo, lệnh | 1 + idempotent | Mức thực dụng nhất |
| Không được trùng và consumer không thể idempotent | 2 | Hiếm, kiểm tra broker/cloud có hỗ trợ không |

AWS IoT Core không hỗ trợ QoS 2. Khi dùng dịch vụ quản lý, đọc giới hạn của nó trước khi thiết kế.

## 7. Chống trùng ở consumer

```ts
type Command = { id: string; action: string };

export class Deduper {
  private seen = new Map<string, number>(); // id -> hết hạn lúc nào
  private ttlMs: number;
  constructor(ttlMs: number) { this.ttlMs = ttlMs; }

  /** true nếu là lần đầu thấy id này */
  firstTime(id: string, now = Date.now()): boolean {
    for (const [k, exp] of this.seen) {
      if (exp > now) break;              // Map giữ thứ tự chèn, TTL cố định
      this.seen.delete(k);
    }
    if (this.seen.has(id)) return false;
    this.seen.set(id, now + this.ttlMs);
    return true;
  }
}

const d = new Deduper(1000);
const handle = (c: Command, now: number) =>
  console.log(d.firstTime(c.id, now) ? `chạy ${c.action}` : `bỏ bản trùng ${c.id}`);

handle({ id: 'c-1', action: 'fan_on' }, 0);    // chạy fan_on
handle({ id: 'c-1', action: 'fan_on' }, 10);   // bỏ bản trùng c-1
handle({ id: 'c-1', action: 'fan_on' }, 5000); // chạy fan_on (đã quá TTL)
```

Bộ nhớ process mất khi restart và không chia sẻ giữa instance. Production dùng Redis `SET key NX EX` hoặc bảng có unique constraint, xem [Outbox, Inbox và idempotency](../microservices/08-outbox-inbox-idempotency.md).

## 8. Lỗi thường gặp

```text
❌ Publish QoS 1, subscribe QoS mặc định 0 rồi thắc mắc vì sao vẫn mất
✅ Đặt QoS ở cả hai chặng

❌ Dùng QoS 2 cho mọi thứ "cho an toàn"
✅ QoS 1 + idempotency rẻ hơn và bảo vệ được cả lỗi ngoài MQTT

❌ Tin PUBACK là thiết bị đã thực thi lệnh
✅ Thiết bị publish ack nghiệp vụ, có correlation id
```

## 9. Câu hỏi phỏng vấn

> [!question]- QoS 2 có phải exactly-once từ đầu đến cuối không?
> Không. Nó đúng một lần cho một chặng ở tầng giao thức. Publisher có thể publish lại do bug hay restart, consumer có thể xử lý xong rồi chết trước khi lưu trạng thái, broker cluster hoặc bridge có thể thêm đường trùng. Exactly-once nghiệp vụ cần idempotency.

> [!question]- Publish QoS 2, subscribe QoS 1 thì sao?
> Chặng vào dùng bắt tay QoS 2, chặng ra dùng QoS 1, nên subscriber có thể nhận trùng.

> [!question]- Khi nào message QoS 1 vẫn mất?
> Hàng đợi broker đầy, message hoặc session hết hạn, `Clean Start = 1` khi kết nối lại, broker chết mà chưa ghi persistence, client chết khi message còn trong bộ nhớ, hoặc ACL từ chối (MQTT 3.1.1 không báo lỗi).

> [!question]- Muốn giữ thứ tự tuyệt đối cho lệnh của một thiết bị?
> Một publisher, một topic, một QoS, một message in-flight, một consumer. Hoặc đánh `seq` và để thiết bị bỏ lệnh cũ, cách này không hy sinh thông lượng.

## Tham khảo

- [MQTT 5.0, mục 4.3 Quality of Service](https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html#_Toc3901234)
- [MQTT 5.0, mục 4.6 Message ordering](https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html#_Toc3901240)
- [AWS IoT Core: MQTT](https://docs.aws.amazon.com/iot/latest/developerguide/mqtt.html)

Bài trước: [Topic](./02-topics.md) · Bài sau: [Session, retained, will](./04-session-retained-will.md)
