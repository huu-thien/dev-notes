// Chặng producer (hướng CCDAK). Tra từ kafka.apache.org (docs 4.4, javadoc, KIP-794) ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'producer',
  title: 'Producer: gửi dữ liệu đúng cách',
  summary: 'Đi theo một record từ lời gọi send() tới broker: serializer, partitioner, batch, nén, acks, retry, idempotence và xử lý lỗi.',
  nodes: [
    { id: 'app', kind: 'group', label: 'Order service (JVM)', at: [-3.6, 0.5], size: [11.6, 9], info: 'Tiến trình ứng dụng. Producer client chạy ngay bên trong nó.' },
    { id: 'cluster', kind: 'group', label: 'Kafka cluster', at: [6.3, 0.5], size: [7, 9], info: 'Các broker nhận produce request.' },
    { id: 'code', kind: 'container', label: 'Code nghiệp vụ', at: [-8, -2], info: 'Tạo ProducerRecord và gọi send().' },
    { id: 'serializer', kind: 'files', label: 'Serializer', at: [-5.2, -2], info: 'Đổi key và value thành byte.' },
    { id: 'partitioner', kind: 'route', label: 'Partitioner', at: [-2.4, -2], info: 'Chọn partition cho record.' },
    { id: 'batch0', kind: 'queue', label: 'Batch orders-P0', at: [0.6, -2], info: 'Bộ đệm theo từng partition trong buffer.memory.' },
    { id: 'batch1', kind: 'queue', label: 'Batch orders-P1', at: [0.6, 0.6], info: 'Batch đang gom record cho partition 1.' },
    { id: 'sender', kind: 'function', label: 'Sender (I/O thread)', at: [0.6, 3.6], info: 'Luồng nền lấy batch đầy hoặc hết linger và gửi đi; cũng chạy callback.' },
    { id: 'callback', kind: 'function', label: 'Callback', at: [-5.2, 3.6], info: 'Được gọi khi record được xác nhận hoặc thất bại.' },
    { id: 'l0', kind: 'queue', label: 'orders-P0 (leader)', at: [4.6, -2], info: 'Leader của partition 0.' },
    { id: 'l1', kind: 'queue', label: 'orders-P1 (leader)', at: [4.6, 0.6], info: 'Leader của partition 1.' },
    { id: 'follower', kind: 'queue', label: 'Follower replicas', at: [8, -0.6], info: 'Bản sao chép từ leader; thuộc ISR khi theo kịp.' },
    { id: 'guard', kind: 'guard', label: 'ISR / acks', at: [8, 2.6], info: 'Điều kiện để broker xác nhận ghi.' },
    { id: 'seq', kind: 'guard', label: 'PID + sequence', at: [4.6, 3.6], info: 'Broker kiểm số thứ tự để loại record gửi lại.' },
    { id: 'monitor', kind: 'monitor', label: 'Producer metrics', at: [-2.4, 6.8], info: 'record-error-rate, record-retry-rate, batch-size-avg, buffer-available-bytes...' },
  ],
  lessons: [
    {
      id: 'producer-api',
      title: '1. Producer API cơ bản',
      body: `
## Ba cấu hình bắt buộc
~~~java
Properties p = new Properties();
p.put("bootstrap.servers", "kafka1:9092,kafka2:9092");
p.put("key.serializer", "org.apache.kafka.common.serialization.StringSerializer");
p.put("value.serializer", "org.apache.kafka.common.serialization.StringSerializer");

try (KafkaProducer<String, String> producer = new KafkaProducer<>(p)) {
    ProducerRecord<String, String> rec = new ProducerRecord<>("orders", "c42", "tao-don");
    producer.send(rec, (md, ex) -> {
        if (ex != null) log.error("gui that bai", ex);
        else log.info("p={} offset={}", md.partition(), md.offset());
    });
}
~~~

## send() là bất đồng bộ
send() đưa record vào buffer rồi **trả về ngay** một Future<RecordMetadata>. Luồng nền mới thực sự gửi.

| Cách dùng | Đặc điểm |
|---|---|
| Fire and forget | Bỏ qua kết quả, lỗi có thể trôi mất |
| Đồng bộ: send(rec).get() | Đơn giản, chậm vì chờ từng record |
| Callback | Vừa nhanh vừa biết lỗi (khuyến dùng) |

## Ví dụ số
Round trip 10 ms. Gửi đồng bộ từng record: tối đa khoảng 100 record/giây mỗi luồng. Bất đồng bộ: nhiều record đi chung một batch, hàng chục nghìn record/giây là bình thường.

## Thread safety
KafkaProducer **thread-safe**. Dùng **chung một instance** giữa các luồng thường nhanh hơn tạo nhiều instance.

## flush() và close()
- **flush()**: chặn cho tới khi các record đã gửi được hoàn tất. Không gọi trong callback.
- **close()**: chờ record còn lại được gửi rồi giải phóng tài nguyên. Thoát tiến trình mà không close có thể mất record còn trong buffer.

## Luồng đi bên trong
Lời gọi send() lần lượt: lấy metadata nếu chưa có, chạy serializer, chọn partition, xếp record vào batch. Sau đó luồng nền (Sender) gửi batch tới leader, nhận phản hồi và gọi callback. Vì vậy có hai loại lỗi: lỗi **ném ngay** ở luồng gọi (như serialization) và lỗi trả về **qua Future hoặc callback** (như record quá lớn, timeout). Code chỉ bọc try/catch quanh send() sẽ bỏ sót loại thứ hai.

Luôn truyền callback hoặc kiểm Future; một producer không đọc kết quả là producer không biết mình đang mất dữ liệu.

## Mẹo đề thi
"Record không tới topic, chương trình thoát ngay sau send()" → thiếu flush() hoặc close().

## Bẫy thường gặp
- Tạo producer mới cho mỗi request HTTP.
- Tưởng send() trả về nghĩa là broker đã nhận.
`,
      focus: ['code', 'sender', 'callback', 'l0'],
      adds: ['app', 'cluster', 'code', 'sender', 'callback', 'l0'],
      flows: [
        { label: 'send() rồi nhận callback', path: ['code', 'sender', 'l0', 'sender', 'callback'], ok: true, note: 'Code nghiệp vụ không phải chờ.' },
        { label: 'Thoát ngay, không close()', path: ['code', 'sender'], ok: false, note: 'Record còn trong buffer chưa được gửi.' },
      ],
    },
    {
      id: 'record-serializer',
      title: '2. ProducerRecord và serializer',
      body: `
## Thành phần của record
| Trường | Bắt buộc | Ghi chú |
|---|---|---|
| topic | Có | |
| value | Có tham số | null là tombstone trên topic compact |
| key | Không | Ảnh hưởng chọn partition và compaction |
| partition | Không | Chỉ định tay |
| timestamp | Không | Bỏ trống thì producer lấy giờ hiện tại |
| headers | Không | Metadata kèm theo |

~~~java
ProducerRecord<String, String> rec = new ProducerRecord<>("orders", "c42", "tao-don");
rec.headers().add("trace-id", "abc123".getBytes(StandardCharsets.UTF_8));
~~~

## Timestamp
Theo cấu hình topic **message.timestamp.type**:
- **CreateTime** (mặc định): dùng giờ producer đặt.
- **LogAppendTime**: broker ghi đè bằng giờ của broker.

Broker 4.x mặc định từ chối record có timestamp ở **tương lai quá 1 giờ** (message.timestamp.after.max.ms).

## Serializer
Kafka chỉ lưu **byte**. Serializer biến đối tượng thành byte; consumer phải dùng deserializer **tương ứng**.

| Sẵn có | Dùng cho |
|---|---|
| StringSerializer | Chuỗi |
| IntegerSerializer, LongSerializer | Số |
| ByteArraySerializer | Byte thô |

Dữ liệu có cấu trúc nên dùng Avro, Protobuf hoặc JSON Schema với Schema Registry.

## Lỗi serialization
Xảy ra **ngay trong send()**, trước khi có gì ra mạng: ném SerializationException cho luồng gọi. Retry không giúp ích.

## Interceptor
**interceptor.classes** cho phép xem hoặc sửa record trước khi gửi và nhận thông báo khi được xác nhận, hay dùng cho tracing.

## Ví dụ số
Key "c42" là 3 byte, value JSON 500 byte, header 15 byte: khoảng 518 byte trước overhead. 1.000 record/giây ≈ 0,5 MB/s.

## Đổi định dạng dữ liệu
Kafka không kiểm nội dung: producer đổi JSON bỏ một trường thì broker vẫn nhận, consumer cũ hỏng khi đọc. Với dữ liệu dùng chung nhiều đội, đăng ký schema và đặt quy tắc tương thích để lỗi bị chặn ngay ở producer. Chi tiết ở chặng Schema Registry.

Header hợp cho thông tin **đi kèm** mà consumer hoặc công cụ cần đọc không phải giải mã value: trace id, tên nguồn, phiên bản định dạng.

## Mẹo đề thi
Consumer đọc ra "ký tự lạ" thường là lệch cặp serializer và deserializer (ví dụ ghi LongSerializer, đọc StringDeserializer).

## Bẫy thường gặp
- Nhét cả file lớn vào value; nên lưu file ở ngoài và gửi đường dẫn.
- Nghĩ header được dùng để chọn partition.
`,
      focus: ['code', 'serializer'],
      adds: ['serializer'],
      flows: [
        { label: 'Object thành byte', path: ['code', 'serializer', 'sender', 'l0'], ok: true, note: 'Broker chỉ thấy byte.' },
        { label: 'Sai kiểu dữ liệu', path: ['code', 'serializer'], ok: false, note: 'SerializationException ném ngay từ send().' },
      ],
    },
    {
      id: 'partitioner',
      title: '3. Chọn partition',
      body: `
## Thứ tự quyết định
| Tình huống | Partition |
|---|---|
| Record ghi rõ partition | Dùng đúng số đó |
| Có custom partitioner | Theo class đó |
| Có key | Hash của key (Java: murmur2) chia theo số partition |
| Không key | Sticky: dồn vào một partition rồi đổi |

## Sticky partitioning cho record không key
Producer không xoay vòng từng record. Nó dồn record vào một partition, sau khi đã gửi khoảng **batch.size** byte thì chọn partition khác (KIP-794). Batch đầy nhanh hơn, ít request hơn.

Mặc định **partitioner.adaptive.partitioning.enable=true**: broker đang chậm nhận ít record hơn.

Lưu ý: javadoc của ProducerRecord vẫn mô tả ngắn gọn là "round-robin"; hành vi thực tế là sticky theo batch.

## Liên quan cấu hình
| Config | Mặc định |
|---|---|
| partitioner.class | null (logic có sẵn) |
| partitioner.ignore.keys | false |

Đặt ignore.keys=true: key vẫn được lưu nhưng không dùng để chọn partition. DefaultPartitioner và UniformStickyPartitioner đã bị **gỡ** ở 4.0.

## Custom partitioner
~~~java
public class VipPartitioner implements Partitioner {
    public int partition(String topic, Object key, byte[] keyBytes,
                         Object value, byte[] valueBytes, Cluster cluster) {
        int n = cluster.partitionsForTopic(topic).size();
        if ("vip".equals(key)) return 0;
        return 1 + Utils.toPositive(Utils.murmur2(keyBytes)) % (n - 1);
    }
    public void close() {}
    public void configure(Map<String, ?> configs) {}
}
~~~
Ví dụ giả định key luôn khác null và topic có ít nhất 2 partition.

## Client khác ngôn ngữ
Client dựa trên librdkafka mặc định hash key bằng **CRC32**, khác Java. Cùng key có thể vào partition khác nhau, làm join sai. Cấu hình partitioner kiểu murmur2 để khớp.

## Ví dụ hot partition
Topic 6 partition, một khách chiếm 70% lưu lượng và key là customerId: một partition gánh hơn 70%. Lựa chọn:
- Ghép thêm thành phần vào key (customerId-orderId) nếu chỉ cần thứ tự **theo đơn**.
- Custom partitioner dành riêng vài partition cho khách lớn.

Cả hai đều đổi phạm vi thứ tự, nên phải hỏi trước nghiệp vụ cần thứ tự ở mức nào.

## Mẹo đề thi
"Một khách hàng cực lớn làm nghẽn một partition" → custom partitioner hoặc đổi cách chọn key.

## Bẫy thường gặp
- Nghĩ record không key được chia đều tuyệt đối từng cái một.
- Ghi cứng số partition trong code.
`,
      focus: ['partitioner', 'batch0', 'batch1'],
      adds: ['partitioner', 'batch0', 'batch1', 'l1'],
      flows: [
        { label: 'Key c42 → P1', path: ['code', 'serializer', 'partitioner', 'batch1', 'sender', 'l1'], ok: true, note: 'Hash chạy trên byte đã serialize.' },
        { label: 'Không key: đang dính vào P0', path: ['partitioner', 'batch0', 'sender', 'l0'], ok: true, note: 'Đủ khoảng batch.size byte thì đổi partition.' },
      ],
    },
    {
      id: 'batching',
      title: '4. Batching, linger và buffer',
      body: `
## Batch theo partition
Producer gom record **cùng partition** thành batch. Một request tới broker có thể chứa nhiều batch.

| Config | Mặc định | Ý nghĩa |
|---|---|---|
| batch.size | 16384 byte | Cỡ tối đa một batch; 0 là tắt batching |
| linger.ms | **5** (trước 4.0 là 0) | Chờ thêm để batch đầy |
| buffer.memory | 33554432 (32 MiB) | Tổng bộ nhớ cho record chờ gửi |
| max.block.ms | 60000 | send() được chặn tối đa bao lâu |

## Khi nào batch được gửi
Batch **đầy** batch.size, **hoặc** đã chờ đủ linger.ms. linger là trần chờ, không phải độ trễ bắt buộc khi batch đã đầy.

## Đánh đổi
| Muốn | Chỉnh |
|---|---|
| Throughput cao | Tăng batch.size, linger.ms (ví dụ 64 KB, 20 ms), bật nén |
| Latency thấp | linger.ms=0, batch mặc định |

## Ví dụ số
Record 1 KB, 1.000 record/giây vào **một** partition: trong 5 ms tới khoảng 5 record, batch chưa đầy 16 KB. Đặt linger.ms=20: khoảng 20 record mỗi batch, số request giảm chừng 4 lần, đổi lại thêm tối đa khoảng 15 ms.

## Buffer đầy
Ứng dụng sinh dữ liệu nhanh hơn tốc độ gửi thì buffer đầy. send() **chặn**; quá max.block.ms thì Future thất bại với BufferExhaustedException. max.block.ms cũng áp dụng khi chờ metadata của topic.

~~~properties
batch.size=65536
linger.ms=20
buffer.memory=67108864
~~~

## Theo dõi
| Metric | Đọc |
|---|---|
| batch-size-avg | Batch có đầy không |
| record-queue-time-avg | Record chờ trong buffer bao lâu |
| buffer-available-bytes | Sắp cạn buffer chưa |

## Ai quyết định độ trễ
Độ trễ từ send() tới callback gồm: chờ trong batch (tối đa khoảng linger.ms khi tải thấp), chờ tới lượt gửi, đường mạng, broker ghi và nhân bản. Với linger.ms=5 và nhân bản 8 ms, giảm linger về 0 chỉ bớt được một phần nhỏ.

Tăng partition cũng ảnh hưởng batching: cùng tải chia cho nhiều partition thì mỗi batch ít record hơn.

## Mẹo đề thi
"Tăng throughput, chấp nhận thêm vài ms" → tăng linger.ms và batch.size.

## Bẫy thường gặp
- Tăng batch.size mà giữ linger rất nhỏ ở tải thấp: batch vẫn nhỏ.
- Nghĩ buffer.memory là giới hạn mỗi partition.
`,
      focus: ['batch0', 'batch1', 'sender', 'monitor'],
      adds: ['monitor'],
      flows: [
        { label: 'Batch đầy được gửi ngay', path: ['partitioner', 'batch0', 'sender', 'l0'], ok: true, note: 'Không cần chờ hết linger.' },
        { label: 'Buffer đầy quá max.block.ms', path: ['code', 'serializer', 'partitioner', 'batch1'], ok: false, note: 'Broker chậm hơn tốc độ sinh dữ liệu.' },
      ],
    },
    {
      id: 'compression',
      title: '5. Compression',
      body: `
## Nén theo batch
Producer nén **cả batch**; broker lưu nguyên dạng nén và consumer tự giải nén. Lợi cả mạng, đĩa và replication. Batch càng đầy, nén càng hiệu quả.

## compression.type (producer)
Mặc định **none**.

| Codec | Đặc điểm thường gặp |
|---|---|
| gzip | Tỉ lệ nén tốt, tốn CPU |
| snappy | Nhẹ CPU, tỉ lệ vừa |
| lz4 | Rất nhanh |
| zstd | Cân bằng tốt giữa tỉ lệ và tốc độ |

Đây là xu hướng chung; kết quả thật tuỳ dữ liệu, hãy đo.

## Mức nén
| Config | Mặc định | Dải |
|---|---|---|
| compression.gzip.level | -1 | 1-9 hoặc -1 |
| compression.lz4.level | 9 | 1-17 |
| compression.zstd.level | 3 | -131072 đến 22 |

## Cấu hình ở topic
**compression.type** của topic mặc định **producer**: giữ codec của producer. Nếu topic đặt codec khác, broker phải giải nén rồi **nén lại**, tốn CPU broker.

~~~properties
compression.type=zstd
linger.ms=20
batch.size=65536
~~~

## Ví dụ số
100 MB/s JSON, giả sử nén còn 25% và RF=3.

| | Ghi đĩa toàn cluster | Traffic replication |
|---|---|---|
| Không nén | 300 MB/s | 200 MB/s |
| Nén | 75 MB/s | 50 MB/s |

## Giới hạn kích thước
max.message.bytes của topic tính trên batch **sau nén**. max.request.size của producer (1 MiB) giới hạn request và cũng chặn cỡ batch trước nén.

## Chọn thế nào
Bắt đầu với lz4 hoặc zstd, đo ba thứ trước và sau: byte ghi ra mỗi giây, CPU của producer, thời gian xử lý của consumer. Metric compression-rate-avg cho biết tỉ lệ đang đạt; giá trị gần 1 nghĩa là nén gần như không có tác dụng.

Consumer dùng client hỗ trợ codec đó thì không phải đổi cấu hình gì.

## Mẹo đề thi
- "Giảm băng thông và đĩa, không sửa consumer" → bật compression.type ở producer.
- "CPU broker cao sau khi đổi config topic" → nghi nén lại do codec không khớp.

## Bẫy thường gặp
- Nén dữ liệu đã nén sẵn (ảnh JPEG, video): tốn CPU, gần như không lợi.
- Nén record đơn lẻ (batch 1 record) rồi kết luận nén vô dụng.
`,
      focus: ['batch0', 'batch1', 'sender', 'follower'],
      adds: ['follower'],
      flows: [
        { label: 'Batch nén đi tới leader rồi follower', path: ['batch1', 'sender', 'l1', 'follower'], ok: true, note: 'Không giải nén để chép sang replica.' },
      ],
    },
    {
      id: 'acks',
      title: '6. acks: xác nhận ghi',
      body: `
## Ba mức
| acks | Ý nghĩa | RecordMetadata.offset | Rủi ro |
|---|---|---|---|
| 0 | Không chờ broker | luôn -1 | Mất mà không biết |
| 1 | Leader đã ghi | có | Leader chết trước khi follower chép |
| all / -1 | Toàn bộ ISR đã có | có | Thấp nhất |

Mặc định hiện nay là **all**.

## acks=0
Record coi như gửi xong khi vào socket buffer. **retries không có tác dụng** vì producer không biết có lỗi. Hợp với số đo cảm biến tần suất cao, mất vài điểm chấp nhận được.

## acks=all và min.insync.replicas
acks=all chỉ mạnh khi topic có **min.insync.replicas ≥ 2**. Nếu ISR co còn 1 và min=1 thì "all" chỉ còn là leader.

Khi ISR < min.insync.replicas: NotEnoughReplicasException. Lỗi **retriable**, producer tự thử lại.

~~~properties
acks=all
# topic: replication.factor=3, min.insync.replicas=2
~~~

## Ví dụ số
Latency leader 2 ms, follower chậm nhất trong ISR 8 ms: acks=1 trả lời sau khoảng 2 ms, acks=all sau khoảng 8 ms (chưa kể mạng). Gửi bất đồng bộ và batching nên throughput không giảm theo tỉ lệ đó.

## Chọn theo yêu cầu
| Yêu cầu | acks |
|---|---|
| Đơn hàng, thanh toán | all |
| Log ứng dụng, chịu mất ít | 1 |
| Telemetry khối lượng cực lớn | 0 hoặc 1 |

## Đọc kết quả
~~~java
RecordMetadata md = producer.send(rec).get();
System.out.println(md.topic() + " p=" + md.partition() + " offset=" + md.offset());
~~~

get() ném ExecutionException bọc lỗi thật bên trong. Cách này dễ dùng cho script hoặc test, không hợp cho đường nóng vì mỗi lần chỉ có một record đang bay.

acks quyết định **khi nào** callback báo thành công, không đổi nơi ghi: mọi mức đều ghi vào leader và follower vẫn chép như nhau.

## Mẹo đề thi
- Đặt acks=0 hoặc 1 sẽ **tắt idempotence** (nếu không bật tường minh).
- "Producer nhận offset -1 cho mọi record" → acks=0.

## Bẫy thường gặp
- Nghĩ acks=all chờ mọi replica đã cấu hình; thật ra chỉ chờ ISR.
- Nghĩ acks là cấu hình topic: nó ở **producer**.
`,
      focus: ['sender', 'l0', 'follower', 'guard'],
      adds: ['guard'],
      flows: [
        { label: 'acks=all', path: ['sender', 'l0', 'follower', 'guard', 'sender', 'callback'], ok: true, note: 'Callback chạy sau khi ISR đã có record.' },
        { label: 'ISR dưới ngưỡng', path: ['sender', 'l0', 'guard'], ok: false, note: 'NotEnoughReplicas, producer sẽ retry.' },
      ],
    },
    {
      id: 'retry-timeout',
      title: '7. Retry và timeout',
      body: `
## Các đồng hồ
| Config | Mặc định | Đo gì |
|---|---|---|
| max.block.ms | 60000 | send() chờ metadata hoặc buffer |
| linger.ms | 5 | Chờ gom batch |
| request.timeout.ms | 30000 | Chờ phản hồi của **một** request |
| retry.backoff.ms | 100 | Chờ trước lần thử lại, tăng dần |
| retry.backoff.max.ms | 1000 | Trần của thời gian chờ đó |
| retries | 2147483647 | Số lần thử lại |
| delivery.timeout.ms | **120000** | Trần tổng từ khi send() trả về tới khi có kết quả |

## delivery.timeout.ms là cái nên chỉnh
Bao trùm cả thời gian nằm trong batch, chờ phản hồi và retry. Tài liệu khuyên dùng nó để điều khiển retry thay vì retries. Ràng buộc:

delivery.timeout.ms ≥ request.timeout.ms + linger.ms

~~~properties
delivery.timeout.ms=300000
request.timeout.ms=30000
linger.ms=20
~~~

## Ví dụ
Leader chết, bầu leader mới mất vài giây. Producer nhận lỗi metadata (retriable), làm mới metadata, gửi lại: callback báo **thành công**, ứng dụng không phải làm gì.

Cluster ngừng 3 phút với delivery.timeout.ms=120000: sau 2 phút record thất bại với TimeoutException trong callback. Ứng dụng phải quyết định: lưu vào outbox, ghi log, hay dừng nhận request.

## Timeout không có nghĩa là chưa ghi
Request có thể đã tới broker và được ghi, chỉ phản hồi bị mất. Ứng dụng tự gọi send() lại có thể tạo **bản trùng** mà idempotence không nhận ra, vì đó là một record mới.

## Ngân sách thời gian
Giả sử mặc định và leader không phản hồi: lần gửi đầu chờ tối đa 30 giây, rồi backoff và thử lại; trong 120 giây có chừng vài lần thử. Vì vậy retries gần như vô hạn về số nhưng bị **thời gian** chặn lại.

Nếu API của bạn phải trả lời người dùng trong 2 giây, đừng ép delivery.timeout.ms xuống 2 giây (còn phải lớn hơn request.timeout.ms + linger.ms). Hãy đặt giới hạn chờ ở tầng ứng dụng, ví dụ get(2, TimeUnit.SECONDS), và xử lý trường hợp "chưa biết kết quả".

## Mẹo đề thi
- "Chịu được broker restart lâu hơn" → tăng delivery.timeout.ms.
- "send() treo 60 giây rồi lỗi" → max.block.ms: không lấy được metadata (sai địa chỉ, topic không tồn tại, thiếu quyền).

## Bẫy thường gặp
- Đặt retries=0 để "tránh trùng": mất record khi lỗi thoáng qua, và tắt idempotence.
- Tự viết vòng lặp retry quanh send() thay cho cơ chế có sẵn.
`,
      focus: ['sender', 'l0', 'l1', 'callback'],
      adds: [],
      flows: [
        { label: 'Retry tới leader mới thành công', path: ['batch0', 'sender', 'l0', 'sender', 'callback'], ok: true, note: 'Lỗi thoáng qua được che đi.' },
        { label: 'Hết delivery.timeout.ms', path: ['batch1', 'sender', 'l1'], ok: false, note: 'Callback nhận TimeoutException.' },
      ],
    },
    {
      id: 'idempotence',
      title: '8. Idempotence và thứ tự',
      body: `
## Vấn đề
Broker ghi xong nhưng phản hồi mất. Producer gửi lại, log có **hai bản**.

## Idempotent producer
Broker cấp cho producer một **producer id**; mỗi batch kèm **sequence number** theo partition. Broker thấy số đã ghi thì không ghi lần nữa.

| Điều kiện | Giá trị |
|---|---|
| acks | all |
| retries | > 0 |
| max.in.flight.requests.per.connection | ≤ 5 |

**enable.idempotence=true** là mặc định.

## Cấu hình xung đột
| Trường hợp | Kết quả |
|---|---|
| Không đặt enable.idempotence, nhưng acks=1 hoặc retries=0 | Idempotence bị **tắt** |
| Đặt tường minh enable.idempotence=true kèm cấu hình xung đột | **ConfigException** |
| in-flight > 5 khi idempotence đang bật (kể cả chỉ bật theo mặc định) | **ConfigException** |

Từ 4.0, riêng in-flight > 5 không còn bị lặng lẽ tắt idempotence: producer báo lỗi ngay khi khởi tạo.

## Thứ tự
Không idempotence, in-flight > 1 và có retry: batch 1 lỗi, batch 2 thành công, batch 1 gửi lại → **đảo thứ tự**. Với idempotence và in-flight ≤ 5, thứ tự trong partition được giữ.

~~~properties
enable.idempotence=true
acks=all
max.in.flight.requests.per.connection=5
~~~

## Phạm vi của đảm bảo
Chỉ trong **một phiên** producer, cho retry nội bộ của client.

| Tình huống | Có khử trùng? |
|---|---|
| Client tự retry | Có |
| Ứng dụng gọi send() lại cùng nội dung | Không |
| Ứng dụng restart rồi gửi lại | Không |

Muốn ghi nguyên tử nhiều partition hoặc nối giữa các phiên: **transactional.id** và transaction, học ở chặng đảm bảo giao nhận.

## Chi phí
Idempotence chỉ thêm vài trường số trong batch nên gần như không tốn gì, đó là lý do nó bật mặc định. Lý do thường gặp khiến nó bị tắt là cấu hình chép lại từ hệ thống cũ còn acks=1. Khi nâng cấp client, rà lại file properties và đặt enable.idempotence=true tường minh để cấu hình sai báo lỗi ngay lúc khởi động thay vì âm thầm mất đảm bảo.

Bản trùng từ tầng ứng dụng thì xử lý bằng key nghiệp vụ: consumer nhớ orderId đã làm, hoặc ghi vào database theo kiểu upsert.

## Mẹo đề thi
"Không trùng do retry, giữ thứ tự, ít đổi code" → idempotence (kiểm không có cấu hình nào làm nó tắt).

## Bẫy thường gặp
- Nghĩ idempotence cho exactly-once đầu-cuối gồm cả consumer.
- Đặt max.in.flight=1 rồi tưởng đã hết trùng.
`,
      focus: ['sender', 'seq', 'l0'],
      adds: ['seq'],
      flows: [
        { label: 'Lần đầu được ghi', path: ['sender', 'seq', 'l0'], ok: true, note: 'Sequence mới, hợp lệ.' },
        { label: 'Gửi lại cùng sequence', path: ['sender', 'seq'], ok: false, note: 'Broker nhận ra bản đã ghi và không ghi thêm.' },
      ],
    },
    {
      id: 'errors',
      title: '9. Xử lý lỗi và gỡ rối',
      body: `
## Retriable và không retriable
| Retriable (client tự thử lại) | Không retriable |
|---|---|
| NotEnoughReplicasException | RecordTooLargeException |
| TimeoutException | RecordBatchTooLargeException |
| UnknownTopicOrPartitionException | InvalidTopicException |
| InvalidMetadataException (như đổi leader) | AuthenticationException |
| CorruptRecordException | AuthorizationException |

Lỗi retriable tới được callback nghĩa là **đã hết** số lần thử hoặc hết delivery.timeout.ms.

## Callback
~~~java
producer.send(rec, (md, ex) -> {
    if (ex == null) return;
    if (ex instanceof RetriableException) outbox.save(rec);
    else deadLetter.save(rec, ex);
});
~~~

- Callback của cùng một partition chạy **theo thứ tự**.
- Callback thường chạy trên **I/O thread**: làm việc nặng ở đó sẽ chặn việc gửi. Đẩy sang executor riêng.
- Khi có lỗi, metadata chứa giá trị -1.

## Record quá lớn
| Nơi | Config | Mặc định |
|---|---|---|
| Producer | max.request.size | 1048576 |
| Broker | message.max.bytes | 1048588 |
| Topic | max.message.bytes | 1048588 |

Gửi record 5 MB phải nới **cả chuỗi**, kể cả phía consumer và replication nên kiểm lại. Cách tốt hơn: lưu nội dung ở object storage, gửi tham chiếu.

## Bảng gỡ rối
| Triệu chứng | Kiểm |
|---|---|
| Treo rồi TimeoutException khi send() đầu tiên | bootstrap.servers, advertised.listeners, tên topic, ACL |
| record-retry-rate cao | Broker restart, mạng, ISR |
| Thông lượng thấp, batch-size-avg nhỏ | linger.ms, số partition, send().get() |
| CPU client cao | Codec, mức nén, serializer |

## Không để mất record lỗi
Một mẫu hay dùng là **outbox**: ghi sự kiện vào database cùng giao dịch nghiệp vụ, tiến trình riêng đọc và đẩy vào Kafka, chỉ đánh dấu đã gửi khi callback thành công. Kafka ngừng cũng không làm mất đơn hàng; đổi lại có thể gửi trùng sau restart nên consumer phải idempotent.

Lỗi nghiêm trọng như xác thực hay phân quyền nên làm ứng dụng **báo động** ngay, vì mọi record sau cũng sẽ lỗi.

## Mẹo đề thi
RecordTooLargeException: tăng retries **không** giải quyết.

## Bẫy thường gặp
- Callback rỗng: record thất bại mà không ai biết.
- Gọi flush() trong callback.
`,
      focus: ['callback', 'sender', 'monitor'],
      adds: [],
      flows: [
        { label: 'Metric lỗi và retry', path: ['sender', 'monitor'], ok: true, note: 'Giám sát trước khi người dùng phàn nàn.' },
        { label: 'Record vượt max.request.size', path: ['code', 'serializer', 'partitioner'], ok: false, note: 'Bị từ chối ngay ở client, không retry.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'mat-phan-hoi',
      title: 'Phản hồi bị mất',
      question: 'Broker đã ghi record nhưng kết nối đứt trước khi producer nhận xác nhận. Log có bị trùng không?',
      steps: [
        {
          label: 'Idempotence bật',
          failed: [],
          flows: [
            { label: 'Gửi lần đầu', path: ['sender', 'seq', 'l0'], ok: true, note: 'Đã ghi, nhưng phản hồi mất.' },
            { label: 'Retry', path: ['sender', 'seq'], ok: false, note: 'Trùng sequence, không ghi thêm.' },
          ],
          explanation: 'Log chỉ có một bản và producer vẫn nhận xác nhận thành công.',
        },
        {
          label: 'Idempotence tắt (acks=1)',
          failed: ['seq'],
          flows: [{ label: 'Retry được ghi lần nữa', path: ['sender', 'l0'], ok: true, note: 'Xuất hiện bản trùng.' }],
          explanation: 'Đặt acks=1 đã lặng lẽ tắt idempotence. Consumer phải tự khử trùng.',
        },
      ],
    },
    {
      id: 'cluster-gian-doan',
      title: 'Leader không tới được',
      question: 'Leader của P1 không tới được trong 5 phút, mọi cấu hình mặc định. Record đi đâu?',
      steps: [
        {
          label: 'Vài giây đầu',
          failed: [],
          flows: [{ label: 'Record vẫn vào batch', path: ['code', 'serializer', 'partitioner', 'batch1'], ok: true, note: 'send() vẫn trả về ngay.' }],
          explanation: 'Buffer hấp thụ gián đoạn ngắn; producer retry ngầm.',
        },
        {
          label: 'Quá delivery.timeout.ms',
          failed: ['l1'],
          flows: [
            { label: 'Batch P1 thất bại', path: ['batch1', 'sender', 'l1'], ok: false, note: 'Callback nhận TimeoutException sau 2 phút.' },
            { label: 'P0 vẫn chạy', path: ['batch0', 'sender', 'l0'], ok: true, note: 'Partition khác không bị ảnh hưởng.' },
          ],
          explanation: 'Ứng dụng phải xử lý record thất bại. Nếu buffer đầy trước đó, send() còn chặn tối đa max.block.ms.',
        },
      ],
    },
    {
      id: 'thieu-replica',
      title: 'ISR dưới min.insync.replicas',
      question: 'Topic RF=3, min=2; hai follower ngừng. Producer acks=all và acks=1 thấy gì?',
      steps: [
        {
          label: 'acks=all',
          failed: ['follower'],
          flows: [{ label: 'Ghi bị từ chối', path: ['sender', 'l0', 'guard'], ok: false, note: 'NotEnoughReplicas, retry tới hết hạn.' }],
          explanation: 'Ứng dụng biết dữ liệu chưa được nhận.',
        },
        {
          label: 'acks=1',
          failed: ['follower'],
          flows: [{ label: 'Leader vẫn xác nhận', path: ['sender', 'l0', 'sender', 'callback'], ok: true, note: 'Chỉ có một bản.' }],
          explanation: 'Callback báo thành công nhưng consumer chưa thấy record cho tới khi ISR đủ lại; nếu leader mất đĩa lúc này, record mất.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'producer-q1',
      domain: 2,
      stem: 'Chương trình batch gọi send() cho 10.000 record rồi thoát ngay. Topic chỉ nhận được một phần. Sửa thế nào?',
      options: [
        'Gọi close() hoặc flush() trước khi thoát',
        'Tăng buffer.memory để chứa được toàn bộ 10.000 record',
        'Đặt acks=0 để record được gửi đi nhanh hơn',
        'Tăng retries để producer gửi lại record còn thiếu',
      ],
      answer: [0],
      why: [
        'Đúng: send() bất đồng bộ, phải chờ buffer được gửi hết.',
        'Buffer lớn hơn không giữ tiến trình sống.',
        'Vẫn thoát trước khi gửi xong và mất thêm khả năng biết lỗi.',
        'Tiến trình đã kết thúc thì không còn gì retry.',
      ],
    },
    {
      id: 'producer-q2',
      domain: 2,
      stem: 'Muốn tăng throughput cho producer gửi nhiều record nhỏ, chấp nhận thêm vài chục mili giây latency. Chọn gì?',
      options: [
        'Gọi send(record).get() cho từng record để đảm bảo đã gửi',
        'Giảm batch.size về 0 để record được gửi đi ngay lập tức',
        'Tăng linger.ms và batch.size, bật compression.type',
        'Tạo một KafkaProducer riêng cho mỗi record được gửi',
      ],
      answer: [2],
      why: [
        'Biến việc gửi thành tuần tự, rất chậm.',
        'Tắt batching làm số request tăng vọt.',
        'Đúng: batch đầy hơn, nén tốt hơn, ít request hơn.',
        'Tốn kết nối và bộ nhớ, batch không gom được.',
      ],
    },
    {
      id: 'producer-q3',
      domain: 2,
      stem: 'Cấu hình chỉ đặt acks=1, không đặt gì về idempotence, chạy client 4.x. Điều gì xảy ra?',
      options: [
        'Producer ném ConfigException khi khởi tạo',
        'Idempotence bị tắt, retry có thể tạo bản trùng',
        'acks được tự nâng lên all để giữ idempotence',
        'Idempotence vẫn bật nhưng chỉ kiểm trên leader',
      ],
      answer: [1],
      why: [
        'Chỉ ném khi enable.idempotence=true được đặt tường minh.',
        'Đúng: cấu hình xung đột làm idempotence tắt.',
        'Client không tự sửa acks bạn đã đặt.',
        'Không có chế độ idempotence một phần.',
      ],
    },
    {
      id: 'producer-q4',
      domain: 1,
      stem: 'Hệ thống cần mọi event của cùng một thiết bị được xử lý theo thứ tự, và tải trải đều giữa hàng nghìn thiết bị. Thiết kế nào hợp lý?',
      options: [
        'Dùng deviceId làm key, để partitioner mặc định xử lý',
        'Không dùng key để sticky partitioner chia tải đều hơn',
        'Ghi mọi record vào partition 0 để có thứ tự toàn cục',
        'Dùng một UUID ngẫu nhiên cho mỗi record làm key',
      ],
      answer: [0],
      why: [
        'Đúng: cùng thiết bị cùng partition, nhiều thiết bị nên tải rải đều.',
        'Mất thứ tự theo thiết bị.',
        'Một partition chịu toàn bộ tải.',
        'Mỗi record một key nên không giữ được thứ tự.',
      ],
    },
    {
      id: 'producer-q5',
      domain: 2,
      stem: 'Ứng dụng nhận RecordTooLargeException với record 3 MB. Cách xử lý đúng?',
      options: [
        'Tăng retries và delivery.timeout.ms để producer thử lại lâu hơn',
        'Đặt acks=1 để broker không cần chép record sang follower',
        'Nới max.request.size và max.message.bytes, hoặc gửi tham chiếu tới dữ liệu',
        'Tăng buffer.memory và batch.size lên lớn hơn kích thước của record đó để một batch chứa vừa',
      ],
      answer: [2],
      why: [
        'Lỗi không retriable.',
        'Giới hạn kích thước không phụ thuộc acks.',
        'Đúng: phải nới giới hạn ở cả producer lẫn topic, hoặc đổi thiết kế.',
        'Giới hạn đang chặn là kích thước request và record, không phải bộ đệm hay batch.',
      ],
    },
    {
      id: 'producer-q6',
      domain: 3,
      stem: 'Lời gọi send() đầu tiên tới một cluster mới bị treo khoảng 60 giây rồi lỗi timeout. Nên kiểm gì trước?',
      options: [
        'linger.ms và batch.size có đang quá lớn hay không',
        'Địa chỉ broker, khả năng kết nối, tên topic và quyền',
        'Consumer group đã được tạo cho topic đó hay chưa',
        'compression.type của producer có khớp topic không',
      ],
      answer: [1],
      why: [
        'linger chỉ vài mili giây theo mặc định.',
        'Đúng: max.block.ms (60 giây) đang chờ metadata.',
        'Producer không cần consumer group.',
        'Lệch codec không làm treo việc lấy metadata.',
      ],
    },
    {
      id: 'producer-q7',
      domain: 2,
      stem: 'Muốn producer tiếp tục thử gửi qua được các đợt gián đoạn dài tới 5 phút. Cấu hình nào nên đổi?',
      options: [
        'request.timeout.ms thành 300000',
        'retry.backoff.ms thành 300000',
        'delivery.timeout.ms thành giá trị hơn 300000',
        'max.block.ms thành giá trị hơn 300000',
      ],
      answer: [2],
      why: [
        'Chỉ là thời gian chờ của một request; tổng vẫn bị chặn ở 2 phút.',
        'Làm khoảng cách giữa các lần thử quá dài và không nới trần tổng.',
        'Đúng: trần tổng cho một record, mặc định 120000.',
        'Chỉ áp dụng cho việc send() bị chặn.',
      ],
    },
    {
      id: 'producer-q8',
      domain: 1,
      stem: 'Cảm biến gửi nhiệt độ 100 lần mỗi giây; mất vài mẫu không sao, ưu tiên độ trễ thấp nhất. Chọn acks nào?',
      options: ['acks=all', 'acks=1', 'acks=0', 'acks=-1'],
      answer: [2],
      why: [
        'Chờ cả ISR, độ trễ cao nhất.',
        'Vẫn chờ leader phản hồi.',
        'Đúng: không chờ broker.',
        'Đồng nghĩa với all.',
      ],
    },
    {
      id: 'producer-q9',
      domain: 2,
      stem: 'Callback của producer gọi một API HTTP chậm 500 ms cho mỗi record. Triệu chứng và cách sửa?',
      options: [
        'Gửi bị chậm vì callback chạy trên I/O thread; đẩy việc nặng sang executor',
        'Broker từ chối producer vì phản hồi chậm; tăng request.timeout.ms',
        'Record bị ghi trùng; bật thêm enable.idempotence cho producer',
        'Không ảnh hưởng vì mỗi callback có một luồng riêng của producer',
      ],
      answer: [0],
      why: [
        'Đúng: callback chậm làm trễ việc gửi các record khác.',
        'Broker không chờ callback của bạn.',
        'Callback chậm không sinh bản trùng.',
        'Callback thường chạy trên I/O thread duy nhất của producer.',
      ],
    },
    {
      id: 'producer-q10',
      domain: 3,
      stem: 'Sau khi đặt compression.type=gzip ở topic, CPU broker tăng mạnh trong khi producer gửi lz4. Vì sao?',
      options: [
        'Follower phải giải nén mọi batch trước khi chép từ leader',
        'Broker phải giải nén rồi nén lại theo codec của topic',
        'Consumer gửi yêu cầu giải nén ngược về cho broker làm',
        'Retention chạy chậm hơn với dữ liệu nén bằng gzip',
      ],
      answer: [1],
      why: [
        'Follower chép nguyên batch đã nén.',
        'Đúng: để mặc định compression.type=producer thì tránh được.',
        'Consumer tự giải nén.',
        'Retention xoá cả file segment, không giải nén.',
      ],
    },
    {
      id: 'producer-q11',
      domain: 2,
      stem: 'Chọn HAI tình huống mà idempotent producer KHÔNG ngăn được bản trùng.',
      options: [
        'Client tự retry sau khi phản hồi của broker bị mất',
        'Ứng dụng restart rồi gửi lại các record chưa chắc đã gửi',
        'Client tự retry sau khi partition đổi leader',
        'Ứng dụng tự gọi send() lần nữa với cùng nội dung sau timeout',
        'Client tự retry sau lỗi NotEnoughReplicas',
      ],
      answer: [1, 3],
      why: [
        'Được khử trùng nhờ sequence number.',
        'Đúng: phiên mới, đảm bảo không kéo dài qua phiên.',
        'Retry nội bộ vẫn được bảo vệ.',
        'Đúng: với broker đó là một record mới.',
        'Retry nội bộ vẫn được bảo vệ.',
      ],
    },
    {
      id: 'producer-q12',
      domain: 1,
      stem: 'Chọn HAI phát biểu đúng về record không có key với partitioner mặc định của Kafka 4.x.',
      options: [
        'Luôn được xoay vòng từng record qua các partition',
        'Được dồn vào một partition rồi đổi sau khoảng batch.size byte',
        'Luôn được gửi vào partition 0 cho tới khi có key',
        'Broker đang chậm có thể được chọn ít hơn',
        'Được hash theo value để chọn partition',
      ],
      answer: [1, 3],
      why: [
        'Không còn xoay vòng từng record.',
        'Đúng: sticky partitioning.',
        'Không có partition mặc định là 0.',
        'Đúng: adaptive partitioning bật mặc định.',
        'Value không dùng để chọn partition.',
      ],
    },
    {
      id: 'producer-q13',
      domain: 2,
      stem: 'Service Java và service Python (dựa trên librdkafka, cấu hình mặc định) cùng ghi một topic với key là userId, nhưng cùng userId lại nằm ở hai partition. Nguyên nhân?',
      options: [
        'Hai client dùng hàm hash mặc định khác nhau',
        'Python không gửi key lên broker khi không có schema',
        'Broker chọn partition theo ngôn ngữ của client kết nối',
        'Topic đang bật compaction nên key bị ánh xạ lại',
      ],
      answer: [0],
      why: [
        'Đúng: Java dùng murmur2, librdkafka mặc định dùng CRC32.',
        'Key được gửi bình thường, không cần schema.',
        'Partition do client chọn.',
        'Compaction không đổi partition của record.',
      ],
    },
  ],
};
