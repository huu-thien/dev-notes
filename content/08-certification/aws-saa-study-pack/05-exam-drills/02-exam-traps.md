---
title: "Exam traps: các cặp dễ nhầm và kiến thức đã lỗi thời"
status: done
---

# Exam traps: các cặp dễ nhầm và kiến thức đã lỗi thời

> [!summary] Tóm tắt 30 giây
> - Đa số bẫy là hai thứ **trông giống nhau nhưng giải quyết việc khác nhau**: Multi-AZ và read replica, SQS và SNS, CloudTrail và Config.
> - Bẫy thứ hai là **số cũ**: Lambda timeout nay tối đa **30 phút**, SQS message **1 MiB**, S3 object **50 TB**.
> - Một số service vẫn có trong exam guide nhưng **không nhận khách mới**. Đề có thể vẫn nhắc tới.

## Mục lục

- [1. Mạng](#1-mạng)
- [2. Storage và database](#2-storage-và-database)
- [3. Compute và API](#3-compute-và-api)
- [4. Messaging và streaming](#4-messaging-và-streaming)
- [5. Bảo mật](#5-bảo-mật)
- [6. Vận hành, resilience và global](#6-vận-hành-resilience-và-global)
- [7. Kiến thức đã thay đổi](#7-kiến-thức-đã-thay-đổi)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## Mục tiêu học

- Nói được khác biệt của mỗi cặp trong một câu.
- Biết thông tin nào trong tài liệu cũ không còn đúng.

## 1. Mạng

### Trap: Security Group và NACL

| | Security Group | NACL |
|---|---|---|
| Gắn vào | ENI (instance, ALB, RDS...) | Subnet |
| Trạng thái | Stateful | Stateless |
| Rule | Chỉ allow | Allow và deny |
| Đánh giá | Gộp mọi rule | Theo số thứ tự, khớp đầu tiên thắng |

> Exam tip: cần **chặn một IP cụ thể** thì dùng NACL (hoặc AWS WAF cho HTTP). Security Group không có rule deny.

### Trap: Internet Gateway, NAT gateway, Egress-only

- **Internet gateway:** đường ra và vào internet cho tài nguyên có public IP hoặc IPv6.
- **NAT gateway:** private subnet đi ra IPv4, không nhận kết nối khởi tạo từ ngoài.
- **Egress-only internet gateway:** như trên nhưng cho IPv6.
- NAT gateway kiểu **zonal** nằm trong một AZ, muốn HA phải đặt mỗi AZ một cái. Nay còn có kiểu **regional** tự trải theo AZ.
- NAT instance là cách cũ, phải tự vận hành.

### Trap: public subnet chưa chắc truy cập được

Cần đủ: route tới internet gateway, public IP hoặc Elastic IP, Security Group và NACL cho phép cả chiều đi và về, ứng dụng đang lắng nghe.

### Trap: Gateway endpoint và Interface endpoint

| | Gateway endpoint | Interface endpoint (PrivateLink) |
|---|---|---|
| Dịch vụ | S3, DynamoDB | Phần lớn service khác, S3 và DynamoDB cũng có |
| Cơ chế | Thêm route | ENI có private IP |
| Phí | Miễn phí | Tính theo giờ và dữ liệu |
| Dùng từ on-premises | Không | Được, qua VPN hoặc Direct Connect |

### Trap: VPC peering, Transit Gateway, PrivateLink

- **Peering:** nối 1-1, không transitive, CIDR không được trùng.
- **Transit Gateway:** hub cho nhiều VPC và kết nối on-premises.
- **PrivateLink:** chỉ công bố **một service**, không nối cả mạng, không sợ trùng CIDR.

## 2. Storage và database

### Trap: S3, EBS, EFS, FSx

| Nhu cầu | Chọn | Không chọn vì |
|---|---|---|
| Object qua API | S3 | EBS phải gắn instance |
| Block cho một instance | EBS | S3 không phải block device |
| NFS chung cho Linux | EFS | EBS Multi-Attach chỉ io1/io2 trong một AZ, cần file system cluster |
| SMB, Windows | FSx for Windows File Server | EFS không hỗ trợ Windows |
| HPC, ML throughput cao | FSx for Lustre | EFS không tối ưu cho kiểu này |
| NetApp, đa giao thức | FSx for NetApp ONTAP | |

- EBS thuộc **một AZ**. Sang AZ khác phải snapshot rồi tạo volume mới.
- Instance store mất dữ liệu khi instance stop, hibernate hoặc terminate.

### Trap: S3 storage class

| Class | Thời gian lưu tối thiểu | Lấy dữ liệu |
|---|---|---|
| Standard-IA, One Zone-IA | 30 ngày | Ngay |
| Glacier Instant Retrieval | 90 ngày | Ngay |
| Glacier Flexible Retrieval | 90 ngày | Phút đến giờ, phải restore |
| Glacier Deep Archive | 180 ngày | Trong khoảng 12 đến 48 giờ, phải restore |

One Zone-IA chỉ nằm trong một AZ: chỉ dùng cho dữ liệu tạo lại được.

### Trap: Multi-AZ và Read replica

| | Multi-AZ instance | Multi-AZ DB cluster | Read replica |
|---|---|---|---|
| Replication | Đồng bộ | Semisynchronous | Bất đồng bộ |
| Đọc từ bản phụ | Không | Có (2 standby) | Có |
| Failover tự động | Có | Có | Không (RDS), phải promote |
| Mục đích | HA | HA và chia tải đọc | Scale đọc, DR khác Region |

Aurora khác: replica vừa phục vụ đọc vừa là đích failover.

> [!warning]
> "Standby không bao giờ đọc được" là phát biểu **sai** với Multi-AZ DB cluster.

### Trap: Backup và Multi-AZ

Multi-AZ replicate luôn cả lệnh `DELETE` nhầm. Muốn quay về trước lỗi phải dùng backup, point-in-time recovery, hoặc versioning.

### Trap: DynamoDB và Aurora

- Cần JOIN, truy vấn tùy ý: quan hệ.
- Access pattern biết trước, scale lớn: DynamoDB. DynamoDB **có** transaction ACID, nên "cần transaction" chưa đủ để loại nó.
- `Scan` không phải cách truy vấn. Cần truy vấn theo thuộc tính khác thì thêm GSI.

### Trap: ElastiCache, DAX, CloudFront

- **DAX:** cache riêng cho DynamoDB, ít sửa code, phục vụ eventually consistent read.
- **ElastiCache:** cache tổng quát (Valkey, Redis OSS, Memcached), ứng dụng tự quản logic cache.
- **CloudFront:** cache ở edge cho HTTP.

## 3. Compute và API

### Trap: Lambda, ECS, EKS, EC2, Batch

| Tín hiệu | Chọn |
|---|---|
| Sự kiện, chạy ngắn, scale về 0 | Lambda |
| Container, không quản server | ECS hoặc EKS trên Fargate |
| Bắt buộc Kubernetes API | EKS |
| Cần GPU đặc thù, license theo host, quyền kernel | EC2 |
| Hàng nghìn batch job xếp hàng | AWS Batch |

- Lambda function thường chạy tối đa **30 phút**. Đề soạn trước thay đổi này có thể coi 15 phút là mốc: job dài hàng giờ thì đáp án đúng vẫn không đổi.
- Quy trình nhiều bước, chờ lâu: Step Functions hoặc Lambda durable functions.
- Cold start: provisioned concurrency hoặc SnapStart. **Reserved concurrency** chỉ giữ và giới hạn số lượng, không làm ấm.

### Trap: ALB, NLB, GWLB, API Gateway

- **ALB:** HTTP/HTTPS, route theo path và host.
- **NLB:** TCP/UDP/TLS, có IP tĩnh theo AZ.
- **GWLB:** chèn firewall appliance của bên thứ ba.
- **API Gateway:** quản lý API: authorizer, throttling; API key và usage plan thuộc REST API.

### Trap: Auto Scaling và health check

Auto Scaling group mặc định chỉ dựa vào EC2 status check. Muốn thay instance khi ứng dụng lỗi phải bật **ELB health check**.

## 4. Messaging và streaming

| Cặp | Khác nhau cốt lõi |
|---|---|
| SQS và SNS | Kéo và lưu message, so với đẩy tới nhiều subscriber |
| SNS và EventBridge | Fanout đơn giản, so với lọc theo nội dung và nhiều nguồn |
| SQS Standard và FIFO | At-least-once, so với giữ thứ tự theo message group và khử trùng |
| SQS và Kinesis | Message bị xóa sau xử lý, so với dữ liệu giữ lại để đọc lại |
| Kinesis Data Streams và Firehose | Tự viết consumer, so với tự động đổ vào đích |
| SQS và Amazon MQ | API AWS, so với giữ JMS/AMQP/MQTT |

- **FIFO không thay được consumer idempotent**: khử trùng ở phía gửi chỉ trong cửa sổ 5 phút, và message chưa được xóa vẫn quay lại.
- SNS **có** retry và có thể gắn dead-letter queue. "Subscriber offline là mất message ngay" là sai, nhưng muốn đệm lâu vẫn nên đặt SQS sau SNS.

## 5. Bảo mật

| Cặp | Phân biệt |
|---|---|
| IAM policy và SCP | Policy cấp quyền, SCP chỉ đặt **trần** cho account trong Organizations |
| User pool và Identity pool (Cognito) | Đăng nhập người dùng app, so với đổi token lấy credential AWS |
| KMS và CloudHSM | Key managed dùng chung hạ tầng, so với HSM riêng bạn kiểm soát |
| Secrets Manager và Parameter Store | Có rotation tích hợp, so với lưu cấu hình |
| WAF, Shield, Network Firewall | Lọc HTTP, chống DDoS, lọc traffic trong VPC |
| GuardDuty và Inspector | Phát hiện hành vi đe dọa, so với quét lỗ hổng |
| Macie và Detective | Tìm dữ liệu nhạy cảm trên S3, so với điều tra nguyên nhân |
| ACM và KMS | Certificate TLS, so với khóa mã hóa dữ liệu |

- **Explicit deny luôn thắng.**
- SCP không áp dụng cho management account và không áp dụng cho service-linked role.
- Security Hub tổng hợp finding, không thay GuardDuty hay Inspector.
- Certificate ACM dùng cho CloudFront phải tạo ở **us-east-1**.

## 6. Vận hành, resilience và global

### Trap: CloudWatch, CloudTrail, Config

| Câu hỏi | Service |
|---|---|
| CPU, latency, log, alarm? | CloudWatch |
| Ai gọi API nào, lúc nào? | CloudTrail |
| Cấu hình resource đổi ra sao, có đúng chuẩn không? | AWS Config |

Metric memory và dung lượng đĩa của EC2 **không có sẵn**: cần CloudWatch agent. CloudTrail data events (ví dụ đọc object S3) phải bật riêng.

### Trap: HA, fault tolerance, DR

- HA: gián đoạn ngắn chấp nhận được.
- Fault tolerance: lỗi một thành phần mà không mất năng lực phục vụ.
- DR: khôi phục sau sự cố lớn, đo bằng RTO và RPO.
- Active/active hai Region **không tự cho RPO bằng 0** nếu replication bất đồng bộ.

### Trap: Route 53, CloudFront, Global Accelerator

| | Route 53 | CloudFront | Global Accelerator |
|---|---|---|---|
| Làm gì | Trả lời DNS | Cache và proxy HTTP | Đưa TCP/UDP vào mạng AWS |
| IP tĩnh | Không | Tùy chọn Anycast static IP | Có |
| Cache | Không | Có | Không |
| Failover | Phụ thuộc TTL DNS | Origin group | Không phụ thuộc cache DNS |

## 7. Kiến thức đã thay đổi

| Tài liệu cũ hay viết | Hiện nay |
|---|---|
| Lambda tối đa 15 phút | 30 phút (Managed Instances bất đồng bộ tới 90 phút) |
| SQS message 256 KB | 1 MiB |
| S3 object 5 TB | 50 TB, một lần PUT vẫn tối đa 5 GB |
| S3 GET 5.500 request/giây/prefix | Ít nhất 11.000 GET/HEAD và 3.500 PUT/COPY/POST/DELETE |
| gp3 16 TiB, 16.000 IOPS | 64 TiB, 80.000 IOPS |
| Aurora storage 128 TiB | 256 TiB (tùy engine version) |
| OAI cho CloudFront tới S3 | Dùng Origin Access Control (OAC) |
| Launch configuration | Launch template |

Không còn nhận khách mới: **Snow Family, Data Pipeline, App Runner, Migration Hub, Application Discovery Service, CloudTrail Lake, Audit Manager**. AWS Proton đã hết hỗ trợ từ 07/10/2026.

> [!note]
> Đề thi cập nhật chậm hơn dịch vụ. Nếu một đáp án dựa trên giới hạn cũ, hãy chọn phương án **đúng cả theo mốc cũ lẫn mới**, thường là có.

## 8. Lỗi thường gặp

- ❌ Chọn read replica để có failover tự động trên RDS. ✅ Chọn Multi-AZ.
- ❌ Dùng Security Group để deny một IP. ✅ Dùng NACL hoặc WAF.
- ❌ Đặt một NAT gateway zonal cho mọi AZ. ✅ Mỗi AZ một cái, hoặc regional.
- ❌ Tin CloudTrail cho biết CPU. ✅ Dùng CloudWatch.

## Key takeaways

- Hỏi "thứ này **dùng để làm gì**" trước khi so tính năng.
- Replication không phải backup.
- Số liệu có hạn sử dụng: kiểm docs trước khi dựa vào.

## Checklist tự ôn

- [ ] Tôi nói được khác biệt từng cặp trong một câu.
- [ ] Tôi nhớ các dòng ở bảng kiến thức đã thay đổi.
- [ ] Tôi biết service nào không nên đề xuất cho thiết kế mới.

## 9. Câu hỏi phỏng vấn

> [!question]- IAM policy cho phép `s3:GetObject` nhưng vẫn AccessDenied, kiểm gì?
> Explicit deny ở bucket policy, SCP, RCP, permissions boundary, session policy, VPC endpoint policy, và KMS key policy nếu object mã hóa SSE-KMS.

> [!question]- Vì sao Multi-AZ không thay được backup?
> Replication đồng bộ sao chép cả dữ liệu bị xóa hoặc hỏng. Backup cho phép quay về thời điểm trước đó.

## Tham khảo

- [So sánh Security Group và NACL](https://docs.aws.amazon.com/vpc/latest/userguide/infrastructure-security.html)
- [RDS Multi-AZ](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [SQS message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html)
- [S3 performance](https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html)

## Xem tiếp / Liên kết liên quan

- [Comparison guides](../04-comparison-guides/README.md)
- [Cheatsheet bảo mật](../07-cheatsheets/03-security-cheatsheet.md)

---

← [Các dạng câu hỏi](./01-common-question-patterns.md) · [Decision trees](./03-decision-trees.md) →
