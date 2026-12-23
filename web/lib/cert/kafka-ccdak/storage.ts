// Chặng lưu trữ, sao chép và độ bền (hướng CCDAK). Tra từ kafka.apache.org (docs 4.4) ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'storage',
  title: 'Lưu trữ, sao chép và độ bền',
  summary: 'Mở một partition ra xem segment, retention, compaction, tiered storage, rồi theo dõi ISR, bầu leader và điều kiện để một record không bị mất.',
  nodes: [
    { id: 'cluster', kind: 'group', label: 'Kafka cluster', at: [0, 0.2], size: [13, 13], info: 'Ba broker giữ ba replica của partition orders-P0, cùng controller quorum.' },
    { id: 'b1', kind: 'group', label: 'Broker 1', at: [-3.8, 2], size: [4.4, 8], info: 'Broker đang giữ leader của orders-P0.' },
    { id: 'producer', kind: 'function', label: 'Producer', at: [-8.6, -1], info: 'Ghi vào leader với acks tuỳ cấu hình.' },
    { id: 'consumer', kind: 'function', label: 'Consumer', at: [8.6, -1], info: 'Chỉ nhìn thấy record đã committed, tức dưới high watermark.' },
    { id: 'leader', kind: 'queue', label: 'orders-P0 (leader)', at: [-3.8, -1], info: 'Replica nhận mọi ghi cho partition.' },
    { id: 'seg-old', kind: 'files', label: 'Segment đã đóng', at: [-4.8, 1.6], info: 'File .log kèm index. Retention và compaction làm việc trên các segment này.' },
    { id: 'seg-active', kind: 'files', label: 'Active segment', at: [-2.8, 1.6], info: 'Segment đang được ghi nối thêm. Mỗi partition có đúng một.' },
    { id: 'cleaner', kind: 'function', label: 'Log cleaner', at: [-3.8, 4.4], info: 'Luồng nền trên broker thực hiện compaction.' },
    { id: 'remote', kind: 'db', label: 'Remote storage', at: [-8.6, 4.4], info: 'Kho ngoài (thường là object storage) chứa segment cũ khi bật tiered storage, truy cập qua plugin.' },
    { id: 'f2', kind: 'queue', label: 'Follower (Broker 2)', at: [1.4, -1], info: 'Replica fetch từ leader.' },
    { id: 'f3', kind: 'queue', label: 'Follower (Broker 3)', at: [4.6, -1], info: 'Replica thứ ba.' },
    { id: 'isr', kind: 'guard', label: 'ISR / min.insync', at: [0, -3.4], info: 'Tập replica in-sync và ngưỡng tối thiểu để nhận ghi với acks=all.' },
    { id: 'controller', kind: 'guard', label: 'Controller quorum', at: [3, -4.8], info: 'Lưu ISR, ELR và leader của mọi partition; bầu leader mới.' },
    { id: 'elr', kind: 'guard', label: 'ELR', at: [3, 2], info: 'Eligible Leader Replicas: replica đã rời ISR nhưng vẫn đủ dữ liệu committed để làm leader an toàn.' },
    { id: 'monitor', kind: 'monitor', label: 'Metric replica', at: [8.6, -4.8], info: 'Giám sát partition under-replicated, under min ISR và offline.' },
  ],
  lessons: [
    {
      id: 'log-segment',
      title: '1. Log, segment và index',
      body: `
## Partition trên đĩa
Mỗi partition là một thư mục, ví dụ **orders-0**. Bên trong, log được cắt thành nhiều **segment**. Tên file là **offset đầu tiên** trong segment đó:

~~~text
orders-0/
  00000000000000000000.log
  00000000000000000000.index
  00000000000000000000.timeindex
  00000000000000368769.log
~~~

- **.log**: các record batch.
- **.index**: offset → vị trí byte trong file.
- **.timeindex**: timestamp → offset.

## Đọc một offset
Broker tìm segment chứa offset bằng tìm kiếm nhị phân trên danh sách offset đầu, rồi dùng index để nhảy tới gần vị trí. Index **thưa**: thêm một mục sau mỗi khoảng 4 KiB (index.interval.bytes).

## Khi nào mở segment mới (roll)
| Cấu hình topic | Mặc định |
|---|---|
| segment.bytes | 1 GiB |
| segment.ms | 7 ngày |

Đủ một trong hai là roll. Từ 4.0, segment.bytes tối thiểu là 1 MB.

## Vì sao nhanh
Ghi và đọc tuần tự, tận dụng page cache của hệ điều hành. Batch do producer nén được giữ nguyên trên đĩa và gửi nguyên cho consumer.

## Độ bền không dựa vào fsync từng record
Kafka dựa chủ yếu vào **replication**: record committed đã nằm trên nhiều broker. Ép flush mỗi message làm giảm thông lượng mạnh.

## Ví dụ số
Topic ghi 10 MB/s vào một partition: 1 GiB đầy sau khoảng 107 giây. Topic chỉ ghi 1 MB mỗi ngày: segment không bao giờ đầy, roll theo **7 ngày**.

## Xem nội dung segment
~~~bash
bin/kafka-dump-log.sh --print-data-log --files /var/kafka/orders-0/00000000000000000000.log
~~~

## Vì sao cần biết cái này
Ba câu hỏi vận hành đều quay về segment:
- **Đĩa đầy dù retention ngắn**: segment chưa roll nên chưa đủ điều kiện xoá.
- **Quá nhiều file mở**: nhiều partition nhân với segment nhỏ. Một broker 2.000 partition, mỗi partition 20 segment, là 40.000 file .log chưa kể index.
- **Compaction không chạy**: mọi dữ liệu còn nằm trong active segment.

Người viết ứng dụng không đụng vào file trực tiếp, nhưng chọn segment.ms và segment.bytes là chọn độ "mịn" của việc dọn dữ liệu.

## Mẹo đề thi
Retention và compaction làm việc theo **segment**, không theo từng record. Câu hỏi "sao dữ liệu chưa bị xoá" thường trả lời bằng cấu hình segment.

## Bẫy thường gặp
- Đặt segment.bytes rất nhỏ: hàng nghìn file, tốn file handle và bộ nhớ.
`,
      focus: ['leader', 'seg-old', 'seg-active'],
      adds: ['cluster', 'b1', 'producer', 'leader', 'seg-old', 'seg-active'],
      flows: [
        { label: 'Ghi nối vào active segment', path: ['producer', 'leader', 'seg-active'], ok: true, note: 'Chỉ active segment nhận record mới.' },
        { label: 'Ghi sửa vào segment đã đóng', path: ['producer', 'leader', 'seg-old'], ok: false, note: 'Log là append-only; không sửa record cũ.' },
      ],
    },
    {
      id: 'retention',
      title: '2. Retention: xoá theo thời gian và dung lượng',
      body: `
## cleanup.policy
| Giá trị | Hành vi |
|---|---|
| delete (mặc định) | Bỏ segment cũ theo thời gian hoặc dung lượng |
| compact | Giữ giá trị mới nhất của mỗi key |
| compact,delete | Vừa compact vừa bỏ dữ liệu quá hạn |

Từ 4.2, được để **danh sách rỗng**: giữ vô thời hạn.

## Hai giới hạn
| Cấu hình | Mặc định | Ghi chú |
|---|---|---|
| retention.ms | 604800000 (7 ngày) | -1 là không giới hạn |
| retention.bytes | -1 (không giới hạn) | Tính **cho mỗi partition** |

Bật cả hai thì segment vi phạm **một trong hai** là bị xoá. Broker kiểm định kỳ, mặc định mỗi 5 phút (log.retention.check.interval.ms). Cấu hình broker tương ứng theo giờ: log.retention.hours=168.

## Xoá theo segment
Tuổi của segment tính theo **timestamp lớn nhất** bên trong. Một record cũ nằm chung segment với record mới sẽ còn đó tới khi cả segment hết hạn. Vì thế retention là "giữ **ít nhất** chừng này", không phải xoá đúng từng giây.

## Ví dụ số
Topic 12 partition, RF=3, retention.bytes = 10 GiB.

- Mỗi partition giữ khoảng 10 GiB (cộng phần dư cỡ một segment).
- Toàn topic: 12 × 10 = 120 GiB dữ liệu.
- Trên đĩa: 120 × 3 = **360 GiB**.

## Đổi cho một topic
~~~bash
bin/kafka-configs.sh --bootstrap-server localhost:9092 --alter --entity-type topics --entity-name orders --add-config retention.ms=86400000,segment.ms=3600000
~~~

## Retention và consumer chậm
Consumer lag quá lâu, dữ liệu bị xoá trước khi đọc. Offset đã lưu không còn hợp lệ, consumer áp dụng auto.offset.reset: latest sẽ **bỏ qua** dữ liệu còn lại, earliest đọc từ record cũ nhất còn giữ.

## Chọn thời gian giữ
Hỏi: consumer chậm nhất hoặc đợt bảo trì dài nhất kéo dài bao lâu, và khi sửa lỗi cần đọc lại bao xa? Retention phải dài hơn cả hai. Hệ thống ghi 20 GB/ngày, cần đọc lại tối đa 3 ngày: chọn 7 ngày cho dư, tốn khoảng 140 GB mỗi bản sao, 420 GB với RF=3.

retention.ms và retention.bytes là cấu hình **topic**, nên mỗi luồng dữ liệu có thể giữ một kiểu khác nhau trên cùng cluster.

## Mẹo đề thi
"Giữ dữ liệu 1 giờ nhưng vẫn thấy dữ liệu vài ngày trước" trên topic ít tải → segment chưa roll hoặc chưa hết hạn cả segment; giảm segment.ms.

## Bẫy thường gặp
- Hiểu retention.bytes là giới hạn cho cả topic.
- Nghĩ consumer đã đọc thì dữ liệu được xoá sớm hơn.
`,
      focus: ['seg-old', 'consumer'],
      adds: ['consumer'],
      flows: [
        { label: 'Consumer đọc dữ liệu còn trong hạn', path: ['seg-old', 'leader', 'consumer'], ok: true, note: 'Đọc segment cũ hay mới đều qua broker.' },
        { label: 'Offset đã bị retention xoá', path: ['consumer', 'leader'], ok: false, note: 'Broker báo offset ngoài phạm vi; consumer reset theo auto.offset.reset.' },
      ],
    },
    {
      id: 'compaction',
      title: '3. Log compaction và tombstone',
      body: `
## Ý tưởng
Với **cleanup.policy=compact**, Kafka đảm bảo giữ lại **ít nhất giá trị cuối cùng** của mỗi key. Hợp cho dữ liệu "trạng thái hiện tại": hồ sơ khách hàng, bảng giá, changelog của state store, __consumer_offsets.

## Trước và sau
| Offset | 0 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
| Trước | A=1 | B=5 | A=2 | C=9 | A=3 |
| Sau | | B=5 | | C=9 | A=3 |

Offset giữ nguyên (1, 3, 4) và thứ tự không bị đảo.

## Tombstone
Record có key và **value = null** là lệnh xoá key đó.

~~~java
producer.send(new ProducerRecord<>("customer-profile", "c42", null));
~~~

Tombstone được giữ thêm **delete.retention.ms** (mặc định 24 giờ) để consumer kịp thấy lệnh xoá, rồi mới bị dọn. Consumer đọc từ đầu mà mất quá thời gian này có thể không thấy tombstone.

## Head và tail
- **Head**: phần chưa compact, giống log thường.
- **Tail**: phần đã compact.
- **Active segment không bao giờ được compact.**

## Khi nào cleaner chạy
| Cấu hình | Mặc định | Tác dụng |
|---|---|---|
| min.cleanable.dirty.ratio | 0.5 | Tỉ lệ phần "bẩn" để đáng dọn |
| min.compaction.lag.ms | 0 | Thời gian tối thiểu record chưa bị compact |
| max.compaction.lag.ms | gần như vô hạn | Ép compact sau tối đa chừng này |

## Lưu ý thiết kế
- Record phải có **key**.
- Compaction **không** đảm bảo tại mọi thời điểm mỗi key chỉ còn một bản; consumer vẫn có thể thấy nhiều giá trị cũ.

## Compact kết hợp delete
**cleanup.policy=compact,delete** hợp khi chỉ quan tâm giá trị mới nhất **và** key quá cũ có thể bỏ, ví dụ phiên đăng nhập: giữ trạng thái cuối của mỗi session, nhưng session hơn 7 ngày thì xoá hẳn.

~~~bash
bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic customer-profile --partitions 6 --replication-factor 3 --config cleanup.policy=compact
~~~

Nếu gửi record không key vào topic chỉ có compact, broker từ chối ghi.

## Mẹo đề thi
- "Consumer mới cần dựng lại trạng thái hiện tại của mọi khách hàng" → topic compact, đọc từ earliest.
- "Xoá dữ liệu của một người dùng trên topic compact" → gửi tombstone.

## Bẫy thường gặp
- Gửi value là chuỗi rỗng và tưởng đó là tombstone: phải là null.
- Dùng compaction để khử message trùng ngay lập tức.
`,
      focus: ['cleaner', 'seg-old', 'seg-active'],
      adds: ['cleaner'],
      flows: [
        { label: 'Cleaner dọn segment đã đóng', path: ['seg-old', 'cleaner', 'seg-old'], ok: true, note: 'Ghi ra segment mới, giữ giá trị cuối của mỗi key.' },
        { label: 'Cleaner chạm active segment', path: ['cleaner', 'seg-active'], ok: false, note: 'Active segment không được compact.' },
      ],
    },
    {
      id: 'tiered-storage',
      title: '4. Tiered storage',
      body: `
## Vấn đề
Muốn giữ dữ liệu 90 ngày thì đĩa broker phình to, mở rộng cluster chỉ vì dung lượng, và chuyển replica mất rất lâu.

## Cách giải
**Tiered storage** chia hai tầng: segment mới ở đĩa broker (local), segment cũ được sao lên **remote storage**. Consumer đọc dữ liệu cũ vẫn qua broker, không cần đổi code.

## Bật
~~~properties
# broker
remote.log.storage.system.enable=true
remote.log.storage.manager.class.name=com.example.MyRemoteStorageManager
remote.log.storage.manager.class.path=/opt/kafka/plugins/rsm/*
remote.log.metadata.manager.listener.name=PLAINTEXT
~~~

~~~properties
# topic
remote.storage.enable=true
local.retention.ms=86400000
retention.ms=7776000000
~~~

Kafka **không** kèm sẵn RemoteStorageManager cho production; bạn phải cài plugin.

## Hai loại retention
| Cấu hình | Điều khiển |
|---|---|
| local.retention.ms / bytes | Giữ bao lâu trên đĩa broker (-2: dùng giá trị retention.*) |
| retention.ms / bytes | Tổng thời gian giữ, gồm cả remote |

Segment local chỉ được xoá **sau khi đã tải lên** remote.

## Ví dụ số
Ghi 50 GB/ngày, giữ 90 ngày, RF=3.

| | Đĩa broker |
|---|---|
| Không tiered | 50 × 90 × 3 = 13.500 GB |
| Local 1 ngày | khoảng 50 × 1 × 3 = 150 GB, cộng remote 4.500 GB |

## Giới hạn
- **Không hỗ trợ topic compact.**
- Muốn tắt ở broker phải tắt trên mọi topic trước.
- Admin client thao tác tính năng này cần từ 3.0.

## Ai thấy thay đổi gì
| Thành phần | Thay đổi khi bật tiered |
|---|---|
| Producer | Không |
| Consumer | Không đổi code; đọc dữ liệu rất cũ có độ trễ cao hơn |
| Broker | Cần plugin và đủ băng thông tới kho ngoài |
| Vận hành | Thêm một hệ thống phải giám sát và phân quyền |

Chuyển partition sang broker khác cũng nhẹ hơn, vì phần lớn dữ liệu đã nằm ở remote và không phải chép lại.

## Mẹo đề thi
- "Giữ lịch sử dài, không muốn thêm broker chỉ vì đĩa" → tiered storage.
- "Topic compact + tiered" → không được.

## Bẫy thường gặp
- Đặt local.retention.ms lớn hơn retention.ms.
- Nghĩ đọc dữ liệu cũ từ remote nhanh như đọc page cache.
`,
      focus: ['seg-old', 'remote'],
      adds: ['remote'],
      flows: [
        { label: 'Tải segment đã đóng lên remote', path: ['seg-old', 'remote'], ok: true, note: 'Sau đó bản local được xoá theo local.retention.' },
        { label: 'Đọc lịch sử cũ', path: ['remote', 'leader', 'consumer'], ok: true, note: 'Broker lấy từ remote và trả cho consumer.' },
        { label: 'Active segment chưa được tải lên', path: ['seg-active', 'remote'], ok: false, note: 'Chỉ segment đã roll mới được sao lên.' },
      ],
    },
    {
      id: 'isr',
      title: '5. ISR và high watermark',
      body: `
## In-sync nghĩa là gì
Một replica được coi là in-sync khi:
1. Broker giữ **phiên hoạt động với controller**.
2. Follower **bắt kịp** leader: trong **replica.lag.time.max.ms** (mặc định **30 giây**) có gửi fetch và đã đuổi tới cuối log của leader.

Không đạt thì bị loại khỏi ISR; đuổi kịp lại thì được thêm vào. Tiêu chí là **thời gian**, không phải số message.

## Committed và high watermark
Record **committed** khi mọi replica trong ISR đã có nó. **High watermark** là ranh giới dữ liệu committed. Consumer **chỉ đọc được record committed**, dù producer dùng acks nào.

Ngoài ra, khi ISR nhỏ hơn min.insync.replicas, high watermark không tiến lên.

## Ví dụ
| Replica | Log end offset |
|---|---|
| Leader | 120 |
| Follower Broker 2 | 118 |
| Follower Broker 3 | 115 |

Cả ba trong ISR → high watermark 115: consumer đọc tới offset 114. Nếu Broker 3 bị loại khỏi ISR → mốc tiến lên 118.

## Đọc từ follower
Mặc định consumer đọc từ leader. Để đọc replica cùng AZ, giảm phí mạng:

~~~properties
# broker
broker.rack=az-a
replica.selector.class=org.apache.kafka.common.replica.RackAwareReplicaSelector

# consumer
client.rack=az-a
~~~

Ghi vẫn luôn vào leader.

## Theo dõi
~~~bash
bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --under-replicated-partitions
~~~

## Vì sao consumer không được đọc sớm hơn
Giả sử consumer được đọc record 117 mà chỉ leader và Broker 2 có. Leader chết và Broker 3 (mới tới 114) được bầu: record 117 biến mất, trong khi consumer đã xử lý nó, ví dụ đã gửi email. High watermark ngăn tình huống đó: cái gì consumer đã thấy thì vẫn còn sau khi đổi leader trong ISR.

Vì thế một follower chậm (nhưng chưa bị loại) làm tăng độ trễ từ lúc ghi tới lúc consumer thấy record, ngay cả khi producer dùng acks=1.

## Mẹo đề thi
- ISR co giãn liên tục → follower chậm, mạng hoặc đĩa có vấn đề, hoặc GC pause dài.
- "Consumer không thấy record vừa ghi" → record chưa vượt high watermark.

## Bẫy thường gặp
- Nghĩ follower chậm vài message là bị loại ngay.
- Nghĩ ISR luôn bằng danh sách replica.
`,
      focus: ['leader', 'f2', 'f3', 'isr', 'consumer'],
      adds: ['f2', 'f3', 'isr', 'monitor'],
      flows: [
        { label: 'Record committed rồi mới đọc được', path: ['producer', 'leader', 'f2', 'isr', 'consumer'], ok: true, note: 'Mọi replica trong ISR đã có record.' },
        { label: 'Record chưa nhân bản đủ', path: ['producer', 'leader', 'isr'], ok: false, note: 'Chưa vượt high watermark nên consumer chưa thấy.' },
      ],
    },
    {
      id: 'leader-election',
      title: '6. Bầu leader, unclean election và preferred leader',
      body: `
## Khi leader chết
Controller phát hiện broker mất, chọn **một replica trong ISR** làm leader mới và ghi vào metadata. Client nhận lỗi tạm thời, làm mới metadata rồi nối tới leader mới. Vì leader mới đã có mọi record committed, không mất dữ liệu đã committed.

## Khi không còn replica in-sync
Có hai lựa chọn:

| Lựa chọn | Được | Mất |
|---|---|---|
| Chờ replica trong ISR quay lại | Nhất quán | Partition **ngừng** đến lúc đó |
| Lấy replica ngoài ISR quay lại đầu tiên | Sẵn sàng | Có thể **mất dữ liệu** |

Lựa chọn thứ hai là **unclean.leader.election.enable=true**. Mặc định **false**. Đặt được theo topic.

## Ví dụ số
Leader có tới offset 1.000 đã committed rồi chết. Replica ngoài ISR mới tới 900. Bầu unclean: nó làm leader, offset 900-999 mất; record mới được ghi từ 900. Broker cũ quay lại phải cắt bỏ phần lệch để theo leader mới.

| Topic | Nên chọn |
|---|---|
| Giao dịch thanh toán | false |
| Log clickstream chấp nhận mất vài giây | cân nhắc true |

## Preferred leader
Broker đứng **đầu** danh sách replica là preferred leader. Sau khi broker restart, leader có thể dồn về vài broker. Kafka tự cân lại khi **auto.leader.rebalance.enable=true** (mặc định; kiểm mỗi 300 giây). Làm tay:

~~~bash
bin/kafka-leader-election.sh --bootstrap-server localhost:9092 --election-type preferred --all-topic-partitions
~~~

## Tắt broker chủ động
Với **controlled.shutdown.enable=true**, leader được chuyển đi trước khi broker dừng, giảm thời gian gián đoạn.

## Ứng dụng thấy gì khi đổi leader
Producer nhận lỗi retriable và tự gửi lại; consumer tạm không có dữ liệu mới từ partition đó rồi đọc tiếp. Với cấu hình mặc định, ứng dụng thường chỉ thấy một nhịp latency tăng. Vì vậy đừng đặt timeout của ứng dụng ngắn hơn thời gian một lần failover, nếu không sự cố nhỏ sẽ biến thành lỗi trả về người dùng.

## Mẹo đề thi
- "Ưu tiên availability hơn durability" → unclean election true.
- "Sau rolling restart, một broker quá tải" → preferred leader election.

## Bẫy thường gặp
- Nghĩ unclean election chỉ làm chậm. Nó **xoá mất** record đã committed.
- Nghĩ broker quay lại là tự làm leader ngay.
`,
      focus: ['controller', 'leader', 'f2', 'f3'],
      adds: ['controller'],
      flows: [
        { label: 'Controller bầu follower trong ISR', path: ['controller', 'isr', 'f2'], ok: true, note: 'Chỉ thành viên ISR được chọn theo mặc định.' },
        { label: 'Replica lạc hậu xin làm leader', path: ['f3', 'controller'], ok: false, note: 'Ngoài ISR và unclean election đang tắt.' },
      ],
    },
    {
      id: 'acks-min-isr',
      title: '7. acks và min.insync.replicas',
      body: `
## acks ở producer
| acks | Leader trả lời khi | Mất dữ liệu khi |
|---|---|---|
| 0 | Không chờ trả lời; offset trả về luôn là -1 | Lỗi mạng, leader chết, gần như mọi sự cố |
| 1 | Leader ghi xong log của mình | Leader chết trước khi follower kịp chép |
| all (mặc định, = -1) | **Mọi** replica đang trong ISR đã có record | Mất hết replica in-sync |

## min.insync.replicas (topic hoặc broker)
Số replica in-sync **tối thiểu, tính cả leader**, để ghi với acks=all thành công. Mặc định **1**. Nếu ISR nhỏ hơn, producer nhận **NotEnoughReplicasException** (retriable) hoặc NotEnoughReplicasAfterAppendException.

acks=all **không** có nghĩa là chờ đúng min.insync.replicas bản: nó chờ **toàn bộ ISR** hiện tại. min.insync chỉ là mức sàn.

## Công thức quen thuộc
RF=3, min.insync.replicas=2, acks=all.

| Replica còn in-sync | Ghi (acks=all) | Đọc dữ liệu committed |
|---|---|---|
| 3 | Được | Được |
| 2 | Được | Được |
| 1 | **Bị từ chối** | Được |
| 0 | Không có leader | Không |

Chịu 1 broker hỏng mà vẫn ghi được, và mọi record đã xác nhận nằm trên ít nhất 2 broker.

## Tạo topic
~~~bash
bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic payments --partitions 6 --replication-factor 3 --config min.insync.replicas=2
~~~

## Chi phí
acks=all tăng latency vì chờ follower chậm nhất trong ISR. Batching giúp bù thông lượng.

## Đặt ở đâu
| Cấu hình | Mức |
|---|---|
| acks | Producer |
| min.insync.replicas | Topic, hoặc mặc định của cluster |
| replication factor | Lúc tạo topic |

Một topic quan trọng và một topic log có thể nằm chung cluster với min.insync.replicas khác nhau. Nhưng nếu producer không dùng acks=all thì ngưỡng cao đến đâu cũng không buộc producer đó chờ.

## Mẹo đề thi
- "Không được mất message, vẫn chịu một broker hỏng" → đúng bộ ba trên.
- min.insync.replicas **chỉ** ảnh hưởng việc từ chối ghi khi acks=all.

## Bẫy thường gặp
- RF=3 và min.insync.replicas=3: một broker restart là ngừng ghi.
- min.insync.replicas=2 nhưng producer để acks=1: không được bảo vệ như mong đợi.
`,
      focus: ['producer', 'leader', 'isr', 'f2', 'f3'],
      adds: [],
      flows: [
        { label: 'acks=all với ISR đủ', path: ['producer', 'leader', 'f2', 'isr', 'producer'], ok: true, note: 'Xác nhận sau khi ISR đã có record.' },
        { label: 'ISR chỉ còn leader, min=2', path: ['producer', 'leader', 'isr'], ok: false, note: 'Ghi bị từ chối để không nhận record chỉ có một bản.' },
      ],
    },
    {
      id: 'elr',
      title: '8. Eligible Leader Replicas (ELR)',
      body: `
## Lỗ hổng của "chỉ bầu từ ISR"
ISR có thể co dần về một broker. Nếu broker cuối cùng đó hỏng đĩa hay chết đột ngột, các replica khác dù giữ đủ dữ liệu committed cũng không nằm trong ISR nữa.

## ELR là gì
**ELR** là danh sách replica **không còn trong ISR** nhưng vẫn **an toàn** để làm leader, do KRaft controller lưu cùng partition. Bật mặc định cho **cluster mới từ 4.1**; ở 4.0 phải bật bằng eligible.leader.replicas.version=1.

Điều làm cho ELR an toàn: khi ISR ít hơn min.insync.replicas thì **high watermark không tiến**, nên replica vừa rời ISR không thiếu record committed nào.

## Thứ tự chọn leader
1. ISR còn thành viên → chọn trong ISR.
2. ELR còn thành viên không bị fenced → chọn trong ELR.
3. Chọn leader cuối cùng đã biết nếu nó không bị fenced.

## Ví dụ: RF=3, min.insync.replicas=2
| Diễn biến | ISR | ELR |
|---|---|---|
| Bình thường | 1,2,3 | rỗng |
| Broker 3 chết | 1,2 | rỗng |
| Broker 2 chết | 1 | 2 |
| Broker 1 chết, Broker 2 quay lại | 2 làm leader | |

Ở bước ba, ISR dưới ngưỡng nên ghi acks=all bị từ chối và high watermark đứng yên. Vì thế Broker 2 vẫn đủ mọi record committed.

## Thay đổi về cấu hình khi bật ELR
- Cluster có min.insync.replicas ở mức **cluster**, không xoá được.
- Cấu hình min.insync.replicas riêng theo **broker** bị gỡ và không đặt được nữa.
- Đổi min.insync.replicas (cluster hoặc topic) làm **xoá trạng thái ELR** tương ứng.

## Tác động tới acks=1
Producer acks=1 vẫn nhận thành công khi ISR dưới ngưỡng, nhưng consumer **chưa thấy** record cho tới khi ISR đủ lại.

## Kiểm trạng thái
~~~bash
bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic payments
~~~

Với cluster bật ELR, kết quả describe có thêm thông tin replica đủ điều kiện bên cạnh Isr. Khi Isr ngắn hơn min.insync.replicas mà danh sách đó có broker, bạn biết vẫn còn ứng viên an toàn nếu broker cuối cùng hỏng.

## Đặt trong bức tranh chung
ELR không đổi cách viết producer hay consumer. Nó là cải tiến phía controller, giảm số tình huống buộc phải chọn giữa dừng partition và mất dữ liệu.

## Mẹo đề thi
ELR không thay cho unclean election: nó chỉ mở rộng tập ứng viên **an toàn**.

## Bẫy thường gặp
- Nghĩ ELR cho phép ghi khi ISR dưới ngưỡng.
- Nghĩ ELR là bản sao thứ tư của dữ liệu.
`,
      focus: ['isr', 'elr', 'controller', 'f2'],
      adds: ['elr'],
      flows: [
        { label: 'Leader mới lấy từ ELR', path: ['controller', 'elr', 'f2'], ok: true, note: 'Dùng khi ISR đã rỗng.' },
        { label: 'ELR không giúp ghi khi ISR thiếu', path: ['producer', 'leader', 'isr'], ok: false, note: 'Ngưỡng min.insync.replicas vẫn áp dụng.' },
      ],
    },
    {
      id: 'do-ben-tong-hop',
      title: '9. Thiết kế độ bền từ đầu đến cuối',
      body: `
## Chuỗi mắt xích
Record an toàn khi **mọi** mắt xích đúng:

| Mắt xích | Cấu hình |
|---|---|
| Producer chờ đủ xác nhận | acks=all |
| Không ghi trùng khi retry | enable.idempotence=true |
| Đủ bản sao | replication.factor=3 |
| Ngưỡng ghi | min.insync.replicas=2 |
| Không bầu replica lạc hậu | unclean.leader.election.enable=false |
| Replica tách nhau | broker.rack theo AZ |
| Ứng dụng biết lỗi | xử lý exception trong callback |
| Consumer không bỏ sót | commit offset **sau** khi xử lý xong |

## Đánh đổi
| Mục tiêu | Chỉnh | Giá phải trả |
|---|---|---|
| Latency thấp nhất | acks=0 hoặc 1 | Có thể mất dữ liệu |
| Luôn ghi được | min.insync.replicas=1 | Có lúc chỉ một bản |
| Bền tối đa | RF cao, min cao | Đĩa, mạng, latency |

## Ví dụ: 3 AZ
Broker rải 3 AZ, broker.rack đúng AZ, RF=3, min=2. Mất một AZ: còn 2 replica in-sync, vẫn ghi và đọc. Mất hai AZ: còn 1, **ngừng ghi** với acks=all (dữ liệu đã xác nhận không mất). Lưu ý controller quorum cũng cần đa số còn sống, nên rải controller qua 3 AZ.

## Ba chỉ số phải cảnh báo
| Trạng thái | Ý nghĩa | Lệnh describe |
|---|---|---|
| Under-replicated | ISR ít hơn số replica | --under-replicated-partitions |
| Under min ISR | acks=all đang bị từ chối | --under-min-isr-partitions |
| Unavailable | Không có leader | --unavailable-partitions |

## Retention không phải backup
Replication chống hỏng máy, không chống xoá nhầm topic hay producer ghi dữ liệu sai: lỗi được sao chép y nguyên. Cần thì sao sang cluster khác (MirrorMaker 2) hoặc kho ngoài.

## Phía consumer
Ghi bền chưa đủ nếu consumer commit offset **trước** khi xử lý rồi crash: record vẫn nằm trong Kafka nhưng group sẽ không đọc lại. Với xử lý quan trọng, tắt enable.auto.commit hoặc bảo đảm xử lý xong mới commit, và chấp nhận khả năng xử lý lặp (at-least-once).

## Mẹo đề thi
Đọc kỹ đề muốn **không mất dữ liệu** hay **luôn sẵn sàng**; hai đáp án thường khác nhau ở min.insync.replicas và unclean election.

## Bẫy thường gặp
- Sửa một mắt xích và coi như xong, ví dụ acks=all trên topic RF=1.
`,
      focus: ['producer', 'leader', 'f2', 'f3', 'consumer', 'monitor'],
      adds: [],
      flows: [
        { label: 'Đường đi an toàn', path: ['producer', 'leader', 'f2', 'isr', 'consumer'], ok: true, note: 'Ghi đủ bản rồi mới đọc.' },
        { label: 'Cảnh báo ISR thiếu', path: ['isr', 'monitor'], ok: true, note: 'Under min ISR cần xử lý ngay.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'isr-co-dan',
      title: 'ISR co dần: RF=3, min.insync.replicas=2',
      question: 'Hai follower lần lượt hỏng. Lúc nào producer acks=all bắt đầu lỗi?',
      steps: [
        {
          label: 'Mất Broker 3',
          failed: ['f3'],
          flows: [{ label: 'Ghi acks=all', path: ['producer', 'leader', 'f2', 'isr'], ok: true, note: 'ISR còn 2, đạt ngưỡng.' }],
          explanation: 'Partition under-replicated nhưng vẫn ghi đọc bình thường.',
        },
        {
          label: 'Mất thêm Broker 2',
          failed: ['f3', 'f2'],
          flows: [
            { label: 'Ghi acks=all', path: ['producer', 'leader', 'isr'], ok: false, note: 'ISR còn 1: NotEnoughReplicas.' },
            { label: 'Đọc dữ liệu đã committed', path: ['leader', 'consumer'], ok: true, note: 'Đọc vẫn chạy.' },
          ],
          explanation: 'Producer retry tới khi hết delivery.timeout.ms. Đây là hành vi mong muốn: từ chối thay vì nhận record chỉ có một bản.',
        },
        {
          label: 'Broker 2 quay lại và đuổi kịp',
          failed: ['f3'],
          flows: [{ label: 'Ghi trở lại', path: ['producer', 'leader', 'f2', 'isr', 'producer'], ok: true, note: 'ISR đủ 2.' }],
          explanation: 'Không cần thao tác tay; follower vào lại ISR khi đã bắt kịp.',
        },
      ],
    },
    {
      id: 'unclean',
      title: 'Không còn replica in-sync',
      question: 'Leader chết trong lúc hai follower đã rơi khỏi ISR từ lâu. Chọn chờ hay chọn mất dữ liệu?',
      steps: [
        {
          label: 'unclean election = false',
          failed: ['leader', 'seg-old', 'seg-active'],
          flows: [{ label: 'Ghi vào partition', path: ['producer', 'f2', 'controller'], ok: false, note: 'Controller không chọn replica lạc hậu.' }],
          explanation: 'Partition offline tới khi replica đủ điều kiện quay lại. Dữ liệu committed được giữ.',
        },
        {
          label: 'unclean election = true',
          failed: ['leader', 'seg-old', 'seg-active'],
          flows: [{ label: 'Ghi vào leader mới', path: ['producer', 'f2', 'consumer'], ok: true, note: 'Chạy lại ngay, nhưng phần record thiếu đã mất.' }],
          explanation: 'Đổi durability lấy availability. Consumer có thể thấy offset lùi lại và dữ liệu khác trước.',
        },
      ],
    },
    {
      id: 'retention-lag',
      title: 'Consumer dừng lâu hơn retention',
      question: 'Consumer bảo trì 10 ngày, topic giữ 7 ngày. Khi bật lại thì sao?',
      steps: [
        {
          label: 'Consumer chạy đều',
          failed: [],
          flows: [{ label: 'Đọc sát cuối log', path: ['leader', 'consumer'], ok: true, note: 'Lag nhỏ.' }],
          explanation: 'Committed offset nằm trong phạm vi dữ liệu còn giữ.',
        },
        {
          label: 'Segment chứa offset đã bị xoá',
          failed: ['seg-old'],
          flows: [{ label: 'Đọc từ offset cũ', path: ['consumer', 'leader'], ok: false, note: 'Offset ngoài phạm vi.' }],
          explanation: 'Consumer reset theo auto.offset.reset. Với latest mặc định, cả phần còn giữ cũng bị bỏ qua. Cần theo dõi lag và đặt retention dài hơn thời gian dừng tối đa dự kiến.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'storage-q1',
      domain: 1,
      stem: 'Topic thanh toán phải không mất record đã được xác nhận và vẫn ghi được khi một broker hỏng. Cấu hình nào đúng?',
      options: [
        'RF=3, min.insync.replicas=3, producer đặt acks=all',
        'RF=3, min.insync.replicas=2, producer đặt acks=all',
        'RF=3, min.insync.replicas=2, producer đặt acks=1 để giảm latency',
        'RF=2, min.insync.replicas=2, producer đặt acks=all',
      ],
      answer: [1],
      why: [
        'Một broker hỏng là ISR còn 2, dưới ngưỡng 3, ngừng ghi.',
        'Đúng: còn 2 bản vẫn ghi được, mỗi record xác nhận có ít nhất 2 bản.',
        'acks=1 xác nhận khi mới có một bản.',
        'Mất một broker là còn 1 replica, không ghi được.',
      ],
    },
    {
      id: 'storage-q2',
      domain: 2,
      stem: 'RF=3, min.insync.replicas=2, acks=all. Cả ba replica đang in-sync. Producer nhận xác nhận khi nào?',
      options: [
        'Ngay khi leader và một follower bất kỳ đã ghi record',
        'Khi cả ba replica trong ISR đã có record',
        'Khi leader đã ghi và flush record xuống đĩa vật lý',
        'Khi consumer đầu tiên đã đọc được record đó',
      ],
      answer: [1],
      why: [
        'min.insync là mức sàn, không phải số ack cần chờ.',
        'Đúng: acks=all chờ toàn bộ ISR hiện tại.',
        'Xác nhận không đợi fsync.',
        'Producer không biết gì về consumer.',
      ],
    },
    {
      id: 'storage-q3',
      domain: 1,
      stem: 'Cần một topic để service mới khởi động dựng lại được hồ sơ hiện tại của mọi khách hàng, không cần lịch sử thay đổi. Chọn cấu hình nào?',
      options: [
        'cleanup.policy=delete với retention.ms=-1, không dùng key',
        'cleanup.policy=compact, key là customerId',
        'cleanup.policy=delete với retention.bytes rất lớn cho mỗi partition',
        'cleanup.policy=compact với tiered storage để giữ rẻ hơn',
      ],
      answer: [1],
      why: [
        'Giữ cả lịch sử, tốn dung lượng và không có key để biết giá trị mới nhất theo khách.',
        'Đúng: compaction giữ giá trị cuối của mỗi key.',
        'Dữ liệu cũ vẫn bị xoá khi vượt dung lượng, có thể mất khách ít cập nhật.',
        'Tiered storage không hỗ trợ topic compact.',
      ],
    },
    {
      id: 'storage-q4',
      domain: 2,
      stem: 'Trên topic compact, cần xoá dữ liệu của khách c42. Làm gì?',
      options: [
        'Gửi record key c42 với value là null',
        'Gửi record key c42 với value là chuỗi rỗng',
        'Đặt retention.ms rất nhỏ để Kafka bỏ riêng key c42',
        'Gửi record không key có header đánh dấu cần xoá c42',
      ],
      answer: [0],
      why: [
        'Đúng: đó là tombstone.',
        'Chuỗi rỗng là một giá trị bình thường, sẽ được giữ.',
        'Retention áp dụng theo segment, không theo key.',
        'Compaction không đọc header.',
      ],
    },
    {
      id: 'storage-q5',
      domain: 3,
      stem: 'Topic ít tải đặt retention.ms = 1 giờ, segment dùng mặc định, nhưng record từ hôm qua vẫn đọc được. Giải thích hợp lý nhất?',
      options: [
        'retention.ms chỉ có tác dụng khi cleanup.policy có compact',
        'Consumer đã commit offset nên broker giữ lại dữ liệu cho group đó',
        'Retention xoá theo segment, segment đang ghi chưa roll nên record cũ còn đó',
        'Follower chưa xác nhận đã xoá nên leader không được phép xoá',
      ],
      answer: [2],
      why: [
        'retention.ms thuộc chính sách delete.',
        'Offset của group không giữ dữ liệu.',
        'Đúng: segment.ms mặc định 7 ngày; giảm nó để dữ liệu được dọn sớm.',
        'Không có bước xác nhận như vậy.',
      ],
    },
    {
      id: 'storage-q6',
      domain: 3,
      stem: 'retention.bytes=1 GiB, topic có 20 partition, RF=3. Đĩa toàn cluster cần khoảng bao nhiêu cho dữ liệu topic này?',
      options: ['1 GiB', '3 GiB', '20 GiB', '60 GiB'],
      answer: [3],
      why: [
        'retention.bytes không phải giới hạn toàn topic.',
        'Đó là cho một partition với 3 replica.',
        'Chưa nhân replication factor.',
        'Đúng: 1 × 20 × 3, chưa kể phần dư segment và index.',
      ],
    },
    {
      id: 'storage-q7',
      domain: 2,
      stem: 'Follower bị loại khỏi ISR dựa trên tiêu chí nào?',
      options: [
        'Chậm hơn leader một số message cố định',
        'Không bắt kịp leader trong replica.lag.time.max.ms',
        'Không phản hồi heartbeat của consumer group coordinator',
        'Dùng nhiều đĩa hơn leader quá một tỉ lệ cho phép',
      ],
      answer: [1],
      why: [
        'Kafka dùng thời gian, không dùng số message.',
        'Đúng: mặc định 30 giây.',
        'Coordinator quản lý consumer, không quản lý replica.',
        'Không có tiêu chí này.',
      ],
    },
    {
      id: 'storage-q8',
      domain: 1,
      stem: 'Yêu cầu: giữ event 1 năm cho kiểm toán, đĩa broker hạn chế, consumer thời gian thực chỉ đọc dữ liệu trong ngày. Chọn gì?',
      options: [
        'Tăng RF lên 5 để phân tán dữ liệu qua nhiều broker hơn',
        'Bật tiered storage, local.retention.ms 1 ngày, retention.ms 1 năm',
        'Chuyển topic sang compact để dung lượng không tăng theo thời gian',
        'Đặt retention.bytes nhỏ và cho consumer tự lưu lại lịch sử',
      ],
      answer: [1],
      why: [
        'RF cao tốn thêm đĩa.',
        'Đúng: phần lớn dữ liệu nằm ở remote.',
        'Compaction bỏ lịch sử, kiểm toán không đáp ứng.',
        'Kafka không còn giữ 1 năm, trách nhiệm bị đẩy sang consumer.',
      ],
    },
    {
      id: 'storage-q9',
      domain: 3,
      stem: 'Đội vận hành muốn cảnh báo đúng lúc producer acks=all bắt đầu bị từ chối. Theo dõi điều gì?',
      options: [
        'Partition under min ISR',
        'Số segment trên mỗi partition tăng cao',
        'Consumer lag của các group đang đọc topic',
        'Số leader trên mỗi broker lệch nhau',
      ],
      answer: [0],
      why: [
        'Đúng: ISR dưới min.insync.replicas thì ghi bị từ chối.',
        'Không liên quan tới việc từ chối ghi.',
        'Lag phản ánh phía đọc.',
        'Đó là mất cân bằng tải.',
      ],
    },
    {
      id: 'storage-q10',
      domain: 1,
      stem: 'Hệ thống thu thập clickstream ưu tiên tiếp tục nhận dữ liệu, chấp nhận mất một phần khi sự cố nặng. Thiết lập nào phản ánh đúng ưu tiên đó?',
      options: [
        'unclean.leader.election.enable=true cho topic đó',
        'min.insync.replicas bằng replication factor của topic',
        'cleanup.policy=compact để giữ giá trị mới nhất',
        'replica.lag.time.max.ms thật lớn để ISR không co lại',
      ],
      answer: [0],
      why: [
        'Đúng: replica lạc hậu được làm leader để partition sống lại.',
        'Làm ghi dễ bị từ chối hơn.',
        'Không liên quan tới availability.',
        'Làm acks=all kẹt lâu hơn khi follower chết.',
      ],
    },
    {
      id: 'storage-q11',
      domain: 2,
      stem: 'Chọn HAI phát biểu đúng về log compaction.',
      options: [
        'Offset của các record còn lại được đánh số lại liên tục',
        'Thứ tự tương đối của các record còn lại được giữ nguyên',
        'Active segment được compact trước tiên vì nhiều bản trùng nhất',
        'Tombstone được giữ một thời gian theo delete.retention.ms',
        'Consumer không bao giờ thấy hai giá trị của cùng một key',
      ],
      answer: [1, 3],
      why: [
        'Offset không đổi, có thể có khoảng trống.',
        'Đúng.',
        'Active segment không được compact.',
        'Đúng: mặc định 24 giờ.',
        'Phần chưa compact vẫn có nhiều giá trị.',
      ],
    },
    {
      id: 'storage-q12',
      domain: 3,
      stem: 'Chọn HAI phát biểu đúng về Eligible Leader Replicas trong Kafka 4.x.',
      options: [
        'Bật mặc định trên cluster mới từ 4.1',
        'Cho phép ghi acks=all thành công khi ISR dưới ngưỡng',
        'Gồm replica ngoài ISR nhưng vẫn an toàn để làm leader',
        'Là một bản sao phụ được tạo thêm ngoài replication factor',
        'Yêu cầu chạy kèm một ensemble ZooKeeper để lưu danh sách',
      ],
      answer: [0, 2],
      why: [
        'Đúng.',
        'Ngưỡng min.insync.replicas vẫn áp dụng.',
        'Đúng: controller có thể bầu chúng khi ISR rỗng.',
        'ELR không tạo thêm dữ liệu.',
        'Do KRaft controller lưu; Kafka 4.x không có ZooKeeper.',
      ],
    },
    {
      id: 'storage-q13',
      domain: 2,
      stem: 'Consumer chạy cùng AZ với một follower, muốn giảm traffic chéo AZ khi đọc. Cần gì?',
      options: [
        'Đặt acks=1 ở producer để follower nhận dữ liệu nhanh hơn',
        'Broker bật RackAwareReplicaSelector và consumer đặt client.rack',
        'Đặt partition.assignment.strategy để chọn replica gần nhất',
        'Tắt replication cho topic để chỉ còn một bản ở AZ đó',
      ],
      answer: [1],
      why: [
        'acks không quyết định consumer đọc ở đâu.',
        'Đúng: đó là follower fetching.',
        'Assignor chia partition cho consumer, không chọn replica.',
        'Mất dự phòng và các AZ khác vẫn đọc chéo.',
      ],
    },
  ],
};
