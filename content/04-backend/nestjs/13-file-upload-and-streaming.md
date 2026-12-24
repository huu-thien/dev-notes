---
title: "NestJS: file upload, streaming và SSE"
status: done
---

# File upload, streaming và SSE

> [!summary] Tóm tắt
> - Express: upload qua `FileInterceptor` (Multer). Kích thước file **không bị giới hạn mặc định**.
> - Không tin `filename` và `mimetype` từ client.
> - Stream với `pipeline()` để có **backpressure**; trả file lớn bằng `StreamableFile`; đẩy sự kiện một chiều bằng `@Sse()`.

## Mục lục

- [1. Upload](#1-upload)
- [2. Validate file](#2-validate-file)
- [3. Stream thẳng xuống đĩa hoặc object storage](#3-stream-thẳng-xuống-đĩa-hoặc-object-storage)
- [4. Fastify](#4-fastify)
- [5. Tải xuống với StreamableFile](#5-tải-xuống-với-streamablefile)
- [6. Server-Sent Events](#6-server-sent-events)
- [7. Lỗi thường gặp và câu hỏi phỏng vấn](#7-lỗi-thường-gặp-và-câu-hỏi-phỏng-vấn)

## 1. Upload

```bash
npm i -D @types/multer
```

```ts
import { FileInterceptor, FilesInterceptor, FileFieldsInterceptor } from '@nestjs/platform-express';

@Controller('files')
export class FilesController {
  @Post('avatar')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024, files: 1 } }))
  avatar(@UploadedFile() file: Express.Multer.File) {
    return { name: file.originalname, size: file.size };
  }

  @Post('photos')
  @UseInterceptors(FilesInterceptor('photos', 10, { limits: { fileSize: 2 * 1024 * 1024 } }))
  photos(@UploadedFiles() files: Express.Multer.File[]) {}

  @Post('kyc')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'front', maxCount: 1 }, { name: 'back', maxCount: 1 }]))
  kyc(@UploadedFiles() files: { front?: Express.Multer.File[]; back?: Express.Multer.File[] }) {}
}
```

### Điều gì xảy ra với request

Body `multipart/form-data` là một stream byte, trong đó các phần (field, file) ngăn nhau bằng chuỗi boundary. Express không đọc loại body này; `FileInterceptor` chạy Multer, Multer dùng `busboy` tách stream thành từng phần khi byte đang đến, rồi giao mỗi file cho **storage engine**. Chỉ khi cả body đã xử lý xong, pipe và handler mới chạy. Guard chạy trước interceptor, nên request không đăng nhập bị từ chối trước khi nhận file.

| Cấu hình | File nằm ở đâu | Đánh đổi |
|---|---|---|
| Không đặt `dest`/`storage` | **RAM** (`file.buffer`) | Đơn giản; lúc ghép các chunk tốn khoảng gấp đôi kích thước file |
| `dest` hoặc `diskStorage` | Đĩa (`file.path`) | RAM gần như không đổi; phải dọn file và chia sẻ giữa các instance |

Ước lượng rủi ro của memory storage: 100 request đồng thời, mỗi file 20 MB là khoảng 2 GB chỉ để giữ nội dung. `limits.fileSize` chặn **ngay trong lúc nhận**: vượt ngưỡng thì Nest trả `413` và Multer dọn file đã lưu. Đặt thêm giới hạn ở reverse proxy (`client_max_body_size` của nginx) để body quá lớn không tới được Node.

## 2. Validate file

```ts
@UploadedFile(
  new ParseFilePipe({
    validators: [
      new MaxFileSizeValidator({ maxSize: 2 * 1024 * 1024 }),
      new FileTypeValidator({ fileType: /^image\/(png|jpeg)$/ }),
    ],
    errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
  }),
)
file: Express.Multer.File
```

- `FileTypeValidator` mặc định đoán kiểu từ **magic number** (vài byte đầu đặc trưng của mỗi định dạng), không tin header client gửi.
- Nó cần `file.buffer`. Với disk storage không có buffer, validation **thất bại** (trừ khi bật `fallbackToMimetype`, tức là quay lại tin client). Disk storage thì tự đọc vài byte đầu của `file.path` để kiểm tra.
- File không có magic number (CSV, text) không đoán được kiểu; phải validate bằng cách parse nội dung.
- `MaxFileSizeValidator` yêu cầu `size < maxSize` (đúng bằng cũng bị từ chối).
- `ParseFilePipe` chạy **sau** khi Multer đã nhận xong, nên vẫn phải đặt `limits.fileSize`. Pipe từ chối thì Nest xoá file Multer đã lưu cho request đó.
- Magic number chỉ chứng minh phần đầu: một file có thể vừa là ảnh hợp lệ vừa chứa HTML. Khi phục vụ lại, gửi `X-Content-Type-Options: nosniff` và `Content-Disposition` phù hợp; ảnh quan trọng thì encode lại.
- `file.originalname` do client đặt: không dùng làm đường dẫn (path traversal). Sinh tên mới bằng `randomUUID()`.

## 3. Stream thẳng xuống đĩa hoặc object storage

### Backpressure là gì

Nguồn (mạng nội bộ) thường nhanh hơn đích (đĩa, object storage, client 3G). Nếu cứ đọc mà không chờ, phần chưa ghi được dồn lại trong RAM. Node giải quyết bằng tín hiệu ngược: `writable.write()` trả `false` khi buffer đạt `highWaterMark`, người ghi phải dừng tới khi có event `drain`. `highWaterMark` là ngưỡng cảnh báo, không phải giới hạn cứng: ai bỏ qua `false` thì buffer vẫn tăng.

`pipeline()` làm việc này tự động qua mọi stage, đồng thời khi một stage lỗi thì destroy tất cả (đóng file, ngắt kết nối). `a.pipe(b)` có backpressure nhưng không chuyển lỗi và không dọn dẹp. Kiểm chứng (chạy được):

```ts
import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

let produced = 0, consumed = 0, maxGap = 0;
const source = new Readable({
  highWaterMark: 64 * 1024,
  read() {
    if (produced === 100) return this.push(null);
    produced++;
    this.push(Buffer.alloc(64 * 1024));
  },
});
const slow = new Writable({
  highWaterMark: 64 * 1024,
  write(_chunk, _enc, done) {
    maxGap = Math.max(maxGap, produced - consumed);
    setTimeout(() => { consumed++; done(); }, 2);
  },
});

await pipeline(source, slow);
console.log(consumed, maxGap); // 100 2  → nguồn chỉ đi trước đích 2 chunk
```

Cũng vì backpressure mà upload chậm xuống đích sẽ làm chậm việc đọc socket, và TCP báo client gửi chậm lại.

### Kiểm tra ngay trên đường đi

Đếm byte và kiểm tra magic number trong một `Transform`, không cần đợi nhận hết (chạy được):

```ts
import { createWriteStream } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function guard(maxBytes: number) {
  let size = 0;
  let head = Buffer.alloc(0);
  return new Transform({
    transform(chunk: Buffer, _enc, done) {
      size += chunk.length;
      if (size > maxBytes) return done(new Error('file quá lớn'));
      if (head.length < PNG.length) {       // magic number có thể bị cắt giữa hai chunk
        head = Buffer.concat([head, chunk]).subarray(0, PNG.length);
        if (head.length === PNG.length && !head.equals(PNG)) return done(new Error('không phải PNG'));
      }
      done(null, chunk);
    },
    flush(done) {
      done(head.length < PNG.length ? new Error('không phải PNG') : null);
    },
  });
}

const dir = await mkdtemp(join(tmpdir(), 'up-'));
async function save(name: string, chunks: Buffer[]) {
  const path = join(dir, name);
  try {
    await pipeline(Readable.from(chunks), guard(1024), createWriteStream(path));
    return 'ok';
  } catch (e) {
    await rm(path, { force: true });        // pipeline đóng stream, không xoá file dở
    return (e as Error).message;
  }
}

console.log(await save('a.png', [PNG, Buffer.alloc(100)]));  // ok
console.log(await save('b.png', [Buffer.from('<?php ...')])); // không phải PNG
console.log(await save('c.png', [PNG, Buffer.alloc(5000)]));  // file quá lớn
console.log(await readdir(dir)); // [ 'a.png' ]
await rm(dir, { recursive: true });
```

### File rất lớn: presigned URL

Với video, backup: để client upload **thẳng** lên object storage bằng **presigned URL** (URL đã ký, có hạn, chỉ cho một thao tác trên một key); server không chuyển tiếp byte nào.

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant S as Object storage
    C->>A: xin URL upload (tên, kích thước, loại)
    A->>C: presigned URL có hạn
    C->>S: PUT file
    C->>A: báo đã xong
    A->>S: kiểm tra object
```

Đổi lại, server không thấy nội dung. Kích thước và loại client khai chỉ là lời khai, nên bước cuối phải đọc metadata thật của object (và vài byte đầu nếu cần), giữ file ở trạng thái `pending` cho tới khi đạt, và có lifecycle rule xoá object bỏ dở.

## 4. Fastify

Fastify không dùng Multer:

- Cài `@fastify/multipart` (NestJS 12 chỉ hỗ trợ major 10).
- Import interceptor từ `@nestjs/platform-fastify/multipart`, kiểu file là `UploadedMultipartFile`.
- Giới hạn mặc định theo `bodyLimit` của Fastify (1 MiB), vượt trả `413`.
- `FileStreamInterceptor()` stream một file mà không buffer; các field text phải đứng **trước** file trong form, vì server đọc body theo thứ tự byte.

## 5. Tải xuống với StreamableFile

```ts
@Get('report')
report(): StreamableFile {
  const stream = createReadStream(join(process.cwd(), 'reports', 'latest.csv'));
  return new StreamableFile(stream, {
    type: 'text/csv; charset=utf-8',
    disposition: 'attachment; filename="report.csv"',
  });
}
```

`StreamableFile` là object bọc stream (hoặc buffer) để Nest biết phải pipe ra response thay vì serialize thành JSON. Vì handler vẫn **return**, interceptor chạy bình thường; gọi `stream.pipe(res)` qua `@Res()` thì mất điều đó.

- Mặc định `Content-Type: application/octet-stream`. Không biết kích thước thì response được gửi theo chunked encoding; truyền `length` nếu biết để client hiện được tiến độ.
- Hoạt động với cả Express và Fastify. Serializer bỏ qua `StreamableFile`.
- Không `readFile` cả file rồi trả: tốn RAM theo kích thước × số request.
- Đường dẫn từ tham số người dùng phải được kiểm tra nằm trong thư mục cho phép.

Sinh dữ liệu theo dòng:

```ts
@Get('export')
export() {
  async function* rows(repo: UserRepository) {
    yield 'id,email\n';
    for await (const u of repo.iterate()) yield `${u.id},${u.email}\n`; // email chứa dấu phẩy cần quote
  }
  return new StreamableFile(Readable.from(rows(this.repo)), { type: 'text/csv' });
}
```

Generator chỉ chạy tiếp khi response còn nhận được, nên cursor DB đi theo tốc độ client. Mặt trái: client chậm giữ connection DB lâu. Lỗi giữa chừng xảy ra khi status `200` đã gửi, nên không đổi được thành `500`; kết nối bị cắt và client phải coi file là hỏng. Từ `@nestjs/core` 12.4, handler còn có thể trả thẳng async generator, `ReadableStream` hoặc web `Response`.

## 6. Server-Sent Events

Một chiều server → client trên một response HTTP không đóng (`text/event-stream`); mỗi event là vài dòng `id:`, `event:`, `data:` kết thúc bằng dòng trống. Trình duyệt tự reconnect.

```ts
@Sse('notifications')
notifications(): Observable<MessageEvent> {
  return interval(1000).pipe(
    map((i) => ({ data: { seq: i }, id: String(i), type: 'tick' })),
    finalize(() => console.log('client ngắt')),
  );
}
```

```js
const es = new EventSource('/notifications');
es.addEventListener('tick', (e) => console.log(JSON.parse(e.data)));
```

- Handler phải trả `Observable` hoặc `Promise<Observable>`. Client ngắt thì Nest unsubscribe, `finalize` chạy.
- Setup async: kiểm tra `@SseSignal() signal` vì client có thể ngắt trong lúc đang chờ; khi đó `Observable` không bao giờ được subscribe và tài nguyên vừa mở sẽ rò.
- `Observable` không tạm dừng được, nên không có backpressure thật: event chờ trong RAM. Quá khoảng 4 triệu ký tự đang chờ thì Nest ngắt kết nối; chỉnh bằng `maxPendingDataLength`.
- Khi reconnect, trình duyệt gửi `Last-Event-ID`. Server không tự gửi bù: muốn không mất event phải đọc header này và phát lại từ nơi lưu trữ.
- Nhiều instance: cần pub/sub (Redis) để sự kiện tới đúng kết nối.
- Proxy có thể buffer response hoặc cắt kết nối idle: tắt buffering cho route này và gửi `comment` định kỳ làm keep-alive.
- Kết nối SSE mở khiến `app.close()` chờ mãi; xem [graceful shutdown](./18-performance-and-deployment.md#7-checklist-production).

## 7. Lỗi thường gặp và câu hỏi phỏng vấn

| ❌ | ✅ |
|---|---|
| Không đặt `limits.fileSize` | Giới hạn ở Multer và ở reverse proxy |
| Lưu theo `originalname` | Tên sinh mới |
| Tin `mimetype` | Kiểm tra magic number |
| `a.pipe(b)` không xử lý lỗi | `pipeline()` |
| Lưu file trên đĩa container | Object storage: đĩa container mất khi redeploy |

> [!question]- Upload file trong NestJS?
> Express: `FileInterceptor` + `@UploadedFile()`, validate bằng `ParseFilePipe`; file lớn thì stream hoặc presigned URL.

> [!question]- Vì sao stream thay vì buffer?
> Bộ nhớ không tăng theo kích thước file, gửi được byte đầu sớm, có backpressure.

> [!question]- Backpressure hoạt động thế nào?
> `write()` trả `false` khi buffer đạt `highWaterMark`, nguồn dừng tới khi có `drain`. `pipeline()` làm việc này và dọn dẹp khi lỗi.

> [!question]- SSE khác WebSocket?
> SSE một chiều, là HTTP thường, tự reconnect, chỉ gửi text. WebSocket hai chiều, gửi được binary.

## Tham khảo

- [File upload](https://docs.nestjs.com/http/file-upload)
- [Server-Sent Events](https://docs.nestjs.com/http/server-sent-events) · [Streaming responses](https://docs.nestjs.com/http/streaming-responses)
- [Node.js stream](https://nodejs.org/api/stream.html)

---

Bài trước: [Queue, scheduling, event](./12-queues-scheduling-events.md) · Bài tiếp: [Auth và security](./14-auth-and-security.md)
