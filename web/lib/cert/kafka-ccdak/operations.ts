// Chặng vận hành phía developer (CCDAK). Số liệu tra từ kafka.apache.org/44 ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'operations',
  title: 'Bảo mật, giám sát, tuning và test',
  summary: 'TLS, SASL, ACL, quota, metric và consumer lag, tuning, chọn số partition, nâng cấp 4.x và kiểm thử ứng dụng.',
  nodes: [
    { id: 'kcluster', kind: 'group', label: 'Kafka cluster', at: [1.5, -1], size: [11, 8], info: 'Broker chạy KRaft, không còn ZooKeeper từ 4.0.' },
    { id: 'cgroup', kind: 'group', label: 'Consumer group', at: [0, 6], size: [7, 2.6], info: 'Các consumer cùng group.id chia nhau partition.' },
    { id: 'b1', kind: 'ec2', label: 'Broker 1', at: [-2, 0], info: 'Nhận request của client, giữ leader một số partition.' },
    { id: 'b2', kind: 'ec2', label: 'Broker 2', at: [1.5, 0], info: 'Broker thứ hai.' },
    { id: 'b3', kind: 'ec2', label: 'Broker 3', at: [5, 0], info: 'Broker thứ ba.' },
    { id: 'p0', kind: 'queue', label: 'orders-P0 (leader)', at: [-2, -3], info: 'Partition 0 của topic orders.' },
    { id: 'p1', kind: 'queue', label: 'orders-P1 (leader)', at: [1.5, -3], info: 'Partition 1.' },
    { id: 'p2', kind: 'queue', label: 'orders-P2 (leader)', at: [5, -3], info: 'Partition 2.' },
    { id: 'acl', kind: 'guard', label: 'ACL authorizer', at: [-2, 2], info: 'Kiểm principal có quyền trên resource hay không.' },
    { id: 'quota', kind: 'guard', label: 'Quota', at: [1.5, 2], info: 'Giới hạn băng thông và thời gian xử lý theo user hoặc client-id.' },
    { id: 'kraft', kind: 'guard', label: 'KRaft quorum', at: [5, 2], info: 'Controller giữ metadata, gồm cả ACL và quota.' },
    { id: 'keys', kind: 'key', label: 'Keystore/Truststore', at: [-6, -0.5], info: 'Chứng chỉ và khoá của client, danh sách CA được tin.' },
    { id: 'prod', kind: 'function', label: 'Producer', at: [-8.5, -2.5], info: 'Ứng dụng ghi vào topic orders.' },
    { id: 'rogue', kind: 'user', label: 'Client lạ', at: [-8.5, 2], info: 'Client không có chứng thực hoặc không có quyền.' },
    { id: 'c1', kind: 'function', label: 'Consumer 1', at: [-2, 6], info: 'Thành viên của consumer group.' },
    { id: 'c2', kind: 'function', label: 'Consumer 2', at: [1.5, 6], info: 'Thành viên thứ hai.' },
    { id: 'lag', kind: 'monitor', label: 'Consumer lag', at: [6, 6], info: 'Khoảng cách giữa log end offset và offset đã commit.' },
    { id: 'metrics', kind: 'monitor', label: 'Metric và cảnh báo', at: [9, 0], info: 'Thu thập JMX metric của broker và client.' },
    { id: 'itest', kind: 'container', label: 'Integration test', at: [-7.5, 6], info: 'Test chạy với broker thật tạm thời.' },
  ],
  lessons: [
    {
      id: 'tls',
      title: '1. Mã hoá và mTLS',
      body: `
## security.protocol
| Giá trị | Mã hoá | Xác thực client |
|---|---|---|
| \`PLAINTEXT\` (mặc định) | Không | Không |
| \`SSL\` | TLS | Tuỳ chọn, bằng chứng chỉ (mTLS) |
| \`SASL_PLAINTEXT\` | Không | SASL |
| \`SASL_SSL\` | TLS | SASL |

## Cấu hình client chỉ cần TLS

~~~properties
security.protocol=SSL
ssl.truststore.location=/etc/kafka/truststore.jks
ssl.truststore.password=<password>
~~~

**Truststore** chứa CA để client tin broker.

## Thêm mTLS
Broker đặt \`ssl.client.auth=required\`, client thêm:

~~~properties
ssl.keystore.location=/etc/kafka/client.keystore.jks
ssl.keystore.password=<password>
ssl.key.password=<password>
~~~

**Keystore** chứa khoá riêng và chứng chỉ của chính client.

| ssl.client.auth | Hành vi |
|---|---|
| \`none\` | Không đòi chứng chỉ |
| \`requested\` | Xin, thiếu vẫn cho vào: cảm giác an toàn giả |
| \`required\` | Bắt buộc |

## Hostname verification
\`ssl.endpoint.identification.algorithm\` mặc định \`https\`, bật từ 2.0: tên trong chứng chỉ (SAN) phải khớp địa chỉ broker client kết nối tới. Đặt chuỗi rỗng để tắt chỉ nên dùng khi thử nghiệm, vì mở đường cho tấn công giả mạo.

## TLS không mã hoá cái gì
TLS bảo vệ dữ liệu **trên đường truyền**. Dữ liệu trong log trên đĩa broker không được Kafka mã hoá; cần thì mã hoá đĩa hoặc mã hoá ở producer.

## Chi phí
TLS tốn CPU và làm broker mất lợi thế zero-copy khi gửi dữ liệu cho consumer.

## Chuyển đổi không gián đoạn
Broker mở được nhiều listener cùng lúc, ví dụ PLAINTEXT ở cổng 9092 và SSL ở cổng 9093. Bật listener mới, chuyển dần client sang, rồi mới đóng listener cũ. Cách này áp dụng tương tự khi thêm SASL. Chứng chỉ có hạn dùng: theo dõi ngày hết hạn, vì chứng chỉ hết hạn làm mọi kết nối mới thất bại cùng một lúc.

## Mẹo đề thi
- "SSL handshake failed, không tin chứng chỉ" → kiểm truststore.
- "Broker đòi chứng chỉ client" → keystore.
- "Lỗi sau khi đổi sang gọi bằng IP" → SAN không khớp.

## Bẫy thường gặp
- Lẫn truststore và keystore.
- Nghĩ bật TLS là đã phân quyền. Phân quyền là việc của ACL.
`,
      focus: ['prod', 'keys', 'b1'],
      adds: ['kcluster', 'b1', 'b2', 'b3', 'p0', 'p1', 'p2', 'prod', 'keys', 'rogue'],
      flows: [
        { label: 'TLS handshake rồi produce', path: ['prod', 'keys', 'b1', 'p0'], ok: true, note: 'Client kiểm chứng chỉ broker bằng truststore.' },
        { label: 'Client không có chứng chỉ', path: ['rogue', 'b1'], ok: false, note: 'ssl.client.auth=required nên kết nối bị từ chối.' },
      ],
    },
    {
      id: 'sasl',
      title: '2. Xác thực bằng SASL',
      body: `
## Cơ chế
| sasl.mechanism | Đặc điểm |
|---|---|
| \`PLAIN\` | Username và password, **chỉ dùng cùng TLS** |
| \`SCRAM-SHA-256\`, \`SCRAM-SHA-512\` | Challenge-response; credential nằm trong metadata log KRaft |
| \`GSSAPI\` | Kerberos, hợp doanh nghiệp đã có Active Directory hoặc KDC |
| \`OAUTHBEARER\` | Token OAuth 2; bản mặc định dùng JWT không ký, **chỉ để thử** |

## Cấu hình client SCRAM

~~~properties
security.protocol=SASL_SSL
sasl.mechanism=SCRAM-SHA-512
sasl.jaas.config=org.apache.kafka.common.security.scram.ScramLoginModule required username="orders-app" password="<password>";
~~~

\`sasl.jaas.config\` cho mỗi client một danh tính riêng trong cùng JVM, và được ưu tiên hơn file JAAS tĩnh.

## Tạo user SCRAM

~~~bash
bin/kafka-configs.sh --bootstrap-server broker:9092 --command-config admin.properties \\
  --alter --entity-type users --entity-name orders-app \\
  --add-config 'SCRAM-SHA-512=[password=<password>]'
~~~

Thêm, đổi, xoá user **không cần restart broker**. Số vòng lặp mặc định 4096.

## Delegation token
Token ngắn hạn dựa trên SCRAM, để phát cho nhiều worker mà không chia keytab hay keystore. Mặc định phải renew mỗi 24 giờ, tối đa 7 ngày.

## Ví dụ chọn
| Bối cảnh | Lựa chọn |
|---|---|
| Đội nhỏ, muốn tự quản user trong Kafka | SCRAM với SASL_SSL |
| Đã có Kerberos | GSSAPI |
| Đã có IdP OAuth | OAUTHBEARER với callback production |
| Đã có PKI | mTLS |

## Principal sinh ra từ đâu
Sau khi xác thực, broker có một principal dạng User:tên. Với SCRAM và PLAIN đó là username; với mTLS đó là tên lấy từ chứng chỉ; với Kerberos là tên rút ra từ principal Kerberos. ACL và quota đều gắn vào principal này, nên mỗi ứng dụng nên có danh tính riêng thay vì dùng chung một tài khoản. Dùng chung thì không thể thu hồi quyền của một ứng dụng mà không ảnh hưởng ứng dụng khác.

## Mẹo đề thi
- "Đổi mật khẩu, thêm user không restart" → SCRAM.
- "PLAIN qua mạng" → phải là \`SASL_SSL\`.

## Bẫy thường gặp
- \`SASL_PLAINTEXT\` với PLAIN trong production: mật khẩu đi trần.
- Nhầm xác thực (bạn là ai) với phân quyền (bạn được làm gì): sai mật khẩu ra lỗi authentication, thiếu quyền ra lỗi authorization.
- Commit mật khẩu trong file cấu hình vào git.
`,
      focus: ['prod', 'b1', 'kraft'],
      adds: ['kraft'],
      flows: [
        { label: 'SCRAM qua TLS', path: ['prod', 'b1', 'kraft'], ok: true, note: 'Broker đối chiếu với credential trong metadata.' },
        { label: 'Sai mật khẩu', path: ['rogue', 'b1'], ok: false, note: 'Xác thực thất bại, chưa tới bước xét quyền.' },
      ],
    },
    {
      id: 'acl',
      title: '3. Phân quyền bằng ACL',
      body: `
## Bật authorizer (KRaft)

~~~properties
authorizer.class.name=org.apache.kafka.metadata.authorizer.StandardAuthorizer
super.users=User:admin;User:ops
~~~

Đặt trên mọi node. ACL lưu trong metadata log. \`super.users\` ngăn cách bằng dấu chấm phẩy.

## Mặc định là chặn
Resource không có ACL nào thì chỉ super user truy cập được. \`allow.everyone.if.no.acl.found=true\` mở các resource đó cho mọi người, **không nên** ở production. Có cả allow và deny cho cùng principal thì **deny thắng**.

## Cấp quyền

~~~bash
bin/kafka-acls.sh --bootstrap-server broker:9092 --command-config admin.properties \\
  --add --allow-principal User:orders-app --producer --topic orders

bin/kafka-acls.sh --bootstrap-server broker:9092 --command-config admin.properties \\
  --add --allow-principal User:billing --consumer --topic orders --group billing
~~~

| Cờ tiện ích | Cấp gì |
|---|---|
| \`--producer\` | WRITE, DESCRIBE, CREATE trên topic |
| \`--consumer\` | READ, DESCRIBE trên topic và **READ trên group** |

## Resource và pattern
Resource gồm topic, group, cluster, transactional id, delegation token. \`--resource-pattern-type\` là \`literal\` (mặc định) hoặc \`prefixed\`; ví dụ prefixed \`billing-\` áp dụng cho mọi topic bắt đầu bằng chuỗi đó.

Producer có transaction cần thêm quyền trên **TransactionalId**. Ứng dụng Kafka Streams cần quyền trên topic vào, ra, group và internal topic có tiền tố \`application.id\`: cấp ACL prefixed là gọn nhất.

## Lỗi thường thấy
| Exception | Thiếu gì |
|---|---|
| \`TopicAuthorizationException\` | Quyền trên topic |
| \`GroupAuthorizationException\` | READ trên consumer group |
| \`TransactionalIdAuthorizationException\` | Quyền trên transactional id |

## Xem và thu hồi
Dùng --list kèm --topic để xem quyền đang có trên một topic, và --remove với đúng bộ tham số đã cấp để thu hồi. Thay đổi có hiệu lực mà không cần restart broker. Nên quản lý lệnh cấp quyền bằng script trong git để biết ai được cấp gì, vì sao, và dựng lại được trên môi trường khác. Với cluster nhiều đội, đặt tên topic theo tiền tố của đội giúp cấp quyền prefixed gọn hơn.

## Mẹo đề thi
- "Consumer có READ topic nhưng vẫn bị từ chối" → thiếu READ trên group.
- "Nhiều topic cùng tiền tố" → prefixed.

## Bẫy thường gặp
- Cấp \`--topic '*'\` cho tiện: phá nguyên tắc ít quyền nhất.
- Bật authorizer mà quên quyền cho chính các broker và admin.
`,
      focus: ['acl', 'b1', 'p0', 'c1'],
      adds: ['acl', 'cgroup', 'c1', 'c2'],
      flows: [
        { label: 'Producer có quyền WRITE', path: ['prod', 'b1', 'acl', 'p0'], ok: true, note: 'Principal khớp rule allow.' },
        { label: 'Client lạ đọc topic', path: ['rogue', 'b1', 'acl'], ok: false, note: 'Không có ACL nên bị từ chối theo mặc định.' },
      ],
    },
    {
      id: 'quota',
      title: '4. Quota',
      body: `
## Vì sao cần
Một client chạy lỗi (vòng lặp gửi liên tục, đọc lại toàn bộ lịch sử) có thể chiếm hết băng thông broker. Quota giữ công bằng giữa các ứng dụng.

## Loại quota
| Khoá | Giới hạn |
|---|---|
| \`producer_byte_rate\` | Byte/giây ghi vào |
| \`consumer_byte_rate\` | Byte/giây đọc ra |
| \`request_percentage\` | Phần trăm thời gian của network và I/O thread |

Mặc định **không giới hạn**. Băng thông được tính **theo từng broker**: quota 10 MB/s, client nói chuyện đều với 3 broker thì tổng có thể tới khoảng 30 MB/s.

## Áp cho ai
Theo **user** (principal), **client-id**, hoặc cặp cả hai; có thể đặt mặc định. Quy tắc cụ thể nhất thắng: cặp (user, client-id) hơn user, user hơn client-id. Các client chung một nhóm quota **chia nhau** giới hạn.

## Cấu hình

~~~bash
bin/kafka-configs.sh --bootstrap-server broker:9092 --alter \\
  --add-config 'producer_byte_rate=1048576,consumer_byte_rate=2097152' \\
  --entity-type users --entity-name orders-app --entity-type clients --entity-name batch-import
~~~

Áp dụng ngay, không cần restart broker. \`--entity-default\` đặt mặc định.

## Vượt quota thì sao
Broker **không trả lỗi**. Nó tính độ trễ cần thiết, trả cho client và tạm ngưng đọc kết nối đó. Client thấy throughput bị ghìm, latency tăng. Producer gửi nhanh hơn mức được phép thì buffer đầy, \`send()\` bị chặn tới \`max.block.ms\` (mặc định 60 giây) rồi ném timeout.

Kiểm bằng metric throttle time của client, ví dụ \`produce-throttle-time-avg\`.

## Ví dụ
Job nạp lại dữ liệu 100 MB/s làm API thanh toán chậm. Đặt client-id riêng cho job và quota 20 MB/s: job lâu hơn 5 lần, API không bị ảnh hưởng.

## Giới hạn request_percentage
Quota băng thông không chặn được client gửi hàng nghìn request nhỏ liên tục, vì mỗi request tốn CPU nhưng rất ít byte. request_percentage giới hạn phần thời gian của network thread và I/O thread dành cho một nhóm client, nên bổ sung cho quota băng thông. Giá trị 100 tương ứng toàn bộ một thread.

## Mẹo đề thi
- "Ngăn một ứng dụng chiếm băng thông" → quota.
- "Latency tăng, không có lỗi nào" → nghi throttle.

## Bẫy thường gặp
- Nghĩ quota là tổng toàn cluster.
- Nhầm quota với ACL: quota giới hạn mức độ, ACL quyết định được hay không.
`,
      focus: ['quota', 'prod', 'b1', 'b2'],
      adds: ['quota'],
      flows: [
        { label: 'Trong hạn mức', path: ['prod', 'quota', 'b1', 'p0'], ok: true, note: 'Request được xử lý bình thường.' },
        { label: 'Vượt hạn mức', path: ['prod', 'quota'], ok: false, note: 'Kết nối bị tạm ngưng, không phải bị từ chối vĩnh viễn.' },
      ],
    },
    {
      id: 'monitoring',
      title: '5. Metric và consumer lag',
      body: `
## Broker (JMX)
| Metric | Bình thường |
|---|---|
| \`UnderReplicatedPartitions\` | 0 |
| \`UnderMinIsrPartitionCount\` | 0; lớn hơn 0 thì producer \`acks=all\` bị lỗi |
| \`OfflinePartitionsCount\` | 0; partition không có leader |
| \`ActiveControllerCount\` | Tổng toàn cluster đúng bằng 1 |
| \`RequestHandlerAvgIdlePercent\` | Càng gần 0 càng quá tải |

## Client
| Phía | Metric | Ý nghĩa |
|---|---|---|
| Producer | \`record-error-rate\` | Gửi thất bại |
| Producer | \`request-latency-avg\` | Thời gian broker trả lời |
| Producer | \`batch-size-avg\` | Batch có đầy không |
| Producer | \`bufferpool-wait-ratio\` | Phải chờ bộ nhớ đệm |
| Consumer | \`records-lag-max\` | Lag lớn nhất trong các partition |
| Consumer | \`failed-rebalance-total\` | Rebalance lỗi |

## Consumer lag
Lag = log end offset trừ offset đã commit, tính cho từng partition.

~~~bash
bin/kafka-consumer-groups.sh --bootstrap-server broker:9092 \\
  --describe --group billing
~~~

| PARTITION | CURRENT-OFFSET | LOG-END-OFFSET | LAG |
|---|---|---|---|
| 0 | 1200 | 1210 | 10 |
| 1 | 900 | 5900 | 5000 |

Đọc thế nào:
- Lag **một** partition tăng → hot key, hoặc consumer giữ partition đó chậm.
- Lag **mọi** partition tăng → tổng năng lực tiêu thụ không đủ.

\`records-lag-max\` đo trong tiến trình consumer: consumer chết thì không còn số, nên cần theo dõi thêm từ phía broker hoặc công cụ ngoài.

## Rebalance liên tục
Xử lý một lô quá \`max.poll.interval.ms\` (mặc định 300000) thì consumer bị loại. Giảm \`max.poll.records\` (mặc định 500) hoặc tăng thời hạn.

## Reset offset
Consumer phải dừng. Mặc định là \`--dry-run\`, thêm \`--execute\` mới ghi.

## Cảnh báo theo tầng
Ưu tiên đánh thức người trực khi có offline partition hoặc under min ISR. Under-replicated kéo dài và lag tăng liên tục là cảnh báo cần xử lý trong giờ.

## Mẹo đề thi
- "Theo dõi consumer có theo kịp không" → consumer lag.
- "Không còn leader" → offline partitions.

## Bẫy thường gặp
- Chỉ cảnh báo giá trị lag tuyệt đối mà không xem xu hướng.
`,
      focus: ['metrics', 'lag', 'c1', 'c2', 'b1'],
      adds: ['metrics', 'lag'],
      flows: [
        { label: 'Broker xuất metric', path: ['b3', 'metrics'], ok: true, note: 'Thu qua JMX.' },
        { label: 'Theo dõi lag của group', path: ['p1', 'c2', 'lag'], ok: true, note: 'So offset đã commit với log end offset.' },
      ],
    },
    {
      id: 'tuning',
      title: '6. Tuning throughput và latency',
      body: `
## Producer
| Cấu hình | Mặc định | Tăng throughput | Giảm latency |
|---|---|---|---|
| \`linger.ms\` | 5 | 10-100 | 0-5 |
| \`batch.size\` | 16384 | 64 KB trở lên | giữ nguyên |
| \`compression.type\` | none | lz4, zstd | cân nhắc CPU |
| \`acks\` | all | giữ all nếu cần bền | 1 nếu chấp nhận rủi ro mất |
| \`buffer.memory\` | 32 MiB | tăng khi hay chờ buffer | ít ảnh hưởng |

Nén theo **cả batch** nên batch càng đầy nén càng tốt. \`enable.idempotence\` mặc định \`true\`, giữ nguyên.

~~~properties
linger.ms=50
batch.size=131072
compression.type=zstd
~~~

## Consumer
| Cấu hình | Mặc định | Tác dụng |
|---|---|---|
| \`fetch.min.bytes\` | 1 | Tăng để gom nhiều hơn mỗi lần fetch |
| \`fetch.max.wait.ms\` | 500 | Chờ tối đa khi chưa đủ byte |
| \`max.partition.fetch.bytes\` | 1 MiB | Trần mỗi partition |
| \`max.poll.records\` | 500 | Số record mỗi \`poll()\` |

\`fetch.min.bytes=1\` cho latency thấp; tăng lên 100 KB giảm số request và tải broker, đổi lại chờ lâu hơn khi lưu lượng ít. \`max.poll.records\` không đổi lượng tải qua mạng, chỉ chia nhỏ việc xử lý.

\`client.rack\` cho phép đọc từ replica gần nhất nếu broker cấu hình replica selector, giảm phí chéo AZ.

## Thời hạn gửi
\`delivery.timeout.ms\` (mặc định 120000) là trần cho cả chờ batch, gửi và retry. Nên chỉnh giá trị này thay vì \`retries\`.

## Ví dụ
10.000 record/giây, mỗi record 1 KB, 1 partition. \`linger.ms=5\` cho khoảng 50 record mỗi batch về thời gian, nhưng \`batch.size\` 16 KB đầy sau khoảng 16 record. Tăng \`batch.size\` lên 64 KB giúp số batch giảm khoảng 3 lần.

## Mẹo đề thi
- "Throughput cao, băng thông mạng đắt" → nén và batch lớn.
- "Latency thấp nhất" → linger nhỏ, \`fetch.min.bytes=1\`.
- "Đo trước khi chỉnh" → \`kafka-producer-perf-test.sh\`.

## Bẫy thường gặp
- Tăng \`linger.ms\` rất lớn mà không tăng \`batch.size\`: batch đầy vẫn gửi ngay, không được lợi.
- Đặt \`acks=0\` rồi ngạc nhiên khi mất dữ liệu không báo lỗi.
`,
      focus: ['prod', 'p0', 'c1', 'metrics'],
      adds: [],
      flows: [
        { label: 'Batch đầy, nén, gửi', path: ['prod', 'b1', 'p0'], ok: true, note: 'Ít request hơn cho cùng lượng dữ liệu.' },
        { label: 'Consumer fetch theo lô', path: ['p0', 'b1', 'c1'], ok: true, note: 'fetch.min.bytes và fetch.max.wait.ms quyết định độ đầy.' },
      ],
    },
    {
      id: 'partition',
      title: '7. Chọn số partition',
      body: `
## Partition quyết định gì
- Mức song song tối đa của một consumer group.
- Phạm vi bảo đảm thứ tự (chỉ **trong một partition**).
- Số leader và file phải quản lý trên broker.

## Công thức ước lượng
Kinh nghiệm phổ biến, không phải quy tắc chính thức của Apache Kafka:

**partition ≥ max(T / p, T / c)**

trong đó T là throughput mong muốn, p là throughput một partition phía producer, c là phía consumer. **p và c phải đo trên hệ thống của bạn**.

Ví dụ: T = 60 MB/s, p = 20 MB/s, c = 5 MB/s. Cần max(3, 12) = **12** partition. Dự phòng tăng trưởng thì chọn 18 hoặc 24.

## Tăng partition có giá

~~~bash
bin/kafka-topics.sh --bootstrap-server broker:9092 \\
  --alter --topic orders --partitions 24
~~~

| Vấn đề | Chi tiết |
|---|---|
| Key đổi chỗ | \`hash(key) % số partition\` đổi, thứ tự theo key bị gián đoạn |
| Dữ liệu cũ | **Không** được chia lại |
| Consumer \`latest\` | Có thể bỏ sót record ghi vào partition mới trước khi phát hiện ra |
| Không giảm được | Kafka không hỗ trợ giảm số partition |

Không tự tăng partition của internal topic như \`__consumer_offsets\`.

## Key lệch
Một customer chiếm 80% lưu lượng thì 1 partition nóng; thêm partition không giúp. Đổi cách chọn key (key ghép) nếu chấp nhận thứ tự hẹp hơn.

## Quá nhiều partition
Tốn bộ nhớ, file handle, kéo dài failover và rebalance, batch nhỏ đi vì dữ liệu bị chia mỏng.

## Share group
Từ 4.2, share group cho nhiều consumer cùng đọc một partition, nên số consumer có thể vượt số partition, đổi lại không còn bảo đảm thứ tự như consumer group.

## Mẹo đề thi
- "12 consumer, 6 partition" → 6 consumer rảnh.
- "Cần thứ tự theo đơn hàng" → key là order id, không phải 1 partition cho cả topic.

## Bẫy thường gặp
- Tăng partition cho topic có key đang dùng KTable hoặc join: phá co-partitioning và state.
`,
      focus: ['p0', 'p1', 'p2', 'c1', 'c2'],
      adds: [],
      flows: [
        { label: 'Partition chia cho consumer', path: ['p0', 'c1'], ok: true, note: 'Mỗi partition có đúng một consumer trong group.' },
        { label: 'Thêm một consumer', path: ['p2', 'c2'], ok: true, note: 'Partition được chia lại cho các thành viên.' },
      ],
    },
    {
      id: 'upgrade',
      title: '8. Nâng cấp lên Kafka 4.x',
      body: `
## Thay đổi lớn ở 4.0
| Thay đổi | Hệ quả |
|---|---|
| Bỏ ZooKeeper, chỉ KRaft | Cluster ZooKeeper phải migrate qua 3.9.x trước |
| Java | Client và Streams cần **11+**; broker, Connect, tool cần **17+** |
| Bỏ protocol cũ | Client và broker nên từ 2.1; 3.x tương thích đầy đủ, 2.1-2.8 một phần |
| \`--zookeeper\` | Dùng \`--bootstrap-server\` |
| \`linger.ms\` mặc định | 0 thành 5 |

## API đã gỡ
| Đã gỡ | Thay bằng |
|---|---|
| \`poll(long)\` | \`poll(Duration)\` |
| \`committed(TopicPartition)\` | \`committed(Set)\` |
| \`DefaultPartitioner\`, \`UniformStickyPartitioner\` | Bỏ cấu hình partitioner để dùng mặc định |
| \`Admin.alterConfigs\` | \`incrementalAlterConfigs\` |
| \`sendOffsetsToTransaction(Map, String)\` | Truyền \`ConsumerGroupMetadata\` |

## Rolling upgrade tới 4.4
1. Cluster phải ở KRaft, software và metadata version từ 3.3.x.
2. Nâng từng broker: tắt, thay phiên bản, khởi động, kiểm tra.
3. Theo dõi một thời gian khi mọi broker đã lên.
4. Chốt feature level:

~~~bash
bin/kafka-features.sh --bootstrap-server broker:9092 upgrade --release-version 4.4
~~~

Sau bước 4, metadata của 4.4 **không hạ xuống được** vì có thay đổi metadata. Vì vậy đừng chốt ngay.

## Giao thức mới là tuỳ chọn
| Tính năng | Bật |
|---|---|
| Consumer rebalance protocol (KIP-848) | \`group.protocol=consumer\` phía client |
| Streams rebalance protocol | \`group.protocol=streams\` |

Với \`consumer\`, các cấu hình \`partition.assignment.strategy\`, \`session.timeout.ms\`, \`heartbeat.interval.ms\` phía client không còn áp dụng.

## Deprecated đáng chú ý ở 4.4
\`broker.id\` thay bằng \`node.id\`; \`kafka-broker-api-versions.sh\` thay bằng \`kafka-cluster.sh api-versions\`.

## Kiểm trước khi nâng
Xác nhận phiên bản Java trên mọi máy, rà công cụ vận hành còn dùng cờ cũ như --zookeeper hoặc cấu hình đã bị gỡ, và liệt kê phiên bản client đang kết nối. Thử toàn bộ quy trình ở môi trường staging với cùng cấu hình bảo mật. Theo dõi under-replicated partitions sau mỗi broker: chỉ chuyển sang broker kế tiếp khi chỉ số này trở về 0.

## Mẹo đề thi
- "Ứng dụng Java 8 sau nâng cấp client 4.x" → phải nâng Java.
- "Muốn còn đường lui" → chưa chạy lệnh nâng release version.

## Bẫy thường gặp
- Chốt metadata version ngay trong lúc còn đang rolling.
- Không rà thư viện cũ còn gọi API đã gỡ: lỗi \`NoSuchMethodError\` lúc chạy.
`,
      focus: ['b1', 'b2', 'b3', 'kraft'],
      adds: [],
      flows: [
        { label: 'Client 3.x nói chuyện với broker 4.x', path: ['prod', 'b2', 'p1'], ok: true, note: 'Tương thích hai chiều giữa 3.x và 4.x.' },
        { label: 'Công cụ dùng --zookeeper', path: ['prod', 'kraft'], ok: false, note: 'Tuỳ chọn này không còn tồn tại.' },
      ],
    },
    {
      id: 'testing',
      title: '9. Kiểm thử ứng dụng Kafka',
      body: `
## Ba tầng test
| Tầng | Công cụ | Kiểm gì |
|---|---|---|
| Unit | \`MockProducer\`, \`MockConsumer\` | Logic của bạn |
| Unit Streams | \`TopologyTestDriver\` | Topology |
| Integration | Broker thật tạm thời (container) | Cấu hình, serializer, rebalance, transaction, ACL |

## MockProducer

~~~java
MockProducer<String, String> producer = new MockProducer<>(
    false, null, new StringSerializer(), new StringSerializer());
service.publish(producer, order);

assertEquals("orders", producer.history().get(0).topic());
producer.errorNext(new TimeoutException());
~~~

Tham số đầu là \`autoComplete\`. Đặt \`false\` để tự quyết định: \`completeNext()\` cho thành công, \`errorNext()\` cho lỗi, nhờ đó test được nhánh xử lý lỗi trong callback.

## MockConsumer

~~~java
MockConsumer<String, String> consumer = new MockConsumer<>("earliest");
TopicPartition tp = new TopicPartition("orders", 0);
consumer.subscribe(List.of("orders"));
consumer.rebalance(List.of(tp));
consumer.updateBeginningOffsets(Map.of(tp, 0L));
consumer.addRecord(new ConsumerRecord<>("orders", 0, 0L, "k", "v"));
~~~

\`addRecord\` chỉ được với partition đã gán, nên gọi \`rebalance\` hoặc \`assign\` trước. \`schedulePollTask\` chạy một việc bên trong lần \`poll\` kế tiếp. Constructor nhận \`OffsetResetStrategy\` đã deprecated từ 4.0.

## Mock không kiểm được
Phân công thật của group, retry qua mạng, \`acks\` và ISR, quyền ACL, tương thích schema với Schema Registry.

## Công cụ dòng lệnh khi gỡ lỗi

~~~bash
bin/kafka-console-consumer.sh --bootstrap-server broker:9092 \\
  --topic orders --from-beginning --max-messages 5
~~~

Kết nối cluster có bảo mật thì thêm \`--command-config client.properties\` (tên cờ mới từ 4.2).

## Kiểm bằng broker tạm
Integration test nên tạo topic với số partition giống production, chạy với đúng serializer và, nếu có, cùng cơ chế bảo mật. Kiểm cả đường lỗi: tắt broker để xem retry, gửi record sai schema để xem xử lý, khởi động lại consumer để xem nó đọc tiếp từ offset đã commit. Chạy ít test ở tầng này vì chậm hơn nhiều.

## Mẹo đề thi
- "Test nhánh lỗi của callback send" → MockProducer với autoComplete false.
- "Test join và window" → TopologyTestDriver.
- "Kiểm cấu hình bảo mật thật" → integration test.

## Bẫy thường gặp
- Test dùng chung topic và group giữa các lần chạy: offset cũ làm kết quả chập chờn. Đặt tên ngẫu nhiên.
- Dùng \`Thread.sleep\` cố định để chờ consumer thay vì chờ tới điều kiện.
`,
      focus: ['itest', 'b1', 'prod'],
      adds: ['itest'],
      flows: [
        { label: 'Integration test với broker thật', path: ['itest', 'b1', 'p0'], ok: true, note: 'Kiểm được serializer, cấu hình và phân quyền.' },
        { label: 'Test thiếu quyền bị chặn', path: ['itest', 'b1', 'acl'], ok: false, note: 'Đây là lỗi mà mock không bao giờ lộ ra.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'lag-tang',
      title: 'Consumer lag tăng dần',
      question: 'Lag của group billing tăng liên tục. Nguyên nhân nằm ở đâu?',
      steps: [
        {
          label: 'Một consumer chết',
          failed: ['c2'],
          flows: [
            { label: 'Consumer 1 gánh cả ba partition', path: ['p1', 'c1', 'lag'], ok: true, note: 'Rebalance chuyển partition sang consumer còn lại.' },
          ],
          explanation: 'Không mất dữ liệu, nhưng năng lực giảm một nửa nên lag tăng trên mọi partition. Xử lý: khôi phục instance.',
        },
        {
          label: 'Đủ consumer, một partition nóng',
          failed: [],
          flows: [
            { label: 'P0 dồn record', path: ['prod', 'b1', 'p0'], ok: true, note: 'Một key chiếm phần lớn lưu lượng.' },
            { label: 'P1 vẫn kịp', path: ['p1', 'c2', 'lag'], ok: true, note: 'Lag gần 0.' },
          ],
          explanation: 'Thêm consumer không giúp: một partition chỉ cho một consumer trong group. Phải xem lại key hoặc tăng tốc xử lý.',
        },
        {
          label: 'Xử lý quá chậm, bị loại khỏi group',
          failed: [],
          flows: [{ label: 'Vượt max.poll.interval.ms', path: ['p2', 'c1'], ok: false, note: 'Consumer rời group, lô đang xử lý sẽ được đọc lại.' }],
          explanation: 'Rebalance lặp lại và lag không giảm. Giảm max.poll.records hoặc tăng max.poll.interval.ms, và tối ưu phần xử lý.',
        },
      ],
    },
    {
      id: 'mat-broker',
      title: 'Mất một broker',
      question: 'Topic replication factor 3, min.insync.replicas=2, producer acks=all. Broker 1 chết rồi broker 2 chết thì sao?',
      steps: [
        {
          label: 'Đủ ba broker',
          failed: [],
          flows: [{ label: 'Ghi bình thường', path: ['prod', 'b1', 'p0'], ok: true, note: 'ISR có 3 replica.' }],
          explanation: 'UnderReplicatedPartitions bằng 0.',
        },
        {
          label: 'Broker 1 chết',
          failed: ['b1'],
          flows: [{ label: 'Leader mới ở broker 2', path: ['prod', 'b2', 'p0'], ok: true, note: 'ISR còn 2, vẫn đạt min.insync.replicas.' }],
          explanation: 'UnderReplicatedPartitions lớn hơn 0: cảnh báo, chưa gián đoạn.',
        },
        {
          label: 'Broker 2 cũng chết',
          failed: ['b1', 'b2'],
          flows: [{ label: 'Ghi bị từ chối', path: ['prod', 'b3'], ok: false, note: 'ISR còn 1: NotEnoughReplicas.' }],
          explanation: 'UnderMinIsrPartitionCount lớn hơn 0. Kafka chọn từ chối ghi thay vì nhận dữ liệu chỉ có một bản. Consumer vẫn đọc được phần đã commit.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'operations-q1',
      domain: 3,
      stem: 'Cần mã hoá đường truyền và quản user bằng username/password, thêm user không restart broker. Chọn gì?',
      options: [
        'SASL_PLAINTEXT với SCRAM-SHA-512',
        'SASL_SSL với SCRAM-SHA-512',
        'SSL với ssl.client.auth=none',
        'SASL_SSL với GSSAPI (Kerberos)',
      ],
      answer: [1],
      why: [
        'Không mã hoá đường truyền.',
        'Đúng: TLS mã hoá, SCRAM quản user trong metadata, đổi nóng được.',
        'Mã hoá nhưng không xác thực client.',
        'Dùng principal Kerberos, không phải username/password do Kafka quản.',
      ],
    },
    {
      id: 'operations-q2',
      domain: 3,
      stem: 'Client kết nối SSL báo không tin được chứng chỉ của broker. Kiểm gì trước?',
      options: [
        'ssl.keystore.location của client',
        'ACL READ trên topic của principal',
        'quota consumer_byte_rate của user',
        'ssl.truststore.location của client có CA đã ký cho broker',
      ],
      answer: [3],
      why: [
        'Keystore là chứng chỉ của client, dùng khi mTLS.',
        'ACL được xét sau khi kết nối và xác thực xong.',
        'Quota không liên quan tới handshake.',
        'Đúng: truststore quyết định client tin broker nào.',
      ],
    },
    {
      id: 'operations-q3',
      domain: 1,
      stem: 'Consumer đã được cấp READ trên topic orders nhưng nhận GroupAuthorizationException. Thiếu gì?',
      options: [
        'READ trên consumer group mà nó dùng',
        'Quyền WRITE và DESCRIBE trên topic orders',
        'ALTER trên cluster Kafka',
        'READ trên __consumer_offsets',
      ],
      answer: [0],
      why: [
        'Đúng: tham gia group và commit cần quyền trên group.',
        'Consumer không ghi vào orders.',
        'Quyền quản trị, không cần cho consumer.',
        'Client không cần quyền trực tiếp trên topic nội bộ này.',
      ],
    },
    {
      id: 'operations-q4',
      domain: 3,
      stem: 'Sau khi đặt quota, producer chậm hẳn nhưng log không có lỗi quyền nào. Giải thích đúng?',
      options: [
        'Broker từ chối từng request vượt hạn mức rồi producer retry trong im lặng',
        'Broker xoá bớt record vượt quota trước khi ghi vào log',
        'Broker làm trễ phản hồi và tạm ngưng đọc kết nối để ghìm tốc độ',
        'Producer bị chuyển sang acks=0 cho tới khi hết vượt',
      ],
      answer: [2],
      why: [
        'Quota không dùng lỗi để thực thi.',
        'Kafka không bỏ dữ liệu vì quota.',
        'Đúng: throttling, kiểm được qua metric throttle time.',
        'Broker không đổi cấu hình của client.',
      ],
    },
    {
      id: 'operations-q5',
      domain: 3,
      stem: 'Lag chỉ tăng ở partition 3, các partition khác gần 0. Nguyên nhân khả dĩ nhất?',
      options: [
        'Tổng số consumer trong group quá ít so với tổng số partition của topic',
        'Producer đang dùng compression.type=zstd',
        'Broker hết dung lượng đĩa trên toàn cluster',
        'Key lệch khiến partition 3 nhận quá nhiều record',
      ],
      answer: [3],
      why: [
        'Thiếu consumer thường làm nhiều partition cùng tăng lag.',
        'Nén không tạo lệch giữa partition.',
        'Sẽ ảnh hưởng việc ghi ở nhiều partition.',
        'Đúng: hot partition.',
      ],
    },
    {
      id: 'operations-q6',
      domain: 2,
      stem: 'Chọn HAI thay đổi thường làm tăng throughput producer.',
      options: [
        'linger.ms=0 để gửi ngay từng record',
        'Tăng batch.size và linger.ms',
        'max.in.flight.requests.per.connection=1',
        'Bật compression.type=lz4',
        'Gọi flush() sau mỗi lần send()',
      ],
      answer: [1, 3],
      why: [
        'Batch nhỏ, nhiều request hơn.',
        'Đúng: nhiều record mỗi request.',
        'Giảm pipelining nên giảm throughput.',
        'Đúng: ít byte qua mạng và đĩa hơn.',
        'Biến việc gửi thành đồng bộ, throughput giảm mạnh.',
      ],
    },
    {
      id: 'operations-q7',
      domain: 1,
      stem: 'Mục tiêu 90 MB/s, đo được một partition: producer 30 MB/s, consumer 10 MB/s. Số partition tối thiểu theo ước lượng?',
      options: [
        '3 partition',
        '6 partition',
        '9 partition',
        '12 partition',
      ],
      answer: [2],
      why: [
        'Chỉ tính theo producer: 90 / 30.',
        'Consumer chỉ đạt 60 MB/s.',
        'Đúng: max(90/30, 90/10) = 9.',
        'Đủ dùng nhưng không phải mức tối thiểu.',
      ],
    },
    {
      id: 'operations-q8',
      domain: 1,
      stem: 'Topic orders dùng key là order id, cần tăng từ 6 lên 12 partition. Rủi ro chính?',
      options: [
        'Cùng key có thể sang partition khác, mất thứ tự qua thời điểm đổi',
        'Dữ liệu ở các partition cũ bị xoá để Kafka chia lại record cho đều nhau',
        'Producer phải restart thì mới ghi tiếp được vào topic',
        'Consumer group bị xoá và mất hết offset đã commit',
      ],
      answer: [0],
      why: [
        'Đúng: phép băm theo số partition đổi.',
        'Kafka không chia lại cũng không xoá dữ liệu cũ.',
        'Producer tự nhận partition mới khi làm mới metadata.',
        'Offset của partition cũ vẫn giữ.',
      ],
    },
    {
      id: 'operations-q9',
      domain: 3,
      stem: 'Đang rolling upgrade lên 4.4 và muốn còn khả năng quay lại. Nên làm gì?',
      options: [
        'Chạy kafka-features.sh upgrade với release version 4.4 trước khi nâng broker đầu tiên',
        'Nâng hết broker, kiểm tra ổn định rồi mới nâng release version',
        'Nâng release version sau mỗi broker được restart xong',
        'Nâng cùng lúc mọi broker rồi mới kiểm tra hệ thống',
      ],
      answer: [1],
      why: [
        'Broker cũ chưa hỗ trợ feature level mới.',
        'Đúng: metadata của 4.4 chốt rồi thì không hạ được.',
        'Chốt sớm làm mất đường lui khi còn broker cũ.',
        'Gây gián đoạn dịch vụ.',
      ],
    },
    {
      id: 'operations-q10',
      domain: 2,
      stem: 'Cần unit test rằng service xử lý đúng khi send() thất bại, không cần broker. Cách nào?',
      options: [
        'MockProducer với autoComplete=true rồi đọc history()',
        'TopologyTestDriver rồi đưa một record hỏng vào input',
        'MockConsumer rồi gọi rebalance với danh sách rỗng',
        'MockProducer với autoComplete=false rồi gọi errorNext()',
      ],
      answer: [3],
      why: [
        'Mọi send thành công ngay nên không tạo được lỗi.',
        'Driver dành cho topology Streams.',
        'Kiểm phía consumer, không phải send.',
        'Đúng: callback nhận đúng exception bạn truyền.',
      ],
    },
    {
      id: 'operations-q11',
      domain: 3,
      stem: 'Cảnh báo nào cho biết producer acks=all đang bị từ chối do thiếu replica đồng bộ?',
      options: [
        'UnderMinIsrPartitionCount lớn hơn 0',
        'ActiveControllerCount của cả cluster bằng 1',
        'records-lag-max lớn hơn 0',
        'batch-size-avg thấp hơn batch.size',
      ],
      answer: [0],
      why: [
        'Đúng: ISR nhỏ hơn min.insync.replicas.',
        'Đây là trạng thái bình thường của cluster.',
        'Liên quan tốc độ tiêu thụ.',
        'Chỉ cho biết batch chưa đầy.',
      ],
    },
    {
      id: 'operations-q12',
      domain: 3,
      stem: 'Ứng dụng Java 11 dùng kafka-clients 3.x, muốn lên client 4.x. Điều gì đúng?',
      options: [
        'Phải lên Java 17 vì mọi thành phần của Kafka 4.x đều yêu cầu phiên bản này',
        'Client 4.x không nói chuyện được với broker 3.x',
        'Client 4.x chạy được trên Java 11, nhưng phải bỏ API đã gỡ',
        'Phải thêm địa chỉ ZooKeeper vào cấu hình client',
      ],
      answer: [2],
      why: [
        'Java 17 là yêu cầu của broker, Connect và tool.',
        '3.x tương thích đầy đủ với 4.0.',
        'Đúng: ví dụ poll(long) phải đổi sang poll(Duration).',
        'ZooKeeper đã bị bỏ.',
      ],
    },
    {
      id: 'operations-q13',
      domain: 2,
      stem: 'Consumer liên tục bị loại khỏi group vì xử lý mỗi lô mất 6 phút. Sửa nào phù hợp nhất?',
      options: [
        'Tăng heartbeat.interval.ms và session.timeout.ms lên trên 6 phút',
        'Tăng fetch.min.bytes để giảm số lần poll',
        'Đặt auto.offset.reset=earliest cho group',
        'Giảm max.poll.records hoặc tăng max.poll.interval.ms',
      ],
      answer: [3],
      why: [
        'Heartbeat chạy ở thread riêng, không liên quan thời gian giữa hai lần poll.',
        'Không giảm thời gian xử lý một lô.',
        'Chỉ quyết định bắt đầu đọc từ đâu khi chưa có offset.',
        'Đúng: thời gian giữa hai poll phải nhỏ hơn giới hạn.',
      ],
    },
  ],
};
