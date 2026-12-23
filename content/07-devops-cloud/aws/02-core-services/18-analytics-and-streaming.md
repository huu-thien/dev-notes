---
title: "Analytics và streaming: từ sự kiện tới câu trả lời"
status: done
---

# Analytics và streaming: từ sự kiện tới câu trả lời

> [!summary]
> Stream là một cuốn nhật ký chỉ ghi thêm: đọc không làm mất, nhiều người đọc ở các vị trí khác nhau. Data lake là file nằm trong S3, còn chi phí truy vấn phụ thuộc vào việc file được sắp xếp thế nào. Hiểu hai điều đó thì phần còn lại là chọn dịch vụ theo mức độ tự vận hành.

## Mục lục

- [Bức tranh chung](#bức-tranh-chung)
- [Stream khác hàng đợi ở đâu](#stream-khác-hàng-đợi-ở-đâu)
- [Kinesis Data Streams](#kinesis-data-streams)
- [Data Firehose](#data-firehose)
- [Xử lý khi dữ liệu đang chảy](#xử-lý-khi-dữ-liệu-đang-chảy)
- [MSK](#msk)
- [Data lake](#data-lake)
- [Redshift, EMR, OpenSearch](#redshift-emr-opensearch)
- [Các dịch vụ còn lại](#các-dịch-vụ-còn-lại)
- [Tình huống thiết kế](#tình-huống-thiết-kế)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Bức tranh chung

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

## Stream khác hàng đợi ở đâu

Với SQS, message bị xoá khi làm xong, nên queue là danh sách *việc còn lại*. Với Kinesis hay Kafka, bản ghi nằm yên tới hết retention và mỗi consumer tự nhớ mình đọc tới đâu. Hệ quả:

- Ba hệ thống đọc cùng dữ liệu mà không biết nhau.
- Phát hiện lỗi tính toán từ hôm qua thì tua lại và chạy lại.
- Consumer chậm không làm stream phình ra, nhưng tụt quá retention là **mất dữ liệu**.
- Không có khái niệm một bản ghi bị "retry riêng". Bản ghi lỗi chặn những bản ghi sau nó trong cùng shard.

| Tiêu chí | SQS | Kinesis Data Streams | Data Firehose | MSK |
|---|---|---|---|---|
| Đọc lại | không | có | không | có |
| Nhiều consumer độc lập | không | có | một đích | có (consumer group) |
| Thứ tự | FIFO | theo shard | không cam kết | theo partition |
| Vận hành | không | thấp | rất thấp | trung bình |

## Kinesis Data Streams

Stream chia thành **shard**. Partition key được băm để chọn shard. Thứ tự chỉ đảm bảo *trong một shard*, nên muốn sự kiện của một người dùng đúng thứ tự thì lấy `userId` làm key.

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

### Hai điểm nghẽn

**Nghẽn ghi.** Một key không thể vượt 1 MB mỗi giây vì nó chỉ nằm ở một shard. Tăng tổng số shard không giúp key đó. Nếu bản ghi bị từ chối trong khi tổng lưu lượng còn thấp, nghĩ tới hot shard và xem metric theo từng shard.

`PutRecords` có thể **thành công một phần**: HTTP 200 nhưng `FailedRecordCount` lớn hơn 0. Không kiểm tra trường này là mất dữ liệu mà không có lỗi nào trong log.

**Nghẽn đọc.** 2 MB mỗi giây và 5 lần `GetRecords` mỗi giây cho mỗi shard là phần *chung* của mọi consumer thường. Consumer thứ ba thêm vào có thể làm hai consumer cũ chậm lại. Enhanced fan-out cho mỗi consumer 2 MB riêng, trả thêm tiền.

Metric quan trọng nhất là `IteratorAgeMilliseconds`: bản ghi đang đọc đã cũ bao lâu. Nó tiến gần tới retention nghĩa là sắp mất dữ liệu. Tăng retention trước để có thời gian, rồi sửa consumer sau.

### Tính số shard

Ghi 5.000 record/s, mỗi record 2 KB là 10 MB/s. Theo dung lượng cần 10 shard, theo số record cần 5 shard: lấy lớn hơn, **10 shard**, cộng dự phòng. Ba consumer dùng chung 2 MB/s mỗi shard thì không đủ cho 10 MB/s × 3, nên bật enhanced fan-out. Hoặc đơn giản là chọn on-demand.

## Data Firehose

Đệm theo kích thước hoặc thời gian rồi ghi vào S3, Redshift (qua S3), OpenSearch, Splunk, HTTP endpoint, bảng Apache Iceberg. **Near real-time**, không lưu để đọc lại, không quản shard. Biến đổi bằng Lambda, chuyển JSON sang **Parquet/ORC**, partition động trên S3. Đích Snowflake sẽ ngừng hỗ trợ ngày 15/12/2027.

Firehose gom dữ liệu tới khi đủ dung lượng *hoặc* đủ thời gian. Buffer nhỏ thì dữ liệu tới sớm nhưng sinh rất nhiều file nhỏ, và truy vấn về sau chậm. Cần dashboard trong vài giây thì Firehose không phải công cụ đúng. Giao cho đích theo kiểu ít nhất một lần, nên có thể có bản ghi trùng.

## Xử lý khi dữ liệu đang chảy

- **Managed Service for Apache Flink** (tên cũ Kinesis Data Analytics): window, join, state, exactly-once. Bản Kinesis Data Analytics dùng SQL đã ngừng.
- **Kinesis Video Streams**: nhận video từ camera, thiết bị để phát lại hoặc phân tích bằng ML.

Lambda đủ cho việc xử lý từng bản ghi độc lập. Flink cần khi phải **nhớ qua nhiều bản ghi**: đếm theo cửa sổ, ghép hai luồng, phát hiện chuỗi hành vi. Vấn đề khó là dữ liệu đến trễ. Điện thoại mất sóng gửi sự kiện của 10:01 vào lúc 10:09, và cửa sổ 10:00 tới 10:05 phải quyết định chờ bao lâu. Flink xử lý bằng watermark theo thời gian *sự kiện*. Tự làm bằng Lambda và DynamoDB thường vấp đúng chỗ này.

## MSK

Kafka quản lý: **Provisioned** (broker Standard hoặc **Express** scale và phục hồi nhanh hơn), **Serverless**, **MSK Connect**, replication liên cluster. Chọn khi đã dùng Kafka hoặc cần hệ sinh thái Kafka. Kafka nền: [Kafka study pack](../../../06-architecture/kafka-study-pack/README.md).

Chọn MSK khi đã có code Kafka, cần Kafka Connect, Streams, hoặc retention rất dài. Chọn Kinesis khi chưa có gì và muốn ít việc vận hành. Khác biệt đáng biết: số partition của Kafka tăng được nhưng không giảm được, và tăng thì thứ tự theo key bị xáo từ thời điểm đó.

## Data lake

### Vì sao cách xếp file quyết định chi phí

Athena tính khoảng 5 USD cho mỗi TB **quét**. Một bảng log 1 TB dạng JSON, câu hỏi là "đếm lỗi 500 hôm qua":

| Cách lưu | Dữ liệu phải đọc | Giá mỗi lần |
|---|---|---|
| JSON, một thư mục | 1 TB | 5 USD |
| JSON, partition theo ngày (365 ngày) | ~2,7 GB | ~0,014 USD |
| Parquet nén, partition theo ngày | chỉ cột `status`, vài chục MB | dưới 0,001 USD |

**Partition** cho phép bỏ qua cả thư mục. **Parquet** lưu theo cột nên chỉ đọc cột cần, và lưu min, max của từng khối nên bỏ qua được khối không khớp. Con số là ước lượng để thấy tỉ lệ, dữ liệu thật sẽ khác.

Hai lỗi ngược nhau: không partition, và partition quá mịn. Partition theo `userId` sinh hàng triệu thư mục, mỗi thư mục một file vài KB. Mở file tốn thời gian hơn đọc, và việc liệt kê thư mục lâu hơn cả truy vấn. Nhắm file 128 MB tới 512 MB, và chạy job gộp file định kỳ.

### Glue, Athena, Lake Formation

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

`MSCK REPAIR TABLE` quét mọi thư mục nên chậm dần theo số partition. Bảng theo ngày nên dùng **partition projection**: Athena tự tính đường dẫn từ khoảng ngày, không cần đăng ký.

Crawler tiện lúc khám phá nhưng đoán kiểu dữ liệu, và có thể đổi schema khi gặp một file lạ. Bảng production nên khai báo schema bằng code.

File Parquet không sửa được từng dòng. Khách yêu cầu xoá dữ liệu cá nhân thì phải viết lại file. Định dạng bảng **Apache Iceberg** thêm lớp metadata để có `UPDATE`, `DELETE`, transaction và xem lại quá khứ. Athena, Glue, EMR, Redshift và S3 Tables đều hỗ trợ. Bảng mới có nhu cầu sửa thì nên dùng ngay từ đầu.

## Redshift, EMR, OpenSearch

### Redshift

Warehouse cột, xử lý song song. **Provisioned** (node RA3, storage tách compute) hoặc **Serverless**. **Spectrum** query dữ liệu S3 không cần load. Multi-AZ cho RA3, snapshot copy sang region khác cho DR, **zero-ETL** từ Aurora, DynamoDB..., data sharing.

### EMR

Spark, Hive, Presto, HBase. Chạy trên **EC2**, **EKS** hoặc **Serverless**. Trên EC2: primary và core node dùng On-Demand/Reserved, **task node dùng Spot**. Chọn khi cần tự kiểm soát framework, Glue khi chỉ cần ETL không quản cluster.

### OpenSearch Service

Full-text search, phân tích log, dashboard, vector. Domain có Multi-AZ, dedicated master node, tầng UltraWarm và cold cho log cũ. Có bản **Serverless**.

Redshift nhanh ở truy vấn quét nhiều và tệ ở truy vấn từng dòng. Hai khái niệm chi phối hiệu năng: **distribution key** quyết định dòng nằm ở node nào, và JOIN hai bảng lớn chia theo cùng key thì không phải chuyển dữ liệu qua mạng; **sort key** giúp bỏ qua khối, giống partition. Chọn sai distribution key làm một node gánh phần lớn dữ liệu.

Athena hay Redshift? Truy vấn thỉnh thoảng, trả theo lần quét thì Athena. Hàng chục người mở dashboard cả ngày trên cùng dữ liệu thì Redshift rẻ và nhanh hơn, hoặc nạp vào SPICE.

## Các dịch vụ còn lại

- **Amazon Quick** (tên trong exam guide, BI trước đây là **QuickSight**): dashboard serverless, engine **SPICE** trong bộ nhớ, row-level security. Tên sản phẩm đã đổi nhiều lần gần đây, đề có thể còn dùng tên cũ.
- **AWS Data Exchange**: mua, đăng ký dữ liệu bên thứ ba. AWS đã công bố ngừng hỗ trợ vào **28/02/2028**.
- **AWS Data Pipeline**: điều phối di chuyển dữ liệu đời cũ, **không nhận khách mới**. Thay bằng Glue, Step Functions hoặc Managed Workflows for Apache Airflow (MWAA nằm ngoài phạm vi đề).

## Tình huống thiết kế

### Clickstream vừa xem realtime vừa lưu phân tích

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

## Câu hỏi phỏng vấn

> [!question]- Chọn SQS hay Kinesis cho clickstream?
> Kinesis, vì nhiều hệ thống đọc cùng dữ liệu, cần thứ tự theo người dùng và cần chạy lại. SQS hợp với danh sách việc mà mỗi việc làm một lần rồi xong.

> [!question]- Kinesis báo vượt throughput dù mới dùng 30% tổng số shard?
> Hot shard do partition key lệch. Xem metric mức shard, đổi key phân bố đều hơn. Thêm shard không giúp nếu mọi thứ vẫn băm về một chỗ.

> [!question]- Truy vấn Athena chậm và đắt, sửa thế nào?
> Xem lượng dữ liệu quét. Partition theo cột hay lọc, đổi sang Parquet, gộp file nhỏ, chỉ chọn cột cần, và đặt giới hạn quét cho workgroup.

> [!question]- IteratorAge tăng dần, làm gì?
> Consumer chậm hơn tốc độ ghi hoặc kẹt ở một bản ghi lỗi. Tăng retention để mua thời gian, xem log lỗi, bật bisect và on-failure destination, tăng parallelization factor hoặc số shard.

> [!question]- Khi nào Firehose là đủ, không cần Data Streams?
> Khi chỉ cần đưa dữ liệu vào S3, OpenSearch, Redshift, chấp nhận trễ khoảng một phút, và không ai cần đọc lại.

## Tham khảo

- [Kinesis Data Streams quotas](https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html)
- [Data Firehose](https://docs.aws.amazon.com/firehose/latest/dev/what-is-this-service.html)
- [Athena User Guide](https://docs.aws.amazon.com/athena/latest/ug/what-is.html)
- [Glue Developer Guide](https://docs.aws.amazon.com/glue/latest/dg/what-is-glue.html)
- [Redshift](https://docs.aws.amazon.com/redshift/latest/mgmt/welcome.html)
- [Services in sunset](https://docs.aws.amazon.com/general/latest/gr/sunset_services.html)

---

← [17. Bảo mật và định danh](./17-security-identity-services.md) · [19. Migration, transfer, backup](./19-migration-transfer-backup.md) →
- [Kinesis: quotas and limits](https://docs.aws.amazon.com/streams/latest/dev/service-sizes-and-limits.html)
- [Top 10 performance tuning tips for Athena](https://aws.amazon.com/blogs/big-data/top-10-performance-tuning-tips-for-amazon-athena/)

---

← [17. Bảo mật và định danh](./17-security-identity-services.md) · [19. Migration, transfer, backup](./19-migration-transfer-backup.md) →
