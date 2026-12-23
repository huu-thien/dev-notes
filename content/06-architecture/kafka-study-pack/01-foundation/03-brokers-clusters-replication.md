---
title: "Broker, Cluster, Replication"
status: done
---

# Broker, Cluster, Replication

> [!summary] Tóm tắt 30 giây
> - **Broker** là một server Kafka. **Cluster** là nhiều broker, metadata do **KRaft controller** quản lý (ZooKeeper đã bị bỏ từ 4.0).
> - Mỗi partition có nhiều **replica** trên các broker khác nhau: một **leader**, còn lại là **follower**.
> - **ISR** là tập replica đang theo kịp leader. Cấu hình phổ biến cho dữ liệu quan trọng: `replication.factor=3`, `min.insync.replicas=2`, `acks=all`.
> - Replication chống lỗi **hạ tầng**. Nó **không** phải backup.

## Mục lục

- [1. Broker và cluster](#1-broker-và-cluster)
- [2. KRaft: ai quản lý metadata](#2-kraft-ai-quản-lý-metadata)
- [3. Replica, leader, follower](#3-replica-leader-follower)
- [4. ISR, high watermark và min.insync.replicas](#4-isr-high-watermark-và-mininsyncreplicas)
- [5. Khi một broker chết](#5-khi-một-broker-chết)
- [6. Replication không phải backup](#6-replication-không-phải-backup)
- [7. Cấu hình và quyết định](#7-cấu-hình-và-quyết-định)
- [8. Thử nghiệm bằng CLI](#8-thử-nghiệm-bằng-cli)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Broker và cluster

**Broker** là một tiến trình Kafka, lưu một phần dữ liệu (một số replica của một số partition) và phục vụ request đọc, ghi cho các partition đó. Không broker nào phải giữ toàn bộ dữ liệu.

**Cluster** là nhiều broker phối hợp, đem lại hai thứ một broker đơn lẻ không có:

- **Chịu lỗi**: một broker chết, broker khác giữ bản sao tiếp quản.
- **Mở rộng ngang**: partition được rải ra nhiều máy.

```mermaid
flowchart LR
    subgraph CQ["Controller quorum (KRaft)"]
        C1["Controller 1 (active)"]
        C2["Controller 2"]
        C3["Controller 3"]
    end
    subgraph BR["Brokers"]
        B1["Broker 1<br/>P0 leader, P1 follower, P2 follower"]
        B2["Broker 2<br/>P0 follower, P1 leader, P2 follower"]
        B3["Broker 3<br/>P0 follower, P1 follower, P2 leader"]
    end
    CQ -- "metadata" --> BR
```

- Leader của các partition được **rải đều**, nên cả 3 broker đều nhận ghi.
- Client kết nối tới bất kỳ broker nào trong `bootstrap.servers` để lấy metadata, rồi nói chuyện **trực tiếp** với leader của từng partition. Vì vậy `advertised.listeners` sai là client kết nối được bootstrap nhưng không gửi được dữ liệu.

## 2. KRaft: ai quản lý metadata

Metadata (topic, partition, leader, ISR, cấu hình) nằm trong một log Raft nội bộ `__cluster_metadata`, do một nhóm **controller** giữ.

| Điểm | ZooKeeper (đến 3.9) | KRaft (bắt buộc từ 4.0) |
|---|---|---|
| Hệ thống phải vận hành | Kafka và ZooKeeper | Chỉ Kafka |
| Nơi lưu metadata | ZooKeeper | Log metadata của Kafka |
| Failover controller | Controller mới phải nạp lại metadata | Controller dự bị đã có sẵn log |

Mỗi node có `process.roles` là `broker`, `controller` hoặc cả hai (combined). Combined tiện cho máy dev, **không khuyến nghị cho hệ quan trọng**. Controller nên là 3 hoặc 5 node: chịu được N node chết cần 2N + 1.

> [!note] Nâng cấp từ cluster ZooKeeper
> Phải chuyển sang KRaft trên một bản 3.x trước, rồi mới lên 4.x. Xem [Nâng cấp và tương thích](../05-operations/07-upgrades-and-compatibility.md).

## 3. Replica, leader, follower

| Khái niệm | Vai trò |
|---|---|
| **Replica** | Một bản sao của partition trên một broker (gồm cả leader) |
| **Leader** | Nhận mọi lệnh **ghi**, và mặc định phục vụ cả đọc |
| **Follower** | Chủ động **fetch** từ leader để sao chép, sẵn sàng làm leader |
| **Preferred leader** | Replica đầu tiên trong danh sách replica. Kafka định kỳ trả quyền leader về nó để cân bằng |

`replication.factor=3` nghĩa là tổng **3 bản**: 1 leader và 2 follower, mỗi bản trên một broker khác nhau. Không thể đặt RF lớn hơn số broker:

```text
InvalidReplicationFactorException: Unable to replicate the partition 3 time(s): The target
replication factor of 3 cannot be reached because only 1 broker(s) are registered.
```

**Đọc từ follower** (KIP-392, có từ 2.4) là tùy chọn, không bật mặc định: broker đặt `replica.selector.class=org.apache.kafka.common.replica.RackAwareReplicaSelector` và `broker.rack`, consumer đặt `client.rack`. Mục đích chính là giảm chi phí mạng liên vùng (cross-AZ), không phải tăng tốc ghi.

`broker.rack` cũng làm Kafka rải replica qua các rack hoặc AZ, để mất một AZ không mất hết bản sao.

## 4. ISR, high watermark và min.insync.replicas

**ISR** (in-sync replicas) gồm leader và các follower chưa bị tụt quá `replica.lag.time.max.ms` (mặc định 30 giây). Follower chậm hoặc chết bị loại khỏi ISR, theo kịp lại thì được thêm vào.

**High watermark (HW)** là offset mà mọi replica trong ISR đã có. Consumer chỉ đọc được tới HW: dữ liệu chưa đủ bản sao thì không ai thấy.

```mermaid
sequenceDiagram
    participant P as Producer
    participant L as Leader
    participant F1 as Follower 1
    participant F2 as Follower 2
    P->>L: produce (acks=all)
    L->>L: append vào log
    F1->>L: fetch
    L-->>F1: record mới
    F2->>L: fetch
    L-->>F2: record mới
    F1->>L: fetch tiếp (báo đã có)
    F2->>L: fetch tiếp (báo đã có)
    L->>L: tăng high watermark
    L-->>P: ack
```

`acks=all` là chờ **mọi replica trong ISR**, không phải mọi replica được gán. Nếu ISR co lại chỉ còn leader, `all` chỉ còn là một bản. `min.insync.replicas` chặn tình huống đó: ISR nhỏ hơn ngưỡng thì ghi `acks=all` bị từ chối.

| RF=3, `min.insync.replicas=2` | Ghi `acks=all` | Đọc |
|---|---|---|
| 3 replica trong ISR | Được | Được |
| 2 | Được | Được |
| 1 | Từ chối (`NotEnoughReplicasException`) | Được dữ liệu đã commit |
| 0 (không còn leader) | Không | Không |

> [!warning] RF nhỏ hơn min.insync.replicas
> Đã thử trên broker 3.8: topic RF=1 với `min.insync.replicas=2` **vẫn nhận** ghi `acks=all`, vì ngưỡng hiệu lực là `min(min.insync.replicas, replication.factor)`. Trong khi đó `kafka-topics --describe --under-min-isr-partitions` vẫn liệt kê partition này. Đừng dựa vào `min.insync.replicas` để "ép" một topic RF thấp phải an toàn: hãy kiểm tra RF.

**Eligible Leader Replicas (ELR)** (KIP-966, có từ 4.0, bật sẵn cho cluster mới từ 4.1): controller nhớ thêm những replica đã rời ISR nhưng chắc chắn còn đủ dữ liệu đã commit, để bầu chúng khi ISR rỗng mà không mất dữ liệu. Khi ELR bật, `min.insync.replicas` được quản lý ở mức cluster (hoặc topic), không đặt riêng cho từng broker nữa.

## 5. Khi một broker chết

```mermaid
sequenceDiagram
    participant B1 as Broker 1 (leader P0)
    participant C as Active controller
    participant B2 as Broker 2 (ISR)
    participant P as Producer
    B1-xC: ngừng gửi heartbeat
    C->>C: hết session, fence broker 1
    C->>B2: bạn là leader mới của P0
    P->>B1: produce (metadata cũ)
    P->>P: lỗi, làm mới metadata và retry
    P->>B2: produce
```

- Có một khoảng ngắn partition không ghi được. Producer tự retry trong giới hạn `delivery.timeout.ms`.
- Leader mới được chọn từ ISR (rồi tới ELR), nên record đã ack với `acks=all` không mất.
- Record mới chỉ ghi ở leader cũ (`acks=1` hoặc `0`) có thể **mất**.

**Unclean leader election** (`unclean.leader.election.enable`, mặc định `false`): khi không còn replica đủ tiêu chuẩn, cho phép bầu replica tụt hậu để có lại availability, đổi lấy **mất dữ liệu**. Giữ `false` cho dữ liệu quan trọng.

## 6. Replication không phải backup

| Mục tiêu | Ý nghĩa | Replication đáp ứng? |
|---|---|---|
| **Durability** | Ghi đã xác nhận không mất khi hỏng máy | ✅ Nếu `acks` và ISR đúng |
| **Availability** | Vẫn đọc ghi khi một số broker chết | ✅ Nhờ bầu leader mới |
| **Backup** | Quay lại trạng thái trước một sự cố logic | ❌ Lệnh xóa, dữ liệu sai cũng được sao chép ngay |

Xóa nhầm topic, bug ghi rác, ghi tombstone sai trên topic compacted: cả 3 replica cùng "đúng" một cái sai. Cần phương án riêng: sink dữ liệu sang object storage, giữ được nguồn để phát lại, hoặc sao chép sang cluster khác bằng MirrorMaker 2 (bản sao này cũng lan truyền lỗi ghi, nên chủ yếu chống mất cả cluster hoặc region).

**Tiered storage** (GA từ 3.9) đẩy segment cũ sang object storage để giữ lâu và rẻ hơn. Nó kéo dài retention, không thay cho backup: xóa topic là mất cả dữ liệu remote.

## 7. Cấu hình và quyết định

| Config | Mặc định | Ở đâu | Cấu hình sai thì |
|---|---|---|---|
| `default.replication.factor` | `1` | Broker | Topic tạo tự động không có bản sao |
| `min.insync.replicas` | `1` | Topic/cluster | `1`: `acks=all` có thể chỉ còn 1 bản. Bằng RF: chết 1 broker là ngừng ghi |
| `replica.lag.time.max.ms` | `30000` | Broker | Quá thấp: ISR co giãn liên tục |
| `unclean.leader.election.enable` | `false` | Topic/broker | `true`: mất dữ liệu âm thầm khi failover |
| `auto.create.topics.enable` | `true` | Broker | Gõ sai tên topic sinh ra topic rác với RF mặc định. Nên tắt ở production |

| Tình huống | RF | `min.insync.replicas` |
|---|---|---|
| Máy dev một broker | 1 | 1 |
| Log, metric mất một ít cũng được | 2 hoặc 3 | 1 |
| Đơn hàng, thanh toán | 3 | 2 |
| Cần chịu mất hẳn một AZ lẫn đang bảo trì một broker | 4 hoặc hơn, rải theo rack | 2 |

**Trade-off:** mỗi replica thêm vào nhân dung lượng đĩa và lưu lượng sao chép, làm tăng latency ghi `acks=all` (chờ follower chậm nhất trong ISR).

## 8. Thử nghiệm bằng CLI

```bash
# Trên image apache/kafka, các lệnh là /opt/kafka/bin/*.sh
kafka-topics.sh --bootstrap-server localhost:9092 --create \
  --topic payments --partitions 3 --replication-factor 3 \
  --config min.insync.replicas=2

kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic payments
# Đọc các cột: Leader, Replicas, Isr, Elr

# Partition đang thiếu bản sao (nên rỗng)
kafka-topics.sh --bootstrap-server localhost:9092 --describe --under-replicated-partitions

# Trạng thái controller quorum
kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --status
```

Với cluster 3 broker, hãy tắt một broker rồi chạy lại `--describe`: `Leader` đổi, `Isr` còn 2. Bật lại thì `Isr` về 3.

## 9. Lỗi thường gặp

| ❌ Hiểu hoặc làm sai | ✅ Thực tế, cách sửa |
|---|---|
| "Có replication là có backup" | Chỉ chống lỗi hạ tầng. Cần phương án khôi phục riêng |
| "Thêm broker thì mọi topic nhanh hơn" | Partition cũ **không tự chuyển** sang broker mới. Phải chạy `kafka-reassign-partitions` hoặc công cụ như Cruise Control |
| "Topic 1 partition cũng được lợi từ 10 broker" | Ghi và đọc vẫn dồn vào một leader |
| "Follower mặc định chia tải đọc" | Mặc định đọc từ leader. Đọc từ follower phải cấu hình |
| Đặt `min.insync.replicas = replication.factor` | Bảo trì một broker là ngừng ghi. Dùng RF − 1 |
| Cả 3 replica trong một rack | Đặt `broker.rack` |

## 10. Tình huống thực tế

**Broker hỏng đĩa.** 3 broker, topic `payment-events` RF=3, `min.insync.replicas=2`. Broker giữ leader của partition 0 chết. Controller bầu follower trong ISR, producer retry vài giây, không mất record đã ack. ISR còn 2: vẫn ghi được, nhưng chết thêm một broker là ngừng ghi. Cảnh báo `UnderReplicatedPartitions` phải được xử lý sớm.

**Ghi nhầm hàng loạt.** Một script gửi tombstone sai key vào topic compacted. Sau vài phút cả 3 bản đều đã compaction. Không có cách "quay lại một giờ trước" bằng replication. Khôi phục được nhờ database nguồn và phát lại event.

**Thêm broker không thấy nhanh hơn.** Tăng từ 3 lên 8 broker, topic `audit-log` 1 partition giữ nguyên throughput, 5 broker mới gần như rỗng cho tới khi reassign và tăng partition.

## 11. Câu hỏi phỏng vấn

> [!question]- `replication.factor=3`, `min.insync.replicas=2`, `acks=all` chịu được gì?
> Một broker chết: vẫn đọc ghi, không mất dữ liệu đã ack. Hai broker chết: còn đọc được nếu bản còn lại là leader hợp lệ, nhưng không ghi được.

> [!question]- ISR khác tập replica thế nào?
> Replica là danh sách được gán, cố định cho tới khi reassign. ISR là tập con đang theo kịp, co giãn liên tục. `acks=all` chờ ISR.

> [!question]- Vì sao consumer không đọc được record leader vừa ghi?
> Vì chưa dưới high watermark: follower trong ISR chưa có. Nhờ vậy consumer không đọc phải record có thể biến mất sau failover.

> [!question]- KRaft giải quyết vấn đề gì?
> Bỏ phụ thuộc ZooKeeper, metadata là một log Raft do controller quản lý, failover controller nhanh hơn và cluster chứa được nhiều partition hơn.

## Tham khảo

- [Design: Replication](https://kafka.apache.org/44/design/design/)
- [KRaft operations](https://kafka.apache.org/44/operations/kraft/)
- [Eligible Leader Replicas](https://kafka.apache.org/44/operations/eligible-leader-replicas/)
- [Broker configs](https://kafka.apache.org/44/configuration/broker-configs/)
- Trước đó: [Topic, Partition, Offset](02-topics-partitions-offsets.md)
- Tiếp theo: [Producer](04-producers.md)
- Đào sâu: [Replication, ISR, bầu leader](../02-core-internals/03-replication-isr-leader-election.md)
