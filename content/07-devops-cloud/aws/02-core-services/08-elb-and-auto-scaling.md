---
title: "Load balancer và Auto Scaling: chia tải, thay máy, co giãn"
status: done
---

# Load balancer và Auto Scaling: chia tải, thay máy, co giãn

> [!summary]
> Load balancer quyết định request đi vào máy nào. Auto Scaling group quyết định có bao nhiêu máy và thay máy hỏng. Hai thứ nói chuyện qua health check: load balancer nói máy nào không trả lời được, ASG giết nó và tạo máy khác. Đa số sự cố ở đây do hai bên hiểu khác nhau về chữ "khoẻ".

## Mục lục

- [Load balancer thật ra là gì](#load-balancer-thật-ra-là-gì)
- [Listener, rule và target group](#listener-rule-và-target-group)
- [Cross-zone](#cross-zone)
- [Health check](#health-check)
- [TLS và an toàn](#tls-và-an-toàn)
- [Auto Scaling group](#auto-scaling-group)
- [Scaling policy](#scaling-policy)
- [Vòng đời và deploy](#vòng-đời-và-deploy)
- [Khi yêu cầu nói tới](#khi-yêu-cầu-nói-tới)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Load balancer thật ra là gì

Bạn nhận được một tên DNS, nhưng phía sau nó là nhiều **node**, ít nhất một node ở mỗi AZ bạn bật. DNS trả IP của các node, client chọn một, node đó chuyển tiếp tới target. ALB thêm bớt node theo tải nên **IP của ALB thay đổi**. Cấu hình client hay firewall theo IP của ALB sẽ chạy tốt vài tuần rồi hỏng.

**ALB làm việc ở tầng 7.** Nó kết thúc kết nối TCP và TLS của client, đọc HTTP, rồi mở một kết nối *khác* tới target. Vì hiểu HTTP nên nó chia theo từng request và định tuyến theo path, host, header. Cũng vì có hai kết nối riêng nên target thấy IP nguồn là IP của ALB, IP thật nằm trong `X-Forwarded-For`.

**NLB làm việc ở tầng 4.** Nó nhìn IP và cổng, băm ra một target, và mọi gói của kết nối đó đi tới đúng target ấy cho tới khi đóng. Nó không đọc nội dung, nên rất nhanh, chịu được mọi giao thức, và mỗi AZ có một IP tĩnh. Cái giá là chia theo *kết nối*: một client gRPC mở một kết nối rồi gửi triệu request thì cả triệu request đi vào một máy.

**GWLB** nhận mọi gói IP và bọc trong GENEVE gửi cho firewall ảo, để chèn thiết bị kiểm tra vào đường đi mà không ai phải đổi địa chỉ.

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

Cần cả IP tĩnh và định tuyến theo path thì đặt NLB phía trước ALB.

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

```bash
aws elbv2 create-rule --listener-arn "$LISTENER" --priority 10 \
  --conditions Field=path-pattern,Values='/api/*' \
  --actions Type=forward,TargetGroupArn="$TG_API"
```

Rule xét theo số ưu tiên, khớp cái đầu tiên. Ngoài chuyển tiếp, ALB có thể redirect, trả nội dung cố định, bắt đăng nhập qua OIDC hoặc Cognito, kiểm JWT, và chia theo trọng số giữa hai target group để làm canary.

Thuật toán mặc định là round robin, giả định request nào cũng nặng như nhau. API có request 10 ms lẫn request 10 giây thì máy xui sẽ dồn nhiều request nặng. **Least outstanding requests** gửi cho máy đang có ít request dở nhất, hợp hơn trong trường hợp này. Nhưng nó có một mặt trái: máy bị lỗi trả 500 *rất nhanh* sẽ luôn có ít request dở, và hút hết traffic về mình. ALB có automatic target weights kèm phát hiện bất thường để giảm tải cho máy kiểu đó.

## Cross-zone

DNS chia client đều cho các *node*, không phải cho các máy. Có 2 máy ở AZ a và 8 máy ở AZ b:

| | Mỗi target AZ a | Mỗi target AZ b |
|---|---|---|
| Cross-zone bật | 10% | 10% |
| Cross-zone tắt | 25% | 6,25% |

Khi tắt, mỗi node chỉ gửi trong AZ của nó, nên nửa tải dồn vào 2 máy. ALB bật sẵn và không tính phí phần liên AZ. NLB và GWLB tắt sẵn, bật thì trả phí dữ liệu giữa các AZ. Thấy một nhóm máy CPU cao gấp mấy lần nhóm kia sau NLB thì kiểm tra số máy mỗi AZ trước tiên.

## Health check

Một health check tốt trả lời: "gửi request vào *máy này* có ích không?". Hai cách làm sai nằm ở hai đầu.

Quá nông: chỉ kiểm cổng TCP. Tiến trình bị deadlock vẫn giữ cổng mở, vẫn "khoẻ".

Quá sâu: `/health` gọi cả database. Database chậm 5 giây thì **mọi** máy cùng trượt health check. ASG giết tất cả và tạo lại, máy mới cùng lúc mở kết nối và nạp cache, dồn thêm tải vào database đang ốm. Một lần chậm biến thành sập toàn bộ. Phụ thuộc dùng chung nên theo dõi bằng alarm, không đưa vào health check của từng máy.

Khi tất cả target trong nhóm đều hỏng, load balancer **fail open**: gửi cho tất cả như thể chúng khoẻ, vì từ chối hết chắc chắn tệ hơn thử. Do đó thấy traffic vào máy unhealthy không hẳn là lỗi của ELB.

### Rút máy ra mà không rớt request

Khi target bị gỡ, load balancer ngừng gửi request mới và chờ request cũ xong trong **deregistration delay**, mặc định 300 giây. Hai lỗi hay gặp: để 300 giây cho API chỉ mất 200 ms, nên mỗi lần deploy chờ vô ích 5 phút; và ứng dụng thoát ngay khi nhận SIGTERM thay vì xử lý nốt.

Với container còn một khoảng trễ nữa. Tín hiệu dừng và lệnh gỡ khỏi load balancer chạy song song, nên vài giây đầu vẫn có request mới tới. Ứng dụng nên tiếp tục phục vụ thêm vài giây sau SIGTERM rồi mới đóng cổng.

### 502, 503, 504

| Mã | Chuyện gì đã xảy ra |
|---|---|
| **502** | ALB nói chuyện được với target nhưng kết nối bị đóng giữa chừng hoặc response sai định dạng |
| **503** | Không có target nào đăng ký trong nhóm |
| **504** | Target không chấp nhận kết nối hoặc không trả lời kịp idle timeout. Thường là SG hoặc truy vấn chậm |

502 lác đác, không tái hiện được, thường do **keep-alive lệch nhau**. ALB giữ kết nối tới target để dùng lại, idle timeout mặc định 60 giây. Node.js mặc định đóng kết nối nhàn rỗi sau 5 giây. Đúng lúc Node đóng thì ALB gửi request vào kết nối đó và nhận RST. Sửa bằng cách đặt keep-alive của ứng dụng **dài hơn** ALB:

```js
const server = app.listen(3000);
server.keepAliveTimeout = 65_000; // dài hơn 60 giây của ALB
server.headersTimeout = 66_000;   // phải lớn hơn keepAliveTimeout
```

Phân biệt `HTTPCode_ELB_5XX_Count` (ALB tự sinh) với `HTTPCode_Target_5XX_Count` (ứng dụng trả) để biết đi tìm ở phía nào.

### Sticky session

Cookie giữ client ở một target. Tiện cho ứng dụng cũ lưu session trong RAM, nhưng tải lệch, máy mới thêm vào không nhận được khách cũ, và máy chết thì session vẫn mất. Đưa session ra [ElastiCache](./16-elasticache-and-purpose-built-databases.md) hoặc DynamoDB giải quyết tận gốc.

## TLS và an toàn

Chứng chỉ ACM miễn phí và tự gia hạn, nhưng với xác thực DNS thì record CNAME xác minh phải còn. Dọn record "lạ" này là nguyên nhân quen thuộc khiến chứng chỉ hết hạn nửa năm sau. Một listener phục vụ nhiều domain nhờ SNI.

Kết thúc TLS ở load balancer là đủ cho đa số. Quy định bắt mã hoá tới cuối thì target dùng HTTPS (ALB không kiểm tra chứng chỉ của target nên chứng chỉ tự ký được), hoặc NLB chuyển thẳng TCP.

SG của target chỉ nhận từ SG của load balancer. NLB có SG nhưng **phải gắn lúc tạo**. Khi NLB giữ IP client, target thấy IP thật, và rule trong SG của target phải tính tới điều đó. WAF gắn được vào ALB, không gắn được NLB.

## Auto Scaling group

ASG có một vòng lặp đơn giản: so số máy đang có với `desired`, thiếu thì tạo, thừa thì giết, giữ cân bằng giữa các AZ. Scaling policy chỉ làm một việc là đổi con số `desired`.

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

`HealthCheckType: ELB` đáng để ý nhất. Mặc định ASG chỉ hỏi EC2 "máy còn chạy không", nên ứng dụng chết mà OS sống thì máy nằm đó mãi: load balancer không gửi request cho nó, còn ASG thấy đủ số lượng. **Grace period** cho máy mới thời gian khởi động trước khi bị xét. Đặt ngắn hơn thời gian boot là có vòng lặp tạo rồi giết không dứt, và hoá đơn tăng trong khi không máy nào phục vụ được.

Để điều tra máy hỏng thì đưa nó vào `Standby` hoặc detach khỏi ASG, nếu không nó bị giết khi bạn đang xem log.

### Đủ máy khi mất một AZ

Hệ thống cần 4 máy để chịu tải, chạy 2 AZ mỗi bên 2 máy. Mất một AZ còn 2 máy, 50% năng lực, đúng lúc mọi khách hàng khác ở AZ đó cũng đang xin máy ở AZ còn lại. Trông vào việc scale lúc này là đánh cược. **Static stability** nghĩa là chuẩn bị sẵn: 2 AZ thì mỗi bên 4 máy (8 máy), 3 AZ thì mỗi bên 2 máy (6 máy). Ba AZ vừa an toàn vừa rẻ hơn hai.

## Scaling policy

| Policy | Cách hoạt động | Hợp với |
|---|---|---|
| **Target tracking** | Giữ metric quanh mục tiêu (CPU 50%, request mỗi target) | Mặc định |
| **Step** | Alarm vượt càng nhiều thì thêm càng nhiều | Kiểm soát chi tiết |
| **Simple** | Một alarm, một hành động, chờ cooldown (300 s) | Kiểu cũ |
| **Scheduled** | Theo lịch | Biết trước giờ cao điểm |
| **Predictive** | Dự báo từ lịch sử, scale trước | Chu kỳ lặp lại, boot lâu |

**Target tracking** hoạt động như máy điều nhiệt: giữ CPU quanh 50%, tự tạo alarm hai chiều. Nó thêm máy nhanh và bớt máy chậm một cách có chủ ý. Nhiều policy cùng lúc thì *một* policy muốn tăng là tăng, *tất cả* muốn giảm mới giảm.

Metric phải thoả một điều kiện: **gấp đôi số máy thì metric giảm còn một nửa**. CPU trung bình và số request trên mỗi target thoả. Tổng số request của ALB thì không, thêm bao nhiêu máy nó vẫn vậy, và ASG sẽ tăng tới max. Latency cũng không dùng được khi nguyên nhân là database.

Từ lúc tải tăng tới lúc có máy phục vụ là cả một chuỗi:

```text
metric 1 phút một điểm + alarm cần vài điểm   ~ 1-3 phút
tạo máy, boot                                  ~ 1 phút
user data + khởi động app + qua health check   ~ 1-10 phút
```

Tải tăng trong 30 giây thì không policy phản ứng nào kịp. Các cách bù: đặt mục tiêu CPU thấp hơn để có khoảng đệm, scale theo lịch hoặc predictive cho tải lặp lại, rút ngắn boot bằng golden AMI, giữ máy sẵn trong **warm pool**, và đặt hàng đợi ở chỗ chịu được trễ.

**Instance warmup** nói với ASG rằng máy vừa thêm chưa gánh tải. Đặt quá ngắn thì ASG tưởng số máy vừa thêm không có tác dụng và thêm nữa.

Worker đọc SQS thì CPU là tín hiệu sai: worker chờ I/O có CPU thấp trong khi hàng đợi dài ra. Dùng **backlog trên mỗi máy**. Mỗi máy xử lý 10 message mỗi giây và chấp nhận trễ 60 giây, thì mục tiêu là 600 message chờ cho mỗi máy.

## Vòng đời và deploy

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> PendingWait: lifecycle hook
  PendingWait --> InService
  InService --> Terminating
  Terminating --> TerminatingWait: lifecycle hook
  TerminatingWait --> [*]
```

**Lifecycle hook** dừng máy ở trạng thái chờ để cài đặt trước khi nhận tải, hoặc xả việc và đẩy log trước khi chết. **Instance refresh** thay dần toàn bộ máy khi đổi AMI, có thể tự quay lại nếu alarm kêu. Nhớ rằng đổi launch template **không** ảnh hưởng tới máy đang chạy, phải refresh mới có tác dụng.

Khi giảm máy, ASG cân bằng AZ trước, rồi chọn máy dùng cấu hình cũ, rồi máy gần mốc tính tiền. Worker xử lý job dài thì tự bật scale-in protection khi nhận việc và tắt khi xong.

## Khi yêu cầu nói tới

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

> [!question]- Thỉnh thoảng có 502 mà log ứng dụng không có gì, tìm ở đâu?
> Log không có gì nghĩa là request chưa tới code. Nghi ngờ đầu tiên là keep-alive của ứng dụng ngắn hơn idle timeout của ALB. Xem access log của ALB: `target_status_code` là `-` và thời gian xử lý bằng `-1` thì đúng là kết nối bị đóng.

> [!question]- Deploy không downtime với ALB và ASG thế nào?
> Instance refresh hoặc hai target group chia trọng số. Máy mới qua health check rồi mới nhận tải. Máy cũ được gỡ, chờ deregistration delay, ứng dụng xử lý xong request khi nhận SIGTERM. Schema database phải tương thích cả hai phiên bản trong lúc chuyển.

> [!question]- Health check có nên kiểm tra database không?
> Health check cho load balancer thì không, vì lỗi ở phần dùng chung sẽ làm mọi máy bị thay cùng lúc. Kiểm tra bản thân tiến trình, và đặt alarm riêng cho database.

> [!question]- gRPC qua NLB bị dồn vào một máy, vì sao?
> NLB chia theo kết nối, còn gRPC dùng một kết nối HTTP/2 lâu dài cho mọi request. Dùng ALB (hỗ trợ gRPC, chia theo request) hoặc cân bằng phía client.

> [!question]- Vì sao ASG cứ tăng tới max dù thêm máy không đỡ?
> Metric không giảm theo số máy, hoặc nghẽn nằm ở chỗ dùng chung như database. Thêm máy còn làm database nặng thêm vì nhiều kết nối hơn.

## Tham khảo

- [How Elastic Load Balancing works](https://docs.aws.amazon.com/elasticloadbalancing/latest/userguide/how-elastic-load-balancing-works.html)
- [ALB rule action types](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/rule-action-types.html)
- [ALB attributes](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html)
- [NLB security groups](https://docs.aws.amazon.com/elasticloadbalancing/latest/network/load-balancer-security-groups.html)
- [Launch configurations](https://docs.aws.amazon.com/autoscaling/ec2/userguide/launch-configurations.html)
- [Warm pools](https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-warm-pools.html)

---

← [Route 53](./07-route53.md) · [Lambda](./09-lambda.md) → · Liên quan: [EC2](./01-ec2.md) · [High Availability](../03-architecture-patterns/01-high-availability.md) · [Scalability](../03-architecture-patterns/03-scalability.md)
- [How Elastic Load Balancing works](https://docs.aws.amazon.com/elasticloadbalancing/latest/userguide/how-elastic-load-balancing-works.html)
- [Target tracking scaling policies](https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-scaling-target-tracking.html)
- [Static stability using Availability Zones](https://aws.amazon.com/builders-library/static-stability-using-availability-zones/)

---

← [Route 53](./07-route53.md) · [Lambda](./09-lambda.md) → · Liên quan: [EC2](./01-ec2.md) · [High Availability](../03-architecture-patterns/01-high-availability.md) · [Scalability](../03-architecture-patterns/03-scalability.md)
