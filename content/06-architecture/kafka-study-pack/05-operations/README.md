---
title: "05 — Operations"
status: done
---

# 05 — Operations

> [!summary] Tóm tắt 30 giây
> Chương này trả lời: **làm sao giữ một cluster Kafka (4.4, KRaft) sống khoẻ trong production** — ước lượng tài
> nguyên, scale đúng chiều, giám sát, hiểu lag/backpressure, phục hồi sau sự cố, bảo mật và nâng cấp.
> Thiết kế đúng là điều kiện cần, vận hành đúng mới là điều kiện đủ.

## Vì sao operations là chỗ nhiều team thất bại

| Sai lầm | Hậu quả | Bài liên quan |
|---|---|---|
| Sizing theo producer TPS, quên RF và số consumer group | Hết disk hoặc bão hoà network | [01](01-capacity-planning.md) |
| Thấy lag là thêm consumer, thấy chậm là thêm broker | Tốn tiền mà nút thắt còn nguyên | [02](02-scaling.md) |
| Dashboard chỉ có average và tổng lag | Không thấy hot partition, không thấy ISR co lại | [03](03-monitoring-and-alerting.md) |
| Coi mọi lag là bug của consumer | Debug sai chỗ | [04](04-backpressure-lag-and-throughput.md) |
| Nghĩ "có replication thì không sao" | Bất ngờ vì catch-up, gián đoạn, hoặc mất dữ liệu do cấu hình | [05](05-failures-and-recovery.md) |
| Coi mạng nội bộ là đủ an toàn | Bật security muộn rất đau | [06](06-security-authentication-authorization-encryption.md) |
| Coi upgrade như cập nhật package | Không rollback được | [07](07-upgrades-and-compatibility.md) |

## Thứ tự đọc

1. [Capacity planning](01-capacity-planning.md) — ước lượng disk, network, memory, partition.
2. [Scaling](02-scaling.md) — thêm broker, partition hay consumer, và reassignment.
3. [Monitoring và alerting](03-monitoring-and-alerting.md) — metric thật, alert có hành động.
4. [Backpressure, lag và throughput](04-backpressure-lag-and-throughput.md) — **bài xương sống**, vì phần lớn
   vấn đề khác biểu hiện ra ngoài dưới dạng lag.
5. [Failures và recovery](05-failures-and-recovery.md) — từng loại sự cố, cái gì tự phục hồi.
6. [Security](06-security-authentication-authorization-encryption.md) — TLS, SASL, ACL, quota.
7. [Upgrades và compatibility](07-upgrades-and-compatibility.md) — rolling upgrade KRaft, `metadata.version`.

Đang chuẩn bị on-call hoặc phỏng vấn: đọc bài 3 và 4 trước, rồi sang
[06 — Troubleshooting](../06-troubleshooting/README.md).

## Điều hướng

- ⬅️ Chương trước: [04 — Ecosystem](../04-ecosystem/README.md)
- ➡️ Chương sau: [06 — Troubleshooting](../06-troubleshooting/README.md)
