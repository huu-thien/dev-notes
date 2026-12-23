---
title: "Security Architecture: giả sử một lớp đã thủng"
status: done
---

# Security Architecture: giả sử một lớp đã thủng

> [!summary]
> Thiết kế bảo mật tốt bắt đầu từ câu hỏi "nếu kẻ tấn công đã vào được đây thì đi tiếp được tới đâu". Mỗi lớp (danh tính, mạng, ứng dụng, dữ liệu, giám sát) phải đứng được khi lớp trước nó đã mất. Trên cloud, danh tính là lớp quan trọng nhất, vì có credential đúng thì không cần phá tường nào.

## Mục lục

- [Theo chân một vụ tấn công](#theo-chân-một-vụ-tấn-công)
- [Trách nhiệm chia thế nào](#trách-nhiệm-chia-thế-nào)
- [Các lớp](#các-lớp)
- [Khi sự cố đã xảy ra](#khi-sự-cố-đã-xảy-ra)
- [Cái giá](#cái-giá)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Theo chân một vụ tấn công

Ứng dụng có tính năng nhập ảnh từ URL. Kẻ tấn công đưa vào URL của metadata service, server tải về và trả lại nội dung. Đây là SSRF. Xem mỗi biện pháp chặn ở đâu:

| Bước của kẻ tấn công | Thứ chặn được |
|---|---|
| Gửi URL `http://169.254.169.254/...` | Kiểm tra URL trong app, WAF |
| Đọc credential của role từ metadata | **IMDSv2** bắt buộc: cần `PUT` lấy token trước, SSRF thường không làm được |
| Dùng credential từ máy ở nhà | GuardDuty báo, điều kiện giới hạn theo VPC từ chối |
| `s3:ListAllMyBuckets`, tải mọi bucket | Role chỉ có quyền trên một prefix |
| Đọc file khách hàng | Key KMS riêng mà role này không có quyền |
| Tạo IAM user để quay lại sau | Role không có quyền IAM, SCP cấm |
| Tắt CloudTrail xoá dấu vết | SCP cấm, log nằm ở account khác |

Một cấu hình sai không đủ gây thảm hoạ, phải có nhiều cái sai cùng lúc. Ngược lại, nếu role có `s3:*` trên `*` thì hầu hết các hàng phía dưới biến mất.

## Trách nhiệm chia thế nào

| Loại | AWS lo | Bạn lo |
|---|---|---|
| IaaS (EC2) | Phần cứng, mạng vật lý, hypervisor | Vá OS, firewall, app, dữ liệu, IAM |
| Managed (RDS) | Thêm OS và vá engine | Cấu hình truy cập, mã hóa, user database, bảo trì theo lịch |
| Serverless (Lambda, S3, DynamoDB) | Thêm runtime và hạ tầng | Code, dependency, quyền, dữ liệu |

Quyền truy cập và phân loại dữ liệu **luôn** là việc của bạn.

## Các lớp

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

### Danh tính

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

Ưu tiên theo thứ tự hiệu quả: bỏ access key dài hạn, bắt MFA, thu hẹp quyền của các role *đối mặt với Internet*, rồi mới tới phần còn lại. Quyền nguy hiểm nhất thường không phải `s3:*` mà là những quyền cho phép tự nâng quyền: `iam:PassRole` trên `*`, `iam:CreatePolicyVersion`, `lambda:UpdateFunctionCode` trên function có role mạnh.

### Mạng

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

Hay bị quên nhất là chiều **đi ra**. Máy app chỉ cần gọi vài đích, nhưng outbound thường mở cho cả thế giới, nên mã độc tải thêm công cụ và gửi dữ liệu đi thoải mái. Giới hạn bằng VPC endpoint kèm endpoint policy, Network Firewall hoặc DNS Firewall theo tên miền.

### Edge

| Service | Chống | Gắn vào |
|---|---|---|
| AWS WAF | SQL injection, XSS, bot, rate limit theo IP | CloudFront, ALB, API Gateway REST, AppSync, Cognito user pool |
| Shield Standard | DDoS lớp 3 và 4 | Tự động, không phí thêm |
| Shield Advanced | DDoS nâng cao, hỗ trợ đội ứng cứu, bảo vệ chi phí | Đăng ký trả phí |

WAF không gắn vào NLB. Với S3 origin, dùng **Origin Access Control (OAC)** để bucket chỉ cho CloudFront đọc (OAI là cơ chế cũ). CloudFront **VPC origins** cho phép ALB hoặc EC2 ở subnet private làm origin.

### Dữ liệu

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

Biện pháp rẻ nhất cho dữ liệu nhạy cảm là không giữ nó. Không lưu số thẻ thì không thể làm lộ số thẻ. Kế tiếp là dữ liệu thật không được sang môi trường dev, nơi quyền lỏng hơn nhiều.

### Bí mật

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

### Phát hiện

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

Chọn vài tín hiệu gần như luôn là chuyện nghiêm trọng và gọi người ngay: đăng nhập root, tạo access key mới, tắt CloudTrail, sửa key policy, bucket chuyển sang public. Còn hàng trăm cảnh báo mức thấp gom lại xem hằng tuần. Báo hết mọi thứ thì cũng như không báo gì.

### Nhiều account

Tách account theo môi trường và team bằng **AWS Organizations**; **Control Tower** dựng landing zone. Gửi log về account riêng mà workload không sửa được. SCP ví dụ: cấm tắt CloudTrail, cấm Region không dùng.

## Khi sự cố đã xảy ra

Access key bị đưa lên GitHub. Bot quét GitHub liên tục, nên coi như nó đã bị dùng trong vòng vài phút.

1. Vô hiệu hoá key (chưa xoá, để còn tra).
2. Tra CloudTrail theo key đó, ở **mọi Region**: tạo gì, đọc gì.
3. Tìm đường quay lại: user, role, key, function, trust policy mới.
4. Xoá thứ kẻ tấn công tạo, thay mọi bí mật mà key đó đọc được.
5. Sửa gốc: bỏ key dài hạn, bật quét bí mật trước khi commit.

Quy trình này phải viết ra và tập trước. Lúc 2 giờ sáng không ai nhớ được bước 3.

## Cái giá

| Yếu tố | Đánh đổi |
|---|---|
| Least privilege chặt | An toàn hơn, tốn công duy trì |
| Customer managed KMS key | Kiểm soát hơn, thêm phí và quota API |
| Nhiều lớp kiểm tra | Thêm latency và chi phí |
| Data event logging | Điều tra tốt hơn, log lớn |

Bảo mật gây khó chịu quá mức sẽ bị đi vòng. Đường an toàn phải là đường dễ nhất: template có sẵn mã hoá và role tối thiểu, xin quyền tạm trong vài phút thay vì vài ngày.

## Tình huống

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

## Tham khảo

- [Security Pillar](https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html)
- [Shared Responsibility Model](https://aws.amazon.com/compliance/shared-responsibility-model/)
- [IAM policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html)
- [S3 default SSE-C setting](https://docs.aws.amazon.com/AmazonS3/latest/userguide/default-s3-c-encryption-setting-faq.html)
- [Security Hub và Security Hub CSPM](https://docs.aws.amazon.com/securityhub/latest/userguide/what-are-securityhub-services.html)
- [CloudTrail concepts](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-concepts.html)
