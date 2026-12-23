---
title: "Quality attributes, ADR và cách chọn kiến trúc"
status: done
---

# Quality attributes, ADR và cách chọn kiến trúc

> [!summary] Tóm tắt 30 giây
> - **Quality attributes** (yêu cầu phi chức năng) quyết định kiến trúc nhiều hơn tính năng.
> - Viết thành **kịch bản đo được**, không viết "hệ thống phải nhanh".
> - **ADR** ghi một quyết định: bối cảnh, lựa chọn, hệ quả. Ngắn, nằm trong repo.
> - Chọn phương án **đơn giản nhất** đạt các thuộc tính quan trọng, và dễ đổi về sau.

## Mục lục

- [1. Quality attributes](#1-quality-attributes)
- [2. Kịch bản đo được](#2-kịch-bản-đo-được)
- [3. Đánh đổi](#3-đánh-đổi)
- [4. ADR](#4-adr)
- [5. Cách chọn kiến trúc](#5-cách-chọn-kiến-trúc)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Quality attributes

Chuẩn **ISO/IEC 25010:2023** (product quality model) có chín đặc tính:

| Đặc tính | Gồm (rút gọn) | Câu hỏi |
|---|---|---|
| Functional suitability | đầy đủ, đúng, phù hợp | Làm đúng việc cần làm không? |
| Performance efficiency | thời gian, tài nguyên, capacity | Nhanh và tốn bao nhiêu? |
| Compatibility | co-existence, interoperability | Sống chung và trao đổi được không? |
| Interaction capability | dễ học, dễ dùng, inclusivity | Người dùng thao tác ra sao? (bản 2011 gọi là Usability) |
| Reliability | faultlessness, availability, fault tolerance, recoverability | Lỗi thì sao? |
| Security | confidentiality, integrity, accountability, resistance… | Chống lạm dụng thế nào? |
| Maintainability | modularity, analysability, modifiability, testability | Sửa dễ không? |
| Flexibility | adaptability, scalability, installability, replaceability | Đổi môi trường, tăng tải được không? (bản 2011 gọi là Portability) |
| Safety | fail safe, hazard warning… | Có gây hại người, tài sản không? (mới ở 2023) |

Không tối đa hoá được tất cả. Chọn **ba đến năm** đặc tính quan trọng nhất.

## 2. Kịch bản đo được

Mẫu (theo SEI): **nguồn** gây **kích thích** trong **môi trường** nào, hệ thống **phản ứng** ra sao, **đo** bằng gì.

| ❌ Mơ hồ | ✅ Kịch bản |
|---|---|
| Phải nhanh | Ở tải 200 request/giây, p95 của `POST /orders` dưới 300 ms |
| Sẵn sàng cao | Một instance chết, người dùng không thấy lỗi quá 30 giây |
| Dễ mở rộng | Thêm một phương thức thanh toán trong 3 ngày, không sửa module Ordering |
| Bảo mật | Token bị thu hồi mất hiệu lực trong 5 phút |

Với availability, đổi phần trăm ra thời gian:

```ts
const downtimeMinutesPer30Days = (availability: number) => 30 * 24 * 60 * (1 - availability);

for (const a of [0.99, 0.999, 0.9999]) {
  console.log(a, downtimeMinutesPer30Days(a).toFixed(1));
}
// 0.99 432.0
// 0.999 43.2
// 0.9999 4.3

// phụ thuộc nối tiếp nhân availability với nhau
console.log((0.999 ** 3).toFixed(4)); // 0.9970
```

Phép nhân ở cuối giả định các thành phần lỗi độc lập. Nó là lý do chuỗi gọi đồng bộ dài làm giảm độ sẵn sàng.

## 3. Đánh đổi

| Tăng | Thường phải trả bằng |
|---|---|
| Performance (cache) | Tính nhất quán, độ phức tạp |
| Availability (nhiều bản sao) | Chi phí, nhất quán |
| Security (kiểm tra, mã hoá) | Latency, tiện dùng |
| Modifiability (nhiều trừu tượng) | Số file, đường đi khó lần |
| Scalability (tách service) | Vận hành, dữ liệu phân tán |

## 4. ADR

**Architecture Decision Record**, Michael Nygard phổ biến năm 2011. Một file cho một quyết định đáng kể.

```text
docs/decisions/
├─ 0001-record-architecture-decisions.md
├─ 0002-use-postgresql.md
└─ 0003-modular-monolith.md
```

| Mẫu | Phần chính |
|---|---|
| Nygard | Title, Status, Context, Decision, Consequences |
| **MADR 4.0** | Context and Problem Statement, Decision Drivers, Considered Options, Decision Outcome (Consequences, Confirmation), Pros and Cons |

Ví dụ (rút gọn theo MADR):

```markdown
---
status: accepted
date: 2026-03-10
decision-makers: nhóm backend
---

# Dùng modular monolith cho hệ thống đặt hàng

## Context and Problem Statement
Một team 6 người, nghiệp vụ còn đổi nhanh. Cần chọn đơn vị triển khai.

## Decision Drivers
* Sửa ranh giới rẻ
* Ít việc vận hành
* Module tách được sau này

## Considered Options
* Monolith chia theo tầng
* Modular monolith
* Microservices

## Decision Outcome
Chọn "Modular monolith" vì đạt cả ba tiêu chí.

### Consequences
* Tốt: một pipeline, transaction cục bộ
* Xấu: không scale riêng từng module

### Confirmation
dependency-cruiser chạy trong CI, mỗi module một schema.
```

Quy tắc:

- Viết **lúc quyết định**, khi còn nhớ các phương án bị loại.
- ADR đã `accepted` thì không sửa nội dung quyết định. Đổi ý thì viết ADR mới, đánh dấu bản cũ `superseded by 0007`.
- Ghi cả hệ quả **xấu**. ADR chỉ có ưu điểm là quảng cáo.
- Nằm cùng repo, review qua pull request.
- Không viết ADR cho chuyện đổi được trong một buổi chiều.

## 5. Cách chọn kiến trúc

```mermaid
flowchart TD
    A["Nghiệp vụ có nhiều luật?"] -- Không --> L["Layered, chia theo feature"]
    A -- Có --> B["Module đó dùng hexagonal và DDD"]
    L --> C["Một hay vài team, deploy chung được?"]
    B --> C
    C -- Được --> M["Modular monolith"]
    C -- Không --> S["Tách service ở ranh giới đã ổn định"]
```

Các bước:

1. Liệt kê ràng buộc: số người, kỹ năng, deadline, ngân sách, pháp lý.
2. Chọn 3-5 quality attribute, viết kịch bản.
3. Đưa ra ít nhất hai phương án, kể cả "giữ nguyên".
4. Thử phần rủi ro nhất bằng spike hoặc load test.
5. Ghi ADR, kèm **điều kiện xem lại** ("khi p95 vượt 500 ms hoặc team trên 3 nhóm").
6. Đặt fitness function để quyết định không bị xói mòn.

| Bối cảnh | Gợi ý khởi đầu |
|---|---|
| MVP, 2-3 người | Một app, layered, module theo feature |
| Sản phẩm đang lớn, 1-3 team | Modular monolith, hexagonal ở core |
| Nhiều team, nhịp deploy và tải khác nhau | Tách một số service, giữ phần còn lại |

| ❌ | ✅ |
|---|---|
| Resume-driven: chọn vì muốn học | Chọn vì đáp ứng kịch bản |
| Thiết kế cho tải gấp 1000 lần | Thiết kế cho vài lần tải hiện tại, biết điểm nghẽn tiếp theo |
| Quyết trong họp rồi không ghi | ADR |

## 6. Câu hỏi phỏng vấn

> [!question]- Non-functional requirement ảnh hưởng kiến trúc thế nào?
> Tính năng có thể viết trên nhiều kiến trúc. Latency, availability, khả năng sửa, bảo mật mới loại bớt phương án.

> [!question]- ADR là gì, vì sao cần?
> Ghi chép ngắn một quyết định và lý do. Người đến sau biết vì sao, không lặp lại tranh luận, biết khi nào giả định đã hết đúng.

> [!question]- Được giao thiết kế hệ mới, bạn bắt đầu từ đâu?
> Hỏi nghiệp vụ và ràng buộc, chốt quality attribute đo được, phác ranh giới, so hai phương án, thử rủi ro lớn nhất, ghi ADR.

> [!question]- Monolith hay microservices?
> Phụ thuộc số team, nhu cầu deploy/scale độc lập và năng lực vận hành. Chưa rõ ranh giới thì bắt đầu bằng modular monolith.

## Tham khảo

- [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html)
- [adr.github.io](https://adr.github.io/)
- [MADR](https://adr.github.io/madr/)
- [Michael Nygard: Documenting Architecture Decisions](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)
- [arc42: quality](https://quality.arc42.org/)

---

Bài trước: [NestJS: cấu trúc và testing](04-nestjs-structure-testing.md) · Bài sau: [Microservices](../microservices/01-overview.md)
