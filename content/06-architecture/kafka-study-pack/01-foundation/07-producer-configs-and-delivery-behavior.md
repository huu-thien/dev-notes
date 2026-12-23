---
title: "Cấu hình producer và hành vi gửi"
status: done
---

# Cấu hình producer và hành vi gửi

> [!summary] Tóm tắt 30 giây
> - Bộ ba độ bền: `acks=all` + `enable.idempotence=true` (đều là mặc định Java) + topic có `min.insync.replicas=2`.
> - Giới hạn thời gian gửi bằng **`delivery.timeout.ms`** (2 phút), không phải bằng `retries`.
> - Throughput: `linger.ms`, `batch.size`, `compression.type`.
> - Idempotence chỉ chặn trùng do **client tự retry** trong một phiên producer.

## Mục lục

- [1. Bảng tổng hợp](#1-bảng-tổng-hợp)
- [2. acks](#2-acks)
- [3. Thời gian và retry](#3-thời-gian-và-retry)
- [4. Idempotent producer](#4-idempotent-producer)
- [5. max.in.flight và thứ tự](#5-maxinflight-và-thứ-tự)
- [6. Batching và nén](#6-batching-và-nén)
- [7. Serializer](#7-serializer)
- [8. Bộ cấu hình mẫu](#8-bộ-cấu-hình-mẫu)
- [9. Nguồn gốc trùng, mất, đảo thứ tự](#9-nguồn-gốc-trùng-mất-đảo-thứ-tự)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Bảng tổng hợp

Mặc định là của **Java client 4.4**.

| Config | Mặc định | Quyết định điều gì | Cấu hình sai thì |
|---|---|---|---|
| `acks` | `all` | Khi nào coi là ghi xong | `0`/`1`: mất dữ liệu khi failover |
| `enable.idempotence` | `true` | Loại trùng do retry | Tắt: trùng và có thể đảo thứ tự |
| `retries` | `2147483647` | Số lần gửi lại | `0`: lỗi thoáng qua thành mất dữ liệu |
| `delivery.timeout.ms` | `120000` | Trần thời gian cho một record | Quá ngắn: fail khi broker chỉ đang failover |
| `request.timeout.ms` | `30000` | Chờ một request | Quá ngắn: retry dồn dập khi broker chậm |
| `max.in.flight.requests.per.connection` | `5` | Số request chưa ack trên một kết nối | Không idempotence và `>1`: đảo thứ tự khi retry |
| `linger.ms` | `5` | Chờ gom batch | Cao: tăng latency |
| `batch.size` | `16384` | Cỡ batch mỗi partition | Quá lớn: tốn bộ nhớ |
| `buffer.memory` | `33554432` | Bộ đệm chung | Nhỏ: `send` bị chặn |
| `max.block.ms` | `60000` | `send` được chặn bao lâu | Trong HTTP handler: request treo cả phút |
| `compression.type` | `none` | Nén batch | Không nén: tốn mạng và đĩa |
| `max.request.size` | `1048576` | Cỡ request tối đa | Record lớn bị từ chối |

## 2. acks

| `acks` | Latency | Khi nào mất |
|---|---|---|
| `0` | Thấp nhất | Broker không nhận được, producer không biết |
| `1` | Trung bình | Leader chết trước khi follower sao chép |
| `all` (`-1`) | Cao hơn | Mọi replica trong ISR cùng mất trước khi dữ liệu xuống đĩa |

`acks=all` chờ **ISR**, không phải mọi replica. ISR chỉ còn leader thì tương đương `acks=1`, nên cần `min.insync.replicas=2` (cấu hình ở **topic**, không phải producer). Xem [Replication](03-brokers-clusters-replication.md).

## 3. Thời gian và retry

```mermaid
flowchart LR
    A["send()"] --> B["chờ trong bộ đệm (linger.ms)"]
    B --> C["request 1 (tối đa request.timeout.ms)"]
    C --> D["backoff (retry.backoff.ms, tăng dần)"]
    D --> E["request 2..."]
    E --> F["kết thúc trước delivery.timeout.ms"]
```

- `delivery.timeout.ms` bao cả thời gian chờ trong bộ đệm, mọi request và mọi backoff. Ràng buộc: `delivery.timeout.ms >= linger.ms + request.timeout.ms`.
- Nên để `retries` mặc định và chỉnh `delivery.timeout.ms`.
- Lỗi **retriable** (đổi leader, `NotEnoughReplicas`, timeout) được gửi lại. Lỗi **không retriable** (`RecordTooLargeException`, lỗi serialize, không có quyền) báo ngay.
- Hết `delivery.timeout.ms` **không** chứng minh record chưa được ghi: có thể đã ghi mà mất phản hồi.

## 4. Idempotent producer

```mermaid
sequenceDiagram
    participant P as Producer (PID 7)
    participant L as Leader
    P->>L: batch seq 0..4
    L-->>L: ghi, nhớ seq 4
    L--xP: ack bị mất
    P->>L: retry batch seq 0..4
    L-->>L: đã có, không ghi lại
    L->>P: ack thành công
```

Broker cấp **producer ID**, mỗi batch mang **sequence number** theo partition. Broker nhận ra batch lặp và cả batch bị nhảy cóc.

| Chặn được | Không chặn được |
|---|---|
| Trùng do client tự retry trong một phiên producer | Ứng dụng tự gọi `send` lại |
| Đảo thứ tự khi retry | Producer restart (PID mới) rồi gửi lại, trừ khi dùng transaction với `transactional.id` |
| | Trùng ở phía consumer |
| | Ghi nguyên tử nhiều partition (cần transaction) |

Idempotence yêu cầu `acks=all`, `retries > 0`, `max.in.flight ≤ 5`. Hai hành vi cần nhớ:

- **Không** đặt `enable.idempotence` mà đặt `acks=1`: idempotence bị **tắt âm thầm**.
- Đặt tường minh `enable.idempotence=true` kèm `acks=1`: lỗi ngay. Đã thử:

```text
ConfigException: Must set acks to all in order to use the idempotent producer.
Otherwise we cannot guarantee idempotence.
```

Vì vậy hãy **ghi rõ** `enable.idempotence=true` cho dữ liệu quan trọng.

## 5. max.in.flight và thứ tự

| Cấu hình | Thứ tự khi retry |
|---|---|
| Không idempotence, `max.in.flight=1` | Giữ, nhưng chậm |
| Không idempotence, `max.in.flight>1` | **Có thể đảo** |
| Idempotence, `max.in.flight ≤ 5` | Giữ |

Với idempotence, broker **không sắp xếp lại** dữ liệu: nó từ chối batch có sequence không liền mạch (`OutOfOrderSequenceException`), client gửi lại theo đúng thứ tự. Giới hạn 5 vì broker chỉ nhớ thông tin của 5 batch gần nhất cho mỗi producer trên mỗi partition.

## 6. Batching và nén

Đo trên một broker local, record 1 KiB, 200.000 record, `acks=all`:

| Cấu hình | Record/giây | Latency trung bình |
|---|---|---|
| `linger.ms=0` | khoảng 34.700 | 705 ms |
| `linger.ms=20`, `batch.size=131072`, `lz4` | khoảng 49.000 | 93 ms |

Latency cao ở dòng đầu chủ yếu là thời gian **xếp hàng** khi gửi nhanh nhất có thể. Số liệu chỉ để thấy xu hướng: một máy, một broker, payload do công cụ sinh. Hãy đo với dữ liệu của bạn bằng `kafka-producer-perf-test`.

| Codec | Tỉ lệ nén | CPU | Khi dùng |
|---|---|---|---|
| `none` | Không | Không | Dữ liệu đã nén (ảnh, video) |
| `lz4` | Vừa | Thấp | Mặc định tốt cho throughput |
| `snappy` | Vừa | Thấp | Tương tự lz4 |
| `zstd` | Cao | Vừa, chỉnh được mức | Tiết kiệm mạng và đĩa |
| `gzip` | Cao | Cao | Băng thông là thứ khan hiếm nhất |

Nén theo **batch**, nên batch lớn nén tốt hơn. Topic mặc định `compression.type=producer`: broker giữ nguyên, không nén lại.

`linger.ms=500` cho luồng cần phản hồi nhanh là đổi latency lấy thứ không cần.

## 7. Serializer

Kafka chỉ thấy bytes. Producer serialize, consumer deserialize, hai bên phải khớp.

- Đổi định dạng (chuỗi sang Avro) trên topic đang chạy làm consumer cũ lỗi hàng loạt. Dùng topic mới, hoặc Schema Registry với quy tắc tương thích ([Schema design](../03-design-and-architecture/04-schema-design-avro-protobuf-json.md)).
- Đổi cách serialize **key** (ví dụ số `42` thành chuỗi `"42"`) còn đổi luôn partition.

## 8. Bộ cấu hình mẫu

```properties
# Không được mất (đơn hàng, thanh toán). Topic: RF=3, min.insync.replicas=2
acks=all
enable.idempotence=true
delivery.timeout.ms=120000
compression.type=lz4

# Throughput cao (log, metric)
linger.ms=20
batch.size=131072
compression.type=zstd
```

Trong `@confluentinc/kafka-javascript` (chưa chạy), cấu hình `librdkafka` đặt **ngoài** khối `kafkaJS`:

```ts
const producer = kafka.producer({
  kafkaJS: { idempotent: true, acks: -1 },
  'linger.ms': 20,
  'compression.type': 'lz4',
});
```

## 9. Nguồn gốc trùng, mất, đảo thứ tự

| Hiện tượng | Nguồn |
|---|---|
| **Trùng** | Retry không idempotence. Ứng dụng tự gửi lại. Producer restart rồi phát lại. Consumer crash trước khi commit |
| **Mất** | `acks=0/1` khi failover. `min.insync.replicas=1` và ISR còn 1. Không xử lý lỗi của `send`. `delivery.timeout.ms` quá ngắn. Unclean election. Consumer commit sớm |
| **Đảo thứ tự** | Không key. Tăng partition. Không idempotence với retry. Consumer xử lý song song. Retry topic |

## 10. Lỗi thường gặp

| ❌ Sai | ✅ Cách đúng |
|---|---|
| `retries=0` để "nhanh" | Giữ mặc định, giới hạn bằng `delivery.timeout.ms` |
| Tin `acks=all` là đủ | Kiểm tra `min.insync.replicas` và RF của topic |
| Tin Node.js client có mặc định giống Java | Đặt tường minh `idempotent: true` |
| Coi timeout là "chắc chắn chưa ghi" | Thiết kế bên đọc idempotent |
| Gửi record rồi `flush()` sau **mỗi** record | Phá batching. Để client gom, chỉ flush khi tắt |

## 11. Câu hỏi phỏng vấn

> [!question]- Làm sao không mất dữ liệu khi ghi?
> RF=3, `min.insync.replicas=2`, `acks=all`, idempotence, không unclean election, và ứng dụng xử lý lỗi của `send` (lưu lại hoặc dùng outbox). Chỉ nói `acks=all` là thiếu.

> [!question]- Idempotent producer có chậm không?
> Gần như không: thêm vài byte metadata. Cái giá thật là `acks=all` và `max.in.flight ≤ 5`.

> [!question]- Idempotent producer đã đủ exactly-once chưa?
> Chưa. Nó chỉ chặn trùng khi ghi một partition trong một phiên. Cần transaction cho ghi nhiều partition cùng offset, và `read_committed` phía đọc.

## Tham khảo

- [Producer configs](https://kafka.apache.org/44/configuration/producer-configs/)
- [Design: message delivery semantics](https://kafka.apache.org/44/design/design/)
- Trước đó: [Consumer group](06-consumer-groups.md)
- Tiếp theo: [Cấu hình consumer và offset](08-consumer-configs-and-offset-management.md)
- Đào sâu: [Idempotence và transaction](../02-core-internals/06-exactly-once-idempotence-transactions.md)
- Thuật ngữ: [Glossary](../99-glossary.md)
