---
title: "Performance: đo, tìm chỗ chậm, sửa đúng chỗ"
status: done
---

# Performance: đo, tìm chỗ chậm, sửa đúng chỗ

> [!summary]
> Phần lớn thời gian tối ưu bị phí vì sửa chỗ không chậm. Một request 800 ms là tổng của nhiều đoạn, và chỉ đoạn dài nhất đáng quan tâm. Đo bằng trace và percentile, sửa một thứ, đo lại. Chọn cache hay loại máy là việc sau cùng.

## Mục lục

- [Cộng thời gian của một request](#cộng-thời-gian-của-một-request)
- [Cache](#cache)
- [Khoảng cách](#khoảng-cách)
- [Compute](#compute)
- [Storage](#storage)
- [Database](#database)
- [Cái giá](#cái-giá)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Cộng thời gian của một request

Trang chi tiết đơn hàng mất 820 ms. Trace cho thấy:

```text
TLS và mạng từ Hà Nội tới Singapore     90 ms
API Gateway + authorizer                40 ms
Lấy đơn hàng                            15 ms
Lấy 25 sản phẩm, mỗi lần 1 truy vấn    600 ms   ← 25 × 24 ms, chạy lần lượt
Gọi dịch vụ vận chuyển                  60 ms
Render JSON                             15 ms
```

Đổi sang máy gấp đôi CPU chỉ bớt được khoảng 10 ms ở dòng cuối. Gộp 25 truy vấn thành một `WHERE id IN (...)` bớt gần 580 ms. Đây là lỗi **N+1**, và là nguyên nhân chậm phổ biến nhất trong ứng dụng dùng ORM.

Đoạn nào không phụ thuộc nhau thì chạy song song: tổng thành số lớn nhất thay vì phép cộng.

### Vì sao p99 quan trọng

Một trang gọi 20 dịch vụ, mỗi dịch vụ có 1% request chậm. Xác suất trang gặp ít nhất một lần chậm là `1 - 0,99^20`, tức 18%. "Chỉ 1% bị chậm" ở tầng dưới thành gần một phần năm số trang ở tầng trên.

### Gần đầy tải thì chậm rất nhanh

Hàng đợi hình thành trước khi tài nguyên đạt 100%. Theo mô hình hàng đợi đơn giản, thời gian phản hồi tỉ lệ với `1 / (1 - mức sử dụng)`: ở 50% là gấp 2, ở 80% là gấp 5, ở 95% là gấp 20. Vì vậy CPU database 90% là đã muộn.

| Tầng | Metric, công cụ | Dấu hiệu nghẽn |
|---|---|---|
| Load balancer | `TargetResponseTime`, HTTP 5xx | Latency tăng ở target |
| EC2 | CPU, network, CPU credit (dòng T) | CPU cao, hết credit |
| EC2 memory, disk | CloudWatch agent | Swap, đĩa đầy |
| RDS, Aurora | CloudWatch Database Insights | DB load vượt số vCPU, wait event |
| DynamoDB | Throttled requests | Hot key, thiếu capacity |
| Toàn request | AWS X-Ray, OpenTelemetry | Span chậm nhất |

Nhìn percentile (p95, p99), đừng chỉ nhìn trung bình. Logging và tracing ở tầng ứng dụng: xem [logging](../../../04-backend/logging/01-logging.md).

## Cache

```mermaid
flowchart LR
    U["Người dùng"] --> B["Cache trình duyệt"]
    B --> CF["CloudFront edge"]
    CF --> ALB["ALB hoặc API Gateway"]
    ALB --> APP["App"]
    APP --> EC["ElastiCache"]
    EC -.->|"miss"| RDS[("RDS hoặc Aurora")]
    APP --> DAX["DAX"]
    DAX -.->|"miss"| DDB[("DynamoDB")]
```

| Cache | Đặt ở đâu | Hợp với | Không hợp với |
|---|---|---|---|
| CloudFront | Edge location | Nội dung HTTP cache được, tĩnh hoặc theo TTL | Response riêng từng người, ghi |
| API Gateway cache | Trước backend (REST API) | GET lặp lại | HTTP API không có |
| ElastiCache | Cạnh app | Kết quả query, session, leaderboard | Dữ liệu cần luôn mới |
| DAX | Trước DynamoDB | Đọc lặp, cần micro giây | Đọc strongly consistent, tải ghi nhiều |

Cache ở tầng ngoài tiết kiệm nhiều hơn, vì mọi tầng phía sau đều không phải làm. Nhưng càng ra ngoài càng khó xoá khi dữ liệu đổi. Dữ liệu chung cho mọi người đặt ở CDN, dữ liệu theo người dùng đặt ở ElastiCache. Cách giữ cache đúng và các sự cố do cache xem ở [bài ElastiCache](../02-core-services/16-elasticache-and-purpose-built-databases.md).

ElastiCache có ba engine: **Valkey**, **Redis OSS**, **Memcached**; dạng serverless hoặc tự chọn node.

| Nhu cầu | Chọn |
|---|---|
| Replica, failover, persistence, sorted set, pub/sub | Valkey hoặc Redis OSS |
| Cache key-value đơn giản, đa luồng, không cần bền | Memcached |
| Cần cache bền làm database chính kiểu Redis | Amazon MemoryDB |

**DAX** tương thích API DynamoDB, app đổi client là dùng được. Item cache TTL mặc định 5 phút. Đọc **strongly consistent** được chuyển thẳng xuống DynamoDB và không cache. Query cache không bị làm mới khi bạn ghi item.

## Khoảng cách

| | CloudFront | Global Accelerator |
|---|---|---|
| Lớp | HTTP, HTTPS, WebSocket | TCP, UDP |
| Cache | Có | Không |
| Địa chỉ | Tên miền (có tùy chọn anycast IP tĩnh) | 2 IPv4 anycast tĩnh |
| Hợp với | Web, video, API | Game, IoT, VoIP, cần IP cố định, failover Region nhanh |

Tối ưu CloudFront:

- **Cache policy** chỉ đưa vào cache key những header, cookie, query string thật sự làm response khác nhau. Đưa thừa là hạ cache hit ratio.
- **Origin Shield** thêm một tầng cache chung, giảm tải origin.
- File có hash trong tên (`app.3f9a.js`) cho TTL dài, không cần invalidation.
- Nội dung động không cache vẫn hưởng lợi: TLS kết thúc gần người dùng và đi trên mạng AWS.

Chi tiết: [12-cloudfront.md](../02-core-services/12-cloudfront.md) và [so sánh CloudFront, Route 53, Global Accelerator](../04-comparison-guides/05-cloudfront-vs-route53-vs-global-accelerator.md).

## Compute

| Kiểu tải | Gợi ý |
|---|---|
| Cân bằng | Dòng M |
| Nặng CPU | Dòng C |
| Nặng memory, in-memory DB | Dòng R, X |
| IOPS đĩa cục bộ rất cao | Dòng I (instance store) |
| ML, đồ họa | Dòng P, G, hoặc Trainium, Inferentia |
| Tải thấp, thỉnh thoảng bật lên | Dòng T (burstable) |

- **Graviton** (ARM) thường cho giá trên hiệu năng tốt, cần build cho `arm64`.
- **Lambda**: CPU tăng theo memory. Tăng memory có thể vừa nhanh hơn vừa rẻ hơn, hãy đo. Cold start: **provisioned concurrency** hoặc **SnapStart** (với runtime hỗ trợ).
- **AWS Compute Optimizer** gợi ý right-sizing từ metric thực.

Placement group:

| Loại | Ý nghĩa | Dùng cho |
|---|---|---|
| Cluster | Sát nhau trong một AZ | HPC, latency mạng thấp nhất |
| Spread | Tách phần cứng từng instance | Ít instance quan trọng |
| Partition | Tách theo nhóm rack | Hadoop, Cassandra, Kafka |

HPC cần giao tiếp giữa các node: thêm **Elastic Fabric Adapter (EFA)**.

Instance family quyết định tỉ lệ CPU và RAM, thế hệ quyết định tốc độ mỗi lõi. Lên thế hệ mới thường nhanh hơn với giá gần như cũ, là việc nên thử trước khi tăng kích thước. Chạy `t` ở production mà thấy chậm đều sau vài giờ thì xem `CPUCreditBalance` trước.

## Storage

| Loại EBS | Trần mỗi volume | Dùng cho |
|---|---|---|
| gp3 | 80.000 IOPS, 2.000 MiB/s, 64 TiB | Mặc định. Nền 3.000 IOPS, 125 MiB/s, mua thêm độc lập với dung lượng |
| io2 Block Express | 256.000 IOPS, 4.000 MiB/s, 64 TiB | Database quan trọng, latency thấp và ổn định |
| st1 | HDD throughput | Log, big data đọc tuần tự |
| sc1 | HDD rẻ nhất | Dữ liệu nguội |

Trần thực tế còn phụ thuộc instance. **Instance store** nhanh nhất nhưng mất dữ liệu khi stop hoặc hỏng phần cứng.

Tài liệu và đề cũ ghi gp3 tối đa 16.000 IOPS và 16 TiB. AWS đã nâng trần vào 9/2025.

S3:

- **Multipart upload** cho object lớn (nên dùng từ khoảng 100 MB, bắt buộc khi quá 5 GB).
- **Byte-range fetch** để tải song song.
- **Transfer Acceleration** cho upload từ xa qua edge.
- **S3 Express One Zone**: latency mili giây một chữ số, một AZ.

File system: **EFS** (NFS, Linux, co giãn), **FSx for Lustre** (HPC, ML), **FSx for Windows File Server** (SMB). Xem [EBS, EFS, FSx](../02-core-services/02-ebs-efs-fsx.md).

Ổ đĩa có hai trần (volume và instance), và cái thấp hơn quyết định. Mua 20.000 IOPS cho volume gắn vào máy chỉ chịu 6.000 là trả tiền cho 14.000 không bao giờ dùng được.

## Database

| Kiểu truy cập | Gợi ý |
|---|---|
| Quan hệ, join, transaction | Aurora, RDS |
| Key-value quy mô lớn | DynamoDB |
| Phân tích cột, tổng hợp lớn | Redshift, Athena trên S3 |
| Tìm kiếm full-text | OpenSearch Service |
| Đồ thị | Neptune |
| Time series | Timestream |

Chạy báo cáo nặng trên database giao dịch là nguyên nhân chậm phổ biến: tách sang replica hoặc kho phân tích. Với SQL, kiểm index và execution plan trước khi nâng cấu hình.

Thứ tự xử lý truy vấn chậm: `EXPLAIN ANALYZE`, index đúng, bớt dữ liệu lấy về, cache, replica, rồi mới tới máy to hơn. Index sai cũng có giá: mỗi index làm chậm mọi lần ghi.

## Cái giá

| Yếu tố | Đánh đổi |
|---|---|
| Cache | Nhanh hơn, đổi lấy dữ liệu có thể cũ và việc invalidation |
| Instance lớn | Nhanh, tốn hơn, có thể chỉ che lỗi query |
| Edge | Latency thấp, debug khó hơn |
| Cluster placement | Mạng nhanh, chịu lỗi kém |

## Tình huống

**Tình huống:** Trang sản phẩm đọc lặp cùng dữ liệu từ RDS, CPU database cao, chấp nhận dữ liệu trễ vài phút.
**Đáp án đúng:** ElastiCache theo cache-aside với TTL.
**Vì sao:** Đọc lặp, ít đổi, giảm tải trực tiếp.

**Tình huống:** Game dùng UDP, người chơi toàn cầu, firewall khách cần whitelist IP cố định.
**Đáp án đúng:** Global Accelerator trước NLB ở nhiều Region.
**Vì sao:** CloudFront không chuyển tiếp UDP tùy ý của game. Global Accelerator cho IP anycast tĩnh.

**Tình huống:** Bảng DynamoDB cần đọc leaderboard ở mức micro giây, chấp nhận eventually consistent, không muốn viết lại logic.
**Đáp án đúng:** DAX.
**Vì sao:** Tương thích API DynamoDB, read-through sẵn.

## Câu hỏi phỏng vấn

> [!question]- Latency và throughput khác nhau thế nào?
> Latency là thời gian một request, throughput là số việc mỗi đơn vị thời gian. Batch tăng throughput nhưng có thể tăng latency.

> [!question]- Cache-aside và write-through chọn sao?
> Cache-aside đơn giản, chỉ cache thứ được đọc, chấp nhận miss đầu tiên. Write-through khi cần cache mới ngay sau ghi, chịu thêm chi phí ghi. Thường kết hợp với TTL.

> [!question]- API chậm, bạn điều tra thế nào?
> Xem percentile latency theo endpoint, trace để tìm span chậm, đối chiếu metric tài nguyên và database, kiểm query plan và N+1. Sửa một thứ rồi đo lại.

> [!question]- Vì sao p99 quan trọng?
> Trung bình che đuôi chậm. Một trang gọi nhiều service thì khả năng gặp ít nhất một phản hồi ở đuôi cao hơn nhiều.

## Tham khảo

- [Performance Efficiency Pillar](https://docs.aws.amazon.com/wellarchitected/latest/performance-efficiency-pillar/welcome.html)
- [Caching strategies for ElastiCache](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html)
- [DAX consistency models](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.consistency.html)
- [Amazon EBS volume types](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volume-types.html)
- [gp3 limits increase](https://aws.amazon.com/about-aws/whats-new/2025/09/amazon-ebs-size-provisioned-performance-gp3-volumes)
- [Placement groups](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/placement-groups.html)
