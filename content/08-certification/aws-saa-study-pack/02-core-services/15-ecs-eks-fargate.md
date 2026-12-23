---
title: "Containers trên AWS: ECR, ECS, EKS, Fargate"
status: done
---

# Containers trên AWS: ECR, ECS, EKS, Fargate

> [!summary] Tóm tắt 30 giây
> - **ECR** chứa image. **ECS** (của AWS) và **EKS** (Kubernetes) là **orchestrator**.
> - **Fargate** là nơi chạy serverless: không quản lý EC2. Cũng có thể chạy trên EC2 của bạn hoặc **Managed Instances**.
> - ECS đơn giản và rẻ hơn (control plane miễn phí). EKS khi cần hệ sinh thái Kubernetes hoặc đa môi trường.
> - **Task role** là quyền của code trong container, **execution role** là quyền để ECS kéo image và ghi log.
> - App Runner không còn nhận khách hàng mới từ 30/04/2026: hướng thay thế là **ECS Express Mode**.

## Mục lục

- [1. Bức tranh chung](#1-bức-tranh-chung)
- [2. Amazon ECR](#2-amazon-ecr)
- [3. Amazon ECS](#3-amazon-ecs)
- [4. AWS Fargate](#4-aws-fargate)
- [5. Amazon EKS](#5-amazon-eks)
- [6. Chọn gì](#6-chọn-gì)
- [7. Tình huống thiết kế](#7-tình-huống-thiết-kế)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Bức tranh chung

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

## 2. Amazon ECR

- Registry private (và public) dùng IAM để phân quyền.
- **Scan lỗ hổng**: basic, hoặc enhanced bằng [Amazon Inspector](./17-security-identity-services.md).
- **Lifecycle policy** xoá image cũ, **tag immutability**, **replication** sang region hoặc account khác.
- Task trong private subnet kéo image qua NAT hoặc VPC endpoint (`ecr.api`, `ecr.dkr` và gateway endpoint S3 cho layer).

## 3. Amazon ECS

| Khái niệm | Ý nghĩa |
|---|---|
| Task definition | bản mô tả: image, CPU, memory, port, env, secret, role, log |
| Task | một bản chạy của task definition |
| Service | giữ đủ N task, gắn load balancer, rolling hoặc blue/green deployment |
| Cluster | nhóm logic chứa service và capacity |
| Capacity provider | nguồn compute: Fargate, Fargate Spot, Auto Scaling group, Managed Instances |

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

- **Network mode `awsvpc`**: mỗi task có ENI và security group riêng (bắt buộc với Fargate).
- **Service Auto Scaling**: target tracking theo CPU, memory, request mỗi target, hoặc metric riêng (backlog SQS).
- **Service discovery/Service Connect** cho service gọi nhau.
- **Deployment**: rolling (có circuit breaker tự rollback), blue/green, canary, linear.
- **ECS Express Mode**: từ một image, AWS dựng service Fargate, ALB, autoscaling, HTTPS với ít cấu hình.

## 4. AWS Fargate

Trả theo vCPU, memory, ephemeral storage trong thời gian task chạy. Kích thước hợp lệ:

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

- Linux (x86 hoặc ARM64) và Windows. Không có GPU, không `privileged`.
- Storage: ephemeral 20 GB mặc định (tăng tới 200 GB), EFS cho dữ liệu chia sẻ, EBS gắn theo task.
- **Fargate Spot**: rẻ hơn nhiều, có thể bị thu hồi sau cảnh báo 2 phút. Dùng cho job chịu gián đoạn.

| Launch | Bạn quản | Chọn khi |
|---|---|---|
| Fargate | không có server | tải biến động, ít vận hành |
| EC2 (Auto Scaling group) | AMI, patch, scaling | cần kiểm soát, tận dụng Reserved/Spot, instance đặc biệt |
| ECS Managed Instances | chọn loại instance, AWS provision và patch | cần GPU hoặc instance cụ thể mà không tự vận hành |
| ECS Anywhere | server tại chỗ | dữ liệu phải ở on-premises |

## 5. Amazon EKS

- Control plane Kubernetes do AWS quản, chạy nhiều AZ. Phí theo cluster giờ: 0,10 USD ở standard support, 0,60 USD ở **extended support**. Mỗi version có 14 tháng standard rồi 12 tháng extended: phải lên kế hoạch upgrade.
- Node: **managed node group**, self-managed, **Fargate profile**, hoặc **EKS Auto Mode** (AWS quản node, scaling, networking, storage bằng Karpenter và addon).
- Quyền cho pod: **EKS Pod Identity** hoặc **IRSA** (OIDC). Không dùng role của node cho mọi pod.
- Người dùng vào cluster: **EKS access entries**.
- Tích hợp: AWS Load Balancer Controller (ALB/NLB), EBS/EFS CSI driver, Container Insights.
- **EKS Distro**: bản Kubernetes AWS phát hành mã nguồn mở. **EKS Anywhere**: cluster do bạn chạy tại chỗ. **Hybrid Nodes**: node tại chỗ nối control plane trên AWS.

## 6. Chọn gì

| Tiêu chí | Lambda | ECS Fargate | EKS | EC2 |
|---|---|---|---|---|
| Đơn vị | function | task | pod | VM |
| Thời gian chạy | tối đa 30 phút (hàm thường) | không giới hạn | không giới hạn | không giới hạn |
| Vận hành | thấp nhất | thấp | cao | cao |
| Portable | thấp | trung bình | cao | trung bình |

Đề nói "containerize, ít vận hành nhất" thường là **ECS Fargate**. "Đã dùng Kubernetes, giữ manifest, đa cloud" là **EKS**. Xem [Lambda vs ECS vs EC2](../04-comparison-guides/04-lambda-vs-ecs-vs-ec2.md).

## 7. Tình huống thiết kế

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

## 8. Lỗi thường gặp

- ❌ Nhét quyền S3 vào execution role. ✅ Quyền của ứng dụng thuộc **task role**.
- ❌ Task Fargate ở private subnet không NAT, không endpoint: `CannotPullContainerError`. ✅ Thêm NAT hoặc VPC endpoint.
- ❌ Dùng tag `latest`. ✅ Tag bất biến hoặc digest để rollback được.
- ❌ Đặt secret trong `environment` dạng plaintext. ✅ `secrets` trỏ Secrets Manager hoặc Parameter Store.
- ❌ Lưu file upload trong container. ✅ S3 hoặc EFS.
- ❌ Chọn EKS cho ba service nhỏ, không ai biết Kubernetes. ✅ ECS.
- ❌ Bỏ quên version EKS, rơi vào extended support. ✅ Lịch upgrade định kỳ.

## 9. Câu hỏi phỏng vấn

> [!question]- Task role khác execution role thế nào?
> Execution role được ECS agent hoặc Fargate dùng trước khi container chạy (kéo image, lấy secret, ghi log). Task role được code trong container dùng khi gọi AWS API.

> [!question]- Deploy không downtime trên ECS?
> Service sau ALB, health check đúng, `minimumHealthyPercent` 100 và `maximumPercent` 200 cho rolling, bật deployment circuit breaker, xử lý `SIGTERM` để đóng kết nối, hoặc dùng blue/green.

> [!question]- Scale worker đọc SQS bằng ECS thế nào?
> Target tracking trên backlog mỗi task, có thể scale về 0 bằng step scaling. Dùng Fargate Spot cho phần chịu được gián đoạn.

## Tham khảo

- [Amazon ECS Developer Guide](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/Welcome.html)
- [Fargate task sizes](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-tasks-services.html)
- [Amazon EKS User Guide](https://docs.aws.amazon.com/eks/latest/userguide/what-is-eks.html)
- [App Runner availability change](https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html)

---

← [14. KMS, Secrets Manager, Parameter Store](./14-kms-secrets-manager-parameter-store.md) · [16. ElastiCache và database chuyên dụng](./16-elasticache-and-purpose-built-databases.md) →
