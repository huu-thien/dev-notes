// Chặng high availability, disaster recovery và giám sát của SAA-C03. Tra từ docs.aws.amazon.com ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'resilience',
  title: 'High availability, disaster recovery và giám sát',
  summary: 'Đi từ chịu lỗi trong một Region tới khôi phục ở Region thứ hai theo RPO, RTO, rồi giữ cho hệ thống quan sát được và kiểm chứng được.',
  nodes: [
    { id: 'region-a', kind: 'region', label: 'Region chính', at: [-4.5, 1], size: [10, 16], info: 'Nơi đang phục vụ người dùng.' },
    { id: 'region-b', kind: 'region', label: 'Region DR', at: [5.5, 1], size: [8.5, 16], info: 'Region dự phòng, tách biệt hoàn toàn với Region chính.' },
    { id: 'az-a', kind: 'az', label: 'AZ a', at: [-7, 1], size: [4, 10], info: 'Một hoặc nhiều data center với nguồn điện và mạng độc lập.' },
    { id: 'az-b', kind: 'az', label: 'AZ b', at: [-2.3, 1], size: [4, 10], info: 'AZ thứ hai, đủ xa để không cùng chịu một sự cố.' },
    { id: 'user', kind: 'user', label: 'Người dùng', at: [-3, -9.2], info: 'Chỉ quan tâm ứng dụng có trả lời hay không.' },
    { id: 'r53', kind: 'edge', label: 'Route 53', at: [0, -8.8], info: 'DNS toàn cầu, có health check và failover routing.' },
    { id: 'alb-a', kind: 'alb', label: 'ALB chính', at: [-4.65, -5.5], info: 'Load balancer trải hai AZ của Region chính.' },
    { id: 'ec2-a', kind: 'ec2', label: 'App AZ a', at: [-7, -1.8], info: 'Instance của Auto Scaling group.' },
    { id: 'ec2-b', kind: 'ec2', label: 'App AZ b', at: [-2.3, -1.8], info: 'Instance ở AZ b.' },
    { id: 'db-a', kind: 'db', label: 'DB primary', at: [-7, 3], info: 'Database nhận ghi.' },
    { id: 'db-b', kind: 'db', label: 'DB standby', at: [-2.3, 3], info: 'Standby Multi-AZ, replicate đồng bộ.' },
    { id: 'vault', kind: 'volume', label: 'Backup vault', at: [-7, 7.5], info: 'Nơi AWS Backup cất recovery point.' },
    { id: 'vault-b', kind: 'volume', label: 'Vault bản sao', at: [3.3, 7.5], info: 'Bản copy ở Region khác (nên ở account khác).' },
    { id: 'db-dr', kind: 'db', label: 'DB replica DR', at: [3.3, 3], info: 'Bản sao bất đồng bộ từ Region chính.' },
    { id: 'alb-b', kind: 'alb', label: 'ALB DR', at: [5.5, -5.2], info: 'Điểm vào ở Region dự phòng.' },
    { id: 'ec2-dr', kind: 'ec2', label: 'App DR', at: [3.3, -1.8], info: 'Máy ứng dụng ở Region dự phòng.' },
    { id: 'asg-dr', kind: 'service', label: 'Auto Scaling DR', at: [7.5, -1.8], info: 'Tăng desired để đưa Region DR lên đủ công suất.' },
    { id: 'drs', kind: 'service', label: 'Elastic DR', at: [7.5, 0.8], info: 'AWS Elastic Disaster Recovery: replicate block-level máy chủ về vùng staging.' },
    { id: 'onprem', kind: 'onprem', label: 'Server on-prem', at: [5.5, -9.2], info: 'Máy chủ ngoài AWS cần có chỗ khôi phục.' },
    { id: 'arc', kind: 'route', label: 'ARC routing', at: [2.8, -8.8], info: 'Amazon Application Recovery Controller: công tắc failover chủ động.' },
    { id: 'cfn', kind: 'files', label: 'CloudFormation', at: [7.5, 3.3], info: 'Hạ tầng viết thành template để dựng lại y hệt.' },
    { id: 'quota', kind: 'guard', label: 'Service Quotas', at: [7.5, 7], info: 'Giới hạn theo account và Region.' },
    { id: 'cw', kind: 'monitor', label: 'CloudWatch', at: [-4.65, 7.5], info: 'Metric, log, alarm, dashboard.' },
    { id: 'xray', kind: 'monitor', label: 'X-Ray', at: [-2.3, 7.5], info: 'Trace request đi qua các service.' },
    { id: 'health', kind: 'monitor', label: 'Health Dashboard', at: [-6.3, -8.8], info: 'Sự kiện của AWS ảnh hưởng tới account và resource của bạn.' },
    { id: 'dev', kind: 'user', label: 'Đội phát triển', at: [-8.8, -8.8], info: 'Người vận hành và triển khai hệ thống.' },
    { id: 'amg', kind: 'monitor', label: 'Managed Grafana', at: [-4.65, 2.8], info: 'Dashboard Grafana được quản lý, đọc từ nhiều nguồn.' },
    { id: 'amp', kind: 'monitor', label: 'Managed Prometheus', at: [-4.65, 5.2], info: 'Kho metric tương thích Prometheus cho container.' },
    { id: 'catalog', kind: 'service', label: 'Service Catalog', at: [-4.65, -2.6], info: 'Danh mục sản phẩm hạ tầng đã được phê duyệt.' },
    { id: 'licman', kind: 'guard', label: 'License Manager', at: [-4.65, 0.2], info: 'Theo dõi và giới hạn việc dùng license phần mềm.' },
  ],
  lessons: [
    {
      id: 'availability',
      title: '1. Availability, fault tolerance và DR',
      body: `
## Ba khái niệm hay lẫn
| Khái niệm | Câu hỏi | Ví dụ |
|---|---|---|
| **High availability** | Lỗi xảy ra thì gián đoạn ngắn đến mức nào? | Multi-AZ, failover tự động |
| **Fault tolerance** | Lỗi xảy ra mà người dùng không thấy gì? | Đủ công suất dư sẵn, không cần chờ |
| **Disaster recovery** | Cả site hay dữ liệu mất thì dựng lại thế nào? | Backup, Region thứ hai |

HA không thay được backup: replicate đồng bộ chép cả lệnh xoá nhầm.

## Đo availability
| Availability | Ngừng tối đa mỗi năm |
|---|---|
| 99% | khoảng 3,65 ngày |
| 99,9% | khoảng 8,8 giờ |
| 99,95% | khoảng 4,4 giờ |
| 99,99% | khoảng 53 phút |

## Ghép nối tiếp và song song
- **Nối tiếp** (cần tất cả): nhân lại. Ba thành phần 99,9% → 0,999³ ≈ **99,7%**, thấp hơn từng cái.
- **Song song** (chỉ cần một): 1 - (1 - a)². Hai máy độc lập 99% → 1 - 0,01² = **99,99%**.

Phép tính song song chỉ đúng khi lỗi **độc lập**. Hai máy cùng AZ, cùng cấu hình sai sẽ chết cùng nhau.

## Loại single point of failure
Hỏi với từng khối: nếu nó biến mất thì sao? Instance, NAT, database, hàng đợi, cả DNS và chứng chỉ.

## Phạm vi của service
| Phạm vi | Ví dụ | Bạn lo gì |
|---|---|---|
| Zonal | EC2, EBS, subnet | Tự trải nhiều AZ |
| Regional | S3, DynamoDB, SQS, ALB | AWS trải AZ; lo DR nếu cần |
| Global | IAM, Route 53, CloudFront | Hiểu phần điều khiển có thể tập trung một nơi |

## Mẹo đề thi
- "Chịu lỗi một AZ" → Multi-AZ, chưa cần Region thứ hai.
- "Chịu lỗi cả Region" → mới cần multi-Region.

## Ví dụ áp dụng
Một trang đặt vé cam kết 99,95% (khoảng 4,4 giờ ngừng mỗi năm). Kiến trúc nối tiếp ba tầng, mỗi tầng 99,9% chỉ đạt khoảng 99,7%, tức hơn một ngày. Muốn đạt cam kết phải nâng từng tầng bằng dự phòng song song, và rút bớt số thành phần bắt buộc trên đường phục vụ.

**Lưu ý về SLA:** SLA là cam kết hoàn tiền của nhà cung cấp, không phải bảo đảm hệ thống của bạn chạy. Availability thực tế do kiến trúc, cách triển khai và cách vận hành quyết định.

## Bẫy thường gặp
- Chọn multi-Region khi đề chỉ yêu cầu HA trong Region: đắt và thừa.
- Coi Multi-AZ là backup.
`,
      focus: ['alb-a', 'ec2-a', 'ec2-b', 'db-a', 'db-b'],
      adds: ['region-a', 'az-a', 'az-b', 'user', 'r53', 'alb-a', 'ec2-a', 'ec2-b', 'db-a', 'db-b'],
      flows: [
        { label: 'Đường phục vụ chuẩn', path: ['user', 'r53', 'alb-a', 'ec2-a', 'db-a'], ok: true, note: 'Mọi mắt xích đều phải sống.' },
        { label: 'Đường song song qua AZ b', path: ['user', 'r53', 'alb-a', 'ec2-b', 'db-a'], ok: true, note: 'Mất một app server vẫn còn đường này.' },
      ],
    },
    {
      id: 'multi-az',
      title: '2. Chịu lỗi trong một Region',
      body: `
## Công thức quen thuộc
ALB → Auto Scaling group nhiều AZ → database Multi-AZ → trạng thái nằm ngoài máy.

| Tầng | Cơ chế |
|---|---|
| Vào | ALB/NLB ở ≥ 2 AZ |
| Tính toán | Auto Scaling thay máy hỏng |
| Database | RDS Multi-AZ, Aurora replica nhiều AZ |
| File | EFS, S3 (nhiều AZ sẵn) |
| Hàng đợi | SQS làm đệm khi tầng sau lỗi |

## Static stability
Giữ sẵn đủ công suất để khi mất AZ **không phải làm gì thêm**. Cần 6 máy: 3 AZ × 3 = 9 máy. Cách này không phụ thuộc việc launch máy đúng lúc sự cố.

## Data plane và control plane
**Data plane** làm việc phục vụ (chạy instance, trả DNS). **Control plane** tạo và sửa resource (launch, đổi record). Data plane thường bền hơn. Kế hoạch failover càng ít gọi control plane càng tốt.

## Zonal shift
Khi một AZ "ốm" nhưng chưa chết hẳn (health check vẫn qua), dùng **ARC zonal shift** để rút traffic khỏi AZ đó: hỗ trợ ALB, NLB, Auto Scaling group, EKS; đặt hạn từ 1 phút đến 3 ngày. **Zonal autoshift** để AWS tự làm, kèm các lần diễn tập hằng tuần. Cần chắc AZ còn lại đủ công suất.

## Tự phục hồi
- EC2 automatic recovery cho một máy.
- Auto Scaling min = max = 1 cho ứng dụng đơn không sửa được.
- Route 53 health check và failover record.

## Retry đúng cách
Gọi lại với **exponential backoff và jitter**, giới hạn số lần, thao tác phải **idempotent**. Retry dồn dập biến lỗi nhỏ thành sập dây chuyền.

## Mẹo đề thi
- "Lỗi một AZ, không cần thao tác tay, không sụt hiệu năng" → dư công suất sẵn ở nhiều AZ.
- "Một AZ suy giảm một phần, cần né nhanh" → zonal shift.

## Suy giảm có kiểm soát
Không phải lỗi nào cũng phải làm sập cả trang. Khi dịch vụ gợi ý sản phẩm hỏng, vẫn cho đặt hàng và ẩn khối gợi ý. Đặt timeout ngắn cho lệnh gọi phụ, dùng circuit breaker để ngừng gọi nơi đang lỗi, và đưa việc không cần làm ngay vào queue.

## Bẫy thường gặp
- Kế hoạch failover cần tạo hàng loạt resource đúng lúc sự cố.
- Quên single point of failure "phụ": một NAT, một bastion, một cache node.
`,
      focus: ['az-a', 'az-b', 'ec2-a', 'ec2-b', 'db-a', 'db-b'],
      adds: [],
      flows: [
        { label: 'Replicate đồng bộ sang standby', path: ['db-a', 'db-b'], ok: true, note: 'Ghi chỉ xong khi cả hai đã có.' },
        { label: 'App đọc thẳng standby', path: ['ec2-b', 'db-b'], ok: false, note: 'Standby của Multi-AZ DB instance không nhận kết nối.' },
      ],
    },
    {
      id: 'rpo-rto',
      title: '3. RPO, RTO và bốn chiến lược DR',
      body: `
## Hai con số
- **RPO** (Recovery Point Objective): chấp nhận mất tối đa **bao nhiêu dữ liệu**, tính bằng thời gian. Quyết định tần suất backup hoặc kiểu replicate.
- **RTO** (Recovery Time Objective): chấp nhận ngừng **bao lâu**. Quyết định mức độ chuẩn bị sẵn.

Sự cố lúc 14:00, backup cuối lúc 12:00, chạy lại được lúc 17:00: mất **2 giờ** dữ liệu, ngừng **3 giờ**.

## Bốn chiến lược, từ rẻ tới đắt
| Chiến lược | Ở Region DR có gì | RPO/RTO điển hình |
|---|---|---|
| **Backup and restore** | Chỉ bản backup | Hàng giờ |
| **Pilot light** | Dữ liệu replicate liên tục, app **tắt hoặc chưa dựng** | Hàng chục phút |
| **Warm standby** | Bản thu nhỏ **đang chạy** | Vài phút |
| **Multi-site active/active** | Đầy đủ, đang nhận traffic | Gần 0 |

Mức RPO/RTO trong bảng là cỡ độ lớn để so sánh, không phải cam kết.

## Phân biệt pilot light và warm standby
Pilot light **không xử lý được request** nếu chưa bật thêm gì. Warm standby **phục vụ được ngay** ở công suất thấp, chỉ cần scale lên.

## Hot standby
Đủ công suất như Region chính nhưng không nhận traffic (active/passive). Không phụ thuộc Auto Scaling lúc failover.

## Chọn thế nào
Bắt đầu từ yêu cầu kinh doanh: mỗi giờ ngừng thiệt hại bao nhiêu? Chọn phương án **rẻ nhất** còn đạt RPO và RTO.

| Yêu cầu | Chọn |
|---|---|
| RPO 24h, RTO 1 ngày, rẻ nhất | Backup and restore |
| RPO vài phút, RTO khoảng nửa giờ, chi phí thấp | Pilot light |
| RTO vài phút | Warm standby |
| Gần như không ngừng, chấp nhận đắt | Active/active |

## Mẹo đề thi
Đọc kỹ cả hai số và cụm "most cost-effective". Đáp án đắt hơn mức cần là sai.

## RPO và RTO trong câu hỏi
Đề thường cho dưới dạng câu chữ: "không được mất giao dịch quá 5 phút" là RPO 5 phút; "phải hoạt động lại trong 1 giờ" là RTO 1 giờ. Ghi ra hai con số trước khi đọc đáp án. Cũng phân biệt sự cố hạ tầng với hỏng dữ liệu: cái sau luôn cần bản backup theo thời điểm, dù bạn đang chạy chiến lược đắt cỡ nào.

## Bẫy thường gặp
- Nhầm RPO (dữ liệu) với RTO (thời gian ngừng).
- Kế hoạch DR chưa bao giờ diễn tập nên RTO chỉ là phỏng đoán.
`,
      focus: ['region-a', 'region-b'],
      adds: ['region-b'],
      flows: [{ label: 'Dữ liệu đi sang Region DR', path: ['db-a', 'region-b'], ok: true, note: 'Đi nhanh cỡ nào quyết định RPO; ở đó có sẵn gì quyết định RTO.' }],
    },
    {
      id: 'backup',
      title: '4. Backup and restore',
      body: `
## AWS Backup
Quản lý tập trung bằng **backup plan** (lịch, thời hạn giữ) áp cho resource theo **tag**: EC2, EBS, RDS, Aurora, DynamoDB, EFS, FSx, S3, Storage Gateway và hơn nữa.

- **Copy sang Region khác** và **sang account khác** (trong AWS Organizations).
- Chuyển sang cold storage theo lifecycle (với loại hỗ trợ).
- **Backup Audit Manager** kiểm tra và báo cáo tuân thủ.

## Chống xoá: Vault Lock
| Chế độ | Ai gỡ được |
|---|---|
| Governance | Người có đủ quyền IAM |
| **Compliance** | **Không ai**, kể cả root và AWS, sau thời gian grace (tối thiểu 3 ngày) |

## Backup của từng service
| Service | Cơ chế |
|---|---|
| EBS | Snapshot (incremental) |
| RDS | Automated backup + point-in-time recovery, snapshot thủ công |
| DynamoDB | On-demand backup, point-in-time recovery |
| S3 | Versioning, replication |

## Replication không phải backup
Lỗi ghi sai hay ransomware được chép sang bản sao gần như tức thì. Cần thêm **bản theo thời điểm** (snapshot, PITR, versioning).

## Khôi phục cần gì ngoài dữ liệu
AMI, template hạ tầng, cấu hình, secret và KMS key ở Region đích. Bản backup chỉ có giá trị khi **đã thử restore**.

## Ví dụ số
Backup mỗi 24 giờ → RPO xấu nhất gần 24 giờ. Yêu cầu RPO 1 giờ thì lịch ngày là không đạt; tăng tần suất hoặc dùng continuous backup/PITR.

## Mẹo đề thi
- "Quản lý backup nhiều service, nhiều account, một chỗ" → AWS Backup.
- "Không ai được xoá backup trước 7 năm" → Vault Lock compliance mode.
- "Phòng account bị xâm nhập" → copy sang account khác.

## Restore là phần của RTO
Restore tạo ra resource **mới**: database mới có endpoint mới, volume mới phải gắn lại. Thời gian chép dữ liệu, đổi cấu hình và kiểm tra đều tính vào RTO. AWS Backup có restore testing để tự động thử khôi phục định kỳ và cho biết bản backup có dùng được không.

**Lịch giữ nhiều tầng:** ví dụ giữ bản hằng ngày 35 ngày, bản hằng tháng 1 năm. Lỗi dữ liệu phát hiện muộn sau ba tuần vẫn còn bản sạch để quay về, trong khi chỉ giữ 7 ngày thì không.

## Bẫy thường gặp
- Giữ backup cùng account, cùng Region với dữ liệu.
- Dùng KMS key mà Region hoặc account đích không dùng được.
`,
      focus: ['vault', 'vault-b', 'db-a'],
      adds: ['vault', 'vault-b'],
      flows: [
        { label: 'Backup theo lịch rồi copy', path: ['db-a', 'vault', 'vault-b'], ok: true, note: 'Một bản tại chỗ để restore nhanh, một bản xa để phòng thảm hoạ.' },
        { label: 'Kẻ xâm nhập xoá vault đã khoá', path: ['ec2-a', 'vault'], ok: false, note: 'Vault Lock compliance từ chối xoá trước hạn.' },
      ],
    },
    {
      id: 'pilot-warm',
      title: '5. Pilot light và warm standby',
      body: `
## Phần chung
Dữ liệu chảy **liên tục** sang Region DR, bất đồng bộ:

| Dữ liệu | Công cụ |
|---|---|
| Aurora | **Aurora Global Database**: độ trễ thường dưới 1 giây, RTO cỡ phút (AWS quảng bá promote dưới 1 phút) |
| RDS | Cross-Region read replica (promote mất vài phút, có reboot) |
| DynamoDB | Global tables |
| S3 | Cross-Region Replication (RTC nếu cần cam kết thời gian) |
| ElastiCache | Global Datastore |

Vẫn giữ backup theo thời điểm để chống hỏng dữ liệu.

## Pilot light
Lõi (dữ liệu) luôn bật; máy ứng dụng **tắt hoặc chưa tạo**, AMI và template sẵn sàng. Failover: promote database, dựng hoặc bật app, scale, chuyển traffic.

## Warm standby
Toàn bộ stack **đang chạy** nhưng nhỏ. Failover: promote database, tăng desired, chuyển traffic.

## Đánh đổi của Auto Scaling
Scale lên lúc thảm hoạ là gọi **control plane**. Rẻ hơn nhưng thêm một phụ thuộc. Cần chắc hơn thì chạy sẵn đủ (hot standby).

## Ví dụ chi phí
Region chính 20 máy, giả định 0,10 USD/giờ, 730 giờ:

| Chiến lược | Máy chạy ở DR | Compute DR/tháng |
|---|---|---|
| Pilot light | 0 | 0 USD (vẫn trả database, lưu trữ) |
| Warm standby | 4 | 292 USD |
| Hot standby | 20 | 1.460 USD |

## Đừng quên quota
Region DR có quota mặc định riêng. Muốn scale lên 20 máy lúc failover thì quota phải được nâng **từ trước**.

## Mẹo đề thi
- "Database sẵn, server chỉ dựng khi cần" → pilot light.
- "Bản thu nhỏ luôn chạy" → warm standby.
- "RPO khoảng 1 giây cho database quan hệ liên Region" → Aurora Global Database.

## Trình tự failover
1. Xác nhận sự cố và quyết định failover.
2. Promote database ở Region DR.
3. Bật hoặc scale tầng ứng dụng.
4. Kiểm tra sức khoẻ.
5. Chuyển traffic.

Viết thành runbook và tự động hoá từng bước. Đừng quên đường **failback** khi Region chính hồi phục.

**Chọn giữa hai:** hỏi xem RTO có đủ thời gian cho việc dựng máy, khởi động ứng dụng và làm nóng cache không. Nếu riêng ba việc đó đã lâu hơn RTO thì pilot light không đạt, phải lên warm standby.

## Bẫy thường gặp
- Triển khai code cho Region chính mà quên Region DR.
- Read replica cùng Region không giúp gì khi mất Region.
`,
      focus: ['db-dr', 'ec2-dr', 'asg-dr', 'alb-b'],
      adds: ['db-dr', 'alb-b', 'ec2-dr', 'asg-dr'],
      flows: [
        { label: 'Replicate liên tục', path: ['db-a', 'db-dr'], ok: true, note: 'Bất đồng bộ nên RPO nhỏ nhưng khác 0.' },
        { label: 'Failover: scale lên rồi nhận tải', path: ['asg-dr', 'ec2-dr', 'db-dr'], ok: true, note: 'Sau khi promote replica.' },
        { label: 'Ghi vào replica chưa promote', path: ['ec2-dr', 'db-dr'], ok: false, note: 'Replica chỉ đọc cho tới khi được promote.' },
      ],
    },
    {
      id: 'active-active',
      title: '6. Active/active và chuyển traffic',
      body: `
## Multi-site active/active
Cả hai Region cùng phục vụ. Không có "failover" theo nghĩa bật hệ thống, chỉ là **ngừng gửi traffic** tới Region hỏng. Đắt và phức tạp nhất.

## Xử lý ghi
| Chiến lược | Cách làm | Ví dụ |
|---|---|---|
| Write global | Mọi lệnh ghi về một Region | Aurora Global Database (có write forwarding) |
| Write local | Ghi ở Region gần nhất | DynamoDB global tables (mặc định last writer wins) |
| Write partitioned | Chia theo khoá (ví dụ user ID) | Tránh xung đột |

## Công cụ chuyển traffic
| Công cụ | Đặc điểm |
|---|---|
| **Route 53** failover/latency/weighted + health check | DNS; client có thể giữ cache theo TTL |
| **Global Accelerator** | IP anycast tĩnh, chuyển nhanh, không vướng cache DNS |
| **CloudFront** origin failover | Theo từng request HTTP |
| **ARC routing control** | Công tắc bật tắt chủ động, chạy trên cụm trải 5 Region |
| **ARC Region switch** | Điều phối chuyển cả stack sang Region khác theo kế hoạch |

ARC readiness check đã **ngừng nhận khách mới**.

## Tự động hay bấm nút
Failover tự động nhanh nhưng báo động giả gây mất dữ liệu và gián đoạn không cần thiết. Nhiều hệ thống chọn **con người quyết định, máy thực hiện**.

## Ưu tiên data plane
Đổi weight của Route 53 hay traffic dial của Global Accelerator lúc sự cố là thao tác **control plane**. Health check và ARC routing control bền hơn.

## Ví dụ số
TTL 60 giây, health check mỗi 30 giây, cần 3 lần fail: phát hiện khoảng 90 giây, cộng cache DNS tới 60 giây. RTO thực tế của riêng phần DNS cỡ **2-3 phút**.

## Mẹo đề thi
- "IP tĩnh, failover nhanh giữa Region, giao thức TCP/UDP" → Global Accelerator.
- "Ghi được ở nhiều Region, NoSQL" → DynamoDB global tables.

## Xung đột dữ liệu
Hai Region cùng sửa một bản ghi trong vài trăm mili giây thì phải có luật phân xử. Last writer wins đơn giản nhưng có thể làm mất một lần cập nhật. Với số dư tài khoản hay tồn kho, thường chọn write global hoặc chia khoá theo vùng để mỗi bản ghi chỉ có một nơi ghi.

## Bẫy thường gặp
- Active/active nhưng mỗi Region chỉ đủ 50% tải: mất một bên là quá tải bên kia.
- Quên rằng active/active vẫn cần backup chống hỏng dữ liệu.
`,
      focus: ['r53', 'arc', 'alb-a', 'alb-b'],
      adds: ['arc'],
      flows: [
        { label: 'Người dùng vào Region chính', path: ['user', 'r53', 'alb-a', 'ec2-a'], ok: true, note: 'Health check đạt.' },
        { label: 'Người dùng vào Region DR', path: ['user', 'r53', 'alb-b', 'ec2-dr'], ok: true, note: 'Theo latency hoặc khi Region chính bị tắt.' },
        { label: 'ARC tắt đường vào Region chính', path: ['user', 'r53', 'arc'], ok: false, note: 'Công tắc ở trạng thái off nên Route 53 không trả bản ghi của Region chính.' },
      ],
    },
    {
      id: 'iac-drs',
      title: '7. CloudFormation và Elastic Disaster Recovery',
      body: `
## Infrastructure as Code
Không có IaC, dựng lại Region bằng tay vừa chậm vừa sai. **CloudFormation**:

| Khái niệm | Nghĩa |
|---|---|
| Template | Bản thiết kế YAML/JSON |
| Stack | Tập resource tạo từ một template, quản như một đơn vị |
| Change set | Xem trước thay đổi, kể cả resource bị **thay thế** |
| **StackSets** | Triển khai stack sang nhiều account và Region |
| Rollback | Lỗi thì quay về trạng thái tốt trước đó |

## DeletionPolicy
Mặc định xoá stack là **xoá resource**. Đặt **Retain** hoặc **Snapshot** cho dữ liệu. Riêng RDS cluster (và DB instance không thuộc cluster) mặc định là Snapshot.

## Một template nhiều môi trường
Dùng **Parameters**, **Mappings**, **Conditions** để Region DR triển khai bản nhỏ từ cùng template. AMI ID khác nhau theo Region.

## AWS Elastic Disaster Recovery (DRS)
Replicate **block-level** máy chủ (on-premises, cloud khác, hoặc EC2 ở Region khác) vào **staging area** dùng lưu trữ rẻ và compute tối thiểu. Khi cần mới launch máy đầy đủ.
- RPO cỡ **giây**, RTO cỡ **phút**.
- Diễn tập không làm gián đoạn, có failback.
- Bản chất là pilot light. Không dành cho database được quản lý như RDS.

## Ví dụ
30 server VMware on-premises, RPO vài giây, không muốn trả 30 máy chạy không. DRS đáp ứng; backup hằng đêm thì không.

## Mẹo đề thi
- "Dựng cùng hạ tầng ở nhiều Region/account" → CloudFormation StackSets.
- "DR cho máy chủ on-premises, RPO giây, chi phí thấp" → Elastic Disaster Recovery.
- "Chuyển hẳn lên AWS một lần" là việc của Application Migration Service, khác DR.

## Kiểm chứng template
Template chỉ đáng tin khi đã dựng thử ở chính Region DR. Những thứ hay làm stack fail ở Region khác: AMI ID, tên bucket phải duy nhất toàn cục, KMS key, instance type không có ở Region đó, và quota. Đưa việc dựng thử vào pipeline để lỗi lộ ra sớm thay vì lúc thảm hoạ.

**Với DRS** cần cài agent lên máy nguồn và mở đường mạng tới staging area. Theo dõi trạng thái replicate thường xuyên, vì replicate dừng âm thầm thì RPO thật sẽ xấu dần mà không ai biết.

## Bẫy thường gặp
- Sửa tay resource do stack quản lý gây **drift**, lần dựng lại sẽ khác.
- Quên DeletionPolicy trên tài nguyên chứa dữ liệu.
`,
      focus: ['cfn', 'drs', 'onprem', 'ec2-dr'],
      adds: ['cfn', 'drs', 'onprem'],
      flows: [
        { label: 'Template dựng Region DR', path: ['cfn', 'asg-dr', 'ec2-dr'], ok: true, note: 'Cùng định nghĩa như Region chính, khác tham số.' },
        { label: 'DRS kéo dữ liệu từ on-premises', path: ['onprem', 'drs', 'ec2-dr'], ok: true, note: 'Chỉ launch máy đầy đủ khi drill hoặc recovery.' },
      ],
    },
    {
      id: 'quotas',
      title: '8. Service quota và throttling',
      body: `
## Quota là gì
Giới hạn trên số resource hoặc số lệnh gọi, theo **account** và thường theo **Region**. Có quota nâng được, có quota cứng.

## Service Quotas
- Xem giá trị mặc định và đang áp dụng, mức sử dụng.
- Gửi yêu cầu tăng (có thể được duyệt một phần hoặc từ chối, mất thời gian).
- **Automatic Management** báo trước khi sắp chạm trần.
- Kết hợp CloudWatch alarm để cảnh báo theo tỉ lệ dùng.

## Vì sao liên quan tới DR
Region DR ít dùng nên quota vẫn ở mức mặc định. Lúc failover scale từ 4 lên 50 máy thì đụng trần. Phải nâng quota **trước**, và có thể giữ chỗ máy bằng Capacity Reservation nếu cần chắc capacity. Quota **không** đảm bảo capacity.

## Ví dụ số
Mỗi máy 8 vCPU, cần 50 máy = **400 vCPU**. Quota EC2 On-Demand tính theo vCPU; nếu Region DR chỉ có 128 vCPU thì chỉ chạy được 16 máy.

## Throttling
Gọi API quá nhanh sẽ bị từ chối (429, ThrottlingException).

| Cách xử lý | Tác dụng |
|---|---|
| Exponential backoff + jitter | Giãn lần gọi lại |
| Đệm bằng SQS | Hấp thụ đỉnh, xử lý theo nhịp |
| Cache | Bớt lệnh gọi |
| Throttle ở cửa vào (API Gateway) | Bảo vệ tầng sau |

## Nhiều account
Chia tải theo account giúp tách quota và thu hẹp vùng ảnh hưởng. AWS Organizations và quota request template giúp đặt quota cho account mới.

## Mẹo đề thi
- "Failover thất bại vì không launch được instance, mã báo vượt giới hạn" → nâng quota ở Region DR từ trước.
- "Được cảnh báo trước khi chạm giới hạn" → Service Quotas + CloudWatch alarm.

## Cell và phạm vi ảnh hưởng
Chia hệ thống thành nhiều bản độc lập (theo account hoặc theo nhóm khách hàng) thì một đợt tải bất thường hay một lỗi cấu hình chỉ làm hỏng một phần. Quota riêng theo account cũng ngăn môi trường test ăn hết capacity của production. Đề thi thường diễn đạt bằng "isolate workloads" và gợi ý nhiều account.

**Đưa quota vào checklist DR:** vCPU EC2, số Elastic IP, số load balancer, giới hạn gọi API của các service tham gia failover. Rà lại mỗi khi Region chính tăng quy mô, vì Region DR phải theo kịp.

## Bẫy thường gặp
- Nghĩ quota đã nâng ở Region này tự áp cho Region khác.
- Retry ngay lập tức, không giới hạn, làm throttling nặng thêm.
`,
      focus: ['quota', 'asg-dr', 'ec2-dr'],
      adds: ['quota'],
      flows: [
        { label: 'Quota đã nâng: scale được', path: ['asg-dr', 'quota', 'ec2-dr'], ok: true, note: 'Số vCPU còn trong giới hạn.' },
        { label: 'Vượt quota: launch bị từ chối', path: ['asg-dr', 'quota'], ok: false, note: 'Auto Scaling ghi lỗi activity, desired không đạt.' },
      ],
    },
    {
      id: 'observability',
      title: '9. Giám sát và kiểm chứng',
      body: `
## CloudWatch
| Thành phần | Dùng để |
|---|---|
| Metric | Chuỗi số theo thời gian |
| Alarm | OK, ALARM, INSUFFICIENT_DATA; gọi SNS, Auto Scaling, hành động EC2 |
| **Composite alarm** | Ghép nhiều alarm bằng AND/OR/NOT để bớt báo ồn |
| Logs, Logs Insights | Lưu và truy vấn log |
| CloudWatch agent | Memory, disk, log từ trong hệ điều hành |
| Synthetics | Kịch bản giả lập người dùng |

EC2 gửi metric mỗi **5 phút**, detailed monitoring **1 phút**; custom metric tới **1 giây**. Giữ dữ liệu: điểm 1 phút 15 ngày, 5 phút 63 ngày, 1 giờ 15 tháng.

Nên báo động theo **triệu chứng người dùng thấy** (tỉ lệ 5xx, p99 latency), không chỉ CPU.

## X-Ray
Trace một request qua các service, vẽ **trace map** để tìm chỗ chậm hoặc lỗi. X-Ray SDK và daemon đã vào **maintenance mode** từ 25/02/2026; instrument mới nên dùng **OpenTelemetry**.

## Đừng nhầm
| Câu hỏi | Công cụ |
|---|---|
| Chậm ở đâu trong chuỗi gọi? | X-Ray |
| CPU, lỗi, ngưỡng? | CloudWatch |
| **Ai** đã gọi API xoá resource? | CloudTrail |
| Cấu hình đổi thế nào, có tuân thủ? | AWS Config |
| AWS đang có sự cố gì ảnh hưởng tôi? | AWS Health |

## Kiểm chứng khả năng chịu lỗi
- **AWS Fault Injection Service**: chủ động gây lỗi (dừng instance, mất kết nối) có **stop condition** bằng CloudWatch alarm.
- **AWS Resilience Hub**: đặt mục tiêu RTO/RPO, đánh giá ứng dụng và đề xuất cải thiện.
- Diễn tập DR định kỳ, gồm cả restore từ backup.

## Mẹo đề thi
- "Tự phản ứng khi metric vượt ngưỡng" → CloudWatch alarm + action.
- "Tìm service gây độ trễ trong microservices" → X-Ray.

## Từ tín hiệu tới hành động
CloudWatch alarm gửi SNS cho người trực, gọi Auto Scaling policy, hoặc thực hiện hành động EC2 như recover. EventBridge bắt sự kiện thay đổi trạng thái và gọi Lambda hay Systems Manager để tự sửa. Dashboard nên đặt chỉ số của hai Region cạnh nhau để người trực quyết định failover dựa trên số liệu.

**Giám sát cho DR:** đặt alarm cho độ trễ replication, job backup thất bại và health check của Region dự phòng. Không ai nhìn Region DR thì nó hỏng từ lúc nào cũng không biết.

## Bẫy thường gặp
- Chờ có metric memory mà không cài agent.
- Alarm nổ liên tục đến mức không ai đọc.
`,
      focus: ['cw', 'xray', 'ec2-a'],
      adds: ['cw', 'xray'],
      flows: [
        { label: 'Metric và log về CloudWatch', path: ['ec2-a', 'cw'], ok: true, note: 'Alarm gửi thông báo hoặc hành động.' },
        { label: 'Trace request', path: ['ec2-b', 'xray'], ok: true, note: 'Thấy thời gian từng chặng gọi xuống.' },
      ],
    },
    {
      id: 'health-grafana',
      title: '10. AWS Health, Prometheus và Grafana',
      body: `

## AWS Health Dashboard
CloudWatch cho biết **ứng dụng của bạn** ra sao. **AWS Health** cho biết **phía AWS** có gì ảnh hưởng tới bạn: sự cố đang diễn ra, bảo trì theo lịch (ví dụ instance sắp phải khởi động lại), thay đổi cần chuẩn bị.

- Dashboard có sẵn cho mọi khách hàng, không phải cấu hình, không phí.
- Sự kiện đi vào **Amazon EventBridge** (không phí): rule gọi SNS, Lambda hay Systems Manager để báo hoặc tự xử lý.
- **Organizational view** gom sự kiện của mọi account trong AWS Organizations, có thể uỷ quyền cho một account quản trị; sự kiện giữ tối đa 90 ngày.
- Gọi **AWS Health API** cần gói support từ Business trở lên (Business Support+, Enterprise, Unified Operations).

## Amazon Managed Service for Prometheus
Dịch vụ giám sát **tương thích Prometheus** cho metric container: dùng nguyên data model và **PromQL**, không phải tự vận hành máy chủ Prometheus. Tự scale, dữ liệu nhân ra **3 AZ**, giữ mặc định **150 ngày** (tối đa 1.095). Nhận metric từ Amazon EKS và Kubernetes tự quản.

## Amazon Managed Grafana
Grafana được quản lý: tạo **workspace**, vẽ dashboard cho metric, log, trace từ nhiều nguồn (CloudWatch, Managed Prometheus, OpenSearch, X-Ray, nguồn bên thứ ba). Đăng nhập qua **IAM Identity Center** hoặc **SAML**; tính tiền theo người dùng hoạt động.

Chia vai: **Prometheus lưu và truy vấn metric, Grafana hiển thị**.

## Chọn công cụ nào
| Đề mô tả | Đáp án |
|---|---|
| AWS sắp bảo trì phần cứng máy của tôi | AWS Health |
| Đã dùng PromQL trên Kubernetes, không muốn tự quản | Managed Service for Prometheus |
| Một dashboard gộp nhiều nguồn, đăng nhập SSO | Managed Grafana |
| Alarm trên metric AWS service | CloudWatch |
| Ai đã gọi API | CloudTrail |

## Ví dụ
Công ty 30 account muốn biết trước mọi đợt bảo trì: bật organizational view, rule EventBridge bắt sự kiện Health gửi SNS cho đội vận hành. Đội EKS muốn giữ dashboard Grafana cũ: chuyển metric sang Managed Prometheus và mở Managed Grafana.

## Mẹo đề thi
- "Tự động phản ứng khi AWS lên lịch bảo trì" → AWS Health + EventBridge.
- "Open-source metrics, ít vận hành" → Managed Prometheus và Managed Grafana.

## Bẫy thường gặp
- Nghĩ Grafana tự thu metric: nó đọc từ nguồn dữ liệu.
- Dùng trang trạng thái công khai để biết resource **của mình** bị ảnh hưởng.
- Poll Health API khi chỉ cần EventBridge.
`,
      focus: ['health', 'amp', 'amg', 'cw'],
      adds: ['health', 'dev', 'amg', 'amp'],
      flows: [
        { label: 'Báo bảo trì tới đội vận hành', path: ['health', 'dev'], ok: true, note: 'Qua rule EventBridge gửi SNS.' },
        { label: 'Metric Prometheus lên dashboard', path: ['ec2-a', 'amp', 'amg'], ok: true, note: 'Kubernetes tự quản đẩy metric vào, Grafana truy vấn bằng PromQL.' },
        { label: 'Grafana đọc CloudWatch', path: ['cw', 'amg'], ok: true, note: 'CloudWatch là một data source của workspace.' },
      ],
    },
    {
      id: 'catalog-license',
      title: '11. Service Catalog và License Manager',
      body: `

## Service Catalog: tự phục vụ trong khuôn khổ
Vấn đề: developer cần tự dựng database, web stack, nhưng không nên có quyền rộng trên mọi service. **AWS Service Catalog** cho quản trị viên đăng **product** (thường là CloudFormation template, hoặc Terraform) vào **portfolio**, cấp portfolio cho user, group, role; người dùng tự launch.

| Khái niệm | Nghĩa |
|---|---|
| Product | Thứ có thể triển khai, có phiên bản |
| Portfolio | Nhóm product kèm quyền truy cập |
| Launch constraint | IAM role mà Service Catalog dùng để tạo resource |
| Template constraint | Giới hạn giá trị tham số, ví dụ instance type |

**Launch constraint** là điểm hay ra đề: end user chỉ cần quyền dùng Service Catalog, không cần quyền tạo RDS hay EC2. Portfolio chia sẻ được sang account khác và cả Organizations, bản nhập đồng bộ theo bản gốc.

## License Manager: không vượt license
Phần mềm Microsoft, Oracle, SAP, IBM tính license theo vCPU, core, socket hoặc số máy. **AWS License Manager** cho bạn khai báo luật, gắn vào **AMI**, launch template hoặc CloudFormation, rồi đếm khi instance chạy.

- **Hard limit**: chặn launch khi hết license. **Soft limit**: chỉ cảnh báo.
- Dùng được cho EC2 (cả Dedicated Hosts) và máy on-premises qua Systems Manager. Với RDS for Oracle/Db2 kiểu BYOL, nó cho theo dõi số vCPU đang dùng license.
- Gom được nhiều account qua AWS Organizations.

## Dễ nhầm
| Nhu cầu | Dùng |
|---|---|
| Developer tự launch stack đã duyệt | Service Catalog |
| Triển khai một bộ hạ tầng ra nhiều account | CloudFormation StackSets |
| Đếm, giới hạn license BYOL | License Manager |
| Phần cứng riêng để tính license theo socket/core | Dedicated Hosts (kèm License Manager) |
| Chặn hẳn hành động ở cấp account | SCP |

## Ví dụ
Có 100 license SQL Server theo vCPU. Đặt hard limit 100 vCPU trên AMI: máy m5.4xlarge (16 vCPU) thứ bảy sẽ đẩy tổng lên 112 và bị từ chối launch.

## Mẹo đề thi
- "Chuẩn hoá sản phẩm, người dùng tự phục vụ, không cấp quyền rộng" → Service Catalog + launch constraint.
- "Tránh vi phạm hợp đồng license khi scale" → License Manager hard limit.

## Bẫy thường gặp
- Tưởng License Manager cấp license hộ cho phần mềm BYOL: bạn vẫn phải mua và khai báo đúng.
- Cấp PowerUser cho developer để họ dựng theo template mẫu.
`,
      focus: ['catalog', 'licman'],
      adds: ['catalog', 'licman'],
      flows: [
        { label: 'Tự launch sản phẩm đã duyệt', path: ['dev', 'catalog', 'cfn'], ok: true, note: 'Service Catalog dùng launch role để CloudFormation tạo resource.' },
        { label: 'Sản phẩm chưa được cấp', path: ['dev', 'catalog'], ok: false, note: 'Không nằm trong portfolio được cấp nên không launch được.' },
        { label: 'Hết license: chặn launch', path: ['asg-dr', 'licman'], ok: false, note: 'Hard limit đã đạt. Nhớ tính license cho cả lúc scale ở DR.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'az-outage',
      title: 'Mất một AZ trong Region chính',
      question: 'AZ a ngừng. Có cần chuyển sang Region DR không?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'Phục vụ từ cả hai AZ', path: ['user', 'r53', 'alb-a', 'ec2-a', 'db-a'], ok: true, note: 'Primary ở AZ a.' }],
          explanation: 'Standby ở AZ b nhận bản ghi đồng bộ.',
        },
        {
          label: 'AZ a chết',
          failed: ['az-a', 'ec2-a', 'db-a'],
          flows: [{ label: 'Phục vụ từ AZ b', path: ['user', 'r53', 'alb-a', 'ec2-b', 'db-b'], ok: true, note: 'Standby được promote.' }],
          explanation: 'HA trong Region đủ xử lý. Không cần kích hoạt DR; chỉ gián đoạn ngắn trong lúc database failover.',
        },
      ],
    },
    {
      id: 'region-outage',
      title: 'Mất cả Region chính (warm standby)',
      question: 'Region chính không phục vụ được. Thứ tự việc cần làm là gì?',
      steps: [
        {
          label: 'Trước sự cố',
          failed: [],
          flows: [{ label: 'Replicate sang DR', path: ['db-a', 'db-dr'], ok: true, note: 'Bản nhỏ ở DR đang chạy.' }],
          explanation: 'Mọi thứ ở DR được dựng từ cùng template.',
        },
        {
          label: 'Region chính chết',
          failed: ['region-a', 'az-a', 'az-b', 'alb-a', 'ec2-a', 'ec2-b', 'db-a', 'db-b'],
          flows: [
            { label: 'Đường cũ không còn', path: ['user', 'r53', 'alb-a'], ok: false, note: 'Health check fail.' },
            { label: 'DR đọc được nhưng chưa ghi', path: ['ec2-dr', 'db-dr'], ok: false, note: 'Phải promote replica trước.' },
          ],
          explanation: 'Dữ liệu ghi ngay trước sự cố nhưng chưa kịp replicate là phần mất, đó là RPO thực tế.',
        },
        {
          label: 'Failover xong',
          failed: ['region-a', 'az-a', 'az-b', 'alb-a', 'ec2-a', 'ec2-b', 'db-a', 'db-b'],
          flows: [{ label: 'Người dùng vào DR', path: ['user', 'r53', 'alb-b', 'ec2-dr', 'db-dr'], ok: true, note: 'Đã promote, đã scale, DNS đã chuyển.' }],
          explanation: 'Tổng thời gian phát hiện, quyết định, promote, scale và chuyển traffic là RTO. Nhớ kế hoạch failback.',
        },
      ],
    },
    {
      id: 'data-corruption',
      title: 'Xoá nhầm dữ liệu',
      question: 'Một script xoá sạch một bảng. Multi-AZ và replica DR có cứu được không?',
      steps: [
        {
          label: 'Lệnh xoá chạy',
          failed: ['db-a', 'db-b', 'db-dr'],
          flows: [{ label: 'Đọc lại dữ liệu', path: ['ec2-a', 'db-a'], ok: false, note: 'Lệnh xoá đã được chép sang standby và replica.' }],
          explanation: 'Ba khối được đánh dấu hỏng vì cùng mất dữ liệu, dù máy vẫn chạy. Replication trung thành với cả sai lầm.',
        },
        {
          label: 'Khôi phục theo thời điểm',
          failed: [],
          flows: [{ label: 'Restore trước lúc xoá', path: ['vault', 'db-a'], ok: true, note: 'PITR/snapshot tạo database mới tại thời điểm chọn.' }],
          explanation: 'Restore tạo resource mới nên còn phải trỏ ứng dụng sang hoặc chép bảng về. Đó là phần của RTO.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'resilience-q01',
      domain: 2,
      stem: 'Yêu cầu RPO 24 giờ, RTO 24 giờ cho một hệ thống nội bộ, ưu tiên chi phí thấp nhất khi mất Region. Chọn gì?',
      options: ['Backup hằng ngày, copy sang Region khác', 'Pilot light với database replica liên tục', 'Warm standby thu nhỏ ở Region thứ hai', 'Active/active hai Region sau Route 53'],
      answer: [0],
      why: [
        'Đạt cả RPO và RTO với chi phí thấp nhất.',
        'Đạt nhưng tốn thêm database chạy liên tục.',
        'Thừa và đắt hơn yêu cầu.',
        'Đắt nhất, không cần thiết.',
      ],
    },
    {
      id: 'resilience-q02',
      domain: 2,
      stem: 'Muốn database ở Region DR luôn cập nhật, máy ứng dụng chỉ tạo khi có thảm hoạ, RTO khoảng 30 phút. Chiến lược?',
      options: ['Backup and restore bằng snapshot', 'Pilot light', 'Warm standby', 'Multi-site active/active'],
      answer: [1],
      why: [
        'Restore database làm RTO và RPO lớn hơn.',
        'Dữ liệu bật sẵn, compute chỉ dựng khi cần.',
        'Warm standby giữ ứng dụng đang chạy, trái yêu cầu.',
        'Ứng dụng luôn chạy ở cả hai nơi.',
      ],
    },
    {
      id: 'resilience-q03',
      domain: 2,
      stem: 'Database quan hệ cần RPO khoảng vài giây và khôi phục trong vài phút khi mất Region. Chọn gì?',
      options: ['RDS Multi-AZ trong Region chính', 'Snapshot RDS mỗi giờ rồi copy đi', 'Aurora Global Database hai Region', 'Read replica đặt ở AZ thứ ba'],
      answer: [2],
      why: [
        'Không chịu được mất Region.',
        'RPO tới một giờ.',
        'Replicate liên Region thường dưới 1 giây, promote nhanh.',
        'Cùng Region nên mất theo.',
      ],
    },
    {
      id: 'resilience-q04',
      domain: 1,
      stem: 'Quy định: backup phải giữ 7 năm và không ai, kể cả root, được xoá sớm. Làm gì?',
      options: ['IAM policy deny xoá cho mọi user thường', 'Vault Lock ở governance mode cho vault', 'Bật versioning trên bucket chứa snapshot', 'AWS Backup Vault Lock ở compliance mode'],
      answer: [3],
      why: [
        'Root và admin vẫn sửa được policy.',
        'Người có đủ quyền IAM gỡ được.',
        'Không ngăn được xoá và snapshot không nằm trong bucket của bạn.',
        'Sau grace time không ai gỡ được.',
      ],
    },
    {
      id: 'resilience-q05',
      domain: 2,
      stem: 'Một nhân viên chạy lệnh xoá nhầm dữ liệu trên RDS Multi-AZ. Cần đưa dữ liệu về ngay trước lúc xoá. Làm gì?',
      options: ['Point-in-time restore từ automated backup', 'Failover sang standby của cụm Multi-AZ', 'Promote read replica ở Region khác ngay', 'Reboot primary có kèm tuỳ chọn failover'],
      answer: [0],
      why: [
        'Dựng database tại thời điểm trước lệnh xoá.',
        'Standby đã nhận lệnh xoá.',
        'Replica cũng đã nhận lệnh xoá.',
        'Chỉ đổi máy phục vụ, dữ liệu vẫn mất.',
      ],
    },
    {
      id: 'resilience-q06',
      domain: 2,
      stem: 'Máy chủ on-premises cần DR lên AWS với RPO vài giây, RTO vài phút, không chạy sẵn đủ máy. Chọn gì?',
      options: ['AWS Backup chạy backup mỗi đêm khuya', 'AWS Elastic Disaster Recovery', 'DataSync đồng bộ thư mục mỗi giờ một lần', 'CloudFormation dựng lại máy trống trên AWS'],
      answer: [1],
      why: [
        'RPO tới một ngày.',
        'Replicate block-level liên tục, chỉ launch khi cần.',
        'Chỉ chép file, RPO một giờ, không dựng được máy chủ.',
        'Không mang theo dữ liệu.',
      ],
    },
    {
      id: 'resilience-q07',
      domain: 2,
      stem: 'Diễn tập failover: Auto Scaling ở Region DR không launch nổi quá 16 máy dù Region chính chạy 50. Nguyên nhân khả dĩ nhất?',
      options: ['AMI ở Region chính chưa bật mã hoá', 'Route 53 health check chưa đủ ngưỡng', 'Quota vCPU ở Region DR chưa được nâng', 'Cross-zone load balancing đang bị tắt'],
      answer: [2],
      why: [
        'Mã hoá AMI không giới hạn đúng số lượng.',
        'Health check ảnh hưởng DNS, không ảnh hưởng launch.',
        'Quota theo từng Region và mặc định thấp.',
        'Chỉ ảnh hưởng cách chia traffic.',
      ],
    },
    {
      id: 'resilience-q08',
      domain: 2,
      stem: 'Ứng dụng TCP ở hai Region cần IP tĩnh và chuyển vùng nhanh mà không bị cache DNS của client giữ lại. Chọn gì?',
      options: ['Route 53 failover record với TTL 300 giây', 'CloudFront origin group có hai origin', 'Một Elastic IP chuyển giữa hai Region', 'AWS Global Accelerator'],
      answer: [3],
      why: [
        'Client vẫn cache DNS.',
        'Origin failover dành cho HTTP.',
        'Elastic IP không chuyển được sang Region khác.',
        'IP anycast tĩnh, đổi endpoint theo health check.',
      ],
    },
    {
      id: 'resilience-q09',
      domain: 2,
      stem: 'Ứng dụng NoSQL cần đọc và ghi cục bộ tại nhiều Region. Chọn gì?',
      options: ['DynamoDB global tables', 'DynamoDB một Region có thêm DAX', 'RDS read replica ở nhiều Region', 'S3 Cross-Region Replication một chiều'],
      answer: [0],
      why: [
        'Bảng nhân ra nhiều Region, ghi được ở mỗi nơi.',
        'DAX chỉ là cache trong một Region.',
        'Replica chỉ đọc.',
        'Không phải database và chỉ một chiều.',
      ],
    },
    {
      id: 'resilience-q10',
      domain: 2,
      stem: 'Request qua nhiều microservice thỉnh thoảng chậm. Cần biết chặng nào gây ra. Dùng gì?',
      options: ['CloudTrail để xem lịch sử lệnh gọi API', 'X-Ray trace, instrument bằng OpenTelemetry', 'AWS Config để xem cấu hình đã thay đổi', 'CPUUtilization trung bình của từng nhóm'],
      answer: [1],
      why: [
        'CloudTrail ghi ai gọi API AWS, không đo thời gian trong ứng dụng.',
        'Trace cho thấy thời gian từng chặng.',
        'Config theo dõi cấu hình.',
        'Không chỉ ra request chậm ở đâu.',
      ],
    },
    {
      id: 'resilience-q11',
      domain: 2,
      stem: 'Một AZ bị suy giảm: target vẫn qua health check nhưng nhiều request lỗi. Cách né nhanh nhất cho ALB?',
      options: ['Xoá subnet của AZ đó khỏi VPC ngay', 'Chờ Auto Scaling tự thay toàn bộ máy', 'Khởi động ARC zonal shift rời AZ đó', 'Chuyển toàn bộ sang Region dự phòng'],
      answer: [2],
      why: [
        'Không xoá được subnet đang có resource và rất rủi ro.',
        'Health check đang đạt nên không thay.',
        'Một thao tác rút traffic khỏi AZ, có hạn thời gian.',
        'Quá mức cần thiết, kèm nguy cơ mất dữ liệu.',
      ],
    },
    {
      id: 'resilience-q12',
      domain: 2,
      stem: 'Cần triển khai cùng một bộ hạ tầng nền cho 20 account ở 3 Region từ một chỗ. Chọn gì?',
      options: ['Chạy CloudFormation stack thủ công từng nơi', 'CloudFormation change set cho một stack', 'AWS Backup copy cấu hình giữa các account', 'CloudFormation StackSets'],
      answer: [3],
      why: [
        '60 lần thao tác, dễ lệch.',
        'Change set chỉ xem trước thay đổi.',
        'Backup không triển khai hạ tầng.',
        'Một thao tác tạo stack ở nhiều account và Region.',
      ],
    },
    {
      id: 'resilience-q13',
      domain: 2,
      stem: 'Chọn HAI điểm làm warm standby khác pilot light.',
      options: ['Ứng dụng ở DR đang chạy ở quy mô nhỏ', 'Dữ liệu chỉ được sao lưu mỗi ngày một lần', 'DR nhận được request ngay, chỉ cần scale', 'Không cần chuẩn bị AMI hay template nào', 'Hai Region chia nhau traffic thường xuyên'],
      answer: [0, 2],
      why: [
        'Đúng: stack đầy đủ nhưng thu nhỏ luôn bật.',
        'Cả hai chiến lược đều replicate liên tục.',
        'Đúng: pilot light phải bật thêm trước.',
        'Vẫn cần để scale.',
        'Đó là active/active.',
      ],
    },
    {
      id: 'resilience-q14',
      domain: 2,
      stem: 'Chọn HAI việc giúp bảo vệ backup khỏi một account bị chiếm quyền.',
      options: ['Copy backup sang một account riêng biệt', 'Giữ mọi snapshot cùng account cho dễ tìm', 'Khoá vault bằng Vault Lock compliance', 'Tăng tần suất replicate đồng bộ Multi-AZ', 'Đặt CloudWatch alarm cho CPU database'],
      answer: [0, 2],
      why: [
        'Đúng: kẻ tấn công cần thêm quyền ở account khác.',
        'Mất account là mất cả backup.',
        'Đúng: không xoá được trước hạn.',
        'Replication chép cả thao tác phá hoại.',
        'Không bảo vệ backup.',
      ],
    },
    {
      id: 'resilience-q15',
      domain: 2,
      stem: 'Đội vận hành muốn tự động nhận thông báo khi AWS lên lịch bảo trì ảnh hưởng tới EC2 của mình. Cách ít vận hành nhất?',
      options: [
        'Rule EventBridge bắt sự kiện AWS Health rồi gửi SNS',
        'Lambda đọc trang trạng thái công khai của AWS mỗi phút',
        'CloudWatch alarm trên CPUUtilization của từng instance',
        'AWS Config rule kiểm tra cấu hình instance mỗi ngày',
      ],
      answer: [0],
      why: [
        'Đúng: AWS Health đẩy sự kiện của account vào EventBridge.',
        'Sai: phải tự viết và trang công khai không nói resource nào của bạn.',
        'Sai: CPU không báo lịch bảo trì.',
        'Sai: Config theo dõi cấu hình, không biết kế hoạch bảo trì của AWS.',
      ],
    },
    {
      id: 'resilience-q16',
      domain: 1,
      stem: 'Developer cần tự dựng stack RDS theo mẫu đã duyệt nhưng không được có quyền tạo RDS trực tiếp. Chọn gì?',
      options: [
        'Gửi CloudFormation template và cấp quyền rds:* cho developer',
        'Service Catalog product kèm launch constraint dùng IAM role',
        'CloudFormation StackSets do developer tự chạy khi cần dùng',
        'SCP cho phép rds:CreateDBInstance trong account của đội',
      ],
      answer: [1],
      why: [
        'Sai: developer có quyền tạo trực tiếp, ngoài mẫu.',
        'Đúng: resource được tạo bằng launch role, user chỉ cần quyền dùng catalog.',
        'Sai: dùng để triển khai nhiều account, không giới hạn quyền kiểu này.',
        'Sai: SCP không cấp quyền, chỉ đặt trần.',
      ],
    },
    {
      id: 'resilience-q17',
      domain: 1,
      stem: 'Công ty có số license Oracle BYOL giới hạn theo vCPU và phải chặn việc launch vượt số đó. Chọn gì?',
      options: [
        'AWS Budgets cảnh báo khi chi phí EC2 vượt ngưỡng đã đặt',
        'Service Quotas giảm quota vCPU của toàn account xuống',
        'AWS License Manager với hard limit gắn vào AMI',
        'AWS Config rule đánh dấu instance dùng AMI Oracle',
      ],
      answer: [2],
      why: [
        'Sai: theo dõi tiền, không đếm license.',
        'Sai: chặn cả workload không liên quan tới Oracle.',
        'Đúng: đếm vCPU của máy chạy từ AMI đó và chặn khi hết.',
        'Sai: phát hiện sau khi đã launch.',
      ],
    },
    {
      id: 'resilience-q18',
      domain: 2,
      stem: 'Đội chạy Kubernetes đang tự vận hành Prometheus và Grafana, muốn bỏ việc quản máy chủ nhưng giữ PromQL và dashboard. Chọn gì?',
      options: [
        'CloudWatch dashboard và viết lại mọi truy vấn metric',
        'AWS X-Ray làm nơi lưu metric và vẽ dashboard',
        'Amazon Quick đọc file metric xuất định kỳ ra S3',
        'Managed Service for Prometheus kết hợp Managed Grafana',
      ],
      answer: [3],
      why: [
        'Sai: phải bỏ PromQL và làm lại dashboard.',
        'Sai: X-Ray dành cho trace.',
        'Sai: công cụ BI, không hợp giám sát vận hành.',
        'Đúng: giữ nguyên PromQL và Grafana, AWS lo hạ tầng.',
      ],
    },
  ],
};
