---
title: "Dịch vụ bảo mật và định danh"
status: done
---

# Dịch vụ bảo mật và định danh

> [!summary] Tóm tắt 30 giây
> - Người dùng **của ứng dụng**: **Cognito**. **Nhân viên** vào nhiều account AWS: **IAM Identity Center**. Active Directory: **Directory Service**.
> - Chặn tấn công web: **WAF** (L7), **Shield** (DDoS), **Network Firewall** (VPC), **Firewall Manager** (quản tập trung).
> - Phát hiện: **GuardDuty** (mối đe doạ), **Inspector** (lỗ hổng), **Macie** (dữ liệu nhạy cảm trong S3), **Detective** (điều tra), **Security Hub** (tổng hợp).
> - **ACM** cấp certificate, **CloudHSM** là HSM riêng, **RAM** chia sẻ resource, **Artifact** tải báo cáo compliance.

## Mục lục

- [1. Bản đồ theo nhiệm vụ](#1-bản-đồ-theo-nhiệm-vụ)
- [2. Amazon Cognito](#2-amazon-cognito)
- [3. IAM Identity Center và Directory Service](#3-iam-identity-center-và-directory-service)
- [4. AWS WAF, Shield, Firewall Manager, Network Firewall](#4-aws-waf-shield-firewall-manager-network-firewall)
- [5. Phát hiện mối đe doạ và dữ liệu](#5-phát-hiện-mối-đe-doạ-và-dữ-liệu)
- [6. ACM và CloudHSM](#6-acm-và-cloudhsm)
- [7. AWS RAM và AWS Artifact](#7-aws-ram-và-aws-artifact)
- [8. Tình huống thiết kế](#8-tình-huống-thiết-kế)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Bản đồ theo nhiệm vụ

```mermaid
flowchart TD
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

IAM cơ bản: [01-foundation](../01-foundation/02-iam-basics.md). Khoá và secret: [14](./14-kms-secrets-manager-parameter-store.md).

## 2. Amazon Cognito

| | User pool | Identity pool |
|---|---|---|
| Làm gì | đăng ký, đăng nhập, trả **JWT** | đổi token lấy **credential AWS tạm** |
| Dùng cho | xác thực vào API, app | gọi trực tiếp S3, DynamoDB từ client |
| Liên kết | Google, Apple, SAML, OIDC | user pool hoặc IdP khác, cả guest |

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

- User pool có các **feature plan** Lite, Essentials, Plus (Plus thêm bảo vệ nâng cao).
- ALB xác thực được bằng Cognito ngay ở listener.
- **Cognito Sync** ngừng nhận khách mới, dùng AppSync.

## 3. IAM Identity Center và Directory Service

**IAM Identity Center** (trước là AWS SSO): đăng nhập một lần cho nhân viên vào mọi account trong Organizations và ứng dụng SaaS. Nguồn danh tính: thư mục sẵn có, Active Directory, hoặc IdP ngoài (Okta, Entra ID) qua SAML và SCIM. **Permission set** được triển khai thành IAM role ở từng account: không tạo IAM user cho người.

| Directory Service | Là gì | Chọn khi |
|---|---|---|
| **AWS Managed Microsoft AD** | AD thật do AWS vận hành, lập trust với AD tại chỗ | workload cần AD trên AWS (FSx Windows, RDS SQL Server) |
| **AD Connector** | proxy chuyển request về AD tại chỗ, không lưu dữ liệu | giữ AD on-premises, cần đường VPN hoặc Direct Connect |
| **Simple AD** | dựa trên Samba | **không nhận khách mới từ 30/07/2026** |

## 4. AWS WAF, Shield, Firewall Manager, Network Firewall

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

### Shield

| | Standard | Advanced |
|---|---|---|
| Phí | miễn phí, tự động | khoảng 3.000 USD/tháng, cam kết 1 năm |
| Bảo vệ | DDoS L3/L4 | thêm phát hiện L7, đội Shield Response Team, bảo vệ chi phí scale do DDoS, gồm WAF cho resource được bảo vệ |
| Resource | mọi | CloudFront, Route 53, Global Accelerator, ELB, Elastic IP |

### Network Firewall và Firewall Manager

- **Network Firewall**: firewall stateful cho VPC, lọc theo domain, rule tương thích Suricata, IDS/IPS. Traffic đi qua nhờ route table, hay đặt ở inspection VPC sau Transit Gateway.
- **Firewall Manager**: áp chính sách WAF, Shield Advanced, security group, Network Firewall, DNS Firewall cho **toàn Organizations**, tự áp cho account mới. Cần Organizations và AWS Config.

| Lớp | Công cụ |
|---|---|
| Instance, ENI | security group (stateful) |
| Subnet | NACL (stateless) |
| VPC | Network Firewall |
| HTTP | WAF |
| DNS từ VPC | Route 53 Resolver DNS Firewall |

## 5. Phát hiện mối đe doạ và dữ liệu

| Dịch vụ | Đọc gì | Phát hiện |
|---|---|---|
| **GuardDuty** | CloudTrail, VPC flow logs, DNS logs; thêm S3, EKS, runtime, malware, RDS, Lambda | credential bị lộ, đào coin, giao tiếp với C2, hành vi lạ. Không cần agent cho nguồn cơ bản |
| **Inspector** | EC2, image ECR, Lambda, code | CVE, phơi nhiễm network |
| **Macie** | object S3 | PII, số thẻ, credential trong dữ liệu |
| **Detective** | finding và log, dựng graph | tìm nguyên nhân gốc, phạm vi ảnh hưởng |
| **Security Hub CSPM** | cấu hình và finding | chấm chuẩn (AWS FSBP, CIS, PCI DSS), gom finding |
| **Security Hub** (bản hợp nhất) | tín hiệu từ CSPM, GuardDuty, Inspector, Macie | ưu tiên rủi ro, attack path |

> [!note]
> Tên "Security Hub" hiện dùng cho bản hợp nhất mới, còn dịch vụ chấm chuẩn trước đây là **Security Hub CSPM**. Đề SAA thường chỉ hỏi "một chỗ tổng hợp finding và kiểm chuẩn".

Phản ứng tự động: finding → EventBridge → Lambda hoặc Step Functions (cách ly instance, thu hồi key).

```json
{ "source": ["aws.guardduty"], "detail-type": ["GuardDuty Finding"],
  "detail": { "severity": [{ "numeric": [">=", 7] }] } }
```

## 6. ACM và CloudHSM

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

## 7. AWS RAM và AWS Artifact

- **Resource Access Manager**: chia sẻ resource giữa các account không nhân bản: subnet (**VPC sharing**), Transit Gateway, Route 53 Resolver rule, License Manager, Aurora cluster, capacity reservation. Chia sẻ trong Organizations không cần mời.
- **AWS Artifact**: cổng tải báo cáo SOC, PCI, ISO của AWS và ký thoả thuận như BAA. Nó không kiểm tra cấu hình của bạn.

## 8. Tình huống thiết kế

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

## 9. Lỗi thường gặp

- ❌ Dùng Cognito cho nhân viên vào AWS console. ✅ IAM Identity Center.
- ❌ Gắn WAF vào NLB. ✅ Đặt ALB hoặc CloudFront, hoặc dùng Network Firewall.
- ❌ Nghĩ GuardDuty chặn tấn công. ✅ Nó phát hiện, phản ứng do bạn tự động hoá.
- ❌ Lẫn Inspector (lỗ hổng phần mềm) với GuardDuty (hành vi đang xảy ra) và Macie (dữ liệu nhạy cảm).
- ❌ Mua CloudHSM khi chỉ cần mã hoá at rest. ✅ KMS.
- ❌ Đưa access key dài hạn vào app mobile. ✅ Cognito identity pool cấp credential tạm.

## 10. Câu hỏi phỏng vấn

> [!question]- App mobile cho user upload thẳng lên S3 an toàn?
> Đăng nhập user pool, đổi sang credential qua identity pool với IAM policy giới hạn prefix theo `cognito-identity.amazonaws.com:sub`, hoặc backend cấp presigned URL.

> [!question]- Nhiều account, muốn mọi ALB đều có WAF?
> Firewall Manager với WAF policy áp theo tag hoặc OU, tự áp cho ALB mới.

> [!question]- GuardDuty báo credential của instance bị dùng từ IP ngoài, làm gì?
> Thu hồi session của role (deny theo thời điểm cấp), cách ly instance bằng security group, điều tra bằng CloudTrail và Detective, bắt buộc IMDSv2, rồi sửa lỗ hổng gốc (thường là SSRF).

## Tham khảo

- [Cognito Developer Guide](https://docs.aws.amazon.com/cognito/latest/developerguide/what-is-amazon-cognito.html)
- [IAM Identity Center](https://docs.aws.amazon.com/singlesignon/latest/userguide/what-is.html)
- [Directory Service](https://docs.aws.amazon.com/directoryservice/latest/admin-guide/what_is.html)
- [WAF, Shield, Firewall Manager](https://docs.aws.amazon.com/waf/latest/developerguide/what-is-aws-waf.html)
- [GuardDuty](https://docs.aws.amazon.com/guardduty/latest/ug/what-is-guardduty.html)
- [ACM](https://docs.aws.amazon.com/acm/latest/userguide/acm-overview.html)

---

← [16. ElastiCache và database chuyên dụng](./16-elasticache-and-purpose-built-databases.md) · [18. Analytics và streaming](./18-analytics-and-streaming.md) →
