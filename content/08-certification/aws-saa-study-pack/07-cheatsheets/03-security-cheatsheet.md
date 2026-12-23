---
title: "Security Cheatsheet"
status: done
---

# Security Cheatsheet

IAM, mạng, mã hoá, phát hiện. Domain Secure chiếm 30% điểm SAA-C03.

> [!summary] Tóm tắt 30 giây
> - AWS lo **security of the cloud**, bạn lo **security in the cloud**.
> - Explicit **Deny** luôn thắng. Không có Allow thì bị từ chối.
> - Dùng **role** thay access key. **SG** stateful, **NACL** stateless.
> - Mã hoá at rest bằng KMS, in transit bằng TLS.

## Mục lục

- [Shared Responsibility](#shared-responsibility)
- [IAM policy](#iam-policy)
- [Security Group và NACL](#security-group-và-nacl)
- [Mã hoá](#mã-hoá)
- [S3 bảo vệ dữ liệu](#s3-bảo-vệ-dữ-liệu)
- [Bảo vệ biên và phát hiện](#bảo-vệ-biên-và-phát-hiện)
- [Truy cập an toàn](#truy-cập-an-toàn)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Shared Responsibility

| Dịch vụ | AWS lo | Bạn lo |
|---|---|---|
| EC2 | Phần cứng, hypervisor | OS, patch, app, SG, dữ liệu |
| RDS | Thêm OS, patch engine theo maintenance | Quyền, mạng, mã hoá, dữ liệu, chọn version |
| Lambda, S3, DynamoDB | Gần toàn bộ hạ tầng và runtime nền | IAM, cấu hình, code, dữ liệu |

## IAM policy

| Loại | Gắn vào | Vai trò |
|---|---|---|
| Identity-based | User, group, role | Cấp quyền |
| Resource-based | S3, SQS, KMS key... | Cấp quyền, hỗ trợ cross-account |
| SCP | OU, account | Trần quyền tối đa của principal, không cấp quyền |
| RCP | OU, account | Trần quyền trên resource |
| Permissions boundary | User, role | Trần quyền của một identity |
| Session policy | Lúc assume role | Thu hẹp session |

```mermaid
flowchart TD
  a{"Có explicit Deny?"} -->|"Có"| d["Từ chối"]
  a -->|"Không"| b{"SCP, RCP, boundary, session policy có cho phép?"}
  b -->|"Không"| d
  b -->|"Có"| c{"Identity hoặc resource policy có Allow?"}
  c -->|"Không"| d
  c -->|"Có"| ok["Cho phép"]
```

Sơ đồ đã đơn giản hoá. Cross-account cần Allow ở **cả hai phía**. SCP không áp dụng cho management account.

Ví dụ buộc dùng TLS với S3:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": [
        "arn:aws:s3:::example-bucket",
        "arn:aws:s3:::example-bucket/*"
      ],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}
```

Xem [IAM basics](../01-foundation/02-iam-basics.md).

## Security Group và NACL

| Tiêu chí | Security Group | NACL |
|---|---|---|
| Cấp | ENI | Subnet |
| Trạng thái | Stateful | Stateless |
| Rule | Chỉ allow | Allow và deny |
| Đánh giá | Gộp mọi rule | Theo số thứ tự, khớp đầu tiên thắng |
| Nguồn là SG khác | Được | Không (chỉ CIDR) |

NACL phải mở chiều về cho **ephemeral port** (ví dụ 1024 tới 65535). Chặn một IP cụ thể: NACL hoặc WAF, không phải SG.

## Mã hoá

| Nơi | Cách |
|---|---|
| S3 | SSE-S3 (mặc định), SSE-KMS, DSSE-KMS, client-side. SSE-C bị chặn mặc định trên bucket mới từ 04/2026 |
| EBS | Bật encryption by default theo Region |
| RDS, Aurora | Chọn lúc tạo; đổi sau qua snapshot copy |
| DynamoDB | Luôn mã hoá at rest |
| Đường truyền | TLS (ACM), VPN IPsec, MACsec |

| KMS key | Kiểm soát |
|---|---|
| AWS owned | Không thấy trong account |
| AWS managed (`aws/s3`) | Thấy, không sửa policy, rotate hằng năm |
| Customer managed | Toàn quyền policy, rotation 90 tới 2.560 ngày, chia sẻ cross-account |

- Multi-Region key: cùng key material ở nhiều Region.
- Xoá key phải chờ 7 tới 30 ngày, mất key là mất dữ liệu.

## S3 bảo vệ dữ liệu

| Tính năng | Tác dụng |
|---|---|
| Block Public Access | Chặn public dù policy, ACL sai |
| Versioning, MFA Delete | Chống ghi đè, xoá nhầm |
| Object Lock | WORM. Governance: người có quyền bỏ qua được. Compliance: không ai, kể cả root |
| Access Points | Policy riêng cho từng ứng dụng |
| Presigned URL | Cấp quyền tạm cho một object |

## Bảo vệ biên và phát hiện

| Service | Làm gì |
|---|---|
| WAF | Lọc HTTP: SQLi, XSS, rate limit, geo |
| Shield Standard, Advanced | Chống DDoS |
| Network Firewall | Lọc traffic cấp VPC, domain filtering |
| Firewall Manager | Áp rule tập trung nhiều account |
| GuardDuty | Phát hiện mối đe doạ từ log, hành vi |
| Inspector | Quét lỗ hổng EC2, image ECR, Lambda |
| Macie | Tìm dữ liệu nhạy cảm trong S3 |
| Security Hub | Tổng hợp finding, kiểm tra chuẩn (Security Hub CSPM) |
| Detective | Điều tra nguyên nhân |
| CloudTrail, Config | Audit API, tuân thủ cấu hình |

## Truy cập an toàn

| Cần | Dùng | Không dùng |
|---|---|---|
| Vào EC2 để quản trị | Session Manager, EC2 Instance Connect Endpoint | Bastion mở port 22 cho mọi IP |
| Nhân viên vào nhiều account | IAM Identity Center | IAM user mỗi account |
| User của web, mobile | Cognito | IAM user |
| CI ngoài AWS | OIDC federation, IAM Roles Anywhere | Access key dài hạn |

## Lỗi thường gặp

- ❌ `"Action": "*"`, `"Resource": "*"` cho ứng dụng. ✅ Least privilege, dùng IAM Access Analyzer.
- ❌ Dùng root hằng ngày. ✅ Bật MFA cho root, không tạo access key cho root.
- ❌ Nghĩ SCP cấp quyền. ✅ SCP chỉ giới hạn.
- ❌ Chia sẻ snapshot mã hoá bằng AWS managed key. ✅ Dùng customer managed key.

## Câu hỏi phỏng vấn

> [!question]- Role khác user thế nào?
> Role không có credential dài hạn, được assume và nhận credential tạm qua STS.

> [!question]- Confused deputy là gì?
> Bên thứ ba bị lợi dụng để truy cập tài nguyên của bạn. Chống bằng điều kiện `sts:ExternalId`, hoặc `aws:SourceArn`, `aws:SourceAccount` cho AWS service.

> [!question]- Defense in depth gồm những lớp nào?
> Edge (WAF, Shield), mạng (subnet, SG, NACL), identity (IAM), dữ liệu (KMS), phát hiện (CloudTrail, GuardDuty, Config).

## Tham khảo

- [Policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html)
- [KMS rotation](https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys.html)
- [S3 SSE-C default](https://docs.aws.amazon.com/AmazonS3/latest/userguide/default-s3-c-encryption-setting-faq.html)
- [Shared Responsibility Model](https://aws.amazon.com/compliance/shared-responsibility-model/)

← [Architecture Cheatsheet](./02-architecture-cheatsheet.md) · [Storage Cheatsheet](./04-storage-cheatsheet.md) →
