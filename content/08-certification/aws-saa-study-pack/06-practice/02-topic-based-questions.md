---
title: Topic-Based Questions
status: done
---

# Topic-Based Questions

> [!summary] Tóm tắt 30 giây
> - Mỗi nhóm kiểm tra một cặp/cụm dễ nhầm.
> - Sai câu nào thì mở đúng file được dẫn ở cuối phần giải thích.
> - Tự nói được vì sao 3 phương án kia sai mới tính là thuộc.

Câu ngắn, mỗi câu soi một cặp dịch vụ hay nhầm (xem [exam traps](../05-exam-drills/02-exam-traps.md)). Nên trả lời trong dưới 1 phút mỗi câu.

## Mục lục

- [Security Group vs NACL](#security-group-vs-nacl)
- [Internet Gateway vs NAT Gateway](#internet-gateway-vs-nat-gateway)
- [Multi-AZ vs Read Replica](#multi-az-vs-read-replica)
- [RDS/Aurora vs DynamoDB](#rdsaurora-vs-dynamodb)
- [S3 vs EBS vs EFS vs FSx](#s3-vs-ebs-vs-efs-vs-fsx)
- [Lambda vs ECS/Fargate vs EC2](#lambda-vs-ecsfargate-vs-ec2)
- [API Gateway vs ALB](#api-gateway-vs-alb)
- [SQS vs SNS vs EventBridge](#sqs-vs-sns-vs-eventbridge)
- [CloudWatch vs CloudTrail vs Config](#cloudwatch-vs-cloudtrail-vs-config)
- [KMS vs Secrets Manager vs Parameter Store](#kms-vs-secrets-manager-vs-parameter-store)
- [Route 53 vs CloudFront vs Global Accelerator](#route-53-vs-cloudfront-vs-global-accelerator)
- [HA vs Fault Tolerance vs DR](#ha-vs-fault-tolerance-vs-dr)
- [Backup vs HA vs DR](#backup-vs-ha-vs-dr)
- [SQS Standard vs FIFO](#sqs-standard-vs-fifo)
- [Chi phí](#chi-phí)
- [IAM và bảo vệ dữ liệu](#iam-và-bảo-vệ-dữ-liệu)
- [Phân bổ domain](#phân-bổ-domain)
- [Tham khảo](#tham-khảo)

## Security Group vs NACL

### Câu 1

Thành phần nào gắn ở mức network interface, stateful và chỉ có allow rule?

- **A.** Route table.
- **B.** Security group.
- **C.** VPC Flow Logs.
- **D.** Network ACL.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 1 · Secure
>
> - **A — sai.** Quyết định đường đi của gói tin, không lọc theo port hay protocol.
> - **B — đúng.** Gắn vào ENI, traffic trả về được cho phép tự động, cái gì không allow thì bị chặn.
> - **C — sai.** Chỉ ghi lại metadata của traffic, không cho phép hay chặn gì.
> - **D — sai.** Gắn ở subnet, stateless và có cả deny rule.
>
> Đọc lại: [03-networking-basics.md](../01-foundation/03-networking-basics.md) · [06-vpc.md](../02-core-services/06-vpc.md)

### Câu 2

Cần chặn một dải IP cụ thể đang tấn công một subnet, trong khi các nguồn khác vẫn truy cập bình thường. Dùng gì ở lớp VPC?

- **A.** Xóa route local trong route table của subnet.
- **B.** Thêm deny rule vào network ACL của subnet, số rule nhỏ hơn rule allow.
- **C.** Thêm deny rule vào security group.
- **D.** Viết KMS key policy từ chối dải IP đó.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 1 · Secure
>
> - **A — sai.** Không xóa được route local và route không lọc theo IP nguồn.
> - **B — đúng.** NACL hỗ trợ deny và xét rule theo số tăng dần, dừng ở rule khớp đầu tiên.
> - **C — sai.** Security group không có deny rule.
> - **D — sai.** KMS key policy điều khiển việc dùng key, không lọc traffic mạng.
>
> **Lưu ý:** Ở lớp ứng dụng HTTP còn có AWS WAF trên ALB, CloudFront, API Gateway.
>
> Đọc lại: [03-networking-basics.md](../01-foundation/03-networking-basics.md) · [06-security-architecture.md](../03-architecture-patterns/06-security-architecture.md)

## Internet Gateway vs NAT Gateway

### Câu 3

Thành phần nào cho tài nguyên có public IPv4 trong VPC giao tiếp hai chiều với internet?

- **A.** AWS Transit Gateway.
- **B.** Gateway VPC endpoint.
- **C.** NAT gateway.
- **D.** Internet Gateway.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 1 · Secure
>
> - **A — sai.** Hub nối các VPC và mạng on-premises, tự nó không phải cửa ra internet.
> - **B — sai.** Chỉ đưa traffic tới S3 và DynamoDB trên mạng AWS.
> - **C — sai.** Chỉ cho kết nối khởi tạo từ bên trong.
> - **D — đúng.** Làm NAT 1:1 cho public IPv4 và cho cả kết nối đi vào lẫn đi ra, khi route table trỏ tới nó.
>
> Đọc lại: [06-vpc.md](../02-core-services/06-vpc.md)

### Câu 4

Instance trong VPC chỉ cần đi ra internet bằng IPv6, không cho internet chủ động kết nối vào. Dùng gì?

- **A.** Egress-only internet gateway.
- **B.** Interface VPC endpoint.
- **C.** NAT gateway cho route ::/0.
- **D.** Internet Gateway với route ::/0.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 1 · Secure
>
> - **A — đúng.** Là thành phần outbound-only dành riêng cho IPv6.
> - **B — sai.** Dùng để truy cập dịch vụ qua PrivateLink, không phải ra internet.
> - **C — sai.** NAT gateway phục vụ IPv4 (và NAT64 cho đích IPv4), không phải cửa ra IPv6 thông thường.
> - **D — sai.** IPv6 là địa chỉ công khai nên IGW cho cả kết nối đi vào nếu security group mở.
>
> Đọc lại: [06-vpc.md](../02-core-services/06-vpc.md)

## Multi-AZ vs Read Replica

### Câu 5

Tính năng RDS nào tự động failover sang bản sao ở AZ khác khi primary hỏng?

- **A.** Automated backup.
- **B.** Manual snapshot.
- **C.** Read Replica.
- **D.** Multi-AZ deployment.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 2 · Resilient
>
> - **A — sai.** Cho point-in-time restore ra instance mới, không failover.
> - **B — sai.** Bản chụp để restore thủ công.
> - **C — sai.** Dùng cho scale đọc; muốn thành primary phải promote.
> - **D — đúng.** Replication đồng bộ (hoặc semi-synchronous với DB cluster) và RDS tự failover.
>
> Đọc lại: [04-rds-aurora.md](../02-core-services/04-rds-aurora.md)

### Câu 6

Cần thêm năng lực đọc cho ứng dụng báo cáo trên RDS for MySQL, chấp nhận dữ liệu trễ. Chọn gì?

- **A.** Read Replica.
- **B.** RDS Proxy.
- **C.** Tăng backup retention.
- **D.** Standby của Multi-AZ DB instance deployment.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 3 · High-Performing
>
> - **A — đúng.** Replication bất đồng bộ, có endpoint riêng để đọc.
> - **B — sai.** Gom và tái sử dụng connection, không tạo thêm bản sao dữ liệu.
> - **C — sai.** Chỉ kéo dài thời gian giữ backup.
> - **D — sai.** Không nhận kết nối đọc.
>
> Đọc lại: [04-rds-aurora.md](../02-core-services/04-rds-aurora.md) · [02-rds-vs-aurora-vs-dynamodb.md](../04-comparison-guides/02-rds-vs-aurora-vs-dynamodb.md)

## RDS/Aurora vs DynamoDB

### Câu 7

Ứng dụng cần truy vấn SQL JOIN nhiều bảng và transaction giữa nhiều entity có ràng buộc khóa ngoại. Chọn loại database nào?

- **A.** Amazon ElastiCache.
- **B.** Amazon DynamoDB.
- **C.** Amazon RDS hoặc Aurora.
- **D.** Amazon S3.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 3 · High-Performing
>
> - **A — sai.** In-memory cache, không phải nguồn dữ liệu quan hệ chính.
> - **B — sai.** Có transaction nhưng không có JOIN hay khóa ngoại.
> - **C — đúng.** Relational database có JOIN, ràng buộc và transaction SQL.
> - **D — sai.** Object storage, không phải database giao dịch.
>
> Đọc lại: [02-rds-vs-aurora-vs-dynamodb.md](../04-comparison-guides/02-rds-vs-aurora-vs-dynamodb.md)

### Câu 8

Lý do chính đáng nhất để chọn DynamoDB thay vì RDS/Aurora là gì?

- **A.** DynamoDB mới hơn nên luôn được ưu tiên.
- **B.** DynamoDB hỗ trợ đầy đủ SQL như RDS.
- **C.** DynamoDB luôn rẻ hơn RDS.
- **D.** Access pattern theo key đã biết rõ, cần scale rất lớn với độ trễ thấp ổn định, không cần JOIN.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 3 · High-Performing
>
> - **A — sai.** Tuổi dịch vụ không phải tiêu chí thiết kế.
> - **B — sai.** PartiQL chỉ là cú pháp giống SQL cho một số thao tác, không có JOIN.
> - **C — sai.** Chi phí phụ thuộc mô hình truy cập; tải nặng đều hoặc scan nhiều có thể đắt hơn.
> - **D — đúng.** Đây đúng là điểm mạnh của key-value/document store.
>
> Đọc lại: [05-dynamodb.md](../02-core-services/05-dynamodb.md) · [02-rds-vs-aurora-vs-dynamodb.md](../04-comparison-guides/02-rds-vs-aurora-vs-dynamodb.md)

## S3 vs EBS vs EFS vs FSx

### Câu 9

Nhiều EC2 Linux ở nhiều AZ cần mount chung một POSIX file system. Chọn gì?

- **A.** Amazon EFS.
- **B.** Instance store.
- **C.** Amazon S3.
- **D.** EBS gp3 dùng Multi-Attach.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 3 · High-Performing
>
> - **A — đúng.** NFS file system có mount target ở mỗi AZ.
> - **B — sai.** Ổ cục bộ của một instance, không chia sẻ.
> - **C — sai.** Object storage qua API, không phải file system POSIX.
> - **D — sai.** Multi-Attach chỉ có ở io1/io2.
>
> **Lưu ý:** EBS Multi-Attach (io1/io2) chỉ trong cùng 1 AZ và cần cluster-aware file system.
>
> Đọc lại: [01-s3-vs-ebs-vs-efs-vs-fsx.md](../04-comparison-guides/01-s3-vs-ebs-vs-efs-vs-fsx.md)

### Câu 10

Ứng dụng cần sửa một vài byte giữa file lớn và khóa file theo POSIX. Dịch vụ nào không đáp ứng trực tiếp?

- **A.** Amazon S3.
- **B.** Amazon EFS.
- **C.** Amazon FSx for Lustre.
- **D.** Amazon EBS với file system ext4.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 3 · High-Performing
>
> - **A — đúng.** S3 general purpose làm việc theo object: sửa nội dung là ghi object mới, không có POSIX lock.
> - **B — sai.** Hỗ trợ ghi tại chỗ và file lock qua NFS.
> - **C — sai.** File system POSIX, hỗ trợ ghi tại chỗ.
> - **D — sai.** Block storage, file system trên đó hỗ trợ đầy đủ.
>
> Đọc lại: [01-s3-vs-ebs-vs-efs-vs-fsx.md](../04-comparison-guides/01-s3-vs-ebs-vs-efs-vs-fsx.md) · [03-s3.md](../02-core-services/03-s3.md)

### Câu 11

File server cần giao thức SMB và Active Directory cho client Windows. Dịch vụ quản lý nào phù hợp?

- **A.** EBS gắn vào EC2 Linux.
- **B.** Amazon FSx for Windows File Server.
- **C.** Amazon S3.
- **D.** Amazon EFS.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 3 · High-Performing
>
> - **A — sai.** Phải tự dựng và vận hành Samba, không phải dịch vụ quản lý.
> - **B — đúng.** SMB, NTFS và tích hợp AD sẵn.
> - **C — sai.** Không phục vụ SMB.
> - **D — sai.** Chỉ NFS cho Linux.
>
> Đọc lại: [02-ebs-efs-fsx.md](../02-core-services/02-ebs-efs-fsx.md) · [01-s3-vs-ebs-vs-efs-vs-fsx.md](../04-comparison-guides/01-s3-vs-ebs-vs-efs-vs-fsx.md)

## Lambda vs ECS/Fargate vs EC2

### Câu 12

Mô hình compute nào không phù hợp cho một process phải chạy liên tục nhiều giờ và giữ state trong bộ nhớ giữa các request?

- **A.** AWS Lambda function thông thường.
- **B.** Amazon EC2.
- **C.** ECS trên EC2.
- **D.** ECS service trên Fargate.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 3 · High-Performing
>
> - **A — đúng.** Invocation có giới hạn thời gian và execution environment không được đảm bảo giữ state.
> - **B — sai.** Process chạy bao lâu tùy ý.
> - **C — sai.** Container chạy dài hạn trên instance bạn quản lý.
> - **D — sai.** Task của service chạy dài hạn.
>
> **Lưu ý:** Timeout tối đa của Lambda function hiện là 30 phút (trước đây 15 phút). Durable Functions cho workflow dài nhưng là chuỗi bước có checkpoint, không phải process giữ state trong RAM.
>
> Đọc lại: [04-lambda-vs-ecs-vs-ec2.md](../04-comparison-guides/04-lambda-vs-ecs-vs-ec2.md) · [09-lambda.md](../02-core-services/09-lambda.md)

### Câu 13

Khác biệt cốt lõi giữa chạy container trên Fargate và trên EC2 là gì?

- **A.** Fargate chỉ chạy ứng dụng Python.
- **B.** Với Fargate AWS quản lý máy chủ bên dưới; với EC2 bạn tự quản instance và được kiểm soát host.
- **C.** Fargate luôn nhanh hơn EC2.
- **D.** EC2 không chạy được container.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 2 · Resilient
>
> - **A — sai.** Fargate chạy container image bất kỳ ngôn ngữ.
> - **B — đúng.** Đó là trade-off giữa operational overhead và quyền kiểm soát.
> - **C — sai.** Hiệu năng phụ thuộc cấu hình, không có đảm bảo đó.
> - **D — sai.** ECS và EKS đều chạy trên EC2.
>
> Đọc lại: [04-lambda-vs-ecs-vs-ec2.md](../04-comparison-guides/04-lambda-vs-ecs-vs-ec2.md)

## API Gateway vs ALB

### Câu 14

Dịch vụ nào có sẵn throttling theo client, API key và usage plan cho REST API?

- **A.** Amazon Route 53.
- **B.** Application Load Balancer.
- **C.** Amazon API Gateway.
- **D.** Network Load Balancer.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 1 · Secure
>
> - **A — sai.** Chỉ trả lời DNS.
> - **B — sai.** Định tuyến Layer 7, không có usage plan.
> - **C — đúng.** REST API hỗ trợ usage plan và API key.
> - **D — sai.** Layer 4, không hiểu request HTTP để áp quota.
>
> Đọc lại: [10-api-gateway.md](../02-core-services/10-api-gateway.md)

### Câu 15

API HTTP nội bộ chạy trên container, lưu lượng cao và đều, chỉ cần routing theo path và health check, không cần API management. Chọn gì cho gọn và tiết kiệm?

- **A.** Network Load Balancer.
- **B.** API Gateway REST API.
- **C.** Application Load Balancer.
- **D.** Một CloudFront distribution trỏ thẳng vào IP từng container.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Không định tuyến theo path HTTP.
> - **B — sai.** Trả theo request cho các tính năng không dùng.
> - **C — đúng.** Tính tiền theo giờ và LCU, thường kinh tế hơn tính theo từng request khi lưu lượng lớn đều, đủ routing và health check.
> - **D — sai.** CloudFront không cân bằng tải và không theo dõi vòng đời container.
>
> Đọc lại: [10-api-gateway.md](../02-core-services/10-api-gateway.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

## SQS vs SNS vs EventBridge

### Câu 16

Dịch vụ nào giữ message cho tới khi consumer xử lý xong và xóa (hoặc hết retention)?

- **A.** Amazon SNS.
- **B.** Amazon SQS.
- **C.** Amazon CloudWatch.
- **D.** Amazon EventBridge.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 2 · Resilient
>
> - **A — sai.** Đẩy message tới subscriber ngay khi publish.
> - **B — đúng.** Hàng đợi kéo, có visibility timeout và DLQ.
> - **C — sai.** Dịch vụ giám sát, không phải message queue.
> - **D — sai.** Router đẩy event tới target; archive dùng để replay chứ không phải hàng đợi tiêu thụ.
>
> Đọc lại: [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md)

### Câu 17

Phát biểu nào đúng về Amazon SNS standard topic?

- **A.** SNS là hàng đợi để subscriber kéo message khi nào rảnh.
- **B.** SNS đẩy bản sao tới mọi subscription; muốn consumer xử lý theo tốc độ riêng thì subscribe SQS queue vào topic.
- **C.** Mỗi topic chỉ có 1 subscriber.
- **D.** SNS có partner event source để nhận event từ SaaS như EventBridge.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 2 · Resilient
>
> - **A — sai.** SNS theo mô hình push.
> - **B — đúng.** Đây là pattern fanout + buffer.
> - **C — sai.** Một topic có rất nhiều subscription.
> - **D — sai.** Đó là tính năng của EventBridge.
>
> **Lưu ý:** SNS vẫn retry khi giao lỗi và hỗ trợ DLQ cho subscription, nhưng không phải kho để consumer đọc lại tùy ý.
>
> Đọc lại: [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md)

### Câu 18

Khi nào EventBridge hợp hơn SQS hoặc SNS?

- **A.** Khi chỉ cần một hàng đệm giữa producer và consumer.
- **B.** Khi một consumer cần kéo message theo batch và điều tiết tốc độ.
- **C.** Khi bắt buộc thứ tự FIFO nghiêm ngặt theo nhóm.
- **D.** Khi cần định tuyến event từ nhiều nguồn, gồm dịch vụ AWS và SaaS, theo nội dung.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 2 · Resilient
>
> - **A — sai.** SQS đơn giản và đúng việc hơn.
> - **B — sai.** Đó là hành vi của SQS.
> - **C — sai.** EventBridge không đảm bảo thứ tự; dùng SQS FIFO hoặc SNS FIFO.
> - **D — đúng.** Rule và event pattern làm việc này không cần code.
>
> Đọc lại: [03-sqs-vs-sns-vs-eventbridge.md](../04-comparison-guides/03-sqs-vs-sns-vs-eventbridge.md)

## CloudWatch vs CloudTrail vs Config

### Câu 19

Cần metric, log, alarm theo ngưỡng cho latency và CPU. Dùng gì?

- **A.** Amazon CloudWatch.
- **B.** AWS Config.
- **C.** AWS Trusted Advisor.
- **D.** AWS CloudTrail.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 3 · High-Performing
>
> - **A — đúng.** Nơi chứa metric, log và alarm.
> - **B — sai.** Ghi trạng thái cấu hình và đánh giá compliance.
> - **C — sai.** Đưa khuyến nghị best practice, không phải hệ thống metric và alarm của ứng dụng.
> - **D — sai.** Ghi lời gọi API.
>
> **Lưu ý:** Memory và disk của EC2 cần CloudWatch agent.
>
> Đọc lại: [13-cloudwatch-cloudtrail-config.md](../02-core-services/13-cloudwatch-cloudtrail-config.md)

### Câu 20

Cần lịch sử ai đã gọi API nào, khi nào, từ đâu. Dùng gì?

- **A.** Amazon CloudWatch metrics.
- **B.** AWS Config.
- **C.** Amazon Inspector.
- **D.** AWS CloudTrail.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 1 · Secure
>
> - **A — sai.** Số liệu hiệu năng, không có identity.
> - **B — sai.** Cho biết tài nguyên trông thế nào theo thời gian, không phải nguồn chính về người gọi.
> - **C — sai.** Quét lỗ hổng phần mềm.
> - **D — đúng.** Audit log cho lời gọi API.
>
> Đọc lại: [13-cloudwatch-cloudtrail-config.md](../02-core-services/13-cloudwatch-cloudtrail-config.md)

### Câu 21

Cần biết cấu hình security group đã thay đổi thế nào theo thời gian và có còn đạt chuẩn không. Dùng gì?

- **A.** AWS Config.
- **B.** Amazon S3 server access logs.
- **C.** CloudWatch Logs.
- **D.** AWS CloudTrail.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 1 · Secure
>
> - **A — đúng.** Lưu configuration item theo thời gian và đánh giá bằng rule.
> - **B — sai.** Chỉ ghi request tới bucket.
> - **C — sai.** Chứa log ứng dụng và hệ thống, không dựng lại timeline cấu hình.
> - **D — sai.** Cho biết lời gọi nào đã xảy ra nhưng không đánh giá trạng thái đạt chuẩn.
>
> Đọc lại: [13-cloudwatch-cloudtrail-config.md](../02-core-services/13-cloudwatch-cloudtrail-config.md)

## KMS vs Secrets Manager vs Parameter Store

### Câu 22

Dịch vụ nào tạo và kiểm soát encryption key dùng bởi S3, EBS, RDS?

- **A.** Amazon Cognito.
- **B.** SSM Parameter Store.
- **C.** AWS Secrets Manager.
- **D.** AWS KMS.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 1 · Secure
>
> - **A — sai.** Quản lý người dùng ứng dụng và đăng nhập.
> - **B — sai.** Lưu tham số cấu hình, SecureString cũng dựa vào KMS.
> - **C — sai.** Lưu secret, bản thân nó cũng dùng KMS để mã hóa.
> - **D — đúng.** Quản lý vòng đời và quyền dùng key.
>
> Đọc lại: [14-kms-secrets-manager-parameter-store.md](../02-core-services/14-kms-secrets-manager-parameter-store.md)

### Câu 23

Cần rotate tự động credential database, không tự viết hạ tầng rotation. Chọn gì?

- **A.** AWS KMS.
- **B.** Amazon CloudWatch.
- **C.** SSM Parameter Store.
- **D.** AWS Secrets Manager.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 1 · Secure
>
> - **A — sai.** Rotation của KMS là xoay key material, không đổi mật khẩu database.
> - **B — sai.** Không lưu hay đổi secret.
> - **C — sai.** Không có rotation sẵn.
> - **D — đúng.** Có rotation tích hợp cho RDS, Aurora, Redshift, DocumentDB.
>
> Đọc lại: [06-secrets-manager-vs-parameter-store.md](../04-comparison-guides/06-secrets-manager-vs-parameter-store.md)

### Câu 24

Loại tham số nào của Parameter Store được mã hóa bằng KMS?

- **A.** String.
- **B.** StringList.
- **C.** SecureString.
- **D.** Không loại nào, Parameter Store không hỗ trợ mã hóa.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 1 · Secure
>
> - **A — sai.** Lưu dạng plaintext.
> - **B — sai.** Danh sách plaintext phân tách bằng dấu phẩy.
> - **C — đúng.** Giá trị được mã hóa bằng KMS key (AWS managed hoặc customer managed).
> - **D — sai.** Sai vì có SecureString.
>
> Đọc lại: [06-secrets-manager-vs-parameter-store.md](../04-comparison-guides/06-secrets-manager-vs-parameter-store.md)

## Route 53 vs CloudFront vs Global Accelerator

### Câu 25

Dịch vụ nào trả lời DNS theo policy latency, geolocation, weighted, failover?

- **A.** Amazon CloudFront.
- **B.** AWS Global Accelerator.
- **C.** Amazon Route 53.
- **D.** Amazon VPC.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 2 · Resilient
>
> - **A — sai.** CDN, chọn edge và cache nội dung.
> - **B — sai.** Định tuyến bằng anycast IP ở lớp mạng, không phải DNS routing policy.
> - **C — đúng.** Routing policy là tính năng của DNS service này.
> - **D — sai.** Mạng ảo, không phải DNS công khai.
>
> Đọc lại: [07-route53.md](../02-core-services/07-route53.md)

### Câu 26

Dịch vụ nào cache nội dung HTTP(S) tại edge location?

- **A.** Amazon CloudFront.
- **B.** AWS Direct Connect.
- **C.** Amazon Route 53.
- **D.** AWS Global Accelerator.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 3 · High-Performing
>
> - **A — đúng.** CDN của AWS.
> - **B — sai.** Đường truyền riêng từ on-premises tới AWS.
> - **C — sai.** Chỉ DNS.
> - **D — sai.** Không cache.
>
> Đọc lại: [12-cloudfront.md](../02-core-services/12-cloudfront.md)

### Câu 27

Game dùng UDP cần static anycast IP và đi qua backbone AWS, không cần cache. Chọn gì?

- **A.** Amazon Route 53.
- **B.** AWS Global Accelerator.
- **C.** Amazon CloudFront.
- **D.** S3 Transfer Acceleration.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 3 · High-Performing
>
> - **A — sai.** Trả địa chỉ rồi thôi, traffic vẫn đi internet.
> - **B — đúng.** Hỗ trợ TCP và UDP, cấp static IP, đưa traffic vào backbone ở edge gần nhất.
> - **C — sai.** Phục vụ HTTP(S), không chuyển tiếp UDP tùy ý của ứng dụng.
> - **D — sai.** Chỉ tăng tốc upload/download với S3.
>
> Đọc lại: [05-cloudfront-vs-route53-vs-global-accelerator.md](../04-comparison-guides/05-cloudfront-vs-route53-vs-global-accelerator.md)

## HA vs Fault Tolerance vs DR

### Câu 28

Mô tả nào đúng nhất?

- **A.** Ba khái niệm là một.
- **B.** HA giảm thời gian gián đoạn (chấp nhận gián đoạn ngắn); Fault Tolerance tiếp tục chạy không gián đoạn khi thành phần hỏng; DR là khôi phục sau sự cố lớn, đo bằng RTO/RPO.
- **C.** Fault Tolerance là mức thấp hơn HA.
- **D.** DR chỉ áp dụng trong một AZ.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 2 · Resilient
>
> - **A — sai.** Chúng khác nhau về mục tiêu và chi phí.
> - **B — đúng.** Ba mục tiêu khác nhau về mức độ và phạm vi.
> - **C — sai.** Ngược lại, FT yêu cầu cao hơn.
> - **D — sai.** DR thường tính tới mất cả Region hoặc hỏng dữ liệu diện rộng.
>
> Đọc lại: [01-high-availability.md](../03-architecture-patterns/01-high-availability.md) · [02-fault-tolerance.md](../03-architecture-patterns/02-fault-tolerance.md) · [07-disaster-recovery.md](../03-architecture-patterns/07-disaster-recovery.md)

## Backup vs HA vs DR

### Câu 29

RDS Single-AZ chỉ có automated backup trong cùng Region. Nhận định nào đúng?

- **A.** Đã có HA vì có backup.
- **B.** Backup hằng ngày tương đương Multi-AZ.
- **C.** Không cần gì thêm cho mọi yêu cầu resilience.
- **D.** Khôi phục được dữ liệu từ backup, nhưng không có automatic failover và chưa có phương án khi mất Region.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 2 · Resilient
>
> - **A — sai.** HA cần thành phần dự phòng chạy sẵn và failover.
> - **B — sai.** Multi-AZ replicate đồng bộ và failover; restore tạo instance mới, mất thời gian.
> - **C — sai.** Tùy RTO/RPO; cấu hình này không đáp ứng yêu cầu downtime thấp hoặc cross-Region.
> - **D — đúng.** Backup trả lời câu hỏi lấy lại dữ liệu, không phải giữ dịch vụ chạy.
>
> Đọc lại: [07-disaster-recovery.md](../03-architecture-patterns/07-disaster-recovery.md) · [04-rds-aurora.md](../02-core-services/04-rds-aurora.md)

## SQS Standard vs FIFO

### Câu 30

Khi nào chọn SQS FIFO thay vì Standard?

- **A.** Khi cần throughput cao nhất và không quan tâm thứ tự.
- **B.** Luôn luôn, FIFO tốt hơn mọi mặt.
- **C.** Khi cần giữ thứ tự trong từng message group và loại message gửi trùng, chấp nhận giới hạn throughput.
- **D.** Hai loại giống nhau về thứ tự và trùng lặp.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 2 · Resilient
>
> - **A — sai.** Đó là Standard.
> - **B — sai.** FIFO có giới hạn throughput theo partition.
> - **C — đúng.** FIFO có ordering theo MessageGroupId và deduplication ID.
> - **D — sai.** Standard giao ít nhất một lần và chỉ best-effort ordering.
>
> **Lưu ý:** Deduplication của FIFO có cửa sổ 5 phút; consumer vẫn nên idempotent.
>
> Đọc lại: [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md)

### Câu 31

Producer cần gửi payload 5 MB cho consumer qua SQS. Cách đúng là gì?

- **A.** Chuyển sang FIFO queue để gửi được message lớn.
- **B.** Lưu payload vào S3 và gửi message chứa tham chiếu tới object (SQS Extended Client Library).
- **C.** Gửi thẳng, SQS không giới hạn kích thước.
- **D.** Tăng visibility timeout.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 2 · Resilient
>
> - **A — sai.** FIFO cùng giới hạn kích thước.
> - **B — đúng.** SQS giới hạn kích thước message; claim check pattern giữ message nhỏ.
> - **C — sai.** Message tối đa 1 MiB.
> - **D — sai.** Timeout không liên quan tới kích thước message.
>
> **Lưu ý:** Giới hạn message SQS hiện là 1 MiB (trước đây 256 KB).
>
> Đọc lại: [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md)

## Chi phí

### Câu 32

Instance trong private subnet đọc ghi hàng chục TB S3 cùng Region qua NAT gateway, phí xử lý dữ liệu NAT rất cao. Cách giảm hiệu quả nhất?

- **A.** Tăng số NAT gateway.
- **B.** Chuyển instance sang public subnet.
- **C.** Dùng S3 Transfer Acceleration.
- **D.** Tạo gateway VPC endpoint cho S3.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Thêm phí theo giờ, phí theo GB không giảm.
> - **B — sai.** Đổi chi phí lấy rủi ro bảo mật.
> - **C — sai.** Tính thêm phí và dành cho client ở xa qua internet.
> - **D — đúng.** Traffic tới S3 đi theo route của endpoint, không qua NAT, và gateway endpoint không tính phí.
>
> Đọc lại: [06-vpc.md](../02-core-services/06-vpc.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Câu 33

Dữ liệu trên S3 có tần suất truy cập không đoán trước và thay đổi theo thời gian; muốn tự tối ưu chi phí, không phí retrieval.

- **A.** S3 Glacier Flexible Retrieval.
- **B.** S3 Intelligent-Tiering.
- **C.** S3 One Zone-IA.
- **D.** S3 Standard-IA.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Object phải restore trước khi đọc.
> - **B — đúng.** Tự chuyển object giữa các access tier theo truy cập thực tế, không tính phí retrieval.
> - **C — sai.** Chỉ 1 AZ và cũng có phí retrieval.
> - **D — sai.** Có phí retrieval, đắt nếu dữ liệu bỗng được đọc nhiều.
>
> **Lưu ý:** Intelligent-Tiering có phí monitoring theo object; object nhỏ hơn 128 KB không được tự chuyển tier.
>
> Đọc lại: [03-s3.md](../02-core-services/03-s3.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Câu 34

Tải nào phù hợp với Spot Instances? (Chọn 2)

- **A.** Render video theo queue, job bị ngắt thì làm lại.
- **B.** Giao dịch thanh toán đồng bộ trên một instance duy nhất.
- **C.** License server phải chạy liên tục trên một host.
- **D.** Database primary một node.
- **E.** CI build agent không giữ state.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A, E** · Domain 4 · Cost-Optimized
>
> - **A — đúng.** Chịu được gián đoạn.
> - **B — sai.** Không có chỗ cho gián đoạn.
> - **C — sai.** Cần ổn định, không chịu thu hồi.
> - **D — sai.** Bị thu hồi là mất dịch vụ.
> - **E — đúng.** Build lỗi do bị thu hồi chỉ cần chạy lại.
>
> Đọc lại: [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md) · [01-ec2.md](../02-core-services/01-ec2.md)

### Câu 35

Mức cam kết nào áp được cho cả EC2, Fargate và Lambda?

- **A.** Standard Reserved Instances.
- **B.** Spot Instances.
- **C.** Compute Savings Plans.
- **D.** EC2 Instance Savings Plans.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Chỉ EC2.
> - **B — sai.** Không phải cam kết và không áp cho Lambda.
> - **C — đúng.** Áp dụng cho cả ba, linh hoạt Region và instance family.
> - **D — sai.** Chỉ EC2 theo một family trong một Region.
>
> **Lưu ý:** Database có loại riêng: Database Savings Plans.
>
> Đọc lại: [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md) · [04-pricing-and-billing-basics.md](../01-foundation/04-pricing-and-billing-basics.md)

### Câu 36

Cần phân tích chi phí các tháng qua theo dịch vụ, account và tag, có dự báo, không dựng pipeline.

- **A.** AWS Cost Explorer.
- **B.** AWS Config.
- **C.** Amazon CloudWatch Logs.
- **D.** AWS CloudTrail.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 4 · Cost-Optimized
>
> - **A — đúng.** Biểu đồ, lọc, nhóm và forecast có sẵn.
> - **B — sai.** Theo dõi cấu hình.
> - **C — sai.** Không chứa dữ liệu billing.
> - **D — sai.** Audit API.
>
> Đọc lại: [04-pricing-and-billing-basics.md](../01-foundation/04-pricing-and-billing-basics.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Câu 37

Bản sao dữ liệu có thể tạo lại dễ dàng, ít đọc, cần đọc ngay khi cần. Storage class S3 nào rẻ hơn Standard-IA cho trường hợp này?

- **A.** S3 Standard.
- **B.** S3 Glacier Deep Archive.
- **C.** S3 One Zone-IA.
- **D.** S3 Express One Zone.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Đắt hơn cho dữ liệu ít đọc.
> - **B — sai.** Phải restore mất hàng giờ.
> - **C — đúng.** Lưu trong 1 AZ nên rẻ hơn, chấp nhận được vì dữ liệu tạo lại được.
> - **D — sai.** Tối ưu độ trễ rất thấp, không phải để tiết kiệm lưu trữ dữ liệu lạnh.
>
> Đọc lại: [03-s3.md](../02-core-services/03-s3.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

## IAM và bảo vệ dữ liệu

### Câu 38

Cần chặn mọi request không dùng TLS tới một S3 bucket.

- **A.** Bật versioning.
- **B.** Bật SSE-S3.
- **C.** Bucket policy Deny khi điều kiện aws:SecureTransport là false.
- **D.** Bật Block Public Access.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 1 · Secure
>
> - **A — sai.** Không liên quan tới giao thức.
> - **B — sai.** Mã hóa at rest, không phải in transit.
> - **C — đúng.** Deny tường minh áp cho mọi principal.
> - **D — sai.** Chặn public, request có xác thực qua HTTP vẫn được.
>
> Đọc lại: [03-s3.md](../02-core-services/03-s3.md) · [06-security-architecture.md](../03-architecture-patterns/06-security-architecture.md)

### Câu 39

Policy có một Allow s3:* và một SCP, identity policy hoặc bucket policy khác có Deny tường minh cho s3:DeleteObject. Kết quả khi gọi DeleteObject?

- **A.** Bị từ chối, vì explicit deny luôn thắng allow.
- **B.** Được phép nếu principal là IAM role.
- **C.** Phụ thuộc policy nào tạo sau.
- **D.** Được phép, vì Allow rộng hơn.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 1 · Secure
>
> - **A — đúng.** Đó là quy tắc đánh giá của IAM.
> - **B — sai.** Role cũng chịu explicit deny.
> - **C — sai.** IAM không xét thứ tự tạo.
> - **D — sai.** Độ rộng không ảnh hưởng.
>
> Đọc lại: [02-iam-basics.md](../01-foundation/02-iam-basics.md)

## Phân bổ domain

| Domain | Số câu | Tỷ lệ | Trọng số đề thi |
|---|---|---|---|
| Domain 1 · Secure | 12 | 31% | 30% |
| Domain 2 · Resilient | 10 | 26% | 26% |
| Domain 3 · High-Performing | 10 | 26% | 24% |
| Domain 4 · Cost-Optimized | 7 | 18% | 20% |

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [SQS message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [Upload object lên S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/upload-objects.html)
- [RDS Multi-AZ DB cluster](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/multi-az-db-clusters-concepts.html)

---

← Bài trước: [Scenario-Based Questions](./01-scenario-based-questions.md) · Bài sau: [Mini Mock Exam 1](./03-mini-mock-exam-1.md) →
