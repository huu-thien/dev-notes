---
title: "TypeScript: mẫu hay dùng và anti-pattern"
status: done
---

# TypeScript: mẫu hay dùng và anti-pattern

> [!summary] Tóm tắt 30 giây
> - Thiết kế kiểu sao cho **trạng thái sai không biểu diễn được**.
> - Branded type chống lẫn các giá trị cùng kiểu nền; Result type đưa lỗi vào chữ ký.
> - Một nguồn sự thật: dẫn xuất kiểu (`typeof`, `z.infer`, `Pick`) thay vì chép lại.
> - Tránh `any`, `as`, `!`, `// @ts-ignore` để "cho qua".

## Mục lục

- [1. Trạng thái bằng discriminated union](#1-trạng-thái-bằng-discriminated-union)
- [2. Branded type](#2-branded-type)
- [3. Result type](#3-result-type)
- [4. Map handler có kiểu](#4-map-handler-có-kiểu)
- [5. Builder tích luỹ kiểu](#5-builder-tích-luỹ-kiểu)
- [6. Xử lý catch](#6-xử-lý-catch)
- [7. Anti-pattern](#7-anti-pattern)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Trạng thái bằng discriminated union

```ts
type Order =
  | { status: 'draft'; items: string[] }
  | { status: 'paid'; items: string[]; paidAt: Date }
  | { status: 'shipped'; items: string[]; paidAt: Date; tracking: string };

type Draft = Extract<Order, { status: 'draft' }>;
type Paid = Extract<Order, { status: 'paid' }>;

const pay = (o: Draft): Paid => ({ ...o, status: 'paid', paidAt: new Date() });

declare const shipped: Extract<Order, { status: 'shipped' }>;
pay(shipped); // ❌ TS2345
```

Chuyển trạng thái sai bị chặn ngay lúc viết code. Xem [exhaustive check](03-interfaces-unions-narrowing.md#6-exhaustive-check).

## 2. Branded type

Structural typing cho phép truyền nhầm `OrderId` vào chỗ cần `UserId`. Gắn thêm một "nhãn" chỉ tồn tại ở mức kiểu:

```ts
declare const brand: unique symbol;
type Brand<T, B> = T & { readonly [brand]: B };

type UserId = Brand<string, 'UserId'>;
type OrderId = Brand<string, 'OrderId'>;

function toUserId(s: string): UserId {
  if (!/^u_\d+$/.test(s)) throw new Error('UserId không hợp lệ');
  return s as UserId;           // chỗ DUY NHẤT được ép kiểu
}

const getUser = (id: UserId) => `user ${id}`;
console.log(getUser(toUserId('u_1'))); // user u_1
getUser('u_1'); // ❌ TS2345
const misuse = (orderId: OrderId) => getUser(orderId); // ❌ TS2345
console.log(typeof toUserId('u_2')); // string
```

Lúc chạy vẫn là `string` thường, không tốn gì. Dùng cho ID, tiền tệ, chuỗi đã validate hoặc đã escape.

## 3. Result type

Exception không xuất hiện trong chữ ký hàm. Với lỗi **dự kiến được**, trả về giá trị:

```ts
type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
type ParseError = 'empty' | 'not-a-number';

function parsePrice(s: string): Result<number, ParseError> {
  if (!s.trim()) return { ok: false, error: 'empty' };
  const n = Number(s);
  return Number.isFinite(n) ? { ok: true, value: n } : { ok: false, error: 'not-a-number' };
}

for (const s of ['10', '', 'abc']) {
  const r = parsePrice(s);
  console.log(r.ok ? r.value : r.error);
}
// in: 10
// in: empty
// in: not-a-number

parsePrice('1').value; // ❌ TS2339
```

| | Exception | Result |
|---|---|---|
| Thấy trong chữ ký | Không | Có |
| Bắt buộc xử lý | Không | Có, muốn lấy `value` phải kiểm tra |
| Hợp với | Lỗi bất thường, bug | Lỗi nghiệp vụ |

## 4. Map handler có kiểu

Một bảng mô tả sự kiện làm nguồn cho mọi chữ ký.

```ts
type Events = {
  'user.created': { id: string };
  'order.paid': { id: string; amount: number };
};

class Emitter<M> {
  #handlers: { [K in keyof M]?: ((p: M[K]) => void)[] } = {};

  on<K extends keyof M>(event: K, fn: (payload: M[K]) => void) {
    (this.#handlers[event] ??= []).push(fn);
  }
  emit<K extends keyof M>(event: K, payload: M[K]) {
    this.#handlers[event]?.forEach((fn) => fn(payload));
  }
}

const bus = new Emitter<Events>();
bus.on('order.paid', (p) => console.log(p.amount));
bus.emit('order.paid', { id: '1', amount: 500 }); // in: 500
const thieu = () => bus.emit('order.paid', { id: '1' }); // ❌ TS2741
const la = () => bus.emit('order.cancelled', {}); // ❌ TS2345
```

## 5. Builder tích luỹ kiểu

```ts
class Builder<T extends object = {}> {
  constructor(private readonly data: T = {} as T) {}

  set<K extends string, V>(key: K, value: V): Builder<T & Record<K, V>> {
    return new Builder({ ...this.data, [key]: value } as T & Record<K, V>);
  }
  build(): T { return this.data; }
}

const cfg = new Builder().set('host', 'db').set('port', 5432).build();
const port = cfg.port; // kiểu: number
console.log(cfg.host, port); // db 5432
cfg.user; // ❌ TS2339
```

`as` nằm gọn trong phần cài đặt, người dùng nhận kiểu chính xác.

## 6. Xử lý catch

`throw` ném được mọi giá trị nên biến `catch` là `unknown`.

```ts
function toError(e: unknown): Error {
  return e instanceof Error ? e : new Error(String(e));
}

try {
  throw 'boom';
} catch (e) {
  console.log(toError(e).message); // boom
}

class NotFoundError extends Error {
  override name = 'NotFoundError';
  constructor(readonly id: string, options?: ErrorOptions) {
    super(`Không tìm thấy ${id}`, options);
  }
}
try {
  throw new NotFoundError('7', { cause: 'db' });
} catch (e) {
  if (e instanceof NotFoundError) console.log(e.id, e.message); // 7 Không tìm thấy 7
}
```

## 7. Anti-pattern

| ❌ Anti-pattern | Vì sao | ✅ Thay bằng |
|---|---|---|
| `any` | Tắt kiểm tra và lây lan | `unknown`, generic |
| `as` để hết lỗi | Che bug | Narrowing, `satisfies`, validator |
| `x!` khắp nơi | Vỡ lúc chạy | Kiểm tra, `??`, ném lỗi rõ ràng |
| `@ts-ignore` | Giấu cả lỗi mới | `@ts-expect-error` kèm lý do |
| `Function`, `Object`, `String` | Quá rộng | Chữ ký cụ thể, `string` |
| Nhiều field optional để mô tả trạng thái | Cho phép tổ hợp vô lý | Discriminated union |
| Chép lại kiểu ở nhiều nơi | Lệch nhau | `Pick`, `Omit`, `typeof`, `z.infer` |
| Generic chỉ dùng một lần | Ép kiểu ngầm | Kiểu cụ thể hoặc `unknown` |
| Type gymnastics phức tạp | Khó đọc, chậm | Kiểu tường minh |
| Boolean cờ nhiều tham số | Khó đọc | Object tham số, union literal |

```ts
// ❌ expect-error cũng là một phép kiểm tra: hết lỗi thì chính nó báo
// @ts-expect-error minh hoạ // ❌ TS2578
const fine: number = 1;

// ✅ dùng đúng chỗ
// @ts-expect-error cố ý truyền sai để test validation
const wrong: number = 'x';
```

```ts
// ❌ thu hẹp "bằng niềm tin"
declare const input: string | number;
(input as string).toUpperCase();

// ✅
if (typeof input === 'string') input.toUpperCase();
```

> [!tip] Nhờ công cụ canh giữ
> `typescript-eslint` với cấu hình `strict-type-checked` bắt được `no-explicit-any`, `no-non-null-assertion`, `no-floating-promises`, `switch-exhaustiveness-check`.

## 8. Câu hỏi phỏng vấn

> [!question]- "Make illegal states unrepresentable" nghĩa là gì?
> Mô hình kiểu sao cho tổ hợp dữ liệu vô lý không viết ra được, thường bằng discriminated union.

> [!question]- Branded type giải quyết gì?
> Phân biệt các giá trị cùng kiểu nền trong hệ structural, không tốn chi phí runtime.

> [!question]- Khi nào dùng `as` là chấp nhận được?
> Khi bạn biết điều compiler không thể biết và đã kiểm chứng: sau validate trong hàm tạo brand, bên trong cài đặt của một API có kiểu chặt, DOM.

## Tham khảo

- [Handbook: Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)
- [typescript-eslint: shared configs](https://typescript-eslint.io/users/configs/)

Bài trước: [Validate dữ liệu runtime](12-runtime-validation.md) · Bài sau: [Câu hỏi phỏng vấn](14-interview-questions.md)
