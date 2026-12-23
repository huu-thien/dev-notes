---
title: "Migration, truyền dữ liệu và backup"
status: done
---

# Migration, truyền dữ liệu và backup

> [!summary]
> Hầu hết công cụ migration làm cùng một việc: chép toàn bộ trong lúc hệ thống cũ vẫn chạy, chép tiếp phần thay đổi cho tới khi hai bên gần bằng nhau, rồi chuyển trong một khoảng dừng ngắn. MGN làm vậy với đĩa, DMS với database, DataSync với file. Phần khó là lần chuyển cuối và đường lùi, công cụ không lo hộ được.

## Mục lục

- [Chọn cách chuyển](#chọn-cách-chuyển)
- [Tính thời gian truyền trước](#tính-thời-gian-truyền-trước)
- [Server: Application Migration Service](#server-application-migration-service)
- [Database: DMS](#database-dms)
- [File: DataSync, Transfer Family, thiết bị vật lý](#file-datasync-transfer-family-thiết-bị-vật-lý)
- [Storage Gateway](#storage-gateway)
- [Backup](#backup)
- [Tình huống thiết kế](#tình-huống-thiết-kế)
- [Bảng chọn nhanh](#bảng-chọn-nhanh)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Chọn cách chuyển

| R | Nghĩa |
|---|---|
| Rehost | lift and shift (MGN) |
| Replatform | đổi nền nhẹ (DB tự quản sang RDS) |
| Repurchase | chuyển sang SaaS |
| Refactor | viết lại theo cloud native |
| Relocate | dời cả nền ảo hoá |
| Retain | giữ lại |
| Retire | tắt bỏ |

Rehost nhanh và ít rủi ro nhưng mang theo cả vấn đề cũ, và chi phí thường không giảm cho tới khi chỉnh lại kích thước máy. Refactor lợi nhiều nhất và lâu nhất. Khi có hạn đóng data center, cách thực tế là rehost phần lớn, replatform database sang RDS, tắt những gì không ai dùng, rồi cải tiến khi đã ở trên AWS. Vừa chuyển vừa viết lại thì khi lỗi không biết do bên nào.

Việc tốn thời gian nhất là tìm **phụ thuộc**. Server "không ai dùng" hoá ra chạy báo cáo cuối quý. Theo dõi kết nối mạng ít nhất một chu kỳ nghiệp vụ, và chuyển cùng nhau những máy nói chuyện nhiều với nhau. Ứng dụng gọi 200 truy vấn mỗi trang mà database ở lại phía bên kia đường truyền 20 ms thì mỗi trang chậm thêm 4 giây.

**Application Discovery Service** thu thập cấu hình, mức dùng và phụ thuộc của server tại chỗ (agentless hoặc agent), **Migration Hub** theo dõi tiến độ. Cả hai **không nhận khách mới từ 07/11/2025**: AWS hướng sang **AWS Transform**. Với đề thi: "lập danh mục và phụ thuộc trước khi migrate" là Discovery Service.

## Tính thời gian truyền trước

```text
thời gian = dung lượng (byte) × 8 / băng thông thực (bit/giây)

100 TB qua 1 Gbps dùng hết   ≈  9,3 ngày
100 TB qua 1 Gbps dùng 60%   ≈ 15,4 ngày
100 TB qua 100 Mbps dùng 80% ≈ 116 ngày
```

Phép tính một dòng này loại được nửa số phương án. Hàng triệu file nhỏ còn chậm hơn nhiều so với công thức, vì chi phí nằm ở mỗi file chứ không ở byte.

## Server: Application Migration Service

MGN (tài liệu hiện gọi là **AWS Transform MGN**) replicate ổ đĩa **ở mức block, liên tục** vào staging area rẻ trong account, chạy test, rồi **cutover** với downtime vài phút.

```mermaid
flowchart LR
    S[Server nguồn cài replication agent] -->|block liên tục| ST[Staging subnet trên AWS]
    ST --> T[Launch test instance]
    T --> C[Cutover sang EC2]
```

Tính năng replicate không cần agent sẽ ngừng hỗ trợ 15/12/2027. Cùng cơ chế block replication nhưng cho DR là **Elastic Disaster Recovery**.

Chạy test instance nhiều lần trước ngày thật, vì test không ảnh hưởng máy nguồn. Những thứ hay hỏng sau khi chuyển: IP ghi cứng trong cấu hình, license gắn với phần cứng, driver, giờ hệ thống, và firewall phía đối tác vẫn cho phép IP cũ.

## Database: DMS

- **Full load**, **CDC** (bắt thay đổi liên tục), hoặc cả hai: nguồn vẫn chạy khi migrate.
- Chạy trên replication instance (bật Multi-AZ) hoặc **DMS Serverless**.
- **Homogeneous** (MySQL → Aurora MySQL): DMS hoặc công cụ native.
- **Heterogeneous** (Oracle → PostgreSQL): chuyển schema và code bằng **Schema Conversion Tool** hoặc **DMS Schema Conversion**, sau đó DMS chuyển dữ liệu.
- Đích không chỉ database: S3, Kinesis, OpenSearch, Redshift.

DMS chuyển **dữ liệu**, và làm rất ít việc với phần còn lại. Nó tạo bảng và khoá chính tối thiểu ở đích, nhưng không mang theo index phụ, foreign key, sequence, trigger, view, stored procedure. Vì vậy:

- Tạo schema đầy đủ từ trước, tắt foreign key và trigger trong lúc full load, bật lại sau.
- **Đặt lại sequence** ở đích trước khi cho ghi. Quên bước này thì lệnh `INSERT` đầu tiên sau khi chuyển báo trùng khoá chính.
- Bảng không có khoá chính thì CDC áp dụng `UPDATE`, `DELETE` rất chậm hoặc sai.
- Cột LOB có chế độ giới hạn kích thước, và phần vượt bị **cắt** mà chỉ có cảnh báo trong log.
- Bật data validation để so từng dòng hai bên.

Cùng engine thì công cụ native (logical replication, binlog replication) thường trung thực hơn DMS.

### Lần chuyển cuối

1. Theo dõi CDC latency xuống gần 0 và ổn định vài ngày.
2. Hạ TTL DNS từ hôm trước.
3. Chuyển ứng dụng sang chỉ đọc, chờ latency về 0 thật sự.
4. So số dòng và tổng kiểm tra các bảng quan trọng, đặt lại sequence.
5. Đổi chuỗi kết nối, chạy kiểm tra khói, mở ghi.
6. **Đường lùi.** Từ lúc mở ghi, dữ liệu mới chỉ có ở đích. Muốn quay về được thì phải có replication ngược đã chạy sẵn. Không có thì sau bước này chỉ còn đường đi tới, và phải thống nhất điều đó trước.

## File: DataSync, Transfer Family, thiết bị vật lý

### DataSync

Đồng bộ online giữa **NFS, SMB, HDFS, object storage, Azure Blob** và **S3, EFS, FSx**, hoặc giữa các dịch vụ AWS và region. Có lịch, lọc, kiểm tra toàn vẹn, giữ metadata, chỉ chuyển phần thay đổi, giới hạn băng thông. Một task có thể dùng hết link 10 Gbps. Nguồn tại chỗ cần **agent**.

### Transfer Family

Endpoint được quản lý cho **SFTP, FTPS, FTP, AS2** và web app, dữ liệu nằm ở **S3 hoặc EFS**, xác thực bằng user tự quản, Directory Service hoặc IdP riêng. Đối tác giữ nguyên client. FTP chỉ nên trong VPC vì không mã hoá. Xem [FTPS](../../../07-devops-cloud/ftps/01-ftps.md).

### Snow Family và Data Transfer Terminal

- **Snowball Edge** (thiết bị vật lý, Storage Optimized hoặc Compute Optimized) dùng khi mạng quá chậm hoặc không có. AWS **không còn nhận khách mới** cho thiết bị Snow. Snowcone và Snowmobile đã ngừng.
- Thay thế hiện tại: DataSync, **Data Transfer Terminal** (mang thiết bị tới điểm của AWS), giải pháp đối tác, và Outposts cho edge compute.
- Câu đề "hàng chục TB, băng thông yếu, cần trong một tuần" vẫn thường mong đợi Snowball.

Ước lượng: 100 TB qua 1 Gbps chạy hết công suất là `100 × 10^12 × 8 / 10^9` = 800.000 giây, khoảng **9,3 ngày**, chưa tính overhead.

## Storage Gateway

Gateway (VM hoặc appliance tại chỗ, hoặc EC2) cho ứng dụng cũ dùng storage AWS qua giao thức quen thuộc, có cache cục bộ.

| Loại | Giao thức | Dữ liệu ở đâu | Dùng cho |
|---|---|---|---|
| S3 File Gateway | NFS, SMB | object S3 | file share, backup vào S3 |
| Volume Gateway cached | iSCSI | S3, cache tại chỗ | mở rộng dung lượng |
| Volume Gateway stored | iSCSI | tại chỗ, snapshot lên AWS | giữ truy cập nhanh toàn bộ |
| Tape Gateway | iSCSI VTL | S3 và Glacier | thay thư viện băng từ |

**FSx File Gateway** không còn nhận khách mới.

S3 File Gateway chỉ biết những thay đổi đi *qua nó*. Ghi thẳng vào bucket thì file share không thấy cho tới khi chạy refresh cache. Hai gateway cùng ghi một bucket có thể đè nhau.

## Backup

Backup phải sống sót trước đúng thứ làm mất dữ liệu gốc. Liệt kê theo sự cố:

| Sự cố | Bản sao nào còn dùng được |
|---|---|
| Xoá nhầm một bảng | Snapshot cùng account là đủ |
| Mất cả Region | Phải có bản ở Region khác |
| Account bị chiếm, kẻ tấn công xoá cả snapshot | Phải có bản ở **account khác**, có khoá |
| Dữ liệu hỏng âm thầm 40 ngày trước | Retention phải dài hơn thời gian phát hiện |

Nhân bản (Multi-AZ, S3 replication) không có trong bảng, vì nó nhân bản luôn cả lệnh xoá.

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

Vault Lock compliance mode không ai gỡ được, kể cả AWS Support. Retention đặt nhầm 70 năm thì phải trả tiền 70 năm. Thử ở governance trước, và tận dụng thời gian chờ để kiểm tra lại.

**Backup chưa từng restore thì chưa phải backup.** Một lần thử thật cho biết điều mà báo cáo "backup thành công" không nói: key KMS có dùng được ở account kia không, mất bao lâu, và ứng dụng có chạy được với dữ liệu đó không. Đo RTO bằng cách này, đừng ước lượng.

Lưu ý copy chéo account cần customer managed key, vì key mặc định của AWS không chia sẻ được.

Chiến lược DR: [disaster recovery](../03-architecture-patterns/07-disaster-recovery.md).

## Tình huống thiết kế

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

## Bảng chọn nhanh

| Tình huống | Chọn |
|---|---|
| 200 server VMware sang EC2 nhanh | MGN |
| Oracle sang Aurora PostgreSQL, downtime ngắn | Schema Conversion và DMS CDC |
| NAS NFS sang EFS, đồng bộ hằng đêm | DataSync |
| Đối tác upload SFTP vào S3 | Transfer Family |
| App tại chỗ cần file share, dữ liệu nằm S3 | S3 File Gateway |
| Backup nhiều dịch vụ, chống xoá | AWS Backup và Vault Lock |

## Câu hỏi phỏng vấn

> [!question]- Chuyển database 2 TB với downtime vài phút, làm thế nào?
> Full load trong lúc nguồn chạy, CDC theo kịp phần thay đổi, dừng ghi khi độ trễ gần 0, kiểm tra, đặt lại sequence, đổi kết nối. Chuẩn bị replication ngược nếu cần đường lùi.

> [!question]- Đã có replication sang Region khác, còn cần backup không?
> Cần. Replication chép cả lệnh xoá và dữ liệu hỏng trong vài giây. Backup giữ lại các thời điểm trong quá khứ.

> [!question]- DataSync khác Storage Gateway ở đâu?
> DataSync chép dữ liệu từ nơi này sang nơi kia rồi xong việc. Storage Gateway ở lại lâu dài để ứng dụng tại chỗ dùng S3 như ổ mạng hoặc đĩa.

> [!question]- Bảo vệ backup trước ransomware?
> Bản sao ở account khác mà quyền của production không chạm tới, Vault Lock hoặc air-gapped vault, và thử restore định kỳ.

> [!question]- Sau khi chuyển sang PostgreSQL bằng DMS, INSERT báo trùng khoá, vì sao?
> DMS chép giá trị khoá nhưng không cập nhật sequence ở đích, nên sequence vẫn ở 1. Chạy `setval` theo giá trị lớn nhất của từng bảng.

## Tham khảo

- [AWS DMS](https://docs.aws.amazon.com/dms/latest/userguide/Welcome.html)
- [Application Migration Service](https://docs.aws.amazon.com/mgn/latest/ug/what-is-application-migration-service.html)
- [DataSync](https://docs.aws.amazon.com/datasync/latest/userguide/what-is-datasync.html)
- [Transfer Family](https://docs.aws.amazon.com/transfer/latest/userguide/what-is-aws-transfer-family.html)
- [AWS Backup](https://docs.aws.amazon.com/aws-backup/latest/devguide/whatisbackup.html)
- [Snowball Edge availability change](https://docs.aws.amazon.com/snowball/latest/developer-guide/snowball-edge-availability-change.html)

---

← [18. Analytics và streaming](./18-analytics-and-streaming.md) · [20. Governance và dịch vụ khác](./20-governance-and-other-services.md) →
- [DMS: change data capture](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Task.CDC.html)
- [AWS Backup Vault Lock](https://docs.aws.amazon.com/aws-backup/latest/devguide/vault-lock.html)

---

← [18. Analytics và streaming](./18-analytics-and-streaming.md) · [20. Governance và dịch vụ khác](./20-governance-and-other-services.md) →
