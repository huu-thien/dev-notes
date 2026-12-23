---
title: "Slow producer / slow consumer"
status: done
---

# Slow producer / slow consumer

> [!summary] Tóm tắt 30 giây
> - Tách lớp: **client producer**, **broker**, **client consumer**, **downstream**, **mạng**.
> - Cả producer lẫn consumer cùng chậm → nghi broker hoặc mạng trước.
> - Producer: thời gian nằm trong hàng đợi hay chờ broker trả lời?
> - Consumer: thời gian chờ fetch hay xử lý?

## Mục lục

- [Triệu chứng](#triệu-chứng)
- [Một record đi qua đâu](#một-record-đi-qua-đâu)
- [Nhóm nguyên nhân](#nhóm-nguyên-nhân)
- [Workflow producer chậm](#workflow-producer-chậm)
- [Workflow consumer chậm](#workflow-consumer-chậm)
- [Cả hai cùng chậm](#cả-hai-cùng-chậm)
- [Lỗi NestJS làm producer chậm](#lỗi-nestjs-làm-producer-chậm)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Ba tình huống](#ba-tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Triệu chứng

- Producer: `send()` lâu hơn bình thường, throughput ghi giảm, lỗi `TimeoutException`, buffer đầy.
- Consumer: khoảng cách giữa các `poll()` dài ra, lag tăng dù traffic không đổi.
- Latency end-to-end tăng.

## Một record đi qua đâu

```mermaid
flowchart LR
    A["serialize"] --> B["chờ batch trong producer"]
    B --> C["mạng"]
    C --> D["broker: queue, ghi log, chờ follower"]
    D --> E["consumer fetch"]
    E --> F["xử lý và downstream"]
```

## Nhóm nguyên nhân

| Vị trí | Nguyên nhân | Dấu hiệu |
|---|---|---|
| Producer | Gửi từng record và `await` tuần tự | `records-per-request-avg` ≈ 1 |
| Producer | `linger.ms` quá cao khi tải thấp | `record-queue-time-avg` ≈ `linger.ms` |
| Producer | Compression nặng, serialize tốn CPU | CPU app cao |
| Producer | Buffer đầy | `bufferpool-wait-ratio` tăng |
| Broker | Quá tải CPU, disk, network | Request queue, idle percent thấp |
| Broker | `acks=all` chờ follower chậm | `RemoteTimeMs` cao, ISR co |
| Broker | Đọc dữ liệu cũ ngoài page cache | Disk read tăng, `LocalTimeMs` fetch cao |
| Cả hai | Quota | `*-throttle-time-avg` > 0 |
| Consumer | Xử lý từng record nặng | `poll-idle-ratio-avg` gần 0 |
| Consumer | Downstream chậm | Latency gọi DB/API |
| Consumer | Fetch nhỏ, commit đồng bộ từng record | Nhiều request, throughput thấp |
| Mạng | Xuyên region, message lớn | Latency cao đều, `fetch-latency` cao |

## Workflow producer chậm

1. `record-queue-time-avg` cao → nằm trong producer: batch, `linger.ms`, `max.in.flight`, buffer.
2. `request-latency-avg` cao → phía broker/mạng, xem `TotalTimeMs` và các thành phần
   ([monitoring](../05-operations/03-monitoring-and-alerting.md)).
3. Cả hai thấp mà `send()` vẫn chậm → serialize, event loop bị chặn, chờ metadata (`max.block.ms`), DNS/TLS
   handshake do tạo producer mới liên tục.
4. Tái hiện bằng công cụ chuẩn để loại code ứng dụng:

```bash
kafka-producer-perf-test.sh --topic perf --num-records 200000 --record-size 200 --throughput -1 \
  --producer-props bootstrap.servers=localhost:9092 acks=all linger.ms=20 batch.size=65536 \
  --print-metrics
```

Số đo thật trên một broker 3.8 (chỉ để thấy xu hướng): `linger.ms=0` 26,9 MB/s; `linger.ms=20` +
`batch.size=65536` 36,5 MB/s; thêm `gzip` còn 13,8 MB/s vì CPU thành nút thắt. Bảng đầy đủ ở
[backpressure](../05-operations/04-backpressure-lag-and-throughput.md). Từ 4.2 dùng `--command-property` thay
`--producer-props`.

`acks=all` chậm hơn `acks=1` là đánh đổi **có chủ đích**. Đừng hạ `acks` để chữa latency trước khi biết vì sao
follower chậm.

## Workflow consumer chậm

1. `poll-idle-ratio-avg` gần 1 → đang rảnh, chờ dữ liệu: xem broker, `fetch.min.bytes`, hoặc producer gửi ít.
2. Gần 0 → bận xử lý: đo riêng logic và downstream.
3. `time-between-poll-max` gần `max.poll.interval.ms` (300 giây) → sắp rebalance, xem
   [rebalance storms](05-rebalance-storms.md). KafkaJS thì so thời gian xử lý một record với `sessionTimeout`
   (30 giây).
4. Đo trần đọc của hạ tầng, tách khỏi code:

```bash
kafka-consumer-perf-test.sh --bootstrap-server localhost:9092 --topic perf --num-records 1000000
```

(3.8 dùng `--messages`.) Nếu công cụ đọc hàng trăm MB/s mà app chỉ vài MB/s thì nút thắt ở app.

## Cả hai cùng chậm

1. Offline, under-min-ISR, ISR shrink?
2. `RequestHandlerAvgIdlePercent`, request queue, disk util, network của broker.
3. Một broker hay tất cả? Một broker → hot partition hoặc disk của node đó.
4. Có reassignment, catch-up, hay job backfill đang chạy?
5. Broker khoẻ → mạng, DNS, load balancer giữa client và broker.

## Lỗi NestJS làm producer chậm

❌ Gửi tuần tự trong vòng lặp:

```ts
for (const order of orders) {
  await lastValueFrom(this.client.emit('orders.created', { key: order.id, value: order }))
}
```

Mỗi vòng chờ một round-trip: 1.000 record × 5 ms = 5 giây.

✅ Gửi một lô bằng producer của KafkaJS (chưa chạy):

```ts
await this.producer.send({
  topic: 'orders.created',
  messages: orders.map((o) => ({ key: o.id, value: JSON.stringify(o) })),
})
```

- Cùng key vẫn giữ thứ tự trong lô.
- Tạo producer **một lần** khi khởi động, không tạo mỗi request.
- Đừng làm việc CPU nặng đồng bộ (JSON khổng lồ, nén tự viết) trên event loop: nó chặn cả heartbeat của consumer
  trong cùng process.

Consumer: tăng `partitionsConsumedConcurrently` cho workload chờ I/O. Thứ tự trong từng partition vẫn giữ.

## Lỗi thường gặp

- ❌ Đổi 5 config cùng lúc. ✅ Đổi một, đo, giữ hoặc bỏ.
- ❌ Kết luận "consumer có bug" khi chưa đo downstream.
- ❌ "Compression luôn nhanh hơn." ✅ Tuỳ CPU, mạng, loại dữ liệu. `lz4` và `zstd` thường rẻ hơn `gzip`.
- ❌ "Producer chậm chắc do broker." ✅ Xem queue time trước.
- ❌ Tăng timeout cho hết lỗi. ✅ Timeout chỉ là chỗ triệu chứng lộ ra.

## Ba tình huống

1. **gzip:** bật để tiết kiệm mạng, throughput giảm, CPU tăng, dữ liệu nén kém. Đổi `lz4`, hoặc tắt.
2. **Mất index:** consumer chậm dần, code không đổi. Latency ghi DB gấp 10 vì migration xoá nhầm index. Khôi phục
   index.
3. **Noisy neighbor:** ghi và đọc cùng giảm, request queue tăng, một topic khác trên cùng broker tăng traffic đột
   biến. Đặt quota cho client đó, reassign partition
   ([scaling](../05-operations/02-scaling.md)).

## Câu hỏi phỏng vấn

> [!question]- Producer đột nhiên chậm, điều tra thế nào?
> Tách queue time và request latency. Queue time → cấu hình batch/buffer. Request latency → broker (queue, disk,
> follower) hoặc mạng, quota. Kiểm tra CPU và event loop của app.

> [!question]- Có nên đổi `acks=all` sang `acks=1` cho nhanh?
> Chỉ khi dữ liệu chấp nhận mất lúc leader chết, và idempotence sẽ phải tắt theo. Trước đó xem vì sao follower
> chậm.

> [!question]- Vì sao một handler đồng bộ nặng trong Node có thể gây rebalance?
> Nó chặn event loop nên heartbeat của KafkaJS không gửi được.

## Tham khảo

- [Kafka — Producer configs](https://kafka.apache.org/44/configuration/producer-configs/)
- [Kafka — Monitoring](https://kafka.apache.org/44/operations/monitoring/)
- [KafkaJS — Consuming](https://kafka.js.org/docs/consuming)

---

[← Message loss và duplicates](03-message-loss-duplicates.md) · [Rebalance storms →](05-rebalance-storms.md)
