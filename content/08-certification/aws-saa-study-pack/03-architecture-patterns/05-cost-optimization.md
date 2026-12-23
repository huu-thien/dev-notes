---
title: "Cost Optimization"
status: done
---

# Cost Optimization

> [!summary] Tóm tắt 30 giây
> - `MOST cost-effective` = **đạt đủ yêu cầu** rồi mới chọn rẻ nhất, không phải rẻ tuyệt đối.
> - Bốn đòn bẩy: **tắt và thu nhỏ** thứ thừa, **đổi mô hình mua** (Savings Plans, Reserved, Spot), **đổi lớp lưu trữ**, **cắt chi phí mạng** (NAT, liên AZ, internet).
> - Spot giảm tới 90% nhưng bị thu hồi với báo trước 2 phút.
> - Savings Plans là cam kết **tiền mỗi giờ**, không giữ chỗ capacity.

## Mục lục

- [Mục tiêu học](#mục-tiêu-học)
- [Practical understanding](#practical-understanding)
- [Trade-offs](#trade-offs)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Exam focus](#exam-focus)
- [Common traps](#common-traps)
- [Mini scenario](#mini-scenario)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Key takeaways](#key-takeaways)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)
- [Xem tiếp / Liên kết liên quan](#xem-tiếp--liên-kết-liên-quan)

## Mục tiêu học

- Chọn mô hình mua theo đặc điểm tải.
- Chọn S3 storage class và viết lifecycle đúng ràng buộc.
- Nhận ra chi phí mạng và tài nguyên nhàn rỗi.
- Biết công cụ nào trả lời câu hỏi chi phí nào.

## Practical understanding

### Thứ tự làm

```mermaid
flowchart LR
    A["Nhìn thấy chi phí: tag, Cost Explorer"] --> B["Bỏ thứ không dùng"]
    B --> C["Right-size"]
    C --> D["Scale theo nhu cầu, tắt ngoài giờ"]
    D --> E["Cam kết mua phần ổn định"]
    E --> F["Theo dõi: Budgets, Anomaly Detection"]
    F --> A
```

Right-size **trước** khi cam kết. Cam kết trên tài nguyên thừa là khóa luôn lãng phí.

### Mô hình mua compute

| Lựa chọn | Giảm so với On-Demand | Cam kết | Ghi chú |
|---|---|---|---|
| On-Demand | 0 | Không | Tải ngắn, khó đoán |
| Compute Savings Plans | Tới 66% | $/giờ, 1 hoặc 3 năm | EC2 mọi family, Region, cùng Fargate và Lambda |
| EC2 Instance Savings Plans | Tới 72% | $/giờ, 1 hoặc 3 năm | Một family ở một Region |
| Reserved Instances | Tới khoảng 72% | 1 hoặc 3 năm | Standard và Convertible, cũng có cho RDS, ElastiCache, OpenSearch, Redshift |
| Database Savings Plans | Tới 35% | $/giờ, 1 năm | Aurora, RDS và một số database khác |
| SageMaker AI Savings Plans | Tới 64% | $/giờ, 1 hoặc 3 năm | Workload ML |
| Spot | Tới 90% | Không | Có thể bị thu hồi |
| Dedicated Host | Theo giá host | Tùy | License theo socket, core, hoặc yêu cầu phần cứng riêng |

Giữ chỗ capacity là chuyện khác với giảm giá:

- **Zonal Reserved Instance** giảm giá và giữ chỗ trong một AZ. **Regional RI** chỉ giảm giá.
- **Savings Plans không giữ chỗ**. Cần bảo đảm có máy thì dùng **On-Demand Capacity Reservation**, có thể kết hợp Savings Plans để giảm giá.

Ví dụ phối hợp: web cần ít nhất 4 instance cả ngày, đỉnh 12, batch ban đêm chạy lại được.

| Phần tải | Cách mua |
|---|---|
| Nền 4 instance | Savings Plans |
| Đỉnh từ 4 tới 12 | On-Demand qua Auto Scaling |
| Batch ban đêm | Spot |

### Spot đúng cách

- Báo thu hồi trước **2 phút** (instance metadata, EventBridge). **Rebalance recommendation** có thể đến sớm hơn khi rủi ro tăng.
- Đa dạng hóa nhiều instance type và AZ, dùng chiến lược `price-capacity-optimized`.
- ASG mixed instances policy: đặt phần nền On-Demand, phần còn lại Spot.
- Công việc phải checkpoint hoặc làm lại được.

```yaml
MixedInstancesPolicy:
  InstancesDistribution:
    OnDemandBaseCapacity: 2
    OnDemandPercentageAboveBaseCapacity: 0
    SpotAllocationStrategy: price-capacity-optimized
  LaunchTemplate:
    LaunchTemplateSpecification:
      LaunchTemplateId: !Ref WorkerTemplate
      Version: !GetAtt WorkerTemplate.LatestVersionNumber
    Overrides:
      - InstanceType: m7i.large
      - InstanceType: m6i.large
      - InstanceType: m7a.large
```

### S3 storage class

| Class | Dùng khi | Lưu tối thiểu | Lấy dữ liệu |
|---|---|---|---|
| Standard | Truy cập thường | Không | Mili giây, không phí retrieval |
| Intelligent-Tiering | Không biết kiểu truy cập | Không | Mili giây (trừ archive tier tùy chọn), không phí retrieval |
| Standard-IA | Ít đọc, cần ngay | 30 ngày | Mili giây, có phí retrieval |
| One Zone-IA | Ít đọc, tạo lại được | 30 ngày | Như trên, chỉ một AZ |
| Glacier Instant Retrieval | Đọc khoảng mỗi quý | 90 ngày | Mili giây, phí retrieval cao hơn |
| Glacier Flexible Retrieval | Lưu trữ, chờ được | 90 ngày | Phải restore, phút tới giờ |
| Glacier Deep Archive | Gần như không đọc | 180 ngày | Phải restore, hàng giờ |

Chi tiết hay bị bỏ qua:

- Standard-IA, One Zone-IA, Glacier IR tính tối thiểu **128 KB** mỗi object.
- Lifecycle mặc định **không chuyển** object dưới 128 KB.
- Glacier Flexible và Deep Archive tính thêm khoảng 40 KB metadata mỗi object. Hàng triệu file nhỏ nên gộp lại trước khi archive.
- Intelligent-Tiering có phí giám sát mỗi object; object dưới 128 KB luôn ở tier truy cập thường.
- Xóa trước hạn tối thiểu vẫn trả đủ phần còn lại.

```json
{
  "Rules": [
    {
      "ID": "logs",
      "Status": "Enabled",
      "Filter": { "Prefix": "logs/" },
      "Transitions": [
        { "Days": 30, "StorageClass": "STANDARD_IA" },
        { "Days": 90, "StorageClass": "GLACIER" },
        { "Days": 365, "StorageClass": "DEEP_ARCHIVE" }
      ],
      "Expiration": { "Days": 1825 },
      "NoncurrentVersionExpiration": { "NoncurrentDays": 30 },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 7 }
    }
  ]
}
```

Hai dòng cuối dọn thứ âm thầm tốn tiền: version cũ và multipart upload dở dang.

### EBS và snapshot

- Chuyển gp2 sang **gp3** thường rẻ hơn, đổi được khi đang chạy.
- Volume không gắn vào đâu và snapshot cũ vẫn tính tiền. **Data Lifecycle Manager** hoặc AWS Backup quản vòng đời.
- EBS Snapshots Archive cho snapshot giữ lâu, hiếm khi khôi phục.
- Instance đã stop không tính compute, nhưng volume vẫn tính.

### Chi phí mạng

| Đường đi | Tính phí |
|---|---|
| Internet vào AWS | Thường miễn phí |
| AWS ra Internet | Tính theo GB |
| Giữa các AZ | Thường tính theo GB |
| Giữa các Region | Tính theo GB |
| Origin AWS tới CloudFront | Miễn phí chiều ra từ origin |
| Qua NAT gateway | Theo giờ và theo GB xử lý |
| Public IPv4 | 0,005 USD mỗi địa chỉ mỗi giờ |

Ví dụ: EC2 private đọc 1 TB mỗi tháng từ S3 cùng Region. Giả sử NAT gateway 0,045 USD/giờ và 0,045 USD/GB (giá ví dụ, khác theo Region):

- Qua NAT: phí xử lý `1024 × 0,045 ≈ 46 USD`, chưa kể phí giờ khoảng `730 × 0,045 ≈ 33 USD`.
- Qua **S3 gateway endpoint**: không phí endpoint, không phí xử lý NAT.

Gateway endpoint chỉ có cho **S3 và DynamoDB**. Service khác dùng interface endpoint (có phí giờ và theo GB).

### Serverless và managed

| Tải | Thường rẻ hơn |
|---|---|
| Thưa, ngắt quãng | Lambda, Fargate, Aurora Serverless v2, DynamoDB on-demand |
| Đều, cao, chạy 24/7 | Instance, provisioned capacity, kèm cam kết |

So tổng chi phí gồm cả công vận hành: tự cài database trên EC2 rẻ hơn tiền thuê máy nhưng phải tự vá, backup, failover.

### Công cụ

| Câu hỏi | Công cụ |
|---|---|
| Tiền đi đâu, xu hướng thế nào | Cost Explorer |
| Cảnh báo khi vượt ngân sách | AWS Budgets |
| Bất thường đột ngột | Cost Anomaly Detection |
| Dữ liệu chi tiết nhất | Data Exports (CUR 2.0), query bằng Athena |
| Right-size | Compute Optimizer |
| Tài nguyên nhàn rỗi, best practice | Trusted Advisor, Cost Optimization Hub |
| Chia chi phí theo team | Cost allocation tags, consolidated billing |

Tag phải được **kích hoạt** làm cost allocation tag thì mới xuất hiện trong báo cáo. Xem [pricing và billing](../01-foundation/04-pricing-and-billing-basics.md).

## Trade-offs

| Đòn bẩy | Được | Mất |
|---|---|---|
| Cam kết 3 năm | Giảm sâu | Kém linh hoạt |
| Spot | Rất rẻ | Bị thu hồi |
| One Zone | Rẻ | Mất AZ là mất dữ liệu |
| Lớp archive | Rẻ lưu | Đắt và chậm khi lấy |
| Một NAT cho mọi AZ | Ít phí giờ | Mất HA, phí liên AZ |

## Lỗi thường gặp

❌ Database production chạy trên Spot.
✅ RDS hoặc Aurora với Reserved hay Database Savings Plans.

❌ Chuyển hàng triệu file 4 KB sang Deep Archive.
✅ Gộp file trước, hoặc để nguyên.

❌ Đưa dữ liệu chỉ giữ 2 tuần vào Standard-IA.
✅ Giữ Standard rồi expire, vì IA tính tối thiểu 30 ngày.

❌ Môi trường dev chạy 24/7.
✅ Scheduled scaling về 0, Instance Scheduler, Aurora auto-pause. 40 giờ trên 168 giờ tiết kiệm khoảng 76% compute.

## Exam focus

### Must know for exam

- Spot cho batch, CI, tải chịu gián đoạn. Không cho tải phải chạy liên tục.
- Savings Plans, Reserved cho nền ổn định. Compute SP linh hoạt nhất.
- S3 lifecycle khi kiểu truy cập biết trước, Intelligent-Tiering khi không biết.
- Gateway endpoint cho S3, DynamoDB thay vì đi qua NAT.
- Budgets để cảnh báo, Cost Explorer để phân tích.

### Important

- Zonal RI hoặc Capacity Reservation khi cần giữ chỗ.
- Graviton, gp3, Auto Scaling là các cách giảm chi phí không cần cam kết.
- CloudFront có thể giảm chi phí egress.

### Nice to know

- Requester Pays cho S3.
- S3 Storage Lens.

> Cần verify lại theo AWS official docs mới nhất: mức giảm và giá thay đổi.

### Decision framework

1. Yêu cầu bắt buộc là gì? Loại đáp án không đạt.
2. Tải ổn định, đỉnh hay gián đoạn được?
3. Dữ liệu được đọc thế nào, giữ bao lâu, cần lấy lại nhanh không?
4. Traffic đi qua đâu?
5. Tổng chi phí gồm cả người vận hành chưa?

## Common traps

### Trap: rẻ nhất

Đáp án One Zone cho dữ liệu "must survive AZ failure" là sai dù rẻ.

### Trap: Savings Plans giữ chỗ

Không. Nó chỉ là giá.

### Trap: Glacier Instant Retrieval là archive chậm

Nó trả dữ liệu trong mili giây. Flexible và Deep Archive mới cần restore.

## Mini scenario

**Tình huống:** Job phân tích ban đêm 3 giờ, có checkpoint, chạy lại được.
**Đáp án đúng:** Spot, đa dạng instance type.
**Vì sao:** Chịu được gián đoạn.

**Tình huống:** Hồ sơ y tế đọc nhiều 30 ngày đầu, sau đó rất hiếm, giữ 7 năm, lấy lại trong 12 giờ là được.
**Đáp án đúng:** Lifecycle Standard 30 ngày rồi Glacier Deep Archive, expire sau 7 năm.
**Vì sao:** Deep Archive rẻ nhất và khôi phục chuẩn nằm trong thời hạn đó.

**Tình huống:** Hóa đơn NAT gateway rất cao, phần lớn là app ghi log vào S3.
**Đáp án đúng:** Thêm S3 gateway endpoint và route.
**Vì sao:** Bỏ phí xử lý NAT, traffic không rời mạng AWS.

## Câu hỏi phỏng vấn

> [!question]- Savings Plans khác Reserved Instances?
> Savings Plans cam kết số tiền mỗi giờ, linh hoạt hơn (Compute SP áp dụng cả Fargate, Lambda). RI cam kết cấu hình cụ thể; zonal RI còn giữ capacity.

> [!question]- Hóa đơn tăng đột ngột, bạn làm gì?
> Cost Explorer nhóm theo service, usage type, account, tag để tìm phần tăng; đối chiếu CloudTrail xem ai tạo gì; kiểm data transfer, NAT, log. Sau đó đặt Budgets và Anomaly Detection.

> [!question]- Khi nào serverless đắt hơn?
> Tải cao và đều liên tục: trả theo request và thời gian có thể vượt chi phí instance chạy đầy tải có cam kết.

> [!question]- Intelligent-Tiering có luôn tốt không?
> Không. Kiểu truy cập đã biết thì lifecycle rẻ hơn (không phí giám sát). Nhiều object rất nhỏ thì không được hưởng tiering.

## Key takeaways

- Đạt yêu cầu trước, rẻ sau.
- Right-size rồi mới cam kết.
- Phối hợp Savings Plans, On-Demand, Spot.
- Lifecycle có ràng buộc thời gian và kích thước.
- Chi phí mạng và tài nguyên mồ côi là chỗ rò hay gặp.

## Checklist tự ôn

- [ ] Tôi phân biệt được Compute SP, EC2 Instance SP, zonal RI, Capacity Reservation.
- [ ] Tôi nhớ thời hạn lưu tối thiểu của các storage class.
- [ ] Tôi giải thích được gateway endpoint tiết kiệm thế nào.
- [ ] Tôi biết Spot báo trước bao lâu.
- [ ] Tôi chọn được công cụ chi phí đúng câu hỏi.

## Tham khảo

- [Savings Plans types](https://docs.aws.amazon.com/savingsplans/latest/userguide/plan-types.html)
- [Database Savings Plans](https://aws.amazon.com/savingsplans/database-pricing)
- [EC2 Spot best practices](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/spot-best-practices.html)
- [S3 storage classes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html)
- [S3 Lifecycle transition constraints](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-transition-general-considerations.html)
- [Amazon VPC pricing](https://aws.amazon.com/vpc/pricing/)

## Xem tiếp / Liên kết liên quan

- **Bài trước:** [04-performance-efficiency.md](./04-performance-efficiency.md) · **Bài sau:** [06-security-architecture.md](./06-security-architecture.md)
- [EC2](../02-core-services/01-ec2.md)
- [S3](../02-core-services/03-s3.md)
- [Cheatsheet storage](../07-cheatsheets/04-storage-cheatsheet.md)
