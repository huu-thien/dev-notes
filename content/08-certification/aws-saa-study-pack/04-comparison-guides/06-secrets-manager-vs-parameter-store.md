---
title: "Secrets Manager vs Parameter Store (và KMS, AppConfig)"
status: done
---

# Secrets Manager vs Parameter Store

Đọc sau [KMS, Secrets Manager, Parameter Store](../02-core-services/14-kms-secrets-manager-parameter-store.md).

> [!summary] Tóm tắt 30 giây
> - **Secrets Manager**: lưu secret, **rotation có sẵn**, nhân bản sang Region khác, cross-account. Trả phí theo secret.
> - **Parameter Store**: lưu cấu hình và `SecureString`, tier standard không tính phí lưu trữ, **không tự rotate**.
> - **KMS** quản lý khoá mã hoá, không phải nơi chứa secret của ứng dụng.
> - Tín hiệu "automatic rotation" → Secrets Manager. "Cost-effective, không cần rotation" → Parameter Store.

## Mục lục

- [Bảng so sánh nhanh](#bảng-so-sánh-nhanh)
- [Parameter Store chi tiết](#parameter-store-chi-tiết)
- [Secrets Manager chi tiết](#secrets-manager-chi-tiết)
- [Những thứ hay bị nhầm](#những-thứ-hay-bị-nhầm)
- [Khi nào chọn cái nào](#khi-nào-chọn-cái-nào)
- [Ví dụ hoàn chỉnh](#ví-dụ-hoàn-chỉnh)
- [Đọc secret từ code](#đọc-secret-từ-code)
- [Must know for exam](#must-know-for-exam)
- [Common traps](#common-traps)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Mini scenario](#mini-scenario)
- [Key takeaways](#key-takeaways)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)
- [Xem tiếp / Liên kết liên quan](#xem-tiếp--liên-kết-liên-quan)

## Bảng so sánh nhanh

| Tiêu chí | Secrets Manager | Parameter Store |
|---|---|---|
| Rotation | Có sẵn | Không (chỉ có thể tự dựng) |
| Kích thước giá trị | 64 KB | Standard 4 KB, advanced 8 KB |
| Mã hoá | Luôn mã hoá bằng KMS | Chỉ `SecureString` mã hoá bằng KMS |
| Cross-account | Resource policy | Chỉ advanced parameter (chia sẻ qua AWS RAM) |
| Nhân bản đa Region | Có (replica secret) | Không có sẵn |
| Phí | Theo secret mỗi tháng và theo API call | Standard không phí lưu, advanced có phí |

Giá ví dụ trên trang pricing: 0,40 USD mỗi secret mỗi tháng và 0,05 USD mỗi 10.000 API call. Giá có thể khác theo Region, kiểm tra trước khi tính.

## Parameter Store chi tiết

| | Standard | Advanced |
|---|---|---|
| Số parameter mỗi account mỗi Region | 10.000 | 100.000 |
| Parameter policy (hết hạn, nhắc đổi) | Không | Có |
| Chuyển đổi | Nâng lên advanced được | Không hạ xuống standard được |

- Đặt tên phân cấp: `/shop/prod/db/host`. Lấy cả nhánh bằng `GetParametersByPath` và cấp IAM theo prefix.
- Mỗi lần ghi tạo **version** mới.
- Kiểu: `String`, `StringList`, `SecureString`.
- Đọc secret của Secrets Manager qua Parameter Store bằng tên `/aws/reference/secretsmanager/<tên-secret>`.

## Secrets Manager chi tiết

Ba kiểu rotation:

| Kiểu | Ai làm | Dùng cho |
|---|---|---|
| **Managed rotation** | Service sở hữu secret, không cần Lambda | Ví dụ master password của RDS, Aurora |
| **Managed external secrets** | Secrets Manager rotate trên hệ thống đối tác | Secret của SaaS partner được hỗ trợ |
| **Rotation bằng Lambda** | Function của bạn hoặc template AWS | Database khác, API key tự quản |

Rotation chạy theo lịch, có thể dày tới mỗi 4 giờ.

```mermaid
sequenceDiagram
  participant S as Secrets Manager
  participant L as Rotation Lambda
  participant D as Database
  S->>L: createSecret
  L->>S: lưu mật khẩu mới với nhãn AWSPENDING
  S->>L: setSecret
  L->>D: đổi mật khẩu
  S->>L: testSecret
  L->>D: thử đăng nhập bằng mật khẩu mới
  S->>L: finishSecret
  L->>S: chuyển nhãn AWSCURRENT sang bản mới
```

Version cũ mang nhãn `AWSPREVIOUS`. Chiến lược **alternating users** (hai user database luân phiên) tránh khoảng thời gian connection dùng mật khẩu cũ bị từ chối.

## Những thứ hay bị nhầm

| Nhu cầu | Đúng công cụ | Ghi chú |
|---|---|---|
| Khoá mã hoá, ai được decrypt | KMS | Automatic key rotation 90 tới 2.560 ngày (mặc định 365), khác với rotate secret |
| Feature flag, đổi cấu hình có rollout và rollback | AWS AppConfig | Tốt hơn tự đọc Parameter Store |
| App trên AWS đăng nhập database không dùng mật khẩu | IAM database authentication | RDS, Aurora MySQL và PostgreSQL |
| Quyền tạm cho workload | IAM role | Không lưu access key ở đâu cả |
| Khoá trong HSM riêng, single tenant | CloudHSM | Yêu cầu tuân thủ đặc biệt |
| Certificate TLS | ACM | Không phải Secrets Manager |

## Khi nào chọn cái nào

```mermaid
flowchart TD
  a{"Có thể thay secret bằng IAM role?"} -->|"Có"| iam["Dùng IAM role, không lưu secret"]
  a -->|"Không"| b{"Cần rotation tự động, đa Region?"}
  b -->|"Có"| sm["Secrets Manager"]
  b -->|"Không"| c{"Nhạy cảm?"}
  c -->|"Có"| ss["Parameter Store SecureString"]
  c -->|"Không, là cấu hình"| st["Parameter Store String hoặc AppConfig"]
```

## Ví dụ hoàn chỉnh

Tạo và đọc (giá trị giả, lệnh chưa chạy thử):

```bash
aws ssm put-parameter --name /shop/prod/db/host \
  --type String --value db.internal.example

aws secretsmanager create-secret --name shop/prod/db \
  --secret-string file://secret.json

aws ssm get-parameters-by-path --path /shop/prod/ \
  --recursive --with-decryption
```

Đưa secret vào ECS task mà không ghi vào image:

```json
{
  "secrets": [
    {
      "name": "DB_PASSWORD",
      "valueFrom": "arn:aws:secretsmanager:ap-southeast-1:111122223333:secret:shop/prod/db-AbCdEf:password::"
    },
    {
      "name": "DB_HOST",
      "valueFrom": "arn:aws:ssm:ap-southeast-1:111122223333:parameter/shop/prod/db/host"
    }
  ]
}
```

ECS đọc giá trị lúc **khởi động task**. Sau khi rotate phải chạy task mới, hoặc để ứng dụng gọi API và cache ngắn.

IAM policy chỉ cho đọc một nhánh:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["ssm:GetParameter", "ssm:GetParametersByPath"],
      "Resource": "arn:aws:ssm:ap-southeast-1:111122223333:parameter/shop/prod/*"
    }
  ]
}
```

Nếu `SecureString` dùng customer managed key, role còn cần `kms:Decrypt` trên key đó.

## Đọc secret từ code

Lấy lúc chạy, cache có hạn, và lấy lại khi xác thực thất bại (dấu hiệu vừa rotate). Ví dụ minh hoạ, chưa chạy thử:

```python
import json
import time
import boto3

client = boto3.client("secretsmanager")
_cache = {}

def get_secret(name, ttl=300, force=False):
    value, expires = _cache.get(name, (None, 0))
    if force or time.time() >= expires:
        raw = client.get_secret_value(SecretId=name)["SecretString"]
        value = json.loads(raw)
        _cache[name] = (value, time.time() + ttl)
    return value
```

Khi database trả lỗi đăng nhập, gọi lại với `force=True` một lần rồi mới báo lỗi. Không ghi giá trị secret vào log.

## Must know for exam

- Rotation tự động cho database credential → Secrets Manager.
- Cấu hình và secret đơn giản, rẻ → Parameter Store.
- Cả hai dựa vào KMS để mã hoá.
- Lambda, ECS, EC2 lấy secret bằng IAM role.

### Important

- Secret cross-account cần resource policy và **customer managed key** (AWS managed key không chia sẻ được).
- Multi-Region DR: replica secret.

### Nice to know

- Lambda extension và SDK caching client giảm số API call.
- Xoá secret có recovery window 7 tới 30 ngày.

## Common traps

### Trap: SecureString thay được mọi chức năng của Secrets Manager
Mã hoá thì giống, nhưng không có rotation và replica.

### Trap: rotate KMS key là rotate mật khẩu
Rotate KMS key đổi key material, mật khẩu database không đổi.

### Trap: environment variable là chỗ an toàn
Người có quyền xem cấu hình function, task đọc được giá trị plaintext. Chỉ đặt **tên** hoặc ARN của secret.

## Lỗi thường gặp

- ❌ Commit mật khẩu vào Git hoặc bake vào AMI. ✅ Lưu ở Secrets Manager, cấp role đọc.
- ❌ Gọi `GetSecretValue` mỗi request. ✅ Cache trong bộ nhớ với TTL, refresh khi xác thực lỗi.
- ❌ Lambda trong private subnet timeout khi đọc secret. ✅ Cần interface VPC endpoint hoặc NAT gateway.
- ❌ Bật rotation nhưng Lambda rotation không kết nối được database. ✅ Đặt function trong VPC, mở Security Group, và cho đường tới Secrets Manager.

## Mini scenario

**Tình huống:** Mật khẩu RDS phải đổi mỗi 30 ngày, không deploy lại ứng dụng, ít vận hành nhất.
**Đáp án đúng:** Secrets Manager với managed rotation, ứng dụng lấy secret lúc chạy.
**Vì sao:** Có sẵn cho RDS, không phải viết cron.

**Tình huống:** 500 giá trị cấu hình không nhạy cảm, đội muốn chi phí thấp nhất.
**Đáp án đúng:** Parameter Store standard.
**Vì sao:** Không phí lưu trữ. Secrets Manager sẽ tính phí từng secret.

## Key takeaways

- Rotation là điểm phân biệt chính, giá là điểm thứ hai.
- Ưu tiên không có secret (IAM role) hơn là giấu secret giỏi.
- Lấy secret lúc chạy và cache có hạn.

## Câu hỏi phỏng vấn

> [!question]- Rotation làm sao không gây downtime?
> Tạo version mới, test, rồi mới chuyển nhãn AWSCURRENT. Với alternating users, mật khẩu cũ vẫn dùng được tới vòng sau. Ứng dụng phải lấy lại secret khi xác thực lỗi.

> [!question]- Envelope encryption là gì?
> KMS tạo data key, data key mã hoá dữ liệu, KMS key mã hoá data key. Dữ liệu lớn không gửi qua KMS.

> [!question]- Vì sao không lưu secret trong environment variable?
> Dễ lộ qua console, log, crash dump, và không đổi được khi đang chạy.

> [!question]- Làm sao audit ai đã đọc secret?
> CloudTrail ghi `GetSecretValue`, `GetParameter` và `Decrypt` của KMS.

## Checklist tự ôn

- [ ] Vẽ được 4 bước của rotation Lambda.
- [ ] Viết được IAM policy đọc một nhánh parameter.
- [ ] Phân biệt rotate secret và rotate KMS key.

## Tham khảo

- [Rotate secrets](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotating-secrets.html)
- [Parameter tiers](https://docs.aws.amazon.com/systems-manager/latest/userguide/parameter-store-advanced-parameters.html)
- [Rotate KMS keys](https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys.html)
- [Secrets Manager pricing](https://aws.amazon.com/secrets-manager/pricing/)

## Xem tiếp / Liên kết liên quan

- [Security Architecture](../03-architecture-patterns/06-security-architecture.md)
- [Security Cheatsheet](../07-cheatsheets/03-security-cheatsheet.md)

← [CloudFront vs Route 53 vs Global Accelerator](./05-cloudfront-vs-route53-vs-global-accelerator.md) · [ALB vs NLB vs GWLB vs API Gateway](./07-alb-vs-nlb-vs-gwlb-vs-api-gateway.md) →
