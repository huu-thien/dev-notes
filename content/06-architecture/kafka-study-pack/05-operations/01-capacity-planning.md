---
title: "Capacity planning"
status: done
---

# Capacity planning

> [!summary] Tóm tắt 30 giây
> - "Cần bao nhiêu broker?" là câu hỏi sai dạng. Phải tính riêng **disk, network, CPU, memory, partition**, rồi
>   lấy tài nguyên **hẹp nhất** làm số broker.
> - Disk ≈ `throughput ghi (sau compression) × retention × RF`, cộng headroom và phần dựng lại replica khi mất broker.
> - Network outbound bị nhân theo cả replication **và** số consumer group đọc độc lập.
> - Memory sizing theo **working set** (dữ liệu đang được đọc), không theo tổng retention.
> - Sizing theo **peak**, không theo trung bình.

## Mục lục

- [Bài toán đa biến](#bài-toán-đa-biến)
- [Disk](#disk)
- [Network](#network)
- [Memory và page cache](#memory-và-page-cache)
- [CPU, partition và controller](#cpu-partition-và-controller)
- [Công cụ tính bằng TypeScript](#công-cụ-tính-bằng-typescript)
- [Đo thay vì đoán](#đo-thay-vì-đoán)
- [Đánh giá thấp cái gì thì hỏng cái đó](#đánh-giá-thấp-cái-gì-thì-hỏng-cái-đó)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Ba tình huống dễ đánh giá sai](#ba-tình-huống-dễ-đánh-giá-sai)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Bài toán đa biến

| Biến đầu vào | Ảnh hưởng chính | Ghi chú thực dụng |
|---|---|---|
| Throughput ghi | Network in, disk I/O, CPU | Đo bằng **byte/s sau compression**, đó là thứ chạm disk |
| Số consumer group độc lập | Network out, số connection và request | 3 group đọc 1 topic = tải đọc gấp 3 |
| Message size | Batch efficiency, CPU | Message nhỏ ở QPS lớn: overhead mỗi record/request chiếm tỷ trọng lớn |
| Số partition | File handle, memory, metadata, thời gian phục hồi | Không chỉ là chuyện parallelism |
| Replication factor (RF) | Nhân disk, thêm traffic replica | RF=3 là mặc định nên chọn cho production |
| Retention | Disk tích luỹ theo thời gian | Dữ liệu cũ vẫn chiếm chỗ dù không ai đọc |
| Tăng trưởng | Tất cả các biến trên | Không có buffer thì sớm muộn phải scale khẩn cấp |

Một cluster có **tổng** tài nguyên đủ vẫn có thể sập vì **một** broker chạm trần trước, do partition hoặc leader
phân bổ lệch.

## Disk

```text
disk mỗi broker ≈ ghi_MBps × retention_giây × RF × (1 + headroom) / số_broker
```

Ba lỗi phổ biến:

1. **Quên nhân RF** — sai lệch 3 lần với RF=3.
2. **Dùng trung bình thay vì peak** — nếu cao điểm kéo dài, disk vẫn phải chứa đủ lượng đó suốt retention window.
3. **Không tính khi mất broker** — khi phải reassign replica của broker chết sang các broker còn lại, mỗi broker
   còn lại phải gánh thêm (tính theo N−1).

Vì sao thực tế còn lớn hơn công thức:

- Retention xoá theo **segment**, và segment đang ghi (active) không bị xoá. Dữ liệu sống lâu hơn
  `retention.ms` một đoạn (xem [storage và segments](../02-core-internals/05-storage-segments-indexes.md)).
- Index file, `__consumer_offsets`, `__transaction_state`, metadata log.
- Topic compacted giữ bản mới nhất của **mọi key**, cộng tombstone trong `delete.retention.ms`: kích thước tỷ lệ
  với số key, không tỷ lệ với thời gian.

> [!note] Tiered storage
> Từ Kafka 3.9 tiered storage đã sẵn sàng production: segment đã đóng được đẩy sang object storage, broker chỉ
> giữ `local.retention.ms`. Khi đó disk local sizing theo `local.retention`, còn retention dài trả bằng giá
> object storage. Hạn chế quan trọng: **không hỗ trợ compacted topic**. Nếu dùng size-based retention, nên ở bản
> từ 4.3.2 (có sửa lỗi liên quan).

## Network

| Luồng | Trên toàn cluster |
|---|---|
| Producer → leader | `W` |
| Leader → follower | `W × (RF − 1)` (vừa out ở leader vừa in ở follower) |
| Broker → consumer | `W × số consumer group` |

- **Inbound** tổng ≈ `W × RF`.
- **Outbound** tổng ≈ `W × (RF − 1 + số group)`. RF=3 và 2 group: outbound gấp **4 lần** tốc độ ghi.
- Consumer group đọc lại từ đầu (replay, backfill) cộng thêm tải đọc nhiều lần `W` — phải chừa chỗ.
- Reassignment và catch-up sau restart cũng ăn network. Sizing sát trần thì không còn chỗ để tự chữa lành.
- Triển khai nhiều AZ: traffic replica và consumer xuyên AZ thường **tính tiền**. Follower fetching
  (`client.rack` ở consumer, `broker.rack` cùng `replica.selector.class` ở broker) cho consumer đọc từ replica
  cùng AZ.

## Memory và page cache

Broker dựa vào **OS page cache**: ghi vào cache rồi OS flush, consumer đọc gần đuôi log được phục vụ thẳng từ
RAM (và zero-copy khi không có TLS). Nếu dữ liệu cần đọc không còn trong cache, broker phải đọc disk, latency
tăng và còn **đẩy dữ liệu nóng ra khỏi cache** của các consumer khác.

```text
RAM cho page cache ≳ ghi_MBps_vào_mỗi_broker × số giây consumer có thể bị trễ
```

Ví dụ mỗi broker nhận 14 MB/s (tính cả replica), muốn consumer trễ 10 phút vẫn đọc từ cache: khoảng 8,4 GB, chưa
kể heap JVM và OS. Heap của broker không cần lớn (vài GB đến hơn chục GB là phổ biến), phần còn lại để cho page
cache. Retention 30 ngày nhưng mọi consumer đọc gần real-time thì không cần RAM cho cả 30 ngày.

## CPU, partition và controller

- CPU tăng mạnh khi: TLS (mất zero-copy), broker phải **nén lại** vì `compression.type` của topic khác producer,
  request rate rất cao, hoặc client quá cũ.
- Mỗi partition replica tốn file handle, memory-mapped index và công replica fetcher. Tăng `ulimit -n` và
  `vm.max_map_count` khi có nhiều partition.
- KRaft chịu được nhiều partition hơn thời ZooKeeper, nhưng "nhiều hơn" không phải "miễn phí". Con số trần theo
  broker phụ thuộc phần cứng: hãy load test thay vì dùng quy tắc cũ.
- **Controller quorum**: production dùng 3 hoặc 5 node chuyên trách (`process.roles=controller`). 3 node chịu
  được mất 1, 5 node chịu được mất 2. Chế độ combined (broker kiêm controller) chỉ nên cho dev/test.

Ước lượng partition cho một topic (chi tiết ở
[partition strategy](../03-design-and-architecture/02-partition-strategy.md)):

```text
partitions ≥ max(throughput_đỉnh / throughput_1_consumer,
                 throughput_đỉnh / throughput_1_partition_ghi)  × hệ số tăng trưởng
```

## Công cụ tính bằng TypeScript

```ts
export interface Workload {
  writeMBps: number        // đỉnh, sau compression
  consumerGroups: number
  replicationFactor: number
  retentionHours: number
  brokers: number
  headroom: number         // 0.4 = dư 40%
}

export function estimate(w: Workload) {
  const logicalTB = (w.writeMBps * 3600 * w.retentionHours) / 1e6
  const diskTB = logicalTB * w.replicationFactor
  const inMBps = w.writeMBps * w.replicationFactor                       // producer + replication
  const outMBps = w.writeMBps * (w.replicationFactor - 1 + w.consumerGroups)
  const perBroker = (total: number, n = w.brokers) => (total * (1 + w.headroom)) / n
  return {
    diskTBPerBroker: perBroker(diskTB),
    inMBpsPerBroker: perBroker(inMBps),
    outMBpsPerBroker: perBroker(outMBps),
    // Khi mất 1 broker (và replica đã được dựng lại trên các broker còn lại)
    diskTBPerBrokerN1: perBroker(diskTB, w.brokers - 1),
  }
}
```

Với `writeMBps: 20, consumerGroups: 4, replicationFactor: 3, retentionHours: 72, brokers: 6, headroom: 0.4`, kết
quả (đã chạy bằng Node): disk **3,63 TB**/broker (4,35 TB khi còn 5 broker), in **14 MB/s**, out **28 MB/s**.

Công thức này giả định tải chia đều. Hot partition phá giả định đó — xem
[hot partitions](../06-troubleshooting/02-hot-partitions.md).

## Đo thay vì đoán

Đo trên phần cứng giống production, với kích thước message và compression thật:

```bash
kafka-producer-perf-test.sh --topic perf --num-records 2000000 --record-size 1024 \
  --throughput -1 --producer-props bootstrap.servers=localhost:9092 acks=all

kafka-consumer-perf-test.sh --bootstrap-server localhost:9092 --topic perf --num-records 2000000

# Dung lượng thực tế trên disk theo partition
kafka-log-dirs.sh --bootstrap-server localhost:9092 --describe --topic-list perf
```

> [!note] Cờ CLI theo phiên bản
> Từ 4.2: `--command-property` thay `--producer-props`, và `--num-records` thay `--messages` của consumer perf
> test (cờ cũ còn chạy nhưng deprecated). Trên bản 3.8 dùng `--producer-props` và `--messages`.

`--throughput -1` đo trần throughput, khi đó latency đo được là latency **lúc bão hoà**. Muốn biết latency ở tải
thật, đặt `--throughput` bằng tải dự kiến. Test cũng nên gồm kịch bản tắt 1 broker giữa chừng.

## Đánh giá thấp cái gì thì hỏng cái đó

| Đánh giá thấp | Hỏng đầu tiên |
|---|---|
| RF khi tính disk | Disk đầy sớm, log dir chuyển offline, ghi bị lỗi |
| Số consumer group | Network out bão hoà, **mọi** consumer chậm theo |
| Working set | Đọc từ disk, latency fetch tăng, dễ bị đổ cho consumer |
| Retention cần cho replay | Cần chạy lại thì dữ liệu đã bị xoá |
| Tăng trưởng 6–12 tháng | Phải scale lúc cluster gần bão hoà, reassignment không còn băng thông |
| QPS với message nhỏ | CPU và request handler bão hoà dù MB/s thấp |
| Phân bổ partition lệch | Một broker cạn tài nguyên trong khi cluster "còn dư" |

## Lỗi thường gặp

- ❌ Chỉ nhìn producer TPS. ✅ Tính đủ ghi, replicate (×RF) và đọc (×số group).
- ❌ Gộp RF vào "hệ số an toàn" mơ hồ. ✅ Viết RF thành hệ số riêng trong công thức.
- ❌ Sizing sát nhu cầu hiện tại. ✅ Chừa headroom rõ ràng (ví dụ 30–50%) và xem lại mỗi quý.
- ❌ Để RF=1 cho topic quan trọng vì "tiết kiệm disk". ✅ RF=3, `min.insync.replicas=2`, rải `broker.rack`.

## Ba tình huống dễ đánh giá sai

1. **QPS thấp, payload lớn:** 50 message/s × 2 MB = 100 MB/s. Sizing theo QPS sẽ thiếu hẳn network và disk.
   Cân nhắc claim-check: lưu blob ở object storage, Kafka chỉ mang reference
   (xem [message size](../03-design-and-architecture/05-message-size-throughput-latency.md)).
2. **Event nhỏ, quy mô khổng lồ:** 500.000 event/s × 50 byte = 25 MB/s. Nghe nhẹ, nhưng overhead mỗi record và
   mỗi request mới là chi phí chính. Tăng batching (`linger.ms`, `batch.size`) và compression.
3. **Retention dài để replay:** 10 MB/s × 86.400 × 180 ngày × 3 ≈ **466 TB**. Throughput khiêm tốn vẫn rất đắt.
   Đây là ứng viên cho tiered storage.

## Câu hỏi phỏng vấn

> [!question]- Bạn sizing một cluster Kafka mới như thế nào?
> Hỏi trước: peak MB/s ghi, message size, số consumer group, RF, retention, tăng trưởng, yêu cầu latency. Tính
> riêng disk, network in/out, page cache, partition; số broker lấy theo tài nguyên hẹp nhất và phải còn chịu được
> khi mất 1 broker. Sau đó load test để kiểm chứng. Câu trả lời yếu chỉ "lấy throughput chia công suất broker".

> [!question]- Vì sao retention dài có thể đắt dù throughput thấp?
> Disk ≈ throughput × thời gian giữ × RF. Thời gian giữ là hệ số nhân, đủ lớn thì áp đảo throughput nhỏ.

> [!question]- Vì sao broker cần nhiều RAM nhưng heap lại không lớn?
> Dữ liệu được cache bởi OS page cache chứ không nằm trong heap. Heap lớn còn làm GC pause dài và chiếm chỗ của
> page cache.

## Tham khảo

- [Kafka — Hardware and OS](https://kafka.apache.org/44/operations/hardware-and-os/)
- [Kafka — Tiered Storage](https://kafka.apache.org/44/operations/tiered-storage/)
- [Kafka — KRaft](https://kafka.apache.org/44/operations/kraft/)

---

[← Debezium CDC](../04-ecosystem/05-debezium-cdc.md) · [Scaling →](02-scaling.md)
