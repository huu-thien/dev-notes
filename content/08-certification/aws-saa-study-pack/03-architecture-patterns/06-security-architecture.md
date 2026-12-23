---
title: "Security Architecture"
status: done
---

# Security Architecture

> [!summary] Tóm tắt 30 giây
> - **Shared Responsibility**: AWS lo bảo mật *của* cloud, bạn lo bảo mật *trong* cloud.
> - **Defense in depth**: identity, edge, network, application, data, detection. Một lớp thủng vẫn còn lớp khác.
> - Mặc định đúng: **role thay cho access key**, **private trừ khi cần public**, **mã hóa lúc lưu và lúc truyền**, **log mọi thứ quan trọng**.
> - Phân biệt **preventive** (chặn: IAM, SCP, SG, WAF) và **detective** (phát hiện: CloudTrail, Config, GuardDuty).

## Mục lục

- [Mục tiêu học](#mục-tiêu-học)
- [Practical understanding](#practical-understanding)
- [Trade-offs](#trade-offs)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Exam focus](#exam-focus)
- [Common traps](#common-traps)
- [Mini scenario](#mini-scenario)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Key takeaways](#key-takeaways)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)
- [Xem tiếp / Liên kết liên quan](#xem-tiếp--liên-kết-liên-quan)

## Mục tiêu học

- Xác định phần trách nhiệm theo loại service.
- Ráp các lớp bảo vệ cho một web app.
- Đọc được cách IAM đánh giá quyền nhiều tầng.
- Chọn đúng service phát hiện.

## Practical understanding

### Shared Responsibility

| Loại | AWS lo | Bạn lo |
|---|---|---|
| IaaS (EC2) | Phần cứng, mạng vật lý, hypervisor | Vá OS, firewall, app, dữ liệu, IAM |
| Managed (RDS) | Thêm OS và vá engine | Cấu hình truy cập, mã hóa, user database, bảo trì theo lịch |
| Serverless (Lambda, S3, DynamoDB) | Thêm runtime và hạ tầng | Code, dependency, quyền, dữ liệu |

Quyền truy cập và phân loại dữ liệu **luôn** là việc của bạn.

### Các lớp phòng thủ

```mermaid
flowchart TB
    U["Người dùng"] --> CF["CloudFront, AWS WAF, Shield"]
    CF --> ALB["ALB trong subnet public"]
    ALB --> APP["App trong subnet private, IAM role"]
    APP --> DB[("Database subnet private, mã hóa KMS")]
    APP --> SM["Secrets Manager"]
    APP --> EP["VPC endpoint tới S3"]
    subgraph Detect["Phát hiện"]
        CT["CloudTrail"]
        CFG["AWS Config"]
        GD["GuardDuty"]
    end
    Detect --> SH["Security Hub"]
    SH --> EB["EventBridge, cảnh báo và xử lý tự động"]
```

### Identity

- **Con người**: đăng nhập qua **IAM Identity Center** (federation với IdP), bật MFA, quyền tạm thời. Không dùng root cho việc hằng ngày, bật MFA cho root.
- **Workload**: **IAM role** (EC2 instance profile, ECS task role, Lambda execution role, EKS Pod Identity). Không nhúng access key.
- **Người dùng cuối của app**: Amazon Cognito.
- **Cross-account**: assume role, với `ExternalId` khi cho bên thứ ba.

Đánh giá quyền (rút gọn):

1. Có **explicit Deny** ở bất kỳ policy nào: từ chối.
2. **SCP** (giới hạn quyền tối đa của principal trong account thành viên) và **RCP** (giới hạn quyền tối đa trên resource) của Organizations phải không chặn. Chúng **không cấp quyền**.
3. **Permissions boundary** và session policy (nếu có) thu hẹp thêm.
4. Cần một **Allow** từ identity policy hoặc resource policy. Cross-account thường cần cả hai phía.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadOwnPrefix",
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::example-uploads/app-a/*"
    }
  ]
}
```

Chi tiết IAM: [02-iam-basics.md](../01-foundation/02-iam-basics.md).

### Network

| | Security Group | NACL |
|---|---|---|
| Gắn vào | ENI | Subnet |
| Trạng thái | Stateful | Stateless |
| Rule | Chỉ allow | Allow và deny |
| Xét | Tất cả rule | Theo số thứ tự, khớp đầu tiên |

- Nối tầng bằng **tham chiếu Security Group**: DB chỉ nhận cổng 5432 từ SG của app, không từ dải IP.
- Cần chặn một IP cụ thể: NACL hoặc WAF, vì SG không có deny.
- Vào server không mở cổng 22: **Systems Manager Session Manager** (có log, dùng IAM), hoặc EC2 Instance Connect Endpoint.
- Gọi AWS service không qua internet: **VPC endpoint**. Cho account khác dùng một service của bạn mà không peering: **PrivateLink**.
- Lọc traffic sâu ở cấp VPC: **AWS Network Firewall**. Quản rule tập trung nhiều account: **Firewall Manager**.

Xem [06-vpc.md](../02-core-services/06-vpc.md).

### Edge

| Service | Chống | Gắn vào |
|---|---|---|
| AWS WAF | SQL injection, XSS, bot, rate limit theo IP | CloudFront, ALB, API Gateway REST, AppSync, Cognito user pool |
| Shield Standard | DDoS lớp 3 và 4 | Tự động, không phí thêm |
| Shield Advanced | DDoS nâng cao, hỗ trợ đội ứng cứu, bảo vệ chi phí | Đăng ký trả phí |

WAF không gắn vào NLB. Với S3 origin, dùng **Origin Access Control (OAC)** để bucket chỉ cho CloudFront đọc (OAI là cơ chế cũ). CloudFront **VPC origins** cho phép ALB hoặc EC2 ở subnet private làm origin.

### Data

Mã hóa lúc lưu:

- **S3** mã hóa mọi object mới bằng SSE-S3 mặc định. SSE-KMS khi cần kiểm soát và audit key. Bật Bucket Key để giảm số lời gọi KMS.
- Từ 4/2026, bucket mới **tắt SSE-C mặc định** (key do khách gửi kèm request), phải bật lại nếu thật sự cần.
- **Block Public Access** bật mặc định cho bucket mới.
- **EBS**: bật encryption by default theo Region.
- **RDS**: chọn mã hóa lúc tạo. Cách kinh điển để mã hóa instance chưa mã hóa: snapshot, copy snapshot có mã hóa, restore.
- **KMS**: customer managed key khi cần key policy, rotation, chia sẻ cross-account, tắt key. Envelope encryption: data key mã hóa dữ liệu, KMS key mã hóa data key.

Mã hóa lúc truyền: TLS, chứng chỉ từ **ACM**. Ép bằng bucket policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyInsecureTransport",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": [
        "arn:aws:s3:::example-uploads",
        "arn:aws:s3:::example-uploads/*"
      ],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}
```

Chống xóa: versioning, MFA Delete, **S3 Object Lock** (WORM).

### Secrets

| | Secrets Manager | Parameter Store |
|---|---|---|
| Rotation tự động | Có sẵn | Không có sẵn |
| Sao chép sang Region khác | Có | Không có sẵn |
| Chi phí | Theo secret và API | Standard miễn phí lưu |
| Hợp với | Mật khẩu DB, API key cần xoay | Cấu hình, secret ít đổi (SecureString) |

RDS và Aurora có thể **tự quản mật khẩu master trong Secrets Manager**. RDS còn hỗ trợ IAM database authentication với một số engine.

```js
import { SecretsManagerClient, GetSecretValueCommand }
  from "@aws-sdk/client-secrets-manager";

const client = new SecretsManagerClient({});
let cache = { value: null, expires: 0 };

export async function getDbSecret() {
  if (Date.now() < cache.expires) return cache.value;
  const res = await client.send(new GetSecretValueCommand({
    SecretId: process.env.DB_SECRET_ID, // tên hoặc ARN, không phải mật khẩu
  }));
  cache = { value: JSON.parse(res.SecretString), expires: Date.now() + 300_000 };
  return cache.value;
}
```

Cache để đỡ tốn API, nhưng khi xác thực thất bại sau rotation thì phải đọc lại.

Xem [KMS, Secrets Manager, Parameter Store](../02-core-services/14-kms-secrets-manager-parameter-store.md).

### Detection

| Service | Trả lời câu hỏi |
|---|---|
| CloudTrail | Ai gọi API gì, lúc nào, từ đâu |
| AWS Config | Resource cấu hình thế nào, đổi ra sao, có tuân thủ rule không |
| GuardDuty | Có hành vi đe dọa không |
| Inspector | EC2, image container, Lambda có lỗ hổng không |
| Macie | S3 có dữ liệu nhạy cảm không |
| Security Hub CSPM | Posture so với chuẩn best practice |
| Security Hub | Gom và tương quan finding thành rủi ro ưu tiên |
| Detective | Điều tra gốc của sự cố |
| IAM Access Analyzer | Resource nào chia sẻ ra ngoài, quyền nào thừa |
| VPC Flow Logs | Metadata kết nối mạng (không có payload) |

Lưu ý:

- CloudTrail **Event history** giữ management event 90 ngày. Giữ lâu hơn phải tạo **trail** ghi vào S3. **Data event** (đọc ghi object S3, invoke Lambda) không được ghi mặc định.
- CloudTrail Lake không nhận khách mới từ 31/05/2026.
- Tên "Security Hub" trong tài liệu cũ tương ứng Security Hub CSPM hiện nay.
- Config không chặn gì, nhưng rule có thể kích hoạt remediation.

### Nhiều account

Tách account theo môi trường và team bằng **AWS Organizations**; **Control Tower** dựng landing zone. Gửi log về account riêng mà workload không sửa được. SCP ví dụ: cấm tắt CloudTrail, cấm Region không dùng.

## Trade-offs

| Yếu tố | Đánh đổi |
|---|---|
| Least privilege chặt | An toàn hơn, tốn công duy trì |
| Customer managed KMS key | Kiểm soát hơn, thêm phí và quota API |
| Nhiều lớp kiểm tra | Thêm latency và chi phí |
| Data event logging | Điều tra tốt hơn, log lớn |

## Lỗi thường gặp

❌ Access key trong code, biến môi trường commit lên git.
✅ IAM role. Key lộ thì vô hiệu và xoay ngay, xóa khỏi git history là chưa đủ.

❌ Database subnet public mở `0.0.0.0/0` vì "đã có mật khẩu".
✅ Subnet private, SG tham chiếu SG app.

❌ `"Action": "*", "Resource": "*"` cho Lambda.
✅ Liệt kê đúng action và ARN. Dùng Access Analyzer để thu hẹp từ lịch sử thật.

❌ Bật mã hóa rồi coi là đủ.
✅ Mã hóa không chặn được principal đã có quyền giải mã. Vẫn cần IAM và key policy.

## Exam focus

### Must know for exam

- Role cho workload, không access key.
- SG stateful, NACL stateless.
- WAF cho lớp 7, Shield cho DDoS, GuardDuty phát hiện đe dọa, Macie tìm PII, Inspector tìm lỗ hổng.
- KMS cho at rest, ACM và TLS cho in transit.
- Secrets Manager khi cần rotation.
- CloudTrail cho "ai làm gì", Config cho "cấu hình đổi thế nào".

### Important

- SCP không cấp quyền, không áp dụng cho management account.
- OAC cho S3 sau CloudFront.
- Endpoint policy, bucket policy với điều kiện `aws:SourceVpce`, `aws:PrincipalOrgID`.
- IMDSv2 cho EC2 để giảm rủi ro SSRF lấy credential.

### Nice to know

- RCP, declarative policies, VPC Encryption Controls.
- CloudHSM khi cần HSM riêng.

> Cần verify lại theo AWS official docs mới nhất: mặc định bảo mật thay đổi nhiều.

### Decision framework

1. Ai cần truy cập cái gì? Người, workload hay khách hàng?
2. Có cần public không? Không thì private.
3. Dữ liệu nhạy cảm: mã hóa, ai giữ key?
4. Cần chặn hay chỉ cần biết?
5. Một account bị chiếm thì thiệt hại tới đâu?

## Common traps

### Trap: GuardDuty chặn tấn công

GuardDuty tạo finding. Muốn chặn phải nối EventBridge với hành động xử lý.

### Trap: SG chặn một IP

SG không có deny.

### Trap: NACL chỉ mở inbound

Stateless nên phải mở cả chiều về (dải ephemeral port).

### Trap: subnet public là do tên gọi

Public khi route table có đường tới Internet Gateway. Instance còn cần public IP mới truy cập trực tiếp được.

## Mini scenario

**Tình huống:** Web sau ALB bị SQL injection và một số IP spam request.
**Đáp án đúng:** AWS WAF trên ALB (hoặc CloudFront) với managed rules và rate-based rule.
**Vì sao:** Đây là tấn công lớp 7, SG không đọc nội dung HTTP.

**Tình huống:** Lambda cần mật khẩu RDS, phải xoay 30 ngày, không sửa code mỗi lần.
**Đáp án đúng:** Secrets Manager với rotation, Lambda đọc lúc chạy bằng execution role.
**Vì sao:** Rotation có sẵn.

**Tình huống:** Yêu cầu mọi account trong tổ chức không được tắt CloudTrail, kể cả admin của account.
**Đáp án đúng:** SCP deny `cloudtrail:StopLogging` và `cloudtrail:DeleteTrail`.
**Vì sao:** IAM policy trong account thì admin account tự sửa được.

## Câu hỏi phỏng vấn

> [!question]- Authentication khác authorization?
> Authentication xác minh bạn là ai. Authorization quyết định bạn được làm gì. Cognito hoặc IdP lo bước đầu, IAM policy hoặc logic app lo bước sau.

> [!question]- Access key bị lộ trên GitHub, xử lý thế nào?
> Vô hiệu key ngay, tạo key mới hoặc chuyển sang role, thu hồi session tạm đã cấp, tra CloudTrail xem key làm gì, kiểm resource lạ ở mọi Region, rồi dọn history và thêm secret scanning.

> [!question]- Envelope encryption là gì?
> Dữ liệu mã hóa bằng data key, data key được mã hóa bằng KMS key và lưu cạnh dữ liệu. Dữ liệu lớn không phải gửi lên KMS, và đổi quyền trên KMS key là kiểm soát được việc giải mã.

> [!question]- Preventive và detective control khác nhau?
> Preventive chặn hành động trước khi xảy ra. Detective ghi nhận và báo sau đó. Cần cả hai vì không chặn được hết.

## Key takeaways

- Nhiều lớp độc lập, không dựa vào một biện pháp.
- Quyền tạm thời, tối thiểu.
- Private mặc định, mã hóa mặc định.
- Log tập trung, không sửa được từ workload.
- Biết service nào chặn, service nào chỉ phát hiện.

## Checklist tự ôn

- [ ] Tôi vẽ được các lớp bảo vệ của web 3 tầng.
- [ ] Tôi giải thích được SCP, permissions boundary, identity policy.
- [ ] Tôi phân biệt được GuardDuty, Inspector, Macie, Config, CloudTrail.
- [ ] Tôi biết cách mã hóa RDS đang chưa mã hóa.
- [ ] Tôi ép được TLS cho S3 bằng bucket policy.

## Tham khảo

- [Security Pillar](https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html)
- [Shared Responsibility Model](https://aws.amazon.com/compliance/shared-responsibility-model/)
- [IAM policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html)
- [S3 default SSE-C setting](https://docs.aws.amazon.com/AmazonS3/latest/userguide/default-s3-c-encryption-setting-faq.html)
- [Security Hub và Security Hub CSPM](https://docs.aws.amazon.com/securityhub/latest/userguide/what-are-securityhub-services.html)
- [CloudTrail concepts](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-concepts.html)

## Xem tiếp / Liên kết liên quan

- **Bài trước:** [05-cost-optimization.md](./05-cost-optimization.md) · **Bài sau:** [07-disaster-recovery.md](./07-disaster-recovery.md)
- [VPC](../02-core-services/06-vpc.md)
- [So sánh Secrets Manager và Parameter Store](../04-comparison-guides/06-secrets-manager-vs-parameter-store.md)
- [Cheatsheet security](../07-cheatsheets/03-security-cheatsheet.md)
