---
title: "Monitoring và alerting"
status: done
---

# Monitoring và alerting

> [!summary] Tóm tắt 30 giây
> - Theo dõi theo **4 tầng**: broker/controller, topic, partition, client.
> - Ba alert ưu tiên cao nhất: **offline partition**, **under-min-ISR partition**, **số active controller ≠ 1**.
> - Lag phải xem **theo partition**, kèm **xu hướng** và **lag theo thời gian**.
> - Dùng p99, không chỉ average. Request queue và idle percent là tín hiệu bão hoà sớm.

## Mục lục

- [Golden signals theo tầng](#golden-signals-theo-tầng)
- [Metric broker và controller](#metric-broker-và-controller)
- [Metric producer và consumer](#metric-producer-và-consumer)
- [Đọc lag cho đúng](#đọc-lag-cho-đúng)
- [Lag monitor bằng TypeScript](#lag-monitor-bằng-typescript)
- [Alert và bước điều tra](#alert-và-bước-điều-tra)
- [Kiểm tra nhanh bằng CLI](#kiểm-tra-nhanh-bằng-cli)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Ba tình huống](#ba-tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Golden signals theo tầng

| Tầng | Latency | Traffic | Errors | Saturation |
|---|---|---|---|---|
| Broker | `TotalTimeMs` của Produce/Fetch | Bytes in/out | Failed request rate | Idle %, request queue, disk |
| Topic | — | Bytes, messages in | Failed produce/fetch | Size on disk |
| Partition | — | Lệch giữa các partition | Under-replicated | Leader phân bổ lệch |
| Client | request/fetch latency, end-to-end | records/s | record error, DLQ | lag, buffer pool, poll idle |

Một metric đọc riêng gần như luôn gây hiểu lầm: lag tăng có thể do broker (disk chậm), partition (hot), hay
consumer (xử lý chậm).

Cách lấy: broker và client Java xuất metric qua **JMX**, thường đưa vào Prometheus bằng JMX exporter. librdkafka
(confluent-kafka-javascript) dùng statistics callback. KafkaJS phát instrumentation event.

## Metric broker và controller

| Metric (rút gọn MBean) | Bình thường | Ý nghĩa khi lệch |
|---|---|---|
| `KafkaController:OfflinePartitionsCount` | 0 | Partition không có leader: **đang gián đoạn** |
| `KafkaController:ActiveControllerCount` | tổng cả cluster = 1 | 0 hoặc > 1 đều nghiêm trọng |
| `ReplicaManager:UnderMinIsrPartitionCount` | 0 | Ghi `acks=all` vào đó đang lỗi |
| `ReplicaManager:AtMinIsrPartitionCount` | 0 | Mất thêm 1 replica nữa là ngừng ghi |
| `ReplicaManager:UnderReplicatedPartitions` | 0 | ISR < số replica: durability đang giảm |
| `ReplicaManager:IsrShrinksPerSec` / `IsrExpandsPerSec` | 0 trừ khi restart | Lặp lại = follower không ổn định |
| `ControllerStats:UncleanLeaderElectionsPerSec` | 0 | **Đã có thể mất dữ liệu** |
| `KafkaController:FencedBrokerCount` | 0 | Broker không còn heartbeat tới controller |
| `LogManager:OfflineLogDirectoryCount` | 0 | Disk hỏng |
| `KafkaRequestHandlerPool:RequestHandlerAvgIdlePercent` | > 0,3 | Thread xử lý request sắp bão hoà |
| `SocketServer:NetworkProcessorAvgIdlePercent` | > 0,3 | Network thread bão hoà |
| `RequestMetrics:TotalTimeMs` (p99) | theo baseline | Tách tiếp theo các thành phần bên dưới |
| `ReplicaManager:LeaderCount`, `PartitionCount` | khá đều | Phân bổ lệch |

`TotalTimeMs` chia thành từng đoạn, rất hữu ích để khoanh vùng:

| Đoạn cao | Nghĩa |
|---|---|
| `RequestQueueTimeMs` | Request chờ thread: broker quá tải |
| `LocalTimeMs` | Leader xử lý chậm: thường là disk |
| `RemoteTimeMs` | Produce `acks=all` chờ follower. Fetch chờ đủ `fetch.min.bytes` là bình thường |
| `ResponseQueueTimeMs`, `ResponseSendTimeMs` | Network thread hoặc client/mạng chậm |

## Metric producer và consumer

| Producer (`producer-metrics`) | Đọc thế nào |
|---|---|
| `request-latency-avg` | Thời gian broker trả lời |
| `record-queue-time-avg` | Thời gian batch nằm chờ trong producer |
| `batch-size-avg`, `records-per-request-avg` | Batch nhỏ = tốn round-trip |
| `compression-rate-avg` | Kích thước nén / gốc (1.0 = không nén) |
| `record-retry-rate`, `record-error-rate` | Lỗi tạm thời / lỗi hẳn |
| `bufferpool-wait-ratio`, `buffer-available-bytes` | Buffer đầy: `send()` bắt đầu bị chặn |
| `produce-throttle-time-avg` | Bị quota chặn |

| Consumer | Đọc thế nào |
|---|---|
| `records-lag-max` | Tính theo **vị trí fetch**, không phải offset đã commit |
| `time-between-poll-max` | Gần `max.poll.interval.ms` là sắp bị đá khỏi group |
| `poll-idle-ratio-avg` | Gần 1: đang rảnh chờ dữ liệu. Gần 0: bận xử lý |
| `fetch-latency-avg`, `fetch-throttle-time-avg` | Broker chậm hoặc bị quota |
| `rebalance-rate-per-hour`, `failed-rebalance-rate-per-hour`, `last-rebalance-seconds-ago` | Churn của group |

Vì `records-lag-max` đo phía client, **consumer chết thì metric biến mất**. Luôn có thêm một bộ đo lag từ bên
ngoài (đọc committed offset), ví dụ Kafka Lag Exporter, Burrow, kminion, hoặc script dưới đây.

## Đọc lag cho đúng

```text
lag = log end offset − committed offset   (tính theo từng partition)
```

- Tăng rồi **giảm dần về 0** sau burst: bình thường.
- **Tăng liên tục**: tốc độ xử lý thấp hơn tốc độ ghi một cách bền vững.
- 10.000 record lag với message 100 byte khác hẳn 100 KB. Nên có lag theo thời gian:
  `now − timestamp của record tại committed offset`.
- Tổng lag đẹp vẫn có thể giấu một partition đang tụt.
- Partition **chưa commit** lần nào không phải lag 0.
- Group ngừng commit và `LAG` đứng yên khi không còn ai ghi: alert thêm theo "group không còn member".
- Topic transactional hoặc compacted: offset có khoảng trống, lag là ước lượng.

## Lag monitor bằng TypeScript

Phần tính toán (đã chạy bằng Node):

```ts
export interface PartitionOffsets { partition: number; end: string; committed: string }

export function computeLag(rows: PartitionOffsets[]) {
  const perPartition = rows.map(({ partition, end, committed }) => ({
    partition,
    // -1 = group chưa commit partition này: không được coi là lag 0
    lag: committed === '-1' ? null : BigInt(end) - BigInt(committed),
  }))
  const known = perPartition.flatMap((p) => (p.lag === null ? [] : [p.lag]))
  const total = known.reduce((a, b) => a + b, 0n)
  const max = known.reduce((a, b) => (b > a ? b : a), 0n)
  return {
    perPartition,
    total,
    max,
    // 1.0 = đều tuyệt đối, càng lớn càng lệch
    skew: total === 0n ? 1 : (Number(max) * known.length) / Number(total),
  }
}
```

Phần lấy offset bằng Admin API kiểu KafkaJS (chưa chạy thử, repo không cài thư viện Kafka):

```ts
import { Injectable, Logger } from '@nestjs/common'
import { Interval } from '@nestjs/schedule'
import type { Admin } from 'kafkajs'
import { computeLag } from './lag'

@Injectable()
export class LagMonitor {
  private readonly logger = new Logger(LagMonitor.name)
  constructor(private readonly admin: Admin) {}   // đã connect() ở provider

  @Interval(30_000)
  async check(): Promise<void> {
    const groupId = 'billing'
    const topic = 'orders'
    const [ends, committed] = await Promise.all([
      this.admin.fetchTopicOffsets(topic),
      this.admin.fetchOffsets({ groupId, topics: [topic] }),
    ])
    const byPartition = new Map(committed[0].partitions.map((p) => [p.partition, p.offset]))
    const { total, max, skew } = computeLag(
      ends.map((e) => ({ partition: e.partition, end: e.high, committed: byPartition.get(e.partition) ?? '-1' })),
    )
    this.logger.log(JSON.stringify({ groupId, topic, total: String(total), max: String(max), skew }))
  }
}
```

Trong production nên xuất thành gauge Prometheus thay vì log.

## Alert và bước điều tra

| Alert | Mức | Điều tra tiếp |
|---|---|---|
| Offline partitions > 0 | Gọi ngay | Broker nào chết, log controller, [failures](05-failures-and-recovery.md) |
| Active controller ≠ 1 | Gọi ngay | `kafka-metadata-quorum describe --status` |
| Under-min-ISR > 0 | Gọi ngay | Broker follower, disk, network |
| Unclean election > 0 | Gọi ngay | Đối soát dữ liệu bị mất |
| Under-replicated > 0 kéo dài vài phút | Cao | GC, disk, network của follower |
| Disk > 75% / 85% | Cảnh báo / gọi | Tốc độ tăng, retention, [capacity](01-capacity-planning.md) |
| Lag theo thời gian vượt SLO, đang tăng | Cao | [High consumer lag](../06-troubleshooting/01-high-consumer-lag.md) |
| Idle percent < 0,3 | Cảnh báo | Request rate, TLS, nén lại |
| Rebalance liên tục | Cảnh báo | [Rebalance storms](../06-troubleshooting/05-rebalance-storms.md) |
| DLQ có record mới | Theo nghiệp vụ | Lỗi dữ liệu, schema |

Nguyên tắc: alert theo **triệu chứng người dùng và xu hướng**, có `for` vài phút để bỏ nhiễu, mỗi alert gắn
runbook. Alert không dẫn tới hành động nào thì bỏ.

## Kiểm tra nhanh bằng CLI

```bash
kafka-topics.sh --bootstrap-server localhost:9092 --describe --unavailable-partitions
kafka-topics.sh --bootstrap-server localhost:9092 --describe --under-min-isr-partitions
kafka-topics.sh --bootstrap-server localhost:9092 --describe --under-replicated-partitions
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group billing
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group billing --state
```

Ví dụ thật (3.8, một broker), lag dồn ở partition 3:

```text
GROUP        TOPIC       PARTITION  CURRENT-OFFSET  LOG-END-OFFSET  LAG
ops-billing  ops-orders  2          53              53              0
ops-billing  ops-orders  3          50              749             699
ops-billing  ops-orders  4          0               52              52
```

Image Confluent gọi lệnh không có đuôi `.sh`.

> [!note] Under-min-ISR khi RF < min.insync.replicas
> Lệnh `--under-min-isr-partitions` so với giá trị **cấu hình**, còn broker khi ghi dùng
> `min(min.insync.replicas, RF)`. Topic RF=1 đặt `min.insync.replicas=2` sẽ hiện trong danh sách nhưng ghi
> `acks=all` vẫn thành công (đã thử trên 3.8).

## Lỗi thường gặp

- ❌ Alert mọi metric → alert fatigue. ✅ Ít alert, phân mức, có runbook.
- ❌ Ngưỡng lag chung cho mọi topic. ✅ Ngưỡng theo SLO thời gian của từng topic.
- ❌ Chỉ average. ✅ p95/p99.
- ❌ Chỉ metric phía client. ✅ Thêm lag đo từ ngoài và synthetic check (produce/consume thử định kỳ).

## Ba tình huống

1. **Lag spike:** `order-processor` tăng 500 → 50.000 trong 5 phút, throughput ghi cùng lúc tăng 20 lần do
   campaign. 10 phút sau lag tự giảm: burst hợp lệ, không cần can thiệp.
2. **Under-replicated:** 5 partition under-replicated 10 phút. Một follower GC pause dài (heap thiếu), không theo
   kịp trong `replica.lag.time.max.ms` (30 giây). Cluster vẫn phục vụ nhưng durability đang giảm.
3. **Disk một broker:** 85% trong khi broker khác 50–60%. Broker này giữ nhiều partition nóng: reassign, không
   cần thêm broker.

## Câu hỏi phỏng vấn

> [!question]- Bạn thiết lập alerting cho cluster production thế nào?
> Phân tầng broker/topic/partition/client. Gọi ngay cho offline, under-min-ISR, controller. Lag theo SLO thời gian
> và xu hướng. Saturation sớm: idle percent, request queue, disk. Mỗi alert có hành động.

> [!question]- Under-replicated khác under-min-ISR và offline thế nào?
> Under-replicated: thiếu replica trong ISR nhưng vẫn ghi được. Under-min-ISR: `acks=all` bị từ chối.
> Offline: không có leader, không đọc ghi được.

> [!question]- Lag cao có luôn là sự cố không?
> Không. Xem xu hướng, traffic cùng thời điểm và phân bổ giữa partition.

## Tham khảo

- [Kafka — Monitoring](https://kafka.apache.org/44/operations/monitoring/)
- [KafkaJS — Admin client](https://kafka.js.org/docs/admin)

---

[← Scaling](02-scaling.md) · [Backpressure, lag, throughput →](04-backpressure-lag-and-throughput.md)
