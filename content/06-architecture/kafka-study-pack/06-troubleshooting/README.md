---
title: "06 — Troubleshooting"
status: done
---

# 06 — Troubleshooting

> [!summary] Tóm tắt 30 giây
> Chương này là **runbook** khi có sự cố thật. Mỗi bài đi theo cùng trình tự: triệu chứng → nhóm nguyên nhân →
> cách phân biệt → lệnh kiểm tra → sửa ngắn hạn, sửa dài hạn → phòng ngừa. Quy tắc chung: **phân biệt nguyên
> nhân trước, sửa sau**.

## Quy trình chung

1. Ghi lại triệu chứng và **thời điểm bắt đầu**.
2. Hỏi "cái gì vừa đổi?": deploy, config, traffic, hạ tầng.
3. Kiểm tra sức khoẻ cluster trước (offline, under-min-ISR, disk). Cluster hỏng thì đừng debug client.
4. Mở bài tương ứng bên dưới.
5. Đổi **một thứ một lần**, đo lại.
6. Sau sự cố: thêm alert và sửa thiết kế.

```bash
kafka-topics.sh --bootstrap-server localhost:9092 --describe --unavailable-partitions
kafka-topics.sh --bootstrap-server localhost:9092 --describe --under-min-isr-partitions
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group <group>
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group <group> --state
```

## Triệu chứng → bài

| Triệu chứng | Bài |
|---|---|
| Lag tăng, chưa rõ vì sao | [High consumer lag](01-high-consumer-lag.md) |
| Một partition hoặc consumer luôn nặng hơn hẳn | [Hot partitions](02-hot-partitions.md) |
| Nghi mất message, hoặc xử lý trùng | [Message loss và duplicates](03-message-loss-duplicates.md) |
| Gửi chậm, xử lý chậm, latency end-to-end cao | [Slow producer / consumer](04-slow-producer-slow-consumer.md) |
| Group rebalance liên tục | [Rebalance storms](05-rebalance-storms.md) |
| Lỗi deserialize, registry từ chối schema | [Schema và serialization](06-schema-and-serialization-errors.md) |

Đang on-call và không biết bắt đầu từ đâu: đọc [High consumer lag](01-high-consumer-lag.md). Lag là triệu chứng
bề mặt phổ biến nhất, còn gốc rễ thường nằm ở một trong các bài còn lại.

## Điều hướng

- ⬅️ Chương trước: [05 — Operations](../05-operations/README.md)
- ➡️ Chương sau: [07 — Patterns và anti-patterns](../07-patterns-and-anti-patterns/README.md)
