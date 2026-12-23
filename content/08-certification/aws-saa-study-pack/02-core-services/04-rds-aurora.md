---
title: Amazon RDS và Amazon Aurora
status: done
---

# Amazon RDS và Amazon Aurora

> [!summary] Tóm tắt 30 giây
> - **RDS** là database quan hệ managed: AWS lo hạ tầng, patch, backup, failover; bạn lo schema, query, tuning.
> - **Multi-AZ = HA** (đồng bộ, failover tự động). **Read Replica = scale đọc** (bất đồng bộ, promote thủ công). **Backup = khôi phục dữ liệu**, không phải HA.
> - **Multi-AZ DB cluster** (1 writer + 2 standby đọc được) khác **Multi-AZ DB instance** (1 standby không đọc được).
> - **Aurora** tách compute và storage: 6 bản sao trên 3 AZ, tối đa 256 TiB, tối đa 15 replica, có Serverless (scale tới 0 ACU) và Global Database (tối đa 10 Region phụ).
> - Nhiều kết nối ngắn (Lambda) → **RDS Proxy**. Cần scale ghi gần như không giới hạn theo key → xem [DynamoDB](./05-dynamodb.md).

## Mục lục

- [Mục tiêu học](#mục-tiêu-học)
- [RDS là gì](#rds-là-gì)
- [Backup và khôi phục](#backup-và-khôi-phục)
- [Multi-AZ: hai kiểu triển khai](#multi-az-hai-kiểu-triển-khai)
- [Read Replica](#read-replica)
- [RDS Proxy](#rds-proxy)
- [Bảo mật, mã hoá và vận hành](#bảo-mật-mã-hoá-và-vận-hành)
- [Aurora](#aurora)
- [Aurora Serverless](#aurora-serverless)
- [Aurora Global Database và DSQL](#aurora-global-database-và-dsql)
- [Chọn cái nào](#chọn-cái-nào)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Exam focus](#exam-focus)
- [Mini scenarios](#mini-scenarios)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)

## Mục tiêu học

- Phân biệt rõ Multi-AZ, Read Replica, backup theo mục đích.
- Biết Aurora khác RDS "classic" ở kiến trúc nào và hệ quả thực tế.
- Chọn đúng giải pháp cho HA, scale đọc, DR cross-Region, kết nối từ serverless.

## RDS là gì

**Amazon RDS** chạy database engine trên hạ tầng AWS quản lý. Engine hiện có: MySQL, PostgreSQL, MariaDB, Oracle, SQL Server, Db2, và Aurora (MySQL/PostgreSQL-compatible).

| Việc | Tự cài trên EC2 | RDS |
|---|---|---|
| Phần cứng, OS, patch engine | Bạn | AWS (theo maintenance window) |
| Backup, point-in-time recovery | Tự dựng | Có sẵn |
| Failover HA | Tự dựng | Bật Multi-AZ |
| Truy cập OS (SSH) | Có | Không |
| Schema, index, query tuning | Bạn | Bạn |

Cần truy cập OS để cài phần mềm đi kèm database → dùng EC2, hoặc **RDS Custom** cho SQL Server.

> RDS Custom for Oracle ngừng hỗ trợ ngày 31/03/2027 (AWS khuyến nghị chuyển sang EC2). RDS for Oracle và RDS Custom for SQL Server không bị ảnh hưởng.

**Storage** của RDS dùng EBS: General Purpose SSD (gp3 là lựa chọn mặc định hợp lý) và Provisioned IOPS (io2/io1) cho workload I/O cao và ổn định. **Storage Auto Scaling** tự tăng dung lượng khi sắp đầy (dung lượng đã cấp không tự giảm được).

## Backup và khôi phục

| | Automated backup | Manual snapshot |
|---|---|---|
| Ai tạo | RDS, hằng ngày + transaction log | Bạn |
| Giữ bao lâu | 0–35 ngày (0 = tắt) | Đến khi bạn xoá |
| Point-in-time recovery | Có | Không, chỉ đúng thời điểm chụp |
| Copy sang Region/account khác | Được (qua replicate backup hoặc copy) | Được |

- Retention mặc định: **7 ngày khi tạo bằng console, 1 ngày khi tạo bằng API/CLI**.
- Instance đang có read replica thì không đặt retention = 0 được. Multi-AZ DB cluster: 1–35 ngày.
- Đổi retention giữa 0 và khác 0 gây outage.
- **Restore luôn tạo instance mới với endpoint mới** — không ghi đè instance cũ.

```bash
# Khôi phục về thời điểm ngay trước khi ai đó DELETE nhầm
aws rds restore-db-instance-to-point-in-time \
  --source-db-instance-identifier orders-prod \
  --target-db-instance-identifier orders-restore \
  --restore-time 2026-12-20T03:14:00Z
```

## Multi-AZ: hai kiểu triển khai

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

| Tiêu chí | Multi-AZ DB instance | Multi-AZ DB cluster |
|---|---|---|
| Số standby | 1 | 2 (đọc được) |
| Replication | Đồng bộ | Semi-synchronous (cần ack từ ít nhất 1 reader) |
| Phục vụ đọc | Không | Có (reader endpoint) |
| Thời gian failover điển hình | Khoảng 60–120 giây | Thường dưới 35 giây, phụ thuộc replica lag |
| Engine | MySQL, PostgreSQL, MariaDB, Oracle, SQL Server... | Chỉ MySQL và PostgreSQL |

**Failover làm gì:** RDS không tạo instance mới. Nó nâng standby lên primary và đổi bản ghi DNS của endpoint. Ứng dụng phải:

- Kết nối bằng **endpoint DNS**, không hardcode IP.
- Không cache DNS quá lâu (chú ý JVM).
- Có retry và reconnect, vì connection đang mở sẽ đứt.

Trigger failover: AZ lỗi, instance lỗi, lỗi mạng tới primary, đổi instance class, patch OS; hoặc bạn chủ động `reboot --force-failover` để diễn tập.

## Read Replica

Bản sao **bất đồng bộ** dùng engine-native replication, chỉ đọc, có endpoint riêng.

- Tối đa 15 replica mỗi instance với MySQL, MariaDB, PostgreSQL (Oracle và SQL Server ít hơn).
- Cùng AZ, khác AZ, hoặc **cross-Region**. Data transfer replication trong cùng Region không tính phí.
- **Promote** thành instance độc lập là thao tác thủ công, một chiều (replication dừng hẳn).
- RDS **không auto scale** số replica (Aurora thì có Aurora Auto Scaling).
- Replica lag → đọc ngay sau khi ghi có thể thấy dữ liệu cũ. Đọc "read-your-own-write" thì gửi vào primary.

> [!tip] Multi-AZ và Read Replica dùng cùng lúc được
> Yêu cầu "tự phục hồi khi mất AZ **và** báo cáo nặng không ảnh hưởng ghi" = Multi-AZ **cộng** Read Replica. Read Replica cũng có thể bật Multi-AZ riêng.

## RDS Proxy

Connection pool managed đặt giữa ứng dụng và database.

```mermaid
flowchart LR
  L1["Lambda x 1000"] --> PX["RDS Proxy"]
  L2["ECS tasks"] --> PX
  PX -->|"it ket noi, tai su dung"| DB[("RDS / Aurora writer")]
  PX -.->|"xac thuc"| SM["IAM / Secrets Manager"]
```

- Giải quyết **connection storm**: Lambda scale lên hàng trăm execution environment, mỗi cái mở 1 connection sẽ làm cạn `max_connections`.
- Giảm gián đoạn khi failover: proxy giữ connection phía client và tự nối sang standby.
- Hỗ trợ IAM authentication, lấy credential từ Secrets Manager.
- Phải cùng VPC với database, **không public**.
- **Pinning**: session state (biến session, statement text > 16 KB...) khiến proxy ghim client vào 1 connection, mất lợi ích pooling.

## Bảo mật, mã hoá và vận hành

- Đặt trong private subnet, `PubliclyAccessible = false`, security group chỉ cho phép SG của tầng app (xem [VPC](./06-vpc.md)).
- **Encryption at rest** bằng KMS (bao gồm storage, backup, snapshot, replica). Instance chưa mã hoá: copy snapshot có bật mã hoá → restore thành instance mới → chuyển ứng dụng sang.
- **In transit**: TLS. **IAM database authentication** cho MySQL/PostgreSQL/MariaDB dùng token ngắn hạn thay password. Password master nên để RDS quản lý trong Secrets Manager (xem [KMS và Secrets](./14-kms-secrets-manager-parameter-store.md)).
- **Blue/Green Deployments**: tạo môi trường green sao chép production, nâng major version hoặc đổi schema tương thích trên green, rồi switchover nhanh và an toàn hơn in-place upgrade.
- **RDS Extended Support**: tiếp tục chạy major version đã hết hạn cộng đồng, có tính phí thêm.
- **CloudWatch Database Insights** (kế thừa Performance Insights) để tìm query gây tải.

## Aurora

Aurora giữ giao thức MySQL/PostgreSQL nhưng thay toàn bộ tầng storage.

```mermaid
flowchart TB
  W["Writer instance"] -->|"redo log"| V[("Cluster volume: 6 ban sao tren 3 AZ")]
  R1["Reader 1"] --> V
  R2["Reader 2 ... 15"] --> V
  CE["Cluster endpoint"] --> W
  RE["Reader endpoint"] --> R1
  RE --> R2
```

- Cluster volume **tự tăng tới 256 TiB** (tuỳ engine version), độc lập với compute.
- 6 bản sao trên 3 AZ; vẫn ghi được khi mất 2 bản, vẫn đọc được khi mất 3 bản.
- Tối đa **15 Aurora Replica** dùng chung volume, replica lag thường rất nhỏ; replica đồng thời là failover target (chọn theo promotion tier 0–15). Failover thường khoảng 30 giây, có replica sẵn thì nhanh hơn việc tạo instance mới rất nhiều.
- **Endpoint**: cluster (ghi), reader (load balance kết nối đọc), custom (nhóm instance riêng, ví dụ cho analytics), instance.
- **Fast clone**: copy-on-write, tạo bản test từ production trong vài phút, chỉ tốn thêm storage cho phần khác biệt.
- **Backtrack** (chỉ Aurora MySQL): tua cluster ngược về thời điểm trước mà không restore.
- **Aurora I/O-Optimized**: không tính phí theo I/O, đổi lại giá instance và storage cao hơn. Hợp khi chi phí I/O chiếm phần lớn hoá đơn (AWS gợi ý ngưỡng khoảng 25%).

## Aurora Serverless

Tên hiện tại là **Aurora serverless** (trước đây gọi Serverless v2). Serverless **v1 đã bị deprecated** — tài liệu cũ nói v1 "pause khi idle, không có replica" thì bỏ qua.

- Đơn vị **ACU** ≈ 2 GiB RAM kèm CPU và network tương ứng.
- Dải capacity tới **0–384 ACU** (tuỳ engine version và platform version).
- Đặt min = **0 ACU** → tự **auto-pause** khi không có kết nối, lúc resume có độ trễ.
- Scale theo bước nhỏ từ 0.5 ACU, không cắt kết nối hay transaction đang chạy.
- Có reader, Multi-AZ, Global Database; trộn được writer provisioned với reader serverless (mixed cluster).

Hợp với: tải thất thường, môi trường dev/test, ứng dụng multi-tenant, sản phẩm mới chưa biết tải. Tải cao và đều 24/7 thì provisioned + Reserved Instance / Database Savings Plan thường rẻ hơn.

## Aurora Global Database và DSQL

**Aurora Global Database:** 1 Region primary (ghi) + tối đa **10 Region phụ** chỉ đọc, replicate ở tầng storage, độ trễ thường dưới 1 giây.

| Thao tác | Dùng khi | Mất dữ liệu |
|---|---|---|
| **Switchover** | Chủ động đổi Region (diễn tập, xoay Region) | Không |
| **Failover** | Region primary sự cố | Có thể mất phần chưa replicate (RPO > 0) |

- **Global writer endpoint** luôn trỏ vào writer hiện tại, ứng dụng không phải đổi connection string.
- **Write forwarding**: secondary nhận lệnh ghi và chuyển về primary.

**Aurora DSQL** là dịch vụ khác: SQL phân tán serverless, tương thích một phần PostgreSQL, active-active đa Region với strong consistency. Đây không phải "Aurora Serverless", và hiện không nằm trong danh sách in-scope được liệt kê của đề SAA.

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

## Lỗi thường gặp

❌ Thêm Read Replica để đáp ứng yêu cầu High Availability.
✅ Read Replica không tự failover. Dùng Multi-AZ.

❌ Coi snapshot hằng đêm là giải pháp availability.
✅ Restore tạo instance mới, mất nhiều phút đến hàng giờ. Đó là recovery, không phải HA.

❌ Nghĩ standby của Multi-AZ DB instance chia tải đọc được.
✅ Chỉ Multi-AZ DB **cluster** hoặc Read Replica mới đọc được.

❌ Database ở public subnet để "debug cho tiện".
✅ Private subnet, truy cập qua Systems Manager Session Manager port forwarding hoặc VPN.

❌ Lambda mở connection mới mỗi lần invoke.
✅ Khởi tạo client ngoài handler và dùng RDS Proxy.

❌ Luôn chọn Aurora vì "tốt hơn".
✅ Workload nhỏ, ổn định, ràng buộc chi phí: RDS thường vẫn là đáp án đúng.

❌ Scale up instance mãi để chịu ghi.
✅ Có trần phần cứng. Xem lại data model: tách read, cache, queue hoá ghi (SQS), hoặc chuyển phần key-value sang DynamoDB.

## Exam focus

### Must know for exam

- Multi-AZ (sync, HA) khác Read Replica (async, scale đọc) khác Backup (recovery).
- Multi-AZ chỉ trong một Region; cross-Region cần replica hoặc Global Database.
- Aurora: 6 bản / 3 AZ, 15 replica, reader endpoint, Global Database, serverless.
- RDS Proxy cho serverless và failover nhanh hơn.

### Important

- Retention tối đa 35 ngày; cần giữ lâu hơn → manual snapshot hoặc AWS Backup.
- Mã hoá instance chưa mã hoá phải đi qua snapshot copy.

### Nice to know

- Parameter group, option group, Blue/Green, Backtrack, I/O-Optimized.

## Mini scenarios

**Tình huống:** Hệ thống tài chính có báo cáo đọc nặng hằng ngày, không được ảnh hưởng ghi, và phải tự failover khi mất AZ.
**Đáp án đúng:** Multi-AZ cho primary, thêm Read Replica cho báo cáo.
**Vì sao:** Hai yêu cầu độc lập, mỗi cơ chế giải quyết một yêu cầu.

**Tình huống:** SaaS dùng PostgreSQL cần chuyển sang Region khác trong vài phút khi Region chính chết, mất dữ liệu tối đa vài giây.
**Đáp án đúng:** Aurora PostgreSQL với Global Database.
**Vì sao:** Replication ở tầng storage có lag thấp và có managed failover; restore từ snapshot không đạt RTO/RPO này.

**Tình huống:** API chạy Lambda, giờ cao điểm database báo `too many connections`.
**Đáp án đúng:** Thêm RDS Proxy.
**Vì sao:** Pool và tái sử dụng connection, không phải tăng instance size để tăng `max_connections`.

## Câu hỏi phỏng vấn

> [!question]- Vì sao failover Multi-AZ không cần đổi connection string nhưng ứng dụng vẫn lỗi trong chốc lát?
> Endpoint giữ nguyên, chỉ DNS trỏ sang instance mới. Connection TCP đang mở bị đứt và transaction dở dang mất, nên ứng dụng phải reconnect, retry, và không cache DNS lâu.

> [!question]- Aurora khác RDS MySQL Multi-AZ ở đâu?
> RDS dựa vào EBS và replication giữa các instance. Aurora dùng cluster volume phân tán chia sẻ cho mọi instance: chỉ gửi redo log xuống storage, replica không phải giữ bản dữ liệu riêng, nên lag thấp, thêm replica nhanh, failover nhanh.

> [!question]- Khi nào read replica làm hệ thống sai?
> Khi nghiệp vụ cần đọc ngay dữ liệu vừa ghi (số dư, tồn kho). Async replication có lag; phải đọc từ writer cho các luồng đó và theo dõi metric `ReplicaLag`.

> [!question]- RPO và RTO của restore từ automated backup?
> Point-in-time recovery cho phép về thời điểm gần đây (transaction log được đẩy lên định kỳ, khoảng 5 phút), còn RTO phụ thuộc kích thước dữ liệu vì phải tạo instance mới.

## Checklist tự ôn

- [ ] Tôi nói được mục đích của Multi-AZ, Read Replica, backup.
- [ ] Tôi phân biệt Multi-AZ DB instance và DB cluster.
- [ ] Tôi biết Aurora khác RDS ở storage, replica, failover.
- [ ] Tôi biết khi nào dùng RDS Proxy, Aurora serverless, Global Database.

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
