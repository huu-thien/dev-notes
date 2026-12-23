---
title: "Analytics và streaming"
status: done
---

# Analytics và streaming

> [!summary] Tóm tắt 30 giây
> - **Kinesis Data Streams**: stream đọc lại được, nhiều consumer. **Data Firehose**: chuyển dữ liệu vào đích, không cần viết consumer.
> - **MSK**: Kafka được quản lý. **Managed Service for Apache Flink**: xử lý stream có state.
> - Data lake: **S3** + **Glue** (ETL, catalog) + **Athena** (SQL serverless) + **Lake Formation** (phân quyền).
> - **Redshift** cho data warehouse, **EMR** cho Spark/Hadoop, **OpenSearch** cho search và log, **Quick** cho BI.

## Mục lục

- [1. Pipeline điển hình](#1-pipeline-điển-hình)
- [2. Kinesis](#2-kinesis)
- [3. Amazon MSK](#3-amazon-msk)
- [4. Data lake: Glue, Athena, Lake Formation](#4-data-lake-glue-athena-lake-formation)
- [5. Redshift, EMR, OpenSearch](#5-redshift-emr-opensearch)
- [6. Quick, Data Exchange, Data Pipeline](#6-quick-data-exchange-data-pipeline)
- [7. Tình huống thiết kế](#7-tình-huống-thiết-kế)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Pipeline điển hình

```mermaid
flowchart LR
    SRC[App, IoT, CDC] --> KDS[Kinesis Data Streams hoặc MSK]
    KDS --> FL[Flink hoặc Lambda]
    KDS --> FH[Data Firehose]
    FH --> S3[(S3 data lake)]
    S3 --> GL[Glue crawler và ETL]
    GL --> CAT[Glue Data Catalog]
    CAT --> ATH[Athena]
    CAT --> RS[Redshift Spectrum]
    CAT --> EMR[EMR]
    ATH --> Q[Quick dashboard]
    RS --> Q
```

## 2. Kinesis

### 2.1 Data Streams

- **Shard**: ghi 1 MB/s hoặc 1.000 record/s, đọc 2 MB/s. Record tối đa **10 MiB** (dùng burst cho record lớn).
- **Partition key** quyết định shard. Thứ tự giữ trong một shard.
- Retention 24 giờ mặc định, tới **365 ngày**: đọc lại được.
- Capacity: **provisioned** (tự tính shard) hoặc **on-demand** (tự scale).
- **Enhanced fan-out**: mỗi consumer đăng ký có 2 MB/s riêng mỗi shard, đẩy qua HTTP/2.
- Consumer: Lambda, KCL, Flink, Firehose.

```js
import { KinesisClient, PutRecordCommand } from '@aws-sdk/client-kinesis';
const kinesis = new KinesisClient({});
await kinesis.send(new PutRecordCommand({
  StreamName: 'clicks',
  PartitionKey: userId,            // cùng user vào cùng shard
  Data: Buffer.from(JSON.stringify(event)),
}));
```

`ProvisionedThroughputExceededException` thường do **hot shard**: chọn partition key phân bố đều hơn hoặc thêm shard.

### 2.2 Data Firehose

Đệm theo kích thước hoặc thời gian rồi ghi vào S3, Redshift (qua S3), OpenSearch, Splunk, HTTP endpoint, bảng Apache Iceberg. **Near real-time**, không lưu để đọc lại, không quản shard. Biến đổi bằng Lambda, chuyển JSON sang **Parquet/ORC**, partition động trên S3. Đích Snowflake sẽ ngừng hỗ trợ ngày 15/12/2027.

### 2.3 Flink và Video Streams

- **Managed Service for Apache Flink** (tên cũ Kinesis Data Analytics): window, join, state, exactly-once. Bản Kinesis Data Analytics dùng SQL đã ngừng.
- **Kinesis Video Streams**: nhận video từ camera, thiết bị để phát lại hoặc phân tích bằng ML.

## 3. Amazon MSK

Kafka quản lý: **Provisioned** (broker Standard hoặc **Express** scale và phục hồi nhanh hơn), **Serverless**, **MSK Connect**, replication liên cluster. Chọn khi đã dùng Kafka hoặc cần hệ sinh thái Kafka. Kafka nền: [Kafka study pack](../../../06-architecture/kafka-study-pack/README.md).

| Tiêu chí | SQS | Kinesis Data Streams | Data Firehose | MSK |
|---|---|---|---|---|
| Đọc lại | không | có | không | có |
| Nhiều consumer độc lập | không | có | một đích | có (consumer group) |
| Thứ tự | FIFO | theo shard | không cam kết | theo partition |
| Vận hành | không | thấp | rất thấp | trung bình |

## 4. Data lake: Glue, Athena, Lake Formation

### AWS Glue

ETL serverless chạy Spark hoặc Python. **Crawler** dò schema và ghi vào **Data Catalog** (dùng chung cho Athena, Redshift, EMR). **Job bookmark** chỉ xử lý dữ liệu mới. **DataBrew** làm sạch dữ liệu không cần code. Glue Ray jobs ngừng nhận khách mới.

### Amazon Athena

SQL serverless trực tiếp trên S3, tính tiền theo **dữ liệu quét** (khoảng 5 USD/TB) hoặc theo capacity đặt trước. Giảm chi phí: **partition**, định dạng cột **Parquet**, nén, tránh `SELECT *`. **Federated query** đọc nguồn khác qua connector.

```sql
CREATE EXTERNAL TABLE alb_logs_parquet (
  request_time timestamp,
  status int,
  url string,
  target_processing_time double
)
PARTITIONED BY (dt string)
STORED AS PARQUET
LOCATION 's3://example-logs/alb/';

MSCK REPAIR TABLE alb_logs_parquet;

SELECT status, count(*) AS hits
FROM alb_logs_parquet
WHERE dt = '2026-12-01'
GROUP BY status;
```

### Lake Formation

Đăng ký dữ liệu S3 và cấp quyền tới **database, bảng, cột, hàng**, tag-based access, chia sẻ cross-account. Thay cho việc viết bucket policy cho từng nhóm.

## 5. Redshift, EMR, OpenSearch

### Redshift

Warehouse cột, xử lý song song. **Provisioned** (node RA3, storage tách compute) hoặc **Serverless**. **Spectrum** query dữ liệu S3 không cần load. Multi-AZ cho RA3, snapshot copy sang region khác cho DR, **zero-ETL** từ Aurora, DynamoDB..., data sharing.

### EMR

Spark, Hive, Presto, HBase. Chạy trên **EC2**, **EKS** hoặc **Serverless**. Trên EC2: primary và core node dùng On-Demand/Reserved, **task node dùng Spot**. Chọn khi cần tự kiểm soát framework, Glue khi chỉ cần ETL không quản cluster.

### OpenSearch Service

Full-text search, phân tích log, dashboard, vector. Domain có Multi-AZ, dedicated master node, tầng UltraWarm và cold cho log cũ. Có bản **Serverless**.

## 6. Quick, Data Exchange, Data Pipeline

- **Amazon Quick** (tên trong exam guide, BI trước đây là **QuickSight**): dashboard serverless, engine **SPICE** trong bộ nhớ, row-level security. Tên sản phẩm đã đổi nhiều lần gần đây, đề có thể còn dùng tên cũ.
- **AWS Data Exchange**: mua, đăng ký dữ liệu bên thứ ba. AWS đã công bố ngừng hỗ trợ vào **28/02/2028**.
- **AWS Data Pipeline**: điều phối di chuyển dữ liệu đời cũ, **không nhận khách mới**. Thay bằng Glue, Step Functions hoặc Managed Workflows for Apache Airflow (MWAA nằm ngoài phạm vi đề).

## 7. Tình huống thiết kế

### Clickstream: vừa dashboard realtime, vừa lưu phân tích

```mermaid
flowchart LR
    WEB[Web và mobile] --> API[API Gateway]
    API --> KDS[Kinesis Data Streams]
    KDS --> FL[Flink: đếm theo cửa sổ 1 phút]
    FL --> OS[OpenSearch dashboard]
    KDS --> FH[Firehose đổi sang Parquet]
    FH --> S3[(S3 theo dt)]
    S3 --> ATH[Athena]
```

Hai consumer đọc độc lập cùng một stream. Nếu chỉ cần đưa vào S3 thì bỏ Data Streams, ghi thẳng vào Firehose.

### Tính số shard

Ghi 5.000 record/s, mỗi record 2 KB là 10 MB/s. Theo dung lượng cần 10 shard, theo số record cần 5 shard: lấy lớn hơn, **10 shard**, cộng dự phòng. Ba consumer dùng chung 2 MB/s mỗi shard thì không đủ cho 10 MB/s × 3, nên bật enhanced fan-out. Hoặc đơn giản là chọn on-demand.

### Phân quyền data lake theo đội

Đội marketing chỉ được xem cột không chứa PII của bảng `customers` và chỉ hàng `country = 'VN'`. Dùng Lake Formation: data filter theo cột và hàng, cấp cho role của đội. Athena và Redshift Spectrum áp dụng quyền này, không cần tạo bản sao dữ liệu.

### Firehose bằng CloudFormation

```yaml
ClickDelivery:
  Type: AWS::KinesisFirehose::DeliveryStream
  Properties:
    DeliveryStreamType: DirectPut
    ExtendedS3DestinationConfiguration:
      BucketARN: !GetAtt DataBucket.Arn
      RoleARN: !GetAtt FirehoseRole.Arn
      Prefix: clicks/dt=!{timestamp:yyyy-MM-dd}/
      ErrorOutputPrefix: errors/!{firehose:error-output-type}/
      BufferingHints: { IntervalInSeconds: 60, SizeInMBs: 64 }
      CompressionFormat: GZIP
```

## 8. Lỗi thường gặp

- ❌ Dùng Firehose khi cần đọc lại hoặc nhiều consumer. ✅ Data Streams hoặc MSK.
- ❌ Ghi hàng triệu file JSON nhỏ lên S3 rồi than Athena đắt, chậm. ✅ Gộp file, Parquet, partition.
- ❌ Partition theo giá trị quá nhiều (userId). ✅ Theo ngày, region.
- ❌ Dùng Redshift làm database giao dịch. ✅ Aurora hoặc DynamoDB.
- ❌ Dùng Athena cho dashboard truy vấn dày trên cùng dữ liệu. ✅ Redshift hoặc SPICE.
- ❌ Core node EMR chạy Spot. ✅ Mất HDFS. Chỉ Spot cho task node.

## 9. Câu hỏi phỏng vấn

> [!question]- Cần phân tích log ứng dụng ít vận hành nhất?
> Log → Firehose (đổi sang Parquet) → S3 → Glue Catalog → Athena. Cần search tức thời và dashboard log thì OpenSearch.

> [!question]- Kinesis hay SQS cho clickstream, ba hệ thống cùng đọc?
> Kinesis: giữ thứ tự theo user, ba consumer đọc độc lập và replay được.

> [!question]- Giảm chi phí Athena?
> Partition và partition projection, Parquet nén, chỉ chọn cột cần, workgroup đặt giới hạn dữ liệu quét.

## Tham khảo

- [Kinesis Data Streams quotas](https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html)
- [Data Firehose](https://docs.aws.amazon.com/firehose/latest/dev/what-is-this-service.html)
- [Athena User Guide](https://docs.aws.amazon.com/athena/latest/ug/what-is.html)
- [Glue Developer Guide](https://docs.aws.amazon.com/glue/latest/dg/what-is-glue.html)
- [Redshift](https://docs.aws.amazon.com/redshift/latest/mgmt/welcome.html)
- [Services in sunset](https://docs.aws.amazon.com/general/latest/gr/sunset_services.html)

---

← [17. Bảo mật và định danh](./17-security-identity-services.md) · [19. Migration, transfer, backup](./19-migration-transfer-backup.md) →
