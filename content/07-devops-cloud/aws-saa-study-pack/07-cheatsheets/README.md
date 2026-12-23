---
title: "07 Cheatsheets"
status: done
---

# 07 — Cheatsheets

Bảng tra nhanh để ôn, không phải bài học.

> [!summary] Tóm tắt 30 giây
> - 6 tờ: service, architecture, security, storage, database, network.
> - Dùng sau khi đã học 02 và 03, nhất là 1 tới 2 ngày trước thi.
> - Còn ít thời gian: đọc Service và Security (Secure là domain lớn nhất, 30%).

## Mục lục

- [Danh sách](#danh-sách)
- [Tỉ trọng đề SAA-C03](#tỉ-trọng-đề-saa-c03)
- [Cách dùng](#cách-dùng)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)
- [Xem tiếp / Liên kết liên quan](#xem-tiếp--liên-kết-liên-quan)

## Danh sách

| # | Cheatsheet | Nội dung | Ưu tiên |
|---|---|---|---|
| 1 | [Service](./01-service-cheatsheet.md) | Chọn, tránh, dễ nhầm, dịch vụ đã đóng | Cao |
| 2 | [Architecture](./02-architecture-cheatsheet.md) | DR, scaling, cache, cost, migration | Cao |
| 3 | [Security](./03-security-cheatsheet.md) | IAM, SG và NACL, KMS, phát hiện | Cao |
| 4 | [Storage](./04-storage-cheatsheet.md) | S3 class, EBS, EFS, FSx | Trung bình |
| 5 | [Database](./05-database-cheatsheet.md) | RDS, Aurora, DynamoDB, cache | Trung bình |
| 6 | [Network](./06-network-cheatsheet.md) | VPC, endpoint, ELB, DNS, port | Trung bình |

## Tỉ trọng đề SAA-C03

| Domain | Tỉ trọng | Tờ liên quan |
|---|---|---|
| Secure | 30% | 3, 6 |
| Resilient | 26% | 2, 5 |
| High-Performing | 24% | 1, 4, 5 |
| Cost-Optimized | 20% | 2, 4 |

65 câu (50 tính điểm, 15 không tính), điểm đỗ 720 trên thang 1000, không trừ điểm đoán sai.

## Cách dùng

```mermaid
flowchart LR
  a["Che cột đáp án"] --> b["Tự trả lời"] --> c["Đánh dấu chỗ sai"] --> d["Mở bài gốc đọc lại"]
```

## Lỗi thường gặp

- ❌ Đọc cheatsheet thay cho bài học. ✅ Dùng để phát hiện lỗ hổng rồi quay lại bài gốc.
- ❌ Đọc lướt và thấy "quen" là xong. ✅ Tự nói ra lý do chọn và lý do loại.
- ❌ Không để ý số đã đổi. ✅ Lambda 30 phút, SQS 1 MiB, S3 object 50 TB; đề cũ có thể còn dùng số trước đó.

## Câu hỏi phỏng vấn

> [!question]- Bốn domain của SAA-C03 gắn với trụ cột nào của Well-Architected?
> Security, Reliability, Performance Efficiency, Cost Optimization. Operational Excellence và Sustainability không là domain riêng.

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)

## Xem tiếp / Liên kết liên quan

- [Last minute revision](../05-exam-drills/04-last-minute-revision.md)
- [06 Practice](../06-practice/README.md)

← [06 Practice](../06-practice/README.md) · [Service Cheatsheet](./01-service-cheatsheet.md) →
