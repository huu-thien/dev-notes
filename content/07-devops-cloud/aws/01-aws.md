---
title: "AWS: tổng quan cho developer và DevOps"
status: done
---

# AWS: tổng quan cho developer và DevOps

> [!summary] Tóm tắt 30 giây
> - AWS là nền tảng điện toán đám mây: hơn 200 dịch vụ, trả theo mức dùng. Hạ tầng gồm 40 Region và 127 Availability Zone (tra ngày 23/12/2026).
> - Khung xương của hầu hết ứng dụng: **IAM** (ai được làm gì), **VPC** (mạng), **compute** (EC2, container, Lambda), **data** (S3, RDS, DynamoDB), **quan sát** (CloudWatch, CloudTrail).
> - AWS lo bảo mật **của** cloud, bạn lo bảo mật **trong** cloud.
> - Dùng role và credential tạm thời, hạ tầng viết bằng code, đặt budget ngay từ đầu.

## Mục lục

- [1. Cloud giải quyết gì](#1-cloud-giải-quyết-gì)
- [2. Region, AZ và edge](#2-region-az-và-edge)
- [3. Bản đồ dịch vụ chính](#3-bản-đồ-dịch-vụ-chính)
- [4. Tài khoản và quyền](#4-tài-khoản-và-quyền)
- [5. AWS CLI](#5-aws-cli)
- [6. Hạ tầng bằng code](#6-hạ-tầng-bằng-code)
- [7. CI/CD trên AWS](#7-cicd-trên-aws)
- [8. Bảo mật và quản trị](#8-bảo-mật-và-quản-trị)
- [9. AI và machine learning](#9-ai-và-machine-learning)
- [10. Chi phí](#10-chi-phí)
- [11. Well-Architected](#11-well-architected)
- [12. Lỗi thường gặp](#12-lỗi-thường-gặp)
- [13. Câu hỏi phỏng vấn](#13-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Cloud giải quyết gì

| Mô hình | AWS lo | Bạn lo | Ví dụ |
|---|---|---|---|
| IaaS | Phần cứng, hypervisor | OS, patch, runtime, app, dữ liệu | EC2 |
| Managed / PaaS | Thêm OS, patch, failover | Cấu hình, schema, app, dữ liệu | RDS, Elastic Beanstalk |
| Serverless | Thêm cấp phát và scale | Code, quyền, dữ liệu | Lambda, DynamoDB, S3 |

Đổi lại sự linh hoạt là: chi phí phải theo dõi liên tục, cấu hình sai rất dễ lộ dữ liệu, và một phần kiến trúc gắn với nhà cung cấp.

## 2. Region, AZ và edge

```mermaid
flowchart TD
    G["AWS global"] --> R1["Region ap-southeast-1"]
    G --> R2["Region us-east-1"]
    G --> E["Edge locations"]
    R1 --> A1["AZ a"]
    R1 --> A2["AZ b"]
    R1 --> A3["AZ c"]
```

- **Region**: vùng địa lý độc lập. Chọn theo yêu cầu pháp lý về dữ liệu, độ trễ tới người dùng, dịch vụ có sẵn và giá.
- **Availability Zone (AZ)**: một hoặc nhiều data center tách biệt về điện và mạng trong Region, nối với nhau bằng đường độ trễ thấp. Chạy từ 2 AZ trở lên để chịu được sự cố một AZ.
- **Edge location**: điểm gần người dùng cho CloudFront, Route 53, Global Accelerator.

Chi tiết: [global infrastructure](../../08-certification/aws-saa-study-pack/01-foundation/01-global-infrastructure.md).

## 3. Bản đồ dịch vụ chính

| Nhóm | Dịch vụ | Dùng để | Bài sâu |
|---|---|---|---|
| Compute | EC2 | Máy chủ ảo, chọn OS và instance type | [EC2](../../08-certification/aws-saa-study-pack/02-core-services/01-ec2.md) |
| Compute | Lambda | Chạy code theo sự kiện, không quản lý server | [Lambda](../../08-certification/aws-saa-study-pack/02-core-services/09-lambda.md) |
| Container | ECS, EKS, Fargate, ECR | Chạy và lưu image Docker | [Containers](../../08-certification/aws-saa-study-pack/02-core-services/15-ecs-eks-fargate.md) |
| Storage | S3, EBS, EFS | Object, ổ đĩa, file share | [S3](../../08-certification/aws-saa-study-pack/02-core-services/03-s3.md), [EBS/EFS](../../08-certification/aws-saa-study-pack/02-core-services/02-ebs-efs-fsx.md) |
| Database | RDS, Aurora, DynamoDB, ElastiCache | Quan hệ, key-value, cache | [RDS](../../08-certification/aws-saa-study-pack/02-core-services/04-rds-aurora.md), [DynamoDB](../../08-certification/aws-saa-study-pack/02-core-services/05-dynamodb.md) |
| Network | VPC, Route 53, ELB, CloudFront | Mạng riêng, DNS, cân bằng tải, CDN | [VPC](../../08-certification/aws-saa-study-pack/02-core-services/06-vpc.md), [CloudFront](../../08-certification/aws-saa-study-pack/02-core-services/12-cloudfront.md) |
| Messaging | SQS, SNS, EventBridge | Tách rời các thành phần | [Messaging](../../08-certification/aws-saa-study-pack/02-core-services/11-sqs-sns-eventbridge.md) |
| Bảo mật | IAM, KMS, WAF, Shield | Quyền, khoá mã hoá, lọc web, chống DDoS | [Security](../../08-certification/aws-saa-study-pack/02-core-services/17-security-identity-services.md) |
| Vận hành | CloudWatch, CloudTrail, Config | Metric/log, audit API, lịch sử cấu hình | [Monitoring](../../08-certification/aws-saa-study-pack/02-core-services/13-cloudwatch-cloudtrail-config.md) |

**Auto Scaling** tăng giảm số instance theo metric (CPU, số request...). **Elastic Load Balancing** chia request tới các target khoẻ. Hai thứ này đi cặp: xem [ELB và Auto Scaling](../../08-certification/aws-saa-study-pack/02-core-services/08-elb-and-auto-scaling.md).

### Một web app điển hình

```mermaid
flowchart LR
    U["Người dùng"] --> R["Route 53"]
    R --> CF["CloudFront + WAF"]
    CF --> S3["S3: static"]
    CF --> ALB["ALB"]
    ALB --> T["ECS Fargate, 2 AZ"]
    T --> DB["Aurora Multi-AZ"]
    T --> C["ElastiCache"]
    T --> Q["SQS"]
    Q --> W["Lambda worker"]
```

## 4. Tài khoản và quyền

- **Root user**: chỉ dùng cho vài tác vụ bắt buộc. Bật MFA, không tạo access key.
- **Con người**: đăng nhập qua IAM Identity Center, nhận credential tạm thời.
- **Ứng dụng**: gắn **IAM role** (instance profile, task role, execution role). Không chép access key vào code hay image.
- **Nhiều tài khoản**: tách dev, staging, prod bằng AWS Organizations.
- **Least privilege**: cấp đúng action trên đúng resource.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::example-app-uploads/*"
    }
  ]
}
```

Cơ chế đánh giá policy: [IAM](../../08-certification/aws-saa-study-pack/01-foundation/02-iam-basics.md).

**Shared responsibility**: AWS bảo vệ data center, phần cứng, hạ tầng dịch vụ. Bạn bảo vệ dữ liệu, quyền, cấu hình mạng, mã hoá, và với EC2 là cả việc vá OS.

## 5. AWS CLI

Dùng CLI v2. Đăng nhập bằng phiên tạm thời thay vì key dài hạn:

```bash
aws configure sso --profile dev     # thiết lập IAM Identity Center một lần
aws sso login --profile dev
aws sts get-caller-identity --profile dev   # luôn kiểm tra đang ở account nào

aws s3 ls --profile dev
aws ec2 describe-instances --region ap-southeast-1 --profile dev \
  --query "Reservations[].Instances[].{id:InstanceId,state:State.Name}" --output table
```

Trong CI, dùng OIDC federation để pipeline nhận role tạm thời, không lưu secret access key.

## 6. Hạ tầng bằng code

| Công cụ | Viết bằng | Đặc điểm |
|---|---|---|
| CloudFormation | YAML/JSON | Gốc của AWS, AWS giữ state, rollback theo stack |
| AWS CDK | TypeScript, Python, Java, C#, Go | Sinh ra CloudFormation, trừu tượng cao hơn |
| AWS SAM | YAML rút gọn | Chuyên serverless, chạy trên CloudFormation |
| Terraform / OpenTofu | HCL | Đa cloud, tự quản lý state |

```yaml
AWSTemplateFormatVersion: "2010-09-09"
Resources:
  UploadBucket:
    Type: AWS::S3::Bucket
    DeletionPolicy: Retain
    UpdateReplacePolicy: Retain
    Properties:
      VersioningConfiguration:
        Status: Enabled
      PublicAccessBlockConfiguration:
        BlockPublicAcls: true
        BlockPublicPolicy: true
        IgnorePublicAcls: true
        RestrictPublicBuckets: true
```

```bash
aws cloudformation deploy --stack-name demo-storage \
  --template-file storage.yaml --profile dev
```

Xem thêm [Terraform](../terraform/01-terraform.md).

## 7. CI/CD trên AWS

| Dịch vụ | Vai trò | Trạng thái cần biết |
|---|---|---|
| CodeCommit | Git repository | Ngừng nhận khách mới từ 7/2024, **mở lại** đầy đủ từ 11/2025 |
| CodeBuild | Build và test trong container | Đang dùng |
| CodeDeploy | Triển khai lên EC2, on-premises, Lambda, ECS | Đang dùng |
| CodePipeline | Điều phối các stage | Đang dùng |
| CodeArtifact | Kho package | Đang dùng |

GitHub Actions, GitLab CI cũng phổ biến: chỉ cần role qua OIDC.

```mermaid
flowchart LR
    G["Push Git"] --> B["Build và test"]
    B --> I["Push image lên ECR"]
    I --> S["Deploy staging"]
    S --> A{"Duyệt"}
    A --> P["Deploy production"]
```

| Chiến lược | Cách làm | Rollback | Đánh đổi |
|---|---|---|---|
| Rolling | Thay dần từng nhóm | Triển khai lại bản cũ | Rẻ, hai phiên bản cùng chạy |
| Blue/green | Dựng môi trường mới, chuyển traffic | Chuyển lại, nhanh | Tốn gấp đôi trong lúc chuyển |
| Canary | Cho một phần nhỏ traffic trước | Cắt phần canary | Cần metric và alarm tốt |

Nguyên lý pipeline: [CI/CD](../ci-cd/01-ci-cd.md).

## 8. Bảo mật và quản trị

| Dịch vụ | Bảo vệ gì |
|---|---|
| AWS Shield | DDoS. Standard có sẵn không thêm phí, Advanced trả phí |
| AWS WAF | Lọc HTTP: SQL injection, XSS, rate limit |
| AWS KMS | Tạo và quản lý khoá mã hoá dữ liệu at rest |
| ACM | Certificate TLS cho dữ liệu in transit |
| CloudTrail | Ghi lại ai gọi API nào, lúc nào |
| GuardDuty | Phát hiện hành vi đáng ngờ |
| Secrets Manager | Lưu và tự xoay secret |

Log ứng dụng nên có cấu trúc và correlation id: xem [logging ở backend](../../04-backend/logging/01-logging.md) thay vì chép lại ở đây.

## 9. AI và machine learning

| Dịch vụ | Việc |
|---|---|
| Amazon Bedrock | Gọi foundation model qua API |
| Amazon SageMaker AI | Xây dựng, huấn luyện, triển khai model (tên cũ: SageMaker) |
| Amazon Rekognition | Phân tích ảnh và video |
| Amazon Lex | Chatbot giọng nói và văn bản |
| Amazon Polly | Văn bản thành giọng nói |
| Amazon Transcribe, Translate, Comprehend, Textract | Giọng nói thành chữ, dịch, phân tích ngôn ngữ, trích xuất tài liệu |

## 10. Chi phí

| Cách mua | Khi nào |
|---|---|
| On-Demand | Tải chưa đoán được |
| Savings Plans, Reserved Instances | Dùng ổn định, cam kết 1 hoặc 3 năm |
| Spot | Chịu được bị thu hồi, được báo trước 2 phút |

Công cụ: **Pricing Calculator** (ước tính trước), **Cost Explorer** (phân tích), **Budgets** (cảnh báo), cost allocation tags (chia theo team). Khách hàng lớn có thể có thoả thuận giá riêng. Người mới nhận Free Tier dạng credit, xem [pricing](../../08-certification/aws-saa-study-pack/01-foundation/04-pricing-and-billing-basics.md).

Ba khoản hay gây bất ngờ: NAT gateway, data transfer ra ngoài hoặc giữa AZ, tài nguyên quên xoá.

## 11. Well-Architected

Sáu pillar: Operational Excellence, Security, Reliability, Performance Efficiency, Cost Optimization, Sustainability. Dùng như checklist review thiết kế, có công cụ Well-Architected Tool. Xem [bài riêng](../../08-certification/aws-saa-study-pack/01-foundation/05-well-architected-framework.md).

## 12. Lỗi thường gặp

- ❌ Dùng root hoặc access key dài hạn hằng ngày. ✅ Identity Center và role.
- ❌ Mở `0.0.0.0/0` cho cổng SSH hoặc database. ✅ Session Manager, security group tham chiếu nhau.
- ❌ Tắt Block Public Access để "cho nhanh". ✅ CloudFront với OAC.
- ❌ Bấm tay trên console cho production. ✅ IaC và review.
- ❌ Một AZ cho production. ✅ Tối thiểu hai.
- ❌ Chạy lệnh mà không biết đang ở account nào. ✅ `aws sts get-caller-identity`.

## 13. Câu hỏi phỏng vấn

> [!question]- Region khác AZ thế nào?
> Region là vùng địa lý độc lập, AZ là các cụm data center tách biệt bên trong Region. Multi-AZ chống sự cố data center, Multi-Region chống sự cố cả vùng và giảm độ trễ toàn cầu, nhưng phức tạp và đắt hơn.

> [!question]- Vì sao dùng IAM role cho ứng dụng thay vì access key?
> Role cấp credential tạm thời, SDK tự lấy và làm mới, không có secret nằm trong code hay file, thu hồi và audit được.

> [!question]- Khi nào chọn Lambda, khi nào container?
> Lambda cho tải theo sự kiện, không đều, mỗi lần chạy ngắn và muốn ít vận hành. Container cho tiến trình chạy lâu, tải ổn định, cần kiểm soát runtime. Xem [so sánh](../../08-certification/aws-saa-study-pack/04-comparison-guides/04-lambda-vs-ecs-vs-ec2.md).

> [!question]- Shared responsibility với RDS khác EC2 thế nào?
> Với RDS, AWS vá OS và engine, lo backup tự động và failover nếu bạn bật. Bạn vẫn lo quyền, mạng, mã hoá, schema, query và chọn cửa sổ bảo trì.

## Tham khảo

- [AWS documentation](https://docs.aws.amazon.com/)
- [Global infrastructure](https://aws.amazon.com/about-aws/global-infrastructure/)
- [Shared responsibility model](https://aws.amazon.com/compliance/shared-responsibility-model/)
- [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/)
- [CodeCommit mở lại](https://aws.amazon.com/blogs/devops/aws-codecommit-returns-to-general-availability)
- [Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html)

---

[← Monitoring](../monitoring/01-monitoring.md) | [Study pack SAA-C03 →](../../08-certification/aws-saa-study-pack/00-overview/00-study-roadmap.md)
