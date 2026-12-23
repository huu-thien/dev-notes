---
title: Answer Explanations — Mock 1 và 2
status: done
---

# Answer Explanations — Mock 1 và 2

> [!summary] Tóm tắt 30 giây
> - Giải thích cho 40 câu của hai mini mock exam, đủ từng lựa chọn.
> - Chỉ mở sau khi đã tự chấm, nếu không đề mất giá trị luyện tập.
> - Sai do thiếu kiến thức thì đọc file được dẫn; sai do đọc ẩu thì ghi lại ràng buộc đã bỏ sót.

## Mục lục

- [Mini Mock Exam 1](#mini-mock-exam-1)
- [Mini Mock Exam 2](#mini-mock-exam-2)
- [Tham khảo](#tham-khảo)

## Mini Mock Exam 1

Đề: [Mini Mock Exam 1](./03-mini-mock-exam-1.md).

| Domain | Số câu | Tỷ lệ | Trọng số đề thi |
|---|---|---|---|
| Domain 1 · Secure | 6 | 30% | 30% |
| Domain 2 · Resilient | 5 | 25% | 26% |
| Domain 3 · High-Performing | 5 | 25% | 24% |
| Domain 4 · Cost-Optimized | 4 | 20% | 20% |

### Đề 1 · Câu 1

> Ứng dụng web chạy trên 1 EC2 instance. Yêu cầu: khi phần cứng hỏng đột ngột, hệ thống vẫn phục vụ người dùng mà không cần thao tác thủ công. Chọn 2.

**Đáp án đúng: B, D** · Domain 2 · Resilient

- **A — sai.** Vẫn là một máy, phần cứng hỏng là ngừng.
- **B — đúng.** Luôn còn instance khác đang chạy và ASG tự thay instance hỏng.
- **C — sai.** Cần con người, downtime kéo dài theo tốc độ phản ứng.
- **D — đúng.** Traffic chỉ tới target khỏe, client dùng một endpoint duy nhất.
- **E — sai.** Khôi phục thủ công và có downtime.

Đọc lại: [01-high-availability.md](../03-architecture-patterns/01-high-availability.md) · [08-elb-and-auto-scaling.md](../02-core-services/08-elb-and-auto-scaling.md)

### Đề 1 · Câu 2

> Hàng triệu ảnh sản phẩm được ứng dụng web truy cập qua HTTP, không cần thao tác kiểu file system, cần độ bền cao và chi phí hợp lý.

**Đáp án đúng: A** · Domain 3 · High-Performing

- **A — đúng.** Object storage truy cập qua HTTP API, mở rộng không giới hạn số object, thiết kế cho độ bền 11 số 9.
- **B — sai.** Một AZ, phải tự scale và vận hành server.
- **C — sai.** Dành cho chia sẻ SMB cho ứng dụng Windows.
- **D — sai.** Chạy được nhưng đắt hơn S3 và thừa semantics file system.

Đọc lại: [01-s3-vs-ebs-vs-efs-vs-fsx.md](../04-comparison-guides/01-s3-vs-ebs-vs-efs-vs-fsx.md) · [03-s3.md](../02-core-services/03-s3.md)

### Đề 1 · Câu 3

> 15 EC2 instance Linux trong Auto Scaling group cần đọc/ghi đồng thời cùng một tập file qua giao diện file system.

**Đáp án đúng: A** · Domain 3 · High-Performing

- **A — đúng.** Shared NFS file system, instance mới chỉ cần mount là dùng.
- **B — sai.** Multi-Attach chỉ có ở io1/io2, trong một AZ, cần cluster file system.
- **C — sai.** Không nhất quán khi ghi đồng thời.
- **D — sai.** Không có đầy đủ POSIX semantics và locking cho nhiều writer.

Đọc lại: [02-ebs-efs-fsx.md](../02-core-services/02-ebs-efs-fsx.md)

### Đề 1 · Câu 4

> Hệ thống đặt vé cần transaction ACID và SQL JOIN giữa chuyến bay, ghế, hành khách để không bán trùng ghế.

**Đáp án đúng: B** · Domain 3 · High-Performing

- **A — sai.** Đọc có thể cũ và DynamoDB không có JOIN.
- **B — đúng.** Relational engine đảm bảo ACID, lock và unique constraint chặn bán trùng.
- **C — sai.** Versioning giữ các phiên bản object, không phải transaction.
- **D — sai.** Cache in-memory không phải system of record cho giao dịch.

**Lưu ý:** DynamoDB cũng có transaction và conditional write, nhưng đề yêu cầu SQL JOIN.

Đọc lại: [02-rds-vs-aurora-vs-dynamodb.md](../04-comparison-guides/02-rds-vs-aurora-vs-dynamodb.md)

### Đề 1 · Câu 5

> Hàng triệu bản ghi cảm biến mỗi phút, cấu trúc đơn giản (device_id, timestamp, value), tải ghi tăng vọt khó đoán, truy vấn theo device_id.

**Đáp án đúng: B** · Domain 3 · High-Performing

- **A — sai.** HA tốt nhưng vẫn một writer và phải chọn capacity cho writer đó.
- **B — đúng.** Ghi scale ngang theo partition, không phải đoán capacity.
- **C — sai.** Replica không tăng khả năng ghi.
- **D — sai.** Vertical scaling gây gián đoạn và không theo kịp spike bất ngờ.

Đọc lại: [05-dynamodb.md](../02-core-services/05-dynamodb.md)

### Đề 1 · Câu 6

> RDS có Read Replica cho báo cáo. Primary hỏng, hệ thống ngừng 20 phút chờ người promote replica. Cần giảm downtime, không cần thao tác tay.

**Đáp án đúng: C** · Domain 2 · Resilient

- **A — sai.** Restore chậm hơn nữa và đổi endpoint.
- **B — sai.** RDS vẫn không tự promote.
- **C — đúng.** Standby được RDS tự động failover và giữ nguyên endpoint.
- **D — sai.** Thay đổi kiến trúc lớn trong khi chỉ thiếu cấu hình HA.

Đọc lại: [04-rds-aurora.md](../02-core-services/04-rds-aurora.md)

### Đề 1 · Câu 7

> Instance trong private subnet cần tải thư viện từ internet (IPv4) khi khởi động nhưng không được có public IP. Đội chọn dùng NAT gateway kiểu zonal. Chọn 2 bước cần làm.

**Đáp án đúng: C, E** · Domain 1 · Secure

- **A — sai.** Vi phạm yêu cầu không public IP.
- **B — sai.** Không có public IP thì IGW không đưa traffic ra được, và subnet hết là private.
- **C — đúng.** NAT gateway zonal cần đường ra Internet Gateway và một địa chỉ công khai.
- **D — sai.** Peering không transitive, không mượn được NAT hay IGW.
- **E — đúng.** Không có route thì instance không gửi traffic tới NAT.

Đọc lại: [06-vpc.md](../02-core-services/06-vpc.md)

### Đề 1 · Câu 8

> Website tĩnh phục vụ toàn cầu, nội dung ít đổi. Cần giảm thời gian tải và giảm request tới origin.

**Đáp án đúng: C** · Domain 3 · High-Performing

- **A — sai.** Tăng capacity, không giảm khoảng cách.
- **B — sai.** Global Accelerator không nhận S3 làm endpoint và không cache.
- **C — đúng.** Cache tại edge giải quyết cả hai mục tiêu.
- **D — sai.** Chia tải DNS, không cache.

Đọc lại: [12-cloudfront.md](../02-core-services/12-cloudfront.md)

### Đề 1 · Câu 9

> Service A gọi service B đồng bộ; B quá tải làm A lỗi theo. Công việc của B được phép xử lý sau.

**Đáp án đúng: B** · Domain 2 · Resilient

- **A — sai.** A vẫn phụ thuộc tình trạng tức thời của B.
- **B — đúng.** A chỉ cần ghi vào queue, B xử lý theo năng lực.
- **C — sai.** Giữ tài nguyên của A lâu hơn.
- **D — sai.** Từ chối việc của người dùng, không tách phụ thuộc.

Đọc lại: [02-fault-tolerance.md](../03-architecture-patterns/02-fault-tolerance.md) · [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md)

### Đề 1 · Câu 10

> Sự kiện tạo đơn phải tới email, SMS và analytics; mỗi dịch vụ xử lý độc lập.

**Đáp án đúng: D** · Domain 2 · Resilient

- **A — sai.** Các consumer chia nhau message.
- **B — sai.** Coupling chặt, một lỗi ảnh hưởng cả chuỗi.
- **C — sai.** Đưa logic tích hợp vào database, khó scale và không tách rời.
- **D — đúng.** Mỗi subscriber nhận bản sao riêng.

Đọc lại: [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md)

### Đề 1 · Câu 11

> Ảnh upload từ mobile cần xử lý 2-3 giây mỗi ảnh, lưu lượng không đều, không muốn trả tiền khi rảnh.

**Đáp án đúng: D** · Domain 4 · Cost-Optimized

- **A — sai.** EventBridge không chạy code xử lý.
- **B — sai.** Task vẫn chạy khi rảnh.
- **C — sai.** Trả tiền cả khi không có ảnh.
- **D — đúng.** Tính tiền theo lần gọi và thời gian chạy.

Đọc lại: [09-lambda.md](../02-core-services/09-lambda.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Đề 1 · Câu 12

> Đối tác gọi API của công ty, cần giới hạn request mỗi giây theo từng đối tác và nhận diện bằng API key.

**Đáp án đúng: C** · Domain 2 · Resilient

- **A — sai.** Chỉ DNS.
- **B — sai.** Chỉ Layer 4.
- **C — đúng.** Throttle và quota gắn theo API key.
- **D — sai.** Không có khái niệm API key.

Đọc lại: [10-api-gateway.md](../02-core-services/10-api-gateway.md)

### Đề 1 · Câu 13

> Cần biết principal IAM nào đã sửa một security group trong tuần trước, kèm thời gian và IP nguồn.

**Đáp án đúng: B** · Domain 1 · Secure

- **A — sai.** Cho biết đạt hay không, không trả lời ai và từ IP nào.
- **B — đúng.** Event như AuthorizeSecurityGroupIngress ghi userIdentity, eventTime, sourceIPAddress.
- **C — sai.** Không chứa lời gọi API của tài khoản nếu chưa được đẩy vào.
- **D — sai.** Quét lỗ hổng.

Đọc lại: [13-cloudwatch-cloudtrail-config.md](../02-core-services/13-cloudwatch-cloudtrail-config.md)

### Đề 1 · Câu 14

> Mật khẩu kết nối RDS phải tự rotate định kỳ mà không sửa hay deploy lại ứng dụng mỗi lần đổi.

**Đáp án đúng: A** · Domain 1 · Secure

- **A — đúng.** Rotation có sẵn và ứng dụng luôn lấy giá trị mới.
- **B — sai.** Lộ trong metadata và không đổi tự động.
- **C — sai.** Không lưu mật khẩu.
- **D — sai.** Plaintext và không rotation sẵn.

Đọc lại: [06-secrets-manager-vs-parameter-store.md](../04-comparison-guides/06-secrets-manager-vs-parameter-store.md)

### Đề 1 · Câu 15

> Workload EC2 ổn định 24/7 ít nhất 2 năm. Giảm chi phí compute nhiều nhất mà không đổi kiến trúc hay chấp nhận bị thu hồi.

**Đáp án đúng: A** · Domain 4 · Cost-Optimized

- **A — đúng.** Cam kết đổi lấy giá thấp, không đổi gì về kỹ thuật.
- **B — sai.** Hy sinh năng lực phục vụ.
- **C — sai.** Có thể bị thu hồi.
- **D — sai.** Đắt nhất cho tải dự đoán được.

**Lưu ý:** Chỉ cam kết 3 năm khi chắc nhu cầu kéo dài đủ; đề chỉ bảo đảm 2 năm thì 2 kỳ 1 năm là lựa chọn thận trọng.

Đọc lại: [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md) · [04-pricing-and-billing-basics.md](../01-foundation/04-pricing-and-billing-basics.md)

### Đề 1 · Câu 16

> Ứng dụng 3 tầng: web nhận traffic internet, app và database không có route ra internet, chỉ giao tiếp với tầng liền kề.

**Đáp án đúng: D** · Domain 1 · Secure

- **A — sai.** Không phân biệt được tầng nào gọi tầng nào.
- **B — sai.** Web không nhận được traffic, còn subnet vẫn là public.
- **C — sai.** NACL không lọc traffic bên trong cùng subnet.
- **D — đúng.** Cách ly bằng routing và least privilege bằng security group.

Đọc lại: [06-security-architecture.md](../03-architecture-patterns/06-security-architecture.md)

### Đề 1 · Câu 17

> Log gần như không đọc lại sau 60 ngày nhưng phải giữ 2 năm. Lấy lại trong vòng 12 giờ là đủ.

**Đáp án đúng: C** · Domain 4 · Cost-Optimized

- **A — sai.** Vòng vèo, đắt hơn và khó truy xuất từng file.
- **B — sai.** Vi phạm tuân thủ.
- **C — đúng.** Rẻ nhất và đạt thời gian lấy lại.
- **D — sai.** Lãng phí.

Đọc lại: [03-s3.md](../02-core-services/03-s3.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Đề 1 · Câu 18

> File trên S3 cần mã hóa, mỗi phòng ban có quyền dùng key riêng và phải ghi lại ai đã decrypt. Chọn 2.

**Đáp án đúng: A, E** · Domain 1 · Secure

- **A — đúng.** Mỗi key có key policy riêng.
- **B — sai.** Tự quản thuật toán và vòng đời khóa, audit chỉ thấy lần đọc secret, không thấy từng lần decrypt.
- **C — sai.** Không có key policy theo phòng ban.
- **D — sai.** Plaintext, không an toàn.
- **E — đúng.** CloudTrail ghi principal, thời gian và key được dùng.

**Lưu ý:** Nếu bật S3 Bucket Key, số lời gọi KMS (và bản ghi CloudTrail) giảm, audit ở mức bucket thay vì từng object.

Đọc lại: [14-kms-secrets-manager-parameter-store.md](../02-core-services/14-kms-secrets-manager-parameter-store.md)

### Đề 1 · Câu 19

> Tác vụ đối soát ban đêm chạy liền khoảng 3 giờ, đóng gói thành container, chỉ chạy một lần mỗi ngày, không muốn quản server.

**Đáp án đúng: A** · Domain 4 · Cost-Optimized

- **A — đúng.** Trả tiền đúng thời gian task chạy, không có server để quản.
- **B — sai.** API Gateway không chạy batch job.
- **C — sai.** Vượt timeout tối đa của Lambda function.
- **D — sai.** Trả tiền 24 giờ cho 3 giờ việc và phải quản OS.

Đọc lại: [04-lambda-vs-ecs-vs-ec2.md](../04-comparison-guides/04-lambda-vs-ecs-vs-ec2.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Đề 1 · Câu 20

> Hai VPC ở hai account (CIDR không trùng) cần giao tiếp bằng IP private, không qua internet, chỉ cần nối đúng 2 VPC này.

**Đáp án đúng: D** · Domain 1 · Secure

- **A — sai.** Nối on-premises với AWS.
- **B — sai.** Phân giải tên không tạo đường mạng.
- **C — sai.** CDN, không nối mạng private.
- **D — đúng.** Peering nối trực tiếp hai VPC, hỗ trợ khác account, không có phí theo giờ.

**Lưu ý:** Khi phải nối nhiều VPC theo kiểu hub-and-spoke thì dùng Transit Gateway.

Đọc lại: [06-vpc.md](../02-core-services/06-vpc.md)

## Mini Mock Exam 2

Đề: [Mini Mock Exam 2](./04-mini-mock-exam-2.md).

| Domain | Số câu | Tỷ lệ | Trọng số đề thi |
|---|---|---|---|
| Domain 1 · Secure | 4 | 20% | 30% |
| Domain 2 · Resilient | 7 | 35% | 26% |
| Domain 3 · High-Performing | 6 | 30% | 24% |
| Domain 4 · Cost-Optimized | 3 | 15% | 20% |

### Đề 2 · Câu 1

> Hệ thống tài chính dùng DynamoDB cần phục vụ tiếp ngay khi một Region hỏng và không mất giao dịch đã xác nhận (RPO = 0). Ngân sách không phải ràng buộc chính.

**Đáp án đúng: D** · Domain 2 · Resilient

- **A — sai.** Phải scale và chuyển traffic, RPO lớn hơn 0 do bất đồng bộ.
- **B — sai.** RTO và RPO cao nhất.
- **C — sai.** Phải bật compute (RTO hàng chục phút) và có thể mất phần chưa replicate.
- **D — đúng.** Cả hai phía đang phục vụ sẵn và ghi chỉ thành công sau khi đã replicate sang Region khác nên RPO = 0.

**Lưu ý:** Global tables mặc định là eventual consistency (MREC). MRSC dùng 3 Region (3 replica hoặc 2 replica + 1 witness) và ghi chậm hơn.

Đọc lại: [07-disaster-recovery.md](../03-architecture-patterns/07-disaster-recovery.md) · [05-dynamodb.md](../02-core-services/05-dynamodb.md)

### Đề 2 · Câu 2

> Warm Standby cho hệ thống e-commerce diễn tập cho RTO quá lâu vì phải scale Auto Scaling group và promote database bằng tay. Cần RTO dưới 5 phút, chi phí tăng vừa phải. Chọn 2.

**Đáp án đúng: B, C** · Domain 2 · Resilient

- **A — sai.** Vượt mức chi phí và độ phức tạp đề cho phép.
- **B — đúng.** Giảm phần phải chờ scale out khi nhận tải thật.
- **C — đúng.** Bỏ các bước chờ người, đây là phần tốn thời gian nhất.
- **D — sai.** RTO còn dài hơn.
- **E — sai.** Backup không rút ngắn scale và promote.

Đọc lại: [07-disaster-recovery.md](../03-architecture-patterns/07-disaster-recovery.md)

### Đề 2 · Câu 3

> Một đội có RDS Multi-AZ, Auto Scaling nhiều AZ và ELB, kết luận rằng đã có Disaster Recovery đầy đủ cho kịch bản mất Region. Đánh giá nào đúng?

**Đáp án đúng: C** · Domain 2 · Resilient

- **A — sai.** Load balancer là tài nguyên Regional.
- **B — sai.** Multi-AZ làm đúng việc HA của nó, chỉ không phải DR cross-Region.
- **C — đúng.** Mọi thành phần đã nêu đều nằm trong một Region.
- **D — sai.** Không xử lý được mất Region hay dữ liệu bị xóa nhầm (lỗi được replicate sang standby).

Đọc lại: [01-high-availability.md](../03-architecture-patterns/01-high-availability.md) · [07-disaster-recovery.md](../03-architecture-patterns/07-disaster-recovery.md)

### Đề 2 · Câu 4

> Yêu cầu: mã hóa at rest và in transit, least privilege, audit mọi thay đổi cấu hình, phát hiện tài nguyên bị public ngoài ý muốn. Phương án nào đáp ứng đủ?

**Đáp án đúng: A** · Domain 1 · Secure

- **A — đúng.** Mỗi yêu cầu có đúng công cụ tương ứng.
- **B — sai.** Chỉ lọc mạng.
- **C — sai.** Config phát hiện cấu hình sai nhưng không mã hóa, không cấp quyền, và không thay được audit log API.
- **D — sai.** Không giải quyết quyền, audit hay phát hiện public.

Đọc lại: [06-security-architecture.md](../03-architecture-patterns/06-security-architecture.md)

### Đề 2 · Câu 5

> Cần copy 80 TB file từ NFS on-premises lên S3. Đã có Direct Connect 10 Gbps còn trống. Cần công cụ quản lý, tự kiểm tra toàn vẹn và chạy lại phần thay đổi trước ngày cutover.

**Đáp án đúng: A** · Domain 3 · High-Performing

- **A — đúng.** DataSync đọc NFS/SMB, truyền song song, verify dữ liệu và chỉ chuyển phần thay đổi ở lần sau.
- **B — sai.** Dành cho database, không chép cây file NFS.
- **C — sai.** Snow không còn nhận khách mới và băng thông hiện có đã đủ (80 TB qua 10 Gbps cỡ một ngày).
- **D — sai.** Đi qua internet và edge, không tận dụng được Direct Connect như DataSync, phải tự lo verify và incremental.

Đọc lại: [08-migration-and-hybrid.md](../03-architecture-patterns/08-migration-and-hybrid.md)

### Đề 2 · Câu 6

> Cần kết nối hybrid băng thông cao, độ trễ nhất quán cho production lâu dài; trong lúc chờ lắp đặt cần một kết nối dựng nhanh, sau đó giữ làm dự phòng.

**Đáp án đúng: B** · Domain 3 · High-Performing

- **A — sai.** Không đạt băng thông và độ trễ nhất quán.
- **B — đúng.** VPN tạo được trong thời gian ngắn, Direct Connect cần thời gian triển khai vật lý.
- **C — sai.** Thiết bị vận chuyển dữ liệu không phải đường mạng.
- **D — sai.** Không phải kết nối private hybrid và độ trễ không kiểm soát.

Đọc lại: [08-migration-and-hybrid.md](../03-architecture-patterns/08-migration-and-hybrid.md)

### Đề 2 · Câu 7

> Đơn hàng qua SQS Standard bị xử lý 2 lần khi consumer chạy lâu hơn visibility timeout, và các bước của cùng một đơn bị sai thứ tự. Mỗi đơn phải có hiệu ứng đúng một lần, đúng thứ tự. Chọn 2.

**Đáp án đúng: B, D** · Domain 2 · Resilient

- **A — sai.** Không chữa trùng và càng xáo thứ tự.
- **B — đúng.** Giữ thứ tự theo từng đơn, các đơn khác vẫn song song.
- **C — sai.** Không đảm bảo thứ tự hay chống trùng.
- **D — đúng.** Giao lại vẫn có thể xảy ra; idempotency đảm bảo hiệu ứng một lần, heartbeat giảm giao lại.
- **E — sai.** Message hiện lại sớm hơn, trùng nhiều hơn.

Đọc lại: [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md)

### Đề 2 · Câu 8

> EventBridge gọi Lambda xử lý đơn; đôi khi cùng một event được xử lý 2 lần do retry của asynchronous invocation. Cách xử lý đúng?

**Đáp án đúng: D** · Domain 2 · Resilient

- **A — sai.** Lỗi thoáng qua sẽ làm mất xử lý, và vẫn không đảm bảo giao đúng một lần.
- **B — sai.** Event vẫn có thể được giao lại.
- **C — sai.** Chỉ tuần tự hóa, lần giao thứ hai vẫn chạy.
- **D — đúng.** Phân phối at-least-once là bình thường, chống trùng phải nằm ở consumer.

Đọc lại: [09-lambda.md](../02-core-services/09-lambda.md) · [11-sqs-sns-eventbridge.md](../02-core-services/11-sqs-sns-eventbridge.md)

### Đề 2 · Câu 9

> Cần tự gắn cờ non-compliant mọi security group mở port 3389 cho 0.0.0.0/0 và đồng thời theo dõi CPU của EC2.

**Đáp án đúng: D** · Domain 1 · Secure

- **A — sai.** Ghi lời gọi API, không có trạng thái compliance hay CPU.
- **B — sai.** Không đánh giá rule của security group.
- **C — sai.** Có vài check security group nhưng không phải hệ thống metric CPU theo thời gian và rule compliance tùy chỉnh.
- **D — đúng.** Hai nhu cầu khác nhau: compliance cấu hình và hiệu năng.

Đọc lại: [13-cloudwatch-cloudtrail-config.md](../02-core-services/13-cloudwatch-cloudtrail-config.md)

### Đề 2 · Câu 10

> App tier cần chịu được việc mất 1 instance: người dùng không bị đăng xuất và request mới vẫn được phục vụ ngay.

**Đáp án đúng: B** · Domain 2 · Resilient

- **A — sai.** Instance đó chết là mất session.
- **B — đúng.** Instance nào cũng phục vụ được mọi người dùng.
- **C — sai.** Không tạo ra dự phòng.
- **D — sai.** Không giữ session và khôi phục chậm.

**Lưu ý:** Request đang xử lý dở trên instance chết vẫn lỗi; client cần retry an toàn (idempotent) hoặc đưa công việc vào queue.

Đọc lại: [01-high-availability.md](../03-architecture-patterns/01-high-availability.md) · [03-scalability.md](../03-architecture-patterns/03-scalability.md)

### Đề 2 · Câu 11

> RDS for PostgreSQL Multi-AZ ở Region chính và có cross-Region Read Replica. Diễn tập mất cả Region chính. Điều gì đúng?

**Đáp án đúng: D** · Domain 2 · Resilient

- **A — sai.** Multi-AZ chỉ trong một Region.
- **B — sai.** Standby nằm ở AZ khác của cùng Region.
- **C — sai.** Cross-Region replica là bất đồng bộ.
- **D — đúng.** RDS không tự failover sang Region khác.

**Lưu ý:** Aurora Global Database có managed failover/switchover, nhưng việc khởi động failover vẫn do bạn hoặc automation của bạn.

Đọc lại: [07-disaster-recovery.md](../03-architecture-patterns/07-disaster-recovery.md) · [04-rds-aurora.md](../02-core-services/04-rds-aurora.md)

### Đề 2 · Câu 12

> Một instance ở subnet được cho là private đang bị truy cập từ internet: subnet có route 0.0.0.0/0 tới Internet Gateway, instance được auto-assign public IP và security group mở. Cách khắc phục và phòng ngừa đúng? Chọn 2.

**Đáp án đúng: A, C** · Domain 1 · Secure

- **A — đúng.** Cắt đúng các điều kiện làm instance truy cập được.
- **B — sai.** Chỉ ghi lại, không chặn.
- **C — đúng.** Config phát hiện cấu hình trôi; VPC BPA chặn traffic qua IGW ở mức account bất kể route và security group.
- **D — sai.** Cắt luôn các tài nguyên public hợp lệ.
- **E — sai.** Chặn cả traffic nội bộ hợp lệ của ứng dụng.

**Lưu ý:** Câu cũ viết instance không có public IP vẫn vào được từ internet: điều đó không xảy ra qua IGW.

Đọc lại: [06-vpc.md](../02-core-services/06-vpc.md) · [06-security-architecture.md](../03-architecture-patterns/06-security-architecture.md)

### Đề 2 · Câu 13

> Cấu hình cho dev/staging/prod gồm vài trăm giá trị nhỏ, một số nhạy cảm cần mã hóa, không cần rotation, ngân sách eo hẹp.

**Đáp án đúng: B** · Domain 4 · Cost-Optimized

- **A — sai.** Lộ secret và phải build lại khi đổi.
- **B — đúng.** Standard parameter không tính phí lưu, phân quyền theo path.
- **C — sai.** Phí theo secret cho tính năng không cần.
- **D — sai.** KMS không lưu cấu hình và tính phí theo key.

Đọc lại: [06-secrets-manager-vs-parameter-store.md](../04-comparison-guides/06-secrets-manager-vs-parameter-store.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Đề 2 · Câu 14

> Đội yêu cầu hệ thống tiếp tục chạy không gián đoạn khi mất 1 AZ, không mất transaction đã commit. Thiết kế nào gần nhất với fault tolerance cho tầng dữ liệu key-value và compute?

**Đáp án đúng: C** · Domain 3 · High-Performing

- **A — sai.** Mất tới 1 giờ dữ liệu và phải restore.
- **B — sai.** Có gián đoạn trong lúc tạo instance mới.
- **C — đúng.** DynamoDB replicate đồng bộ giữa nhiều AZ và compute không phải chờ scale.
- **D — sai.** Bất đồng bộ và cần promote.

Đọc lại: [02-fault-tolerance.md](../03-architecture-patterns/02-fault-tolerance.md)

### Đề 2 · Câu 15

> Migrate database production đang ghi liên tục sang RDS với downtime vài phút.

**Đáp án đúng: B** · Domain 3 · High-Performing

- **A — sai.** Downtime bằng cả thời gian chuyển.
- **B — đúng.** Target bám theo nguồn, chỉ dừng ghi trong lúc chuyển.
- **C — sai.** Copy file database đang chạy không nhất quán và RDS không cho truy cập file system.
- **D — sai.** Không bắt được thay đổi mới.

**Lưu ý:** Đổi engine thì cần chuyển schema trước (AWS SCT hoặc DMS Schema Conversion). Cùng engine có thể dùng replication gốc.

Đọc lại: [08-migration-and-hybrid.md](../03-architecture-patterns/08-migration-and-hybrid.md)

### Đề 2 · Câu 16

> Kiến trúc sư đề xuất dùng AWS Global Accelerator để cache nội dung tĩnh toàn cầu nhằm giảm tải origin. Đánh giá nào đúng?

**Đáp án đúng: A** · Domain 3 · High-Performing

- **A — đúng.** Global Accelerator chỉ định tuyến qua backbone bằng anycast IP.
- **B — sai.** Thêm DNS không tạo ra cache.
- **C — sai.** Nó không có cache.
- **D — sai.** Nó phục vụ ứng dụng TCP/UDP, kể cả web.

Đọc lại: [05-cloudfront-vs-route53-vs-global-accelerator.md](../04-comparison-guides/05-cloudfront-vs-route53-vs-global-accelerator.md)

### Đề 2 · Câu 17

> Dữ liệu S3 nóng 30 ngày đầu, sau đó ít đọc nhưng phải lấy ngay khi cần, sau 1 năm gần như không đọc và được phép chờ nửa ngày. Muốn tự động và rẻ.

**Đáp án đúng: A** · Domain 4 · Cost-Optimized

- **A — đúng.** Đúng theo mẫu truy cập đã biết, không cần người thao tác.
- **B — sai.** Đề yêu cầu vẫn lấy lại được.
- **C — sai.** Đắt, không có tiering tự động.
- **D — sai.** Không tối ưu.

Đọc lại: [03-s3.md](../02-core-services/03-s3.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

### Đề 2 · Câu 18

> Traffic tăng vọt vào một giờ cố định mỗi ngày; target tracking theo CPU scale không kịp và sinh lỗi 5xx vài phút đầu.

**Đáp án đúng: C** · Domain 3 · High-Performing

- **A — sai.** Loại mua không làm scaling nhanh hơn.
- **B — sai.** Hết lỗi nhưng trả tiền đỉnh 24 giờ.
- **C — đúng.** Capacity có sẵn trước khi tải đến.
- **D — sai.** Target cao hơn khiến scale-out muộn hơn.

**Lưu ý:** Predictive scaling và warm pool cũng là công cụ cho mẫu tải lặp lại.

Đọc lại: [03-scalability.md](../03-architecture-patterns/03-scalability.md) · [08-elb-and-auto-scaling.md](../02-core-services/08-elb-and-auto-scaling.md)

### Đề 2 · Câu 19

> Nhiều team dùng chung một S3 bucket khác prefix. Cần thu hồi quyền giải mã của một team mà không ảnh hưởng team khác.

**Đáp án đúng: A** · Domain 1 · Secure

- **A — đúng.** Quyền tách theo key nên thay đổi chỉ tác động một team.
- **B — sai.** Không sửa được key policy của AWS managed key.
- **C — sai.** Không đáp ứng yêu cầu mã hóa.
- **D — sai.** Ai đã đọc khóa rồi thì vẫn giữ được, thu hồi không có tác dụng ngay.

**Lưu ý:** Thay đổi policy của KMS theo eventual consistency, thường hiệu lực sau vài giây. Gỡ cả quyền trong IAM policy và grant nếu có.

Đọc lại: [14-kms-secrets-manager-parameter-store.md](../02-core-services/14-kms-secrets-manager-parameter-store.md)

### Đề 2 · Câu 20

> CRM nội bộ: RTO chấp nhận được 45 phút, RPO vài phút, ngân sách hạn chế. Chọn chiến lược DR đủ yêu cầu với chi phí thấp nhất.

**Đáp án đúng: C** · Domain 4 · Cost-Optimized

- **A — sai.** RPO tới 24 giờ, không đạt vài phút.
- **B — sai.** Đạt yêu cầu nhưng tốn hơn vì compute luôn chạy.
- **C — đúng.** Đạt RTO hàng chục phút và RPO nhỏ, không trả tiền compute chạy sẵn.
- **D — sai.** Đắt nhất, thừa so với yêu cầu.

**Lưu ý:** Bản cũ chọn Warm Standby cho RTO 30-45 phút; theo AWS whitepaper, Pilot Light đạt RTO hàng chục phút nên rẻ hơn mà vẫn đủ. Luôn diễn tập để đo RTO thật.

Đọc lại: [07-disaster-recovery.md](../03-architecture-patterns/07-disaster-recovery.md) · [05-cost-optimization.md](../03-architecture-patterns/05-cost-optimization.md)

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [DynamoDB global tables](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/V2globaltables_HowItWorks.html)
- [Aurora Global Database DR](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html)
- [DR options in the cloud (whitepaper)](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html)
- [VPC Block Public Access](https://docs.aws.amazon.com/vpc/latest/userguide/security-vpc-bpa-basics.html)
- [Snowball Edge availability change](https://docs.aws.amazon.com/snowball/latest/developer-guide/snowball-edge-availability-change.html)
- [RDS Multi-AZ DB cluster](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/multi-az-db-clusters-concepts.html)
- [Regional NAT gateway](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html)

---

← Bài trước: [Mini Mock Exam 2](./04-mini-mock-exam-2.md) · Bài sau: [Mini Mock Exam 3](./06-mini-mock-exam-3.md) →
