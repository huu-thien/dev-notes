---
title: "Grafana, alerting, SLO và xử lý sự cố"
status: done
---

# Grafana, alerting, SLO và xử lý sự cố

> [!summary] Tóm tắt 30 giây
> - **Grafana** hiển thị từ nhiều data source; quản dashboard bằng code (provisioning, Git Sync).
> - **Alertmanager** gom, khử trùng, định tuyến, tắt tiếng cảnh báo.
> - **SLI** là số đo, **SLO** là mục tiêu, **SLA** là cam kết có chế tài. `error budget = 1 - SLO`.
> - Page theo **burn rate** nhiều cửa sổ, không theo ngưỡng tức thời.
> - Grafana bản mới: **13.4** (12/2026); 13.0 đã đưa dynamic dashboards và Git Sync lên GA.

## Mục lục

- [1. Grafana](#1-grafana)
- [2. Alerting](#2-alerting)
- [3. SLI, SLO, error budget](#3-sli-slo-error-budget)
- [4. Burn rate alert](#4-burn-rate-alert)
- [5. Xử lý sự cố](#5-xử-lý-sự-cố)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Grafana

| Thành phần | Vai trò |
|---|---|
| Data source | Prometheus, Loki, Tempo, SQL, CloudWatch... |
| Dashboard, panel | Trực quan hoá |
| Variable | Chọn `environment`, `service` trên đầu trang |
| Explore | Truy vấn ad-hoc khi điều tra |
| Alerting | Alert rule do Grafana đánh giá |

Provisioning bằng file:

```yaml
# provisioning/datasources/ds.yml
apiVersion: 1
datasources:
  - name: Prometheus
    type: prometheus
    access: proxy
    url: http://prometheus:9090
    isDefault: true
```

Thử nhanh bằng Compose:

```yaml
services:
  prometheus:
    image: prom/prometheus:v3.13.7
    volumes: ["./prometheus.yml:/etc/prometheus/prometheus.yml:ro"]
    ports: ["127.0.0.1:9090:9090"]
  grafana:
    image: grafana/grafana:13.4.1
    environment:
      GF_SECURITY_ADMIN_PASSWORD__FILE: /run/secrets/grafana_admin
    secrets: [grafana_admin]
    volumes: ["./provisioning:/etc/grafana/provisioning:ro"]
    ports: ["127.0.0.1:3000:3000"]
secrets:
  grafana_admin:
    file: ./grafana_admin.txt    # không commit
```

Nâng lên 13: lệnh `grafana-cli`/`grafana-server` thay bằng `grafana cli`/`grafana server`, plugin Image Renderer kiểu cũ bị bỏ, API theo ID số bị tắt mặc định. Sao lưu database của Grafana trước khi nâng và dùng bản vá mới nhất (13.0.0 có lỗi migration với Git Sync).

### 1.1. Dashboard dùng được

```mermaid
flowchart TD
    A["Tổng quan: SLO, lỗi, latency, traffic"] --> B["Theo service: RED, dependency"]
    B --> C["Tài nguyên: USE theo instance"]
    C --> D["Log và trace của khoảng thời gian đó"]
```

Đánh dấu thời điểm deploy trên đồ thị (annotation). Ghi đơn vị, đặt trục từ 0 cho tỷ lệ, tránh quá nhiều panel.

## 2. Alerting

### 2.1. Prometheus Alertmanager

```yaml
# alertmanager.yml
route:
  receiver: default
  group_by: [alertname, service]
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 4h
  routes:
    - matchers: ['severity="page"']
      receiver: oncall
    - matchers: ['severity="ticket"']
      receiver: tickets

receivers:
  - name: default
  - name: oncall
    pagerduty_configs:
      - routing_key_file: /etc/alertmanager/pd_key
  - name: tickets
    webhook_configs:
      - url: https://hooks.example.com/tickets

inhibit_rules:
  - source_matchers: ['alertname="ClusterDown"']
    target_matchers: ['severity="ticket"']
    equal: [cluster]
```

| Khái niệm | Tác dụng |
|---|---|
| Grouping | 50 instance lỗi thành một thông báo |
| Inhibition | Sự cố lớn đè cảnh báo con |
| Silence | Tắt tạm khi bảo trì, có hạn |
| `repeat_interval` | Nhắc lại khi chưa xử lý |

Alert của Grafana phù hợp khi điều kiện lấy từ nhiều nguồn; rule Prometheus sống cùng code và vẫn chạy khi Grafana hỏng. Chọn một nơi làm chính.

### 2.2. Cảnh báo tốt

Mỗi page phải: **khẩn cấp, ảnh hưởng người dùng, cần người hành động**, có runbook. Cảnh báo không ai làm gì thì xoá hoặc hạ xuống ticket.

```text
Runbook mẫu
- Ý nghĩa và ảnh hưởng
- Dashboard, truy vấn log cần mở
- Các bước kiểm tra theo thứ tự
- Cách giảm thiểu (rollback, scale, tắt flag)
- Khi nào và gọi ai để leo thang
```

## 3. SLI, SLO, error budget

| Thuật ngữ | Ví dụ |
|---|---|
| SLI | Tỷ lệ request thành công và dưới 300 ms |
| SLO | 99.9% trong 30 ngày |
| SLA | Dưới 99.5% thì hoàn tiền |
| Error budget | 0.1% request được phép xấu |

| SLO | Thời gian hỏng hoàn toàn cho phép trong 30 ngày |
|---|---|
| 99% | 7 giờ 12 phút |
| 99.9% | 43 phút 12 giây |
| 99.95% | 21 phút 36 giây |
| 99.99% | 4 phút 19 giây |

- SLI viết dạng `sự kiện tốt / tổng sự kiện hợp lệ`.
- SLO thấp hơn 100%: 100% là không thể và làm mọi thay đổi bị cấm.
- SLA lỏng hơn SLO nội bộ.
- Còn budget thì phát hành nhanh; cạn thì ưu tiên độ ổn định. Cần thoả thuận trước với bên sản phẩm.

Chuỗi phụ thuộc nối tiếp làm giảm availability: hai thành phần 99.9% cho tối đa khoảng 99.8%.

## 4. Burn rate alert

**Burn rate** = tỷ lệ lỗi hiện tại / tỷ lệ cho phép. Burn rate 1 nghĩa là tiêu hết budget đúng sau 30 ngày; 14.4 nghĩa là tiêu 2% budget trong 1 giờ.

| Mức | Cửa sổ dài | Cửa sổ ngắn | Burn rate | Budget đã mất |
|---|---|---|---|---|
| Page | 1h | 5m | 14.4 | 2% |
| Page | 6h | 30m | 6 | 5% |
| Ticket | 3d | 6h | 1 | 10% |

Cửa sổ dài tránh báo vì nhiễu, cửa sổ ngắn để tắt nhanh khi đã hết lỗi.

```yaml
groups:
  - name: slo-api
    rules:
      - alert: ApiErrorBudgetFastBurn
        expr: |
          (
            sum(rate(http_requests_total{job="api",status=~"5.."}[1h]))
              / sum(rate(http_requests_total{job="api"}[1h])) > 14.4 * 0.001
          )
          and
          (
            sum(rate(http_requests_total{job="api",status=~"5.."}[5m]))
              / sum(rate(http_requests_total{job="api"}[5m])) > 14.4 * 0.001
          )
        labels: { severity: page }
```

Dịch vụ ít traffic: một lỗi đã đủ vượt ngưỡng; cần thêm điều kiện số request tối thiểu hoặc probe giả lập.

## 5. Xử lý sự cố

```mermaid
flowchart LR
    D["Phát hiện"] --> T["Phân loại mức độ"]
    T --> R["Chỉ định incident commander"]
    R --> M["Giảm thiểu trước"]
    M --> V["Xác nhận phục hồi"]
    V --> P["Postmortem không đổ lỗi"]
    P --> A["Việc khắc phục có chủ và hạn"]
```

| Vai trò | Việc |
|---|---|
| Incident commander | Điều phối, quyết định |
| Người xử lý | Điều tra, sửa |
| Truyền thông | Cập nhật bên liên quan theo nhịp cố định |

Postmortem gồm: ảnh hưởng, dòng thời gian, nguyên nhân (thường nhiều yếu tố), điều gì giúp/cản, hành động. Hỏi "hệ thống nào cho phép lỗi này", không hỏi "ai".

Đo: MTTD (phát hiện), MTTA (nhận), MTTR (khôi phục).

## 6. Lỗi thường gặp

❌ Hàng trăm cảnh báo mỗi ngày, người trực tắt thông báo.

✅ Rà định kỳ, page theo SLO.

❌ Đặt SLO 99.99% cho dịch vụ phụ thuộc bên thứ ba 99.9%.

✅ SLO dựa trên khả năng thật và nhu cầu người dùng.

❌ Mở Grafana ra Internet với mật khẩu mặc định.

✅ SSO, mạng riêng, cập nhật bản vá.

❌ Silence không thời hạn rồi quên.

✅ Silence có hạn và ghi lý do.

## 7. Câu hỏi phỏng vấn

> [!question]- SLI, SLO, SLA?
> Số đo, mục tiêu nội bộ, hợp đồng với khách kèm chế tài.

> [!question]- Error budget dùng làm gì?
> Cân bằng tốc độ phát hành và độ ổn định bằng con số hai bên đã đồng ý.

> [!question]- Vì sao dùng hai cửa sổ trong burn rate alert?
> Vừa tránh báo giả vừa tắt nhanh sau khi phục hồi.

## Tham khảo

- [Grafana docs](https://grafana.com/docs/grafana/latest/)
- [What's new in Grafana 13.0](https://grafana.com/docs/grafana/latest/whatsnew/whats-new-in-v13-0/)
- [Alertmanager configuration](https://prometheus.io/docs/alerting/latest/configuration/)
- [SRE Workbook: Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/)
- [SRE Book: Service Level Objectives](https://sre.google/sre-book/service-level-objectives/)
- [SRE Book: Postmortem Culture](https://sre.google/sre-book/postmortem-culture/)

---

← Bài trước: [Prometheus và PromQL](02-prometheus.md) | Bài sau: [Phỏng vấn monitoring và SRE: câu hỏi và tình huống](04-monitoring-interview.md) →
