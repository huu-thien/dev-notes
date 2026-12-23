---
title: "Câu hỏi phỏng vấn Backend"
status: done
---

# Câu hỏi phỏng vấn Backend

> [!summary] Tóm tắt 30 giây
> Câu hỏi backend chung, không phụ thuộc ngôn ngữ (ví dụ minh hoạ bằng Node.js/NestJS). Trả lời theo khung: **là gì → cơ chế → đánh đổi → ví dụ bạn đã làm**.

## Mục lục

- [1. Nền tảng](#1-nền-tảng)
- [2. API và bảo mật](#2-api-và-bảo-mật)
- [3. Xử lý request, lỗi, routing](#3-xử-lý-request-lỗi-routing)
- [4. Dữ liệu và hiệu năng](#4-dữ-liệu-và-hiệu-năng)
- [5. Phân tán và vận hành](#5-phân-tán-và-vận-hành)
- [6. Testing](#6-testing)
- [7. Câu hỏi tình huống](#7-câu-hỏi-tình-huống)

## 1. Nền tảng

> [!question]- Backend là gì, các thành phần chính
> Phần phía server xử lý dữ liệu, logic và giao tiếp giữa client và database: server, database, API, business logic, authentication/authorization. Xem [Backend là gì](./01-backend-overview.md).

> [!question]- MVC là gì
> Model giữ dữ liệu và quy tắc, View trình bày, Controller nhận yêu cầu và điều phối. Xem [MVC](./02-mvc-layered-architecture.md).

> [!question]- Event loop là gì, liên quan gì tới backend Node.js
> Cơ chế chạy callback khi call stack rỗng, cho phép một thread phục vụ nhiều I/O đồng thời. I/O mạng do hệ điều hành lo, một số việc (file, `crypto`, `dns.lookup`) chạy trên thread pool của libuv. Việc CPU nặng chặn mọi request. Xem [Event loop](../../02-languages/javascript/20-event-loop.md).

> [!question]- Concurrency khác parallelism
> Concurrency: nhiều việc dang dở cùng lúc. Parallelism: nhiều việc chạy đúng cùng thời điểm trên nhiều core.

## 2. API và bảo mật

> [!question]- RESTful API là gì
> Stateless, client-server, resource định danh bằng URI, uniform interface với method HTTP, cacheable. Xem [REST](../api-design/02-rest.md).

> [!question]- REST khác GraphQL
> REST cố định endpoint và hình dạng dữ liệu, dễ over/under-fetching, cache tốt. GraphQL một endpoint, client chọn field, phải kiểm soát chi phí và N+1. Xem [GraphQL](../api-design/09-graphql.md).

> [!question]- OAuth và JWT
> OAuth: giao thức uỷ quyền cho ứng dụng bên thứ ba truy cập tài nguyên mà không đưa mật khẩu (nền của "đăng nhập bằng Google" khi kèm OpenID Connect). JWT: token JSON có chữ ký. Xem [Authentication](../auth/01-authentication.md).

> [!question]- JWT có an toàn để lưu dữ liệu không, lưu ở đâu
> JWT ký thông thường chỉ đảm bảo **toàn vẹn**, payload đọc được: không bỏ bí mật vào. Lưu `localStorage` thì XSS đọc được, cookie `HttpOnly; Secure; SameSite` an toàn hơn trước XSS nhưng phải chống CSRF. Token stateless khó thu hồi nên đặt hạn ngắn, kèm refresh token.

> [!question]- CORS là gì
> Cơ chế của browser cho phép server nới same-origin policy. Sửa bằng header ở server hoặc proxy cùng origin. Xem [CORS](../api-design/07-cors.md).

> [!question]- Status code phổ biến
> `200`, `201`, `301`, `302`, `400`, `401`, `403`, `404`, `500`, `503`. Xem [HTTP](../api-design/01-http.md#4-status-code).

> [!question]- Chống SQL injection, XSS, CSRF
> SQL injection: parameterized query, whitelist tên cột. XSS: escape theo ngữ cảnh, sanitize HTML, CSP. CSRF: `SameSite`, CSRF token, kiểm tra `Origin`.

> [!question]- Lưu mật khẩu thế nào
> Hash chậm có salt: Argon2id (hoặc scrypt, bcrypt). Không mã hoá hai chiều, không MD5/SHA thuần.

## 3. Xử lý request, lỗi, routing

> [!question]- Middleware là gì, có những loại nào
> Hàm chạy giữa request và response, gọi `next()` để đi tiếp hoặc tự trả response. Express: application-level, router-level, error-handling, built-in, third-party. Xem [pipeline](./01-backend-overview.md#5-middleware-routing-pipeline).

> [!question]- Routing là gì
> Ánh xạ method + URL tới handler. Tách router/controller theo tài nguyên.

> [!question]- Xử lý lỗi đồng bộ và bất đồng bộ
> Đồng bộ: `try/catch`. Bất đồng bộ: `await` trong `try/catch`, promise bị bỏ quên là lỗi thoát. Express 5 tự chuyển promise reject của handler tới error middleware. Ở NestJS dùng exception filter. Định dạng trả về theo [Problem Details](../api-design/04-errors-idempotency.md).

> [!question]- Có nên bắt uncaughtException rồi chạy tiếp
> Không. Trạng thái process không còn đáng tin: log, đóng nhẹ nhàng, thoát để được khởi động lại.

## 4. Dữ liệu và hiệu năng

> [!question]- N+1 query là gì
> Một truy vấn lấy danh sách rồi N truy vấn lấy quan hệ. Sửa bằng join, `IN (...)`, DataLoader, include của ORM.

> [!question]- Index giúp gì, mất gì
> Đọc nhanh hơn, ghi chậm hơn và tốn dung lượng. Chi tiết ở phần database.

> [!question]- Connection pool là gì
> Tập kết nối dùng lại. Quá nhỏ thì request chờ, quá lớn thì database quá tải. Nhớ nhân với số instance.

> [!question]- ORM, query builder, SQL thuần
> ORM nhanh cho CRUD, dễ giấu truy vấn tệ. Query builder kiểm soát hơn. SQL thuần cho truy vấn phức tạp. Công cụ quen thuộc: Prisma, TypeORM, Sequelize, Mongoose (MongoDB), Knex, Drizzle.

> [!question]- Cache ở đâu, invalidate thế nào
> Xem [Caching](./04-caching.md).

## 5. Phân tán và vận hành

> [!question]- Stateless và scale ngang
> Xem [Stateless và scaling](./03-stateless-scaling.md).

> [!question]- Khi nào dùng message queue, làm sao không xử lý trùng
> Xem [Queue](./05-queue-async.md).

> [!question]- Hai request cùng trừ một số dư
> Atomic update có điều kiện, hoặc lock, trong transaction. Xem [Concurrency](./06-concurrency-transactions.md).

> [!question]- Timeout, retry, circuit breaker
> Xem [Resilience](./07-resilience.md).

> [!question]- Debug lỗi chỉ xảy ra ở production
> Log có cấu trúc kèm request id/trace id, metrics, trace phân tán, tái hiện với dữ liệu đã ẩn danh, đối chiếu thời điểm deploy, rollback trước rồi điều tra.

> [!question]- Quản lý secret
> Biến môi trường hoặc secret manager, không commit, xoay khoá được, không in ra log.

## 6. Testing

> [!question]- Các loại test cho backend
> Unit (logic, mock dependency), integration (database thật trong container), e2e (gọi HTTP), contract, load test.

> [!question]- Công cụ test cho app Node.js
> Runner: Vitest, Jest, Mocha (kèm Chai), `node:test`. Gọi HTTP: Supertest. NestJS 12: project ESM mặc định Vitest, project CommonJS mặc định Jest.

```ts
// run: http.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';

test('GET /health trả 200', async (t) => {
  const server = createServer((req, res) => {
    res.writeHead(req.url === '/health' ? 200 : 404).end();
  });
  server.listen(0);
  await once(server, 'listening');
  t.after(() => server.close());
  const { port } = server.address() as { port: number };

  const res = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(res.status, 200);
});
```

> [!question]- Test gì trước khi nguồn lực hạn chế
> Luồng ra tiền, phân quyền, và chỗ từng hỏng.

## 7. Câu hỏi tình huống

> [!question]- API đang ổn bỗng chậm toàn bộ
> Xem deploy/thay đổi gần nhất, rồi saturation: CPU, bộ nhớ, event loop lag, connection pool, database lock, dependency chậm. Giảm thiệt hại trước (rollback, tắt tính năng), điều tra sau.

> [!question]- Bộ nhớ tăng dần rồi process bị kill
> Nghi memory leak: cache không giới hạn, listener không gỡ, closure giữ object, mảng toàn cục. So heap snapshot theo thời gian.

> [!question]- Cron gửi email bị chạy 3 lần
> Có 3 instance. Dùng scheduler duy nhất, lock phân tán, hoặc job có ID theo kỳ chạy trong queue. Việc gửi phải idempotent.

> [!question]- Migration thêm cột NOT NULL trên bảng lớn
> Expand/contract: thêm cột cho phép null hoặc có default, code ghi cả hai, backfill theo lô, chuyển đọc, rồi mới siết ràng buộc và xoá cột cũ. Mỗi bước tương thích với bản code đang chạy.

> [!question]- Upload file 2 GB làm app chết
> Đang đọc cả file vào bộ nhớ. Dùng stream với backpressure, hoặc presigned URL để tải thẳng lên object storage.

> [!question]- Làm sao biết hệ thống đang khoẻ
> SLI người dùng cảm nhận được: tỉ lệ thành công, latency p95/p99, độ trễ queue. Cảnh báo theo SLO, không chỉ theo CPU.

## Tham khảo

- [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/)
- [Node.js test runner](https://nodejs.org/api/test.html)
- [NestJS Testing](https://docs.nestjs.com/fundamentals/testing)
- [Express error handling](https://expressjs.com/en/guide/error-handling.html)

---

Bài trước: [System design](./08-system-design.md) · Liên quan: [Phỏng vấn API design](../api-design/13-interview-questions.md)
