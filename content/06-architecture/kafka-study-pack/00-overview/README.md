---
title: "00. Overview"
status: done
---

# 00. Overview

> [!summary] Tóm tắt 30 giây
> Trả lời các câu hỏi lớn trước khi vào chi tiết: Kafka là gì, khi nào nên và không nên dùng, và các khái niệm nối với nhau ra sao.

## Thứ tự đọc

| # | Bài | Câu hỏi nó trả lời |
|---|---|---|
| 0 | [Cách dùng pack](00-how-to-use-this-pack.md) | Đọc theo lộ trình nào, dựng môi trường thử ra sao |
| 1 | [Kafka là gì](01-what-is-kafka.md) | Log khác queue ở đâu |
| 2 | [Khi nào nên dùng](02-when-to-use-kafka.md) | Bài toán nào hợp, trả giá gì |
| 3 | [Khi nào không nên dùng](03-when-not-to-use-kafka.md) | Dấu hiệu quá tay, phương án đơn giản hơn |
| 4 | [Mental model tổng thể](04-kafka-core-mental-model.md) | Partition, ISR, group, offset, retention nối với nhau thế nào |

Nếu chỉ đọc một bài, đọc [Mental model tổng thể](04-kafka-core-mental-model.md). Mọi chương sau dựa trên nó.

## Vì sao không nên bỏ qua

Các hiểu lầm như coi Kafka là queue, tưởng có thứ tự toàn cục, tưởng exactly-once là mặc định thường hình thành từ buổi đầu. Chúng dẫn tới code gọi đúng API nhưng chọn key, partition và cam kết độ tin cậy sai.

## Điều hướng

- ← Trước: [Mục lục pack](../README.md)
- → Sau: [01. Foundation](../01-foundation/README.md)
