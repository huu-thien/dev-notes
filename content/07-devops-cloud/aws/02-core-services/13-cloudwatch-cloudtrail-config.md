---
title: "CloudWatch, CloudTrail, Config, X-Ray: nhìn vào hệ thống đang chạy"
status: done
---

# CloudWatch, CloudTrail, Config, X-Ray: nhìn vào hệ thống đang chạy

> [!summary]
> Khi có sự cố, bạn cần trả lời lần lượt: có hỏng không, hỏng ở đâu, vì sao, và ai vừa đổi gì. CloudWatch metric trả lời câu đầu, trace trả lời câu hai, log trả lời câu ba, CloudTrail và Config trả lời câu cuối. Phần khó không phải là bật các dịch vụ này mà là chọn số để đo và đặt alarm sao cho người trực còn tin nó.

## Mục lục

- [Dịch vụ nào trả lời câu nào](#dịch-vụ-nào-trả-lời-câu-nào)
- [Metric](#metric)
- [Alarm](#alarm)
- [Log](#log)
- [Trace](#trace)
- [CloudTrail](#cloudtrail)
- [AWS Config](#aws-config)
- [Tình huống thiết kế](#tình-huống-thiết-kế)
- [Một buổi điều tra](#một-buổi-điều-tra)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Dịch vụ nào trả lời câu nào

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

## Metric

Một metric là chuỗi số theo thời gian, xác định bởi namespace, tên và **toàn bộ tập dimension**. Mỗi tổ hợp giá trị dimension là một metric riêng. Hai điều suy ra:

- Gửi metric với dimension `InstanceId` và `Path` thì hỏi theo riêng `Path` sẽ không ra gì, vì CloudWatch không tự cộng gộp custom metric.
- Đưa `userId` vào dimension với 100.000 người dùng tạo 100.000 metric, giá khoảng 0,30 USD mỗi cái mỗi tháng ở bậc đầu. Đây là cách nhanh nhất để có hoá đơn CloudWatch lớn hơn hoá đơn EC2. Giá trị nhiều khả năng như vậy thuộc về log.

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

EC2 không báo RAM và dung lượng đĩa vì AWS nhìn máy ảo từ *bên ngoài*. Hypervisor thấy CPU và gói mạng, còn RAM dùng vào việc gì, filesystem đầy bao nhiêu thì chỉ OS bên trong biết. Vì vậy cần agent.

### Trung bình che mất vấn đề

99 request mất 50 ms và 1 request mất 10 giây cho trung bình 150 ms, trông ổn. p99 thì cho thấy 10 giây. Latency luôn xem theo percentile. Và percentile không cộng trung bình được: p99 của mười máy không phải là trung bình mười con p99, nên phải tính từ dữ liệu gốc.

## Alarm

| Loại | Dùng khi |
|---|---|
| Metric alarm | ngưỡng cố định, hoặc metric math |
| Anomaly detection | ngưỡng thay đổi theo giờ, ngày |
| Composite alarm | gộp nhiều alarm bằng AND/OR để giảm báo động ồn |

Alarm xét N chu kỳ gần nhất, và kêu khi có M chu kỳ vượt ngưỡng. `3 trong 5` chịu được một đỉnh lẻ mà vẫn bắt được lỗi kéo dài.

```bash
aws cloudwatch put-metric-alarm --alarm-name api-5xx --namespace AWS/ApplicationELB \
  --metric-name HTTPCode_Target_5XX_Count --statistic Sum --period 60 \
  --dimensions Name=LoadBalancer,Value=app/demo/0123456789abcdef \
  --evaluation-periods 5 --datapoints-to-alarm 3 --threshold 10 \
  --comparison-operator GreaterThanThreshold --treat-missing-data notBreaching \
  --alarm-actions arn:aws:sns:ap-southeast-1:123456789012:oncall
```

`treat-missing-data` là tham số hay bị bỏ qua mà quyết định đúng sai. Metric đếm lỗi không có điểm nào khi không có lỗi, nên đặt `notBreaching`. Ngược lại, metric nhịp tim như số lần job chạy thành công thì im lặng *chính là* sự cố, phải đặt `breaching`. Mặc định là `missing`, alarm rơi vào `INSUFFICIENT_DATA` và không báo ai.

### Báo cái gì

Báo theo **triệu chứng người dùng thấy**: tỉ lệ lỗi, latency, tuổi của việc cũ nhất trong hàng đợi. CPU 90% mà latency vẫn tốt thì không cần gọi ai dậy. Ngoại lệ là những thứ cạn dần và không cứu kịp: đĩa đầy, chứng chỉ sắp hết hạn, connection gần trần.

Dùng tỉ lệ thay vì số tuyệt đối. 50 lỗi là nghiêm trọng với 100 request và không đáng kể với 1 triệu. Metric math tính được `5xx / tổng`. Khi database sập kéo theo 20 alarm, composite alarm gộp lại thành một cuộc gọi.

Mỗi alarm phải có việc để làm khi nó kêu. Alarm mà ai cũng quen tay tắt đi thì nên xoá, vì nó dạy mọi người bỏ qua cả alarm thật.

`recover` chỉ dùng khi *system* status check lỗi, tức là phần cứng của AWS. Instance status check lỗi là lỗi trong OS của bạn, cách xử lý là reboot.

## Log

Log group mặc định **không bao giờ hết hạn**, và phần đắt là lúc *nạp* (khoảng 0,50 USD mỗi GB ở us-east-1), không phải lúc lưu. Một service bật debug ghi 200 GB mỗi ngày là khoảng 3.000 USD mỗi tháng, dù để retention 1 ngày. Muốn giảm tiền thì phải ghi ít đi hoặc chọn class rẻ hơn.

Ghi log dạng JSON, mỗi dòng có `requestId`. Khi đó Logs Insights tự nhận trường, và một lệnh lọc cho ra toàn bộ câu chuyện của một request.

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

Logs Insights tính tiền theo lượng dữ liệu **quét**, nên thu hẹp khoảng thời gian trước khi chạy. Metric filter chỉ áp cho log tới *sau* khi tạo filter, không tính lại quá khứ.

Với Lambda và container, **Embedded Metric Format** cho phép in một dòng JSON và CloudWatch tự tách ra metric. Không có lời gọi API nào làm chậm request, và bản thân dòng log vẫn giữ chi tiết để tra.

## Trace

Request qua API Gateway, Lambda, hai service rồi DynamoDB mất 3 giây. Log của từng nơi đều ghi "xong". Trace gắn một ID truyền qua mọi chặng nên thấy được 2,7 giây nằm ở một lời gọi, hoặc thấy 40 truy vấn chạy *nối tiếp* đáng lẽ phải song song hay gộp lại.

Ghi **trace** gồm các segment, dựng **service map**, có **sampling** để giảm chi phí. Bật sẵn được ở Lambda và API Gateway, ứng dụng khác dùng OpenTelemetry (ADOT). X-Ray SDK và daemon đời cũ đang được AWS chuyển sang OpenTelemetry: code mới nên instrument bằng OpenTelemetry.

Trace đứt giữa chừng thường do một chặng không truyền tiếp header ngữ cảnh. Chỗ hay đứt nhất là hàng đợi, vì phải tự đưa ngữ cảnh vào message attribute. Lấy mẫu 5% là đủ cho thống kê, nhưng nên luôn giữ các trace có lỗi.

## CloudTrail

Mọi thao tác lên AWS đều là lời gọi API, kể cả bấm trong console. CloudTrail ghi lại ai, từ đâu, lúc nào, tham số gì, kết quả ra sao.

| Thành phần | Nội dung |
|---|---|
| Event history | **90 ngày** management event, miễn phí, không cần cấu hình |
| Trail | Ghi liên tục vào S3 (kèm CloudWatch Logs tuỳ chọn). Nên bật multi-region |
| Organization trail | Một trail cho mọi account trong Organizations |
| Data events | Đọc ghi object S3, invoke Lambda, item DynamoDB... **không bật mặc định**, tính phí |
| Insights events | Phát hiện mức gọi API bất thường |
| Log file integrity validation | Digest ký số để chứng minh log không bị sửa |

Hai loại event cần phân biệt. **Management event** là đổi cấu hình (`CreateBucket`, `RunInstances`). **Data event** là đụng vào dữ liệu (`GetObject`, `Invoke`) và *không được ghi* nếu bạn không bật. Bucket bị lộ mà chưa bật data event thì CloudTrail không trả lời được "file nào đã bị tải". Bật cho các bucket nhạy cảm **trước** khi cần tới.

Khi đọc event, `userIdentity` là phần đáng xem nhất. Với role thì `sessionContext` cho biết role nào và `roleSessionName` cho biết ai mang nó. Vì thế đặt session name có nghĩa (tên người, số build) là việc nhỏ mà cứu bạn lúc điều tra. `sourceIPAddress` là tên dịch vụ như `cloudformation.amazonaws.com` nghĩa là dịch vụ đó gọi thay ai đó.

Event tới S3 trễ trung bình khoảng 5 phút. Cần phản ứng nhanh thì bắt bằng EventBridge.

CloudTrail không realtime: sự kiện thường tới sau vài phút. Muốn phản ứng tự động, dùng EventBridge bắt sự kiện `AWS API Call via CloudTrail`.

> [!warning]
> **CloudTrail Lake** (kho query bằng SQL) không nhận khách hàng mới từ 31/05/2026. Thiết kế mới: trail vào S3 rồi Athena, hoặc đưa sự kiện vào CloudWatch.

Bảo vệ log: bucket ở account log-archive riêng, SCP cấm `cloudtrail:StopLogging`, S3 Object Lock nếu cần WORM, mã hoá SSE-KMS.

## AWS Config

CloudTrail ghi *hành động*, Config ghi *trạng thái*. Hỏi "thứ Ba tuần trước security group này trông thế nào" thì Config trả lời ngay, còn CloudTrail bắt bạn tự cộng dồn mọi thay đổi.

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

Config tính tiền theo mỗi lần ghi nhận thay đổi. Môi trường tạo xoá tài nguyên liên tục (Auto Scaling, CI) có thể tốn nhiều hơn dự kiến. Loại bớt loại tài nguyên không cần, hoặc ghi theo ngày.

Cẩn thận với tự sửa. Rule tự đóng port 22 lúc 2 giờ sáng cũng có thể gỡ đúng lối vào mà người trực đang dùng để cứu hệ thống. Bắt đầu bằng báo cáo, sau đó mới tự động hoá những thứ chắc chắn không có ngoại lệ.

## Tình huống thiết kế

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

## Một buổi điều tra

Alarm báo tỉ lệ 5xx tăng lúc 14:05.

1. **Phạm vi.** Mọi path hay một path? Một AZ hay cả ba? Dashboard ALB tách theo target group và AZ.
2. **Có gì đổi?** Phần lớn sự cố tới sau một thay đổi. Xem lịch sử deploy và CloudTrail từ 13:45.
3. **Giảm thiệt hại trước, tìm nguyên nhân sau.** Deploy lúc 14:01 thì quay lại ngay.
4. **Định vị.** Trace của request lỗi cho thấy chặng nào.
5. **Nguyên nhân.** Log của chặng đó, lọc theo `requestId`.

## Câu hỏi phỏng vấn

> [!question]- EC2 không có metric memory, vì sao?
> AWS đo từ hypervisor, bên ngoài máy ảo. Mức dùng RAM và đĩa là thông tin của OS, phải có agent chạy bên trong gửi ra.

> [!question]- Security group bị mở ra Internet, tìm ai làm và chặn tái diễn thế nào?
> Config cho mốc thời gian và cấu hình trước sau, CloudTrail cho danh tính gọi `AuthorizeSecurityGroupIngress`. Chặn tái diễn bằng SCP hoặc rule trong pipeline IaC, còn Config rule để phát hiện chỗ lọt.

> [!question]- Alarm cứ kêu rồi tắt, làm gì?
> Xem ngưỡng có nằm giữa dao động bình thường không. Dùng M trong N, đổi sang tỉ lệ, kiểm tra cách xử lý dữ liệu thiếu. Nếu nó không dẫn tới hành động nào thì bỏ.

> [!question]- Khách nói chậm mà dashboard bình thường?
> Dashboard đang hiện trung bình, hoặc đo ở server trong khi chậm nằm ở mạng hay trình duyệt. Xem p99, tách theo khách và Region, thêm RUM hoặc canary.

> [!question]- Bucket bị nghi lộ dữ liệu, kiểm tra được gì?
> Data event của CloudTrail nếu đã bật, S3 server access log nếu có. Nếu cả hai đều chưa bật thì chỉ biết cấu hình đã mở từ khi nào, và phải giả định tất cả đã bị đọc.

## Tham khảo

- [CloudWatch User Guide](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/WhatIsCloudWatch.html)
- [CloudWatch Logs log classes](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatch_Logs_Log_Classes.html)
- [CloudTrail User Guide](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-user-guide.html)
- [AWS Config Developer Guide](https://docs.aws.amazon.com/config/latest/developerguide/WhatIsConfig.html)
- [CloudTrail Lake availability change](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-lake-service-availability-change.html)

---

← [12. CloudFront](./12-cloudfront.md) · [14. KMS, Secrets Manager, Parameter Store](./14-kms-secrets-manager-parameter-store.md) →
- [CloudWatch: evaluating an alarm](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/AlarmThatSendsEmail.html)
- [How CloudTrail works](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/how-cloudtrail-works.html)

---

← [12. CloudFront](./12-cloudfront.md) · [14. KMS, Secrets Manager, Parameter Store](./14-kms-secrets-manager-parameter-store.md) →
