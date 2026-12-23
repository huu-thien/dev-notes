---
title: "EBS, EFS, FSx và instance store: dữ liệu nằm ở đâu, nghẽn ở đâu"
status: done
---

# EBS, EFS, FSx và instance store: dữ liệu nằm ở đâu, nghẽn ở đâu

> [!summary]
> Khác nhau căn bản giữa các loại lưu trữ này là *khoảng cách từ CPU tới dữ liệu* và *ai được ghi cùng lúc*. Instance store nằm ngay trên server nên nhanh nhất và mất theo server. EBS là ổ đĩa qua mạng, sống độc lập với máy. EFS và FSx là file server cho nhiều máy, mỗi thao tác phải đi một vòng mạng.

## Mục lục

- [Block, file, object khác nhau ở chỗ nào](#block-file-object-khác-nhau-ở-chỗ-nào)
- [EBS là ổ đĩa qua mạng](#ebs-là-ổ-đĩa-qua-mạng)
- [Thay đổi và gắn nhiều máy](#thay-đổi-và-gắn-nhiều-máy)
- [Snapshot thực sự lưu gì](#snapshot-thực-sự-lưu-gì)
- [Mã hoá](#mã-hoá)
- [Instance store](#instance-store)
- [EFS](#efs)
- [FSx](#fsx)
- [Chọn cái nào](#chọn-cái-nào)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Block, file, object khác nhau ở chỗ nào

| Kiểu | Đơn vị truy cập | Ví dụ AWS | Đặc điểm |
|---|---|---|---|
| Block | Block đĩa, OS tự tạo file system | EBS, instance store | Độ trễ thấp, một máy sở hữu |
| File | File, thư mục qua mạng | EFS, FSx | Nhiều máy chia sẻ |
| Object | Cả object qua HTTP API | [S3](./03-s3.md) | Quy mô rất lớn |

Khác biệt là ai quản lý file system. Với block storage, dịch vụ chỉ biết "đọc block số 8.192". OS của bạn giữ inode, thư mục, cache. Vì vậy hai máy cùng mount một volume ext4 sẽ **phá hỏng dữ liệu**: mỗi máy cache metadata riêng và ghi đè lên nhau mà không biết. Với file storage, file system nằm ở phía server, nên nhiều máy dùng chung được, và giá phải trả là mỗi lần mở file cần hỏi server.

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

## EBS là ổ đĩa qua mạng

Volume EBS nằm trên một cụm máy khác trong cùng AZ, dữ liệu được nhân bản sẵn trong AZ đó. Server chạy instance chết thì volume vẫn còn, gắn sang máy khác là dùng tiếp. Nhưng cả AZ hỏng thì volume không truy cập được, nên nhân bản này không thay được backup hay Multi-AZ.

| Type | Dung lượng | IOPS tối đa | Throughput tối đa | Durability | Boot | Dùng cho |
|---|---|---|---|---|---|---|
| **gp3** | 1 GiB - 64 TiB | 80.000 | 2.000 MiB/s | 99,8-99,9% | Có | Mặc định |
| gp2 | 1 GiB - 16 TiB | 16.000 | 250 MiB/s | 99,8-99,9% | Có | Thế hệ cũ, nên chuyển gp3 |
| **io2** Block Express | 4 GiB - 64 TiB | 256.000 | 4.000 MiB/s | **99,999%** | Có | Database quan trọng |
| io1 | 4 GiB - 16 TiB | 64.000 | 1.000 MiB/s | 99,8-99,9% | Có | Cũ, dùng io2 |
| **st1** (HDD) | 125 GiB - 16 TiB | 500 | 500 MiB/s | 99,8-99,9% | **Không** | Log, big data đọc tuần tự |
| **sc1** (HDD) | 125 GiB - 16 TiB | 250 | 250 MiB/s | 99,8-99,9% | **Không** | Dữ liệu lạnh, rẻ nhất |

gp3 có sẵn 3.000 IOPS và 125 MiB/s với mọi dung lượng, cần thêm thì mua riêng từng thứ. gp2 cũ thì IOPS dính vào dung lượng (3 IOPS mỗi GiB), nên trước đây người ta hay tạo volume 1 TiB chỉ để lấy IOPS. Đổi gp2 sang gp3 làm được khi đang chạy và gần như luôn rẻ hơn.

Các tài liệu cũ ghi gp3 tối đa 16 TiB, 16.000 IOPS, 1.000 MiB/s. Trần hiện nay là 64 TiB, 80.000 IOPS, 2.000 MiB/s. Cuối 2026 còn có Adaptive Volumes (`gp3a`, `io2a`, trả theo dữ liệu thực dùng) và volume Multi-AZ. Kiểm tra Region trước khi đưa vào thiết kế.

### IOPS, throughput và kích thước I/O

Ba đại lượng ràng buộc nhau: **throughput = IOPS × kích thước mỗi I/O**. Volume chạm trần nào trước thì nghẽn ở đó.

```js
const mibPerSec = (iops, ioKiB) => (iops * ioKiB) / 1024;
console.log(mibPerSec(3000, 16));  // 46.875 -> gp3 baseline, I/O 16 KiB: trần là IOPS
console.log(mibPerSec(3000, 256)); // 750    -> vượt 125 MiB/s: trần là throughput
```

Database ghi trang 16 KiB ngẫu nhiên thì hết IOPS khi throughput mới dùng một phần ba. Job đọc file log tuần tự thì ngược lại: mua thêm IOPS chẳng nhanh hơn chút nào.

EBS đếm một I/O tối đa 256 KiB trên SSD và 1.024 KiB trên HDD. Ghi tuần tự nhiều mẩu nhỏ liền nhau có thể được gộp lại, còn một lệnh 1 MiB trên SSD tính thành 4 I/O. Đó cũng là lý do HDD `st1` chỉ có 500 IOPS mà vẫn đọc log rất tốt, và vô dụng với truy cập ngẫu nhiên.

Còn một đại lượng nữa là **queue depth**, số I/O đang chờ. Mỗi I/O tốn khoảng 1 ms khứ hồi thì ứng dụng chờ từng cái một chỉ đạt chừng 1.000 IOPS, dù volume cho 16.000. Muốn dùng hết IOPS phải gửi song song. Nhiều ca "nâng IOPS mà không nhanh hơn" là ứng dụng ghi đơn luồng kèm `fsync`: cái nó cần là latency thấp (io2), không phải IOPS.

### Trần của instance

Volume mạnh gắn vào máy nhỏ thì bị máy giới hạn. Mỗi instance type có trần IOPS và throughput EBS cộng dồn cho **tất cả** volume. Máy nhỏ có mức nền thấp và chỉ bứt lên mức tối đa được ít nhất 30 phút mỗi 24 giờ. Triệu chứng điển hình là job đêm chạy nhanh lúc đầu rồi tụt hẳn. Xem `EBSIOBalance%` và `EBSByteBalance%` ở phía instance.

| Triệu chứng | Metric hoặc kiểm tra | Hướng xử lý |
|---|---|---|
| Latency cao khi tải lớn | `VolumeQueueLength` cao, IOPS chạm trần | Tăng IOPS |
| Đọc tuần tự chậm | Throughput chạm trần | Tăng throughput, hoặc st1 cho log lớn |
| Volume còn dư mà vẫn chậm | Trần EBS của instance | Đổi instance type lớn hơn |
| `gp2` chậm định kỳ | `BurstBalance` về 0 | Chuyển `gp3` |
| Chậm ngay sau restore | Block đang nạp từ snapshot | Fast Snapshot Restore |

Cần vượt trần của một volume thì ghép RAID 0 nhiều volume trong OS. RAID 0 hỏng một volume là mất tất cả, và snapshot phải chụp nhiều volume cùng thời điểm (`create-snapshots` cho cả instance). RAID 1 trên EBS không đáng, vì dữ liệu đã nhân bản sẵn và bạn tốn gấp đôi băng thông.

## Thay đổi và gắn nhiều máy

Elastic Volumes cho tăng dung lượng, đổi type, đổi IOPS khi đang chạy. **Không thu nhỏ được.** Tăng volume xong OS chưa thấy gì, phải mở rộng partition rồi file system:

```bash
aws ec2 modify-volume --volume-id vol-EXAMPLE --size 200 --volume-type gp3 --iops 6000
# Trong instance, sau khi modification chuyển sang optimizing
sudo growpart /dev/nvme0n1 1
sudo xfs_growfs -d /      # ext4 thì dùng: sudo resize2fs /dev/nvme0n1p1
```

**Multi-Attach** (chỉ io1, io2, tối đa 16 instance Nitro cùng AZ) cho nhiều máy cùng gắn một volume, nhưng nó không giải quyết chuyện hai OS ghi đè nhau. Phải có cluster file system như GFS2 hoặc ứng dụng tự điều phối. Nghe "nhiều EC2 dùng chung file" mà chọn Multi-Attach thường là sai, cái cần là EFS.

## Snapshot thực sự lưu gì

Snapshot đầu chép mọi block đã ghi. Volume 200 GiB chứa 50 GiB dữ liệu thì snapshot 50 GiB. Các snapshot sau chỉ lưu block thay đổi và **tham chiếu** tới block cũ.

```mermaid
flowchart RL
  C["Snap C<br/>chứa 2 GiB mới"] -->|tham chiếu 4 GiB| B["Snap B<br/>chứa 4 GiB đổi"]
  B -->|tham chiếu 6 GiB| A["Snap A<br/>chứa 10 GiB"]
  C -->|tham chiếu 6 GiB| A
```

Xoá Snap A: 6 GiB còn được tham chiếu vẫn được giữ, chỉ 4 GiB không ai dùng mới bị xoá.

Vì vậy snapshot nào cũng khôi phục được đầy đủ, xoá bản đầu không hỏng bản sau, và xoá snapshot cũ thường tiết kiệm ít hơn bạn tưởng. Chuyển một snapshot incremental sang Archive thì nó thành bản đầy đủ, nên archive những snapshot thay đổi ít có thể đắt hơn để yên.

Snapshot chụp tại một thời điểm, phần chép lên S3 chạy nền, nên ứng dụng ghi tiếp được. Trạng thái chụp được giống như rút phích cắm: **crash-consistent**. PostgreSQL hay MySQL khôi phục được nhờ WAL và redo log nếu mọi file nằm trên cùng volume. Dữ liệu và log ở hai volume mà chụp lệch nhau thì không chắc.

Chiều khôi phục có một cái bẫy lớn. Volume mới dùng được ngay, nhưng block được **kéo dần từ S3 khi có người đọc**. Database vừa khôi phục có thể chậm hàng chục lần trong giờ đầu. RTO tính trên giấy "tạo volume mất 1 phút" vì thế sai. Cách xử lý: bật **Fast Snapshot Restore** cho snapshot và AZ cần, mua tốc độ khởi tạo volume, hoặc đọc hết volume một lượt trước khi nhận tải.

Snapshot thuộc Region nên cũng là cách đưa volume sang AZ khác. Snapshot Archive rẻ hơn nhiều nhưng khôi phục mất 24 tới 72 giờ. Recycle Bin cứu lúc xoá nhầm. Lập lịch bằng Data Lifecycle Manager hoặc [AWS Backup](./19-migration-transfer-backup.md).

## Mã hoá

Mỗi volume có một data key, data key được mã hoá bằng [KMS](./14-kms-secrets-manager-parameter-store.md). Lúc gắn volume, Nitro nhờ KMS giải mã data key rồi giữ trong phần cứng để mã hoá từng block. Hầu như không ảnh hưởng hiệu năng, và KMS không bị gọi theo từng I/O. Hệ quả: vô hiệu hoá KMS key không làm chết ngay volume đang gắn, nhưng detach ra là **không gắn lại được**, và máy stop rồi sẽ không start.

Volume chưa mã hoá không bật mã hoá tại chỗ được, phải đi vòng qua snapshot:

```mermaid
flowchart LR
    V1["Volume chưa mã hoá"] --> S1["Snapshot"] --> S2["Copy snapshot<br/>kèm KMS key"] --> V2["Volume mới đã mã hoá"]
```

Bật **encryption by default** ở từng Region để khỏi phải nhớ.

## Instance store

Đĩa NVMe nằm trên chính server, latency hàng chục micro giây và IOPS có thể lên hàng triệu. Reboot thì còn. Stop, hibernate, terminate hay hỏng host thì mất, vì lần start sau bạn ở server khác. Nó hợp với cache, dữ liệu tạm khi sort, và các hệ tự nhân bản như Cassandra, nơi mất một node thì node khác có đủ dữ liệu để dựng lại.

## EFS

EFS là một file server NFS không cần đặt trước dung lượng. Mỗi AZ có một **mount target**, thực chất là ENI có private IP. Client nên mount target cùng AZ để khỏi trả phí liên AZ, và security group phải mở TCP 2049. Mount bị treo không báo lỗi gì hầu như luôn do SG.

```bash
sudo dnf install -y amazon-efs-utils
sudo mount -t efs -o tls fs-EXAMPLE:/ /mnt/shared
```

Hiệu năng của EFS dễ gây thất vọng nếu coi nó như ổ đĩa. **Throughput tổng rất lớn, nhưng từng thao tác thì chậm**, vì mỗi lần mở, tạo, stat file là một vòng mạng và dữ liệu ghi phải bền trên nhiều AZ. `npm install`, `git status`, giải nén hàng chục nghìn file nhỏ sẽ chậm hơn EBS rất nhiều. Đọc file lớn song song từ nhiều máy thì lại rất tốt. Nên để code và thư viện trong image hoặc EBS, chỉ để dữ liệu dùng chung trên EFS.

Tính nhất quán là **close-to-open**: máy A ghi và đóng file, máy B mở sau đó sẽ thấy nội dung mới. B đang mở sẵn thì có thể còn thấy bản cũ. Hai máy cùng ghi một file mà không khoá thì vẫn đè nhau.

| Trục cấu hình | Lựa chọn |
|---|---|
| Loại file system | **Regional** (nhiều AZ) hoặc **One Zone** (rẻ hơn, một AZ) |
| Storage class | Standard, **Infrequent Access**, **Archive**, chuyển tự động bằng lifecycle |
| Throughput mode | **Elastic** (khuyên dùng), Provisioned (biết trước nhu cầu), Bursting (theo dung lượng) |
| Performance mode | **General Purpose** (khuyên dùng), Max I/O là thế hệ cũ, độ trễ cao hơn |

Bursting tính tốc độ theo dung lượng đang lưu, nên file system nhỏ hết credit là chậm hẳn. Đó là lỗi kinh điển của WordPress trên EFS. Elastic trả theo lượng đọc ghi và không có vấn đề này.

**Access point** ép UID, GID và thư mục gốc cho từng ứng dụng, tiện cho Lambda và container. EFS không hỗ trợ client Windows.

## FSx

Bốn loại FSx là bốn file system có sẵn được AWS vận hành hộ. Chọn theo thứ bạn *đang* dùng, hiếm khi theo tính năng.

| | Windows File Server | Lustre | NetApp ONTAP | OpenZFS |
|---|---|---|---|---|
| Giao thức | SMB | Lustre (client Linux) | NFS, SMB, iSCSI, NVMe | NFS |
| Multi-AZ | Có | Không (một AZ) | Có | Có |
| Nổi bật | Active Directory, DFS, quyền NTFS | Throughput cực lớn, liên kết S3 | Tiering sang capacity pool, dedup, SnapMirror, FlexClone | Snapshot, clone |
| Từ khoá | "Windows", "SMB", "AD" | "HPC", "ML training", "S3" | "đang dùng NetApp", "NFS và SMB cùng lúc" | "đang dùng ZFS" |

Lustre nhanh vì nó cắt file thành nhiều mảnh nằm trên nhiều server, client đọc song song từ tất cả. Metadata ở server riêng. Với GPU đắt tiền đang chờ dữ liệu, đó là thứ đáng tiền. Liên kết với S3, file hiện ra ngay nhưng nội dung chỉ nạp khi đọc lần đầu. **Scratch** không nhân bản, chỉ dùng cho dữ liệu còn bản gốc ở S3. **Persistent** nhân bản trong AZ.

## Chọn cái nào

| Tiêu chí | Instance store | EBS | EFS | FSx |
|---|---|---|---|---|
| Sống sau khi stop | Không | Có | Có | Có (Lustre scratch không bảo đảm khi phần cứng hỏng) |
| Nhiều máy | Không | Chỉ Multi-Attach | Có | Có |
| Đa AZ | Không | Snapshot hoặc volume Multi-AZ | Regional | Tuỳ loại |
| Dung lượng | Cố định theo type | Provision trước | Tự co giãn | Provision (ONTAP có tier co giãn) |

Trước khi chọn EFS cho thư mục upload của web, hỏi xem ứng dụng có thật sự cần file system không. Nếu chỉ ghi một lần rồi đọc qua HTTP thì S3 rẻ hơn, và khỏi phải cho lưu lượng tải file đi qua web server. Cần mount S3 như file system thì có S3 Files, xem [bài S3](./03-s3.md). So sánh theo tình huống: [S3, EBS, EFS, FSx](../04-comparison-guides/01-s3-vs-ebs-vs-efs-vs-fsx.md).

## Câu hỏi phỏng vấn

> [!question]- Đã nâng volume lên 20.000 IOPS mà database vẫn chậm, xem gì tiếp?
> Trần EBS của instance type, xem `EBSIOBalance%`. Rồi tới `VolumeQueueLength`: thấp nghĩa là ứng dụng không gửi đủ I/O song song, lúc đó vấn đề là latency hoặc cách ghi. Cuối cùng xem kích thước I/O, có khi đang chạm trần throughput.

> [!question]- Xoá snapshot đầu tiên trong chuỗi incremental có mất dữ liệu không?
> Không. Block còn được snapshot khác tham chiếu thì được giữ. Chỉ block không ai dùng mới bị xoá.

> [!question]- Khôi phục database từ snapshot, volume available rồi mà truy vấn rất chậm?
> Block đang được nạp từ S3 ở lần đọc đầu. Dùng Fast Snapshot Restore hoặc đọc trước toàn bộ volume. Khi tính RTO phải cộng thời gian này.

> [!question]- Web farm Linux cần chung thư mục upload?
> Hỏi lại xem S3 có đủ không. Nếu ứng dụng bắt buộc dùng file system thì EFS, throughput Elastic. Không phải Multi-Attach, vì ext4 và xfs không chịu được nhiều máy cùng ghi.

> [!question]- Chuyển volume sang AZ khác?
> Snapshot rồi tạo volume mới ở AZ đích. Volume không di chuyển giữa các AZ được.

## Tham khảo

- [EBS volume types](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volume-types.html)
- [EBS snapshots](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-snapshots.html)
- [EFS performance](https://docs.aws.amazon.com/efs/latest/ug/performance.html)
- [FSx for NetApp ONTAP](https://docs.aws.amazon.com/fsx/latest/ONTAPGuide/what-is-fsx-ontap.html)

---

[← EC2](./01-ec2.md) | [S3 →](./03-s3.md)
- [EBS I/O characteristics](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-io-characteristics.html)
- [How EBS snapshots work](https://docs.aws.amazon.com/ebs/latest/userguide/how_snapshots_work.html)
- [Initialize EBS volumes](https://docs.aws.amazon.com/ebs/latest/userguide/initalize-volume.html)

---

[← EC2](./01-ec2.md) | [S3 →](./03-s3.md)
