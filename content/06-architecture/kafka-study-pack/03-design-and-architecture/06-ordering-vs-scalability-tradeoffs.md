---
title: "Ordering và scalability: chọn phạm vi thứ tự"
status: done
---

# Ordering và scalability: chọn phạm vi thứ tự

> [!summary] Tóm tắt 30 giây
> - Kafka đảm bảo thứ tự **trong một partition**, không có thứ tự toàn topic.
> - Thứ tự toàn cục = 1 partition = trần throughput cố định. Thứ tự **theo key** = vừa đúng nghiệp vụ vừa scale.
> - Thứ tự có thể vỡ ở **ba tầng**: producer (retry), broker (đổi partition count, unclean election mất dữ liệu), consumer (xử lý song song, retry topic).
> - Scale thêm gần như luôn nghĩa là thu hẹp phạm vi cần thứ tự.

## Mục lục

- [1. Thứ tự là một chi phí](#1-thứ-tự-là-một-chi-phí)
- [2. Một partition](#2-một-partition)
- [3. Thứ tự theo key](#3-thứ-tự-theo-key)
- [4. Có thật cần thứ tự không](#4-có-thật-cần-thứ-tự-không)
- [5. Producer: retry có thể đảo thứ tự](#5-producer-retry-có-thể-đảo-thứ-tự)
- [6. Consumer: chỗ hay vỡ nhất](#6-consumer-chỗ-hay-vỡ-nhất)
- [7. Phòng thủ bằng version](#7-phòng-thủ-bằng-version)
- [8. Bảng yêu cầu và giá phải trả](#8-bảng-yêu-cầu-và-giá-phải-trả)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Tình huống thực tế](#10-tình-huống-thực-tế)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Thứ tự là một chi phí

Song song nghĩa là các luồng không chờ nhau. Thứ tự tuyệt đối nghĩa là mọi thứ đi qua một hàng duy nhất. Không thể có cả hai cho cùng một tập dữ liệu: chỉ có thể **thu hẹp phạm vi** cần thứ tự, để phần ngoài phạm vi chạy song song. Partition là đơn vị song song đồng thời là đơn vị thứ tự, nên Kafka buộc bạn nói rõ phạm vi đó.

## 2. Một partition

```mermaid
flowchart LR
    E1["Event 1"] --> P["1 partition"]
    E2["Event 2"] --> P
    E3["Event 3"] --> P
    P --> C["1 consumer trong group"]
```

- Mọi record có thứ tự, bất kể entity.
- Throughput ghi bị giới hạn bởi một leader; đọc bởi một consumer mỗi group, dù cluster có bao nhiêu broker.
- Một record lỗi hoặc chậm chặn tất cả phía sau.

Dùng khi thật sự cần và volume thấp: ví dụ topic thay đổi cấu hình, vài record mỗi phút.

## 3. Thứ tự theo key

```mermaid
flowchart LR
    A1["A1"] --> PA["Partition 0"]
    A2["A2"] --> PA
    B1["B1"] --> PB["Partition 1"]
    B2["B2"] --> PB
    PA --> C0["Consumer 0"]
    PB --> C1["Consumer 1"]
```

A1 trước A2, B1 trước B2. Giữa A và B không cam kết gì, và nghiệp vụ không cần. Hai account chạy song song trên hai consumer. Đây là mô hình nên nhắm tới.

## 4. Có thật cần thứ tự không

**Cần, theo entity:** vòng đời order (`created → paid → shipped`), ghi nợ/ghi có cùng account, replay event của một aggregate.

**Thường là hiểu nhầm:**

| Phát biểu | Thực ra cần |
|---|---|
| "Phải biết cái gì xảy ra trước trong cả hệ thống" | Timestamp hoặc sequence trong event, sort lúc đọc |
| "Dashboard phải đúng thứ tự thời gian" | Query sort theo thời gian, hoặc window theo event time |
| "Sợ sai dữ liệu nếu không có thứ tự toàn cục" | Chưa xác định entity cần nhất quán |

Câu kiểm tra: **"Nếu event của X và Y được xử lý xen kẽ bất kỳ, kết quả nghiệp vụ có sai không?"** Không sai thì không cần thứ tự giữa X và Y.

Trường hợp khó: chuyển tiền giữa hai account. Key theo account nào cũng không sắp được thứ tự cho account còn lại. Cách làm thường gặp: một service sổ cái xử lý lệnh chuyển trong **một transaction database**, rồi phát sinh hai event kết quả theo từng account.

## 5. Producer: retry có thể đảo thứ tự

Batch 1 lỗi, batch 2 gửi sau lại thành công, batch 1 retry → log thành 2, 1. **Idempotent producer** ngăn điều này: broker kiểm tra sequence number và từ chối batch đến sai thứ tự, ngay cả với `max.in.flight.requests.per.connection` tới 5.

Mặc định của Java producer (từ 3.0): `enable.idempotence=true`, `acks=all`, `max.in.flight=5`, `retries` rất lớn, giới hạn thật là `delivery.timeout.ms=120000`.

Các bẫy:

- Không bật idempotence tường minh mà đặt `acks=1` hoặc `retries=0` thì producer Java **lặng lẽ tắt** idempotence. Đặt `enable.idempotence=true` tường minh để cấu hình xung đột báo lỗi ngay. Từ 4.0, `max.in.flight.requests.per.connection` trên 5 cũng không còn được tự động xoay xở.
- `@confluentinc/kafka-javascript` (API kiểu KafkaJS) mặc định `idempotent: false`:

```ts
// chưa chạy
const producer = kafka.producer({ kafkaJS: { idempotent: true, acks: -1, maxInFlightRequests: 5 } });
```

- Khi `send` thất bại hẳn (quá `delivery.timeout.ms`) mà code vẫn gửi record sau của cùng key, log có **lỗ**. Với luồng cần liên tục, dừng key đó lại hoặc dùng outbox gửi tuần tự.
- Idempotence chỉ trong **một phiên producer**. Retry ở tầng ứng dụng (gọi `send` lần nữa, hoặc process restart) vẫn tạo bản trùng.

Cơ chế: [Exactly-once và idempotence](../02-core-internals/06-exactly-once-idempotence-transactions.md).

## 6. Consumer: chỗ hay vỡ nhất

```ts
// ❌ phá thứ tự: các record cùng key chạy đồng thời
await consumer.run({
  eachMessage: async ({ message }) => { void handle(message); },
});

// ✅ await từng record: giữ thứ tự trong partition
await consumer.run({
  eachMessage: async ({ message }) => { await handle(message); },
});
```

Muốn song song hơn số partition mà vẫn giữ thứ tự theo key, nối promise theo key:

```ts
const tails = new Map<string, Promise<unknown>>();

function inKeyOrder<T>(key: string, job: () => Promise<T>): Promise<T> {
  const next = (tails.get(key) ?? Promise.resolve()).catch(() => {}).then(job);
  tails.set(key, next);
  return next;
}

const log: string[] = [];
const work = (name: string, ms: number) => () =>
  new Promise<void>(r => setTimeout(() => { log.push(name); r(); }, ms));

await Promise.all([
  inKeyOrder('A', work('A1', 30)),
  inKeyOrder('A', work('A2', 1)),
  inKeyOrder('B', work('B1', 1)),
]);
console.log(log); // [ 'B1', 'A1', 'A2' ]
```

Đây mới là phần sắp thứ tự: bản thật còn phải giới hạn số việc đang chạy, xoá key đã xong khỏi `Map`, và **chỉ commit offset liền mạch** đã xử lý xong.

Những thứ khác ở phía consumer làm mất thứ tự:

| Nguồn | Vì sao |
|---|---|
| Retry topic | Record lỗi đi đường vòng, record sau chạy trước |
| Share group | Nhiều consumer nhận record của cùng partition, record được giao lại sau |
| Rebalance / crash trước commit | Xử lý **lại** một đoạn đã làm: thứ tự nhìn từ downstream là 1,2,3,2,3 |
| Hai consumer group | Tiến độ độc lập, không đồng bộ với nhau |

## 7. Phòng thủ bằng version

Thay vì tin tuyệt đối vào đường truyền, cho mỗi entity một `version` tăng dần và chỉ áp dụng khi đúng lượt:

```sql
UPDATE orders SET status = $1, version = $2
WHERE id = $3 AND version = $2 - 1;
-- 0 row: trùng (version đã >= $2) thì bỏ qua, nhảy cóc thì đưa vào retry
```

Với sự kiện mang **trạng thái đầy đủ** (không phải delta), chỉ cần `WHERE version < $2` là bỏ được cả bản trùng lẫn bản đến muộn.

## 8. Bảng yêu cầu và giá phải trả

| Yêu cầu | Mô hình | Giá |
|---|---|---|
| Thứ tự vòng đời một order | Key `orderId`, nhiều partition | Không có thứ tự giữa các order |
| Thứ tự giao dịch một account | Key `accountId` | Account nóng gây hot partition |
| Thứ tự toàn hệ thống | 1 partition | Không scale |
| Chỉ cần sắp xếp để báo cáo | Không cần thứ tự khi ghi, sort theo event time | Xử lý dữ liệu đến muộn |
| Entity nóng | Chia bucket theo entity con | Thứ tự chỉ còn ở mức con |
| Không cần thứ tự, cần nhiều worker | Share group (4.2+) | Không thứ tự |

## 9. Lỗi thường gặp

❌ **Đòi thứ tự toàn cục cho mọi thứ** vì "an toàn hơn". Trả giá throughput cho yêu cầu không có thật. ✅ Hỏi phạm vi entity bằng câu kiểm tra ở mục 4.

❌ **Chọn 1-2 partition vì lo thứ tự.** ✅ Nhiều partition cộng key đúng vẫn giữ thứ tự theo entity.

❌ **Tin rằng đã có key là xong.** Retry producer, `void handle()` và retry topic đều phá được. ✅ Kiểm tra cả ba tầng.

❌ **Tăng partition khi đang cần thứ tự.** ✅ Xem [Partition strategy](02-partition-strategy.md#5-tăng-partition-chuyện-gì-xảy-ra).

❌ **Nới thứ tự mà không xử lý đến muộn ở downstream.** ✅ Version hoặc event time.

## 10. Tình huống thực tế

**Sổ cái.** Key `accountId`, 24 partition, `enable.idempotence=true`, consumer xử lý tuần tự, cột `version` trong DB làm lưới an toàn. Hàng nghìn account chạy song song.

**Analytics firehose.** `analytics.raw-events` 500.000 event/s, key null. Báo cáo theo giờ sort và window theo timestamp trong payload. Ép thứ tự khi ghi chỉ làm giảm throughput.

**Event sourcing giỏ hàng.** Key `cartId`, không bao giờ để null; replay sai thứ tự nghĩa là state sai, không chỉ là chuyện hiệu năng. Lỗi xử lý một giỏ thì dừng **giỏ đó**, không đẩy riêng một event sang retry topic.

## 11. Câu hỏi phỏng vấn

> [!question]- Kafka có đảm bảo thứ tự không?
> Trong một partition. Không trong cả topic. Muốn thứ tự theo entity thì dùng entity làm key.

> [!question]- Cần scale throughput 10 lần mà vẫn giữ thứ tự?
> Hỏi phạm vi thứ tự. Theo entity: thêm partition (qua topic mới), thêm consumer, hoặc song song theo key trong consumer. Toàn cục: nói thẳng không scale được, phải xem lại yêu cầu.

> [!question]- Key đúng rồi mà thứ tự vẫn sai, kiểm tra gì?
> Producer có idempotence không, nhiều producer ghi cùng key không, partitioner có giống nhau không, partition count có đổi không, consumer có xử lý song song hoặc dùng retry topic không.

> [!question]- Idempotent producer giữ thứ tự khi max.in.flight=5 bằng cách nào?
> Mỗi batch có producer ID và sequence theo partition; broker chỉ nhận đúng số tiếp theo, batch đến sớm bị từ chối và gửi lại.

## Tham khảo

- [Apache Kafka: Producer configs](https://kafka.apache.org/44/configuration/producer-configs/)
- [Apache Kafka: Design (message delivery semantics)](https://kafka.apache.org/44/design/design/)
- [confluent-kafka-javascript: MIGRATION.md](https://github.com/confluentinc/confluent-kafka-javascript/blob/master/MIGRATION.md)

---

- ← Trước: [Message size, throughput, latency](05-message-size-throughput-latency.md)
- → Sau: [Retry, DLQ, idempotency](07-retry-dlq-idempotency.md)
