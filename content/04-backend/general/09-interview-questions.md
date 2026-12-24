---
title: "Câu hỏi phỏng vấn Backend"
status: done
---

# Câu hỏi phỏng vấn Backend

> [!summary] Tóm tắt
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
> Phần phía server xử lý dữ liệu, logic và giao tiếp giữa client và database: server, database, API, business logic, authentication/authorization. Lý do tồn tại: client không đáng tin, nên quyền và quy tắc phải được thực thi ở server. Xem [Backend là gì](./01-backend-overview.md).

> [!question]- MVC là gì
> Model giữ dữ liệu và quy tắc, View trình bày, Controller nhận yêu cầu và điều phối. Trên web, request/response một lượt nên View không quan sát Model. Xem [MVC](./02-mvc-layered-architecture.md).

> [!question]- Event loop là gì, liên quan gì tới backend Node.js
> Cơ chế chạy callback khi call stack rỗng, cho phép một thread phục vụ nhiều I/O đồng thời. I/O mạng do hệ điều hành thông báo, một số việc (file, một phần `crypto`, `dns.lookup`) chạy trên thread pool của libuv. Việc CPU nặng trên main thread chặn mọi request. Xem [Event loop](../../02-languages/javascript/20-event-loop.md).

> [!question]- Concurrency khác parallelism
> Concurrency: nhiều việc dang dở cùng lúc, có thể trên một core bằng cách xen kẽ. Parallelism: nhiều việc chạy đúng cùng thời điểm trên nhiều core. Node xử lý request concurrent nhưng JavaScript không parallel trên một thread, và vẫn có race condition tại mỗi `await`.

## 2. API và bảo mật

> [!question]- RESTful API là gì
> Stateless, client-server, resource định danh bằng URI, uniform interface với method HTTP, cacheable. Xem [REST](../api-design/02-rest.md).

> [!question]- REST khác GraphQL
> REST cố định endpoint và hình dạng dữ liệu, dễ over/under-fetching, dùng được HTTP cache. GraphQL thường một endpoint, client chọn field, phải kiểm soát chi phí query và N+1. Xem [GraphQL](../api-design/09-graphql.md).

> [!question]- OAuth và JWT
> Hai thứ khác loại. OAuth 2.0: framework uỷ quyền cho ứng dụng truy cập tài nguyên thay người dùng mà không cần mật khẩu của họ (thêm OpenID Connect thì thành "đăng nhập bằng Google"). JWT: định dạng token mang claim, thường có chữ ký. OAuth có thể dùng hoặc không dùng JWT. Xem [Authentication](../auth/01-authentication.md).

> [!question]- JWT có an toàn để lưu dữ liệu không, lưu ở đâu
> JWT ký thông thường chỉ đảm bảo **toàn vẹn**, payload đọc được: không bỏ bí mật vào. Lưu `localStorage` thì XSS đọc được, cookie `HttpOnly; Secure; SameSite` chặn JavaScript đọc token nhưng phải chống CSRF (và XSS vẫn gửi được request thay người dùng). Token stateless khó thu hồi nên đặt hạn ngắn, kèm refresh token.

> [!question]- CORS là gì
> Cơ chế của browser cho phép server nới same-origin policy bằng response header. Nó không bảo vệ API khỏi client không phải browser. Sửa bằng header ở server hoặc proxy cùng origin. Xem [CORS](../api-design/07-cors.md).

