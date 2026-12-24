---
title: "AWS: từ cơ chế tới kiến trúc (kèm ôn SAA-C03)"
status: done
---

# AWS: từ cơ chế tới kiến trúc (kèm ôn SAA-C03)

> [!summary]
> - Ghi chú tiếng Việt về cách các dịch vụ AWS hoạt động bên trong, để thiết kế và gỡ lỗi được. Chương 05 tới 07 dành cho ôn thi **SAA-C03** (exam guide v1.1, cập nhật 29/10/2026).
> - Đề thi: 65 câu, 130 phút, đậu từ 720/1000. Trọng số Secure 30%, Resilient 26%, High-Performing 24%, Cost-Optimized 20%.
> - Lộ trình: nền tảng → core services → kiến trúc → so sánh → luyện đề → cheatsheet.
> - Nội dung được tra theo tài liệu AWS tại tháng 12/2026. Giá và quota thay đổi, hãy kiểm lại trước khi dùng.

## Mục lục

- [Bộ tài liệu này dành cho ai](#bộ-tài-liệu-này-dành-cho-ai)
- [Cách học theo thứ tự](#cách-học-theo-thứ-tự)
- [Quick links](#quick-links)
- [Đề thi theo domain](#đề-thi-theo-domain)
- [Kế hoạch học gợi ý](#kế-hoạch-học-gợi-ý)
- [Dùng song song với khóa video](#dùng-song-song-với-khóa-video)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Lỗi thường gặp khi ôn](#lỗi-thường-gặp-khi-ôn)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Quy ước nội bộ](#quy-ước-nội-bộ)

## Bộ tài liệu này dành cho ai

- Developer đang dùng AWS và muốn hiểu vì sao dịch vụ cư xử như vậy.
- Người chuẩn bị phỏng vấn về kiến trúc trên AWS.
- Người ôn SAA-C03 cần tài liệu tiếng Việt và câu hỏi luyện tập.

Chỉ cần dùng AWS cho công việc thì đọc chương 01 tới 04 là đủ.

Tài liệu không thay thế việc thực hành. Nếu làm lab, hãy đặt AWS Budgets trước và xóa tài nguyên sau khi xong.

## Cách học theo thứ tự

```mermaid
flowchart TD
    A["00 Overview"] --> B["01 Foundation"]
    B --> C["02 Core services"]
    C --> D["03 Architecture patterns"]
    D --> E["04 Comparison guides"]
    E --> F["05 Exam drills"]
    F --> G["06 Practice"]
    G -- "câu sai" --> C
    G --> H["07 Cheatsheets"]
```

1. [Overview](./00-overview/README.md): roadmap, chiến lược thi, trọng số domain.
2. [Foundation](./01-foundation/README.md): hạ tầng toàn cầu, IAM, mạng, pricing, Well-Architected.
3. [Core services](./02-core-services/README.md): từng dịch vụ.
4. [Architecture patterns](./03-architecture-patterns/README.md): ghép service thành giải pháp.
5. [Comparison guides](./04-comparison-guides/README.md): phân biệt dịch vụ dễ nhầm.
6. [Exam drills](./05-exam-drills/README.md): kỹ năng làm bài.
7. [Practice](./06-practice/README.md): câu hỏi tự soạn có giải thích.
8. [Cheatsheets](./07-cheatsheets/README.md): ôn nhanh.

## Quick links

| Khu vực | Nội dung nổi bật |
|---|---|
| Overview | [Roadmap](./00-overview/00-study-roadmap.md), [chiến lược thi](./00-overview/02-exam-strategy.md) |
| Core services | [EC2](./02-core-services/01-ec2.md), [S3](./02-core-services/03-s3.md), [VPC](./02-core-services/06-vpc.md), [Lambda](./02-core-services/09-lambda.md) |
| Core services (bổ sung) | [ECS, EKS, Fargate](./02-core-services/15-ecs-eks-fargate.md), [ElastiCache và database chuyên dụng](./02-core-services/16-elasticache-and-purpose-built-databases.md), [security và identity](./02-core-services/17-security-identity-services.md) |
| Core services (bổ sung) | [Analytics, streaming](./02-core-services/18-analytics-and-streaming.md), [migration, transfer, backup](./02-core-services/19-migration-transfer-backup.md), [governance](./02-core-services/20-governance-and-other-services.md) |
| Patterns | [HA](./03-architecture-patterns/01-high-availability.md), [security](./03-architecture-patterns/06-security-architecture.md), [DR](./03-architecture-patterns/07-disaster-recovery.md) |
| Comparisons | [ALB, NLB, GWLB, API Gateway](./04-comparison-guides/07-alb-vs-nlb-vs-gwlb-vs-api-gateway.md), [kết nối VPC](./04-comparison-guides/08-vpc-connectivity.md) |
| Drills | [Exam traps](./05-exam-drills/02-exam-traps.md), [ôn phút cuối](./05-exam-drills/04-last-minute-revision.md) |
| Practice | [Mock 1](./06-practice/03-mini-mock-exam-1.md), [mock 2](./06-practice/04-mini-mock-exam-2.md), [mock 3](./06-practice/06-mini-mock-exam-3.md), [giải thích mock 1-2](./06-practice/05-answer-explanations.md) |
| Tra cứu | [Glossary](./99-glossary.md) |

## Đề thi theo domain

| Domain | Trọng số | Đọc chính |
|---|---|---|
| Secure Architectures | 30% | [IAM](./01-foundation/02-iam-basics.md), [security pattern](./03-architecture-patterns/06-security-architecture.md) |
| Resilient Architectures | 26% | [HA](./03-architecture-patterns/01-high-availability.md), [fault tolerance](./03-architecture-patterns/02-fault-tolerance.md), [DR](./03-architecture-patterns/07-disaster-recovery.md) |
| High-Performing Architectures | 24% | [scalability](./03-architecture-patterns/03-scalability.md), [performance](./03-architecture-patterns/04-performance-efficiency.md) |
| Cost-Optimized Architectures | 20% | [cost optimization](./03-architecture-patterns/05-cost-optimization.md), [pricing](./01-foundation/04-pricing-and-billing-basics.md) |

> [!note]
> Một số service trong exam guide **không còn nhận khách mới** (ví dụ Snow Family, Data Pipeline). Danh sách và cách xử lý nằm ở [exam traps](./05-exam-drills/02-exam-traps.md).

## Kế hoạch học gợi ý

Số giờ mỗi người khác nhau. Dùng bảng này làm khung rồi điều chỉnh theo điểm mock.

| Giai đoạn | 30 ngày | 45 ngày | 60 ngày |
|---|---|---|---|
| 00, 01 | Ngày 1-3 | Ngày 1-5 | Ngày 1-7 |
| 02 | Ngày 4-16 | Ngày 6-24 | Ngày 8-33 |
| 03, 04 | Ngày 17-22 | Ngày 25-33 | Ngày 34-45 |
| 05, 06 | Ngày 23-28 | Ngày 34-42 | Ngày 46-56 |
| 07, ôn lại | Ngày 29-30 | Ngày 43-45 | Ngày 57-60 |

Checklist tiến độ:

- [ ] Xong overview và foundation.
- [ ] Xong core services.
- [ ] Xong architecture patterns và comparison guides.
- [ ] Làm đủ practice, ghi lại lý do sai.
- [ ] Mock đạt ổn định trên 75% (ngưỡng tự đặt, không phải quy đổi điểm thi).

## Dùng song song với khóa video

| Phần trong khóa | Đọc trong pack |
|---|---|
| IAM | [IAM basics](./01-foundation/02-iam-basics.md) |
| EC2, EBS, EFS | [EC2](./02-core-services/01-ec2.md), [EBS, EFS, FSx](./02-core-services/02-ebs-efs-fsx.md) |
| Load balancing, Auto Scaling | [ELB và Auto Scaling](./02-core-services/08-elb-and-auto-scaling.md) |
| RDS, Aurora, DynamoDB | [RDS và Aurora](./02-core-services/04-rds-aurora.md), [DynamoDB](./02-core-services/05-dynamodb.md) |
| Route 53, CloudFront | [Route 53](./02-core-services/07-route53.md), [CloudFront](./02-core-services/12-cloudfront.md) |
| API Gateway, SQS, SNS, EventBridge | [API Gateway](./02-core-services/10-api-gateway.md), [messaging](./02-core-services/11-sqs-sns-eventbridge.md) |
| Monitoring, KMS, secrets | [CloudWatch, CloudTrail, Config](./02-core-services/13-cloudwatch-cloudtrail-config.md), [KMS](./02-core-services/14-kms-secrets-manager-parameter-store.md) |
| Well-Architected | [6 pillars](./01-foundation/05-well-architected-framework.md) |

## Cấu trúc thư mục

```text
aws/
├── 01-aws.md                  bài tổng quan ngắn về AWS
├── README.md                  bạn đang ở đây
├── 99-glossary.md             thuật ngữ
├── STYLE-GUIDE.md             chuẩn văn phong (nội bộ)
├── GENERATION-PLAN.md         kế hoạch sinh tài liệu (nội bộ, lịch sử)
├── QUALITY-CHECKLIST.md       checklist chất lượng (nội bộ)
├── 00-overview/
├── 01-foundation/
├── 02-core-services/
├── 03-architecture-patterns/
├── 04-comparison-guides/
├── 05-exam-drills/
├── 06-practice/
└── 07-cheatsheets/
```

Các thư mục flashcards, tracking và appendix có trong kế hoạch cũ nhưng **chưa được tạo**. Kế hoạch học và checklist ở trên thay tạm cho phần tracking.

## Lỗi thường gặp khi ôn

| ❌ Sai | ✅ Đúng |
|---|---|
| Đọc hết rồi mới làm câu hỏi | Làm câu hỏi ngay sau mỗi cụm bài |
| Học thuộc đáp án | Giải thích được vì sao các đáp án khác sai |
| Dùng "dump" đề thi | Dùng tài liệu hợp lệ. Chia sẻ, dùng đề rò rỉ vi phạm thỏa thuận thi của AWS |
| Tin số liệu cũ | Đối chiếu docs AWS |

## Câu hỏi phỏng vấn

> [!question]- Well-Architected Framework có những pillar nào?
> Operational Excellence, Security, Reliability, Performance Efficiency, Cost Optimization, Sustainability.

> [!question]- Bạn bắt đầu thiết kế một hệ thống trên AWS từ đâu?
> Từ yêu cầu: tải, độ trễ, SLO, RTO/RPO, dữ liệu nhạy cảm, ngân sách, năng lực đội vận hành. Sau đó mới chọn service.

## Quy ước nội bộ

- [Glossary](./99-glossary.md)
- [STYLE-GUIDE](./STYLE-GUIDE.md)
- [GENERATION-PLAN](./GENERATION-PLAN.md)
- [QUALITY-CHECKLIST](./QUALITY-CHECKLIST.md)

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [Danh sách service in-scope](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/saa-03-in-scope-services.html)
- [Lịch sử cập nhật exam guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/saa-03-revisions.html)
- [Trang chứng chỉ SAA](https://aws.amazon.com/certification/certified-solutions-architect-associate/)

---

**Bắt đầu:** [00 · Overview](./00-overview/README.md) →
