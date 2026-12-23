// Chặng tối ưu chi phí và cách làm đề của SAA-C03. Số liệu tra từ docs.aws.amazon.com và trang giá ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'cost-exam',
  title: 'Tối ưu chi phí và luyện đề',
  summary: 'Nhìn thấy tiền đi đâu, đặt cảnh báo, cắt lãng phí, mua cam kết đúng cách, rồi ôn chiến thuật cho đề 65 câu trong 130 phút.',
  nodes: [
    { id: 'acc-mgmt', kind: 'account', label: 'Management account', at: [-5, -2], size: [8, 11], info: 'Account trả tiền của AWS Organizations, nơi xem chi phí toàn tổ chức.' },
    { id: 'acc-prod', kind: 'account', label: 'Account production', at: [5, -2], size: [9, 11], info: 'Account chạy workload, sinh ra chi phí.' },
    { id: 'tags', kind: 'key', label: 'Cost allocation tag', at: [5, -6], info: 'Nhãn team, project, environment gắn trên resource.' },
    { id: 'ec2', kind: 'ec2', label: 'EC2 fleet', at: [2, -4], info: 'Thường là khoản compute lớn.' },
    { id: 'fn', kind: 'function', label: 'Lambda', at: [2, -1], info: 'Trả theo request và GB-giây.' },
    { id: 'db', kind: 'db', label: 'RDS', at: [7, -4], info: 'Database được quản lý.' },
    { id: 'vol', kind: 'volume', label: 'EBS volumes', at: [2, 2], info: 'Vẫn tính tiền khi không gắn vào instance.' },
    { id: 's3', kind: 'service', label: 'S3 buckets', at: [7, 2], info: 'Chi phí theo storage class, request và data transfer.' },
    { id: 'nat', kind: 'nat', label: 'NAT gateway', at: [7, -1], info: 'Phí giờ cộng phí mỗi GB.' },
    { id: 'ce', kind: 'monitor', label: 'Cost Explorer', at: [-7, -5], info: 'Vẽ biểu đồ, lọc, dự báo chi phí.' },
    { id: 'exports', kind: 'service', label: 'Data Exports (CUR 2)', at: [-7, -1], info: 'Dữ liệu chi phí chi tiết nhất, đổ vào S3.' },
    { id: 'athena', kind: 'monitor', label: 'Athena', at: [-3, -1], info: 'SQL trên dữ liệu chi phí.' },
    { id: 'budgets', kind: 'guard', label: 'AWS Budgets', at: [-3, -5], info: 'Ngưỡng cảnh báo và hành động.' },
    { id: 'anomaly', kind: 'monitor', label: 'Anomaly Detection', at: [-7, 2.5], info: 'Phát hiện chi tiêu bất thường bằng ML.' },
    { id: 'sns', kind: 'topic', label: 'SNS / email', at: [-3, 2.5], info: 'Kênh nhận cảnh báo.' },
    { id: 'optimizer', kind: 'monitor', label: 'Compute Optimizer', at: [4.5, 0.5], info: 'Đề xuất rightsizing và resource nhàn rỗi.' },
    { id: 'hub', kind: 'service', label: 'Cost Optimization Hub', at: [-3, 0.75], info: 'Gom đề xuất tiết kiệm của nhiều account và Region.' },
    { id: 'sp', kind: 'role', label: 'Savings Plans / RI', at: [4.5, -2.5], info: 'Cam kết 1 hoặc 3 năm đổi lấy giá thấp.' },
    { id: 'team', kind: 'user', label: 'Team FinOps', at: [-5, 6], info: 'Người đọc báo cáo và quyết định.' },
    { id: 'exam', kind: 'user', label: 'Bạn trong phòng thi', at: [1, 6], info: '65 câu, 130 phút.' },
    { id: 'answer', kind: 'route', label: 'Loại đáp án', at: [5, 6], info: 'Đọc yêu cầu, loại đáp án vi phạm, chọn đáp án tối ưu theo tiêu chí.' },
  ],
  lessons: [
    {
      id: 'cost-model',
      title: '1. Bạn trả tiền cho cái gì',
      body: `
## Ba nguồn chi phí chính
| Nguồn | Ví dụ | Cách giảm |
|---|---|---|
| Compute | EC2, Fargate, Lambda | Đúng cỡ, tắt khi không dùng, cam kết, Spot |
| Storage | S3, EBS, snapshot | Đúng class, lifecycle, xoá thừa |
| Data transfer | Ra internet, chéo AZ, chéo Region, NAT | Giữ traffic gần, endpoint, CloudFront |

Dữ liệu **vào** AWS từ internet thường miễn phí; **ra** ngoài và đi giữa AZ/Region thì tính tiền.

## Thứ hay bị quên
| Lãng phí | Triệu chứng |
|---|---|
| EBS volume không gắn | Instance đã xoá, volume còn |
| Snapshot cũ | Tích luỹ nhiều năm |
| Elastic IP, public IPv4 | Tính phí theo giờ |
| Load balancer rỗng | Không có target |
| Môi trường dev chạy đêm và cuối tuần | 24/7 nhưng dùng 50 giờ/tuần |
| CloudWatch Logs không đặt retention | Lưu mãi |

## Ví dụ tắt giờ nghỉ
10 instance dev giá 0,10 USD/giờ. Chạy 24/7 (730 giờ): 730 USD/tháng. Chỉ chạy 10 giờ × 22 ngày (220 giờ): 220 USD, giảm khoảng 70%. Dùng EventBridge Scheduler gọi StopInstances; lưu ý EBS vẫn tính tiền khi instance dừng.

## Thứ tự làm
1. **Nhìn thấy** (Cost Explorer, tag).
2. **Bỏ lãng phí**.
3. **Rightsizing**.
4. **Mô hình kiến trúc** (serverless, Graviton, lifecycle).
5. **Cam kết** (Savings Plans, RI) sau khi tải đã đúng cỡ.

Mua cam kết trước khi rightsizing là khoá chặt sự lãng phí.

## Well-Architected: Cost Optimization
Quản trị tài chính cloud, ý thức chi tiêu, chọn resource hiệu quả, khớp cung với cầu, tối ưu dần theo thời gian.

## Trước khi dựng
**AWS Pricing Calculator** ước tính chi phí một kiến trúc chưa triển khai, tiện để so hai phương án trên cùng giả định về số giờ, số GB và số request.

## Mẹo đề thi
- "Most cost-effective" vẫn phải **đáp ứng đủ yêu cầu** khác (HA, hiệu năng, thời gian phục hồi).
- "Tải thất thường, hay nhàn" → serverless, on-demand. "Tải ổn định 24/7" → cam kết.

## Bẫy thường gặp
- Chọn phương án rẻ nhất nhưng mất khả năng chịu lỗi mà đề yêu cầu.
- Quên data transfer khi so giá kiến trúc đa Region.
`,
      focus: ['ec2', 'vol', 's3', 'nat'],
      adds: ['acc-prod', 'ec2', 'fn', 'db', 'vol', 's3', 'nat'],
      flows: [
        { label: 'App tải S3 qua NAT (tốn thêm)', path: ['ec2', 'nat', 's3'], ok: true, note: 'Gateway endpoint bỏ được phí xử lý này.' },
      ],
    },
    {
      id: 'tags-accounts',
      title: '2. Cost allocation tag và Organizations',
      body: `
## Ai tiêu bao nhiêu
Hoá đơn gộp không trả lời được câu "team nào tốn nhất". Có hai công cụ: **account riêng** và **tag**.

## Cost allocation tag
| Loại | Ví dụ |
|---|---|
| AWS-generated | aws:createdBy |
| User-defined | user:Project, user:Environment |

Quy tắc phải thuộc:
- Gắn tag lên resource **chưa đủ**: phải **activate** trong Billing console.
- Chỉ **management account** (hoặc account độc lập) quản được cost allocation tag.
- Mất tới **24 giờ** để tag xuất hiện.
- Tag chỉ áp cho chi phí từ khi có tag; AWS có tính năng **backfill** để áp lại cho giai đoạn trước.

## Bắt buộc gắn tag
- **Tag policy** (Organizations): chuẩn hoá key và giá trị.
- **SCP** với điều kiện aws:RequestTag: từ chối tạo resource thiếu tag.
- AWS Config rule required-tags: phát hiện resource sai.

## Consolidated billing
Organizations gộp hoá đơn: management account trả cho tất cả. Lợi ích:
- Cộng dồn lưu lượng để đạt bậc giá rẻ hơn.
- **Chia sẻ Savings Plans và Reserved Instances** giữa các account (tắt được theo account).
- Một nơi xem chi phí.

## Chi phí không gắn tag
Data transfer và một số dịch vụ khó gắn tag. **Cost categories** cho phép gom chi phí theo quy tắc (account, tag, service) thành nhóm như "Nền tảng dùng chung".

## Ví dụ
Ba team, một account mỗi team: chi phí tách tự nhiên theo linked account. Thêm tag Project để tách trong từng account.

## Báo cáo ngược cho team
Một cách làm phổ biến: mỗi tuần gửi cho từng team chi phí theo tag hoặc account của họ, kèm ba khoản lớn nhất. Người tạo ra chi phí nhìn thấy nó thì mới cắt được. Phần không gắn tag nên được theo dõi như một chỉ số riêng và giảm dần.

## Mẹo đề thi
- "Xem chi phí theo phòng ban trong một account" → user-defined tag + activate.
- "Một hoá đơn cho nhiều account" → Organizations consolidated billing.
- "Ngăn tạo resource không có tag" → SCP (tag policy chủ yếu để chuẩn hoá và báo vi phạm).

## Bẫy thường gặp
- Gắn tag xong không thấy trong Cost Explorer vì quên activate.
- Nghĩ SCP áp lên management account: SCP **không** hạn chế management account.
`,
      focus: ['tags', 'acc-mgmt', 'acc-prod'],
      adds: ['acc-mgmt', 'tags'],
      flows: [
        { label: 'Tag đi vào dữ liệu chi phí', path: ['ec2', 'tags'], ok: true, note: 'Chỉ có tác dụng báo cáo sau khi activate.' },
      ],
    },
    {
      id: 'ce-exports',
      title: '3. Cost Explorer và Data Exports',
      body: `
## Cost Explorer
Xem biểu đồ chi phí, lọc và nhóm theo service, account, Region, usage type, tag.

| Đặc điểm | |
|---|---|
| Lịch sử mặc định | **13 tháng** và tháng hiện tại |
| Dự báo | tới 18 tháng |
| Cập nhật | ít nhất mỗi 24 giờ |
| Giao diện | Miễn phí |
| API | 0,01 USD mỗi request (phân trang) |

Cost Explorer còn đề xuất mua Reserved Instance và Savings Plans. Không tắt được sau khi đã bật.

## AWS Data Exports (CUR 2.0)
Báo cáo **chi tiết nhất**: từng dòng usage, theo giờ/ngày/tháng, có thể kèm resource ID, đổ vào S3. CUR 2.0 là kiểu được khuyến nghị thay cho CUR cũ (đề thi vẫn gọi là Cost and Usage Report).

Phân tích bằng Athena, Redshift hoặc Quick.

## Chọn công cụ
| Câu hỏi | Công cụ |
|---|---|
| Xu hướng, so tháng, lọc nhanh | Cost Explorer |
| Phân tích từng dòng, join dữ liệu riêng | Data Exports + Athena |
| Cảnh báo vượt ngưỡng | Budgets |
| Phát hiện tăng đột biến không đoán trước | Cost Anomaly Detection |
| Ước tính trước khi dựng | AWS Pricing Calculator |
| Xem hoá đơn | Bills trong Billing console |

## Ví dụ điều tra
Chi phí tăng 1.200 USD. Cost Explorer: nhóm theo service → EC2-Other; nhóm theo usage type → NatGateway-Bytes. Muốn biết resource nào: Data Exports có resource ID, cộng VPC Flow Logs để tìm instance đẩy dữ liệu.

## Granularity
Cost Explorer xem theo tháng hoặc ngày; mức theo giờ và theo resource cần bật thêm trong cài đặt. Data Exports chỉ có dữ liệu từ khi tạo, nên tạo sớm dù chưa phân tích ngay. Management account thấy được toàn bộ member account.

## Mẹo đề thi
- "Most granular / detailed cost data" → Cost and Usage Report.
- "Trực quan hoá và dự báo, ít công sức" → Cost Explorer.
- "Ước tính chi phí kiến trúc chưa triển khai" → Pricing Calculator.

## Bẫy thường gặp
- Gọi Cost Explorer API liên tục từ dashboard rồi trả phí API.
- Chờ số liệu thời gian thực: dữ liệu chi phí có độ trễ tới cả ngày.
`,
      focus: ['ce', 'exports', 'athena'],
      adds: ['ce', 'exports', 'athena'],
      flows: [
        { label: 'Xem xu hướng', path: ['ec2', 'ce'], ok: true, note: 'Lọc theo tag và usage type.' },
        { label: 'Phân tích chi tiết bằng SQL', path: ['ec2', 'exports', 'athena'], ok: true, note: 'Từng dòng usage nằm trong S3.' },
      ],
    },
    {
      id: 'budgets-anomaly',
      title: '4. Budgets và Cost Anomaly Detection',
      body: `
## AWS Budgets
Đặt ngưỡng và được báo khi **thực tế** hoặc **dự báo** vượt.

| Loại | Theo dõi |
|---|---|
| Cost budget | Số tiền |
| Usage budget | Lượng dùng (giờ, GB) |
| RI / Savings Plans utilization và coverage | Cam kết có được dùng hết không |

**Budget actions**: khi vượt ngưỡng có thể gắn IAM policy, áp SCP, hoặc dừng EC2/RDS; chạy tự động hoặc chờ duyệt.

Giá: theo dõi và cảnh báo miễn phí; hai budget có action đầu tiên miễn phí, mỗi cái thêm 0,10 USD/ngày; báo cáo gửi email 0,01 USD/lần.

## Cost Anomaly Detection
Dùng ML học mẫu chi tiêu (theo tuần, tháng, tăng trưởng tự nhiên), báo khi lệch, kèm **nguyên nhân gốc** theo service, account, Region, usage type. Cảnh báo qua email hoặc SNS.

- Chạy khoảng 3 lần mỗi ngày sau khi dữ liệu billing được xử lý; phát hiện có thể trễ tới 24 giờ.
- Service mới cần 10 ngày lịch sử.

## Phân biệt
| | Budgets | Anomaly Detection |
|---|---|---|
| Bạn đặt số | Có | Không cần biết trước |
| Bắt được | Vượt ngân sách | Tăng lạ dù còn trong ngân sách |
| Hành động tự động | Có | Qua EventBridge, SNS |

## Ví dụ
Ngân sách 5.000 USD/tháng, cảnh báo ở 80% thực tế và 100% dự báo. Ngày 10 đã tiêu 2.500: dự báo khoảng 7.750, cảnh báo đến ngay dù mới dùng 50%.

## Cần dừng cứng?
AWS không tự cắt khi hết tiền. Muốn chặn tạo mới: budget action áp SCP từ chối ec2:RunInstances ở account sandbox.

## Ai nhận cảnh báo
Cảnh báo gửi email, SNS, và qua đó tới kênh chat. Gắn mỗi budget với một người chịu trách nhiệm, nếu không cảnh báo sẽ bị bỏ qua. Budget theo tag hoặc linked account giúp mỗi team chỉ nhận phần của mình.

## Mẹo đề thi
- "Báo khi chi phí dự kiến vượt X" → Budgets với forecasted alert.
- "Phát hiện chi tiêu bất thường không cần đặt ngưỡng" → Cost Anomaly Detection.
- "Cảnh báo khi Savings Plans dùng dưới 80%" → Savings Plans utilization budget.

## Bẫy thường gặp
- Dùng CloudWatch billing alarm khi đề yêu cầu theo tag và dự báo: Budgets phù hợp hơn.
- Nghĩ budget tự dừng mọi dịch vụ: chỉ những action bạn cấu hình.
`,
      focus: ['budgets', 'anomaly', 'sns', 'team'],
      adds: ['budgets', 'anomaly', 'sns', 'team'],
      flows: [
        { label: 'Vượt ngưỡng gửi cảnh báo', path: ['budgets', 'sns', 'team'], ok: true, note: 'Theo số thực tế hoặc dự báo.' },
        { label: 'Bất thường được phát hiện', path: ['anomaly', 'sns', 'team'], ok: true, note: 'Kèm phân tích nguyên nhân.' },
        { label: 'Budget action chặn tạo EC2 ở sandbox', path: ['budgets', 'ec2'], ok: false, note: 'SCP hoặc IAM policy từ chối thao tác.' },
      ],
    },
    {
      id: 'rightsizing',
      title: '5. Compute Optimizer, Trusted Advisor, Optimization Hub',
      body: `
## Compute Optimizer
Phân tích cấu hình và metric CloudWatch để đề xuất đổi cỡ và chỉ ra resource **nhàn rỗi**.

Hỗ trợ: EC2, Auto Scaling group, EBS, Lambda, ECS trên Fargate, RDS và Aurora, NAT gateway, DynamoDB, ElastiCache và một số dịch vụ khác.

- Phải **opt in**.
- Mặc định xét **14 ngày**; bật enhanced infrastructure metrics (trả phí) để xét 93 ngày.
- Đề xuất theo metric mặc định không tính phí.
- EC2 không tự gửi metric **memory**: cần CloudWatch agent (hoặc công cụ ngoài) để đề xuất chính xác hơn.

## Trusted Advisor
Kiểm theo best practice: cost optimization, performance, security, fault tolerance, service limits... Ví dụ load balancer rỗng, Elastic IP không dùng.

Gói hỗ trợ quyết định số check: **Basic** chỉ có service limits và một phần security, fault tolerance. Toàn bộ check cần **Business Support+** trở lên (đề thi cũ ghi Business hoặc Enterprise).

## Cost Optimization Hub
Một nơi gom và khử trùng đề xuất: rightsizing, xoá resource nhàn rỗi, Savings Plans, RI, trên nhiều account và Region, ước tính tiết kiệm theo giá thực của bạn.

## Công cụ theo dữ liệu lưu trữ
| Công cụ | Cho biết |
|---|---|
| S3 Storage Lens | Toàn cảnh sử dụng S3 nhiều bucket, account |
| S3 Storage Class Analysis | Object nào nên chuyển sang IA |

## Ví dụ rightsizing
m7i.2xlarge dùng CPU trung bình 8%, memory 20%: hạ xuống cỡ large giảm khoảng 3/4 chi phí compute. Kiểm đỉnh tải trước, đổi theo từng đợt.

## Mẹo đề thi
- "Đề xuất cỡ instance/EBS/Lambda dựa trên sử dụng thực" → Compute Optimizer.
- "Kiểm tra best practice tổng quát, service limit" → Trusted Advisor.
- "Tổng hợp cơ hội tiết kiệm toàn tổ chức" → Cost Optimization Hub.

## Bẫy thường gặp
- Hạ cỡ chỉ dựa trên CPU trong khi nghẽn ở memory.
- Kỳ vọng đề xuất ngay: cần đủ dữ liệu metric.
`,
      focus: ['optimizer', 'hub', 'ec2', 'db'],
      adds: ['optimizer', 'hub'],
      flows: [
        { label: 'Đề xuất từ metric', path: ['ec2', 'optimizer', 'hub'], ok: true, note: 'Hub gom đề xuất để ưu tiên.' },
      ],
    },
    {
      id: 'commitments',
      title: '6. Savings Plans, Reserved Instances, Spot',
      body: `
## Cách mua compute
| Cách | Giảm tối đa | Đổi lại |
|---|---|---|
| On-Demand | 0% | Linh hoạt hoàn toàn |
| Compute Savings Plans | **66%** | Cam kết USD/giờ |
| EC2 Instance Savings Plans | **72%** | Khoá instance family và Region |
| Reserved Instances | khoảng 72% | Khoá cấu hình (Standard) hoặc đổi được (Convertible, giảm ít hơn) |
| Spot | **90%** | Bị thu hồi, báo trước 2 phút |

Thời hạn cam kết 1 hoặc 3 năm; trả trước càng nhiều giảm càng sâu.

## Savings Plans
| Loại | Áp dụng |
|---|---|
| Compute | EC2 mọi family, Region, OS; **Fargate**, **Lambda** |
| EC2 Instance | Một family trong một Region, mọi size và OS |
| Database | Aurora, RDS, DynamoDB, ElastiCache và nhiều database khác, tới 35% |
| SageMaker AI | Tới 64% |

Database Savings Plans là loại mới; đề cũ vẫn dùng **Reserved DB instance** hoặc DynamoDB reserved capacity.

## Capacity khác với giá
Savings Plans chỉ giảm giá. Cần **đảm bảo có máy** trong một AZ: **On-Demand Capacity Reservation** (hoặc RI phạm vi AZ).

## Trộn cho một hệ thống
Tải nền 10 instance suốt ngày, đỉnh thêm 20, có batch chịu gián đoạn:

| Phần | Mua |
|---|---|
| 10 nền | Savings Plans |
| Đỉnh phục vụ người dùng | On-Demand (một phần Spot nếu chịu được) |
| Batch | Spot, nhiều instance type và AZ |

## Ví dụ hoà vốn
Cam kết giảm 40% chỉ có lợi khi máy chạy trên khoảng 60% thời gian; thấp hơn thì On-Demand rẻ hơn.

## Theo dõi cam kết
**Utilization** cho biết cam kết đã mua được dùng bao nhiêu phần trăm (thấp là mua thừa); **coverage** cho biết bao nhiêu usage đủ điều kiện đã được giảm giá (thấp là còn mua thêm được). Nên mua từng đợt nhỏ thay vì một lần lớn.

## Mẹo đề thi
- "Ổn định, có thể đổi family hoặc chuyển sang Fargate/Lambda" → Compute Savings Plans.
- "Chịu gián đoạn, rẻ nhất" → Spot.
- "Không được gián đoạn, ngắn hạn, khó đoán" → On-Demand.

## Bẫy thường gặp
- Spot cho database một node.
- Mua 3 năm cho workload sắp refactor sang serverless mà chọn loại khoá family.
`,
      focus: ['sp', 'ec2', 'fn'],
      adds: ['sp'],
      flows: [
        { label: 'Cam kết áp lên EC2', path: ['sp', 'ec2'], ok: true, note: 'Giảm giá tự áp vào usage khớp.' },
        { label: 'Compute SP áp cả Lambda', path: ['sp', 'fn'], ok: true, note: 'EC2 Instance SP thì không áp cho Lambda.' },
      ],
    },
    {
      id: 'storage-db-network-cost',
      title: '7. Rà soát chi phí storage, database, mạng',
      body: `
## S3 storage class
| Class | Lưu tối thiểu | Ghi chú |
|---|---|---|
| Standard | Không | Truy cập thường xuyên |
| Intelligent-Tiering | Không | Không phí retrieval, có phí theo dõi; tự chuyển sau 30 và 90 ngày không truy cập |
| Standard-IA | 30 ngày | Phí retrieval, tính tối thiểu 128 KB |
| One Zone-IA | 30 ngày | Một AZ, cho dữ liệu tạo lại được |
| Glacier Instant Retrieval | 90 ngày | Đọc trong mili giây |
| Glacier Flexible Retrieval | 90 ngày | Phút tới giờ |
| Glacier Deep Archive | 180 ngày | Giờ, rẻ nhất |

- Biết mẫu truy cập → **lifecycle rule**. Không biết → **Intelligent-Tiering**.
- Xoá sớm vẫn bị tính đủ thời gian tối thiểu.
- Dọn multipart upload dở dang và phiên bản cũ bằng lifecycle.

## EBS
gp3 cho phép chỉnh IOPS, throughput độc lập với dung lượng và thường rẻ hơn gp2. st1, sc1 cho đọc ghi tuần tự, dữ liệu lạnh. Xoá volume mồ côi, quản snapshot bằng Data Lifecycle Manager.

## Database
| Tải | Chọn |
|---|---|
| Thất thường, nghỉ dài | Aurora Serverless v2 hoặc DynamoDB on-demand |
| Ổn định, đoán được | Provisioned + cam kết |
| Dev ngoài giờ | Stop RDS (tự bật lại sau 7 ngày) |
| Đọc lặp lại nhiều | Cache (ElastiCache, DAX) thay vì phóng to DB |

## Mạng
- S3, DynamoDB qua **gateway endpoint**.
- Production: NAT mỗi AZ; dev: một NAT.
- Ra internet nhiều: CloudFront.
- Hai VPC truyền rất lớn: peering thay Transit Gateway.

## Ví dụ
100 TB log: 3 tháng đầu cần đọc, sau đó giữ 7 năm cho kiểm toán, lấy trong 12 giờ được → Standard, rồi lifecycle sang Deep Archive sau 90 ngày, hết hạn sau 7 năm.

## Request cũng là tiền
Với rất nhiều object nhỏ, phí request và phí chuyển class có thể lớn hơn tiền lưu trữ; gộp file trước khi archive.

## Mẹo đề thi
- "Mẫu truy cập không biết" → Intelligent-Tiering.
- "Lưu nhiều năm, gần như không đọc, rẻ nhất" → Deep Archive.

## Bẫy thường gặp
- Đưa hàng triệu file vài KB vào IA: bị tính 128 KB mỗi cái.
- Chọn One Zone-IA cho bản sao duy nhất.
`,
      focus: ['s3', 'vol', 'db', 'nat'],
      adds: [],
      flows: [
        { label: 'Đề xuất dọn volume mồ côi', path: ['vol', 'optimizer', 'hub'], ok: true, note: 'Resource nhàn rỗi là tiền tiết kiệm dễ nhất.' },
      ],
    },
    {
      id: 'exam-reading',
      title: '8. Cách đọc câu hỏi SAA-C03',
      body: `
## Khuôn đề
| | |
|---|---|
| Số câu | **65**: 50 tính điểm, 15 không tính (không biết câu nào) |
| Thời gian | 130 phút |
| Điểm | Thang 100-1.000, đậu từ **720** |
| Dạng | Chọn 1 trong 4; chọn nhiều trong 5 lựa chọn trở lên |
| Trừ điểm | Không. **Đừng bỏ trống** |

| Domain | Trọng số |
|---|---|
| Design Secure Architectures | 30% |
| Design Resilient Architectures | 26% |
| Design High-Performing Architectures | 24% |
| Design Cost-Optimized Architectures | 20% |

Chấm bù trừ: không cần đậu từng domain.

## Bốn bước mỗi câu
1. Đọc **câu cuối** trước: hỏi gì, tiêu chí nào.
2. Gạch ràng buộc: HA, RTO, không sửa code, private, mã hoá...
3. Loại đáp án **vi phạm** ràng buộc hoặc không tồn tại.
4. Trong số còn lại, chọn theo tiêu chí.

## Từ khoá
| Cụm từ | Nghiêng về |
|---|---|
| Least operational overhead | Managed, serverless |
| Most cost-effective | Đủ yêu cầu rồi mới tới rẻ |
| Highly available | Nhiều AZ |
| Disaster recovery | Nhiều Region |
| Decouple | SQS, SNS |
| Least privilege | Role, policy hẹp |
| Minimal code change | Giữ engine, giao thức (RDS, Amazon MQ, EFS, MSK) |
| Sub-millisecond / microsecond | Cache, DAX |

## Dấu hiệu đáp án sai
- Tự viết script, cron trên EC2 khi có dịch vụ managed.
- Access key nhúng trong code.
- Một AZ khi đề yêu cầu HA.
- Tính năng không có thật (ví dụ security group có rule deny).

## Ví dụ
"Cần lưu file dùng chung cho nhiều EC2 Linux ở nhiều AZ, ít vận hành." Ràng buộc: chia sẻ, nhiều AZ, Linux. EBS Multi-Attach: một AZ, loại. NFS tự dựng: vận hành, loại. **EFS**.

## Câu chọn nhiều
Đề luôn ghi rõ cần chọn mấy đáp án. Kiểm từng lựa chọn độc lập: nó có đúng và có góp phần giải quyết yêu cầu không. Một phát biểu đúng về AWS nhưng không trả lời câu hỏi vẫn là đáp án sai.

## Mẹo đề thi
Hai đáp án đều chạy được thì khác nhau ở tiêu chí: đọc lại câu hỏi.

## Bẫy thường gặp
- Chọn đáp án "xịn nhất" thay vì đáp án vừa đủ.
- Câu chọn hai mà chỉ chọn một.
`,
      focus: ['exam', 'answer'],
      adds: ['exam', 'answer'],
      flows: [
        { label: 'Đọc yêu cầu rồi loại trừ', path: ['exam', 'answer'], ok: true, note: 'Ràng buộc trước, tiêu chí sau.' },
      ],
    },
    {
      id: 'exam-strategy',
      title: '9. Chiến thuật 130 phút và các thay đổi mới',
      body: `
## Quản lý thời gian
130 phút / 65 câu = **2 phút mỗi câu**. Gợi ý ba lượt:

| Lượt | Thời gian | Việc |
|---|---|---|
| 1 | khoảng 90 phút | Làm hết; quá 2 phút thì chọn tạm và **flag** |
| 2 | khoảng 30 phút | Quay lại câu flag |
| 3 | còn lại | Kiểm câu chọn nhiều, không để trống |

## Luyện
- Làm đề tính giờ ở trang **thi thử**.
- Ghi lý do **từng đáp án sai** là sai; lỗi lặp lại cho biết chặng cần học lại.
- Chỉ nên đi thi khi điểm thử ổn định trên ngưỡng một khoảng rõ rệt, ở đề chưa gặp.

## Kiến thức đổi mà đề có thể chưa theo
Đề thi cập nhật chậm hơn dịch vụ. Ưu tiên nguyên tắc; khi gặp số cũ thì hiểu theo ngữ cảnh đề.

| Chủ đề | Hiện hành | Đề/tài liệu cũ |
|---|---|---|
| Timeout Lambda | 30 phút | 15 phút |
| Message SQS | 1 MiB | 256 KB |
| Record Kinesis | 10 MiB | 1 MB |
| Snowball | Không nhận khách mới | Đáp án chuyển offline |
| Trusted Advisor đủ check | Business Support+ trở lên | Business/Enterprise |
| QuickSight | Quick Sight trong AWS Quick | QuickSight |
| Application Migration Service | AWS Transform MGN | MGN |
| App Runner | Đóng với khách mới | Container đơn giản |

Câu hỏi tốt thường tránh đúng ranh giới số: job "vài giờ" thì chắc chắn không phải Lambda.

## Trước ngày thi
- Xem lại bảng chọn: SQS/SNS/EventBridge, ALB/NLB, CloudFront/Global Accelerator, RDS/Aurora/DynamoDB, các storage class, 4 chiến lược DR.
- Thi online: kiểm máy, mạng, phòng trước.
- Đọc kỹ quy định của đơn vị tổ chức thi về giấy tờ và gia hạn thời gian cho người không dùng tiếng Anh bản ngữ.

## Mẹo đề thi
Phân vân giữa hai: chọn cái **ít thành phần** hơn mà vẫn đủ yêu cầu.

## Bẫy thường gặp
- Dành 6 phút cho một câu khó ở đầu đề.
- Đổi đáp án vì cảm giác mà không tìm được lý do cụ thể.
`,
      focus: ['exam', 'answer'],
      adds: [],
      flows: [
        { label: 'Câu khó: flag rồi quay lại', path: ['exam', 'answer', 'exam'], ok: true, note: 'Giữ nhịp 2 phút mỗi câu.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'surprise-bill',
      title: 'Hoá đơn tăng đột biến',
      question: 'Ai đó để vòng lặp gọi S3 qua NAT suốt cuối tuần. Hệ thống nào báo?',
      steps: [
        {
          label: 'Không có giám sát chi phí',
          failed: ['budgets', 'anomaly'],
          flows: [{ label: 'Tiền chảy âm thầm', path: ['ec2', 'nat', 's3'], ok: true, note: 'Ứng dụng vẫn chạy nên không ai để ý.' }],
          explanation: 'Phát hiện khi nhận hoá đơn cuối tháng.',
        },
        {
          label: 'Có Anomaly Detection và Budgets',
          failed: [],
          flows: [
            { label: 'Cảnh báo bất thường', path: ['anomaly', 'sns', 'team'], ok: true, note: 'Chỉ ra service và usage type.' },
            { label: 'Cảnh báo dự báo vượt ngân sách', path: ['budgets', 'sns', 'team'], ok: true, note: 'Theo ngưỡng đã đặt.' },
          ],
          explanation: 'Phát hiện trong khoảng một ngày (dữ liệu billing có độ trễ), không phải tức thì. Muốn nhanh hơn nữa thì alarm trên metric kỹ thuật như BytesOutToDestination của NAT gateway.',
        },
      ],
    },
    {
      id: 'spot-reclaimed',
      title: 'Spot bị thu hồi',
      question: 'Toàn bộ tầng web chạy Spot một instance type. AWS lấy lại máy.',
      steps: [
        {
          label: 'Chỉ Spot, một loại máy',
          failed: ['ec2'],
          flows: [{ label: 'Không còn máy phục vụ', path: ['team', 'ec2'], ok: false, note: 'Cả fleet bị thu hồi cùng lúc.' }],
          explanation: 'Rẻ nhất nhưng vi phạm yêu cầu sẵn sàng.',
        },
        {
          label: 'Nền cam kết + Spot đa dạng',
          failed: [],
          flows: [{ label: 'Phần nền vẫn chạy', path: ['sp', 'ec2'], ok: true, note: 'Tải nền được Savings Plans bao phủ, đỉnh dùng nhiều loại Spot.' }],
          explanation: 'Auto Scaling group với mixed instances: một phần On-Demand, Spot trải nhiều instance type và AZ, xử lý thông báo trước 2 phút.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'cost-q01',
      domain: 4,
      stem: 'Công ty muốn báo cáo chi phí theo project trong một account, đã gắn tag Project lên resource nhưng Cost Explorer không thấy. Vì sao?',
      options: [
        'Chưa bật CloudTrail để ghi lại thao tác gắn tag đó',
        'Chưa kích hoạt tag đó làm cost allocation tag trong Billing',
        'Cost Explorer không hỗ trợ lọc hay nhóm theo bất kỳ tag nào do người dùng đặt',
        'Tag chỉ xuất hiện trong báo cáo khi resource bị xoá đi',
      ],
      answer: [1],
      why: [
        'CloudTrail không liên quan báo cáo chi phí.',
        'Phải activate, và có thể mất tới 24 giờ.',
        'Cost Explorer lọc được theo tag đã activate.',
        'Không đúng.',
      ],
    },
    {
      id: 'cost-q02',
      domain: 4,
      stem: 'Cần dữ liệu chi phí chi tiết nhất, theo giờ và từng resource, để phân tích bằng SQL.',
      options: [
        'Xem trang Bills trong Billing console rồi tải bản PDF',
        'Gọi Cost Explorer API mỗi phút và lưu vào DynamoDB',
        'Bật Trusted Advisor và xuất danh sách khuyến nghị',
        'Tạo Data Export CUR 2.0 vào S3 và truy vấn bằng Athena',
      ],
      answer: [3],
      why: [
        'Chỉ là tổng hợp.',
        'Tốn phí API và kém chi tiết.',
        'Không phải dữ liệu chi phí chi tiết.',
        'Nguồn chi tiết nhất, truy vấn SQL trực tiếp.',
      ],
    },
    {
      id: 'cost-q03',
      domain: 4,
      stem: 'Muốn được báo khi chi phí tháng được dự báo vượt 10.000 USD, trước khi nó thực sự xảy ra.',
      options: [
        'AWS Budgets cost budget với ngưỡng theo forecasted cost',
        'Cost and Usage Report gửi vào S3 rồi mở ra xem vào cuối mỗi tháng',
        'AWS Config rule kiểm tra cấu hình của mọi resource',
        'S3 Storage Lens bật cho toàn bộ account trong tổ chức',
      ],
      answer: [0],
      why: [
        'Budgets cảnh báo theo dự báo.',
        'Chỉ là dữ liệu, không cảnh báo.',
        'Không theo dõi chi phí.',
        'Chỉ về S3.',
      ],
    },
    {
      id: 'cost-q04',
      domain: 4,
      stem: 'Tải ổn định 3 năm, nhưng team có thể đổi instance family, đổi Region hoặc chuyển một phần sang Fargate.',
      options: [
        'EC2 Instance Savings Plans 3 năm cho family hiện tại',
        'Standard Reserved Instances 3 năm gắn với AZ đang dùng hiện tại',
        'Compute Savings Plans 3 năm theo mức chi mỗi giờ',
        'Spot Instances cho toàn bộ workload production đó',
      ],
      answer: [2],
      why: [
        'Khoá family và Region.',
        'Khoá cấu hình và AZ.',
        'Áp dụng qua family, Region và cả Fargate, Lambda.',
        'Bị gián đoạn, không phải cam kết.',
      ],
    },
    {
      id: 'cost-q05',
      domain: 4,
      stem: 'Batch job chạy đêm, chạy lại được từ checkpoint, không gấp. Phương án rẻ nhất?',
      options: [
        'On-Demand Instance cỡ lớn để job xong thật nhanh',
        'Spot Instances trải trên nhiều instance type và AZ',
        'Dedicated Host thuê theo năm dành riêng cho job',
        'Capacity Reservation giữ sẵn máy cho mỗi buổi tối',
      ],
      answer: [1],
      why: [
        'Đắt hơn nhiều.',
        'Giảm tới 90%, job chịu được gián đoạn.',
        'Đắt, dành cho license hoặc tuân thủ.',
        'Trả tiền giữ chỗ.',
      ],
    },
    {
      id: 'cost-q06',
      domain: 4,
      stem: 'File người dùng tải lên có mẫu truy cập không đoán được, cần đọc trong mili giây, không muốn tự quản lifecycle.',
      options: [
        'S3 Standard-IA cho mọi file ngay từ lúc người dùng tải lên bucket',
        'S3 Glacier Flexible Retrieval cho mọi file mới',
        'S3 One Zone-IA để giảm chi phí lưu trữ tối đa',
        'S3 Intelligent-Tiering làm storage class cho bucket',
      ],
      answer: [3],
      why: [
        'File đọc nhiều sẽ tốn phí retrieval.',
        'Không đọc ngay được.',
        'Một AZ, có phí retrieval.',
        'Tự chuyển tầng theo truy cập, không phí retrieval.',
      ],
    },
    {
      id: 'cost-q07',
      domain: 4,
      stem: 'Cần đề xuất cỡ phù hợp cho EC2, EBS và Lambda dựa trên mức sử dụng thực tế.',
      options: [
        'AWS Compute Optimizer đã opt in cho các account',
        'AWS Pricing Calculator với kiến trúc hiện tại',
        'AWS Cost Anomaly Detection trên toàn bộ service',
        'AWS Budgets usage budget cho giờ chạy của EC2',
      ],
      answer: [0],
      why: [
        'Phân tích metric và đề xuất rightsizing.',
        'Ước tính giá, không xem sử dụng.',
        'Phát hiện tăng chi bất thường.',
        'Chỉ cảnh báo lượng dùng.',
      ],
    },
    {
      id: 'cost-q08',
      domain: 4,
      stem: 'Nhiều account riêng, mỗi account tự trả tiền, không tận dụng được giảm giá theo khối lượng và Savings Plans thừa.',
      options: [
        'Gộp tất cả workload vào một account duy nhất',
        'Tạo bộ cost allocation tag giống hệt nhau và kích hoạt ở mọi account',
        'Đưa vào AWS Organizations với consolidated billing',
        'Bật Cost Explorer riêng rẽ trên từng account một',
      ],
      answer: [2],
      why: [
        'Mất cô lập, rủi ro lớn.',
        'Tag không gộp hoá đơn.',
        'Cộng dồn lưu lượng và chia sẻ cam kết giữa các account.',
        'Chỉ xem được, không đổi giá.',
      ],
    },
    {
      id: 'cost-q09',
      domain: 4,
      stem: 'Môi trường dev gồm EC2 và RDS chỉ dùng giờ hành chính nhưng chạy 24/7. Giảm chi phí với ít công sức?',
      options: [
        'Mua Reserved Instance 3 năm cho toàn bộ máy dev',
        'Dùng EventBridge Scheduler tắt và bật theo giờ làm việc',
        'Chuyển toàn bộ máy dev sang instance lớn hơn một cỡ',
        'Bật Multi-AZ cho database dev để chạy hiệu quả hơn',
      ],
      answer: [1],
      why: [
        'Trả cho cả giờ không dùng.',
        'Chỉ trả compute khi cần; lưu ý RDS dừng tối đa 7 ngày rồi tự bật.',
        'Tăng chi phí.',
        'Tăng gần gấp đôi chi phí DB.',
      ],
    },
    {
      id: 'cost-q10',
      domain: 4,
      stem: 'Chọn HAI thay đổi giảm chi phí mạng mà không đổi code ứng dụng cho workload private đọc nhiều S3 và phục vụ ảnh ra internet.',
      options: [
        'Thêm S3 gateway endpoint vào route table private',
        'Gán public IPv4 cho mọi instance để bỏ NAT gateway',
        'Đặt CloudFront trước bucket ảnh phục vụ công khai',
        'Chuyển ảnh sang EBS volume gắn trên từng instance',
        'Dựng thêm NAT gateway ở mỗi subnet hiện có',
      ],
      answer: [0, 2],
      why: [
        'Bỏ phí xử lý NAT cho traffic S3, không đổi code.',
        'Tốn phí IPv4 và phá phân tầng bảo mật.',
        'Cache ở edge, origin fetch miễn phí.',
        'Phải đổi code và nhân bản dữ liệu.',
        'Tăng phí giờ.',
      ],
    },
    {
      id: 'cost-q11',
      domain: 4,
      stem: 'Log tuân thủ giữ 7 năm, gần như không đọc, chấp nhận lấy lại trong 12 giờ. Rẻ nhất?',
      options: [
        'S3 Standard kèm versioning trong suốt 7 năm',
        'S3 Glacier Instant Retrieval ngay từ khi ghi',
        'EBS snapshot của máy chủ lưu log hằng ngày',
        'Lifecycle chuyển sang S3 Glacier Deep Archive',
      ],
      answer: [3],
      why: [
        'Đắt nhất.',
        'Trả thêm cho khả năng đọc mili giây không cần.',
        'Không phải cách lưu trữ log dài hạn hiệu quả.',
        'Rẻ nhất, thời gian lấy lại trong phạm vi cho phép.',
      ],
    },
    {
      id: 'cost-q12',
      domain: 4,
      stem: 'Cần phát hiện chi tiêu tăng bất thường mà không phải đoán trước ngưỡng cho từng service.',
      options: [
        'Tạo một budget cố định cho từng service đang dùng',
        'Bật AWS Cost Anomaly Detection và nhận cảnh báo',
        'Kiểm tra trang Bills thủ công vào mỗi buổi sáng',
        'Bật VPC Flow Logs cho mọi VPC trong tổ chức',
      ],
      answer: [1],
      why: [
        'Phải tự đặt và duy trì ngưỡng.',
        'ML học mẫu chi tiêu và báo lệch kèm nguyên nhân.',
        'Thủ công, dễ sót.',
        'Ghi lưu lượng mạng, không phải chi phí.',
      ],
    },
    {
      id: 'cost-q13',
      domain: 4,
      stem: 'Ứng dụng mới, lượng truy cập rất thất thường, nhiều giờ bằng 0. Database key-value nào tiết kiệm và ít vận hành?',
      options: [
        'DynamoDB ở chế độ on-demand capacity',
        'DynamoDB provisioned đặt theo mức đỉnh',
        'RDS MySQL Multi-AZ instance cỡ lớn chạy 24/7',
        'Cassandra tự cài trên ba EC2 Reserved Instance',
      ],
      answer: [0],
      why: [
        'Trả theo request, không trả cho công suất nhàn rỗi.',
        'Trả cho đỉnh suốt ngày.',
        'Trả liên tục và không phải key-value.',
        'Vận hành nhiều, cam kết cứng.',
      ],
    },
  ],
};
