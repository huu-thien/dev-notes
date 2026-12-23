---
title: "Performance Efficiency"
status: done
---

# Performance Efficiency

> [!summary] Tóm tắt 30 giây
> - Thứ tự đúng: **đo → tìm bottleneck → sửa đúng tầng → đo lại**.
> - Ba cache hay bị nhầm: **CloudFront** (edge), **ElastiCache** (giữa app và database), **DAX** (trước DynamoDB). **Global Accelerator** không phải cache.
> - Chọn đúng loại compute, storage, database cho kiểu truy cập quan trọng hơn thêm cache về sau.
> - Latency (một request mất bao lâu) và throughput (bao nhiêu việc mỗi giây) là hai mục tiêu khác nhau.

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

- Đọc được triệu chứng và chỉ ra tầng bị nghẽn.
- Chọn loại cache và chiến lược cache.
- Chọn EBS, S3, instance family theo kiểu tải.
- Biết các kỹ thuật giảm latency toàn cầu.

## Practical understanding

### Đo trước

| Tầng | Metric, công cụ | Dấu hiệu nghẽn |
|---|---|---|
| Load balancer | `TargetResponseTime`, HTTP 5xx | Latency tăng ở target |
| EC2 | CPU, network, CPU credit (dòng T) | CPU cao, hết credit |
| EC2 memory, disk | CloudWatch agent | Swap, đĩa đầy |
| RDS, Aurora | CloudWatch Database Insights | DB load vượt số vCPU, wait event |
| DynamoDB | Throttled requests | Hot key, thiếu capacity |
| Toàn request | AWS X-Ray, OpenTelemetry | Span chậm nhất |

Nhìn percentile (p95, p99), đừng chỉ nhìn trung bình. Logging và tracing ở tầng ứng dụng: xem [logging](../../../04-backend/logging/01-logging.md).

### Các tầng cache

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

### Chiến lược cache

| Chiến lược | Cách làm | Ưu | Nhược |
|---|---|---|---|
| Lazy loading (cache-aside) | Miss thì đọc DB rồi ghi cache | Chỉ cache cái được dùng | Lần đầu chậm, có thể cũ |
| Write-through | Ghi DB thì ghi luôn cache | Cache mới hơn | Ghi chậm hơn, cache cả thứ ít đọc |
| TTL | Tự hết hạn | Giới hạn độ cũ | Phải chọn TTL |

```js
// Cache-aside với TTL có jitter để nhiều key không hết hạn cùng lúc
async function getProduct(redis, db, id) {
  const key = `product:${id}`;
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit);

  const row = await db.findProduct(id);
  if (row) {
    const ttl = 300 + Math.floor(Math.random() * 60);
    await redis.set(key, JSON.stringify(row), { EX: ttl });
  }
  return row;
}

async function updateProduct(redis, db, id, patch) {
  await db.updateProduct(id, patch);
  await redis.del(`product:${id}`); // xóa để lần đọc sau nạp lại
}
```

### ElastiCache và DAX

ElastiCache có ba engine: **Valkey**, **Redis OSS**, **Memcached**; dạng serverless hoặc tự chọn node.

| Nhu cầu | Chọn |
|---|---|
| Replica, failover, persistence, sorted set, pub/sub | Valkey hoặc Redis OSS |
| Cache key-value đơn giản, đa luồng, không cần bền | Memcached |
| Cần cache bền làm database chính kiểu Redis | Amazon MemoryDB |

**DAX** tương thích API DynamoDB, app đổi client là dùng được. Item cache TTL mặc định 5 phút. Đọc **strongly consistent** được chuyển thẳng xuống DynamoDB và không cache. Query cache không bị làm mới khi bạn ghi item.

### CloudFront và Global Accelerator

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

### Chọn compute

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

### Chọn storage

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

### Database đúng việc

| Kiểu truy cập | Gợi ý |
|---|---|
| Quan hệ, join, transaction | Aurora, RDS |
| Key-value quy mô lớn | DynamoDB |
| Phân tích cột, tổng hợp lớn | Redshift, Athena trên S3 |
| Tìm kiếm full-text | OpenSearch Service |
| Đồ thị | Neptune |
| Time series | Timestream |

Chạy báo cáo nặng trên database giao dịch là nguyên nhân chậm phổ biến: tách sang replica hoặc kho phân tích. Với SQL, kiểm index và execution plan trước khi nâng cấu hình.

