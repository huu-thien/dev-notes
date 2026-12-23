---
title: "Lambda, ECS, EKS, Fargate, EC2: chạy code ở đâu"
status: done
---

# Lambda, ECS, EKS, Fargate, EC2: chạy code ở đâu

> [!summary]
> Càng giao nhiều việc cho AWS thì càng ít phải vận hành và càng ít quyền điều chỉnh. Hình dạng của tải quyết định phần lớn: thưa và giật cục thì Lambda, đều và chạy lâu thì container, cần can thiệp vào hệ điều hành thì EC2. Đừng đặt ECS và Fargate lên bàn cân: ECS điều phối container, Fargate là nơi container chạy. Chi tiết ở [EC2](../02-core-services/01-ec2.md), [Lambda](../02-core-services/09-lambda.md), [ECS, EKS, Fargate](../02-core-services/15-ecs-eks-fargate.md).

## Mục lục

- [Khác nhau ở đơn vị đồng thời](#khác-nhau-ở-đơn-vị-đồng-thời)
- [So sánh](#so-sánh)
- [Ai lo việc gì](#ai-lo-việc-gì)
- [Giới hạn của Lambda](#giới-hạn-của-lambda)
- [Tốc độ mở rộng](#tốc-độ-mở-rộng)
- [Chi phí](#chi-phí)
- [Chọn](#chọn)
- [Cấu hình mẫu](#cấu-hình-mẫu)
- [Hỏng ở đâu](#hỏng-ở-đâu)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Khác nhau ở đơn vị đồng thời

Một API gọi dịch vụ khác và chờ 200 ms, CPU gần như không làm gì. Có 500 request cùng lúc.

- **Lambda** (kiểu thường): mỗi environment xử lý một request tại một thời điểm, nên cần 500 environment. Cả 500 đều tính tiền trong lúc ngồi chờ.
- **Container Node.js**: một task giữ được hàng trăm request đang chờ. Vài task là đủ.

Với việc nặng CPU như resize ảnh thì ngược lại: mỗi request cần trọn một lõi, container cũng phải nhân lên, và Lambda thắng nhờ thêm environment trong vài giây.

Sự khác nhau này kéo theo cả database. 500 environment là 500 kết nối, còn vài task dùng chung pool chỉ cần vài chục.

## So sánh

| Tiêu chí | Lambda | Container trên Fargate | EC2 |
|---|---|---|---|
| Đơn vị triển khai | Function (zip hoặc image) | Task hoặc pod | Instance |
| Bạn quản | Code | Image, task definition | OS, patch, scaling |
| Thời gian chạy | Tối đa 30 phút | Không giới hạn | Không giới hạn |
| Kích thước tối đa | 10.240 MB memory | 32 vCPU, 244 GB | Tới hàng trăm vCPU |
| Tính tiền | Request + GB-giây | vCPU và memory theo giây | Instance theo giây hoặc giờ |

> [!warning] "Lambda tối đa 15 phút" đã lỗi thời
> Giới hạn hiện tại là 1.800 giây (30 phút). Đề soạn trước thay đổi có thể vẫn coi 15 phút là mốc. Gặp job vài giờ thì loại Lambda function thường trong mọi trường hợp.

## Ai lo việc gì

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

Phần "bạn lo hệ điều hành" gồm những việc cụ thể: vá lỗ hổng hằng tháng, dựng lại AMI, thay máy mà không rớt request, theo dõi ổ đĩa đầy. Vài giờ mỗi tháng cho một đội nhỏ thường đắt hơn phần chênh giá của Fargate.

## Giới hạn của Lambda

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

## Tốc độ mở rộng

| | Cơ chế | Tốc độ |
|---|---|---|
| Lambda | Mỗi request đồng thời một environment | Rất nhanh, 1.000 environment mỗi 10 giây mỗi function |
| ECS, Fargate | Service Auto Scaling (target tracking, step, scheduled) | Chờ khởi động task |
| EC2 | Auto Scaling Group + Launch Template | Chậm nhất, giảm bằng warm pool, AMI dựng sẵn |

**Launch Configuration** đã lỗi thời, dùng Launch Template.

## Chi phí

| Mô hình | Áp dụng | Ý chính |
|---|---|---|
| On-Demand | EC2, Fargate, Lambda | Không cam kết |
| Compute Savings Plans | EC2, Fargate, Lambda | Cam kết $/giờ 1 hoặc 3 năm, linh hoạt nhất |
| EC2 Instance Savings Plans, Reserved Instances | EC2 | Giảm sâu hơn, kém linh hoạt hơn |
| Spot | EC2, Fargate Spot (ECS) | Rẻ tới khoảng 90%, có thể bị thu hồi (EC2 báo trước 2 phút) |

- Lambda rẻ khi tải thưa hoặc thất thường. Tải cao đều 24/7 thì Fargate hoặc EC2 thường rẻ hơn.
- Batch job chịu gián đoạn: **AWS Batch** trên Spot.

Phép tính điểm giao nhau giữa Lambda và Fargate ở [bài Cost Optimization](../03-architecture-patterns/05-cost-optimization.md).

## Chọn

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

Viết phần nghiệp vụ tách khỏi phần nhận request thì việc đổi nhà sau này nhẹ đi nhiều. Handler của Lambda chỉ đọc event rồi gọi hàm nghiệp vụ, controller của Express cũng vậy.

## Cấu hình mẫu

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

## Hỏng ở đâu

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Database hết kết nối khi Lambda tăng tải | Mở kết nối trong handler, thiếu RDS Proxy |
| Lambda chạy lặp vô hạn, hoá đơn tăng | Ghi kết quả vào đúng bucket kích hoạt nó |
| Task không khởi động, lỗi pull image | Execution role thiếu quyền ECR, hoặc subnet không có đường ra |
| Task chạy nhưng gọi S3 bị từ chối | Quyền đặt nhầm ở execution role thay vì task role |
| Đăng nhập lúc được lúc không | Session nằm trong RAM của một máy |

## Tình huống

**Tình huống:** Job ETL chạy 3 giờ mỗi đêm, chịu được chạy lại, cần chi phí thấp.
**Đáp án đúng:** AWS Batch trên Spot (EC2 hoặc Fargate).
**Vì sao:** Vượt giới hạn Lambda. Batch lo hàng đợi job và retry, Spot giảm giá.

**Tình huống:** API có tải gần 0 phần lớn ngày, thỉnh thoảng tăng vọt, mỗi request dưới 1 giây, đội nhỏ.
**Đáp án đúng:** API Gateway + Lambda.
**Vì sao:** Không trả tiền khi rảnh và không phải quản capacity.

## Câu hỏi phỏng vấn

> [!question]- Cold start là gì, giảm thế nào?
> Thời gian tạo environment và chạy phần khởi tạo cho request đầu. Giảm bằng Provisioned Concurrency, SnapStart, giảm dependency, tăng memory.

> [!question]- Khi nào chuyển từ Lambda sang container?
> Tải cao đều làm chi phí Lambda vượt container, cần chạy quá 30 phút, cần connection lâu dài hoặc kiểm soát runtime.

> [!question]- ECS hay EKS?
> ECS đơn giản, tích hợp AWS sâu, không phí control plane. EKS khi đội đã có kỹ năng Kubernetes hoặc cần chạy đa môi trường, đổi lại phí cluster và việc nâng cấp version.

> [!question]- Làm sao dùng Spot an toàn cho web tier?
> Auto Scaling Group mixed instances: một phần On-Demand làm nền, phần còn lại Spot trên nhiều instance type và AZ, xử lý thông báo thu hồi và connection draining.

## Tham khảo

- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [Fargate task definitions](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-tasks-services.html)
- [ECS Managed Instances](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ManagedInstances.html)
- [AWS service availability changes](https://aws.amazon.com/about-aws/whats-new/2026/03/aws-service-availability)
