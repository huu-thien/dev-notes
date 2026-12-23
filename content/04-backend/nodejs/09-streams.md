---
title: "Streams và backpressure"
status: done
---

# Streams và backpressure

> [!summary] Tóm tắt 30 giây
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
| `finish` | `end()` đã gọi và dữ liệu đã đẩy hết xuống |
| `close` | Đã đóng tài nguyên |
| `cork()`, `uncork()` | Gom nhiều write nhỏ thành một |

## 5. pipe và pipeline

```js
// ❌ lỗi ở source không đóng destination, mỗi stream phải tự bắt 'error'
source.pipe(transform).pipe(destination);
```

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

`pipeline` truyền backpressure, **destroy mọi stream** khi một cái lỗi (kể cả client ngắt kết nối), và nhận `{ signal }` để huỷ:

```js
await pipeline(source, destination, { signal: AbortSignal.timeout(30_000) });
```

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

Tách dòng cần giữ phần dở dang và xả nốt trong `flush`:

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

## 8. Object mode và highWaterMark

`highWaterMark` là **ngưỡng** báo backpressure, không phải giới hạn cứng.

| Loại | Mặc định |
|---|---|
| Stream byte | **64 KiB**, riêng Windows **16 KiB** (từ Node 22) |
| Object mode | 16 object |
| `fs.createReadStream` | 64 KiB |

Object mode cho phép chunk là object bất kỳ, hợp xử lý từng bản ghi từ database cursor. Bộ nhớ khi đó tính theo **số object**.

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
