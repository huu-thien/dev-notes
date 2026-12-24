---
title: "Amazon VPC: gói tin đi đâu và vì sao bị chặn"
status: done
---

# Amazon VPC: gói tin đi đâu và vì sao bị chặn

> [!summary]
> VPC là một mạng do phần mềm dựng nên. Không có switch, không có router để bạn đăng nhập. Mỗi gói tin rời một ENI được đối chiếu với security group, route table và NACL rồi chuyển tới host đích. Gần như mọi sự cố mạng trên AWS trả lời được bằng ba câu: route table của subnet này trỏ đi đâu, SG và NACL có cho qua không, và chiều về có đường không.

## Mục lục

- [VPC thật ra là gì](#vpc-thật-ra-là-gì)
- [Chia địa chỉ](#chia-địa-chỉ)
- [Route table: public và private từ đâu ra](#route-table-public-và-private-từ-đâu-ra)
- [NAT Gateway](#nat-gateway)
- [Security group và NACL](#security-group-và-nacl)
- [Gọi dịch vụ AWS mà không ra ngoài](#gọi-dịch-vụ-aws-mà-không-ra-ngoài)
- [Nối nhiều VPC](#nối-nhiều-vpc)
- [Nối về on-premises](#nối-về-on-premises)
- [DNS trong VPC](#dns-trong-vpc)
- [Gỡ lỗi kết nối](#gỡ-lỗi-kết-nối)
- [Một layout tham khảo](#một-layout-tham-khảo)
- [Khi đề hoặc yêu cầu nói tới](#khi-đề-hoặc-yêu-cầu-nói-tới)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## VPC thật ra là gì

Hai khách hàng cùng dùng `10.0.0.0/16` trên chung hạ tầng vật lý mà không đụng nhau, vì địa chỉ trong VPC là địa chỉ ảo. Hệ thống nền của AWS giữ bảng ánh xạ: IP này của VPC này đang nằm trên host vật lý nào. Khi instance gửi gói, host bọc gói tin lại, gắn định danh VPC và gửi thẳng tới host đích.

Nhìn VPC theo cách đó thì vài điều khó hiểu trở nên hiển nhiên:

- **Không có broadcast và multicast** kiểu mạng LAN. Mẹo chiếm IP ảo bằng gratuitous ARP (keepalived, VRRP) không chạy nguyên bản. Muốn chuyển IP phải gọi API EC2 để gắn lại ENI hoặc secondary IP.
- **Router `.1` không phải một thiết bị.** Nó không nghẽn và không hỏng riêng lẻ. "VPC router" là logic chạy ở từng host.
- **Bật chế độ promiscuous không nghe lén được** gói của máy bên cạnh. Hạ tầng chỉ giao cho ENI những gói gửi tới nó.
- Instance mặc định bị kiểm tra **source/destination check**: gói có IP nguồn và đích đều không phải của nó thì bị bỏ. Máy làm NAT, router hay VPN phải tắt kiểm tra này.

VPC trải khắp Region, nhưng **subnet nằm trọn trong một AZ**. Chọn subnet tức là chọn AZ.

## Chia địa chỉ

```text
VPC 10.0.0.0/16
  AZ a: public 10.0.0.0/24   private-app 10.0.16.0/20   private-db 10.0.64.0/24
  AZ b: public 10.0.1.0/24   private-app 10.0.32.0/20   private-db 10.0.65.0/24
```

VPC nhận CIDR từ `/16` tới `/28`. Mỗi subnet mất 5 địa chỉ: `.0` (network), `.1` (router), `.2` (DNS), `.3` (AWS giữ lại), và địa chỉ cuối. Một `/28` có 16 địa chỉ thì dùng được 11.

Sai lầm đắt nhất ở bước này là chọn CIDR trùng với VPC khác hoặc mạng công ty. Lúc mới tạo thì không sao. Tới ngày cần peering hay VPN thì không định tuyến được, và **không đổi được CIDR chính** của VPC đang chạy. Cách chữa là dựng VPC mới rồi chuyển workload. Tổ chức nhiều account nên cấp dải từ một nơi, ví dụ bằng VPC IPAM.

Sai lầm thứ hai là chia subnet private quá nhỏ. Với EKS dùng VPC CNI mặc định, mỗi pod lấy một IP thật của subnet. Interface endpoint, ALB, Lambda gắn VPC cũng lấy IP. ALB cần subnet có ít nhất 8 địa chỉ trống để co giãn. Vì vậy ở ví dụ trên subnet app là `/20` còn public chỉ là `/24`.

Default VPC có sẵn ở mỗi Region và subnet nào cũng public. Dùng để thử thì được. Quota mặc định là 5 VPC mỗi Region và 200 subnet mỗi VPC, tăng được.

## Route table: public và private từ đâu ra

Subnet không có thuộc tính "public". Người ta gọi nó là public khi route table của nó có đường `0.0.0.0/0` tới **Internet Gateway**.

| Destination | Target | Ý nghĩa |
|---|---|---|
| `10.0.0.0/16` | `local` | Trong VPC |
| `0.0.0.0/0` | `igw-...` | Subnet public |
| `0.0.0.0/0` | `nat-...` | Private, chỉ đi ra |
| `pl-s3...` | `vpce-...` | S3 qua Gateway Endpoint |

Route **cụ thể nhất** thắng, bất kể thứ tự viết. Gói tới `10.0.5.9` khớp cả `10.0.0.0/16` lẫn `0.0.0.0/0`, và `/16` dài hơn nên đi `local`. Hai route trùng hệt đích thì route tĩnh thắng route lan truyền từ VPN hoặc Direct Connect.

IGW không phải nút cổ chai và không cần bạn lo HA. Việc của nó là **NAT một-một**. Trong OS, `ip addr` chỉ thấy private IP. Public IP không nằm trên card mạng, IGW đổi địa chỉ khi gói đi qua. Hệ quả thực tế: phần mềm tự dò IP của mình (FTP passive, SIP, một số cụm database) sẽ quảng bá private IP ra ngoài và hỏng. Phải cấu hình public IP cho nó.

Để Internet vào được một instance cần đủ bốn thứ: route tới IGW, public IP (hoặc IPv6), SG cho inbound, NACL cho cả hai chiều. Thiếu một là timeout. Mọi public IPv4 đều tính tiền theo giờ, kể cả đang dùng, nên cách làm thường thấy là chỉ load balancer đứng ở public subnet.

IPv6 thì khác: địa chỉ nào cũng định tuyến được toàn cầu nên không có NAT che. Muốn "chỉ đi ra" thì dùng **egress-only Internet Gateway**. Nếu cần một chốt chặn cấp account thì bật **VPC Block Public Access**.

## NAT Gateway

Máy trong private subnet cần tải bản vá hoặc gọi API bên ngoài. Gói đi tới NAT Gateway, nó đổi IP nguồn và cổng nguồn thành của nó, ghi vào bảng, rồi chuyển ra IGW. Gói trả về được tra ngược bảng. Bên ngoài không chủ động mở kết nối vào được vì không có dòng nào trong bảng khớp.

Từ cái bảng đó sinh ra giới hạn hay làm người ta bất ngờ: mỗi IP của NAT chỉ giữ được **55.000 kết nối đồng thời tới cùng một đích** (cùng IP đích, cổng đích, giao thức), vì phân biệt các kết nối chỉ còn cổng nguồn. Một cụm worker cùng gọi một API có đúng một IP, mở kết nối mới cho mỗi request, sẽ chạm trần này trong khi băng thông còn rất dư. Dấu hiệu là metric `ErrorPortAllocation` khác 0. Sửa ở ứng dụng trước (dùng lại kết nối với keep-alive), rồi mới gắn thêm IP cho NAT.

Một bẫy khác là kết nối nhàn rỗi: quá 350 giây không có gói nào, NAT Gateway quên kết nối. Máy trong private subnet gửi tiếp thì nhận RST. Kết nối dài và im ắng, như truy vấn database chạy nhiều phút qua NAT, cần TCP keepalive ngắn hơn mức đó.

| | Zonal NAT Gateway | Regional NAT Gateway |
|---|---|---|
| Phạm vi | Một AZ | Tự mở rộng theo AZ có workload |
| Cần public subnet | Có | **Không** |
| HA | Tự tạo mỗi AZ một cái và route riêng | Tự động (mở sang AZ mới có thể mất tới 60 phút, trong lúc đó đi cross-AZ) |
| Private NAT | Có | Không |
| Số IP | Tối đa 8 | Tối đa 32 mỗi AZ |

Với NAT zonal, mỗi AZ cần một cái và route table riêng trỏ về NAT *cùng AZ*. Dùng chung một NAT cho ba AZ thì vừa mất Internet cả ba khi AZ chứa NAT hỏng, vừa trả phí truyền dữ liệu liên AZ. Loại regional bỏ được việc này, nhưng chú ý khoảng thời gian tối đa 60 phút khi mở sang AZ mới, và nó không làm private NAT.

Băng thông 5 Gbps tự tăng tới 100 Gbps, 1 tới 10 triệu gói mỗi giây. NAT Gateway không gắn security group. Tiền tính theo giờ cộng theo **từng GB đi qua**, và khoản sau thường mới là phần lớn hoá đơn.

## Security group và NACL

| Tiêu chí | Security Group | Network ACL |
|---|---|---|
| Gắn vào | ENI (instance, ALB, RDS...) | Subnet |
| Trạng thái | **Stateful** | **Stateless** |
| Loại rule | Chỉ Allow | Allow và Deny |
| Đánh giá | Gộp tất cả rule | Theo số thứ tự, khớp đầu tiên thắng |
| Mặc định (tạo mới) | Không inbound, allow mọi outbound | Custom NACL: deny tất cả. Default NACL: allow tất cả |
| Tham chiếu SG khác | Được | Không (chỉ CIDR) |
| Quota mặc định | 60 rule mỗi chiều, 5 SG mỗi ENI | 20 rule mỗi chiều |

Điều cần hiểu là "stateful" có nghĩa gì về mặt thực hành. Khi SG cho phép một kết nối, hệ thống ghi nhớ kết nối đó (connection tracking) và gói trả lời được đi qua mà không xét rule chiều ngược lại. Do đó:

- Web server chỉ cần mở inbound 443. Không cần rule outbound để trả lời.
- **Xoá rule không cắt ngay kết nối đang được theo dõi.** Bạn gỡ quyền SSH của một IP đang đăng nhập, phiên đó thường vẫn sống. Muốn cắt tức thì, dùng NACL.
- Số kết nối theo dõi được có trần theo instance type. Vượt trần thì gói bị bỏ mà không có log nào ở ứng dụng. Xem `conntrack_allowance_exceeded` của driver ENA khi máy chịu rất nhiều kết nối mà rớt lác đác.

Rule mở cho `0.0.0.0/0` với chiều kia cũng mở hoàn toàn thì kết nối không cần theo dõi, và lúc đó xoá rule là cắt ngay. Vì vậy hai tình huống nhìn giống nhau lại cho kết quả khác nhau.

SG nên tham chiếu lẫn nhau thay vì ghi IP:

```text
sg-alb : inbound 443 từ 0.0.0.0/0
sg-app : inbound 8080 từ sg-alb
sg-db  : inbound 5432 từ sg-app
```

`sg-app` nhận từ `sg-alb` nghĩa là "từ bất kỳ ENI nào đang mang `sg-alb`". Auto Scaling thêm bớt máy bao nhiêu cũng không phải sửa rule. Chú ý là so khớp theo **private IP**: máy app gọi ALB qua tên miền public thì gói đi ra Internet rồi quay lại với public IP, và rule tham chiếu SG không khớp nữa.

NACL không nhớ gì, mỗi gói xét riêng theo số thứ tự tăng dần, khớp rule đầu tiên là dừng. Client nối tới cổng 443 từ một cổng ngẫu nhiên, nên gói trả lời đi *tới* cổng ngẫu nhiên đó, và NACL phải mở dải ephemeral cho chiều ra:

```text
Inbound  100 ALLOW tcp 443        0.0.0.0/0
Inbound   90 DENY  tcp all        203.0.113.0/24   (chặn dải xấu, số nhỏ hơn nên thắng)
Outbound 100 ALLOW tcp 1024-65535 0.0.0.0/0
```

Phần lớn hệ thống để NACL mặc định (cho qua hết) và kiểm soát bằng SG. NACL đáng dùng khi cần **chặn** một dải IP, vì SG không có deny, hoặc khi cần một lớp chặn cấp subnet không phụ thuộc việc ai đó gắn nhầm SG. NACL không kiểm tra lưu lượng giữa hai máy trong cùng subnet.

## Gọi dịch vụ AWS mà không ra ngoài

S3, SQS, KMS là endpoint public. Máy trong private subnet muốn gọi phải qua NAT và trả tiền từng GB, trừ khi có VPC endpoint. Hai loại chính cùng tên nhưng cơ chế khác hẳn.

**Gateway endpoint** (chỉ S3 và DynamoDB) là một *dòng trong route table*. Đích là prefix list chứa dải IP của S3 trong Region. DNS không đổi, `s3.ap-southeast-1.amazonaws.com` vẫn ra IP public, chỉ là gói rẽ sang endpoint thay vì ra NAT, vì prefix đó cụ thể hơn `0.0.0.0/0`. Từ đây hiểu được các giới hạn: nó chỉ có tác dụng với subnet dùng route table đó, không phục vụ máy on-premises hay VPC peering (chúng không dùng route table của bạn), và bucket ở Region khác vẫn đi đường cũ. Nó miễn phí, nên gần như VPC nào cũng nên có.

**Interface endpoint** (PrivateLink) là một *ENI* có private IP trong subnet của bạn. Muốn dùng thì DNS phải trỏ về IP đó, và đó là việc của **private DNS**: trong VPC này, `sqs.ap-southeast-1.amazonaws.com` phân giải ra `10.0.x.x`. Vì là IP thật nên on-premises qua VPN hay Direct Connect cũng tới được. Vì là ENI nên nó có security group, và quên mở 443 ở SG đó là lý do số một khiến "bật endpoint xong thì mọi thứ timeout". Tính tiền theo giờ mỗi AZ và theo GB.

| Loại | Dùng cho | Cơ chế | Chi phí |
|---|---|---|---|
| **Gateway** | Chỉ S3 và DynamoDB | Thêm route (prefix list) | Miễn phí |
| **Interface** (PrivateLink) | Đa số AWS service, service của bên khác | ENI có private IP trong subnet | Theo giờ mỗi AZ + GB |
| **Gateway Load Balancer** | Chèn appliance kiểm tra traffic | Route tới endpoint | Theo giờ + GB |
| **Resource / Service network / Tunnel** | Truy cập resource hoặc mạng được chia sẻ (cùng VPC Lattice) | ENI | Theo giá PrivateLink/Lattice |

**Endpoint policy** chặn được một kiểu rò rỉ mà IAM không chặn: kẻ có mã chạy trong máy của bạn dùng *credential của họ* đẩy dữ liệu sang *bucket của họ*. IAM bên bạn không can dự. Endpoint policy chỉ cho phép bucket thuộc tổ chức bạn (`aws:ResourceOrgID`) thì chặn được, với điều kiện không còn đường nào khác ra Internet.

PrivateLink cũng dùng để cung cấp service của chính bạn cho VPC khác: đặt NLB phía trước, tạo endpoint service, bên kia tạo interface endpoint. Kết nối chỉ khởi tạo một chiều, và vì hai mạng không hề định tuyến cho nhau nên CIDR trùng vẫn chạy.

```bash
aws ec2 create-vpc-endpoint --vpc-id vpc-EXAMPLE \
  --service-name com.amazonaws.ap-southeast-1.s3 \
  --vpc-endpoint-type Gateway --route-table-ids rtb-EXAMPLE
```

## Nối nhiều VPC

| | VPC Peering | Transit Gateway | PrivateLink |
|---|---|---|---|
| Mô hình | 1-1 | Hub-and-spoke | Consumer → 1 service |
| Bắc cầu | **Không** | Có (theo TGW route table) | Không áp dụng |
| CIDR trùng | Không | Không (về cơ bản) | Được |
| Cross-Region / account | Có | Có (peering giữa TGW) | Có |
| Phí | Chỉ data transfer | Theo attachment-giờ + GB | Endpoint-giờ + GB |

**Peering không bắc cầu** là hệ quả của cách nó kiểm tra: gói qua peering chỉ được nhận nếu địa chỉ nguồn và đích thuộc đúng hai VPC đó. A nối B, B nối C, thì gói từ A tới C bị bỏ ở B, có thêm route cũng vô ích. Cũng vì vậy A không mượn được NAT Gateway hay VPN của B. Peering không có thiết bị ở giữa, nên độ trễ thấp nhất và chỉ trả phí truyền dữ liệu. Với vài VPC thì đó là lựa chọn tốt nhất.

**Transit Gateway** là một router thật sự, có route table riêng. Hai khái niệm phải phân biệt: **association** quyết định gói *đi vào* từ một attachment được tra ở bảng nào, **propagation** quyết định route *của* attachment được ghi vào bảng nào. Tách prod và dev là việc gắn hai nhóm vào hai bảng và không cho lan truyền chéo, trong khi cả hai đều thấy VPC dùng chung.

Lỗi thường gặp với TGW là chỉ cấu hình TGW mà quên route table trong VPC. Gói rời subnet theo route table của *subnet*, nên phải có dòng `10.0.0.0/8 → tgw-...` ở đó, ở cả hai phía. Khi đặt firewall ở VPC trung tâm trải nhiều AZ, bật **appliance mode** cho attachment đó. Không bật thì chiều đi và chiều về có thể qua hai firewall khác nhau, và firewall stateful bỏ gói vì chưa từng thấy đầu kết nối.

TGW nhận tới 5.000 attachment, mỗi VPC attachment tới 100 Gbps mỗi AZ. Còn có **VPC sharing** (nhiều account dùng chung subnet của một VPC), **Cloud WAN** cho mạng nhiều Region quản lý bằng policy, và **VPC Lattice** nối service với service ở tầng HTTP kèm IAM.

## Nối về on-premises

| | Site-to-Site VPN | Direct Connect | Client VPN |
|---|---|---|---|
| Ai kết nối | Mạng công ty → AWS | Mạng công ty → AWS | Từng người dùng → AWS/on-prem |
| Đường truyền | IPsec qua Internet | Cáp riêng tại DX location | OpenVPN |
| Triển khai | Vài phút đến vài giờ | Vài tuần đến vài tháng | Nhanh |
| Băng thông | 1,25 Gbps/tunnel; tunnel băng thông lớn tới 5 Gbps (TGW/Cloud WAN) | Dedicated 1/10/100/400 Gbps; hosted nhỏ hơn qua partner | Theo người dùng |
| Mã hoá | Có sẵn | **Không mặc định** (dùng MACsec ở port hỗ trợ, hoặc VPN chạy trên DX) | Có |
| Độ ổn định | Phụ thuộc Internet | Ổn định | — |

**Site-to-Site VPN** có hai tunnel ở hai AZ. Nhiều đội chỉ cấu hình một rồi mất kết nối khi AWS bảo trì. Một tunnel tới 1,25 Gbps (loại băng thông lớn tới 5 Gbps qua TGW hoặc Cloud WAN), và cộng nhiều tunnel bằng ECMP cần TGW cùng BGP. Dù vậy một luồng TCP đơn vẫn chỉ đi trên một tunnel.

**Direct Connect** là cáp riêng, độ trễ ổn định, giá truyền dữ liệu ra rẻ hơn Internet, nhưng mất vài tuần tới vài tháng và **không mã hoá sẵn**. Cần mã hoá thì dùng MACsec ở port hỗ trợ hoặc chạy VPN bên trên. Ba loại virtual interface ứng với ba nơi cần tới: private VIF vào VPC, transit VIF vào TGW, public VIF tới endpoint public của AWS. **Direct Connect gateway** cho một đường cáp đi tới nhiều Region. Một đường DX là một điểm hỏng, nên phải có đường thứ hai ở location khác, hoặc VPN dự phòng nếu chấp nhận chậm hơn lúc sự cố.

VPN chạy được trong hôm nay còn DX thì chưa, nên lộ trình hay gặp là dựng VPN trước, đặt DX song song, sau đó giữ VPN làm dự phòng.

## DNS trong VPC

DNS của VPC nằm ở địa chỉ gốc cộng hai (`10.0.0.2`) và `169.254.169.253`. Mỗi ENI được **1.024 gói mỗi giây** tới các dịch vụ link-local, tính gộp cả DNS, metadata và NTP. Con số này không xin tăng được. Node Kubernetes chạy dày pod, mỗi lần gọi ra ngoài thử bốn năm hậu tố `search`, có thể vượt trần, và triệu chứng là phân giải tên thỉnh thoảng timeout. Giải pháp là cache DNS tại node.

Private hosted zone và private DNS của endpoint cần cả `enableDnsSupport` lẫn `enableDnsHostnames`. Phân giải tên hai chiều với on-premises cần Resolver endpoint, xem [Route 53](./07-route53.md).

## Gỡ lỗi kết nối

Triệu chứng cho biết nên tìm ở đâu:

| Thấy gì | Thường là |
|---|---|
| **Timeout** | Gói bị bỏ im lặng: SG, NACL, thiếu route, hoặc không có đường về |
| **Connection refused** | Mạng thông. Không có tiến trình nghe cổng đó, hoặc nó chỉ nghe `127.0.0.1` |
| Kết nối được, dữ liệu nhỏ qua, dữ liệu lớn treo | MTU. ICMP "fragmentation needed" bị chặn nên Path MTU Discovery hỏng |
| Lúc được lúc không, theo từng máy | Một AZ thiếu route hoặc NAT, hoặc một target sai SG |
| Không phân giải được tên | Thuộc tính DNS của VPC, private DNS của endpoint |

Dòng MTU cần giải thích thêm. Trong VPC, gói có thể lớn 9001 byte. Ra Internet là 1500, qua Transit Gateway và NAT Gateway là 8500. Hai đầu dùng ICMP để hạ kích thước. SG chặn hết ICMP trên đường đó thì bắt tay TCP vẫn xong (gói nhỏ), còn phản hồi lớn thì mất hút.

**VPC Flow Logs** ghi metadata từng luồng kèm `ACCEPT` hoặc `REJECT`, không ghi nội dung. Thấy `ACCEPT` ở chiều vào và `REJECT` ở chiều ra thì gần như chắc chắn là NACL thiếu ephemeral port, vì SG stateful không tạo ra kiểu này. **Reachability Analyzer** phân tích cấu hình và chỉ đúng thành phần chặn, không cần gửi gói nào. Cần xem cả nội dung gói thì dùng Traffic Mirroring.

Để vào máy trong private subnet, dùng **Session Manager** hoặc EC2 Instance Connect Endpoint. Bastion mở cổng 22 không còn cần thiết.

## Một layout tham khảo

```mermaid
flowchart TB
  U["Internet"] --> IGW["Internet Gateway"]
  IGW --> ALB["Public subnet: ALB"]
  ALB --> APP["Private subnet: App ASG hoac ECS"]
  APP --> DB[("Isolated subnet: Aurora Multi-AZ")]
  APP --> NAT["NAT Gateway"]
  NAT --> IGW
  APP --> GWE["Gateway Endpoint"] --> S3[("S3")]
```

Ba tầng subnet khác nhau ở route table: public có đường tới IGW, app có đường tới NAT, database không có đường nào ra ngoài. Tầng database cô lập không phải vì thiếu tin SG, mà để một lần sửa nhầm SG không đủ để lộ dữ liệu. Muốn lọc lưu lượng đi ra theo tên miền thì thêm **AWS Network Firewall**. Lọc ở tầng HTTP là việc của WAF, xem [Security services](./17-security-identity-services.md).

## Khi đề hoặc yêu cầu nói tới

**Tình huống:** Lambda trong private subnet ghi S3, yêu cầu không đi Internet và chi phí thấp nhất.
**Đáp án đúng:** Gateway VPC Endpoint cho S3.
**Vì sao:** Không cần NAT, không mất phí xử lý dữ liệu.

**Tình huống:** 40 VPC của nhiều account cần nói chuyện với nhau và với data center, prod tách khỏi dev.
**Đáp án đúng:** Transit Gateway với nhiều TGW route table, gắn Direct Connect gateway.
**Vì sao:** Một hub, phân đoạn bằng route table.

**Tình huống:** Nhà cung cấp SaaS cần cho hàng trăm khách truy cập API riêng tư, CIDR khách trùng nhau.
**Đáp án đúng:** PrivateLink (NLB + endpoint service).
**Vì sao:** Không cần định tuyến giữa hai mạng.

**Tình huống:** Cần đường truyền riêng băng thông ổn định, nhưng phải chạy trong tuần này.
**Đáp án đúng:** Dựng Site-to-Site VPN ngay, đặt Direct Connect song song.
**Vì sao:** DX cần thời gian lắp đặt.

## Câu hỏi phỏng vấn

> [!question]- Instance trong public subnet không truy cập được từ Internet, kiểm tra gì?
> Phân biệt timeout hay refused trước. Timeout thì xem public IP, route tới IGW, SG, NACL cả hai chiều. Refused thì vào máy xem tiến trình nghe địa chỉ nào. Reachability Analyzer rút ngắn được phần đầu.

> [!question]- Gỡ rule SSH của một IP khỏi security group nhưng phiên vẫn sống, vì sao?
> Kết nối đang được theo dõi thì không bị xét lại. Nó sống tới khi đóng hoặc hết hạn nhàn rỗi. Cần cắt ngay thì dùng NACL deny, hoặc kết thúc phiên trong máy.

> [!question]- Hoá đơn NAT Gateway tăng gấp mười, tìm nguyên nhân thế nào?
> Bật Flow Logs trên ENI của NAT, gom theo IP đích và nguồn. Thủ phạm hay gặp là đọc ghi S3 hoặc DynamoDB, kéo image từ ECR, đẩy log. Hai cái đầu có gateway endpoint miễn phí. ECR cần interface endpoint cho API cùng gateway endpoint S3, vì các layer image nằm ở S3.

> [!question]- Peering, Transit Gateway hay PrivateLink?
> Vài VPC cần thông mạng hai chiều thì peering. Nhiều VPC hoặc có on-premises thì TGW. Chỉ cần dùng một service của bên kia, hoặc CIDR trùng, thì PrivateLink, và nó cũng là lựa chọn mở ít quyền nhất.

> [!question]- Vì sao NACL cần mở ephemeral port còn SG thì không?
> SG nhớ kết nối nên tự cho gói trả lời qua. NACL xét từng gói riêng, mà gói trả lời đi tới cổng ngẫu nhiên phía client.

## Tham khảo

- [VPC User Guide — quotas](https://docs.aws.amazon.com/vpc/latest/userguide/amazon-vpc-limits.html)
- [NAT gateway basics](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-basics.html)
- [Regional NAT gateways](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html)
- [PrivateLink concepts](https://docs.aws.amazon.com/vpc/latest/privatelink/concepts.html)
- [Transit Gateway quotas](https://docs.aws.amazon.com/vpc/latest/tgw/transit-gateway-quotas.html)
- [Site-to-Site VPN quotas](https://docs.aws.amazon.com/vpn/latest/s2svpn/vpn-limits.html)
- [What is Direct Connect](https://docs.aws.amazon.com/directconnect/latest/UserGuide/Welcome.html)
- [VPC Block Public Access](https://docs.aws.amazon.com/vpc/latest/userguide/security-vpc-bpa.html)

---

← [DynamoDB](./05-dynamodb.md) · [Route 53](./07-route53.md) → · Liên quan: [Migration và hybrid](../03-architecture-patterns/08-migration-and-hybrid.md) · [Security architecture](../03-architecture-patterns/06-security-architecture.md)
- [Route priority](https://docs.aws.amazon.com/vpc/latest/userguide/route-tables-priority.html)
- [Security group connection tracking](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-connection-tracking.html)
- [Gateway endpoints](https://docs.aws.amazon.com/vpc/latest/privatelink/gateway-endpoints.html)
- [DNS attributes và quota của Route 53 Resolver](https://docs.aws.amazon.com/vpc/latest/userguide/AmazonDNS-concepts.html)
- [Network MTU](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/network_mtu.html)

---

← [DynamoDB](./05-dynamodb.md) · [Route 53](./07-route53.md) → · Liên quan: [Migration và hybrid](../03-architecture-patterns/08-migration-and-hybrid.md) · [Security architecture](../03-architecture-patterns/06-security-architecture.md)
