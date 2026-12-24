---
title: "TypeScript: mẫu hay dùng và anti-pattern"
status: done
---

# TypeScript: mẫu hay dùng và anti-pattern

> [!summary] Tóm tắt
> - Thiết kế kiểu sao cho **trạng thái sai không biểu diễn được**: discriminated union thay cho nhiều field optional.
> - Branded type phân biệt các giá trị cùng kiểu nền (`string`, `number`) mà không tốn gì lúc runtime. Result type đưa lỗi nghiệp vụ vào chữ ký hàm.
> - Một nguồn sự thật: dẫn xuất kiểu (`typeof`, `z.infer`, `Pick`) thay vì chép lại.
> - Tránh `any`, `as`, `!` và `@ts-ignore` để "cho qua". Mỗi cái đều tắt một phần kiểm tra, và lỗi chỉ lộ ra lúc chạy.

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

Đơn hàng có vòng đời: nháp, đã thanh toán, đã giao. Mỗi trạng thái có field khác nhau: `paidAt` chỉ tồn tại sau khi thanh toán, `tracking` chỉ tồn tại sau khi giao. Cách viết tự nhiên là một object với nhiều field optional:

```ts
type OrderBad = { status: string; items: string[]; paidAt?: Date; tracking?: string };
// { status: 'draft', tracking: 'VN123' } vẫn hợp lệ với kiểu này
```

Kiểu này cho phép tổ hợp vô lý. Discriminated union thì biểu diễn đúng từng trạng thái:

```ts
type Order =
  | { status: 'draft'; items: string[] }
  | { status: 'paid'; items: string[]; paidAt: Date }
  | { status: 'shipped'; items: string[]; paidAt: Date; tracking: string };

type Draft = Extract<Order, { status: 'draft' }>;
type Paid = Extract<Order, { status: 'paid' }>;

const pay = (o: Draft): Paid => ({ ...o, status: 'paid', paidAt: new Date() });

declare const shipped: Extract<Order, { status: 'shipped' }>;
pay(shipped); // ❌ TS2345: 'shipped' không gán được cho Draft
```

Trace lỗi: `pay` yêu cầu `Draft`, tức `status` phải là `'draft'`. `shipped` có `status: 'shipped'`, nên discriminant không khớp và TypeScript báo lỗi ngay. Không cần code kiểm tra runtime.

