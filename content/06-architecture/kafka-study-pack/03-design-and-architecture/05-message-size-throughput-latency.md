---
title: "Message size, throughput và latency"
status: done
---

# Message size, throughput và latency

> [!summary] Tóm tắt 30 giây
> - Một byte message được trả nhiều lần: network vào, ghi `replication.factor` bản, replicate, gửi cho **từng** consumer group.
> - Giới hạn mặc định khoảng **1 MB** (`message.max.bytes=1048588`, `max.request.size=1048576`).
> - Broker tính giới hạn theo batch **sau khi nén**; producer tính `max.request.size` trên dữ liệu **chưa nén**.
> - `linger.ms` mặc định là **5** (từ 4.0). Khi hệ thống gần bão hoà, batch lớn hơn làm cả throughput **và** latency tốt hơn.
> - Payload lớn: lưu ở object storage, gửi **reference** qua Kafka.

## Mục lục

- [1. Chi phí của một byte](#1-chi-phí-của-một-byte)
- [2. Small, medium, large](#2-small-medium-large)
- [3. Batching và compression](#3-batching-và-compression)
- [4. Đo thử](#4-đo-thử)
- [5. Bốn giới hạn kích thước](#5-bốn-giới-hạn-kích-thước)
- [6. Lưu reference thay vì blob](#6-lưu-reference-thay-vì-blob)
- [7. Cấu hình theo mục tiêu](#7-cấu-hình-theo-mục-tiêu)
- [8. Failure mode](#8-failure-mode)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Chi phí của một byte

```mermaid
flowchart LR
    P["Producer buffer"] --> L["Leader ghi log"]
    L --> F1["Follower 1"]
    L --> F2["Follower 2"]
    L --> G1["Consumer group A"]
    L --> G2["Consumer group B"]
```

Với `replication.factor=3` và 2 consumer group, 1 MB ghi vào thành 3 MB trên đĩa, 2 MB traffic replicate và 2 MB traffic đọc. Kích thước message là quyết định của cả hệ thống.

## 2. Small, medium, large

| Payload | Cách nghĩ | Rủi ro |
|---|---|---|
| Dưới 10 KB | Vùng thoải mái: batch và nén hiệu quả | Số message cực lớn thì overhead mỗi record (và CPU consumer) đáng kể |
| 10 KB - 1 MB | Ổn với mặc định, theo dõi hiệu quả batch | `batch.size=16 KB` không còn gom được gì |
| Trên 1 MB | Phải nâng giới hạn ở nhiều nơi; hỏi "vì sao to vậy" | Tail latency xấu, tốn memory client và broker |
| Hàng chục MB trở lên | Gần như luôn dùng reference | Ảnh hưởng cả topic khác trên cùng broker |

Record lớn hơn `batch.size` vẫn được gửi, mỗi record một batch riêng.

## 3. Batching và compression

Producer gom record theo partition. Batch được gửi khi đầy `batch.size`, hoặc đã chờ `linger.ms`, hoặc sớm hơn khi có request đang đi cùng broker đó.

| Config | Mặc định | Tăng lên thì |
|---|---|---|
| `linger.ms` | `5` | Batch đầy hơn, ít request; thêm tối đa chừng đó ms chờ khi tải thấp |
| `batch.size` | `16384` | Batch to hơn; tốn memory theo số partition |
| `compression.type` | `none` | `gzip`, `snappy`, `lz4`, `zstd`: đổi CPU lấy network và disk |
| `buffer.memory` | 32 MB | Chịu được burst lâu hơn trước khi `send()` bị block (`max.block.ms`) |

Nén áp dụng cho **cả batch**, nên nhiều record giống nhau trong một batch nén tốt hơn hẳn một record đơn lẻ. Topic mặc định `compression.type=producer`: broker giữ nguyên codec của producer, không phải nén lại.

## 4. Đo thử

`kafka-producer-perf-test`, 1 KB mỗi record, `acks=all`, broker 3.8 đơn chạy trong container trên máy dev. **Chỉ để thấy hình dạng, không phải số tham chiếu.**

| Cấu hình, gửi nhanh hết mức | Record/s | p99 latency |
|---|---|---|
| `linger.ms=0` | 61.843 | 511 ms |
| `linger.ms=20 batch.size=131072` | 112.108 | 49 ms |
| như trên + `compression.type=lz4` | 60.223 | 65 ms |

| Cấu hình, giới hạn 2.000 record/s | Latency trung bình | p99 |
|---|---|---|
| `linger.ms=0` | 2 ms | 19 ms |
| `linger.ms=20` | 6 ms | 30 ms |

Đọc kết quả:

- **Tải thấp**: `linger.ms` cao chỉ thêm độ trễ.
- **Gần bão hoà**: `linger.ms=0` tạo nhiều request nhỏ, record xếp hàng chờ, latency tăng vọt. Gom batch giúp cả hai chiều.
- **Nén không miễn phí**: payload của perf test là chữ ngẫu nhiên, nén được ít mà vẫn tốn CPU. Với JSON thật thường lời hơn nhiều: hãy đo bằng dữ liệu của bạn.

Latency end-to-end còn gồm replicate (với `acks=all`), `fetch.max.wait.ms`/`fetch.min.bytes` phía consumer, và thời gian xử lý, không chỉ `linger.ms`.

## 5. Bốn giới hạn kích thước

| Config | Ở đâu | Mặc định | Tính trên | Vượt thì |
|---|---|---|---|---|
| `max.request.size` | Producer | 1.048.576 | Dữ liệu chưa nén | Lỗi ngay ở client |
| `message.max.bytes` / topic `max.message.bytes` | Broker, topic | 1.048.588 | Batch sau nén | Broker trả `RecordTooLargeException` |
| `replica.fetch.max.bytes` | Broker | ~1 MB | Mỗi partition khi replicate | Giới hạn mềm: batch đầu tiên vẫn được trả |
| `max.partition.fetch.bytes` / `fetch.max.bytes` | Consumer | 1 MB / 50 MB | Mỗi partition / cả request | Giới hạn mềm: batch đầu tiên vẫn được trả |

Đã thử trên topic `max.message.bytes=1000` với một record 5.000 ký tự `a`:

```text
không nén                          -> RecordTooLargeException
--compression-codec gzip           -> ghi thành công (batch sau nén nhỏ hơn 1000 byte)
gzip + max.request.size=2000       -> RecordTooLargeException (client tính trên 5086 byte chưa nén)
consumer max.partition.fetch.bytes=10 fetch.max.bytes=10 -> vẫn đọc được đủ 5000 ký tự
```

> [!note] "Consumer kẹt vì message to hơn fetch size" là chuyện cũ
> Client rất cũ có thể kẹt ở một offset. Từ 0.10.1 (KIP-74) hai giới hạn fetch là giới hạn mềm. Vấn đề còn lại là memory: consumer phải đủ chỗ cho record lớn đó.

Muốn nâng lên 5 MB: đặt `max.message.bytes` cho **đúng topic đó** (không nâng toàn cluster), `max.request.size` ở producer, rồi xem memory consumer.

## 6. Lưu reference thay vì blob

```mermaid
sequenceDiagram
    participant U as Upload service
    participant S as Object storage
    participant K as Kafka
    participant O as OCR service
    U->>S: PUT file
    U->>K: DocumentUploaded kèm s3Key, size, checksum
    O->>K: poll
    O->>S: GET s3Key
```

```ts
type DocumentUploaded = {
  eventId: string;
  documentId: string;
  storageKey: string;   // không nhét URL có chữ ký sắp hết hạn
  contentType: string;
  sizeBytes: number;
  sha256: string;
};
```

Phải lo thêm: **ghi object trước, publish sau**; lifecycle của object phải **dài hơn retention** của topic (nếu không, replay gặp link chết); object không bị sửa tại chỗ (dùng key có version).

Cách khác là **chunking** (cắt file thành nhiều record cùng key rồi ráp lại): phức tạp, phải xử lý thiếu mảnh, chỉ dùng khi không được phép có hệ thống lưu trữ khác. Tiered storage **không** giúp gì cho message to: nó chỉ chuyển segment cũ sang kho rẻ.

## 7. Cấu hình theo mục tiêu

| Mục tiêu | Gợi ý xuất phát | Đánh đổi |
|---|---|---|
| Latency thấp, tải nhẹ | `linger.ms` 0-5 | Nhiều request |
| Throughput cao | `linger.ms` 10-100, `batch.size` 64-256 KB, `lz4` hoặc `zstd` | Thêm trễ khi tải thấp, CPU và memory |
| Tiết kiệm disk và network | `zstd` | CPU cao hơn |
| Fetch ít lần hơn | Tăng `fetch.min.bytes`, giữ `fetch.max.wait.ms` 500 | Trễ đọc |

Quyết định SLA trước (tổng throughput hay p99), cấu hình **theo từng producer**, và đo percentile.

## 8. Failure mode

| Sự kiện | Nguyên nhân | Hệ quả |
|---|---|---|
| Producer báo `RecordTooLargeException` | Payload vượt `max.request.size` hoặc giới hạn topic | Record mất nếu lỗi bị nuốt |
| `send()` treo rồi timeout | Buffer đầy vì broker chậm hơn tốc độ ghi | Backpressure lan ngược lên API |
| Consumer OOM | Record to × nhiều partition × nhiều consumer | Restart liên tục, rebalance |
| p99 xấu dù trung bình đẹp | Trộn record rất to với rất nhỏ trong một partition | Record nhỏ xếp hàng sau record to |
| Vượt `max.poll.interval.ms` | Mỗi record to xử lý lâu, `max.poll.records=500` | Bị đá khỏi group |

## 9. Lỗi thường gặp

❌ **Nhét PDF, ảnh base64 vào message.** Base64 còn phình thêm khoảng 33%. ✅ Claim check như mục 6.

❌ **`linger.ms=0` cho toàn công ty** vì một luồng cần nhanh. ✅ Cấu hình theo use case, và nhớ là dưới tải cao 0 không hề nhanh hơn.

❌ **Batch cực lớn, `linger.ms` cao cho luồng có SLA thời gian thực.** ✅ Đo p99 sau mỗi thay đổi.

❌ **Nâng `message.max.bytes` toàn cluster để "cho qua".** ✅ Chỉ topic cần, và đặt cảnh báo khi payload phình.

❌ **Nuốt lỗi gửi.**

```ts
// ❌
producer.send(record).catch(() => {});
// ✅
await producer.send(record); // lỗi phải đi tới nơi có retry, outbox hoặc alert
```

## 10. Tình huống thực tế

**Clickstream.** 200.000 event/s × 150 byte ≈ 30 MB/s. `linger.ms=20`, `batch.size=262144`, `lz4`: mỗi batch hàng trăm đến hàng nghìn event, số request giảm hàng trăm lần, thêm tối đa khoảng 20 ms.

**CDC cột lớn.** Bảng có cột `document_content` trung bình 300 KB/row. Thay vì nâng giới hạn cả cluster, team loại cột này khỏi CDC vì phần lớn consumer chỉ cần biết "row nào đổi"; ai cần nội dung thì đọc theo reference.

**Workflow tài liệu.** Upload service lưu file vào S3, publish `documents.document.uploaded` vài trăm byte; OCR, virus scan, thumbnail là ba group tự tải file.

## 11. Câu hỏi phỏng vấn

> [!question]- Message Kafka nên to bao nhiêu?
> Càng nhỏ gọn càng tốt, mặc định giới hạn khoảng 1 MB. Lý do: nhân với replication và số group, ảnh hưởng batch, memory, tail latency. Payload lớn thì gửi reference.

> [!question]- Tăng linger.ms làm latency tăng hay giảm?
> Tuỳ tải. Nhàn thì tăng tối đa khoảng bằng `linger.ms`. Gần bão hoà thì có thể giảm mạnh vì ít request hơn, hàng đợi ngắn lại.

> [!question]- Gửi 5 MB bị RecordTooLargeException, sửa ở đâu?
> `max.request.size` (producer, tính chưa nén) và `max.message.bytes` của topic (tính sau nén). Kiểm tra memory consumer. Nhưng hỏi trước có nên dùng reference.

> [!question]- Nén ở producer hay broker?
> Producer. Để topic `compression.type=producer` để broker khỏi nén lại.

## Tham khảo

- [Apache Kafka: Producer configs](https://kafka.apache.org/44/configuration/producer-configs/)
- [Apache Kafka: Consumer configs](https://kafka.apache.org/44/configuration/consumer-configs/)
- [Apache Kafka: Topic configs](https://kafka.apache.org/44/configuration/topic-configs/)
- [Apache Kafka: Upgrade notes](https://kafka.apache.org/44/getting-started/upgrade/)

---

- ← Trước: [Schema design](04-schema-design-avro-protobuf-json.md)
- → Sau: [Ordering và scalability](06-ordering-vs-scalability-tradeoffs.md)
