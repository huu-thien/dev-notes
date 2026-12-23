---
title: "Schema Design: Avro, Protobuf, JSON và tiến hoá schema"
status: done
---

# Schema Design: Avro, Protobuf, JSON và tiến hoá schema

> [!summary] Tóm tắt 30 giây
> - Broker chỉ thấy **bytes**. Schema là **API contract** giữa producer và consumer deploy độc lập.
> - **Backward**: consumer mới đọc được dữ liệu cũ, nâng consumer trước. **Forward**: consumer cũ đọc được dữ liệu mới, nâng producer trước. **Full**: cả hai.
> - Schema Registry mặc định là `BACKWARD` (chỉ so với bản ngay trước). Topic giữ lâu và có replay nên dùng bản `_TRANSITIVE`.
> - Thay đổi an toàn nhất: **thêm/bớt field optional**. Đổi ý nghĩa hoặc kiểu: thêm field mới, chuyển dần.

## Mục lục

- [1. Schema là contract](#1-schema-là-contract)
- [2. Tự mô tả và dùng registry](#2-tự-mô-tả-và-dùng-registry)
- [3. Vì sao phải tiến hoá được](#3-vì-sao-phải-tiến-hoá-được)
- [4. Backward, forward, full](#4-backward-forward-full)
- [5. Avro, Protobuf, JSON](#5-avro-protobuf-json)
- [6. Ví dụ tiến hoá schema](#6-ví-dụ-tiến-hoá-schema)
- [7. Envelope và validate ở consumer](#7-envelope-và-validate-ở-consumer)
- [8. Trade-off và failure mode](#8-trade-off-và-failure-mode)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Schema là contract

Với broker, message là dãy byte. Field nào, kiểu gì, bắt buộc hay không chỉ tồn tại trong thoả thuận giữa hai phía. Producer và consumer thường khác team, khác ngày release, và không gọi nhau trực tiếp, nên **đổi schema là đổi API**: cần review, kiểm tra tương thích, và kế hoạch chuyển đổi.

## 2. Tự mô tả và dùng registry

- **JSON trần**: message tự mang tên field, đọc được bằng mắt, nhưng không có gì chặn producer đổi cấu trúc.
- **Schema Registry** (sản phẩm của Confluent hoặc các bản tương thích, **không** nằm trong Apache Kafka): schema đăng ký tập trung, message chỉ mang **schema ID**. Registry từ chối phiên bản mới vi phạm rule tương thích. Hỗ trợ Avro, Protobuf và JSON Schema.

```mermaid
sequenceDiagram
    participant P as Producer
    participant R as Schema Registry
    participant K as Kafka
    participant C as Consumer
    P->>R: Đăng ký schema, kiểm tra tương thích
    R-->>P: schema ID
    P->>K: schema ID kèm payload
    C->>K: fetch
    C->>R: Lấy schema theo ID rồi cache
    C->>C: Deserialize
```

Giá trị chính là **governance**, tiết kiệm băng thông là phần thêm. Chi tiết: [Schema Registry](../04-ecosystem/02-schema-registry.md).

## 3. Vì sao phải tiến hoá được

Không thể "deploy cả hai cùng lúc":

- Rolling deploy: producer cũ và mới chạy song song.
- Consumer đang lag đọc dữ liệu ghi từ nhiều ngày trước.
- Replay đọc dữ liệu ghi từ nhiều phiên bản trước, trong suốt retention (topic compact: vô thời hạn).

Schema phải chịu được mọi tổ hợp producer cũ/mới với consumer cũ/mới.

## 4. Backward, forward, full

| Chế độ | Câu hỏi | Nâng cấp trước |
|---|---|---|
| `BACKWARD` (mặc định) | Consumer dùng schema mới đọc được dữ liệu cũ? | Consumer |
| `FORWARD` | Consumer dùng schema cũ đọc được dữ liệu mới? | Producer |
| `FULL` | Cả hai? | Thứ tự nào cũng được |
| `..._TRANSITIVE` | Như trên, so với **mọi** phiên bản cũ thay vì chỉ bản ngay trước | Như trên |
| `NONE` | Không kiểm tra | Tự chịu |

Quy tắc cho Avro:

| Thay đổi | Backward | Forward |
|---|---|---|
| Thêm field **có** default | ✅ | ✅ |
| Thêm field **không** default | ❌ consumer mới không điền được khi đọc dữ liệu cũ | ✅ consumer cũ bỏ qua |
| Xoá field **có** default | ✅ | ✅ |
| Xoá field **không** default | ✅ consumer mới bỏ qua | ❌ consumer cũ không điền được |
| Đổi `int` → `long` (promotion) | ✅ | ❌ |
| Đổi `int` → `string` | ❌ | ❌ |
| Đổi tên field | Chỉ với `aliases` ở phía đọc | Thường ❌ |

Protobuf: field được định danh bằng **số**, không phải tên. Được: thêm field với số mới, đổi tên field (nếu chỉ dùng wire format nhị phân, không phải JSON mapping). Không được: **dùng lại số** của field đã xoá (khai báo `reserved`), đổi số, đổi sang kiểu không tương thích wire. Với Protobuf trên Schema Registry, Confluent khuyến nghị `BACKWARD_TRANSITIVE` vì thêm message type mới không forward compatible.

JSON Schema: kết quả còn tuỳ content model (`additionalProperties` mở hay đóng) và chính sách của registry. Đừng suy ra từ quy tắc Avro.

## 5. Avro, Protobuf, JSON

| Tiêu chí | Avro | Protobuf | JSON + JSON Schema |
|---|---|---|---|
| Mã hoá | Binary, không kèm tên và số field | Binary, kèm số field | Text, lặp tên field mỗi message |
| Kích thước | Nhỏ | Nhỏ | Lớn nhất (nén giảm bớt đáng kể) |
| Đọc dữ liệu cần | Schema **lúc ghi** và schema lúc đọc | `.proto` đã generate | Không cần gì |
| Default | Khai báo tuỳ ý trong schema | proto3 dùng zero value cố định, không khai báo default riêng | Tuỳ code |
| Hệ sinh thái | Rất mạnh với Connect, ksqlDB, CDC | Mạnh khi tổ chức đã dùng gRPC | Ngôn ngữ nào cũng đọc được |
| Debug | Cần công cụ có registry | Cần công cụ có registry | Đọc bằng mắt |

Chọn nhanh: nhiều team, data platform → Avro; đã dùng Protobuf cho gRPC → Protobuf; ít consumer, một team, cần debug nhanh → JSON, **kèm** validate.

## 6. Ví dụ tiến hoá schema

Avro:

```json
{
  "type": "record", "name": "PaymentCaptured", "namespace": "payments",
  "fields": [
    { "name": "paymentId", "type": "string" },
    { "name": "amount", "type": "double" },
    { "name": "amountMinor", "type": ["null", "long"], "default": null },
    { "name": "currency", "type": "string", "default": "VND" }
  ]
}
```

Chuyển tiền từ `double` sang số nguyên đơn vị nhỏ nhất theo kiểu **expand rồi contract**:

```mermaid
flowchart LR
    A["1. Thêm amountMinor optional"] --> B["2. Producer ghi cả hai"]
    B --> C["3. Mọi consumer đọc amountMinor"]
    C --> D["4. Hết dữ liệu cũ cần đọc"]
    D --> E["5. Ngừng ghi amount"]
```

⚠️ Registry **không biết** consumer nào đã chuyển. Bạn phải tự xác nhận (hỏi team, xem danh sách group, log) trước bước 5. Và `amount` ở ví dụ trên không có default, nên xoá nó sẽ phá forward compatibility: thêm default cho nó ở một phiên bản trước khi xoá.

## 7. Envelope và validate ở consumer

```ts
type Envelope<T extends string, D> = {
  eventId: string;       // dùng để dedup
  type: T;               // 'payment.captured'
  schemaVersion: number; // quan trọng khi không có registry
  occurredAt: string;    // ISO 8601, thời điểm nghiệp vụ
  data: D;
};

class PoisonMessage extends Error {}

function parsePayment(raw: Buffer): Envelope<'payment.captured', { paymentId: string; amountMinor: number }> {
  let e: any;
  try { e = JSON.parse(raw.toString('utf8')); }
  catch { throw new PoisonMessage('không phải JSON'); }
  if (e?.type !== 'payment.captured' || !Number.isSafeInteger(e?.data?.amountMinor)) {
    throw new PoisonMessage('sai contract');
  }
  return e;
}
```

`as PaymentCaptured` trong TypeScript không kiểm tra gì lúc chạy: phải validate thật (tự viết, Zod, `class-validator` trong NestJS). Lỗi contract là lỗi vĩnh viễn, đưa thẳng vào DLQ, đừng retry.

## 8. Trade-off và failure mode

| Lựa chọn | Được | Mất |
|---|---|---|
| Avro/Protobuf + registry | Chặn breaking change tự động, payload nhỏ | Thêm hạ tầng phải HA, khó đọc raw |
| JSON tự do | Bắt đầu nhanh | Không ai chặn breaking change |
| `FULL_TRANSITIVE` | Deploy theo thứ tự nào cũng được, replay an toàn | Ít thay đổi được phép |

| Failure mode | Nguyên nhân | Hệ quả |
|---|---|---|
| Nhiều consumer lỗi parse cùng lúc | Đổi kiểu field không kiểm tra | Outage lan nhiều service |
| Dữ liệu sai âm thầm | Field bị xoá, consumer lấy giá trị mặc định | Phát hiện muộn qua báo cáo |
| Replay thất bại | Nhiều "hình dạng" trong topic, không version | Không rebuild được state |
| Lỗi mới sau nhiều bản | `BACKWARD` không transitive: v3 tương thích v2 nhưng không tương thích v1 | Consumer replay crash |
| Deploy producer bị chặn | Rule chặt hơn nhu cầu | Phải thêm field thay vì sửa |

## 9. Lỗi thường gặp

❌ **`JSON.stringify(entity)` thẳng từ ORM.** Đổi cột database là đổi contract mà không ai biết. ✅ Map sang kiểu event riêng.

❌ **Đổi tên, đổi kiểu, xoá field trong một lần deploy.** ✅ Expand rồi contract.

❌ **Nhét cấu trúc vào string** (`"type=order;region=us"`). Không type, không kiểm tra tương thích. ✅ Field hoặc object rõ ràng.

❌ **Số tiền, ID 64-bit dạng number trong JSON.** JavaScript mất chính xác sau `Number.MAX_SAFE_INTEGER`. ✅ Chuỗi hoặc đơn vị nhỏ nhất trong khoảng an toàn.

```ts
console.log(JSON.parse('{"id": 9007199254740993}').id); // 9007199254740992
```

❌ **Để producer production tự đăng ký schema.** ✅ Đăng ký và kiểm tra tương thích trong CI, tắt `auto.register.schemas`.

## 10. Tình huống thực tế

**Mobile cập nhật chậm.** App publish event qua gateway bằng Protobuf; người dùng không update nhiều tháng. Backend thêm field `device_locale` (số field mới): event từ app cũ được đọc với chuỗi rỗng, event mới có giá trị.

**Năm consumer.** `payments.payment.captured` (Avro) có billing, fraud, analytics, notification, accounting. Đổi `amount` kiểu `float` sang đơn vị nhỏ nhất: không sửa tại chỗ, làm như mục 6.

**CDC.** Debezium đọc bảng `customers`; DBA thêm cột nullable, connector đăng ký schema mới có field optional, sink vào warehouse chạy tiếp. Nhưng nếu DBA **đổi tên hoặc đổi kiểu** cột, registry từ chối và connector dừng: migration database cũng là thay đổi contract.

## 11. Câu hỏi phỏng vấn

> [!question]- Khi nào chọn Avro hoặc Protobuf thay vì JSON?
> Khi nhiều consumer độc lập và cần chặn breaking change tự động, giữ dữ liệu lâu để replay, hoặc payload lớn đáng kể. Lý do chính là governance, không chỉ tốc độ.

> [!question]- Backward compatible nghĩa là gì?
> Consumer mới đọc được dữ liệu cũ, nên nâng consumer trước. Forward thì ngược lại.

> [!question]- Vì sao nên dùng BACKWARD_TRANSITIVE cho topic giữ lâu?
> Vì consumer mới có thể đọc dữ liệu của bất kỳ phiên bản nào còn trong topic, không chỉ bản ngay trước.

> [!question]- Muốn đổi kiểu một field đang dùng thì làm gì?
> Thêm field mới, ghi cả hai, chuyển consumer, rồi mới bỏ field cũ. Nếu thay đổi quá lớn: topic `.v2`.

## Tham khảo

- [Confluent: Schema evolution and compatibility](https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html)
- [Apache Avro: Specification](https://avro.apache.org/docs/current/specification/)
- [Protocol Buffers: proto3 language guide](https://protobuf.dev/programming-guides/proto3/)

---

- ← Trước: [Key design](03-key-design.md)
- → Sau: [Message size, throughput, latency](05-message-size-throughput-latency.md)
