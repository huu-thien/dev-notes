---
title: "child_process: chạy chương trình khác"
status: done
---

# child_process: chạy chương trình khác

> [!summary] Tóm tắt 30 giây
> - `spawn` trả stream (output lớn), `execFile` gom output vào buffer, `exec` chạy **qua shell**, `fork` chạy file Node khác kèm kênh message.
> - **Không bao giờ** ghép input của người dùng vào lệnh shell: dùng `execFile` / `spawn` với mảng tham số.
> - Luôn đặt `timeout`, xử lý cả `error` (không chạy được) và exit code khác 0.
> - Việc tính toán bằng JavaScript thì dùng [worker_threads](14-worker-threads-cluster.md), nhẹ hơn process.

## 1. Bốn hàm chính

| Hàm | Shell | Output | Dùng khi |
|---|---|---|---|
| `spawn(cmd, args)` | Không | Stream | Chạy lâu, output lớn (ffmpeg, pg_dump) |
| `execFile(cmd, args)` | Không | Buffer (callback) | Lệnh ngắn, output nhỏ |
| `exec(cmdString)` | **Có** | Buffer | Cần pipe, glob của shell, chuỗi cố định |
| `fork(module)` | Không | Stream + IPC | Chạy script Node tách biệt |

Mỗi hàm (trừ `fork`) có bản `*Sync` chặn event loop, chỉ dùng cho CLI và script.

```js
// spawn.mjs
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const child = spawn(process.execPath, ['-e', 'console.log("out"); console.error("err"); process.exit(3)']);
let out = '', err = '';
child.stdout.setEncoding('utf8').on('data', (d) => (out += d));
child.stderr.setEncoding('utf8').on('data', (d) => (err += d));
const [code, signal] = await once(child, 'close');   // close: process thoát VÀ stream đã đóng
console.log(out.trim(), err.trim(), code, signal);   // out err 3 null
```

```js
// execfile.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);

const { stdout } = await run(process.execPath, ['--version'], { timeout: 5000 });
console.log(stdout.startsWith('v'));                 // true

try {
  await run(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], { timeout: 200 });
} catch (e) {
  console.log(e.killed, e.signal);                   // true SIGTERM
}

try {
  await run('lenh-khong-ton-tai', []);
} catch (e) {
  console.log(e.code);                               // ENOENT
}
```

## 2. Command injection

```js
// ❌ filename = "a.png; rm -rf /"
exec(`convert ${filename} out.jpg`);

// ✅ tham số không đi qua shell
execFile('convert', ['--', filename, 'out.jpg']);
```

```js
// injection.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const evil = 'a; echo HACKED';
const { stdout } = await promisify(execFile)(process.execPath, ['-p', 'process.argv[1]', '--', evil]);
console.log(stdout.trim());                          // a; echo HACKED   (chỉ là một chuỗi)
```

Vẫn phải để ý **argument injection**: input bắt đầu bằng `-` bị chương trình hiểu là cờ. Thêm `--` hoặc validate theo allowlist.

> [!warning] Windows
> File `.bat`, `.cmd` không chạy trực tiếp bằng `execFile` / `spawn`, phải qua `cmd.exe` hoặc `shell: true`, và khi đó tham số bị shell diễn giải. Truyền mảng tham số kèm `shell: true` đã bị deprecated (DEP0190).

## 3. Stream và pipe giữa các process

```js
// pipe.mjs
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { text } from 'node:stream/consumers';

const upper = spawn(process.execPath, ['-e', 'process.stdin.on("data", d => process.stdout.write(d.toString().toUpperCase()))']);
const [result] = await Promise.all([
  text(upper.stdout),
  pipeline(Readable.from(['xin ', 'chao']), upper.stdin),
]);
console.log(result); // XIN CHAO
```

> [!warning] Đừng bỏ quên stdout / stderr
> Buffer của pipe có hạn: không đọc thì process con **treo**. Không cần output thì đặt `stdio: 'ignore'` hoặc `'inherit'`.

`exec` và `execFile` có `maxBuffer` mặc định **1 MiB**, vượt là process bị kill và báo lỗi.

## 4. fork và IPC

```js
// child.mjs
process.on('message', (msg) => {
  if (msg.type === 'sum') {
    process.send({ type: 'result', value: msg.data.reduce((a, b) => a + b, 0) });
    process.disconnect();               // đóng kênh IPC để process thoát
  }
});
```

```js
// parent.mjs
import { fork } from 'node:child_process';
import { once } from 'node:events';

if (!process.send) {
  const child = fork(new URL('./child.mjs', import.meta.url));
  child.send({ type: 'sum', data: [1, 2, 3] });
  const [msg] = await once(child, 'message');
  console.log(msg.value);               // 6
  await once(child, 'exit');
  console.log('con đã thoát');          // con đã thoát
}
```

Dữ liệu IPC được **serialize** và copy, không chia sẻ bộ nhớ.

## 5. Vòng đời và tín hiệu

| Việc | Cách |
|---|---|
| Huỷ | `child.kill('SIGTERM')`, hoặc option `signal` từ `AbortController` |
| Giới hạn thời gian | option `timeout`, `killSignal`. Node 26.14 thêm `child.timedOut` |
| Chạy nền độc lập | `detached: true`, `stdio: 'ignore'`, `child.unref()` |
| Không để mồ côi khi app tắt | Theo dõi và kill trong graceful shutdown |

Trên Windows không có signal POSIX: `kill` chấm dứt process ngay, và không tự kill cả cây process con.

Giới hạn **số process chạy đồng thời**: mỗi process tốn hàng chục MB. 100 request cùng gọi ffmpeg sẽ làm sập máy, hãy dùng hàng đợi.

## 6. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `exec` với chuỗi có input người dùng | `execFile` + mảng tham số |
| Chỉ nghe `exit`, đọc thiếu output | Nghe `close` |
| Không nghe `error` | `error` xảy ra khi không khởi chạy được |
| `execSync` trong request handler | Bản async |
| Truyền nguyên `process.env` cho chương trình lạ | Chỉ truyền biến cần thiết |

## 7. Câu hỏi phỏng vấn

> [!question]- `spawn` và `exec` khác gì?
> `spawn` không qua shell, trả stream. `exec` chạy chuỗi lệnh trong shell và gom toàn bộ output vào bộ nhớ.

> [!question]- `fork` khác `fork()` của Unix?
> Không nhân bản bộ nhớ: nó khởi động một process Node mới chạy module chỉ định, kèm kênh IPC.

> [!question]- child_process hay worker_threads?
> Process: chạy chương trình ngoài, cách ly hoàn toàn, crash không kéo theo cha. Worker: tính toán JS, khởi động nhẹ hơn, chuyển hoặc chia sẻ bộ nhớ được.

## Tham khảo

- [Node.js: Child process](https://nodejs.org/api/child_process.html)
- [OWASP: OS Command Injection](https://cheatsheetseries.owasp.org/cheatsheets/OS_Command_Injection_Defense_Cheat_Sheet.html)

---

- Trước đó: [Express và Fastify](12-express-fastify.md)
- Tiếp theo: [worker_threads và cluster](14-worker-threads-cluster.md)
