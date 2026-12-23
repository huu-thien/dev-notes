---
title: "Câu hỏi phỏng vấn Logging và Observability"
status: done
---

# Câu hỏi phỏng vấn Logging và Observability

> [!summary] Tóm tắt 30 giây
> Trả lời bằng tình huống: thấy gì, đo gì, khoanh vùng thế nào.

## Mục lục

- [1. Logging](#1-logging)
- [2. Ngữ cảnh và bảo mật](#2-ngữ-cảnh-và-bảo-mật)
- [3. Vận hành](#3-vận-hành)
- [4. Câu hỏi đào sâu](#4-câu-hỏi-đào-sâu)
- [5. Tình huống](#5-tình-huống)
- [6. Tìm lỗi](#6-tìm-lỗi)

## 1. Logging

> [!question]- Logs, metrics, traces khác nhau?
> Sự kiện chi tiết, số tổng hợp, hành trình request. [Chi tiết](01-logging.md).

> [!question]- Structured logging là gì?
> Log dạng field (JSON) để lọc và tổng hợp bằng máy.

> [!question]- Level nào cho lỗi validate của client?
> `info` hoặc `debug`: hệ thống hoạt động đúng. Tỉ lệ tăng bất thường thì theo dõi bằng metric.

> [!question]- Pino hay Winston?
> Pino khi cần JSON nhanh, ít cấu hình; Winston khi cần transport/format đa dạng hoặc codebase đã dùng.

> [!question]- `JSON.stringify(new Error('x'))` ra gì?
> `{}`, vì thuộc tính của Error không enumerable. Dùng serializer (`{ err }` trong Pino).

## 2. Ngữ cảnh và bảo mật

> [!question]- Làm sao mọi log có request ID mà không truyền tham số?
> `AsyncLocalStorage`. [Chi tiết](03-request-context.md).

> [!question]- Vì sao biến toàn cục không dùng được?
> Request khác ghi đè trong lúc đang `await`.

> [!question]- Không được log gì?
> Mật khẩu, token, cookie, khoá, số thẻ, PII thừa. [Chi tiết](04-sensitive-data.md).

> [!question]- Log injection?
> Input chứa xuống dòng giả mạo bản ghi. JSON và validate chặn được.

## 3. Vận hành

> [!question]- p99 là gì?
> 99% request nhanh hơn giá trị đó.

> [!question]- High cardinality là gì?
> Label có quá nhiều giá trị khiến số chuỗi thời gian bùng nổ.

> [!question]- Sampling trace thế nào?
> Head sampling rẻ; tail sampling giữ được trace lỗi và chậm.

> [!question]- Liveness có nên kiểm DB?
> Không, tránh restart hàng loạt.

## 4. Câu hỏi đào sâu

> [!question]- Counter reset khi restart, tính tổng thế nào?
> `rate()` và `increase()` của Prometheus nhận biết reset.

> [!question]- Vì sao dùng route mẫu thay URL thật làm label?
> URL chứa ID tạo vô số chuỗi thời gian.

> [!question]- SLO 99,9% cho phép bao nhiêu downtime một tháng 30 ngày?
> Khoảng 43 phút.

> [!question]- Head sampling 1% thì tìm lỗi của một user cụ thể ra sao?
> Có thể trace đó không được giữ. Dùng log theo request ID, hoặc tail sampling giữ mọi trace lỗi.

> [!question]- Graceful shutdown mà vẫn có request bị rớt?
> Load balancer chưa kịp rút pod khi app đã đóng. Cần khoảng chờ sau khi báo chưa sẵn sàng, và thời hạn kill đủ dài.

> [!question]- Ghi log đồng bộ hay bất đồng bộ?
> Bất đồng bộ nhanh hơn nhưng có thể mất vài dòng khi process chết đột ngột; phải flush khi tắt.

## 5. Tình huống

> [!question]- 2 giờ sáng API trả 500 tăng vọt, bạn làm gì?
> Xác nhận phạm vi trên dashboard (route, version, thời điểm), đối chiếu deploy gần nhất, rollback nếu trùng. Mở trace của request lỗi để tìm span hỏng, đọc log theo trace ID. Giảm thiệt hại trước, tìm nguyên nhân gốc sau, rồi viết postmortem không đổ lỗi.

> [!question]- Endpoint chậm dần sau vài giờ?
> Xem heap và GC (memory leak), event loop delay, pool kết nối DB, độ dài queue. Lấy heap snapshot để so sánh, coi snapshot là dữ liệu nhạy cảm.

> [!question]- Chi phí log tăng gấp ba?
> Thống kê theo service và message, hạ level, bỏ log health check, sampling log thành công, rút retention, chuyển đếm số sang metric.

## 6. Tìm lỗi

```ts
app.use((req, res, next) => {
  console.log(req.headers, req.body);
  next();
});
```

> [!question]- Có vấn đề gì?
> Ghi cả `Authorization`, cookie, mật khẩu; không có level, request ID, status hay thời gian xử lý; không phải JSON chuẩn.

## Tham khảo

- [OpenTelemetry: Observability primer](https://opentelemetry.io/docs/concepts/observability-primer/)

---

← [Alerting, SLO và health check](08-alerting-and-health-checks.md)