> [!question]- Status code phổ biến
> `200`, `201`, `202`, `204`, `301`, `302`, `400`, `401` (chưa xác thực), `403` (không đủ quyền), `404`, `409`, `422`, `429`, `500`, `502`, `503`, `504`. Xem [HTTP](../api-design/01-http.md#4-status-code).

> [!question]- Chống SQL injection, XSS, CSRF
> SQL injection: parameterized query; tên cột, hướng sort không tham số hoá được nên dùng whitelist. XSS: escape theo ngữ cảnh, sanitize HTML, CSP. CSRF: `SameSite`, CSRF token, kiểm tra `Origin`.

> [!question]- Lưu mật khẩu thế nào
> Hash chậm có salt: Argon2id (hoặc scrypt, bcrypt). Chậm để việc dò hàng loạt đắt; salt để hai mật khẩu giống nhau ra hash khác nhau. Không mã hoá hai chiều, không MD5/SHA thuần.

## 3. Xử lý request, lỗi, routing

> [!question]- Middleware là gì, có những loại nào
> Hàm chạy giữa request và response, gọi `next()` để đi tiếp hoặc tự trả response; thứ tự đăng ký quyết định hành vi. Express: application-level, router-level, error-handling, built-in, third-party. Xem [pipeline](./01-backend-overview.md#5-middleware-routing-pipeline).

> [!question]- Routing là gì
> Ánh xạ method + URL tới handler. Tách router/controller theo tài nguyên. Chú ý route có tham số đăng ký trước có thể nuốt route tĩnh.

> [!question]- Xử lý lỗi đồng bộ và bất đồng bộ
> Đồng bộ: `try/catch`. Bất đồng bộ: `await` bên trong `try/catch`; promise không ai `await` mà reject thì thành unhandled rejection. Express 5 tự chuyển promise reject của handler tới error middleware. Ở NestJS dùng exception filter. Định dạng trả về theo [Problem Details](../api-design/04-errors-idempotency.md).

> [!question]- Có nên bắt uncaughtException rồi chạy tiếp
> Không. Trạng thái process không còn đáng tin (lock chưa nhả, dữ liệu dở dang): log, đóng nhẹ nhàng, thoát để được khởi động lại.

## 4. Dữ liệu và hiệu năng

> [!question]- N+1 query là gì
> Một query lấy danh sách rồi N query lấy quan hệ: 100 đơn hàng thành 101 round trip. Sửa bằng join, `IN (...)`, DataLoader, include/relation của ORM. Phát hiện bằng log query hoặc trace.

> [!question]- Index giúp gì, mất gì
> Tìm row mà không quét cả bảng; đổi lại mỗi lần ghi phải cập nhật index và tốn dung lượng. Chi tiết ở phần database.

> [!question]- Connection pool là gì
> Tập connection dùng lại để tránh chi phí mở mới. Quá nhỏ thì request chờ, quá lớn thì database quá tải. Tổng connection = pool × số instance.

> [!question]- ORM, query builder, SQL thuần
> ORM nhanh cho CRUD, dễ giấu query tệ. Query builder kiểm soát hơn. SQL thuần cho truy vấn phức tạp. Công cụ quen thuộc: Prisma, TypeORM, Sequelize, Mongoose (MongoDB), Knex, Drizzle.

> [!question]- Cache ở đâu, invalidate thế nào
> Browser, CDN, in-process, Redis. Phổ biến: cache-aside, **commit DB rồi xoá key**, TTL làm lưới an toàn. Nêu race reader ghi lại giá trị cũ và cửa sổ cũ chấp nhận được. Xem [Caching](./04-caching.md#4-invalidation-và-race).

## 5. Phân tán và vận hành

> [!question]- Stateless và scale ngang
> Instance không giữ dữ liệu mà request sau cần; session, file, cache dùng chung ở ngoài, nên load balancer gửi request vào đâu cũng được. Database không tự scale theo. Xem [Stateless và scaling](./03-stateless-scaling.md).

> [!question]- Khi nào dùng message queue, làm sao không xử lý trùng
> Khi việc chậm, dễ lỗi, chịu được trễ. Giao hàng thường là at-least-once nên consumer idempotent: unique theo message id trong cùng transaction. Xem [Queue](./05-queue-async.md#3-đảm-bảo-giao-hàng).

> [!question]- Hai request cùng trừ một số dư
> `UPDATE ... SET balance = balance - x WHERE id = ? AND balance >= x` rồi kiểm row count; hoặc `SELECT ... FOR UPDATE` trong transaction. Chỉ mở transaction ở Read committed rồi đọc, tính, ghi là chưa đủ. Xem [Concurrency](./06-concurrency-transactions.md#3-transaction-và-isolation).

> [!question]- Timeout, retry, circuit breaker
> Timeout giới hạn thời gian giữ tài nguyên; retry có backoff + jitter cho lỗi tạm thời và thao tác idempotent; breaker ngừng gọi dependency đang hỏng rồi thăm dò lại. Xem [Resilience](./07-resilience.md).

> [!question]- Debug lỗi chỉ xảy ra ở production
> Log có cấu trúc kèm request id/trace id, metrics, distributed tracing, tái hiện với dữ liệu đã ẩn danh, đối chiếu thời điểm deploy, giảm thiệt hại (rollback) trước rồi điều tra.

> [!question]- Quản lý secret
> Secret manager hoặc biến môi trường được cấp lúc chạy, không commit, xoay key được, không in ra log. Đã commit thì coi như lộ: đổi key, xoá khỏi lịch sử là chưa đủ. Xem [Secrets management](../auth/14-secrets-management.md).

## 6. Testing

> [!question]- Các loại test cho backend
> Unit (logic, mock dependency), integration (database thật trong container), e2e (gọi HTTP), contract, load test. Mock database không bắt được lỗi SQL, constraint hay isolation: những thứ đó cần integration test.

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
> Xem deploy/thay đổi gần nhất, rồi saturation: CPU, memory, event loop lag, request chờ connection pool, database lock, dependency chậm. "Mọi endpoint cùng chậm" gợi ý tài nguyên dùng chung (pool, event loop, database). Giảm thiệt hại trước (rollback, tắt tính năng), điều tra sau.

> [!question]- Memory tăng dần rồi process bị kill
> Nghi memory leak: cache không giới hạn, listener không gỡ, closure giữ object, mảng toàn cục. So heap snapshot theo thời gian, xem object nào tăng và ai đang giữ nó.

> [!question]- Cron gửi email bị chạy 3 lần
> Có 3 instance. Dùng scheduler duy nhất, distributed lock, hoặc job có ID theo kỳ chạy trong queue. Việc gửi vẫn phải idempotent vì lock có thể hết hạn.

> [!question]- Migration thêm cột NOT NULL trên bảng lớn
> Expand/contract: thêm cột cho phép null hoặc có default, code ghi cả hai, backfill theo lô, chuyển đọc, rồi mới siết constraint và xoá cột cũ. Mỗi bước tương thích với bản code đang chạy. Chú ý lock của DDL và đặt `lock_timeout`.

> [!question]- Upload file 2 GB làm app chết
> Đang đọc cả file vào memory. Dùng stream có backpressure, hoặc presigned URL để client tải thẳng lên object storage.

> [!question]- Người dùng báo bị trừ tiền hai lần
> Tìm theo request id/idempotency key: double click, client retry sau timeout, hay consumer nhận lại job. Sửa gốc bằng idempotency key + unique constraint; hoàn tiền qua đối soát với cổng thanh toán.

> [!question]- Thỉnh thoảng có `502` khi tải thấp
> Kiểm tra keep-alive: app đóng connection idle sớm hơn load balancer. Đặt `keepAliveTimeout` của app lớn hơn idle timeout của proxy. Xem [đường đi của request](./01-backend-overview.md#3-hành-trình-của-một-request).

> [!question]- Làm sao biết hệ thống đang khoẻ
> SLI người dùng cảm nhận được: tỉ lệ thành công, latency p95/p99, độ trễ queue. Cảnh báo theo SLO, không chỉ theo CPU.

## Tham khảo

- [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/)
- [Node.js test runner](https://nodejs.org/api/test.html)
- [NestJS Testing](https://docs.nestjs.com/fundamentals/testing)
- [Express error handling](https://expressjs.com/en/guide/error-handling.html)

---

Bài trước: [System design](./08-system-design.md) · Liên quan: [Phỏng vấn API design](../api-design/13-interview-questions.md)
