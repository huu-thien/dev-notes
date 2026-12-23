---
title: "Retention và Compaction"
status: done
---

# Retention và Compaction

> [!summary] Tóm tắt 30 giây
> - **Retention** (`cleanup.policy=delete`) xóa theo **tuổi hoặc dung lượng**, đơn vị là cả **segment**.
> - **Compaction** (`compact`) giữ **ít nhất giá trị mới nhất của mỗi key**, offset không đổi.
> - Dữ liệu bị xóa **muộn hơn** ngưỡng cấu hình, không chính xác tới mili giây.
> - Consumer đọc hay chưa **không** ảnh hưởng việc xóa.

## Mục lục

- [1. Segment là đơn vị dọn dẹp](#1-segment-là-đơn-vị-dọn-dẹp)
- [2. Retention](#2-retention)
- [3. Compaction](#3-compaction)
- [4. Tombstone](#4-tombstone)
- [5. So sánh](#5-so-sánh)
- [6. Cấu hình](#6-cấu-hình)
- [7. Tiered storage](#7-tiered-storage)
- [8. Replay, audit, dựng lại trạng thái](#8-replay-audit-dựng-lại-trạng-thái)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Segment là đơn vị dọn dẹp

Log của partition được cắt thành nhiều **segment**. Segment cuối (**active**) đang được ghi. Segment đóng khi đạt `segment.bytes` (1 GiB) hoặc `segment.ms` (7 ngày).

## 2. Retention

| Config | Mặc định | Ý nghĩa |
|---|---|---|
| `retention.ms` | `604800000` (7 ngày) | Segment bị xóa khi record **mới nhất** trong nó quá tuổi. `-1` là vô hạn |
| `retention.bytes` | `-1` (không giới hạn) | Ngưỡng **mỗi partition**. Tổng đĩa ≈ giá trị × số partition × RF |

Hai điều kiện độc lập: cái nào chạm trước thì xóa.

Vì xóa theo segment và được kiểm tra định kỳ (`log.retention.check.interval.ms`, 5 phút), record sống **lâu hơn** `retention.ms`. Đặt `retention.ms=1 giờ` mà segment 7 ngày không roll thì dữ liệu có thể ở lại lâu hơn nhiều so với mong đợi.

Thử thật: topic với `retention.ms=10000`, `segment.ms=5000`, gửi 3 record, đợi hơn 5 phút.

```text
trước:  earliest offset = 0
sau:    earliest offset = 3,  latest offset = 3
file:   00000000000000000003.log   (segment cũ đã bị xóa, offset KHÔNG quay về 0)
```

Consumer đang đứng ở offset đã bị xóa sẽ áp dụng `auto.offset.reset`: với `latest` là **nhảy cóc mà không báo lỗi**.

Xóa theo offset bằng tay: `kafka-delete-records.sh`.

## 3. Compaction

```text
trước:  0:(u1,A)  1:(u2,B)  2:(u1,C)  3:(u3,D)  4:(u2,null)  | 5:(u4,E) active
sau:                        2:(u1,C)  3:(u3,D)  4:(u2,null)  | 5:(u4,E)
```

Kết quả trên là output thật khi đọc lại topic sau compaction. Đảm bảo của Kafka:

- **Thứ tự** không đổi, **offset** không đổi (có khoảng trống).
- Consumer đọc từ đầu thấy **ít nhất** trạng thái cuối của mỗi key.
- Consumer theo sát cuối log thấy **mọi** record.
- **Active segment không bị compaction**, nên vẫn có thể thấy nhiều giá trị của một key.

Cleaner chạy nền, chỉ dọn một log khi tỉ lệ phần "bẩn" đủ lớn (`min.cleanable.dirty.ratio=0.5`), hoặc bị ép bởi `max.compaction.lag.ms`.

Record **không có key** bị từ chối trên topic compacted:

```text
InvalidRecordException: Compacted topic cannot accept message without key in topic partition f1.compact-0
```

Compaction tính **trong từng partition**. Tăng partition của topic compacted làm key chuyển chỗ: giá trị cũ ở partition cũ không bao giờ bị giá trị mới thay thế, người đọc có thể thấy trạng thái cũ. Với changelog, tạo topic mới thay vì thêm partition.

Mô phỏng ý tưởng, chạy được bằng `node`:

```ts
// run
type Rec = { offset: number; key: string; value: string | null };

function compact(log: Rec[]): Rec[] {
  const latest = new Map(log.map((r) => [r.key, r.offset])); // lần sau ghi đè lần trước
  return log.filter((r) => latest.get(r.key) === r.offset);
}

const log: Rec[] = [['u1', 'A'], ['u2', 'B'], ['u1', 'C'], ['u3', 'D'], ['u2', null]]
  .map(([key, value], offset) => ({ offset, key: key as string, value }));

console.log(compact(log).map((r) => `${r.offset}:${r.key}=${r.value}`).join(' '));
// 2:u1=C 3:u3=D 4:u2=null
```

## 4. Tombstone

Record có **value `null`** là lệnh xóa key. Sau compaction, giá trị cũ biến mất, còn tombstone được giữ thêm `delete.retention.ms` (1 ngày) để consumer đang đọc kịp thấy lệnh xóa. Consumer chậm hơn thời gian đó có thể không bao giờ biết key đã bị xóa.

Xử lý tombstone phía consumer:

```ts
if (message.value === null) {
  await cache.delete(message.key!.toString());
} else {
  await cache.set(message.key!.toString(), message.value.toString());
}
```

`JSON.parse(message.value!.toString())` không kiểm tra `null` sẽ crash đúng lúc có tombstone.

> [!warning] Xóa dữ liệu cá nhân
> Tombstone không xóa ngay: còn phụ thuộc active segment và lịch cleaner. Cần cam kết thời hạn xóa thì đặt `max.compaction.lag.ms`, hoặc dùng mã hóa theo người dùng rồi hủy khóa.

## 5. So sánh

| | `delete` | `compact` | `compact,delete` |
|---|---|---|---|
| Tiêu chí | Tuổi, dung lượng | Có bản mới hơn cùng key | Cả hai |
| Cần key | Không | Bắt buộc | Bắt buộc |
| Còn lại | Cửa sổ thời gian gần nhất | Trạng thái mới nhất mỗi key | Trạng thái mới nhất trong cửa sổ |
| Replay lịch sử đầy đủ | Trong retention | Không | Không |
| Ví dụ | Event, log, audit | Profile, cấu hình, changelog | Session, trạng thái có hạn |

`__consumer_offsets` chính là một topic compacted.

## 6. Cấu hình

| Config | Mặc định | Cấu hình sai thì |
|---|---|---|
| `cleanup.policy` | `delete` | Bật `compact` cho event log: mất lịch sử |
| `segment.bytes` / `segment.ms` | 1 GiB / 7 ngày | Lớn: dọn trễ. Nhỏ: nhiều file |
| `min.cleanable.dirty.ratio` | `0.5` | Thấp: cleaner tốn I/O |
| `min.compaction.lag.ms` | `0` | |
| `max.compaction.lag.ms` | rất lớn | |
| `delete.retention.ms` | `86400000` | Ngắn: consumer chậm bỏ lỡ lệnh xóa |

```bash
kafka-topics.sh --bootstrap-server localhost:9092 --create --topic user-profiles \
  --partitions 6 --replication-factor 3 --config cleanup.policy=compact

kafka-configs.sh --bootstrap-server localhost:9092 --alter --entity-type topics \
  --entity-name order-events --add-config retention.ms=2592000000   # 30 ngày

kafka-configs.sh --bootstrap-server localhost:9092 --describe --entity-type topics \
  --entity-name order-events
```

Ước lượng đĩa cho topic `delete`:

```text
đĩa ≈ tốc độ ghi (sau nén) × thời gian retention × RF + phần dư
ví dụ: 5 MB/s × 7 ngày × 3 ≈ 9 TB (chưa kể phần dư)
```

## 7. Tiered storage

GA từ 3.9 (KIP-405): segment đã đóng được chép sang object storage, broker chỉ giữ phần gần đây.

| Config | Ý nghĩa |
|---|---|
| `remote.log.storage.system.enable` (broker) | Bật tính năng, cần plugin `RemoteStorageManager` (Kafka không kèm sẵn bản cho production) |
| `remote.storage.enable` (topic) | Bật cho topic |
| `local.retention.ms` / `.bytes` | Phần giữ trên đĩa broker |
| `retention.ms` / `.bytes` | Tổng thời gian giữ |

**Không** dùng được cho topic compacted. Chưa chạy trong lúc viết.

## 8. Replay, audit, dựng lại trạng thái

| Nhu cầu | Chọn |
|---|---|
| Xử lý lại N ngày gần nhất để sửa bug | `delete` với retention dài hơn thời gian phát hiện bug |
| Lịch sử đầy đủ cho kiểm toán | Retention dài hoặc vô hạn (cân nhắc tiered storage), và lưu trữ bất biến bên ngoài |
| Service mới cần trạng thái hiện tại của mọi thực thể | `compact` |
| Trạng thái hiện tại, bỏ thực thể không còn hoạt động | `compact,delete` |
| Key ngẫu nhiên hoặc không có ý nghĩa | **Không** compaction |

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Thực tế |
|---|---|
| Nghĩ consumer đọc xong là record bị xóa | Chỉ retention/compaction xóa |
| Nghĩ compaction giữ đúng 1 bản ngay lập tức | Chạy nền, chừa active segment |
| Bật compaction để "tiết kiệm đĩa" khi mỗi record một key | Không giảm gì |
| `retention.ms` ngắn hơn thời gian consumer có thể ngừng (cuối tuần, sự cố) | Mất dữ liệu chưa đọc. Đặt theo thời gian khắc phục xấu nhất |
| Tính `retention.bytes` như của cả topic | Là mỗi partition |
| Gửi delta trên topic compacted | Bản cũ bị xóa, mất thông tin. Gửi trạng thái đầy đủ |

## 10. Tình huống thực tế

**Changelog hợp lý.** `user-profile-changelog`, key `userId`, mỗi record là profile đầy đủ. Service khởi động đọc từ đầu để dựng cache, không phải đọc hàng triệu lần cập nhật cũ.

**Audit.** `payment-audit-log` cần giữ 2 năm: `delete` với retention dài, không compaction, vì cần **từng** sự kiện.

**Retention quá ngắn.** `order-events` giữ 1 ngày. Ba tuần sau phát hiện bug tính điểm thưởng: không còn gì để replay. Phải dựng lại từ database, nếu database còn đủ lịch sử.

## 11. Câu hỏi phỏng vấn

> [!question]- Compaction khác retention thế nào?
> Retention xóa theo tuổi hoặc dung lượng, bất kể nội dung. Compaction xóa record đã bị record mới hơn cùng key thay thế, bất kể tuổi.

> [!question]- Vì sao đặt retention 1 giờ mà dữ liệu vẫn còn sau 3 giờ?
> Chỉ xóa được cả segment. Segment chưa đóng hoặc còn record mới thì cả segment được giữ. Giảm `segment.ms`/`segment.bytes`.

> [!question]- Xóa một user khỏi topic compacted thế nào?
> Gửi record key là `userId`, value `null`. Giá trị cũ bị dọn ở lần compaction sau, tombstone biến mất sau `delete.retention.ms`.

## Tham khảo

- [Design: log compaction](https://kafka.apache.org/44/design/design/)
- [Topic configs](https://kafka.apache.org/44/configuration/topic-configs/)
- [Tiered storage](https://kafka.apache.org/44/operations/tiered-storage/)
- Trước đó: [Thứ tự và delivery semantics](10-ordering-delivery-semantics.md)
- Tiếp theo: [Write path](../02-core-internals/01-write-path.md)
- Đào sâu: [Segment và index](../02-core-internals/05-storage-segments-indexes.md)
- Thuật ngữ: [Glossary](../99-glossary.md)
