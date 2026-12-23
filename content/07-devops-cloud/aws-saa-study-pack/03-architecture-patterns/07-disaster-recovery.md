---
title: "Disaster Recovery"
status: done
---

# Disaster Recovery

> [!summary] Tóm tắt 30 giây
> - **RTO**: được phép ngừng bao lâu. **RPO**: được phép mất bao nhiêu dữ liệu (tính bằng thời gian).
> - Bốn chiến lược, rẻ và chậm tới đắt và nhanh: **Backup & Restore → Pilot Light → Warm Standby → Multi-site Active/Active**.
> - Pilot Light chưa phục vụ được request nếu không bật thêm. Warm Standby phục vụ được ngay ở quy mô nhỏ.
> - Replication **không thay** backup: xóa nhầm và dữ liệu hỏng cũng được sao chép sang.
> - DR chưa diễn tập thì chưa phải DR.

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

- Quy đổi mô tả nghiệp vụ thành RTO, RPO.
- Chọn chiến lược theo RTO, RPO và ngân sách.
- Biết khả năng DR của Aurora, DynamoDB, S3, RDS, AWS Backup.
- Thiết kế đường chuyển traffic khi failover.

## Practical understanding

### RTO và RPO

```mermaid
flowchart LR
    B["Bản sao tốt cuối cùng"] -->|"RPO: dữ liệu mất"| X["Sự cố"]
    X -->|"RTO: thời gian ngừng"| R["Dịch vụ chạy lại"]
```

- Backup mỗi 24 giờ thì RPO xấu nhất là gần 24 giờ.
- RTO gồm cả **phát hiện, quyết định, khôi phục, chuyển traffic, kiểm tra**, không chỉ thời gian restore.
- RTO, RPO là quyết định của nghiệp vụ, khác nhau theo từng hệ thống.

"Disaster" gồm: thiên tai, lỗi cả Region, lỗi người (xóa nhầm), deploy hỏng dữ liệu, ransomware, account bị chiếm. Mỗi loại cần biện pháp khác nhau.

### Bốn chiến lược

| Chiến lược | Ở Region DR khi bình thường | RTO, RPO điển hình | Chi phí |
|---|---|---|---|
| Backup & Restore | Chỉ có backup | Hàng giờ | Thấp nhất |
| Pilot Light | Dữ liệu sao chép liên tục, compute tắt hoặc chưa tạo | Hàng chục phút | Thấp |
| Warm Standby | Bản đầy đủ thu nhỏ đang chạy | Phút | Vừa tới cao |
| Multi-site Active/Active | Đầy đủ, đang phục vụ người dùng | Gần 0 | Cao nhất |

Các mốc thời gian theo sơ đồ của AWS chỉ là bậc độ lớn. Kết quả thật phụ thuộc mức tự động hóa và kích thước dữ liệu.

```mermaid
flowchart TB
    subgraph BR["Backup và Restore"]
        b1["Backup ở Region DR"] --> b2["Sự cố: dựng hạ tầng bằng IaC rồi restore"]
    end
    subgraph PL["Pilot Light"]
        p1["DB replica chạy sẵn"] --> p2["Sự cố: promote, bật compute, scale"]
    end
    subgraph WS["Warm Standby"]
        w1["Stack thu nhỏ chạy sẵn"] --> w2["Sự cố: promote, scale up"]
    end
    subgraph AA["Active Active"]
        a1["Hai Region cùng phục vụ"] --> a2["Sự cố: rút Region hỏng khỏi định tuyến"]
    end
```

Còn biến thể **hot standby**: Region DR đủ quy mô production nhưng không nhận traffic, không phải chờ scale.

### Backup & Restore

- **AWS Backup**: kế hoạch tập trung cho EBS, EC2, RDS, Aurora, DynamoDB, EFS, FSx, S3 và nhiều service; copy **sang Region khác và account khác**.
- **Vault Lock** (compliance mode): không ai xóa được trước hạn, kể cả root. **Logically air-gapped vault** khóa sẵn kiểu đó và chia sẻ được sang account khác để khôi phục.
- **Restore testing** của AWS Backup kiểm chứng backup khôi phục được.
- Hạ tầng phải là **code** (CloudFormation, CDK, Terraform), AMI phải có ở Region DR, nếu không RTO sẽ kéo dài.

```yaml
# AWS Backup: hằng ngày, giữ 35 ngày, copy sang vault ở Region khác
DrPlan:
  Type: AWS::Backup::BackupPlan
  Properties:
    BackupPlan:
      BackupPlanName: dr-daily
      BackupPlanRule:
        - RuleName: daily
          TargetBackupVault: primary-vault
          ScheduleExpression: cron(0 17 * * ? *)
          Lifecycle:
            DeleteAfterDays: 35
          CopyActions:
            - DestinationBackupVaultArn: !Ref DrVaultArn
              Lifecycle:
                DeleteAfterDays: 35
```

Kế hoạch còn cần `AWS::Backup::BackupSelection` để chọn resource (thường theo tag).

### Sao chép dữ liệu

