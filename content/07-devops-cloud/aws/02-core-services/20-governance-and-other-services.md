---
title: "Quản trị nhiều account, vận hành, chi phí và các dịch vụ còn lại"
status: done
---

# Quản trị nhiều account, vận hành, chi phí và các dịch vụ còn lại

> [!summary]
> Account là ranh giới cách ly chắc nhất trên AWS: quyền, quota, hoá đơn và thiệt hại đều dừng ở đó. Vì vậy tổ chức nào lớn lên cũng tách nhiều account, và phần lớn bài này là cách giữ chúng theo cùng một chuẩn. Phần cuối gom các dịch vụ ít gặp hơn mà đề SAA vẫn hỏi.

## Mục lục

- [Vì sao tách nhiều account](#vì-sao-tách-nhiều-account)
- [SCP: trần quyền, không phải quyền](#scp-trần-quyền-không-phải-quyền)
- [Control Tower](#control-tower)
- [Hạ tầng bằng code](#hạ-tầng-bằng-code)
- [Systems Manager và công cụ vận hành](#systems-manager-và-công-cụ-vận-hành)
- [Chi phí](#chi-phí)
- [Compute còn lại](#compute-còn-lại)
- [AI, frontend và mobile](#ai-frontend-và-mobile)
- [Tình huống thiết kế](#tình-huống-thiết-kế)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Vì sao tách nhiều account

Dev và prod chung một account: một script dev xoá nhầm theo tag, một bài load test dùng hết quota Lambda concurrency của prod, và không ai biết hoá đơn tăng do đội nào. IAM policy giảm được rủi ro đầu nhưng không giải quyết được hai cái sau. Tách account thì cả ba tự hết.

```mermaid
flowchart TD
    R[Root] --> S[OU Security]
    R --> W[OU Workloads]
    S --> L[Account log archive]
    S --> A[Account audit]
    W --> P[OU Prod]
    W --> D[OU Dev]
```

Management account có quyền trên tất cả và **không bị SCP giới hạn**, nên để trống, không chạy gì ở đó.

## SCP: trần quyền, không phải quyền

SCP không cho ai quyền gì. Nó khoanh vùng mà IAM policy trong account được phép hoạt động. Một hành động chạy được khi *mọi* cấp từ root qua các OU tới account đều cho phép, và IAM policy cũng cho phép.

- **Consolidated billing**: một hoá đơn, gộp usage để được giá theo bậc, chia sẻ Savings Plans và Reserved Instance.
- **SCP**: trần quyền tối đa cho principal trong account. Không cấp quyền. **Không** áp cho management account. Quyền hiệu lực là phần giao của SCP, IAM policy (và boundary). Mỗi target gắn tối đa 10 SCP, mỗi SCP tối đa 10.240 ký tự.
- **RCP** (resource control policy): trần quyền trên **resource** (ví dụ chặn principal ngoài tổ chức đọc S3).
- **Declarative policy** cưỡng chế cấu hình dịch vụ. **Tag policy**, **backup policy**.
- **Delegated administrator** đưa quản trị dịch vụ bảo mật ra khỏi management account.

Mặc định mọi nơi gắn `FullAWSAccess`. Có hai cách dùng: giữ nó và thêm các câu `Deny` (phổ biến, dễ quản), hoặc gỡ nó và liệt kê dịch vụ được dùng (chặt, tốn công). Gỡ `FullAWSAccess` mà không gắn gì thay thế thì cả OU bị khoá.

Ví dụ khoá Region:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Deny",
    "NotAction": ["iam:*", "organizations:*", "route53:*", "cloudfront:*", "sts:*", "support:*"],
    "Resource": "*",
    "Condition": { "StringNotEquals": { "aws:RequestedRegion": ["ap-southeast-1"] } }
  }]
}
```

`NotAction` là phần dễ sai. IAM, CloudFront, Route 53 là dịch vụ global, API nằm ở `us-east-1`. Quên loại trừ thì không ai tạo được role nữa. Thử trên một OU có account thí nghiệm trước, và đọc CloudTrail xem có gì bị từ chối.

SCP giới hạn **principal** trong tổ chức. Muốn giới hạn người *ngoài* chạm vào tài nguyên của mình thì dùng RCP. SCP không áp cho service-linked role.

## Control Tower

Dựng **landing zone** nhiều account theo best practice trên Organizations: account log archive và audit, Identity Center, CloudTrail, Config. **Controls** có ba loại: preventive (SCP, RCP), detective (Config rule), proactive (CloudFormation hook). **Account Factory** tạo account chuẩn hoá. Đề nói "thiết lập nhanh nhiều account tuân thủ" thì chọn Control Tower.

Ba loại control hoạt động ở ba thời điểm: proactive kiểm template *trước khi* tạo, preventive chặn *lúc gọi* API, detective báo *sau khi* đã có. Loại càng sớm càng tốt nhưng proactive chỉ thấy những gì đi qua CloudFormation.

## Hạ tầng bằng code

- **Template** → **stack**. **Change set** xem trước thay đổi. Lỗi thì tự rollback.
- **StackSets**: triển khai nhiều account, region. **Drift detection**: phát hiện sửa tay.
- `DeletionPolicy: Retain` hoặc `Snapshot` để không mất dữ liệu khi xoá stack.

```yaml
AWSTemplateFormatVersion: '2010-09-09'
Resources:
  Assets:
    Type: AWS::S3::Bucket
    DeletionPolicy: Retain
    UpdateReplacePolicy: Retain
    Properties:
      VersioningConfiguration: { Status: Enabled }
Outputs:
  BucketName:
    Value: !Ref Assets
```

- **AWS CDK** sinh ra CloudFormation, nằm **ngoài phạm vi đề**. Terraform: [terraform](../../../07-devops-cloud/terraform/01-terraform.md).
- **Service Catalog**: danh mục sản phẩm (template) đã duyệt để người dùng tự triển khai với quyền hạn chế.

CloudFormation nhớ trạng thái *nó đã tạo*, không phải trạng thái thật. Sửa tay trong console rồi cập nhật template thì có thể bị ghi đè, hoặc cập nhật thất bại. Đọc change set trước khi chạy và để ý cột **Replacement**: `True` trên một database nghĩa là tạo database mới rỗng rồi xoá cái cũ. Đổi tên một tài nguyên cũng thường gây thay thế. Database và bucket luôn đặt `DeletionPolicy: Retain` hoặc `Snapshot`, cùng `UpdateReplacePolicy`.

Stack kẹt ở `UPDATE_ROLLBACK_FAILED` là do bước quay lui cũng lỗi, thường vì ai đó đã xoá tay một tài nguyên. Sửa nguyên nhân rồi `continue-update-rollback`, có thể bỏ qua tài nguyên hỏng.

## Systems Manager và công cụ vận hành

| Tính năng | Làm gì |
|---|---|
| Session Manager | shell vào EC2 không mở port 22, không bastion, log được |
| Run Command | chạy lệnh trên nhiều máy |
| Patch Manager | patch theo baseline và maintenance window |
| State Manager, Automation | giữ cấu hình, chạy runbook |
| Inventory, Parameter Store | kiểm kê, cấu hình |

Instance cần SSM Agent, IAM role và đường ra (internet, NAT hoặc VPC endpoint). Change Manager, Incident Manager, Application Manager không còn nhận khách mới.

Công cụ khác:

- **AWS Health Dashboard**: sự cố và bảo trì ảnh hưởng tới **account của bạn**, đẩy sang EventBridge được.
- **Trusted Advisor**: kiểm tra cost, performance, security, resilience, service limit (đủ bộ check cần gói support trả phí).
- **Well-Architected Tool**: tự đánh giá workload theo 6 pillar.
- **Compute Optimizer**: gợi ý rightsizing EC2, Auto Scaling group, EBS, Lambda, ECS Fargate, RDS theo metric.
- **License Manager**: theo dõi, giới hạn license BYOL.
- **AWS Auto Scaling**: scaling plan cho nhiều loại resource.
- **Management Console** và **AWS CLI**: CLI ưu tiên credential tạm (`aws sso login`).

Session Manager hoạt động ngược với SSH: **agent trong máy gọi ra** AWS và giữ kết nối đó, còn phiên làm việc đi ngược về. Vì vậy không cần mở cổng nào, không cần public IP, quyền vào máy là quyền IAM, và phiên được ghi log. Máy không hiện trong danh sách thì kiểm ba thứ: role có `AmazonSSMManagedInstanceCore`, máy có đường ra tới endpoint SSM, agent đang chạy.

## Chi phí

| Công cụ | Trả lời |
|---|---|
| Cost Explorer | đã tiêu gì, xu hướng, dự báo, gợi ý Savings Plans |
| Budgets | cảnh báo khi vượt ngưỡng cost, usage, coverage, có thể chạy action |
| Cost and Usage Report (nay xuất qua **Data Exports**) | dữ liệu chi tiết nhất vào S3 để query bằng Athena |
| Cost Anomaly Detection | phát hiện chi tiêu bất thường |
| Cost allocation tags | chia chi phí theo team, dự án (phải activate) |

**Savings Plans** cam kết USD mỗi giờ trong 1 hoặc 3 năm: **Compute** (EC2, Fargate, Lambda, linh hoạt nhất), **EC2 Instance** (rẻ hơn, khoá family và region), **SageMaker AI**, **Database**. Chi tiết: [pricing](../01-foundation/04-pricing-and-billing-basics.md), [cost optimization](../03-architecture-patterns/05-cost-optimization.md).

Budgets **không chặn** tiêu tiền, nó chỉ báo, và dữ liệu chi phí trễ vài giờ tới một ngày. Muốn chặn thì gắn budget action hoặc SCP. Cost allocation tag chỉ có tác dụng từ lúc kích hoạt trở đi, nên bật sớm dù chưa dùng.

Những khoản hay gây bất ngờ: NAT Gateway tính theo GB, dữ liệu giữa các AZ, log nạp vào CloudWatch, snapshot và volume không ai dùng, IPv4 public, phiên bản cũ của object S3, và RDS hay EKS quá hạn hỗ trợ.

## Compute còn lại

| Dịch vụ | Dùng khi |
|---|---|
| **AWS Batch** | job hàng loạt có queue, tự cấp EC2/Spot/Fargate, chạy quá giới hạn thời gian của Lambda |
| **Elastic Beanstalk** | upload code web, AWS dựng EC2, ALB, Auto Scaling, bạn vẫn kiểm soát resource |
| **Serverless Application Repository** | chia sẻ, triển khai ứng dụng serverless đóng gói sẵn |
| **Outposts** | hạ tầng AWS đặt trong data center của bạn (data residency, độ trễ thấp) |
| **Local Zones** | compute gần thành phố lớn |
| **Wavelength** | compute trong mạng 5G của nhà mạng |
| **VMware Cloud on AWS** | chạy VMware trên AWS (nay do Broadcom bán, AWS có thêm Amazon Elastic VMware Service) |

**Batch** đáng chú ý nhất: đẩy hàng nghìn job vào hàng đợi, nó tự tính cần máy loại nào, bật Spot, chạy, rồi tắt về 0. Job phải chịu được gián đoạn, nên lưu tiến độ ra S3. **Beanstalk** chỉ là lớp dựng sẵn EC2, ALB, ASG cho bạn, và bạn vẫn chịu trách nhiệm với các tài nguyên đó.

Outposts, Local Zones, Wavelength khác nhau ở *chỗ đặt máy*: trong nhà bạn, trong thành phố, trong mạng của nhà mạng. Chỉ cần tới khi có yêu cầu dữ liệu tại chỗ hoặc latency vài mili giây.

## AI, frontend và mobile

| Đầu vào và nhu cầu | Dịch vụ |
|---|---|
| Ảnh, video: nhận diện vật, mặt, kiểm duyệt | Rekognition |
| Tài liệu scan: trích chữ, bảng, form | Textract |
| Văn bản: sentiment, entity, PII | Comprehend |
| Dịch ngôn ngữ | Translate |
| Văn bản thành giọng nói | Polly |
| Giọng nói thành văn bản | Transcribe |
| Chatbot hội thoại | Lex |
| Tự train, deploy model | SageMaker AI |

Một vài tính năng con đã ngừng nhận khách mới (ví dụ Comprehend topic modeling, một số tính năng Rekognition streaming, nhiều công cụ của SageMaker AI như Ground Truth, Model Monitor).

- **Amplify**: build, host web/mobile fullstack với Git, auth, API.
- **Device Farm**: test app trên thiết bị và browser thật.

## Tình huống thiết kế

### Công ty mở rộng từ 1 lên 30 account

1. Bật Organizations, giữ management account trống.
2. Control Tower dựng landing zone: log archive, audit, Identity Center.
3. OU theo môi trường, SCP chặn region không dùng, cấm tắt CloudTrail, cấm dùng root.
4. Account Factory cấp account mới, StackSets triển khai baseline.
5. Cost allocation tag và tag policy, Budgets theo account.

```bash
aws budgets create-budget --account-id 123456789012 \
  --budget '{"BudgetName":"monthly","BudgetLimit":{"Amount":"500","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST"}' \
  --notifications-with-subscribers '[{"Notification":{"NotificationType":"FORECASTED","ComparisonOperator":"GREATER_THAN","Threshold":100},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"team@example.com"}]}]'
```

### Vận hành EC2 private không bastion

Instance profile có `AmazonSSMManagedInstanceCore`, VPC endpoint cho `ssm`, `ssmmessages` (và `ec2messages` với agent cũ), rồi:

```bash
aws ssm start-session --target i-0123456789abcdef0
aws ssm send-command --document-name AWS-RunShellScript \
  --targets Key=tag:Env,Values=prod \
  --parameters 'commands=["uptime"]'
```

### Đội phát triển cần tự dựng môi trường nhưng không được cấp quyền rộng

Service Catalog: platform team đóng gói template CloudFormation, developer chỉ được launch sản phẩm đó, việc tạo resource dùng launch role của sản phẩm.

## Câu hỏi phỏng vấn

> [!question]- IAM policy cho phép, vẫn bị từ chối, vì sao?
> Một lớp khác chặn: SCP ở bất kỳ cấp nào phía trên, permission boundary, session policy, hoặc policy trên tài nguyên. Thông báo lỗi thường nói rõ loại policy nào từ chối.

> [!question]- Vì sao không chạy workload ở management account?
> SCP không áp cho nó nên không có hàng rào nào, và ai chiếm được nó thì có quyền trên cả tổ chức.

> [!question]- Chặn tạo tài nguyên ngoài Singapore thế nào?
> SCP từ chối theo `aws:RequestedRegion`, loại trừ dịch vụ global. Hoặc dùng region deny có sẵn của Control Tower.

> [!question]- Hoá đơn tháng này tăng gấp đôi, tìm thế nào?
> Cost Explorer theo ngày, nhóm lần lượt theo service, usage type, account. Usage type thường chỉ thẳng thủ phạm, ví dụ `NatGateway-Bytes`. Xác định ngày bắt đầu rồi đối chiếu CloudTrail và lịch deploy.

> [!question]- Session Manager an toàn hơn bastion ở điểm nào?
> Không có cổng mở để quét, không có SSH key để lộ, quyền theo IAM và thu hồi tức thì, có nhật ký phiên. Không còn một máy bastion phải vá.

## Tham khảo

- [Organizations SCP](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html)
- [Control Tower](https://docs.aws.amazon.com/controltower/latest/userguide/what-is-control-tower.html)
- [CloudFormation](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/Welcome.html)
- [Systems Manager](https://docs.aws.amazon.com/systems-manager/latest/userguide/what-is-systems-manager.html)
- [Services in maintenance](https://docs.aws.amazon.com/general/latest/gr/maintenance_services.html)
- [SAA-C03 in-scope services](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/saa-03-in-scope-services.html)

---

← [19. Migration, transfer, backup](./19-migration-transfer-backup.md) · [03. High availability](../03-architecture-patterns/01-high-availability.md) →
- [SCP evaluation](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_evaluation.html)
- [Organizing your AWS environment using multiple accounts](https://docs.aws.amazon.com/whitepapers/latest/organizing-your-aws-environment/organizing-your-aws-environment.html)

---

← [19. Migration, transfer, backup](./19-migration-transfer-backup.md) · [03. High availability](../03-architecture-patterns/01-high-availability.md) →
