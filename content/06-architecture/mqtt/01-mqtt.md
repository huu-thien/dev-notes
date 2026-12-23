---
title: "MQTT: tổng quan, kiến trúc và gói tin"
status: done
---

# MQTT: tổng quan, kiến trúc và gói tin

> [!summary] Tóm tắt 30 giây
> - MQTT là giao thức **publish/subscribe** nhẹ chạy trên TCP (hoặc TLS, WebSocket). Mọi client chỉ nói chuyện với **broker**.
> - Publisher gửi vào một **topic**, broker chuyển cho mọi subscription khớp. Hai bên không cần biết nhau và không cần online cùng lúc (nếu dùng session).
> - Có 3 mức **QoS**, **retained message**, **Last Will**, **session**. Phiên bản đang dùng: **3.1.1** (phổ biến trên thiết bị cũ) và **5.0** (chuẩn OASIS từ 03/2019, nên chọn cho hệ thống mới).
> - MQTT không phải message queue bền vững như Kafka: broker giữ trạng thái "cần giao cho ai", không giữ lịch sử để đọc lại.

## Mục lục

- [1. MQTT giải quyết bài toán gì](#1-mqtt-giải-quyết-bài-toán-gì)
- [2. Kiến trúc](#2-kiến-trúc)
- [3. Một message gồm những gì](#3-một-message-gồm-những-gì)
- [4. Gói tin và vòng đời kết nối](#4-gói-tin-và-vòng-đời-kết-nối)
- [5. Keep Alive](#5-keep-alive)
- [6. MQTT 3.1.1 và MQTT 5](#6-mqtt-311-và-mqtt-5)
- [7. Chạy thử trong 2 phút](#7-chạy-thử-trong-2-phút)
- [8. Ví dụ thiết kế thực tế](#8-ví-dụ-thiết-kế-thực-tế)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

Lộ trình: bài này → [Topic](./02-topics.md) → [QoS](./03-qos.md) → [Session, retained, will](./04-session-retained-will.md) → [Tính năng MQTT 5](./05-mqtt5-features.md) → [Bảo mật](./06-security.md) → [Broker, bridge, so sánh](./07-brokers-bridge-comparison.md) → [Node.js client](./08-nodejs-client.md).

## 1. MQTT giải quyết bài toán gì

MQTT (ban đầu viết tắt của Message Queuing Telemetry Transport, nay chuẩn chỉ gọi là "MQTT") được thiết kế cho đo xa qua đường truyền kém: băng thông hẹp, mạng hay rớt, thiết bị ít RAM, pin yếu.

| Ràng buộc | MQTT đáp ứng bằng |
|---|---|
| Băng thông hẹp | Fixed header nhỏ nhất 2 byte, giao thức nhị phân |
| Thiết bị sau NAT, không mở cổng được | Thiết bị **chủ động** mở kết nối tới broker, broker đẩy ngược trên cùng kết nối |
| Mạng chập chờn | Session, QoS 1/2 gửi lại khi kết nối lại |
| Cần biết thiết bị chết | Keep Alive và Last Will |
| Nhiều bên quan tâm một dữ liệu | Publish/subscribe, thêm consumer không sửa thiết bị |

Khi **không** nên dùng: cần lưu lịch sử và replay (dùng [Kafka](../kafka-study-pack/00-overview/00-how-to-use-this-pack.md)), gọi request/response kiểu API giữa các service backend (dùng [HTTP](../../04-backend/api-design/01-http.md) hoặc [gRPC](../../04-backend/api-design/10-grpc.md)), truyền file lớn.

## 2. Kiến trúc

```mermaid
flowchart LR
    S1["Cảm biến (publisher)"] -- "PUBLISH plant/a1/temp" --> B(("Broker"))
    S2["PLC (publisher + subscriber)"] -- "PUBLISH plant/a2/state" --> B
    B -- "plant/+/temp" --> D["Dashboard"]
    B -- "plant/#" --> H["Service lưu trữ"]
    B -- "plant/a2/cmd/#" --> S2
```

- **Client**: bất kỳ chương trình nào nối tới broker. Một client vừa publish vừa subscribe được.
- **Broker**: nhận kết nối, xác thực, kiểm tra quyền, khớp topic với subscription, giữ session và retained message.
- **Subscription**: cặp (topic filter, tuỳ chọn) gắn với session của một client.

Ba kiểu tách rời nhờ broker: không gian (không biết địa chỉ nhau), thời gian (nhờ session), đồng bộ (publish không chờ subscriber xử lý).

> [!warning]
> PUBACK chỉ nói "**broker** đã nhận", không nói "subscriber đã xử lý". Cần biết thiết bị đã làm xong lệnh thì thiết bị phải publish một message phản hồi (xem [request/response](./05-mqtt5-features.md#4-requestresponse)).

## 3. Một message gồm những gì

| Thành phần | Ý nghĩa |
|---|---|
| **Topic name** | Chuỗi UTF-8 phân cấp bằng `/`, không chứa `+` hay `#` |
| **Payload** | Mảng byte bất kỳ (text, JSON, Protobuf, CBOR…). Broker không đọc nội dung |
| **QoS** | 0, 1 hoặc 2 |
| **RETAIN** | Broker giữ lại làm "giá trị mới nhất" của topic |
| **DUP** | Đây là lần gửi lại của cùng một PUBLISH |
| **Packet Identifier** | Số 16 bit, chỉ có khi QoS > 0, dùng để **ghép ACK với PUBLISH**. Nó không phải ID nghiệp vụ, được tái sử dụng, và không giúp consumer chống trùng |
| **Properties** (MQTT 5) | Metadata: content type, message expiry, response topic, correlation data, user property… |

Kích thước: theo đặc tả, một packet tối đa khoảng 256 MB, nhưng broker giới hạn thấp hơn nhiều. Mosquitto từ 2.1 mặc định `max_packet_size` là **2.000.000 byte**: publish 2,1 MB thì bị ngắt kết nối (đã thử).

## 4. Gói tin và vòng đời kết nối

| Gói | Chiều | Dùng để |
|---|---|---|
| `CONNECT` / `CONNACK` | C→B / B→C | Mở phiên: client ID, username, will, keep alive, session |
| `PUBLISH` | hai chiều | Mang message |
| `PUBACK`, `PUBREC`, `PUBREL`, `PUBCOMP` | hai chiều | Bắt tay cho QoS 1 và 2 |
| `SUBSCRIBE` / `SUBACK` | C→B / B→C | Đăng ký, broker trả QoS được cấp hoặc mã lỗi |
| `UNSUBSCRIBE` / `UNSUBACK` | C→B / B→C | Bỏ đăng ký |
| `PINGREQ` / `PINGRESP` | C→B / B→C | Giữ kết nối |
| `DISCONNECT` | C→B (MQTT 5: cả B→C) | Đóng có chủ đích, MQTT 5 kèm reason code |
| `AUTH` (MQTT 5) | hai chiều | Xác thực nhiều bước |

```mermaid
sequenceDiagram
    participant C as Client
    participant B as Broker
    C->>B: CONNECT (clientId, keepAlive=60, will, session expiry)
    B-->>C: CONNACK (reason=0, session present=0)
    C->>B: SUBSCRIBE plant/a1/cmd/# QoS 1
    B-->>C: SUBACK (granted QoS 1)
    C->>B: PUBLISH plant/a1/telemetry QoS 1, id=7
    B-->>C: PUBACK id=7
    Note over C,B: Rảnh quá lâu
    C->>B: PINGREQ
    B-->>C: PINGRESP
    C->>B: DISCONNECT (reason=0, huỷ will)
```

Cổng quy ước: `1883` (TCP), `8883` (TLS). WebSocket không có cổng cố định, thường là `8083`/`8084` hoặc `443`, subprotocol `mqtt`.

Mỗi **client ID** chỉ có một kết nối tại một thời điểm. Client thứ hai nối cùng ID sẽ đá client đầu ra (MQTT 5 gửi DISCONNECT `0x8E Session taken over`). Hai instance dùng chung ID sẽ đá nhau liên tục.

## 5. Keep Alive

Client khai `Keep Alive` (giây) trong CONNECT và cam kết khoảng cách giữa hai gói nó gửi không vượt quá số đó, nếu rảnh thì gửi `PINGREQ`. Broker **phải đóng kết nối** nếu không nhận gì trong **1,5 lần** Keep Alive, sau đó xử lý như mất kết nối (gửi Will).

| Keep Alive | Phát hiện thiết bị chết sau | Chi phí |
|---|---|---|
| 10 s | ~15 s | Nhiều ping, tốn pin và băng thông |
| 60 s | ~90 s | Mức hay dùng |
| 0 | Không phát hiện bằng giao thức | Chỉ còn timeout của TCP, có thể rất lâu |

MQTT 5 cho phép broker áp giá trị khác bằng `Server Keep Alive` trong CONNACK. Nhiều NAT/load balancer cắt kết nối TCP rảnh sau vài phút, nên Keep Alive cần nhỏ hơn timeout đó.

## 6. MQTT 3.1.1 và MQTT 5

Byte "protocol level" trong CONNECT: `4` là 3.1.1, `5` là 5.0. Số 3.1 cũ (`MQIsdp`) gần như không còn nên dùng.

| Tính năng | 3.1.1 | 5.0 |
|---|---|---|
| Lỗi trả về | CONNACK có vài mã, SUBACK chỉ báo fail, PUBACK không có mã | Reason code ở mọi ACK |
| Broker chủ động ngắt | Chỉ đóng socket | `DISCONNECT` kèm lý do |
| Session | `Clean Session` (0/1), tồn tại tuỳ broker | `Clean Start` + `Session Expiry Interval` |
| Message hết hạn | Không | `Message Expiry Interval` |
| Will trễ | Không | `Will Delay Interval` |
| Metadata | Phải nhét vào payload | User property, content type |
| Request/response | Tự quy ước | Response topic, correlation data |
| Chia tải | Không có trong chuẩn (nhiều broker hỗ trợ `$share` ngoài chuẩn) | Shared subscription chuẩn |
| Chống ngập | Không | Receive Maximum, Maximum Packet Size |
| Tiết kiệm topic | Không | Topic alias |

3.1.1 và 5 dùng chung một broker được, broker tự chuyển đổi (client 3.1.1 không thấy property).

## 7. Chạy thử trong 2 phút

Cần Mosquitto (kèm `mosquitto_pub`, `mosquitto_sub`). Dựng broker cục bộ bằng Docker, chỉ mở cổng trên máy mình:

```bash
printf 'listener 1883\nallow_anonymous true\n' > mosquitto.conf   # CHỈ dùng để học
docker run --rm --name mq -p 127.0.0.1:1883:1883 \
  -v "$PWD/mosquitto.conf:/mosquitto/config/mosquitto.conf" eclipse-mosquitto:2.1
```

> [!note]
> Từ Mosquitto 2.0, không khai `listener` thì broker chỉ nhận kết nối từ localhost (bên trong container), và `allow_anonymous` mặc định là `false`.

Terminal 1 (đăng ký):

```bash
mosquitto_sub -h localhost -V 5 -t 'plant/+/temp' -F '%t qos=%q retain=%r %p'
```

Terminal 2 (gửi):

```bash
mosquitto_pub -h localhost -V 5 -t plant/a1/temp -q 1 -m 26.7
mosquitto_pub -h localhost -V 5 -t plant/a1/temp -q 1 -m 26.7 -d   # -d: xem từng gói tin
```

Với `-d` và QoS 1, khi **không có ai** subscribe, broker trả `PUBACK ... RC:16` (`0x10 No matching subscribers`). Đây là mã thành công, chỉ để thông báo.

## 8. Ví dụ thiết kế thực tế

| Bài toán | Topic | Payload | QoS / retain | Lý do |
|---|---|---|---|---|
| Nhiệt độ định kỳ | `site/hn01/room/r2/temp` | `{"v":26.7,"ts":"..."}` | 0 / không | Mất một mẫu không sao |
| Vị trí xe | `fleet/v/abc123/gps` | `{"lat":21.03,"lng":105.85,"ts":"..."}` | 0 hoặc 1 / không | Mẫu sau thay mẫu trước |
| Trạng thái online | `site/hn01/dev/d9/status` | `online` / `offline` | 1 / **có** | Subscriber mới cần biết ngay, kèm Will |
| Báo cháy (sự kiện) | `site/hn01/zone/1/alarm` | `{"id":"...","ts":"..."}` | 1 / không | Sự kiện có ID để chống trùng. Retain sự kiện sẽ làm subscriber mới tưởng đang cháy |
| Cờ "đang báo động" (trạng thái) | `site/hn01/zone/1/alarm/state` | `active` / `clear` | 1 / có | Trạng thái thì mới retain |
| Lệnh điều khiển | `site/hn01/dev/d9/cmd` | `{"id":"c-1","action":"fan_on"}` | 1 / không, có message expiry | Lệnh cũ không được chạy sau nhiều giờ |

## 9. Lỗi thường gặp

```text
❌ Coi MQTT như database: đọc lại dữ liệu cũ từ broker
✅ Subscriber lưu vào time-series DB hoặc đẩy sang Kafka, broker chỉ giữ giá trị retained mới nhất

❌ Hard-code cùng một clientId cho mọi instance của một service
✅ Mỗi kết nối một ID duy nhất, ID chỉ cố định khi cần session bền

❌ Retain mọi message, kể cả lệnh và sự kiện
✅ Chỉ retain trạng thái

❌ Để broker mở allow_anonymous ra Internet
✅ TLS, xác thực, ACL (xem bài Bảo mật)

❌ Tin rằng QoS 2 đảm bảo nghiệp vụ chạy đúng một lần
✅ Consumer idempotent theo ID nghiệp vụ
```

## 10. Câu hỏi phỏng vấn

> [!question]- MQTT khác HTTP ở điểm nào khi làm IoT?
> MQTT giữ một kết nối lâu dài hai chiều, publish/subscribe qua broker, header rất nhỏ, có QoS, session, will. HTTP là request/response: server không tự đẩy được nếu không có thêm SSE/WebSocket/long polling, và header lớn hơn.

> [!question]- Packet Identifier dùng để làm gì? Có dùng nó chống trùng được không?
> Ghép PUBACK/PUBREC/PUBREL/PUBCOMP với PUBLISH trong một session, chỉ có khi QoS > 0. Sau khi hoàn tất, ID được dùng lại, và publisher gửi lại ở tầng ứng dụng sẽ có ID khác. Chống trùng phải dựa vào ID nghiệp vụ trong payload hoặc user property.

> [!question]- Broker biết thiết bị chết bằng cách nào?
> Socket đóng bất thường, hoặc không nhận gói nào trong 1,5 lần Keep Alive. Khi đó broker publish Will (MQTT 5 có thể trễ theo Will Delay Interval).

> [!question]- Vì sao thiết bị sau NAT vẫn nhận được lệnh?
> Thiết bị tự mở TCP ra broker. Lệnh đi ngược trên chính kết nối đó, không cần mở cổng vào. Keep Alive giữ mapping NAT không bị hết hạn.

## Tham khảo

- [MQTT Version 5.0, OASIS Standard](https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html)
- [MQTT Version 3.1.1, OASIS Standard](https://docs.oasis-open.org/mqtt/mqtt/v3.1.1/mqtt-v3.1.1.html)
- [mosquitto.conf(5)](https://mosquitto.org/man/mosquitto-conf-5.html)
- [mosquitto_sub(1)](https://mosquitto.org/man/mosquitto_sub-1.html)

Bài sau: [Topic và topic filter](./02-topics.md)
