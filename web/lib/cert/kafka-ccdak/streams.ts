// Chặng Kafka Streams và ksqlDB (CCDAK). Số liệu tra từ kafka.apache.org/44 và docs.confluent.io ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'streams',
  title: 'Kafka Streams và ksqlDB',
  summary: 'Xử lý luồng ngay trong ứng dụng: KStream, KTable, window, join, state store, exactly-once, kiểm thử và ksqlDB.',
  nodes: [
    { id: 'kcluster', kind: 'group', label: 'Kafka cluster', at: [0, -6], size: [17, 4], info: 'Topic vào, topic ra và internal topic của ứng dụng đều nằm ở đây.' },
    { id: 'app1', kind: 'group', label: 'App instance 1', at: [-4.2, 1.5], size: [7, 7], info: 'Một tiến trình chạy thư viện Kafka Streams. Không cần cluster xử lý riêng.' },
    { id: 'app2', kind: 'group', label: 'App instance 2', at: [4.2, 1.5], size: [7, 7], info: 'Instance thứ hai cùng **application.id**, chia việc với instance 1.' },
    { id: 'orders', kind: 'queue', label: 'orders (4 partition)', at: [-6.5, -6], info: 'Topic đầu vào, key là order id hoặc customer id.' },
    { id: 'customers', kind: 'queue', label: 'customers', at: [-4, -6], info: 'Topic compacted chứa thông tin khách hàng.' },
    { id: 'repart', kind: 'queue', label: 'repartition topic', at: [-1.5, -6], info: 'Internal topic chia lại record theo key mới.' },
    { id: 'clog', kind: 'queue', label: 'changelog topic', at: [1, -6], info: 'Internal topic compacted sao lưu state store.' },
    { id: 'out', kind: 'queue', label: 'order-totals', at: [3.5, -6], info: 'Topic đầu ra.' },
    { id: 'dlq', kind: 'queue', label: 'streams-dlq', at: [5.8, -6], info: 'Topic nhận record lỗi khi cấu hình dead letter queue.' },
    { id: 'coord', kind: 'guard', label: 'Group coordinator', at: [7.8, -6], info: 'Broker quản lý thành viên group. Với streams protocol, nó còn phân công task.' },
    { id: 't0', kind: 'function', label: 'Task 0_0', at: [-6.2, 0], info: 'Xử lý partition 0 của sub-topology 0.' },
    { id: 't1', kind: 'function', label: 'Task 0_1', at: [-2.4, 0], info: 'Xử lý partition 1.' },
    { id: 't2', kind: 'function', label: 'Task 0_2', at: [2.4, 0], info: 'Xử lý partition 2.' },
    { id: 't3', kind: 'function', label: 'Task 0_3', at: [6.2, 0], info: 'Xử lý partition 3.' },
    { id: 'store', kind: 'db', label: 'State store', at: [-6.2, 2.8], info: 'Kho cục bộ của task, mặc định RocksDB.' },
    { id: 'gkt', kind: 'db', label: 'GlobalKTable', at: [-2.4, 2.8], info: 'Bản sao **đầy đủ** mọi partition của một topic trên mỗi instance.' },
    { id: 'standby', kind: 'db', label: 'Standby replica', at: [2.4, 2.8], info: 'Bản sao state được cập nhật sẵn từ changelog cho task của instance khác.' },
    { id: 'testdrv', kind: 'container', label: 'TopologyTestDriver', at: [6, 7.5], info: 'Chạy topology trong bộ nhớ, không cần broker.' },
    { id: 'ksql', kind: 'container', label: 'ksqlDB server', at: [-2, 7.5], info: 'Server chạy truy vấn SQL trên nền Kafka Streams.' },
    { id: 'cli', kind: 'user', label: 'ksql CLI / REST', at: [-6, 7.5], info: 'Client gửi câu lệnh SQL tới ksqlDB.' },
  ],
  lessons: [
    {
      id: 'mo-hinh',
      title: '1. Topology, KStream, KTable, GlobalKTable',
      body: `
## Kafka Streams là thư viện
Kafka Streams là **thư viện Java** nhúng trong ứng dụng của bạn, đọc và ghi Kafka topic. Không có cluster xử lý riêng: muốn scale thì chạy thêm instance cùng \`application.id\`. Từ 4.0, Streams cần **Java 11** trở lên.

## Topology
Đồ thị gồm **source processor** (đọc topic), **stream processor** (biến đổi) và **sink processor** (ghi topic). Viết bằng DSL (\`StreamsBuilder\`) hoặc Processor API (tự viết processor, truy cập store trực tiếp).

## Ba trừu tượng
| | KStream | KTable | GlobalKTable |
|---|---|---|---|
| Ý nghĩa record | Một sự kiện mới | Cập nhật giá trị mới nhất của key | Như KTable |
| Dữ liệu mỗi instance | Partition được giao | Partition được giao | **Toàn bộ** partition |
| value = null | Một record bình thường | **Xoá** key (tombstone) | Xoá key |

## Ví dụ số
Topic nhận (alice, 1) rồi (alice, 3).
- Đọc như KStream rồi cộng: alice = **4**.
- Đọc như KTable: alice = **3**, bản sau đè bản trước.

Đây là **stream-table duality**: table là ảnh chụp của stream; stream là nhật ký thay đổi của table.

## Khai báo

~~~java
StreamsBuilder builder = new StreamsBuilder();
KStream<String, Order> orders = builder.stream("orders");
KTable<String, Customer> customers = builder.table("customers");
GlobalKTable<String, Product> products = builder.globalTable("products");

Properties props = new Properties();
props.put(StreamsConfig.APPLICATION_ID_CONFIG, "order-totals");
props.put(StreamsConfig.BOOTSTRAP_SERVERS_CONFIG, "broker:9092");
KafkaStreams app = new KafkaStreams(builder.build(), props);
app.start();
~~~

## application.id dùng làm gì
Bắt buộc, duy nhất trong Kafka cluster. Nó là group id, và là tiền tố của internal topic cùng thư mục state. Đổi \`application.id\` nghĩa là một ứng dụng mới, không còn offset và state cũ.

## Processor API khi nào
Dùng khi DSL không đủ: cần lịch punctuate, cần đọc ghi store theo cách riêng, hoặc cần quyết định forward từng record. Có thể trộn hai cách: gọi process() hoặc processValues() giữa một chuỗi DSL.

## Mẹo đề thi
- "Số dư hiện tại, hồ sơ mới nhất" → KTable.
- "Từng giao dịch" → KStream.
- "Bảng tham chiếu nhỏ, mọi instance cần đủ" → GlobalKTable.

## Bẫy thường gặp
- Nghĩ Streams cần cụm như Spark hay Flink.
- Đọc topic sự kiện bằng \`table()\` rồi mất các giao dịch trước đó.
`,
      focus: ['orders', 'customers', 't0', 'out'],
      adds: ['kcluster', 'app1', 'orders', 'customers', 'out', 't0', 't1'],
      flows: [
        { label: 'Đọc, biến đổi, ghi', path: ['orders', 't0', 'out'], ok: true, note: 'Đầu vào và đầu ra đều là Kafka topic.' },
        { label: 'Hai task xử lý song song', path: ['orders', 't1', 'out'], ok: true, note: 'Mỗi task lo partition của mình.' },
      ],
    },
    {
      id: 'stateless',
      title: '2. Phép stateless và repartition',
      body: `
## Stateless: không nhớ gì
Mỗi record xử lý độc lập, không cần state store.

| Phép | Đổi key | Đánh dấu repartition |
|---|---|---|
| \`filter\`, \`filterNot\` | Không | Không |
| \`mapValues\`, \`flatMapValues\` | Không | Không |
| \`peek\`, \`foreach\` | Không | Không |
| \`map\`, \`flatMap\` | Có thể | **Có** |
| \`selectKey\` | Có | **Có** |
| \`groupBy\` | Có | **Luôn repartition** |
| \`split\`, \`merge\` | Không | Không |

## Vì sao phải repartition
Đếm hay join theo key chỉ đúng khi mọi record cùng key nằm cùng partition. Đổi key xong, record vẫn ở partition cũ. Khi phía sau có group hoặc join, Streams ghi ra **repartition topic** rồi đọc lại, tạo ra một **sub-topology** mới.

~~~java
orders
  .selectKey((k, o) -> o.customerId())
  .groupByKey()
  .count();
~~~

Ở đây \`selectKey\` đánh dấu, \`groupByKey\` kích hoạt repartition.

## Tránh repartition thừa
Chỉ đổi value thì dùng \`mapValues\`, đừng dùng \`map\`: Streams không biết hàm trong \`map\` có giữ nguyên key hay không, nên luôn coi là đã đổi.

| Cách viết | Kết quả trước khi count |
|---|---|
| \`map((k,v) -> KeyValue.pair(k, f(v)))\` | Thêm một topic và một vòng mạng |
| \`mapValues(v -> f(v))\` | Không repartition |

## Chủ động điều khiển
\`repartition()\` cho phép chọn số partition:

~~~java
orders.selectKey((k, o) -> o.region())
      .repartition(Repartitioned.as("by-region").withNumberOfPartitions(12));
~~~

Đặt tên operator (\`Named\`, \`Grouped\`, \`Materialized\`) giúp tên internal topic ổn định khi sửa topology.

## Ví dụ
1 MB/s vào, qua một repartition thì broker nhận thêm khoảng 1 MB/s ghi và 1 MB/s đọc, chưa kể replica.

## Phép stateless khác
filter giữ record thoả điều kiện, flatMapValues tách một record thành nhiều record cùng key, split chia stream thành nhiều nhánh theo điều kiện, merge gộp hai stream mà không bảo đảm thứ tự giữa chúng. to() kết thúc topology bằng cách ghi ra topic, còn peek dùng để log mà không đổi dữ liệu.

## Mẹo đề thi
- "Giảm internal topic, giữ key" → \`mapValues\`.
- "transformValues" đã bị **gỡ ở 4.0**, thay bằng \`processValues\`.

## Bẫy thường gặp
- Nghĩ \`selectKey\` chuyển dữ liệu ngay. Nó chỉ đổi key; topic mới chỉ sinh ra khi phép sau cần.
`,
      focus: ['orders', 'repart', 't0', 't1'],
      adds: ['repart'],
      flows: [
        { label: 'Đổi key rồi repartition', path: ['orders', 't0', 'repart', 't1'], ok: true, note: 'Sub-topology sau đọc lại theo key mới.' },
        { label: 'mapValues đi thẳng', path: ['orders', 't0', 'out'], ok: true, note: 'Không cần topic trung gian.' },
      ],
    },
    {
      id: 'stateful',
      title: '3. Stateful, state store và changelog',
      body: `
## Phép stateful
\`count\`, \`reduce\`, \`aggregate\`, join và windowing cần nhớ dữ liệu đã thấy. Kết quả của aggregation luôn là **KTable**.

~~~java
KTable<String, Long> totals = orders
  .groupByKey()
  .aggregate(
      () -> 0L,
      (key, order, sum) -> sum + order.amount(),
      Materialized.with(Serdes.String(), Serdes.Long()));
totals.toStream().to("order-totals");
~~~

\`count\` chỉ đếm; \`reduce\` gộp nhưng kiểu kết quả giống kiểu vào; \`aggregate\` cho phép **kiểu khác**.

## State store
Mỗi task giữ store riêng, mặc định là RocksDB trên đĩa cục bộ dưới \`state.dir\` (mặc định nằm trong thư mục tạm của hệ điều hành, production nên đổi).

## Changelog topic
Mỗi store được sao lưu vào một **changelog topic compacted**, cùng số partition với task. Mất máy thì task chạy ở instance khác và **đọc lại changelog** để dựng store trước khi xử lý tiếp. State lớn thì khôi phục lâu.

Tên internal topic:
- \`<application.id>-<tên store>-changelog\`
- \`<application.id>-<tên operator>-repartition\`

\`replication.factor\` cho internal topic mặc định \`-1\`, tức dùng mặc định của broker. Production nên đảm bảo là 3.

## Record cache và commit
\`statestore.cache.max.bytes\` mặc định 10 MiB gộp nhiều cập nhật cùng key trước khi đẩy xuống dưới. \`commit.interval.ms\` mặc định **30000**. Vì vậy đầu ra KTable có thể không hiện từng bước: 5 record cùng key có thể chỉ ra một giá trị cuối. Muốn thấy mọi cập nhật, đặt cache bằng 0.

## Interactive queries
Ứng dụng đọc được store của mình; key nằm ở instance khác thì phải gọi sang instance đó (bạn tự dựng lớp RPC, khai \`application.server\`).

## Tombstone trong aggregation
Với KTable đầu vào, khi một key đổi nhóm hoặc bị xoá, Streams gọi subtractor để rút giá trị cũ khỏi nhóm cũ rồi gọi adder cho nhóm mới. Đó là lý do aggregate trên KTable đòi cả hai hàm. Với KStream chỉ có adder, vì sự kiện đã xảy ra thì không rút lại.

## Mẹo đề thi
- "Khôi phục state sau khi mất instance" → changelog topic.
- "Đầu ra ít record hơn đầu vào dù không filter" → record cache.

## Bẫy thường gặp
- Đặt \`cleanup.policy=delete\` cho changelog: mất state của key lâu không đổi.
- Coi đĩa cục bộ là bản chính. Bản chính là changelog.
`,
      focus: ['t0', 'store', 'clog'],
      adds: ['store', 'clog'],
      flows: [
        { label: 'Cập nhật store và changelog', path: ['orders', 't0', 'store', 'clog'], ok: true, note: 'Mỗi thay đổi state được ghi sang Kafka.' },
        { label: 'Khôi phục từ changelog', path: ['clog', 'store', 't0'], ok: true, note: 'Store được dựng lại trước khi task chạy tiếp.' },
      ],
    },
    {
      id: 'window',
      title: '4. Window, grace period và suppress',
      body: `
## Bốn loại window
| Loại | Đặc điểm | API |
|---|---|---|
| Tumbling | Cố định, không chồng | \`TimeWindows.ofSizeWithNoGrace(size)\` |
| Hopping | Cố định, chồng nhau | \`...advanceBy(advance)\` |
| Sliding | Theo khoảng cách giữa timestamp | \`SlidingWindows.ofTimeDifferenceAndGrace(d, g)\` |
| Session | Động, theo khoảng im lặng | \`SessionWindows.ofInactivityGapWithNoGrace(gap)\` |

Tumbling và hopping **canh theo epoch**, cận dưới tính, cận trên không: \`[00:00, 00:05)\`. Sliding window tính cả hai cận.

## Ví dụ số
Record lúc 00:07.
- Tumbling 5 phút: chỉ thuộc \`[00:05, 00:10)\`.
- Hopping size 10, advance 5: thuộc \`[00:00, 00:10)\` và \`[00:05, 00:15)\`, tức **2** window.
- Session gap 5 phút: record lúc 00:00 và 00:07 cách nhau 7 phút nên là **hai** session; thêm record muộn lúc 00:03 thì hai session được **gộp** làm một.

## Thời gian và grace
Mặc định dùng timestamp trong record (**event time**), đổi được bằng \`TimestampExtractor\`. Stream time chỉ tiến khi có record mới.

**Grace period**: record đến muộn còn được nhận thêm bao lâu sau khi window kết thúc. Window 09:00-10:00, grace 10 phút: nhận tới khi stream time qua 10:10, sau đó bị bỏ.

## suppress: chỉ lấy kết quả cuối

~~~java
orders.groupByKey()
  .windowedBy(TimeWindows.ofSizeAndGrace(
      Duration.ofMinutes(5), Duration.ofMinutes(1)))
  .count()
  .suppress(Suppressed.untilWindowCloses(
      Suppressed.BufferConfig.unbounded()));
~~~

Không có suppress thì mỗi cập nhật đều có thể được phát ra. Có suppress thì mỗi window ra **một** kết quả, sau khi window đóng (hết grace).

## Kết quả có khoá window
Sau windowedBy, key của KTable là Windowed gồm key gốc và khoảng thời gian. Muốn ghi ra topic thường phải map lại key hoặc dùng serde cho windowed key.

## Mẹo đề thi
- "Mỗi phút tính trung bình 5 phút gần nhất" → hopping (size 5, advance 1).
- "Phiên hoạt động người dùng" → session.
- "Cảnh báo đúng một lần mỗi window" → suppress.

## Bẫy thường gặp
- Chờ kết quả suppress trong khi không có record mới: stream time đứng yên nên window không đóng.
- Nhầm grace với retention: retention là giữ dữ liệu window trong store bao lâu (mặc định 1 ngày), phải không nhỏ hơn size cộng grace.
`,
      focus: ['orders', 't0', 'store', 'out'],
      adds: [],
      flows: [
        { label: 'Record đúng hạn vào window', path: ['orders', 't0', 'store'], ok: true, note: 'Aggregate của window được cập nhật.' },
        { label: 'Record trễ quá grace', path: ['orders', 't0'], ok: false, note: 'Window đã đóng nên record bị bỏ qua.' },
      ],
    },
    {
      id: 'join',
      title: '5. Join và co-partitioning',
      body: `
## Bảng join phải thuộc
| Join | Window | INNER | LEFT | OUTER | Cần co-partition |
|---|---|---|---|---|---|
| KStream-KStream | **Bắt buộc** | Có | Có | Có | Có |
| KTable-KTable | Không | Có | Có | Có | Có |
| KTable-KTable foreign key | Không | Có | Có | Không | **Không** |
| KStream-KTable | Không | Có | Có | Không | Có |
| KStream-GlobalKTable | Không | Có | Có | Không | **Không** |

## Co-partitioning gồm gì
1. Hai topic **cùng số partition**.
2. Mọi producer dùng **cùng cách chia partition** theo key.
3. Key join cùng kiểu, cùng cách serialize.

Sai số partition: Streams ném \`TopologyException\`. Sai partitioner: **không phát hiện được**, join thiếu kết quả trong im lặng. Ví dụ client Java hash bằng murmur2, client dựa trên librdkafka mặc định CRC32.

Cách sửa lệch số partition: repartition bên ít hơn cho bằng bên nhiều hơn.

## Ví dụ code

~~~java
KStream<String, Enriched> enriched = orders.join(
    customers,
    (order, customer) -> new Enriched(order, customer));

KStream<String, Line> lines = orders.join(
    products,
    (key, order) -> order.productId(),
    (order, product) -> new Line(order, product));

orders.join(payments, Receipt::new,
    JoinWindows.ofTimeDifferenceWithNoGrace(Duration.ofMinutes(5)));
~~~

Join với GlobalKTable có \`KeyValueMapper\` để chọn key tra cứu từ record, nên không phải đổi key của stream.

## Ngữ nghĩa cần nhớ
- Stream-table: **chỉ record phía stream** tạo ra output. Cập nhật table không phát lại gì.
- Record stream có key null bị bỏ qua.
- Stream-table không versioned dùng giá trị table đang có lúc xử lý; dữ liệu table đến chậm thì inner join trượt. Versioned store cho phép tra theo timestamp và đặt grace cho join.
- Table-table: cập nhật bên nào cũng phát kết quả.

## Ví dụ kiểm co-partition
orders 12 partition, key customer id; customers 12 partition, cùng key, cùng ghi bằng producer Java mặc định: join được ngay. Nếu orders dùng key order id thì phải selectKey sang customer id, Streams sẽ tạo repartition topic trước khi join.

## Mẹo đề thi
- "Làm giàu sự kiện bằng bảng tham chiếu" → stream-table, hoặc GlobalKTable nếu bảng nhỏ và không muốn repartition.
- "Ghép đơn hàng với thanh toán trong 5 phút" → stream-stream có JoinWindows.

## Bẫy thường gặp
- Chọn GlobalKTable cho topic rất lớn: mỗi instance phải chứa toàn bộ.
`,
      focus: ['orders', 'customers', 'gkt', 't0'],
      adds: ['gkt'],
      flows: [
        { label: 'Stream-table join', path: ['orders', 't0', 'out'], ok: true, note: 'Task đọc cùng số partition của orders và customers.' },
        { label: 'Nạp GlobalKTable', path: ['customers', 'gkt', 't1'], ok: true, note: 'Mọi partition được nạp vào instance.' },
        { label: 'Lệch số partition', path: ['customers', 't1'], ok: false, note: 'Streams từ chối topology lúc chạy.' },
      ],
    },
    {
      id: 'thread-rebalance',
      title: '6. Task, thread, scale và Streams rebalance protocol',
      body: `
## Task là đơn vị song song
Số task của một sub-topology bằng số partition lớn nhất của topic nguồn của nó. Topic 4 partition cho 4 task. Chạy 6 thread thì 2 thread **ngồi không**.

| Cấu hình | Mặc định | Ý nghĩa |
|---|---|---|
| \`num.stream.threads\` | 1 | Thread trong một instance |
| \`num.standby.replicas\` | 0 | Bản sao state ở instance khác |
| \`group.protocol\` | \`classic\` | Giao thức rebalance |

2 instance, mỗi instance 2 thread, topic 4 partition: mỗi thread 1 task.

## Standby replica
Mặc định khi instance chết, task mới phải khôi phục từ changelog. Đặt \`num.standby.replicas=1\` thì một instance khác giữ sẵn bản sao, failover nhanh hơn, đổi lại tốn đĩa và mạng.

\`acceptable.recovery.lag\` (mặc định 10000 offset) quy định bản sao còn chậm bao nhiêu thì được coi là đủ để nhận task active.

## Static membership
\`group.instance.id\` giúp restart ngắn không gây rebalance (trong session timeout).

## Streams rebalance protocol (KIP-1071)
GA từ 4.2 với tính năng còn giới hạn: broker (group coordinator) phân công task thay vì client. Bật phía ứng dụng:

~~~properties
group.protocol=streams
~~~

Broker và client đều phải từ **4.2**.

| Điểm cần nhớ | Chi tiết |
|---|---|
| Standby | Cấu hình theo group: \`streams.num.standby.replicas\`; \`num.standby.replicas\` phía client bị bỏ qua |
| Heartbeat, session | \`group.streams.*\` phía broker |
| Chưa hỗ trợ | Regex subscription, warmup task, đổi topology lớn |
| Migration | **Chỉ offline**: tắt hết instance, đợi group trống, đổi cấu hình, chạy lại |
| Công cụ | \`kafka-streams-groups.sh\` |

Tránh migrate trên 4.2.0 vì lỗi broker, đã sửa ở 4.2.1.

## Chọn scale kiểu nào
Thêm thread tận dụng CPU còn trống trên cùng máy; thêm instance tăng cả CPU, bộ nhớ, đĩa và khả năng chịu lỗi. Một JVM chết thì mọi thread trong đó mất theo, nên đừng dồn tất cả vào một instance. Từ 2.8 có thể thêm hoặc bớt stream thread lúc đang chạy. Khi thêm instance, một số task được chuyển sang nó và phải dựng state trước khi xử lý, nên lag có thể tăng tạm thời.

## Mẹo đề thi
- "Tăng song song quá số partition" → phải tăng partition (cẩn thận với state và thứ tự key).
- "Khôi phục sau failover quá lâu" → standby replica.

## Bẫy thường gặp
- Đổi số partition đầu vào của ứng dụng stateful đang chạy: key sang task khác, state sai.
`,
      focus: ['t0', 't1', 't2', 't3', 'standby', 'coord'],
      adds: ['app2', 't2', 't3', 'standby', 'coord'],
      flows: [
        { label: 'Instance 2 nhận một nửa task', path: ['orders', 't2', 'out'], ok: true, note: 'Chạy thêm instance cùng application.id là đủ.' },
        { label: 'Standby đọc changelog', path: ['store', 'clog', 'standby'], ok: true, note: 'Bản sao được cập nhật liên tục.' },
        { label: 'Coordinator phân công task', path: ['coord', 't3'], ok: true, note: 'Với streams protocol, broker tính phân công.' },
      ],
    },
    {
      id: 'eos-loi',
      title: '7. Exactly-once và xử lý lỗi',
      body: `
## processing.guarantee
| Giá trị | commit.interval.ms mặc định |
|---|---|
| \`at_least_once\` (mặc định) | 30000 |
| \`exactly_once_v2\` | 100 |

\`exactly_once_v2\` gói ba việc vào **một transaction**: ghi output, ghi changelog, commit offset đầu vào. Hoặc tất cả hiện ra, hoặc không gì cả. Cần broker từ **2.5**; production nên ít nhất 3 broker.

~~~java
props.put(StreamsConfig.PROCESSING_GUARANTEE_CONFIG,
          StreamsConfig.EXACTLY_ONCE_V2);
~~~

Người đọc topic đầu ra phải đặt \`isolation.level=read_committed\`.

Exactly-once chỉ bao phạm vi **Kafka**. Gọi API gửi email trong processor thì retry vẫn gửi hai lần.

## Ba điểm xử lý lỗi
| Lỗi khi | Cấu hình | Mặc định |
|---|---|---|
| Đọc, deserialize | \`deserialization.exception.handler\` | LogAndFail |
| Xử lý trong topology | \`processing.exception.handler\` | LogAndFail |
| Ghi ra Kafka | \`production.exception.handler\` | Default handler |

Một record hỏng (poison pill) với LogAndFail làm ứng dụng dừng, restart lại đọc đúng record đó. Chọn \`LogAndContinueExceptionHandler\` để bỏ qua.

## Dead letter queue (4.2)
~~~properties
errors.dead.letter.queue.topic.name=streams-dlq
~~~

Handler mặc định sẽ gửi record lỗi vào topic này; nếu bạn dùng handler tự viết thì cấu hình bị bỏ qua. Không áp dụng cho lỗi khi cập nhật global state store.

Lỗi không bắt được trong stream thread đi tới \`setUncaughtExceptionHandler\`, chọn thay thread, tắt client hoặc tắt cả ứng dụng.

## Transactional state store (4.4)
\`enable.transactional.statestores\`, mặc định \`false\`.

## Ví dụ
Ứng dụng đọc 1.000 record, ghi 1.000 kết quả rồi chết trước khi commit. At-least-once: chạy lại từ offset cũ, đầu ra có thể chứa bản trùng và state có thể bị cộng hai lần, khiến tổng tiền sai mà không có lỗi nào hiện ra. exactly_once_v2: transaction bị abort, state được dựng lại từ changelog đã commit, và 1.000 record được xử lý lại đúng một lần về mặt kết quả. Cái giá là commit dày hơn và thêm việc cho transaction coordinator.

## Mẹo đề thi
- "Đọc Kafka, xử lý, ghi Kafka, không trùng" → \`exactly_once_v2\`.
- "Latency đầu ra tăng khi at-least-once": cache và commit interval 30 giây.

## Bẫy thường gặp
- Bật EOS nhưng consumer phía sau vẫn \`read_uncommitted\`.
- Cluster một broker chạy EOS rồi lỗi transaction state log do thiếu replica.
`,
      focus: ['t0', 'out', 'clog', 'dlq'],
      adds: ['dlq'],
      flows: [
        { label: 'Output, changelog, offset cùng transaction', path: ['orders', 't0', 'clog'], ok: true, note: 'Commit một lần cho tất cả.' },
        { label: 'Record lỗi sang DLQ', path: ['orders', 't1', 'dlq'], ok: true, note: 'Ứng dụng tiếp tục theo quyết định của handler.' },
        { label: 'Poison pill với LogAndFail', path: ['orders', 't0'], ok: false, note: 'Thread dừng tại record hỏng.' },
      ],
    },
    {
      id: 'test',
      title: '8. Kiểm thử bằng TopologyTestDriver',
      body: `
## Test topology không cần broker
Thêm artifact \`kafka-streams-test-utils\` ở scope test. \`TopologyTestDriver\` chạy topology trong bộ nhớ, đồng bộ, nhanh.

~~~java
try (TopologyTestDriver driver =
         new TopologyTestDriver(builder.build(), props)) {
  TestInputTopic<String, String> in = driver.createInputTopic(
      "words", new StringSerializer(), new StringSerializer());
  TestOutputTopic<String, Long> out = driver.createOutputTopic(
      "counts", new StringDeserializer(), new LongDeserializer());

  in.pipeInput("k", "kafka");
  assertEquals(1L, out.readValue());
  assertTrue(out.isEmpty());
}
~~~

## Điều khiển thời gian
| Loại punctuation | Kích hoạt trong test |
|---|---|
| Stream time (event time) | Tự chạy theo timestamp của record đưa vào |
| Wall clock | Chỉ khi gọi \`advanceWallClockTime\` |

~~~java
driver.advanceWallClockTime(Duration.ofSeconds(20));
~~~

Muốn kiểm window đóng, đưa thêm record có timestamp sau cuối window cộng grace.

## Truy cập state store

~~~java
KeyValueStore<String, Long> store = driver.getKeyValueStore("counts-store");
~~~

Dùng để nạp dữ liệu trước hoặc kiểm tra sau. Nạp trước trong test cần store được tạo với \`withLoggingDisabled()\`.

## MockProcessorContext
Dùng khi unit test một \`Processor\` riêng lẻ. Nó **không tự chạy punctuator** (chỉ ghi nhận để bạn gọi) và **không hỗ trợ changelog**.

## Cái driver không kiểm được
- Rebalance, nhiều instance, mất broker.
- Hiệu năng, độ trễ thật.
- Cấu hình ACL, serializer phía producer khác.

Những thứ đó cần integration test với broker thật (ví dụ container).

## Khác biệt so với chạy thật
Driver xử lý từng record xong ngay khi pipeInput, nên đầu ra đọc được liền, không phải chờ commit interval 30 giây. Vì vậy số bản cập nhật trung gian của KTable trong test có thể nhiều hơn khi chạy thật có record cache. Khi assert aggregate, nên kiểm giá trị cuối cùng theo key, ví dụ đọc hết đầu ra thành map, thay vì đếm số record. Đặt state.dir riêng cho test để các lần chạy không dùng chung thư mục.

## Mẹo đề thi
- "Unit test topology Streams, nhanh, không cần cluster" → TopologyTestDriver.
- "Test consumer/producer thường" → \`MockConsumer\`, \`MockProducer\`.

## Bẫy thường gặp
- Quên \`close()\` driver: thư mục state còn khoá, test sau lỗi.
- Chờ wall clock punctuator tự chạy trong test.
- Sai serde giữa input topic của test và topology.
`,
      focus: ['testdrv'],
      adds: ['testdrv'],
      flows: [
        { label: 'Test nạp record vào topology', path: ['testdrv', 't0'], ok: true, note: 'Không có broker, mọi thứ trong bộ nhớ.' },
        { label: 'Driver không tạo được rebalance', path: ['testdrv', 'coord'], ok: false, note: 'Không có group coordinator trong test driver.' },
      ],
    },
    {
      id: 'ksqldb',
      title: '9. ksqlDB',
      body: `
## ksqlDB là gì
Thành phần của Confluent: server nhận **SQL**, chạy bằng Kafka Streams. Dùng khi muốn lọc, join, aggregate mà không viết Java.

## STREAM và TABLE

~~~sql
CREATE STREAM orders (id VARCHAR KEY, customer_id VARCHAR, amount DOUBLE)
  WITH (KAFKA_TOPIC='orders', VALUE_FORMAT='JSON');

CREATE TABLE customers (id VARCHAR PRIMARY KEY, name VARCHAR)
  WITH (KAFKA_TOPIC='customers', VALUE_FORMAT='JSON');

CREATE TABLE totals AS
  SELECT customer_id, SUM(amount) AS total
  FROM orders
  WINDOW TUMBLING (SIZE 1 HOUR)
  GROUP BY customer_id;
~~~

Stream chỉ thêm, dùng cột \`KEY\` (tuỳ chọn). Table giữ giá trị mới nhất theo \`PRIMARY KEY\`, không null.

## Ba loại truy vấn
| Loại | Đặc điểm |
|---|---|
| Persistent | \`CREATE ... AS SELECT\`, chạy mãi trên server, ghi ra topic |
| Push | \`SELECT ... EMIT CHANGES\`, client nhận liên tục, không lưu kết quả ra topic |
| Pull | Trả kết quả hiện tại rồi đóng, như database |

Pull query **không hỗ trợ** JOIN, GROUP BY, PARTITION BY, WINDOW trong câu query; muốn vậy phải tạo table vật hoá trước. Hiệu quả nhất là tra theo key bằng dấu bằng. Lọc theo cột khác cần table scan (\`ksql.query.pull.table.scan.enabled\`, mặc định \`true\` ở bản hiện tại) và tốn hơn.

## Join
| Join | Window | Kiểu |
|---|---|---|
| Stream-Stream | Bắt buộc \`WITHIN\` | INNER, LEFT, RIGHT, FULL |
| Table-Table | Không | INNER, LEFT, RIGHT, FULL |
| Stream-Table | Không | INNER, LEFT |

Vẫn cần co-partitioning. Join stream theo cột khác key thì ksqlDB tự repartition; phía table được join vào phải dùng primary key của nó (foreign-key join giữa hai table cho phép bên trái dùng cột khác). Tự chia lại bằng \`PARTITION BY\`.

## Vận hành
Server cùng \`ksql.service.id\` tạo một nhóm chia tải. **Interactive mode** nhận lệnh qua REST và lưu vào command topic; **headless mode** chạy file SQL, không có REST cho người dùng gõ lệnh.

## Mẹo đề thi
- "Tra số hiện tại cho một khách hàng qua REST" → pull query trên table vật hoá.
- "Dashboard nhận cập nhật liên tục" → push query.
- "Khoá production, không cho ai gõ lệnh" → headless.

## Bẫy thường gặp
- Chờ push query lưu kết quả lại: muốn lưu phải \`CREATE ... AS SELECT\`.
- Pull query trên table tạo bằng \`CREATE TABLE\` thuần: không được hỗ trợ.
`,
      focus: ['cli', 'ksql', 'orders', 'out'],
      adds: ['ksql', 'cli'],
      flows: [
        { label: 'Persistent query ghi ra topic', path: ['cli', 'ksql', 'out'], ok: true, note: 'Câu lệnh chạy mãi trên server, không phụ thuộc CLI.' },
        { label: 'Pull query có JOIN', path: ['cli', 'ksql'], ok: false, note: 'Pull query không hỗ trợ JOIN.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'instance-chet',
      title: 'Instance 1 chết',
      question: 'Instance giữ state bị mất. Ứng dụng tiếp tục thế nào?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'Task 0_0 cập nhật state', path: ['orders', 't0', 'store', 'clog'], ok: true, note: 'State được sao lưu vào changelog.' }],
          explanation: 'Mỗi instance giữ hai task.',
        },
        {
          label: 'Mất instance, không standby',
          failed: ['app1', 't0', 't1', 'store', 'gkt'],
          flows: [
            { label: 'Instance 2 khôi phục từ changelog', path: ['clog', 't2'], ok: true, note: 'Phải đọc lại changelog trước khi xử lý.' },
            { label: 'Đầu ra của task cũ tạm đứng', path: ['orders', 't0'], ok: false, note: 'Task chưa được dựng xong ở nơi khác.' },
          ],
          explanation: 'Không mất dữ liệu vì changelog còn trên broker, nhưng thời gian gián đoạn tỉ lệ với kích thước state.',
        },
        {
          label: 'Mất instance, có standby',
          failed: ['app1', 't0', 't1', 'store', 'gkt'],
          flows: [{ label: 'Chuyển sang bản sao sẵn', path: ['clog', 'standby', 't2', 'out'], ok: true, note: 'Chỉ cần đọc phần changelog còn thiếu.' }],
          explanation: 'num.standby.replicas=1 đổi đĩa và băng thông lấy thời gian failover ngắn.',
        },
      ],
    },
    {
      id: 'lech-partition',
      title: 'Join hai topic lệch partition',
      question: 'orders có 4 partition, customers có 2. Stream-table join sẽ ra sao?',
      steps: [
        {
          label: 'Join trực tiếp',
          failed: [],
          flows: [{ label: 'Topology bị từ chối', path: ['customers', 't0'], ok: false, note: 'Số partition hai bên khác nhau.' }],
          explanation: 'Streams kiểm số partition lúc chạy và ném TopologyException.',
        },
        {
          label: 'Repartition customers lên 4',
          failed: [],
          flows: [{ label: 'Join chạy được', path: ['customers', 'repart', 't0', 'out'], ok: true, note: 'Hai bên cùng 4 partition.' }],
          explanation: 'Tốn thêm một internal topic. Với KTable đọc trực tiếp từ topic, bạn tạo topic mới 4 partition và ghi lại dữ liệu vào đó.',
        },
        {
          label: 'Hoặc dùng GlobalKTable',
          failed: [],
          flows: [{ label: 'Tra cứu trên bản đầy đủ', path: ['customers', 'gkt', 't1', 'out'], ok: true, note: 'Không cần co-partition.' }],
          explanation: 'Phù hợp khi customers nhỏ; mỗi instance chứa toàn bộ dữ liệu.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'streams-q1',
      domain: 1,
      stem: 'Topic chứa số dư tài khoản, key là account id, record mới thay thế số cũ. Nên đọc bằng gì để tính trên số dư hiện tại?',
      options: [
        'KStream, rồi cộng dồn mọi record theo key',
        'KTable, mỗi record là cập nhật của key',
        'KStream với window tumbling một ngày',
        'Consumer thường với auto.offset.reset=latest',
      ],
      answer: [1],
      why: [
        'Cộng dồn các số dư cho kết quả sai.',
        'Đúng: ngữ nghĩa changelog, giá trị mới đè giá trị cũ.',
        'Window không biến record thành cập nhật.',
        'Bỏ lỡ dữ liệu cũ và không giữ bảng trạng thái.',
      ],
    },
    {
      id: 'streams-q2',
      domain: 2,
      stem: 'Ứng dụng map value rồi count theo key, key không đổi, nhưng xuất hiện repartition topic. Vì sao?',
      options: [
        'count luôn tạo repartition topic dù dùng gì phía trước',
        'Topic nguồn có nhiều hơn một partition nên cần trộn lại',
        'Dùng map thay vì mapValues nên Streams coi key đã đổi',
        'processing.guarantee đang đặt là at_least_once',
      ],
      answer: [2],
      why: [
        'groupByKey chỉ repartition khi stream đã bị đánh dấu.',
        'Số partition không kích hoạt repartition.',
        'Đúng: map đánh dấu repartition bất kể hàm có đổi key hay không.',
        'Mức đảm bảo xử lý không tạo repartition topic.',
      ],
    },
    {
      id: 'streams-q3',
      domain: 2,
      stem: 'Ứng dụng có 1 sub-topology đọc topic 6 partition, chạy 3 instance, mỗi instance num.stream.threads=4. Bao nhiêu thread không có task?',
      options: [
        '0 thread',
        '3 thread',
        '9 thread',
        '6 thread',
      ],
      answer: [3],
      why: [
        'Chỉ có 6 task cho 12 thread.',
        'Tính sai: 12 trừ 6 là 6.',
        'Đó là trường hợp chỉ có 3 task.',
        'Đúng: 6 task, 12 thread, dư 6.',
      ],
    },
    {
      id: 'streams-q4',
      domain: 1,
      stem: 'Cần tra thông tin sản phẩm (vài nghìn dòng) cho stream đơn hàng key theo order id, không muốn repartition. Chọn gì?',
      options: [
        'Join với GlobalKTable, chọn product id làm key tra cứu',
        'Join với KTable, giữ nguyên key order id',
        'Join KStream-KStream với window 24 giờ',
        'selectKey theo product id rồi join với KTable',
      ],
      answer: [0],
      why: [
        'Đúng: GlobalKTable không cần co-partition và nhận KeyValueMapper.',
        'Key không khớp nên join không ra kết quả.',
        'Sản phẩm cũ hơn window sẽ không join được.',
        'Chạy được nhưng phát sinh repartition.',
      ],
    },
    {
      id: 'streams-q5',
      domain: 2,
      stem: 'Mỗi phút cần tổng doanh thu của 10 phút gần nhất. Window nào?',
      options: [
        'Tumbling size 10 phút, không có grace period',
        'Hopping size 10 phút, advance 1 phút',
        'Session gap 10 phút',
        'Tumbling size 1 phút',
      ],
      answer: [1],
      why: [
        'Chỉ cho kết quả theo khối 10 phút rời nhau.',
        'Đúng: window 10 phút, cứ 1 phút bắt đầu một window mới.',
        'Session phụ thuộc khoảng im lặng, độ dài không cố định.',
        'Chỉ bao 1 phút dữ liệu.',
      ],
    },
    {
      id: 'streams-q6',
      domain: 2,
      stem: 'Yêu cầu mỗi window chỉ phát đúng một kết quả cuối. Làm gì?',
      options: [
        'Đặt statestore.cache.max.bytes=0',
        'Tăng commit.interval.ms lên bằng size window',
        'Dùng suppress(untilWindowCloses) cùng grace period phù hợp',
        'Bật processing.guarantee=exactly_once_v2',
      ],
      answer: [2],
      why: [
        'Ngược lại: tắt cache làm phát mọi cập nhật.',
        'Chỉ giảm tần suất, không bảo đảm một kết quả mỗi window.',
        'Đúng: kết quả được giữ tới khi window đóng.',
        'EOS chống trùng khi lỗi, không chặn cập nhật trung gian.',
      ],
    },
    {
      id: 'streams-q7',
      domain: 1,
      stem: 'Chọn HAI điều kiện cần cho KStream-KTable join đúng.',
      options: [
        'Hai topic cùng số partition',
        'Phải khai báo JoinWindows cho phép join',
        'Producer hai bên dùng cùng cách phân partition theo key',
        'Table phải là GlobalKTable',
        'Hai topic cùng retention.ms',
      ],
      answer: [0, 2],
      why: [
        'Đúng: điều kiện co-partitioning.',
        'Stream-table join không dùng window.',
        'Đúng: cùng key phải rơi vào cùng số partition.',
        'KTable thường join được khi co-partitioned.',
        'Retention không ảnh hưởng tính đúng của phân công.',
      ],
    },
    {
      id: 'streams-q8',
      domain: 3,
      stem: 'Failover mất 20 phút vì state 200 GB. Cách giảm thời gian mà ít đổi code nhất?',
      options: [
        'Đặt num.standby.replicas=1',
        'Giảm commit.interval.ms xuống 10',
        'Chuyển cleanup.policy changelog sang delete',
        'Tăng num.stream.threads trên mỗi instance',
      ],
      answer: [0],
      why: [
        'Đúng: instance khác giữ sẵn bản sao state.',
        'Không giảm lượng state phải khôi phục.',
        'Làm mất state của key lâu không đổi.',
        'Không tạo bản sao state.',
      ],
    },
    {
      id: 'streams-q9',
      domain: 2,
      stem: 'Một record không deserialize được làm ứng dụng crash lặp lại. Muốn bỏ qua và giữ lại record để điều tra trên Kafka 4.2+. Làm gì?',
      options: [
        'Bật exactly_once_v2 để transaction chứa record lỗi tự bị abort và bỏ qua',
        'Dùng LogAndContinue và cấu hình errors.dead.letter.queue.topic.name',
        'Đổi application.id để đọc lại từ đầu topic',
        'Tăng max.task.idle.ms cho task đang lỗi',
      ],
      answer: [1],
      why: [
        'EOS không bỏ qua record hỏng, ứng dụng vẫn fail.',
        'Đúng: bỏ qua và gửi record lỗi sang DLQ qua handler mặc định.',
        'Đọc lại sẽ gặp đúng record đó.',
        'Liên quan chờ dữ liệu giữa các partition.',
      ],
    },
    {
      id: 'streams-q10',
      domain: 3,
      stem: 'Test một topology có punctuator theo wall clock bằng TopologyTestDriver. Punctuator không chạy. Vì sao?',
      options: [
        'Driver không hỗ trợ punctuator nào cả',
        'Cần khởi động một broker nhúng trước',
        'Chưa gọi advanceWallClockTime',
        'Cần gọi KafkaStreams.start() trong test',
      ],
      answer: [2],
      why: [
        'Driver hỗ trợ cả hai loại punctuation.',
        'Driver không dùng broker.',
        'Đúng: wall clock được giả lập, chỉ tiến khi bạn gọi.',
        'Test dùng driver, không chạy KafkaStreams.',
      ],
    },
    {
      id: 'streams-q11',
      domain: 3,
      stem: 'Chọn HAI phát biểu đúng về Streams rebalance protocol trên 4.x.',
      options: [
        'Bật bằng group.protocol=streams ở ứng dụng',
        'Migrate được trực tiếp khi ứng dụng đang chạy',
        'Hỗ trợ regex subscription giống classic',
        'Standby được cấu hình theo group phía broker',
        'Là mặc định của client từ 4.2',
      ],
      answer: [0, 3],
      why: [
        'Đúng: opt-in phía client.',
        'Chỉ migrate offline.',
        'Regex chưa được hỗ trợ.',
        'Đúng: streams.num.standby.replicas; cấu hình client bị bỏ qua.',
        'Mặc định vẫn là classic.',
      ],
    },
    {
      id: 'streams-q12',
      domain: 1,
      stem: 'API cần trả tổng chi tiêu hiện tại của một khách hàng theo yêu cầu, dữ liệu đã được ksqlDB tổng hợp vào table. Dùng gì?',
      options: [
        'Push query với EMIT CHANGES',
        'Persistent query tạo mới mỗi lần gọi API',
        'Pull query theo key trên table vật hoá',
        'Consumer đọc từ đầu topic mỗi lần gọi',
      ],
      answer: [2],
      why: [
        'Giữ kết nối mở và đẩy liên tục, không phải hỏi-đáp.',
        'Tạo query chạy mãi cho mỗi request là sai.',
        'Đúng: trả kết quả hiện tại rồi đóng.',
        'Chậm và tốn tài nguyên.',
      ],
    },
    {
      id: 'streams-q13',
      domain: 2,
      stem: 'Bật exactly_once_v2 nhưng dashboard đọc topic đầu ra vẫn thấy bản ghi trùng sau một lần crash. Nguyên nhân hợp lý nhất?',
      options: [
        'commit.interval.ms mặc định 100 quá ngắn khiến transaction commit chồng lên nhau',
        'Consumer của dashboard đang để isolation.level=read_uncommitted',
        'State store chưa bật standby replica',
        'Ứng dụng chỉ chạy một stream thread',
      ],
      answer: [1],
      why: [
        'Đây là mặc định bình thường của EOS.',
        'Đúng: nó đọc cả record của transaction đã abort.',
        'Standby ảnh hưởng tốc độ khôi phục, không ảnh hưởng tính đúng.',
        'Số thread không ảnh hưởng đảm bảo.',
      ],
    },
  ],
};
