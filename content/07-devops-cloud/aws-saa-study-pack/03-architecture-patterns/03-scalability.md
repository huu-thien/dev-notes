---
title: "Scalability"
status: done
---

# Scalability

> [!summary] Tóm tắt 30 giây
> - **Scaling up (vertical)**: máy to hơn, có trần, thường phải khởi động lại. **Scaling out (horizontal)**: thêm máy, cần app stateless.
> - **Elasticity** = tự co giãn **cả lên lẫn xuống** theo nhu cầu.
> - Mỗi tầng scale một kiểu: compute thêm bản sao, đọc database thêm replica hoặc cache, ghi database phải **chia dữ liệu** (partition, shard).
> - Queue cho phép tầng sau scale theo backlog thay vì bị tầng trước đè chết.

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

- Chọn đúng loại scaling policy cho Auto Scaling.
- Phân biệt scale đọc và scale ghi.
- Biết trần và đơn vị scale của DynamoDB, S3, Lambda, SQS.
- Nhận ra khi scale một tầng chỉ dời bottleneck sang tầng khác.

## Practical understanding

### Vertical, horizontal, elasticity

| | Scaling up | Scaling out |
|---|---|---|
| Cách làm | Đổi instance, class lớn hơn | Thêm instance, replica, partition |
| Trần | Loại lớn nhất có sẵn | Rất cao |
| Gián đoạn | Đổi loại EC2 phải stop rồi start | Không, nếu stateless |
| Yêu cầu thiết kế | Gần như không | Stateless, cân bằng tải |
| Khi hợp | App khó tách, database ghi, cần nhanh | Web, API, worker |

Hệ thống **scalable** nhưng phải bấm tay thì chưa **elastic**.

### Auto Scaling cho EC2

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

### Scale theo backlog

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

### Container và serverless

- **ECS Service Auto Scaling** thay đổi số task (target tracking, step, scheduled). Nếu chạy trên EC2 còn phải scale cả cluster (capacity provider). Fargate thì không.
- **Lambda** tự thêm execution environment theo số request đồng thời. Concurrency mặc định của account là 1.000 mỗi Region (tăng được). Mỗi function thêm được tối đa 1.000 execution environment mỗi 10 giây.
- **Concurrency ≈ request mỗi giây × thời lượng (giây)**. 500 rps × 0,4 giây = 200.
- Timeout tối đa của Lambda function là **30 phút** (1.800 giây). Tài liệu và đề soạn trước thay đổi này có thể vẫn coi 15 phút là mốc. Việc lâu hơn 30 phút không hợp với function thường: xét ECS, Fargate, AWS Batch, hoặc chia bước bằng Step Functions hay Lambda durable functions.

### Scale đọc database

| Cách | Đặc điểm |
|---|---|
| Read Replica (RDS) | Bất đồng bộ, tới 15 replica tùy engine, app phải tự tách đọc |
| Aurora Replica | Tới 15, chung storage, có **reader endpoint**, auto scaling replica |
| ElastiCache | Giảm số query lặp lại |
| DAX | Cache riêng cho DynamoDB |

Replica có **lag**: vừa ghi xong đọc lại từ replica có thể thấy dữ liệu cũ. Đọc cần mới nhất thì đọc từ writer.

### Scale ghi database

Thêm Read Replica **không** tăng khả năng ghi. Các hướng:

1. Scale up writer (nhanh, có trần).
2. Giảm ghi: gom batch, đệm bằng SQS hoặc Kinesis.
3. Chia dữ liệu: functional partitioning (tách bảng theo miền) hoặc sharding.
4. Dùng engine chia sẵn: DynamoDB, Aurora PostgreSQL Limitless Database, Aurora DSQL.

**Aurora Serverless v2** co giãn compute theo ACU (bước 0,5), tối đa 256 ACU ở platform version mới, và có thể về 0 ACU (auto-pause) với phiên bản hỗ trợ. Nó scale **capacity của instance**, không biến một writer thành nhiều writer.

Nhiều instance app hoặc Lambda mở quá nhiều connection: dùng **RDS Proxy** để gom.

### DynamoDB

- Dữ liệu chia theo **partition key**. Một partition chịu tới khoảng 3.000 RCU và 1.000 WCU. Key dồn vào một giá trị tạo **hot partition** dù bảng còn dư capacity.
- **On-demand**: không khai báo capacity. Bảng mới sẵn sàng ngay cho 4.000 WCU và 12.000 RCU (warm throughput), đáp ứng tức thì tới gấp đôi đỉnh trước đó. Tăng vượt quá mức đó quá nhanh có thể bị throttle. Biết trước sự kiện lớn thì pre-warm.
- **Provisioned + auto scaling**: rẻ hơn khi tải ổn định, phản ứng theo phút.

❌ Partition key là `status` (vài giá trị) hoặc ngày hôm nay.
✅ Key có nhiều giá trị phân bố đều như `userId`, `orderId`. Key nóng thì thêm hậu tố shard.

