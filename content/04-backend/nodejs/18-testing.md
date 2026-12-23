---
title: "Testing với node:test"
status: done
---

# Testing với node:test

> [!summary] Tóm tắt 30 giây
> - `node:test` và `node:assert/strict` **stable**, không cần cài gì: `node --test`.
> - Có sẵn `describe`, `it`, hook, mock function, **mock timers**, watch mode.
> - Coverage (`--experimental-test-coverage`) và mock module (`mock.module`) vẫn còn experimental.
> - Test HTTP bằng cách `listen(0)` rồi `fetch`, hoặc dùng Supertest.

## Mục lục

- [1. Test đầu tiên](#1-test-đầu-tiên)
- [2. describe, hook, lọc test](#2-describe-hook-lọc-test)
- [3. Assert](#3-assert)
- [4. Mock](#4-mock)
- [5. Test HTTP](#5-test-http)
- [6. CLI hữu ích](#6-cli-hữu-ích)
- [7. Chọn công cụ](#7-chọn-công-cụ)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Test đầu tiên

```ts
// sum.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';

const sum = (...n: number[]) => n.reduce((a, b) => a + b, 0);

test('cộng các số', () => {
  assert.equal(sum(1, 2, 3), 6);
});

test('mảng rỗng', () => {
  assert.equal(sum(), 0);
});
```

```bash
node --test                 # tự tìm *.test.{js,mjs,cjs,ts,...} và thư mục test/
node --test --watch
```

## 2. describe, hook, lọc test

```js
// cart.test.mjs
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

class Cart {
  items = [];
  add(price) {
    if (price <= 0) throw new RangeError('giá phải dương');
    this.items.push(price);
  }
  get total() { return this.items.reduce((a, b) => a + b, 0); }
}

describe('Cart', () => {
  let cart;
  beforeEach(() => { cart = new Cart(); });

  it('bắt đầu rỗng', () => assert.equal(cart.total, 0));
  it('cộng giá', () => { cart.add(10); cart.add(5); assert.equal(cart.total, 15); });
  it('từ chối giá âm', () => assert.throws(() => cart.add(-1), RangeError));
  it('chạy async', async () => {
    await assert.rejects(Promise.reject(new Error('x')), /x/);
  });
  it.todo('mã giảm giá');
});
```

Hook: `before`, `after`, `beforeEach`, `afterEach`. Đánh dấu `it.skip`, `it.todo`, `it.only` (chạy với `--test-only`). Lọc theo tên: `--test-name-pattern="cộng"`.

Mỗi **file** test mặc định chạy trong một process riêng, nên global không rò giữa các file.

## 3. Assert

| Hàm | Dùng cho |
|---|---|
| `equal`, `strictEqual` | `Object.is` (ở bản `/strict`) |
| `deepEqual` | So sâu object, mảng |
| `partialDeepStrictEqual` | Chỉ so các field nêu ra |
| `ok` | Truthy |
| `throws`, `rejects` | Lỗi sync, async |
| `match` | Regex |

Luôn import từ `node:assert/strict`: bản thường dùng `==`.

```js
// assert.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('so sánh object', () => {
  const user = { id: 1, name: 'An', createdAt: new Date() };
  assert.partialDeepStrictEqual(user, { id: 1, name: 'An' });
});
```

## 4. Mock

```js
// mock.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

async function notify(mailer, user) {
  if (!user.email) return false;
  await mailer.send(user.email);
  return true;
}

test('mock function', async () => {
  const mailer = { send: mock.fn(async () => {}) };
  assert.equal(await notify(mailer, { email: 'an@example.com' }), true);
  assert.equal(mailer.send.mock.callCount(), 1);
  assert.deepEqual(mailer.send.mock.calls[0].arguments, ['an@example.com']);
});

test('mock method, tự khôi phục sau test', (t) => {
  t.mock.method(Math, 'random', () => 0.5);
  assert.equal(Math.random(), 0.5);
});

test('mock timers', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let fired = false;
  setTimeout(() => { fired = true; }, 60_000);
  t.mock.timers.tick(59_999);
  assert.equal(fired, false);
  t.mock.timers.tick(1);
  assert.equal(fired, true);
  assert.equal(Date.now(), 60_000);
});
```

Mock trên `t.mock` được khôi phục tự động, mock trên `mock` toàn cục phải `mock.restoreAll()`.

Cách ít phụ thuộc công cụ nhất vẫn là **dependency injection**: truyền `mailer`, `repo`, `clock` vào như trên.

## 5. Test HTTP

Tách `createApp()` khỏi `listen` để test được:

```js
// http.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const createApp = () => createServer((req, res) => {
  res.writeHead(req.url === '/health' ? 200 : 404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: req.url === '/health' }));
});

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
});
after(() => { server.close(); });

test('GET /health', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
});
```

Express với **Supertest**: `await request(app).get('/health').expect(200)`. Fastify: `app.inject()`.

## 6. CLI hữu ích

| Cờ | Tác dụng |
|---|---|
| `--test-reporter=spec` / `dot` / `junit` / `lcov` | Định dạng kết quả |
| `--experimental-test-coverage` | Coverage |
| `--test-coverage-lines=80` | Ngưỡng tối thiểu |
| `--test-concurrency=4` | Số file chạy song song |
| `--test-shard=1/3` | Chia cho nhiều máy CI |
| `--test-timeout=5000` | Giới hạn thời gian |
| `--test-randomize` | Xáo thứ tự để phát hiện test phụ thuộc nhau |

## 7. Chọn công cụ

| | node:test | Vitest 5 | Jest 30 | Mocha + Chai |
|---|---|---|---|---|
| Cài đặt | Không | Có | Có | Có |
| TypeScript | Type stripping | Sẵn | Cần transform | Cần loader |
| Mock module | Experimental | Mạnh | Mạnh | Thêm sinon |
| Hợp | Service, thư viện Node | Dự án Vite, TS | Dự án sẵn có | Code cũ |

Tỉ lệ thường gặp: nhiều **unit test** cho logic, đủ **integration test** với database thật (container), ít **e2e**.

## 8. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Quên `await` trước `assert.rejects` | `await assert.rejects(...)` |
| Test dùng chung state | Tạo mới trong `beforeEach` |
| `sleep` chờ việc bất đồng bộ | Chờ sự kiện, mock timers |
| Cổng cố định | `listen(0)` |
| Để server, kết nối DB mở | Đóng trong `after`, nếu không test treo |

## 9. Câu hỏi phỏng vấn

> [!question]- Unit, integration, e2e khác nhau thế nào?
> Một đơn vị cô lập, nhiều thành phần thật ghép lại, và cả hệ thống qua giao diện ngoài.

> [!question]- Mock khác stub, spy?
> Spy ghi lại lời gọi, stub thay giá trị trả về, mock thường gồm cả hai kèm kỳ vọng. `mock.fn` của Node làm được cả ba.

## Tham khảo

- [Node.js: Test runner](https://nodejs.org/api/test.html)
- [Node.js: Assert](https://nodejs.org/api/assert.html)
- [Supertest](https://github.com/forwardemail/supertest)

---

- Trước đó: [Bảo mật](17-security.md)
- Tiếp theo: [Tính năng mới và LTS](19-new-features-lts.md)
