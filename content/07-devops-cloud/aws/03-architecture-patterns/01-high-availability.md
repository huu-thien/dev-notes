---
title: "High Availability: loại bỏ điểm chết ở từng tầng"
status: done
---

# High Availability: loại bỏ điểm chết ở từng tầng

> [!summary]
> Hệ thống có tính sẵn sàng cao khi hỏng một thành phần thì dịch vụ vẫn chạy hoặc tự phục hồi sau một khoảng ngắn, không cần ai thức dậy. Cách làm là đi dọc đường của request, hỏi ở từng chặng "cái này chết thì sao", và sửa cho tới khi câu trả lời luôn là "cái khác thay". Phần hay bị bỏ sót không phải máy chủ mà là NAT, DNS cache, session và kết nối database.

## Mục lục

- [Con số đứng sau chữ "sẵn sàng"](#con-số-đứng-sau-chữ-sẵn-sàng)
- [Đi dọc đường của request](#đi-dọc-đường-của-request)
- [Thay đổi là nguyên nhân số một](#thay-đổi-là-nguyên-nhân-số-một)
- [AZ nửa sống nửa chết](#az-nửa-sống-nửa-chết)
- [Cái giá](#cái-giá)
- [Chứng minh bằng diễn tập](#chứng-minh-bằng-diễn-tập)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Con số đứng sau chữ "sẵn sàng"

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

Áp công thức vào một hệ thống thật. Request đi qua ALB (99,99%), app (99,95%), database (99,95%) và gọi đồng bộ một API thanh toán bên ngoài (99,5%):

```text
0,9999 × 0,9995 × 0,9995 × 0,995 = 0,9939  →  ngừng khoảng 53 giờ mỗi năm
```

Đổ tiền vào database Multi-AZ tốt hơn chỉ đổi con số thứ tư sau dấu phẩy. Đưa API thanh toán ra khỏi luồng đồng bộ thì từ 99,39% lên 99,89%. Hãy tính trước khi quyết định đầu tư vào đâu.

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

## Đi dọc đường của request

### Load balancer

- **ALB** bắt buộc bật ít nhất hai AZ. Mỗi AZ có một node của load balancer.
- **Cross-zone load balancing** (chia đều cho target ở mọi AZ): ALB luôn bật ở cấp load balancer (có thể tắt ở cấp target group). NLB và Gateway Load Balancer **tắt mặc định**.
- Khi NLB tắt cross-zone và số target mỗi AZ lệch nhau, target ở AZ ít instance phải nhận nhiều traffic hơn.
- **Health check** quyết định target nào nhận traffic. Check quá nông (chỉ TCP) bỏ sót app treo. Check quá sâu (gọi cả database) khiến một lỗi database làm **mọi** target bị đánh unhealthy cùng lúc.

Mức hợp lý là `/health` chỉ kiểm tra bản thân process còn phục vụ được request. Trạng thái của dependency theo dõi bằng metric và alarm riêng.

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

### Compute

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

Tự phục hồi mất thời gian: phát hiện (vài lần health check trượt), tạo máy, boot, qua health check. Tổng thường từ 3 tới 10 phút. Trong lúc đó các máy còn lại phải gánh nổi. Vì vậy "min bằng 2" chưa nói lên điều gì, câu cần hỏi là *mất một nửa số máy thì phần còn lại có chịu được giờ cao điểm không*. Cách tính ở [Fault Tolerance](./02-fault-tolerance.md).

### State

Instance bất kỳ phải phục vụ được request bất kỳ.

| State | Đừng để ở | Đẩy sang |
|---|---|---|
| Session đăng nhập | RAM của process | ElastiCache (có replica), DynamoDB, hoặc token ký sẵn |
| File upload | Ổ đĩa instance | S3 |
| File dùng chung | EBS của một instance | EFS hoặc FSx |
| Job đang chờ | Mảng trong RAM | SQS |
| Cron duy nhất | `setInterval` trên một máy | EventBridge Scheduler |

Sticky session ở ALB chỉ giữ người dùng ở cùng target. Instance chết thì session trong RAM vẫn mất.

### Database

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

### Phần hay bị quên

- **ElastiCache** (Valkey, Redis OSS): bật replica và Multi-AZ automatic failover. **Memcached không sao chép**, node chết là mất phần cache đó.
- **S3** (trừ One Zone) và **EFS Regional** lưu dữ liệu trên nhiều AZ sẵn. **EBS volume nằm trong một AZ**, muốn sang AZ khác phải tạo từ snapshot.
- **NAT gateway** kiểu zonal chỉ sống trong một AZ. Cách kinh điển: mỗi AZ một NAT gateway và route table private của AZ nào trỏ về NAT của AZ đó.
- Từ 11/2025 có thêm **regional NAT gateway**: một NAT gateway tự mở rộng theo các AZ có workload. Việc mở rộng sang AZ mới không tức thời, và loại này không hỗ trợ private NAT. Đề thi có thể vẫn theo mô hình "một NAT mỗi AZ".

Ngoài hạ tầng còn vài điểm chết chung không nằm trên sơ đồ: chứng chỉ hết hạn, secret bị xoay mà app không đọc lại, một DNS record trỏ sai, một file cấu hình được mọi máy đọc lúc khởi động. Chúng làm hỏng tất cả AZ cùng lúc, nên thêm AZ không giúp gì.

## Thay đổi là nguyên nhân số một

Phần cứng hỏng hiếm hơn nhiều so với một lần deploy lỗi. Bản mới có bug lên cả ba AZ cùng lúc thì Multi-AZ vô nghĩa. Vì vậy HA gồm cả cách deploy: đưa bản mới tới một phần nhỏ trước, theo dõi tỉ lệ lỗi, tự quay lại khi alarm kêu, và thay đổi schema phải tương thích với cả bản cũ lẫn bản mới để còn quay lại được.

## AZ nửa sống nửa chết

Khi một AZ bị suy giảm kiểu "nửa sống nửa chết" (health check vẫn qua nhưng latency cao), **zonal shift** của Amazon Application Recovery Controller cho phép rút load balancer khỏi AZ đó bằng một thao tác. **Zonal autoshift** để AWS tự làm khi phát hiện vấn đề. Cả hai chỉ an toàn nếu các AZ còn lại đủ capacity.

Dấu hiệu nhận ra: tỉ lệ lỗi tổng khoảng 20 tới 35% và không về 0 cũng không lên 100. Tách metric theo AZ sẽ thấy một AZ gần như hỏng hết. Không tách sẵn thì mất rất nhiều thời gian mới nhận ra.

## Cái giá

| Yếu tố | Đánh đổi khi tăng HA |
|---|---|
| Chi phí | Thêm instance dự phòng, standby database, NAT mỗi AZ |
| Latency ghi | Sao chép đồng bộ phải chờ bản ở AZ khác xác nhận |
| Traffic liên AZ | Có phí data transfer ở một số đường |
| Độ phức tạp | Phải stateless, phải chỉnh health check, phải tập failover |

## Chứng minh bằng diễn tập

Kiến trúc trên giấy luôn chịu được mất một AZ. Thử thật để biết: terminate một máy giữa giờ có tải, ép database failover, chặn mạng một AZ bằng **AWS Fault Injection Service**. Đo tỉ lệ lỗi và số giây tới khi hồi phục. Lần đầu gần như luôn lòi ra thứ gì đó, thường là connection pool không chịu bỏ kết nối chết.

## Tình huống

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

## Tham khảo

- [Failing over a Multi-AZ DB instance](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.Failover.html)
- [Multi-AZ DB cluster deployments](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/multi-az-db-clusters-concepts.html)
- [High availability for Amazon Aurora](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.AuroraHighAvailability.html)
- [How Elastic Load Balancing works](https://docs.aws.amazon.com/elasticloadbalancing/latest/userguide/how-elastic-load-balancing-works.html)
- [Health check grace period](https://docs.aws.amazon.com/autoscaling/ec2/userguide/health-check-grace-period.html)
- [Regional NAT gateways](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html)
