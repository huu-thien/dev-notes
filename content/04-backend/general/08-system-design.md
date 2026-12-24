---
title: "Thiết kế hệ thống cơ bản"
status: done
---

# Thiết kế hệ thống cơ bản

> [!summary] Tóm tắt
> - Trình tự: **làm rõ yêu cầu → ước lượng → API → dữ liệu → kiến trúc → đào sâu bottleneck → đánh đổi**.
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
6. **Đào sâu**: bottleneck, lỗi từng thành phần, giám sát.

Thứ tự này có lý do: chưa biết tỉ lệ đọc/ghi thì chưa biết nên thêm cache hay queue; chưa biết dung lượng thì chưa biết có cần sharding.

## 2. Ước lượng nhanh

Mục đích là biết **cỡ** (hàng chục hay hàng chục nghìn QPS), sai 2 lần không sao.

- 1 ngày = 86 400 giây ≈ 10^5.
- QPS trung bình = request mỗi ngày / 86 400. Đỉnh thường lấy 2 đến 10 lần, nêu rõ giả định.
- Dung lượng = số bản ghi × kích thước × thời gian lưu × số bản sao.
- Băng thông = QPS × kích thước response.
- Số instance ≈ QPS đỉnh / QPS một instance chịu được (con số này phải đo), cộng dự phòng.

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
const rows = newPerDay * 365 * 5;
console.log(rows); // 1825000000
console.log((rows * 500 / 1e12).toFixed(2) + ' TB'); // 0.91 TB  (500 byte mỗi bản ghi, chưa tính bản sao, index)
```

**Nối tiếp** thì nhân availability: request cần cả app (99,9%) và database (99,9%) còn 0,999 × 0,999 ≈ 99,8%. **Song song** (chỉ cần một trong hai) thì nhân xác suất hỏng: 1 − 0,001² = 99,9999%, với điều kiện hai bản hỏng **độc lập** và failover hoạt động. Cùng rack, cùng bản deploy lỗi thì giả định đó sai.

## 3. Hộp đồ nghề

| Vấn đề | Công cụ | Cái giá |
|---|---|---|
| Đọc nhiều, lặp lại | [Cache](./04-caching.md), CDN, read replica | Dữ liệu cũ |
| Ghi dồn dập, việc chậm | [Queue](./05-queue-async.md) | Kết quả trễ, phải idempotent |
| Một máy không đủ | [Load balancer + stateless](./03-stateless-scaling.md) | Đưa state ra ngoài |
| Dữ liệu quá lớn | Partition, sharding, archive | Query xuyên shard khó |
| Tìm kiếm full-text | Search engine | Đồng bộ index |
| File lớn | Object storage + presigned URL | Thêm luồng upload hai bước |
| Realtime | [SSE/WebSocket](../api-design/11-websocket-sse.md) + pub/sub | Connection lâu dài |
| Dependency hay lỗi | [Timeout, retry, breaker](./07-resilience.md) | Cấu hình, giám sát |

**Monolith** (một đơn vị deploy, nên chia module rõ) đủ cho phần lớn giai đoạn đầu. **Microservices** đổi độ phức tạp code lấy độ phức tạp phân tán: chỉ khi nhiều đội cần deploy, scale độc lập. Chi tiết ở phần kiến trúc.

## 4. Khái niệm phải biết

- **CAP**: khi mạng bị **partition** (các node không liên lạc được), hệ phân tán phải chọn giữa consistency (linearizability) và availability. Không phải "chọn 2 trong 3" lúc bình thường. **PACELC** bổ sung: không partition thì vẫn đánh đổi latency và consistency.
- **Strong vs eventual consistency**: số dư cần mạnh, lượt like chịu được trễ.
- **SPOF**: thành phần chết là cả hệ chết.
- **SLI / SLO / SLA**: chỉ số đo, mục tiêu nội bộ, cam kết với khách.
- **Consistent hashing**: thêm bớt node chỉ di chuyển một phần key, xem [Load balancing](./03-stateless-scaling.md#3-load-balancing).
- **Observability**: logs, metrics, traces (OpenTelemetry).

## 5. Ví dụ: rút gọn URL

**Yêu cầu**: tạo link ngắn, redirect, đếm click. 1 triệu link mới mỗi ngày, đọc gấp 100 lần ghi, redirect p99 dưới 100 ms, giữ 5 năm.

**Ước lượng** (đỉnh giả định gấp 5):

| Đại lượng | Tính | Kết quả | Hệ quả |
|---|---|---|---|
| Ghi | 10^6 / 86 400 | 12/s, đỉnh ~60/s | Một database primary dư sức |
| Đọc | × 100 | 1160/s, đỉnh ~5800/s | Cần cache |
| Số bản ghi | 10^6 × 365 × 5 | 1,8 tỉ | Index lớn, cân nhắc partition |
| Dung lượng | 1,8 tỉ × 500 B | ~0,9 TB | Một máy còn chứa được; chưa bắt buộc shard |
| Cache | 20% của 1 triệu link mỗi ngày × 500 B | ~100 MB | Một Redis nhỏ |

Dòng cache dựa trên giả định phần lớn click dồn vào link mới; phải kiểm chứng bằng số đo.

```text
POST /links        {"url":"https://..."}   → 201 {"code":"aZ3kP9q"}
GET  /{code}                               → 302 Location
```

`301` được browser cache lâu nên các lần click sau không tới server, mất số liệu. Cần đếm thì dùng `302` (hoặc `307`).

```mermaid
flowchart LR
    U["User"] --> LB["Load balancer"] --> A["App"]
    A --> C[("Cache code → url")]
    A --> D[("Database")]
    A --> Q["Queue click"] --> W["Worker"] --> S[("Analytics")]
