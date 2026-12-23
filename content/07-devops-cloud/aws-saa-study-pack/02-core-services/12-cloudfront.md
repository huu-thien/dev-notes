---
title: "Amazon CloudFront"
status: done
---

# Amazon CloudFront

> [!summary] Tóm tắt 30 giây
> - CloudFront là **CDN**: cache nội dung ở edge location gần người dùng, giảm độ trễ và tải lên origin. Phục vụ cả nội dung động và API.
> - Origin: S3, ALB hoặc HTTP server bất kỳ, và **VPC origin** (ALB/NLB/EC2 trong private subnet).
> - S3 private thì dùng **OAC**. OAI là cơ chế cũ.
> - Nội dung trả phí: **signed URL** hoặc **signed cookies**.
> - Certificate ACM cho custom domain của CloudFront phải ở **us-east-1**.

## Mục lục

- [1. CDN hoạt động thế nào](#1-cdn-hoạt-động-thế-nào)
- [2. Origin](#2-origin)
- [3. Cache behavior, cache key và TTL](#3-cache-behavior-cache-key-và-ttl)
- [4. Bảo vệ nội dung](#4-bảo-vệ-nội-dung)
- [5. Chạy code ở edge](#5-chạy-code-ở-edge)
- [6. Giới hạn, giá và so sánh](#6-giới-hạn-giá-và-so-sánh)
- [7. Tình huống thiết kế](#7-tình-huống-thiết-kế)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. CDN hoạt động thế nào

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

DNS đưa người dùng tới edge gần (độ trễ thấp), TLS kết thúc tại edge, và kết nối tới origin được tái sử dụng trên mạng backbone AWS. Vì vậy cả request **không cache được** cũng thường nhanh hơn.

CloudFront **không** giải quyết: định tuyến người dùng giữa các region (Route 53, Global Accelerator), query database chậm, hay tính toán nặng ở mỗi request.

## 2. Origin

| Origin | Dùng khi | Lưu ý |
|---|---|---|
| S3 bucket (REST endpoint) | File tĩnh, video, SPA | Giữ bucket private, cấp quyền bằng OAC |
| S3 website endpoint | Cần tính năng website (redirect, index theo thư mục) | Là custom origin, bucket phải public, không dùng OAC |
| ALB / EC2 / server ngoài AWS | Web động, API | Custom origin |
| **VPC origin** | ALB, NLB, EC2 ở private subnet | Origin không cần public IP. Đơn giản và chặt hơn cách lọc IP |
| Origin group | Failover | Primary lỗi (theo status code đã chọn) thì sang secondary, chỉ cho GET/HEAD/OPTIONS |

Một distribution có tới 100 origin và 75 cache behavior (mặc định), chọn origin theo path:

```mermaid
flowchart LR
    U[Client] --> CF[CloudFront]
    CF -->|/static/*| S3[S3 private qua OAC]
    CF -->|/api/*| ALB[ALB qua VPC origin]
    CF -->|mặc định| S3
```

## 3. Cache behavior, cache key và TTL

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

## 4. Bảo vệ nội dung

### 4.1 OAC cho S3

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

### 4.2 Signed URL và signed cookies

| | Signed URL | Signed cookies |
|---|---|---|
| Phạm vi | một URL (hoặc pattern với custom policy) | nhiều file |
| Dùng khi | link tải một file | cả khoá học, HLS nhiều segment |
| URL thay đổi | có | không |

Ký bằng private key, CloudFront kiểm bằng public key trong **key group**. Policy đặt được thời hạn và dải IP. Khác với **S3 presigned URL**: presigned đi thẳng tới S3 với quyền của người ký, còn signed URL của CloudFront đi qua edge.

### 4.3 HTTPS, WAF, địa lý

- Viewer protocol policy: `redirect-to-https`. Origin protocol policy đặt riêng.
- Custom domain cần certificate ACM ở **us-east-1**.
- **AWS WAF** gắn vào distribution (SQLi, XSS, rate-based rule). **Shield Standard** có sẵn miễn phí.
- **Geo restriction**: allowlist hoặc blocklist quốc gia.
- **Field-level encryption**: mã hoá riêng vài trường nhạy cảm ngay tại edge.
- Ép traffic chỉ đi qua CloudFront với ALB public: security group chỉ cho managed prefix list của CloudFront và kiểm một custom header bí mật. VPC origin giải quyết gọn hơn.

## 5. Chạy code ở edge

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

**KeyValueStore** cho Functions đọc cấu hình (ví dụ bảng redirect) mà không phải deploy lại.

## 6. Giới hạn, giá và so sánh

| Giới hạn (mặc định) | Giá trị |
|---|---|
| File cache được lớn nhất | 50 GB |
| Origin response timeout | 1 đến 120 giây (tăng được) |
| Throughput mỗi distribution | 150 Gbps, 250.000 request/giây (tăng được) |

Giá: trả theo dùng (data transfer ra và request, chọn **price class** để bớt region đắt) hoặc **flat-rate pricing plan** (Free, Pro, Business, Premium) gộp CDN, WAF, DNS... theo tháng. Data transfer từ origin AWS vào CloudFront không tính phí.

| Dịch vụ | Làm gì | Giao thức | IP cố định |
|---|---|---|---|
| CloudFront | Cache và tăng tốc | HTTP, HTTPS, WebSocket, gRPC | Không (trừ khi mua Anycast static IP) |
| Global Accelerator | Đưa traffic vào backbone AWS, không cache, failover region nhanh | TCP, UDP | 2 IP anycast |
| Route 53 | DNS và routing policy | DNS | Không áp dụng |

Chi tiết: [so sánh CloudFront, Route 53, Global Accelerator](../04-comparison-guides/05-cloudfront-vs-route53-vs-global-accelerator.md).

## 7. Tình huống thiết kế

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

## 8. Lỗi thường gặp

- ❌ Bật public bucket "cho dễ". ✅ Private bucket cộng OAC, giữ Block Public Access.
- ❌ Forward mọi header và cookie vào cache key, hit ratio gần 0. ✅ Chỉ đưa vào key thứ làm response khác đi.
- ❌ Cache response theo người dùng mà không đưa định danh vào key: lộ dữ liệu người này cho người khác. ✅ Tắt cache cho path đó.
- ❌ Xin certificate ở `ap-southeast-1` rồi không chọn được trong CloudFront. ✅ us-east-1.
- ❌ Mỗi lần deploy invalidate `/*`. ✅ Tên file có hash, chỉ invalidate HTML.
- ❌ Đặt CloudFront trước API báo cáo có tham số ngẫu nhiên để "chữa chậm". ✅ Tối ưu query hoặc dùng [ElastiCache](./16-elasticache-and-purpose-built-databases.md).

## 9. Câu hỏi phỏng vấn

> [!question]- Người dùng vẫn thấy bản cũ sau deploy, vì sao?
> Object còn TTL ở edge hoặc trong browser. Invalidation chỉ xoá ở CloudFront, không xoá cache của browser. Giải pháp bền: asset có hash trong tên, HTML đặt TTL ngắn.

> [!question]- Phục vụ SPA từ S3 private, refresh trang `/orders/1` bị 403, sửa thế nào?
> S3 REST endpoint không biết route phía client. Dùng CloudFront Function rewrite về `/index.html`, hoặc custom error response trả `/index.html`. Cách rewrite gọn hơn vì không biến mọi lỗi 403 của API thành 200.

> [!question]- Cần IP tĩnh và giao thức UDP cho game toàn cầu?
> Global Accelerator, không phải CloudFront.

## Tham khảo

- [CloudFront Developer Guide](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Introduction.html)
- [CloudFront quotas](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html)
- [Restrict access to an S3 origin](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html)
- [Flat-rate pricing plans](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html)

---

← [11. SQS, SNS, EventBridge](./11-sqs-sns-eventbridge.md) · [13. CloudWatch, CloudTrail, Config](./13-cloudwatch-cloudtrail-config.md) →
