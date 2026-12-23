---
title: "Contract testing giữa các service"
status: done
---

# Contract testing giữa các service

> [!summary] Tóm tắt 30 giây
> - E2E toàn hệ thống chậm và chập chờn. **Contract test** kiểm riêng từng bên với một hợp đồng chung.
> - **Consumer-driven** (Pact): consumer ghi ra điều nó thật sự dùng, provider phải thoả.
> - **Schema-based** (OpenAPI, Protobuf, Avro): kiểm breaking change theo đặc tả.
> - `can-i-deploy` trả lời: phiên bản này deploy lên môi trường đó có vỡ ai không.

## Mục lục

- [1. Vị trí trong tháp test](#1-vị-trí-trong-tháp-test)
- [2. Consumer-driven contract](#2-consumer-driven-contract)
- [3. Pact với TypeScript](#3-pact-với-typescript)
- [4. Hiểu matching bằng bản tự viết](#4-hiểu-matching-bằng-bản-tự-viết)
- [5. Schema-based và event](#5-schema-based-và-event)
- [6. Trong CI](#6-trong-ci)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vị trí trong tháp test

| Loại | Phạm vi | Bắt được | Tốc độ |
|---|---|---|---|
| Unit | Một hàm/lớp | Logic | Rất nhanh |
| Integration | Service + DB thật (Testcontainers) | SQL, cấu hình | Vừa |
| **Contract** | Một bên + hợp đồng | Lệch API/event giữa hai bên | Nhanh |
| E2E | Cả hệ | Luồng thật, cấu hình triển khai | Chậm, dễ flaky |

Giữ vài E2E cho luồng sống còn, phần còn lại đẩy xuống thấp.

## 2. Consumer-driven contract

```mermaid
sequenceDiagram
    participant C as Consumer CI
    participant B as Pact Broker
    participant P as Provider CI
    C->>C: test với mock server, sinh pact
    C->>B: publish pact (version, branch)
    B->>P: webhook: có pact mới
    P->>P: replay request vào provider thật (stub DB)
    P->>B: publish kết quả verify
    C->>B: can-i-deploy?
    B-->>C: yes hoặc no
```

Điểm chính: provider biết **field nào đang được dùng**, nên xoá field không ai dùng là an toàn.

## 3. Pact với TypeScript

Từ `@pact-foundation/pact` 16, DSL V4 là mặc định (export tên `Pact`, matcher `Matchers` là V3), yêu cầu Node.js 20 trở lên.

```ts
// consumer.spec.ts  (minh hoạ theo tài liệu Pact, chưa chạy)
import { Pact, Matchers } from '@pact-foundation/pact';
const { like, integer } = Matchers;

const pact = new Pact({ consumer: 'web-bff', provider: 'order-service' });

it('lấy đơn hàng', () =>
  pact
    .addInteraction()
    .given('đơn 42 tồn tại')
    .uponReceiving('yêu cầu lấy đơn 42')
    .withRequest('GET', '/orders/42')
    .willRespondWith(200, (b) => {
      b.jsonBody({ id: integer(42), status: like('PAID') });
    })
    .executeTest(async (mock) => {
      const res = await fetch(`${mock.url}/orders/42`);
      expect((await res.json()).id).toBe(42);
    }));
```

Provider verify bằng `Verifier`, khai `stateHandlers` để dựng dữ liệu cho mỗi `given`.

Nguyên tắc viết: chỉ khẳng định điều consumer cần, dùng matcher theo **kiểu** thay vì giá trị cụ thể, không đưa test nghiệp vụ của provider vào pact.

## 4. Hiểu matching bằng bản tự viết

```ts
type Shape = { [k: string]: 'string' | 'number' | 'boolean' | Shape };

export function verify(contract: Shape, actual: unknown, path = '$'): string[] {
  if (typeof actual !== 'object' || actual === null) return [`${path}: không phải object`];
  const obj = actual as Record<string, unknown>;
  return Object.entries(contract).flatMap(([key, type]) => {
    const p = `${path}.${key}`;
    if (!(key in obj)) return [`${p}: thiếu`];
    if (typeof type === 'object') return verify(type, obj[key], p);
    return typeof obj[key] === type ? [] : [`${p}: cần ${type}, nhận ${typeof obj[key]}`];
  }); // field thừa được bỏ qua: tolerant reader
}

const contract: Shape = { id: 'number', total: { amount: 'string' } };
console.log(verify(contract, { id: 1, total: { amount: '10.00' }, extra: true })); // []
console.log(verify(contract, { id: '1', total: {} }));
// [ '$.id: cần number, nhận string', '$.total.amount: thiếu' ]
```

## 5. Schema-based và event

| Contract | Công cụ kiểm breaking change |
|---|---|
| OpenAPI | `oasdiff`, xem [OpenAPI trong CI](../../04-backend/api-design/08-openapi.md#6-công-cụ-trong-ci) |
| Protobuf | `buf breaking` |
| GraphQL | GraphQL Inspector, schema registry |
| Avro/JSON Schema/Protobuf trên Kafka | [Schema Registry](../kafka-study-pack/04-ecosystem/02-schema-registry.md) compatibility mode |
| AsyncAPI | Mô tả channel và message cho hệ event |

Pact cũng có **message pact** cho event: test handler của consumer với message mẫu, và kiểm provider sinh đúng message đó.

| | Consumer-driven | Schema-based |
|---|---|---|
| Biết consumer dùng gì | Có | Không |
| API công khai, consumer không kiểm soát | Khó áp dụng | Phù hợp |
| Công sức | Cả hai bên phải tham gia | Một đặc tả + kiểm diff |

Schema tương thích chưa chắc **ý nghĩa** tương thích: đổi đơn vị từ đồng sang xu vẫn là `integer`.

## 6. Trong CI

```bash
# sau test của consumer
pact-broker publish ./pacts --consumer-app-version "$GIT_SHA" --branch "$BRANCH"
# trước khi deploy
pact-broker can-i-deploy --pacticipant web-bff --version "$GIT_SHA" --to-environment production
# sau khi deploy
pact-broker record-deployment --pacticipant web-bff --version "$GIT_SHA" --environment production
```

(Lệnh theo tài liệu Pact Broker, chưa chạy.) Bật *pending pacts* để pact mới chưa đạt không làm đỏ build của provider ngay.

## 7. Lỗi thường gặp

```text
❌ Pact khẳng định chính xác từng giá trị → provider đổi dữ liệu mẫu là đỏ
✅ Matcher theo kiểu

❌ Copy file pact bằng tay giữa repo
✅ Broker, gắn version theo git SHA

❌ Có contract test nhưng không chặn deploy
✅ can-i-deploy là cổng trong pipeline

❌ Coi contract test thay mọi integration test
✅ Nó chỉ kiểm hình dạng và kịch bản đã khai
```

## 8. Câu hỏi phỏng vấn

> [!question]- Contract test khác integration test?
> Contract test không chạy hai service cùng lúc: mỗi bên so với hợp đồng. Integration test chạy với phụ thuộc thật.

> [!question]- Xoá một field thế nào cho an toàn?
> Kiểm consumer nào dùng (pact, log truy cập), đánh dấu deprecated, chờ consumer nâng cấp, `can-i-deploy` xác nhận, rồi xoá.

> [!question]- Làm sao biết phiên bản nào đang chạy production?
> Ghi lại deployment vào broker (`record-deployment`), verify phải bao phủ các phiên bản đang chạy chứ không chỉ nhánh chính.

## Tham khảo

- [Pact documentation](https://docs.pact.io/)
- [pact-js: migration lên 16](https://docs.pact.io/implementation_guides/javascript/docs/migrations/16)
- [Martin Fowler: ContractTest](https://martinfowler.com/bliki/ContractTest.html)
- [buf breaking](https://buf.build/docs/breaking/)
- [AsyncAPI](https://www.asyncapi.com/)

Bài trước: [Resilience](./10-resilience.md) · Bài sau: [Observability](./12-observability.md)
