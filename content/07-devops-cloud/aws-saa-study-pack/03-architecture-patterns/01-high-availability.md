---
title: "High Availability"
status: done
---

# High Availability

> [!summary] Tóm tắt 30 giây
> - **High Availability (HA)** là thiết kế để hệ thống vẫn phục vụ được, hoặc phục hồi nhanh và tự động, khi một thành phần hay cả một Availability Zone (AZ) lỗi.
> - Công thức nền trên AWS: **không còn single point of failure** = ít nhất 2 AZ ở mọi tầng + health check + tự thay thế + state nằm ngoài instance.
> - Bộ khung hay gặp: ALB + Auto Scaling Group nhiều AZ + database Multi-AZ + session ở ElastiCache hoặc DynamoDB.
> - HA **chấp nhận gián đoạn ngắn**. Không chấp nhận gián đoạn là bài toán [Fault Tolerance](./02-fault-tolerance.md). Mất cả Region là bài toán [Disaster Recovery](./07-disaster-recovery.md).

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

- Đo được availability và hiểu vì sao thêm thành phần nối tiếp làm nó giảm.
- Thiết kế HA cho từng tầng: DNS, load balancer, compute, database, cache, storage, network đi ra.
- Biết thời gian failover điển hình của RDS và Aurora, và ứng dụng phải làm gì khi failover.
- Phân biệt HA, Fault Tolerance, Disaster Recovery, backup.

## Practical understanding

### Đo availability

Availability thường ghi bằng "số chín". Đây là downtime tối đa tương ứng, tính trên một năm 365 ngày:

| Availability | Downtime mỗi năm | Downtime mỗi tháng 30 ngày |
|---|---|---|
| 99% | 3,65 ngày | 7,2 giờ |
| 99,9% | 8,76 giờ | 43,2 phút |
| 99,95% | 4,38 giờ | 21,6 phút |
| 99,99% | 52,6 phút | 4,3 phút |
| 99,999% | 5,3 phút | 26 giây |

Hai quy tắc tính nhanh (giả định các lỗi độc lập với nhau):

- **Nối tiếp** (request phải đi qua cả A và B): nhân lại. `0,999 × 0,999 = 0,998`. Càng nhiều phụ thuộc bắt buộc, availability càng thấp.
- **Song song** (A hoặc B phục vụ được là đủ): `1 - (1 - a) × (1 - b)`. Hai bản sao 99% cho `1 - 0,01 × 0,01 = 99,99%`.

Giả định "độc lập" là lý do phải tách AZ. Hai instance cùng một AZ cùng chết khi AZ đó lỗi, nên phép tính song song không còn đúng.

### Availability Zone là đơn vị chịu lỗi

Một Region có nhiều AZ, mỗi AZ gồm một hoặc nhiều data center có nguồn điện, làm mát và mạng tách biệt. Xem [01-global-infrastructure.md](../01-foundation/01-global-infrastructure.md). HA trong một Region nghĩa là mọi tầng đều chịu được việc mất một AZ.

```mermaid
flowchart TB
    U["Người dùng"] --> R53["Route 53"]
    R53 --> ALB["Application Load Balancer"]
    subgraph AZA["AZ a"]
        A1["App instance"]
        NA["NAT gateway"]
        DB1[("RDS primary")]
    end
    subgraph AZB["AZ b"]
        B1["App instance"]
        NB["NAT gateway"]
        DB2[("RDS standby")]
    end
    ALB --> A1
    ALB --> B1
    A1 --> DB1
    B1 --> DB1
    DB1 -->|"sao chép đồng bộ"| DB2
    A1 --> S[("Session trong DynamoDB hoặc ElastiCache")]
    B1 --> S
```

### Tầng traffic: Route 53 và Elastic Load Balancing

