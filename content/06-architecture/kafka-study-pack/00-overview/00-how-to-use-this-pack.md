---
title: "Cách dùng Kafka Study Pack"
status: done
---

# Cách dùng Kafka Study Pack

> [!summary] Tóm tắt 30 giây
> - Pack viết theo **Apache Kafka 4.4** (tháng 10/2026): chỉ còn KRaft, không còn ZooKeeper.
> - Ba cách dùng: **học lần đầu** (đọc theo thứ tự), **tra cứu khi làm việc**, **ôn định kỳ**.
> - Chọn lộ trình theo mục tiêu, đừng đọc một mạch từ đầu đến cuối.
> - Nên có một broker chạy ở máy để thử lại các lệnh trong bài.

## Mục lục

- [1. Pack này dùng để làm gì](#1-pack-này-dùng-để-làm-gì)
- [2. Bốn lộ trình](#2-bốn-lộ-trình)
- [3. Bản đồ các chương](#3-bản-đồ-các-chương)
- [4. Đọc một bài cho hiệu quả](#4-đọc-một-bài-cho-hiệu-quả)
- [5. Dựng môi trường thử](#5-dựng-môi-trường-thử)
- [6. Phiên bản và cách đọc ghi chú phiên bản](#6-phiên-bản-và-cách-đọc-ghi-chú-phiên-bản)
- [7. Ghi chú cá nhân](#7-ghi-chú-cá-nhân)
- [8. Lỗi thường gặp khi học](#8-lỗi-thường-gặp-khi-học)
- [9. Câu hỏi tự kiểm tra](#9-câu-hỏi-tự-kiểm-tra)
- [Tham khảo](#tham-khảo)

## 1. Pack này dùng để làm gì

Đây là tài liệu **tham chiếu**, không phải sách đọc một lần. Mục tiêu là đủ sức **thiết kế, vận hành và debug** một hệ thống dùng Kafka, không phải thuộc định nghĩa để thi chứng chỉ.

| Chế độ | Khi nào | Mở gì |
|---|---|---|
| Học lần đầu | Chưa có mental model | Chương 00 → 08 theo số thứ tự |
| Tra cứu khi làm việc | Đang gặp một vấn đề cụ thể | [Troubleshooting](../06-troubleshooting/README.md), [Cheatsheet](../08-learning-aids/01-cheatsheet.md) |
| Ôn định kỳ | Sắp phỏng vấn, sắp thiết kế | [Decision guide](../08-learning-aids/02-decision-guide.md), [Common mistakes](../08-learning-aids/03-common-mistakes.md) |

## 2. Bốn lộ trình

```mermaid
flowchart TD
    Q{"Bạn đang cần gì?"}
    Q -- "Học từ đầu" --> A["00 rồi 01, sau đó 02"]
    Q -- "Thiết kế hệ thống" --> B["00 bài 04, 02, 03"]
    Q -- "Phỏng vấn" --> C["00, 01, 02, 08"]
    Q -- "Đang có sự cố" --> D["06, quay lại 02 để hiểu nguyên nhân"]
```

| Người học | Bắt đầu | Đọc kỹ | Để sau |
|---|---|---|---|
| Mới học Kafka | [What is Kafka](01-what-is-kafka.md) | Chương 00, 01 | 04, 05 |
| Đã dùng, muốn thiết kế tốt hơn | [Mental model](04-kafka-core-mental-model.md) | Chương 02, 03 | Đọc lướt 01 (vẫn nên xem phần ordering và delivery) |
| Chuẩn bị phỏng vấn | [What is Kafka](01-what-is-kafka.md) | Chương 02, 08 | 04 (trừ khi tin tuyển dụng yêu cầu) |
| Đang debug production | [Troubleshooting](../06-troubleshooting/README.md) | Bài internals mà troubleshooting link tới | Phần còn lại |

> [!note] Người dùng Kafka từ lâu
> Nhiều thói quen từ Kafka 2.x đã cũ: ZooKeeper đã bị gỡ ở 4.0, producer mặc định `acks=all` và idempotent từ 3.0, `linger.ms` mặc định là 5 ms từ 4.0, có rebalance protocol mới (KIP-848) và có share group để dùng như queue. Đừng bỏ qua chương 01, 02 chỉ vì "đã biết".

## 3. Bản đồ các chương

| Chương | Trả lời câu hỏi |
|---|---|
| [00 Overview](README.md) | Kafka là gì, khi nào dùng, khi nào không |
| [01 Foundation](../01-foundation/README.md) | Topic, partition, offset, producer, consumer, group, delivery |
| [02 Core internals](../02-core-internals/README.md) | Ghi, đọc, replication, rebalance, storage, transaction |
| [03 Design](../03-design-and-architecture/README.md) | Thiết kế topic, key, schema, retry, so sánh broker |
| [04 Ecosystem](../04-ecosystem/README.md) | Connect, Schema Registry, Streams, ksqlDB, Debezium |
| [05 Operations](../05-operations/README.md) | Capacity, scaling, monitoring, security, upgrade |
| [06 Troubleshooting](../06-troubleshooting/README.md) | Lag, hot partition, mất hoặc trùng message, rebalance storm |
| [07 Patterns](../07-patterns-and-anti-patterns/README.md) | Pattern tốt, anti-pattern, kịch bản kiến trúc |
| [08 Learning aids](../08-learning-aids/README.md) | Cheatsheet, decision guide, câu hỏi phỏng vấn |

Thuật ngữ tra ở [Glossary](../99-glossary.md).

## 4. Đọc một bài cho hiệu quả

1. **Đọc "Tóm tắt 30 giây"** trước. Nếu đã giải thích lại được từng gạch đầu dòng, lướt nhanh phần còn lại.
2. **Đọc phần cơ chế cùng sơ đồ.** Thử tự vẽ lại sơ đồ mà không nhìn.
3. **Với mỗi config**, trả lời bốn câu: nó quyết định hành vi gì, đánh đổi gì, đặt sai thì hỏng kiểu nào, liên quan gì tới mất, trùng hay sai thứ tự.
4. **Với mini scenario**, tự quyết định trước khi đọc kết luận.
5. **Mở câu hỏi phỏng vấn sau cùng** và trả lời thành tiếng trước khi bung đáp án.

## 5. Dựng môi trường thử

Một broker KRaft từ image chính thức của Apache (broker và controller chung một process, chỉ để học):

```bash
docker run -d --name kafka-lab -p 9092:9092 apache/kafka:4.4.0
docker exec -it kafka-lab /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list
```

| Bản phân phối | Lệnh trông như |
|---|---|
| Apache (`apache/kafka`, tarball) | `bin/kafka-topics.sh` |
| Confluent (`confluentinc/cp-kafka`) | `kafka-topics` |

> [!warning] Phần đã chạy thật trong pack
> Lệnh và output trong pack được kiểm chứng trên `confluentinc/cp-kafka:7.8.7` (nền Apache Kafka 3.8, một broker). Tính năng chỉ có từ 4.x (share group, ELR mặc định, DLQ cho share group) được viết theo tài liệu chính thức và **chưa chạy**. Hai lệnh `docker run` ở trên cũng chưa chạy với image 4.4.0.

## 6. Phiên bản và cách đọc ghi chú phiên bản

| Ghi trong bài | Nghĩa |
|---|---|
| "từ 4.0" | Có hoặc đổi mặc định kể từ bản đó |
| "mặc định" | Giá trị của Apache Kafka 4.4. Distro và dịch vụ managed có thể đặt khác |
| "deprecated" | Còn chạy nhưng sẽ bị gỡ, không dùng cho code mới |

Kafka phát hành vài bản mỗi năm. Trước khi quyết định cho production, đối chiếu [Upgrade notes](https://kafka.apache.org/documentation/#upgrade) của đúng bản bạn chạy.

## 7. Ghi chú cá nhân

- Sau mỗi bài, viết 1-2 câu: "Trong hệ thống của tôi, khái niệm này nằm ở đâu?" Không trả lời được thường là mới nhớ định nghĩa.
- Với mỗi quyết định thiết kế thật, ghi: bối cảnh → phương án chọn → thứ đã đánh đổi.
- Khi tự mắc một anti-pattern, đối chiếu với [Anti-patterns](../07-patterns-and-anti-patterns/02-anti-patterns.md).

## 8. Lỗi thường gặp khi học

| ❌ Sai | Hậu quả | ✅ Nên làm |
|---|---|---|
| Đọc một mạch, không thử lệnh nào | Quên sau vài tuần | Đọc theo mục tiêu, chạy lại lệnh |
| Nhảy thẳng vào chương design | Biết trade-off nhưng không biết vì sao, áp sai ngữ cảnh | Nắm chương 01, 02 trước |
| Học khái niệm mới từ troubleshooting | Sửa được một ca, không tổng quát hoá được | Học ở 01, 02 rồi dùng 06 để xử lý sự cố |
| Tin cấu hình trong bài blog cũ | Đặt lại mặc định tệ hơn mặc định mới | Kiểm tra theo phiên bản đang chạy |

## 9. Câu hỏi tự kiểm tra

> [!question]- Học Kafka thì phải biết ZooKeeper không?
> Không cần cho hệ thống mới. ZooKeeper đã bị gỡ hẳn ở Kafka 4.0, metadata do KRaft controller quản lý. Chỉ cần biết khi phải nâng cấp một cluster cũ: phải chuyển sang KRaft ở dòng 3.x trước, rồi mới lên 4.x.

> [!question]- Đọc xong chương nào thì đủ để viết producer và consumer cho production?
> Tối thiểu chương 00, 01, bài replication và bài transaction của chương 02, cùng bài retry, DLQ, idempotency của chương 03. Chỉ đọc chương 01 thì dùng được API nhưng dễ mất hoặc xử lý trùng message.

## Tham khảo

- [Apache Kafka Documentation](https://kafka.apache.org/documentation/)
- [Apache Kafka Quickstart](https://kafka.apache.org/quickstart/)
- [Tải về và các bản đang được hỗ trợ](https://kafka.apache.org/community/downloads/)

---

← [Mục lục chương](README.md) | Bài sau: [Kafka là gì](01-what-is-kafka.md) →
