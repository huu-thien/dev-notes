---
title: "String và RegExp"
status: done
---

# String và RegExp

> [!summary] Tóm tắt
> - String là **bất biến** (immutable): mọi method trả về chuỗi mới, không sửa chuỗi cũ.
> - String là dãy **code unit UTF-16**. Emoji và một số chữ hiếm chiếm 2 code unit, nên `length` không phải số ký tự người đọc thấy.
> - Tiếng Việt có thể viết theo dạng **dựng sẵn** (NFC) hoặc **tổ hợp** (NFD). Cùng một chữ có hai chuỗi khác nhau; cần `normalize` trước khi so sánh.
> - RegExp với cờ `g` hoặc `y` **giữ trạng thái** qua `lastIndex`. Regex dùng backtracking nên có thể bị ReDoS.

## Mục lục

- [1. Template literal](#1-template-literal)
- [2. Method thường dùng](#2-method-thường-dùng)
- [3. Unicode: code unit, code point, grapheme](#3-unicode-code-unit-code-point-grapheme)
- [4. Tiếng Việt: normalize và so sánh](#4-tiếng-việt-normalize-và-so-sánh)
- [5. Cú pháp RegExp](#5-cú-pháp-regexp)
- [6. Cơ chế khớp và ReDoS](#6-cơ-chế-khớp-và-redos)
- [7. Method dùng với RegExp](#7-method-dùng-với-regexp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Template literal

Chuỗi `'...'` không xuống dòng trực tiếp được. Backtick cho nhiều dòng và nội suy `${}`:

```js
const name = 'John';
console.log(`Chào ${name}, ${1 + 1} lần`); // Chào John, 2 lần
console.log(`a
b`.split('\n')); // [ 'a', 'b' ]
```

**Tagged template** gọi một hàm với mảng phần chữ và các giá trị riêng. Đây là cách nhúng giá trị an toàn vào HTML hay SQL, vì hàm nhận giá trị gốc và tự quyết định escape:

```js
const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const html = (parts, ...values) =>
  parts.reduce((out, p, i) => out + escapeHtml(values[i - 1]) + p);
console.log(html`<p>${'<img>'}</p>`); // <p>&#60;img&#62;</p>
console.log(String.raw`C:\new`); // C:\new
```

Chuỗi nối bằng `+` với giá trị người dùng là nguồn gốc của XSS và SQL injection. Tagged template không tự bảo vệ; nó chỉ cho hàm xử lý đúng chỗ đó. Thư viện như `sql` hay `html` dựa trên cơ chế này.

## 2. Method thường dùng

```js
const s = 'html css js';
console.log(s.length); // 11
console.log(s.indexOf('js'), s.lastIndexOf('s'), s.search(/css/)); // 9 10 5
console.log(s.includes('css'), s.startsWith('ht'), s.endsWith('js')); // true true true
console.log(s.slice(5, 8), s.slice(-2)); // css js
console.log(s.replace('s', 'S')); // html cSs js
console.log(s.replaceAll('s', 'S')); // html cSS jS
console.log('  a  '.trim() + '|'); // a|
console.log('5'.padStart(3, '0')); // 005
console.log('javascript, ruby'.split(', ')); // [ 'javascript', 'ruby' ]
console.log(s.at(-1), s[5]); // s c
```

`slice` và `substring` gần giống nhau nhưng xử lý khác khi tham số đặc biệt:

| | `slice(a, b)` | `substring(a, b)` |
|---|---|---|
| Số âm | Đếm từ cuối | Coi là 0 |
| `a > b` | Trả về chuỗi rỗng | Tự đổi chỗ hai tham số |

Dùng `slice` để tránh bất ngờ. `substr` đã lỗi thời, và không nên dùng.

`replace` với chuỗi thay thế chỉ thay **lần đầu** và thay thế nguyên văn. Với `replaceAll` hay regex có cờ `g`, mỗi lần khớp được thay. Chuỗi thay thế có thể chứa `$&`, `$1`, nên nếu nội dung đến từ người dùng, đừng đưa trực tiếp vào; dùng hàm thay thế.

## 3. Unicode: code unit, code point, grapheme

Có ba cách đếm "ký tự", và chúng cho ba kết quả khác nhau:

```js
console.log('😀'.length); // 2: hai code unit UTF-16 (surrogate pair)
console.log([...'😀'].length); // 1: một code point
console.log('😀'.codePointAt(0).toString(16)); // 1f600
console.log('👨‍👩‍👧'.length, [...'👨‍👩‍👧'].length); // 8 5
const seg = new Intl.Segmenter('vi', { granularity: 'grapheme' });
console.log([...seg.segment('👨‍👩‍👧')].length); // 1: một cụm người đọc thấy
```

| Đơn vị | Cách đếm | Dùng khi |
|---|---|---|
| Code unit UTF-16 | `length`, `s[i]` | Giới hạn độ dài lưu trữ theo byte UTF-16 |
| Code point | `[...s]`, `for...of` | Duyệt từng ký tự Unicode thực sự |
| Grapheme | `Intl.Segmenter` | Cắt chuỗi cho người đọc, đếm ký tự hiển thị |

`'👨‍👩‍👧'` là ba emoji nối bằng ZWJ (U+200D). Nó có 5 code point, nhưng người đọc thấy một ký tự. Cắt chuỗi bằng `slice` ở giữa một surrogate pair tạo ra một ký tự thay thế (�).

`isWellFormed()` và `toWellFormed()` (ES2024) kiểm tra và sửa chuỗi có surrogate lẻ. Dữ liệu đưa vào `JSON` hoặc `TextEncoder` nên được kiểm tra trước.

## 4. Tiếng Việt: normalize và so sánh

Chữ `ế` có hai cách lưu:

- **NFC** (dựng sẵn): một code point U+1EBF.
- **NFD** (tổ hợp): `e` + dấu mũ `̂` (U+0302) + dấu sắc `́` (U+0301). Ba code point.

Hiển thị giống nhau, nhưng `===` cho `false`:

```js
const a = 'ế'.normalize('NFC');
const b = 'ế'.normalize('NFD');
console.log(a === b, a.length, b.length); // false 1 3
console.log(a.normalize() === b.normalize()); // true
```

Dữ liệu từ bàn phím, file, và database có thể dùng cả hai dạng. Chuẩn hóa về một dạng ở biên (khi nhận dữ liệu) để tìm kiếm và so sánh nhất quán.

Bỏ dấu cho URL slug hoặc tìm kiếm không dấu:

```js
const bo = (s) => s.normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/đ/g, 'd').replace(/Đ/g, 'D');
console.log(bo('Đường Lê Đình Chinh, Huế')); // Duong Le Dinh Chinh, Hue
```

`đ` (U+0111) không có dạng tổ hợp, nên NFD không tách được nó. Đó là lý do phải thay riêng. `\p{M}` khớp mọi dấu tổ hợp, cần cờ `u`.

So sánh để sắp xếp dùng collation theo locale. Thứ tự bảng chữ cái tiếng Việt không trùng với thứ tự code point:

```js
console.log(['b', 'a', 'á', 'Z'].sort()); // [ 'Z', 'a', 'b', 'á' ]: theo code point
console.log(['b', 'a', 'á', 'Z'].sort((x, y) => x.localeCompare(y, 'vi'))); // [ 'a', 'á', 'b', 'Z' ]
console.log(['a10', 'a2'].sort(new Intl.Collator('vi', { numeric: true }).compare)); // [ 'a2', 'a10' ]
```

`Intl.Collator` có thể tạo một lần và dùng lại, vì khởi tạo tốn kém hơn nhiều so với một lần so sánh.

## 5. Cú pháp RegExp

```js
const re = /(\d{4})-(\d{2})/;                    // literal: pattern cố định
const re2 = new RegExp('(\\d{4})-(\\d{2})');     // từ chuỗi: escape hai lần
console.log(re.source === re2.source); // true
```

Literal được parse cùng với file; engine biên dịch nó ở lần dùng đầu tiên và giữ lại. `new RegExp(chuỗi)` tạo object mới mỗi lần gọi, nên đặt literal ở ngoài vòng lặp và dùng `new RegExp` chỉ khi pattern thật sự động.

| Ký hiệu | Nghĩa |
|---|---|
| `.` | Một ký tự bất kỳ (trừ xuống dòng, trừ khi có cờ `s`) |
| `\d` `\w` `\s` | Chữ số, `[A-Za-z0-9_]`, khoảng trắng |
| `[abc]` `[^abc]` `[a-z]` | Lớp ký tự |
| `^` `$` `\b` | Đầu, cuối, ranh giới từ |
| `*` `+` `?` `{n,m}` | Lặp; thêm `?` để lazy |
| `(x)` `(?:x)` `(?<name>x)` | Nhóm bắt, không bắt, nhóm có tên |
| `x\|y` | Hoặc |
| `(?=x)` `(?!x)` `(?<=x)` `(?<!x)` | Lookahead, lookbehind (không tiêu thụ ký tự) |
| `\p{L}` | Thuộc tính Unicode (cần cờ `u` hoặc `v`) |

| Cờ | Tác dụng |
|---|---|
| `g` | Tìm tất cả; **giữ `lastIndex`** |
| `y` | Sticky: chỉ khớp đúng tại `lastIndex`; **giữ `lastIndex`** |
| `i` | Không phân biệt hoa thường |
| `m` | `^` và `$` khớp theo từng dòng |
| `s` | `.` khớp cả xuống dòng |
| `u` / `v` | Chế độ Unicode; `v` (ES2024) thêm phép toán tập hợp trong lớp ký tự |
| `d` | Trả về vị trí của từng nhóm bắt |

`\w` và `\b` chỉ hiểu ASCII, kể cả với cờ `u`. Với chữ Việt, phải dùng `\p{L}`:

```js
console.log('tiếng Việt'.match(/\w+/g)); // [ 'ti', 'ng', 'Vi', 't' ]
console.log('tiếng Việt'.match(/\p{L}+/gu)); // [ 'tiếng', 'Việt' ]
```

Greedy và lazy:

```js
console.log('<a><b>'.match(/<.+>/)[0]); // <a><b>: lấy dài nhất có thể
console.log('<a><b>'.match(/<.+?>/)[0]); // <a>: lấy ngắn nhất có thể
```

Lookahead chỉ kiểm tra, không đưa ký tự vào kết quả:

```js
console.log('100USD 200VND'.match(/\d+(?=VND)/)[0]); // 200
```

## 6. Cơ chế khớp và ReDoS

Engine của JavaScript dùng **backtracking**: thử một nhánh, nếu thất bại thì quay lại thử nhánh khác. Với lượng từ lồng nhau, số nhánh có thể tăng theo cấp số nhân:

```js
const evil = /^(a+)+$/;
// 'aaaa…a!' : mỗi ký tự 'a' có thể được chia cho các nhóm khác nhau
// Khi không khớp (có '!' cuối), engine thử mọi cách chia trước khi từ bỏ
```

Đo trên Node v26.15.1 với `'a'.repeat(n) + '!'`: n = 20, 22, 24 cho ~26 ms, ~89 ms, ~283 ms. Thời gian tăng khoảng 1,7 đến 2 lần cho mỗi ký tự thêm vào, và con số tuyệt đối phụ thuộc máy. Lúc đó event loop bị chặn (xem [Event loop](20-event-loop.md)), và server không phục vụ được request nào khác. Đây là **ReDoS**.

Cách tránh:

- Viết lại để các nhánh không chồng lấp: `^a+$` thay cho `^(a+)+$`.
- Giới hạn độ dài input trước khi regex chạy.
- Với input không tin cậy, dùng engine không backtracking (ví dụ thư viện `re2`), hoặc tách việc kiểm tra thành các bước đơn giản.

Đừng dùng regex để parse HTML hay validate email đầy đủ theo RFC. Dùng parser cho HTML, và gửi email xác nhận để kiểm tra địa chỉ thật.

## 7. Method dùng với RegExp

```js
const text = 'đơn 2026-12, đơn 2027-01';
const re = /(?<y>\d{4})-(?<m>\d{2})/g;

console.log(text.match(re)); // [ '2026-12', '2027-01' ]
console.log([...text.matchAll(re)].map((m) => m.groups.y)); // [ '2026', '2027' ]
console.log(text.replace(re, '$<m>/$<y>')); // đơn 12/2026, đơn 01/2027
console.log(text.replace(re, (all, y) => `năm ${y}`)); // đơn năm 2026, đơn năm 2027
console.log('a1b2'.split(/\d/)); // [ 'a', 'b', '' ]
```

`match` với cờ `g` chỉ trả về chuỗi khớp, không có nhóm bắt và không có vị trí. Cần nhóm thì dùng `matchAll`, vì nó trả về iterator các match đầy đủ.

**Cạm bẫy `g` và `lastIndex`**: regex có cờ `g` lưu vị trí khớp cuối cùng trong `lastIndex`. Lần `test` tiếp theo bắt đầu từ vị trí đó:

```js
const re3 = /a/g;
console.log(re3.test('a'), re3.lastIndex); // true 1
console.log(re3.test('a'), re3.lastIndex); // false 0: bắt đầu lại từ đầu
```

Quy tắc: bỏ cờ `g` khi chỉ cần `test`, hoặc đặt `lastIndex = 0` trước mỗi lần dùng.

ES2025 thêm `RegExp.escape`, cờ nội tuyến `(?i:...)`, và cho phép tên nhóm trùng nhau ở các nhánh khác nhau:

```js
console.log(new RegExp(RegExp.escape('a.b')).test('axb')); // false
console.log(/^(?i:abc)def$/.test('ABCdef')); // true
const d = /(?<y>\d{4})-\d\d|\d\d\/(?<y>\d{4})/;
console.log('12/2026'.match(d).groups.y); // 2026
```

Ghép input người dùng vào regex mà không escape cho phép người dùng chèn metacharacter (`.`, `*`, `(`), có thể làm pattern sai hoặc chậm. Dùng `RegExp.escape` (ES2025) trước khi ghép.

## 8. Câu hỏi phỏng vấn

> [!question]- Vì sao `'😀'.length` là 2?
> Chuỗi JavaScript lưu theo UTF-16. Ký tự ngoài BMP cần hai code unit (surrogate pair). `length` đếm code unit, không đếm code point.

> [!question]- So sánh chuỗi tiếng Việt thế nào cho đúng?
> Chuẩn hóa cả hai về cùng dạng bằng `normalize('NFC')`, rồi so khớp hoặc sắp xếp bằng `Intl.Collator('vi')` nếu cần đúng thứ tự bảng chữ cái.

> [!question]- Greedy và lazy khác nhau thế nào?
> Greedy lấy càng nhiều càng tốt, rồi lùi lại khi thất bại. Lazy (`+?`, `*?`) lấy ít nhất có thể rồi mở rộng dần. Cả hai đều backtrack, nên đều có nguy cơ ReDoS khi pattern lồng nhau.

## Tham khảo

- [MDN: String](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String)
- [MDN: Regular expressions](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions)
- [OWASP: Regular expression Denial of Service](https://owasp.org/www-community/attacks/Regular_expression_Denial_of_Service_-_ReDoS)

---

- Trước đó: [Iterator và generator](13-iterators-generators.md)
- Tiếp theo: [Number, BigInt, Math](15-numbers-bigint.md)
