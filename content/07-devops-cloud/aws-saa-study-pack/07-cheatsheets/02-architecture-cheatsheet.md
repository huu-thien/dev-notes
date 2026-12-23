---
title: "Architecture Cheatsheet"
status: done
---

# Architecture Cheatsheet

HA, Fault Tolerance, DR, scaling, caching, cost, migration.

> [!summary] Tóm tắt 30 giây
> - **HA** chấp nhận gián đoạn ngắn. **FT** không gián đoạn. **DR** khôi phục sau sự cố lớn theo RTO, RPO.
> - DR từ rẻ tới đắt: Backup and Restore, Pilot Light, Warm Standby, Multi-site Active/Active.
> - Chọn phương án **rẻ nhất đạt RTO, RPO**.

## Mục lục

- [HA, FT, DR](#ha-ft-dr)
- [Bốn chiến lược DR](#bốn-chiến-lược-dr)
- [Công cụ DR theo dữ liệu](#công-cụ-dr-theo-dữ-liệu)
- [Scaling](#scaling)
- [Decoupling](#decoupling)
- [Caching](#caching)
- [Cost Optimization](#cost-optimization)
- [Migration](#migration)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## HA, FT, DR

| Khái niệm | Mục tiêu | Ví dụ |
|---|---|---|
| [High Availability](../03-architecture-patterns/01-high-availability.md) | Tự phục hồi, downtime ngắn | ALB + ASG đa AZ, RDS Multi-AZ |
| [Fault Tolerance](../03-architecture-patterns/02-fault-tolerance.md) | Lỗi mà người dùng không thấy | Dư capacity sẵn ở nhiều AZ, S3, DynamoDB |
| [Disaster Recovery](../03-architecture-patterns/07-disaster-recovery.md) | Khôi phục sau mất Region hoặc hỏng dữ liệu | Cross-Region, backup |

- **RTO**: được phép ngừng bao lâu. **RPO**: được phép mất dữ liệu bao lâu.
- **Static stability**: cần 4 instance khi mất 1 trong 3 AZ thì chạy sẵn 6 (mỗi AZ 2), không chờ scale.

## Bốn chiến lược DR

| Chiến lược | Đang chạy ở Region phụ | RPO, RTO | Chi phí |
|---|---|---|---|
| Backup and Restore | Chỉ backup | Giờ | Thấp nhất |
| Pilot Light | Data replicate, app server tắt hoặc chưa dựng | Chục phút | Thấp |
| Warm Standby | Bản thu nhỏ đang chạy, nhận được traffic ngay | Phút | Trung bình |
| Multi-site Active/Active | Full, đang phục vụ | Gần 0 | Cao nhất |

```mermaid
flowchart LR
  br["Backup and Restore"] --> pl["Pilot Light"] --> ws["Warm Standby"] --> aa["Active Active"]
```

Mũi tên: chi phí tăng, RTO giảm.

- Pilot Light khác Warm Standby: Pilot Light **chưa xử lý được request** nếu không bật thêm; Warm Standby chỉ cần scale.
- **Elastic Disaster Recovery**: replicate block-level server, theo mô hình pilot light.
- Replication không chống hỏng dữ liệu hay xoá nhầm: cần backup point-in-time.

## Công cụ DR theo dữ liệu

| Dữ liệu | Cơ chế cross-Region |
|---|---|
| S3 | Cross-Region Replication (cần versioning), RTC khi cần cam kết thời gian |
| Aurora | Global Database |
| RDS | Cross-Region read replica, snapshot copy |
| DynamoDB | Global tables |
| EBS, EC2 | Snapshot, AMI copy, Data Lifecycle Manager, AWS Backup |
| Traffic | Route 53 failover, Global Accelerator, ARC |

## Scaling

| | Scale up | Scale out |
|---|---|---|
| Cách | Máy to hơn | Thêm máy |
| Giới hạn | Trần phần cứng, thường phải restart | Cần stateless |

| ASG policy | Dùng khi |
|---|---|
| Target tracking | Giữ một metric ở mức đích (mặc định nên chọn) |
| Step | Phản ứng theo mức độ vượt ngưỡng |
| Scheduled | Biết trước giờ cao điểm |
| Predictive | Tải có chu kỳ |

Xem [Scalability](../03-architecture-patterns/03-scalability.md).

## Decoupling

| Vấn đề | Giải pháp |
|---|---|
| Tải đột biến làm sập backend | SQS |
| Một sự kiện, nhiều bên | SNS + SQS, EventBridge |
| Workflow có bù trừ, retry | Step Functions |
| Gọi lại sinh tác dụng phụ | Idempotency key |

## Caching

| Vị trí | Công cụ |
|---|---|
| Edge | CloudFront |
| API | API Gateway cache (REST API) |
| Application | ElastiCache |
| DynamoDB | DAX |
| Đọc database | Read Replica (không phải cache nhưng giảm tải) |

| Chiến lược | Đặc điểm |
|---|---|
| Lazy loading (cache-aside) | Chỉ cache cái được đọc, có thể cũ |
| Write-through | Luôn mới hơn, ghi tốn thêm |
| TTL | Giới hạn độ cũ |

## Cost Optimization

| Tình huống | Chọn |
|---|---|
| Compute ổn định, muốn linh hoạt | Compute Savings Plans |
| Ổn định đúng một instance family | EC2 Instance Savings Plans, Reserved Instances |
| Database ổn định | Database Savings Plans hoặc Reserved |
| Chịu gián đoạn | Spot |
| Dev, test ngoài giờ | Scheduled scaling, stop instance |
| S3 không rõ pattern | Intelligent-Tiering |
| NAT tốn vì S3, DynamoDB | Gateway endpoint |

Xem [Cost Optimization](../03-architecture-patterns/05-cost-optimization.md).

## Migration

| Cần | Dùng |
|---|---|
| Rehost server | Application Migration Service (MGN) |
| Database, downtime thấp | DMS với CDC; khác engine thêm DMS Schema Conversion hoặc SCT |
| Copy file, object qua mạng | DataSync |
| SFTP, FTPS, FTP, AS2 managed | Transfer Family |
| Mang ổ đĩa tới điểm truyền của AWS | Data Transfer Terminal |
| Đánh giá, hiện đại hoá | AWS Transform |

**Snow Family không còn nhận khách mới.** Đề cũ "hàng trăm TB, băng thông hạn chế" vẫn hướng tới Snowball.

7R: Retire, Retain, Rehost, Relocate, Repurchase, Replatform, Refactor. Xem [Migration và Hybrid](../03-architecture-patterns/08-migration-and-hybrid.md).

## Lỗi thường gặp

- ❌ Gọi Multi-AZ là DR cross-Region. ✅ Multi-AZ là HA trong một Region.
- ❌ Chọn Active/Active khi đề cho RTO 4 giờ. ✅ Backup and Restore hoặc Pilot Light.
- ❌ Failover dựa vào thao tác control plane trong sự cố. ✅ Ưu tiên data plane (health check, ARC) và capacity dựng sẵn.
- ❌ Có backup nhưng chưa bao giờ restore thử. ✅ Diễn tập định kỳ và đo RTO thật.

## Câu hỏi phỏng vấn

> [!question]- Chọn chiến lược DR thế nào?
> Hỏi business RTO, RPO và chi phí mỗi giờ ngừng, rồi chọn mức rẻ nhất đạt được. Mỗi hệ thống có thể khác mức.

> [!question]- Vì sao stateless dễ scale out?
> Request nào vào instance nào cũng được, thêm bớt instance không mất dữ liệu người dùng.

## Tham khảo

- [DR whitepaper](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html)
- [Database Savings Plans](https://aws.amazon.com/savingsplans/database-pricing)
- [Well-Architected](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html)

← [Service Cheatsheet](./01-service-cheatsheet.md) · [Security Cheatsheet](./03-security-cheatsheet.md) →
