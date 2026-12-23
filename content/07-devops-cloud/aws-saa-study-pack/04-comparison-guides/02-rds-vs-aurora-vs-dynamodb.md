---
title: "RDS vs Aurora vs DynamoDB"
status: done
---

# RDS vs Aurora vs DynamoDB

Đọc sau [RDS và Aurora](../02-core-services/04-rds-aurora.md) và [DynamoDB](../02-core-services/05-dynamodb.md).

> [!summary] Tóm tắt 30 giây
> - Cần SQL, JOIN, ad-hoc query → **RDS** hoặc **Aurora**. Truy cập theo key đã biết trước, scale rất lớn → **DynamoDB**.
> - **Aurora** là MySQL, PostgreSQL compatible với storage phân tán 6 bản ở 3 AZ. **RDS** có thêm Oracle, SQL Server, MariaDB, Db2.
> - **Multi-AZ** để sống sót khi lỗi. **Read Replica** để chịu tải đọc. **Cross-Region** để DR hoặc phục vụ người dùng xa.
> - DynamoDB **có** transaction. Cái nó không có là JOIN và truy vấn tuỳ ý hiệu quả.

## Mục lục

- [Bảng so sánh nhanh](#bảng-so-sánh-nhanh)
- [Khác nhau ở kiến trúc](#khác-nhau-ở-kiến-trúc)
- [High Availability và read scaling](#high-availability-và-read-scaling)
- [Scale](#scale)
- [Consistency và transaction](#consistency-và-transaction)
- [Khi nào chọn cái nào](#khi-nào-chọn-cái-nào)
- [Ví dụ hoàn chỉnh: thiết kế key cho DynamoDB](#ví-dụ-hoàn-chỉnh-thiết-kế-key-cho-dynamodb)
- [Backup và khôi phục](#backup-và-khôi-phục)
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

| Tiêu chí | RDS | Aurora | DynamoDB |
|---|---|---|---|
| Mô hình | Relational | Relational | Key-value, document |
| Engine | MySQL, PostgreSQL, MariaDB, Oracle, SQL Server, Db2 | MySQL, PostgreSQL compatible | Riêng của AWS |
| Ghi | 1 primary | 1 writer | Phân tán theo partition key |
| Đọc thêm | Read Replica (mặc định tối đa 15) | Tối đa 15 Aurora Replica | Tự scale, DAX để cache |
| Storage tối đa | 64 TiB mỗi volume | 256 TiB (phiên bản mới, bản cũ 128 TiB) | Không giới hạn thực tế |
| Quản lý server | Chọn instance class | Instance hoặc Serverless v2 | Không có server |

## Khác nhau ở kiến trúc

```mermaid
flowchart TD
  subgraph rds["RDS Multi-AZ instance"]
    p["Primary AZ-a"] -->|"sync"| s["Standby AZ-b"]
    p -->|"async"| r["Read Replica"]
  end
  subgraph aur["Aurora"]
    w["Writer"] --> v[("Cluster volume 6 bản ở 3 AZ")]
    rd["Reader 1..15"] --> v
  end
  subgraph ddb["DynamoDB"]
    req["Request theo partition key"] --> pa["Partition A"]
    req --> pb["Partition B"]
  end
```

- **RDS**: mỗi instance có storage EBS riêng. Replica phải nhận và áp lại thay đổi nên có lag.
- **Aurora**: tách compute khỏi storage. Writer và reader dùng chung cluster volume, nên thêm reader không phải copy dữ liệu và failover nhanh. AWS công bố throughput tới 5 lần MySQL tiêu chuẩn, con số hay được nhắc trong đề.
- **DynamoDB**: dữ liệu chia partition theo hash của partition key, mỗi partition nhân bản ở 3 AZ.

## High Availability và read scaling

| Kiểu | Đồng bộ | Đọc được standby | Failover tự động | Ghi chú |
|---|---|---|---|---|
| RDS Multi-AZ **instance** (1 standby) | Synchronous | Không | Có, thường 60 tới 120 giây | Mọi engine chính |
| RDS Multi-AZ **cluster** (2 standby) | Semisynchronous | Có | Có, thường dưới 35 giây | Chỉ MySQL, PostgreSQL |
| RDS Read Replica | Asynchronous | Có | Không, phải promote | Cùng Region hoặc cross-Region |
| Aurora Replica | Chung storage | Có | Có, thường dưới 60 giây, hay dưới 30 | Ưu tiên theo promotion tier 0 tới 15 |
| Aurora Global Database | Asynchronous | Có (Region phụ) | Switchover hoặc failover có quản lý | 1 primary, tối đa 10 secondary |

> [!warning] "Multi-AZ không đọc được" chỉ đúng một nửa
> Đúng với Multi-AZ **instance** deployment. Với Multi-AZ **cluster**, hai standby phục vụ đọc qua reader endpoint. Đọc kỹ đề nói loại nào; đề chỉ viết "Multi-AZ" thường là loại 1 standby.

### Endpoint cần biết

- RDS failover đổi DNS của cùng một endpoint. Ứng dụng phải reconnect và không cache DNS quá lâu (lưu ý JVM).
- Aurora có **cluster endpoint** (writer), **reader endpoint** (chia tải giữa reader), **custom endpoint** và instance endpoint.
- Serverless hoặc nhiều kết nối ngắn (Lambda) → đặt **RDS Proxy** để pool connection và rút ngắn failover.

## Scale

| Nhu cầu | RDS | Aurora | DynamoDB |
|---|---|---|---|
| Tăng tải đọc | Read Replica | Aurora Replica + Auto Scaling | Tự scale hoặc DAX |
| Tăng tải ghi | Scale up instance | Scale up writer | Thêm throughput, thiết kế key tốt |
| Tải thất thường | Kém nhất | Serverless v2 (xuống 0 ACU, tối đa 256 ACU) | On-demand mode |
| Multi-Region ghi | Không | Không (write forwarding về primary) | Global tables |

- DynamoDB **hot partition**: mỗi partition chịu tối đa khoảng 3.000 RCU và 1.000 WCU mỗi giây. Key ít giá trị (ví dụ `status`) sẽ bị throttle dù tổng capacity còn thừa.
- Aurora có **Aurora DSQL** (distributed SQL, PostgreSQL compatible, active-active) là dịch vụ riêng, ít xuất hiện trong đề SAA.

## Consistency và transaction

- RDS, Aurora: ACID đầy đủ theo engine. Đọc từ replica có thể thấy dữ liệu cũ.
- DynamoDB: đọc mặc định **eventually consistent**, có thể chọn **strongly consistent** (tốn gấp đôi RCU, không dùng được trên GSI).
- DynamoDB `TransactWriteItems` và `TransactGetItems`: tối đa 100 item mỗi transaction.
- **Global tables** có hai chế độ: **MREC** (eventual, mặc định, xung đột giải theo last-writer-wins) và **MRSC** (strong consistency đa Region, RPO bằng 0, chỉ cùng account, chọn lúc tạo và không đổi được).

## Khi nào chọn cái nào

```mermaid
flowchart TD
  a{"Biết trước mọi access pattern theo key?"} -->|"Có, cần scale lớn"| d["DynamoDB"]
  a -->|"Không, cần SQL và JOIN"| b{"Cần Oracle, SQL Server, Db2, MariaDB?"}
  b -->|"Có"| r["RDS"]
  b -->|"Không, MySQL hoặc PostgreSQL"| c{"Cần failover nhanh, nhiều reader, đa Region?"}
  c -->|"Có"| au["Aurora"]
  c -->|"Không, ưu tiên rẻ và đơn giản"| r
```

| Yêu cầu trong đề | Chọn |
|---|---|
| Lift-and-shift Oracle, ít thay đổi | RDS for Oracle (cần quyền OS: RDS Custom hoặc EC2) |
| MySQL đang chạy, cần HA và đọc nhiều hơn | Aurora MySQL |
| Tải bằng 0 ban đêm, dev hoặc SaaS nhiều tenant | Aurora Serverless v2 |
| DR cross-Region, RPO tính bằng giây, RTO phút | Aurora Global Database |
| Session store, giỏ hàng, IoT, leaderboard | DynamoDB (leaderboard cần sắp xếp tức thời: ElastiCache) |
| Đọc DynamoDB cần microsecond | DAX |
| Phân tích, báo cáo trên TB tới PB | Không phải cả ba: Redshift hoặc Athena |

## Ví dụ hoàn chỉnh: thiết kế key cho DynamoDB

Bảng đơn hàng, cần: lấy đơn của một khách theo thời gian, và tìm đơn theo trạng thái.

```json
{
  "PK": "CUSTOMER#c-1001",
  "SK": "ORDER#2026-12-23T08:15:00Z#o-9001",
  "orderId": "o-9001",
  "total": 450000,
  "GSI1PK": "STATUS#PENDING#3",
  "GSI1SK": "2026-12-23T08:15:00Z"
}
```

- Query theo khách: `PK = CUSTOMER#c-1001` và `SK begins_with ORDER#2026-12`.
- Query theo trạng thái: GSI1. Hậu tố `#3` là shard (0 tới 9) để `PENDING` không thành hot partition, đổi lại phải query 10 lần rồi gộp.

Cùng nhu cầu trong SQL chỉ cần index, và thêm truy vấn mới không phải thiết kế lại:

```sql
CREATE INDEX idx_orders_customer ON orders (customer_id, created_at DESC);
CREATE INDEX idx_orders_pending ON orders (created_at) WHERE status = 'PENDING';
```

## Backup và khôi phục

| | RDS và Aurora | DynamoDB |
|---|---|---|
| Point-in-time recovery | Automated backup, retention tối đa 35 ngày | PITR, tối đa 35 ngày |
| Backup giữ lâu | Manual snapshot | On-demand backup, AWS Backup |
| Kết quả restore | Luôn là instance hoặc cluster **mới** | Luôn là bảng **mới** |

Aurora MySQL còn có **Backtrack** (tua ngược tại chỗ) và **cloning** nhanh theo copy-on-write.

## Must know for exam

- Multi-AZ cho HA, Read Replica cho read scaling, hai thứ dùng đồng thời được.
- Read Replica không tự failover trong RDS. Aurora Replica thì vừa đọc vừa là đích failover.
- DynamoDB on-demand cho tải khó đoán, provisioned + auto scaling cho tải ổn định.
- Bật mã hoá cho RDS đang không mã hoá: snapshot, copy snapshot có mã hoá, restore.

### Important

- LSI chỉ tạo lúc tạo bảng và giới hạn item collection 10 GB. GSI thêm lúc nào cũng được.
- DynamoDB item tối đa 400 KB; dữ liệu lớn để ở S3, lưu key trong item.
- RDS Proxy cho Lambda gọi RDS.

### Nice to know

- DynamoDB Streams giữ thay đổi 24 giờ. TTL xoá item hết hạn không tốn WCU.
- DynamoDB global tables hỗ trợ cả multi-account.

## Common traps

### Trap: thấy "nhanh" là chọn DynamoDB
Nếu đề nói dữ liệu quan hệ, báo cáo phức tạp, hoặc "không đổi code SQL", DynamoDB sai dù nhanh.

### Trap: Read Replica là phương án HA
Replica bất đồng bộ, promote thủ công và đổi endpoint. Đề yêu cầu "automatic failover" thì chọn Multi-AZ.

### Trap: Multi-AZ là DR
Multi-AZ chỉ trong một Region. Mất Region cần cross-Region replica, Global Database hoặc snapshot copy.

### Trap: replication chống được xoá nhầm
`DELETE` cũng được nhân bản sang replica. Cần PITR hoặc snapshot.

## Lỗi thường gặp

- ❌ Dùng `Scan` kèm filter cho màn hình chính. ✅ Thiết kế key hoặc GSI để `Query`; filter chỉ áp sau khi đã đọc và tính tiền.
- ❌ Đọc ngay từ replica sau khi ghi rồi báo "mất dữ liệu". ✅ Đọc từ writer cho luồng cần read-your-writes.
- ❌ Lambda mở connection mới mỗi invocation tới RDS. ✅ Dùng RDS Proxy và tái sử dụng connection ngoài handler.
- ❌ Đặt partition key là ngày hiện tại. ✅ Chọn key nhiều giá trị, phân bố đều.

## Mini scenario

**Tình huống:** Ứng dụng Aurora MySQL phục vụ toàn cầu, người dùng ở châu Âu đọc chậm, cần khôi phục trong vài phút nếu mất Region chính.
**Đáp án đúng:** Aurora Global Database với secondary cluster ở Region châu Âu.
**Vì sao:** Đọc cục bộ độ trễ thấp và có sẵn cluster để failover. Cross-Region read replica thông thường lag và khôi phục chậm hơn.

**Tình huống:** Báo cáo cuối tháng làm chậm database production PostgreSQL.
**Đáp án đúng:** Tạo Read Replica, trỏ công cụ báo cáo vào đó.
**Vì sao:** Tách tải đọc mà không đổi ứng dụng chính. Multi-AZ instance không đọc được.

## Key takeaways

- Chọn theo access pattern trước, giá và vận hành sau.
- HA, read scaling, DR là ba bài toán khác nhau với ba cơ chế khác nhau.
- Aurora không thay được mọi engine RDS.

## Câu hỏi phỏng vấn

> [!question]- Vì sao Aurora failover nhanh hơn RDS Multi-AZ instance?
> Reader của Aurora dùng chung cluster volume, chỉ cần được nâng làm writer. RDS phải chuyển sang standby và chạy crash recovery trên storage của nó.

> [!question]- DynamoDB scale ghi bằng cách nào?
> Hash partition key để chia item vào nhiều partition, thêm partition khi tải hoặc dung lượng tăng. Vì thế phân bố key quyết định khả năng scale.

> [!question]- Strongly consistent read và eventually consistent read khác gì?
> Strong đọc bản mới nhất đã ghi thành công, tốn gấp đôi capacity và không có trên GSI. Eventual có thể trả bản cũ trong khoảng ngắn.

> [!question]- Khi nào không nên dùng DynamoDB?
> Khi access pattern chưa rõ, cần truy vấn tuỳ ý, aggregate, hoặc quan hệ nhiều bảng thay đổi thường xuyên.

> [!question]- Ứng dụng cần giảm tải đọc: thêm replica hay thêm cache?
> Cache (ElastiCache) khi cùng dữ liệu được đọc lặp lại và chấp nhận cũ theo TTL. Replica khi truy vấn đa dạng, báo cáo, và không muốn đổi code nhiều.

## Checklist tự ôn

- [ ] Vẽ được khác nhau giữa Multi-AZ instance, Multi-AZ cluster, Read Replica.
- [ ] Giải thích được hot partition và cách tránh.
- [ ] Chọn đúng phương án DR cross-Region cho từng loại database.

## Tham khảo

- [RDS Multi-AZ](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.html)
- [Multi-AZ DB cluster](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/multi-az-db-clusters-concepts.html)
- [RDS read replicas](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html)
- [Aurora high availability](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.AuroraHighAvailability.html)
- [Aurora Global Database](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html)
- [DynamoDB quotas](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/ServiceQuotas.html)
- [DynamoDB global tables](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/GlobalTables.html)

## Xem tiếp / Liên kết liên quan

- [Database Cheatsheet](../07-cheatsheets/05-database-cheatsheet.md)
- [Scalability](../03-architecture-patterns/03-scalability.md)
- [Disaster Recovery](../03-architecture-patterns/07-disaster-recovery.md)

← [S3 vs EBS vs EFS vs FSx](./01-s3-vs-ebs-vs-efs-vs-fsx.md) · [SQS vs SNS vs EventBridge](./03-sqs-vs-sns-vs-eventbridge.md) →
