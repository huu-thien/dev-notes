---
title: "Testing với node:test"
status: done
---

# Testing với node:test

> [!summary] Tóm tắt
> - `node:test` và `node:assert/strict` **stable**, không cần cài gì: `node --test`.
> - Có sẵn `describe`, `it`, hook, mock function, **mock timers**, watch mode.
> - Mỗi file test mặc định chạy trong process riêng. Test đạt hay rớt dựa trên exception và promise, nên quên `await` là test pass giả hoặc báo lỗi sai chỗ.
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

Một test **fail** khi function của nó throw, hoặc promise nó trả về bị reject. Không có gì khác: `assert` chỉ là function throw `AssertionError`. Exit code khác 0 khi có test fail, nhờ đó CI dừng lại. File `.ts` chạy bằng type stripping nên lỗi type **không** làm test fail; vẫn cần `tsc --noEmit`.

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

Hook: `before`, `after` (một lần cho cả nhóm), `beforeEach`, `afterEach` (quanh từng test). `beforeEach` tạo `Cart` mới để test không phụ thuộc thứ tự: nếu dùng chung một `cart`, "bắt đầu rỗng" chỉ pass khi chạy đầu tiên. Đánh dấu `it.skip`, `it.todo`, `it.only` (chạy với `--test-only`). Lọc theo tên: `--test-name-pattern="cộng"`.

Mỗi **file** test mặc định chạy trong một process riêng, nên global và module cache không rò giữa các file, và một file crash không kéo file khác. Đổi lại mỗi file phải khởi động Node và import lại. Trong cùng một file, các test chia sẻ mọi thứ.

## 3. Assert

| Hàm | Dùng cho |
|---|---|
| `equal`, `strictEqual` | `Object.is` (ở bản `/strict`) |
| `deepEqual` | So sâu object, mảng (so cả prototype ở bản `/strict`) |
| `partialDeepStrictEqual` | Chỉ so các field nêu ra |
| `ok` | Truthy |
| `throws`, `rejects` | Lỗi sync, async |
| `match` | Regex |

Luôn import từ `node:assert/strict`: bản thường dùng `==`, nên `equal(1, '1')` pass.

```js
// assert.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('so sánh object', () => {
  const user = { id: 1, name: 'An', createdAt: new Date() };
  assert.partialDeepStrictEqual(user, { id: 1, name: 'An' });
});
```

`assert.throws` nhận **function**, không phải kết quả gọi: `assert.throws(cart.add(-1))` ném lỗi trước khi assert được chạy. Nên nêu loại lỗi mong đợi, nếu không một `TypeError` do viết sai code cũng làm test pass.

## 4. Mock

Mock thay một dependency bằng bản giả để test không gửi email thật, không chờ thật, và quan sát được code đã gọi gì.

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

**Mock timers** thay `setTimeout` và `Date` bằng đồng hồ giả bắt đầu từ 0; `tick` đẩy đồng hồ và chạy callback đến hạn ngay lập tức. Nó chỉ chạy callback, **không** chạy phần sau `await` bên trong đó: code dạng `await sleep(); await save()` cần nhường một nhịp (`await` một `setImmediate` không bị mock) trước khi assert.

`t.mock.method` thay được property của object. Export của ES module là binding read-only nên không thay được theo cách này; `mock.module` (cần cờ `--experimental-test-module-mocks`) làm được nhưng còn experimental.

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

`listen(0)` để OS chọn cổng trống, các file chạy song song không đụng nhau. Test đi qua HTTP thật nên bắt được cả lỗi routing, header, serialize mà gọi thẳng handler không thấy. Express với **Supertest**: `await request(app).get('/health').expect(200)`. Fastify: `app.inject()`, không mở socket.

File test **không tự kết thúc** nếu còn handle mở (server, pool DB, `setInterval`), vì process chỉ thoát khi event loop rỗng. Tìm thủ phạm bằng `process.getActiveResourcesInfo()`, sửa bằng cách đóng trong `after`; `--test-force-exit` chỉ che triệu chứng.

Với database, test integration dùng database thật (container), mỗi test tự tạo dữ liệu riêng hoặc rollback transaction; file chạy song song mà dùng chung bảng sẽ fail ngẫu nhiên.

## 6. CLI hữu ích

| Cờ | Tác dụng |
|---|---|
| `--test-reporter=spec` / `dot` / `junit` / `lcov` | Định dạng kết quả |
| `--experimental-test-coverage` | Coverage |
| `--test-coverage-lines=80` | Ngưỡng tối thiểu (%) |
| `--test-concurrency=4` | Số file chạy song song |
| `--test-shard=1/3` | Chia cho nhiều máy CI |
| `--test-timeout=5000` | Giới hạn thời gian (ms) |
| `--test-randomize` | Xáo thứ tự để phát hiện test phụ thuộc nhau |

`--test-randomize` (từ 26.1) còn ở mức early development; in ra seed, chạy lại đúng thứ tự bằng `--test-random-seed=<seed>`. Coverage cho biết dòng nào **đã chạy**, không cho biết kết quả có được assert hay không.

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
| Assert trong callback mà test đã kết thúc | Trả về promise, `await` event bằng `once` |
| Test dùng chung state | Tạo mới trong `beforeEach` |
| `sleep` chờ việc bất đồng bộ | Chờ event, mock timers |
| Cổng cố định | `listen(0)` |
| Để server, DB connection mở | Đóng trong `after`, nếu không test treo |

## 9. Câu hỏi phỏng vấn

> [!question]- Unit, integration, e2e khác nhau thế nào?
> Một đơn vị cô lập, nhiều thành phần thật ghép lại, và cả hệ thống qua giao diện ngoài.

> [!question]- Mock khác stub, spy?
> Spy ghi lại lời gọi, stub thay giá trị trả về, mock thường gồm cả hai kèm kỳ vọng. `mock.fn` của Node làm được cả ba.

> [!question]- Test pass ở máy mình, fail ngẫu nhiên trên CI?
> Phụ thuộc thứ tự hoặc state chung, chờ bằng `sleep`, cổng cố định, phụ thuộc giờ thật hay mạng ngoài.

## Tham khảo

- [Node.js: Test runner](https://nodejs.org/api/test.html)
- [Node.js: Assert](https://nodejs.org/api/assert.html)
- [Supertest](https://github.com/forwardemail/supertest)

---

- Trước đó: [Bảo mật](17-security.md)
- Tiếp theo: [Tính năng mới và LTS](19-new-features-lts.md)
