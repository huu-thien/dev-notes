---
title: "MQTT broker, bridge, mở rộng và so sánh giao thức"
status: done
---

# MQTT broker, bridge, mở rộng và so sánh giao thức

> [!summary] Tóm tắt 30 giây
> - **Mosquitto**: nhẹ, một node, hợp edge. **EMQX, HiveMQ, VerneMQ**: hướng cluster lớn. Kiểm tra **license** trước khi chọn.
> - **Bridge** nối hai broker, chuyển một phần cây topic, hay dùng cho edge → cloud khi mạng chập chờn.
> - MQTT thường đi cùng Kafka: MQTT ở phía thiết bị, Kafka ở phía backend để lưu và xử lý.

## Mục lục

- [1. Chọn broker](#1-chọn-broker)
- [2. Bridge](#2-bridge)
- [3. Mở rộng và HA](#3-mở-rộng-và-ha)
- [4. MQTT và Kafka](#4-mqtt-và-kafka)
- [5. So sánh với giao thức khác](#5-so-sánh-với-giao-thức-khác)
- [6. Theo dõi](#6-theo-dõi)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Chọn broker

| Broker | Ngôn ngữ | License (kiểm tra lại trước khi dùng) | Clustering | Hợp với |
|---|---|---|---|---|
| **Eclipse Mosquitto** (2.1.x) | C | EPL-2.0 / EDL-1.0 | Không có cluster, dùng bridge | Edge, lab, quy mô vừa một node |
| **EMQX** | Erlang | BSL 1.1 từ 5.9 (trước đó bản open source là Apache 2.0) | Nhiều node **cần license** | Hàng triệu kết nối, rule engine |
| **HiveMQ** (CE và Enterprise) | Java | CE: Apache 2.0, Enterprise: thương mại | Cluster ở bản Enterprise | Doanh nghiệp Java, extension |
| **VerneMQ** | Erlang | Apache 2.0 (binary đóng gói sẵn có điều khoản riêng) | Có | Cluster mã nguồn mở |
| **NanoMQ** | C | MIT | Chủ yếu một node, bridge | Edge, gateway |
| **RabbitMQ** (plugin MQTT) | Erlang | MPL 2.0 | Có | Đã vận hành RabbitMQ sẵn |
| **Dịch vụ quản lý** (AWS IoT Core, HiveMQ Cloud, EMQX Cloud…) | | Trả phí | Nhà cung cấp lo | Không muốn vận hành broker |

Dịch vụ quản lý thường **không** hỗ trợ trọn chuẩn (ví dụ AWS IoT Core không có QoS 2 và giới hạn kích thước message, tần suất). Đọc bảng quota trước khi thiết kế.

Tiêu chí chọn: số kết nối và message/giây dự kiến, cần HA không, cách xác thực, tích hợp (Kafka, database), ai vận hành, ngân sách license.

## 2. Bridge

```mermaid
flowchart LR
    subgraph Site["Nhà máy"]
        D["Thiết bị"] --> E(("Broker edge"))
        H["HMI cục bộ"] --> E
    end
    E == "bridge: telemetry ra, cmd vào" ==> C(("Broker cloud"))
    C --> S["Dịch vụ xử lý"]
```

Lợi ích: nhà máy vẫn chạy khi mất Internet, chỉ một kết nối ra ngoài, dữ liệu được đệm ở edge, lọc topic trước khi đi.

Cấu hình trên broker edge:

```conf
connection edge-to-cloud
address cloud.example.com:8883
remote_clientid edge-01
bridge_protocol_version mqttv50
cleansession false          # giữ message khi đứt
bridge_cafile /mosquitto/certs/ca.crt

# topic <filter> <out|in|both> <qos> <prefix local> <prefix remote>
topic telemetry/# out 1 "" site/hn01/
topic cmd/#       in  1 "" site/hn01/
```

Kết quả thử với hai broker (cấu hình trên, không TLS, chạy cục bộ):

| Hành động | Kết quả |
|---|---|
| Publish `telemetry/temp` ở edge | Cloud nhận `site/hn01/telemetry/temp` |
| Publish `site/hn01/cmd/fan` ở cloud | Edge nhận `cmd/fan` |
| Tắt broker cloud, publish ở edge, bật lại | Message được giao sau khi bridge nối lại |

Cẩn thận:

- `topic ... both` trên cùng nhánh ở nhiều bridge dễ tạo **vòng lặp**. Mosquitto có `try_private` để phát hiện, nhưng thiết kế prefix rõ chiều vẫn là cách chắc nhất.
- Mặc định `bridge_protocol_version` là 3.1.1, direction là `out`, QoS là 0.
- Hàng đợi lúc đứt mạng vẫn bị giới hạn bởi `max_queued_messages` (mặc định 1000). Mất mạng lâu cần tăng hoặc lưu dữ liệu ở nơi khác.

## 3. Mở rộng và HA

```mermaid
flowchart LR
    C["Thiết bị"] --> LB["TCP load balancer"]
    LB --> N1["Broker node 1"]
    LB --> N2["Broker node 2"]
    N1 <--> N2
    N1 --> K["Kafka hoặc database"]
    N2 --> K
```

Cluster phải chia sẻ bảng subscription (để node 1 biết node 2 có ai nghe) và xử lý việc client nối lại sang node khác (session). Lưu ý:

- Load balancer TCP, idle timeout lớn hơn Keep Alive.
- Khi một node chết, hàng loạt client nối lại cùng lúc: client dùng backoff có **jitter**.
- `Server Reference` và `Use another server` (MQTT 5) cho phép broker chủ động chuyển client, hỗ trợ tuỳ sản phẩm.
- Một consumer backend không theo kịp fan-in của hàng nghìn thiết bị: dùng [shared subscription](./05-mqtt5-features.md#3-shared-subscription).

## 4. MQTT và Kafka

| | MQTT broker | Kafka |
|---|---|---|
| Client | Rất nhiều, yếu, mạng kém | Ít hơn, mạng tốt |
| Topic | Hàng triệu, động, phân tầng | Khai báo trước, partition |
| Lưu trữ | Retained + hàng đợi session | Log bền theo retention, đọc lại được |
| Đơn vị tiến độ | ACK từng message | Offset |
| Xử lý luồng | Không (một số broker có rule engine) | Kafka Streams, Connect |

Mẫu phổ biến: **MQTT ở mép, Kafka ở lõi**. Cầu nối bằng Kafka Connect source connector cho MQTT, rule engine của broker, hoặc một service tự viết subscribe MQTT rồi produce vào Kafka (chỉ ACK MQTT sau khi Kafka xác nhận). Kafka chi tiết xem [Kafka chuyên sâu](../kafka-study-pack/00-overview/00-how-to-use-this-pack.md).

## 5. So sánh với giao thức khác

| Giao thức | Mô hình | Transport | Mạnh ở | Yếu ở |
|---|---|---|---|---|
| **MQTT** | Pub/sub qua broker | TCP, TLS, WebSocket | Thiết bị, mạng kém, fan-out | Không lưu lịch sử |
| **HTTP** | Request/response | TCP, QUIC | Phổ biến, cache, API | Đẩy xuống thiết bị khó, header lớn |
| **WebSocket** | Kênh hai chiều, không định nghĩa message | TCP | Web realtime | Tự làm pub/sub, QoS |
| **AMQP 0-9-1 (RabbitMQ)** | Exchange, queue, routing | TCP | Task queue, routing phức tạp | Nặng hơn cho thiết bị nhỏ |
| **CoAP** | REST-like, request/response | UDP (DTLS) | Thiết bị cực nhỏ, mạng LPWAN | Ít hạ tầng hơn, phải lo UDP qua NAT |
| **MQTT-SN** | MQTT cho mạng cảm biến | UDP, radio | Không có TCP | Cần gateway, ít phổ biến |

MQTT qua QUIC có ở một số sản phẩm (EMQX, NanoMQ) và đang được thảo luận ở OASIS, **chưa phải chuẩn**. MQTT 5.0 vẫn là phiên bản chuẩn mới nhất.

**Sparkplug B** (Eclipse) là quy ước trên MQTT cho công nghiệp: chuẩn hoá cây topic `spBv1.0/...`, payload Protobuf, birth/death message. Chỉ cần khi tích hợp SCADA/IIoT.

Trên browser: dùng MQTT qua WebSocket (broker mở listener `protocol websockets`). Nếu chỉ cần đẩy dữ liệu từ server của mình, [WebSocket/SSE](../../04-backend/api-design/11-websocket-sse.md) thường đơn giản hơn.

## 6. Theo dõi

```bash
mosquitto_sub -t '$SYS/broker/clients/connected' -t '$SYS/broker/publish/messages/dropped' -v
```

Theo dõi: số kết nối, tốc độ connect/disconnect (tăng vọt là dấu hiệu reconnect storm hoặc trùng client ID), message vào/ra, message bị bỏ, hàng đợi, số retained, RAM, hạn certificate.

## 7. Lỗi thường gặp

```text
❌ Chạy một Mosquitto duy nhất cho hệ thống yêu cầu HA
✅ Chọn broker cluster hoặc dịch vụ quản lý, hoặc chấp nhận downtime có kế hoạch

❌ Bridge "# both 2" giữa hai broker
✅ Chỉ bridge nhánh cần, mỗi chiều một filter, có prefix

❌ Chọn broker theo số benchmark của chính nhà cung cấp
✅ Tự load test đúng kịch bản: số kết nối, kích thước, QoS, reconnect storm
```

## 8. Câu hỏi phỏng vấn

> [!question]- Thiết kế hệ thống nhận dữ liệu từ 100.000 thiết bị?
> Cluster MQTT sau TCP load balancer, TLS/mTLS và ACL theo thiết bị, QoS 0 cho đo đạc và 1 cho cảnh báo, backend dùng shared subscription đẩy vào Kafka, consumer idempotent ghi time-series DB, will + retained cho presence, client reconnect có jitter.

> [!question]- Bridge khác cluster thế nào?
> Bridge là một kết nối MQTT giữa hai broker độc lập, chuyển một số topic, không chia sẻ session. Cluster là nhiều node hành xử như một broker logic.

> [!question]- Vì sao không cho thiết bị produce thẳng vào Kafka?
> Giao thức Kafka nặng hơn, client cần biết nhiều broker, không hợp hàng trăm nghìn kết nối chập chờn, phân quyền theo từng thiết bị và đẩy lệnh ngược khó.

## Tham khảo

- [Eclipse Mosquitto](https://mosquitto.org/)
- [EMQX Licensing FAQ](https://www.emqx.com/en/content/license-faq)
- [HiveMQ Community Edition](https://github.com/hivemq/hivemq-community-edition)
- [VerneMQ](https://vernemq.com/)
- [NanoMQ](https://nanomq.io/)
- [RabbitMQ MQTT plugin](https://www.rabbitmq.com/docs/mqtt)
- [Sparkplug specification](https://sparkplug.eclipse.org/)

Bài trước: [Bảo mật](./06-security.md) · Bài sau: [Node.js client](./08-nodejs-client.md)
