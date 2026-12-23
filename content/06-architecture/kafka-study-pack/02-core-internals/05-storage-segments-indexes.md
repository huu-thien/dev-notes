---
title: "Storage: segment, index, retention, compaction và tiered storage"
status: done
---

# Storage: segment, index, retention, compaction và tiered storage

> [!summary] Tóm tắt 30 giây
> - Mỗi partition là một **thư mục** gồm nhiều **segment**. Chỉ segment **active** nhận ghi.
> - **Offset index** và **time index** là index **thưa**: binary search rồi quét một đoạn ngắn.
> - Nhanh nhờ **append tuần tự**, **page cache** và **zero-copy**.
> - Retention xoá **cả segment**, chạy theo chu kỳ (mặc định 5 phút), nên dữ liệu thường sống lâu hơn `retention.ms`.
> - **Tiered storage** (GA từ 3.9) đẩy segment cũ lên object storage. Kafka không kèm sẵn plugin.

## Mục lục

- [1. Cấu trúc trên đĩa](#1-cấu-trúc-trên-đĩa)
- [2. Segment rolling](#2-segment-rolling)
- [3. Offset index và time index](#3-offset-index-và-time-index)
- [4. Vì sao nhanh](#4-vì-sao-nhanh)
- [5. Retention](#5-retention)
- [6. Log compaction](#6-log-compaction)
- [7. Tiered storage](#7-tiered-storage)
- [8. Cấu hình](#8-cấu-hình)
- [9. Tự kiểm chứng](#9-tự-kiểm-chứng)
- [10. Ví dụ TypeScript: mô phỏng sparse index](#10-ví-dụ-typescript-mô-phỏng-sparse-index)
- [11. Failure mode và cách debug](#11-failure-mode-và-cách-debug)
- [12. Lỗi thường gặp](#12-lỗi-thường-gặp)
- [13. Mini scenario](#13-mini-scenario)
- [14. Câu hỏi phỏng vấn](#14-câu-hỏi-phỏng-vấn)

## 1. Cấu trúc trên đĩa

```mermaid
flowchart TD
    P["Thư mục order-events-0"] --> S1["Segment base 0, đã đóng"]
    P --> S2["Segment base 1001, đã đóng"]
    P --> S3["Segment base 2002, active"]
```

| File | Chứa gì |
|---|---|
| `00000000000000001001.log` | Các record batch |
| `00000000000000001001.index` | Offset sang vị trí byte |
| `00000000000000001001.timeindex` | Timestamp sang offset |
| `00000000000000001001.snapshot` | Trạng thái producer (producer ID, sequence) |
| `*.txnindex` | Các transaction đã abort trong segment |
| `leader-epoch-checkpoint` | Offset bắt đầu của từng leader epoch |
| `partition.metadata` | Topic ID |

Tên file là **base offset**: offset đầu tiên trong segment, đệm đủ 20 chữ số. Muốn tìm offset 1500, broker chọn segment có base lớn nhất không vượt 1500.

## 2. Segment rolling

Segment active được đóng khi:

- đạt `segment.bytes` (mặc định 1 GiB), hoặc
- đủ tuổi `segment.ms` (mặc định 7 ngày), hoặc
- index đầy (`segment.index.bytes`).

`segment.ms` quan trọng với topic ít traffic: không có nó, segment có thể mất rất lâu mới đầy, kéo theo compaction không động tới được.

Tên config hai cấp khác nhau:

| Topic | Broker |
|---|---|
| `segment.bytes` | `log.segment.bytes` |
| `segment.ms` | `log.roll.ms`, `log.roll.hours` |
| `retention.ms` | `log.retention.ms`, `log.retention.hours` |
| `index.interval.bytes` | `log.index.interval.bytes` |

Từ 4.0, `segment.bytes` tối thiểu là 1 MiB.

## 3. Offset index và time index

Index **thưa**: cứ khoảng `index.interval.bytes` (4 KiB) dữ liệu thì thêm một mốc, không phải mỗi record một mục.

```mermaid
flowchart LR
  subgraph I["index"]
    I1["offset 13"]
    I2["offset 20"]
    I3["offset 27"]
  end
  subgraph L["log"]
    L1["byte 7292<br/>batch 7..13"]
    L2["byte 14584<br/>batch 14..20"]
    L3["byte 21876<br/>batch tiếp theo"]
  end
  I1 --> L1
  I2 --> L2
  I3 --> L3
```

Tìm offset 23: binary search được mốc `20 -> 14584`, quét tới batch chứa 23. Index được memory-map nên tra rất rẻ, và chi phí không tăng theo kích thước log.

**Time index** phục vụ "đọc từ 14:00 hôm qua": `offsetsForTimes()`, `auto.offset.reset=by_duration:...`, `kafka-consumer-groups --reset-offsets --to-datetime`. Timestamp mặc định do **producer** đặt (`message.timestamp.type=CreateTime`), nên đồng hồ producer sai sẽ làm cả tra cứu theo thời gian lẫn retention sai. Từ 4.0, broker từ chối record có timestamp vượt tương lai quá 1 giờ (`message.timestamp.after.max.ms`).

## 4. Vì sao nhanh

| Kỹ thuật | Tác dụng |
|---|---|
| Chỉ append vào cuối file | Ghi tuần tự, nhanh hơn nhiều so với ghi ngẫu nhiên, nhất là HDD |
| Dựa vào page cache của OS | Consumer theo kịp đọc thẳng từ RAM, broker không cần cache riêng trong heap |
| `sendfile` (zero-copy) | Gửi từ page cache ra socket không qua user space. **Không áp dụng khi dùng TLS** |
| Batch và nén giữ nguyên từ producer tới consumer | Ít CPU ở broker (`compression.type=producer`) |

Hệ quả vận hành: nên để heap JVM vừa phải và **dành RAM cho page cache**. Một consumer replay dữ liệu cũ sẽ đọc đĩa và có thể đẩy dữ liệu nóng ra khỏi cache.

## 5. Retention

`cleanup.policy=delete` (mặc định): xoá **nguyên segment** khi

- record **mới nhất** trong segment đã quá `retention.ms` (7 ngày), hoặc
- tổng kích thước partition vượt `retention.bytes` (mặc định không giới hạn). Đây là giới hạn **theo partition**, không phải theo topic.

Việc kiểm tra chạy mỗi `log.retention.check.interval.ms` (5 phút). File bị đánh dấu `.deleted` rồi xoá thật sau `file.delete.delay.ms` (1 phút).

```mermaid
flowchart LR
    A["Segment 0: record mới nhất đã quá hạn"] -->|"lần kiểm tra kế tiếp"| D["Xoá, log start offset tăng"]
    B["Segment 1: còn một record chưa quá hạn"] --> K["Giữ nguyên cả segment"]
```

> [!note] Segment active cũng bị retention xử lý
> Với retention theo thời gian, nếu mọi record trong segment active đã quá hạn, broker **roll** một segment mới rồi xoá segment vừa đóng (thấy rõ trong phần 9). Chỉ **compaction** mới không bao giờ chạm segment active.

`kafka-delete-records` dời log start offset tới một offset chỉ định: record trước đó không đọc được nữa, file bị xoá khi cả segment nằm dưới mốc.

`cleanup.policy` nhận `delete`, `compact`, cả hai, hoặc (từ 4.2) giá trị rỗng để giữ vô hạn.

## 6. Log compaction

`cleanup.policy=compact`: giữ **ít nhất giá trị mới nhất** của mỗi key. Dùng cho changelog, bảng cấu hình, `__consumer_offsets`.

```text
trước: u1=A  u2=B  u1=C  u3=D  u2=null  | u4=E (active)
sau:               u1=C  u3=D  u2=null  | u4=E
```

| Bảo đảm | Nội dung |
|---|---|
| Offset không đổi | Chỉ có khoảng trống |
| Thứ tự giữ nguyên | |
| **Tombstone** (value `null`) | Xoá key. Bản thân tombstone được giữ thêm `delete.retention.ms` (1 ngày) để consumer kịp thấy |
| Segment active | Không bị compact |
| Không tức thời | Log cleaner chạy nền, khi tỉ lệ dirty đạt `min.cleanable.dirty.ratio` (0.5) hoặc quá `max.compaction.lag.ms` |

Compaction **không** phải "chỉ còn đúng một bản ghi mỗi key tại mọi lúc": consumer vẫn có thể thấy nhiều giá trị. Record không key không ghi được vào topic compact. Để xoá dữ liệu người dùng theo yêu cầu pháp lý, tombstone chỉ có tác dụng sau khi cleaner chạy: đặt `max.compaction.lag.ms`.

Xem thêm [Retention và compaction](../01-foundation/11-retention-compaction.md).

## 7. Tiered storage

Tách **lưu trữ** khỏi **broker**: segment đã đóng được chép sang hệ lưu trữ ngoài (S3, GCS, Azure Blob, HDFS qua plugin). Đĩa local chỉ giữ phần gần đây. Early access ở 3.6, **production-ready từ 3.9** (KIP-405).

```mermaid
flowchart LR
    P["Producer"] --> L["Leader: segment local"]
    L -- "RemoteStorageManager" --> R["Object storage"]
    C["Consumer theo kịp"] --> L
    O["Consumer đọc dữ liệu cũ"] --> L
    L -- "đọc hộ" --> R
```

Consumer không cần đổi gì: broker tự lấy dữ liệu từ xa.

```properties
# broker
remote.log.storage.system.enable=true
remote.log.storage.manager.class.name=<plugin của bạn>
remote.log.storage.manager.class.path=<đường dẫn jar>
remote.log.metadata.manager.listener.name=PLAINTEXT

# topic
remote.storage.enable=true
retention.ms=2592000000        # tổng cộng 30 ngày
local.retention.ms=86400000    # trên đĩa broker 1 ngày
```

| Được | Mất |
|---|---|
| Retention dài với chi phí đĩa thấp | Đọc dữ liệu cũ chậm hơn, tính phí request và transfer |
| Thay broker, reassign nhanh vì ít dữ liệu local | Thêm một phụ thuộc và plugin phải vận hành |
| Disk broker nhỏ hơn | Không dùng được cho topic **compact** |

- Kafka **không kèm** RemoteStorageManager cho production (`LocalTieredStorage` chỉ để thử).
- Từ 4.4 có thể trì hoãn upload bằng `remote.copy.lag.ms` và `remote.copy.lag.bytes`.
- Tắt cho một topic: giữ dữ liệu từ xa chỉ để đọc (`remote.log.copy.disable=true`) hoặc xoá hết (`remote.storage.enable=false` kèm `remote.log.delete.on.disable=true`).

Tiered storage **chưa được chạy** ở đây.

> [!note]
> "Diskless topics" (KIP-1150) đã được chấp nhận về hướng đi trong 2026 nhưng chưa có trong bản Kafka chính thức nào tại thời điểm viết. Đừng nhầm với tiered storage.

## 8. Cấu hình

| Config (topic) | Mặc định | Đặt sai thì |
|---|---|---|
| `retention.ms` | 7 ngày | Ngắn hơn thời gian consumer có thể ngừng: mất dữ liệu chưa đọc |
| `retention.bytes` | `-1` | Không đặt trên topic traffic lớn: đầy đĩa |
| `segment.bytes` | 1 GiB | Quá nhỏ: rất nhiều file. Quá lớn: retention thô |
| `segment.ms` | 7 ngày | Topic vắng: compaction chậm trễ |
| `index.interval.bytes` | 4096 | Lớn: quét dài hơn mỗi lần tìm |
| `min.cleanable.dirty.ratio` | 0.5 | Thấp: cleaner tốn I/O |
| `delete.retention.ms` | 1 ngày | Ngắn hơn thời gian consumer rebuild state: bỏ sót lệnh xoá |
| `max.compaction.lag.ms` | vô hạn | Dữ liệu cũ của key nằm lại lâu |
| `local.retention.ms` | `-2` (theo `retention.ms`) | Bật tiered mà không đặt: đĩa local không giảm |

## 9. Tự kiểm chứng

Đã chạy trên `cp-kafka:7.8.7` (đường dẫn dữ liệu `/var/lib/kafka/data`).

**Segment 1 MiB, ghi 3000 record 1 KiB:**

```text
00000000000000000000.index       1136
00000000000000000000.log      1042756
00000000000000000000.timeindex    636
00000000000000001001.log      1042756
00000000000000001001.snapshot      56
00000000000000002002.index   10485760   <- segment active, index cấp phát trước 10 MiB
00000000000000002002.log      1039657
```

```bash
kafka-dump-log --files .../00000000000000000000.index
# offset: 13 position: 7292
# offset: 20 position: 14584
kafka-get-offsets --bootstrap-server localhost:9092 --topic demo.seg --time 1797930239135
# demo.seg:0:685   (offset đầu tiên có timestamp >= mốc đó)
```

**Retention không tức thời.** Topic `retention.ms=20000`, `segment.ms=10000`. Record ghi lúc 09:03:56 đến **09:06:58** mới bị xoá, ở lần kiểm tra định kỳ:

```text
09:06:58 Rolled new log segment at offset 2
09:06:58 Incremented log start offset to 2 due to segment deletion
09:06:58 Deleting segment LogSegment(baseOffset=1, ...) due to log retention time 20000ms breach
```

**Compaction** (`cleanup.policy=compact`, `segment.ms=100`, `min.cleanable.dirty.ratio=0.01`), ghi `u1=A, u2=B, u1=C, u3=D, u2=null`, rồi `u4=E`:

```text
Offset:2  u1  C
Offset:3  u3  D
Offset:4  u2  null
Offset:5  u4  E
```

## 10. Ví dụ TypeScript: mô phỏng sparse index

```ts
// mô phỏng: binary search trên sparse index rồi quét tuần tự
type Batch = { base: number; last: number; position: number };

const batches: Batch[] = Array.from({ length: 1000 }, (_, i) => ({
  base: i * 7, last: i * 7 + 6, position: i * 7292,
}));
const index = batches.filter((_, i) => i % 4 === 1); // cứ 4 batch một mốc

function locate(offset: number): { position: number; scanned: number } {
  let lo = 0, hi = index.length - 1, start = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (index[mid].base <= offset) { start = index[mid].base / 7; lo = mid + 1; }
    else hi = mid - 1;
  }
  let scanned = 0;
  for (let i = start; i < batches.length; i++) {
    scanned++;
    if (batches[i].last >= offset) return { position: batches[i].position, scanned };
  }
  throw new RangeError('offset out of range');
}

console.log(locate(23));   // { position: 21876, scanned: 3 }
console.log(locate(6999)); // { position: 7284708, scanned: 3 }
```

Offset ở đầu hay cuối log đều chỉ quét vài batch.

## 11. Failure mode và cách debug

| Triệu chứng | Nguyên nhân | Kiểm tra |
|---|---|---|
| Đĩa đầy | Retention quá dài, không có `retention.bytes`, tải tăng | `kafka-log-dirs --describe`. **Đừng xoá file bằng tay** |
| Dữ liệu quá hạn vẫn còn | Chu kỳ kiểm tra, segment còn record mới, hoặc timestamp ở tương lai | `kafka-dump-log` xem `CreateTime` |
| Dữ liệu mất sớm | Producer gửi timestamp quá khứ | Như trên, cân nhắc `LogAppendTime` |
| Topic compact phình mãi | Log cleaner chết hoặc partition uncleanable | Metric `uncleanable-partitions-count`, `log-cleaner.log` |
| `Too many open files` | Quá nhiều partition và segment | `ulimit -n`, `vm.max_map_count` |
| Đọc theo thời gian lệch | Timestamp không tăng đều theo offset | Hiểu `offsetsForTimes` trả offset **đầu tiên** có timestamp không nhỏ hơn mốc |

## 12. Lỗi thường gặp

❌ Nghĩ `retention.ms` là hạn xoá chính xác (ví dụ cho yêu cầu pháp lý). ✅ Tính thêm thời gian roll segment và chu kỳ kiểm tra.

❌ Đặt `retention.bytes=1GB` và nghĩ cả topic chỉ tốn 1 GB. ✅ Nhân với số partition và RF.

❌ Dùng topic compact làm database truy vấn theo key. ✅ Kafka chỉ đọc tuần tự: dựng view ở consumer.

❌ Vào thư mục dữ liệu xoá segment khi đầy đĩa. ✅ Hạ retention tạm thời hoặc dùng `kafka-delete-records`.

## 13. Mini scenario

**Tính dung lượng.** 10 MB/s, retention 3 ngày, RF 3: `10 × 259200 × 3 ≈ 7,8 TB`, chưa kể nén và dự phòng. Xem [Capacity planning](../05-operations/01-capacity-planning.md).

**Audit dài hạn.** Cần giữ 1 năm, hầu hết consumer chỉ đọc vài giờ gần nhất: tiered storage với `local.retention.ms` 1 ngày. Job audit đọc dữ liệu cũ chạy ngoài giờ và có quota.

**Xem lại đơn hàng 14:00 đến 15:00 hôm qua.** Dùng `offsetsForTimes` cho 14:00, đọc tới record đầu tiên có timestamp sau 15:00, không quét từ offset 0.

## 14. Câu hỏi phỏng vấn

> [!question]- Kafka tìm một offset trong log 500 GB thế nào?
> Chọn segment theo tên file (base offset), binary search trong sparse index được mốc gần nhất phía trước, quét tối đa khoảng `index.interval.bytes` cộng một batch.

> [!question]- Vì sao ghi đĩa mà vẫn nhanh?
> Append tuần tự vào page cache, batch nhiều record, không fsync từng record, đọc dữ liệu nóng từ RAM và dùng zero-copy khi không mã hoá.

> [!question]- Delete và compact khác nhau ra sao?
> Delete bỏ cả segment theo thời gian hoặc kích thước, không quan tâm key. Compact viết lại segment đã đóng, giữ giá trị mới nhất mỗi key. Có thể bật cả hai.

## Tham khảo

- [Topic configs](https://kafka.apache.org/44/configuration/topic-configs/)
- [Kafka design: log compaction](https://kafka.apache.org/44/design/design/)
- [Tiered storage](https://kafka.apache.org/44/operations/tiered-storage/)
- [Upgrade notes](https://kafka.apache.org/44/getting-started/upgrade/)

---

Bài trước: [Rebalancing](04-rebalancing.md) · Bài sau: [Exactly-once](06-exactly-once-idempotence-transactions.md)
