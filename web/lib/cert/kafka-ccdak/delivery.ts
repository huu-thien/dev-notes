// Chặng đảm bảo giao nhận của CCDAK. Đối chiếu kafka.apache.org/44 ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'delivery',
  title: 'Thứ tự và đảm bảo giao nhận',
  summary: 'At-most-once, at-least-once, exactly-once: ordering, idempotent producer, transaction, idempotent consumer và dead-letter queue.',
  nodes: [
    { id: 'cluster', kind: 'group', label: 'Kafka cluster', at: [0, 0], size: [8, 14], info: 'Nơi chứa topic dữ liệu và các topic nội bộ.' },
    { id: 'producer', kind: 'function', label: 'Producer đơn hàng', at: [-8, -3], info: 'Ghi sự kiện đơn hàng, key là mã đơn.' },
    { id: 'in0', kind: 'queue', label: 'orders-P0', at: [-2.5, -4], info: 'Partition 0 của topic đầu vào.' },
    { id: 'in1', kind: 'queue', label: 'orders-P1', at: [-2.5, -1.5], info: 'Partition 1 của topic đầu vào.' },
    { id: 'proc', kind: 'function', label: 'Payment processor', at: [7, -1], info: 'Đọc orders, xử lý, ghi kết quả.' },
    { id: 'db', kind: 'db', label: 'Database', at: [8.8, 1.8], info: 'Hệ thống ngoài Kafka, không nằm trong Kafka transaction.' },
    { id: 'offsets', kind: 'db', label: '__consumer_offsets', at: [0, 2], info: 'Offset đã commit của các consumer group.' },
    { id: 'out', kind: 'queue', label: 'payments-P0', at: [2, -3.5], info: 'Topic đầu ra của processor.' },
    { id: 'txco', kind: 'guard', label: 'Txn coordinator', at: [2.5, 0], info: 'Broker điều phối transaction của một \`transactional.id\`.' },
    { id: 'txlog', kind: 'files', label: '__transaction_state', at: [2.5, 4.5], info: 'Topic nội bộ lưu trạng thái transaction.' },
    { id: 'rc', kind: 'container', label: 'App read_committed', at: [7, -4.5], info: 'Chỉ thấy record của transaction đã commit.' },
    { id: 'ru', kind: 'container', label: 'App read_uncommitted', at: [7, -7.5], info: 'Mức mặc định: thấy cả record của transaction bị hủy.' },
    { id: 'dedup', kind: 'db', label: 'Bảng processed_ids', at: [8.8, 4.8], info: 'Ghi nhớ id sự kiện đã xử lý, có ràng buộc unique.' },
    { id: 'retry', kind: 'queue', label: 'orders.retry', at: [0, 5], info: 'Topic chứa record cần thử lại sau.' },
    { id: 'dlq', kind: 'queue', label: 'orders.DLQ', at: [-2.5, 5], info: 'Dead-letter queue: record không xử lý được, giữ lại để điều tra.' },
  ],
  lessons: [
    {
      id: 'semantics',
      title: '1. Ba mức đảm bảo giao nhận',
      body: `
## Ba mức
| Mức | Mất dữ liệu | Trùng |
|---|---|---|
| At-most-once | Có thể | Không |
| **At-least-once** (mặc định) | Không | Có thể |
| Exactly-once | Không | Không |

## Phía producer
Gửi đi mà không nhận được ack thì producer không biết broker đã ghi hay chưa. Gửi lại: có thể trùng. Không gửi lại: có thể mất.

Record được coi là **committed** khi mọi replica trong ISR đã nhận. Muốn bền: \`acks=all\`, replication factor 3, \`min.insync.replicas=2\`.

## Phía consumer: thứ tự của hai thao tác
| Thứ tự | Nếu chết giữa chừng | Mức |
|---|---|---|
| Commit offset rồi mới xử lý | Record bị bỏ qua | At-most-once |
| Xử lý rồi mới commit | Record xử lý lại | At-least-once |

~~~java
// at-most-once
var records = consumer.poll(timeout);
consumer.commitSync();
process(records);

// at-least-once
var batch = consumer.poll(timeout);
process(batch);
consumer.commitSync();
~~~

At-most-once phía producer còn cần tắt retry (\`retries=0\`, kèm \`enable.idempotence=false\`).

## Exactly-once ở đâu
- Kafka → Kafka (đọc, xử lý, ghi): transaction hoặc Kafka Streams.
- Kafka → hệ thống ngoài: cần hệ thống đích hợp tác (ghi idempotent, hoặc lưu offset cùng kết quả).

## Ví dụ số
Batch 500 record, consumer chết sau khi xử lý 300 record nhưng chưa commit. At-least-once: cả 500 được giao lại, 300 record bị xử lý **hai lần**. At-most-once với commit trước: 200 record còn lại **mất**.

## Ba chặng phải xét
| Chặng | Câu hỏi |
|---|---|
| Producer → broker | Ack mất thì có gửi lại không, và gửi lại có tạo bản trùng không |
| Trong cluster | Record đã nhân đủ replica trước khi báo thành công chưa |
| Broker → ứng dụng | Offset được lưu trước hay sau khi xử lý xong |

Đảm bảo đầu cuối bằng đảm bảo của chặng **yếu nhất**.

## Đọc đề
Từ khóa "no data loss" loại ngay các phương án \`acks=0\`, \`acks=1\` và commit trước xử lý. Từ khóa "no duplicates" buộc phải xét khử trùng ở cả producer và nơi nhận kết quả. Đề nêu cả hai thì tìm transaction hoặc ghi idempotent. Đề chấp nhận mất vài mẫu để lấy latency thấp thì at-most-once là đủ.

## Record key và giao lại
Giao lại không đổi offset hay key của record, nên có thể dựa vào chúng để nhận ra một lần đọc lại.

## Mẹo đề thi
- "Metric lấy mẫu, mất vài điểm được, không muốn trùng" → at-most-once.
- "Không được mất đơn hàng" → at-least-once cộng xử lý idempotent.

## Bẫy thường gặp
- Nghĩ \`enable.auto.commit=true\` luôn là at-least-once. Nếu xử lý bất đồng bộ, offset có thể được commit trước khi xử lý xong.
- Nghĩ \`acks=all\` một mình chống được trùng.
`,
      focus: ['producer', 'in0', 'proc', 'offsets'],
      adds: ['cluster', 'producer', 'in0', 'proc', 'offsets', 'db'],
      flows: [
        { label: 'At-least-once: xử lý rồi commit', path: ['in0', 'proc', 'db', 'proc', 'offsets'], ok: true, note: 'Offset chỉ tiến sau khi kết quả đã ghi.' },
        { label: 'Chết trước khi commit', path: ['proc', 'offsets'], ok: false, note: 'Restart sẽ nhận lại batch vừa rồi.' },
      ],
    },
    {
      id: 'ordering',
      title: '2. Thứ tự: chỉ trong partition',
      body: `
## Phạm vi đảm bảo
Kafka giữ thứ tự ghi **trong một partition**. Giữa các partition không có thứ tự chung.

## Key quyết định partition
Cùng key → cùng partition (khi số partition không đổi). Muốn mọi sự kiện của một đơn hàng theo đúng thứ tự: dùng mã đơn làm key.

~~~java
producer.send(new ProducerRecord<>("orders", orderId, event));
~~~

| Yêu cầu | Thiết kế |
|---|---|
| Thứ tự theo từng khách | key = customerId |
| Thứ tự toàn topic | 1 partition (mất khả năng scale) |
| Không cần thứ tự | key null |

## Retry có đảo thứ tự không
Với \`max.in.flight.requests.per.connection\` lớn hơn 1, batch 1 lỗi và gửi lại có thể nằm **sau** batch 2. **Idempotent producer** (bật mặc định) ngăn điều này với tối đa **5** request đang bay.

| Cấu hình | Thứ tự khi retry |
|---|---|
| idempotence bật, in-flight ≤ 5 | Giữ |
| idempotence tắt, in-flight > 1, có retry | Có thể đảo |
| idempotence tắt, in-flight = 1 | Giữ, throughput thấp hơn |

## Tăng partition
Partitioner mặc định dùng hash(key) theo số partition. Tăng từ 6 lên 12, một key có thể chuyển partition; dữ liệu cũ **không** được dời. Trong giai đoạn đó, sự kiện mới và cũ của cùng key nằm ở hai partition, có thể bị đọc lệch thứ tự. Partition không giảm được.

## Thứ tự phía consumer
Nếu consumer phát record sang thread pool thì chính ứng dụng làm đảo thứ tự. Cách xử lý: mỗi partition (hoặc mỗi key) một hàng đợi và một worker.

## Share group
Nhiều consumer cùng đọc một partition, có giao lại record: **đừng** dựa vào thứ tự.

## Ví dụ lỗi thứ tự
Đơn 42 có ba sự kiện: created, paid, shipped. Nếu gửi với key null, chúng có thể nằm ở ba partition do ba consumer xử lý, và shipped được xử lý trước created. Đặt key là "42" thì cả ba vào một partition theo đúng thứ tự gửi, và một consumer duy nhất trong group xử lý chúng lần lượt.

## Hot key
Một khách hàng chiếm 40% lưu lượng sẽ làm một partition quá tải, thêm consumer không giúp. Có thể dùng key ghép (khách hàng cộng mã đơn) nếu chỉ cần thứ tự trong từng đơn.

## Nhiều producer
Kafka giữ thứ tự theo lúc broker **ghi**. Hai producer cùng gửi một key thì thứ tự giữa chúng phụ thuộc request nào tới trước; nếu cần thứ tự nghiệp vụ, đưa số version vào sự kiện để consumer bỏ bản cũ.

## Mẹo đề thi
"Sự kiện của cùng một tài khoản phải theo thứ tự, vẫn cần scale" → key theo tài khoản, không phải một partition.

## Bẫy thường gặp
- Chọn 1 partition khi đề chỉ cần thứ tự theo thực thể.
- Tăng partition cho topic có key mà không tính tới ánh xạ lại.
`,
      focus: ['producer', 'in0', 'in1'],
      adds: ['in1'],
      flows: [
        { label: 'Đơn A luôn vào partition 0', path: ['producer', 'in0', 'proc'], ok: true, note: 'Created, paid, shipped giữ đúng thứ tự.' },
        { label: 'Đơn B vào partition 1', path: ['producer', 'in1', 'proc'], ok: true, note: 'Không có thứ tự chung giữa đơn A và đơn B.' },
      ],
    },
    {
      id: 'idempotent-producer',
      title: '3. Idempotent producer',
      body: `
## Cơ chế
Broker cấp cho producer một **producer ID**; mỗi batch mang **sequence number** theo partition. Batch gửi lại có số đã thấy thì broker không ghi thêm.

~~~properties
enable.idempotence=true
acks=all
retries=2147483647
max.in.flight.requests.per.connection=5
delivery.timeout.ms=120000
~~~
Các giá trị trên đều là mặc định, nên idempotence đã bật sẵn.

## Điều kiện đi kèm
| Config | Yêu cầu |
|---|---|
| \`acks\` | all |
| \`retries\` | lớn hơn 0 |
| in-flight | tối đa 5 |

Từ Kafka 4.0, đặt in-flight lớn hơn 5 không còn khiến idempotence **âm thầm** bị tắt: nếu idempotence đang bật, producer ném ConfigException khi khởi tạo.

## Phạm vi bảo vệ
| Trường hợp | Idempotence chống được trùng? |
|---|---|
| Producer tự retry do mất ack | **Có** |
| Ứng dụng bắt lỗi rồi gọi \`send()\` lại | Không |
| Producer restart rồi gửi lại | Không |
| Consumer xử lý lại | Không |

Nó chỉ đúng trong **một phiên** producer. Vượt qua restart cần transaction.

## delivery.timeout.ms
Là trần thời gian từ lúc \`send()\` tới lúc biết kết quả, gồm cả retry. Thường chỉnh cái này thay vì \`retries\`.

~~~java
producer.send(record, (metadata, ex) -> {
  if (ex != null) log.error("gửi thất bại", ex);
});
~~~

## Ví dụ
Broker ghi xong batch nhưng kết nối đứt trước khi ack về. Producer gửi lại. Không idempotence: log có 2 bản. Có idempotence: broker nhận ra sequence đã ghi, trả ack, log vẫn 1 bản.

## Sequence number cụ thể
Producer có ID 7 gửi vào partition 0: batch đầu chứa sequence 0-99, batch sau 100-199. Broker nhớ số cuối đã ghi của từng cặp producer ID và partition. Batch 100-199 gửi lại bị nhận ra là trùng. Nếu broker nhận 200-299 khi đang chờ 100 thì báo lỗi lệch thứ tự thay vì ghi.

## Lỗi vẫn phải xử lý
Idempotence không làm \`send()\` luôn thành công. Hết \`delivery.timeout.ms\`, record quá lớn hay thiếu quyền vẫn trả lỗi trong callback. Bỏ qua callback là mất dữ liệu trong im lặng.

## Chi phí
Gần như không đáng kể so với lợi ích, vì vậy giữ mặc định. \`flush()\` và \`close()\` đảm bảo record còn trong bộ đệm được gửi trước khi process thoát.

## Mẹo đề thi
"Tránh bản trùng do network retry, không đổi code" → idempotent producer.

## Bẫy thường gặp
- Tự viết vòng lặp gửi lại ở tầng ứng dụng rồi kỳ vọng được khử trùng.
- Đặt \`acks=1\` cùng idempotence: cấu hình mâu thuẫn.
`,
      focus: ['producer', 'in0'],
      adds: [],
      flows: [
        { label: 'Retry của producer được khử trùng', path: ['producer', 'in0'], ok: true, note: 'Sequence đã ghi thì không ghi lần hai.' },
      ],
    },
    {
      id: 'transactions',
      title: '4. Transaction: ghi nguyên tử',
      body: `
## Bài toán read-process-write
Processor đọc orders, ghi payments, commit offset. Ba việc này phải **cùng thành công hoặc cùng không**.

## API
~~~java
producer.initTransactions();
while (running) {
  var records = consumer.poll(Duration.ofMillis(500));
  if (records.isEmpty()) continue;
  producer.beginTransaction();
  try {
    for (var r : records) producer.send(toPayment(r));
    producer.sendOffsetsToTransaction(
        records.nextOffsets(), consumer.groupMetadata());
    producer.commitTransaction();
  } catch (ProducerFencedException | OutOfOrderSequenceException
           | AuthorizationException e) {
    throw e;
  } catch (KafkaException e) {
    producer.abortTransaction();
    rewindToCommitted(consumer);
  }
}
~~~
\`rewindToCommitted\` là hàm của ứng dụng: \`seek\` về offset đã commit để xử lý lại.

## Cấu hình
~~~properties
# producer
transactional.id=payment-processor-1
# consumer
enable.auto.commit=false
isolation.level=read_committed
~~~

| Điểm | Ý nghĩa |
|---|---|
| \`transactional.id\` | Ổn định qua restart, mỗi instance một giá trị; tự bật idempotence |
| \`initTransactions()\` | Gọi một lần; hoàn tất hoặc hủy transaction dang dở của instance cũ và **fence** nó |
| Một transaction mở mỗi producer | Khi có transactional.id, mọi record phải gửi trong transaction |
| \`transaction.timeout.ms\` | 60000 mặc định |

## Lỗi
- \`ProducerFencedException\`: đã có instance mới cùng id → \`close()\`, không abort rồi chạy tiếp.
- \`KafkaException\` khác: \`abortTransaction()\` rồi xử lý lại.

Với Kafka 4.0 trở lên, phòng thủ phía server (KIP-890) tăng producer epoch sau mỗi transaction, chặn record lạc sang transaction kế.

## Commit diễn ra thế nào
Coordinator ghi trạng thái "chuẩn bị commit" vào \`__transaction_state\`, rồi ghi marker vào mọi partition tham gia, gồm cả \`__consumer_offsets\`. Khi đã ghi trạng thái chuẩn bị, transaction sẽ được hoàn tất kể cả khi coordinator đổi máy.

## Vì sao cần groupMetadata
Nó mang thông tin thành viên và thế hệ của consumer. Một instance đã bị loại khỏi group (ví dụ sau khi treo lâu) sẽ không commit được offset của partition không còn thuộc về mình.

## Gom record
Một transaction nên bao một batch, không phải từng record: chi phí commit được chia cho nhiều record. Transaction kéo dài quá \`transaction.timeout.ms\` sẽ bị coordinator hủy.

## Mẹo đề thi
"Offset và record đầu ra phải commit cùng nhau" → \`sendOffsetsToTransaction\`, không gọi \`commitSync()\`.

## Bẫy thường gặp
- Sinh \`transactional.id\` ngẫu nhiên mỗi lần chạy: không fence được instance cũ.
- Vẫn để auto commit bật.
`,
      focus: ['proc', 'txco', 'out', 'offsets', 'txlog'],
      adds: ['out', 'txco', 'txlog'],
      flows: [
        { label: 'Khai báo transaction', path: ['proc', 'txco', 'txlog'], ok: true, note: 'Coordinator ghi trạng thái.' },
        { label: 'Ghi đầu ra và offset rồi commit', path: ['proc', 'out', 'txco', 'offsets'], ok: true, note: 'Coordinator ghi marker vào các partition tham gia.' },
        { label: 'Instance cũ bị fence', path: ['proc', 'txco'], ok: false, note: 'Epoch cũ bị từ chối với ProducerFencedException.' },
      ],
    },
    {
      id: 'read-committed',
      title: '5. read_committed và last stable offset',
      body: `
## Record đã ghi vào log trước khi commit
Record trong transaction nằm trong partition ngay khi gửi. Khi kết thúc, broker ghi thêm **control marker** commit hoặc abort. Consumer quyết định có chờ marker hay không.

| \`isolation.level\` | Thấy gì |
|---|---|
| \`read_uncommitted\` (**mặc định**) | Mọi record, kể cả của transaction bị hủy |
| \`read_committed\` | Record đã commit và record không dùng transaction |

## Last Stable Offset (LSO)
LSO là offset đầu tiên của transaction **còn mở**. Consumer read_committed chỉ đọc tới đó.

| Offset | Record | read_committed |
|---|---|---|
| 10 | ghi thường | Thấy |
| 11 | txn A (đang mở) | Chờ |
| 12 | ghi thường | **Vẫn chờ** vì đứng sau LSO |

Record 12 không thuộc transaction nào nhưng vẫn bị giữ lại tới khi A kết thúc.

## Hệ quả
- Một transaction treo làm consumer read_committed đứng im, lag tăng.
- Quá \`transaction.timeout.ms\` thì coordinator hủy transaction, LSO tiến tiếp.
- Transaction càng dài, latency đầu cuối càng cao. Commit mỗi vài trăm ms đến vài giây là đánh đổi giữa latency và chi phí.
- Offset đọc được có **lỗ hổng** (marker và record bị hủy).
- \`endOffsets()\` và lag tính theo LSO với consumer này.

~~~bash
kafka-console-consumer.sh --bootstrap-server b1:9092 \\
  --topic payments --isolation-level read_committed
~~~

## Ví dụ
Transaction gửi 100 record rồi abort. App read_uncommitted xử lý cả 100. App read_committed không thấy record nào.

## Nhiều producer trên một partition
Transaction của nhiều producer có thể xen kẽ. LSO bị giữ bởi transaction mở **sớm nhất**: một producer treo làm chậm cả dữ liệu đã commit của producer khác nằm phía sau.

## Thời điểm nhìn thấy dữ liệu
| Thời điểm | read_uncommitted | read_committed |
|---|---|---|
| Vừa \`send()\` xong và đã replicate | Thấy | Chưa |
| Sau commit marker | Thấy | Thấy |
| Sau abort marker | Đã thấy rồi | Không bao giờ |

## Áp dụng ở đâu
Đặt trên consumer, Kafka Streams với exactly-once, sink connector đọc topic transactional. Share group có config riêng là \`share.isolation.level\`, đặt ở mức group.

Dữ liệu không dùng transaction không bị ảnh hưởng, trừ khi đứng sau LSO.

## Mẹo đề thi
"Downstream vẫn thấy dữ liệu của transaction đã abort" → consumer chưa đặt \`isolation.level=read_committed\`.

## Bẫy thường gặp
- Bật transaction ở producer và tưởng consumer tự hưởng exactly-once.
- Kiểm tra số record bằng phép trừ hai offset trên topic có transaction.
`,
      focus: ['out', 'rc', 'ru'],
      adds: ['rc', 'ru'],
      flows: [
        { label: 'Đọc dữ liệu đã commit', path: ['out', 'rc'], ok: true, note: 'Tới LSO và bỏ qua record bị hủy.' },
        { label: 'read_uncommitted thấy cả dữ liệu hủy', path: ['out', 'ru'], ok: true, note: 'Đúng theo cấu hình, nhưng thường không phải điều mong muốn.' },
        { label: 'Đọc vượt transaction đang mở', path: ['rc', 'out'], ok: false, note: 'Không đọc qua được LSO.' },
      ],
    },
    {
      id: 'idempotent-consumer',
      title: '6. Exactly-once ra hệ thống ngoài: idempotent consumer',
      body: `
## Giới hạn của Kafka transaction
Transaction bao record Kafka và offset. Nó **không** bao database, email hay API bên ngoài. Abort không thu hồi được email đã gửi.

## Ba cách làm
| Cách | Ý tưởng |
|---|---|
| Thao tác vốn idempotent | Upsert theo khóa: chạy lại cho cùng kết quả |
| Bảng khử trùng | Lưu id sự kiện với ràng buộc unique, cùng transaction database |
| Lưu offset cùng kết quả | Ghi offset vào database; khi được giao partition thì \`seek\` tới đó |

~~~sql
BEGIN;
INSERT INTO processed_ids(event_id) VALUES ('evt-123')
  ON CONFLICT DO NOTHING;
-- chỉ cập nhật số dư khi câu trên thật sự chèn được 1 dòng
UPDATE account SET balance = balance - 50 WHERE id = 7;
COMMIT;
~~~

Câu UPDATE phải được ứng dụng bỏ qua nếu INSERT chèn 0 dòng.

~~~java
public void onPartitionsAssigned(Collection<TopicPartition> ps) {
  ps.forEach(tp -> consumer.seek(tp, store.nextOffset(tp)));
}
~~~

## Chọn khóa khử trùng
| Khóa | Đánh giá |
|---|---|
| id sự kiện do nguồn sinh | Tốt: chống cả trùng từ producer |
| topic + partition + offset | Chỉ chống giao lại; producer ghi hai lần thì hai offset khác nhau |
| Thời điểm xử lý | Vô dụng |

## Ví dụ
"Trừ 50" chạy hai lần thành trừ 100. "Đặt số dư = 950" chạy hai lần vẫn 950.

Kafka Connect dùng đúng ý tưởng lưu offset cùng dữ liệu ở một số sink connector.

## Outbox: chiều ngược lại
Ghi database rồi gửi Kafka cũng gặp "ghi kép": một trong hai thành công, cái kia thất bại. Mẫu outbox ghi dữ liệu nghiệp vụ và một dòng sự kiện vào bảng outbox trong cùng transaction, sau đó một tiến trình (thường là CDC qua Kafka Connect) đẩy sang Kafka. Việc đẩy là at-least-once nên consumer vẫn cần khử trùng theo id sự kiện.

## Giữ bảng khử trùng gọn
Bảng id lớn dần. Xóa bản ghi cũ hơn khoảng thời gian một record còn có thể được giao lại, tính từ retention của topic và khả năng reset offset.

## Gọi API bên ngoài
Gửi kèm idempotency key (id sự kiện) nếu API hỗ trợ. Không hỗ trợ thì không thể đảm bảo đúng một lần, chỉ giảm thiểu được.

## Mẹo đề thi
"Consumer ghi vào database, không được trùng" → ghi idempotent hoặc lưu offset cùng transaction, không phải chỉ bật transactional producer.

## Bẫy thường gặp
- Kiểm tra trùng và ghi dữ liệu ở hai transaction rời: chết giữa chừng là lệch.
`,
      focus: ['proc', 'db', 'dedup'],
      adds: ['dedup'],
      flows: [
        { label: 'Lần đầu: ghi id và cập nhật', path: ['proc', 'dedup', 'db'], ok: true, note: 'Cùng một database transaction.' },
        { label: 'Giao lại: id đã có', path: ['proc', 'dedup'], ok: false, note: 'Unique constraint chặn, bỏ qua record.' },
      ],
    },
    {
      id: 'retry-dlq',
      title: '7. Retry và dead-letter queue',
      body: `
## Phân loại lỗi trước
| Lỗi | Ví dụ | Xử lý |
|---|---|---|
| Tạm thời | Timeout database | Thử lại, có backoff |
| Vĩnh viễn | JSON hỏng, thiếu trường bắt buộc | Đưa sang DLQ, đi tiếp |

Lặp mãi trên một record hỏng sẽ **chặn cả partition**.

## Ba kiểu retry
| Kiểu | Ưu | Nhược |
|---|---|---|
| Tại chỗ (\`pause\` rồi \`seek\` lại) | Giữ thứ tự | Chặn partition |
| Retry topic | Không chặn | **Mất thứ tự** |
| DLQ | Cách ly record hỏng | Cần quy trình xử lý lại |

Consumer thường **không có DLQ tự động**: ứng dụng tự ghi.

~~~java
try {
  handle(r);
} catch (PermanentException e) {
  var dead = new ProducerRecord<>("orders.DLQ", r.key(), r.value());
  dead.headers().add("error", e.getMessage().getBytes(UTF_8));
  dead.headers().add("source",
      (r.topic() + "-" + r.partition() + "@" + r.offset()).getBytes(UTF_8));
  producer.send(dead).get();
}
~~~
Chỉ commit offset **sau khi** DLQ đã nhận record.

## DLQ có sẵn ở đâu
| Thành phần | Cơ chế |
|---|---|
| Kafka Connect (sink) | \`errors.tolerance=all\` và \`errors.deadletterqueue.topic.name\` |
| Kafka Streams 4.2+ | Exception handler có thể chuyển sang DLQ (KIP-1034) |
| Share group 4.4 | DLQ theo group (KIP-1191) |

Với share group, record bị REJECT hoặc hết lượt giao (\`share.delivery.count.limit\`, mặc định 5) không được giao tiếp.

## Vận hành
Cảnh báo khi DLQ có record, giữ đủ retention để điều tra, và có công cụ đẩy lại sau khi sửa code.

## Backoff đúng cách
Thử lại ngay lập tức chỉ làm hệ thống đang lỗi thêm tải. Giãn dần: 1 giây, 5 giây, 30 giây. Trong lúc chờ vẫn phải gọi \`poll()\` (dùng \`pause()\`) để không vượt \`max.poll.interval.ms\`.

## Chuỗi nhiều retry topic
orders → orders.retry.5s → orders.retry.1m → orders.DLQ. Mỗi record mang header số lần đã thử để biết khi nào bỏ cuộc.

## Thông tin cần giữ trong DLQ
| Trường | Dùng để |
|---|---|
| Key, value gốc | Xử lý lại |
| Topic, partition, offset | Truy nguồn |
| Loại lỗi, thời điểm | Phân loại, thống kê |

## Mẹo đề thi
"Một record lỗi làm consumer đứng, không được mất record đó" → ghi vào DLQ rồi commit.

## Bẫy thường gặp
- Bắt exception, ghi log, commit: record mất dấu.
- Dùng retry topic cho dữ liệu cần thứ tự theo key.
`,
      focus: ['proc', 'retry', 'dlq'],
      adds: ['retry', 'dlq'],
      flows: [
        { label: 'Lỗi tạm thời sang retry topic', path: ['in0', 'proc', 'retry', 'proc'], ok: true, note: 'Partition gốc đi tiếp, đổi lại thứ tự.' },
        { label: 'Record hỏng sang DLQ', path: ['in0', 'proc', 'dlq'], ok: true, note: 'Kèm header ghi nguồn gốc và nguyên nhân.' },
        { label: 'Lặp mãi trên record hỏng', path: ['in0', 'proc'], ok: false, note: 'Offset không tiến, các record sau bị kẹt.' },
      ],
    },
    {
      id: 'design-choice',
      title: '8. Chọn cấu hình theo yêu cầu',
      body: `
## Bảng quyết định
| Yêu cầu | Producer | Consumer |
|---|---|---|
| Mất được, không trùng | \`retries=0\`, \`enable.idempotence=false\` | Commit trước khi xử lý |
| Không mất, trùng được | \`acks=all\`, idempotence | Xử lý rồi commit |
| Kafka → Kafka exactly-once | \`transactional.id\` | \`read_committed\`, không auto commit |
| Kafka → database | \`acks=all\`, idempotence | Ghi idempotent hoặc lưu offset cùng dữ liệu |

## Kafka Streams
Không phải tự gọi API transaction:

~~~properties
processing.guarantee=exactly_once_v2
~~~
Mặc định là at_least_once. Consumer đọc topic đầu ra vẫn cần \`read_committed\`.

## Chi phí của exactly-once
- Thêm request tới transaction coordinator và marker trong log.
- Consumer read_committed chờ commit nên latency tăng.
- Batch nhỏ cho mỗi transaction thì overhead tỷ lệ cao.

Ví dụ minh họa: commit mỗi 100 ms cho latency thấp nhưng 10 transaction/giây mỗi producer; commit mỗi 1 giây giảm còn 1, đổi lại dữ liệu hiện ra chậm hơn tới khoảng 1 giây.

## Chuỗi an toàn đầy đủ
| Tầng | Thiết lập |
|---|---|
| Topic | replication factor 3, \`min.insync.replicas=2\` |
| Producer | \`acks=all\`, idempotence, xử lý lỗi trong callback |
| Consumer | Tắt auto commit, commit sau xử lý |
| Xử lý | Idempotent, có DLQ |

Một mắt xích yếu làm hỏng cả chuỗi: \`acks=1\` có thể mất record khi leader chết dù consumer làm đúng.

## Ví dụ: chọn cho ba hệ thống
| Hệ thống | Lựa chọn | Lý do |
|---|---|---|
| Đo nhiệt độ mỗi giây | At-most-once chấp nhận được | Mẫu sau thay mẫu trước |
| Ghi nhận đơn hàng vào database | At-least-once và upsert theo mã đơn | Đích ngoài Kafka |
| Tính số dư từ topic giao dịch ra topic số dư | Streams exactly-once | Đọc và ghi đều trong Kafka |

## Kiểm thử đảm bảo
Đừng tin cấu hình: giết consumer giữa batch, ngắt mạng tới database, dừng một broker, rồi đối chiếu số đầu vào và đầu ra. Đó là cách duy nhất biết thiết kế giữ được lời hứa.

## Cần thêm ít nhất
Phần lớn hệ thống đạt yêu cầu với at-least-once cộng xử lý idempotent, đơn giản hơn transaction.

## Mẹo đề thi
- Đọc kỹ đích đến: trong Kafka hay ngoài Kafka. Đó thường là điểm phân biệt đáp án.
- "Ít code nhất, exactly-once, đọc và ghi Kafka" → Kafka Streams với \`exactly_once_v2\`.

## Bẫy thường gặp
- Cho rằng idempotent producer đồng nghĩa exactly-once đầu cuối.
- Dùng transaction cho việc gửi email.
`,
      focus: ['producer', 'in0', 'proc', 'out', 'rc'],
      adds: [],
      flows: [
        { label: 'Đường exactly-once trong Kafka', path: ['producer', 'in0', 'proc', 'out', 'rc'], ok: true, note: 'Idempotence, transaction và read_committed cùng phối hợp.' },
        { label: 'Transaction không bao được database', path: ['proc', 'txco', 'proc', 'db'], ok: true, note: 'Database cần cơ chế khử trùng riêng.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'crash-mid-transaction',
      title: 'Processor chết giữa transaction',
      question: 'Processor đã gửi record đầu ra nhưng chết trước khi commit. Downstream thấy gì?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'Commit trọn vẹn', path: ['in0', 'proc', 'out', 'txco', 'offsets'], ok: true, note: 'Đầu ra và offset cùng được commit.' }],
          explanation: 'Mỗi vòng là một transaction.',
        },
        {
          label: 'Processor chết',
          failed: ['proc'],
          flows: [{ label: 'App read_committed chờ', path: ['rc', 'out'], ok: false, note: 'Transaction còn mở nên LSO không tiến.' }],
          explanation: 'Record đã nằm trong log nhưng chưa có marker. Consumer read_committed không thấy; consumer read_uncommitted đã thấy.',
        },
        {
          label: 'Instance mới khởi động',
          failed: [],
          flows: [
            { label: 'initTransactions hủy phần dang dở', path: ['proc', 'txco', 'txlog'], ok: true, note: 'Cùng transactional.id nên instance cũ bị fence.' },
            { label: 'Xử lý lại từ offset cũ', path: ['in0', 'proc', 'out', 'rc'], ok: true, note: 'Kết quả hiện ra đúng một lần cho read_committed.' },
          ],
          explanation: 'Offset chưa được commit nên input được đọc lại; output của lần hỏng bị đánh dấu abort. Không restart thì coordinator cũng hủy sau transaction.timeout.ms.',
        },
      ],
    },
    {
      id: 'duplicate-db',
      title: 'Database bị ghi hai lần',
      question: 'Consumer ghi xong database rồi chết trước khi commit offset. Làm sao không trừ tiền hai lần?',
      steps: [
        {
          label: 'Không khử trùng',
          failed: [],
          flows: [
            { label: 'Ghi database', path: ['in0', 'proc', 'db'], ok: true, note: 'Lần một thành công.' },
            { label: 'Commit offset thất bại', path: ['proc', 'offsets'], ok: false, note: 'Process chết tại đây.' },
          ],
          explanation: 'Restart đọc lại cùng record và ghi database lần nữa: số dư sai.',
        },
        {
          label: 'Có bảng khử trùng',
          failed: [],
          flows: [{ label: 'Giao lại bị bỏ qua', path: ['in0', 'proc', 'dedup'], ok: false, note: 'id sự kiện đã tồn tại.' }],
          explanation: 'Việc giao lại vẫn xảy ra (at-least-once) nhưng hiệu ứng chỉ một lần. Điều kiện: ghi id và cập nhật số dư trong cùng database transaction.',
        },
      ],
    },
    {
      id: 'poison-record',
      title: 'Một record không xử lý được',
      question: 'Một đơn hàng thiếu trường bắt buộc khiến processor ném lỗi mãi. Làm gì để partition chạy tiếp?',
      steps: [
        {
          label: 'Lặp vô hạn',
          failed: [],
          flows: [{ label: 'Đọc lại cùng offset', path: ['in0', 'proc'], ok: false, note: 'Mọi record phía sau bị chặn.' }],
          explanation: 'Lỗi vĩnh viễn thì retry bao nhiêu lần cũng vậy.',
        },
        {
          label: 'Chuyển sang DLQ',
          failed: [],
          flows: [{ label: 'Cách ly rồi đi tiếp', path: ['in0', 'proc', 'dlq'], ok: true, note: 'Commit sau khi DLQ xác nhận.' }],
          explanation: 'Partition tiếp tục được xử lý, record lỗi còn nguyên để điều tra.',
        },
        {
          label: 'DLQ không ghi được',
          failed: ['dlq'],
          flows: [{ label: 'Gửi DLQ lỗi', path: ['proc', 'dlq'], ok: false, note: 'Không commit offset.' }],
          explanation: 'Nếu cứ commit thì record biến mất. Dừng partition và cảnh báo là lựa chọn an toàn.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'delivery-q1',
      domain: 2,
      stem: 'Consumer gọi commitSync() ngay sau poll(), rồi mới xử lý record. Đây là mức đảm bảo nào?',
      options: ['At-least-once', 'At-most-once', 'Exactly-once', 'Effectively-once'],
      answer: [1],
      why: [
        'At-least-once cần xử lý trước rồi mới commit.',
        'Chết trong lúc xử lý thì offset đã qua, record bị bỏ.',
        'Không có gì gắn kết việc xử lý với offset.',
        'Cần khử trùng ở đích, ở đây không có.',
      ],
    },
    {
      id: 'delivery-q2',
      domain: 1,
      stem: 'Mọi sự kiện của cùng một tài khoản phải được xử lý đúng thứ tự, topic có 24 partition. Thiết kế nào đúng?',
      options: [
        'Để key null và cho producer tự rải record đều',
        'Giảm topic xuống còn đúng một partition duy nhất',
        'Dùng mã tài khoản làm message key khi gửi',
        'Ghi thời gian vào header rồi sắp xếp ở consumer',
      ],
      answer: [2],
      why: [
        'Sự kiện của một tài khoản sẽ nằm ở nhiều partition.',
        'Không giảm partition được, và mất song song.',
        'Cùng key vào cùng partition, nơi Kafka giữ thứ tự.',
        'Phải đệm vô hạn và vẫn không chắc đúng.',
      ],
    },
    {
      id: 'delivery-q3',
      domain: 2,
      stem: 'Idempotent producer chống được trường hợp trùng nào?',
      options: [
        'Ứng dụng restart và gửi lại cùng sự kiện nghiệp vụ',
        'Ứng dụng bắt exception rồi tự gọi send() thêm lần nữa',
        'Consumer đọc lại record do chưa kịp commit offset',
        'Producer tự retry sau khi mất ack từ broker',
      ],
      answer: [3],
      why: [
        'Idempotence chỉ trong một phiên producer.',
        'Lần send() mới có sequence mới.',
        'Đó là phía consumer.',
        'Cùng producer ID và sequence nên broker bỏ bản lặp.',
      ],
    },
    {
      id: 'delivery-q4',
      domain: 2,
      stem: 'Trong vòng read-process-write dùng transaction, offset của input nên được commit bằng cách nào?',
      options: [
        'producer.sendOffsetsToTransaction() với groupMetadata()',
        'consumer.commitSync() ngay sau commitTransaction()',
        'Bật enable.auto.commit với chu kỳ rất ngắn',
        'consumer.commitAsync() trước khi beginTransaction()',
      ],
      answer: [0],
      why: [
        'Offset trở thành một phần của transaction.',
        'Hai thao tác rời nhau: chết ở giữa sẽ xử lý lại và ghi trùng.',
        'Offset tiến không phụ thuộc kết quả transaction.',
        'Offset tiến trước khi output được ghi: mất dữ liệu.',
      ],
    },
    {
      id: 'delivery-q5',
      domain: 2,
      stem: 'Downstream nhận cả record của những transaction đã abort. Nguyên nhân?',
      options: [
        'Producer chưa đặt acks=all cho các transaction',
        'Consumer đang dùng isolation.level mặc định',
        'Topic chưa bật cleanup.policy=compact',
        'Consumer đang bật enable.auto.commit',
      ],
      answer: [1],
      why: [
        'Transactional producer bắt buộc đã dùng acks=all.',
        'Mặc định read_uncommitted trả cả dữ liệu bị hủy.',
        'Compaction không liên quan tới abort.',
        'Auto commit ảnh hưởng offset, không ảnh hưởng việc lọc.',
      ],
    },
    {
      id: 'delivery-q6',
      domain: 3,
      stem: 'Consumer read_committed đột nhiên đứng ở một offset dù log end offset vẫn tăng. Giải thích hợp lý nhất?',
      options: [
        'Retention đã xóa hết dữ liệu phía sau offset đó',
        'Topic vừa được tăng partition nên consumer tạm dừng',
        'Có một transaction còn mở làm LSO không tiến',
        'fetch.min.bytes mặc định quá lớn so với lưu lượng',
      ],
      answer: [2],
      why: [
        'Khi đó consumer sẽ reset offset chứ không đứng.',
        'Partition hiện có vẫn đọc bình thường.',
        'read_committed không đọc quá LSO, tới khi transaction commit, abort hoặc hết hạn.',
        'Mặc định chỉ 1 byte.',
      ],
    },
    {
      id: 'delivery-q7',
      domain: 2,
      stem: 'Processor bắt được ProducerFencedException khi commitTransaction(). Nên làm gì?',
      options: [
        'Gọi abortTransaction() rồi tiếp tục vòng lặp',
        'Gọi commitTransaction() lại cho tới khi được',
        'Gọi initTransactions() lại trên cùng producer',
        'Đóng producer và dừng instance này lại',
      ],
      answer: [3],
      why: [
        'Producer đã bị fence, không dùng tiếp được.',
        'Retry không lấy lại được quyền.',
        'initTransactions() chỉ gọi một lần cho mỗi producer.',
        'Đã có instance mới dùng cùng transactional.id.',
      ],
    },
    {
      id: 'delivery-q8',
      domain: 1,
      stem: 'Consumer đọc sự kiện thanh toán và cập nhật PostgreSQL. Không được trừ tiền hai lần. Cách phù hợp?',
      options: [
        'Lưu id sự kiện unique trong cùng DB transaction',
        'Bật transactional.id cho producer của hệ thống nguồn',
        'Đặt acks=all và min.insync.replicas bằng 2',
        'Commit offset trước rồi mới cập nhật database',
      ],
      answer: [0],
      why: [
        'Giao lại vẫn xảy ra nhưng cập nhật chỉ có hiệu lực một lần.',
        'Kafka transaction không bao gồm PostgreSQL.',
        'Tăng độ bền, không khử trùng ở database.',
        'Tránh trùng nhưng có thể mất thanh toán.',
      ],
    },
    {
      id: 'delivery-q9',
      domain: 1,
      stem: 'Chọn HAI thiết lập cần cho consumer và processor trong pipeline exactly-once Kafka tới Kafka.',
      options: [
        'isolation.level=read_committed ở consumer',
        'enable.auto.commit=true ở consumer',
        'transactional.id ổn định ở producer của processor',
        'acks=1 ở producer để giảm latency',
        'auto.offset.reset=latest ở mọi consumer',
      ],
      answer: [0, 2],
      why: [
        'Để không đọc dữ liệu bị abort.',
        'Offset phải đi trong transaction.',
        'Cho phép ghi nguyên tử và fence instance cũ.',
        'Transaction đòi acks=all.',
        'Không liên quan tới exactly-once và có thể bỏ qua dữ liệu.',
      ],
    },
    {
      id: 'delivery-q10',
      domain: 2,
      stem: 'Producer đặt enable.idempotence=false, retries lớn, max.in.flight.requests.per.connection=5. Rủi ro nào có thể xảy ra?',
      options: [
        'Chỉ có thể mất record, không thể trùng hay đảo',
        'Có thể vừa trùng record vừa đảo thứ tự ghi',
        'Producer không khởi động được vì cấu hình sai',
        'Thứ tự vẫn được đảm bảo nhờ sequence number',
      ],
      answer: [1],
      why: [
        'Retry làm trùng được.',
        'Retry không khử trùng, và batch sau có thể vào trước batch gửi lại.',
        'Cấu hình này hợp lệ.',
        'Sequence number được broker dùng khi idempotence bật.',
      ],
    },
    {
      id: 'delivery-q11',
      domain: 2,
      stem: 'Một record luôn gây lỗi nghiệp vụ không thể sửa bằng retry. Không được mất nó. Xử lý thế nào?',
      options: [
        'Bỏ qua record, ghi một dòng log rồi commit',
        'Retry tại chỗ không giới hạn số lần thử',
        'Ghi record vào DLQ, chờ xác nhận rồi commit',
        'Reset offset của group về đầu partition',
      ],
      answer: [2],
      why: [
        'Log không phải nơi lưu dữ liệu để xử lý lại.',
        'Chặn partition mãi.',
        'Record được giữ lại và partition chạy tiếp.',
        'Xử lý lại mọi thứ rồi lại gặp record đó.',
      ],
    },
    {
      id: 'delivery-q12',
      domain: 3,
      stem: 'Chọn HAI đánh đổi đúng khi thay retry tại chỗ bằng retry topic.',
      options: [
        'Partition gốc không còn bị record lỗi chặn',
        'Thứ tự theo key được giữ chặt chẽ hơn trước',
        'Record lỗi có thể được xử lý sau record mới cùng key',
        'Không còn cần commit offset của topic gốc',
        'Kafka tự chuyển record sang retry topic cho consumer',
      ],
      answer: [0, 2],
      why: [
        'Consumer đi tiếp với record sau.',
        'Ngược lại, thứ tự bị phá.',
        'Đó là cái giá của việc tách record ra.',
        'Vẫn phải commit.',
        'Consumer thường phải tự ghi.',
      ],
    },
    {
      id: 'delivery-q13',
      domain: 1,
      stem: 'Ứng dụng Kafka Streams cần exactly-once từ topic vào tới topic ra với ít code nhất. Chọn gì?',
      options: [
        'Gọi initTransactions() thủ công trong từng processor',
        'Đặt processing.guarantee=exactly_once_v2',
        'Đặt processing.guarantee=at_least_once và replication 3',
        'Đặt max.in.flight.requests.per.connection=1',
      ],
      answer: [1],
      why: [
        'Streams tự quản lý transaction.',
        'Một config bật transaction cho cả topology.',
        'Vẫn có thể trùng khi lỗi.',
        'Chỉ ảnh hưởng thứ tự khi không idempotent.',
      ],
    },
  ],
};
