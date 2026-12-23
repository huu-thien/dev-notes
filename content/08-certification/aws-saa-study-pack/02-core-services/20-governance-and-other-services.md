---
title: "Governance, vận hành, chi phí và các dịch vụ còn lại"
status: done
---

# Governance, vận hành, chi phí và các dịch vụ còn lại

> [!summary] Tóm tắt 30 giây
> - Nhiều account: **Organizations** (SCP là hàng rào, không cấp quyền), **Control Tower** dựng landing zone.
> - Hạ tầng bằng code: **CloudFormation**. Vận hành máy: **Systems Manager** (Session Manager, không cần SSH).
> - Chi phí: **Cost Explorer** (phân tích), **Budgets** (cảnh báo), **CUR** (dữ liệu chi tiết), **Savings Plans**.
> - Compute khác: **Batch**, **Elastic Beanstalk**, **Outposts**, **Local Zones**, **Wavelength**.
> - Dịch vụ AI: chọn theo đầu vào (ảnh, giọng nói, văn bản, tài liệu).

## Mục lục

- [1. AWS Organizations](#1-aws-organizations)
- [2. AWS Control Tower](#2-aws-control-tower)
- [3. CloudFormation, Service Catalog, Proton](#3-cloudformation-service-catalog-proton)
- [4. Systems Manager và công cụ vận hành](#4-systems-manager-và-công-cụ-vận-hành)
- [5. Quản lý chi phí](#5-quản-lý-chi-phí)
- [6. Compute còn lại](#6-compute-còn-lại)
- [7. AI, frontend và mobile](#7-ai-frontend-và-mobile)
- [8. Tình huống thiết kế](#8-tình-huống-thiết-kế)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. AWS Organizations

```mermaid
flowchart TD
    R[Root] --> S[OU Security]
    R --> W[OU Workloads]
    S --> L[Account log archive]
    S --> A[Account audit]
    W --> P[OU Prod]
    W --> D[OU Dev]
```

- **Consolidated billing**: một hoá đơn, gộp usage để được giá theo bậc, chia sẻ Savings Plans và Reserved Instance.
- **SCP**: trần quyền tối đa cho principal trong account. Không cấp quyền. **Không** áp cho management account. Quyền hiệu lực là phần giao của SCP, IAM policy (và boundary). Mỗi target gắn tối đa 10 SCP, mỗi SCP tối đa 10.240 ký tự.
- **RCP** (resource control policy): trần quyền trên **resource** (ví dụ chặn principal ngoài tổ chức đọc S3).
- **Declarative policy** cưỡng chế cấu hình dịch vụ. **Tag policy**, **backup policy**.
- **Delegated administrator** đưa quản trị dịch vụ bảo mật ra khỏi management account.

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

## 2. AWS Control Tower

Dựng **landing zone** nhiều account theo best practice trên Organizations: account log archive và audit, Identity Center, CloudTrail, Config. **Controls** có ba loại: preventive (SCP, RCP), detective (Config rule), proactive (CloudFormation hook). **Account Factory** tạo account chuẩn hoá. Đề nói "thiết lập nhanh nhiều account tuân thủ" thì chọn Control Tower.

## 3. CloudFormation, Service Catalog, Proton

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
- **AWS Proton**: nền tảng template cho platform team, **đã ngừng hỗ trợ ngày 07/10/2026** dù exam guide còn liệt kê.

## 4. Systems Manager và công cụ vận hành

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

## 5. Quản lý chi phí

| Công cụ | Trả lời |
|---|---|
| Cost Explorer | đã tiêu gì, xu hướng, dự báo, gợi ý Savings Plans |
| Budgets | cảnh báo khi vượt ngưỡng cost, usage, coverage, có thể chạy action |
| Cost and Usage Report (nay xuất qua **Data Exports**) | dữ liệu chi tiết nhất vào S3 để query bằng Athena |
| Cost Anomaly Detection | phát hiện chi tiêu bất thường |
| Cost allocation tags | chia chi phí theo team, dự án (phải activate) |

**Savings Plans** cam kết USD mỗi giờ trong 1 hoặc 3 năm: **Compute** (EC2, Fargate, Lambda, linh hoạt nhất), **EC2 Instance** (rẻ hơn, khoá family và region), **SageMaker AI**, **Database**. Chi tiết: [pricing](../01-foundation/04-pricing-and-billing-basics.md), [cost optimization](../03-architecture-patterns/05-cost-optimization.md).

## 6. Compute còn lại

| Dịch vụ | Dùng khi |
|---|---|
| **AWS Batch** | job hàng loạt có queue, tự cấp EC2/Spot/Fargate, chạy quá giới hạn thời gian của Lambda |
| **Elastic Beanstalk** | upload code web, AWS dựng EC2, ALB, Auto Scaling, bạn vẫn kiểm soát resource |
| **Serverless Application Repository** | chia sẻ, triển khai ứng dụng serverless đóng gói sẵn |
| **Outposts** | hạ tầng AWS đặt trong data center của bạn (data residency, độ trễ thấp) |
| **Local Zones** | compute gần thành phố lớn |
| **Wavelength** | compute trong mạng 5G của nhà mạng |
| **VMware Cloud on AWS** | chạy VMware trên AWS (nay do Broadcom bán, AWS có thêm Amazon Elastic VMware Service) |

## 7. AI, frontend và mobile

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

## 8. Tình huống thiết kế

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

## 9. Lỗi thường gặp

- ❌ Nghĩ SCP `Allow` là cấp quyền. ✅ Vẫn cần IAM policy.
- ❌ Chạy workload ở management account. ✅ SCP không bảo vệ được nó.
- ❌ Dùng Cost Explorer để nhận cảnh báo. ✅ Budgets.
- ❌ Mở SSH ra internet để vận hành. ✅ Session Manager.
- ❌ Sửa tay resource do CloudFormation quản. ✅ Sửa template.
- ❌ Dùng Textract khi chỉ cần nhận diện vật trong ảnh, hoặc ngược lại dùng Rekognition để đọc hoá đơn.

## 10. Câu hỏi phỏng vấn

> [!question]- Ngăn mọi account tạo resource ngoài Singapore?
> SCP deny theo `aws:RequestedRegion` ở OU, loại trừ dịch vụ global. Hoặc region deny control của Control Tower.

> [!question]- Hoá đơn tăng bất thường, điều tra thế nào?
> Cost Explorer group theo service, account, usage type, tag, tìm ngày bắt đầu tăng, đối chiếu CloudTrail. Sau đó đặt Budgets và Anomaly Detection.

> [!question]- Batch hay Lambda cho job 2 giờ?
> Batch (hoặc ECS task, Step Functions điều phối). Lambda thường giới hạn 30 phút (đề cũ ghi 15).

## Tham khảo

- [Organizations SCP](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html)
- [Control Tower](https://docs.aws.amazon.com/controltower/latest/userguide/what-is-control-tower.html)
- [CloudFormation](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/Welcome.html)
- [Systems Manager](https://docs.aws.amazon.com/systems-manager/latest/userguide/what-is-systems-manager.html)
- [Proton end of support](https://docs.aws.amazon.com/proton/latest/userguide/proton-end-of-support.html)
- [Services in maintenance](https://docs.aws.amazon.com/general/latest/gr/maintenance_services.html)
- [SAA-C03 in-scope services](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/saa-03-in-scope-services.html)

---

← [19. Migration, transfer, backup](./19-migration-transfer-backup.md) · [03. High availability](../03-architecture-patterns/01-high-availability.md) →
