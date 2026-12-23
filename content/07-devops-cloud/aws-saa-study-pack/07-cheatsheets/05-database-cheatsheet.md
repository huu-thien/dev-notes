---
title: "Database Cheatsheet"
status: done
---

# Database Cheatsheet

Tra nhanh. Cách chọn: [bài so sánh database](../04-comparison-guides/02-rds-vs-aurora-vs-dynamodb.md).

> [!summary] Tóm tắt 30 giây
> - SQL → RDS, Aurora. Key-value scale lớn → DynamoDB. Phân tích → Redshift, Athena.
> - Multi-AZ = HA. Read Replica = đọc. Cross-Region = DR.
> - Restore luôn tạo tài nguyên mới.

## Mục lục

- [Chọn theo nhu cầu](#chọn-theo-nhu-cầu)
- [RDS](#rds)
- [Aurora](#aurora)
- [DynamoDB](#dynamodb)
- [Cache](#cache)
- [Di chuyển và tích hợp](#di-chuyển-và-tích-hợp)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Chọn theo nhu cầu

| Nhu cầu | Dịch vụ |
|---|---|
| OLTP quan hệ | RDS, Aurora |
| Cần quyền OS cho Oracle, SQL Server | RDS Custom |
| Key-value, document serverless | DynamoDB |
| MongoDB compatible | DocumentDB |
| Graph | Neptune |
| Cassandra | Keyspaces |
| Time series | Timestream (InfluxDB) |
| Cache | ElastiCache |
| In-memory bền vững | MemoryDB |
| Data warehouse | Redshift |
| Search | OpenSearch |

```mermaid
flowchart TD
  a{"Cần gì?"} -->|"Giao dịch SQL"| r["RDS hoặc Aurora"]
  a -->|"Key-value rất lớn"| d["DynamoDB"]
  a -->|"Phân tích"| rs["Redshift hoặc Athena"]
  a -->|"Cache"| e["ElastiCache hoặc DAX"]
```

## RDS

| Mục | Giá trị |
|---|---|
| Engine | MySQL, PostgreSQL, MariaDB, Oracle, SQL Server, Db2 |
| Read Replica | Mặc định tối đa 15 mỗi primary |
| Multi-AZ instance | 1 standby, không đọc, failover 60 tới 120 giây |
| Multi-AZ cluster | 2 standby đọc được, thường dưới 35 giây, MySQL và PostgreSQL |
| Automated backup | 0 tới 35 ngày |
| Storage autoscaling | Tự tăng, không tự giảm |
| Proxy | RDS Proxy: pool connection |

## Aurora

| Mục | Giá trị |
|---|---|
| Storage | 6 bản ở 3 AZ, tự tăng tới 256 TiB (tuỳ version) |
| Chịu lỗi | Ghi vẫn được khi mất 2 bản, đọc khi mất 3 bản |
| Replica | Tối đa 15, có auto scaling |
| Endpoint | Cluster, reader, custom, instance |
| Failover | Thường dưới 60 giây, hay dưới 30 |
| Serverless v2 | 0 tới 256 ACU |
| Global Database | Tối đa 10 Region phụ, lag thường dưới 1 giây |
| Khác | Cloning, Backtrack (MySQL), I/O-Optimized |

## DynamoDB

| Mục | Giá trị |
|---|---|
| Item tối đa | 400 KB |
| Partition | Khoảng 3.000 RCU và 1.000 WCU |
| 1 RCU | 1 strong read hoặc 2 eventual read mỗi giây, tới 4 KB |
| 1 WCU | 1 write mỗi giây, tới 1 KB |
| Transaction | Tối đa 100 item, tốn gấp đôi capacity |
| LSI | 5, tạo cùng bảng, cùng partition key, item collection 10 GB |
| GSI | 20 (mặc định), thêm sau được, chỉ eventual |
| PITR | Tối đa 35 ngày |
| Streams | 24 giờ |
| Capacity | On-demand hoặc provisioned + auto scaling |
| Table class | Standard, Standard-IA |
| Global tables | MREC (mặc định) hoặc MRSC (strong) |

Ví dụ tính: đọc strong 10 item/giây, mỗi item 6 KB → làm tròn 8 KB = 2 RCU mỗi item → **20 RCU**. Eventual thì 10 RCU.

## Cache

| | ElastiCache Valkey, Redis OSS | ElastiCache Memcached | DAX |
|---|---|---|---|
| Cấu trúc dữ liệu | Phong phú | Key-value | API DynamoDB |
| Replication, failover | Có | Không | Có |
| Độ trễ | Dưới ms | Dưới ms | Microsecond |
| Đổi code | Có | Có | Rất ít |

ElastiCache có tuỳ chọn serverless. DAX không giúp strongly consistent read.

## Di chuyển và tích hợp

| Cần | Dùng |
|---|---|
| Migrate ít downtime | DMS + CDC |
| Đổi engine | DMS Schema Conversion, SCT |
| Phản ứng khi item đổi | DynamoDB Streams + Lambda |
| Đưa dữ liệu sang Redshift gần real-time | Zero-ETL integration |

## Lỗi thường gặp

- ❌ Dùng Redshift cho OLTP. ✅ RDS, Aurora.
- ❌ Bật DAX cho tải ghi nhiều. ✅ DAX giúp đọc.
- ❌ Đặt RDS ở public subnet. ✅ Private subnet, SG chỉ cho tầng app.
- ❌ Mong mã hoá instance đang chạy bằng một nút. ✅ Snapshot, copy có mã hoá, restore.

## Câu hỏi phỏng vấn

> [!question]- GSI và LSI khác gì?
> LSI dùng chung partition key, sort key khác, chỉ tạo lúc đầu, hỗ trợ strong read. GSI có key riêng, capacity riêng, tạo sau được, chỉ eventual.

> [!question]- Vì sao restore tạo instance mới?
> Backup khôi phục thành bản sao tại thời điểm đó, không ghi đè bản đang chạy. Phải đổi endpoint hoặc đổi tên.

## Tham khảo

- [RDS quotas](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_Limits.html)
- [Aurora high availability](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.AuroraHighAvailability.html)
- [DynamoDB quotas](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/ServiceQuotas.html)

← [Storage Cheatsheet](./04-storage-cheatsheet.md) · [Network Cheatsheet](./06-network-cheatsheet.md) →
