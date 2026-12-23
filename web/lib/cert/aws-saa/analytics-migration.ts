// Chặng ingestion, analytics và migration của SAA-C03. Số liệu tra từ docs.aws.amazon.com và trang giá ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'analytics-migration',
  title: 'Data ingestion, analytics, migration và AI/ML',
  summary: 'Dựng đường đi của dữ liệu từ lúc sinh ra tới dashboard, chuyển server, database và file từ data center lên AWS, rồi chọn đúng dịch vụ AI/ML cho ảnh, tài liệu, văn bản và giọng nói.',
  nodes: [
    { id: 'producer', kind: 'ec2', label: 'App và thiết bị', at: [-9, -5], info: 'Nơi sinh clickstream, log, dữ liệu IoT.' },
    { id: 'kds', kind: 'queue', label: 'Kinesis stream', at: [-6, -5], info: 'Dòng dữ liệu thời gian thực, giữ lại để đọc lại.' },
    { id: 'msk', kind: 'queue', label: 'Amazon MSK', at: [-6, -7.5], info: 'Apache Kafka được quản lý.' },
    { id: 'flink', kind: 'function', label: 'Managed Flink', at: [-3, -7.5], info: 'Tính toán trên dữ liệu đang chảy.' },
    { id: 'firehose', kind: 'service', label: 'Data Firehose', at: [-3, -5], info: 'Gom và giao dữ liệu tới kho đích, không phải viết consumer.' },
    { id: 'lake', kind: 'service', label: 'S3 data lake', at: [0, -4], info: 'Kho dữ liệu thô và đã xử lý, rẻ và bền.' },
    { id: 'glue', kind: 'function', label: 'AWS Glue', at: [0, -1.5], info: 'ETL serverless và Data Catalog.' },
    { id: 'lf', kind: 'guard', label: 'Lake Formation', at: [2.5, -2.5], info: 'Phân quyền tới cột, hàng, ô.' },
    { id: 'athena', kind: 'monitor', label: 'Athena', at: [3, -5.5], info: 'SQL trực tiếp trên S3.' },
    { id: 'redshift', kind: 'db', label: 'Redshift', at: [5.5, -3], info: 'Data warehouse cho truy vấn phức tạp, lặp lại.' },
    { id: 'quick', kind: 'monitor', label: 'Quick Sight', at: [8.5, -4], info: 'Dashboard và BI.' },
    { id: 'emr', kind: 'ec2', label: 'Amazon EMR', at: [3, 0.5], info: 'Cluster Spark, Hadoop được quản lý.' },
    { id: 'onprem', kind: 'onprem', label: 'Server on-prem', at: [-8.5, 3], info: 'Máy chủ ứng dụng ở data center.' },
    { id: 'src-db', kind: 'db', label: 'Oracle on-prem', at: [-8.5, 7], info: 'Database nguồn.' },
    { id: 'files', kind: 'files', label: 'NAS file share', at: [-8.5, 0], info: 'File server NFS/SMB.' },
    { id: 'mgn', kind: 'service', label: 'AWS Transform MGN', at: [-4, 3], info: 'Replicate block-level server lên AWS.' },
    { id: 'dms', kind: 'service', label: 'AWS DMS', at: [-4, 7], info: 'Chuyển dữ liệu database, đồng bộ liên tục.' },
    { id: 'datasync', kind: 'service', label: 'AWS DataSync', at: [-4, 0], info: 'Đồng bộ file và object qua mạng.' },
    { id: 'aurora', kind: 'db', label: 'Aurora PostgreSQL', at: [0, 7], info: 'Database đích.' },
    { id: 'ec2-new', kind: 'ec2', label: 'EC2 sau cutover', at: [0, 3], info: 'Máy chủ đã chuyển lên AWS.' },
    { id: 'ai-fn', kind: 'function', label: 'Lambda gọi AI', at: [3, 5], info: 'Được S3 event hoặc ứng dụng gọi, rồi gọi API của dịch vụ AI.' },
    { id: 'textract', kind: 'monitor', label: 'Textract', at: [5.5, 3], info: 'Đọc chữ, form, bảng từ ảnh chụp và bản scan.' },
    { id: 'comprehend', kind: 'monitor', label: 'Comprehend', at: [8, 3], info: 'Hiểu văn bản: cảm xúc, thực thể, PII.' },
    { id: 'rekognition', kind: 'monitor', label: 'Rekognition', at: [5.5, 5.5], info: 'Phân tích ảnh và video.' },
    { id: 'transcribe', kind: 'service', label: 'Transcribe', at: [8, 5.5], info: 'Giọng nói thành chữ.' },
    { id: 'translate', kind: 'service', label: 'Translate', at: [3, 8], info: 'Dịch văn bản.' },
    { id: 'polly', kind: 'service', label: 'Polly', at: [5.5, 8], info: 'Chữ thành giọng nói.' },
    { id: 'lex', kind: 'topic', label: 'Lex chatbot', at: [8, 8], info: 'Bot hội thoại bằng chữ và giọng nói.' },
    { id: 'sagemaker', kind: 'ec2', label: 'SageMaker AI', at: [5.5, 0.7], info: 'Tự build, train và deploy model.' },
  ],
  lessons: [
    {
      id: 'kinesis',
      title: '1. Kinesis Data Streams',
      body: `
## Vấn đề
Hàng nghìn nguồn gửi dữ liệu liên tục; nhiều hệ thống muốn đọc **cùng** dữ liệu, có thể đọc lại. SQS xoá message sau khi xử lý nên không hợp.

## Mô hình
Stream chia thành **shard**. Record có **partition key**; cùng key vào cùng shard và giữ đúng thứ tự.

| Mỗi shard (provisioned) | Giới hạn |
|---|---|
| Ghi | 1 MB/giây hoặc 1.000 record/giây |
| Đọc dùng chung | 2 MB/giây, tối đa 5 lệnh đọc/giây |
| Enhanced fan-out | 2 MB/giây **cho mỗi consumer**, đẩy qua HTTP/2, trễ trung bình khoảng 70 ms |

- Record tối đa **10 MiB** (đề cũ ghi 1 MB).
- Retention mặc định 24 giờ, tối đa **365 ngày**.
- Consumer đăng ký tối đa 20 (On-demand Advantage: 50).

## Capacity mode
| | On-demand | Provisioned |
|---|---|---|
| Quản shard | Không | Bạn đặt và chia/gộp |
| Tải khó đoán | Phù hợp | Dễ throttle |
| Tải ổn định, cần tối ưu giá | | Phù hợp |

## Ví dụ tính shard
Ghi 6 MB/giây, 4.000 record/giây: theo dung lượng cần 6 shard, theo số record cần 4 → **6 shard**. Hai consumer dùng chung mỗi bên cần đọc 6 MB/giây (tổng 12) thì 6 shard đọc được đúng 12 MB/giây, sát trần; thêm consumer thứ ba → bật enhanced fan-out.

## Hot shard
Partition key ít giá trị (ví dụ mã quốc gia) dồn vào vài shard và bị ProvisionedThroughputExceededException dù tổng tải thấp. Chọn key phân tán đều như mã thiết bị.

## Đọc và bảo vệ dữ liệu
Consumer thường là Lambda (event source mapping, xử lý theo batch, theo từng shard) hoặc ứng dụng dùng **Kinesis Client Library**, tự chia shard giữa các worker và lưu vị trí đã đọc. Stream mã hoá được bằng KMS. Consumer phải chịu được record lặp do retry.

## Mẹo đề thi
- "Real-time", "replay", "nhiều ứng dụng đọc cùng dữ liệu", "đúng thứ tự theo thiết bị" → Kinesis Data Streams.
- "Công việc rời rạc, xử lý xong là bỏ" → SQS.

## Bẫy thường gặp
- Nghĩ tăng consumer làm tăng throughput đọc chung: chúng chia nhau 2 MB/giây mỗi shard.
- Quên tăng retention khi consumer có thể dừng quá 24 giờ.

## Kinesis Video Streams
Dịch vụ khác trong cùng họ, dành cho **video, âm thanh và dữ liệu theo thời gian** (radar, ảnh nhiệt) từ camera, điện thoại, drone. Lưu được có mã hoá và đánh chỉ mục theo thời gian; mặc định retention là **0** (không lưu), phải đặt nếu muốn xem lại. Xem lại qua HLS/DASH; cần hai chiều, độ trễ thấp (chuông cửa có hình) thì dùng **WebRTC**. Đề nói "video từ hàng nghìn camera" → Kinesis Video Streams, không phải Data Streams.
`,
      focus: ['producer', 'kds'],
      adds: ['producer', 'kds'],
      flows: [
        { label: 'Ghi theo partition key', path: ['producer', 'kds'], ok: true, note: 'Cùng key giữ thứ tự trong một shard.' },
      ],
    },
    {
      id: 'firehose-flink-msk',
      title: '2. Data Firehose, Flink và MSK',
      body: `
## Amazon Data Firehose
Dịch vụ **giao hàng**: nhận stream, gom theo kích thước hoặc thời gian, tuỳ chọn biến đổi, rồi ghi vào đích. Không quản shard, tự scale.

Đích: S3, Redshift (qua S3 rồi COPY), OpenSearch, Apache Iceberg table, Splunk, HTTP endpoint và các đối tác.

Có thể transform bằng Lambda, đổi JSON sang **Parquet/ORC**, nén. Record tối đa 1.000 KB.

| | Data Streams | Firehose |
|---|---|---|
| Độ trễ | Mili giây | Near real-time (có buffer) |
| Consumer | Bạn viết | Không cần |
| Lưu để đọc lại | Có | Không |
| Mục đích | Xử lý tuỳ biến | Đổ dữ liệu vào kho |

Hai cái ghép được: Streams → Firehose → S3.

## Amazon Managed Service for Apache Flink
Xử lý **stateful** trên dòng dữ liệu: cửa sổ thời gian, join, phát hiện bất thường. Ví dụ đếm số giao dịch của một thẻ trong 5 phút.

## Amazon MSK
Apache Kafka được quản lý, giữ nguyên API Kafka.

| Kiểu | Đặc điểm |
|---|---|
| Standard broker | Tự cấu hình nhiều nhất |
| Express broker | Đơn giản hơn, scale nhanh hơn |
| MSK Serverless | Không quản capacity |

Kèm MSK Connect và MSK Replicator.

## Chọn
| Đề bài | Đáp án |
|---|---|
| Đang chạy Kafka, ít sửa code | MSK |
| Stream AWS-native, đơn giản | Kinesis Data Streams |
| Chỉ cần đưa log vào S3/OpenSearch, ít vận hành | Firehose |
| Tính toán theo cửa sổ thời gian | Managed Flink |

## Ví dụ
Clickstream 5 GB/giờ cần vào S3 dạng Parquet để phân tích: app → Firehose (bật format conversion) → S3. Không có server, không có consumer phải vận hành.

## Khi đích lỗi
Firehose tự thử lại, và lưu bản ghi giao hoặc biến đổi thất bại vào S3 để xử lý sau. Với Redshift, dữ liệu luôn đi qua S3 trước rồi mới COPY. Lưu ý Snowflake sắp không còn là đích cho khách mới của Firehose (từ 14/1/2027).

## Mẹo đề thi
- "Least operational overhead" + "đưa dữ liệu streaming vào S3" → Firehose.
- "Real-time analytics bằng SQL hoặc Java trên stream" → Managed Flink.

## Bẫy thường gặp
- Chọn Firehose khi cần phản ứng dưới 1 giây.
- Chọn SQS khi đề nói Kafka.
`,
      focus: ['firehose', 'msk', 'flink', 'lake'],
      adds: ['msk', 'flink', 'firehose', 'lake'],
      flows: [
        { label: 'Streams → Firehose → S3', path: ['producer', 'kds', 'firehose', 'lake'], ok: true, note: 'Firehose đọc stream và ghi theo lô.' },
        { label: 'Kafka → Flink', path: ['producer', 'msk', 'flink'], ok: true, note: 'Tính toán có trạng thái trên dòng.' },
      ],
    },
    {
      id: 'glue-lake',
      title: '3. Data lake trên S3 và AWS Glue',
      body: `
## Data lake
Để dữ liệu ở **S3**, tách lưu trữ khỏi tính toán: nhiều engine (Athena, EMR, Redshift) đọc chung một bản.

| Lớp | Nội dung |
|---|---|
| Raw | Nguyên bản, không sửa |
| Cleaned | Đã lọc, đúng kiểu |
| Curated | Đã tổng hợp cho nghiệp vụ |

## AWS Glue
| Thành phần | Việc |
|---|---|
| **Data Catalog** | Metadata bảng, cột, partition; Athena, EMR, Redshift Spectrum dùng chung |
| **Crawler** | Quét S3 hoặc database, suy ra schema |
| **ETL job** | Spark serverless (Glue Studio kéo thả) |
| Job bookmark | Nhớ dữ liệu đã xử lý để chạy tăng dần |
| Glue DataBrew | Làm sạch dữ liệu không cần code |
| FindMatches | Khử bản ghi trùng gần giống bằng ML |

## Định dạng quyết định tiền và tốc độ
| | CSV/JSON | Parquet/ORC |
|---|---|---|
| Kiểu | Theo hàng, text | Theo **cột**, nén |
| Đọc 3 trên 50 cột | Đọc hết | Chỉ đọc 3 cột |

**Partition** theo cột hay lọc (year=2026/month=12/day=23) để engine bỏ qua phần không cần.

## Ví dụ
1 TB CSV, truy vấn một ngày trong 100 ngày, lấy 5/50 cột. Chuyển Parquet nén còn 1/4 dung lượng và partition theo ngày: quét khoảng 1 TB × 1/4 × 1/100 × 5/50 ≈ 0,25 GB thay vì 1 TB.

## Tệp nhỏ
Hàng triệu tệp vài KB làm truy vấn chậm vì tốn request. Gộp thành tệp cỡ lớn (khoảng trên 128 MB).

## Điều phối
Glue job chạy theo lịch, theo yêu cầu hoặc theo event; nhiều crawler và job nối thành **Glue workflow**. Khi chỉ cần đổi định dạng nhỏ lẻ theo từng file, Lambda đủ dùng; khi join và tổng hợp hàng trăm GB thì dùng Glue hoặc EMR.

Bucket data lake nên bật mã hoá, Block Public Access và lifecycle đẩy dữ liệu raw cũ sang class rẻ.

## Mẹo đề thi
- "Tự phát hiện schema" → Glue crawler.
- "ETL serverless" → Glue; "cần kiểm soát cấu hình Spark/Hadoop" → EMR.
- "Giảm chi phí query Athena" → Parquet, nén, partition.

## Bẫy thường gặp
- Dùng Lambda chuyển đổi các tệp hàng chục GB: vượt giới hạn bộ nhớ và thời gian.
- Nghĩ Data Catalog chứa dữ liệu: nó chỉ chứa metadata.

## AWS Data Pipeline
Dịch vụ cũ để **lên lịch di chuyển và biến đổi dữ liệu** có phụ thuộc giữa các bước (ví dụ mỗi ngày chép log lên S3, mỗi tuần chạy EMR). Đã đóng với **khách mới** và ở chế độ maintenance. Thiết kế mới dùng Glue (ETL, workflow) hoặc Step Functions; đề cũ vẫn có thể nhắc.

## AWS Data Exchange
Đăng ký và nhận **dữ liệu của bên thứ ba** (file, API, bảng Redshift, truy cập S3) mà không phải tự dựng đường giao nhận. Lưu ý: không nhận subscriber mới sau **15/1/2027** và ngừng hỗ trợ ngày **28/2/2028**. Đừng nhầm với DataSync (chép dữ liệu của chính bạn) hay Transfer Family (đối tác gửi qua SFTP).
`,
      focus: ['lake', 'glue'],
      adds: ['glue'],
      flows: [
        { label: 'Raw → Glue → Parquet', path: ['lake', 'glue', 'lake'], ok: true, note: 'Job ghi lại vào vùng curated.' },
      ],
    },
    {
      id: 'athena-lakeformation',
      title: '4. Athena, Lake Formation',
      body: `
## Amazon Athena
**SQL serverless** trực tiếp trên S3, dùng Glue Data Catalog. Không nạp dữ liệu, không cluster.

| Giá | |
|---|---|
| Theo dữ liệu quét | **5 USD/TB**, tối thiểu 10 MB mỗi query |
| Capacity Reservations | Trả theo DPU-giờ, không tính theo dung lượng quét |
| DDL, query lỗi | Không tính |

Ví dụ: query quét 3 TB CSV = 15 USD. Cùng dữ liệu Parquet có partition chỉ quét 0,1 TB = 0,50 USD.

- **Federated query**: truy vấn nguồn ngoài S3 (RDS, DynamoDB...) qua connector.
- **Workgroup**: giới hạn dữ liệu quét, tách chi phí theo team.
- CTAS để tạo bảng Parquet từ kết quả.

## Hợp và không hợp
| Hợp | Không hợp |
|---|---|
| Phân tích ad-hoc, log ALB, VPC Flow Logs, CloudTrail | Giao dịch từng dòng (OLTP) |
| Thỉnh thoảng mới chạy | Dashboard nặng chạy liên tục (cân nhắc Redshift) |

## AWS Lake Formation
Quản trị data lake tập trung: đăng ký vị trí S3, cấp quyền kiểu **GRANT/REVOKE** như database.

- Mức database, bảng, **cột, hàng, ô** (data filter).
- **LF-Tags**: cấp quyền theo nhãn cho hàng nghìn bảng.
- Chia sẻ cross-account.
- Áp dụng cho Athena, Redshift Spectrum, EMR, Glue, Quick.
- Audit qua CloudTrail.

## Ví dụ
Phòng marketing được xem bảng khách hàng nhưng không thấy cột CMND và chỉ thấy hàng của miền Bắc: data filter trong Lake Formation, không cần sao chép ra bảng khác.

## Giảm tiền theo thứ tự
1. Partition theo cột hay lọc.
2. Chuyển sang Parquet hoặc ORC, có nén.
3. Chỉ SELECT cột cần dùng.
4. Đặt giới hạn quét cho workgroup để một query sai không đốt ngân sách.

Kết quả query được ghi ra một bucket S3; nhớ đặt lifecycle cho bucket đó.

## Mẹo đề thi
- "Phân tích ngay dữ liệu trong S3, serverless" → Athena.
- "Phân quyền tới cột/hàng trên data lake, tập trung" → Lake Formation (bucket policy không làm được việc này).

## Bẫy thường gặp
- Dùng S3 bucket policy để giấu cột.
- Chạy SELECT * trên CSV hàng TB mỗi giờ rồi bất ngờ vì hoá đơn.
`,
      focus: ['athena', 'lf', 'lake'],
      adds: ['athena', 'lf'],
      flows: [
        { label: 'Analyst query qua Athena', path: ['athena', 'lf', 'lake'], ok: true, note: 'Lake Formation kiểm quyền trước khi trả dữ liệu.' },
        { label: 'Đọc cột không được cấp', path: ['athena', 'lf'], ok: false, note: 'Cột nhạy cảm bị chặn.' },
      ],
    },
    {
      id: 'redshift-emr',
      title: '5. Redshift, EMR, OpenSearch',
      body: `
## Amazon Redshift
Data warehouse lưu **theo cột**, xử lý song song (MPP), cho OLAP: join lớn, tổng hợp, chạy lặp lại.

| Điểm | |
|---|---|
| Provisioned (RA3) | Lưu trữ managed tách khỏi compute |
| Redshift Serverless | Tải thất thường, trả theo RPU-giây |
| Redshift Spectrum | Query thẳng S3, join với bảng trong warehouse |
| Snapshot | Tự động, copy sang Region khác cho DR |
| Data sharing | Chia sẻ dữ liệu giữa cluster không sao chép |
| COPY | Cách nạp hàng loạt từ S3 |

## Athena hay Redshift
| | Athena | Redshift |
|---|---|---|
| Tần suất | Thỉnh thoảng | Liên tục, nhiều người |
| Nạp dữ liệu | Không | Có (hoặc Spectrum) |
| Hiệu năng join phức tạp | Vừa | Cao |

## Amazon EMR
Cluster **Spark, Hadoop, Hive, Presto** được quản lý; cần khi bạn đã có code các framework này hoặc muốn chỉnh sâu.

Triển khai: trên EC2, trên EKS, hoặc **EMR Serverless**.

| Node (trên EC2) | Vai trò | Spot? |
|---|---|---|
| Primary | Điều phối | Không nên |
| Core | Chạy task và giữ dữ liệu HDFS | Cẩn thận |
| Task | Chỉ tính toán | **Phù hợp** |

Cluster tạm (tạo, chạy job, tắt), dữ liệu ở S3: cách tiết kiệm nhất.

## Amazon OpenSearch Service
Tìm kiếm toàn văn và phân tích log thời gian gần thực, có Dashboards. Không phải nguồn sự thật giao dịch.

## Ví dụ
Job Spark 4 giờ mỗi đêm: cluster tạm, primary và core On-Demand, task node Spot. Job ngắn thất thường: EMR Serverless hoặc Glue.

## Sẵn sàng và chi phí
Redshift provisioned chạy đều nên mua reserved node; cluster chỉ dùng giờ hành chính thì pause, resume, hoặc chuyển sang Serverless. Với EMR, lưu dữ liệu ở S3 (EMRFS) thay vì HDFS để tắt cluster không mất gì, và trộn nhiều instance type cho task node Spot.

## Mẹo đề thi
- "Di chuyển job Hadoop/Spark hiện có" → EMR.
- "Warehouse + join với dữ liệu ở S3" → Redshift Spectrum.
- "Full-text search, xem log" → OpenSearch.

## Bẫy thường gặp
- Dùng Redshift làm database cho ứng dụng đặt hàng.
- Đặt toàn bộ cluster EMR trên Spot rồi mất primary giữa chừng.
`,
      focus: ['redshift', 'emr', 'lake'],
      adds: ['redshift', 'emr'],
      flows: [
        { label: 'Spectrum đọc S3', path: ['redshift', 'lake'], ok: true, note: 'Không cần nạp dữ liệu lạnh vào warehouse.' },
        { label: 'EMR xử lý dữ liệu lớn', path: ['emr', 'lake'], ok: true, note: 'Dữ liệu nằm ở S3 nên cluster tắt được.' },
      ],
    },
    {
      id: 'quick',
      title: '6. Amazon Quick và toàn cảnh pipeline',
      body: `
## Amazon Quick
QuickSight nay nằm trong bộ **AWS Quick**: phần BI gọi là **Quick Sight**, cạnh các tính năng AI khác (research, tự động hoá). Đề thi có thể vẫn viết QuickSight; API cũ vẫn chạy.

Quick Sight:
- Dashboard serverless, nhúng được vào ứng dụng.
- Nguồn: Athena, Redshift, RDS, Aurora, S3 và nhiều nguồn khác.
- **SPICE**: bộ nhớ đệm in-memory để dashboard nhanh, không dội nguồn mỗi lần mở.
- Row-level security; chia sẻ cho user và group.

## Pipeline mẫu cuối cùng
| Bước | Dịch vụ |
|---|---|
| Thu thập | Kinesis Data Streams hoặc Firehose |
| Lưu thô | S3 |
| Lập danh mục | Glue crawler, Data Catalog |
| Biến đổi | Glue job (hoặc EMR) |
| Phân quyền | Lake Formation |
| Truy vấn | Athena, Redshift |
| Hiển thị | Quick Sight |

Điều phối bằng Step Functions, Glue workflow hoặc EventBridge.

## Bảng tra nhanh
| Từ khoá đề | Nghĩ tới |
|---|---|
| Real-time, replay | Kinesis Data Streams |
| Nạp vào S3, không code | Firehose |
| Kafka | MSK |
| Schema, ETL serverless | Glue |
| SQL trên S3 | Athena |
| Warehouse, BI nặng | Redshift |
| Hadoop, Spark | EMR |
| Dashboard | Quick Sight |
| Phân quyền cột/hàng | Lake Formation |

## Ingestion từ bên ngoài
- Đối tác gửi file qua SFTP/FTPS/FTP/AS2 → **AWS Transfer Family** ghi thẳng S3 hoặc EFS.
- SaaS (Salesforce...) → **Amazon AppFlow**.
- Ứng dụng gọi HTTP → API Gateway tích hợp Kinesis.

## Ví dụ
Doanh nghiệp muốn dashboard doanh thu cập nhật mỗi ngày, ít vận hành: S3 → Glue → Athena → Quick Sight có SPICE refresh ban đêm. Không cần cluster nào.

## Kiểm soát truy cập và độ tươi
SPICE cần **refresh** theo lịch nên số liệu trễ theo lịch đó; cần số mới nhất thì dùng **direct query**, đổi lại nguồn chịu tải mỗi lần mở dashboard. Nếu dữ liệu nằm trong VPC (RDS, Redshift private), Quick Sight nối qua VPC connection, không cần mở database ra internet. Quyền xem theo hàng dùng row-level security của Quick Sight, hoặc Lake Formation với dữ liệu trên data lake.

## Mẹo đề thi
- "Business user tự xem báo cáo, serverless" → Quick Sight.
- Chuỗi đáp án serverless thường là Firehose → S3 → Athena → Quick Sight.

## Bẫy thường gặp
- Chọn OpenSearch Dashboards cho BI kinh doanh nhiều nguồn.
`,
      focus: ['quick', 'athena', 'redshift'],
      adds: ['quick'],
      flows: [
        { label: 'Đường tới dashboard', path: ['producer', 'kds', 'firehose', 'lake', 'athena', 'quick'], ok: true, note: 'Toàn chuỗi serverless.' },
      ],
    },
    {
      id: 'dms',
      title: '7. AWS DMS: chuyển database',
      body: `
## Làm gì
DMS chạy replication (instance hoặc **serverless**) đọc nguồn, ghi đích. Nguồn vẫn hoạt động trong khi chuyển.

| Kiểu task | Ý nghĩa |
|---|---|
| Full load | Chép toàn bộ một lần |
| Full load + CDC | Chép rồi bám thay đổi để cutover ngắn |
| CDC only | Chỉ đồng bộ thay đổi |

**CDC** (change data capture) đọc log giao dịch của nguồn.

Đích không chỉ là database: còn S3, Redshift, DynamoDB, Kinesis, OpenSearch.

## Cùng engine hay khác engine
| | Homogeneous | Heterogeneous |
|---|---|---|
| Ví dụ | MySQL → Aurora MySQL | Oracle → Aurora PostgreSQL |
| Schema, stored procedure | Giữ được | Phải **chuyển đổi** |
| Công cụ | Công cụ gốc hoặc DMS | **DMS Schema Conversion** hoặc AWS SCT, rồi DMS |

DMS chủ yếu chuyển **dữ liệu**; view, trigger, procedure khác engine phải qua bước schema conversion và có thể phải sửa tay.

## Độ sẵn sàng
Bật **Multi-AZ** cho replication instance khi CDC chạy dài ngày.

## Ví dụ kế hoạch
1. Đánh giá và chuyển schema.
2. Full load vào đích.
3. CDC bám theo cho tới khi trễ gần 0.
4. Dừng ghi ở nguồn vài phút, đổi connection string.
5. Giữ nguồn để rollback.

2 TB qua đường 1 Gbps chạy hết công suất: 16.000 giây ≈ 4,5 giờ cho full load; CDC bù phần phát sinh.

## Kết nối mạng
Replication instance nằm trong VPC, phải tới được cả nguồn lẫn đích: nguồn on-premises đi qua Site-to-Site VPN hoặc Direct Connect. Bật SSL cho endpoint. Đối chiếu dữ liệu bằng tính năng **data validation** trước khi cutover, và chọn instance đủ lớn để độ trễ CDC không tăng dần.

## Mẹo đề thi
- "Downtime tối thiểu khi chuyển database" → DMS full load + CDC.
- "Oracle sang Aurora PostgreSQL" → schema conversion **và** DMS.
- "Đồng bộ liên tục database on-prem vào data lake" → DMS đích S3.

## Bẫy thường gặp
- Chỉ dùng DMS cho chuyển khác engine và quên schema.
- Chọn DMS để chuyển cả máy chủ: đó là việc của MGN.
`,
      focus: ['src-db', 'dms', 'aurora'],
      adds: ['src-db', 'dms', 'aurora'],
      flows: [
        { label: 'Full load + CDC', path: ['src-db', 'dms', 'aurora'], ok: true, note: 'Ứng dụng vẫn ghi vào nguồn trong lúc chép.' },
        { label: 'DMS đổ vào data lake', path: ['src-db', 'dms', 'lake'], ok: true, note: 'S3 làm đích cho phân tích.' },
      ],
    },
    {
      id: 'migration-strategy',
      title: '8. Chiến lược migration và chuyển server',
      body: `
## 7 R
| Chiến lược | Nghĩa |
|---|---|
| Retire | Bỏ |
| Retain | Giữ lại tại chỗ |
| Rehost | "Lift and shift" sang EC2 |
| Relocate | Dời nguyên nền tảng (ví dụ VMware) |
| Repurchase | Đổi sang SaaS |
| Replatform | Chỉnh nhỏ (database sang RDS) |
| Refactor | Viết lại theo cloud-native |

## AWS Transform MGN
Tên hiện hành của Application Migration Service. Cài **replication agent** lên server nguồn (vật lý, ảo hoặc cloud khác), replicate **block-level liên tục** vào staging subnet, chuyển đổi để boot trên EC2.

| Bước | |
|---|---|
| Initial sync | Chép toàn bộ ổ |
| Test instance | Thử mà không ảnh hưởng nguồn |
| Cutover | Downtime thường chỉ vài phút |
| Finalize | Dừng replicate, dọn tài nguyên |

Nhóm server theo application và **wave**. Đây là lựa chọn chính cho rehost. (Chế độ agentless sẽ ngừng ngày 15/12/2027.)

## Khảo sát và lập kế hoạch
**AWS Migration Hub** và **Application Discovery Service** đã ngừng nhận khách mới và dừng hẳn ngày 31/3/2027; AWS khuyên dùng **AWS Transform**. Đề thi cũ vẫn có thể nhắc: Discovery để thu thập server và phụ thuộc, Migration Hub để theo dõi tiến độ.

## Ví dụ xếp loại
| Ứng dụng | Chọn |
|---|---|
| App cũ, data center hết hạn hợp đồng sau 3 tháng | Rehost bằng MGN |
| Web app + SQL Server, muốn bớt quản trị DB | Replatform sang RDS |
| Hệ CRM tự viết, có SaaS thay thế | Repurchase |
| Server không ai dùng | Retire |

## Mạng cho replication
Agent gửi dữ liệu nén và mã hoá tới replication server trong staging subnet; có thể đi qua internet, hoặc qua VPN hay Direct Connect bằng private IP. Staging dùng tài nguyên nhỏ, rẻ cho tới khi launch test hoặc cutover instance đúng cỡ.

## Mẹo đề thi
- "Lift and shift, ít downtime, không sửa app" → MGN.
- "Chuyển VM giữ nguyên OS" → rehost, không phải DMS hay DataSync.

## Bẫy thường gặp
- Chọn refactor khi đề yêu cầu nhanh.
- Tạo AMI chụp tay rồi copy: dữ liệu lệch trong lúc chuyển.
`,
      focus: ['onprem', 'mgn', 'ec2-new'],
      adds: ['onprem', 'mgn', 'ec2-new'],
      flows: [
        { label: 'Replicate rồi cutover', path: ['onprem', 'mgn', 'ec2-new'], ok: true, note: 'Nguồn chạy tiếp tới lúc cutover.' },
        { label: 'App mới nối database mới', path: ['ec2-new', 'aurora'], ok: true, note: 'Rehost server, replatform database.' },
      ],
    },
    {
      id: 'data-transfer',
      title: '9. Chuyển file và dữ liệu lớn',
      body: `
## AWS DataSync
Chuyển dữ liệu **online** giữa NFS, SMB, HDFS, object storage, cloud khác và S3, EFS, FSx. Cần **agent** khi nguồn ở on-premises. Tự mã hoá, kiểm toàn vẹn, chỉ chép phần thay đổi, lên lịch và giới hạn băng thông; một task dùng được tới 10 Gbps. Phí theo GB (khoảng 0,0125 USD/GB ở basic mode).

## Chọn công cụ
| Nhu cầu | Dịch vụ |
|---|---|
| Chép/đồng bộ hàng loạt file | DataSync |
| App on-prem tiếp tục dùng file/volume/tape, dữ liệu nằm ở AWS | Storage Gateway |
| Đối tác gửi qua SFTP | Transfer Family |
| Database | DMS |
| Cả máy chủ | Transform MGN |

## Chuyển offline
**AWS Snow Family** (gồm Snowball Edge) **không còn nhận khách hàng mới**. Đề thi cũ vẫn dùng Snowball cho "hàng chục TB mà băng thông yếu"; ngoài đời khách mới dùng DataSync (có thể thuê Direct Connect hosted), **AWS Data Transfer Terminal** (mang ổ tới địa điểm của AWS để upload) hoặc giải pháp của đối tác.

## Tính thời gian qua mạng
Thời gian ≈ dung lượng (bit) / băng thông thực dùng.

| 100 TB qua | Ở 80% công suất |
|---|---|
| 100 Mbps | khoảng 115 ngày |
| 1 Gbps | khoảng 11,5 ngày |
| 10 Gbps | khoảng 28 giờ |

## Ví dụ
NAS 20 TB, đường 1 Gbps, phải chuyển xong trong 1 tuần và đồng bộ thay đổi: DataSync chạy đợt đầu (khoảng 2,3 ngày) rồi chạy tăng dần tới lúc cutover.

## Sau khi chuyển
- Vẫn cần truy cập file từ on-prem → **S3 File Gateway** hoặc FSx.
- Lưu trữ dài hạn → ghi thẳng class Glacier.

## Storage Gateway nhắc nhanh
S3 File Gateway (NFS/SMB, object nằm ở S3), Volume Gateway (iSCSI block, snapshot lên AWS), Tape Gateway (thay băng từ cho phần mềm backup). Chi tiết ở chặng storage.

## Mẹo đề thi
- "Đồng bộ định kỳ NFS sang EFS/S3" → DataSync.
- "Truy cập liên tục, cache cục bộ" → Storage Gateway.
- Luôn tính thời gian truyền trước khi chọn đường mạng.

## Bẫy thường gặp
- Nhầm DataSync (di chuyển) với Storage Gateway (dùng lâu dài).
- Đặt Direct Connect mới cho việc cần xong trong vài ngày.
`,
      focus: ['files', 'datasync', 'lake'],
      adds: ['files', 'datasync'],
      flows: [
        { label: 'NAS → DataSync → S3', path: ['files', 'datasync', 'lake'], ok: true, note: 'Đợt đầu chép hết, đợt sau chỉ chép thay đổi.' },
      ],
    },
    {
      id: 'ai-vision-text',
      title: '10. AI cho ảnh, tài liệu và văn bản',
      body: `
## Cách đề hỏi
Các dịch vụ này là **model dựng sẵn, gọi qua API**: không cần dữ liệu huấn luyện, không quản server. Đề thường có "least operational overhead" và "không có chuyên gia ML" → chọn dịch vụ AI chuyên dụng, không tự train. Việc của bạn là nhận đúng **đầu vào** và **đầu ra**.

| Đầu vào | Cần gì | Dịch vụ |
|---|---|---|
| Ảnh, video | Vật thể, khuôn mặt, nội dung không phù hợp | **Rekognition** |
| Bản scan, PDF | Chữ, form, bảng | **Textract** |
| Văn bản | Ý nghĩa: cảm xúc, thực thể, PII | **Comprehend** |

## Amazon Rekognition
Nhận diện vật thể, cảnh, chữ trong ảnh; phát hiện nội dung không an toàn; so khớp khuôn mặt; **Face Liveness** (người thật trước camera); phát hiện đồ bảo hộ. Cần nhận logo hay sản phẩm riêng → **Custom Labels**. Ảnh thường nằm ở S3, Lambda gọi API khi có file mới.

Phân tích video đang phát (Streaming Video) và phân tích ảnh hàng loạt (Bulk Image Analysis) đã đóng với khách mới từ 30/4/2026; các tính năng ảnh còn lại vẫn dùng bình thường.

## Amazon Textract
Lấy chữ in, **chữ viết tay**, cặp khoá-giá trị của form, **bảng**; có API riêng cho hoá đơn, giấy tờ tuỳ thân và hồ sơ vay. **Queries** cho phép hỏi thẳng "Mã hợp đồng là gì?". Tài liệu một trang gọi **đồng bộ**; nhiều trang gọi **bất đồng bộ**. Textract Insights (generative AI, hiện ở N. Virginia và Oregon) tách tài liệu gộp và trích trường theo schema.

## Amazon Comprehend
NLP trên văn bản: thực thể, cụm từ khoá, ngôn ngữ chính, **sentiment**, **PII**. Cần nhóm tài liệu theo loại riêng của công ty → custom classification; nhận ra mã sản phẩm riêng → custom entity recognition. Chạy real-time hoặc job bất đồng bộ trên S3. Topic modeling và event detection không còn nhận khách mới.

## Ví dụ ghép
Đơn khiếu nại scan được tải lên S3 → Lambda → Textract lấy chữ → Comprehend xác định cảm xúc và che PII → ghi kết quả để Athena truy vấn. 10.000 đơn/ngày vẫn không cần server nào.

## Mẹo đề thi
- "Trích bảng và form từ hồ sơ scan" → Textract.
- "Khách hàng đang vui hay giận qua review" → Comprehend.
- "Tự chặn ảnh phản cảm người dùng tải lên" → Rekognition.

## Bẫy thường gặp
- Chọn Rekognition để đọc form nhiều trang: nó đọc được chữ trong ảnh nhưng không hiểu cấu trúc form, bảng.
- Đưa ảnh scan thẳng vào Comprehend thay vì lấy chữ trước khi bài toán cần cấu trúc form.
- Dựng model riêng trên SageMaker AI khi đã có dịch vụ dựng sẵn.
`,
      focus: ['ai-fn', 'textract', 'comprehend', 'rekognition'],
      adds: ['ai-fn', 'textract', 'comprehend', 'rekognition'],
      flows: [
        { label: 'Đọc hồ sơ scan', path: ['lake', 'ai-fn', 'textract'], ok: true, note: 'S3 event gọi Lambda, Lambda gọi Textract.' },
        { label: 'Phân tích cảm xúc', path: ['textract', 'comprehend'], ok: true, note: 'Chữ đã trích được đưa sang Comprehend.' },
        { label: 'Duyệt ảnh tải lên', path: ['lake', 'ai-fn', 'rekognition'], ok: true, note: 'Ảnh không phù hợp bị đánh dấu trước khi công khai.' },
      ],
    },
    {
      id: 'ai-speech-ml',
      title: '11. Giọng nói, chatbot, SageMaker AI',
      body: `
## Bốn dịch vụ ngôn ngữ
| Dịch vụ | Vào → ra | Đề chọn khi |
|---|---|---|
| **Transcribe** | Âm thanh → chữ | Phụ đề, biên bản cuộc gọi |
| **Polly** | Chữ → giọng nói | Đọc bài báo, thông báo thoại |
| **Translate** | Chữ → chữ ngôn ngữ khác | Nội dung đa ngôn ngữ |
| **Lex** | Câu nói/gõ → ý định và hành động | Chatbot, tổng đài tự động |

- **Transcribe**: batch từ file trên S3 hoặc streaming; tách người nói, từ vựng tuỳ chỉnh, **che PII**. Che PII không đảm bảo sót 0%, cần rà lại.
- **Polly**: giọng standard, neural, long-form, generative; **SSML** chỉnh ngắt nghỉ, **lexicon** chỉnh cách phát âm tên riêng, viết tắt.
- **Translate**: dịch ngay hoặc dịch tài liệu trên S3; **custom terminology** giữ đúng tên thương hiệu.
- **Lex**: khai báo **intent**, câu mẫu và **slot** (thông tin cần hỏi); Lambda thực hiện nghiệp vụ; gắn được với Amazon Connect.

## Ghép chuỗi
Ghi âm tổng đài → Transcribe → Comprehend (cảm xúc). Nói tiếng Anh ra tiếng Tây Ban Nha → Transcribe → Translate → Polly.

## Amazon SageMaker AI
Nền tảng để **tự build, train, deploy model** khi dịch vụ dựng sẵn không đáp ứng (dự báo churn từ dữ liệu riêng). Trước đây tên Amazon SageMaker.

| Kiểu inference | Dùng khi | Giới hạn chính |
|---|---|---|
| Real-time | Trễ thấp, tải đều | 25 MB, 60 giây |
| Serverless | Tải ngắt quãng, khó đoán | 4 MB, 60 giây |
| Asynchronous | Payload lớn, xếp hàng, scale về 0 | 1 GB, 1 giờ |
| Batch Transform | Cả tập dữ liệu, không cần endpoint | Hàng GB, nhiều ngày |

## AWS Device Farm
Không phải ML nhưng nằm trong phạm vi đề: kiểm thử app Android, iOS và web trên **điện thoại, máy tính bảng thật** do AWS giữ; chạy test tự động song song hoặc điều khiển từ xa để tái hiện lỗi. Chỉ có ở Region us-west-2.

## Mẹo đề thi
- "Chatbot hiểu câu tự nhiên" → Lex.
- "Model riêng, request 500 MB, vài phút mỗi lần" → SageMaker AI asynchronous inference.
- "Test app trên nhiều thiết bị thật" → Device Farm.

## Bẫy thường gặp
- Đảo Transcribe (nghe) với Polly (nói).
- Giữ real-time endpoint chạy 24/7 cho tải vài lần mỗi ngày.
`,
      focus: ['transcribe', 'translate', 'polly', 'lex', 'sagemaker'],
      adds: ['transcribe', 'translate', 'polly', 'lex', 'sagemaker'],
      flows: [
        { label: 'Dịch thành giọng nói', path: ['transcribe', 'translate', 'polly'], ok: true, note: 'Ba dịch vụ nối tiếp nhau.' },
        { label: 'Bot gọi nghiệp vụ', path: ['lex', 'ai-fn'], ok: true, note: 'Lambda thực hiện intent đã nhận ra.' },
        { label: 'Train từ data lake', path: ['lake', 'sagemaker'], ok: true, note: 'Dữ liệu huấn luyện nằm ở S3.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'firehose-vs-consumer',
      title: 'Consumer dừng giữa chừng',
      question: 'Ứng dụng xử lý stream dừng 10 giờ. Dữ liệu còn không?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'Đọc và ghi S3', path: ['producer', 'kds', 'firehose', 'lake'], ok: true, note: 'Consumer theo kịp.' }],
          explanation: 'Stream vừa là đường truyền vừa là bộ lưu tạm.',
        },
        {
          label: 'Consumer dừng 10 giờ',
          failed: ['firehose'],
          flows: [
            { label: 'Vẫn nhận dữ liệu', path: ['producer', 'kds'], ok: true, note: 'Record nằm trong shard theo retention.' },
            { label: 'Chưa tới S3', path: ['kds', 'firehose'], ok: false, note: 'Không ai đọc.' },
          ],
          explanation: 'Retention mặc định 24 giờ nên đọc bù được. Nếu dừng quá retention thì phần cũ nhất mất; tăng retention khi cần thời gian khắc phục dài.',
        },
      ],
    },
    {
      id: 'column-permission',
      title: 'Cột nhạy cảm trong data lake',
      question: 'Analyst được query bảng khách hàng nhưng không được thấy số CMND. Làm thế nào?',
      steps: [
        {
          label: 'Chỉ dùng quyền S3',
          failed: ['lf'],
          flows: [{ label: 'Đọc trọn file', path: ['athena', 'lake'], ok: true, note: 'Ai đọc được object là thấy mọi cột.' }],
          explanation: 'IAM và bucket policy phân quyền tới object, không tới cột.',
        },
        {
          label: 'Bật Lake Formation',
          failed: [],
          flows: [
            { label: 'Cột được cấp', path: ['athena', 'lf', 'lake'], ok: true, note: 'Chỉ trả cột cho phép.' },
            { label: 'Cột CMND', path: ['athena', 'lf'], ok: false, note: 'Bị loại theo data filter.' },
          ],
          explanation: 'Phân quyền tập trung theo cột và hàng, áp dụng chung cho các engine đã tích hợp.',
        },
      ],
    },
    {
      id: 'db-cutover',
      title: 'Cutover database',
      question: 'Chuyển Oracle sang Aurora mà chỉ được dừng vài phút.',
      steps: [
        {
          label: 'Full load + CDC đang chạy',
          failed: [],
          flows: [{ label: 'Đồng bộ liên tục', path: ['src-db', 'dms', 'aurora'], ok: true, note: 'App vẫn ghi vào Oracle.' }],
          explanation: 'Schema đã được chuyển đổi trước bằng schema conversion.',
        },
        {
          label: 'Replication bị đứt',
          failed: ['dms'],
          flows: [{ label: 'Đích bị cũ dần', path: ['src-db', 'dms'], ok: false, note: 'Thay đổi chưa sang Aurora.' }],
          explanation: 'Không cutover khi trễ chưa về 0. Dùng Multi-AZ cho replication instance và theo dõi độ trễ CDC.',
        },
        {
          label: 'Cutover',
          failed: ['src-db'],
          flows: [{ label: 'App dùng đích mới', path: ['ec2-new', 'aurora'], ok: true, note: 'Đổi connection string sau khi trễ bằng 0.' }],
          explanation: 'Giữ nguồn chỉ đọc một thời gian để còn đường lui.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'ana-q01',
      domain: 3,
      stem: 'Ứng dụng cần thu clickstream, cho ba hệ thống đọc cùng dữ liệu độc lập và đọc lại 3 ngày trước.',
      options: [
        'Amazon SQS standard queue với retention tăng lên mức tối đa 14 ngày',
        'Amazon Kinesis Data Streams với retention tăng lên 7 ngày',
        'Amazon Data Firehose ghi trực tiếp vào một bucket S3',
        'Amazon SNS topic đẩy tới ba endpoint HTTP tiêu thụ',
      ],
      answer: [1],
      why: [
        'Message bị xoá sau khi một consumer xử lý.',
        'Giữ record, nhiều consumer đọc độc lập và replay được.',
        'Không cho consumer đọc lại theo dòng.',
        'Không lưu để đọc lại.',
      ],
    },
    {
      id: 'ana-q02',
      domain: 4,
      stem: 'Cần đưa log streaming vào S3 dạng Parquet, ít vận hành nhất, chấp nhận trễ vài phút.',
      options: [
        'EC2 chạy consumer tự viết rồi ghi Parquet vào S3',
        'Amazon MSK cùng một cụm Kafka Connect tự quản',
        'Kinesis Data Streams cùng Lambda tự gom record và đóng gói thành Parquet',
        'Amazon Data Firehose bật chuyển định dạng sang Parquet',
      ],
      answer: [3],
      why: [
        'Phải vận hành server và code.',
        'Nhiều thành phần phải quản.',
        'Phải viết logic gom file và chuyển định dạng.',
        'Managed hoàn toàn, có sẵn buffer và format conversion.',
      ],
    },
    {
      id: 'ana-q03',
      domain: 4,
      stem: 'Query Athena trên log CSV nhiều TB quá đắt. Đa số query lọc theo ngày và lấy vài cột. Làm gì?',
      options: [
        'Đổi sang Parquet có nén và partition dữ liệu theo ngày',
        'Chuyển dữ liệu sang S3 Glacier Deep Archive cho rẻ',
        'Bật S3 Transfer Acceleration cho bucket chứa log',
        'Tăng số query chạy song song trong cùng workgroup',
      ],
      answer: [0],
      why: [
        'Giảm mạnh số byte quét, giá Athena tính theo đó.',
        'Không query trực tiếp được.',
        'Không ảnh hưởng dữ liệu quét.',
        'Không giảm byte quét.',
      ],
    },
    {
      id: 'ana-q04',
      domain: 1,
      stem: 'Nhiều team query chung data lake; mỗi team chỉ thấy một số cột và hàng. Quản trị tập trung.',
      options: [
        'Viết bucket policy riêng cho từng team, giới hạn theo từng prefix của bảng',
        'Sao chép dữ liệu thành một bucket riêng cho mỗi team',
        'Dùng AWS Lake Formation với quyền cột và data filter',
        'Mã hoá mỗi cột bằng một KMS key riêng cho mỗi team',
      ],
      answer: [2],
      why: [
        'Không phân được theo cột/hàng.',
        'Nhân bản dữ liệu, khó đồng bộ.',
        'Phân quyền tới cột, hàng, ô tại một nơi.',
        'Phức tạp và không lọc hàng.',
      ],
    },
    {
      id: 'ana-q05',
      domain: 3,
      stem: 'Hàng trăm người dùng chạy báo cáo join phức tạp nhiều lần mỗi giờ trên dữ liệu bán hàng nhiều năm.',
      options: [
        'Amazon RDS for MySQL với thêm nhiều read replica',
        'Amazon Redshift, đọc thêm dữ liệu lạnh qua Spectrum',
        'Amazon DynamoDB với nhiều global secondary index',
        'Amazon OpenSearch Service chứa toàn bộ dữ liệu gốc',
      ],
      answer: [1],
      why: [
        'Kho theo hàng, không hợp OLAP quy mô lớn.',
        'Warehouse theo cột, MPP, hợp truy vấn phức tạp lặp lại.',
        'Không join.',
        'Dành cho tìm kiếm và log.',
      ],
    },
    {
      id: 'ana-q06',
      domain: 4,
      stem: 'Job Spark chạy 3 giờ mỗi đêm trên EMR, dữ liệu ở S3, chịu được mất một phần worker. Cách rẻ và an toàn?',
      options: [
        'Cluster chạy 24/7 toàn bộ bằng On-Demand Instance',
        'Cluster tạm với primary, core và task đều là Spot',
        'Cluster tạm, primary và core On-Demand, task là Spot',
        'Cluster 24/7 mua Reserved Instance thời hạn 3 năm',
      ],
      answer: [2],
      why: [
        'Trả tiền 21 giờ nhàn rỗi.',
        'Mất primary làm hỏng cả cluster.',
        'Phần giữ trạng thái ổn định, phần tính toán rẻ, tắt sau job.',
        'Cam kết dài cho tải chỉ 3 giờ mỗi ngày.',
      ],
    },
    {
      id: 'ana-q07',
      domain: 3,
      stem: 'Chuyển Oracle 5 TB sang Aurora PostgreSQL với downtime tối thiểu.',
      options: [
        'Export ra file, upload lên S3 rồi import vào Aurora một lần',
        'Dùng AWS Transform MGN replicate nguyên máy chủ Oracle',
        'Dùng AWS DataSync chép các data file của Oracle lên Amazon EFS rồi mở bằng Aurora',
        'Chuyển schema trước, rồi DMS full load kèm CDC tới cutover',
      ],
      answer: [3],
      why: [
        'Downtime bằng cả thời gian export và import.',
        'Kết quả vẫn là Oracle, không đổi engine.',
        'Data file Oracle không dùng được cho PostgreSQL.',
        'Đúng quy trình heterogeneous với downtime ngắn.',
      ],
    },
    {
      id: 'ana-q08',
      domain: 2,
      stem: 'Cần rehost 80 máy chủ vật lý và ảo lên EC2 trong vài tháng, downtime cutover chỉ vài phút.',
      options: [
        'Dùng AWS Transform MGN với agent replicate block-level',
        'Viết lại toàn bộ ứng dụng thành các hàm Lambda trước khi chuyển lên AWS',
        'Dùng AWS DMS tạo task cho từng máy chủ nguồn một',
        'Tắt từng máy, chép ổ đĩa lên S3 rồi tạo AMI thủ công',
      ],
      answer: [0],
      why: [
        'Công cụ rehost chuẩn: replicate liên tục, test rồi cutover.',
        'Refactor, không kịp tiến độ.',
        'DMS chuyển database, không chuyển máy chủ.',
        'Downtime dài và thủ công.',
      ],
    },
    {
      id: 'ana-q09',
      domain: 3,
      stem: 'Đồng bộ hằng đêm 10 TB NFS share on-premises vào Amazon EFS, tự kiểm toàn vẹn và chỉ chép phần đổi.',
      options: [
        'AWS Storage Gateway kiểu Volume Gateway cho NFS share',
        'AWS DataSync với agent và một task chạy theo lịch',
        'Cron job chạy lệnh cp qua một kết nối VPN tự dựng',
        'AWS Transfer Family endpoint SFTP cho file server',
      ],
      answer: [1],
      why: [
        'Cung cấp block volume, không đồng bộ NFS vào EFS.',
        'Đúng việc: tăng dần, kiểm toàn vẹn, lên lịch.',
        'Tự làm mọi thứ, chậm và dễ lỗi.',
        'Dành cho giao thức truyền file từ đối tác.',
      ],
    },
    {
      id: 'ana-q10',
      domain: 3,
      stem: 'Công ty đang chạy Apache Kafka tự quản, muốn lên AWS với ít sửa đổi producer và consumer.',
      options: [
        'Amazon SQS FIFO queue với MessageGroupId theo topic',
        'Amazon Kinesis Data Streams sau khi viết lại client',
        'Amazon MSK giữ nguyên Kafka API cho các ứng dụng',
        'Amazon EventBridge custom bus thay cho mỗi topic',
      ],
      answer: [2],
      why: [
        'Phải viết lại.',
        'Phải đổi SDK.',
        'Kafka managed, client giữ nguyên.',
        'Phải viết lại.',
      ],
    },
    {
      id: 'ana-q11',
      domain: 3,
      stem: 'Stream provisioned bị throttle dù tổng lưu lượng thấp hơn tổng capacity; partition key là mã quốc gia, 90% từ một nước.',
      options: [
        'Tăng retention của stream để hấp thụ lưu lượng dư',
        'Đổi partition key sang giá trị phân tán như mã phiên',
        'Thêm enhanced fan-out consumer để giảm throttle ghi',
        'Giảm số shard để dữ liệu được phân phối đồng đều',
      ],
      answer: [1],
      why: [
        'Retention không thêm throughput ghi.',
        'Trải đều ra các shard, hết hot shard.',
        'Fan-out liên quan đến đọc.',
        'Làm tệ hơn.',
      ],
    },
    {
      id: 'ana-q12',
      domain: 4,
      stem: 'Phân tích viên thỉnh thoảng cần SQL trên VPC Flow Logs trong S3. Không muốn duy trì hạ tầng.',
      options: [
        'Nạp log vào Redshift provisioned cluster chạy liên tục',
        'Dựng EMR cluster thường trực để chạy Hive query',
        'Đưa toàn bộ log vào RDS PostgreSQL bằng Lambda',
        'Dùng Amazon Athena truy vấn trực tiếp log trong S3',
      ],
      answer: [3],
      why: [
        'Trả tiền liên tục cho nhu cầu thỉnh thoảng.',
        'Vận hành và chi phí cluster.',
        'Nạp tốn công, database không hợp log lớn.',
        'Serverless, trả theo dữ liệu quét.',
      ],
    },
    {
      id: 'ana-q13',
      domain: 3,
      stem: 'Chọn HAI phát biểu đúng về AWS Glue.',
      options: [
        'Crawler suy ra schema và ghi metadata vào Data Catalog',
        'Data Catalog lưu bản sao toàn bộ dữ liệu trong bucket',
        'ETL job chạy trên Spark serverless, không quản cluster',
        'Muốn chạy job phải tự tạo và vá một nhóm EC2 instance',
        'Glue chỉ đọc được nguồn là file CSV nằm trong Amazon S3',
      ],
      answer: [0, 2],
      why: [
        'Đúng vai trò của crawler.',
        'Catalog chỉ chứa metadata.',
        'Glue là serverless.',
        'Không cần quản máy.',
        'Glue kết nối nhiều loại nguồn, gồm database.',
      ],
    },
    {
      id: 'ana-q14',
      domain: 3,
      stem: 'Ngân hàng cần trích các trường và bảng từ hồ sơ vay scan nhiều trang, không có đội ML.',
      options: [
        'Amazon Textract với các thao tác bất đồng bộ',
        'Amazon Rekognition nhận diện chữ trên từng trang',
        'Amazon Comprehend đọc trực tiếp và dựng lại bảng',
        'Model OCR tự train trên Amazon SageMaker AI',
      ],
      answer: [0],
      why: [
        'Hiểu form và bảng, tài liệu nhiều trang dùng API bất đồng bộ.',
        'Chỉ phát hiện chữ, không dựng quan hệ form và bảng.',
        'Dành cho phân tích ngôn ngữ, không phải dựng lại cấu trúc bảng.',
        'Tốn công xây và vận hành khi đã có dịch vụ dựng sẵn.',
      ],
    },
    {
      id: 'ana-q15',
      domain: 1,
      stem: 'Mạng xã hội muốn tự động đánh dấu ảnh phản cảm do người dùng tải lên S3, ít vận hành.',
      options: [
        'Amazon Macie quét bucket để tìm ảnh không phù hợp',
        'Amazon Textract phân tích từng ảnh khi được tải lên',
        'Cụm EC2 GPU chạy model kiểm duyệt tự huấn luyện',
        'Lambda nhận S3 event rồi gọi Amazon Rekognition',
      ],
      answer: [3],
      why: [
        'Macie tìm dữ liệu nhạy cảm trong S3, không kiểm duyệt hình ảnh.',
        'Textract đọc chữ trong tài liệu.',
        'Phải quản server và model.',
        'Có sẵn content moderation, chạy theo sự kiện.',
      ],
    },
    {
      id: 'ana-q16',
      domain: 3,
      stem: 'Công ty cần biết review sản phẩm dạng văn bản đang tích cực hay tiêu cực, bằng một API có sẵn.',
      options: [
        'Amazon Lex với một intent cho mỗi loại cảm xúc',
        'Amazon Comprehend với tính năng phân tích sentiment',
        'Amazon Athena đếm số từ khen và chê trong review',
        'Amazon Polly đọc review rồi gắn nhãn theo giọng',
      ],
      answer: [1],
      why: [
        'Lex dùng để hội thoại, không phân tích kho văn bản.',
        'Trả về positive, negative, neutral hoặc mixed.',
        'Đếm từ khoá không hiểu ngữ cảnh và phải tự duy trì.',
        'Polly chỉ chuyển chữ thành tiếng.',
      ],
    },
    {
      id: 'ana-q17',
      domain: 2,
      stem: 'Chọn HAI dịch vụ để chấm cảm xúc khách hàng từ file ghi âm tổng đài lưu trong S3.',
      options: [
        'Amazon Polly để chuyển ghi âm thành văn bản',
        'Amazon Transcribe để chuyển ghi âm thành văn bản',
        'Amazon Textract để đọc nội dung các file âm thanh',
        'Amazon Comprehend để phân tích cảm xúc của văn bản',
        'Amazon Translate để phát hiện thái độ người nói',
      ],
      answer: [1, 3],
      why: [
        'Polly đi chiều ngược lại: chữ thành tiếng.',
        'Speech-to-text cho file trên S3.',
        'Textract làm việc với ảnh và bản scan.',
        'Phân tích sentiment trên bản chép lời.',
        'Translate chỉ dịch ngôn ngữ.',
      ],
    },
    {
      id: 'ana-q18',
      domain: 2,
      stem: 'Hãng bay muốn bot nhận cả chat và thoại, hỏi ngày bay còn thiếu rồi gọi hệ thống đặt vé.',
      options: [
        'Amazon Polly cùng một bảng câu trả lời soạn sẵn',
        'Amazon Comprehend trích ngày rồi EC2 điều khiển hội thoại',
        'Amazon Lex với intent, slot và Lambda thực hiện',
        'Amazon Transcribe ghi lại rồi nhân viên xử lý thủ công',
      ],
      answer: [2],
      why: [
        'Polly không hiểu người dùng nói gì.',
        'Phải tự viết quản lý hội thoại.',
        'Lex hỏi đủ slot, hiểu cả chữ lẫn giọng, Lambda đặt vé.',
        'Không tự động.',
      ],
    },
    {
      id: 'ana-q19',
      domain: 3,
      stem: 'App đọc tin tức bằng giọng nói đang phát âm sai tên viết tắt của công ty. Sửa thế nào?',
      options: [
        'Tải pronunciation lexicon lên Amazon Polly và áp khi tổng hợp',
        'Tạo custom terminology trong Amazon Translate cho tên đó',
        'Thêm custom vocabulary cho Amazon Transcribe',
        'Chuyển sang một Region khác có nhiều giọng hơn',
      ],
      answer: [0],
      why: [
        'Lexicon quy định cách đọc từ, từ viết tắt.',
        'Dùng cho bản dịch, không đổi cách phát âm.',
        'Giúp nhận dạng giọng nói, không phải phát âm.',
        'Không sửa cách đọc từ cụ thể.',
      ],
    },
    {
      id: 'ana-q20',
      domain: 4,
      stem: 'Model riêng nhận file 600 MB, xử lý khoảng 10 phút, mỗi ngày vài request. Cách triển khai tiết kiệm?',
      options: [
        'SageMaker AI real-time endpoint chạy liên tục',
        'SageMaker AI serverless inference cho tải thưa',
        'Lambda nhận thẳng file trong payload của một lần gọi',
        'SageMaker AI asynchronous inference, scale về 0',
      ],
      answer: [3],
      why: [
        'Giới hạn payload 25 MB và tốn tiền lúc rảnh.',
        'Chỉ nhận tối đa 4 MB và 60 giây.',
        'Payload Lambda tối đa 6 MB khi gọi đồng bộ, 1 MB khi bất đồng bộ.',
        'Nhận tới 1 GB, xử lý tới 1 giờ, không trả tiền khi không có việc.',
      ],
    },
    {
      id: 'ana-q21',
      domain: 3,
      stem: 'Đội phân tích muốn đăng ký dữ liệu thị trường của nhà cung cấp bên thứ ba và nạp vào S3, không tự xây kênh giao nhận.',
      options: [
        'AWS DataSync với agent đặt tại nhà cung cấp dữ liệu',
        'AWS Data Exchange đăng ký data set của nhà cung cấp',
        'AWS Data Pipeline kéo dữ liệu về theo lịch mỗi ngày',
        'Amazon AppFlow nối tới máy chủ của nhà cung cấp',
      ],
      answer: [1],
      why: [
        'DataSync chuyển dữ liệu của bạn giữa các kho lưu trữ.',
        'Đúng mục đích (lưu ý dịch vụ ngừng nhận subscriber mới sau 15/1/2027).',
        'Không có cơ chế đăng ký dữ liệu và đã đóng với khách mới.',
        'AppFlow dành cho ứng dụng SaaS được hỗ trợ.',
      ],
    },
    {
      id: 'ana-q22',
      domain: 2,
      stem: 'Hàng nghìn camera an ninh cần đẩy video lên AWS, lưu 7 ngày và xem lại theo thời điểm.',
      options: [
        'Kinesis Data Streams nhận từng khung hình dạng record',
        'Amazon Data Firehose gom video rồi ghi vào S3',
        'Kinesis Video Streams với retention 7 ngày',
        'Amazon SQS chứa các đoạn video cho consumer đọc',
      ],
      answer: [2],
      why: [
        'Không có lập chỉ mục media hay phát lại.',
        'Firehose không phục vụ phát lại video.',
        'Dành cho media, lưu theo retention và phát lại bằng HLS.',
        'Message nhỏ, bị xoá sau khi xử lý.',
      ],
    },
    {
      id: 'ana-q23',
      domain: 2,
      stem: 'Trước khi phát hành, app mobile phải chạy test tự động trên nhiều mẫu điện thoại Android và iOS thật.',
      options: [
        'AWS Device Farm chạy bộ test song song trên thiết bị',
        'AWS Amplify Hosting tạo preview cho từng nhánh mã',
        'EC2 chạy các emulator do đội tự cài đặt và vá',
        'AWS X-Ray theo dõi request từ ứng dụng mobile',
      ],
      answer: [0],
      why: [
        'Thiết bị thật do AWS quản lý, có báo cáo kết quả.',
        'Phục vụ build và host web.',
        'Không phải thiết bị thật và phải tự vận hành.',
        'Dùng để trace, không chạy test.',
      ],
    },
  ],
};
