// Chặng database và caching của SAA-C03. Số liệu tra từ docs.aws.amazon.com ngày 2026-12-23.
// Tính năng và giới hạn thay đổi theo Region, engine và phiên bản.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'database',
  title: 'Database và caching',
  summary: 'Bắt đầu từ một RDS instance, thêm dự phòng, read replica, proxy, Aurora, DynamoDB, cache và kho phân tích.',
  nodes: [
    { id: 'region', kind: 'region', label: 'Region A', at: [-0.5, 0.5], size: [16, 14], info: 'Database được tạo trong một Region; một số dịch vụ có tuỳ chọn trải nhiều Region.' },
    { id: 'az-a', kind: 'az', label: 'AZ a', at: [-2, 1], size: [3, 7], info: 'AZ chứa primary ban đầu.' },
    { id: 'az-b', kind: 'az', label: 'AZ b', at: [1.5, 1], size: [3, 7], info: 'AZ dự phòng và đọc.' },
    { id: 'user', kind: 'user', label: 'Người dùng', at: [-9.3, -2], info: 'Gửi request tới ứng dụng.' },
    { id: 'app', kind: 'ec2', label: 'App server', at: [-7, 0], info: 'Ứng dụng giữ connection tới database.' },
    { id: 'primary', kind: 'db', label: 'RDS primary', at: [-2, -1], info: 'Instance nhận ghi.' },
    { id: 'snap', kind: 'service', label: 'Backup / snapshot', at: [-4, 5.8], info: 'Automated backup và manual snapshot.' },
    { id: 'standby', kind: 'db', label: 'Multi-AZ standby', at: [1.5, -1], info: 'Bản đồng bộ chờ sẵn. Kiểu Multi-AZ DB instance không phục vụ đọc.' },
    { id: 'replica', kind: 'db', label: 'Read replica', at: [1.5, 1.5], info: 'Bản sao bất đồng bộ, chỉ đọc.' },
    { id: 'lambda', kind: 'function', label: 'Lambda', at: [-7, -3], info: 'Hàng nghìn invocation đồng thời có thể mở quá nhiều connection.' },
    { id: 'proxy', kind: 'endpoint', label: 'RDS Proxy', at: [-5, -1.5], info: 'Connection pool được quản lý, nằm trong VPC.' },
    { id: 'au-w', kind: 'db', label: 'Aurora writer', at: [-2, 3.5], info: 'Instance ghi của Aurora cluster.' },
    { id: 'au-r', kind: 'db', label: 'Aurora reader', at: [1.5, 3.5], info: 'Reader dùng chung cluster volume, đồng thời là đích failover.' },
    { id: 'au-vol', kind: 'volume', label: 'Cluster volume', at: [-0.25, 5.8], info: '6 bản sao trên 3 AZ, tự tăng dung lượng.' },
    { id: 'au-global', kind: 'db', label: 'Aurora Region B', at: [9, 3.8], info: 'Cluster thứ cấp của Aurora Global Database.' },
    { id: 'ddb', kind: 'db', label: 'DynamoDB table', at: [4.8, -3.4], info: 'Key-value và document, serverless, tự nhân bản trên nhiều AZ.' },
    { id: 'ddb-b', kind: 'db', label: 'Table Region B', at: [9, -3.4], info: 'Replica của global table.' },
    { id: 'dax', kind: 'db', label: 'DAX cluster', at: [3, -4.8], info: 'Cache ghi xuyên dành riêng cho DynamoDB, nằm trong VPC.' },
    { id: 'stream-fn', kind: 'function', label: 'Xử lý Streams', at: [6.2, -5.4], info: 'Lambda đọc thay đổi từ DynamoDB Streams.' },
    { id: 'cache', kind: 'db', label: 'ElastiCache', at: [-5, 1.7], info: 'Cache trong bộ nhớ: Valkey, Redis OSS hoặc Memcached.' },
    { id: 'redshift', kind: 'db', label: 'Redshift', at: [5.4, 1], info: 'Kho dữ liệu cột cho phân tích.' },
    { id: 'lake', kind: 'service', label: 'S3 data lake', at: [5.4, 5.8], info: 'File dữ liệu lịch sử.' },
    { id: 'graph', kind: 'db', label: 'Neptune, DocumentDB', at: [5.4, 3], info: 'Database chuyên dụng cho graph hoặc document.' },
  ],
  lessons: [
    {
      id: 'rds',
      title: '1. RDS: nền tảng, backup, mã hoá',
      body: `
## RDS là gì
Database quan hệ được quản lý: MySQL, PostgreSQL, MariaDB, Oracle, SQL Server, Db2. AWS lo cài đặt, vá lỗi, backup, thay phần cứng; bạn lo schema, query, index.

| | Database trên EC2 | RDS |
|---|---|---|
| Quyền vào OS | có | không (trừ RDS Custom) |
| Backup, patch, failover | tự làm | được quản lý |
| Engine lạ, tuỳ biến sâu | được | giới hạn |

Storage có thể **tự tăng** (storage autoscaling) để không hết đĩa.

## Backup
| | Automated backup | Manual snapshot |
|---|---|---|
| Thời gian giữ | 0–35 ngày (console mặc định 7, API/CLI mặc định 1) | tới khi bạn xoá |
| Khôi phục | **point-in-time** trong khoảng giữ | đúng thời điểm chụp |
| Khi xoá instance | mất theo trừ khi chọn giữ lại | còn |

Đặt retention 0 là tắt automated backup (không làm được khi instance có read replica). Khôi phục luôn tạo **instance mới** với endpoint mới.

## Mã hoá
Dùng KMS, bật **khi tạo**. Instance đang không mã hoá thì: snapshot → **copy snapshot có mã hoá** → restore thành instance mới → chuyển ứng dụng sang. Replica hay snapshot của nguồn đã mã hoá cũng được mã hoá. Copy cross-Region cần KMS key ở Region đích.

In transit dùng TLS. Đăng nhập có thể dùng **IAM database authentication**, mật khẩu nên lưu và xoay ở **Secrets Manager**.

## Ví dụ số
Giữ 7 ngày, lúc 14:32 ai đó chạy DELETE không có WHERE. Point-in-time restore về 14:31 tạo instance mới, chép lại bảng bị hỏng. Muốn giữ bản cuối năm 7 năm thì dùng manual snapshot hoặc AWS Backup, automated backup chỉ giữ tối đa 35 ngày.

## Chọn kích thước và đĩa
RDS chọn **instance class** cho CPU, bộ nhớ và **loại storage** cho I/O: General Purpose SSD (gp2, gp3) cho đa số, Provisioned IOPS (io1, io2) khi cần IOPS cao và ổn định. Đổi instance class gây gián đoạn ngắn, nên làm trong maintenance window. Đặt database trong private subnet, mở security group chỉ cho tầng ứng dụng.

## Mẹo đề thi
- "Cần quyền OS hoặc tính năng engine RDS không có" → EC2 hoặc RDS Custom.
- "Khôi phục tới phút trước khi lỗi" → point-in-time restore.
- "Mã hoá database đang chạy" → snapshot copy có mã hoá rồi restore.

## Bẫy thường gặp
- Tưởng restore ghi đè instance cũ.
- Nhầm backup với HA.
- Xoá instance mà không tạo final snapshot.
`,
      focus: ['app', 'primary', 'snap'],
      adds: ['region', 'az-a', 'user', 'app', 'primary', 'snap'],
      flows: [
        { label: 'App đọc ghi vào RDS', path: ['user', 'app', 'primary'], ok: true, note: 'Kết nối qua DNS endpoint của instance.' },
        { label: 'Automated backup', path: ['primary', 'snap'], ok: true, note: 'Snapshot hằng ngày cùng transaction log.' },
      ],
    },
    {
      id: 'multi-az',
      title: '2. RDS Multi-AZ',
      body: `
## Multi-AZ để sống sót, không để tăng tốc đọc
| | Multi-AZ DB instance | Multi-AZ DB cluster |
|---|---|---|
| Thành phần | 1 primary + 1 standby | 1 writer + 2 reader ở 3 AZ |
| Replication | đồng bộ | semisynchronous (ít nhất 1 reader xác nhận) |
| Standby phục vụ đọc | **không** | **có** |
| Failover thường | 60–120 giây | dưới 35 giây |

Multi-AZ DB cluster có cho RDS MySQL và PostgreSQL, trên một số instance class nhất định, có độ trễ ghi thấp hơn kiểu instance.

## Failover diễn ra thế nào
1. RDS phát hiện lỗi primary, AZ, network hoặc lúc bảo trì.
2. Standby được thăng cấp.
3. **DNS record đổi** sang instance mới; endpoint giữ nguyên tên.
4. Ứng dụng phải **mở lại connection**.

Java nên đặt DNS cache TTL không quá 60 giây, nếu không app tiếp tục gọi địa chỉ cũ.

## Multi-AZ khác gì những thứ khác
| Nhu cầu | Giải pháp |
|---|---|
| Mất AZ, tự phục hồi | Multi-AZ |
| Giảm tải đọc | read replica |
| Lỗi Region | cross-Region read replica, Aurora Global |
| Xoá nhầm dữ liệu | backup, point-in-time |

Replication đồng bộ nghĩa là DELETE nhầm cũng được sao ngay sang standby.

## Ví dụ số
Dịch vụ cho phép gián đoạn tối đa 1 phút: Multi-AZ instance (60–120 giây) sát hoặc quá ngưỡng; cân nhắc Multi-AZ DB cluster (thường dưới 35 giây) hoặc Aurora, có thể kèm RDS Proxy.

## Chuyển Single-AZ sang Multi-AZ
Sửa cấu hình instance; RDS chụp snapshot, dựng standby rồi đồng bộ, không cần tạo lại database.

## Lúc bảo trì
Multi-AZ còn giúp khi vá hệ điều hành hay đổi instance class: RDS làm trên standby trước rồi failover, nên gián đoạn ngắn hơn so với một instance đơn. Có thể chủ động reboot kèm failover để diễn tập và kiểm tra ứng dụng có tự kết nối lại hay không. Chi phí cao hơn Single-AZ vì phải trả cho bản dự phòng.

## Mẹo đề thi
- "Tự động failover trong cùng Region, không đổi code" → Multi-AZ.
- "Vừa HA vừa đọc được từ standby" → Multi-AZ DB cluster hoặc Aurora.

## Bẫy thường gặp
- Chọn Multi-AZ instance để giảm tải báo cáo.
- Tưởng Multi-AZ bảo vệ trước sự cố cả Region.
- Lưu IP của database trong cấu hình thay vì DNS endpoint.
`,
      focus: ['primary', 'standby'],
      adds: ['az-b', 'standby'],
      flows: [
        { label: 'Ghi đồng bộ sang standby', path: ['app', 'primary', 'standby'], ok: true, note: 'Commit được xác nhận khi standby đã nhận.' },
        { label: 'Đọc trực tiếp từ standby', path: ['app', 'standby'], ok: false, note: 'Standby của Multi-AZ DB instance không có endpoint đọc.' },
      ],
    },
    {
      id: 'read-replica',
      title: '3. Read replica',
      body: `
## Đặc điểm
- Sao chép **bất đồng bộ**, nên dữ liệu có thể trễ (replica lag).
- Mỗi replica có **endpoint riêng**; ứng dụng phải tự gửi truy vấn đọc tới đó.
- Cùng AZ, khác AZ hoặc **khác Region**.
- **Promote** được thành instance độc lập (dùng cho DR hoặc tách database). Sau promote, không còn replicate.
- Kết hợp được với Multi-AZ: Multi-AZ lo HA, replica lo đọc.
- Truyền dữ liệu replication trong cùng Region không tính phí; khác Region thì có.

RDS không tự thêm bớt read replica theo tải; Aurora có Auto Scaling cho replica.

## Khi nào dùng
| Tình huống | Replica? |
|---|---|
| Báo cáo nặng làm chậm giao dịch | có |
| Đọc gấp nhiều lần ghi | có |
| Người dùng ở châu lục khác đọc | cross-Region replica |
| Ghi quá tải | **không**: replica không tăng khả năng ghi |
| Cần đọc lại ngay giá trị vừa ghi | đọc từ primary |

## Ví dụ số
Primary chịu 5.000 truy vấn đọc/giây, CPU 90%; 80% là đọc báo cáo. Thêm 2 replica và chuyển báo cáo sang đó: primary còn khoảng 1.000 truy vấn đọc, mỗi replica nhận khoảng 2.000. Nhưng báo cáo có thể thấy số liệu trễ vài giây.

## Mã hoá và replica
Không thể tạo replica không mã hoá từ nguồn đã mã hoá, và ngược lại cần qua snapshot copy.

## DR bằng cross-Region replica
RPO bằng độ trễ replication, RTO gồm thời gian promote cộng đổi cấu hình ứng dụng (ví dụ cập nhật DNS). Muốn nhanh và tự động hơn thì xem Aurora Global Database.

## Theo dõi độ trễ
Metric **ReplicaLag** trên CloudWatch cho biết replica chậm bao nhiêu giây. Lag tăng khi ghi dồn dập, khi replica nhỏ hơn primary hoặc khi truy vấn nặng chiếm tài nguyên. Ứng dụng cần đọc ngay dữ liệu của chính người dùng (read-after-write), ví dụ trang vừa đổi mật khẩu, nên đọc từ primary; dashboard và báo cáo chịu trễ được thì đọc từ replica.

## Mẹo đề thi
- "Offload reporting, ít đổi ứng dụng" → read replica.
- "Nhiều đọc lặp lại, độ trễ thấp" → cache, không chỉ replica.
- "DR cross-Region chi phí vừa phải" → cross-Region read replica.

## Bẫy thường gặp
- Gọi read replica là standby tự failover.
- Không đổi connection string nên replica không nhận truy vấn nào.
- Tưởng replica nhất quán tức thời.
`,
      focus: ['primary', 'replica'],
      adds: ['replica'],
      flows: [
        { label: 'Báo cáo đọc từ replica', path: ['app', 'replica'], ok: true, note: 'Primary đỡ tải; dữ liệu có thể trễ.' },
        { label: 'INSERT vào read replica', path: ['app', 'replica'], ok: false, note: 'Replica ở chế độ chỉ đọc.' },
      ],
    },
    {
      id: 'proxy',
      title: '4. RDS Proxy',
      body: `
## Vấn đề
Mỗi connection tốn bộ nhớ của database. Lambda scale tới hàng nghìn bản, mỗi bản mở connection riêng: database hết connection dù CPU còn thấp. Auto Scaling thêm nhiều server cũng gặp tương tự.

## RDS Proxy làm gì
- **Pool và multiplex**: nhiều client dùng chung ít connection thật.
- Khi quá tải thì xếp hàng hoặc từ chối bớt thay vì để database sập.
- Khi failover, **giữ connection phía client** và chuyển sang instance mới; giảm thời gian failover tới **66%** với Aurora Multi-AZ.
- Hỗ trợ **IAM authentication**, lấy mật khẩu từ Secrets Manager, ứng dụng không cần giữ mật khẩu.

## Điều kiện
| | Giá trị |
|---|---|
| Engine | MySQL, MariaDB, PostgreSQL, SQL Server |
| Dùng cho | RDS và Aurora |
| Vị trí | cùng VPC với database |
| Public | **không** thể truy cập công khai |

Lambda muốn dùng proxy phải được cấu hình chạy trong VPC (hoặc mạng nối tới được).

## Khi nào không cần
Ứng dụng chạy lâu với connection pool ổn định, số server ít thì proxy chỉ thêm một chặng và chi phí.

## Ví dụ số
Database cho phép 500 connection. 2.000 Lambda đồng thời, mỗi cái mở một connection: 1.500 lần bị từ chối. Qua proxy, 2.000 client dùng chung vài trăm connection vì mỗi truy vấn chỉ giữ connection trong thời gian ngắn. (Phiên có giữ trạng thái, ví dụ SET biến phiên, có thể bị "pin" và giảm hiệu quả.)

## So với cache
| Triệu chứng | Công cụ |
|---|---|
| Lỗi too many connections | RDS Proxy |
| Truy vấn đọc lặp lại làm CPU cao | ElastiCache |
| Truy vấn đọc đa dạng, nặng | read replica |

## Đường đi của một request
Lambda kết nối tới endpoint của proxy thay vì endpoint database. Proxy kiểm tra danh tính, mượn một connection đang rảnh trong pool, chạy transaction rồi trả connection về pool. Proxy triển khai trên nhiều AZ và tự scale, bạn không phải vận hành server pool như PgBouncer. Đổi ứng dụng chủ yếu là đổi chuỗi kết nối.

## Mẹo đề thi
- "Lambda + RDS, lỗi too many connections" → RDS Proxy.
- "Giảm gián đoạn khi failover mà không sửa app nhiều" → RDS Proxy.
- "Không nhúng mật khẩu database vào code" → IAM auth qua proxy hoặc Secrets Manager.

## Bẫy thường gặp
- Tăng instance size chỉ để có thêm connection.
- Nghĩ proxy là cache kết quả truy vấn. Không.
- Định kết nối proxy từ internet.
`,
      focus: ['lambda', 'proxy', 'primary'],
      adds: ['lambda', 'proxy'],
      flows: [
        { label: 'Lambda qua proxy tới database', path: ['lambda', 'proxy', 'primary'], ok: true, note: 'Proxy tái sử dụng connection đã mở.' },
      ],
    },
    {
      id: 'aurora',
      title: '5. Amazon Aurora',
      body: `
## Kiến trúc khác RDS thường
Aurora tương thích MySQL và PostgreSQL, tách **compute** khỏi **storage**. Cluster volume giữ **6 bản sao trên 3 AZ**; dung lượng tự tăng (tới 256 TiB ở phiên bản hỗ trợ) và thu lại khi xoá dữ liệu.

| | RDS Multi-AZ instance | Aurora |
|---|---|---|
| Storage | EBS theo instance | volume chung nhiều AZ |
| Replica đọc | riêng, sao chép qua engine | tới **15** Aurora Replica đọc chung volume |
| Failover | 60–120 giây | thường dưới 60, hay dưới 30 giây |

## Endpoint
- **Cluster (writer) endpoint**: luôn trỏ tới writer.
- **Reader endpoint**: cân bằng connection giữa các replica.
- **Custom endpoint**: nhóm replica cho một loại workload.

Failover chọn replica theo **priority tier** 0–15 (số nhỏ ưu tiên). Không có replica nào thì Aurora phải tạo lại instance, thường dưới 10 phút: **muốn HA phải có ít nhất một replica**.

## Hai cấu hình giá
| | Aurora Standard | I/O-Optimized |
|---|---|---|
| Phí I/O | tính theo request | không |
| Giá instance, storage | thấp hơn | cao hơn |
| Chọn khi | I/O ít | chi phí I/O từ khoảng 25% hoá đơn Aurora |

## Mã hoá
Cluster tạo từ 18/02/2026 được mã hoá mặc định bằng AWS owned key.

## Tính năng nên biết
**Backtrack** (Aurora MySQL) tua ngược cluster, **clone** tạo bản sao nhanh dùng chung dữ liệu cho test, **Auto Scaling** số replica theo tải.

## Ví dụ số
Writer quá tải đọc: thêm 3 replica và trỏ truy vấn đọc vào reader endpoint; không phải tự quản danh sách địa chỉ, replica mới được thêm tự nhận connection.

## Chọn Aurora hay RDS
Aurora thường đắt hơn mỗi giờ nhưng đổi lại replica nhanh, failover ngắn và storage tự lo. Ứng dụng nhỏ, tải thấp, hoặc cần engine Oracle, SQL Server, Db2 thì RDS là lựa chọn đúng. Khi đề nhấn "hiệu năng cao hơn MySQL thường, tương thích MySQL, ít quản trị storage", đó là Aurora.

## Mẹo đề thi
- "MySQL/PostgreSQL, HA cao, đọc scale nhiều, ít vận hành" → Aurora.
- "Tạo bản sao production để test nhanh, rẻ" → Aurora clone.
- "Phí I/O của Aurora chiếm phần lớn" → I/O-Optimized.

## Bẫy thường gặp
- Gửi mọi truy vấn đọc vào writer endpoint.
- Tạo cluster một instance rồi kỳ vọng failover dưới 30 giây.
- Chọn Aurora cho ứng dụng bắt buộc Oracle hay SQL Server.
`,
      focus: ['au-w', 'au-r', 'au-vol'],
      adds: ['au-w', 'au-r', 'au-vol'],
      flows: [
        { label: 'Ghi qua writer xuống cluster volume', path: ['app', 'au-w', 'au-vol'], ok: true, note: 'Volume nhân bản 6 bản trên 3 AZ.' },
        { label: 'Đọc qua reader endpoint', path: ['app', 'au-r', 'au-vol'], ok: true, note: 'Reader đọc chung dữ liệu, không cần copy riêng.' },
      ],
    },
    {
      id: 'aurora-global',
      title: '6. Aurora Global, Serverless, DSQL',
      body: `
## Aurora Global Database
Một Region primary ghi, tới **10 Region thứ cấp** chỉ đọc, sao chép ở tầng storage, độ trễ thường **dưới 1 giây**.

| Thao tác | Dùng khi | Mất dữ liệu |
|---|---|---|
| Switchover | chủ động đổi Region primary (diễn tập, bảo trì) | không |
| Failover | Region primary gặp sự cố | có thể mất phần chưa kịp sao |

Có **global writer endpoint** để ứng dụng không phải đổi địa chỉ, và **write forwarding** cho Region phụ gửi lệnh ghi về primary.

## Aurora Serverless
Tính theo **ACU** (khoảng 2 GiB bộ nhớ mỗi ACU), tự tăng giảm theo bước 0,5 ACU mà không cắt connection. Dải từ **0 tới 384 ACU** tuỳ phiên bản engine; ở 0 ACU cluster tự **pause** và resume khi có connection. Trộn được instance serverless với provisioned trong cùng cluster.

| Workload | Chọn |
|---|---|
| Đều, dự đoán được, chạy 24/7 | provisioned (kèm cam kết giá) |
| Thất thường, có lúc idle, dev/test, nhiều tenant | Serverless |

## Aurora DSQL
Database SQL **serverless phân tán**, tương thích PostgreSQL, **active-active**, nhất quán mạnh. Availability thiết kế 99,99% một Region, **99,999% đa Region** (hai Region có ghi cùng một Region chứng nhân). Mới hơn đề SAA-C03 cũ; biết để phân biệt: cần ghi ở nhiều Region với SQL nhất quán mạnh.

## Ví dụ số
Môi trường test dùng 8 giờ mỗi ngày, 5 ngày: 40 trên 168 giờ, khoảng 24%. Serverless pause lúc rảnh chỉ trả tiền compute trong lúc chạy (storage vẫn tính), rẻ hơn nhiều so với instance bật liên tục.

## Cam kết giá
**Database Savings Plans** giảm tới 35% cho Aurora, RDS, DynamoDB, ElastiCache và một số dịch vụ khác khi cam kết mức chi tiêu; còn **Reserved Instances** cam kết theo loại instance.

## Đừng nhầm ba khái niệm
**Aurora Replica** ở cùng Region và là đích failover tự động. **Global Database** trải nhiều Region cho DR và đọc toàn cầu. **Serverless** là cách cấp compute, không phải cách nhân bản, và có thể dùng cùng hai thứ trên. Đề thi hay đặt cả ba vào đáp án; hãy hỏi trước: cần chống mất AZ, mất Region, hay đối phó tải thất thường?

## Mẹo đề thi
- "RPO ~1 giây, RTO khoảng 1 phút khi mất Region, đọc nhanh toàn cầu" → Aurora Global Database.
- "Tải không đoán được, không muốn chọn instance" → Aurora Serverless.

## Bẫy thường gặp
- Tưởng Region phụ của Global Database nhận ghi trực tiếp.
- Dùng Serverless cho tải đều rồi trả đắt hơn.
`,
      focus: ['au-w', 'au-global'],
      adds: ['au-global'],
      flows: [
        { label: 'Replication sang Region B', path: ['au-vol', 'au-global'], ok: true, note: 'Ở tầng storage, độ trễ thường dưới 1 giây.' },
      ],
    },
    {
      id: 'dynamodb',
      title: '7. DynamoDB: mô hình và capacity',
      body: `
## Mô hình
Key-value và document, serverless. Bảng gồm **item**, mỗi item tối đa **400 KB**. Khoá chính là **partition key**, có thể kèm **sort key**. Thiết kế theo **cách truy vấn**, không theo quan hệ: không có JOIN.

Chọn partition key nhiều giá trị, tải đều. Mỗi partition phục vụ tối đa **3.000 RCU và 1.000 WCU**; dồn vào một key là "hot partition".

## Hai capacity mode
| | On-demand (mặc định) | Provisioned |
|---|---|---|
| Trả tiền | theo request | theo RCU/WCU đặt trước |
| Scale | tự động | Auto Scaling hoặc tự đặt |
| Hợp với | tải mới, đột biến, khó đoán | tải ổn định, dự đoán được |

## Tính capacity
- 1 **RCU** = 1 lần đọc strongly consistent (hoặc 2 eventually consistent) mỗi giây, item tới **4 KB**.
- 1 **WCU** = 1 lần ghi mỗi giây, item tới **1 KB**.
- Đọc và ghi trong **transaction** tốn gấp đôi.

## Ví dụ số
Item 10 KB, 100 lần đọc/giây. Mỗi lần: 10/4 làm tròn lên 3 đơn vị.
- Strongly consistent: **300 RCU**.
- Eventually consistent: **150 RCU**.

Ghi item 2,5 KB, 50 lần/giây: làm tròn lên 3 WCU mỗi lần → **150 WCU**.

## Query và Scan
**Query** tìm theo partition key, rẻ. **Scan** đọc cả bảng, đắt; mỗi lần gọi trả tối đa 1 MB.

## Table class
**Standard-IA** giảm giá lưu cho bảng ít truy cập, đổi lại giá request cao hơn.

## Bảo mật và truy cập
Quyền truy cập DynamoDB đi qua IAM, có thể giới hạn tới từng item theo partition key. Dữ liệu luôn được mã hoá at rest, chọn loại KMS key tuỳ yêu cầu. App trong private subnet gọi qua **gateway endpoint** không mất phí. Độ bền và availability có sẵn vì dữ liệu được nhân bản trên nhiều AZ, không có "Multi-AZ" để bật.

## Mẹo đề thi
- "Độ trễ vài mili giây ở mọi quy mô, không quản server, key-value" → DynamoDB.
- "Tải không đoán trước" → on-demand.
- "Tải đều, muốn rẻ hơn" → provisioned + Auto Scaling.
- "Item lớn hơn 400 KB" → lưu file ở S3, giữ con trỏ trong DynamoDB.

## Bẫy thường gặp
- Chọn DynamoDB cho báo cáo JOIN phức tạp.
- Chọn partition key kiểu "status" chỉ có vài giá trị.
- Quên làm tròn kích thước item theo từng request.
`,
      focus: ['ddb', 'app'],
      adds: ['ddb'],
      flows: [
        { label: 'App đọc ghi item theo key', path: ['app', 'ddb'], ok: true, note: 'Qua API, không có connection pool phải quản.' },
      ],
    },
    {
      id: 'ddb-features',
      title: '8. Index, Streams, global tables, DAX',
      body: `
## Secondary index
| | GSI | LSI |
|---|---|---|
| Khoá | partition và sort key khác | cùng partition key, sort key khác |
| Tạo | bất cứ lúc nào | **chỉ khi tạo bảng** |
| Đọc strongly consistent | không | có |
| Giới hạn | capacity riêng | mỗi nhóm item cùng partition key tối đa 10 GB |

## Streams và TTL
**Streams** ghi lại thay đổi theo thứ tự cho từng item, giữ **24 giờ**, thường nối Lambda để xử lý theo sự kiện. **TTL** tự xoá item hết hạn (ví dụ session), không tốn WCU cho lệnh xoá trong bảng gốc.

## Backup
**Point-in-time recovery** 1–35 ngày, chính xác tới giây, khôi phục thành **bảng mới**. Ngoài ra có backup on-demand và AWS Backup.

## Global tables
Active-active: mọi replica đều nhận ghi.

| Chế độ | Nhất quán giữa Region | Ghi chú |
|---|---|---|
| MREC (mặc định) | eventual, xung đột theo **last writer wins** | RPO > 0 |
| MRSC | strong | đúng 3 Region (có thể gồm witness), RPO = 0 |

SLA tới 99,999%. Đã tạo rồi không đổi chế độ được; transaction chỉ đảm bảo ACID trong Region gốc.

## DAX
Cache **tương thích API DynamoDB**, đọc eventually consistent ở mức **micro giây**, ghi xuyên (write-through). Một primary và tới 10 replica, chạy trong VPC.

Không hợp: đọc cần strongly consistent, tải chủ yếu là ghi, ít đọc lặp lại. Ghi từ replica global table đi thẳng vào bảng, không qua DAX, nên cache có thể cũ.

## Ví dụ số
Trang sản phẩm đọc 50.000 lần/giây một nhóm nhỏ item nóng: DAX phục vụ từ bộ nhớ, giảm mạnh RCU phải mua và tránh hot partition, app gần như chỉ đổi client SDK.

## Chọn index đúng
Liệt kê các truy vấn trước. Bảng đơn hàng khoá theo customerId trả lời được "đơn của khách X", nhưng "đơn theo trạng thái" cần một GSI. GSI nên chiếu (project) đúng những thuộc tính cần đọc để tiết kiệm; GSI thiếu capacity có thể làm throttle cả lệnh ghi vào bảng gốc ở chế độ provisioned.

## Mẹo đề thi
- "Giảm độ trễ đọc DynamoDB xuống micro giây, ít đổi code" → DAX.
- "Phản ứng khi item thay đổi" → Streams + Lambda.
- "Người dùng toàn cầu đọc ghi ở Region gần nhất" → global tables.

## Bẫy thường gặp
- Đặt DAX trước RDS (DAX chỉ cho DynamoDB).
- Định thêm LSI sau khi bảng đã có.
- Tưởng MREC không bao giờ mất ghi khi mất Region.
`,
      focus: ['ddb', 'dax', 'stream-fn', 'ddb-b'],
      adds: ['dax', 'stream-fn', 'ddb-b'],
      flows: [
        { label: 'Đọc item nóng qua DAX', path: ['app', 'dax', 'ddb'], ok: true, note: 'Cache hit trả về trong micro giây, không tới bảng.' },
        { label: 'Thay đổi đi vào Streams', path: ['ddb', 'stream-fn'], ok: true, note: 'Lambda nhận bản ghi thay đổi theo thứ tự từng item.' },
        { label: 'Global table sao sang Region B', path: ['ddb', 'ddb-b'], ok: true, note: 'MREC: bất đồng bộ, nên Region B có thể trễ so với Region ghi.' },
      ],
    },
    {
      id: 'elasticache',
      title: '9. Caching với ElastiCache',
      body: `
## Ba engine
| | Valkey / Redis OSS | Memcached |
|---|---|---|
| Kiểu dữ liệu | string, hash, list, set, sorted set | đơn giản |
| Replication, failover | có | không |
| Backup/restore | có | chỉ bản serverless |
| Đa luồng | không (theo bảng so sánh của AWS) | có |
| Pub/Sub, leaderboard | có | không |

Chạy **serverless** (không chọn node) hoặc **node-based**. **Global Datastore** sao chép sang Region khác. Node-based Valkey nay có tuỳ chọn **durability** qua transaction log nhiều AZ.

## Chiến lược cache
| Chiến lược | Cách làm | Được | Mất |
|---|---|---|---|
| Lazy loading (cache-aside) | miss thì đọc DB rồi ghi cache | chỉ cache thứ được dùng | lần đầu chậm, dữ liệu có thể cũ |
| Write-through | ghi DB đồng thời ghi cache | cache tươi | ghi chậm hơn, cache cả thứ không ai đọc |
| TTL | hết hạn thì bỏ | giới hạn độ cũ | cần chọn thời gian |

Thường kết hợp lazy loading với TTL.

## Session store
Server web không giữ trạng thái, session để trong ElastiCache (hoặc DynamoDB), nhờ đó Auto Scaling thêm bớt máy thoải mái.

## MemoryDB
Database **bền** trong bộ nhớ, tương thích Valkey/Redis OSS: đọc micro giây, ghi vài mili giây, có transaction log nhiều AZ. Dùng khi nó là **nguồn dữ liệu chính**, không chỉ cache.

## Ví dụ số
10.000 truy vấn/giây, hit rate 90%: chỉ 1.000 truy vấn tới database. Tăng lên 99% thì còn 100. Hit rate quyết định lợi ích.

## Cache ở đâu
| Muốn cache | Dùng |
|---|---|
| Kết quả truy vấn RDS/Aurora | ElastiCache |
| DynamoDB, không đổi code nhiều | DAX |
| Nội dung HTTP gần người dùng | CloudFront |

## Bảo mật và vận hành
Cache đặt trong private subnet, mở cổng chỉ cho tầng ứng dụng, bật mã hoá in transit và at rest, dùng AUTH hoặc role-based access control với Valkey/Redis OSS. Khi cache mới khởi động hoặc một key nóng hết hạn, rất nhiều request cùng dội xuống database; thêm độ lệch ngẫu nhiên vào TTL để các key không hết hạn cùng lúc.

## Mẹo đề thi
- "Leaderboard, xếp hạng thời gian thực" → Valkey/Redis sorted set.
- "Cache đơn giản, đa luồng, scale ngang" → Memcached.
- "Cache cần HA, failover" → Valkey/Redis.

## Bẫy thường gặp
- Chọn Memcached khi cần backup hay replication.
- Bỏ TTL rồi trả dữ liệu cũ mãi.
- Kỳ vọng cache tự dùng được mà không đổi code ứng dụng.
`,
      focus: ['cache', 'app', 'primary'],
      adds: ['cache'],
      flows: [
        { label: 'Cache hit', path: ['app', 'cache'], ok: true, note: 'Trả từ bộ nhớ, không chạm database.' },
        { label: 'Cache miss: đọc DB', path: ['app', 'primary'], ok: true, note: 'App đọc database rồi tự ghi kết quả vào cache.' },
      ],
    },
    {
      id: 'redshift-purpose',
      title: '10. Redshift và database chuyên dụng',
      body: `
## OLTP và OLAP
| | OLTP (RDS, Aurora) | OLAP (Redshift) |
|---|---|---|
| Truy vấn | nhiều giao dịch nhỏ | ít truy vấn quét dữ liệu lớn |
| Lưu trữ | theo hàng | theo cột |
| Ví dụ | đặt hàng | doanh thu 3 năm theo vùng |

**Redshift** có bản **provisioned** và **Serverless** (không tính compute khi rảnh). **Redshift Spectrum** truy vấn thẳng file trong S3 không cần nạp vào bảng. Có **zero-ETL** đưa dữ liệu từ Aurora sang Redshift mà không tự dựng pipeline.

Truy vấn SQL thỉnh thoảng trên S3 mà không cần kho dữ liệu: **Athena**.

## Chọn database theo dữ liệu
| Dữ liệu / yêu cầu | Dịch vụ |
|---|---|
| Quan hệ, giao dịch | RDS, Aurora |
| Key-value quy mô lớn | DynamoDB |
| Document tương thích MongoDB | DocumentDB |
| Quan hệ nhiều tầng: mạng xã hội, gian lận | **Neptune** (graph) |
| Tương thích Cassandra | **Keyspaces** |
| Chuỗi thời gian, IoT | **Timestream for InfluxDB** |
| Trong bộ nhớ, bền | MemoryDB |
| Tìm kiếm toàn văn, log | OpenSearch Service |
| Phân tích | Redshift |

**Timestream for LiveAnalytics không còn nhận khách hàng mới** từ 20/06/2025. QLDB đã ngừng; đề mới không nên chọn.

## Migration
**Homogeneous** (cùng engine) dùng công cụ sẵn hoặc **DMS**; **heterogeneous** (đổi engine) thêm bước chuyển schema (DMS Schema Conversion / SCT). DMS giữ nguồn chạy trong khi sao chép thay đổi liên tục.

## Ví dụ số
Truy vấn báo cáo quét 2 tỷ dòng chạy trên database đặt hàng làm giao dịch chậm lại. Chuyển sang Redshift: cột không liên quan không phải đọc, giao dịch được giải phóng.

## Kho dữ liệu trong kiến trúc
Luồng thường gặp: ứng dụng ghi vào database giao dịch, dữ liệu được đưa sang S3 hoặc Redshift bằng zero-ETL, DMS hoặc Glue, rồi công cụ BI truy vấn kho. Tách như vậy để báo cáo không đụng tới hệ thống đang phục vụ khách. Redshift có snapshot tự động và copy snapshot sang Region khác cho DR.

## Mẹo đề thi
- "Data warehouse, BI trên hàng TB đến PB" → Redshift.
- "Truy vấn ad hoc file S3, serverless" → Athena.
- "Bạn của bạn của bạn" → Neptune.

## Bẫy thường gặp
- Chạy phân tích nặng trên primary giao dịch.
- Dùng Redshift làm database cho web app.
- Chọn DocumentDB khi chỉ cần key-value đơn giản.
`,
      focus: ['redshift', 'lake', 'graph'],
      adds: ['redshift', 'lake', 'graph'],
      flows: [
        { label: 'Spectrum truy vấn file trên S3', path: ['redshift', 'lake'], ok: true, note: 'Không phải nạp dữ liệu vào bảng.' },
        { label: 'Đẩy dữ liệu Aurora sang Redshift', path: ['au-w', 'redshift'], ok: true, note: 'Zero-ETL, không tự viết pipeline.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'primary-fails',
      title: 'Primary của RDS hỏng',
      question: 'Instance primary ngừng hoạt động lúc cao điểm. Ứng dụng bị gì?',
      steps: [
        { label: 'Single-AZ', failed: ['primary'], flows: [{ label: 'App ghi đơn hàng', path: ['app', 'primary'], ok: false, note: 'Dừng cho tới khi khôi phục hoặc restore.' }], explanation: 'Chỉ còn cách chờ hoặc khôi phục từ backup, RTO dài.' },
        { label: 'Chỉ có read replica', failed: ['primary'], flows: [{ label: 'Đọc vẫn được', path: ['app', 'replica'], ok: true, note: 'Ghi thì không, tới khi promote và đổi endpoint.' }], explanation: 'Read replica không tự failover. Promote là thao tác chủ động và có thể mất giao dịch chưa sao kịp.' },
        { label: 'Multi-AZ', failed: ['primary'], flows: [{ label: 'Ghi vào standby đã thăng cấp', path: ['app', 'standby'], ok: true, note: 'DNS đổi, app kết nối lại.' }], explanation: 'Gián đoạn thường 60–120 giây với kiểu instance, không mất giao dịch đã commit.' },
      ],
    },
    {
      id: 'lambda-storm',
      title: 'Lambda bùng nổ connection',
      question: 'Đợt khuyến mãi làm Lambda scale lên hàng nghìn.',
      steps: [
        { label: 'Lambda nối thẳng database', failed: [], flows: [{ label: 'Mở connection mới', path: ['lambda', 'primary'], ok: false, note: 'too many connections.' }], explanation: 'Database giới hạn số connection theo bộ nhớ instance.' },
        { label: 'Đi qua RDS Proxy', failed: [], flows: [{ label: 'Truy vấn qua pool', path: ['lambda', 'proxy', 'primary'], ok: true, note: 'Connection được tái sử dụng.' }], explanation: 'Không phải tăng instance chỉ để đủ connection.' },
      ],
    },
    {
      id: 'hot-reads',
      title: 'Đọc dồn vào item nóng',
      question: 'Một sản phẩm bỗng được xem hàng chục nghìn lần mỗi giây.',
      steps: [
        { label: 'Đọc thẳng DynamoDB', failed: [], flows: [{ label: 'Mọi request vào một partition', path: ['app', 'ddb'], ok: false, note: 'Vượt giới hạn partition, bị throttle.' }], explanation: 'On-demand không xoá được giới hạn của một partition key duy nhất.' },
        { label: 'Thêm DAX', failed: [], flows: [{ label: 'Đọc từ cache', path: ['app', 'dax'], ok: true, note: 'Micro giây, bảng gần như không chịu tải.' }], explanation: 'Chấp nhận eventually consistent. Đọc phải strong thì DAX không giúp.' },
      ],
    },
    {
      id: 'region-loss',
      title: 'Mất Region chính',
      question: 'Dữ liệu cần dùng tiếp ở Region khác trong vài phút.',
      steps: [
        { label: 'Aurora một Region', failed: ['au-w', 'au-r', 'au-vol'], flows: [{ label: 'App đọc dữ liệu', path: ['app', 'au-w'], ok: false, note: 'Chỉ còn restore từ snapshot đã copy, nếu có.' }], explanation: 'Sáu bản sao vẫn nằm trong một Region.' },
        { label: 'Aurora Global Database', failed: ['au-w', 'au-r', 'au-vol'], flows: [{ label: 'Dùng cluster Region B', path: ['app', 'au-global'], ok: true, note: 'Failover để Region B thành primary.' }], explanation: 'RPO thường cỡ giây vì replication bất đồng bộ; RTO cỡ phút.' },
      ],
    },
  ],
  quiz: [
    {
      id: 'db-q01',
      domain: 2,
      stem: 'RDS MySQL Single-AZ cần tự động phục hồi khi một AZ hỏng, không đổi mã ứng dụng.',
      options: [
        'Chuyển sang Multi-AZ deployment',
        'Tạo read replica ở AZ khác và promote bằng tay khi cần',
        'Tăng retention của automated backup lên 35 ngày',
        'Đặt ElastiCache trước database để gánh khi AZ hỏng',
      ],
      answer: [0],
      why: [
        'Đúng: failover tự động, endpoint giữ nguyên.',
        'Sai: thủ công, phải đổi endpoint.',
        'Sai: chỉ khôi phục được dữ liệu, không tự phục hồi.',
        'Sai: cache không thay database và cần sửa code.',
      ],
    },
    {
      id: 'db-q02',
      domain: 3,
      stem: 'Báo cáo cuối ngày làm chậm giao dịch trên RDS PostgreSQL. Cần giảm tải với thay đổi nhỏ nhất.',
      options: [
        'Bật Multi-AZ DB instance và chạy báo cáo trên standby',
        'Tạo read replica và trỏ báo cáo vào đó',
        'Chuyển toàn bộ dữ liệu sang DynamoDB để tránh JOIN',
        'Đặt RDS Proxy để giảm số connection của báo cáo',
      ],
      answer: [1],
      why: [
        'Sai: standby kiểu instance không đọc được.',
        'Đúng: tách tải đọc, chỉ đổi connection string của báo cáo.',
        'Sai: đổi mô hình dữ liệu rất lớn.',
        'Sai: truy vấn nặng vẫn chạy trên primary.',
      ],
    },
    {
      id: 'db-q03',
      domain: 3,
      stem: 'Lambda truy cập Aurora MySQL thường lỗi "too many connections" khi tải đột biến.',
      options: [
        'Thêm Aurora Replica và để Lambda ghi vào reader',
        'Tăng timeout của Lambda để chờ connection rảnh',
        'Đặt RDS Proxy giữa Lambda và database',
        'Chuyển Lambda ra ngoài VPC để giảm độ trễ',
      ],
      answer: [2],
      why: [
        'Sai: reader không nhận ghi.',
        'Sai: giữ lâu hơn làm tình hình xấu đi.',
        'Đúng: pool và tái sử dụng connection.',
        'Sai: không giải quyết số connection và mất đường tới database.',
      ],
    },
    {
      id: 'db-q04',
      domain: 2,
      stem: 'Ứng dụng toàn cầu dùng Aurora cần đọc độ trễ thấp ở ba Region và khôi phục trong vài phút nếu mất Region chính.',
      options: [
        'Một Aurora cluster với 15 replica trong Region chính',
        'Copy snapshot hằng ngày sang hai Region còn lại',
        'RDS Multi-AZ DB cluster trải ba Availability Zone',
        'Aurora Global Database với cluster thứ cấp ở hai Region',
      ],
      answer: [3],
      why: [
        'Sai: vẫn một Region.',
        'Sai: RPO tới một ngày, không phục vụ đọc.',
        'Sai: chỉ trong một Region.',
        'Đúng: đọc tại chỗ, độ trễ sao chép thấp, promote được.',
      ],
    },
    {
      id: 'db-q05',
      domain: 4,
      stem: 'Database test Aurora chỉ dùng vài giờ trong ngày, tải thất thường. Cách rẻ và ít quản trị nhất?',
      options: [
        'Aurora Serverless cho phép co về 0 ACU khi rảnh',
        'Aurora provisioned instance lớn kèm Reserved Instance 3 năm',
        'Aurora Global Database với một Region thứ cấp',
        'Tự cài PostgreSQL trên EC2 và bật suốt cả tuần',
      ],
      answer: [0],
      why: [
        'Đúng: trả compute theo dùng, tự pause khi không có connection.',
        'Sai: cam kết cho tải ít dùng là lãng phí.',
        'Sai: thêm chi phí không cần.',
        'Sai: tốn quản trị và tiền máy bật liên tục.',
      ],
    },
    {
      id: 'db-q06',
      domain: 3,
      stem: 'Bảng DynamoDB có item 6 KB, cần 200 lần đọc strongly consistent mỗi giây. Cần bao nhiêu RCU?',
      options: [
        '200 RCU',
        '400 RCU',
        '300 RCU',
        '1.200 RCU',
      ],
      answer: [1],
      why: [
        'Sai: là trường hợp eventually consistent với item 6 KB.',
        'Đúng: 6/4 làm tròn lên 2, nhân 200.',
        'Sai: không làm tròn theo từng item.',
        'Sai: tính mỗi KB là một đơn vị.',
      ],
    },
    {
      id: 'db-q07',
      domain: 3,
      stem: 'Ứng dụng đọc DynamoDB rất nhiều lần trên cùng các item, cần độ trễ micro giây, chấp nhận eventually consistent, ít sửa code.',
      options: [
        'ElastiCache Memcached và viết lại lớp truy cập dữ liệu',
        'CloudFront đặt trước endpoint API của DynamoDB',
        'DynamoDB Accelerator (DAX)',
        'Tạo thêm global secondary index trên cùng khoá',
      ],
      answer: [2],
      why: [
        'Sai: được nhưng phải tự viết logic cache.',
        'Sai: CloudFront không cache các lời gọi API DynamoDB kiểu này.',
        'Đúng: tương thích API, đọc micro giây.',
        'Sai: index không giảm xuống micro giây.',
      ],
    },
    {
      id: 'db-q08',
      domain: 2,
      stem: 'Ứng dụng cần đọc và ghi ở hai Region với độ trễ thấp trên dữ liệu key-value, chấp nhận xung đột giải theo lần ghi sau cùng.',
      options: [
        'DynamoDB một Region kèm point-in-time recovery 35 ngày',
        'Aurora Global Database và ghi trực tiếp ở mọi Region',
        'DAX ở Region thứ hai trỏ về bảng ở Region đầu',
        'DynamoDB global tables chế độ MREC',
      ],
      answer: [3],
      why: [
        'Sai: không có ghi đa Region.',
        'Sai: Region phụ không nhận ghi trực tiếp.',
        'Sai: DAX không phải bản sao đa Region.',
        'Đúng: active-active, last writer wins.',
      ],
    },
    {
      id: 'db-q09',
      domain: 3,
      stem: 'Game cần bảng xếp hạng thời gian thực, có failover.',
      options: [
        'ElastiCache for Valkey dùng sorted set, bật Multi-AZ',
        'ElastiCache for Memcached với nhiều node tự phân vùng',
        'Redshift Serverless truy vấn bảng điểm mỗi giây',
        'S3 lưu file JSON điểm số, ghi đè sau mỗi trận',
      ],
      answer: [0],
      why: [
        'Đúng: sorted set cho xếp hạng, có replica và failover.',
        'Sai: không có sorted set và không có failover.',
        'Sai: kho phân tích, không cho thời gian thực.',
        'Sai: không sắp xếp được, dễ ghi đè mất điểm.',
      ],
    },
    {
      id: 'db-q10',
      domain: 1,
      stem: 'RDS đang chạy không mã hoá. Kiểm toán yêu cầu mã hoá at rest.',
      options: [
        'Sửa instance và tích ô encryption rồi apply immediately',
        'Snapshot, copy có mã hoá, restore thành instance mới',
        'Bật SSL bắt buộc cho mọi connection tới database',
        'Tạo read replica không mã hoá rồi promote lên thay',
      ],
      answer: [1],
      why: [
        'Sai: không bật được trên instance đã tạo.',
        'Đúng: cách chuẩn.',
        'Sai: là mã hoá in transit.',
        'Sai: replica không mã hoá vẫn không mã hoá.',
      ],
    },
    {
      id: 'db-q11',
      domain: 4,
      stem: 'Công ty chạy truy vấn BI trên dữ liệu lịch sử nhiều TB trong S3 kết hợp bảng trong kho dữ liệu, không muốn nạp hết vào kho.',
      options: [
        'Nạp toàn bộ file vào RDS for MySQL rồi chạy JOIN',
        'DynamoDB export rồi Scan bằng ứng dụng báo cáo',
        'Redshift với Redshift Spectrum',
        'ElastiCache giữ sẵn toàn bộ dữ liệu lịch sử',
      ],
      answer: [2],
      why: [
        'Sai: OLTP không hợp phân tích nhiều TB.',
        'Sai: Scan đắt và chậm.',
        'Đúng: truy vấn S3 tại chỗ và JOIN với bảng trong kho.',
        'Sai: bộ nhớ rất đắt cho dữ liệu lịch sử.',
      ],
    },
    {
      id: 'db-q12',
      domain: 2,
      stem: 'Với RDS, phát biểu nào đúng khi cần cả HA trong Region và giảm tải đọc? (Chọn HAI)',
      options: [
        'Multi-AZ DB instance cho phép standby phục vụ SELECT',
        'Read replica sao chép bất đồng bộ nên có thể trễ',
        'Multi-AZ DB cluster có hai reader đọc được và là đích failover',
        'Read replica tự thay primary khi primary hỏng',
        'Multi-AZ bảo vệ dữ liệu khỏi lệnh DELETE nhầm',
      ],
      answer: [1, 2],
      why: [
        'Sai: standby này không phục vụ đọc.',
        'Đúng: cần tính tới khi đọc từ replica.',
        'Đúng: vừa HA vừa tăng đọc.',
        'Sai: phải promote bằng tay.',
        'Sai: DELETE cũng được sao sang.',
      ],
    },
    {
      id: 'db-q13',
      domain: 3,
      stem: 'Ứng dụng phát hiện gian lận cần duyệt nhiều tầng quan hệ giữa tài khoản, thiết bị và giao dịch.',
      options: [
        'Amazon DocumentDB',
        'Amazon Keyspaces',
        'Amazon Redshift',
        'Amazon Neptune',
      ],
      answer: [3],
      why: [
        'Sai: document database, không tối ưu duyệt quan hệ.',
        'Sai: wide-column tương thích Cassandra.',
        'Sai: kho phân tích.',
        'Đúng: graph database cho quan hệ nhiều tầng.',
      ],
    },
    {
      id: 'db-q14',
      domain: 4,
      stem: 'Bảng DynamoDB có tải đều, dự đoán được cả năm; cần giảm chi phí. (Chọn HAI)',
      options: [
        'Chuyển sang provisioned capacity kèm Auto Scaling',
        'Thêm DAX dù tải chủ yếu là ghi',
        'Dùng cam kết giá như reserved capacity hoặc Database Savings Plans',
        'Thay mọi Query bằng Scan để giảm số request',
        'Bật global tables sang ba Region',
      ],
      answer: [0, 2],
      why: [
        'Đúng: tải ổn định thì provisioned rẻ hơn.',
        'Sai: tải ghi không lợi, còn thêm tiền cluster.',
        'Đúng: cam kết đổi lấy giảm giá.',
        'Sai: Scan tốn nhiều RCU hơn.',
        'Sai: nhân chi phí ghi và lưu.',
      ],
    },
  ],
};
