---
title: "Region, AZ và edge: khoảng cách quyết định thiết kế"
status: done
---

# Region, AZ và edge: khoảng cách quyết định thiết kế

> [!summary]
> Region, AZ, edge khác nhau ở một con số: thời gian đi về giữa chúng. Giữa các AZ khoảng một mili giây, nên có thể chờ nhau khi ghi. Giữa các Region hàng chục tới hàng trăm mili giây, nên không chờ được, và phải chấp nhận dữ liệu lệch nhau. Gần như mọi lựa chọn về HA và DR đi ra từ hai câu đó.

## Mục lục

- [Khoảng cách và tốc độ ánh sáng](#khoảng-cách-và-tốc-độ-ánh-sáng)
- [Region](#region)
- [Availability Zone](#availability-zone)
- [Control plane và data plane](#control-plane-và-data-plane)
- [Edge](#edge)
- [Đưa máy ra khỏi Region](#đưa-máy-ra-khỏi-region)
- [Chọn mức chịu lỗi](#chọn-mức-chịu-lỗi)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Khoảng cách và tốc độ ánh sáng

Ánh sáng trong cáp quang đi khoảng 200.000 km mỗi giây. Singapore tới Virginia hơn 15.000 km, nên một vòng đi về không thể dưới 150 ms, thực tế hơn 200 ms. Không dịch vụ nào của AWS vượt qua được giới hạn này.

| Quãng đường | Một vòng đi về (cỡ độ lớn) | Ghi đồng bộ có chấp nhận được không |
|---|---|---|
| Trong một AZ | dưới 1 ms | Có |
| Giữa các AZ | khoảng 1 tới 2 ms | Có. RDS Multi-AZ, Aurora, DynamoDB làm vậy |
| Singapore tới Tokyo | khoảng 70 ms | Chỉ khi thật cần |
| Singapore tới Virginia | trên 200 ms | Hầu như không |

AWS đặt các AZ cách nhau đủ xa để không cùng chịu một trận lụt hay mất điện, và đủ gần (trong vòng 100 km) để ghi đồng bộ được. Đó là thoả hiệp cố ý.

```mermaid
flowchart TB
    subgraph G["AWS Global Infrastructure"]
        subgraph R1["Region ap-southeast-1"]
            A1["AZ apse1-az1"]
            A2["AZ apse1-az2"]
            A3["AZ apse1-az3"]
        end
        subgraph R2["Region us-east-1"]
            B1["Nhiều AZ"]
        end
        E["Edge Location toàn cầu<br/>CloudFront, Route 53, Global Accelerator"]
    end
    U["Người dùng"] --> E
    E --> R1
    A1 <-->|"cáp quang riêng, độ trễ thấp"| A2
    A2 <--> A3
    R1 -.->|"replicate chủ động"| R2
```

## Region

Region là ranh giới cô lập cả về lỗi lẫn dữ liệu. Mỗi Region có bản riêng của từng dịch vụ, quota riêng, và dữ liệu không rời đi nếu bạn không cấu hình.

| Tiêu chí | Câu hỏi cần trả lời |
|---|---|
| Tuân thủ, data residency | Luật hoặc hợp đồng bắt dữ liệu nằm ở đâu? Đây là tiêu chí loại trừ, xét đầu tiên |
| Độ trễ | Người dùng chính ở đâu? |
| Dịch vụ sẵn có | Dịch vụ, instance type bạn cần đã có ở Region đó chưa? |
| Giá | Cùng một tài nguyên, giá khác nhau giữa các Region |

Với người dùng ở Việt Nam thường là Singapore. Giá giữa các Region chênh nhau đáng kể, và `us-east-1` thường rẻ và có tính năng mới sớm nhất. Nhưng đặt máy ở đó thì mỗi request thêm hơn 200 ms.

## Availability Zone

Mỗi AZ là một hoặc nhiều data center có điện, làm mát, mạng riêng. Khi AWS thay đổi hệ thống của chính họ, họ cũng triển khai lần lượt từng AZ, nên AZ còn cách ly cả lỗi phần mềm chứ không riêng thiên tai.

### Tên AZ không phải là địa điểm

`ap-southeast-1a` là **AZ name**, được AWS ánh xạ ngẫu nhiên theo từng account. Hai account cùng nói `-1a` có thể là hai AZ vật lý khác nhau. **AZ ID** (ví dụ `apse1-az1`) thì cố định. Khi chia sẻ subnet qua AWS RAM hoặc muốn đặt hai account cùng AZ để giảm phí truyền dữ liệu, hãy so **AZ ID**.

```bash
# Xem ánh xạ AZ name -> AZ ID trong account hiện tại
aws ec2 describe-availability-zones --region ap-southeast-1 \
  --query "AvailabilityZones[].[ZoneName,ZoneId]" --output table
```

### Dịch vụ nào tự trải nhiều AZ

| Dịch vụ | Mặc định | Bạn phải làm gì |
|---|---|---|
| S3 Standard, DynamoDB, SQS, Lambda | Đã trải nhiều AZ | Không cần gì |
| EC2 | Một instance nằm ở một AZ | Auto Scaling Group trải nhiều subnet, thêm load balancer |
| EBS | Volume nằm ở một AZ | Snapshot, replication ở tầng ứng dụng, hoặc [volume Multi-AZ](../02-core-services/02-ebs-efs-fsx.md) |
| RDS | Single-AZ | Bật Multi-AZ |
| NAT Gateway (zonal) | Một AZ | Mỗi AZ một NAT Gateway, hoặc dùng chế độ regional, xem [VPC](../02-core-services/06-vpc.md) |

Phân loại này đáng thuộc. Dịch vụ **zonal** (EC2, EBS, NAT Gateway thường) nằm ở một AZ, và bạn phải tự nhân đôi. Dịch vụ **regional** (S3, SQS, DynamoDB, Lambda) đã làm hộ. Hệ thống chỉ chịu được mất AZ khi *mọi* mắt xích đều chịu được: ba AZ cho app mà chung một NAT Gateway thì vẫn sập theo AZ đó.

Kiến trúc **static stability** vẫn chạy khi một AZ chết mà **không cần gọi API tạo thêm tài nguyên**. Ví dụ cần 4 instance để chịu tải, chạy 3 AZ thì đặt sẵn 2 instance mỗi AZ (tổng 6): mất một AZ vẫn còn 4. Trade-off: trả tiền cho phần dư, đổi lại không phụ thuộc vào việc launch thành công đúng lúc đang có sự cố.

### Lỗi nửa vời

Mất hẳn một AZ là trường hợp dễ. Khó hơn là AZ *chậm hoặc rớt gói*: health check vẫn qua nhưng một phần ba request lỗi. Do đó metric cần tách theo AZ, và **zonal shift** cho phép rút traffic khỏi một AZ bằng tay trong khi chưa hiểu nguyên nhân.

## Control plane và data plane

Đây là khái niệm ít người để ý mà quyết định kế hoạch DR có chạy không. **Data plane** là phần đang phục vụ: máy EC2 đang chạy, S3 trả object, Route 53 trả lời DNS. **Control plane** là API tạo và sửa: `RunInstances`, sửa record, tạo role. Control plane phức tạp hơn nên dễ hỏng hơn, và lúc có sự cố lớn thì ai cũng gọi nó cùng lúc.

Một số dịch vụ global đặt control plane ở đúng một Region: IAM và Route 53 public zone ở `us-east-1`. Khi Region đó có sự cố, role đang có vẫn dùng được, DNS vẫn trả lời, nhưng bạn không tạo hay sửa được gì. Kế hoạch DR chỉ nên cần tới data plane: máy đã có sẵn, health check tự chuyển, role đã tạo từ trước.

## Edge

| Thành phần | Làm gì |
|---|---|
| **Edge Location (PoP)** | Cache của CloudFront, máy chủ DNS của Route 53, điểm vào anycast của Global Accelerator |
| **Regional Edge Cache** | Lớp cache trung gian giữa PoP và origin, giữ object lâu hơn |
| **CloudFront Functions, Lambda@Edge** | Chạy logic nhỏ ở edge: rewrite URL, header, xác thực token |

Edge đông hơn Region rất nhiều, nên kết nối của người dùng đi quãng ngắn trên Internet rồi vào mạng riêng của AWS. Đó là chỗ cache và lọc request, không phải nơi đặt database. Chi tiết: [CloudFront](../02-core-services/12-cloudfront.md), [Route 53](../02-core-services/07-route53.md).

## Đưa máy ra khỏi Region

| Lựa chọn | Đặt ở đâu | Dùng khi | Từ khoá trong đề |
|---|---|---|---|
| **Local Zones** | Thành phố lớn, do AWS vận hành, gắn với một Region cha | Cần độ trễ mili giây một chữ số tới người dùng một đô thị, hoặc data residency | "close to users in a specific city" |
| **Wavelength** | Trong mạng 5G của nhà mạng | Ứng dụng di động cần độ trễ cực thấp qua 5G | "5G", "mobile edge" |
| **Outposts** | Phần cứng AWS đặt tại data center của bạn | Xử lý tại chỗ, độ trễ tới hệ thống on-premises, dữ liệu không được rời cơ sở | "on-premises", "same APIs on premises" |

Local Zone được dùng như một subnet thêm của VPC: phải opt-in, rồi tạo subnet trong đó. Không phải dịch vụ nào cũng có.

Cả ba vẫn phụ thuộc Region cha cho control plane. Outposts mất kết nối về Region thì máy đang chạy vẫn chạy, nhưng không tạo hay sửa được.

## Chọn mức chịu lỗi

| Khái niệm | Mục tiêu | Phạm vi điển hình |
|---|---|---|
| High Availability | Gián đoạn ngắn, tự phục hồi | Multi-AZ |
| Fault Tolerance | Không gián đoạn khi một thành phần hỏng | Dư công suất sẵn, nhiều AZ |
| Disaster Recovery | Khôi phục sau sự cố lớn, đo bằng RTO và RPO | Multi-Region hoặc backup sang Region khác |

| Kiểu | Cách hoạt động | RTO, RPO điển hình | Chi phí | Độ phức tạp |
|---|---|---|---|---|
| Multi-AZ active-active | ALB chia tải cho instance ở nhiều AZ | Gần 0 | Vừa | Thấp |
| Multi-AZ active-standby | RDS Multi-AZ, failover tự động | Một đến vài phút, RPO 0 | Vừa | Thấp |
| Multi-Region backup và restore | Copy backup sang Region khác | Giờ | Thấp | Thấp |
| Multi-Region pilot light | Dữ liệu replicate, compute tắt | Chục phút | Thấp đến vừa | Vừa |
| Multi-Region warm standby | Bản thu nhỏ luôn chạy | Phút | Cao | Vừa đến cao |
| Multi-Region active-active | Cả hai Region phục vụ | Gần 0 | Cao nhất | Cao: xung đột ghi |

```mermaid
flowchart LR
    U["Người dùng"] --> R53["Route 53<br/>failover hoặc latency routing"]
    R53 --> P["Region chính<br/>ALB, ASG, Aurora writer"]
    R53 -.->|"khi health check lỗi"| S["Region phụ<br/>ALB, ASG nhỏ, Aurora replica"]
    P -.->|"replicate bất đồng bộ"| S
```

Đi từ Multi-AZ lên Multi-Region không phải là "thêm một chút cho chắc". Bạn phải trả lời: dữ liệu lệch nhau thì ai đúng, ai quyết định chuyển, làm sao quay lại, và ai diễn tập mỗi quý. Hệ thống Multi-Region không diễn tập thường kém tin cậy hơn hệ thống một Region làm kỹ, vì có thêm nhiều thứ để hỏng.

> Ứng dụng web chạy ở một Region. Yêu cầu chịu được mất một data center, chi phí tối thiểu.

1. "Mất một data center" tương ứng mất một AZ, chưa phải mất Region.
2. Đáp án: ALB + Auto Scaling Group trên ít nhất 2 AZ, RDS Multi-AZ.
3. Loại "triển khai thêm ở Region thứ hai": đạt yêu cầu nhưng thừa và đắt.

> Cùng ứng dụng, thêm yêu cầu: khách hàng châu Âu phải có dữ liệu lưu trong EU, và độ trễ tải ảnh toàn cầu thấp.

- Data residency: đặt dữ liệu khách EU ở Region EU và **không** replicate ra ngoài.
- Độ trễ tải ảnh: S3 + CloudFront, không cần thêm Region compute.

Đọc tiếp: [High Availability](../03-architecture-patterns/01-high-availability.md), [Disaster Recovery](../03-architecture-patterns/07-disaster-recovery.md).

## Câu hỏi phỏng vấn

> [!question]- Vì sao replication giữa AZ đồng bộ còn giữa Region bất đồng bộ?
> Đồng bộ nghĩa là mỗi lần commit phải chờ một vòng mạng. Giữa AZ là khoảng một mili giây, giữa Region là hàng chục tới hàng trăm. Vì vậy giữa Region người ta chọn bất đồng bộ và chấp nhận có thể mất vài giây cuối.

> [!question]- `ap-southeast-1a` của hai account có cùng một chỗ không?
> Chưa chắc. Tên được ánh xạ riêng theo account, nên phải so AZ ID.

> [!question]- Chạy ba AZ có chắc sống khi mất một AZ không?
> Chỉ khi hai AZ còn lại đủ công suất sẵn, và không có mắt xích nào chỉ nằm ở AZ đã mất, như NAT Gateway, một node cache, hay một volume EBS.

> [!question]- Vì sao kế hoạch DR không nên có bước "tạo thêm máy"?
> Vì tạo máy cần control plane và cần còn capacity, hai thứ dễ thiếu nhất đúng lúc sự cố lớn. Phần tối thiểu phải có sẵn từ trước.

## Tham khảo

- [AWS Global Infrastructure](https://aws.amazon.com/about-aws/global-infrastructure/)
- [Regions and Availability Zones](https://docs.aws.amazon.com/global-infrastructure/latest/regions/aws-regions.html)
- [AZ IDs](https://docs.aws.amazon.com/ram/latest/userguide/working-with-az-ids.html)
- [AWS Fault Isolation Boundaries](https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/abstract-and-introduction.html)

---

[← Domain weight và trọng tâm](../00-overview/03-domain-weight-and-focus.md) | [IAM →](./02-iam-basics.md)
- [AWS Fault Isolation Boundaries](https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/abstract-and-introduction.html)

---

[← Domain weight và trọng tâm](../00-overview/03-domain-weight-and-focus.md) | [IAM →](./02-iam-basics.md)
