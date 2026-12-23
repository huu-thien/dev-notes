---
title: "Schema Registry"
status: done
---

# Schema Registry

> [!summary] Tóm tắt 30 giây
> - Broker chỉ thấy bytes. **Schema Registry** là dịch vụ riêng lưu schema và **từ chối schema mới không tương thích**.
> - Message mang **schema ID**, không mang cả schema.
> - Mặc định compatibility là `BACKWARD`: consumer mới đọc được dữ liệu cũ, nên **nâng consumer trước**.
> - Registry kiểm tra **cấu trúc**, không kiểm tra **ý nghĩa**: đổi `amount` từ cent sang USD vẫn lọt.

## Mục lục

- [1. Vấn đề cần giải quyết](#1-vấn-đề-cần-giải-quyết)
- [2. Luồng hoạt động và wire format](#2-luồng-hoạt-động-và-wire-format)
- [3. Subject](#3-subject)
- [4. Compatibility](#4-compatibility)
- [5. Dùng từ TypeScript](#5-dùng-từ-typescript)
- [6. REST API và CI](#6-rest-api-và-ci)
- [7. Vận hành và governance](#7-vận-hành-và-governance)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Vấn đề cần giải quyết

Producer và consumer deploy độc lập, dữ liệu thì nằm trong log nhiều ngày. Không có registry, một thay đổi phá vỡ cấu trúc chỉ lộ ra khi consumer parse lỗi ở production. Registry chuyển "quy ước" thành **rào chắn thực thi lúc đăng ký schema**.

Registry không phải một phần của Apache Kafka. Bản phổ biến là Confluent Schema Registry (Confluent Community License); các lựa chọn khác gồm Apicurio Registry, Karapace, AWS Glue Schema Registry. Ba format được hỗ trợ: Avro, Protobuf, JSON Schema (so sánh ở [Schema design](../03-design-and-architecture/04-schema-design-avro-protobuf-json.md)).

## 2. Luồng hoạt động và wire format

```mermaid
sequenceDiagram
    participant P as Producer
    participant R as Schema Registry
    participant K as Kafka
    participant C as Consumer
    P->>R: Đăng ký hoặc tra schema
    R-->>P: schema ID (cache lại)
    P->>K: magic byte + ID + payload
    C->>K: Fetch
    C->>R: GET schema theo ID (lần đầu)
    R-->>C: schema (cache lại)
    C->>C: Deserialize
```

Định dạng mặc định là 1 magic byte `0x00`, 4 byte schema ID (big-endian), rồi payload (Protobuf có thêm danh sách message index trước payload). Confluent Platform 8.x có thêm tuỳ chọn đặt ID trong **header**; mặc định vẫn là tiền tố trong payload.

```ts
function encode(schemaId: number, payload: Buffer): Buffer {
  const header = Buffer.alloc(5);
  header.writeUInt8(0, 0);
  header.writeInt32BE(schemaId, 1);
  return Buffer.concat([header, payload]);
}

function decode(message: Buffer): { schemaId: number; payload: Buffer } {
  if (message.length < 5 || message.readUInt8(0) !== 0) {
    throw new Error(`Unknown magic byte: ${message[0]}`);
  }
  return { schemaId: message.readInt32BE(1), payload: message.subarray(5) };
}

const bytes = encode(42, Buffer.from('{"id":1}'));
console.log(bytes.subarray(0, 5).toString('hex')); // 000000002a
console.log(decode(bytes).schemaId); // 42
try { decode(Buffer.from('{"id":1}')); }
catch (e) { console.log((e as Error).message); } // Unknown magic byte: 123
```

`123` là ký tự `{`: ai đó ghi JSON trần vào topic mà consumer chờ định dạng registry. Đây là nguyên nhân số một của lỗi "Unknown magic byte".

Cache nghĩa là registry chết **không** làm dừng ngay producer và consumer đang chạy. Nhưng instance mới khởi động, hoặc schema ID chưa từng gặp, sẽ lỗi.

## 3. Subject

Compatibility được kiểm tra **trong một subject**. Schema mới của subject nhận một **version**; mỗi schema có một **ID**.

| Strategy | Subject | Dùng khi |
|---|---|---|
| `TopicNameStrategy` (mặc định) | `<topic>-key`, `<topic>-value` | Một topic một loại event |
| `RecordNameStrategy` | Tên record đầy đủ | Cùng một loại event đi qua nhiều topic |
| `TopicRecordNameStrategy` | `<topic>-<tên record>` | Nhiều loại event trong một topic để giữ ordering |

## 4. Compatibility

| Mode | Đảm bảo | Được phép (Avro) | Nâng trước |
|---|---|---|---|
| `BACKWARD` (mặc định) | Reader mới đọc data của version **liền trước** | Xoá field, thêm field **có default** | Consumer |
| `FORWARD` | Reader cũ (liền trước) đọc data mới | Thêm field, xoá field **có default** | Producer |
| `FULL` | Cả hai chiều | Chỉ thêm hoặc xoá field có default | Bất kỳ |
| `*_TRANSITIVE` | Như trên, so với **mọi** version | | |
| `NONE` | Không kiểm tra | Mọi thứ | Tự chịu |

> [!warning] Không transitive thì chỉ so với version liền trước
> Topic giữ dữ liệu lâu hoặc compacted chứa data của nhiều version cũ. Consumer đọc lại từ đầu cần `BACKWARD_TRANSITIVE`. Tài liệu Confluent khuyến nghị `BACKWARD_TRANSITIVE` cho Protobuf. Kafka Streams chỉ hỗ trợ tiến hoá kiểu backward.

Mô hình rút gọn để thấy quy tắc (record phẳng, không xét type promotion, alias, union):

```ts
type Field = { name: string; type: string; default?: unknown };
type Schema = Field[];

function canRead(reader: Schema, writer: Schema): string[] {
  const problems: string[] = [];
  for (const r of reader) {
    const w = writer.find((f) => f.name === r.name);
    if (!w && !('default' in r)) problems.push(`thiếu "${r.name}" và không có default`);
    if (w && w.type !== r.type) problems.push(`"${r.name}": ${w.type} -> ${r.type}`);
  }
  return problems;
}

const backward = (next: Schema, prev: Schema) => canRead(next, prev); // reader mới, data cũ
const forward = (next: Schema, prev: Schema) => canRead(prev, next); // reader cũ, data mới

const v1: Schema = [{ name: 'id', type: 'string' }, { name: 'amount', type: 'long' }];
const addWithDefault: Schema = [...v1, { name: 'tier', type: 'string', default: 'none' }];
const addRequired: Schema = [...v1, { name: 'tier', type: 'string' }];
const removeAmount: Schema = [v1[0]!];

for (const [label, next] of Object.entries({ addWithDefault, addRequired, removeAmount })) {
  console.log(label, { BACKWARD: backward(next, v1).length === 0, FORWARD: forward(next, v1).length === 0 });
}
// addWithDefault { BACKWARD: true, FORWARD: true }
// addRequired { BACKWARD: false, FORWARD: true }
// removeAmount { BACKWARD: true, FORWARD: false }
```

Những gì compatibility **không** bảo vệ:

- **Ngữ nghĩa**: đổi đơn vị, đổi ý nghĩa của `status` mà giữ tên và kiểu (hoặc đổi sang kiểu được phép promote, ví dụ Avro `int` sang `double`).
- **Chiều ngược lại của mode**: `BACKWARD` không hứa consumer cũ đọc được data mới. Ai deploy producer trước là có thể làm vỡ consumer.
- **Enum**: thêm symbol làm reader cũ lỗi nếu enum không khai báo `default`.
- **Ghi vòng qua registry**: producer không dùng serializer của registry vẫn ghi được bytes bất kỳ. Broker-side schema validation là tính năng của Confluent Server, và chỉ kiểm tra ID chứ không parse payload.

Cần thay đổi phá vỡ thật sự: tạo topic mới (`order.events.v2`), ghi song song hoặc chuyển đổi, chuyển consumer, rồi bỏ topic cũ.

## 5. Dùng từ TypeScript

Thư viện chính thức: `@confluentinc/schemaregistry` cùng `@confluentinc/kafka-javascript`. Đoạn sau theo README của thư viện, **chưa chạy** (không có registry trong môi trường kiểm chứng).

```ts
import { KafkaJS } from '@confluentinc/kafka-javascript';
import {
  SchemaRegistryClient, SerdeType, AvroSerializer, AvroDeserializer,
} from '@confluentinc/schemaregistry';

const registry = new SchemaRegistryClient({ baseURLs: ['http://localhost:8081'] });
const serializer = new AvroSerializer(registry, SerdeType.VALUE, { useLatestVersion: true });
const deserializer = new AvroDeserializer(registry, SerdeType.VALUE, {});

export async function publish(producer: KafkaJS.Producer, order: { id: string; amount: number }) {
  const value = await serializer.serialize('orders', order);
  await producer.send({ topic: 'orders', messages: [{ key: order.id, value }] });
}

export const read = (value: Buffer) => deserializer.deserialize('orders', value);
```

`useLatestVersion: true` nghĩa là ứng dụng **không tự đăng ký** schema, mà dùng version đã được pipeline CI đăng ký. Đó là cách nên làm ở production: tắt tự đăng ký để một bản build thử không đổi hợp đồng dữ liệu.

## 6. REST API và CI

```bash
curl http://localhost:8081/subjects
curl http://localhost:8081/subjects/orders-value/versions/latest

# Kiểm tra trước khi merge
curl -X POST -H 'Content-Type: application/vnd.schemaregistry.v1+json' \
  http://localhost:8081/compatibility/subjects/orders-value/versions/latest \
  -d @candidate.json   # {"schema": "<schema đã escape>", "schemaType": "AVRO"}

# Đặt mode cho một subject
curl -X PUT -H 'Content-Type: application/vnd.schemaregistry.v1+json' \
  http://localhost:8081/config/orders-value -d '{"compatibility":"FULL_TRANSITIVE"}'
```

Đặt bước compatibility check vào CI của repo chứa schema, đăng ký schema khi merge.

Từ Confluent Platform 8.4 có thêm Logical Types (khai báo schema bằng kiểu SQL), compatibility policy `LOGICAL`, data quality rule nhúng trong schema và liên kết topic với subject tường minh. Chưa chạy thử; một số phần thuộc gói trả phí, hãy kiểm tra license.

## 7. Vận hành và governance

- Dữ liệu schema nằm trong topic `_schemas`: **1 partition, compacted**, replication factor 3. Không đổi sang `delete`: mất schema là mất khả năng đọc dữ liệu.
- Chạy ít nhất 2 instance. Một instance làm leader nhận ghi, instance nào cũng phục vụ đọc.
- Xoá có hai mức: soft delete (ẩn khỏi danh sách, ID vẫn tra được) và hard delete (xoá hẳn). Đừng hard delete schema mà dữ liệu trên topic còn dùng.
- Mỗi subject có **một đội sở hữu**. Thay đổi schema qua code review, có người bên consumer nếu đổi ý nghĩa.
- Bật xác thực và phân quyền cho API ghi.

## 8. Lỗi thường gặp

❌ Hạ compatibility xuống `NONE` để "cho qua" khi bị từ chối, rồi quên đặt lại.
✅ Sửa schema (thêm field mới có default, giữ field cũ) hoặc tạo topic version mới.

❌ Deploy producer trước khi mode là `BACKWARD`.
✅ `BACKWARD`: consumer trước. `FORWARD`: producer trước.

❌ Đổi tên field và coi như đổi tên.
✅ Với Avro đó là xoá một field và thêm một field khác. Dùng `aliases` hoặc quy trình thêm, chuyển, bỏ. Với Protobuf tên đổi được nhưng **không tái sử dụng field number**, dùng `reserved`.

❌ Tin "registry báo compatible nghĩa là an toàn".
✅ Đó là lớp đầu. Thay đổi ngữ nghĩa cần review và contract test.

❌ Để mọi môi trường tự đăng ký schema.
✅ Chỉ CI đăng ký ở môi trường dùng chung.

## 9. Câu hỏi phỏng vấn

> [!question]- Schema Registry giải quyết điều gì Kafka không làm được?
> Broker không hiểu cấu trúc message. Registry giữ lịch sử schema và chặn thay đổi không tương thích ngay lúc đăng ký, trước khi dữ liệu hỏng vào topic.

> [!question]- BACKWARD và FORWARD khác nhau thế nào, nâng bên nào trước?
> BACKWARD: schema mới đọc được data cũ, nâng consumer trước. FORWARD: schema cũ đọc được data mới, nâng producer trước. FULL: thứ tự nào cũng được.

> [!question]- Registry sập thì chuyện gì xảy ra?
> Client đã cache schema vẫn chạy. Client mới khởi động hoặc gặp ID mới sẽ lỗi, và không đăng ký được schema mới.

> [!question]- Vì sao không nhúng schema vào từng message?
> Tốn băng thông và lưu trữ, nhất là message nhỏ. ID 4 byte cộng cache rẻ hơn nhiều.

## Tham khảo

- [Schema Registry](https://docs.confluent.io/platform/current/schema-registry/index.html)
- [Schema evolution and compatibility](https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html)
- [Wire format](https://docs.confluent.io/platform/current/schema-registry/fundamentals/serdes-develop/index.html)
- [confluent-kafka-javascript](https://github.com/confluentinc/confluent-kafka-javascript)

---

← [Kafka Connect](01-kafka-connect.md) · [Kafka Streams](03-kafka-streams.md) →
