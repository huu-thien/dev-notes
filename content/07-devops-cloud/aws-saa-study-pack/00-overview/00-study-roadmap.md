---
title: "Study roadmap SAA-C03"
status: done
---

# Study roadmap SAA-C03

> [!summary] Tóm tắt 30 giây
> - Học theo một chiều: Foundation → Core services → Architecture patterns → So sánh → Luyện đề → Ôn cuối.
> - Mỗi giai đoạn có **tiêu chí ra**: chưa đạt thì chưa sang giai đoạn sau.
> - Đề không hỏi thuộc lòng tính năng, mà hỏi "chọn thiết kế nào thoả ràng buộc". Vì vậy phải hiểu cơ chế trước khi làm đề.

## Mục lục

- [Bản đồ](#bản-đồ)
- [1. Giai đoạn 1: Foundation](#1-giai-đoạn-1-foundation)
- [2. Giai đoạn 2: Core services](#2-giai-đoạn-2-core-services)
- [3. Giai đoạn 3: Architecture patterns](#3-giai-đoạn-3-architecture-patterns)
- [4. Giai đoạn 4: So sánh](#4-giai-đoạn-4-so-sánh)
- [5. Giai đoạn 5: Drills và practice](#5-giai-đoạn-5-drills-và-practice)
- [6. Giai đoạn 6: Ôn cuối](#6-giai-đoạn-6-ôn-cuối)
- [7. Lịch 30, 45 và 60 ngày](#7-lịch-30-45-và-60-ngày)
- [8. Khi nào sẵn sàng đặt lịch](#8-khi-nào-sẵn-sàng-đặt-lịch)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Bản đồ

```mermaid
flowchart TD
    A["1. Foundation<br/>infra, IAM, network, pricing"] --> B["2. Core services<br/>20 bài"]
    B --> C["3. Architecture patterns<br/>HA, scale, DR, security, cost"]
    C --> D["4. Comparison guides<br/>cặp dễ nhầm"]
    D --> E["5. Drills và practice<br/>mock exam"]
    E --> F{"Đạt ngưỡng?"}
    F -->|Chưa| G["Sổ lỗi sai, đọc lại bài gốc"]
    G --> E
    F -->|Đạt| H["6. Cheatsheet, đặt lịch thi"]
```

## 1. Giai đoạn 1: Foundation

Năm bài trong [01-foundation](../01-foundation/README.md).

| Tiêu chí ra | Tự kiểm tra |
|---|---|
| Region, AZ, Edge | Giải thích được Multi-AZ chống sự cố gì và không chống gì |
| IAM | Đọc được policy JSON, biết explicit Deny thắng Allow |
| Network | Tính được số IP của subnet `/24` trên AWS (251) |
| Chi phí | Chọn được On-Demand, Savings Plans hay Spot cho một workload |
| Well-Architected | Kể được 6 pillar |

## 2. Giai đoạn 2: Core services

[20 bài](../02-core-services/README.md). Không học theo thứ tự ngẫu nhiên, gom theo cụm để so sánh được ngay:

| Cụm | Bài | Vì sao gom |
|---|---|---|
| Compute và storage | [EC2](../02-core-services/01-ec2.md), [EBS/EFS/FSx](../02-core-services/02-ebs-efs-fsx.md), [S3](../02-core-services/03-s3.md) | Block, file, object |
| Database | [RDS/Aurora](../02-core-services/04-rds-aurora.md), [DynamoDB](../02-core-services/05-dynamodb.md), [ElastiCache và khác](../02-core-services/16-elasticache-and-purpose-built-databases.md) | Chọn theo mẫu truy cập |
| Network | [VPC](../02-core-services/06-vpc.md), [Route 53](../02-core-services/07-route53.md), [ELB/ASG](../02-core-services/08-elb-and-auto-scaling.md), [CloudFront](../02-core-services/12-cloudfront.md) | Đường đi của một request |
| Serverless và container | [Lambda](../02-core-services/09-lambda.md), [API Gateway](../02-core-services/10-api-gateway.md), [Messaging](../02-core-services/11-sqs-sns-eventbridge.md), [ECS/EKS](../02-core-services/15-ecs-eks-fargate.md) | Tách rời (decoupling) |
| Bảo mật và vận hành | [Monitoring](../02-core-services/13-cloudwatch-cloudtrail-config.md), [KMS/Secrets](../02-core-services/14-kms-secrets-manager-parameter-store.md), [Security](../02-core-services/17-security-identity-services.md) | Domain 30% |
| Mở rộng | [Analytics](../02-core-services/18-analytics-and-streaming.md), [Migration](../02-core-services/19-migration-transfer-backup.md), [Governance](../02-core-services/20-governance-and-other-services.md) | Nhận diện đúng tên dịch vụ |

Tiêu chí ra: với mỗi dịch vụ, nói được **dùng khi nào, không dùng khi nào, HA ra sao, tính tiền theo gì**.

## 3. Giai đoạn 3: Architecture patterns

[03-architecture-patterns](../03-architecture-patterns/README.md): high availability, fault tolerance, scalability, performance, cost, security, disaster recovery, migration/hybrid. Đây là phần gần với đề nhất vì mỗi câu hỏi là một kiến trúc nhỏ.

Tiêu chí ra: vẽ lại được web app 3 tầng Multi-AZ từ trí nhớ và chỉ ra từng single point of failure.

## 4. Giai đoạn 4: So sánh

[04-comparison-guides](../04-comparison-guides/README.md). Chỉ đọc sau khi học dịch vụ gốc, nếu không sẽ thuộc bảng mà không hiểu cột.

## 5. Giai đoạn 5: Drills và practice

[05-exam-drills](../05-exam-drills/README.md) rồi [06-practice](../06-practice/README.md). Làm mock **có bấm giờ**, không tra cứu, chấm xong mới đọc giải thích.

## 6. Giai đoạn 6: Ôn cuối

[07-cheatsheets](../07-cheatsheets/README.md), [exam strategy](./02-exam-strategy.md) và sổ lỗi sai. Không học dịch vụ mới trong 48 giờ cuối.

## 7. Lịch 30, 45 và 60 ngày

| Giai đoạn | 30 ngày (đã dùng AWS, 3-4 giờ/ngày) | 45 ngày (đi làm, 2 giờ/ngày) | 60 ngày (người mới) |
|---|---|---|---|
| Foundation | ngày 1-3 | 1-6 | 1-10 |
| Core services | 4-15 | 7-25 | 11-35 |
| Patterns | 16-20 | 26-31 | 36-43 |
| So sánh | 21-22 | 32-34 | 44-47 |
| Practice | 23-28 | 35-42 | 48-56 |
| Ôn cuối | 29-30 | 43-45 | 57-60 |

Đây là gợi ý, không phải chuẩn của AWS. Exam guide nhắm tới người có ít nhất 1 năm thiết kế trên AWS, nên người mới cần thêm thời gian thực hành.

## 8. Khi nào sẵn sàng đặt lịch

- ✅ Hai mock liên tiếp đạt từ khoảng 80% (ngưỡng tự đặt, vì điểm thật là scaled score nên không quy đổi trực tiếp).
- ✅ Với mỗi câu đúng, giải thích được vì sao ba phương án kia sai.
- ✅ Không domain nào dưới 70% trong bài tự luyện.
- ❌ Điểm cao do làm lại đề đã nhớ đáp án.

## 9. Lỗi thường gặp

- ❌ Xem hết video rồi mới đọc và làm bài. ✅ Học dứt từng cụm.
- ❌ Chỉ làm đề dump. ✅ Vi phạm thoả thuận thi của AWS, đáp án hay sai, và không dạy được cách lập luận.
- ❌ Bỏ Domain 4 vì "chỉ 20%". ✅ Đó là khoảng 1/5 số câu tính điểm.

## 10. Câu hỏi phỏng vấn

> [!question]- Có chứng chỉ SAA thì chứng minh được gì?
> Nắm được cách chọn dịch vụ theo yêu cầu bảo mật, độ bền, hiệu năng, chi phí. Nó không chứng minh kinh nghiệm vận hành. Khi phỏng vấn nên kèm một kiến trúc bạn đã tự dựng và các trade-off đã chọn.

> [!question]- Chứng chỉ có hạn bao lâu?
> 3 năm. Trước khi hết hạn có thể thi lại bản mới, thi một chứng chỉ Professional phù hợp, hoặc làm hoạt động trên Skill Builder để cộng 1 năm (cần gói trả phí).

## Tham khảo

- [SAA-C03 exam guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [Recertification](https://aws.amazon.com/certification/recertification/)
- [AWS Skill Builder](https://skillbuilder.aws/)

---

[← Overview](./README.md) | [Cách dùng study pack →](./01-how-to-use-this-pack.md)
