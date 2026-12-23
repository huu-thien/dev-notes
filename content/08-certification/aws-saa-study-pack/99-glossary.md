---
title: "Glossary: thuật ngữ AWS SAA"
status: done
---

# Glossary: thuật ngữ AWS SAA

> [!summary] Tóm tắt 30 giây
> - Một chỗ tra nhanh thuật ngữ dùng trong study pack, đồng thời là quy ước viết.
> - **Không dịch** tên service, feature, pattern.
> - Nhớ kỹ các cặp dễ nhầm ở cuối trang.

## Mục lục

- [Nguyên tắc chung](#nguyên-tắc-chung)
- [Glossary: Architecture](#glossary-architecture)
- [Glossary: Compute](#glossary-compute)
- [Glossary: Networking](#glossary-networking)
- [Glossary: Storage / Database / Security](#glossary-storage--database--security)
- [Glossary: Integration và Analytics](#glossary-integration-và-analytics)
- [Glossary: Exam Strategy](#glossary-exam-strategy)
- [Tên đã đổi](#tên-đã-đổi)
- [Các cặp thuật ngữ dễ nhầm — phải phân biệt rõ mỗi lần dùng](#các-cặp-thuật-ngữ-dễ-nhầm--phải-phân-biệt-rõ-mỗi-lần-dùng)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Nguyên tắc chung

1. **Không dịch tên dịch vụ AWS:** `Amazon S3`, `AWS Lambda`, `Amazon VPC`.
2. **Không dịch tên feature, pattern:** `Auto Scaling group`, `Read Replica`, `Multi-AZ`, `Pilot Light`, `Warm Standby`, `Blue/Green`.
3. Thuật ngữ khái niệm giữ tiếng Anh, giải thích ngắn bằng tiếng Việt ở lần đầu.
4. Định nghĩa đầy đủ ở một bài gốc, nơi khác link tới.
5. Viết tắt được giải thích ít nhất một lần.
6. Mỗi khái niệm chỉ dùng một cách gọi.

| ❌ Nên tránh | ✅ Nên viết |
|---|---|
| "Dịch vụ lưu trữ đơn giản S3" | Amazon S3 |
| "bản sao đọc" xen lẫn "Read Replica" | Read Replica |
| "CMK" như thuật ngữ hiện hành | KMS key |

## Glossary: Architecture

| Thuật ngữ | Nghĩa ngắn | Lưu ý |
|---|---|---|
| **High Availability (HA)** | Giảm downtime khi có lỗi | Chấp nhận gián đoạn ngắn |
| **Fault Tolerance (FT)** | Lỗi thành phần mà vẫn phục vụ đủ | Mức cao hơn HA |
| **Disaster Recovery (DR)** | Khôi phục sau sự cố lớn | Đo bằng RTO, RPO |
| **RTO** | Thời gian tối đa để khôi phục | Đi cùng RPO |
| **RPO** | Lượng dữ liệu tối đa chấp nhận mất, tính theo thời gian | |
| **Durability** | Xác suất dữ liệu không mất | Khác availability |
| **Scalability** | Khả năng tăng năng lực theo tải | Vertical hoặc horizontal |
| **Elasticity** | Tự co giãn theo nhu cầu | |
| **Loose coupling** | Thành phần ít phụ thuộc trực tiếp | Queue, event, API |
| **Idempotency** | Lặp lại request không tạo thêm tác động | Cần khi có retry |
| **Backpressure** | Làm chậm hoặc đệm khi bên nhận quá tải | |
| **Static stability** | Vẫn chạy khi phụ thuộc điều khiển bị lỗi | Ví dụ dự phòng sẵn capacity |
| **Blast radius** | Phạm vi bị ảnh hưởng khi lỗi | Cell, account, AZ |
| **SLA / SLO** | Cam kết với khách hàng / mục tiêu nội bộ | |

## Glossary: Compute

| Thuật ngữ | Nghĩa ngắn |
|---|---|
| **AMI** | Ảnh khuôn để tạo EC2 instance |
| **Launch template** | Cấu hình có version để tạo instance |
| **Placement group** | Cluster, Spread, Partition: điều khiển vị trí instance |
| **Spot Instance** | Capacity dư giá rẻ, có thể bị thu hồi với báo trước 2 phút |
| **Savings Plans** | Cam kết mức chi mỗi giờ để được giảm giá |
| **Cold start** | Độ trễ khi tạo execution environment mới |
| **Provisioned concurrency** | Môi trường Lambda khởi tạo sẵn |
| **Reserved concurrency** | Phần concurrency dành riêng và cũng là trần của function |
| **Fargate** | Compute serverless cho ECS và EKS |
| **Task / Pod** | Đơn vị chạy của ECS / Kubernetes |

## Glossary: Networking

| Thuật ngữ | Nghĩa ngắn | Lưu ý |
|---|---|---|
| **CIDR** | Cách viết dải IP, ví dụ `10.0.0.0/16` | |
| **Region / AZ** | Khu vực địa lý / cụm data center cô lập trong Region | |
| **Edge location** | Điểm hiện diện cho CloudFront, Route 53 | Khác Local Zone |
| **ENI** | Card mạng ảo | |
| **Security Group** | Firewall stateful ở ENI, chỉ allow | So với NACL |
| **NACL** | Firewall stateless ở subnet, allow và deny | |
| **IGW / NAT gateway** | Ra vào internet / chỉ đi ra cho IPv4 private | |
| **VPC endpoint** | Truy cập service không qua internet | Gateway hoặc Interface |
| **PrivateLink** | Công bố một service qua private IP | |
| **Transit Gateway** | Hub nối nhiều VPC và mạng ngoài | |
| **Alias record** | Bản ghi Route 53 trỏ tới tài nguyên AWS | Dùng được ở zone apex |
| **TTL** | Thời gian dữ liệu cache còn hiệu lực | DNS TTL khác DynamoDB TTL |

## Glossary: Storage / Database / Security

| Thuật ngữ | Nghĩa ngắn | Lưu ý |
|---|---|---|
| **Object / Block / File storage** | S3 / EBS / EFS, FSx | |
| **Lifecycle policy** | Tự chuyển hoặc xóa object theo tuổi | |
| **Versioning / Object Lock** | Giữ phiên bản / chống sửa xóa (WORM) | |
| **Snapshot / PITR** | Ảnh chụp dữ liệu / khôi phục về thời điểm | |
| **Multi-AZ** | Dự phòng ở AZ khác trong Region | Khác Read Replica |
| **Read Replica** | Bản sao để đọc, replicate bất đồng bộ | RDS không tự failover sang nó |
| **Partition key / Sort key** | Khóa phân vùng / khóa sắp xếp trong DynamoDB | |
| **GSI / LSI** | Secondary index toàn cục / cục bộ | |
| **Connection pooling** | Dùng lại kết nối database | RDS Proxy |
| **Authentication / Authorization** | Bạn là ai / bạn được làm gì | |
| **Principal** | Thực thể gửi request AWS | |
| **IAM role / STS** | Danh tính nhận tạm / service cấp credential tạm | |
| **SCP / RCP** | Trần quyền cho principal / cho resource trong Organizations | Không cấp quyền |
| **Permissions boundary** | Trần quyền của một user hoặc role | |
| **Least privilege** | Chỉ cấp quyền cần thiết | |
| **KMS key** | Khóa trong AWS KMS | Tên cũ: CMK |
| **AWS managed / Customer managed key** | AWS quản / bạn quản policy và vòng đời | |
| **Envelope encryption** | Mã hóa dữ liệu bằng data key, data key được KMS key mã hóa | |
| **Encryption at rest / in transit** | Mã hóa khi lưu / khi truyền | |
| **OAC** | Origin Access Control, cho CloudFront đọc origin riêng tư | Thay OAI |

## Glossary: Integration và Analytics

| Thuật ngữ | Nghĩa ngắn |
|---|---|
| **Queue / Pub-sub / Event bus** | SQS / SNS / EventBridge |
| **Visibility timeout** | Khoảng message bị ẩn sau khi được nhận |
| **Dead-letter queue (DLQ)** | Nơi giữ message xử lý lỗi nhiều lần |
| **Long polling** | Chờ message thay vì trả rỗng ngay |
| **Fanout** | Một message tới nhiều đích |
| **Shard** | Đơn vị chia dòng dữ liệu của Kinesis |
| **Orchestration / Choreography** | Điều phối tập trung / phản ứng theo sự kiện |
| **ETL** | Extract, transform, load |
| **Data lake / Data warehouse** | Dữ liệu thô trên S3 / kho đã mô hình hóa như Redshift |

## Glossary: Exam Strategy

| Thuật ngữ | Nghĩa ngắn |
|---|---|
| **Keyword spotting** | Nhận từ khóa chỉ tiêu chí của đề |
| **Elimination technique** | Loại đáp án vi phạm yêu cầu trước |
| **Distractor** | Đáp án sai nhưng nghe hợp lý |
| **MOST cost-effective** | Rẻ nhất trong các phương án đạt yêu cầu |
| **LEAST operational overhead** | Ít công vận hành nhất |

## Tên đã đổi

| Tên cũ | Tên hiện nay |
|---|---|
| AWS SSO | AWS IAM Identity Center |
| Kinesis Data Firehose | Amazon Data Firehose |
| Kinesis Data Analytics for Apache Flink | Amazon Managed Service for Apache Flink |
| Amazon Elasticsearch Service | Amazon OpenSearch Service |
| Amazon QuickSight | Amazon Quick (trong exam guide hiện hành) |
| Amazon SageMaker | Amazon SageMaker AI (cho phần ML) |
| AWS Application Migration Service | AWS Transform MGN |

## Các cặp thuật ngữ dễ nhầm — phải phân biệt rõ mỗi lần dùng

| Cặp | Phân biệt |
|---|---|
| **HA và Fault Tolerance** | Gián đoạn ngắn, so với không mất năng lực phục vụ |
| **Availability và Durability** | Truy cập được, so với không mất dữ liệu |
| **Scalability và Elasticity** | Mở rộng được, so với tự co giãn |
| **Scaling up và Scaling out** | Máy mạnh hơn, so với nhiều máy hơn |
| **Multi-AZ và Multi-Region** | Chịu lỗi AZ, so với chịu lỗi Region |
| **Multi-AZ và Read Replica** | HA, so với scale đọc |
| **Backup và Replication** | Quay về quá khứ, so với bản sao hiện tại |
| **Security Group và NACL** | Stateful ở ENI, so với stateless ở subnet |
| **Authentication và Authorization** | Danh tính, so với quyền |
| **At rest và In transit** | Dữ liệu lưu, so với dữ liệu truyền |

```mermaid
flowchart LR
    R["Request"] --> A["Authentication: bạn là ai"]
    A --> B["Authorization: policy có cho phép không"]
    B --> C["Truy cập resource, mã hóa in transit và at rest"]
```

## Câu hỏi phỏng vấn

> [!question]- Availability và durability khác nhau thế nào? Cho ví dụ.
> Durability là dữ liệu không bị mất, availability là lúc này có lấy được không. Object trong Glacier Deep Archive rất bền nhưng không đọc được ngay.

> [!question]- RTO 1 giờ, RPO 5 phút nghĩa là gì?
> Dịch vụ phải chạy lại trong 1 giờ kể từ sự cố và được phép mất tối đa 5 phút dữ liệu trước đó.

## Tham khảo

- [AWS Glossary](https://docs.aws.amazon.com/glossary/latest/reference/glos-chap.html)
- [Reliability Pillar](https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/welcome.html)

---

← [07 · Cheatsheets](./07-cheatsheets/README.md) · [Trang chủ study pack](./README.md) →
