---
title: "Cách dùng study pack"
status: done
---

# Cách dùng study pack

> [!summary] Tóm tắt 30 giây
> - Pack là tài liệu đọc, tra cứu và ôn. Nó không thay việc **tự tay làm lab**.
> - Vòng lặp cho mỗi chủ đề: đọc → tự vẽ lại → lab nhỏ → trả lời câu hỏi → ghi lỗi sai.
> - Lab có thể tốn tiền thật: đặt budget trước, xoá tài nguyên sau.

## Mục lục

- [1. Vòng lặp học một chủ đề](#1-vòng-lặp-học-một-chủ-đề)
- [2. Vai trò từng phần](#2-vai-trò-từng-phần)
- [3. Sổ lỗi sai](#3-sổ-lỗi-sai)
- [4. Lab an toàn](#4-lab-an-toàn)
- [5. Kiến thức đổi theo thời gian](#5-kiến-thức-đổi-theo-thời-gian)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Vòng lặp học một chủ đề

```mermaid
flowchart LR
    A["Video hoặc docs"] --> B["Đọc bài trong pack"]
    B --> C["Đóng bài, vẽ lại kiến trúc"]
    C --> D["Lab nhỏ"]
    D --> E["Câu hỏi cuối bài và practice"]
    E --> F["Ghi sổ lỗi sai"]
    F -->|"sau 1, 3, 7 ngày"| E
```

- Video (nếu có) cho hình ảnh và thao tác console. Bài trong pack cho phần so sánh, giới hạn, bẫy đề.
- **Active recall**: che đáp án trong callout câu hỏi, tự trả lời thành tiếng rồi mới mở.
- **Spaced repetition**: xem lại câu sai sau 1, 3, 7 ngày.

## 2. Vai trò từng phần

| Phần | Dùng để | Đừng dùng để |
|---|---|---|
| 01-foundation, 02-core-services | Học lần đầu, tra cứu | Đọc lướt một lượt rồi coi là xong |
| 03-architecture-patterns | Ghép dịch vụ thành giải pháp | Học tính năng lẻ |
| 04-comparison-guides | Gỡ nhầm lẫn sau khi học | Thay cho bài dịch vụ |
| 05-exam-drills, 06-practice | Đo mức sẵn sàng | Học kiến thức mới bằng cách nhớ đáp án |
| 07-cheatsheets | Ôn tuần cuối | Học lần đầu |

[Glossary](../99-glossary.md) giữ thuật ngữ thống nhất.

## 3. Sổ lỗi sai

Một bảng là đủ, giữ ở file riêng của bạn:

| Câu | Mình chọn | Đúng là | Vì sao sai | Bài cần đọc lại |
|---|---|---|---|---|
| Mock 1, câu 12 | Read replica | Multi-AZ | Nhầm scale đọc với failover | RDS và Aurora |
| Mock 1, câu 30 | NAT gateway | Gateway endpoint | Bỏ sót "most cost-effective" | VPC |

Phân loại nguyên nhân: **không biết**, **đọc sót ràng buộc**, hay **nhầm hai dịch vụ**. Ba loại này có ba cách sửa khác nhau.

## 4. Lab an toàn

AWS Free Tier cho tài khoản mới hiện là mô hình credit: 100 USD khi đăng ký, có thể kiếm thêm tới 100 USD, Free plan kéo dài 6 tháng. Chi tiết ở [pricing và billing](../01-foundation/04-pricing-and-billing-basics.md).

Trước lab đầu tiên:

1. Bật MFA cho root, không dùng root để làm việc hằng ngày.
2. Tạo danh tính riêng (ưu tiên IAM Identity Center), xem [IAM](../01-foundation/02-iam-basics.md).
3. Tạo budget có cảnh báo email.
4. Chọn một Region cố định và gắn tag `purpose=lab`.

Sau mỗi lab, rà những thứ hay bị quên:

- ❌ NAT gateway, load balancer, interface endpoint còn chạy (tính tiền theo giờ).
- ❌ Public IPv4, EBS volume và snapshot mồ côi.
- ❌ RDS đã stop: RDS tự khởi động lại sau 7 ngày.
- ✅ Xoá bằng chính công cụ đã tạo (CloudFormation hoặc [Terraform](../../../07-devops-cloud/terraform/01-terraform.md)) để không sót.

Lab gợi ý, chi phí thấp nếu xoá ngay: S3 static website sau CloudFront với OAC. VPC hai AZ với public và private subnet. API Gateway + Lambda + DynamoDB. SQS có dead-letter queue kích Lambda.

## 5. Kiến thức đổi theo thời gian

Giới hạn và tính năng AWS thay đổi liên tục, đề thi cập nhật chậm hơn dịch vụ. Khi tài liệu cũ, đề luyện và docs mâu thuẫn:

- Làm việc thật: theo docs hiện hành.
- Đi thi: theo nguyên lý ổn định. Câu hỏi hiếm khi phụ thuộc vào một con số vừa đổi.
- Bài trong pack ghi chú các chỗ lệch đã biết (ví dụ dịch vụ ngừng nhận khách mới).

## 6. Câu hỏi phỏng vấn

> [!question]- Bạn học một dịch vụ AWS mới như thế nào?
> Đọc phần khái niệm, quotas và pricing trong docs, dựng một PoC nhỏ bằng IaC, thử cố ý làm hỏng (xoá instance, chặn quyền) để xem hành vi, rồi xoá tài nguyên. Nêu được giới hạn và chi phí quan trọng hơn kể tên tính năng.

## Tham khảo

- [AWS documentation](https://docs.aws.amazon.com/)
- [AWS Free Tier](https://aws.amazon.com/free/)
- [AWS Workshops](https://workshops.aws/)

---

[← Study roadmap](./00-study-roadmap.md) | [Exam strategy →](./02-exam-strategy.md)
