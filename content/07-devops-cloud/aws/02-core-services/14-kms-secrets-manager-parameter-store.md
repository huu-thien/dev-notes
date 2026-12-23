---
title: "KMS, Secrets Manager, Parameter Store: khoá, bí mật và cấu hình"
status: done
---

# KMS, Secrets Manager, Parameter Store: khoá, bí mật và cấu hình

> [!summary]
> KMS giữ **khoá** và không bao giờ đưa khoá ra ngoài. Secrets Manager giữ **giá trị bí mật** và biết cách đổi nó định kỳ. Parameter Store giữ **cấu hình**, kèm khả năng mã hoá. Cả ba đều dựa trên KMS, và phần lớn lỗi `AccessDenied` khó hiểu trong AWS là do quên rằng KMS key có policy riêng của nó.

## Mục lục

- [KMS thật sự làm gì](#kms-thật-sự-làm-gì)
- [Envelope encryption](#envelope-encryption)
- [Quyền trên key](#quyền-trên-key)
- [Secrets Manager](#secrets-manager)
- [Parameter Store](#parameter-store)
- [Chọn cái nào](#chọn-cái-nào)
- [Tình huống thiết kế](#tình-huống-thiết-kế)
- [Gỡ lỗi](#gỡ-lỗi)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## KMS thật sự làm gì

Khoá nằm trong HSM và không có API nào lấy ra dạng rõ. Bạn gửi dữ liệu vào, KMS mã hoá rồi trả kết quả. Vì vậy câu hỏi bảo mật chuyển từ "ai giữ file khoá" sang "ai được *gọi* KMS", và câu này trả lời được bằng IAM và CloudTrail.

Mã hoá at rest trên AWS chủ yếu bảo vệ trước hai thứ: đĩa vật lý rời khỏi data center, và **người có quyền đọc dữ liệu nhưng không có quyền dùng khoá**. Vế sau mới là lý do để dùng customer managed key. Với key mặc định, ai đọc được object S3 là đọc được nội dung, mã hoá không thêm lớp quyền nào.

| Loại | Ai quản lý | Phí | Sửa key policy | Rotation |
|---|---|---|---|---|
| AWS owned | AWS, dùng chung, không thấy trong account | 0 | Không | AWS lo |
| AWS managed (`aws/s3`, `aws/ebs`) | AWS, thấy trong account | 0 phí lưu, có phí request | Không | hằng năm |
| Customer managed | Bạn | 1 USD/tháng/key, cộng request | Có | tuỳ chọn |

Chọn customer managed key khi cần một trong các điều sau: chia sẻ dữ liệu mã hoá sang account khác, tách quyền giải mã khỏi quyền đọc, tự khoá lại khi có sự cố, hoặc quy định yêu cầu. Còn lại thì key của AWS là đủ và bớt tiền.

## Envelope encryption

KMS chỉ nhận tối đa 4 KB mỗi lần, và gửi 10 GB qua mạng để mã hoá cũng vô lý. Cách làm là xin một **data key**, mã hoá dữ liệu tại chỗ bằng data key, rồi cất data key *đã được KMS mã hoá* ngay cạnh dữ liệu:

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

Mỗi object có data key riêng, và chỉ cần gọi KMS một lần cho mỗi object dù lớn cỡ nào. Muốn đọc lại phải nhờ KMS mở data key, tức là phải có quyền `kms:Decrypt` *tại thời điểm đọc*. Rút quyền là dữ liệu thành vô dụng ngay.

Hệ quả về vận hành: đọc 10.000 object SSE-KMS mỗi giây là 10.000 lời gọi KMS mỗi giây. Vượt quota thì `ThrottlingException`, và lỗi hiện ra ở *S3*. **S3 Bucket Keys** cho S3 dùng lại một khoá trung gian trong thời gian ngắn, giảm tới 99% số lời gọi. Nên bật mặc định.

**Encryption context** là các cặp key-value đi kèm lúc mã hoá và phải đưa lại y hệt lúc giải mã. Gắn `tenantId` vào đó thì bản mã của khách A bị chép nhầm sang bản ghi của khách B sẽ không giải được. Nó hiện trong CloudTrail dạng rõ nên đừng để bí mật ở đây.

### Rotation không mã hoá lại dữ liệu

Bật rotation thì KMS sinh key material mới cho lần mã hoá sau, và *giữ mọi bản cũ* để giải dữ liệu cũ. ARN không đổi, ứng dụng không cần biết. Dữ liệu cũ vẫn nằm dưới khoá cũ. Vì vậy rotation không giúp gì nếu khoá đã bị lạm dụng. Lúc đó phải tạo key mới và mã hoá lại.

- **Symmetric** (mặc định, AES-256), **asymmetric** (ký hoặc mã hoá, public key tải ra được), **HMAC**.
- Automatic rotation: chu kỳ **90 đến 2560 ngày**, mặc định 365, chỉ cho symmetric key do KMS sinh. Có **on-demand rotation** (tối đa 25 lần mỗi key). Key ID, ARN giữ nguyên, khoá cũ vẫn giải mã được dữ liệu cũ, **không** mã hoá lại dữ liệu.
- **Multi-Region key**: bản sao cùng key material ở region khác, giải mã không cần gọi chéo region (DR, DynamoDB global table).
- **Xoá key**: chờ 7 đến 30 ngày (mặc định 30). Xoá rồi là mất dữ liệu. Có thể **disable** trước để thử.
- Key material: KMS sinh, **import** của bạn, hoặc **custom key store** (CloudHSM, hoặc external key store ngoài AWS).

## Quyền trên key

Với đa số dịch vụ, admin của account có quyền với mọi thứ. KMS thì khác: **key policy là gốc**. Key policy không nhắc tới bạn và cũng không uỷ quyền cho IAM thì `AdministratorAccess` cũng bị từ chối.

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

Câu đầu với `Principal` là `:root` hay bị hiểu nhầm là cấp cho root user. Nó có nghĩa "account này được phép tự quyết bằng IAM policy". Xoá câu đó rồi xoá nốt người quản trị key là tạo ra key không ai sửa được nữa, và phải mở ticket với AWS.

Truy cập chéo account cần đủ hai phía: key policy cho role bên kia, và IAM policy bên kia cho key này. AWS managed key không sửa policy được nên không dùng chéo account. Đây là lý do snapshot mã hoá bằng `aws/ebs` không chia sẻ được: phải copy sang customer managed key trước.

**Grant** là quyền tạm do chương trình tạo. Auto Scaling hay EBS dùng grant để mở khoá volume khi launch máy. ASG tạo máy rồi máy chết ngay với `Client.InternalError` khi AMI mã hoá bằng customer key thường là do service-linked role của Auto Scaling chưa được key policy cho phép.

`kms:ViaService` giới hạn key chỉ dùng được *thông qua* một dịch vụ, ví dụ chỉ qua S3, chặn việc gọi thẳng `Decrypt`.

### Xoá key

Xoá key là xoá vĩnh viễn mọi dữ liệu nó bảo vệ, kể cả backup. AWS bắt chờ 7 tới 30 ngày. Thay vì xoá, hãy **disable** và chờ vài tháng: có gì hỏng thì bật lại được. Tìm trong CloudTrail các lời gọi `Decrypt` với ARN của key để biết còn ai dùng. Đặt alarm cho `ScheduleKeyDeletion`.

## Secrets Manager

Một password database nằm ở file `.env` sẽ được chép vào CI, vào máy của ba người, vào log. Khi lộ thì không biết phải đổi ở bao nhiêu nơi. Secrets Manager giữ một bản duy nhất, và ứng dụng xin nó lúc chạy bằng IAM role. Quan trọng hơn là nó **đổi được**.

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

### Đổi password mà không downtime

Rotation đi qua bốn bước: tạo giá trị mới gắn nhãn `AWSPENDING`, đặt vào database, thử đăng nhập, rồi chuyển nhãn `AWSCURRENT` sang bản mới.

Kiểu **một user** có một khe hở: từ lúc database nhận password mới tới lúc ứng dụng đọc lại secret, kết nối *mới* sẽ bị từ chối. Kết nối đang mở không sao. Kiểu **hai user luân phiên** không có khe này, vì đổi password của user đang *không* dùng rồi mới chuyển sang, và user cũ vẫn đăng nhập được tới lượt sau.

Dù kiểu nào, ứng dụng phải làm được một việc: gặp lỗi xác thực thì bỏ cache, đọc lại secret, thử lại một lần. Ứng dụng đọc secret một lần lúc khởi động sẽ hỏng ở lần rotation đầu tiên, thường là giữa đêm. Hãy tự bấm rotate ở staging trước khi bật lịch.

ECS và Kubernetes nạp secret vào biến môi trường *lúc container khởi động*. Rotation xong thì container đang chạy vẫn giữ giá trị cũ.

## Parameter Store

Thư mục cấu hình có phân cấp, có version, có phân quyền theo đường dẫn. `SecureString` được mã hoá bằng KMS. Tầng standard miễn phí.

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

Throughput mặc định 40 lần đọc mỗi giây là giới hạn hay đụng nhất: 200 Lambda cold start cùng lúc, mỗi cái đọc 5 parameter là 1.000 lời gọi. Dùng `GetParametersByPath` hoặc `GetParameters` để gộp, cache lại, và bật higher throughput nếu vẫn thiếu.

## Chọn cái nào

| Tiêu chí | KMS | Secrets Manager | Parameter Store |
|---|---|---|---|
| Lưu gì | khoá | secret | cấu hình, secret đơn giản |
| Rotation sẵn | xoay key material | có | không |
| Chia sẻ chéo account | key policy | resource policy | advanced parameter qua RAM |
| Replicate region | multi-Region key | có | không tự động |
| Chi phí | theo key và request | theo secret và request | rẻ nhất |

Quy tắc đủ dùng: cần tự đổi định kỳ, chia sẻ chéo account hoặc nhân bản sang Region khác thì Secrets Manager. Còn lại, kể cả API key đổi bằng tay, để `SecureString` là đủ. Hai trăm secret là khoảng 80 USD mỗi tháng, đủ để cân nhắc xem cái nào thật sự cần. Chi tiết: [so sánh](../04-comparison-guides/06-secrets-manager-vs-parameter-store.md).

Cách tốt nhất là **không có bí mật nào để giữ**: IAM role thay access key, IAM authentication hoặc RDS Proxy thay password, OIDC thay key trong CI.

## Tình huống thiết kế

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

## Gỡ lỗi

| Triệu chứng | Nguyên nhân hay gặp |
|---|---|
| Đọc S3 bị `AccessDenied` dù có `s3:GetObject` | Object dùng SSE-KMS, thiếu `kms:Decrypt` |
| Ghi multipart vào bucket SSE-KMS lỗi | Cần cả `kms:GenerateDataKey` và `kms:Decrypt` |
| Admin vẫn bị từ chối | Key policy không uỷ quyền cho IAM, hoặc SCP, hoặc key bị disable |
| Lambda đọc secret bị treo | Function trong VPC không có đường tới Secrets Manager |
| Hỏng đúng ngày rotation | Ứng dụng cache secret không có đường làm mới |

## Câu hỏi phỏng vấn

> [!question]- Vì sao phải envelope encryption?
> KMS nhận tối đa 4 KB, và gửi dữ liệu lớn đi mã hoá thì chậm. Data key mã hoá tại chỗ, KMS chỉ bảo vệ data key. Quyền vẫn kiểm soát tập trung vì phải gọi KMS mới mở được data key.

> [!question]- Bật rotation cho KMS key thì dữ liệu cũ thế nào?
> Không đổi. KMS giữ khoá cũ để giải. Muốn dữ liệu cũ dùng khoá mới thì phải ghi lại nó.

> [!question]- S3 đã mã hoá mặc định, dùng SSE-KMS thêm được gì?
> Một lớp quyền độc lập: đọc được object vẫn phải có quyền dùng key. Thêm nhật ký từng lần giải mã và khả năng ngắt bằng cách disable key.

> [!question]- Bí mật đã lộ lên Git, làm gì trước?
> Đổi ngay, rồi mới dọn lịch sử Git. Repo đã clone hoặc bị bot quét thì xoá commit không còn tác dụng. Sau đó xem CloudTrail trong khoảng thời gian bị lộ.

> [!question]- Biến môi trường của Lambda đã mã hoá, để password ở đó được không?
> Mã hoá at rest nhưng ai có quyền xem cấu hình function đều đọc được dạng rõ, và nó hay lọt vào log. Để ARN trong biến môi trường, đọc giá trị lúc chạy.

## Tham khảo

- [Rotate AWS KMS keys](https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys.html)
- [Key policies](https://docs.aws.amazon.com/kms/latest/developerguide/key-policies.html)
- [Secrets Manager quotas](https://docs.aws.amazon.com/secretsmanager/latest/userguide/reference_limits.html)
- [Systems Manager quotas](https://docs.aws.amazon.com/general/latest/gr/ssm.html)

---

← [13. CloudWatch, CloudTrail, Config](./13-cloudwatch-cloudtrail-config.md) · [15. ECS, EKS, Fargate](./15-ecs-eks-fargate.md) →
- [KMS key policies](https://docs.aws.amazon.com/kms/latest/developerguide/key-policies.html)
- [KMS cryptography essentials](https://docs.aws.amazon.com/kms/latest/developerguide/kms-cryptography.html)
- [Rotation strategies](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotation-strategy.html)

---

← [13. CloudWatch, CloudTrail, Config](./13-cloudwatch-cloudtrail-config.md) · [15. ECS, EKS, Fargate](./15-ecs-eks-fargate.md) →
