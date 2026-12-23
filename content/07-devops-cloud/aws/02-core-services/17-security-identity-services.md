---
title: "Các dịch vụ bảo mật và định danh: cái nào chặn, cái nào chỉ báo"
status: done
---

# Các dịch vụ bảo mật và định danh: cái nào chặn, cái nào chỉ báo

> [!summary]
> AWS có hơn chục dịch vụ bảo mật tên na ná nhau. Cách nhớ dễ nhất là hỏi hai câu: nó **chặn** hay chỉ **báo**, và nó nhìn vào **cái gì** (request HTTP, gói mạng, log, phần mềm cài trên máy, nội dung file). Trả lời được hai câu đó thì chọn đúng gần như mọi tình huống.

## Mục lục

- [Bản đồ](#bản-đồ)
- [Định danh: người dùng nào](#định-danh-người-dùng-nào)
- [Lớp chặn](#lớp-chặn)
- [Lớp phát hiện](#lớp-phát-hiện)
- [Chứng chỉ và HSM](#chứng-chỉ-và-hsm)
- [Chia sẻ và tuân thủ](#chia-sẻ-và-tuân-thủ)
- [Tình huống thiết kế](#tình-huống-thiết-kế)
- [Nếu chỉ có một ngày](#nếu-chỉ-có-một-ngày)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Bản đồ

```mermaid
flowchart LR
    subgraph ID[Định danh]
      COG[Cognito]
      IDC[IAM Identity Center]
      DS[Directory Service]
    end
    subgraph PRO[Ngăn chặn]
      WAF[WAF]
      SH[Shield]
      NF[Network Firewall]
      FM[Firewall Manager]
    end
    subgraph DET[Phát hiện và điều tra]
      GD[GuardDuty]
      IN[Inspector]
      MA[Macie]
      DE[Detective]
      HUB[Security Hub]
    end
    GD --> HUB
    IN --> HUB
    MA --> HUB
    HUB --> EB[EventBridge tự động phản ứng]
```

IAM cơ bản: [bài IAM](../01-foundation/02-iam-basics.md). Khoá và secret: [bài KMS](./14-kms-secrets-manager-parameter-store.md).

Nhóm báo không ngăn được gì. GuardDuty phát hiện access key bị dùng từ nước lạ nhưng không khoá key đó. Bật mà không ai đọc cảnh báo thì chỉ có thêm hoá đơn. Mỗi dịch vụ phát hiện cần một câu trả lời cho "có cảnh báo thì ai làm gì".

## Định danh: người dùng nào

Hai nhóm người khác hẳn nhau. **Khách hàng** của ứng dụng dùng Cognito. **Nhân viên** vào AWS dùng IAM Identity Center. Đề thi rất hay đảo hai cái này.

### Cognito

| | User pool | Identity pool |
|---|---|---|
| Làm gì | đăng ký, đăng nhập, trả **JWT** | đổi token lấy **credential AWS tạm** |
| Dùng cho | xác thực vào API, app | gọi trực tiếp S3, DynamoDB từ client |
| Liên kết | Google, Apple, SAML, OIDC | user pool hoặc IdP khác, cả guest |

User pool trả lời "bạn là ai" và phát JWT. Identity pool trả lời "bạn được chạm vào tài nguyên AWS nào" và phát credential tạm. Ứng dụng chỉ gọi API của mình thì **chỉ cần user pool**. Identity pool dành cho trường hợp client gọi thẳng S3 hoặc DynamoDB.

```mermaid
sequenceDiagram
    participant U as App
    participant UP as User pool
    participant API as API Gateway
    participant IP as Identity pool
    participant S3 as S3
    U->>UP: Đăng nhập (MFA, passkey)
    UP-->>U: ID token và access token
    U->>API: Gọi API kèm access token
    API->>API: Cognito authorizer kiểm token
    U->>IP: Đổi token
    IP-->>U: Credential tạm theo IAM role
    U->>S3: Upload trực tiếp
```

**ID token** chứa thông tin người dùng, dành cho *client*. **Access token** chứa scope, dành cho *API*. Backend nên nhận access token. JWT kiểm bằng chữ ký, không hỏi lại Cognito, nên khoá tài khoản xong thì token đã phát **vẫn dùng được tới khi hết hạn**. Để access token sống ngắn (15 tới 60 phút), và nghiệp vụ nhạy cảm thì kiểm thêm trạng thái ở server.

Hai quyết định khó sửa: thuộc tính đăng nhập (email hay username) không đổi được sau khi tạo pool, và **không xuất được password hash**, nên rời Cognito nghĩa là người dùng phải đặt lại mật khẩu hoặc di chuyển dần khi họ đăng nhập.

- User pool có các **feature plan** Lite, Essentials, Plus (Plus thêm bảo vệ nâng cao).
- ALB xác thực được bằng Cognito ngay ở listener.
- **Cognito Sync** ngừng nhận khách mới, dùng AppSync.

```js
import { CognitoJwtVerifier } from 'aws-jwt-verify';

const verifier = CognitoJwtVerifier.create({
  userPoolId: 'ap-southeast-1_EXAMPLE',
  clientId: 'exampleclientid',
  tokenUse: 'access',
});

export async function auth(req, res, next) {
  try {
    req.user = await verifier.verify((req.headers.authorization || '').replace('Bearer ', ''));
    next();
  } catch {
    res.status(401).end();
  }
}
```

### IAM Identity Center và Directory Service

**IAM Identity Center** (trước là AWS SSO): đăng nhập một lần cho nhân viên vào mọi account trong Organizations và ứng dụng SaaS. Nguồn danh tính: thư mục sẵn có, Active Directory, hoặc IdP ngoài (Okta, Entra ID) qua SAML và SCIM. **Permission set** được triển khai thành IAM role ở từng account: không tạo IAM user cho người.

| Directory Service | Là gì | Chọn khi |
|---|---|---|
| **AWS Managed Microsoft AD** | AD thật do AWS vận hành, lập trust với AD tại chỗ | workload cần AD trên AWS (FSx Windows, RDS SQL Server) |
| **AD Connector** | proxy chuyển request về AD tại chỗ, không lưu dữ liệu | giữ AD on-premises, cần đường VPN hoặc Direct Connect |
| **Simple AD** | dựa trên Samba | **không nhận khách mới từ 30/07/2026** |

## Lớp chặn

| | Standard | Advanced |
|---|---|---|
| Phí | miễn phí, tự động | khoảng 3.000 USD/tháng, cam kết 1 năm |
| Bảo vệ | DDoS L3/L4 | thêm phát hiện L7, đội Shield Response Team, bảo vệ chi phí scale do DDoS, gồm WAF cho resource được bảo vệ |
| Resource | mọi | CloudFront, Route 53, Global Accelerator, ELB, Elastic IP |

| Lớp | Công cụ |
|---|---|
| Instance, ENI | security group (stateful) |
| Subnet | NACL (stateless) |
| VPC | Network Firewall |
| HTTP | WAF |
| DNS từ VPC | Route 53 Resolver DNS Firewall |

Mỗi lớp chặn được thứ mà lớp khác không thấy. Security group thấy cổng 443 và cho qua, không biết bên trong là SQL injection. WAF đọc được HTTP nhưng không thấy traffic *đi ra* từ máy đã bị chiếm. Network Firewall thấy traffic đi ra và chặn theo tên miền.

### WAF

Lọc request HTTP ở tầng 7. Gắn vào **CloudFront, ALB, API Gateway REST API, AppSync, Cognito user pool**, App Runner, Verified Access, Amplify. **Không** gắn vào NLB. Web ACL (console mới gọi là **protection pack**) gồm rule: managed rule group (OWASP, IP reputation, bot control), IP set, geo match, **rate-based rule**, so khớp header, body. Action: allow, block, count, CAPTCHA, challenge.

```json
{
  "Name": "limit-per-ip",
  "Priority": 1,
  "Statement": { "RateBasedStatement": { "Limit": 1000, "AggregateKeyType": "IP" } },
  "Action": { "Block": {} },
  "VisibilityConfig": { "SampledRequestsEnabled": true,
    "CloudWatchMetricsEnabled": true, "MetricName": "limitPerIp" }
}
```

Cách bật WAF mà không chặn nhầm khách: đặt mọi rule ở chế độ **Count** một hai tuần, đọc log xem rule nào khớp với request hợp lệ, loại trừ rule đó cho path cụ thể, rồi mới chuyển sang Block. Bộ rule chung hay chặn nhầm nhất ở chỗ upload file và ô nhập có HTML.

Mặc định WAF chỉ xem phần đầu của body: 8 KB với ALB, 16 KB với CloudFront và API Gateway, tăng được tới 64 KB. Kẻ tấn công độn dữ liệu cho dài hơn giới hạn, nên hãy quyết định request quá cỡ thì chặn hay cho qua.

**Rate-based rule** đếm theo IP trong cửa sổ mặc định 5 phút, và có thể mất tới vài phút mới bắt đầu chặn. Nó chặn được cào dữ liệu và dò mật khẩu thô, không phải bộ giới hạn tốc độ chính xác. Ngưỡng quá thấp sẽ chặn cả văn phòng nghìn người dùng chung một IP. Khi có CloudFront phía trước ALB, IP nguồn là của CloudFront, nên phải cấu hình đọc `X-Forwarded-For` hoặc gắn WAF ngay ở CloudFront.

WAF giảm rủi ro, không thay việc sửa lỗi. Query vẫn phải dùng tham số.

### Shield


DDoS tầng mạng (SYN flood, UDP reflection) được Standard hấp thụ sẵn, tốt nhất khi có CloudFront hoặc Route 53 đứng trước. DDoS tầng 7 trông giống người dùng thật và phải chặn bằng WAF và cache. Advanced đáng tiền khi một giờ ngừng dịch vụ thiệt hại hơn phí hàng tháng, hoặc khi cần đội phản ứng của AWS và khoản hoàn chi phí scale.

### Network Firewall và Firewall Manager

- **Network Firewall**: firewall stateful cho VPC, lọc theo domain, rule tương thích Suricata, IDS/IPS. Traffic đi qua nhờ route table, hay đặt ở inspection VPC sau Transit Gateway.
- **Firewall Manager**: áp chính sách WAF, Shield Advanced, security group, Network Firewall, DNS Firewall cho **toàn Organizations**, tự áp cho account mới. Cần Organizations và AWS Config.

## Lớp phát hiện

| Dịch vụ | Đọc gì | Phát hiện |
|---|---|---|
| **GuardDuty** | CloudTrail, VPC flow logs, DNS logs; thêm S3, EKS, runtime, malware, RDS, Lambda | credential bị lộ, đào coin, giao tiếp với C2, hành vi lạ. Không cần agent cho nguồn cơ bản |
| **Inspector** | EC2, image ECR, Lambda, code | CVE, phơi nhiễm network |
| **Macie** | object S3 | PII, số thẻ, credential trong dữ liệu |
| **Detective** | finding và log, dựng graph | tìm nguyên nhân gốc, phạm vi ảnh hưởng |
| **Security Hub CSPM** | cấu hình và finding | chấm chuẩn (AWS FSBP, CIS, PCI DSS), gom finding |
| **Security Hub** (bản hợp nhất) | tín hiệu từ CSPM, GuardDuty, Inspector, Macie | ưu tiên rủi ro, attack path |

Phân biệt bằng một ví dụ. Máy chủ chạy thư viện có lỗ hổng Log4j: **Inspector** báo trước khi bị tấn công. Kẻ tấn công lợi dụng và máy bắt đầu gọi tới mỏ coin: **GuardDuty** báo vì thấy DNS lạ. Kẻ đó tìm được bucket chứa CCCD khách hàng: **Macie** đáng lẽ đã báo từ trước là bucket này có dữ liệu nhạy cảm. Cần dựng lại toàn bộ câu chuyện: **Detective**. Nhìn tất cả ở một chỗ: **Security Hub**.

GuardDuty đọc thẳng từ nguồn của AWS, nên nó hoạt động dù bạn *không* bật VPC flow logs hay trail. Bật chỉ mất vài phút, nên đây là dịch vụ phát hiện nên bật đầu tiên, ở **mọi Region**, kể cả Region không dùng. Kẻ đào coin thích chính những Region không ai nhìn.

Macie tính tiền theo dung lượng quét, nên lấy mẫu trước, đừng quét toàn bộ data lake hàng trăm TB.

> [!note]
> Tên "Security Hub" hiện dùng cho bản hợp nhất mới, còn dịch vụ chấm chuẩn trước đây là **Security Hub CSPM**. Đề SAA thường chỉ hỏi "một chỗ tổng hợp finding và kiểm chuẩn".

Phản ứng tự động: finding → EventBridge → Lambda hoặc Step Functions (cách ly instance, thu hồi key).

```json
{ "source": ["aws.guardduty"], "detail-type": ["GuardDuty Finding"],
  "detail": { "severity": [{ "numeric": [">=", 7] }] } }
```

### Khi credential của EC2 bị lộ

GuardDuty báo `InstanceCredentialExfiltration`: role của máy đang được dùng từ IP ngoài AWS. Thứ tự xử lý:

1. **Thu hồi session** của role: chính sách từ chối mọi token cấp trước thời điểm này. Xoá role hay tắt máy *không* làm credential đã lấy hết hiệu lực.
2. **Cách ly, đừng terminate.** Đổi sang SG không cho vào ra, chụp snapshot đĩa. Terminate là mất bằng chứng. Lưu ý SG đổi xong thì kết nối đang được theo dõi có thể vẫn còn, dùng thêm NACL nếu cần cắt ngay.
3. **Xem CloudTrail** theo role đó từ lúc nghi ngờ: có tạo user, access key, role mới không? Đây là cách kẻ tấn công giữ chỗ.
4. **Sửa gốc.** Thường là SSRF đọc metadata, bắt buộc IMDSv2 và vá ứng dụng.

## Chứng chỉ và HSM

### AWS Certificate Manager

- Certificate public **miễn phí** khi dùng với dịch vụ tích hợp (ELB, CloudFront, API Gateway). Private key không xuất ra.
- Xác thực domain bằng **DNS** (tự gia hạn được) hoặc email.
- Thời hạn tối đa **198 ngày** (từ 2026), ACM tự gia hạn trước khoảng 45 ngày.
- **Exportable certificate** (trả phí theo tên miền) để cài lên EC2 hay ngoài AWS.
- Certificate **import** không tự gia hạn: theo dõi bằng EventBridge hoặc Config.
- Regional. CloudFront cần certificate ở **us-east-1**.
- **AWS Private CA** cấp certificate nội bộ.

### CloudHSM

HSM **single-tenant** đạt FIPS 140-3 Level 3, bạn quản user và khoá, AWS không truy cập được khoá. Dùng khi compliance yêu cầu, cần PKCS#11/JCE, offload TLS, TDE của Oracle. HA: tạo cluster từ 2 HSM ở hai AZ. Đơn giản hơn là KMS, hoặc KMS custom key store nối CloudHSM.

Chứng chỉ hết hạn vẫn là nguyên nhân sập dịch vụ rất phổ biến dù ACM tự gia hạn. Ba trường hợp nó *không* tự gia hạn: chứng chỉ import, record CNAME xác minh đã bị xoá, và chứng chỉ không gắn vào dịch vụ nào (cũng chưa được export). Thời hạn chứng chỉ công khai của cả ngành đang ngắn dần, nên việc gia hạn bằng tay ngày càng không khả thi.

Với CloudHSM, AWS **không cứu được** nếu bạn mất credential của HSM. Chỉ chọn khi có yêu cầu bằng văn bản về HSM riêng, hoặc cần PKCS#11.

## Chia sẻ và tuân thủ

- **Resource Access Manager**: chia sẻ resource giữa các account không nhân bản: subnet (**VPC sharing**), Transit Gateway, Route 53 Resolver rule, License Manager, Aurora cluster, capacity reservation. Chia sẻ trong Organizations không cần mời.
- **AWS Artifact**: cổng tải báo cáo SOC, PCI, ISO của AWS và ký thoả thuận như BAA. Nó không kiểm tra cấu hình của bạn.

## Tình huống thiết kế

### Bảo vệ web app public nhiều lớp

```mermaid
flowchart LR
    U[Internet] --> CF[CloudFront và Shield]
    CF --> W[WAF web ACL]
    W --> ALB[ALB]
    ALB --> APP[App private subnet]
    APP --> DB[(DB isolated subnet)]
    GD[GuardDuty] -.theo dõi.-> APP
    IN[Inspector] -.quét.-> APP
    MA[Macie] -.quét.-> S3[(S3)]
```

### Bật bảo mật cho toàn tổ chức

1. Chọn **delegated administrator** (account security) cho GuardDuty, Security Hub, Inspector, Macie.
2. Bật auto-enable cho account mới.
3. Finding đổ về Security Hub, EventBridge đẩy mức cao tới kênh trực.
4. SCP cấm account thành viên tắt các dịch vụ này.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Deny",
    "Action": ["guardduty:DeleteDetector", "guardduty:DisassociateFromAdministratorAccount",
      "cloudtrail:StopLogging", "config:StopConfigurationRecorder"],
    "Resource": "*"
  }]
}
```

### Kiểm token Cognito trong backend Node.js

Đoạn code kiểm tra token nằm ở mục Cognito phía trên.

## Nếu chỉ có một ngày

Với account mới, thứ tự theo giá trị trên công sức: bật MFA cho root và cất đi, người vào bằng Identity Center, bật trail toàn tổ chức, bật GuardDuty mọi Region, chặn public ở S3 cấp account, bắt IMDSv2, đặt cảnh báo ngân sách. Phần còn lại tính sau.

## Câu hỏi phỏng vấn

> [!question]- User pool khác identity pool thế nào?
> User pool xác thực người và phát JWT để gọi API của bạn. Identity pool đổi danh tính lấy credential AWS tạm để client gọi thẳng dịch vụ AWS. Phần lớn ứng dụng chỉ cần cái đầu.

> [!question]- Đã khoá tài khoản mà người đó vẫn gọi được API, vì sao?
> JWT được kiểm bằng chữ ký và hạn, không hỏi lại server. Rút ngắn hạn access token, thu hồi refresh token, và kiểm thêm trạng thái ở nơi nhạy cảm.

> [!question]- GuardDuty, Inspector, Macie khác nhau ở đâu?
> GuardDuty nhìn hành vi đang diễn ra trong log. Inspector nhìn lỗ hổng trong phần mềm. Macie nhìn nội dung file trong S3.

> [!question]- Có security group rồi, cần gì WAF?
> SG lọc theo IP và cổng, và cổng 443 phải mở cho mọi người. Tấn công nằm trong nội dung HTTP hợp lệ, chỉ WAF đọc được.

> [!question]- App mobile cho người dùng upload lên S3 thế nào?
> Backend cấp presigned URL cho đúng một key, có hạn ngắn và giới hạn kích thước. Hoặc identity pool với policy giới hạn prefix theo `sub`. Không bao giờ để access key trong app.

## Tham khảo

- [Cognito Developer Guide](https://docs.aws.amazon.com/cognito/latest/developerguide/what-is-amazon-cognito.html)
- [IAM Identity Center](https://docs.aws.amazon.com/singlesignon/latest/userguide/what-is.html)
- [Directory Service](https://docs.aws.amazon.com/directoryservice/latest/admin-guide/what_is.html)
- [WAF, Shield, Firewall Manager](https://docs.aws.amazon.com/waf/latest/developerguide/what-is-aws-waf.html)
- [GuardDuty](https://docs.aws.amazon.com/guardduty/latest/ug/what-is-guardduty.html)
- [ACM](https://docs.aws.amazon.com/acm/latest/userguide/acm-overview.html)

---

← [16. ElastiCache và database chuyên dụng](./16-elasticache-and-purpose-built-databases.md) · [18. Analytics và streaming](./18-analytics-and-streaming.md) →
- [How Amazon GuardDuty uses its data sources](https://docs.aws.amazon.com/guardduty/latest/ug/guardduty_data-sources.html)
- [Rate-based rules trong AWS WAF](https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-rate-based.html)

---

← [16. ElastiCache và database chuyên dụng](./16-elasticache-and-purpose-built-databases.md) · [18. Analytics và streaming](./18-analytics-and-streaming.md) →
