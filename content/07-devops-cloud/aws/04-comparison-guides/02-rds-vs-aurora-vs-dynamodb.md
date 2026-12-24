---
title: "RDS, Aurora, DynamoDB: chọn database nào"
status: done
---

# RDS, Aurora, DynamoDB: chọn database nào

> [!summary]
> RDS và Aurora cùng một loại: database quan hệ, hỏi gì cũng được, một nơi nhận ghi. DynamoDB đổi khả năng hỏi tuỳ ý lấy khả năng scale gần như không trần, nên bạn phải biết trước mọi câu hỏi. Chọn giữa RDS và Aurora là chuyện chi phí và vận hành, đổi lại được. Chọn DynamoDB là chuyện thiết kế, đổi lại phải viết lại phần dữ liệu. Chi tiết ở [bài RDS, Aurora](../02-core-services/04-rds-aurora.md) và [bài DynamoDB](../02-core-services/05-dynamodb.md).

## Mục lục

- [Một yêu cầu mới, hai kết quả](#một-yêu-cầu-mới-hai-kết-quả)
- [So sánh](#so-sánh)
- [RDS hay Aurora](#rds-hay-aurora)
- [Sẵn sàng và đọc thêm](#sẵn-sàng-và-đọc-thêm)
- [Scale](#scale)
- [Nhất quán và transaction](#nhất-quán-và-transaction)
- [Chọn](#chọn)
- [Cùng một bài toán, hai cách thiết kế](#cùng-một-bài-toán-hai-cách-thiết-kế)
- [Backup](#backup)
- [Hỏng ở đâu](#hỏng-ở-đâu)
- [Tình huống](#tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Một yêu cầu mới, hai kết quả

Hệ thống đơn hàng chạy được sáu tháng. Kế toán muốn "tổng doanh thu theo tỉnh, theo tháng, bỏ đơn huỷ".

Với PostgreSQL, viết một câu `GROUP BY`, thêm index nếu chậm. Xong trong một buổi.

Với DynamoDB, không có key nào theo tỉnh. Lựa chọn là quét cả bảng và trả tiền cho mọi item, tạo thêm GSI rồi tự cộng, dùng Streams để duy trì bảng tổng hợp, hoặc export sang S3 rồi hỏi bằng Athena. Đều làm được, và đều là việc phải thiết kế.

Đổi góc nhìn: đợt giảm giá đẩy lên 80.000 lượt ghi mỗi giây. DynamoDB chịu được nếu key phân tán tốt. PostgreSQL một writer thì phải chia dữ liệu ra, mất hàng tháng làm.

Phần lớn ứng dụng gặp chuyện thứ nhất nhiều lần, và không bao giờ gặp chuyện thứ hai. Vì vậy **mặc định chọn database quan hệ**, trừ khi có lý do cụ thể.

## So sánh

| Tiêu chí | RDS | Aurora | DynamoDB |
|---|---|---|---|
| Mô hình | Relational | Relational | Key-value, document |
| Engine | MySQL, PostgreSQL, MariaDB, Oracle, SQL Server, Db2 | MySQL, PostgreSQL compatible | Riêng của AWS |
| Ghi | 1 primary | 1 writer | Phân tán theo partition key |
| Đọc thêm | Read Replica (mặc định tối đa 15) | Tối đa 15 Aurora Replica | Tự scale, DAX để cache |
| Storage tối đa | 64 TiB mỗi volume | 256 TiB (phiên bản mới, bản cũ 128 TiB) | Không giới hạn thực tế |
| Quản lý server | Chọn instance class | Instance hoặc Serverless v2 | Không có server |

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

## RDS hay Aurora

Cùng là PostgreSQL thì khác nhau ở những điểm này:

- **Failover và reader**: Aurora nhanh hơn, reader ít trễ hơn, vì dùng chung storage.
- **Dung lượng**: Aurora tự nở, tính theo phần dùng. RDS cấp trước.
- **Tính năng mới**: RDS thường có phiên bản engine và extension sớm hơn, vì gần bản gốc hơn.
- **Chi phí**: Aurora Standard tính riêng tiền mỗi I/O. Ứng dụng quét bảng nhiều có thể thấy phần I/O lớn hơn cả compute. Khi I/O vượt khoảng 25% tổng chi phí Aurora, chế độ **I/O-Optimized** thường rẻ hơn.

Database nhỏ, tải đều, một standby là đủ thì RDS đơn giản và rẻ. Cần nhiều reader, failover nhanh, hoặc đa Region thì Aurora đáng tiền. Đi từ RDS sang Aurora bằng snapshot hoặc replica khá dễ, nên không cần chọn Aurora "phòng xa".

## Sẵn sàng và đọc thêm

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
| Tải thất thường | Kém nhất | Serverless v2 (0 tới 384 ACU tuỳ phiên bản) | On-demand mode |
| Multi-Region ghi | Không | Không (write forwarding về primary) | Global tables |

- DynamoDB **hot partition**: mỗi partition chịu tối đa khoảng 3.000 RCU và 1.000 WCU mỗi giây. Key ít giá trị (ví dụ `status`) sẽ bị throttle dù tổng capacity còn thừa.
- Aurora có **Aurora DSQL** (distributed SQL, PostgreSQL compatible, active-active) là dịch vụ riêng, ít xuất hiện trong đề SAA.

## Nhất quán và transaction

- RDS, Aurora: ACID đầy đủ theo engine. Đọc từ replica có thể thấy dữ liệu cũ.
- DynamoDB: đọc mặc định **eventually consistent**, có thể chọn **strongly consistent** (tốn gấp đôi RCU, không dùng được trên GSI).
- DynamoDB `TransactWriteItems` và `TransactGetItems`: tối đa 100 item mỗi transaction.
- **Global tables** có hai chế độ: **MREC** (eventual, mặc định, xung đột giải theo last-writer-wins) và **MRSC** (strong consistency đa Region, RPO bằng 0, chỉ cùng account, chọn lúc tạo và không đổi được).

## Chọn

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

Một hệ thống dùng nhiều loại là bình thường: đơn hàng ở Aurora, giỏ hàng và phiên ở DynamoDB, báo cáo ở Redshift hoặc Athena. Mỗi loại thêm vào cũng thêm một thứ phải backup, giám sát, và một đường đồng bộ có thể lệch, nên thêm khi có vấn đề thật.

## Cùng một bài toán, hai cách thiết kế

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

## Backup

| | RDS và Aurora | DynamoDB |
|---|---|---|
| Point-in-time recovery | Automated backup, retention tối đa 35 ngày | PITR, tối đa 35 ngày |
| Backup giữ lâu | Manual snapshot | On-demand backup, AWS Backup |
| Kết quả restore | Luôn là instance hoặc cluster **mới** | Luôn là bảng **mới** |

Aurora MySQL còn có **Backtrack** (tua ngược tại chỗ) và **cloning** nhanh theo copy-on-write.

## Hỏng ở đâu

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Vừa lưu xong tải lại thấy dữ liệu cũ | Đọc từ replica, hoặc GSI, hoặc eventually consistent read |
| DynamoDB throttle dù tổng capacity còn dư | Hot partition: key ít giá trị như `status` hay ngày hôm nay |
| Hoá đơn đọc DynamoDB tăng theo kích thước bảng | `Scan` kèm filter. Filter chạy sau khi đã đọc và tính tiền |
| RDS báo hết kết nối khi Lambda tăng tải | Mỗi environment mở kết nối riêng, cần RDS Proxy |
| Xoá nhầm, replica cũng mất | Replica chép mọi lệnh. Cần point-in-time recovery |

## Tình huống

**Tình huống:** Ứng dụng Aurora MySQL phục vụ toàn cầu, người dùng ở châu Âu đọc chậm, cần khôi phục trong vài phút nếu mất Region chính.
**Đáp án đúng:** Aurora Global Database với secondary cluster ở Region châu Âu.
**Vì sao:** Đọc cục bộ độ trễ thấp và có sẵn cluster để failover. Cross-Region read replica thông thường lag và khôi phục chậm hơn.

**Tình huống:** Báo cáo cuối tháng làm chậm database production PostgreSQL.
**Đáp án đúng:** Tạo Read Replica, trỏ công cụ báo cáo vào đó.
**Vì sao:** Tách tải đọc mà không đổi ứng dụng chính. Multi-AZ instance không đọc được.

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

## Tham khảo

- [RDS Multi-AZ](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.html)
- [Multi-AZ DB cluster](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/multi-az-db-clusters-concepts.html)
- [RDS read replicas](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html)
- [Aurora high availability](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.AuroraHighAvailability.html)
- [Aurora Global Database](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html)
- [DynamoDB quotas](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/ServiceQuotas.html)
- [DynamoDB global tables](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/GlobalTables.html)
