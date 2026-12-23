// Chặng nền tảng của SAA-C03. Tra exam guide, docs.aws.amazon.com và aws.amazon.com ngày 2026-12-23.
// Số Region, AZ, edge location tăng theo thời gian; đề thi không hỏi các con số này.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'foundations',
  title: 'Nền tảng: Region, AZ, Well-Architected',
  summary: 'Đi từ một Availability Zone tới nhiều Region và edge, rồi học cách đọc câu hỏi SAA-C03 theo bốn tiêu chí.',
  nodes: [
    { id: 'region-a', kind: 'region', label: 'Region chính', at: [2, -3], size: [11, 8], info: 'Một khu vực địa lý gồm ít nhất **3 Availability Zone** (sa bàn vẽ 2 cho gọn).' },
    { id: 'az-a', kind: 'az', label: 'AZ a', at: [-0.75, -3], size: [3.5, 6], info: 'Một hoặc nhiều data center có nguồn điện, làm mát và mạng độc lập.' },
    { id: 'az-b', kind: 'az', label: 'AZ b', at: [3.75, -3], size: [3.5, 6], info: 'Cách AZ a đủ xa để không cùng chịu một sự cố, đủ gần để replicate đồng bộ.' },
    { id: 'region-b', kind: 'region', label: 'Region DR', at: [2, 5.5], size: [11, 5], info: 'Region thứ hai, hoàn toàn tách biệt. Dữ liệu chỉ sang đây khi bạn cấu hình.' },
    { id: 'az-dr', kind: 'az', label: 'AZ (Region DR)', at: [1, 5.5], size: [4, 4], info: 'Mỗi Region có bộ AZ riêng.' },
    { id: 'lz', kind: 'az', label: 'Local Zone', at: [-6.5, -5], size: [3, 3], info: 'Phần mở rộng của một Region, đặt gần thành phố lớn.' },
    { id: 'ec2-a', kind: 'ec2', label: 'App server A', at: [-0.75, -4], info: 'EC2 là resource **zonal**: nằm trong đúng một AZ.' },
    { id: 'ec2-b', kind: 'ec2', label: 'App server B', at: [3.75, -4], info: 'Bản thứ hai ở AZ khác.' },
    { id: 'db-a', kind: 'db', label: 'DB primary', at: [-0.75, -1.5], info: 'Database ghi chính.' },
    { id: 'db-b', kind: 'db', label: 'DB standby', at: [3.75, -1.5], info: 'Bản đồng bộ ở AZ b (Multi-AZ).' },
    { id: 'alb', kind: 'alb', label: 'Load balancer', at: [1.5, -5.5], info: 'Resource **Regional**, có node ở từng AZ được bật.' },
    { id: 's3', kind: 'service', label: 'Amazon S3', at: [6.7, -3], info: 'Dịch vụ Regional: S3 Standard tự lưu dữ liệu trên nhiều AZ.' },
    { id: 'ec2-dr', kind: 'ec2', label: 'App dự phòng', at: [0, 5.5], info: 'Bản triển khai ở Region DR.' },
    { id: 'db-dr', kind: 'db', label: 'DB replica', at: [2, 5.5], info: 'Replica cross-Region, thường là **bất đồng bộ**.' },
    { id: 's3-dr', kind: 'service', label: 'S3 bản sao', at: [6, 5.5], info: 'Bucket đích của Cross-Region Replication.' },
    { id: 'user', kind: 'user', label: 'Người dùng', at: [-8.5, 0], info: 'Người dùng ở xa Region chính.' },
    { id: 'edge', kind: 'edge', label: 'Edge location', at: [-5.5, 0], info: 'Điểm hiện diện của CloudFront, Route 53, Global Accelerator, gần người dùng hơn Region.' },
    { id: 'ec2-lz', kind: 'ec2', label: 'App độ trễ thấp', at: [-6.5, -5], info: 'EC2 chạy trong Local Zone.' },
    { id: 'onprem', kind: 'onprem', label: 'Nhà máy của bạn', at: [-8.5, 5], info: 'Cơ sở on-premises.' },
    { id: 'outposts', kind: 'ec2', label: 'Outposts rack', at: [-6.5, 5], info: 'Phần cứng AWS đặt tại cơ sở của bạn, quản lý bằng cùng API.' },
    { id: 'dc', kind: 'onprem', label: 'Hạ tầng AWS', at: [9, -3], info: 'Toà nhà, phần cứng, mạng lõi, hypervisor: AWS chịu trách nhiệm.' },
    { id: 'sg', kind: 'guard', label: 'Cấu hình của bạn', at: [1.5, -2.75], info: 'Security group, IAM, mã hoá, vá OS trên EC2: phần việc của bạn.' },
    { id: 'wa', kind: 'monitor', label: 'Well-Architected Tool', at: [9, 0.5], info: 'Công cụ rà soát workload theo các câu hỏi của framework.' },
  ],
  lessons: [
    {
      id: 'region-az',
      title: '1. Region và Availability Zone',
      body: `
## Hai tầng cơ bản
**Region** là một khu vực địa lý độc lập. Mỗi Region có **ít nhất 3 Availability Zone (AZ)**. Mỗi AZ gồm một hoặc nhiều data center riêng biệt, nối với nhau bằng mạng riêng độ trễ thấp.

Tại thời điểm tra cứu, trang Global Infrastructure ghi khoảng 40 Region và hơn 120 AZ. Con số này tăng liên tục, không cần học thuộc.

| | Region | AZ |
|---|---|---|
| Ví dụ mã | ap-southeast-1 | ap-southeast-1a |
| Chống được | Thảm hoạ cả khu vực (khi có bản ở Region khác) | Cháy, mất điện, hỏng mạng một cụm data center |
| Replicate giữa các bản | Bạn chủ động bật | Nhiều dịch vụ Regional tự làm |
| Độ trễ giữa các bản | Hàng chục tới hàng trăm ms | Vài ms trở xuống |

## Tên AZ và AZ ID
Ở các Region lâu đời, với account tạo **trước 11/2025**, chữ cái a, b, c được gán ngẫu nhiên theo account: us-east-1a của bạn có thể khác toà nhà với us-east-1a của account khác. Account tạo từ 11/2025 được gán giống nhau.

**AZ ID** (ví dụ use1-az1) thì luôn chỉ cùng một nơi trong mọi account. Khi hai account cần đặt resource **cùng AZ** (giảm độ trễ, tránh phí chéo AZ), hãy so AZ ID, không so tên.

## Traffic giữa các AZ
Truyền dữ liệu chéo AZ bằng private IP thường bị tính phí (ví dụ khoảng 0,01 USD/GB mỗi chiều). 1.000 GB qua lại một chiều tốn khoảng 20 USD. HA có cái giá của nó, nhưng thường rất nhỏ so với downtime.

## Kiểm lại trong account của bạn
Danh sách AZ nhìn thấy có thể khác giữa các account: khi một AZ bị giới hạn năng lực, account mới có thể không được tạo resource ở đó. Đừng viết cứng tên AZ trong template; hãy lấy danh sách AZ lúc triển khai và chọn từ đó.

## Mẹo đề thi
- "Chịu được sự cố một data center" → **Multi-AZ**.
- "Chịu được mất cả Region" hoặc "người dùng ở hai châu lục" → **multi-Region**.

## Bẫy thường gặp
- Nghĩ AZ là một toà nhà duy nhất.
- Nghĩ Region tự sao chép dữ liệu cho nhau. Mặc định **không**.
- Đặt hai instance cùng một AZ rồi gọi là high availability.
`,
      focus: ['region-a', 'az-a', 'az-b'],
      adds: ['region-a', 'az-a', 'az-b', 'ec2-a', 'db-a'],
      flows: [
        { label: 'App và database cùng AZ', path: ['ec2-a', 'db-a'], ok: true, note: 'Độ trễ thấp nhất, không phí chéo AZ, nhưng cả hai cùng chết nếu AZ a gặp sự cố.' },
      ],
    },
    {
      id: 'scope',
      title: '2. Phạm vi dịch vụ: zonal, Regional, global',
      body: `
## Vì sao phải biết phạm vi
Phạm vi quyết định **ai lo** high availability: AWS hay bạn.

| Phạm vi | Ví dụ | Khi mất một AZ |
|---|---|---|
| Zonal | EC2 instance, EBS volume, subnet, RDS Single-AZ | Resource đó ngừng; bạn phải có bản ở AZ khác |
| Regional | S3 Standard, DynamoDB, SQS, Lambda, ALB đã bật nhiều AZ | Dịch vụ tiếp tục chạy |
| Global | IAM, Route 53, CloudFront, AWS Organizations | Không gắn với một AZ |

## Ghép kiến trúc Multi-AZ
1. Load balancer bật ít nhất 2 AZ.
2. Auto Scaling group trải trên các AZ đó.
3. Database Multi-AZ, ứng dụng kết nối qua DNS endpoint.
4. Trạng thái (session, file upload) đưa ra S3, DynamoDB, ElastiCache hoặc EFS, không giữ trên đĩa instance.

## Ví dụ số: dư công suất
Cần 6 instance để gánh giờ cao điểm và muốn mất 1 AZ vẫn đủ ngay:

| Số AZ | Mỗi AZ | Tổng phải chạy |
|---|---|---|
| 2 | 6 | 12 |
| 3 | 3 | 9 |

Ba AZ tiết kiệm 3 instance so với hai AZ mà vẫn đủ tải khi mất một AZ.

## S3 và ngoại lệ One Zone
S3 Standard lưu trên nhiều AZ. Lớp **One Zone-IA** và **S3 Express One Zone** chỉ nằm trong một AZ: rẻ hơn hoặc nhanh hơn, đổi lại mất AZ thì có thể mất khả năng truy cập hoặc mất dữ liệu.

## Ví dụ truy vết
Đề mô tả: "EC2 và EBS ở AZ a, AZ đó gặp sự cố". Instance không tự nhảy sang AZ khác. Cần sẵn AMI hoặc snapshot, và một Auto Scaling group khai nhiều AZ để tạo instance thay thế. Dữ liệu ghi sau snapshot cuối sẽ không có ở bản mới.

## Mẹo đề thi
- Thấy "single point of failure", hãy đi từng tầng: load balancer, compute, database, NAT, storage.
- "Ít vận hành nhất" thường là dịch vụ Regional managed thay vì tự dựng trên EC2.

## Bẫy thường gặp
- Coi EBS volume dùng được ở AZ khác. Muốn chuyển phải **snapshot** rồi tạo volume mới.
- Một NAT gateway kiểu zonal dùng cho mọi AZ.
- Dùng One Zone cho dữ liệu không tạo lại được.
`,
      focus: ['alb', 'ec2-a', 'ec2-b', 'db-a', 'db-b', 's3'],
      adds: ['ec2-b', 'db-b', 'alb', 's3'],
      flows: [
        { label: 'Request được chia sang AZ b', path: ['alb', 'ec2-b', 'db-a'], ok: true, note: 'App ở AZ b ghi vào primary ở AZ a.' },
        { label: 'Đồng bộ sang standby', path: ['db-a', 'db-b'], ok: true, note: 'Multi-AZ replicate đồng bộ, sẵn sàng failover.' },
      ],
    },
    {
      id: 'multi-region',
      title: '3. Chọn Region và khi nào cần nhiều Region',
      body: `
## Bốn câu hỏi khi chọn Region
| Tiêu chí | Câu hỏi |
|---|---|
| Tuân thủ | Luật có bắt dữ liệu ở lại quốc gia hoặc khu vực nào không? |
| Độ trễ | Người dùng ở đâu? |
| Dịch vụ | Region đó có đủ dịch vụ và instance type cần dùng không? |
| Giá | Cùng một resource, giá giữa các Region khác nhau |

Thứ tự ưu tiên: **tuân thủ trước**, vì không đánh đổi được; rồi độ trễ và dịch vụ; cuối cùng là giá.

Một số Region mới phải **opt-in** trong account mới dùng được.

## Lý do đi multi-Region
- **Disaster recovery** khi cả Region gặp sự cố.
- **Độ trễ** cho người dùng toàn cầu.
- **Data residency**: mỗi nhóm khách hàng một Region.

## Cái giá phải trả
Trả thêm hạ tầng, phí truyền dữ liệu giữa Region, và xử lý replicate **bất đồng bộ** (có thể mất vài giây dữ liệu cuối khi sự cố).

| Dữ liệu | Cơ chế cross-Region |
|---|---|
| S3 object | Cross-Region Replication (cần versioning) |
| DynamoDB | Global tables |
| Aurora | Aurora Global Database |
| RDS | Cross-Region read replica, copy snapshot |
| AMI, EBS snapshot | Copy sang Region đích |

## RPO và RTO trong một câu
**RPO** là lượng dữ liệu tối đa chấp nhận mất, tính bằng thời gian. **RTO** là thời gian tối đa để dịch vụ chạy lại. Ví dụ copy snapshot mỗi 6 giờ thì RPO tệ nhất khoảng 6 giờ cộng thời gian copy. Chặng DR sẽ đi sâu bốn chiến lược.

## Mẹo đề thi
- "Dữ liệu phải ở trong một nước" → chọn Region đó, và chặn Region khác bằng **SCP** (chặng IAM).
- "Rẻ nhất mà vẫn khôi phục được khi mất Region" → copy backup sang Region khác, chưa cần chạy song song.

## Bẫy thường gặp
- Chọn multi-Region khi đề chỉ yêu cầu chịu lỗi một AZ: quá tay, không "cost-effective".
- Quên rằng AMI, KMS key, certificate trong ACM đều **theo Region**. Dựng DR mà thiếu chúng thì không khởi động được.
- Quên nâng service quota ở Region dự phòng trước khi cần.
`,
      focus: ['region-a', 'region-b', 'db-dr', 's3-dr'],
      adds: ['region-b', 'az-dr', 'ec2-dr', 'db-dr', 's3-dr'],
      flows: [
        { label: 'S3 Cross-Region Replication', path: ['s3', 's3-dr'], ok: true, note: 'Bất đồng bộ, chỉ sau khi bạn cấu hình.' },
        { label: 'Replica database sang Region DR', path: ['db-a', 'db-dr'], ok: true, note: 'Có độ trễ replicate, quyết định RPO.' },
      ],
    },
    {
      id: 'edge-zones',
      title: '4. Edge location, Local Zones, Wavelength, Outposts',
      body: `
## Đưa AWS lại gần người dùng
Region cách xa người dùng thì mỗi lượt đi về mất thời gian, dù server mạnh tới đâu. AWS có nhiều lớp hạ tầng để rút ngắn.

| Hạ tầng | Đặt ở đâu | Chạy được gì | Dùng khi |
|---|---|---|---|
| Edge location (PoP) | Rất nhiều thành phố | CloudFront, Route 53, Global Accelerator, WAF cho CloudFront | Cache nội dung, DNS, vào mạng AWS sớm |
| Local Zone | Gần đô thị, trung tâm công nghiệp | EC2, EBS và một số dịch vụ chọn lọc | Cần compute độ trễ rất thấp ở một thành phố |
| Wavelength Zone | Trong mạng của nhà mạng di động | EC2, EBS, container | Ứng dụng 5G cho thiết bị di động |
| Outposts | Cơ sở của **bạn** | Rack hoặc server AWS quản lý | Xử lý tại chỗ, dữ liệu không được rời cơ sở |

CloudFront công bố hơn 750 PoP và 15 regional edge cache.

## Local Zone và Wavelength thuộc VPC
Bạn **mở rộng VPC** sang chúng bằng cách tạo subnet, control plane vẫn ở Region mẹ. Local Zone phải opt-in, không tính phí bật, chỉ trả resource đã dùng (giá khác Region mẹ).

## Ví dụ
Video 500 MB phục vụ người xem toàn cầu từ S3 ở một Region: đặt **CloudFront** phía trước, người xem sau lấy từ cache gần họ. Hệ thống điều khiển máy trong nhà máy cần phản hồi vài ms và phải chạy tại chỗ: **Outposts**.

## Edge khác Region thế nào
Ở edge bạn không tạo subnet hay database. Nội dung nằm trong cache có thời hạn (TTL); dữ liệu gốc vẫn ở origin trong Region. Vì vậy CloudFront tăng tốc đọc rất tốt, còn request ghi vẫn phải về Region, chỉ nhanh hơn nhờ đoạn đường đi trên mạng AWS.

## Mẹo đề thi
- "Nội dung tĩnh, người dùng khắp thế giới" → CloudFront.
- "On-premises, cùng API của AWS, dữ liệu ở tại chỗ" → Outposts.
- "Độ trễ cực thấp cho người dùng một thành phố không có Region" → Local Zone.
- "Qua mạng 5G" → Wavelength.

## Bẫy thường gặp
- Nghĩ chạy được EC2 tuỳ ý ở edge location. Ở đó chỉ có code nhẹ kiểu CloudFront Functions và Lambda@Edge (Lambda@Edge chạy tại regional edge cache).
- Coi Local Zone là một Region mới.
`,
      focus: ['user', 'edge', 'lz', 'outposts'],
      adds: ['user', 'edge', 'ec2-lz', 'lz', 'onprem', 'outposts'],
      flows: [
        { label: 'Người dùng đi qua edge', path: ['user', 'edge', 'alb', 'ec2-a'], ok: true, note: 'Kết nối ngắn tới edge, sau đó đi trên mạng AWS.' },
        { label: 'Máy trong nhà máy gọi Outposts', path: ['onprem', 'outposts'], ok: true, note: 'Xử lý ngay tại chỗ.' },
      ],
    },
    {
      id: 'shared-responsibility',
      title: '5. Shared responsibility model',
      body: `
## Câu chia việc
AWS lo bảo mật **của** cloud (security **of** the cloud). Bạn lo bảo mật **trong** cloud (security **in** the cloud).

- **AWS**: toà nhà, điện, phần cứng, mạng vật lý, lớp ảo hoá, phần mềm vận hành dịch vụ managed.
- **Bạn**: dữ liệu, phân quyền IAM, cấu hình mạng và firewall, lựa chọn mã hoá, code ứng dụng.

## Ranh giới dịch chuyển theo dịch vụ
| Việc | EC2 | RDS | S3, DynamoDB, Lambda |
|---|---|---|---|
| Vá phần cứng, hypervisor | AWS | AWS | AWS |
| Vá hệ điều hành | **Bạn** | AWS (bạn chọn maintenance window) | AWS |
| Vá database engine | Bạn (nếu tự cài) | AWS, bạn quyết định nâng version | Không áp dụng |
| Security group, quyền truy cập | Bạn | Bạn | Bạn (IAM, bucket policy) |
| Phân loại và mã hoá dữ liệu | Bạn | Bạn | Bạn |

Dịch vụ càng managed, phần việc của bạn càng ít, nhưng **dữ liệu và quyền truy cập luôn là của bạn**.

## Ba loại control
- **Inherited**: nhận trọn từ AWS, ví dụ an ninh vật lý.
- **Shared**: cả hai cùng làm ở tầng của mình, ví dụ patch management, configuration management, đào tạo.
- **Customer specific**: hoàn toàn của bạn, ví dụ phân vùng dữ liệu theo yêu cầu nghiệp vụ.

Báo cáo chứng nhận của AWS (SOC, ISO, PCI) tải ở **AWS Artifact**.

## Ví dụ phân xử
Một lỗ hổng trong thư viện của ứng dụng chạy trên Lambda: AWS vá OS và runtime được quản lý, nhưng **thư viện bạn đóng gói** là của bạn. Tương tự, container image chạy trên Fargate do bạn build thì bạn phải quét và cập nhật, dù không quản server nào.

## Mẹo đề thi
- "Ai chịu trách nhiệm vá guest OS trên EC2?" → khách hàng.
- "Muốn bớt việc vá OS cho database" → chuyển từ database trên EC2 sang **RDS**.
- "Auditor cần bằng chứng AWS tuân thủ" → AWS Artifact.

## Bẫy thường gặp
- "AWS tuân thủ PCI nên ứng dụng của tôi tự tuân thủ": sai. Phần của bạn vẫn phải đạt.
- Bucket bị lộ do bucket policy mở: lỗi của khách hàng, không phải AWS.
`,
      focus: ['dc', 'sg', 'ec2-a', 'db-a', 's3'],
      adds: ['dc', 'sg'],
      flows: [
        { label: 'Traffic hợp lệ qua cấu hình của bạn', path: ['alb', 'sg', 'db-a'], ok: true, note: 'AWS cung cấp firewall; viết rule nào là việc của bạn.' },
        { label: 'Truy cập không được phép bị chặn', path: ['user', 'edge', 'sg'], ok: false, note: 'Chỉ chặn được khi bạn cấu hình đúng.' },
      ],
    },
    {
      id: 'well-architected',
      title: '6. AWS Well-Architected Framework',
      body: `
## Sáu pillar
| Pillar | Hỏi gì | Từ khoá |
|---|---|---|
| Operational excellence | Vận hành và cải tiến thế nào? | IaC, quan sát, thay đổi nhỏ và đảo ngược được |
| Security | Ai được làm gì, dữ liệu bảo vệ ra sao? | Least privilege, mã hoá, ghi log |
| Reliability | Hỏng thì có tự phục hồi không? | Multi-AZ, backup, quota, tự động hoá |
| Performance efficiency | Dùng đúng loại resource chưa? | Caching, serverless, chọn instance |
| Cost optimization | Có trả tiền cho thứ không dùng? | Right-sizing, Savings Plans, lifecycle |
| Sustainability | Giảm tài nguyên tiêu thụ | Tăng mức sử dụng, dịch vụ managed |

Đề SAA-C03 chia domain theo bốn chủ đề: secure, resilient, high-performing, cost-optimized, tương ứng bốn pillar ở giữa bảng.

## Nguyên tắc thiết kế đáng nhớ
- **Đừng đoán công suất**: dùng Auto Scaling.
- **Thử ở quy mô production**: tạo môi trường bằng IaC, thử xong xoá.
- **Tự động hoá** để thử nghiệm rẻ và lặp lại được.
- **Kiến trúc tiến hoá**: quyết định nên đảo ngược được.
- **Quyết định bằng dữ liệu** đo được.
- **Diễn tập sự cố** (game day).

## Công cụ
**AWS Well-Architected Tool** hỏi từng câu theo pillar, đánh dấu rủi ro cao và gợi ý cải thiện. Đây là cuộc trao đổi để ra quyết định, không phải audit, và công cụ không tự sửa hạ tầng.

## Ví dụ đánh đổi
Một website nội bộ dùng giờ hành chính: chạy Multi-Region active-active đạt điểm reliability cao nhưng phá cost. Thiết kế đúng là đáp ứng **đúng yêu cầu** đề ra, không tối đa mọi pillar.

## Một lần rà soát diễn ra thế nào
Khai báo workload, trả lời câu hỏi theo từng pillar, công cụ liệt kê rủi ro mức cao và trung bình kèm tài liệu cải thiện. Lưu **milestone** để so sánh trước và sau. **Lens** bổ sung câu hỏi cho loại hệ thống riêng, ví dụ serverless hay SaaS.

## Mẹo đề thi
"Rà soát workload theo best practice của AWS" → Well-Architected Tool. "Gợi ý tự động về chi phí, bảo mật, quota trên account" → **AWS Trusted Advisor**.

## Bẫy thường gặp
- Nhầm Well-Architected Tool với Trusted Advisor hay AWS Config.
- Nghĩ có một đáp án "tốt nhất" không cần biết yêu cầu.
`,
      focus: ['wa', 'region-a'],
      adds: ['wa'],
      flows: [
        { label: 'Rà soát workload', path: ['wa', 's3'], ok: true, note: 'Đánh giá bằng câu hỏi theo pillar; thay đổi vẫn do bạn thực hiện.' },
      ],
    },
    {
      id: 'read-secure-resilient',
      title: '7. Đọc câu hỏi: secure và resilient',
      body: `
## Đề thi trông như thế nào
| Mục | Giá trị |
|---|---|
| Số câu | 65 (50 tính điểm, 15 không tính điểm, không đánh dấu) |
| Thời gian | 130 phút, trung bình 2 phút mỗi câu |
| Điểm đỗ | 720 trên thang 100-1000 |
| Lệ phí | 150 USD |
| Dạng câu | Một đáp án trong 4, hoặc nhiều đáp án trong 5 lựa chọn trở lên |

Không trừ điểm khi đoán, nên **không bỏ trống câu nào**. Chỉ cần đỗ tổng điểm, không cần đỗ từng domain.

## Trọng số
Secure 30%, resilient 26%, high-performing 24%, cost-optimized 20%.

## Cách đọc
1. Đọc **câu hỏi cuối** trước để biết tiêu chí.
2. Gạch ràng buộc: "không đổi code", "trong một Region", "dữ liệu không qua internet".
3. Loại đáp án **không chạy được** hoặc vi phạm ràng buộc.
4. Trong các đáp án còn lại, chọn theo tiêu chí.

## Từ khoá secure
| Thấy | Nghĩ tới |
|---|---|
| least privilege, temporary credentials | IAM role, STS |
| không đi qua internet | VPC endpoint, PrivateLink, Direct Connect |
| mã hoá, kiểm soát và audit key | KMS customer managed key |
| không hardcode password, tự xoay | Secrets Manager |
| SQL injection, XSS | AWS WAF |

## Từ khoá resilient
| Thấy | Nghĩ tới |
|---|---|
| highly available, fault tolerant | Multi-AZ, ALB, Auto Scaling |
| decouple, không mất request khi tải tăng | SQS |
| disaster recovery, RTO, RPO | Backup and restore tới multi-site |

**Fault tolerant** chặt hơn highly available: hỏng một phần mà hiệu năng và dịch vụ không gián đoạn.

## Ví dụ loại trừ
"Ứng dụng phải highly available" và đáp án đề xuất "instance lớn gấp đôi": loại ngay vì vẫn một điểm lỗi. Đáp án "hai instance cùng một AZ sau ALB": cũng loại. Còn lại "Auto Scaling group trên hai AZ sau ALB" là đáp án đạt tiêu chí.

## Bẫy thường gặp
- Chọn đáp án "đúng về kỹ thuật" nhưng không khớp tiêu chí đề hỏi.
- Bỏ qua chữ **NOT** hoặc "Chọn hai".
`,
      focus: ['alb', 'ec2-a', 'ec2-b', 'sg'],
      adds: [],
      flows: [
        { label: 'AZ a hỏng, request đi AZ b', path: ['user', 'edge', 'alb', 'ec2-b', 'db-b'], ok: true, note: 'Đây là điều đáp án "highly available" phải làm được.' },
      ],
    },
    {
      id: 'read-performance-cost',
      title: '8. Đọc câu hỏi: high-performing và cost-optimized',
      body: `
## Từ khoá high-performing
| Thấy | Nghĩ tới |
|---|---|
| độ trễ thấp toàn cầu | CloudFront, Global Accelerator |
| đọc nhiều, lặp lại | ElastiCache, DAX, read replica |
| mili giây ở quy mô lớn, key-value | DynamoDB |
| tải thay đổi khó đoán | Auto Scaling, serverless |

## Từ khoá cost-optimized
| Thấy | Nghĩ tới |
|---|---|
| chạy đều 1-3 năm | Savings Plans, Reserved Instances |
| chịu được gián đoạn | Spot Instances |
| dữ liệu ít truy cập | S3 lifecycle, storage class rẻ hơn |
| không biết mẫu truy cập | S3 Intelligent-Tiering |
| chạy thỉnh thoảng, vài phút | Lambda, Fargate |

## Cụm từ quyết định đáp án
- **"MOST cost-effective"**: rẻ nhất **trong số đáp án đáp ứng đủ yêu cầu**.
- **"LEAST operational overhead"**: ưu tiên dịch vụ managed, serverless, tính năng có sẵn thay vì script tự viết.
- **"with minimal code changes"**: ví dụ RDS Proxy, Aurora tương thích MySQL/PostgreSQL, EFS thay vì viết lại sang S3 API.

## Ví dụ đọc đề
"Công ty chạy job xử lý ảnh mỗi đêm trong 4 giờ, job ngắt giữa chừng thì chạy lại được. Giải pháp rẻ nhất?"

1. Tiêu chí: rẻ nhất.
2. Ràng buộc: chạy lại được → chịu gián đoạn.
3. Đáp án: Spot Instances. Reserved Instances loại vì trả cho 24 giờ mà chỉ dùng 4.

Phép tính: mỗi ngày dùng 4/24 ≈ **17%** thời gian. Cam kết dài hạn chỉ đáng khi mức sử dụng cao.

## Quản lý thời gian
130 phút cho 65 câu. Câu quá 3 phút thì chọn tạm, đánh dấu, quay lại sau.

## Hai tiêu chí cùng lúc
Đề đôi khi viết "cost-effective **và** highly available". Lọc theo yêu cầu cứng trước (HA), rồi mới so giá. Đọc cả đơn vị: "vài lần một ngày, mỗi lần vài giây" gợi ý serverless; "liên tục suốt năm" gợi ý cam kết dài hạn.

## Bẫy thường gặp
- Chọn rẻ nhất nhưng phá HA hoặc mất dữ liệu.
- "Tự viết Lambda để làm việc mà dịch vụ đã có sẵn" hiếm khi là least operational overhead.
`,
      focus: ['edge', 's3', 'ec2-a', 'ec2-b'],
      adds: [],
      flows: [
        { label: 'Nội dung được phục vụ gần người dùng', path: ['user', 'edge'], ok: true, note: 'Cache hit: request không cần tới Region.' },
        { label: 'Cache miss về origin', path: ['user', 'edge', 's3'], ok: true, note: 'Lần sau được phục vụ từ cache.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'az-failure',
      title: 'Một AZ gặp sự cố',
      question: 'AZ a mất điện. Tầng nào sống được và nhờ đâu?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [
            { label: 'Request vào AZ a', path: ['alb', 'ec2-a', 'db-a'], ok: true, note: 'Tải chia cho cả hai AZ.' },
          ],
          explanation: 'App chạy ở hai AZ, database Multi-AZ, S3 là dịch vụ Regional.',
        },
        {
          label: 'AZ a chết',
          failed: ['az-a', 'ec2-a', 'db-a'],
          flows: [
            { label: 'Phục vụ từ AZ b', path: ['alb', 'ec2-b', 'db-b'], ok: true, note: 'Standby được promote.' },
            { label: 'S3 không bị ảnh hưởng', path: ['ec2-b', 's3'], ok: true, note: 'S3 Standard có dữ liệu ở nhiều AZ.' },
          ],
          explanation: 'Ứng dụng còn chạy, có gián đoạn ngắn khi database failover. Công suất còn một nửa cho tới khi Auto Scaling bù.',
        },
        {
          label: 'Nếu mọi thứ chỉ ở AZ a',
          failed: ['az-a', 'ec2-a', 'db-a', 'ec2-b', 'db-b'],
          flows: [
            { label: 'Không còn target', path: ['user', 'edge', 'alb'], ok: false, note: 'Load balancer không có instance khoẻ để chuyển tiếp.' },
          ],
          explanation: 'Sa bàn đánh dấu ✕ cả bản ở AZ b để mô phỏng thiết kế Single-AZ. Load balancer còn sống cũng vô ích nếu phía sau không có gì.',
        },
      ],
    },
    {
      id: 'region-failure',
      title: 'Cả Region gặp sự cố',
      question: 'Multi-AZ có đủ khi Region chính không dùng được?',
      steps: [
        {
          label: 'Trước sự cố',
          failed: [],
          flows: [{ label: 'Replicate sang Region DR', path: ['db-a', 'db-dr'], ok: true, note: 'Bất đồng bộ.' }],
          explanation: 'Dữ liệu được sao chép sẵn sang Region thứ hai.',
        },
        {
          label: 'Region chính không dùng được',
          failed: ['region-a', 'az-a', 'az-b', 'alb', 'ec2-a', 'ec2-b', 'db-a', 'db-b', 's3'],
          flows: [
            { label: 'Chạy tại Region DR', path: ['ec2-dr', 'db-dr'], ok: true, note: 'Replica được promote thành primary.' },
            { label: 'Đọc file từ bản sao', path: ['ec2-dr', 's3-dr'], ok: true, note: 'Chỉ có những object đã replicate xong.' },
          ],
          explanation: 'Multi-AZ không cứu được. Chỉ bản ở Region khác mới giúp; dữ liệu chưa kịp replicate có thể mất (đó là RPO).',
        },
      ],
    },
    {
      id: 'far-user',
      title: 'Người dùng ở rất xa Region',
      question: 'Trang tải chậm với người dùng ở châu lục khác. Thêm server cùng Region có giúp không?',
      steps: [
        {
          label: 'Đi thẳng về Region',
          failed: ['edge'],
          flows: [{ label: 'Mỗi request đi nửa vòng trái đất', path: ['user', 'alb', 'ec2-a'], ok: true, note: 'Chạy được nhưng độ trễ mạng lớn.' }],
          explanation: 'Sa bàn đánh dấu ✕ edge để mô phỏng chưa dùng CloudFront. Thêm instance không rút ngắn khoảng cách.',
        },
        {
          label: 'Thêm CloudFront',
          failed: [],
          flows: [{ label: 'Lấy từ cache gần nhất', path: ['user', 'edge'], ok: true, note: 'Nội dung cache được trả ngay tại edge.' }],
          explanation: 'Rẻ và ít vận hành hơn nhiều so với dựng thêm Region. Chỉ khi cần **ghi** hoặc xử lý gần người dùng mới tính tới multi-Region.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'found-q01',
      domain: 2,
      stem: 'Ứng dụng web chạy trên một EC2 instance và một RDS Single-AZ. Yêu cầu chịu được sự cố của một data center với ít thay đổi nhất. Chọn gì?',
      options: [
        'Chạy EC2 ở nhiều AZ sau ALB và bật RDS Multi-AZ',
        'Đổi sang một instance lớn hơn nhiều trong cùng AZ cũ',
        'Sao chép toàn bộ hệ thống sang Region thứ hai, chạy song song',
        'Chụp AMI và snapshot mỗi đêm rồi giữ trong cùng Region',
      ],
      answer: [0],
      why: [
        'Loại bỏ điểm lỗi đơn ở cả compute lẫn database, trong một Region.',
        'Instance lớn hơn vẫn nằm trong một AZ.',
        'Giải quyết được nhưng quá mức yêu cầu và tốn kém.',
        'Đây là backup, khôi phục thủ công, không phải high availability.',
      ],
    },
    {
      id: 'found-q02',
      domain: 3,
      stem: 'Hai AWS account của cùng công ty cần đặt instance trong cùng một AZ vật lý để giảm độ trễ. Dựa vào đâu?',
      options: [
        'Tên AZ như us-east-1a ở cả hai account',
        'AZ ID như use1-az1 ở cả hai account',
        'Tên Region giống nhau ở cả hai account',
        'CIDR của VPC giống nhau ở cả hai account',
      ],
      answer: [1],
      why: [
        'Ở account cũ, chữ cái được gán riêng cho từng account nên không đáng tin.',
        'AZ ID chỉ cùng một nơi vật lý trong mọi account.',
        'Region có nhiều AZ.',
        'CIDR không liên quan tới vị trí vật lý.',
      ],
    },
    {
      id: 'found-q03',
      domain: 1,
      stem: 'Công ty chạy MySQL tự cài trên EC2 và muốn AWS đảm nhận việc vá hệ điều hành. Làm gì?',
      options: [
        'Bật AWS Shield Advanced cho các instance database',
        'Chuyển sang dùng EC2 Dedicated Hosts cho database',
        'Chuyển database sang Amazon RDS for MySQL',
        'Đăng ký tải báo cáo tuân thủ từ AWS Artifact',
      ],
      answer: [2],
      why: [
        'Shield chống DDoS, không vá OS.',
        'Đổi cách thuê phần cứng, bạn vẫn vá OS.',
        'Với RDS, AWS vá OS và engine theo maintenance window.',
        'Artifact cung cấp báo cáo, không làm việc vận hành.',
      ],
    },
    {
      id: 'found-q04',
      domain: 1,
      stem: 'Theo shared responsibility model, việc nào là của khách hàng khi dùng Amazon S3?',
      options: [
        'Thay ổ đĩa hỏng trong data center',
        'Vá hệ điều hành của các server lưu trữ',
        'Bảo vệ vật lý toà nhà chứa thiết bị',
        'Cấu hình quyền truy cập và mã hoá dữ liệu',
      ],
      answer: [3],
      why: [
        'AWS quản lý phần cứng.',
        'S3 là dịch vụ managed, AWS vá.',
        'Đây là control khách hàng thừa hưởng từ AWS.',
        'Dữ liệu và quyền truy cập luôn thuộc trách nhiệm khách hàng.',
      ],
    },
    {
      id: 'found-q05',
      domain: 3,
      stem: 'Website phân phối ảnh và video tĩnh từ S3, người xem trên khắp thế giới phàn nàn tải chậm. Cách phù hợp nhất?',
      options: [
        'Đặt Amazon CloudFront trước bucket S3',
        'Chuyển bucket sang S3 One Zone-IA để gần hơn',
        'Đặt một Outposts rack ở trụ sở công ty',
        'Tăng số AZ lưu trữ cho bucket đang dùng',
      ],
      answer: [0],
      why: [
        'CloudFront cache tại PoP gần người xem.',
        'Đây là storage class, không đổi vị trí theo người dùng.',
        'Outposts phục vụ nhu cầu tại cơ sở của bạn, không phải người xem toàn cầu.',
        'Không cấu hình được và cũng không giảm khoảng cách.',
      ],
    },
    {
      id: 'found-q06',
      domain: 3,
      stem: 'Hệ thống điều khiển dây chuyền cần độ trễ vài mili giây, xử lý ngay trong nhà máy, vẫn dùng API của AWS. Chọn gì?',
      options: [
        'Một AWS Local Zone ở thành phố gần nhất',
        'AWS Outposts đặt tại nhà máy',
        'Một Wavelength Zone của nhà mạng di động',
        'CloudFront với Lambda@Edge ở edge gần nhất',
      ],
      answer: [1],
      why: [
        'Vẫn nằm ngoài nhà máy, phụ thuộc đường truyền.',
        'Outposts đưa hạ tầng AWS vào cơ sở của bạn.',
        'Dành cho thiết bị kết nối qua mạng di động.',
        'Dành cho xử lý request web tại edge.',
      ],
    },
    {
      id: 'found-q07',
      domain: 1,
      stem: 'Quy định yêu cầu dữ liệu khách hàng không được rời một quốc gia có AWS Region. Bước đầu tiên khi thiết kế?',
      options: [
        'Chọn Region rẻ nhất rồi mã hoá toàn bộ dữ liệu ở đó',
        'Bật CloudFront để mọi bản sao dữ liệu nằm ở edge gần khách',
        'Đặt workload tại Region trong nước và không replicate ra ngoài',
        'Lưu dữ liệu ở hai Region khác châu lục để tăng độ bền',
      ],
      answer: [2],
      why: [
        'Mã hoá không thay đổi vị trí lưu dữ liệu.',
        'Cache ở edge nước ngoài có thể vi phạm quy định.',
        'Tuân thủ quyết định Region; dữ liệu chỉ đi nơi khác khi bạn cấu hình.',
        'Vi phạm trực tiếp yêu cầu.',
      ],
    },
    {
      id: 'found-q08',
      domain: 2,
      stem: 'Ứng dụng cần 6 instance để đủ tải và phải vẫn đủ ngay khi mất một AZ. Cấu hình nào dùng ít instance nhất?',
      options: [
        '6 instance trải đều trên 2 AZ, mỗi AZ 3',
        '6 instance trải đều trên 3 AZ, mỗi AZ 2',
        '12 instance trải đều trên 2 AZ, mỗi AZ 6',
        '9 instance trải đều trên 3 AZ, mỗi AZ 3',
      ],
      answer: [3],
      why: [
        'Mất một AZ còn 3, thiếu tải.',
        'Mất một AZ còn 4, thiếu tải.',
        'Đáp ứng nhưng dùng 12 instance.',
        'Mất một AZ còn 6, đủ tải với tổng ít nhất.',
      ],
    },
    {
      id: 'found-q09',
      domain: 2,
      stem: 'Resource nào sau đây gắn với đúng một Availability Zone?',
      options: [
        'Một EBS volume',
        'Một IAM role',
        'Một bảng DynamoDB',
        'Một S3 Standard bucket',
      ],
      answer: [0],
      why: [
        'EBS volume nằm trong một AZ; muốn chuyển phải qua snapshot.',
        'IAM là dịch vụ global.',
        'DynamoDB là dịch vụ Regional, tự trải nhiều AZ.',
        'Bucket thuộc Region và dữ liệu nằm trên nhiều AZ.',
      ],
    },
    {
      id: 'found-q10',
      domain: 1,
      stem: 'Auditor yêu cầu báo cáo SOC và chứng nhận ISO của hạ tầng AWS. Lấy ở đâu?',
      options: [
        'AWS Trusted Advisor',
        'AWS Artifact',
        'AWS Well-Architected Tool',
        'AWS CloudTrail',
      ],
      answer: [1],
      why: [
        'Đưa ra khuyến nghị cho account của bạn.',
        'Artifact là nơi tải báo cáo tuân thủ và thoả thuận của AWS.',
        'Rà soát kiến trúc theo best practice.',
        'Ghi lại lời gọi API trong account của bạn.',
      ],
    },
    {
      id: 'found-q11',
      domain: 2,
      stem: 'Ứng dụng phải khôi phục được nếu cả Region không dùng được, chấp nhận mất vài giờ dữ liệu và khôi phục chậm, chi phí thấp nhất. Chọn gì?',
      options: [
        'Bật Multi-AZ cho database và chạy app trên 3 AZ',
        'Chạy đầy đủ hệ thống ở hai Region, chia traffic đều',
        'Định kỳ copy backup sang Region thứ hai để dựng lại khi cần',
        'Giữ thêm một bản snapshot nữa trong cùng Region hiện tại',
      ],
      answer: [2],
      why: [
        'Không chống được sự cố cả Region.',
        'Khôi phục gần như tức thì nhưng đắt nhất.',
        'Backup and restore là chiến lược DR rẻ nhất, khớp yêu cầu nới lỏng.',
        'Cùng Region nên mất cùng lúc.',
      ],
    },
    {
      id: 'found-q12',
      domain: 2,
      stem: 'Chọn HAI phát biểu đúng về hạ tầng toàn cầu của AWS.',
      options: [
        'Mỗi Region có ít nhất ba Availability Zone',
        'Edge location chạy được mọi loại EC2 instance',
        'Dữ liệu được tự động sao chép giữa các Region',
        'Một Availability Zone luôn chỉ là một toà nhà',
        'Local Zone là phần mở rộng của một Region mẹ',
      ],
      answer: [0, 4],
      why: [
        'Đúng theo tài liệu Regions and Availability Zones.',
        'Edge location phục vụ CDN, DNS và code nhẹ.',
        'Phải tự cấu hình replication.',
        'Một AZ gồm một hoặc nhiều data center.',
        'Control plane của Local Zone nằm ở Region mẹ.',
      ],
    },
    {
      id: 'found-q13',
      domain: 1,
      stem: 'Đề yêu cầu giải pháp "LEAST operational overhead" để rà soát workload theo best practice của AWS. Chọn gì?',
      options: [
        'Tự soạn bảng checklist và họp rà soát hằng quý',
        'Viết Lambda quét toàn bộ resource rồi chấm điểm',
        'Bật AWS Config và tự viết custom rule cho mọi pillar',
        'Dùng AWS Well-Architected Tool để đánh giá workload',
      ],
      answer: [3],
      why: [
        'Thủ công và phải tự duy trì.',
        'Phải viết và bảo trì code.',
        'Config kiểm cấu hình resource, không thay được đánh giá kiến trúc.',
        'Công cụ có sẵn bộ câu hỏi theo từng pillar.',
      ],
    },
  ],
};
