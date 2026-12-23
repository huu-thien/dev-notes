---
title: Scenario-Based Questions
status: done
---

# Scenario-Based Questions

> [!summary] Tóm tắt 30 giây
> - Câu tình huống theo nhóm chủ đề, có cả câu chọn 2 trong 5.
> - Tìm ràng buộc quyết định trước, rồi loại phương án vi phạm nó.
> - Mỗi lựa chọn đều có giải thích riêng vì sao đúng hoặc sai.

Bối cảnh dài hơn, nhiều phương án nghe hợp lý. Trước khi nhìn lựa chọn, hãy gạch ra ràng buộc (HA, chi phí, ít vận hành, bảo mật...). Đáp án nằm trong callout thu gọn ngay dưới mỗi câu.

## Mục lục

- [High Availability, Fault Tolerance, Disaster Recovery](#high-availability-fault-tolerance-disaster-recovery)
- [Storage: EBS, EFS, FSx, S3](#storage-ebs-efs-fsx-s3)
- [Database: RDS, Aurora, DynamoDB](#database-rds-aurora-dynamodb)
- [Network: VPC, Route 53, CloudFront](#network-vpc-route-53-cloudfront)
- [Compute và API: Lambda, API Gateway, EC2](#compute-và-api-lambda-api-gateway-ec2)
- [Messaging: SQS, SNS, EventBridge](#messaging-sqs-sns-eventbridge)
- [Vận hành và giám sát: CloudWatch, CloudTrail, Config](#vận-hành-và-giám-sát-cloudwatch-cloudtrail-config)
- [Bảo mật: KMS, Secrets Manager, Parameter Store](#bảo-mật-kms-secrets-manager-parameter-store)
- [Cost optimization](#cost-optimization)
- [Security architecture](#security-architecture)
- [Migration và Hybrid](#migration-và-hybrid)
- [Phân bổ domain](#phân-bổ-domain)
- [Tham khảo](#tham-khảo)

## High Availability, Fault Tolerance, Disaster Recovery

### Câu 1

Một ứng dụng web stateless đang chạy trên đúng 1 EC2 instance. Đội vận hành muốn hệ thống tự chịu được việc mất cả một Availability Zone (AZ) mà không cần thao tác thủ công, với chi phí hợp lý.

- **A.** Đặt instance trong Auto Scaling group trải trên ít nhất 2 AZ, phía trước là Application Load Balancer.
- **B.** Đổi sang instance type lớn hơn.
- **C.** Tạo AMI định kỳ để dựng lại instance khi có sự cố.
- **D.** Tạo thêm 1 instance ở AZ khác và đưa cả 2 IP vào một record DNS simple routing.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 2 · Resilient
>
> - **A — đúng.** ALB chỉ gửi request tới target khỏe, Auto Scaling group tạo instance thay thế ở AZ còn lại, không cần người can thiệp.
> - **B — sai.** Scale up không loại bỏ single point of failure: instance to vẫn nằm trong 1 AZ.
> - **C — sai.** AMI là phương án khôi phục: phải có người hoặc automation dựng lại, trong lúc đó ứng dụng ngừng hẳn.
> - **D — sai.** Simple routing không dùng health check nên DNS vẫn trả về IP của instance đã chết, không có gì tự thay instance.
>
> Đọc lại: [01-high-availability.md](../03-architecture-patterns/01-high-availability.md) · [08-elb-and-auto-scaling.md](../02-core-services/08-elb-and-auto-scaling.md)

### Câu 2

Các microservice gọi nhau bằng REST đồng bộ. Khi một service phía sau chậm, request bị treo dây chuyền lên toàn hệ thống. Phần việc của service đó được phép xử lý bất đồng bộ. Thiết kế nào cô lập lỗi tốt nhất?

- **A.** Đặt Amazon SQS giữa hai service, service sau tự poll message và xử lý theo năng lực của mình.
- **B.** Nhân bản service phía sau nhưng vẫn gọi đồng bộ.
- **C.** Tăng timeout của lời gọi đồng bộ.
- **D.** Chuyển tất cả service sang instance lớn hơn.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 2 · Resilient
>
> - **A — đúng.** Queue cắt phụ thuộc thời gian: service gửi trả lời ngay, message nằm chờ và được giao lại nếu xử lý lỗi.
> - **B — sai.** Giảm xác suất quá tải nhưng khi nó chậm vì nguyên nhân chung (database, dependency) thì chuỗi vẫn treo.
> - **C — sai.** Timeout dài làm thread và connection bị giữ lâu hơn, lỗi dây chuyền còn nặng hơn.
> - **D — sai.** Tốn tiền mà coupling đồng bộ vẫn nguyên, một lỗi ở service sau vẫn lan lên.
>
> Đọc lại: [02-fault-tolerance.md](../03-architecture-patterns/02-fault-tolerance.md) · [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md)

### Câu 3

Công ty tài chính cần: nếu Region chính ngừng hoạt động, hệ thống ở Region phụ phải nhận được request gần như ngay (ở công suất giảm) rồi scale lên trong vài phút, mất dữ liệu tối thiểu. Không muốn trả tiền chạy full-scale ở 2 Region. Chiến lược DR nào phù hợp nhất?

- **A.** Multi-site Active/Active.
- **B.** Pilot Light: chỉ giữ lớp dữ liệu chạy, compute tắt hoặc chưa tạo.
- **C.** Warm Standby: bản đầy đủ chức năng chạy thu nhỏ ở Region phụ, dữ liệu replicate liên tục.
- **D.** Backup & Restore sang Region phụ.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 2 · Resilient
>
> - **A — sai.** Đạt RTO thấp nhất nhưng chạy đủ tải ở cả 2 Region, vượt ràng buộc chi phí của đề.
> - **B — sai.** Chưa nhận được request cho tới khi bật và scale compute, RTO thường cỡ hàng chục phút.
> - **C — đúng.** Mọi tầng đã chạy sẵn nên phục vụ được ngay, chỉ còn việc scale out.
> - **D — sai.** Phải dựng hạ tầng rồi restore, RTO thường tính bằng giờ.
>
> Đọc lại: [07-disaster-recovery.md](../03-architecture-patterns/07-disaster-recovery.md)

## Storage: EBS, EFS, FSx, S3

### Câu 4

20 EC2 instance Linux trong một Auto Scaling group trải 3 AZ cần cùng đọc/ghi một tập file, có POSIX permission.

- **A.** Amazon EFS, mount trên tất cả instance.
- **B.** Một EBS volume gắn vào 1 instance rồi tự dựng NFS server.
- **C.** Copy file xuống ổ local từng instance bằng cron.
- **D.** Lưu trên S3 và truy cập qua S3 File Gateway đặt trên EC2.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 3 · High-Performing
>
> - **A — đúng.** EFS là NFS file system được quản lý, mount đồng thời từ nhiều AZ và tự mở rộng dung lượng.
> - **B — sai.** Instance làm NFS server thành single point of failure và phải tự vận hành.
> - **C — sai.** Không đồng bộ theo thời gian thực, ghi đồng thời sẽ lệch dữ liệu.
> - **D — sai.** File Gateway dành cho ứng dụng hybrid, thêm một lớp cache và điểm lỗi, semantics không phải POSIX đầy đủ cho nhiều writer.
>
> Đọc lại: [01-s3-vs-ebs-vs-efs-vs-fsx.md](../04-comparison-guides/01-s3-vs-ebs-vs-efs-vs-fsx.md) · [02-ebs-efs-fsx.md](../02-core-services/02-ebs-efs-fsx.md)

### Câu 5

Log truy cập lưu ở S3 Standard, sau 30 ngày gần như không đọc lại nhưng phải giữ 3 năm. Khi cần, chờ tới 12 giờ để lấy lại là chấp nhận được. Cách tiết kiệm chi phí nhất?

- **A.** Chuyển log sang EBS volume loại sc1.
- **B.** Lifecycle xóa object sau 30 ngày.
- **C.** S3 Lifecycle rule chuyển sang S3 Glacier Deep Archive sau 30 ngày và expire sau 3 năm.
- **D.** Giữ toàn bộ ở S3 Standard.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 4 · Cost-Optimized
>
> - **A — sai.** EBS tính tiền theo dung lượng cấp phát, chỉ gắn trong 1 AZ, đắt và kém bền hơn S3 cho lưu trữ dài hạn.
> - **B — sai.** Vi phạm yêu cầu lưu 3 năm.
> - **C — đúng.** Deep Archive là lớp rẻ nhất, standard retrieval trong vòng 12 giờ vẫn đạt yêu cầu, lifecycle tự làm và tự xóa khi hết hạn.
> - **D — sai.** Trả giá lớp truy cập thường xuyên cho dữ liệu gần như không đọc.
>
> Đọc lại: [03-s3.md](../02-core-services/03-s3.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Câu 6

Cần chuyển file server Windows (SMB, phân quyền theo Active Directory) lên AWS, giữ nguyên trải nghiệm người dùng và giảm tối đa việc quản trị server.

- **A.** Amazon EFS.
- **B.** Amazon FSx for Windows File Server.
- **C.** Amazon S3 với static website hosting.
- **D.** Một EC2 Windows gắn EBS và tự share thư mục.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 3 · High-Performing
>
> - **A — sai.** EFS dùng NFS và chỉ hỗ trợ client Linux, không phục vụ SMB.
> - **B — đúng.** Dịch vụ file Windows được quản lý, hỗ trợ SMB, NTFS ACL và tích hợp Active Directory.
> - **C — sai.** S3 là object storage qua HTTP, không có SMB hay NTFS ACL.
> - **D — sai.** Chạy được nhưng phải tự lo patch, backup, HA, trái yêu cầu giảm quản trị.
>
> Đọc lại: [02-ebs-efs-fsx.md](../02-core-services/02-ebs-efs-fsx.md) · [01-s3-vs-ebs-vs-efs-vs-fsx.md](../04-comparison-guides/01-s3-vs-ebs-vs-efs-vs-fsx.md)

### Câu 7

Một EC2 instance cần boot volume bền vững, chỉ gắn cho chính nó, hiệu năng ổn định cho ứng dụng thông thường.

- **A.** Instance store.
- **B.** Amazon EFS.
- **C.** Amazon EBS gp3.
- **D.** Amazon S3.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 3 · High-Performing
>
> - **A — sai.** Dữ liệu instance store mất khi instance stop, hibernate hoặc terminate.
> - **B — sai.** File system chia sẻ qua NFS, không dùng làm root volume.
> - **C — đúng.** Block storage bền vững, là lựa chọn mặc định cho boot volume, chỉnh IOPS và throughput độc lập với dung lượng.
> - **D — sai.** Object storage, EC2 không boot trực tiếp từ bucket.
>
> Đọc lại: [02-ebs-efs-fsx.md](../02-core-services/02-ebs-efs-fsx.md) · [01-ec2.md](../02-core-services/01-ec2.md)

### Câu 8

Cụm HPC trên Linux cần file system song song throughput rất cao, dữ liệu gốc nằm trong một S3 bucket và kết quả ghi lại vào S3.

- **A.** Amazon EFS.
- **B.** Amazon FSx for Lustre liên kết với S3 bucket (data repository association).
- **C.** Bật S3 Transfer Acceleration.
- **D.** Một EBS io2 Block Express gắn cho từng node.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 3 · High-Performing
>
> - **A — sai.** EFS là NFS đa dụng, không có liên kết dữ liệu với S3 và không tối ưu cho tải HPC song song kiểu này.
> - **B — đúng.** Lustre sinh ra cho HPC và ML, hiện object S3 thành file và export kết quả ngược lại.
> - **C — sai.** Chỉ tăng tốc truyền từ client ở xa qua edge location, không tạo file system cho cụm compute.
> - **D — sai.** Block storage cục bộ từng node, không phải file system dùng chung cho cả cụm.
>
> Đọc lại: [02-ebs-efs-fsx.md](../02-core-services/02-ebs-efs-fsx.md)

## Database: RDS, Aurora, DynamoDB

### Câu 9

RDS for MySQL bị gián đoạn khi host lỗi. Cần tự động failover, ứng dụng không phải đổi connection string.

- **A.** Chuyển sang Multi-AZ deployment.
- **B.** Tăng tần suất snapshot.
- **C.** Đổi sang instance class lớn hơn.
- **D.** Tạo thêm Read Replica trong cùng Region.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 2 · Resilient
>
> - **A — đúng.** RDS duy trì standby ở AZ khác bằng replication đồng bộ và tự đổi DNS của endpoint khi failover.
> - **B — sai.** Restore snapshot tạo instance mới với endpoint mới, mất nhiều thời gian và phải đổi cấu hình.
> - **C — sai.** Vẫn chỉ 1 instance, host lỗi là ngừng.
> - **D — sai.** Replica bất đồng bộ, RDS for MySQL không tự promote replica thành writer.
>
> **Lưu ý:** Multi-AZ DB instance có standby không đọc được. Multi-AZ DB cluster (MySQL, PostgreSQL) có 2 standby đọc được.
>
> Đọc lại: [04-rds-aurora.md](../02-core-services/04-rds-aurora.md)

### Câu 10

Truy vấn báo cáo nặng đang làm chậm traffic OLTP trên RDS for PostgreSQL (đang là Multi-AZ DB instance deployment). Báo cáo chấp nhận dữ liệu trễ vài giây.

- **A.** Chuyển toàn bộ dữ liệu sang DynamoDB.
- **B.** Chỉ tăng instance class của primary.
- **C.** Tạo Read Replica và trỏ ứng dụng báo cáo vào endpoint của replica.
- **D.** Cho ứng dụng báo cáo đọc từ standby Multi-AZ.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 3 · High-Performing
>
> - **A — sai.** Phải viết lại data model và truy vấn, DynamoDB không hợp truy vấn phân tích ad-hoc.
> - **B — sai.** Báo cáo và giao dịch vẫn tranh tài nguyên trên cùng một máy.
> - **C — đúng.** Tải đọc chuyển sang instance riêng, đường ghi của primary không đổi.
> - **D — sai.** Standby của Multi-AZ DB instance deployment không nhận kết nối.
>
> Đọc lại: [04-rds-aurora.md](../02-core-services/04-rds-aurora.md) · [02-rds-vs-aurora-vs-dynamodb.md](../04-comparison-guides/02-rds-vs-aurora-vs-dynamodb.md)

### Câu 11

Game lưu trạng thái người chơi theo player_id, ghi tăng vọt không đoán trước được, không cần JOIN, cần độ trễ đọc/ghi single-digit millisecond.

- **A.** RDS for MySQL Multi-AZ.
- **B.** Aurora với nhiều Aurora Replica.
- **C.** DynamoDB provisioned capacity cố định ở mức đỉnh, không auto scaling.
- **D.** DynamoDB ở on-demand capacity mode.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 3 · High-Performing
>
> - **A — sai.** Đường ghi vẫn dồn về một writer và phải chọn trước instance class.
> - **B — sai.** Replica chỉ mở rộng tải đọc, không tăng khả năng ghi.
> - **C — sai.** Trả tiền cho mức đỉnh cả ngày và vẫn throttle nếu đỉnh thực tế cao hơn dự đoán.
> - **D — đúng.** Key-value theo partition key, tự đáp ứng tải biến động và chỉ trả theo request.
>
> Đọc lại: [05-dynamodb.md](../02-core-services/05-dynamodb.md) · [02-rds-vs-aurora-vs-dynamodb.md](../04-comparison-guides/02-rds-vs-aurora-vs-dynamodb.md)

## Network: VPC, Route 53, CloudFront

### Câu 12

EC2 trong private subnet phải tải bản vá từ internet qua IPv4, không được nhận kết nối khởi tạo từ internet.

- **A.** Tạo NAT gateway và thêm route 0.0.0.0/0 của private subnet trỏ tới nó.
- **B.** Tạo VPC peering tới một VPC có Internet Gateway.
- **C.** Gán Elastic IP cho từng instance.
- **D.** Thêm route 0.0.0.0/0 của private subnet trỏ thẳng tới Internet Gateway.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 1 · Secure
>
> - **A — đúng.** NAT gateway chỉ cho kết nối khởi tạo từ trong ra, gói trả về đi theo kết nối đó.
> - **B — sai.** Peering không định tuyến bắc cầu, không dùng IGW hay NAT của VPC bên kia được.
> - **C — sai.** Instance có địa chỉ công khai, trái yêu cầu cách ly.
> - **D — sai.** Instance không có public IPv4 thì không ra được internet; gán public IP thì lại thành public subnet.
>
> **Lưu ý:** NAT gateway kiểu zonal cần nằm trong public subnet (nên có mỗi AZ một cái). Kiểu regional (ra mắt cuối 2025) không cần public subnet.
>
> Đọc lại: [06-vpc.md](../02-core-services/06-vpc.md)

### Câu 13

Ứng dụng triển khai ở 2 Region sau ALB, có domain riêng. Khi Region chính unhealthy, DNS phải tự trả về ALB ở Region phụ; client không đổi gì.

- **A.** Một ALB duy nhất đăng ký target ở cả 2 Region.
- **B.** Route 53 geolocation routing không gắn health check.
- **C.** Route 53 simple routing với 2 giá trị IP.
- **D.** Route 53 failover routing policy với health check cho record primary/secondary.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 2 · Resilient
>
> - **A — sai.** ALB là tài nguyên trong 1 Region; chính nó mất khi Region mất.
> - **B — sai.** Chỉ chia theo vị trí người dùng, người dùng gần Region chết vẫn bị trỏ vào đó.
> - **C — sai.** Simple routing không hỗ trợ health check nên không loại được Region chết.
> - **D — đúng.** Route 53 đánh giá health và chỉ trả secondary khi primary unhealthy, đúng yêu cầu chuyển bằng DNS.
>
> **Lưu ý:** AWS Global Accelerator cũng failover giữa Region theo health check (bằng static anycast IP, không qua DNS), nên câu này nêu rõ yêu cầu chuyển bằng DNS.
>
> Đọc lại: [07-route53.md](../02-core-services/07-route53.md) · [05-cloudfront-vs-route53-vs-global-accelerator.md](../04-comparison-guides/05-cloudfront-vs-route53-vs-global-accelerator.md)

### Câu 14

Người dùng toàn cầu than tải chậm ảnh, video, JS/CSS của một website có origin ở một Region.

- **A.** AWS Global Accelerator.
- **B.** Phân phối qua Amazon CloudFront.
- **C.** Tăng instance size của origin.
- **D.** Route 53 latency-based routing với origin duy nhất đó.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 3 · High-Performing
>
> - **A — sai.** Tối ưu đường mạng nhưng không cache; mọi lượt tải vẫn về origin.
> - **B — đúng.** Nội dung tĩnh được cache ở edge gần người dùng, giảm cả latency lẫn tải origin.
> - **C — sai.** Không rút ngắn khoảng cách mạng tới người dùng.
> - **D — sai.** Chỉ có một đích thì routing policy nào cũng trả về đích đó, không cache gì.
>
> Đọc lại: [12-cloudfront.md](../02-core-services/12-cloudfront.md) · [05-cloudfront-vs-route53-vs-global-accelerator.md](../04-comparison-guides/05-cloudfront-vs-route53-vs-global-accelerator.md)

## Compute và API: Lambda, API Gateway, EC2

### Câu 15

Cần tạo thumbnail ngay khi ảnh được upload lên S3. Tần suất thất thường, mỗi ảnh mất vài giây, không muốn duy trì server.

- **A.** EC2 chạy liên tục poll bucket.
- **B.** S3 Event Notification kích hoạt AWS Lambda.
- **C.** Lưu ảnh vào Amazon EventBridge để xử lý.
- **D.** ECS service trên Fargate với số task cố định.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 3 · High-Performing
>
> - **A — sai.** Trả tiền khi rảnh và phải tự lo scale, patch.
> - **B — đúng.** Chỉ chạy và tính tiền khi có ảnh, tự scale theo số event.
> - **C — sai.** EventBridge định tuyến event, không lưu file và không chạy code resize.
> - **D — sai.** Task chạy cả khi không có ảnh, thừa cho tác vụ vài giây.
>
> Đọc lại: [09-lambda.md](../02-core-services/09-lambda.md) · [04-lambda-vs-ecs-vs-ec2.md](../04-comparison-guides/04-lambda-vs-ecs-vs-ec2.md)

### Câu 16

Cần mở REST API cho đối tác: cấp API key cho từng đối tác với quota và rate limit riêng, biến đổi request/response bằng mapping template, backend là Lambda không đổi code.

- **A.** Amazon API Gateway REST API với usage plan và API key.
- **B.** Network Load Balancer đứng trước Lambda.
- **C.** Lambda Function URL.
- **D.** Application Load Balancer với Lambda target.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 1 · Secure
>
> - **A — đúng.** REST API có sẵn usage plan, API key, throttling và mapping template.
> - **B — sai.** NLB hoạt động ở Layer 4 và không có Lambda target type.
> - **C — sai.** Chỉ là endpoint HTTPS với auth IAM hoặc NONE, không quản lý quota theo đối tác.
> - **D — sai.** ALB không có usage plan, API key hay mapping template.
>
> **Lưu ý:** API key dùng để nhận diện client và áp quota, không phải cơ chế authentication; kết hợp thêm IAM, Cognito hoặc Lambda authorizer. Throttling theo usage plan là best-effort.
>
> Đọc lại: [10-api-gateway.md](../02-core-services/10-api-gateway.md)

### Câu 17

Backend chạy 24/7, giữ kết nối TCP hàng giờ với state trong bộ nhớ, cần cài kernel module riêng.

- **A.** Amazon API Gateway REST API.
- **B.** AWS Lambda.
- **C.** ECS trên Fargate.
- **D.** Amazon EC2.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 3 · High-Performing
>
> - **A — sai.** Là lớp API cho request/response HTTP, không chạy code và không giữ kết nối TCP dài.
> - **B — sai.** Mỗi invocation có thời gian tối đa và không được truy cập kernel.
> - **C — sai.** Chạy lâu được nhưng không cho can thiệp kernel của host.
> - **D — đúng.** Toàn quyền OS và kernel, process chạy không giới hạn thời gian.
>
> Đọc lại: [04-lambda-vs-ecs-vs-ec2.md](../04-comparison-guides/04-lambda-vs-ecs-vs-ec2.md) · [01-ec2.md](../02-core-services/01-ec2.md)

## Messaging: SQS, SNS, EventBridge

### Câu 18

Service nhận đơn cần đệm yêu cầu cho service xử lý. Không được mất đơn khi service xử lý quá tải hoặc lỗi, đơn lỗi nhiều lần phải được tách riêng để điều tra.

- **A.** Ghi đơn vào CloudWatch Logs rồi cho service xử lý đọc.
- **B.** Amazon SQS queue kèm dead-letter queue.
- **C.** Gọi API đồng bộ giữa hai service.
- **D.** Chỉ Amazon SNS topic với endpoint HTTP của service xử lý.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 2 · Resilient
>
> - **A — sai.** Log không có visibility timeout, không có cơ chế xác nhận đã xử lý hay DLQ.
> - **B — đúng.** Message được giữ tới khi consumer xóa; quá maxReceiveCount thì chuyển sang DLQ.
> - **C — sai.** Service xử lý chết là mất đơn hoặc bắt người gọi tự giữ.
> - **D — sai.** SNS đẩy đi và retry theo chính sách giao hàng, không phải hàng đợi để consumer kéo theo tốc độ của mình.
>
> Đọc lại: [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md)

### Câu 19

Mỗi đơn hàng mới phải tới 3 hệ thống (email, kho, analytics). Mỗi hệ thống xử lý theo tốc độ riêng và không được mất sự kiện khi đang bảo trì. Chọn 2 thành phần.

- **A.** Mỗi hệ thống có một SQS queue riêng subscribe vào topic.
- **B.** Một SQS queue duy nhất cho cả 3 hệ thống cùng poll.
- **C.** Service tạo đơn gọi đồng bộ lần lượt 3 API.
- **D.** Mỗi hệ thống tự scan bảng đơn hàng mỗi phút.
- **E.** Publish sự kiện vào một Amazon SNS topic.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A, E** · Domain 2 · Resilient
>
> - **A — đúng.** Queue giữ bản sao của riêng hệ thống đó cho tới khi nó quay lại xử lý.
> - **B — sai.** Mỗi message chỉ được một consumer xử lý rồi xóa, 2 hệ thống còn lại không nhận được.
> - **C — sai.** Một hệ thống bảo trì là lời gọi lỗi và coupling chặt.
> - **D — sai.** Tốn capacity, trễ và phải tự theo dõi đã xử lý đến đâu.
> - **E — đúng.** SNS gửi bản sao của message tới mọi subscription (fanout).
>
> Đọc lại: [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md) · [03-sqs-vs-sns-vs-eventbridge.md](../04-comparison-guides/03-sqs-vs-sns-vs-eventbridge.md)

### Câu 20

Sự kiện đến từ ứng dụng nội bộ, dịch vụ AWS và một đối tác SaaS. Mỗi loại phải tới đúng target dựa trên nội dung event, không viết code định tuyến.

- **A.** Một Lambda nhận mọi event rồi if/else.
- **B.** Amazon SNS với filter policy.
- **C.** Một SQS queue cho mỗi loại, producer tự chọn queue.
- **D.** Amazon EventBridge với event bus và rule theo event pattern.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 2 · Resilient
>
> - **A — sai.** Chính là viết code định tuyến mà đề muốn tránh.
> - **B — sai.** Lọc được theo attribute hoặc body nhưng không có partner event source cho SaaS.
> - **C — sai.** Logic định tuyến nằm trong code producer và SaaS không tự làm việc đó.
> - **D — đúng.** Nhận được event của AWS, ứng dụng và SaaS partner event source, lọc theo nội dung rồi chuyển tới nhiều loại target.
>
> Đọc lại: [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md) · [03-sqs-vs-sns-vs-eventbridge.md](../04-comparison-guides/03-sqs-vs-sns-vs-eventbridge.md)

## Vận hành và giám sát: CloudWatch, CloudTrail, Config

### Câu 21

Auto Scaling group cần tự thêm instance để giữ CPU trung bình quanh 60%, không phải tự định nghĩa từng bậc scale.

- **A.** AWS CloudTrail event kích hoạt scale.
- **B.** EventBridge schedule 5 phút một lần gọi Lambda đọc CPU rồi đổi desired capacity.
- **C.** AWS Config rule đánh giá CPU.
- **D.** Target tracking scaling policy trên metric ASGAverageCPUUtilization.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 3 · High-Performing
>
> - **A — sai.** CloudTrail ghi lời gọi API, không có dữ liệu CPU.
> - **B — sai.** Tự viết lại thứ Auto Scaling đã làm sẵn, dễ sai và khó vận hành.
> - **C — sai.** Config đánh giá cấu hình tài nguyên, không theo dõi metric hiệu năng.
> - **D — đúng.** Auto Scaling tự tạo và quản lý CloudWatch alarm để giữ metric quanh giá trị đích.
>
> Đọc lại: [13-cloudwatch-cloudtrail-config.md](../02-core-services/13-cloudwatch-cloudtrail-config.md) · [08-elb-and-auto-scaling.md](../02-core-services/08-elb-and-auto-scaling.md)

### Câu 22

Sau sự cố, đội security cần biết ai đã xóa một S3 bucket, lúc nào, từ IP nào.

- **A.** Tra AWS CloudTrail cho event DeleteBucket.
- **B.** Xem metric của S3 trong Amazon CloudWatch.
- **C.** Đọc S3 server access log của chính bucket đó.
- **D.** Xem resource timeline trong AWS Config rồi dừng ở đó.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 1 · Secure
>
> - **A — đúng.** DeleteBucket là management event, bản ghi có identity, thời gian và source IP.
> - **B — sai.** Metric là con số tổng hợp, không có identity.
> - **C — sai.** Phải bật từ trước, giao best-effort, và không phải nguồn audit chuẩn cho hành động quản trị.
> - **D — sai.** Config cho biết cấu hình đổi thế nào và khi nào; muốn biết ai và từ đâu vẫn phải dựa vào CloudTrail event.
>
> **Lưu ý:** CloudTrail Event history xem được management event 90 ngày; cần lưu lâu hơn thì tạo trail ghi vào S3.
>
> Đọc lại: [13-cloudwatch-cloudtrail-config.md](../02-core-services/13-cloudwatch-cloudtrail-config.md)

### Câu 23

Không security group nào được mở port 22 cho 0.0.0.0/0. Vi phạm phải được phát hiện tự động và gỡ bỏ không cần người làm.

- **A.** AWS Config managed rule kiểm tra SSH mở công khai, kèm automatic remediation bằng Systems Manager Automation.
- **B.** CloudWatch Logs Insights chạy tay mỗi ngày.
- **C.** CloudTrail Insights.
- **D.** Amazon GuardDuty.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A** · Domain 1 · Secure
>
> - **A — đúng.** Config đánh giá lại mỗi khi security group đổi và gọi automation document để thu hồi rule.
> - **B — sai.** Không tự động và log không phải nơi chứa trạng thái cấu hình.
> - **C — sai.** Phát hiện bất thường về tần suất lời gọi API và lỗi, không đánh giá nội dung rule.
> - **D — sai.** Phát hiện mối đe dọa từ hành vi và log, không phải công cụ ép chuẩn cấu hình và không tự sửa security group.
>
> Đọc lại: [13-cloudwatch-cloudtrail-config.md](../02-core-services/13-cloudwatch-cloudtrail-config.md) · [06-security-architecture.md](../03-architecture-patterns/06-security-architecture.md)

## Bảo mật: KMS, Secrets Manager, Parameter Store

### Câu 24

Dữ liệu trên S3 và EBS phải mã hóa bằng key mà mỗi team tự kiểm soát quyền dùng, có lịch sử mỗi lần key được sử dụng.

- **A.** Parameter Store SecureString chứa khóa cho từng team.
- **B.** AWS KMS customer managed key, mỗi team một key với key policy riêng.
- **C.** AWS Secrets Manager lưu khóa AES, ứng dụng tự mã hóa.
- **D.** SSE-S3 và EBS encryption bằng key mặc định.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 1 · Secure
>
> - **A — sai.** Cũng chỉ là nơi lưu giá trị, không thay được KMS key cho mã hóa S3/EBS.
> - **B — đúng.** Key policy, grant kiểm soát ai dùng key; mọi lời gọi KMS được ghi vào CloudTrail.
> - **C — sai.** Secrets Manager là kho secret, không phải dịch vụ mã hóa tích hợp với S3/EBS, và phải tự quản vòng đời khóa.
> - **D — sai.** SSE-S3 không cho bạn viết key policy; không tách quyền theo team được.
>
> Đọc lại: [14-kms-secrets-manager-parameter-store.md](../02-core-services/14-kms-secrets-manager-parameter-store.md)

### Câu 25

Ứng dụng kết nối RDS bằng username/password. Chính sách yêu cầu rotate tự động định kỳ, không deploy lại, ít code tự viết nhất.

- **A.** Parameter Store SecureString và tự viết Lambda đổi mật khẩu.
- **B.** AWS Secrets Manager với managed rotation cho credential của RDS; ứng dụng đọc secret lúc runtime.
- **C.** Biến môi trường trên EC2, đổi qua user data.
- **D.** Đưa mật khẩu vào AWS KMS.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 1 · Secure
>
> - **A — sai.** Parameter Store không có rotation sẵn, phải tự viết và vận hành toàn bộ.
> - **B — đúng.** Rotation có sẵn cho RDS, ứng dụng lấy giá trị hiện hành qua API hoặc caching client nên không phải deploy lại.
> - **C — sai.** Lộ dạng plaintext, muốn đổi phải thay instance.
> - **D — sai.** KMS quản lý key mã hóa, không lưu secret để ứng dụng đọc.
>
> Đọc lại: [06-secrets-manager-vs-parameter-store.md](../04-comparison-guides/06-secrets-manager-vs-parameter-store.md) · [14-kms-secrets-manager-parameter-store.md](../02-core-services/14-kms-secrets-manager-parameter-store.md)

### Câu 26

Cần lưu feature flag, URL endpoint, số worker cho Lambda và EC2 đọc. Không cần rotation, số lượng ít, giá trị nhỏ, muốn chi phí thấp nhất.

- **A.** Object trên S3 được mã hóa.
- **B.** Lưu làm KMS key tag.
- **C.** Systems Manager Parameter Store, standard parameter.
- **D.** Secrets Manager, mỗi giá trị một secret.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Làm được nhưng phải tự parse, tự quản phiên bản từng khóa, không phải kho cấu hình.
> - **B — sai.** KMS không phải nơi chứa cấu hình ứng dụng và key tính phí hằng tháng.
> - **C — đúng.** Standard parameter không tính phí lưu trữ, có phân cấp theo path và phân quyền IAM.
> - **D — sai.** Tính tiền theo từng secret mỗi tháng cho tính năng không dùng tới.
>
> Đọc lại: [06-secrets-manager-vs-parameter-store.md](../04-comparison-guides/06-secrets-manager-vs-parameter-store.md)

## Cost optimization

### Câu 27

Workload EC2 chạy ổn định 24/7 và chắc chắn còn chạy ít nhất 1 năm. Muốn giảm chi phí compute, vẫn được đổi instance family nếu cần.

- **A.** Giữ On-Demand.
- **B.** Mua Standard Reserved Instances cho đúng instance family hiện tại.
- **C.** Chuyển toàn bộ sang Spot Instances.
- **D.** Compute Savings Plans cho phần tải nền.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Trả giá cao nhất cho nhu cầu đã biết trước.
> - **B — sai.** Giảm sâu nhưng Standard RI không đổi được family, trái yêu cầu linh hoạt.
> - **C — sai.** Spot có thể bị thu hồi với cảnh báo 2 phút, rủi ro cho tải nền 24/7.
> - **D — đúng.** Cam kết mức chi theo giờ để lấy giá giảm, linh hoạt giữa instance family, Region, và cả Fargate, Lambda.
>
> Đọc lại: [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md) · [04-pricing-and-billing-basics.md](../01-foundation/04-pricing-and-billing-basics.md)

### Câu 28

Batch job ban đêm có checkpoint, bị gián đoạn thì chạy tiếp được, không có deadline chặt. Cần compute rẻ nhất.

- **A.** Dedicated Hosts.
- **B.** Spot Instances.
- **C.** Reserved Instances 3 năm.
- **D.** On-Demand Instances.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Thuê nguyên server vật lý cho licensing/compliance, chi phí cao.
> - **B — đúng.** Giá giảm sâu so với On-Demand, đổi lại có thể bị thu hồi, phù hợp job chịu gián đoạn.
> - **C — sai.** Cam kết trả cho cả ban ngày không dùng.
> - **D — sai.** Đắt hơn Spot mà tính chất không gián đoạn không cần tới.
>
> Đọc lại: [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md) · [01-ec2.md](../02-core-services/01-ec2.md)

### Câu 29

Volume EBS gp2 đang được cấp rất lớn chỉ để có đủ IOPS, dung lượng dùng thật ít. Cần giữ IOPS với chi phí thấp hơn cho volume mới. Chọn gì?

- **A.** Giữ gp2 và tăng thêm dung lượng.
- **B.** Đổi sang io2.
- **C.** Dùng gp3 với dung lượng vừa đủ và provision IOPS/throughput riêng.
- **D.** Đổi sang st1.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 4 · Cost-Optimized
>
> - **A — sai.** IOPS của gp2 gắn với dung lượng nên phải trả cho chỗ không dùng.
> - **B — sai.** Dành cho IOPS rất cao và độ bền cao, đắt hơn nhiều.
> - **C — đúng.** gp3 tách hiệu năng khỏi dung lượng và giá mỗi GB thấp hơn gp2.
> - **D — sai.** HDD cho throughput tuần tự, không hợp IOPS ngẫu nhiên.
>
> Đọc lại: [02-ebs-efs-fsx.md](../02-core-services/02-ebs-efs-fsx.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Câu 30

Công ty có nhiều dev/test instance chỉ dùng giờ hành chính và không biết team nào tốn bao nhiêu. Chọn 2 việc giúp giảm và theo dõi chi phí.

- **A.** Chuyển dev/test sang Dedicated Hosts.
- **B.** Mua Reserved Instances 3 năm cho dev/test.
- **C.** Bật CloudTrail data events.
- **D.** Lên lịch stop/start instance ngoài giờ làm việc (ví dụ Instance Scheduler hoặc EventBridge Scheduler).
- **E.** Gắn tag theo team và bật cost allocation tags để phân tích trong Cost Explorer.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D, E** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Đắt hơn.
> - **B — sai.** Cam kết trả cả ngoài giờ.
> - **C — sai.** Để audit, không phân bổ chi phí và còn phát sinh phí.
> - **D — đúng.** Instance dừng không tính phí compute (EBS vẫn tính).
> - **E — đúng.** Chi phí được nhóm theo tag sau khi tag được kích hoạt trong billing.
>
> Đọc lại: [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md) · [04-pricing-and-billing-basics.md](../01-foundation/04-pricing-and-billing-basics.md)

### Câu 31

Ứng dụng đọc nhiều cùng một kết quả truy vấn tốn kém trên RDS; dữ liệu được phép cũ 60 giây. Cách giảm tải và tránh tăng size database?

- **A.** Tăng Provisioned IOPS.
- **B.** Tăng instance class.
- **C.** Bật Multi-AZ DB instance.
- **D.** Thêm Amazon ElastiCache theo pattern cache-aside với TTL 60 giây.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: D** · Domain 4 · Cost-Optimized
>
> - **A — sai.** Không tránh được việc chạy lại truy vấn tốn CPU.
> - **B — sai.** Trả nhiều hơn để tính lại cùng một kết quả.
> - **C — sai.** Standby không nhận đọc và chi phí gần gấp đôi.
> - **D — đúng.** Phần lớn lượt đọc không còn chạm database.
>
> Đọc lại: [04-performance-efficiency.md](../03-architecture-patterns/04-performance-efficiency.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Câu 32

Lambda ở account A cần đọc object trong bucket của account B (object do account B sở hữu). Cần cấu hình gì? Chọn 2.

- **A.** Bucket policy ở account B cho phép role đó.
- **B.** Tạo VPC peering giữa hai account.
- **C.** Execution role của Lambda (account A) có policy cho phép s3:GetObject trên bucket đó.
- **D.** Mở bucket public.
- **E.** Tạo IAM user ở account B và đưa access key vào biến môi trường.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: A, C** · Domain 1 · Secure
>
> - **A — đúng.** Truy cập cross-account cần cả phía sở hữu tài nguyên đồng ý.
> - **B — sai.** Quyền S3 do IAM quyết định, peering không cấp quyền.
> - **C — đúng.** Phía gọi phải được cấp quyền.
> - **D — sai.** Cấp cho cả thế giới.
> - **E — sai.** Credential dài hạn, không cần thiết.
>
> Đọc lại: [02-iam-basics.md](../01-foundation/02-iam-basics.md) · [03-s3.md](../02-core-services/03-s3.md)

### Câu 33

Ứng dụng web công khai cần HTTPS từ client tới ALB, chứng chỉ được gia hạn tự động.

- **A.** Lưu chứng chỉ trong AWS KMS.
- **B.** Tự mua chứng chỉ và import vào ACM.
- **C.** Chứng chỉ public từ AWS Certificate Manager (DNS validation) gắn vào HTTPS listener của ALB.
- **D.** Chỉ mở port 443 trong security group.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C** · Domain 1 · Secure
>
> - **A — sai.** KMS quản key, ALB không lấy chứng chỉ từ KMS.
> - **B — sai.** Chứng chỉ import không được ACM tự gia hạn.
> - **C — đúng.** ACM tự gia hạn chứng chỉ đang dùng khi bản ghi DNS validation còn đó.
> - **D — sai.** Mở port không tạo ra TLS.
>
> Đọc lại: [06-security-architecture.md](../03-architecture-patterns/06-security-architecture.md) · [08-elb-and-auto-scaling.md](../02-core-services/08-elb-and-auto-scaling.md)

## Security architecture

### Câu 34

Ứng dụng 3 tầng trong VPC: chỉ tầng web được internet truy cập, app và database không có đường vào từ internet, mỗi tầng chỉ nhận kết nối từ tầng liền trước. Chọn 2 việc cần làm.

- **A.** Đặt cả 3 tầng trong public subnet và không gán public IP cho database.
- **B.** Chỉ dùng NACL cho phép toàn bộ CIDR của VPC giữa các subnet.
- **C.** Security group của mỗi tầng chỉ cho inbound từ security group của tầng liền trước, đúng port.
- **D.** Dùng chung một security group cho 3 tầng, cho phép mọi traffic nội bộ.
- **E.** Đặt ALB ở public subnet; app và database ở private subnet.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: C, E** · Domain 1 · Secure
>
> - **A — sai.** App và database vẫn nằm trên đường có route ra IGW, một lần gán public IP là lộ.
> - **B — sai.** Mở cả VPC cho nhau nên không giới hạn theo tầng liền kề.
> - **C — đúng.** Tham chiếu security group cho least privilege, không phụ thuộc IP của từng instance.
> - **D — sai.** Tầng web bị chiếm là đi thẳng tới database.
> - **E — đúng.** Subnet private không có route tới Internet Gateway nên internet không vào được.
>
> Đọc lại: [06-security-architecture.md](../03-architecture-patterns/06-security-architecture.md) · [06-vpc.md](../02-core-services/06-vpc.md)

## Migration và Hybrid

### Câu 35

Cần chuyển database on-premises vài TB sang RDS với downtime tối thiểu, đồng thời có kết nối lâu dài, băng thông cao, độ trễ nhất quán cho các ứng dụng hybrid. Chọn 2.

- **A.** AWS DataSync để đồng bộ database đang chạy.
- **B.** AWS DMS với full load kèm change data capture tới lúc cutover.
- **C.** Chỉ dùng Site-to-Site VPN qua internet làm kết nối lâu dài.
- **D.** AWS Direct Connect cho kết nối hybrid.
- **E.** Export ra file, chở bằng thiết bị vật lý rồi import một lần.

> [!question]- Đáp án và giải thích
> **Đáp án đúng: B, D** · Domain 2 · Resilient
>
> - **A — sai.** DataSync chuyển file và object, không đọc transaction log của database.
> - **B — đúng.** Nguồn vẫn chạy trong khi DMS đồng bộ thay đổi, downtime chỉ còn lúc chuyển kết nối.
> - **C — sai.** Băng thông mỗi tunnel giới hạn và độ trễ phụ thuộc internet.
> - **D — đúng.** Đường truyền riêng nên băng thông và độ trễ ổn định hơn đi qua internet.
> - **E — sai.** Thay đổi phát sinh trong lúc vận chuyển không có trong bản export, downtime lớn.
>
> Đọc lại: [08-migration-and-hybrid.md](../03-architecture-patterns/08-migration-and-hybrid.md)

## Phân bổ domain

| Domain | Số câu | Tỷ lệ | Trọng số đề thi |
|---|---|---|---|
| Domain 1 · Secure | 9 | 26% | 30% |
| Domain 2 · Resilient | 9 | 26% | 26% |
| Domain 3 · High-Performing | 10 | 29% | 24% |
| Domain 4 · Cost-Optimized | 7 | 20% | 20% |

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [SQS message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html)
- [RDS Multi-AZ DB cluster](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/multi-az-db-clusters-concepts.html)
- [Regional NAT gateway](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html)

---

← Bài trước: [README — Practice](./README.md) · Bài sau: [Topic-Based Questions](./02-topic-based-questions.md) →
