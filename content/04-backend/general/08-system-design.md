---
title: "Thiết kế hệ thống cơ bản"
status: done
---

# Thiết kế hệ thống cơ bản

> [!summary] Tóm tắt 30 giây
> - Trình tự: **làm rõ yêu cầu → ước lượng → API → dữ liệu → kiến trúc → đào sâu nút cổ chai → đánh đổi**.
> - Bắt đầu đơn giản (monolith + một database), thêm thành phần khi số liệu đòi hỏi.
> - Không có đáp án duy nhất: điểm nằm ở lý do chọn.

## Mục lục

- [1. Khung 6 bước](#1-khung-6-bước)
- [2. Ước lượng nhanh](#2-ước-lượng-nhanh)
- [3. Hộp đồ nghề](#3-hộp-đồ-nghề)
- [4. Khái niệm phải biết](#4-khái-niệm-phải-biết)
- [5. Ví dụ: rút gọn URL](#5-ví-dụ-rút-gọn-url)
- [6. Ví dụ 2: hệ thống thông báo](#6-ví-dụ-2-hệ-thống-thông-báo)
- [7. Những câu nên hỏi người phỏng vấn](#7-những-câu-nên-hỏi-người-phỏng-vấn)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Khung 6 bước

1. **Yêu cầu chức năng**: làm được gì, không làm gì.
2. **Phi chức năng**: số người dùng, tỉ lệ đọc/ghi, latency, availability, độ nhất quán, bảo mật, chi phí.
3. **Ước lượng**: QPS, dung lượng, băng thông.
4. **API và data model**.
5. **Sơ đồ tổng thể**, đi theo một request đọc và một request ghi.
6. **Đào sâu**: nút cổ chai, lỗi từng thành phần, giám sát.

## 2. Ước lượng nhanh

- 1 ngày ≈ 86 400 giây ≈ 10^5.
- QPS trung bình = request mỗi ngày / 86 400. Đỉnh thường lấy 2–10 lần.
- Dung lượng = số bản ghi × kích thước × thời gian lưu × số bản sao.

| Availability | Downtime mỗi năm (xấp xỉ) |
|---|---|
| 99% | 3,65 ngày |
| 99,9% | 8,8 giờ |
| 99,99% | 53 phút |
| 99,999% | 5,3 phút |

```ts
// run: estimate.ts
const newPerDay = 1_000_000;
const readRatio = 100;
const writeQps = newPerDay / 86_400;
console.log(Math.round(writeQps)); // 12
console.log(Math.round(writeQps * readRatio)); // 1157
const bytes = newPerDay * 500 * 365 * 5; // 500 byte mỗi bản ghi, 5 năm
console.log((bytes / 1e12).toFixed(2) + ' TB'); // 0.91 TB
```

Các thành phần nối tiếp nhân availability: 99,9% × 99,9% ≈ 99,8%. Dự phòng song song làm tăng.

## 3. Hộp đồ nghề

| Vấn đề | Công cụ |
|---|---|
| Đọc nhiều, lặp lại | [Cache](./04-caching.md), CDN, read replica |
| Ghi dồn dập, việc chậm | [Queue](./05-queue-async.md) |
| Một máy không đủ | [Load balancer + stateless](./03-stateless-scaling.md) |
| Dữ liệu quá lớn | Partition, sharding, archive |
| Tìm kiếm full-text | Search engine |
| File lớn | Object storage + presigned URL |
| Realtime | [SSE/WebSocket](../api-design/11-websocket-sse.md) + pub/sub |
| Dependency hay lỗi | [Timeout, retry, breaker](./07-resilience.md) |

**Monolith** (một đơn vị deploy, nên chia module rõ) đủ cho phần lớn giai đoạn đầu. **Microservices** đổi độ phức tạp code lấy độ phức tạp phân tán: chỉ khi nhiều đội cần deploy, scale độc lập. Chi tiết ở phần kiến trúc.

## 4. Khái niệm phải biết

- **CAP**: khi mạng bị **phân mảnh**, hệ phân tán phải chọn giữa consistency (linearizable) và availability. Không phải "chọn 2 trong 3" lúc bình thường. **PACELC** bổ sung: không phân mảnh thì vẫn đánh đổi latency và consistency.
- **Strong vs eventual consistency**: số dư cần mạnh, lượt like chịu được trễ.
- **SPOF**: thành phần chết là cả hệ chết.
- **SLI / SLO / SLA**: chỉ số đo, mục tiêu nội bộ, cam kết với khách.
- **Consistent hashing**: thêm bớt node chỉ di chuyển một phần key.
- **Observability**: logs, metrics, traces (OpenTelemetry).

## 5. Ví dụ: rút gọn URL

**Yêu cầu**: tạo link ngắn, redirect, đếm click. 1 triệu link mới mỗi ngày, đọc gấp 100 lần ghi, redirect p99 dưới 100 ms.

```text
POST /links        {"url":"https://..."}   → 201 {"code":"aZ3kP9q"}
GET  /{code}                               → 302 Location
```

`301` được browser cache lâu nên mất số liệu click. Cần đếm thì dùng `302` (hoặc `307`).

```mermaid
flowchart LR
    U["User"] --> LB["Load balancer"] --> A["App"]
    A --> C[("Cache code → url")]
    A --> D[("Database")]
    A --> Q["Queue click"] --> W["Worker"] --> S[("Analytics")]
```

**Sinh code**:

| Cách | Đánh đổi |
|---|---|
| Hash URL rồi cắt | Phải xử lý trùng |
| Số tăng dần + base62 | Không trùng, đoán được |
| Ngẫu nhiên + unique constraint | Đơn giản, khó đoán, trùng thì sinh lại |

```ts
// run: base62.ts
import { randomInt } from 'node:crypto';

const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const encode = (n: number): string => (n < 62 ? ABC[n]! : encode(Math.floor(n / 62)) + ABC[n % 62]);
const randomCode = (len = 7) => Array.from({ length: len }, () => ABC[randomInt(62)]).join('');

console.log(encode(125)); // 21
console.log(62 ** 7); // 3521614606208
console.log(randomCode().length); // 7
```

**Đào sâu**:

- Đọc: cache-aside, cache cả "không tồn tại" TTL ngắn.
- Click: ghi bất đồng bộ, không làm chậm redirect.
- Database: khoá chính là `code`, lớn thì shard theo `code`.
- Lạm dụng: rate limit tạo link, chặn URL độc hại, chỉ nhận `http`/`https`.
- Lỗi: cache sập thì DB phải chịu được hoặc giới hạn tải.

## 6. Ví dụ 2: hệ thống thông báo

**Yêu cầu**: gửi email, SMS, push khi có sự kiện; 10 triệu thông báo mỗi ngày; không gửi trùng; người dùng tắt được từng kênh; OTP phải tới nhanh.

**Ước lượng**: 10^7 / 86 400 ≈ 116 mỗi giây, đỉnh khoảng 1000 mỗi giây.

```mermaid
flowchart LR
    S["Service nghiệp vụ"] --> API["Notification API"]
    API --> DB[("notification, preference")]
    API --> H["Queue ưu tiên cao: OTP"]
    API --> L["Queue thường: marketing"]
    H --> W["Worker theo kênh"]
    L --> W
    W --> P["Nhà cung cấp email, SMS, push"]
    W -. "hết lượt" .-> DLQ["DLQ"]
    P -- "webhook trạng thái" --> API
```

```text
POST /notifications   Idempotency-Key
{ "userId": "u_1", "template": "order-paid", "data": {...}, "priority": "normal" }
→ 202 { "id": "n_1" }
```

Quyết định chính:

| Vấn đề | Giải pháp |
|---|---|
| OTP bị kẹt sau đợt marketing | Tách queue và worker theo độ ưu tiên |
| Gửi trùng | Unique `(event_id, user_id, channel)` |
| Nhà cung cấp giới hạn tốc độ | Rate limit phía worker |
| Nhà cung cấp sập | Retry có backoff, breaker, nhà cung cấp dự phòng |
| Trạng thái gửi | Webhook từ nhà cung cấp, có chống trùng |
| Token push hết hiệu lực | Xoá khi nhà cung cấp báo |

Đánh đổi cần nói: at-least-once nghĩa là vẫn có khả năng nhỏ gửi trùng (worker chết sau khi nhà cung cấp nhận, trước khi ghi trạng thái). Giảm bằng idempotency key của nhà cung cấp nếu có.

## 7. Những câu nên hỏi người phỏng vấn

- Bao nhiêu người dùng hoạt động, tăng trưởng ra sao?
- Đọc nhiều hay ghi nhiều, kích thước dữ liệu?
- Chức năng nào được trễ, chức năng nào phải chính xác tức thì?
- Một vùng hay nhiều vùng địa lý?
- Ngân sách, đội vận hành, hệ thống sẵn có?

## 8. Lỗi thường gặp

❌ Vẽ Kafka, sharding, microservices trước khi hỏi quy mô.

❌ Không nói đánh đổi ("dùng NoSQL vì nhanh").

❌ Quên chuyện lỗi: retry, trùng, backup, khôi phục. Backup chưa từng restore thử thì chưa tính.

❌ Quên bảo mật và quan sát.

## 9. Câu hỏi phỏng vấn

> [!question]- SQL hay NoSQL
> Theo mẫu truy cập và nhu cầu: quan hệ, transaction, truy vấn linh hoạt thì SQL. Truy cập theo key ở quy mô rất lớn, schema linh hoạt thì NoSQL. Nhiều hệ thống dùng cả hai.

> [!question]- Thiết kế hệ thống gửi thông báo
> API nhận yêu cầu, outbox/queue, worker theo kênh (email, SMS, push), tôn trọng rate limit nhà cung cấp, retry + DLQ, chống trùng, tuỳ chọn người dùng, theo dõi trạng thái.

> [!question]- Làm sao tìm SPOF
> Đi từng hộp và mũi tên, hỏi "nó chết thì sao", kể cả database primary, broker, DNS, dịch vụ ngoài và con người.

## Tham khảo

- [Google SRE Book: Service Level Objectives](https://sre.google/sre-book/service-level-objectives/)
- [AWS Well-Architected](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html)
- [Martin Kleppmann: A critique of the CAP theorem](https://arxiv.org/abs/1509.05393)

---

Bài trước: [Resilience](./07-resilience.md) · Bài sau: [Câu hỏi phỏng vấn backend](./09-interview-questions.md)
