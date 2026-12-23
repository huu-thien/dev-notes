---
title: "Key Design: key quyết định thứ tự và phân bố tải"
status: done
---

# Key Design: key quyết định thứ tự và phân bố tải

> [!summary] Tóm tắt 30 giây
> - Java producer: `partition = toPositive(murmur2(keyBytes)) % số_partition`.
> - **Cùng key → cùng partition → có thứ tự**, miễn là số partition không đổi và mọi producer dùng **cùng hàm hash, cùng cách serialize key**.
> - Chọn key là **entity nhỏ nhất** cần giữ thứ tự. Key càng ít giá trị hoặc càng lệch thì càng dễ hot partition.
> - Không có key: producer gom theo batch vào một partition rồi mới đổi (sticky), không round-robin từng message.

## Mục lục

- [1. Từ key đến partition](#1-từ-key-đến-partition)
- [2. Bẫy khi nhiều client cùng ghi](#2-bẫy-khi-nhiều-client-cùng-ghi)
- [3. Key và thứ tự](#3-key-và-thứ-tự)
- [4. Chọn key theo entity](#4-chọn-key-theo-entity)
- [5. Hot key và composite key](#5-hot-key-và-composite-key)
- [6. Không có key](#6-không-có-key)
- [7. Đổi cấu trúc key](#7-đổi-cấu-trúc-key)
- [8. Bảng chiến lược](#8-bảng-chiến-lược)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Từ key đến partition

Broker không chọn partition. **Producer** chọn, trước khi gửi.

```mermaid
flowchart LR
    K1["key order-1 event 1"] -->|"murmur2 mod 6"| P4["Partition 4"]
    K1b["key order-1 event 2"] -->|"murmur2 mod 6"| P4
    K2["key order-2"] -->|"murmur2 mod 6"| P3["Partition 3"]
    K3["key order-7"] -->|"murmur2 mod 6"| P1["Partition 1"]
```

Hàm này viết lại được bằng TypeScript thuần, và khi chạy cho đúng kết quả như console producer trên broker:

```ts
function murmur2(data: Buffer): number {
  const m = 0x5bd1e995;
  let h = (0x9747b28c ^ data.length) | 0;
  let i = 0;
  for (; i + 4 <= data.length; i += 4) {
    let k = Math.imul(data.readInt32LE(i), m);
    k ^= k >>> 24;
    h = Math.imul(h, m) ^ Math.imul(k, m);
  }
  const rest = data.length - i;
  if (rest === 3) h ^= data[i + 2] << 16;
  if (rest >= 2) h ^= data[i + 1] << 8;
  if (rest >= 1) h = Math.imul(h ^ data[i], m);
  h = Math.imul(h ^ (h >>> 13), m);
  return (h ^ (h >>> 15)) | 0;
}

const partitionFor = (key: string, n: number) => (murmur2(Buffer.from(key)) & 0x7fffffff) % n;

console.log(partitionFor('order-1', 6)); // 4
console.log(partitionFor('order-7', 6)); // 1
```

## 2. Bẫy khi nhiều client cùng ghi

Thứ tự theo key chỉ đúng khi mọi producer tính ra **cùng một partition**.

| Client | Partitioner mặc định khi có key |
|---|---|
| Java client, Kafka Streams, console producer | murmur2 |
| `@confluentinc/kafka-javascript`, API kiểu KafkaJS | `murmur2_random`, tương thích Java |
| librdkafka và các client dựa trên nó (Python, Go, .NET của Confluent) | `consistent_random` (CRC32), **khác Java** |

❌ Service Java và service Go cùng ghi một topic với mặc định: cùng `orderId` rơi vào hai partition, thứ tự mất mà không có lỗi nào. ✅ Đặt `partitioner=murmur2_random` cho client librdkafka.

Hai bẫy tương tự:

- **Serialize khác nhau**: `"123"` (chuỗi UTF-8), số nguyên 4 byte và `{"id":123}` là ba dãy byte khác nhau.
- **Chuẩn hoá khác nhau**: `ACC-1` và `acc-1`, UUID có và không có dấu gạch.

Hãy coi **định dạng key là một phần của contract** topic.

## 3. Key và thứ tự

Câu hỏi đúng: **"thứ tự cần đảm bảo trong phạm vi entity nào?"**, rồi key là định danh của entity đó.

Key chỉ đảm bảo thứ tự **lưu** trong partition theo thứ tự broker nhận. Để thứ tự **xử lý** đúng còn cần producer không tự đảo khi retry và consumer không xử lý song song các record cùng key: xem [Ordering và scalability](06-ordering-vs-scalability-tradeoffs.md). Hai producer khác nhau ghi cùng key thì thứ tự giữa chúng là thứ tự đến broker, không phải thứ tự nghiệp vụ.

## 4. Chọn key theo entity

| Key | Hợp khi | Rủi ro |
|---|---|---|
| `orderId` | Thứ tự trong vòng đời một order | Nhiều giá trị, phân bố đều: thường là lựa chọn an toàn |
| `customerId` | Thứ tự giữa các hành động của một khách | Khách VIP hoặc bot gây lệch |
| `accountId` | Ghi nợ, ghi có phải đúng thứ tự | Tài khoản tổng của công ty có thể cực nóng |
| `tenantId` | Cần thứ tự toàn tenant | Lệch cao nhất: vài tenant lớn chiếm phần lớn traffic |

Đừng chọn key "gộp" (tenant) khi nghiệp vụ chỉ cần thứ tự ở mức mịn hơn (order). Đừng nhét ý định lọc vào key: consumer không đăng ký được "chỉ key bắt đầu bằng VN".

## 5. Hot key và composite key

Mô phỏng 1.000 order trên 12 partition, tenant `acme` chiếm 70% (chạy bằng `partitionFor` ở trên; dòng đầu khớp đúng `kafka-get-offsets` trên broker):

| Key | Partition nặng nhất | Thứ tự còn lại |
|---|---|---|
| `tenantId` | **700** / 1000 | Toàn tenant |
| `acme#<bucket theo orderId>`, 8 bucket | 190 | Từng order (và trong một bucket) |
| `orderId` | 92 | Từng order |

```ts
const BUCKETS = 8;
const HOT_TENANTS = new Set(['acme']);

function keyFor(e: { tenantId: string; orderId: string }): string {
  if (!HOT_TENANTS.has(e.tenantId)) return e.tenantId;
  // bucket suy ra từ orderId, KHÔNG từ eventId hay random
  return `${e.tenantId}#${partitionFor(e.orderId, BUCKETS)}`;
}
```

Hai điều phải để ý:

- **Bucket phải tính từ entity con** cần thứ tự (`orderId`). Nếu tính từ `eventId` hoặc random, hai event của một order rơi vào hai bucket và mất thứ tự.
- 8 bucket không có nghĩa là 8 partition: hash có thể gộp nhiều bucket vào một partition. Đo lại phân bố sau khi đổi.

Cách khác: tách tenant rất lớn sang topic riêng, hoặc giữ key cũ và xử lý song song theo `orderId` trong consumer.

## 6. Không có key

Dùng `key = null` khi các message độc lập: log, metric, telemetry.

- Từ Kafka 2.4, producer dùng **sticky**: dồn record vào một partition để batch đầy đặn hơn rồi mới đổi.
- Từ 3.3 (KIP-794), mặc định đổi partition sau khi ghi khoảng `batch.size` byte, và **ưu tiên broker đang nhanh** (`partitioner.adaptive.partitioning.enable=true`). Phân bố đều theo thời gian, không đều từng message.
- Sticky chỉ tối ưu batching, **không** liên quan đến thứ tự theo entity.
- `partitioner.ignore.keys=true` cho phép vẫn gửi key (làm metadata) nhưng không dùng nó để chọn partition. Khi đó mất thứ tự theo key.

Topic compact thì **không dùng được** null key.

## 7. Đổi cấu trúc key

Business đổi thì key có thể lỗi thời: ban đầu key `customerId`, sau có "team account" và cần thứ tự theo `organizationId`.

Đổi cách tạo key trên topic đang chạy có hậu quả giống tăng partition: event cũ và mới của cùng entity nằm khác partition. Làm như một thay đổi breaking: topic mới, đọc cạn topic cũ rồi chuyển. Không sửa được thứ tự của dữ liệu đã ghi.

## 8. Bảng chiến lược

| Chiến lược | Được | Mất |
|---|---|---|
| ID nhiều giá trị (`orderId`) | Đều, thứ tự đúng phạm vi | Không có thứ tự giữa các entity (thường ổn) |
| ID ít giá trị (`tenantId`, `region`) | Thứ tự theo nhóm lớn | Hot partition |
| Composite (tenant + bucket) | Phân tán tải | Thứ tự chỉ còn trong bucket, code phức tạp hơn |
| Null key | Batch tốt, tải đều | Không thứ tự theo entity |
| Key ngẫu nhiên | Tải đều | Như null key, nhưng đánh lừa người đọc code |

## 9. Lỗi thường gặp

❌ **UUID ngẫu nhiên hoặc timestamp làm key mà vẫn mong có thứ tự.** ✅ Key là ID nghiệp vụ của entity; không cần thứ tự thì để null cho rõ.

❌ **Key ít giá trị** (`status`, `country`). Số giá trị nhỏ hơn số partition thì chắc chắn có partition rỗng. ✅ Chọn key nhiều giá trị hơn.

❌ **Thỉnh thoảng thiếu key** (`order.customerId ?? null`). Record thiếu key đi nơi khác, thứ tự vỡ đúng ở các trường hợp hiếm. ✅ Validate và fail ở producer.

```ts
// ✅
if (!order.id) throw new Error('thiếu order.id, không gửi');
await producer.send({ topic: 'orders.order.lifecycle', messages: [{ key: order.id, value: JSON.stringify(order) }] });
```

❌ **PII trong key** (email, số điện thoại). Key lộ ra trong công cụ quản trị và log, và với topic compact thì nó là định danh để xoá. ✅ Dùng ID nội bộ.

## 10. Tình huống thực tế

**Order.** Key `orderId`: `OrderCreated`, `OrderPaid`, `OrderShipped` luôn cùng partition, các order khác xử lý song song.

**SaaS lệch tải.** `usage.events` key `tenant_id`, 32 partition; một khách enterprise chiếm 60% traffic làm một partition lag gấp 8 lần trung bình. Aggregation theo giờ chỉ cần thứ tự theo từng tài nguyên, nên đổi key sang `tenant_id#bucket(resource_id)` với 16 bucket cho riêng tenant đó.

**Đổi mô hình.** Sau khi có tổ chức, cần tổng hợp theo `organizationId` đúng thứ tự. Dữ liệu cũ key theo `customerId` nằm rải rác: tạo topic mới key `organizationId` cho dữ liệu từ nay, xử lý lịch sử bằng batch job sort theo timestamp.

## 11. Câu hỏi phỏng vấn

> [!question]- Key trong Kafka dùng để làm gì?
> Chọn partition (từ đó có thứ tự theo key), và là định danh cho log compaction. Mặt trái: key lệch gây hot partition.

> [!question]- Tránh hot partition mà vẫn cần thứ tự theo tenant?
> Hỏi lại trước: có thật cần thứ tự toàn tenant không, hay chỉ theo order? Nếu theo order, key là `orderId`. Nếu chia bucket, thứ tự chỉ còn trong bucket. Nếu buộc thứ tự toàn tenant, tenant đó bị trần một partition.

> [!question]- Cùng orderId mà hai service ghi ra hai partition khác nhau, vì sao?
> Khác partitioner (murmur2 và CRC32 của librdkafka), khác serialize key, hoặc số partition đã đổi giữa hai lần ghi.

> [!question]- Không có key thì producer chia message thế nào?
> Sticky: gom theo batch vào một partition rồi đổi, từ 3.3 còn né broker chậm. Không phải round-robin từng message.

## Tham khảo

- [Apache Kafka: Producer configs](https://kafka.apache.org/44/configuration/producer-configs/)
- [confluent-kafka-javascript: MIGRATION.md](https://github.com/confluentinc/confluent-kafka-javascript/blob/master/MIGRATION.md)
- [librdkafka: CONFIGURATION.md](https://github.com/confluentinc/librdkafka/blob/master/CONFIGURATION.md)

---

- ← Trước: [Partition strategy](02-partition-strategy.md)
- → Sau: [Schema design](04-schema-design-avro-protobuf-json.md)
