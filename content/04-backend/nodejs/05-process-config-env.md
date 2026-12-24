---
title: "process, biến môi trường và cấu hình"
status: done
---

# process, biến môi trường và cấu hình

> [!summary] Tóm tắt
> - `process` cho biết tham số, biến môi trường, thư mục làm việc, bộ nhớ, signal, và đặt exit code.
> - Biến môi trường **luôn là string**: parse và **validate một lần lúc khởi động**, sai thì dừng ngay.
> - Nạp `.env` không cần thư viện: `--env-file` hoặc `process.loadEnvFile()`. Biến đã có trong môi trường **thắng** file.
> - Thoát bằng `process.exitCode = 1` thay vì `process.exit()` để dữ liệu kịp ghi hết.

## Mục lục

- [1. Object process](#1-object-process)
- [2. Tham số dòng lệnh](#2-tham-số-dòng-lệnh)
- [3. Biến môi trường và .env](#3-biến-môi-trường-và-env)
- [4. Validate cấu hình](#4-validate-cấu-hình)
- [5. Exit code và vòng đời](#5-exit-code-và-vòng-đời)
- [6. stdin, stdout, stderr](#6-stdin-stdout-stderr)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Object process

`process` là cửa để code JavaScript nhìn thấy **process của hệ điều hành** đang chạy nó. Là global, cũng import được từ `node:process`. Nó đồng thời là một `EventEmitter`.

```js
// info.mjs
import process from 'node:process';
import os from 'node:os';

console.log(typeof process.pid);              // number
console.log(process.version.startsWith('v')); // true
console.log(['win32', 'linux', 'darwin'].includes(process.platform)); // true
console.log(Object.keys(process.memoryUsage()));
// [ 'rss', 'heapTotal', 'heapUsed', 'external', 'arrayBuffers' ]
console.log(os.availableParallelism() >= 1);  // true
```

| Thành viên | Dùng để |
|---|---|
| `process.argv`, `process.execArgv` | Tham số của script, tham số của Node |
| `process.env` | Biến môi trường |
| `process.cwd()` | Thư mục **nơi chạy lệnh** |
| `process.exitCode` | Mã thoát khi loop rỗng |
| `process.on(...)` | Signal, `uncaughtException`, `unhandledRejection`, `warning` |
| `process.memoryUsage()`, `resourceUsage()` | Bộ nhớ, CPU |
| `process.uptime()` | Số giây đã chạy |

> [!warning] `cwd` không phải thư mục của file
> `readFile('./config.json')` tính từ `process.cwd()`. Chạy từ thư mục khác (systemd, cron, test runner) là `ENOENT`. Muốn tính từ file đang chạy dùng `new URL('./config.json', import.meta.url)` hoặc `path.join(import.meta.dirname, 'config.json')`.

## 2. Tham số dòng lệnh

Shell tách dòng lệnh thành mảng string (xử lý dấu nháy) trước khi Node nhận. `process.argv[0]` là đường dẫn node, `[1]` là script, còn lại là của bạn. Cờ đứng **trước** tên script là cờ của Node (`execArgv`), đứng **sau** là của script: `node --watch app.js --port 1` khác `node app.js --watch`.

Dùng `util.parseArgs` thay vì tự tách:

```js
// cli.mjs
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  args: ['--port', '3000', '-v', 'seed', 'users'],   // thực tế: bỏ dòng này để đọc process.argv
  options: {
    port: { type: 'string', default: '8080' },
    verbose: { type: 'boolean', short: 'v', default: false },
  },
  allowPositionals: true,
});
console.log({ ...values }); // { port: '3000', verbose: true }
console.log(positionals);   // [ 'seed', 'users' ]
```

Mặc định `strict`: cờ lạ ném lỗi, gõ nhầm `--prot` không bị lờ đi. `parseArgs` không đổi kiểu số, `port` vẫn là string.

## 3. Biến môi trường và .env

Biến môi trường là danh sách cặp `TÊN=string` mà process cha chuyển cho process con lúc tạo. Con nhận **bản sao**: sửa `process.env` không ảnh hưởng shell bên ngoài, chỉ ảnh hưởng process hiện tại và child process tạo sau đó (nên secret trong `env` mặc định cũng đi sang chúng).

`process.env` trông như object thường nhưng mọi giá trị gán vào đều bị ép thành string:

```js
// env.mjs
process.env.PORT = 3000;
console.log(typeof process.env.PORT);       // string
process.env.DEBUG = 'false';
console.log(Boolean(process.env.DEBUG));    // true  ← bẫy
console.log(process.env.DEBUG === 'true');  // false
console.log(process.env.KHONG_CO);          // undefined
process.env.X = undefined;
console.log(process.env.X);                 // 'undefined' (một string!), muốn gỡ thì delete
```

```ini
# .env (không commit)
PORT=3000
DATABASE_URL=postgres://app:change-me@localhost:5432/app
GREETING="xin chào # không phải comment"
```

```bash
node --env-file=.env app.js                         # thiếu file thì lỗi
node --env-file-if-exists=.env app.js               # thiếu cũng được
node --env-file=.env --env-file=.env.local app.js   # file sau ghi đè file trước
```

Thứ tự ưu tiên, thử trực tiếp: hai file thì file sau thắng; còn biến **đã có sẵn** trong môi trường thắng mọi file. Nhờ vậy giá trị do container platform đặt không bị một file `.env` sót lại ghi đè.

```js
// load.mjs
import { writeFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { parseEnv } from 'node:util';

writeFileSync('.env.demo', 'PORT=3000\nNAME="demo app" # ghi chú\n');
process.env.PORT = '9999';
loadEnvFile('.env.demo');
console.log(process.env.PORT);            // 9999  (biến đã có sẵn thắng file)
console.log(process.env.NAME);            // demo app
console.log({ ...parseEnv('A=1\nB=2') }); // { A: '1', B: '2' }
```

`loadEnvFile()` chạy lúc bạn gọi. Vì [import được chạy trước thân module](03-modules-typescript.md#1-commonjs-và-esm), một module được import mà đọc `process.env` ngay ở top-level sẽ **không thấy** giá trị nạp bằng lời gọi này; `--env-file` không bị vì nạp trước khi code chạy.

Các cách này đã **stable** (từ 24.10 và 22.21). Chúng **không** mở rộng `${VAR}` trong giá trị.

Commit `.env.example` (tên biến và giá trị giả), không commit `.env`. Ở production, secret đến từ secret manager hoặc cơ chế của nền tảng, không nằm trong image.

## 4. Validate cấu hình

Đọc `process.env` rải rác khiến lỗi cấu hình chỉ lộ khi request chạy tới, có thể là nhiều giờ sau khi deploy đã được coi là thành công. Gom vào một module, đọc một lần, sai thì process không khởi động và bản deploy cũ tiếp tục phục vụ:

```ts
// config.ts
type Env = Record<string, string | undefined>;

function required(env: Env, key: string): string {
  const value = env[key];
  if (!value) throw new Error(`Thiếu biến môi trường ${key}`);
  return value;
}

function port(env: Env, key: string, fallback: number): number {
  const n = Number(env[key] ?? fallback);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`${key} không hợp lệ: ${env[key]}`);
  return n;
}

export function loadConfig(env: Env) {
  return Object.freeze({
    nodeEnv: env.NODE_ENV ?? 'development',
    port: port(env, 'PORT', 3000),
    databaseUrl: required(env, 'DATABASE_URL'),
  });
}

console.log(loadConfig({ DATABASE_URL: 'postgres://localhost/app' }).port); // 3000
try {
  loadConfig({ PORT: 'abc', DATABASE_URL: 'x' });
} catch (e) {
  console.log((e as Error).message); // PORT không hợp lệ: abc
}
```

Nhận `env` làm tham số (thay vì đọc thẳng `process.env`) để test được mà không sửa biến toàn cục. Lưu ý `??` chỉ thay khi `undefined`: `PORT=` (rỗng) cho `Number('') === 0` và bị chặn bởi kiểm tra khoảng. Đừng in giá trị của biến chứa secret trong thông báo lỗi.

Dự án thật thường dùng schema (Zod 4, Valibot, TypeBox). NestJS có `ConfigModule`.

**`NODE_ENV`** là quy ước của hệ sinh thái, không phải tính năng của Node: nhiều thư viện (Express, React) tối ưu khi là `production`. Đừng dùng nó làm cờ nghiệp vụ.

| Cơ chế khác | Ví dụ |
|---|---|
| `NODE_OPTIONS` | `NODE_OPTIONS="--max-old-space-size=2048"` |
| `--config-file` | File JSON khai báo cờ Node, gồm nhóm `permission` |
| `NODE_EXTRA_CA_CERTS` | Thêm CA nội bộ (đừng tắt `NODE_TLS_REJECT_UNAUTHORIZED`) |

`--max-old-space-size` chỉ giới hạn old generation: đặt 256 thì `v8.getHeapStatistics().heap_size_limit` trên máy thử là 352 MB, và `Buffer` còn nằm ngoài. Đặt heap bằng đúng memory limit của container sẽ bị OS kill trước khi GC kịp làm gì.

## 5. Exit code và vòng đời

| Code | Nghĩa |
|---|---|
| `0` | Thành công |
| `1` | Lỗi chung, `uncaughtException`, rejection không được bắt |
| `13` | Top-level await không bao giờ xong |
| `124` | Quá `--process-timeout` (từ 26.11, đang phát triển) |
| `128 + N` | Bị kết thúc bởi signal N: `137` = SIGKILL (thường do hết RAM), `143` = SIGTERM |

Node thoát tự nhiên khi [không còn handle hay request](02-event-loop.md#4-khi-nào-process-thoát). Lúc đó `beforeExit` phát (còn kịp lập thêm việc bất đồng bộ, và loop sẽ chạy tiếp), rồi `exit`:

```js
// exitcode.mjs
process.on('beforeExit', () => console.log('beforeExit'));
process.once('exit', (code) => console.log('exit', code)); // chỉ làm được việc ĐỒNG BỘ
process.exitCode = 0;
console.log('cuối script');
// cuối script
// beforeExit
// exit 0
```

`process.exit()` dừng **ngay**: không có `beforeExit`, timer và I/O đang chờ bị bỏ, `finally` phía sau không chạy. Dữ liệu đang xếp queue để ghi bất đồng bộ cũng mất (mục 6). Signal và tắt êm xem [Error handling và graceful shutdown](15-error-handling-shutdown.md).

## 6. stdin, stdout, stderr

`console.log` ghi ra stdout, `console.error` ra stderr. Tách hai luồng để `node app.js > out.txt` chỉ hứng kết quả, lỗi vẫn hiện trên màn hình.

`process.stdout.write` đồng bộ hay bất đồng bộ **tuỳ đích và OS** (theo tài liệu Node):

| Đích | Linux, macOS | Windows |
|---|---|---|
| File | Đồng bộ | Đồng bộ |
| Terminal (TTY) | Đồng bộ | **Bất đồng bộ** |
| Pipe, socket | **Bất đồng bộ** | Đồng bộ |

Production thường là Linux ghi log qua pipe, tức trường hợp bất đồng bộ: ghi nhiều rồi `process.exit()` có thể **cụt log**, đúng lúc cần log lỗi nhất. Trên Windows, cùng script chạy qua pipe lại đủ, nên lỗi này không tái hiện ở máy dev. Trường hợp đồng bộ thì ngược lại: đích chậm sẽ chặn event loop.

```js
// lines.mjs
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';

const input = Readable.from(['mot\nhai\n', 'ba\n']); // thực tế: process.stdin
let n = 0;
for await (const line of createInterface({ input })) console.log(++n, line);
// 1 mot
// 2 hai
// 3 ba
```

`readline` tự ghép dòng bị cắt giữa hai chunk. Hỏi người dùng: `createInterface` từ `node:readline/promises` rồi `await rl.question('Tên? ')`. Tô màu: `util.styleText('green', 'OK')`.

## 7. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `if (process.env.FLAG)` với giá trị `'false'` | `=== 'true'` |
| `process.env.TIMEOUT * 2` không kiểm tra (thiếu biến ra `NaN`) | Parse và validate lúc khởi động |
| Commit `.env` | `.gitignore` + `.env.example` |
| Log toàn bộ `process.env` để debug | Chỉ log tên biến, che secret |
| `process.exit(1)` trong thư viện | Ném lỗi, để tầng ngoài cùng quyết định |

## 8. Câu hỏi phỏng vấn

> [!question]- `process.cwd()` khác `import.meta.dirname`?
> Cái đầu là thư mục nơi chạy lệnh, cái sau là thư mục chứa file mã nguồn.

> [!question]- Vì sao nên tránh `process.exit()`?
> Nó cắt ngang I/O đang chờ, gồm cả log đang xếp queue. Đặt `process.exitCode` rồi đóng server và kết nối để process tự thoát.

> [!question]- Quản lý config nhiều môi trường thế nào?
> Cùng một artifact, khác biệt nằm ở biến môi trường (12-factor). Validate lúc khởi động, secret lấy từ secret manager.

## Tham khảo

- [Node.js: process](https://nodejs.org/api/process.html)
- [Node.js: A note on process I/O](https://nodejs.org/api/process.html#a-note-on-process-io)
- [Node.js: Environment variables](https://nodejs.org/api/environment_variables.html)
- [util.parseArgs](https://nodejs.org/api/util.html#utilparseargsconfig)
- [The Twelve-Factor App: config](https://12factor.net/config)

---

- Trước đó: [npm và package.json](04-npm-package-json.md)
- Tiếp theo: [fs và path](06-fs-path.md)
