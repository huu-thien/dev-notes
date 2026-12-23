// Chặng nền tảng và kiến trúc Kafka (hướng CCDAK). Tra từ kafka.apache.org (docs 4.4) ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'foundations',
  title: 'Nền tảng và kiến trúc Kafka',
  summary: 'Dựng một cluster KRaft ba broker: topic, partition, offset, replica, rồi thao tác bằng công cụ dòng lệnh.',
  nodes: [
    { id: 'cluster', kind: 'group', label: 'Kafka cluster', at: [0, -0.5], size: [12, 9.4], info: 'Tập các server Kafka cùng chung một bộ metadata. Client chỉ cần biết vài địa chỉ để tìm ra cả cluster.' },
    { id: 'cg', kind: 'group', label: 'Group thanh-toan', at: [8.4, 0.4], size: [2.8, 6], info: 'Consumer group: các instance cùng **group.id** chia nhau partition của topic.' },
    { id: 'controller', kind: 'guard', label: 'Controller quorum', at: [0, -4.2], info: 'Các node có role **controller**, giữ metadata bằng giao thức Raft (KRaft).' },
    { id: 'b1', kind: 'ec2', label: 'Broker 1', at: [-4, -2], info: 'Server lưu partition và phục vụ request đọc, ghi.' },
    { id: 'b2', kind: 'ec2', label: 'Broker 2', at: [0, -2], info: 'Broker thứ hai, vừa làm leader cho partition này vừa làm follower cho partition khác.' },
    { id: 'b3', kind: 'ec2', label: 'Broker 3', at: [4, -2], info: 'Broker thứ ba. Ba broker là mức tối thiểu cho replication factor 3.' },
    { id: 'p0', kind: 'queue', label: 'orders-P0 (leader)', at: [-4, 0.2], info: 'Partition 0 của topic orders, leader nằm ở Broker 1. Một log chỉ ghi nối thêm.' },
    { id: 'p1', kind: 'queue', label: 'orders-P1 (leader)', at: [0, 0.2], info: 'Partition 1, leader ở Broker 2.' },
    { id: 'p2', kind: 'queue', label: 'orders-P2 (leader)', at: [4, 0.2], info: 'Partition 2, leader ở Broker 3.' },
    { id: 'f0', kind: 'queue', label: 'orders-P0 (follower)', at: [0, 2.6], info: 'Bản sao của partition 0 trên Broker 2, fetch dữ liệu từ leader.' },
    { id: 'f1', kind: 'queue', label: 'orders-P1 (follower)', at: [4, 2.6], info: 'Bản sao của partition 1 trên Broker 3.' },
    { id: 'f2', kind: 'queue', label: 'orders-P2 (follower)', at: [-4, 2.6], info: 'Bản sao của partition 2 trên Broker 1.' },
    { id: 'producer', kind: 'function', label: 'Order service', at: [-8.5, 0.2], info: 'Producer: ứng dụng ghi event vào topic orders.' },
    { id: 'c1', kind: 'function', label: 'Consumer A', at: [8.4, -1], info: 'Một instance trong group thanh-toan.' },
    { id: 'c2', kind: 'function', label: 'Consumer B', at: [8.4, 1.8], info: 'Instance thứ hai cùng group.' },
    { id: 'analytics', kind: 'function', label: 'Analytics service', at: [8.4, 6], info: 'Consumer thuộc group khác: đọc lại toàn bộ dữ liệu một cách độc lập.' },
    { id: 'cli', kind: 'user', label: 'Kafka CLI', at: [-8.5, -4], info: 'Các script trong thư mục bin/, luôn trỏ tới broker bằng --bootstrap-server.' },
  ],
  lessons: [
    {
      id: 'event-streaming',
      title: '1. Event streaming và pub/sub',
      body: `
## Event là gì
**Event** (còn gọi record, message) ghi lại việc "đã có chuyện xảy ra": đơn hàng được tạo, cảm biến gửi số đo. Mỗi event có **key**, **value**, **timestamp** và **headers** tuỳ chọn.

| Thành phần | Ví dụ |
|---|---|
| Key | customer-42 |
| Value | {"orderId":901,"total":250000} |
| Timestamp | lúc tạo đơn |
| Headers | trace-id=abc123 |

## Publish/subscribe
- **Producer** ghi event vào **topic**.
- **Consumer** đăng ký topic và đọc.
- Hai bên **tách rời**: producer không chờ consumer, không biết có bao nhiêu consumer.

## Khác message queue truyền thống
| | Queue truyền thống | Kafka |
|---|---|---|
| Sau khi đọc | Thường xoá message | Vẫn giữ theo **retention** |
| Đọc lại | Khó | Đặt lại offset là đọc lại được |
| Nhiều hệ thống cùng đọc | Cần nhân bản queue | Mỗi consumer group đọc độc lập |

## Năm API của Kafka
| API | Dùng để |
|---|---|
| Producer | Ghi event |
| Consumer | Đọc event |
| Streams | Xử lý luồng ngay trong ứng dụng |
| Connect | Đưa dữ liệu vào, ra hệ thống ngoài bằng connector dùng lại được |
| Admin | Quản lý topic, broker và các đối tượng khác |

## Ví dụ số
Order service ghi 1.000 đơn mỗi phút. Thanh toán, kho và phân tích cùng cần dữ liệu này. Với gọi API trực tiếp, order service phải biết cả ba và chịu lỗi của từng bên. Với Kafka, nó ghi **một lần**; thêm hệ thống thứ tư không phải sửa producer.

## Đọc một tình huống
Một trang bán hàng muốn: trả kết quả đặt hàng ngay, còn gửi email, trừ kho và cập nhật báo cáo làm sau. Order service ghi event "đơn đã tạo" rồi trả lời khách. Ba hệ thống kia đọc theo tốc độ của mình.

- Hệ thống email ngừng 1 giờ: đơn hàng vẫn nhận bình thường, khi bật lại nó đọc tiếp từ chỗ đã dừng.
- Kho xử lý chậm lúc cao điểm: event xếp trong topic, không làm chậm order service.
- Cái giá phải chịu: kết quả ở các hệ thống sau **trễ** một chút (eventual consistency). Việc nào phải biết kết quả ngay, ví dụ kiểm số dư trước khi nhận đơn, vẫn nên gọi đồng bộ.

## Mẹo đề thi
- "Kéo dữ liệu từ database vào Kafka mà không viết code" → Connect.
- "Đọc topic, tính toán, ghi ra topic khác trong ứng dụng Java" → Streams.

## Bẫy thường gặp
- Nghĩ event biến mất sau khi consumer đọc. Việc xoá do cấu hình của topic quyết định, không do consumer.
`,
      focus: ['producer', 'cluster', 'c1'],
      adds: ['cluster', 'producer', 'c1'],
      flows: [
        { label: 'Ghi một event rồi đọc', path: ['producer', 'cluster', 'c1'], ok: true, note: 'Producer và consumer không gọi trực tiếp nhau.' },
      ],
    },
    {
      id: 'topic-partition',
      title: '2. Topic và partition',
      body: `
## Topic
**Topic** là nơi gom và lưu bền các event cùng loại, ví dụ orders. Một topic có thể có không, một hay nhiều producer và consumer.

## Partition
Topic được chia thành nhiều **partition**, rải trên các broker. Mỗi partition là một log **chỉ ghi nối thêm**. Nhờ chia nhỏ, client ghi và đọc song song trên nhiều broker.

Mỗi event mới được ghi vào **đúng một** partition.

## Thứ tự
- Trong **một partition**: consumer đọc đúng thứ tự đã ghi.
- Giữa **các partition**: **không** có thứ tự chung.

## Key quyết định partition
| Trường hợp | Kết quả |
|---|---|
| Có key | Hash của key chọn partition; cùng key vào cùng partition |
| Không có key | Producer tự rải tải giữa các partition |
| Chỉ định số partition | Vào đúng partition đó |

## Ví dụ
Topic orders có 3 partition. Ba event của customer-42: "tạo đơn", "thanh toán", "giao hàng". Cùng key nên cả ba vào một partition và được đọc đúng thứ tự. Nếu gửi không key, chúng có thể nằm ở 3 partition và "giao hàng" được xử lý trước "thanh toán".

## Partition và độ song song
Trong một consumer group, mỗi partition được giao cho **một** consumer. Topic 3 partition thì tối đa 3 consumer của group có việc; consumer thứ 4 ngồi chờ. (Share group, có từ 4.2 ở mức production, hoạt động khác và cho nhiều consumer cùng đọc một partition.)

## Chọn key
| Yêu cầu | Key hợp lý |
|---|---|
| Thứ tự theo khách hàng | customerId |
| Thứ tự theo đơn hàng | orderId |
| Chỉ cần rải đều | không key |

## Ví dụ tính nhanh
Topic clicks có 6 partition, nhận 12.000 event/giây, key là sessionId (hàng triệu giá trị). Mỗi partition nhận khoảng 2.000 event/giây. Nếu đổi key thành mã quốc gia với 90% là VN, một partition nhận khoảng 10.800 event/giây còn lại rất nhàn: thêm broker hay consumer không gỡ được điểm nghẽn này.

## Mẹo đề thi
"Đảm bảo thứ tự cho các event của cùng một đối tượng" → dùng id đối tượng làm **key**, không cần giảm topic về 1 partition.

## Bẫy thường gặp
- Nghĩ Kafka đảm bảo thứ tự trên toàn topic.
- Chọn key có rất ít giá trị (ví dụ quốc gia, 90% là VN): một partition nhận gần hết tải, gọi là **hot partition**.
`,
      focus: ['p0', 'p1', 'p2', 'producer'],
      adds: ['p0', 'p1', 'p2'],
      flows: [
        { label: 'Key customer-42 luôn vào P1', path: ['producer', 'p1', 'c1'], ok: true, note: 'Cùng key, cùng partition, giữ thứ tự.' },
        { label: 'Key khác có thể vào P0', path: ['producer', 'p0', 'c1'], ok: true, note: 'Giữa P0 và P1 không có thứ tự chung.' },
      ],
    },
    {
      id: 'offset',
      title: '3. Offset và đọc lại',
      body: `
## Offset
**Offset** là số thứ tự của record **trong một partition**, tăng dần từ 0. Offset là định danh cố định cho một vị trí: record không đổi offset, kể cả sau khi log được compact.

Một record được xác định bởi bộ ba: **topic, partition, offset**.

| orders-P0 | 0 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
| Key | c1 | c7 | c1 | c3 | c7 |

## Các mốc cần phân biệt
| Mốc | Ý nghĩa |
|---|---|
| Log end offset | Vị trí record tiếp theo sẽ được ghi |
| High watermark | Ranh giới dữ liệu đã committed; consumer chỉ đọc dưới mốc này |
| Position | Offset consumer sẽ đọc tiếp |
| Committed offset | Vị trí group đã lưu lại để tiếp tục sau khi restart |

Consumer lag = khoảng cách giữa cuối log và committed offset. Ví dụ cuối log là 1.500, group commit 1.200 thì lag = 300.

## Đọc không xoá dữ liệu
Kafka không xoá record khi consumer đọc. Retention của topic mới quyết định. Vì vậy:
- Group mới có thể đọc lại từ đầu.
- Sửa bug xong, đặt lại offset để xử lý lại.
- Mỗi group có offset riêng.

## Group mới bắt đầu từ đâu
Cấu hình consumer **auto.offset.reset**, mặc định **latest** (chỉ nhận dữ liệu mới). Muốn đọc từ đầu dùng **earliest**. Cấu hình này chỉ tác dụng khi group **chưa có** committed offset hợp lệ.

## Offset đã commit nằm đâu
Trong topic nội bộ **__consumer_offsets** (mặc định 50 partition, replication factor 3).

## Ví dụ xử lý lại
Lúc 9 giờ triển khai bản có lỗi tính sai phí, 10 giờ phát hiện. Cách làm: dừng consumer, đặt offset của group về thời điểm 9 giờ rồi chạy bản đã sửa.

~~~bash
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group thanh-toan --topic orders --reset-offsets --to-datetime 2026-12-23T09:00:00.000 --execute
~~~

Điều kiện: dữ liệu từ 9 giờ còn trong retention, và việc xử lý lại không gây hại (ví dụ không trừ tiền lần hai). Đó là lý do consumer nên **idempotent**.

## Mẹo đề thi
"Consumer mới triển khai không thấy dữ liệu cũ" → group chưa có offset và auto.offset.reset đang là latest.

## Bẫy thường gặp
- So sánh offset giữa hai partition: vô nghĩa.
- Nghĩ offset luôn liên tục. Sau compaction hoặc khi dùng transaction có thể có **khoảng trống**.
`,
      focus: ['p0', 'c1', 'analytics'],
      adds: ['analytics', 'cg'],
      flows: [
        { label: 'Group thanh-toan đọc tiếp', path: ['p0', 'c1'], ok: true, note: 'Đọc từ committed offset của chính group này.' },
        { label: 'Group phân tích đọc lại từ đầu', path: ['p0', 'analytics'], ok: true, note: 'Offset riêng, không ảnh hưởng group khác.' },
      ],
    },
    {
      id: 'broker-cluster',
      title: '4. Broker, cluster và client kết nối',
      body: `
## Broker
**Broker** là server Kafka lưu partition và phục vụ producer, consumer. Một cluster gồm nhiều broker; partition của một topic được rải ra để chia tải.

Mỗi node có một số định danh duy nhất là **node.id**. Từ 4.4, tên cũ broker.id bị **deprecated**.

## Leader của partition
Mỗi partition có **một leader** tại một thời điểm. Mọi **ghi** đều đi qua leader. Vì leader của các partition nằm rải trên nhiều broker, tải ghi được chia đều.

## Client tìm đường thế nào
1. Client kết nối một địa chỉ trong **bootstrap.servers**.
2. Hỏi metadata: topic có bao nhiêu partition, leader ở broker nào.
3. Kết nối **trực tiếp** tới leader tương ứng.

~~~properties
bootstrap.servers=kafka1:9092,kafka2:9092,kafka3:9092
~~~

Danh sách này chỉ để **khởi động**, không cần liệt kê hết broker. Nên ghi ít nhất 2 đến 3 địa chỉ để một broker chết vẫn kết nối được.

## Không có load balancer đứng giữa dữ liệu
Client phải nối được tới **từng broker** theo địa chỉ broker quảng bá (advertised.listeners). Đặt một load balancer trước cluster và chỉ mở địa chỉ đó thì bước metadata trả về địa chỉ client không tới được.

## Ví dụ số
Topic 6 partition trên 3 broker, leader chia đều thì mỗi broker giữ 2 leader. Producer ghi 60 MB/s rải đều: mỗi broker nhận khoảng 20 MB/s ghi từ client.

## Khi leader đổi
Broker chứa leader chết, controller bầu leader khác. Client đang gửi tới địa chỉ cũ nhận lỗi, tự làm mới metadata rồi chuyển sang leader mới. Ứng dụng không cần cấu hình lại địa chỉ, miễn là client vẫn tới được các broker còn sống.

Metadata cũng được client làm mới định kỳ, nên partition mới thêm sẽ được producer và consumer nhận ra sau một lúc, không cần restart.

## Mẹo đề thi
"Kết nối được bootstrap nhưng gửi thì timeout" → kiểm advertised.listeners: client không resolve hoặc không tới được địa chỉ leader.

## Bẫy thường gặp
- Nghĩ broker đẩy message cho consumer. Consumer Kafka **kéo** (poll) dữ liệu.
- Nghĩ mỗi topic nằm trọn trên một broker.
`,
      focus: ['b1', 'b2', 'b3', 'producer'],
      adds: ['b1', 'b2', 'b3', 'c2'],
      flows: [
        { label: 'Bootstrap rồi ghi thẳng tới leader', path: ['producer', 'b1', 'producer', 'b2', 'p1'], ok: true, note: 'Broker 1 trả metadata; record cho P1 đi thẳng tới Broker 2.' },
        { label: 'Hai consumer chia partition', path: ['p2', 'b3', 'c2'], ok: true, note: 'Consumer B kéo dữ liệu từ leader của partition được giao.' },
      ],
    },
    {
      id: 'replication',
      title: '5. Replication cơ bản',
      body: `
## Vì sao sao chép
Đĩa hỏng, broker restart, nâng cấp: nếu mỗi partition chỉ có một bản thì dữ liệu không đọc được. **Replication factor** (RF) là số bản sao của mỗi partition. Đơn vị sao chép là **partition**, không phải cả broker.

## Leader và follower
| Vai trò | Việc |
|---|---|
| Leader | Nhận mọi ghi, phục vụ đọc |
| Follower | Fetch từ leader, giữ log giống hệt, sẵn sàng lên thay |

**ISR** (in-sync replicas) là tập replica đang theo kịp leader, gồm cả leader. Khi leader chết, controller chọn leader mới từ ISR.

## Chịu được bao nhiêu lỗi
Với f+1 replica, partition chịu được f lỗi mà không mất record đã committed, với điều kiện còn ít nhất một replica in-sync.

| RF | Số bản chép | Đĩa cho 100 GB dữ liệu |
|---|---|---|
| 1 | Không dự phòng | 100 GB |
| 2 | Chịu 1 lỗi | 200 GB |
| 3 | Chịu 2 lỗi | 300 GB |

RF=3 là thiết lập production phổ biến. Mức chịu lỗi **khi vẫn muốn ghi** còn phụ thuộc min.insync.replicas, học ở chặng lưu trữ.

## Giới hạn
- RF không thể lớn hơn số broker: 2 broker thì không tạo được topic RF=3.
- **default.replication.factor** mặc định là **1**. Topic tự tạo sẽ không có dự phòng nếu không chỉnh.

## Rack awareness
Đặt **broker.rack** cho từng broker để các replica của một partition nằm ở rack (hoặc AZ) khác nhau.

## Đọc kết quả describe
Dòng "Partition: 0, Leader: 1, Replicas: 1,2,3, Isr: 1,3" nghĩa là:
- Cấu hình có 3 bản ở Broker 1, 2, 3.
- Broker 1 đang nhận ghi.
- Broker 2 đang không theo kịp: dữ liệu mới chưa chắc có ở đó.

Khi Broker 2 bắt kịp, nó tự quay lại Isr. Không cần chạy lệnh sửa chữa.

## Mẹo đề thi
"Mất một broker vẫn phải đọc được mọi dữ liệu" → RF ≥ 2, thực tế chọn 3.

## Bẫy thường gặp
- Nhầm replica với partition: thêm replica **không** tăng độ song song của consumer group.
- Nghĩ RF=3 là 3 lần thông lượng ghi. Ngược lại, broker phải ghi thêm hai bản.
`,
      focus: ['p0', 'f0', 'p1', 'f1', 'p2', 'f2'],
      adds: ['f0', 'f1', 'f2'],
      flows: [
        { label: 'Follower fetch từ leader', path: ['producer', 'p0', 'f0'], ok: true, note: 'Broker 2 giữ bản sao của partition 0.' },
        { label: 'Producer ghi vào follower', path: ['producer', 'f1'], ok: false, note: 'Chỉ leader nhận ghi; client được chuyển tới leader qua metadata.' },
      ],
    },
    {
      id: 'kraft',
      title: '6. KRaft: cluster không còn ZooKeeper',
      body: `
## Thay đổi lớn
Từ **Kafka 4.0**, ZooKeeper bị gỡ hoàn toàn. Metadata (topic, partition, leader, config) do **controller quorum** của chính Kafka quản lý bằng Raft, gọi là **KRaft**. Cluster dùng ZooKeeper phải migrate qua 3.9.x trước.

## Vai trò của node
| process.roles | Ý nghĩa |
|---|---|
| broker | Lưu partition, phục vụ client |
| controller | Giữ và nhân bản metadata |
| broker,controller | Combined: cả hai trong một process |

Combined tiện cho môi trường dev, nhưng **không khuyến nghị** cho triển khai quan trọng vì không cô lập và không scale riêng được.

## Quorum
Cần **đa số** controller còn sống. Chịu N lỗi đồng thời cần 2N+1 controller.

| Controller | Chịu lỗi |
|---|---|
| 1 | 0 |
| 3 | 1 |
| 5 | 2 |

## Cấu hình và khởi tạo
~~~properties
process.roles=controller
node.id=1
controller.quorum.bootstrap.servers=ctl1:9093,ctl2:9093,ctl3:9093
~~~

Trước khi chạy lần đầu phải **format** thư mục lưu trữ với một cluster id:

~~~bash
KAFKA_CLUSTER_ID="$(bin/kafka-storage.sh random-uuid)"
bin/kafka-storage.sh format --standalone -t $KAFKA_CLUSTER_ID -c config/server.properties
bin/kafka-server-start.sh config/server.properties
~~~

Kiểm tra quorum:

~~~bash
bin/kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --status
~~~

## Java
Broker, Connect và tools cần **Java 17+**; client và Streams cần **Java 11+**.

## Controller làm gì khi broker chết
Broker giữ phiên với controller. Mất phiên, controller coi broker đã ngừng, chọn leader mới cho các partition nó đang dẫn và ghi quyết định vào metadata log. Các broker còn lại đọc log đó và cập nhật.

Nhờ controller giữ sẵn metadata và các controller dự bị theo sát log, việc đổi controller không phải nạp lại toàn bộ trạng thái từ hệ thống ngoài.
Với người viết ứng dụng, KRaft gần như trong suốt: API producer, consumer và cách đặt bootstrap.servers không đổi.

## Mẹo đề thi
- Lệnh còn cờ **--zookeeper** là đáp án sai: công cụ hiện nay dùng --bootstrap-server.

## Bẫy thường gặp
- Nghĩ 4 controller chịu lỗi tốt hơn 3: đa số của 4 là 3, nên cũng chỉ chịu 1 lỗi.
- Ứng dụng client kết nối tới controller để gửi dữ liệu: client dữ liệu nối tới **broker**.
`,
      focus: ['controller', 'b1', 'b2', 'b3'],
      adds: ['controller'],
      flows: [
        { label: 'Broker nhận metadata từ controller', path: ['controller', 'b2'], ok: true, note: 'Broker giữ phiên với controller và cập nhật metadata.' },
        { label: 'Controller bầu leader mới cho broker hỏng', path: ['controller', 'b3', 'p2'], ok: true, note: 'Quyết định leader được ghi vào metadata log.' },
        { label: 'Client gửi record tới controller', path: ['producer', 'controller'], ok: false, note: 'Controller không lưu dữ liệu topic của ứng dụng.' },
      ],
    },
    {
      id: 'cli-topic',
      title: '7. CLI: quản lý topic',
      body: `
## Quy tắc chung
Script nằm trong **bin/** (Windows: bin/windows/*.bat) và nối tới cluster bằng **--bootstrap-server**.

## Tạo và xem
~~~bash
bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic orders --partitions 3 --replication-factor 3
bin/kafka-topics.sh --bootstrap-server localhost:9092 --list
bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic orders
~~~

Kết quả describe (rút gọn):

| Partition | Leader | Replicas | Isr |
|---|---|---|---|
| 0 | 1 | 1,2,3 | 1,2,3 |
| 1 | 2 | 2,3,1 | 2,3 |

Partition 1 có Isr thiếu Broker 1: partition đang **under-replicated**.

## Sửa
~~~bash
bin/kafka-topics.sh --bootstrap-server localhost:9092 --alter --topic orders --partitions 6
bin/kafka-configs.sh --bootstrap-server localhost:9092 --alter --entity-type topics --entity-name orders --add-config retention.ms=259200000
bin/kafka-configs.sh --bootstrap-server localhost:9092 --describe --entity-type topics --entity-name orders
~~~

259200000 ms = 3 ngày.

## Xoá
~~~bash
bin/kafka-topics.sh --bootstrap-server localhost:9092 --delete --topic orders
~~~

**delete.topic.enable** mặc định true. Xoá là mất dữ liệu.

## Nhớ nhanh
| Việc | Công cụ |
|---|---|
| Tạo, sửa số partition, xoá topic | kafka-topics.sh |
| Sửa config topic | kafka-configs.sh |
| Đổi vị trí replica, tăng RF | kafka-reassign-partitions.sh |

## Ví dụ trọn vẹn
Cần topic payments: chịu mất một broker, giữ 14 ngày, 12 partition.

~~~bash
bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic payments --partitions 12 --replication-factor 3 --config min.insync.replicas=2 --config retention.ms=1209600000
~~~

Sau khi tạo, luôn describe để kiểm: đủ 12 partition, leader rải đều trên các broker, Isr bằng Replicas.

Config đặt riêng cho topic **ghi đè** mặc định của broker. Xoá config riêng bằng --delete-config thì topic quay về mặc định đó, không phải về giá trị trước khi sửa.

## Lỗi hay gặp khi chạy lệnh
| Thông báo nói về | Nguyên nhân thường gặp |
|---|---|
| Replication factor | Số broker đang sống ít hơn RF yêu cầu |
| Topic đã tồn tại | Tạo lại cùng tên; thêm --if-not-exists trong script |
| Timeout | Sai địa chỉ bootstrap hoặc cluster cần xác thực (thêm --command-config) |

## Mẹo đề thi
"Tăng replication factor" không làm được bằng --alter của kafka-topics; phải dùng kafka-reassign-partitions với file JSON.

## Bẫy thường gặp
- **Giảm** số partition: không hỗ trợ.
- Tưởng đổi default.replication.factor sẽ đổi cả topic đã có.
`,
      focus: ['cli', 'cluster'],
      adds: ['cli'],
      flows: [
        { label: 'Describe topic', path: ['cli', 'b1', 'controller'], ok: true, note: 'CLI nói chuyện với broker; broker lo phần metadata.' },
        { label: 'Giảm partition từ 3 xuống 2', path: ['cli', 'b1'], ok: false, note: 'Kafka không cho giảm số partition.' },
      ],
    },
    {
      id: 'cli-data',
      title: '8. CLI: ghi, đọc và xem group',
      body: `
## Console producer
~~~bash
bin/kafka-console-producer.sh --bootstrap-server localhost:9092 --topic orders --reader-property parse.key=true --reader-property key.separator=:
> customer-42:tao-don
> customer-42:thanh-toan
~~~

## Console consumer
~~~bash
bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic orders --from-beginning --formatter-property print.key=true
bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic orders --partition 0 --offset 100
~~~

Không có **--from-beginning** thì một consumer mới chỉ thấy dữ liệu đến sau khi nó chạy.

## Cờ đã đổi tên (deprecated từ 4.2)
| Cũ | Mới |
|---|---|
| --property (producer) | --reader-property |
| --property (consumer) | --formatter-property |
| --producer.config, --consumer.config | --command-config |

## Xem consumer group
~~~bash
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --list
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group thanh-toan
~~~

| Cột | Ý nghĩa |
|---|---|
| CURRENT-OFFSET | Offset group đã commit |
| LOG-END-OFFSET | Cuối log của partition |
| LAG | Hiệu của hai số trên |
| CONSUMER-ID | Thành viên đang giữ partition |

## Đặt lại offset
~~~bash
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group thanh-toan --topic orders --reset-offsets --to-earliest --execute
~~~

Group phải **không có thành viên đang chạy**. Không có --execute thì chỉ xem trước kết quả.

## Công cụ khác
Liệt kê mọi loại group dùng **kafka-groups.sh --list**; share group dùng **kafka-share-groups.sh**.

## Ví dụ số
LOG-END-OFFSET 5.000, CURRENT-OFFSET 4.400 → LAG 600. Consumer xử lý 100 record/giây, producer ghi 60 record/giây thì lag giảm 40 mỗi giây, hết sau 15 giây.

## Kiểm nhanh một đường dữ liệu
1. Mở console consumer (không đặt --group) trên topic cần kiểm.
2. Gửi một record thử bằng console producer.
3. Record hiện ra: broker, topic và quyền đều ổn, lỗi nằm ở ứng dụng.
4. Không hiện: kiểm tên topic, địa chỉ bootstrap, ACL.

Console consumer không đặt group sẽ tự dùng một group tạm, không ảnh hưởng offset của ứng dụng.

Cluster có xác thực thì mọi lệnh trên cần thêm --command-config trỏ tới file properties chứa thông tin đăng nhập.

## Mẹo đề thi và bẫy
- Lag tăng đều: consumer chậm hơn producer; thêm consumer chỉ giúp khi còn partition để chia.
- Chạy console consumer thử nghiệm với **--group** của production sẽ lấy bớt partition của ứng dụng thật.
`,
      focus: ['cli', 'p0', 'c1', 'c2'],
      adds: [],
      flows: [
        { label: 'Console producer ghi vào P1', path: ['cli', 'p1'], ok: true, note: 'Key tách bằng dấu hai chấm.' },
        { label: 'Đọc partition 0 từ một offset', path: ['p0', 'cli'], ok: true, note: 'Dùng --partition cùng --offset.' },
        { label: 'Reset offset khi group còn chạy', path: ['cli', 'c1'], ok: false, note: 'Cần dừng consumer trước khi reset.' },
      ],
    },
    {
      id: 'thiet-ke-topic',
      title: '9. Thiết kế topic: số partition và mặc định',
      body: `
## Số partition ảnh hưởng gì
- Trần độ song song của một consumer group.
- Thông lượng: tải được chia qua nhiều broker.
- Chi phí: thêm file, thêm replica phải quản lý, chuyển leader lâu hơn.

## Ước lượng
Cần xử lý 120 MB/s. Đo được một consumer xử lý 10 MB/s, một partition nhận ghi 30 MB/s.

| Phía | Số partition cần |
|---|---|
| Producer | 120 / 30 = 4 |
| Consumer | 120 / 10 = 12 |

Lấy số lớn hơn: **ít nhất 12**, cộng dư cho tăng trưởng. Các số đo phải tự đo trên hệ thống của bạn.

## Tăng partition có hậu quả
Partition được chọn theo dạng hash(key) % số partition. Đổi số partition làm **key cũ có thể sang partition khác**: thứ tự theo key bị gãy tại thời điểm đổi. Kafka **không** tự chuyển dữ liệu cũ.

## Mặc định nên biết
| Cấu hình broker | Mặc định |
|---|---|
| auto.create.topics.enable | true |
| num.partitions | 1 |
| default.replication.factor | 1 |

Gõ sai tên topic khi gửi có thể sinh ra một topic mới 1 partition, 1 replica. Production thường **tắt** tự tạo topic và tạo topic tường minh.

## Đặt tên
Tên topic dài tối đa **249** ký tự. Nên có quy ước, ví dụ miền.thực-thể.sự-kiện: sales.order.created.

## Topic nội bộ
__consumer_offsets, __transaction_state, __cluster_metadata... Không tự tay đổi số partition của chúng.

## Một danh sách trước khi tạo topic
| Câu hỏi | Quyết định |
|---|---|
| Cần thứ tự theo đối tượng nào? | Key |
| Đỉnh tải bao nhiêu MB/s? | Số partition |
| Chịu mất mấy broker? | RF và min.insync.replicas |
| Cần đọc lại bao xa? | Retention |
| Chỉ cần giá trị mới nhất? | cleanup.policy=compact |

## Mẹo đề thi
- "Cần thứ tự theo key và sau này tăng tải" → tạo **đủ partition ngay từ đầu**.
- "Đổi số partition mà không phá thứ tự" → tạo topic mới và chuyển dữ liệu có kiểm soát.

## Bẫy thường gặp
- Đặt hàng nghìn partition "cho chắc".
- Thêm partition để tăng tốc trong khi nút thắt là một **hot key**: mọi record của key đó vẫn vào một partition.
`,
      focus: ['p0', 'p1', 'p2', 'c1', 'c2'],
      adds: [],
      flows: [
        { label: 'Ba partition chia cho hai consumer', path: ['p1', 'c1'], ok: true, note: 'Một consumer giữ 2 partition, consumer kia giữ 1.' },
        { label: 'Consumer thứ hai cùng đọc P1', path: ['p1', 'c2'], ok: false, note: 'Trong một consumer group, P1 chỉ giao cho một thành viên.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'broker-down',
      title: 'Một broker ngừng hoạt động',
      question: 'Broker 1 tắt đột ngột. Partition 0 còn đọc ghi được không?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'Ghi vào leader P0', path: ['producer', 'p0', 'f0'], ok: true, note: 'Leader ở Broker 1, bản sao ở Broker 2.' }],
          explanation: 'Mỗi partition có leader và follower trên broker khác nhau.',
        },
        {
          label: 'Broker 1 chết',
          failed: ['b1', 'p0', 'f2'],
          flows: [{ label: 'Ghi vào leader mới', path: ['producer', 'f0', 'c1'], ok: true, note: 'Controller bầu replica in-sync trên Broker 2 làm leader.' }],
          explanation: 'Client làm mới metadata và gửi tới leader mới. Bản sao của P2 trên Broker 1 rời ISR, nên P2 vẫn chạy nhưng under-replicated.',
        },
        {
          label: 'Nếu topic chỉ có RF=1',
          failed: ['b1', 'p0', 'f0', 'f2'],
          flows: [{ label: 'Gửi record cho P0', path: ['producer', 'b1'], ok: false, note: 'Không còn replica nào để làm leader.' }],
          explanation: 'P0 offline tới khi Broker 1 quay lại. Sa bàn đánh dấu ✕ cả follower để mô phỏng topic không có bản sao.',
        },
      ],
    },
    {
      id: 'controller-loss',
      title: 'Controller quorum mất đa số',
      question: 'Cluster có 3 controller. Điều gì xảy ra khi mất 1, rồi mất 2?',
      steps: [
        {
          label: 'Mất 1 controller',
          failed: [],
          flows: [{ label: 'Metadata vẫn cập nhật', path: ['cli', 'b1', 'controller'], ok: true, note: 'Còn 2/3 là đa số.' }],
          explanation: 'Quorum vẫn hoạt động, có thể tạo topic và bầu leader.',
        },
        {
          label: 'Mất 2 controller',
          failed: ['controller'],
          flows: [{ label: 'Tạo topic mới', path: ['cli', 'b1', 'controller'], ok: false, note: 'Không có đa số nên không ghi được metadata.' }],
          explanation: 'Mọi thay đổi metadata dừng lại, kể cả bầu leader mới khi broker hỏng thêm. Cần khôi phục controller trước.',
        },
      ],
    },
    {
      id: 'lb-truoc-cluster',
      title: 'Client chỉ thấy địa chỉ bootstrap',
      question: 'Ứng dụng ở mạng khác kết nối bootstrap được nhưng mọi lần gửi đều timeout. Vì sao?',
      steps: [
        {
          label: 'Lấy metadata thành công',
          failed: [],
          flows: [{ label: 'Bootstrap', path: ['producer', 'b1', 'producer'], ok: true, note: 'Một địa chỉ được mở ra ngoài.' }],
          explanation: 'Broker trả về địa chỉ quảng bá của từng leader.',
        },
        {
          label: 'Leader ở địa chỉ không tới được',
          failed: ['b2', 'p1'],
          flows: [{ label: 'Gửi tới leader P1', path: ['producer', 'b2'], ok: false, note: 'Địa chỉ quảng bá là tên nội bộ. Khối ✕ nghĩa là client không tới được.' }],
          explanation: 'Sửa advertised.listeners để mỗi broker quảng bá địa chỉ mà client resolve và kết nối được.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'foundations-q1',
      domain: 1,
      stem: 'Các event "tạo", "thanh toán", "huỷ" của cùng một đơn hàng phải được xử lý đúng thứ tự, topic có 12 partition. Cách phù hợp nhất?',
      options: [
        'Gửi không có key để producer tự rải đều các event qua 12 partition',
        'Dùng orderId làm key cho mọi event của đơn hàng đó',
        'Dùng timestamp của event làm key để các partition được sắp theo thời gian',
        'Cho 12 consumer trong một group cùng đọc rồi tự sắp lại theo offset',
      ],
      answer: [1],
      why: [
        'Không key thì các event có thể ở nhiều partition, không có thứ tự chung.',
        'Đúng: cùng key vào cùng partition, thứ tự được giữ trong partition.',
        'Timestamp khác nhau sẽ cho partition khác nhau.',
        'Offset của các partition khác nhau không so sánh được.',
      ],
    },
    {
      id: 'foundations-q2',
      domain: 1,
      stem: 'Topic có 4 partition. Một consumer group đang chạy 6 consumer. Điều gì xảy ra?',
      options: [
        'Kafka tự tăng topic lên 6 partition để mỗi consumer có một',
        'Một số partition được giao đồng thời cho hai consumer cùng đọc',
        '4 consumer nhận partition, 2 consumer không có việc',
        'Group báo lỗi và không consumer nào được giao partition',
      ],
      answer: [2],
      why: [
        'Kafka không tự tăng partition theo số consumer.',
        'Trong consumer group, một partition chỉ giao cho một thành viên.',
        'Đúng: số partition là trần độ song song của consumer group.',
        'Thừa consumer là hợp lệ, chúng chỉ đứng chờ.',
      ],
    },
    {
      id: 'foundations-q3',
      domain: 2,
      stem: 'Một ứng dụng mới với group.id chưa từng dùng khởi động, cấu hình mặc định, topic đã có 1 triệu record. Nó đọc gì?',
      options: [
        'Toàn bộ 1 triệu record từ offset 0 của mỗi partition',
        'Chỉ record được ghi sau khi nó được giao partition',
        'Record trong 24 giờ gần nhất theo timestamp',
        'Không đọc được gì cho tới khi quản trị viên tạo offset',
      ],
      answer: [1],
      why: [
        'Cần auto.offset.reset=earliest.',
        'Đúng: auto.offset.reset mặc định là latest.',
        'Mặc định không có mốc 24 giờ cho consumer.',
        'Consumer tự xác định vị trí bắt đầu, không cần tạo trước.',
      ],
    },
    {
      id: 'foundations-q4',
      domain: 1,
      stem: 'Cluster KRaft phải tiếp tục hoạt động khi 2 controller hỏng cùng lúc. Cần tối thiểu bao nhiêu controller?',
      options: ['3 controller', '4 controller', '5 controller', '6 controller'],
      answer: [2],
      why: [
        '3 controller chỉ chịu được 1 lỗi.',
        'Đa số của 4 là 3, mất 2 thì còn 2, không đủ.',
        'Đúng: cần 2N+1 = 5.',
        'Chạy được nhưng không phải tối thiểu.',
      ],
    },
    {
      id: 'foundations-q5',
      domain: 3,
      stem: 'Đội vận hành cần tăng replication factor của một topic đang chạy từ 2 lên 3. Làm thế nào?',
      options: [
        'Chạy kafka-topics.sh --alter với --replication-factor 3 cho topic đó',
        'Đổi default.replication.factor thành 3 rồi restart lần lượt broker',
        'Dùng kafka-reassign-partitions.sh với file JSON liệt kê thêm replica',
        'Dùng kafka-configs.sh thêm config replication.factor=3 cho topic',
      ],
      answer: [2],
      why: [
        '--alter không đổi được replication factor.',
        'Mặc định này chỉ áp dụng cho topic tạo sau.',
        'Đúng: reassignment thêm replica cho từng partition.',
        'Không có config topic như vậy.',
      ],
    },
    {
      id: 'foundations-q6',
      domain: 1,
      stem: 'Topic orders dùng customerId làm key, đang có 6 partition. Đội muốn tăng lên 12. Cần lưu ý gì?',
      options: [
        'Dữ liệu cũ được chia lại tự động nên thứ tự theo key vẫn giữ nguyên',
        'Một số key sẽ sang partition khác, thứ tự quanh lúc đổi không còn đảm bảo',
        'Offset của mọi partition bị đặt lại về 0 và group phải đọc lại từ đầu',
        'Producer phải được build lại vì số partition nằm trong mã',
      ],
      answer: [1],
      why: [
        'Kafka không chuyển dữ liệu cũ.',
        'Đúng: phép chia hash theo số partition đổi nên ánh xạ key đổi.',
        'Offset của partition cũ không đổi.',
        'Producer lấy số partition từ metadata.',
      ],
    },
    {
      id: 'foundations-q7',
      domain: 3,
      stem: 'Kết quả describe cho một partition: Replicas 1,2,3 và Isr 2,3, Leader 2. Nhận định đúng?',
      options: [
        'Partition đang offline vì replica đứng đầu không còn là leader',
        'Partition vẫn phục vụ nhưng under-replicated, Broker 1 không theo kịp',
        'Broker 1 là follower nên không cần có trong Isr',
        'Replication factor đã tự giảm xuống 2 cho partition này',
      ],
      answer: [1],
      why: [
        'Có leader (Broker 2) nên partition vẫn online.',
        'Đúng: Isr ít hơn Replicas.',
        'Follower theo kịp vẫn nằm trong Isr.',
        'Replicas vẫn liệt kê 3 broker nên RF vẫn là 3.',
      ],
    },
    {
      id: 'foundations-q8',
      domain: 2,
      stem: 'Lập trình viên cấu hình bootstrap.servers chỉ gồm một broker trong cluster 5 broker. Hệ quả?',
      options: [
        'Mọi record đều đi qua broker đó rồi mới được chuyển tiếp',
        'Producer chỉ ghi được vào partition có leader ở broker đó',
        'Vẫn dùng được cả cluster, nhưng không khởi động được nếu broker đó chết',
        'Consumer chỉ được giao partition nằm trên broker đó',
      ],
      answer: [2],
      why: [
        'Client kết nối trực tiếp tới leader sau khi có metadata.',
        'Metadata cho biết leader của mọi partition.',
        'Đúng: bootstrap chỉ để tìm cluster, nên liệt kê vài địa chỉ.',
        'Việc phân công không phụ thuộc bootstrap.servers.',
      ],
    },
    {
      id: 'foundations-q9',
      domain: 3,
      stem: 'Sau khi gõ sai tên topic trong cấu hình, cluster xuất hiện một topic mới chỉ có 1 partition và 1 replica. Cách ngăn tái diễn?',
      options: [
        'Đặt auto.create.topics.enable=false trên broker',
        'Đặt delete.topic.enable=false trên mọi broker của cluster',
        'Tăng default.replication.factor lên bằng số broker hiện có',
        'Đặt acks=all ở mọi producer của hệ thống',
      ],
      answer: [0],
      why: [
        'Đúng: topic phải được tạo tường minh, gõ sai sẽ báo lỗi.',
        'Chỉ cấm xoá topic.',
        'Topic sai tên vẫn được tạo, chỉ nhiều replica hơn.',
        'acks không liên quan tới việc tạo topic.',
      ],
    },
    {
      id: 'foundations-q10',
      domain: 2,
      stem: 'Chọn HAI phát biểu đúng về offset.',
      options: [
        'Offset là duy nhất trong phạm vi toàn topic',
        'Offset tăng dần và chỉ có ý nghĩa trong một partition',
        'Offset của record thay đổi khi log được compact',
        'Mỗi consumer group lưu vị trí đọc của riêng mình',
        'Khi một group đọc xong, offset đó bị xoá khỏi log',
      ],
      answer: [1, 3],
      why: [
        'Mỗi partition đánh số riêng.',
        'Đúng.',
        'Compaction xoá bớt record nhưng không đổi offset.',
        'Đúng: nhờ vậy các group độc lập.',
        'Đọc không xoá dữ liệu.',
      ],
    },
    {
      id: 'foundations-q11',
      domain: 1,
      stem: 'Một hệ thống cần sao chép thay đổi từ PostgreSQL sang Kafka và từ Kafka sang Elasticsearch, hạn chế tự viết code. Nên dùng gì?',
      options: [
        'Kafka Streams với một topology đọc trực tiếp từ database',
        'Kafka Connect với source connector và sink connector',
        'Admin API tạo topic liên kết thẳng tới hai hệ thống',
        'Producer và consumer tự viết chạy theo lịch mỗi phút',
      ],
      answer: [1],
      why: [
        'Streams xử lý dữ liệu đã ở trong Kafka.',
        'Đúng: Connect sinh ra cho việc tích hợp bằng connector.',
        'Admin API chỉ quản lý đối tượng Kafka.',
        'Làm được nhưng phải tự viết và vận hành.',
      ],
    },
    {
      id: 'foundations-q12',
      domain: 3,
      stem: 'Công ty lập cluster production KRaft mới. Lựa chọn nào đúng khuyến nghị?',
      options: [
        'Ba node combined broker,controller để tiết kiệm máy chủ',
        'Một controller riêng và nhiều broker, vì metadata ít thay đổi',
        'Ba controller riêng và các node broker riêng',
        'Một ensemble ZooKeeper 3 node đi cùng các broker 4.x',
      ],
      answer: [2],
      why: [
        'Combined không được khuyến nghị cho triển khai quan trọng.',
        'Một controller là điểm lỗi đơn.',
        'Đúng: cô lập controller và chịu được một lỗi.',
        'Kafka 4.x không còn ZooKeeper.',
      ],
    },
    {
      id: 'foundations-q13',
      domain: 2,
      stem: 'Chọn HAI lệnh dùng đúng cờ hiện hành của Kafka 4.x.',
      options: [
        'kafka-topics.sh --zookeeper zk1:2181 --list',
        'kafka-topics.sh --bootstrap-server b1:9092 --describe --topic orders',
        'kafka-console-producer.sh --bootstrap-server b1:9092 --topic orders --reader-property parse.key=true',
        'kafka-console-consumer.sh --zookeeper zk1:2181 --topic orders',
        'kafka-topics.sh --bootstrap-server b1:9092 --alter --topic orders --replication-factor 5',
      ],
      answer: [1, 2],
      why: [
        'Cờ --zookeeper đã bị gỡ.',
        'Đúng.',
        'Đúng: --reader-property thay cho --property của producer.',
        'Cờ --zookeeper đã bị gỡ.',
        'Không đổi replication factor bằng --alter được.',
      ],
    },
  ],
};
