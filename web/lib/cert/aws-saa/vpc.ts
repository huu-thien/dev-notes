// Chặng mạng VPC của SAA-C03. Số liệu tra từ docs.aws.amazon.com và trang giá AWS ngày 2026-12-23.
// Giá là ví dụ công bố cho một Region (chủ yếu US East), thay đổi theo Region và thời gian.
import type { Stage } from '../types';

export const VPC: Stage = {
  id: 'vpc',
  title: 'Mạng: VPC và kết nối',
  summary: 'Dựng từng lớp một VPC ba tầng trên hai AZ, rồi nối nó ra internet, AWS service, VPC khác và on-premises.',
  nodes: [
    { id: 'region', kind: 'region', label: 'Region', at: [1.5, 1.5], size: [17, 17], info: 'Khu vực địa lý gồm nhiều **Availability Zone**. Một VPC nằm trọn trong một Region.' },
    { id: 'vpc', kind: 'vpc', label: 'VPC 10.0.0.0/16', at: [0, 1], size: [10, 13], info: 'Mạng ảo cô lập của bạn. CIDR 10.0.0.0/16 = 65.536 địa chỉ, trải trên mọi AZ của Region.' },
    { id: 'az-a', kind: 'az', label: 'AZ a', at: [-2.5, 1.25], size: [4.2, 11.5], info: 'Một hoặc nhiều data center với nguồn điện và mạng độc lập.' },
    { id: 'az-b', kind: 'az', label: 'AZ b', at: [2.5, 1.25], size: [4.2, 11.5], info: 'AZ thứ hai. Hạ tầng nhân đôi ở đây để chịu được sự cố mất một AZ.' },
    { id: 'pub-a', kind: 'subnet-public', label: 'Public 10.0.0.0/24', at: [-2.5, -2.5], size: [3.8, 3], info: 'Subnet nằm trong **một** AZ. Là public vì route table của nó có đường tới Internet Gateway.' },
    { id: 'pub-b', kind: 'subnet-public', label: 'Public 10.0.1.0/24', at: [2.5, -2.5], size: [3.8, 3], info: 'Public subnet ở AZ b, cho ALB và NAT gateway.' },
    { id: 'app-a', kind: 'subnet-private', label: 'App 10.0.16.0/20', at: [-2.5, 1.25], size: [3.8, 3.5], info: 'Private subnet cho tầng ứng dụng. /20 = 4.091 IP dùng được.' },
    { id: 'app-b', kind: 'subnet-private', label: 'App 10.0.32.0/20', at: [2.5, 1.25], size: [3.8, 3.5], info: 'Private subnet tầng ứng dụng ở AZ b.' },
    { id: 'db-sub-a', kind: 'subnet-private', label: 'Data 10.0.48.0/24', at: [-2.5, 5], size: [3.8, 3], info: 'Subnet cô lập cho database: không có default route ra ngoài.' },
    { id: 'db-sub-b', kind: 'subnet-private', label: 'Data 10.0.49.0/24', at: [2.5, 5], size: [3.8, 3], info: 'Subnet database ở AZ b. DB subnet group của RDS cần subnet ở nhiều AZ.' },
    { id: 'ec2-a', kind: 'ec2', label: 'App server A', at: [-2.5, 1.25], info: 'EC2 chỉ có private IP (ví dụ 10.0.16.10).' },
    { id: 'ec2-b', kind: 'ec2', label: 'App server B', at: [2.5, 1.25], info: 'Bản sao của app server ở AZ b, thường do Auto Scaling group quản lý.' },
    { id: 'db-a', kind: 'db', label: 'DB primary', at: [-2.5, 5], info: 'RDS primary, nhận đọc và ghi.' },
    { id: 'db-b', kind: 'db', label: 'DB standby', at: [2.5, 5], info: 'Multi-AZ standby: replicate đồng bộ, tự lên thay khi primary hỏng.' },
    { id: 'rt-public', kind: 'route', label: 'Route table public', at: [-1.2, -2.2], info: '10.0.0.0/16 → local\n\n0.0.0.0/0 → Internet Gateway' },
    { id: 'rt-app-a', kind: 'route', label: 'Route table app A', at: [-3.9, 0.1], info: '10.0.0.0/16 → local\n\n0.0.0.0/0 → NAT gateway A (sau khi có NAT)' },
    { id: 'rt-app-b', kind: 'route', label: 'Route table app B', at: [3.9, 0.1], info: '10.0.0.0/16 → local\n\n0.0.0.0/0 → NAT gateway B (sau khi có NAT)' },
    { id: 'internet', kind: 'internet', label: 'Internet', at: [0, -8.8], info: 'Mạng công cộng bên ngoài AWS Region của bạn.' },
    { id: 'user', kind: 'user', label: 'Người dùng', at: [-3, -8.8], info: 'Client truy cập ứng dụng qua HTTPS.' },
    { id: 'igw', kind: 'igw', label: 'Internet Gateway', at: [0, -5.5], info: 'Cửa ra internet của VPC. Mở rộng ngang, dự phòng sẵn, không tính phí riêng. Mỗi VPC gắn tối đa một cái.' },
    { id: 'alb', kind: 'alb', label: 'ALB', at: [0, -3.4], info: 'Application Load Balancer internet-facing, có node ở public subnet của cả hai AZ.' },
    { id: 'nat-a', kind: 'nat', label: 'NAT GW A', at: [-3.2, -2.5], info: 'Zonal NAT gateway đặt ở public subnet A, gắn Elastic IP.' },
    { id: 'nat-b', kind: 'nat', label: 'NAT GW B', at: [3.2, -2.5], info: 'Zonal NAT gateway của AZ b.' },
    { id: 'nacl-app', kind: 'guard', label: 'NACL', at: [-1.1, 0], info: 'Network ACL ở ranh giới subnet: **stateless**, có cả allow và deny, xét rule theo số từ nhỏ đến lớn.' },
    { id: 'sg-app', kind: 'guard', label: 'Security group', at: [-1, 2], info: 'Firewall ở network interface: **stateful**, chỉ có rule allow.' },
    { id: 'gwep', kind: 'endpoint', label: 'Gateway endpoint', at: [5, 2.8], info: 'Đích trong route table để tới S3 hoặc DynamoDB cùng Region. Không tính phí.' },
    { id: 'ifep', kind: 'endpoint', label: 'Interface endpoint', at: [-3.6, 2.6], info: 'Network interface có private IP, dùng AWS PrivateLink. Tính phí theo giờ và theo GB.' },
    { id: 's3', kind: 'service', label: 'Amazon S3', at: [7.6, 2.8], info: 'Dịch vụ Regional, nằm ngoài VPC của bạn.' },
    { id: 'aws-api', kind: 'service', label: 'SQS / SSM API', at: [7.6, 0.8], info: 'AWS service gọi qua API endpoint công cộng, hoặc qua interface endpoint.' },
    { id: 'vpc2', kind: 'vpc', label: 'VPC B 10.1.0.0/16', at: [8, 6], size: [3.4, 3], info: 'VPC của team khác. CIDR không được trùng nếu muốn peering.' },
    { id: 'peer-app', kind: 'ec2', label: 'Service B', at: [8, 6], info: 'Ứng dụng trong VPC B.' },
    { id: 'pcx', kind: 'route', label: 'VPC peering', at: [5.6, 6], info: 'Kết nối 1-1 giữa hai VPC. Không transitive.' },
    { id: 'vpc3', kind: 'vpc', label: 'VPC C 10.2.0.0/16', at: [8, -4.5], size: [3.4, 3], info: 'VPC shared services.' },
    { id: 'vpc3-app', kind: 'ec2', label: 'Shared service', at: [8, -4.5], info: 'Dịch vụ dùng chung trong VPC C.' },
    { id: 'tgw', kind: 'tgw', label: 'Transit Gateway', at: [7.5, -1.4], info: 'Router trung tâm cấp Region cho nhiều VPC, VPN và Direct Connect.' },
    { id: 'onprem', kind: 'onprem', label: 'Data center 192.168.0.0/16', at: [-8.8, 1.5], info: 'Mạng on-premises của công ty, có customer gateway device.' },
    { id: 'vpn', kind: 'service', label: 'Site-to-Site VPN', at: [-6.2, -0.2], info: 'Hai tunnel IPsec đi qua internet.' },
    { id: 'vgw', kind: 'igw', label: 'Virtual private gateway', at: [-5, 1.5], info: 'Đầu VPN hoặc Direct Connect phía AWS, gắn vào một VPC.' },
    { id: 'dx', kind: 'service', label: 'Direct Connect location', at: [-8.4, 4.5], info: 'Đường truyền riêng từ mạng của bạn tới AWS, không đi qua internet công cộng.' },
    { id: 'remote', kind: 'user', label: 'Nhân viên từ xa', at: [-8.8, -4], info: 'Laptop cài VPN client dùng OpenVPN, ở nhà hoặc đang đi công tác.' },
    { id: 'cvpn', kind: 'endpoint', label: 'Client VPN endpoint', at: [-6.2, -3.2], info: 'Đầu nhận phiên VPN do AWS quản lý, liên kết với subnet trong VPC.' },
  ],
  lessons: [
    {
      id: 'cidr-subnet',
      title: '1. VPC, CIDR và subnet',
      body: `
## Bức tranh lớn
**VPC** là mạng ảo riêng trong **một Region**, trải qua mọi AZ. **Subnet** là một dải IP cắt ra từ VPC và nằm trọn trong **một AZ**, không kéo qua AZ khác được.

## CIDR: đọc nhanh
Ký hiệu /n nghĩa là n bit đầu cố định, số địa chỉ = 2^(32 - n).

| Prefix | Tổng IP | IP dùng được trong subnet |
|---|---|---|
| /28 | 16 | 11 |
| /27 | 32 | 27 |
| /24 | 256 | 251 |
| /20 | 4.096 | 4.091 |
| /16 | 65.536 | 65.531 |

- VPC và subnet IPv4 đều nhận từ **/16 đến /28**.
- AWS giữ **5 địa chỉ** ở mỗi subnet. Với 10.0.0.0/24: .0 (network), .1 (VPC router), .2 (dành cho DNS), .3 (để dành), .255 (broadcast, VPC không hỗ trợ broadcast).
- Nên dùng dải RFC 1918: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16.

## Sửa được gì sau khi tạo
- **Không** nới hay thu CIDR đã có.
- **Được** gắn thêm secondary CIDR (quota mặc định 5 block IPv4 mỗi VPC, tính cả primary, tăng được tới 50). Primary CIDR không gỡ được.
- Các subnet không được chồng dải lên nhau.

## Thiết kế mẫu trên sa bàn
| Tầng | AZ a | AZ b | Ghi chú |
|---|---|---|---|
| Public | 10.0.0.0/24 | 10.0.1.0/24 | ALB, NAT |
| App | 10.0.16.0/20 | 10.0.32.0/20 | EC2, container: cần nhiều IP |
| Data | 10.0.48.0/24 | 10.0.49.0/24 | RDS, cache |

Quota mặc định đáng nhớ: 5 VPC mỗi Region, 200 subnet mỗi VPC (đều tăng được).

## Ví dụ số
Cần một subnet chứa 30 server. /27 chỉ còn 27 IP dùng được, **không đủ**; phải chọn /26 (59 IP).

## IPv6 (biết để loại đáp án)
Địa chỉ IPv6 là globally unique. VPC nhận block /44 đến /60, subnet /44 đến /64, theo bước 4 bit. VPC luôn phải có IPv4 CIDR, còn IPv6 là gắn thêm.

## Mẹo đề thi
- "Sẽ nối với on-premises hoặc VPC khác" → chọn CIDR **không trùng** ngay từ đầu, vì sau này peering và routing không xử lý được dải trùng.
- "Hết IP trong VPC" → gắn thêm secondary CIDR rồi tạo subnet mới, không phải dựng lại VPC.

## Bẫy thường gặp
- Trừ 2 IP như mạng truyền thống. Trên AWS là trừ **5**.
- Nghĩ một subnet trải 2 AZ. Muốn HA phải có ít nhất 2 subnet ở 2 AZ.
- Application Load Balancer cần subnet tối thiểu /27 và còn ít nhất 8 IP trống ở mỗi AZ.
`,
      focus: ['vpc', 'az-a', 'az-b', 'pub-a', 'app-a', 'db-sub-a'],
      adds: ['region', 'vpc', 'az-a', 'az-b', 'pub-a', 'pub-b', 'app-a', 'app-b', 'db-sub-a', 'db-sub-b', 'ec2-a', 'db-a'],
      flows: [
        { label: 'App gọi database trong cùng VPC', path: ['ec2-a', 'db-a'], ok: true, note: 'Mọi subnet trong một VPC đã có route local với nhau; security group vẫn phải cho phép cổng database.' },
      ],
    },
    {
      id: 'route-table',
      title: '2. Route table',
      body: `
## Route table làm gì
Mỗi route gồm **destination** (CIDR hoặc prefix list) và **target** (local, Internet Gateway, NAT gateway, peering, Transit Gateway, virtual private gateway, endpoint, network interface).

- Mỗi subnet gắn đúng **một** route table. Một route table dùng chung được cho nhiều subnet.
- Subnet không gắn tường minh sẽ dùng **main route table**.
- Route **local** (CIDR của VPC) luôn có sẵn, nên các subnet trong VPC thấy nhau.

## Public, private, isolated chỉ khác nhau ở route
| Loại subnet | Default route 0.0.0.0/0 |
|---|---|
| Public | Internet Gateway |
| Private | NAT gateway (chỉ đi ra) |
| Isolated | Không có |

Không có ô tick "public subnet" nào. Tên gọi là hệ quả của route table.

## Chọn route nào khi trùng
1. **Longest prefix match**: route cụ thể nhất thắng.
2. Cùng prefix: **static** thắng **propagated**.
3. Giữa các propagated cùng prefix: Direct Connect (BGP) trước, rồi VPN static, rồi VPN BGP.

Ví dụ route table:

| Destination | Target |
|---|---|
| 10.0.0.0/16 | local |
| 10.1.0.0/16 | peering |
| 0.0.0.0/0 | NAT gateway |

Gói tới 10.1.4.7 đi **peering** (/16 cụ thể hơn /0). Gói tới 8.8.8.8 đi NAT. Gói tới 10.0.49.20 đi local.

## Quota
200 route table mỗi VPC; 500 route không propagated mỗi bảng (tăng được tới 1.000); 100 route propagated mỗi bảng (không tăng được, cần nhiều hơn thì quảng bá default route).

## Thực hành tốt
- Để main route table **không có** đường ra internet. Subnet mới quên gắn bảng sẽ mặc định an toàn.
- Mỗi AZ một route table riêng cho private subnet, để trỏ tới NAT của chính AZ đó.

## Mẹo đề thi
"Instance trong public subnet có public IP nhưng không ra internet được" → kiểm theo thứ tự: route tới IGW, IGW đã attach, security group, NACL (cả hai chiều).

## Bẫy thường gặp
- Sửa main route table để mở internet: mọi subnet chưa gắn bảng đều thành public.
- Tưởng security group có thể thay route. Không có route thì gói không đi, dù security group mở toang.
- Peering đã **active** nhưng quên thêm route ở **cả hai** VPC.
`,
      focus: ['rt-public', 'rt-app-a', 'rt-app-b'],
      adds: ['rt-public', 'rt-app-a', 'rt-app-b', 'ec2-b'],
      flows: [
        { label: 'Route local giữa hai AZ', path: ['ec2-b', 'rt-app-b', 'db-a'], ok: true, note: '10.0.48.x thuộc 10.0.0.0/16 nên khớp route local.' },
        { label: 'Private subnet chưa có default route', path: ['ec2-a', 'rt-app-a'], ok: false, note: 'Đích ngoài VPC không khớp route nào nên gói bị bỏ.' },
      ],
    },
    {
      id: 'internet-gateway',
      title: '3. Internet Gateway và đường vào công cộng',
      body: `
## Internet Gateway (IGW)
Thành phần gắn vào VPC, mở rộng ngang và dự phòng sẵn: **không** phải điểm nghẽn băng thông, không cần "một IGW mỗi AZ". Mỗi VPC gắn tối đa một IGW. Bản thân IGW không tính phí; bạn trả phí data transfer và phí public IPv4.

## Bốn điều kiện để một instance nói chuyện với internet (IPv4)
| Điều kiện | Kiểm ở đâu |
|---|---|
| IGW đã attach vào VPC | VPC |
| Route 0.0.0.0/0 tới IGW | Route table của subnet |
| Instance có public IPv4 hoặc Elastic IP | Instance / network interface |
| Cho phép traffic | Security group và NACL |

Instance **không biết** public IP của mình: IGW làm NAT 1:1 giữa public và private IP.

## Public IPv4 tốn tiền
Mỗi public IPv4 bị tính khoảng **0,005 USD/giờ**, đang dùng hay không đều tính (khoảng 3,65 USD/tháng). 20 instance có public IP ≈ 73 USD/tháng, trong khi đặt sau một ALB thì không instance nào cần.

## Kiến trúc chuẩn cho web
Chỉ **ALB** ở public subnet; app và database ở private subnet. ALB bắt buộc bật **ít nhất 2 AZ**. Security group của app chỉ nhận traffic từ security group của ALB.

## Vào instance private để quản trị
| Cách | Đặc điểm |
|---|---|
| Bastion host | Thêm server public, mở SSH, phải vá lỗi và quản key |
| Systems Manager Session Manager | Không cần mở inbound port, không cần public IP, quản quyền bằng IAM, log được phiên |

Đề hỏi "least operational overhead" và "không mở port 22" → Session Manager.

## Chặn tập trung: VPC Block Public Access
Cấu hình cấp account theo Region, chặn traffic qua internet gateway bất kể route table hay security group viết gì. Chế độ **bidirectional** chặn cả hai chiều; **ingress-only** chỉ cho đi ra qua NAT gateway và egress-only internet gateway. Có thể tạo exclusion cho VPC hoặc subnet.

## IPv6
Địa chỉ IPv6 đã là public. Muốn đi ra mà không ai gọi vào được: **egress-only internet gateway** (chỉ cho IPv6, không tính phí riêng).

## Bẫy thường gặp
- Gán public IP cho instance trong subnet không có route tới IGW: vẫn không ra được.
- Đặt database ở public subnet "rồi chặn bằng security group": sai nguyên tắc phân tầng.
`,
      focus: ['internet', 'igw', 'alb', 'rt-public'],
      adds: ['internet', 'user', 'igw', 'alb'],
      flows: [
        { label: 'HTTPS vào ứng dụng qua ALB', path: ['user', 'internet', 'igw', 'alb', 'ec2-a', 'db-a'], ok: true, note: 'Client chỉ thấy ALB; app server nhận kết nối từ private IP của ALB.' },
        { label: 'Gọi thẳng app server từ internet', path: ['user', 'internet', 'igw'], ok: false, note: 'App server không có public IP nên IGW không có gì để dịch địa chỉ tới.' },
      ],
    },
    {
      id: 'nat',
      title: '4. NAT gateway và NAT instance',
      body: `
## Bài toán
Server private cần tải bản vá, gọi API bên thứ ba, nhưng internet **không được chủ động** kết nối vào. NAT cho phép đi ra và nhận lại phản hồi.

## Zonal NAT gateway (kiểu truyền thống)
- Đặt trong **public subnet** của một AZ, gắn Elastic IP; route của private subnet trỏ 0.0.0.0/0 vào nó.
- Dự phòng **trong một AZ**. AZ đó chết thì nó chết theo → mỗi AZ một NAT, route trỏ cùng AZ.
- Băng thông 5 Gbps, tự scale tới **100 Gbps**; 1 triệu, tới 10 triệu packet/giây.
- Mỗi IP chịu **55.000 kết nối đồng thời tới cùng một đích**; gắn tối đa 8 IP.
- Hỗ trợ TCP, UDP, ICMP. **Không** gắn được security group; NACL của subnet vẫn áp dụng, NAT dùng port 1024-65535.

## Regional NAT gateway (mới, công bố 11/2025)
Một NAT gateway ID cho cả VPC, **tự mở rộng theo AZ có workload**, không cần public subnet để đặt nó, tới 32 IP mỗi AZ. Lưu ý: mở sang AZ mới có thể mất tới **60 phút** (trong lúc đó traffic đi chéo AZ), và **không hỗ trợ private NAT**. Phí giờ tính theo số AZ đang hoạt động.

## NAT gateway và NAT instance
| Tiêu chí | NAT gateway | NAT instance |
|---|---|---|
| Vận hành | AWS quản lý | Tự vá, tự làm failover |
| Băng thông | Tới 100 Gbps | Theo instance type |
| Security group | Không | Có |
| Port forwarding, làm bastion | Không | Làm được |
| Source/destination check | Không liên quan | Phải **tắt** |

## Chi phí (ví dụ US East)
0,045 USD/giờ ≈ 32,85 USD/tháng mỗi NAT, cộng **0,045 USD/GB** xử lý. Hai NAT và 1.000 GB: 65,70 + 45 = 110,70 USD/tháng.

## Đường không được hỗ trợ
- VPC B → peering → NAT ở VPC A → internet: **không**.
- On-premises qua virtual private gateway → NAT: **không** (qua Transit Gateway thì được).

## Mẹo đề thi
- "Highly available, ít vận hành" → NAT gateway ở **mỗi AZ** (hoặc regional NAT gateway), không phải NAT instance.
- "IPv6 chỉ đi ra" → egress-only internet gateway, không phải NAT gateway.
- IPv6-only cần gọi dịch vụ IPv4 → NAT64 trên NAT gateway kết hợp DNS64.

## Bẫy thường gặp
- Đặt zonal NAT gateway kiểu public trong private subnet: không ra được internet.
- Dùng NAT để tải S3 hàng TB: tốn phí xử lý vô ích, hãy dùng gateway endpoint.
`,
      focus: ['nat-a', 'nat-b', 'rt-app-a', 'rt-app-b', 'igw'],
      adds: ['nat-a', 'nat-b'],
      flows: [
        { label: 'App server tải bản vá', path: ['ec2-a', 'rt-app-a', 'nat-a', 'igw', 'internet'], ok: true, note: 'NAT đổi source IP thành địa chỉ của nó, IGW đổi tiếp sang Elastic IP.' },
        { label: 'AZ b đi qua NAT của chính nó', path: ['ec2-b', 'rt-app-b', 'nat-b', 'igw', 'internet'], ok: true, note: 'Không có traffic chéo AZ, AZ a chết cũng không ảnh hưởng.' },
        { label: 'Internet chủ động gọi qua NAT', path: ['internet', 'igw', 'nat-a'], ok: false, note: 'NAT chỉ cho phản hồi của kết nối khởi tạo từ bên trong.' },
      ],
    },
    {
      id: 'sg-nacl',
      title: '5. Security group và network ACL',
      body: `
## So sánh phải thuộc
| | Security group | Network ACL |
|---|---|---|
| Áp dụng ở | Network interface (resource) | Ranh giới subnet |
| Trạng thái | **Stateful**: phản hồi tự được phép | **Stateless**: phải cho phép cả chiều về |
| Loại rule | Chỉ allow | Allow và deny |
| Cách xét | Gộp tất cả rule rồi quyết định | Theo số rule tăng dần, khớp là dừng |
| Nguồn/đích | CIDR, prefix list, **security group khác** | Chỉ CIDR |

## Mặc định
- Security group mới tạo: không có inbound (chặn hết chiều vào), outbound cho tất cả.
- **Default NACL** của VPC: cho phép hết. **Custom NACL** mới: chặn hết cho tới khi thêm rule.
- Rule cuối dấu * của NACL là deny, không xoá được.

## Ephemeral port: nguồn của đa số lỗi NACL
Client chọn source port ngẫu nhiên, phản hồi quay về đúng port đó.

| Client | Dải port |
|---|---|
| Linux (nhiều kernel, gồm Amazon Linux) | 32768-61000 |
| Windows Server 2008 trở lên | 49152-65535 |
| ELB, NAT gateway, Lambda | 1024-65535 |

Web server nhận 443: NACL cần **inbound 443** và **outbound 1024-65535**.

## Ví dụ xét rule
| Rule | Nguồn | Hành động |
|---|---|---|
| 90 | 203.0.113.0/24 | DENY |
| 100 | 0.0.0.0/0 port 443 | ALLOW |

IP 203.0.113.7 bị chặn vì khớp 90 trước. Đảo số (deny ở 110) thì rule deny **không bao giờ** có tác dụng với port 443.

## Chuỗi security group ba tầng
ALB nhận 443 từ 0.0.0.0/0 → app nhận 8080 **từ SG của ALB** → DB nhận 5432 **từ SG của app**. Scale thêm instance không phải sửa rule.

## Quota
60 rule inbound và 60 outbound mỗi security group; 5 security group mỗi network interface (tối đa 16); tích hai số không quá 1.000. NACL mặc định 20 rule mỗi chiều, tối đa 40.

## Không lọc được bằng SG hay NACL
DNS của Amazon (địa chỉ VPC+2), DHCP, instance metadata, Time Sync. Lọc DNS dùng Route 53 Resolver DNS Firewall.

## Công cụ liên quan
**VPC Flow Logs** ghi metadata luồng IP (không ghi payload) ra CloudWatch Logs, S3 hoặc Data Firehose. **Reachability Analyzer** phân tích cấu hình để chỉ ra thành phần đang chặn. Lọc theo domain hoặc IPS → **AWS Network Firewall**; chống SQL injection ở tầng HTTP → **AWS WAF**.

## Mẹo đề thi và bẫy
- "Chặn một IP cụ thể" → NACL (security group không có deny). Sau ALB, app subnet chỉ thấy IP của ALB, nên rule deny IP client phải đặt ở NACL của **public subnet** hoặc dùng AWS WAF.
- Viết rule deny trong security group: không tồn tại.
- Inbound đúng mà vẫn timeout: thiếu outbound ephemeral trên NACL.
`,
      focus: ['nacl-app', 'sg-app', 'ec2-a'],
      adds: ['nacl-app', 'sg-app'],
      flows: [
        { label: 'ALB → app qua NACL rồi security group', path: ['alb', 'nacl-app', 'sg-app', 'ec2-a'], ok: true, note: 'Cả hai lớp đều phải cho phép chiều vào.' },
        { label: 'Phản hồi bị NACL outbound chặn', path: ['ec2-a', 'sg-app', 'nacl-app'], ok: false, note: 'Security group tự cho phản hồi đi ra, nhưng NACL thiếu rule outbound ephemeral port.' },
        { label: 'App B thử SSH sang App A', path: ['ec2-b', 'nacl-app', 'sg-app'], ok: false, note: 'Default NACL cho qua nhưng security group không có rule inbound 22 nên gói bị bỏ.' },
      ],
    },
    {
      id: 'vpc-endpoint',
      title: '6. VPC endpoint và PrivateLink',
      body: `
## Vấn đề
S3, DynamoDB, SQS... có API endpoint công cộng. Từ private subnet, mặc định bạn phải đi NAT → IGW. **VPC endpoint** giữ traffic trên mạng AWS, không cần IGW hay NAT.

## Gateway endpoint và interface endpoint
| | Gateway endpoint | Interface endpoint |
|---|---|---|
| Dịch vụ | **Chỉ S3 và DynamoDB** | Hầu hết AWS service (gồm cả S3, DynamoDB) |
| Cơ chế | Route tới prefix list | Network interface có private IP (PrivateLink) |
| Kiểm soát | Route table, endpoint policy | Security group, endpoint policy, private DNS |
| Gọi từ on-premises | **Không** | Có (qua VPN hoặc DX) |
| Gọi từ VPC khác qua peering/TGW | Không | Có |
| Giá | **Miễn phí** | Theo giờ mỗi ENI + theo GB |

Gateway endpoint chỉ tới service **cùng Region**. Bạn chọn route table nào thì subnet của bảng đó mới dùng endpoint.

## Ví dụ chi phí
10 TB (10.000 GB) từ private subnet tới S3 cùng Region mỗi tháng:

| Đường đi | Phí xử lý |
|---|---|
| NAT gateway (0,045 USD/GB) | khoảng 450 USD |
| Interface endpoint (0,01 USD/GB) | khoảng 100 USD + phí giờ |
| Gateway endpoint | **0 USD** |

Interface endpoint ở 2 AZ với giá ví dụ 0,01 USD/giờ/ENI ≈ 14,60 USD/tháng cho **mỗi service**.

## Siết quyền
- **Endpoint policy**: giới hạn principal, action, resource đi qua endpoint (ví dụ chỉ bucket của công ty, chống đẩy dữ liệu ra ngoài).
- **Bucket policy** với điều kiện **aws:sourceVpce**: bucket chỉ nhận request từ endpoint đó. Cẩn thận: cách này chặn luôn truy cập từ Console.
- Gateway endpoint: security group outbound phải cho 443 tới prefix list của service.

## PrivateLink cho dịch vụ của chính bạn
Nhà cung cấp đặt **NLB** (hoặc Gateway Load Balancer cho appliance) làm endpoint service; khách tạo interface endpoint trong VPC của họ. Chỉ lộ **một service**, một chiều, và **CIDR trùng nhau vẫn dùng được**, khác hẳn peering.

## Mẹo đề thi
- "Private subnet truy cập S3, rẻ nhất / không qua internet" → gateway endpoint.
- "On-premises truy cập S3 qua Direct Connect bằng private IP" → interface endpoint.
- "Chia sẻ một API cho hàng trăm VPC khách, có thể trùng CIDR" → PrivateLink.

## Bẫy thường gặp
- Tạo gateway endpoint nhưng quên gắn route table của private subnet.
- Endpoint policy cho phép không đồng nghĩa có quyền: IAM và bucket policy vẫn phải cho phép.
- Interface endpoint không trả lời ping.
`,
      focus: ['gwep', 'ifep', 's3', 'aws-api'],
      adds: ['gwep', 'ifep', 's3', 'aws-api'],
      flows: [
        { label: 'S3 qua gateway endpoint', path: ['ec2-a', 'rt-app-a', 'gwep', 's3'], ok: true, note: 'Route prefix list cụ thể hơn 0.0.0.0/0 nên thắng đường NAT.' },
        { label: 'SQS/SSM qua interface endpoint', path: ['ec2-a', 'ifep', 'aws-api'], ok: true, note: 'Private DNS trỏ tên service về private IP của endpoint.' },
        { label: 'Bucket ngoài danh sách bị endpoint policy chặn', path: ['ec2-a', 'rt-app-a', 'gwep'], ok: false, note: 'Endpoint policy không cho phép resource đó.' },
      ],
    },
    {
      id: 'peering-tgw',
      title: '7. VPC peering và Transit Gateway',
      body: `
## VPC peering
Kết nối **1-1** giữa hai VPC, cùng hoặc khác account, cùng hoặc khác Region. Dùng private IP, không có thiết bị trung gian làm điểm nghẽn.

Giới hạn cần nhớ:
- **Không transitive**: A-B và A-C không cho B nói chuyện với C.
- **Không trùng CIDR** (kể cả chỉ trùng một secondary block).
- **Không edge-to-edge**: không mượn IGW, NAT, VPN, Direct Connect hay gateway endpoint của VPC bên kia.
- Phải thêm route ở **cả hai** phía.
- Quota 50 peering active mỗi VPC (tăng tới 125).
- Cùng Region thì tham chiếu được security group bên kia.

Nối đủ mọi cặp n VPC cần n(n-1)/2 kết nối: 4 VPC = 6, **10 VPC = 45**, 50 VPC = 1.225.

## Transit Gateway (TGW)
Router trung tâm cấp Region theo mô hình **hub and spoke**. Gắn (attachment): VPC, VPN, Direct Connect gateway, TGW Connect, và peering tới TGW Region khác.

- Transitive qua route table của TGW.
- Nhiều TGW route table để **cách ly** (ví dụ prod không thấy dev, cả hai cùng thấy shared services).
- Mỗi AZ cần khai một subnet trong attachment; resource ở AZ không được bật sẽ không tới được TGW.
- Tới 5.000 attachment; băng thông tới 100 Gbps mỗi VPC attachment mỗi AZ; MTU 8500.
- **ECMP** cộng băng thông nhiều VPN tunnel (cần BGP).
- Chia sẻ cho account khác bằng **AWS RAM**.
- **Appliance mode** khi đặt firewall stateful, để chiều đi và về qua cùng một AZ.

## Chọn cái nào
| Tình huống | Chọn |
|---|---|
| 2-3 VPC, dữ liệu rất lớn, muốn rẻ | Peering |
| Nhiều VPC + on-premises, quản trị tập trung | Transit Gateway |
| Chỉ lộ một service, có thể trùng CIDR | PrivateLink |
| Nhiều account cùng dùng chung một mạng | VPC sharing (AWS RAM chia sẻ subnet) |

## Chi phí
Peering không có phí giờ; traffic cùng AZ miễn phí, khác AZ hoặc khác Region trả phí data transfer. TGW (ví dụ US East): khoảng 0,05 USD/giờ mỗi attachment và 0,02 USD/GB. 3 VPC, 10 TB/tháng qua TGW ≈ 109,50 USD phí attachment + 200 USD xử lý.

## Mẹo đề thi
- "Hàng chục VPC, giảm operational overhead" → Transit Gateway.
- "Hai VPC, sao chép hàng trăm TB, tiết kiệm nhất" → peering.
- "Nối các Region qua hub" → TGW peering (chỉ static route).

## Bẫy thường gặp
- Nghĩ tạo peering xong là chạy: còn thiếu route, security group, và bật DNS resolution nếu muốn hostname trả private IP.
- Dùng "VPC trung chuyển" với peering: không hoạt động.
`,
      focus: ['pcx', 'tgw', 'vpc2', 'vpc3'],
      adds: ['vpc2', 'peer-app', 'pcx', 'vpc3', 'vpc3-app', 'tgw'],
      flows: [
        { label: 'Peering trực tiếp A ↔ B', path: ['ec2-b', 'pcx', 'peer-app'], ok: true, note: 'Cần route ở cả hai VPC.' },
        { label: 'A tới C qua Transit Gateway', path: ['ec2-a', 'tgw', 'vpc3-app'], ok: true, note: 'TGW route table quyết định attachment nào thấy nhau.' },
        { label: 'B mượn internet của A qua peering', path: ['peer-app', 'pcx'], ok: false, note: 'Edge-to-edge routing không được hỗ trợ.' },
      ],
    },
    {
      id: 'vpn-dx',
      title: '8. Hybrid: Site-to-Site VPN và Direct Connect',
      body: `
## Site-to-Site VPN
IPsec **qua internet**. Phía bạn: customer gateway device (khai báo bằng resource customer gateway). Phía AWS: **virtual private gateway** (một VPC) hoặc **Transit Gateway** (nhiều VPC).

- Mỗi connection có **2 tunnel** để dự phòng.
- Mỗi tunnel chuẩn tới **1,25 Gbps**; tunnel băng thông lớn tới **5 Gbps** (chỉ với Transit Gateway hoặc Cloud WAN).
- Tăng tổng băng thông: nhiều connection/tunnel trên TGW với **ECMP** (cần BGP). Virtual private gateway không cộng băng thông kiểu này.
- Dựng trong vài phút đến vài giờ. Phí theo giờ (ví dụ connection dùng tunnel chuẩn khoảng 0,05 USD/giờ) + data transfer out.
- **Accelerated VPN** dùng Global Accelerator để vào mạng AWS sớm hơn.

## AWS Direct Connect (DX)
Đường cáp riêng từ mạng bạn tới DX location, không đi internet công cộng: băng thông và độ trễ ổn định.

| | Dedicated | Hosted |
|---|---|---|
| Cung cấp | AWS cấp nguyên port | Qua AWS Direct Connect Partner |
| Tốc độ | 1, 10, 100, 400 Gbps | 50 Mbps đến 25 Gbps |

**DX không mã hoá mặc định.** Cần mã hoá: chạy **IPsec VPN trên DX**, hoặc **MACsec** (layer 2, chỉ dedicated 10/100/400 Gbps tại một số địa điểm).

## Virtual interface (VIF)
| VIF | Tới đâu |
|---|---|
| Private | Private IP trong VPC (qua VGW hoặc Direct Connect gateway) |
| Public | Public endpoint của AWS service (ví dụ S3) |
| Transit | Transit Gateway qua Direct Connect gateway |

**Direct Connect gateway** cho một kết nối đi tới VPC ở nhiều Region.

## Độ tin cậy
Một đường DX là một điểm lỗi đơn.

| Mức | Thiết kế |
|---|---|
| Tiết kiệm | 1 DX + VPN dự phòng |
| Dev/test | 2 connection trên 2 thiết bị, **1** location |
| High resiliency | Connection ở **nhiều** location |
| Maximum resiliency | Nhiều location, mỗi nơi trên thiết bị riêng |

## Ví dụ chọn
Chuyển 50 TB qua đường 1 Gbps mất khoảng 50.000 GB × 8 / 1 Gbps = 400.000 giây ≈ **4,6 ngày** khi chạy hết công suất. Cần trong tuần này và chưa có DX thì không kịp đặt DX.

## Mẹo đề thi
- "Nhanh, rẻ, mã hoá, chấp nhận độ trễ biến động" → VPN.
- "Băng thông ổn định, lưu lượng lớn lâu dài" → DX.
- "DX + mã hoá end-to-end tới VPC" → VPN over DX.
- "Dự phòng DX rẻ nhất" → Site-to-Site VPN.

## Bẫy thường gặp
- Chọn DX khi đề nói cần kết nối **trong vài ngày**: DX cần cấp port và kéo cross-connect.
- Nghĩ DX tự mã hoá vì là đường riêng.
`,
      focus: ['onprem', 'vpn', 'dx', 'vgw'],
      adds: ['onprem', 'vpn', 'vgw', 'dx'],
      flows: [
        { label: 'On-premises → VPC qua VPN', path: ['onprem', 'vpn', 'vgw', 'ec2-a'], ok: true, note: 'Mã hoá IPsec, đi qua internet.' },
        { label: 'On-premises → VPC qua Direct Connect', path: ['onprem', 'dx', 'vgw', 'ec2-a'], ok: true, note: 'Private VIF; ổn định nhưng không tự mã hoá.' },
        { label: 'On-premises dùng gateway endpoint', path: ['onprem', 'dx', 'vgw', 'gwep'], ok: false, note: 'Gateway endpoint chỉ phục vụ traffic phát sinh trong VPC. Dùng interface endpoint hoặc public VIF.' },
      ],
    },
    {
      id: 'high-availability',
      title: '9. High availability cho mạng ba tầng',
      body: `
## Nguyên tắc
Tìm từng **single point of failure** rồi nhân đôi ở AZ khác. Thành phần Regional thì AWS lo; thành phần zonal thì bạn lo.

| Thành phần | Phạm vi | Bạn cần làm |
|---|---|---|
| IGW, gateway endpoint | VPC / Region, dự phòng sẵn | Không cần nhân đôi |
| Regional NAT gateway | Tự theo AZ | Lưu ý thời gian mở rộng |
| Zonal NAT gateway | 1 AZ | Mỗi AZ một cái, route riêng |
| Subnet, EC2 | 1 AZ | Auto Scaling group nhiều AZ |
| ALB | Node theo AZ đã bật | Bật ít nhất 2 AZ, có target ở mỗi AZ |
| Interface endpoint | ENI theo subnet | Chọn subnet ở nhiều AZ |
| RDS | 1 AZ nếu Single-AZ | Bật Multi-AZ |
| TGW attachment | AZ được khai báo | Bật nhiều AZ |
| DX | 1 đường | Đường thứ hai hoặc VPN |

## RDS Multi-AZ: hai kiểu
| | Multi-AZ DB instance | Multi-AZ DB cluster |
|---|---|---|
| Standby | 1, **không** đọc được | 2, **đọc được** |
| Mục tiêu | Failover | Failover và thêm khả năng đọc |

**Read replica** là chuyện khác: replicate bất đồng bộ để scale đọc, không phải cơ chế failover tự động của Multi-AZ.

## Tính dư công suất (static stability)
Cần tối thiểu 4 instance để gánh tải. Muốn mất 1 AZ vẫn đủ ngay:

| Số AZ | Instance mỗi AZ | Tổng |
|---|---|---|
| 2 | 4 | 8 |
| 3 | 2 | 6 |

Ba AZ tốn ít hơn mà vẫn chịu được mất một AZ. Nếu chỉ chạy 4 và trông vào Auto Scaling bù, sẽ có khoảng thời gian thiếu công suất.

## Vượt ra ngoài một Region
VPC không trải qua Region. Muốn DR đa Region: dựng VPC thứ hai bằng CloudFormation (CIDR không trùng), replicate dữ liệu, rồi chuyển traffic bằng **Route 53 failover** hoặc **Global Accelerator**. Nhớ nâng service quota ở Region dự phòng trước.

## Stateless
Đừng giữ session trên đĩa EC2. Đưa sang ElastiCache hoặc DynamoDB để instance chết không mất phiên, và không cần sticky session.

## Mẹo đề thi
- "Chịu lỗi một AZ" → đọc kỹ xem **mọi** tầng đã ở 2 AZ chưa, kể cả NAT và database.
- "Ứng dụng cũ không sửa được, chỉ chạy một instance" → Auto Scaling group min 1 max 1 trên nhiều AZ để tự thay; dữ liệu để ngoài instance.

## Bẫy thường gặp
- Hai instance cùng một AZ không phải HA.
- Một NAT dùng chung: app ở AZ khác vẫn sống nhưng mất đường ra.
- Nghĩ Multi-AZ instance standby giúp giảm tải đọc.
`,
      focus: ['az-a', 'az-b', 'nat-a', 'nat-b', 'db-a', 'db-b', 'alb'],
      adds: ['db-b'],
      flows: [
        { label: 'Request được phục vụ ở AZ b', path: ['user', 'internet', 'igw', 'alb', 'ec2-b', 'db-a'], ok: true, note: 'App ở AZ b vẫn ghi vào primary ở AZ a; có một chặng chéo AZ.' },
        { label: 'Đọc trực tiếp từ standby', path: ['ec2-b', 'db-b'], ok: false, note: 'Standby của Multi-AZ DB instance không nhận kết nối đọc.' },
      ],
    },
    {
      id: 'network-cost',
      title: '10. Tối ưu chi phí mạng',
      body: `
## Cái gì bị tính tiền
| Traffic / thành phần | Tính phí (giá ví dụ US East) |
|---|---|
| Internet → AWS | Miễn phí |
| AWS → internet | Theo GB (có 100 GB miễn phí mỗi tháng) |
| Giữa 2 AZ, private IP | Khoảng 0,01 USD/GB **mỗi chiều** |
| Trong cùng AZ, private IP | Miễn phí |
| Giữa 2 Region | Theo GB ở Region gửi |
| NAT gateway | ~0,045 USD/giờ + 0,045 USD/GB |
| Public IPv4 | ~0,005 USD/giờ mỗi địa chỉ |
| Interface endpoint | Giờ mỗi ENI + ~0,01 USD/GB |
| Gateway endpoint | Miễn phí |
| TGW | Giờ mỗi attachment + ~0,02 USD/GB |
| IGW, route table, SG, NACL, peering (phí giờ) | Không |

Lưu ý: một số service tự replicate giữa AZ không tính riêng (ví dụ replication của RDS Multi-AZ), nên luôn kiểm trang giá của service.

## Ví dụ tổng hợp
Mỗi tháng: 2 zonal NAT, 5 TB (5.000 GB) qua NAT, trong đó 4 TB là S3.

| | Trước | Sau khi thêm gateway endpoint |
|---|---|---|
| Phí giờ NAT | 65,70 | 65,70 |
| Phí xử lý | 225,00 | 45,00 |
| Tổng | 290,70 USD | 110,70 USD |

Tiết kiệm 180 USD/tháng, không tốn gì thêm, chỉ sửa route table.

## Một NAT hay NAT mỗi AZ
| | 1 NAT | NAT mỗi AZ |
|---|---|---|
| Phí giờ | Thấp | Nhân theo số AZ |
| Traffic chéo AZ | Có | Không |
| Chịu mất AZ | Không | Có |

**Production** → mỗi AZ. **Dev/test** chấp nhận gián đoạn → một NAT là đáp án "most cost-effective".

## Danh sách rà soát
1. S3, DynamoDB đi gateway endpoint.
2. Service khác gọi nhiều → so phí interface endpoint với NAT.
3. Giữ traffic "ồn ào" trong cùng AZ khi có thể, nhưng không đánh đổi HA.
4. Phục vụ nội dung ra internet qua **CloudFront** để cache ở edge, giảm tải origin.
5. Bỏ public IPv4 thừa, đặt instance sau load balancer.
6. Dữ liệu rất lớn giữa 2-3 VPC → peering thay TGW.
7. Đổ dữ liệu lớn thường xuyên về on-premises → Direct Connect có giá data transfer out thấp hơn internet.

## Công cụ
**Cost Explorer** xem chi phí theo usage type; **Cost and Usage Report** xuống từng dòng (các mục DataTransfer-Regional-Bytes là traffic chéo AZ); **AWS Budgets** cảnh báo; **VPC Flow Logs** tìm ai đang đẩy dữ liệu qua NAT.

## Bẫy thường gặp
- Chọn "rẻ nhất" mà phá yêu cầu HA trong đề.
- Dùng public IP để hai instance trong VPC gọi nhau: trả phí và đi vòng không cần thiết.
`,
      focus: ['nat-a', 'nat-b', 'gwep', 's3'],
      adds: [],
      flows: [
        { label: 'Đắt: tải S3 qua NAT', path: ['ec2-a', 'nat-a', 'igw', 's3'], ok: true, note: 'Chạy được nhưng mỗi GB chịu phí xử lý NAT.' },
        { label: 'Rẻ: tải S3 qua gateway endpoint', path: ['ec2-a', 'gwep', 's3'], ok: true, note: 'Không phí endpoint, không phí NAT.' },
      ],
    },
    {
      id: 'client-vpn',
      title: '11. AWS Client VPN: truy cập từ xa',
      body: `

## Hai loại VPN, đừng lẫn
| | Client VPN | Site-to-Site VPN |
|---|---|---|
| Nối | **Từng người dùng** (laptop) vào mạng | **Cả mạng** văn phòng, data center vào AWS |
| Giao thức | OpenVPN (TLS) | IPsec |
| Phía khách | Phần mềm VPN client | Customer gateway device |

**AWS Client VPN** là remote access VPN được quản lý: bạn không phải dựng và scale máy chủ VPN trên EC2.

## Các mảnh cấu hình
1. **Client VPN endpoint** trong cùng Region với VPC, kèm **client CIDR** (/12 đến /22, không trùng VPC, tạo xong không đổi được).
2. **Target network association**: gắn subnet. Gắn subnet ở nhiều AZ để HA và tăng số phiên.
3. **Authorization rule**: ai được tới mạng đích nào. Thiếu rule thì kết nối được VPN vẫn không vào được gì.
4. **Route** trong route table của endpoint cho đích ngoài VPC.
5. **Security group** của tài nguyên phải cho phép traffic từ security group của Client VPN.

## Xác thực
| Cách | Dựa trên |
|---|---|
| Mutual authentication | Chứng chỉ client |
| Active Directory | User trong AD (qua AWS Directory Service) |
| SAML federation | IdP, single sign-on |

Server certificate trong **ACM** luôn bắt buộc. Kết hợp được mutual với AD hoặc SAML. Phân quyền theo nhóm cần AD hoặc SAML.

## Full tunnel và split tunnel
Mặc định **mọi** traffic của máy đi qua VPN (full tunnel). Bật **split-tunnel** thì chỉ traffic khớp route của endpoint mới đi qua, còn lại ra internet trực tiếp: giảm tải và giảm data transfer out.

## Đi xa hơn một VPC
Từ endpoint có thể tới VPC đã peering, on-premises (qua Site-to-Site VPN hoặc Direct Connect), hay internet qua IGW: mỗi đích cần **route** và **authorization rule**.

## Ví dụ
200 nhân viên cần vào ứng dụng nội bộ ở private subnet: endpoint gắn hai subnet ở hai AZ, client CIDR 10.100.0.0/16, đăng nhập SAML, rule chỉ cho nhóm kỹ thuật tới subnet quản trị.

## Mẹo đề thi
- "Nhân viên làm việc từ xa truy cập an toàn tài nguyên private, được quản lý" → Client VPN.
- "Nối văn phòng cố định với VPC" → Site-to-Site VPN.
- "Chỉ cần shell vào EC2, không mở cổng" → Session Manager, không cần VPN.

## Bẫy thường gặp
- Chọn Site-to-Site VPN cho người dùng di động không có gateway.
- Chọn Client CIDR trùng VPC.
- Quên authorization rule hoặc security group.
`,
      focus: ['remote', 'cvpn', 'ec2-a'],
      adds: ['remote', 'cvpn'],
      flows: [
        { label: 'Laptop vào app qua Client VPN', path: ['remote', 'cvpn', 'ec2-a'], ok: true, note: 'Phiên được xác thực và có authorization rule cho VPC.' },
        { label: 'Tới on-premises qua VPC', path: ['remote', 'cvpn', 'vgw', 'vpn', 'onprem'], ok: true, note: 'Cần thêm route và authorization rule cho CIDR on-premises.' },
        { label: 'Đích không có authorization rule', path: ['remote', 'cvpn'], ok: false, note: 'Kết nối được VPN nhưng endpoint chặn traffic tới đích đó.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'az-down',
      title: 'Một AZ ngừng hoạt động',
      question: 'AZ a mất điện. Ứng dụng còn phục vụ không, và điều gì quyết định việc đó?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [
            { label: 'Request qua AZ a', path: ['user', 'internet', 'igw', 'alb', 'ec2-a', 'db-a'], ok: true, note: 'ALB chia tải cho cả hai AZ.' },
            { label: 'Request qua AZ b', path: ['user', 'internet', 'igw', 'alb', 'ec2-b', 'db-a'], ok: true, note: 'App B ghi vào primary ở AZ a.' },
          ],
          explanation: 'Mỗi tầng đều có mặt ở hai AZ; database dùng Multi-AZ.',
        },
        {
          label: 'AZ a chết',
          failed: ['az-a', 'pub-a', 'app-a', 'db-sub-a', 'ec2-a', 'db-a', 'nat-a'],
          flows: [
            { label: 'ALB chỉ gửi tới AZ b', path: ['user', 'internet', 'igw', 'alb', 'ec2-b', 'db-b'], ok: true, note: 'Target không khoẻ bị loại; standby được promote và DNS endpoint của RDS trỏ sang nó.' },
            { label: 'AZ b vẫn ra internet', path: ['ec2-b', 'rt-app-b', 'nat-b', 'igw', 'internet'], ok: true, note: 'NAT riêng của AZ b không bị ảnh hưởng.' },
          ],
          explanation: 'Ứng dụng còn chạy. Kết nối database đang mở bị ngắt trong lúc failover nên ứng dụng phải biết kết nối lại (không cache DNS lâu). Auto Scaling group sẽ bù instance ở AZ còn lại.',
        },
        {
          label: 'Nếu chỉ có một NAT ở AZ a',
          failed: ['az-a', 'pub-a', 'app-a', 'db-sub-a', 'ec2-a', 'db-a', 'nat-a', 'nat-b'],
          flows: [
            { label: 'Vẫn nhận request', path: ['user', 'internet', 'igw', 'alb', 'ec2-b', 'db-b'], ok: true, note: 'Đường vào không đi qua NAT.' },
            { label: 'Gọi API thanh toán bên ngoài', path: ['ec2-b', 'rt-app-b'], ok: false, note: 'Route vẫn trỏ về NAT đã chết.' },
          ],
          explanation: 'Thiết kế tiết kiệm biến NAT thành single point of failure cho cả VPC: trang vẫn mở nhưng mọi chức năng cần gọi ra ngoài đều lỗi. (Sa bàn đánh dấu ✕ cả NAT gateway của AZ b để mô phỏng thiết kế không có nó.)',
        },
      ],
    },
    {
      id: 'nat-gone',
      title: 'NAT gateway của AZ a không còn',
      question: 'Ai đó xoá NAT gateway A. Triệu chứng là gì và sửa thế nào?',
      steps: [
        {
          label: 'Trước sự cố',
          failed: [],
          flows: [{ label: 'App A ra internet', path: ['ec2-a', 'rt-app-a', 'nat-a', 'igw', 'internet'], ok: true, note: 'Đường chuẩn trong cùng AZ.' }],
          explanation: 'Route table app A có 0.0.0.0/0 trỏ tới NAT A.',
        },
        {
          label: 'NAT A bị xoá',
          failed: ['nat-a'],
          flows: [
            { label: 'App A ra internet', path: ['ec2-a', 'rt-app-a'], ok: false, note: 'Route thành blackhole, kết nối timeout.' },
            { label: 'App B không ảnh hưởng', path: ['ec2-b', 'rt-app-b', 'nat-b', 'igw', 'internet'], ok: true, note: 'Mỗi AZ độc lập.' },
            { label: 'S3 vẫn chạy', path: ['ec2-a', 'rt-app-a', 'gwep', 's3'], ok: true, note: 'Gateway endpoint không phụ thuộc NAT.' },
          ],
          explanation: 'AWS không tự sửa route. Phạm vi lỗi chỉ là các subnet dùng route table đó.',
        },
        {
          label: 'Vá tạm: trỏ route A sang NAT B',
          failed: ['nat-a'],
          flows: [{ label: 'App A đi chéo AZ', path: ['ec2-a', 'rt-app-a', 'nat-b', 'igw', 'internet'], ok: true, note: 'Chạy lại nhưng có phí chéo AZ và phụ thuộc AZ b.' }],
          explanation: 'Sửa lâu dài: tạo lại NAT ở AZ a, hoặc chuyển sang regional NAT gateway. Lưu ý IP nguồn đổi nếu bên thứ ba đang allowlist IP của NAT A.',
        },
      ],
    },
    {
      id: 'nacl-ephemeral',
      title: 'NACL chặn ephemeral port',
      question: 'Sau khi siết NACL của subnet app, người dùng gặp timeout dù security group không đổi. Vì sao?',
      steps: [
        {
          label: 'NACL mặc định',
          failed: [],
          flows: [{ label: 'Request và phản hồi', path: ['alb', 'nacl-app', 'sg-app', 'ec2-a', 'sg-app', 'nacl-app', 'alb'], ok: true, note: 'Default NACL cho phép hết hai chiều.' }],
          explanation: 'Phản hồi đi ngược qua cùng hai lớp.',
        },
        {
          label: 'Custom NACL chỉ có inbound 8080',
          failed: [],
          flows: [
            { label: 'Request vào được', path: ['alb', 'nacl-app', 'sg-app', 'ec2-a'], ok: true, note: 'Inbound 8080 khớp rule allow.' },
            { label: 'Phản hồi bị chặn', path: ['ec2-a', 'sg-app', 'nacl-app'], ok: false, note: 'Đích là ephemeral port của ALB (1024-65535), rơi vào rule * deny.' },
          ],
          explanation: 'NACL stateless: cho vào không đồng nghĩa cho ra. Instance vẫn nhận request (thấy trong log) nhưng client không nhận phản hồi, health check fail.',
        },
        {
          label: 'Thêm outbound 1024-65535 tới CIDR của public subnet',
          failed: [],
          flows: [{ label: 'Hoạt động lại', path: ['alb', 'nacl-app', 'sg-app', 'ec2-a', 'sg-app', 'nacl-app', 'alb'], ok: true, note: 'Mở đúng dải port, đúng đích.' }],
          explanation: 'Đừng quên chiều khi app là client (gọi database, API): cần outbound tới port đích và inbound ephemeral cho phản hồi.',
        },
      ],
    },
    {
      id: 'no-gateway-endpoint',
      title: 'Bỏ S3 gateway endpoint',
      question: 'Xoá gateway endpoint thì ứng dụng còn đọc S3 được không? Hoá đơn thay đổi thế nào?',
      steps: [
        {
          label: 'Có endpoint',
          failed: [],
          flows: [{ label: 'S3 qua endpoint', path: ['ec2-a', 'rt-app-a', 'gwep', 's3'], ok: true, note: 'Miễn phí endpoint.' }],
          explanation: 'Route prefix list của S3 được AWS tự thêm vào route table đã chọn.',
        },
        {
          label: 'Endpoint bị xoá, còn NAT',
          failed: ['gwep'],
          flows: [{ label: 'S3 qua NAT', path: ['ec2-a', 'rt-app-a', 'nat-a', 'igw', 's3'], ok: true, note: 'Route prefix list biến mất, traffic rơi về 0.0.0.0/0.' }],
          explanation: 'Ứng dụng vẫn chạy nên dễ không ai nhận ra, nhưng 10 TB/tháng thêm khoảng 450 USD phí xử lý NAT. Bucket policy dùng aws:sourceVpce sẽ từ chối ngay.',
        },
        {
          label: 'Subnet isolated, không NAT',
          failed: ['gwep', 'nat-a', 'nat-b'],
          flows: [{ label: 'Không tới được S3', path: ['ec2-a', 'rt-app-a'], ok: false, note: 'Không còn route nào tới S3.' }],
          explanation: 'Với subnet không có đường ra ngoài, endpoint là đường duy nhất tới S3.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'vpc-q01',
      domain: 3,
      stem: 'Một private subnet có CIDR 10.0.4.0/26. Còn bao nhiêu địa chỉ IPv4 để gán cho resource?',
      options: [
        '62 địa chỉ',
        '64 địa chỉ',
        '61 địa chỉ',
        '59 địa chỉ',
      ],
      answer: [3],
      why: [
        'Đây là cách tính mạng truyền thống (chỉ trừ network và broadcast).',
        'Đây là tổng số địa chỉ, chưa trừ phần AWS giữ.',
        'AWS giữ 5 địa chỉ chứ không phải 3.',
        '/26 có 64 địa chỉ, AWS giữ 4 địa chỉ đầu và 1 địa chỉ cuối: 64 - 5 = 59.',
      ],
    },
    {
      id: 'vpc-q02',
      domain: 1,
      stem: 'Instance có Elastic IP, security group cho inbound 443, NACL mặc định, nhưng từ internet không truy cập được. VPC đã attach internet gateway. Nguyên nhân hợp lý nhất?',
      options: [
        'Instance trong public subnet còn phải đi qua một NAT gateway',
        'Security group đang thiếu rule outbound để cho phép phản hồi của cổng 443 đi ra',
        'Route table của subnet không có route 0.0.0.0/0 trỏ tới internet gateway',
        'Default NACL chặn ephemeral port chiều outbound của subnet',
      ],
      answer: [2],
      why: [
        'NAT dành cho private subnet đi ra; instance có Elastic IP đi thẳng qua IGW.',
        'Security group stateful nên phản hồi tự được phép.',
        'Không có route thì subnet không phải public, gói phản hồi không có đường ra.',
        'Default NACL cho phép toàn bộ traffic cả hai chiều.',
      ],
    },
    {
      id: 'vpc-q03',
      domain: 1,
      stem: 'Cần chặn ngay một dải IP đang quét website, các người dùng khác vẫn truy cập bình thường. Công cụ nào ở mức VPC làm được?',
      options: [
        'Xoá route 0.0.0.0/0 khỏi route table của public subnet đang dùng',
        'Thêm rule DENY có số nhỏ hơn rule ALLOW vào network ACL của public subnet',
        'Thêm rule DENY có số lớn hơn rule ALLOW 443 vào network ACL',
        'Thêm rule DENY cho dải IP đó vào security group của load balancer',
      ],
      answer: [1],
      why: [
        'Việc này chặn toàn bộ người dùng.',
        'NACL hỗ trợ deny và xét rule theo số tăng dần, khớp là dừng.',
        'Rule ALLOW khớp trước nên rule deny không bao giờ được xét.',
        'Security group chỉ có rule allow.',
      ],
    },
    {
      id: 'vpc-q04',
      domain: 2,
      stem: 'Ứng dụng chạy ở private subnet trên 3 AZ, dùng chung một zonal NAT gateway. Yêu cầu: mất một AZ bất kỳ, các AZ còn lại vẫn ra internet được. Làm gì?',
      options: [
        'Tạo thêm một internet gateway thứ hai cho VPC ở một AZ khác nữa',
        'Tạo NAT gateway trong public subnet của mỗi AZ và trỏ route private cùng AZ vào nó',
        'Gắn thêm nhiều Elastic IP vào NAT gateway hiện tại để tăng dự phòng',
        'Thay bằng một NAT instance cỡ lớn hơn và bật auto recovery cho chính instance đó',
      ],
      answer: [1],
      why: [
        'Mỗi VPC chỉ gắn một IGW và IGW vốn đã dự phòng sẵn.',
        'Zonal NAT chỉ dự phòng trong một AZ, nên mỗi AZ cần một cái và một route table riêng.',
        'Thêm IP tăng số kết nối đồng thời, không đưa NAT ra khỏi một AZ.',
        'Vẫn là một instance trong một AZ.',
      ],
    },
    {
      id: 'vpc-q05',
      domain: 4,
      stem: 'EC2 ở private subnet đọc 20 TB mỗi tháng từ S3 cùng Region qua NAT gateway. Cách giảm chi phí tốt nhất?',
      options: [
        'Tạo S3 gateway endpoint và gắn vào route table của private subnet',
        'Thay NAT gateway bằng một NAT instance cỡ lớn trong cùng public subnet',
        'Chuyển EC2 sang public subnet và gán public IPv4 cho từng máy',
        'Tạo S3 interface endpoint ở mỗi AZ rồi đổi ứng dụng sang DNS của nó',
      ],
      answer: [0],
      why: [
        'Gateway endpoint không tính phí và bỏ phí xử lý của NAT.',
        'Vẫn tốn tiền instance, thêm vận hành và có nguy cơ nghẽn.',
        'Phá phân tầng bảo mật và phát sinh phí public IPv4.',
        'Chạy được nhưng interface endpoint tính phí theo giờ và theo GB.',
      ],
    },
    {
      id: 'vpc-q06',
      domain: 3,
      stem: 'Server on-premises nối qua Direct Connect (private VIF) cần gọi S3 bằng private IP trong VPC. Chọn gì?',
      options: [
        'NAT gateway trong VPC làm điểm trung chuyển cho traffic on-premises',
        'S3 gateway endpoint trong VPC và thêm route trên router on-premises',
        'S3 interface endpoint trong VPC, truy cập bằng tên DNS của endpoint',
        'VPC peering từ VPC tới dải IP của S3 do AWS công bố công khai',
      ],
      answer: [2],
      why: [
        'Không route được vào NAT từ DX qua virtual private gateway, và NAT dùng public IP.',
        'Gateway endpoint không phục vụ traffic từ ngoài VPC.',
        'Interface endpoint có private IP, gọi được từ on-premises qua DX hoặc VPN.',
        'S3 không phải một VPC để peering.',
      ],
    },
    {
      id: 'vpc-q07',
      domain: 2,
      stem: 'VPC A peering với B và với C. B cần gọi service trong C. Phát biểu đúng?',
      options: [
        'Phải tạo peering B-C (hoặc dùng Transit Gateway) và thêm route hai phía',
        'Cài route propagation từ A để B tự học được CIDR của VPC C',
        'Chỉ cần bật DNS resolution trên cả hai peering connection hiện có',
        'Chỉ cần thêm route ở B trỏ CIDR của C vào peering connection A-B',
      ],
      answer: [0],
      why: [
        'Peering không transitive.',
        'Peering không có route propagation.',
        'DNS resolution chỉ đổi kết quả phân giải tên, không tạo đường đi.',
        'A không chuyển tiếp traffic giữa hai peering.',
      ],
    },
    {
      id: 'vpc-q08',
      domain: 4,
      stem: 'Hai VPC cùng Region sao chép 300 TB mỗi tháng cho nhau, không cần nối thêm gì khác. Kết nối nào rẻ nhất?',
      options: [
        'VPC peering, đặt hai đầu truyền dữ liệu trong cùng AZ khi được',
        'PrivateLink với Network Load Balancer đặt ở VPC chứa dữ liệu nguồn',
        'Transit Gateway với hai VPC attachment trong cùng một Region đó',
        'Site-to-Site VPN giữa hai VPC bằng virtual appliance trên EC2',
      ],
      answer: [0],
      why: [
        'Peering không có phí giờ hay phí xử lý; traffic cùng AZ miễn phí.',
        'Tính phí endpoint theo giờ và theo GB.',
        'Tính phí mỗi attachment và mỗi GB.',
        'Thêm phí instance, phí truyền và giới hạn băng thông.',
      ],
    },
    {
      id: 'vpc-q09',
      domain: 1,
      stem: 'Công ty cung cấp API cho 200 khách hàng, mỗi khách một VPC riêng, CIDR nhiều nơi trùng nhau. Chỉ được lộ đúng API đó.',
      options: [
        'Gắn tất cả VPC vào một Transit Gateway dùng nhiều TGW route table',
        'Đặt API sau NLB, tạo endpoint service để khách dùng interface endpoint',
        'Chia sẻ subnet chứa API cho khách hàng bằng AWS Resource Access Manager',
        'Peering VPC của API với từng VPC khách và giới hạn bằng security group',
      ],
      answer: [1],
      why: [
        'CIDR trùng làm routing không phân biệt được, và mở cả lớp mạng.',
        'PrivateLink chỉ lộ một service và không quan tâm CIDR trùng.',
        'VPC sharing dành cho các account trong cùng organization, không phù hợp khách ngoài.',
        'CIDR trùng không peering được, và quota peering cũng là vấn đề.',
      ],
    },
    {
      id: 'vpc-q10',
      domain: 1,
      stem: 'Yêu cầu mã hoá IPsec cho traffic từ data center đi qua đường Direct Connect hiện có. Làm gì?',
      options: [
        'Bật encryption cho private virtual interface trong console',
        'Không cần làm gì vì Direct Connect đã mã hoá IPsec mặc định',
        'Chạy AWS Site-to-Site VPN trên đường Direct Connect đó',
        'Đổi sang hosted connection vì loại này có sẵn IPsec',
      ],
      answer: [2],
      why: [
        'Private VIF không có tuỳ chọn mã hoá IPsec.',
        'Sai: DX không mã hoá traffic mặc định.',
        'Direct Connect không mã hoá mặc định; VPN over DX cho IPsec.',
        'Hosted connection cũng không tự mã hoá.',
      ],
    },
    {
      id: 'vpc-q11',
      domain: 2,
      stem: 'Đã có một Direct Connect. Cần đường dự phòng chi phí thấp nhất, chấp nhận băng thông thấp hơn khi sự cố.',
      options: [
        'Cấu hình thêm một Site-to-Site VPN làm đường backup',
        'Tạo VPC peering tới một VPC ở Region khác làm đường vòng',
        'Thêm một private virtual interface nữa trên connection cũ',
        'Đặt thêm một dedicated connection tại một DX location khác',
      ],
      answer: [0],
      why: [
        'VPN qua internet rẻ và dựng nhanh, phù hợp dự phòng.',
        'Peering không nối được on-premises.',
        'Cùng một đường vật lý nên vẫn là một điểm lỗi.',
        'Độ tin cậy cao hơn nhưng đắt hơn nhiều.',
      ],
    },
    {
      id: 'vpc-q12',
      domain: 3,
      stem: 'Cần khoảng 4 Gbps mã hoá IPsec giữa on-premises và nhiều VPC qua internet. Thiết kế nào đáp ứng?',
      options: [
        'Nhiều virtual private gateway cùng gắn vào một VPC để chia tải',
        'Một tunnel chuẩn vào virtual private gateway, tăng MTU lên 9001',
        'VPN vào Transit Gateway dùng static routing và bật ECMP cho chúng',
        'VPN vào Transit Gateway, nhiều tunnel chuẩn chạy BGP và bật ECMP',
      ],
      answer: [3],
      why: [
        'Mỗi VPC chỉ gắn được một virtual private gateway.',
        'Tunnel chuẩn tối đa 1,25 Gbps và VPN không hỗ trợ jumbo frame.',
        'ECMP cho VPN cần dynamic routing.',
        'ECMP trên TGW cộng băng thông nhiều tunnel 1,25 Gbps (hoặc dùng large bandwidth tunnel).',
      ],
    },
    {
      id: 'vpc-q13',
      domain: 1,
      stem: 'Web server trong subnet dùng custom NACL đã cho inbound TCP 443 từ 0.0.0.0/0, nhưng client vẫn timeout. Security group đúng. Thiếu gì?',
      options: [
        'Rule outbound trong security group cho TCP 1024-65535',
        'Rule inbound cho phép TCP 1024-65535 từ 0.0.0.0/0',
        'Rule outbound cho phép TCP 443 từ subnet ra 0.0.0.0/0',
        'Rule outbound cho phép TCP 1024-65535 về phía client',
      ],
      answer: [3],
      why: [
        'Security group stateful, không cần.',
        'Cần cho trường hợp server là client gọi ra ngoài, không phải phản hồi tới client này.',
        'Phản hồi có đích là ephemeral port, không phải 443.',
        'NACL stateless, phản hồi đi tới ephemeral port của client.',
      ],
    },
    {
      id: 'vpc-q14',
      domain: 1,
      stem: 'Tầng database chỉ được nhận kết nối PostgreSQL từ app server; số app server thay đổi liên tục theo Auto Scaling. Cấu hình nào ít bảo trì nhất?',
      options: [
        'Security group của DB cho inbound 5432 từ 0.0.0.0/0 trong private subnet',
        'Security group của DB cho inbound 5432 với nguồn là security group của app',
        'Security group của DB liệt kê private IP của từng app server hiện có',
        'NACL của subnet DB cho inbound 5432 từ toàn bộ CIDR của VPC đó',
      ],
      answer: [1],
      why: [
        'Trái least privilege.',
        'Instance mới mang SG của app tự được phép, không phải sửa rule.',
        'Phải cập nhật mỗi lần scale.',
        'Quá rộng: mọi thứ trong VPC đều nối được tới cổng DB.',
      ],
    },
    {
      id: 'vpc-q15',
      domain: 2,
      stem: 'Chọn HAI phát biểu đúng về regional NAT gateway.',
      options: [
        'Hỗ trợ private NAT để hai mạng trùng CIDR nói chuyện với nhau',
        'Không cần tạo public subnet để đặt nó, một ID dùng cho route ở nhiều AZ',
        'Khi workload xuất hiện ở AZ mới, việc mở rộng có thể mất tới 60 phút',
        'Miễn phí giờ chạy, chỉ tính phí theo dung lượng dữ liệu xử lý',
        'Gắn được security group để lọc traffic đi ra từ private subnet',
      ],
      answer: [1, 2],
      why: [
        'Regional NAT gateway không hỗ trợ private NAT; dùng zonal.',
        'Nó là resource cấp VPC có route table riêng.',
        'Trong thời gian đó traffic được xử lý chéo AZ.',
        'Vẫn tính phí giờ theo mỗi AZ đang hoạt động.',
        'NAT gateway không gắn được security group.',
      ],
    },
    {
      id: 'vpc-q16',
      domain: 1,
      stem: 'Nhân viên ở nhà cần truy cập ứng dụng trong private subnet bằng tài khoản SSO của công ty (SAML). Muốn dịch vụ được quản lý. Chọn gì?',
      options: [
        'AWS Site-to-Site VPN tới từng máy laptop',
        'Bastion host public chạy phần mềm VPN tự cài',
        'AWS Client VPN với SAML federated authentication',
        'Direct Connect riêng tới nhà của từng nhân viên',
      ],
      answer: [2],
      why: [
        'Sai: nối mạng với mạng, cần customer gateway device.',
        'Sai: phải tự vận hành, vá lỗi và scale.',
        'Đúng: remote access VPN được quản lý, đăng nhập qua IdP.',
        'Sai: đường cáp riêng không dành cho người dùng cá nhân.',
      ],
    },
    {
      id: 'vpc-q17',
      domain: 4,
      stem: 'Công ty dùng Client VPN. Video call và web công cộng của nhân viên cũng đi qua VPC, làm tăng phí data transfer out. Sửa thế nào?',
      options: [
        'Gắn thêm subnet ở AZ khác vào endpoint để chia tải',
        'Đổi sang client CIDR lớn hơn cho endpoint hiện tại',
        'Thêm authorization rule cho 0.0.0.0/0 với mọi nhóm',
        'Bật split-tunnel trên Client VPN endpoint',
      ],
      answer: [3],
      why: [
        'Sai: tăng HA và số phiên, traffic vẫn đi qua VPN.',
        'Sai: chỉ tăng số địa chỉ, và không đổi được sau khi tạo.',
        'Sai: càng cho phép internet đi qua VPN.',
        'Đúng: chỉ traffic khớp route của endpoint đi qua tunnel.',
      ],
    },
  ],
};
