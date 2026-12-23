---
title: "Lambda vs ECS, EKS, Fargate vs EC2"
status: done
---

# Lambda vs ECS vs EC2

Đọc sau [EC2](../02-core-services/01-ec2.md) và [Lambda](../02-core-services/09-lambda.md).

> [!summary] Tóm tắt 30 giây
> - **Lambda**: chạy code theo sự kiện, trả tiền theo lần gọi và thời gian chạy. Function thường timeout tối đa **30 phút**.
> - **ECS, EKS**: orchestrator cho container. **Fargate** là capacity không cần quản server, dùng được cho cả ECS và EKS.
> - **EC2**: toàn quyền OS, GPU hay phần cứng đặc thù, license theo host.
> - ECS và Fargate không phải hai lựa chọn ngang hàng: ECS là "ai điều phối", Fargate là "chạy trên đâu".

## Mục lục

- [Bảng so sánh nhanh](#bảng-so-sánh-nhanh)
- [Trách nhiệm vận hành](#trách-nhiệm-vận-hành)
- [Lambda: các giới hạn quyết định](#lambda-các-giới-hạn-quyết-định)
- [Scaling](#scaling)
- [Chi phí và mô hình mua](#chi-phí-và-mô-hình-mua)
- [Khi nào chọn cái nào](#khi-nào-chọn-cái-nào)
- [Ví dụ hoàn chỉnh](#ví-dụ-hoàn-chỉnh)
- [Must know for exam](#must-know-for-exam)
- [Common traps](#common-traps)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Mini scenario](#mini-scenario)
- [Key takeaways](#key-takeaways)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)
- [Xem tiếp / Liên kết liên quan](#xem-tiếp--liên-kết-liên-quan)

## Bảng so sánh nhanh

| Tiêu chí | Lambda | Container trên Fargate | EC2 |
|---|---|---|---|
| Đơn vị triển khai | Function (zip hoặc image) | Task hoặc pod | Instance |
| Bạn quản | Code | Image, task definition | OS, patch, scaling |
| Thời gian chạy | Tối đa 30 phút | Không giới hạn | Không giới hạn |
| Kích thước tối đa | 10.240 MB memory | 32 vCPU, 244 GB | Tới hàng trăm vCPU |
| Tính tiền | Request + GB-giây | vCPU và memory theo giây | Instance theo giây hoặc giờ |

> [!warning] "Lambda tối đa 15 phút" đã lỗi thời
> Giới hạn hiện tại là 1.800 giây (30 phút). Đề soạn trước thay đổi có thể vẫn coi 15 phút là mốc. Gặp job vài giờ thì loại Lambda function thường trong mọi trường hợp.

## Trách nhiệm vận hành

```mermaid
flowchart LR
  ec2["EC2: bạn lo OS, runtime, scaling"] --> ecsec2["ECS trên EC2: bạn lo instance và container"]
  ecsec2 --> mi["ECS Managed Instances: AWS lo instance trên EC2 của bạn"]
  mi --> fg["Fargate: bạn lo container"]
  fg --> la["Lambda: bạn lo code"]
```

Càng sang phải, càng ít việc vận hành và ít quyền kiểm soát.

### Lựa chọn cho container

| Lựa chọn | Khi nào |
|---|---|
| ECS + Fargate | Mặc định cho microservice trên AWS, ít vận hành |
| ECS + EC2 | Cần GPU, daemon, instance type đặc thù, tận dụng Reserved capacity |
| ECS Managed Instances | Cần khả năng của EC2 nhưng không muốn tự quản fleet |
| ECS Express Mode | Đưa web app hoặc API từ image lên nhanh: tự tạo Fargate service, ALB, HTTPS, auto scaling |
| EKS | Đã dùng Kubernetes, cần portability và hệ sinh thái K8s |

**AWS App Runner** đã đóng với khách hàng mới từ 30/04/2026, hướng thay thế là ECS Express Mode.

## Lambda: các giới hạn quyết định

| Giới hạn | Giá trị |
|---|---|
| Timeout | 1.800 giây |
| Memory (CPU tỉ lệ theo memory) | 128 MB tới 10.240 MB |
| `/tmp` | 512 MB tới 10.240 MB |
| Payload đồng bộ, bất đồng bộ | 6 MB, 1 MB |
| Response streaming | Tới 200 MB |
| Concurrency mặc định mỗi account mỗi Region | 1.000 (xin tăng được) |

- **Cold start**: tạo execution environment mới. Giảm bằng **Provisioned Concurrency**, **SnapStart** (Java, Python, .NET), gói nhỏ.
- **Reserved concurrency**: vừa bảo đảm vừa giới hạn một function, bảo vệ database phía sau.
- Mở rộng mới: **Durable Functions** (workflow dài có checkpoint), **Lambda Managed Instances** (chạy trên EC2 của bạn do Lambda quản). Workflow nhiều bước trong đề SAA thường trả lời bằng **Step Functions**.

## Scaling

| | Cơ chế | Tốc độ |
|---|---|---|
| Lambda | Mỗi request đồng thời một environment | Rất nhanh, 1.000 environment mỗi 10 giây mỗi function |
| ECS, Fargate | Service Auto Scaling (target tracking, step, scheduled) | Chờ khởi động task |
| EC2 | Auto Scaling Group + Launch Template | Chậm nhất, giảm bằng warm pool, AMI dựng sẵn |

**Launch Configuration** đã lỗi thời, dùng Launch Template.

## Chi phí và mô hình mua

| Mô hình | Áp dụng | Ý chính |
|---|---|---|
| On-Demand | EC2, Fargate, Lambda | Không cam kết |
| Compute Savings Plans | EC2, Fargate, Lambda | Cam kết $/giờ 1 hoặc 3 năm, linh hoạt nhất |
| EC2 Instance Savings Plans, Reserved Instances | EC2 | Giảm sâu hơn, kém linh hoạt hơn |
| Spot | EC2, Fargate Spot (ECS) | Rẻ tới khoảng 90%, có thể bị thu hồi (EC2 báo trước 2 phút) |

- Lambda rẻ khi tải thưa hoặc thất thường. Tải cao đều 24/7 thì Fargate hoặc EC2 thường rẻ hơn.
- Batch job chịu gián đoạn: **AWS Batch** trên Spot.

## Khi nào chọn cái nào

```mermaid
flowchart TD
  a{"Cần toàn quyền OS, license theo host, phần cứng đặc thù?"} -->|"Có"| e["EC2"]
  a -->|"Không"| b{"Đã đóng gói container hoặc chạy lâu hơn 30 phút?"}
  b -->|"Không, chạy ngắn theo sự kiện"| l["Lambda"]
  b -->|"Có"| c{"Đang dùng Kubernetes?"}
  c -->|"Có"| k["EKS"]
  c -->|"Không"| d{"Muốn quản instance?"}
  d -->|"Không"| f["ECS trên Fargate"]
  d -->|"Có"| ec["ECS trên EC2"]
```

| Tín hiệu trong đề | Chọn |
|---|---|
| "resize ảnh khi upload", "vài giây", "idle phần lớn thời gian" | Lambda |
| "đã có Docker image", "không quản server" | ECS Fargate |
| "Kubernetes", "giữ manifest hiện có" | EKS |
| "batch hàng nghìn job, chịu gián đoạn, rẻ nhất" | AWS Batch + Spot |
| "upload code, AWS lo ALB và ASG, vẫn chỉnh được EC2" | Elastic Beanstalk |
| "kernel module, BYOL theo socket" | EC2, Dedicated Host |

## Ví dụ hoàn chỉnh

### Lambda xử lý S3 event

```python
import os
import urllib.parse
import boto3

s3 = boto3.client("s3")
TARGET = os.environ["TARGET_BUCKET"]

def handler(event, context):
    for record in event["Records"]:
        bucket = record["s3"]["bucket"]["name"]
        key = urllib.parse.unquote_plus(record["s3"]["object"]["key"])
        s3.copy_object(
            Bucket=TARGET,
            Key=f"processed/{key}",
            CopySource={"Bucket": bucket, "Key": key},
        )
```

`TARGET` phải khác bucket nguồn (hoặc lọc prefix), nếu không function tự kích hoạt lại chính nó.

### Task definition tối thiểu cho Fargate

```json
{
  "family": "orders-api",
  "requiresCompatibilities": ["FARGATE"],
  "networkMode": "awsvpc",
  "cpu": "512",
  "memory": "1024",
  "executionRoleArn": "arn:aws:iam::111122223333:role/ecsTaskExecutionRole",
  "taskRoleArn": "arn:aws:iam::111122223333:role/orders-api-task",
  "containerDefinitions": [
    {
      "name": "api",
      "image": "111122223333.dkr.ecr.ap-southeast-1.amazonaws.com/orders:1.4.0",
      "portMappings": [{ "containerPort": 3000 }]
    }
  ]
}
```

- **Execution role**: ECS dùng để pull image, ghi log, lấy secret.
- **Task role**: code trong container dùng để gọi AWS API.

Account ID là giá trị giả, cấu hình chưa được chạy thử.

## Must know for exam

- "Least operational overhead" + container → Fargate.
- Job dài hơn giới hạn Lambda → container hoặc Batch hoặc Step Functions chia nhỏ.
- Spot cho workload chịu lỗi, không dùng cho database đơn lẻ.
- Stateless + ELB + Auto Scaling cho web tier.

### Important

- Lambda trong VPC muốn ra Internet cần NAT gateway (subnet public không cấp public IP cho ENI của Lambda).
- Fargate task dùng EBS hoặc EFS cho storage.
- Placement group: cluster (độ trễ thấp), spread (tách phần cứng), partition (Kafka, HDFS).

### Nice to know

- Graviton (ARM64) cho giá trên hiệu năng tốt hơn ở cả Lambda, Fargate, EC2.

## Common traps

### Trap: serverless luôn rẻ nhất
Đúng với tải thưa. Với tải đều và cao, trả theo request có thể đắt hơn instance đã cam kết.

### Trap: Fargate là đối thủ của ECS
Fargate là capacity cho ECS hoặc EKS.

### Trap: Lambda scale vô hạn
Bị giới hạn bởi concurrency quota, và có thể làm sập database hoặc API phía sau.

## Lỗi thường gặp

- ❌ Mở connection database bên trong handler. ✅ Khai báo ngoài handler, dùng RDS Proxy.
- ❌ Lưu session trên RAM của instance sau ALB. ✅ Đưa session ra ElastiCache hoặc DynamoDB.
- ❌ Gộp quyền ứng dụng vào execution role. ✅ Tách task role theo least privilege.
- ❌ Đặt IAM access key trong AMI hoặc image. ✅ Dùng instance profile, task role, execution role.

## Mini scenario

**Tình huống:** Job ETL chạy 3 giờ mỗi đêm, chịu được chạy lại, cần chi phí thấp.
**Đáp án đúng:** AWS Batch trên Spot (EC2 hoặc Fargate).
**Vì sao:** Vượt giới hạn Lambda. Batch lo hàng đợi job và retry, Spot giảm giá.

**Tình huống:** API có tải gần 0 phần lớn ngày, thỉnh thoảng tăng vọt, mỗi request dưới 1 giây, đội nhỏ.
**Đáp án đúng:** API Gateway + Lambda.
**Vì sao:** Không trả tiền khi rảnh và không phải quản capacity.

## Key takeaways

- Chọn theo thời gian chạy, hình thức đóng gói, mức kiểm soát, hình dạng tải.
- Tách câu hỏi orchestrator và capacity.
- Giới hạn Lambda đã tăng, kiểm tra lại số trước khi trả lời.

## Câu hỏi phỏng vấn

> [!question]- Cold start là gì, giảm thế nào?
> Thời gian tạo environment và chạy phần khởi tạo cho request đầu. Giảm bằng Provisioned Concurrency, SnapStart, giảm dependency, tăng memory.

> [!question]- Khi nào chuyển từ Lambda sang container?
> Tải cao đều làm chi phí Lambda vượt container, cần chạy quá 30 phút, cần connection lâu dài hoặc kiểm soát runtime.

> [!question]- ECS hay EKS?
> ECS đơn giản, tích hợp AWS sâu, không phí control plane. EKS khi đội đã có kỹ năng Kubernetes hoặc cần chạy đa môi trường, đổi lại phí cluster và việc nâng cấp version.

> [!question]- Làm sao dùng Spot an toàn cho web tier?
> Auto Scaling Group mixed instances: một phần On-Demand làm nền, phần còn lại Spot trên nhiều instance type và AZ, xử lý thông báo thu hồi và connection draining.

## Checklist tự ôn

- [ ] Nhớ timeout, memory, payload, concurrency của Lambda.
- [ ] Phân biệt execution role và task role.
- [ ] Chọn mô hình mua cho tải đều, tải thất thường, batch.

## Tham khảo

- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [Fargate task definitions](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-tasks-services.html)
- [ECS Managed Instances](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ManagedInstances.html)
- [AWS service availability changes](https://aws.amazon.com/about-aws/whats-new/2026/03/aws-service-availability)

## Xem tiếp / Liên kết liên quan

- [Docker concepts](../../../07-devops-cloud/docker/01-docker-concepts.md)
- [Kubernetes](../../../07-devops-cloud/kubernetes/01-k8s.md)
- [Cost Optimization](../03-architecture-patterns/05-cost-optimization.md)

← [SQS vs SNS vs EventBridge](./03-sqs-vs-sns-vs-eventbridge.md) · [CloudFront vs Route 53 vs Global Accelerator](./05-cloudfront-vs-route53-vs-global-accelerator.md) →
