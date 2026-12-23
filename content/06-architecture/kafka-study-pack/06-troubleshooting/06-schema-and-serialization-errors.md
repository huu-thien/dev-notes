---
title: "Lỗi schema và serialization"
status: done
---

# Lỗi schema và serialization

> [!summary] Tóm tắt 30 giây
> - Kafka chỉ lưu **byte**. Lệch nhau giữa cách ghi và cách đọc chỉ lộ ra ở consumer.
> - Một record không deserialize được có thể **chặn cả partition**: phải có DLQ.
> - `BACKWARD` → nâng **consumer trước**. `FORWARD` → nâng **producer trước**. `FULL` → thứ tự nào cũng được.
> - Luôn xử lý tombstone (`value = null`).

## Mục lục

- [Triệu chứng](#triệu-chứng)
- [Nhóm nguyên nhân](#nhóm-nguyên-nhân)
- [Compatibility và thứ tự rollout](#compatibility-và-thứ-tự-rollout)
- [Tombstone, null và field thiếu](#tombstone-null-và-field-thiếu)
- [Workflow điều tra](#workflow-điều-tra)
- [Consumer chịu lỗi trong TypeScript](#consumer-chịu-lỗi-trong-typescript)
- [Lỗi kích thước message](#lỗi-kích-thước-message)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Ba tình huống](#ba-tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Triệu chứng

- `SerializationException` / `RecordDeserializationException`, hoặc `SyntaxError: Unexpected token` ở Node.
- Không lỗi nhưng field `undefined`, sai đơn vị, sai ý nghĩa.
- Schema Registry trả HTTP 409 khi đăng ký schema mới.
- Chỉ một số consumer lỗi (bản cũ chưa deploy).
- Lag của một partition đứng yên.

Ví dụ thật: đọc value dạng JSON bằng `IntegerDeserializer`:

```text
org.apache.kafka.common.errors.SerializationException: Size of data received by IntegerDeserializer is not 4
```

## Nhóm nguyên nhân

| Nhóm | Ví dụ |
|---|---|
| Sai serializer/deserializer | Producer gửi Avro, consumer `JSON.parse` |
| Schema mismatch | Producer đã đổi, consumer chưa |
| Registry từ chối | Thay đổi vi phạm compatibility mode |
| Thứ tự rollout sai | Deploy producer trước khi mọi consumer sẵn sàng |
| Cấu hình subject | Sai subject name strategy, trỏ nhầm registry/môi trường |
| Dữ liệu bất thường | Tombstone, rỗng, record test bắn nhầm vào production |

**Wire format** của Confluent serializer: 1 byte magic `0`, 4 byte schema ID (big-endian), rồi payload (Protobuf có
thêm message index). Gọi `JSON.parse` thẳng lên đó sẽ lỗi ngay ở byte đầu. (Bản Confluent mới còn cho phép đặt
định danh schema trong header: kiểm tra cấu hình serializer đang dùng.)

## Compatibility và thứ tự rollout

| Mode | Đảm bảo | Được phép (Avro) | Nâng trước |
|---|---|---|---|
| `BACKWARD` (mặc định) | Schema mới đọc được dữ liệu ghi bằng schema trước | Xoá field, thêm field **có default** | **Consumer** |
| `FORWARD` | Schema trước đọc được dữ liệu mới | Thêm field, xoá field **có default** | **Producer** |
| `FULL` | Cả hai | Thêm/xoá field có default | Tuỳ |
| `*_TRANSITIVE` | So với **mọi** version trước | Như trên | Như trên |
| `NONE` | Không kiểm tra | Tất cả | Tự chịu |

- Dưới `BACKWARD`, xoá field là **hợp lệ**. Nhưng consumer còn chạy schema cũ có thể không đọc được dữ liệu mới
  nếu field đó không có default. Đó là lý do phải nâng consumer trước.
- Mode không transitive chỉ so với version **ngay trước**. Replay từ đầu topic cần `BACKWARD_TRANSITIVE`.
- Protobuf nên dùng `BACKWARD_TRANSITIVE`. JSON Schema có quy tắc riêng, đừng suy từ Avro.
- Registry chỉ kiểm tra **cấu trúc**. Đổi `amount` từ đồng sang nghìn đồng vẫn qua.

Chi tiết: [Schema Registry](../04-ecosystem/02-schema-registry.md) và
[schema design](../03-design-and-architecture/04-schema-design-avro-protobuf-json.md).

## Tombstone, null và field thiếu

- **Tombstone** là record có key và `value = null`: yêu cầu xoá key trong topic compacted. Debezium mặc định phát
  event `op: "d"` rồi thêm một tombstone ([CDC](../04-ecosystem/05-debezium-cdc.md)).
- Tombstone bị dọn sau `delete.retention.ms` (24 giờ). Consumer dựng lại state chậm hơn thế có thể không thấy
  lệnh xoá.
- Event cũ trong topic **không có** field mới: code phải có default.
- TypeScript type không kiểm tra gì lúc chạy: `JSON.parse(x) as OrderCreated` chỉ là lời hứa.

Thử tạo tombstone:

```bash
echo "user-1:NULL" | kafka-console-producer.sh --bootstrap-server localhost:9092 --topic users \
  --property parse.key=true --property key.separator=: --property null.marker=NULL
```

## Workflow điều tra

1. Producer lỗi (serialize, 409) hay consumer lỗi (deserialize, dữ liệu sai)?
2. Lấy đúng `topic-partition-offset` từ log lỗi, xem byte thô:

```bash
kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic orders --partition 3 --offset 747 \
  --max-messages 1 --property print.key=true --property print.headers=true
```

3. Nếu dùng registry: đọc schema ID ở byte 1–4 rồi tra:

```bash
curl -s http://schema-registry:8081/schemas/ids/42
curl -s http://schema-registry:8081/subjects/orders-value/versions
curl -s http://schema-registry:8081/config/orders-value
```

Kiểm tra trước khi deploy:

```bash
curl -s -X POST -H 'Content-Type: application/vnd.schemaregistry.v1+json' \
  --data @new-schema.json \
  'http://schema-registry:8081/compatibility/subjects/orders-value/versions/latest?verbose=true'
```

(Các lệnh registry chưa chạy: container không có Schema Registry.)

4. Đối chiếu timeline deploy của producer và consumer.
5. Phân biệt: tạm thời (rollout chưa xong) hay vĩnh viễn (breaking). Record lỗi đã ghi **nằm lại trong log** tới
   hết retention, rollback producer không xoá nó.

## Consumer chịu lỗi trong TypeScript

Retry không chữa được dữ liệu hỏng. Đẩy sang DLQ cùng thông tin nguồn, rồi đi tiếp (chưa chạy):

```ts
type OrderCreated = { orderId: string; amount: number; currency: string }

function parseOrder(raw: Buffer): OrderCreated {
  const data: unknown = JSON.parse(raw.toString('utf8'))
  const o = data as Partial<OrderCreated>
  if (typeof o?.orderId !== 'string' || typeof o.amount !== 'number') {
    throw new TypeError('payload không đúng hợp đồng OrderCreated')
  }
  return { orderId: o.orderId, amount: o.amount, currency: o.currency ?? 'VND' } // default cho event cũ
}

await consumer.run({
  eachMessage: async ({ topic, partition, message }) => {
    if (message.value === null) return handleDeletion(message.key!.toString()) // tombstone

    let order: OrderCreated
    try {
      order = parseOrder(message.value)
    } catch (error) {
      await dlqProducer.send({
        topic: `${topic}.dlq`,
        messages: [{
          key: message.key,
          value: message.value,                 // giữ nguyên byte gốc
          headers: {
            ...message.headers,
            'x-source': `${topic}-${partition}-${message.offset}`,
            'x-error': error instanceof Error ? error.message : String(error),
          },
        }],
      })
      return                                    // send lỗi thì ném ra, record được đọc lại
    }
    await applyOrder(order)                     // lỗi tạm thời: để retry
  },
})
```

- Phân biệt **lỗi dữ liệu** (DLQ) và **lỗi hạ tầng** (retry). Registry không truy cập được là lỗi hạ tầng: đẩy
  hàng loạt vào DLQ lúc đó là sai.
- DLQ chứa dữ liệu gốc, áp dụng ACL và retention như topic nguồn.
- Nhớ alert DLQ.

Với NestJS `@EventPattern`, deserialize diễn ra trước handler, và mặc định value không phải JSON được giữ dạng
chuỗi: vẫn phải validate (ví dụ `ValidationPipe`, `zod`).

## Lỗi kích thước message

```text
org.apache.kafka.common.errors.RecordTooLargeException: The request included a message larger than the max
message size the server will accept.
```

| Giới hạn | Mặc định |
|---|---|
| `max.request.size` (producer Java) | 1.048.576 |
| `message.max.bytes` (broker) / `max.message.bytes` (topic) | 1.048.588 |

Trước khi tăng giới hạn, cân nhắc compression hoặc claim-check
([message size](../03-design-and-architecture/05-message-size-throughput-latency.md)).

## Lỗi thường gặp

- ❌ "Registry cho đăng ký là an toàn." ✅ Còn thứ tự rollout và ngữ nghĩa.
- ❌ "JSON không registry an toàn hơn vì linh hoạt." ✅ Không có gì chặn breaking change.
- ❌ Hạ về `NONE` để deploy được. ✅ Thêm field mới, hoặc topic mới (`orders.v2`) và migrate.
- ❌ Để auto-register schema ở production. ✅ Đăng ký qua CI (`auto.register.schemas=false`).
- ❌ `catch` rồi bỏ qua record. ✅ DLQ.
- ❌ Commit tiến qua record lỗi bằng tay mà không lưu lại nó.

## Ba tình huống

1. **Xoá field, producer deploy trước:** mode `BACKWARD` cho đăng ký (đúng luật), consumer cũ lỗi vì field đó
   không có default. Cách đúng: nâng consumer trước, hoặc dùng `FULL` nếu muốn thứ tự nào cũng được.
2. **Đổi `string` sang `int`:** registry từ chối. Giữ mode, thêm field mới, chuyển dần, rồi mới bỏ field cũ.
3. **CDC không xử lý tombstone:** consumer truy cập field trên `null` mỗi khi có row bị xoá và kẹt ở đó. Thêm
   nhánh xử lý xoá.

## Câu hỏi phỏng vấn

> [!question]- Producer đổi schema, consumer bắt đầu lỗi. Làm gì?
> Lấy offset lỗi, xem schema ID, so với schema consumer đang dùng, đối chiếu deploy, kiểm tra mode. Chặn tổn hại
> bằng DLQ hoặc dừng producer, rồi sửa theo đúng thứ tự.

> [!question]- `BACKWARD` thì deploy bên nào trước?
> Consumer: schema mới của consumer đọc được dữ liệu cũ. Không có đảm bảo consumer cũ đọc được dữ liệu mới.

> [!question]- Poison message là gì, xử lý sao?
> Record không bao giờ xử lý được, làm partition đứng. Giới hạn retry, đẩy DLQ kèm metadata, alert, sửa và replay.

## Tham khảo

- [Confluent — Schema evolution and compatibility](https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html)
- [Confluent — Serializers and deserializers](https://docs.confluent.io/platform/current/schema-registry/fundamentals/serdes-develop/index.html)
- [Kafka — Log compaction](https://kafka.apache.org/44/design/design/)

---

[← Rebalance storms](05-rebalance-storms.md) · [Good patterns →](../07-patterns-and-anti-patterns/01-good-patterns.md)
