---
title: "Disaster Recovery: RTO, RPO và đường quay về"
status: done
---

# Disaster Recovery: RTO, RPO và đường quay về

> [!summary]
> DR trả lời hai câu của bên kinh doanh: được ngừng bao lâu (RTO) và được mất bao nhiêu dữ liệu (RPO). Mỗi con số nhỏ đi thì chi phí tăng nhanh. Nhân bản dữ liệu giúp RPO thấp nhưng nhân bản cả lỗi, nên luôn cần backup riêng. Kế hoạch chưa diễn tập thì chỉ là tài liệu.

## Mục lục

- [Thảm hoạ nào](#thảm-hoạ-nào)
- [RTO và RPO](#rto-và-rpo)
- [Bốn chiến lược](#bốn-chiến-lược)
- [Sao chép dữ liệu](#sao-chép-dữ-liệu)
- [Chuyển traffic](#chuyển-traffic)
- [Quay về](#quay-về)
- [Hỏng dữ liệu và tấn công](#hỏng-dữ-liệu-và-tấn-công)
- [Diễn tập](#diễn-tập)
- [Cái giá](#cái-giá)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Thảm hoạ nào

Hình dung cả Region biến mất thì dễ, nhưng đó là loại hiếm. Mỗi loại cần thứ khác nhau:

| Sự cố | Nhân bản liên Region giúp được? | Thứ thật sự cứu bạn |
|---|---|---|
| Xoá nhầm, migration hỏng dữ liệu | Không, lỗi được chép sang ngay | Point-in-time recovery |
| Ransomware, account bị chiếm | Không | Backup ở account khác, có khoá |
| Deploy lỗi | Không | Rollback |
| Mất một AZ | Không cần | Multi-AZ |
| Mất cả Region | Có | Các chiến lược bên dưới |

Ba dòng đầu xảy ra thường xuyên hơn dòng cuối rất nhiều. Hãy làm chúng trước.

## RTO và RPO

```mermaid
flowchart LR
    B["Bản sao tốt cuối cùng"] -->|"RPO: dữ liệu mất"| X["Sự cố"]
    X -->|"RTO: thời gian ngừng"| R["Dịch vụ chạy lại"]
```

- Backup mỗi 24 giờ thì RPO xấu nhất là gần 24 giờ.
- RTO gồm cả **phát hiện, quyết định, khôi phục, chuyển traffic, kiểm tra**, không chỉ thời gian restore.
- RTO, RPO là quyết định của nghiệp vụ, khác nhau theo từng hệ thống.

"Disaster" gồm: thiên tai, lỗi cả Region, lỗi người (xóa nhầm), deploy hỏng dữ liệu, ransomware, account bị chiếm. Mỗi loại cần biện pháp khác nhau.

Đừng hỏi bên kinh doanh "anh muốn RTO bao nhiêu", câu trả lời luôn là 0. Hỏi "ngừng một giờ mất bao nhiêu tiền" và đưa kèm giá của từng phương án. Mỗi hệ thống một mức: thanh toán vài phút, báo cáo nội bộ một ngày.

### Mổ xẻ RTO

Ứng dụng có database 2 TB, chiến lược backup và restore, người ta ghi RTO "2 giờ". Tính thật:

```text
phát hiện và xác nhận đúng là Region hỏng        15 phút
họp, quyết định chuyển                           30 phút
dựng hạ tầng bằng IaC                            25 phút
restore database                              60-120 phút
sửa secret, key, endpoint còn trỏ chỗ cũ         30 phút
kiểm tra, đổi DNS, chờ TTL                       20 phút
                                            → 3 đến 4 giờ
```

Restore chỉ là một phần. Bước quyết định thường bị quên hoàn toàn, vì vậy cần ghi trước ai được quyền quyết và dựa trên điều kiện nào.

## Bốn chiến lược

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

Điểm phân biệt pilot light và warm standby là một câu: *đổi DNS ngay bây giờ thì Region kia có trả lời được request không?* Pilot light thì không, phải bật máy trước. Warm standby thì được, dù yếu.

Warm standby có một lợi ích khác: nó đang chạy nên bạn biết nó chạy được. Pilot light tắt máy sáu tháng thì AMI cũ, cấu hình lệch, và hôm cần mới lộ ra.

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

## Sao chép dữ liệu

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

RPO thật là **độ trễ replication tại đúng lúc sự cố**. Bình thường dưới một giây, nhưng Region đang gặp vấn đề mạng thì độ trễ đã tăng dần từ trước đó. Đặt alarm cho độ trễ, và khi nó vượt RPO đã cam kết thì coi đó là một sự cố.

## Chuyển traffic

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

## Quay về

Phần hay bị bỏ trống trong kế hoạch. Region cũ sống lại với dữ liệu tới lúc sự cố, còn Region DR đã nhận ghi được sáu tiếng. Bật lại Region cũ là có hai database cùng nhận ghi, gọi là **split brain**, và gộp lại bằng tay cực kỳ đau đớn.

Trình tự an toàn: khoá ghi ở Region cũ *trước* khi nó trở lại, giữ lại các giao dịch chưa kịp sao chép để đối soát, dựng nhân bản theo chiều ngược, chờ bắt kịp, rồi chuyển về bằng switchover có kế hoạch. Không có gì gấp, vì hệ thống đang chạy tốt ở Region DR.

## Hỏng dữ liệu và tấn công

- **Point-in-time recovery**: RDS, Aurora giữ automated backup tối đa 35 ngày, DynamoDB PITR tối đa 35 ngày.
- S3 versioning và Object Lock.
- Backup ở **account khác**, người quản workload không xóa được.

Với dữ liệu hỏng, khôi phục toàn bộ về hôm qua là mất cả ngày làm việc đúng. Thường nên restore ra một bản riêng rồi sửa chọn lọc các bản ghi sai. Muốn vậy phải biết lúc nào bắt đầu sai, nên nhật ký thay đổi ở tầng ứng dụng rất đáng giá.

## Diễn tập

Bắt đầu nhỏ: mỗi tháng restore một backup ra môi trường riêng và chạy ứng dụng trên đó. Mỗi quý hoặc nửa năm chuyển thật sang Region DR, bấm giờ, ghi lại mọi bước phải làm tay. Những thứ thường phát hiện: quota ở Region DR còn mặc định, key KMS không có ở đó, một dịch vụ phụ ghi cứng tên Region, và người duy nhất biết quy trình đang nghỉ phép.

## Cái giá

| Yếu tố | Đánh đổi |
|---|---|
| RTO, RPO thấp | Chi phí và độ phức tạp tăng |
| Đồng bộ liên Region | RPO 0 nhưng latency ghi cao |
| Failover tự động | Nhanh nhưng có thể failover nhầm |
| Active/Active | Phải giải quyết xung đột ghi |

## Tình huống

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

## Tham khảo

- [Disaster recovery options in the cloud](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html)
- [Aurora Global Database switchover and failover](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html)
- [DynamoDB multi-Region strong consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/global-tables-mrsc.html)
- [AWS Backup logically air-gapped vault](https://docs.aws.amazon.com/aws-backup/latest/devguide/logicallyairgappedvault.html)
- [Amazon Application Recovery Controller](https://docs.aws.amazon.com/r53recovery/latest/dg/what-is-route53-recovery.html)
- [Route 53 health checks](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-determining-health-of-endpoints.html)
