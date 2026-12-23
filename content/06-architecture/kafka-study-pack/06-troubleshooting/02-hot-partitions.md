---
title: "Hot partitions"
status: done
---

# Hot partitions

> [!summary] Tóm tắt 30 giây
> - Một partition nhận nhiều traffic hơn hẳn → lag và tải dồn vào một broker leader và một consumer.
> - Thêm consumer **không giúp**. Thêm partition **không tách được** một key nóng.
> - Gốc rễ thường là **phân bố dữ liệu theo key**. Sửa bằng cách đổi key hoặc salting, và trả giá bằng ordering.
> - Phân biệt skew **tạm thời** (sự kiện) với **cấu trúc**.

## Mục lục

- [Triệu chứng](#triệu-chứng)
- [Vì sao xảy ra](#vì-sao-xảy-ra)
- [Mô phỏng bằng TypeScript](#mô-phỏng-bằng-typescript)
- [Workflow chẩn đoán](#workflow-chẩn-đoán)
- [Hướng sửa](#hướng-sửa)
- [Phòng ngừa](#phòng-ngừa)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Ba tình huống](#ba-tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Triệu chứng

- Lag tập trung ở một vài partition, phần còn lại gần 0.
- Broker làm leader partition đó có network/disk/CPU cao hơn.
- Một consumer instance bận, các instance khác rảnh.
- Thêm instance không làm lag của partition đó giảm.

```mermaid
flowchart LR
    P0["Partition 0 bình thường"] --> C0["Consumer A"]
    P1["Partition 1 HOT"] --> C1["Consumer B quá tải"]
    P2["Partition 2 bình thường"] --> C2["Consumer C"]
    C3["Consumer D mới thêm"] -.- X["Không còn partition để nhận"]
```

## Vì sao xảy ra

Có key: `partition = hash(key) % số_partition`, nên mọi record cùng key vào cùng partition. Không có key: Java
client 3.3+ dùng sticky partitioner (gom đầy một batch rồi chuyển), phân bố đều theo thời gian.

| Nhóm | Ví dụ |
|---|---|
| Key skew | Một merchant chiếm 70% đơn hàng |
| Tenant skew | Key là `tenantId`, một tenant lớn hơn tất cả phần còn lại cộng lại |
| Key ít giá trị | Key là `countryCode` hay `status`: cardinality thấp, 90% từ một nước |
| Key "rỗng trá hình" | `key = ""` hoặc `"null"` do bug: tất cả vào một partition |
| Theo thời gian | Flash sale, tin nóng làm một key tăng đột biến |
| Không phải do key | Partitioner tự viết, hoặc record ở partition đó xử lý đắt hơn |

## Mô phỏng bằng TypeScript

`murmur2` dưới đây giống Java client. Kết quả đã đối chiếu khớp từng partition với console producer trên Kafka
3.8, cho 1.000 record.

```ts
export function murmur2(data: Uint8Array): number {
  const m = 0x5bd1e995
  let h = (0x9747b28c ^ data.length) | 0
  let i = 0
  for (; i + 4 <= data.length; i += 4) {
    let k = data[i] | (data[i + 1] << 8) | (data[i + 2] << 16) | (data[i + 3] << 24)
    k = Math.imul(k, m)
    k ^= k >>> 24
    k = Math.imul(k, m)
    h = Math.imul(h, m) ^ k
  }
  const rest = data.length - i
  if (rest === 3) h ^= data[i + 2] << 16
  if (rest >= 2) h ^= data[i + 1] << 8
  if (rest >= 1) h = Math.imul(h ^ data[i], m)
  h ^= h >>> 13
  h = Math.imul(h, m)
  h ^= h >>> 15
  return h
}

export const partitionFor = (key: string, partitions: number) =>
  (murmur2(Buffer.from(key)) & 0x7fffffff) % partitions

export function distribution(keys: string[], partitions: number): number[] {
  const out = new Array<number>(partitions).fill(0)
  for (const k of keys) out[partitionFor(k, partitions)]++
  return out
}
```

700 record của `merchant-42` cộng 300 record của `merchant-1` đến `merchant-300`:

```text
6  partitions : 43 54 53 749 52 49
24 partitions : 12 10 12 13 9 11 11 15 14 710 18 10 11 20 13 9 11 12 9 9 14 17 14 16
salting 8 suffix, 6 partitions : 218 316 53 48 140 225
```

- Tăng 6 → 24 partition: partition nóng vẫn giữ hơn 700 record.
- Salting giúp nhiều nhưng **vẫn lệch**: 8 hậu tố băm vào 6 partition không đều. Phải đo, đừng giả định.

> [!warning] librdkafka băm khác
> librdkafka mặc định dùng `consistent_random` (CRC32), không phải murmur2. Chế độ KafkaJS của
> confluent-kafka-javascript dùng murmur2 tương thích Java. Kiểm tra trước khi nhiều ngôn ngữ cùng ghi một topic.

## Workflow chẩn đoán

1. **Xác nhận lệch ở phía ghi**, không chỉ ở lag:

```bash
kafka-get-offsets.sh --bootstrap-server localhost:9092 --topic orders
# chạy 2 lần cách nhau 60 giây, lấy hiệu từng partition = tốc độ ghi
kafka-log-dirs.sh --bootstrap-server localhost:9092 --describe --topic-list orders   # kích thước
```

Nếu ghi **đều** mà chỉ lag lệch thì không phải hot partition: xem instance đang giữ nó, hoặc loại record trong
đó.

2. **Tìm key nóng** bằng cách lấy mẫu:

```bash
kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic orders --partition 3 \
  --offset latest --max-messages 10000 --property print.key=true --property print.value=false \
  | sort | uniq -c | sort -rn | head
```

3. Key đó ứng với thực thể nghiệp vụ nào (khách hàng, tenant, bug)?
4. Lệch **thường trực** hay chỉ trong một khung giờ?
5. Downstream thật sự cần ordering theo đơn vị nào: theo merchant, hay chỉ theo **order**? Câu trả lời quyết định
   cách sửa.

## Hướng sửa

| Cách | Khi nào | Đánh đổi |
|---|---|---|
| Đổi key sang đơn vị nhỏ hơn (`orderId`) | Ordering chỉ cần theo order | Mất ordering theo merchant |
| Composite key / salting `merchantId#bucket` | Một thực thể quá lớn | Mất ordering toàn cục của nó, consumer aggregate phải gộp lại |
| Salting chỉ cho key nóng | Ít key nóng, biết trước | Thêm cấu hình, chuyển đổi cần cẩn thận |
| Topic/pipeline riêng cho tenant lớn | Tenant lớn có SLA riêng | Thêm vận hành |
| Xử lý song song theo sub-key trong một partition | Nghẽn ở xử lý, không ở broker | Tự quản lý offset phức tạp |
| Chấp nhận, tăng tài nguyên | Skew tạm thời | Không sửa gốc |

Salt nên **tất định** theo thực thể con, để giữ ordering ở mức con:

```ts
const HOT_KEYS = new Set(['merchant-42'])
const BUCKETS = 8

export function messageKey(merchantId: string, orderId: string): string {
  if (!HOT_KEYS.has(merchantId)) return merchantId
  const bucket = partitionFor(orderId, BUCKETS)   // cùng order luôn cùng bucket
  return `${merchantId}#${bucket}`
}
```

❌ `Math.random()` làm salt: hai event của cùng order có thể bị xử lý song song.

Đổi cách tạo key cũng là đổi ánh xạ: trong lúc chuyển, record cũ và mới của một order nằm ở hai partition. Xả hết
lag trước, hoặc consumer phải chịu được sai thứ tự (so `version`).

## Phòng ngừa

- Đo phân bố key trên dữ liệu đại diện trước go-live (dùng `distribution` ở trên).
- Multi-tenant: thiết kế sẵn đường cho tenant lớn.
- Dashboard bytes-in và lag theo partition.
- Xem [key design](../03-design-and-architecture/03-key-design.md).

## Lỗi thường gặp

- ❌ Thêm consumer. ✅ Một partition chỉ một consumer trong group.
- ❌ Tăng partition ngay. ✅ Key nóng vẫn ở một chỗ, lại phá ánh xạ key.
- ❌ "Kafka cân tải kém." ✅ Kafka làm đúng theo key bạn chọn.
- ❌ Đổi key design vì một đợt sale 2 giờ. ✅ Xem tính lặp lại trước.

## Ba tình huống

1. **Tenant skew:** topic `orders` key `tenantId`, 6 partition, một tenant 70% traffic. Đổi sang key theo bucket
   của `orderId` cho tenant đó, chấp nhận ordering theo order thay vì theo tenant.
2. **Key theo quốc gia:** 90% người dùng ở một nước, tăng 6 → 24 partition không thay đổi gì. Đổi key sang
   `userId`.
3. **Flash sale:** key `productId`, một sản phẩm chiếm phần lớn trong 2 giờ. Giữ key, tăng tài nguyên consumer
   cho các đợt sale, kiểm tra thời gian xả lag chấp nhận được.

## Câu hỏi phỏng vấn

> [!question]- Một partition luôn lag cao hơn hẳn, bạn làm gì?
> Xác nhận lệch ở phía ghi, lấy mẫu key, xác định thực thể và tính thường trực, hỏi ordering cần ở mức nào, rồi
> chọn đổi key, salting, tách pipeline hoặc chấp nhận.

> [!question]- Salting đánh đổi gì?
> Mất ordering giữa các bucket, aggregate theo key gốc phải gộp thêm một bước, và vẫn có thể lệch.

> [!question]- Không có key thì có bị hot partition không?
> Từ phía key thì không. Vẫn có thể lệch do producer linger/batch bất thường hoặc partitioner tự viết.

## Tham khảo

- [Kafka — Design](https://kafka.apache.org/44/design/design/)
- [Kafka — Producer configs](https://kafka.apache.org/44/configuration/producer-configs/)
- [librdkafka — Configuration](https://github.com/confluentinc/librdkafka/blob/master/CONFIGURATION.md)

---

[← High consumer lag](01-high-consumer-lag.md) · [Message loss và duplicates →](03-message-loss-duplicates.md)