- **ALB** bắt buộc bật ít nhất hai AZ. Mỗi AZ có một node của load balancer.
- **Cross-zone load balancing** (chia đều cho target ở mọi AZ): ALB luôn bật ở cấp load balancer (có thể tắt ở cấp target group). NLB và Gateway Load Balancer **tắt mặc định**.
- Khi NLB tắt cross-zone và số target mỗi AZ lệch nhau, target ở AZ ít instance phải nhận nhiều traffic hơn.
- **Health check** quyết định target nào nhận traffic. Check quá nông (chỉ TCP) bỏ sót app treo. Check quá sâu (gọi cả database) khiến một lỗi database làm **mọi** target bị đánh unhealthy cùng lúc.

❌ `/health` trả 200 cố định, hoặc ping toàn bộ dependency.
✅ `/health` kiểm tra bản thân process phục vụ được request. Trạng thái dependency theo dõi bằng metric và alarm riêng.

```js
// Express: health check nông cho load balancer, tách khỏi kiểm tra dependency
import express from "express";

const app = express();
let shuttingDown = false;

app.get("/health", (req, res) => {
  // Báo 503 khi đang tắt để load balancer ngừng gửi request mới
  res.status(shuttingDown ? 503 : 200).json({ ok: !shuttingDown });
});

const server = app.listen(3000);

process.on("SIGTERM", () => {
  shuttingDown = true;
  server.close(() => process.exit(0));
});
```

Kết hợp với **deregistration delay** (connection draining) của target group, instance bị rút ra sẽ hoàn thành request đang xử lý trước khi tắt.

### Tầng compute: Auto Scaling Group

Một **Auto Scaling Group (ASG)** trải nhiều subnet ở nhiều AZ sẽ giữ đúng số instance mong muốn và cân bằng giữa các AZ.

Điểm hay bị bỏ sót:

- Mặc định ASG chỉ coi instance hỏng theo **EC2 status check**. Muốn thay instance khi app trả lỗi, phải **bật ELB health check** cho ASG.
- **Health check grace period** cho app thời gian khởi động: mặc định 300 giây khi tạo ASG bằng console, 0 giây khi tạo bằng CLI hoặc SDK.
- `min` phải đủ để chịu mất một AZ. ASG `min=1` trải hai AZ tự phục hồi được, nhưng vẫn gián đoạn trong lúc dựng instance mới.

```yaml
# CloudFormation: phần quan trọng cho HA
WebAsg:
  Type: AWS::AutoScaling::AutoScalingGroup
  Properties:
    VPCZoneIdentifier: [!Ref PrivateSubnetA, !Ref PrivateSubnetB]
    MinSize: "2"
    MaxSize: "6"
    HealthCheckType: ELB
    HealthCheckGracePeriod: 120
    TargetGroupARNs: [!Ref WebTargetGroup]
    LaunchTemplate:
      LaunchTemplateId: !Ref WebLaunchTemplate
      Version: !GetAtt WebLaunchTemplate.LatestVersionNumber
```

Dùng **launch template**. Launch configuration là cơ chế cũ, không dùng cho thiết kế mới.

Với container và serverless: ECS service trải task qua nhiều AZ đứng sau ALB, Fargate bỏ việc quản lý instance. Lambda, API Gateway đã chạy trên nhiều AZ sẵn. Lambda gắn vào VPC thì vẫn nên khai báo subnet ở ít nhất hai AZ.

### Tầng ứng dụng phải stateless

Instance bất kỳ phải phục vụ được request bất kỳ.

| State | Đừng để ở | Đẩy sang |
|---|---|---|
| Session đăng nhập | RAM của process | ElastiCache (có replica), DynamoDB, hoặc token ký sẵn |
| File upload | Ổ đĩa instance | S3 |
| File dùng chung | EBS của một instance | EFS hoặc FSx |
| Job đang chờ | Mảng trong RAM | SQS |
| Cron duy nhất | `setInterval` trên một máy | EventBridge Scheduler |

Sticky session ở ALB chỉ giữ người dùng ở cùng target. Instance chết thì session trong RAM vẫn mất.

