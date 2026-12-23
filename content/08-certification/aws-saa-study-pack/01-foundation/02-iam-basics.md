---
title: "IAM: danh tính, quyền và thông tin xác thực tạm thời"
status: done
---

# IAM: danh tính, quyền và thông tin xác thực tạm thời

> [!summary] Tóm tắt 30 giây
> - **IAM User** có credential dài hạn. **IAM Role** không có: ai được phép thì **assume** và nhận credential tạm thời từ **STS**.
> - Mặc định **mọi thứ bị từ chối**. Có Allow thì được, nhưng một **explicit Deny** luôn thắng.
> - Workload trên AWS dùng **Role**, con người đăng nhập qua **IAM Identity Center**. Hạn chế tối đa access key.
> - **SCP, RCP, permissions boundary** không cấp quyền, chỉ **giới hạn trần**.

## Mục lục

- [1. Bốn khối cơ bản](#1-bốn-khối-cơ-bản)
- [2. Đọc một policy](#2-đọc-một-policy)
- [3. Các loại policy](#3-các-loại-policy)
- [4. AWS đánh giá một request thế nào](#4-aws-đánh-giá-một-request-thế-nào)
- [5. Role và STS](#5-role-và-sts)
- [6. Cross-account](#6-cross-account)
- [7. Người dùng là con người](#7-người-dùng-là-con-người)
- [8. Least privilege trong thực tế](#8-least-privilege-trong-thực-tế)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Bốn khối cơ bản

| Khối | Là gì | Credential | Ghi chú |
|---|---|---|---|
| **User** | Danh tính cho một người hoặc ứng dụng | Password, tối đa 2 access key | Chỉ nên dùng khi không thể dùng role |
| **Group** | Tập user để gán policy chung | Không | Không phải principal, không assume được, không lồng nhau |
| **Role** | Danh tính để assume | Tạm thời, do STS cấp | Cho service, cross-account, federation |
| **Policy** | Tài liệu JSON mô tả quyền | Không | Gắn vào identity hoặc resource |

**Root user** là danh tính sở hữu account, toàn quyền và IAM policy không giới hạn được (SCP giới hạn được root của member account). Chỉ dùng cho vài việc bắt buộc.

> [!warning] Root user
> AWS hiện **bắt buộc MFA cho root user** ở mọi loại account (standalone, management, member). Không tạo access key cho root. Trong Organizations, bật **centralized root access** để xoá hẳn credential root của member account.

## 2. Đọc một policy

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadWriteOwnPrefix",
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::example-app-data/uploads/*"
    },
    {
      "Sid": "DenyNonTls",
      "Effect": "Deny",
      "Action": "s3:*",
      "Resource": [
        "arn:aws:s3:::example-app-data",
        "arn:aws:s3:::example-app-data/*"
      ],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}
```

- `Version` luôn là `2012-10-17` (phiên bản ngôn ngữ, không phải ngày sửa).
- `Action` cấp object (`s3:GetObject`) áp lên ARN object `bucket/*`. Action cấp bucket (`s3:ListBucket`) áp lên ARN bucket. Nhầm chỗ này là lỗi `AccessDenied` rất hay gặp.
- `Condition` thu hẹp: theo IP (`aws:SourceIp`), tổ chức (`aws:PrincipalOrgID`), MFA (`aws:MultiFactorAuthPresent`), tag (ABAC), VPC endpoint (`aws:SourceVpce`).

## 3. Các loại policy

| Loại | Gắn vào | Cấp quyền? | Dùng để |
|---|---|---|---|
| Identity-based | User, group, role | Có | Danh tính làm được gì |
| Resource-based | S3 bucket, SQS queue, KMS key, Lambda, secret… | Có, kèm `Principal` | Ai được dùng resource, kể cả account khác |
| Trust policy | Role (là resource-based) | Quy định **ai được assume** | Cross-account, service |
| Permissions boundary | User, role | Không, chỉ đặt trần | Cho dev tự tạo role mà không leo quyền |
| SCP (Organizations) | OU, account | Không, trần cho **principal** trong account | Guardrail: cấm Region, cấm tắt CloudTrail |
| RCP (Organizations) | OU, account | Không, trần cho **resource** trong account | Chặn principal ngoài tổ chức truy cập S3, KMS… |
| Session policy | Truyền khi assume role | Không, thu hẹp phiên | Cấp phiên nhỏ hơn role |

**AWS managed policy** tiện nhưng thường rộng. **Customer managed policy** dùng lại được và có version. **Inline policy** dính chặt một identity.

Quota đáng biết: managed policy tối đa **6.144 ký tự**, mặc định **10 managed policy** mỗi user và **20** mỗi role (xin tăng được).

## 4. AWS đánh giá một request thế nào

```mermaid
flowchart TD
    A["Request"] --> B{"Có explicit Deny<br/>ở bất kỳ policy nào?"}
    B -->|Có| X["DENY"]
    B -->|Không| C{"SCP và RCP<br/>có cho phép?"}
    C -->|Không| X
    C -->|Có| D{"Identity-based hoặc<br/>resource-based có Allow?"}
    D -->|Không| X
    D -->|Có| E{"Permissions boundary và<br/>session policy có cho phép?"}
    E -->|Không| X
    E -->|Có| Y["ALLOW"]
```

Sơ đồ đã giản lược. Hai quy tắc đáng nhớ:

- **Cùng account**: identity-based **hoặc** resource-based cho phép là đủ (hợp).
- **Cross-account**: **cả hai phía** phải cho phép. Ngoại lệ đáng chú ý: **KMS key policy** phải cho phép thì IAM policy mới có tác dụng, ngay trong cùng account.

## 5. Role và STS

```mermaid
sequenceDiagram
    participant App as Ứng dụng trên EC2
    participant IMDS as Instance Metadata Service
    participant STS as AWS STS
    participant S3 as Amazon S3
    App->>IMDS: PUT xin token IMDSv2
    IMDS-->>App: token
    App->>IMDS: GET credential của role
    Note over IMDS,STS: EC2 đã assume role giúp instance
    IMDS-->>App: AccessKeyId, SecretAccessKey, SessionToken, hạn dùng
    App->>S3: Request ký bằng SigV4
    S3-->>App: Kết quả
```

SDK tự làm toàn bộ và tự làm mới trước khi hết hạn. Code **không** chứa key:

```js
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";

// Không truyền credentials: SDK tự tìm role của EC2, ECS task hoặc Lambda
const s3 = new S3Client({ region: "ap-southeast-1" });
const res = await s3.send(new GetObjectCommand({ Bucket: "example-app-data", Key: "uploads/a.txt" }));
console.log(await res.Body.transformToString()); // nội dung file
```

| Nơi chạy | Cách gắn role |
|---|---|
| EC2 | Instance profile |
| Lambda | Execution role |
| ECS | **Task role** (quyền của code), khác **task execution role** (kéo image, ghi log) |
| EKS | EKS Pod Identity, hoặc IRSA |
| Server ngoài AWS | IAM Roles Anywhere (chứng chỉ X.509) |
| CI như GitHub Actions | OIDC federation, không lưu access key trong secret |

Thời hạn phiên: assume role mặc định **1 giờ**, cấu hình được tới **12 giờ**. Khi **role chaining** (role assume role) tối đa 1 giờ.

## 6. Cross-account

Account B muốn đọc dữ liệu ở account A: tạo role trong A.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "AWS": "arn:aws:iam::111122223333:role/reporting-job" },
    "Action": "sts:AssumeRole"
  }]
}
```

Đó là **trust policy** (số account là ví dụ). Phía B, role `reporting-job` cần quyền `sts:AssumeRole` trên role của A.

Với **bên thứ ba** (SaaS), thêm điều kiện `sts:ExternalId` để chống **confused deputy**: kẻ khác nhờ SaaS assume role của bạn hộ họ. Với AWS service gọi vào resource của bạn, dùng `aws:SourceArn`, `aws:SourceAccount`.

So với resource-based policy: assume role thì **bỏ quyền cũ** trong phiên đó. Dùng resource-based policy thì principal **giữ quyền cũ** và có thêm quyền trên resource, tiện khi cần đọc ở A và ghi ở B cùng lúc.

## 7. Người dùng là con người

| Cách | Khi nào |
|---|---|
| **IAM Identity Center** (tên cũ AWS SSO) | Khuyến nghị cho nhân viên, nhiều account, nối được IdP ngoài (Okta, Entra ID), gán permission set |
| SAML hoặc OIDC federation thẳng vào IAM | Một vài account, IdP sẵn có |
| **Amazon Cognito** | Người dùng cuối của ứng dụng web, mobile. Không phải để quản trị AWS |
| IAM User + MFA | Trường hợp đặc biệt không federation được |

Từ máy dev: `aws sso login` (Identity Center) hoặc `aws login` cấp credential tạm, không cần access key lưu trong file.

MFA: passkey hoặc FIDO security key, TOTP app, hardware token. Một user đăng ký được tối đa 8 thiết bị. SMS MFA không còn được hỗ trợ cho IAM.

## 8. Least privilege trong thực tế

1. Bắt đầu hẹp, mở dần theo lỗi `AccessDenied` thật.
2. **IAM Access Analyzer**: tìm resource bị chia sẻ ra ngoài, sinh policy từ CloudTrail, kiểm tra policy, chỉ ra quyền không dùng.
3. **Last accessed information** và **credential report** để dọn user, key cũ.
4. Dùng condition và tag (**ABAC**) thay vì sinh thêm hàng trăm policy.

Danh sách dịch vụ bảo mật khác: [Security & Identity](../02-core-services/17-security-identity-services.md).

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Nhúng access key vào code, AMI, biến môi trường | Gắn role |
| `"Action": "*", "Resource": "*"` cho tiện | Liệt kê action và ARN cụ thể |
| Nghĩ SCP cấp quyền | SCP chỉ giới hạn, vẫn cần IAM Allow |
| Chia sẻ một IAM user cho cả nhóm | Mỗi người một danh tính qua Identity Center |
| Nhầm authentication với authorization | Authentication: bạn là ai. Authorization: bạn được làm gì |
| `PassRole` cấp rộng | `iam:PassRole` giới hạn ARN role, nếu không user có thể gắn role mạnh cho EC2 để leo quyền |

## 10. Câu hỏi phỏng vấn

> [!question]- Role khác user ở điểm nào?
> User có credential dài hạn gắn với một danh tính. Role không có credential riêng, được assume và trả về credential tạm thời có hạn.

> [!question]- Identity policy Allow `s3:*` nhưng bucket policy Deny thì sao?
> Bị từ chối. Explicit Deny luôn thắng.

> [!question]- SCP Allow `ec2:*` nhưng user không có identity policy thì tạo được EC2 không?
> Không. SCP chỉ đặt trần, chưa cấp quyền.

> [!question]- Dùng permissions boundary khi nào?
> Khi uỷ quyền cho người khác tạo role/user: bắt buộc mọi role họ tạo phải gắn boundary, nên không thể vượt quyền cho phép.

> [!question]- Confused deputy là gì?
> Một bên có quyền (deputy) bị lừa dùng quyền đó thay cho kẻ không có quyền. Chống bằng `ExternalId`, `aws:SourceArn`, `aws:SourceAccount`.

## Tham khảo

- [IAM best practices](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html)
- [Policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html)
- [IAM and STS quotas](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_iam-quotas.html)
- [Root user best practices](https://docs.aws.amazon.com/IAM/latest/UserGuide/root-user-best-practices.html)

---

[← Global Infrastructure](./01-global-infrastructure.md) | [Networking cơ bản →](./03-networking-basics.md)
