---
title: "Event và Event Streaming"
status: done
---

# Event và Event Streaming

> [!summary] Tóm tắt 30 giây
> - **Event** là bản ghi bất biến về một **sự thật đã xảy ra** tại một thời điểm. **Command** là yêu cầu ai đó làm gì.
> - **Event stream** là chuỗi event không có điểm kết thúc, có thứ tự **trong từng partition**, đọc lại được trong thời gian còn lưu.
> - Trạng thái hiện tại là thứ **suy ra** được từ chuỗi event, không phải ngược lại.
> - **Event time** (lúc việc xảy ra) khác **processing time** (lúc hệ thống xử lý). Đừng ngầm coi chúng là một.

## Mục lục

- [1. Event là gì](#1-event-là-gì)
- [2. Event, command, query](#2-event-command-query)
- [3. Event stream](#3-event-stream)
- [4. Tư duy bất biến](#4-tư-duy-bất-biến)
- [5. Thiết kế nội dung một event](#5-thiết-kế-nội-dung-một-event)
- [6. Event time và processing time](#6-event-time-và-processing-time)
- [7. So với request-response](#7-so-với-request-response)
- [8. Chọn mô hình nào](#8-chọn-mô-hình-nào)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Event là gì

> **Event** là một bản ghi bất biến mô tả một sự thật đã xảy ra tại một thời điểm cụ thể.

| Từ khóa | Ý nghĩa | Hệ quả khi thiết kế |
|---|---|---|
| **Bất biến** | Đã xảy ra thì không sửa được | Muốn đổi thì phát **event mới**, không ghi đè event cũ |
| **Sự thật đã xảy ra** | Mô tả quá khứ, không ra lệnh | Bên phát không quyết định ai phải làm gì |
| **Tại một thời điểm** | Luôn gắn với thời gian | Thứ tự và quan hệ nhân quả trở nên quan trọng |

Kafka gọi một đơn vị dữ liệu là **record** (hay message): gồm `key`, `value`, `headers`, `timestamp`. Kafka không biết record của bạn là event, command hay thứ gì khác. Phân biệt đó nằm ở **thiết kế của bạn**.

## 2. Event, command, query

| | Command | Event | Query |
|---|---|---|---|
| Ý nghĩa | "Hãy làm việc này" | "Việc này đã xảy ra" | "Cho tôi biết" |
| Đặt tên | Động từ mệnh lệnh: `ChargeCustomer` | Quá khứ: `CustomerCharged` | `GetOrder` |
| Người nhận | Đúng **một** bên chịu trách nhiệm | Không giới hạn, có thể không có ai | Một bên trả lời |
| Có thể bị từ chối? | Có | Không | Không tìm thấy |
| Ai phụ thuộc ai | Bên gửi biết bên nhận | Bên nhận biết bên phát | Bên hỏi biết bên trả lời |

Ví dụ:

- ❌ Topic `send-email`, `charge-payment`: đang đặt tên như mệnh lệnh.
- ✅ Event `OrderPlaced`, `PaymentCharged`, `EmailSent`.

Gửi command qua Kafka vẫn được (ví dụ topic việc cần làm cho một service duy nhất). Nhưng phải gọi đúng tên nó là command, và chỉ **một** consumer group được thực thi.

## 3. Event stream

> **Event stream** là chuỗi event liên tục, không có điểm kết thúc định trước.

- **Không ngừng dài thêm**: luôn có thể có event mới, nên không thể "chờ đủ dữ liệu rồi mới xử lý". Muốn tổng hợp thì phải chia theo cửa sổ thời gian (windowing).
- **Có thứ tự**, nhưng Kafka chỉ đảm bảo thứ tự **trong một partition** (xem [Topic, Partition, Offset](02-topics-partitions-offsets.md)).
- **Xử lý liên tục hoặc theo lô**: mỗi bên đọc tự chọn nhịp của mình.

```mermaid
flowchart LR
    S1["Order Service"] --> T["Topic order-events"]
    S2["Payment Service"] --> T
    T --> D1["Analytics"]
    T --> D2["Notification"]
    T --> D3["Fraud detection"]
```

- Bên phát và bên đọc không gọi nhau. Chúng chỉ gặp nhau ở topic.
- Topic **không** phải hàng đợi "đọc xong là xóa". Record ở lại tới khi hết hạn lưu (xem [Retention và Compaction](11-retention-compaction.md)), nên thêm bên đọc mới sau này vẫn đọc được dữ liệu cũ còn lại.
- Nhiều service cùng ghi một topic là được phép, nhưng cần thỏa thuận chung về schema. Mặc định nên để **một chủ sở hữu** cho mỗi loại event.

## 4. Tư duy bất biến

| CRUD truyền thống | Event |
|---|---|
| Lưu trạng thái hiện tại, `UPDATE` khi đổi | Lưu chuỗi thay đổi dẫn tới trạng thái đó |
| Muốn có lịch sử phải làm audit log riêng | Lịch sử chính là dữ liệu gốc |
| Sửa sai bằng cách sửa dòng cũ | Sửa sai bằng event **đính chính** (compensation) |
| Trạng thái là nguồn sự thật | Trạng thái là kết quả **suy ra** (projection) |

Trạng thái = gấp (fold) chuỗi event theo thứ tự. Ví dụ chạy được bằng `node`:

```ts
// run
type AccountEvent =
  | { type: 'Deposited'; amount: number }
  | { type: 'Withdrawn'; amount: number }
  | { type: 'WithdrawalReversed'; amount: number };

function apply(balance: number, e: AccountEvent): number {
  switch (e.type) {
    case 'Deposited': return balance + e.amount;
    case 'Withdrawn': return balance - e.amount;
    case 'WithdrawalReversed': return balance + e.amount;
  }
}

const log: AccountEvent[] = [
  { type: 'Deposited', amount: 100 },
  { type: 'Withdrawn', amount: 30 },
  { type: 'WithdrawalReversed', amount: 30 }, // đính chính, KHÔNG xóa dòng Withdrawn
];

console.log(log.reduce(apply, 0));            // 100
console.log(log.slice(0, 2).reduce(apply, 0)); // 70  (trạng thái tại một thời điểm cũ)
```

Nếu công thức tính bị lỗi, bạn sửa hàm `apply` rồi chạy lại từ đầu. Điều này chỉ làm được khi event cũ **còn được lưu**: với retention mặc định 7 ngày thì không replay được dữ liệu của tháng trước.

> [!warning] Dùng Kafka chưa phải là event sourcing
> **Event sourcing** nghĩa là chuỗi event là nguồn sự thật của một aggregate, cần đọc theo từng aggregate và kiểm tra phiên bản khi ghi. Kafka không có truy vấn "mọi event của đơn hàng 42" (chỉ quét theo partition) và không có ghi có điều kiện theo phiên bản. Thường người ta giữ event store trong database, còn Kafka dùng để **phân phối**.

## 5. Thiết kế nội dung một event

```ts
export interface EventEnvelope<T> {
  eventId: string;      // duy nhất, để bên đọc loại trùng
  eventType: string;    // 'order.placed'
  version: number;      // phiên bản schema
  occurredAt: string;   // event time, ISO 8601, do bên phát gán
  aggregateId: string;  // thường dùng làm key của record
  data: T;
}
```

| Kiểu event | Payload | Ưu | Nhược |
|---|---|---|---|
| **Notification** | Chỉ ID: "đơn 42 đã đổi" | Nhỏ, ít lộ dữ liệu | Bên đọc phải gọi lại API, tạo phụ thuộc ngược và đọc phải trạng thái đã đổi tiếp |
| **Event-carried state** | Đủ dữ liệu cần dùng | Bên đọc tự chủ, không gọi lại | Payload lớn, schema thành hợp đồng phải giữ tương thích |
| **Delta** | Chỉ phần thay đổi | Gọn, rõ ý nghĩa | Mất một event là sai trạng thái. Không dùng với compaction |

Metadata để định tuyến hoặc tracing (`traceId`, `eventType`) có thể đặt ở **headers** để bên đọc lọc mà không cần giải mã value.

## 6. Event time và processing time

- **Event time**: lúc việc thực sự xảy ra (khách bấm thanh toán lúc 10:00:00).
- **Ingestion time / log append time**: lúc broker ghi vào log.
- **Processing time**: lúc ứng dụng xử lý.

Mỗi record Kafka có một `timestamp`. Ý nghĩa của nó do cấu hình topic quyết định:

| `message.timestamp.type` | `timestamp` là | Ghi chú |
|---|---|---|
| `CreateTime` (mặc định) | Giá trị producer gán (mặc định là lúc gọi `send`) | Đồng hồ máy producer có thể lệch |
| `LogAppendTime` | Lúc broker ghi | Ổn định, nhưng không còn là event time |

Từ 4.0, broker mặc định **từ chối** record có timestamp ở tương lai quá 1 giờ (`message.timestamp.after.max.ms`).

Thứ tự trong partition là thứ tự **offset** (thứ tự broker nhận), không phải thứ tự timestamp. Một điện thoại mất mạng rồi gửi bù sẽ cho record offset lớn nhưng event time cũ. Logic tính "doanh thu trong ngày" phải dựa vào `occurredAt` và chấp nhận dữ liệu đến trễ (Kafka Streams có grace period cho việc này, xem [Kafka Streams](../04-ecosystem/03-kafka-streams.md)).

## 7. So với request-response

| Khía cạnh | Request-response (HTTP, RPC) | Event stream |
|---|---|---|
| Ai chờ | Bên gọi chờ phản hồi | Bên phát chỉ chờ broker xác nhận đã ghi |
| Thời điểm xử lý | Ngay | Tùy tốc độ từng bên đọc |
| Số bên nhận | Thường là một | Không giới hạn trước |
| Biết kết quả xử lý | Ngay trong phản hồi | Không, phải có event khác báo về |
| Bên nhận đang chết | Lỗi ngay | Đọc bù khi sống lại (nếu còn retention) |
| Đọc lại | Không có khái niệm | Replay được |
| Theo dõi luồng | Một chuỗi gọi rõ ràng | Cần `traceId` và distributed tracing |

## 8. Chọn mô hình nào

```mermaid
flowchart TD
    A{"Bên gửi cần kết quả ngay để đi tiếp?"} -- "Có" --> R["Request-response"]
    A -- "Không" --> B{"Đây là sự thật đã xảy ra?"}
    B -- "Không, là yêu cầu làm việc" --> Q["Command qua queue, một bên thực thi"]
    B -- "Có" --> C{"Nhiều bên quan tâm, hoặc cần lịch sử?"}
    C -- "Có" --> E["Publish event lên Kafka"]
    C -- "Không" --> S["Gọi trực tiếp hoặc queue đơn giản là đủ"]
```

**Trade-off của cách làm theo event:**

- ✅ Thêm bên đọc mới không phải sửa bên phát, có lịch sử để replay, bên đọc chết tạm thời không làm lỗi bên phát.
- ❌ Dữ liệu nhất quán **trễ** (eventual consistency), khó lần theo luồng, phải xử lý trùng và quản lý schema.

## 9. Lỗi thường gặp

| ❌ Sai | Hậu quả | ✅ Cách đúng |
|---|---|---|
| Đặt tên event dạng mệnh lệnh | Coupling ngầm: bên phát mặc định có người thực thi | Đặt tên ở thì quá khứ |
| Coi event sửa được | Bên đã đọc bản cũ và bên đọc sau thấy hai sự thật khác nhau | Phát event đính chính |
| Không có `eventId` | Không loại được trùng khi bị gửi lại | Gán ID duy nhất lúc tạo event |
| Dùng thời điểm nhận làm thời điểm xảy ra | Báo cáo sai khi có backlog hoặc replay | Ghi `occurredAt` vào event |
| Ghi database rồi gửi event bằng hai thao tác rời | Crash ở giữa: có dữ liệu mà không có event | Transactional outbox hoặc CDC (xem [Kafka cho microservices](../03-design-and-architecture/08-kafka-for-microservices.md)) |
| Đẩy nguyên dòng database làm event | Lộ cấu trúc nội bộ, đổi cột là vỡ bên đọc | Thiết kế event như một API công khai |

## 10. Tình huống thực tế

**Chuyển tiền.** Ngân hàng phát `MoneyTransferred(transferId, from, to, amount, occurredAt)`. Phát hiện giao dịch sai thì phát `MoneyTransferReversed(transferId, ...)`. Cả hai cùng nằm trong lịch sử, kiểm toán thấy đầy đủ.

**Command bị đối xử như event.** Topic `process-refund` có 2 consumer group cùng "xử lý", khách được hoàn tiền 2 lần. Sửa: event là `RefundRequested`, chỉ group `refund-processor` thực thi, các group khác chỉ quan sát (cập nhật dashboard). Việc hoàn tiền vẫn phải idempotent theo `refundId`.

**Clickstream gửi bù.** App di động offline 3 giờ rồi gửi 2.000 event. Nếu thống kê theo processing time, biểu đồ có một cột đột biến giả. Theo `occurredAt` thì đúng, nhưng phải chấp nhận số liệu giờ cũ còn thay đổi.

## 11. Câu hỏi phỏng vấn

> [!question]- Event khác command thế nào?
> Event là sự thật đã xảy ra, bên phát không quan tâm ai xử lý. Command là yêu cầu gửi cho một bên cụ thể và có thể bị từ chối. Khác biệt này quyết định chiều phụ thuộc giữa các service.

> [!question]- Kafka có phải event store cho event sourcing không?
> Lưu được lịch sử lâu dài, nhưng thiếu đọc theo từng aggregate và kiểm tra phiên bản khi ghi (optimistic concurrency). Thường dùng database làm event store, Kafka làm kênh phân phối.

> [!question]- Event nên mang ID hay mang đủ dữ liệu?
> Chỉ ID thì nhỏ nhưng bên đọc phải gọi lại nguồn, và có thể nhận trạng thái mới hơn thời điểm event. Mang đủ dữ liệu thì bên đọc tự chủ nhưng schema thành hợp đồng. Chọn theo số bên đọc và mức độ cần tách rời.

> [!question]- Vì sao phải phân biệt event time và processing time?
> Vì có trễ mạng, retry, backlog và replay. Khi replay dữ liệu tuần trước, processing time là hôm nay, còn event time vẫn đúng.

## Tham khảo

- [Apache Kafka: Introduction](https://kafka.apache.org/intro)
- [Apache Kafka: Design](https://kafka.apache.org/44/design/design/)
- [Topic configs: `message.timestamp.*`](https://kafka.apache.org/44/configuration/topic-configs/)
- Trước đó: [Mental model cốt lõi](../00-overview/04-kafka-core-mental-model.md)
- Tiếp theo: [Topic, Partition, Offset](02-topics-partitions-offsets.md)