## Trade-offs

| Yếu tố | Đánh đổi |
|---|---|
| Cache | Nhanh hơn, đổi lấy dữ liệu có thể cũ và việc invalidation |
| Instance lớn | Nhanh, tốn hơn, có thể chỉ che lỗi query |
| Edge | Latency thấp, debug khó hơn |
| Cluster placement | Mạng nhanh, chịu lỗi kém |

## Lỗi thường gặp

❌ Bật CloudFront để chữa query database chậm.
✅ Tối ưu query, thêm ElastiCache hoặc replica. CDN không giúp response riêng từng người.

❌ Cache key gồm mọi header và cookie.
✅ Chỉ giữ phần làm response thay đổi.

❌ Hàng nghìn request cùng miss một key hết hạn và đổ vào database (cache stampede).
✅ Jitter TTL, khóa khi nạp, hoặc làm mới trước hạn.

❌ Dùng dòng T cho tải CPU cao liên tục.
✅ Dùng M hoặc C.

## Exam focus

### Must know for exam

- CloudFront cache ở edge, ElastiCache cho RDS và session, DAX cho DynamoDB.
- Global Accelerator: TCP, UDP, IP tĩnh, không cache.
- gp3 và io2: chọn io2 khi cần IOPS cao, ổn định, durability cao hơn.
- Cluster placement group cho latency mạng thấp nhất.
- Transfer Acceleration cho upload đường dài, multipart cho object lớn.

### Important

- Read Replica giảm tải đọc.
- RDS Proxy khi quá nhiều connection từ Lambda.
- Kinesis cho luồng dữ liệu thời gian thực.
- Athena query trực tiếp dữ liệu S3, dùng Parquet và partition để nhanh và rẻ.

### Nice to know

- EFA, Local Zones, Wavelength.

> Cần verify lại theo AWS official docs mới nhất: trần EBS và danh sách engine thay đổi.

### Decision framework

1. Latency hay throughput? Đọc hay ghi?
2. Nội dung tĩnh, toàn cầu → CloudFront.
3. Query lặp → ElastiCache hoặc DAX.
4. Sai kiểu lưu trữ → đổi loại database, storage.
5. Chưa biết vì sao chậm → đo, đừng đoán.

## Common traps

### Trap: DAX cho RDS

DAX chỉ cho DynamoDB.

### Trap: ElastiCache không cần sửa code

App phải chủ động đọc và ghi cache. Nếu đề yêu cầu gần như không đổi code với DynamoDB, đáp án là DAX.

### Trap: Multi-AZ tăng hiệu năng đọc

Multi-AZ DB instance có standby không đọc được. Muốn đọc thêm: Read Replica hoặc Multi-AZ DB cluster.

## Mini scenario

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

## Key takeaways

- Đo trước, sửa đúng tầng.
- Mỗi cache phục vụ một tầng.
- Chọn đúng loại compute, storage, database trước khi tăng cỡ.
- CloudFront cho HTTP cache được, Global Accelerator cho TCP, UDP cần IP tĩnh.

## Checklist tự ôn

- [ ] Tôi phân biệt được CloudFront, ElastiCache, DAX, Global Accelerator.
- [ ] Tôi viết được cache-aside và biết khi nào xóa key.
- [ ] Tôi chọn được gp3, io2, st1, instance store.
- [ ] Tôi biết ba loại placement group.
- [ ] Tôi biết metric nào không có sẵn trên EC2.

## Tham khảo

- [Performance Efficiency Pillar](https://docs.aws.amazon.com/wellarchitected/latest/performance-efficiency-pillar/welcome.html)
- [Caching strategies for ElastiCache](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html)
- [DAX consistency models](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.consistency.html)
- [Amazon EBS volume types](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volume-types.html)
- [gp3 limits increase](https://aws.amazon.com/about-aws/whats-new/2025/09/amazon-ebs-size-provisioned-performance-gp3-volumes)
- [Placement groups](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/placement-groups.html)

## Xem tiếp / Liên kết liên quan

- **Bài trước:** [03-scalability.md](./03-scalability.md) · **Bài sau:** [05-cost-optimization.md](./05-cost-optimization.md)
- [CloudFront](../02-core-services/12-cloudfront.md)
- [DynamoDB](../02-core-services/05-dynamodb.md)
- [CloudWatch, CloudTrail, Config](../02-core-services/13-cloudwatch-cloudtrail-config.md)
