---
title: "Kafka Connect"
status: done
---

# Kafka Connect

> [!summary] Tóm tắt 30 giây
> - Connect là **framework chạy connector** để chép dữ liệu giữa Kafka và hệ thống ngoài. **Source** đưa dữ liệu vào Kafka, **sink** đưa ra.
> - **Connector** là cấu hình, **task** là đơn vị chạy song song, **worker** là tiến trình JVM chứa task.
> - Chuỗi xử lý: connector ↔ **SMT** (biến đổi từng record) ↔ **converter** (đổi object thành bytes).
> - Connect không tự cho bạn exactly-once, không tự restart task `FAILED`, và không phải chỗ viết business logic.

## Mục lục

- [1. Bài toán Connect giải quyết](#1-bài-toán-connect-giải-quyết)
- [2. Connector, task, worker](#2-connector-task-worker)
- [3. Converter và SMT](#3-converter-và-smt)
- [4. Triển khai: standalone và distributed](#4-triển-khai-standalone-và-distributed)
- [5. REST API](#5-rest-api)
- [6. Offset](#6-offset)
- [7. Xử lý lỗi và dead letter queue](#7-xử-lý-lỗi-và-dead-letter-queue)
- [8. Delivery semantics](#8-delivery-semantics)
- [9. Bảo mật](#9-bảo-mật)
- [10. Giám sát và vận hành](#10-giám-sát-và-vận-hành)
- [11. Lỗi thường gặp](#11-lỗi-thường-gặp)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)

## 1. Bài toán Connect giải quyết

Mỗi lần nối Kafka với database, search engine hay object storage, code tự viết đều phải làm lại: đọc theo lô, ghi nhớ đã đọc tới đâu, retry, chia việc khi scale, chuyển việc khi một máy chết. Connect làm sẵn phần đó; bạn khai báo bằng JSON.

```mermaid
flowchart LR
    DB[("PostgreSQL")] -->|"source connector"| K["Kafka topic"]
    K -->|"sink connector"| ES[("Elasticsearch")]
    K -->|"sink connector"| S3[("Object storage")]
    K --> APP["Consumer của bạn"]
```

Một topic được nhiều sink đọc độc lập, mỗi sink có consumer group riêng (`connect-<tên connector>`).

| Dùng Connect khi | Tự viết producer/consumer khi |
|---|---|
| Luồng là chép dữ liệu, biến đổi nhẹ | Cần business logic: join nhiều nguồn, rẽ nhánh, gọi API theo nội dung |
| Đã có connector đáng tin cho hệ thống đó | Không có connector, hoặc connector chất lượng kém |
| Nhiều pipeline giống nhau | Một luồng duy nhất, rất đơn giản, đội không muốn vận hành thêm cluster |
| Muốn quản lý thống nhất qua REST và metric | Cần kiểm soát chi tiết retry, backpressure, transaction với hệ thống đích |

## 2. Connector, task, worker

| Khái niệm | Là gì | Ghi nhớ |
|---|---|---|
| **Connector** | Cấu hình logic và phần lập kế hoạch: nối đâu, chia việc thành mấy phần | Không trực tiếp chuyển dữ liệu |
| **Task** | Đơn vị thực thi | `tasks.max` là **trần**, không phải số chắc chắn được tạo |
| **Worker** | Tiến trình JVM chạy connector và task | Các worker cùng `group.id` hợp thành một Connect cluster |

Số task hữu ích phụ thuộc cách connector chia việc:

- **Sink** connector: task là consumer trong một group, nên số task hoạt động tối đa bằng **số partition** đầu vào.
- **Source** connector: tuỳ nguồn. JDBC source chia theo bảng. Debezium PostgreSQL luôn chỉ có **1 task** vì một replication slot là một luồng tuần tự.

```mermaid
flowchart TB
    subgraph C["Connect cluster (group.id = connect-prod)"]
        W1["Worker 1: task 0, task 1"]
        W2["Worker 2: task 2, task 3"]
    end
    C -.->|"config, offset, status"| T["3 topic nội bộ trong Kafka"]
```

Worker chết thì task của nó được **rebalance** sang worker còn lại. Đây là rebalance kiểu incremental: task không bị ảnh hưởng tiếp tục chạy, và Connect chờ tối đa `scheduled.rebalance.max.delay.ms` (mặc định 5 phút) cho worker vắng mặt quay lại trước khi chia lại việc của nó.

## 3. Converter và SMT

```mermaid
flowchart TB
    subgraph SRC["Source connector"]
        direction LR
        S["Nguồn"] --> SC["Source task"] --> T1["SMT"] --> CV1["Converter: serialize"]
    end
    K["Topic"]
    subgraph SNK["Sink connector"]
        direction LR
        CV2["Converter: deserialize"] --> T2["SMT"] --> SK["Sink task"] --> D["Đích"]
    end
    SRC --> K --> SNK
```

**Converter** quyết định định dạng bytes trên topic, độc lập với connector:

| Converter | Dùng khi | Lưu ý |
|---|---|---|
| `StringConverter` | Key là chuỗi đơn giản | |
| `JsonConverter` | JSON không có registry | Mặc định `schemas.enable=true` bọc mỗi record trong `{"schema":...,"payload":...}`, rất phình. Tắt bằng `value.converter.schemas.enable=false` nếu đích không cần schema |
| `AvroConverter`, `ProtobufConverter`, `JsonSchemaConverter` | Có [Schema Registry](02-schema-registry.md) | Là plugin của Confluent, phải cài thêm |
| `ByteArrayConverter` | Chép nguyên bytes (MirrorMaker 2) | SMT không đọc được field |

Converter của sink phải **khớp** với cách dữ liệu đã được ghi vào topic. Lệch là lỗi ngay ở record đầu tiên.

**SMT (Single Message Transform)** biến đổi **một record độc lập**: che field (`MaskField`), bỏ hoặc đổi tên field (`ReplaceField`), chèn metadata (`InsertField`), lấy field làm key (`ValueToKey`), đổi tên topic (`RegexRouter`). `Filter` kết hợp **predicate** để chỉ áp dụng có điều kiện:

```properties
transforms=dropTombstone
transforms.dropTombstone.type=org.apache.kafka.connect.transforms.Filter
transforms.dropTombstone.predicate=isTombstone
predicates=isTombstone
predicates.isTombstone.type=org.apache.kafka.connect.transforms.predicates.RecordIsTombstone
```

Ranh giới: SMT không join, không giữ state, không nên gọi mạng. Cần những thứ đó thì dùng [Kafka Streams](03-kafka-streams.md) hoặc consumer riêng.

## 4. Triển khai: standalone và distributed

| | Standalone | Distributed |
|---|---|---|
| Cấu hình connector | File `.properties` hoặc REST | REST |
| Offset của source | File cục bộ (`offset.storage.file.filename`) | Topic (`offset.storage.topic`) |
| Chịu lỗi, scale | Không | Có |
| Exactly-once cho source | Không hỗ trợ | Có |
| Dùng khi | Thử nghiệm, agent thu log gắn với một máy | Production |

Production nên chạy distributed kể cả khi mới có một worker. Ba topic nội bộ đều phải là **compacted**; `config.storage.topic` phải có đúng **1 partition**; replication factor nên là 3. Từ Kafka 4.4 có `internal.topics.automatic.creation.enable=false` để buộc tạo tay các topic này (công cụ `connect-internal-topics.sh`), tính năng này chưa được chạy thử ở đây.

```properties
bootstrap.servers=kafka-1:9092,kafka-2:9092,kafka-3:9092
group.id=connect-prod
config.storage.topic=connect-prod-configs
offset.storage.topic=connect-prod-offsets
status.storage.topic=connect-prod-status
config.storage.replication.factor=3
offset.storage.replication.factor=3
status.storage.replication.factor=3
key.converter=org.apache.kafka.connect.storage.StringConverter
value.converter=org.apache.kafka.connect.json.JsonConverter
value.converter.schemas.enable=false
plugin.path=/opt/connect-plugins
```

## 5. REST API

Cổng mặc định là 8083. `PUT .../config` tạo mới hoặc cập nhật (idempotent), nên hợp với CI/CD hơn `POST /connectors`.

| Request | Tác dụng |
|---|---|
| `PUT /connectors/{name}/config` | Tạo hoặc cập nhật |
| `GET /connectors/{name}/status` | Trạng thái connector và từng task, kèm stack trace |
| `POST /connectors/{name}/restart?includeTasks=true&onlyFailed=true` | Restart phần đang `FAILED` |
| `PUT /connectors/{name}/pause` và `/resume` | Tạm dừng (task vẫn giữ tài nguyên) và chạy lại |
| `PUT /connectors/{name}/stop` | Dừng và huỷ task. Bắt buộc trước khi sửa offset |
| `GET`, `PATCH`, `DELETE /connectors/{name}/offsets` | Xem, sửa, xoá offset |
| `DELETE /connectors/{name}` | Xoá connector |

Ví dụ đã chạy trên Kafka 3.8 (standalone, `FileStreamSink`, chỉ để học): sink đọc JSON, che `email`, đẩy record hỏng vào DLQ.

```json
{
  "connector.class": "org.apache.kafka.connect.file.FileStreamSinkConnector",
  "topics": "eco-in",
  "file": "/tmp/eco-connect/out.txt",
  "errors.tolerance": "all",
  "errors.deadletterqueue.topic.name": "eco-dlq",
  "errors.deadletterqueue.topic.replication.factor": "1",
  "errors.deadletterqueue.context.headers.enable": "true",
  "transforms": "mask",
  "transforms.mask.type": "org.apache.kafka.connect.transforms.MaskField$Value",
  "transforms.mask.fields": "email",
  "transforms.mask.replacement": "***"
}
```

Với đầu vào gồm hai record JSON hợp lệ và một chuỗi `not-json`, file kết quả có:

```text
{email=***, id=1}
{email=***, id=2}
```

Record `not-json` nằm trong `eco-dlq` với header `__connect.errors.stage: VALUE_CONVERTER`.

## 6. Offset

| | Source | Sink |
|---|---|---|
| Ý nghĩa | Vị trí ở hệ thống nguồn (LSN, binlog position, id, timestamp) | Offset Kafka thông thường |
| Lưu ở | `offset.storage.topic` | `__consumer_offsets`, group `connect-<name>` |

Sửa offset để đọc lại (Kafka 3.6 trở lên): **stop → PATCH → resume**.

```bash
curl -X PUT localhost:8083/connectors/eco-sink/stop
curl -X PATCH localhost:8083/connectors/eco-sink/offsets \
  -H 'Content-Type: application/json' \
  -d '{"offsets":[{"partition":{"kafka_topic":"eco-in","kafka_partition":0},"offset":{"kafka_offset":0}}]}'
curl -X PUT localhost:8083/connectors/eco-sink/resume
```

Khi chạy thử, sau resume file đích **nhận lại mọi record thêm một lần**. Đọc lại chỉ an toàn khi đích ghi idempotent (upsert theo key).

Với JDBC source kiểu query (không phải CDC), cột dùng làm offset phải tăng đơn điệu **theo thứ tự commit**. `updated_at` do ứng dụng gán có thể commit muộn hơn một giá trị lớn hơn đã đọc, và hàng đó bị bỏ sót. Cách này cũng không thấy được delete. Xem [Debezium](05-debezium-cdc.md).

## 7. Xử lý lỗi và dead letter queue

| Cấu hình | Mặc định | Tác dụng |
|---|---|---|
| `errors.tolerance` | `none` | Lỗi đầu tiên làm task `FAILED`. `all` thì bỏ qua record lỗi |
| `errors.retry.timeout` | `0` | Tổng thời gian retry thao tác lỗi tạm thời |
| `errors.retry.delay.max.ms` | `60000` | Trần khoảng cách giữa hai lần retry |
| `errors.log.enable` | `false` | Ghi lỗi ra log |
| `errors.deadletterqueue.topic.name` | rỗng | Topic DLQ, **chỉ cho sink** |
| `errors.deadletterqueue.context.headers.enable` | `false` | Ghi nguyên nhân vào header |

`errors.tolerance=all` mà **không có DLQ và không log** nghĩa là mất dữ liệu trong im lặng. Cơ chế này áp dụng cho lỗi ở converter, SMT, và cho lỗi mà sink connector chủ động báo qua `ErrantRecordReporter`. Lỗi ghi vào đích mà connector không báo kiểu đó vẫn làm task `FAILED`.

## 8. Delivery semantics

| Chiều | Mặc định | Muốn exactly-once |
|---|---|---|
| Source | At-least-once: record có thể được gửi lại sau restart | Worker đặt `exactly.once.source.support=enabled` (từ 3.3, chỉ distributed), **và** connector phải hỗ trợ. Cluster đang chạy cần nâng hai bước: `preparing` rồi `enabled` |
| Sink | At-least-once | Do connector quyết định: ghi idempotent theo `topic-partition-offset` hoặc theo key, hoặc lưu offset cùng transaction ở đích |

Consumer đọc topic do source exactly-once ghi phải đặt `isolation.level=read_committed`.

## 9. Bảo mật

> [!warning]
> REST API mặc định **không có xác thực**. Ai gọi được nó có thể tạo connector đọc hoặc ghi mọi thứ worker với tới, kể cả nạp class. Không mở cổng 8083 ra ngoài mạng quản trị.

- Không ghi mật khẩu thẳng vào config connector (nó được trả về qua REST và lưu trong topic). Dùng **config provider**:

```properties
# worker
config.providers=file
config.providers.file.class=org.apache.kafka.common.config.provider.FileConfigProvider
# connector
database.password=${file:/etc/connect/secrets.properties:db.password}
```

- Plugin chạy code tuỳ ý trong worker: chỉ cài plugin tin cậy.
- Từ Kafka 4.2 nên đặt `connector.client.config.override.policy=Allowlist` và liệt kê đúng cấu hình được phép ghi đè. Đây sẽ là mặc định ở Kafka 5.0.

## 10. Giám sát và vận hành

| Theo dõi | Vì sao |
|---|---|
| Trạng thái từng **task** | Connector `RUNNING` trong khi task `FAILED` là chuyện bình thường. Task không tự restart |
| Lag của group `connect-<name>` | Sink chậm hơn producer |
| Độ trễ và lag phía source | Không có consumer lag, phải xem metric của connector |
| Tốc độ ghi vào DLQ | DLQ tăng là pipeline đang mất dữ liệu ở đích |
| Số lần rebalance của worker | Worker bất ổn |

- Đổi config connector làm task restart: coi như deploy.
- Ghim phiên bản plugin, thử ở staging trước khi nâng. Nâng worker theo kiểu rolling.
- Sink chậm thì lag nằm lại trong Kafka (dữ liệu an toàn tới hết retention). Source chậm thì tồn đọng nằm ở **nguồn**, ví dụ WAL của PostgreSQL phình ra.

## 11. Lỗi thường gặp

❌ Giám sát mỗi connector state, hoặc chỉ nhìn lag.
✅ Alert theo trạng thái task và tốc độ DLQ.

❌ `errors.tolerance=all` không kèm DLQ.
✅ DLQ, header ngữ cảnh, alert, và quy trình xử lý lại.

❌ Tăng `tasks.max` lên 20 cho topic 4 partition.
✅ Tối đa 4 sink task có việc. Muốn hơn phải tăng partition (cân nhắc [ảnh hưởng tới ordering theo key](../03-design-and-architecture/02-partition-strategy.md)).

❌ Chuỗi 6 SMT lồng điều kiện thành một "service" viết bằng JSON.
✅ Một hai SMT đơn giản. Phần còn lại đưa vào Streams hoặc consumer có test.

❌ Quên `value.converter.schemas.enable=false` rồi thấy message phình gấp nhiều lần.
✅ Tắt, hoặc chuyển sang converter có Schema Registry.

❌ Một task `FAILED` vì một record hỏng làm đứng cả pipeline nhiều giờ.
✅ Quyết định trước: dừng (dữ liệu tài chính cần đúng thứ tự) hay bỏ qua vào DLQ (log, analytics).

## 12. Câu hỏi phỏng vấn

> [!question]- Khi nào chọn Kafka Connect thay vì tự viết consumer?
> Khi luồng chủ yếu là chép và biến đổi nhẹ, có connector tốt, và cần offset, retry, scale sẵn. Không chọn khi có business logic, cần kiểm soát transaction với đích, hoặc connector không đáng tin.

> [!question]- `tasks.max=10` nhưng chỉ thấy 1 task, vì sao?
> `tasks.max` là trần. Connector quyết định số task theo cách nguồn chia được. CDC đọc một log tuần tự nên chỉ 1 task.

> [!question]- Đọc lại dữ liệu của một sink connector thế nào?
> Stop connector, PATCH offset qua REST (hoặc `kafka-consumer-groups --reset-offsets` trên group `connect-<name>` khi group không còn member), rồi resume. Đích phải idempotent, nếu không sẽ trùng.

> [!question]- Connect có exactly-once không?
> Source: có ở mức framework từ 3.3 nếu bật và connector hỗ trợ. Sink: phụ thuộc connector và đích. Không có công tắc chung đảm bảo end-to-end.

## Tham khảo

- [Kafka Connect (Apache Kafka 4.4)](https://kafka.apache.org/44/kafka-connect/user-guide/)
- [Kafka Connect cho Confluent Platform](https://docs.confluent.io/platform/current/connect/index.html)
- [KIP-618: Exactly-once source connectors](https://cwiki.apache.org/confluence/display/KAFKA/KIP-618%3A+Exactly-Once+Support+for+Source+Connectors)
- [KIP-875: Offset management](https://cwiki.apache.org/confluence/display/KAFKA/KIP-875%3A+First-class+offsets+support+in+Kafka+Connect)

---

← [Kafka so với RabbitMQ, SQS, Pulsar](../03-design-and-architecture/09-kafka-vs-rabbitmq-vs-sqs-pulsar.md) · [Schema Registry](02-schema-registry.md) →
