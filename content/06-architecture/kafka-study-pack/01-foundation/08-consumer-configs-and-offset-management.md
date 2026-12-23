---
title: "Cấu hình consumer và quản lý offset"
status: done
---

# Cấu hình consumer và quản lý offset

> [!summary] Tóm tắt 30 giây
> - Ba quyết định lớn: `group.id`, cách **commit**, và `auto.offset.reset`.
> - `auto.offset.reset` chỉ có tác dụng khi group **không có** committed offset hợp lệ. Mặc định `latest`.
> - `max.poll.interval.ms` bắt ứng dụng kẹt, `session.timeout.ms` bắt tiến trình chết.
> - Đọc dữ liệu từ transactional producer: đặt `isolation.level=read_committed`.

## Mục lục

- [1. Bảng tổng hợp](#1-bảng-tổng-hợp)
- [2. Các loại offset](#2-các-loại-offset)
- [3. Auto commit và commit tay](#3-auto-commit-và-commit-tay)
- [4. auto.offset.reset](#4-autooffsetreset)
- [5. Thời gian xử lý và timeout](#5-thời-gian-xử-lý-và-timeout)
- [6. Fetch](#6-fetch)
- [7. isolation.level](#7-isolationlevel)
- [8. Reset offset có chủ đích](#8-reset-offset-có-chủ-đích)
- [9. Chẩn đoán](#9-chẩn-đoán)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Bảng tổng hợp

Mặc định của Java client 4.4.

| Config | Mặc định | Quyết định | Cấu hình sai thì |
|---|---|---|---|
| `group.id` | (không có) | Thuộc nhóm xử lý nào | Trùng giữa hai ứng dụng: mỗi bên mất một phần dữ liệu |
| `group.protocol` | `classic` | Cách rebalance | |
| `enable.auto.commit` | `true` | Commit định kỳ | Mất dữ liệu khi xử lý bất đồng bộ |
| `auto.commit.interval.ms` | `5000` | Chu kỳ commit | Dài: xử lý lại nhiều khi crash |
| `auto.offset.reset` | `latest` | Bắt đầu từ đâu khi chưa có offset | `latest` bỏ qua dữ liệu cũ mà không báo lỗi |
| `max.poll.records` | `500` | Số record mỗi `poll` | Lớn và xử lý chậm: rebalance lặp |
| `max.poll.interval.ms` | `300000` | Khoảng tối đa giữa hai `poll` | Quá cao: consumer treo lâu mới bị phát hiện |
| `session.timeout.ms` | `45000` | Mất heartbeat bao lâu là chết (classic) | Thấp: rebalance giả do GC pause |
| `heartbeat.interval.ms` | `3000` | Nhịp heartbeat (classic) | Nên không quá 1/3 session timeout |
| `fetch.min.bytes` | `1` | Broker chờ đủ bao nhiêu dữ liệu | Cao: thêm độ trễ khi traffic thưa |
| `fetch.max.wait.ms` | `500` | Chờ tối đa | |
| `fetch.max.bytes` | 50 MiB | Cỡ một lần fetch | |
| `max.partition.fetch.bytes` | 1 MiB | Cỡ mỗi partition | Nhiều partition: tốn bộ nhớ |
| `isolation.level` | `read_uncommitted` | Có thấy dữ liệu transaction chưa commit | Đọc phải dữ liệu bị abort |
| `group.instance.id` | (không) | Static membership | Trùng ID: instance cũ bị đẩy ra |
| `client.rack` | rỗng | Đọc từ replica gần | |

## 2. Các loại offset

```text
partition:  [log start] ......... [committed] ... [position] ..... [high watermark] [log end]
```

| Offset | Nằm ở đâu | Ý nghĩa |
|---|---|---|
| **Log start** | Broker | Record cũ nhất còn giữ |
| **Committed** | `__consumer_offsets` | Record kế tiếp group cần đọc, sống qua restart |
| **Position** | Bộ nhớ consumer | Record sẽ fetch tiếp |
| **High watermark** | Broker | Giới hạn đọc được |
| **Log end** | Broker | Offset của record ghi tiếp theo |

`lag = high watermark − committed`. Khoảng `position − committed` là phần sẽ **xử lý lại** nếu crash.

Ví dụ: committed = 5 nghĩa là record 0 đến 4 đã xong, restart đọc **từ 5** (không phải 6).

## 3. Auto commit và commit tay

Auto commit chấp nhận được khi: xử lý đồng bộ trong vòng poll, hiểu rõ hành vi client đang dùng, và trùng hay sót lẻ tẻ không gây hại (gom log, metric). Vì sao mỗi client khác nhau, xem [Consumer](05-consumers.md#5-commit-không-có-nghĩa-là-xử-lý-xong).

| Cách commit (Java) | Hành vi | Dùng khi |
|---|---|---|
| `commitSync()` | Chặn tới khi broker xác nhận, tự retry lỗi tạm thời | Mặc định sau mỗi lô. Lần commit cuối trước khi đóng, và trong `onPartitionsRevoked` |
| `commitAsync()` | Không chặn, không tự retry (để offset cũ không đè offset mới) | Throughput cao, kết hợp `commitSync()` khi đóng |
| `commitSync(Map)` | Commit offset cụ thể | Commit giữa chừng một lô lớn. Nhớ dùng `lastOffset + 1` |

Commit có thể lỗi vì consumer đã bị loại khỏi group (`CommitFailedException`): partition đã thuộc người khác, record sẽ được xử lý lại. Đây là lý do idempotency là bắt buộc, không phải tùy chọn.

## 4. auto.offset.reset

Áp dụng khi group mới, khi offset đã hết hạn (group rỗng quá `offsets.retention.minutes`), hoặc khi offset đã commit nằm ngoài dữ liệu còn lại.

| Giá trị | Hành vi | Rủi ro |
|---|---|---|
| `latest` | Chỉ record mới | Bỏ sót dữ liệu cũ, và record ghi vào partition mới thêm trước khi consumer nhận nó |
| `earliest` | Từ log start | Backlog khổng lồ, xử lý lại side effect cũ |
| `none` | Ném lỗi | Phải tự xử lý, an toàn khi muốn phát hiện bất thường |
| `by_duration:PT1H` | Từ 1 giờ trước (có từ 4.0, KIP-1106) | Chưa chạy (broker kiểm chứng 3.8) |

Đã thử: topic có sẵn 3 record, group mới **không** cờ gì đọc được **0** record, group mới với `--from-beginning` đọc được **3**.

```bash
# latest (mặc định của console consumer): không thấy dữ liệu cũ
kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic orders --group late --timeout-ms 8000
# earliest
kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic orders --group early --from-beginning
```

`--from-beginning` cũng chỉ có tác dụng khi group chưa có offset.

## 5. Thời gian xử lý và timeout

```text
thời gian một lô ≈ số record mỗi poll × thời gian mỗi record
yêu cầu: thời gian một lô nhỏ hơn rõ rệt max.poll.interval.ms
```

500 record × 800 ms = 400 giây > 300 giây → consumer bị loại. Cách sửa theo thứ tự nên thử: xử lý nhanh hơn (ghi DB theo lô), giảm `max.poll.records`, rồi mới tăng `max.poll.interval.ms`.

| | `session.timeout.ms` | `max.poll.interval.ms` |
|---|---|---|
| Phát hiện | Tiến trình chết, mất mạng, GC pause dài | Ứng dụng kẹt trong xử lý |
| Ai gửi tín hiệu | Luồng heartbeat nền | Lời gọi `poll()` |
| Tăng nó giúp khi | Mạng chập chờn | Xử lý chậm chính đáng |

Với `group.protocol=consumer`, `session.timeout.ms` và `heartbeat.interval.ms` phía client không dùng được: broker quyết định (`group.consumer.session.timeout.ms=45000`, `group.consumer.heartbeat.interval.ms=5000`).

**KafkaJS (NestJS)** không có `max.poll.interval.ms`: handler chạy lâu hơn `sessionTimeout` (30 giây) mà không gọi `heartbeat()` là bị loại.

```ts
@EventPattern('report-requested')
async handle(@Payload() job: ReportJob, @Ctx() ctx: KafkaContext) {
  const heartbeat = ctx.getHeartbeat();
  for (const chunk of job.chunks) {
    await this.reports.build(chunk);
    await heartbeat(); // báo còn sống giữa các bước dài
  }
}
```

## 6. Fetch

Broker trả response khi đủ `fetch.min.bytes` hoặc hết `fetch.max.wait.ms`. Tăng `fetch.min.bytes` giảm số request (đỡ tải broker), thêm tối đa 500 ms độ trễ khi traffic thưa. Các giới hạn byte là **mềm**: record đầu tiên lớn hơn giới hạn vẫn được trả để consumer không kẹt.

`max.poll.records` không đổi lượng fetch qua mạng, chỉ đổi số record mỗi `poll()` trả cho ứng dụng.

## 7. isolation.level

| Giá trị | Đọc tới | Thấy gì |
|---|---|---|
| `read_uncommitted` | High watermark | Mọi record, kể cả của transaction đang mở hoặc đã abort |
| `read_committed` | **LSO** (last stable offset) | Record không thuộc transaction, và record của transaction đã commit |

- Broker chỉ trả dữ liệu tới LSO, client lọc bỏ record của transaction bị abort.
- Một transaction treo làm LSO đứng yên: consumer `read_committed` thấy lag tăng dù vẫn khỏe. Nó được hủy sau `transaction.timeout.ms` (60 giây).
- Commit và abort marker chiếm offset, nên offset có "lỗ hổng". Đã thử ghi 5 record trong một transaction: log end offset là **6**.

## 8. Reset offset có chủ đích

Dùng để xử lý lại sau khi sửa bug, hoặc bỏ qua dữ liệu hỏng. Phải dừng hết consumer của group.

```bash
B="--bootstrap-server localhost:9092"
kafka-consumer-groups.sh $B --group billing --topic orders \
  --reset-offsets --to-earliest --dry-run          # xem trước
kafka-consumer-groups.sh $B --group billing --topic orders \
  --reset-offsets --to-datetime 2026-12-20T00:00:00.000 --execute
kafka-consumer-groups.sh $B --group billing --topic orders:2 \
  --reset-offsets --shift-by 1 --execute           # bỏ qua 1 record ở partition 2
```

Trước khi reset: xử lý có idempotent không? Có gửi email hay gọi thanh toán lại không?

## 9. Chẩn đoán

| Nghi ngờ | Kiểm tra |
|---|---|
| Consumer mới thiếu dữ liệu cũ | `auto.offset.reset`, `group.id` có bị đổi |
| Tự dưng đọc lại từ đầu | Offset hết hạn sau khi group dừng lâu, hoặc đổi `group.id` |
| Rebalance lặp | Thời gian một lô so với `max.poll.interval.ms` |
| Lag tăng nhưng consumer rảnh | Transaction treo (`kafka-transactions.sh ... find-hanging`) |
| Đọc phải dữ liệu lẽ ra đã hủy | Thiếu `read_committed` |

## 10. Lỗi thường gặp

| ❌ Sai | ✅ Cách đúng |
|---|---|
| Tăng `session.timeout.ms` để chữa rebalance do xử lý chậm | Chỉnh `max.poll.records` / `max.poll.interval.ms` |
| Dùng `latest` cho consumer dựng lại trạng thái | `earliest` |
| Commit sau **mỗi** record bằng `commitSync` khi traffic cao | Commit theo lô |
| Bỏ qua lỗi của `commitAsync` | Log và giám sát, `commitSync` khi đóng |
| Quên `read_committed` | Đặt khi upstream dùng transaction |

## 11. Câu hỏi phỏng vấn

> [!question]- Đặt `auto.offset.reset=earliest` mà consumer vẫn không đọc từ đầu, vì sao?
> Group đã có committed offset. Cấu hình này chỉ dùng khi không có. Phải reset offset hoặc dùng group mới.

> [!question]- `commitSync` và `commitAsync` khác gì?
> Sync chặn và retry, an toàn nhưng chậm. Async không chặn và không retry vì retry có thể ghi đè offset mới hơn bằng offset cũ.

> [!question]- Vì sao consumer `read_committed` bị lag dù đang rảnh?
> Có transaction chưa kết thúc nên LSO không tiến.

## Tham khảo

- [Consumer configs](https://kafka.apache.org/44/configuration/consumer-configs/)
- [Broker configs](https://kafka.apache.org/44/configuration/broker-configs/)
- [Consumer rebalance protocol](https://kafka.apache.org/44/operations/consumer-rebalance-protocol/)
- [NestJS: Kafka](https://docs.nestjs.com/microservices/kafka)
- Trước đó: [Cấu hình producer](07-producer-configs-and-delivery-behavior.md)
- Tiếp theo: [Rebalancing cơ bản](09-rebalancing-and-group-behavior-basics.md)
- Thuật ngữ: [Glossary](../99-glossary.md)
