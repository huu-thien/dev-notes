---
title: Elastic Load Balancing và EC2 Auto Scaling
status: done
---

# Elastic Load Balancing và EC2 Auto Scaling

> [!summary] Tóm tắt 30 giây
> - **ALB** (L7: HTTP, gRPC, routing theo nội dung), **NLB** (L4: TCP/UDP/TLS, IP tĩnh, độ trễ rất thấp), **GWLB** (chèn appliance bảo mật). CLB là thế hệ cũ.
> - **Auto Scaling group (ASG)** giữ số instance trong khoảng min/desired/max, tự thay instance hỏng, scale theo policy. Dùng **launch template** (launch configuration đã deprecated).
> - HA = ALB/NLB + ASG trải **ít nhất 2 AZ** + ứng dụng **stateless**.
> - Policy: **target tracking** (mặc định nên dùng), step, simple, scheduled, predictive.
> - Cross-zone: ALB bật sẵn; NLB và GWLB **tắt sẵn**.

## Mục lục

- [Mục tiêu học](#mục-tiêu-học)
- [Các loại load balancer](#các-loại-load-balancer)
- [Listener, rule và target group](#listener-rule-và-target-group)
- [Health check, draining, stickiness](#health-check-draining-stickiness)
- [Cross-zone load balancing](#cross-zone-load-balancing)
- [TLS và bảo mật](#tls-và-bảo-mật)
- [Auto Scaling group](#auto-scaling-group)
- [Scaling policy](#scaling-policy)
- [Vòng đời, warm pool và cập nhật](#vòng-đời-warm-pool-và-cập-nhật)
- [Global Accelerator so sánh ngắn](#global-accelerator-so-sánh-ngắn)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Exam focus](#exam-focus)
- [Mini scenarios](#mini-scenarios)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)

## Mục tiêu học

- Chọn đúng load balancer.
- Cấu hình ASG đạt HA và scale đúng tín hiệu.
- Hiểu health check, draining, lifecycle để deploy không downtime.

## Các loại load balancer

| | ALB | NLB | GWLB |
|---|---|---|---|
| Tầng | 7 | 4 | 3 (gói IP) |
| Protocol | HTTP, HTTPS, HTTP/2, gRPC, WebSocket | TCP, UDP, TCP_UDP, TLS, QUIC | IP qua GENEVE (cổng 6081) |
| Địa chỉ | DNS name, IP thay đổi | **IP tĩnh mỗi AZ**, gắn Elastic IP | Qua GWLB endpoint |
| Routing | Host, path, header, query, method, IP nguồn | Flow hash theo kết nối | Flow hash 5-tuple |
| Giữ IP nguồn | Header `X-Forwarded-For` | Có thể giữ IP client | Trong suốt |
| Security group | Có | Có (**phải gắn lúc tạo**) | Không |
| Target | instance, IP, Lambda | instance, IP, ALB | instance, IP |
| Dùng cho | Web, microservice, container | Hiệu năng cực cao, non-HTTP, PrivateLink, IP cố định | Firewall, IDS/IPS bên thứ ba |

- Cần **cả** IP tĩnh **và** routing theo path: đặt **NLB trước ALB** (target type `alb`).
- **Classic Load Balancer** chỉ còn cho hệ cũ; đề thi hiếm khi chọn.
- Cuối 2026 AWS ra thêm **ELB for Envoy** (chạy Envoy managed); chưa thuộc trọng tâm SAA.

Mọi load balancer **internet-facing** hoặc **internal**; target chỉ cần private IP.

## Listener, rule và target group

```mermaid
flowchart LR
  C["Client"] --> L["Listener HTTPS 443"]
  L -->|"/api/*"| T1["Target group API"]
  L -->|"host admin.example.com"| T2["Target group Admin"]
  L -->|"mac dinh"| T3["Target group Web"]
  T1 --> I1["AZ a"]
  T1 --> I2["AZ b"]
```

Action của ALB rule: `forward` (kèm **weighted target group** cho blue/green, canary), `redirect` (HTTP→HTTPS), `fixed-response`, `authenticate-cognito`, `authenticate-oidc`, `jwt-validation`. ALB còn viết lại được host/URL bằng transform.

```bash
aws elbv2 create-rule --listener-arn "$LISTENER" --priority 10 \
  --conditions Field=path-pattern,Values='/api/*' \
  --actions Type=forward,TargetGroupArn="$TG_API"
```

Thuật toán ALB: round robin (mặc định), least outstanding requests, weighted random. NLB: flow hash — một kết nối TCP dính một target suốt đời kết nối.

## Health check, draining, stickiness

- **Health check** theo target group: protocol, path, mã trả về, interval, ngưỡng healthy/unhealthy.
- **Deregistration delay** (connection draining): mặc định 300 s, chờ request đang chạy xong trước khi gỡ target. Request ngắn thì giảm xuống để deploy nhanh.
- **Slow start** (ALB): tăng dần traffic cho target mới.
- **Sticky session**: cookie của ALB (`AWSALB`) hoặc của ứng dụng. Tiện nhưng làm lệch tải; tốt hơn là đưa session ra [ElastiCache](./16-elasticache-and-purpose-built-databases.md) hoặc DynamoDB.
- **Idle timeout** ALB mặc định 60 s (1–4000). Ứng dụng nên để keep-alive **dài hơn** con số này để tránh 502.

| Mã ALB trả | Thường do |
|---|---|
| 502 | Target đóng kết nối, response sai định dạng |
| 503 | Target group không có target đăng ký |
| 504 | Target không trả lời trong idle timeout, SG chặn |

> Health check nên phản ánh khả năng phục vụ, nhưng đừng gắn cứng vào dependency dùng chung: database chậm sẽ khiến **mọi** target unhealthy và ASG thay hàng loạt instance vô ích. Khi mọi target đều unhealthy, ELB "fail open" (gửi tới tất cả).

## Cross-zone load balancing

Ví dụ AZ a có 2 target, AZ b có 8 target:

| | Mỗi target AZ a | Mỗi target AZ b |
|---|---|---|
| Cross-zone bật | 10% | 10% |
| Cross-zone tắt | 25% | 6,25% |

- **ALB**: bật ở cấp load balancer (tắt được theo target group), không tính phí cross-AZ cho phần này.
- **NLB, GWLB**: tắt mặc định; bật lên thì trả phí data transfer giữa AZ.
- **Zonal shift** (ARC) rút traffic khỏi một AZ đang lỗi.

## TLS và bảo mật

- Chứng chỉ từ **ACM** (miễn phí, tự gia hạn), **SNI** cho nhiều domain trên một listener.
- TLS termination ở ALB/NLB; cần end-to-end thì dùng HTTPS target group, hoặc NLB TCP passthrough.
- **mTLS** trên ALB (và NLB từ 11/2026).
- **AWS WAF** gắn được vào ALB, không gắn NLB. **Shield Standard** bảo vệ sẵn.
- SG của target chỉ cho phép từ SG của load balancer.
- Access log ra S3; metric CloudWatch: `TargetResponseTime`, `HTTPCode_ELB_5XX_Count`, `UnHealthyHostCount`.

## Auto Scaling group

- **Launch template**: AMI, instance type, SG, IAM instance profile, user data, EBS; có version. Launch configuration đã ngừng phát triển; account tạo từ 01/10/2024 không tạo được nữa.
- **min / desired / max**.
- Subnet ở nhiều AZ; ASG tự **cân bằng AZ**.
- **Health check type**: `EC2` (mặc định) chỉ xét trạng thái instance; thêm **`ELB`** để instance bị LB đánh unhealthy cũng bị thay; còn có check EBS và VPC Lattice.
- **Health check grace period**: thời gian chờ instance boot trước khi xét (console mặc định 300 s).
- **Mixed instances policy**: trộn On-Demand và Spot, nhiều instance type, chiến lược `price-capacity-optimized`.

```yaml
Asg:
  Type: AWS::AutoScaling::AutoScalingGroup
  Properties:
    MinSize: "2"
    MaxSize: "10"
    VPCZoneIdentifier: [!Ref PrivateA, !Ref PrivateB]
    LaunchTemplate:
      LaunchTemplateId: !Ref Template
      Version: !GetAtt Template.LatestVersionNumber
    TargetGroupARNs: [!Ref TargetGroup]
    HealthCheckType: ELB
    HealthCheckGracePeriod: 120
```

> **Static stability:** cần 4 instance để chịu tải và muốn sống sót khi mất 1 AZ với 2 AZ thì đặt sẵn 4 mỗi AZ (min 8), không trông chờ scale lúc sự cố. Với 3 AZ chỉ cần 2 mỗi AZ (min 6) — rẻ hơn.

ASG không tính phí riêng; bạn trả cho EC2, EBS, CloudWatch.

## Scaling policy

| Policy | Cách hoạt động | Hợp với |
|---|---|---|
| **Target tracking** | Giữ metric quanh mục tiêu (CPU 50%, request mỗi target) | Mặc định |
| **Step** | Alarm vượt càng nhiều thì thêm càng nhiều | Kiểm soát chi tiết |
| **Simple** | Một alarm, một hành động, chờ cooldown (300 s) | Kiểu cũ |
| **Scheduled** | Theo lịch | Biết trước giờ cao điểm |
| **Predictive** | Dự báo từ lịch sử, scale trước | Chu kỳ lặp lại, boot lâu |

```bash
aws autoscaling put-scaling-policy --auto-scaling-group-name web \
  --policy-name cpu50 --policy-type TargetTrackingScaling \
  --target-tracking-configuration \
  '{"PredefinedMetricSpecification":{"PredefinedMetricType":"ASGAverageCPUUtilization"},"TargetValue":50}'
```

- **Instance warmup**: instance mới chưa được tính vào metric cho đến khi ấm, tránh scale quá tay.
- Chọn metric tỉ lệ với số instance. Worker đọc queue: dùng **backlog per instance** (`ApproximateNumberOfMessagesVisible` chia số instance), không dùng CPU. Xem [SQS](./11-sqs-sns-eventbridge.md).
- Memory không có sẵn trong metric EC2 — cần CloudWatch agent.
- **AWS Auto Scaling / Application Auto Scaling** scale cả ECS, DynamoDB, Aurora replica.

## Vòng đời, warm pool và cập nhật

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> PendingWait: lifecycle hook
  PendingWait --> InService
  InService --> Terminating
  Terminating --> TerminatingWait: lifecycle hook
  TerminatingWait --> [*]
```

- **Lifecycle hook**: tạm dừng để cài agent, đăng ký, hoặc đẩy log trước khi terminate.
- **Warm pool**: instance khởi tạo sẵn ở trạng thái Stopped/Hibernated/Running, rút ngắn scale-out cho ứng dụng boot lâu.
- **Instance refresh**: rolling replace khi đổi AMI/launch template, có min healthy percentage, checkpoint, rollback.
- **Termination policy mặc định**: cân bằng AZ trước, rồi ưu tiên instance dùng cấu hình cũ, rồi gần mốc tính tiền nhất. **Scale-in protection** giữ instance đang làm việc.

## Global Accelerator so sánh ngắn

| | ELB | Global Accelerator | CloudFront |
|---|---|---|---|
| Phạm vi | Một Region | Toàn cầu, nhiều Region | Toàn cầu |
| Địa chỉ | DNS / IP theo AZ | 2 anycast IP tĩnh | Domain (tuỳ chọn static IP) |
| Protocol | HTTP hoặc TCP/UDP | TCP/UDP | HTTP(S), WebSocket |
| Cache | Không | Không | Có |
| Đích | Instance, IP, Lambda | ALB, NLB, EC2, Elastic IP | Origin HTTP, S3 |

Game, VoIP, IoT cần IP cố định và failover Region nhanh → Global Accelerator. Nội dung web cần cache → [CloudFront](./12-cloudfront.md).

## Lỗi thường gặp

❌ ASG một AZ mà gọi là HA.
✅ Ít nhất 2 AZ cho cả ASG và load balancer.

❌ Health check type để `EC2`: app chết nhưng instance vẫn "healthy".
✅ Bật `ELB` health check.

❌ Grace period ngắn hơn thời gian boot → vòng lặp tạo rồi giết.
✅ Đặt đủ dài, hoặc dùng lifecycle hook.

❌ Session lưu trong memory instance.
✅ Đưa state ra ngoài.

❌ NLB cho yêu cầu routing theo path.
✅ ALB.

❌ Scale up instance type để giải quyết elasticity.
✅ Scale out.

## Exam focus

### Must know for exam

- ALB vs NLB vs GWLB theo từ khoá: path/host → ALB; static IP/TCP/UDP/triệu kết nối → NLB; appliance bên thứ ba → GWLB.
- ASG multi-AZ + ELB health check.
- Target tracking; scheduled cho tải biết trước; queue backlog cho worker.

### Important

- Cross-zone mặc định, deregistration delay, SNI, sticky session.

### Nice to know

- Warm pool, predictive scaling, instance refresh, mTLS, JWT validation.

## Mini scenarios

**Tình huống:** `/images` và `/api` về hai nhóm server, chịu mất một AZ, tải theo giờ.
**Đáp án đúng:** ALB path rule + hai ASG multi-AZ.
**Vì sao:** Routing L7 cộng HA cộng elasticity.

**Tình huống:** Đối tác yêu cầu allowlist IP cố định cho API TCP.
**Đáp án đúng:** NLB với Elastic IP mỗi AZ.
**Vì sao:** IP của ALB thay đổi.

**Tình huống:** Worker xử lý video lấy job từ SQS, hàng đợi dồn ứ nhưng CPU thấp do chờ I/O.
**Đáp án đúng:** Target tracking theo backlog per instance.
**Vì sao:** CPU không phản ánh khối lượng việc.

**Tình huống:** Ứng dụng mất 8 phút mới sẵn sàng, spike đến trong 2 phút.
**Đáp án đúng:** Warm pool, hoặc AMI bake sẵn cộng scheduled/predictive scaling.
**Vì sao:** Reactive scaling không kịp.

## Câu hỏi phỏng vấn

> [!question]- Deploy không downtime với ALB và ASG thế nào?
> Rolling bằng instance refresh, hoặc blue/green với hai target group và weighted forward; bật deregistration delay, ứng dụng xử lý SIGTERM để hoàn tất request.

> [!question]- Vì sao scale-in đôi khi làm rớt request?
> Instance bị terminate khi còn request. Cần draining, lifecycle hook cho worker, và scale-in protection cho job dài.

> [!question]- NLB giữ IP client ảnh hưởng gì tới SG?
> Target thấy IP client nên SG của target có thể phải mở theo dải client; dùng SG trên NLB và tham chiếu nó trong SG target để chỉ nhận traffic đi qua NLB.

## Checklist tự ôn

- [ ] Tôi chọn đúng ALB/NLB/GWLB.
- [ ] Tôi giải thích cross-zone và tính được phân bố.
- [ ] Tôi chọn đúng scaling policy và metric.
- [ ] Tôi biết lifecycle hook, warm pool, instance refresh để làm gì.

## Tham khảo

- [How Elastic Load Balancing works](https://docs.aws.amazon.com/elasticloadbalancing/latest/userguide/how-elastic-load-balancing-works.html)
- [ALB rule action types](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/rule-action-types.html)
- [ALB attributes](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html)
- [NLB security groups](https://docs.aws.amazon.com/elasticloadbalancing/latest/network/load-balancer-security-groups.html)
- [Launch configurations](https://docs.aws.amazon.com/autoscaling/ec2/userguide/launch-configurations.html)
- [Warm pools](https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-warm-pools.html)

---

← [Route 53](./07-route53.md) · [Lambda](./09-lambda.md) → · Liên quan: [EC2](./01-ec2.md) · [High Availability](../03-architecture-patterns/01-high-availability.md) · [Scalability](../03-architecture-patterns/03-scalability.md)
