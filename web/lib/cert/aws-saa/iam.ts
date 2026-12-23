// Chặng IAM và quản trị nhiều account của SAA-C03. Tra docs.aws.amazon.com ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'iam',
  title: 'IAM và quản trị nhiều account',
  summary: 'Từ user, role và policy trong một account tới federation, AWS Organizations và các guardrail cho cả tổ chức.',
  nodes: [
    { id: 'mgmt', kind: 'account', label: 'Management account', at: [-5.5, -5], size: [6, 4], info: 'Account đứng đầu organization, trả hoá đơn chung. **Không** bị SCP hay RCP giới hạn, nên đừng chạy workload ở đây.' },
    { id: 'ou', kind: 'account', label: 'OU Workloads', at: [3.5, 1], size: [12, 13], info: 'Organizational unit: nhóm account để gắn policy chung.' },
    { id: 'dev', kind: 'account', label: 'Account Dev', at: [1, 1], size: [5.5, 9], info: 'Một AWS account: ranh giới cách ly mạnh nhất cho resource, quyền và chi phí.' },
    { id: 'prod', kind: 'account', label: 'Account Prod', at: [6.8, 1], size: [4.8, 9], info: 'Account production, tách khỏi Dev.' },
    { id: 'vendor-acct', kind: 'account', label: 'Account đối tác', at: [-6.5, 7], size: [4, 3], info: 'Account của nhà cung cấp bên thứ ba, ngoài organization.' },
    { id: 'iamuser', kind: 'role', label: 'IAM user', at: [0, -2], info: 'Danh tính có **credential dài hạn**: password, tối đa 2 access key.' },
    { id: 'iamgroup', kind: 'role', label: 'IAM group', at: [2, -2], info: 'Tập hợp user để gắn policy một lần. Group không đăng nhập được và không dùng làm principal trong policy.' },
    { id: 'user', kind: 'user', label: 'Nhân viên', at: [-8.5, 3], info: 'Người trong công ty cần vào AWS.' },
    { id: 's3', kind: 'service', label: 'Bucket prod', at: [7.8, 1.5], info: 'Dữ liệu trong account Prod.' },
    { id: 'bpolicy', kind: 'guard', label: 'Bucket policy', at: [5.7, 1.5], info: 'Resource-based policy: gắn trên resource, có trường **Principal**.' },
    { id: 'approle', kind: 'role', label: 'Role cho EC2', at: [0, 1], info: 'Role gắn vào instance qua **instance profile**.' },
    { id: 'ec2', kind: 'ec2', label: 'App EC2', at: [2, 1], info: 'Ứng dụng dùng credential tạm thời lấy từ instance metadata.' },
    { id: 'sts', kind: 'service', label: 'AWS STS', at: [-5, 1], info: 'Security Token Service: cấp access key, secret key và **session token** có hạn.' },
    { id: 'xrole', kind: 'role', label: 'Role cross-account', at: [5.7, -1.5], info: 'Role trong Prod, trust policy cho phép principal từ account khác assume.' },
    { id: 'vendor', kind: 'ec2', label: 'Tool của đối tác', at: [-6.5, 7], info: 'Hệ thống SaaS cần đọc dữ liệu chi phí của bạn.' },
    { id: 'boundary', kind: 'guard', label: 'Permissions boundary', at: [0, 4], info: 'Trần quyền cho một user hoặc role.' },
    { id: 'devrole', kind: 'role', label: 'Role do dev tạo', at: [2.5, 4], info: 'Developer được tự tạo role, nhưng bắt buộc kèm boundary.' },
    { id: 'idp', kind: 'onprem', label: 'IdP công ty', at: [-8.5, 0], info: 'Active Directory, Okta, Entra ID... nói SAML 2.0 hoặc OIDC.' },
    { id: 'idc', kind: 'role', label: 'IAM Identity Center', at: [-4, -5], info: 'Một cổng đăng nhập cho mọi account trong organization.' },
    { id: 'org', kind: 'service', label: 'AWS Organizations', at: [-7, -5], info: 'Quản lý nhiều account theo cây Root → OU → account.' },
    { id: 'scp', kind: 'guard', label: 'SCP / RCP', at: [-1, -4.5], info: 'Guardrail cấp organization. Chỉ giới hạn, **không cấp** quyền.' },
    { id: 'ct', kind: 'monitor', label: 'AWS Control Tower', at: [0, -8.5], info: 'Dựng và giám sát landing zone nhiều account.' },
  ],
  lessons: [
    {
      id: 'identities',
      title: '1. Principal: root, user, group, role',
      body: `
## IAM làm gì
**IAM** trả lời: **ai** (principal) được làm **hành động** gì trên **resource** nào, trong **điều kiện** nào. IAM là dịch vụ global, không tính phí. Mặc định mọi thứ bị **từ chối**.

## Các loại danh tính
| Danh tính | Credential | Dùng cho |
|---|---|---|
| Root user | Email và password | Một số việc chỉ root làm được |
| IAM user | **Dài hạn**: password, access key | Trường hợp không dùng được role |
| IAM group | Không có | Gắn quyền cho nhiều user một lúc |
| IAM role | **Tạm thời**, lấy khi assume | Người qua federation, EC2, Lambda, account khác |

## Giới hạn hay gặp
- 5.000 IAM user mỗi account (không tăng được), 2 access key mỗi user, tối đa 8 thiết bị MFA.
- Một user thuộc tối đa 10 group. **Group không lồng group**.
- 10 managed policy mỗi user (tăng tới 20), 20 mỗi role (tăng tới 25). Managed policy tối đa 6.144 ký tự.

Công ty 8.000 nhân viên không thể tạo 8.000 IAM user. Đó là lý do có federation.

## Bảo vệ root
- Bật **MFA**, ưu tiên passkey hoặc security key.
- **Không tạo access key** cho root; không dùng root cho việc hằng ngày.
- Email nhóm, không gắn với một cá nhân.

Trong organization, có thể bật **centralized root access**: xoá hẳn password và access key root của member account, account mới tạo không có root credential. Việc đặc quyền được làm từ management account hoặc delegated administrator bằng phiên ngắn hạn.

## Best practice
Người → federation. Workload → role. Cấp **least privilege**, xoá credential không dùng. Còn phải dùng IAM user thì bật MFA.

## Ví dụ cụ thể
Một đội 5 người cùng quyền đọc log: tạo role hoặc group một lần, gắn policy một lần. Người thứ sáu vào đội chỉ cần thêm vào group; người rời đội gỡ ra. Gắn inline policy cho từng người sẽ phải sửa năm, sáu nơi mỗi lần đổi quyền.

## Mẹo đề thi
"Ứng dụng trên EC2 cần gọi DynamoDB" → **IAM role**, không bao giờ là access key ghi trong file hay AMI.

## Bẫy thường gặp
- Ghi group làm Principal trong bucket policy: không được.
- Nhiều người dùng chung một IAM user: mất khả năng truy vết.
`,
      focus: ['dev', 'iamuser', 'iamgroup'],
      adds: ['dev', 'iamuser', 'iamgroup', 'user'],
      flows: [
        { label: 'User dùng quyền của group', path: ['user', 'iamuser', 'iamgroup'], ok: true, note: 'Quyền của user là tổng policy trực tiếp và policy của các group.' },
      ],
    },
    {
      id: 'policy-eval',
      title: '2. Policy và cách AWS quyết định',
      body: `
## Cấu trúc một statement
| Trường | Ý nghĩa | Ví dụ |
|---|---|---|
| Effect | Allow hoặc Deny | Allow |
| Action | API | s3:GetObject |
| Resource | ARN | arn:aws:s3:::bao-cao/* |
| Condition | Điều kiện | aws:SourceVpce, aws:MultiFactorAuthPresent |
| Principal | Ai (chỉ có ở resource-based và trust policy) | ARN của account hoặc role |

## Loại policy
- **Identity-based**: gắn vào user, group, role. AWS managed, customer managed (tái dùng được) hoặc inline (dính 1-1).
- **Resource-based**: gắn trên resource như S3 bucket, SQS queue, SNS topic, KMS key, Lambda function, Secrets Manager secret.
- **Giới hạn trần**: SCP, RCP, permissions boundary, session policy. Chúng **không cấp** quyền.

## Thứ tự quyết định
1. Có **explicit Deny** ở bất kỳ đâu → từ chối.
2. Mọi lớp trần đang áp dụng (SCP, RCP, boundary, session) phải cho phép.
3. **Cùng account**: identity-based **hoặc** resource-based có Allow là đủ (hợp của hai bên).
4. **Khác account**: **cả hai** phải Allow: identity policy bên gọi và resource policy bên sở hữu.
5. Không có Allow nào → implicit deny.

Lớp trần với resource-based cấp thẳng cho user ARN hoặc session ARN trong cùng account có vài ngoại lệ; đề thi chủ yếu kiểm năm bước trên. **KMS key** đặc biệt: key policy phải cho phép thì IAM policy mới có tác dụng.

## Lỗi ARN hay gặp với S3
| Action | Resource đúng |
|---|---|
| s3:ListBucket | ARN của **bucket** |
| s3:GetObject, s3:PutObject | ARN của **object** (kết thúc bằng /*) |

## Ví dụ
Role có Allow s3:* nhưng bucket policy có Deny khi request không đến từ VPC endpoint của công ty. Gọi từ laptop: **bị chặn**, vì Deny thắng mọi Allow.

## Condition key đáng nhớ
aws:MultiFactorAuthPresent bắt MFA; aws:SourceIp giới hạn IP công cộng; aws:SecureTransport bắt HTTPS; aws:RequestedRegion giới hạn Region. Chú ý aws:SourceIp không có tác dụng khi request đi qua VPC endpoint: dùng aws:SourceVpc hoặc aws:SourceVpce.

## Mẹo đề thi
"Chỉ cho truy cập bucket từ account trong tổ chức, không phải liệt kê account" → điều kiện **aws:PrincipalOrgID** trong bucket policy.

## Bẫy thường gặp
- Nghĩ Allow cụ thể thắng Deny tổng quát. Không: Deny luôn thắng.
- NotPrincipal kết hợp Deny trên principal có boundary sẽ chặn nhầm; dùng điều kiện aws:PrincipalArn.
`,
      focus: ['iamuser', 'bpolicy', 's3'],
      adds: ['prod', 's3', 'bpolicy'],
      flows: [
        { label: 'Identity và resource policy cho phép', path: ['iamuser', 'bpolicy', 's3'], ok: true, note: 'Khác account nên cả hai phía đều phải Allow.' },
        { label: 'Explicit deny chặn', path: ['user', 'bpolicy'], ok: false, note: 'Request không thoả điều kiện, rơi vào statement Deny.' },
      ],
    },
    {
      id: 'roles-sts',
      title: '3. IAM role và STS',
      body: `
## Role có hai policy
| Policy | Trả lời |
|---|---|
| Trust policy | **Ai** được assume role |
| Permissions policy | Assume xong **làm được gì** |

Khi assume, **STS** cấp bộ ba access key, secret key, session token có hạn. Principal **bỏ quyền cũ** và chỉ còn quyền của role cho tới khi phiên hết.

## Thời hạn phiên
- AssumeRole: từ **15 phút** tới mức tối đa của role (đặt từ 1 đến **12 giờ**), mặc định 1 giờ.
- **Role chaining** (dùng phiên của role này assume role khác): tối đa **1 giờ**.

## Các API cần phân biệt
| API | Đầu vào |
|---|---|
| AssumeRole | Danh tính AWS (user hoặc role), có thể kèm MFA |
| AssumeRoleWithSAML | SAML assertion từ IdP doanh nghiệp |
| AssumeRoleWithWebIdentity | Token OIDC (ví dụ pipeline CI/CD) |
| GetSessionToken | IAM user lấy phiên tạm, thường để gắn MFA |

## Workload lấy credential
| Nơi chạy | Cách |
|---|---|
| EC2 | Instance profile, SDK đọc từ instance metadata (dùng IMDSv2) |
| Lambda | Execution role |
| ECS | Task role (khác task execution role dùng để kéo image và ghi log) |
| EKS | EKS Pod Identity hoặc IAM roles for service accounts |
| Server ngoài AWS | **IAM Roles Anywhere** với chứng chỉ X.509 |

SDK tự xoay credential, bạn không phải lưu gì.

## iam:PassRole
Muốn gắn một role cho EC2 hay Lambda, người tạo cần quyền **iam:PassRole**. Nếu cho PassRole trên mọi role, developer có thể gắn role admin vào instance rồi mượn quyền đó.

## Endpoint STS
Nên gọi endpoint STS **theo Region** để giảm độ trễ và không phụ thuộc một nơi.

## Mẹo đề thi
- "Temporary credentials" hoặc "không lưu access key" → role.
- "Server on-premises cần credential tạm, đã có PKI" → IAM Roles Anywhere.

## Bẫy thường gặp
- Role có permissions đúng nhưng trust policy không tin EC2 service → instance không assume được.
- Đặt phiên 12 giờ cho một chuỗi role chaining: lời gọi thất bại.
`,
      focus: ['approle', 'ec2', 'sts'],
      adds: ['approle', 'ec2', 'sts'],
      flows: [
        { label: 'EC2 nhận credential tạm và đọc S3', path: ['ec2', 'approle', 'sts', 's3'], ok: true, note: 'Không có access key nào nằm trên đĩa.' },
      ],
    },
    {
      id: 'cross-account',
      title: '4. Cross-account và bên thứ ba',
      body: `
## Hai cách cho account khác truy cập
| | Assume role | Resource-based policy |
|---|---|---|
| Quyền cũ của người gọi | **Mất** trong phiên | **Giữ nguyên** |
| Dịch vụ hỗ trợ | Mọi API mà role được cấp | Chỉ resource có policy (S3, SQS, SNS, Lambda, KMS...) |
| Cần làm | Trust policy bên đích + quyền sts:AssumeRole bên gọi | Policy bên đích + identity policy bên gọi |

Ví dụ: script ở Dev phải đọc bảng DynamoDB ở Dev **và** ghi vào bucket ở Prod trong cùng một lệnh. Nếu assume role Prod thì mất quyền đọc bảng ở Dev. Dùng **bucket policy** thì giữ được cả hai.

## Confused deputy và External ID
Đối tác SaaS phục vụ nhiều khách, dùng cùng một account AWS để assume role của từng khách. Kẻ xấu cũng là khách của đối tác, đưa **ARN role của bạn** cho đối tác, và đối tác vô tình thao tác trên account bạn.

Cách chặn: đối tác cấp cho mỗi khách một **External ID** riêng; trust policy của bạn yêu cầu điều kiện sts:ExternalId khớp. External ID **không phải mật khẩu**, giá trị của nó là do đối tác sinh và gắn với đúng khách hàng.

Với AWS service làm "deputy", dùng điều kiện aws:SourceArn hoặc aws:SourceAccount.

## Chia sẻ thay vì sao chép: AWS RAM
**Resource Access Manager** chia sẻ resource cho account khác hoặc cả OU: subnet, Transit Gateway, Route 53 Resolver rule, License configuration... Account nhận dùng resource mà không phải tạo bản riêng. RAM không tính phí.

## Phát hiện chia sẻ ngoài ý muốn
**IAM Access Analyzer** chỉ ra resource đang mở công khai hoặc cho principal ngoài account, organization.

## Truy vết
Đặt **role session name** hoặc source identity theo người dùng thật. CloudTrail ở account đích sẽ cho thấy ai đã assume role, nếu không mọi hành động đều trông như cùng một role vô danh.

## Mẹo đề thi
- "Cho công cụ bên thứ ba truy cập, an toàn nhất" → cross-account role với External ID, không tạo IAM user rồi gửi access key.
- "Tìm bucket hoặc role chia sẻ ra ngoài tổ chức" → IAM Access Analyzer.

## Bẫy thường gặp
- Trust policy tin cả account đối tác mà không có điều kiện.
- Quên rằng account bên gọi cũng phải cấp sts:AssumeRole cho principal của mình.
`,
      focus: ['vendor', 'xrole', 's3', 'bpolicy'],
      adds: ['xrole', 'vendor-acct', 'vendor'],
      flows: [
        { label: 'Đối tác assume role kèm External ID', path: ['vendor', 'sts', 'xrole', 's3'], ok: true, note: 'Trust policy kiểm account đối tác và External ID.' },
        { label: 'Thiếu hoặc sai External ID', path: ['vendor', 'sts', 'xrole'], ok: false, note: 'Điều kiện trong trust policy không khớp.' },
      ],
    },
    {
      id: 'boundary-abac',
      title: '5. Permissions boundary, session policy, ABAC',
      body: `
## Permissions boundary
Một managed policy đặt **trần** cho identity-based policy của user hoặc role (không áp dụng cho group). Quyền hiệu lực là **giao** của hai bên.

| Identity policy | Boundary | Hiệu lực |
|---|---|---|
| s3:*, iam:CreateUser | s3:*, ec2:* | chỉ s3:* |
| AdministratorAccess | dynamodb:* | chỉ dynamodb:* |
| (trống) | s3:* | không có gì |

## Uỷ quyền an toàn
Muốn developer tự tạo role cho Lambda mà không tự nâng quyền: cho phép iam:CreateRole và iam:AttachRolePolicy **với điều kiện iam:PermissionsBoundary** bằng boundary chuẩn, và Deny việc sửa hay gỡ boundary đó.

## Session policy
Truyền lúc assume role để **thu hẹp** riêng phiên đó. Ví dụ một role chung đọc nhiều bucket, ứng dụng multi-tenant cấp cho mỗi khách một phiên chỉ thấy thư mục của khách ấy.

## ABAC: phân quyền theo tag
Thay vì viết policy cho từng dự án, so tag của principal với tag của resource:

| | RBAC | ABAC |
|---|---|---|
| Cách làm | Mỗi vai trò một policy liệt kê resource | Một policy: aws:ResourceTag/project phải bằng aws:PrincipalTag/project |
| Thêm dự án mới | Sửa policy | Chỉ cần gắn tag |

Ví dụ 20 dự án × 3 vai trò: RBAC có thể cần 60 policy; ABAC chỉ cần 3. Điều kiện đi kèm: phải kiểm soát chặt ai được sửa tag.

Tag của người dùng federation truyền vào phiên bằng **session tags** (tối đa 50).

## Công cụ tinh chỉnh quyền
- **IAM Access Analyzer**: sinh policy từ lịch sử CloudTrail, kiểm tra cú pháp và best practice.
- **Last accessed information**: thấy service nào cấp mà không dùng.

## Phân biệt nhanh
SCP đặt trần cho cả account hoặc OU và do người quản organization gắn. Boundary đặt trần cho **một** user hoặc role và do admin trong account gắn.

## Mẹo đề thi
"Developer được tạo role nhưng không vượt quyền cho phép" → permissions boundary. "Cả account không ai được làm X" → SCP.

## Bẫy thường gặp
- Tưởng boundary cấp quyền.
- Cho tạo role có boundary nhưng quên cấm xoá boundary.
`,
      focus: ['boundary', 'devrole', 'iamuser'],
      adds: ['boundary', 'devrole'],
      flows: [
        { label: 'Trong trần: ghi log, đọc bảng', path: ['devrole', 'boundary', 's3'], ok: true, note: 'Cả permissions policy và boundary đều cho phép.' },
        { label: 'Vượt trần: sửa IAM', path: ['devrole', 'boundary'], ok: false, note: 'Boundary không chứa quyền IAM nên bị implicit deny.' },
      ],
    },
    {
      id: 'federation',
      title: '6. Federation và IAM Identity Center',
      body: `
## Vì sao federation
Nhân viên đã có tài khoản công ty. **Federation** cho họ dùng chính tài khoản đó để lấy credential tạm của AWS, khỏi tạo IAM user. Nghỉ việc, khoá ở IdP là hết đường vào.

## IAM Identity Center (tên cũ: AWS SSO)
Cách AWS khuyến nghị cho **workforce** vào nhiều account.

- Nguồn danh tính: thư mục riêng của Identity Center, **Active Directory** (AWS Managed Microsoft AD hoặc AD Connector), hoặc IdP ngoài qua **SAML 2.0**, đồng bộ user bằng SCIM.
- **Permission set**: bộ quyền chuẩn, gán cho group trên một hay nhiều account. Identity Center tạo role tương ứng ở từng account.
- **Organization instance** quản lý truy cập account; **account instance** chỉ phục vụ ứng dụng trong một account.
- Replicate được sang thêm Region (organization instance dùng IdP ngoài hoặc thư mục riêng, mã hoá bằng KMS customer managed key multi-Region; không hỗ trợ khi nguồn là Active Directory).

Ví dụ: 30 account, 3 nhóm. Tự làm SAML cho từng account phải dựng 30 provider và tới 90 role. Với Identity Center: nối IdP một lần, 3 permission set, gán theo nhóm.

## Ba thứ dễ lẫn
| Đối tượng | Dịch vụ |
|---|---|
| Nhân viên vào AWS account | IAM Identity Center |
| Một account lẻ, IdP SAML/OIDC | IAM identity provider + role |
| **Khách hàng** của ứng dụng web/mobile | Amazon Cognito (chặng bảo mật) |

## Active Directory trên AWS
| Lựa chọn | Đặc điểm |
|---|---|
| AWS Managed Microsoft AD | AD thật do AWS quản lý, tạo trust được với AD on-premises |
| AD Connector | Proxy chuyển xác thực về AD on-premises, không lưu user trên AWS |
| Simple AD | Thư mục nhỏ tương thích, không hỗ trợ trust (đã đóng với khách hàng mới) |

## MFA đặt ở đâu
Khi dùng IdP ngoài, MFA do IdP ép. Khi dùng thư mục của Identity Center hoặc AD qua Identity Center, bật MFA ngay trong Identity Center. Người dùng CLI đăng nhập bằng aws sso login để lấy credential tạm, không cần lưu access key trên laptop.

## Mẹo đề thi
"Single sign-on cho mọi account trong Organizations bằng Active Directory sẵn có" → IAM Identity Center nối với AD.

## Bẫy thường gặp
- Đồng bộ nhân viên thành IAM user.
- Dùng Cognito cho nhân viên vào AWS console.
`,
      focus: ['user', 'idp', 'idc', 'sts'],
      adds: ['idp', 'mgmt', 'idc'],
      flows: [
        { label: 'Đăng nhập qua IdP vào account Prod', path: ['user', 'idp', 'idc', 'sts', 'xrole'], ok: true, note: 'Permission set trở thành role trong account đích.' },
        { label: 'Nhân viên đã bị khoá ở IdP', path: ['user', 'idp'], ok: false, note: 'Không xác thực được nên không có phiên mới.' },
      ],
    },
    {
      id: 'organizations',
      title: '7. AWS Organizations',
      body: `
## Vì sao nhiều account
Mỗi account là một ranh giới: lỗi hay lộ key ở Dev không chạm Prod; quota và chi phí tách riêng. **Organizations** quản chúng theo cây **Root → OU → account**.

| Thành phần | Ý nghĩa |
|---|---|
| Management account | Tạo organization, trả tiền; chỉ một |
| Member account | Các account còn lại |
| OU | Nhóm account, lồng tối đa **5 cấp** dưới root |
| Delegated administrator | Member account được uỷ quyền quản một dịch vụ (GuardDuty, IAM...) |

Quota mặc định là **10 account** mỗi organization, xin tăng được.

## Hai chế độ tính năng
- **Consolidated billing**: chỉ gộp hoá đơn.
- **All features**: thêm SCP, RCP và các organization policy khác.

## Lợi ích chi phí
Một hoá đơn; mức dùng cộng dồn để đạt **bậc giá theo khối lượng**; Reserved Instance và Savings Plans **chia sẻ** được giữa các account.

Ví dụ: account A mua Reserved Instance nhưng đang không chạy instance khớp; account B có instance khớp thì được hưởng giá đó.

## Bố cục OU phổ biến
| OU | Chứa |
|---|---|
| Security | Log archive, security tooling |
| Infrastructure | Network, shared services |
| Workloads | Prod và non-prod |
| Sandbox | Thử nghiệm, giới hạn chặt |

Tổ chức OU theo **chức năng và mức kiểm soát**, không sao chép sơ đồ phòng ban.

## Organization policy ngoài SCP, RCP
Tag policy (chuẩn hoá tag), backup policy (lịch AWS Backup cho cả OU), declarative policy (ép cấu hình ở mức dịch vụ).

## Account mời và account tạo mới
Account tạo từ Organizations có sẵn một role quản trị cho management account assume vào. Account **được mời** thì không có; muốn quản tương tự phải tự tạo role đó.

## Mẹo đề thi
- "Một hoá đơn, hưởng giảm giá theo tổng mức dùng" → consolidated billing.
- "Gom CloudTrail của mọi account" → **organization trail** ghi vào bucket ở account log archive.

## Bẫy thường gặp
- Chạy workload trong management account: không guardrail nào che được.
- Nghĩ tách account thay thế được phân quyền IAM bên trong account.
`,
      focus: ['org', 'mgmt', 'ou', 'dev', 'prod'],
      adds: ['ou', 'org'],
      flows: [
        { label: 'Organizations quản account trong OU', path: ['org', 'ou', 'prod'], ok: true, note: 'Policy gắn ở OU được thừa hưởng xuống account.' },
      ],
    },
    {
      id: 'scp-rcp',
      title: '8. SCP và RCP',
      body: `
## Hai loại guardrail
| | SCP | RCP |
|---|---|---|
| Giới hạn | **Principal** (user, role) trong member account | **Resource** trong member account |
| Chặn được người ngoài organization | Không | **Có** |
| Dịch vụ | Mọi dịch vụ | Một danh sách hỗ trợ (S3, KMS, SQS, STS, Secrets Manager, DynamoDB...) |
| Cỡ tối đa | 10.240 ký tự | 5.120 ký tự |

## Quy tắc phải thuộc
- **Không cấp quyền**. Vẫn cần IAM policy.
- **Không tác động management account**.
- Áp dụng cả **root user** của member account.
- **Không** giới hạn **service-linked role**.
- Quyền phải được cho phép ở **mọi cấp** từ root xuống account.
- Mặc định có FullAWSAccess; gỡ nó mà không thay thế thì mọi thứ bị chặn.

## Hai chiến lược
| Deny list (phổ biến) | Allow list |
|---|---|
| Giữ FullAWSAccess, thêm Deny những gì cấm | Gỡ FullAWSAccess, chỉ Allow dịch vụ được dùng |

## Ví dụ
| Yêu cầu | Cách làm |
|---|---|
| Chỉ dùng Region Singapore | SCP Deny khi aws:RequestedRegion khác, chừa dịch vụ global như IAM |
| Không ai tắt được CloudTrail | SCP Deny cloudtrail:StopLogging, DeleteTrail |
| Không bucket nào nhận truy cập từ ngoài tổ chức | RCP Deny khi aws:PrincipalOrgID khác (chừa AWS service principal) |

Ví dụ tính quyền: SCP cho ec2 và s3, IAM policy cho s3 và rds. Hiệu lực chỉ còn **s3**.

## Khi bị từ chối
Thông báo AccessDenied thường ghi loại policy gây ra. Hãy đọc nó trước khi sửa IAM policy: nếu nguyên nhân là SCP thì chỉ người quản organization sửa được, và IAM policy rộng tới đâu cũng vô ích.

## Mẹo đề thi
- "Ngay cả administrator của account cũng không được..." → SCP.
- "Bất kể bucket policy viết gì" → RCP (hoặc S3 Block Public Access nếu chỉ nói về public).

## Bẫy thường gặp
- Dùng SCP để cấp quyền.
- Gắn SCP mới thẳng vào root mà không thử trên một OU test.
`,
      focus: ['scp', 'ou', 'dev', 'prod'],
      adds: ['scp'],
      flows: [
        { label: 'Role được SCP cho phép', path: ['devrole', 'scp', 's3'], ok: true, note: 'IAM Allow và SCP Allow cùng thoả.' },
        { label: 'Admin của Dev bị SCP chặn', path: ['iamuser', 'scp'], ok: false, note: 'AdministratorAccess không vượt được Deny của SCP.' },
      ],
    },
    {
      id: 'control-tower',
      title: '9. AWS Control Tower',
      body: `
## Bài toán
Tự dựng organization, OU, SCP, logging, SSO cho hàng chục account rất tốn công và dễ lệch. **Control Tower** dựng sẵn một **landing zone** theo best practice, chạy trên Organizations, IAM Identity Center, CloudTrail, Config.

## Thành phần
- **Landing zone**: môi trường nhiều account chuẩn, có account log archive và audit.
- **Account Factory**: tạo account mới theo khuôn, có sẵn baseline.
- **Controls** (trước gọi là guardrail), áp cho **cả OU**.
- **Dashboard**: trạng thái tuân thủ.

## Ba kiểu control
| Kiểu | Làm gì | Cài bằng |
|---|---|---|
| Preventive | Cấm hành động vi phạm | SCP, RCP, declarative policy |
| Detective | Phát hiện resource sai cấu hình, cảnh báo | AWS Config rule |
| Proactive | Kiểm trước khi tạo, không đạt thì không provision | CloudFormation hook |

Proactive control chỉ áp dụng cho resource tạo qua **CloudFormation**. Detective control **không chặn**, chỉ báo.

Về mức khuyến nghị: mandatory, strongly recommended, elective. Từ landing zone 4.0, mandatory control không còn tự bật mặc định.

## Ví dụ chọn
| Yêu cầu đề | Chọn |
|---|---|
| Ngăn tạo resource ngoài Region cho phép | Preventive control |
| Biết account nào có bucket public | Detective control |
| Template thiếu mã hoá thì không được deploy | Proactive control |

## Control Tower hay tự làm với Organizations
| Control Tower | Organizations + SCP thủ công |
|---|---|
| Nhanh, chuẩn hoá, có dashboard | Linh hoạt tối đa, tự vận hành |

Management account cũng là ngoại lệ: control không chặn root và admin ở đó.

## Account có sẵn
Không cần làm lại từ đầu: account và OU đang tồn tại trong organization có thể được **enroll, register** vào Control Tower để nhận control. Khi ai đó sửa tay SCP hay cấu hình do Control Tower quản, hệ thống báo **drift** để bạn khôi phục.

## Mẹo đề thi
"Thiết lập môi trường nhiều account mới, theo best practice, **ít công nhất**" → Control Tower.

## Bẫy thường gặp
- Nghĩ Control Tower thay thế Organizations; nó chạy **trên** Organizations.
- Chọn Config rule một mình khi đề yêu cầu **ngăn chặn**.
`,
      focus: ['ct', 'org', 'ou', 'scp'],
      adds: ['ct'],
      flows: [
        { label: 'Control Tower áp control xuống OU', path: ['ct', 'scp', 'ou'], ok: true, note: 'Preventive control được cài thành SCP hoặc RCP.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'leaked-key',
      title: 'Lộ access key',
      question: 'Access key bị đẩy lên repo công khai. Thiệt hại phụ thuộc vào đâu?',
      steps: [
        {
          label: 'IAM user có quyền rộng',
          failed: [],
          flows: [{ label: 'Kẻ lạ dùng key đọc dữ liệu', path: ['iamuser', 's3'], ok: true, note: 'Key dài hạn còn hiệu lực cho tới khi bạn tắt.' }],
          explanation: 'Không có hạn dùng. Ai cầm key đều là user đó.',
        },
        {
          label: 'Có SCP chặn ngoài Region và dịch vụ cấm',
          failed: [],
          flows: [{ label: 'Tạo máy đào coin ở Region lạ', path: ['iamuser', 'scp'], ok: false, note: 'SCP từ chối dù user có quyền EC2.' }],
          explanation: 'Guardrail thu hẹp phạm vi thiệt hại nhưng không thu hồi key.',
        },
        {
          label: 'Vô hiệu key, chuyển sang role',
          failed: ['iamuser'],
          flows: [{ label: 'Ứng dụng dùng role của EC2', path: ['ec2', 'approle', 'sts', 's3'], ok: true, note: 'Credential tạm, tự xoay.' }],
          explanation: 'Tắt và xoá key, rà CloudTrail xem key đã làm gì, rồi thay bằng role để không còn gì dài hạn để lộ.',
        },
      ],
    },
    {
      id: 'offboarding',
      title: 'Nhân viên nghỉ việc',
      question: 'Có 20 account. Thu hồi quyền của một người thế nào cho chắc?',
      steps: [
        {
          label: 'Federation qua Identity Center',
          failed: [],
          flows: [{ label: 'Đang làm việc', path: ['user', 'idp', 'idc', 'sts', 'xrole'], ok: true, note: 'Một danh tính cho mọi account.' }],
          explanation: 'Quyền đến từ group ở IdP và permission set.',
        },
        {
          label: 'Khoá ở IdP',
          failed: [],
          flows: [{ label: 'Không đăng nhập được nữa', path: ['user', 'idp'], ok: false, note: 'Không lấy được phiên mới.' }],
          explanation: 'Làm một lần cho cả 20 account. Phiên role đang mở vẫn sống tới khi hết hạn, có thể thu hồi phiên nếu khẩn cấp.',
        },
        {
          label: 'Nếu lại có IAM user riêng',
          failed: ['idp'],
          flows: [{ label: 'Key cũ vẫn chạy', path: ['user', 'iamuser', 's3'], ok: true, note: 'IdP không biết tới user này.' }],
          explanation: 'Sa bàn đánh dấu ✕ IdP để mô phỏng con đường không đi qua nó: mỗi IAM user là một cửa phải nhớ đóng tay ở từng account.',
        },
      ],
    },
    {
      id: 'scp-surprise',
      title: 'Admin mà vẫn Access Denied',
      question: 'Role có AdministratorAccess nhưng bị từ chối. Tìm ở đâu?',
      steps: [
        {
          label: 'Chỉ có IAM policy',
          failed: ['scp'],
          flows: [{ label: 'Admin làm được mọi việc', path: ['xrole', 's3'], ok: true, note: 'Chưa có lớp trần nào.' }],
          explanation: 'Sa bàn đánh dấu ✕ để biểu thị chưa gắn SCP.',
        },
        {
          label: 'Gắn SCP vào OU',
          failed: [],
          flows: [{ label: 'Bị chặn', path: ['xrole', 'scp'], ok: false, note: 'Một cấp phía trên không cho phép.' }],
          explanation: 'Kiểm theo thứ tự: explicit deny, SCP của root/OU/account, RCP, permissions boundary, session policy. Sửa IAM policy trong account không giải quyết được.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'iam-q01',
      domain: 1,
      stem: 'Ứng dụng trên EC2 cần ghi vào một bảng DynamoDB. Cách cấp quyền nào đúng?',
      options: [
        'Gắn IAM role có quyền trên bảng đó vào instance',
        'Lưu access key của một IAM user trong file cấu hình',
        'Nhúng access key vào AMI để mọi instance có sẵn',
        'Đưa access key vào user data khi khởi động máy',
      ],
      answer: [0],
      why: [
        'Credential tạm, tự xoay, đúng least privilege.',
        'Credential dài hạn nằm trên đĩa, phải tự xoay.',
        'Lộ cho mọi ai dùng được AMI.',
        'User data đọc được từ instance và console.',
      ],
    },
    {
      id: 'iam-q02',
      domain: 1,
      stem: 'Công ty dùng Active Directory on-premises, muốn nhân viên đăng nhập một lần vào 40 account trong Organizations. Ít vận hành nhất?',
      options: [
        'Tạo IAM user cho từng nhân viên trong mỗi account',
        'Bật IAM Identity Center và nối với Active Directory',
        'Tạo Cognito user pool rồi đồng bộ user từ AD sang',
        'Cấu hình SAML provider và role riêng ở từng account',
      ],
      answer: [1],
      why: [
        'Hàng nghìn credential dài hạn phải quản.',
        'Một nơi quản lý permission set cho mọi account.',
        'Cognito dành cho khách hàng của ứng dụng.',
        'Chạy được nhưng phải lặp cấu hình 40 lần.',
      ],
    },
    {
      id: 'iam-q03',
      domain: 1,
      stem: 'Không ai trong các member account, kể cả root, được tắt CloudTrail. Chọn gì?',
      options: [
        'Gắn IAM policy Deny cho tất cả IAM user hiện có',
        'Đặt permissions boundary cho mọi role quản trị',
        'Gắn SCP Deny các action tắt và xoá trail vào OU',
        'Tạo CloudWatch alarm khi có người gọi StopLogging',
      ],
      answer: [2],
      why: [
        'Không tác động root và admin có thể gỡ.',
        'Không áp dụng cho root và phải gắn từng role.',
        'SCP chặn cả root của member account, account không tự gỡ được.',
        'Chỉ phát hiện, không ngăn.',
      ],
    },
    {
      id: 'iam-q04',
      domain: 1,
      stem: 'Nhà cung cấp SaaS cần đọc dữ liệu trong account của bạn. Cách an toàn nhất?',
      options: [
        'Tạo IAM user, gửi access key cho họ và đổi định kỳ',
        'Gửi cho họ password của một IAM user chỉ có quyền đọc',
        'Mở bucket policy cho Principal là mọi người, chỉ đọc',
        'Tạo role cho account của họ, yêu cầu External ID',
      ],
      answer: [3],
      why: [
        'Credential dài hạn nằm ở bên ngoài.',
        'Vẫn là credential dài hạn, lại không hợp cho hệ thống tự động.',
        'Công khai dữ liệu cho cả internet.',
        'Credential tạm và chống được confused deputy.',
      ],
    },
    {
      id: 'iam-q05',
      domain: 1,
      stem: 'Script ở account A phải đọc bảng DynamoDB ở A và ghi file vào bucket ở account B trong cùng phiên. Chọn gì?',
      options: [
        'Thêm bucket policy ở B cho role của script, kèm IAM policy ở A',
        'Cho script assume một role ở B chỉ có quyền ghi bucket',
        'Gắn SCP ở account B để cấp quyền ghi cho account A',
        'Đặt permissions boundary ở A cho phép ghi vào bucket B',
      ],
      answer: [0],
      why: [
        'Giữ nguyên quyền của A và được thêm quyền trên bucket B.',
        'Assume role thì mất quyền đọc bảng ở A trong phiên đó.',
        'SCP không cấp quyền.',
        'Boundary chỉ giới hạn, không cấp.',
      ],
    },
    {
      id: 'iam-q06',
      domain: 1,
      stem: 'Developer cần tự tạo role cho Lambda nhưng không được tạo role mạnh hơn mức cho phép. Làm gì?',
      options: [
        'Cấp IAMFullAccess rồi rà soát CloudTrail hằng tuần',
        'Cho tạo role với điều kiện bắt buộc gắn permissions boundary',
        'Đưa developer vào group chỉ có quyền xem IAM',
        'Gắn RCP cấm mọi thao tác tạo role trong account',
      ],
      answer: [1],
      why: [
        'Phát hiện muộn, không ngăn leo quyền.',
        'Role tạo ra bị giới hạn trần, developer vẫn tự làm việc.',
        'Không tạo được role nào.',
        'Chặn hết nhu cầu, và RCP không dành cho việc này.',
      ],
    },
    {
      id: 'iam-q07',
      domain: 1,
      stem: 'Bucket chỉ được truy cập bởi principal thuộc organization của công ty, kể cả khi sau này thêm account mới. Dùng gì trong bucket policy?',
      options: [
        'Liệt kê ARN của từng account vào Principal',
        'Điều kiện aws:SourceIp theo dải IP văn phòng',
        'Điều kiện aws:PrincipalOrgID bằng ID organization',
        'Điều kiện aws:RequestedRegion bằng Region hiện tại',
      ],
      answer: [2],
      why: [
        'Phải sửa mỗi khi có account mới.',
        'Lọc theo mạng, không theo tổ chức.',
        'Một điều kiện bao mọi account hiện tại và tương lai.',
        'Lọc theo Region, không theo danh tính.',
      ],
    },
    {
      id: 'iam-q08',
      domain: 1,
      stem: 'SCP gắn vào OU chỉ cho phép ec2:* và s3:*. Một role trong account thuộc OU có policy cho phép s3:* và rds:*. Role làm được gì?',
      options: [
        'Cả EC2, S3 lẫn RDS',
        'Cả EC2 lẫn S3',
        'S3 và RDS',
        'Chỉ S3',
      ],
      answer: [3],
      why: [
        'Không lớp nào cho đủ cả ba.',
        'SCP không cấp quyền EC2 cho role.',
        'RDS không được SCP cho phép.',
        'Giao của SCP và identity policy chỉ có S3.',
      ],
    },
    {
      id: 'iam-q09',
      domain: 1,
      stem: 'Công ty muốn dựng môi trường nhiều account mới theo best practice, có sẵn logging tập trung và guardrail. Ít công nhất?',
      options: [
        'Dùng AWS Control Tower để tạo landing zone',
        'Tự viết CloudFormation tạo account và mọi SCP',
        'Bật consolidated billing và giao mỗi nhóm tự cấu hình',
        'Dùng một account duy nhất và tách bằng tag, IAM',
      ],
      answer: [0],
      why: [
        'Landing zone, Account Factory và control có sẵn.',
        'Làm được nhưng tự xây và bảo trì.',
        'Không có guardrail hay logging chung.',
        'Không có ranh giới cách ly giữa các môi trường.',
      ],
    },
    {
      id: 'iam-q10',
      domain: 1,
      stem: 'Đội bảo mật yêu cầu resource CloudFormation không đạt chuẩn mã hoá thì không được tạo. Loại control nào của Control Tower?',
      options: [
        'Detective control dựa trên AWS Config rule',
        'Proactive control dựa trên CloudFormation hook',
        'Control mức elective dựa trên tag policy',
        'Dashboard tuân thủ kèm thông báo qua email',
      ],
      answer: [1],
      why: [
        'Phát hiện sau khi resource đã tồn tại.',
        'Kiểm trước khi provision và chặn nếu không đạt.',
        'Elective là mức khuyến nghị, không phải cơ chế kiểm trước.',
        'Chỉ hiển thị và báo.',
      ],
    },
    {
      id: 'iam-q11',
      domain: 1,
      stem: 'Server ngoài AWS đã có chứng chỉ X.509 từ PKI công ty cần gọi AWS API mà không lưu access key. Chọn gì?',
      options: [
        'IAM Roles Anywhere',
        'Amazon Cognito user pool',
        'IAM user có MFA ảo',
        'Instance profile',
      ],
      answer: [0],
      why: [
        'Đổi chứng chỉ lấy credential tạm của role.',
        'Xác thực người dùng ứng dụng, không cấp credential cho server theo PKI.',
        'Vẫn là credential dài hạn.',
        'Chỉ gắn được cho EC2.',
      ],
    },
    {
      id: 'iam-q12',
      domain: 1,
      stem: 'Chọn HAI phát biểu đúng về service control policy.',
      options: [
        'SCP cấp quyền cho user chưa có IAM policy',
        'SCP không giới hạn principal trong management account',
        'SCP giới hạn được cả service-linked role',
        'SCP giới hạn được root user của member account',
        'SCP chặn được user của account ngoài organization',
      ],
      answer: [1, 3],
      why: [
        'SCP chỉ đặt trần, không cấp.',
        'Management account luôn được miễn.',
        'Service-linked role không bị SCP tác động.',
        'Root của member account cũng chịu SCP.',
        'Principal bên ngoài không chịu SCP của bạn; cần RCP hoặc resource policy.',
      ],
    },
    {
      id: 'iam-q13',
      domain: 1,
      stem: 'Công ty có hàng chục dự án, mỗi người chỉ được thao tác resource của dự án mình, không muốn sửa policy mỗi khi có dự án mới. Chọn gì?',
      options: [
        'Mỗi dự án một IAM policy liệt kê ARN resource',
        'Mỗi người một inline policy do admin cập nhật',
        'Một policy so tag dự án của principal với tag resource',
        'Một permissions boundary cho phép mọi resource',
      ],
      answer: [2],
      why: [
        'Phải viết thêm policy cho mỗi dự án.',
        'Khó quản và dễ sai.',
        'Đây là ABAC: dự án mới chỉ cần gắn tag đúng.',
        'Boundary không cấp quyền và không phân tách dự án.',
      ],
    },
    {
      id: 'iam-q14',
      domain: 1,
      stem: 'Chọn HAI việc nên làm để bảo vệ root user của một account.',
      options: [
        'Tạo access key cho root để script dùng khi cần',
        'Bật MFA cho root user',
        'Dùng root làm việc hằng ngày để khỏi thiếu quyền',
        'Chia sẻ password root cho cả đội vận hành',
        'Không tạo access key cho root, xoá nếu đang có',
      ],
      answer: [1, 4],
      why: [
        'Key root có toàn quyền, rủi ro cao nhất.',
        'Lớp bảo vệ bắt buộc phải có.',
        'Trái least privilege.',
        'Mất khả năng truy vết và kiểm soát.',
        'Loại bỏ credential dài hạn nguy hiểm nhất.',
      ],
    },
  ],
};
