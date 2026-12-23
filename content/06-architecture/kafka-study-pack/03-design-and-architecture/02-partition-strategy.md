---
title: "Partition Strategy: chọn số partition và sống chung với nó"
status: done
---

# Partition Strategy: chọn số partition và sống chung với nó

> [!summary] Tóm tắt 30 giây
> - Với **consumer group**, số partition là **trần** của số consumer làm việc song song. (Share group không bị trần này nhưng đánh đổi thứ tự.)
> - Ước lượng: `partitions ≥ max(T / P, T / C)` với `T` là throughput mục tiêu, `P` và `C` là throughput đo được của producer và consumer trên **một** partition.
> - Partition **tăng được, không giảm được**. Tăng làm đổi mapping key → partition, phá thứ tự theo key.
> - Hot partition là lỗi của **key**, thêm partition không chữa được.

## Mục lục

- [1. Partition quyết định điều gì](#1-partition-quyết-định-điều-gì)
- [2. Trần parallelism của consumer group](#2-trần-parallelism-của-consumer-group)
- [3. Cách chọn số partition](#3-cách-chọn-số-partition)
- [4. Quá ít và quá nhiều](#4-quá-ít-và-quá-nhiều)
- [5. Tăng partition: chuyện gì xảy ra](#5-tăng-partition-chuyện-gì-xảy-ra)
- [6. Cách mở rộng an toàn](#6-cách-mở-rộng-an-toàn)
- [7. Partition skew](#7-partition-skew)
- [8. Signal và hành động](#8-signal-và-hành-động)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Partition quyết định điều gì

1. **Parallelism**: trong một consumer group, mỗi partition thuộc về đúng một consumer tại một thời điểm.
2. **Throughput trần**: xấp xỉ throughput một partition × số partition, **nếu** tải chia đều.
3. **Phạm vi ordering**: thứ tự chỉ có trong một partition.
4. **Chi phí vận hành**: mỗi partition (mỗi replica) là một thư mục log với các file segment và index, cần replicate, cần bầu leader khi broker chết, cần được gán trong consumer group.

Vì vậy partition vừa là **trần năng lực**, vừa là **chi phí cố định** phải trả dù không dùng hết.

## 2. Trần parallelism của consumer group

```mermaid
flowchart LR
    subgraph T["Topic 4 partition"]
        P0["P0"]
        P1["P1"]
        P2["P2"]
        P3["P3"]
    end
    subgraph G["Consumer group 6 instance"]
        C0["C0"]
        C1["C1"]
        C2["C2"]
        C3["C3"]
        C4["C4 rảnh"]
        C5["C5 rảnh"]
    end
    P0 --> C0
    P1 --> C1
    P2 --> C2
    P3 --> C3
```

C4 và C5 không nhận được gì. Trước khi scale pod vì lag, luôn kiểm tra số partition.

Trần này có hai cách lách, mỗi cách có giá:

| Cách | Cơ chế | Giá phải trả |
|---|---|---|
| Xử lý song song **trong** một consumer | Chia việc theo key cho nhiều worker, giữ thứ tự từng key | Quản lý offset khó hơn: chỉ commit phần liên tục đã xong |
| **Share group** (KIP-932, production-ready từ 4.2) | Nhiều consumer cùng nhận record từ một partition, ack từng record; số consumer có thể lớn hơn số partition | **Không đảm bảo thứ tự**, cần client hỗ trợ share consumer; chưa thử được trong bài (broker kiểm chứng là 3.8) |

Xem [Consumer group](../01-foundation/06-consumer-groups.md) và [Retry, DLQ, idempotency](07-retry-dlq-idempotency.md).

## 3. Cách chọn số partition

1. **Throughput mục tiêu `T`** ở giờ cao điểm, cộng tăng trưởng dự kiến trong thời gian bạn không muốn phải đụng vào topic (thường 1-2 năm).
2. **Đo `P`**: throughput ghi vào một partition với message, compression, `acks` giống thật (`kafka-producer-perf-test`).
3. **Đo `C`**: tốc độ một consumer **xử lý thật** (gồm ghi DB, gọi API). Đây thường là số nhỏ nhất.
4. `N ≥ max(T / P, T / C)`.
5. Đối chiếu số consumer tối đa muốn chạy song song và làm tròn lên con số dễ chia (12, 24, 48): 12 chia đều được cho 2, 3, 4, 6 instance.

Ví dụ: cần 20.000 message/s; producer đạt 30.000 message/s mỗi partition; consumer ghi DB được 1.500 message/s mỗi partition.

| Phép tính | Kết quả |
|---|---|
| `T / P` | 20.000 / 30.000 ≈ 0,7 |
| `T / C` | 20.000 / 1.500 ≈ 13,3 |
| Chọn | 24 (đủ 14 consumer, còn chỗ tăng) |

⚠️ Đừng chép con số "một partition chịu được X MB/s" từ blog. Phần cứng, message size, compression và logic consumer làm nó chênh nhau cả chục lần.

## 4. Quá ít và quá nhiều

| Quá ít partition | Quá nhiều partition |
|---|---|
| Trần throughput thấp, producer đầy buffer | Nhiều file, file handle, memory trên broker |
| Thêm consumer không giảm lag | Failover phải bầu leader cho nhiều partition hơn |
| Một partition bị revoke là mất phần lớn năng lực | Rebalance phải gán nhiều hơn |
| Ít "ô" để hash, dễ lệch tải hơn | Cùng lưu lượng chia mỏng: batch nhỏ, nén kém, nhiều request hơn |
| | Client tốn memory buffer theo số partition (`batch.size` mỗi partition) |

Chi phí tính theo **tổng partition của cluster**, không phải từng topic. Từ khi bỏ ZooKeeper (4.0 chỉ còn KRaft), giới hạn metadata cao hơn nhiều so với trước, nên các "quy tắc 4.000 partition mỗi broker" cũ không còn là trần cứng. Nhưng chi phí replication, file và rebalance vẫn còn: hãy đo trên cluster của bạn.

## 5. Tăng partition: chuyện gì xảy ra

Thử trên broker: topic 6 partition, ghi key `order-42` và `order-7`, tăng lên 12 rồi ghi tiếp. Hai key này tình cờ giữ nguyên partition, còn key khác thì không. Kết quả tính bằng đúng hàm hash của Java producer (murmur2):

| Key | 6 partition | 12 partition |
|---|---|---|
| `order-1` | 4 | **10** |
| `order-6` | 3 | **9** |
| `order-7` | 1 | 1 |
| `order-10` | 0 | **6** |

Hệ quả:

- Record cũ **ở nguyên chỗ cũ**. Kafka không chia lại dữ liệu.
- Record mới của `order-1` sang partition 10, trong khi event cũ của nó còn nằm ở partition 4. Nếu consumer của partition 4 đang lag, **event mới có thể được xử lý trước event cũ**.
- Consumer giữ state theo partition (cache, Kafka Streams state store) bị lệch.
- Topic compact: bản cũ của một key ở partition cũ không bao giờ bị bản mới đè nữa.
- Consumer dùng `auto.offset.reset=latest` có thể **bỏ sót** record ghi vào partition mới trước khi nó được gán. Cân nhắc `earliest` hoặc `by_duration:PT10M` (từ 4.0).

Giảm partition không được hỗ trợ (đã thử):

```text
InvalidPartitionsException: The topic f3.orders.lifecycle currently has 6 partition(s); 3 would not be an increase.
```

## 6. Cách mở rộng an toàn

Không cần thứ tự theo key: tăng thẳng bằng `kafka-topics --alter --partitions N`.

Cần thứ tự theo key: tạo topic mới và cutover có kiểm soát.

```mermaid
sequenceDiagram
    participant P as Producer
    participant Old as topic v1
    participant New as topic v2
    participant C as Consumer
    P->>Old: Ngừng ghi v1
    P->>New: Bắt đầu ghi v2
    C->>Old: Đọc hết tới lag bằng 0
    C->>New: Chuyển sang đọc v2
```

Điểm quan trọng là consumer **đọc cạn v1 trước khi đọc v2**. Ghi song song cả hai topic rồi chuyển consumer cũng được, nhưng khi đó consumer phải idempotent vì sẽ thấy dữ liệu trùng.

## 7. Partition skew

```mermaid
flowchart TD
    K1["tenant_A 80% traffic"] --> P0["P0 quá tải"]
    K2["tenant_B 10%"] --> P1["P1"]
    K3["tenant_C 10%"] --> P2["P2"]
    K4["không có key nào rơi vào"] --> P3["P3 rảnh"]
```

Cùng key luôn vào cùng partition, nên tăng từ 4 lên 40 partition thì `tenant_A` vẫn nằm trọn trong một partition. Phải đổi key (xem [Key design](03-key-design.md)) hoặc xử lý song song trong consumer.

Đo skew:

```bash
kafka-get-offsets --bootstrap-server localhost:9092 --topic f3.usage
# f3.usage:0:700   <- tenant lớn
# f3.usage:1:0
# f3.usage:2:50
kafka-consumer-groups --bootstrap-server localhost:9092 --describe --group billing   # lag theo partition
```

## 8. Signal và hành động

| Quan sát | Khả năng cao là | Hành động |
|---|---|---|
| Lag tăng đều ở mọi partition, consumer chưa đầy CPU | Chờ I/O downstream, hoặc thiếu consumer | Tối ưu xử lý, thêm consumer nếu còn partition |
| Lag chỉ ở 1-2 partition | Hot key, hoặc một message lỗi chặn | Xem key và log consumer, đừng tăng partition |
| Thêm consumer không giảm lag | Đã chạm trần partition | Song song trong consumer, share group, hoặc tăng partition |
| Rebalance lâu, hay dừng cả group | Giao thức eager cũ | Cooperative assignor hoặc `group.protocol=consumer` (4.0+) |
| Broker mới thêm không nhận tải | Partition không tự di chuyển | `kafka-reassign-partitions` |

## 9. Lỗi thường gặp

❌ **1 partition "cho chắc thứ tự".** Khoá vĩnh viễn throughput ở mức một consumer. ✅ Xác định thứ tự cần ở entity nào, dùng nhiều partition với key là entity đó.

❌ **1.000 partition vì sợ thiếu.** Trả chi phí cho năng lực không dùng, cộng dồn qua nhiều topic. ✅ Ước lượng theo mục 3.

❌ **Thấy lag là thêm pod.** Thói quen từ HTTP service; quá số partition thì pod mới chỉ ngồi chờ. ✅ Kiểm tra partition count và phân bố lag trước.

❌ **Tăng partition nóng trên topic cần thứ tự.** ✅ Coi là thay đổi breaking, làm theo mục 6.

## 10. Tình huống thực tế

**Tăng trưởng nhanh.** `clickstream.page-views` bắt đầu 12 partition, 5.000 message/s. Sáu tháng sau lên 40.000 message/s, đã chạy 12 consumer mà lag vẫn tăng. Team tạo `...v2` 48 partition, cutover như mục 6.

**Tenant lớn.** `orders.order.placed` key `tenant_id`, 24 partition; một tenant chiếm 70% traffic. Tăng lên 48 không giúp gì. Đổi key sang `orderId` vì nghiệp vụ chỉ cần thứ tự trong một order.

**Volume thấp, thứ tự chặt.** `payments.ledger.entry` 200 message/s, cần đúng thứ tự theo `accountId`. 6 partition, key `accountId` là đủ; không cần 1 partition.

## 11. Câu hỏi phỏng vấn

> [!question]- Chọn số partition cho topic mới thế nào?
> Đo throughput mục tiêu, throughput producer và consumer trên một partition, lấy `max(T/P, T/C)`, cộng tăng trưởng, đối chiếu số consumer muốn chạy. Nói thêm: tăng sau này đổi mapping key nên phải chừa biên từ đầu.

> [!question]- Vì sao thêm consumer không giảm lag?
> Đã đủ một consumer mỗi partition; hoặc lag do một hot partition hay một message lỗi; hoặc nghẽn ở downstream (DB) nên thêm consumer chỉ tăng tải lên DB.

> [!question]- Tăng partition thì dữ liệu cũ ra sao?
> Không di chuyển. Chỉ record mới hash theo số mới, nên một key có thể nằm ở hai partition và mất thứ tự trong giai đoạn chuyển.

> [!question]- Cần 100 consumer song song nhưng topic chỉ có 12 partition?
> Nếu không cần thứ tự: share group (4.2+) hoặc worker pool trong consumer. Nếu cần thứ tự theo key: worker pool chia theo key, hoặc topic mới nhiều partition hơn.

## Tham khảo

- [Apache Kafka: Design](https://kafka.apache.org/44/design/design/)
- [Apache Kafka: Consumer rebalance protocol](https://kafka.apache.org/44/operations/consumer-rebalance-protocol/)
- [Apache Kafka: Consumer configs](https://kafka.apache.org/44/configuration/consumer-configs/)

---

- ← Trước: [Topic design](01-topic-design.md)
- → Sau: [Key design](03-key-design.md)
