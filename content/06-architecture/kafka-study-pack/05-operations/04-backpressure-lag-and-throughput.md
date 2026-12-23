---
title: "Backpressure, lag và throughput"
status: done
---

# Backpressure, lag và throughput

> [!summary] Tóm tắt 30 giây
> - Lag là khoảng cách giữa "đã ghi" và "đã commit". Nó nói **có** khoảng cách, không nói **vì sao**.
> - Kafka không để consumer chậm làm chậm producer: phần chênh lệch nằm lại trong log, **tới khi retention xoá**.
> - Backpressure có thật ở hai chỗ: **producer** (buffer đầy, `send()` bị chặn, quota) và **trong chính consumer**
>   (phải tự `pause()` khi hàng đợi nội bộ đầy).
> - Thời gian xả lag = `lag / (tốc độ xử lý − tốc độ ghi)`.

## Mục lục

- [Lag là gì và không phải là gì](#lag-là-gì-và-không-phải-là-gì)
- [Backpressure lan truyền thế nào](#backpressure-lan-truyền-thế-nào)
- [Ba điểm nút thắt](#ba-điểm-nút-thắt)
- [Toán của lag](#toán-của-lag)
- [Throughput và latency](#throughput-và-latency)
- [Cấu hình producer](#cấu-hình-producer)
- [Cấu hình consumer](#cấu-hình-consumer)
- [Backpressure trong NestJS](#backpressure-trong-nestjs)
- [Triệu chứng và nhóm nguyên nhân](#triệu-chứng-và-nhóm-nguyên-nhân)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Bốn tình huống](#bốn-tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Lag là gì và không phải là gì

- ✅ `log end offset − committed offset`, theo từng partition, tại một thời điểm.
- ❌ Không phải bằng chứng consumer có bug: chỉ cần ghi nhanh hơn xử lý trong một lúc là có lag.
- ❌ Không phải con số có ý nghĩa cố định: 10.000 đang giảm là bình thường, 1.000 đang tăng mãi là vấn đề.
- ❌ Không phải độ trễ thời gian: còn tuỳ tốc độ xử lý mỗi record.

| | Lag theo record | Lag theo thời gian |
|---|---|---|
| Đo gì | Số record chưa commit | Record đang chờ đã "cũ" bao lâu |
| Cách đo | Trừ hai offset | Đọc timestamp của record tại committed offset |
| Dễ đánh lừa khi | Message size và tốc độ xử lý khác nhau | Producer đặt timestamp lạ (`CreateTime` cũ khi replay) |
| Dùng cho | Cảnh báo sơ bộ | SLO thật |

## Backpressure lan truyền thế nào

```mermaid
flowchart LR
    P["Producer"] -->|"acks"| B["Broker log"]
    B -->|"consumer tự fetch"| C["Consumer"]
    C --> D["Downstream DB hoặc API"]
    D -.->|"chậm"| C
    C -.->|"poll chậm lại, lag tăng"| B
    B -.->|"broker quá tải hoặc quota"| P
```

- Consumer **kéo** (pull), nên downstream chậm chỉ làm consumer kéo chậm lại. Producer không biết gì.
- Giới hạn của "bộ đệm" này là **retention**. Lag vượt quá retention thì record bị xoá trước khi đọc, consumer
  nhảy theo `auto.offset.reset` → **mất dữ liệu thật**. Với retention 7 ngày (mặc định), alert cần kêu từ rất sớm.
- Broker chậm (disk, ISR) thì producer chịu: ack lâu hơn, batch dồn lại, đầy `buffer.memory` (32 MB) thì `send()`
  bị chặn tối đa `max.block.ms` (60 giây) rồi ném lỗi. Sau `delivery.timeout.ms` (120 giây) record bị coi là gửi
  thất bại.

## Ba điểm nút thắt

| Điểm | Dấu hiệu | Ai bị ảnh hưởng |
|---|---|---|
| Producer → broker | `request-latency-avg`, `bufferpool-wait-ratio` tăng | Mọi producer tới broker đó |
| Broker → consumer (fetch) | `fetch-latency-avg` tăng, `poll-idle-ratio` cao mà vẫn lag | Consumer đọc từ broker đó |
| Fetch → xử lý | `poll-idle-ratio` gần 0, `time-between-poll` cao | Riêng group đó. **Phổ biến nhất** |

## Toán của lag

```ts
/** Thời gian để xả hết lag, giây. Infinity nếu consumer không nhanh hơn producer. */
export const drainSeconds = (lag: number, consumeRps: number, produceRps: number) =>
  consumeRps > produceRps ? lag / (consumeRps - produceRps) : Infinity

drainSeconds(100_000, 1200, 1000) // 500
drainSeconds(100_000, 900, 1000)  // Infinity
```

Concurrency cần thiết (định luật Little): `tốc độ ghi × thời gian xử lý mỗi record`. 2.000 record/s × 80 ms =
**160** record phải được xử lý đồng thời. Một luồng tuần tự chỉ đạt 12,5 record/s. Muốn đạt bằng consumer tuần tự
thì cần ≥160 partition. Cách khác: ghi theo batch, hoặc xử lý song song theo key trong một partition.

## Throughput và latency

Phần lớn kỹ thuật tăng throughput là **gom lô**, và gom lô nghĩa là chờ. Nhưng quan hệ không một chiều: khi tải
cao, gom lô giảm số request nên giảm hàng đợi và **giảm cả latency**.

Đo thật trên một broker Kafka 3.8 trong container (200.000 record 200 byte, `acks=all`, đẩy tối đa). Con số chỉ
để minh hoạ xu hướng, không dùng để sizing:

| Cấu hình | MB/s | Latency trung bình | p99 |
|---|---|---|---|
| `linger.ms=0` | 26,9 | 83 ms | 162 ms |
| `linger.ms=5` | 28,6 | 10 ms | 69 ms |
| `linger.ms=20`, `batch.size=65536` | 36,5 | 5 ms | 27 ms |
| như trên + `lz4` | 31,3 | 11 ms | 40 ms |
| như trên + `zstd` | 19,7 | 10 ms | 35 ms |
| như trên + `gzip` | 13,8 | 9 ms | 28 ms |

Đọc bảng này: `linger.ms=0` không đồng nghĩa latency thấp nhất khi đang bão hoà. Compression ở đây **giảm**
throughput vì CPU là nút thắt còn mạng là loopback. Trên mạng thật, payload JSON nén tốt, kết quả thường đảo
ngược. Phải đo với dữ liệu của mình.

Khi throughput ổn nhưng p99 xấu: (1) batching quá tay cho use case cần phản hồi nhanh, (2) request queue trên
broker dài ra, (3) GC pause hoặc disk I/O theo chu kỳ.

## Cấu hình producer

| Config (mặc định 4.4) | Tăng lên thì | Sai thì |
|---|---|---|
| `linger.ms` (5) | Batch đầy hơn | Thêm độ trễ vô ích khi tải thấp |
| `batch.size` (16384) | Ít request hơn | Tốn memory (cấp theo partition) |
| `compression.type` (none) | Ít network và disk | Tốn CPU, nén kém nếu batch nhỏ |
| `acks` (all) | — | Hạ xuống 1 để "nhanh" là đổi bằng rủi ro mất dữ liệu |
| `buffer.memory` (32 MB) | Chịu burst lâu hơn | Che vấn đề rồi vẫn đầy |
| `max.in.flight.requests.per.connection` (5) | Pipeline nhiều hơn | > 5 không dùng được idempotence |

## Cấu hình consumer

| Config (mặc định Java) | Vai trò | Ghi chú |
|---|---|---|
| `fetch.min.bytes` (1) | Broker chờ đủ byte mới trả | Tăng → ít request, trễ hơn khi ít traffic |
| `fetch.max.wait.ms` (500) | Trần thời gian chờ ở trên | |
| `max.partition.fetch.bytes` (1 MB), `fetch.max.bytes` (50 MB) | Lượng dữ liệu mỗi fetch | Message lớn làm ít record mỗi lượt |
| `max.poll.records` (500) | Số record mỗi `poll()` | Chỉ cắt từ buffer đã fetch, không đổi kích thước request |
| `max.poll.interval.ms` (300.000) | Trần giữa hai `poll()` | Vượt là bị rời group → rebalance |

Hai bảng này là của Java client. KafkaJS **không có** `max.poll.interval.ms` hay `max.poll.records`: nó dùng
`sessionTimeout` (30 giây) và `heartbeat()`, nên handler chậm hơn session timeout sẽ bị đá khỏi group.
confluent-kafka-javascript (librdkafka) có `max.poll.interval.ms`.

## Backpressure trong NestJS

❌ Không giới hạn, mất backpressure:

```ts
await consumer.run({
  eachMessage: async ({ message }) => {
    void this.slowService.handle(message) // trả về ngay: consumer kéo tiếp vô hạn
  },                                       // và offset được coi là xong dù chưa xử lý
})
```

✅ Ghi theo batch và chỉ đánh dấu offset sau khi ghi xong (KafkaJS, chưa chạy thử):

```ts
await consumer.run({
  eachBatchAutoResolve: false,
  partitionsConsumedConcurrently: 3,
  eachBatch: async ({ batch, resolveOffset, commitOffsetsIfNecessary, heartbeat, isRunning, isStale }) => {
    for (let i = 0; i < batch.messages.length; i += 100) {
      if (!isRunning() || isStale()) break
      const chunk = batch.messages.slice(i, i + 100)
      await this.orders.upsertMany(chunk.map((m) => JSON.parse(m.value!.toString())))
      resolveOffset(chunk[chunk.length - 1].offset)
      await heartbeat()
      await commitOffsetsIfNecessary()
    }
  },
})
```

Khi downstream đang lỗi hoặc trả 429, dùng `pause()` thay vì retry dồn dập:

```ts
eachMessage: async ({ topic, message, pause }) => {
  try {
    await this.paymentApi.charge(message)
  } catch (error) {
    if (error instanceof RateLimitedError) {
      const resume = pause()          // ngừng fetch topic-partition này
      setTimeout(resume, 30_000)
    }
    throw error                       // record này sẽ được đọc lại, không bị bỏ qua
  }
}
```

**Quota** là backpressure chủ động phía broker, chặn một client chiếm hết tài nguyên:

```bash
kafka-configs.sh --bootstrap-server localhost:9092 --alter --entity-type clients --entity-name batch-job \
  --add-config producer_byte_rate=1048576,consumer_byte_rate=2097152
```

Client vượt quota bị broker làm chậm (throttle), không bị lỗi.

## Triệu chứng và nhóm nguyên nhân

| Triệu chứng | Nhóm nguyên nhân | Kiểm tra |
|---|---|---|
| Lag tăng đều mọi partition | Xử lý hoặc downstream chậm bền vững | Thời gian xử lý, latency downstream |
| Lag chỉ ở 1–2 partition | Hot key, hoặc 1 record độc, hoặc 1 instance chậm | Offset có nhích không, partition nằm trên instance nào |
| Tăng vọt rồi giảm | Burst | Records-in, không cần hành động |
| Lag kèm rebalance | Vượt poll interval, deploy, crash | Log group, `time-between-poll-max` |
| Ngay sau deploy | Regression code hoặc đổi config | So thời gian xử lý trước/sau |
| Offset không nhích, record đầu lỗi mãi | Poison message | Retry/DLQ, xem [retry và DLQ](../03-design-and-architecture/07-retry-dlq-idempotency.md) |

Runbook đầy đủ: [high consumer lag](../06-troubleshooting/01-high-consumer-lag.md).

## Lỗi thường gặp

- ❌ Thấy lag là scale consumer. ✅ Xác định điểm nút thắt trước.
- ❌ Một ngưỡng record lag cho mọi topic. ✅ Ngưỡng theo thời gian, theo topic.
- ❌ Tối ưu mọi thứ cho throughput. ✅ Chốt SLO latency trước, đo p99.
- ❌ Fire-and-forget trong handler. ✅ `await`, giới hạn concurrency, chỉ resolve offset đã xong.
- ❌ Đo một con số "process time" gộp. ✅ Đo riêng thời gian chờ fetch, xử lý, downstream.

## Bốn tình huống

1. **DB chậm:** 2.000 record/s, mỗi lần ghi 80 ms. Code không bug nhưng lag tăng mãi. Sửa bằng batch insert hoặc
   tăng concurrency có kiểm soát.
2. **Burst:** campaign làm ghi tăng 15 lần trong 10 phút, lag 200 → 80.000 rồi về bình thường sau 20 phút. Đúng
   thiết kế.
3. **Skew:** một khách hàng chiếm 35% traffic, một trong 10 partition lag tăng mãi dù tổng "trông ổn". Xem
   [hot partitions](../06-troubleshooting/02-hot-partitions.md).
4. **Rebalance tự gây lag:** 500 record mỗi poll × 700 ms = 350 giây, vượt `max.poll.interval.ms` 300 giây.
   Consumer bị rời group, batch bị xử lý lại (duplicate), lag tăng thêm. Giảm `max.poll.records`, tăng interval,
   hoặc làm xử lý nhanh hơn.

## Câu hỏi phỏng vấn

> [!question]- Kafka có backpressure không?
> Không theo kiểu consumer chậm làm producer chậm: log tách hai phía, chênh lệch thành lag cho tới giới hạn
> retention. Có ở producer (buffer, `max.block.ms`, quota) và trong consumer (`pause`, giới hạn concurrency).

> [!question]- Lag 1 triệu record, bao lâu thì hết?
> `lag / (tốc độ xử lý − tốc độ ghi)`. Nếu hiệu số ≤ 0 thì không bao giờ.

> [!question]- Vì sao tăng `linger.ms` đôi khi lại giảm latency?
> Ít request hơn nên hàng đợi ở producer và broker ngắn hơn. Lúc tải thấp thì nó đúng là thêm trễ.

## Tham khảo

- [Kafka — Producer configs](https://kafka.apache.org/44/configuration/producer-configs/)
- [Kafka — Consumer configs](https://kafka.apache.org/44/configuration/consumer-configs/)
- [KafkaJS — Consuming](https://kafka.js.org/docs/consuming)

---

[← Monitoring](03-monitoring-and-alerting.md) · [Failures và recovery →](05-failures-and-recovery.md)
