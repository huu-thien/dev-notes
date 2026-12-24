---
title: "Amazon CloudFront: cache key, TTL và bảo vệ origin"
status: done
---

# Amazon CloudFront: cache key, TTL và bảo vệ origin

> [!summary]
> CloudFront đặt một lớp máy chủ gần người dùng, trả lời thay origin khi có thể. Hiệu quả của nó phụ thuộc gần như hoàn toàn vào **cache key**: hai request được coi là giống nhau khi nào. Key quá chi tiết thì không bao giờ trúng cache. Key thiếu một thành phần thì người này nhận nội dung của người kia.

## Mục lục

- [Vì sao nhanh hơn](#vì-sao-nhanh-hơn)
- [Cache key](#cache-key)
- [Origin](#origin)
- [Bảo vệ nội dung](#bảo-vệ-nội-dung)
- [Chạy code ở edge](#chạy-code-ở-edge)
- [Giới hạn và giá](#giới-hạn-và-giá)
- [Tình huống thiết kế](#tình-huống-thiết-kế)
- [Gỡ lỗi](#gỡ-lỗi)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Vì sao nhanh hơn

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant E as Edge location
    participant R as Regional edge cache
    participant O as Origin
    U->>E: GET /logo.png
    alt Cache hit ở edge
        E-->>U: Trả ngay
    else Miss
        E->>R: Hỏi cache vùng
        alt Miss tiếp
            R->>O: Lấy từ origin qua mạng AWS
            O-->>R: 200 kèm Cache-Control
        end
        R-->>E: Object
        E-->>U: Object
    end
```

Người dùng ở Hà Nội, origin ở Virginia, mỗi vòng đi về khoảng 220 ms. Mở kết nối HTTPS mới cần một vòng cho TCP, một vòng cho TLS 1.3, một vòng cho request, tổng cộng 660 ms trước byte đầu tiên. Có edge ở Hà Nội thì ba vòng đó chỉ đi vài mili giây.

Kể cả khi **không cache được**, vẫn có lợi: edge giữ sẵn kết nối tới origin, nên bắt tay TCP và TLS diễn ra ở gần, chỉ còn một vòng xa cho request thật. Từ khoảng 660 xuống còn khoảng 230 ms. Đó là lý do đặt CloudFront trước cả API động.

Giữa edge và origin có regional edge cache lớn hơn, giữ những object ít được xem. **Origin Shield** thêm một tầng nữa ở một Region cố định, gom mọi lượt miss trên thế giới lại một chỗ, có ích khi origin yếu hoặc tính tiền theo lần đọc.

CloudFront không làm truy vấn chậm chạy nhanh hơn, và không chọn Region cho người dùng.

## Cache key

Mặc định key gồm tên domain của distribution và đường dẫn. Mọi thứ khác (query string, header, cookie) chỉ vào key khi bạn khai báo trong **cache policy**.

Đưa `User-Agent` vào key: có hàng nghìn chuỗi khác nhau, mỗi chuỗi một bản cache, và hit ratio gần 0. Đưa cookie phiên vào key: mỗi người một bản, cũng gần 0. Ngược lại, trả giá tiền theo quốc gia mà quên đưa `CloudFront-Viewer-Country` vào key thì người ở Pháp thấy giá của người Việt vừa xem trước đó.

Origin thường vẫn cần vài header đó mà không muốn tách cache. Đó là việc của **origin request policy**: gửi tới origin nhưng không đưa vào key. Tách được hai việc này là hiểu được phần khó nhất của CloudFront.

Ba loại policy tách bạch:

- **Cache policy**: cái gì nằm trong **cache key** (path, query string, header, cookie) và TTL. Cache key càng nhiều biến thì hit ratio càng thấp.
- **Origin request policy**: gửi thêm gì tới origin mà không đưa vào cache key.
- **Response headers policy**: thêm CORS, HSTS, CSP vào response.

TTL: CloudFront tôn trọng `Cache-Control`/`Expires` của origin trong khoảng min và max TTL của cache policy. Managed policy `CachingOptimized` có default TTL 24 giờ, `CachingDisabled` dùng cho API động.

| Nội dung | Cấu hình |
|---|---|
| Asset có hash trong tên (`app.3f2a.js`) | `Cache-Control: public, max-age=31536000, immutable` |
| `index.html` | `max-age=0` hoặc rất ngắn |
| API theo người dùng | `CachingDisabled` và forward `Authorization` |
| Danh mục sản phẩm | vài phút |

### Invalidation

```bash
aws cloudfront create-invalidation --distribution-id EXXXXXXXXXXXXX --paths "/index.html" "/assets/*"
```

1.000 path đầu mỗi tháng miễn phí, sau đó tính tiền theo path (wildcard `/*` tính là một path). Cũng có thể invalidate theo **cache tag**. Cách tốt hơn cho deploy là **đổi tên file** (versioning).

Query string rác như `utm_source`, `fbclid` cũng làm vỡ cache. Dùng danh sách cho phép (chỉ `page`, `category`), đừng chọn "All".

### TTL do ai quyết định

Origin gửi `Cache-Control`, và cache policy đặt khoảng min, max. Origin gửi `max-age=60` mà min TTL là 3600 thì kết quả là 3600. Origin gửi `no-store` nhưng min TTL lớn hơn 0 thì CloudFront **vẫn cache**. Bẫy này từng làm lộ dữ liệu cá nhân của nhiều trang. Path trả dữ liệu theo người dùng phải dùng `CachingDisabled`.

`s-maxage` áp riêng cho CDN: `max-age=0, s-maxage=3600` cho CloudFront giữ một giờ còn trình duyệt luôn hỏi lại. Bạn invalidate được CloudFront, không bao giờ invalidate được trình duyệt của khách, nên công thức này rất hữu dụng cho HTML.

Hết TTL không có nghĩa là tải lại toàn bộ. CloudFront hỏi origin bằng `If-None-Match`, và nhận `304` không có body nếu nội dung chưa đổi. Thêm `stale-while-revalidate` thì người dùng nhận bản cũ ngay trong lúc CloudFront lấy bản mới, `stale-if-error` thì trả bản cũ khi origin sập.

Lỗi cũng được cache. Origin trả 404 hay 503 thì CloudFront giữ 10 giây theo mặc định. Deploy sai thứ tự (HTML lên trước asset) tạo ra 404 được cache cho những người vào đầu tiên. Luôn đưa asset lên trước.

## Origin

| Origin | Dùng khi | Lưu ý |
|---|---|---|
| S3 bucket (REST endpoint) | File tĩnh, video, SPA | Giữ bucket private, cấp quyền bằng OAC |
| S3 website endpoint | Cần tính năng website (redirect, index theo thư mục) | Là custom origin, bucket phải public, không dùng OAC |
| ALB / EC2 / server ngoài AWS | Web động, API | Custom origin |
| **VPC origin** | ALB, NLB, EC2 ở private subnet | Origin không cần public IP. Đơn giản và chặt hơn cách lọc IP |
| Origin group | Failover | Primary lỗi (theo status code đã chọn) thì sang secondary, chỉ cho GET/HEAD/OPTIONS |

```mermaid
flowchart LR
    U[Client] --> CF[CloudFront]
    CF -->|/static/*| S3[S3 private qua OAC]
    CF -->|/api/*| ALB[ALB qua VPC origin]
    CF -->|mặc định| S3
```

Vấn đề của origin public là kẻ tấn công gọi thẳng, bỏ qua WAF đặt ở CloudFront. **VPC origin** cho ALB hoàn toàn nằm trong private subnet nên không có gì để gọi thẳng. Với ALB public cũ, giới hạn SG theo managed prefix list của CloudFront là *chưa đủ*, vì ai cũng tạo được một distribution trỏ vào ALB của bạn. Phải kèm header bí mật và cho ALB từ chối request thiếu header đó.

**Origin group** chuyển sang origin phụ khi origin chính trả mã lỗi đã chọn, chỉ với GET, HEAD, OPTIONS. Nó thử origin chính ở *mỗi request*, nên khi origin chính treo thì mỗi lượt miss phải chờ hết timeout. Giảm connection timeout và số lần thử (mặc định 10 giây nhân 3 lần).

## Bảo vệ nội dung

### OAC cho S3

Origin Access Control ký request tới S3 bằng SigV4, hỗ trợ SSE-KMS, mọi region và cả PUT/POST. **OAI** là cách cũ, không nên dùng cho thiết kế mới.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Service": "cloudfront.amazonaws.com" },
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::example-assets/*",
    "Condition": {
      "StringEquals": {
        "AWS:SourceArn": "arn:aws:cloudfront::123456789012:distribution/EXXXXXXXXXXXXX"
      }
    }
  }]
}
```

Object mã hoá bằng customer managed key thì key policy phải cho `cloudfront.amazonaws.com` quyền `kms:Decrypt`.

Điều kiện `AWS:SourceArn` không phải phần thừa. Bỏ nó thì *mọi* distribution của mọi account AWS đều đọc được bucket của bạn, đây là bài toán confused deputy trong [bài IAM](../01-foundation/02-iam-basics.md).

Không cấp `s3:ListBucket` thì file không tồn tại trả về 403 chứ không phải 404. Đây là lý do SPA báo 403 khi refresh ở `/orders/1`.

### Signed URL và signed cookies

| | Signed URL | Signed cookies |
|---|---|---|
| Phạm vi | một URL (hoặc pattern với custom policy) | nhiều file |
| Dùng khi | link tải một file | cả khoá học, HLS nhiều segment |
| URL thay đổi | có | không |

Ký bằng private key, CloudFront kiểm bằng public key trong **key group**. Policy đặt được thời hạn và dải IP. Khác với **S3 presigned URL**: presigned đi thẳng tới S3 với quyền của người ký, còn signed URL của CloudFront đi qua edge.

Chữ ký được kiểm tại edge trước khi tra cache, nên nội dung trả tiền vẫn cache chung được cho mọi người. Đó là khác biệt lớn so với S3 presigned URL, vốn đi thẳng tới S3 mỗi lần.

### HTTPS, WAF, địa lý

- Viewer protocol policy: `redirect-to-https`. Origin protocol policy đặt riêng.
- Custom domain cần certificate ACM ở **us-east-1**.
- **AWS WAF** gắn vào distribution (SQLi, XSS, rate-based rule). **Shield Standard** có sẵn miễn phí.
- **Geo restriction**: allowlist hoặc blocklist quốc gia.
- **Field-level encryption**: mã hoá riêng vài trường nhạy cảm ngay tại edge.
- Ép traffic chỉ đi qua CloudFront với ALB public: security group chỉ cho managed prefix list của CloudFront và kiểm một custom header bí mật. VPC origin giải quyết gọn hơn.

## Chạy code ở edge

| | CloudFront Functions | Lambda@Edge |
|---|---|---|
| Ngôn ngữ | JavaScript | Node.js, Python |
| Điểm chạy | viewer request/response | viewer và origin request/response |
| Thời gian, kích thước | dưới 1 ms, code tối đa 10 KB | tối đa 30 giây |
| Dùng cho | rewrite URL, header, redirect, kiểm token đơn giản | gọi network, đổi origin, xử lý phức tạp |

```js
// CloudFront Functions: trỏ /docs/ tới /docs/index.html
function handler(event) {
  var request = event.request;
  if (request.uri.endsWith('/')) request.uri += 'index.html';
  return request;
}
```

CloudFront Functions chạy ở mọi request, kể cả khi trúng cache, nên phải cực nhanh và rẻ. Nó rất hợp để **chuẩn hoá cache key**: sắp xếp query string, đổi `Accept-Language` dài dòng thành `vi` hoặc `en`. Lambda@Edge ở *origin request* thì chỉ chạy khi miss, và kết quả của nó được cache, nên hợp với việc nặng như resize ảnh.

Function Lambda@Edge phải tạo ở `us-east-1`, và log nằm ở Region gần *nơi nó chạy*. Không thấy log thì đổi Region trong console trước khi kết luận là nó không chạy.

## Giới hạn và giá

| Giới hạn (mặc định) | Giá trị |
|---|---|
| File cache được lớn nhất | 50 GB |
| Origin response timeout | 1 đến 120 giây (tăng được) |
| Throughput mỗi distribution | 150 Gbps, 250.000 request/giây (tăng được) |

Dữ liệu từ origin AWS vào CloudFront miễn phí, nên với S3 nhiều lượt tải, đặt CloudFront phía trước thường *giảm* tổng chi phí so với trả thẳng từ S3. Ngoài trả theo lượng dùng còn có các gói giá cố định theo tháng gộp cả WAF và DNS, hợp với trang sợ hoá đơn đột biến do bị tấn công.

| Dịch vụ | Làm gì | Giao thức | IP cố định |
|---|---|---|---|
| CloudFront | Cache và tăng tốc | HTTP, HTTPS, WebSocket, gRPC | Không (trừ khi mua Anycast static IP) |
| Global Accelerator | Đưa traffic vào backbone AWS, không cache, failover region nhanh | TCP, UDP | 2 IP anycast |
| Route 53 | DNS và routing policy | DNS | Không áp dụng |

## Tình huống thiết kế

### Video khoá học trả phí cho học viên nhiều nước

1. Video HLS nằm trong S3 private, distribution dùng OAC.
2. Backend xác thực học viên rồi phát **signed cookies** có hạn, vì một bài gồm rất nhiều segment.
3. Path `/public/*` không yêu cầu chữ ký, `/courses/*` yêu cầu trusted key group.
4. WAF rate-based rule chống cào nội dung, geo restriction nếu có giới hạn bản quyền.

### Trang thương mại điện tử: danh mục cache được, giỏ hàng thì không

| Path | Cache policy | Origin request |
|---|---|---|
| `/assets/*` | CachingOptimized, TTL dài | tối thiểu |
| `/api/catalog/*` | TTL vài phút, key gồm query `page`, `category` | tối thiểu |
| `/api/cart/*` | CachingDisabled | forward `Authorization`, cookie |

### Failover khi origin chính lỗi

```mermaid
flowchart LR
    CF[CloudFront] --> OG{Origin group}
    OG -->|primary| A[S3 region A]
    OG -->|khi 5xx hoặc 403 404 đã chọn| B[S3 region B qua CRR]
```

Origin failover chỉ xử lý request đọc. Ghi đa region cần giải pháp khác.

```yaml
# Trích cache behavior trong DistributionConfig
CacheBehaviors:
  - PathPattern: /api/cart/*
    TargetOriginId: alb
    ViewerProtocolPolicy: https-only
    AllowedMethods: [GET, HEAD, OPTIONS, PUT, POST, PATCH, DELETE]
    CachePolicyId: 4135ea2d-6df8-44a3-9df3-4b5a84be39ad        # CachingDisabled
    OriginRequestPolicyId: b689b0a8-53d0-40ab-baf2-68738e2966ac # AllViewerExceptHostHeader
```

## Gỡ lỗi

Đọc header `X-Cache` trong response trước tiên:

| Thấy | Nghĩa là |
|---|---|
| `Hit from cloudfront`, có `Age` | Trả từ cache, `Age` là số giây đã nằm đó |
| `Miss from cloudfront` lặp lại với cùng URL | Key có thành phần thay đổi mỗi lần, hoặc origin gửi `no-cache`, `private` |
| `RefreshHit from cloudfront` | Hết TTL, đã hỏi lại origin và nội dung chưa đổi |
| `Error from cloudfront` | Lỗi, có thể là lỗi được cache |
| `502` ngay sau khi thêm origin | Chứng chỉ của origin sai tên hoặc hết hạn |
| `504` | Origin không trả lời kịp, SG chặn CloudFront |

Hai lỗi cấu hình hay gặp nữa: chứng chỉ ACM không nằm ở `us-east-1` nên không chọn được, và gửi nguyên header `Host` của người xem tới API Gateway hoặc S3 nên bị 403. Trường hợp sau dùng policy `AllViewerExceptHostHeader`.

## Câu hỏi phỏng vấn

> [!question]- Hit ratio chỉ 5%, điều tra thế nào?
> Xem cache policy có đưa cookie, `User-Agent`, `Authorization` hay toàn bộ query string vào key không. Xem origin gửi `Cache-Control` gì và TTL có quá ngắn không. Báo cáo cache statistics và popular objects cho biết path nào kéo tỉ lệ xuống.

> [!question]- Người dùng vẫn thấy bản cũ sau deploy?
> Có hai cache: edge và trình duyệt. Invalidation chỉ xoá ở edge. Cách bền là asset có hash trong tên với TTL một năm, HTML dùng `max-age=0` kèm `s-maxage`.

> [!question]- Refresh `/orders/1` của SPA bị 403, sửa thế nào?
> S3 không có object đó. Dùng CloudFront Function đổi URI không có đuôi file thành `/index.html`. Cách custom error response cũng chạy, nhưng áp cho cả distribution nên biến 403 thật của API thành trang HTML mã 200.

> [!question]- API không cache được thì đặt CloudFront làm gì?
> TCP và TLS kết thúc gần người dùng, kết nối tới origin dùng lại, WAF và Shield chặn ở edge, và che được origin.

> [!question]- Signed URL hay signed cookies?
> Một file thì URL. Nhiều file như các đoạn HLS thì cookies, vì không phải ký lại từng đường dẫn trong playlist.

## Tham khảo

- [CloudFront Developer Guide](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Introduction.html)
- [CloudFront quotas](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html)
- [Restrict access to an S3 origin](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html)
- [Flat-rate pricing plans](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html)

---

← [11. SQS, SNS, EventBridge](./11-sqs-sns-eventbridge.md) · [13. CloudWatch, CloudTrail, Config](./13-cloudwatch-cloudtrail-config.md) →
- [Understand the cache key](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/understanding-the-cache-key.html)
- [Manage how long content stays in the cache](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Expiration.html)

---

← [11. SQS, SNS, EventBridge](./11-sqs-sns-eventbridge.md) · [13. CloudWatch, CloudTrail, Config](./13-cloudwatch-cloudtrail-config.md) →
