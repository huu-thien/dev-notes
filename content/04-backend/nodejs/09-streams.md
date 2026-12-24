---
title: "Streams và backpressure"
status: done
---

# Streams và backpressure

> [!summary] Tóm tắt
> - Stream xử lý dữ liệu **từng chunk**, bộ nhớ gần như không đổi dù file 10 MB hay 10 GB.
> - Bốn loại: **Readable, Writable, Duplex, Transform**.
> - **Backpressure**: nơi nhận chậm thì nơi gửi phải dừng. `write()` trả `false` nghĩa là đợi `'drain'`.
> - Nối stream bằng **`pipeline`** (`node:stream/promises`). `.pipe()` trần không chuyển tiếp lỗi.

## Mục lục

- [1. Vì sao cần stream](#1-vì-sao-cần-stream)
- [2. Bốn loại](#2-bốn-loại)
- [3. Readable](#3-readable)
- [4. Writable và backpressure](#4-writable-và-backpressure)
- [5. pipe và pipeline](#5-pipe-và-pipeline)
- [6. Tự viết Transform](#6-tự-viết-transform)
- [7. Async generator thay cho class](#7-async-generator-thay-cho-class)
- [8. Object mode và highWaterMark](#8-object-mode-và-highwatermark)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Vì sao cần stream

Gửi file 1 GB bằng `readFile` rồi `res.end` cần 1 GB bộ nhớ **cho mỗi request**, và client không nhận byte nào tới khi đọc xong. Stream chỉ giữ vài chunk: đọc một phần, gửi đi, đọc tiếp.

| | Buffer toàn bộ | Stream |
|---|---|---|
| Bộ nhớ | Bằng kích thước dữ liệu, nhân số request | Vài chunk |
| Byte đầu tới client | Sau khi xử lý xong tất cả | Gần như ngay |
| Code | Đơn giản | Phải xử lý lỗi và backpressure |
| Phù hợp | Dữ liệu nhỏ, cần toàn bộ cùng lúc | File lớn, upload, download, export, proxy |

Stream có khắp nơi: `req`, `res`, socket, `process.stdin`, `fs`, `zlib`, `crypto`.

## 2. Bốn loại

```mermaid
flowchart LR
    R["Readable<br/>nguồn: file, req"] --> T["Transform<br/>gzip, parse CSV"]
    T --> W["Writable<br/>đích: file, res"]
    D["Duplex<br/>socket: đọc và ghi độc lập"]
```

| Loại | Ví dụ | Phải cài đặt |
|---|---|---|
| Readable | `fs.createReadStream`, request ở server | `_read()` |
| Writable | `fs.createWriteStream`, `http.ServerResponse` | `_write()` |
| Duplex | `net.Socket` | `_read()`, `_write()` |
| Transform (Duplex có biến đổi) | `zlib.createGzip`, `crypto.createCipheriv` | `_transform()`, `_flush()` |

Mỗi stream là một `EventEmitter` cộng với **một buffer nội bộ** (queue các chunk) và một ngưỡng `highWaterMark`. Duplex và Transform có **hai** buffer, mỗi chiều một.

## 3. Readable

Hai chế độ: **paused** (kéo bằng `read()`) và **flowing** (đẩy qua `'data'`). Cách đọc gọn nhất là `for await`, tự xử lý backpressure và lỗi:

```js
// read.mjs
import { createReadStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';

await writeFile('example.txt', 'Hello Nodejs');

// Cách 1: for await
for await (const chunk of createReadStream('example.txt', { encoding: 'utf8', highWaterMark: 5 })) {
  console.log('chunk:', chunk);
}
// chunk: Hello
// chunk:  Node
// chunk: js

// Cách 2: sự kiện
createReadStream('example.txt', 'utf8')
  .on('data', (chunk) => console.log('data:', chunk))   // data: Hello Nodejs
  .on('end', () => console.log('hết dữ liệu'))          // hết dữ liệu
  .on('error', (e) => console.error(e));
```

| Sự kiện | Khi nào |
|---|---|
| `data` | Có chunk (gắn listener này là chuyển sang flowing) |
| `readable` | Có dữ liệu để `read()` |
| `end` | Hết dữ liệu |
| `error` | Lỗi |
| `close` | Tài nguyên đã đóng |

```js
// from.mjs
import { Readable } from 'node:stream';
console.log(await Readable.from(['a', 'b']).toArray());        // [ 'a', 'b' ]
console.log(await Readable.from(Buffer.from('ab')).toArray()); // [ <Buffer 61 62> ]  (một chunk)
```

### Bên trong: push, _read và highWaterMark

Readable **tự đọc trước**: nó gọi `_read()`, bên cài đặt đưa dữ liệu vào bằng `push(chunk)`. Khi tổng dữ liệu trong buffer đạt `highWaterMark`, `push` trả `false` và stream ngừng gọi `_read`, cho tới khi consumer lấy bớt. `push(null)` báo hết.

```js
// rd.mjs
import { Readable } from 'node:stream';

let n = 0;
const src = new Readable({
  highWaterMark: 8,                       // byte
  read() {
    const chunk = String(++n).repeat(4);  // '1111', '2222', …
    const ok = this.push(chunk);
    console.log(`  _read(): push '${chunk}' -> ${ok}  readableLength=${this.readableLength}`);
  },
});
src.on('readable', () => {});             // paused mode, chưa đọc gì

await new Promise((r) => setTimeout(r, 30));
console.log('chưa ai đọc: _read đã gọi', n, 'lần, readableLength =', src.readableLength);
console.log('read(4) ->', String(src.read(4)));
await new Promise((r) => setTimeout(r, 30));
console.log('sau read: _read đã gọi', n, 'lần');
src.destroy();
```

```text
  _read(): push '1111' -> true  readableLength=4
  _read(): push '2222' -> false  readableLength=8
chưa ai đọc: _read đã gọi 2 lần, readableLength = 8
  _read(): push '3333' -> false  readableLength=12
read(4) -> 1111
sau read: _read đã gọi 3 lần
```

Nguồn có thể sinh vô hạn nhưng chỉ được gọi vừa đủ lấp ngưỡng. `false` là lời nhắc, không phải lỗi: chunk vẫn được nhận. Lần `read` kích thêm một `_read` để bù phần sắp bị lấy, nên có lúc buffer vượt ngưỡng.

## 4. Writable và backpressure

```mermaid
sequenceDiagram
    participant P as Producer (nhanh)
    participant W as Writable (chậm)
    P->>W: write(chunk)
    W-->>P: true
    P->>W: write(chunk)
    W-->>P: false (buffer đầy)
    Note over P: dừng ghi
    W->>W: xả buffer xuống đích
    W-->>P: sự kiện drain
    P->>W: write tiếp
```

`write()` trả `false` **không** làm mất dữ liệu: chunk vẫn được giữ trong bộ nhớ. Lờ đi thì buffer phình mãi.

Trace với ngưỡng 10 byte, mỗi chunk 4 byte, đích mất 5 ms cho một chunk:

```js
// hwm.mjs
import { Writable } from 'node:stream';

const sink = new Writable({
  highWaterMark: 10,
  write(chunk, enc, cb) {
    setTimeout(() => { console.log(`    xong '${chunk}'  writableLength trước cb=${this.writableLength}`); cb(); }, 5);
  },
});
const chunks = ['AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE'];
let i = 0;
function pump() {
  while (i < chunks.length) {
    const c = chunks[i++];
    const ok = sink.write(c);
    console.log(`write('${c}') -> ${ok}  writableLength=${sink.writableLength} needDrain=${sink.writableNeedDrain}`);
    if (!ok) return;                       // dừng, đợi drain
  }
  sink.end(() => console.log('finish'));
}
sink.on('drain', () => { console.log(`  drain  writableLength=${sink.writableLength}`); pump(); });
pump();
```

```text
write('AAAA') -> true  writableLength=4 needDrain=false
write('BBBB') -> true  writableLength=8 needDrain=false
write('CCCC') -> false  writableLength=12 needDrain=true
    xong 'AAAA'  writableLength trước cb=12
    xong 'BBBB'  writableLength trước cb=8
    xong 'CCCC'  writableLength trước cb=4
  drain  writableLength=0
write('DDDD') -> true  writableLength=4 needDrain=false
write('EEEE') -> true  writableLength=8 needDrain=false
    xong 'DDDD'  writableLength trước cb=8
    xong 'EEEE'  writableLength trước cb=4
finish
```

Ba điều trace cho thấy:

1. `writableLength` gồm **cả chunk đang ghi dở**; nó chỉ giảm khi `callback` được gọi. `_write` được gọi lần lượt, chunk sau đợi callback của chunk trước.
2. `write` trả `false` khi `writableLength` **đạt hoặc vượt** ngưỡng. Chunk `CCCC` vẫn được nhận, buffer lên 12.
3. `drain` không phát ngay khi xuống dưới 10, mà khi buffer **xả hết** (0). Nhờ vậy producer không bị bật tắt liên tục.

Quên gọi `callback` trong `_write` thì stream đứng mãi: không chunk tiếp, không `drain`, không `finish`.

Vòng lặp ghi thủ công gọn hơn dùng `once`:

```js
// backpressure.mjs
import { Writable } from 'node:stream';
import { once } from 'node:events';

const slow = new Writable({
  highWaterMark: 10,                     // byte
  write(chunk, enc, callback) { setTimeout(callback, 1); },
});

let pauses = 0;
for (let i = 0; i < 20; i++) {
  if (!slow.write('12345')) {
    pauses++;
    await once(slow, 'drain');           // đợi buffer xả xong
  }
}
slow.end('hết');
await once(slow, 'finish');
console.log('số lần phải dừng:', pauses); // số lần phải dừng: 10
console.log(slow.writableLength);         // 0
```

Còn lờ giá trị trả về: ghi 200 chunk 1 KiB vào đích có ngưỡng 4 KiB thì `writableLength` lên tới **204800** byte, tức toàn bộ dữ liệu nằm trong RAM. Với HTTP, đó là client mạng chậm khiến server tích cả file cho từng kết nối.

```js
// write.mjs
import { createWriteStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { finished } from 'node:stream/promises';

const out = createWriteStream('output.txt');
out.write('Hello, World!\n');
out.write('Writing some more data.\n');
out.end('End of the stream.');       // end để flush và đóng
await finished(out);
console.log((await readFile('output.txt', 'utf8')).split('\n').length); // 3
```

| Sự kiện / hàm | Ý nghĩa |
|---|---|
| `drain` | Được ghi tiếp |
| `finish` | `end()` đã gọi và dữ liệu đã đẩy hết xuống tầng dưới |
| `close` | Đã đóng tài nguyên |
| `cork()`, `uncork()` | Gom nhiều write nhỏ thành một |

`finish` nghĩa là đã giao cho hệ điều hành, không phải đã nằm trên đĩa (xem [fsync](06-fs-path.md#1-ba-kiểu-api)) hay client đã nhận.

## 5. pipe và pipeline

```js
// ❌ lỗi không được chuyển tiếp, mỗi stream phải tự bắt 'error' và tự dọn
source.pipe(transform).pipe(destination);
```

`pipe` làm đúng phần backpressure (`write` trả `false` thì `pause()` nguồn, `drain` thì `resume()`), nhưng khi lỗi thì để lại stream mồ côi:

```js
// pe.mjs
import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const mk = () => { let n = 0; return [
  new Readable({ read() { this.push('x'); } }),
  new Writable({ write(c, e, cb) { cb(++n === 3 ? new Error('đĩa đầy') : null); } }),
]; };

let [s, d] = mk();
d.on('error', (e) => console.log('pipe    : dest lỗi', e.message));
s.pipe(d);
await new Promise((r) => setTimeout(r, 20));
console.log('pipe    : source.destroyed =', s.destroyed, ' dest.destroyed =', d.destroyed);
s.destroy();

[s, d] = mk();
try { await pipeline(s, d); } catch (e) { console.log('pipeline: bắt được', e.message); }
console.log('pipeline: source.destroyed =', s.destroyed, ' dest.destroyed =', d.destroyed);
// pipe    : dest lỗi đĩa đầy
// pipe    : source.destroyed = false  dest.destroyed = true
// pipeline: bắt được đĩa đầy
// pipeline: source.destroyed = true  dest.destroyed = true
```

Source không bị destroy nghĩa là file descriptor hay socket của nó vẫn mở: mỗi lần lỗi rò một cái.

```js
// pipeline.mjs
import { createReadStream, createWriteStream } from 'node:fs';
import { writeFile, readFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { createGzip, createGunzip } from 'node:zlib';

await writeFile('big.txt', 'node '.repeat(100_000));

await pipeline(createReadStream('big.txt'), createGzip(), createWriteStream('big.txt.gz'));
await pipeline(createReadStream('big.txt.gz'), createGunzip(), createWriteStream('copy.txt'));
console.log((await readFile('copy.txt')).length);          // 500000
console.log((await readFile('big.txt.gz')).length < 2000); // true

try {
  await pipeline(createReadStream('khong-co.txt'), createGzip(), createWriteStream('x.gz'));
} catch (e) {
  console.log(e.code);                                     // ENOENT
}
```

Chú ý lỗi giữa chừng để lại file đích **dở dang**; cần toàn vẹn thì ghi file tạm rồi `rename`.

`pipeline` truyền backpressure, **destroy mọi stream** khi một cái lỗi (kể cả client ngắt kết nối), và nhận `{ signal }` để huỷ:

```js
await pipeline(source, destination, { signal: AbortSignal.timeout(30_000) });
```

Backpressure lan ngược cả chuỗi: đích chậm làm buffer của Transform đầy, Transform ngừng nhận, nguồn ngừng đọc. Đẩy 200 chunk 1 KiB qua `nguồn → transform → đích chậm`, mọi ngưỡng 4 KiB, số chunk đang nằm giữa đường không bao giờ quá **13**: tổng các buffer của từng tầng, không phụ thuộc kích thước dữ liệu.

Với HTTP: `await pipeline(createReadStream(file), res)`. Client đóng giữa chừng sẽ có `ERR_STREAM_PREMATURE_CLOSE`: bắt và log ở mức thấp. Header đã gửi thì **không** đổi status code được nữa.

## 6. Tự viết Transform

```js
// uppercase.mjs
import { createReadStream, createWriteStream } from 'node:fs';
import { writeFile, readFile } from 'node:fs/promises';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

await writeFile('example1.txt', 'transform to uppercase');

const upperCase = new Transform({
  decodeStrings: false,
  transform(chunk, encoding, callback) {
    callback(null, chunk.toUpperCase());
  },
});

await pipeline(createReadStream('example1.txt', 'utf8'), upperCase, createWriteStream('output1.txt'));
console.log(await readFile('output1.txt', 'utf8')); // TRANSFORM TO UPPERCASE
```

`callback` có hai việc: báo "đã xử lý xong chunk này, đưa tiếp đi" và giao kết quả. Gọi trễ (sau một query) thì upstream tự chậm theo.

Ranh giới chunk không trùng ranh giới bản ghi, nên tách dòng cần giữ phần dở dang và xả nốt trong `flush`:

```js
// split-lines.mjs
import { Readable, Transform } from 'node:stream';

class LineSplitter extends Transform {
  #rest = '';
  constructor() { super({ readableObjectMode: true }); }
  _transform(chunk, enc, cb) {
    const parts = (this.#rest + chunk).split('\n');
    this.#rest = parts.pop();                 // dòng cuối có thể chưa trọn
    for (const line of parts) this.push(line);
    cb();
  }
  _flush(cb) {
    if (this.#rest) this.push(this.#rest);
    cb();
  }
}

const source = Readable.from(['id,na', 'me\n1,An\n2,', 'Bình']);
console.log(await source.pipe(new LineSplitter()).toArray()); // [ 'id,name', '1,An', '2,Bình' ]
```

Với nguồn là byte, gọi `setEncoding('utf8')` ở nguồn để [ký tự nhiều byte không bị cắt](08-buffer.md#6-ký-tự-bị-cắt-giữa-chunk). File không có ký tự xuống dòng sẽ làm `#rest` phình, nên đặt trần độ dài dòng với input không tin cậy.

Báo lỗi bằng `callback(err)`, không `throw` trong phần bất đồng bộ.

## 7. Async generator thay cho class

```js
// generator.mjs
import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const result = [];
await pipeline(
  Readable.from(['3', '1', '4']),
  async function* (source) {
    for await (const x of source) yield Number(x) * 10;
  },
  new Writable({ objectMode: true, write(n, _, cb) { result.push(n); cb(); } }),
);
console.log(result); // [ 30, 10, 40 ]
```

`yield` tạm dừng cho tới khi tầng sau sẵn sàng, nên backpressure có sẵn; lỗi `throw` trong generator làm `pipeline` reject.

## 8. Object mode và highWaterMark

`highWaterMark` là **ngưỡng** báo backpressure, không phải giới hạn cứng.

| Loại | Mặc định |
|---|---|
| Stream byte | **64 KiB**, riêng Windows **16 KiB** (từ Node 22) |
| Object mode | 16 object |
| `fs.createReadStream` | 64 KiB |

Đọc giá trị hiện hành bằng `stream.getDefaultHighWaterMark(objectMode)`. Khác biệt theo OS là lý do code phụ thuộc kích thước chunk chạy đúng ở máy này, sai ở máy khác. Tăng ngưỡng thì ít lần qua lại hơn nhưng tốn bộ nhớ **nhân với số stream đồng thời**: 1 MiB × 10.000 kết nối là khoảng 10 GiB.

Object mode cho phép chunk là object bất kỳ (trừ `null`), hợp xử lý từng bản ghi từ database cursor. Bộ nhớ khi đó tính theo **số object**: 16 object nặng 5 MB mỗi cái vẫn là 80 MB.

```js
// Export CSV từ cursor của database: bộ nhớ không đổi
res.setHeader('Content-Type', 'text/csv');
await pipeline(
  Readable.from(cursor),                       // cursor là async iterable
  async function* (rows) {
    yield 'id,name\n';
    for await (const r of rows) yield `${r.id},${csvEscape(r.name)}\n`;
  },
  res,
);
```

Ở đây client chậm làm cursor chậm theo, nhưng cũng giữ connection (và transaction) database lâu tương ứng: cần timeout.

## 9. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `.pipe()` không bắt lỗi | `pipeline` |
| Lờ giá trị `false` của `write()` | Đợi `drain` hoặc dùng `pipeline` |
| Gom hết chunk vào mảng rồi mới xử lý | Xử lý ngay trong vòng lặp |
| `chunk.toString()` từng chunk tiếng Việt | `setEncoding('utf8')` |
| Quên `end()` | File không đóng, response treo |
| Đọc và ghi cùng một file | Ghi file tạm rồi `rename` |

```js
// ❌ callback async trong 'data': không ai chờ, không backpressure
stream.on('data', async (row) => { await db.insert(row); });

// ✅
for await (const row of stream) await db.insert(row);
```

`'data'` bỏ qua Promise trả về nên hàng nghìn insert chạy cùng lúc, cạn connection pool. `for await` xử lý tuần tự; cần song song có giới hạn thì gom lô hoặc dùng map có concurrency.

## 10. Câu hỏi phỏng vấn

> [!question]- Backpressure là gì?
> Cơ chế để consumer chậm làm producer chậm lại, tránh dữ liệu dồn trong bộ nhớ. Trong Node: `write()` trả `false`, chờ `drain`. `pipe` và `pipeline` làm tự động.

> [!question]- `pipe` và `pipeline` khác gì?
> `pipeline` chuyển tiếp lỗi, huỷ toàn bộ stream, có bản promise và `AbortSignal`. `pipe` để lại stream mở khi lỗi.

> [!question]- Duplex khác Transform?
> Duplex có hai chiều độc lập. Transform là Duplex mà đầu ra được tính từ đầu vào.

> [!question]- Xử lý file CSV 5 GB trên máy 512 MB thế nào?
> Đọc stream, parse dạng Transform, ghi database theo lô, để backpressure điều tiết. Không `readFile`.

## Tham khảo

- [Node.js: Stream](https://nodejs.org/api/stream.html)
- [Node.js: Backpressuring in streams](https://nodejs.org/en/learn/modules/backpressuring-in-streams)

---

- Trước đó: [Buffer](08-buffer.md)
- Tiếp theo: [Web Streams và file ZIP](10-web-streams-zip.md)
