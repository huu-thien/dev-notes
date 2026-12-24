---
title: "Tính năng mới của Node.js và lịch LTS"
status: done
---

# Tính năng mới của Node.js và lịch LTS

> [!summary] Tóm tắt
> - **Node 26** (05/2026) vào LTS ngày 28/10/2026: bật sẵn **Temporal**, V8 14.6, undici 8.
> - Từ **Node 27**: mỗi năm một bản major (tháng 4), **bản nào cũng thành LTS** (tháng 10), có giai đoạn **alpha**.
> - Nhiều thứ từng cần package nay có sẵn: fetch, WebSocket client, test runner, watch, `.env`, glob, TypeScript.
> - Đọc nhãn **stability** trước khi dùng tính năng mới.

Thông tin tính đến **24/12/2026**, đối chiếu `nodejs.org`: bản mới nhất của các dòng là 26.15.1, 24.24.0, 22.24.0 (đều LTS) và 27.0.0-alpha.

## Mục lục

- [1. Lịch LTS](#1-lịch-lts)
- [2. Mô hình phát hành mới](#2-mô-hình-phát-hành-mới)
- [3. Mức độ ổn định](#3-mức-độ-ổn-định)
- [4. Node 26](#4-node-26)
- [5. Đáng chú ý ở Node 22 và 24](#5-đáng-chú-ý-ở-node-22-và-24)
- [6. Thay package bằng built-in](#6-thay-package-bằng-built-in)
- [7. Đã bị gỡ hoặc deprecated](#7-đã-bị-gỡ-hoặc-deprecated)
- [8. Nâng cấp phiên bản](#8-nâng-cấp-phiên-bản)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Lịch LTS

| Dòng | Phát hành | Thành LTS | Maintenance | End-of-life |
|---|---|---|---|---|
| 20 Iron | 04/2023 | 10/2023 | 10/2024 | **30/04/2026** (đã hết) |
| 22 Jod | 24/04/2024 | 29/10/2024 | 21/10/2025 | 30/04/2027 |
| 24 Krypton | 06/05/2025 | 28/10/2025 | 20/10/2026 | 30/04/2028 |
| 25 | 15/10/2025 | không | | 01/06/2026 (đã hết) |
| **26 Lithium** | 05/05/2026 | **28/10/2026** | 20/10/2027 | 30/04/2029 |
| 27 | 22/04/2027 (alpha từ 28/10/2026) | 20/10/2027 | | 30/04/2030 |

- **Current**: bản mới nhất, nhận tính năng.
- **Active LTS**: sửa lỗi và tính năng được backport chọn lọc.
- **Maintenance LTS**: chủ yếu vá bảo mật và lỗi nghiêm trọng.

Tại thời điểm trên: 26 là Active LTS, 24 và 22 ở Maintenance. Dự án mới chọn 26; dự án đang ở 22 cần lên kế hoạch vì hết hỗ trợ ngày 30/04/2027. "End-of-life" nghĩa là lỗ hổng phát hiện sau đó không được vá cho dòng đó, dù ứng dụng vẫn chạy bình thường, nên rủi ro không tự lộ ra.

Dòng LTS vẫn có thay đổi: security release có thể đổi hành vi để vá lỗi. Ghim version đầy đủ trong image và nâng có chủ đích, đừng để tag nổi tự trôi.

## 2. Mô hình phát hành mới

```mermaid
flowchart LR
    A["Alpha<br/>10 đến 3, có thể phá vỡ"] --> C["Current<br/>4 đến 10"]
    C --> L["LTS<br/>30 tháng"]
    L --> E["End-of-life"]
```

| | Đến Node 26 | Từ Node 27 |
|---|---|---|
| Số major mỗi năm | 2 | 1 |
| Phân biệt chẵn / lẻ | Chỉ bản chẵn thành LTS | Bản nào cũng thành LTS |
| Số hiệu | Tăng dần | Theo năm phát hành: 27 ra 2027 |
| Tổng thời gian hỗ trợ | Khoảng 36 tháng | 36 tháng kể từ bản Current đầu tiên |

Ví dụ một thư viện muốn sẵn sàng cho 27: từ 10/2026 chạy CI thử với alpha để phát hiện breaking change sớm; 04/2027 bản 27 thành Current; 10/2027 thành LTS và lúc đó người dùng mới đưa vào production.

Bản alpha dành cho tác giả thư viện và CI thử tương thích sớm, không dùng cho production. Lịch có thể được điều chỉnh: nguồn chuẩn là `schedule.json` của `nodejs/release`.

## 3. Mức độ ổn định

| Stability | Nghĩa |
|---|---|
| 0 | Deprecated |
| 1.0 / 1.1 / 1.2 | Experimental: sơ khai / đang phát triển / release candidate |
| 2 | Stable |
| 3 | Legacy: vẫn chạy, không khuyến khích cho code mới |

Experimental nghĩa là API có thể đổi hoặc bị gỡ ở bất kỳ bản nào, kể cả minor của LTS, không theo semver. "Bật mặc định" không đồng nghĩa "stable": nhãn trong tài liệu của từng API mới là căn cứ.

## 4. Node 26

Ở bản 26.0:

| Thay đổi | Ý nghĩa |
|---|---|
| **Temporal** bật mặc định | API ngày giờ thay `Date`, xem [Date và Temporal](../../02-languages/javascript/16-date-temporal.md) |
| V8 14.6 | `Map.prototype.getOrInsert`, `Iterator.concat` |
| undici 8 | `fetch` mới |
| Gỡ `--experimental-transform-types` | Chỉ còn type stripping |
| Gỡ `writeHeader()`, `_stream_*` | Dùng `writeHead`, `node:stream` |
| `module.register()` runtime-deprecated | Chuyển sang `module.registerHooks()` |

```js
// node26.mjs
console.log(Temporal.PlainDate.from('2026-12-22').add({ days: 10 }).toString()); // 2027-01-01

const groups = new Map();
for (const w of ['an', 'ba', 'anh']) groups.getOrInsertComputed(w[0], () => []).push(w);
console.log(groups); // Map(2) { 'a' => [ 'an', 'anh' ], 'b' => [ 'ba' ] }

console.log(Iterator.concat([1], [2]).toArray()); // [ 1, 2 ]
console.log(RegExp.escape('a.b'));                // \x61\.b
console.log(Array.from({ length: 2 }, () => crypto.randomUUID()).length); // 2
```

Thêm trong các bản minor của 26 (đến 26.15), chọn lọc:

| Bản | Thêm | Ghi chú |
|---|---|---|
| 26.1 | `crypto.randomUUIDv7()`, `req.signal` ở HTTP server, `node:ffi` | UUIDv7 sắp xếp được theo thời gian |
| 26.3 | `process.permission.drop`, `Buffer.poolSize` 64 KiB | |
| 26.4 | `node:vfs` (virtual file system); `closeIdleConnections` đóng cả socket chưa gửi request | `node:vfs` experimental |
| 26.8 | ZIP trong `node:zlib` | Experimental, xem [bài ZIP](10-web-streams-zip.md#8-zip-api-có-sẵn-của-node) |
| 26.9 | `node:bench`, Web Workers, `node:ffi` bật mặc định | Mới, kiểm tra stability |
| 26.10 | `util.debounce`, `util.throttle` | Mới, kiểm tra stability |
| 26.11 | `--process-timeout`; `node:sqlite` có tên class mới `Database`, `Statement` | `--process-timeout` đang phát triển |
| 26.14 | `subprocess.timedOut`, `fs.mkstemp()` | |

Các dòng 22 và 24 cũng nhận backport riêng, nên "từ 26.x" không nói gì về việc dòng cũ có hay không: tra mục History của từng API.

Tính năng minor có thể chưa có trên bản 26 cũ hơn: nếu dùng, ghi `engines` cho đúng.

## 5. Đáng chú ý ở Node 22 và 24

| Tính năng | Từ bản |
|---|---|
| `require()` ES module | 22.12 |
| Chạy `.ts` trực tiếp (stable 24.12) | 22.18 |
| `node --run`, `fs.glob`, WebSocket client | 22 |
| `--env-file` stable | 22.21, 24.10 |
| Permission Model stable | 22.13, 23.5 |
| `await using`, `Error.isError`, `RegExp.escape` | 24 |
| `AsyncLocalStorage` chuyển sang nền `AsyncContextFrame` | 24 |
| `import.meta.dirname`, `.filename` | 20.11, 21.2 |
| `import.meta.main` (experimental) | 22.18, 24.2 |

## 6. Thay package bằng built-in

| Package | Built-in |
|---|---|
| `node-fetch`, `axios` (nhu cầu cơ bản) | `fetch` |
| `nodemon` | `--watch` |
| `dotenv` | `--env-file`, `process.loadEnvFile` |
| `ts-node` | Type stripping |
| `jest`, `mocha` | `node:test` |
| `glob`, `rimraf`, `mkdirp` | `fs.glob`, `fs.rm`, `fs.mkdir({ recursive: true })` |
| `yargs`, `minimist` (đơn giản) | `util.parseArgs` |
| `chalk` | `util.styleText` |
| `uuid` | `crypto.randomUUID`, `randomUUIDv7` |
| `better-sqlite3` (nhu cầu nhỏ) | `node:sqlite` (release candidate) |
| `ws` (chỉ client) | `WebSocket` |

Package vẫn đáng dùng khi bạn cần tính năng vượt mức cơ bản. Built-in không tự tương đương: `fetch` không có interceptor như `axios`; type stripping không type-check, không xử lý `enum` và `paths`, nên vẫn cần `tsc --noEmit` trong CI ([Module và TypeScript](03-modules-typescript.md)); `--env-file` không nội suy biến như `dotenv-expand`.

## 7. Đã bị gỡ hoặc deprecated

| Cũ | Thay bằng |
|---|---|
| `url.parse()` | `new URL()` |
| `new Buffer()` | `Buffer.from`, `Buffer.alloc` |
| `buf.slice()` | `buf.subarray()` |
| `res.writeHeader()` (đã xoá) | `res.writeHead()` |
| `module.register()` | `module.registerHooks()` |
| `domain` | `AsyncLocalStorage`, xử lý lỗi thường |
| Corepack đi kèm (bỏ từ 25) | Cài công cụ riêng |

## 8. Nâng cấp phiên bản

1. Đọc release notes và migration guide của từng major đi qua.
2. Chạy test với `--trace-deprecation`, hoặc `--throw-deprecation` trên CI.
3. Kiểm tra `engines` của dependency, build lại addon native.
4. Cập nhật đồng bộ `.nvmrc`, CI, image Docker, `@types/node`.
5. Triển khai dần, theo dõi bộ nhớ và latency.

Vì sao bước 3: native addon biên dịch theo `NODE_MODULE_VERSION` của từng major, đổi major mà không build lại sẽ lỗi lúc `require`. Addon viết bằng Node-API thì ABI ổn định qua các major. Deprecation thường đi theo ba nấc: chỉ ghi trong tài liệu, cảnh báo lúc chạy, rồi gỡ; `--throw-deprecation` biến nấc hai thành lỗi test để sửa trước khi tới nấc ba.

## 9. Câu hỏi phỏng vấn

> [!question]- LTS là gì, chọn bản nào cho production?
> Long-Term Support: được vá lâu dài. Chọn bản đang là LTS, ưu tiên Active LTS cho dự án mới.

> [!question]- Lịch phát hành Node thay đổi ra sao?
> Từ Node 27 mỗi năm một major vào tháng 4, mọi major thành LTS vào tháng 10, có kênh alpha trước đó, số hiệu trùng năm.

## Tham khảo

- [Node.js: release schedule](https://github.com/nodejs/release#release-schedule)
- [Evolving the Node.js Release Schedule](https://nodejs.org/en/blog/announcements/evolving-the-nodejs-release-schedule)
- [Node.js 26.0.0](https://nodejs.org/en/blog/release/v26.0.0)
- [Changelog 26](https://github.com/nodejs/node/blob/main/doc/changelogs/CHANGELOG_V26.md)

---

- Trước đó: [Testing](18-testing.md)
- Tiếp theo: [Câu hỏi phỏng vấn](20-interview-questions.md)
