---
title: "File system (node:fs) và path"
status: done
---

# File system (node:fs) và path

> [!summary] Tóm tắt
> - `node:fs` có ba kiểu API: **promise** (`node:fs/promises`, nên dùng), **callback**, **sync** (chỉ cho script và lúc khởi động).
> - Bản bất đồng bộ chạy trên **thread pool** của libuv.
> - File lớn dùng [stream](09-streams.md), đừng `readFile` cả file.
> - Ghép đường dẫn bằng `path.join` / `path.resolve`, không cộng chuỗi.
> - Đường dẫn từ người dùng phải kiểm tra **path traversal**.

## Mục lục

- [1. Ba kiểu API](#1-ba-kiểu-api)
- [2. Thao tác hằng ngày](#2-thao-tác-hằng-ngày)
- [3. FileHandle](#3-filehandle)
- [4. Thư mục, glob, watch](#4-thư-mục-glob-watch)
- [5. Module path](#5-module-path)
- [6. Chống path traversal](#6-chống-path-traversal)
- [7. Ghi file an toàn](#7-ghi-file-an-toàn)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Ba kiểu API

```js
// three-styles.mjs
import { readFile as readCb, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

writeFileSync('example.txt', 'Học Node.js\n');

// 1. Sync: chặn cả event loop tới khi đọc xong
console.log(readFileSync('example.txt', 'utf8').trim()); // Học Node.js

// 2. Callback kiểu error-first
readCb('example.txt', 'utf8', (err, data) => {
  if (err) return console.error(err);
  console.log('callback:', data.trim());                 // callback: Học Node.js
});

// 3. Promise
console.log('End');                                      // in trước dòng callback
console.log('promise:', (await readFile('example.txt', 'utf8')).trim()); // promise: Học Node.js
```

Với bản sync, nội dung in **trước** `End`; với bản bất đồng bộ, nội dung in **sau**. Không truyền encoding thì nhận [Buffer](08-buffer.md).

| | Sync | Callback | Promise |
|---|---|---|---|
| Chặn event loop | Có | Không | Không |
| Xử lý lỗi | `try/catch` | Tham số `err` | `try/catch` + `await` |
| Dùng khi | CLI, khởi động | API cũ, đường nóng cần hiệu năng | Mặc định |

### Chuyện gì xảy ra bên dưới

`fs.readFile` không phải một thao tác mà là một chuỗi: `open` (nhận **file descriptor**, số nguyên đại diện file đang mở) → `fstat` (biết kích thước) → `read` một hoặc nhiều lần → `close`. Ở bản bất đồng bộ, mỗi bước là một việc gửi vào [thread pool](02-event-loop.md#5-thread-pool), xong thì callback chạy ở phase poll rồi mới gửi bước tiếp. Hệ quả:

- Một lần `readFile` đi vòng qua pool và loop nhiều lần, nên với file nhỏ đã nằm trong page cache của OS, bản async có thể **chậm hơn** bản sync. Đổi lại, loop không bị giữ khi đĩa chậm (ổ mạng, đĩa bận).
- Số thao tác file chạy song song thật sự bị giới hạn bởi số thread của pool (mặc định 4), và chúng tranh chỗ với `dns.lookup`, `crypto`, `zlib`.
- `write` trả về nghĩa là dữ liệu đã vào **page cache** của OS, chưa chắc đã xuống đĩa. Mất điện thì mất; muốn chắc phải `fsync` (`filehandle.sync()` hoặc option `flush: true`).

## 2. Thao tác hằng ngày

```js
// basic.mjs
import { writeFile, appendFile, readFile, stat, rename, copyFile, rm, mkdir } from 'node:fs/promises';

await mkdir('tmp/a/b', { recursive: true });        // tạo cả cha, không lỗi nếu đã có
await writeFile('tmp/a/b/log.txt', 'dòng 1\n');     // ghi đè
await appendFile('tmp/a/b/log.txt', 'dòng 2\n');    // nối thêm
console.log((await readFile('tmp/a/b/log.txt', 'utf8')).split('\n').length - 1); // 2

const info = await stat('tmp/a/b/log.txt');
console.log(info.isFile(), info.size > 0);          // true true

await copyFile('tmp/a/b/log.txt', 'tmp/copy.txt');
await rename('tmp/copy.txt', 'tmp/moved.txt');

try {
  await writeFile('tmp/moved.txt', 'x', { flag: 'wx' }); // wx: lỗi nếu file đã tồn tại
} catch (e) {
  console.log(e.code);                                    // EEXIST
}

await rm('tmp', { recursive: true, force: true });
try {
  await readFile('tmp/moved.txt');
} catch (e) {
  console.log(e.code);                                    // ENOENT
}
```

| Mã lỗi | Ý nghĩa |
|---|---|
| `ENOENT` | Không tồn tại |
| `EEXIST` | Đã tồn tại |
| `EACCES`, `EPERM` | Không đủ quyền (trên Windows còn gặp khi file đang được mở) |
| `EISDIR`, `ENOTDIR` | Nhầm file với thư mục |
| `EMFILE` | Mở quá nhiều file cùng lúc |
| `EXDEV` | `rename` qua hai filesystem khác nhau |

| Flag | Ý nghĩa |
|---|---|
| `r`, `r+` | Đọc / đọc và ghi, file phải có |
| `w`, `w+` | Ghi đè, tạo nếu chưa có |
| `a`, `a+` | Nối cuối |
| thêm `x` | Thất bại nếu đã tồn tại |

`wx` là kiểm tra và tạo trong **một** thao tác của OS, nên hai process cùng chạy chỉ một bên thành công; dùng được làm lock file đơn giản. Cờ `w` thì **cắt file về 0 byte ngay lúc mở**, trước khi ghi nội dung mới.

## 3. FileHandle

`open` trả về `FileHandle` bọc một file descriptor. **Phải đóng**, nếu không sẽ rò descriptor cho tới khi mọi lần mở tiếp theo lỗi `EMFILE`.

```js
// handle.mjs
import { open, writeFile } from 'node:fs/promises';

await writeFile('lines.txt', 'a\nb\nc\n');

{
  await using file = await open('lines.txt');   // tự đóng khi ra khỏi block
  for await (const line of file.readLines()) process.stdout.write(line);
  console.log();                                // abc
}

const fh = await open('lines.txt', 'r');
try {
  const buf = Buffer.alloc(1);
  await fh.read(buf, 0, 1, 2);                  // đọc 1 byte tại vị trí 2
  console.log(buf.toString());                  // b
} finally {
  await fh.close();
}
```

`await using` (explicit resource management) chạy trực tiếp từ Node 24.

`read` có thể trả **ít byte hơn** yêu cầu, và trả `bytesRead = 0` khi hết file, nên phải lặp. Đọc file 200 KiB với buffer 64 KiB cho đúng nhịp mà stream cũng dùng:

```js
// chunks.mjs
import { open, writeFile } from 'node:fs/promises';

await writeFile('f.bin', Buffer.alloc(200 * 1024, 97));
await using h = await open('f.bin');
const b = Buffer.alloc(65536);                  // một buffer dùng lại, bộ nhớ không đổi
let r;
while ((r = await h.read(b, 0, b.length, null)).bytesRead) process.stdout.write(r.bytesRead + ' ');
// 65536 65536 65536 8192
```

Chỉ `b.subarray(0, bytesRead)` là dữ liệu hợp lệ; phần còn lại là của lần đọc trước. Vì buffer được dùng lại, muốn giữ chunk thì phải copy.

## 4. Thư mục, glob, watch

```js
// dirs.mjs
import { mkdir, writeFile, readdir, glob, rm } from 'node:fs/promises';

await mkdir('p/src/util', { recursive: true });
await writeFile('p/src/index.ts', '');
await writeFile('p/src/util/str.ts', '');

const entries = await readdir('p', { recursive: true, withFileTypes: true });
console.log(entries.filter((e) => e.isFile()).map((e) => e.name).sort()); // [ 'index.ts', 'str.ts' ]

const found = [];
for await (const f of glob('p/**/*.ts')) found.push(f.replaceAll('\\', '/'));
console.log(found.sort()); // [ 'p/src/index.ts', 'p/src/util/str.ts' ]

await rm('p', { recursive: true, force: true });
```

`withFileTypes` trả luôn loại của mỗi entry, tránh gọi `stat` thêm cho từng file. `readdir` gom cả kết quả vào mảng; thư mục rất lớn thì dùng `opendir` để duyệt dần.

```js
// watch.mjs
import { watch, writeFile } from 'node:fs/promises';

const ac = new AbortController();
setTimeout(() => writeFile('watched.txt', 'x'), 100);
const guard = setTimeout(() => ac.abort(), 2000);   // chặn trường hợp không có sự kiện

try {
  for await (const event of watch('.', { signal: ac.signal })) {
    if (event.filename === 'watched.txt') {
      console.log('phát hiện thay đổi');            // phát hiện thay đổi
      break;
    }
  }
} catch (e) {
  if (e.name !== 'AbortError') throw e;
}
clearTimeout(guard);
```

`fs.watch` không dùng thread pool mà dựa vào cơ chế thông báo của OS (inotify trên Linux, `ReadDirectoryChangesW` trên Windows…) nên số sự kiện khác nhau giữa nền tảng (một lần lưu có thể phát nhiều sự kiện): cần debounce. Ổ mạng và một số volume Docker không phát sự kiện. Editor lưu file bằng cách ghi file mới rồi `rename`, nên watch **một file** có thể mất dấu sau lần lưu đầu; watch thư mục bền hơn.

## 5. Module path

`path` chỉ **xử lý string**, không chạm vào đĩa.

```js
// paths.mjs
import path from 'node:path';

const p = path.posix; // bản posix để output giống nhau trên mọi OS
console.log(p.join('/var', 'www', '../log', 'app.log'));   // /var/log/app.log
console.log(p.resolve('/var/www', 'img', '/etc', 'x'));    // /etc/x
console.log(p.basename('/a/b/report.pdf'));                // report.pdf
console.log(p.basename('/a/b/report.pdf', '.pdf'));        // report
console.log(p.dirname('/a/b/report.pdf'));                 // /a/b
console.log(p.extname('archive.tar.gz'));                  // .gz
console.log(p.relative('/a/b/c', '/a/d'));                 // ../../d
console.log(p.parse('/a/b/x.ts').name);                    // x
console.log(path.win32.join('a', 'b'));                    // a\b
```

| | `join` | `resolve` |
|---|---|---|
| Kết quả | Ghép và chuẩn hoá | Luôn là đường dẫn **tuyệt đối** |
| Gặp đoạn bắt đầu bằng `/` | Coi như đoạn thường | Bỏ hết phần trước |
| Không có đoạn tuyệt đối | Giữ tương đối | Dựa trên `process.cwd()` |

Chuyển giữa URL `file://` và đường dẫn bằng `fileURLToPath` / `pathToFileURL` của `node:url` (đừng dùng `url.pathname`: nó còn `%20` và có `/` thừa trước ổ đĩa trên Windows).

## 6. Chống path traversal

```js
// ❌ GET /files?name=../../etc/passwd đọc được file ngoài thư mục
const file = await readFile(`./uploads/${req.query.name}`);
```

OS hiểu `..` là "lên một cấp", nên string của người dùng quyết định được file nào bị đọc.

```js
// safe.mjs
import path from 'node:path';

const BASE = path.resolve('uploads');

function safePath(name) {
  const full = path.resolve(BASE, name);
  const rel = path.relative(BASE, full);
  if (rel === '' || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) {
    throw new Error('Đường dẫn không hợp lệ');
  }
  return full;
}

console.log(safePath('a/b.png').endsWith('b.png'));   // true
for (const bad of ['../secret', '/etc/passwd', 'a/../../x']) {
  try { safePath(bad); console.log('LỌT', bad); }
  catch { console.log('chặn', bad); }
}
// chặn ../secret
// chặn /etc/passwd
// chặn a/../../x
```

Cách làm: **chuẩn hoá trước, kiểm tra sau**. Lọc chuỗi `../` bằng `replace` thì `....//` lọt qua. `full.startsWith(BASE)` là **chưa đủ** (`/app/uploads-evil` cũng khớp). `isAbsolute(rel)` bắt trường hợp Windows trỏ sang ổ đĩa khác.

`path.resolve` không biết gì về symlink: một link bên trong thư mục vẫn có thể trỏ ra ngoài. Nếu người dùng tạo được link (giải nén file của họ chẳng hạn) thì `fs.realpath` rồi kiểm tra lại. Tốt nhất không dùng tên của người dùng làm tên file: sinh UUID, lưu tên gốc trong database.

## 7. Ghi file an toàn

`writeFile` mở bằng cờ `w` (cắt về rỗng) rồi ghi dần. Ai đọc đúng lúc đó, hoặc process chết giữa chừng, sẽ thấy file dở dang. Đọc liên tục trong lúc ghi đè một file JSON 5 MB nhiều lần cho thấy phần lớn lần đọc nhận JSON hỏng (một lần thử: 27 trên 29).

Ghi ra file tạm rồi `rename`: trên cùng filesystem, `rename` thay thế **nguyên tử**, người đọc thấy bản cũ hoặc bản mới, không thấy nửa chừng.

```js
// atomic.mjs
import { writeFile, rename, readFile } from 'node:fs/promises';

async function writeAtomic(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, data, { flush: true });  // flush: fsync trước khi đóng
  await rename(tmp, file);
}

await writeAtomic('state.json', JSON.stringify({ n: 1 }));
console.log(await readFile('state.json', 'utf8')); // {"n":1}
```

Ba điều kiện cần nhớ:

- File tạm phải nằm **cùng thư mục** (cùng filesystem); đặt ở `/tmp` dễ gặp `EXDEV`.
- **Windows**: `rename` đè lên file đang được process khác mở có thể lỗi `EPERM`. Thử đúng kịch bản trên, không lần đọc nào hỏng nhưng thỉnh thoảng `rename` lỗi, nên cần retry ngắn.
- Để chắc chắn việc đổi tên sống sót qua mất điện trên Linux còn phải `fsync` thư mục chứa. Đa số ứng dụng không cần mức đó.

Nhiều process cùng ghi một file cần cơ chế lock (rename nguyên tử không chống được mất cập nhật: hai bên đọc cùng bản cũ, bên ghi sau đè bên trước), và thường là dấu hiệu nên dùng database.

## 8. Lỗi thường gặp

```js
// ❌ kiểm tra rồi mới dùng: file có thể đổi giữa hai bước (TOCTOU)
if (existsSync(f)) data = await readFile(f);

// ✅ cứ làm, rồi xử lý lỗi
try { data = await readFile(f); }
catch (e) { if (e.code !== 'ENOENT') throw e; }
```

```js
// ❌ 10.000 lần mở file cùng lúc: dễ EMFILE
await Promise.all(files.map((f) => readFile(f)));

// ✅ giới hạn đồng thời (xem mapLimit ở bài Event Loop của JavaScript)
await mapLimit(files, 50, (f) => readFile(f));
```

Trần số file mở do OS và runtime đặt: thử mở liên tục bằng `openSync` trên một máy Windows thì lỗi `EMFILE` sau 8189 file; trên Linux xem `ulimit -n`. Socket cũng tính vào trần này.

## 9. Câu hỏi phỏng vấn

> [!question]- `readFile` và `createReadStream` khác gì?
> `readFile` nạp cả file vào RAM. Stream đọc từng chunk (mặc định 64 KiB), bộ nhớ không đổi theo kích thước file.

> [!question]- Các hàm `fs` bất đồng bộ chạy ở đâu?
> Trên libuv thread pool, vì đa số hệ điều hành không có API file non-blocking thống nhất như socket.

> [!question]- Ngăn path traversal thế nào?
> `resolve` rồi kiểm tra `relative` không thoát khỏi thư mục gốc, xử lý symlink, không tin tên file của client.

## Tham khảo

- [Node.js: File system](https://nodejs.org/api/fs.html)
- [Node.js: Path](https://nodejs.org/api/path.html)
- [OWASP: Path Traversal](https://owasp.org/www-community/attacks/Path_Traversal)

---

- Trước đó: [process, config, env](05-process-config-env.md)
- Tiếp theo: [Events và callback](07-events-callbacks.md)
