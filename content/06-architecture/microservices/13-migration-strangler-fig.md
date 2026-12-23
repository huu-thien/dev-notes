---
title: "Chuyển đổi từ monolith: strangler fig"
status: done
---

# Chuyển đổi từ monolith: strangler fig

> [!summary] Tóm tắt 30 giây
> - Đừng viết lại toàn bộ một lần. Đặt một **lớp chuyển hướng** trước monolith, tách từng phần, chuyển traffic dần.
> - Mỗi bước phải **đảo ngược được** và đem lại giá trị ngay.
> - Phần khó nhất là **dữ liệu**: chuyển quyền sở hữu, đồng bộ, đối soát.
> - Xong thì **xoá code cũ**, nếu không sẽ phải nuôi hai hệ thống.

## Mục lục

- [1. Mô hình](#1-mô-hình)
- [2. Chọn phần tách trước](#2-chọn-phần-tách-trước)
- [3. Chuyển traffic](#3-chuyển-traffic)
- [4. Branch by abstraction](#4-branch-by-abstraction)
- [5. Chuyển dữ liệu](#5-chuyển-dữ-liệu)
- [6. Anti-corruption layer](#6-anti-corruption-layer)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Mô hình

Tên lấy từ cây đa bóp nghẹt: mọc quanh cây chủ rồi dần thay thế.

```mermaid
flowchart LR
    subgraph B1["Bước 1"]
        C1["Client"] --> P1["Proxy"] --> M1["Monolith"]
    end
    subgraph B2["Bước 2"]
        C2["Client"] --> P2["Proxy"]
        P2 -- "/notifications" --> S2["Service mới"]
        P2 -- "còn lại" --> M2["Monolith"]
    end
    subgraph B3["Bước n"]
        C3["Client"] --> P3["Proxy"] --> S3["Các service"]
    end
```

## 2. Chọn phần tách trước

| Tiêu chí | Ưu tiên |
|---|---|
| Ít phụ thuộc, ít dữ liệu chung | Dễ, dùng để học và dựng nền tảng (ví dụ notification) |
| Thay đổi thường xuyên | Lợi ích phát hành rõ |
| Nhu cầu scale hoặc cô lập riêng | Giải quyết đau thật |
| Lõi phức tạp, dính chặt | Để sau, khi đã quen |

Bước 0 luôn là: test bao quanh hành vi hiện tại, observability, pipeline, và proxy đứng trước mà chưa đổi gì.

## 3. Chuyển traffic

| Kỹ thuật | Cách làm | Kiểm được |
|---|---|---|
| **Shadow** (mirroring) | Gửi bản sao request sang service mới, bỏ response | Hiệu năng, khác biệt kết quả. Chỉ cho thao tác **không ghi** hoặc đã cô lập side effect |
| **Canary** | 1% → 10% → 100% | Lỗi thật trên một phần người dùng |
| **Feature flag** | Chuyển theo user/tenant | Bật tắt tức thì |

```ts
import { createHash } from 'node:crypto';

/** Cùng một key luôn ra cùng một đích ở một mức percent, tăng percent không đá người cũ về */
export function route(key: string, percent: number): 'new' | 'legacy' {
  const bucket = createHash('sha256').update(key).digest().readUInt32BE(0) % 100;
  return bucket < percent ? 'new' : 'legacy';
}

const users = Array.from({ length: 1000 }, (_, i) => `u${i}`);
const at10 = users.filter((u) => route(u, 10) === 'new');
console.log(at10.every((u) => route(u, 50) === 'new'));       // true
console.log(users.every((u) => route(u, 0) === 'legacy'));    // true
console.log(users.every((u) => route(u, 100) === 'new'));     // true
```

Trên hạ tầng: chia weight ở [Gateway API](./04-api-gateway-bff.md#5-công-cụ) hoặc mesh.

## 4. Branch by abstraction

Khi phần cần tách nằm sâu bên trong, không chặn được ở proxy:

```ts
export interface Notifier {
  send(userId: string, text: string): Promise<void>;
}

export class SwitchingNotifier implements Notifier {
  private legacy: Notifier;
  private remote: Notifier;
  private useRemote: (userId: string) => boolean;

  constructor(legacy: Notifier, remote: Notifier, useRemote: (userId: string) => boolean) {
    this.legacy = legacy;
    this.remote = remote;
    this.useRemote = useRemote;
  }

  send(userId: string, text: string) {
    return (this.useRemote(userId) ? this.remote : this.legacy).send(userId, text);
  }
}
```

Thứ tự làm: tạo interface, cho code cũ dùng interface, viết implementation gọi service mới, chuyển dần, xoá implementation cũ.

## 5. Chuyển dữ liệu

```mermaid
flowchart TD
    A["1. Monolith vẫn là chủ. Service mới đọc qua API của monolith"] --> B["2. Đồng bộ sang db mới bằng CDC hoặc outbox, backfill dữ liệu cũ"]
    B --> C["3. So sánh kết quả đọc giữa hai bên"]
    C --> D["4. Chuyển đọc sang service mới"]
    D --> E["5. Chuyển ghi: service mới là chủ, đồng bộ ngược nếu monolith còn cần đọc"]
    E --> F["6. Cắt đồng bộ, xoá bảng cũ"]
```

Nguyên tắc: tại mọi thời điểm mỗi dữ liệu có **đúng một chủ ghi**. Tránh dual write từ ứng dụng, dùng [outbox hoặc CDC](./08-outbox-inbox-idempotency.md).

Backfill phải chạy song song với đồng bộ thay đổi mà không ghi đè bản mới hơn (so version hoặc `updated_at`). Đối soát theo số dòng và checksum theo lô.

Bước chuyển quyền ghi là khó đảo ngược nhất: chuẩn bị đồng bộ ngược trước khi chuyển để còn đường lui.

## 6. Anti-corruption layer

Service mới không nên nhiễm model cũ. Đặt lớp dịch ở biên:

```ts
type LegacyOrder = { ORD_NO: string; STS: '1' | '9'; AMT: string };
type Order = { id: string; status: 'open' | 'cancelled'; amount: string };

export const toOrder = (l: LegacyOrder): Order => ({
  id: l.ORD_NO.trim(),
  status: l.STS === '9' ? 'cancelled' : 'open',
  amount: l.AMT,
});

console.log(toOrder({ ORD_NO: 'A1  ', STS: '9', AMT: '10.00' }));
// { id: 'A1', status: 'cancelled', amount: '10.00' }
```

## 7. Lỗi thường gặp

```text
❌ Big bang rewrite, hai năm không phát hành
✅ Tách từng lát, mỗi lát chạy production

❌ Tách code nhưng vẫn dùng chung bảng "tạm thời"
✅ Lịch chuyển dữ liệu có hạn

❌ Shadow traffic với thao tác ghi → gửi email, trừ tiền hai lần
✅ Chỉ shadow đọc, hoặc stub side effect

❌ Không xoá code cũ
✅ "Xong" nghĩa là code và bảng cũ đã gỡ
```

## 8. Câu hỏi phỏng vấn

> [!question]- Bạn migrate một monolith thế nào?
> Đo và xác định điểm đau, dựng observability và pipeline, đặt proxy, chọn một lát ít rủi ro, chuyển dần bằng flag/canary, chuyển dữ liệu theo từng pha có đối soát, xoá cũ, lặp lại.

> [!question]- Làm sao rollback sau khi đã chuyển ghi?
> Phải có đồng bộ ngược từ store mới về cũ trong giai đoạn quan sát, khi đó chỉ cần đổi routing. Không chuẩn bị thì coi như đi một chiều.

> [!question]- Khi nào nên dừng việc tách?
> Khi điểm đau đã hết. Monolith còn lại nhỏ và ổn định là kết quả tốt.

## Tham khảo

- [Martin Fowler: StranglerFigApplication](https://martinfowler.com/bliki/StranglerFigApplication.html)
- [Strangler fig pattern (microservices.io)](https://microservices.io/patterns/refactoring/strangler-application.html)
- [Martin Fowler: BranchByAbstraction](https://martinfowler.com/bliki/BranchByAbstraction.html)

Bài trước: [Observability](./12-observability.md) · Bài sau: [Serverless](./14-serverless.md)
