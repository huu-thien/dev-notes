---
title: "Khi nào KHÔNG nên dùng Kafka?"
status: done
---

# Khi nào KHÔNG nên dùng Kafka?

> [!summary] Tóm tắt 30 giây
> - "Dùng được Kafka" khác với "nên dùng Kafka".
> - Tín hiệu quá tay: một producer một consumer, không cần replay, throughput thấp, cần trả lời ngay.
> - Chi phí là cụ thể: cluster, kiến thức vận hành, capacity planning, khó đổi thiết kế partition.
> - Team chưa sẵn sàng vận hành là lý do chính đáng để hoãn, trừ khi dùng dịch vụ managed.

## Mục lục

- [1. Vì sao cần bài này](#1-vì-sao-cần-bài-này)
- [2. Tín hiệu over-engineering](#2-tín-hiệu-over-engineering)
- [3. Chi phí phức tạp cụ thể là gì](#3-chi-phí-phức-tạp-cụ-thể-là-gì)
- [4. Lựa chọn đơn giản hơn](#4-lựa-chọn-đơn-giản-hơn)
- [5. Ví dụ: hàng đợi ngay trong PostgreSQL](#5-ví-dụ-hàng-đợi-ngay-trong-postgresql)
- [6. Anti-pattern scenario](#6-anti-pattern-scenario)
- [7. Khi team chưa sẵn sàng](#7-khi-team-chưa-sẵn-sàng)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Vì sao cần bài này

Phần lớn tài liệu chỉ nói Kafka mạnh ra sao, nên dễ dùng nó vì "chuẩn" thay vì vì cần. Kafka không phải thư viện gỡ ra là xong: khi đã chạy production, thay nó nghĩa là chuyển dữ liệu, sửa mọi service liên quan và chịu rủi ro downtime.

Câu hỏi đúng không phải "Kafka làm được không" (gần như luôn được), mà là "lợi ích có đáng chi phí so với phương án đơn giản hơn không".

## 2. Tín hiệu over-engineering

- Chỉ **một producer, một consumer**, không có kế hoạch cho bên đọc thứ hai.
- Không cần **replay**.
- Throughput vài chục tới vài trăm message mỗi phút.
- Cần **phản hồi ngay** cho một request.
- Team chưa vận hành hệ thống phân tán có state nào.
- Bài toán thật ra là **lập lịch** (báo cáo mỗi đêm, dọn dữ liệu mỗi tuần).
- Cần **delay** tuỳ ý cho từng message, **priority**, hoặc routing theo nhiều tiêu chí: Kafka không có sẵn.

Một tín hiệu đơn lẻ chưa nói gì. Vài tín hiệu cùng lúc thì nên dừng lại xem xét.

## 3. Chi phí phức tạp cụ thể là gì

| Loại chi phí | Cụ thể | So với queue managed (SQS) |
|---|---|---|
| Hạ tầng | Production thường cần 3 broker và 3 controller KRaft (môi trường nhỏ có thể chạy combined, không khuyến nghị cho hệ thống quan trọng), cộng giám sát | Không phải vận hành gì |
| Kiến thức | Partition, replication, ISR, rebalance, offset | Visibility timeout, DLQ |
| Capacity | Tính partition, retention, disk trước | Tự co giãn phần lớn |
| Đổi thiết kế | Tăng partition làm đổi ánh xạ key, **không giảm** partition được | Không có khái niệm partition cố định |
| Học cho cả team | Cả dev lẫn người trực on-call | Ít hơn nhiều |
| Hệ sinh thái | Schema Registry, Connect, công cụ giám sát thường đi kèm | Tích hợp sẵn trong cloud |

Kafka managed (MSK, Confluent Cloud, Aiven…) bỏ bớt dòng hạ tầng, **không** bỏ được dòng kiến thức và thiết kế.

## 4. Lựa chọn đơn giản hơn

| Nhu cầu | Chọn | Vì sao |
|---|---|---|
| Giao task cho worker, không ai khác cần biết | SQS, RabbitMQ, BullMQ trên Redis | Task queue đúng nghĩa, có retry và delay sẵn |
| Cần kết quả ngay cho request | HTTP hoặc gRPC | Kafka dành cho bất đồng bộ |
| Chỉ cần trạng thái hiện tại | Database | Không cần log bất biến |
| Chạy theo lịch | Cron, Kubernetes CronJob, Airflow | Đây là lập lịch, không phải streaming |
| Nhiều bước phải cùng thành công trong một service | Transaction của database | Kafka transaction không phủ tới database |
| Ít event, muốn không mất khi ghi DB | Bảng outbox và worker poll | Dùng lại database đang có |
| Pub/sub tức thời, mất được | Redis Pub/Sub, NATS core | Không cần lưu trữ |

## 5. Ví dụ: hàng đợi ngay trong PostgreSQL

Với tải nhỏ, một bảng trong database đang có là đủ. `FOR UPDATE SKIP LOCKED` cho nhiều worker lấy việc mà không giẫm nhau:

```sql
CREATE TABLE jobs (
  id         bigserial PRIMARY KEY,
  payload    jsonb       NOT NULL,
  status     text        NOT NULL DEFAULT 'ready',
  attempts   int         NOT NULL DEFAULT 0,
  run_after  timestamptz NOT NULL DEFAULT now()
);

-- Chạy trong một transaction: lấy việc, xử lý, cập nhật, commit
SELECT id, payload FROM jobs
WHERE status = 'ready' AND run_after <= now()
ORDER BY id
LIMIT 10
FOR UPDATE SKIP LOCKED;
```

Được: insert job **cùng transaction** với dữ liệu nghiệp vụ, có delay (`run_after`), query được trạng thái. Mất: tải cao thì bảng phình và vacuum vất vả, không fan-out, không replay. Đoạn SQL này chưa chạy trong đợt kiểm chứng.

## 6. Anti-pattern scenario

| Vấn đề | Vì sao dễ chọn Kafka | Vì sao tệ | Thay bằng |
|---|---|---|---|
| Gửi email xác nhận đơn | "Để sau này mở rộng" | Một consumer, không replay, không cần thứ tự | Task queue |
| Đồng bộ hai service, tần suất thấp | "Chuẩn hoá giao tiếp" | Thêm cả một hệ phân tán cho việc một API call làm được | HTTP có retry, hoặc outbox và poll |
| Báo cáo mỗi đêm | "Kafka Streams tính liên tục được" | Chỉ cần một con số mỗi ngày mà phải nuôi ứng dụng stateful 24/7 | Batch job đọc database hay warehouse |
| Trừ ví và đổi trạng thái đơn | "Kafka có transaction" | Kafka transaction chỉ atomic giữa các topic-partition và offset | Một transaction SQL |
| Request-reply qua hai topic | "Mọi thứ đi qua Kafka cho đồng nhất" | Phải quản correlation id, timeout, reply topic. Độ trễ cao hơn | HTTP, gRPC |

**Một ca cụ thể.** Startup 5 người dựng 3 broker chỉ để publish `SendConfirmationEmail` cho đúng một group. Vài trăm email mỗi ngày. Họ phải giám sát, nâng cấp, backup cấu hình một cluster, trong khi một queue managed vài dòng cấu hình là đủ.

## 7. Khi team chưa sẵn sàng

- Chưa từng vận hành hệ thống phân tán có replication.
- Không ai debug được khi lag tăng, rebalance liên tục hay hot partition ([Troubleshooting](../06-troubleshooting/README.md)).
- Chưa có monitoring và alerting cơ bản.
- Áp lực ra mắt cao, không còn thời gian để học cách vận hành.

Lựa chọn thực dụng: bắt đầu đơn giản, nhưng **đặt ranh giới** để đổi được sau này. Ví dụ giấu broker sau một interface:

```ts
export interface EventPublisher {
  publish(topic: string, key: string, event: unknown): Promise<void>;
}

@Injectable()
export class OrderService {
  constructor(@Inject('EVENT_PUBLISHER') private readonly events: EventPublisher) {}
}
```

Ranh giới này chỉ giúp đổi code publish. Thứ tự, retry và ngữ nghĩa giao nhận vẫn khác nhau giữa các broker, không interface nào che được.

## 8. Câu hỏi phỏng vấn

> [!question]- Khi nào Kafka là lựa chọn tồi?
> Một producer một consumer, không cần replay, tải thấp, cần phản hồi đồng bộ, hoặc cần delay, priority, routing phức tạp theo từng message. Thêm trường hợp team không có khả năng vận hành. Nên kèm phương án thay thế cụ thể và lý do.

> [!question]- Có share group rồi thì dùng Kafka cho mọi task queue được chưa?
> Nếu đã có Kafka thì đó là lựa chọn hợp lý: ack từng record, giao lại có đếm số lần, DLQ từ 4.4. Nhưng cần broker 4.2 trở lên và client hỗ trợ share consumer (KafkaJS không hỗ trợ), và vẫn không có delay hay priority theo message. Không nên dựng Kafka chỉ vì tính năng này.

> [!question]- Sếp muốn dùng Kafka vì "chuẩn ngành", bạn phản biện thế nào?
> Hỏi yêu cầu đo được: bao nhiêu bên đọc, có replay không, throughput bao nhiêu, ai trực. Đưa bảng chi phí và phương án đơn giản hơn, kèm tiêu chí rõ ràng để chuyển sang Kafka sau (ví dụ khi xuất hiện bên đọc thứ hai cần lịch sử).

## Tham khảo

- [PostgreSQL: SELECT, mục SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html)
- [Kafka: KRaft, khuyến nghị về combined mode](https://kafka.apache.org/documentation/#kraft)

---

← [Khi nào nên dùng](02-when-to-use-kafka.md) | Bài sau: [Mental model](04-kafka-core-mental-model.md) →
