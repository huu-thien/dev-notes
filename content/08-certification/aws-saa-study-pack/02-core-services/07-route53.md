---
title: Amazon Route 53
status: done
---

# Amazon Route 53

> [!summary] Tóm tắt 30 giây
> - DNS managed (kèm đăng ký domain và health check), SLA 100%. Nó trả lời "đi đâu", **không** chuyển tiếp traffic.
> - **Alias record** trỏ được zone apex tới AWS resource, truy vấn miễn phí; **CNAME** không đặt được ở apex.
> - Routing policy: Simple, Weighted, Latency, Failover, Geolocation, Geoproximity, Multivalue, IP-based, và AZ-affinity (mới).
> - DNS failover bị giới hạn bởi **TTL và cache phía client**, không tức thì như load balancer.
> - Private hosted zone cho DNS trong VPC; **Resolver endpoint** cho DNS hybrid.

## Mục lục

- [Mục tiêu học](#mục-tiêu-học)
- [DNS hoạt động ra sao](#dns-hoạt-động-ra-sao)
- [Hosted zone và record](#hosted-zone-và-record)
- [Alias và CNAME](#alias-và-cname)
- [Routing policy](#routing-policy)
- [Health check và failover](#health-check-và-failover)
- [Resolver và DNS hybrid](#resolver-và-dns-hybrid)
- [Tính năng liên quan](#tính-năng-liên-quan)
- [Route 53, CloudFront, Global Accelerator, ELB](#route-53-cloudfront-global-accelerator-elb)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Exam focus](#exam-focus)
- [Mini scenarios](#mini-scenarios)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)

## Mục tiêu học

- Chọn đúng routing policy theo mục đích.
- Thiết kế failover đa Region và hiểu giới hạn của nó.
- Phân biệt vai trò Route 53 với ELB, CloudFront, Global Accelerator.

## DNS hoạt động ra sao

```mermaid
sequenceDiagram
  participant C as Client
  participant R as Recursive resolver
  participant N as Route 53 name server
  participant A as Ung dung
  C->>R: api.example.com la gi?
  R->>N: hoi authoritative (neu cache het han)
  N-->>R: tra loi theo routing policy, kem TTL
  R-->>C: dia chi IP
  C->>A: ket noi truc tiep, khong qua Route 53
```

**TTL**: thời gian resolver được cache câu trả lời. TTL thấp (60 s) đổi hướng nhanh nhưng nhiều truy vấn (tốn tiền hơn); TTL cao thì ngược lại. Trước khi migration, **hạ TTL trước** ít nhất một chu kỳ TTL cũ.

## Hosted zone và record

| Loại hosted zone | Phân giải từ | Dùng cho |
|---|---|---|
| Public | Internet | Website, API công khai |
| Private | Các VPC được associate (cả cross-account) | Tên nội bộ |

Trùng tên public và private (**split-horizon**): trong VPC ưu tiên private zone.

| Record | Ý nghĩa |
|---|---|
| A / AAAA | Tên → IPv4 / IPv6 |
| CNAME | Tên → tên khác |
| MX, TXT | Mail; xác minh domain, SPF, DKIM |
| NS, SOA | Uỷ quyền và thông tin zone |
| CAA | CA nào được cấp chứng chỉ |
| SRV, PTR, HTTPS/SVCB... | Trường hợp chuyên biệt |

Dùng được domain đăng ký ở nơi khác: tạo hosted zone rồi đổi name server ở registrar.

## Alias và CNAME

| Tiêu chí | Alias | CNAME |
|---|---|---|
| Ở zone apex (`example.com`) | Được | **Không** |
| Trỏ tới | AWS resource được hỗ trợ, hoặc record cùng zone | Bất kỳ tên DNS nào |
| Phí truy vấn tới AWS resource | Miễn phí | Tính phí |
| TTL | Theo resource đích, không tự đặt | Tự đặt |
| Phản ứng khi IP đích đổi | Tự động | Qua phân giải thêm |

Đích alias gồm: CloudFront, ELB (ALB/NLB/CLB), API Gateway custom domain, S3 static website (tên bucket trùng tên record), Global Accelerator, VPC interface endpoint, Elastic Beanstalk, App Runner, AppSync, OpenSearch, record khác cùng zone. **Không** alias được tới DNS name của EC2 instance hay RDS.

```json
{
  "Name": "example.com",
  "Type": "A",
  "AliasTarget": {
    "HostedZoneId": "Z2FDTNDATAQYW2",
    "DNSName": "d111111abcdef8.cloudfront.net",
    "EvaluateTargetHealth": false
  }
}
```

(`Z2FDTNDATAQYW2` là hosted zone ID cố định công khai cho mọi alias tới CloudFront.)

## Routing policy

| Policy | Trả lời dựa trên | Use case |
|---|---|---|
| **Simple** | Một record, có thể nhiều giá trị, không health check | Một resource |
| **Weighted** | Trọng số 0–255 | Canary, blue/green, A/B |
| **Latency** | Region có độ trễ thấp nhất với người dùng | Multi-Region active-active |
| **Failover** | Primary khoẻ thì primary, không thì secondary | DR active-passive |
| **Geolocation** | Vị trí người dùng (châu lục/quốc gia/bang) | Tuân thủ, ngôn ngữ, giới hạn phân phối |
| **Geoproximity** | Khoảng cách tới resource, chỉnh bằng **bias** | Dịch dần vùng phục vụ |
| **Multivalue answer** | Tối đa 8 record khoẻ, ngẫu nhiên | Phân tải DNS đơn giản |
| **IP-based** | CIDR nguồn do bạn khai báo | Định tuyến theo ISP/mạng công ty |
| **AZ-affinity** | Resource cùng AZ / Region với nơi truy vấn, tự lùi ra mức rộng hơn | Giữ traffic trong AZ (private zone) |

Lưu ý:

- **Geolocation**: luôn tạo record **Default**, nếu không người dùng không khớp sẽ nhận "no answer".
- **Latency ≠ gần nhất về địa lý** — dựa trên số đo mạng.
- **Weighted** với trọng số 0 = không nhận traffic (trừ khi tất cả đều 0).
- Kết hợp được nhiều tầng: ví dụ Latency ở tầng ngoài, mỗi Region lại Weighted. **Traffic Flow** cho phép vẽ cây policy này.

```mermaid
flowchart TB
  Q["api.example.com"] --> L{"Latency"}
  L --> US["us-east-1: Failover"]
  L --> AP["ap-southeast-1: Failover"]
  AP --> P["ALB primary (healthy)"]
  AP --> S["S3 trang bao tri (secondary)"]
```

## Health check và failover

| Loại health check | Theo dõi |
|---|---|
| Endpoint public | HTTP/HTTPS/TCP tới IP hoặc domain, từ nhiều vị trí toàn cầu, tuỳ chọn tìm chuỗi trong body |
| Endpoint private | Resource trong VPC hoặc on-premises, chạy từ nguồn đặt trong VPC của bạn (tính năng mới) |
| Calculated | Kết hợp nhiều health check (AND/OR/N trong M) |
| CloudWatch alarm | Theo alarm — cách cổ điển cho tài nguyên private |
| ARC routing control | Công tắc on/off điều khiển failover chủ động |

- Chu kỳ 30 s (mặc định) hoặc 10 s (tính phí thêm); ngưỡng số lần lỗi mặc định 3.
- Với alias tới ELB, bật **Evaluate Target Health** thay vì tạo health check riêng.
- Thời gian failover ≈ phát hiện (chu kỳ × ngưỡng) + TTL còn lại trong cache.
- **Active-active**: Weighted/Latency + health check. **Active-passive**: Failover.
- **Application Recovery Controller (ARC)**: routing control cho failover do con người quyết định, readiness check, **zonal shift** rút traffic khỏi một AZ.

> Nên failover bằng **data plane** (health check đã cấu hình sẵn, ARC) thay vì sửa record lúc sự cố: API thay đổi DNS (control plane) đặt tại một Region. AWS đã thêm tuỳ chọn *accelerated recovery* cho public zone để khôi phục control plane nhanh hơn.

## Resolver và DNS hybrid

```mermaid
flowchart LR
  subgraph VPC
    E["EC2"] --> RV["Route 53 Resolver"]
    OUT["Outbound endpoint"]
    IN["Inbound endpoint"]
  end
  RV --> OUT -->|"rule corp.example.com"| OP["DNS on-premises"]
  OP -->|"truy van ten AWS noi bo"| IN --> RV
```

- **Inbound endpoint**: on-premises hỏi được tên trong private hosted zone.
- **Outbound endpoint + rule**: VPC chuyển tiếp domain nội bộ về DNS công ty.
- Chia sẻ rule qua AWS RAM; **Route 53 Profiles** áp một bộ private zone, rule, firewall cho nhiều VPC/account.
- **Resolver DNS Firewall**: chặn truy vấn domain độc hại, chống exfiltration qua DNS.
- **Global Resolver** (GA 03/2026): resolver anycast reachable từ Internet cho client ngoài VPC.

## Tính năng liên quan

- **DNSSEC signing** cho public zone (khoá KSK nằm trong KMS).
- **Query logging**: public zone ra CloudWatch Logs; Resolver query logging cho VPC.
- **Domain registration**: đăng ký, gia hạn, transfer lock.

## Route 53, CloudFront, Global Accelerator, ELB

| | Route 53 | CloudFront | Global Accelerator | ELB |
|---|---|---|---|---|
| Tầng | DNS | CDN HTTP(S) | Mạng anycast TCP/UDP | L4/L7 trong một Region |
| Traffic đi qua | Không | Có, có cache | Có, không cache | Có |
| IP tĩnh | — | Có tuỳ chọn anycast static IP | **2 anycast IPv4** | NLB (mỗi AZ) |
| Failover | Theo TTL | Origin failover | Dưới một phút, không phụ thuộc DNS | Gần tức thì giữa target |

So sánh sâu: [CloudFront vs Route 53 vs Global Accelerator](../04-comparison-guides/05-cloudfront-vs-route53-vs-global-accelerator.md).

## Lỗi thường gặp

❌ CNAME cho `example.com`.
✅ Alias A/AAAA.

❌ Dùng Multivalue answer thay load balancer.
✅ Client tự chọn IP, không cân bằng theo tải. Dùng [ELB](./08-elb-and-auto-scaling.md).

❌ Failover record với TTL 86400 rồi kỳ vọng DR trong vài phút.
✅ TTL thấp (60 s) và có health check.

❌ Health check public trỏ thẳng instance private.
✅ Dùng private endpoint health check, CloudWatch alarm, hoặc Evaluate Target Health của ELB.

❌ Geolocation không có record Default.
✅ Luôn có Default.

❌ Secondary không được kiểm tra.
✅ Diễn tập failover, đảm bảo secondary đủ capacity.

## Exam focus

### Must know for exam

- Chọn policy: canary → Weighted; nhanh nhất → Latency; DR → Failover; theo quốc gia → Geolocation; dịch vùng bằng bias → Geoproximity.
- Alias ở zone apex, miễn phí tới AWS resource.
- Private hosted zone + `enableDnsSupport`/`enableDnsHostnames`.
- Resolver inbound/outbound cho hybrid DNS.

### Important

- Health check theo CloudWatch alarm cho tài nguyên private.
- DNS cache khiến failover không tức thì; cần IP tĩnh và failover nhanh → Global Accelerator.

### Nice to know

- IP-based, AZ-affinity, Profiles, DNS Firewall, DNSSEC.

## Mini scenarios

**Tình huống:** Chạy chính ở Singapore, dự phòng ở Tokyo, tự chuyển khi Region chính lỗi.
**Đáp án đúng:** Failover routing với alias tới hai ALB, Evaluate Target Health (hoặc health check), TTL thấp.
**Vì sao:** Đúng mẫu active-passive ở tầng DNS.

**Tình huống:** Người dùng EU phải được phục vụ từ EU vì quy định dữ liệu.
**Đáp án đúng:** Geolocation.
**Vì sao:** Latency có thể đưa người dùng EU sang Region khác khi đường mạng nhanh hơn.

**Tình huống:** Ứng dụng VPN client cần allowlist IP cố định và failover cross-Region dưới một phút.
**Đáp án đúng:** Global Accelerator, không phải Route 53.
**Vì sao:** IP anycast tĩnh, không phụ thuộc DNS cache.

## Câu hỏi phỏng vấn

> [!question]- Vì sao đổi record rồi mà một số người vẫn vào server cũ?
> Resolver và client còn cache theo TTL; một số client (JVM, connection keep-alive) giữ lâu hơn. Cần hạ TTL trước, giữ server cũ chạy trong giai đoạn chuyển.

> [!question]- Alias khác CNAME ở mức giao thức thế nào?
> Alias là phần mở rộng của Route 53: nó tự phân giải đích và trả trực tiếp record A/AAAA, client không thấy bước trung gian nên hợp lệ ở apex.

> [!question]- Latency-based và Geoproximity khác gì?
> Latency chọn Region theo số đo độ trễ mạng. Geoproximity chọn theo khoảng cách địa lý và cho chỉnh bias để mở rộng hay thu hẹp vùng phục vụ.

## Checklist tự ôn

- [ ] Tôi chọn đúng routing policy cho từng tình huống.
- [ ] Tôi giải thích Alias và CNAME.
- [ ] Tôi ước lượng được thời gian DNS failover.
- [ ] Tôi mô tả được DNS hybrid bằng Resolver endpoint.

## Tham khảo

- [Choosing a routing policy](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy.html)
- [Alias vs non-alias records](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resource-record-sets-choosing-alias-non-alias.html)
- [Types of health checks](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/health-checks-types.html)
- [Route 53 Resolver](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver.html)

---

← [VPC](./06-vpc.md) · [ELB và Auto Scaling](./08-elb-and-auto-scaling.md) → · Liên quan: [CloudFront](./12-cloudfront.md) · [Disaster Recovery](../03-architecture-patterns/07-disaster-recovery.md)
