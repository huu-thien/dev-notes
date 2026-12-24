---
title: "Bảo mật ứng dụng Node.js và Permission Model"
status: done
---

# Bảo mật ứng dụng Node.js và Permission Model

> [!summary] Tóm tắt
> - Mọi input từ ngoài đều không đáng tin: **validate bằng schema**, query dùng parameter, không ghép chuỗi lệnh.
> - Dependency là rủi ro lớn: lockfile, `npm ci`, chặn install script, cập nhật bản vá.
> - **Permission Model** (`--permission`, stable) giới hạn file, network, process. Nó là "dây an toàn", **không phải sandbox** cho code độc.
> - Luôn chạy bản Node còn được hỗ trợ và cập nhật security release.

Xác thực và phân quyền: xem [Authentication](../auth/01-authentication.md).

## Mục lục

- [1. Các mối đe doạ chính](#1-các-mối-đe-doạ-chính)
- [2. Injection](#2-injection)
- [3. Prototype pollution](#3-prototype-pollution)
- [4. Mật mã trong Node](#4-mật-mã-trong-node)
- [5. SSRF, ReDoS, DoS](#5-ssrf-redos-dos)
- [6. Permission Model](#6-permission-model)
- [7. Checklist](#7-checklist)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Các mối đe doạ chính

| Đe doạ | Phòng |
|---|---|
| SQL / NoSQL injection | Parameterized query, validate kiểu |
| Command injection | [`execFile` với mảng tham số](13-child-process.md#2-command-injection) |
| Path traversal | [Kiểm tra `path.relative`](06-fs-path.md#6-chống-path-traversal) |
| XSS | Escape khi render, CSP |
| CSRF | `SameSite`, CSRF token |
| SSRF | Allowlist đích, chặn IP nội bộ |
| Prototype pollution | Không deep merge dữ liệu lạ |
| ReDoS, body khổng lồ | Giới hạn độ dài, timeout |
| Request smuggling | Không bật `insecureHTTPParser`, cập nhật Node |
| Supply chain | [npm và supply chain](04-npm-package-json.md#4-npm-12-và-supply-chain) |
| Lộ secret | Secret manager, không log, không publish nhầm |

## 2. Injection

Mọi loại injection có cùng gốc: dữ liệu được ghép vào một chuỗi mà sau đó có một trình thông dịch (SQL engine, shell, template engine) đọc như **code**. Cách chữa tận gốc là truyền dữ liệu qua kênh riêng.

```js
// sql.mjs
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE users (name TEXT, role TEXT); INSERT INTO users VALUES ('an','user'), ('binh','admin')");

const evil = "x' OR '1'='1";
// ❌ ghép chuỗi: lấy được mọi dòng
console.log(db.prepare(`SELECT * FROM users WHERE name = '${evil}'`).all().length); // 2
// ✅ parameter
console.log(db.prepare('SELECT * FROM users WHERE name = ?').all(evil).length);     // 0
```

Ở bản ghép chuỗi, dấu `'` trong input đóng string literal và phần còn lại thành điều kiện `OR '1'='1'` luôn đúng. Ở bản parameter, câu SQL được parse **trước**, giá trị gắn vào sau nên không đổi được cấu trúc câu. Parameter chỉ thay được giá trị, không thay được tên cột hay `ASC/DESC`: những chỗ đó phải chọn từ allowlist.

`node:sqlite` đang ở mức release candidate. Từ 26.11 các class có thêm tên mới `Database` và `Statement`, còn `DatabaseSync` chạy được cả trên bản cũ hơn.

NoSQL injection: `{ "password": { "$ne": null } }` gửi thay cho string, và database hiểu thành toán tử "khác null". Validate **kiểu** trước khi đưa vào query:

```ts
// validate.ts
function parseLogin(body: unknown) {
  if (typeof body !== 'object' || body === null) throw new Error('body không hợp lệ');
  const { email, password } = body as Record<string, unknown>;
  if (typeof email !== 'string' || typeof password !== 'string') throw new Error('sai kiểu');
  return { email, password };   // chỉ lấy đúng field cho phép
}

try { parseLogin({ email: 'a@example.com', password: { $ne: null } }); }
catch (e) { console.log((e as Error).message); } // sai kiểu
```

TypeScript không giúp ở đây: type bị xoá lúc chạy, `req.body as LoginDto` chỉ là lời hứa với compiler. Dự án thật dùng Zod, TypeBox, Ajv hoặc `class-validator`.

## 3. Prototype pollution

```js
// pollution.mjs
function merge(target, source) {
  for (const key in source) {
    if (typeof source[key] === 'object' && source[key] !== null) {
      target[key] = merge(target[key] ?? {}, source[key]);
    } else target[key] = source[key];
  }
  return target;
}

merge({}, JSON.parse('{"__proto__":{"isAdmin":true}}'));
console.log(({}).isAdmin);            // true  ← mọi object bị nhiễm
delete Object.prototype.isAdmin;

const BLOCKED = new Set(['__proto__', 'constructor', 'prototype']);
function safeMerge(target, source) {
  for (const [key, value] of Object.entries(source)) {
    if (BLOCKED.has(key)) continue;
    target[key] = value && typeof value === 'object'
      ? safeMerge(Object.hasOwn(target, key) ? target[key] : {}, value)
      : value;
  }
  return target;
}
safeMerge({}, JSON.parse('{"__proto__":{"isAdmin":true}}'));
console.log(({}).isAdmin);            // undefined
```

Trace bản lỗi: `JSON.parse` tạo một **own property** tên `__proto__`. Vòng lặp thấy key đó, đọc `target['__proto__']` và nhận về `Object.prototype` (getter inherit từ prototype), rồi recursive ghi `isAdmin` vào chính nó. Từ đó mọi `user.isAdmin` không có own property đều đọc ra `true`, ở mọi request, cho tới khi process restart.

Thêm lớp phòng thủ: `Map` hoặc `Object.create(null)` cho dictionary, kiểm quyền bằng `Object.hasOwn`, `--disable-proto=delete` (không chặn được đường `constructor.prototype`).

## 4. Mật mã trong Node

Lưu password bằng hàm **chậm, có salt**: Argon2id (`crypto.argon2`, có từ Node 24.7) hoặc `scrypt`. Ví dụ dùng `scrypt`:

```js
// password.mjs
import { scrypt, randomBytes, timingSafeEqual, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
const scryptAsync = promisify(scrypt);
const OPTS = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

async function hash(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64, OPTS);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}
async function verify(password, stored) {
  const [salt, key] = stored.split(':').map((h) => Buffer.from(h, 'hex'));
  return timingSafeEqual(await scryptAsync(password, salt, 64, OPTS), key);
}

const stored = await hash('dung-mat-khau');
console.log(await verify('dung-mat-khau', stored), await verify('sai', stored)); // true false
console.log(randomUUID().length);                                              // 36
```

Chậm và tốn bộ nhớ là chủ đích: kẻ lấy được database phải trả chi phí đó cho **mỗi** lần đoán. Với tham số trên, mỗi lần hash dùng khoảng 128 MiB (128 × N × r byte) và chiếm một thread của libuv thread pool (mặc định 4), nên login cần rate limit, nếu không chính nó là đường DoS. `timingSafeEqual` so sánh với thời gian không phụ thuộc vị trí byte khác nhau đầu tiên; hai Buffer khác độ dài thì nó throw.

Sinh token bằng `randomBytes` / `randomUUID`, không dùng `Math.random()` (đoán được). SHA-256 trần **không** dùng để lưu password vì quá nhanh.

## 5. SSRF, ReDoS, DoS

```js
// ❌ người dùng điều khiển đích
await fetch(req.query.url);
```

SSRF là mượn server làm proxy: từ bên trong, server gọi được những thứ người ngoài không gọi được (admin API nội bộ, `169.254.169.254` là metadata chứa credential của cloud).

Chống SSRF: chỉ cho phép host trong allowlist, bắt buộc `https`, phân giải DNS rồi chặn dải nội bộ (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, IPv6 tương ứng), đặt `redirect: 'error'` (nếu không, host hợp lệ có thể redirect vào nội bộ). `net.BlockList` giúp kiểm tra dải IP:

```js
// blocklist.mjs
import { BlockList } from 'node:net';
const blocked = new BlockList();
blocked.addSubnet('127.0.0.0', 8);
blocked.addSubnet('10.0.0.0', 8);
blocked.addSubnet('169.254.0.0', 16);
console.log(blocked.check('169.254.169.254'), blocked.check('8.8.8.8')); // true false
```

(Danh sách này chỉ minh hoạ, chưa đủ các dải ở trên.) Kiểm tra IP rồi mới `fetch` vẫn hở (DNS rebinding đổi IP giữa hai lần phân giải): cần ghim IP lúc kết nối hoặc đi qua egress proxy.

**ReDoS**: engine regex của JavaScript backtrack, nên pattern như `^(a+)+$` gặp chuỗi `aaaa...!` phải thử số cách chia tăng theo hàm mũ. Vì chạy đồng bộ, một request có thể đứng cả event loop. Tránh quantifier lồng nhau, giới hạn độ dài input trước khi match, dùng `RegExp.escape()` khi chèn input vào regex.

**DoS**: giới hạn body, `headersTimeout`, `requestTimeout`, rate limit, reverse proxy phía trước, phân trang có trần, giới hạn độ sâu JSON / GraphQL.

## 6. Permission Model

### 6.1 Nó làm gì

Bình thường mọi dependency trong process có toàn quyền của user chạy process. Permission Model (stable từ 22.13 và 23.5) cho runtime kiểm tra quyền tại các API nhạy cảm. Bật `--permission` thì bị **từ chối** trừ khi được cấp:

| Cờ | Cấp |
|---|---|
| `--allow-fs-read=`, `--allow-fs-write=` | Đường dẫn được đọc, ghi |
| `--allow-net` | Network |
| `--allow-child-process`, `--allow-worker` | Process con, worker |
| `--allow-addons`, `--allow-wasi`, `--allow-inspector`, `--allow-ffi` | Các khả năng khác |

Cờ network và một số cờ khác mới hơn bản stable đầu tiên, nên kiểm tra `node --help` của đúng bản đang chạy.

```js
// permission.mjs
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

writeFileSync('probe.mjs', `
  import { writeFileSync } from 'node:fs';
  console.log(process.permission.has('fs.write'));
  try { writeFileSync('x.txt', '1'); }
  catch (e) { console.log(e.code, e.permission); }
`);

const out = execFileSync(process.execPath,
  ['--permission', `--allow-fs-read=${process.cwd()}`, 'probe.mjs'], { encoding: 'utf8' });
console.log(out.trim().split('\n'));
// [ 'false', 'ERR_ACCESS_DENIED FileSystemWrite' ]
```

```bash
node --permission --allow-fs-read=/app --allow-fs-write=/app/uploads --allow-net server.js
node --permission-audit server.js     # không chặn, chỉ phát event: dùng để dò quyền cần thiết
```

`--permission-audit` không tự in gì: vi phạm được publish lên `diagnostics_channel` (`node:permission-model:fs`, `:net`, `:child`, `:worker`...), ứng dụng phải subscribe để log. Khai báo được cả trong file cấu hình qua `--config-file` (key `permission`).

### 6.2 Thu hẹp lúc chạy và inheritance

Từ 26.3 có `process.permission.drop()`: đọc secret, config lúc khởi động xong thì bỏ quyền, không lấy lại được. Phải drop đúng resource đã cấp, không cắt được một file con trong thư mục đã cấp.

```js
// drop.mjs  (node --permission --allow-fs-read=<thư mục hiện tại> drop.mjs)
import { readdirSync } from 'node:fs';

const dir = process.cwd();
console.log(readdirSync(dir).length > 0);      // true
process.permission.drop('fs.read', dir);
try { readdirSync(dir); }
catch (e) { console.log(e.code, e.permission); } // ERR_ACCESS_DENIED FileSystemRead
```

`drop` không đóng những gì đã mở từ trước. Về inheritance: worker mặc định nhận cùng các cờ của parent, nhưng `new Worker(file, { execArgv: [] })` **thay** toàn bộ cờ, worker đó chạy không có Permission Model. Vì vậy `--allow-worker` và `--allow-child-process` là hai quyền rất rộng, Node in `SecurityWarning` khi bật.

> [!warning] Giới hạn
> Symlink bên trong đường dẫn được cấp vẫn đi ra ngoài được. File descriptor đã mở không bị kiểm tra. Tài liệu chính thức nói rõ đây **không** phải security boundary chống code độc: muốn isolation thật dùng container, user riêng, VM. `node:vm` cũng **không** phải sandbox.

## 7. Checklist

- [ ] Node và dependency ở bản đã vá, theo dõi security release.
- [ ] `npm ci`, lockfile, chặn install script, quét lỗ hổng trong CI.
- [ ] Validate mọi input bằng schema, giới hạn kích thước.
- [ ] Security header (`helmet` hoặc tương đương), CORS allowlist, cookie `HttpOnly; Secure; SameSite`.
- [ ] Rate limit, timeout.
- [ ] Secret không nằm trong repo, image, log.
- [ ] Container chạy user không phải root, filesystem read-only khi có thể.
- [ ] Không mở `--inspect` ra ngoài.

## 8. Câu hỏi phỏng vấn

> [!question]- Prototype pollution là gì?
> Input ghi được vào `Object.prototype` qua key như `__proto__`, làm mọi object nhận property lạ, dẫn tới vượt quyền hoặc sập.

> [!question]- Permission Model có thay được container không?
> Không. Nó giảm thiệt hại do lỗi vô ý của code tin cậy, không giam được code độc.

> [!question]- Lưu password thế nào?
> Argon2id, scrypt hoặc bcrypt với salt riêng và cost đủ cao, so sánh constant-time.

## Tham khảo

- [Node.js: Security best practices](https://nodejs.org/en/learn/getting-started/security-best-practices)
- [Node.js: Permissions](https://nodejs.org/api/permissions.html)
- [OWASP: Node.js Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Nodejs_Security_Cheat_Sheet.html)
- [OWASP: Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

---

- Trước đó: [Bộ nhớ và profiling](16-memory-profiling.md)
- Tiếp theo: [Testing](18-testing.md)
