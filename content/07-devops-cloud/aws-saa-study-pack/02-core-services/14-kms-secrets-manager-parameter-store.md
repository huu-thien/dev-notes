---
title: "KMS, Secrets Manager và Parameter Store"
status: done
---

# KMS, Secrets Manager và Parameter Store

> [!summary] Tóm tắt 30 giây
> - **KMS** quản lý **khoá mã hoá**, không phải kho chứa password.
> - **Secrets Manager** lưu secret và **xoay vòng tự động**.
> - **Parameter Store** lưu cấu hình và secret đơn giản (`SecureString`), tầng standard miễn phí, không có rotation sẵn.
> - Dữ liệu lớn được mã hoá bằng **envelope encryption**: data key mã hoá dữ liệu, KMS key mã hoá data key.
> - Dùng KMS key chéo account cần **cả key policy và IAM policy**, và phải là customer managed key.

## Mục lục

- [1. Các loại KMS key](#1-các-loại-kms-key)
- [2. Envelope encryption](#2-envelope-encryption)
- [3. Quyền trên KMS key](#3-quyền-trên-kms-key)
- [4. Secrets Manager](#4-secrets-manager)
- [5. Parameter Store](#5-parameter-store)
- [6. So sánh và chọn](#6-so-sánh-và-chọn)
- [7. Tình huống thiết kế](#7-tình-huống-thiết-kế)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Các loại KMS key

| Loại | Ai quản lý | Phí | Sửa key policy | Rotation |
|---|---|---|---|---|
| AWS owned | AWS, dùng chung, không thấy trong account | 0 | Không | AWS lo |
| AWS managed (`aws/s3`, `aws/ebs`) | AWS, thấy trong account | 0 phí lưu, có phí request | Không | hằng năm |
| Customer managed | Bạn | 1 USD/tháng/key, cộng request | Có | tuỳ chọn |

- **Symmetric** (mặc định, AES-256), **asymmetric** (ký hoặc mã hoá, public key tải ra được), **HMAC**.
- Automatic rotation: chu kỳ **90 đến 2560 ngày**, mặc định 365, chỉ cho symmetric key do KMS sinh. Có **on-demand rotation** (tối đa 25 lần mỗi key). Key ID, ARN giữ nguyên, khoá cũ vẫn giải mã được dữ liệu cũ, **không** mã hoá lại dữ liệu.
- **Multi-Region key**: bản sao cùng key material ở region khác, giải mã không cần gọi chéo region (DR, DynamoDB global table).
- **Xoá key**: chờ 7 đến 30 ngày (mặc định 30). Xoá rồi là mất dữ liệu. Có thể **disable** trước để thử.
- Key material: KMS sinh, **import** của bạn, hoặc **custom key store** (CloudHSM, hoặc external key store ngoài AWS).

## 2. Envelope encryption

KMS `Encrypt` chỉ nhận tối đa **4 KB**. Dữ liệu lớn đi theo đường này:

```mermaid
sequenceDiagram
    participant A as Ứng dụng
    participant K as KMS
    participant S as Kho dữ liệu
    A->>K: GenerateDataKey
    K-->>A: Data key dạng plaintext và dạng đã mã hoá
    A->>A: Mã hoá dữ liệu bằng plaintext key rồi xoá key khỏi RAM
    A->>S: Lưu ciphertext kèm encrypted data key
    Note over A,S: Khi đọc
    A->>K: Decrypt encrypted data key
    K-->>A: Plaintext data key
```

S3, EBS, RDS làm đúng quy trình này. **S3 Bucket Keys** giảm mạnh số request KMS (và chi phí) cho SSE-KMS. KMS có request quota theo region: workload gọi quá nhiều sẽ bị throttle.

**Encryption context** là cặp key-value không bí mật được ràng buộc vào ciphertext, phải đưa đúng khi giải mã và hiện trong CloudTrail.

## 3. Quyền trên KMS key

Key policy là bắt buộc. IAM policy chỉ có tác dụng nếu key policy cho phép account dùng IAM. **Grant** cấp quyền tạm, thường do AWS service tạo.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Sid": "EnableIAM", "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::111111111111:root" },
      "Action": "kms:*", "Resource": "*" },
    { "Sid": "AllowAnalyticsDecrypt", "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::222222222222:role/analytics" },
      "Action": ["kms:Decrypt", "kms:DescribeKey"], "Resource": "*" }
  ]
}
```

Role ở account 222222222222 vẫn cần IAM policy cho phép các action đó trên ARN của key.

> [!tip] Snapshot mã hoá chia sẻ chéo account
> Snapshot EBS/RDS mã hoá bằng AWS managed key **không chia sẻ được**. Copy snapshot sang customer managed key, cấp quyền key cho account đích, rồi chia sẻ.

## 4. Secrets Manager

- Giá trị tối đa **64 KB** (65.536 byte), mã hoá bằng KMS, có version và staging label (`AWSCURRENT`, `AWSPREVIOUS`).
- Phí khoảng 0,40 USD mỗi secret mỗi tháng và 0,05 USD mỗi 10.000 API call.
- Rotation theo lịch, dày nhất **mỗi 4 giờ**. **Managed rotation** cho master password của RDS, Aurora (không cần Lambda). Loại khác dùng Lambda rotation.
- **Replicate** secret sang region khác cho DR. Resource policy để chia sẻ chéo account (cần customer managed key).
- Xoá có recovery window 7 đến 30 ngày.

```js
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

const client = new SecretsManagerClient({});
let cache;

export async function getDbSecret() {
  if (cache && cache.expires > Date.now()) return cache.value;
  const res = await client.send(new GetSecretValueCommand({ SecretId: 'prod/app/db' }));
  cache = { value: JSON.parse(res.SecretString), expires: Date.now() + 5 * 60_000 };
  return cache.value; // khi lỗi xác thực: xoá cache và đọc lại
}
```

Cache là bắt buộc trong thực tế (tiền và throttle). Có sẵn caching library và Lambda extension.

## 5. Parameter Store

Thuộc Systems Manager. Kiểu: `String`, `StringList`, `SecureString` (mã hoá KMS). Đặt tên theo đường dẫn để phân quyền IAM và đọc theo nhóm:

```bash
aws ssm put-parameter --name /prod/api/db-host --type String --value db.internal.example
aws ssm get-parameters-by-path --path /prod/api --recursive --with-decryption
```

| | Standard | Advanced |
|---|---|---|
| Số parameter | 10.000 | 100.000 |
| Kích thước | 4 KB | 8 KB |
| Parameter policy (hết hạn, nhắc đổi) | Không | Có |
| Phí lưu | 0 | khoảng 0,05 USD/tháng |

Throughput mặc định 40 request/giây (chung cho các lệnh get), bật higher throughput (tính phí) được tới 10.000 với `GetParameter`. CloudFormation, ECS, Lambda tham chiếu trực tiếp parameter. AWS cũng công bố public parameter, ví dụ AMI mới nhất.

## 6. So sánh và chọn

| Tiêu chí | KMS | Secrets Manager | Parameter Store |
|---|---|---|---|
| Lưu gì | khoá | secret | cấu hình, secret đơn giản |
| Rotation sẵn | xoay key material | có | không |
| Chia sẻ chéo account | key policy | resource policy | advanced parameter qua RAM |
| Replicate region | multi-Region key | có | không tự động |
| Chi phí | theo key và request | theo secret và request | rẻ nhất |

```mermaid
flowchart TD
    Q{Cần lưu gì?} -->|Khoá mã hoá| K[KMS]
    Q -->|Giá trị bí mật| R{Cần tự đổi định kỳ hoặc replicate?}
    R -->|Có| SM[Secrets Manager]
    R -->|Không, ưu tiên rẻ| PS[Parameter Store SecureString]
    Q -->|Cấu hình thường| P2[Parameter Store String]
```

Cần HSM riêng, tự quản khoá: [CloudHSM](./17-security-identity-services.md). Xem thêm [Secrets Manager vs Parameter Store](../04-comparison-guides/06-secrets-manager-vs-parameter-store.md).

## 7. Tình huống thiết kế

### Lambda kết nối RDS không chứa password

1. Bật managed master user password của RDS: secret được tạo và tự xoay trong Secrets Manager.
2. Role của Lambda chỉ có `secretsmanager:GetSecretValue` trên đúng ARN và `kms:Decrypt` trên key.
3. Nhiều kết nối ngắn thì đặt **RDS Proxy** ở giữa, proxy đọc secret, Lambda dùng IAM authentication.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "secretsmanager:GetSecretValue",
      "Resource": "arn:aws:secretsmanager:ap-southeast-1:123456789012:secret:prod/db-*" },
    { "Effect": "Allow", "Action": "kms:Decrypt",
      "Resource": "arn:aws:kms:ap-southeast-1:123456789012:key/11111111-2222-3333-4444-555555555555",
      "Condition": { "StringEquals": {
        "kms:ViaService": "secretsmanager.ap-southeast-1.amazonaws.com" } } }
  ]
}
```

### S3 dùng chung giữa account production và analytics

Bucket ở production mã hoá SSE-KMS bằng customer managed key. Cần đủ ba lớp: bucket policy cho role analytics đọc, **key policy** cho role đó `kms:Decrypt`, và IAM policy ở account analytics cho cả hai. Thiếu một lớp là `AccessDenied`.

### Tạo key và bật rotation

```bash
aws kms create-key --description "app data key"
aws kms create-alias --alias-name alias/app-data --target-key-id 11111111-2222-3333-4444-555555555555
aws kms enable-key-rotation --key-id alias/app-data --rotation-period-in-days 180
```

Lệnh `enable-key-rotation` nhận key ID hoặc ARN, không nhận alias: thay `alias/app-data` bằng key ID khi chạy.

## 8. Lỗi thường gặp

- ❌ Hardcode password trong code, AMI, biến môi trường commit vào git. ✅ Đọc từ Secrets Manager bằng IAM role.
- ❌ Tự gọi `kms:Encrypt` rồi lưu chuỗi mã hoá trong file cấu hình như một "kho secret". ✅ Dùng Secrets Manager hoặc SecureString.
- ❌ Cấp `kms:*` trên `*`. ✅ Giới hạn principal, action, `kms:ViaService`.
- ❌ Gọi `GetSecretValue` mỗi request. ✅ Cache.
- ❌ Lên lịch xoá key để "dọn dẹp" khi chưa biết còn dữ liệu nào dùng. ✅ Disable trước, theo dõi CloudTrail.
- ❌ Nghĩ bật rotation KMS là dữ liệu cũ được mã hoá lại. ✅ Không, cần re-encrypt nếu muốn.

## 9. Câu hỏi phỏng vấn

> [!question]- Envelope encryption giải quyết gì?
> Tránh gửi dữ liệu lớn tới KMS (giới hạn 4 KB, độ trễ, chi phí). Key chính không rời HSM. Thu hồi quyền dùng KMS key là chặn được việc giải data key.

> [!question]- Đổi password database mà không downtime thế nào?
> Rotation kiểu **alternating users**: hai user DB luân phiên, `AWSCURRENT` trỏ sang user mới sau khi test, kết nối cũ vẫn chạy. Ứng dụng đọc lại secret khi lỗi xác thực. RDS Proxy cũng giúp ẩn việc đổi.

> [!question]- Có `AdministratorAccess` mà vẫn bị `AccessDenied` khi decrypt?
> Key policy không cho phép account hoặc principal, SCP/RCP chặn, hoặc key đang disabled hay chờ xoá.

## Tham khảo

- [Rotate AWS KMS keys](https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys.html)
- [Key policies](https://docs.aws.amazon.com/kms/latest/developerguide/key-policies.html)
- [Secrets Manager quotas](https://docs.aws.amazon.com/secretsmanager/latest/userguide/reference_limits.html)
- [Systems Manager quotas](https://docs.aws.amazon.com/general/latest/gr/ssm.html)

---

← [13. CloudWatch, CloudTrail, Config](./13-cloudwatch-cloudtrail-config.md) · [15. ECS, EKS, Fargate](./15-ecs-eks-fargate.md) →