| Service | Cơ chế liên Region | RPO, RTO |
|---|---|---|
| Aurora Global Database | Sao chép ở tầng storage, tối đa 10 Region phụ | Lag thường dưới 1 giây, failover cỡ phút |
| RDS cross-Region Read Replica | Bất đồng bộ của engine | Theo lag, promote mất vài phút |
| RDS cross-Region automated backup | Copy snapshot và log | PITR ở Region DR, RTO là thời gian restore |
| DynamoDB global tables (MREC, mặc định) | Bất đồng bộ, ghi ở mọi Region | RPO cỡ giây, last writer wins |
| DynamoDB global tables (MRSC) | Đồng bộ, 3 Region (có thể một witness) | RPO 0 |
| S3 Cross-Region Replication | Bất đồng bộ, cần versioning | Phần lớn nhanh, có Replication Time Control mốc 15 phút |
| ElastiCache Global Datastore | Bất đồng bộ | Cỡ giây |
| AWS Elastic Disaster Recovery | Sao chép block từ server | RPO cỡ giây, RTO cỡ phút |

Ghi chú:

- Aurora Global Database có **switchover** (chủ động, không mất dữ liệu) và **failover** (khi Region chính hỏng, có thể mất phần chưa sao chép).
- MRSC đổi lấy latency ghi cao hơn, chế độ consistency chọn lúc tạo, và chỉ có ở một số bộ Region.
- S3 replication mặc định không sao chép delete marker và không tự chép object đã có trước khi bật rule (dùng S3 Batch Replication).
- Elastic Disaster Recovery dùng cho server (on-premises, cloud khác, EC2), không dùng cho RDS.

### Chuyển traffic

| Cách | Đặc điểm |
|---|---|
| Route 53 failover routing | Health check 30 giây (hoặc 10 giây), ngưỡng mặc định 3 lần. Chịu ảnh hưởng DNS TTL |
| Global Accelerator | IP anycast giữ nguyên, chuyển endpoint theo health, không phụ thuộc DNS cache |
| CloudFront origin failover | Thử origin phụ theo từng request (GET, HEAD, OPTIONS) |
| ARC routing control | Công tắc bật tắt Region, thao tác trên data plane |
| ARC Region switch | Kế hoạch điều phối toàn bộ bước failover |

**Data plane và control plane**: khi sự cố, ưu tiên thao tác data plane. Sửa bản ghi DNS, scale ASG, tạo resource là control plane và kém tin cậy hơn lúc khủng hoảng.

**Tự động hay thủ công**: failover liên Region nhầm gây mất dữ liệu và gián đoạn. Nhiều tổ chức để **con người quyết định**, còn các bước đã tự động hóa sau một nút bấm.

```mermaid
sequenceDiagram
    participant M as Giám sát
    participant O as Người trực
    participant DB as Database DR
    participant C as Compute DR
    participant T as Định tuyến
    M->>O: Alarm Region chính
    O->>O: Xác nhận và quyết định failover
    O->>DB: Promote thành writer
    O->>C: Scale lên đủ tải
    O->>C: Chạy smoke test
    O->>T: Chuyển traffic sang DR
```

Đừng quên: secret, KMS key (multi-Region key hoặc key riêng mỗi Region), certificate, container image, quota ở Region DR, và kế hoạch **failback**.

### Chống hỏng dữ liệu và tấn công

- **Point-in-time recovery**: RDS, Aurora giữ automated backup tối đa 35 ngày, DynamoDB PITR tối đa 35 ngày.
- S3 versioning và Object Lock.
- Backup ở **account khác**, người quản workload không xóa được.

## Trade-offs

| Yếu tố | Đánh đổi |
|---|---|
| RTO, RPO thấp | Chi phí và độ phức tạp tăng |
| Đồng bộ liên Region | RPO 0 nhưng latency ghi cao |
| Failover tự động | Nhanh nhưng có thể failover nhầm |
| Active/Active | Phải giải quyết xung đột ghi |

## Lỗi thường gặp

❌ "Đã Multi-AZ nên đã có DR."
✅ Multi-AZ ở trong một Region, và không chống xóa nhầm.

❌ Chỉ backup dữ liệu, hạ tầng dựng tay.
✅ IaC, AMI, image, cấu hình đều có ở Region DR.

❌ Chưa bao giờ restore thử.
✅ Diễn tập định kỳ, đo RTO, RPO thật.

❌ Region DR giữ quota mặc định.
✅ Xin quota và kiểm capacity trước, cân nhắc Capacity Reservation.

## Exam focus

### Must know for exam

- Thứ tự bốn chiến lược theo chi phí và tốc độ.
- Pilot Light: dữ liệu sống, compute tắt. Warm Standby: stack nhỏ đang chạy.
- Aurora Global Database cho RPO giây, RTO phút liên Region.
- DynamoDB global tables cho active-active đa Region.
- Route 53 failover cần health check.

### Important

- AWS Backup copy cross-Region, cross-account, Vault Lock.
- S3 CRR cần versioning ở cả hai bucket.
- AWS Elastic Disaster Recovery cho server on-premises với RPO giây.

