---
title: "Cost Optimization: thiết kế để không trả tiền thừa"
status: done
---

# Cost Optimization: thiết kế để không trả tiền thừa

> [!summary]
> Tiền thừa trên AWS thường nằm ở bốn chỗ: thứ không ai dùng, thứ to hơn mức cần, dữ liệu đi đường vòng, và dữ liệu cũ nằm ở lớp lưu trữ đắt. Cam kết mua dài hạn là bước cuối. "Cost-effective" nghĩa là rẻ nhất trong các phương án **đạt yêu cầu**, nên phải chốt yêu cầu trước.

## Mục lục

- [Thứ tự làm](#thứ-tự-làm)
- [Mua compute](#mua-compute)
- [Dữ liệu nằm ở đâu](#dữ-liệu-nằm-ở-đâu)
- [Dữ liệu đi đường nào](#dữ-liệu-đi-đường-nào)
- [Serverless hay máy chạy sẵn](#serverless-hay-máy-chạy-sẵn)
- [Nhìn thấy chi phí](#nhìn-thấy-chi-phí)
- [Đừng tiết kiệm nhầm chỗ](#đừng-tiết-kiệm-nhầm-chỗ)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Thứ tự làm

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

Kiến trúc quyết định chi phí nhiều hơn chiết khấu. Giảm giá tốt nhất là 72%, còn bỏ được một luồng xử lý thừa là 100%.

## Mua compute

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

Cách tính mức cam kết và điểm hoà vốn: [bài pricing](../01-foundation/04-pricing-and-billing-basics.md).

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

Thử nghĩ một hàng đợi mã hoá video. Job 20 phút, Spot thu hồi thì job làm lại từ đầu. Nếu khoảng 5% số job bị ngắt thì tổng việc tăng chừng 3 tới 5%, còn giá giảm khoảng 70%. Vẫn lãi rất nhiều. Job 10 tiếng không checkpoint thì khác: gần xong mà bị ngắt là mất trắng, và phép tính có thể đảo chiều. Độ dài của đơn vị công việc quyết định Spot có đáng không.

## Dữ liệu nằm ở đâu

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

Làm thử phép tính với 10 triệu object, mỗi object 50 KB, tổng 500 GB. Chuyển từ Standard sang Glacier Flexible tiết kiệm khoảng 10 USD mỗi tháng tiền lưu. Nhưng phí chuyển khoảng 0,03 USD mỗi 1.000 object, tức **300 USD** một lần. Hai năm rưỡi mới hoà vốn. Với object nhỏ, gộp lại trước hoặc để yên. (Giá us-east-1, làm tròn.)

- Chuyển gp2 sang **gp3** thường rẻ hơn, đổi được khi đang chạy.
- Volume không gắn vào đâu và snapshot cũ vẫn tính tiền. **Data Lifecycle Manager** hoặc AWS Backup quản vòng đời.
- EBS Snapshots Archive cho snapshot giữ lâu, hiếm khi khôi phục.
- Instance đã stop không tính compute, nhưng volume vẫn tính.

## Dữ liệu đi đường nào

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

Hai lựa chọn thiết kế ảnh hưởng mạnh tới phí liên AZ: cho client đọc từ replica cùng AZ (Kafka, ElastiCache hỗ trợ), và để load balancer ưu tiên target cùng AZ khi mỗi AZ đủ máy. Nén dữ liệu trước khi gửi giảm cả tiền lẫn thời gian.

## Serverless hay máy chạy sẵn

| Tải | Thường rẻ hơn |
|---|---|
| Thưa, ngắt quãng | Lambda, Fargate, Aurora Serverless v2, DynamoDB on-demand |
| Đều, cao, chạy 24/7 | Instance, provisioned capacity, kèm cam kết |

So tổng chi phí gồm cả công vận hành: tự cài database trên EC2 rẻ hơn tiền thuê máy nhưng phải tự vá, backup, failover.

Tính điểm giao nhau bằng số. Một function 512 MB chạy 100 ms, giá us-east-1 x86 khoảng 0,0000167 USD mỗi GB-giây và 0,20 USD mỗi triệu request:

```text
mỗi triệu request: 1.000.000 × 0,1 giây × 0,5 GB × 0,0000167 + 0,20 ≈ 1,03 USD

1 triệu request/tháng      ≈     1 USD
100 triệu request/tháng    ≈   103 USD   (~38 request/giây)
2 tỉ request/tháng         ≈ 2.070 USD   (~760 request/giây)
```

Hai task Fargate 1 vCPU, 2 GB chạy cả tháng khoảng 72 USD. Ở 1 triệu request thì Lambda rẻ hơn rất xa. Ở hàng tỉ request thì vài task có thể gánh được với giá thấp hơn nhiều lần. Kết quả còn phụ thuộc mỗi task chịu được bao nhiêu request, nên phải đo.

## Nhìn thấy chi phí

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

Đội tạo ra chi phí phải là đội nhìn thấy nó. Bắt buộc tag `team` và `env` ngay trong IaC, gửi báo cáo theo đội hằng tuần. Kỹ sư thấy "function này tốn 1.400 USD tháng trước" sẽ tự sửa, còn tổng hoá đơn toàn công ty thì không ai thấy là việc của mình.

## Đừng tiết kiệm nhầm chỗ

| Đòn bẩy | Được | Mất |
|---|---|---|
| Cam kết 3 năm | Giảm sâu | Kém linh hoạt |
| Spot | Rất rẻ | Bị thu hồi |
| One Zone | Rẻ | Mất AZ là mất dữ liệu |
| Lớp archive | Rẻ lưu | Đắt và chậm khi lấy |
| Một NAT cho mọi AZ | Ít phí giờ | Mất HA, phí liên AZ |

Một NAT Gateway cho cả ba AZ tiết kiệm khoảng 65 USD mỗi tháng, và đổi lại mất một AZ là mất đường ra của cả hệ thống. Tắt Multi-AZ, bỏ backup sang Region khác, rút ngắn log retention xuống dưới mức điều tra được cũng cùng loại. Với dev thì hợp lý, với production thì cần người chịu trách nhiệm đồng ý bằng văn bản.

## Tình huống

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

## Tham khảo

- [Savings Plans types](https://docs.aws.amazon.com/savingsplans/latest/userguide/plan-types.html)
- [Database Savings Plans](https://aws.amazon.com/savingsplans/database-pricing)
- [EC2 Spot best practices](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/spot-best-practices.html)
- [S3 storage classes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html)
- [S3 Lifecycle transition constraints](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-transition-general-considerations.html)
- [Amazon VPC pricing](https://aws.amazon.com/vpc/pricing/)
