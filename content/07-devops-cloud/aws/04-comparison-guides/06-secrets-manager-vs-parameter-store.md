---
title: "Secrets Manager và Parameter Store: để bí mật ở đâu"
status: done
---

# Secrets Manager và Parameter Store: để bí mật ở đâu

> [!summary]
> Hai dịch vụ mã hoá như nhau, đều dựa vào KMS. Thứ bạn trả thêm tiền cho Secrets Manager là việc **tự đổi mật khẩu**, nhân bản sang Region khác và chia sẻ giữa các account. Không cần những thứ đó thì `SecureString` của Parameter Store là đủ. Tốt nhất vẫn là không có bí mật nào để giữ. Cơ chế mã hoá ở [bài KMS](../02-core-services/14-kms-secrets-manager-parameter-store.md).

## Mục lục

- [Bỏ được bí mật nào thì bỏ](#bỏ-được-bí-mật-nào-thì-bỏ)
- [So sánh](#so-sánh)
- [Từng loại](#từng-loại)
- [Chọn](#chọn)
- [Dùng trong ứng dụng](#dùng-trong-ứng-dụng)
- [Hỏng ở đâu](#hỏng-ở-đâu)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Bỏ được bí mật nào thì bỏ

Trước khi chọn chỗ cất, hỏi xem có cần nó không:

- Gọi AWS API: dùng IAM role, không có key để lộ.
- GitHub Actions deploy lên AWS: dùng OIDC lấy quyền tạm, không lưu access key.
- Kết nối RDS, Aurora: có thể dùng IAM database authentication, token sống 15 phút.

Thứ còn lại, như API key của bên thứ ba, mật khẩu của hệ thống cũ, khoá ký, mới cần chỗ cất.

## So sánh

| Tiêu chí | Secrets Manager | Parameter Store |
|---|---|---|
| Rotation | Có sẵn | Không (chỉ có thể tự dựng) |
| Kích thước giá trị | 64 KB | Standard 4 KB, advanced 8 KB |
| Mã hoá | Luôn mã hoá bằng KMS | Chỉ `SecureString` mã hoá bằng KMS |
| Cross-account | Resource policy | Chỉ advanced parameter (chia sẻ qua AWS RAM) |
| Nhân bản đa Region | Có (replica secret) | Không có sẵn |
| Phí | Theo secret mỗi tháng và theo API call | Standard không phí lưu, advanced có phí |

Giá ví dụ trên trang pricing: 0,40 USD mỗi secret mỗi tháng và 0,05 USD mỗi 10.000 API call. Giá có thể khác theo Region, kiểm tra trước khi tính.

Tính thử: 200 secret, ứng dụng cache nên khoảng 1 triệu lượt đọc mỗi tháng. Secrets Manager hết `200 × 0,40 + 100 × 0,05 = 85 USD`. Parameter Store standard không mất phí lưu. Nhưng nếu một kỹ sư phải tự đổi 200 mật khẩu mỗi quý thì 85 USD là rẻ. Cách thường dùng: mật khẩu database và key cần xoay để ở Secrets Manager, phần còn lại ở Parameter Store.

Đọc quá nhiều cũng là vấn đề. Parameter Store standard có giới hạn thông lượng mặc định khá thấp (khoảng 40 lượt mỗi giây). Một đợt scale lớn mà mọi task cùng đọc cấu hình sẽ gặp `ThrottlingException`. Gộp bằng `GetParametersByPath`, cache, hoặc bật thông lượng cao có tính phí.

## Từng loại

### Parameter Store

| | Standard | Advanced |
|---|---|---|
| Số parameter mỗi account mỗi Region | 10.000 | 100.000 |
| Parameter policy (hết hạn, nhắc đổi) | Không | Có |
| Chuyển đổi | Nâng lên advanced được | Không hạ xuống standard được |

- Đặt tên phân cấp: `/shop/prod/db/host`. Lấy cả nhánh bằng `GetParametersByPath` và cấp IAM theo prefix.
- Mỗi lần ghi tạo **version** mới.
- Kiểu: `String`, `StringList`, `SecureString`.
- Đọc secret của Secrets Manager qua Parameter Store bằng tên `/aws/reference/secretsmanager/<tên-secret>`.

### Secrets Manager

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

### Đổi mật khẩu mà không gián đoạn

Có một khoảng rất ngắn giữa lúc database nhận mật khẩu mới (`setSecret`) và lúc nhãn `AWSCURRENT` chuyển sang (`finishSecret`). Ứng dụng mở kết nối mới trong khoảng đó, đọc `AWSCURRENT` ra mật khẩu cũ, sẽ bị từ chối. Kết nối đang mở thì không ảnh hưởng.

Hai cách xử lý, nên dùng cả hai: ứng dụng gặp lỗi xác thực thì đọc lại secret và thử lại có chờ. Hoặc luân phiên hai user, để user cũ vẫn đăng nhập được trong khi đổi user kia.

| Nhu cầu | Đúng công cụ | Ghi chú |
|---|---|---|
| Khoá mã hoá, ai được decrypt | KMS | Automatic key rotation 90 tới 2.560 ngày (mặc định 365), khác với rotate secret |
| Feature flag, đổi cấu hình có rollout và rollback | AWS AppConfig | Tốt hơn tự đọc Parameter Store |
| App trên AWS đăng nhập database không dùng mật khẩu | IAM database authentication | RDS, Aurora MySQL và PostgreSQL |
| Quyền tạm cho workload | IAM role | Không lưu access key ở đâu cả |
| Khoá trong HSM riêng, single tenant | CloudHSM | Yêu cầu tuân thủ đặc biệt |
| Certificate TLS | ACM | Không phải Secrets Manager |

## Chọn

```mermaid
flowchart TD
  a{"Có thể thay secret bằng IAM role?"} -->|"Có"| iam["Dùng IAM role, không lưu secret"]
  a -->|"Không"| b{"Cần rotation tự động, đa Region?"}
  b -->|"Có"| sm["Secrets Manager"]
  b -->|"Không"| c{"Nhạy cảm?"}
  c -->|"Có"| ss["Parameter Store SecureString"]
  c -->|"Không, là cấu hình"| st["Parameter Store String hoặc AppConfig"]
```

## Dùng trong ứng dụng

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

## Hỏng ở đâu

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Lambda trong private subnet timeout khi đọc secret | Không có NAT hoặc interface endpoint cho Secrets Manager |
| `AccessDenied` dù role có quyền đọc secret | Thiếu `kms:Decrypt` trên customer managed key |
| Account khác không đọc được | Secret dùng AWS managed key. Chia sẻ chéo account cần customer managed key |
| Đổi mật khẩu xong, ECS task báo sai mật khẩu | Task đọc secret lúc khởi động. Phải chạy task mới hoặc đọc lúc chạy |
| Rotation thất bại liên tục | Function đổi mật khẩu không tới được database hoặc Secrets Manager |

## Tình huống

**Tình huống:** Mật khẩu RDS phải đổi mỗi 30 ngày, không deploy lại ứng dụng, ít vận hành nhất.
**Đáp án đúng:** Secrets Manager với managed rotation, ứng dụng lấy secret lúc chạy.
**Vì sao:** Có sẵn cho RDS, không phải viết cron.

**Tình huống:** 500 giá trị cấu hình không nhạy cảm, đội muốn chi phí thấp nhất.
**Đáp án đúng:** Parameter Store standard.
**Vì sao:** Không phí lưu trữ. Secrets Manager sẽ tính phí từng secret.

## Câu hỏi phỏng vấn

> [!question]- Rotation làm sao không gây downtime?
> Tạo version mới, test, rồi mới chuyển nhãn AWSCURRENT. Với alternating users, mật khẩu cũ vẫn dùng được tới vòng sau. Ứng dụng phải lấy lại secret khi xác thực lỗi.

> [!question]- Envelope encryption là gì?
> KMS tạo data key, data key mã hoá dữ liệu, KMS key mã hoá data key. Dữ liệu lớn không gửi qua KMS.

> [!question]- Vì sao không lưu secret trong environment variable?
> Dễ lộ qua console, log, crash dump, và không đổi được khi đang chạy.

> [!question]- Làm sao audit ai đã đọc secret?
> CloudTrail ghi `GetSecretValue`, `GetParameter` và `Decrypt` của KMS.

## Tham khảo

- [Rotate secrets](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotating-secrets.html)
- [Parameter tiers](https://docs.aws.amazon.com/systems-manager/latest/userguide/parameter-store-advanced-parameters.html)
- [Rotate KMS keys](https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys.html)
- [Secrets Manager pricing](https://aws.amazon.com/secrets-manager/pricing/)
