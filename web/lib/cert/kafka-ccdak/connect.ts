// Chặng Kafka Connect (CCDAK). Số liệu tra từ kafka.apache.org/44 và docs.confluent.io ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'connect',
  title: 'Kafka Connect',
  summary: 'Đưa dữ liệu vào và ra Kafka bằng connector: worker, task, converter, SMT, REST API, offset, DLQ và exactly-once.',
  nodes: [
    { id: 'kcluster', kind: 'group', label: 'Kafka cluster', at: [1, -5], size: [10, 4], info: 'Cluster chứa topic dữ liệu và các internal topic của Connect.' },
    { id: 'ccluster', kind: 'group', label: 'Connect cluster', at: [1, 2], size: [14, 6], info: 'Các worker cùng **group.id** tạo thành một Connect cluster.' },
    { id: 'srcdb', kind: 'db', label: 'MySQL nguồn', at: [-9, 2], info: 'Hệ thống nguồn mà source connector đọc.' },
    { id: 'sinkes', kind: 'service', label: 'Elasticsearch đích', at: [9.2, 2], info: 'Hệ thống đích mà sink connector ghi.' },
    { id: 'w1', kind: 'container', label: 'Worker 1', at: [-3, 3.5], info: 'Tiến trình JVM chạy connector và task.' },
    { id: 'w2', kind: 'container', label: 'Worker 2', at: [1, 3.5], info: 'Worker thứ hai, nhận thêm việc và gánh thay khi worker khác chết.' },
    { id: 'w3', kind: 'container', label: 'Worker 3', at: [5, 3.5], info: 'Worker thứ ba trong cùng cluster.' },
    { id: 'srctask', kind: 'function', label: 'Source task', at: [-4.8, 0.8], info: 'Đọc từ hệ thống nguồn và trả về SourceRecord.' },
    { id: 'smt', kind: 'route', label: 'SMT chain', at: [-2.4, 0.8], info: 'Single Message Transform: sửa từng record một, không gộp và không join.' },
    { id: 'conv', kind: 'route', label: 'Converter', at: [0, 0.8], info: 'Đổi giữa dữ liệu có cấu trúc của Connect và **byte** trong Kafka.' },
    { id: 'snktask', kind: 'function', label: 'Sink task', at: [4.8, 0.8], info: 'Consume từ topic rồi ghi ra hệ thống đích.' },
    { id: 'topic', kind: 'queue', label: 'mysql.orders', at: [0, -5], info: 'Topic dữ liệu giữa nguồn và đích.' },
    { id: 'cfg', kind: 'queue', label: 'connect-configs', at: [-3, -5], info: 'Internal topic lưu cấu hình connector và task: **1 partition**, compacted.' },
    { id: 'offs', kind: 'queue', label: 'connect-offsets', at: [-1.2, -6.5], info: 'Internal topic lưu source offset: nhiều partition, compacted.' },
    { id: 'stat', kind: 'queue', label: 'connect-status', at: [2.8, -5], info: 'Internal topic lưu trạng thái connector và task, compacted.' },
    { id: 'dlq', kind: 'queue', label: 'orders-dlq', at: [4.8, -4], info: 'Dead letter queue: nơi chứa record mà sink connector không xử lý được.' },
    { id: 'rest', kind: 'service', label: 'REST API :8083', at: [-8, 4.8], info: 'Giao diện quản lý connector ở distributed mode.' },
    { id: 'ops', kind: 'user', label: 'Kỹ sư vận hành', at: [-8, 7], info: 'Người tạo, tạm dừng, restart connector.' },
    { id: 'registry', kind: 'service', label: 'Schema Registry', at: [8.8, -2], info: 'Lưu schema cho Avro, Protobuf, JSON Schema converter.' },
  ],
  lessons: [
    {
      id: 'kien-truc',
      title: '1. Connector, task và worker',
      body: `
## Kafka Connect giải quyết gì
Connect là framework có sẵn trong Apache Kafka để chép dữ liệu giữa Kafka và hệ thống khác (database, search, object storage) bằng **cấu hình**, không phải tự viết producer và consumer. Khi đề nói "đưa dữ liệu từ database vào Kafka mà không viết code", nghĩ ngay tới Connect.

| Chiều | Loại connector | Phía Kafka dùng |
|---|---|---|
| Ngoài → Kafka | **Source** | producer |
| Kafka → ngoài | **Sink** | consumer |

## Ba khái niệm phải phân biệt
- **Connector**: định nghĩa công việc. Nó không tự chép dữ liệu, chỉ chia việc qua hàm \`taskConfigs()\`.
- **Task**: đơn vị thực sự đọc hoặc ghi. Đây là đơn vị song song.
- **Worker**: tiến trình JVM chạy connector và task. Một worker chạy được nhiều task của nhiều connector.

## tasks.max chỉ là trần
\`tasks.max\` mặc định là **1**. Connector tự quyết số task thật sự, không vượt quá giá trị này. Ví dụ sink connector có \`tasks.max=10\` đọc topic 6 partition: các task là consumer trong cùng một group, nên tối đa 6 task có việc, 4 task còn lại ngồi không. Với source, số task phụ thuộc cách nguồn chia được: đọc 3 bảng thì một JDBC connector thường tạo tối đa 3 task.

## Cấu hình tối thiểu

~~~json
{
  "name": "orders-sink",
  "config": {
    "connector.class": "com.example.ElasticSinkConnector",
    "topics": "mysql.orders",
    "tasks.max": "3"
  }
}
~~~

Sink connector khai báo \`topics\` hoặc \`topics.regex\`, **chỉ một trong hai**.

## Plugin
Connector, converter, SMT là plugin nằm trong các thư mục khai báo ở \`plugin.path\` của worker. Muốn thêm connector mới phải đặt JAR trên **mọi** worker, vì task có thể được giao cho bất kỳ worker nào.

## Java
Từ Kafka 4.0, worker Connect cần **Java 17** trở lên.

## Ví dụ luồng đầy đủ
Đơn hàng nằm trong MySQL cần tìm kiếm được trên Elasticsearch. Một source connector đọc bảng orders và ghi vào topic mysql.orders; một sink connector đọc topic đó và ghi vào index. Hai connector độc lập với nhau: sink dừng một giờ thì source vẫn chạy, dữ liệu nằm chờ trong topic theo retention, sink bật lại sẽ đọc tiếp từ offset cũ. Thêm một hệ đích thứ hai chỉ cần thêm một sink connector, không đụng tới nguồn.

## Mẹo đề thi
- "Tăng throughput của sink" → tăng \`tasks.max\` nhưng không vượt số partition; nếu đã bằng thì tăng partition.
- "Xử lý, join, aggregate luồng" → Kafka Streams hoặc ksqlDB, không phải Connect.

## Bẫy thường gặp
- Nghĩ \`tasks.max=20\` luôn tạo 20 task.
- Nghĩ connector là tiến trình riêng. Nó chạy bên trong worker.
`,
      focus: ['srcdb', 'srctask', 'topic', 'snktask', 'sinkes'],
      adds: ['kcluster', 'ccluster', 'srcdb', 'sinkes', 'w1', 'srctask', 'snktask', 'topic'],
      flows: [
        { label: 'Source: database vào Kafka', path: ['srcdb', 'srctask', 'topic'], ok: true, note: 'Source task đóng vai trò producer.' },
        { label: 'Sink: Kafka ra Elasticsearch', path: ['topic', 'snktask', 'sinkes'], ok: true, note: 'Sink task là thành viên của một consumer group.' },
      ],
    },
    {
      id: 'mode',
      title: '2. Standalone và distributed',
      body: `
## Hai chế độ chạy
| | Standalone | Distributed |
|---|---|---|
| Số tiến trình | Một | Nhiều worker |
| Chịu lỗi | Không | Có, task được chia lại |
| Cấu hình connector | File trên dòng lệnh | REST API |
| Source offset | File cục bộ (\`offset.storage.file.filename\`) | Kafka topic |
| Khi nào dùng | Thử nghiệm, agent đọc file trên một máy | Production |

~~~bash
bin/connect-standalone.sh worker.properties orders-source.properties
bin/connect-distributed.sh worker.properties
~~~

## Ba internal topic ở distributed mode
| Cấu hình | Chứa | Partition | cleanup.policy |
|---|---|---|---|
| \`config.storage.topic\` | Cấu hình connector, task | **Đúng 1** | compact |
| \`offset.storage.topic\` | Source offset | Nhiều (mặc định 25) | compact |
| \`status.storage.topic\` | Trạng thái | Nhiều (mặc định 5) | compact |

Replication factor mặc định của \`config.storage\` là 3. Cluster lab chỉ một broker phải hạ các replication factor này xuống 1.

## Cách worker tìm nhau
Worker có cùng \`group.id\` và cùng ba topic trên thì vào cùng một Connect cluster.

~~~properties
group.id=connect-orders
config.storage.topic=connect-configs
offset.storage.topic=connect-offsets
status.storage.topic=connect-status
~~~

- \`group.id\` này **không được trùng** với consumer group nào.
- Hai Connect cluster chạy trên cùng Kafka cluster phải dùng \`group.id\` và ba topic **khác nhau hoàn toàn**.
- Nên tự tạo ba topic trước để đúng partition, replication và compaction.

Sink connector không lưu offset vào \`offset.storage.topic\`: nó commit như consumer bình thường vào \`__consumer_offsets\`, với group tên mặc định \`connect-<tên connector>\`.

## Ví dụ
3 worker, một connector 6 task: mỗi worker nhận khoảng 2 task. Worker 3 chết thì 2 task của nó được giao cho worker 1 và 2.

## Kích thước lỗi
Trong distributed mode, mất một worker chỉ làm các task trên worker đó tạm dừng. Mất Kafka cluster thì cả Connect dừng, vì cấu hình, offset và trạng thái đều nằm ở đó. Vì vậy các internal topic nên có replication factor 3 trong production. Worker không lưu gì quan trọng trên đĩa cục bộ, nên thay máy chỉ cần khởi động worker mới với cùng cấu hình và cùng plugin.

## Mẹo đề thi
- "Chịu lỗi, scale ngang" → distributed, kể cả khi ban đầu chỉ có một worker: thêm worker sau không phải đổi cách quản lý.
- "Offset của source connector nằm đâu" → phụ thuộc chế độ: file hoặc topic.

## Bẫy thường gặp
- Để \`config.storage.topic\` nhiều partition: sai, cấu hình cần thứ tự toàn cục.
- Đặt \`cleanup.policy=delete\` cho internal topic: cấu hình cũ bị xoá theo retention, connector "biến mất".
`,
      focus: ['w1', 'w2', 'w3', 'cfg', 'offs', 'stat'],
      adds: ['w2', 'w3', 'cfg', 'offs', 'stat'],
      flows: [
        { label: 'Worker đọc cấu hình chung', path: ['cfg', 'w2'], ok: true, note: 'Mọi worker đọc cùng topic nên thấy cùng cấu hình.' },
        { label: 'Source task lưu offset', path: ['srctask', 'offs'], ok: true, note: 'Offset nằm trong Kafka nên worker khác đọc lại được.' },
        { label: 'Worker báo trạng thái', path: ['w3', 'stat'], ok: true, note: 'REST API trả trạng thái dựa trên topic này.' },
      ],
    },
    {
      id: 'rest-api',
      title: '3. REST API và vòng đời connector',
      body: `
## Cổng và cách gọi
Mỗi worker mở REST API, mặc định **8083** (\`listeners=http://:8083\`). Gọi worker nào cũng được; request cần leader xử lý sẽ được chuyển tiếp.

## Endpoint cần nhớ
| Việc | Endpoint |
|---|---|
| Liệt kê, tạo | \`GET /connectors\`, \`POST /connectors\` |
| Xem, sửa cấu hình | \`GET\`, \`PUT\`, \`PATCH /connectors/{name}/config\` |
| Trạng thái | \`GET /connectors/{name}/status\` |
| Tạm dừng, dừng, chạy lại | \`PUT .../pause\`, \`PUT .../stop\`, \`PUT .../resume\` |
| Restart | \`POST .../restart\`, \`POST .../tasks/{id}/restart\` |
| Offset | \`GET\`, \`PATCH\`, \`DELETE /connectors/{name}/offsets\` |
| Plugin | \`GET /connector-plugins\`, \`PUT .../config/validate\` |
| Xoá | \`DELETE /connectors/{name}\` |

## pause và stop
- **pause**: ngừng xử lý nhưng giữ tài nguyên của task, chạy lại nhanh.
- **stop**: tắt hẳn task, giải phóng tài nguyên. Muốn **sửa hoặc reset offset** bắt buộc phải stop.

## restart có tham số
\`POST /connectors/{name}/restart\` mặc định chỉ restart đối tượng connector, không đụng task. Thêm tham số để gồm cả task:

~~~bash
curl -X POST "http://worker1:8083/connectors/orders-sink/restart?includeTasks=true&onlyFailed=true"
~~~

## Đọc status
Connector có thể \`RUNNING\` trong khi một task \`FAILED\`. Luôn xem cả mảng \`tasks\`. Connect **không tự restart** task đã fail, và task fail không kích hoạt rebalance; bạn phải gọi restart.

## Ví dụ
Status trả về connector \`RUNNING\`, task 0 \`RUNNING\`, task 1 \`FAILED\` kèm stack trace. Một nửa partition ngừng được ghi, lag của group \`connect-orders-sink\` tăng dần. Sửa nguyên nhân rồi \`POST /connectors/orders-sink/tasks/1/restart\`.

## Sửa cấu hình
PUT /connectors/{name}/config thay **toàn bộ** cấu hình, khoá không gửi kèm sẽ mất; nếu connector chưa tồn tại thì nó được tạo mới. PATCH chỉ sửa những khoá được gửi. Sau khi cấu hình đổi, Connect dựng lại task theo cấu hình mới mà không cần restart worker. Trong tự động hoá triển khai, PUT thuận tiện vì gọi lặp lại nhiều lần vẫn cho cùng kết quả.

## Mẹo đề thi
- "Kiểm cấu hình trước khi tạo" → \`config/validate\`.
- "Đọc lại từ đầu" → stop, xoá offset, resume.

## Bẫy thường gặp
- Đưa file properties cho worker distributed trên dòng lệnh: connector phải tạo qua REST.
- Chỉ nhìn trạng thái connector mà bỏ qua trạng thái task.
`,
      focus: ['ops', 'rest', 'w1', 'stat'],
      adds: ['rest', 'ops'],
      flows: [
        { label: 'Tạo connector qua REST', path: ['ops', 'rest', 'w1', 'cfg'], ok: true, note: 'Cấu hình được ghi vào topic, mọi worker đều thấy.' },
        { label: 'Reset offset khi đang RUNNING', path: ['ops', 'rest'], ok: false, note: 'API từ chối: connector phải ở trạng thái STOPPED.' },
      ],
    },
    {
      id: 'converter',
      title: '4. Converter và schema',
      body: `
## Converter đứng ở đâu
Kafka chỉ lưu byte. Connector làm việc với record có cấu trúc. **Converter** đổi qua lại giữa hai dạng:

- Source: connector → SMT → **converter** → Kafka.
- Sink: Kafka → **converter** → SMT → connector.

## Các converter thường gặp
| Converter | Schema Registry | Ghi chú |
|---|---|---|
| \`AvroConverter\` | Có | Nhị phân, gọn |
| \`ProtobufConverter\` | Có | Nhị phân |
| \`JsonSchemaConverter\` | Có | JSON có kiểm schema |
| \`JsonConverter\` | Không | \`schemas.enable\` quyết định có nhúng schema |
| \`StringConverter\` | Không | Text thuần |
| \`ByteArrayConverter\` | Không | Giữ nguyên byte |

Ba converter đầu là thành phần của Confluent, không nằm trong Apache Kafka.

## Cấu hình key và value riêng

~~~properties
key.converter=org.apache.kafka.connect.storage.StringConverter
value.converter=io.confluent.connect.avro.AvroConverter
value.converter.schema.registry.url=http://schema-registry:8081
~~~

Đặt ở worker làm mặc định; từng connector có thể ghi đè. Tiền tố \`value.converter.\` dùng để truyền cấu hình cho converter.

## schemas.enable của JsonConverter
Bật thì mỗi message mang theo cả schema:

~~~json
{"schema": {"type": "struct", "fields": []}, "payload": {"id": 1}}
~~~

Message phình to vì schema lặp lại. Sink đọc JSON trần trong khi converter đang đòi cặp \`schema\`/\`payload\` sẽ lỗi ngay; khi đó đặt \`value.converter.schemas.enable=false\`. Lưu ý sink cần schema (ví dụ ghi vào bảng quan hệ) thì không dùng được JSON trần.

## Ví dụ lỗi kinh điển
Producer ghi Avro qua Schema Registry, sink cấu hình \`JsonConverter\`: task báo lỗi deserialize và chuyển FAILED, vì 5 byte đầu (magic byte và schema id) không phải JSON.

## Key và value đọc độc lập
Một topic có thể dùng key là chuỗi còn value là Avro. Converter phải được chọn riêng cho từng phần theo đúng cách producer đã serialize. Khi có nhiều nhóm cùng dùng một Connect cluster với định dạng khác nhau, đặt converter ở cấp connector để tránh phụ thuộc mặc định của worker. Với các converter dùng Schema Registry, registry phải truy cập được từ mọi worker, nếu không task sẽ fail khi gặp schema chưa có trong cache.

## Mẹo đề thi
- Converter phải khớp **cách dữ liệu đã được ghi**, không phải cách hệ đích muốn nhận.
- "Dữ liệu gọn, có tiến hoá schema" → Avro hoặc Protobuf với Schema Registry.
- "Đổi định dạng Avro sang JSON trong Kafka" không phải việc của SMT.

## Bẫy thường gặp
- Nhầm converter với SMT: converter lo **định dạng byte**, SMT sửa **nội dung record**.
- Đặt \`value.converter\` nhưng quên \`key.converter\`, key bị đọc theo converter mặc định của worker.
`,
      focus: ['conv', 'registry', 'topic'],
      adds: ['conv', 'registry'],
      flows: [
        { label: 'Source serialize Avro', path: ['srctask', 'conv', 'topic'], ok: true, note: 'Converter đăng ký hoặc tra schema rồi ghi byte vào topic.' },
        { label: 'Sink dùng sai converter', path: ['topic', 'conv'], ok: false, note: 'Byte Avro đưa vào JsonConverter: lỗi deserialize, task dừng.' },
      ],
    },
    {
      id: 'smt',
      title: '5. Single Message Transform và predicate',
      body: `
## SMT là gì
Phép biến đổi nhẹ, áp dụng cho **từng record** ngay trong Connect. Nhiều SMT nối thành chuỗi, chạy theo đúng thứ tự khai báo.

| SMT | Tác dụng |
|---|---|
| \`InsertField\` | Thêm field (tên topic, timestamp, giá trị cố định) |
| \`ReplaceField\` | Bỏ hoặc đổi tên field |
| \`MaskField\` | Che giá trị nhạy cảm |
| \`ValueToKey\` | Tạo key từ field trong value |
| \`ExtractField\` | Lấy một field ra khỏi struct |
| \`HoistField\` | Bọc value vào một struct |
| \`RegexRouter\`, \`TimestampRouter\` | Đổi tên topic đích |
| \`TimestampConverter\` | Đổi định dạng thời gian |
| \`Filter\` | Loại record, thường đi với predicate |
| \`Cast\`, \`Flatten\` | Đổi kiểu, làm phẳng struct lồng |

## Ví dụ: tạo key từ customer_id

~~~properties
transforms=makeKey,extract
transforms.makeKey.type=org.apache.kafka.connect.transforms.ValueToKey
transforms.makeKey.fields=customer_id
transforms.extract.type=org.apache.kafka.connect.transforms.ExtractField$Key
transforms.extract.field=customer_id
~~~

\`ValueToKey\` cho key dạng struct; \`ExtractField$Key\` lấy riêng giá trị. Đảo thứ tự thì hỏng. Nhiều SMT có hai biến thể \`$Key\` và \`$Value\`.

## Predicate: áp dụng có điều kiện
Có sẵn \`TopicNameMatches\`, \`HasHeaderKey\`, \`RecordIsTombstone\`.

~~~properties
transforms=drop
transforms.drop.type=org.apache.kafka.connect.transforms.Filter
transforms.drop.predicate=isTombstone
predicates=isTombstone
predicates.isTombstone.type=org.apache.kafka.connect.transforms.predicates.RecordIsTombstone
~~~

Thêm \`transforms.drop.negate=true\` để đảo điều kiện.

## Giới hạn
SMT không join, không aggregate, không gọi nhiều record. Cần các việc đó thì dùng Kafka Streams hoặc ksqlDB.

## Ví dụ chuỗi ba bước
Yêu cầu: bỏ field password, thêm tên topic nguồn vào value, rồi đổi tên topic đích. Khai báo transforms=drop,addTopic,route lần lượt dùng ReplaceField$Value, InsertField$Value và RegexRouter. Thứ tự quan trọng khi bước sau phụ thuộc kết quả bước trước: nếu RegexRouter đứng trước InsertField thì giá trị tên topic được chèn sẽ là tên mới, không còn là tên gốc.

## Mẹo đề thi
- "Che số thẻ trước khi vào Kafka" → SMT \`MaskField\` ở **source**, vì che ở sink thì dữ liệu thô đã nằm trong topic.
- "Đổi tên topic đích" → \`RegexRouter\`.
- "Bỏ tombstone để sink không lỗi" → \`Filter\` cộng \`RecordIsTombstone\`.

## Bẫy thường gặp
- Dùng SMT cho logic nghiệp vụ phức tạp hoặc gọi API ngoài: làm chậm mọi record.
- Quên liệt kê alias trong \`transforms\`: khai báo đủ tham số nhưng SMT không chạy.
`,
      focus: ['smt', 'conv', 'srctask'],
      adds: ['smt'],
      flows: [
        { label: 'Che dữ liệu trước khi ghi', path: ['srcdb', 'srctask', 'smt', 'conv', 'topic'], ok: true, note: 'Ở source, SMT chạy trước converter.' },
        { label: 'Filter loại record', path: ['srctask', 'smt'], ok: false, note: 'Record khớp predicate bị bỏ, không bao giờ tới topic.' },
      ],
    },
    {
      id: 'offset-loi',
      title: '6. Offset, xử lý lỗi và dead letter queue',
      body: `
## Offset theo chiều
| | Source | Sink |
|---|---|---|
| Vị trí là gì | source partition + source offset (ví dụ file và byte, bảng và id) | Kafka offset |
| Lưu ở | \`offset.storage.topic\` hoặc file | \`__consumer_offsets\` |
| Chu kỳ commit | \`offset.flush.interval.ms\`, mặc định **60000** | tương tự, theo worker |

Task chết giữa hai lần commit thì khi chạy lại sẽ đọc lại một đoạn: mặc định là **at-least-once**, có thể trùng.

## Mặc định là fail fast
| Cấu hình | Mặc định | Ý nghĩa |
|---|---|---|
| \`errors.tolerance\` | \`none\` | Lỗi đầu tiên làm task FAILED |
| \`errors.retry.timeout\` | \`0\` | Không retry; \`-1\` là retry mãi |
| \`errors.retry.delay.max.ms\` | \`60000\` | Trần khoảng nghỉ giữa hai lần |
| \`errors.log.enable\` | \`false\` | Không log chi tiết lỗi |
| \`errors.deadletterqueue.topic.name\` | rỗng | Không có DLQ |

## Bật DLQ

~~~properties
errors.tolerance=all
errors.deadletterqueue.topic.name=orders-dlq
errors.deadletterqueue.context.headers.enable=true
errors.log.enable=true
errors.log.include.messages=false
~~~

- DLQ **chỉ áp dụng cho sink connector**.
- Header \`_connect.errors.*\` cho biết lỗi từ đâu; phải bật \`context.headers.enable\`.
- \`errors.tolerance=all\` mà **không** khai DLQ và không bật log: record lỗi bị **bỏ im lặng**.
- \`errors.log.include.messages=true\` ghi nội dung record ra log, coi chừng dữ liệu nhạy cảm.

## Phạm vi
Cơ chế \`errors.*\` xử lý lỗi ở bước convert và transform. Lỗi khi ghi vào hệ đích tuỳ connector; nhiều connector có cấu hình retry riêng.

## Ví dụ
100.000 record, 12 record sai định dạng. Với mặc định, sink dừng ở record sai đầu tiên và lag tăng mãi. Với DLQ, 99.988 record vào đích, 12 record nằm trong \`orders-dlq\` chờ sửa.

## Vận hành DLQ
DLQ là một topic bình thường: đặt retention đủ dài để kịp xử lý, cấp ACL ghi cho principal của connector, và cảnh báo khi có record mới.

## Mẹo đề thi
- "Một record hỏng không được làm dừng pipeline, không được mất" → \`errors.tolerance=all\` **cộng** DLQ.

## Bẫy thường gặp
- Chỉ đặt tên DLQ mà để \`errors.tolerance=none\`: task vẫn fail.
- Trông chờ DLQ cho source connector.
`,
      focus: ['snktask', 'dlq', 'offs'],
      adds: ['dlq'],
      flows: [
        { label: 'Record tốt tới đích', path: ['topic', 'conv', 'snktask', 'sinkes'], ok: true, note: 'Offset được commit định kỳ.' },
        { label: 'Record hỏng sang DLQ', path: ['topic', 'conv', 'dlq'], ok: true, note: 'Task tiếp tục chạy với record kế tiếp.' },
      ],
    },
    {
      id: 'rebalance',
      title: '7. Worker chết và rebalance',
      body: `
## Phân công việc
Các worker tạo thành một group; một worker được bầu làm leader để chia connector và task. Việc chia lại xảy ra khi worker vào hoặc rời, hoặc khi cấu hình connector thay đổi.

## Incremental cooperative rebalancing
\`connect.protocol\` mặc định là \`sessioned\`, thuộc dòng cooperative: chỉ task cần chuyển mới bị dừng, task khác vẫn chạy. Cách cũ (eager) dừng **tất cả** rồi chia lại từ đầu.

## Trì hoãn khi worker biến mất
\`scheduled.rebalance.max.delay.ms\` mặc định **300000** (5 phút). Khi một worker rời cluster, task của nó **chưa được giao ngay** mà chờ tới hết thời gian này, hy vọng worker quay lại (ví dụ đang rolling restart).

| Tình huống | Kết quả |
|---|---|
| Restart worker trong 40 giây | Nhận lại việc cũ, ít xáo trộn |
| Worker hỏng hẳn | Task của nó đứng tới khoảng 5 phút rồi mới sang worker khác |

Muốn failover nhanh thì hạ giá trị này, đổi lại dễ rebalance thừa.

## Task fail khác worker chết
| | Task FAILED | Worker chết |
|---|---|---|
| Rebalance | Không | Có |
| Tự phục hồi | Không, phải restart | Có, task sang worker khác |

## Scale
Thêm worker chỉ cần khởi động tiến trình với cùng \`group.id\` và cùng ba internal topic, đủ plugin. Không cần đăng ký ở đâu. Nhưng nếu tổng số task ít hơn số worker, worker mới ngồi không.

~~~bash
curl -s http://worker1:8083/connectors/orders-sink/status
~~~

## Theo dõi
MBean \`kafka.connect:type=connect-worker-metrics\` (số connector, số task, task khởi động lỗi) và \`connect-worker-rebalance-metrics\` cho biết đang rebalance hay không.

## Ví dụ rolling restart
Cluster 3 worker, 9 task, cần cập nhật plugin. Tắt từng worker, cài JAR, bật lại trong vài chục giây rồi mới sang worker kế. Nhờ khoảng chờ của scheduled rebalance, 3 task của worker đang tắt chỉ đứng trong lúc đó và trở về đúng chỗ cũ; 6 task còn lại chạy liên tục. Nếu tắt cả ba cùng lúc thì toàn bộ pipeline ngừng.

## Mẹo đề thi
- "Worker chết, task chưa chạy lại ngay" → delay của scheduled rebalance, không phải lỗi.
- "Task FAILED, chờ mãi không tự chạy" → gọi REST restart, hoặc giám sát và tự động hoá việc đó.

## Bẫy thường gặp
- Thêm worker để tăng throughput trong khi connector chỉ có 1 task.
- Worker mới thiếu plugin JAR: task giao cho nó sẽ không khởi động được.
`,
      focus: ['w1', 'w2', 'w3', 'stat'],
      adds: [],
      flows: [
        { label: 'Task chạy tiếp ở worker khác', path: ['cfg', 'w2', 'snktask', 'sinkes'], ok: true, note: 'Worker mới đọc cấu hình từ topic và tiếp tục từ offset đã commit.' },
        { label: 'Task FAILED không tự chạy lại', path: ['topic', 'snktask'], ok: false, note: 'Cần gọi endpoint restart task.' },
      ],
    },
    {
      id: 'eos',
      title: '8. Exactly-once với Connect',
      body: `
## Hai chiều, hai cách
| | Sink | Source |
|---|---|---|
| Cần gì | Connector ghi idempotent hoặc lưu offset cùng dữ liệu ở đích | Framework dùng Kafka transaction |
| Chế độ | Standalone hoặc distributed | **Chỉ distributed** |
| Từ phiên bản | 0.11 | 3.3 |

## Exactly-once cho source
Record và source offset được ghi trong **cùng một transaction**: hoặc cả hai hiện ra, hoặc không cái nào. Worker cấu hình:

~~~properties
exactly.once.source.support=enabled
~~~

Mặc định là \`disabled\`. Cluster đang chạy phải rolling upgrade **hai lượt**: \`preparing\` trước, \`enabled\` sau.

Phía connector:

| Cấu hình | Giá trị |
|---|---|
| \`exactly.once.support\` | \`requested\` (mặc định) hoặc \`required\` (kiểm tra trước, không đáp ứng thì từ chối) |
| \`transaction.boundary\` | \`poll\` (mặc định), \`interval\`, \`connector\` |
| \`transaction.boundary.interval.ms\` | Dùng khi boundary là \`interval\` |

Connector phải hỗ trợ thật: có source offset có nghĩa và đọc tiếp được chính xác từ đó. Bật ở worker không đủ.

## Consumer phải read_committed
Người đọc topic cần \`isolation.level=read_committed\`, nếu không vẫn thấy dữ liệu của transaction bị abort.

## Exactly-once cho sink
Đặt \`consumer.isolation.level=read_committed\` ở worker (hoặc ghi đè theo connector) để không đọc dữ liệu bị abort. Phần còn lại do connector: ví dụ ghi vào document có id suy từ topic, partition, offset thì ghi lại vẫn chỉ có một bản.

## ACL
Principal của worker và connector cần quyền trên TransactionalId, ví dụ \`connect-cluster-\${groupId}\` cho worker.

## Ví dụ
Source task ghi 500 record rồi chết trước khi commit. Không có EOS: chạy lại và ghi thêm 500 bản trùng. Có EOS: transaction cũ bị abort, consumer read_committed chỉ thấy một bản.

## Cái giá
Transaction thêm vòng trao đổi với transaction coordinator và marker trong log. Commit theo từng poll với batch rất nhỏ làm chi phí này đáng kể; chuyển transaction.boundary sang interval giúp gom nhiều record hơn mỗi transaction, đổi lại dữ liệu hiện ra muộn hơn đối với consumer read_committed.

## Mẹo đề thi
- "Source không được trùng" → distributed, \`exactly.once.source.support=enabled\`, connector hỗ trợ, consumer read_committed.

## Bẫy thường gặp
- Nghĩ standalone làm được exactly-once source.
- Chỉ bật \`enable.idempotence\`: chống trùng do retry của producer, không chống trùng do task đọc lại nguồn.
`,
      focus: ['srctask', 'topic', 'offs', 'snktask'],
      adds: [],
      flows: [
        { label: 'Record và offset cùng transaction', path: ['srcdb', 'srctask', 'topic', 'snktask', 'sinkes'], ok: true, note: 'Offset vào connect-offsets cùng lúc với dữ liệu.' },
        { label: 'Dữ liệu aborted bị bỏ qua', path: ['srctask', 'topic', 'snktask'], ok: false, note: 'Consumer read_committed không trả record của transaction đã abort.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'worker-chet',
      title: 'Một worker đột ngột chết',
      question: 'Worker 2 mất điện. Task của nó đi đâu, và sau bao lâu?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'Task chạy đều trên 3 worker', path: ['cfg', 'w2', 'snktask', 'sinkes'], ok: true, note: 'Offset được commit định kỳ.' }],
          explanation: 'Mỗi worker giữ một phần connector và task.',
        },
        {
          label: 'Worker 2 vừa chết',
          failed: ['w2'],
          flows: [{ label: 'Partition của task đó bị đứng', path: ['topic', 'w2'], ok: false, note: 'Chưa được giao lại vì đang chờ worker quay về.' }],
          explanation: 'Với scheduled.rebalance.max.delay.ms mặc định 5 phút, task của worker mất tích chưa được giao ngay. Lag của các partition đó tăng, task khác vẫn chạy.',
        },
        {
          label: 'Hết thời gian chờ',
          failed: ['w2'],
          flows: [{ label: 'Worker 3 nhận task', path: ['topic', 'w3', 'snktask', 'sinkes'], ok: true, note: 'Tiếp tục từ offset đã commit cuối cùng.' }],
          explanation: 'Record sau lần commit cuối có thể được ghi lại, nên đích cần ghi idempotent nếu không muốn trùng.',
        },
      ],
    },
    {
      id: 'record-hong',
      title: 'Một record hỏng trong topic',
      question: 'Một producer ghi nhầm chuỗi text vào topic Avro. Sink phản ứng thế nào?',
      steps: [
        {
          label: 'Mặc định (errors.tolerance=none)',
          failed: ['snktask'],
          flows: [{ label: 'Pipeline dừng', path: ['topic', 'conv'], ok: false, note: 'Converter ném lỗi, task chuyển FAILED.' }],
          explanation: 'Restart không giúp: task đọc lại đúng offset đó và fail tiếp. Đích ngừng cập nhật.',
        },
        {
          label: 'tolerance=all, không DLQ',
          failed: [],
          flows: [
            { label: 'Record hỏng bị bỏ', path: ['topic', 'conv'], ok: false, note: 'Không lưu lại, không log nếu chưa bật.' },
            { label: 'Record tốt vẫn đi', path: ['topic', 'conv', 'snktask', 'sinkes'], ok: true, note: 'Pipeline không dừng.' },
          ],
          explanation: 'Chạy được nhưng mất dữ liệu trong im lặng.',
        },
        {
          label: 'tolerance=all kèm DLQ',
          failed: [],
          flows: [
            { label: 'Record hỏng vào DLQ', path: ['topic', 'conv', 'dlq'], ok: true, note: 'Header mô tả lỗi nếu bật context headers.' },
            { label: 'Record tốt tới đích', path: ['topic', 'conv', 'snktask', 'sinkes'], ok: true, note: 'Không gián đoạn.' },
          ],
          explanation: 'Đội vận hành cảnh báo trên DLQ, sửa producer rồi phát lại record.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'connect-q1',
      domain: 1,
      stem: 'Cần chép thay đổi từ PostgreSQL sang Kafka, liên tục, chịu được mất một máy, không viết code. Chọn gì?',
      options: [
        'Ứng dụng producer tự viết, chạy hai bản sao',
        'Kafka Connect distributed với source connector',
        'Kafka Connect standalone với source connector',
        'Kafka Streams đọc trực tiếp từ PostgreSQL',
      ],
      answer: [1],
      why: [
        'Phải tự viết code, tự quản offset và failover.',
        'Đúng: cấu hình thay vì code, task được chia lại khi mất worker.',
        'Standalone chỉ một tiến trình, không chịu lỗi.',
        'Kafka Streams chỉ đọc từ Kafka topic, không đọc database.',
      ],
    },
    {
      id: 'connect-q2',
      domain: 2,
      stem: 'Sink connector đặt tasks.max=12, topic có 4 partition. Chuyện gì xảy ra?',
      options: [
        'Connect tự tăng topic lên 12 partition',
        'Connector bị từ chối vì cấu hình không hợp lệ',
        'Tối đa 4 task nhận partition, phần còn lại rảnh',
        'Mỗi partition được 3 task đọc song song cùng lúc',
      ],
      answer: [2],
      why: [
        'Connect không thay đổi số partition của topic nguồn.',
        'Đây không phải lỗi cấu hình.',
        'Sink task là consumer cùng group: một partition chỉ giao cho một consumer.',
        'Trong một consumer group, một partition không được chia cho nhiều consumer.',
      ],
    },
    {
      id: 'connect-q3',
      domain: 3,
      stem: 'Đội dựng Connect cluster thứ hai dùng chung Kafka cluster. Cấu hình nào bắt buộc?',
      options: [
        'group.id và ba internal topic đều khác cluster thứ nhất',
        'Chỉ cần đổi cổng REST, mọi thứ khác giữ như cluster cũ',
        'Cùng group.id, chỉ đổi tên config.storage.topic',
        'Khác group.id, dùng chung ba internal topic để tiết kiệm',
      ],
      answer: [0],
      why: [
        'Đúng: nếu trùng, hai cluster lẫn cấu hình, offset và trạng thái của nhau.',
        'Trùng group.id thì worker nhập vào cùng một cluster.',
        'Cùng group.id sẽ tranh chấp thành viên group.',
        'Chung topic thì cấu hình connector đè lẫn nhau.',
      ],
    },
    {
      id: 'connect-q4',
      domain: 3,
      stem: 'GET status cho thấy connector RUNNING nhưng task 2 FAILED đã một giờ. Làm gì sau khi sửa nguyên nhân?',
      options: [
        'Chờ Connect tự restart task ở lần rebalance kế tiếp',
        'Gọi POST /connectors/{name}/tasks/2/restart',
        'Gọi PUT /connectors/{name}/resume cho connector',
        'Xoá internal topic connect-status rồi khởi động lại',
      ],
      answer: [1],
      why: [
        'Task fail không kích hoạt rebalance và không tự restart.',
        'Đúng: restart đúng task bị lỗi.',
        'resume dành cho connector đang paused hoặc stopped.',
        'Phá trạng thái của cả cluster, không sửa được gì.',
      ],
    },
    {
      id: 'connect-q5',
      domain: 2,
      stem: 'Sink connector báo lỗi parse vì topic chứa JSON thuần không có schema/payload, converter là JsonConverter. Sửa thế nào?',
      options: [
        'Đổi value.converter sang AvroConverter',
        'Thêm SMT Flatten để làm phẳng JSON trước connector',
        'Đặt value.converter.schemas.enable=false',
        'Đặt errors.tolerance=all để bỏ qua',
      ],
      answer: [2],
      why: [
        'Dữ liệu không phải Avro nên vẫn lỗi.',
        'SMT chạy sau converter; lỗi xảy ra ngay ở converter.',
        'Đúng: converter không còn đòi cặp schema và payload.',
        'Mọi record đều lỗi nên sẽ bỏ hết dữ liệu.',
      ],
    },
    {
      id: 'connect-q6',
      domain: 1,
      stem: 'Số thẻ trong bảng nguồn không được phép xuất hiện dạng rõ trong Kafka. Giải pháp ít code nhất?',
      options: [
        'Consumer che số thẻ sau khi đọc từ topic ra',
        'SMT MaskField trên sink connector khi ghi ra đích',
        'Đặt retention ngắn cho topic chứa dữ liệu thẻ',
        'SMT MaskField trên source connector',
      ],
      answer: [3],
      why: [
        'Topic đã chứa số thẻ rõ.',
        'Quá muộn: dữ liệu thô đã nằm trong Kafka.',
        'Retention ngắn vẫn để lộ trong thời gian đó.',
        'Đúng: record được che trước khi converter ghi vào topic.',
      ],
    },
    {
      id: 'connect-q7',
      domain: 2,
      stem: 'Yêu cầu: record lỗi không làm dừng sink, được giữ lại kèm lý do lỗi. Chọn HAI cấu hình cần thiết nhất ngoài tên DLQ topic.',
      options: [
        'errors.tolerance=all',
        'errors.tolerance=none',
        'errors.deadletterqueue.context.headers.enable=true',
        'errors.log.include.messages=false',
        'offset.flush.interval.ms=1000',
      ],
      answer: [0, 2],
      why: [
        'Đúng: cho phép bỏ qua record lỗi và đẩy sang DLQ.',
        'none làm task fail ở lỗi đầu tiên.',
        'Đúng: header chứa ngữ cảnh lỗi.',
        'Chỉ điều khiển việc ghi nội dung record ra log.',
        'Đổi chu kỳ commit offset, không liên quan xử lý lỗi.',
      ],
    },
    {
      id: 'connect-q8',
      domain: 3,
      stem: 'Muốn đọc lại toàn bộ từ đầu cho một source connector distributed. Trình tự đúng?',
      options: [
        'Pause, DELETE offsets, resume',
        'Stop, DELETE offsets, resume',
        'Xoá topic dữ liệu rồi restart connector',
        'Restart connector với includeTasks=true',
      ],
      answer: [1],
      why: [
        'Sửa offset yêu cầu connector ở trạng thái stopped, không phải paused.',
        'Đúng: stop, reset offset qua REST, rồi resume.',
        'Source offset không nằm trong topic dữ liệu.',
        'Restart đọc tiếp từ offset đã lưu.',
      ],
    },
    {
      id: 'connect-q9',
      domain: 2,
      stem: 'Cần exactly-once cho source connector. Phát biểu nào đúng?',
      options: [
        'Chạy standalone và bật enable.idempotence là đủ',
        'Chỉ cần consumer phía sau dùng read_committed',
        'Cần distributed mode, bật hỗ trợ ở worker và connector đáp ứng được',
        'Mọi source connector đều tự có exactly-once từ 3.3',
      ],
      answer: [2],
      why: [
        'Exactly-once source không hỗ trợ standalone.',
        'read_committed cần thiết nhưng không tự tạo transaction ở phía ghi.',
        'Đúng: exactly.once.source.support=enabled cộng hỗ trợ từ connector.',
        'Framework hỗ trợ, nhưng từng connector phải đáp ứng.',
      ],
    },
    {
      id: 'connect-q10',
      domain: 3,
      stem: 'Một worker bị tắt để bảo trì 1 phút. Vì sao task của nó không được chuyển ngay sang worker khác?',
      options: [
        'Task bị gắn cố định với worker đã tạo ra nó cho tới khi xoá connector',
        'Do scheduled.rebalance.max.delay.ms đang hoãn việc giao lại',
        'Do offset.flush.interval.ms chưa hết nên chưa chuyển được',
        'Do connect-configs chỉ có một partition nên chậm',
      ],
      answer: [1],
      why: [
        'Task di chuyển được giữa các worker.',
        'Đúng: mặc định chờ tối đa 5 phút cho worker quay lại.',
        'Chu kỳ commit offset không quyết định việc phân công.',
        'Một partition là thiết kế bình thường.',
      ],
    },
    {
      id: 'connect-q11',
      domain: 1,
      stem: 'Chọn HAI yêu cầu mà SMT KHÔNG đáp ứng được.',
      options: [
        'Đổi tên topic đích theo regex',
        'Join record đơn hàng với bảng khách hàng từ topic khác',
        'Thêm timestamp vào value',
        'Tổng doanh thu mỗi 5 phút',
        'Bỏ một field nhạy cảm',
      ],
      answer: [1, 3],
      why: [
        'RegexRouter làm được.',
        'Đúng: join cần state và nhiều nguồn, dùng Streams hoặc ksqlDB.',
        'InsertField làm được.',
        'Đúng: aggregate theo window nằm ngoài khả năng SMT.',
        'ReplaceField làm được.',
      ],
    },
    {
      id: 'connect-q12',
      domain: 2,
      stem: 'Muốn message key là customer_id, hiện nó nằm trong value và key đang null. Cấu hình nào?',
      options: [
        'ExtractField$Key rồi ValueToKey',
        'HoistField$Key trên field customer_id',
        'ValueToKey rồi ExtractField$Key',
        'key.converter=StringConverter',
      ],
      answer: [2],
      why: [
        'Key đang null nên chưa có gì để trích.',
        'HoistField bọc giá trị hiện có vào struct, không lấy dữ liệu từ value.',
        'Đúng: chép field sang key dạng struct rồi lấy riêng giá trị.',
        'Converter chỉ quyết định định dạng byte, không tạo key.',
      ],
    },
  ],
};
