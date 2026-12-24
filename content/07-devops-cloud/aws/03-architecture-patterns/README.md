---
title: "03 — Architecture Patterns"
status: done
---

# 03 — Architecture Patterns

> [!summary]
> - Phần này không dạy lại từng service. Nó dạy cách **ráp service thành kiến trúc** để đạt một yêu cầu: sẵn sàng cao, chịu lỗi, mở rộng, nhanh, rẻ, an toàn, khôi phục sau thảm họa, di chuyển lên AWS.
> - Mỗi câu hỏi tình huống của SAA-C03 gần như luôn gồm **một yêu cầu chính** (ví dụ "không gián đoạn") và **một tiêu chí chọn** (ví dụ `MOST cost-effective`). Đọc ra hai thứ đó trước, chọn service sau.
> - Thứ tự ưu tiên khi ít thời gian: 01, 06, 07, 02, sau đó 03, 05, 04, 08.

## Mục lục

- [Thư mục này bao phủ gì](#thư-mục-này-bao-phủ-gì)
- [Thứ tự đọc đề xuất](#thứ-tự-đọc-đề-xuất)
- [Bản đồ chọn pattern](#bản-đồ-chọn-pattern)
- [Pattern và domain của đề thi](#pattern-và-domain-của-đề-thi)
- [Mapping từ core service sang pattern](#mapping-từ-core-service-sang-pattern)
- [Cách học mỗi bài](#cách-học-mỗi-bài)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Thư mục này bao phủ gì

Tám pattern kiến trúc trọng tâm, đối chiếu được với sáu trụ cột của **AWS Well-Architected Framework** (Operational Excellence, Security, Reliability, Performance Efficiency, Cost Optimization, Sustainability). Nền tảng của framework nằm ở [05-well-architected-framework.md](../01-foundation/05-well-architected-framework.md).

## Thứ tự đọc đề xuất

| # | File | Chủ đề chính | Priority | Trạng thái |
|---|---|---|---|---|
| 1 | [01-high-availability.md](./01-high-availability.md) | Multi-AZ, ELB, Auto Scaling, database failover | Must know | Đã có |
| 2 | [02-fault-tolerance.md](./02-fault-tolerance.md) | Static stability, decoupling, retry, idempotency | Must know | Đã có |
| 3 | [03-scalability.md](./03-scalability.md) | Vertical, horizontal, elasticity, scale từng tầng | Must know | Đã có |
| 4 | [04-performance-efficiency.md](./04-performance-efficiency.md) | Tìm bottleneck, caching, chọn đúng tài nguyên | Important | Đã có |
| 5 | [05-cost-optimization.md](./05-cost-optimization.md) | Purchasing option, storage class, chi phí mạng | Important | Đã có |
| 6 | [06-security-architecture.md](./06-security-architecture.md) | Shared Responsibility, defense in depth | Must know | Đã có |
| 7 | [07-disaster-recovery.md](./07-disaster-recovery.md) | RTO, RPO, bốn chiến lược DR | Must know | Đã có |
| 8 | [08-migration-and-hybrid.md](./08-migration-and-hybrid.md) | 7 Rs, DMS, DataSync, VPN, Direct Connect | Important | Đã có |

## Bản đồ chọn pattern

```mermaid
flowchart TD
    Q["Đề bài yêu cầu gì?"] --> A{"Chịu lỗi"}
    Q --> B{"Tải tăng hoặc chậm"}
    Q --> C{"Chi phí"}
    Q --> D{"Bảo mật"}
    Q --> E{"Chuyển lên AWS"}
    A -->|"Lỗi 1 AZ, gián đoạn ngắn được"| HA["01 High Availability"]
    A -->|"Lỗi mà user không thấy"| FT["02 Fault Tolerance"]
    A -->|"Lỗi cả Region, có RTO và RPO"| DR["07 Disaster Recovery"]
    B -->|"Tải tăng giảm"| SC["03 Scalability"]
    B -->|"Latency hoặc throughput"| PE["04 Performance"]
    C --> CO["05 Cost Optimization"]
    D --> SE["06 Security"]
    E --> MH["08 Migration và Hybrid"]
```

Từ khóa trong đề và hướng nghĩ đầu tiên:

| Cụm từ trong đề | Hướng nghĩ đầu tiên | Bài |
|---|---|---|
| "highly available", "AZ failure" | Multi-AZ, ELB, Auto Scaling | 01 |
| "no interruption", "fault tolerant" | Đủ capacity sẵn, active-active | 02 |
| "decouple", "buffer spikes" | SQS, SNS, EventBridge | 02, 03 |
| "unpredictable traffic" | Auto Scaling, serverless | 03 |
| "reduce latency", "read-heavy" | Cache, CDN, Read Replica | 04 |
| "MOST cost-effective" | Lọc đáp án đạt yêu cầu rồi mới so giá | 05 |
| "least privilege", "private", "audit" | IAM, mạng private, CloudTrail | 06 |
| "RTO", "RPO", "Region outage" | Bốn chiến lược DR | 07 |
| "on-premises", "migrate" | DMS, DataSync, VPN, Direct Connect | 08 |

## Pattern và domain của đề thi

SAA-C03 (mã hiện hành tại 12/2026) chia điểm theo bốn domain.

| Domain | Tỷ trọng | Bài liên quan nhiều nhất |
|---|---|---|
| Design Secure Architectures | 30% | 06 |
| Design Resilient Architectures | 26% | 01, 02, 07 |
| Design High-Performing Architectures | 24% | 03, 04 |
| Design Cost-Optimized Architectures | 20% | 05 |

Bài 08 rải qua nhiều domain. Chi tiết cách phân bổ thời gian học: [03-domain-weight-and-focus.md](../00-overview/03-domain-weight-and-focus.md).

> Cần verify lại theo official exam guide mới nhất trước ngày thi.

## Mapping từ core service sang pattern

| Core service đã học | Pattern liên quan trực tiếp |
|---|---|
| [ELB và Auto Scaling](../02-core-services/08-elb-and-auto-scaling.md) | [01](./01-high-availability.md), [03](./03-scalability.md) |
| [RDS và Aurora](../02-core-services/04-rds-aurora.md) | [01](./01-high-availability.md), [07](./07-disaster-recovery.md) |
| [SQS, SNS, EventBridge](../02-core-services/11-sqs-sns-eventbridge.md) | [02](./02-fault-tolerance.md), [03](./03-scalability.md) |
| [CloudFront](../02-core-services/12-cloudfront.md) | [04](./04-performance-efficiency.md) |
| [EC2](../02-core-services/01-ec2.md), [S3](../02-core-services/03-s3.md) | [05](./05-cost-optimization.md) |
| [VPC](../02-core-services/06-vpc.md), [KMS và secrets](../02-core-services/14-kms-secrets-manager-parameter-store.md) | [06](./06-security-architecture.md) |
| [Route 53](../02-core-services/07-route53.md) | [07](./07-disaster-recovery.md) |

## Cách học mỗi bài

Mỗi bài đi từ một tình huống hỏng cụ thể tới cách sửa, nên đọc theo thứ tự trong bài.

1. Gặp phép tính thì tự làm lại với số của hệ thống bạn đang làm.
2. Ở mục **Tình huống**, tự trả lời trước khi xem đáp án.
3. Đóng bài và vẽ lại kiến trúc. Chỗ nào không giải thích được vì sao có mặt thì đọc lại chỗ đó.

Sau nhóm này, đối chiếu các service dễ nhầm ở [04-comparison-guides](../04-comparison-guides/README.md) và luyện đề ở [06-practice](../06-practice/README.md).

## Lỗi thường gặp

❌ Chọn đáp án "nhiều service nhất" hoặc "xịn nhất".
✅ Chọn đáp án đạt **đúng** yêu cầu của đề với tiêu chí đề nêu (rẻ nhất, ít vận hành nhất, nhanh nhất).

❌ Coi HA, FT, DR, backup là một.
✅ HA chịu lỗi trong Region với gián đoạn ngắn, FT không gián đoạn, DR khôi phục sau thảm họa lớn, backup là bản sao để quay lại thời điểm cũ.

❌ Học thuộc con số mà không kiểm ngày.
✅ Giới hạn dịch vụ thay đổi. Ví dụ Lambda function nay chạy tối đa 30 phút, SQS message tối đa 1 MiB. Đề soạn trước thay đổi có thể vẫn dùng mốc cũ (15 phút, 256 KB).

## Câu hỏi phỏng vấn

> [!question]- HA, Fault Tolerance và Disaster Recovery khác nhau thế nào?
> HA giảm downtime khi một thành phần hoặc một AZ lỗi, chấp nhận gián đoạn ngắn. Fault Tolerance giữ dịch vụ chạy đúng mà người dùng không nhận ra, thường cần đủ capacity chạy sẵn. DR là kế hoạch khôi phục khi sự cố vượt ra ngoài thiết kế HA, ví dụ mất cả Region hoặc dữ liệu bị xóa, được đo bằng RTO và RPO.

> [!question]- Khi review một kiến trúc, bạn xét những gì?
> Đi theo sáu trụ cột Well-Architected: vận hành, bảo mật, độ tin cậy, hiệu năng, chi phí, bền vững. Với mỗi trụ cột, hỏi yêu cầu đo được là gì (SLO, RTO, ngân sách), rồi tìm khoảng cách giữa yêu cầu và thiết kế. Nêu trade-off thay vì chỉ liệt kê service.

## Tham khảo

- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html)
- [AWS Architecture Center](https://aws.amazon.com/architecture/)
- [SAA-C03 exam guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)

**Bài trước:** [02-core-services](../02-core-services/README.md) · **Bài sau:** [01-high-availability.md](./01-high-availability.md) · [README của study pack](../README.md)
