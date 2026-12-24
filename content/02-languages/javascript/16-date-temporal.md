---
title: "Date và Temporal"
status: done
---

# Date và Temporal

> [!summary] Tóm tắt
> - `Date` chỉ lưu một số: mili giây từ 1970-01-01T00:00:00Z (UTC). Múi giờ chỉ xuất hiện khi đọc hoặc hiển thị.
> - `Date` có nhiều cạm bẫy: tháng đếm từ 0, chuỗi không có `Z` được hiểu theo giờ máy, object sửa được tại chỗ.
> - **Temporal** là API thay thế: bất biến, tách kiểu theo ý nghĩa (instant, ngày, giờ, giờ có múi giờ), và tính toán theo múi giờ IANA. Đã finished (Stage 4), dự kiến đưa vào ES2027. Node v26.15.1 có sẵn; browser cần kiểm tra trên MDN trước khi dùng.
> - Quy tắc vận hành: lưu **instant** (UTC), tính toán theo lịch và múi giờ của người dùng, chỉ chuyển sang chuỗi ở biên hiển thị.

## Mục lục

- [1. Date lưu gì bên trong](#1-date-lưu-gì-bên-trong)
- [2. Cạm bẫy của Date](#2-cạm-bẫy-của-date)
- [3. Hiển thị theo múi giờ](#3-hiển-thị-theo-múi-giờ)
- [4. Temporal: mỗi kiểu một ý nghĩa](#4-temporal-mỗi-kiểu-một-ý-nghĩa)
- [5. Tính toán với Temporal](#5-tính-toán-với-temporal)
- [6. Chuyển đổi và lựa chọn](#6-chuyển-đổi-và-lựa-chọn)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Date lưu gì bên trong

Một `Date` có một trường nội bộ, **time value**: số mili giây từ epoch (1970-01-01T00:00:00Z). Số này được giới hạn trong ±8,64 × 10¹⁵ ms, tức khoảng ±275.760 năm. Múi giờ không nằm trong object.

```js
const d = new Date('2026-12-22T10:30:00Z');
console.log(d.getTime()); // 1797935400000
console.log(d.toISOString()); // 2026-12-22T10:30:00.000Z
console.log(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); // 2026 12 22
console.log(d.getUTCDay()); // 2: thứ Ba (0 là Chủ nhật)
```

Các method có hai họ:

- `getFullYear`, `getMonth`, `getDate`, `getHours`: đọc theo **múi giờ của máy** đang chạy.
- `getUTCFullYear`, `getUTCMonth`, ...: đọc theo UTC.

Cùng một object cho hai kết quả khác nhau tùy máy. Đây là lý do test viết theo `getDate()` đôi khi pass trên máy này và fail trên máy kia.

Đo khoảng cách bằng hiệu của hai `Date` cho mili giây. Chia cho 86.400.000 ra số ngày chỉ đúng khi không có chuyển giờ DST trong khoảng đó:

```js
const from = new Date('2026-01-01T00:00:00Z');
const to = new Date('2026-03-01T00:00:00Z');
console.log((to - from) / 86_400_000); // 59
```

Đo thời gian chạy dùng `performance.now()` (đơn điệu). `Date.now()` có thể nhảy lùi hoặc nhảy tới khi đồng hồ hệ thống được đồng bộ.

## 2. Cạm bẫy của Date

| Cạm bẫy | Chi tiết |
|---|---|
| Tháng từ 0 | `new Date(2026, 1, 1)` là 1 tháng 2 |
| Parse chuỗi | `'2026-12-22'` là UTC nửa đêm; `'2026-12-22T00:00'` (không `Z`) là giờ máy |
| Định dạng không chuẩn | Ví dụ `'2026/12/22'` là **implementation-specific**, kết quả có thể khác giữa engine |
| Mutable | `setDate`, `setMonth`, ... sửa object tại chỗ, lan sang mọi nơi đang giữ tham chiếu |
| Ngày không hợp lệ | `Invalid Date`; `getTime()` là `NaN`, không ném lỗi |
| Chỉ có UTC và giờ máy | Không có cách nào biểu diễn "giờ Hà Nội" trong object |

```js
console.log(new Date('2026-12-22').toISOString()); // 2026-12-22T00:00:00.000Z
console.log(String(new Date('abc'))); // Invalid Date
console.log(Number.isNaN(new Date('abc').getTime())); // true
```

Tính sai lệch khi cộng ngày bằng giây là lỗi phổ biến nhất: ngày có DST không có 86.400 giây. Với múi giờ có chuyển giờ, "cộng 24 giờ" và "sang ngày mai cùng giờ" là hai việc khác nhau.

Mutable gây lỗi âm thầm khi chia sẻ:

```js
const start = new Date(2026, 0, 1);
const deadline = start;       // cùng một object
deadline.setDate(deadline.getDate() + 30);
console.log(start.getDate() === 1); // false: start đã bị đổi
```

Sao chép trước khi sửa: `new Date(start.getTime())`.

## 3. Hiển thị theo múi giờ

Hiển thị là việc của `Intl`, không phải của `Date`. Truyền `timeZone` để chọn múi giờ không phụ thuộc máy:

```js
const d = new Date('2026-12-22T17:30:00Z');
const opt = { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' };
console.log(new Intl.DateTimeFormat('en-GB', opt).format(d)); // 23/12/2026, 00:30
console.log(d.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })); // 2026-12-23
console.log(new Intl.RelativeTimeFormat('vi', { numeric: 'auto' }).format(-1, 'day')); // Hôm qua
```

Cùng một instant là 22/12 theo UTC nhưng là 23/12 theo giờ Việt Nam. Lỗi "lệch một ngày" phần lớn xuất phát từ việc hiển thị một instant bằng múi giờ không đúng.

`Intl.DateTimeFormat` tốn công khởi tạo, nên tạo một lần rồi dùng lại trong vòng lặp.

## 4. Temporal: mỗi kiểu một ý nghĩa

Temporal chia nhỏ khái niệm thời gian theo ý nghĩa, thay vì nhét tất cả vào một object:

| Kiểu | Đại diện | Ví dụ dùng |
|---|---|---|
| `Temporal.Instant` | Một thời điểm tuyệt đối trên dòng thời gian UTC | `createdAt`, log |
| `Temporal.ZonedDateTime` | Instant + múi giờ IANA + lịch | Lịch họp, lịch chuyến bay |
| `Temporal.PlainDate` | Ngày, không có giờ, không múi giờ | Sinh nhật, ngày lễ |
| `Temporal.PlainTime` | Giờ trong ngày | Giờ mở cửa |
| `Temporal.PlainDateTime` | Ngày và giờ, không múi giờ | Giá trị từ `datetime-local` |
| `Temporal.PlainYearMonth`, `PlainMonthDay` | Tháng-năm, ngày-tháng | Hạn thẻ, ngày kỷ niệm |
| `Temporal.Duration` | Khoảng thời gian theo đơn vị lịch | "2 tháng 3 ngày" |

Tách như vậy có ích vì một số phép toán không có nghĩa nếu không biết múi giờ. Một `PlainDate` không có "múi giờ" để chuyển đổi, nên mọi cố gắng quy đổi nó sang instant đều phải chỉ rõ múi giờ.

```js
const date = Temporal.PlainDate.from('2026-01-31');
console.log(date.month, date.dayOfWeek); // 1 6: tháng 1, thứ Bảy
console.log(date.add({ months: 1 }).toString()); // 2026-02-28
console.log(date.toString()); // 2026-01-31: object không đổi
```

Tháng đếm từ **1**. `add` không sửa object, và khi ngày không tồn tại (31/02) nó được kẹp về ngày cuối tháng. Muốn báo lỗi thay vì kẹp, dùng `{ overflow: 'reject' }`.

Đổi một instant sang giờ địa phương:

```js
const now = Temporal.Instant.from('2026-12-22T17:30:00Z');
const vn = now.toZonedDateTimeISO('Asia/Ho_Chi_Minh');
console.log(vn.toString()); // 2026-12-23T00:30:00+07:00[Asia/Ho_Chi_Minh]
console.log(vn.toPlainDate().toString()); // 2026-12-23
console.log(vn.toInstant().equals(now)); // true: cùng một thời điểm
```

Offset `+07:00` được tính từ tên múi giờ `Asia/Ho_Chi_Minh` tại thời điểm đó. Khi luật múi giờ đổi, cùng một instant có thể cho offset khác, nên luôn lưu tên múi giờ IANA chứ không lưu offset cố định.

## 5. Tính toán với Temporal

```js
const from = Temporal.PlainDate.from('2026-01-01');
const to = Temporal.PlainDate.from('2026-03-15');
console.log(from.until(to).toString()); // P73D
console.log(from.until(to, { largestUnit: 'month' }).toString()); // P2M14D
console.log(Temporal.PlainDate.compare(from, to)); // -1
console.log(from.with({ day: 1, month: 12 }).toString()); // 2026-12-01
```

So sánh bằng `compare` hoặc `equals`. Toán tử `<` gọi `valueOf` và Temporal cố tình ném `TypeError`, để tránh so sánh sai:

```js
const from = Temporal.PlainDate.from('2026-01-01');
const to = Temporal.PlainDate.from('2026-03-15');
try {
  from < to;
} catch (e) {
  console.log(e.constructor.name); // TypeError
}
```

**DST**: `days` là đơn vị lịch (giữ nguyên giờ trên đồng hồ), còn `hours` là thời gian thật. Tại New York, ngày 2026-03-08 đồng hồ nhảy từ 2:00 sang 3:00:

```js
const start = Temporal.ZonedDateTime.from('2026-03-07T12:00[America/New_York]');
console.log(start.add({ days: 1 }).hour); // 12: vẫn 12 giờ trưa
console.log(start.add({ hours: 24 }).hour); // 13: 24 giờ thật trôi qua, đồng hồ nhảy thêm 1 giờ
```

Với `Date`, không có cách nào phân biệt hai ý nghĩa này: cả hai đều là cộng mili giây.

## 6. Chuyển đổi và lựa chọn

Chuyển `Date` sang Temporal và ngược lại qua mili giây hoặc `toTemporalInstant()`:

```js
console.log(new Date(0).toTemporalInstant?.().toString()); // 1970-01-01T00:00:00Z
console.log(Temporal.Instant.from('1970-01-01T00:00:01Z').epochMilliseconds); // 1000
```

Cách chọn:

- Dự án mới, runtime có Temporal: dùng Temporal.
- Cần chạy trên browser chưa có Temporal: dùng polyfill (`temporal-polyfill`) hoặc `date-fns`, `luxon`, `dayjs`. Kiểm tra bảng tương thích trên MDN trước khi chọn.
- Lưu trữ: lưu instant dạng ISO 8601 UTC cho sự kiện đã xảy ra. Cho lịch hẹn tương lai ("9:00 sáng mỗi thứ Hai ở Hà Nội"), lưu giờ địa phương kèm tên múi giờ IANA, vì luật múi giờ có thể đổi và làm đổi instant thật.

## 7. Câu hỏi phỏng vấn

> [!question]- `Date` lưu gì bên trong?
> Một số mili giây từ epoch theo UTC. Không lưu múi giờ. Múi giờ chỉ được áp dụng khi đọc (getter local) hoặc format.

> [!question]- Vì sao ngày hiển thị bị lệch một ngày?
> Chuỗi `YYYY-MM-DD` được parse thành nửa đêm UTC. Khi hiển thị ở múi giờ âm, nó lùi về ngày hôm trước. Với "ngày thuần" nên dùng `PlainDate`, hoặc format với đúng `timeZone`.

> [!question]- Temporal giải quyết điều gì mà Date không làm được?
> Bất biến; tách instant, ngày, giờ và múi giờ thành các kiểu riêng; cộng trừ theo đơn vị lịch (`days`) và theo thời gian thật (`hours`) có tên khác nhau; tháng bắt đầu từ 1.

## Tham khảo

- [MDN: Date](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date)
- [MDN: Temporal](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal)
- [TC39: Temporal documentation](https://tc39.es/proposal-temporal/docs/)
- [TC39: Finished proposals (Temporal, dự kiến ES2027)](https://github.com/tc39/proposals/blob/main/finished-proposals.md)

---

- Trước đó: [Number và BigInt](15-numbers-bigint.md)
- Tiếp theo: [JSON](17-json-serialization.md)
