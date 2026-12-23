---
title: "Buffer và dữ liệu nhị phân"
status: done
---

# Buffer và dữ liệu nhị phân

> [!summary] Tóm tắt 30 giây
> - `Buffer` là dãy byte kích thước cố định, lớp con của **`Uint8Array`**.
> - Tạo bằng `Buffer.from`, `Buffer.alloc`. Cẩn thận `allocUnsafe`: chứa dữ liệu cũ.
> - `subarray` **không copy**, sửa lát cắt là sửa bản gốc.
> - Một ký tự UTF-8 dài 1 đến 4 byte: `str.length` khác `Buffer.byteLength(str)`.

## Mục lục

- [1. Bit, byte, encoding](#1-bit-byte-encoding)
- [2. Tạo Buffer](#2-tạo-buffer)
- [3. Đọc, ghi, chuyển đổi](#3-đọc-ghi-chuyển-đổi)
- [4. So sánh, cắt, copy, nối](#4-so-sánh-cắt-copy-nối)
- [5. Số nhiều byte và endianness](#5-số-nhiều-byte-và-endianness)
- [6. Ký tự bị cắt giữa chunk](#6-ký-tự-bị-cắt-giữa-chunk)
- [7. Bộ nhớ của Buffer](#7-bộ-nhớ-của-buffer)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Bit, byte, encoding

Máy tính lưu mọi thứ dưới dạng nhị phân:

- **Bit** là đơn vị nhỏ nhất, 0 hoặc 1 (ứng với trạng thái tắt / bật của mạch điện).
- **Byte** là 8 bit, giá trị 0 đến 255. Ví dụ `10101010` = 170 = `0xAA`.
- **Encoding** là quy tắc đổi giữa chuỗi và byte.

| Encoding | Dùng cho |
|---|---|
| `utf8` (mặc định) | Văn bản |
| `utf16le` | Văn bản kiểu Windows |
| `latin1` | 1 ký tự = 1 byte |
| `ascii` | Chỉ 7 bit |
| `base64`, `base64url` | Đưa nhị phân vào text, URL, JWT |
| `hex` | Debug, hash |

Base64 **không phải mã hoá bảo mật**, và làm dữ liệu to thêm khoảng 33%.

## 2. Tạo Buffer

```js
// create.mjs
console.log(Buffer.from('Hello, World!', 'utf8').length); // 13
console.log(Buffer.from([72, 105]).toString());           // Hi
console.log(Buffer.alloc(4));                             // <Buffer 00 00 00 00>
console.log(Buffer.alloc(4, 'ab').toString());            // abab
console.log(Buffer.allocUnsafe(10).length);               // 10 (nội dung không xác định)
console.log(Buffer.from([256, 257, -1]));                 // <Buffer 00 01 ff>  (cắt còn 8 bit)
console.log(Buffer.from('x') instanceof Uint8Array);      // true
```

| Cách | Điền 0 | Tốc độ | Khi nào |
|---|---|---|---|
| `alloc(n)` | Có | Chậm hơn chút | Mặc định |
| `allocUnsafe(n)` | **Không** | Nhanh | Chỉ khi ghi đè **toàn bộ** ngay sau đó |
| `from(...)` | Từ dữ liệu | | Chuyển đổi |

> [!warning]
> `new Buffer()` đã deprecated. Gửi một `allocUnsafe` chưa ghi hết cho client có thể làm lộ dữ liệu cũ trong bộ nhớ process.

## 3. Đọc, ghi, chuyển đổi

```js
// convert.mjs
const buf = Buffer.alloc(256);
const len = buf.write('Hello, World!', 'utf8');
console.log('Số byte đã ghi:', len);            // Số byte đã ghi: 13
console.log(buf.toString('utf8', 0, len));      // Hello, World!

const a = Buffer.from('Hello, World!');
console.log(a.toString('hex'));                 // 48656c6c6f2c20576f726c6421
console.log(a.toString('base64'));              // SGVsbG8sIFdvcmxkIQ==
console.log(Buffer.from('SGVsbG8=', 'base64').toString()); // Hello
console.log(a[0], String.fromCharCode(a[0]));   // 72 H
console.log(a.indexOf('World'), a.includes('xyz')); // 7 false
console.log(a.toJSON().type);                   // Buffer

console.log('Đ'.length, Buffer.byteLength('Đ'));   // 1 2
console.log('😀'.length, Buffer.byteLength('😀')); // 2 4

// Uint8Array chuẩn cũng có base64 và hex (Node 26)
console.log(new Uint8Array([72, 105]).toBase64()); // SGk=
console.log(Uint8Array.fromHex('4869'));           // Uint8Array(2) [ 72, 105 ]
```

Buffer giải mã hex hoặc base64 **sai** không ném lỗi mà cắt hoặc bỏ ký tự lạ: validate input trước.

## 4. So sánh, cắt, copy, nối

```js
// ops.mjs
const b = Buffer.from('ABC');
const c = Buffer.from('ABD');
console.log(b.compare(c));                    // -1  (b đứng trước c)
console.log(b.equals(Buffer.from('ABC')));    // true
console.log(b === Buffer.from('ABC'));        // false (khác object)

const d = Buffer.from('Hello, World!');
const view = d.subarray(0, 5);                // KHÔNG copy
console.log(view.toString());                 // Hello
view[0] = 0x4a;                               // 'J'
console.log(d.toString());                    // Jello, World!  ← bản gốc bị sửa

const dst = Buffer.alloc(5);
d.copy(dst, 0, 0, 5);                         // copy(đích, vị trí đích, từ, đến)
console.log(dst.toString());                  // Jello
const clone = Buffer.from(d);                 // bản sao độc lập
console.log(clone.equals(d) && clone !== d);  // true

console.log(Buffer.concat([Buffer.from('a'), Buffer.from('b')]).toString()); // ab
```

> [!warning] `buf.slice()` đã deprecated
> `Buffer.prototype.slice` trả **view**, trái với `Uint8Array.prototype.slice` (trả bản sao). Dùng `subarray` cho view, `Buffer.from(x)` cho bản sao.

So sánh **secret** (token, chữ ký HMAC) bằng hàm thời gian cố định:

```js
// safe-compare.mjs
import { createHmac, timingSafeEqual } from 'node:crypto';

const sign = (body) => createHmac('sha256', 'demo-secret').update(body).digest();
function verify(body, signature) {
  const expected = sign(body);
  return expected.length === signature.length && timingSafeEqual(expected, signature);
}
console.log(verify('a', sign('a')), verify('b', sign('a'))); // true false
```

## 5. Số nhiều byte và endianness

Giao thức nhị phân lưu số trên nhiều byte, theo **big-endian** (byte lớn trước, chuẩn network) hoặc **little-endian** (x86).

```js
// endian.mjs
const b = Buffer.alloc(4);
b.writeUInt32BE(1);  console.log(b);               // <Buffer 00 00 00 01>
b.writeUInt32LE(1);  console.log(b);               // <Buffer 01 00 00 00>

// Khung tin: [4 byte độ dài][payload]
const payload = Buffer.from(JSON.stringify({ ok: true }));
const header = Buffer.alloc(4);
header.writeUInt32BE(payload.length);
const frame = Buffer.concat([header, payload]);
const size = frame.readUInt32BE(0);
console.log(size, JSON.parse(frame.subarray(4, 4 + size).toString())); // 11 { ok: true }
```

Dùng `DataView` hoặc TypedArray trên `buf.buffer` thì nhớ tính `buf.byteOffset`.

## 6. Ký tự bị cắt giữa chunk

```js
// split.mjs
import { StringDecoder } from 'node:string_decoder';

const bytes = Buffer.from('Việt');                  // 6 byte, 'ệ' chiếm 3 byte
const part1 = bytes.subarray(0, 3);
const part2 = bytes.subarray(3);

console.log(part1.toString() + part2.toString() === 'Việt'); // false  ← ký tự hỏng

const decoder = new StringDecoder('utf8');
console.log(decoder.write(part1) + decoder.write(part2) + decoder.end()); // Việt

const web = new TextDecoder();
console.log(web.decode(part1, { stream: true }) + web.decode(part2));     // Việt
```

Với stream, `readable.setEncoding('utf8')` xử lý sẵn việc này.

## 7. Bộ nhớ của Buffer

- Dữ liệu Buffer nằm **ngoài V8 heap**, tính trong `external` / `arrayBuffers` của `process.memoryUsage()`, không bị giới hạn bởi `--max-old-space-size`.
- Buffer nhỏ (dưới nửa `Buffer.poolSize`) tạo bằng `allocUnsafe` hoặc `from` được cắt từ **pool** dùng chung. `poolSize` mặc định **64 KiB** từ Node 26.3 (trước đó 8 KiB).
- Giữ một `subarray` 10 byte là giữ **cả** vùng nhớ gốc. Muốn giữ lâu thì copy.
- Giới hạn: `buffer.constants.MAX_LENGTH` và `MAX_STRING_LENGTH` (khoảng 512 MB ký tự), nên `toString()` một file 1 GB sẽ lỗi.

```js
// mem.mjs
import { constants } from 'node:buffer';
const before = process.memoryUsage().arrayBuffers;
const big = Buffer.alloc(50 * 1024 * 1024);
console.log(Math.round((process.memoryUsage().arrayBuffers - before) / 1024 / 1024)); // 50
console.log(constants.MAX_STRING_LENGTH > 5e8, big.length > 0);                       // true true
console.log(Buffer.poolSize);                                                          // 65536
```

## 8. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `text += chunk` rồi parse (hỏng UTF-8) | Gom mảng, `Buffer.concat(chunks).toString()` |
| `Buffer.concat` trong mỗi vòng lặp (O(n²)) | Gom mảng, concat một lần |
| `str.length` làm `Content-Length` | `Buffer.byteLength(str)` |
| So token bằng `===` | `crypto.timingSafeEqual` |
| Nhận body không giới hạn kích thước | Đếm byte, quá ngưỡng thì ngắt |

## 9. Câu hỏi phỏng vấn

> [!question]- Buffer khác Uint8Array?
> Là lớp con, thêm encoding, đọc ghi số theo endian, và `slice` trả view (deprecated). Code dùng chung với web nên ưu tiên `Uint8Array`.

> [!question]- `alloc` và `allocUnsafe`?
> `alloc` điền 0, `allocUnsafe` không khởi tạo nên nhanh hơn nhưng có thể lộ dữ liệu cũ nếu không ghi đè hết.

> [!question]- Buffer nằm ở đâu trong bộ nhớ?
> Ngoài V8 heap (ArrayBuffer backing store), nên theo dõi `rss` và `external`, không chỉ `heapUsed`.

## Tham khảo

- [Node.js: Buffer](https://nodejs.org/api/buffer.html)
- [Node.js: string_decoder](https://nodejs.org/api/string_decoder.html)
- [crypto.timingSafeEqual](https://nodejs.org/api/crypto.html#cryptotimingsafeequala-b)

---

- Trước đó: [Events và callback](07-events-callbacks.md)
- Tiếp theo: [Streams và backpressure](09-streams.md)
