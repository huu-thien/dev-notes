---
title: Amazon DynamoDB
status: done
---

# Amazon DynamoDB

> [!summary] Tóm tắt 30 giây
> - NoSQL key-value/document, serverless, độ trễ mili giây ổn định ở quy mô lớn.
> - Thiết kế **theo access pattern**: biết câu query trước, rồi mới chọn partition key / sort key / index.
> - Mỗi partition chịu tối đa **3.000 RCU và 1.000 WCU** → partition key phải phân tán đều, nếu không sẽ **hot partition**.
> - **On-demand** là chế độ mặc định và được khuyến nghị; **provisioned + auto scaling** cho tải ổn định, đoán được.
> - Item tối đa **400 KB**. Đọc eventually consistent (mặc định) hoặc strongly consistent. Có transaction, Streams, TTL, PITR, Global Tables, DAX.

## Mục lục

- [Mục tiêu học](#mục-tiêu-học)
- [Mô hình dữ liệu](#mô-hình-dữ-liệu)
- [Partition key, sort key và hot partition](#partition-key-sort-key-và-hot-partition)
- [Ví dụ thiết kế theo access pattern](#ví-dụ-thiết-kế-theo-access-pattern)
- [GSI và LSI](#gsi-và-lsi)
- [Đọc, ghi và consistency](#đọc-ghi-và-consistency)
- [Capacity mode](#capacity-mode)
- [Streams, TTL và backup](#streams-ttl-và-backup)
- [Global Tables](#global-tables)
- [DAX](#dax)
- [Bảo mật và chi phí](#bảo-mật-và-chi-phí)
- [Chọn cái nào](#chọn-cái-nào)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Exam focus](#exam-focus)
- [Mini scenarios](#mini-scenarios)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)

## Mục tiêu học

- Đổi tư duy từ "chuẩn hoá rồi JOIN" sang "thiết kế theo access pattern".
- Tính được capacity cơ bản, nhận ra hot partition.
- Chọn đúng GSI/LSI, capacity mode, DAX, Global Tables.

## Mô hình dữ liệu

- **Table** chứa **item** (như một row), item gồm **attribute**. Chỉ primary key bắt buộc; các attribute khác tự do.
- Kiểu dữ liệu: String, Number, Binary, Boolean, Null, List, Map (lồng tới 32 cấp), Set.
- Item tối đa **400 KB** (tính cả tên attribute). File lớn → để trong [S3](./03-s3.md), DynamoDB lưu key của object.
- Không có JOIN. Dữ liệu cần lấy cùng nhau thì đặt cùng partition (denormalize).

| Relational (RDS/Aurora) | DynamoDB |
|---|---|
| Thiết kế entity trước, query linh hoạt sau | Liệt kê query trước, thiết kế key sau |
| JOIN, ad-hoc report | Query theo key, không JOIN |
| Scale ghi chủ yếu theo chiều dọc | Scale ngang tự động theo partition |

## Partition key, sort key và hot partition

- **Partition key (PK)**: được hash để quyết định partition vật lý. Tối đa 2.048 byte.
- **Sort key (SK)**, tuỳ chọn: các item cùng PK được sắp theo SK → query theo khoảng (`between`, `begins_with`, `>`). Tối đa 1.024 byte.

```mermaid
flowchart LR
  Req["PK = user#42"] --> H["Hash"]
  H --> P1["Partition 1"]
  H --> P2["Partition 2"]
  H --> P3["Partition 3: item cua user#42 sap theo SK"]
```

Giới hạn **mỗi partition**: 3.000 read unit/giây và 1.000 write unit/giây. **Adaptive capacity** và burst giúp hấp thụ lệch tải, nhưng không cứu được một key duy nhất vượt trần.

| Partition key | Đánh giá | Lý do |
|---|---|---|
| `userId`, `orderId`, `deviceId` | ✅ Tốt | Nhiều giá trị, tải phân tán |
| `status`, `country`, `sensorType` | ❌ Kém | Vài giá trị, dồn tải |
| `date` (khoá là ngày hôm nay) | ❌ Kém | Mọi ghi mới vào một key |

**Write sharding** khi buộc phải ghi dồn một key logic: `2026-12-23#0` … `2026-12-23#9` (chọn suffix ngẫu nhiên hoặc hash), đọc thì query 10 shard rồi gộp.

## Ví dụ thiết kế theo access pattern

Ứng dụng đơn hàng, cần 3 query: (1) thông tin khách, (2) đơn của một khách theo thời gian, (3) tra đơn theo trạng thái.

| PK | SK | Attribute | GSI1PK | GSI1SK |
|---|---|---|---|---|
| `CUST#42` | `PROFILE` | name, email | | |
| `CUST#42` | `ORDER#2026-12-01#A1` | total, status | `STATUS#OPEN` | `2026-12-01` |
| `CUST#42` | `ORDER#2026-12-09#B7` | total, status | | |

- Query (1): `PK = CUST#42 AND SK = PROFILE`.
- Query (2): `PK = CUST#42 AND begins_with(SK, 'ORDER#')`, đọc ngược để lấy mới nhất.
- Query (3): query GSI1. Chỉ item có `GSI1PK` mới xuất hiện trong index (**sparse index**).

```bash
aws dynamodb query --table-name App \
  --key-condition-expression "PK = :pk AND begins_with(SK, :p)" \
  --expression-attribute-values '{":pk":{"S":"CUST#42"},":p":{"S":"ORDER#"}}' \
  --no-scan-index-forward --limit 20
```

Ghi chú: `GSI1PK = STATUS#OPEN` ít giá trị — nếu lượng đơn OPEN lớn thì phải shard. Từ cuối 2025, GSI còn hỗ trợ **multi-attribute key** (mỗi partition key / sort key ghép tới 4 attribute), bớt phải tự nối chuỗi khi ghi.

## GSI và LSI

| Tiêu chí | GSI (Global) | LSI (Local) |
|---|---|---|
| Partition key | Khác bảng gốc được | Phải giống bảng gốc |
| Sort key | Tuỳ chọn | Khác sort key gốc |
| Tạo khi nào | Bất kỳ lúc nào | **Chỉ lúc tạo table** |
| Quota | 20 (tăng được) | 5 (cố định) |
| Capacity | Riêng | Dùng chung bảng |
| Consistency | Chỉ eventually | Eventually hoặc strongly |
| Giới hạn khác | | Item collection ≤ 10 GB |

- GSI thiếu write capacity → **throttle cả ghi vào bảng gốc**.
- **Projection**: `KEYS_ONLY`, `INCLUDE`, `ALL`. Project ít thì rẻ hơn nhưng query index không trả được attribute thiếu.

## Đọc, ghi và consistency

| API | Dùng để | Giới hạn |
|---|---|---|
| `GetItem` / `PutItem` / `UpdateItem` / `DeleteItem` | Một item theo key đầy đủ | |
| `Query` | Nhiều item cùng PK, lọc theo SK | 1 MB mỗi lần, phân trang bằng `LastEvaluatedKey` |
| `Scan` | Đọc cả bảng | 1 MB mỗi lần, tốn capacity |
| `BatchGetItem` | Nhiều item | 100 item, 16 MB |
| `BatchWriteItem` | Put/Delete nhiều item | 25 request, 16 MB |
| `TransactWriteItems` / `TransactGetItems` | ACID nhiều item | 100 item, 4 MB, cùng account và Region |

> `FilterExpression` lọc **sau khi** đã đọc — vẫn tính tiền cho item bị loại.

**Consistency:** đọc mặc định là **eventually consistent**; đặt `ConsistentRead=true` để lấy bản mới nhất (tốn gấp đôi, không áp dụng cho GSI và Streams).

**Capacity unit:**

- 1 RCU = 1 strongly consistent read/giây, hoặc 2 eventually consistent, cho item ≤ 4 KB.
- 1 WCU = 1 write/giây cho item ≤ 1 KB.
- Transaction tốn gấp đôi.

Ví dụ: item 7 KB, 100 lần đọc/giây eventually consistent → làm tròn 8 KB = 2 đơn vị 4 KB → 100 × 2 / 2 = **100 RCU**. Item 2,5 KB, 40 ghi/giây → làm tròn 3 KB → **120 WCU**.

**Conditional write** để chống ghi đè và làm idempotency:

```bash
aws dynamodb put-item --table-name Payments \
  --item '{"PK":{"S":"PAY#req-123"},"amount":{"N":"50"}}' \
  --condition-expression "attribute_not_exists(PK)"
```

## Capacity mode

| | On-demand | Provisioned |
|---|---|---|
| Khai báo capacity | Không | RCU/WCU + auto scaling |
| Tính tiền | Theo request | Theo giờ capacity đã cấp |
| Hợp với | Tải khó đoán, sản phẩm mới, spike | Tải ổn định, đoán được; mua reserved capacity |
| Throttle khi | Vượt trần partition/bảng hoặc tăng đột ngột quá nhanh | Vượt capacity đã cấp |

- Chuyển provisioned → on-demand tối đa 4 lần trong 24 giờ; chiều ngược lại lúc nào cũng được.
- On-demand đặt được **maximum throughput** để chặn hoá đơn bất ngờ.
- **Warm throughput**: xem và làm nóng trước năng lực bảng trước sự kiện lớn.
- Table class **Standard-IA**: lưu trữ rẻ hơn, request đắt hơn — cho bảng lớn ít đọc.

## Streams, TTL và backup

**DynamoDB Streams:** chuỗi thay đổi theo thứ tự trên từng item, giữ **24 giờ**, view: `KEYS_ONLY`, `NEW_IMAGE`, `OLD_IMAGE`, `NEW_AND_OLD_IMAGES`. Dùng Lambda event source mapping để xử lý (xem [Lambda](./09-lambda.md)). Cần giữ lâu hơn hoặc nhiều consumer → **Kinesis Data Streams for DynamoDB** ([Analytics và streaming](./18-analytics-and-streaming.md)).

```mermaid
flowchart LR
  App --> T[("DynamoDB")] --> S["Streams"] --> L["Lambda"]
  L --> OS["OpenSearch"]
  L --> EB["EventBridge"]
  L -.->|"loi lap lai"| DLQ["On-failure destination"]
```

**TTL:** attribute kiểu Number chứa epoch **giây**. Item hết hạn bị xoá **trong vài ngày**, không tức thì, không tốn WCU (trừ replica ở Global Tables). Query phải tự lọc item đã hết hạn nếu cần chính xác.

**Backup:**

- **PITR**: khôi phục tới bất kỳ giây nào trong cửa sổ cấu hình từ 1 đến 35 ngày.
- **On-demand backup** và **AWS Backup**: giữ lâu dài, copy cross-account/Region.
- Restore luôn tạo **bảng mới**.
- Export/Import với S3 không tiêu thụ capacity của bảng (export cần bật PITR).

## Global Tables

Bảng multi-Region, **mọi replica đều ghi được** (active-active), SLA 99,999%.

| | MREC (mặc định) | MRSC |
|---|---|---|
| Replication | Bất đồng bộ, thường ≤ 1 giây | Đồng bộ tới ít nhất 1 Region khác rồi mới trả lời |
| Xung đột | Last writer wins | Ghi đồng thời bị từ chối để retry |
| RPO | > 0 | **0** |
| Số Region | 2 trở lên | Đúng 3 (3 replica, hoặc 2 replica + 1 witness) |
| Độ trễ ghi | Thấp | Cao hơn |

- Không đổi consistency mode tại chỗ.
- Transaction chỉ ACID trong Region thực hiện ghi.
- Hỗ trợ replica đa AWS account (MREC) từ 2026.

## DAX

**DynamoDB Accelerator**: cache write-through, tương thích API DynamoDB, đưa đọc từ mili giây xuống **micro giây**.

- Chạy trong VPC, cluster 1 primary + tối đa 10 read replica node.
- Chỉ cache eventually consistent read; strongly consistent đi thẳng xuống bảng.
- Không giúp workload nặng ghi.

| | DAX | ElastiCache |
|---|---|---|
| Đổi code | Ít (đổi client) | Tự viết logic cache |
| Dùng cho | Chỉ DynamoDB | Mọi nguồn, cả kết quả tính toán |

## Bảo mật và chi phí

- Mã hoá at rest luôn bật (AWS owned key mặc định, hoặc KMS key).
- IAM policy chi tiết tới item/attribute bằng condition `dynamodb:LeadingKeys` — mỗi user chỉ đọc partition của mình. Có resource-based policy.
- Truy cập từ private subnet qua **Gateway VPC Endpoint** (miễn phí) — xem [VPC](./06-vpc.md).
- **Deletion protection** để chống xoá nhầm bảng.

Giảm chi phí: tránh Scan, eventually consistent khi đủ, project index gọn, TTL dọn rác, Standard-IA cho dữ liệu nguội, provisioned + reserved khi tải ổn định.

## Chọn cái nào

| Tín hiệu trong đề | Chọn |
|---|---|
| Key-value, hàng triệu request, latency mili giây, không quản server | DynamoDB |
| JOIN, báo cáo ad-hoc, ràng buộc quan hệ | [RDS/Aurora](./04-rds-aurora.md) |
| Đọc micro giây, đọc nóng lặp lại | DAX |
| Tải không đoán được | On-demand |
| Phản ứng khi dữ liệu đổi | Streams + Lambda |
| Active-active đa Region | Global Tables |
| Analytics trên dữ liệu bảng | Export S3 + Athena |
| Tương thích MongoDB / Cassandra | [DocumentDB / Keyspaces](./16-elasticache-and-purpose-built-databases.md) |

## Lỗi thường gặp

❌ Chọn DynamoDB vì "serverless" trong khi cần JOIN và query linh hoạt.
✅ Dùng Aurora (có Aurora serverless).

❌ Mỗi entity một bảng rồi JOIN ở ứng dụng.
✅ Gom item cần đọc cùng nhau vào chung partition.

❌ `Scan` + `FilterExpression` làm đường truy vấn chính.
✅ Thiết kế PK/SK hoặc GSI để `Query`.

❌ Bị throttle thì chỉ tăng capacity bảng.
✅ Kiểm tra hot key (CloudWatch Contributor Insights), thiết kế lại PK.

❌ Dựa vào TTL để hết hạn chính xác theo giây.
✅ Kiểm tra `expiresAt` khi đọc.

❌ Định thêm LSI sau khi bảng đã chạy.
✅ LSI không thêm được. Dùng GSI.

## Exam focus

### Must know for exam

- PK phân tán đều; hot partition không chữa bằng tăng tổng capacity.
- GSI tạo sau được, LSI thì không.
- On-demand cho tải khó đoán; provisioned + auto scaling cho tải ổn định.
- DAX = cache micro giây; Streams + Lambda = event-driven; Global Tables = multi-Region active-active.
- PITR tối đa 35 ngày; item tối đa 400 KB.

### Important

- Gateway VPC Endpoint, TTL, transaction, Standard-IA.

### Nice to know

- MRSC, multi-attribute key, vector search (ra mắt 2026, ngoài trọng tâm SAA).

## Mini scenarios

**Tình huống:** Bảng đơn hàng PK `orderId` chạy một năm, giờ cần tra theo `customerId`, không downtime.
**Đáp án đúng:** Thêm GSI có PK `customerId`.
**Vì sao:** GSI tạo online được; LSI thì không.

**Tình huống:** IoT dùng PK `sensorType` (5 loại), liên tục `ProvisionedThroughputExceededException` dù đã tăng capacity.
**Đáp án đúng:** Đổi PK thành `deviceId` (hoặc `sensorType#deviceId`).
**Vì sao:** Trần nằm ở partition, không phải bảng.

**Tình huống:** Game leaderboard theo khu vực, ghi bùng nổ khi có sự kiện.
**Đáp án đúng:** Bảng on-demand, PK `gameId#region#shard`, GSI có sort key là điểm số; làm nóng trước sự kiện.
**Vì sao:** Range query theo điểm cần sort key, shard tránh một key region quá tải.

## Câu hỏi phỏng vấn

> [!question]- Single-table design là gì, khi nào không nên?
> Đặt nhiều loại entity vào một bảng với PK/SK tổng quát để lấy dữ liệu liên quan bằng một Query. Không nên khi access pattern còn thay đổi nhiều, cần analytics linh hoạt, hoặc team chưa quen — chi phí bảo trì cao.

> [!question]- Làm sao xử lý message trùng khi ghi?
> Conditional write `attribute_not_exists` trên idempotency key, kèm TTL để dọn; cần nhiều item thì dùng transaction với `ClientRequestToken`.

> [!question]- Vì sao GSI chỉ eventually consistent?
> GSI là bản sao được cập nhật bất đồng bộ từ bảng gốc, nên có độ trễ lan truyền.

> [!question]- Khi nào provisioned rẻ hơn on-demand?
> Khi mức sử dụng capacity đều và cao, nhất là kèm reserved capacity. Tải thấp và giật cục thì on-demand rẻ hơn vì không trả cho capacity rỗi.

## Checklist tự ôn

- [ ] Tôi tính được RCU/WCU cho item và tần suất cho trước.
- [ ] Tôi phân biệt GSI và LSI.
- [ ] Tôi biết cách phát hiện và sửa hot partition.
- [ ] Tôi biết khi nào DynamoDB không phù hợp.

## Tham khảo

- [DynamoDB quotas](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/ServiceQuotas.html)
- [Constraints](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html)
- [Partition key design](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html)
- [Capacity modes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/capacity-mode.html)
- [Global tables](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/V2globaltables_HowItWorks.html)
- [Time to Live](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html)
- [Multi-attribute keys](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/GSI.DesignPattern.MultiAttributeKeys.html)

---

← [RDS và Aurora](./04-rds-aurora.md) · [VPC](./06-vpc.md) → · Liên quan: [RDS vs Aurora vs DynamoDB](../04-comparison-guides/02-rds-vs-aurora-vs-dynamodb.md) · [Performance efficiency](../03-architecture-patterns/04-performance-efficiency.md)
