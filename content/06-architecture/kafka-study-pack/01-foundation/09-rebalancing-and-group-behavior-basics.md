---
title: "Rebalancing cơ bản"
status: done
---

# Rebalancing cơ bản

> [!summary] Tóm tắt 30 giây
> - **Rebalance** là chia lại partition giữa các consumer trong group. Cần thiết, nhưng có giá.
> - Nguyên nhân: thành viên vào, rời, bị coi là chết, đổi subscription, hoặc topic thêm partition.
> - Ba thế hệ: **eager** (dừng cả group), **cooperative** (chỉ thu hồi phần phải chuyển), **KIP-848** (broker điều phối, GA từ 4.0).
> - Giảm rebalance: **static membership**, xử lý đủ nhanh, tắt consumer đúng cách.

## Mục lục

- [1. Rebalance là gì](#1-rebalance-là-gì)
- [2. Nguyên nhân](#2-nguyên-nhân)
- [3. Ba thế hệ giao thức](#3-ba-thế-hệ-giao-thức)
- [4. Chuyển sang giao thức mới](#4-chuyển-sang-giao-thức-mới)
- [5. Hai loại timeout](#5-hai-loại-timeout)
- [6. Ảnh hưởng tới lag và trùng lặp](#6-ảnh-hưởng-tới-lag-và-trùng-lặp)
- [7. Static membership](#7-static-membership)
- [8. Triệu chứng và chẩn đoán](#8-triệu-chứng-và-chẩn-đoán)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Rebalance là gì

Mỗi khi tập thành viên hoặc tập partition đổi, phải chia lại để giữ quy tắc "một partition, một consumer". Coordinator trên broker điều phối việc này.

```mermaid
flowchart LR
    A["Ổn định"] -- "có thay đổi" --> B["Đang rebalance"]
    B -- "assignment mới" --> A
```

## 2. Nguyên nhân

| Nguyên nhân | Có tránh được? |
|---|---|
| Consumer mới tham gia (scale out, deploy) | Không cần tránh |
| Consumer rời chủ động (`close()`) | Bình thường, nhanh hơn nhiều so với chờ timeout |
| Mất heartbeat quá `session.timeout.ms` | Phần lớn tránh được |
| Vượt `max.poll.interval.ms` | Tránh được |
| Topic được thêm partition | Nên có kế hoạch |
| Đổi subscription, hoặc topic mới khớp regex | Kiểm soát pattern |

Thêm partition gây rebalance cho **mọi** group đang đọc topic đó.

## 3. Ba thế hệ giao thức

| | Eager (classic) | Cooperative (classic) | KIP-848 (`consumer`) |
|---|---|---|---|
| Ai tính assignment | Group leader (một consumer) | Group leader | Broker |
| Khi rebalance | **Mọi** consumer trả hết partition | Chỉ thu hồi partition cần chuyển | Từng consumer được điều chỉnh dần qua heartbeat |
| Hàng rào đồng bộ toàn group | Có | Có, qua 2 vòng | Không |
| Một consumer chậm | Kéo cả group | Vẫn làm chậm việc kết thúc | Chủ yếu ảnh hưởng phần của nó |
| Cách bật | Range, RoundRobin, Sticky | `CooperativeStickyAssignor` | `group.protocol=consumer` |

Cooperative: ví dụ thêm consumer C3 vào group đang có 6 partition chia cho C1, C2.

```mermaid
sequenceDiagram
    participant C1
    participant CO as Coordinator
    participant C3 as C3 (mới)
    C3->>CO: xin tham gia
    CO->>C1: bỏ partition 2
    Note over C1: partition 0 và 1 vẫn đang xử lý
    C1->>CO: đã nhả partition 2 (đã commit)
    CO->>C3: partition 2 là của bạn
```

## 4. Chuyển sang giao thức mới

Phía broker 4.0+ đã bật sẵn. Phía client vẫn mặc định `classic`.

- Đặt `group.protocol=consumer`. Rolling upgrade được: group tự chuyển khi consumer đầu tiên dùng giao thức mới tham gia, và quay lại `classic` khi consumer mới cuối cùng rời đi.
- Các config **không còn dùng được**: `partition.assignment.strategy`, `session.timeout.ms`, `heartbeat.interval.ms`, `enforceRebalance()`.
- Thay bằng `group.remote.assignor` (`uniform` hoặc `range`) và cấu hình phía broker hoặc group.
- Giới hạn hiện tại: không có assignor tự viết ở client, rack-aware chưa đầy đủ.
- Lộ trình công bố: 5.0 Java consumer mặc định `consumer`, 6.0 bỏ `classic` ở client.

`kafkajs` (nên cả NestJS `Transport.KAFKA`) chỉ có rebalance **eager** kiểu classic, không có KIP-848. `librdkafka` bản mới hỗ trợ cả hai: kiểm tra phiên bản `@confluentinc/kafka-javascript` trước khi bật.

## 5. Hai loại timeout

| Hết hạn | Kết luận | Chỉnh |
|---|---|---|
| Session timeout | Tiến trình chết hoặc mất mạng | Mạng, GC, CPU throttling của container |
| `max.poll.interval.ms` | Còn sống nhưng kẹt | Tốc độ xử lý, `max.poll.records` |

Cùng dẫn tới rebalance nhưng sửa khác hẳn nhau. Xem [Cấu hình consumer](08-consumer-configs-and-offset-management.md#5-thời-gian-xử-lý-và-timeout).

## 6. Ảnh hưởng tới lag và trùng lặp

- Trong lúc partition chưa có chủ, producer vẫn ghi, **lag tăng**.
- Consumer cũ xử lý dở mà chưa commit, consumer mới đọc lại: **trùng**.
- **Rebalance storm**: bị loại, tham gia lại, lại bị loại. Gần như không xử lý được gì, trong khi broker hoàn toàn khỏe.

Commit trước khi nhả partition (Java):

```java
consumer.subscribe(List.of("orders"), new ConsumerRebalanceListener() {
    public void onPartitionsRevoked(Collection<TopicPartition> partitions) {
        consumer.commitSync(processedOffsets()); // chốt tiến độ trước khi mất quyền
    }
    public void onPartitionsAssigned(Collection<TopicPartition> partitions) { }
});
```

## 7. Static membership

Bình thường mỗi lần restart là một lần rời và một lần vào: **2 lần rebalance**. Đặt `group.instance.id` cố định cho mỗi instance thì coordinator nhận ra người cũ:

- Static member tắt **không** gửi yêu cầu rời group. Nếu quay lại trước session timeout, nhận lại đúng partition cũ, không rebalance.
- Đổi lại: nó chết thật thì partition **đứng yên** đến hết session timeout.
- Đặt session timeout dài hơn thời gian restart (ví dụ 1 đến 2 phút với pod khởi động chậm).
- ID phải **duy nhất**. Trên Kubernetes dùng tên pod của StatefulSet. Trùng ID thì instance này đẩy instance kia ra.

```ts
// @confluentinc/kafka-javascript (chưa chạy)
const consumer = kafka.consumer({
  kafkaJS: { groupId: 'billing', sessionTimeout: 60000 },
  'group.instance.id': process.env.POD_NAME,
});
```

## 8. Triệu chứng và chẩn đoán

| Triệu chứng | Nguyên nhân hay gặp |
|---|---|
| Lag tăng răng cưa, log "rejoining" liên tục | Storm: xem hai timeout |
| Rebalance đúng lúc deploy | Bình thường, dùng static membership hoặc cooperative |
| Rebalance không rõ lý do | Vượt poll interval, GC pause, CPU bị throttle |
| Luôn một instance gây ra | Node đó có vấn đề |
| Rebalance kéo dài | Eager với group lớn, có consumer chậm |

```bash
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group billing --state
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group billing --members --verbose
```

Trong log tìm `Revoke previously assigned partitions`, `has left the group`, `Attempt to heartbeat failed`, `consumer poll timeout has expired`. Thông báo cuối chỉ thẳng vào `max.poll.interval.ms`. Metric nên theo dõi: `rebalance-rate-per-hour`, `rebalance-latency-avg`, `last-rebalance-seconds-ago`.

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Cách đúng |
|---|---|
| Không gọi `disconnect()` khi nhận `SIGTERM` | Đóng consumer để rời group ngay |
| Tăng mọi timeout lên rất cao để hết storm | Tìm vì sao xử lý chậm |
| Thêm partition mà không báo team khác | Phối hợp với mọi group đang đọc |
| Autoscale theo CPU với ngưỡng sát | Thêm thời gian ổn định, tránh thêm bớt liên tục |
| Trộn assignor eager và cooperative tùy tiện | Đổi qua rolling restart theo hướng dẫn |

## 10. Tình huống thực tế

**Rolling deploy 5 pod.** Mỗi pod một lần rời, một lần vào: khoảng 10 rebalance, mỗi lần eager dừng cả group. Bật static membership thì restart trong hạn session không gây rebalance.

**API ngoài chậm dần.** `fraud-detection` gọi API đang quá tải, thời gian một lô vượt 5 phút. Vòng lặp loại và tham gia lại kéo dài hàng giờ. Tăng timeout chỉ che triệu chứng: cần timeout cho lời gọi API, circuit breaker và `pause` partition.

**Tăng partition ngoài kế hoạch.** Team khác tăng `orders` từ 6 lên 12. `order-service` rebalance và thứ tự theo key bị gãy ở thời điểm đổi.

## 11. Câu hỏi phỏng vấn

> [!question]- Eager và cooperative khác gì?
> Eager thu hồi hết rồi giao lại, cả group ngừng. Cooperative chỉ thu hồi partition cần chuyển, phần còn lại chạy tiếp, đổi lại cần hai vòng.

> [!question]- KIP-848 cải thiện gì?
> Broker tính assignment và đồng bộ từng consumer qua heartbeat, không còn hàng rào toàn group. Một consumer chậm không chặn cả group.

> [!question]- Static membership có nhược điểm gì?
> Instance chết thật thì partition của nó không ai đọc tới hết session timeout.

## Tham khảo

- [Consumer rebalance protocol](https://kafka.apache.org/44/operations/consumer-rebalance-protocol/)
- [Consumer configs](https://kafka.apache.org/44/configuration/consumer-configs/)
- Trước đó: [Cấu hình consumer và offset](08-consumer-configs-and-offset-management.md)
- Tiếp theo: [Thứ tự và delivery semantics](10-ordering-delivery-semantics.md)
- Đào sâu: [Rebalancing bên trong](../02-core-internals/04-rebalancing.md) · [Xử lý rebalance storm](../06-troubleshooting/05-rebalance-storms.md)
