---
title: "Monitoring và observability cho hạ tầng"
status: done
---

# Monitoring và observability cho hạ tầng

> [!summary] Tóm tắt 30 giây
> - **Monitoring** trả lời "có hỏng không"; **observability** giúp trả lời "vì sao", kể cả câu chưa nghĩ trước.
> - Ba tín hiệu chính: **metric, log, trace**; thêm profile.
> - Đo theo khung: **Four Golden Signals**, **RED** (dịch vụ), **USE** (tài nguyên).
> - Cảnh báo theo **triệu chứng người dùng thấy**, nguyên nhân để trên dashboard.
> - Stack phổ biến: OpenTelemetry → Prometheus, Loki, Tempo → Grafana, Alertmanager.

## Mục lục

- [1. Ba tín hiệu](#1-ba-tín-hiệu)
- [2. Đo cái gì](#2-đo-cái-gì)
- [3. Trung bình và percentile](#3-trung-bình-và-percentile)
- [4. Cardinality](#4-cardinality)
- [5. Giám sát bên trong và bên ngoài](#5-giám-sát-bên-trong-và-bên-ngoài)
- [6. Chi phí và lưu giữ](#6-chi-phí-và-lưu-giữ)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

Cách ghi log, metric, trace **trong code** nằm ở [logging](../../04-backend/logging/01-logging.md). Bài này nói về phía hạ tầng.

## 1. Ba tín hiệu

| | Metric | Log | Trace |
|---|---|---|---|
| Là gì | Số theo thời gian | Sự kiện rời rạc | Đường đi của một request |
| Chi phí | Thấp, theo số series | Cao, theo dung lượng | Cao, thường lấy mẫu |
| Trả lời | Bao nhiêu, xu hướng | Chuyện gì xảy ra | Chậm ở đâu |
| Cảnh báo | Tốt nhất | Được | Ít dùng |

Liên kết chúng bằng nhãn chung (`service`, `environment`, `version`) và `trace_id` trong log, exemplar trên metric.

```mermaid
flowchart LR
    APP["App (OpenTelemetry SDK)"] --> COL["OTel Collector hoặc Grafana Alloy"]
    EXP["Exporter: node, cAdvisor, DB"] --> PROM["Prometheus"]
    COL --> PROM
    COL --> LOKI["Loki (log)"]
    COL --> TEMPO["Tempo (trace)"]
    PROM --> AM["Alertmanager"]
    PROM --> G["Grafana"]
    LOKI --> G
    TEMPO --> G
    AM --> ON["On-call"]
```

**OpenTelemetry** là chuẩn trung lập để sinh và chuyển telemetry (OTLP), tránh khoá vào một nhà cung cấp.

> [!warning] Promtail đã hết vòng đời
> Promtail (agent đẩy log vào Loki) EOL ngày 02/03/2026. Thay bằng **Grafana Alloy** (có công cụ chuyển cấu hình) hoặc OpenTelemetry Collector.

## 2. Đo cái gì

| Khung | Đối tượng | Gồm |
|---|---|---|
| **Four Golden Signals** | Dịch vụ | Latency, Traffic, Errors, Saturation |
| **RED** | Dịch vụ request | Rate, Errors, Duration |
| **USE** | Tài nguyên | Utilization, Saturation, Errors |

| Tài nguyên | Utilization | Saturation | Errors |
|---|---|---|---|
| CPU | % bận | run queue, PSI, throttling | |
| Memory | đã dùng | swap, OOM, PSI | lỗi phần cứng |
| Disk | % đầy, % busy | độ trễ, hàng đợi | lỗi I/O |
| Network | băng thông | drop, retransmit | lỗi interface |
| Pool kết nối | đang dùng | đang chờ | timeout |

Theo tầng:

| Tầng | Nên có |
|---|---|
| Người dùng | Uptime từ bên ngoài, ngày hết hạn certificate, Web Vitals |
| Dịch vụ | RED theo route, lỗi của dependency |
| Runtime | Event loop lag, GC, pool |
| Container/K8s | CPU throttling, restart, OOMKilled, pod Pending |
| Máy | USE, đĩa sắp đầy, lệch giờ |
| Dữ liệu | Replication lag, connection, lock, backup gần nhất |
| Hàng đợi | Độ sâu, tuổi message cũ nhất |

## 3. Trung bình và percentile

100 request: 99 cái 10 ms, 1 cái 3000 ms. Trung bình khoảng 40 ms, trông ổn; nhưng có người chờ 3 giây.

- Theo dõi **p50, p95, p99** và tỷ lệ request dưới ngưỡng.
- **Không lấy trung bình của percentile** giữa các instance: gộp histogram rồi mới tính.

## 4. Cardinality

Mỗi tổ hợp giá trị nhãn là một **time series** riêng.

```text
series = số giá trị method × route × status × instance
       = 5 × 50 × 8 × 10 = 20 000
thêm user_id (100 000 giá trị) → 2 tỷ
```

❌ Nhãn `user_id`, `email`, `request_id`, URL đầy đủ có ID.

✅ Nhãn có tập giá trị nhỏ; `route="/users/:id"`. Chi tiết theo từng request để ở log và trace.

## 5. Giám sát bên trong và bên ngoài

| | White-box | Black-box |
|---|---|---|
| Nhìn từ | Trong hệ thống (metric, log) | Ngoài, như người dùng |
| Phát hiện | Nguyên nhân, xu hướng | DNS, TLS, CDN, mạng hỏng |

Cần cả hai. Probe nên đặt **ngoài** hạ tầng được giám sát, và hệ giám sát cũng cần được giám sát: một cảnh báo "luôn bật" (**dead man's switch**) gửi tới dịch vụ ngoài, hễ im là có chuyện.

## 6. Chi phí và lưu giữ

| Cách | Tác dụng |
|---|---|
| Lọc và lấy mẫu log, trace | Giảm dung lượng |
| Tail sampling | Giữ trace lỗi và chậm |
| Recording rule, downsampling | Truy vấn dài hạn nhanh |
| Retention theo loại | Log debug ngắn, audit dài |
| Che dữ liệu nhạy cảm ở collector | Không lưu token, PII |

## 7. Lỗi thường gặp

❌ Dashboard đẹp nhưng không ai biết nhìn gì khi có sự cố.

✅ Dashboard theo câu hỏi: người dùng có bị ảnh hưởng không, từ khi nào, thành phần nào.

❌ Cảnh báo "CPU > 80%" đánh thức người lúc nửa đêm dù không ai bị ảnh hưởng.

✅ Page theo tỷ lệ lỗi/latency; CPU để ticket hoặc dashboard.

❌ Chỉ giám sát máy, không giám sát backup, job định kỳ, certificate.

✅ Cảnh báo "lần thành công cuối quá cũ".

❌ Ghi secret vào log.

✅ Che ở nguồn và ở collector.

## 8. Câu hỏi phỏng vấn

> [!question]- Monitoring khác observability?
> Monitoring theo dõi các điều kiện đã biết. Observability là khả năng suy ra trạng thái bên trong từ telemetry đủ giàu ngữ cảnh.

> [!question]- Vì sao p99 quan trọng khi một trang gọi nhiều service?
> Trang gọi 20 service song song, mỗi cái 1% chậm, thì khoảng `1 - 0.99^20 ≈ 18%` lượt tải dính ít nhất một lần chậm.

> [!question]- Khi nào dùng metric, khi nào dùng log?
> Metric để biết và cảnh báo rẻ; log để điều tra chi tiết từng sự kiện.

## Tham khảo

- [Google SRE Book: Monitoring Distributed Systems](https://sre.google/sre-book/monitoring-distributed-systems/)
- [The USE Method](https://www.brendangregg.com/usemethod.html)
- [OpenTelemetry](https://opentelemetry.io/docs/)
- [Grafana Alloy](https://grafana.com/docs/alloy/latest/)
- [Promtail EOL](https://grafana.com/docs/loki/latest/send-data/promtail/)

---

← Bài trước: [Phỏng vấn Terraform: câu hỏi và tình huống](../terraform/03-terraform-interview.md) | Bài sau: [Prometheus và PromQL](02-prometheus.md) →
