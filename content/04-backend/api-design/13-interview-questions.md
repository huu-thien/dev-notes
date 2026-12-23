---
title: "Câu hỏi phỏng vấn API design"
status: done
---

# Câu hỏi phỏng vấn API design

> [!summary] Tóm tắt 30 giây
> Bộ câu hỏi tổng hợp và tình huống. Mỗi bài trong thư mục có thêm câu hỏi riêng ở cuối. Cách trả lời tốt: nêu **đánh đổi** và **điều kiện**, không chỉ định nghĩa.

## Mục lục

- [1. Cơ bản](#1-cơ-bản)
- [2. Thiết kế](#2-thiết-kế)
- [3. Tình huống](#3-tình-huống)
- [4. Bài tập thiết kế](#4-bài-tập-thiết-kế)
- [5. Câu hỏi đào sâu](#5-câu-hỏi-đào-sâu)
- [6. Checklist review một endpoint](#6-checklist-review-một-endpoint)

## 1. Cơ bản

> [!question]- Kể các status code hay dùng
> `200` OK, `201` Created, `202` Accepted, `204` No Content, `301` chuyển vĩnh viễn, `302` tạm thời, `304` Not Modified, `400` sai request, `401` chưa xác thực, `403` không đủ quyền, `404` không thấy, `409` xung đột, `422` nội dung không hợp lệ, `429` vượt hạn mức, `500` lỗi server, `502`/`504` lỗi qua proxy, `503` tạm không phục vụ. Xem [HTTP](./01-http.md#4-status-code).

> [!question]- Method nào idempotent
> `GET`, `HEAD`, `OPTIONS`, `TRACE`, `QUERY`, `PUT`, `DELETE`. `POST` và `PATCH` không được đảm bảo.

> [!question]- Path parameter hay query parameter
> Path định danh resource (`/users/1`). Query để lọc, sắp xếp, phân trang, tuỳ chọn cách trả về.

> [!question]- Cookie hay Authorization header
> Cookie `HttpOnly` được browser tự gửi, JS không đọc được, phải chống CSRF. Bearer header không bị CSRF tự động nhưng token nằm trong tầm JS thì XSS lấy được. Xem [Authentication](../auth/01-authentication.md).

> [!question]- OAuth và JWT khác nhau thế nào
> OAuth 2.x là **framework uỷ quyền** cho ứng dụng truy cập tài nguyên mà không biết mật khẩu. JWT là **định dạng token** có chữ ký. JWT thường (JWS) chỉ **ký**, không mã hoá: ai cũng đọc được payload. Đăng nhập bằng OAuth cần thêm OpenID Connect.

## 2. Thiết kế

> [!question]- Over-fetching và under-fetching xử lý trong REST thế nào
> `fields`, `include`, endpoint tổng hợp theo màn hình (BFF). Nếu nhu cầu quá đa dạng thì cân nhắc GraphQL.

> [!question]- Bulk create 1000 bản ghi thiết kế ra sao
> `POST /orders/batch` với giới hạn kích thước. Quyết định **tất cả hoặc không** (một transaction, trả `201`/`422`) hay **từng phần** (trả kết quả từng item; `207` thuộc WebDAV nên nhiều API chỉ dùng `200` với mảng kết quả). Quá lớn thì job bất đồng bộ, `202`. Cần idempotency.

> [!question]- Upload file lớn
> Không đẩy qua API server: cấp **presigned URL** để client tải thẳng lên object storage, multipart/resumable, sau đó xác nhận bằng API và kiểm tra kích thước, loại file phía server.

> [!question]- Soft delete thì GET trả gì
> Thường `404` cho người dùng thường, `410` nếu muốn báo đã xoá vĩnh viễn. Collection mặc định ẩn bản ghi đã xoá.

> [!question]- Phân biệt authentication và authorization ở tầng nào trong NestJS
> Guard xác thực gắn user vào request, guard quyền kiểm role. Quyền trên **từng object** kiểm ở service hoặc trong câu truy vấn.

## 3. Tình huống

> [!question]- Client than API chậm, bạn làm gì
> Đo trước: p50/p95/p99, trace một request (DNS, TLS, server, query, serialize, payload). Sửa theo số liệu: index và N+1, payload và nén, cache, song song hoá các call độc lập, chuyển việc nặng sang queue.

> [!question]- Sau deploy, app mobile cũ crash
> Breaking change. Rollback hoặc khôi phục field cũ. Phòng: contract test, so sánh OpenAPI trong CI, chỉ thay đổi theo kiểu cộng thêm, deprecate có lộ trình.

> [!question]- Người dùng thấy đơn hàng của người khác
> Kiểm tra phân quyền object (BOLA), cache dùng chung thiếu `private`/`Vary`, biến toàn cục giữ state theo request trong singleton service.

> [!question]- Đối tác báo nhận webhook hai lần
> Đúng theo thiết kế at-least-once. Hướng dẫn họ chống trùng theo event id, và kiểm tra bên mình có timeout quá ngắn hay worker chạy lại job.

> [!question]- API đăng nhập bị dò mật khẩu
> Rate limit theo IP và theo tài khoản, độ trễ tăng dần, phát hiện mật khẩu đã lộ, MFA, thông báo đăng nhập lạ. Thông điệp lỗi không tiết lộ email có tồn tại hay không.

## 4. Bài tập thiết kế

**Đề**: thiết kế API đặt vé xem phim.

> [!question]- Gợi ý lời giải
> ```text
> GET    /showtimes?movieId=&date=&cursor=
> GET    /showtimes/{id}/seats
> POST   /showtimes/{id}/holds        giữ ghế 10 phút, 201, Idempotency-Key
> POST   /bookings                    từ holdId, 201
> POST   /bookings/{id}/payments      202 nếu cổng xử lý bất đồng bộ
> DELETE /holds/{id}
> POST   /webhooks/payments           callback từ cổng thanh toán
> ```
> Điểm cần nói: hai người cùng chọn một ghế giải quyết bằng unique constraint `(showtime_id, seat_id)` và trả `409`; hold có hạn dùng; thanh toán idempotent; cập nhật sơ đồ ghế bằng SSE; lỗi theo Problem Details; rate limit endpoint giữ ghế.

## 5. Câu hỏi đào sâu

> [!question]- Thiết kế API xoá hàng loạt
> `DELETE` với body không có ngữ nghĩa chuẩn, nên dùng `POST /items/batch-delete` hoặc job `202`. Giới hạn số ID, nói rõ kết quả từng phần, kiểm quyền từng ID, idempotent.

> [!question]- Client gửi field không khai báo thì sao
> Bỏ qua (dễ tiến hoá) hoặc từ chối (bắt lỗi gõ sai). Dù chọn gì cũng không được gán thẳng vào entity (mass assignment).

> [!question]- Đồng bộ dữ liệu cho client offline
> Cursor theo "thời điểm thay đổi" ổn định (sequence), trả cả bản ghi đã xoá dưới dạng tombstone, client gửi thay đổi kèm ID do mình sinh và version để phát hiện xung đột.

> [!question]- Đa ngôn ngữ và múi giờ
> `Accept-Language` và `Content-Language`, `Vary` tương ứng. Trả thời gian UTC, để client định dạng. Lỗi trả mã ổn định để client tự dịch.

> [!question]- API của bạn gọi 5 service để trả một màn hình, tối ưu thế nào
> Gọi song song những call độc lập, timeout và fallback từng phần, cache phần ít đổi, cân nhắc BFF hoặc read model dựng sẵn.

```ts
// run: fan-out.ts
const call = (name: string, ms: number, fail = false) =>
  new Promise<string>((res, rej) => setTimeout(() => (fail ? rej(new Error(name)) : res(name)), ms));

const results = await Promise.allSettled([call('profile', 10), call('orders', 20), call('ads', 5, true)]);
console.log(results.map((r) => (r.status === 'fulfilled' ? r.value : 'fallback')).join()); // profile,orders,fallback
```

> [!question]- Làm sao phát hiện endpoint có thể xoá
> Log theo route và client (API key, user agent), đánh dấu `Deprecation`/`Sunset`, liên hệ client còn gọi, thử tắt tạm có kiểm soát (brownout) trước khi xoá.

> [!question]- Khi nào trả 202 thay vì 201
> `201` khi resource đã được tạo xong. `202` khi mới nhận yêu cầu, chưa chắc thành công: phải cho client cách theo dõi.

> [!question]- Bảo vệ API công khai thế nào
> TLS, xác thực (API key hoặc OAuth), phân quyền theo object và field, validate schema, rate limit và quota, giới hạn kích thước, không lộ lỗi nội bộ, audit log, kiểm kê phiên bản API cũ còn chạy.

## 6. Checklist review một endpoint

| Mục | Câu hỏi |
|---|---|
| URL, method | Đúng ngữ nghĩa, nhất quán với phần còn lại |
| Input | Có schema, giới hạn kích thước, whitelist sort/filter |
| Quyền | Kiểm ở mức object |
| Output | Không lộ field nội bộ, danh sách có phân trang |
| Lỗi | Problem Details, đúng status |
| Ghi | Idempotent hoặc có key, chống ghi đè |
| Cache | `Cache-Control` rõ ràng |
| Vận hành | Timeout, rate limit, log, metric |
| Tài liệu | Có trong OpenAPI, không breaking |

## Tham khảo

- [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110)
- [OWASP API Security Top 10](https://owasp.org/API-Security/)

---

Bài trước: [Webhook](./12-webhooks.md) · Bài sau: [Authentication](../auth/01-authentication.md)
