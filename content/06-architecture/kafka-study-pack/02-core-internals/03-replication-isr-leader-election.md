---
title: "Replication, ISR và leader election"
status: done
---

# Replication, ISR và leader election

> [!summary] Tóm tắt 30 giây
> - Mỗi partition có một **leader** và các **follower**. Follower tự fetch từ leader.
> - **ISR** là tập replica đang theo kịp. Nó co giãn theo thời gian, không cố định bằng replication factor.
> - **Controller quorum KRaft** phát hiện broker chết và chọn leader mới. ZooKeeper đã bị gỡ từ Kafka 4.0.
> - `acks=all` + `min.insync.replicas=2` + RF 3: mất một broker vẫn ghi được và không mất dữ liệu đã ack.
> - **ELR** (mặc định bật trên cluster mới từ 4.1) nhớ thêm những replica ngoài ISR vẫn đủ dữ liệu để làm leader an toàn.
> - Replication **không phải backup**: xoá nhầm cũng được sao chép.

## Mục lục

- [1. Khái niệm](#1-khái-niệm)
- [2. ISR co giãn thế nào](#2-isr-co-giãn-thế-nào)
- [3. High watermark và min.insync.replicas](#3-high-watermark-và-mininsyncreplicas)
- [4. KRaft: ai quyết định leader](#4-kraft-ai-quyết-định-leader)
- [5. Leader election](#5-leader-election)
- [6. ELR: Eligible Leader Replicas](#6-elr-eligible-leader-replicas)
- [7. Unclean leader election](#7-unclean-leader-election)
- [8. Leader epoch](#8-leader-epoch)
- [9. Cấu hình](#9-cấu-hình)
- [10. Tự kiểm chứng](#10-tự-kiểm-chứng)
- [11. Failure mode và cách debug](#11-failure-mode-và-cách-debug)
- [12. Lỗi thường gặp](#12-lỗi-thường-gặp)
- [13. Mini scenario](#13-mini-scenario)
- [14. Câu hỏi phỏng vấn](#14-câu-hỏi-phỏng-vấn)

## 1. Khái niệm

| Thuật ngữ | Nghĩa |
|---|---|
| **Replica** | Một bản sao của partition trên một broker |
| **Replication factor (RF)** | Số replica được khai báo |
| **Leader** | Replica nhận mọi ghi (và mặc định cả đọc) |
| **Follower** | Replica sao chép bằng cách gửi Fetch tới leader |
| **ISR** | In-Sync Replicas: leader và các follower đang theo kịp |
| **LEO / HW** | Offset kế tiếp sẽ ghi / mốc mọi replica trong ISR đã có |

```mermaid
flowchart LR
    subgraph ISR["ISR"]
        L["Broker 1: leader, LEO 100"]
        F1["Broker 2: follower, LEO 100"]
    end
    F2["Broker 3: follower, LEO 40, ngoài ISR"]
    F1 -- "fetch" --> L
    F2 -- "fetch, đang đuổi" --> L
```

RF bằng 3 nhưng lúc này chỉ có **2** bản sao đáng tin để failover.

Mô hình ISR khác quorum đa số: với `f+1` replica, Kafka chịu được `f` replica hỏng mà không mất dữ liệu đã commit, còn bỏ phiếu đa số cần `2f+1`. Đổi lại, ghi phải chờ replica **chậm nhất** trong ISR.

## 2. ISR co giãn thế nào

Follower bị loại khỏi ISR khi trong `replica.lag.time.max.ms` (mặc định **30 giây**) nó không gửi fetch, hoặc không lần nào đuổi kịp LEO của leader. Kafka đo bằng **thời gian**, không đo bằng số message.

Nguyên nhân thường gặp: đĩa hoặc CPU của broker quá tải, mạng giữa các zone chậm, GC pause dài, broker vừa khởi động lại đang đuổi dữ liệu, một đợt ghi lớn vượt băng thông replication.

Khi đuổi kịp, follower được thêm lại. ISR thay đổi được leader gửi lên controller và ghi vào metadata log.

> [!note]
> ISR nhỏ chưa làm mất dữ liệu. Nó làm mỏng **vùng đệm an toàn**: nếu leader chết lúc này thì còn ít lựa chọn, và nếu ISR dưới `min.insync.replicas` thì ngừng ghi.

## 3. High watermark và min.insync.replicas

| `acks` | `min.insync.replicas` | ISR hiện tại | Kết quả |
|---|---|---|---|
| `all` | 2 | 3 | Ghi được, chờ cả 3 |
| `all` | 2 | 2 | Ghi được, chờ 2 |
| `all` | 2 | 1 | Từ chối: `NOT_ENOUGH_REPLICAS` |
| `all` | 1 | 1 | Ghi được, độ bền thực tế như `acks=1` |
| `1` | 2 | 1 | **Ghi được**: kiểm tra này chỉ áp dụng cho `acks=all` |

`min.insync.replicas` mặc định là **1**, nên phải tự đặt. Từ Kafka 4.0 (khi ELR bật), HW cũng không tiến khi ISR nhỏ hơn `min.insync.replicas`, kể cả với record ghi bằng `acks=1`: consumer chưa thấy chúng cho tới khi ISR đủ lại.

| RF | `min.insync.replicas` | Mất 1 broker | Mất 2 broker |
|---|---|---|---|
| 3 | 1 | Ghi được | Ghi được, rủi ro cao |
| 3 | 2 | **Ghi được, an toàn** | Ngừng ghi, vẫn đọc được |
| 3 | 3 | Ngừng ghi | Ngừng ghi |

## 4. KRaft: ai quyết định leader

Từ 4.0, metadata của cluster nằm trong một **metadata log** (`__cluster_metadata`) được một nhóm **controller** nhân bản bằng Raft. Một controller là **active**, các controller còn lại theo sát log và thay thế ngay khi cần. Broker tải metadata bằng cách đọc log này.

| Việc | Chi tiết |
|---|---|
| Phát hiện broker chết | Broker gửi heartbeat tới controller. Quá `broker.session.timeout.ms` (mặc định 9 giây) thì bị **fence** |
| Số controller | 3 chịu được 1 hỏng, 5 chịu được 2 |
| Vai trò node | `process.roles=broker`, `controller`, hoặc cả hai. Chế độ gộp không khuyến nghị cho môi trường quan trọng |
| Xem trạng thái | `kafka-metadata-quorum --bootstrap-server ... describe --status` |

## 5. Leader election

Xảy ra khi broker giữ leader chết hoặc bị fence, khi shutdown có kế hoạch, khi reassign partition, và khi cân bằng về **preferred leader** (`auto.leader.rebalance.enable`, mặc định bật).

```mermaid
sequenceDiagram
    participant B1 as Broker 1 leader
    participant C as Active controller
    participant B2 as Broker 2 follower trong ISR
    participant P as Producer
    B1--xC: mất heartbeat
    C->>C: fence broker 1, chọn broker 2, tăng leader epoch
    C-->>B2: metadata mới, bạn là leader
    P->>B1: Produce thất bại
    P->>B2: refresh metadata rồi gửi lại
```

- Partition **không phục vụ được** trong khoảng từ lúc broker chết tới lúc leader mới nhận việc: chủ yếu là thời gian phát hiện.
- **Controlled shutdown** (dừng broker đúng cách) chuyển leader trước khi tắt nên gián đoạn rất ngắn. `kill -9` thì phải chờ timeout.
- Rolling restart: chờ **hết under-replicated partition** rồi mới restart broker kế tiếp.

## 6. ELR: Eligible Leader Replicas

Vấn đề cũ: ISR co lại còn một replica, rồi replica đó chết và **mất dữ liệu trên đĩa**. Các replica khác bị coi là không đủ điều kiện, dù chúng vẫn có mọi record đã commit (vì khi ISR dưới `min.insync.replicas`, HW không tiến thêm).

ELR (KIP-966 phần 1) ghi lại các replica ngoài ISR **chắc chắn còn đủ dữ liệu tới HW**. Thứ tự chọn leader:

1. Một replica trong ISR.
2. Nếu ISR rỗng: một replica trong ELR không bị fence.
3. Cuối cùng: last known leader nếu nó không bị fence.

| Phiên bản | ELR |
|---|---|
| 4.0 | Có, mặc định tắt |
| 4.1 trở lên | Bật mặc định trên cluster **mới**. Cluster nâng cấp bật bằng `eligible.leader.replicas.version=1` |

Khi ELR bật, `min.insync.replicas` được quản lý ở **cấp cluster** (cấu hình riêng theo từng broker bị gỡ), cấp topic vẫn đặt được. Đổi giá trị này sẽ xoá trạng thái ELR tương ứng.

## 7. Unclean leader election

Khi không còn replica đủ điều kiện nào sống:

| `unclean.leader.election.enable` | Hành vi | Đổi lấy |
|---|---|---|
| `false` (mặc định) | Partition offline cho tới khi replica đủ điều kiện quay lại | Downtime, không mất dữ liệu |
| `true` | Replica bất kỳ còn sống làm leader | Chạy tiếp, **mất vĩnh viễn** record nó chưa có. Offset có thể bị dùng lại cho record khác |

Quyết định này theo từng topic và phải chốt **trước** sự cố. Thanh toán: `false`. Metrics: `true` có thể hợp lý. Lúc sự cố có thể bầu thủ công, cũng chấp nhận mất dữ liệu:

```bash
kafka-leader-election --bootstrap-server localhost:9092 --election-type unclean --topic metrics --partition 0
```

## 8. Leader epoch

Mỗi lần đổi leader, **leader epoch** tăng. Follower dùng epoch để biết phải cắt (truncate) log của mình tại đâu cho khớp leader mới, thay vì cắt theo HW (cách cũ có thể làm mất hoặc lệch dữ liệu). Client dùng epoch để nhận ra metadata cũ. Leader cũ "sống lại" với epoch thấp bị từ chối.

## 9. Cấu hình

| Config | Mặc định | Quyết định | Đặt sai thì |
|---|---|---|---|
| `default.replication.factor` | `1` | RF cho topic tự tạo | RF 1: mất broker là mất partition |
| `min.insync.replicas` | `1` | Ngưỡng ghi với `acks=all` | 1: không có bảo đảm. Bằng RF: một broker restart là ngừng ghi |
| `replica.lag.time.max.ms` | `30000` | Khi nào loại khỏi ISR | Thấp: ISR nhấp nháy. Cao: ghi `acks=all` chờ follower chết lâu |
| `unclean.leader.election.enable` | `false` | Availability hay không mất dữ liệu | `true` cho dữ liệu quan trọng |
| `broker.rack` | trống | Rải replica qua rack hoặc zone | Trống: ba replica có thể chung một zone |
| `num.replica.fetchers` | `1` | Số thread fetch mỗi broker nguồn | Thấp với nhiều partition: follower tụt lại |

## 10. Tự kiểm chứng

Một broker không tạo được failover thật, nhưng kiểm tra được điều sau (đã chạy trên `cp-kafka:7.8.7`):

```bash
kafka-topics --bootstrap-server localhost:9092 --create --topic demo.isr \
  --partitions 1 --replication-factor 1 --config min.insync.replicas=2
echo y | kafka-console-producer --bootstrap-server localhost:9092 --topic demo.isr --request-required-acks -1
kafka-get-offsets --bootstrap-server localhost:9092 --topic demo.isr
# offset tăng: ghi THÀNH CÔNG
```

> [!warning] `min.insync.replicas` lớn hơn RF không chặn ghi
> Ngưỡng có hiệu lực không vượt quá số replica của partition. Topic RF 1 đặt `min.insync.replicas=2` vẫn ghi được (trên 3.8), dù `--under-min-isr-partitions` vẫn liệt kê nó. Đừng dựa vào config này để phát hiện topic có RF quá thấp.

`kafka-topics --describe` từ 3.8 đã in các cột ELR:

```text
Topic: demo  Partition: 0  Leader: 1  Replicas: 1  Isr: 1  Elr:   LastKnownElr:
```

Lệnh giám sát trên cluster nhiều broker:

```bash
kafka-topics --bootstrap-server localhost:9092 --describe --under-replicated-partitions
kafka-topics --bootstrap-server localhost:9092 --describe --under-min-isr-partitions
kafka-topics --bootstrap-server localhost:9092 --describe --unavailable-partitions
```

## 11. Failure mode và cách debug

| Triệu chứng | Nghĩa | Hướng xử lý |
|---|---|---|
| `UnderReplicatedPartitions > 0` kéo dài | Follower không theo kịp | Đĩa, CPU, mạng của broker đó |
| ISR co giãn liên tục (`IsrShrinksPerSec`) | Broker chập chờn hoặc GC | Log broker, GC log |
| `NOT_ENOUGH_REPLICAS` | ISR dưới ngưỡng | Khôi phục broker, đừng hạ `min.insync.replicas` khi đang hoảng |
| `OfflinePartitionsCount > 0` | Không có leader | Khôi phục broker giữ replica, chỉ unclean khi đã chấp nhận mất |
| Leader dồn về vài broker sau restart | Chưa cân bằng preferred leader | `kafka-leader-election --election-type preferred` |

## 12. Lỗi thường gặp

❌ Nhìn RF 3 và nghĩ luôn có 3 bản sao. ✅ Giám sát ISR và under-replicated partitions.

❌ Coi replication là backup. Xoá topic, ghi dữ liệu sai, retention quá ngắn đều lan tới mọi replica. ✅ Cần sao lưu riêng hoặc cluster thứ hai có kiểm soát (MirrorMaker 2 cũng sao chép dữ liệu sai, nên kết hợp retention dài hoặc export).

❌ Hạ `min.insync.replicas` xuống 1 lúc sự cố rồi quên trả lại. ✅ Ghi vào runbook, đặt cảnh báo cho giá trị này.

❌ Dùng 2 controller "cho tiết kiệm". ✅ 2 controller không chịu được lỗi nào: dùng 3 hoặc 5.

## 13. Mini scenario

**Follower tụt.** Một job dọn file trên broker 3 chiếm hết I/O. Sau hơn 30 giây, các replica trên broker 3 rời ISR, dashboard báo under-replicated dù không broker nào chết. Ghi vẫn chạy vì ISR còn 2.

**Broker chết đột ngột.** Broker 1 đang làm leader 200 partition bị hỏng phần cứng. Sau khoảng thời gian phát hiện (cỡ `broker.session.timeout.ms`), controller bầu leader mới cho cả 200. Producer retry và không mất gì nhờ `acks=all`.

**Cấu hình thiếu.** Team đặt `acks=all` nhưng để `min.insync.replicas=1`. Mạng giữa các zone suy giảm, ISR nhiều partition còn mỗi leader, hệ thống vẫn ghi bình thường. Một leader hỏng đĩa: mất các record chưa replicate, dù producer đã nhận thành công.

## 14. Câu hỏi phỏng vấn

> [!question]- `acks=all` có đảm bảo không mất dữ liệu?
> Chỉ tới mức ISR tại thời điểm ghi. Cần `min.insync.replicas` từ 2, unclean election tắt, replica ở các rack khác nhau. Vẫn không chống được xoá nhầm hay mất đồng thời mọi bản sao.

> [!question]- Vì sao Kafka dùng ISR thay vì quorum đa số?
> Chịu cùng số lỗi với ít bản sao hơn (`f+1` thay vì `2f+1`), tiết kiệm đĩa và băng thông cho dữ liệu lớn. Trả giá bằng độ trễ phụ thuộc replica chậm nhất, được giới hạn nhờ loại nó khỏi ISR. Metadata thì KRaft vẫn dùng quorum đa số.

> [!question]- ELR giải quyết gì?
> Trường hợp ISR co còn một replica rồi replica đó mất dữ liệu. ELR cho phép chọn một replica ngoài ISR nhưng chắc chắn còn đủ mọi record đã commit, không cần unclean election.

> [!question]- Mất bao lâu để failover?
> Chủ yếu là thời gian phát hiện. Shutdown có kế hoạch chuyển leader trước nên gần như không thấy. Crash thì chờ broker bị fence, cộng thời gian client refresh metadata và retry.

## Tham khảo

- [Kafka design: replication](https://kafka.apache.org/44/design/design/)
- [Eligible Leader Replicas](https://kafka.apache.org/44/operations/eligible-leader-replicas/)
- [KRaft operations](https://kafka.apache.org/44/operations/kraft/)
- [Broker configs](https://kafka.apache.org/44/configuration/broker-configs/)

---

Bài trước: [Read path](02-read-path.md) · Bài sau: [Rebalancing](04-rebalancing.md)
