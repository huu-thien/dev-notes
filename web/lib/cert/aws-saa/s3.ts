// Chặng Amazon S3 của SAA-C03. Số liệu tra từ docs.aws.amazon.com và trang giá / price list AWS ngày 2026-12-23.
// Giá là ví dụ công bố cho US East (N. Virginia), thay đổi theo Region và thời gian.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 's3',
  title: 'Object storage: Amazon S3',
  summary: 'Từ một bucket duy nhất, thêm dần storage class, lifecycle, versioning, replication, Object Lock, mã hoá, kiểm soát truy cập và tối ưu hiệu năng.',
  nodes: [
    { id: 'region-a', kind: 'region', label: 'Region A', at: [-1.5, 0.5], size: [11, 13], info: 'Bucket được tạo trong **một** Region; dữ liệu không tự rời Region nếu bạn không cấu hình.' },
    { id: 'vpc', kind: 'vpc', label: 'VPC ứng dụng', at: [-4.5, 3.7], size: [3.6, 4.2], info: 'Mạng riêng chứa app. S3 nằm ngoài VPC.' },
    { id: 'region-b', kind: 'region', label: 'Region B', at: [7.5, 0.5], size: [4.4, 7], info: 'Region thứ hai, dùng cho bản sao phục vụ DR hoặc tuân thủ.' },
    { id: 'user', kind: 'user', label: 'Người dùng', at: [-8.8, -3], info: 'Trình duyệt hoặc mobile app tải file lên và xuống.' },
    { id: 'bucket', kind: 'service', label: 'Bucket (Standard)', at: [0, 0], info: 'Nơi chứa object. Mỗi object gồm key, dữ liệu, metadata và (nếu bật versioning) version ID.' },
    { id: 'app', kind: 'ec2', label: 'App server', at: [-4.5, 2.8], info: 'Đọc ghi S3 bằng IAM role, không cần access key lưu trong máy.' },
    { id: 'gwep', kind: 'endpoint', label: 'Gateway endpoint', at: [-4.5, 4.8], info: 'Đường riêng từ VPC tới S3 cùng Region, không tính phí.' },
    { id: 'role', kind: 'role', label: 'IAM role của app', at: [-4.5, -0.8], info: 'Quyền tạm thời. Presigned URL mang đúng quyền của danh tính đã ký.' },
    { id: 'ia', kind: 'service', label: 'Standard-IA', at: [0, 3.2], info: 'Ít đọc nhưng cần ngay. Có phí lấy dữ liệu, tính tối thiểu 30 ngày.' },
    { id: 'gir', kind: 'service', label: 'Glacier Instant', at: [2.4, 3.2], info: 'Archive đọc được trong mili giây, tính tối thiểu 90 ngày.' },
    { id: 'flex', kind: 'service', label: 'Glacier Flexible', at: [0, 5.6], info: 'Archive phải restore trước khi đọc: phút tới giờ.' },
    { id: 'deep', kind: 'service', label: 'Deep Archive', at: [2.4, 5.6], info: 'Rẻ nhất, restore mất hàng giờ, tính tối thiểu 180 ngày.' },
    { id: 'versions', kind: 'service', label: 'Version cũ', at: [2.6, 0], info: 'Các noncurrent version và delete marker nằm cùng bucket, vẫn bị tính tiền.' },
    { id: 'replica', kind: 'service', label: 'Bucket bản sao', at: [7.5, 0.3], info: 'Đích của replication. Phải bật versioning.' },
    { id: 'lock', kind: 'guard', label: 'Object Lock', at: [2.6, -2.2], info: 'Chặn xoá và ghi đè object version trong thời gian giữ (WORM).' },
    { id: 'kms', kind: 'key', label: 'KMS key', at: [0, -3.2], info: 'Customer managed key dùng cho SSE-KMS, cùng Region với bucket.' },
    { id: 'kms-b', kind: 'key', label: 'KMS key Region B', at: [7.5, -1.8], info: 'Object mã hoá KMS khi sang Region khác được mã hoá bằng key ở Region đích.' },
    { id: 'policy', kind: 'guard', label: 'Bucket policy + BPA', at: [-2.3, 0], info: 'Resource policy của bucket, cùng lớp chặn public của Block Public Access.' },
    { id: 'ap', kind: 'endpoint', label: 'Access point', at: [-2.3, -2.2], info: 'Một cửa vào có tên và policy riêng cho từng nhóm ứng dụng.' },
    { id: 'edge', kind: 'edge', label: 'CloudFront / edge', at: [-8.5, 0.5], info: 'Edge location: cache khi tải xuống, điểm vào gần người dùng cho Transfer Acceleration.' },
    { id: 'client', kind: 'onprem', label: 'Máy upload ở xa', at: [-8.8, 5], info: 'Máy chủ cách Region rất xa, cần đẩy file lớn lên.' },
  ],
  lessons: [
    {
      id: 'object-bucket',
      title: '1. Object storage, bucket và object',
      body: `
## S3 là gì
S3 lưu **object** trong **bucket** qua HTTP API. Nó không phải ổ đĩa: không sửa được vài byte giữa file, muốn đổi nội dung thì ghi lại cả object.

| Loại storage | Đơn vị | Dịch vụ | Hợp với |
|---|---|---|---|
| Object | object theo key | S3 | ảnh, log, backup, data lake, web tĩnh |
| Block | block trên volume | EBS, instance store | ổ OS, database tự quản |
| File | file, thư mục | EFS, FSx | nhiều máy dùng chung file system |

## Khái niệm cần chắc
- **Key** là toàn bộ tên object, ví dụ logs/2026/12/app.gz. "Thư mục" trên console chỉ là cách hiển thị phần tiền tố (prefix).
- Mỗi bucket nằm trong **một Region**. Theo mặc định, tên general purpose bucket phải duy nhất trên toàn AWS (trong cùng partition), nên tên "đẹp" thường đã có người lấy.
- Đọc sau ghi **strong consistency**: PUT xong thì GET và LIST thấy ngay bản mới.
- Object lớn nhất **48,8 TiB** (tức 50 TB); trên 100 MB nên dùng multipart upload.
- Độ bền thiết kế của các storage class hiện hành là **99,999999999%** (11 số 9). Độ bền khác availability: availability nói khả năng truy cập ngay lúc này.

## Các loại bucket
- **General purpose bucket**: loại mặc định, dùng cho gần như mọi câu hỏi.
- **Directory bucket**: dùng với S3 Express One Zone, đặt trong một AZ, độ trễ thấp.
- Ngoài ra S3 còn có loại bucket chuyên cho dữ liệu bảng và vector; với SAA chỉ cần biết chúng tồn tại.

## Mới trong 2026: S3 Files
AWS công bố **S3 Files** (tháng 4/2026): mount bucket hoặc prefix như một file system dùng chung (NFS), xây trên EFS, đồng bộ hai chiều với object. Dịch vụ này còn mới, đề thi SAA-C03 vẫn chủ yếu hỏi S3 theo kiểu object API.

## Cách app truy cập
EC2 dùng **IAM role** để gọi S3. Nếu app ở private subnet, thêm **gateway endpoint** để traffic không qua NAT gateway: vừa an toàn hơn vừa bỏ được phí xử lý dữ liệu của NAT.

## Ví dụ số
1 TB (1.024 GB) ảnh ở S3 Standard, giá 0,023 USD/GB-tháng: khoảng 23,55 USD/tháng, chưa tính phí request và dữ liệu đi ra internet.

## Mẹo đề thi
- "Lưu lượng dữ liệu không giới hạn, truy cập qua HTTP, rất bền" → S3.
- "Nhiều EC2 Linux cùng mount, cần POSIX" → EFS, không phải S3 kiểu truyền thống.
- "Cần ổ đĩa cho database cài trên EC2" → EBS.

## Bẫy thường gặp
- Nghĩ 11 số 9 nghĩa là không thể mất dữ liệu: xoá nhầm và ghi đè vẫn mất nếu không bật versioning.
- Nhúng access key vào EC2 thay vì dùng IAM role.
- Tạo bucket ở Region xa người dùng rồi mới thấy độ trễ cao.
`,
      focus: ['bucket', 'app', 'gwep'],
      adds: ['region-a', 'vpc', 'user', 'bucket', 'app', 'gwep'],
      flows: [
        { label: 'App đọc ghi qua gateway endpoint', path: ['app', 'gwep', 'bucket'], ok: true, note: 'Traffic đi trong mạng AWS, không cần NAT gateway hay IP public.' },
      ],
    },
    {
      id: 'storage-class',
      title: '2. Storage class',
      body: `
## Một bucket, nhiều hạng
Storage class đặt theo **từng object**, nên một bucket chứa lẫn nhiều hạng được.

| Class | Availability thiết kế | Số AZ | Lưu tối thiểu | Giá lưu (USD/GB-tháng) |
|---|---|---|---|---|
| Standard | 99,99% | từ 3 | không | 0,023 |
| Intelligent-Tiering | 99,9% | từ 3 | không | theo tier |
| Standard-IA | 99,9% | từ 3 | 30 ngày | 0,0125 |
| One Zone-IA | 99,5% | 1 | 30 ngày | 0,01 |
| Express One Zone | 99,95% | 1 | không | 0,11 |
| Glacier Instant Retrieval | 99,9% | từ 3 | 90 ngày | 0,004 |
| Glacier Flexible Retrieval | 99,99% sau restore | từ 3 | 90 ngày | 0,0036 |
| Glacier Deep Archive | 99,99% sau restore | từ 3 | 180 ngày | 0,00099 |

Standard-IA, One Zone-IA và Glacier Instant tính tối thiểu **128 KB** mỗi object và thu **phí lấy dữ liệu** theo GB (0,01 USD với hai hạng IA, 0,03 USD với Glacier Instant).

## Intelligent-Tiering
Dành cho kiểu truy cập **không đoán được**. Object không đọc 30 ngày xuống tier Infrequent, 90 ngày xuống Archive Instant; đọc lại thì quay về Frequent. Không có phí retrieval, chỉ có phí giám sát khoảng 0,0025 USD mỗi 1.000 object. Object dưới 128 KB không được giám sát và luôn ở Frequent. Hai tier Archive Access và Deep Archive Access là tuỳ chọn, phải restore mới đọc được.

## Thời gian restore
| Class | Expedited | Standard | Bulk |
|---|---|---|---|
| Glacier Flexible | 1–5 phút | 3–5 giờ | 5–12 giờ |
| Deep Archive | không có | trong 12 giờ | trong 48 giờ |

Cần Expedited chắc chắn có chỗ thì mua **provisioned capacity**.

## Express One Zone
Một AZ, độ trễ vài mili giây, phí request thấp hơn Standard. Đặt compute cùng AZ cho huấn luyện ML hoặc phân tích cần truy cập rất nhanh.

## Ví dụ số
10 TB (10.240 GB) log hiếm khi đọc: Standard khoảng 235 USD/tháng, Glacier Instant khoảng 41 USD, Deep Archive khoảng 10 USD. Nhưng lấy lại cả 10 TB từ Glacier Instant tốn thêm khoảng 307 USD phí retrieval.

## Mẹo đề thi
- "Không biết trước tần suất truy cập" → Intelligent-Tiering.
- "Ít đọc, cần ngay, tái tạo lại được" → One Zone-IA.
- "Đọc mỗi quý một lần, cần trả về ngay" → Glacier Instant Retrieval.
- "Giữ 7 năm, lấy trong 12 giờ là được, rẻ nhất" → Deep Archive.

## Bẫy thường gặp
- Đẩy file nhỏ, sống ngắn vào IA: bị tính đủ 128 KB và 30 ngày, đắt hơn Standard.
- Dùng One Zone-IA cho bản duy nhất của dữ liệu quan trọng: mất AZ có thể mất dữ liệu.
- Tưởng Glacier Flexible đọc được ngay bằng GET.
`,
      focus: ['bucket', 'ia', 'gir', 'flex', 'deep'],
      adds: ['ia', 'gir', 'flex', 'deep'],
      flows: [
        { label: 'GET object ở Glacier Instant', path: ['app', 'gwep', 'bucket', 'gir'], ok: true, note: 'Trả về trong mili giây, tính thêm phí retrieval theo GB.' },
        { label: 'GET thẳng object ở Deep Archive chưa restore', path: ['app', 'gwep', 'bucket', 'deep'], ok: false, note: 'Request bị từ chối. Phải gọi restore trước và đợi hàng giờ để có bản tạm.' },
      ],
    },
    {
      id: 'lifecycle',
      title: '3. Lifecycle',
      body: `
## Lifecycle làm gì
Rule lifecycle tự động **transition** (đổi class) hoặc **expire** (xoá) object theo tuổi. Lọc theo prefix, tag, kích thước object; áp được cho cả version cũ và multipart upload dở dang.

## Mô hình thác nước
Chỉ đi **xuống** hạng lạnh hơn:

Standard → Standard-IA → Intelligent-Tiering / One Zone-IA → Glacier Instant → Glacier Flexible → Deep Archive

- Glacier Flexible chỉ chuyển tiếp được xuống Deep Archive.
- Deep Archive là điểm cuối.
- Muốn đưa ngược lên Standard: **restore rồi copy** thành object mới, lifecycle không làm được.

## Ràng buộc hay bị hỏi
- Từ tháng 9/2024, object **dưới 128 KB mặc định không bị transition**; muốn chuyển phải khai báo lọc theo kích thước.
- Chuyển hoặc xoá trước thời gian lưu tối thiểu vẫn bị tính phần còn lại.
- Trong **một rule**, không được đặt bước sau sớm hơn thời gian tối thiểu của bước trước. Ví dụ vào Glacier Instant ngày 4 thì bước Deep Archive phải từ ngày 94.
- Transition tính phí theo request: khoảng 0,01 USD mỗi 1.000 object sang IA, 0,05 USD sang Deep Archive.

## Ví dụ rule cho log
| Tuổi object | Hành động | Lý do |
|---|---|---|
| 0 ngày | Standard | đang điều tra sự cố |
| 30 ngày | Standard-IA | thỉnh thoảng đọc |
| 90 ngày | Glacier Flexible | hiếm khi đọc |
| 365 ngày | Deep Archive | chỉ để kiểm toán |
| 2.555 ngày | Expire | hết hạn lưu 7 năm |

Thêm hai rule dọn dẹp: **AbortIncompleteMultipartUpload** sau 7 ngày và **NoncurrentVersionExpiration** cho bucket bật versioning.

## Ví dụ số
1 triệu object 20 KB chỉ tổng khoảng 19 GB. Chuyển chúng sang Deep Archive: phí transition khoảng 50 USD, cộng 40 KB metadata phụ trội mỗi object ở hạng Flexible/Deep, trong khi tiền lưu ở Standard chỉ khoảng 0,44 USD/tháng. Nên gộp file nhỏ thành file lớn trước khi archive.

## Lifecycle hay Intelligent-Tiering
| Tình huống | Chọn |
|---|---|
| Biết rõ tuổi nào thì nguội | Lifecycle |
| Truy cập thất thường | Intelligent-Tiering |

## Mẹo đề thi
- "Dữ liệu nóng 30 ngày, sau đó hiếm đọc, giữ 1 năm, ít công vận hành" → lifecycle rule.
- "Chi phí bucket tăng dù đã xoá file" → xem version cũ và multipart dở dang.

## Bẫy thường gặp
- Viết script Lambda tự chuyển class trong khi lifecycle làm sẵn.
- Archive hàng triệu file tí hon.
- Quên rằng lifecycle chạy bất đồng bộ, không phải đúng giây tới hạn.
`,
      focus: ['bucket', 'ia', 'flex', 'deep'],
      adds: [],
      flows: [
        { label: 'Object nguội dần theo tuổi', path: ['bucket', 'ia', 'flex', 'deep'], ok: true, note: 'Lifecycle chuyển xuống từng nấc, không cần code.' },
        { label: 'Lifecycle đưa object từ Deep Archive về Standard', path: ['deep', 'bucket'], ok: false, note: 'Không có transition đi ngược. Phải restore rồi copy.' },
      ],
    },
    {
      id: 'versioning',
      title: '4. Versioning và xoá an toàn',
      body: `
## Ba trạng thái
Bucket ở một trong ba trạng thái: **unversioned** (mặc định), **enabled**, **suspended**. Đã bật thì không quay về unversioned được, chỉ suspend.

## Ghi và xoá khi đã bật
| Thao tác | Kết quả |
|---|---|
| PUT trùng key | tạo version mới, bản cũ thành noncurrent |
| DELETE không kèm version ID | thêm **delete marker**, dữ liệu còn nguyên |
| DELETE kèm version ID | xoá **vĩnh viễn** đúng version đó |
| GET key đang có delete marker | 404 |
| Xoá delete marker | object "sống lại" |

Object có từ trước khi bật mang version ID là null.

## Chi phí
Mỗi version là một object đầy đủ, **tính tiền đầy đủ**. File 1 GB bị ghi đè mỗi ngày, sau 30 ngày chiếm khoảng 30 GB. Dùng lifecycle **NoncurrentVersionExpiration** để giữ ví dụ 3 bản gần nhất hoặc xoá bản cũ quá 90 ngày.

## MFA delete
Thêm một lớp: muốn **xoá vĩnh viễn version** hoặc **đổi trạng thái versioning** thì phải gửi kèm mã MFA.

- Chỉ **root của account sở hữu bucket** bật được.
- Không bật được trên console, phải dùng CLI hoặc API.
- Không dùng chung được với lifecycle configuration.

## Chọn lớp bảo vệ nào
| Nhu cầu | Giải pháp |
|---|---|
| Khôi phục khi lỡ xoá, ghi đè | Versioning |
| Kẻ có quyền cũng khó xoá vĩnh viễn | MFA delete |
| Không ai được xoá trong thời hạn pháp lý | Object Lock |
| Còn bản sao ở Region khác | Replication |

## Ví dụ quy trình khôi phục
Một script chạy sai xoá 5.000 object bằng DELETE thường. Vì versioning đang bật, không mất dữ liệu nào: liệt kê các delete marker tạo trong khung giờ đó rồi xoá chúng (S3 Batch Operations làm được hàng loạt). Nếu script ghi đè, copy version trước đó lên lại.

## Mẹo đề thi
- "Bảo vệ khỏi xoá nhầm với ít công nhất" → bật versioning.
- "Đảm bảo xoá version phải có yếu tố thứ hai" → MFA delete.
- "Chi phí tăng sau khi bật versioning" → lifecycle cho noncurrent version.

## Bẫy thường gặp
- Tưởng bật versioning thì object cũ tự có lịch sử. Lịch sử chỉ tính từ lúc bật.
- Tưởng delete marker giải phóng dung lượng. Không, version cũ vẫn còn và vẫn tính tiền.
- Chọn MFA delete kèm lifecycle xoá version cũ: hai thứ không đi cùng nhau.
`,
      focus: ['bucket', 'versions'],
      adds: ['versions'],
      flows: [
        { label: 'Ghi đè: bản cũ được giữ lại', path: ['app', 'gwep', 'bucket', 'versions'], ok: true, note: 'PUT mới thành current version, bản trước thành noncurrent.' },
      ],
    },
    {
      id: 'replication',
      title: '5. Replication: CRR và SRR',
      body: `
## Hai loại
| | CRR (Cross-Region) | SRR (Same-Region) |
|---|---|---|
| Đích | Region khác | cùng Region |
| Dùng cho | DR, giảm độ trễ cho người dùng xa, tuân thủ khoảng cách | gom log, tách account test/prod, giữ dữ liệu trong một quốc gia |

Cả hai sao chép **bất đồng bộ**, cần **versioning ở bucket nguồn và đích**, và một IAM role cho S3. Đích có thể thuộc account khác, có nhiều đích, chọn storage class khác, đổi owner của replica.

## Mặc định copy gì
- Chỉ object tạo **sau** khi có cấu hình. Object đã tồn tại phải chạy **S3 Batch Replication**.
- Delete marker **không** được replicate trừ khi bật delete marker replication.
- Xoá một version cụ thể **không** lan sang đích: che chắn trước việc xoá phá hoại.
- **Không nối chuỗi**: A → B và B → C thì object từ A không tự tới C.
- Object đang ở Glacier Flexible hoặc Deep Archive không replicate được nếu chưa restore và copy.
- Hành động do lifecycle thực hiện không được replicate; muốn giống nhau thì đặt lifecycle ở cả hai bên.

## S3 Replication Time Control
Cần thời hạn đo được: **S3 RTC** thiết kế để 99,99% object sang đích trong **15 phút** (SLA cam kết 99,9%), kèm metric theo dõi. Có phí thêm. Không áp dụng cho Batch Replication.

## Hai chiều
Cấu hình rule ở cả hai bucket và bật **replica modification sync** để metadata sửa ở replica đồng bộ ngược lại.

## Mã hoá
Object SSE-KMS muốn replicate phải cấp cho role quyền decrypt ở key nguồn và encrypt ở **KMS key tại Region đích**.

## Ví dụ số
Bucket đã có 2 triệu object, hôm nay bật CRR. Upload thêm 100 object: live replication copy đúng 100 object đó. 2 triệu object cũ cần một job Batch Replication.

## Mẹo đề thi
- "Object đã có sẵn cũng phải sang Region khác" → S3 Batch Replication.
- "Phải sao chép trong thời gian dự đoán được, có SLA" → S3 RTC.
- "Kẻ xấu xoá ở nguồn, bản đích phải còn" → để delete marker replication tắt, đích ở account khác.

## Bẫy thường gặp
- Coi replication là backup đủ dùng khi nguồn ghi đè: bản ghi đè hỏng cũng được copy sang (nhờ versioning vẫn còn bản cũ).
- Quên bật versioning ở đích.
- Kỳ vọng replication đồng bộ, RPO bằng 0.
`,
      focus: ['bucket', 'replica'],
      adds: ['region-b', 'replica'],
      flows: [
        { label: 'Object mới được replicate sang Region B', path: ['app', 'gwep', 'bucket', 'replica'], ok: true, note: 'Bất đồng bộ: app nhận 200 trước khi bản sao tới đích.' },
        { label: 'Xoá hẳn một version, mong đích cũng xoá', path: ['bucket', 'replica'], ok: false, note: 'S3 không replicate thao tác xoá theo version ID.' },
      ],
    },
    {
      id: 'object-lock',
      title: '6. Object Lock (WORM)',
      body: `
## Ý tưởng
**Object Lock** cho mô hình **write once, read many**: một object version không bị xoá hoặc ghi đè trong thời gian giữ. Yêu cầu bucket bật **versioning**. Khoá áp lên **từng version**, không phải lên key; bạn vẫn PUT version mới được.

## Hai cách giữ
| | Retention period | Legal hold |
|---|---|---|
| Thời hạn | có ngày hết hạn | không, tới khi gỡ |
| Quyền cần | đặt retention | s3:PutObjectLegalHold |
| Dùng khi | quy định lưu N năm | đang kiện tụng, chưa biết khi nào xong |

Một version có thể có cả hai; hai cơ chế độc lập.

## Hai retention mode
| Mode | Ai xoá hoặc rút ngắn được |
|---|---|
| **Governance** | người có s3:BypassGovernanceRetention và gửi header bypass |
| **Compliance** | **không ai**, kể cả root; chỉ còn cách đóng account |

Governance hợp để thử cấu hình hoặc chống lỡ tay. Compliance dùng khi quy định yêu cầu bất biến; chế độ này đã được đánh giá cho SEC 17a-4, CFTC, FINRA. Console tự gửi header bypass nếu bạn có quyền, nên đừng ngạc nhiên khi admin xoá được ở Governance.

Có thể đặt **default retention** cho bucket để object mới tự được khoá.

## Hành vi khi xoá
- DELETE **không** kèm version ID: trả 200, chỉ thêm delete marker. Dữ liệu vẫn an toàn.
- DELETE **kèm** version ID đang bị khoá: **403**.

## Ví dụ số
Hồ sơ giao dịch phải giữ 6 năm: default retention Compliance 2.190 ngày, cộng lifecycle chuyển sang Deep Archive sau 90 ngày. Object Lock giữ tính bất biến, lifecycle lo giảm giá; hai thứ dùng chung được vì transition không xoá version.

Với Glacier, Object Lock khác **Vault Lock**: Object Lock là cách làm cho object trong S3 bucket; AWS Backup có Vault Lock riêng cho vault backup.

## Mẹo đề thi
- "Không ai kể cả root được xoá trong 7 năm" → Compliance mode.
- "Một nhóm nhỏ được phép gỡ khi cần" → Governance mode.
- "Giữ vô thời hạn cho tới khi điều tra xong" → legal hold.

## Bẫy thường gặp
- Chọn bucket policy deny DeleteObject cho yêu cầu tuân thủ: người có quyền sửa policy gỡ được.
- Bật Compliance với thời hạn dài cho dữ liệu thử nghiệm rồi không xoá được.
- Tưởng Object Lock chặn đọc hoặc mã hoá dữ liệu. Nó chỉ chặn xoá và ghi đè version.
`,
      focus: ['lock', 'versions', 'bucket'],
      adds: ['lock'],
      flows: [
        { label: 'Xoá version đang bị khoá Compliance', path: ['app', 'gwep', 'bucket', 'lock'], ok: false, note: 'S3 trả 403. Không quyền nào vượt được trước ngày hết hạn.' },
        { label: 'Đọc object đang bị khoá', path: ['app', 'gwep', 'bucket'], ok: true, note: 'Object Lock không cản việc đọc.' },
      ],
    },
    {
      id: 'encryption',
      title: '7. Mã hoá',
      body: `
## Mặc định đã mã hoá
Từ 05/01/2023 mọi object mới đều được mã hoá ở server, tối thiểu bằng **SSE-S3**. Đề hỏi "bật mã hoá at rest" thường quan tâm **ai giữ key** và **ai kiểm toán được**.

| Kiểu | Key do ai quản | Audit key trong CloudTrail | Ghi chú |
|---|---|---|---|
| SSE-S3 | S3 | không tách riêng | mặc định, không phí key |
| SSE-KMS | AWS KMS | có | key policy kiểm soát ai giải mã |
| DSSE-KMS | AWS KMS | có | hai lớp mã hoá |
| SSE-C | bạn gửi key mỗi request | không | S3 không lưu key |
| Client-side | bạn, trước khi upload | tuỳ | AWS không thấy plaintext |

Từ tháng 4/2026, **SSE-C bị tắt mặc định** trên general purpose bucket mới; muốn dùng phải bật lại qua cấu hình encryption của bucket.

## SSE-KMS: quyền và quota
- PUT cần **kms:GenerateDataKey**, GET cần **kms:Decrypt**, multipart upload cần cả hai.
- Mỗi request đụng KMS nên chịu **quota request của KMS**, có thể bị throttle khi tải lớn.
- **S3 Bucket Keys** giảm request tới KMS, tiết kiệm tới 99% phí KMS phần này.
- Key phải cùng Region với bucket.

## Chia sẻ cross-account
AWS managed key **aws/s3** không chia sẻ cho account khác. Cần **customer managed key**, cho phép trong key policy, và bên kia cấp quyền IAM tương ứng.

## Ép buộc kiểu mã hoá
Đặt **default encryption** của bucket, và nếu cần cấm kiểu khác thì dùng bucket policy Deny theo condition về header mã hoá hoặc KMS key ID.

Đổi default encryption **không mã hoá lại object cũ**. Muốn đổi, copy lại object, hàng loạt thì dùng **S3 Batch Operations**.

## In transit
Deny request khi **aws:SecureTransport** là false để bắt buộc HTTPS.

## Ví dụ số
Job đọc 10 triệu object SSE-KMS không có Bucket Key tạo khoảng 10 triệu lời gọi Decrypt tới KMS. Bật Bucket Key, S3 dùng key cấp bucket trong một khoảng thời gian nên số lời gọi giảm mạnh (lưu ý Bucket Key áp cho object ghi sau khi bật).

## Mẹo đề thi
- "Cần log ai dùng key, xoay key, thu hồi quyền" → SSE-KMS customer managed key.
- "Lỗi throttle KMS khi đọc ghi nhiều" → S3 Bucket Keys.
- "Công ty tự giữ key, AWS không lưu" → SSE-C hoặc client-side.

## Bẫy thường gặp
- Cấp s3:GetObject nhưng quên kms:Decrypt: Access Denied.
- Nghĩ bật SSE-KMS mặc định là object cũ tự đổi.
- Chia sẻ bucket cross-account mà vẫn dùng aws/s3.
`,
      focus: ['kms', 'bucket', 'kms-b'],
      adds: ['kms', 'kms-b'],
      flows: [
        { label: 'PUT SSE-KMS: xin data key', path: ['app', 'gwep', 'bucket', 'kms'], ok: true, note: 'Role cần kms:GenerateDataKey trên key.' },
        { label: 'Replica được mã hoá bằng key Region B', path: ['bucket', 'replica', 'kms-b'], ok: true, note: 'KMS key là tài nguyên theo Region; đích dùng key ở đích.' },
      ],
    },
    {
      id: 'access',
      title: '8. Quyền truy cập và presigned URL',
      body: `
## Các lớp quyết định
| Công cụ | Gắn ở đâu | Dùng khi |
|---|---|---|
| IAM policy | user, role | quyền của danh tính trong account |
| Bucket policy | bucket | cross-account, ép HTTPS, ép mã hoá, giới hạn theo VPC endpoint |
| Block Public Access | organization, account, bucket, access point | chốt chặn không cho public |
| Access point | trên bucket | mỗi ứng dụng một cửa và policy riêng |
| ACL | object, bucket | cũ; mặc định đã tắt |

Explicit Deny luôn thắng Allow.

## Block Public Access
Bốn thiết lập: BlockPublicAcls, IgnorePublicAcls, BlockPublicPolicy, RestrictPublicBuckets. Bucket mới **chặn public mặc định**. Khi nhiều cấp cùng cấu hình, mức **chặt nhất** thắng.

**Object Ownership** mặc định là *Bucket owner enforced*: ACL bị vô hiệu, chủ bucket sở hữu mọi object, quyền chỉ còn theo policy.

## Public đúng cách
Muốn phát nội dung web từ S3 cho cả thế giới: để bucket **private**, đặt **CloudFront** phía trước với Origin Access Control, bucket policy chỉ cho distribution đó đọc.

## Access point
Một bucket data lake cho 20 đội sẽ có bucket policy rất dài. Tạo mỗi đội một **access point** với policy riêng, có thể giới hạn chỉ truy cập từ một VPC. Access point dùng cho thao tác trên object.

## Presigned URL
URL tạm thời ký bằng credential của bạn, cho người không có tài khoản AWS GET hoặc PUT đúng một object.

| Cách tạo | Hạn tối đa |
|---|---|
| Console | 12 giờ |
| CLI, SDK với IAM user | 7 ngày |
| Ký bằng credential tạm | hết khi credential hết hạn |

- Quyền của URL = quyền của người ký.
- Ai có URL đều dùng được: coi như token, đặt hạn ngắn.
- Hạn kiểm tra lúc bắt đầu request; tải dở vẫn chạy tiếp.
- PUT vào key đã có sẽ ghi đè.

## Ví dụ số
Role của EC2 xoay credential sau vài giờ. Ký URL "hạn 7 ngày" bằng role đó: URL chết sớm khi credential hết hạn. Người dùng upload video 2 GB: backend ký URL, trình duyệt PUT thẳng vào S3, server không phải chuyển 2 GB qua mình.

## Requester Pays
Bình thường chủ bucket trả cả lưu trữ, request và data transfer. Bật **Requester Pays** thì **người tải trả phí request và phí tải dữ liệu**, chủ bucket vẫn trả **tiền lưu**. Hợp khi chia sẻ dataset lớn (dữ liệu địa lý, tham chiếu) cho account khác mà không muốn gánh phí tải.

- Mọi request phải **xác thực**: truy cập ẩn danh không được phép.
- Người gọi phải xác nhận chịu phí bằng header x-amz-request-payer (CLI: --request-payer).
- Assume IAM role rồi gọi thì account sở hữu role đó bị tính tiền.
- Requester restore object archive chỉ trả phí request, chủ bucket trả phí retrieval.
- Request bị 403 phát ra từ chính account hoặc organization của chủ bucket thì chủ bucket trả.

## Mẹo đề thi
- "Người dùng ngoài tải file riêng tư trong thời gian ngắn" → presigned URL.
- "Chỉ cho truy cập từ VPC của công ty" → condition aws:SourceVpce trong bucket policy, hoặc access point giới hạn VPC.
- "Ngăn mọi bucket trong tổ chức bị public" → Block Public Access ở cấp organization/account.

## Bẫy thường gặp
- Mở bucket public chỉ để chia sẻ một file.
- Cấp access key cho từng khách hàng.
- Kỳ vọng URL sống lâu hơn credential đã ký.
`,
      focus: ['policy', 'ap', 'role'],
      adds: ['policy', 'ap', 'role'],
      flows: [
        { label: 'Người dùng tải bằng presigned URL', path: ['user', 'policy', 'bucket'], ok: true, note: 'URL mang quyền của role đã ký; bucket vẫn private.' },
        { label: 'Người lạ GET ẩn danh', path: ['user', 'policy'], ok: false, note: 'Không có chữ ký, Block Public Access đang bật: 403.' },
        { label: 'Role của app qua access point', path: ['role', 'ap', 'bucket'], ok: true, note: 'Access point áp policy riêng cho ứng dụng này.' },
      ],
    },
    {
      id: 'performance',
      title: '9. Tối ưu upload và download',
      body: `
## Tốc độ request
S3 tự scale tới tối thiểu **3.500** PUT/COPY/POST/DELETE và **11.000** GET/HEAD mỗi giây **cho mỗi prefix đã được phân vùng**. Việc scale diễn ra dần, trong lúc đó có thể gặp **503 Slow Down**: retry với exponential backoff.

Cần cao hơn thì **chia tải ra nhiều prefix** và đọc ghi song song. Ví dụ 4 prefix cho khoảng 44.000 GET/giây khi S3 đã phân vùng theo chúng. Prefix là phần đầu của tên key (dấu / không có ý nghĩa đặc biệt), nên đặt tên sao cho tải trải đều trên một nhóm prefix ổn định, ví dụ thêm một ký tự băm của tên vào đầu key.

## Upload file lớn
**Multipart upload**: nên dùng từ 100 MB.

| Giới hạn | Giá trị |
|---|---|
| Kích thước part | 5 MiB – 5 GiB (part cuối không giới hạn dưới) |
| Số part tối đa | 10.000 |
| Object tối đa | 48,8 TiB |

Lợi ích: song song, lỗi part nào gửi lại part đó, upload trong khi file còn đang sinh. Part của upload dở dang **vẫn tính tiền**: dọn bằng lifecycle.

## Download
**Byte-range fetch**: GET nhiều khoảng byte song song, hoặc chỉ đọc phần header cần thiết.

## Khoảng cách xa
| Công cụ | Giúp gì |
|---|---|
| Transfer Acceleration | upload/download đường dài qua edge location rồi đi mạng AWS |
| CloudFront | cache nội dung đọc nhiều gần người dùng |
| Express One Zone | độ trễ mili giây cho compute cùng AZ |
| ElastiCache | cache trước S3 khi cần độ trễ rất thấp |

Transfer Acceleration: dùng endpoint dạng bucket.s3-accelerate.amazonaws.com, tên bucket không chứa dấu chấm, bật xong có thể mất tới 20 phút mới hiệu lực, có phí theo GB.

## Ví dụ số
File 20 GB, part 100 MiB cho khoảng 205 part. Đứt mạng ở part 150 chỉ gửi lại part đó thay vì 20 GB.

## Mẹo đề thi
- "Upload file lớn từ châu lục khác về một bucket" → Transfer Acceleration + multipart.
- "Người dùng toàn cầu tải cùng một nội dung" → CloudFront.
- "503 Slow Down" → phân tán prefix, backoff.
- "SSE-KMS làm request bị throttle" → S3 Bucket Keys.

## Bẫy thường gặp
- Chọn Transfer Acceleration cho client nằm cùng Region với bucket: không lợi.
- Dùng CloudFront để tăng tốc việc đẩy log nội bộ từ EC2 cùng Region.
- Quên hủy multipart dở dang nên trả tiền cho dữ liệu không thấy trong danh sách object.
`,
      focus: ['client', 'edge', 'bucket'],
      adds: ['edge', 'client'],
      flows: [
        { label: 'Upload xa qua Transfer Acceleration', path: ['client', 'edge', 'bucket'], ok: true, note: 'Vào mạng AWS ở edge gần nhất rồi đi đường trục tới Region.' },
        { label: 'Người dùng tải nội dung qua CloudFront', path: ['user', 'edge', 'bucket'], ok: true, note: 'Lần sau edge trả từ cache, không chạm S3.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'delete-mistake',
      title: 'Xoá nhầm và xoá phá hoại',
      question: 'Một script có quyền rộng xoá object. Dữ liệu còn hay mất?',
      steps: [
        { label: 'Chưa bật versioning', failed: ['bucket'], flows: [{ label: 'GET file vừa bị xoá', path: ['app', 'gwep', 'bucket'], ok: false, note: 'Object đã mất hẳn.' }], explanation: 'Độ bền 11 số 9 bảo vệ trước hỏng phần cứng, không bảo vệ trước lệnh DELETE hợp lệ.' },
        { label: 'Versioning bật, DELETE thường', failed: [], flows: [{ label: 'Lấy lại từ version cũ', path: ['versions', 'bucket', 'gwep', 'app'], ok: true, note: 'Xoá delete marker là object hiện lại.' }], explanation: 'DELETE không kèm version ID chỉ đặt delete marker. Vẫn tốn tiền lưu cho các version cũ.' },
        { label: 'Kẻ xấu xoá theo version ID', failed: ['versions'], flows: [{ label: 'Đọc bản sao đã replicate', path: ['user', 'policy', 'bucket', 'replica'], ok: true, note: 'Xoá theo version không lan sang đích.' }], explanation: 'Versioning một mình không chống được người có quyền xoá version. Cần Object Lock, MFA delete, hoặc bản sao ở account khác.' },
      ],
    },
    {
      id: 'region-down',
      title: 'Region A không truy cập được',
      question: 'App cần đọc dữ liệu khi Region chính gặp sự cố.',
      steps: [
        { label: 'Chỉ có một bucket', failed: ['bucket', 'kms'], flows: [{ label: 'Đọc dữ liệu', path: ['user', 'policy', 'bucket'], ok: false, note: 'Không có nơi nào khác để đọc.' }], explanation: 'Nhiều AZ bảo vệ trước mất một AZ, không trước sự cố cả Region.' },
        { label: 'Đã bật CRR', failed: ['bucket', 'kms'], flows: [{ label: 'Chuyển sang bucket Region B', path: ['user', 'replica'], ok: true, note: 'Object đã replicate đọc được, giải mã bằng key Region B.' }], explanation: 'Object ghi ngay trước sự cố có thể chưa sang (bất đồng bộ). RTC thu hẹp khoảng đó với mục tiêu 15 phút. Nếu cần tự động chuyển endpoint, AWS có S3 Multi-Region Access Point.' },
      ],
    },
    {
      id: 'deep-restore',
      title: 'Cần gấp dữ liệu đã archive',
      question: 'Kiểm toán viên yêu cầu file 3 năm trước ngay trong chiều nay.',
      steps: [
        { label: 'File đang ở Deep Archive', failed: ['deep'], flows: [{ label: 'Tải ngay', path: ['app', 'gwep', 'bucket', 'deep'], ok: false, note: 'Standard restore có thể mất tới 12 giờ, không có Expedited.' }], explanation: 'Deep Archive rẻ nhất vì đổi lấy thời gian chờ.' },
        { label: 'Thiết kế lại với Glacier Instant', failed: [], flows: [{ label: 'GET trực tiếp', path: ['app', 'gwep', 'bucket', 'gir'], ok: true, note: 'Mili giây, trả phí retrieval.' }], explanation: 'Chọn class theo yêu cầu thời gian lấy lại trước, rồi mới tối ưu giá. Đắt hơn Deep Archive khoảng 4 lần tiền lưu.' },
      ],
    },
  ],
  quiz: [
    {
      id: 's3-q01',
      domain: 4,
      stem: 'Công ty lưu ảnh người dùng tải lên. Tần suất truy cập từng ảnh không đoán được và thay đổi theo thời gian. Ảnh phải đọc được ngay. Cách tiết kiệm chi phí mà ít vận hành nhất?',
      options: [
        'S3 Intelligent-Tiering',
        'Lifecycle chuyển mọi ảnh sang Glacier Flexible Retrieval sau 30 ngày',
        'S3 One Zone-IA ngay khi upload, vì giá lưu thấp hơn Standard',
        'Lambda chạy hằng đêm đọc access log rồi đổi class từng ảnh',
      ],
      answer: [0],
      why: [
        'Đúng: tự chuyển tier theo truy cập thực, không phí retrieval, đọc ngay ở các tier mặc định.',
        'Sai: Flexible phải restore mới đọc được.',
        'Sai: ảnh đọc nhiều sẽ tốn phí retrieval, và chỉ lưu ở một AZ.',
        'Sai: tự xây lại thứ Intelligent-Tiering làm sẵn, tốn công vận hành.',
      ],
    },
    {
      id: 's3-q02',
      domain: 4,
      stem: 'Hồ sơ phải giữ 10 năm, gần như không bao giờ đọc; khi cần, chờ 24 giờ là chấp nhận được. Class nào rẻ nhất đáp ứng?',
      options: [
        'S3 Glacier Instant Retrieval, lấy được ngay lập tức',
        'S3 Glacier Deep Archive',
        'S3 Standard-IA kèm replication sang Region khác',
        'S3 Glacier Flexible Retrieval với Expedited',
      ],
      answer: [1],
      why: [
        'Sai: trả nhiều hơn cho tốc độ không cần.',
        'Đúng: giá lưu thấp nhất, Standard restore trong 12 giờ, đạt yêu cầu 24 giờ.',
        'Sai: đắt hơn nhiều và không yêu cầu bản sao Region.',
        'Sai: giá lưu cao hơn Deep Archive, Expedited không cần thiết.',
      ],
    },
    {
      id: 's3-q03',
      domain: 4,
      stem: 'Ứng dụng ghi hàng triệu file tạm 10 KB vào S3 Standard và xoá sau 7 ngày. Đội đề xuất chuyển sang Standard-IA để giảm chi phí. Nên khuyên gì?',
      options: [
        'Chuyển ngay sang Standard-IA bằng lifecycle vào ngày thứ 1',
        'Chuyển sang Glacier Deep Archive vì giá mỗi GB thấp nhất',
        'Giữ ở Standard và để lifecycle expire sau 7 ngày',
        'Chuyển sang One Zone-IA vì dữ liệu tạm không cần nhiều AZ',
      ],
      answer: [2],
      why: [
        'Sai: IA tính tối thiểu 128 KB và 30 ngày, đắt hơn.',
        'Sai: tối thiểu 180 ngày, metadata phụ trội và phí transition lớn.',
        'Đúng: file nhỏ, sống ngắn hợp nhất với Standard.',
        'Sai: vẫn bị tối thiểu 128 KB và 30 ngày.',
      ],
    },
    {
      id: 's3-q04',
      domain: 2,
      stem: 'Bucket đã chứa 5 triệu object. Yêu cầu: toàn bộ object hiện có và object mới phải có bản sao ở Region khác. Cần làm gì? (Chọn HAI)',
      options: [
        'Bật versioning ở cả hai bucket và tạo rule Cross-Region Replication',
        'Bật S3 Transfer Acceleration cho bucket nguồn',
        'Chạy S3 Batch Replication cho các object đã tồn tại',
        'Đặt lifecycle rule transition sang bucket ở Region đích',
        'Bật Object Lock Compliance ở bucket nguồn',
      ],
      answer: [0, 2],
      why: [
        'Đúng: CRR yêu cầu versioning và lo cho object mới.',
        'Sai: chỉ tăng tốc truyền từ client, không sao chép.',
        'Đúng: live replication không tự copy object cũ.',
        'Sai: lifecycle đổi class trong cùng bucket, không sang bucket khác.',
        'Sai: chống xoá, không tạo bản sao.',
      ],
    },
    {
      id: 's3-q05',
      domain: 1,
      stem: 'Quy định yêu cầu chứng từ không thể bị xoá hay sửa trong 7 năm, kể cả bởi quản trị viên cao nhất. Chọn gì?',
      options: [
        'Bucket policy Deny s3:DeleteObject cho mọi principal trong account',
        'Object Lock Governance mode với thời hạn 7 năm',
        'Bật MFA delete và giữ thiết bị MFA của root trong két',
        'Object Lock Compliance mode với thời hạn 7 năm',
      ],
      answer: [3],
      why: [
        'Sai: người sửa được policy sẽ gỡ được lệnh Deny.',
        'Sai: người có quyền bypass vẫn xoá được.',
        'Sai: root vẫn xoá được khi dùng MFA.',
        'Đúng: không ai, kể cả root, xoá hay rút ngắn được.',
      ],
    },
    {
      id: 's3-q06',
      domain: 1,
      stem: 'Account A lưu báo cáo mã hoá SSE-KMS bằng aws/s3. Account B đã được bucket policy cho GetObject nhưng vẫn bị Access Denied. Sửa thế nào?',
      options: [
        'Mã hoá bằng customer managed key, cho account B dùng key đó',
        'Tắt Block Public Access để account B đọc được object',
        'Thêm ACL public-read cho từng object trong bucket',
        'Bật S3 Bucket Keys cho khoá aws/s3 đang dùng rồi thử lại',
      ],
      answer: [0],
      why: [
        'Đúng: AWS managed key không chia sẻ cross-account; cần customer managed key và key policy, rồi mã hoá lại object cũ.',
        'Sai: đây không phải truy cập public.',
        'Sai: ACL đã tắt mặc định và không cấp quyền KMS.',
        'Sai: Bucket Keys giảm chi phí KMS, không cấp quyền.',
      ],
    },
    {
      id: 's3-q07',
      domain: 3,
      stem: 'Job phân tích đọc hàng chục triệu object SSE-KMS và bị KMS throttle, hoá đơn KMS cũng tăng. Cách ít đổi ứng dụng nhất?',
      options: [
        'Chuyển toàn bộ bucket sang SSE-C và lưu key trong mã nguồn',
        'Bật S3 Bucket Keys và copy lại object cũ để dùng bucket key',
        'Đổi sang DSSE-KMS để KMS chia tải thành hai lớp',
        'Đổi tên mọi object với tiền tố ngẫu nhiên để tăng quota KMS',
      ],
      answer: [1],
      why: [
        'Sai: tự quản key rủi ro lớn, phải đổi mọi request.',
        'Đúng: giảm mạnh số lời gọi tới KMS.',
        'Sai: hai lớp mã hoá làm tăng việc của KMS.',
        'Sai: tiền tố ảnh hưởng tốc độ S3, không ảnh hưởng quota KMS.',
      ],
    },
    {
      id: 's3-q08',
      domain: 1,
      stem: 'Người dùng đã đăng nhập cần tải hoá đơn PDF riêng của mình. Bucket phải giữ private. Cách phù hợp?',
      options: [
        'Đặt object public-read với tên file ngẫu nhiên khó đoán',
        'Tạo IAM user và access key riêng cho từng khách hàng',
        'Backend kiểm tra quyền rồi cấp presigned URL hạn ngắn',
        'Mở bucket policy cho mọi người nhưng chỉ cho phép HTTPS',
      ],
      answer: [2],
      why: [
        'Sai: ai có link đều đọc được mãi.',
        'Sai: không mở rộng được, rủi ro lộ key.',
        'Đúng: tạm thời, đúng một object, bucket không public.',
        'Sai: HTTPS không kiểm soát ai được đọc.',
      ],
    },
    {
      id: 's3-q09',
      domain: 3,
      stem: 'Đội ở Brazil upload file 30 GB về bucket ở Tokyo, chậm và hay đứt giữa chừng. Kết hợp nào giải quyết?',
      options: [
        'CloudFront cache các request PUT tại edge và Standard-IA',
        'Gateway endpoint cho S3 và tăng kích thước EC2 gửi file',
        'S3 Cross-Region Replication từ Tokyo về São Paulo',
        'Transfer Acceleration và multipart upload',
      ],
      answer: [3],
      why: [
        'Sai: upload không được cache, đổi class không giúp.',
        'Sai: gateway endpoint chỉ cho VPC cùng Region.',
        'Sai: replication đi chiều ngược lại sau khi đã upload xong.',
        'Đúng: đi đường mạng AWS từ edge, gửi song song và gửi lại từng part.',
      ],
    },
    {
      id: 's3-q10',
      domain: 3,
      stem: 'Ứng dụng cần khoảng 30.000 GET/giây trên object trong một prefix duy nhất và thỉnh thoảng nhận 503. Nên làm gì?',
      options: [
        'Phân tán object ra nhiều prefix, đọc song song và retry có backoff',
        'Bật versioning để mỗi version chịu một phần tải đọc',
        'Chuyển sang Glacier Instant Retrieval để tăng throughput',
        'Tạo thêm access point, mỗi access point nhân đôi giới hạn',
      ],
      answer: [0],
      why: [
        'Đúng: giới hạn tính theo prefix phân vùng, ít nhất 11.000 GET/giây mỗi prefix.',
        'Sai: version không chia tải.',
        'Sai: class archive không dành cho đọc dày.',
        'Sai: access point là cách quản quyền, không tăng giới hạn prefix.',
      ],
    },
    {
      id: 's3-q11',
      domain: 2,
      stem: 'Nhân viên hay xoá nhầm tài liệu trong một bucket. Cần khôi phục được với ít công sức nhất.',
      options: [
        'Bật SSE-KMS để chỉ người có key mới xoá được',
        'Bật versioning cho bucket',
        'Chuyển object sang Deep Archive vì không xoá được trước 180 ngày',
        'Viết Lambda sao chép bucket sang EBS mỗi giờ',
      ],
      answer: [1],
      why: [
        'Sai: xoá object không cần quyền giải mã.',
        'Đúng: DELETE chỉ thêm delete marker, lấy lại dễ.',
        'Sai: vẫn xoá được, chỉ bị tính phí tối thiểu.',
        'Sai: tốn công, mất dữ liệu giữa hai lần chạy.',
      ],
    },
    {
      id: 's3-q12',
      domain: 4,
      stem: 'Sau khi bật versioning một năm, tiền S3 tăng gấp nhiều lần dù số file hiển thị không đổi nhiều. Cần làm gì? (Chọn HAI)',
      options: [
        'Lifecycle expire noncurrent version sau số ngày phù hợp',
        'Tắt Block Public Access để giảm phí request',
        'Lifecycle huỷ multipart upload dở dang sau vài ngày',
        'Chuyển current version sang Express One Zone',
        'Bật Transfer Acceleration để nén dữ liệu khi upload',
      ],
      answer: [0, 2],
      why: [
        'Đúng: version cũ đang bị tính tiền đầy đủ.',
        'Sai: không liên quan chi phí lưu.',
        'Đúng: part dở dang tốn tiền mà không hiện trong danh sách object.',
        'Sai: giá lưu cao hơn Standard nhiều.',
        'Sai: không nén, còn thêm phí.',
      ],
    },
    {
      id: 's3-q13',
      domain: 1,
      stem: 'Website tĩnh nằm trên S3 phải phục vụ toàn cầu qua HTTPS, người dùng không được truy cập thẳng bucket.',
      options: [
        'Bật static website hosting và mở bucket public cho mọi người đọc',
        'Phát presigned URL 7 ngày cho từng file của trang web',
        'CloudFront với Origin Access Control, bucket giữ private',
        'Dùng access point public đặt trước bucket và tắt cache',
      ],
      answer: [2],
      why: [
        'Sai: người dùng truy cập thẳng bucket, website endpoint chỉ HTTP.',
        'Sai: URL hết hạn, không hợp website.',
        'Đúng: CloudFront lo HTTPS và cache, chỉ distribution đọc được bucket.',
        'Sai: vẫn là public và không có cache toàn cầu.',
      ],
    },
    {
      id: 's3-q14',
      domain: 1,
      stem: 'Một bucket dữ liệu dùng chung cho 30 ứng dụng; bucket policy đã quá dài và khó bảo trì. Nên làm gì?',
      options: [
        'Chép dữ liệu thành 30 bucket giống nhau, mỗi app một cái',
        'Bật ACL lại và cấp quyền trên từng object cho từng app',
        'Gộp 30 ứng dụng vào một IAM role chung có s3:*',
        'Tạo access point cho từng ứng dụng với policy riêng',
      ],
      answer: [3],
      why: [
        'Sai: nhân bản dữ liệu, tốn tiền và lệch nhau.',
        'Sai: ACL khó quản hơn và đã là cách cũ.',
        'Sai: vi phạm least privilege.',
        'Đúng: chia policy theo access point, dữ liệu vẫn một bản.',
      ],
    },
    {
      id: 's3-q15',
      domain: 4,
      stem: 'Viện nghiên cứu chia sẻ bộ dữ liệu bản đồ 200 TB trong S3 cho các trường có account AWS riêng. Viện chỉ muốn trả tiền lưu trữ. Làm gì?',
      options: [
        'Bật Requester Pays và cấp quyền đọc cho account của các trường',
        'Phát presigned URL do viện ký cho từng file và gửi cho các trường',
        'Mở bucket public cho mọi người và bật Requester Pays để họ tự trả',
        'Replicate toàn bộ dữ liệu sang một bucket riêng cho từng trường',
      ],
      answer: [0],
      why: [
        'Đúng: người tải trả request và data transfer, viện trả lưu trữ.',
        'Sai: request ký bằng credential của viện thì viện vẫn là bên chịu phí.',
        'Sai: bucket Requester Pays không cho truy cập ẩn danh.',
        'Sai: viện phải trả thêm nhiều bản lưu và phí replication.',
      ],
    },
  ],
};
