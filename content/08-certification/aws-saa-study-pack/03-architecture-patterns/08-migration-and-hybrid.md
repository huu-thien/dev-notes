---
title: "Migration and Hybrid Architecture"
status: done
---

# Migration and Hybrid Architecture

> [!summary] Tóm tắt 30 giây
> - Tách hai câu hỏi: **chuyển cái gì bằng công cụ nào** (server, database, file) và **nối mạng bằng gì** (VPN, Direct Connect).
> - Server: **AWS Transform MGN** (tên cũ Application Migration Service). Database: **DMS** (kèm Schema Conversion khi khác engine). File online: **DataSync**. Truy cập lai lâu dài: **Storage Gateway**.
> - **VPN** dựng nhanh, đi qua internet, có mã hóa. **Direct Connect** riêng và ổn định, lắp lâu, **không mã hóa sẵn**.
> - **Snow Family không còn nhận khách mới**, nhưng đề thi có thể vẫn hỏi.

## Mục lục

- [Mục tiêu học](#mục-tiêu-học)
- [Practical understanding](#practical-understanding)
- [Trade-offs](#trade-offs)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Exam focus](#exam-focus)
- [Common traps](#common-traps)
- [Mini scenario](#mini-scenario)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Key takeaways](#key-takeaways)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)
- [Xem tiếp / Liên kết liên quan](#xem-tiếp--liên-kết-liên-quan)

## Mục tiêu học

- Chọn chiến lược migration (7 Rs) cho từng ứng dụng.
- Chọn công cụ theo loại dữ liệu, băng thông và thời hạn.
- Ước lượng thời gian truyền dữ liệu.
- Thiết kế kết nối hybrid có dự phòng.

## Practical understanding

### 7 Rs

| Chiến lược | Nghĩa | Ví dụ |
|---|---|---|
| Retire | Bỏ | App không ai dùng |
| Retain | Giữ lại, tính sau | Ràng buộc license, chưa sẵn sàng |
| Rehost | Lift and shift | VM sang EC2 bằng MGN |
| Relocate | Chuyển nguyên nền tảng | Dời cả cụm VMware hoặc resource sang account, Region khác |
| Replatform | Đổi ít để hưởng lợi managed | MySQL tự cài sang RDS |
| Repurchase | Đổi sang sản phẩm khác | CRM tự vận hành sang SaaS |
| Refactor | Thiết kế lại | Monolith sang serverless |

Càng về phía refactor càng lợi về lâu dài và càng tốn công. Migration lớn thường rehost trước để rời data center, rồi tối ưu sau.

### Các giai đoạn

```mermaid
flowchart LR
    A["Assess: kiểm kê, chi phí, phụ thuộc"] --> B["Mobilize: landing zone, mạng, bảo mật, pilot"]
    B --> C["Migrate: chuyển theo đợt, cutover"]
    C --> D["Modernize và tối ưu"]
```

Công cụ đánh giá: **AWS Transform**, **Migration Evaluator** (business case). AWS Migration Hub và Application Discovery Service không nhận khách mới từ 07/11/2025.

### Chuyển server: AWS Transform MGN

Từ 6/2026, AWS Application Migration Service mang tên **AWS Transform MGN**, API và cơ chế không đổi. Đề thi có thể dùng tên cũ.

1. Cài agent trên server nguồn.
2. Dữ liệu được sao chép liên tục ở mức block vào vùng staging trên AWS.
3. Chạy **test instance** nhiều lần, không ảnh hưởng nguồn.
4. Cutover: dừng ghi, chờ đồng bộ xong, bật instance đích, đổi DNS.

Downtime chỉ còn cửa sổ cutover. AWS Server Migration Service (SMS) là công cụ cũ đã được thay.

### Chuyển database: AWS DMS

| Chế độ | Ý nghĩa |
|---|---|
| Full load | Chép một lần, chịu downtime |
| Full load + CDC | Chép rồi bám theo thay đổi, cutover ngắn |
| CDC only | Chỉ đồng bộ thay đổi (đã chép bằng công cụ khác) |

- **Homogeneous** (MySQL → Aurora MySQL): công cụ native (dump, replication, restore snapshot) thường đơn giản và đầy đủ hơn.
- **Heterogeneous** (Oracle → Aurora PostgreSQL): chuyển schema và code trước bằng **DMS Schema Conversion** hoặc **AWS SCT**, rồi DMS chuyển dữ liệu.
- **DMS Serverless** tự cấp capacity. DMS Fleet Advisor đã ngừng hỗ trợ từ 20/05/2026.
- Nguồn vẫn chạy trong lúc migrate. Đích có thể là S3, Kinesis, Redshift, nên DMS cũng dùng cho sao chép dữ liệu liên tục.
- DMS không chuyển hoàn chỉnh mọi đối tượng (index phụ, trigger, sequence, user). Phải kiểm và bật data validation.

```mermaid
sequenceDiagram
    participant S as Database nguồn
    participant D as DMS
    participant T as Database đích
    D->>S: Full load
    D->>T: Ghi dữ liệu
    S-->>D: Thay đổi mới qua log
    D->>T: Áp dụng CDC
    Note over S,T: Lag gần 0 thì dừng ghi và cutover
```

### Chuyển file và object

| Công cụ | Dùng khi |
|---|---|
| AWS DataSync | Chuyển hoặc đồng bộ NFS, SMB, HDFS, object sang S3, EFS, FSx. Có lịch, kiểm toàn vẹn, giới hạn băng thông |
| AWS Transfer Family | Đối tác tiếp tục dùng SFTP, FTPS, FTP, AS2, đích là S3 hoặc EFS |
| S3 multipart, Transfer Acceleration | Upload từ ứng dụng |
| S3 Replication | Giữa các bucket S3 |
| AWS Data Transfer Terminal | Mang thiết bị tới địa điểm của AWS để upload tốc độ cao |

Giao thức FTPS ở mức máy chủ: xem [FTPS](../../../07-devops-cloud/ftps/01-ftps.md).

### Storage Gateway: lai lâu dài

| Loại | On-premises thấy | Dữ liệu nằm ở |
|---|---|---|
| S3 File Gateway | NFS, SMB | Object trong S3, cache cục bộ |
| Volume Gateway cached | iSCSI | Chính ở AWS, cache dữ liệu nóng |
| Volume Gateway stored | iSCSI | Chính tại chỗ, backup lên AWS |
| Tape Gateway | Thư viện băng ảo | S3 và lớp Glacier |

**FSx File Gateway** không nhận khách mới từ 28/10/2024.

Phân biệt: DataSync để **chuyển** dữ liệu, Storage Gateway để app tại chỗ **tiếp tục dùng** dữ liệu lưu trên AWS.

### Offline: Snow Family

- **Snowball Edge không còn nhận khách mới**. Khách hiện hữu vẫn dùng được. Snowcone và Snowmobile đã ngừng.
- Thiết kế mới: DataSync qua mạng, Data Transfer Terminal, hoặc đối tác. Edge computing: AWS Outposts.
- Đề SAA-C03 soạn trước vẫn có thể lấy Snowball làm đáp án cho "hàng trăm TB, băng thông hạn chế, thời hạn ngắn".

### Ước lượng thời gian truyền

`thời gian (giây) = dung lượng (bit) / (băng thông (bit/s) × hiệu suất)`

Giả sử dùng được 80% đường truyền:

| Dung lượng | 100 Mbps | 1 Gbps | 10 Gbps |
|---|---|---|---|
| 1 TB | 1,2 ngày | 2,8 giờ | 17 phút |
| 100 TB | 116 ngày | 11,6 ngày | 1,2 ngày |
| 500 TB | 579 ngày | 58 ngày | 5,8 ngày |

Luôn đối chiếu với **thời hạn** và phần băng thông công việc hằng ngày đang dùng.

### Kết nối mạng

| | Site-to-Site VPN | Direct Connect |
|---|---|---|
| Đường đi | Internet (IPsec) | Kết nối riêng |
| Thời gian dựng | Phút tới giờ | Thường nhiều tuần |
| Băng thông | 1,25 Gbps mỗi tunnel. Tunnel lớn tới 5 Gbps (chỉ với Transit Gateway, Cloud WAN) | Dedicated 1, 10, 100, 400 Gbps. Hosted 50 Mbps tới 25 Gbps |
| Latency | Dao động | Ổn định |
| Mã hóa | Có | Không sẵn |

- Mỗi VPN connection có **2 tunnel** để dự phòng.
- Vượt trần một tunnel: nhiều VPN connection + **ECMP** trên **Transit Gateway** (virtual private gateway không hỗ trợ ECMP).
- **Accelerated VPN** đi vào mạng AWS từ edge gần nhất.
- Mã hóa trên Direct Connect: **MACsec** (dedicated, location hỗ trợ) hoặc chạy IPsec VPN trên DX.
- **Client VPN** cho người dùng cá nhân kết nối từ xa.

Direct Connect dùng virtual interface: private VIF (vào VPC), public VIF (endpoint công khai của AWS), transit VIF (Transit Gateway). **Direct Connect gateway** cho một kết nối tới VPC ở nhiều Region.

### Dự phòng Direct Connect

| Mức | Cấu hình | SLA |
|---|---|---|
| Maximum resiliency | Nhiều kết nối, thiết bị riêng, ở hơn một location | 99,99% |
| High resiliency | Một kết nối ở mỗi location, hai location | 99,9% |
| Tiết kiệm | DX chính, VPN dự phòng | Băng thông dự phòng thấp hơn |

AWS khuyên không dùng VPN làm dự phòng cho DX trên 1 Gbps nếu cần giữ đủ hiệu năng.

```mermaid
flowchart LR
    DC["Data center"] -->|"Direct Connect chính"| DXGW["Direct Connect gateway"]
    DC -->|"IPsec VPN dự phòng"| TGW["Transit Gateway"]
    DXGW --> TGW
    TGW --> V1["VPC app"]
    TGW --> V2["VPC data"]
    TGW --> V3["VPC shared"]
```

Nối nhiều VPC: VPC peering không bắc cầu, số lượng lớn thì dùng Transit Gateway. Dải CIDR hai bên không được trùng nếu muốn route trực tiếp.

### DNS và hạ tầng lai

- **Route 53 Resolver endpoints**: inbound cho on-premises hỏi tên trong private hosted zone; outbound kèm rule cho VPC hỏi DNS tại chỗ.
- **AWS Outposts**: hạ tầng AWS đặt tại data center của bạn (data residency, latency thấp).
- **Local Zones**: gần thành phố lớn. **Wavelength**: trong mạng nhà mạng 5G.
- Đăng nhập bằng AD sẵn có: IAM Identity Center với IdP hoặc AWS Directory Service (AD Connector, Managed Microsoft AD).

## Trade-offs

| Lựa chọn | Được | Mất |
|---|---|---|
| Rehost | Nhanh, ít rủi ro | Chưa tận dụng cloud |
| CDC | Downtime ngắn | Phức tạp, phải theo dõi lag |
| Direct Connect | Ổn định | Lâu, đắt, một kết nối là single point of failure |
| VPN | Nhanh, rẻ | Phụ thuộc internet |

## Lỗi thường gặp

❌ Một Direct Connect duy nhất cho hệ thống quan trọng.
✅ Thêm kết nối ở location khác hoặc VPN dự phòng.

❌ Nghĩ Direct Connect đã mã hóa.
✅ Thêm MACsec, VPN trên DX, và TLS ở ứng dụng.

❌ Cutover database mà không đối chiếu dữ liệu và không có đường lui.
✅ Data validation, diễn tập, kế hoạch rollback.

❌ CIDR của VPC trùng on-premises.
✅ Lập kế hoạch địa chỉ trước. Xem [networking](../../../07-devops-cloud/networking/01-networking.md).

## Exam focus

### Must know for exam

- DMS cho database, CDC để giảm downtime, SCT hoặc Schema Conversion khi khác engine.
- MGN cho lift and shift server.
- DataSync chuyển file, Storage Gateway cho truy cập lai, Transfer Family cho SFTP.
- Cần nhanh: VPN. Cần ổn định, băng thông lớn lâu dài: Direct Connect.
- Snowball vẫn có thể xuất hiện trong đề cho dữ liệu cực lớn, mạng yếu.

### Important

- Transit Gateway cho nhiều VPC và nhiều VPN.
- VPN dự phòng cho Direct Connect.
- Phân biệt các loại Storage Gateway.

### Nice to know

- 7 Rs đầy đủ, AWS Transform.
- AWS Interconnect cho kết nối liên cloud.

> Cần verify lại theo AWS official docs mới nhất: nhiều dịch vụ migration đổi tên hoặc ngừng nhận khách.

### Decision framework

1. Chuyển gì: server, database, file hay cả cụm?
2. Bao nhiêu dữ liệu, băng thông, thời hạn, downtime cho phép?
3. Chuyển một lần hay chạy lai lâu dài?
4. Cần kết nối trong bao lâu, độ tin cậy thế nào?

## Common traps

### Trap: kết nối là công cụ migration

Direct Connect chỉ là đường truyền.

### Trap: DMS chỉ cùng engine

DMS chuyển dữ liệu giữa các engine khác nhau. Phần schema và stored procedure cần công cụ chuyển đổi và sửa tay.

### Trap: DX có ngay

Đề yêu cầu "trong tuần này" thì DX không phù hợp.

## Mini scenario

**Tình huống:** Cần kết nối on-premises với VPC trong vài ngày, lưu lượng vừa phải.
**Đáp án đúng:** Site-to-Site VPN.
**Vì sao:** Dựng nhanh, có mã hóa.

**Tình huống:** Chuyển Oracle 2 TB sang Aurora PostgreSQL, downtime tối thiểu.
**Đáp án đúng:** Schema Conversion chuyển schema, DMS full load + CDC, cutover khi lag gần 0.
**Vì sao:** Heterogeneous và cần giữ nguồn chạy.

**Tình huống:** Ứng dụng tại chỗ ghi file qua SMB, muốn lưu lên S3 mà không sửa app.
**Đáp án đúng:** S3 File Gateway.
**Vì sao:** Giữ giao thức file, dữ liệu thành object.

**Tình huống:** Đồng bộ 50 TB NFS sang EFS hằng đêm trong giai đoạn chuyển tiếp qua Direct Connect.
**Đáp án đúng:** DataSync có lịch.
**Vì sao:** Chuyển tăng dần, kiểm toàn vẹn, không phải tự viết script.

## Câu hỏi phỏng vấn

> [!question]- Migrate database gần như không downtime thế nào?
> Chuyển schema, full load, bật CDC, theo dõi lag, đối chiếu dữ liệu, chuyển đọc trước nếu được, dừng ghi trong cửa sổ ngắn, đổi connection, giữ đường lui.

> [!question]- Rehost hay refactor?
> Theo mục tiêu và thời hạn. Cần rời data center gấp thì rehost rồi tối ưu sau. Ứng dụng đang cản trở nghiệp vụ và có đội ngũ thì refactor đáng công.

> [!question]- Direct Connect có an toàn không?
> Riêng tư về đường đi nhưng không mã hóa mặc định. Cần MACsec hoặc IPsec, cộng TLS.

> [!question]- Vì sao CIDR trùng là vấn đề?
> Router không biết gói tin đi về mạng nào. Phải đánh lại địa chỉ, dùng NAT, hoặc chỉ mở từng service qua PrivateLink.

## Key takeaways

- Công cụ migration và đường mạng là hai quyết định riêng.
- MGN cho server, DMS cho database, DataSync cho file, Storage Gateway cho lai.
- Tính thời gian truyền trước khi chọn online hay offline.
- VPN nhanh, DX ổn định, cần dự phòng và mã hóa.
- Kiểm trạng thái dịch vụ trước khi đề xuất.

## Checklist tự ôn

- [ ] Tôi kể được 7 Rs và ví dụ.
- [ ] Tôi phân biệt được DataSync, Storage Gateway, Transfer Family.
- [ ] Tôi ước lượng được thời gian truyền dữ liệu.
- [ ] Tôi thiết kế được DX có dự phòng.
- [ ] Tôi biết dịch vụ nào đã ngừng nhận khách mới.

## Tham khảo

- [Migration strategies (7 Rs)](https://docs.aws.amazon.com/prescriptive-guidance/latest/large-migration-guide/migration-strategies.html)
- [AWS Transform MGN rename](https://aws.amazon.com/about-aws/whats-new/2026/06/aws-transform-mgn-rebrand/)
- [AWS DMS user guide](https://docs.aws.amazon.com/dms/latest/userguide/Welcome.html)
- [AWS DataSync](https://docs.aws.amazon.com/datasync/latest/userguide/what-is-datasync.html)
- [Snowball Edge availability change](https://docs.aws.amazon.com/snowball/latest/developer-guide/snowball-edge-availability-change.html)
- [Site-to-Site VPN tunnel options](https://docs.aws.amazon.com/vpn/latest/s2svpn/VPNTunnels.html)
- [Direct Connect Resiliency Toolkit](https://docs.aws.amazon.com/directconnect/latest/UserGuide/resiliency_toolkit.html)

## Xem tiếp / Liên kết liên quan

- **Bài trước:** [07-disaster-recovery.md](./07-disaster-recovery.md) · **Bài sau:** [04-comparison-guides](../04-comparison-guides/README.md)
- [VPC](../02-core-services/06-vpc.md)
- [Cheatsheet network](../07-cheatsheets/06-network-cheatsheet.md)
