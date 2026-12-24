---
title: "Buffer và dữ liệu nhị phân"
status: done
---

# Buffer và dữ liệu nhị phân

> [!summary] Tóm tắt
> - `Buffer` là dãy byte kích thước cố định, lớp con của **`Uint8Array`**, dữ liệu nằm **ngoài V8 heap**.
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
- **Encoding** là quy tắc đổi giữa string và byte.

File, socket, TLS chỉ chuyển **byte**. String của JavaScript thì lưu theo đơn vị UTF-16 và không chứa được dữ liệu nhị phân tuỳ ý một cách an toàn (byte không hợp lệ bị thay bằng `�` khi decode). `Buffer` là chỗ giữ byte nguyên vẹn giữa hai thế giới đó.

| Encoding | Dùng cho |
|---|---|
| `utf8` (mặc định) | Văn bản |
| `utf16le` | Văn bản kiểu Windows |
| `latin1` | 1 ký tự = 1 byte |
| `ascii` | Chỉ 7 bit |
| `base64`, `base64url` | Đưa nhị phân vào text, URL, JWT |
| `hex` | Debug, hash |

Base64 **không phải mã hoá bảo mật**, và làm dữ liệu to thêm khoảng 33% (3 byte thành 4 ký tự).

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

`from` có hai hành vi khác nhau cần phân biệt: `from(string | array | buffer)` **copy** dữ liệu; `from(arrayBuffer, offset, length)` **dùng chung** vùng nhớ đó.

> [!warning]
> `new Buffer()` đã deprecated. Gửi một `allocUnsafe` chưa ghi hết cho client có thể làm lộ dữ liệu cũ trong bộ nhớ process (token, password của request trước).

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

`buf.write` không nới buffer: thiếu chỗ thì ghi được bao nhiêu trả về bấy nhiêu byte (và không ghi nửa ký tự).

Buffer giải mã hex hoặc base64 **sai** không ném lỗi mà cắt hoặc bỏ ký tự lạ, nên validate input trước:

```js
console.log(Buffer.from('zz12', 'hex'));     // <Buffer >     (dừng ngay ký tự sai đầu tiên)
console.log(Buffer.from('12zz', 'hex'));     // <Buffer 12>
console.log(Buffer.from('a!!b', 'base64'));  // <Buffer 69>   (lờ ký tự lạ)
```

Cùng một chữ nhìn giống nhau có thể khác byte: `Buffer.from('Việt')` là 6 byte, `Buffer.from('Việt'.normalize('NFD'))` (dấu tách rời) là 8 byte. So sánh hay hash văn bản tiếng Việt từ nhiều nguồn nên `normalize('NFC')` trước.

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

`subarray` chỉ tạo một object nhỏ (offset, length) trỏ vào cùng vùng nhớ, chi phí O(1) bất kể kích thước; `concat` và `Buffer.from(buf)` cấp vùng mới và copy, O(n).

> [!warning] `buf.slice()` đã deprecated
> `Buffer.prototype.slice` trả **view**, trái với `Uint8Array.prototype.slice` (trả bản sao). Dùng `subarray` cho view, `Buffer.from(x)` cho bản sao.

So sánh **secret** (token, chữ ký HMAC) bằng function thời gian cố định. `equals` dừng ở byte khác đầu tiên, nên thời gian trả lời tiết lộ đoán đúng được bao nhiêu byte:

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

`timingSafeEqual` ném lỗi khi hai bên khác độ dài, nên kiểm tra độ dài trước (độ dài chữ ký vốn công khai).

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

Vì sao cần prefix độ dài: TCP là stream byte, **không giữ ranh giới** message. Một lần `data` có thể chứa nửa khung, hoặc hai khung rưỡi. Bên nhận phải tích byte lại, đủ 4 byte thì đọc `size`, đủ `4 + size` thì cắt ra một message, phần dư giữ cho lần sau. `size` do bên gửi quyết định, phải chặn trần trước khi chờ hay cấp bộ nhớ theo nó.

Dùng `DataView` hoặc TypedArray trên `buf.buffer` thì nhớ tính `buf.byteOffset` (mục 7 giải thích vì sao khác 0).

## 6. Ký tự bị cắt giữa chunk

Chunk từ file hay network cắt theo **byte**, không theo ký tự:

```js
// split.mjs
import { StringDecoder } from 'node:string_decoder';

const bytes = Buffer.from('Việt');                  // 6 byte: 56 69 e1 bb 87 74, 'ệ' là e1 bb 87
const part1 = bytes.subarray(0, 3);
const part2 = bytes.subarray(3);

console.log(part1.toString() + part2.toString() === 'Việt'); // false  ← ký tự hỏng

const decoder = new StringDecoder('utf8');
console.log(decoder.write(part1) + decoder.write(part2) + decoder.end()); // Việt

const web = new TextDecoder();
console.log(web.decode(part1, { stream: true }) + web.decode(part2));     // Việt
```

`part1` kết thúc bằng `e1`, byte đầu của một ký tự 3 byte. `toString()` không biết phần còn lại sắp tới nên thay bằng `�`; `StringDecoder` **giữ lại** các byte dở dang và ghép với chunk sau. Lỗi này hiếm khi lộ ở máy dev (dữ liệu nhỏ, một chunk) mà lộ với file lớn. Với stream, `readable.setEncoding('utf8')` xử lý sẵn việc này.

## 7. Bộ nhớ của Buffer