```

**Đường đọc**: `GET /aZ3kP9q` → cache; hit thì `302` ngay; miss thì `SELECT url FROM link WHERE code = $1`, ghi cache, trả `302`. Sự kiện click được gửi đi mà không chờ xử lý. **Đường ghi**: validate URL → sinh code → `INSERT` → trả `201`. Với hit ratio 95%, database chỉ nhận khoảng 290 đọc/s lúc đỉnh.

**Sinh code**:

| Cách | Đánh đổi |
|---|---|
| Hash URL rồi cắt | Phải xử lý trùng; cùng URL ra cùng code |
| Số tăng dần + base62 | Không trùng, nhưng đoán được và cần bộ đếm chung |
| Ngẫu nhiên + unique constraint | Đơn giản, khó đoán, trùng thì sinh lại |

```ts
// run: base62.ts
import { randomInt } from 'node:crypto';

const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const encode = (n: number): string => (n < 62 ? ABC[n]! : encode(Math.floor(n / 62)) + ABC[n % 62]);
const randomCode = (len = 7) => Array.from({ length: len }, () => ABC[randomInt(62)]).join('');

console.log(encode(125)); // 21
console.log(62 ** 7); // 3521614606208
console.log((1.825e9 / 62 ** 7 * 100).toFixed(3) + '%'); // 0.052%
console.log(randomCode().length); // 7
```

Dòng 0,052% là xác suất một code ngẫu nhiên mới bị trùng khi đã có đủ 1,8 tỉ link: rất nhỏ nên "sinh lại khi trùng" gần như không tốn gì. Nhưng nó khác 0: tạo 1 triệu code mỗi ngày ở mức đầy đó là khoảng 500 lần trùng mỗi ngày, nên unique constraint là bắt buộc:

```sql
INSERT INTO link (code, url) VALUES ($1, $2)
ON CONFLICT (code) DO NOTHING;  -- 0 row: sinh code khác rồi thử lại
```

**Đào sâu**:

- Đọc: cache-aside, cache cả "không tồn tại" TTL ngắn; link nóng thêm cache local hoặc CDN (CDN trả luôn thì lại mất số liệu, trừ khi đếm từ log CDN).
- Click: ghi bất đồng bộ; mất vài click khi sự cố chấp nhận được, đó là lựa chọn nên nói ra.
- Database: primary key là `code`, replica để failover; lớn thì shard theo `code`.
- Lạm dụng: rate limit tạo link, chặn URL độc hại, chỉ nhận `http`/`https`.
- Lỗi: cache sập thì DB nhận ~5800 đọc/s; phải đo xem chịu được không, nếu không thì giới hạn tải.

## 6. Ví dụ 2: hệ thống thông báo

**Yêu cầu**: gửi email, SMS, push khi có sự kiện; 10 triệu thông báo mỗi ngày; hạn chế gửi trùng; người dùng tắt được từng kênh; OTP tới trong vài giây.

**Ước lượng**: 10^7 / 86 400 ≈ 116/s, đỉnh giả định 1000/s. Mỗi lần gọi nhà cung cấp 200 ms thì theo Little's law cần 1000 × 0,2 = **200 lời gọi đồng thời** lúc đỉnh, ví dụ 4 worker process × concurrency 50. Nếu nhà cung cấp giới hạn 500/s thì đỉnh 1000/s phải xếp hàng: chiến dịch 1 triệu tin mất ít nhất 33 phút, nên OTP không được xếp chung hàng. Lưu trạng thái 90 ngày × 10^7 × 1 KB ≈ 0,9 TB, cần partition theo thời gian để xoá dữ liệu cũ.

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
POST /notifications   Idempotency-Key: order-42-paid
{ "userId": "u_1", "template": "order-paid", "data": {...}, "priority": "normal" }
→ 202 { "id": "n_1" }
```

