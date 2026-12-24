---
title: "Amazon RDS và Aurora: replication, failover và những gì xảy ra với kết nối"
status: done
---

# Amazon RDS và Aurora: replication, failover và những gì xảy ra với kết nối

> [!summary]
> RDS là MySQL, PostgreSQL, Oracle... chạy trên máy AWS vận hành, với đĩa EBS. Aurora giữ lại phần xử lý SQL nhưng thay toàn bộ tầng lưu trữ. Ba cơ chế thường bị lẫn là Multi-AZ, read replica và backup. Chúng chống ba loại sự cố khác nhau: mất máy hoặc mất AZ, quá tải đọc, và dữ liệu bị sửa sai.

## Mục lục

- [RDS lo gì, bạn lo gì](#rds-lo-gì-bạn-lo-gì)
- [Backup: chống lỗi của con người](#backup-chống-lỗi-của-con-người)
- [Multi-AZ: chống mất máy và mất AZ](#multi-az-chống-mất-máy-và-mất-az)
- [Read replica: chống quá tải đọc](#read-replica-chống-quá-tải-đọc)
- [Kết nối và RDS Proxy](#kết-nối-và-rds-proxy)
- [Aurora khác ở tầng lưu trữ](#aurora-khác-ở-tầng-lưu-trữ)
- [Bảo mật và thay đổi](#bảo-mật-và-thay-đổi)
- [Khi truy vấn chậm](#khi-truy-vấn-chậm)
- [Chọn cái nào](#chọn-cái-nào)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## RDS lo gì, bạn lo gì

| Việc | Tự cài trên EC2 | RDS |
|---|---|---|
| Phần cứng, OS, patch engine | Bạn | AWS (theo maintenance window) |
| Backup, point-in-time recovery | Tự dựng | Có sẵn |
| Failover HA | Tự dựng | Bật Multi-AZ |
| Truy cập OS (SSH) | Có | Không |
| Schema, index, query tuning | Bạn | Bạn |

RDS không làm truy vấn chậm chạy nhanh hơn. Nó bỏ đi phần việc lặp lại của DBA hạ tầng, còn schema, index, khoá, vacuum vẫn là của bạn. Cái giá là không có SSH và không có quyền superuser đầy đủ, nên một số extension và tham số không dùng được. Cần vào OS thì tự cài trên EC2, hoặc RDS Custom for SQL Server. RDS Custom for Oracle ngừng hỗ trợ ngày 31/03/2027.

Storage là EBS nên mọi điều ở [bài EBS](./02-ebs-efs-fsx.md) áp dụng nguyên: gp3 hay io2, trần IOPS của volume và trần của instance class. Storage Auto Scaling tự nới khi sắp đầy, nhưng không thu lại được. Hết đĩa là sự cố nặng nhất và dễ phòng nhất, nên hãy đặt alarm cho `FreeStorageSpace`. PostgreSQL có một ca riêng: replication slot bị bỏ quên giữ WAL lại mãi cho tới khi đầy đĩa.

## Backup: chống lỗi của con người

Automated backup gồm một snapshot mỗi ngày cộng transaction log đẩy lên S3 khoảng 5 phút một lần. Muốn về 03:14, RDS dựng snapshot gần nhất trước đó rồi chạy lại log tới đúng giây đó.

| | Automated backup | Manual snapshot |
|---|---|---|
| Ai tạo | RDS, hằng ngày + transaction log | Bạn |
| Giữ bao lâu | 0–35 ngày (0 = tắt) | Đến khi bạn xoá |
| Point-in-time recovery | Có | Không, chỉ đúng thời điểm chụp |
| Copy sang Region/account khác | Được (qua replicate backup hoặc copy) | Được |

```bash
# Khôi phục về thời điểm ngay trước khi ai đó DELETE nhầm
aws rds restore-db-instance-to-point-in-time \
  --source-db-instance-identifier orders-prod \
  --target-db-instance-identifier orders-restore \
  --restore-time 2026-12-20T03:14:00Z
```

**Restore luôn tạo instance mới.** Vì vậy quy trình khi ai đó `DELETE` thiếu `WHERE` không phải là "tua ngược production". Bạn restore ra máy bên cạnh, tìm lại các dòng bị mất rồi chép về. RTO gồm thời gian dựng máy, thời gian chạy lại log (log nhiều thì lâu), và giai đoạn đĩa còn nạp block từ S3 nên truy vấn chậm. Đo thử một lần với dữ liệu thật thì mới có con số để cam kết.

Retention mặc định là 7 ngày nếu tạo bằng console nhưng chỉ **1 ngày nếu tạo bằng API, CLI**, nên cần ghi rõ trong Terraform. Tối đa 35 ngày, lâu hơn thì dùng snapshot tay hoặc AWS Backup. Automated backup mặc định bị xoá theo khi xoá instance.

## Multi-AZ: chống mất máy và mất AZ

```mermaid
flowchart LR
  subgraph I["Multi-AZ DB instance"]
    P1["Primary (AZ a)"] -->|sync storage| S1["Standby (AZ b) - khong doc"]
  end
  subgraph C["Multi-AZ DB cluster"]
    W["Writer (AZ a)"] -->|semi-sync| R1["Reader (AZ b)"]
    W -->|semi-sync| R2["Reader (AZ c)"]
  end
```

**Kiểu instance** nhân bản ở tầng block. Mỗi lần ghi, primary chờ standby ở AZ khác xác nhận đã có dữ liệu rồi mới trả `COMMIT`. Standby giống hệt tới từng block nên không mất giao dịch nào đã commit (RPO bằng 0). Engine trên standby không phục vụ truy vấn, vì vậy không đọc được. Cái giá là mỗi lần commit thêm một vòng mạng liên AZ, khoảng một hai mili giây. Ứng dụng commit từng dòng trong vòng lặp thấy rõ điều này, còn gộp nhiều dòng vào một transaction thì gần như không.

**Kiểu cluster** nhân bản ở tầng engine. Writer chỉ cần **một trong hai** reader xác nhận đã nhận log, nên commit nhanh hơn và hai reader đọc được. Nhưng "đã nhận" chưa phải "đã áp dụng": reader có replica lag, và khi failover nó phải áp dụng hết phần còn lại trước khi lên làm writer. Lag lớn thì failover lâu.

| Tiêu chí | Multi-AZ DB instance | Multi-AZ DB cluster |
|---|---|---|
| Số standby | 1 | 2 (đọc được) |
| Replication | Đồng bộ | Semi-synchronous (cần ack từ ít nhất 1 reader) |
| Phục vụ đọc | Không | Có (reader endpoint) |
| Thời gian failover điển hình | Khoảng 60–120 giây | Thường dưới 35 giây, phụ thuộc replica lag |
| Engine | MySQL, PostgreSQL, MariaDB, Oracle, SQL Server... | Chỉ MySQL và PostgreSQL |

### Điều gì xảy ra trong 60 giây failover

RDS phát hiện primary hỏng, chuyển vai trò cho standby, engine trên standby chạy crash recovery, rồi bản ghi DNS của endpoint được đổi sang IP mới. Chuỗi kết nối của bạn không đổi. Thế mà ứng dụng vẫn hay lỗi lâu hơn hẳn 60 giây. Có ba nguyên nhân quen thuộc:

1. **DNS bị cache.** JVM có thể giữ IP cũ rất lâu tuỳ cấu hình. Đặt `networkaddress.cache.ttl` từ 60 giây trở xuống.
2. **Kết nối chết mà không biết.** Máy cũ biến mất không gửi RST. Socket cứ chờ tới khi TCP timeout, trên Linux có thể hơn 15 phút. Cần đặt socket timeout, TCP keepalive ngắn, và để pool kiểm tra kết nối trước khi cho mượn.
3. **Không retry, hoặc retry sai.** Transaction dở dang mất hẳn, phải chạy lại từ đầu. Kết nối đứt đúng lúc `COMMIT` thì không biết đã ghi hay chưa, nên thao tác cần idempotency key.

Diễn tập bằng `reboot-db-instance --force-failover` ở staging. Đây là bài kiểm tra đáng làm nhất với một hệ thống nói mình có HA. Failover cũng xảy ra khi đổi instance class hay vá OS, không chỉ khi hỏng.

## Read replica: chống quá tải đọc

Replica nhận log từ primary một cách **bất đồng bộ** rồi áp dụng lại. Primary không chờ nên ghi không chậm đi, và cũng vì thế replica luôn trễ một khoảng. Bình thường là dưới một giây, có thể lên hàng phút khi primary ghi dồn dập, khi có transaction khổng lồ, hoặc khi một truy vấn báo cáo dài trên replica chặn việc áp dụng log.

Lỗi hay gặp là người dùng sửa hồ sơ, trang tải lại đọc từ replica và hiện dữ liệu cũ. Cách xử lý từ đơn giản tới chặt: đọc từ primary trong vài giây sau khi chính người đó ghi, luôn đọc primary cho các luồng như số dư và tồn kho, hoặc so vị trí log trước khi đọc.

Replica không giúp gì khi nghẽn ở **ghi**: mỗi replica phải áp dụng lại toàn bộ lượng ghi. Tối đa 15 replica với MySQL, MariaDB, PostgreSQL, đặt được ở Region khác. **Promote** là thao tác một chiều, do người quyết định, và có thể mất phần chưa kịp sao chép.

Multi-AZ và read replica giải hai bài toán khác nhau nên thường dùng cả hai.

## Kết nối và RDS Proxy

Mỗi kết nối PostgreSQL là một tiến trình trên server, tốn vài MB RAM và chi phí tạo. `max_connections` tính theo RAM của máy. Một trăm Lambda chạy song song, mỗi cái giữ một kết nối, là một trăm kết nối, phần lớn nhàn rỗi. Lên một nghìn thì database chết vì kết nối chứ không phải vì truy vấn.

```mermaid
flowchart LR
  L1["Lambda x 1000"] --> PX["RDS Proxy"]
  L2["ECS tasks"] --> PX
  PX -->|"it ket noi, tai su dung"| DB[("RDS / Aurora writer")]
  PX -.->|"xac thuc"| SM["IAM / Secrets Manager"]
```

**RDS Proxy** giữ một ít kết nối thật tới database và cho nhiều client dùng chung, mượn trả theo từng *transaction*. Khi failover, proxy giữ nguyên kết nối phía client và tự tìm writer mới mà không chờ DNS.

Điều kiện để dùng chung là kết nối không mang trạng thái riêng. Ứng dụng đặt biến session, dùng bảng tạm hoặc advisory lock thì proxy phải **ghim** (pin) client vào một kết nối cho tới khi xong, và lợi ích biến mất. Bật proxy rồi mà số kết nối tới database không giảm thì xem metric `DatabaseConnectionsCurrentlySessionPinned`. Proxy nằm trong VPC, không public, và thêm vài mili giây mỗi truy vấn. Ứng dụng chạy dài có pool sẵn với số lượng instance ít thì chưa chắc cần.

## Aurora khác ở tầng lưu trữ

```mermaid
flowchart TB
  W["Writer instance"] -->|"redo log"| V[("Cluster volume: 6 ban sao tren 3 AZ")]
  R1["Reader 1"] --> V
  R2["Reader 2 ... 15"] --> V
  CE["Cluster endpoint"] --> W
  RE["Reader endpoint"] --> R1
  RE --> R2
```

Database thường ghi mỗi thay đổi nhiều lần: vào log, vào trang dữ liệu, MySQL còn có doublewrite buffer. Bật Multi-AZ thì tất cả đi qua mạng thêm lần nữa. Ý tưởng của Aurora là **chỉ gửi redo log xuống tầng lưu trữ**, và tầng lưu trữ tự dựng trang dữ liệu từ log. Lượng dữ liệu qua mạng giảm mạnh.

Tầng lưu trữ chia dữ liệu thành các đoạn 10 GB, mỗi đoạn có **6 bản trên 3 AZ**. Ghi thành công khi 4 trong 6 bản xác nhận, và 3 bản đủ để phục hồi việc đọc. Con số này có lý do: mất cả một AZ là mất 2 bản, vẫn còn 4 để ghi tiếp. Mất một AZ cộng thêm một bản nữa thì còn 3, tạm dừng ghi nhưng không mất dữ liệu. Đoạn hỏng được chép lại từ các bản khác, và vì đoạn chỉ có 10 GB nên việc sửa mất rất ít thời gian.

Từ thiết kế này suy ra những khác biệt mà người dùng thấy:

- **Replica không có bản dữ liệu riêng.** Reader đọc cùng volume với writer, chỉ cần nhận thông báo để làm mới cache trong RAM. Vì vậy lag thường vài chục mili giây, và thêm một reader mất vài phút bất kể database lớn cỡ nào.
- **Crash recovery nhanh**, vì việc chạy lại log do tầng lưu trữ làm liên tục.
- **Failover sang reader có sẵn** thường dưới 60 giây, hay gặp khoảng 30. Không có reader nào thì phải tạo lại instance, có thể tới 10 phút. Sáu bản dữ liệu không giúp gì nếu chỉ có *một* máy chạy SQL.
- **Fast clone** tạo bản sao của database nhiều TB trong vài phút bằng copy-on-write. Rất hợp để thử migration trên dữ liệu thật.
- Volume tự lớn tới 256 TiB và tự co khi xoá bảng.

Ứng dụng dùng **cluster endpoint** để ghi và **reader endpoint** để đọc. Reader endpoint chia đều *kết nối*, không chia truy vấn. Pool giữ kết nối lâu thì tải có thể dồn vào một reader, và reader mới thêm vào chẳng ai nối tới.

Aurora vẫn chỉ có một writer, nên không giải quyết trần ghi. Chi phí cũng khác: bản Standard tính tiền theo I/O. Khi I/O vượt khoảng 25% hoá đơn Aurora thì **I/O-Optimized** (giá máy và lưu trữ cao hơn, không tính I/O) thường rẻ hơn. **Backtrack** (chỉ Aurora MySQL) tua ngược cluster tại chỗ mà không cần restore.

### Aurora serverless

Capacity tính bằng ACU, mỗi ACU khoảng 2 GiB RAM kèm CPU tương ứng, co giãn từng 0,5 ACU trong khi truy vấn vẫn chạy, dải 0 tới 384 tuỳ phiên bản. Đặt min bằng 0 thì cluster tự ngủ khi không có kết nối, và lần gọi đầu sau đó phải chờ khoảng chục giây hoặc hơn.

Có hai điều hay bị hiểu sai. Tốc độ tăng phụ thuộc capacity *hiện tại*: từ 0,5 ACU lên 64 mất nhiều thời gian hơn từ 16 lên 64, nên min quá thấp làm đợt tải đột ngột bị chậm. Và buffer cache co lại theo ACU, nên sau một đêm vắng thì sáng ra truy vấn phải đọc từ đĩa. Tải cao đều cả ngày thì máy provisioned có cam kết rẻ hơn. Bản serverless v1 đã bị bỏ, tài liệu nào nói serverless "không có replica" là đang nói v1.

### Nhiều Region

**Global Database** chép ở tầng lưu trữ sang tối đa 10 Region phụ, trễ thường dưới một giây. *Switchover* dùng khi chủ động đổi Region, chờ đồng bộ xong nên không mất dữ liệu. *Failover* dùng khi Region chính sập, có thể mất những giao dịch cuối. Writer endpoint toàn cục luôn trỏ tới nơi đang ghi.

**Aurora DSQL** là sản phẩm khác: SQL phân tán, ghi được ở nhiều Region với strong consistency, tương thích một phần PostgreSQL. Nó dùng optimistic concurrency nên giao dịch xung đột bị từ chối lúc commit và ứng dụng phải retry. Chưa nằm trong phạm vi đề SAA.

## Bảo mật và thay đổi

Database đặt trong subnet không có đường ra Internet, SG chỉ nhận từ SG của app. Mật khẩu master để RDS tự quản lý trong Secrets Manager. IAM authentication thay mật khẩu bằng token sống 15 phút, chỉ kiểm lúc mở kết nối, hợp với người và job hơn là ứng dụng mở kết nối liên tục.

Mã hoá KMS phải chọn **lúc tạo**. Instance chưa mã hoá thì copy snapshot kèm key rồi restore, tức là có thời gian dừng.

Nâng major version tại chỗ có thể dừng hàng chục phút và khó quay lại. **Blue/Green Deployment** dựng một bản green nhân bản logic từ production, bạn nâng cấp và kiểm tra trên đó, rồi switchover thường dưới một phút. Trước khi làm, xem những gì logical replication không chép được với engine của bạn. Để quá hạn hỗ trợ của phiên bản cũ thì bị tính phí **Extended Support** theo từng vCPU giờ, thường là bất ngờ khó chịu trên hoá đơn.

## Khi truy vấn chậm

Nhìn **CloudWatch Database Insights** (trước là Performance Insights) trước khi tăng máy. Nó cho biết các session đang chờ gì:

| Phiên đang chờ | Nghĩa là | Hướng xử lý |
|---|---|---|
| CPU | Truy vấn quét nhiều dòng, thiếu index | `EXPLAIN ANALYZE`, thêm index |
| Đọc đĩa | Dữ liệu nóng không vừa RAM | Index tốt hơn, rồi mới tới máy nhiều RAM |
| Khoá (`Lock`) | Transaction dài giữ khoá | Rút ngắn transaction, không gọi API bên ngoài trong transaction |
| Ghi log, commit | Commit quá nhiều lần | Gộp transaction, volume latency thấp |

Tăng instance chỉ thật sự đúng khi đã tối ưu truy vấn mà CPU hoặc RAM vẫn là giới hạn.

## Chọn cái nào

| Tín hiệu trong đề | Chọn |
|---|---|
| Transaction, JOIN, foreign key | RDS / Aurora |
| Tự failover khi mất AZ | Multi-AZ (hoặc Aurora có replica) |
| Vừa HA vừa đọc được standby, engine MySQL/PostgreSQL | Multi-AZ DB cluster |
| Báo cáo nặng ảnh hưởng ghi | Read Replica |
| DR cross-Region, RPO thấp, RTO vài phút | Aurora Global Database (RDS thường: cross-Region read replica) |
| Lambda làm cạn connection | RDS Proxy |
| Tải thất thường, idle nhiều | Aurora serverless |
| Cần OS access cho Oracle/SQL Server | EC2 (hoặc RDS Custom for SQL Server) |
| Key-value, scale ghi rất lớn | [DynamoDB](./05-dynamodb.md) |
| Giảm tải đọc lặp lại, latency dưới mili giây | [ElastiCache](./16-elasticache-and-purpose-built-databases.md) |

Aurora không mặc nhiên tốt hơn. Database vài chục GB, tải nhẹ, RDS PostgreSQL trên gp3 với Multi-AZ rẻ và dễ đoán chi phí hơn. So sánh: [RDS, Aurora, DynamoDB](../04-comparison-guides/02-rds-vs-aurora-vs-dynamodb.md).

## Câu hỏi phỏng vấn

> [!question]- Đã có Multi-AZ, vì sao vẫn cần backup?
> `DROP TABLE` được nhân bản đồng bộ sang standby ngay lập tức. Multi-AZ chống hỏng phần cứng, backup chống hỏng dữ liệu.

> [!question]- Failover xong 40 giây mà ứng dụng lỗi 10 phút, vì sao?
> Socket tới máy cũ vẫn treo chờ TCP timeout, và DNS bị cache trong tiến trình. Đặt socket timeout, keepalive, TTL DNS ngắn, hoặc dùng RDS Proxy.

> [!question]- Aurora chịu mất một AZ mà không dừng ghi bằng cách nào?
> Mỗi đoạn 10 GB có 6 bản, mỗi AZ 2 bản, ghi cần 4 xác nhận. Mất một AZ còn đúng 4. Đó là tầng dữ liệu. Tầng tính toán vẫn cần reader ở AZ khác để lên thay.

> [!question]- Thêm read replica mà primary vẫn quá tải, nghĩ gì?
> Tải là ghi, hoặc ứng dụng chưa chuyển truy vấn đọc sang replica. Nếu là ghi thì gộp batch, bỏ index thừa, đưa việc ghi qua hàng đợi, tách bảng nóng, rồi mới tính tới sharding.

> [!question]- Lambda gây "too many connections", tăng max_connections có được không?
> Chữa tạm. Mỗi kết nối tốn RAM nên tăng nữa thì hết bộ nhớ. RDS Proxy cộng với giới hạn concurrency của function giải quyết đúng nguyên nhân.

## Tham khảo

- [Amazon RDS User Guide — Multi-AZ](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.html)
- [Working with read replicas](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html)
- [Backup retention period](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_WorkingWithAutomatedBackups.BackupRetention.html)
- [Amazon RDS Proxy](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.html)
- [What is Amazon Aurora](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/CHAP_AuroraOverview.html)
- [Aurora serverless](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2.how-it-works.html)
- [Aurora Global Database](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html)

---

← [S3](./03-s3.md) · [DynamoDB](./05-dynamodb.md) → · Liên quan: [RDS vs Aurora vs DynamoDB](../04-comparison-guides/02-rds-vs-aurora-vs-dynamodb.md) · [Disaster Recovery](../03-architecture-patterns/07-disaster-recovery.md)
- [Aurora storage and reliability](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Aurora.Overview.StorageReliability.html)
- [High availability for Aurora](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.AuroraHighAvailability.html)
- [Bài báo Aurora (SIGMOD 2017)](https://www.amazon.science/publications/amazon-aurora-design-considerations-for-high-throughput-cloud-native-relational-databases)

---

← [S3](./03-s3.md) · [DynamoDB](./05-dynamodb.md) → · Liên quan: [RDS vs Aurora vs DynamoDB](../04-comparison-guides/02-rds-vs-aurora-vs-dynamodb.md) · [Disaster Recovery](../03-architecture-patterns/07-disaster-recovery.md)