### Nice to know

- ARC routing control, Region switch.
- AWS Resilience Hub đánh giá RTO, RPO.

> Cần verify lại theo AWS official docs mới nhất: số Region phụ và Region hỗ trợ thay đổi.

### Decision framework

1. RTO và RPO là bao nhiêu?
2. Phạm vi thảm họa: AZ, Region, lỗi người, tấn công?
3. Chọn chiến lược **rẻ nhất vẫn đạt** RTO, RPO.
4. Dữ liệu đi bằng đường nào, compute dựng thế nào, traffic chuyển bằng gì?

## Common traps

### Trap: RPO thấp nghĩa là RTO thấp

Có replica không có nghĩa app đang chạy ở đó.

### Trap: Read Replica là backup

Nó chép cả lệnh `DROP TABLE`.

### Trap: Active/Active luôn là đáp án

Đề nói chịu được vài giờ và tiết kiệm thì Backup & Restore.

## Mini scenario

**Tình huống:** RTO vài giờ, RPO 24 giờ, ngân sách tối thiểu cho hệ thống báo cáo nội bộ.
**Đáp án đúng:** Backup & Restore: AWS Backup copy sang Region khác, hạ tầng bằng IaC.
**Vì sao:** Đạt yêu cầu với chi phí thấp nhất.

**Tình huống:** RPO dưới vài giây, RTO khoảng 15 phút, không muốn trả tiền cho web server ở Region DR.
**Đáp án đúng:** Pilot Light: Aurora Global Database, ASG desired 0 hoặc chưa tạo, Route 53 failover.
**Vì sao:** Dữ liệu sống liên tục, compute chỉ tốn khi cần.

**Tình huống:** RTO vài phút, ứng dụng ở DR phải xử lý được request ngay khi chuyển.
**Đáp án đúng:** Warm Standby.
**Vì sao:** Đã chạy đầy đủ ở quy mô nhỏ.

**Tình huống:** Ransomware đã chiếm quyền admin của account production.
**Đáp án đúng:** Backup copy sang account riêng, vault khóa compliance.
**Vì sao:** Replica và backup cùng account đều có thể bị xóa hoặc mã hóa.

## Câu hỏi phỏng vấn

> [!question]- Pilot Light khác Warm Standby?
> Pilot Light giữ dữ liệu và phần lõi, app chưa chạy nên không xử lý được request nếu chưa bật thêm. Warm Standby chạy sẵn toàn bộ ở quy mô nhỏ, chỉ cần scale.

> [!question]- Vì sao không nên để failover liên Region hoàn toàn tự động?
> Cảnh báo giả hoặc lỗi thoáng qua có thể kích hoạt chuyển Region, gây mất dữ liệu chưa sao chép, split brain và công failback lớn.

> [!question]- Multi-region active-active xử lý ghi đồng thời thế nào?
> Ghi về một Region (write global), ghi tại chỗ với quy tắc xung đột (last writer wins), chia người dùng theo Region (write partitioned), hoặc dùng sao chép đồng bộ chấp nhận latency cao.

> [!question]- Làm sao chứng minh đạt RTO?
> Diễn tập toàn trình định kỳ từ cảnh báo tới lúc người dùng dùng được, bấm giờ, ghi lại bước thủ công và cải tiến.

## Key takeaways

- RTO, RPO quyết định chiến lược, chi phí đi theo.
- Replication cho RPO thấp, backup để quay lại quá khứ.
- Failover nên dựa trên data plane và đã tự động hóa từng bước.
- Cô lập backup khỏi account workload.
- Diễn tập.

## Checklist tự ôn

- [ ] Tôi xếp đúng bốn chiến lược và nói được khác biệt.
- [ ] Tôi biết RPO của Aurora Global Database, DynamoDB MREC và MRSC.
- [ ] Tôi biết vì sao replication không thay backup.
- [ ] Tôi phân biệt được Route 53 failover và Global Accelerator.
- [ ] Tôi liệt kê được thứ phải chuẩn bị ở Region DR.

## Tham khảo

- [Disaster recovery options in the cloud](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html)
- [Aurora Global Database switchover and failover](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html)
- [DynamoDB multi-Region strong consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/global-tables-mrsc.html)
- [AWS Backup logically air-gapped vault](https://docs.aws.amazon.com/aws-backup/latest/devguide/logicallyairgappedvault.html)
- [Amazon Application Recovery Controller](https://docs.aws.amazon.com/r53recovery/latest/dg/what-is-route53-recovery.html)
- [Route 53 health checks](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-determining-health-of-endpoints.html)

## Xem tiếp / Liên kết liên quan

- **Bài trước:** [06-security-architecture.md](./06-security-architecture.md) · **Bài sau:** [08-migration-and-hybrid.md](./08-migration-and-hybrid.md)
- [01-high-availability.md](./01-high-availability.md)
- [Route 53](../02-core-services/07-route53.md)
- [RDS và Aurora](../02-core-services/04-rds-aurora.md)