**Đường ghi**: API kiểm tra preference, `INSERT` notification và outbox trong một transaction, trả `202`. Relay đẩy vào queue. Worker lấy job, kiểm tra trạng thái, gọi nhà cung cấp, ghi `sent`. Sau đó webhook cập nhật `delivered`/`bounced`.

Quyết định chính:

| Vấn đề | Giải pháp |
|---|---|
| OTP bị kẹt sau đợt marketing | Tách queue **và** worker theo độ ưu tiên |
| Gửi trùng | Unique `(event_id, user_id, channel)` |
| Nhà cung cấp giới hạn tốc độ | Rate limit phía worker |
| Nhà cung cấp sập | Retry có backoff, breaker, nhà cung cấp dự phòng |
| Trạng thái gửi | Webhook từ nhà cung cấp, có chống trùng |
| Token push hết hiệu lực | Xoá khi nhà cung cấp báo |
| OTP quá hạn mới tới lượt | Job có thời hạn, worker bỏ qua nếu quá hạn |

Đánh đổi cần nói: unique constraint chặn tạo trùng, nhưng worker chết **sau** khi nhà cung cấp nhận và **trước** khi ghi `sent` thì job được giao lại và gửi lần nữa. Ghi `sent` trước khi gọi thì đổi thành có thể mất tin. Giảm trùng bằng idempotency key của nhà cung cấp nếu có. Với OTP, thà gửi trùng còn hơn mất.

**Cần theo dõi**: tuổi job cũ nhất của queue OTP, tỉ lệ lỗi theo nhà cung cấp, kích thước DLQ.

## 7. Những câu nên hỏi người phỏng vấn

- Bao nhiêu người dùng hoạt động, tăng trưởng ra sao?
- Đọc nhiều hay ghi nhiều, kích thước dữ liệu?
- Chức năng nào được trễ, chức năng nào phải chính xác tức thì?
- Một vùng hay nhiều vùng địa lý?
- Ngân sách, đội vận hành, hệ thống sẵn có?

## 8. Lỗi thường gặp

❌ Vẽ Kafka, sharding, microservices trước khi hỏi quy mô.

❌ Ước lượng xong không dùng: con số phải dẫn tới một quyết định (cần cache, chưa cần shard).

❌ Không nói đánh đổi ("dùng NoSQL vì nhanh").

❌ Quên chuyện lỗi: retry, trùng, backup, khôi phục. Backup chưa từng restore thử thì chưa tính.

❌ Quên bảo mật và quan sát.

## 9. Câu hỏi phỏng vấn

> [!question]- SQL hay NoSQL
> Theo mẫu truy cập và nhu cầu: quan hệ, transaction, truy vấn linh hoạt thì SQL. Truy cập theo key ở quy mô rất lớn, biết trước mẫu query thì key-value/document hợp. Nhiều hệ thống dùng cả hai.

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
