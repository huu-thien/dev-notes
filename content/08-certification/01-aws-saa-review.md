---
title: AWS SAA - Độ tin cậy của khoá học tương tác
status: done
---

# AWS SAA - Độ tin cậy của khoá học tương tác

> [!summary] Tóm tắt 30 giây
> - Đợt kiểm ngày 23/12/2026. Giải mù 278/278 câu khớp đáp án; sửa 17 chỗ (chủ yếu do AWS mới thay đổi hoặc diễn đạt thiếu điều kiện).
> - Đây **không phải kiểm định của con người**: người soạn và người kiểm đều là AI cùng loại, nên có thể cùng sai ở một chỗ.
> - Nhiều chi tiết **chưa đối chiếu tài liệu**. Trước khi đi thi, tin tài liệu AWS chính thức hơn trang này.

## Mục lục

- [Cách đã kiểm](#cách-đã-kiểm)
- [Đọc kết quả thế nào](#đọc-kết-quả-thế-nào)
- [Đã sửa](#đã-sửa)
- [Độ tin cậy theo phần](#độ-tin-cậy-theo-phần)
- [Chủ đề đã bổ sung sau đợt kiểm đầu](#chủ-đề-đã-bổ-sung-sau-đợt-kiểm-đầu)
- [Tham khảo](#tham-khảo)

## Cách đã kiểm

1. Tách câu hỏi thành bản **không có đáp án**, 4 agent khác người soạn giải mù rồi mới so với đáp án.
2. Đối chiếu một phần khẳng định (số liệu, giới hạn, giá, tính năng mới hoặc đã ngừng) với docs.aws.amazon.com và trang giá.
3. Đọc bài học, chú thích sa bàn và kịch bản để tìm chỗ sai.

Chỉ áp dụng cho khoá học tương tác ở mục Certification. Các ghi chú ở chủ đề khác không nằm trong đợt này.

## Đọc kết quả thế nào

| Điều | Ý nghĩa |
|---|---|
| 278/278 khớp | Đáp án nhất quán, không có lỗi gõ nhầm rõ ràng. **Không** chứng minh mọi đáp án đúng. |
| "Đã đối chiếu" | Đã mở trang AWS. Công cụ đọc trang trả bản tóm tắt, không phải lúc nào cũng nguyên văn. |
| "Chưa xác minh" | Viết theo hiểu biết sẵn có. Có thể đúng nhưng chưa ai kiểm bằng tài liệu. |
| Đơn giá trong ví dụ | Số minh hoạ hoặc giá một Region, không dùng để dự toán. |

Riêng đề thi thử, chỉ **17/65** câu được mở tài liệu để đối chiếu. 48 câu còn lại mới qua giải mù.

## Đã sửa

| Phần | Nội dung sửa |
|---|---|
| Đề thi, câu 40 | Lựa chọn nhiễu về mount S3 làm ổ đĩa không còn chắc sai (S3 Files cho mount qua NFS); đổi sang Mountpoint for Amazon S3 |
| Đề thi, câu 42 | Tên gọi "Aurora serverless (v2)" |
| Compute | AWS ngừng bán Outposts server 1U/2U cho khách mới |
| Compute | Hop limit mặc định của IMDS không phải luôn là 1 |
| HA và DR | Aurora Global: RTO cỡ phút, "dưới 1 phút" là con số AWS quảng bá |
| DNS và edge | Điều kiện kích hoạt origin failover của CloudFront |
| IAM | Điều kiện replicate IAM Identity Center sang Region khác; Simple AD đóng với khách mới |
| VPC | Giá VPN tính theo connection-hour, không theo tunnel |
| Bảo mật | App Runner đã đóng với khách mới |
| S3 | Lời khuyên về đặt tên key và prefix |
| Storage | Hardware Appliance ngừng bán; EBS Multi-AZ không gắn với một AZ |
| Analytics và AI/ML | Một câu quiz về Lambda còn mơ hồ; tên hai tính năng Rekognition đã đóng |
| HA và DR | License Manager: phạm vi theo dõi RDS chỉ gồm Oracle và Db2 |
| Serverless | AWS Proton đã ngừng hỗ trợ từ 07/10/2026 |

## Độ tin cậy theo phần

| Chặng | Đã đối chiếu tài liệu | Chưa xác minh (đáng chú ý) |
|---|---|---|
| Nền tảng | Số Region/AZ, edge location, cấu trúc đề | Phí cross-AZ 0,01 USD/GB, chi tiết Well-Architected |
| IAM | Quota, SCP/RCP, Control Tower, Identity Center | Logic đánh giá policy, permissions boundary, External ID |
| VPC | Quota, route, NAT, endpoint, peering, TGW, VPN, Direct Connect | Hành vi cơ bản của security group và NACL |
| Compute | Cách mua, Savings Plans, hibernation, placement group | Chi tiết Spot, automatic recovery |
| Scaling | Health check, giá ELB, warm pool | GWLB, scaling policy, instance refresh |
| S3 | Storage class, lifecycle, restore, Object Lock | Giá nhiều class, Transfer Acceleration, MFA delete |
| Storage | EBS, EFS, Snowball, Storage Gateway | Throughput EFS, từng loại FSx, AWS Backup |
| Database | Aurora serverless và Global, Multi-AZ cluster, global tables | Thời gian failover, giới hạn DynamoDB |
| DNS và edge | Routing policy, health check, giá Route 53 và CloudFront | TTL mặc định, price class |
| Serverless | Giới hạn Lambda, SQS, API Gateway, EventBridge | Step Functions, SNS |
| Bảo mật | KMS, ACM, WAF, Shield, Secrets Manager | CloudHSM, Cognito, Config, Macie |
| HA và DR | Zonal shift, Vault Lock, DRS | RPO/RTO của 4 chiến lược DR chỉ là cỡ độ lớn |
| Analytics | Kinesis, Firehose, Athena, DataSync | MSK, Glue, EMR, Redshift, DMS |
| Chi phí | Cost Explorer, Budgets, Compute Optimizer | Cost Optimization Hub, Data Exports |

Một vài mục dựa một phần vào nguồn thứ cấp hoặc chỉ thấy qua kết quả tìm kiếm: giá S3 Standard và Deep Archive, S3 Files, đổi tên AWS Transform MGN. Hai trang AWS còn mâu thuẫn nhau về giới hạn calculated health check của Route 53 (255 và 256).

## Chủ đề đã bổ sung sau đợt kiểm đầu

Đã thêm bài hoặc mục cho các chủ đề trước đó chưa chặng nào đề cập, kèm 21 câu quiz:

| Chặng | Bổ sung |
|---|---|
| Analytics, migration và AI/ML | Comprehend, Polly, Rekognition, Textract, Transcribe, Translate, Lex, SageMaker AI, Data Exchange, Data Pipeline, Device Farm, Kinesis Video Streams |
| S3 | Requester Pays |
| Serverless và container | Elastic Beanstalk, Serverless Application Repository, ECS Anywhere, EKS Anywhere, EKS Distro, Proton |
| VPC | AWS Client VPN |
| HA, DR và giám sát | AWS Health, Managed Service for Prometheus, Managed Grafana, Service Catalog, License Manager |

> [!warning] Sẽ đổi trong thời gian gần
> AWS Data Exchange không nhận subscriber mới sau **15/01/2027**. Câu quiz và bài học về dịch vụ này cần xem lại sau mốc đó.

Chưa xác minh bằng tài liệu trong phần mới: chi tiết Polly, Transcribe, Translate, Lex; xác thực của Client VPN; một số chi tiết License Manager và Beanstalk. Việc phủ đủ mới được đối chiếu theo **tên dịch vụ**, chưa theo độ sâu từng task statement.

## Tham khảo

- [Exam guide SAA-C03](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [Trang chứng chỉ Solutions Architect Associate](https://aws.amazon.com/certification/certified-solutions-architect-associate/)
- [Quota VPC](https://docs.aws.amazon.com/vpc/latest/userguide/amazon-vpc-limits.html), [quota IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_iam-quotas.html), [giới hạn Lambda](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [S3 storage class](https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html), [EBS volume type](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volume-types.html), [Aurora Global Database](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html)
