---
title: "Rebalance storms"
status: done
---

# Rebalance storms

> [!summary] Tóm tắt 30 giây
> - Storm = group rebalance **liên tục**, không ổn định lại được.
> - Nguyên nhân chính: xử lý vượt giới hạn thời gian, crash loop, deploy, autoscaler, session timeout quá chặt.
> - Giảm thiệt hại: **cooperative** hoặc **KIP-848**, **static membership**, autoscale có cooldown.
> - Tăng timeout mà không biết nguyên nhân chỉ giấu triệu chứng.

## Mục lục

- [Triệu chứng](#triệu-chứng)
- [Vòng lặp của storm](#vòng-lặp-của-storm)
- [Cái gì kích hoạt rebalance](#cái-gì-kích-hoạt-rebalance)
- [Eager, cooperative và KIP-848](#eager-cooperative-và-kip-848)
- [Cấu hình liên quan](#cấu-hình-liên-quan)
- [Workflow điều tra](#workflow-điều-tra)
- [Static membership](#static-membership)
- [NestJS và KafkaJS](#nestjs-và-kafkajs)
- [Hướng sửa](#hướng-sửa)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Ba tình huống](#ba-tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Triệu chứng

- Lag giật cục, xử lý dừng từng đợt.
- Log: rejoin, `Attempt to heartbeat failed since group is rebalancing`, KafkaJS
  `The group is rebalancing, so a rejoin is needed`.
- `--describe --state` thấy `PreparingRebalance`, `CompletingRebalance` (classic) hoặc `Assigning`,
  `Reconciling` (KIP-848).
- Xử lý trùng sau mỗi đợt. `CommitFailedException` ở Java.

## Vòng lặp của storm

```mermaid
flowchart TB
    A["Một member quá hạn"] --> B["Rebalance"]
    B --> C["Offset chưa commit bị xử lý lại, backlog lớn hơn"]
    C --> D{"Kịp trước hạn?"}
    D -->|Không| A
    D -->|Kịp| E["Ổn định"]
```

## Cái gì kích hoạt rebalance

| Sự kiện | Ghi chú |
|---|---|
| Member join | Scale up, deploy |
| Member leave chủ động | Tắt sạch |
| Quá `session.timeout.ms` không heartbeat | Process chết, mất mạng, GC pause **dài hơn session timeout** |
| Quá `max.poll.interval.ms` không poll | Java/librdkafka: xử lý quá lâu |
| Metadata đổi | Thêm partition, topic mới khớp regex |

Java client gửi heartbeat ở **thread riêng**, nên xử lý chậm không làm hết session, mà làm vượt
`max.poll.interval.ms`. GC pause ngắn hơn session timeout không gây rebalance.

## Eager, cooperative và KIP-848

| | Classic eager (`range`, `roundrobin`, `sticky`) | Classic cooperative | KIP-848 (`group.protocol=consumer`) |
|---|---|---|---|
| Khi rebalance | **Cả group** trả hết partition | Chỉ partition bị chuyển mới dừng | Chỉ partition bị chuyển, không rào chắn chung |
| Ai tính assignment | Client (leader của group) | Client | Broker |
| Sẵn sàng | Luôn có | 2.4 | GA từ **4.0**, client phải tự bật |

Mặc định Java là `[RangeAssignor, CooperativeStickyAssignor]`, và assignor **đầu tiên** được dùng, tức vẫn là
eager `range` (đã thấy `ASSIGNMENT-STRATEGY range` trên 3.8). KafkaJS dùng round robin kiểu eager và không hỗ trợ
KIP-848.

Chuyển sang KIP-848 (chưa chạy, container là 3.8):

```properties
group.protocol=consumer
# tuỳ chọn: uniform (mặc định) hoặc range
group.remote.assignor=uniform
```

Khi đó `session.timeout.ms`, `heartbeat.interval.ms`, `partition.assignment.strategy` phía client không dùng được,
thay bằng `group.consumer.session.timeout.ms` (45 giây) và `group.consumer.heartbeat.interval.ms` (5 giây) ở
broker. `max.poll.interval.ms` vẫn ở client.

## Cấu hình liên quan

| Config (classic, Java) | Mặc định | Quá thấp | Quá cao |
|---|---|---|---|
| `session.timeout.ms` | 45 giây | Rebalance giả khi mạng chập chờn | Phát hiện consumer chết chậm |
| `heartbeat.interval.ms` | 3 giây | Tốn request | Ít cơ hội trước khi hết session, giữ ≤ 1/3 |
| `max.poll.interval.ms` | 5 phút | Xử lý nặng bị đá | Consumer treo giữ partition lâu |
| `max.poll.records` | 500 | Nhiều round-trip | Một vòng quá lâu |

Điều kiện an toàn: `max.poll.records × thời gian xử lý xấu nhất mỗi record < max.poll.interval.ms`.
Ví dụ 500 × 700 ms = 350 giây > 300 giây → storm.

KafkaJS: `sessionTimeout` 30 giây, `heartbeatInterval` 3 giây, `rebalanceTimeout` 60 giây, không có
`max.poll.interval.ms`.

## Workflow điều tra

1. Đếm tần suất: `rebalance-rate-per-hour`, `last-rebalance-seconds-ago`, hoặc log.
2. Tìm **kích hoạt đầu tiên**. Log client thường nói rõ lý do:
   `consumer poll timeout has expired` (vượt poll interval), `Member ... has failed` (hết session).
3. Xem membership đổi thế nào:

```bash
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group billing --state
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group billing --members --verbose
```

```text
GROUP        ... ASSIGNMENT-STRATEGY  STATE   #MEMBERS
ops-members  ... range                Stable  3
```

4. Đối chiếu thời gian: deploy, autoscaler event, pod restart (OOMKilled, liveness probe), GC log.
5. Đo thời gian xử lý batch dài nhất, không phải trung bình.

> [!tip] Reset offset đòi group rỗng
> Trong lúc group đang `Stable`, `--reset-offsets --execute` bị từ chối:
> `Assignments can only be reset if the group ... is inactive`.

## Static membership

Đặt `group.instance.id` **ổn định và duy nhất** cho mỗi instance (ví dụ tên pod của StatefulSet):

```properties
group.instance.id=billing-0
session.timeout.ms=120000
```

Member tĩnh tắt đi không gửi LeaveGroup: group giữ nguyên assignment cho tới khi hết session timeout, quay lại
kịp thì nhận lại đúng partition cũ, không rebalance.

Đã thử trên 3.8: sau khi tắt console consumer, group dùng `group.instance.id` vẫn `Stable` với 1 member, còn
group thường thành `Empty` ngay.

Đánh đổi: trong khoảng chờ đó partition của nó **không ai xử lý**. Hai instance trùng id thì một bị từ chối
(`FencedInstanceIdException`). KafkaJS không hỗ trợ static membership.

## NestJS và KafkaJS

Với KafkaJS, handler lâu hơn `sessionTimeout` mà không heartbeat sẽ bị loại:

```ts
@EventPattern('reports.requested')
async handle(@Payload() job: ReportJob, @Ctx() ctx: KafkaContext): Promise<void> {
  const heartbeat = ctx.getHeartbeat()
  for (const chunk of splitIntoChunks(job)) {
    await this.reports.build(chunk)   // mỗi chunk phải ngắn hơn sessionTimeout
    await heartbeat()
  }
}
```

(`ReportService`, `splitIntoChunks` là của ứng dụng. Đoạn này chưa chạy.)

Việc kéo dài hàng phút nên tách khỏi consumer (ghi job vào DB rồi worker làm), hoặc dùng `pause()`/`resume()`.

Tắt sạch để member rời group ngay:

```ts
const app = await NestFactory.create(AppModule)
app.connectMicroservice(kafkaOptions)
app.enableShutdownHooks()
await app.startAllMicroservices()
```

## Hướng sửa

| Nguyên nhân | Sửa |
|---|---|
| Xử lý quá lâu | Giảm `max.poll.records`, tối ưu, timeout cho lời gọi ngoài, rồi mới tăng interval |
| Deploy | Static membership (Java/librdkafka), cooperative hoặc KIP-848, rolling từng ít một |
| Session quá chặt | Tăng vừa phải sau khi xác nhận mạng/tải |
| Autoscaler | Cooldown, cửa sổ vài phút, `maxReplicas` ≤ số partition |
| Crash loop | Sửa lỗi, đưa poison message sang DLQ |
| GC/OOM | Giảm tải mỗi instance, chỉnh memory limit |
| Event loop bị chặn (Node) | Chuyển việc CPU sang worker thread |

## Lỗi thường gặp

- ❌ Đặt `session.timeout.ms` thật cao cho yên. ✅ Phát hiện consumer chết sẽ rất chậm.
- ❌ Autoscale theo lag tức thời.
- ❌ Restart cả fleet cùng lúc. ✅ Rolling.
- ❌ Thêm bước gọi API vào handler mà không đo lại thời gian batch.
- ❌ "Rebalance rẻ." ✅ Với eager, cả group đứng, cộng dồn rất nhiều.

## Ba tình huống

1. **Canary deploy** nhiều lần trong một giờ, eager assignor: lag giật cục. Static membership + cooperative.
2. **Autoscaler 30 giây** theo lag dao động tự nhiên: thêm bớt liên tục. Cửa sổ 5 phút và cooldown.
3. **Enrichment mới** làm thời gian xử lý gấp 3, vượt `max.poll.interval.ms`: giảm `max.poll.records`, đặt
   timeout cho API, gọi song song có giới hạn.

## Câu hỏi phỏng vấn

> [!question]- Group liên tục rebalance, điều tra thế nào?
> Tìm trigger đầu tiên trong log (poll hay session), đo thời gian batch xấu nhất, đối chiếu deploy/autoscaler/
> restart, rồi sửa đúng nguyên nhân.

> [!question]- Static membership giải quyết gì, giá phải trả?
> Restart ngắn không gây rebalance. Đổi lại partition của member đó đứng tới khi nó quay lại hoặc hết session.

> [!question]- KIP-848 khác classic ở đâu?
> Assignment tính ở broker, chuyển dần từng partition, không có rào chắn đồng bộ cả group. Client phải bật
> `group.protocol=consumer`.

## Tham khảo

- [Kafka — Consumer rebalance protocol](https://kafka.apache.org/44/operations/consumer-rebalance-protocol/)
- [Kafka — Consumer configs](https://kafka.apache.org/44/configuration/consumer-configs/)
- [Rebalancing internals](../02-core-internals/04-rebalancing.md)

---

[← Slow producer / consumer](04-slow-producer-slow-consumer.md) ·
[Schema và serialization →](06-schema-and-serialization-errors.md)
