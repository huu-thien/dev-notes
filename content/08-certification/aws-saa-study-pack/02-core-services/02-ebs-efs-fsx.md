---
title: "EBS, EFS, FSx và instance store"
status: done
---

# EBS, EFS, FSx và instance store

> [!summary] Tóm tắt 30 giây
> - **EBS**: block storage, gắn vào instance **cùng AZ**. Mặc định chọn `gp3`, cần IOPS cao và bền chọn `io2`.
> - **EFS**: file system **NFS** co giãn tự động, nhiều AZ, cho **Linux**.
> - **FSx**: Windows File Server (SMB), Lustre (HPC, ML), NetApp ONTAP, OpenZFS.
> - **Instance store**: nhanh nhất, **tạm thời**.
> - Câu hỏi quyết định: **bao nhiêu máy cùng truy cập, bằng giao thức nào**.

## Mục lục

- [1. Block, file, object](#1-block-file-object)
- [2. EBS volume type](#2-ebs-volume-type)
- [3. Vận hành EBS](#3-vận-hành-ebs)
- [4. Snapshot](#4-snapshot)
- [5. Mã hoá EBS](#5-mã-hoá-ebs)
- [6. Instance store](#6-instance-store)
- [7. EFS](#7-efs)
- [8. FSx](#8-fsx)
- [9. So sánh](#9-so-sánh)
- [10. Chẩn đoán hiệu năng EBS](#10-chẩn-đoán-hiệu-năng-ebs)
- [11. Lỗi thường gặp](#11-lỗi-thường-gặp)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)

## 1. Block, file, object

| Kiểu | Đơn vị truy cập | Ví dụ AWS | Đặc điểm |
|---|---|---|---|
| Block | Block đĩa, OS tự tạo file system | EBS, instance store | Độ trễ thấp, một máy sở hữu |
| File | File, thư mục qua mạng | EFS, FSx | Nhiều máy chia sẻ |
| Object | Cả object qua HTTP API | [S3](./03-s3.md) | Quy mô rất lớn |

```mermaid
flowchart TD
    A{"Dữ liệu tạm,<br/>tái tạo được?"} -->|"Có, cần nhanh nhất"| IS["Instance store"]
    A -->|Không| B{"Nhiều máy<br/>cùng đọc ghi?"}
    B -->|Không| EBS["EBS"]
    B -->|Có| C{"Giao thức và nhu cầu"}
    C -->|"Linux NFS đơn giản, co giãn"| EFS["EFS"]
    C -->|"SMB, Active Directory"| W["FSx for Windows"]
    C -->|"HPC, ML, nối S3"| L["FSx for Lustre"]
    C -->|"Đa giao thức, tính năng NetApp"| N["FSx for NetApp ONTAP"]
    C -->|"Chuyển ZFS, NFS độ trễ thấp"| Z["FSx for OpenZFS"]
```

## 2. EBS volume type

| Type | Dung lượng | IOPS tối đa | Throughput tối đa | Durability | Boot | Dùng cho |
|---|---|---|---|---|---|---|
| **gp3** | 1 GiB - 64 TiB | 80.000 | 2.000 MiB/s | 99,8-99,9% | Có | Mặc định |
| gp2 | 1 GiB - 16 TiB | 16.000 | 250 MiB/s | 99,8-99,9% | Có | Thế hệ cũ, nên chuyển gp3 |
| **io2** Block Express | 4 GiB - 64 TiB | 256.000 | 4.000 MiB/s | **99,999%** | Có | Database quan trọng |
| io1 | 4 GiB - 16 TiB | 64.000 | 1.000 MiB/s | 99,8-99,9% | Có | Cũ, dùng io2 |
| **st1** (HDD) | 125 GiB - 16 TiB | 500 | 500 MiB/s | 99,8-99,9% | **Không** | Log, big data đọc tuần tự |
| **sc1** (HDD) | 125 GiB - 16 TiB | 250 | 250 MiB/s | 99,8-99,9% | **Không** | Dữ liệu lạnh, rẻ nhất |

Các con số là trần của volume. Instance type cũng có trần EBS riêng: volume mạnh gắn vào máy nhỏ không phát huy được.

> [!note] Số cũ cần sửa
> Tài liệu cũ ghi gp3 tối đa 16 TiB, 16.000 IOPS, 1.000 MiB/s. AWS đã nâng lên 64 TiB, 80.000 IOPS, 2.000 MiB/s. Câu hỏi thi có thể còn viết theo số cũ, hãy chọn theo **tính chất** của volume.

**gp3** có baseline 3.000 IOPS và 125 MiB/s, mua thêm IOPS và throughput **độc lập với dung lượng**. **gp2** thì IOPS tỷ lệ dung lượng (3 IOPS/GiB) và burst bằng credit.

Cuối 2026 AWS còn có **Adaptive Volumes** (`gp3a`, `io2a`, chỉ trả cho dữ liệu thực dùng) và **volume Multi-AZ** cho gp3/io2 (ghi đồng bộ sang AZ thứ hai, ghi chậm hơn). Kiểm tra Region hỗ trợ trước khi thiết kế.

## 3. Vận hành EBS

- Volume thường nằm trong **một AZ** và chỉ gắn cho instance cùng AZ.
- **Elastic Volumes**: tăng dung lượng, đổi type, IOPS khi đang chạy (không thu nhỏ được). Sau đó mở rộng partition và file system trong OS.

```bash
aws ec2 modify-volume --volume-id vol-EXAMPLE --size 200 --volume-type gp3 --iops 6000
# Trong instance, sau khi modification chuyển sang optimizing
sudo growpart /dev/nvme0n1 1
sudo xfs_growfs -d /      # ext4 thì dùng: sudo resize2fs /dev/nvme0n1p1
```

- **Multi-Attach**: chỉ `io1`/`io2`, tối đa 16 instance Nitro cùng AZ. Phải dùng **cluster file system** (GFS2, OCFS2). Gắn ext4 cho hai máy sẽ hỏng dữ liệu.

## 4. Snapshot

- Point-in-time, **incremental**, lưu trên hạ tầng S3 do AWS quản lý (không thấy trong bucket của bạn). Xoá snapshot giữa chuỗi không làm hỏng snapshot khác.
- Theo **Region**: tạo volume ở bất kỳ AZ nào, copy sang Region hoặc account khác.
- Snapshot khi đang chạy chỉ đảm bảo crash-consistent. Database nên flush hoặc dùng công cụ application-consistent.
- Volume tạo từ snapshot nạp block dần từ S3 nên lần đọc đầu chậm. Khắc phục bằng **Fast Snapshot Restore** hoặc đặt tốc độ khởi tạo volume.
- **Snapshot Archive**: rẻ hơn nhiều, khôi phục mất 24-72 giờ. **Recycle Bin**: giữ snapshot bị xoá nhầm.
- Tự động hoá bằng **Data Lifecycle Manager** hoặc [AWS Backup](./19-migration-transfer-backup.md).

Snapshot là backup, **không phải HA**: khôi phục cần thời gian.

## 5. Mã hoá EBS

Dùng [KMS](./14-kms-secrets-manager-parameter-store.md). Mã hoá dữ liệu trên volume, đường truyền tới instance, và snapshot. Bật **EBS encryption by default** (theo Region).

Volume chưa mã hoá **không bật tại chỗ được**:

```mermaid
flowchart LR
    V1["Volume chưa mã hoá"] --> S1["Snapshot"] --> S2["Copy snapshot<br/>kèm KMS key"] --> V2["Volume mới đã mã hoá"]
```

## 6. Instance store

Đĩa NVMe vật lý trên host: IOPS và độ trễ tốt nhất, đã gồm trong giá instance. Reboot thì còn, **stop, hibernate, terminate hoặc hỏng host thì mất**. Dùng cho cache, scratch, buffer, hoặc node của cụm tự replicate (Cassandra, Kafka).

## 7. EFS

- **NFS v4**, mount đồng thời từ rất nhiều EC2, container, Lambda, và on-premises (qua Direct Connect hoặc VPN).
- Tạo một **mount target** mỗi AZ. Security Group mở TCP **2049**.
- Không provision dung lượng, trả theo dữ liệu.
- **Không hỗ trợ Windows** làm client.

```bash
sudo dnf install -y amazon-efs-utils
sudo mount -t efs -o tls fs-EXAMPLE:/ /mnt/shared
```

| Trục cấu hình | Lựa chọn |
|---|---|
| Loại file system | **Regional** (nhiều AZ) hoặc **One Zone** (rẻ hơn, một AZ) |
| Storage class | Standard, **Infrequent Access**, **Archive**, chuyển tự động bằng lifecycle |
| Throughput mode | **Elastic** (khuyên dùng), Provisioned (biết trước nhu cầu), Bursting (theo dung lượng) |
| Performance mode | **General Purpose** (khuyên dùng), Max I/O là thế hệ cũ, độ trễ cao hơn |

**Access point** ép user, group và thư mục gốc cho từng ứng dụng. **EFS Replication** sao sang Region khác.

## 8. FSx

| | Windows File Server | Lustre | NetApp ONTAP | OpenZFS |
|---|---|---|---|---|
| Giao thức | SMB | Lustre (client Linux) | NFS, SMB, iSCSI, NVMe | NFS |
| Multi-AZ | Có | Không (một AZ) | Có | Có |
| Nổi bật | Active Directory, DFS, quyền NTFS | Throughput cực lớn, liên kết S3 | Tiering sang capacity pool, dedup, SnapMirror, FlexClone | Snapshot, clone |
| Từ khoá | "Windows", "SMB", "AD" | "HPC", "ML training", "S3" | "đang dùng NetApp", "NFS và SMB cùng lúc" | "đang dùng ZFS" |

**Lustre deployment**: **Scratch** (không replicate, rẻ, cho job ngắn) và **Persistent** (replicate trong AZ). Liên kết S3 bucket: file xuất hiện từ object, nạp khi cần, ghi kết quả về S3.

Ngoài ra, **S3 Files** (từ 4/2026) cho phép mount một S3 bucket qua NFS, xem [S3](./03-s3.md). Đề SAA-C03 về "shared POSIX file system" vẫn hướng tới EFS hoặc FSx.

## 9. So sánh

| Tiêu chí | Instance store | EBS | EFS | FSx |
|---|---|---|---|---|
| Sống sau khi stop | Không | Có | Có | Có (Lustre scratch không bảo đảm khi phần cứng hỏng) |
| Nhiều máy | Không | Chỉ Multi-Attach | Có | Có |
| Đa AZ | Không | Snapshot hoặc volume Multi-AZ | Regional | Tuỳ loại |
| Dung lượng | Cố định theo type | Provision trước | Tự co giãn | Provision (ONTAP có tier co giãn) |

Xem thêm [S3 vs EBS vs EFS vs FSx](../04-comparison-guides/01-s3-vs-ebs-vs-efs-vs-fsx.md).

## 10. Chẩn đoán hiệu năng EBS

Ba con số liên quan nhau: **throughput = IOPS × kích thước I/O**.

```js
const mibPerSec = (iops, ioKiB) => (iops * ioKiB) / 1024;
console.log(mibPerSec(3000, 16));  // 46.875 -> gp3 baseline, I/O 16 KiB: trần là IOPS
console.log(mibPerSec(3000, 256)); // 750    -> vượt 125 MiB/s: trần là throughput
```

| Triệu chứng | Metric hoặc kiểm tra | Hướng xử lý |
|---|---|---|
| Latency cao khi tải lớn | `VolumeQueueLength` cao, IOPS chạm trần | Tăng IOPS |
| Đọc tuần tự chậm | Throughput chạm trần | Tăng throughput, hoặc st1 cho log lớn |
| Volume còn dư mà vẫn chậm | Trần EBS của instance | Đổi instance type lớn hơn |
| `gp2` chậm định kỳ | `BurstBalance` về 0 | Chuyển `gp3` |
| Chậm ngay sau restore | Block đang nạp từ snapshot | Fast Snapshot Restore |

Cần nhiều hơn một volume thì ghép **RAID 0** (tăng hiệu năng, hỏng một volume là mất cả) trong OS.

## 11. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Một EBS volume cho nhiều AZ | Dùng EFS, FSx, hoặc replicate |
| EFS cho Windows | FSx for Windows |
| Chọn st1/sc1 làm boot volume | Boot phải là SSD |
| Database trên instance store không có bản sao | EBS io2/gp3 |
| Tăng IOPS volume mà máy vẫn chậm | Kiểm tra trần EBS của instance, metric `VolumeQueueLength` |
| Xoá instance là hết phí đĩa | Volume phụ có thể còn lại, rà volume `available` |

## 12. Câu hỏi phỏng vấn

> [!question]- Chuyển volume sang AZ khác thế nào?
> Snapshot rồi tạo volume mới từ snapshot ở AZ đích.

> [!question]- gp3 hay io2?
> gp3 đủ cho đa số. io2 khi cần độ trễ dưới mili giây ổn định, hơn 80.000 IOPS, durability 99,999% hoặc Multi-Attach.

> [!question]- Web farm Linux cần chung thư mục upload?
> EFS. Nhưng nếu chỉ là file upload/download, để thẳng S3 thường rẻ và đơn giản hơn.

> [!question]- Snapshot incremental thì xoá bản đầu có mất dữ liệu không?
> Không. AWS giữ lại block mà snapshot sau còn tham chiếu.

## Tham khảo

- [EBS volume types](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volume-types.html)
- [EBS snapshots](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-snapshots.html)
- [EFS performance](https://docs.aws.amazon.com/efs/latest/ug/performance.html)
- [FSx for NetApp ONTAP](https://docs.aws.amazon.com/fsx/latest/ONTAPGuide/what-is-fsx-ontap.html)

---

[← EC2](./01-ec2.md) | [S3 →](./03-s3.md)
