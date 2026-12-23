// Chặng DNS và edge của SAA-C03. Số liệu tra từ docs.aws.amazon.com và trang giá AWS ngày 2026-12-23.
// Giá là giá công bố tại thời điểm tra, có thể thay đổi.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'edge',
  title: 'DNS và edge: Route 53, CloudFront, Global Accelerator',
  summary: 'Đưa người dùng tới đúng nơi (Route 53), cache gần họ (CloudFront) và đi đường tắt vào mạng AWS (Global Accelerator).',
  nodes: [
    { id: 'region-a', kind: 'region', label: 'Region Singapore', at: [4, -3.5], size: [10, 8], info: 'Region chính đang phục vụ ứng dụng.' },
    { id: 'region-b', kind: 'region', label: 'Region Frankfurt', at: [4, 5], size: [10, 7], info: 'Region thứ hai cho người dùng châu Âu và để dự phòng.' },
    { id: 'user-vn', kind: 'user', label: 'User Việt Nam', at: [-8.8, -2.5], info: 'Người dùng ở châu Á.' },
    { id: 'user-eu', kind: 'user', label: 'User châu Âu', at: [-8.8, 3.5], info: 'Người dùng ở châu Âu.' },
    { id: 'r53', kind: 'edge', label: 'Route 53', at: [-6.5, -5.5], info: 'DNS của AWS, chạy tại mạng edge toàn cầu. Nó chỉ **trả lời câu hỏi DNS**, không chuyển tiếp traffic.' },
    { id: 'hc', kind: 'monitor', label: 'Health check', at: [-3.5, -7.5], info: 'Bộ kiểm tra sức khoẻ của Route 53 từ nhiều nơi trên thế giới.' },
    { id: 'alb-a', kind: 'alb', label: 'ALB Singapore', at: [1, -3.5], info: 'Application Load Balancer ở Region chính.' },
    { id: 'ec2-a', kind: 'ec2', label: 'App Singapore', at: [4, -3.5], info: 'Ứng dụng web sau ALB.' },
    { id: 'db-a', kind: 'db', label: 'DB primary', at: [7, -3.5], info: 'Database ghi.' },
    { id: 's3-a', kind: 'service', label: 'S3 static (SG)', at: [3, -6.3], info: 'Bucket chứa ảnh, JS, CSS. Để **private**, chỉ CloudFront đọc được.' },
    { id: 's3-b', kind: 'service', label: 'S3 replica (FRA)', at: [3, 7.3], info: 'Bản sao bằng Cross-Region Replication, làm origin dự phòng.' },
    { id: 'alb-b', kind: 'alb', label: 'ALB Frankfurt', at: [1, 5], info: 'ALB của Region thứ hai.' },
    { id: 'ec2-b', kind: 'ec2', label: 'App Frankfurt', at: [4, 5], info: 'Bản sao ứng dụng ở Frankfurt.' },
    { id: 'db-b', kind: 'db', label: 'DB replica', at: [7, 5], info: 'Read replica cross-Region, có thể promote khi mất Region chính.' },
    { id: 'cf', kind: 'edge', label: 'CloudFront', at: [-4.5, -2], info: 'CDN: cache nội dung ở hàng trăm edge location, gần người dùng.' },
    { id: 'waf', kind: 'guard', label: 'AWS WAF', at: [-4.5, -4], info: 'Web ACL lọc request HTTP ngay tại edge: SQL injection, rate limit, geo match.' },
    { id: 'cf-fn', kind: 'function', label: 'Edge function', at: [-6.5, 0], info: 'CloudFront Functions hoặc Lambda@Edge chạy tại edge.' },
    { id: 'ga', kind: 'edge', label: 'Global Accelerator', at: [-4.5, 3], info: 'Cung cấp 2 địa chỉ anycast tĩnh và đưa traffic vào mạng AWS tại edge gần nhất.' },
  ],
  lessons: [
    {
      id: 'dns-basics',
      title: '1. DNS và Route 53: record, alias, TTL',
      body: `
## Route 53 làm gì
Route 53 là dịch vụ DNS (và đăng ký domain). Nó chứa **hosted zone**: tập record của một domain.

- **Public hosted zone**: trả lời cho internet.
- **Private hosted zone**: chỉ trả lời cho VPC được gắn vào.

DNS **không** chuyển tiếp request. Route 53 chỉ trả về địa chỉ, sau đó client tự nối thẳng tới đó.

## Các record hay gặp
| Type | Ý nghĩa |
|---|---|
| A / AAAA | Tên → IPv4 / IPv6 |
| CNAME | Tên → tên khác |
| MX, TXT, NS | Mail, xác thực, uỷ quyền |
| **Alias** | Mở rộng riêng của Route 53: A/AAAA trỏ tới resource AWS |

## Alias và CNAME (chắc chắn có trong đề)
| | CNAME | Alias |
|---|---|---|
| Dùng ở zone apex (example.com) | **Không** | **Được** |
| Đích | Tên bất kỳ | ELB, CloudFront, API Gateway, S3 website, Global Accelerator, VPC endpoint, record khác cùng zone... |
| Phí query | Tính phí | **Miễn phí** khi trỏ tới resource AWS |
| IP của đích đổi | Client phân giải tiếp | Route 53 tự trả IP hiện tại |

Alias **không** trỏ được tới DNS name của một EC2 instance.

## TTL
Resolver giữ câu trả lời trong TTL giây.

| TTL | Được | Mất |
|---|---|---|
| Dài (vd 86400) | Ít query, rẻ | Đổi record lâu có tác dụng |
| Ngắn (vd 60) | Chuyển traffic nhanh | Nhiều query hơn |

Trước khi di chuyển hệ thống: hạ TTL trước một khoảng ít nhất bằng TTL cũ, đổi record, rồi nâng lại.

## Giá (trang giá Route 53)
- Hosted zone: **0,50 USD/tháng** cho 25 zone đầu, sau đó 0,10.
- Query chuẩn: **0,40 USD/triệu** (1 tỷ đầu); latency-based 0,60; geolocation và geoproximity 0,70.

Ví dụ: 1 zone và 10 triệu query chuẩn ≈ 0,50 + 4,00 = 4,50 USD/tháng.

## Mẹo đề thi
- "Trỏ **example.com** (không có www) tới ALB" → **A alias record**.
- "Tên nội bộ chỉ phân giải trong VPC" → private hosted zone (bật DNS resolution và DNS hostnames cho VPC).

## Bẫy thường gặp
- Tạo CNAME ở zone apex: DNS không cho phép.
- Trỏ A record vào IP của ALB: IP của ALB thay đổi, phải dùng alias.
- Đổi record rồi tưởng có hiệu lực ngay dù TTL còn dài.
`,
      focus: ['r53', 'alb-a', 'user-vn'],
      adds: ['region-a', 'user-vn', 'r53', 'alb-a', 'ec2-a', 'db-a'],
      flows: [
        { label: 'Hỏi DNS rồi gọi thẳng ALB', path: ['user-vn', 'r53'], ok: true, note: 'Route 53 trả IP của ALB (alias).' },
        { label: 'Request HTTPS đi thẳng tới ứng dụng', path: ['user-vn', 'alb-a', 'ec2-a', 'db-a'], ok: true, note: 'Traffic không đi qua Route 53.' },
      ],
    },
    {
      id: 'routing-policy',
      title: '2. Routing policy: chọn câu trả lời nào',
      body: `
## Một tên, nhiều đáp án
Routing policy quyết định Route 53 trả record nào.

| Policy | Trả lời dựa trên | Dùng khi |
|---|---|---|
| Simple | Một record (có thể nhiều IP) | Một resource |
| Weighted | Tỷ trọng bạn đặt | Blue/green, canary |
| Latency | Region có độ trễ thấp nhất | Đa Region, ưu tiên tốc độ |
| Failover | Primary còn khoẻ không | Active-passive |
| Geolocation | **Vị trí người dùng** (châu lục, nước) | Ngôn ngữ, bản quyền, pháp lý |
| Geoproximity | Khoảng cách tới resource, có **bias** | Muốn nới/thu vùng phục vụ |
| IP-based | CIDR nguồn bạn khai báo | Biết ISP, dải IP khách |
| Multivalue answer | Tối đa **8** record khoẻ ngẫu nhiên | Chia tải đơn giản ở DNS |
| AZ-affinity | AZ, zone group hoặc Region của nơi hỏi | Giữ traffic gần, giảm chéo AZ (mới, dùng được trong private hosted zone) |

## Ví dụ weighted
Hai record cùng tên, weight 90 và 10: khoảng 10% câu trả lời tới bản mới. Weight 0 nghĩa là ngừng gửi tới record đó. Công thức: weight của record chia tổng weight.

## Latency khác geolocation
| | Latency | Geolocation |
|---|---|---|
| Căn cứ | Số đo độ trễ mạng | Vị trí địa lý |
| Người Việt | Có thể tới Tokyo nếu nhanh hơn | Tới đúng record của Việt Nam hoặc châu Á |
| Bắt buộc dữ liệu ở lại EU | Không đảm bảo | Đúng công cụ |

Với geolocation nhớ tạo **record Default** cho vị trí không khớp, nếu không họ nhận câu trả lời rỗng.

Route 53 ước lượng vị trí từ IP của resolver, hoặc từ EDNS client subnet nếu resolver hỗ trợ.

## Kết hợp
Các policy lồng nhau được: latency ở ngoài chọn Region, bên trong mỗi Region là weighted hoặc failover.

## Mẹo đề thi
- "Người dùng ở một nước phải thấy bản nội dung riêng" → geolocation.
- "Người dùng tới Region phản hồi nhanh nhất" → latency.
- "Chuyển dần 5% sang stack mới" → weighted.
- "Dời thêm traffic về một Region bằng cách nới vùng địa lý" → geoproximity với bias.

## Bẫy thường gặp
- Coi multivalue answer là load balancer: nó chỉ là DNS, không thay ELB.
- Simple routing **không** gắn health check.
- Nghĩ weighted chia chính xác từng request: cache DNS làm tỷ lệ chỉ gần đúng.
`,
      focus: ['r53', 'alb-a', 'alb-b', 'user-eu'],
      adds: ['region-b', 'alb-b', 'ec2-b', 'db-b', 'user-eu'],
      flows: [
        { label: 'Latency: user Việt Nam → Singapore', path: ['user-vn', 'alb-a', 'ec2-a'], ok: true, note: 'Sau khi Route 53 trả record của Singapore.' },
        { label: 'Latency: user châu Âu → Frankfurt', path: ['user-eu', 'alb-b', 'ec2-b'], ok: true, note: 'Cùng tên miền, câu trả lời khác.' },
      ],
    },
    {
      id: 'health-failover',
      title: '3. Health check và DNS failover',
      body: `
## Ba loại health check
| Loại | Theo dõi | Dùng khi |
|---|---|---|
| Endpoint | IP hoặc domain qua HTTP, HTTPS, TCP | Endpoint công khai |
| Calculated | Kết hợp nhiều health check con (tối đa 255) | "Ít nhất 2 trong 3 phải khoẻ" |
| CloudWatch alarm | Dữ liệu metric của alarm | Resource **private** không thể ping từ ngoài |

Health checker công cộng nằm ngoài VPC của bạn. Với endpoint private, cách kinh điển (và hay ra đề) là CloudWatch alarm; tài liệu hiện nay còn mô tả thêm kiểu health check private endpoint chạy từ trong VPC.

## Cách phán định
- Chu kỳ 30 giây, hoặc **10 giây** (fast, trả thêm phí).
- Failure threshold mặc định 3 lần liên tiếp.
- Hơn **18%** checker báo khoẻ thì endpoint được coi là khoẻ.
- HTTP/HTTPS: nối TCP trong 4 giây, trả 2xx/3xx trong 2 giây tiếp theo. TCP: 10 giây.
- String matching: chuỗi phải nằm trong 5.120 byte đầu của body.
- HTTPS health check **không** kiểm tra chứng chỉ hết hạn.

## Active-passive và active-active
| | Active-passive | Active-active |
|---|---|---|
| Policy | Failover (primary, secondary) | Latency, weighted, geo... kèm health check |
| Bình thường | Chỉ primary nhận | Mọi Region nhận |
| Chi phí | Có thể rẻ hơn | Cao hơn, dùng hết công suất |

Alias tới ELB có thể bật **Evaluate target health** để khỏi tạo health check riêng.

## Ước lượng thời gian failover
Phát hiện ≈ chu kỳ × threshold, cộng TTL đang cache. Ví dụ 30 giây × 3 + TTL 60 = khoảng 150 giây. Muốn nhanh: fast interval và TTL ngắn. Muốn chuyển trong vài giây mà không phụ thuộc DNS cache thì xem Global Accelerator (bài 7).

## Giá
Health check endpoint AWS 0,50 USD/tháng, ngoài AWS 0,75; HTTPS, string matching, chu kỳ nhanh là tuỳ chọn tính thêm. Có tối đa 50 health check endpoint AWS miễn phí.

## Mẹo đề thi
- "Hiện trang bảo trì tĩnh khi ứng dụng chết" → failover record: primary là ALB, secondary là S3 website hoặc CloudFront.
- DR đa Region cần cả dữ liệu: DNS chuyển hướng nhưng **không** tự promote database.

## Bẫy thường gặp
- Security group chặn IP của health checker nên endpoint luôn bị đánh unhealthy.
- Để TTL 1 ngày rồi mong failover nhanh.
`,
      focus: ['hc', 'r53', 'alb-a', 'alb-b'],
      adds: ['hc'],
      flows: [
        { label: 'Health checker kiểm primary', path: ['hc', 'alb-a'], ok: true, note: 'Kiểm theo chu kỳ từ nhiều nơi.' },
        { label: 'Failover sang Frankfurt', path: ['user-vn', 'alb-b', 'ec2-b', 'db-b'], ok: true, note: 'Khi primary unhealthy, DNS trả record secondary. DB replica cần được promote nếu phải ghi.' },
      ],
    },
    {
      id: 'cloudfront-cache',
      title: '4. CloudFront: origin, cache key, TTL',
      body: `
## Kiến trúc
**Distribution** gồm: **origin** (nơi lấy bản gốc: S3, ALB, EC2, HTTP server bất kỳ, kể cả on-premises) và **cache behavior** (quy tắc theo đường dẫn, ví dụ /static/* đi S3, /api/* đi ALB).

Request tới edge gần nhất. Cache **hit** thì trả ngay; **miss** thì edge hỏi origin qua mạng AWS (có lớp regional edge cache ở giữa) rồi lưu lại.

## Cache key quyết định hit ratio
Mặc định key là domain và path. Thêm query string, header hay cookie vào **cache policy** thì mỗi giá trị khác nhau thành một bản cache riêng. Càng nhiều, hit ratio càng thấp. Thứ cần gửi tới origin nhưng không nên nằm trong key thì dùng **origin request policy**.

## TTL
| Tình huống | Thời gian cache |
|---|---|
| Origin không gửi header, không chỉnh gì | 24 giờ (default TTL) |
| Cache-Control: max-age | Theo header, bị kẹp giữa min và max TTL |
| s-maxage | Dành riêng cho CDN, trình duyệt dùng max-age |

CloudFront còn hỗ trợ stale-while-revalidate và stale-if-error (vẫn phục vụ bản cũ khi origin lỗi).

## Cập nhật nội dung
| Cách | Ghi chú |
|---|---|
| Đổi tên file (app.3f9a.js) | Tốt nhất: có hiệu lực ngay, rollback dễ |
| Invalidation /images/* | 1.000 path đầu mỗi tháng miễn phí, sau đó 0,005 USD/path |

## Giá
Hai mô hình:

| Plan cố định | Giá/tháng | Request | Data transfer |
|---|---|---|---|
| Free | 0 | 1 triệu | 100 GB |
| Pro | 15 USD | 10 triệu | 50 TB |
| Business | 200 USD | 125 triệu | 50 TB |
| Premium | 1.000 USD | 500 triệu | 50 TB |

Pay-as-you-go: miễn phí 1 TB ra internet và 10 triệu request mỗi tháng. Truyền từ origin AWS tới CloudFront **miễn phí**. **Price class** (100, 200, All) bỏ bớt edge đắt để giảm giá, đổi lại người ở vùng bị bỏ chậm hơn.

HTTPS với domain riêng: chứng chỉ ACM phải nằm ở **us-east-1**.

## Ví dụ cấu hình behavior
| Path | Origin | Cache |
|---|---|---|
| /static/* | S3 | TTL 1 năm, tên file có hash |
| /api/* | ALB | Tắt cache, chuyển tiếp header Authorization |
| Mặc định | S3 (index.html) | TTL ngắn để bản mới lên nhanh |

## Mẹo đề thi
- "Nội dung tĩnh, người dùng toàn cầu, giảm tải origin" → CloudFront.
- Nội dung động cũng hưởng lợi nhờ kết nối được giữ sẵn và đường đi trong mạng AWS.

## Bẫy thường gặp
- Forward mọi header rồi than hit ratio thấp.
- Xin chứng chỉ ở Region của ALB cho CloudFront: không chọn được.
`,
      focus: ['cf', 's3-a', 'alb-a'],
      adds: ['cf', 's3-a'],
      flows: [
        { label: 'Cache hit tại edge', path: ['user-vn', 'cf'], ok: true, note: 'Không chạm origin.' },
        { label: 'Cache miss: lấy từ S3', path: ['user-vn', 'cf', 's3-a'], ok: true, note: 'Bản sao được lưu lại ở edge cho người sau.' },
        { label: 'API động đi ALB', path: ['user-eu', 'cf', 'alb-a', 'ec2-a'], ok: true, note: 'Cache behavior /api/* thường tắt cache.' },
      ],
    },
    {
      id: 'protect-origin',
      title: '5. Bảo vệ origin và nội dung riêng tư',
      body: `
## Đừng để đi vòng qua CloudFront
Nếu người dùng gọi thẳng S3 hay ALB thì cache, WAF và phân quyền tại edge đều vô nghĩa.

| Origin | Cách khoá |
|---|---|
| S3 (REST endpoint) | **Origin access control (OAC)** + bucket policy cho cloudfront.amazonaws.com kèm điều kiện AWS:SourceArn |
| ALB, NLB, EC2 private | **VPC origins**: origin nằm ở private subnet, không cần địa chỉ công khai |
| ALB công khai (cách cũ) | Security group dùng managed prefix list của CloudFront, thêm custom header bí mật |

## OAC và OAI
OAC thay cho OAI (legacy). OAC hỗ trợ **SSE-KMS** (nhớ cho phép CloudFront trong key policy), PUT/DELETE và Region mới. Bucket dùng **S3 website endpoint** thì **không** dùng được OAC: nó là custom origin.

## Lưu ý VPC origins
VPC cần có internet gateway (chỉ để đánh dấu là nhận traffic internet, không dùng để route). Không hỗ trợ gRPC, Gateway Load Balancer, và trigger origin request/response của Lambda@Edge. NLB phải có security group.

## Nội dung chỉ dành cho người được phép
| | Signed URL | Signed cookie |
|---|---|---|
| Phạm vi | Một file | Nhiều file |
| Dùng khi | Link tải một tài liệu | Cả khoá học, video HLS nhiều segment |

Phân biệt với **S3 presigned URL**: presigned URL đi thẳng tới S3 bằng quyền của người ký, không qua CDN.

## Lọc request
- **Geo restriction**: allow hoặc block theo quốc gia.
- **AWS WAF**: SQL injection, XSS, rate-based rule, IP set. Web ACL cho CloudFront là phạm vi global.
- **Shield Standard** chống DDoS tầng 3, 4 sẵn, không tính phí.
- **Field-level encryption**: mã hoá thêm riêng trường nhạy cảm ngay tại edge.

## Ví dụ
Trang bán khoá học: bucket private + OAC, video phát qua signed cookie hết hạn sau 2 giờ, WAF giới hạn 1.000 request mỗi 5 phút cho mỗi IP.

## Mẹo đề thi
- "Chỉ truy cập S3 qua CloudFront" → OAC.
- "ALB không được lộ ra internet nhưng CloudFront vẫn gọi được" → VPC origins.
- "Chặn người dùng từ một số nước" → geo restriction (không cần sửa ứng dụng).

## Bẫy thường gặp
- Bật OAC nhưng vẫn để bucket public.
- Quên key policy của KMS nên CloudFront trả 403.
`,
      focus: ['cf', 'waf', 's3-a', 'alb-a'],
      adds: ['waf'],
      flows: [
        { label: 'Request hợp lệ qua WAF và OAC', path: ['user-vn', 'cf', 'waf', 'cf', 's3-a'], ok: true, note: 'CloudFront ký request tới S3.' },
        { label: 'Gọi thẳng S3 bị từ chối', path: ['user-vn', 's3-a'], ok: false, note: 'Bucket private, chỉ cho distribution của bạn.' },
        { label: 'WAF chặn request tấn công', path: ['user-eu', 'cf', 'waf'], ok: false, note: 'Bị chặn tại edge, không tới origin.' },
      ],
    },
    {
      id: 'edge-compute',
      title: '6. Code tại edge và origin failover',
      body: `
## CloudFront Functions và Lambda@Edge
| | CloudFront Functions | Lambda@Edge |
|---|---|---|
| Ngôn ngữ | JavaScript (ES 5.1) | Node.js, Python |
| Trigger | Viewer request, viewer response | Cả viewer và **origin** request/response |
| Thời gian chạy | Dưới 1 ms | Tới 30 giây |
| Bộ nhớ | 2 MB | 128 MB (viewer), tới 10 GB (origin) |
| Quy mô | Hàng triệu request/giây | Tới 10.000 request/giây mỗi Region |
| Gọi mạng | Một lần tới origin của distribution | Bất kỳ đích nào |
| Đọc body | Không | Có |

## Chọn
| Việc | Chọn |
|---|---|
| Viết lại URL, redirect, thêm header bảo mật | CloudFront Functions |
| Chuẩn hoá cache key, kiểm JWT đơn giản | CloudFront Functions |
| Resize ảnh khi miss | Lambda@Edge (origin response) |
| Tra database hoặc gọi AWS SDK để xác thực | Lambda@Edge |

CloudFront Functions có thể đọc cấu hình từ **KeyValueStore**.

## Origin failover
Tạo **origin group**: primary và secondary.

- Chuyển khi origin trả mã bạn chọn (500, 502, 503, 504, 403, 404...). Không nối được origin chỉ kích hoạt nếu bạn chọn 503, origin phản hồi quá chậm thì cần chọn 504.
- Chỉ áp dụng cho **GET, HEAD, OPTIONS**. POST hay PUT **không** failover.
- Mặc định thử kết nối 3 lần × 10 giây trước khi đổi; giảm được để chuyển nhanh hơn.
- Mỗi request vẫn thử primary trước, nên không có trạng thái "đã chuyển".

## Ví dụ
Bucket chính ở Singapore, bật Cross-Region Replication sang Frankfurt, hai bucket vào cùng origin group. Singapore lỗi: GET ảnh vẫn chạy từ Frankfurt mà không đổi DNS.

## So với Route 53 failover
| | Origin group | Route 53 failover |
|---|---|---|
| Quyết định | Theo từng request | Theo health check |
| Ảnh hưởng DNS cache | Không | Có |
| Ghi (POST/PUT) | Không | Có (đổi cả đích) |

## Mẹo đề thi
- "Thêm header, latency thấp nhất, rẻ nhất" → CloudFront Functions.
- "Cần gọi dịch vụ ngoài lúc xử lý" → Lambda@Edge.
- Lambda@Edge viết ở us-east-1 rồi được nhân ra edge.

## Bẫy thường gặp
- Mong origin failover cứu được thao tác ghi đơn hàng.
- Dùng Lambda@Edge cho một redirect đơn giản: đắt và chậm hơn cần thiết.
`,
      focus: ['cf-fn', 'cf', 's3-a', 's3-b'],
      adds: ['cf-fn', 's3-b'],
      flows: [
        { label: 'Function viết lại URL ở viewer request', path: ['user-vn', 'cf-fn', 'cf', 's3-a'], ok: true, note: 'Chạy trước khi tra cache.' },
        { label: 'GET chuyển sang origin dự phòng', path: ['user-vn', 'cf', 's3-b'], ok: true, note: 'Xảy ra khi primary trả mã lỗi đã cấu hình.' },
      ],
    },
    {
      id: 'global-accelerator',
      title: '7. AWS Global Accelerator',
      body: `
## Ý tưởng
Internet công cộng đi qua nhiều nhà mạng. Global Accelerator đưa gói tin vào **mạng riêng của AWS** ngay tại edge gần người dùng nhất, rồi đi tới Region.

## Thành phần
| Thành phần | Vai trò |
|---|---|
| 2 địa chỉ IPv4 **anycast tĩnh** (dual-stack: 4) | Điểm vào cố định, mỗi IP ở một network zone riêng |
| Listener | Cổng, giao thức **TCP hoặc UDP** |
| Endpoint group | Mỗi Region một nhóm; **traffic dial** chỉnh % traffic vào Region |
| Endpoint | ALB, NLB, EC2, Elastic IP; có **weight** |

ALB endpoint có thể là internal. **Client IP** được giữ nguyên với ALB, EC2 và NLB có security group; không giữ với Elastic IP hay NLB không có security group.

Loại **custom routing** ánh xạ cổng tới đúng một EC2 instance trong subnet, hợp cho game session.

## Failover
Accelerator theo dõi health của endpoint và chuyển sang endpoint hoặc Region khoẻ. IP client dùng **không đổi**, nên không phải chờ DNS cache hết hạn.

## So với CloudFront
| | CloudFront | Global Accelerator |
|---|---|---|
| Cache | Có | **Không** |
| Giao thức | HTTP, HTTPS, WebSocket, gRPC | TCP, UDP bất kỳ |
| IP tĩnh | Mặc định không | **Có** |
| Hợp cho | Web, API, video | Game, VoIP, IoT, TCP riêng, cần allowlist IP |

## Giá
Phí cố định **0,025 USD/giờ** (≈ 18 USD/tháng) cho mỗi accelerator, cộng phí **DT-Premium** theo GB ở chiều traffic lớn hơn, tuỳ cặp Region và edge (ví dụ Mỹ sang châu Âu 0,015 USD/GB). Đây là phí cộng thêm ngoài data transfer thường.

Ví dụ 5.000 GB sang châu Âu: 75 USD + 18 USD = 93 USD.

## Mẹo đề thi
- "UDP", "game", "static IP toàn cầu", "failover đa Region trong dưới một phút không phụ thuộc DNS" → Global Accelerator.
- "Khách hàng phải allowlist IP cố định" → Global Accelerator (hoặc NLB với Elastic IP nếu chỉ một Region).

## Bẫy thường gặp
- Chọn Global Accelerator để cache ảnh: nó không cache.
- Chọn CloudFront cho giao thức UDP tuỳ ý: CloudFront là CDN cho HTTP.
`,
      focus: ['ga', 'alb-a', 'alb-b', 'user-eu'],
      adds: ['ga'],
      flows: [
        { label: 'Châu Âu → edge gần nhất → Frankfurt', path: ['user-eu', 'ga', 'alb-b', 'ec2-b'], ok: true, note: 'Đi trên mạng AWS từ edge.' },
        { label: 'Frankfurt hỏng, cùng IP tới Singapore', path: ['user-eu', 'ga', 'alb-a', 'ec2-a'], ok: true, note: 'Client không phải đổi địa chỉ.' },
      ],
    },
    {
      id: 'choose-edge',
      title: '8. Chọn đúng dịch vụ và tối ưu chi phí',
      body: `
## Ba câu hỏi để chọn
1. Cần **đổi nơi đến** ở mức DNS? → Route 53.
2. Cần **cache** và bảo vệ HTTP gần người dùng? → CloudFront.
3. Cần **IP tĩnh**, TCP/UDP, failover nhanh giữa Region? → Global Accelerator.

Chúng dùng chung được: Route 53 alias → CloudFront → origin.

## Bảng quyết định
| Yêu cầu trong đề | Đáp án |
|---|---|
| Ảnh tĩnh S3, người dùng toàn cầu | CloudFront + OAC |
| Tải file riêng tư cho người đã đăng nhập | CloudFront signed URL |
| Upload file lớn từ xa vào một bucket | S3 Transfer Acceleration |
| Chuyển 10% traffic sang phiên bản mới ở DNS | Route 53 weighted |
| Người Đức thấy điều khoản riêng | Route 53 geolocation |
| Game UDP đa Region | Global Accelerator |
| Trang lỗi tĩnh khi toàn hệ thống chết | Route 53 failover sang S3/CloudFront |

## Chi phí: CloudFront thường giúp tiết kiệm
Ví dụ 20 TB ảnh mỗi tháng phục vụ từ S3 ra internet so với qua CloudFront:

- S3 ra internet: trả data transfer out của S3 cho toàn bộ 20 TB.
- Qua CloudFront: S3 → CloudFront miễn phí; chỉ trả theo giá CloudFront (hoặc plan cố định), và số GET vào S3 giảm mạnh nhờ cache.

Nếu hit ratio 90%, origin chỉ chịu 10% số request.

## Đòn bẩy giảm tiền
| Việc | Tác dụng |
|---|---|
| Tăng TTL, gọn cache key | Ít miss, ít tải origin |
| Tên file có version | Không cần trả phí invalidation |
| Price class 100 hoặc 200 | Bỏ edge đắt nếu khách không ở đó |
| Alias thay CNAME | Query tới resource AWS miễn phí |
| TTL DNS dài cho record ít đổi | Ít query |
| Nén gzip/brotli tại CloudFront | Ít GB |

## Độ tin cậy
Route 53, CloudFront, Global Accelerator là dịch vụ **global**, AWS lo dự phòng. Phần bạn phải lo là **origin** và **dữ liệu**: nhiều AZ, có bản ở Region khác nếu RTO đòi hỏi.

## Mẹo đề thi
- Đọc kỹ giao thức: HTTP hay không quyết định một nửa câu trả lời.
- "Least operational overhead" hiếm khi là "tự dựng CDN bằng EC2 ở nhiều Region".

## Bẫy thường gặp
- Dùng Global Accelerator chỉ để giảm chi phí: nó thêm phí.
- Nhầm S3 Transfer Acceleration (đẩy dữ liệu vào S3 qua edge) với CloudFront caching khi đọc.
`,
      focus: [],
      adds: [],
      flows: [
        { label: 'Chuỗi chuẩn cho web', path: ['user-vn', 'r53', 'user-vn', 'cf', 'alb-a', 'ec2-a'], ok: true, note: 'DNS trả địa chỉ CloudFront, rồi client gọi CloudFront.' },
        { label: 'Chuỗi cho TCP/UDP đa Region', path: ['user-eu', 'ga', 'alb-b'], ok: true, note: 'Không cần cache, cần đường đi ổn định.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'region-down',
      title: 'Region chính ngừng phục vụ',
      question: 'Ứng dụng ở Singapore chết. Người dùng Việt Nam còn vào được không?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'Vào Singapore', path: ['user-vn', 'alb-a', 'ec2-a', 'db-a'], ok: true, note: 'Route 53 trả primary.' }],
          explanation: 'Failover record: Singapore là primary có health check, Frankfurt là secondary.',
        },
        {
          label: 'Singapore chết',
          failed: ['region-a', 'alb-a', 'ec2-a', 'db-a'],
          flows: [
            { label: 'Health check thất bại', path: ['hc', 'alb-a'], ok: false, note: '3 lần liên tiếp không đạt.' },
            { label: 'DNS chuyển sang Frankfurt', path: ['user-vn', 'alb-b', 'ec2-b', 'db-b'], ok: true, note: 'Sau khi cache DNS hết TTL.' },
          ],
          explanation: 'Người dùng bị gián đoạn khoảng thời gian phát hiện cộng TTL. DB replica phải được promote (thủ công hoặc tự động hoá) thì mới ghi được: DNS không làm việc đó.',
        },
        {
          label: 'Nếu record không có health check',
          failed: ['region-a', 'alb-a', 'ec2-a', 'db-a'],
          flows: [{ label: 'Vẫn bị gửi tới Region chết', path: ['user-vn', 'alb-a'], ok: false, note: 'Route 53 không biết endpoint đã hỏng.' }],
          explanation: 'Có hai Region mà không có health check (hoặc Evaluate target health) thì không có failover.',
        },
      ],
    },
    {
      id: 'bucket-public',
      title: 'Người dùng đi vòng qua CDN',
      question: 'Bucket static đang public. Ai đó tải thẳng từ S3 thì sao?',
      steps: [
        {
          label: 'Bucket public',
          failed: [],
          flows: [
            { label: 'Đi đúng đường', path: ['user-vn', 'cf', 's3-a'], ok: true, note: 'Có cache và WAF.' },
            { label: 'Đi thẳng S3', path: ['user-vn', 's3-a'], ok: true, note: 'Bỏ qua WAF, geo restriction, signed URL.' },
          ],
          explanation: 'Chạy được cả hai đường nên bảo vệ ở edge chỉ là hình thức, và bạn trả phí data transfer của S3.',
        },
        {
          label: 'Block Public Access + OAC',
          failed: [],
          flows: [
            { label: 'Qua CloudFront', path: ['user-vn', 'cf', 's3-a'], ok: true, note: 'Bucket policy cho đúng distribution.' },
            { label: 'Đi thẳng S3', path: ['user-vn', 's3-a'], ok: false, note: '403 AccessDenied.' },
          ],
          explanation: 'Chỉ còn một cửa vào, mọi kiểm soát tại edge có hiệu lực.',
        },
      ],
    },
    {
      id: 'origin-error',
      title: 'Bucket origin chính lỗi',
      question: 'S3 ở Singapore trả lỗi 503. Với origin group, request nào sống?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'Lấy từ primary', path: ['user-vn', 'cf', 's3-a'], ok: true, note: 'Secondary không được dùng.' }],
          explanation: 'CloudFront luôn thử primary trước.',
        },
        {
          label: 'Primary lỗi',
          failed: ['s3-a'],
          flows: [
            { label: 'GET chuyển sang replica', path: ['user-vn', 'cf', 's3-b'], ok: true, note: 'GET/HEAD/OPTIONS được failover.' },
            { label: 'PUT upload thất bại', path: ['user-vn', 'cf'], ok: false, note: 'CloudFront không failover cho PUT.' },
          ],
          explanation: 'Đọc còn chạy, ghi thì không. Muốn ghi đa Region phải xử lý ở tầng ứng dụng hoặc dùng S3 Multi-Region Access Point.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'edge-q01',
      domain: 3,
      stem: 'Công ty muốn example.com (zone apex) trỏ tới một Application Load Balancer. Cấu hình nào đúng?',
      options: [
        'Tạo CNAME record cho example.com trỏ tới DNS name của load balancer đó',
        'Tạo A record alias cho example.com trỏ tới load balancer đó',
        'Tạo A record chứa hai địa chỉ IP hiện tại của load balancer',
        'Tạo NS record cho example.com trỏ tới DNS name của load balancer',
      ],
      answer: [1],
      why: [
        'DNS không cho phép CNAME ở zone apex.',
        'Alias dùng được ở apex, tự theo IP của ALB và không tính phí query.',
        'IP của ALB thay đổi nên record sẽ sai.',
        'NS record dùng để uỷ quyền zone, không trỏ tới ứng dụng.',
      ],
    },
    {
      id: 'edge-q02',
      domain: 2,
      stem: 'Ứng dụng chạy ở một Region chính và một Region dự phòng gần như không nhận tải. Cần tự chuyển DNS khi Region chính hỏng. Chọn gì?',
      options: [
        'Latency routing giữa hai Region, không cần gắn health check nào',
        'Weighted routing với weight 50 và 50 cho hai Region đó',
        'Simple routing trả về địa chỉ của cả hai Region cùng lúc',
        'Failover routing với health check gắn ở record primary',
      ],
      answer: [3],
      why: [
        'Active-active, và không có health check thì không failover.',
        'Chia đôi traffic, không phải active-passive.',
        'Simple routing không gắn health check.',
        'Đúng mô hình active-passive của Route 53.',
      ],
    },
    {
      id: 'edge-q03',
      domain: 1,
      stem: 'File trong bucket S3 mã hoá SSE-KMS phải được phục vụ toàn cầu và chỉ qua CloudFront. Chọn giải pháp.',
      options: [
        'Dùng OAC, cho phép distribution trong bucket policy và KMS key policy',
        'Dùng origin access identity và cho principal đó quyền kms:Decrypt',
        'Bật S3 website endpoint rồi giới hạn bucket theo header Referer',
        'Mở bucket public và dùng AWS WAF chặn các request không qua CDN',
      ],
      answer: [0],
      why: [
        'OAC hỗ trợ SSE-KMS; cả bucket policy và key policy phải cho phép.',
        'OAI là legacy và không hỗ trợ SSE-KMS trực tiếp.',
        'Website endpoint không dùng được OAC và Referer dễ giả.',
        'WAF gắn ở CloudFront không kiểm soát được request đi thẳng tới S3.',
      ],
    },
    {
      id: 'edge-q04',
      domain: 1,
      stem: 'Người đã mua khoá học cần xem hàng trăm video segment. URL hiện có không được đổi. Dùng gì?',
      options: [
        'CloudFront signed URL riêng cho từng segment của video',
        'S3 presigned URL thời hạn 7 ngày phát riêng cho từng người mua khoá học',
        'CloudFront signed cookie cấp sau khi người dùng đăng nhập',
        'Geo restriction kết hợp Referer header để lọc người xem',
      ],
      answer: [2],
      why: [
        'Phải đổi mọi URL và ký hàng trăm lần.',
        'Bỏ qua CDN và phải đổi URL.',
        'Cookie cấp quyền cho nhiều file mà giữ nguyên URL.',
        'Không xác thực được ai đã mua.',
      ],
    },
    {
      id: 'edge-q05',
      domain: 3,
      stem: 'Game thời gian thực dùng UDP, chạy sau NLB ở hai Region. Người chơi toàn cầu cần độ trễ thấp và IP cố định. Chọn gì?',
      options: [
        'CloudFront đặt trước hai NLB và bật origin failover cho chúng',
        'AWS Global Accelerator với mỗi Region là một endpoint group',
        'Route 53 latency routing kèm TTL rất ngắn cho hai NLB',
        'Elastic IP trên mỗi NLB và để client tự chọn Region gần',
      ],
      answer: [1],
      why: [
        'CloudFront phục vụ HTTP, không phải UDP tuỳ ý.',
        'Anycast IP tĩnh, TCP/UDP, đi trên mạng AWS và tự chuyển khi lỗi.',
        'Không có IP cố định chung và phụ thuộc DNS cache.',
        'Đẩy logic chọn Region và failover sang client.',
      ],
    },
    {
      id: 'edge-q06',
      domain: 4,
      stem: 'Mỗi lần deploy, team invalidate /* và trả phí, người dùng đôi khi vẫn thấy file cũ trong trình duyệt. Cách tốt nhất?',
      options: [
        'Đặt TTL bằng 0 cho toàn bộ distribution để luôn lấy bản mới',
        'Tắt cache ở CloudFront và chỉ dùng nó làm proxy tới bucket',
        'Tạo distribution mới cho mỗi lần deploy rồi đổi DNS sang nó',
        'Đặt tên file kèm hash nội dung và cache các file đó thật lâu',
      ],
      answer: [3],
      why: [
        'Mất lợi ích cache, tăng tải origin và chi phí.',
        'CDN không còn ý nghĩa.',
        'Phức tạp và chậm.',
        'URL mới thì cả edge lẫn trình duyệt đều tải lại, không cần invalidation.',
      ],
    },
    {
      id: 'edge-q07',
      domain: 3,
      stem: 'Cần thêm vài security header và chuyển hướng URL cũ trên hàng triệu request/giây, chi phí thấp nhất. Chọn gì?',
      options: [
        'CloudFront Functions gắn vào sự kiện viewer request/response',
        'Lambda@Edge gắn vào sự kiện origin request của distribution',
        'Một nhóm EC2 reverse proxy đứng trước origin ở mỗi Region',
        'API Gateway đặt giữa CloudFront và origin để sửa header',
      ],
      answer: [0],
      why: [
        'Nhẹ, dưới 1 ms, quy mô hàng triệu request/giây.',
        'Chỉ chạy khi miss và đắt hơn cho việc đơn giản.',
        'Tốn vận hành và chi phí.',
        'Thêm một chặng và phí mỗi request.',
      ],
    },
    {
      id: 'edge-q08',
      domain: 1,
      stem: 'ALB chỉ được nhận traffic từ CloudFront và không được có địa chỉ công khai. Cách ít vận hành nhất?',
      options: [
        'Giữ ALB internet-facing và tự viết job cập nhật dải IP của CloudFront vào security group',
        'Giữ ALB internet-facing và kiểm tra custom header do CloudFront gửi',
        'Đặt ALB internal ở private subnet và cấu hình CloudFront VPC origin',
        'Đặt ALB internal rồi nối CloudFront vào VPC bằng Site-to-Site VPN',
      ],
      answer: [2],
      why: [
        'ALB vẫn công khai; tự cập nhật IP cũng là việc vận hành.',
        'ALB vẫn công khai và phải quản lý bí mật.',
        'VPC origins cho CloudFront gọi origin private trực tiếp.',
        'CloudFront không thiết lập VPN.',
      ],
    },
    {
      id: 'edge-q09',
      domain: 2,
      stem: 'Health check của Route 53 cần phản ánh tình trạng một database chỉ có private IP. Cách làm phổ biến và chắc chắn được hỗ trợ?',
      options: [
        'Tạo HTTP health check công cộng trỏ thẳng vào private IP đó',
        'Tạo CloudWatch alarm cho database và health check theo alarm',
        'Gán Elastic IP cho database rồi mở cổng cho mọi health checker',
        'Dùng simple routing vì nó tự kiểm tra resource phía sau',
      ],
      answer: [1],
      why: [
        'Checker công cộng không tới được private IP.',
        'Alarm theo metric phản ánh được resource private.',
        'Phơi database ra internet.',
        'Simple routing không có health check.',
      ],
    },
    {
      id: 'edge-q10',
      domain: 2,
      stem: 'Chọn HAI phát biểu đúng về CloudFront origin failover.',
      options: [
        'Chỉ failover khi viewer request dùng GET, HEAD hoặc OPTIONS',
        'Sau lần failover đầu, mọi request sau đi thẳng tới secondary',
        'Cần tạo origin group gồm một origin chính và một origin phụ',
        'Failover cũng áp dụng cho POST để không mất đơn đặt hàng',
        'CloudFront tự sao chép object từ origin chính sang origin phụ',
      ],
      answer: [0, 2],
      why: [
        'Đúng theo tài liệu: phương thức khác không failover.',
        'Mỗi request vẫn thử primary trước.',
        'Origin group là đơn vị cấu hình failover.',
        'POST không failover.',
        'Bạn phải tự đồng bộ, ví dụ bằng S3 replication.',
      ],
    },
    {
      id: 'edge-q11',
      domain: 3,
      stem: 'Theo quy định, người dùng ở EU phải được phục vụ bởi stack đặt tại EU. Routing policy nào phù hợp?',
      options: [
        'Latency routing giữa stack tại EU và stack tại châu Á',
        'Weighted routing dựa trên tỷ lệ người dùng EU mà team ước tính được',
        'Multivalue answer trả cả hai stack cho mọi người dùng',
        'Geolocation routing với record riêng cho châu Âu',
      ],
      answer: [3],
      why: [
        'Độ trễ thấp nhất không đảm bảo ở lại EU.',
        'Chia ngẫu nhiên, không theo vị trí.',
        'Client có thể chọn stack bất kỳ.',
        'Quyết định theo vị trí người hỏi; nhớ thêm record Default.',
      ],
    },
    {
      id: 'edge-q12',
      domain: 4,
      stem: 'Website phục vụ 30 TB ảnh mỗi tháng trực tiếp từ S3 cho người dùng khắp nơi, hoá đơn data transfer cao. Đề xuất?',
      options: [
        'Bật S3 Transfer Acceleration cho mọi request tải ảnh',
        'Đặt CloudFront trước bucket và đặt TTL dài cho ảnh',
        'Sao chép bucket sang mọi Region bằng replication',
        'Đặt Global Accelerator trước endpoint của bucket',
      ],
      answer: [1],
      why: [
        'Là phí cộng thêm, dùng cho truyền xa chứ không để tiết kiệm đọc.',
        'Cache giảm request về S3, origin fetch miễn phí và giá ra internet qua CDN có lợi hơn.',
        'Tăng phí lưu trữ và replication.',
        'Không nhận S3 làm endpoint và không cache.',
      ],
    },
    {
      id: 'edge-q13',
      domain: 2,
      stem: 'Ứng dụng API đa Region dùng Route 53 failover, nhưng một số client giữ IP cũ rất lâu sau sự cố. Cần chuyển nhanh, không phụ thuộc DNS của client. Chọn gì?',
      options: [
        'Đặt Global Accelerator trước các ALB để client dùng IP cố định',
        'Hạ TTL của record xuống 0 và tăng số health checker lên',
        'Chuyển sang geoproximity routing và đặt bias về Region phụ',
        'Thêm CNAME trung gian để client phải phân giải hai lần',
      ],
      answer: [0],
      why: [
        'IP không đổi; việc chuyển Region diễn ra bên trong mạng AWS.',
        'Client hoặc resolver vẫn có thể bỏ qua TTL.',
        'Vẫn là DNS.',
        'Không giải quyết cache, chỉ thêm độ trễ.',
      ],
    },
  ],
};