### Tầng database

| Lựa chọn | Sao chép | Standby đọc được | Failover điển hình |
|---|---|---|---|
| RDS Multi-AZ DB **instance** | Đồng bộ, 1 standby | Không | 60-120 giây |
| RDS Multi-AZ DB **cluster** (MySQL, PostgreSQL) | Bán đồng bộ, 2 reader | Có | Thường dưới 35 giây |
| Aurora có replica ở AZ khác | Storage chung 6 bản trên 3 AZ | Có | Dưới 60 giây, thường dưới 30 |
| Aurora chỉ có một instance | Storage vẫn 3 AZ | Không có reader | Thường dưới 10 phút |
| DynamoDB | Tự động nhiều AZ | Không áp dụng | Không có bước failover để quản lý |

Ghi chú:

- Thời gian trên là giá trị điển hình trong tài liệu AWS, không phải cam kết. Transaction lớn hoặc replica lag làm failover lâu hơn.
- Aurora chép dữ liệu thành 6 bản trên 3 AZ, ghi cần quorum 4/6. Dữ liệu an toàn **không** đồng nghĩa compute sẵn sàng: muốn failover nhanh phải có ít nhất một replica ở AZ khác (tối đa 15).
- RDS Multi-AZ phục vụ HA. **Read Replica** phục vụ scale đọc, sao chép bất đồng bộ.

### Ứng dụng khi database failover

Failover của RDS và Aurora đổi **DNS** của endpoint sang máy mới. Connection cũ bị đứt. Ứng dụng phải:

1. Kết nối bằng endpoint DNS, không bằng IP.
2. Không cache DNS quá lâu (với JVM, AWS khuyến nghị TTL không quá 60 giây).
3. Bỏ connection hỏng khỏi pool và retry có backoff.
4. Chỉ retry thao tác **idempotent**, hoặc có idempotency key.

**RDS Proxy** giữ connection từ phía app và tự chuyển sang instance mới, không phụ thuộc DNS cache. Tài liệu Aurora nêu mức giảm thời gian failover tới 66% cho Aurora Multi-AZ.

```mermaid
sequenceDiagram
    participant App
    participant Proxy as RDS Proxy
    participant P as Primary
    participant S as Replica
    App->>Proxy: Query
    Proxy->>P: Query
    P--xProxy: Primary lỗi
    Note over Proxy,S: Aurora nâng replica thành writer
    App->>Proxy: Retry query
    Proxy->>S: Query
    S-->>Proxy: Kết quả
    Proxy-->>App: Kết quả
```

### Cache, storage và đường đi ra

- **ElastiCache** (Valkey, Redis OSS): bật replica và Multi-AZ automatic failover. **Memcached không sao chép**, node chết là mất phần cache đó.
- **S3** (trừ One Zone) và **EFS Regional** lưu dữ liệu trên nhiều AZ sẵn. **EBS volume nằm trong một AZ**, muốn sang AZ khác phải tạo từ snapshot.
- **NAT gateway** kiểu zonal chỉ sống trong một AZ. Cách kinh điển: mỗi AZ một NAT gateway và route table private của AZ nào trỏ về NAT của AZ đó.
- Từ 11/2025 có thêm **regional NAT gateway**: một NAT gateway tự mở rộng theo các AZ có workload. Việc mở rộng sang AZ mới không tức thời, và loại này không hỗ trợ private NAT. Đề thi có thể vẫn theo mô hình "một NAT mỗi AZ".

### Zonal shift

Khi một AZ bị suy giảm kiểu "nửa sống nửa chết" (health check vẫn qua nhưng latency cao), **zonal shift** của Amazon Application Recovery Controller cho phép rút load balancer khỏi AZ đó bằng một thao tác. **Zonal autoshift** để AWS tự làm khi phát hiện vấn đề. Cả hai chỉ an toàn nếu các AZ còn lại đủ capacity.

## Trade-offs

