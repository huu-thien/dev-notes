---
title: "04 Comparison Guides"
status: done
---

# 04 — Comparison Guides

So sánh các dịch vụ AWS hay bị nhầm trong SAA-C03, tập trung vào cách ra quyết định.

> [!summary]
> - 8 bài: storage, database, messaging, compute, edge, secret, load balancing, kết nối mạng.
> - Đọc sau [02 Core Services](../02-core-services/README.md) và [03 Architecture Patterns](../03-architecture-patterns/README.md).
> - Cách dùng: mỗi bài mở đầu bằng một tình huống cho thấy khác biệt thật, rồi mới tới bảng. Tự trả lời mục Tình huống trước khi xem đáp án.

## Mục lục

- [Danh sách bài](#danh-sách-bài)
- [Thứ tự đọc đề xuất](#thứ-tự-đọc-đề-xuất)
- [Cách đọc một câu hỏi so sánh](#cách-đọc-một-câu-hỏi-so-sánh)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)
- [Xem tiếp / Liên kết liên quan](#xem-tiếp--liên-kết-liên-quan)

## Danh sách bài

| # | Bài | So sánh | Ưu tiên |
|---|---|---|---|
| 1 | [Storage](./01-s3-vs-ebs-vs-efs-vs-fsx.md) | S3, EBS, EFS, FSx, Instance Store | Must know |
| 2 | [Database](./02-rds-vs-aurora-vs-dynamodb.md) | RDS, Aurora, DynamoDB | Must know |
| 3 | [Messaging](./03-sqs-vs-sns-vs-eventbridge.md) | SQS, SNS, EventBridge, Kinesis, MQ | Must know |
| 4 | [Compute](./04-lambda-vs-ecs-vs-ec2.md) | Lambda, ECS, EKS, Fargate, EC2 | Must know |
| 5 | [Edge và DNS](./05-cloudfront-vs-route53-vs-global-accelerator.md) | CloudFront, Route 53, Global Accelerator | Important |
| 6 | [Secret](./06-secrets-manager-vs-parameter-store.md) | Secrets Manager, Parameter Store, KMS | Must know |
| 7 | [Load balancing](./07-alb-vs-nlb-vs-gwlb-vs-api-gateway.md) | ALB, NLB, GWLB, API Gateway | Must know |
| 8 | [Kết nối mạng](./08-vpc-connectivity.md) | Peering, TGW, PrivateLink, VPN, DX | Must know |

## Thứ tự đọc đề xuất

```mermaid
flowchart LR
  s["1 Storage"] --> d["2 Database"] --> m["3 Messaging"] --> c["4 Compute"]
  c --> l["7 Load balancing"] --> n["8 Kết nối mạng"] --> e["5 Edge"] --> k["6 Secret"]
```

## Cách đọc một câu hỏi so sánh

1. Gạch **yêu cầu cứng** (protocol, thứ tự, thời gian chạy, Region). Đáp án vi phạm thì loại.
2. Tìm **tiêu chí tối ưu**: MOST cost-effective, LEAST operational overhead, MOST resilient.
3. Trong các đáp án còn lại, chọn cái thoả tiêu chí đó, không chọn cái nhiều tính năng nhất.

## Lỗi thường gặp

- ❌ Học thuộc keyword rồi chọn ngay. ✅ Keyword chỉ gợi ý, yêu cầu cứng quyết định.
- ❌ Tin số liệu nhớ từ tài liệu cũ (Lambda 15 phút, SQS 256 KB, S3 object 5 TB). ✅ Dùng số hiện hành (30 phút, 1 MiB, 50 TB) và biết đề cũ có thể còn dùng số cũ.
- ❌ Đề xuất dịch vụ đã đóng với khách mới cho thiết kế mới (App Runner, Snow Family). ✅ Dùng phương án thay thế.

## Câu hỏi phỏng vấn

> [!question]- Khi so sánh hai dịch vụ, nên trình bày theo khung nào?
> Yêu cầu chức năng, sau đó khả năng scale và chịu lỗi, công vận hành, chi phí, và giới hạn cứng. Kết thúc bằng khuyến nghị kèm điều kiện khiến bạn đổi ý.

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [AWS Decision Guides](https://aws.amazon.com/getting-started/decision-guides/)

## Xem tiếp / Liên kết liên quan

- [Glossary](../99-glossary.md)
- [07 Cheatsheets](../07-cheatsheets/README.md)

← [03 Architecture Patterns](../03-architecture-patterns/README.md) · [01 Storage](./01-s3-vs-ebs-vs-efs-vs-fsx.md) →
