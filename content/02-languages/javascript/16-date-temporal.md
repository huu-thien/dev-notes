---
title: "Date và Temporal"
status: done
---

# Date và Temporal

> [!summary] Tóm tắt 30 giây
> - `Date` chỉ là **số mili giây** từ 1970-01-01T00:00:00Z. Múi giờ chỉ xuất hiện khi đọc/hiển thị.
> - Tháng của `Date` bắt đầu từ **0**; object **sửa được**.
> - **Temporal** là API mới: bất biến, tách kiểu theo ý nghĩa, hỗ trợ múi giờ IANA. Đã đạt Stage 4, nằm trong kế hoạch **ES2027**; Node 26 đã bật sẵn, browser cần kiểm tra trước khi dùng.
> - Lưu **UTC** (hoặc instant), hiển thị theo múi giờ người dùng.

## Mục lục

- [1. Date](#1-date)
- [2. Cạm bẫy của Date](#2-cạm-bẫy-của-date)
- [3. Định dạng hiển thị](#3-định-dạng-hiển-thị)
- [4. Temporal](#4-temporal)
- [5. Tính toán với Temporal](#5-tính-toán-với-temporal)
- [6. Chuyển đổi và lựa chọn](#6-chuyển-đổi-và-lựa-chọn)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Date

```js
const d = new Date('2026-12-22T10:30:00Z');
console.log(d.getTime()); // 1797935400000
console.log(d.toISOString()); // 2026-12-22T10:30:00.000Z
console.log(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); // 2026 12 22
console.log(d.getUTCDay()); // 2
console.log(typeof Date.now()); // number
```

`getFullYear`, `getMonth`, `getDate`, `getHours` đọc theo **múi giờ của máy**; bản `getUTC*` đọc theo UTC. `getDay` là thứ trong tuần (0 là Chủ nhật).

```js
const a = new Date(2026, 0, 31);       // local: 31/01/2026
console.log(a.getMonth(), a.getDate()); // 0 31
a.setMonth(1);                          // 31/02 tràn sang tháng 3
console.log(a.getMonth() + 1, a.getDate()); // 3 3
```

Khoảng cách thời gian:

```js
const from = new Date('2026-01-01T00:00:00Z');
const to = new Date('2026-03-01T00:00:00Z');
console.log((to - from) / 86_400_000); // 59
```

Đo thời gian chạy dùng `performance.now()` (đơn điệu), không dùng `Date.now()` vì đồng hồ hệ thống có thể bị chỉnh.

## 2. Cạm bẫy của Date

| Cạm bẫy | Chi tiết |
|---|---|
| Tháng từ 0 | `new Date(2026, 1, 1)` là 1 tháng 2 |
| Parse chuỗi | `'2026-12-22'` là **UTC**, `'2026-12-22T00:00'` là **local** |
| Định dạng khác ISO | Kết quả tùy engine |
| Mutable | `setX` sửa object đang chia sẻ |
| Ngày không hợp lệ | `Invalid Date`, `getTime()` là `NaN` |
| Múi giờ | Chỉ có UTC và múi giờ của máy |
| DST | Cộng 24 giờ không phải lúc nào cũng là "ngày mai cùng giờ" |

```js
console.log(new Date('2026-12-22').toISOString()); // 2026-12-22T00:00:00.000Z
console.log(String(new Date('abc'))); // Invalid Date
console.log(Number.isNaN(new Date('abc').getTime())); // true
```

## 3. Định dạng hiển thị

```js
const d = new Date('2026-12-22T17:30:00Z');
const opt = { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' };
console.log(new Intl.DateTimeFormat('en-GB', opt).format(d)); // 23/12/2026, 00:30
console.log(d.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })); // 2026-12-23
const rtf = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' });
console.log(rtf.format(-1, 'day')); // Hôm qua
```

Cùng một instant là ngày 22 ở UTC nhưng ngày 23 ở Việt Nam. Lỗi "lệch một ngày" thường đến từ đây. Tạo formatter một lần và dùng lại vì khởi tạo tốn kém.

## 4. Temporal

| Kiểu | Đại diện | Ví dụ dùng |
|---|---|---|
| `Temporal.Instant` | Một thời điểm tuyệt đối | Log, `createdAt` |
| `Temporal.ZonedDateTime` | Instant + múi giờ + lịch | Lịch họp |
| `Temporal.PlainDate` | Ngày không múi giờ | Sinh nhật, ngày lễ |
| `Temporal.PlainTime` | Giờ trong ngày | Giờ mở cửa |
| `Temporal.PlainDateTime` | Ngày giờ không múi giờ | Giá trị từ form `datetime-local` |
| `Temporal.PlainYearMonth` / `PlainMonthDay` | Tháng-năm / ngày-tháng | Hạn thẻ, kỷ niệm |
| `Temporal.Duration` | Khoảng thời gian | "2 tháng 3 ngày" |

```js
const date = Temporal.PlainDate.from('2026-01-31');
console.log(date.month, date.dayOfWeek); // 1 6
console.log(date.add({ months: 1 }).toString()); // 2026-02-28
console.log(date.toString()); // 2026-01-31
```

Tháng bắt đầu từ **1**, object **bất biến**, và cộng tháng được kẹp về ngày cuối tháng (tùy chọn `overflow: 'reject'` để báo lỗi).

```js
const now = Temporal.Instant.from('2026-12-22T17:30:00Z');
const vn = now.toZonedDateTimeISO('Asia/Ho_Chi_Minh');
console.log(vn.toString()); // 2026-12-23T00:30:00+07:00[Asia/Ho_Chi_Minh]
console.log(vn.toPlainDate().toString()); // 2026-12-23
console.log(vn.toInstant().equals(now)); // true
console.log(typeof Temporal.Now.instant().epochMilliseconds); // number
```

## 5. Tính toán với Temporal

```js
const from = Temporal.PlainDate.from('2026-01-01');
const to = Temporal.PlainDate.from('2026-03-15');
console.log(from.until(to).toString()); // P73D
console.log(from.until(to, { largestUnit: 'month' }).toString()); // P2M14D
console.log(Temporal.PlainDate.compare(from, to)); // -1
console.log(from.with({ day: 1, month: 12 }).toString()); // 2026-12-01
```

So sánh bằng `compare` hoặc `equals`; dùng `<`, `>` trên object Temporal sẽ **ném TypeError**.

```js
const a = Temporal.PlainDate.from('2026-01-01');
try {
  a < a;
} catch (e) {
  console.log(e.constructor.name); // TypeError
}
```

DST: tại New York ngày 2026-03-08 đồng hồ nhảy 1 giờ.

```js
const start = Temporal.ZonedDateTime.from('2026-03-07T12:00[America/New_York]');
console.log(start.add({ days: 1 }).hour); // 12
console.log(start.add({ hours: 24 }).hour); // 13
```

`days` là đơn vị lịch (giữ giờ đồng hồ); `hours` là thời gian thật.

## 6. Chuyển đổi và lựa chọn

```js
const legacy = new Date(0);
console.log(legacy.toTemporalInstant().toString()); // 1970-01-01T00:00:00Z
const back = new Date(Temporal.Instant.from('1970-01-01T00:00:01Z').epochMilliseconds);
console.log(back.getTime()); // 1000
```

- Dự án mới trên runtime có Temporal: dùng Temporal.
- Cần chạy trên browser chưa hỗ trợ: polyfill (`@js-temporal/polyfill`, `temporal-polyfill`) hoặc thư viện `date-fns`, `dayjs`, `luxon`.
- Lưu trữ: instant dạng ISO 8601 UTC. Lịch hẹn tương lai nên lưu **giờ địa phương + tên múi giờ**, vì luật múi giờ có thể đổi.

## 7. Câu hỏi phỏng vấn

> [!question]- `Date` lưu gì bên trong?
> Một số mili giây từ Unix epoch theo UTC, không lưu múi giờ.

> [!question]- Vì sao hiển thị ngày bị lệch một ngày?
> Chuỗi `YYYY-MM-DD` được parse thành nửa đêm UTC, rồi hiển thị ở múi giờ âm thành hôm trước. Với "ngày thuần" dùng `PlainDate`.

> [!question]- Temporal giải quyết gì?
> Bất biến, tách rõ instant/ngày/giờ, múi giờ IANA, số học theo lịch, tháng từ 1.

## Tham khảo

- [MDN: Date](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date)
- [MDN: Temporal](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal)
- [TC39: Temporal documentation](https://tc39.es/proposal-temporal/docs/)

---

- Trước đó: [Number và BigInt](15-numbers-bigint.md)
- Tiếp theo: [JSON](17-json-serialization.md)
