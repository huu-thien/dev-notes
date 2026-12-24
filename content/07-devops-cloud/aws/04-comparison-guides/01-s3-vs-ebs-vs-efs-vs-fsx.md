---
title: "S3, EBS, EFS, FSx: chọn loại storage nào"
status: done
---

# S3, EBS, EFS, FSx: chọn loại storage nào

> [!summary]
> Câu quyết định là ứng dụng nói chuyện với dữ liệu bằng gì: gọi API theo object (S3), đọc ghi block như ổ đĩa riêng (EBS), hay mở file trên thư mục dùng chung (EFS, FSx). Chọn sai giao diện thì mọi tối ưu về sau đều vô ích. Giá và dung lượng xét sau. Chi tiết từng dịch vụ ở [bài EBS, EFS, FSx](../02-core-services/02-ebs-efs-fsx.md) và [bài S3](../02-core-services/03-s3.md).

## Mục lục

- [Cùng một thao tác, ba cách xảy ra](#cùng-một-thao-tác-ba-cách-xảy-ra)
- [So sánh](#so-sánh)
- [Block: EBS và Instance Store](#block-ebs-và-instance-store)
- [File: EFS và FSx](#file-efs-và-fsx)
- [Chọn](#chọn)
- [Cấu hình mẫu](#cấu-hình-mẫu)
- [Hỏng ở đâu](#hỏng-ở-đâu)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Cùng một thao tác, ba cách xảy ra

Thêm một dòng vào cuối file log 1 GB:

- **EBS**: hệ điều hành ghi thêm vài block 4 KB. Dưới một mili giây tới vài mili giây.
- **EFS**: client gửi lệnh ghi qua mạng tới file server. Vài mili giây, và máy khác mở file sẽ thấy.
- **S3** (bucket thường): object không sửa được một phần, phải ghi lại **cả 1 GB**. Vì vậy log lên S3 luôn được gom thành từng file nhỏ theo thời gian.

Đổi tên một thư mục có 100.000 file: trên EBS và EFS là một thao tác. Trên S3 thì "thư mục" chỉ là tiền tố của key, nên phải copy rồi xoá 100.000 lần. Các công cụ dữ liệu ghi kết quả ra thư mục tạm rồi đổi tên bị chậm trên S3 chính vì điều này.

Ngược lại, 5.000 máy cùng tải một file thì S3 làm nhẹ nhàng, còn EBS không làm được.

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

## So sánh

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

### Giá trông rẻ mà không rẻ

Lưu 1 TB dữ liệu thật mỗi tháng ở us-east-1, giá tham khảo:

| | Đơn giá mỗi GB | Trả cho | Tiền |
|---|---|---|---|
| S3 Standard | 0,023 USD | 1 TB dùng thật | ~24 USD |
| EBS gp3 | 0,08 USD | Dung lượng đã cấp, giả sử 2 TB để còn chỗ trống | ~164 USD |
| EFS Standard | 0,30 USD | 1 TB dùng thật | ~307 USD |

EFS đắt nhất trên mỗi GB, nhưng ba máy dùng chung một EFS có khi rẻ hơn ba volume EBS chứa cùng dữ liệu. File ít đọc tự chuyển sang lớp IA hoặc Archive thì giá giảm nhiều nữa.

## Block: EBS và Instance Store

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

## File: EFS và FSx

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

EFS chậm với nhiều file nhỏ vì mỗi lần mở, đọc thuộc tính, đóng file đều là một lượt đi về qua mạng. `npm install` hay `git status` trên EFS lâu hơn ổ cục bộ rất nhiều. Để code và dependency trên ổ của máy, chỉ để dữ liệu dùng chung trên EFS.

## Chọn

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

## Cấu hình mẫu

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

## Hỏng ở đâu

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Người dùng upload xong, tải lại trang thì mất ảnh | File nằm trên EBS của một máy, request sau vào máy khác |
| `mount` EFS treo rồi timeout | Security group của mount target chưa mở TCP 2049, hoặc AZ đó không có mount target |
| Máy thay thế ở AZ khác không gắn được volume | EBS thuộc một AZ, phải tạo volume mới từ snapshot |
| Hai máy cùng gắn volume, dữ liệu hỏng | Multi-Attach dùng với ext4 hoặc XFS, không phải cluster file system |
| Hoá đơn S3 tăng sau khi chuyển sang Standard-IA | Object nhỏ hơn 128 KB vẫn tính 128 KB, cộng phí đọc |

## Tình huống

**Tình huống:** Ứng dụng phân tích chạy trên hàng trăm instance, cần file system throughput rất cao, dữ liệu gốc nằm trong S3, chỉ cần trong thời gian chạy job.
**Đáp án đúng:** FSx for Lustre kiểu scratch, liên kết với S3 bucket.
**Vì sao:** Lustre phục vụ HPC, nạp dữ liệu từ S3 và ghi kết quả về. Scratch rẻ hơn vì dữ liệu tạm không cần nhân bản.

**Tình huống:** CMS WordPress chạy Auto Scaling Group ở 3 AZ, plugin ghi thẳng vào thư mục local, không được sửa code.
**Đáp án đúng:** Mount EFS vào thư mục upload.
**Vì sao:** EFS là shared file system đa AZ. S3 cần plugin hoặc sửa cách ghi file.

## Câu hỏi phỏng vấn

> [!question]- Object storage khác block storage ở điểm nào quan trọng nhất?
> Đơn vị thao tác. Block storage cho OS đọc ghi từng block nên sửa được một phần file và chạy được database. Object storage thao tác trên cả object qua API (đọc được theo byte range, nhưng ghi thay cả object).

> [!question]- Vì sao EBS không chia sẻ được giữa nhiều server như NFS?
> File system trên block device giả định chỉ một OS quản lý metadata và cache. Hai OS ghi cùng volume sẽ ghi đè metadata của nhau. NFS đặt file system ở phía server nên server điều phối được lock.

> [!question]- Khi nào chọn EFS thay vì S3 dù đắt hơn?
> Khi ứng dụng cần POSIX (rename nguyên tử, quyền, lock, ghi nối) và không thể sửa để gọi S3 API, hoặc cần độ trễ thấp trên nhiều file nhỏ.

> [!question]- Làm sao chia sẻ file cho Windows và Linux cùng lúc?
> FSx for NetApp ONTAP hỗ trợ đồng thời SMB và NFS trên cùng dữ liệu.

## Tham khảo

- [Amazon S3 storage classes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html)
- [S3 Files](https://docs.aws.amazon.com/AmazonS3/latest/userguide/s3-files.html)
- [EBS volume types](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volume-types.html)
- [EBS Multi-Attach](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volumes-multi.html)
- [EBS Multi-AZ volumes](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-multi-az-volumes.html)
- [EFS performance](https://docs.aws.amazon.com/efs/latest/ug/performance.html)
- [Amazon FSx](https://docs.aws.amazon.com/fsx/)
