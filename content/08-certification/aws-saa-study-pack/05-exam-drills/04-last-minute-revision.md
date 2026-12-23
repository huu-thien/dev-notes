---
title: "Ôn phút cuối trước khi thi SAA-C03"
status: done
---

# Ôn phút cuối trước khi thi SAA-C03

> [!summary] Tóm tắt 30 giây
> - 65 câu, 130 phút: khoảng **2 phút mỗi câu**. Đậu từ 720/1000, chấm bù trừ giữa các domain.
> - Không học kiến thức mới. Chỉ rà các cặp dễ nhầm và vài mốc số.
> - Không bỏ trống câu nào.

## Mục lục

- [1. Khung đề thi](#1-khung-đề-thi)
- [2. Mỗi domain một nắm ý](#2-mỗi-domain-một-nắm-ý)
- [3. Mốc số đáng nhớ](#3-mốc-số-đáng-nhớ)
- [4. Phản xạ một dòng](#4-phản-xạ-một-dòng)
- [5. Chiến lược trong phòng thi](#5-chiến-lược-trong-phòng-thi)
- [6. Trước ngày thi](#6-trước-ngày-thi)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Khung đề thi

| Domain | Trọng số | Ước lượng trên 50 câu tính điểm |
|---|---|---|
| Design Secure Architectures | 30% | khoảng 15 |
| Design Resilient Architectures | 26% | khoảng 13 |
| Design High-Performing Architectures | 24% | khoảng 12 |
| Design Cost-Optimized Architectures | 20% | khoảng 10 |

15 câu không tính điểm trộn lẫn, không nhận ra được.

## 2. Mỗi domain một nắm ý

### Secure

- IAM role thay access key. Explicit deny thắng. SCP chỉ đặt trần.
- Private subnet, VPC endpoint, không mở cổng quản trị ra internet (dùng Session Manager).
- Mã hóa at rest bằng KMS, in transit bằng TLS.
- S3: Block Public Access, CloudFront dùng OAC.

### Resilient

- Tối thiểu 2 AZ, state ra ngoài instance.
- Đệm bằng SQS, có DLQ, consumer idempotent.
- Multi-AZ cho HA, replica khác Region cho DR, backup cho xóa nhầm.

### High-performing

- Cache đúng tầng: CloudFront, ElastiCache, DAX.
- Đọc nhiều: read replica. Nhiều kết nối: RDS Proxy.
- Partition key phân tán đều.

### Cost-optimized

- Savings Plans cho tải đều, Spot cho việc chịu gián đoạn.
- S3 lifecycle và Intelligent-Tiering.
- Gateway endpoint miễn phí giúp tránh phí xử lý dữ liệu NAT cho S3, DynamoDB.
- Tắt, xóa tài nguyên không dùng. Cảnh báo bằng AWS Budgets.

## 3. Mốc số đáng nhớ

| Service | Mốc |
|---|---|
| Lambda | 30 phút, 10.240 MB memory, 1.000 concurrency mặc định |
| Lambda payload | 6 MB đồng bộ, 1 MB bất đồng bộ |
| SQS | 1 MiB, giữ 4 ngày (tối đa 14), visibility mặc định 30 giây (tối đa 12 giờ) |
| SQS delay | tối đa 15 phút |
| S3 | object 50 TB, một PUT 5 GB, độ bền thiết kế 11 số 9 |
| DynamoDB | item 400 KB |
| Aurora | 6 bản dữ liệu trên 3 AZ, tối đa 15 replica |
| Spot | báo trước 2 phút |
| VPC subnet | AWS giữ 5 IP mỗi subnet |
| Gateway endpoint | chỉ S3 và DynamoDB |

> [!warning]
> Đề có thể soạn trước khi một giới hạn được nâng. Đừng để một mốc số là lý do duy nhất chọn đáp án.

## 4. Phản xạ một dòng

| Đề nói | Nghĩ tới |
|---|---|
| Static website, toàn cầu, HTTPS | S3 + CloudFront + ACM |
| UDP, game, IP tĩnh | NLB, Global Accelerator |
| SQL ad hoc trên log ở S3 | Athena |
| ETL serverless, data catalog | Glue |
| Phân quyền data lake | Lake Formation |
| SSO nhiều account | IAM Identity Center |
| Áp guardrail toàn tổ chức | Organizations SCP, Control Tower |
| Chia sẻ subnet giữa các account | AWS RAM |
| Phát hiện PII trên S3 | Macie |
| Lọc SQL injection | AWS WAF |
| Backup tập trung nhiều service | AWS Backup |
| Chạy lệnh, patch không cần SSH | Systems Manager |
| Hạ tầng bằng code | CloudFormation |
| Đường đi của request qua microservice | X-Ray |

## 5. Chiến lược trong phòng thi

```mermaid
flowchart TD
    A["Đọc câu hỏi và yêu cầu"] --> B{"Chắc chắn trong 2 phút?"}
    B -- "có" --> C["Chọn, sang câu kế"]
    B -- "không" --> D["Loại đáp án sai, chọn tạm, flag"]
    D --> C
    C --> E{"Hết câu?"}
    E -- "chưa" --> A
    E -- "rồi" --> F["Xem lại câu flag, chỉ đổi khi tìm ra lý do cụ thể"]
```

| Mốc thời gian đã trôi | Nên ở khoảng câu |
|---|---|
| 30 phút | 17 |
| 60 phút | 35 |
| 90 phút | 52 |
| 115 phút | 65, còn lại để xem câu flag |

## 6. Trước ngày thi

- [ ] Kiểm tra giấy tờ tùy thân và yêu cầu phòng thi theo email xác nhận.
- [ ] Thi online: chạy system test, dọn bàn, kiểm tra mạng.
- [ ] Đọc lại [exam traps](./02-exam-traps.md).
- [ ] Ngủ đủ, không nhồi mock exam mới vào đêm cuối.

Nếu chỉ có 30-60 phút, đọc theo thứ tự: trang này, [exam traps](./02-exam-traps.md), [decision trees](./03-decision-trees.md).

## 7. Lỗi thường gặp

- ❌ Đổi đáp án vì linh cảm ở phút cuối. ✅ Chỉ đổi khi phát hiện mình đọc sót điều kiện.
- ❌ Bỏ trống câu khó. ✅ Đoán sau khi loại trừ.
- ❌ Chọn thiếu ở câu "Choose TWO". ✅ Đếm số đáp án đã chọn trước khi chuyển câu.
- ❌ Dành 5 phút cho một câu đầu đề. ✅ Flag và đi tiếp.

## Key takeaways

- Điểm đậu tính trên toàn bài, không cần đậu từng domain.
- Thời gian dư dùng cho câu đã flag.

## Checklist tự ôn

- [ ] Tôi nhớ trọng số 4 domain.
- [ ] Tôi nhớ bảng mốc số.
- [ ] Tôi có mốc thời gian để tự theo dõi.

## 8. Câu hỏi phỏng vấn

> [!question]- Kể một kiến trúc web HA và chi phí hợp lý trong 2 phút?
> CloudFront trước ALB, Auto Scaling group hoặc Fargate trên 2-3 AZ, app stateless, Aurora hoặc RDS Multi-AZ, cache, backup, alarm. Nêu điểm có thể cắt giảm nếu SLO thấp hơn.

> [!question]- Chứng chỉ chứng minh điều gì và không chứng minh điều gì?
> Chứng minh nắm cách chọn service theo yêu cầu. Không thay được kinh nghiệm vận hành, xử lý sự cố và đo chi phí thật.

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [Trang chứng chỉ SAA](https://aws.amazon.com/certification/certified-solutions-architect-associate/)

## Xem tiếp / Liên kết liên quan

- [Cheatsheets](../07-cheatsheets/README.md)
- [Mock exam 1](../06-practice/03-mini-mock-exam-1.md)

---

← [Decision trees](./03-decision-trees.md) · [06 · Practice](../06-practice/README.md) →
