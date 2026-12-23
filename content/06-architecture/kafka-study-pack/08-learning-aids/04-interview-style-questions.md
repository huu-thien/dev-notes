---
title: "Câu hỏi phỏng vấn Kafka"
status: done
---

# Câu hỏi phỏng vấn Kafka

> [!summary] Tóm tắt 30 giây
> Tự trả lời trước khi mở. Mỗi câu có ý cần nêu, câu trả lời yếu thường gặp và câu hỏi đào sâu. Câu hỏi theo từng chủ đề còn nằm ở cuối mỗi bài.

## Mục lục

- [1. Nền tảng](#1-nền-tảng)
- [2. Scaling và ordering](#2-scaling-và-ordering)
- [3. Delivery và độ bền](#3-delivery-và-độ-bền)
- [4. Thiết kế](#4-thiết-kế)
- [5. Ecosystem](#5-ecosystem)
- [6. Sự cố và vận hành](#6-sự-cố-và-vận-hành)

## 1. Nền tảng

> [!question]- Kafka khác message queue truyền thống thế nào?
> Log bất biến, đọc không xoá, nhiều group đọc độc lập, replay theo offset. Đổi lại: nhiều khái niệm hơn, routing nghèo hơn, song song giới hạn bởi partition (trừ share group).
> ❌ Yếu: "Kafka nhanh hơn". Đào sâu: khi nào vẫn chọn RabbitMQ?

> [!question]- Vì sao Kafka đạt throughput cao?
> Ghi tuần tự, page cache, zero-copy khi gửi cho consumer (không áp dụng khi phải giải mã TLS ở broker), batch và nén, chia partition.
> ❌ Yếu: "vì lưu trong RAM".

> [!question]- KRaft thay ZooKeeper thế nào?
> Metadata là một log được một quorum controller nhân bản bằng Raft. Broker đọc log đó. Bỏ được hệ thống phụ thuộc, failover controller nhanh hơn, chịu được nhiều partition hơn.
> Đào sâu: cụm ZooKeeper nâng lên 4.x thế nào? Phải migrate sang KRaft ở 3.9 trước.

## 2. Scaling và ordering

> [!question]- 20 partition, thêm consumer thứ 21?
> Nó ngồi không trong consumer group. Muốn hơn phải tăng partition, chấp nhận đổi ánh xạ key, hoặc dùng share group nếu không cần thứ tự.
> ❌ Yếu: "xử lý nhanh hơn".

> [!question]- Giữ thứ tự cho event của một đơn hàng?
> Key là `orderId`, không đổi số partition tuỳ tiện, consumer xử lý tuần tự theo partition, retry không để event sau vượt lên. Đánh đổi: hot partition nếu key lệch.
> ❌ Yếu: "Kafka tự đảm bảo". Đào sâu: cần global order thật không?

> [!question]- Một partition lag cao, phần còn lại bình thường?
> Xem phân phối key, tốc độ vào từng partition, message đang kẹt. Sửa key hoặc xử lý message lỗi. Thêm consumer không giúp.

## 3. Delivery và độ bền

> [!question]- Exactly-once nghĩa là gì, bảo vệ tới đâu?
> Hiệu ứng đúng một lần cho chuỗi đọc Kafka, xử lý, ghi Kafka nhờ idempotent producer, transaction, offset trong transaction và `read_committed`. Gọi API hay ghi DB ngoài không nằm trong đó.
> ❌ Yếu: "không bao giờ trùng hay mất". Đào sâu: phân biệt delivery và hiệu ứng xử lý.

> [!question]- Cấu hình nào để không mất dữ liệu?
> RF 3, `min.insync.replicas=2`, `acks=all`, tắt unclean election, xử lý lỗi trong callback của producer, consumer commit sau khi xử lý, retention dài hơn thời gian consumer có thể ngừng.
> Đào sâu: hai broker cùng chết thì sao? Partition ngừng nhận ghi `acks=all`: chọn độ bền thay vì sẵn sàng.

> [!question]- Compaction khác retention?
> Retention xoá theo tuổi hoặc dung lượng. Compaction giữ ít nhất bản mới nhất của mỗi key. Bật cả hai được.
> Đào sâu: xoá một key trong compacted topic? Gửi tombstone, nó còn lại ít nhất `delete.retention.ms`.

## 4. Thiết kế

> [!question]- Thiết kế retry và DLQ cho consumer thanh toán.
> Phân loại lỗi, backoff có giới hạn, idempotency key với cổng thanh toán, giữ thứ tự theo tài khoản (pause hoặc gạt cả key), DLQ có alert và replay, đối soát.
> ❌ Yếu: "retry vài lần rồi vào DLQ".

> [!question]- Publish event đồng bộ với ghi database?
> Outbox cùng transaction, chuyển bằng CDC. Nêu dual write và vì sao `send` sau commit không đủ.

> [!question]- Khi nào không chọn Kafka dù đội đã quen?
> Task queue nhỏ, cần phản hồi đồng bộ, cần routing phong phú, không đủ người vận hành và không dùng managed.

> [!question]- Kafka làm backbone microservices khi nào là thừa?
> Hai service gọi một-một, cần kết quả ngay, không cần replay hay fan-out. Đào sâu: "event-driven everywhere" khó trace, khó debug, chi phí tăng theo số topic.

> [!question]- Ước lượng partition cho topic mới?
> Theo throughput đo được và theo `tốc độ đến × thời gian xử lý`, lấy số lớn, cộng biên, kiểm tra key.

## 5. Ecosystem

> [!question]- Schema Registry giúp gì và không giúp gì?
> Chặn thay đổi cấu trúc không tương thích lúc đăng ký. Không bắt lỗi ngữ nghĩa. BACKWARD thì nâng consumer trước.

> [!question]- Khi nào dùng Kafka Streams?
> Khi cần state: aggregate, join, window. Nêu changelog, repartition, standby, giới hạn của EOS.

> [!question]- Row change từ Debezium làm business event được không?
> Không nên cho bên ngoài: lộ cấu trúc bảng, thiếu ý định. Dùng outbox.
> Đào sâu: connector dừng ba ngày thì database ra sao? Replication slot giữ WAL, có thể đầy đĩa.

> [!question]- Connect `FAILED` mà không ai biết, vì sao?
> Task không tự restart, giám sát chỉ nhìn connector hoặc lag nơi khác. Alert trạng thái task qua REST hay JMX.

## 6. Sự cố và vận hành

> [!question]- 2 giờ sáng, rebalance liên tục. Làm gì?
> Đọc log coordinator và consumer tìm lý do (quá `max.poll.interval.ms`, mất heartbeat, autoscaling, deploy). Dừng nguồn gây churn, giảm `max.poll.records`, cân nhắc static membership và cooperative. **Không** restart đồng loạt.

> [!question]- Khách báo mất message. Điều tra thế nào?
> Đọc thẳng partition theo offset hay thời gian để phân biệt không có trong log với có mà consumer bỏ qua. Kiểm tra `acks`, ISR, election, retention, `auto.offset.reset`, commit, DLQ.

> [!question]- Nâng cấp cluster lưu ý gì?
> Đọc upgrade notes, cluster khoẻ (URP bằng 0), rolling từng broker, kiểm tra client và connector tương thích, chỉ finalize `metadata.version` sau khi ổn vì sau đó có thể không downgrade được.
> ❌ Yếu: "cài bản mới lên từng máy".

> [!question]- Bảo mật tối thiểu cho Kafka production?
> TLS, xác thực (SASL/SCRAM, OAUTHBEARER hoặc mTLS), ACL theo least privilege mỗi service một principal, bảo vệ REST API của Connect và Registry, mã hoá đĩa.

> [!question]- Alert nào quan trọng nhất?
> Partition offline, under min ISR, URP kéo dài, controller, đĩa, lag theo thời gian của consumer quan trọng.

Ôn theo chủ đề: [Operations](../05-operations/README.md) · [Troubleshooting](../06-troubleshooting/README.md)

---

← [Sai lầm phổ biến](03-common-mistakes.md) · [Glossary](../99-glossary.md) →
