---
title: "Web Streams, nén dữ liệu và tạo file ZIP"
status: done
---

# Web Streams, nén dữ liệu và tạo file ZIP

> [!summary] Tóm tắt
> - **Web Streams** (`ReadableStream`, `TransformStream`) là chuẩn web, `fetch` dùng nó. Chuyển qua lại bằng `Readable.fromWeb` / `toWeb`.
> - `node:zlib` nén gzip, brotli, zstd (zstd còn experimental). Level cao tốn CPU nhiều hơn hẳn so với phần dung lượng tiết kiệm thêm.
> - ZIP nhiều file: **archiver** (stream, phù hợp server), **JSZip** (giữ trong RAM, chạy cả trên browser). `node:zlib` đã có ZIP API nhưng **đang thử nghiệm**.
> - File lớn: nén **theo stream** thẳng tới đích, không gom thành một Buffer.

Phiên bản áp dụng: Node 26.15, archiver 8.0, JSZip 3.10, NestJS 11.

## Mục lục

- [1. Web Streams](#1-web-streams)
- [2. Chuyển đổi giữa hai loại stream](#2-chuyển-đổi-giữa-hai-loại-stream)
- [3. Nén với node:zlib](#3-nén-với-nodezlib)
- [4. Chọn mức nén](#4-chọn-mức-nén)
- [5. archiver: ZIP dạng stream](#5-archiver-zip-dạng-stream)
- [6. JSZip: ZIP trong bộ nhớ](#6-jszip-zip-trong-bộ-nhớ)
- [7. So sánh các lựa chọn](#7-so-sánh-các-lựa-chọn)
- [8. ZIP API có sẵn của Node](#8-zip-api-có-sẵn-của-node)
- [9. Upload và download với object storage](#9-upload-và-download-với-object-storage)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Web Streams

[Node stream](09-streams.md) ra đời trước khi web có chuẩn stream. Web Streams là chuẩn WHATWG, nên code viết trên nó chạy được ở Node, browser, Deno, Bun, edge runtime, và `response.body` của `fetch` là một `ReadableStream`.

| Web Streams | Tương ứng ở Node stream |
|---|---|
| `ReadableStream` | `Readable` |
| `WritableStream` | `Writable` |
| `TransformStream` | `Transform` |
| `pipeThrough`, `pipeTo` | `pipeline` |

Khác biệt chính: Web Streams dùng Promise (`reader.read()`, `writer.write()`), không dùng sự kiện; một stream bị **lock** khi đã có reader, không đọc song song từ hai nơi được.

```js
// web.mjs
const source = new ReadableStream({
  start(controller) {
    controller.enqueue('xin ');
    controller.enqueue('chào');
    controller.close();
  },
});

const upper = new TransformStream({
  transform(chunk, controller) { controller.enqueue(chunk.toUpperCase()); },
});

let out = '';
for await (const chunk of source.pipeThrough(upper)) out += chunk;
console.log(out); // XIN CHÀO
```

Backpressure của Web Streams dựa trên **kéo**: hàm `pull(controller)` chỉ được gọi khi `controller.desiredSize > 0`, với `desiredSize = highWaterMark - lượng đang trong queue`.

```js
// pull.mjs
let n = 0;
const rs = new ReadableStream({
  pull(c) { n++; console.log('  pull', n, 'desiredSize trước =', c.desiredSize); c.enqueue(n); },
}, { highWaterMark: 2 });
await new Promise((r) => setTimeout(r, 10));
const reader = rs.getReader();
console.log('read ->', (await reader.read()).value);
await new Promise((r) => setTimeout(r, 10));
//   pull 1 desiredSize trước = 2
//   pull 2 desiredSize trước = 1
// read -> 1
//   pull 3 desiredSize trước = 1
```

Chưa ai đọc mà stream chỉ `pull` hai lần rồi dừng; mỗi lần đọc mở ra một chỗ và kéo thêm một lần. Nhưng `start` hay một vòng lặp `enqueue` không xem `desiredSize` thì queue vẫn phình: nguồn kiểu đẩy phải tự tôn trọng nó.

Body của `fetch` chỉ đọc được **một lần**, vì là stream đã tiêu thụ thì không quay lại:

```js
const res = new Response('abc');
await res.text();
await res.text();   // TypeError: Body is unusable: Body has already been read
```

Cần đọc hai lần thì `res.clone()` (hay `stream.tee()`) **trước**; nhánh đọc chậm sẽ giữ dữ liệu trong bộ nhớ cho tới khi nó đọc.

Nén bằng API chuẩn web:

```js
// compression-stream.mjs
const input = new Blob(['node '.repeat(1000)]);
const gz = await new Response(input.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
const back = new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'));
console.log(input.size, gz.byteLength < 100);      // 5000 true
console.log((await new Response(back).text()).length); // 5000
```

> [!note]
> Node còn có `node:stream/iter` (API stream dựa trên async iterable) ở mức **experimental**, phải bật `--experimental-stream-iter`. Chưa dùng cho production.

## 2. Chuyển đổi giữa hai loại stream

```js
// bridge.mjs
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createWriteStream } from 'node:fs';
import { readFile } from 'node:fs/promises';

// Web → Node (ví dụ lưu body của fetch xuống đĩa)
const response = new Response('dữ liệu từ mạng');
await pipeline(Readable.fromWeb(response.body), createWriteStream('download.txt'));
console.log(await readFile('download.txt', 'utf8')); // dữ liệu từ mạng

// Node → Web
const web = Readable.toWeb(Readable.from(['a', 'b']));
console.log(web instanceof ReadableStream);          // true

// Gom cả stream
import { text } from 'node:stream/consumers';
console.log(await text(Readable.from(['x', 'y'])));  // xy
```

Adapter giữ backpressure và chuyển lỗi qua hai phía. `pipeline` cũng nhận trực tiếp Web Stream ở các phiên bản Node hiện tại. Các function của `stream/consumers` (`text`, `json`, `buffer`) gom **toàn bộ** vào RAM, không có trần: đừng dùng cho input không giới hạn.

## 3. Nén với node:zlib

| Thuật toán | Hàm stream | Dùng cho |
|---|---|---|
| gzip | `createGzip` | Tương thích rộng nhất |
| deflate | `createDeflate` | Bên trong ZIP, PNG |
| brotli | `createBrotliCompress` | HTTP, file tĩnh nén sẵn |
| zstd | `createZstdCompress` | Nhanh, tỉ lệ tốt, **experimental** trong Node |

Nén không mất dữ liệu kiểu này dựa trên hai ý: thay đoạn lặp bằng tham chiếu "lùi lại N byte, copy M byte" (LZ77), rồi mã hoá ký hiệu hay gặp bằng ít bit hơn (Huffman). Dữ liệu ngẫu nhiên hoặc đã nén không còn đoạn lặp nên không nhỏ thêm. gzip là deflate cộng header và trailer (checksum CRC32, kích thước gốc).

```js
// zlib.mjs
import { gzipSync, gunzipSync, brotliCompressSync, zstdCompressSync, zstdDecompressSync } from 'node:zlib';

const input = Buffer.from('hello world '.repeat(1000));
console.log(input.length);                                        // 12000
console.log(gunzipSync(gzipSync(input)).equals(input));           // true
console.log(brotliCompressSync(input).length < 100);              // true
console.log(zstdDecompressSync(zstdCompressSync(input)).equals(input)); // true
```

Bản `*Sync` chặn event loop, bản async và bản stream chạy trên thread pool (tranh chỗ với `fs`, xem [thread pool](02-event-loop.md#5-thread-pool)).

### Compressor giữ dữ liệu lại

Compressor gom input để tìm đoạn lặp tốt hơn, nên `write` xong chưa chắc có byte ra:

```js
// flush.mjs
import { createGzip } from 'node:zlib';
const g = createGzip();
let n = 0;
g.on('data', (c) => { n += c.length; });

g.write(Buffer.from('hello world '.repeat(1000)));
await new Promise((r) => setTimeout(r, 30));
console.log('sau write, chưa end:', n);   // 10  (mới có header)
g.flush();
await new Promise((r) => setTimeout(r, 30));
console.log('sau flush:', n);             // 70
g.end();
await new Promise((r) => g.on('end', r));
console.log('tổng:', n);                  // 80
```

Đây là nguyên nhân quen thuộc của "Server-Sent Events không tới client khi bật compression": phải `flush()` sau mỗi message (đổi lại tỉ lệ nén kém hơn) hoặc không nén route đó.

### Giải nén dữ liệu không tin cậy

Tỉ lệ nén có thể rất cực đoan: 100 MB toàn byte 0 gzip còn khoảng 100 KB. Request nhỏ có thể làm server cạn bộ nhớ (**decompression bomb**). Các function gom một lần có `maxOutputLength`:

```js
import { gzipSync, gunzipSync } from 'node:zlib';
const bomb = gzipSync(Buffer.alloc(100 * 1024 * 1024));
try { gunzipSync(bomb, { maxOutputLength: 10 * 1024 * 1024 }); }
catch (e) { console.log(e.code); }        // ERR_BUFFER_TOO_LARGE
```

Tuỳ chọn này chỉ áp dụng cho các function kiểu đó; giải nén theo stream thì tự đếm byte ra bằng một Transform và huỷ khi vượt trần.

## 4. Chọn mức nén

`level` của gzip/deflate từ `0` đến `9`: level cao tìm đoạn lặp kỹ hơn, tốn CPU hơn; giải nén gần như không đổi theo level. Số đo trên một máy (i7-1260P, Node 26.15, 8,6 MB JSON lines, lấy lần nhanh nhất trong 3):

| Level | Kích thước | Thời gian | Nhận xét |
|---|---|---|---|
| 0 (store) | 8,60 MB | 9 ms | Không nén |
| 1 | 1,42 MB | 25 ms | Đã được gần hết lợi ích |
| 6 (mặc định) | 1,27 MB | 90 ms | Cân bằng |
| 9 | 1,24 MB | 698 ms | Chậm gấp nhiều lần để nhỏ hơn khoảng 2% |

Cùng dữ liệu: brotli quality 4 cho 0,74 MB trong 99 ms, zstd mặc định cho 1,01 MB trong 32 ms. **Số của bạn sẽ khác**, hãy đo trên dữ liệu thật.

| Tình huống | Level gợi ý |
|---|---|
| Nén khi người dùng đang chờ tải | 1 đến 5 |
| Cân bằng | 6 |
| Nén một lần, tải nhiều lần, lưu trữ lâu dài | 7 đến 9 (hoặc brotli cao) |

Nén đáng khi thời gian tiết kiệm lúc truyền lớn hơn thời gian CPU: mạng chậm thì lợi, mạng nội bộ nhanh với payload nhỏ thì có khi lỗ.

> [!tip] Đừng nén lại file đã nén
> JPEG, PNG, MP4, ZIP, DOCX gần như không nhỏ thêm. Dùng `store: true` để tiết kiệm CPU.

## 5. archiver: ZIP dạng stream

Một file ZIP gồm lần lượt từng **entry** (local header + dữ liệu đã nén), rồi **central directory** ở **cuối** liệt kê tên, kích thước và vị trí mọi entry. Cấu trúc đó cho phép **ghi** theo stream: viết xong entry nào đẩy đi luôn, cuối cùng mới viết mục lục. Ngược lại, **đọc** ZIP đúng cách cần nhảy tới cuối file trước, nên đọc từ một stream mạng khó hơn nhiều.

archiver **8.0** chuyển sang ESM thuần và **đổi API**: không còn `archiver('zip', options)` mà dùng `new ZipArchive(options)` / `new TarArchive(options)`.

```bash
npm i archiver@8
```

```ts
import { ZipArchive } from 'archiver';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';

const archive = new ZipArchive({ zlib: { level: 6 } });
archive.on('warning', (err) => console.warn(err.message));

const done = pipeline(archive, createWriteStream('example.zip')); // gắn đích TRƯỚC

archive.append(createReadStream('file1.txt'), { name: 'file1.txt' });
archive.append('Hello World', { name: 'file2.txt' });
archive.append(Buffer.from('buff it'), { name: 'file3.txt' });
archive.directory('subdir/', 'new-subdir');

await archive.finalize();   // hết file cần thêm
await done;                 // đích đã ghi xong
```

`append` chỉ **xếp queue**; archiver xử lý lần lượt từng entry. `archive` là một stream, nên đích chậm thì nó chậm theo. Một chi tiết hay bị bỏ qua: tạo sẵn hàng nghìn `createReadStream` rồi `append` hết là đã mở hàng nghìn file (hay kết nối) trong khi mới dùng một.

Trong NestJS (không cần tự quản `res`):

```ts
// zip.service.ts
import { Injectable } from '@nestjs/common';
import { ZipArchive } from 'archiver';
import type { Readable } from 'node:stream';

@Injectable()
export class ZipService {
  build(files: { name: string; content: Readable | Buffer | string }[]) {
    const archive = new ZipArchive({ zlib: { level: 6 } });
    for (const f of files) archive.append(f.content, { name: f.name });
    void archive.finalize();
    return archive;
  }
}
```

```ts
// zip.controller.ts
import { Controller, Get, StreamableFile } from '@nestjs/common';
import { ZipService } from './zip.service.js';

@Controller('zip')
export class ZipController {
  constructor(private readonly zip: ZipService) {}

  @Get()
  download() {
    const data = ['Hello ', 'World.', '\nThis ', 'is', ' a ', 'test.'];
    return new StreamableFile(this.zip.build([{ name: 'file.txt', content: data.join('') }]), {
      type: 'application/zip',
      disposition: 'attachment; filename="example.zip"',
    });
  }
}
```

`StreamableFile` giữ được interceptor của Nest, khác với việc nhận `@Res()` rồi tự `pipe`. Xem [NestJS](../nestjs/01-introduction.md).

Khi trả ZIP trực tiếp ra response, status 200 và header đã gửi trước khi nén xong: lỗi ở file thứ 300 chỉ còn cách **ngắt kết nối**, client nhận file hỏng (thiếu central directory). Cần bảo đảm trọn vẹn thì tạo file ở job nền rồi mới cho tải.

## 6. JSZip: ZIP trong bộ nhớ

JSZip là thư viện JavaScript thuần, chạy cả browser lẫn Node, **đọc và sửa** được ZIP.

```ts
import JSZip from 'jszip';

const zip = new JSZip();
zip.file('file.txt', ['Hello ', 'World.'].join(''));
zip.folder('docs')!.file('a.md', '# A');

const content = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });

const loaded = await JSZip.loadAsync(content);
console.log(await loaded.file('file.txt')!.async('string')); // Hello World.
```

Lưu ý `compression` mặc định là `STORE` (không nén), phải ghi `DEFLATE` như trên.

| Kiểu xuất | Ý nghĩa |
|---|---|
| `generateAsync({ type: 'nodebuffer' })` | Cả file ZIP thành một Buffer trong RAM |
| `generateNodeStream({ streamFiles: true })` | Xuất theo stream, nhưng cấu trúc và nguồn vẫn do JSZip giữ |

`zip.file(name, readableStream)` được chấp nhận, nhưng khi `generateAsync` thì **toàn bộ** dữ liệu vẫn vào RAM. Thư mục nhiều file lớn thì đừng dùng JSZip. Nén bằng JSZip còn chạy bằng JavaScript trên main thread, khác zlib chạy trên thread pool.

## 7. So sánh các lựa chọn

| Tiêu chí | archiver | JSZip | yazl | `node:zlib` ZIP |
|---|---|---|---|---|
| Môi trường | Node | Browser và Node | Node | Node 26.8+ |
| Stream | Tốt | Hạn chế | Tốt | Có |
| Đọc ZIP | Không | Có | Không (dùng `yauzl`) | Có |
| Định dạng | ZIP, TAR | ZIP | ZIP | ZIP |
| Độ chín | Ổn định | Ổn định | Ổn định, tối giản | **Experimental** |
| Chọn khi | Server, file lớn, nhiều nguồn | Client, file nhỏ, cần sửa ZIP | Cần thư viện rất gọn | Thử nghiệm, công cụ nội bộ |

| | Buffer | Stream |
|---|---|---|
| Dữ liệu | Nằm hết trong bộ nhớ | Từng phần |
| Bộ nhớ | Tăng theo kích thước | Gần như không đổi |
| Hợp | File nhỏ | File lớn, qua mạng |

## 8. ZIP API có sẵn của Node

> [!warning] Stability 1.0 (early development), thêm ở Node 26.8
> Dùng lần đầu sẽ in cảnh báo experimental. API có thể đổi ở bản minor.

```js
// native-zip.mjs
import { ZipEntry, ZipBuffer, createZipArchive } from 'node:zlib';
import { buffer } from 'node:stream/consumers';

const entries = [await ZipEntry.create('hello.txt', Buffer.from('xin chào'))];
const bytes = await buffer(createZipArchive(entries));   // createZipArchive trả Readable

const zip = new ZipBuffer(bytes);
console.log([...zip.keys()]);                                    // [ 'hello.txt' ]
console.log((await zip.get('hello.txt').content()).toString());  // xin chào
```

Ngoài ra có `zipFiles([[đường dẫn, tên trong ZIP]])` để nén file từ đĩa theo stream, và `ZipFile.open()` để đọc ngẫu nhiên từng entry.

## 9. Upload và download với object storage

Ví dụ với **AWS SDK v3** (dùng được cho S3 và các dịch vụ tương thích S3 như IBM COS, MinIO qua `endpoint`).

```ts
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { ZipArchive } from 'archiver';
import type { Readable } from 'node:stream';

const s3 = new S3Client({ region: 'ap-southeast-1' });
const Bucket = 'demo-bucket';

// Upload stream (không biết trước kích thước): multipart upload
export const upload = (Key: string, Body: Readable, ContentType: string) =>
  new Upload({ client: s3, params: { Bucket, Key, Body, ContentType } }).done();

// Download: Body là Readable
export async function download(Key: string) {
  const { Body } = await s3.send(new GetObjectCommand({ Bucket, Key }));
  return Body as Readable;
}

// Gom nhiều object thành một ZIP, không giữ file nào trọn trong RAM
export async function zipObjects(keys: string[]) {
  const archive = new ZipArchive({ zlib: { level: 1 } });
  void (async () => {
    try {
      for (const key of keys) {
        const body = await download(key);
        archive.append(body, { name: key });
        await new Promise((resolve, reject) => body.once('end', resolve).once('error', reject));
      }
      await archive.finalize();
    } catch (err) {
      archive.destroy(err as Error);
    }
  })();
  return archive;
}
```

`Upload` cắt stream thành các part và gửi nhiều part song song, nên bộ nhớ xấp xỉ kích thước part nhân số part đang gửi, không phải cả file.

Trong `zipObjects`, tải lần lượt giúp không mở hàng trăm kết nối cùng lúc rồi để chúng chờ tới timeout. Function trả `archive` ngay, vòng lặp chạy nền; `body` chỉ chảy khi nơi gọi đọc `archive`, nên nơi gọi phải `pipeline` nó và khi client ngắt thì cần dừng vòng lặp và destroy `body` đang mở (ví dụ trên chưa làm phần này).

```ts
// NestJS: upload từ multipart form-data (multer giữ file trong RAM theo memoryStorage)
@Post('upload')
@UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
async uploadFile(@UploadedFile() file: Express.Multer.File) {
  return upload(`${randomUUID()}`, Readable.from(file.buffer), file.mimetype);
}
```

File lớn thì đừng cho đi qua server: cấp **presigned URL** để client upload thẳng lên storage, hoặc đọc `req` theo stream bằng `busboy`.

> [!note] SDK cũ
> Code dùng `ibm-cos-sdk` hoặc `aws-sdk` v2 (`upload().promise()`, `getObject().createReadStream()`) theo giao diện AWS SDK v2. `aws-sdk` v2 đã hết hỗ trợ, code mới nên dùng v3 như trên.

## 10. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Không xử lý `error` của stream | `pipeline` hoặc `StreamableFile` |
| `await finalize()` khi chưa gắn đích | Gắn đích trước, nếu không buffer đầy và `finalize` chờ mãi |
| `generateAsync` mà quên `await` | Luôn `await` |
| Thiếu `Content-Type`, `Content-Disposition` | Đặt đủ, encode tên file Unicode (`filename*=UTF-8''...`) |
| Không giới hạn số file, tổng dung lượng | Đặt ngưỡng, việc lớn đưa vào job nền |
| Giải nén ZIP của người dùng không kiểm tra | Chặn **zip slip** (tên chứa `../`, xem [path traversal](06-fs-path.md#6-chống-path-traversal)) và **zip bomb** (giới hạn dung lượng giải nén thực tế, số entry, không tin kích thước ghi trong header) |

## 11. Câu hỏi phỏng vấn

> [!question]- Cần trả cho user file ZIP gồm 500 ảnh từ S3, làm thế nào?
> Stream từng object vào archiver rồi thẳng ra response với `store` hoặc level thấp. Nếu lâu thì tạo ở job nền, lưu lên storage và gửi presigned URL.

> [!question]- Khi nào dùng Web Streams thay Node stream?
> Khi code phải chạy trên nhiều runtime hoặc làm việc với `fetch`. API của Node (`fs`, `http`) vẫn dùng Node stream.

> [!question]- Level nén cao có luôn tốt?
> Không: CPU tăng mạnh, dung lượng giảm rất ít. Nén lúc phục vụ request nên dùng level thấp.

## Tham khảo

- [Node.js: Web Streams](https://nodejs.org/api/webstreams.html)
- [Node.js: Zlib](https://nodejs.org/api/zlib.html)
- [archiver](https://www.archiverjs.com/)
- [JSZip](https://stuk.github.io/jszip/)
- [NestJS: Streaming files](https://docs.nestjs.com/techniques/streaming-files)
- [AWS SDK for JavaScript v3: S3](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_s3_code_examples.html)

---

- Trước đó: [Streams và backpressure](09-streams.md)
- Tiếp theo: [HTTP và fetch](11-http-fetch.md)
