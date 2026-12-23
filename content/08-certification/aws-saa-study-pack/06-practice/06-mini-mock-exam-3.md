---
title: Mini Mock Exam 3
status: done
---

# Mini Mock Exam 3

> [!summary] Tóm tắt 30 giây
> - 25 câu về phần hai đề trước ít chạm tới: IAM và Organizations, bảo vệ dữ liệu, container, analytics, công cụ chi phí.
> - Bấm giờ 50 phút, ghi đáp án ra giấy rồi mới mở callout.
> - Làm liền cả 3 đề (65 câu, 130 phút) để tập sức bền như đề thật.

## Mục lục

- [Đề thi](#đề-thi)
- [Phân bổ domain](#phân-bổ-domain)
- [Tham khảo](#tham-khảo)

## Đề thi

### Câu 1

Tổ chức dùng AWS Organizations muốn đảm bảo không ai trong các member account, kể cả administrator, tắt hoặc xóa được trail của CloudTrail.

- **A.** Bucket policy trên bucket chứa log.
- **B.** IAM policy deny gắn cho một IAM group trong mỗi account.
- **C.** AWS Config rule phát hiện trail bị tắt.
- **D.** Service control policy (SCP) deny các action đó, gắn vào OU chứa member account.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 1 · Secure
>
> - **A — sai.** Bảo vệ file log, không ngăn việc dừng trail.
> - **B — sai.** Administrator của account gỡ được, và không áp lên mọi principal.
> - **C — sai.** Chỉ phát hiện sau khi đã xảy ra.
> - **D — đúng.** SCP đặt trần quyền cho mọi principal trong member account, kể cả root user.
>
> **Lưu ý:** SCP không áp dụng cho management account.
>
> Đọc lại: [02-iam-basics.md](../01-foundation/02-iam-basics.md) · [06-security-architecture.md](../03-architecture-patterns/06-security-architecture.md)

### Câu 2

Ứng dụng trên EC2 cần đọc object trong một S3 bucket. Cách cấp quyền an toàn nhất?

- **A.** Đặt access key vào user data.
- **B.** Lưu access key của một IAM user trong file cấu hình.
- **C.** Mở bucket public read.
- **D.** Gắn IAM role (instance profile) chỉ có quyền đọc bucket đó.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 1 · Secure
>
> - **A — sai.** Đọc được từ instance và từ cấu hình EC2.
> - **B — sai.** Credential dài hạn, dễ lộ và phải tự rotate.
> - **C — sai.** Ai cũng đọc được.
> - **D — đúng.** Credential tạm thời được cấp và xoay tự động qua instance metadata.
>
> Đọc lại: [02-iam-basics.md](../01-foundation/02-iam-basics.md)

### Câu 3

Công ty có nhiều AWS account và thư mục người dùng ở một identity provider bên ngoài. Cần đăng nhập một lần và quản lý quyền tập trung cho nhân viên.

- **A.** Amazon Cognito user pool.
- **B.** Tạo IAM user cho từng người trong từng account.
- **C.** AWS IAM Identity Center liên kết với IdP, gán permission set cho các account trong Organizations.
- **D.** Chia sẻ một IAM user admin cho cả đội.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 1 · Secure
>
> - **A — sai.** Dành cho người dùng cuối của ứng dụng, không phải truy cập account của nhân viên.
> - **B — sai.** Nhân bản danh tính và mật khẩu dài hạn.
> - **C — đúng.** Quản lý tập trung, dùng credential tạm thời.
> - **D — sai.** Mất khả năng truy vết và vi phạm least privilege.
>
> Đọc lại: [02-iam-basics.md](../01-foundation/02-iam-basics.md)

### Câu 4

Ứng dụng web sau ALB bị tấn công SQL injection và bị một số IP gửi request dồn dập. Giải pháp quản lý phù hợp?

- **A.** AWS WAF web ACL gắn vào ALB, dùng managed rule group và rate-based rule.
- **B.** Bật AWS Shield Standard và không làm gì thêm.
- **C.** Siết security group của ALB.
- **D.** Network ACL deny theo nội dung request.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 1 · Secure
>
> - **A — đúng.** WAF kiểm tra nội dung HTTP và giới hạn tốc độ theo nguồn.
> - **B — sai.** Shield Standard chống DDoS tầng mạng/transport, không lọc SQL injection.
> - **C — sai.** Không đọc được payload SQL injection.
> - **D — sai.** NACL chỉ xét IP, port, protocol.
>
> Đọc lại: [06-security-architecture.md](../03-architecture-patterns/06-security-architecture.md)

### Câu 5

Website tĩnh trong S3 chỉ được truy cập qua CloudFront, không cho đọc trực tiếp từ URL của S3.

- **A.** Bật S3 static website hosting với bucket public.
- **B.** Mã hóa object bằng SSE-S3.
- **C.** Đặt security group cho bucket.
- **D.** Giữ bucket private, dùng origin access control (OAC) và bucket policy cho phép đúng distribution.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 1 · Secure
>
> - **A — sai.** Ai cũng truy cập thẳng được.
> - **B — sai.** Mã hóa at rest không hạn chế ai được đọc qua URL public.
> - **C — sai.** S3 bucket không gắn security group.
> - **D — đúng.** CloudFront ký request tới S3, mọi đường khác bị từ chối.
>
> **Lưu ý:** Origin access identity (OAI) là cách cũ; dùng OAC.
>
> Đọc lại: [12-cloudfront.md](../02-core-services/12-cloudfront.md) · [03-s3.md](../02-core-services/03-s3.md)

### Câu 6

Đội security cần tự động tìm dữ liệu cá nhân (PII) nằm trong các S3 bucket.

- **A.** Amazon Inspector.
- **B.** Amazon Macie.
- **C.** Amazon GuardDuty.
- **D.** AWS Shield.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 1 · Secure
>
> - **A — sai.** Quét lỗ hổng của compute và image.
> - **B — đúng.** Phát hiện và phân loại dữ liệu nhạy cảm trong S3.
> - **C — sai.** Phát hiện hành vi đe dọa, không phải công cụ phân loại nội dung PII.
> - **D — sai.** Chống DDoS.
>
> Đọc lại: [06-security-architecture.md](../03-architecture-patterns/06-security-architecture.md)

### Câu 7

Hồ sơ trong S3 phải không thể bị xóa hoặc ghi đè trong 7 năm, kể cả bởi root user.

- **A.** S3 Object Lock ở compliance mode với retention 7 năm.
- **B.** Object Lock governance mode.
- **C.** Chỉ bật versioning.
- **D.** Bật MFA Delete và thôi.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 1 · Secure
>
> - **A — đúng.** Trong compliance mode không ai rút ngắn retention hay xóa version được khóa.
> - **B — sai.** Người có quyền bypass vẫn gỡ được.
> - **C — sai.** Version cũ vẫn xóa được.
> - **D — sai.** Người có MFA của root vẫn xóa được.
>
> Đọc lại: [03-s3.md](../02-core-services/03-s3.md)

### Câu 8

Instance trong private subnet phải lấy secret từ Secrets Manager mà không đi qua internet hay NAT.

- **A.** Internet Gateway và public IP.
- **B.** Gateway VPC endpoint cho Secrets Manager.
- **C.** Tạo interface VPC endpoint (PrivateLink) cho Secrets Manager.
- **D.** VPC peering tới VPC của Secrets Manager.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 1 · Secure
>
> - **A — sai.** Đi qua đường internet, trái yêu cầu.
> - **B — sai.** Gateway endpoint chỉ có cho S3 và DynamoDB.
> - **C — đúng.** Cấp ENI có IP private trong VPC để gọi API.
> - **D — sai.** Dịch vụ AWS không có VPC để bạn peer.
>
> Đọc lại: [06-vpc.md](../02-core-services/06-vpc.md)

### Câu 9

Aurora MySQL cần DR sang Region khác với RPO cỡ giây và khôi phục trong vài phút khi Region chính hỏng.

- **A.** Thêm Aurora Replica trong cùng Region.
- **B.** Aurora Global Database, khi sự cố thì thực hiện failover sang secondary Region.
- **C.** Chỉ bật Multi-AZ.
- **D.** Sao chép snapshot sang Region phụ mỗi ngày.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 2 · Resilient
>
> - **A — sai.** Không chống mất Region.
> - **B — đúng.** Replication ở tầng storage, độ trễ thường dưới vài giây, secondary được nâng thành primary trong vài phút.
> - **C — sai.** Cùng một Region.
> - **D — sai.** RPO tới 24 giờ.
>
> Đọc lại: [07-disaster-recovery.md](../03-architecture-patterns/07-disaster-recovery.md) · [04-rds-aurora.md](../02-core-services/04-rds-aurora.md)

### Câu 10

Lambda gọi RDS for PostgreSQL; khi traffic tăng, số connection vượt giới hạn và failover làm lỗi kéo dài. Cách xử lý ít đổi code nhất?

- **A.** Đặt Amazon RDS Proxy giữa Lambda và database.
- **B.** Tăng memory của Lambda.
- **C.** Thêm Read Replica và để mọi request ghi vào đó.
- **D.** Tăng reserved concurrency không giới hạn.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 2 · Resilient
>
> - **A — đúng.** Proxy gom connection và giữ kết nối phía ứng dụng khi database failover.
> - **B — sai.** Không giảm số connection.
> - **C — sai.** Replica chỉ đọc.
> - **D — sai.** Càng nhiều environment càng nhiều connection.
>
> Đọc lại: [04-rds-aurora.md](../02-core-services/04-rds-aurora.md) · [09-lambda.md](../02-core-services/09-lambda.md)

### Câu 11

Cần một nơi quản lý chính sách backup tập trung cho EBS, RDS, DynamoDB, EFS, có bản sao sang account khác và không cho xóa trước hạn.

- **A.** S3 Lifecycle.
- **B.** Chỉ bật automated backup mặc định từng dịch vụ.
- **C.** AWS Backup với backup plan, cross-account copy và Vault Lock.
- **D.** Viết cron Lambda tạo snapshot cho từng dịch vụ.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 2 · Resilient
>
> - **A — sai.** Chỉ quản object S3.
> - **B — sai.** Rời rạc, không copy cross-account theo một chính sách.
> - **C — đúng.** Chính sách tập trung và khóa vault chống xóa.
> - **D — sai.** Tự vận hành và không có khóa bất biến tập trung.
>
> Đọc lại: [07-disaster-recovery.md](../03-architecture-patterns/07-disaster-recovery.md)

### Câu 12

Worker EC2 xử lý message SQS, số message tồn đọng thay đổi mạnh. Cần scale theo khối lượng việc.

- **A.** Target tracking theo metric backlog mỗi instance, tính từ số message đang chờ chia cho số instance.
- **B.** Cố định số instance ở mức trung bình.
- **C.** Scale theo số request của ALB.
- **D.** Tăng visibility timeout.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 2 · Resilient
>
> - **A — đúng.** Phản ánh đúng lượng việc mỗi worker phải gánh.
> - **B — sai.** Đỉnh thì tồn đọng, rảnh thì lãng phí.
> - **C — sai.** Worker không nhận traffic từ ALB.
> - **D — sai.** Không thêm năng lực xử lý.
>
> Đọc lại: [03-scalability.md](../03-architecture-patterns/03-scalability.md) · [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md)

### Câu 13

Trang sản phẩm đọc cùng một số item DynamoDB rất nhiều, cần độ trễ microsecond, chấp nhận eventually consistent, ít sửa code nhất.

- **A.** DynamoDB Accelerator (DAX).
- **B.** Thêm global secondary index.
- **C.** ElastiCache tự viết logic cache-aside.
- **D.** Tăng read capacity.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 3 · High-Performing
>
> - **A — đúng.** Cache in-memory tương thích API DynamoDB.
> - **B — sai.** Phục vụ access pattern khác, không phải cache.
> - **C — sai.** Phải thêm code đọc, ghi, invalidate.
> - **D — sai.** Tăng throughput, độ trễ vẫn mức millisecond.
>
> Đọc lại: [05-dynamodb.md](../02-core-services/05-dynamodb.md)

### Câu 14

Cần thu clickstream thời gian thực, giữ thứ tự theo user, nhiều ứng dụng đọc độc lập và đọc lại được dữ liệu trong 7 ngày.

- **A.** Amazon Data Firehose đơn độc.
- **B.** Amazon SNS.
- **C.** Amazon Kinesis Data Streams với partition key là user ID.
- **D.** SQS Standard.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 3 · High-Performing
>
> - **A — sai.** Đẩy tới đích lưu trữ, không cho consumer tùy ý replay.
> - **B — sai.** Không lưu để đọc lại.
> - **C — đúng.** Thứ tự trong shard, nhiều consumer, retention kéo dài và replay được.
> - **D — sai.** Message bị xóa sau khi xử lý, không đảm bảo thứ tự.
>
> Đọc lại: [04-performance-efficiency.md](../03-architecture-patterns/04-performance-efficiency.md)

### Câu 15

Phân tích ad-hoc bằng SQL trên log nằm sẵn trong S3, truy vấn thỉnh thoảng, không muốn dựng cụm.

- **A.** DynamoDB Scan.
- **B.** Cụm Amazon Redshift provisioned chạy 24/7.
- **C.** Amazon Athena.
- **D.** Nạp log vào RDS.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 3 · High-Performing
>
> - **A — sai.** Log không ở DynamoDB và Scan không phải SQL phân tích.
> - **B — sai.** Phải nạp dữ liệu và trả tiền khi rảnh.
> - **C — đúng.** Serverless, truy vấn trực tiếp S3, trả theo dữ liệu quét.
> - **D — sai.** Tốn pipeline và không hợp phân tích log lớn.
>
> **Lưu ý:** Lưu dạng Parquet và partition giúp quét ít hơn, rẻ hơn.
>
> Đọc lại: [04-performance-efficiency.md](../03-architecture-patterns/04-performance-efficiency.md)

### Câu 16

Ứng dụng upload file 20 GB lên S3 qua đường mạng hay rớt. Cách đúng?

- **A.** Một lệnh PUT duy nhất.
- **B.** Dùng multipart upload.
- **C.** Gửi file qua API Gateway.
- **D.** Upload bằng S3 console.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 3 · High-Performing
>
> - **A — sai.** PUT đơn tối đa 5 GB.
> - **B — đúng.** Chia phần, upload song song, chỉ gửi lại phần lỗi; bắt buộc với object lớn hơn 5 GB.
> - **C — sai.** API Gateway giới hạn payload cỡ MB.
> - **D — sai.** Không phải cách để ứng dụng upload và vẫn chịu rủi ro đường truyền.
>
> Đọc lại: [03-s3.md](../02-core-services/03-s3.md)

### Câu 17

Bucket nhận upload lớn bằng multipart; hóa đơn S3 cao hơn tổng dung lượng object nhìn thấy, do nhiều lần upload bị bỏ dở. Cách xử lý ít công nhất?

- **A.** Liệt kê và xóa object bằng tay hằng tuần.
- **B.** Chuyển bucket sang S3 Transfer Acceleration.
- **C.** Bật versioning.
- **D.** Lifecycle rule AbortIncompleteMultipartUpload sau vài ngày.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Part dở không xuất hiện trong danh sách object.
> - **B — sai.** Tính thêm phí, không xóa part.
> - **C — sai.** Không dọn part dở, còn giữ thêm version cũ.
> - **D — đúng.** Các part của upload chưa hoàn tất vẫn bị tính tiền; rule này tự dọn.
>
> Đọc lại: [03-s3.md](../02-core-services/03-s3.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Câu 18

Ứng dụng container cần chạy trên AWS và giữ nguyên manifest, công cụ Kubernetes đang dùng on-premises; không muốn quản worker node.

- **A.** Đóng gói thành Lambda.
- **B.** Tự cài Kubernetes trên EC2.
- **C.** Amazon EKS với AWS Fargate.
- **D.** Amazon ECS với Fargate.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 2 · Resilient
>
> - **A — sai.** Không giữ được manifest hay công cụ Kubernetes.
> - **B — sai.** Phải quản cả control plane lẫn node.
> - **C — đúng.** Kubernetes API chuẩn, pod chạy không cần quản node.
> - **D — sai.** ECS dùng task definition riêng, không chạy manifest Kubernetes.
>
> **Lưu ý:** EKS Auto Mode cũng là cách để AWS quản node; không có trong các lựa chọn ở đây.
>
> Đọc lại: [04-lambda-vs-ecs-vs-ec2.md](../04-comparison-guides/04-lambda-vs-ecs-vs-ec2.md)

### Câu 19

Microservice gRPC trên TCP cần load balancer chịu hàng triệu request, độ trễ rất thấp và một IP tĩnh mỗi AZ.

- **A.** Network Load Balancer.
- **B.** Amazon API Gateway.
- **C.** Classic Load Balancer.
- **D.** Application Load Balancer.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 3 · High-Performing
>
> - **A — đúng.** Layer 4, hiệu năng cao, gắn được Elastic IP theo AZ.
> - **B — sai.** Không phải load balancer Layer 4 và không cấp IP tĩnh theo AZ.
> - **C — sai.** Thế hệ cũ, không có IP tĩnh.
> - **D — sai.** Không có IP tĩnh.
>
> Đọc lại: [08-elb-and-auto-scaling.md](../02-core-services/08-elb-and-auto-scaling.md)

### Câu 20

Công ty muốn được cảnh báo khi chi phí dự báo trong tháng vượt ngưỡng.

- **A.** AWS Cost Explorer mở xem mỗi tuần.
- **B.** AWS Budgets với cảnh báo theo forecasted cost.
- **C.** Cost and Usage Report.
- **D.** AWS CloudTrail.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Phân tích thủ công, không cảnh báo theo ngưỡng.
> - **B — đúng.** Budgets gửi thông báo khi chi phí thực tế hoặc dự báo vượt ngưỡng.
> - **C — sai.** Dữ liệu chi tiết để phân tích, không tự cảnh báo.
> - **D — sai.** Không liên quan tới chi phí.
>
> Đọc lại: [04-pricing-and-billing-basics.md](../01-foundation/04-pricing-and-billing-basics.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Câu 21

Database dev trên Aurora MySQL chỉ dùng vài giờ mỗi ngày, tải thất thường. Cần giảm chi phí, không sửa ứng dụng.

- **A.** Mua Reserved Instance 3 năm.
- **B.** Aurora Serverless v2 với capacity tối thiểu cho phép về 0 để tự tạm dừng khi rảnh.
- **C.** Instance provisioned cỡ lớn chạy 24/7.
- **D.** Chuyển sang DynamoDB.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Cam kết trả cả lúc rảnh.
> - **B — đúng.** Compute co giãn theo tải và không tính compute khi đã pause.
> - **C — sai.** Trả tiền khi không dùng.
> - **D — sai.** Phải viết lại ứng dụng.
>
> **Lưu ý:** Auto-pause cần engine version hỗ trợ; lần kết nối đầu sau khi pause bị trễ, hợp dev/test hơn production nhạy latency.
>
> Đọc lại: [04-rds-aurora.md](../02-core-services/04-rds-aurora.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Câu 22

Fleet EC2 xử lý ảnh stateless có hàng đợi phía trước. Tải nền ổn định 4 instance, đỉnh tới 20. Chọn 2 cách mua để tối ưu chi phí mà tải nền không bị gián đoạn.

- **A.** Dedicated Hosts cho toàn bộ.
- **B.** Savings Plans cho phần tương đương 4 instance nền.
- **C.** Spot Instances (nhiều instance type) cho phần vượt nền trong mixed instances policy.
- **D.** Reserved Instances cho đủ 20 instance.
- **E.** Spot cho cả 20 instance.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B, C** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Đắt và không có lý do licensing.
> - **B — đúng.** Giảm giá cho phần dùng liên tục.
> - **C — đúng.** Rẻ, công việc nằm trong queue nên gián đoạn thì xử lý lại.
> - **D — sai.** Trả cho 16 instance phần lớn thời gian không dùng.
> - **E — sai.** Tải nền có thể bị thu hồi cùng lúc.
>
> Đọc lại: [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md) · [08-elb-and-auto-scaling.md](../02-core-services/08-elb-and-auto-scaling.md)

### Câu 23

EC2 bị nghi cấp thừa. Cần khuyến nghị right-sizing dựa trên metric sử dụng thực tế.

- **A.** AWS Config.
- **B.** Amazon Inspector.
- **C.** AWS Budgets.
- **D.** AWS Compute Optimizer.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Đánh giá cấu hình theo rule, không đề xuất size theo tải.
> - **B — sai.** Quét lỗ hổng.
> - **C — sai.** Cảnh báo chi phí, không phân tích cấu hình.
> - **D — đúng.** Phân tích metric và đề xuất instance type phù hợp.
>
> **Lưu ý:** Muốn tính cả memory thì cần CloudWatch agent hoặc nguồn metric memory.
>
> Đọc lại: [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Câu 24

Snapshot EBS của môi trường cũ tích tụ, phải giữ 1 năm nhưng gần như không restore. Cách giảm chi phí?

- **A.** Đổi volume type sang io2.
- **B.** Chuyển snapshot sang EBS Snapshots Archive.
- **C.** Xóa snapshot.
- **D.** Giữ volume gốc còn attach để khỏi cần snapshot.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Đắt hơn và không ảnh hưởng snapshot đã có.
> - **B — đúng.** Lớp lưu trữ rẻ hơn cho snapshot giữ lâu, hiếm restore.
> - **C — sai.** Vi phạm yêu cầu giữ 1 năm.
> - **D — sai.** Volume tính tiền theo dung lượng cấp phát, đắt hơn.
>
> **Lưu ý:** Archive có thời gian giữ tối thiểu 90 ngày, restore mất hàng giờ và bản archive là full snapshot.
>
> Đọc lại: [02-ebs-efs-fsx.md](../02-core-services/02-ebs-efs-fsx.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Câu 25

Công ty có Enterprise Support, chưa từng dùng AWS Snow, cần đưa hàng trăm TB từ hiện trường lên AWS; đường mạng tại chỗ quá yếu nhưng ổ lưu trữ mang đi được. Đồng thời dữ liệu phải được mã hóa khi truyền. Lựa chọn phù hợp?

- **A.** Dùng Site-to-Site VPN qua đường mạng tại chỗ.
- **B.** Đặt mua AWS Snowmobile.
- **C.** Đặt mua AWS Snowball Edge.
- **D.** Đặt lịch tại AWS Data Transfer Terminal, mang thiết bị tới và upload qua kết nối tốc độ cao bằng HTTPS.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 3 · High-Performing
>
> - **A — sai.** Vẫn bị giới hạn bởi đường truyền yếu.
> - **B — sai.** Dịch vụ đã ngừng.
> - **C — sai.** Không còn nhận khách mới.
> - **D — đúng.** Địa điểm vật lý có sẵn mạng nhanh; HTTPS tới endpoint AWS mã hóa dữ liệu khi truyền.
>
> **Lưu ý:** Data Transfer Terminal hiện dành cho khách hàng Enterprise Support (người khác phải liên hệ AWS Support).
>
> Đọc lại: [08-migration-and-hybrid.md](../03-architecture-patterns/08-migration-and-hybrid.md)

## Phân bổ domain

| Domain | Số câu | Tỷ lệ | Trọng số đề thi |
|---|---|---|---|
| Domain 1 · Secure | 8 | 32% | 30% |
| Domain 2 · Resilient | 5 | 20% | 26% |
| Domain 3 · High-Performing | 6 | 24% | 24% |
| Domain 4 · Cost-Optimized | 6 | 24% | 20% |

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [Upload object lên S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/upload-objects.html)
- [AWS Data Transfer Terminal](https://docs.aws.amazon.com/datatransferterminal/latest/userguide/what-is-dtt.html)
- [Snowball Edge availability change](https://docs.aws.amazon.com/snowball/latest/developer-guide/snowball-edge-availability-change.html)
- [Aurora Global Database DR](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html)

---

← Bài trước: [Answer Explanations](./05-answer-explanations.md) · Bài sau: [Service Cheatsheet](../07-cheatsheets/01-service-cheatsheet.md) →
