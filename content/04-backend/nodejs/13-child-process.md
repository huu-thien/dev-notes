---
title: "child_process: chạy chương trình khác"
status: done
---

# child_process: chạy chương trình khác

> [!summary] Tóm tắt
> - `spawn` trả stream (output lớn), `execFile` gom output vào buffer, `exec` chạy **qua shell**, `fork` chạy file Node khác kèm IPC channel.
> - stdout và stderr của process con đi qua pipe có **buffer hữu hạn**: không đọc thì process con bị chặn, parent chờ nó thoát, cả hai đứng yên.
> - **Không bao giờ** ghép input của người dùng vào lệnh shell: dùng `execFile` / `spawn` với mảng tham số.
> - Luôn đặt `timeout`, xử lý cả `error` (không chạy được) và exit code khác 0.
> - Việc tính toán bằng JavaScript thì dùng [worker_threads](14-worker-threads-cluster.md), nhẹ hơn process.

## Mục lục

- [1. Bốn hàm chính](#1-bốn-hàm-chính)
- [2. Command injection](#2-command-injection)
- [3. Stream và pipe giữa các process](#3-stream-và-pipe-giữa-các-process)
- [4. fork và IPC](#4-fork-và-ipc)
- [5. Vòng đời và tín hiệu](#5-vòng-đời-và-tín-hiệu)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Bốn hàm chính

`child_process` yêu cầu hệ điều hành tạo một process mới, có bộ nhớ và PID riêng, chạy một chương trình bất kỳ. Node giao tiếp với nó qua ba stream chuẩn (stdin, stdout, stderr) và exit code. Đây là cách dùng ffmpeg, pg_dump, git mà không cần binding native, đồng thời một crash trong chương trình đó không kéo theo Node.

| Hàm | Shell | Output | Dùng khi |
|---|---|---|---|
| `spawn(cmd, args)` | Không | Stream | Chạy lâu, output lớn (ffmpeg, pg_dump) |
| `execFile(cmd, args)` | Không | Buffer (callback) | Lệnh ngắn, output nhỏ |
| `exec(cmdString)` | **Có** | Buffer | Cần pipe, glob của shell, chuỗi cố định |
| `fork(module)` | Không | Stream + IPC | Chạy script Node tách biệt |

`exec`, `execFile` và `spawn` có bản `*Sync` (`fork` thì không). Bản sync chặn event loop cho tới khi process con thoát, chỉ dùng cho CLI và script.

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

Hai event dễ nhầm: `exit` bắn khi process kết thúc, lúc đó dữ liệu có thể **vẫn còn trong pipe**; `close` bắn sau khi các stream stdio cũng đã đóng. Gom output thì phải chờ `close`.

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

Ba loại thất bại khác nhau, đọc từ error: không khởi chạy được (`code` là chuỗi như `ENOENT`, `EACCES`), chạy xong với exit code khác 0 (`code` là số), bị kill (`signal` có giá trị).

## 2. Command injection

```js
// ❌ filename = "a.png; rm -rf /"
exec(`convert ${filename} out.jpg`);

// ✅ tham số không đi qua shell
execFile('convert', ['./' + filename, 'out.jpg']);   // tiền tố ./ để tên không bị hiểu là cờ
```

Lỗ hổng nằm ở việc **ai tách chuỗi thành lệnh**. Với `exec`, cả chuỗi được đưa cho `/bin/sh -c` (Windows: `cmd.exe`), shell diễn giải `;`, `|`, `$(...)`, `&`. Với `execFile` và `spawn`, mảng tham số được trao thẳng cho chương trình, không ai diễn giải gì:

```js
// injection.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const evil = 'a; echo HACKED';
const { stdout } = await promisify(execFile)(process.execPath, ['-p', 'process.argv[1]', '--', evil]);
console.log(stdout.trim());                          // a; echo HACKED   (chỉ là một chuỗi)
```

Vẫn phải để ý **argument injection**: input bắt đầu bằng `-` bị chương trình hiểu là cờ (ví dụ `--upload-pack=...` của git). Thêm `--` trước input nếu chương trình hỗ trợ quy ước đó, hoặc validate theo allowlist.

> [!warning] Windows
> File `.bat`, `.cmd` không chạy trực tiếp bằng `execFile` / `spawn`, phải qua `cmd.exe` hoặc `shell: true`, và khi đó tham số bị shell diễn giải. Truyền mảng tham số kèm `shell: true` đã bị deprecated (DEP0190).

## 3. Stream và pipe giữa các process

### 3.1 Deadlock vì buffer đầy

Mặc định (`stdio: 'pipe'`) stdout của process con nối với parent qua một **pipe của hệ điều hành**. Pipe là vùng đệm kích thước hữu hạn (thường cỡ vài chục KB, tuỳ OS). Con ghi vào, parent đọc ra. Nếu parent không đọc, vùng đệm đầy và lệnh ghi của con không hoàn thành được. Con không thoát, mà parent lại đang chờ con thoát:

```mermaid
sequenceDiagram
    participant P as Parent
    participant B as Pipe buffer
    participant C as Child
    C->>B: ghi stdout
    C->>B: ghi tiếp, buffer đầy
    Note over C: bị chặn, chờ chỗ trống
    Note over P: chờ event exit, không đọc
    Note over P,C: deadlock
```

```js
// deadlock.mjs
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';

async function run(bytes) {
  const child = spawn(process.execPath, ['-e', `process.stdout.write('x'.repeat(${bytes}))`]);
  const exited = once(child, 'exit').then(() => 'thoát');
  const state = await Promise.race([exited, sleep(2000, 'treo', { ref: false })]);
  console.log(bytes, state);
  if (state === 'treo') {
    child.stdout.resume();               // bắt đầu đọc: con ghi nốt được
    console.log('sau khi đọc:', await exited);
  }
}

await run(1_000);       // 1000 thoát
await run(1_048_576);   // 1048576 treo
                        // sau khi đọc: thoát
```

1000 byte nằm gọn trong buffer nên bài test với dữ liệu nhỏ luôn qua. Lỗi chỉ xuất hiện ở production khi output lớn, điển hình là **stderr** bị quên: ffmpeg in log tiến độ ra stderr, video dài thì treo. Cách tránh:

| `stdio` | Khi dùng |
|---|---|
| `'pipe'` (mặc định) | Cần dữ liệu, và **đọc cả hai** stream |
| `'inherit'` | Cho con ghi thẳng ra terminal / log của parent |
| `'ignore'` | Không cần output |
| `['pipe', 'pipe', 'inherit']` | Đọc stdout, để stderr chảy vào log |
| Số file descriptor từ `fs.openSync` | Ghi thẳng ra file, không đi qua Node |

`exec` và `execFile` tự đọc cho bạn nên không deadlock, nhưng gom tất cả vào RAM, có trần `maxBuffer` mặc định **1 MiB** mỗi stream. Vượt trần thì con bị kill, output bị cắt:

```js
// maxbuffer.mjs
import { execFile } from 'node:child_process';

execFile(process.execPath, ['-e', 'process.stdout.write("x".repeat(2e6))'], (err, stdout) => {
  console.log(err.code, stdout.length);   // ERR_CHILD_PROCESS_STDIO_MAXBUFFER 1048576
});
```

Tăng `maxBuffer` chỉ dời trần. Output không biết trước kích thước thì dùng `spawn`.

### 3.2 Nối stream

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

`Promise.all` là bắt buộc chứ không phải cho gọn: ghi stdin và đọc stdout phải diễn ra **đồng thời**. Nếu `await` ghi hết stdin rồi mới đọc, với dữ liệu lớn con sẽ kẹt ở stdout đầy, ngừng đọc stdin, và lại deadlock. Con có thể thoát sớm khi parent còn đang ghi, lúc đó `stdin` phát `EPIPE`: `pipeline` biến nó thành rejection, còn gọi `write` trần mà không nghe `error` thì process parent crash.

## 4. fork và IPC

```js
// child.mjs
process.on('message', (msg) => {
  if (msg.type === 'sum') {
    process.send({ type: 'result', value: msg.data.reduce((a, b) => a + b, 0) });
    process.disconnect();               // đóng IPC channel để process thoát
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

`fork` là `spawn` chạy `node` kèm một IPC channel (pipe hoặc named pipe) cho `send` / `on('message')`. Message được serialize, copy sang process kia rồi parse, không chia sẻ bộ nhớ. Mặc định dùng JSON nên `Date` thành string, `Map` thành `{}`, `BigInt` gây lỗi; `serialization: 'advanced'` dùng thuật toán structured clone để giữ được các kiểu đó.

IPC channel đang mở giữ cả hai process sống. Đó là lý do `child.mjs` gọi `disconnect()`. `send()` trả `false` khi hàng message chưa gửi quá dài, là tín hiệu nên giảm tốc.

Mỗi `fork` là một Node đầy đủ: khởi động mất hàng chục đến hàng trăm ms và vài chục MB RAM. Đừng `fork` cho mỗi request, hãy giữ sẵn vài process và giao việc qua message.

## 5. Vòng đời và tín hiệu

| Việc | Cách |
|---|---|
| Huỷ | `child.kill('SIGTERM')`, hoặc option `signal` từ `AbortController` |
| Giới hạn thời gian | option `timeout`, `killSignal`. Node 26.14 thêm `child.timedOut` |
| Chạy nền độc lập | `detached: true`, `stdio: 'ignore'`, `child.unref()` |
| Không để orphan process khi app tắt | Theo dõi và kill trong graceful shutdown |

`kill()` chỉ **gửi signal**, không chờ con chết. Con có thể bắt `SIGTERM` và chạy tiếp, nên timeout chắc chắn cần hai nấc: gửi `SIGTERM`, chờ vài giây, còn sống thì `SIGKILL`.

Cả cây process là chỗ hay rò. `exec` tạo shell, shell tạo chương trình thật: kill `child` có thể chỉ giết shell, chương trình bên trong vẫn chạy. Trên Linux, spawn với `detached: true` để con làm leader của một process group rồi `process.kill(-child.pid, 'SIGTERM')` gửi signal cho cả group. Windows không có signal POSIX: `kill` chấm dứt process ngay, không cho dọn dẹp, và không tự kill cây process con.

Giới hạn **số process chạy đồng thời**: 100 request cùng gọi ffmpeg là 100 process tranh CPU và RAM, mọi request đều chậm và máy có thể OOM. Đặt một trần (cỡ số core cho việc nặng CPU), phần dư đưa vào queue; queue cũng cần trần, đầy thì trả 429 hoặc 503.

## 6. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `exec` với chuỗi có input người dùng | `execFile` + mảng tham số |
| `spawn` rồi không đọc stdout / stderr | Đọc cả hai, hoặc `'ignore'` / `'inherit'` |
| Chỉ nghe `exit`, đọc thiếu output | Nghe `close` |
| Không nghe `error` | `error` xảy ra khi không khởi chạy được (và khi không kill được) |
| `execSync` trong request handler | Bản async |
| Truyền nguyên `process.env` cho chương trình lạ | Chỉ truyền biến cần thiết |

## 7. Câu hỏi phỏng vấn

> [!question]- `spawn` và `exec` khác gì?
> `spawn` không qua shell, trả stream. `exec` chạy chuỗi lệnh trong shell và gom toàn bộ output vào bộ nhớ, có trần `maxBuffer`.

> [!question]- Script gọi ffmpeg chạy tốt với file ngắn, treo với file dài?
> Không đọc stderr (hoặc stdout): pipe buffer đầy, ffmpeg bị chặn khi ghi log, parent chờ nó thoát.

> [!question]- `fork` khác `fork()` của Unix?
> Không nhân bản bộ nhớ: nó khởi động một process Node mới chạy module chỉ định, kèm IPC channel.

> [!question]- child_process hay worker_threads?
> Process: chạy chương trình ngoài, cách ly bộ nhớ, crash không kéo theo parent. Worker: tính toán JS, khởi động nhẹ hơn, chuyển hoặc chia sẻ bộ nhớ được.

## Tham khảo

- [Node.js: Child process](https://nodejs.org/api/child_process.html)
- [OWASP: OS Command Injection](https://cheatsheetseries.owasp.org/cheatsheets/OS_Command_Injection_Defense_Cheat_Sheet.html)

---

- Trước đó: [Express và Fastify](12-express-fastify.md)
- Tiếp theo: [worker_threads và cluster](14-worker-threads-cluster.md)
