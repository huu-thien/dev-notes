---
title: "CloudWatch, CloudTrail, AWS Config và X-Ray"
status: done
---

# CloudWatch, CloudTrail, AWS Config và X-Ray

> [!summary] Tóm tắt 30 giây
> - **CloudWatch**: hệ thống đang chạy ra sao (metric, log, alarm).
> - **CloudTrail**: **ai** đã gọi API nào, lúc nào, từ đâu.
> - **AWS Config**: resource **được cấu hình thế nào**, đã đổi ra sao, có đúng rule không.
> - **X-Ray**: một request đi qua những service nào và chậm ở đâu.
> - EC2 không tự gửi metric **memory và dung lượng đĩa**: cần CloudWatch agent.

## Mục lục

- [1. Bốn câu hỏi, bốn công cụ](#1-bốn-câu-hỏi-bốn-công-cụ)
- [2. CloudWatch metrics](#2-cloudwatch-metrics)
- [3. CloudWatch alarms](#3-cloudwatch-alarms)
- [4. CloudWatch Logs](#4-cloudwatch-logs)
- [5. AWS X-Ray](#5-aws-x-ray)
- [6. CloudTrail](#6-cloudtrail)
- [7. AWS Config](#7-aws-config)
- [8. Tình huống thiết kế](#8-tình-huống-thiết-kế)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Bốn câu hỏi, bốn công cụ

| Câu hỏi | Công cụ | Ví dụ |
|---|---|---|
| Có đang chậm, lỗi không? | CloudWatch metrics và alarms | p99 latency của ALB tăng |
| Lỗi cụ thể là gì? | CloudWatch Logs | stack trace |
| Ai đã làm? | CloudTrail | ai gọi `DeleteBucket` |
| Cấu hình đúng chuẩn chưa? | AWS Config | security group mở port 22 ra `0.0.0.0/0` |
| Chậm ở khâu nào? | X-Ray | 80% thời gian ở query DynamoDB |

```mermaid
flowchart LR
    APP[Ứng dụng trên EC2 ECS Lambda] -->|metric log trace| CW[CloudWatch và X-Ray]
    API[Mọi API call AWS] --> CT[CloudTrail]
    RES[Resource thay đổi] --> CFG[AWS Config]
    CW --> AL[Alarm]
    CT --> EB[EventBridge]
    CFG --> EB
    AL --> ACT[SNS, Auto Scaling, EC2 action, Lambda]
    EB --> ACT
```

## 2. CloudWatch metrics

- Metric thuộc **namespace** (`AWS/EC2`), phân biệt bằng **dimension** (`InstanceId`).
- EC2 **basic monitoring** 5 phút (miễn phí), **detailed** 1 phút (tính phí). Custom metric độ phân giải cao tới 1 giây.
- Lưu trữ tự động gộp dần: dữ liệu dưới 60 giây giữ 3 giờ, 1 phút giữ 15 ngày, 5 phút giữ 63 ngày, 1 giờ giữ 455 ngày.
- Metric EC2 có sẵn: CPU, network, disk I/O của instance store, status check. **Không có** memory, swap, % đĩa đã dùng.

```json
{
  "agent": { "metrics_collection_interval": 60 },
  "metrics": {
    "metrics_collected": {
      "mem":  { "measurement": ["mem_used_percent"] },
      "disk": { "measurement": ["used_percent"], "resources": ["/"] }
    }
  }
}
```

**Embedded Metric Format** cho Lambda/ECS ghi metric ngay trong dòng log JSON, không gọi `PutMetricData`.

## 3. CloudWatch alarms

Trạng thái: `OK`, `ALARM`, `INSUFFICIENT_DATA`. Cấu hình: period, số evaluation period, **M trong N** datapoint, cách xử lý missing data.

| Loại | Dùng khi |
|---|---|
| Metric alarm | ngưỡng cố định, hoặc metric math |
| Anomaly detection | ngưỡng thay đổi theo giờ, ngày |
| Composite alarm | gộp nhiều alarm bằng AND/OR để giảm báo động ồn |

Action: SNS, Auto Scaling, Lambda, và với EC2 là **stop, terminate, reboot, recover**. `recover` dùng khi system status check lỗi (phần cứng host): giữ nguyên instance ID, IP, EBS. EC2 cũng có tự phục hồi mặc định trên các loại instance được hỗ trợ.

```bash
aws cloudwatch put-metric-alarm --alarm-name api-5xx --namespace AWS/ApplicationELB \
  --metric-name HTTPCode_Target_5XX_Count --statistic Sum --period 60 \
  --dimensions Name=LoadBalancer,Value=app/demo/0123456789abcdef \
  --evaluation-periods 5 --datapoints-to-alarm 3 --threshold 10 \
  --comparison-operator GreaterThanThreshold --treat-missing-data notBreaching \
  --alarm-actions arn:aws:sns:ap-southeast-1:123456789012:oncall
```

## 4. CloudWatch Logs

- **Log group** chứa **log stream**. Retention mặc định **không bao giờ hết hạn**: hãy đặt retention.
- Log class: **Standard** (đầy đủ tính năng), **Infrequent Access** (ingest rẻ hơn, ít tính năng), **Delivery** (chuyển log tới S3/Firehose). Class không đổi được sau khi tạo log group. Có thêm tuỳ chọn **intelligent tiering** tự chuyển dữ liệu ít đọc sang tầng rẻ.
- **Logs Insights** để query.
- **Metric filter** biến pattern trong log thành metric để alarm.
- **Subscription filter** đẩy log realtime tới Lambda, Data Firehose, Kinesis, OpenSearch.
- Xuất dài hạn: Firehose sang S3 rồi query bằng Athena.
- Gom log nhiều account, region: log centralization hoặc cross-account observability.

```text
fields @timestamp, @message
| filter @message like /ERROR/
| stats count() as errors by bin(5m)
| sort @timestamp desc
```

Cách ghi log có cấu trúc ở tầng ứng dụng: xem [logging của backend](../../../04-backend/logging/01-logging.md).

### Các tính năng quan sát khác

**Synthetics** (canary gọi endpoint định kỳ), **RUM** (đo trải nghiệm trên browser thật), **Application Signals** (SLO theo service), **Contributor Insights** (top key gây tải), **Container Insights**, **Lambda Insights**, **Database Insights**, **Metric Streams** (đẩy metric ra ngoài), **Internet Monitor**. Cần Prometheus/Grafana chuẩn: **Amazon Managed Service for Prometheus** và **Amazon Managed Grafana**.

## 5. AWS X-Ray

Ghi **trace** gồm các segment, dựng **service map**, có **sampling** để giảm chi phí. Bật sẵn được ở Lambda và API Gateway, ứng dụng khác dùng OpenTelemetry (ADOT). X-Ray SDK và daemon đời cũ đang được AWS chuyển sang OpenTelemetry: code mới nên instrument bằng OpenTelemetry.

## 6. CloudTrail

| Thành phần | Nội dung |
|---|---|
| Event history | **90 ngày** management event, miễn phí, không cần cấu hình |
| Trail | Ghi liên tục vào S3 (kèm CloudWatch Logs tuỳ chọn). Nên bật multi-region |
| Organization trail | Một trail cho mọi account trong Organizations |
| Data events | Đọc ghi object S3, invoke Lambda, item DynamoDB... **không bật mặc định**, tính phí |
| Insights events | Phát hiện mức gọi API bất thường |
| Log file integrity validation | Digest ký số để chứng minh log không bị sửa |

CloudTrail không realtime: sự kiện thường tới sau vài phút. Muốn phản ứng tự động, dùng EventBridge bắt sự kiện `AWS API Call via CloudTrail`.

> [!warning]
> **CloudTrail Lake** (kho query bằng SQL) không nhận khách hàng mới từ 31/05/2026. Thiết kế mới: trail vào S3 rồi Athena, hoặc đưa sự kiện vào CloudWatch.

Bảo vệ log: bucket ở account log-archive riêng, SCP cấm `cloudtrail:StopLogging`, S3 Object Lock nếu cần WORM, mã hoá SSE-KMS.

## 7. AWS Config

- **Configuration recorder** ghi configuration item mỗi khi resource đổi (**continuous**) hoặc mỗi ngày (**daily**).
- **Rule**: managed (ví dụ `encrypted-volumes`, `s3-bucket-public-read-prohibited`) hoặc custom (Lambda, Guard).
- **Conformance pack**: bộ rule và remediation đóng gói. **Aggregator**: xem compliance nhiều account, region.
- **Remediation**: chạy Systems Manager Automation khi vi phạm.
- Config là **phát hiện**, không chặn thao tác. Muốn chặn trước: SCP/RCP, IAM, hoặc CloudFormation Guard và proactive control của [Control Tower](./20-governance-and-other-services.md).

```mermaid
flowchart LR
    C[SG bị mở port 22] --> R[Config rule NON_COMPLIANT]
    R --> S[SSM Automation gỡ rule]
    R --> E[EventBridge gửi SNS]
```

**Audit Manager** đã ngừng nhận khách hàng mới (04/2026): thay bằng conformance pack và Security Hub CSPM.

## 8. Tình huống thiết kế

### Bộ giám sát tối thiểu cho web app ALB, ECS, RDS

| Tầng | Alarm |
|---|---|
| ALB | `HTTPCode_Target_5XX_Count`, `TargetResponseTime` p99, `UnHealthyHostCount` |
| ECS | CPU, memory, số task đang chạy thấp hơn desired |
| RDS | `FreeStorageSpace`, `DatabaseConnections`, `CPUUtilization`, replica lag |
| SQS | `ApproximateAgeOfOldestMessage`, số message trong DLQ |
| Ngân sách | AWS Budgets |

Nên gộp bằng composite alarm, chỉ gọi người trực khi người dùng bị ảnh hưởng.

### Kiểm toán cho nhiều account

```mermaid
flowchart LR
    A1[Account prod] --> OT[Organization trail]
    A2[Account dev] --> OT
    OT --> B[(S3 ở account log archive)]
    B --> ATH[Athena]
    A1 --> AGG[Config aggregator]
    A2 --> AGG
```

Câu Athena tìm ai đã xoá bucket:

```sql
SELECT eventtime, useridentity.arn, sourceipaddress, requestparameters
FROM cloudtrail_logs
WHERE eventname = 'DeleteBucket'
ORDER BY eventtime DESC;
```

### Tự sửa vi phạm bằng Config

Rule `restricted-ssh` đánh dấu security group mở 22 ra internet, remediation chạy runbook `AWS-DisablePublicAccessForSecurityGroup`, đồng thời EventBridge báo SNS để người chủ biết vì sao rule bị gỡ.

## 9. Lỗi thường gặp

- ❌ Tìm nguyên nhân ứng dụng chậm trong CloudTrail. ✅ Metric, log, trace.
- ❌ Alarm trực tiếp trên log. ✅ Metric filter rồi alarm.
- ❌ Nghĩ Event history là đủ cho audit nhiều năm. ✅ Tạo trail ghi vào S3.
- ❌ Đợi thấy memory metric của EC2 trong console mặc định. ✅ Cài CloudWatch agent.
- ❌ Để log group không retention. ✅ Đặt retention, đưa log cũ sang S3.
- ❌ Dùng Config để "ngăn" tạo EBS không mã hoá. ✅ Bật EBS encryption by default và chặn bằng SCP.

## 10. Câu hỏi phỏng vấn

> [!question]- Security group bị mở ra internet. Điều tra và phòng lặp lại thế nào?
> Config cho dòng thời gian cấu hình, CloudTrail cho principal và IP đã gọi `AuthorizeSecurityGroupIngress`. Phòng: Config rule kèm auto-remediation, SCP hạn chế ai được sửa, dùng Session Manager để không cần mở 22.

> [!question]- Alarm kêu liên tục rồi tắt (flapping), sửa sao?
> Dùng M-of-N, kéo dài period, composite alarm, anomaly detection, và xử lý missing data đúng.

> [!question]- Metric, log, trace khác nhau thế nào?
> Metric là số theo thời gian, rẻ, dùng để phát hiện. Log là chi tiết từng sự kiện, dùng để điều tra. Trace nối các chặng của một request, dùng để định vị.

## Tham khảo

- [CloudWatch User Guide](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/WhatIsCloudWatch.html)
- [CloudWatch Logs log classes](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatch_Logs_Log_Classes.html)
- [CloudTrail User Guide](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-user-guide.html)
- [AWS Config Developer Guide](https://docs.aws.amazon.com/config/latest/developerguide/WhatIsConfig.html)
- [CloudTrail Lake availability change](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-lake-service-availability-change.html)

---

← [12. CloudFront](./12-cloudfront.md) · [14. KMS, Secrets Manager, Parameter Store](./14-kms-secrets-manager-parameter-store.md) →
