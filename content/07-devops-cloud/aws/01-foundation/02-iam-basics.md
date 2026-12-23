---
title: "IAM: AWS quyết định cho hay chặn một request như thế nào"
status: done
---

# IAM: AWS quyết định cho hay chặn một request như thế nào

> [!summary]
> Mọi thao tác trên AWS, kể cả bấm nút trong console, đều thành một API request có chữ ký. IAM trả lời hai câu cho từng request: chữ ký này là của ai, và các policy liên quan có cho người đó làm việc này không. Hiểu được hai bước đó thì đọc `AccessDenied` sẽ biết phải nhìn vào đâu, thay vì mở quyền dần cho tới khi hết lỗi.

## Mục lục

- [Một request đi qua những gì](#một-request-đi-qua-những-gì)
- [Danh tính: user, role và phiên](#danh-tính-user-role-và-phiên)
- [Đọc một policy](#đọc-một-policy)
- [Thuật toán đánh giá](#thuật-toán-đánh-giá)
- [Role hoạt động ra sao trên EC2](#role-hoạt-động-ra-sao-trên-ec2)
- [Cross-account và confused deputy](#cross-account-và-confused-deputy)
- [Uỷ quyền mà không mất kiểm soát](#uỷ-quyền-mà-không-mất-kiểm-soát)
- [Con người đăng nhập](#con-người-đăng-nhập)
- [Gỡ lỗi AccessDenied](#gỡ-lỗi-accessdenied)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Một request đi qua những gì

Lấy lệnh `aws s3 cp a.txt s3://example-app-data/uploads/a.txt`. CLI tạo ra một HTTP `PUT` rồi ký nó bằng **Signature Version 4**. Nó không gửi secret key đi. Nó dùng secret key để dẫn xuất ra một khoá ký chỉ có hiệu lực cho đúng ngày, Region và service đó, rồi tính HMAC trên nội dung request. S3 nhận được access key ID và chữ ký, phía AWS tính lại và so khớp.

Từ cơ chế này suy ra được mấy điều hay gặp:

- Đồng hồ máy lệch nhiều thì request bị từ chối vì chữ ký có dấu thời gian. Lỗi là `RequestTimeTooSkewed`, không liên quan tới quyền.
- Proxy sửa header đã ký hoặc sửa path thì báo `SignatureDoesNotMatch`.
- Presigned URL chỉ là request đã ký sẵn, đặt chữ ký vào query string. Ai cầm URL thì có quyền của người ký.

Xác thực xong, AWS dựng **request context**: principal là ai, action gì (`s3:PutObject`), resource nào (ARN của object), và các điều kiện như IP nguồn, có MFA không, đi qua VPC endpoint nào, tag của principal. Policy là các luật so khớp trên context này. IAM không biết gì hơn ngoài những thứ có trong đó.

## Danh tính: user, role và phiên

| Khối | Là gì | Credential | Ghi chú |
|---|---|---|---|
| **User** | Danh tính cho một người hoặc ứng dụng | Password, tối đa 2 access key | Chỉ nên dùng khi không thể dùng role |
| **Group** | Tập user để gán policy chung | Không | Không phải principal, không assume được, không lồng nhau |
| **Role** | Danh tính để assume | Tạm thời, do STS cấp | Cho service, cross-account, federation |
| **Policy** | Tài liệu JSON mô tả quyền | Không | Gắn vào identity hoặc resource |

Điểm dễ hiểu sai nhất là role. Role không phải là một "user dùng chung". Bản thân role không gọi API được. Khi ai đó `AssumeRole`, STS tạo ra một **phiên** (role session) với bộ ba access key, secret key và **session token**, có hạn dùng. Principal thật sự trong request là phiên đó:

```text
arn:aws:iam::111122223333:role/reporting                          <- role, thứ bạn cấu hình
arn:aws:sts::111122223333:assumed-role/reporting/job-2026-12-23   <- phiên, thứ xuất hiện trong CloudTrail
```

Vì vậy nên đặt `RoleSessionName` có nghĩa (tên người, ID job). Khi điều tra sự cố, đó là manh mối để biết ai đứng sau một role mà cả đội cùng dùng.

Credential tạm an toàn hơn vì nó tự hết hạn, không phải vì nó khó lộ hơn. Access key của user mà lộ lên GitHub thì sống tới khi có người phát hiện. Credential của phiên thì sống tối đa vài giờ. Đổi lại, thu hồi một phiên đang chạy không đơn giản: xoá trust policy chỉ chặn người assume mới, phiên cũ vẫn chạy. Muốn cắt ngay phải gắn vào role một Deny cho mọi phiên cấp trước một thời điểm (`aws:TokenIssueTime`), đúng là việc nút **Revoke active sessions** trong console làm.

> [!warning] Root user
> Root của một account không bị IAM policy giới hạn. AWS hiện bắt buộc MFA cho root ở mọi loại account. Đừng tạo access key cho root. Trong Organizations, bật centralized root access để xoá hẳn credential root của các member account.

## Đọc một policy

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

Mỗi statement là một câu: *Effect* cho *Action* trên *Resource* khi *Condition* đúng. Các statement độc lập, không có thứ tự. Trong một statement, các khoá điều kiện khác nhau nối bằng AND, còn nhiều giá trị trong cùng một khoá nối bằng OR.

Lỗi viết policy gặp nhiều nhất nằm ở cặp Action và Resource. `s3:GetObject` tác động lên object nên cần ARN `bucket/*`. `s3:ListBucket` tác động lên bucket nên cần ARN `bucket`, không có `/*`. Viết nhầm thì policy vẫn hợp lệ về cú pháp, chỉ là không khớp với request nào, nên kết quả là implicit deny và không có cảnh báo gì.

Một chi tiết của S3: nếu thiếu `s3:ListBucket`, `GetObject` tới một key không tồn tại sẽ trả **403** chứ không phải 404. S3 làm vậy để không tiết lộ object có tồn tại hay không. Rất nhiều buổi debug quyền kết thúc bằng việc phát hiện ra key bị gõ sai.

Cẩn thận với Deny đi kèm điều kiện phủ định. `Deny` mọi thứ khi `aws:SourceIp` không thuộc dải văn phòng nghe hợp lý, nhưng nó cũng chặn các service gọi thay bạn (ví dụ CloudFormation), vì lúc đó request không đến từ IP của bạn. Người ta thường thêm điều kiện `aws:ViaAWSService` để chừa trường hợp này.

## Thuật toán đánh giá

AWS gom tất cả policy áp dụng cho request rồi đi theo thứ tự này:

1. Có **explicit Deny** ở bất kỳ policy nào không? Có thì dừng, kết quả là Deny.
2. **RCP** của Organizations có Allow không? Không thì Deny.
3. **SCP** có Allow không? Không thì Deny.
4. **Resource-based policy** có Allow không? Trong cùng account, một số trường hợp tới đây đã đủ để cho qua.
5. **Identity-based policy** có Allow không?
6. **Permissions boundary** và **session policy**, nếu có, có Allow không?

Cách nhớ đáng tin hơn sơ đồ là phân biệt hai loại policy. Identity-based và resource-based là loại **cấp quyền**. SCP, RCP, boundary, session policy là loại **đặt trần**: chúng không cho thêm gì, chỉ lấy bớt. Quyền thực tế là phần giao giữa cái được cấp và mọi cái trần.

| Loại | Gắn vào | Cấp quyền? | Dùng để |
|---|---|---|---|
| Identity-based | User, group, role | Có | Danh tính làm được gì |
| Resource-based | S3 bucket, SQS queue, KMS key, Lambda, secret… | Có, kèm `Principal` | Ai được dùng resource, kể cả account khác |
| Trust policy | Role (là resource-based) | Quy định **ai được assume** | Cross-account, service |
| Permissions boundary | User, role | Không, chỉ đặt trần | Cho dev tự tạo role mà không leo quyền |
| SCP (Organizations) | OU, account | Không, trần cho **principal** trong account | Guardrail: cấm Region, cấm tắt CloudTrail |
| RCP (Organizations) | OU, account | Không, trần cho **resource** trong account | Chặn principal ngoài tổ chức truy cập S3, KMS… |
| Session policy | Truyền khi assume role | Không, thu hẹp phiên | Cấp phiên nhỏ hơn role |

### Ví dụ: vì sao có Allow mà vẫn bị chặn

Dev có identity policy `s3:*` trên mọi bucket. Account nằm trong OU có SCP chỉ cho dùng `ap-southeast-1`. Dev gọi `s3:CreateBucket` ở `us-east-1`. Bước 1 hoặc 3 chặn lại, dù identity policy cho phép. Sửa identity policy bao nhiêu cũng vô ích. Thông báo lỗi hiện nay thường nói rõ loại policy nào chặn ("with an explicit deny in a service control policy"), nên đọc hết câu trước khi sửa.

Chiều ngược lại cũng hay bị hỏi: SCP Allow `ec2:*`, user không có policy nào. User không tạo được EC2, vì SCP chưa bao giờ cấp quyền.

SCP cũng không áp lên **management account** và không áp lên service-linked role. Đó là lý do thực tế để không chạy workload trong management account.

### Cùng account và khác account

Trong cùng account, với đa số resource, chỉ cần **một trong hai** phía cho phép: identity-based hoặc resource-based. Khi khác account, AWS đánh giá **hai lần**, một lần ở account của người gọi và một lần ở account của resource, và cả hai phải ra Allow. Hợp lý thôi: chủ account A không thể tự cho người của mình quyền vào dữ liệu của account B, và B cũng không thể ép người của A được dùng ngân sách, quyền hạn mà A chưa cho.

Hai ngoại lệ trong cùng account là **trust policy của role** và **KMS key policy**: hai loại này phải tự cho phép thì mới có đường vào. Với KMS, key policy mặc định có một statement cho principal `arn:aws:iam::<account>:root`. Dòng đó không có nghĩa là "cho root user", mà là "uỷ cho IAM policy của account này quyết định". Xoá dòng đó đi thì mọi IAM policy về key này mất tác dụng, và nếu không còn ai trong key policy có quyền quản trị thì phải nhờ AWS Support.

## Role hoạt động ra sao trên EC2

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

Trên mỗi instance có một địa chỉ link-local `169.254.169.254`, trả lời riêng cho instance đó: **Instance Metadata Service**. EC2 đã assume role giúp, IMDS chỉ phát credential. SDK tự đọc và tự lấy bộ mới trước khi bộ cũ hết hạn, nên code không cần biết gì:

```js
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";

// Không truyền credentials: SDK tự tìm role của EC2, ECS task hoặc Lambda
const s3 = new S3Client({ region: "ap-southeast-1" });
const res = await s3.send(new GetObjectCommand({ Bucket: "example-app-data", Key: "uploads/a.txt" }));
console.log(await res.Body.transformToString()); // nội dung file
```

Tiện, nhưng cũng nguy hiểm: ứng dụng có lỗ hổng **SSRF** (kẻ tấn công bắt server gọi hộ một URL) thì với IMDSv1 chỉ một `GET` là lấy được credential của role. **IMDSv2** chặn bằng ba lớp nhỏ. Phải `PUT` để xin token trước, mà phần lớn lỗi SSRF chỉ điều khiển được `GET`. `PUT` có header `X-Forwarded-For` thì bị từ chối, nên không đi lọt qua đa số proxy. Gói trả lời token có **hop limit bằng 1**, nên không ra khỏi máy được. Chính lớp thứ ba khiến container trong bridge network của Docker không lấy được token: đi qua bridge là thêm một hop. Lúc đó đặt hop limit 2, hoặc tốt hơn là dùng role riêng cho task và pod.

| Nơi chạy | Cách gắn role |
|---|---|
| EC2 | Instance profile |
| Lambda | Execution role |
| ECS | **Task role** (quyền của code), khác **task execution role** (kéo image, ghi log) |
| EKS | EKS Pod Identity, hoặc IRSA |
| Server ngoài AWS | IAM Roles Anywhere (chứng chỉ X.509) |
| CI như GitHub Actions | OIDC federation, không lưu access key trong secret |

ECS có hai role và người mới rất hay gắn nhầm. **Task execution role** là quyền của ECS agent, dùng *trước khi* container chạy: kéo image từ ECR, lấy secret để tiêm vào biến môi trường, ghi log. **Task role** là quyền của code *trong khi* chạy. Task không khởi động được với lỗi kéo image thì xem role thứ nhất. App chạy rồi mới `AccessDenied` khi gọi S3 thì xem role thứ hai.

Phiên assume role mặc định 1 giờ, cấu hình được tới 12 giờ. Riêng **role chaining** (đang ở trong một role mà assume tiếp role khác) thì trần là 1 giờ, bất kể role đích cho phép bao nhiêu. Job chạy dài qua hai lớp role hay chết đúng ở phút thứ 60 vì lý do này.

## Cross-account và confused deputy

Account B cần đọc dữ liệu ở account A. A tạo một role và viết trust policy cho phép B:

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

Trust policy trả lời "ai được mặc áo này", còn permissions policy của role trả lời "mặc áo vào thì làm được gì". Phía B, role `reporting-job` cũng phải có quyền `sts:AssumeRole` tới role của A.

Cách thứ hai là resource-based policy: A ghi thẳng principal của B vào bucket policy. Khác biệt thực tế là assume role thì phiên **bỏ hết quyền cũ**, chỉ còn quyền của role mới. Job phải đọc bucket ở A rồi ghi vào bucket ở B trong cùng một lệnh copy thì dùng resource-based policy tiện hơn, vì principal vẫn là chính nó.

**Confused deputy** xảy ra khi có bên trung gian. Bạn thuê một SaaS giám sát, cho account của họ assume role trong account bạn. Kẻ khác cũng là khách của SaaS đó, khai báo ARN role *của bạn* là của họ. SaaS dùng quyền hợp lệ của mình assume vào account bạn rồi hiện dữ liệu cho kẻ kia. Không ai bị lộ key. SaaS chỉ bị nhờ làm hộ.

`sts:ExternalId` giải quyết bằng cách SaaS cấp cho mỗi khách một ID riêng và luôn gửi kèm ID đó. Trust policy của bạn đòi đúng ID của bạn, nên yêu cầu làm thay cho khách khác bị chặn. ExternalId không phải mật khẩu, nó chỉ cần duy nhất theo khách. Với chính service của AWS (SNS gọi vào SQS, S3 gọi Lambda), vai trò tương đương là điều kiện `aws:SourceArn` và `aws:SourceAccount`.

## Uỷ quyền mà không mất kiểm soát

Có một đường leo quyền kinh điển: dev không có quyền admin nhưng có `iam:PassRole` trên `*` và `ec2:RunInstances`. Dev tạo một EC2 gắn role admin có sẵn, SSH vào, lấy credential. `PassRole` là quyền *trao một role cho service*, nên phải giới hạn đúng ARN những role được trao, và nên thêm điều kiện `iam:PassedToService`.

Nếu muốn dev tự tạo role cho ứng dụng của họ thì dùng **permissions boundary**: cho phép `iam:CreateRole` với điều kiện role mới *phải* gắn một boundary cụ thể. Dev có viết `Action: *` vào role thì quyền thật vẫn là phần giao với boundary. Nhớ cấm luôn việc gỡ hoặc sửa boundary, nếu không cái trần tự gỡ được.

Để siết quyền theo thực tế sử dụng: chạy với quyền vừa phải ở môi trường test, để **IAM Access Analyzer** sinh policy từ CloudTrail, rồi xem **last accessed** định kỳ để cắt quyền không ai dùng. Khi số policy phình theo số project, chuyển sang **ABAC**: một policy so tag của principal với tag của resource (`aws:PrincipalTag/project` bằng `aws:ResourceTag/project`).

Quota thường đụng: managed policy tối đa 6.144 ký tự, mặc định 10 managed policy mỗi user và 20 mỗi role (xin tăng được).

## Con người đăng nhập

| Cách | Khi nào |
|---|---|
| **IAM Identity Center** (tên cũ AWS SSO) | Khuyến nghị cho nhân viên, nhiều account, nối được IdP ngoài (Okta, Entra ID), gán permission set |
| SAML hoặc OIDC federation thẳng vào IAM | Một vài account, IdP sẵn có |
| **Amazon Cognito** | Người dùng cuối của ứng dụng web, mobile. Không phải để quản trị AWS |
| IAM User + MFA | Trường hợp đặc biệt không federation được |

Từ máy dev, `aws sso login` hoặc `aws login` cấp credential tạm, không cần để access key trong `~/.aws/credentials`. CI như GitHub Actions dùng **OIDC**: GitHub phát token cho từng job, STS đổi token lấy phiên của role. Trust policy phải khoá điều kiện `sub` theo repo và branch. Quên điều kiện này thì repo của bất kỳ ai trên GitHub cũng assume được role của bạn.

MFA dùng passkey, security key FIDO, TOTP hoặc hardware token, tối đa 8 thiết bị mỗi user. SMS không còn dùng được cho IAM.

## Gỡ lỗi AccessDenied

Đi theo thứ tự này nhanh hơn đoán:

1. `aws sts get-caller-identity`. Rất hay gặp trường hợp đang chạy bằng danh tính khác với điều mình nghĩ, do biến môi trường đè lên profile.
2. Đọc hết thông báo: thiếu action nào, trên ARN nào, policy loại gì chặn.
3. Có chữ "explicit deny" thì tìm Deny ở SCP, RCP, bucket policy, VPC endpoint policy, boundary. Không có thì là thiếu Allow.
4. Resource có mã hoá SSE-KMS không? Đọc object cần thêm `kms:Decrypt`, ghi cần `kms:GenerateDataKey`.
5. Khác account thì kiểm tra cả hai phía.
6. CloudTrail cho biết request thật sự mang context gì.

## Câu hỏi phỏng vấn

> [!question]- Role khác user ở điểm nào?
> User có credential dài hạn gắn với nó. Role không có credential, nó có trust policy nói ai được assume. Mỗi lần assume sinh ra một phiên với credential tạm. Vì thế workload trên AWS dùng role: không có gì để lưu, để xoay vòng hay để lộ lâu dài.

> [!question]- Bucket policy ở account A cho phép role của account B, nhưng role đó vẫn bị AccessDenied. Vì sao?
> Khác account thì cả hai phía phải cho phép. Kiểm tra identity policy của role ở B, SCP của B, rồi tới RCP phía A, và quyền trên KMS key nếu object mã hoá SSE-KMS bằng customer managed key. AWS managed key không chia sẻ sang account khác được.

> [!question]- Dùng permissions boundary và SCP khác nhau thế nào?
> Cả hai đều chỉ đặt trần. SCP áp cho mọi principal trong account hay OU, do đội quản trị tổ chức giữ. Boundary gắn vào từng user, role, dùng khi uỷ cho người khác tự tạo danh tính.

> [!question]- Confused deputy là gì?
> Một bên có quyền hợp lệ bị lừa dùng quyền đó cho người không có quyền. Chống bằng `ExternalId` với bên thứ ba, bằng `aws:SourceArn` và `aws:SourceAccount` với service của AWS.

> [!question]- Làm sao thu hồi credential tạm bị lộ?
> Không xoá được credential tạm. Gắn policy Deny theo `aws:TokenIssueTime` cho role (Revoke active sessions), rồi xử lý nguồn lộ. Lưu ý workload hợp lệ đang giữ phiên cũ cũng bị cắt cho tới khi lấy phiên mới.

## Tham khảo

- [IAM best practices](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html)
- [Policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html)
- [IAM and STS quotas](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_iam-quotas.html)
- [Root user best practices](https://docs.aws.amazon.com/IAM/latest/UserGuide/root-user-best-practices.html)

---

[← Global Infrastructure](./01-global-infrastructure.md) | [Networking cơ bản →](./03-networking-basics.md)
- [Cross-account policy evaluation](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html)
- [The confused deputy problem](https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html)
- [Use IMDSv2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html)

---

[← Global Infrastructure](./01-global-infrastructure.md) | [Networking cơ bản →](./03-networking-basics.md)