```js
// Write sharding cho bộ đếm nóng: ghi rải 10 key, đọc thì cộng lại
const SHARDS = 10;
const writeKey = (date) => `clicks#${date}#${Math.floor(Math.random() * SHARDS)}`;
const readKeys = (date) => Array.from({ length: SHARDS }, (_, i) => `clicks#${date}#${i}`);
```

### Storage, streaming, edge

- **S3**: ít nhất 3.500 PUT/COPY/POST/DELETE và 11.000 GET/HEAD mỗi giây **cho mỗi prefix**. Rải object qua nhiều prefix để tăng tổng.
- **SQS Standard**: throughput gần như không giới hạn, thêm consumer là xong. FIFO có giới hạn theo partition, bật high throughput mode khi cần.
- **Kinesis Data Streams**: đơn vị là shard (ghi 1 MB/s hoặc 1.000 record/s, đọc 2 MB/s dùng chung). Chế độ on-demand tự lo shard.
- **EFS**: dung lượng tự co giãn. **EBS**: tăng dung lượng và hiệu năng được khi đang chạy, không tự co lại.
- **CloudFront**: đưa tải ra edge, origin nhận ít request hơn.

### Kiến trúc mẫu chịu spike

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

## Trade-offs

| Yếu tố | Đánh đổi |
|---|---|
| Scale up | Đơn giản, có trần, cần restart |
| Scale out | Cần stateless và phân phối tải |
| Read replica | Dữ liệu trễ |
| Sharding | Query chéo shard và transaction khó |
| Serverless | Ít vận hành, có quota và cold start |

## Lỗi thường gặp

❌ App chậm thì tăng `max` của ASG.
✅ Xem metric từng tầng trước. Nghẽn ở database thì thêm app chỉ tạo thêm connection.

❌ Chỉ có scale out, quên scale in.
✅ Elasticity gồm cả co lại. Target tracking lo cả hai chiều.

❌ `max` bằng `desired` rồi thắc mắc sao không scale.
✅ Đặt `max` đủ lớn và kiểm tra service quota (vCPU của EC2, concurrency của Lambda).

❌ Scale theo metric memory mà không cài gì.
✅ EC2 không gửi metric memory sẵn, cần CloudWatch agent.

## Exam focus

### Must know for exam

- Ưu tiên scale out, cần stateless.
- Target tracking là lựa chọn đơn giản nhất, scheduled cho giờ cao điểm biết trước, predictive cho chu kỳ lặp.
- Worker SQS scale theo backlog mỗi instance.
- Read Replica không giải quyết nghẽn ghi.
- DynamoDB on-demand cho tải không đoán được, partition key quyết định hiệu năng.

### Important

- Aurora reader endpoint và replica auto scaling.
- Aurora Serverless v2 cho tải dao động.
- Warm pool cho app khởi động chậm.
- Quota concurrency của Lambda dùng chung trong account và Region.

### Nice to know

- Aurora Limitless Database, Aurora DSQL.
- Kinesis enhanced fan-out.

> Cần verify lại theo AWS official docs mới nhất: quota và trần dung lượng thay đổi thường xuyên.

### Decision framework

1. Tầng nào nghẽn? Đọc hay ghi?
2. Tải đoán được (scheduled, predictive) hay không (target tracking, on-demand)?
3. Spike có thể xếp hàng không? Có thì đặt queue.
4. Hạ nguồn chịu được bao nhiêu? Đặt giới hạn concurrency.

## Common traps

### Trap: ELB tự scale instance

Load balancer chỉ phân phối. Thêm bớt instance là việc của Auto Scaling.

### Trap: SQS tự scale consumer

Queue chỉ giữ message. EC2 worker cần scaling policy riêng. Lambda thì event source mapping tự tăng.

### Trap: Scaling up luôn sai

Database quan hệ đang nghẽn ghi, cần giải pháp nhanh, không sửa code: scale up writer là đáp án hợp lý.

## Mini scenario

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

## Key takeaways

- Scale out cần stateless.
- Đọc scale bằng bản sao và cache, ghi scale bằng chia dữ liệu.
- Metric scale phải phản ánh đúng lượng việc trên mỗi đơn vị.
- Queue biến spike thành backlog xử lý dần.
- Luôn biết trần: quota, partition, connection.

## Checklist tự ôn

- [ ] Tôi chọn được giữa target tracking, scheduled, predictive.
- [ ] Tôi tính được backlog mỗi instance chấp nhận được.
- [ ] Tôi giải thích được hot partition.
- [ ] Tôi tính được Lambda concurrency từ rps và thời lượng.
- [ ] Tôi biết vì sao Read Replica không giúp ghi.

## Tham khảo

- [Amazon EC2 Auto Scaling user guide](https://docs.aws.amazon.com/autoscaling/ec2/userguide/what-is-amazon-ec2-auto-scaling.html)
- [Scaling based on Amazon SQS](https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-using-sqs-queue.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [DynamoDB warm throughput](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/warm-throughput.html)
- [Aurora Serverless v2](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2.how-it-works.html)
- [Best practices for S3 performance](https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html)

## Xem tiếp / Liên kết liên quan

- **Bài trước:** [02-fault-tolerance.md](./02-fault-tolerance.md) · **Bài sau:** [04-performance-efficiency.md](./04-performance-efficiency.md)
- [ELB và Auto Scaling](../02-core-services/08-elb-and-auto-scaling.md)
- [DynamoDB](../02-core-services/05-dynamodb.md)
- [So sánh Lambda, ECS, EC2](../04-comparison-guides/04-lambda-vs-ecs-vs-ec2.md)
