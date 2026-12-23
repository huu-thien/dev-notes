---
title: "Resilience trong hệ nhiều service"
status: done
---

# Resilience trong hệ nhiều service

> [!summary] Tóm tắt 30 giây
> - Cơ chế cơ bản (timeout, retry, circuit breaker, bulkhead) đã có ở [bài resilience phía backend](../../04-backend/general/07-resilience.md). Bài này lo phần **xuyên service**.
> - Retry **nhân** theo tầng, cần **retry budget** và chỉ retry ở một tầng.
> - Truyền **deadline** qua các hop để không làm việc mà người gọi đã bỏ.
> - Thiết kế **suy giảm có chủ đích**: biết trước phần nào tắt được khi phụ thuộc chết.

## Mục lục

- [1. Lỗi lan truyền](#1-lỗi-lan-truyền)
- [2. Deadline propagation](#2-deadline-propagation)
- [3. Retry budget](#3-retry-budget)
- [4. Suy giảm có chủ đích](#4-suy-giảm-có-chủ-đích)
- [5. Bất đồng bộ cũng cần bảo vệ](#5-bất-đồng-bộ-cũng-cần-bảo-vệ)
- [6. Triển khai an toàn](#6-triển-khai-an-toàn)
- [7. SLO và thử lỗi](#7-slo-và-thử-lỗi)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Lỗi lan truyền

```mermaid
flowchart LR
    A["API: hết connection"] --> B["order: request dồn ứ"] --> C["payment: chậm"] --> D["db payment: khoá"]
```

Phụ thuộc **chậm** nguy hiểm hơn phụ thuộc chết: nó giữ tài nguyên của mọi tầng phía trên.

Retry nhân lên theo độ sâu:

```ts
const attempts = (perLayer: number, layers: number) => perLayer ** layers;
console.log(attempts(3, 1)); // 3
console.log(attempts(3, 3)); // 27
console.log(attempts(4, 4)); // 256
```

## 2. Deadline propagation

Người dùng chờ tối đa 3 giây. Nếu mỗi tầng tự đặt timeout 3 giây thì tầng dưới vẫn làm việc sau khi tầng trên đã bỏ.

gRPC truyền deadline sẵn. Với HTTP, tự quy ước một header mang **thời gian còn lại** (không phụ thuộc đồng hồ hai máy):

```ts
const HEADER = 'x-timeout-ms';

export function budget(incoming: string | undefined, localMax: number) {
  const given = Number(incoming);
  const total = Number.isFinite(given) && given > 0 ? Math.min(given, localMax) : localMax;
  const start = performance.now();
  return {
    remaining: () => Math.max(0, Math.floor(total - (performance.now() - start))),
  };
}

export async function call(url: string, b: ReturnType<typeof budget>, reserveMs = 50) {
  const ms = b.remaining() - reserveMs; // chừa thời gian để còn kịp trả lời
  if (ms <= 0) throw new Error('deadline exceeded');
  return fetch(url, { signal: AbortSignal.timeout(ms), headers: { [HEADER]: String(ms) } });
}

console.log(budget('500', 2000).remaining() <= 500);    // true
console.log(budget(undefined, 2000).remaining() > 1900); // true
await call('http://localhost:1', budget('10', 2000)).catch((e: Error) => console.log(e.message));
// deadline exceeded
```

Huỷ HTTP ở phía gọi không tự huỷ query đang chạy ở phía bị gọi: đặt thêm `statement_timeout` ở database.

## 3. Retry budget

Giới hạn retry theo **tỷ lệ** so với request thật, để khi hệ thống sập thì retry tự tắt.

```ts
export class RetryBudget {
  private tokens: number;
  private max: number;
  private ratio: number;
  constructor(max = 10, ratio = 0.1) {
    this.max = max;
    this.ratio = ratio;
    this.tokens = max;
  }
  onRequest() { this.tokens = Math.min(this.max, this.tokens + this.ratio); }
  tryRetry() {
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

const b = new RetryBudget(2, 0.5);
console.log([b.tryRetry(), b.tryRetry(), b.tryRetry()]); // [ true, true, false ]
b.onRequest(); b.onRequest();
console.log(b.tryRetry());                               // true
```

Chỉ retry khi: lỗi tạm thời, thao tác idempotent, còn deadline, còn budget. Kèm backoff có jitter. Tôn trọng `Retry-After` của `429`/`503`.

## 4. Suy giảm có chủ đích

| Phụ thuộc | Khi chết | Hành vi |
|---|---|---|
| Recommendation | Không quan trọng | Ẩn khối gợi ý |
| Catalog | Quan trọng cho đọc | Trả cache cũ, ghi chú giá có thể đã đổi |
| Inventory | Quan trọng cho đặt hàng | Nhận đơn ở trạng thái chờ xác nhận (nếu nghiệp vụ cho phép) |
| Payment | Bắt buộc | Từ chối rõ ràng, không giả thành công |
| Auth | Bắt buộc | **Fail closed** |

Lập bảng này **trước** khi có sự cố. Fallback gọi sang một phụ thuộc khác cũng phải được test, nếu không nó chỉ chạy lần đầu đúng lúc nguy cấp.

## 5. Bất đồng bộ cũng cần bảo vệ

- Consumer gọi service đang chết: retry ngay sẽ chặn cả partition/queue. Dùng retry trễ, DLQ, hoặc **tạm dừng tiêu thụ** khi circuit mở.
- Backlog tăng: cảnh báo theo **tuổi** message, không chỉ số lượng.
- Sau sự cố, lượng tồn xả ồ ạt đánh sập lại phụ thuộc: giới hạn tốc độ tiêu thụ.
- Message hết giá trị theo thời gian (OTP) thì bỏ khi quá hạn.

Xem [backpressure và lag](../kafka-study-pack/05-operations/04-backpressure-lag-and-throughput.md).

## 6. Triển khai an toàn

Phần lớn sự cố đến từ thay đổi. Công cụ: rolling update có readiness đúng, canary theo tỷ lệ traffic, feature flag để tắt nhanh, migration database tương thích ngược (expand/contract), rollback đã được thử.

**Cell-based architecture** và **bulkhead theo tenant** giới hạn phạm vi ảnh hưởng: lỗi của một nhóm khách hàng không lan sang nhóm khác.

## 7. SLO và thử lỗi

| Khái niệm | Ví dụ |
|---|---|
| SLI | Tỷ lệ request thành công dưới 500 ms |
| SLO | 99,9% trong 30 ngày |
| Error budget | 0,1% ≈ 43 phút của 30 ngày (nếu tính theo thời gian) |

Hết budget thì ưu tiên ổn định hơn tính năng. **Chaos engineering**: tiêm độ trễ, giết instance, cắt mạng có kiểm soát, bắt đầu ở staging, với giả thuyết và nút dừng. Công cụ: Toxiproxy (test), Chaos Mesh, AWS FIS.

## 8. Lỗi thường gặp

```text
❌ Không đặt timeout (fetch không có timeout tổng mặc định phù hợp cho service)
✅ AbortSignal.timeout ở mọi lời gọi ra ngoài

❌ Health check readiness phụ thuộc mọi downstream → một service chết kéo cả chuỗi "unready"
✅ Readiness phản ánh khả năng phục vụ của chính mình

❌ Circuit breaker chung cho mọi endpoint/tenant
✅ Theo phụ thuộc và nhóm thao tác

❌ Fallback trả dữ liệu giả như thật
✅ Đánh dấu rõ dữ liệu suy giảm
```

## 9. Câu hỏi phỏng vấn

> [!question]- Service phía sau chậm gấp 10 lần, hệ thống của bạn phản ứng ra sao?
> Timeout cắt sớm, bulkhead giới hạn số lời gọi đang chờ, circuit breaker mở và fail fast, phần tuỳ chọn ẩn đi, load shedding ở cửa vào, không retry dồn.

> [!question]- Vì sao retry có thể biến sự cố nhỏ thành sập toàn hệ thống?
> Retry nhân qua các tầng và đến đồng loạt đúng lúc phụ thuộc đang yếu. Giảm bằng retry một tầng, budget, backoff + jitter.

> [!question]- Fail open hay fail closed?
> Tuỳ rủi ro: xác thực, phân quyền, thanh toán thì fail closed. Tính năng phụ, rate limit cho traffic lành tính có thể fail open, quyết định có ghi lại.

## Tham khảo

- [Google SRE Book: Addressing Cascading Failures](https://sre.google/sre-book/addressing-cascading-failures/)
- [AWS Builders' Library: Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)
- [gRPC: Deadlines](https://grpc.io/docs/guides/deadlines/)

Bài trước: [CQRS và event sourcing](./09-cqrs-event-sourcing.md) · Bài sau: [Contract testing](./11-contract-testing.md)
