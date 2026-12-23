---
title: "Failures và recovery"
status: done
---

# Failures và recovery

> [!summary] Tóm tắt 30 giây
> - Phần lớn lỗi broker **tự failover**, nhưng vẫn tốn ba thứ: gián đoạn ngắn, catch-up, và công điều tra.
> - Bộ cấu hình an toàn: `RF=3`, `min.insync.replicas=2`, `acks=all`, `unclean.leader.election.enable=false`.
> - Phân biệt **unavailability** (tạm thời), **perceived loss** (tưởng mất) và **data loss** (mất thật).
> - Disk đầy và controller mất quorum **không tự khỏi**.

## Mục lục

- [Leader failover](#leader-failover)
- [ISR, min ISR và ELR](#isr-min-isr-và-elr)
- [Bảng các loại sự cố](#bảng-các-loại-sự-cố)
- [Broker chết và quay lại](#broker-chết-và-quay-lại)
- [Disk đầy hoặc hỏng](#disk-đầy-hoặc-hỏng)
- [Controller quorum](#controller-quorum)
- [Network partition và mất AZ](#network-partition-và-mất-az)
- [Phía client](#phía-client)
- [Ba loại mất](#ba-loại-mất)
- [Khôi phục bằng replay](#khôi-phục-bằng-replay)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Bốn tình huống](#bốn-tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Leader failover

```mermaid
sequenceDiagram
    participant L as Leader (broker 1)
    participant F as Follower trong ISR (broker 2)
    participant Ctl as Controller quorum
    participant Cl as Client
    L--xCtl: ngừng heartbeat
    Note over Ctl: sau broker.session.timeout.ms (9 giây) broker bị fence
    Ctl->>F: chọn làm leader mới
    Cl->>L: request lỗi hoặc timeout
    Cl->>F: refresh metadata rồi retry
```

- Khi tắt **có kiểm soát** (`controlled.shutdown.enable=true`, mặc định), leader được chuyển đi trước khi broker
  tắt, gián đoạn chỉ cỡ mili giây. `kill -9` hoặc mất điện thì phải chờ phát hiện, cỡ giây.
- Client gặp `NOT_LEADER_OR_FOLLOWER` là lỗi retry được.

## ISR, min ISR và ELR

Cơ chế chi tiết ở [replication](../02-core-internals/03-replication-isr-leader-election.md). Phần vận hành:

- Follower không đuổi kịp đuôi log trong `replica.lag.time.max.ms` (30 giây) bị loại khỏi ISR.
- `acks=all` chờ **mọi** replica trong ISR. `min.insync.replicas` là số tối thiểu ISR phải có để chấp nhận ghi,
  nếu không producer nhận `NotEnoughReplicas`. Mặc định broker là **1**, hãy tự đặt 2 cho topic quan trọng.
- Giá trị hiệu dụng bị chặn bởi RF: `min(min.insync.replicas, RF)`.
- **ELR (Eligible Leader Replicas, KIP-966)**, có từ 4.0, bật mặc định cho cluster mới từ 4.1: controller nhớ
  replica đã ra khỏi ISR nhưng chắc chắn còn đủ dữ liệu đã commit, và được phép bầu chúng mà không mất dữ liệu.
  Khi bật ELR, high watermark không tiến nếu ISR nhỏ hơn min ISR (record `acks=1` cũng chưa đọc được), và
  `min.insync.replicas` phải đặt ở mức cluster hoặc topic, không đặt riêng từng broker.

```bash
kafka-configs.sh --bootstrap-server localhost:9092 --alter --entity-type topics --entity-name payments \
  --add-config min.insync.replicas=2
```

| RF=3, min ISR=2 | Broker còn | Ghi `acks=all` | Đọc |
|---|---|---|---|
| Bình thường | 3 | ✅ | ✅ |
| Mất 1 | 2 | ✅ | ✅ |
| Mất 2 | 1 | ❌ `NotEnoughReplicas` | ✅ (dữ liệu đã commit) |
| Mất 3 | 0 | ❌ offline | ❌ |

## Bảng các loại sự cố

| Sự cố | Tự phục hồi? | Rủi ro chính | Việc phải làm |
|---|---|---|---|
| Broker crash | Failover tự động | Gián đoạn ngắn, giảm redundancy | Tìm nguyên nhân, theo dõi catch-up |
| ISR shrink | Thường có | Giảm durability | Tìm disk/network/GC, dù đã tự khỏi |
| Disk đầy | **Không** | Log dir offline, broker ngừng phục vụ | Giải phóng hoặc mở rộng disk |
| Disk hỏng (JBOD) | Một phần | Partition trên disk đó offline | Thay disk, để replica dựng lại |
| Mất quorum controller | **Không** (khi mất đa số) | Không đổi được metadata, không bầu leader mới | Khôi phục đủ đa số |
| Network partition | Có khi mạng về | Broker bị fence, ISR co | Kiểm tra mạng, catch-up |
| Consumer crash | Rebalance | Xử lý lại từ offset đã commit | Idempotency |
| Connect task FAILED | **Không** tự restart task | Pipeline dừng | Restart task qua REST, xem [Connect](../04-ecosystem/01-kafka-connect.md) |
| Streams instance chết | Task chuyển chỗ | Phải dựng lại state từ changelog | Standby replica, xem [Streams](../04-ecosystem/03-kafka-streams.md) |

## Broker chết và quay lại

1. Controller bầu leader mới cho các partition mà broker đó làm leader.
2. Kafka **không tự tạo replica thay thế** ở broker khác. Partition cứ under-replicated cho tới khi broker quay
   lại hoặc bạn reassign. Broker chết lâu thì nên thay (giữ nguyên `node.id`, disk trống sẽ được đồng bộ lại).
3. Broker quay lại: truncate phần log lệch, fetch bù, vào lại ISR. Thời gian ≈
   `dữ liệu thiếu / (băng thông replication − tốc độ ghi)`.
4. Tắt đột ngột còn phải **log recovery** khi khởi động (metric `remainingLogsToRecover`). Tăng
   `num.recovery.threads.per.data.dir` để nhanh hơn.
5. Leader được trả về preferred replica bởi `auto.leader.rebalance.enable`.

Không restart broker thứ hai khi broker đầu chưa catch-up xong.

## Disk đầy hoặc hỏng

- Khi ghi log gặp lỗi I/O, broker đánh dấu **log dir offline**. Nếu mọi log dir offline, broker dừng.
- Cứu khẩn: mở rộng volume (an toàn nhất), hoặc giảm retention của topic lớn nhất khi broker còn sống:

```bash
kafka-configs.sh --bootstrap-server localhost:9092 --alter --entity-type topics --entity-name clickstream \
  --add-config retention.ms=3600000
```

  Xoá chỉ xảy ra theo chu kỳ (`log.retention.check.interval.ms`, 5 phút) và chỉ với segment đã đóng.
- ❌ **Không** `rm` file trong log dir bằng tay: dễ làm hỏng index, checkpoint, hoặc xoá nhầm metadata.
- Giảm retention là **xoá dữ liệu vĩnh viễn**: xác nhận consumer đã đọc và chủ topic đồng ý.

## Controller quorum

KRaft dùng Raft: 3 controller chịu mất 1, 5 chịu mất 2. Mất đa số thì data path của leader hiện tại có thể còn
chạy một lúc, nhưng không tạo topic, không bầu leader, không đổi ISR được. Theo dõi:

```bash
kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --status
kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --replication
```

Đặt controller ở 3 failure domain khác nhau.

## Network partition và mất AZ

- `broker.rack=<az>` để replica trải đều qua AZ.
- Với RF=3 trên 3 AZ và min ISR=2: mất 1 AZ vẫn ghi được.
- Cluster 2 AZ không có cách nào vừa chịu mất 1 AZ vừa giữ quorum đa số. Cần AZ thứ ba.
- Mất cả region: cần cluster thứ hai với **MirrorMaker 2** (bất đồng bộ, có thể mất phần chưa mirror và offset
  cần được dịch). MM1 đã bị xoá ở 4.0.

## Phía client

```ts
import { Kafka } from 'kafkajs'

const kafka = new Kafka({
  clientId: 'order-service',
  brokers: ['kafka-1:9092', 'kafka-2:9092', 'kafka-3:9092'], // nhiều bootstrap
  retry: { initialRetryTime: 300, retries: 10 },
})

export const producer = kafka.producer({
  idempotent: true,        // mặc định FALSE ở KafkaJS
  maxInFlightRequests: 5,
})
```

- Gửi thất bại hẳn thì **phải xử lý**: log, ghi outbox để gửi lại, hoặc trả lỗi cho caller. Xem
  [outbox](../03-design-and-architecture/08-kafka-for-microservices.md).
- Tắt app: `await consumer.disconnect()` (NestJS: `app.enableShutdownHooks()`) để rời group sạch và commit offset.

## Ba loại mất

| Loại | Dữ liệu còn không | Ví dụ |
|---|---|---|
| Unavailability | Còn | Đang bầu leader, partition offline tạm |
| Perceived loss | Còn trong log | Offset bị đẩy qua record chưa xử lý, consumer đang lag |
| Data loss | **Mất** | `acks=1` và leader chết, unclean election, hết retention, xoá topic, hỏng disk ở RF=1 |

Xác định đúng loại trước khi báo mức độ. Chẩn đoán chi tiết:
[message loss và duplicates](../06-troubleshooting/03-message-loss-duplicates.md).

`unclean.leader.election.enable` mặc định **false**: thà offline còn hơn mất dữ liệu. Quyết định chính sách này
**trước** sự cố. Khi chấp nhận mất dữ liệu để khôi phục:

```bash
kafka-leader-election.sh --bootstrap-server localhost:9092 \
  --election-type unclean --topic clickstream --partition 3
```

## Khôi phục bằng replay

Sau khi sửa bug xử lý, tua lại offset (group phải **không còn member nào**, nếu không lệnh bị từ chối):

```bash
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group billing --topic orders \
  --reset-offsets --to-datetime 2026-12-21T00:00:00.000 --dry-run
# xem kế hoạch xong mới thay --dry-run bằng --execute
```

Các kiểu khác: `--to-earliest`, `--to-offset`, `--shift-by -100`, `--by-duration PT1H`. Downstream phải
idempotent trước khi replay.

## Lỗi thường gặp

- ❌ "RF=3 nên không có tác động gì". ✅ Vẫn có gián đoạn ngắn và chi phí catch-up.
- ❌ Restart là xong. ✅ Tìm nguyên nhân gốc, restart còn tạo thêm catch-up.
- ❌ Đóng incident khi broker "xanh". ✅ Chờ under-replicated về 0 và lag về baseline.
- ❌ Bật unclean election toàn cluster cho "luôn sẵn sàng". ✅ Chỉ topic chấp nhận mất.

## Bốn tình huống

1. **Một broker chết** trong cluster 5, RF=3: leader chuyển sau vài giây, client retry. Khi broker về, nó catch-up
   trước khi vào ISR.
2. **ISR co 3 → 2** trong 15 phút do GC pause. Tự khỏi, nhưng nếu leader chết lúc đó và min ISR=1 thì ISR có thể
   chỉ còn một bản duy nhất của dữ liệu mới.
3. **Disk 98%** vì topic mới retention quá dài lên nhầm production. Giảm retention hoặc mở rộng volume, sau đó
   thêm quy trình review cấu hình topic và alert disk sớm.
4. **Consumer crash sau khi ghi DB, trước commit:** record được xử lý lại. Cần upsert theo khoá nghiệp vụ.

## Câu hỏi phỏng vấn

> [!question]- Một broker chết, điều gì tự động và điều gì phải kiểm tra?
> Tự động: bầu leader từ ISR/ELR, client refresh metadata. Phải kiểm tra: offline và under-min-ISR partition,
> nguyên nhân, tiến độ catch-up, phân bổ leader sau đó.

> [!question]- `acks=all` có đảm bảo không mất dữ liệu?
> Chỉ khi ISR đủ lớn: cần `min.insync.replicas ≥ 2`, RF=3, tắt unclean election. Và còn các đường mất khác như
> retention, xoá topic.

> [!question]- Vì sao chọn 3 controller chứ không 2 hay 4?
> Raft cần đa số. 2 node không chịu được mất node nào, 4 node chịu được 1 như 3 node.

## Tham khảo

- [Kafka — Eligible Leader Replicas](https://kafka.apache.org/44/operations/eligible-leader-replicas/)
- [Kafka — Basic operations](https://kafka.apache.org/44/operations/basic-kafka-operations/)
- [Kafka — Geo-replication](https://kafka.apache.org/44/operations/geo-replication-cross-cluster-data-mirroring/)

---

[← Backpressure](04-backpressure-lag-and-throughput.md) ·
[Security →](06-security-authentication-authorization-encryption.md)
