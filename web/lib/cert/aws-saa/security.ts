// Chặng bảo vệ dữ liệu và ứng dụng của SAA-C03. Tra docs.aws.amazon.com và trang giá AWS ngày 2026-12-23.
// Giá là giá công bố tại ngày tra, thay đổi theo Region và thời gian.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'security',
  title: 'Bảo vệ dữ liệu và ứng dụng',
  summary: 'Mã hoá dữ liệu khi lưu và khi truyền, giữ bí mật, chặn tấn công, phát hiện đe doạ và ghi vết.',
  nodes: [
    { id: 'vpc', kind: 'vpc', label: 'VPC ứng dụng', at: [0, 0], size: [8, 8], info: 'Mạng chứa tầng web, app và data.' },
    { id: 'public', kind: 'subnet-public', label: 'Public subnet', at: [-2.5, 0], size: [2.6, 7], info: 'Nơi đặt load balancer và firewall endpoint (vẽ gộp cho gọn).' },
    { id: 'private', kind: 'subnet-private', label: 'Private subnet', at: [1.6, 0], size: [4.4, 7], info: 'App và database, không nhận kết nối trực tiếp từ internet.' },
    { id: 'alb', kind: 'alb', label: 'ALB', at: [-2.5, 0], info: 'Kết thúc TLS bằng certificate trong ACM.' },
    { id: 'ec2', kind: 'ec2', label: 'App server', at: [0.5, 0], info: 'Dùng IAM role; dữ liệu trên EBS được mã hoá.' },
    { id: 'db', kind: 'db', label: 'RDS mã hoá', at: [2.8, 0], info: 'Storage, backup, snapshot và replica được mã hoá bằng KMS.' },
    { id: 's3', kind: 'service', label: 'Amazon S3', at: [6, 2.5], info: 'Object luôn được mã hoá khi lưu, mặc định bằng SSE-S3.' },
    { id: 'kms', kind: 'key', label: 'AWS KMS', at: [6, 0], info: 'Quản lý key; key material không rời HSM ở dạng rõ.' },
    { id: 'hsm', kind: 'key', label: 'CloudHSM', at: [8.5, 0], info: 'HSM dành riêng cho bạn (single-tenant).' },
    { id: 'user', kind: 'user', label: 'Người dùng', at: [-9, 0], info: 'Client hợp lệ, hoặc kẻ tấn công.' },
    { id: 'edge', kind: 'edge', label: 'CloudFront', at: [-6.5, 0], info: 'Điểm đầu tiên nhận request từ internet.' },
    { id: 'acm', kind: 'key', label: 'ACM certificate', at: [-3.5, -6], info: 'Certificate TLS do AWS Certificate Manager cấp và gia hạn.' },
    { id: 'secrets', kind: 'key', label: 'Secrets Manager', at: [6, -2.5], info: 'Lưu, mã hoá và tự xoay password, API key.' },
    { id: 'waf', kind: 'guard', label: 'AWS WAF', at: [-6.5, -2.5], info: 'Lọc request HTTP theo rule (layer 7).' },
    { id: 'shield', kind: 'guard', label: 'AWS Shield', at: [-6.5, 2.5], info: 'Chống DDoS.' },
    { id: 'nfw', kind: 'guard', label: 'Network Firewall', at: [-2.5, -2.5], info: 'Firewall và IPS cho traffic của VPC.' },
    { id: 'cognito', kind: 'role', label: 'Amazon Cognito', at: [-8, -5], info: 'Đăng ký, đăng nhập cho **người dùng của ứng dụng**.' },
    { id: 'guardduty', kind: 'monitor', label: 'GuardDuty', at: [0, 7], info: 'Phát hiện đe doạ từ log.' },
    { id: 'inspector', kind: 'monitor', label: 'Inspector', at: [2.5, 7], info: 'Quét lỗ hổng phần mềm.' },
    { id: 'macie', kind: 'monitor', label: 'Macie', at: [8.5, 2.5], info: 'Tìm dữ liệu nhạy cảm trong S3.' },
    { id: 'trail', kind: 'monitor', label: 'CloudTrail', at: [-5, 7], info: 'Ai đã gọi API nào, lúc nào.' },
    { id: 'config', kind: 'monitor', label: 'AWS Config', at: [-2.5, 7], info: 'Resource đang cấu hình ra sao và đã đổi thế nào.' },
    { id: 'events', kind: 'topic', label: 'EventBridge', at: [7.5, 7], info: 'Nhận finding và sự kiện, chuyển tới nơi xử lý.' },
    { id: 'fix', kind: 'function', label: 'Lambda xử lý', at: [7.5, 4.8], info: 'Tự động cách ly hoặc sửa cấu hình.' },
  ],
  lessons: [
    {
      id: 'kms-envelope',
      title: '1. AWS KMS và envelope encryption',
      body: `
## Ba loại KMS key
| Loại | Ai quản | Key policy, rotation | Phí giữ key |
|---|---|---|---|
| AWS owned | AWS, dùng chung | Không thấy | Không |
| AWS managed (aws/s3, aws/rds...) | AWS tạo trong account bạn | Xem được, không sửa; tự xoay mỗi năm | Không |
| **Customer managed** | Bạn | Toàn quyền | 1 USD/tháng |

Request đối xứng khoảng 0,03 USD mỗi 10.000 lần; miễn phí 20.000 request mỗi tháng.

## Envelope encryption
API Encrypt của KMS chỉ nhận tối đa **4 KB**. Dữ liệu lớn dùng hai tầng key:

1. Gọi **GenerateDataKey** → nhận data key bản rõ và bản đã mã hoá.
2. Mã hoá dữ liệu bằng bản rõ, ngay tại chỗ, rồi **xoá bản rõ** khỏi bộ nhớ.
3. Lưu bản data key đã mã hoá cạnh dữ liệu.
4. Giải mã: gửi bản mã hoá cho KMS **Decrypt**, nhận lại data key.

File 5 GB không phải gửi qua mạng tới KMS; chỉ data key vài chục byte đi.

## Đối xứng và bất đối xứng
- **Symmetric** (mặc định): dùng cho hầu hết dịch vụ AWS.
- **Asymmetric**: cần public key cho bên ngoài AWS mã hoá hoặc kiểm chữ ký.

## Quyền và audit
Mỗi lần dùng KMS key được ghi trong CloudTrail. Muốn **tự quyết ai dùng key**, audit được, tắt được → customer managed key.

## Encryption context
Cặp key-value không bí mật gửi kèm khi mã hoá; lúc giải mã phải đưa đúng y hệt. Nó được ghi vào CloudTrail và dùng làm điều kiện trong policy, giúp ciphertext của khách này không bị giải mã dưới danh nghĩa khách khác.

## Mẹo đề thi
- "Kiểm soát rotation và key policy" → customer managed key.
- "Mã hoá file lớn phía client" → GenerateDataKey.
- Lỗi throttling KMS khi upload S3 ồ ạt → **S3 Bucket Key** (giảm tới 99% phí request KMS) hoặc xin tăng quota.

## Bẫy thường gặp
- Gửi cả file lớn cho API Encrypt.
- Có quyền s3:GetObject nhưng thiếu **kms:Decrypt** → vẫn Access Denied với object SSE-KMS.
`,
      focus: ['kms', 's3'],
      adds: ['kms', 's3'],
      flows: [
        { label: 'Lấy data key để mã hoá object', path: ['s3', 'kms'], ok: true, note: 'KMS trả data key; dữ liệu không đi qua KMS.' },
      ],
    },
    {
      id: 'kms-manage',
      title: '2. Key policy, rotation, xoá key, CloudHSM',
      body: `
## Key policy là gốc
Mỗi KMS key có **key policy**. Khác resource khác: nếu key policy không cho phép thì **IAM policy vô tác dụng**. Statement mặc định tin chính account (principal root) để IAM policy dùng được.

Dùng key từ account khác cần **cả hai**: key policy cho account kia, và IAM policy bên kia.

## Rotation
| Kiểu | Áp dụng |
|---|---|
| Automatic | Symmetric key do KMS sinh; mặc định 365 ngày, chỉnh được chu kỳ (90 đến 2.560 ngày) |
| On-demand | Symmetric, gồm cả key material import |
| Manual (tạo key mới, đổi alias) | Asymmetric, HMAC, key trong custom key store |

Rotation **giữ nguyên key ID**, giữ key material cũ để giải mã, **không** mã hoá lại dữ liệu đã có. Mỗi lần xoay trong hai lần đầu cộng 1 USD/tháng, sau đó không tăng.

## Xoá key
Không xoá ngay: phải chờ **7-30 ngày** (mặc định 30). Trong thời gian đó key không dùng được nhưng **huỷ lệnh được**. Xoá xong thì dữ liệu mã hoá bằng key đó mất vĩnh viễn. Chưa chắc thì **disable**.

## Multi-Region key
Primary và replica có cùng key material: mã hoá ở Region A, giải mã ở Region B không cần gọi chéo. Dùng cho DR, global table, client-side encryption đa Region. Mỗi bản có key policy riêng.

## KMS hay CloudHSM
| | KMS | CloudHSM |
|---|---|---|
| Phần cứng | Dùng chung, AWS quản | HSM riêng (single-tenant) |
| Ai quản user và key | IAM, key policy | **Bạn**, AWS không thấy |
| Giao diện | API AWS | PKCS#11, JCE, CNG |
| HA | Có sẵn | Bạn tạo cluster nhiều HSM ở nhiều AZ |

Cần dùng API KMS nhưng key nằm trong HSM của mình → KMS **custom key store** dùng CloudHSM.

## Grant
Ngoài key policy và IAM, KMS có **grant**: cấp quyền tạm, hẹp cho một principal, thường do AWS service tự tạo (EBS khi gắn volume, RDS) và thu hồi được.

## Mẹo đề thi
"HSM single-tenant, toàn quyền quản key, PKCS#11" → CloudHSM.

## Bẫy thường gặp
- Nghĩ rotation mã hoá lại dữ liệu cũ.
- Mất user của CloudHSM là mất key, AWS không khôi phục hộ.
`,
      focus: ['kms', 'hsm'],
      adds: ['hsm'],
      flows: [
        { label: 'Custom key store dùng HSM của bạn', path: ['kms', 'hsm'], ok: true, note: 'API vẫn là KMS, key material nằm trong cluster CloudHSM.' },
      ],
    },
    {
      id: 'at-rest',
      title: '3. Mã hoá khi lưu: S3, EBS, RDS',
      body: `
## S3
| Kiểu | Key | Ghi chú |
|---|---|---|
| SSE-S3 | AWS quản | **Mặc định** cho mọi object mới từ 01/2023, miễn phí |
| SSE-KMS | KMS | Kiểm soát và audit qua key; tốn phí KMS |
| DSSE-KMS | KMS | Hai lớp mã hoá, cho yêu cầu tuân thủ |
| SSE-C | Bạn gửi kèm mỗi request | Từ 04/2026 **bị tắt mặc định** ở bucket mới |
| Client-side | Bạn | Mã hoá trước khi gửi, AWS chỉ thấy ciphertext |

Bật SSE-S3 mặc định **không** mã hoá lại object cũ chưa mã hoá; dùng S3 Batch Operations để copy lại.

## EBS
- Mã hoá volume bao gồm dữ liệu, snapshot và traffic giữa instance với volume.
- Bật **encryption by default** cho từng Region để mọi volume mới được mã hoá.
- Volume chưa mã hoá: snapshot → **copy snapshot có bật encryption** → tạo volume mới.

## RDS
- Chọn mã hoá **lúc tạo**. Không bật trực tiếp được cho instance đang chạy và không tắt được.
- Muốn mã hoá instance cũ: tạo instance mới qua **restore từ snapshot có chọn KMS key**, read replica mã hoá cùng Region rồi promote, hoặc blue/green deployment (gián đoạn ít).
- Replica của instance mã hoá cũng được mã hoá.

## Chia sẻ và copy cross-Region
KMS key theo Region: copy snapshot sang Region khác phải chỉ định **key ở Region đích**. Snapshot mã hoá bằng **AWS managed key không chia sẻ được** cho account khác; hãy copy lại bằng customer managed key và cấp quyền key cho account kia.

## Ví dụ cross-account
Account A ghi object SSE-KMS mà account B phải đọc: bucket policy cho B, **key policy** của customer managed key cho B dùng kms:Decrypt, và IAM policy bên B cho cả hai. Thiếu một trong ba là Access Denied. Dùng aws/s3 thì không làm được.

## Mẹo đề thi
- "Mọi upload phải dùng SSE-KMS" → default encryption SSE-KMS, có thể thêm bucket policy Deny khi header khác.
- "Audit ai đã dùng key" → SSE-KMS, không phải SSE-S3.

## Bẫy thường gặp
- Tìm nút "bật mã hoá" trên RDS đang chạy.
- Chia sẻ AMI hay snapshot mà quên chia sẻ key.
`,
      focus: ['ec2', 'db', 's3', 'kms'],
      adds: ['vpc', 'private', 'ec2', 'db'],
      flows: [
        { label: 'RDS dùng key KMS', path: ['db', 'kms'], ok: true, note: 'Mã hoá trong suốt, ứng dụng không phải đổi code.' },
        { label: 'App ghi object SSE-KMS', path: ['ec2', 's3', 'kms'], ok: true, note: 'Role cần quyền S3 và quyền dùng key.' },
      ],
    },
    {
      id: 'in-transit',
      title: '4. Mã hoá khi truyền: TLS và ACM',
      body: `
## AWS Certificate Manager
Cấp, lưu và **tự gia hạn** certificate TLS. Certificate public dùng với dịch vụ tích hợp **không tính phí**, hiệu lực **198 ngày**, loại domain validation.

| Xác thực domain | Gia hạn |
|---|---|
| **DNS validation** (khuyên dùng) | Tự động miễn là bản ghi CNAME còn đó |
| Email validation | Phải có người bấm xác nhận |

Certificate **import** từ nơi khác: ACM **không tự gia hạn**, hãy đặt cảnh báo hết hạn (metric DaysToExpiry hoặc EventBridge).

## Gắn ở đâu
| Nơi | Ghi chú |
|---|---|
| ALB, NLB (TLS listener) | Certificate cùng Region |
| CloudFront | Certificate phải ở **us-east-1** |
| API Gateway custom domain | Theo kiểu endpoint |

Muốn tự cài certificate lên EC2: ACM có certificate **exportable**. Certificate private cho nội bộ dùng **AWS Private CA** (dịch vụ trả phí).

## Ép HTTPS
| Chỗ | Cách |
|---|---|
| CloudFront | Viewer protocol policy: redirect HTTP to HTTPS |
| ALB | Listener 80 redirect sang 443 |
| S3 | Bucket policy Deny khi aws:SecureTransport là false |
| RDS | Tham số bắt buộc SSL và ứng dụng kiểm CA |

## Kết thúc TLS ở đâu
| Kiểu | Khi nào |
|---|---|
| Ở ALB (offload) | Giảm CPU cho server, ALB đọc được header để định tuyến |
| ALB rồi HTTPS tiếp tới target | Cần mã hoá cả đoạn trong VPC |
| NLB TCP passthrough | Server phải tự giữ certificate, mã hoá đầu cuối, mutual TLS tự xử lý |

## Trong mạng AWS
Traffic giữa các data center của AWS được mã hoá ở tầng vật lý, và nhiều instance Nitro thế hệ mới mã hoá giữa các instance. Nhưng khi quy định yêu cầu mã hoá **đầu cuối**, vẫn phải dùng TLS ở ứng dụng, không dựa vào lớp bên dưới.

## Mẹo đề thi
"Certificate hết hạn gây sự cố, muốn không phải nhớ" → ACM với DNS validation.

## Bẫy thường gặp
- Tạo certificate cho CloudFront ở Region khác us-east-1 rồi không thấy trong danh sách.
- Mã hoá at rest rồi tưởng đã đủ cho in transit.
`,
      focus: ['user', 'edge', 'alb', 'acm'],
      adds: ['public', 'user', 'edge', 'alb', 'acm'],
      flows: [
        { label: 'HTTPS từ người dùng tới app', path: ['user', 'edge', 'alb', 'ec2'], ok: true, note: 'TLS kết thúc ở CloudFront và ALB, có thể mã hoá tiếp tới app.' },
      ],
    },
    {
      id: 'secrets',
      title: '5. Secrets Manager và Parameter Store',
      body: `
## Vấn đề
Password database nằm trong code, file env hay AMI thì lộ theo mọi nơi code đi qua, và đổi rất đau. Giải pháp: ứng dụng **gọi API lấy secret lúc chạy** bằng IAM role.

## So sánh
| | Secrets Manager | SSM Parameter Store |
|---|---|---|
| Mục đích | Bí mật cần vòng đời | Cấu hình và bí mật đơn giản |
| Tự xoay | **Có sẵn** | Không |
| Mã hoá | KMS, luôn luôn | SecureString dùng KMS |
| Phí | 0,40 USD/secret/tháng + 0,05 USD mỗi 10.000 API call | Standard không phụ phí; Advanced tính phí |
| Giới hạn | | Standard: 4 KB, 10.000 tham số; Advanced: 8 KB, 100.000 |

## Ba kiểu rotation
- **Managed rotation**: dịch vụ sở hữu secret tự xoay, không cần Lambda (ví dụ master password của RDS, Aurora do RDS quản trong Secrets Manager).
- **Managed external secrets**: secret của đối tác được hỗ trợ, không cần Lambda.
- **Lambda rotation**: các loại còn lại, bạn cung cấp hàm xoay.

Secret replicate được sang Region khác cho DR. Chia sẻ cross-account bằng resource policy kèm quyền trên KMS key.

## Ví dụ chi phí
100 secret, 1 triệu lượt đọc mỗi tháng: 100 × 0,40 + 100 × 0,05 = **45 USD**. Cache secret trong ứng dụng để giảm số lượt gọi. 100 giá trị cấu hình không bí mật → Parameter Store Standard, không phụ phí.

## Kiểm soát truy cập
Cấp secretsmanager:GetSecretValue đúng ARN của secret cần dùng, không cấp toàn bộ. Nếu secret dùng customer managed key, role còn cần kms:Decrypt. Mỗi lần đọc đều có trong CloudTrail để audit.

## Mẹo đề thi
- "Tự động xoay credential database, ít vận hành" → Secrets Manager.
- "Lưu cấu hình, chi phí thấp nhất, không cần xoay" → Parameter Store.

## Bẫy thường gặp
- Lưu password ở biến môi trường của Lambda rồi coi là an toàn.
- Bật rotation nhưng ứng dụng cache secret mãi và không đọc lại khi kết nối lỗi.
- Subnet private không có đường tới Secrets Manager: cần interface endpoint hoặc NAT.
`,
      focus: ['secrets', 'ec2', 'db', 'kms'],
      adds: ['secrets'],
      flows: [
        { label: 'App lấy password rồi nối database', path: ['ec2', 'secrets', 'db'], ok: true, note: 'Role của app được phép đọc đúng secret đó.' },
        { label: 'Password được xoay tự động', path: ['secrets', 'db'], ok: true, note: 'Secrets Manager cập nhật cả hai phía.' },
      ],
    },
    {
      id: 'waf-shield',
      title: '6. WAF, Shield, Network Firewall, Firewall Manager',
      body: `
## Ai chặn cái gì
| Dịch vụ | Tầng | Chặn |
|---|---|---|
| Security group, NACL | 3-4 | IP, port |
| **AWS WAF** | 7 (HTTP) | SQL injection, XSS, bot, theo IP, quốc gia, tần suất |
| **AWS Shield** | 3, 4, 7 | DDoS |
| **Network Firewall** | 3-7 trong VPC | Lọc domain, IPS theo rule Suricata, inspect traffic |
| DNS Firewall | DNS | Phân giải domain độc |

## WAF gắn được vào
CloudFront, **ALB**, API Gateway **REST** API, AppSync, Cognito user pool, App Runner (đã đóng với khách mới), Verified Access, Amplify... **Không** gắn vào NLB hay EC2 trực tiếp. Web ACL cho CloudFront tạo ở us-east-1.

**Rate-based rule** chặn IP gửi quá ngưỡng. **Managed rule group** cho sẵn bộ rule phổ biến.

Giá tra được (áp dụng đến 31/01/2027): 5 USD mỗi web ACL, 1 USD mỗi rule, 0,60 USD mỗi triệu request. AWS công bố đổi mô hình tính phí từ 01/02/2027.

## Shield
| | Standard | Advanced |
|---|---|---|
| Phí | Tự động, miễn phí | 3.000 USD/tháng, cam kết 1 năm, cộng phí data transfer out |
| Thêm gì | Chống tấn công phổ biến | Phát hiện nâng cao, **Shield Response Team**, bảo vệ chi phí tăng do DDoS, gồm phí WAF cơ bản |

## Network Firewall
Đặt firewall endpoint trong subnet riêng rồi **sửa route table** để traffic đi qua. Có thể đặt tập trung ở một VPC inspection sau Transit Gateway.

## Firewall Manager
Áp **một chính sách** WAF, Shield Advanced, security group, Network Firewall cho mọi account trong Organizations, kể cả account mới.

## Thử trước khi chặn
Rule WAF có action **Count** để đo số request khớp mà chưa chặn. Xem log và sampled request, loại cảnh báo nhầm, rồi mới chuyển sang **Block**.

## Mẹo đề thi
- "SQL injection" → WAF. "DDoS lớn, cần đội hỗ trợ" → Shield Advanced.
- "Chỉ cho ra ngoài tới vài domain" → Network Firewall.
- "Quản rule cho hàng chục account" → Firewall Manager.

## Bẫy thường gặp
- Đặt CloudFront có WAF nhưng ALB vẫn mở cho cả internet: kẻ tấn công đi vòng. Chỉ cho ALB nhận từ CloudFront.
- Dùng NACL để chống SQL injection.
`,
      focus: ['waf', 'shield', 'nfw', 'edge', 'alb'],
      adds: ['waf', 'shield', 'nfw'],
      flows: [
        { label: 'Request sạch qua các lớp', path: ['user', 'shield', 'edge', 'waf', 'alb', 'ec2'], ok: true, note: 'Mỗi lớp lọc một loại đe doạ.' },
        { label: 'SQL injection bị WAF chặn', path: ['user', 'edge', 'waf'], ok: false, note: 'Request khớp managed rule.' },
        { label: 'App gọi ra domain lạ bị chặn', path: ['ec2', 'nfw'], ok: false, note: 'Domain không có trong allowlist.' },
      ],
    },
    {
      id: 'cognito',
      title: '7. Amazon Cognito',
      body: `
## Người dùng ứng dụng, không phải nhân viên
Ứng dụng web/mobile có hàng trăm nghìn khách. Không tạo IAM user cho họ. **Cognito** lo đăng ký, đăng nhập, MFA, quên mật khẩu.

## Hai thành phần
| | User pool | Identity pool |
|---|---|---|
| Câu hỏi | Người này **là ai**? | Người này được dùng **AWS resource** nào? |
| Trả về | JWT (ID token, access token) | **Credential AWS tạm thời** qua STS |
| Có thư mục user | Có | Không |
| Khách chưa đăng nhập | Không | Được (guest) |
| Federation | Google, Apple, SAML, OIDC | Nhận token từ user pool hoặc IdP khác |

Hai thành phần dùng **độc lập** hoặc ghép.

## Ba kiến trúc phổ biến
1. **API của bạn**: user pool cấp token → API Gateway (authorizer) hoặc ALB kiểm token → Lambda, app.
2. **Truy cập thẳng AWS**: user pool đăng nhập → identity pool đổi token lấy credential → upload thẳng lên S3.
3. **Máy gọi máy**: user pool cấp token theo client_credentials.

## Phân quyền mịn
Identity pool gán role theo claim hoặc group, hoặc đưa thuộc tính thành principal tag. Ví dụ policy chỉ cho đọc, ghi object trong thư mục mang ID của chính người dùng: một triệu người dùng vẫn chỉ cần **một role**.

## ALB cũng xác thực được
Listener rule HTTPS của ALB có thể bắt đăng nhập qua Cognito user pool hoặc IdP OIDC trước khi chuyển tiếp, ứng dụng không phải sửa nhiều.

## Token hết hạn
ID token nói người dùng là ai, access token dùng để gọi API, refresh token xin cặp mới mà không bắt đăng nhập lại.

## Mẹo đề thi
- "Đăng nhập bằng tài khoản mạng xã hội cho app mobile" → user pool.
- "App mobile cần quyền upload thẳng vào S3" → identity pool.
- "Nhân viên vào AWS account" → IAM Identity Center, không phải Cognito.

## Bẫy thường gặp
- Lấy JWT của user pool gọi thẳng S3 API: S3 cần credential AWS.
- Nhúng access key IAM user vào ứng dụng mobile.
`,
      focus: ['user', 'cognito', 's3', 'alb'],
      adds: ['cognito'],
      flows: [
        { label: 'Đăng nhập rồi gọi ứng dụng', path: ['user', 'cognito', 'alb', 'ec2'], ok: true, note: 'ALB kiểm xác thực trước khi chuyển tiếp.' },
        { label: 'Đổi token lấy credential để upload', path: ['user', 'cognito', 's3'], ok: true, note: 'Identity pool cấp credential tạm, quyền giới hạn.' },
      ],
    },
    {
      id: 'detection',
      title: '8. Phát hiện: GuardDuty, Inspector, Macie, Security Hub',
      body: `
## Mỗi dịch vụ một câu hỏi
| Dịch vụ | Hỏi gì | Nhìn vào đâu |
|---|---|---|
| **GuardDuty** | Có ai đang tấn công hoặc hành xử bất thường? | CloudTrail management event, VPC Flow Logs, DNS log; thêm các protection plan |
| **Inspector** | Phần mềm của tôi có lỗ hổng (CVE) hay bị hở mạng? | EC2, image trong ECR, Lambda |
| **Macie** | Dữ liệu nhạy cảm (PII, thẻ, credential) nằm ở đâu? | **Chỉ S3** |
| **Detective** | Vì sao sự cố xảy ra, lan tới đâu? | Dữ liệu log được liên kết thành đồ thị |
| **Security Hub CSPM** | Cấu hình có đạt chuẩn? Gom finding một chỗ | Control check theo CIS, FSBP... |

AWS còn có **Security Hub** (bản hợp nhất) tương quan finding từ các dịch vụ trên để xếp ưu tiên rủi ro. Tên hai dịch vụ rất gần nhau.

## GuardDuty
Bật một lần, **không cài agent**, không phải tự bật Flow Logs cho nó. Protection plan: S3, EKS, RDS login, Lambda, Runtime Monitoring (có agent), Malware Protection. **Extended Threat Detection** ghép nhiều tín hiệu thành chuỗi tấn công, không tính thêm phí.

GuardDuty **phát hiện**, không tự chặn.

## Inspector
Quét **liên tục**: cài gói mới hoặc có CVE mới thì quét lại. Điểm rủi ro tính cả việc instance có đường mạng từ ngoài vào hay không.

## Macie
Automated discovery lấy mẫu trên toàn bộ bucket; discovery job quét sâu bucket chỉ định. Dùng managed data identifier hoặc regex của bạn.

## Ở quy mô organization
Chỉ định **delegated administrator** (thường là account security), tự bật cho account mới.

## Chi phí và thử nghiệm
Các dịch vụ này bật theo từng Region, nên kẻ tấn công thường nhắm Region bạn không theo dõi: bật ở mọi Region đang mở, hoặc chặn Region thừa bằng SCP. GuardDuty sinh được sample finding để thử luồng cảnh báo.

## Mẹo đề thi
| Đề viết | Chọn |
|---|---|
| crypto mining, credential bị dùng từ IP lạ | GuardDuty |
| vulnerability, CVE, patch | Inspector |
| PII trong bucket | Macie |
| điều tra root cause | Detective |
| điểm tuân thủ, gom cảnh báo nhiều account | Security Hub |

## Bẫy thường gặp
- Dùng Macie để quét database RDS.
- Nghĩ GuardDuty vá lỗ hổng.
`,
      focus: ['guardduty', 'inspector', 'macie', 'ec2', 's3'],
      adds: ['guardduty', 'inspector', 'macie'],
      flows: [
        { label: 'Inspector quét app server', path: ['inspector', 'ec2'], ok: true, note: 'Báo CVE và đường mạng hở.' },
        { label: 'Macie quét bucket', path: ['macie', 's3'], ok: true, note: 'Sinh finding khi thấy dữ liệu nhạy cảm.' },
      ],
    },
    {
      id: 'audit',
      title: '9. CloudTrail và AWS Config',
      body: `
## Hai câu hỏi khác nhau
| | CloudTrail | AWS Config | CloudWatch |
|---|---|---|---|
| Trả lời | **Ai làm gì**, lúc nào, từ đâu | Resource **trông như thế nào**, đổi ra sao, có đạt rule không | **Đang chạy ra sao** (metric, log) |

Ví dụ security group bị mở port 22: Config cho biết rule đổi lúc 14:02 và đang vi phạm; CloudTrail cho biết role nào gọi AuthorizeSecurityGroupIngress.

## CloudTrail
| Cách ghi | Giữ | Ghi chú |
|---|---|---|
| Event history | **90 ngày**, management event | Có sẵn, miễn phí |
| Trail | Tuỳ bạn, ghi vào S3 | Cần để giữ lâu, data event, Insights |

- **Management event**: tạo, sửa, xoá resource. **Data event**: đọc ghi object S3, invoke Lambda; **mặc định không ghi** trong trail, bật thêm và trả phí.
- **Insights**: phát hiện tốc độ gọi API hoặc tỉ lệ lỗi bất thường.
- **Organization trail** áp cho mọi account.
- Chống sửa log: **log file integrity validation**, bucket ở account riêng, S3 Object Lock, SSE-KMS.

CloudTrail Lake không còn nhận khách hàng mới từ 31/05/2026; phân tích bằng Athena hoặc CloudWatch.

## AWS Config
- Ghi **configuration item** mỗi khi resource đổi.
- **Rule** (managed hoặc tự viết) đánh dấu compliant hay noncompliant.
- **Remediation** chạy Systems Manager Automation để sửa.
- **Conformance pack** gói nhiều rule; **aggregator** gom nhiều account, Region.

Config **không ngăn** thay đổi. Muốn ngăn dùng SCP hoặc IAM.

## Ghép lại
Một quy trình audit tốt dùng cả hai: Config phát hiện resource lệch chuẩn và giữ dòng thời gian, CloudTrail cho danh tính đứng sau thay đổi đó, EventBridge báo ngay khi nó xảy ra.

## Mẹo đề thi
- "Ai xoá instance này?" → CloudTrail.
- "Lịch sử cấu hình của security group" → Config.
- "Tự đóng bucket public" → Config rule + remediation.

## Bẫy thường gặp
- Cần log truy cập object S3 nhưng chỉ bật trail mặc định.
- Cần giữ 1 năm mà chỉ dựa vào event history.
`,
      focus: ['trail', 'config', 's3'],
      adds: ['trail', 'config'],
      flows: [
        { label: 'CloudTrail giao log vào S3', path: ['trail', 's3'], ok: true, note: 'Trail giữ log lâu dài trong bucket của bạn.' },
        { label: 'Config theo dõi database', path: ['config', 'db'], ok: true, note: 'Ghi cấu hình và đánh giá theo rule.' },
      ],
    },
    {
      id: 'governance',
      title: '10. Tự động phản ứng và quản trị dữ liệu',
      body: `
## Từ finding tới hành động
GuardDuty, Inspector, Macie, Security Hub đều đẩy sự kiện vào **EventBridge**. Rule khớp mẫu rồi gọi **SNS** (báo người), **Lambda** hoặc Step Functions, Systems Manager Automation (tự sửa).

Ví dụ: finding "instance đang đào coin" → Lambda thay security group bằng group cách ly → chụp snapshot EBS để điều tra → báo qua SNS. Làm trong vài phút thay vì chờ người trực.

## Phân loại dữ liệu trước
| Mức | Ví dụ | Kiểm soát |
|---|---|---|
| Public | Ảnh marketing | Qua CloudFront |
| Internal | Tài liệu nội bộ | IAM, SSE-S3 |
| Confidential | PII, thanh toán | SSE-KMS key riêng, log data event, Macie |

## Giữ và chống xoá
| Công cụ | Làm gì |
|---|---|
| S3 Versioning | Khôi phục object bị ghi đè, xoá |
| **S3 Object Lock** | WORM. Governance: người có quyền đặc biệt gỡ được. **Compliance: không ai gỡ được, kể cả root**. Legal hold: không có hạn, gỡ tay |
| S3 Lifecycle | Chuyển lớp rẻ, xoá khi hết hạn lưu |
| AWS Backup | Lịch backup tập trung, copy cross-Region, cross-account |
| Backup Vault Lock | Không cho xoá backup trước hạn |

Object Lock đòi hỏi **versioning**. Một lệnh delete thường chỉ thêm delete marker; xoá hẳn version đang khoá bị từ chối.

## Chống ransomware
Backup sang **account khác**, khoá bằng Vault Lock hoặc Object Lock, bật MFA Delete cho bucket quan trọng.

## Kiểm khả năng khôi phục
Backup chưa từng restore thì chưa đáng tin. Lên lịch restore thử, đo thời gian thật so với RTO, và chắc rằng role khôi phục có quyền trên KMS key đã mã hoá backup, kể cả ở account và Region đích.

## Mẹo đề thi
- "Lưu 7 năm, không ai được xoá, kể cả administrator" → Object Lock **compliance mode**.
- "Giữ cho tới khi vụ kiện kết thúc" → legal hold.
- "Tự phản ứng với finding, ít vận hành" → EventBridge + Lambda.

## Bẫy thường gặp
- Chọn governance mode khi đề nói kể cả root.
- Đặt compliance mode thời hạn dài để thử: không hoàn tác được.
`,
      focus: ['events', 'fix', 'guardduty', 's3'],
      adds: ['events', 'fix'],
      flows: [
        { label: 'Finding kích hoạt cách ly', path: ['guardduty', 'events', 'fix', 'ec2'], ok: true, note: 'Không cần người thao tác.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'web-attack',
      title: 'Website bị tấn công tầng ứng dụng',
      question: 'Có lượng lớn request chứa SQL injection và dò mật khẩu. Security group có giúp không?',
      steps: [
        {
          label: 'Chỉ có security group mở 443',
          failed: ['waf'],
          flows: [{ label: 'Payload độc đi tới app', path: ['user', 'edge', 'alb', 'ec2', 'db'], ok: true, note: 'Đúng port nên được cho qua.' }],
          explanation: 'Security group không đọc nội dung HTTP. Sa bàn đánh dấu ✕ WAF để biểu thị chưa bật.',
        },
        {
          label: 'Bật WAF',
          failed: [],
          flows: [
            { label: 'Injection bị chặn', path: ['user', 'edge', 'waf'], ok: false, note: 'Managed rule khớp mẫu tấn công.' },
            { label: 'Khách thật vẫn vào', path: ['user', 'edge', 'waf', 'alb', 'ec2'], ok: true, note: 'Request bình thường không khớp rule.' },
          ],
          explanation: 'Thêm rate-based rule để hạn chế dò mật khẩu. Vẫn phải sửa lỗi trong code: WAF là lớp giảm thiểu.',
        },
      ],
    },
    {
      id: 'kms-disabled',
      title: 'KMS key bị disable',
      question: 'Ai đó tắt customer managed key. Chuyện gì xảy ra và có cứu được không?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'Đọc object SSE-KMS', path: ['ec2', 's3', 'kms'], ok: true, note: 'S3 xin giải mã data key.' }],
          explanation: 'Mọi lần đọc đều phụ thuộc key.',
        },
        {
          label: 'Key bị disable',
          failed: ['kms'],
          flows: [{ label: 'Đọc thất bại', path: ['ec2', 's3'], ok: false, note: 'Không giải mã được data key.' }],
          explanation: 'Dữ liệu còn nguyên nhưng không đọc được. RDS dùng key đó cũng sẽ rơi vào trạng thái không truy cập được.',
        },
        {
          label: 'Enable lại',
          failed: [],
          flows: [{ label: 'Đọc lại được', path: ['ec2', 's3', 'kms'], ok: true, note: 'Disable hoàn tác được.' }],
          explanation: 'Khác với **xoá** key: hết thời gian chờ 7-30 ngày thì dữ liệu mất vĩnh viễn. Dùng SCP hạn chế ai được disable và schedule deletion.',
        },
      ],
    },
    {
      id: 'mining',
      title: 'Instance bị chiếm',
      question: 'Một instance bắt đầu kết nối tới máy chủ đào coin. Phát hiện và xử lý thế nào?',
      steps: [
        {
          label: 'Phát hiện',
          failed: [],
          flows: [{ label: 'GuardDuty sinh finding', path: ['guardduty', 'events'], ok: true, note: 'Dựa trên DNS log và flow log.' }],
          explanation: 'GuardDuty chỉ báo, không chặn.',
        },
        {
          label: 'Phản ứng tự động',
          failed: [],
          flows: [{ label: 'Cách ly instance', path: ['events', 'fix', 'ec2'], ok: true, note: 'Lambda đổi security group, chụp snapshot.' }],
          explanation: 'Sau đó tìm lỗ hổng đã bị khai thác bằng Inspector và xem role của instance đã bị dùng làm gì trong CloudTrail.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'sec-q01',
      domain: 1,
      stem: 'Yêu cầu tự quản lý key policy, bật xoay key theo chu kỳ riêng và audit mọi lần dùng key cho object S3. Chọn gì?',
      options: [
        'SSE-KMS với customer managed key',
        'SSE-S3 với key do Amazon S3 quản lý',
        'SSE-KMS với AWS managed key aws/s3',
        'SSE-C với key gửi kèm mỗi request',
      ],
      answer: [0],
      why: [
        'Đủ cả ba: key policy, chu kỳ rotation và CloudTrail.',
        'Không kiểm soát được key.',
        'Không sửa được key policy hay chu kỳ xoay.',
        'Bạn phải tự quản key bên ngoài, không có audit key trong KMS.',
      ],
    },
    {
      id: 'sec-q02',
      domain: 1,
      stem: 'RDS for PostgreSQL đang chạy chưa mã hoá, chính sách mới yêu cầu mã hoá khi lưu. Làm gì?',
      options: [
        'Sửa instance và chọn Enable encryption rồi apply ngay',
        'Tạo snapshot, restore thành instance mới có chọn KMS key',
        'Bật EBS encryption by default cho Region rồi reboot',
        'Bắt buộc SSL trong parameter group của database',
      ],
      answer: [1],
      why: [
        'Không sửa được instance đang có để bật mã hoá.',
        'Cách được hỗ trợ: tạo instance mới được mã hoá rồi chuyển ứng dụng.',
        'Không mã hoá storage của instance RDS đã tồn tại.',
        'Đây là mã hoá khi truyền.',
      ],
    },
    {
      id: 'sec-q03',
      domain: 1,
      stem: 'Ứng dụng đang hardcode password Aurora. Cần lưu an toàn và tự xoay với ít công nhất. Chọn gì?',
      options: [
        'Parameter Store SecureString và cron tự viết để đổi',
        'File cấu hình mã hoá đặt trong S3 và đổi thủ công',
        'Secrets Manager với rotation cho credential Aurora',
        'Biến môi trường của Auto Scaling launch template',
      ],
      answer: [2],
      why: [
        'Phải tự viết và vận hành phần xoay.',
        'Xoay thủ công.',
        'Rotation có sẵn, ứng dụng lấy secret bằng IAM role.',
        'Password lộ cho ai đọc được cấu hình.',
      ],
    },
    {
      id: 'sec-q04',
      domain: 1,
      stem: 'API sau ALB đang bị SQL injection. Cách chặn nhanh, không sửa code?',
      options: [
        'Thêm rule deny vào network ACL của public subnet',
        'Siết security group của ALB chỉ còn port 443',
        'Bật AWS Shield Advanced cho load balancer đó',
        'Gắn AWS WAF với managed rule SQL database vào ALB',
      ],
      answer: [3],
      why: [
        'NACL chỉ lọc IP và port.',
        'Tấn công đi đúng port 443.',
        'Shield chống DDoS, không phải injection.',
        'WAF đọc nội dung request và gắn được vào ALB.',
      ],
    },
    {
      id: 'sec-q05',
      domain: 1,
      stem: 'Hồ sơ phải giữ 7 năm, không ai được xoá hay ghi đè, kể cả root. Chọn gì?',
      options: [
        'S3 Object Lock ở compliance mode',
        'S3 Object Lock ở governance mode',
        'Bucket policy Deny s3:DeleteObject',
        'Versioning kèm lifecycle chuyển Glacier',
      ],
      answer: [0],
      why: [
        'Không user nào, kể cả root, xoá hay rút ngắn được.',
        'User có quyền bypass vẫn xoá được.',
        'Admin sửa được policy rồi xoá.',
        'Version vẫn xoá hẳn được.',
      ],
    },
    {
      id: 'sec-q06',
      domain: 1,
      stem: 'Cần biết bucket nào đang chứa số thẻ và thông tin cá nhân. Dùng gì?',
      options: [
        'Amazon Inspector',
        'Amazon Macie',
        'Amazon GuardDuty',
        'AWS Config',
      ],
      answer: [1],
      why: [
        'Quét lỗ hổng phần mềm.',
        'Phát hiện dữ liệu nhạy cảm trong S3.',
        'Phát hiện hành vi đe doạ.',
        'Kiểm cấu hình resource, không đọc nội dung object.',
      ],
    },
    {
      id: 'sec-q07',
      domain: 1,
      stem: 'Security group bị mở 0.0.0.0/0 port 22. Cần biết ai đã sửa. Xem ở đâu?',
      options: [
        'VPC Flow Logs',
        'Amazon Inspector',
        'AWS CloudTrail',
        'CloudWatch metrics',
      ],
      answer: [2],
      why: [
        'Ghi metadata traffic, không ghi ai đổi cấu hình.',
        'Báo đường mạng hở nhưng không báo người sửa.',
        'Ghi lời gọi API kèm danh tính và thời điểm.',
        'Số đo hiệu năng.',
      ],
    },
    {
      id: 'sec-q08',
      domain: 1,
      stem: 'CloudFront distribution cần certificate cho domain riêng, tự gia hạn. Cấu hình nào đúng?',
      options: [
        'Import certificate tự ký vào IAM ở Region gần người dùng',
        'Yêu cầu certificate ACM ở Region của origin, email validation',
        'Cài certificate lên EC2 origin và bật HTTP ở CloudFront',
        'Yêu cầu certificate ACM ở us-east-1 với DNS validation',
      ],
      answer: [3],
      why: [
        'Trình duyệt không tin và không tự gia hạn.',
        'CloudFront chỉ dùng certificate ACM ở us-east-1.',
        'Người xem vẫn không có HTTPS cho domain riêng.',
        'Đúng Region và DNS validation cho phép gia hạn tự động.',
      ],
    },
    {
      id: 'sec-q09',
      domain: 1,
      stem: 'App mobile cần cho người dùng đăng nhập rồi upload ảnh thẳng vào thư mục S3 của riêng họ. Chọn gì?',
      options: [
        'Cognito user pool kết hợp identity pool cấp credential tạm',
        'Một IAM user chung, nhúng access key vào ứng dụng',
        'IAM Identity Center tạo permission set cho từng khách',
        'Bucket cho phép public write vào thư mục tải lên',
      ],
      answer: [0],
      why: [
        'Đăng nhập bằng user pool, quyền AWS giới hạn theo người dùng bằng identity pool.',
        'Key bị trích ra khỏi ứng dụng, không tách được người dùng.',
        'Dành cho nhân viên, không cho khách hàng.',
        'Ai cũng ghi được.',
      ],
    },
    {
      id: 'sec-q10',
      domain: 1,
      stem: 'Website trọng yếu cần chống DDoS có đội chuyên gia hỗ trợ và được bù chi phí tăng đột biến do tấn công. Chọn gì?',
      options: [
        'AWS Shield Standard cùng Auto Scaling lớn',
        'AWS Shield Advanced',
        'AWS Network Firewall ở VPC',
        'Amazon GuardDuty cho account',
      ],
      answer: [1],
      why: [
        'Không có đội hỗ trợ hay bảo vệ chi phí.',
        'Có Shield Response Team và cost protection.',
        'Lọc traffic VPC, không cung cấp hai quyền lợi này.',
        'Chỉ phát hiện đe doạ.',
      ],
    },
    {
      id: 'sec-q11',
      domain: 1,
      stem: 'Cần HSM dành riêng, công ty tự quản user và key, ứng dụng gọi qua PKCS#11. Chọn gì?',
      options: [
        'AWS KMS với customer managed key',
        'AWS KMS với key material import',
        'AWS CloudHSM cluster ở nhiều AZ',
        'AWS Secrets Manager với KMS riêng',
      ],
      answer: [2],
      why: [
        'Hạ tầng dùng chung, truy cập bằng API AWS.',
        'Bạn đưa key vào nhưng vẫn là KMS, không phải HSM riêng.',
        'Single-tenant, bạn quản user và key, hỗ trợ PKCS#11.',
        'Lưu bí mật, không phải HSM.',
      ],
    },
    {
      id: 'sec-q12',
      domain: 1,
      stem: 'Snapshot RDS mã hoá bằng AWS managed key cần chia sẻ cho account khác. Làm gì?',
      options: [
        'Sửa key policy của aws/rds cho account kia',
        'Chia sẻ trực tiếp snapshot hiện tại qua console',
        'Tắt mã hoá của snapshot rồi chia sẻ bản rõ',
        'Copy snapshot với customer managed key, chia sẻ cả key',
      ],
      answer: [3],
      why: [
        'Không sửa được key policy của AWS managed key.',
        'Snapshot dùng AWS managed key không chia sẻ được.',
        'Không giải mã được snapshot mã hoá thành bản không mã hoá.',
        'Customer managed key cấp quyền được cho account khác.',
      ],
    },
    {
      id: 'sec-q13',
      domain: 1,
      stem: 'Chọn HAI phát biểu đúng về automatic key rotation của KMS.',
      options: [
        'Key ID giữ nguyên sau khi xoay',
        'Toàn bộ dữ liệu cũ được mã hoá lại',
        'Key material cũ vẫn dùng để giải mã dữ liệu cũ',
        'Áp dụng cho cả asymmetric key',
        'Ứng dụng phải đổi sang ARN mới',
      ],
      answer: [0, 2],
      why: [
        'Chỉ key material đổi.',
        'Rotation không đụng tới dữ liệu.',
        'KMS tự chọn đúng phiên bản khi giải mã.',
        'Asymmetric key phải xoay thủ công.',
        'Cùng key, cùng ARN.',
      ],
    },
    {
      id: 'sec-q14',
      domain: 1,
      stem: 'Chọn HAI dịch vụ kết hợp để phát hiện security group mở SSH ra internet và tự đóng lại.',
      options: [
        'AWS Config rule để đánh giá cấu hình',
        'Amazon Macie để quét security group',
        'Systems Manager Automation làm remediation',
        'AWS Artifact để tạo báo cáo vi phạm',
        'AWS KMS để mã hoá rule của security group',
      ],
      answer: [0, 2],
      why: [
        'Phát hiện resource noncompliant khi cấu hình đổi.',
        'Macie chỉ làm việc với dữ liệu S3.',
        'Config gọi automation để sửa.',
        'Artifact cung cấp báo cáo tuân thủ của AWS.',
        'Không có tác dụng gì với rule mạng.',
      ],
    },
  ],
};
