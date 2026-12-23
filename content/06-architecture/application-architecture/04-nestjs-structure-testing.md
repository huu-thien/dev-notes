---
title: "NestJS: cấu trúc thư mục, cưỡng chế ranh giới và testing"
status: done
---

# NestJS: cấu trúc thư mục, cưỡng chế ranh giới và testing

> [!summary] Tóm tắt 30 giây
> - Thư mục cấp một theo **nghiệp vụ**, bên trong sâu bao nhiêu tuỳ độ phức tạp của module.
> - Ranh giới không được kiểm tra trong CI thì sớm muộn sẽ vỡ.
> - Test theo kiến trúc: domain bằng unit test thuần, adapter bằng **integration test với hạ tầng thật**, vài e2e cho luồng chính.
> - NestJS 12: project ESM mặc định dùng **Vitest**, project CommonJS dùng **Jest**.

## Mục lục

- [1. Ba mức cấu trúc](#1-ba-mức-cấu-trúc)
- [2. NestJS 12 cần biết](#2-nestjs-12-cần-biết)
- [3. Cưỡng chế ranh giới](#3-cưỡng-chế-ranh-giới)
- [4. Test theo kiến trúc](#4-test-theo-kiến-trúc)
- [5. Lỗi thường gặp](#5-lỗi-thường-gặp)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Ba mức cấu trúc

**Mức 1: CRUD, layered** (đúng kiểu `nest generate resource`):

```text
src/modules/categories/
├─ categories.module.ts
├─ categories.controller.ts
├─ categories.service.ts      # dùng ORM trực tiếp
└─ dto/
```

**Mức 2: nhiều use case, vertical slice:**

```text
src/modules/notifications/
├─ notifications.module.ts
├─ index.ts                   # public API
├─ send-notification/
└─ list-notifications/
```

**Mức 3: core domain, hexagonal/DDD:**

```text
src/modules/ordering/
├─ ordering.module.ts
├─ index.ts
├─ domain/
├─ application/
├─ infrastructure/
└─ interface/
```

Toàn dự án:

```text
src/
├─ main.ts
├─ app.module.ts
├─ modules/          # mỗi bounded context một thư mục
├─ platform/         # config, logger, database, auth guard: kỹ thuật
└─ shared/           # rất nhỏ: kiểu dùng chung ổn định
test/                # e2e
```

Một repo dùng **nhiều mức cùng lúc** là bình thường. Ví dụ mức 3 đầy đủ: [domain đặt hàng](../ddd/06-nestjs-ordering-example.md).

`index.ts` là public API:

```ts
export { OrderingModule } from './ordering.module.js';
export { PlaceOrder, type PlaceOrderCommand } from './application/place-order.js';
export type { OrderPlacedV1 } from './contracts/order-placed.js';
```

Không export entity domain hay repository ra ngoài.

## 2. NestJS 12 cần biết

Theo tài liệu và release note chính thức (đoạn này không chạy thử):

| Mục | Thay đổi |
|---|---|
| Module | Package lõi là **ESM**. App CommonJS vẫn chạy nhờ `require(esm)` |
| Node.js | Chạy app: ≥ 20.19 hoặc ≥ 22.12. Chạy lệnh CLI (`nest new`, `generate`, `upgrade`): ≥ 22.22.3, ≥ 24.15 hoặc 26 |
| Project mới | Chọn CJS hoặc ESM. ESM dùng Vitest, CJS dùng Jest, cả hai dùng oxlint |
| Jest | Muốn nạp package ESM của Nest 12 cần Node ≥ 24.9 |
| Validation | Thêm `StandardSchemaValidationPipe` (zod, valibot…) |
| Lifecycle hook | Gọi theo cấp trong cây phụ thuộc: kiểm tra lại code giả định thứ tự |

## 3. Cưỡng chế ranh giới

### dependency-cruiser

```js
// .dependency-cruiser.cjs
module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      severity: 'error',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: { pathNot: '^src/(modules/[^/]+/domain|shared)/' },
    },
    {
      name: 'only-public-api',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: {
        path: '^src/modules/',
        // $1 là module của file đang import
        pathNot: '^src/modules/($1/|[^/]+/index\\.ts$)',
      },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ],
  options: {
    tsPreCompilationDeps: true, // tính cả import chỉ dùng kiểu
    tsConfig: { fileName: 'tsconfig.json' },
    doNotFollow: { path: 'node_modules' },
  },
};
```

```bash
npx depcruise src
```

Cấu hình trên chưa được chạy thử (tại thời điểm viết, bản mới nhất là 18.x, cần Node 22, 24 hoặc ≥ 26). Sau khi thêm, hãy **cố tình vi phạm** một lần để chắc luật bắt được.

Lựa chọn khác: `eslint-plugin-boundaries`, `no-restricted-imports`, hoặc project references/workspace package cho ranh giới cứng nhất.

### Architecture test không cần thư viện

```ts
// test/architecture.test.ts (đặt cạnh ví dụ ordering)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// domain chỉ được import trong chính nó và shared
const ALLOWED = [/^\.\/[^/]+$/, /^\.\.\/\.\.\/shared\//];

test('domain không import ra ngoài', () => {
  const dir = join(import.meta.dirname, '../src/ordering/domain');
  const violations: string[] = [];
  for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.ts')) continue;
    const source = readFileSync(join(dir, file), 'utf8');
    for (const [, target] of source.matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)) {
      if (!ALLOWED.some((rule) => rule.test(target!))) violations.push(`${file} -> ${target}`);
    }
  }
  assert.deepEqual(violations, []);
});
```

Đã chạy trên Node 26 với ví dụ ordering: pass, và fail khi thêm một file import `@nestjs/common`. Regex này bỏ sót `import 'x'` không có `from`, công cụ phân tích thật chắc chắn hơn.

## 4. Test theo kiến trúc

| Lớp | Loại test | Dùng gì | Kiểm tra gì |
|---|---|---|---|
| Domain | Unit | Không mock | Invariant, chuyển trạng thái |
| Application | Unit | **Fake** cho port | Luồng use case |
| Infrastructure | Integration | Database/broker thật (Testcontainers) | SQL, mapping, lock, constraint |
| Interface | Integration | `Test.createTestingModule` + supertest | Route, validation, mã lỗi, guard |
| Toàn hệ | E2E | Vài luồng chính | Lắp ráp đúng |
| Kiến trúc | Fitness function | depcruise, test trên | Ranh giới |

```mermaid
flowchart LR
    U["Nhiều unit test: nhanh"] --> I["Vừa phải integration test"] --> E["Ít e2e: chậm, dễ flaky"]
```

Tỉ lệ tuỳ kiểu module: module CRUD gần như không có domain để unit test, nên **integration test** đáng giá hơn.

### Fake thay vì mock

| | Fake (in-memory) | Mock (`vi.fn`, `jest.fn`) |
|---|---|---|
| Kiểm tra | Trạng thái kết quả | Lời gọi |
| Khi refactor | Ít vỡ | Hay vỡ |
| Rủi ro | Lệch hành vi bản thật | Test xanh nhưng hệ sai |

Chạy **cùng một bộ test hợp đồng** cho fake và adapter thật để fake không lệch.

### Test lớp HTTP

```ts
// test/orders.e2e-spec.ts (Vitest, chưa chạy thử)
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PlaceOrder } from '../src/ordering/application/place-order.js';
import { OrdersController } from '../src/ordering/interface/orders.controller.js';

let app: INestApplication;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    controllers: [OrdersController],
    providers: [{ provide: PlaceOrder, useValue: { execute: async () => ({ orderId: 'o1', total: 1 }) } }],
  }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new StandardSchemaValidationPipe()); // phải cấu hình giống main.ts
  await app.init();
});

afterAll(() => app.close());

it('từ chối body thiếu items', async () => {
  const res = await request(app.getHttpServer()).post('/orders').send({ customerId: 'c', currency: 'VND' });
  expect(res.status).toBe(400);
});
```

> [!warning] Vitest và decorator metadata
> Controller trên inject theo **kiểu** ở constructor, cần `emitDecoratorMetadata`. Trình biến đổi mặc định của Vite không phát metadata này, nên cấu hình cần plugin SWC (`unplugin-swc`) như project mẫu của Nest. Thiếu nó, dependency thành `undefined`.

Pipe và filter đăng ký trong `main.ts` **không** tự có trong test. Gom chúng vào một hàm `configureApp(app)` dùng chung, hoặc đăng ký bằng `APP_PIPE`/`APP_FILTER` trong module.

## 5. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `src/entities`, `src/services` cho cả dự án | Thư mục theo nghiệp vụ |
| Barrel `index.ts` export tất cả | Chỉ export hợp đồng công khai |
| Test service bằng cách mock ORM từng lời gọi | Integration test với database thật |
| SQLite thay PostgreSQL trong test | Cùng loại, cùng phiên bản lớn với production |
| Test dùng chung dữ liệu, chạy theo thứ tự | Mỗi test tự tạo dữ liệu |

## 6. Câu hỏi phỏng vấn

> [!question]- Tổ chức thư mục dự án NestJS thế nào?
> Theo nghiệp vụ, mỗi module có public API. Module phức tạp chia domain/application/infrastructure/interface, module CRUD để phẳng.

> [!question]- Kiến trúc ảnh hưởng testing thế nào?
> Đảo ngược phụ thuộc cho phép test luật nghiệp vụ không cần database. Nhưng adapter vẫn phải test với hạ tầng thật.

> [!question]- Fitness function là gì?
> Kiểm tra tự động một đặc tính kiến trúc trong CI: chiều phụ thuộc, vòng import, thời gian phản hồi, kích thước bundle.

## Tham khảo

- [NestJS: Testing](https://docs.nestjs.com/fundamentals/testing)
- [NestJS 12: migration guide](https://docs.nestjs.com/migration-guide)
- [NestJS 12.0.0 release](https://github.com/nestjs/nest/releases/tag/v12.0.0)
- [dependency-cruiser: rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md)
- [Martin Fowler: The Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html)

---

Bài trước: [Vertical Slice và Modular Monolith](03-vertical-slice-modular-monolith.md) · Bài sau: [ADR và quality attributes](05-adr-quality-attributes.md)
