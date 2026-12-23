---
title: "Migration, truyền dữ liệu và backup"
status: done
---

# Migration, truyền dữ liệu và backup

> [!summary] Tóm tắt 30 giây
> - Máy chủ: **Application Migration Service (MGN)**. Database: **DMS** (kèm chuyển schema khi khác engine).
> - File và object online: **DataSync**. Đối tác gửi qua SFTP/FTPS: **Transfer Family**. Ứng dụng tại chỗ dùng storage đám mây lâu dài: **Storage Gateway**.
> - **AWS Backup** quản backup tập trung, **Vault Lock** chống xoá.
> - **Snow Family** không còn nhận khách mới, **Application Discovery Service** và **Migration Hub** cũng vậy, nhưng vẫn có thể xuất hiện trong đề.

## Mục lục

- [1. Chiến lược 7 R](#1-chiến-lược-7-r)
- [2. Khám phá và lập kế hoạch](#2-khám-phá-và-lập-kế-hoạch)
- [3. Application Migration Service](#3-application-migration-service)
- [4. Database Migration Service](#4-database-migration-service)
- [5. DataSync, Transfer Family, Snow](#5-datasync-transfer-family-snow)
- [6. Storage Gateway](#6-storage-gateway)
- [7. AWS Backup](#7-aws-backup)
- [8. Tình huống thiết kế](#8-tình-huống-thiết-kế)
- [9. Bảng chọn nhanh và lỗi thường gặp](#9-bảng-chọn-nhanh-và-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Chiến lược 7 R

| R | Nghĩa |
|---|---|
| Rehost | lift and shift (MGN) |
| Replatform | đổi nền nhẹ (DB tự quản sang RDS) |
| Repurchase | chuyển sang SaaS |
| Refactor | viết lại theo cloud native |
| Relocate | dời cả nền ảo hoá |
| Retain | giữ lại |
| Retire | tắt bỏ |

## 2. Khám phá và lập kế hoạch

**Application Discovery Service** thu thập cấu hình, mức dùng và phụ thuộc của server tại chỗ (agentless hoặc agent), **Migration Hub** theo dõi tiến độ. Cả hai **không nhận khách mới từ 07/11/2025**: AWS hướng sang **AWS Transform**. Với đề thi: "lập danh mục và phụ thuộc trước khi migrate" là Discovery Service.

## 3. Application Migration Service

MGN (tài liệu hiện gọi là **AWS Transform MGN**) replicate ổ đĩa **ở mức block, liên tục** vào staging area rẻ trong account, chạy test, rồi **cutover** với downtime vài phút.

```mermaid
flowchart LR
    S[Server nguồn cài replication agent] -->|block liên tục| ST[Staging subnet trên AWS]
    ST --> T[Launch test instance]
    T --> C[Cutover sang EC2]
```

Tính năng replicate không cần agent sẽ ngừng hỗ trợ 15/12/2027. Cùng cơ chế block replication nhưng cho DR là **Elastic Disaster Recovery**.

## 4. Database Migration Service

- **Full load**, **CDC** (bắt thay đổi liên tục), hoặc cả hai: nguồn vẫn chạy khi migrate.
- Chạy trên replication instance (bật Multi-AZ) hoặc **DMS Serverless**.
- **Homogeneous** (MySQL → Aurora MySQL): DMS hoặc công cụ native.
- **Heterogeneous** (Oracle → PostgreSQL): chuyển schema và code bằng **Schema Conversion Tool** hoặc **DMS Schema Conversion**, sau đó DMS chuyển dữ liệu.
- Đích không chỉ database: S3, Kinesis, OpenSearch, Redshift.

## 5. DataSync, Transfer Family, Snow

### DataSync

Đồng bộ online giữa **NFS, SMB, HDFS, object storage, Azure Blob** và **S3, EFS, FSx**, hoặc giữa các dịch vụ AWS và region. Có lịch, lọc, kiểm tra toàn vẹn, giữ metadata, chỉ chuyển phần thay đổi, giới hạn băng thông. Một task có thể dùng hết link 10 Gbps. Nguồn tại chỗ cần **agent**.

### Transfer Family

Endpoint được quản lý cho **SFTP, FTPS, FTP, AS2** và web app, dữ liệu nằm ở **S3 hoặc EFS**, xác thực bằng user tự quản, Directory Service hoặc IdP riêng. Đối tác giữ nguyên client. FTP chỉ nên trong VPC vì không mã hoá. Xem [FTPS](../../../07-devops-cloud/ftps/01-ftps.md).

### Snow Family và Data Transfer Terminal

- **Snowball Edge** (thiết bị vật lý, Storage Optimized hoặc Compute Optimized) dùng khi mạng quá chậm hoặc không có. AWS **không còn nhận khách mới** cho thiết bị Snow. Snowcone và Snowmobile đã ngừng.
- Thay thế hiện tại: DataSync, **Data Transfer Terminal** (mang thiết bị tới điểm của AWS), giải pháp đối tác, và Outposts cho edge compute.
- Câu đề "hàng chục TB, băng thông yếu, cần trong một tuần" vẫn thường mong đợi Snowball.

Ước lượng: 100 TB qua 1 Gbps chạy hết công suất là `100 × 10^12 × 8 / 10^9` = 800.000 giây, khoảng **9,3 ngày**, chưa tính overhead.

## 6. Storage Gateway

Gateway (VM hoặc appliance tại chỗ, hoặc EC2) cho ứng dụng cũ dùng storage AWS qua giao thức quen thuộc, có cache cục bộ.

| Loại | Giao thức | Dữ liệu ở đâu | Dùng cho |
|---|---|---|---|
| S3 File Gateway | NFS, SMB | object S3 | file share, backup vào S3 |
| Volume Gateway cached | iSCSI | S3, cache tại chỗ | mở rộng dung lượng |
| Volume Gateway stored | iSCSI | tại chỗ, snapshot lên AWS | giữ truy cập nhanh toàn bộ |
| Tape Gateway | iSCSI VTL | S3 và Glacier | thay thư viện băng từ |

**FSx File Gateway** không còn nhận khách mới.

## 7. AWS Backup

Một nơi đặt **backup plan** (lịch, retention, chuyển cold storage) cho EC2, EBS, RDS, Aurora, DynamoDB, EFS, FSx, S3, Storage Gateway, VMware... chọn resource theo **tag**.

- Copy **cross-region** và **cross-account**, quản toàn Organizations bằng backup policy.
- **Vault Lock**: WORM. Governance mode người đủ quyền gỡ được, compliance mode sau thời gian chờ thì không ai xoá được, kể cả root.
- **Logically air-gapped vault**: vault cách ly chống ransomware, chia sẻ để khôi phục từ account khác.
- **Restore testing** tự thử khôi phục.

```json
{
  "BackupPlanName": "daily-35d",
  "Rules": [{
    "RuleName": "daily",
    "TargetBackupVaultName": "prod",
    "ScheduleExpression": "cron(0 18 * * ? *)",
    "Lifecycle": { "DeleteAfterDays": 35 }
  }]
}
```

Chiến lược DR (backup and restore, pilot light, warm standby, multi-site): [disaster recovery](../03-architecture-patterns/07-disaster-recovery.md).

## 8. Tình huống thiết kế

### Đóng data center: 150 server, 1 database Oracle, 80 TB file

```mermaid
flowchart TD
    A[Khảo sát và gom theo wave] --> B[Thiết lập landing zone và Direct Connect]
    B --> C[MGN replicate server]
    B --> D[Schema Conversion rồi DMS full load và CDC]
    B --> E[DataSync chuyển file, chạy lặp phần thay đổi]
    C --> F[Cutover theo wave]
    D --> F
    E --> F
```

- File: tính thời gian trước. 80 TB qua 1 Gbps mất hơn 7 ngày khi dùng hết băng thông, nên chạy DataSync sớm và đồng bộ delta trước cutover.
- Database: cho ứng dụng chạy thử trên đích nhiều lần trước ngày chuyển.
- Kế hoạch rollback cho từng wave.

```bash
aws datasync create-task \
  --source-location-arn arn:aws:datasync:ap-southeast-1:123456789012:location/loc-source \
  --destination-location-arn arn:aws:datasync:ap-southeast-1:123456789012:location/loc-dest \
  --options TransferMode=CHANGED,VerifyMode=ONLY_FILES_TRANSFERRED,BytesPerSecond=62500000
```

`BytesPerSecond` giới hạn khoảng 500 Mbps để không nghẽn đường truyền giờ làm việc.

### Đối tác gửi file mỗi ngày

Transfer Family SFTP ghi vào S3, sự kiện S3 kích hoạt Lambda hoặc Step Functions để kiểm tra và nạp dữ liệu. Đối tác chỉ đổi hostname và key.

### Yêu cầu giữ backup 7 năm không ai được xoá

Backup plan chuyển sang cold storage sau 90 ngày, retention 7 năm, vault bật **Vault Lock compliance mode**, copy sang account riêng. Chạy thử ở governance mode trước vì compliance mode không quay lại được.

## 9. Bảng chọn nhanh và lỗi thường gặp

| Tình huống | Chọn |
|---|---|
| 200 server VMware sang EC2 nhanh | MGN |
| Oracle sang Aurora PostgreSQL, downtime ngắn | Schema Conversion và DMS CDC |
| NAS NFS sang EFS, đồng bộ hằng đêm | DataSync |
| Đối tác upload SFTP vào S3 | Transfer Family |
| App tại chỗ cần file share, dữ liệu nằm S3 | S3 File Gateway |
| Backup nhiều dịch vụ, chống xoá | AWS Backup và Vault Lock |

- ❌ Dùng DataSync làm truy cập lâu dài cho app tại chỗ. ✅ Storage Gateway.
- ❌ Chỉ dùng DMS cho migrate khác engine rồi mong có stored procedure. ✅ DMS chuyển dữ liệu, schema và code cần conversion.
- ❌ Backup nằm cùng account, cùng region với dữ liệu gốc. ✅ Copy sang account và region khác.
- ❌ Chưa từng thử restore. ✅ Restore testing định kỳ.
- ❌ Đề xuất đặt Snowball cho khách hàng mới ngoài thực tế. ✅ Kiểm tra tình trạng dịch vụ.

## 10. Câu hỏi phỏng vấn

> [!question]- Migrate database 2 TB với downtime vài phút?
> Full load cộng CDC bằng DMS hoặc replication native, theo dõi lag về 0, dừng ghi, chuyển connection string, giữ đường lùi bằng replication ngược hoặc snapshot.

> [!question]- DataSync khác Storage Gateway?
> DataSync để **chuyển, đồng bộ** dữ liệu. Storage Gateway để ứng dụng tại chỗ **tiếp tục truy cập** storage trên AWS.

> [!question]- Chống ransomware cho backup?
> Vault Lock compliance mode hoặc logically air-gapped vault, copy cross-account, quyền tách biệt, restore test.

## Tham khảo

- [AWS DMS](https://docs.aws.amazon.com/dms/latest/userguide/Welcome.html)
- [Application Migration Service](https://docs.aws.amazon.com/mgn/latest/ug/what-is-application-migration-service.html)
- [DataSync](https://docs.aws.amazon.com/datasync/latest/userguide/what-is-datasync.html)
- [Transfer Family](https://docs.aws.amazon.com/transfer/latest/userguide/what-is-aws-transfer-family.html)
- [AWS Backup](https://docs.aws.amazon.com/aws-backup/latest/devguide/whatisbackup.html)
- [Snowball Edge availability change](https://docs.aws.amazon.com/snowball/latest/developer-guide/snowball-edge-availability-change.html)

---

← [18. Analytics và streaming](./18-analytics-and-streaming.md) · [20. Governance và dịch vụ khác](./20-governance-and-other-services.md) →
