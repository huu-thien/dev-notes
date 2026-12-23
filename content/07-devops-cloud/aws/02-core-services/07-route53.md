---
title: "Amazon Route 53: DNS trả lời gì, và vì sao đổi hướng không tức thì"
status: done
---

# Amazon Route 53: DNS trả lời gì, và vì sao đổi hướng không tức thì

> [!summary]
> Route 53 chỉ trả lời câu hỏi "tên này ứng với địa chỉ nào". Câu trả lời có thể khác nhau tuỳ người hỏi và tuỳ máy chủ nào đang khoẻ, nhưng sau khi trả lời xong thì nó không còn vai trò gì. Traffic không đi qua Route 53. Mọi giới hạn của failover bằng DNS đều bắt nguồn từ đây: câu trả lời đã phát ra thì không thu lại được.

## Mục lục

- [Một lần phân giải tên](#một-lần-phân-giải-tên)
- [Zone và record](#zone-và-record)
- [Alias và CNAME](#alias-và-cname)
- [Routing policy](#routing-policy)
- [Health check và thời gian failover thật](#health-check-và-thời-gian-failover-thật)
- [DNS giữa VPC và on-premises](#dns-giữa-vpc-và-on-premises)
- [So với các dịch vụ định tuyến khác](#so-với-các-dịch-vụ-định-tuyến-khác)
- [Gỡ lỗi](#gỡ-lỗi)
- [Khi yêu cầu nói tới](#khi-yêu-cầu-nói-tới)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Một lần phân giải tên

```mermaid
sequenceDiagram
  participant C as Client
  participant R as Recursive resolver
  participant N as Route 53 name server
  participant A as Ung dung
  C->>R: api.example.com la gi?
  R->>N: hoi authoritative (neu cache het han)
  N-->>R: tra loi theo routing policy, kem TTL
  R-->>C: dia chi IP
  C->>A: ket noi truc tiep, khong qua Route 53
```

Trình duyệt không hỏi Route 53. Nó hỏi hệ điều hành, hệ điều hành hỏi **recursive resolver** (của nhà mạng, của công ty, hoặc 8.8.8.8), và resolver mới đi hỏi Route 53. Câu trả lời được cache ở *từng tầng* theo TTL. Hai hệ quả:

- Route 53 thường chỉ thấy IP của **resolver**, không thấy IP người dùng. Nhiều resolver công cộng gửi kèm một phần địa chỉ client (EDNS Client Subnet) và Route 53 dùng nó nếu có. Resolver không gửi thì người ở Hà Nội dùng DNS công ty đặt tại Singapore sẽ bị coi là ở Singapore.
- Đổi record xong, mỗi resolver nhận bản mới vào một thời điểm khác nhau. "DNS đang lan truyền" thực chất là các bản cache cũ hết hạn dần, không có ai đẩy bản mới đi cả.

TTL quyết định mức kiên nhẫn đó. Record tham gia failover nên để 60 tới 120 giây. NS, MX ít đổi thì vài giờ tới một ngày. Trước khi chuyển hệ thống, hạ TTL xuống 60 giây và **chờ hết TTL cũ** rồi mới đổi record. Hạ TTL cùng lúc với đổi record thì vô ích, vì cache hiện có vẫn theo TTL cũ. Sau khi chuyển, giữ hệ thống cũ chạy thêm, vì luôn có client không tôn trọng TTL.

## Zone và record

| Loại hosted zone | Phân giải từ | Dùng cho |
|---|---|---|
| Public | Internet | Website, API công khai |
| Private | Các VPC được associate (cả cross-account) | Tên nội bộ |

Hosted zone là tập hợp record của một domain. Tạo public hosted zone cho domain mua ở nơi khác thì phải sang registrar trỏ name server về bốn địa chỉ Route 53 cấp. Quên bước này thì sửa record bao nhiêu cũng không có tác dụng. Xoá zone rồi tạo lại cũng sinh bốn name server *khác*, và domain chết cho tới khi cập nhật registrar.

Private hosted zone chỉ trả lời cho VPC được gắn. Nếu trùng tên với public zone, trong VPC private zone được ưu tiên **trọn vẹn**: mặc định, tên nào không có trong private zone thì trả `NXDOMAIN`, không rơi về public (nay có tuỳ chọn *public DNS fallback* phải bật riêng cho zone). Tạo private zone `example.com` để đặt một tên nội bộ, rồi phát hiện mọi máy trong VPC không vào được `www.example.com`, là sự cố kinh điển. Dùng subdomain riêng như `internal.example.com`.

| Record | Ý nghĩa |
|---|---|
| A / AAAA | Tên → IPv4 / IPv6 |
| CNAME | Tên → tên khác |
| MX, TXT | Mail; xác minh domain, SPF, DKIM |
| NS, SOA | Uỷ quyền và thông tin zone |
| CAA | CA nào được cấp chứng chỉ |
| SRV, PTR, HTTPS/SVCB... | Trường hợp chuyên biệt |

## Alias và CNAME

Chuẩn DNS cấm CNAME đứng chung với record khác ở cùng một tên. Đỉnh domain (`example.com`) bắt buộc có NS và SOA, nên không thể là CNAME. Trong khi đó load balancer chỉ cho bạn một cái tên, IP của nó thay đổi.

**Alias** giải bài toán này ở phía server: Route 53 tự tra đích và trả thẳng record A cho client. Client không biết có bước trung gian, nên không vi phạm gì.

| Tiêu chí | Alias | CNAME |
|---|---|---|
| Ở zone apex (`example.com`) | Được | **Không** |
| Trỏ tới | AWS resource được hỗ trợ, hoặc record cùng zone | Bất kỳ tên DNS nào |
| Phí truy vấn tới AWS resource | Miễn phí | Tính phí |
| TTL | Theo resource đích, không tự đặt | Tự đặt |
| Phản ứng khi IP đích đổi | Tự động | Qua phân giải thêm |

Alias chỉ trỏ được tới tài nguyên AWS trong danh sách hỗ trợ (CloudFront, ELB, API Gateway, S3 website, Global Accelerator, interface endpoint...) hoặc record cùng zone. Không alias được tới tên DNS của EC2 hay RDS. Với hai cái đó dùng CNAME ở subdomain.

## Routing policy

Khi có nhiều record cùng tên, policy quyết định trả record nào.

| Policy | Trả lời dựa trên | Use case |
|---|---|---|
| **Simple** | Một record, có thể nhiều giá trị, không health check | Một resource |
| **Weighted** | Trọng số 0–255 | Canary, blue/green, A/B |
| **Latency** | Region có độ trễ thấp nhất với người dùng | Multi-Region active-active |
| **Failover** | Primary khoẻ thì primary, không thì secondary | DR active-passive |
| **Geolocation** | Vị trí người dùng (châu lục/quốc gia/bang) | Tuân thủ, ngôn ngữ, giới hạn phân phối |
| **Geoproximity** | Khoảng cách tới resource, chỉnh bằng **bias** | Dịch dần vùng phục vụ |
| **Multivalue answer** | Tối đa 8 record khoẻ, ngẫu nhiên | Phân tải DNS đơn giản |
| **IP-based** | CIDR nguồn do bạn khai báo | Định tuyến theo ISP/mạng công ty |
| **AZ-affinity** | Resource cùng AZ / Region với nơi truy vấn, tự lùi ra mức rộng hơn | Giữ traffic trong AZ (private zone) |

Mấy điểm hay nhầm:

**Latency không phải khoảng cách.** AWS đo độ trễ từ các mạng tới từng Region theo thời gian và tra bảng đó. Người ở Việt Nam có thể được đưa tới Hong Kong hôm nay và Singapore tháng sau. Có quy định dữ liệu phải ở đâu thì dùng **Geolocation**, và luôn tạo record Default, nếu không người ở nơi chưa khai báo nhận về rỗng.

**Weighted chia lượt phân giải, không chia request.** Đặt 10% cho bản mới, nhưng một công ty lớn sau một resolver là cả nghìn người cùng nhận một câu trả lời trong một TTL. Tỉ lệ chỉ đúng khi có nhiều resolver khác nhau. Muốn chia chính xác theo request thì dùng weighted target group của ALB.

**Multivalue** trả tối đa 8 IP khoẻ, client tự chọn. Nó không biết tải của từng máy nên không thay load balancer được.

Các policy lồng nhau được: tầng ngoài latency chọn Region, trong mỗi Region là failover:

```mermaid
flowchart TB
  Q["api.example.com"] --> L{"Latency"}
  L --> US["us-east-1: Failover"]
  L --> AP["ap-southeast-1: Failover"]
  AP --> P["ALB primary (healthy)"]
  AP --> S["S3 trang bao tri (secondary)"]
```

## Health check và thời gian failover thật

Route 53 có các trạm kiểm tra ở nhiều nơi trên thế giới. Mỗi trạm tự kết luận sau số lần thất bại liên tiếp bạn đặt. Endpoint được coi là khoẻ khi **hơn 18%** số trạm thấy nó khoẻ. Ngưỡng thấp như vậy để một đoạn Internet hỏng không khiến cả hệ thống bị đánh dấu chết. Với HTTP, trạm phải kết nối TCP trong 4 giây và nhận mã 2xx hoặc 3xx trong 2 giây sau đó.

Do có nhiều trạm nên endpoint nhận vài request mỗi giây dù chu kỳ đặt 30 giây. Firewall phải cho dải IP của health checker vào.

| Loại health check | Theo dõi |
|---|---|
| Endpoint public | HTTP/HTTPS/TCP tới IP hoặc domain, từ nhiều vị trí toàn cầu, tuỳ chọn tìm chuỗi trong body |
| Endpoint private | Resource trong VPC hoặc on-premises, chạy từ nguồn đặt trong VPC của bạn (tính năng mới) |
| Calculated | Kết hợp nhiều health check (AND/OR/N trong M) |
| CloudWatch alarm | Theo alarm — cách cổ điển cho tài nguyên private |
| ARC routing control | Công tắc on/off điều khiển failover chủ động |

Tính thời gian người dùng thực sự bị ảnh hưởng, với chu kỳ 30 giây, ngưỡng 3, TTL 60:

```text
phát hiện      ~ 90 giây   (3 lần × 30 giây)
cache hết hạn  ~  0-60 giây
kết nối cũ     ~ tuỳ client: browser và SDK giữ keep-alive tới máy cũ
-> khoảng 1,5 đến 2,5 phút với client tử tế, lâu hơn với client cache DNS mãi
```

Dùng chu kỳ 10 giây thì phần đầu còn khoảng 30 giây. Cần nhanh hơn nữa hoặc client không tôn trọng TTL thì DNS không phải công cụ đúng. **Global Accelerator** cho IP cố định và đổi đích ở tầng mạng.

Với alias tới ELB, bật **Evaluate Target Health** là đủ, không cần health check riêng. Khi *tất cả* record đều hỏng thì Route 53 coi như tất cả đều khoẻ và vẫn trả lời, vì trả lời một địa chỉ có thể sống vẫn hơn trả rỗng.

### Đừng sửa record lúc cháy nhà

Route 53 tách hai phần. **Data plane** (trả lời truy vấn, chạy health check) phân tán toàn cầu, SLA 100%. **Control plane** (API sửa record) phụ thuộc vào `us-east-1`. Kế hoạch DR kiểu "Region chính sập thì ta vào console sửa record" dựa vào đúng phần có thể sập cùng. Hãy cấu hình failover và health check từ trước để lúc sự cố chỉ data plane phải làm việc. Muốn con người bấm nút thì dùng routing control của Application Recovery Controller, vốn được thiết kế cho việc này. AWS cũng đã thêm tuỳ chọn accelerated recovery cho public zone.

## DNS giữa VPC và on-premises

Resolver của VPC chỉ trả lời máy *trong* VPC, vì địa chỉ `.2` không tới được từ ngoài. Muốn hai phía hỏi được nhau phải đặt ENI làm cửa:

```mermaid
flowchart LR
  subgraph VPC
    E["EC2"] --> RV["Route 53 Resolver"]
    OUT["Outbound endpoint"]
    IN["Inbound endpoint"]
  end
  RV --> OUT -->|"rule corp.example.com"| OP["DNS on-premises"]
  OP -->|"truy van ten AWS noi bo"| IN --> RV
```

Tên endpoint đặt theo góc nhìn của VPC. **Inbound** là truy vấn từ công ty đi *vào* AWS để hỏi private hosted zone. **Outbound** là VPC hỏi *ra* DNS công ty theo rule từng domain. Ví dụ muốn interface endpoint của S3 dùng được từ văn phòng qua Direct Connect, cần inbound endpoint và một forwarder trên DNS công ty.

Rule chia sẻ qua AWS RAM, còn Route 53 Profiles gói cả zone, rule, firewall áp cho nhiều VPC. **DNS Firewall** chặn phân giải domain lạ. Đáng bật, vì mã độc có thể tuồn dữ liệu ra qua chính các truy vấn DNS kể cả khi subnet không có đường ra Internet. **Global Resolver** (2026) phục vụ client ngoài VPC.

## So với các dịch vụ định tuyến khác

| | Route 53 | CloudFront | Global Accelerator | ELB |
|---|---|---|---|---|
| Tầng | DNS | CDN HTTP(S) | Mạng anycast TCP/UDP | L4/L7 trong một Region |
| Traffic đi qua | Không | Có, có cache | Có, không cache | Có |
| IP tĩnh | — | Có tuỳ chọn anycast static IP | **2 anycast IPv4** | NLB (mỗi AZ) |
| Failover | Theo TTL | Origin failover | Dưới một phút, không phụ thuộc DNS | Gần tức thì giữa target |

Chúng xếp lớp lên nhau chứ không thay nhau: Route 53 trỏ tên về CloudFront, CloudFront gọi ALB, ALB chia cho target. So sánh sâu hơn ở [đây](../04-comparison-guides/05-cloudfront-vs-route53-vs-global-accelerator.md).

## Gỡ lỗi

- `dig +trace api.example.com` đi từ gốc xuống, bỏ qua cache, cho biết domain đang uỷ quyền cho name server nào.
- `dig @ns-xxx.awsdns-xx.com api.example.com` hỏi thẳng Route 53. Đúng ở đây mà sai ở máy người dùng thì vấn đề là cache.
- `aws route53 test-dns-answer` cho biết policy sẽ trả gì cho một resolver ở vị trí cụ thể.
- Trong VPC, xem `cat /etc/resolv.conf` và Resolver query log.

## Khi yêu cầu nói tới

**Tình huống:** Chạy chính ở Singapore, dự phòng ở Tokyo, tự chuyển khi Region chính lỗi.
**Đáp án đúng:** Failover routing với alias tới hai ALB, Evaluate Target Health (hoặc health check), TTL thấp.
**Vì sao:** Đúng mẫu active-passive ở tầng DNS.

**Tình huống:** Người dùng EU phải được phục vụ từ EU vì quy định dữ liệu.
**Đáp án đúng:** Geolocation.
**Vì sao:** Latency có thể đưa người dùng EU sang Region khác khi đường mạng nhanh hơn.

**Tình huống:** Ứng dụng VPN client cần allowlist IP cố định và failover cross-Region dưới một phút.
**Đáp án đúng:** Global Accelerator, không phải Route 53.
**Vì sao:** IP anycast tĩnh, không phụ thuộc DNS cache.

## Câu hỏi phỏng vấn

> [!question]- Vì sao đổi record rồi mà một số người vẫn vào server cũ?
> Resolver, OS, trình duyệt hoặc JVM còn giữ cache, và kết nối keep-alive đang mở thì không phân giải lại. Hạ TTL trước khi đổi ít nhất bằng TTL cũ, và giữ server cũ chạy tới khi hết request.

> [!question]- Alias khác CNAME thế nào?
> CNAME bảo client đi hỏi tên khác. Alias được Route 53 tự tra rồi trả thẳng địa chỉ. Vì vậy alias dùng được ở đỉnh domain, bớt một lần tra, và không tính phí khi trỏ tới tài nguyên AWS.

> [!question]- Failover bằng Route 53 mất bao lâu?
> Thời gian phát hiện (chu kỳ nhân ngưỡng) cộng TTL cộng độ lì của client. Cấu hình phổ biến cho kết quả khoảng một tới vài phút. Yêu cầu dưới một phút thì xem Global Accelerator.

> [!question]- Canary 5% bằng weighted record có chính xác không?
> Không hẳn. Nó chia lượt phân giải DNS, và mỗi câu trả lời được nhiều người dùng chung trong một TTL. Rút về 0% cũng phải chờ cache. Weighted target group ở ALB chính xác và rút nhanh hơn.

## Tham khảo

- [Choosing a routing policy](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy.html)
- [Alias vs non-alias records](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resource-record-sets-choosing-alias-non-alias.html)
- [Types of health checks](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/health-checks-types.html)
- [Route 53 Resolver](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver.html)

---

← [VPC](./06-vpc.md) · [ELB và Auto Scaling](./08-elb-and-auto-scaling.md) → · Liên quan: [CloudFront](./12-cloudfront.md) · [Disaster Recovery](../03-architecture-patterns/07-disaster-recovery.md)
- [How Route 53 determines whether an endpoint is healthy](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-determining-health-of-endpoints.html)
- [Best practices for Route 53 DNS](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/best-practices-dns.html)

---

← [VPC](./06-vpc.md) · [ELB và Auto Scaling](./08-elb-and-auto-scaling.md) → · Liên quan: [CloudFront](./12-cloudfront.md) · [Disaster Recovery](../03-architecture-patterns/07-disaster-recovery.md)
