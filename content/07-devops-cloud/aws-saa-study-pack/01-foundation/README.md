---
title: "01 — Foundation"
status: done
---

# 01 — Foundation

> [!summary] Tóm tắt 30 giây
> Năm bài nền phải nắm trước khi học từng dịch vụ: hạ tầng toàn cầu, IAM, networking, chi phí và Well-Architected. Phần lớn câu hỏi tình huống được giải bằng chính năm mảng này.

## Thứ tự đọc

| # | Bài | Nội dung | Ưu tiên |
|---|---|---|---|
| 1 | [Global Infrastructure](./01-global-infrastructure.md) | Region, AZ, AZ ID, Edge, Local Zones, Wavelength, Outposts | Bắt buộc |
| 2 | [IAM](./02-iam-basics.md) | User, role, policy, logic đánh giá, STS, cross-account | Bắt buộc |
| 3 | [Networking cơ bản](./03-networking-basics.md) | CIDR, port, routing, DNS, gỡ lỗi kết nối | Bắt buộc |
| 4 | [Pricing và billing](./04-pricing-and-billing-basics.md) | Savings Plans, RI, Spot, data transfer, công cụ chi phí | Quan trọng |
| 5 | [Well-Architected](./05-well-architected-framework.md) | 6 pillar, shared responsibility, đọc đề | Bắt buộc |

```mermaid
flowchart LR
    A["Global Infrastructure"] --> B["IAM"] --> C["Networking"] --> D["Pricing"] --> E["Well-Architected"] --> F["Core services"]
```

## Tự kiểm tra trước khi sang core services

- ✅ Nói được khi nào Multi-AZ, khi nào Multi-Region.
- ✅ Đọc được một IAM policy JSON và biết explicit Deny thắng.
- ✅ Tính được số địa chỉ dùng được của một subnet.
- ✅ Chọn được mô hình mua cho ba loại workload.

> [!question]- Chưa trả lời được thì đọc lại bài nào?
> Theo đúng thứ tự bốn mục trên: bài 1, 2, 3, 4.

## Tham khảo

- [SAA-C03 exam guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)

---

[← Overview](../00-overview/README.md) | [Core services →](../02-core-services/README.md) · [Study pack](../README.md)
