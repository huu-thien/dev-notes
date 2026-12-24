---
title: "02. Core Services"
status: done
---

# 02. Core Services

> [!summary]
> - 20 bài về dịch vụ AWS trong phạm vi SAA-C03, mỗi bài giải thích dịch vụ hoạt động thế nào bên trong, từ đó suy ra giới hạn, cách cấu hình và cách gỡ lỗi.
> - Bài 01 đến 10: compute, storage, database, network, serverless. Bài 11 đến 20: tích hợp, edge, quan sát, bảo mật, container, analytics, migration, governance.
> - Học kỹ EC2, S3, VPC, ELB/Auto Scaling, RDS, DynamoDB, IAM/KMS và SQS trước.
> - Một số dịch vụ còn trong exam guide nhưng AWS đã ngừng nhận khách mới: các bài có ghi rõ.

## Bản đồ

```mermaid
flowchart LR
    C[Compute 01 09 15] --> N[Network 06 07 08 12]
    N --> D[Data 02 03 04 05 16]
    D --> I[Tích hợp 10 11]
    I --> O[Quan sát và bảo mật 13 14 17]
    O --> M[Analytics migration governance 18 19 20]
```

## Danh sách bài

| # | Bài | Nội dung chính | Ưu tiên |
|---|---|---|---|
| 01 | [EC2](./01-ec2.md) | instance, purchasing, AMI, placement group | Cao |
| 02 | [EBS, EFS, FSx](./02-ebs-efs-fsx.md) | block và file storage | Cao |
| 03 | [S3](./03-s3.md) | object storage | Cao |
| 04 | [RDS và Aurora](./04-rds-aurora.md) | relational database | Cao |
| 05 | [DynamoDB](./05-dynamodb.md) | key-value, document | Cao |
| 06 | [VPC](./06-vpc.md) | subnet, route, security group, endpoint | Cao |
| 07 | [Route 53](./07-route53.md) | DNS, routing policy | Vừa |
| 08 | [ELB và Auto Scaling](./08-elb-and-auto-scaling.md) | ALB, NLB, GWLB, ASG | Cao |
| 09 | [Lambda](./09-lambda.md) | serverless function | Cao |
| 10 | [API Gateway](./10-api-gateway.md) | REST, HTTP, WebSocket API | Vừa |
| 11 | [SQS, SNS, EventBridge](./11-sqs-sns-eventbridge.md) | thêm Step Functions, MQ, AppFlow | Cao |
| 12 | [CloudFront](./12-cloudfront.md) | CDN, OAC, signed URL | Vừa |
| 13 | [CloudWatch, CloudTrail, Config](./13-cloudwatch-cloudtrail-config.md) | thêm X-Ray | Cao |
| 14 | [KMS, Secrets Manager, Parameter Store](./14-kms-secrets-manager-parameter-store.md) | khoá và secret | Cao |
| 15 | [ECS, EKS, Fargate](./15-ecs-eks-fargate.md) | container, ECR | Cao |
| 16 | [ElastiCache và database chuyên dụng](./16-elasticache-and-purpose-built-databases.md) | cache, MemoryDB, DocumentDB, Neptune, Keyspaces | Cao |
| 17 | [Bảo mật và định danh](./17-security-identity-services.md) | Cognito, WAF, Shield, GuardDuty, ACM... | Cao |
| 18 | [Analytics và streaming](./18-analytics-and-streaming.md) | Kinesis, Athena, Glue, Redshift, EMR | Vừa |
| 19 | [Migration, transfer, backup](./19-migration-transfer-backup.md) | DMS, MGN, DataSync, Storage Gateway, Backup | Vừa |
| 20 | [Governance và dịch vụ khác](./20-governance-and-other-services.md) | Organizations, CloudFormation, chi phí, AI | Vừa |

## Cách học

1. Đọc từ đầu tới cuối một lượt để nắm cơ chế. Lần sau quay lại thì tra bảng và phần gỡ lỗi.
2. Tự trả lời câu hỏi phỏng vấn trước khi mở đáp án.
3. Sau mỗi nhóm, đối chiếu ở [comparison guides](../04-comparison-guides/README.md).

> [!tip]
> Câu tình huống của SAA thường xoay quanh từ khoá: "least operational overhead" (chọn managed, serverless), "most cost-effective", "highly available", "secure". Đọc kỹ từ khoá trước khi chọn dịch vụ.

## Lỗi thường gặp khi ôn

- ❌ Học thuộc tên dịch vụ. ✅ Học vì sao chọn nó thay cho lựa chọn gần nhất.
- ❌ Tin con số trong tài liệu cũ. ✅ Kiểm tra docs: giới hạn đổi thường xuyên (ví dụ SQS đã lên 1 MiB).

> [!question]- Đề hỏi một dịch vụ AWS đã ngừng nhận khách mới thì sao?
> Trả lời theo phạm vi của đề (ví dụ Snowball cho truyền offline), nhưng khi thiết kế thật thì kiểm tra trang trạng thái dịch vụ.

## Tham khảo

- [SAA-C03 exam guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [AWS services in maintenance](https://docs.aws.amazon.com/general/latest/gr/maintenance_services.html)

---

← [01. Foundation](../01-foundation/README.md) · [01. EC2](./01-ec2.md) →
