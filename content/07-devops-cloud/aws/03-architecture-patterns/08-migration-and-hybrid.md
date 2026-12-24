---
title: "Migration và Hybrid: chuyển lên cloud mà không dừng việc"
status: done
---

# Migration và Hybrid: chuyển lên cloud mà không dừng việc

> [!summary]
> Hai câu hỏi tách rời: chuyển từng thứ bằng công cụ gì, và nối hai bên bằng đường nào trong lúc chuyển. Rủi ro lớn nhất không nằm ở công cụ mà ở phụ thuộc không ai biết và ở giai đoạn giữa chừng, khi nửa hệ thống ở mỗi bên. Cách dùng chi tiết từng công cụ xem [bài dịch vụ migration](../02-core-services/19-migration-transfer-backup.md).

## Mục lục

- [Giai đoạn giữa chừng mới khó](#giai-đoạn-giữa-chừng-mới-khó)
- [Chọn cách cho từng ứng dụng](#chọn-cách-cho-từng-ứng-dụng)
- [Server](#server)
- [Database](#database)
- [File và object](#file-và-object)
- [Thời gian truyền](#thời-gian-truyền)
- [Nối hai bên](#nối-hai-bên)
- [Ngày chuyển](#ngày-chuyển)
- [Cái giá](#cái-giá)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Giai đoạn giữa chừng mới khó

Ứng dụng chuyển lên AWS trước, database ở lại data center, đường truyền 15 ms. Trang danh sách chạy 80 truy vấn nối tiếp: trước đây mỗi truy vấn thêm 0,3 ms mạng, giờ thêm 15 ms, tức chậm thêm 1,2 giây. Không có gì hỏng, chỉ là không dùng được.

Vì vậy chia đợt chuyển theo **nhóm nói chuyện nhiều với nhau**, không theo loại máy hay theo phòng ban. Dữ liệu và ứng dụng dùng nó nhiều nhất phải đi cùng. Đo lưu lượng thật giữa các máy trong ít nhất một chu kỳ, có cả cuối tháng, trước khi vẽ nhóm.

```mermaid
flowchart LR
    A["Assess: kiểm kê, chi phí, phụ thuộc"] --> B["Mobilize: landing zone, mạng, bảo mật, pilot"]
    B --> C["Migrate: chuyển theo đợt, cutover"]
    C --> D["Modernize và tối ưu"]
```

Công cụ đánh giá: **AWS Transform**, **Migration Evaluator** (business case). AWS Migration Hub và Application Discovery Service không nhận khách mới từ 07/11/2025.

## Chọn cách cho từng ứng dụng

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

Phân loại nhanh bằng hai câu: có còn ai dùng không (không thì tắt), và nó có đang cản trở nghiệp vụ không (có thì đáng viết lại). Phần còn lại, thường là đa số, rehost hoặc replatform. Tỉ lệ tắt được thường cao hơn mọi người nghĩ, và đó là phần tiết kiệm chắc chắn nhất.

### Thay dần thay vì đổi một lần

Với monolith cần viết lại, đặt một lớp định tuyến (ALB hoặc API Gateway) phía trước. Chuyển từng đường dẫn sang dịch vụ mới, phần còn lại vẫn về hệ thống cũ. Mẫu này gọi là **strangler fig**. Lợi ích là mỗi bước nhỏ, đo được, và quay lại được bằng một rule. Phần khó là dữ liệu dùng chung: mỗi bảng phải có đúng một bên được ghi tại một thời điểm, bên kia đọc qua API hoặc nhận bản sao bằng CDC.

## Server

Từ 6/2026, AWS Application Migration Service mang tên **AWS Transform MGN**, API và cơ chế không đổi. Đề thi có thể dùng tên cũ.

1. Cài agent trên server nguồn.
2. Dữ liệu được sao chép liên tục ở mức block vào vùng staging trên AWS.
3. Chạy **test instance** nhiều lần, không ảnh hưởng nguồn.
4. Cutover: dừng ghi, chờ đồng bộ xong, bật instance đích, đổi DNS.

Downtime chỉ còn cửa sổ cutover. AWS Server Migration Service (SMS) là công cụ cũ đã được thay.

## Database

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

## File và object

| Công cụ | Dùng khi |
|---|---|
| AWS DataSync | Chuyển hoặc đồng bộ NFS, SMB, HDFS, object sang S3, EFS, FSx. Có lịch, kiểm toàn vẹn, giới hạn băng thông |
| AWS Transfer Family | Đối tác tiếp tục dùng SFTP, FTPS, FTP, AS2, đích là S3 hoặc EFS |
| S3 multipart, Transfer Acceleration | Upload từ ứng dụng |
| S3 Replication | Giữa các bucket S3 |
| AWS Data Transfer Terminal | Mang thiết bị tới địa điểm của AWS để upload tốc độ cao |

Giao thức FTPS ở mức máy chủ: xem [FTPS](../../../07-devops-cloud/ftps/01-ftps.md).

| Loại | On-premises thấy | Dữ liệu nằm ở |
|---|---|---|
| S3 File Gateway | NFS, SMB | Object trong S3, cache cục bộ |
| Volume Gateway cached | iSCSI | Chính ở AWS, cache dữ liệu nóng |
| Volume Gateway stored | iSCSI | Chính tại chỗ, backup lên AWS |
| Tape Gateway | Thư viện băng ảo | S3 và lớp Glacier |

**FSx File Gateway** không nhận khách mới từ 28/10/2024.

Phân biệt: DataSync để **chuyển** dữ liệu, Storage Gateway để app tại chỗ **tiếp tục dùng** dữ liệu lưu trên AWS.

## Thời gian truyền

`thời gian (giây) = dung lượng (bit) / (băng thông (bit/s) × hiệu suất)`

Giả sử dùng được 80% đường truyền:

| Dung lượng | 100 Mbps | 1 Gbps | 10 Gbps |
|---|---|---|---|
| 1 TB | 1,2 ngày | 2,8 giờ | 17 phút |
| 100 TB | 116 ngày | 11,6 ngày | 1,2 ngày |
| 500 TB | 579 ngày | 58 ngày | 5,8 ngày |

Luôn đối chiếu với **thời hạn** và phần băng thông công việc hằng ngày đang dùng.

- **Snowball Edge không còn nhận khách mới**. Khách hiện hữu vẫn dùng được. Snowcone và Snowmobile đã ngừng.
- Thiết kế mới: DataSync qua mạng, Data Transfer Terminal, hoặc đối tác. Edge computing: AWS Outposts.
- Đề SAA-C03 soạn trước vẫn có thể lấy Snowball làm đáp án cho "hàng trăm TB, băng thông hạn chế, thời hạn ngắn".

## Nối hai bên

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

Direct Connect mất nhiều tuần tới vài tháng để có, nên đặt ngay từ đầu dự án và chạy VPN trong lúc chờ. Một kết nối Direct Connect là một sợi cáp vào một thiết bị ở một toà nhà, nên AWS sẽ bảo trì nó và nó sẽ ngừng.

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

VPN dự phòng phải được thử có tải. Lỗi hay gặp là DX đứt, traffic sang VPN 1,25 Gbps trong khi bình thường dùng 4 Gbps, và mọi thứ chậm tới mức như đã chết. Cũng cần chắc rằng route qua DX được ưu tiên hơn khi cả hai cùng sống.

- **Route 53 Resolver endpoints**: inbound cho on-premises hỏi tên trong private hosted zone; outbound kèm rule cho VPC hỏi DNS tại chỗ.
- **AWS Outposts**: hạ tầng AWS đặt tại data center của bạn (data residency, latency thấp).
- **Local Zones**: gần thành phố lớn. **Wavelength**: trong mạng nhà mạng 5G.
- Đăng nhập bằng AD sẵn có: IAM Identity Center với IdP hoặc AWS Directory Service (AD Connector, Managed Microsoft AD).

## Ngày chuyển

Viết từng bước với người làm, thời gian dự kiến, và **điểm không quay lại**. Trước điểm đó, hỏng thì về hệ thống cũ. Sau điểm đó (thường là khi hệ thống mới bắt đầu nhận ghi) chỉ có thể sửa để đi tiếp, trừ khi đã dựng nhân bản ngược. Đặt mốc giờ cứng: tới 3 giờ sáng mà chưa qua bước kiểm tra thì quay về, không tranh luận.

Giữ hệ thống cũ ở trạng thái chỉ đọc vài tuần. Luôn có một báo cáo cuối tháng còn gọi vào đó.

## Cái giá

| Lựa chọn | Được | Mất |
|---|---|---|
| Rehost | Nhanh, ít rủi ro | Chưa tận dụng cloud |
| CDC | Downtime ngắn | Phức tạp, phải theo dõi lag |
| Direct Connect | Ổn định | Lâu, đắt, một kết nối là single point of failure |
| VPN | Nhanh, rẻ | Phụ thuộc internet |

## Tình huống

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

## Tham khảo

- [Migration strategies (7 Rs)](https://docs.aws.amazon.com/prescriptive-guidance/latest/large-migration-guide/migration-strategies.html)
- [AWS Transform MGN rename](https://aws.amazon.com/about-aws/whats-new/2026/06/aws-transform-mgn-rebrand/)
- [AWS DMS user guide](https://docs.aws.amazon.com/dms/latest/userguide/Welcome.html)
- [AWS DataSync](https://docs.aws.amazon.com/datasync/latest/userguide/what-is-datasync.html)
- [Snowball Edge availability change](https://docs.aws.amazon.com/snowball/latest/developer-guide/snowball-edge-availability-change.html)
- [Site-to-Site VPN tunnel options](https://docs.aws.amazon.com/vpn/latest/s2svpn/VPNTunnels.html)
- [Direct Connect Resiliency Toolkit](https://docs.aws.amazon.com/directconnect/latest/UserGuide/resiliency_toolkit.html)
