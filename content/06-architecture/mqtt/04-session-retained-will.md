---
title: "MQTT session, retained message và Last Will"
status: done
---

# MQTT session, retained message và Last Will

> [!summary] Tóm tắt 30 giây
> - **Session** là trạng thái broker giữ cho một client ID: subscription và message QoS 1/2 đang chờ.
> - MQTT 5 tách làm hai: `Clean Start` (có bỏ session cũ không) và `Session Expiry Interval` (giữ bao lâu sau khi ngắt).
> - **Retained**: broker giữ **một** message mới nhất cho mỗi topic, giao cho subscriber mới. Xoá bằng retained payload rỗng.
> - **Will**: message broker publish hộ khi client mất kết nối bất thường.

## Mục lục

- [1. Session](#1-session)
- [2. Message expiry](#2-message-expiry)
- [3. Retained message](#3-retained-message)
- [4. Last Will and Testament](#4-last-will-and-testament)
- [5. Mẫu presence: online và offline](#5-mẫu-presence-online-và-offline)
- [6. Persistence của broker](#6-persistence-của-broker)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Session

Session gồm: subscription của client, message QoS 1/2 chưa giao hoặc chưa được ACK, trạng thái QoS 2 dở dang. Retained message **không** thuộc session.

| 3.1.1 | MQTT 5 tương đương | Hành vi |
|---|---|---|
| `CleanSession=1` | `Clean Start=1`, `Session Expiry=0` | Không nhớ gì |
| `CleanSession=0` | `Clean Start=0`, `Session Expiry=0xFFFFFFFF` | Giữ mãi (tuỳ giới hạn broker) |
| Không có | `Clean Start=0`, `Session Expiry=3600` | Nối lại trong 1 giờ thì tiếp tục |

CONNACK trả `Session Present`: `1` nghĩa là broker còn session, không cần subscribe lại; `0` thì phải subscribe lại.

```mermaid
sequenceDiagram
    participant C as Thiết bị arch-s1
    participant B as Broker
    participant P as Publisher
    C->>B: CONNECT cleanStart=0, expiry=60
    C->>B: SUBSCRIBE arch/s QoS 1
    C->>B: DISCONNECT
    P->>B: PUBLISH offline-1 QoS 1
    P->>B: PUBLISH offline-qos0 QoS 0
    P->>B: PUBLISH offline-2 QoS 1
    C->>B: CONNECT cleanStart=0, expiry=60
    B-->>C: CONNACK sessionPresent=1
    B-->>C: offline-1, offline-2
```

Chạy thật (Mosquitto 2.1.2). `-c` tắt clean start, `-x` là session expiry, `-E` thoát ngay sau SUBACK:

```bash
mosquitto_sub -V 5 -i arch-s1 -c -x 60 -q 1 -t arch/s -E
mosquitto_pub -V 5 -t arch/s -q 1 -m offline-1
mosquitto_pub -V 5 -t arch/s -q 0 -m offline-qos0
mosquitto_pub -V 5 -t arch/s -q 1 -m offline-2
mosquitto_sub -V 5 -i arch-s1 -c -x 60 -q 1 -t arch/s -F 'got %p' -W 2
# got offline-1
# got offline-2       (QoS 0 không được xếp hàng)
```

Đổi `-x 2` và chờ 4 giây trước khi nối lại: không nhận được gì vì session đã hết hạn.

> [!note]
> Chuẩn cho phép broker xếp hàng cả message QoS 0, nhưng Mosquitto mặc định không (`queue_qos0_messages false`).

**Chi phí**: mỗi session bền chiếm bộ nhớ broker. Client ID ngẫu nhiên đi cùng session bền tạo ra "session mồ côi" tích luỹ. Mosquitto mặc định **không** xoá session bền quá hạn kiểu 3.1.1 (`persistent_client_expiration` không đặt).

## 2. Message expiry

MQTT 5 cho publisher đặt `Message Expiry Interval` (giây). Hết hạn mà chưa giao thì broker bỏ. Nếu giao được, broker ghi **thời gian còn lại** vào message gửi đi.

```bash
mosquitto_pub -V 5 -t arch/exp -r -q 1 -m short -D publish message-expiry-interval 2
mosquitto_sub -V 5 -t arch/exp -F 'now %p expiry=%E' -C 1 -W 1   # now short expiry=2
sleep 3
mosquitto_sub -V 5 -t arch/exp -F 'later %p' -W 1                 # không còn gì
```

Dùng cho lệnh điều khiển: "mở cửa" gửi lúc thiết bị mất mạng không nên được thực thi 3 giờ sau.

## 3. Retained message

- PUBLISH với `RETAIN=1`: broker vẫn giao cho subscriber hiện tại, đồng thời **thay** retained cũ của topic đó.
- Subscriber mới nhận ngay retained của mọi topic khớp filter, với cờ retain = 1.
- Subscriber đang nghe sẵn thì nhận message với cờ retain = 0 (trừ khi đặt `Retain As Published`).
- **Xoá**: publish payload **rỗng** với retain.

```bash
mosquitto_pub -V 5 -t arch/dev/1/status -m online -r -q 1
mosquitto_sub -V 5 -t 'arch/dev/+/status' -F 'retain=%r %t %p' -C 1
# retain=1 arch/dev/1/status online

mosquitto_sub -V 5 -t 'arch/dev/+/status' --retained-only -F '%t %p' -W 2   # chỉ xem retained
mosquitto_pub -V 5 -t arch/dev/1/status -n -r                               # xoá
```

MQTT 5 thêm tuỳ chọn **Retain Handling** khi subscribe: `0` gửi retained khi subscribe (mặc định), `1` chỉ gửi nếu subscription chưa tồn tại, `2` không gửi.

> [!warning]
> Shared subscription **không** nhận retained message lúc subscribe. Service chạy nhiều instance cần trạng thái ban đầu thì dùng subscription thường hoặc đọc từ database.

## 4. Last Will and Testament

Will được đăng ký **trong CONNECT**: topic, payload, QoS, retain, và các property.

| Tình huống | Will được gửi? |
|---|---|
| Client gửi DISCONNECT reason `0x00` | Không, will bị huỷ |
| MQTT 5: DISCONNECT reason `0x04` (Disconnect with Will Message) | Có |
| Mất mạng, process bị kill, quá 1,5 × Keep Alive | Có |
| Client khác chiếm cùng client ID | Có (kết nối cũ bị đóng), trừ khi còn will delay và session được tiếp tục |
| Broker đóng vì lỗi giao thức | Có |

```bash
mosquitto_sub -V 5 -t arch/will -F '%U will %p' -C 1 &
mosquitto_sub -V 5 -i arch-w -t x/y -k 5 \
  --will-topic arch/will --will-payload offline --will-qos 1 &
sleep 1; kill -9 $!     # giả lập thiết bị sập → nhận "will offline" ngay
```

`kill -9` làm OS đóng socket nên broker biết ngay. Rút dây mạng thì socket không đóng, broker phải chờ hết 1,5 × Keep Alive.

**Will Delay Interval** (MQTT 5): chờ thêm trước khi gửi. Client nối lại kịp thì will bị huỷ, tránh báo động giả khi mạng chớp. Will được gửi khi **delay hết hoặc session hết hạn, tuỳ cái nào đến trước**, nên delay chỉ có tác dụng khi `Session Expiry > 0`.

```bash
mosquitto_sub -V 5 -i arch-w2 -c -x 30 -t x/y \
  --will-topic arch/will2 --will-payload offline2 \
  -D will will-delay-interval 4
# kill -9 xong khoảng 4 giây sau mới thấy "offline2"
```

> [!tip]
> Khi tự thử, lưu ý `mosquitto_sub` 2.1.2 kết thúc do hết `-W` vẫn làm will được publish, còn `-E` và `mosquitto_pub` thì không (đã thử). Đừng dùng `-W` để kiểm tra "ngắt bình thường".

## 5. Mẫu presence: online và offline

```mermaid
stateDiagram-v2
    [*] --> Offline
    Offline --> Online: CONNECT rồi publish online (retained)
    Online --> Offline: mất kết nối, broker gửi will offline (retained)
    Online --> Offline: tắt chủ động, tự publish offline rồi DISCONNECT
```

Ba việc phải làm đủ:

1. Will: `status = offline`, retain, QoS 1.
2. Mỗi lần CONNACK: publish `status = online`, retain.
3. Trước khi tắt chủ động: publish `status = offline` (vì DISCONNECT bình thường huỷ will).

```ts
type Status = 'online' | 'offline';

export function presenceOptions(deviceId: string) {
  const topic = `v1/acme/hn01/${deviceId}/status`;
  const message = (payload: Status) => ({ topic, payload, qos: 1 as const, retain: true });
  return { will: message('offline'), birth: message('online') };
}

console.log(presenceOptions('d9').will);
// { topic: 'v1/acme/hn01/d9/status', payload: 'offline', qos: 1, retain: true }
```

Cách gắn vào client thật nằm ở [Node.js client](./08-nodejs-client.md).

## 6. Persistence của broker

Session, retained và hàng đợi mặc định nằm trong RAM. Muốn sống qua restart:

```conf
# mosquitto.conf, cách truyền thống: chụp định kỳ
persistence true
persistence_location /mosquitto/data/
autosave_interval 300
```

Kiểu chụp định kỳ mất phần thay đổi sau lần lưu cuối nếu broker chết đột ngột. Mosquitto 2.1 thêm plugin `mosquitto_persist_sqlite` ghi liên tục xuống SQLite (bài này chưa chạy thử plugin đó).

## 7. Lỗi thường gặp

```text
❌ clientId ngẫu nhiên + session bền → broker đầy session rác
✅ ID cố định cho session bền, còn lại dùng Session Expiry = 0

❌ Kết nối lại mà không subscribe lại, khi sessionPresent = 0
✅ Kiểm tra sessionPresent, hoặc luôn subscribe lại (subscribe là idempotent)

❌ Xoá retained bằng cách publish "null" hoặc "{}"
✅ Payload độ dài 0 với retain = true

❌ Có will "offline" nhưng không publish "online" khi nối lại
✅ Birth message mỗi lần CONNACK
```

## 8. Câu hỏi phỏng vấn

> [!question]- Phân biệt retained message và session.
> Retained gắn với **topic**, một bản mới nhất, ai subscribe cũng nhận, kể cả client mới tinh. Session gắn với **client ID**, giữ mọi message QoS 1/2 (trong giới hạn) cho riêng client đó khi offline.

> [!question]- Clean Start = 1 và Session Expiry = 3600 nghĩa là gì?
> Bỏ session cũ, bắt đầu session mới, và giữ session mới này 1 giờ sau khi ngắt.

> [!question]- Vì sao trạng thái thiết bị vẫn hiện online dù đã tắt?
> Thường do không cấu hình will, will không retain, broker chưa phát hiện mất kết nối (Keep Alive quá lớn hoặc 0), hoặc tắt chủ động bằng DISCONNECT mà không publish offline.

> [!question]- Thiết bị nối lại thì nhận một loạt lệnh cũ, xử lý thế nào?
> Đặt Message Expiry Interval cho lệnh, lệnh mang ID và thời điểm để thiết bị tự bỏ lệnh quá hạn, session expiry vừa đủ, và giới hạn hàng đợi.

## Tham khảo

- [MQTT 5.0: Session State và Will](https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html#_Toc3901230)
- [mosquitto.conf(5): persistence](https://mosquitto.org/man/mosquitto-conf-5.html)

Bài trước: [QoS](./03-qos.md) · Bài sau: [Tính năng MQTT 5](./05-mqtt5-features.md)
