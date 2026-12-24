---
title: "Chi phí AWS: tiền đi đâu và cam kết thế nào cho khỏi lỗ"
status: done
---

# Chi phí AWS: tiền đi đâu và cam kết thế nào cho khỏi lỗ

> [!summary]
> AWS tính tiền theo bốn thứ: thời gian tồn tại, dung lượng lưu, số request, và dữ liệu di chuyển. Hai thứ đầu dễ đoán, hai thứ sau mới gây bất ngờ. Giảm chi phí có thứ tự: tắt cái không dùng, chỉnh cái quá to, rồi mới mua cam kết cho phần còn lại.

## Mục lục

- [Bạn trả tiền cho cái gì](#bạn-trả-tiền-cho-cái-gì)
- [Data transfer](#data-transfer)
- [Mô hình mua compute](#mô-hình-mua-compute)
- [Công cụ](#công-cụ)
- [Free Tier](#free-tier)
- [Dọn lab](#dọn-lab)
- [Một lần giảm hoá đơn](#một-lần-giảm-hoá-đơn)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Bạn trả tiền cho cái gì

| Nhóm | Ví dụ đơn vị tính |
|---|---|
| Compute | Giây hoặc giờ instance, GB-giây của Lambda, vCPU-giây của Fargate |
| Storage | GB-tháng, IOPS và throughput provisioned |
| Request | Số PUT/GET S3, số request API Gateway, message SQS |
| Data transfer | GB ra Internet, GB giữa AZ, giữa Region, GB xử lý qua NAT Gateway |
| Thời gian tồn tại | NAT Gateway, load balancer, public IPv4, EKS control plane tính theo giờ kể cả khi rảnh |

"Trả theo dùng" không hoàn toàn đúng với nhiều dịch vụ. Load balancer, NAT Gateway, RDS, EKS tính theo giờ **tồn tại**, không cần có traffic. Một môi trường test bị quên với ba NAT Gateway, một ALB, một RDS nhỏ dễ tốn 150 tới 200 USD mỗi tháng mà không phục vụ ai.

## Data transfer

| Đường đi | Tính phí |
|---|---|
| Internet vào AWS | Miễn phí |
| AWS ra Internet | Tính theo GB (có hạn mức miễn phí 100 GB mỗi tháng gộp toàn account) |
| Cùng AZ, dùng private IP | Miễn phí |
| Khác AZ trong Region | Tính phí mỗi chiều |
| Khác Region | Tính phí |
| AWS origin (S3, ALB) tới CloudFront | Miễn phí phần origin fetch |
| Tới S3 hoặc DynamoDB qua **Gateway Endpoint** | Không phí endpoint |

Mấy con số thường gặp ở us-east-1 (các Region khác có thể cao hơn): ra Internet khoảng 0,09 USD mỗi GB, giữa hai AZ 0,01 USD mỗi GB *mỗi chiều*, xử lý qua NAT Gateway 0,045 USD mỗi GB. Nhìn riêng thì nhỏ, nhưng chúng cộng dồn theo đường đi.

Ví dụ service ở private subnet đọc 50 TB từ S3 mỗi tháng:

```text
qua NAT Gateway      50.000 GB × 0,045 = 2.250 USD/tháng
qua gateway endpoint                     = 0 USD
```

Sửa bằng một dòng trong route table. Nếu NAT Gateway nằm ở AZ khác thì còn thêm phí liên AZ. Hai ca tương tự: Kafka hoặc microservice gọi nhau dày đặc giữa các AZ, và kéo image container lớn qua NAT mỗi lần scale.

## Mô hình mua compute

| Mô hình | Giảm so với On-Demand | Cam kết | Linh hoạt | Hợp với |
|---|---|---|---|---|
| On-Demand | 0 | Không | Cao nhất | Tải lạ, ngắn hạn |
| **Compute Savings Plans** | Tới 66% | USD/giờ, 1 hoặc 3 năm | Đổi family, size, Region, OS, áp cả Fargate và Lambda | Tải ổn định nhưng kiến trúc còn thay đổi |
| **EC2 Instance Savings Plans** | Tới 72% | USD/giờ, 1 hoặc 3 năm | Cố định family trong một Region | Đã chắc family |
| Standard Reserved Instance | Tới 72% | 1 hoặc 3 năm | Ít, bán lại được trên RI Marketplace | Tải rất ổn định |
| Convertible Reserved Instance | Tới 66% | 1 hoặc 3 năm | Đổi được family, OS | Cần đổi cấu hình |
| **Spot** | Tới 90% | Không | Bị thu hồi, báo trước 2 phút | Batch, stateless, CI, chịu lỗi |

```mermaid
flowchart TD
    A{"Workload chịu được<br/>bị ngắt?"} -->|Có| S["Spot, đa dạng nhiều instance type"]
    A -->|Không| B{"Chạy đều trong<br/>1 đến 3 năm?"}
    B -->|Không| O["On-Demand hoặc serverless"]
    B -->|Có| C{"Còn đổi family, Region,<br/>chuyển sang Fargate, Lambda?"}
    C -->|Có| CSP["Compute Savings Plans"]
    C -->|Không| ESP["EC2 Instance Savings Plans"]
```

### Cam kết bao nhiêu

Savings Plans cam kết **số USD mỗi giờ**, tính theo giá đã giảm, và phải trả *mỗi giờ* dù có dùng hay không. Phần không dùng trong giờ đó mất, không cộng dồn sang giờ sau.

Giả sử giá minh hoạ: On-Demand 0,10 USD/giờ, giá cam kết 0,06 USD/giờ (trả cả khi không chạy).

```js
const onDemand = 0.10, committed = 0.06, hours = 730;
const breakEven = committed / onDemand;
console.log(breakEven); // 0.6
console.log((0.10 * hours * 0.4).toFixed(2), (committed * hours).toFixed(2)); // 29.20 43.80
```

Máy chỉ chạy dưới 60% thời gian thì cam kết lỗ. Dev chạy giờ hành chính nên **tắt theo lịch** thay vì mua cam kết.

Vì vậy mua theo mức **đáy** của biểu đồ sử dụng, không theo trung bình. Tải dao động từ 10 tới 40 máy thì cam kết khoảng 10, phần trên chạy on-demand hoặc Spot. Mua làm nhiều đợt nhỏ cách nhau vài tháng thì dễ điều chỉnh hơn một lần cho ba năm.

Rightsize **trước** khi mua. Cam kết cho máy gấp đôi mức cần nghĩa là khoá chặt sự lãng phí trong một tới ba năm.

Đa số nên chọn Compute Savings Plans dù giảm ít hơn vài phần trăm so với EC2 Instance, vì nó vẫn áp dụng khi bạn chuyển sang Graviton, Fargate hoặc Lambda.

### Giảm giá không phải giữ chỗ

Savings Plans không đảm bảo có máy khi cần. Muốn chắc chắn có capacity ở một AZ thì dùng **On-Demand Capacity Reservation**, trả tiền cả khi không chạy máy, và Savings Plans vẫn áp giảm giá lên đó. Zonal Reserved Instance có cả hai.

RDS, ElastiCache, Redshift, OpenSearch và DynamoDB provisioned có cam kết riêng. Gần đây có thêm Database Savings Plans áp chung cho nhiều loại database, giảm tới 35%.

### Spot

Spot là công suất đang dư của AWS, bị lấy lại với cảnh báo 2 phút. Rủi ro giảm mạnh khi cho phép **nhiều loại máy ở nhiều AZ**, vì mỗi tổ hợp là một kho riêng và hiếm khi cạn cùng lúc. Hợp với CI, batch, worker đọc hàng đợi, một phần của tầng web stateless.

## Công cụ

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

Budgets chỉ báo, và số liệu trễ vài giờ tới một ngày. Một vòng lặp lỗi trong đêm có thể đốt nhiều tiền trước khi có email. Chốt chặn thật là quota thấp, trần concurrency và max của Auto Scaling.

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

## Free Tier

Từ 7/2025, account mới chọn **Free plan** hoặc **Paid plan**, nhận 100 USD credit và có thể kiếm thêm tới 100 USD. Free plan hết sau **6 tháng hoặc khi hết credit** và không dùng được một số dịch vụ tốn kém. Ngoài ra có hơn 30 dịch vụ **Always Free** theo hạn mức tháng. Tài liệu cũ nói "12 tháng free t2.micro" áp dụng cho account tạo trước mốc này.

Việc đầu tiên nên làm với account mới: tạo Budget có cảnh báo email.

## Dọn lab

| Tài nguyên | Vì sao vẫn tính tiền |
|---|---|
| NAT Gateway | Theo giờ, kể cả không có traffic |
| Load balancer | Theo giờ |
| EBS volume rời, snapshot | Theo GB |
| Public IPv4, Elastic IP | Theo giờ |
| RDS instance bị stop | Vẫn tính storage, và tự start lại sau 7 ngày |
| EKS cluster | Control plane theo giờ |
| CloudWatch Logs không đặt retention | Tích luỹ vô hạn |

## Một lần giảm hoá đơn

Hoá đơn 10.000 USD mỗi tháng, làm theo thứ tự công sức ít trước. Con số minh hoạ:

| Bước | Việc | Tiết kiệm |
|---|---|---|
| 1 | Xoá volume rời, snapshot cũ, môi trường bỏ quên | 600 |
| 2 | Gateway endpoint cho S3, đặt retention cho log | 900 |
| 3 | Tắt dev ngoài giờ (168 giờ còn 50 giờ mỗi tuần) | 700 |
| 4 | gp2 sang gp3, lifecycle cho S3 | 400 |
| 5 | Rightsize, chuyển Graviton | 1.200 |
| 6 | Savings Plans cho phần đáy còn lại | 1.100 |

Còn khoảng 5.100 USD. Làm bước 6 trước thì vẫn tiết kiệm được, nhưng mắc kẹt với mức cam kết quá cao sau khi làm xong bước 5.

Con số nên theo dõi là **chi phí trên một đơn vị nghiệp vụ**, như mỗi đơn hàng hay mỗi nghìn người dùng. Tổng hoá đơn tăng khi công ty lớn lên là bình thường, chi phí mỗi đơn hàng tăng thì không.

## Câu hỏi phỏng vấn

> [!question]- Savings Plans khác Reserved Instance?
> Savings Plans cam kết số tiền mỗi giờ và tự áp vào mức dùng phù hợp. RI gắn với thuộc tính máy. Zonal RI giữ chỗ, Savings Plans thì không.

> [!question]- Hoá đơn NAT Gateway rất cao, xử lý thế nào?
> Dùng flow logs xem đích đến là gì. Phần lớn thường là S3, DynamoDB, ECR. Gateway endpoint cho S3 và DynamoDB miễn phí, interface endpoint cho phần còn lại khi lưu lượng đủ lớn. Kiểm tra mỗi AZ có dùng đúng NAT của mình không.

> [!question]- Stop EC2 thì còn trả tiền gì?
> EBS, snapshot, Elastic IP. RDS bị stop vẫn tính storage và tự bật lại sau 7 ngày.

> [!question]- Mua cam kết bao nhiêu là đúng?
> Theo mức sử dụng thấp nhất, sau khi đã rightsize, chia làm nhiều đợt. Theo dõi hai chỉ số: utilization (dùng hết cam kết chưa) và coverage (bao nhiêu phần tải được giảm giá).

## Tham khảo

- [Savings Plans types](https://docs.aws.amazon.com/savingsplans/latest/userguide/plan-types.html)
- [AWS Free Tier](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier.html)
- [EC2 On-Demand pricing (gồm data transfer)](https://aws.amazon.com/ec2/pricing/on-demand/)
- [Cost Management User Guide](https://docs.aws.amazon.com/cost-management/latest/userguide/what-is-costmanagement.html)
- [Cost Optimization pattern](../03-architecture-patterns/05-cost-optimization.md)

---

[← Networking cơ bản](./03-networking-basics.md) | [Well-Architected →](./05-well-architected-framework.md)
- [Overview of data transfer costs for common architectures](https://aws.amazon.com/blogs/architecture/overview-of-data-transfer-costs-for-common-architectures/)

---

[← Networking cơ bản](./03-networking-basics.md) | [Well-Architected →](./05-well-architected-framework.md)
