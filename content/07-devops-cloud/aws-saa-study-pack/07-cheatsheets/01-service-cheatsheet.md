---
title: "Service Cheatsheet"
status: done
---

# Service Cheatsheet

Một dòng cho mỗi service: chọn khi nào, tránh khi nào, dễ nhầm với gì.

> [!summary] Tóm tắt 30 giây
> - Đọc đề, gạch yêu cầu cứng, rồi tra bảng.
> - Hai đáp án đều chạy được: ưu tiên phương án managed, ít vận hành, trừ khi đề nói khác.
> - Kiểm tra bảng cuối: dịch vụ đã đóng với khách mới thì không đề xuất cho thiết kế mới.

## Mục lục

- [Compute](#compute)
- [Storage](#storage)
- [Database và analytics](#database-và-analytics)
- [Networking và edge](#networking-và-edge)
- [Integration](#integration)
- [Observability và governance](#observability-và-governance)
- [Security](#security)
- [Không đề xuất cho thiết kế mới](#không-đề-xuất-cho-thiết-kế-mới)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Compute

| Service | Chọn khi | Tránh khi | Dễ nhầm |
|---|---|---|---|
| [EC2](../02-core-services/01-ec2.md) | Toàn quyền OS, GPU, BYOL | Muốn ít vận hành | ECS |
| [Lambda](../02-core-services/09-lambda.md) | Theo sự kiện, tải thưa, tới 30 phút | Job nhiều giờ | Fargate |
| ECS, EKS | Điều phối container (EKS nếu cần Kubernetes) | Chỉ một function nhỏ | Fargate |
| Fargate | Container không quản server | Cần GPU, truy cập host | ECS |
| AWS Batch | Job batch, hàng đợi, Spot | API online | Lambda |
| Elastic Beanstalk | Đưa code lên, AWS dựng ALB và ASG | Cần kiến trúc tuỳ biến sâu | CloudFormation |
| [Auto Scaling](../02-core-services/08-elb-and-auto-scaling.md) | Thêm bớt capacity theo tải, thay instance lỗi | App stateful không tách được | ELB |

## Storage

| Service | Chọn khi | Tránh khi | Dễ nhầm |
|---|---|---|---|
| [S3](../02-core-services/03-s3.md) | Object, static asset, data lake, backup | Database cần sửa block | EFS |
| [EBS](../02-core-services/02-ebs-efs-fsx.md) | Ổ đĩa cho một EC2 | Chia sẻ đa AZ | Instance Store |
| EFS | File share NFS cho Linux | Windows | FSx |
| FSx | SMB, Lustre, ONTAP, OpenZFS | NFS Linux đơn giản | EFS |
| Storage Gateway | On-premises dùng storage AWS (File, Volume, Tape) | Ứng dụng đã ở AWS | DataSync |
| AWS Backup | Backup tập trung nhiều service | Replication thời gian thực | Snapshot |

## Database và analytics

| Service | Chọn khi | Tránh khi | Dễ nhầm |
|---|---|---|---|
| [RDS](../02-core-services/04-rds-aurora.md) | SQL managed, nhiều engine | Scale ghi rất lớn | Aurora |
| Aurora | MySQL, PostgreSQL cần HA và đọc nhiều | Cần Oracle, SQL Server | RDS |
| [DynamoDB](../02-core-services/05-dynamodb.md) | Key-value scale lớn | JOIN, ad-hoc query | DocumentDB |
| ElastiCache | Cache, session, leaderboard (Valkey, Redis OSS, Memcached) | Nguồn dữ liệu chính bền vững | DAX, MemoryDB |
| MemoryDB | In-memory bền vững làm database chính | Chỉ cần cache | ElastiCache |
| DocumentDB, Neptune, Keyspaces, Timestream | MongoDB, graph, Cassandra, time series | Nhu cầu chung | DynamoDB |
| Redshift | Data warehouse | OLTP | Athena |
| Athena | SQL serverless trên S3 | Truy vấn liên tục độ trễ thấp | Redshift |
| Glue | ETL serverless, Data Catalog | Stream độ trễ mili giây | EMR |
| EMR | Spark, Hadoop tuỳ biến | Chỉ truy vấn SQL đơn giản | Glue |
| OpenSearch | Full-text search, phân tích log | Nguồn dữ liệu giao dịch | CloudWatch Logs Insights |

## Networking và edge

| Service | Chọn khi | Tránh khi | Dễ nhầm |
|---|---|---|---|
| [VPC](../02-core-services/06-vpc.md) | Cô lập mạng | | |
| [Route 53](../02-core-services/07-route53.md) | DNS, routing policy, health check | Cần cache | CloudFront |
| [CloudFront](../02-core-services/12-cloudfront.md) | CDN HTTP | Protocol không phải HTTP | Global Accelerator |
| Global Accelerator | IP tĩnh toàn cầu, TCP, UDP | Cần cache | CloudFront |
| ALB, NLB, GWLB | Layer 7, layer 4, appliance | | API Gateway |
| [API Gateway](../02-core-services/10-api-gateway.md) | Auth, throttle, API key, serverless API | Chỉ cần chia tải | ALB |
| Transit Gateway, PrivateLink, DX, VPN | Kết nối, xem [bài so sánh](../04-comparison-guides/08-vpc-connectivity.md) | | |

## Integration

| Service | Chọn khi | Tránh khi | Dễ nhầm |
|---|---|---|---|
| [SQS](../02-core-services/11-sqs-sns-eventbridge.md) | Buffer, phân việc | Fanout | SNS |
| SNS | Fanout, email, SMS, push | Cần kéo sau | SQS |
| EventBridge | Định tuyến event, SaaS, Scheduler | Hàng đợi việc | SNS |
| Step Functions | Workflow nhiều bước, retry, chờ | Chỉ chuyển message | SQS |
| Kinesis Data Streams | Stream real-time, replay | Hàng đợi việc đơn giản | SQS, Firehose |
| Data Firehose | Đổ stream vào S3, Redshift, OpenSearch, không quản consumer | Cần xử lý tuỳ ý và replay | Kinesis |
| Amazon MQ, MSK | Giữ protocol broker cũ, Kafka | Ứng dụng mới không cần | SQS |
| AppSync | GraphQL, subscription | REST đơn giản | API Gateway |

## Observability và governance

| Service | Trả lời câu hỏi |
|---|---|
| [CloudWatch](../02-core-services/13-cloudwatch-cloudtrail-config.md) | Hệ thống đang khoẻ không: metric, log, alarm |
| CloudTrail | Ai gọi API gì, khi nào, từ đâu |
| Config | Tài nguyên cấu hình ra sao, có tuân thủ không |
| X-Ray | Request chậm ở đâu |
| Organizations, Control Tower | Quản lý nhiều account, guardrail |
| Systems Manager | Vận hành fleet: Session Manager, Patch Manager, Run Command |
| CloudFormation | Hạ tầng dạng code |
| Trusted Advisor, Compute Optimizer | Gợi ý tối ưu, rightsizing |
| Cost Explorer, Budgets | Phân tích chi phí, cảnh báo ngân sách |

Memory và disk của EC2 **không** có sẵn trong CloudWatch, cần CloudWatch agent.

## Security

Bảng chi tiết ở [Security Cheatsheet](./03-security-cheatsheet.md).

| Cần | Dùng |
|---|---|
| Khoá mã hoá | [KMS](../02-core-services/14-kms-secrets-manager-parameter-store.md) |
| Secret có rotation | Secrets Manager |
| Cấu hình, SecureString | Parameter Store |
| Đăng nhập cho người dùng của app | Cognito |
| Đăng nhập nhân viên vào nhiều account | IAM Identity Center |

## Không đề xuất cho thiết kế mới

| Dịch vụ, tính năng | Trạng thái | Thay bằng |
|---|---|---|
| Snow Family, Snowball Edge | Không nhận khách mới | DataSync, Data Transfer Terminal, Outposts |
| App Runner | Đóng khách mới từ 30/04/2026 | ECS Express Mode |
| Migration Hub, Application Discovery Service | Không nhận khách mới từ 07/11/2025 | AWS Transform |
| FSx File Gateway | Đóng khách mới từ 28/10/2024 | FSx for Windows |
| Launch Configuration | Lỗi thời | Launch Template |
| CloudFront OAI | Cách cũ | OAC |
| NAT instance | Tự quản | NAT gateway |

Dịch vụ vẫn có thể còn trong danh sách in-scope của đề thi.

## Lỗi thường gặp

- ❌ Dùng CloudTrail để xem CPU. ✅ CloudWatch.
- ❌ Dùng CloudWatch để tìm ai xoá bucket. ✅ CloudTrail.
- ❌ Chọn service vì tên nghe đúng. ✅ Đối chiếu cột "Tránh khi".

## Câu hỏi phỏng vấn

> [!question]- CloudWatch, CloudTrail, Config khác nhau thế nào?
> CloudWatch đo hoạt động, CloudTrail ghi hành động API, Config ghi trạng thái cấu hình theo thời gian và đánh giá tuân thủ.

> [!question]- Kinesis Data Streams và Data Firehose khác gì?
> Data Streams lưu record để nhiều consumer đọc và replay, bạn viết consumer. Firehose chỉ chuyển dữ liệu tới đích, có buffer, không replay.

## Tham khảo

- [In-scope services SAA-C03](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/saa-03-in-scope-services.html)
- [Service availability changes](https://aws.amazon.com/about-aws/whats-new/2026/03/aws-service-availability)
- [Snowball Edge availability](https://docs.aws.amazon.com/snowball/latest/developer-guide/snowball-edge-availability-change.html)

← [Mục lục 07](./README.md) · [Architecture Cheatsheet](./02-architecture-cheatsheet.md) →
