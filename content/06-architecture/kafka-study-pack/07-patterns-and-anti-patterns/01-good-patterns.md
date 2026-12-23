---
title: "Pattern tốt khi dùng Kafka"
status: done
---

# Pattern tốt khi dùng Kafka

> [!summary] Tóm tắt 30 giây
> - **Outbox** để database và event không lệch nhau. **Idempotent consumer** vì at-least-once là thực tế thường gặp.
> - **Key theo entity** để giữ thứ tự đúng phạm vi cần. **Retry topic và DLQ** để một message lỗi không chặn cả partition.
> - **Schema có kỷ luật**, event đủ dữ liệu, enrichment làm một lần.
> - Pattern nào cũng có giá. Dùng khi vấn đề của nó thật sự xuất hiện.

## Mục lục

- [1. Outbox](#1-outbox)
- [2. Idempotent consumer](#2-idempotent-consumer)
- [3. Retry topic và DLQ](#3-retry-topic-và-dlq)
- [4. Key theo entity](#4-key-theo-entity)
- [5. Quản lý phiên bản schema](#5-quản-lý-phiên-bản-schema)
- [6. Event-carried state transfer](#6-event-carried-state-transfer)
- [7. Derived topic](#7-derived-topic)
- [8. Claim check](#8-claim-check)
- [9. Bảng chọn](#9-bảng-chọn)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Outbox

**Vấn đề:** ghi database rồi gọi `producer.send` là **dual write**. Crash ở giữa thì mất event. Làm ngược thứ tự thì có event cho dữ liệu chưa tồn tại.

**Cách làm:** ghi thay đổi nghiệp vụ và event vào bảng `outbox` trong cùng transaction, một tiến trình khác (CDC hoặc poller) đưa lên Kafka.

```mermaid
flowchart LR
    S["Service"] -->|"một transaction"| DB[("orders + outbox")]
    DB -->|"Debezium đọc WAL"| K["Kafka"]
```

- **Giá:** thêm độ trễ và thành phần vận hành. Event vẫn có thể gửi lặp.
- **Đúng khi:** bảng outbox được dọn (hoặc delete ngay trong transaction), lag của connector được alert.
- **Lạm dụng khi:** dùng cho event mất cũng không sao (click tracking).

Code NestJS và cấu hình Event Router: [Debezium](../04-ecosystem/05-debezium-cdc.md#8-outbox-pattern-với-nestjs).

## 2. Idempotent consumer

Consumer crash sau khi xử lý nhưng trước khi commit thì message đến lại. Idempotent producer và transaction của Kafka không che được side effect ngoài Kafka.

```ts
type Event = { eventId: string; accountId: string; amount: number };

const processed = new Set<string>(); // trong thực tế: bảng processed_events, cùng transaction với balance
const balance = new Map<string, number>();

function handle(e: Event): 'applied' | 'duplicate' {
  if (processed.has(e.eventId)) return 'duplicate';
  balance.set(e.accountId, (balance.get(e.accountId) ?? 0) + e.amount);
  processed.add(e.eventId);
  return 'applied';
}

const e: Event = { eventId: 'evt-1', accountId: 'a1', amount: 100 };
console.log([e, e, { ...e, eventId: 'evt-2' }].map(handle)); // [ 'applied', 'duplicate', 'applied' ]
console.log(balance.get('a1')); // 200
```

Với database thật, để unique constraint làm việc khử trùng, trong **cùng transaction** với side effect (chưa chạy):

```ts
await db.transaction(async (tx) => {
  const inserted = await tx.query(
    'INSERT INTO processed_events (consumer, event_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING 1',
    ['billing', event.eventId],
  );
  if (inserted.length === 0) return;
  await tx.query('UPDATE accounts SET balance = balance + $1 WHERE id = $2', [event.amount, event.accountId]);
});
```

- Kiểm tra rồi mới ghi ở hai bước rời nhau là race khi hai instance cùng xử lý (lúc rebalance).
- Gọi API ngoài: truyền `eventId` làm idempotency key cho bên kia.
- Khoá là định danh nghiệp vụ, không phải offset: event được replay sang topic khác sẽ có offset mới.
- Thời gian giữ key phải dài hơn khoảng có thể replay.
- **Không cần** khi thao tác vốn idempotent (upsert giá trị tuyệt đối theo key, có version chống ghi đè bằng dữ liệu cũ).

## 3. Retry topic và DLQ

```mermaid
flowchart LR
    M["orders"] --> C["Consumer"]
    C -->|"lỗi tạm thời"| R1["orders.retry.1m"] --> R2["orders.retry.10m"]
    C -->|"lỗi vĩnh viễn"| D["orders.dlq"]
    R2 -->|"hết số lần"| D
```

- Lỗi tạm thời (timeout, downstream 503): retry có **backoff và giới hạn**.
- Lỗi vĩnh viễn (không parse được, vi phạm quy tắc): vào DLQ ngay.
- Chỉ commit offset gốc **sau khi** đã ghi thành công vào topic retry hoặc DLQ.
- **Giá:** mất thứ tự giữa message đang retry và message sau của cùng key. Nếu thứ tự bắt buộc, phải dừng partition (pause, retry tại chỗ) hoặc đưa cả các message sau của key đó vào hàng chờ.
- **Đúng khi:** DLQ có alert, chủ sở hữu, công cụ replay, header ghi nguyên nhân.

Chi tiết: [Retry, DLQ, idempotency](../03-design-and-architecture/07-retry-dlq-idempotency.md). Share group (Kafka 4.2+, DLQ từ 4.4) là lựa chọn khác khi xử lý từng message và **không cần thứ tự**.

## 4. Key theo entity

Dùng `orderId`, `accountId`, `deviceId` làm key: mọi event của một entity vào một partition, giữ thứ tự, còn các entity khác nhau vẫn xử lý song song.

- **Giá:** một entity quá lớn tạo [hot partition](../06-troubleshooting/02-hot-partitions.md).
- **Lạm dụng khi:** không cần thứ tự mà vẫn đặt key lệch.
- Đo phân phối key trên dữ liệu thật. Tăng partition làm đổi ánh xạ key sang partition, xem [partition strategy](../03-design-and-architecture/02-partition-strategy.md).
- Các client dùng thuật toán hash mặc định khác nhau (Java dùng murmur2, librdkafka mặc định khác). Nhiều ngôn ngữ cùng ghi một topic thì phải thống nhất partitioner.

## 5. Quản lý phiên bản schema

- Compatibility mode rõ ràng cho từng subject, kiểm tra trong CI, chỉ CI được đăng ký.
- Thêm trước, bỏ sau. Phá vỡ thì topic `v2`.
- Review cả **ngữ nghĩa**, registry không thấy phần đó.
- **Lạm dụng khi:** thêm một field optional cũng phải họp duyệt.

Xem [Schema Registry](../04-ecosystem/02-schema-registry.md).

## 6. Event-carried state transfer

Event mang đủ dữ liệu để consumer làm việc mà không gọi ngược service nguồn.

| | Chỉ mang ID | Mang đủ state |
|---|---|---|
| Phụ thuộc lúc chạy | Nguồn phải sống | Không |
| Dữ liệu | Mới nhất lúc gọi | Đúng lúc sự kiện xảy ra, có thể đã cũ |
| Kích thước | Nhỏ | Lớn |
| Dữ liệu cá nhân | Ít lan | Nằm trong log tới hết retention |

Đưa vào đúng những field phần lớn consumer cần. Có dữ liệu cá nhân thì tính trước cách xoá (compaction với tombstone, mã hoá theo người dùng rồi huỷ khoá, retention ngắn).

## 7. Derived topic

Nhiều consumer cần cùng một dạng dữ liệu đã join hoặc lọc: làm một lần bằng [Streams](../04-ecosystem/03-kafka-streams.md) hoặc [ksqlDB](../04-ecosystem/04-ksqldb.md), ghi ra topic mới có owner.

- **Giá:** thêm state, độ trễ, một chỗ có thể hỏng.
- **Lạm dụng khi:** chỉ có một consumer. Làm luôn trong consumer đó.

## 8. Claim check

Payload lớn (file, ảnh, báo cáo) thì ghi vào object storage, message chỉ mang đường dẫn, checksum, kích thước. Tránh phải nâng `message.max.bytes` và giữ broker nhẹ. Giá: vòng đời object phải dài hơn retention của topic, và quyền đọc object quản lý riêng. Xem [kích thước message](../03-design-and-architecture/05-message-size-throughput-latency.md).

## 9. Bảng chọn

| Triệu chứng hoặc nhu cầu | Pattern |
|---|---|
| DB có dữ liệu mà không có event | Outbox |
| Trừ tiền hai lần sau restart | Idempotent consumer |
| Một message hỏng làm lag tăng mãi | DLQ |
| Downstream chập chờn | Retry topic có backoff, hoặc pause consumer |
| Trạng thái đơn hàng đi lùi | Key theo entity |
| Deploy làm consumer đội khác lỗi parse | Schema có kỷ luật |
| Consumer phải gọi API cho mỗi event | Event-carried state transfer |
| Ba service cùng viết một đoạn join | Derived topic |
| Message vài chục MB | Claim check |

## 10. Câu hỏi phỏng vấn

> [!question]- Đã có idempotent producer, có cần idempotent consumer?
> Có. Idempotent producer chặn ghi trùng vào log do producer retry. Consumer vẫn có thể xử lý lại một record khi restart hay rebalance.

> [!question]- Làm sao publish event đồng bộ với ghi database?
> Outbox trong cùng transaction, chuyển lên Kafka bằng CDC hoặc poller. Consumer khử trùng theo event id.

> [!question]- Retry topic có nhược điểm gì?
> Phá thứ tự theo key, thêm topic và consumer phải vận hành, và cần giới hạn để không lặp vô hạn.

## Tham khảo

- [Apache Kafka: Design](https://kafka.apache.org/44/design/design/)
- [Outbox Event Router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html)

---

← [Schema và serialization errors](../06-troubleshooting/06-schema-and-serialization-errors.md) · [Anti-patterns](02-anti-patterns.md) →
