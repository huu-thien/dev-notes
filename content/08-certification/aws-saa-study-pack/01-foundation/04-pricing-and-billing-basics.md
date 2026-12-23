---
title: "Pricing và billing: mô hình mua và công cụ kiểm soát chi phí"
status: done
---

# Pricing và billing: mô hình mua và công cụ kiểm soát chi phí

> [!summary] Tóm tắt 30 giây
> - Trả theo dùng. Tiền chủ yếu đến từ **compute, storage, data transfer out, và request**.
> - **On-Demand** linh hoạt, **Savings Plans / Reserved** rẻ hơn đổi lấy cam kết, **Spot** rẻ nhất đổi lấy rủi ro bị thu hồi.
> - **Cost Explorer** để nhìn lại và dự báo, **Budgets** để cảnh báo, **Cost Anomaly Detection** để bắt bất thường.
> - Data transfer vào AWS thường miễn phí, **ra Internet và qua AZ, Region thì tính tiền**.

## Mục lục

- [1. Bạn trả tiền cho cái gì](#1-bạn-trả-tiền-cho-cái-gì)
- [2. Data transfer](#2-data-transfer)
- [3. Mô hình mua compute](#3-mô-hình-mua-compute)
- [4. Công cụ chi phí](#4-công-cụ-chi-phí)
- [5. Free Tier hiện tại](#5-free-tier-hiện-tại)
- [6. Ví dụ: chặn chi phí bất ngờ](#6-ví-dụ-chặn-chi-phí-bất-ngờ)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Bạn trả tiền cho cái gì

| Nhóm | Ví dụ đơn vị tính |
|---|---|
| Compute | Giây hoặc giờ instance, GB-giây của Lambda, vCPU-giây của Fargate |
| Storage | GB-tháng, IOPS và throughput provisioned |
| Request | Số PUT/GET S3, số request API Gateway, message SQS |
| Data transfer | GB ra Internet, GB giữa AZ, giữa Region, GB xử lý qua NAT Gateway |
| Thời gian tồn tại | NAT Gateway, load balancer, public IPv4, EKS control plane tính theo giờ kể cả khi rảnh |

## 2. Data transfer

| Đường đi | Tính phí |
|---|---|
| Internet vào AWS | Miễn phí |
| AWS ra Internet | Tính theo GB (có hạn mức miễn phí 100 GB mỗi tháng gộp toàn account) |
| Cùng AZ, dùng private IP | Miễn phí |
| Khác AZ trong Region | Tính phí mỗi chiều |
| Khác Region | Tính phí |
| AWS origin (S3, ALB) tới CloudFront | Miễn phí phần origin fetch |
| Tới S3 hoặc DynamoDB qua **Gateway Endpoint** | Không phí endpoint |

> [!tip]
> Câu "private subnet đọc S3 rất nhiều, hoá đơn NAT Gateway cao" có đáp án là **S3 Gateway Endpoint**.

Lưu ý: nhiều dịch vụ managed (ví dụ replication của RDS Multi-AZ, ghi của S3 qua nhiều AZ) không tính riêng phí cross-AZ nội bộ.

## 3. Mô hình mua compute

| Mô hình | Giảm so với On-Demand | Cam kết | Linh hoạt | Hợp với |
|---|---|---|---|---|
| On-Demand | 0 | Không | Cao nhất | Tải lạ, ngắn hạn |
| **Compute Savings Plans** | Tới 66% | USD/giờ, 1 hoặc 3 năm | Đổi family, size, Region, OS, áp cả Fargate và Lambda | Tải ổn định nhưng kiến trúc còn thay đổi |
| **EC2 Instance Savings Plans** | Tới 72% | USD/giờ, 1 hoặc 3 năm | Cố định family trong một Region | Đã chắc family |
| Standard Reserved Instance | Tới 72% | 1 hoặc 3 năm | Ít, bán lại được trên RI Marketplace | Tải rất ổn định |
| Convertible Reserved Instance | Tới 66% | 1 hoặc 3 năm | Đổi được family, OS | Cần đổi cấu hình |
| **Spot** | Tới 90% | Không | Bị thu hồi, báo trước 2 phút | Batch, stateless, CI, chịu lỗi |

Các loại Savings Plans khác: **Database Savings Plans** (tới 35% cho Aurora, RDS, DynamoDB, ElastiCache, DocumentDB, Neptune, Keyspaces, Timestream, DMS, OpenSearch) và **SageMaker AI Savings Plans** (tới 64%).

Savings Plans là **giảm giá**, không **giữ chỗ**. Muốn đảm bảo có capacity dùng **On-Demand Capacity Reservation** (trả tiền dù không chạy, kết hợp được Savings Plans) hoặc zonal Reserved Instance.

RDS, ElastiCache, Redshift, OpenSearch cũng có reserved riêng. DynamoDB có reserved capacity cho chế độ provisioned.

### 3.1 Chọn thế nào

```mermaid
flowchart TD
    A{"Workload chịu được<br/>bị ngắt?"} -->|Có| S["Spot, đa dạng nhiều instance type"]
    A -->|Không| B{"Chạy đều trong<br/>1 đến 3 năm?"}
    B -->|Không| O["On-Demand hoặc serverless"]
    B -->|Có| C{"Còn đổi family, Region,<br/>chuyển sang Fargate, Lambda?"}
    C -->|Có| CSP["Compute Savings Plans"]
    C -->|Không| ESP["EC2 Instance Savings Plans"]
```

Thực tế thường **pha trộn**: phần tải nền mua cam kết, đỉnh dùng On-Demand, việc nền dùng Spot.

### 3.2 Ví dụ tính điểm hoà vốn

Giả sử giá minh hoạ: On-Demand 0,10 USD/giờ, giá cam kết 0,06 USD/giờ (trả cả khi không chạy).

```js
const onDemand = 0.10, committed = 0.06, hours = 730;
const breakEven = committed / onDemand;
console.log(breakEven); // 0.6
console.log((0.10 * hours * 0.4).toFixed(2), (committed * hours).toFixed(2)); // 29.20 43.80
```

Máy chỉ chạy dưới 60% thời gian thì cam kết lỗ. Dev chạy giờ hành chính nên **tắt theo lịch** thay vì mua cam kết.

## 4. Công cụ chi phí

| Công cụ | Trả lời câu hỏi |
|---|---|
| **AWS Pricing Calculator** | Kiến trúc dự kiến tốn bao nhiêu? |
| **Cost Explorer** | Đã tốn vào đâu, xu hướng, dự báo, gợi ý mua Savings Plans |
| **AWS Budgets** | Cảnh báo khi chi phí thực tế hoặc dự báo vượt ngưỡng, có **budget actions** (ví dụ gắn policy chặn) |
| **Cost Anomaly Detection** | Chi tiêu tăng bất thường so với mẫu |
| **Cost and Usage Report** (nay xuất qua **Data Exports**, CUR 2.0) | Dữ liệu chi tiết nhất, đổ vào S3 để query Athena |
| **Cost allocation tags** | Chia chi phí theo team, môi trường (tag phải **activate** trong Billing) |
| **Compute Optimizer** | Instance, EBS, Lambda, ECS đang thừa hay thiếu |
| **Trusted Advisor** | Tài nguyên rảnh (đầy đủ kiểm tra cần gói Support trả phí) |

**AWS Organizations consolidated billing**: một hoá đơn, gộp mức dùng để hưởng bậc giá, chia sẻ RI và Savings Plans giữa account.

## 5. Free Tier hiện tại

Từ 7/2025, account mới chọn **Free plan** hoặc **Paid plan**, nhận 100 USD credit và có thể kiếm thêm tới 100 USD. Free plan hết sau **6 tháng hoặc khi hết credit** và không dùng được một số dịch vụ tốn kém. Ngoài ra có hơn 30 dịch vụ **Always Free** theo hạn mức tháng. Tài liệu cũ nói "12 tháng free t2.micro" áp dụng cho account tạo trước mốc này.

Việc đầu tiên nên làm với account mới: tạo Budget có cảnh báo email.

## 6. Ví dụ: chặn chi phí bất ngờ

Tạo budget 50 USD mỗi tháng, gửi mail khi **dự báo** vượt 80%:

```json
{
  "BudgetName": "monthly-50",
  "BudgetLimit": { "Amount": "50", "Unit": "USD" },
  "TimeUnit": "MONTHLY",
  "BudgetType": "COST"
}
```

```json
[{
  "Notification": {
    "NotificationType": "FORECASTED",
    "ComparisonOperator": "GREATER_THAN",
    "Threshold": 80
  },
  "Subscribers": [{ "SubscriptionType": "EMAIL", "Address": "ops@example.com" }]
}]
```

```bash
aws budgets create-budget --account-id 111122223333 \
  --budget file://budget.json \
  --notifications-with-subscribers file://notify.json
```

Những khoản hay bị quên khi dọn lab:

| Tài nguyên | Vì sao vẫn tính tiền |
|---|---|
| NAT Gateway | Theo giờ, kể cả không có traffic |
| Load balancer | Theo giờ |
| EBS volume rời, snapshot | Theo GB |
| Public IPv4, Elastic IP | Theo giờ |
| RDS instance bị stop | Vẫn tính storage, và tự start lại sau 7 ngày |
| EKS cluster | Control plane theo giờ |
| CloudWatch Logs không đặt retention | Tích luỹ vô hạn |

## 7. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Spot cho database production | Spot chỉ cho phần chịu ngắt được |
| Budgets tự chặn chi tiêu | Mặc định chỉ cảnh báo, muốn hành động phải cấu hình budget action |
| Cost Explorer để cảnh báo ngưỡng | Đó là Budgets |
| Stop EC2 là hết phí | EBS và Elastic IP vẫn tính |
| Mua Savings Plans trước khi rightsizing | Rightsize trước rồi mới cam kết |

## 8. Câu hỏi phỏng vấn

> [!question]- Savings Plans khác Reserved Instance?
> Savings Plans cam kết **số tiền mỗi giờ**, tự áp dụng cho mức dùng phù hợp. RI gắn với thuộc tính instance. Compute Savings Plans linh hoạt nhất.

> [!question]- Cái nào đảm bảo capacity?
> On-Demand Capacity Reservation và zonal RI. Regional RI và Savings Plans thì không.

> [!question]- Giảm hoá đơn một hệ thống đang chạy, bắt đầu từ đâu?
> Đo bằng Cost Explorer theo service và tag, xoá tài nguyên mồ côi (EBS, snapshot, EIP), rightsize bằng Compute Optimizer, tắt môi trường dev ngoài giờ, lifecycle cho S3, rồi mới mua cam kết.

> [!question]- Vì sao tách nhiều AZ làm tăng chi phí?
> Traffic chéo AZ tính phí, cùng tài nguyên dự phòng phải trả. Trade-off với availability.

## Tham khảo

- [Savings Plans types](https://docs.aws.amazon.com/savingsplans/latest/userguide/plan-types.html)
- [AWS Free Tier](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier.html)
- [EC2 On-Demand pricing (gồm data transfer)](https://aws.amazon.com/ec2/pricing/on-demand/)
- [Cost Management User Guide](https://docs.aws.amazon.com/cost-management/latest/userguide/what-is-costmanagement.html)
- [Cost Optimization pattern](../03-architecture-patterns/05-cost-optimization.md)

---

[← Networking cơ bản](./03-networking-basics.md) | [Well-Architected →](./05-well-architected-framework.md)
