// Chặng serialization và Schema Registry của CCDAK. Đối chiếu docs.confluent.io, kafka.apache.org/44 và đặc tả Avro 1.12 ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'schema',
  title: 'Serialization và Schema Registry',
  summary: 'Từ object thành byte: serializer, Avro, Protobuf, JSON Schema, Schema Registry, compatibility, subject và cách sống chung với poison pill.',
  nodes: [
    { id: 'cluster', kind: 'group', label: 'Kafka cluster', at: [0, 1], size: [5, 5], info: 'Broker chỉ lưu và chuyển byte, không hiểu nội dung key hay value.' },
    { id: 'prod', kind: 'function', label: 'Producer đơn hàng', at: [-7, -1], info: 'Ứng dụng tạo object Order.' },
    { id: 'ser', kind: 'function', label: 'Serializer', at: [-4.5, -1], info: 'Đổi object thành byte trước khi gửi.' },
    { id: 'topic', kind: 'queue', label: 'orders-P0', at: [0, 0], info: 'Lưu key và value dạng byte.' },
    { id: 'deser', kind: 'function', label: 'Deserializer', at: [4.5, -1], info: 'Đổi byte về object ở phía consumer.' },
    { id: 'cons', kind: 'function', label: 'Consumer kho', at: [7, -1], info: 'Consumer đang chạy code với schema hiện tại.' },
    { id: 'registry', kind: 'service', label: 'Schema Registry', at: [0, -5.5], info: 'Dịch vụ HTTP riêng, lưu schema và kiểm compatibility. Không nằm trong broker.' },
    { id: 'store', kind: 'queue', label: 'topic _schemas', at: [0, 2.2], info: 'Nơi Schema Registry lưu bền dữ liệu: một partition, compacted.' },
    { id: 'compat', kind: 'guard', label: 'Compatibility check', at: [-3.5, -5.5], info: 'Kiểm schema mới so với các version trước theo mode của subject.' },
    { id: 'ci', kind: 'container', label: 'CI/CD pipeline', at: [-7.5, -5.5], info: 'Kiểm tra và đăng ký schema trước khi triển khai ứng dụng.' },
    { id: 'cons2', kind: 'function', label: 'Consumer báo cáo', at: [7, 2], info: 'Một consumer khác, nâng cấp theo lịch riêng.' },
    { id: 'raw', kind: 'function', label: 'Script gửi JSON thô', at: [-7, 3], info: 'Công cụ gửi chuỗi JSON bằng StringSerializer, không qua Schema Registry.' },
    { id: 'dlq', kind: 'queue', label: 'orders.DLQ', at: [0, 6], info: 'Giữ byte nguyên gốc của record không giải mã được.' },
  ],
  lessons: [
    {
      id: 'serializer',
      title: '1. Serializer và deserializer',
      body: `
## Kafka chỉ thấy byte
Broker không biết value là JSON hay Avro. Producer phải **serialize**, consumer phải **deserialize** đúng cách tương ứng.

~~~properties
# producer
key.serializer=org.apache.kafka.common.serialization.StringSerializer
value.serializer=org.apache.kafka.common.serialization.ByteArraySerializer
# consumer
key.deserializer=org.apache.kafka.common.serialization.StringDeserializer
value.deserializer=org.apache.kafka.common.serialization.ByteArrayDeserializer
~~~

## Có sẵn trong Kafka
String, ByteArray, Integer, Long, Double, UUID... (gói org.apache.kafka.common.serialization). Kafka không kèm serializer Avro; serializer Avro, Protobuf, JSON Schema dùng Schema Registry là của Confluent.

## Tự viết
~~~java
public class OrderSerializer implements Serializer<Order> {
  public byte[] serialize(String topic, Order o) {
    if (o == null) return null;
    return (o.id() + "," + o.total()).getBytes(UTF_8);
  }
}
~~~
Cách này dễ vỡ: thêm một trường là mọi consumer phải đổi cùng lúc.

## null có ý nghĩa
Value null trong topic compacted là **tombstone**: đánh dấu xóa key. Serializer phải trả null, không phải chuỗi "null".

## Key cũng được serialize
Partition được tính từ **byte** của key. Đổi serializer của key (ví dụ String sang Avro) làm cùng một mã đơn rơi vào partition khác, phá thứ tự.

## Ví dụ kích thước
| Cách mã hóa một đơn hàng nhỏ (ước lượng minh họa) | Byte |
|---|---|
| JSON có tên trường | khoảng 120 |
| Binary theo schema | khoảng 40 |

1 triệu record/giờ: chênh khoảng 80 MB mỗi giờ trước khi nén.

## Lỗi serialize và lỗi deserialize khác nhau
| | Serialize | Deserialize |
|---|---|---|
| Xảy ra ở | \`send()\`, trước khi rời producer | \`poll()\`, sau khi dữ liệu đã nằm trong log |
| Hậu quả | Record không được gửi | Consumer kẹt tại offset đó |
| Sửa | Sửa code rồi gửi lại | Record xấu vẫn còn, phải vượt qua |

Vì record trong log **không sửa được**, chặn lỗi ở phía ghi luôn rẻ hơn.

## Header
Record còn có header dạng key-value byte, hợp cho metadata như trace id hay loại sự kiện mà không phải giải mã value. Serializer không tự xử lý header cho bạn.

## Kích thước
Serialize xong rồi mới tới batching và nén. Record vượt \`max.request.size\` hoặc giới hạn của topic bị từ chối; payload lớn nên lưu ở ngoài và gửi tham chiếu.

## Mẹo đề thi
- "Consumer nhận dữ liệu rác hoặc lỗi khi giải mã" → serializer và deserializer không khớp.
- "Xóa một key trong topic compacted" → gửi value null.

## Bẫy thường gặp
- Tưởng broker từ chối record sai định dạng. Broker Apache Kafka không kiểm nội dung.
- Đổi kiểu serializer của topic đang chạy mà không tính tới dữ liệu cũ còn trong log.
`,
      focus: ['prod', 'ser', 'topic', 'deser', 'cons'],
      adds: ['cluster', 'prod', 'ser', 'topic', 'deser', 'cons'],
      flows: [
        { label: 'Object thành byte rồi thành object', path: ['prod', 'ser', 'topic', 'deser', 'cons'], ok: true, note: 'Hai đầu phải thống nhất cách mã hóa.' },
      ],
    },
    {
      id: 'formats',
      title: '2. Avro, Protobuf, JSON Schema',
      body: `
## Vì sao cần schema
Schema là hợp đồng giữa producer và consumer: tên trường, kiểu, giá trị mặc định.

| | Avro | Protobuf | JSON Schema |
|---|---|---|---|
| Mã hóa | Binary gọn | Binary gọn | Text JSON |
| Định danh trường | Theo **tên** | Theo **số field** | Theo tên |
| Schema viết bằng | JSON | File .proto | JSON |
| Đọc bằng mắt | Không | Không | Có |

Schema Registry hỗ trợ cả ba; schemaType mặc định là AVRO.

## Avro
~~~json
{"type": "record", "name": "Order", "namespace": "shop",
 "fields": [
   {"name": "id", "type": "string"},
   {"name": "total", "type": "double"},
   {"name": "coupon", "type": ["null", "string"], "default": null}
 ]}
~~~
Trường tùy chọn: union với "null" đứng đầu và default null.

Avro giải mã cần **writer schema** (lúc ghi) và **reader schema** (lúc đọc). Quy tắc:
- Trường chỉ writer có: bị bỏ qua.
- Trường chỉ reader có: dùng default; **không có default thì lỗi**.
- Nâng kiểu được: int → long → float → double; string và bytes đổi qua lại.

## Protobuf
~~~proto
syntax = "proto3";
message Order {
  string id = 1;
  double total = 2;
}
~~~
Số field là định danh trên đường truyền: **đừng dùng lại số** đã bỏ.

## Generic và specific (Avro)
| | GenericRecord | SpecificRecord |
|---|---|---|
| Code generation | Không | Có |
| Kiểm kiểu lúc compile | Không | Có |
| Config consumer | mặc định | \`specific.avro.reader=true\` |

## Chọn format nào
| Nhu cầu | Gợi ý |
|---|---|
| Pipeline dữ liệu, tiến hóa schema thường xuyên | Avro |
| Đã dùng gRPC, nhiều ngôn ngữ | Protobuf |
| Dữ liệu đang là JSON, cần thêm ràng buộc | JSON Schema |

JSON Schema kiểm tra cấu trúc nhưng payload vẫn là text nên lớn hơn. Quy tắc tương thích của nó phụ thuộc việc schema có cho thêm thuộc tính ngoài khai báo hay không (\`additionalProperties\`).

## Enum trong Avro
Reader gặp symbol nó không biết sẽ dùng default của enum nếu có, không thì lỗi. Khai default cho enum từ version đầu nếu dự định thêm giá trị.

## Mẹo đề thi
"Consumer nhận GenericRecord thay vì class Order" → thiếu \`specific.avro.reader=true\`.

## Bẫy thường gặp
- Thêm trường Avro không có default rồi mong đọc được dữ liệu cũ.
- Đổi tên trường như đổi biến: với Avro đó là xóa một trường và thêm trường khác (trừ khi dùng alias).
`,
      focus: ['ser', 'deser'],
      adds: [],
      flows: [
        { label: 'Serializer Avro ghi binary', path: ['prod', 'ser', 'topic'], ok: true, note: 'Tên trường không lặp lại trong mỗi record.' },
      ],
    },
    {
      id: 'registry',
      title: '3. Schema Registry hoạt động thế nào',
      body: `
## Vai trò
Dịch vụ REST riêng (thường cổng 8081), do Confluent phát triển. Lưu schema, cấp **schema ID**, kiểm compatibility. Dữ liệu bền nằm trong topic \`_schemas\` (một partition, compacted). Kiến trúc **single primary**: chỉ primary cấp ID.

## Ba khái niệm
| Khái niệm | Ý nghĩa |
|---|---|
| Subject | Phạm vi tiến hóa, giữ danh sách version và mode riêng |
| Version | Thứ tự trong một subject: 1, 2, 3... |
| Schema ID | Định danh **toàn cục** của một định nghĩa schema |

Cùng một schema ID có thể là version 1 ở subject này và version 3 ở subject khác.

## Wire format
| Byte | Nội dung |
|---|---|
| 0 | Magic/version byte (0 khi ID nằm trong payload) |
| 1-4 | Schema ID |
| (Protobuf) | Message index |
| còn lại | Dữ liệu đã mã hóa |

Nghĩa là record chỉ mang **5 byte** thông tin schema, không mang cả schema. Phiên bản mới còn có tùy chọn đưa schema GUID vào header.

## Luồng
1. Serializer tra hoặc đăng ký schema, lấy ID (có cache).
2. Ghi ID cùng dữ liệu.
3. Deserializer đọc ID, lấy writer schema từ registry (có cache), giải mã.

~~~properties
value.serializer=io.confluent.kafka.serializers.KafkaAvroSerializer
value.deserializer=io.confluent.kafka.serializers.KafkaAvroDeserializer
schema.registry.url=http://localhost:8081
~~~

## Ví dụ
1 triệu record cùng một schema: registry chỉ bị hỏi vài lần nhờ cache, không phải 1 triệu lần.

## Nhiều instance
Mọi instance đều phục vụ đọc từ cache của mình, được nạp bằng cách đọc topic \`_schemas\`. Yêu cầu ghi tới instance phụ được chuyển cho primary. Vì dữ liệu nằm trong Kafka, thay một instance không mất schema; nhưng xóa topic \`_schemas\` là mất tất cả, nên đặt replication factor cao cho nó.

## Vì sao dùng ID thay vì gửi schema
Avro file mang schema một lần cho cả file. Trong Kafka mỗi record đứng riêng, gửi kèm schema vài KB cho record vài chục byte là quá lãng phí.

## Ngoài Java
Client Python, Go, .NET của Confluent cũng dùng cùng wire format, nên producer Java và consumer Python đọc được nhau miễn cùng registry.

## Mẹo đề thi
- "Schema lưu ở đâu" → topic \`_schemas\`.
- Đọc topic Avro bằng console consumer thường ra ký tự lạ; dùng kafka-avro-console-consumer.

## Bẫy thường gặp
- Nghĩ broker tự gọi Schema Registry. Chính serializer và deserializer ở client gọi.
- Dùng StringDeserializer cho dữ liệu có magic byte.
`,
      focus: ['registry', 'store', 'ser', 'deser'],
      adds: ['registry', 'store'],
      flows: [
        { label: 'Đăng ký và lưu schema', path: ['ser', 'registry', 'store'], ok: true, note: 'Registry trả về schema ID.' },
        { label: 'Gửi record kèm ID', path: ['prod', 'ser', 'topic'], ok: true, note: 'Chỉ ID đi cùng dữ liệu.' },
        { label: 'Consumer tra schema theo ID', path: ['topic', 'deser', 'registry'], ok: true, note: 'Kết quả được cache.' },
      ],
    },
    {
      id: 'compatibility',
      title: '4. Compatibility mode',
      body: `
## Bảy mode
| Mode | So với | Đảm bảo | Nâng cấp trước |
|---|---|---|---|
| **BACKWARD** (mặc định) | Version mới nhất | Schema mới đọc được dữ liệu cũ | Consumer |
| BACKWARD_TRANSITIVE | Mọi version | Như trên | Consumer |
| FORWARD | Version mới nhất | Schema cũ đọc được dữ liệu mới | Producer |
| FORWARD_TRANSITIVE | Mọi version | Như trên | Producer |
| FULL | Version mới nhất | Cả hai chiều | Tùy ý |
| FULL_TRANSITIVE | Mọi version | Cả hai chiều | Tùy ý |
| NONE | Không kiểm | Không đảm bảo | Tự lo |

## Thay đổi nào được phép (Avro)
| Thay đổi | BACKWARD | FORWARD | FULL |
|---|---|---|---|
| Thêm trường **có** default | Được | Được | Được |
| Xóa trường **có** default | Được | Được | Được |
| Thêm trường **không** default | Không | Được | Không |
| Xóa trường **không** default | Được | Không | Không |

Cách nhớ: ai là **reader** thì phải có đủ default cho trường mình không nhận được.

## Transitive
v1 có trường note với default. v2 xóa note. v3 thêm lại note với **kiểu khác**, có default. BACKWARD chỉ so v3 với v2 nên qua; consumer v3 có thể không đọc được dữ liệu v1. BACKWARD_TRANSITIVE chặn được.

Topic giữ dữ liệu lâu, có consumer đọc lại từ đầu → nên dùng biến thể transitive.

## Đặt mode
~~~bash
curl -X PUT http://localhost:8081/config/orders-value \\
  -H "Content-Type: application/vnd.schemaregistry.v1+json" \\
  -d '{"compatibility": "FULL_TRANSITIVE"}'
~~~
\`PUT /config\` là mức toàn cục; mức subject ghi đè.

## Ghi chú theo format
Protobuf: khuyến nghị BACKWARD_TRANSITIVE. Kafka Streams chỉ hỗ trợ các mode BACKWARD và FULL (cả biến thể transitive).

## Chọn mode theo tổ chức
| Bối cảnh | Mode hợp lý |
|---|---|
| Một đội sở hữu cả hai phía | BACKWARD |
| Producer phát hành nhanh, consumer chậm | FORWARD |
| Nhiều đội độc lập | FULL hoặc FULL_TRANSITIVE |

## Mode thuộc subject
Hai topic có thể dùng hai mức khác nhau. Xóa cấu hình mức subject thì nó quay về mức toàn cục.

## Cái registry không làm
Registry chỉ kiểm khi **đăng ký**. Record gửi bằng StringSerializer không đi qua nó, nên compatibility không bảo vệ được topic khỏi producer không dùng serializer tương ứng.

Đổi sang mode chặt hơn không kiểm lại các version đã đăng ký trước đó.

## Mẹo đề thi
"Nâng consumer trước" → BACKWARD. "Nâng producer trước, consumer cũ vẫn đọc được" → FORWARD.

## Bẫy thường gặp
- Đảo nghĩa BACKWARD và FORWARD.
- Đặt NONE để "sửa" lỗi 409 rồi làm hỏng consumer.
`,
      focus: ['registry', 'compat'],
      adds: ['compat'],
      flows: [
        { label: 'Schema mới tương thích', path: ['ser', 'registry', 'compat', 'registry', 'store'], ok: true, note: 'Được cấp version mới.' },
        { label: 'Thêm trường không default ở BACKWARD', path: ['ser', 'registry', 'compat'], ok: false, note: 'Registry trả 409 Incompatible schema.' },
      ],
    },
    {
      id: 'registration',
      title: '5. Đăng ký schema: auto hay CI/CD',
      body: `
## Config của serializer
| Config | Mặc định | Ý nghĩa |
|---|---|---|
| \`auto.register.schemas\` | true | Serializer tự đăng ký schema lạ |
| \`use.latest.version\` | false | Dùng version mới nhất của subject; chỉ có tác dụng khi auto register **tắt** |

Trên production, thường đặt \`auto.register.schemas=false\` và đăng ký schema qua pipeline, để schema được review trước khi có dữ liệu.

## REST API cần biết
| Request | Việc |
|---|---|
| POST /subjects/{subject}/versions | Đăng ký |
| POST /compatibility/subjects/{subject}/versions/latest | Thử tương thích, không đăng ký |
| GET /subjects | Liệt kê subject |
| GET /schemas/ids/{id} | Lấy schema theo ID |
| GET, PUT /config/{subject} | Xem, đặt compatibility |

~~~bash
curl -X POST \\
  "http://localhost:8081/compatibility/subjects/orders-value/versions/latest?verbose=true" \\
  -H "Content-Type: application/vnd.schemaregistry.v1+json" \\
  -d @new-schema-request.json
~~~
Trả về is_compatible, kèm lý do khi verbose=true.

## Mã trả về
| Mã | Ý nghĩa |
|---|---|
| 409 | Schema không tương thích |
| 422 | Schema không hợp lệ (error code 42201) |

Đăng ký lại đúng schema đã có: trả ID cũ, **không** tạo version mới.

## Xóa
DELETE mặc định là **soft delete**; thêm permanent=true mới xóa hẳn (sau khi soft delete). Xóa hẳn schema còn được dữ liệu trong topic tham chiếu sẽ khiến consumer không giải mã được.

## Schema references
Schema có thể tham chiếu schema khác (tên, subject, version). Đăng ký schema được tham chiếu **trước**.

## Cache ở serializer
Serializer nhớ ID của schema đã dùng, nên đăng ký hoặc tra cứu chỉ xảy ra ở lần đầu. Vì vậy lỗi tương thích thường xuất hiện ngay ở record đầu tiên sau khi triển khai.

## Một pipeline điển hình
1. Pull request sửa file \`.avsc\`.
2. CI gọi endpoint compatibility với registry của môi trường đích.
3. Sau khi merge, CI đăng ký schema.
4. Triển khai ứng dụng theo thứ tự mà mode yêu cầu.

Có thể dùng Schema Registry Maven plugin cho bước 2 và 3.

## Phân quyền
Môi trường dev có thể bật auto register cho nhanh. Production nên giới hạn ai được ghi vào registry, ngoài việc tắt cờ ở client, vì cờ client có thể bị cấu hình sai.

## Mẹo đề thi
- "Chặn ứng dụng tự ý đổi schema trên production" → tắt auto register, đăng ký trong CI/CD.
- "Kiểm tra trước khi merge" → endpoint compatibility.

## Bẫy thường gặp
- Đặt \`use.latest.version=true\` mà quên tắt auto register: không có tác dụng.
`,
      focus: ['ci', 'registry', 'compat'],
      adds: ['ci'],
      flows: [
        { label: 'CI thử compatibility rồi đăng ký', path: ['ci', 'compat', 'registry', 'store'], ok: true, note: 'Lỗi được phát hiện trước khi triển khai.' },
        { label: 'Thay đổi phá vỡ bị chặn ở pipeline', path: ['ci', 'compat'], ok: false, note: 'Build thất bại, không có dữ liệu xấu trong topic.' },
      ],
    },
    {
      id: 'subject-strategy',
      title: '6. Subject name strategy',
      body: `
## Subject được đặt tên thế nào
| Strategy | Subject của value | Ý nghĩa |
|---|---|---|
| **TopicNameStrategy** (mặc định) | orders-value | Một dòng tiến hóa cho mỗi topic |
| RecordNameStrategy | shop.OrderCreated | Theo tên record đầy đủ, không phụ thuộc topic |
| TopicRecordNameStrategy | orders-shop.OrderCreated | Theo cả topic và record |

Key tương ứng: orders-key.

~~~properties
value.subject.name.strategy=io.confluent.kafka.serializers.subject.TopicRecordNameStrategy
~~~
Đặt riêng cho key bằng \`key.subject.name.strategy\`.

## Nhiều loại sự kiện trong một topic
Cần giữ thứ tự giữa OrderCreated, OrderPaid, OrderCancelled của một đơn → để chung topic, key là mã đơn. Với TopicNameStrategy, schema thứ hai phải tương thích với schema thứ nhất, thường sẽ bị từ chối. Hai lối ra:

| Cách | Làm gì |
|---|---|
| Đổi strategy | TopicRecordNameStrategy: mỗi loại có subject riêng trong topic |
| Union với references | Giữ TopicNameStrategy, đăng ký một union tham chiếu các event |

Với cách union, producer cần:
~~~properties
auto.register.schemas=false
use.latest.version=true
~~~
để một event đơn lẻ không thay union làm schema mới nhất.

## Chọn cái nào
| Nhu cầu | Strategy |
|---|---|
| Một topic một kiểu dữ liệu | TopicNameStrategy |
| Cùng một kiểu record dùng ở nhiều topic, tiến hóa chung | RecordNameStrategy |
| Nhiều kiểu trong topic, mỗi topic tiến hóa độc lập | TopicRecordNameStrategy |

## Ví dụ
Topic orders có 3 loại event, dùng TopicRecordNameStrategy: registry có 3 subject, mỗi subject có version riêng.

## Tên subject quyết định phạm vi kiểm tra
Compatibility chỉ so các version **trong cùng subject**. Hai subject khác nhau tiến hóa độc lập, kể cả khi nội dung giống hệt.

| Tình huống | TopicName | RecordName | TopicRecordName |
|---|---|---|---|
| Schema thứ hai khác hẳn vào cùng topic | Thường bị từ chối | Được | Được |
| Cùng record ở hai topic | Hai subject | Một subject | Hai subject |

## Consumer nhiều loại sự kiện
Consumer phải rẽ nhánh theo class hoặc tên record sau khi giải mã, và nên có nhánh mặc định cho loại chưa biết để producer thêm loại mới không làm nó sập.

\`\`\`java
if (value instanceof OrderPaid paid) handlePaid(paid);
\`\`\`

## Mẹo đề thi
"Nhiều event type trong một topic, giữ thứ tự" → RecordNameStrategy/TopicRecordNameStrategy hoặc union, không phải tách nhiều topic.

## Bẫy thường gặp
- Đổi strategy giữa chừng: subject mới, lịch sử compatibility bắt đầu lại.
- Producer và các công cụ khác cấu hình strategy không thống nhất.
`,
      focus: ['registry', 'topic', 'ser'],
      adds: [],
      flows: [
        { label: 'Subject suy ra từ cấu hình serializer', path: ['prod', 'ser', 'registry'], ok: true, note: 'Mặc định là tên topic cộng -value.' },
      ],
    },
    {
      id: 'evolution',
      title: '7. Triển khai thay đổi schema',
      body: `
## Thứ tự rollout
| Mode | Bước 1 | Bước 2 |
|---|---|---|
| BACKWARD | Nâng mọi consumer | Nâng producer |
| FORWARD | Nâng mọi producer | Nâng consumer |
| FULL | Bất kỳ | Bất kỳ |

## Ví dụ: thêm trường currency (BACKWARD)
~~~json
{"name": "currency", "type": "string", "default": "VND"}
~~~
1. CI kiểm compatibility, đăng ký version mới.
2. Triển khai consumer kho và consumer báo cáo với schema mới. Đọc record cũ: currency nhận "VND".
3. Triển khai producer. Record mới mang ID mới.

Trong lúc chuyển, topic chứa **hai** loại record. Mỗi record tự mang schema ID nên consumer giải mã đúng từng cái.

## Thay đổi phá vỡ
Đổi total từ string sang double: không promote được, registry từ chối. Cách làm an toàn:

| Bước | Việc |
|---|---|
| 1 | Tạo topic mới, ví dụ orders.v2 |
| 2 | Chuyển đổi dữ liệu (Streams hoặc producer ghi cả hai) |
| 3 | Chuyển dần consumer |
| 4 | Ngừng topic cũ |

Hoặc dùng cách "mở rộng rồi thu hẹp": thêm trường mới có default, chuyển consumer sang đọc nó, sau đó mới bỏ trường cũ.

## Đổi tên trường
Avro hỗ trợ **aliases** ở reader schema để nhận dữ liệu ghi bằng tên cũ. Consumer dùng schema cũ vẫn không biết tên mới, nên cần tính chiều forward.

## Nhiều consumer
Với BACKWARD, chỉ được nâng producer khi **tất cả** consumer đã sẵn sàng. Có nhiều đội không kiểm soát được thì FULL hoặc FULL_TRANSITIVE an toàn hơn.

## Đọc lại dữ liệu cũ
Consumer mới triển khai, reset về earliest, sẽ gặp record ghi bằng mọi version còn trong log. Đó là lý do transitive quan trọng với topic compacted hoặc retention dài.

## Danh sách rà trước khi phát hành
| Câu hỏi | Nếu chưa chắc |
|---|---|
| Trường mới có default hợp lý chưa | Thêm default |
| Ai đang đọc topic này | Kiểm danh sách consumer group |
| Rollback thì consumer cũ đọc được record mới không | Cần cả chiều forward |

## Rollback
Lùi producer thường an toàn, nhưng record đã ghi bằng schema mới vẫn nằm trong topic. Consumer phải tiếp tục đọc được chúng cho tới khi retention xóa đi.

## Mẹo đề thi
"Không biết thứ tự các đội deploy" → FULL: chỉ thêm và xóa trường có default.

## Bẫy thường gặp
- Đăng ký thành công rồi tưởng mọi thứ ổn: registry kiểm cấu trúc, không kiểm ý nghĩa (đổi đơn vị từ đồng sang nghìn đồng vẫn qua).
`,
      focus: ['cons', 'cons2', 'prod', 'registry'],
      adds: ['cons2'],
      flows: [
        { label: 'Consumer mới đọc record cũ', path: ['topic', 'deser', 'cons'], ok: true, note: 'Trường thiếu được điền default.' },
        { label: 'Consumer thứ hai nâng cấp sau', path: ['topic', 'cons2'], ok: true, note: 'Cần xong trước khi producer đổi, nếu dùng BACKWARD mà thay đổi không forward compatible.' },
      ],
    },
    {
      id: 'poison-pill',
      title: '8. Poison pill và lỗi giải mã',
      body: `
## Poison pill là gì
Record mà deserializer **không bao giờ** giải mã được: chuỗi JSON thô trong topic Avro, sai serializer, byte hỏng, schema đã bị xóa hẳn.

Lỗi xảy ra **bên trong poll()**, trước khi code xử lý của bạn chạy. Position đứng ở record đó, \`poll()\` sau lại gặp đúng nó: partition kẹt.

## Xử lý trong Java client
\`poll()\` ném \`RecordDeserializationException\`, cho biết partition, offset và byte gốc.

~~~java
try {
  records = consumer.poll(Duration.ofMillis(500));
} catch (RecordDeserializationException e) {
  sendToDlq(e.topicPartition(), e.offset(),
            e.keyBuffer(), e.valueBuffer());
  consumer.seek(e.topicPartition(), e.offset() + 1);
}
~~~
\`sendToDlq\` là hàm của ứng dụng, ghi bằng ByteArraySerializer để giữ nguyên byte.

## Cách khác
Deserialize trong code ứng dụng: nhận \`byte[]\` bằng ByteArrayDeserializer rồi tự giải mã trong try/catch.

| Công cụ | Cơ chế |
|---|---|
| Kafka Streams | \`deserialization.exception.handler\` (log và đi tiếp, hoặc dừng) |
| Kafka Connect | \`errors.tolerance=all\`; DLQ cho sink |

## Không phải mọi lỗi đều là poison pill
| Lỗi | Bản chất |
|---|---|
| Registry tạm không truy cập được | Tạm thời: **đừng** skip, thử lại |
| Magic byte lạ | Poison pill |
| Thiếu quyền tới registry | Cấu hình: sửa rồi chạy lại |

Skip mù mọi \`RecordDeserializationException\` khi registry sập có thể vứt cả loạt record tốt. Hãy xem nguyên nhân gốc (cause).

## Phòng ngừa
- ACL: chỉ service hợp lệ được ghi vào topic.
- Mọi producer dùng serializer có Schema Registry.
- Tắt auto register, giữ compatibility.

## Theo dõi
Đếm số record vào DLQ và cảnh báo ngay khi khác 0. Một dòng tăng đột ngột thường báo hiệu một producer mới cấu hình sai, cần sửa ở nguồn chứ không chỉ dọn ở đích.

## Xem record lỗi
\`\`\`bash
kafka-console-consumer.sh --bootstrap-server b1:9092 \\
  --topic orders --partition 0 --offset 1287 --max-messages 1
\`\`\`
Thấy văn bản JSON đọc được trong topic Avro là biết ngay producer nào đó bỏ qua serializer.

## Sau khi sửa
Record trong DLQ có thể được chuyển đổi đúng định dạng rồi gửi lại vào topic gốc; chấp nhận rằng nó đến **sau** các record cùng key đã xử lý, nên logic nghiệp vụ phải chịu được điều đó.

## Mẹo đề thi
"Consumer lặp lỗi deserialization ở cùng offset" → bắt exception rồi seek qua, hoặc đưa sang DLQ. Restart không giải quyết.

## Bẫy thường gặp
- Đặt try/catch quanh vòng xử lý record trong khi lỗi ném từ \`poll()\`.
`,
      focus: ['raw', 'topic', 'deser', 'dlq'],
      adds: ['raw', 'dlq'],
      flows: [
        { label: 'JSON thô lọt vào topic', path: ['raw', 'topic'], ok: true, note: 'Broker nhận vì chỉ thấy byte.' },
        { label: 'Deserializer Avro thất bại', path: ['topic', 'deser'], ok: false, note: 'Không có magic byte và schema ID hợp lệ.' },
        { label: 'Đưa byte gốc sang DLQ rồi seek qua', path: ['topic', 'deser', 'dlq'], ok: true, note: 'Partition chạy tiếp.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'registry-down',
      title: 'Schema Registry ngừng hoạt động',
      question: 'Registry sập. Producer và consumer đang chạy có dừng ngay không?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'Gửi và nhận', path: ['prod', 'ser', 'topic', 'deser', 'cons'], ok: true, note: 'Schema đã được cache.' }],
          explanation: 'Client chỉ gọi registry khi gặp schema hoặc ID chưa có trong cache.',
        },
        {
          label: 'Registry sập',
          failed: ['registry'],
          flows: [
            { label: 'Schema đã cache vẫn chạy', path: ['prod', 'ser', 'topic', 'deser', 'cons'], ok: true, note: 'Không cần hỏi lại registry.' },
            { label: 'Consumer mới khởi động', path: ['topic', 'deser', 'registry'], ok: false, note: 'Cache rỗng, không lấy được writer schema.' },
          ],
          explanation: 'Phần đã cache tiếp tục chạy; client restart hoặc schema mới sẽ lỗi. Đây là lỗi tạm thời: không được skip record. Chạy nhiều instance registry để tránh.',
        },
      ],
    },
    {
      id: 'poison',
      title: 'Một chuỗi JSON làm kẹt partition',
      question: 'Ai đó dùng script gửi JSON thô vào topic Avro. Consumer phản ứng thế nào?',
      steps: [
        {
          label: 'Record xấu vào topic',
          failed: [],
          flows: [
            { label: 'Script ghi được', path: ['raw', 'topic'], ok: true, note: 'Không có kiểm tra ở broker.' },
            { label: 'poll() ném lỗi', path: ['topic', 'deser'], ok: false, note: 'Cùng offset lặp lại mỗi lần.' },
          ],
          explanation: 'Lag partition tăng dù consumer vẫn sống. Restart không giúp vì record vẫn nằm đó.',
        },
        {
          label: 'Cách ly record',
          failed: [],
          flows: [{ label: 'Ghi DLQ và seek qua', path: ['topic', 'deser', 'dlq'], ok: true, note: 'Offset tiến một bước.' }],
          explanation: 'Sau đó chặn nguyên nhân: ACL ghi cho topic, bắt công cụ dùng serializer đúng.',
        },
      ],
    },
    {
      id: 'breaking-change',
      title: 'Producer đổi schema phá vỡ',
      question: 'Một đội thêm trường bắt buộc không default trong khi subject để BACKWARD. Khác gì giữa auto register và CI/CD?',
      steps: [
        {
          label: 'Auto register trên production',
          failed: [],
          flows: [{ label: 'send() thất bại lúc chạy', path: ['prod', 'ser', 'registry', 'compat'], ok: false, note: 'Registry trả 409, serializer ném exception.' }],
          explanation: 'Dữ liệu xấu không vào topic, nhưng sự cố chỉ lộ ra sau khi đã triển khai.',
        },
        {
          label: 'Kiểm ở pipeline',
          failed: [],
          flows: [{ label: 'Build bị chặn', path: ['ci', 'compat'], ok: false, note: 'Chưa có gì được triển khai.' }],
          explanation: 'Gọi endpoint compatibility trong CI, rồi sửa bằng cách thêm default hợp lý.',
        },
        {
          label: 'Sau khi thêm default',
          failed: [],
          flows: [{ label: 'Đăng ký thành công', path: ['ci', 'compat', 'registry', 'store'], ok: true, note: 'Version mới được cấp.' }],
          explanation: 'Nâng consumer trước rồi tới producer.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'schema-q1',
      domain: 1,
      stem: 'Subject orders-value dùng BACKWARD. Muốn thêm một trường vào schema Avro. Điều kiện nào để được chấp nhận?',
      options: [
        'Trường mới cần có default',
        'Trường mới phải đứng đầu danh sách fields',
        'Trường mới phải có kiểu string',
        'Trường mới phải trùng tên một trường cũ',
      ],
      answer: [0],
      why: [
        'Reader mới đọc dữ liệu cũ sẽ lấy default cho trường còn thiếu.',
        'Avro khớp trường theo tên, không theo vị trí.',
        'Kiểu nào cũng được.',
        'Tên trường trong record phải duy nhất.',
      ],
    },
    {
      id: 'schema-q2',
      domain: 1,
      stem: 'Subject đang để BACKWARD (mặc định). Trong rollout nên nâng cấp phía nào trước?',
      options: [
        'Producer trước, consumer sau',
        'Consumer trước, producer sau',
        'Schema Registry trước, rồi producer',
        'Bắt buộc nâng cả hai cùng một lúc',
      ],
      answer: [1],
      why: [
        'Đó là thứ tự của FORWARD.',
        'Schema mới đọc được dữ liệu cũ nên consumer đi trước an toàn.',
        'Đổi schema không đòi nâng registry.',
        'Compatibility tồn tại để không cần làm vậy.',
      ],
    },
    {
      id: 'schema-q3',
      domain: 1,
      stem: 'Consumer không thể nâng cấp trong vài tháng, producer phải phát hành schema mới ngay, và consumer cũ vẫn phải đọc được. Chọn mode nào?',
      options: ['BACKWARD', 'NONE', 'FORWARD', 'BACKWARD_TRANSITIVE'],
      answer: [2],
      why: [
        'BACKWARD đảm bảo reader mới đọc dữ liệu cũ, không phải chiều ngược lại.',
        'Không kiểm gì, không có đảm bảo.',
        'Dữ liệu ghi bằng schema mới đọc được bằng schema trước đó.',
        'Vẫn là chiều backward.',
      ],
    },
    {
      id: 'schema-q4',
      domain: 2,
      stem: 'Record tạo bởi KafkaAvroSerializer (cấu hình mặc định) chứa thông tin gì về schema trong value?',
      options: [
        'Toàn bộ định nghĩa schema dạng JSON',
        'Tên subject và số version của schema',
        'Không chứa gì, consumer tự suy ra',
        'Một magic byte và schema ID 4 byte',
      ],
      answer: [3],
      why: [
        'Sẽ rất tốn chỗ; registry giữ định nghĩa.',
        'Wire format không mang subject hay version.',
        'Consumer cần ID để lấy writer schema.',
        'Deserializer dùng ID này tra schema.',
      ],
    },
    {
      id: 'schema-q5',
      domain: 3,
      stem: 'Đội vận hành muốn schema trên production chỉ thay đổi qua pipeline có review. Cấu hình producer nào?',
      options: [
        'auto.register.schemas=false',
        'use.latest.version=false',
        'specific.avro.reader=true',
        'max.in.flight.requests.per.connection=1',
      ],
      answer: [0],
      why: [
        'Serializer không tự đăng ký; schema phải được đăng ký sẵn.',
        'Đây đã là mặc định và không chặn auto register.',
        'Chỉ ảnh hưởng kiểu object khi đọc.',
        'Không liên quan tới schema.',
      ],
    },
    {
      id: 'schema-q6',
      domain: 1,
      stem: 'Ba loại sự kiện của đơn hàng cần nằm chung một topic để giữ thứ tự, mỗi loại tiến hóa riêng trong topic đó. Chọn gì?',
      options: [
        'TopicNameStrategy với compatibility NONE',
        'TopicRecordNameStrategy cho value',
        'Ba topic, mỗi topic một loại sự kiện',
        'Đổi key thành tên loại sự kiện',
      ],
      answer: [1],
      why: [
        'Mất mọi kiểm tra tương thích.',
        'Mỗi cặp topic và record có subject riêng.',
        'Mất thứ tự giữa các loại sự kiện.',
        'Phá phân vùng theo đơn hàng và không giải quyết subject.',
      ],
    },
    {
      id: 'schema-q7',
      domain: 2,
      stem: 'Consumer cứ ném lỗi giải mã tại đúng một offset, restart không hết. Xử lý phù hợp?',
      options: [
        'Tăng max.poll.interval.ms để có thêm thời gian',
        'Đổi group.id rồi đọc lại topic từ đầu',
        'Lưu byte gốc vào DLQ rồi seek qua offset đó',
        'Tăng số partition của topic đang lỗi lên',
      ],
      answer: [2],
      why: [
        'Không phải lỗi thời gian.',
        'Đọc lại rồi vẫn vấp đúng record đó.',
        'Giữ được dữ liệu để điều tra và partition chạy tiếp.',
        'Record hỏng vẫn nằm ở partition cũ.',
      ],
    },
    {
      id: 'schema-q8',
      domain: 2,
      stem: 'Consumer dùng KafkaAvroDeserializer trả về GenericRecord, nhưng code cần class Order đã sinh sẵn. Thiếu gì?',
      options: [
        'auto.register.schemas=true ở consumer',
        'value.subject.name.strategy=RecordNameStrategy',
        'isolation.level=read_committed ở consumer',
        'specific.avro.reader=true ở consumer',
      ],
      answer: [3],
      why: [
        'Là config của serializer.',
        'Chỉ đổi cách đặt tên subject.',
        'Liên quan tới transaction.',
        'Mặc định là false nên trả GenericRecord.',
      ],
    },
    {
      id: 'schema-q9',
      domain: 3,
      stem: 'Muốn biết schema mới có tương thích với version mới nhất của subject mà không đăng ký. Gọi gì?',
      options: [
        'POST /compatibility/subjects/{subject}/versions/latest',
        'POST /subjects/{subject}/versions rồi xóa nếu cần',
        'PUT /config/{subject} với compatibility NONE',
        'GET /subjects/{subject}/versions/latest',
      ],
      answer: [0],
      why: [
        'Endpoint kiểm tra trả về is_compatible.',
        'Đăng ký thật, làm thay đổi lịch sử.',
        'Đổi cấu hình, không kiểm gì.',
        'Chỉ đọc version hiện tại.',
      ],
    },
    {
      id: 'schema-q10',
      domain: 1,
      stem: 'Chọn HAI thay đổi Avro được phép khi subject ở FULL.',
      options: [
        'Thêm một trường có default',
        'Thêm một trường không có default',
        'Xóa một trường có default',
        'Xóa một trường không có default',
        'Đổi kiểu một trường từ string sang int',
      ],
      answer: [0, 2],
      why: [
        'Cả reader cũ và mới đều xử lý được.',
        'Reader mới không đọc được dữ liệu cũ.',
        'Reader cũ dùng default khi dữ liệu mới thiếu trường.',
        'Reader cũ không đọc được dữ liệu mới.',
        'string không promote sang int.',
      ],
    },
    {
      id: 'schema-q11',
      domain: 1,
      stem: 'Topic giữ dữ liệu vô hạn và thỉnh thoảng được đọc lại từ đầu bằng code mới nhất. Mode phù hợp?',
      options: [
        'FORWARD',
        'BACKWARD_TRANSITIVE',
        'BACKWARD',
        'NONE',
      ],
      answer: [1],
      why: [
        'Sai chiều: cần reader mới đọc dữ liệu cũ.',
        'Schema mới được kiểm với mọi version trước đó.',
        'Chỉ so với version liền trước.',
        'Không có đảm bảo.',
      ],
    },
    {
      id: 'schema-q12',
      domain: 3,
      stem: 'Đăng ký schema nhận HTTP 409. Ý nghĩa?',
      options: [
        'Schema sai cú pháp nên không phân tích được',
        'Registry đang không tìm thấy primary instance nào',
        'Schema không tương thích theo mode của subject',
        'Schema này đã được đăng ký từ trước rồi',
      ],
      answer: [2],
      why: [
        'Schema không hợp lệ trả 422.',
        'Lỗi chuyển tiếp hoặc backend thuộc nhóm 500.',
        'Sửa schema cho tương thích, đừng vội đổi mode.',
        'Đăng ký trùng trả ID cũ thành công.',
      ],
    },
    {
      id: 'schema-q13',
      domain: 2,
      stem: 'Chọn HAI phát biểu đúng về Schema Registry.',
      options: [
        'Lưu schema bền trong topic _schemas',
        'Broker Apache Kafka gọi nó để kiểm mọi record',
        'Cùng một schema ID có thể mang version khác ở subject khác',
        'Mỗi record phải gọi một HTTP request để lấy schema',
        'Version của subject là duy nhất trên toàn registry',
      ],
      answer: [0, 2],
      why: [
        'Topic một partition, compacted.',
        'Việc gọi registry do serializer và deserializer ở client.',
        'ID là toàn cục, version tính theo từng subject.',
        'Client cache schema và ID.',
        'Mỗi subject đánh version riêng.',
      ],
    },
  ],
};
