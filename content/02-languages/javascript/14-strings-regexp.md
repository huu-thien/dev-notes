---
title: "String và RegExp"
status: done
---

# String và RegExp

> [!summary] Tóm tắt 30 giây
> - String **bất biến**; mọi method trả chuỗi mới.
> - Chuỗi là dãy **code unit UTF-16**: emoji chiếm 2, `length` không phải số ký tự người đọc thấy.
> - Tiếng Việt có dạng **tổ hợp** và **dựng sẵn**: `normalize` trước khi so sánh.
> - RegExp: cờ `g`, `y` làm regex **có trạng thái** (`lastIndex`).

## Mục lục

- [1. Template literal](#1-template-literal)
- [2. Method thường dùng](#2-method-thường-dùng)
- [3. Unicode](#3-unicode)
- [4. So sánh và định dạng theo ngôn ngữ](#4-so-sánh-và-định-dạng-theo-ngôn-ngữ)
- [5. Cú pháp RegExp](#5-cú-pháp-regexp)
- [6. Method dùng với RegExp](#6-method-dùng-với-regexp)
- [7. Cạm bẫy của RegExp](#7-cạm-bẫy-của-regexp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Template literal

Chuỗi `'...'`, `"..."` không xuống dòng trực tiếp được. Backtick cho phép nhiều dòng và nội suy `${}`.

```js
const name = 'John';
console.log(`Chào ${name}, ${1 + 1} lần`); // Chào John, 2 lần
console.log(`a
b`.split('\n')); // [ 'a', 'b' ]
```

**Tagged template** nhận các phần chữ và giá trị riêng, dùng để escape hoặc dựng query:

```js
const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const html = (parts, ...values) =>
  parts.reduce((out, p, i) => out + escapeHtml(values[i - 1]) + p);
console.log(html`<p>${'<img>'}</p>`); // <p>&#60;img&#62;</p>
console.log(String.raw`C:\new`); // C:\new
```

## 2. Method thường dùng

```js
const s = 'html css js';
console.log(s.length); // 11
console.log(s.indexOf('js'), s.lastIndexOf('s'), s.search(/css/)); // 9 10 5
console.log(s.includes('css'), s.startsWith('ht'), s.endsWith('js')); // true true true
console.log(s.slice(5, 8)); // css
console.log(s.slice(-2)); // js
console.log(s.replace('s', 'S')); // html cSs js
console.log(s.replaceAll('s', 'S')); // html cSS jS
console.log(s.toUpperCase()); // HTML CSS JS
console.log('HTML'.toLowerCase()); // html
console.log('  a  '.trim() + '|'); // a|
console.log('5'.padStart(3, '0')); // 005
console.log('ab'.repeat(3)); // ababab
console.log('javascript, ruby'.split(', ')); // [ 'javascript', 'ruby' ]
console.log(s.charAt(5), s[5], s.at(-1)); // c c s
```

| | `slice(a, b)` | `substring(a, b)` |
|---|---|---|
| Số âm | Đếm từ cuối | Coi là 0 |
| `a > b` | Chuỗi rỗng | Tự đổi chỗ |

`substr` đã lỗi thời. `search` chỉ nhận regex (chuỗi được đổi thành regex) và luôn trả vị trí đầu tiên; `indexOf` tìm chuỗi nguyên văn, có tham số vị trí bắt đầu.

## 3. Unicode

```js
console.log('😀'.length); // 2
console.log([...'😀'].length); // 1
console.log('😀'.codePointAt(0).toString(16)); // 1f600
console.log('👨‍👩‍👧'.length, [...'👨‍👩‍👧'].length); // 8 5
const seg = new Intl.Segmenter('vi', { granularity: 'grapheme' });
console.log([...seg.segment('👨‍👩‍👧')].length); // 1
```

| Đơn vị | Cách đếm |
|---|---|
| Code unit UTF-16 | `length`, `s[i]` |
| Code point | `[...s]`, `for...of`, `codePointAt` |
| Grapheme (người đọc thấy) | `Intl.Segmenter` |

Tiếng Việt:

```js
const a = 'ế'.normalize('NFC');
const b = 'ế'.normalize('NFD');
console.log(a === b, a.length, b.length); // false 1 3
console.log(a.normalize() === b.normalize()); // true

const bo = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
console.log(bo('Đường Lê Đình Chinh, Huế')); // Duong Le Dinh Chinh, Hue
```

`đ` không tách được bằng NFD nên phải thay riêng. `isWellFormed()`/`toWellFormed()` (ES2024) xử lý surrogate lẻ.

## 4. So sánh và định dạng theo ngôn ngữ

```js
console.log(['b', 'a', 'á', 'Z'].sort()); // [ 'Z', 'a', 'b', 'á' ]
console.log(['b', 'a', 'á', 'Z'].sort((x, y) => x.localeCompare(y, 'vi'))); // [ 'a', 'á', 'b', 'Z' ]
console.log(['a10', 'a2'].sort(new Intl.Collator('vi', { numeric: true }).compare)); // [ 'a2', 'a10' ]
console.log(new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(1234567));
```

Dòng cuối in số tiền kiểu `1.234.567 ₫` (khoảng trắng là non-breaking space).

## 5. Cú pháp RegExp

```js
const re = /(\d{4})-(\d{2})/;                    // literal
const re2 = new RegExp('(\\d{4})-(\\d{2})');     // từ chuỗi: phải escape kép
console.log(re.source === re2.source); // true
```

| Ký hiệu | Nghĩa |
|---|---|
| `.` | Một ký tự bất kỳ (trừ xuống dòng, trừ khi cờ `s`) |
| `\d` `\w` `\s` | Chữ số, `[A-Za-z0-9_]`, khoảng trắng |
| `[abc]` `[^abc]` `[a-z]` | Lớp ký tự |
| `^` `$` `\b` | Đầu, cuối, ranh giới từ |
| `*` `+` `?` `{n,m}` | Lặp (thêm `?` để lazy) |
| `(x)` `(?:x)` `(?<name>x)` | Nhóm bắt, không bắt, đặt tên |
| `x\|y` | Hoặc |
| `(?=x)` `(?!x)` `(?<=x)` `(?<!x)` | Lookahead, lookbehind |
| `\p{L}` | Thuộc tính Unicode (cần cờ `u` hoặc `v`) |

| Cờ | Tác dụng |
|---|---|
| `g` | Tìm tất cả |
| `i` | Không phân biệt hoa thường |
| `m` | `^` `$` theo từng dòng |
| `s` | `.` khớp cả xuống dòng |
| `u` / `v` | Unicode; `v` (ES2024) thêm phép toán tập hợp |
| `y` | Sticky: khớp đúng tại `lastIndex` |
| `d` | Trả vị trí của từng nhóm |

`\w` và `\b` chỉ hiểu ASCII, kể cả với cờ `u`:

```js
console.log('tiếng Việt'.match(/\w+/g)); // [ 'ti', 'ng', 'Vi', 't' ]
console.log('tiếng Việt'.match(/\p{L}+/gu)); // [ 'tiếng', 'Việt' ]
console.log('<a><b>'.match(/<.+>/)[0], '<a><b>'.match(/<.+?>/)[0]); // <a><b> <a>
console.log('100USD 200VND'.match(/\d+(?=VND)/)[0]); // 200
```

## 6. Method dùng với RegExp

```js
const text = 'đơn 2026-12, đơn 2027-01';
const re = /(?<y>\d{4})-(?<m>\d{2})/g;

console.log(text.match(re)); // [ '2026-12', '2027-01' ]
console.log([...text.matchAll(re)].map((m) => m.groups.y)); // [ '2026', '2027' ]
console.log(text.replace(re, '$<m>/$<y>')); // đơn 12/2026, đơn 01/2027
console.log(text.replace(re, (all, y) => `năm ${y}`)); // đơn năm 2026, đơn năm 2027
console.log('a1b2'.split(/\d/)); // [ 'a', 'b', '' ]
console.log(/\d/.test('x9')); // true
```

`match` với cờ `g` chỉ trả chuỗi khớp; cần nhóm thì dùng `matchAll`.

ES2025 thêm `RegExp.escape`, cờ nội tuyến `(?i:...)`, và tên nhóm trùng ở các nhánh khác nhau:

```js
const input = 'a.b';
console.log(new RegExp(RegExp.escape(input)).test('axb')); // false
console.log(/^(?i:abc)def$/.test('ABCdef')); // true
const d = /(?<y>\d{4})-\d\d|\d\d\/(?<y>\d{4})/;
console.log('12/2026'.match(d).groups.y); // 2026
```

## 7. Cạm bẫy của RegExp

**`g` giữ trạng thái**:

```js
const re = /a/g;
console.log(re.test('a'), re.lastIndex); // true 1
console.log(re.test('a'), re.lastIndex); // false 0
```

✅ Bỏ cờ `g` khi chỉ `test`.

**Ghép input người dùng** vào regex: luôn `RegExp.escape`.

**ReDoS**: lượng từ lồng nhau như `(a+)+$` khiến backtracking theo cấp số mũ với input không khớp, chặn event loop. Viết lại cho không mơ hồ, giới hạn độ dài input.

Đừng dùng regex để parse HTML hoặc validate email "đầy đủ"; dùng parser, và gửi mail xác nhận.

## 8. Câu hỏi phỏng vấn

> [!question]- Vì sao `'😀'.length` là 2?
> Chuỗi lưu theo UTF-16, ký tự ngoài BMP cần hai code unit (surrogate pair).

> [!question]- So sánh chuỗi tiếng Việt thế nào cho đúng?
> `normalize('NFC')` hai vế, sắp xếp bằng `Intl.Collator('vi')`.

> [!question]- Greedy khác lazy?
> Greedy lấy nhiều nhất rồi lùi; lazy (`+?`, `*?`) lấy ít nhất rồi mở rộng.

## Tham khảo

- [MDN: String](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String)
- [MDN: Regular expressions](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions)

---

- Trước đó: [Iterator và generator](13-iterators-generators.md)
- Tiếp theo: [Number, BigInt, Math](15-numbers-bigint.md)
