---
title: "Scalability: tìm điểm nghẽn và chuyển nó đi"
status: done
---

# Scalability: tìm điểm nghẽn và chuyển nó đi

> [!summary]
> Mỗi hệ thống luôn có đúng một chỗ nghẽn trước. Thêm máy ở chỗ khác không có tác dụng, đôi khi còn làm chỗ nghẽn nặng hơn. Tầng web gần như luôn dễ mở rộng, tầng đọc mở rộng bằng bản sao, tầng ghi mới là bài toán thật vì phải chia dữ liệu ra.

## Mục lục

- [Theo dõi một hệ thống lớn dần](#theo-dõi-một-hệ-thống-lớn-dần)
- [Lên hay ra](#lên-hay-ra)
- [Tầng compute](#tầng-compute)
- [Scale đọc](#scale-đọc)
- [Scale ghi](#scale-ghi)
- [Các trần cần biết](#các-trần-cần-biết)
- [Đợt tăng đột ngột](#đợt-tăng-đột-ngột)
- [Cái giá](#cái-giá)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Theo dõi một hệ thống lớn dần

Một ứng dụng thương mại, con số minh hoạ:

| Tải | Nghẽn ở đâu | Việc làm |
|---|---|---|
| 50 request/giây | Không đâu cả | Một máy, một database |
| 500 | CPU của app | ALB và nhiều máy, session ra ngoài |
| 2.000 | Database: CPU do đọc | Thêm index, rồi cache, rồi read replica |
| 5.000 | Database: số kết nối | Pool, RDS Proxy |
| 10.000 | Database: ghi | Gộp batch, đưa việc phụ qua queue |
| 50.000 | Writer lớn nhất cũng không đủ | Tách theo miền, sharding, DynamoDB |

Điểm đáng chú ý ở dòng thứ hai sang thứ ba: thêm máy app **làm database chết nhanh hơn**. Khi scale một tầng, luôn hỏi tầng sau nó chịu được bao nhiêu.

Định luật Little giúp tính nhanh: *số việc đang xử lý = tốc độ đến × thời gian xử lý*. 2.000 request mỗi giây, mỗi cái giữ kết nối database 20 ms, cần 40 kết nối. Truy vấn chậm lên 200 ms thì cần 400, và pool cạn dù tải không đổi. Làm nhanh hơn chính là một cách scale.

## Lên hay ra

| | Scaling up | Scaling out |
|---|---|---|
| Cách làm | Đổi instance, class lớn hơn | Thêm instance, replica, partition |
| Trần | Loại lớn nhất có sẵn | Rất cao |
| Gián đoạn | Đổi loại EC2 phải stop rồi start | Không, nếu stateless |
| Yêu cầu thiết kế | Gần như không | Stateless, cân bằng tải |
| Khi hợp | App khó tách, database ghi, cần nhanh | Web, API, worker |

Hệ thống **scalable** nhưng phải bấm tay thì chưa **elastic**.

Máy to hơn không phải là giải pháp kém. Với database quan hệ, đổi instance class trong một cửa sổ ngắn thường rẻ hơn vài tháng làm sharding. Chỉ cần biết rõ mình đang mua thời gian.

## Tầng compute

ASG có ba số: `min`, `desired`, `max`. Policy thay đổi `desired`.

| Loại scaling | Cách hoạt động | Khi dùng |
|---|---|---|
| Target tracking | Giữ một metric quanh giá trị đích | Mặc định nên chọn |
| Step | Bậc thang theo mức vượt alarm | Muốn phản ứng mạnh khi vượt nhiều |
| Simple | Một hành động, chờ cooldown | Kiểu cũ |
| Scheduled | Theo lịch | Biết trước giờ cao điểm |
| Predictive | Học lịch sử, scale trước | Tải lặp theo ngày, tuần, app khởi động chậm |

Metric tốt phải **giảm khi thêm instance**: CPU trung bình, `ALBRequestCountPerTarget`, backlog mỗi worker. Tổng số request của ALB là metric kém vì thêm máy không làm nó giảm.

```json
{
  "PredefinedMetricSpecification": {
    "PredefinedMetricType": "ALBRequestCountPerTarget",
    "ResourceLabel": "app/web/0123456789abcdef/targetgroup/web/0123456789abcdef"
  },
  "TargetValue": 800
}
```

Scale chậm thường do instance khởi động lâu:

- **AMI nướng sẵn** thay vì cài mọi thứ trong user data.
- **Warm pool**: giữ instance đã khởi tạo ở trạng thái dừng để đưa vào nhanh.
- **Instance warmup**: chưa tính metric của instance mới cho tới khi nó sẵn sàng.

Worker đọc SQS không nên scale theo CPU. Dùng **backlog mỗi instance**:

`backlog mỗi instance = ApproximateNumberOfMessagesVisible / số instance đang chạy`

Giá trị đích = latency chấp nhận / thời gian xử lý một message. Ví dụ mỗi message 0,2 giây, chấp nhận chờ 60 giây, thì mỗi instance (một luồng) được tồn khoảng 300 message.

```mermaid
flowchart LR
    P["Producer tăng đột biến"] --> Q["SQS"]
    Q --> W["Worker ASG"]
    Q --> M["CloudWatch metric backlog mỗi instance"]
    M --> S["Target tracking"]
    S -->|"thêm hoặc bớt worker"| W
    W --> DB[("Database")]
```

Chặn trên bằng `max` để worker không dội sập database phía sau.

- **ECS Service Auto Scaling** thay đổi số task (target tracking, step, scheduled). Nếu chạy trên EC2 còn phải scale cả cluster (capacity provider). Fargate thì không.
- **Lambda** tự thêm execution environment theo số request đồng thời. Concurrency mặc định của account là 1.000 mỗi Region (tăng được). Mỗi function thêm được tối đa 1.000 execution environment mỗi 10 giây.
- **Concurrency ≈ request mỗi giây × thời lượng (giây)**. 500 rps × 0,4 giây = 200.
- Timeout tối đa của Lambda function là **30 phút** (1.800 giây). Tài liệu và đề soạn trước thay đổi này có thể vẫn coi 15 phút là mốc. Việc lâu hơn 30 phút không hợp với function thường: xét ECS, Fargate, AWS Batch, hoặc chia bước bằng Step Functions hay Lambda durable functions.

## Scale đọc

| Cách | Đặc điểm |
|---|---|
| Read Replica (RDS) | Bất đồng bộ, tới 15 replica tùy engine, app phải tự tách đọc |
| Aurora Replica | Tới 15, chung storage, có **reader endpoint**, auto scaling replica |
| ElastiCache | Giảm số query lặp lại |
| DAX | Cache riêng cho DynamoDB |

Replica có **lag**: vừa ghi xong đọc lại từ replica có thể thấy dữ liệu cũ. Đọc cần mới nhất thì đọc từ writer.

Trước khi thêm replica, thử cache cho phần đọc lặp lại và sửa các truy vấn nặng nhất. Thường 5 câu truy vấn chiếm phần lớn tải.

## Scale ghi

Đọc thì bản sao nào trả lời cũng được. Ghi thì hai nơi cùng nhận sẽ phải thống nhất với nhau, và chi phí thống nhất ăn mất phần lợi. Cách duy nhất thoát ra là để **mỗi phần dữ liệu có một chủ riêng**.

Thêm Read Replica **không** tăng khả năng ghi. Các hướng:

1. Scale up writer (nhanh, có trần).
2. Giảm ghi: gom batch, đệm bằng SQS hoặc Kinesis.
3. Chia dữ liệu: functional partitioning (tách bảng theo miền) hoặc sharding.
4. Dùng engine chia sẵn: DynamoDB, Aurora PostgreSQL Limitless Database, Aurora DSQL.

**Aurora Serverless v2** co giãn compute theo ACU (bước 0,5), tối đa 384 ACU với các phiên bản engine mới, và có thể về 0 ACU (auto-pause) với phiên bản hỗ trợ. Nó scale **capacity của instance**, không biến một writer thành nhiều writer.

Nhiều instance app hoặc Lambda mở quá nhiều connection: dùng **RDS Proxy** để gom.

Khi chia dữ liệu, chọn khoá chia là quyết định khó sửa nhất. Khoá tốt thoả hai điều: tải chia đều, và phần lớn truy vấn chỉ cần một shard. `tenantId` thoả điều hai nhưng một khách khổng lồ phá vỡ điều một. Cái mất là JOIN và transaction xuyên shard, cùng unique constraint toàn cục.

- Dữ liệu chia theo **partition key**. Một partition chịu tới khoảng 3.000 RCU và 1.000 WCU. Key dồn vào một giá trị tạo **hot partition** dù bảng còn dư capacity.
- **On-demand**: không khai báo capacity. Bảng mới sẵn sàng ngay cho 4.000 WCU và 12.000 RCU (warm throughput), đáp ứng tức thì tới gấp đôi đỉnh trước đó. Tăng vượt quá mức đó quá nhanh có thể bị throttle. Biết trước sự kiện lớn thì pre-warm.
- **Provisioned + auto scaling**: rẻ hơn khi tải ổn định, phản ứng theo phút.

Vì vậy đừng lấy `status` hay ngày hôm nay làm partition key. Dùng key có nhiều giá trị phân bố đều như `userId`, `orderId`, và thêm hậu tố shard khi một key vẫn nóng.

```js
// Write sharding cho bộ đếm nóng: ghi rải 10 key, đọc thì cộng lại
const SHARDS = 10;
const writeKey = (date) => `clicks#${date}#${Math.floor(Math.random() * SHARDS)}`;
const readKeys = (date) => Array.from({ length: SHARDS }, (_, i) => `clicks#${date}#${i}`);
```

## Các trần cần biết

- **S3**: ít nhất 3.500 PUT/COPY/POST/DELETE và 11.000 GET/HEAD mỗi giây **cho mỗi prefix**. Rải object qua nhiều prefix để tăng tổng.
- **SQS Standard**: throughput gần như không giới hạn, thêm consumer là xong. FIFO có giới hạn theo partition, bật high throughput mode khi cần.
- **Kinesis Data Streams**: đơn vị là shard (ghi 1 MB/s hoặc 1.000 record/s, đọc 2 MB/s dùng chung). Chế độ on-demand tự lo shard.
- **EFS**: dung lượng tự co giãn. **EBS**: tăng dung lượng và hiệu năng được khi đang chạy, không tự co lại.
- **CloudFront**: đưa tải ra edge, origin nhận ít request hơn.

Quota của account cũng là trần. Auto Scaling đứng im lúc tải cao có khi chỉ vì hết quota vCPU. Xem Service Quotas và đặt alarm ở 80% từ trước.

## Đợt tăng đột ngột

Auto Scaling cần vài phút, đợt tăng thật chỉ cần vài giây. Có bốn cách lấp khoảng đó, thường dùng kết hợp: hấp thụ ở edge bằng cache, xếp hàng bằng queue, chuẩn bị trước theo lịch, và từ chối phần vượt quá.

```mermaid
flowchart LR
    C["Client"] --> CF["CloudFront"]
    CF -->|"tĩnh"| S3[("S3")]
    CF -->|"API"| GW["API Gateway"]
    GW --> L["Lambda nhận request"]
    L --> Q["SQS"]
    Q --> W["Lambda xử lý, có giới hạn concurrency"]
    W --> DDB[("DynamoDB on-demand")]
```

Request được nhận nhanh, xử lý theo tốc độ hạ nguồn chịu được. Với Lambda đọc SQS, đặt **maximum concurrency** trên event source mapping.

## Cái giá

| Yếu tố | Đánh đổi |
|---|---|
| Scale up | Đơn giản, có trần, cần restart |
| Scale out | Cần stateless và phân phối tải |
| Read replica | Dữ liệu trễ |
| Sharding | Query chéo shard và transaction khó |
| Serverless | Ít vận hành, có quota và cold start |

## Tình huống

**Tình huống:** Ảnh upload được xử lý bởi EC2 đọc SQS. Giờ cao điểm backlog tăng vọt dù CPU chỉ 30% vì worker chủ yếu chờ I/O.
**Đáp án đúng:** Target tracking theo backlog mỗi instance.
**Vì sao:** CPU không phản ánh lượng việc đang chờ.

**Tình huống:** Hệ thống đặt vé mở bán đúng 9:00, app khởi động mất vài phút.
**Đáp án đúng:** Scheduled scaling tăng capacity trước 9:00, kết hợp target tracking. Pre-warm bảng DynamoDB nếu dùng.
**Vì sao:** Scale phản ứng luôn đến sau spike.

**Tình huống:** Aurora writer CPU cao do báo cáo chạy `SELECT` nặng.
**Đáp án đúng:** Thêm Aurora Replica và trỏ báo cáo vào reader (custom endpoint nếu muốn tách riêng).
**Vì sao:** Đây là tải đọc, không cần sharding hay đổi engine.

## Câu hỏi phỏng vấn

> [!question]- Scalability khác elasticity?
> Scalability là khả năng xử lý nhiều hơn khi thêm tài nguyên. Elasticity là tự thêm bớt tài nguyên theo nhu cầu, kể cả co lại để tiết kiệm.

> [!question]- Vì sao scale ghi khó hơn scale đọc?
> Đọc có thể phục vụ từ nhiều bản sao. Ghi phải giữ nhất quán, nên muốn thêm nơi ghi phải chia dữ liệu hoặc giải quyết xung đột.

> [!question]- Hot partition là gì, xử lý sao?
> Một partition key nhận phần lớn traffic nên chạm trần của partition. Đổi thiết kế key, thêm hậu tố shard, hoặc đặt cache cho phần đọc.

> [!question]- Autoscaling không theo kịp spike thì làm gì?
> Đệm bằng queue, cache ở edge, scale theo lịch hoặc predictive, rút ngắn thời gian khởi động, giữ dư capacity, và giới hạn tải (throttling) để bảo vệ hệ thống.

## Tham khảo

- [Amazon EC2 Auto Scaling user guide](https://docs.aws.amazon.com/autoscaling/ec2/userguide/what-is-amazon-ec2-auto-scaling.html)
- [Scaling based on Amazon SQS](https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-using-sqs-queue.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [DynamoDB warm throughput](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/warm-throughput.html)
- [Aurora Serverless v2](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2.how-it-works.html)
- [Best practices for S3 performance](https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html)
