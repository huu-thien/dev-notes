// Chặng load balancing và Auto Scaling của SAA-C03. Số liệu tra từ docs.aws.amazon.com và trang giá AWS ngày 2026-12-23.
// Giá Elastic Load Balancing là ví dụ công bố cho US East.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'scaling',
  title: 'Load balancing và Auto Scaling',
  summary: 'Đặt load balancer trước một nhóm instance tự co giãn, kiểm sức khoẻ, chọn scaling policy và đưa trạng thái ra ngoài máy chủ.',
  nodes: [
    { id: 'region', kind: 'region', label: 'Region', at: [1, 0.5], size: [17, 17], info: 'Load balancer và Auto Scaling group là resource của một Region, trải nhiều AZ.' },
    { id: 'vpc', kind: 'vpc', label: 'VPC', at: [0, 1], size: [12, 13], info: 'Mạng chứa load balancer và target.' },
    { id: 'az-a', kind: 'az', label: 'AZ a', at: [-3, 1], size: [5.4, 12], info: 'Mỗi AZ được bật có một load balancer node.' },
    { id: 'az-b', kind: 'az', label: 'AZ b', at: [3, 1], size: [5.4, 12], info: 'AZ thứ hai. ALB bắt buộc ít nhất hai AZ.' },
    { id: 'pub-a', kind: 'subnet-public', label: 'Public a', at: [-3, -3], size: [5, 2.6], info: 'Nơi đặt node của load balancer internet-facing.' },
    { id: 'pub-b', kind: 'subnet-public', label: 'Public b', at: [3, -3], size: [5, 2.6], info: 'Public subnet ở AZ b.' },
    { id: 'app-a', kind: 'subnet-private', label: 'App a', at: [-3, 1], size: [5, 3], info: 'Instance không cần public IP.' },
    { id: 'app-b', kind: 'subnet-private', label: 'App b', at: [3, 1], size: [5, 3], info: 'Instance ở AZ b.' },
    { id: 'data-a', kind: 'subnet-private', label: 'Data a', at: [-3, 5], size: [5, 3], info: 'Subnet cho nơi giữ trạng thái.' },
    { id: 'data-b', kind: 'subnet-private', label: 'Data b', at: [3, 5], size: [5, 3], info: 'Subnet cho database.' },
    { id: 'user', kind: 'user', label: 'Người dùng', at: [-3, -9.2], info: 'Client gọi vào tên DNS của load balancer.' },
    { id: 'internet', kind: 'internet', label: 'Internet', at: [0, -9.2], info: 'Mạng công cộng.' },
    { id: 'igw', kind: 'igw', label: 'Internet Gateway', at: [0, -5.8], info: 'Cửa ra internet của VPC.' },
    { id: 'alb', kind: 'alb', label: 'ALB', at: [0, -3], info: 'Application Load Balancer: hiểu HTTP, route theo host, path, header.' },
    { id: 'ec2-a1', kind: 'ec2', label: 'App 1', at: [-4, 1], info: 'Target trong target group.' },
    { id: 'ec2-a2', kind: 'ec2', label: 'App 2', at: [-2, 1], info: 'Target được thêm khi scale out.' },
    { id: 'ec2-b1', kind: 'ec2', label: 'App 3', at: [2, 1], info: 'Target ở AZ b.' },
    { id: 'ec2-b2', kind: 'ec2', label: 'App 4', at: [4, 1], info: 'Target được thêm khi scale out.' },
    { id: 'asg', kind: 'service', label: 'Auto Scaling group', at: [0, 2.8], info: 'Giữ số instance giữa min và max, rải đều các AZ, thay máy hỏng.' },
    { id: 'lt', kind: 'files', label: 'Launch template', at: [8, 3.2], info: 'AMI, instance type, security group, instance profile, user data. Có phiên bản.' },
    { id: 'cw', kind: 'monitor', label: 'CloudWatch', at: [8, 1], info: 'Metric và alarm điều khiển scaling.' },
    { id: 'queue', kind: 'queue', label: 'SQS queue', at: [8, -1.2], info: 'Hàng việc cho worker.' },
    { id: 'warm', kind: 'service', label: 'Warm pool', at: [-8, 3], info: 'Instance đã khởi tạo sẵn, chờ được đưa vào phục vụ.' },
    { id: 'session', kind: 'db', label: 'Session store', at: [-3, 5], info: 'ElastiCache hoặc DynamoDB giữ session.' },
    { id: 'db', kind: 'db', label: 'Database', at: [3, 5], info: 'Database quan hệ dùng chung.' },
    { id: 'lambda', kind: 'function', label: 'Lambda target', at: [8, 5.4], info: 'ALB gọi được Lambda như một target.' },
    { id: 'nlb', kind: 'alb', label: 'NLB', at: [-3, -3], info: 'Network Load Balancer: layer 4, mỗi AZ một IP tĩnh.' },
    { id: 'gwlb', kind: 'alb', label: 'GWLB', at: [8, -3.6], info: 'Gateway Load Balancer: đưa traffic qua dàn firewall ảo.' },
    { id: 'fw', kind: 'guard', label: 'Firewall appliance', at: [8, -6], info: 'Thiết bị bảo mật bên thứ ba chạy trên EC2.' },
  ],
  lessons: [
    {
      id: 'elb-basics',
      title: '1. Load balancer làm gì',
      body: `
## Ba khái niệm
| Khái niệm | Vai trò |
|---|---|
| **Listener** | Nghe một protocol và port (ví dụ HTTPS 443) |
| **Rule** | Quyết định request đi đâu (ALB) |
| **Target group** | Danh sách target cùng cấu hình health check |

Load balancer tạo một **node** ở mỗi AZ được bật. Client hỏi DNS, nhận IP của các node (TTL 60 giây), node chọn một target **healthy** và gửi tới bằng **private IP**. Vì vậy target không cần public IP.

## Scheme
- **Internet-facing**: node có public IP.
- **Internal**: node chỉ có private IP, dùng giữa các tầng.

Kiến trúc nhiều tầng: ALB internet-facing trước tầng web, một load balancer internal trước tầng app.

## Cross-zone load balancing
Mỗi node chia cho target ở **mọi AZ** (bật) hay chỉ **AZ của mình** (tắt).

| Loại | Mặc định |
|---|---|
| ALB | **Luôn bật** ở cấp load balancer (tắt được ở cấp target group) |
| NLB, Gateway LB | **Tắt** |

## Ví dụ số
AZ a có 2 target, AZ b có 8, client chia đều hai node.
- Bật: mỗi target nhận **10%**.
- Tắt: target ở AZ a nhận **25%** mỗi máy, ở AZ b **6,25%**. Hai máy ở AZ a gánh gấp bốn.

## Target phải ở AZ được bật
Target đăng ký ở AZ chưa bật sẽ không nhận traffic. Mỗi AZ đã bật nên có ít nhất một target.

## Giữ IP thật của client
ALB thêm header **X-Forwarded-For**, **X-Forwarded-Proto**, **X-Forwarded-Port**. Ứng dụng đọc X-Forwarded-For thay vì source IP.

## Mẹo đề thi
- "Tải lệch giữa các AZ khi số instance không đều" → bật cross-zone.
- "Instance private phục vụ người dùng internet" → load balancer ở public subnet, target ở private subnet.

## Vì sao cần load balancer
Không có nó, client phải biết địa chỉ từng máy và tự né máy hỏng. Load balancer cho một tên duy nhất, chia tải, che instance khỏi internet và cho phép thêm bớt máy mà client không hề biết. Bản thân Elastic Load Balancing tự scale theo lưu lượng và được AWS vận hành, nên bạn không phải dựng HAProxy trên EC2 rồi tự lo dự phòng cho nó.

## Bẫy thường gặp
- Đăng ký target ở AZ chưa bật rồi thắc mắc không có traffic.
- Cache IP của load balancer trong ứng dụng: IP có thể đổi khi ELB tự scale (với ALB).
`,
      focus: ['alb', 'ec2-a1', 'ec2-b1'],
      adds: ['region', 'vpc', 'az-a', 'az-b', 'pub-a', 'pub-b', 'app-a', 'app-b', 'user', 'internet', 'igw', 'alb', 'ec2-a1', 'ec2-b1'],
      flows: [
        { label: 'Request tới target ở AZ a', path: ['user', 'internet', 'igw', 'alb', 'ec2-a1'], ok: true, note: 'ALB mở kết nối tới private IP của target.' },
        { label: 'Request tới target ở AZ b', path: ['user', 'internet', 'igw', 'alb', 'ec2-b1'], ok: true, note: 'Cross-zone của ALB cho node AZ a gửi sang AZ b.' },
      ],
    },
    {
      id: 'alb',
      title: '2. Application Load Balancer',
      body: `
## Layer 7
ALB hiểu HTTP, HTTPS và gRPC, hỗ trợ HTTP/2 (qua HTTPS) và WebSocket.

## Route theo nội dung
Rule xét theo thứ tự ưu tiên, điều kiện gồm **host**, **path**, **header**, method, query string, source IP. Hành động: forward (kể cả chia trọng số giữa nhiều target group), redirect, trả phản hồi cố định, xác thực người dùng (OIDC hoặc Cognito).

| Ví dụ | Đi đâu |
|---|---|
| api.example.com | Target group API |
| example.com/images/* | Target group ảnh |
| HTTP 80 | Redirect sang HTTPS 443 |
| 10% trọng số | Phiên bản mới (canary) |

## Target type
**instance**, **ip** (container, máy on-premises qua VPN/DX bằng private IP) và **Lambda**.

## TLS
ALB kết thúc TLS bằng chứng chỉ từ ACM, hỗ trợ **SNI** để một listener phục vụ nhiều domain. Cần mã hoá tới target thì dùng target group HTTPS.

## Bảo vệ
Gắn **security group** và **AWS WAF**. Security group của instance chỉ nên nhận từ security group của ALB.

## Không có IP tĩnh
ALB truy cập qua tên DNS. Đối tác bắt allowlist IP cố định: đặt **NLB trước ALB** (target type ALB) hoặc dùng **Global Accelerator**.

## Chi phí (ví dụ US East)
0,0225 USD/giờ cộng **0,008 USD/LCU-giờ**. LCU tính theo chiều cao nhất trong bốn chiều: 25 kết nối mới/giây, 3.000 kết nối active/phút, 1 GB/giờ, 1.000 rule evaluation/giây.

Ví dụ trung bình 3 LCU trong 730 giờ: 16,43 + 3 × 0,008 × 730 = **33,95 USD/tháng**. Gộp nhiều service sau một ALB bằng host/path rule rẻ hơn mỗi service một ALB.

## Mẹo đề thi
- "Route theo URL path hoặc hostname", "microservices/container" → ALB.
- "Gọi Lambda qua HTTP, đã có ALB" → target Lambda.
- "Chặn SQL injection" → WAF gắn vào ALB.

## Weighted target group
Một rule forward tới nhiều target group kèm trọng số. Ví dụ nhóm cũ 90, nhóm mới 10: nếu tỉ lệ lỗi tăng thì đưa trọng số nhóm mới về 0, không phải triển khai lại. Đây là cách làm blue/green hoặc canary ngay trên một ALB.

**Ghép với câu hỏi:** thấy "container chạy port động trên cùng một máy" thì nghĩ tới ALB hoặc NLB với target group đăng ký theo IP và port.

## Bẫy thường gặp
- Chọn ALB khi giao thức là UDP hoặc TCP thuần.
- Hứa IP cố định với ALB.
`,
      focus: ['alb', 'lambda', 'ec2-a1'],
      adds: ['lambda'],
      flows: [
        { label: '/app tới instance', path: ['user', 'internet', 'igw', 'alb', 'ec2-a1'], ok: true, note: 'Path rule chọn target group của web.' },
        { label: '/report tới Lambda', path: ['user', 'internet', 'igw', 'alb', 'lambda'], ok: true, note: 'Target group kiểu Lambda.' },
      ],
    },
    {
      id: 'nlb-gwlb',
      title: '3. Network Load Balancer và Gateway Load Balancer',
      body: `
## NLB: layer 4
Listener TCP, UDP, TLS (và QUIC). Chịu hàng triệu request mỗi giây, độ trễ thấp. Chọn target bằng **flow hash**; một kết nối TCP đi một target suốt vòng đời.

- **Một IP tĩnh mỗi AZ**, gắn được Elastic IP.
- Target: instance, ip, hoặc một **ALB**.
- Là thành phần để công bố dịch vụ qua **PrivateLink**.
- Gắn được security group.

## Gateway Load Balancer
Để triển khai dàn **appliance bảo mật** (firewall, IDS/IPS, kiểm tra gói) một cách trong suốt.
- Hoạt động ở layer 3, nghe mọi IP packet.
- Trao đổi với appliance bằng **GENEVE port 6081**.
- Traffic được dẫn vào bằng **Gateway Load Balancer endpoint** đặt làm next hop trong route table.
- Giữ một flow (5-tuple) luôn qua cùng một appliance.

## Bảng so sánh
| | ALB | NLB | GWLB |
|---|---|---|---|
| Layer | 7 | 4 | 3 |
| Protocol | HTTP, HTTPS, gRPC | TCP, UDP, TLS | IP |
| IP tĩnh | Không | Có | Không |
| Lambda target | Có | Không | Không |
| PrivateLink | Không | Có | Qua GWLB endpoint |
| Giá giờ (ví dụ) | 0,0225 | 0,0225 | 0,0125 |
| Đơn vị năng lực | 0,008 | 0,006 | 0,004 |

**Classic Load Balancer** là thế hệ cũ; thiết kế mới chọn một trong ba loại trên.

## Ví dụ chọn
- Game server UDP, khách hàng cần IP cố định → NLB.
- Mọi traffic vào ra phải qua firewall của hãng thứ ba, firewall tự scale → GWLB.
- API REST nhiều path → ALB.

## Mẹo đề thi
- "Static IP", "UDP", "extreme performance", "non-HTTP" → NLB.
- "Third-party virtual appliances" → GWLB.

## Cách đường đi qua GWLB
Route table của ứng dụng trỏ next hop tới GWLB endpoint. Gói đi vào endpoint, qua GWLB tới một appliance, được kiểm tra, quay lại theo cùng đường rồi mới tới đích. Ứng dụng và appliance có thể ở hai VPC, thậm chí hai account khác nhau. Endpoint và server ứng dụng phải ở hai subnet khác nhau.

**Nhớ nhanh:** ALB nhìn vào nội dung request, NLB nhìn vào kết nối, GWLB không nhìn vào ứng dụng mà chỉ chuyển nguyên gói qua thiết bị kiểm tra. Ba câu này đủ để loại đáp án trong phần lớn tình huống chọn load balancer.

## Bẫy thường gặp
- Tìm path-based routing ở NLB: nó không đọc HTTP.
- Đặt nhiều firewall sau NLB thay vì GWLB rồi phải tự xử lý định tuyến hai chiều.
`,
      focus: ['nlb', 'gwlb', 'fw'],
      adds: ['nlb', 'gwlb', 'fw'],
      flows: [
        { label: 'TCP qua IP tĩnh của NLB', path: ['user', 'internet', 'igw', 'nlb', 'ec2-a1'], ok: true, note: 'Client có thể allowlist IP này.' },
        { label: 'Kiểm tra gói qua firewall', path: ['igw', 'gwlb', 'fw', 'gwlb', 'ec2-b1'], ok: true, note: 'Đi qua appliance rồi mới tới ứng dụng.' },
        { label: 'Gói độc bị appliance loại', path: ['internet', 'igw', 'gwlb', 'fw'], ok: false, note: 'Appliance drop gói nên không tới được ứng dụng.' },
      ],
    },
    {
      id: 'health-checks',
      title: '4. Health check, draining và stickiness',
      body: `
## Health check của target group (ALB, mặc định)
| Thiết lập | Mặc định | Khoảng |
|---|---|---|
| Interval | 30 giây | 5-300 |
| Timeout | 5 giây (Lambda 30) | 2-120 |
| Unhealthy threshold | 2 | 2-10 |
| Healthy threshold | 5 | 2-10 |
| Success code | 200 | 200-499 |

Với mặc định, phát hiện máy hỏng mất khoảng **60 giây** (2 × 30), đưa trở lại mất khoảng **150 giây** (5 × 30). Giảm interval thì phản ứng nhanh hơn.

**Fail open**: nếu **mọi** target đều unhealthy, ALB gửi tới tất cả thay vì không gửi cho ai.

## Health check path
Trang /health nên kiểm phần ứng dụng tự lo được. Nếu nó gọi database dùng chung và database chậm, **mọi** instance cùng bị đánh unhealthy.

## Deregistration delay (connection draining)
Khi gỡ target, load balancer ngừng gửi request mới và chờ request đang chạy, mặc định **300 giây**. Request ngắn thì hạ xuống (ví dụ 30 giây) để deploy và scale in nhanh hơn.

## Slow start
Tăng dần lượng request cho target mới, hợp ứng dụng cần làm nóng cache. Không dùng cùng thuật toán least outstanding requests.

## Thuật toán của ALB
**Round robin** (mặc định), **least outstanding requests** (request nặng nhẹ khác nhau), **weighted random** (có giảm tải target bất thường).

## Sticky session
Gắn client vào một target bằng cookie (của load balancer hoặc của ứng dụng), tối đa 7 ngày. Đổi lại: tải dễ lệch và mất session khi target chết. Ưu tiên đưa session ra ngoài.

## Mẹo đề thi
- "Người dùng bị lỗi giữa chừng khi scale in" → kiểm deregistration delay.
- "Người dùng bị đăng xuất ngẫu nhiên khi có nhiều instance" → sticky session là vá nhanh, lưu session ngoài là giải pháp bền.

## Automatic Target Weights
Một target vẫn qua health check nhưng trả nhiều lỗi 5xx hơn các bạn cùng nhóm sẽ bị ALB đánh dấu **anomalous** (cần ít nhất 3 target khoẻ). Nếu dùng weighted random và bật anomaly mitigation, ALB giảm traffic vào máy đó rồi tăng dần lại khi nó ổn.

## Bẫy thường gặp
- Health check TCP port chỉ chứng tỏ cổng mở, không chứng tỏ ứng dụng trả lời đúng.
- Security group của instance chặn health check từ load balancer.
`,
      focus: ['alb', 'ec2-a1', 'ec2-b1'],
      adds: [],
      flows: [
        { label: 'Health check đạt', path: ['alb', 'ec2-a1'], ok: true, note: 'Target trả 200 nên được nhận traffic.' },
        { label: 'Health check hết giờ', path: ['alb', 'ec2-b1'], ok: false, note: 'Fail đủ số lần liên tiếp thì bị rút khỏi vòng chia tải.' },
      ],
    },
    {
      id: 'asg',
      title: '5. EC2 Auto Scaling group',
      body: `
## Thành phần
- **Launch template**: máy mới trông thế nào. Launch configuration đã lỗi thời: không hỗ trợ instance type mới, và account tạo từ 1/10/2024 không tạo được.
- **Min, desired, max**: giới hạn số máy.
- **Subnet ở nhiều AZ**: nhóm cố cân bằng đều giữa các AZ.
- **Target group**: máy mới tự đăng ký, máy bị gỡ tự deregister.

Auto Scaling không tính phí riêng; bạn trả cho resource nó tạo ra.

## Health check của nhóm
| Loại | Phát hiện |
|---|---|
| EC2 status check (luôn bật) | Máy chết, lỗi phần cứng |
| **ELB** (phải bật) | Ứng dụng không trả lời |
| VPC Lattice, EBS, custom | Theo nguồn tương ứng |

Không bật ELB health check thì instance có ứng dụng chết vẫn nằm trong nhóm: load balancer ngừng gửi nhưng **không ai thay máy**.

**Grace period**: thời gian bỏ qua lỗi health check cho máy mới. Tạo bằng console mặc định 300 giây; tạo bằng CLI/SDK mặc định **0**.

## Ví dụ cân bằng
min 2, desired 4, max 10 trên 2 AZ: mỗi AZ 2 máy. Một AZ hỏng, nhóm launch bù ở AZ còn lại tới đủ 4.

## Ai bị terminate trước khi scale in
1. AZ đang có nhiều máy nhất.
2. Máy dùng launch template cũ.
3. Máy gần mốc tính giờ kế tiếp, rồi ngẫu nhiên.

Cần giữ máy đang làm việc dài: bật **scale-in protection**.

## Tự phục hồi một máy
min = max = desired = 1 trên nhiều AZ: máy hỏng được thay, kể cả khi mất AZ.

## Mẹo đề thi
- "Ứng dụng treo nhưng instance vẫn running, muốn tự thay" → bật ELB health check cho ASG.
- "Máy mới bị terminate liên tục khi đang khởi động" → tăng grace period.

## Launch template có phiên bản
Mỗi lần đổi AMI hay instance type là một phiên bản mới. Nhóm có thể trỏ vào phiên bản cụ thể, Default hoặc Latest. Trỏ phiên bản cụ thể thì thay đổi có kiểm soát và quay lui được. Máy đang chạy giữ cấu hình cũ cho tới khi bị thay.

## Bẫy thường gặp
- Nghĩ stop một instance trong nhóm để sửa: nhóm coi là hỏng và thay ngay. Dùng Standby hoặc suspend process.
- Đặt max bằng desired rồi trông chờ scale out.
`,
      focus: ['asg', 'lt', 'ec2-a1', 'ec2-a2', 'ec2-b1', 'ec2-b2'],
      adds: ['asg', 'lt', 'ec2-a2', 'ec2-b2'],
      flows: [
        { label: 'Launch template sinh máy mới', path: ['lt', 'asg', 'ec2-a2'], ok: true, note: 'Máy mới được đăng ký vào target group.' },
        { label: 'ALB chia cho cả bốn máy', path: ['alb', 'ec2-b2'], ok: true, note: 'Chỉ sau khi qua health check.' },
      ],
    },
    {
      id: 'policies',
      title: '6. Scaling policy',
      body: `
## Các cách scale
| Cách | Khi nào |
|---|---|
| **Target tracking** | Giữ một metric quanh giá trị đích, như điều hoà nhiệt độ. Lựa chọn mặc định nên dùng |
| **Step scaling** | Muốn thêm nhiều hay ít tuỳ mức vượt ngưỡng |
| Simple scaling | Kiểu cũ, có cooldown (mặc định 300 giây); không khuyến nghị |
| **Scheduled** | Biết trước giờ cao điểm |
| **Predictive** | Tải lặp theo ngày/tuần, máy khởi động lâu |
| Manual | Đổi desired bằng tay |

## Target tracking
Metric dựng sẵn: CPU trung bình, network in/out, **ALBRequestCountPerTarget**. Metric phải tỉ lệ nghịch với số máy; tổng request của ALB hay latency **không** phù hợp. Nhiều policy cùng lúc: scale out khi **bất kỳ** cái nào đòi, scale in khi **tất cả** đồng ý.

## Ví dụ số
4 máy, CPU trung bình 75%, đích 50%. Cần khoảng 4 × 75 / 50 = **6 máy**.

## Scale theo hàng đợi
Dùng **backlog per instance**, không dùng số message thô. Chấp nhận độ trễ 100 giây, mỗi message xử lý 0,5 giây → mỗi máy gánh được 200 message. Queue có 2.000 message và đang chạy 4 máy (500 mỗi máy) → cần 10 máy.

## Thời gian làm nóng
**Default instance warmup**: máy mới chưa được tính vào metric cho tới khi ổn định, tránh scale quá tay. Không bật sẵn; nên đặt (thử 300 giây rồi chỉnh).

## Độ nhạy metric
EC2 mặc định gửi metric **5 phút**; bật **detailed monitoring** để có 1 phút. **Memory không có sẵn**, phải cài CloudWatch agent.

## Mẹo đề thi
- "Giữ CPU quanh 40%" → target tracking.
- "Tăng tải đúng 9 giờ sáng thứ Hai" → scheduled.
- "Mẫu lặp hằng ngày, boot 10 phút" → predictive (kết hợp target tracking).

## Scale out nhanh, scale in chậm
Thêm thừa máy chỉ tốn tiền, thiếu máy thì người dùng chịu lỗi. Target tracking cố ý thu nhỏ từ tốn và chặn scale in khi máy mới còn đang làm nóng. Scheduled action đổi min, max hoặc desired tại một thời điểm; dùng nó để nâng **min** trước sự kiện, rồi để dynamic scaling xử lý phần còn lại.

## Bẫy thường gặp
- Scale worker theo CPU khi việc chủ yếu chờ I/O.
- Chỉ dùng reactive scaling cho đỉnh tải dốc đứng đã biết trước.
`,
      focus: ['cw', 'asg', 'queue'],
      adds: ['cw', 'queue'],
      flows: [
        { label: 'Metric CPU kích hoạt scale out', path: ['ec2-a1', 'cw', 'asg', 'ec2-a2'], ok: true, note: 'CloudWatch alarm gọi policy.' },
        { label: 'Backlog queue kích hoạt thêm worker', path: ['queue', 'cw', 'asg', 'ec2-b2'], ok: true, note: 'Metric tuỳ biến: số message chia số máy.' },
      ],
    },
    {
      id: 'lifecycle',
      title: '7. Lifecycle hook, warm pool, instance refresh',
      body: `
## Lifecycle hook
Giữ instance ở trạng thái chờ để làm việc riêng:

| Lúc | Trạng thái | Việc thường làm |
|---|---|---|
| Launch | Pending:Wait | Cài phần mềm, nạp cấu hình, đăng ký hệ thống |
| Terminate | Terminating:Wait | Đẩy log, rút việc dở |

Mặc định chờ **1 giờ**, gia hạn bằng heartbeat; làm xong thì gọi complete để đi tiếp. Sự kiện gửi được tới EventBridge, SNS, SQS.

## Warm pool
Máy **khởi tạo sẵn** nằm cạnh nhóm để scale out nhanh.

| Trạng thái trong pool | Trả tiền | Vào phục vụ |
|---|---|---|
| Stopped | EBS | Nhanh |
| Hibernated | EBS (gồm RAM) | Nhanh hơn, RAM còn |
| Running | Cả instance | Nhanh nhất, không khuyến khích |

Kích thước mặc định = max - desired. Cạn pool thì launch nguội. Không dùng với Spot trong mixed instances group.

## Instance refresh
Thay dần instance khi đổi AMI hay user data, giữ tỉ lệ khoẻ tối thiểu, có **checkpoint** và **rollback**. Đây là cách cập nhật nhóm; sửa launch template không tự đổi máy đang chạy.

## Mixed instances group
Trộn **On-Demand và Spot**, nhiều instance type. Đặt base On-Demand cho phần nền, phần trên chia tỉ lệ; Spot dùng **price-capacity-optimized**.

## Ví dụ số
Nhóm desired 4, max 10 → warm pool 6 máy stopped. Ổ 30 GB mỗi máy, giả định 0,08 USD/GB-tháng: 6 × 30 × 0,08 = **14,40 USD/tháng**, đổi lấy việc scale out không phải chờ 10 phút cài đặt.

## Mẹo đề thi
- "Lấy log trước khi instance bị terminate" → lifecycle hook.
- "Boot rất lâu, cần scale nhanh mà không over-provision" → warm pool.
- "Triển khai AMI mới, không downtime" → instance refresh.

## Hook khác health check
Hook kiểm soát **khi nào** máy được coi là sẵn sàng hoặc được phép biến mất; health check quyết định **máy có phải bị thay** không. Nếu đã dùng hook lúc launch, máy chỉ vào InService sau khi khởi tạo xong, nên grace period có thể đặt thấp. Khi script khởi tạo lỗi, trả kết quả ABANDON để bỏ máy đó thay vì đưa máy hỏng vào phục vụ.

## Bẫy thường gặp
- Dùng user data để xử lý lúc terminate: user data không chạy lúc đó.
- Quên complete lifecycle action khiến máy treo tới hết giờ.
`,
      focus: ['asg', 'warm', 'lt'],
      adds: ['warm'],
      flows: [
        { label: 'Scale out lấy máy từ warm pool', path: ['warm', 'asg', 'ec2-a2'], ok: true, note: 'Bỏ qua phần lớn thời gian khởi tạo.' },
        { label: 'Triển khai AMI mới', path: ['lt', 'asg', 'ec2-b1'], ok: true, note: 'Instance refresh thay dần từng đợt.' },
      ],
    },
    {
      id: 'stateless',
      title: '8. Thiết kế stateless và tính sẵn sàng',
      body: `
## Vì sao stateless
Auto Scaling tạo và huỷ máy bất cứ lúc nào. Dữ liệu chỉ nằm trên một máy sẽ mất theo nó.

| Trạng thái | Đưa đi đâu |
|---|---|
| Session đăng nhập | ElastiCache, DynamoDB, hoặc token ký (JWT) |
| File người dùng tải lên | S3 (hoặc EFS nếu cần file system) |
| Dữ liệu nghiệp vụ | RDS, Aurora, DynamoDB |
| Log, metric | CloudWatch |
| Việc đang xử lý | SQS |

## Lợi ích
Thay máy tự do, không cần sticky session, chạy được Spot, scale in an toàn.

## Kiến trúc chuẩn
ALB ở 2-3 AZ → Auto Scaling group ở private subnet → session store và database Multi-AZ.

## Tính công suất chịu lỗi AZ
Cần 6 máy để gánh đỉnh, muốn mất 1 AZ vẫn đủ ngay (static stability):

| Số AZ | Máy mỗi AZ | Tổng | Dư |
|---|---|---|---|
| 2 | 6 | 12 | 100% |
| 3 | 3 | 9 | 50% |

Ba AZ rẻ hơn. Nếu chỉ chạy 6 và trông vào Auto Scaling bù, sẽ thiếu công suất trong lúc launch, mà lúc sự cố capacity cũng có thể khan.

## Tách tầng bằng queue
Web ghi việc vào SQS, worker trong một Auto Scaling group riêng xử lý. Đỉnh tải làm queue dài ra thay vì làm sập web; worker scale theo backlog.

## Tiết kiệm
Scale in đúng lúc; phần nền mua Savings Plans; phần dao động On-Demand và Spot; nhiều service chung một ALB.

## Mẹo đề thi
- "Ứng dụng phải scale ngang nhưng đang lưu session trong memory" → chuyển session ra ElastiCache hoặc DynamoDB.
- "File upload lúc thấy lúc không" → đang lưu trên đĩa cục bộ, chuyển sang S3/EFS.

## Kiểm tra bằng câu hỏi
Trước khi bật Auto Scaling, tự hỏi: nếu terminate ngay một máy bất kỳ thì người dùng có mất gì không? Nếu có (giỏ hàng, file, job đang chạy) thì còn trạng thái cần đưa ra ngoài. Cũng nên thử thật: terminate một máy trong giờ thấp điểm và xem tỉ lệ lỗi cùng thời gian phục hồi.

**Đỉnh tải đã biết trước:** kết hợp ba thứ, nâng min bằng scheduled action trước giờ mở bán, giữ target tracking cho phần vượt dự kiến, và để queue làm đệm cho việc ghi xuống database. Database thường là tầng không co giãn kịp nhất.

## Bẫy thường gặp
- Dùng EBS cho file dùng chung giữa nhiều AZ: volume thuộc một AZ.
- Tin sticky session thay được việc lưu trạng thái ngoài máy.
`,
      focus: ['session', 'db', 'ec2-a1', 'ec2-b1'],
      adds: ['data-a', 'data-b', 'session', 'db'],
      flows: [
        { label: 'Đọc session từ kho chung', path: ['alb', 'ec2-a1', 'session'], ok: true, note: 'Request sau vào máy nào cũng được.' },
        { label: 'Máy ở AZ b dùng cùng session', path: ['alb', 'ec2-b1', 'session'], ok: true, note: 'Không cần sticky.' },
        { label: 'Máy mới tìm session trên đĩa máy cũ', path: ['ec2-b2', 'ec2-a1'], ok: false, note: 'Trạng thái cục bộ không chia sẻ được.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'app-hang',
      title: 'Ứng dụng treo nhưng máy vẫn chạy',
      question: 'Tiến trình web trên App 1 bị deadlock. Ai phát hiện, ai thay máy?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'ALB chia tải', path: ['alb', 'ec2-a1'], ok: true, note: 'Health check trả 200.' }],
          explanation: 'Cả hai lớp đều thấy máy khoẻ.',
        },
        {
          label: 'Ứng dụng treo, ASG chỉ dùng EC2 check',
          failed: ['ec2-a1'],
          flows: [
            { label: 'Health check fail', path: ['alb', 'ec2-a1'], ok: false, note: 'ALB rút máy khỏi vòng chia tải.' },
            { label: 'Các máy còn lại gánh', path: ['alb', 'ec2-b1'], ok: true, note: 'Công suất giảm một phần.' },
          ],
          explanation: 'EC2 status check vẫn đạt nên Auto Scaling không thay. Máy hỏng nằm đó mãi.',
        },
        {
          label: 'Bật ELB health check',
          failed: [],
          flows: [{ label: 'Máy mới thay vào', path: ['lt', 'asg', 'ec2-a1'], ok: true, note: 'Nhóm terminate máy unhealthy và launch máy khác.' }],
          explanation: 'Nhớ grace period đủ dài để máy mới không bị giết trong lúc khởi động.',
        },
      ],
    },
    {
      id: 'az-loss',
      title: 'Mất một AZ',
      question: 'AZ a ngừng. Traffic và số máy thay đổi thế nào?',
      steps: [
        {
          label: 'Trước sự cố',
          failed: [],
          flows: [{ label: 'Traffic cả hai AZ', path: ['user', 'internet', 'igw', 'alb', 'ec2-a1'], ok: true, note: 'Bốn máy chia đều.' }],
          explanation: 'Mỗi AZ hai máy.',
        },
        {
          label: 'AZ a chết',
          failed: ['az-a', 'pub-a', 'app-a', 'data-a', 'ec2-a1', 'ec2-a2', 'session'],
          flows: [{ label: 'Chỉ còn AZ b', path: ['user', 'internet', 'igw', 'alb', 'ec2-b1'], ok: true, note: 'Hai máy gánh toàn bộ.' }],
          explanation: 'Nhóm launch bù ở AZ b. Session store trong sa bàn chỉ nằm ở AZ a nên người dùng mất phiên: kho trạng thái cũng phải nhiều AZ.',
        },
        {
          label: 'Đã bù ở AZ b',
          failed: ['az-a', 'pub-a', 'app-a', 'data-a', 'ec2-a1', 'ec2-a2', 'session'],
          flows: [{ label: 'Máy bù nhận tải', path: ['asg', 'ec2-b2'], ok: true, note: 'Khi AZ a hồi phục nhóm sẽ cân bằng lại.' }],
          explanation: 'Trong thời gian chờ launch, công suất thiếu. Muốn không thiếu phải chạy dư sẵn.',
        },
      ],
    },
    {
      id: 'spike',
      title: 'Hàng đợi phình to',
      question: 'Việc đổ vào nhanh gấp nhiều lần khả năng xử lý. Hệ thống phản ứng thế nào?',
      steps: [
        {
          label: 'Tải bình thường',
          failed: [],
          flows: [{ label: 'Worker lấy việc', path: ['queue', 'ec2-b1'], ok: true, note: 'Backlog mỗi máy dưới ngưỡng.' }],
          explanation: 'Queue gần như rỗng.',
        },
        {
          label: 'Backlog tăng',
          failed: [],
          flows: [{ label: 'Scale out theo backlog', path: ['queue', 'cw', 'asg', 'ec2-b2'], ok: true, note: 'Thêm worker tới khi backlog per instance về đích.' }],
          explanation: 'Không việc nào mất: chúng chờ trong queue trong thời gian máy mới khởi động.',
        },
        {
          label: 'Một worker chết giữa chừng',
          failed: ['ec2-b1'],
          flows: [{ label: 'Worker khác nhận lại việc', path: ['queue', 'ec2-b2'], ok: true, note: 'Message chưa xoá hiện lại sau visibility timeout.' }],
          explanation: 'Worker chỉ xoá message sau khi làm xong, và việc phải chạy lại được an toàn.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'scaling-q01',
      domain: 3,
      stem: 'Cần gửi /api tới một nhóm service và /static tới nhóm khác, chung một tên miền. Chọn gì?',
      options: ['Network Load Balancer với hai listener', 'Application Load Balancer với path rule', 'Gateway Load Balancer với hai target group', 'Route 53 weighted record cho hai nhóm máy'],
      answer: [1],
      why: [
        'NLB không đọc đường dẫn HTTP.',
        'Rule theo path là tính năng layer 7 của ALB.',
        'GWLB dành cho appliance mạng.',
        'DNS không nhìn thấy URL path.',
      ],
    },
    {
      id: 'scaling-q02',
      domain: 3,
      stem: 'Dịch vụ dùng UDP, khách hàng phải allowlist một địa chỉ IP cố định cho mỗi AZ. Chọn gì?',
      options: ['NLB gắn Elastic IP', 'Application Load Balancer gắn Elastic IP', 'CloudFront distribution đặt trước EC2', 'Gateway Load Balancer có IP công cộng'],
      answer: [0],
      why: [
        'NLB hỗ trợ UDP và IP tĩnh mỗi AZ.',
        'ALB không hỗ trợ UDP và không gắn được Elastic IP.',
        'CloudFront phục vụ HTTP và không cho IP cố định theo AZ.',
        'GWLB dùng cho appliance, không phải điểm vào công cộng.',
      ],
    },
    {
      id: 'scaling-q03',
      domain: 1,
      stem: 'Mọi traffic vào VPC phải qua dàn firewall của hãng thứ ba, firewall tự co giãn và trong suốt với ứng dụng. Chọn gì?',
      options: ['ALB đặt trước các instance chạy firewall', 'NLB đặt giữa hai lớp public và private', 'Gateway Load Balancer cùng GWLB endpoint', 'NAT gateway trỏ sang các firewall instance'],
      answer: [2],
      why: [
        'ALB chỉ xử lý HTTP và đổi kết nối.',
        'NLB không đóng vai next hop trong suốt cho mọi gói IP.',
        'Được thiết kế cho chèn appliance vào đường đi.',
        'NAT gateway không chuyển tiếp qua appliance.',
      ],
    },
    {
      id: 'scaling-q04',
      domain: 2,
      stem: 'Instance trong Auto Scaling group trả lỗi 500 liên tục, ALB đã ngừng gửi request nhưng máy không được thay. Làm gì?',
      options: ['Tăng max capacity của nhóm lên gấp đôi', 'Giảm deregistration delay về 0 giây', 'Bật sticky session trên target group', 'Bật ELB health check cho Auto Scaling group'],
      answer: [3],
      why: [
        'Thêm trần không thay máy hỏng.',
        'Chỉ ảnh hưởng lúc gỡ target.',
        'Không liên quan việc thay máy.',
        'Khi đó kết quả của load balancer khiến nhóm thay máy.',
      ],
    },
    {
      id: 'scaling-q05',
      domain: 2,
      stem: 'Ứng dụng mất 5 phút khởi động. Sau khi bật ELB health check, nhóm liên tục terminate máy mới. Sửa thế nào?',
      options: ['Tăng health check grace period cho đủ', 'Chuyển sang simple scaling có cooldown', 'Giảm interval health check còn 5 giây', 'Tắt cross-zone load balancing trên ALB'],
      answer: [0],
      why: [
        'Bỏ qua lỗi trong lúc máy còn khởi động.',
        'Cooldown không ngăn thay máy unhealthy.',
        'Còn làm máy bị đánh hỏng sớm hơn.',
        'Không liên quan thời gian khởi động.',
      ],
    },
    {
      id: 'scaling-q06',
      domain: 3,
      stem: 'Muốn giữ CPU trung bình của nhóm quanh 50% với ít cấu hình nhất. Chọn policy nào?',
      options: ['Scheduled scaling theo giờ trong ngày', 'Target tracking scaling theo CPU', 'Simple scaling với một CloudWatch alarm', 'Manual scaling khi nhận được email'],
      answer: [1],
      why: [
        'Không phản ứng theo tải thực.',
        'Chỉ cần đặt đích, nhóm tự tạo alarm và tính số máy.',
        'Phải tự tạo alarm, có cooldown, kém hơn.',
        'Cần người thao tác.',
      ],
    },
    {
      id: 'scaling-q07',
      domain: 3,
      stem: 'Tải tăng mạnh đúng 8 giờ mỗi sáng theo mẫu lặp hằng ngày, máy mất 10 phút để sẵn sàng. Cách nào tốt nhất?',
      options: ['Hạ ngưỡng target tracking xuống 10% CPU', 'Chạy cố định số máy đỉnh suốt cả ngày', 'Predictive scaling kết hợp target tracking', 'Step scaling với bước tăng thật lớn'],
      answer: [2],
      why: [
        'Luôn thừa máy mà vẫn phản ứng trễ.',
        'Lãng phí ngoài giờ cao điểm.',
        'Dự báo để launch trước, target tracking xử lý phần lệch.',
        'Vẫn chỉ phản ứng sau khi tải đã tăng.',
      ],
    },
    {
      id: 'scaling-q08',
      domain: 2,
      stem: 'Worker trong Auto Scaling group xử lý message từ SQS, mỗi message mất khá lâu và chủ yếu chờ I/O. Nên scale theo gì?',
      options: ['Average CPUUtilization của cả nhóm', 'Số request mỗi target từ một ALB', 'Tổng số message đã gửi vào queue', 'Số message chờ chia cho số instance'],
      answer: [3],
      why: [
        'CPU thấp dù hàng việc dài.',
        'Worker không nhận request từ ALB.',
        'Không phản ánh phần tồn đọng so với công suất.',
        'Backlog per instance tỉ lệ đúng với số máy cần.',
      ],
    },
    {
      id: 'scaling-q09',
      domain: 3,
      stem: 'Người dùng phải đăng nhập lại mỗi khi request rơi vào instance khác. Yêu cầu chịu được mất instance. Giải pháp?',
      options: ['Lưu session ở ElastiCache hoặc DynamoDB', 'Bật sticky session với thời hạn 7 ngày', 'Tăng deregistration delay của target group', 'Chuyển sang một instance thật lớn duy nhất'],
      answer: [0],
      why: [
        'Session sống độc lập với instance.',
        'Instance chết vẫn mất session.',
        'Chỉ giúp request đang chạy.',
        'Tạo single point of failure.',
      ],
    },
    {
      id: 'scaling-q10',
      domain: 2,
      stem: 'Trước khi một instance bị terminate do scale in, phải đẩy log còn lại lên S3. Dùng gì?',
      options: ['User data script chạy lúc máy sắp tắt', 'Lifecycle hook lúc Terminating', 'Scale-in protection cho tất cả máy', 'Instance refresh có thêm checkpoint'],
      answer: [1],
      why: [
        'User data chạy lúc khởi động.',
        'Giữ máy ở Terminating:Wait tới khi làm xong.',
        'Ngăn scale in chứ không xử lý log.',
        'Dùng để triển khai cấu hình mới.',
      ],
    },
    {
      id: 'scaling-q11',
      domain: 4,
      stem: 'Web stateless cần luôn có 4 máy, đỉnh lên 12 máy, muốn rẻ nhưng không sập khi Spot bị thu hồi. Cấu hình?',
      options: ['Toàn bộ Spot với một instance type duy nhất', 'Toàn bộ On-Demand với max capacity là 12', 'Mixed group: nền On-Demand, phần thêm chủ yếu Spot', 'Bốn Dedicated Host cộng thêm Spot khi cần'],
      answer: [2],
      why: [
        'Có thể mất cả nền cùng lúc.',
        'An toàn nhưng không tận dụng Spot.',
        'Nền ổn định, phần dao động rẻ; nền mua được Savings Plans.',
        'Dedicated Host đắt và không cần thiết.',
      ],
    },
    {
      id: 'scaling-q12',
      domain: 3,
      stem: 'NLB trải hai AZ, AZ a có 2 target, AZ b có 6. Hai máy ở AZ a quá tải. Sửa thế nào?',
      options: ['Bật cross-zone load balancing cho NLB', 'Bật sticky session theo source IP', 'Giảm interval health check ở AZ a', 'Thêm một listener TCP thứ hai cho NLB'],
      answer: [0],
      why: [
        'NLB mặc định tắt cross-zone nên mỗi AZ nhận một nửa tải.',
        'Stickiness có thể làm lệch thêm.',
        'Không thay đổi cách chia.',
        'Listener mới không đổi phân phối giữa AZ.',
      ],
    },
    {
      id: 'scaling-q13',
      domain: 2,
      stem: 'Chọn HAI thay đổi giúp ứng dụng web chịu được mất một AZ.',
      options: ['Auto Scaling group trải subnet ở nhiều AZ', 'Dùng instance size lớn hơn trong một AZ', 'Đặt ALB ở nhiều AZ có target healthy', 'Bật detailed monitoring cho các instance', 'Lưu session trên EBS của từng instance'],
      answer: [0, 2],
      why: [
        'Đúng: còn máy ở AZ khác và được bù.',
        'Vẫn chết cùng AZ.',
        'Đúng: điểm vào và target vẫn còn.',
        'Chỉ tăng độ mịn metric.',
        'EBS thuộc một AZ, session mất theo.',
      ],
    },
    {
      id: 'scaling-q14',
      domain: 3,
      stem: 'Chọn HAI cách rút ngắn thời gian để instance mới gánh tải khi scale out.',
      options: ['Dùng warm pool với instance ở trạng thái stopped', 'Tăng deregistration delay lên 600 giây', 'Chuyển sang launch configuration cho gọn', 'Đặt phần mềm nặng sẵn trong AMI', 'Tăng cooldown của simple scaling policy'],
      answer: [0, 3],
      why: [
        'Đúng: đã khởi tạo trước.',
        'Chỉ làm gỡ target lâu hơn.',
        'Launch configuration đã lỗi thời và không làm nhanh hơn.',
        'Đúng: giảm việc phải làm lúc boot.',
        'Làm scale chậm hơn.',
      ],
    },
  ],
};
