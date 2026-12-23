---
title: "Decision trees: chọn service theo từng bước"
status: done
---

# Decision trees: chọn service theo từng bước

> [!summary] Tóm tắt 30 giây
> - Mỗi cây bắt đầu bằng câu hỏi **loại được nhiều phương án nhất**: giao thức, data model, thời gian chạy, RTO/RPO.
> - Cây là lối tắt, không phải luật. Ràng buộc trong đề (chi phí, không sửa code, Region) có thể đổi kết quả.
> - Luôn đọc phần **Caveat** dưới mỗi cây.

## Mục lục

- [1. Storage](#1-storage)
- [2. Database](#2-database)
- [3. Compute](#3-compute)
- [4. Messaging](#4-messaging)
- [5. Load balancing và phân phối toàn cầu](#5-load-balancing-và-phân-phối-toàn-cầu)
- [6. Kết nối mạng](#6-kết-nối-mạng)
- [7. Disaster recovery](#7-disaster-recovery)
- [8. Secret, key và credential](#8-secret-key-và-credential)
- [9. Pricing compute](#9-pricing-compute)
- [10. Ví dụ đi hết một cây](#10-ví-dụ-đi-hết-một-cây)
- [11. Lỗi thường gặp](#11-lỗi-thường-gặp)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)

## 1. Storage

```mermaid
flowchart TD
    A{"Truy cập kiểu nào?"} -- "object qua API" --> S3["Amazon S3"]
    A -- "block device" --> B{"Cần dữ liệu còn sau khi stop?"}
    B -- "không, cần IOPS tại chỗ" --> IS["Instance store"]
    B -- "có" --> EBS["Amazon EBS"]
    A -- "file system dùng chung" --> C{"Giao thức"}
    C -- "NFS cho Linux" --> EFS["Amazon EFS"]
    C -- "SMB cho Windows" --> FW["FSx for Windows File Server"]
    C -- "Lustre cho HPC" --> FL["FSx for Lustre"]
    C -- "NetApp hoặc ZFS" --> FX["FSx for ONTAP hoặc OpenZFS"]
```

**Caveat:** S3 Files cho phép mount bucket như file system, nhưng câu thi SAA-C03 thường vẫn coi S3 là object storage. FSx File Gateway không còn nhận khách mới.

## 2. Database

```mermaid
flowchart TD
    A{"Workload gì?"} -- "phân tích, kho dữ liệu" --> R["Redshift, hoặc Athena trên S3"]
    A -- "giao dịch" --> B{"Cần SQL quan hệ?"}
    B -- "có" --> C{"MySQL hoặc PostgreSQL và cần Aurora?"}
    C -- "có" --> AU["Aurora"]
    C -- "không" --> RDS["RDS đúng engine"]
    B -- "không" --> D{"Mô hình dữ liệu"}
    D -- "key-value" --> DDB["DynamoDB"]
    D -- "document tương thích MongoDB" --> DOC["DocumentDB"]
    D -- "graph" --> NEP["Neptune"]
    D -- "wide column Cassandra" --> KS["Keyspaces"]
    D -- "cache trong bộ nhớ" --> EC["ElastiCache, hoặc MemoryDB nếu cần bền"]
```

**Caveat:** tải thất thường nhưng cần quan hệ thì xét Aurora Serverless v2. Cần cài database hoặc quyền OS mà RDS không cho thì dùng EC2.

## 3. Compute

```mermaid
flowchart TD
    A{"Chạy theo sự kiện và xong trong 30 phút?"} -- "có" --> L["Lambda"]
    A -- "không" --> B{"Đóng gói container?"}
    B -- "không" --> C{"Batch job xếp hàng?"}
    C -- "có" --> BA["AWS Batch"]
    C -- "không" --> EC2["EC2 với Auto Scaling"]
    B -- "có" --> D{"Cần Kubernetes?"}
    D -- "có" --> EKS["EKS"]
    D -- "không" --> ECS["ECS"]
    EKS --> F{"Muốn quản node?"}
    ECS --> F
    F -- "không" --> FG["Fargate"]
    F -- "có" --> N["Capacity EC2"]
```

**Caveat:** Lambda còn bị loại khi cần GPU tùy ý, kết nối lâu dài, hoặc hơn 10.240 MB memory. Quy trình nhiều bước dài hơn thì ghép Step Functions hay durable functions.

## 4. Messaging

```mermaid
flowchart TD
    A{"Ứng dụng đang dùng JMS, AMQP, MQTT?"} -- "có, không muốn sửa" --> MQ["Amazon MQ"]
    A -- "không" --> B{"Cần đọc lại hoặc nhiều consumer đọc độc lập theo dòng?"}
    B -- "có" --> K["Kinesis Data Streams hoặc MSK"]
    B -- "không" --> C{"Một sự kiện tới nhiều đích?"}
    C -- "lọc theo nội dung, SaaS, sự kiện AWS" --> EB["EventBridge"]
    C -- "fanout đơn giản, lượng lớn" --> SNS["SNS kết hợp SQS"]
    C -- "không" --> D{"Cần thứ tự?"}
    D -- "có" --> F["SQS FIFO"]
    D -- "không" --> S["SQS Standard"]
```

**Caveat:** chỉ cần đổ dữ liệu vào S3, Redshift, OpenSearch mà không viết consumer thì chọn **Amazon Data Firehose**.

## 5. Load balancing và phân phối toàn cầu

```mermaid
flowchart TD
    A{"Cần gì?"} -- "cache nội dung HTTP ở edge" --> CF["CloudFront"]
    A -- "TCP hoặc UDP toàn cầu, IP tĩnh" --> GA["Global Accelerator"]
    A -- "chọn endpoint bằng DNS" --> R53["Route 53"]
    A -- "cân bằng tải trong Region" --> B{"Giao thức"}
    B -- "HTTP, HTTPS" --> ALB["ALB"]
    B -- "TCP, UDP, TLS" --> NLB["NLB"]
    B -- "appliance bảo mật" --> GW["Gateway Load Balancer"]
    A -- "công bố và quản lý API" --> API["API Gateway"]
```

**Caveat:** các lựa chọn này hay dùng chung, ví dụ Route 53 → CloudFront → ALB.

## 6. Kết nối mạng

```mermaid
flowchart TD
    A{"Nối cái gì?"} -- "on-premises với AWS" --> B{"Cần băng thông riêng, ổn định?"}
    B -- "có" --> DX["Direct Connect, thêm VPN nếu cần mã hóa IPsec"]
    B -- "không" --> VPN["Site-to-Site VPN"]
    A -- "người dùng từ xa" --> CV["Client VPN"]
    A -- "VPC với VPC" --> C{"Số lượng"}
    C -- "ít, nối 1-1" --> P["VPC peering"]
    C -- "nhiều, cần hub" --> T["Transit Gateway"]
    A -- "chỉ lộ một service" --> PL["PrivateLink"]
    A -- "tới S3 hoặc DynamoDB" --> GE["Gateway endpoint"]
```

**Caveat:** một đường Direct Connect đơn lẻ không phải HA. Direct Connect không tự mã hóa (một số cổng hỗ trợ MACsec).

## 7. Disaster recovery

```mermaid
flowchart TD
    A{"Phạm vi lỗi"} -- "instance hoặc AZ" --> HA["Thiết kế HA trong Region"]
    A -- "cả Region" --> B{"RTO và RPO chấp nhận được"}
    B -- "hàng giờ" --> BR["Backup and restore"]
    B -- "hàng chục phút" --> PL["Pilot light"]
    B -- "vài phút" --> WS["Warm standby"]
    B -- "gần bằng 0" --> AA["Multi-site active/active"]
```

| Chiến lược | Đang chạy sẵn ở Region DR | Chi phí |
|---|---|---|
| Backup and restore | Chỉ bản sao dữ liệu | Thấp nhất |
| Pilot light | Dữ liệu được replicate, compute tắt | Thấp |
| Warm standby | Bản thu nhỏ đang phục vụ được | Trung bình |
| Active/active | Đủ capacity, nhận traffic | Cao nhất |

**Caveat:** mốc thời gian chỉ là khoảng tham khảo. Đề đưa ra RTO, RPO thì chọn phương án rẻ nhất đạt được.

## 8. Secret, key và credential

```mermaid
flowchart TD
    A{"Lưu cái gì?"} -- "khóa mã hóa" --> B{"Bắt buộc HSM riêng?"}
    B -- "có" --> HSM["CloudHSM"]
    B -- "không" --> KMS["AWS KMS"]
    A -- "mật khẩu, token cần rotation" --> SM["Secrets Manager"]
    A -- "tham số cấu hình" --> PS["Parameter Store"]
    A -- "quyền cho workload" --> ROLE["IAM role, không lưu key"]
    A -- "certificate TLS" --> ACM["ACM"]
```

**Caveat:** tốt hơn lưu mật khẩu database là không cần mật khẩu: IAM database authentication khi phù hợp.

## 9. Pricing compute

```mermaid
flowchart TD
    A{"Chịu được bị thu hồi?"} -- "có" --> SP["Spot"]
    A -- "không" --> B{"Tải ổn định 1 đến 3 năm?"}
    B -- "không" --> OD["On-Demand"]
    B -- "có" --> C{"Cần linh hoạt family, Region, Fargate, Lambda?"}
    C -- "có" --> CSP["Compute Savings Plans"]
    C -- "không" --> ESP["EC2 Instance Savings Plans hoặc Reserved Instances"]
```

**Caveat:** cần giữ chỗ capacity thì dùng On-Demand Capacity Reservation hoặc zonal RI. Savings Plans không giữ capacity. Database có Database Savings Plans và Reserved Instances riêng.

## 10. Ví dụ đi hết một cây

Đề: "Job chuyển mã video, mỗi file chạy 2 đến 3 giờ, chạy lại được từ checkpoint, cần rẻ nhất."

1. Quá 30 phút: loại Lambda function.
2. Hàng đợi job: AWS Batch.
3. Chịu được gián đoạn nhờ checkpoint: compute environment dùng **Spot**.

```bash
# Ví dụ minh họa: gửi một job vào queue đã tạo sẵn (tên giả)
aws batch submit-job \
  --job-name transcode-demo \
  --job-queue spot-queue \
  --job-definition transcode:1 \
  --retry-strategy attempts=3
```

## 11. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Đi theo cây mà bỏ ràng buộc "không sửa code" | Kiểm ràng buộc trước khi vào cây |
| Chọn FIFO vì "an toàn hơn" | Chỉ chọn khi cần thứ tự hoặc khử trùng |
| Chọn active/active cho RTO 1 giờ | Chọn phương án rẻ hơn đạt yêu cầu |
| Dùng Savings Plans để giữ capacity | Dùng Capacity Reservation |

## Key takeaways

- Câu hỏi đầu tiên của cây nên chia không gian phương án nhiều nhất.
- Một kiến trúc thật thường đi qua nhiều cây.

## Checklist tự ôn

- [ ] Tôi vẽ lại được cây storage, database, compute, messaging.
- [ ] Tôi nhớ caveat của từng cây.

## 12. Câu hỏi phỏng vấn

> [!question]- Khi nào không dùng Lambda dù workload theo sự kiện?
> Khi job dài hơn giới hạn, cần phần cứng đặc thù, tải cao đều khiến chi phí lớn hơn container, hoặc downstream không chịu được mức concurrency (cần giới hạn hoặc đệm).

> [!question]- Chọn SQS hay Kinesis cho đơn hàng?
> Nếu mỗi đơn chỉ cần một worker xử lý: SQS. Nếu nhiều hệ thống cần đọc độc lập và phát lại: Kinesis hoặc MSK.

## Tham khảo

- [AWS Decision Guides](https://aws.amazon.com/getting-started/decision-guides/)
- [Disaster recovery trên AWS](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html)

## Xem tiếp / Liên kết liên quan

- [Comparison guides](../04-comparison-guides/README.md)
- [Cheatsheet kiến trúc](../07-cheatsheets/02-architecture-cheatsheet.md)

---

← [Exam traps](./02-exam-traps.md) · [Ôn phút cuối](./04-last-minute-revision.md) →
