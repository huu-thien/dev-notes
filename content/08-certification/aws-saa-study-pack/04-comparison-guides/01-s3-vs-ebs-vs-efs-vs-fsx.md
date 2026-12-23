---
title: "S3 vs EBS vs EFS vs FSx: chọn đúng loại storage"
status: done
---

# S3 vs EBS vs EFS vs FSx

Đọc sau [EBS, EFS, FSx](../02-core-services/02-ebs-efs-fsx.md) và [S3](../02-core-services/03-s3.md). Bài này không dạy lại từng service, chỉ giúp ra quyết định.

> [!summary] Tóm tắt 30 giây
> - **S3** là object storage, gọi qua API. **EBS** là block storage (ổ đĩa) của EC2. **EFS** là file system NFS dùng chung cho Linux. **FSx** là file system chuyên dụng (Windows, Lustre, NetApp ONTAP, OpenZFS).
> - Hỏi theo thứ tự: ứng dụng cần **giao diện nào** (API, block, file), **protocol nào** (NFS, SMB, Lustre), **bao nhiêu máy** truy cập, **ở mấy AZ**.
> - Cần dữ liệu trong S3 nhưng đọc ghi như file: có **S3 Files** (NFS, ra mắt 04/2026) và **Mountpoint for Amazon S3**.
> - **Instance Store** nhanh nhưng mất dữ liệu khi instance stop, hibernate hoặc terminate.

## Mục lục

