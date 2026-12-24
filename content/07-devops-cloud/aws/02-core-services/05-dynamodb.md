---
title: "Amazon DynamoDB: partition, thiết kế key và chi phí"
status: done
---

# Amazon DynamoDB: partition, thiết kế key và chi phí

> [!summary]
> DynamoDB là một bảng băm phân tán. Đưa đúng key thì trả lời trong vài mili giây, bảng 1 GB hay 100 TB như nhau. Đổi lại, nó chỉ trả lời tốt những câu hỏi mà key đã được thiết kế sẵn để trả lời. Bạn phải biết trước truy vấn, rồi mới thiết kế bảng.

## Mục lục

- [Bên dưới một bảng](#bên-dưới-một-bảng)
- [Thiết kế từ truy vấn](#thiết-kế-từ-truy-vấn)
- [Hot partition](#hot-partition)
- [Index](#index)
- [Tính capacity](#tính-capacity)
- [Ghi đồng thời](#ghi-đồng-thời)
- [Streams, TTL, backup](#streams-ttl-backup)
- [Global Tables](#global-tables)
- [DAX](#dax)
- [Bảo mật](#bảo-mật)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Bên dưới một bảng

```mermaid
flowchart LR
  Req["PK = user#42"] --> H["Hash"]
  H --> P1["Partition 1"]
  H --> P2["Partition 2"]
  H --> P3["Partition 3: item cua user#42 sap theo SK"]
```

DynamoDB băm partition key để biết item nằm ở **partition** nào. Một partition chứa tới khoảng 10 GB, có ba bản ở ba AZ, một bản làm leader. Ghi đi vào leader và thành công khi hai trên ba bản đã ghi. Partition đầy hoặc quá tải thì tách đôi tự động.

Trong một partition, các item cùng partition key được sắp theo sort key, nên lấy một khoảng liên tiếp rất rẻ. Hầu hết đặc điểm của DynamoDB suy ra từ hình dung này:

- `GetItem` nhanh vì chỉ tới đúng một partition.
- `Query` bắt buộc có partition key, vì không có thì không biết đi đâu.
- `Scan` phải gõ cửa mọi partition nên vừa chậm vừa đắt.
- Không có JOIN, vì hai item có thể nằm trên hai máy khác nhau.

### Đọc mạnh và đọc yếu

Đọc mặc định hỏi một bản bất kỳ, bản đó có thể chưa nhận lần ghi cuối: **eventually consistent**. `ConsistentRead=true` hỏi leader, luôn mới nhất và tốn gấp đôi. Chênh lệch thường chỉ vài mili giây, nhưng đủ để "tạo xong rồi đọc lại không thấy". GSI và Streams chỉ có đọc yếu, không có cách nào bật mạnh.

## Thiết kế từ truy vấn

| Relational (RDS/Aurora) | DynamoDB |
|---|---|
| Thiết kế entity trước, query linh hoạt sau | Liệt kê query trước, thiết kế key sau |
| JOIN, ad-hoc report | Query theo key, không JOIN |
| Scale ghi chủ yếu theo chiều dọc | Scale ngang tự động theo partition |

Trình tự làm việc là viết ra mọi truy vấn kèm tần suất, rồi mới đặt key. Ví dụ ứng dụng đơn hàng cần (1) thông tin khách, (2) đơn của một khách theo thời gian, (3) đơn đang mở.

| PK | SK | Attribute | GSI1PK | GSI1SK |
|---|---|---|---|---|
| `CUST#42` | `PROFILE` | name, email | | |
| `CUST#42` | `ORDER#2026-12-01#A1` | total, status | `STATUS#OPEN` | `2026-12-01` |
| `CUST#42` | `ORDER#2026-12-09#B7` | total, status | | |

Hồ sơ khách và các đơn nằm chung partition `CUST#42`. Một `Query` với `PK = CUST#42` lấy được cả hai, việc mà ở SQL cần JOIN. Sort key dạng `ORDER#2026-12-01#A1` sắp theo chuỗi, nên ngày phải viết `YYYY-MM-DD`. Viết `1-12-2026` là hỏng thứ tự.

```bash
aws dynamodb query --table-name App \
  --key-condition-expression "PK = :pk AND begins_with(SK, :p)" \
  --expression-attribute-values '{":pk":{"S":"CUST#42"},":p":{"S":"ORDER#"}}' \
  --no-scan-index-forward --limit 20
```

Truy vấn (3) dùng GSI. Chỉ item có thuộc tính `GSI1PK` mới xuất hiện trong index, nên đơn đã đóng thì xoá thuộc tính đó đi, và index chỉ còn đơn mở. Kỹ thuật này gọi là sparse index, giữ index nhỏ và rẻ.

Đặt nhiều loại dữ liệu vào một bảng như trên gọi là single-table design. Nó đáng làm khi các loại đó *được đọc cùng nhau*. Nếu không, tách bảng cho dễ hiểu, đừng gộp chỉ vì nghe nói là best practice.

Cần đổi truy vấn thường xuyên, hoặc cần báo cáo tự do, thì dùng [cơ sở dữ liệu quan hệ](./04-rds-aurora.md). Có thể export bảng sang S3 rồi truy vấn bằng Athena mà không tốn capacity của bảng.

## Hot partition

Mỗi partition có trần cứng: **3.000 đơn vị đọc và 1.000 đơn vị ghi mỗi giây**. Bảng có tổng capacity 40.000 mà mọi request dồn vào một key thì key đó vẫn chỉ được 1.000 lần ghi.

DynamoDB có ba lớp giảm xóc: burst dùng lại phần dư tối đa 300 giây trước, adaptive capacity dồn capacity về partition nóng, và tách partition để một item rất nóng được đứng riêng. Vì vậy lệch vừa phải thì không cần lo. Nhưng một item đơn lẻ không chia đôi được, nên trần 1.000 ghi mỗi giây cho *một* key là không vượt qua được.

| Partition key | Đánh giá | Lý do |
|---|---|---|
| `userId`, `orderId`, `deviceId` | ✅ Tốt | Nhiều giá trị, tải phân tán |
| `status`, `country`, `sensorType` | ❌ Kém | Vài giá trị, dồn tải |
| `date` (khoá là ngày hôm nay) | ❌ Kém | Mọi ghi mới vào một key |

Bộ đếm lượt xem toàn trang, khoá theo ngày hôm nay, một tenant lớn gấp trăm lần phần còn lại, đó là các ca thường gặp. Cách chữa là **write sharding**: ghi vào `2026-12-23#0` tới `#9` ngẫu nhiên, khi đọc thì query cả 10 rồi gộp. Bạn đổi việc ghi rẻ lấy việc đọc đắt gấp 10, nên chỉ shard khi thật sự cần. Với key nóng do *đọc* thì cache (DAX, ElastiCache) hợp hơn.

Bật **CloudWatch Contributor Insights** để biết chính xác key nào nóng, vì metric mức bảng trông hoàn toàn bình thường.

## Index

GSI về bản chất là **một bảng khác** do DynamoDB tự chép sang, bất đồng bộ, với key khác. Hiểu vậy thì các tính chất của nó dễ nhớ: nó tốn tiền lưu và tiền ghi riêng, có partition nóng riêng, luôn trễ một chút, và thêm vào lúc nào cũng được. LSI thì nằm *trong cùng partition* với dữ liệu gốc, nên đọc mạnh được, nhưng phải khai báo khi tạo bảng, và giới hạn mọi item cùng partition key không quá 10 GB.

| Tiêu chí | GSI (Global) | LSI (Local) |
|---|---|---|
| Partition key | Khác bảng gốc được | Phải giống bảng gốc |
| Sort key | Tuỳ chọn | Khác sort key gốc |
| Tạo khi nào | Bất kỳ lúc nào | **Chỉ lúc tạo table** |
| Quota | 20 (tăng được) | 5 (cố định) |
| Capacity | Riêng | Dùng chung bảng |
| Consistency | Chỉ eventually | Eventually hoặc strongly |
| Giới hạn khác | | Item collection ≤ 10 GB |

Điểm gây sự cố nhiều nhất: **GSI thiếu capacity ghi thì bảng gốc cũng bị throttle**. Hàng đợi chép sang index đầy thì DynamoDB phải chặn từ đầu vào. Thêm GSI với key ít giá trị như `status` có thể làm hỏng luồng ghi đang khoẻ mạnh.

Mỗi lần ghi item kéo theo ghi vào từng GSI có liên quan. Đổi giá trị key của index tốn *hai* lần ghi (xoá cũ, thêm mới). Năm GSI trên bảng ghi nhiều có thể làm chi phí ghi tăng năm sáu lần. Chỉ project những thuộc tính truy vấn cần.

## Tính capacity

- 1 RCU: một lần đọc mạnh mỗi giây cho tối đa 4 KB, hoặc hai lần đọc yếu.
- 1 WCU: một lần ghi mỗi giây cho tối đa 1 KB.
- Transaction tốn gấp đôi.

Làm tròn *lên theo từng item*. Item 7 KB đọc yếu 100 lần mỗi giây là 100 × 2 / 2 = **100 RCU**. Item 2,5 KB ghi 40 lần mỗi giây là 40 × 3 = **120 WCU**. Sửa một cờ boolean trong item 300 KB vẫn tốn 300 WCU, vì tính theo cả item. Đây là lý do nên tách phần hay đổi ra item riêng.

`Query` thì cộng kích thước các item lại rồi mới làm tròn, nên lấy 100 item 200 byte chỉ khoảng 20 KB, rất rẻ. Còn `FilterExpression` lọc **sau khi đọc**: quét 1 triệu item để trả về 3 item thì trả tiền cho 1 triệu.

| API | Dùng để | Giới hạn |
|---|---|---|
| `GetItem` / `PutItem` / `UpdateItem` / `DeleteItem` | Một item theo key đầy đủ | |
| `Query` | Nhiều item cùng PK, lọc theo SK | 1 MB mỗi lần, phân trang bằng `LastEvaluatedKey` |
| `Scan` | Đọc cả bảng | 1 MB mỗi lần, tốn capacity |
| `BatchGetItem` | Nhiều item | 100 item, 16 MB |
| `BatchWriteItem` | Put/Delete nhiều item | 25 request, 16 MB |
| `TransactWriteItems` / `TransactGetItems` | ACID nhiều item | 100 item, 4 MB, cùng account và Region |

### On-demand hay provisioned

| | On-demand | Provisioned |
|---|---|---|
| Khai báo capacity | Không | RCU/WCU + auto scaling |
| Tính tiền | Theo request | Theo giờ capacity đã cấp |
| Hợp với | Tải khó đoán, sản phẩm mới, spike | Tải ổn định, đoán được; mua reserved capacity |
| Throttle khi | Vượt trần partition/bảng hoặc tăng đột ngột quá nhanh | Vượt capacity đã cấp |

On-demand không có nghĩa là vô hạn tức thì. Nó bám theo đỉnh tải trước đó, tăng vượt gấp đôi quá nhanh vẫn có thể bị throttle. Trước đợt mở bán lớn thì đặt **warm throughput** cho bảng. Auto scaling của provisioned phản ứng sau vài phút nên không cứu được đợt tăng trong 30 giây. Cách chọn thực dụng là bắt đầu bằng on-demand, sau vài tháng có số liệu mà tải đều thì chuyển.

Đặt maximum throughput cho on-demand để một vòng lặp lỗi không biến thành hoá đơn lớn.

## Ghi đồng thời

Hai request cùng đọc tồn kho 1, cùng trừ, cùng ghi 0, thế là bán hai lần. DynamoDB không có `SELECT FOR UPDATE`. Thay vào đó là **điều kiện kiểm tra ngay lúc ghi**, nguyên tử trên một item:

```bash
aws dynamodb update-item --table-name Stock \
  --key '{"PK":{"S":"SKU#1"}}' \
  --update-expression "SET qty = qty - :n" \
  --condition-expression "qty >= :n" \
  --expression-attribute-values '{":n":{"N":"1"}}'
```

Hết hàng thì nhận `ConditionalCheckFailedException`, không ghi gì. Cùng cơ chế đó dùng cho idempotency:

```bash
aws dynamodb put-item --table-name Payments \
  --item '{"PK":{"S":"PAY#req-123"},"amount":{"N":"50"}}' \
  --condition-expression "attribute_not_exists(PK)"
```

và cho optimistic locking: lưu `version` trong item, ghi với điều kiện version chưa đổi, trật thì đọc lại.

Cần đổi nhiều item cùng lúc thì `TransactWriteItems`, tối đa 100 item, 4 MB, tất cả hoặc không gì cả. Hai transaction đụng cùng item thì một bên bị huỷ với `TransactionCanceledException`, không chờ khoá như SQL. Truyền `ClientRequestToken` để retry không ghi hai lần.

Lưu ý `UpdateItem` kiểu `ADD count 1` không idempotent. SDK tự retry khi timeout, nên bộ đếm có thể tăng hai lần. Với số liệu quan trọng, ghi từng sự kiện thành một item có ID rồi cộng lại.

## Streams, TTL, backup

**Streams** ghi lại mọi thay đổi theo thứ tự của từng item, giữ 24 giờ. Nó giải quyết gọn bài toán "ghi database xong phải gửi sự kiện": chỉ ghi vào bảng, phần gửi do Lambda đọc stream làm. Không thể xảy ra chuyện ghi được mà gửi hỏng rồi mất.

```mermaid
flowchart LR
  App --> T[("DynamoDB")] --> S["Streams"] --> L["Lambda"]
  L --> OS["OpenSearch"]
  L --> EB["EventBridge"]
  L -.->|"loi lap lai"| DLQ["On-failure destination"]
```

Consumer hỏng quá 24 giờ thì mất thay đổi, và một record lỗi có thể chặn cả shard, xem [Lambda](./09-lambda.md). Cần giữ lâu hơn hoặc nhiều consumer thì đẩy sang Kinesis Data Streams.

**TTL** xoá item khi epoch giây trong thuộc tính đã qua. Việc xoá chạy nền, có thể trễ tới vài ngày, nên khi đọc vẫn phải so `expiresAt`. Bù lại nó không tốn WCU. Ghi nhầm epoch mili giây thì không item nào bị xoá, vì thời điểm đó ở tương lai hàng chục nghìn năm.

**PITR** khôi phục về bất kỳ giây nào trong tối đa 35 ngày, luôn ra bảng mới. Cài đặt như TTL, auto scaling, tag, stream phải bật lại bằng tay trên bảng mới, nên đưa vào runbook.

## Global Tables

| | MREC (mặc định) | MRSC |
|---|---|---|
| Replication | Bất đồng bộ, thường ≤ 1 giây | Đồng bộ tới ít nhất 1 Region khác rồi mới trả lời |
| Xung đột | Last writer wins | Ghi đồng thời bị từ chối để retry |
| RPO | > 0 | **0** |
| Số Region | 2 trở lên | Đúng 3 (3 replica, hoặc 2 replica + 1 witness) |
| Độ trễ ghi | Thấp | Cao hơn |

Với MREC, hai Region cùng sửa một item trong vòng một giây thì bản có dấu thời gian sau thắng, bản kia **mất im lặng**. Condition chỉ kiểm tra trên bản sao tại chỗ, nên "chỉ ghi nếu chưa tồn tại" vẫn có thể thành công ở cả hai Region. Cách dùng an toàn là mỗi người dùng chỉ ghi ở một Region nhà. Cần đúng tuyệt đối giữa các Region thì MRSC, trả giá bằng latency ghi liên Region và đúng ba Region.

## DAX

DAX là cache nằm trong VPC, nói cùng API với DynamoDB, trả lời ở mức micro giây. Nó có hai cache riêng: theo item và theo *kết quả query*. Ghi một item qua DAX cập nhật item cache nhưng không đụng tới query cache, nên danh sách vẫn cũ tới khi hết TTL (mặc định 5 phút). Đọc mạnh đi thẳng xuống bảng.

| | DAX | ElastiCache |
|---|---|---|
| Đổi code | Ít (đổi client) | Tự viết logic cache |
| Dùng cho | Chỉ DynamoDB | Mọi nguồn, cả kết quả tính toán |

## Bảo mật

Bảng luôn mã hoá. IAM giới hạn được tới từng partition key qua `dynamodb:LeadingKeys`, nhờ vậy ứng dụng mobile gọi thẳng DynamoDB mà mỗi người chỉ thấy dữ liệu của mình. Truy cập từ private subnet qua gateway endpoint, miễn phí. Bật deletion protection cho bảng production.

## Câu hỏi phỏng vấn

> [!question]- Bảng dư capacity mà vẫn bị throttle, vì sao?
> Trần nằm ở partition, 3.000 đọc và 1.000 ghi. Một key nóng là đủ. Dùng Contributor Insights tìm key, rồi đổi key, shard, hoặc cache nếu nóng do đọc. Kiểm tra thêm GSI, vì index thiếu capacity cũng chặn ghi vào bảng gốc.

> [!question]- Cần tra đơn theo customerId trên bảng đang chạy, khoá chính là orderId?
> Thêm GSI với partition key `customerId`, sort key là ngày. Tạo online được, DynamoDB tự nạp dữ liệu cũ. Theo dõi capacity ghi của index trong lúc nạp.

> [!question]- Làm sao trừ tồn kho không âm khi nhiều người mua cùng lúc?
> `UpdateItem` với điều kiện `qty >= :n`. Kiểm tra và ghi là một thao tác nguyên tử nên không cần khoá. Sản phẩm cực nóng vượt 1.000 lần ghi mỗi giây thì chia tồn kho ra nhiều item.

> [!question]- Vì sao GSI chỉ có eventually consistent?
> Vì nó là bản chép bất đồng bộ nằm ở partition khác. Muốn đọc mạnh thì lấy key từ GSI rồi `GetItem` ở bảng gốc với `ConsistentRead`.

> [!question]- Khi nào không nên dùng DynamoDB?
> Khi chưa biết truy vấn, khi cần báo cáo tự do, tìm kiếm toàn văn, tổng hợp nhiều chiều, hoặc nhiều ràng buộc quan hệ. Đội phải tự viết lại những thứ SQL có sẵn, và mỗi truy vấn mới là một lần nạp lại dữ liệu.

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
- [Burst and adaptive capacity](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/burst-adaptive-capacity.html)
- [Read consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html)
- [Bài báo DynamoDB (USENIX ATC 2022)](https://www.usenix.org/conference/atc22/presentation/elhemali)

---

← [RDS và Aurora](./04-rds-aurora.md) · [VPC](./06-vpc.md) → · Liên quan: [RDS vs Aurora vs DynamoDB](../04-comparison-guides/02-rds-vs-aurora-vs-dynamodb.md) · [Performance efficiency](../03-architecture-patterns/04-performance-efficiency.md)