| Yếu tố | Đánh đổi khi tăng HA |
|---|---|
| Chi phí | Thêm instance dự phòng, standby database, NAT mỗi AZ |
| Latency ghi | Sao chép đồng bộ phải chờ bản ở AZ khác xác nhận |
| Traffic liên AZ | Có phí data transfer ở một số đường |
| Độ phức tạp | Phải stateless, phải chỉnh health check, phải tập failover |

## Lỗi thường gặp

❌ Hai instance cùng một subnet rồi gọi là HA.
✅ Hai subnet ở hai AZ, cùng đăng ký vào một target group.

❌ ASG đứng sau ALB nhưng vẫn để health check type là EC2.
✅ Bật ELB health check để app treo cũng bị thay.

❌ Compute Multi-AZ, database Single-AZ.
✅ HA phải xét **toàn bộ đường đi** của request.

❌ Chưa bao giờ thử failover.
✅ Chủ động failover (`Reboot with failover` với RDS) trong môi trường test, đo thời gian app hồi phục. **AWS Fault Injection Service** dùng để tiêm lỗi có kiểm soát.

## Exam focus

### Must know for exam

- HA = loại single point of failure, chủ yếu bằng Multi-AZ + ELB + Auto Scaling.
- RDS Multi-AZ (instance) để HA, standby không nhận đọc. Read Replica để scale đọc.
- Multi-AZ DB cluster có 2 standby đọc được.
- DynamoDB, S3, SQS, Lambda đã nhiều AZ sẵn, không có nút "bật Multi-AZ".
- NAT gateway zonal cần mỗi AZ một cái.

### Important

- ASG phải bật ELB health check mới thay instance lỗi ứng dụng.
- Cross-zone load balancing: ALB bật, NLB tắt mặc định.
- RDS Proxy giúp failover êm hơn và gom connection.
- ALB không có IP tĩnh, NLB có một IP tĩnh mỗi AZ.

### Nice to know

- Zonal shift, zonal autoshift.
- Regional NAT gateway.

> Cần verify lại theo AWS official docs mới nhất: thời gian failover và giá trị mặc định thay đổi theo engine, phiên bản.

### Decision framework

1. Tầng nào đang là single point of failure?
2. Yêu cầu là "tự phục hồi nhanh" (HA), "không gián đoạn" (FT) hay "mất cả Region" (DR)?
3. App có giữ state cục bộ không?
4. Có service managed đã nhiều AZ sẵn để đỡ phải tự làm không?

## Common traps

### Trap: HA và Fault Tolerance

"Highly available" cho phép gián đoạn ngắn. "Fault tolerant" hoặc "without any interruption" đòi đủ tài nguyên chạy sẵn.

### Trap: backup là HA

Snapshot giúp khôi phục dữ liệu, phải dựng lại và mất nhiều phút tới nhiều giờ. Nó không tự failover.

### Trap: Multi-AZ chống được mọi thứ

Xóa nhầm bảng được sao chép ngay sang standby. Cần backup và point-in-time recovery. Lỗi cả Region cần DR.

### Trap: Elastic IP chuyển tay

Script chuyển Elastic IP sang máy dự phòng là HA tự chế cho một instance. Nếu đề cho phép, ALB hoặc NLB + ASG là đáp án ít vận hành hơn.

## Mini scenario

**Tình huống:** Web 3 tầng đang chạy trong một AZ (EC2 lưu session trên đĩa, MySQL tự cài trên EC2). Cần chịu được mất một AZ, ít vận hành nhất.
**Đáp án đúng:** ALB + ASG hai AZ trở lên, session chuyển sang DynamoDB hoặc ElastiCache Multi-AZ, database chuyển sang RDS hoặc Aurora Multi-AZ.
**Vì sao:** Loại single point of failure ở cả ba tầng, dùng managed service thay vì tự dựng replication.

