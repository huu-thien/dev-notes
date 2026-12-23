---
title: "Consumer group"
status: done
---

# Consumer group

> [!summary] Tóm tắt 30 giây
> - Consumer cùng `group.id` **chia nhau** partition. Mỗi partition thuộc đúng **một** consumer trong group.
> - Group khác nhau đọc **độc lập**, mỗi group có offset riêng.
> - Số consumer hữu ích tối đa bằng số partition. Dư ra thì ngồi chờ.
> - Muốn nhiều consumer cùng xử lý một partition: **share group** (production từ 4.2), đổi lại mất thứ tự.

## Mục lục

- [1. Vấn đề group giải quyết](#1-vấn-đề-group-giải-quyết)
- [2. Một group, nhiều group](#2-một-group-nhiều-group)
- [3. Ai điều phối](#3-ai-điều-phối)
- [4. Xem tận mắt](#4-xem-tận-mắt)
- [5. Giới hạn khi scale](#5-giới-hạn-khi-scale)
- [6. Assignor](#6-assignor)
- [7. Share group](#7-share-group)
- [8. Quyết định và sự cố](#8-quyết-định-và-sự-cố)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Vấn đề group giải quyết

Một consumer đọc hết 12 partition thì chậm. Chạy 4 bản sao đọc độc lập thì mỗi record bị xử lý 4 lần. **Consumer group** là cách chia việc: các thành viên cùng `group.id` được giao các partition không chồng nhau.

Đơn vị chia là **cả partition**. Nhờ vậy thứ tự trong partition được giữ và offset chỉ cần một con số cho mỗi partition.

## 2. Một group, nhiều group

```mermaid
flowchart LR
    T["Topic orders: P0 P1 P2"]
    subgraph G1["group billing"]
        B1["c1: P0, P1"]
        B2["c2: P2"]
    end
    subgraph G2["group analytics"]
        A1["c1: P0, P1, P2"]
    end
    T --> G1
    T --> G2
```

- Trong một group: **chia** dữ liệu (giống hàng đợi).
- Giữa các group: mỗi group nhận **đủ** dữ liệu (giống pub/sub).
- `analytics` chậm một giờ không ảnh hưởng `billing`.
- Broker chịu thêm tải đọc cho mỗi group, nhưng consumer đọc ở cuối log thường được phục vụ từ page cache.

## 3. Ai điều phối

Mỗi group có một broker làm **group coordinator**: leader của partition `__consumer_offsets` mà group được băm vào (topic này có 50 partition, `cleanup.policy=compact`). Coordinator theo dõi thành viên, điều phối rebalance và lưu offset.

| Group protocol | Ai tính assignment | Bật bằng |
|---|---|---|
| `classic` (mặc định của client tới 4.x) | Một consumer làm **group leader** | Không cần làm gì |
| `consumer` (KIP-848, GA từ 4.0) | **Broker** | `group.protocol=consumer` ở client |

Chi tiết rebalance ở [Rebalancing cơ bản](09-rebalancing-and-group-behavior-basics.md).

## 4. Xem tận mắt

Topic 3 partition, chạy **4** consumer cùng group, rồi xem thành viên (kết quả thật, broker 3.8, đã rút gọn cột):

```bash
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group f1.g --members
```

```text
GROUP   CLIENT-ID   #PARTITIONS
f1.g    c1          1
f1.g    c4          0       ← ngồi không
f1.g    c3          1
f1.g    c2          1
```

`--state` cho biết assignor đang dùng và trạng thái (`Stable`, `PreparingRebalance`, `Empty`...):

```text
GROUP   ASSIGNMENT-STRATEGY   STATE    #MEMBERS
f1.g    range                 Stable   4
```

Reset offset khi group còn thành viên bị từ chối:

```text
Error: Assignments can only be reset if the group 'f1.g' is inactive, but the current state is Stable.
```

Offset đã commit của group rỗng được giữ `offsets.retention.minutes` (7 ngày). Quá hạn thì group bị coi như mới và áp dụng `auto.offset.reset`.

## 5. Giới hạn khi scale

```text
số consumer làm việc = min(số consumer trong group, số partition được subscribe)
```

Hai giới hạn khác nhau:

1. **Trần cứng**: số partition.
2. **Lệch dữ liệu** (skew): partition nóng vẫn do một consumer gánh, dù số consumer đã bằng số partition.

| Hiện tượng | Cách nhận ra | Hướng xử lý |
|---|---|---|
| Lag đều ở mọi partition | Xem `LAG` từng partition | Thêm consumer (nếu còn trần), tối ưu xử lý, tăng partition |
| Lag dồn một partition | Một dòng `LAG` lớn | Đổi key, xem [Key design](../03-design-and-architecture/03-key-design.md) |
| Consumer ngồi không | `#PARTITIONS = 0` | Bình thường, giữ làm dự phòng hoặc giảm replica |

Với autoscaling (KEDA, HPA theo lag), đặt `maxReplicas` không quá số partition, và nhớ mỗi lần thêm bớt là một lần rebalance.

## 6. Assignor

Với protocol `classic`, client chọn qua `partition.assignment.strategy`:

| Assignor | Cách chia | Kiểu rebalance |
|---|---|---|
| `RangeAssignor` | Theo từng topic, chia dải partition liền nhau | Eager |
| `RoundRobinAssignor` | Xoay vòng mọi partition | Eager |
| `StickyAssignor` | Cân bằng, giữ nguyên tối đa | Eager |
| `CooperativeStickyAssignor` | Như sticky | Cooperative |

Mặc định của Java là danh sách `[RangeAssignor, CooperativeStickyAssignor]`: **Range được dùng**, cooperative chỉ có hiệu lực khi bỏ Range khỏi danh sách (một lần rolling restart).

`Range` chia theo từng topic nên consumer đầu dễ bị nhận thừa khi subscribe nhiều topic. Với protocol `consumer`, chọn assignor phía broker bằng `group.remote.assignor`: `uniform` (mặc định) hoặc `range`.

`range` hữu ích khi cần **co-partitioning**: cùng số partition, cùng key thì partition `i` của `orders` và `payments` về cùng một consumer.

## 7. Share group

Share group (KIP-932, "queues for Kafka"): preview ở 4.1, **production-ready từ 4.2**. Chưa chạy trong lúc viết (broker kiểm chứng là 3.8).

| | Consumer group | Share group |
|---|---|---|
| Một partition | Một consumer | Nhiều consumer cùng lấy |
| Số consumer hữu ích | ≤ số partition | Có thể nhiều hơn |
| Xác nhận | Commit offset | Từng record: accept, release, reject (4.2 thêm renew) |
| Giao lại | Theo offset | Khi khóa hết hạn (mặc định 30 giây), tối đa 5 lần |
| Thứ tự | Trong partition | Không đảm bảo |
| Hợp với | Event stream, xử lý theo thứ tự | Job queue, việc độc lập, thời gian xử lý lâu và không đều |

Từ 4.4 share group có dead-letter queue (KIP-1191, cần `share.version=2`). Trước khi dùng từ Node.js, kiểm tra thư viện có hỗ trợ `ShareConsumer` chưa.

## 8. Quyết định và sự cố

1. Hai hệ thống cần cùng dữ liệu? **Hai `group.id`**.
2. Một hệ thống cần nhanh hơn? Thêm consumer trong **cùng group**, tối đa bằng số partition.
3. Đã đủ consumer mà vẫn chậm? Xem lag từng partition trước khi tăng partition.
4. Công việc độc lập, không cần thứ tự, cần hàng trăm worker? Cân nhắc share group hoặc một hệ queue.

| Sự cố | Nguyên nhân |
|---|---|
| Mỗi service chỉ nhận "một phần" dữ liệu | Hai ứng dụng trùng `group.id` |
| Mỗi instance nhận **toàn bộ** dữ liệu | `group.id` sinh ngẫu nhiên lúc khởi động |
| Máy dev "cướp" partition của staging | Dùng chung `group.id` và cluster |

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Cách đúng |
|---|---|
| Thêm consumer quá số partition để tăng tốc | Tăng partition trước (chú ý thứ tự theo key) |
| Dùng chung `group.id` để "tiết kiệm tải" | Mỗi mục đích một group |
| Gắn UUID vào `group.id` | Tên cố định theo service. Nhiều group rác cũng làm rối giám sát |
| Tin group cân bằng theo khối lượng | Nó cân theo **số partition** |
| Subscribe nhiều topic với tải khác nhau trong một group | Một topic lỗi làm rebalance cả nhóm. Tách group theo luồng |

## 10. Tình huống thực tế

**3 partition, 5 instance.** `order-service` chạy 5 pod "cho sẵn sàng": 2 pod ngồi không. Chúng là dự phòng nóng khi pod khác chết, không tăng throughput.

**Billing và analytics.** Cùng đọc `order-events`. `analytics` chạy mỗi giờ, lag lên rồi về 0. Cảnh báo lag phải đặt ngưỡng **theo từng group**.

**Key là mã quốc gia.** 70% traffic từ một nước. Consumer giữ partition đó luôn tụt lại, các consumer khác rảnh. Sửa ở key (`userId`), không phải thêm consumer.

## 11. Câu hỏi phỏng vấn

> [!question]- Kafka là queue hay pub/sub?
> Cả hai nhờ consumer group: trong một group là chia việc, giữa các group là phát cho tất cả. Từ 4.2 có thêm share group cho ngữ nghĩa queue đúng nghĩa (ack từng record).

> [!question]- 10 partition, 3 consumer thì chia thế nào?
> 4, 3, 3 với một topic. Nhiều topic thì `range` có thể lệch hơn vì chia theo từng topic.

> [!question]- Group coordinator là gì?
> Broker phụ trách một group: là leader của partition `__consumer_offsets` tương ứng. Nó quản lý thành viên, rebalance và offset.

## Tham khảo

- [Consumer rebalance protocol](https://kafka.apache.org/44/operations/consumer-rebalance-protocol/)
- [Design: share groups](https://kafka.apache.org/44/design/design/)
- [Consumer configs](https://kafka.apache.org/44/configuration/consumer-configs/) · [Group configs](https://kafka.apache.org/44/configuration/group-configs/)
- Trước đó: [Consumer](05-consumers.md)
- Tiếp theo: [Cấu hình producer](07-producer-configs-and-delivery-behavior.md)
