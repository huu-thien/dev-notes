---
title: "NestJS: file upload, streaming và SSE"
status: done
---

# File upload, streaming và SSE

> [!summary] Tóm tắt 30 giây
> - Express: upload qua `FileInterceptor` (Multer). Multer **không giới hạn kích thước mặc định**.
> - Không tin `filename` và `mimetype` từ client.
> - Trả file lớn bằng `StreamableFile`; đẩy sự kiện một chiều bằng `@Sse()`.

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
  @UseInterceptors(FilesInterceptor('photos', 10))
  photos(@UploadedFiles() files: Express.Multer.File[]) {}

  @Post('kyc')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'front', maxCount: 1 }, { name: 'back', maxCount: 1 }]))
  kyc(@UploadedFiles() files: { front?: Express.Multer.File[]; back?: Express.Multer.File[] }) {}
}
```

Không cấu hình `dest`/`storage` thì file nằm **toàn bộ trong RAM** (`file.buffer`).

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

- `FileTypeValidator` mặc định kiểm tra **magic number** ở đầu file, không chỉ header client gửi. Nó chỉ nhìn phần đầu file.
- `ParseFilePipe` chạy **sau** khi Multer đã nhận xong, nên vẫn phải đặt `limits.fileSize`.
- `file.originalname` do client đặt: không dùng làm đường dẫn (path traversal). Sinh tên mới bằng `randomUUID()`.

## 3. Stream thẳng xuống đĩa hoặc object storage

Nguyên tắc: nối bằng `pipeline()` để có backpressure và dọn dẹp khi lỗi. Đếm byte và kiểm tra magic number ngay trên đường đi (chạy được):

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
      if (head.length < PNG.length) {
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
    await rm(path, { force: true });
    return (e as Error).message;
  }
}

console.log(await save('a.png', [PNG, Buffer.alloc(100)]));  // ok
console.log(await save('b.png', [Buffer.from('<?php ...')])); // không phải PNG
console.log(await save('c.png', [PNG, Buffer.alloc(5000)]));  // file quá lớn
console.log(await readdir(dir)); // [ 'a.png' ]
await rm(dir, { recursive: true });
```

File lớn (video, backup): để client upload **thẳng** lên object storage bằng **presigned URL**; server chỉ cấp URL và ghi metadata.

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

## 4. Fastify

Fastify không dùng Multer:

- Cài `@fastify/multipart` (NestJS 12 chỉ hỗ trợ major 10).
- Import interceptor từ `@nestjs/platform-fastify/multipart`, kiểu file là `UploadedMultipartFile`.
- Giới hạn mặc định theo `bodyLimit` của Fastify (1 MiB), vượt trả `413`.
- `FileStreamInterceptor()` stream một file mà không buffer; các field text phải đứng **trước** file trong form.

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

- Mặc định `Content-Type: application/octet-stream`.
- Hoạt động với cả Express và Fastify, interceptor vẫn chạy. Serializer bỏ qua `StreamableFile`.
- Không `readFile` cả file rồi trả: tốn RAM theo kích thước × số request.
- Đường dẫn từ tham số người dùng phải được kiểm tra nằm trong thư mục cho phép.

Sinh dữ liệu theo dòng:

```ts
@Get('export')
export() {
  async function* rows(repo: UserRepository) {
    yield 'id,email\n';
    for await (const u of repo.iterate()) yield `${u.id},${u.email}\n`;
  }
  return new StreamableFile(Readable.from(rows(this.repo)), { type: 'text/csv' });
}
```

## 6. Server-Sent Events

Một chiều server → client trên HTTP thường; trình duyệt tự reconnect.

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

- Handler phải trả `Observable` hoặc `Promise<Observable>`.
- Setup async: kiểm tra `@SseSignal() signal` vì client có thể ngắt trong lúc đang chờ.
- Client quá chậm (hơn khoảng 4 triệu ký tự đang chờ) bị ngắt; chỉnh bằng `maxPendingDataLength`.
- Nhiều instance: cần pub/sub (Redis) để sự kiện tới đúng kết nối.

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

> [!question]- SSE khác WebSocket?
> SSE một chiều, là HTTP thường, tự reconnect, chỉ gửi text. WebSocket hai chiều, gửi được binary.

## Tham khảo

- [File upload](https://docs.nestjs.com/http/file-upload)
- [Server-Sent Events](https://docs.nestjs.com/http/server-sent-events)
- [Node.js stream](https://nodejs.org/api/stream.html)

---

Bài trước: [Queue, scheduling, event](./12-queues-scheduling-events.md) · Bài tiếp: [Auth và security](./14-auth-and-security.md)
