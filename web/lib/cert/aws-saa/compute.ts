// Chặng compute (EC2 và cách mua) của SAA-C03. Số liệu tra từ docs.aws.amazon.com và trang giá AWS ngày 2026-12-23.
// Đơn giá USD/giờ trong các ví dụ tính tiền là số giả định để minh hoạ cách tính, không phải bảng giá.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'compute',
  title: 'Compute: EC2 và cách mua',
  summary: 'Chọn đúng loại máy, khởi động nó bằng AMI và user data, xếp chỗ bằng placement group, rồi chọn cách trả tiền phù hợp với từng tải.',
  nodes: [
    { id: 'region', kind: 'region', label: 'Region', at: [1, 0.5], size: [17, 17], info: 'AMI, key pair và hầu hết resource của EC2 gắn với một Region.' },
    { id: 'vpc', kind: 'vpc', label: 'VPC', at: [-1, 0.5], size: [11, 12], info: 'Mạng riêng chứa các instance.' },
    { id: 'az-a', kind: 'az', label: 'AZ a', at: [-3.75, 0.5], size: [5, 11], info: 'Capacity của EC2 tính theo từng AZ: AZ này hết một loại máy thì AZ khác có thể còn.' },
    { id: 'az-b', kind: 'az', label: 'AZ b', at: [1.75, 0.5], size: [5, 11], info: 'AZ thứ hai để tải không phụ thuộc một nơi.' },
    { id: 'app-a', kind: 'subnet-private', label: 'App subnet a', at: [-3.75, -1.5], size: [4.6, 5], info: 'Subnet chứa instance ở AZ a.' },
    { id: 'app-b', kind: 'subnet-private', label: 'App subnet b', at: [1.75, -1.5], size: [4.6, 5], info: 'Subnet chứa instance ở AZ b.' },
    { id: 'ec2-m', kind: 'ec2', label: 'M: đa dụng', at: [-4.9, -2.8], info: 'General purpose: tỉ lệ vCPU và memory cân bằng. Hợp web, app server.' },
    { id: 'ec2-c', kind: 'ec2', label: 'C: nặng CPU', at: [-2.6, -2.8], info: 'Compute optimized: nhiều vCPU trên mỗi GiB. Hợp encoding, batch, HPC.' },
    { id: 'ec2-r', kind: 'ec2', label: 'R: nặng RAM', at: [-3.75, -0.4], info: 'Memory optimized: hợp cache, database trong bộ nhớ, phân tích.' },
    { id: 'ami', kind: 'volume', label: 'AMI', at: [6.5, 2.8], info: 'Khuôn khởi động: hệ điều hành, phần mềm và block device mapping. Thuộc một Region.' },
    { id: 'ami-dr', kind: 'volume', label: 'AMI bản copy', at: [-8.8, 7], info: 'AMI đã copy sang Region khác, có ID riêng.' },
    { id: 'userdata', kind: 'files', label: 'User data', at: [-4.9, -6.8], info: 'Script chạy lúc instance khởi động lần đầu, tối đa 16 KB.' },
    { id: 'role', kind: 'role', label: 'Instance profile', at: [-2.5, -6.8], info: 'Gắn IAM role vào EC2. Ứng dụng nhận credential tạm qua instance metadata, không cần access key.' },
    { id: 'ebs', kind: 'volume', label: 'EBS root', at: [0.2, -6.8], info: 'Ổ gốc. Khi hibernate, nội dung RAM được ghi xuống đây nên ổ phải mã hoá.' },
    { id: 'grp-cluster', kind: 'group', label: 'Cluster group', at: [-3.75, 3.6], size: [4.4, 3.4], info: 'Cluster placement group: xếp gần nhau trong một AZ để độ trễ thấp, thông lượng cao.' },
    { id: 'grp-spread', kind: 'group', label: 'Spread group', at: [1.75, 3.6], size: [4.4, 3.4], info: 'Spread placement group: mỗi instance trên phần cứng riêng.' },
    { id: 'cl1', kind: 'ec2', label: 'HPC node 1', at: [-4.8, 3.6], info: 'Node tính toán trao đổi dữ liệu liên tục.' },
    { id: 'cl2', kind: 'ec2', label: 'HPC node 2', at: [-2.7, 3.6], info: 'Node thứ hai, cùng instance type.' },
    { id: 'sp1', kind: 'ec2', label: 'Quorum 1', at: [0.7, 3.6], info: 'Instance quan trọng, không được chết cùng máy khác.' },
    { id: 'sp2', kind: 'ec2', label: 'Quorum 2', at: [2.8, 3.6], info: 'Nằm trên rack khác với Quorum 1.' },
    { id: 'od', kind: 'ec2', label: 'On-Demand', at: [0.6, -2.4], info: 'Trả theo giây, không cam kết. Giá cao nhất nhưng linh hoạt nhất.' },
    { id: 'spot', kind: 'ec2', label: 'Spot', at: [2.9, -2.4], info: 'Dùng capacity dư, rẻ hơn tới 90% nhưng có thể bị lấy lại.' },
    { id: 'events', kind: 'topic', label: 'EventBridge', at: [6.5, -6.2], info: 'Nhận sự kiện báo trước khi Spot Instance bị ngắt.' },
    { id: 'splan', kind: 'service', label: 'Savings Plans', at: [6.5, -3.8], info: 'Cam kết số USD mỗi giờ trong 1 hoặc 3 năm để được giảm giá. Không phải một máy cụ thể.' },
    { id: 'odcr', kind: 'guard', label: 'Capacity Reservation', at: [6.5, -1.6], info: 'Giữ chỗ máy trong một AZ. Tự nó không giảm giá.' },
    { id: 'dhost', kind: 'service', label: 'Dedicated Host', at: [6.5, 0.6], info: 'Nguyên một server vật lý, thấy được số socket và core để dùng license sẵn có.' },
    { id: 'onprem', kind: 'onprem', label: 'Nhà máy', at: [-8.8, -3], info: 'Địa điểm của khách hàng, cần độ trễ rất thấp tới thiết bị tại chỗ.' },
    { id: 'outpost', kind: 'ec2', label: 'Outposts', at: [-8.8, -0.8], info: 'Phần cứng AWS đặt tại chỗ, quản lý như một phần của Region.' },
  ],
  lessons: [
    {
      id: 'instance-types',
      title: '1. Chọn loại máy: family và size',
      body: `
## Đọc tên instance type
Ví dụ **c7gn.xlarge**:

| Phần | Nghĩa |
|---|---|
| c | Series: compute optimized |
| 7 | Thế hệ, số lớn hơn là mới hơn |
| gn | Tuỳ chọn: g = AWS Graviton (Arm), n = tối ưu network và EBS |
| xlarge | Size trong family |

Chữ tuỳ chọn hay gặp: **a** AMD, **i** Intel, **g** Graviton, **d** có instance store, **n** network, **e** thêm bộ nhớ hoặc dung lượng, **z** xung nhịp cao, **flex** bản Flex.

## Nhóm family
| Nhóm | Ví dụ | Dùng cho |
|---|---|---|
| General purpose | M, T | Web, app server, database nhỏ |
| Compute optimized | C | Encoding, batch, game server, HPC |
| Memory optimized | R, X, U | Cache, in-memory database |
| Storage optimized | I, D | NoSQL cần IOPS cục bộ, kho dữ liệu lớn |
| Accelerated computing | P, G, Trn, Inf | ML, đồ hoạ |
| HPC | Hpc | Mô phỏng khoa học |

## Burstable (dòng T)
T có mức **baseline CPU** và tích **CPU credit** khi nhàn để bùng lên lúc cần. Hai chế độ: **standard** (hết credit thì bị ghìm về baseline) và **unlimited** (vẫn chạy cao, phần vượt có thể bị tính tiền). Hợp tải trung bình thấp, thỉnh thoảng tăng. Tải CPU cao liên tục thì C hoặc M thường rẻ và ổn định hơn.

## Instance store và EBS
Instance store là đĩa gắn trực tiếp trên host: rất nhanh nhưng **mất dữ liệu** khi stop, terminate hoặc hỏng phần cứng. Dữ liệu cần giữ phải nằm trên EBS, EFS hoặc S3.

## Ví dụ chọn
Ứng dụng cần 4 vCPU và 32 GiB RAM: nhóm R (khoảng 8 GiB mỗi vCPU) vừa khít; nhóm M (khoảng 4 GiB mỗi vCPU) phải lên 8 vCPU mới đủ RAM, tức trả tiền cho 4 vCPU thừa.

## Right-sizing
**AWS Compute Optimizer** phân tích metric rồi gợi ý loại và size phù hợp. Đổi size của instance dùng EBS root: stop, đổi type, start.

## Mẹo đề thi
- "Giá/hiệu năng tốt nhất, ứng dụng build được cho Arm" → Graviton.
- "Cache cực nhanh, dữ liệu tạm, IOPS rất cao" → storage optimized với instance store.

## Đọc đề để chọn family
Đề thường không hỏi tên máy mà tả **tài nguyên bị nghẽn**. CPU cao mà RAM còn dư: chuyển sang C. Hệ điều hành hết RAM, phải swap: R. Ổ đĩa là điểm nghẽn và dữ liệu có bản sao ở nơi khác: I với instance store. Mọi thứ cân bằng: M. Sau khi đổi, đo lại rồi mới quyết định size; scale ngang bằng nhiều máy nhỏ thường chịu lỗi tốt hơn một máy rất to.

## Bẫy thường gặp
- Chọn T cho batch chạy 100% CPU nhiều giờ.
- Để dữ liệu quan trọng trên instance store.
- Chuyển x86 sang Graviton mà quên rằng AMI và binary phải là bản arm64.
`,
      focus: ['ec2-m', 'ec2-c', 'ec2-r'],
      adds: ['region', 'vpc', 'az-a', 'az-b', 'app-a', 'app-b', 'ec2-m', 'ec2-c', 'ec2-r'],
      flows: [{ label: 'App gọi tầng cache nặng RAM', path: ['ec2-m', 'ec2-r'], ok: true, note: 'Mỗi tầng chọn family theo tài nguyên nó thiếu nhất.' }],
    },
    {
      id: 'ami-userdata',
      title: '2. AMI, user data và instance metadata',
      body: `
## AMI
**Amazon Machine Image** chứa phần mềm để khởi động instance và **block device mapping**. Một AMI gắn với: Region, hệ điều hành, kiến trúc CPU, loại root volume và kiểu ảo hoá.

- Muốn dùng ở Region khác: **copy AMI** (bản copy có ID mới).
- Muốn account khác dùng: **share** AMI; AMI mã hoá bằng KMS key tự quản thì phải cấp cả quyền dùng key.

## User data
Script hoặc cloud-init đưa vào lúc launch.
- Mặc định chạy **một lần ở lần boot đầu**, bằng quyền root trên Linux.
- Tối đa **16 KB** trước khi mã hoá base64.
- Sửa được khi instance đã stop, nhưng script không tự chạy lại nếu không cấu hình.
- Không nằm trong AMI tạo từ instance. Không để mật khẩu hay access key trong user data.

## Golden AMI hay bootstrap
| Cách | Boot | Cập nhật |
|---|---|---|
| Cài hết bằng user data | Chậm (ví dụ 8 phút) | Dễ, sửa script |
| Golden AMI đã cài sẵn | Nhanh (ví dụ 1 phút) | Phải build AMI mới (EC2 Image Builder tự động hoá) |
| Kết hợp | Nhanh vừa | AMI chứa phần nặng, user data chỉ cấu hình |

## Instance metadata (IMDS)
Gọi 169.254.169.254 từ trong instance để lấy instance ID, AZ, credential của role... **IMDSv2** bắt buộc lấy session token bằng PUT trước (TTL tối đa 6 giờ), giúp chống tấn công SSRF. Hop limit của phản hồi token thường mặc định là 1, nhưng là 2 nếu AMI đặt sẵn IMDSv2 (ví dụ Amazon Linux 2023) hoặc account cấu hình như vậy; container chạy trong instance cần giá trị 2.

## Instance profile
Cho ứng dụng quyền gọi AWS API bằng IAM role. Credential là tạm thời và tự xoay vòng.

## Mẹo đề thi
- "Giảm thời gian scale-out" → golden AMI.
- "Ứng dụng trên EC2 đọc S3 an toàn" → IAM role, không phải access key trong file.
- "Ép mọi instance chống SSRF lấy credential" → bắt buộc IMDSv2.

## Ví dụ kịch bản
Một nhóm web cần 6 máy giống hệt nhau. Họ build golden AMI mỗi khi có phiên bản mới, đặt AMI ID vào launch template, còn user data chỉ ghi tên môi trường và khởi động service. Mật khẩu database lấy từ Secrets Manager bằng quyền của instance profile. Muốn đổi cấu hình thì tạo phiên bản launch template mới và thay máy, không đăng nhập sửa tay từng con.

## Bẫy thường gặp
- Dùng AMI ID của Region này trong template chạy ở Region khác.
- Nghĩ reboot sẽ chạy lại user data.
`,
      focus: ['ami', 'userdata', 'role', 'ami-dr'],
      adds: ['ami', 'userdata', 'role', 'ami-dr'],
      flows: [
        { label: 'Launch từ AMI rồi chạy user data', path: ['ami', 'ec2-m', 'userdata'], ok: true, note: 'AMI dựng ổ đĩa, user data hoàn tất cấu hình.' },
        { label: 'Copy AMI sang Region khác', path: ['ami', 'ami-dr'], ok: true, note: 'Bản copy độc lập, dùng cho DR.' },
      ],
    },
    {
      id: 'lifecycle',
      title: '3. Stop, hibernate, terminate và tự phục hồi',
      body: `
## Bốn hành động
| Hành động | RAM | EBS root | Instance store | Tiền compute |
|---|---|---|---|---|
| Reboot | Mất | Giữ | Giữ | Vẫn tính |
| Stop | Mất | Giữ | **Mất** | Không tính |
| Hibernate | **Lưu vào EBS** | Giữ | Mất | Không tính khi đã stopped |
| Terminate | Mất | Xoá theo cờ DeleteOnTermination | Mất | Hết |

Khi stopped hay hibernated vẫn trả tiền **EBS** (và địa chỉ IP công cộng đã cấp giữ lại). Stop rồi start thường chuyển sang host khác; public IP tự cấp sẽ đổi, Elastic IP thì không.

## Hibernation: điều kiện
- Phải **bật lúc launch**, không bật được về sau.
- Root là **EBS và mã hoá**, đủ chỗ chứa RAM (gp2, gp3, io1, io2).
- RAM Linux **dưới 150 GiB**, Windows **tối đa 16 GiB**.
- Chỉ một số family và AMI hỗ trợ; bare metal không hỗ trợ.
- Dùng được với On-Demand và Spot (Spot request loại persistent).

Lợi ích: khởi động lại nhanh vì tiến trình và cache trong RAM còn nguyên. Hợp ứng dụng khởi tạo rất lâu.

## Tự phục hồi instance
Khi **system status check** fail (lỗi host), EC2 có thể chuyển instance sang phần cứng khác:
- **Simplified automatic recovery**: bật mặc định trên loại hỗ trợ.
- **CloudWatch alarm action**: tự cấu hình.

Giữ nguyên instance ID, IP, EBS, AZ. Mất RAM. Nó **không** xử lý lỗi bên trong hệ điều hành (instance status check) và không thay cho thiết kế nhiều AZ.

## Ví dụ số
Máy dev giả định 0,20 USD/giờ. Chạy 24/7: 730 × 0,20 = 146 USD/tháng. Chỉ chạy 10 giờ × 22 ngày = 220 giờ: 44 USD, cộng tiền EBS. Tiết kiệm khoảng 70% chỉ bằng lịch stop/start.

## Mẹo đề thi
- "Ứng dụng khởi tạo 20 phút, cần tiếp tục nhanh và giữ trạng thái RAM" → hibernate.
- "Giữ nguyên private IP và Elastic IP khi host hỏng" → automatic recovery.

## Chọn hành động nào
- Đổi instance type: **stop**, đổi, start.
- Nghỉ qua đêm, khởi động nhanh, không cần giữ RAM: **stop**.
- Cần giữ cả tiến trình và cache: **hibernate**.
- Không dùng nữa: **terminate**, sau khi đã snapshot nếu cần. Bật termination protection cho máy quan trọng để tránh xoá nhầm.

## Bẫy thường gặp
- Tưởng stop là không còn tốn đồng nào.
- Định bật hibernate cho instance đang chạy.
`,
      focus: ['ebs', 'ec2-r'],
      adds: ['ebs'],
      flows: [
        { label: 'Hibernate: RAM ghi xuống EBS', path: ['ec2-r', 'ebs'], ok: true, note: 'Ổ root phải mã hoá và đủ chỗ.' },
        { label: 'Start lại từ EBS', path: ['ebs', 'ec2-r'], ok: true, note: 'RAM được nạp lại, tiến trình chạy tiếp.' },
      ],
    },
    {
      id: 'placement',
      title: '4. Placement group',
      body: `
## Vì sao cần
Mặc định EC2 tự rải instance trên phần cứng. **Placement group** cho bạn nói rõ muốn **gần nhau** (nhanh) hay **xa nhau** (ít chết cùng lúc).

| Kiểu | Cách xếp | Phạm vi | Giới hạn đáng nhớ | Dùng cho |
|---|---|---|---|---|
| Cluster | Cùng đoạn mạng băng thông cao | **Một AZ** | Không dùng được cho dòng T burstable | HPC, tải cần độ trễ thấp |
| Spread | Mỗi instance một rack riêng | Nhiều AZ | **7 instance đang chạy mỗi AZ** | Vài node tối quan trọng |
| Partition | Chia nhóm, mỗi partition có rack riêng | Nhiều AZ | **7 partition mỗi AZ** | HDFS, HBase, Cassandra |

Ngoài ra có **precision time placement group** cho hệ thống cần đồng bộ đồng hồ tới micro giây.

## Băng thông trong cluster
Với enhanced networking, **một luồng** TCP đạt tới **10 Gbps** trong cluster group, so với 5 Gbps khi ở ngoài. Tổng băng thông vẫn phụ thuộc instance type.

## Thực hành
- Launch đủ số lượng trong **một lần** và dùng **cùng instance type** để tránh lỗi thiếu capacity.
- Gặp lỗi capacity khi thêm máy: stop toàn bộ rồi start lại cả nhóm.
- Cần chắc chắn có chỗ: tạo Capacity Reservation trong cluster group.

## Ví dụ số
Cần 9 node quorum tách rack trong đúng một AZ: spread group chỉ chạy được 7, node thứ 8 không launch được. Dùng 3 AZ thì tối đa 21, hoặc chuyển sang partition.

## Mẹo đề thi
- "Độ trễ thấp nhất giữa các node, tightly coupled" → cluster (thêm **EFA** cho MPI).
- "Số ít instance quan trọng phải ở phần cứng khác nhau" → spread.
- "Hệ phân tán lớn, ứng dụng cần biết node nào chung rack" → partition.

## Phân biệt với Availability Zone
Placement group không thay cho nhiều AZ. Spread group trong một AZ chỉ chống hỏng rack, không chống mất cả AZ. Thiết kế chịu lỗi vẫn bắt đầu bằng việc chia instance ra nhiều AZ, sau đó mới dùng placement group để tinh chỉnh khoảng cách giữa các máy.

## Bẫy thường gặp
- Chọn cluster khi đề yêu cầu chịu lỗi: cluster dồn mọi thứ một chỗ.
- Nghĩ cluster group kéo qua được hai AZ.
`,
      focus: ['grp-cluster', 'grp-spread', 'cl1', 'cl2', 'sp1', 'sp2'],
      adds: ['grp-cluster', 'grp-spread', 'cl1', 'cl2', 'sp1', 'sp2'],
      flows: [
        { label: 'Hai node HPC trao đổi trong cluster', path: ['cl1', 'cl2'], ok: true, note: 'Độ trễ thấp, một luồng tới 10 Gbps.' },
        { label: 'Cluster group không kéo sang AZ b', path: ['sp1', 'cl1'], ok: false, note: 'Không thể thêm máy ở AZ b vào cluster group của AZ a.' },
      ],
    },
    {
      id: 'savings',
      title: '5. On-Demand, Savings Plans và Reserved Instances',
      body: `
## On-Demand
Trả theo giây, không cam kết. Hợp tải ngắn hạn, khó đoán, đang thử nghiệm.

## Hai cách giảm giá bằng cam kết 1 hoặc 3 năm
| | Giảm tối đa | Cam kết | Linh hoạt |
|---|---|---|---|
| **Compute Savings Plans** | 66% | USD/giờ | Mọi family, size, Region, OS, tenancy; cả **Fargate và Lambda** |
| **EC2 Instance Savings Plans** | 72% | USD/giờ | Một **family trong một Region**; tự do size, OS, tenancy |
| **Standard RI** | 72% | Cấu hình máy | Sửa vài thuộc tính; bán lại được trên Marketplace |
| **Convertible RI** | 66% | Cấu hình máy | **Đổi** sang family, OS, tenancy khác; không bán lại |

Trả trước: **All Upfront** (rẻ nhất), Partial Upfront, No Upfront. AWS khuyến nghị Savings Plans khi bạn cam kết được mức chi nhưng không chốt được cấu hình.

## Regional RI và zonal RI
| | Regional | Zonal |
|---|---|---|
| Giữ capacity | Không | **Có**, trong AZ đó |
| Áp giảm giá | Mọi AZ của Region | Chỉ AZ đã chọn |

Savings Plans **không** giữ capacity.

## Ví dụ số
Giả định On-Demand 0,10 USD/giờ, có cam kết còn 0,06 USD/giờ (giảm 40%).
- Chạy cả tháng 730 giờ: 73,00 so với 43,80 USD.
- Cam kết được tính **mọi giờ**, dùng hay không. Điểm hoà vốn là 60% thời gian, khoảng 438 giờ. Máy chỉ chạy 220 giờ mỗi tháng thì On-Demand (22,00 USD) rẻ hơn.

## Quy tắc thiết kế
Mua cam kết cho **phần nền** luôn chạy, phần dao động để On-Demand hoặc Spot.

Trong AWS Organizations, giảm giá của RI và Savings Plans chia sẻ được giữa các account dùng consolidated billing.

## Mẹo đề thi
- "Sẽ đổi family hoặc Region, hoặc chuyển sang Fargate/Lambda" → Compute Savings Plans.
- "Family và Region cố định, giảm nhiều nhất" → EC2 Instance Savings Plans (hoặc Standard RI).

## Cách giảm giá được áp
Hằng giờ, AWS lấy usage đang chạy và áp mức giá cam kết cho phần khớp; phần vượt cam kết tính giá On-Demand. Bạn không phải gắn cam kết vào một máy cụ thể. Điều khoản đã mua không đổi được, nên khi nhu cầu tăng thì mua thêm, còn khi nhu cầu giảm thì vẫn phải trả đủ.

## Bẫy thường gặp
- Nghĩ Savings Plans đảm bảo có máy.
- Mua 3 năm cho tải chạy vài giờ mỗi ngày.
`,
      focus: ['od', 'splan'],
      adds: ['od', 'splan'],
      flows: [{ label: 'Giảm giá áp lên usage đang chạy', path: ['splan', 'od'], ok: true, note: 'Savings Plans là cơ chế tính tiền; instance không đổi gì.' }],
    },
    {
      id: 'spot',
      title: '6. Spot Instance',
      body: `
## Spot là gì
Capacity EC2 đang dư, giá rẻ hơn On-Demand **tới 90%**. Giá Spot đổi theo cung cầu dài hạn. Khi AWS cần lại máy, bạn bị **interruption**.

## Vì sao bị ngắt
- Hết capacity dư.
- Giá Spot vượt **max price** bạn đặt (đặt max price chỉ làm bị ngắt nhiều hơn).
- Ràng buộc trong request không còn thoả.

Hành vi khi ngắt: **terminate** (mặc định), stop hoặc hibernate.

## Cảnh báo trước
- **Interruption notice 2 phút** qua EventBridge và instance metadata. Riêng hibernate thì quá trình ngủ bắt đầu ngay, không có đủ 2 phút.
- **Rebalance recommendation** báo sớm hơn khi nguy cơ bị ngắt tăng.

## Giảm rủi ro
1. Dùng **nhiều instance type** và **nhiều AZ**: mỗi cặp là một pool độc lập.
2. Chọn allocation strategy **price-capacity-optimized** (được khuyến nghị); tránh lowest-price vì bị ngắt nhiều nhất.
3. Tải phải **stateless** hoặc có checkpoint; việc nằm trong queue để máy khác làm tiếp.

## Hợp và không hợp
| Hợp | Không hợp |
|---|---|
| Batch, render, CI/CD | Database đơn lẻ |
| Big data, HPC chịu được chạy lại | Hệ thống giữ session trên máy |
| Web stateless sau load balancer (một phần) | Việc dài không checkpoint |

## Ví dụ số
1.000 giờ máy để render, giả định On-Demand 0,40 USD/giờ và Spot giảm 70% còn 0,12. Spot tốn 120 USD thay vì 400 USD. Nếu ngắt làm phải chạy lại 15% (1.150 giờ) vẫn chỉ 138 USD.

## Mẹo đề thi
- "Chịu được gián đoạn, rẻ nhất" → Spot.
- "Tải nền phải chạy, phần thêm càng rẻ càng tốt" → Auto Scaling group trộn On-Demand (có Savings Plans) và Spot.

## Xử lý khi nhận cảnh báo
Trong 2 phút: ngừng nhận việc mới, deregister khỏi load balancer, ghi checkpoint ra S3 hoặc database, trả message về queue. Kiểm tra cảnh báo định kỳ (AWS khuyên mỗi 5 giây) hoặc dùng rule EventBridge. Cảnh báo phát theo kiểu best effort, nên ứng dụng vẫn phải chịu được trường hợp máy mất đột ngột.

## Bẫy thường gặp
- Dùng Spot cho tải "không được gián đoạn" chỉ vì đề nhắc tiết kiệm.
- Chỉ chọn một instance type ở một AZ rồi hết máy.
`,
      focus: ['spot', 'events'],
      adds: ['spot', 'events'],
      flows: [
        { label: 'Báo trước khi bị ngắt', path: ['spot', 'events'], ok: true, note: 'Rule EventBridge gọi việc lưu checkpoint và rút khỏi load balancer.' },
        { label: 'Việc dở chuyển sang máy On-Demand', path: ['spot', 'events', 'od'], ok: true, note: 'Chỉ làm được khi trạng thái không nằm riêng trên máy bị ngắt.' },
      ],
    },
    {
      id: 'capacity-dedicated',
      title: '7. Giữ chỗ và phần cứng riêng',
      body: `
## On-Demand Capacity Reservation
Giữ capacity cho một **instance type, platform, AZ, tenancy** cụ thể.
- Dùng ngay: không cam kết thời hạn, huỷ lúc nào cũng được.
- **Đặt cho ngày tương lai**: cam kết thời gian giữ; tối thiểu 32 vCPU, cho các family C, G, I, M, R, T, U, X.
- Tính tiền theo giá On-Demand **kể cả khi không dùng**. Kết hợp Savings Plans hoặc Regional RI để được giảm giá.
- Không dùng cho Dedicated Host; chỉ đặt được trong cluster placement group, không trong spread hay partition.

Riêng GPU cho ML còn có **Capacity Blocks** đặt trước theo đợt.

## Dedicated Instance và Dedicated Host
| | Dedicated Instance | Dedicated Host |
|---|---|---|
| Phần cứng | Riêng một account | Riêng, và bạn quản được cả host |
| Thấy socket, core | Không | **Có** |
| License theo socket/core (BYOL) | Hạn chế | **Đầy đủ** |
| Giữ instance trên cùng host | Không | Có (host affinity) |
| Tính tiền | Theo instance, thêm phí theo Region | Theo host |

Dedicated Host có Host Reservation giảm tới 70%.

## Chọn đúng công cụ
| Nhu cầu | Công cụ |
|---|---|
| Chắc chắn có máy ngày sự kiện | Capacity Reservation |
| Giảm giá dài hạn | Savings Plans / RI |
| Cả hai | Capacity Reservation + Savings Plans, hoặc zonal RI |
| License gắn core | Dedicated Host |
| Chỉ cần không chung phần cứng | Dedicated Instance |

## Ví dụ số
Sự kiện 48 giờ cần 100 máy, giả định 0,20 USD/giờ. Giữ chỗ đúng 48 giờ: 100 × 48 × 0,20 = 960 USD. Mua cam kết 1 năm chỉ để giữ chỗ cho 2 ngày là lãng phí.

## Mẹo đề thi
- "Đảm bảo capacity ở một AZ, không muốn cam kết dài" → On-Demand Capacity Reservation.
- "Dùng lại license Windows Server/Oracle tính theo socket" → Dedicated Host.

## Dùng chung và theo dõi
Capacity Reservation có thể **chia sẻ** cho account khác qua AWS Resource Access Manager. Theo dõi mức sử dụng bằng metric CloudWatch để phát hiện chỗ giữ bỏ không. Số chỗ đang giữ vẫn tính vào quota On-Demand của Region, kể cả khi chưa có máy nào chạy trong đó.

## Bẫy thường gặp
- Chọn Regional RI để giữ chỗ.
- Quên huỷ reservation sau sự kiện.
`,
      focus: ['odcr', 'dhost'],
      adds: ['odcr', 'dhost'],
      flows: [
        { label: 'Instance khớp thuộc tính dùng chỗ đã giữ', path: ['odcr', 'od'], ok: true, note: 'Reservation kiểu open tự khớp instance trùng type, platform, AZ, tenancy.' },
        { label: 'Instance khác AZ không dùng được', path: ['ec2-m', 'odcr'], ok: false, note: 'Chỗ giữ ở AZ b, máy ở AZ a không khớp.' },
      ],
    },
    {
      id: 'outposts',
      title: '8. Outposts: EC2 tại địa điểm của bạn',
      body: `
## Bài toán
Một số tải phải chạy **tại chỗ**: điều khiển dây chuyền cần độ trễ vài mili giây, dữ liệu phải xử lý hoặc lưu trong toà nhà, hệ thống cũ chưa chuyển được. **AWS Outposts** đưa phần cứng, API và công cụ của AWS về địa điểm đó; AWS vận hành và giám sát như một phần của Region.

- Mỗi Outpost nối về Region qua **service link**.
- Bạn tạo **subnet trên Outpost** trong chính VPC của mình; instance nói chuyện với Region bằng private IP.

## Hai dạng
| | Outposts rack | Outposts server |
|---|---|---|
| Kích thước | Tủ 42U | Máy 1U hoặc 2U |
| Phù hợp | Data center | Chi nhánh, cửa hàng ít chỗ |
| EC2, ECS | Có | Có |
| EBS, RDS, EKS node, ALB, S3 on Outposts | Có | **Không** |

AWS đã **ngừng bán Outposts server** (1U và 2U) cho khách mới và hỗ trợ khách bị ảnh hưởng chuyển sang Outposts rack. Đề và tài liệu cũ vẫn có thể nhắc tới cả hai dạng.

## Chọn giữa các phương án gần người dùng
| Phương án | Hạ tầng ở đâu | Khi nào |
|---|---|---|
| Region | Data center AWS | Mặc định |
| Local Zones | AWS đặt gần thành phố lớn | Cần gần người dùng, không muốn đặt phần cứng |
| Wavelength | Trong mạng 5G của nhà mạng | Ứng dụng di động độ trễ rất thấp |
| **Outposts** | **Trong toà nhà của bạn** | Dữ liệu tại chỗ, nối thiết bị tại chỗ |

## Chi phí
Outposts mua theo cấu hình và hợp đồng có thời hạn, giá gồm giao, lắp (với rack) và bảo trì. Đây không phải cách để tiết kiệm mà để đáp ứng yêu cầu vị trí.

## Trách nhiệm
Bạn lo điện, làm mát, mạng tại chỗ và an ninh vật lý. AWS lo phần mềm, vá lỗi và thay phần cứng.

## Ví dụ
Nhà máy cần phản hồi 5 ms cho robot, trong khi khứ hồi tới Region gần nhất là 40 ms. Đặt tầng điều khiển trên Outposts, gửi số liệu tổng hợp về S3 ở Region.

## Mẹo đề thi
- "Cùng API AWS nhưng chạy on-premises, data residency" → Outposts.
- "Gần người dùng ở một thành phố, không quản phần cứng" → Local Zones.

## Kết nối và phụ thuộc
Vì Outpost được quản lý từ Region, chất lượng đường service link ảnh hưởng tới việc vận hành. Khi thiết kế, tính đến đường mạng dự phòng từ địa điểm tới Region. Outpost rack có **local gateway** để nói chuyện với mạng nội bộ; server dùng local network interface. Đề thường dùng các cụm "on premises" cùng "AWS APIs" để gợi ý Outposts.

## Bẫy thường gặp
- Coi Outposts là thiết bị chạy độc lập không cần Region.
- Chọn server form factor khi cần RDS hoặc ALB tại chỗ.
`,
      focus: ['onprem', 'outpost'],
      adds: ['onprem', 'outpost'],
      flows: [
        { label: 'Thiết bị gọi ứng dụng tại chỗ', path: ['onprem', 'outpost'], ok: true, note: 'Không phải đi về Region nên độ trễ thấp.' },
        { label: 'Outposts đồng bộ số liệu về Region', path: ['outpost', 'ec2-m'], ok: true, note: 'Đi qua service link bằng private IP trong cùng VPC.' },
      ],
    },
    {
      id: 'mix',
      title: '9. Ghép cách mua cho một hệ thống thật',
      body: `
## Bắt đầu từ hình dạng tải
| Đặc điểm | Cách mua |
|---|---|
| Chạy 24/7, ổn định | Savings Plans hoặc RI |
| Dao động, không được ngắt | On-Demand |
| Chịu được ngắt | Spot |
| Cần chắc chắn có máy | Capacity Reservation (hoặc zonal RI) |
| License gắn phần cứng | Dedicated Host |
| Dev/test giờ hành chính | On-Demand + lịch stop |

## Ví dụ tổng hợp
Web chạy nền 4 máy cả ngày, giờ cao điểm thêm 6 máy trong 200 giờ/tháng; batch đêm 1.000 giờ máy. Giả định On-Demand 0,10, giá cam kết 0,06, Spot 0,03 USD/giờ.

| Phần | Toàn On-Demand | Phối hợp |
|---|---|---|
| Nền: 4 × 730 giờ | 292,00 | 175,20 (Savings Plans) |
| Đỉnh: 6 × 200 giờ | 120,00 | 120,00 (On-Demand) |
| Batch: 1.000 giờ | 100,00 | 30,00 (Spot) |
| **Tổng** | **512,00** | **325,20 USD** |

Giảm khoảng 36% mà phần web không chịu rủi ro bị ngắt.

## Thứ tự tối ưu
1. **Tắt** thứ không dùng.
2. **Right-size** bằng Compute Optimizer và đổi sang thế hệ mới hoặc Graviton.
3. **Scale** theo tải thay vì giữ công suất đỉnh.
4. Sau cùng mới **mua cam kết** theo mức nền đã ổn định. Cam kết trước khi right-size là khoá luôn phần lãng phí.

## Công cụ theo dõi
**Cost Explorer** gợi ý mức mua Savings Plans, xem utilization và coverage. **AWS Budgets** cảnh báo khi vượt ngưỡng.

## Đọc câu hỏi đề thi
Tìm lần lượt: (1) có được gián đoạn không, (2) chạy bao lâu, (3) có đổi cấu hình không, (4) có yêu cầu capacity hay license không. Bốn câu này loại được gần hết đáp án sai. "Most cost-effective" chỉ áp dụng cho các phương án **đã thoả** yêu cầu.

## Rà soát định kỳ
Mỗi quý, xem lại: tỉ lệ **utilization** của Savings Plans (cam kết có bị bỏ không?), tỉ lệ **coverage** (bao nhiêu usage còn trả giá On-Demand?), máy nhàn rỗi, volume không gắn vào đâu và snapshot quá cũ. Gắn cost allocation tag theo đội và môi trường để biết ai đang tiêu khoản nào.

## Bẫy thường gặp
- Một cách mua cho cả hệ thống.
- Cam kết 100% mức đỉnh: giờ thấp điểm phần cam kết bỏ không.
- Để batch chạy On-Demand dù đã có queue và chạy lại được.
`,
      focus: ['splan', 'od', 'spot'],
      adds: [],
      flows: [
        { label: 'Phần nền được giảm giá', path: ['splan', 'od'], ok: true, note: 'Cam kết đúng bằng mức luôn chạy.' },
        { label: 'Batch chạy trên Spot, báo ngắt qua sự kiện', path: ['spot', 'events'], ok: true, note: 'Việc bị ngắt được xếp lại hàng.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'spot-reclaim',
      title: 'AWS lấy lại Spot Instance',
      question: 'Một phần tải chạy trên Spot. Khi capacity bị thu hồi thì chuyện gì xảy ra?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'On-Demand và Spot cùng xử lý', path: ['od', 'spot'], ok: true, note: 'Cả hai lấy việc từ cùng nguồn.' }],
          explanation: 'Phần nền ở On-Demand, phần thêm ở Spot.',
        },
        {
          label: 'Có interruption notice',
          failed: [],
          flows: [{ label: 'Cảnh báo 2 phút', path: ['spot', 'events', 'od'], ok: true, note: 'Lưu checkpoint, ngừng nhận việc mới.' }],
          explanation: 'Trong 2 phút ứng dụng phải rút việc ra ngoài máy.',
        },
        {
          label: 'Spot bị terminate',
          failed: ['spot'],
          flows: [
            { label: 'On-Demand làm tiếp', path: ['events', 'od'], ok: true, note: 'Công suất giảm nhưng hệ thống còn chạy.' },
            { label: 'Gửi việc tới máy đã mất', path: ['od', 'spot'], ok: false, note: 'Không còn ai nhận.' },
          ],
          explanation: 'Nếu có nhiều instance type và AZ, Auto Scaling sẽ tìm pool Spot khác. Trạng thái lưu trên instance store của máy cũ mất hẳn.',
        },
      ],
    },
    {
      id: 'capacity-shortage',
      title: 'AZ hết máy đúng ngày sự kiện',
      question: 'Đến giờ mở bán, EC2 báo thiếu capacity cho loại máy bạn cần. Cách nào tránh được?',
      steps: [
        {
          label: 'Chỉ dựa vào On-Demand',
          failed: ['odcr'],
          flows: [{ label: 'Launch thêm máy', path: ['od', 'az-b'], ok: false, note: 'On-Demand không hứa luôn có capacity.' }],
          explanation: 'Có Savings Plans cũng không giúp: nó chỉ giảm giá.',
        },
        {
          label: 'Đã giữ chỗ trước',
          failed: [],
          flows: [{ label: 'Launch vào chỗ đã giữ', path: ['odcr', 'od'], ok: true, note: 'Chỗ đã thuộc về account của bạn.' }],
          explanation: 'Capacity Reservation tính tiền từ lúc hoạt động dù chưa launch, nên tạo sát ngày và huỷ sau sự kiện.',
        },
      ],
    },
    {
      id: 'host-failure',
      title: 'Host vật lý gặp lỗi',
      question: 'Phần cứng bên dưới một instance hỏng. Cái gì còn, cái gì mất?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'Instance dùng EBS', path: ['ec2-r', 'ebs'], ok: true, note: 'Dữ liệu bền nằm ngoài host.' }],
          explanation: 'EBS tách khỏi máy chủ vật lý.',
        },
        {
          label: 'Instance không phản hồi',
          failed: ['ec2-r'],
          flows: [{ label: 'Gọi tới instance', path: ['ec2-m', 'ec2-r'], ok: false, note: 'System status check fail.' }],
          explanation: 'Automatic recovery chuyển instance sang host khác.',
        },
        {
          label: 'Đã phục hồi',
          failed: [],
          flows: [{ label: 'Instance cũ trở lại', path: ['ebs', 'ec2-r'], ok: true, note: 'Cùng instance ID, IP và volume; RAM mất.' }],
          explanation: 'Trong lúc chờ vẫn có downtime. Cần liên tục thì chạy ít nhất hai máy ở hai AZ sau load balancer.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'compute-q01',
      domain: 4,
      stem: 'Công ty chạy tải 24/7 trên EC2 trong 3 năm tới, dự định đổi instance family và chuyển một phần sang Fargate. Cách mua nào phù hợp nhất?',
      options: ['Standard Reserved Instances 3 năm', 'Compute Savings Plans 3 năm', 'EC2 Instance Savings Plans 3 năm', 'Spot Instances với nhiều instance type'],
      answer: [1],
      why: [
        'Standard RI không đổi được family và không áp cho Fargate.',
        'Áp cho mọi family, Region và cả Fargate, Lambda.',
        'Bị khoá vào một family trong một Region, không áp cho Fargate.',
        'Spot có thể bị ngắt, không hợp tải phải chạy liên tục.',
      ],
    },
    {
      id: 'compute-q02',
      domain: 4,
      stem: 'Job phân tích ảnh chạy mỗi đêm, chia thành nhiều task nhỏ lấy từ queue, task hỏng được chạy lại. Lựa chọn rẻ nhất?',
      options: ['On-Demand, dùng size lớn hơn để xong sớm', 'Reserved Instances 1 năm cho đủ máy ban đêm', 'Spot Instances trải nhiều type và nhiều AZ', 'Dedicated Hosts chia sẻ cho các account'],
      answer: [2],
      why: [
        'Trả giá cao nhất dù tải chịu được gián đoạn.',
        'Cam kết trả cả ban ngày không dùng.',
        'Tải chịu lỗi và chạy lại được, đúng sở trường của Spot.',
        'Dành cho license và compliance, đắt hơn nhiều.',
      ],
    },
    {
      id: 'compute-q03',
      domain: 2,
      stem: 'Cần chắc chắn có 40 máy cùng loại ở một AZ trong 5 ngày diễn ra sự kiện vào tháng sau, không muốn cam kết 1 năm. Chọn gì?',
      options: ['On-Demand Capacity Reservation cho AZ đó', 'Compute Savings Plans theo mức đỉnh sự kiện', 'Regional Reserved Instances cho 40 máy', 'Spot Fleet với max price cao hơn On-Demand'],
      answer: [0],
      why: [
        'Giữ capacity đúng AZ, không bắt buộc hợp đồng 1 năm.',
        'Không giữ capacity và cam kết tối thiểu 1 năm.',
        'Regional RI không giữ capacity và cam kết 1 năm trở lên.',
        'Spot không đảm bảo capacity dù đặt giá nào.',
      ],
    },
    {
      id: 'compute-q04',
      domain: 1,
      stem: 'Phần mềm có license tính theo số physical core và phải gắn với một server cụ thể. Chọn gì?',
      options: ['Dedicated Instances trong cùng một Region', 'Spread placement group trên nhiều rack', 'Instance size metal mua dạng Spot', 'Dedicated Hosts với host affinity'],
      answer: [3],
      why: [
        'Không thấy socket, core và không chọn được server.',
        'Chỉ tách phần cứng, không giải quyết license.',
        'Có thể bị ngắt và không cố định một server.',
        'Thấy được socket/core và giữ instance trên đúng host.',
      ],
    },
    {
      id: 'compute-q05',
      domain: 3,
      stem: 'Ứng dụng HPC dùng MPI, các node trao đổi liên tục và cần độ trễ thấp nhất. Cấu hình nào?',
      options: ['Spread placement group trải qua ba AZ', 'Cluster placement group trong một AZ, dùng EFA', 'Partition placement group với bảy partition', 'Auto Scaling group cân bằng đều hai Region'],
      answer: [1],
      why: [
        'Cố ý đặt xa nhau, tăng độ trễ.',
        'Đặt gần nhau về mạng và dùng giao diện dành cho HPC.',
        'Tối ưu cô lập lỗi, không phải độ trễ.',
        'Độ trễ liên Region lớn.',
      ],
    },
    {
      id: 'compute-q06',
      domain: 2,
      stem: 'Ba instance quorum trong cùng một AZ không được cùng hỏng vì một rack. Cách đơn giản nhất?',
      options: ['Spread placement group cho ba instance', 'Cluster placement group cho ba instance', 'Ba Elastic IP gắn cho ba instance đó', 'Một Capacity Reservation cho ba instance'],
      answer: [0],
      why: [
        'Mỗi instance nằm trên rack có nguồn và mạng riêng.',
        'Cluster xếp chúng gần nhau, dễ cùng hỏng.',
        'Địa chỉ IP không ảnh hưởng vị trí phần cứng.',
        'Chỉ giữ chỗ, không quyết định tách rack.',
      ],
    },
    {
      id: 'compute-q07',
      domain: 3,
      stem: 'Ứng dụng mất 25 phút nạp dữ liệu vào RAM sau khi boot. Muốn tắt ngoài giờ để tiết kiệm mà sáng hôm sau dùng được ngay. Làm gì?',
      options: ['Stop instance mỗi tối rồi start lại sáng', 'Terminate rồi launch lại từ golden AMI', 'Bật hibernation khi launch và hibernate mỗi tối', 'Dùng instance store để lưu cache qua đêm'],
      answer: [2],
      why: [
        'Stop làm mất RAM, phải nạp lại 25 phút.',
        'AMI giúp cài đặt nhanh nhưng RAM vẫn trống.',
        'RAM được ghi xuống EBS và nạp lại khi start.',
        'Instance store mất dữ liệu khi stop.',
      ],
    },
    {
      id: 'compute-q08',
      domain: 1,
      stem: 'Ứng dụng trên EC2 cần đọc một S3 bucket. Cách cấp quyền an toàn nhất?',
      options: ['Ghi access key vào user data khi launch', 'Nướng file credential vào AMI dùng chung', 'Mở bucket cho mọi IP trong dải VPC đó', 'Gắn IAM role qua instance profile'],
      answer: [3],
      why: [
        'User data đọc được từ instance và là key dài hạn.',
        'Mọi người dùng AMI đều lấy được key.',
        'Quyền dựa trên mạng, không theo danh tính ứng dụng.',
        'Credential tạm, tự xoay, không lưu bí mật trên máy.',
      ],
    },
    {
      id: 'compute-q09',
      domain: 2,
      stem: 'Một đội dùng AMI tự tạo ở Region chính và muốn launch được cùng cấu hình ở Region dự phòng. Cần làm gì?',
      options: ['Dùng lại đúng AMI ID ở Region dự phòng', 'Copy AMI sang Region dự phòng trước', 'Chuyển AMI sang chế độ public cho gọn', 'Tạo VPC peering giữa hai Region đó'],
      answer: [1],
      why: [
        'AMI ID chỉ có nghĩa trong Region của nó.',
        'Bản copy tạo AMI mới tại Region đích.',
        'Public không làm AMI xuất hiện ở Region khác, còn lộ dữ liệu.',
        'Peering nối mạng, không sao chép image.',
      ],
    },
    {
      id: 'compute-q10',
      domain: 4,
      stem: 'Máy dev chỉ dùng khoảng 9 giờ mỗi ngày làm việc. Cách tiết kiệm hợp lý nhất?',
      options: ['On-Demand và stop/start theo lịch', 'Standard Reserved Instances loại 3 năm', 'Dedicated Instances để giá ổn định hơn', 'Capacity Reservation giữ máy cả tháng'],
      answer: [0],
      why: [
        'Chỉ trả compute lúc dùng, khoảng 200 giờ mỗi tháng.',
        'Trả cho cả 730 giờ trong 3 năm.',
        'Đắt hơn, không giải quyết thời gian nhàn.',
        'Giữ chỗ tính tiền cả khi không chạy.',
      ],
    },
    {
      id: 'compute-q11',
      domain: 3,
      stem: 'Database trong bộ nhớ cần tỉ lệ memory trên vCPU cao. Family nào?',
      options: ['C (compute optimized)', 'T (burstable)', 'R (memory optimized)', 'P (accelerated computing)'],
      answer: [2],
      why: [
        'Ít memory trên mỗi vCPU.',
        'CPU bùng nổ theo credit, không dành cho tỉ lệ memory cao.',
        'Được thiết kế cho tải nặng memory.',
        'GPU cho ML và đồ hoạ.',
      ],
    },
    {
      id: 'compute-q12',
      domain: 3,
      stem: 'Nhà máy cần xử lý dữ liệu cảm biến tại chỗ với vài mili giây, dùng cùng API AWS và cần cả RDS tại chỗ. Chọn gì?',
      options: ['Outposts server 1U đặt trong phòng máy', 'Outposts rack đặt tại nhà máy', 'Local Zone ở thành phố gần nhất đó', 'CloudFront với edge gần nhà máy nhất'],
      answer: [1],
      why: [
        'Outposts server không hỗ trợ RDS.',
        'Chạy tại chỗ và hỗ trợ RDS.',
        'Không nằm trong toà nhà, độ trễ phụ thuộc đường truyền.',
        'CDN không chạy database.',
      ],
    },
    {
      id: 'compute-q13',
      domain: 4,
      stem: 'Chọn HAI phát biểu đúng về Savings Plans và Reserved Instances.',
      options: ['Savings Plans tự giữ sẵn capacity ở từng AZ', 'Zonal RI giữ capacity trong AZ đã chọn', 'Convertible RI bán lại được trên Marketplace', 'Compute Savings Plans áp dụng cả cho Lambda', 'Regional RI giữ capacity ở mọi AZ cùng lúc'],
      answer: [1, 3],
      why: [
        'Savings Plans không giữ capacity.',
        'Đúng: zonal RI vừa giảm giá vừa giữ chỗ.',
        'Chỉ Standard RI bán lại được.',
        'Đúng: áp cho EC2, Fargate và Lambda.',
        'Regional RI không giữ capacity.',
      ],
    },
    {
      id: 'compute-q14',
      domain: 3,
      stem: 'Chọn HAI cách giúp instance mới sẵn sàng phục vụ nhanh hơn khi scale-out.',
      options: ['Cài toàn bộ phần mềm bằng user data lúc boot', 'Dùng golden AMI đã cài sẵn phần mềm', 'Bắt buộc IMDSv2 cho mọi instance mới', 'Giữ máy đã hibernate để resume khi cần', 'Đặt mọi instance vào spread placement group'],
      answer: [1, 3],
      why: [
        'Đây là nguyên nhân làm boot chậm.',
        'Đúng: bỏ được thời gian cài đặt.',
        'Là biện pháp bảo mật, không đổi thời gian boot.',
        'Đúng: resume bỏ qua khởi tạo lại.',
        'Chỉ ảnh hưởng vị trí phần cứng.',
      ],
    },
  ],
};