Object `Buffer` (pointer, offset, length) nằm trong V8 heap, còn **byte** nằm trong `ArrayBuffer` backing store bên ngoài. Vì thế Buffer không bị giới hạn bởi `--max-old-space-size`, và xem `heapUsed` sẽ không thấy nó.

```js
// mem.cjs — chạy: node --expose-gc mem.cjs
const mb = (n) => (n / 1048576).toFixed(0);
function show(label) {
  const m = process.memoryUsage();
  console.log(label, `heapUsed=${mb(m.heapUsed)} external=${mb(m.external)} arrayBuffers=${mb(m.arrayBuffers)} rss=${mb(m.rss)}`);
}
show('lúc đầu');
let buf = Buffer.alloc(200 * 1048576);
show('alloc 200 MB');
buf.fill(1);
show('sau fill');
let small = buf.subarray(0, 10);
buf = null;
global.gc();
setImmediate(() => {
  global.gc(); show('giữ subarray 10 byte');
  small = null; global.gc();
  setImmediate(() => { global.gc(); show('bỏ subarray'); });
});
```

Kết quả (MB, Node 26.15 trên Windows):

| Bước | heapUsed | external | arrayBuffers | rss |
|---|---|---|---|---|
| lúc đầu | 4 | 2 | 0 | 54 |
| `alloc` 200 MB | 4 | 202 | 200 | 54 |
| sau `fill` | 4 | 202 | 200 | 254 |
| giữ `subarray` 10 byte | 4 | 202 | 200 | 254 |
| bỏ `subarray` | 4 | 2 | 0 | 54 |

Đọc bảng:

- `alloc` chưa làm `rss` tăng: OS chỉ cấp trang nhớ thật khi được ghi vào.
- `heapUsed` đứng yên, `external` / `arrayBuffers` (phần sau là tập con của phần trước) mới phản ánh.
- Một view 10 byte **giữ cả 200 MB**. Muốn giữ lâu một mẩu nhỏ thì copy: `Buffer.from(view)`.

### Pool

Cấp phát ngoài heap tương đối đắt, nên Node cắt buffer nhỏ từ một **slab dùng chung**. `Buffer.poolSize` mặc định **64 KiB** từ Node 26.3 (trước đó 8 KiB). Áp dụng cho `allocUnsafe` (và có thể cả `from`, `concat`) khi kích thước dưới **nửa** `poolSize`; `alloc` không bao giờ dùng pool.

```js
// pool.cjs
const a = Buffer.from('aaaa'), b = Buffer.from('bbbb'), c = Buffer.alloc(4);
for (const [n, x] of Object.entries({ a, b, c })) {
  console.log(n, 'byteOffset=' + x.byteOffset, 'backing=' + x.buffer.byteLength);
}
console.log(a.buffer === b.buffer);
console.log(Buffer.from(a.subarray(0, 2).buffer, b.byteOffset, 4).toString());
// a byteOffset=0 backing=65600      (offset và kích thước slab tuỳ lần chạy, phiên bản)
// b byteOffset=8 backing=65600
// c byteOffset=0 backing=4
// true
// bbbb                              ← từ lát cắt của a đọc được b
```

`buf.buffer` là **cả slab**, không phải riêng `buf`. Đưa `buf.buffer` cho thư viện hay `postMessage` mà không tính `byteOffset`, `length` là gửi nhầm cả dữ liệu của buffer khác.

Giới hạn kích thước: `buffer.constants.MAX_LENGTH` và `MAX_STRING_LENGTH` (khoảng 512 MB ký tự), nên `toString()` một file 1 GB sẽ lỗi.

```js
// limits.mjs
import { constants } from 'node:buffer';
console.log(constants.MAX_STRING_LENGTH > 5e8); // true
console.log(Buffer.poolSize);                   // 65536
```

## 8. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `text += chunk` rồi parse (hỏng UTF-8) | Gom mảng, `Buffer.concat(chunks).toString()` |
| `Buffer.concat` trong mỗi vòng lặp (copy lại từ đầu, O(n²)) | Gom mảng, concat một lần |
| `str.length` làm `Content-Length` | `Buffer.byteLength(str)` |
| So token bằng `===` | `crypto.timingSafeEqual` |
| Nhận body không giới hạn kích thước | Đếm byte, quá ngưỡng thì ngắt |
| Cache lát cắt nhỏ của buffer lớn | Copy trước khi cache |

## 9. Câu hỏi phỏng vấn

> [!question]- Buffer khác Uint8Array?
> Là lớp con, thêm encoding, đọc ghi số theo endian, và `slice` trả view (deprecated). Code dùng chung với web nên ưu tiên `Uint8Array`.

> [!question]- `alloc` và `allocUnsafe`?
> `alloc` điền 0, `allocUnsafe` không khởi tạo (buffer nhỏ lấy từ pool) nên nhanh hơn nhưng có thể lộ dữ liệu cũ nếu không ghi đè hết.

> [!question]- Buffer nằm ở đâu trong bộ nhớ?
> Ngoài V8 heap (ArrayBuffer backing store), nên theo dõi `rss` và `external`, không chỉ `heapUsed`.

## Tham khảo

- [Node.js: Buffer](https://nodejs.org/api/buffer.html)
- [Node.js: string_decoder](https://nodejs.org/api/string_decoder.html)
- [crypto.timingSafeEqual](https://nodejs.org/api/crypto.html#cryptotimingsafeequala-b)

---

- Trước đó: [Events và callback](07-events-callbacks.md)
- Tiếp theo: [Streams và backpressure](09-streams.md)
