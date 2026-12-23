---
title: Mini Mock Exam 1
status: done
---

# Mini Mock Exam 1

> [!summary] Tóm tắt 30 giây
> - 20 câu core services: network, storage, database, compute, messaging.
> - Nhịp 2 phút mỗi câu, bằng đề thật (65 câu trong 130 phút).
> - Mốc tự đặt: đúng từ 16/20.

Làm một mạch, bấm giờ **40 phút**, ghi đáp án ra giấy rồi mới chấm. Câu nhiều đáp án chỉ tính đúng khi chọn đủ và không thừa. Giải thích từng lựa chọn nằm ở [05-answer-explanations.md](./05-answer-explanations.md).

## Mục lục

- [Đề thi](#đề-thi)
- [Đáp án tóm tắt](#đáp-án-tóm-tắt)
- [Tham khảo](#tham-khảo)

## Đề thi

### Câu 1

Ứng dụng web chạy trên 1 EC2 instance. Yêu cầu: khi phần cứng hỏng đột ngột, hệ thống vẫn phục vụ người dùng mà không cần thao tác thủ công. Chọn 2.

- **A.** Đổi sang instance type nhiều vCPU và RAM hơn.
- **B.** Chạy trong Auto Scaling group tối thiểu 2 instance trên 2 AZ.
- **C.** CloudWatch alarm gửi email để đội vận hành khởi động lại.
- **D.** Đặt Application Load Balancer phía trước, bật health check.
- **E.** Tạo AMI định kỳ để dựng lại khi cần.

### Câu 2

Hàng triệu ảnh sản phẩm được ứng dụng web truy cập qua HTTP, không cần thao tác kiểu file system, cần độ bền cao và chi phí hợp lý.

- **A.** Amazon S3.
- **B.** EBS gắn vào một EC2 làm file server.
- **C.** Amazon FSx for Windows File Server.
- **D.** Amazon EFS dùng chung cho nhiều web server.

### Câu 3

15 EC2 instance Linux trong Auto Scaling group cần đọc/ghi đồng thời cùng một tập file qua giao diện file system.

- **A.** Amazon EFS.
- **B.** EBS Multi-Attach trên volume gp3.
- **C.** Script copy dữ liệu sang từng instance.
- **D.** Mount S3 bằng một công cụ FUSE mã nguồn mở bên thứ ba như s3fs.

### Câu 4

Hệ thống đặt vé cần transaction ACID và SQL JOIN giữa chuyến bay, ghế, hành khách để không bán trùng ghế.

- **A.** DynamoDB với eventually consistent read.
- **B.** Amazon Aurora hoặc RDS với transaction và ràng buộc unique.
- **C.** Amazon S3 bật versioning.
- **D.** Chỉ dùng Amazon ElastiCache.

### Câu 5

Hàng triệu bản ghi cảm biến mỗi phút, cấu trúc đơn giản (device_id, timestamp, value), tải ghi tăng vọt khó đoán, truy vấn theo device_id.

- **A.** Aurora Multi-AZ.
- **B.** DynamoDB on-demand với partition key device_id và sort key timestamp.
- **C.** RDS kèm Read Replica.
- **D.** RDS và tăng instance class theo lịch.

### Câu 6

RDS có Read Replica cho báo cáo. Primary hỏng, hệ thống ngừng 20 phút chờ người promote replica. Cần giảm downtime, không cần thao tác tay.

- **A.** Tăng tần suất snapshot.
- **B.** Thêm nhiều Read Replica.
- **C.** Bật Multi-AZ deployment.
- **D.** Chuyển toàn bộ sang DynamoDB.

### Câu 7

Instance trong private subnet cần tải thư viện từ internet (IPv4) khi khởi động nhưng không được có public IP. Đội chọn dùng NAT gateway kiểu zonal. Chọn 2 bước cần làm.

- **A.** Gán Elastic IP cho từng instance.
- **B.** Thêm route 0.0.0.0/0 của private subnet trỏ thẳng tới Internet Gateway.
- **C.** Tạo NAT gateway trong public subnet và gán Elastic IP cho nó.
- **D.** VPC peering tới một VPC có public subnet.
- **E.** Thêm route 0.0.0.0/0 trong route table của private subnet trỏ tới NAT gateway.

### Câu 8

Website tĩnh phục vụ toàn cầu, nội dung ít đổi. Cần giảm thời gian tải và giảm request tới origin.

- **A.** Thêm EC2 ở origin.
- **B.** AWS Global Accelerator trỏ thẳng tới S3 bucket.
- **C.** CloudFront trước S3 (hoặc ALB).
- **D.** Route 53 weighted routing giữa hai origin cùng Region.

### Câu 9

Service A gọi service B đồng bộ; B quá tải làm A lỗi theo. Công việc của B được phép xử lý sau.

- **A.** Scale B nhiều instance nhưng vẫn đồng bộ.
- **B.** Đặt SQS queue giữa A và B.
- **C.** Tăng HTTP timeout.
- **D.** Giới hạn số request A được gửi.

### Câu 10

Sự kiện tạo đơn phải tới email, SMS và analytics; mỗi dịch vụ xử lý độc lập.

- **A.** Một SQS queue cho cả 3 dịch vụ cùng poll.
- **B.** Gọi tuần tự 3 API từ service đơn hàng.
- **C.** RDS stored procedure gửi trực tiếp tới 3 dịch vụ.
- **D.** SNS topic với 3 subscription (fanout).

### Câu 11

Ảnh upload từ mobile cần xử lý 2-3 giây mỗi ảnh, lưu lượng không đều, không muốn trả tiền khi rảnh.

- **A.** Dùng EventBridge để xử lý ảnh.
- **B.** ECS service số task cố định.
- **C.** EC2 chạy 24/7 chờ ảnh.
- **D.** Lambda kích hoạt bởi S3 event.

### Câu 12

Đối tác gọi API của công ty, cần giới hạn request mỗi giây theo từng đối tác và nhận diện bằng API key.

- **A.** Amazon Route 53.
- **B.** Network Load Balancer.
- **C.** API Gateway REST API với usage plan.
- **D.** Application Load Balancer.

### Câu 13

Cần biết principal IAM nào đã sửa một security group trong tuần trước, kèm thời gian và IP nguồn.

- **A.** Chỉ xem AWS Config rule compliance.
- **B.** AWS CloudTrail.
- **C.** Amazon CloudWatch Logs của ứng dụng.
- **D.** Amazon Inspector.

### Câu 14

Mật khẩu kết nối RDS phải tự rotate định kỳ mà không sửa hay deploy lại ứng dụng mỗi lần đổi.

- **A.** Secrets Manager với rotation cho RDS, ứng dụng đọc secret lúc chạy.
- **B.** Đặt mật khẩu trong user data.
- **C.** AWS KMS.
- **D.** Parameter Store kiểu String.

### Câu 15

Workload EC2 ổn định 24/7 ít nhất 2 năm. Giảm chi phí compute nhiều nhất mà không đổi kiến trúc hay chấp nhận bị thu hồi.

- **A.** Mua Savings Plans hoặc Reserved Instances cho tải baseline.
- **B.** Giảm số instance.
- **C.** Spot Instances.
- **D.** Giữ On-Demand.

### Câu 16

Ứng dụng 3 tầng: web nhận traffic internet, app và database không có route ra internet, chỉ giao tiếp với tầng liền kề.

- **A.** Một security group chung cho cả 3 tầng.
- **B.** Cả 3 tầng ở public subnet với NACL deny-all.
- **C.** Cả 3 tầng trong một subnet, chỉ tách bằng NACL.
- **D.** ALB/web ở public subnet, app và database ở private subnet, security group tham chiếu nhau theo tầng.

### Câu 17

Log gần như không đọc lại sau 60 ngày nhưng phải giữ 2 năm. Lấy lại trong vòng 12 giờ là đủ.

- **A.** Chuyển thành EBS snapshot định kỳ.
- **B.** Xóa sau 60 ngày.
- **C.** Lifecycle chuyển sang S3 Glacier Deep Archive sau 60 ngày, expire sau 2 năm.
- **D.** Để ở S3 Standard.

### Câu 18

File trên S3 cần mã hóa, mỗi phòng ban có quyền dùng key riêng và phải ghi lại ai đã decrypt. Chọn 2.

- **A.** Dùng SSE-KMS với một customer managed key cho mỗi phòng ban.
- **B.** Lưu khóa trong Secrets Manager và để ứng dụng tự mã hóa.
- **C.** Dùng SSE-S3 cho mọi object.
- **D.** Dùng Parameter Store String chứa khóa.
- **E.** Dùng CloudTrail để theo dõi các lời gọi KMS như Decrypt.

### Câu 19

Tác vụ đối soát ban đêm chạy liền khoảng 3 giờ, đóng gói thành container, chỉ chạy một lần mỗi ngày, không muốn quản server.

- **A.** ECS task trên Fargate được EventBridge Scheduler khởi chạy.
- **B.** API Gateway với integration timeout tăng.
- **C.** Một Lambda function với timeout tối đa.
- **D.** EC2 On-Demand bật 24/7 chạy cron.

### Câu 20

Hai VPC ở hai account (CIDR không trùng) cần giao tiếp bằng IP private, không qua internet, chỉ cần nối đúng 2 VPC này.

- **A.** AWS Direct Connect.
- **B.** Chỉ tạo Route 53 Resolver rule.
- **C.** Đặt CloudFront giữa hai VPC.
- **D.** VPC peering giữa hai VPC và cập nhật route table, security group.

## Đáp án tóm tắt

> [!note]- Mở sau khi làm xong
> | Câu | Đáp án | Câu | Đáp án |
> |---|---|---|---|
> | 1 | B, D | 11 | D |
> | 2 | A | 12 | C |
> | 3 | A | 13 | B |
> | 4 | B | 14 | A |
> | 5 | B | 15 | A |
> | 6 | C | 16 | D |
> | 7 | C, E | 17 | C |
> | 8 | C | 18 | A, E |
> | 9 | B | 19 | A |
> | 10 | D | 20 | D |

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)

---

← Bài trước: [Topic-Based Questions](./02-topic-based-questions.md) · Bài sau: [Mini Mock Exam 2](./04-mini-mock-exam-2.md) →
