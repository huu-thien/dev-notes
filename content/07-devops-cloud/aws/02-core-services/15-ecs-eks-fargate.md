---
title: "Container trên AWS: ECR, ECS, EKS và Fargate"
status: done
---

# Container trên AWS: ECR, ECS, EKS và Fargate

> [!summary]
> Có hai quyết định độc lập. **Ai điều phối** container: ECS hay EKS. **Container chạy trên máy của ai**: EC2 bạn quản lý, hay Fargate do AWS lo. Ghép tuỳ ý. Đa số đội nhỏ nên bắt đầu với ECS trên Fargate và chỉ đổi khi có lý do cụ thể.

## Mục lục

- [Bộ điều phối làm gì](#bộ-điều-phối-làm-gì)
- [ECR](#ecr)
- [ECS](#ecs)
- [Fargate](#fargate)
- [EKS](#eks)
- [Chọn gì](#chọn-gì)
- [Tình huống thiết kế](#tình-huống-thiết-kế)
- [Gỡ lỗi](#gỡ-lỗi)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Bộ điều phối làm gì

`docker run` trên một máy thì máy chết là hết. Bộ điều phối nhận một mong muốn ("chạy 6 bản của image này, sau load balancer này") và liên tục so thực tế với nó: máy chết thì đặt container sang máy khác, bản mới thì thay dần, tải tăng thì thêm bản.

```mermaid
flowchart LR
    DEV[CI build image] --> ECR[Amazon ECR]
    ECR --> ORC{Orchestrator}
    ORC --> ECS[ECS]
    ORC --> EKS[EKS]
    ECS --> F[Fargate]
    ECS --> EC2[EC2 hoặc Managed Instances]
    ECS --> ANY[ECS Anywhere tại chỗ]
    EKS --> F
    EKS --> EC2
    EKS --> HY[Hybrid Nodes tại chỗ]
```

Kiến thức Docker và Kubernetes nền: [Docker](../../../07-devops-cloud/docker/01-docker-concepts.md), [Kubernetes](../../../07-devops-cloud/kubernetes/01-k8s.md).

## ECR

Kho image dùng IAM thay cho mật khẩu Docker. Image gồm manifest và các layer, trong đó **layer nằm ở S3**. Vì vậy task ở subnet private không có NAT cần tới ba endpoint: `ecr.api`, `ecr.dkr`, và gateway endpoint S3. Thiếu cái cuối thì đăng nhập được mà kéo layer bị treo. Đẩy log qua `awslogs` thì cần thêm endpoint `logs`.

Dùng tag theo commit và bật **tag immutability**. Với `latest`, hai task của cùng service có thể chạy hai bản code khác nhau tuỳ lúc khởi động, và không có gì để quay về. Lifecycle policy xoá image cũ, vì CI đẩy 1 GB mỗi lần sẽ tích lại rất nhanh. Quét lỗ hổng bằng basic scan hoặc [Inspector](./17-security-identity-services.md).

## ECS

| Khái niệm | Ý nghĩa |
|---|---|
| Task definition | bản mô tả: image, CPU, memory, port, env, secret, role, log |
| Task | một bản chạy của task definition |
| Service | giữ đủ N task, gắn load balancer, rolling hoặc blue/green deployment |
| Cluster | nhóm logic chứa service và capacity |
| Capacity provider | nguồn compute: Fargate, Fargate Spot, Auto Scaling group, Managed Instances |

Task definition là bản thiết kế bất biến, mỗi lần sửa ra một revision mới. Service giữ số task và trỏ vào một revision. Deploy nghĩa là trỏ service sang revision mới, rollback là trỏ về revision cũ.

```json
{
  "family": "api",
  "requiresCompatibilities": ["FARGATE"],
  "networkMode": "awsvpc",
  "cpu": "512",
  "memory": "1024",
  "executionRoleArn": "arn:aws:iam::123456789012:role/ecsTaskExecutionRole",
  "taskRoleArn": "arn:aws:iam::123456789012:role/api-task",
  "containerDefinitions": [{
    "name": "api",
    "image": "123456789012.dkr.ecr.ap-southeast-1.amazonaws.com/api:1.4.0",
    "portMappings": [{ "containerPort": 3000 }],
    "secrets": [{ "name": "DB_PASSWORD",
      "valueFrom": "arn:aws:secretsmanager:ap-southeast-1:123456789012:secret:prod/db-AbCdEf" }],
    "logConfiguration": { "logDriver": "awslogs", "options": {
      "awslogs-group": "/ecs/api",
      "awslogs-region": "ap-southeast-1",
      "awslogs-stream-prefix": "ecs" } }
  }]
}
```

### Hai role

**Execution role** do ECS dùng *trước khi* container chạy: kéo image, lấy secret, mở log stream. **Task role** do code của bạn dùng lúc chạy. Nhìn thời điểm lỗi là biết sửa role nào. Task không khởi động được, báo `ResourceInitializationError` hoặc `CannotPullContainerError`, thì xem execution role và mạng. Ứng dụng đã chạy mà gọi S3 bị `AccessDenied` thì xem task role.

### Mạng

Với `awsvpc`, mỗi task có ENI và IP riêng trong subnet, security group riêng. Subnet `/27` chỉ còn 27 địa chỉ nên hết IP là chuyện dễ gặp khi deploy, vì lúc đó số task tạm tăng gấp đôi. Trên EC2 còn vướng số ENI tối đa mỗi máy, giải bằng ENI trunking.

### Deploy không rớt request

- **Network mode `awsvpc`**: mỗi task có ENI và security group riêng (bắt buộc với Fargate).
- **Service Auto Scaling**: target tracking theo CPU, memory, request mỗi target, hoặc metric riêng (backlog SQS).
- **Service discovery/Service Connect** cho service gọi nhau.
- **Deployment**: rolling (có circuit breaker tự rollback), blue/green, canary, linear.
- **ECS Express Mode**: từ một image, AWS dựng service Fargate, ALB, autoscaling, HTTPS với ít cấu hình.

Với rolling, `minimumHealthyPercent` 100 và `maximumPercent` 200 nghĩa là bật đủ bản mới, chờ khoẻ, rồi mới tắt bản cũ. Bật **circuit breaker** kèm rollback. Không bật thì image lỗi làm ECS khởi động lại task mãi, và deploy treo hàng giờ mà không ai được báo.

Khi dừng task, ECS gửi `SIGTERM`, chờ `stopTimeout` (mặc định 30 giây, Fargate tối đa 120) rồi `SIGKILL`. Hai lỗi phổ biến làm rớt request:

1. Dockerfile viết `CMD npm start` hoặc dạng shell. Tiến trình PID 1 là `sh` hay `npm`, tín hiệu không tới được Node. Dùng `CMD ["node", "server.js"]` hoặc bật `initProcessEnabled`.
2. Ứng dụng nhận SIGTERM rồi đóng ngay, trong khi ALB còn gửi request thêm vài giây.

```js
process.on('SIGTERM', async () => {
  await new Promise((r) => setTimeout(r, 5000)); // chờ ALB ngừng gửi tới
  server.close(async () => {                     // ngừng nhận, xử lý nốt
    await db.end();
    process.exit(0);
  });
});
```

Để deregistration delay của target group nhỏ hơn `stopTimeout`.

### CPU và bộ nhớ

Vượt giới hạn **CPU** thì container chạy chậm. Vượt giới hạn **bộ nhớ** thì bị giết với exit code 137. Với Node.js phải để heap nhỏ hơn giới hạn của container (`--max-old-space-size` khoảng 75%), vì còn buffer và stack nằm ngoài heap. Nếu không, tiến trình bị kernel giết trước khi garbage collector kịp chạy, và log không để lại gì.

## Fargate

Mỗi task chạy trong một microVM riêng, không dùng chung kernel với task khác. Bạn không thấy máy, không vá OS, trả tiền theo vCPU và GB theo giây.

| vCPU | Memory |
|---|---|
| 0.25 | 0.5, 1, 2 GB |
| 0.5 | 1 đến 4 GB |
| 1 | 2 đến 8 GB |
| 2 | 4 đến 16 GB |
| 4 | 8 đến 30 GB |
| 8 | 16 đến 60 GB (bước 4) |
| 16 | 32 đến 120 GB (bước 8) |
| 32 | 60, 120, 244 GB |

Giá mỗi vCPU của Fargate cao hơn EC2 on-demand, cỡ vài chục phần trăm. Nhưng EC2 chỉ rẻ khi *lấp đầy được máy*. Cluster chạy 40% công suất cộng thời gian vá máy thì thường đắt hơn. EC2 thắng khi quy mô lớn, tải đều, dùng được Savings Plans và Spot, hoặc cần GPU, `privileged`, DaemonSet.

Khởi động một task Fargate mất từ chừng nửa phút tới vài phút, phần lớn là kéo image. Fargate không giữ cache image giữa các task, nên image 2 GB trả giá ở *mỗi lần* scale. Làm image nhỏ, hoặc dùng SOCI để nạp dần.

| Launch | Bạn quản | Chọn khi |
|---|---|---|
| Fargate | không có server | tải biến động, ít vận hành |
| EC2 (Auto Scaling group) | AMI, patch, scaling | cần kiểm soát, tận dụng Reserved/Spot, instance đặc biệt |
| ECS Managed Instances | chọn loại instance, AWS provision và patch | cần GPU hoặc instance cụ thể mà không tự vận hành |
| ECS Anywhere | server tại chỗ | dữ liệu phải ở on-premises |

**Fargate Spot** rẻ hơn nhiều nhưng có thể bị lấy lại sau cảnh báo 2 phút. Hợp với worker đọc hàng đợi. Với web thì trộn: một phần base chạy Fargate thường, phần thêm chạy Spot.

## EKS

EKS chạy control plane Kubernetes cho bạn. Phần còn lại vẫn là Kubernetes, với toàn bộ sức mạnh và việc phải học của nó.

- Control plane Kubernetes do AWS quản, chạy nhiều AZ. Phí theo cluster giờ: 0,10 USD ở standard support, 0,60 USD ở **extended support**. Mỗi version có 14 tháng standard rồi 12 tháng extended: phải lên kế hoạch upgrade.
- Node: **managed node group**, self-managed, **Fargate profile**, hoặc **EKS Auto Mode** (AWS quản node, scaling, networking, storage bằng Karpenter và addon).
- Quyền cho pod: **EKS Pod Identity** hoặc **IRSA** (OIDC). Không dùng role của node cho mọi pod.
- Người dùng vào cluster: **EKS access entries**.
- Tích hợp: AWS Load Balancer Controller (ALB/NLB), EBS/EFS CSI driver, Container Insights.
- **EKS Distro**: bản Kubernetes AWS phát hành mã nguồn mở. **EKS Anywhere**: cluster do bạn chạy tại chỗ. **Hybrid Nodes**: node tại chỗ nối control plane trên AWS.

Có hai điểm khác Kubernetes tự dựng mà người mới hay vấp.

**IP của pod là IP thật trong VPC.** Plugin mạng mặc định cấp cho mỗi pod một địa chỉ của subnet. Cluster 500 pod dùng 500 IP, subnet `/24` không đủ. Số pod mỗi node cũng bị giới hạn theo số IP mà loại máy gắn được: `t3.medium` chỉ 17 pod nếu không bật prefix delegation. Pod `Pending` trong khi CPU còn thừa là dấu hiệu.

**Quyền AWS của pod.** Không cấu hình gì thì pod mượn role của *node*, tức là mọi pod trên máy có chung quyền. Dùng Pod Identity cho từng service account và chặn pod đọc IMDS.

Phí cluster 73 USD mỗi tháng không phải phần đắt. Phần đắt là nâng version mỗi năm, giữ cho các add-on tương thích, và người hiểu nó. Để quá hạn hỗ trợ thì phí cluster tăng gấp 6.

## Chọn gì

| Tiêu chí | Lambda | ECS Fargate | EKS | EC2 |
|---|---|---|---|---|
| Đơn vị | function | task | pod | VM |
| Thời gian chạy | tối đa 30 phút (hàm thường) | không giới hạn | không giới hạn | không giới hạn |
| Vận hành | thấp nhất | thấp | cao | cao |
| Portable | thấp | trung bình | cao | trung bình |

Chọn EKS khi tổ chức đã có người vận hành Kubernetes, cần operator hoặc Helm chart có sẵn, hoặc phải chạy cùng manifest ở nhiều nơi. "Để sau này đa cloud" hiếm khi đủ làm lý do, vì phần khó chuyển là database và IAM chứ không phải container. So sánh thêm: [Lambda, ECS, EC2](../04-comparison-guides/04-lambda-vs-ecs-vs-ec2.md).

App Runner không nhận khách mới từ 30/04/2026. **ECS Express Mode** là lối thay thế: đưa image, AWS dựng sẵn service, ALB, HTTPS, scaling, và mọi thứ vẫn là tài nguyên ECS bình thường để bạn chỉnh tiếp.

## Tình huống thiết kế

### API container có tải biến động, đội nhỏ

```mermaid
flowchart LR
    U[Client] --> ALB[ALB public subnet]
    ALB --> T1[Fargate task AZ a]
    ALB --> T2[Fargate task AZ b]
    T1 --> DB[(Aurora)]
    T2 --> DB
    T1 --> EP[VPC endpoint ECR, Logs, Secrets]
```

- Service tối thiểu 2 task ở 2 AZ, target tracking theo `ALBRequestCountPerTarget`.
- Secret lấy từ Secrets Manager, log vào CloudWatch.
- Worker nền chạy service riêng với Fargate Spot.

```bash
aws application-autoscaling register-scalable-target --service-namespace ecs \
  --resource-id service/prod/api --scalable-dimension ecs:service:DesiredCount \
  --min-capacity 2 --max-capacity 20

aws application-autoscaling put-scaling-policy --service-namespace ecs \
  --resource-id service/prod/api --scalable-dimension ecs:service:DesiredCount \
  --policy-name cpu60 --policy-type TargetTrackingScaling \
  --target-tracking-scaling-policy-configuration \
  '{"TargetValue":60,"PredefinedMetricSpecification":{"PredefinedMetricType":"ECSServiceAverageCPUUtilization"}}'
```

### Công ty đã chạy Kubernetes tại chỗ

Chuyển sang EKS giữ được manifest và công cụ (Helm, Argo CD). Phần phải đổi: storage class (EBS, EFS CSI), ingress (AWS Load Balancer Controller), quyền pod (Pod Identity). Nếu dữ liệu bắt buộc ở lại: Hybrid Nodes hoặc EKS Anywhere.

### Batch ảnh chạy 40 phút mỗi lần

Vượt mốc 15 phút cũ mà đề hay dùng (hiện Lambda thường tối đa 30 phút, xem [Lambda](./09-lambda.md)). Chọn ECS task trên Fargate do EventBridge Scheduler hoặc Step Functions kích hoạt, hoặc AWS Batch khi có hàng nghìn job cần xếp hàng.

## Gỡ lỗi

| Triệu chứng | Nguyên nhân hay gặp |
|---|---|
| `CannotPullContainerError`, timeout | Không có NAT hoặc thiếu endpoint S3 |
| Task chạy vài chục giây rồi bị thay, lặp lại | Health check trượt: sai path, cổng, hoặc grace period quá ngắn |
| Exit code 137 | Hết bộ nhớ, hoặc bị SIGKILL vì không thoát kịp |
| Exit code 1 ngay lập tức | Lỗi ứng dụng, xem log trước khi xem hạ tầng |
| `exec format error` | Image build trên Mac ARM, chạy trên x86 |
| Service kẹt ở `desired 4, running 2` | Hết IP trong subnet, hết capacity, xem tab Events |

`stoppedReason` của task và tab Events của service trả lời đa số trường hợp. ECS Exec cho vào shell của task đang chạy.

## Câu hỏi phỏng vấn

> [!question]- Task role khác execution role thế nào?
> Execution role phục vụ việc dựng container, dùng bởi ECS. Task role là danh tính của code. Phân biệt bằng thời điểm lỗi: trước hay sau khi ứng dụng chạy.

> [!question]- Mỗi lần deploy có vài request lỗi 502, tìm ở đâu?
> Tiến trình không nhận được SIGTERM vì PID 1 là shell, hoặc thoát ngay khi nhận. Cần xử lý tín hiệu, chờ vài giây, xử lý nốt request rồi mới thoát, và thời gian draining ngắn hơn stopTimeout.

> [!question]- Khi nào EC2 rẻ hơn Fargate?
> Khi lấp đầy máy ở mức cao và ổn định, tận dụng cam kết hoặc Spot, và đã có người lo AMI. Tải nhỏ hoặc thất thường thì phần máy rỗi ăn hết chênh lệch.

> [!question]- Pod Pending dù node còn CPU?
> Hết IP: node chạm số địa chỉ tối đa, hoặc subnet cạn. Cũng có thể do request memory, taint, hoặc volume EBS ở AZ khác. `kubectl describe pod` nói rõ.

> [!question]- Container nên lưu file upload ở đâu?
> S3. Đĩa của container mất khi task bị thay, và bản thứ hai của service không thấy file ở bản thứ nhất.

## Tham khảo

- [Amazon ECS Developer Guide](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/Welcome.html)
- [Fargate task sizes](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-tasks-services.html)
- [Amazon EKS User Guide](https://docs.aws.amazon.com/eks/latest/userguide/what-is-eks.html)
- [App Runner availability change](https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html)

---

← [14. KMS, Secrets Manager, Parameter Store](./14-kms-secrets-manager-parameter-store.md) · [16. ElastiCache và database chuyên dụng](./16-elasticache-and-purpose-built-databases.md) →
- [ECS task lifecycle](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-lifecycle-explanation.html)
- [Best practices: graceful shutdown trên ECS](https://aws.amazon.com/blogs/containers/graceful-shutdowns-with-ecs/)

---

← [14. KMS, Secrets Manager, Parameter Store](./14-kms-secrets-manager-parameter-store.md) · [16. ElastiCache và database chuyên dụng](./16-elasticache-and-purpose-built-databases.md) →