- [Bảng so sánh nhanh](#bảng-so-sánh-nhanh)
- [Ba mô hình truy cập](#ba-mô-hình-truy-cập)
- [Block storage: EBS và Instance Store](#block-storage-ebs-và-instance-store)
- [File storage: EFS và FSx](#file-storage-efs-và-fsx)
- [Khi nào chọn cái nào](#khi-nào-chọn-cái-nào)
- [Ví dụ hoàn chỉnh](#ví-dụ-hoàn-chỉnh)
- [Must know for exam](#must-know-for-exam)
- [Common traps](#common-traps)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Mini scenario](#mini-scenario)
- [Key takeaways](#key-takeaways)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)
- [Xem tiếp / Liên kết liên quan](#xem-tiếp--liên-kết-liên-quan)

## Bảng so sánh nhanh

| Tiêu chí | S3 | EBS | EFS | FSx |
|---|---|---|---|---|
| Loại | Object | Block | File | File |
| Truy cập | HTTPS API | Gắn vào EC2 | NFSv4 | SMB, NFS, Lustre, iSCSI (tuỳ loại) |
| Phạm vi mặc định | Regional (từ 3 AZ) | 1 AZ | Regional hoặc One Zone | Single-AZ hoặc Multi-AZ |
| Nhiều máy cùng dùng | Có | Không (trừ Multi-Attach) | Có | Có |
| Dung lượng | Không giới hạn số object, mỗi object tối đa 50 TB | gp3, io2 tới 64 TiB mỗi volume | Tự co giãn | Cấp phát theo file system |
| Tính tiền | Theo dữ liệu lưu, request, transfer | Theo dung lượng cấp phát | Theo dữ liệu lưu và throughput | Theo dung lượng và throughput cấp phát |

> [!note] Con số cũ
> Tài liệu cũ ghi S3 object tối đa 5 TB và gp3 tối đa 16 TiB. Hiện tại là 50 TB (một lần PUT tối đa 5 GB, phần còn lại dùng multipart upload) và 64 TiB. Đề soạn trước thay đổi có thể vẫn dùng số cũ.

## Ba mô hình truy cập

```mermaid
flowchart LR
  app["Ứng dụng"] -->|"PUT và GET cả object"| s3["S3 bucket"]
  os["OS trên EC2"] -->|"đọc ghi từng block"| ebs["EBS volume"]
  c1["EC2 AZ-a"] -->|"NFS"| efs["EFS mount target"]
  c2["EC2 AZ-b"] -->|"NFS"| efs
  win["Windows client"] -->|"SMB"| fsx["FSx for Windows"]
```

- **Object**: mỗi object gồm key, data, metadata. Không sửa được một vài byte giữa file, muốn đổi thì ghi object mới. "Thư mục" chỉ là prefix của key. S3 có strong read-after-write consistency.
- **Block**: OS tự format (ext4, XFS, NTFS) và quản lý file. Phù hợp database, boot volume.
- **File**: server quản lý thư mục, quyền, file lock. Nhiều client mount cùng lúc.

### S3 nhìn như file system

| Cách | Bản chất | Dùng khi | Giới hạn chính |
|---|---|---|---|
| **Mountpoint for Amazon S3** | Client mã nguồn mở, dịch thao tác file thành S3 API | Đọc nhiều, ghi file mới tuần tự (ML, analytics) | Không phải POSIX đầy đủ |
| **S3 Files** | File system NFS 4.1, 4.2 xây trên EFS, đồng bộ hai chiều với bucket | Cần POSIX, file lock trên dữ liệu đang nằm trong S3 | General purpose bucket, tính thêm phí lớp high-performance |
| **S3 File Gateway** | Appliance NFS, SMB đặt tại on-premises | Ứng dụng on-premises ghi file thẳng vào S3 | Đi qua gateway, có cache cục bộ |

> [!warning] Câu "S3 không mount được" đã lỗi thời
> Đề SAA soạn trước 04/2026 vẫn coi "mount, POSIX, file lock" là dấu hiệu loại S3. Khi thi, nếu đáp án không nhắc S3 Files thì dùng cách suy luận cũ: chọn EFS hoặc FSx.

## Block storage: EBS và Instance Store

| Volume | Nhóm | Max IOPS | Max throughput | Dùng cho |
|---|---|---|---|---|
| gp3 | SSD general purpose | 80.000 | 2.000 MiB/s | Mặc định cho đa số, IOPS chỉnh độc lập với dung lượng |
| gp2 | SSD (đời trước) | 16.000 | 250 MiB/s | Hệ thống cũ, nên chuyển sang gp3 |
| io2 Block Express | SSD provisioned IOPS | 256.000 | 4.000 MiB/s | Database quan trọng, durability 99.999% |
| st1 | HDD | 500 | 500 MiB/s | Đọc ghi tuần tự lớn (log, big data) |
| sc1 | HDD | 250 | 250 MiB/s | Dữ liệu lạnh, rẻ nhất |

- HDD (st1, sc1) **không làm boot volume** được.
- AWS đã thêm **gp3a, io2a (Adaptive Volumes)**: chỉ trả tiền cho phần dữ liệu thực ghi.
- **Snapshot** lưu incremental, phạm vi Region, copy được sang Region khác. Muốn chuyển volume sang AZ khác: snapshot rồi tạo volume mới.

### Multi-Attach và Multi-AZ volume

- **Multi-Attach**: chỉ io1, io2, io2a. Tối đa 16 instance Nitro **trong cùng 1 AZ**. Cần cluster file system (ext4, XFS thường sẽ làm hỏng dữ liệu). Không dùng làm boot volume.
- **Multi-AZ volume** (mới): gp3 và io2 có thể nhân bản đồng bộ sang AZ thứ hai, RPO bằng 0. Chỉ 1 AZ active tại một thời điểm và failover phải gọi API, **không tự động**. Đây không phải shared storage.

> Đề thi truyền thống vẫn coi "EBS bị khoá trong 1 AZ". Đó là hành vi mặc định và là đáp án đúng khi đề không nói gì thêm.

## File storage: EFS và FSx

### EFS

- NFS, cho Linux (không hỗ trợ Windows). Mỗi AZ tạo một **mount target**, mở port 2049 trong Security Group.
- Dung lượng tự co giãn, không cấp phát trước.
- Storage class: **Standard**, **Infrequent Access**, **Archive**. Lifecycle management tự chuyển file ít dùng.
- Throughput mode: **Elastic** (mặc định, khuyên dùng), **Provisioned**, **Bursting**.
- Performance mode: **General Purpose** (khuyên dùng). Max I/O là đời trước, độ trễ cao hơn, không đi cùng Elastic.

### Họ FSx

| Loại | Protocol | Tín hiệu trong đề |
|---|---|---|
| FSx for Windows File Server | SMB | "Windows", "Active Directory", "DFS", "NTFS" |
| FSx for Lustre | Lustre | "HPC", "ML training", "liên kết với S3" |
| FSx for NetApp ONTAP | NFS, SMB, iSCSI | "NetApp", "multi-protocol", "SnapMirror" |
| FSx for OpenZFS | NFS | "ZFS", "snapshot, clone tức thì" |

FSx for Lustre có hai kiểu triển khai: **scratch** (tạm, không nhân bản, rẻ cho job ngắn) và **persistent** (nhân bản trong 1 AZ).

## Khi nào chọn cái nào

```mermaid
flowchart TD
  a{"Ứng dụng gọi được S3 API?"} -->|"Có"| s3["S3"]
  a -->|"Không"| b{"Cần nhiều máy cùng thấy file?"}
  b -->|"Không"| c{"Dữ liệu cần giữ lại?"}
  c -->|"Có"| ebs["EBS"]
  c -->|"Không, chỉ là cache tạm"| is["Instance Store"]
  b -->|"Có"| d{"Protocol"}
  d -->|"NFS trên Linux"| efs["EFS"]
  d -->|"SMB trên Windows"| fw["FSx for Windows"]
  d -->|"HPC cần throughput rất cao"| fl["FSx for Lustre"]
  d -->|"Cả NFS và SMB"| on["FSx for NetApp ONTAP"]
```

| Yêu cầu trong đề | Chọn | Loại vì sao |
|---|---|---|
| Ảnh, video người dùng upload, phục vụ qua web | S3 + CloudFront | EBS, EFS không phục vụ HTTP trực tiếp |
| Data file của database tự quản trên EC2 | EBS io2 hoặc gp3 | S3 không sửa được từng block |
| Nhiều web server Linux ở 2 AZ dùng chung thư mục | EFS | EBS khoá theo AZ |
| File share cho ứng dụng Windows có AD | FSx for Windows | EFS không có SMB |
| Chuyển NAS NetApp lên AWS, giữ nguyên công cụ | FSx for NetApp ONTAP | EFS thiếu tính năng ONTAP |
| Cache tạm cực nhanh cho xử lý dữ liệu | Instance Store | Không cần bền vững |

## Ví dụ hoàn chỉnh

### Mount EFS có mã hoá khi truyền

Ví dụ minh hoạ, dùng ID giả, chưa chạy thật. Yêu cầu gói `amazon-efs-utils` trên instance.

```bash
sudo mkdir -p /mnt/shared
sudo mount -t efs -o tls fs-0123456789abcdef0:/ /mnt/shared
```

Dòng tương ứng trong `/etc/fstab` để tự mount sau khi reboot:

```text
fs-0123456789abcdef0:/ /mnt/shared efs _netdev,tls 0 0
```

### Lifecycle của S3 để giảm chi phí

```json
{
  "Rules": [
    {
      "ID": "archive-logs",
      "Status": "Enabled",
      "Filter": { "Prefix": "logs/" },
      "Transitions": [
        { "Days": 30, "StorageClass": "STANDARD_IA" },
        { "Days": 90, "StorageClass": "GLACIER" },
        { "Days": 365, "StorageClass": "DEEP_ARCHIVE" }
      ],
      "Expiration": { "Days": 2555 }
    }
  ]
}
```

Bảng storage class đầy đủ nằm ở [Storage Cheatsheet](../07-cheatsheets/04-storage-cheatsheet.md).

## Must know for exam

- S3 là object storage. EBS khoá theo AZ. EFS trải nhiều AZ và chỉ cho Linux.
- Windows + SMB + AD → FSx for Windows. HPC + S3 → FSx for Lustre.
- Instance Store mất dữ liệu khi stop, hibernate, terminate hoặc hỏng phần cứng. Reboot thì còn.
- Chuyển EBS sang AZ hoặc Region khác bằng snapshot.

### Important

- Multi-Attach chỉ cho Provisioned IOPS SSD, cùng AZ, cần cluster file system.
- EFS IA và Archive giảm giá lưu trữ nhưng tăng độ trễ và có phí truy cập.

### Nice to know

- S3 Express One Zone: độ trễ mili giây một chữ số, chỉ 1 AZ.
- FSx File Gateway đã ngừng nhận khách mới từ 28/10/2024.

## Common traps

### Trap: chọn S3 cho ứng dụng legacy cần file system
Ứng dụng không sửa được code và cần POSIX hoặc SMB thì đáp án thường là EFS hoặc FSx, không phải "rewrite để dùng S3 SDK" khi đề yêu cầu thay đổi ít nhất.

### Trap: gắn một EBS volume cho cả Auto Scaling Group đa AZ
Không làm được kể cả với Multi-Attach, vì Multi-Attach giới hạn trong 1 AZ.

### Trap: One Zone rẻ hơn nên luôn tốt hơn
S3 One Zone-IA và EFS One Zone mất dữ liệu nếu AZ đó bị phá huỷ. Chỉ dùng cho dữ liệu tái tạo được.

## Lỗi thường gặp

- ❌ Lưu file upload của user trên EBS của một web server, request sau vào server khác không thấy file. ✅ Đưa file lên S3 (hoặc EFS nếu code không sửa được).
- ❌ Format ext4 cho volume Multi-Attach rồi mount trên 2 máy. ✅ Dùng cluster file system, hoặc chuyển sang EFS.
- ❌ Mount EFS thất bại và nghi do IAM. ✅ Kiểm tra trước: Security Group của mount target có cho TCP 2049 từ instance không, mount target có ở AZ đó không.
- ❌ Đổ hàng triệu file nhỏ vào Standard-IA để tiết kiệm. ✅ Object dưới 128 KB vẫn bị tính 128 KB, cân nhắc Intelligent-Tiering hoặc gộp file.

## Mini scenario

**Tình huống:** Ứng dụng phân tích chạy trên hàng trăm instance, cần file system throughput rất cao, dữ liệu gốc nằm trong S3, chỉ cần trong thời gian chạy job.
**Đáp án đúng:** FSx for Lustre kiểu scratch, liên kết với S3 bucket.
**Vì sao:** Lustre phục vụ HPC, nạp dữ liệu từ S3 và ghi kết quả về. Scratch rẻ hơn vì dữ liệu tạm không cần nhân bản.

**Tình huống:** CMS WordPress chạy Auto Scaling Group ở 3 AZ, plugin ghi thẳng vào thư mục local, không được sửa code.
**Đáp án đúng:** Mount EFS vào thư mục upload.
**Vì sao:** EFS là shared file system đa AZ. S3 cần plugin hoặc sửa cách ghi file.

## Key takeaways

- Quyết định theo giao diện truy cập và số máy, sau đó mới tới giá.
- EBS = một AZ, EFS = Linux đa AZ, FSx = protocol chuyên dụng, S3 = API.
- "Shared storage" không đồng nghĩa với EBS Multi-Attach.

## Câu hỏi phỏng vấn

> [!question]- Object storage khác block storage ở điểm nào quan trọng nhất?
> Đơn vị thao tác. Block storage cho OS đọc ghi từng block nên sửa được một phần file và chạy được database. Object storage thao tác trên cả object qua API (đọc được theo byte range, nhưng ghi thay cả object).

> [!question]- Vì sao EBS không chia sẻ được giữa nhiều server như NFS?
> File system trên block device giả định chỉ một OS quản lý metadata và cache. Hai OS ghi cùng volume sẽ ghi đè metadata của nhau. NFS đặt file system ở phía server nên server điều phối được lock.

> [!question]- Khi nào chọn EFS thay vì S3 dù đắt hơn?
> Khi ứng dụng cần POSIX (rename nguyên tử, quyền, lock, ghi nối) và không thể sửa để gọi S3 API, hoặc cần độ trễ thấp trên nhiều file nhỏ.

> [!question]- Làm sao chia sẻ file cho Windows và Linux cùng lúc?
> FSx for NetApp ONTAP hỗ trợ đồng thời SMB và NFS trên cùng dữ liệu.

## Checklist tự ôn

- [ ] Kể được 3 lý do loại EBS cho bài toán shared storage đa AZ.
- [ ] Chọn đúng volume type cho database, log tuần tự, dữ liệu lạnh.
- [ ] Phân biệt 4 loại FSx bằng một từ khoá mỗi loại.

## Tham khảo

- [Amazon S3 storage classes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html)
- [S3 Files](https://docs.aws.amazon.com/AmazonS3/latest/userguide/s3-files.html)
- [EBS volume types](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volume-types.html)
- [EBS Multi-Attach](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volumes-multi.html)
- [EBS Multi-AZ volumes](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-multi-az-volumes.html)
- [EFS performance](https://docs.aws.amazon.com/efs/latest/ug/performance.html)
- [Amazon FSx](https://docs.aws.amazon.com/fsx/)

## Xem tiếp / Liên kết liên quan

- [Storage Cheatsheet](../07-cheatsheets/04-storage-cheatsheet.md)
- [Performance Efficiency](../03-architecture-patterns/04-performance-efficiency.md)

← [Mục lục 04](./README.md) · [RDS vs Aurora vs DynamoDB](./02-rds-vs-aurora-vs-dynamodb.md) →
