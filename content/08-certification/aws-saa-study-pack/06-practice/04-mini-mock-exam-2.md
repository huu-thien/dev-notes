---
title: Mini Mock Exam 2
status: done
---

# Mini Mock Exam 2

> [!summary] Tóm tắt 30 giây
> - 20 câu thiên về architecture: HA, fault tolerance, DR, security, migration.
> - Nhiều câu phải cân trade-off RTO/RPO và chi phí.
> - Mốc tự đặt: đúng từ 14/20.

Làm một mạch, bấm giờ **40 phút**, ghi đáp án ra giấy rồi mới chấm. Câu nhiều đáp án chỉ tính đúng khi chọn đủ và không thừa. Giải thích từng lựa chọn nằm ở [05-answer-explanations.md](./05-answer-explanations.md).

## Mục lục

- [Đề thi](#đề-thi)
- [Đáp án tóm tắt](#đáp-án-tóm-tắt)
- [Tham khảo](#tham-khảo)

## Đề thi

### Câu 1

Hệ thống tài chính dùng DynamoDB cần phục vụ tiếp ngay khi một Region hỏng và không mất giao dịch đã xác nhận (RPO = 0). Ngân sách không phải ràng buộc chính.

- **A.** Warm Standby với global tables eventual consistency.
- **B.** Backup & Restore sang Region phụ.
- **C.** Pilot Light với replication bất đồng bộ.
- **D.** Multi-site Active/Active với DynamoDB global tables ở chế độ multi-Region strong consistency (MRSC).

### Câu 2

Warm Standby cho hệ thống e-commerce diễn tập cho RTO quá lâu vì phải scale Auto Scaling group và promote database bằng tay. Cần RTO dưới 5 phút, chi phí tăng vừa phải. Chọn 2.

- **A.** Chuyển ngay sang Multi-site Active/Active full-scale.
- **B.** Tăng capacity tối thiểu chạy sẵn ở Region phụ.
- **C.** Tự động hóa failover (promote database, chuyển traffic) bằng runbook được kích hoạt một lần.
- **D.** Hạ xuống Pilot Light.
- **E.** Lưu thêm nhiều bản backup.

### Câu 3

Một đội có RDS Multi-AZ, Auto Scaling nhiều AZ và ELB, kết luận rằng đã có Disaster Recovery đầy đủ cho kịch bản mất Region. Đánh giá nào đúng?

- **A.** Đúng vì ELB tự chuyển sang Region khác.
- **B.** Sai vì RDS Multi-AZ không đáng tin.
- **C.** Sai: đó là HA trong một Region; DR cho mất Region cần bản dữ liệu và phương án triển khai ở Region khác.
- **D.** Đúng vì Multi-AZ xử lý mọi loại sự cố.

### Câu 4

Yêu cầu: mã hóa at rest và in transit, least privilege, audit mọi thay đổi cấu hình, phát hiện tài nguyên bị public ngoài ý muốn. Phương án nào đáp ứng đủ?

- **A.** Kết hợp KMS và TLS, IAM least privilege, CloudTrail, AWS Config rules.
- **B.** Chỉ siết security group.
- **C.** Chỉ bật AWS Config.
- **D.** Chỉ bật mã hóa S3 và RDS.

### Câu 5

Cần copy 80 TB file từ NFS on-premises lên S3. Đã có Direct Connect 10 Gbps còn trống. Cần công cụ quản lý, tự kiểm tra toàn vẹn và chạy lại phần thay đổi trước ngày cutover.

- **A.** AWS DataSync với agent đặt on-premises.
- **B.** AWS DMS.
- **C.** Đặt mua AWS Snowball Edge.
- **D.** S3 Transfer Acceleration với script tự viết.

### Câu 6

Cần kết nối hybrid băng thông cao, độ trễ nhất quán cho production lâu dài; trong lúc chờ lắp đặt cần một kết nối dựng nhanh, sau đó giữ làm dự phòng.

- **A.** Chỉ dùng Site-to-Site VPN.
- **B.** Direct Connect làm đường chính, Site-to-Site VPN làm đường tạm và failover.
- **C.** Dùng thiết bị chuyển dữ liệu vật lý làm kết nối thường trực.
- **D.** Gọi qua internet công cộng với TLS.

### Câu 7

Đơn hàng qua SQS Standard bị xử lý 2 lần khi consumer chạy lâu hơn visibility timeout, và các bước của cùng một đơn bị sai thứ tự. Mỗi đơn phải có hiệu ứng đúng một lần, đúng thứ tự. Chọn 2.

- **A.** Chỉ thêm consumer.
- **B.** Chuyển sang FIFO queue với MessageGroupId là order ID.
- **C.** Thay queue bằng SNS standard topic.
- **D.** Làm consumer idempotent và gia hạn visibility timeout khi còn đang xử lý.
- **E.** Giảm visibility timeout.

### Câu 8

EventBridge gọi Lambda xử lý đơn; đôi khi cùng một event được xử lý 2 lần do retry của asynchronous invocation. Cách xử lý đúng?

- **A.** Tắt mọi retry.
- **B.** Chuyển sang EC2.
- **C.** Đặt reserved concurrency bằng 1.
- **D.** Làm function idempotent, ví dụ ghi event/order ID bằng conditional write vào DynamoDB trước khi tạo side effect.

### Câu 9

Cần tự gắn cờ non-compliant mọi security group mở port 3389 cho 0.0.0.0/0 và đồng thời theo dõi CPU của EC2.

- **A.** Chỉ CloudTrail.
- **B.** Chỉ CloudWatch alarm.
- **C.** Dùng Trusted Advisor cho cả hai.
- **D.** AWS Config rule cho security group, CloudWatch cho metric.

### Câu 10

App tier cần chịu được việc mất 1 instance: người dùng không bị đăng xuất và request mới vẫn được phục vụ ngay.

- **A.** Giữ session trong RAM của một instance mạnh.
- **B.** App tier stateless, session ở ElastiCache hoặc DynamoDB, ALB và Auto Scaling nhiều AZ.
- **C.** Tăng timeout phía client.
- **D.** Snapshot AMI hằng ngày.

### Câu 11

RDS for PostgreSQL Multi-AZ ở Region chính và có cross-Region Read Replica. Diễn tập mất cả Region chính. Điều gì đúng?

- **A.** Không cần làm gì vì Multi-AZ bao luôn cross-Region.
- **B.** Standby Multi-AZ tự chuyển sang Region phụ.
- **C.** RDS tự đồng bộ đồng bộ (synchronous) hai Region.
- **D.** Phải promote cross-Region Read Replica (tay hoặc bằng automation) và trỏ ứng dụng sang endpoint mới.

### Câu 12

Một instance ở subnet được cho là private đang bị truy cập từ internet: subnet có route 0.0.0.0/0 tới Internet Gateway, instance được auto-assign public IP và security group mở. Cách khắc phục và phòng ngừa đúng? Chọn 2.

- **A.** Sửa route table, bỏ public IP của instance và siết security group.
- **B.** Bật VPC Flow Logs.
- **C.** Bật phát hiện hoặc chặn lâu dài: AWS Config rule, hoặc VPC Block Public Access.
- **D.** Xóa Internet Gateway của VPC.
- **E.** NACL deny-all cho subnet.

### Câu 13

Cấu hình cho dev/staging/prod gồm vài trăm giá trị nhỏ, một số nhạy cảm cần mã hóa, không cần rotation, ngân sách eo hẹp.

- **A.** Ghi cứng trong code.
- **B.** Parameter Store theo path từng môi trường, SecureString cho giá trị nhạy cảm.
- **C.** Mỗi giá trị là một secret trong Secrets Manager.
- **D.** Mỗi giá trị là một KMS key.

### Câu 14

Đội yêu cầu hệ thống tiếp tục chạy không gián đoạn khi mất 1 AZ, không mất transaction đã commit. Thiết kế nào gần nhất với fault tolerance cho tầng dữ liệu key-value và compute?

- **A.** Snapshot mỗi giờ sang AZ khác.
- **B.** Một instance có Auto Scaling group min=1 max=1 nhiều AZ.
- **C.** DynamoDB cùng compute đã cấp đủ công suất sẵn ở nhiều AZ, để mất 1 AZ vẫn đủ tải (static stability).
- **D.** Read Replica ở AZ khác để promote khi cần.

### Câu 15

Migrate database production đang ghi liên tục sang RDS với downtime vài phút.

- **A.** Dừng ứng dụng, dump, import rồi mở lại.
- **B.** AWS DMS full load và change data capture tới lúc cutover.
- **C.** Copy tay file dữ liệu qua VPN.
- **D.** Chở bản export bằng thiết bị vật lý.

### Câu 16

Kiến trúc sư đề xuất dùng AWS Global Accelerator để cache nội dung tĩnh toàn cầu nhằm giảm tải origin. Đánh giá nào đúng?

- **A.** Sai: Global Accelerator không cache, dùng CloudFront.
- **B.** Đúng nếu thêm Route 53.
- **C.** Đúng: Global Accelerator cache giống CloudFront.
- **D.** Sai: Global Accelerator chỉ dành cho database.

### Câu 17

Dữ liệu S3 nóng 30 ngày đầu, sau đó ít đọc nhưng phải lấy ngay khi cần, sau 1 năm gần như không đọc và được phép chờ nửa ngày. Muốn tự động và rẻ.

- **A.** Lifecycle: Standard → Standard-IA sau 30 ngày → Glacier Deep Archive sau 365 ngày.
- **B.** Xóa dữ liệu cũ hơn 1 năm.
- **C.** Chuyển sang EBS.
- **D.** Giữ tất cả ở Standard.

### Câu 18

Traffic tăng vọt vào một giờ cố định mỗi ngày; target tracking theo CPU scale không kịp và sinh lỗi 5xx vài phút đầu.

- **A.** Đổi toàn bộ sang Spot.
- **B.** Bỏ Auto Scaling, chạy cố định mức đỉnh cả ngày.
- **C.** Thêm scheduled scaling nâng capacity trước giờ cao điểm, giữ target tracking cho biến động còn lại.
- **D.** Nâng CPU target lên cao hơn.

### Câu 19

Nhiều team dùng chung một S3 bucket khác prefix. Cần thu hồi quyền giải mã của một team mà không ảnh hưởng team khác.

- **A.** Mỗi team một customer managed key, object dưới prefix của team mã hóa bằng key đó; thu hồi bằng cách gỡ quyền dùng key của team.
- **B.** Một AWS managed key aws/s3 cho tất cả.
- **C.** Không mã hóa, chỉ dùng IAM.
- **D.** Lưu khóa từng team trong Secrets Manager và để ứng dụng tự mã hóa.

### Câu 20

CRM nội bộ: RTO chấp nhận được 45 phút, RPO vài phút, ngân sách hạn chế. Chọn chiến lược DR đủ yêu cầu với chi phí thấp nhất.

- **A.** Backup & Restore mỗi ngày.
- **B.** Warm Standby.
- **C.** Pilot Light: replicate dữ liệu liên tục, compute định nghĩa sẵn bằng IaC và chỉ bật khi failover.
- **D.** Multi-site Active/Active.

## Đáp án tóm tắt

> [!note]- Mở sau khi làm xong
> | Câu | Đáp án | Câu | Đáp án |
> |---|---|---|---|
> | 1 | D | 11 | D |
> | 2 | B, C | 12 | A, C |
> | 3 | C | 13 | B |
> | 4 | A | 14 | C |
> | 5 | A | 15 | B |
> | 6 | B | 16 | A |
> | 7 | B, D | 17 | A |
> | 8 | D | 18 | C |
> | 9 | D | 19 | A |
> | 10 | B | 20 | C |

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [DR options in the cloud (whitepaper)](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html)
- [DynamoDB global tables](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/V2globaltables_HowItWorks.html)
- [Aurora Global Database DR](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html)
- [Snowball Edge availability change](https://docs.aws.amazon.com/snowball/latest/developer-guide/snowball-edge-availability-change.html)

---

← Bài trước: [Mini Mock Exam 1](./03-mini-mock-exam-1.md) · Bài sau: [Answer Explanations](./05-answer-explanations.md) →
