---
title: "Domain weight và trọng tâm"
status: done
---

# Domain weight và trọng tâm

> [!summary] Tóm tắt 30 giây
> - Secure **30%**, Resilient **26%**, High-Performing **24%**, Cost-Optimized **20%** (tính trên câu có điểm).
> - Quy ra 50 câu: khoảng 15, 13, 12, 10.
> - Exam guide chia 14 task statement. Dùng chúng làm checklist trước khi thi.

## Mục lục

- [1. Tổng quan](#1-tổng-quan)
- [2. Domain 1: Design Secure Architectures (30%)](#2-domain-1-design-secure-architectures-30)
- [3. Domain 2: Design Resilient Architectures (26%)](#3-domain-2-design-resilient-architectures-26)
- [4. Domain 3: Design High-Performing Architectures (24%)](#4-domain-3-design-high-performing-architectures-24)
- [5. Domain 4: Design Cost-Optimized Architectures (20%)](#5-domain-4-design-cost-optimized-architectures-20)
- [6. Cặp dễ nhầm theo domain](#6-cặp-dễ-nhầm-theo-domain)
- [7. Ngoài phạm vi](#7-ngoài-phạm-vi)
- [8. Phân bổ thời gian](#8-phân-bổ-thời-gian)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Tổng quan

```mermaid
pie showData
    title Trọng số SAA-C03
    "1. Secure" : 30
    "2. Resilient" : 26
    "3. High-Performing" : 24
    "4. Cost-Optimized" : 20
```

> [!note] Phiên bản
> Theo exam guide bản 1.1 (29/10/2026). Thay đổi của bản này: bỏ Amazon Elastic Transcoder khỏi danh sách in-scope và bỏ một số dịch vụ khỏi danh sách out-of-scope. Tài liệu cũ ghi Domain 4 là 18% là **sai**.

## 2. Domain 1: Design Secure Architectures (30%)

| Task | Trọng tâm | Bài học |
|---|---|---|
| 1.1 Truy cập an toàn vào tài nguyên AWS | MFA, role, STS, cross-account, SCP, Control Tower, federation, resource policy, shared responsibility | [IAM](../01-foundation/02-iam-basics.md), [Governance](../02-core-services/20-governance-and-other-services.md) |
| 1.2 Workload và ứng dụng an toàn | Security group, NACL, phân đoạn subnet, WAF, Shield, Cognito, GuardDuty, Macie, Secrets Manager, VPN, Direct Connect | [VPC](../02-core-services/06-vpc.md), [Security](../02-core-services/17-security-identity-services.md) |
| 1.3 Kiểm soát an toàn dữ liệu | KMS, key policy, ACM/TLS, backup, replication, lifecycle, xoay khoá và certificate | [KMS](../02-core-services/14-kms-secrets-manager-parameter-store.md), [Security architecture](../03-architecture-patterns/06-security-architecture.md) |

## 3. Domain 2: Design Resilient Architectures (26%)

| Task | Trọng tâm | Bài học |
|---|---|---|
| 2.1 Kiến trúc scale được và loosely coupled | API Gateway, SQS, caching, microservices, event-driven, container, serverless, Step Functions, read replica | [Messaging](../02-core-services/11-sqs-sns-eventbridge.md), [ECS/EKS](../02-core-services/15-ecs-eks-fargate.md), [Scalability](../03-architecture-patterns/03-scalability.md) |
| 2.2 HA và/hoặc fault tolerant | Multi-AZ, Multi-Region, DR, RPO/RTO, failover, immutable infrastructure, RDS Proxy, quota, X-Ray | [HA](../03-architecture-patterns/01-high-availability.md), [Fault tolerance](../03-architecture-patterns/02-fault-tolerance.md), [DR](../03-architecture-patterns/07-disaster-recovery.md) |

## 4. Domain 3: Design High-Performing Architectures (24%)

| Task | Trọng tâm | Bài học |
|---|---|---|
| 3.1 Storage | Object, file, block, hybrid | [S3](../02-core-services/03-s3.md), [EBS/EFS/FSx](../02-core-services/02-ebs-efs-fsx.md) |
| 3.2 Compute | Chọn instance type, memory Lambda, metric để scale, Batch, EMR, Fargate | [EC2](../02-core-services/01-ec2.md), [Lambda](../02-core-services/09-lambda.md), [ELB/ASG](../02-core-services/08-elb-and-auto-scaling.md) |
| 3.3 Database | Engine, loại database, read replica, proxy, cache, capacity | [RDS/Aurora](../02-core-services/04-rds-aurora.md), [DynamoDB](../02-core-services/05-dynamodb.md), [ElastiCache](../02-core-services/16-elasticache-and-purpose-built-databases.md) |
| 3.4 Network | CloudFront, Global Accelerator, subnet, VPN, Direct Connect, PrivateLink, load balancer | [VPC](../02-core-services/06-vpc.md), [CloudFront](../02-core-services/12-cloudfront.md) |
| 3.5 Ingestion và transformation | Kinesis, Glue, Athena, Lake Formation, Amazon Quick, DataSync, Storage Gateway, đổi CSV sang Parquet | [Analytics](../02-core-services/18-analytics-and-streaming.md), [Migration](../02-core-services/19-migration-transfer-backup.md) |

## 5. Domain 4: Design Cost-Optimized Architectures (20%)

| Task | Trọng tâm | Bài học |
|---|---|---|
| 4.1 Storage | Storage class, lifecycle, Requester Pays, loại EBS, backup, cách chuyển dữ liệu rẻ | [S3](../02-core-services/03-s3.md), [Cost optimization](../03-architecture-patterns/05-cost-optimization.md) |
| 4.2 Compute | On-Demand, RI, Savings Plans, Spot, Outposts, hibernation, chọn loại load balancer | [Pricing](../01-foundation/04-pricing-and-billing-basics.md), [EC2](../02-core-services/01-ec2.md) |
| 4.3 Database | Serverless so với provisioned, retention, snapshot, cache, di chuyển schema | [RDS/Aurora](../02-core-services/04-rds-aurora.md), [DynamoDB](../02-core-services/05-dynamodb.md) |
| 4.4 Network | NAT gateway, endpoint, Transit Gateway so với peering, data transfer, throttling, băng thông Direct Connect/VPN | [VPC](../02-core-services/06-vpc.md) |

Task 4.1 đến 4.4 đều yêu cầu biết cost allocation tags, multi-account billing, Cost Explorer, Budgets và Cost and Usage Report.

## 6. Cặp dễ nhầm theo domain

| Domain | Cặp | Câu hỏi phân biệt |
|---|---|---|
| 1 | Security group và NACL | Stateful gắn ENI, hay stateless gắn subnet? |
| 1 | SCP và IAM policy | Giới hạn trần, hay cấp quyền? |
| 2 | Multi-AZ và read replica | Failover, hay scale đọc? |
| 2 | SQS, SNS, EventBridge | Kéo từ hàng đợi, đẩy tới nhiều nơi, hay định tuyến theo nội dung? |
| 3 | CloudFront và Global Accelerator | Cache nội dung, hay tăng tốc đường mạng? |
| 4 | Savings Plans, RI, Spot | Cam kết được không, chịu gián đoạn được không? |

## 7. Ngoài phạm vi

Exam guide liệt kê ngoài phạm vi, ví dụ: AWS CDK, CodeBuild, CodeCommit, CodeDeploy, CloudShell, Lightsail, toàn bộ dịch vụ IoT, Elemental media, Braket, Ground Station. Không cần học cho SAA, nhưng vẫn hữu ích khi làm việc (xem [tổng quan AWS](../../../07-devops-cloud/aws/01-aws.md)).

Danh sách in-scope là "không đầy đủ và có thể thay đổi". Nó còn chứa tên dịch vụ đã ngừng nhận khách mới hoặc ngừng hỗ trợ: biết nó giải bài toán gì, nhưng đừng đề xuất cho hệ thống mới.

## 8. Phân bổ thời gian

Đừng chia đúng theo phần trăm. Ưu tiên = trọng số × độ yếu của bạn. Ví dụ Domain 1 đúng 85% còn Domain 4 đúng 55% thì học Domain 4 trước.

- ❌ Học từng domain tách biệt. ✅ Một câu thường trộn nhiều domain (vừa mã hoá vừa rẻ).
- ❌ Chỉ học dịch vụ "lớn". ✅ Dịch vụ nhỏ thường ra câu nhận diện, dễ lấy điểm.

## 9. Câu hỏi phỏng vấn

> [!question]- Cân bằng bảo mật, độ bền, hiệu năng và chi phí thế nào?
> Đặt yêu cầu bắt buộc trước (compliance, RTO/RPO, SLO), rồi tối ưu chi phí trong tập phương án thoả chúng. Ghi lại trade-off đã chấp nhận, ví dụ một NAT gateway cho môi trường dev nhưng mỗi AZ một cái cho production.

## Tham khảo

- [Exam guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [In-scope services](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/saa-03-in-scope-services.html)
- [Out-of-scope services](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/saa-03-out-of-scope-services.html)
- [Revisions](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/saa-03-revisions.html)

---

[← Exam strategy](./02-exam-strategy.md) | [Global Infrastructure →](../01-foundation/01-global-infrastructure.md)
