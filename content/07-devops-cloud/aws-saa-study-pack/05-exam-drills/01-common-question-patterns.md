---
title: "Các dạng câu hỏi SAA-C03 và cách xử lý"
status: done
---

# Các dạng câu hỏi SAA-C03 và cách xử lý

> [!summary] Tóm tắt 30 giây
> - Câu hỏi gồm **bối cảnh + yêu cầu bắt buộc + tiêu chí so sánh** ("MOST cost-effective", "LEAST operational overhead"...).
> - Làm theo thứ tự: loại đáp án **không đáp ứng yêu cầu bắt buộc**, sau đó mới so tiêu chí giữa các đáp án còn lại.
> - Hai kiểu câu: **multiple choice** (1 đúng trong 4) và **multiple response** (từ 2 đúng trong 5 lựa chọn trở lên).
> - Không trừ điểm khi đoán sai, nên đừng bỏ trống.

## Mục lục

- [1. Giải phẫu một câu hỏi](#1-giải-phẫu-một-câu-hỏi)
- [2. Cụm từ định hướng đáp án](#2-cụm-từ-định-hướng-đáp-án)
- [3. Mười dạng câu hỏi](#3-mười-dạng-câu-hỏi)
- [4. Câu multiple response](#4-câu-multiple-response)
- [5. Ví dụ giải trọn vẹn](#5-ví-dụ-giải-trọn-vẹn)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## Mục tiêu học

- Tách được yêu cầu chức năng và phi chức năng trong đề.
- Loại đáp án bằng lý do cụ thể, không bằng cảm giác.

## 1. Giải phẫu một câu hỏi

```mermaid
flowchart TD
    A["Đọc câu hỏi cuối đoạn trước"] --> B["Gạch yêu cầu bắt buộc"]
    B --> C["Xác định tiêu chí so sánh"]
    C --> D{"Đáp án có đáp ứng mọi yêu cầu bắt buộc?"}
    D -- "không" --> E["Loại"]
    D -- "có" --> F["So theo tiêu chí"]
    F --> G["Chọn và kiểm lại điều kiện phụ"]
```

| Thành phần | Ví dụ | Vai trò |
|---|---|---|
| Bối cảnh | "Ứng dụng 3 tầng chạy trên EC2 ở một AZ" | Cho biết điểm yếu hiện tại |
| Yêu cầu bắt buộc | "phải chịu được mất một AZ" | Đáp án không đạt thì loại ngay |
| Ràng buộc | "không được sửa code ứng dụng" | Loại đáp án đòi refactor |
| Tiêu chí | "MOST cost-effective" | Chọn giữa các đáp án còn lại |

## 2. Cụm từ định hướng đáp án

| Cụm từ | Nghĩa thực tế | Thường nghiêng về |
|---|---|---|
| LEAST operational overhead | Ít việc patch, scale, vận hành nhất | Managed hoặc serverless |
| MOST cost-effective | Rẻ nhất mà **vẫn đạt yêu cầu** | Đúng pricing model, đúng storage class |
| minimal code changes | Giữ giao thức và engine cũ | RDS cùng engine, Amazon MQ, FSx, RDS Proxy |
| highly available | Chịu lỗi instance hoặc AZ | Multi-AZ, ELB, Auto Scaling |
| fault tolerant | Lỗi mà không mất năng lực phục vụ | Dự phòng sẵn đủ capacity |
| decouple, buffer | Hai bên chạy lệch tốc độ | SQS |
| real-time, replay | Nhiều consumer đọc lại dữ liệu | Kinesis Data Streams, MSK |
| without traversing the internet | Đi trong mạng AWS | VPC endpoint, PrivateLink |
| temporary credentials | Không dùng access key dài hạn | IAM role, STS, IAM Identity Center |
| unpredictable traffic | Không dự đoán được tải | On-demand, serverless |

> [!warning]
> Keyword chỉ là gợi ý. "Serverless" trong đáp án không cứu được một thiết kế vi phạm yêu cầu (ví dụ job chạy 3 giờ đặt vào Lambda function thường).

## 3. Mười dạng câu hỏi

### 3.1 High availability

- **Dấu hiệu:** hệ thống ở một AZ hoặc một instance.
- **Loại:** đáp án chỉ scale up, chỉ thêm snapshot, hoặc đặt mọi thứ trong một AZ.
- **Chọn:** ALB/NLB + Auto Scaling group trên nhiều AZ, database Multi-AZ, state đưa ra ngoài instance.
- **Đọc thêm:** [High availability](../03-architecture-patterns/01-high-availability.md).

### 3.2 Cost

- **Dấu hiệu:** tải ổn định, dữ liệu ít truy cập, môi trường chỉ dùng giờ hành chính.
- **Chọn:** Savings Plans hoặc Reserved cho tải đều, Spot cho việc chịu được gián đoạn, S3 lifecycle, tắt tài nguyên theo lịch.
- **Loại:** Spot cho database chính, storage class có thời gian lưu tối thiểu dài hơn vòng đời dữ liệu.
- **Đọc thêm:** [Cost optimization](../03-architecture-patterns/05-cost-optimization.md).

### 3.3 Operational overhead

- **Dấu hiệu:** đội nhỏ, "without managing servers".
- **Chọn:** Fargate thay cho tự quản EC2 cluster, Aurora hoặc DynamoDB thay cho database tự cài.
- **Loại:** đáp án tự viết script làm việc mà service đã có sẵn (tự viết rotation thay vì Secrets Manager).

### 3.4 Security

- **Dấu hiệu:** "least privilege", "encrypt", "must not be public".
- **Chọn:** role thay access key, SSE-KMS khi cần kiểm soát và audit key, private subnet, Block Public Access.
- **Loại:** quyền `*`, mở `0.0.0.0/0` vào cổng quản trị, lưu secret trong code hoặc AMI.
- **Đọc thêm:** [Security architecture](../03-architecture-patterns/06-security-architecture.md).

### 3.5 Storage và database theo access pattern

| Mô tả trong đề | Hướng chọn |
|---|---|
| Nhiều Linux instance cùng ghi một thư mục | EFS |
| Share SMB, Active Directory | FSx for Windows File Server |
| Block storage cho database tự quản | EBS |
| Object qua HTTP, dung lượng lớn | S3 |
| Key-value, độ trễ mili giây ở mọi quy mô | DynamoDB |
| JOIN, transaction quan hệ | RDS, Aurora |
| Phân tích trên hàng TB đến PB | Redshift |
| Truy vấn SQL trực tiếp file trên S3 | Athena |

### 3.6 Messaging và event

- Một nhóm worker xử lý dần: **SQS**.
- Một sự kiện tới nhiều hệ thống: **SNS** (thường kèm mỗi hệ thống một SQS queue).
- Lọc theo nội dung, nhận từ SaaS hoặc sự kiện AWS: **EventBridge**.
- Đọc lại, nhiều consumer, thứ tự theo shard: **Kinesis Data Streams**.

### 3.7 Disaster recovery

- **Dấu hiệu:** có RTO, RPO, hoặc "another Region".
- **Cách làm:** lấy phương án **rẻ nhất đạt cả RTO và RPO**: Backup and restore, Pilot light, Warm standby, Multi-site active/active.
- **Đọc thêm:** [Disaster recovery](../03-architecture-patterns/07-disaster-recovery.md).

### 3.8 Hiệu năng

- Đọc nhiều: cache (CloudFront, ElastiCache, DAX) hoặc read replica.
- Người dùng ở xa: CloudFront cho HTTP, Global Accelerator cho TCP/UDP.
- Nhiều kết nối ngắn tới database: RDS Proxy.
- Upload file lớn từ xa: multipart upload, S3 Transfer Acceleration.

### 3.9 Hybrid và migration

| Nhu cầu | Hướng chọn |
|---|---|
| Kết nối mã hóa, triển khai nhanh | Site-to-Site VPN |
| Băng thông ổn định, riêng | Direct Connect |
| Copy dữ liệu file hoặc object qua mạng | DataSync |
| Đối tác vẫn dùng SFTP | AWS Transfer Family |
| Chuyển database, hạn chế downtime | AWS DMS |
| Rehost server | AWS Application Migration Service (nay mang tên AWS Transform MGN) |

> [!note]
> AWS Snow Family, AWS Migration Hub và Application Discovery Service **không còn nhận khách hàng mới**. Exam guide vẫn liệt kê một số trong đó, nên hãy hiểu chúng để đọc đề, nhưng đừng đề xuất cho thiết kế mới. Xem [bài trap](./02-exam-traps.md).

### 3.10 Troubleshooting

| Triệu chứng | Kiểm tra trước |
|---|---|
| Timeout khi kết nối EC2 | Route table, Security Group, NACL (cả chiều về), public IP |
| `AccessDenied` dù IAM policy cho phép | SCP, resource policy, permissions boundary, KMS key policy, explicit deny |
| Lambda trong VPC không ra internet | NAT gateway và route từ private subnet |
| SQS message bị xử lý hai lần | Visibility timeout ngắn hơn thời gian xử lý, thiếu idempotency |
| `503 Slow Down` từ S3 | Tăng tải đột ngột trên một prefix, cần retry có backoff và chia prefix |

## 4. Câu multiple response

- Đề ghi rõ số đáp án cần chọn ("Choose TWO").
- Mỗi lựa chọn là một mảnh của giải pháp: kiểm tra từng cái có **đúng** và **cần** không.
- Cẩn thận cặp lựa chọn thay thế nhau: thường chỉ một trong hai được chọn.
- Đừng chọn một lựa chọn đúng kỹ thuật nhưng không giải quyết yêu cầu nào trong đề.

## 5. Ví dụ giải trọn vẹn

**Đề (tự soạn).** Một công ty xử lý ảnh do người dùng upload lên S3. Lượng upload dao động mạnh, mỗi ảnh xử lý dưới 1 phút. Không được mất yêu cầu xử lý khi có đột biến. Giải pháp nào tốn ít công vận hành nhất?

- A. Một EC2 instance chạy cron quét bucket mỗi phút.
- B. S3 Event Notification gửi vào SQS queue, Lambda đọc queue, có dead-letter queue.
- C. Auto Scaling group EC2 tối thiểu 4 instance poll S3 liên tục.
- D. S3 Event Notification gửi email qua SNS để nhân viên chạy script.

> [!question]- Đáp án và giải thích
> **B.** Queue giữ yêu cầu khi đột biến, Lambda scale theo độ sâu queue, không phải quản server, message lỗi vào DLQ để xử lý lại.
> - A sai: một instance là single point of failure, quét bucket tốn chi phí LIST và chậm dần khi object nhiều.
> - C sai: phải quản AMI, patch, scaling, trả tiền cho 4 instance lúc rảnh, và phải tự ghi nhớ ảnh nào đã xử lý.
> - D sai: thao tác thủ công, không đáp ứng "ít công vận hành", và email không phải hàng đợi bền để xử lý lại.

## 6. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Đọc đáp án trước, bị dẫn dắt | Đọc câu hỏi cuối đoạn và yêu cầu trước |
| Chọn đáp án mạnh nhất | Chọn đáp án vừa đủ theo tiêu chí |
| Bỏ qua từ "existing", "without code changes" | Coi đó là ràng buộc loại đáp án |
| Dừng 6 phút ở một câu | Đánh dấu flag, đi tiếp |

## Key takeaways

- Yêu cầu bắt buộc dùng để loại, tiêu chí dùng để chọn.
- "Cost-effective" không có nghĩa là bỏ yêu cầu HA hay bảo mật.
- Ít thành phần tự vận hành thường thắng khi đề hỏi operational overhead.

## Checklist tự ôn

- [ ] Tôi tách được yêu cầu bắt buộc và tiêu chí trong một đề dài.
- [ ] Tôi giải thích được vì sao từng đáp án còn lại sai.
- [ ] Tôi nhận ra đủ 10 dạng câu hỏi ở trên.

## 7. Câu hỏi phỏng vấn

> [!question]- Bạn làm rõ yêu cầu mơ hồ "hệ thống phải luôn sẵn sàng" thế nào?
> Hỏi SLO cụ thể, phạm vi lỗi phải chịu (instance, AZ, Region), RTO, RPO, ngân sách. "Luôn sẵn sàng" không đủ để thiết kế.

> [!question]- Khi nào bạn từ chối phương án rẻ nhất?
> Khi nó không đạt yêu cầu bắt buộc, hoặc chi phí vận hành và rủi ro sự cố lớn hơn phần tiền tiết kiệm.

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html)

## Xem tiếp / Liên kết liên quan

- [Chiến lược thi](../00-overview/02-exam-strategy.md)
- [Câu hỏi theo tình huống](../06-practice/01-scenario-based-questions.md)

---

← [05 · Exam drills](./README.md) · [Exam traps](./02-exam-traps.md) →