**Tình huống:** Hai EC2 sau ALB, mỗi AZ một máy. App thỉnh thoảng treo, ALB ngừng gửi traffic nhưng instance treo vẫn nằm đó.
**Đáp án đúng:** Bật ELB health check cho Auto Scaling Group.
**Vì sao:** ALB chỉ ngừng định tuyến. ASG mới là bên thay instance, và mặc định nó chỉ nhìn EC2 status check.

**Tình huống:** Sau khi RDS Multi-AZ failover, database đã sẵn sàng nhưng app vẫn lỗi kết nối nhiều phút.
**Đáp án đúng:** Sửa việc cache DNS và pool connection, hoặc đặt RDS Proxy phía trước.
**Vì sao:** Failover đổi DNS của endpoint. App giữ IP cũ hoặc connection chết sẽ không tự hồi phục.

## Câu hỏi phỏng vấn

> [!question]- Vì sao ba phụ thuộc 99,9% nối tiếp không cho 99,9%?
> Request cần cả ba cùng sống, nên nhân lại: khoảng 99,7%. Cách cải thiện: bớt phụ thuộc đồng bộ, thêm dự phòng song song, hoặc cho phép chạy suy giảm khi phụ thuộc phụ lỗi.

> [!question]- Health check nên kiểm tra database không?
> Với health check của load balancer thường là không: database lỗi sẽ làm toàn bộ target unhealthy và ASG thay hàng loạt instance vô ích. Nên có endpoint kiểm tra nông cho load balancer, còn độ sâu theo dõi bằng metric và alarm.

> [!question]- RDS Multi-AZ instance khác Multi-AZ cluster thế nào?
> Instance: một standby đồng bộ, không đọc được, failover khoảng 60-120 giây. Cluster: hai reader ở hai AZ khác, sao chép bán đồng bộ, đọc được, failover thường dưới 35 giây, chỉ cho MySQL và PostgreSQL.

> [!question]- Làm sao biết kiến trúc thật sự HA?
> Thử. Tắt instance, chặn một AZ, ép database failover trong môi trường giống production, đo tỷ lệ lỗi và thời gian hồi phục, so với SLO.

## Key takeaways

- HA = không single point of failure, lỗi thì tự phục hồi nhanh.
- Mọi tầng đều cần hai AZ: traffic, compute, database, cache, NAT.
- Health check đúng và app stateless quan trọng ngang với việc thêm instance.
- Failover database đứt connection: app phải biết kết nối lại.
- HA khác Fault Tolerance, khác backup, khác DR.

## Checklist tự ôn

- [ ] Tôi tính được availability của hai thành phần nối tiếp và song song.
- [ ] Tôi phân biệt được Multi-AZ instance, Multi-AZ cluster, Aurora replica và Read Replica.
- [ ] Tôi biết vì sao phải bật ELB health check cho ASG.
- [ ] Tôi liệt kê được việc app phải làm khi database failover.
- [ ] Tôi giải thích được NAT zonal và regional khác nhau thế nào.

## Tham khảo

- [Failing over a Multi-AZ DB instance](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.Failover.html)
- [Multi-AZ DB cluster deployments](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/multi-az-db-clusters-concepts.html)
- [High availability for Amazon Aurora](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.AuroraHighAvailability.html)
- [How Elastic Load Balancing works](https://docs.aws.amazon.com/elasticloadbalancing/latest/userguide/how-elastic-load-balancing-works.html)
- [Health check grace period](https://docs.aws.amazon.com/autoscaling/ec2/userguide/health-check-grace-period.html)
- [Regional NAT gateways](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html)

## Xem tiếp / Liên kết liên quan

- **Bài trước:** [README.md](./README.md) · **Bài sau:** [02-fault-tolerance.md](./02-fault-tolerance.md)
- [07-disaster-recovery.md](./07-disaster-recovery.md)
- [ELB và Auto Scaling](../02-core-services/08-elb-and-auto-scaling.md)
- [RDS và Aurora](../02-core-services/04-rds-aurora.md)
