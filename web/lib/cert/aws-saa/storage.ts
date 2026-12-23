// Chặng block, file, hybrid storage và backup của SAA-C03. Số liệu tra từ docs.aws.amazon.com và trang giá AWS ngày 2026-12-23.
// Giá là ví dụ công bố trên trang giá EBS, thay đổi theo Region và thời gian.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'storage',
  title: 'Block, file, hybrid storage và backup',
  summary: 'Gắn ổ cho một EC2, rồi thêm file system dùng chung, đường nối với on-premises và lớp backup bảo vệ tất cả.',
  nodes: [
    { id: 'region', kind: 'region', label: 'Region A', at: [1, 0], size: [14, 14], info: 'Nơi chạy các dịch vụ storage. Nhiều dịch vụ tự trải trên nhiều AZ, riêng instance store và EBS volume loại thường (không phải Multi-AZ) gắn với một AZ.' },
    { id: 'az-a', kind: 'az', label: 'AZ a', at: [-2.4, 0], size: [4, 9], info: 'EBS volume thường nằm trong đúng một AZ.' },
    { id: 'az-b', kind: 'az', label: 'AZ b', at: [2, 0], size: [4, 9], info: 'AZ thứ hai để chịu sự cố.' },
    { id: 'ec2-a', kind: 'ec2', label: 'EC2 ở AZ a', at: [-2.5, -2], info: 'Máy chạy ứng dụng.' },
    { id: 'istore', kind: 'volume', label: 'Instance store', at: [-3.7, -3.8], info: 'Ổ gắn vật lý trên host. Nhanh nhưng tạm thời.' },
    { id: 'ebs', kind: 'volume', label: 'EBS volume', at: [-2.5, 0.3], info: 'Block storage qua mạng, tồn tại độc lập với instance.' },
    { id: 'ec2-b', kind: 'ec2', label: 'EC2 ở AZ b', at: [2, -2], info: 'Instance ở AZ thứ hai.' },
    { id: 'ebs-b', kind: 'volume', label: 'EBS khôi phục', at: [2, 0.3], info: 'Volume tạo từ snapshot ở AZ khác.' },
    { id: 'snap', kind: 'service', label: 'EBS snapshot', at: [-0.2, 5.8], info: 'Bản sao incremental, lưu bởi AWS trên hạ tầng nhiều AZ, khôi phục được vào bất kỳ AZ nào trong Region.' },
    { id: 'efs', kind: 'files', label: 'Amazon EFS', at: [5.4, -2.2], info: 'File system NFS dùng chung cho Linux, co giãn tự động.' },
    { id: 'fsx-win', kind: 'files', label: 'FSx for Windows', at: [5.4, 0], info: 'File share SMB, tích hợp Active Directory.' },
    { id: 'fsx-lustre', kind: 'files', label: 'FSx for Lustre', at: [5.4, 2.2], info: 'File system hiệu năng cao cho HPC và ML.' },
    { id: 'fsx-ontap', kind: 'files', label: 'FSx NetApp ONTAP', at: [5.4, 4.4], info: 'NFS, SMB, iSCSI trên cùng một file system.' },
    { id: 'onprem', kind: 'onprem', label: 'Data center', at: [-8.8, 0], info: 'Máy chủ và file server của công ty.' },
    { id: 'sgw', kind: 'service', label: 'Storage Gateway', at: [-8.8, 2.5], info: 'Appliance đặt tại chỗ: ứng dụng dùng giao thức quen thuộc, dữ liệu nằm trên AWS.' },
    { id: 's3', kind: 'service', label: 'Amazon S3', at: [6.8, -4.8], info: 'Đích lưu object cho gateway, DataSync, Transfer Family.' },
    { id: 'dsync', kind: 'service', label: 'DataSync agent', at: [-8.8, -2.5], info: 'Agent đọc NFS, SMB, HDFS hoặc object storage tại chỗ và đẩy lên AWS.' },
    { id: 'partner', kind: 'user', label: 'Đối tác SFTP', at: [-8.8, -5], info: 'Bên ngoài chỉ biết gửi file qua SFTP.' },
    { id: 'transfer', kind: 'endpoint', label: 'Transfer Family', at: [-5.2, -5], info: 'Endpoint SFTP, FTPS, FTP, AS2 được AWS quản lý.' },
    { id: 'backup', kind: 'service', label: 'AWS Backup vault', at: [2.2, 5.8], info: 'Kho chứa recovery point theo backup plan.' },
    { id: 'vaultlock', kind: 'guard', label: 'Vault Lock', at: [4.2, 6.3], info: 'Ngăn xoá hoặc rút ngắn recovery point.' },
    { id: 'dr', kind: 'service', label: 'Vault Region B', at: [9.2, 6], info: 'Bản sao backup ở Region hoặc account khác.' },
  ],
  lessons: [
    {
      id: 'storage-types',
      title: '1. Block, file, object và instance store',
      body: `
## Ba kiểu storage
| Kiểu | Ứng dụng thấy | AWS | Chia sẻ |
|---|---|---|---|
| Block | ổ đĩa thô, tự format | EBS, instance store | thường một instance |
| File | thư mục, file, khoá file | EFS, FSx | nhiều máy |
| Object | key qua HTTP API | S3 | không giới hạn client |

## EBS và instance store
| | EBS | Instance store |
|---|---|---|
| Vị trí | volume qua mạng, cùng AZ | đĩa gắn vật lý trên host |
| Stop rồi start | còn dữ liệu | **mất** |
| Reboot | còn | còn |
| Hardware hỏng, terminate | volume vẫn có thể còn (tuỳ Delete on termination) | **mất** |
| Snapshot | có | không |
| Giá | tính riêng theo dung lượng | đã gồm trong giá instance |
| Đổi kích thước | được | cố định theo instance type |

Instance store rất nhanh, độ trễ thấp, hợp cho **cache, buffer, scratch, dữ liệu đã có bản sao ở nơi khác** (ví dụ cluster Cassandra tự nhân bản).

## Delete on termination
Root volume EBS mặc định bị xoá khi terminate instance; volume dữ liệu gắn thêm mặc định được giữ lại. Muốn giữ root volume thì tắt cờ này.

## Ví dụ số
Một server xử lý video cần vùng tạm 500 GB đọc ghi liên tục rồi bỏ: chọn instance type có instance store, khỏi trả thêm tiền volume. Cùng server cần giữ cấu hình và kết quả: đặt trên EBS hoặc đẩy lên S3.

## Quyết định nhanh
1. Dữ liệu có cần sống lâu hơn instance không? Có → không dùng instance store.
2. Nhiều máy cần ghi cùng lúc qua file system? → EFS hoặc FSx.
3. Truy cập qua HTTP, không cần file system? → S3.
4. Còn lại → EBS.

## Tình huống mẫu
Một cụm web gồm nhiều EC2 sau load balancer cần ba thứ: ổ hệ điều hành cho từng máy, thư mục ảnh tải lên mà máy nào cũng thấy, và nơi lưu log lâu dài. Lời giải thường là EBS cho ổ hệ điều hành, EFS cho thư mục ảnh (hoặc S3 nếu app gọi API được) và S3 cho log. Chọn theo cách ứng dụng truy cập dữ liệu trước, rồi mới so giá.

## Mẹo đề thi
- "Temporary data, highest IOPS, lowest latency, mất cũng được" → instance store.
- "Dữ liệu phải còn sau khi stop" → EBS.
- "Nhiều instance ở nhiều AZ chia sẻ file" → EFS (Linux) hoặc FSx for Windows.

## Bẫy thường gặp
- Đặt database duy nhất trên instance store.
- Nghĩ EBS là "ổ mạng dùng chung" cho nhiều instance như NFS.
- Quên rằng stop instance (không chỉ terminate) đã làm mất instance store.
`,
      focus: ['ec2-a', 'istore', 'ebs'],
      adds: ['region', 'az-a', 'ec2-a', 'istore', 'ebs'],
      flows: [
        { label: 'Ghi file tạm vào instance store', path: ['ec2-a', 'istore'], ok: true, note: 'Đi thẳng tới đĩa trên host, không qua mạng.' },
        { label: 'Ghi dữ liệu lâu dài vào EBS', path: ['ec2-a', 'ebs'], ok: true, note: 'Volume được nhân bản trong AZ và sống độc lập với instance.' },
      ],
    },
    {
      id: 'ebs-types',
      title: '2. Chọn loại EBS volume',
      body: `
## SSD cho IOPS, HDD cho throughput
| Loại | Dung lượng | Tối đa IOPS | Tối đa throughput | Độ bền | Dùng cho |
|---|---|---|---|---|---|
| gp3 | 1 GiB–64 TiB | 80.000 | 2.000 MiB/s | 99,8–99,9% | mặc định cho đa số |
| gp2 | 1 GiB–16 TiB | 16.000 | 250 MiB/s | 99,8–99,9% | thế hệ cũ |
| io2 Block Express | 4 GiB–64 TiB | 256.000 | 4.000 MiB/s | 99,999% | database trọng yếu |
| io1 | 4 GiB–16 TiB | 64.000 | 1.000 MiB/s | 99,8–99,9% | cũ hơn io2 |
| st1 | 125 GiB–16 TiB | 500 | 500 MiB/s | 99,8–99,9% | log, big data đọc tuần tự |
| sc1 | 125 GiB–16 TiB | 250 | 250 MiB/s | 99,8–99,9% | dữ liệu nguội, rẻ nhất |

**st1 và sc1 không làm boot volume được.** Mức hơn 64.000 IOPS cần instance Nitro.

## gp3 và gp2
- **gp3**: kèm sẵn 3.000 IOPS và 125 MiB/s bất kể dung lượng; mua thêm IOPS và throughput **độc lập** với dung lượng (500 IOPS mỗi GiB, 0,25 MiB/s mỗi IOPS). Rẻ hơn gp2 khoảng 20% mỗi GiB.
- **gp2**: 3 IOPS mỗi GiB (từ 100 tới 16.000), volume dưới 1 TiB burst tới 3.000. Muốn thêm IOPS phải tăng dung lượng.

AWS còn thêm loại **gp3a và io2a** (adaptive volume, tính tiền theo dung lượng thực dùng); với SAA chỉ cần biết sơ.

## Giá ví dụ (USD/GB-tháng)
gp3 0,08 · gp2 0,10 · io2 0,125 · st1 0,045 · sc1 0,015. io2 và IOPS thêm của gp3 tính phí riêng.

## Ví dụ số
Database cần 12.000 IOPS nhưng chỉ 200 GB. gp2 phải cấp 4.000 GiB để đủ 12.000 IOPS (400 USD). gp3 chỉ cần 200 GB (16 USD) cộng phí IOPS thêm trên 3.000. gp3 rẻ hơn nhiều.

## Đổi cấu hình khi đang chạy
**Elastic Volumes**: tăng dung lượng, đổi loại, đổi IOPS không cần detach. Dung lượng **chỉ tăng**, không giảm; sau khi tăng phải mở rộng file system trong OS.

## Mẹo đề thi
- "Cost-effective, hiệu năng ổn định, IOPS tách khỏi dung lượng" → gp3.
- "Trên 80.000 IOPS" hoặc "độ bền 99,999%" → io2 Block Express.
- "Đọc tuần tự dữ liệu lớn, rẻ" → st1; "ít truy cập nhất" → sc1.

## Bẫy thường gặp
- Chọn HDD cho database giao dịch đọc ghi ngẫu nhiên.
- Chọn st1 làm ổ hệ điều hành.
- Phóng to gp2 chỉ để lấy IOPS trong khi gp3 rẻ hơn.
`,
      focus: ['ebs', 'ec2-a'],
      adds: [],
      flows: [
        { label: 'Database đọc ghi ngẫu nhiên trên SSD', path: ['ec2-a', 'ebs'], ok: true, note: 'gp3 hoặc io2 tuỳ nhu cầu IOPS và độ bền.' },
      ],
    },
    {
      id: 'ebs-protect',
      title: '3. Snapshot, mã hoá, Multi-Attach, Multi-AZ',
      body: `
## Snapshot
- **Incremental**: chỉ lưu block thay đổi, nhưng mỗi snapshot vẫn khôi phục được đầy đủ.
- Lưu trên hạ tầng của AWS trải nhiều AZ; khôi phục vào **bất kỳ AZ** nào, copy sang Region khác được.
- **Fast Snapshot Restore** để volume đạt hiệu năng ngay; **Data Lifecycle Manager** hoặc AWS Backup để tự động hoá; **snapshot lock** chống xoá.
- **Snapshot archive** rẻ hơn (0,0125 so với 0,05 USD/GB-tháng) cho bản ít khi dùng, khôi phục lâu hơn.

Chuyển volume sang AZ khác: **snapshot → tạo volume mới ở AZ đích**.

## Mã hoá
- Dùng KMS; mã hoá dữ liệu trên volume, đường truyền giữa instance và volume, snapshot và volume tạo từ snapshot.
- Bật **encryption by default** theo từng Region trong account.
- Không bật trực tiếp trên volume đang chưa mã hoá: snapshot → copy có mã hoá (hoặc tạo volume mã hoá từ snapshot) → gắn volume mới.
- Đã mã hoá thì không bỏ mã hoá được.

## Multi-Attach
Chỉ **io1, io2** (và io2a): một volume gắn tới **16 instance Nitro cùng AZ**. Ứng dụng phải dùng **cluster file system** biết điều phối ghi; ext4 hay XFS thông thường sẽ làm hỏng dữ liệu. Không làm boot volume.

## Mới: Multi-AZ volume
EBS nay có volume **Multi-AZ** cho gp3 (độ bền 99,9999%) và io2, ghi đồng bộ sang AZ dự phòng, dùng được làm boot volume, không hỗ trợ Multi-Attach. Đề SAA-C03 vẫn thường giả định "EBS nằm trong một AZ"; đọc kỹ đề có nhắc loại mới này không.

## Ví dụ số
Volume 500 GB, snapshot đầu lưu khoảng 500 GB (thực tế chỉ block đã ghi). Mỗi ngày đổi 5 GB, sau 30 snapshot chỉ thêm khoảng 150 GB, không phải 15 TB.

## Mẹo đề thi
- "Sao chép ổ sang AZ hoặc Region khác" → snapshot.
- "Mã hoá volume đang chạy chưa mã hoá" → snapshot, copy mã hoá, thay volume.
- "Nhiều instance ghi cùng block device, ứng dụng cluster" → io2 Multi-Attach.

## Bẫy thường gặp
- Tưởng xoá snapshot cũ làm hỏng snapshot mới (không, EBS giữ block còn cần).
- Nghĩ Multi-Attach dùng được xuyên AZ.
- Chỉ snapshot nhiều volume lẻ rời rạc cho database trải nhiều volume; dùng snapshot đồng thời nhiều volume để nhất quán.
`,
      focus: ['ebs', 'snap', 'ebs-b'],
      adds: ['az-b', 'snap', 'ec2-b', 'ebs-b'],
      flows: [
        { label: 'Snapshot rồi tạo volume ở AZ b', path: ['ebs', 'snap', 'ebs-b', 'ec2-b'], ok: true, note: 'Snapshot không bị khoá trong một AZ.' },
        { label: 'Gắn thẳng volume AZ a vào EC2 AZ b', path: ['ebs', 'ec2-b'], ok: false, note: 'Volume thường chỉ gắn được vào instance cùng AZ.' },
      ],
    },
    {
      id: 'efs',
      title: '4. Amazon EFS',
      body: `
## Là gì
File system **NFSv4** được quản lý, cho **Linux** (EC2, ECS, EKS, Lambda, on-premises qua VPN/Direct Connect). Nhiều máy đọc ghi đồng thời, dung lượng tự co giãn, trả theo dùng.

## Kiểu file system
| | Regional | One Zone |
|---|---|---|
| Lưu ở | từ 3 AZ | 1 AZ |
| Hợp với | dữ liệu quan trọng, HA | dev, dữ liệu tái tạo được, rẻ hơn |

Truy cập qua **mount target** ở mỗi AZ, bảo vệ bằng security group (cổng NFS 2049).

## Storage class
| Class | Truy cập | Ghi chú |
|---|---|---|
| Standard | dưới mili giây | file hay dùng |
| Infrequent Access | vài chục ms | phí đọc theo GB, tối thiểu 128 KiB |
| Archive | vài chục ms | rất ít đọc, tối thiểu 90 ngày, cần Elastic throughput |

**Lifecycle management** tự chuyển file không đọc lâu xuống IA, Archive và có thể đưa về khi được đọc.

## Hiệu năng và throughput
- Performance mode: **General Purpose** (khuyến nghị, độ trễ thấp nhất). **Max I/O** là thế hệ cũ, độ trễ cao hơn.
- Throughput mode: **Elastic** (mặc định khuyến nghị, tự co giãn, trả theo dùng), **Provisioned** (đặt mức cố định), **Bursting** (baseline 50 KiB/s mỗi GiB ở Standard, burst 100 MiB/s mỗi TiB).

## DR
**EFS Replication** sao chép sang Region khác, RPO/RTO tính bằng phút. Backup qua AWS Backup.

## Ví dụ số
Kho 100 GiB ở Bursting: baseline khoảng 5 MiB/s (100 × 50 KiB). Job cần đọc ổn định 200 MiB/s nhưng không đoán trước thời điểm: chuyển sang Elastic thay vì nhồi file rác để tăng baseline.

## Bảo mật
Ai mount được do security group của mount target quyết định. Ngoài ra có file system policy và IAM để giới hạn client, **EFS access point** để ép mỗi ứng dụng vào một thư mục với user POSIX riêng, mã hoá at rest bằng KMS (chọn khi tạo) và mã hoá in transit bằng TLS khi mount. Access point rất hợp cho Lambda hoặc nhiều container dùng chung một file system.

## Mẹo đề thi
- "Nhiều EC2 Linux ở nhiều AZ cùng đọc ghi một thư mục" → EFS.
- "Giảm chi phí file ít đọc trên EFS" → lifecycle sang IA/Archive.
- "Dev/test, mất AZ chấp nhận được" → EFS One Zone.

## Bẫy thường gặp
- Chọn EFS cho máy Windows (dùng FSx for Windows).
- Chọn EBS Multi-Attach khi cần chia sẻ file xuyên AZ.
- Quên mở cổng 2049 giữa security group của EC2 và của mount target.
`,
      focus: ['efs', 'ec2-a', 'ec2-b'],
      adds: ['efs'],
      flows: [
        { label: 'EC2 AZ a ghi file vào EFS', path: ['ec2-a', 'efs'], ok: true, note: 'Qua mount target ở AZ a.' },
        { label: 'EC2 AZ b đọc cùng file', path: ['ec2-b', 'efs'], ok: true, note: 'Cùng một file system, thấy ngay dữ liệu.' },
      ],
    },
    {
      id: 'fsx',
      title: '5. Họ Amazon FSx',
      body: `
## Bốn lựa chọn
| Dịch vụ | Giao thức | Điểm mạnh | Từ khoá đề |
|---|---|---|---|
| FSx for Windows File Server | SMB 2.0–3.1.1 | Active Directory, NTFS ACL, Single-AZ/Multi-AZ | Windows, SharePoint, home directory |
| FSx for Lustre | Lustre (POSIX, Linux) | độ trễ dưới ms, hàng triệu IOPS, nối S3 | HPC, ML training, mô phỏng |
| FSx for NetApp ONTAP | NFS, SMB, iSCSI, NVMe | đa giao thức, SnapMirror, dedup, nén, tiering tự động | đang dùng NetApp, cần cả Linux lẫn Windows |
| FSx for OpenZFS | NFS | snapshot, clone kiểu ZFS | đang dùng ZFS hoặc file server Linux |

## Lustre: scratch và persistent
| | Scratch | Persistent |
|---|---|---|
| Nhân bản | không | có |
| Dùng cho | xử lý ngắn, dữ liệu gốc ở nơi khác | workload chạy lâu |

Lustre gắn **S3 data repository**: file xuất hiện từ bucket, được nạp khi đọc và kết quả xuất ngược lại S3.

## Windows File Server
Hỗ trợ SSD hoặc HDD, backup theo VSS, người dùng on-premises truy cập qua VPN hoặc Direct Connect; Linux cũng mount SMB được. **Multi-AZ** cho HA.

## ONTAP
Phù hợp khi "lift and shift" hệ thống NetApp: giữ nguyên cách làm, có capacity pool rẻ cho dữ liệu nguội, **SnapLock** cho WORM.

## Ví dụ số
Job huấn luyện đọc 200 TB ảnh từ S3 trong 3 ngày: tạo FSx for Lustre scratch liên kết bucket, chạy xong xuất model về S3 rồi xoá file system. Chỉ trả tiền trong 3 ngày.

## Cách chọn nhanh
Hỏi theo thứ tự: client nói giao thức gì, có cần Active Directory không, và hiệu năng cỡ nào. SMB kèm AD dẫn tới FSx for Windows hoặc ONTAP; Lustre chỉ dành cho tính toán hiệu năng cao trên Linux; hệ thống đang dựa vào tính năng riêng của NetApp hay ZFS thì chọn bản FSx tương ứng để không phải viết lại quy trình vận hành. Tất cả đều được quản lý: AWS lo phần cứng, vá lỗi và backup.

## Mẹo đề thi
- "Windows share, tích hợp AD" → FSx for Windows.
- "HPC, throughput hàng trăm GB/s, dữ liệu ở S3" → FSx for Lustre.
- "Cùng dữ liệu truy cập bằng NFS và SMB" → FSx for NetApp ONTAP.
- "Một máy chủ Linux NFS dùng ZFS chuyển lên AWS" → FSx for OpenZFS.

## Bẫy thường gặp
- Chọn EFS cho yêu cầu SMB.
- Dùng Lustre scratch cho dữ liệu duy nhất phải giữ.
- Tưởng Lustre dùng cho Windows file share.
`,
      focus: ['fsx-win', 'fsx-lustre', 'fsx-ontap'],
      adds: ['fsx-win', 'fsx-lustre', 'fsx-ontap', 's3'],
      flows: [
        { label: 'Lustre nạp dữ liệu từ S3', path: ['s3', 'fsx-lustre', 'ec2-b'], ok: true, note: 'Object hiện ra như file, nạp khi được đọc.' },
        { label: 'Windows app mở file share', path: ['ec2-a', 'fsx-win'], ok: true, note: 'Qua SMB, quyền theo Active Directory.' },
      ],
    },
    {
      id: 'storage-gateway',
      title: '6. AWS Storage Gateway',
      body: `
## Hybrid: giữ giao thức cũ, dữ liệu lên cloud
Storage Gateway chạy dạng máy ảo (VMware, Hyper-V, KVM, Nutanix) hoặc trên EC2; thiết bị phần cứng (Hardware Appliance) đã ngừng bán từ 12/05/2025. Ứng dụng tại chỗ nói giao thức quen thuộc; gateway lưu lên AWS và **cache** dữ liệu nóng.

| Loại | Ứng dụng thấy | Dữ liệu nằm ở | Dùng khi |
|---|---|---|---|
| S3 File Gateway | NFS, SMB | object trong S3 | backup file, data lake, giảm file server |
| Volume Gateway cached | ổ iSCSI | chính ở S3, cache tại chỗ | muốn giảm dung lượng on-prem |
| Volume Gateway stored | ổ iSCSI | **toàn bộ** tại chỗ, snapshot bất đồng bộ lên S3 | cần độ trễ thấp toàn bộ dữ liệu, DR |
| Tape Gateway | thư viện băng ảo (iSCSI VTL) | S3 và lớp archive | thay băng từ mà giữ phần mềm backup |

**FSx File Gateway** không còn nhận khách hàng mới từ cuối tháng 10/2024; đề cũ có thể nhắc, nhưng thiết kế mới hãy truy cập FSx trực tiếp qua VPN/Direct Connect.

## S3 File Gateway
Mỗi file thành một object nên các dịch vụ AWS (Athena, lifecycle, replication) xử lý được. Chỉ cache tại chỗ, không lưu toàn bộ.

## Volume Gateway
Snapshot của volume nằm dưới dạng EBS snapshot: khi data center hỏng, tạo EBS volume ở AWS và gắn vào EC2.

## Ví dụ số
Công ty có 80 TB file, mỗi ngày chỉ đụng khoảng 2 TB. S3 File Gateway với cache vài TB cho truy cập nhanh, 80 TB nằm ở S3, không phải mua thêm SAN.

## Cache và băng thông
Cache tại chỗ quyết định trải nghiệm: cache đủ chứa dữ liệu hay dùng thì người dùng thấy tốc độ gần như ổ cục bộ, còn thiếu thì phải tải lại từ AWS. Gateway tự tối ưu việc truyền, có thể giới hạn băng thông để không chiếm hết đường truyền của văn phòng. Dữ liệu đi trên đường truyền được mã hoá, và lưu trên AWS cũng được mã hoá.

## Mẹo đề thi
- "NFS/SMB on-prem, dữ liệu lưu S3, giữ cache" → S3 File Gateway.
- "Backup bằng băng, muốn bỏ băng vật lý" → Tape Gateway.
- "iSCSI, giữ toàn bộ dữ liệu tại chỗ, sao lưu lên AWS" → Volume Gateway stored.
- "iSCSI, chủ yếu lưu cloud, chỉ cache tại chỗ" → Volume Gateway cached.

## Bẫy thường gặp
- Nhầm **Storage Gateway** (truy cập thường trực) với **DataSync** (di chuyển, đồng bộ dữ liệu).
- Chọn stored volume khi mục tiêu là giảm dung lượng tại chỗ.
- Tưởng gateway là đường mạng riêng; nó vẫn cần internet, VPN hoặc Direct Connect.
`,
      focus: ['onprem', 'sgw', 's3'],
      adds: ['onprem', 'sgw'],
      flows: [
        { label: 'File server tại chỗ ghi qua gateway', path: ['onprem', 'sgw', 's3'], ok: true, note: 'NFS/SMB vào gateway, object nằm ở S3, dữ liệu nóng cache tại chỗ.' },
      ],
    },
    {
      id: 'transfer',
      title: '7. DataSync, Transfer Family, chuyển dữ liệu',
      body: `
## DataSync: chuyển và đồng bộ online
- Nguồn/đích: NFS, SMB, HDFS, object storage, S3, EFS, mọi loại FSx, cả cloud khác.
- Cần **agent** cho phía on-premises; giữa dịch vụ AWS thì không cần.
- Lên lịch, chỉ copy phần thay đổi, kiểm tra toàn vẹn, mã hoá, giới hạn băng thông; đi qua internet, Direct Connect hoặc VPC endpoint.
- Một task có thể dùng hết đường 10 Gbps.

## Transfer Family: giữ giao thức của đối tác
Endpoint **SFTP, FTPS, FTP, AS2** và web app trên trình duyệt, được quản lý, chạy tới 3 AZ, ghi vào **S3 hoặc EFS**. Đối tác không đổi cách làm; bạn không phải vận hành server SFTP. Có managed workflow để xử lý file sau khi nhận.

## Chuyển bằng đường vật lý
**Snow Family / Snowball Edge không còn mở cho khách hàng mới.** AWS gợi ý: **DataSync** cho online, **AWS Data Transfer Terminal** để mang ổ tới điểm của AWS, hoặc giải pháp đối tác; Outposts cho edge. Đề thi cũ vẫn có thể hỏi Snowball khi băng thông quá nhỏ.

## Chọn công cụ
| Nhu cầu | Dùng |
|---|---|
| Migrate hàng loạt, chạy định kỳ | DataSync |
| Ứng dụng tại chỗ truy cập thường trực | Storage Gateway |
| Bên ngoài gửi file qua SFTP | Transfer Family |
| Di chuyển database | AWS DMS |
| Người dùng tải file lớn lên S3 từ xa | S3 Transfer Acceleration |

## Ví dụ số
100 TB qua đường 1 Gbps: 100 × 8 × 1000 = 800.000 gigabit, chia 1 Gbps được 800.000 giây, khoảng **9,3 ngày** nếu chạy hết băng thông. Chỉ được dùng một nửa thì gần 19 ngày. Nếu hạn là 3 ngày, phải tăng băng thông hoặc dùng đường vật lý.

## Bảo mật khi truyền
DataSync mã hoá dữ liệu trên đường truyền và kiểm tra checksum ở hai đầu. Nếu không muốn đi qua internet công cộng, dùng Direct Connect hoặc VPN cùng VPC endpoint. Transfer Family cho phép đặt endpoint public hoặc chỉ trong VPC, xác thực bằng danh tính do dịch vụ quản lý, directory sẵn có hoặc logic tuỳ biến, và quyền vào bucket đi qua IAM role. Nên chọn SFTP hoặc FTPS; FTP thường không mã hoá.

## Mẹo đề thi
- "Migrate NFS lên EFS, tự động, có kiểm tra" → DataSync.
- "Đối tác tiếp tục dùng SFTP, lưu S3, ít vận hành" → Transfer Family.

## Bẫy thường gặp
- Tự viết rsync cron trên EC2 khi DataSync làm sẵn.
- Dựng server SFTP trên EC2 rồi tự vá, tự lo HA.
- Không tính thời gian truyền trước khi chọn đường mạng.
`,
      focus: ['dsync', 'transfer', 's3', 'efs'],
      adds: ['dsync', 'partner', 'transfer'],
      flows: [
        { label: 'DataSync đẩy NFS lên EFS', path: ['onprem', 'dsync', 'efs'], ok: true, note: 'Chỉ truyền phần thay đổi và kiểm tra toàn vẹn.' },
        { label: 'Đối tác gửi file qua SFTP vào S3', path: ['partner', 'transfer', 's3'], ok: true, note: 'Đối tác không cần biết phía sau là S3.' },
      ],
    },
    {
      id: 'backup',
      title: '8. AWS Backup',
      body: `
## Một nơi quản backup
AWS Backup tập trung chính sách cho nhiều dịch vụ: EBS, EC2, EFS, FSx, S3, RDS, Aurora, DynamoDB, DocumentDB, Neptune, Redshift, Storage Gateway volume, EKS, VMware on-premises và hơn nữa.

## Các mảnh ghép
| Khái niệm | Vai trò |
|---|---|
| Backup plan | lịch, cửa sổ chạy, thời gian giữ, chuyển cold storage |
| Resource assignment | chọn theo tag hoặc ARN |
| Vault | nơi chứa recovery point, mã hoá KMS |
| Copy action | sao chép sang Region hoặc account khác |

Gán theo tag giúp resource mới có tag đúng tự được bảo vệ. Cross-account copy cần **AWS Organizations**.

## Chống xoá
| | Governance | Compliance |
|---|---|---|
| Gỡ lock | được, nếu có quyền IAM | sau **grace time** (từ 3 ngày) thì không ai gỡ được, kể cả AWS |

Vault Lock còn đặt được thời gian giữ tối thiểu và tối đa. **Logically air-gapped vault** có compliance lock sẵn, có thể chia sẻ sang account khác để khôi phục nhanh.

## RPO và RTO
RPO = mất tối đa bao nhiêu dữ liệu (do tần suất backup). RTO = mất bao lâu để chạy lại (do kích thước và cách khôi phục). Backup hằng đêm có RPO tới 24 giờ; cần RPO vài phút thì dùng **continuous backup / point-in-time restore** hoặc replication.

## Ví dụ số
Plan: backup mỗi ngày 02:00, giữ 35 ngày; mỗi tháng một bản giữ 1 năm, chuyển cold storage; copy sang Region B. Cơ sở dữ liệu hỏng lúc 15:00, restore bản đêm qua là mất 13 giờ giao dịch; với point-in-time chỉ mất vài phút.

## Kiểm tra khả năng khôi phục
Backup chưa từng restore thì chưa đáng tin. AWS Backup có tính năng restore testing để chạy thử định kỳ, và Backup Audit Manager để báo cáo resource nào đang thiếu backup so với chính sách. Đề thi hay gói yêu cầu này trong chữ "chứng minh tuân thủ".

## Mẹo đề thi
- "Quản lý backup tập trung cho nhiều dịch vụ, nhiều account" → AWS Backup với Organizations.
- "Ransomware, không ai được xoá backup" → Vault Lock compliance hoặc logically air-gapped vault.
- "DR sang Region khác" → copy action cross-Region.

## Bẫy thường gặp
- Để backup cùng account, cùng Region với bản gốc và coi là đủ.
- Nhầm backup với HA: Multi-AZ không thay được backup.
- Không bao giờ thử restore.
`,
      focus: ['backup', 'vaultlock', 'dr'],
      adds: ['backup', 'vaultlock', 'dr'],
      flows: [
        { label: 'Backup EBS vào vault', path: ['ebs', 'backup'], ok: true, note: 'Theo lịch trong backup plan.' },
        { label: 'Copy sang vault Region B', path: ['backup', 'dr'], ok: true, note: 'Còn bản sao khi Region chính gặp sự cố.' },
        { label: 'Máy bị chiếm quyền gọi lệnh xoá', path: ['ec2-a', 'vaultlock'], ok: false, note: 'Compliance lock từ chối, kể cả với quyền cao nhất.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'az-down',
      title: 'Mất một AZ',
      question: 'AZ a ngừng hoạt động. Ứng dụng ở AZ b còn đọc được dữ liệu không?',
      steps: [
        { label: 'Dữ liệu trên EBS ở AZ a', failed: ['az-a', 'ec2-a', 'ebs', 'istore'], flows: [{ label: 'EC2 AZ b đọc volume AZ a', path: ['ec2-b', 'ebs'], ok: false, note: 'Volume không dùng được từ AZ khác.' }], explanation: 'EBS thông thường gắn với một AZ.' },
        { label: 'Có snapshot', failed: ['az-a', 'ec2-a', 'ebs', 'istore'], flows: [{ label: 'Tạo volume mới ở AZ b', path: ['snap', 'ebs-b', 'ec2-b'], ok: true, note: 'Mất phần thay đổi sau snapshot cuối.' }], explanation: 'RPO bằng khoảng cách giữa các snapshot, RTO là thời gian dựng lại.' },
        { label: 'Dữ liệu chung trên EFS', failed: ['az-a', 'ec2-a', 'ebs', 'istore'], flows: [{ label: 'EC2 AZ b đọc EFS', path: ['ec2-b', 'efs'], ok: true, note: 'EFS Regional lưu trên nhiều AZ, không cần khôi phục.' }], explanation: 'Với dữ liệu file cần HA, EFS Regional (hoặc FSx Multi-AZ) tránh được bước restore.' },
      ],
    },
    {
      id: 'instance-stop',
      title: 'Stop instance để tiết kiệm',
      question: 'Đội vận hành stop EC2 cuối tuần. Thứ Hai dữ liệu còn gì?',
      steps: [
        { label: 'Dữ liệu trên instance store', failed: ['istore'], flows: [{ label: 'Đọc lại file sau khi start', path: ['ec2-a', 'istore'], ok: false, note: 'Instance store bị xoá khi stop.' }], explanation: 'Sau start, instance có thể chạy trên host khác và ổ tạm trống.' },
        { label: 'Dữ liệu trên EBS', failed: [], flows: [{ label: 'Đọc lại file sau khi start', path: ['ec2-a', 'ebs'], ok: true, note: 'Volume giữ nguyên.' }], explanation: 'Khi stop, tiền instance dừng nhưng tiền EBS vẫn tính.' },
      ],
    },
    {
      id: 'backup-attack',
      title: 'Kẻ tấn công xoá backup',
      question: 'Tài khoản admin bị chiếm, kẻ tấn công xoá dữ liệu rồi xoá luôn backup.',
      steps: [
        { label: 'Vault không lock, cùng account', failed: ['backup', 'ebs'], flows: [{ label: 'Khôi phục từ vault', path: ['backup', 'ec2-b'], ok: false, note: 'Recovery point đã bị xoá.' }], explanation: 'Quyền đủ cao xoá được cả dữ liệu lẫn backup.' },
        { label: 'Vault Lock compliance + copy', failed: ['ebs'], flows: [{ label: 'Khôi phục recovery point', path: ['backup', 'ebs-b', 'ec2-b'], ok: true, note: 'Bản bị khoá không xoá được.' }, { label: 'Hoặc lấy bản ở Region B', path: ['dr', 'backup'], ok: true, note: 'Bản copy độc lập.' }], explanation: 'Kết hợp bất biến (lock) và tách biệt (account/Region khác) mới chống được ransomware.' },
      ],
    },
  ],
  quiz: [
    {
      id: 'sto-q01',
      domain: 3,
      stem: 'Ứng dụng render video cần vùng tạm cực nhanh; dữ liệu có thể mất và tái tạo lại. Chọn gì để tối ưu hiệu năng và chi phí?',
      options: [
        'Instance store của instance type phù hợp',
        'EBS io2 Block Express với provisioned IOPS rất cao',
        'Amazon EFS Regional ở chế độ Elastic throughput',
        'S3 Express One Zone mount như một ổ đĩa cục bộ',
      ],
      answer: [0],
      why: [
        'Đúng: đĩa vật lý trên host, độ trễ thấp, không tính thêm tiền.',
        'Sai: trả tiền cho độ bền và IOPS không cần thiết.',
        'Sai: file system qua mạng, chậm hơn cho vùng tạm một máy.',
        'Sai: object storage không phải ổ block cục bộ.',
      ],
    },
    {
      id: 'sto-q02',
      domain: 4,
      stem: 'Database trên EC2 cần 10.000 IOPS và 300 GB. Đội đang dùng gp2 3.334 GiB chỉ để đủ IOPS. Cách giảm chi phí tốt nhất?',
      options: [
        'Chuyển sang sc1 3.334 GiB vì giá mỗi GB thấp nhất',
        'Chuyển sang gp3 300 GB và provision 10.000 IOPS',
        'Chuyển sang io2 Block Express 3.334 GiB giữ nguyên dung lượng',
        'Giữ gp2 nhưng tạo thêm snapshot để giảm kích thước',
      ],
      answer: [1],
      why: [
        'Sai: HDD không đạt 10.000 IOPS.',
        'Đúng: gp3 tách IOPS khỏi dung lượng nên không phải mua thừa 3 TB.',
        'Sai: đắt hơn và vẫn giữ dung lượng thừa.',
        'Sai: snapshot không làm nhỏ volume.',
      ],
    },
    {
      id: 'sto-q03',
      domain: 1,
      stem: 'Volume EBS đang chạy chưa mã hoá; chính sách mới yêu cầu mã hoá at rest. Cách làm đúng?',
      options: [
        'Bật cờ encryption trực tiếp trên volume đang gắn trong console',
        'Bật encryption by default, volume cũ sẽ tự được mã hoá',
        'Tạo snapshot, copy có mã hoá, tạo volume mới rồi thay volume',
        'Bật EBS Multi-Attach cùng KMS key để mã hoá lại dữ liệu',
      ],
      answer: [2],
      why: [
        'Sai: không đổi trạng thái mã hoá của volume hiện có.',
        'Sai: mặc định chỉ áp cho volume và snapshot tạo mới.',
        'Đúng: đường chuẩn để chuyển sang volume mã hoá.',
        'Sai: Multi-Attach không liên quan mã hoá.',
      ],
    },
    {
      id: 'sto-q04',
      domain: 2,
      stem: 'Đội web có nhiều EC2 Linux ở ba AZ cần cùng đọc ghi thư mục media qua file system POSIX.',
      options: [
        'Một EBS io2 Multi-Attach gắn cho các instance ở cả ba AZ',
        'Đồng bộ instance store giữa các máy bằng cron mỗi phút',
        'Amazon FSx for Windows File Server, mount bằng NTFS',
        'Amazon EFS Regional với mount target ở mỗi AZ',
      ],
      answer: [3],
      why: [
        'Sai: Multi-Attach chỉ trong một AZ và cần cluster file system.',
        'Sai: chậm, dễ lệch và mất dữ liệu.',
        'Sai: dành cho SMB/Windows, không phải POSIX Linux.',
        'Đúng: NFS dùng chung, nhiều AZ, tự co giãn.',
      ],
    },
    {
      id: 'sto-q05',
      domain: 3,
      stem: 'Nhóm nghiên cứu chạy HPC cần throughput hàng trăm GB/s trên dữ liệu nằm sẵn trong S3, chỉ trong vài ngày.',
      options: [
        'FSx for Lustre scratch liên kết với S3 data repository',
        'Amazon EFS One Zone với lifecycle chuyển sang Archive',
        'S3 File Gateway đặt trên EC2 và mount NFS vào cụm',
        'Volume Gateway stored mode chứa toàn bộ dữ liệu',
      ],
      answer: [0],
      why: [
        'Đúng: hiệu năng cao, nạp từ S3, rẻ cho chạy ngắn.',
        'Sai: không đạt mức throughput HPC này.',
        'Sai: gateway phục vụ hybrid, không phải cho HPC.',
        'Sai: dành cho iSCSI on-premises.',
      ],
    },
    {
      id: 'sto-q06',
      domain: 2,
      stem: 'Ứng dụng Windows cần file share SMB, quyền theo Active Directory, và phải chịu được sự cố mất một AZ.',
      options: [
        'Amazon EFS Regional và cài NFS client lên Windows Server',
        'FSx for Windows File Server triển khai Multi-AZ',
        'EBS gp3 gắn vào một Windows EC2 rồi chia sẻ thư mục',
        'FSx for Lustre persistent với chia sẻ qua SMB',
      ],
      answer: [1],
      why: [
        'Sai: EFS không dành cho Windows.',
        'Đúng: SMB, tích hợp AD, có bản Multi-AZ.',
        'Sai: một máy, một AZ là điểm lỗi đơn.',
        'Sai: Lustre không nói SMB.',
      ],
    },
    {
      id: 'sto-q07',
      domain: 4,
      stem: 'Công ty muốn bỏ thư viện băng từ nhưng giữ nguyên phần mềm backup hiện tại đang ghi ra tape.',
      options: [
        'S3 File Gateway và đổi phần mềm sang ghi qua SMB',
        'AWS DataSync copy các băng lên S3 Standard hằng đêm',
        'Tape Gateway làm thư viện băng ảo, lưu trên AWS',
        'Volume Gateway cached để phần mềm ghi vào ổ iSCSI',
      ],
      answer: [2],
      why: [
        'Sai: phải đổi quy trình backup.',
        'Sai: DataSync không giả lập tape.',
        'Đúng: phần mềm thấy thư viện băng iSCSI VTL, không đổi quy trình.',
        'Sai: là ổ đĩa, không phải băng.',
      ],
    },
    {
      id: 'sto-q08',
      domain: 3,
      stem: 'Cần chuyển 40 TB từ NAS NFS tại chỗ lên Amazon EFS qua Direct Connect, sau đó đồng bộ phần thay đổi mỗi đêm, ít công vận hành.',
      options: [
        'Gắn EFS vào on-prem rồi viết script cp chạy bằng cron',
        'Tape Gateway xuất dữ liệu thành băng ảo rồi nạp vào EFS',
        'S3 Transfer Acceleration và Lambda giải nén vào EFS',
        'AWS DataSync với agent tại chỗ và task theo lịch',
      ],
      answer: [3],
      why: [
        'Sai: tự lo lỗi, kiểm tra và lịch chạy.',
        'Sai: tape không dùng để migrate file sang EFS.',
        'Sai: vòng vèo, Transfer Acceleration chỉ cho S3.',
        'Đúng: sẵn incremental, kiểm tra toàn vẹn, lên lịch.',
      ],
    },
    {
      id: 'sto-q09',
      domain: 3,
      stem: 'Nhiều đối tác gửi file hằng ngày qua SFTP. Công ty muốn lưu vào S3 và không vận hành server.',
      options: [
        'AWS Transfer Family với endpoint SFTP ghi vào S3',
        'EC2 chạy OpenSSH rồi cron đồng bộ thư mục lên S3',
        'Cấp cho mỗi đối tác IAM access key để gọi S3 API',
        'S3 File Gateway công khai cổng NFS cho đối tác',
      ],
      answer: [0],
      why: [
        'Đúng: managed, đối tác giữ giao thức cũ.',
        'Sai: tự vá, tự lo HA.',
        'Sai: đối tác phải đổi giao thức và phải quản key.',
        'Sai: NFS không phải SFTP và không nên phơi ra ngoài.',
      ],
    },
    {
      id: 'sto-q10',
      domain: 1,
      stem: 'Yêu cầu: backup không thể bị xoá trước 1 năm, kể cả bởi người có quyền quản trị cao nhất.',
      options: [
        'Snapshot EBS thủ công và IAM policy cấm ec2:DeleteSnapshot',
        'AWS Backup Vault Lock ở compliance mode, giữ tối thiểu 1 năm',
        'AWS Backup Vault Lock ở governance mode, giữ tối thiểu 1 năm',
        'Đặt tag Protected=true và cảnh báo CloudWatch khi xoá',
      ],
      answer: [1],
      why: [
        'Sai: quản trị viên sửa được policy.',
        'Đúng: sau grace time không ai gỡ được.',
        'Sai: người có quyền IAM phù hợp gỡ được.',
        'Sai: chỉ phát hiện, không ngăn.',
      ],
    },
    {
      id: 'sto-q11',
      domain: 2,
      stem: 'Công ty cần backup tập trung cho EBS, RDS, DynamoDB, EFS của nhiều account, có bản sao ở Region khác. (Chọn HAI)',
      options: [
        'Backup plan của AWS Backup với copy action cross-Region',
        'Viết Lambda riêng cho từng dịch vụ và từng account',
        'Dùng AWS Organizations để áp chính sách backup cho các account',
        'Bật Multi-AZ cho mọi tài nguyên thay cho backup',
        'Bật S3 Transfer Acceleration cho các vault',
      ],
      answer: [0, 2],
      why: [
        'Đúng: một công cụ cho nhiều dịch vụ, copy sang Region khác.',
        'Sai: tốn công, khó kiểm soát.',
        'Đúng: quản tập trung và cho phép copy cross-account.',
        'Sai: Multi-AZ không bảo vệ trước xoá hay hỏng dữ liệu.',
        'Sai: không liên quan backup.',
      ],
    },
    {
      id: 'sto-q12',
      domain: 4,
      stem: 'EFS chứa 5 TB, hơn 80% file không đọc trong nhiều tháng nhưng vẫn phải truy cập được qua cùng đường dẫn.',
      options: [
        'Chuyển file cũ sang EBS sc1 và gắn thêm vào một instance',
        'Xoá file cũ sau khi copy sang S3 Glacier Deep Archive',
        'Bật lifecycle management chuyển sang IA hoặc Archive',
        'Đổi performance mode sang Max I/O để giảm giá lưu',
      ],
      answer: [2],
      why: [
        'Sai: đổi đường dẫn và mất chia sẻ.',
        'Sai: không còn truy cập qua cùng đường dẫn.',
        'Đúng: giảm giá, ứng dụng không đổi.',
        'Sai: performance mode không đổi giá lưu.',
      ],
    },
    {
      id: 'sto-q13',
      domain: 2,
      stem: 'Data center cần dùng ổ iSCSI, giữ toàn bộ dữ liệu tại chỗ cho độ trễ thấp và có bản sao trên AWS để DR.',
      options: [
        'Volume Gateway cached volumes',
        'S3 File Gateway với cache lớn',
        'FSx for Lustre kết nối qua VPN',
        'Volume Gateway stored volumes',
      ],
      answer: [3],
      why: [
        'Sai: cached chỉ giữ dữ liệu hay dùng tại chỗ.',
        'Sai: là NFS/SMB, không phải iSCSI.',
        'Sai: không phải giải pháp iSCSI.',
        'Đúng: toàn bộ tại chỗ, snapshot bất đồng bộ lên AWS.',
      ],
    },
    {
      id: 'sto-q14',
      domain: 2,
      stem: 'Ứng dụng cluster tự điều phối ghi cần nhiều instance cùng truy cập một block device. Điều nào đúng? (Chọn HAI)',
      options: [
        'Dùng volume io2 với Multi-Attach',
        'Dùng volume gp3 bật Multi-Attach',
        'Các instance phải ở cùng một AZ với volume',
        'Có thể dùng ext4 thông thường, EBS tự khoá ghi',
        'Dùng st1 vì hỗ trợ nhiều máy đọc tuần tự',
      ],
      answer: [0, 2],
      why: [
        'Đúng: Multi-Attach thuộc nhóm Provisioned IOPS.',
        'Sai: gp3 không hỗ trợ Multi-Attach.',
        'Đúng: Multi-Attach giới hạn trong một AZ, instance Nitro.',
        'Sai: cần cluster file system, EBS không điều phối ghi.',
        'Sai: HDD không hỗ trợ Multi-Attach.',
      ],
    },
  ],
};
