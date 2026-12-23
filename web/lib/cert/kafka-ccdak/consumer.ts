// Chặng consumer và consumer group của CCDAK. Đối chiếu kafka.apache.org/44 ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'consumer',
  title: 'Consumer và consumer group',
  summary: 'Poll loop, chia partition trong group, hai kiểu rebalance (classic và KIP-848), commit offset, lag và share group.',
  nodes: [
    { id: 'cluster', kind: 'group', label: 'Kafka cluster', at: [-4.5, 0], size: [7, 14], info: 'Cluster KRaft chứa các partition của topic orders.' },
    { id: 'cgroup', kind: 'group', label: 'Group billing', at: [4.5, 0], size: [6, 10], info: 'Các consumer có cùng \`group.id=billing\` chia nhau partition.' },
    { id: 'agroup', kind: 'group', label: 'Group analytics', at: [4.5, 7.5], size: [6, 3], info: 'Một group khác, có vị trí đọc hoàn toàn độc lập.' },
    { id: 'sgroup', kind: 'group', label: 'Share group', at: [4.5, -7.8], size: [6, 3], info: 'Share group (KIP-932): nhiều consumer cùng lấy record từ một partition.' },
    { id: 'producer', kind: 'function', label: 'Producer', at: [-9.2, -2], info: 'Ghi record vào topic orders.' },
    { id: 'p0', kind: 'queue', label: 'orders-P0', at: [-4, -4], info: 'Partition 0: log chỉ ghi nối đuôi, mỗi record có một offset.' },
    { id: 'p1', kind: 'queue', label: 'orders-P1', at: [-4, -1.5], info: 'Partition 1 của topic orders.' },
    { id: 'p2', kind: 'queue', label: 'orders-P2', at: [-4, 1], info: 'Partition 2 của topic orders.' },
    { id: 'p3', kind: 'queue', label: 'orders-P3', at: [-4, 3.5], info: 'Partition 3 của topic orders.' },
    { id: 'coord', kind: 'ec2', label: 'Group coordinator', at: [-2.5, 6], info: 'Một broker quản lý thành viên của group, nhận heartbeat và lệnh commit offset.' },
    { id: 'offsets', kind: 'db', label: '__consumer_offsets', at: [-6, 6], info: 'Topic nội bộ, compacted, lưu offset đã commit theo (group, topic, partition).' },
    { id: 'c1', kind: 'function', label: 'Consumer C1', at: [4, -3], info: 'Một \`KafkaConsumer\` chạy trên một thread.' },
    { id: 'c2', kind: 'function', label: 'Consumer C2', at: [4, 0], info: 'Thành viên thứ hai của group billing.' },
    { id: 'c3', kind: 'function', label: 'Consumer C3', at: [4, 3], info: 'Thành viên mới, thêm vào khi cần scale.' },
    { id: 'c4', kind: 'function', label: 'Consumer C4', at: [6.4, 3], info: 'Thành viên thứ tư của group billing.' },
    { id: 'db', kind: 'db', label: 'Database hóa đơn', at: [9.2, 0], info: 'Nơi consumer ghi kết quả xử lý.' },
    { id: 'lag', kind: 'monitor', label: 'Consumer lag', at: [9, -6], info: 'Khoảng cách giữa log end offset và vị trí consumer đã tới.' },
    { id: 'ana', kind: 'function', label: 'Consumer phân tích', at: [4.5, 7.5], info: 'Đọc cùng topic orders nhưng thuộc group khác.' },
    { id: 's1', kind: 'function', label: 'Share consumer S1', at: [3, -7.8], info: 'Dùng \`KafkaShareConsumer\`, xác nhận từng record.' },
    { id: 's2', kind: 'function', label: 'Share consumer S2', at: [6, -7.8], info: 'Đọc song song với S1, kể cả trên cùng partition.' },
  ],
  lessons: [
    {
      id: 'poll-loop',
      title: '1. Poll loop: consumer kéo dữ liệu',
      body: `
## Consumer chủ động kéo
Broker không đẩy record. Ứng dụng gọi \`poll()\` trong vòng lặp; consumer tự fetch từ leader của các partition được giao. Nhờ mô hình pull, consumer chậm chỉ bị tụt lại chứ không bị dồn ngập.

~~~java
var consumer = new KafkaConsumer<String, String>(props);
consumer.subscribe(List.of("orders"));
try {
  while (running) {
    var records = consumer.poll(Duration.ofMillis(500));
    for (var r : records) handle(r);
  }
} catch (WakeupException e) {
  // tắt máy chủ động
} finally {
  consumer.close();
}
~~~

## Ba điều phải nhớ
- \`KafkaConsumer\` **không thread-safe**. Hàm duy nhất gọi an toàn từ thread khác là \`wakeup()\`.
- \`poll()\` không chỉ lấy dữ liệu: nó còn giữ tư cách thành viên và chạy các callback rebalance.
- \`poll(long)\` kiểu cũ đã bị bỏ từ Kafka 4.0; dùng \`poll(Duration)\`.

## Position và committed offset
| Khái niệm | Ý nghĩa |
|---|---|
| Position | Offset của record **kế tiếp** sẽ được trả về |
| Committed offset | Vị trí đã lưu bền, dùng khi khởi động lại |

Offset có thể **nhảy cóc** (topic compacted, transaction), nên đừng giả định offset liền nhau.

## Chỉnh lượng dữ liệu mỗi lần
| Config | Mặc định | Tác dụng |
|---|---|---|
| \`max.poll.records\` | 500 | Số record tối đa mỗi \`poll()\` |
| \`fetch.min.bytes\` | 1 | Broker đợi đủ chừng này mới trả |
| \`fetch.max.wait.ms\` | 500 | Thời gian đợi tối đa |
| \`max.partition.fetch.bytes\` | 1 MiB | Trần mỗi partition mỗi fetch |
| \`fetch.max.bytes\` | 50 MiB | Trần mỗi fetch request |

Tăng \`fetch.min.bytes\` lên 100 KB: ít request hơn, throughput tốt hơn, đổi lại latency có thể tới 500 ms khi ít dữ liệu.

## Một vòng poll diễn ra thế nào
1. Nếu group đang đổi phân công, callback rebalance chạy.
2. Consumer trả record đã fetch sẵn trong bộ đệm.
3. Khi bộ đệm vơi, nó gửi fetch mới tới leader của các partition.
4. Với auto commit, offset được commit định kỳ.

Vì vậy đừng đặt việc nặng vô hạn giữa hai lần \`poll()\`: mọi thứ ở trên đều dừng theo. Timeout truyền vào \`poll()\` chỉ là thời gian chờ tối đa khi chưa có dữ liệu; có record thì hàm trả về ngay.

## Chạy nhiều consumer trong một process
Mỗi thread giữ một consumer riêng là mô hình đơn giản nhất. Một thread poll rồi chia cho worker pool cho song song cao hơn, nhưng bạn phải tự quản thứ tự và commit.

## Mẹo đề thi
- "Muốn throughput cao hơn, chấp nhận trễ" → tăng \`fetch.min.bytes\`.
- "Dừng consumer an toàn từ shutdown hook" → \`wakeup()\` rồi \`close()\`.

## Bẫy thường gặp
- Nghĩ \`max.poll.records\` làm giảm lượng byte fetch qua mạng. Nó chỉ chia nhỏ số record trả ra cho ứng dụng.
- Chia sẻ một consumer cho nhiều thread.
`,
      focus: ['producer', 'p0', 'c1'],
      adds: ['cluster', 'cgroup', 'producer', 'p0', 'p1', 'p2', 'p3', 'c1', 'db'],
      flows: [
        { label: 'Record đi từ producer tới consumer', path: ['producer', 'p0', 'c1', 'db'], ok: true, note: 'Consumer kéo từ leader của partition rồi ghi kết quả.' },
      ],
    },
    {
      id: 'consumer-group',
      title: '2. Consumer group: chia partition',
      body: `
## Quy tắc vàng
Trong một consumer group, **mỗi partition thuộc đúng một consumer** tại một thời điểm. Một consumer có thể giữ nhiều partition.

| Partition | Consumer trong group | Kết quả |
|---|---|---|
| 4 | 1 | Một consumer đọc cả 4 |
| 4 | 2 | Mỗi consumer 2 |
| 4 | 4 | Mỗi consumer 1 |
| 4 | 6 | 2 consumer **ngồi không** |

Vì vậy số partition là **trần song song** của một group.

## Nhiều group trên cùng topic
Mỗi group có committed offset riêng. Group billing và group analytics đều nhận **toàn bộ** record, không tranh nhau. Đây là pub/sub giữa các group, và chia việc (queue) bên trong một group.

~~~properties
group.id=billing
key.deserializer=org.apache.kafka.common.serialization.StringDeserializer
value.deserializer=org.apache.kafka.common.serialization.StringDeserializer
~~~

## subscribe và assign
| | \`subscribe()\` | \`assign()\` |
|---|---|---|
| Phân công | Group tự chia | Bạn chỉ định partition |
| Rebalance | Có | Không |
| Dùng khi | Ứng dụng scale ngang | Cần đọc đúng một partition cố định |

\`subscribe()\` yêu cầu \`group.id\`.

## Group coordinator
Mỗi group có một broker làm **coordinator**: theo dõi thành viên qua heartbeat và ghi offset đã commit vào \`__consumer_offsets\`.

## Ví dụ số
Topic cần xử lý 40.000 record/giây, mỗi consumer làm được 5.000. Cần tối thiểu **8 consumer**, nên topic phải có **ít nhất 8 partition**. Với 4 partition, thêm bao nhiêu consumer cũng kẹt ở khoảng 20.000.

## Coordinator được chọn ra sao
\`group.id\` được ánh xạ vào một partition của \`__consumer_offsets\`; broker đang là leader của partition đó làm coordinator. Broker này chết thì leader mới đảm nhận, consumer tự tìm lại.

## Đăng ký nhiều topic
\`subscribe()\` nhận một danh sách hoặc một pattern. Topic mới khớp pattern sẽ được phát hiện sau khi metadata được làm mới, và kéo theo rebalance.

| Muốn | Cách |
|---|---|
| Thêm song song cho billing | Thêm instance cùng group, tối đa bằng số partition |
| Thêm một nghiệp vụ mới đọc cùng dữ liệu | Group mới, đặt \`auto.offset.reset\` phù hợp |
| Một instance đọc mọi partition để làm cache | Group riêng cho từng instance, hoặc \`assign()\` |

Group mới không làm chậm group cũ, chỉ tăng tải đọc trên broker.

## Mẹo đề thi
- "Mỗi service phải nhận mọi sự kiện" → mỗi service một \`group.id\` riêng.
- "Các instance của một service chia việc" → cùng \`group.id\`.

## Bẫy thường gặp
- Đặt \`group.id\` ngẫu nhiên mỗi lần khởi động: mất vị trí đọc, áp dụng lại \`auto.offset.reset\`.
- Kỳ vọng thứ tự trên toàn topic. Kafka chỉ giữ thứ tự **trong một partition**.
`,
      focus: ['cgroup', 'c1', 'c2', 'p0', 'p2', 'coord'],
      adds: ['c2', 'coord', 'offsets', 'agroup', 'ana'],
      flows: [
        { label: 'C2 giữ partition 2', path: ['p2', 'c2', 'db'], ok: true, note: 'Partition này không đồng thời thuộc C1.' },
        { label: 'Group analytics đọc cùng dữ liệu', path: ['producer', 'p0', 'ana'], ok: true, note: 'Offset của analytics không ảnh hưởng billing.' },
      ],
    },
    {
      id: 'rebalance-classic',
      title: '3. Rebalance classic và assignment strategy',
      body: `
## Khi nào rebalance
Thành viên vào hoặc ra, bị coi là chết, hoặc số partition của topic đã subscribe thay đổi.

Với giao thức **classic** (vẫn là mặc định của client, \`group.protocol=classic\`), coordinator gom thành viên, một consumer được chọn làm group leader tính phân công theo assignor phía client.

## Eager và cooperative
| | Eager | Cooperative |
|---|---|---|
| Khi rebalance | Mọi consumer **nhả hết** partition | Chỉ nhả partition cần chuyển |
| Gián đoạn | Cả group dừng | Phần còn lại vẫn đọc |
| Số vòng | Một | Thường hai (nhả, rồi giao) |

## Assignor
| Assignor | Đặc điểm |
|---|---|
| \`RangeAssignor\` | Chia theo từng topic, giữ co-partitioning; nhiều topic dễ lệch |
| \`RoundRobinAssignor\` | Rải đều mọi partition |
| \`StickyAssignor\` | Đều và giữ tối đa phân công cũ, vẫn eager |
| \`CooperativeStickyAssignor\` | Sticky và **cooperative** |

Mặc định \`partition.assignment.strategy\` là [Range, CooperativeSticky]: Range được dùng, tức vẫn eager.

Ví dụ lệch của Range: 2 topic, mỗi topic 3 partition, 2 consumer. C1 nhận 4, C2 nhận 2.

## Nâng lên cooperative không downtime
1. Rolling restart với danh sách cooperative-sticky đứng trước range.
2. Rolling restart lần nữa, bỏ range.

## ConsumerRebalanceListener
~~~java
consumer.subscribe(List.of("orders"), new ConsumerRebalanceListener() {
  public void onPartitionsRevoked(Collection<TopicPartition> ps) {
    consumer.commitSync(processedOffsets);
  }
  public void onPartitionsAssigned(Collection<TopicPartition> ps) { }
});
~~~
- Eager: callback nhận **toàn bộ** phân công. Cooperative: chỉ phần bị lấy đi hoặc mới thêm.
- \`onPartitionsLost\`: partition đã bị mất không kịp nhả; thường không commit được nữa.
- Callback chạy bên trong \`poll()\`.

## Theo dõi một vòng eager
1. C3 gửi yêu cầu join; coordinator báo cho C1 và C2 qua heartbeat.
2. C1, C2 nhả toàn bộ partition và join lại.
3. Group leader tính phân công, gửi qua coordinator.
4. Mỗi thành viên nhận phần mình và đọc tiếp từ committed offset.

Từ bước 2 tới bước 4 không ai đọc. Với cooperative, C1 và C2 chỉ nhả đúng partition phải chuyển cho C3, phần còn lại vẫn chạy.

## Co-partitioning
Join hai topic trong consumer đòi partition cùng số hiệu rơi vào cùng instance. Cần hai topic cùng số partition, cùng cách chia key, và assignor kiểu Range giữ cặp đó đi chung.

## Mẹo đề thi
"Giảm stop-the-world khi scale" → CooperativeSticky (hoặc giao thức mới ở bài 5).

## Bẫy thường gặp
- Đổi thẳng từ Range sang chỉ CooperativeSticky trong một lần rolling restart.
- Quên commit trong \`onPartitionsRevoked\` khi commit thủ công: chủ mới xử lý lại.
`,
      focus: ['cgroup', 'c1', 'c2', 'c3', 'coord'],
      adds: ['c3'],
      flows: [
        { label: 'C3 xin vào group', path: ['c3', 'coord'], ok: true, note: 'Coordinator mở một vòng rebalance.' },
        { label: 'Partition 2 chuyển sang C3', path: ['p2', 'c3', 'db'], ok: true, note: 'C3 đọc tiếp từ offset đã commit.' },
        { label: 'C2 đọc tiếp partition đã nhả', path: ['p2', 'coord'], ok: false, note: 'Partition đã được giao cho thành viên khác.' },
      ],
    },
    {
      id: 'liveness',
      title: '4. Heartbeat, max.poll.interval.ms và static membership',
      body: `
## Hai đồng hồ khác nhau
| Config | Mặc định | Phát hiện gì |
|---|---|---|
| \`heartbeat.interval.ms\` | 3 giây | Nhịp gửi heartbeat từ thread nền |
| \`session.timeout.ms\` | 45 giây | Process chết, mất mạng |
| \`max.poll.interval.ms\` | 300 giây | Process còn sống nhưng **xử lý kẹt** |

Heartbeat chạy riêng, nên consumer treo trong business code vẫn gửi heartbeat. Chỉ \`max.poll.interval.ms\` bắt được trường hợp này.

## Triệu chứng kinh điển
Một batch 500 record, mỗi record gọi API mất 1 giây = 500 giây, vượt 300 giây. Consumer rời group, partition sang người khác, lệnh commit sau đó ném \`CommitFailedException\`, record bị xử lý lại.

Cách sửa:
| Cách | Ý nghĩa |
|---|---|
| Giảm \`max.poll.records\` (ví dụ 100) | 100 giây mỗi batch, an toàn |
| Tăng \`max.poll.interval.ms\` | Chấp nhận phát hiện kẹt chậm hơn |
| Xử lý ở thread khác + \`pause()\` | Vẫn gọi \`poll()\` đều, rồi \`resume()\` |

~~~java
consumer.pause(consumer.assignment());
var future = pool.submit(() -> process(records));
while (!future.isDone()) consumer.poll(Duration.ofMillis(100));
consumer.commitSync();
consumer.resume(consumer.paused());
~~~

Đoạn trên rút gọn; bản thật phải xử lý rebalance xảy ra giữa chừng.

## Static membership
~~~properties
group.instance.id=billing-pod-1
session.timeout.ms=120000
~~~
Instance restart và quay lại **trước khi hết session timeout** thì nhận lại đúng partition cũ, không rebalance. Mỗi \`group.instance.id\` chỉ được một instance dùng tại một thời điểm.

Đổi lại: instance chết thật thì partition của nó nằm im tới khi hết timeout.

## Rời group chủ động
\`close()\` cho consumer động rời group ngay, nên partition được giao lại mà không phải chờ. Process bị \`kill -9\` thì không có cơ hội đó: coordinator phải đợi hết session timeout. Vì vậy hãy gắn shutdown hook gọi \`wakeup()\`.

## Chọn session timeout
| Giá trị | Được | Mất |
|---|---|---|
| Ngắn | Phát hiện chết nhanh | Dễ loại nhầm khi GC pause hoặc mạng chập chờn |
| Dài | Ít rebalance giả | Partition nằm im lâu khi chết thật |

Giá trị consumer xin phải nằm trong khoảng broker cho phép (\`group.min.session.timeout.ms\` đến \`group.max.session.timeout.ms\`), nếu không sẽ bị từ chối khi join.

## Mẹo đề thi
- "Rebalance liên tục, log báo poll quá lâu" → giảm \`max.poll.records\` hoặc tăng \`max.poll.interval.ms\`.
- "Rolling deploy gây nhiều rebalance" → static membership.

## Bẫy thường gặp
- Tăng \`session.timeout.ms\` để chữa lỗi xử lý chậm: sai đồng hồ.
- Đặt heartbeat lớn hơn session timeout. Thường để không quá 1/3.
`,
      focus: ['c1', 'c2', 'coord'],
      adds: [],
      flows: [
        { label: 'Heartbeat đều đặn', path: ['c1', 'coord'], ok: true, note: 'Thread nền báo process còn sống.' },
        { label: 'Commit sau khi quá max.poll.interval', path: ['c2', 'coord'], ok: false, note: 'C2 đã bị loại khỏi group nên commit bị từ chối.' },
      ],
    },
    {
      id: 'kip-848',
      title: '5. Giao thức rebalance mới (KIP-848)',
      body: `
## Khác biệt cốt lõi
KIP-848 đạt GA từ Kafka 4.0 và **bật sẵn ở broker**, nhưng client vẫn mặc định classic. Muốn dùng phải khai:

~~~properties
group.protocol=consumer
group.remote.assignor=uniform
~~~

| | Classic | Consumer (KIP-848) |
|---|---|---|
| Ai tính phân công | Một consumer (group leader) | **Broker** (coordinator) |
| Đồng bộ cả group | Có vòng join/sync chung | Không có sync barrier chung, incremental hoàn toàn |
| Assignor | Phía client | \`uniform\` (mặc định) hoặc \`range\` ở server |
| Heartbeat, session timeout | Client đặt | **Broker** đặt |

## Những thứ không còn tác dụng phía client
Với \`group.protocol=consumer\`:
- \`partition.assignment.strategy\`
- \`session.timeout.ms\` → broker: \`group.consumer.session.timeout.ms\`
- \`heartbeat.interval.ms\` → broker: \`group.consumer.heartbeat.interval.ms\`
- \`enforceRebalance()\`

Assignor tự viết phía client không được hỗ trợ; muốn tùy biến thì viết assignor phía broker. Rack-aware chưa hỗ trợ đầy đủ.

## Regex phía server
~~~java
consumer.subscribe(new SubscriptionPattern("orders-.*"));
~~~
Biểu thức theo cú pháp **RE2J** và được broker đánh giá.

## Migration
| Kiểu | Cách làm |
|---|---|
| Offline | Tắt hết consumer (group rỗng), bật lại với \`consumer\` |
| Online | Rolling từng instance; group chuyển khi thành viên mới đầu tiên vào |
| Quay lui | Làm ngược lại; group về classic khi thành viên mới cuối cùng rời |

Online chỉ được khi assignor classic đang dùng không nhúng metadata riêng.

## Ví dụ
Group 50 consumer đang dùng Range. Thêm 1 consumer: với eager cả 50 dừng đọc; với KIP-848 chỉ các partition cần dời bị ảnh hưởng.

## Vì sao đỡ gián đoạn hơn
Ở classic, mọi thành viên phải cùng đi qua một vòng phối hợp, nên một thành viên chậm làm cả group chờ. Ở giao thức mới, mỗi consumer tự đối chiếu với phân công đích qua heartbeat: nhả phần thừa, nhận phần mới khi chủ cũ đã nhả.

## Chọn server assignor
| Assignor | Khi nào |
|---|---|
| \`uniform\` | Mặc định, muốn chia đều và ít xáo trộn |
| \`range\` | Cần giữ partition cùng số hiệu của nhiều topic trên một consumer |

Khi chuyển từ classic, Range tương ứng \`range\`; RoundRobin, Sticky và CooperativeSticky tương ứng \`uniform\`.

Callback \`ConsumerRebalanceListener\` vẫn dùng được, hành xử theo kiểu incremental.

## Mẹo đề thi
"Phân công tính ở broker, rebalance không dừng cả group" → \`group.protocol=consumer\`.

## Bẫy thường gặp
- Nghĩ nâng broker lên 4.x là client tự dùng giao thức mới.
- Giữ \`session.timeout.ms\` trong config client rồi tưởng nó vẫn có hiệu lực.
`,
      focus: ['coord', 'c1', 'c2', 'c3', 'c4'],
      adds: ['c4'],
      flows: [
        { label: 'C4 vào group, broker tính phân công', path: ['c4', 'coord', 'c4'], ok: true, note: 'Qua heartbeat, C4 nhận phần việc của mình.' },
        { label: 'C1 vẫn đọc trong lúc đó', path: ['p0', 'c1', 'db'], ok: true, note: 'Partition không phải dời thì không bị ngắt.' },
      ],
    },
    {
      id: 'offset-commit',
      title: '6. Commit offset và auto.offset.reset',
      body: `
## Commit cái gì
Committed offset là offset **kế tiếp cần đọc**: xử lý xong record 41 thì commit **42**.

## Auto commit và thủ công
| Cách | Đặc điểm |
|---|---|
| \`enable.auto.commit=true\` (mặc định), mỗi 5 giây | Đơn giản; phải xử lý hết batch trước lần \`poll()\` sau, nếu không có thể mất record |
| \`commitSync()\` | Chờ kết quả, tự retry lỗi tạm thời; chậm hơn |
| \`commitAsync()\` | Không chặn, **không retry**; nên có callback ghi log |

Mẫu hay dùng:

~~~java
try {
  while (running) {
    var records = consumer.poll(Duration.ofMillis(500));
    process(records);
    consumer.commitAsync();
  }
  consumer.commitSync(); // chỉ khi vòng lặp dừng bình thường
} finally {
  consumer.close();
}
~~~

Đừng gọi \`commitSync()\` không tham số trong \`finally\`: nếu \`process()\` ném lỗi giữa batch, nó commit cả những record chưa xử lý.

Commit từng phần:

~~~java
var next = new OffsetAndMetadata(record.offset() + 1);
consumer.commitSync(Map.of(tp, next));
~~~

## auto.offset.reset
Chỉ dùng khi group **chưa có offset hợp lệ** (group mới, hoặc offset đã hết hạn hay bị xóa khỏi log).

| Giá trị | Hành vi |
|---|---|
| \`latest\` (mặc định) | Đọc từ cuối |
| \`earliest\` | Đọc từ đầu |
| \`by_duration:PT5M\` | Lùi 5 phút so với hiện tại |
| \`none\` | Ném exception |

Với \`latest\`, khi topic được thêm partition có thể sót record ghi vào partition mới trước khi consumer nhận nó.

## Đọc lại
\`seek()\`, \`seekToBeginning()\`, \`offsetsForTimes()\`, hoặc công cụ CLI (group phải không có consumer đang chạy):

~~~bash
kafka-consumer-groups.sh --bootstrap-server b1:9092 --group billing \\
  --topic orders --reset-offsets --to-earliest --execute
~~~
Không có \`--execute\` thì chỉ là chạy thử (dry run).

## Commit trong rebalance
Khi commit thủ công, hãy commit phần đã xử lý trong \`onPartitionsRevoked\`, dùng \`commitSync()\` vì đây là cơ hội cuối.

## Nhịp commit
| Nhịp | Chi phí | Số record xử lý lại khi chết |
|---|---|---|
| Mỗi record | Rất cao | Tối đa khoảng 1 |
| Mỗi batch | Vừa | Tối đa một batch |
| Vài giây một lần | Thấp | Mọi thứ trong vài giây đó |

Offset đã commit cũng **hết hạn** nếu group trống quá thời gian lưu của broker (\`offsets.retention.minutes\`), khi đó \`auto.offset.reset\` lại được áp dụng.

## seek theo thời gian
\`offsetsForTimes()\` trả offset đầu tiên có timestamp không sớm hơn mốc đưa vào; sau đó gọi \`seek()\`.

## Mẹo đề thi
"Group mới phải xử lý cả dữ liệu cũ" → \`auto.offset.reset=earliest\`.

## Bẫy thường gặp
- Đặt \`earliest\` rồi mong group đã có offset đọc lại từ đầu: không xảy ra.
- Commit offset của record cuối thay vì +1: xử lý lại record đó sau restart.
`,
      focus: ['c1', 'coord', 'offsets'],
      adds: [],
      flows: [
        { label: 'Commit offset', path: ['c1', 'coord', 'offsets'], ok: true, note: 'Coordinator ghi vào topic nội bộ.' },
        { label: 'Restart đọc tiếp', path: ['offsets', 'coord', 'c2'], ok: true, note: 'Chủ mới của partition lấy offset đã commit.' },
      ],
    },
    {
      id: 'lag',
      title: '7. Consumer lag',
      body: `
## Định nghĩa
**Lag = log end offset - vị trí của consumer** trên từng partition. Lag tăng đều nghĩa là xử lý không theo kịp tốc độ ghi.

## Hai cách đo, hai mốc khác nhau
| Nguồn | Mốc tính |
|---|---|
| \`kafka-consumer-groups.sh --describe\` | LOG-END-OFFSET trừ **committed** offset |
| Metric \`records-lag-max\` (phía client) | Theo **position** hiện tại của consumer |

~~~bash
kafka-consumer-groups.sh --bootstrap-server b1:9092 \\
  --describe --group billing
~~~

| PARTITION | CURRENT-OFFSET | LOG-END-OFFSET | LAG |
|---|---|---|---|
| 0 | 1.200 | 1.205 | 5 |
| 1 | 980 | 9.980 | **9.000** |

Một partition lệch hẳn: thường do **hot key** hoặc consumer giữ nó đang chậm, không phải thiếu consumer.

Với \`read_committed\`, lag của fetch được tính tới **last stable offset**, không phải cuối log.

## Metric nên theo dõi
| Metric | Cho biết |
|---|---|
| \`records-lag-max\` | Partition tụt nhiều nhất |
| \`time-between-poll-max\` | Có tiến gần \`max.poll.interval.ms\` không |
| \`poll-idle-ratio-avg\` | Thấp: ứng dụng bận xử lý, ít thời gian trong \`poll()\` |
| \`rebalance-rate-per-hour\` | Group có ổn định không |
| \`commit-latency-avg\` | Commit chậm |

## Xử lý khi lag cao
1. Kiểm tra rebalance liên tục.
2. Tối ưu xử lý (batch ghi database).
3. Thêm consumer, **tối đa bằng số partition**.
4. Cần hơn nữa thì thêm partition (lưu ý đổi ánh xạ key, không giảm lại được).

## Ví dụ số
Ghi 10.000 record/giây, xử lý 8.000: mỗi giây lag thêm 2.000, sau 10 phút là 1,2 triệu. Nếu nâng lên 12.000, cần 600 giây để đuổi kịp (dư 2.000 mỗi giây).

## Đọc đúng kết quả describe
Ngoài lag, cột CONSUMER-ID cho biết ai đang giữ partition. Partition không có consumer nào mà lag tăng nghĩa là group đang dừng hoặc đang rebalance.

| Tùy chọn | Xem gì |
|---|---|
| \`--members --verbose\` | Thành viên và partition được giao |
| \`--state\` | Trạng thái group và coordinator |

## Cảnh báo sao cho đúng
Một con số lag tức thời ít ý nghĩa: batch job làm lag vọt lên rồi về 0 là bình thường. Cảnh báo theo **xu hướng tăng liên tục**, hoặc theo thời gian trễ ước tính = lag chia tốc độ xử lý. Lag 90.000 với tốc độ 30.000 mỗi giây chỉ là 3 giây.

So lag với retention: tụt quá retention thì dữ liệu bị xóa trước khi được đọc.

## Mẹo đề thi
"Phát hiện consumer không theo kịp" → giám sát consumer lag.

## Bẫy thường gặp
- Lag 0 ở CLI không chứng minh xử lý đúng: auto commit có thể đi trước phần xử lý.
`,
      focus: ['lag', 'p1', 'c1'],
      adds: ['lag'],
      flows: [
        { label: 'Đo khoảng cách tới cuối log', path: ['p1', 'c1', 'lag'], ok: true, note: 'Theo dõi theo từng partition, không chỉ tổng.' },
      ],
    },
    {
      id: 'share-group',
      title: '8. Share group (KIP-932)',
      body: `
## Vì sao có share group
Consumer group bị chặn bởi số partition. **Share group** (production-ready từ Kafka 4.2) cho phép nhiều consumer cùng lấy record từ **một partition**, số consumer có thể nhiều hơn partition, kiểu work queue.

| | Consumer group | Share group |
|---|---|---|
| Đơn vị giao | Partition | Từng record |
| Vượt số partition | Consumer thừa ngồi không | Vẫn làm việc |
| Xác nhận | Commit offset | Acknowledge từng record |
| Thứ tự | Trong partition | Không nên dựa vào |
| Client | \`KafkaConsumer\` | \`KafkaShareConsumer\` |

## Acknowledge
| Loại | Ý nghĩa |
|---|---|
| ACCEPT | Xử lý xong |
| RELEASE | Lỗi tạm thời, giao lại |
| REJECT | Hỏng vĩnh viễn, không giao lại |
| RENEW | Xin thêm thời gian giữ lock |

Consumer chết hoặc treo, không xác nhận kịp thì lock hết hạn và record được giao lại. Ở chế độ explicit, phải xác nhận hết record của lần trước rồi mới gọi \`poll()\` tiếp, nếu không sẽ ném \`IllegalStateException\`.

~~~java
props.put("share.acknowledgement.mode", "explicit");
for (var r : consumer.poll(Duration.ofMillis(100))) {
  try { handle(r); consumer.acknowledge(r, AcknowledgeType.ACCEPT); }
  catch (TransientException e) { consumer.acknowledge(r, AcknowledgeType.RELEASE); }
  catch (Exception e) { consumer.acknowledge(r, AcknowledgeType.REJECT); }
}
consumer.commitSync();
~~~

Mặc định \`share.acknowledgement.mode=implicit\`: lần \`poll()\` kế tiếp coi record trước là thành công.

## Config của group
| Config | Mặc định |
|---|---|
| \`share.record.lock.duration.ms\` | 30000 |
| \`share.delivery.count.limit\` | 5 |
| \`share.auto.offset.reset\` | latest |
| \`share.isolation.level\` | read_uncommitted |

Kafka 4.4 thêm dead-letter queue cho share group (KIP-1191, cần \`share.version=2\`), đặt bằng \`errors.deadletterqueue.topic.name\`.

## Ví dụ
3 partition, job trung bình 2 giây, cần 30 job/giây → cần khoảng 60 worker. Consumer group chỉ cho 3 worker hoạt động; share group cho cả 60.

## Acquisition lock
Broker giao một nhóm record kèm khóa có hạn. Trong thời gian đó consumer khác không nhận chúng. Số record bị khóa trên mỗi partition có trần (\`share.partition.max.record.locks\`); đầy trần thì fetch không trả thêm cho tới khi có record được nhả.

## Đếm lượt giao
Mỗi lần giao lại tăng bộ đếm. Tới \`share.delivery.count.limit\` thì record không được giao nữa, tránh một job hỏng quay vòng mãi.

## Công cụ
\`kafka-share-groups.sh\` liệt kê, mô tả (START-OFFSET và LAG), reset offset và xóa share group. Share group có offset riêng, không ảnh hưởng consumer group đọc cùng topic.

## Mẹo đề thi
"Cần thêm worker vượt số partition, không cần thứ tự" → share group.

## Bẫy thường gặp
- Dùng share group cho dữ liệu cần đúng thứ tự theo key.
- Coi share group là exactly-once: record có thể được giao nhiều lần.
`,
      focus: ['sgroup', 's1', 's2', 'p0'],
      adds: ['sgroup', 's1', 's2'],
      flows: [
        { label: 'S1 và S2 cùng đọc một partition', path: ['p0', 's1'], ok: true, note: 'S1 giữ lock trên một số record.' },
        { label: 'S2 lấy các record khác', path: ['p0', 's2'], ok: true, note: 'Không trùng với record đang bị S1 giữ.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'consumer-crash',
      title: 'Một consumer chết giữa chừng',
      question: 'C2 đang giữ partition 2 thì process bị kill. Chuyện gì xảy ra với dữ liệu của partition này?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'C2 xử lý và commit', path: ['p2', 'c2', 'coord', 'offsets'], ok: true, note: 'Offset được lưu sau khi xử lý.' }],
          explanation: 'Mỗi partition có một chủ trong group.',
        },
        {
          label: 'C2 bị kill',
          failed: ['c2'],
          flows: [{ label: 'Partition 2 chờ chủ mới', path: ['p2', 'coord'], ok: false, note: 'Chưa hết session timeout nên chưa ai nhận.' }],
          explanation: 'Coordinator chỉ biết C2 chết khi mất heartbeat quá session timeout (45 giây mặc định với classic). Trong lúc đó lag của partition 2 tăng. Nếu gọi close() khi tắt, consumer rời group ngay và không phải chờ.',
        },
        {
          label: 'Rebalance xong',
          failed: ['c2'],
          flows: [{ label: 'C1 nhận partition 2', path: ['p2', 'c1', 'db'], ok: true, note: 'Đọc từ offset đã commit cuối cùng.' }],
          explanation: 'Record C2 đã xử lý nhưng chưa kịp commit sẽ được xử lý lại. Xử lý phía database cần idempotent.',
        },
      ],
    },
    {
      id: 'slow-processing',
      title: 'Database chậm, group rebalance liên tục',
      question: 'Database trả lời chậm, log consumer báo rời group rồi vào lại. Vì sao?',
      steps: [
        {
          label: 'Database nhanh',
          failed: [],
          flows: [{ label: 'Xử lý kịp', path: ['p0', 'c1', 'db'], ok: true, note: 'Mỗi batch xong sớm, poll được gọi đều.' }],
          explanation: 'Khoảng cách giữa hai lần poll nhỏ hơn max.poll.interval.ms rất nhiều.',
        },
        {
          label: 'Database kẹt',
          failed: ['db'],
          flows: [
            { label: 'Ghi database treo', path: ['c1', 'db'], ok: false, note: 'Thread xử lý đứng, không gọi poll().' },
            { label: 'Commit muộn', path: ['c1', 'coord'], ok: false, note: 'C1 đã rời group.' },
          ],
          explanation: 'Heartbeat vẫn chạy nhưng quá max.poll.interval.ms thì consumer rời group. Partition sang consumer khác, người này cũng kẹt, tạo vòng lặp rebalance.',
        },
        {
          label: 'Pause partition trong lúc chờ',
          failed: ['db'],
          flows: [{ label: 'Vẫn là thành viên', path: ['c1', 'coord'], ok: true, note: 'Gọi poll() đều đặn, không lấy thêm record.' }],
          explanation: 'Đẩy xử lý sang thread khác, pause() partition và tiếp tục poll(). Lag vẫn tăng, nhưng group ổn định và chạy tiếp ngay khi database hồi phục.',
        },
      ],
    },
    {
      id: 'too-many-consumers',
      title: 'Scale consumer mà lag không giảm',
      question: 'Group có 4 partition, đã tăng lên nhiều consumer mà thông lượng không tăng. Nên làm gì?',
      steps: [
        {
          label: 'Bốn consumer',
          failed: [],
          flows: [{ label: 'Mỗi consumer một partition', path: ['p3', 'c4', 'db'], ok: true, note: 'Đã đạt trần song song của consumer group.' }],
          explanation: 'Consumer thứ năm trở đi sẽ không được giao partition nào.',
        },
        {
          label: 'Cần thêm worker',
          failed: [],
          flows: [{ label: 'Share group chia theo record', path: ['p3', 's1'], ok: true, note: 'Nhiều share consumer cùng đọc một partition.' }],
          explanation: 'Nếu không cần thứ tự, dùng share group. Nếu cần thứ tự theo key, tăng partition (chấp nhận ánh xạ key thay đổi) hoặc xử lý song song theo key trong consumer.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'consumer-q1',
      domain: 2,
      stem: 'Topic có 6 partition. Một consumer group đang chạy 9 consumer dùng subscribe(). Phát biểu đúng?',
      options: [
        'Mỗi partition được hai consumer đọc luân phiên',
        'Kafka tự tăng số partition của topic lên thành 9',
        'Ba consumer không được giao partition nào',
        'Group báo lỗi và không consumer nào đọc được',
      ],
      answer: [2],
      why: [
        'Trong consumer group, một partition chỉ có một chủ tại một thời điểm.',
        'Kafka không tự thêm partition.',
        '6 partition chỉ chia được cho tối đa 6 consumer; 3 consumer còn lại chờ dự phòng.',
        'Đây là trạng thái hợp lệ, không phải lỗi.',
      ],
    },
    {
      id: 'consumer-q2',
      domain: 1,
      stem: 'Service thanh toán và service gửi email đều phải nhận mọi sự kiện đơn hàng. Mỗi service chạy 3 instance. Cấu hình group.id thế nào?',
      options: [
        'Cả sáu instance dùng chung một group.id',
        'Mỗi service một group.id, instance cùng service dùng chung',
        'Mỗi instance một group.id riêng được sinh ngẫu nhiên',
        'Không đặt group.id và gọi subscribe() như bình thường',
      ],
      answer: [1],
      why: [
        'Hai service sẽ chia nhau record, mỗi bên chỉ thấy một phần.',
        'Mỗi group nhận đủ dữ liệu, và trong group các instance chia partition.',
        'Mỗi instance sẽ nhận toàn bộ record, xử lý trùng ba lần.',
        'subscribe() yêu cầu group.id.',
      ],
    },
    {
      id: 'consumer-q3',
      domain: 2,
      stem: 'Consumer xử lý mỗi record mất khoảng 1 giây, giữ các giá trị mặc định, và thường xuyên gặp CommitFailedException. Sửa hợp lý nhất?',
      options: [
        'Tăng session.timeout.ms lên gấp đôi giá trị hiện tại',
        'Giảm heartbeat.interval.ms xuống còn khoảng 500 ms',
        'Đổi commitSync() thành commitAsync() trong vòng lặp',
        'Giảm max.poll.records để mỗi batch xong sớm hơn',
      ],
      answer: [3],
      why: [
        'Session timeout phát hiện mất heartbeat, không phải xử lý lâu giữa hai lần poll.',
        'Heartbeat chạy ở thread nền và vẫn đều.',
        'Không giải quyết việc bị loại khỏi group.',
        '500 record × 1 giây = 500 giây, vượt 300 giây của max.poll.interval.ms.',
      ],
    },
    {
      id: 'consumer-q4',
      domain: 2,
      stem: 'Ứng dụng đã xử lý xong record tại offset 120 và muốn commit thủ công cho đúng. Commit giá trị nào?',
      options: ['121', '120', '119', '0'],
      answer: [0],
      why: [
        'Committed offset là offset kế tiếp cần đọc.',
        'Sau restart sẽ đọc lại record 120.',
        'Sẽ đọc lại cả record 119 và 120.',
        'Sẽ đọc lại từ đầu partition.',
      ],
    },
    {
      id: 'consumer-q5',
      domain: 2,
      stem: 'Một group đã chạy nhiều tuần và có committed offset hợp lệ. Đội đổi auto.offset.reset sang earliest rồi restart. Consumer đọc từ đâu?',
      options: [
        'Từ offset nhỏ nhất còn lại trong mỗi partition',
        'Từ cuối log, bỏ qua mọi record đang tồn',
        'Từ committed offset đã lưu trước đó',
        'Từ thời điểm một ngày trước lúc restart',
      ],
      answer: [2],
      why: [
        'earliest chỉ áp dụng khi không có offset hợp lệ.',
        'Đó là hành vi latest khi không có offset.',
        'auto.offset.reset không được xét vì group đã có offset.',
        'Muốn theo thời gian phải reset offset hoặc dùng offsetsForTimes().',
      ],
    },
    {
      id: 'consumer-q6',
      domain: 2,
      stem: 'Chọn HAI phát biểu đúng khi consumer đặt group.protocol=consumer.',
      options: [
        'Phân công partition do broker tính toán',
        'partition.assignment.strategy vẫn quyết định phân công',
        'session.timeout.ms phía client không còn được dùng',
        'Consumer tự làm group leader và gửi phân công cho broker',
        'Có thể cắm assignor tự viết chạy ở phía client',
      ],
      answer: [0, 2],
      why: [
        'Coordinator tính phân công bằng assignor uniform hoặc range.',
        'Config này không áp dụng cho giao thức mới.',
        'Broker quyết định qua group.consumer.session.timeout.ms.',
        'Đó là cách làm của classic.',
        'Client-side assignor không được hỗ trợ.',
      ],
    },
    {
      id: 'consumer-q7',
      domain: 3,
      stem: 'Mỗi lần rolling deploy, group classic rebalance nhiều lần. Pod restart mất khoảng 30 giây và giữ nguyên định danh. Cách giảm rebalance tốt nhất?',
      options: [
        'Đặt group.id mới cho mỗi phiên bản triển khai',
        'Đặt group.instance.id ổn định cho từng pod',
        'Đặt enable.auto.commit=false cho mọi pod',
        'Tăng max.poll.records lên 2000 cho mọi pod',
      ],
      answer: [1],
      why: [
        'Group mới mất committed offset.',
        'Static member quay lại trong session timeout (45 giây mặc định) giữ nguyên phân công.',
        'Không liên quan tới thành viên group.',
        'Chỉ đổi kích thước batch.',
      ],
    },
    {
      id: 'consumer-q8',
      domain: 2,
      stem: 'Group classic đang dùng RangeAssignor. Muốn chuyển sang cooperative rebalance không downtime. Làm thế nào?',
      options: [
        'Đổi thẳng sang CooperativeStickyAssignor trong một lần rolling',
        'Chỉ cần nâng version thư viện client, cấu hình giữ nguyên',
        'Xóa topic __consumer_offsets rồi khởi động lại cả group',
        'Rolling hai lần: thêm cooperative-sticky, rồi bỏ range',
      ],
      answer: [3],
      why: [
        'Trong lúc trộn, thành viên cũ và mới không có assignor chung.',
        'Mặc định vẫn để Range đứng đầu nên vẫn eager.',
        'Phá hủy offset và không đổi assignor.',
        'Lần đầu giữ assignor chung, lần sau mới chuyển hẳn sang cooperative.',
      ],
    },
    {
      id: 'consumer-q9',
      domain: 3,
      stem: 'kafka-consumer-groups.sh --describe cho thấy LAG của một partition tăng liên tục, ba partition còn lại gần 0. Nghi ngờ đầu tiên?',
      options: [
        'Dữ liệu dồn vào một key hoặc consumer của partition đó chậm',
        'Cả group đang thiếu consumer nên cần thêm thật nhiều instance',
        'Broker đã tắt retention của riêng partition đó trên đĩa',
        'auto.offset.reset đang đặt latest nên sinh thêm lag',
      ],
      answer: [0],
      why: [
        'Lệch một partition chỉ ra hot key hoặc một consumer có vấn đề.',
        'Đã một consumer mỗi partition thì thêm instance không giúp.',
        'Retention không làm consumer chậm.',
        'Config này chỉ dùng khi không có offset.',
      ],
    },
    {
      id: 'consumer-q10',
      domain: 3,
      stem: 'Muốn đưa group billing đọc lại từ đầu bằng kafka-consumer-groups.sh. Điều kiện và tùy chọn cần có?',
      options: [
        'Group đang chạy, dùng --describe --to-earliest',
        'Group đang chạy, dùng --delete --to-earliest',
        'Group đã dừng, dùng --reset-offsets --to-earliest --execute',
        'Group đã dừng, dùng --reset-offsets --to-latest --dry-run',
      ],
      answer: [2],
      why: [
        '--describe chỉ xem.',
        '--delete xóa group, và chỉ khi không còn thành viên.',
        'Reset cần consumer ngừng và --execute mới áp dụng.',
        'Sai đích và dry run không thay đổi gì.',
      ],
    },
    {
      id: 'consumer-q11',
      domain: 1,
      stem: 'Hàng đợi job render video: 3 partition, cần khoảng 40 worker, thứ tự không quan trọng, job lỗi phải được giao lại. Thiết kế phù hợp?',
      options: [
        'Consumer group gồm 40 instance với auto commit',
        'Share group với các KafkaShareConsumer và acknowledge',
        '40 consumer group khác nhau cùng đọc topic',
        'Một consumer dùng assign() cho cả 3 partition',
      ],
      answer: [1],
      why: [
        'Chỉ 3 instance có việc.',
        'Số consumer vượt được số partition, và RELEASE hay hết lock sẽ giao lại.',
        'Mỗi job sẽ bị làm 40 lần.',
        'Không có song song và không có cơ chế giao lại theo record.',
      ],
    },
    {
      id: 'consumer-q12',
      domain: 2,
      stem: 'Share consumer ở chế độ explicit gặp record sai định dạng, chắc chắn không bao giờ xử lý được. Nên gọi gì?',
      options: [
        'acknowledge(record, AcknowledgeType.RELEASE)',
        'acknowledge(record, AcknowledgeType.RENEW)',
        'acknowledge(record, AcknowledgeType.ACCEPT)',
        'acknowledge(record, AcknowledgeType.REJECT)',
      ],
      answer: [3],
      why: [
        'RELEASE cho giao lại, chỉ tốn thêm lượt.',
        'RENEW gia hạn lock để xử lý tiếp.',
        'ACCEPT đánh dấu là thành công, che mất lỗi.',
        'REJECT đánh dấu không xử lý được và không giao lại.',
      ],
    },
    {
      id: 'consumer-q13',
      domain: 2,
      stem: 'Chọn HAI phát biểu đúng về commit offset.',
      options: [
        'commitAsync() không tự retry khi commit thất bại',
        'commitAsync() chặn thread cho tới khi broker trả lời',
        'Auto commit có thể làm mất record nếu xử lý ở thread khác',
        'Committed offset của group này dùng chung với group khác',
        'Commit offset sẽ xóa record khỏi partition',
      ],
      answer: [0, 2],
      why: [
        'Retry có thể ghi đè một offset mới hơn bằng offset cũ.',
        'Đó là commitSync().',
        'Offset được commit trong khi record chưa xử lý xong.',
        'Mỗi group lưu offset riêng.',
        'Record bị xóa theo retention hoặc compaction, không theo commit.',
      ],
    },
  ],
};
