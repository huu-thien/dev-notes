---
title: "Câu hỏi phỏng vấn Logging và Observability"
status: done
---

# Câu hỏi phỏng vấn Logging và Observability

> [!summary] Tóm tắt
> Trả lời bằng cơ chế và tình huống: thấy gì, đo gì, khoanh vùng thế nào, đánh đổi gì.

## Mục lục

- [1. Logging](#1-logging)
- [2. Context và bảo mật](#2-context-và-bảo-mật)
- [3. Vận hành](#3-vận-hành)
- [4. Câu hỏi đào sâu](#4-câu-hỏi-đào-sâu)
- [5. Tình huống](#5-tình-huống)
- [6. Tìm lỗi](#6-tìm-lỗi)

## 1. Logging

> [!question]- Logs, metrics, traces khác nhau?
> Log là từng event chi tiết, dung lượng tăng theo traffic. Metric là số aggregate, dung lượng theo số tổ hợp label. Trace là cây span của một request, cho biết thời gian nằm ở đâu. [Chi tiết](01-logging.md).

> [!question]- Structured logging là gì?
> Log dạng field (JSON) với tên và type ổn định, để filter và aggregate bằng máy.

> [!question]- Level nào cho lỗi validate của client?
> `info` hoặc `debug`: hệ thống hoạt động đúng. Tỉ lệ tăng bất thường thì theo dõi bằng metric.

> [!question]- Pino hay Winston?
> Pino khi log nhiều và muốn ít overhead mỗi dòng, JSON sẵn; Winston khi cần transport/format đa dạng hoặc codebase đã dùng.

> [!question]- `JSON.stringify(new Error('x'))` ra gì?
> `{}`, vì `message` và `stack` không enumerable. Dùng serializer (`{ err }` trong Pino).

## 2. Context và bảo mật

> [!question]- Làm sao mọi log có request ID mà không truyền tham số?
> `AsyncLocalStorage`: middleware gọi `run(store, next)`, mỗi việc async tạo ra bên trong chụp context đó và được khôi phục khi chạy. [Chi tiết](03-request-context.md).

> [!question]- Vì sao biến toàn cục không dùng được?
> Request khác ghi đè trong lúc đang `await`.

> [!question]- Không được log gì?
> Password, token, cookie, key, số thẻ, PII thừa. [Chi tiết](04-sensitive-data.md).

> [!question]- Log injection?
> Input chứa xuống dòng giả mạo record. JSON escape giữ được cấu trúc dòng; vẫn cần giới hạn độ dài và escape khi hiển thị.

## 3. Vận hành

> [!question]- p99 là gì?
> 99% request nhanh hơn hoặc bằng giá trị đó; 1% chậm hơn.

> [!question]- High cardinality là gì?
> Label có quá nhiều giá trị khiến số time series (Prometheus) hay stream (Loki) bùng nổ.

> [!question]- Sampling trace thế nào?
> Head sampling rẻ, quyết định trước khi biết kết quả; tail sampling giữ được trace lỗi và chậm, tốn memory ở Collector.

> [!question]- Liveness có nên kiểm DB?
> Không: restart không sửa được DB, và mọi pod restart cùng lúc.

## 4. Câu hỏi đào sâu

> [!question]- Counter reset khi restart, tính tổng thế nào?
> `rate()` và `increase()` coi giá trị giảm là reset và cộng tiếp từ 0. Vì vậy phải `rate` từng series trước rồi mới `sum`.

> [!question]- p99 trên dashboard bị "kẹt" đúng bằng bucket lớn nhất, vì sao?
> Quantile rơi vào bucket `+Inf`, `histogram_quantile` trả ranh giới hữu hạn lớn nhất. Thêm bucket cao hơn.

> [!question]- Vì sao dùng route pattern thay URL thật làm label?
> URL chứa ID tạo vô số time series.

> [!question]- SLO 99,9% cho phép bao nhiêu downtime một tháng 30 ngày?
> Khoảng 43 phút.

> [!question]- Head sampling 1% thì tìm lỗi của một user cụ thể ra sao?
> Có thể trace đó không được giữ. Dùng log theo request/trace ID (log không bị sample theo trace), hoặc tail sampling giữ mọi trace lỗi.

> [!question]- Trace bị đứt thành nhiều trace rời, nguyên nhân?
> Không propagate `traceparent` qua một chặng (queue, client không được instrument), mất context trong process (callback đăng ký ngoài span), hoặc SDK nạp sau khi app đã import module.

> [!question]- Graceful shutdown mà vẫn có request bị rớt?
> Load balancer cập nhật song song với `SIGTERM`, chưa kịp rút pod khi app đã đóng. Cần khoảng chờ trước `server.close()` và grace period đủ dài.

> [!question]- Ghi log sync hay async?
> Sync chặn event loop khi đích chậm. Async không chặn nhưng buffer trong memory: phình khi đích chậm và mất khi process bị `SIGKILL`/OOM. Trong Node, stdout sync hay async còn tuỳ đích và OS. [Chi tiết](01-logging.md#3-console-và-stream).

## 5. Tình huống

> [!question]- 2 giờ sáng API trả 500 tăng vọt, bạn làm gì?
> Xác nhận phạm vi trên dashboard (route, version, thời điểm), đối chiếu deploy gần nhất, rollback nếu trùng. Mở trace của request lỗi để tìm span hỏng, đọc log theo trace ID. Giảm thiệt hại trước, tìm root cause sau, rồi viết postmortem blameless.

> [!question]- Endpoint chậm dần sau vài giờ?
> Xem heap và GC (memory leak, buffer log hoặc queue phình), event loop delay, connection pool DB, độ dài queue. Lấy heap snapshot để so sánh, coi snapshot là dữ liệu nhạy cảm.

> [!question]- Dashboard log thiếu dòng đúng lúc traffic cao?
> Kiểm tra từng chặng: buffer/`non-blocking` mode bỏ log, file bị rotate trước khi agent đọc kịp, agent hoặc storage từ chối (rate limit, mapping conflict). Xem metric drop và retry của agent. [Pipeline](05-centralized-logging.md#1-pipeline).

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
> Ghi cả `Authorization`, cookie, password; không có level, request ID, status hay duration; không phải NDJSON nên pipeline tách thành nhiều dòng rời; format cả body chạy sync trên main thread.

## Tham khảo

- [OpenTelemetry: Observability primer](https://opentelemetry.io/docs/concepts/observability-primer/)

---

← [Alerting, SLO và health check](08-alerting-and-health-checks.md)