Discriminant (`status`) là literal type. Khi `switch` theo nó, TypeScript thu hẹp kiểu trong từng nhánh, nên chỉ được đọc các field của nhánh đó. Xem [exhaustive check](03-interfaces-unions-narrowing.md#6-exhaustive-check) để biết cách buộc `switch` xử lý hết mọi nhánh.

## 2. Branded type

TypeScript dùng structural typing: hai kiểu cùng hình dạng thì thay thế được cho nhau. Nếu `UserId` và `OrderId` đều là `string`, hàm nhận `UserId` sẽ nhận nhầm `OrderId` mà không báo gì.

Branded type thêm một property ảo vào kiểu. Property đó chỉ tồn tại trong kiểu, không có giá trị lúc runtime:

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
getUser('u_1'); // ❌ TS2345: string không gán được cho UserId
const misuse = (orderId: OrderId) => getUser(orderId); // ❌ TS2345: OrderId không gán được cho UserId
console.log(typeof toUserId('u_2')); // string
```

`declare const brand: unique symbol` tạo một key duy nhất chỉ tồn tại trong kiểu. `Brand<string, 'UserId'>` là giao của `string` với object có property `[brand]: 'UserId'`. Chuỗi thường không có property đó, nên bị từ chối. Giá trị thật vẫn là chuỗi thuần, và `typeof` cho `string`.

Chỗ `as UserId` là điểm duy nhất được ép kiểu, nằm ngay sau kiểm tra regex. Mọi nơi khác chỉ nhận `UserId` từ hàm này. Đây là nguyên tắc: ép kiểu được tập trung ở một hàm có kiểm tra, không rải rác khắp code.

Dùng branded type cho ID, số tiền, chuỗi đã validate hoặc đã escape (ví dụ `SafeHtml`), và đường dẫn đã chuẩn hoá.

## 3. Result type

Exception không hiện trong chữ ký hàm: nhìn `parsePrice(s: string): number` không biết nó có thể ném lỗi. Với lỗi **nghiệp vụ dự kiến được** (input sai, không tìm thấy), trả về một kết quả có thể là lỗi, và đưa lỗi vào kiểu:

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

parsePrice('1').value; // ❌ TS2339: 'value' không tồn tại trên Result (phải kiểm tra ok trước)
```

Vì `Result` là discriminated union theo `ok`, muốn lấy `value` phải kiểm tra `ok` trước. Compiler buộc người gọi xử lý lỗi, trong khi exception có thể bị bỏ qua mà không ai biết.

| | Exception | Result |
|---|---|---|
| Thấy trong chữ ký | Không | Có |
| Compiler buộc xử lý | Không | Có. Phải kiểm tra `ok` mới lấy được `value` |
| Hợp với | Lỗi bất thường, bug, lỗi hạ tầng | Lỗi nghiệp vụ, dự kiến được |

Result không thay thế exception hoàn toàn. Lỗi như mất kết nối database vẫn nên ném exception, vì không có giá trị hợp lý nào để trả về.

## 4. Map handler có kiểu

Một bảng ánh xạ từ tên sự kiện sang payload làm nguồn duy nhất cho mọi chữ ký. Thêm sự kiện mới chỉ cần sửa bảng, và mọi nơi `on`, `emit` đều được kiểm tra lại:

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
const thieu = () => bus.emit('order.paid', { id: '1' }); // ❌ TS2741: thiếu 'amount'
const la = () => bus.emit('order.cancelled', {}); // ❌ TS2345: sự kiện không tồn tại
```

Trace `bus.emit('order.paid', ...)`: `K` được suy ra là `'order.paid'` từ tham số đầu. Kiểu của payload là `M[K]`, tức `{ id: string; amount: number }`. Object literal thiếu `amount` nên không khớp.

Mapped type `#handlers` giữ kiểu của từng sự kiện riêng: handler của `order.paid` nhận đúng `{ id; amount }`, không lẫn với `user.created`. `#handlers` là private field (cú pháp `#`), nên không ai đọc được trực tiếp từ bên ngoài class.

## 5. Builder tích luỹ kiểu

Builder thường để kiểu kết quả là object chung chung. Ở đây mỗi lần gọi `set` trả về một `Builder` với kiểu mở rộng, nên kiểu cuối cùng chứa đúng các key đã set:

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
cfg.user; // ❌ TS2339: 'user' không tồn tại
```

Trace kiểu: `new Builder()` có `T = {}`. Sau `set('host', 'db')`, `T` là `{} & Record<'host', string>`. Sau `set('port', 5432)`, `T` là `{} & Record<'host', string> & Record<'port', number>`. `build()` trả về đúng kiểu đó.

Các `as` nằm trong phần cài đặt của `set` và constructor. Người dùng không thấy chúng và nhận được kiểu chính xác. Đây là trade-off: một chỗ ép kiểu có kiểm soát đổi lấy trải nghiệm an toàn ở chỗ dùng.

## 6. Xử lý catch

`throw` có thể ném bất kỳ giá trị nào: chuỗi, số, `null`. Vì vậy biến trong `catch` có kiểu `unknown` (khi bật `useUnknownInCatchVariables`, đã bật trong `strict`). Không được giả định nó là `Error`:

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

`instanceof` thu hẹp `unknown` thành `NotFoundError`, nên trong nhánh đó `e.id` có kiểu `string`. `name` được gán lại để log và `stack` hiển thị đúng tên lớp.

## 7. Anti-pattern

| ❌ Anti-pattern | Vì sao | ✅ Thay bằng |
|---|---|---|
| `any` | Tắt kiểm tra và lan sang các biến gán từ nó | `unknown`, generic |
| `as` để hết lỗi | Che lỗi thật, compiler tin vào lời khẳng định của bạn | Narrowing, `satisfies`, validator |
| `x!` khắp nơi | Giả định không có `null`, vỡ lúc chạy | Kiểm tra, `??`, ném lỗi rõ ràng |
| `@ts-ignore` | Giấu cả lỗi mới xuất hiện sau này | `@ts-expect-error` kèm lý do |
| `Function`, `Object`, `String` (kiểu wrapper) | Quá rộng, gần như nhận mọi thứ | Chữ ký cụ thể, `string` |
| Nhiều field optional để mô tả trạng thái | Cho phép tổ hợp vô lý | Discriminated union |
| Chép lại kiểu ở nhiều nơi | Lệch nhau khi một chỗ đổi | `Pick`, `Omit`, `typeof`, `z.infer` |
| Generic chỉ dùng một lần | Không thêm ràng buộc nào, chỉ làm code khó đọc | Kiểu cụ thể hoặc `unknown` |
| Type gymnastics phức tạp | Khó đọc, chậm khi kiểm tra | Kiểu tường minh, đặt tên trung gian |
| Boolean flag làm tham số | Gọi `f(true, false, true)` không rõ nghĩa | Options object, union literal |

```ts
// ❌ @ts-expect-error cũng là một phép kiểm tra: khi hết lỗi, chính nó báo
// @ts-expect-error minh hoạ // ❌ TS2578: directive không dùng đến
const fine: number = 1;

// ✅ dùng đúng chỗ: có lỗi thật và được cố ý
// @ts-expect-error cố ý truyền sai để test validation
const wrong: number = 'x';
```

`@ts-expect-error` khác `@ts-ignore` ở chỗ nó báo lỗi khi không còn lỗi nào để bỏ qua. Vì vậy khi sửa xong bug, directive sẽ tự báo để dọn đi.

```ts
// ❌ thu hẹp bằng niềm tin: as không kiểm tra gì lúc chạy
declare const input: string | number;
(input as string).toUpperCase(); // lỗi nếu input thật là number

// ✅ thu hẹp bằng kiểm tra
if (typeof input === 'string') input.toUpperCase();
```

> [!tip] Nhờ công cụ canh giữ
> `typescript-eslint` với cấu hình `strict-type-checked` bắt được `no-explicit-any`, `no-non-null-assertion`, `no-floating-promises`, `switch-exhaustiveness-check`. Đưa các quy tắc này vào CI thì anti-pattern không lọt vào code mới.

## 8. Câu hỏi phỏng vấn

> [!question]- "Make illegal states unrepresentable" nghĩa là gì?
> Mô hình kiểu sao cho tổ hợp dữ liệu vô lý không viết ra được. Thường làm bằng discriminated union: mỗi trạng thái là một nhánh với đúng các field của nó.

> [!question]- Branded type giải quyết gì, và có tốn runtime không?
> Phân biệt các giá trị cùng kiểu nền trong hệ structural. Không tốn runtime, vì property `[brand]` chỉ tồn tại trong kiểu.

> [!question]- Khi nào dùng `as` là chấp nhận được?
> Khi bạn biết điều compiler không thể biết và đã kiểm chứng: sau validate trong hàm tạo branded type, bên trong cài đặt của một API có kiểu chặt, hoặc khi làm việc với DOM. Ngoài các trường hợp đó, thu hẹp bằng kiểm tra.

## Tham khảo

- [Handbook: Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)
- [typescript-eslint: shared configs](https://typescript-eslint.io/users/configs/)

Bài trước: [Validate dữ liệu runtime](12-runtime-validation.md) · Bài sau: [Câu hỏi phỏng vấn](14-interview-questions.md)
