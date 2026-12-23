---
title: "Storage Cheatsheet"
status: done
---

# Storage Cheatsheet

Số và bảng cần tra nhanh. Cách chọn: [bài so sánh storage](../04-comparison-guides/01-s3-vs-ebs-vs-efs-vs-fsx.md).

> [!summary] Tóm tắt 30 giây
> - S3 object, EBS block theo AZ, EFS file Linux, FSx file chuyên dụng.
> - S3 durability thiết kế 11 số 9 ở mọi class; **availability và độ trễ** mới khác nhau.
> - Object tối đa **50 TB**, single PUT 5 GB.

## Mục lục

- [S3 storage class](#s3-storage-class)
- [S3 tính năng](#s3-tính-năng)
- [EBS](#ebs)
- [EFS và FSx](#efs-và-fsx)
- [Chuyển dữ liệu](#chuyển-dữ-liệu)
- [Chọn nhanh](#chọn-nhanh)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## S3 storage class

| Class | Availability thiết kế, số AZ | Tối thiểu | Lấy dữ liệu | Dùng cho |
|---|---|---|---|---|
| Standard | 99.99%, từ 3 | Không | ms | Dùng thường xuyên |
| Express One Zone | 99.95%, 1 | Không | ms một chữ số | Độ trễ rất thấp |
| Intelligent-Tiering | 99.9%, từ 3 | Không | ms (trừ tier archive) | Pattern không rõ |
| Standard-IA | 99.9%, từ 3 | 30 ngày | ms, phí retrieval | Ít đọc, cần ngay |
| One Zone-IA | 99.5%, 1 | 30 ngày | ms, phí retrieval | Dữ liệu tái tạo được |
| Glacier Instant Retrieval | 99.9%, từ 3 | 90 ngày | ms | Đọc khoảng mỗi quý |
| Glacier Flexible Retrieval | 99.99% sau restore, từ 3 | 90 ngày | Phút tới giờ | Archive |
| Glacier Deep Archive | 99.99% sau restore, từ 3 | 180 ngày | Giờ | Lưu tuân thủ, rẻ nhất |

- Standard-IA, One Zone-IA, Glacier IR tính tối thiểu 128 KB mỗi object.
- Intelligent-Tiering: 30 ngày không đọc xuống Infrequent, 90 ngày xuống Archive Instant. Object dưới 128 KB không được monitor.

| Restore | Flexible Retrieval | Deep Archive |
|---|---|---|
| Expedited | 1 tới 5 phút | Không có |
| Standard | 3 tới 5 giờ | Trong 12 giờ |
| Bulk | 5 tới 12 giờ | Trong 48 giờ |

## S3 tính năng

| Tính năng | Ghi nhớ |
|---|---|
| Consistency | Strong read-after-write |
| Versioning | Bật rồi chỉ suspend được |
| Lifecycle | Chuyển class, xoá version cũ, huỷ multipart dở dang |
| Replication | CRR, SRR, cần versioning; object có sẵn dùng Batch Replication |
| Object Lock | WORM |
| Event notification | Lambda, SQS, SNS, EventBridge |
| Request rate | Ít nhất 3.500 ghi và 11.000 GET/HEAD mỗi giây mỗi partitioned prefix (số cũ: 5.500) |
| Multipart | Nên dùng từ 100 MB, bắt buộc trên 5 GB |
| Transfer Acceleration | Upload xa qua edge |
| Mã hoá mặc định | SSE-S3 |

Lưu lượng SSE-KMS lớn có thể chạm quota KMS, bật **S3 Bucket Key** để giảm.

## EBS

| Volume | Size | IOPS, throughput tối đa |
|---|---|---|
| gp3 | 1 GiB tới 64 TiB | 80.000, 2.000 MiB/s |
| gp2 | 1 GiB tới 16 TiB | 16.000, 250 MiB/s |
| io2 | 4 GiB tới 64 TiB | 256.000, 4.000 MiB/s |
| st1 | 125 GiB tới 16 TiB | 500, 500 MiB/s |
| sc1 | 125 GiB tới 16 TiB | 250, 250 MiB/s |

- st1, sc1 không boot được.
- Snapshot incremental, có Snapshot Archive và Recycle Bin, Fast Snapshot Restore.
- Multi-Attach: io1, io2; cùng AZ; 16 instance.
- Multi-AZ volume (mới): gp3, io2; failover thủ công qua API.

## EFS và FSx

| | Ghi nhớ |
|---|---|
| EFS class | Standard, IA, Archive |
| EFS type | Regional, One Zone |
| EFS throughput | Elastic (khuyên dùng), Provisioned, Bursting |
| EFS port | TCP 2049 |
| FSx Windows | SMB, Active Directory, Multi-AZ |
| FSx Lustre | HPC, liên kết S3, scratch hoặc persistent |
| FSx ONTAP | NFS, SMB, iSCSI |
| FSx OpenZFS | NFS, snapshot, clone |

## Chuyển dữ liệu

| Cần | Dùng |
|---|---|
| Online, lịch, kiểm tra toàn vẹn | DataSync |
| On-premises truy cập liên tục | Storage Gateway: S3 File, Volume (cached, stored), Tape |
| Đối tác đẩy file qua SFTP | Transfer Family ([FTPS](../../../07-devops-cloud/ftps/01-ftps.md)) |
| Offline | Data Transfer Terminal (Snow Family không nhận khách mới) |

## Chọn nhanh

```mermaid
flowchart TD
  a{"Biết trước tần suất đọc?"} -->|"Không"| it["Intelligent-Tiering"]
  a -->|"Có"| b{"Cần đọc ngay trong ms?"}
  b -->|"Có, đọc thường"| s["Standard"]
  b -->|"Có, đọc hiếm"| ia["Standard-IA hoặc Glacier IR"]
  b -->|"Không"| g["Flexible Retrieval hoặc Deep Archive"]
```

## Lỗi thường gặp

- ❌ Đưa log giữ 7 ngày vào Glacier. ✅ Bị tính tối thiểu 90 ngày, giữ Standard rồi expire.
- ❌ Bật versioning, không có lifecycle, chi phí phình. ✅ Thêm rule xoá noncurrent version.
- ❌ Terminate instance và mất dữ liệu quan trọng. ✅ Kiểm tra `DeleteOnTermination`, chụp snapshot.

## Câu hỏi phỏng vấn

> [!question]- Durability và availability khác gì?
> Durability là khả năng không mất dữ liệu. Availability là khả năng truy cập được tại một thời điểm.

> [!question]- Upload file lớn từ browser an toàn thế nào?
> Backend cấp presigned URL (hoặc presigned cho từng part của multipart), browser đẩy thẳng lên S3.

## Tham khảo

- [S3 storage classes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html)
- [S3 restore options](https://docs.aws.amazon.com/AmazonS3/latest/userguide/restoring-objects-retrieval-options.html)
- [S3 performance](https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html)
- [S3 upload limits](https://docs.aws.amazon.com/AmazonS3/latest/userguide/upload-objects.html)
- [EBS volume types](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volume-types.html)

← [Security Cheatsheet](./03-security-cheatsheet.md) · [Database Cheatsheet](./05-database-cheatsheet.md) →
