---
title: "Phỏng vấn monitoring và SRE: câu hỏi và tình huống"
status: done
---

# Phỏng vấn monitoring và SRE: câu hỏi và tình huống

> [!summary] Tóm tắt 30 giây
> - Trọng tâm: ba tín hiệu, golden signals, cardinality, percentile, SLO, alert tốt, xử lý sự cố.
> - Trả lời sự cố theo thứ tự: **ảnh hưởng → giảm thiểu → nguyên nhân → phòng ngừa**.

## Mục lục

- [1. Câu hỏi nhanh](#1-câu-hỏi-nhanh)
- [2. Tình huống](#2-tình-huống)
- [3. Bài thiết kế](#3-bài-thiết-kế)
- [4. Hành vi khi trực](#4-hành-vi-khi-trực)
- [5. Ôn nhanh](#5-ôn-nhanh)
- [Tham khảo](#tham-khảo)

## 1. Câu hỏi nhanh

> [!question]- Bốn golden signals?
> Latency, traffic, errors, saturation.

> [!question]- Cardinality cao gây gì?
> Tốn RAM và đĩa, truy vấn chậm, Prometheus có thể bị OOM. Loại nhãn giá trị không giới hạn.

> [!question]- Đo latency chỉ request thành công hay cả lỗi?
> Tách riêng. Lỗi nhanh làm latency trung bình đẹp giả; lỗi chậm lại kéo nó lên.

> [!question]- Liveness và readiness liên quan gì tới monitoring?
> Chúng là tín hiệu để nền tảng **hành động** (restart, rút traffic), không thay cho cảnh báo. Liveness không nên phụ thuộc DB, nếu không DB lỗi làm restart hàng loạt.

> [!question]- Lấy mẫu trace: head hay tail?
> Head quyết định lúc bắt đầu, rẻ. Tail quyết định sau khi thấy cả trace, giữ được lỗi và chậm, tốn bộ nhớ ở collector.

## 2. Tình huống

### 2.1. Người dùng báo chậm, dashboard toàn màu xanh

Kiểm: dashboard đo ở server, chưa tính DNS, CDN, mạng, frontend; đang xem trung bình thay vì p99; chỉ một nhóm người dùng hoặc route bị; cửa sổ gộp quá rộng làm mất đỉnh. Bổ sung: probe bên ngoài, RUM, tách theo route và vùng.

### 2.2. p99 tăng gấp ba, CPU bình thường

```mermaid
flowchart TD
    A["p99 tăng"] --> B{"Trùng deploy hoặc đổi cấu hình?"}
    B -- "có" --> R["Rollback"]
    B -- "không" --> C{"Route nào?"}
    C --> D["Trace các request chậm"]
    D --> E["DB lock hoặc query chậm"]
    D --> F["Pool kết nối hết chỗ"]
    D --> G["Dependency ngoài, retry chồng"]
    D --> H["GC, CPU throttling"]
```

CPU trung bình thấp vẫn có thể bị throttle theo cgroup:

```text
rate(container_cpu_cfs_throttled_periods_total[5m]) / rate(container_cpu_cfs_periods_total[5m])
```

### 2.3. Prometheus tự OOM

```text
topk(10, count by (__name__) ({__name__=~".+"}))     # metric nhiều series nhất (truy vấn nặng)
```

Trang **TSDB Status** trong UI cho cùng thông tin rẻ hơn. Xử lý: bỏ nhãn gây bùng nổ (`metric_relabel_configs` action `labeldrop` hoặc `drop`), đặt `sample_limit`, chia Prometheus theo đội.

### 2.4. Cảnh báo kêu liên tục rồi tự hết

Thêm `for`, dùng tỷ lệ và burn rate, `keep_firing_for` chống nhấp nháy, gom nhóm. Nếu không ai cần làm gì: bỏ.

### 2.5. Cron backup âm thầm không chạy

Không có lỗi nào được sinh ra. Cảnh báo theo **sự vắng mặt**:

```text
time() - backup_last_success_timestamp_seconds > 26 * 3600
or absent(backup_last_success_timestamp_seconds)
```

Và tập khôi phục thử định kỳ.

## 3. Bài thiết kế

**Đề:** giám sát một hệ web gồm LB, API, PostgreSQL, Redis, queue.

| Thành phần | SLI/metric chính | Page khi |
|---|---|---|
| LB | Request, 5xx, latency | Burn rate vượt ngưỡng |
| API | RED theo route | (gộp vào SLO) |
| PostgreSQL | Connection, lag, lock, đĩa | Đĩa sắp đầy, primary chết |
| Redis | Memory, eviction, hit rate | Hết memory với dữ liệu không được mất |
| Queue | Tuổi message cũ nhất, DLQ | Tuổi vượt cam kết |
| Bên ngoài | Probe HTTPS, hạn certificate | Probe lỗi nhiều vị trí |

Thêm: log tập trung có `trace_id`, annotation deploy, runbook, dead man's switch, quyền truy cập và che PII.

## 4. Hành vi khi trực

| ❌ | ✅ |
|---|---|
| Lặng lẽ tự xử lý một mình | Mở kênh sự cố, báo mức độ |
| Sửa nhiều thứ cùng lúc | Một thay đổi, quan sát, ghi lại |
| Tìm nguyên nhân gốc khi người dùng vẫn lỗi | Giảm thiểu trước |
| Xoá log hoặc restart mà không lưu gì | Chụp trạng thái nếu không làm chậm khôi phục |
| Postmortem đổ lỗi cá nhân | Tìm lỗ hổng quy trình và hệ thống |

## 5. Ôn nhanh

| Câu | Một dòng |
|---|---|
| SLO 99.9% trong 30 ngày | 43 phút 12 giây |
| Burn rate 14.4 | 2% budget mỗi giờ |
| Counter | Chỉ tăng, dùng `rate` |
| `up == 0` | Scrape thất bại |
| MTTR | Thời gian khôi phục |
| Toil | Việc tay lặp lại, tự động hoá được |

## Tham khảo

- [SRE Book](https://sre.google/sre-book/table-of-contents/)
- [SRE Workbook](https://sre.google/workbook/table-of-contents/)
- [Prometheus: alerting practices](https://prometheus.io/docs/practices/alerting/)
- [OpenTelemetry sampling](https://opentelemetry.io/docs/concepts/sampling/)

---

← Bài trước: [Grafana, alerting, SLO và xử lý sự cố](03-grafana-alerting-slo.md) | Bài sau: [AWS](../aws/01-aws.md) →
