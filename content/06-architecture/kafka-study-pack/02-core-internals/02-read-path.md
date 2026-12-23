---
title: "Read path: fetch, xử lý, commit"
status: done
---

# Read path: fetch, xử lý, commit

> [!summary] Tóm tắt 30 giây
> - Consumer **kéo** (pull) dữ liệu. Broker không đẩy.
> - **Fetch**, **xử lý** và **commit offset** là ba việc tách rời. Kafka không biết bạn xử lý xong hay chưa.
> - Committed offset là offset **sẽ đọc tiếp**, không phải offset vừa xử lý.
> - `read_committed` chỉ đọc tới **LSO** (last stable offset) và bỏ record của transaction bị abort.
> - Duplicate hay mất dữ liệu phụ thuộc vào **thứ tự giữa xử lý và commit** khi có crash.

## Mục lục

- [1. Ba việc tách rời](#1-ba-việc-tách-rời)
- [2. Pull model và long polling](#2-pull-model-và-long-polling)
- [3. Fetch request bên trong broker](#3-fetch-request-bên-trong-broker)
- [4. Các mốc offset và lag](#4-các-mốc-offset-và-lag)
- [5. Isolation level](#5-isolation-level)
- [6. Crash ở đâu thì hậu quả gì](#6-crash-ở-đâu-thì-hậu-quả-gì)
- [7. Đọc từ follower](#7-đọc-từ-follower)
- [8. Cấu hình](#8-cấu-hình)
- [9. Tự kiểm chứng](#9-tự-kiểm-chứng)
- [10. Ví dụ TypeScript](#10-ví-dụ-typescript)
- [11. Failure mode và cách debug](#11-failure-mode-và-cách-debug)
- [12. Lỗi thường gặp](#12-lỗi-thường-gặp)
- [13. Mini scenario](#13-mini-scenario)
- [14. Câu hỏi phỏng vấn](#14-câu-hỏi-phỏng-vấn)

## 1. Ba việc tách rời

```mermaid
sequenceDiagram
    participant App as Code xử lý
    participant C as Consumer client
    participant B as Broker leader
    participant GC as Group coordinator
    C->>B: Fetch từ position
    B-->>C: các record batch
    App->>C: poll()
    C-->>App: tối đa max.poll.records
    App->>App: xử lý
    App->>C: commit
    C->>GC: OffsetCommit
    GC->>GC: ghi vào __consumer_offsets
```

| Việc | Ai làm | Kafka biết gì |
|---|---|---|
| Fetch | Consumer client, thường fetch trước ở nền | Broker biết consumer đã hỏi từ offset nào |
| Xử lý | Code của bạn | **Không biết gì** |
| Commit | Code hoặc auto-commit | Coordinator lưu con số bạn gửi |

`poll()` không chỉ lấy dữ liệu. Khoảng cách giữa hai lần `poll()` là cách client phát hiện consumer bị kẹt (`max.poll.interval.ms`). Heartbeat chạy ở **thread riêng**, không nằm trong `poll()`. Xem [Rebalancing](04-rebalancing.md).

## 2. Pull model và long polling

| | Push | Pull (Kafka) |
|---|---|---|
| Ai quyết định tốc độ | Broker | Consumer |
| Consumer chậm | Broker cần cơ chế backpressure | Consumer hỏi thưa hơn, dữ liệu nằm chờ, **lag tăng** |
| Đọc lại dữ liệu cũ | Khó | `seek()` tới offset bất kỳ còn được giữ |
| Nhược điểm | Dễ làm consumer quá tải | Hỏi liên tục khi topic trống |

Kafka xử lý nhược điểm bằng **long polling**: broker giữ request cho tới khi đủ `fetch.min.bytes` hoặc hết `fetch.max.wait.ms`.

## 3. Fetch request bên trong broker

1. Consumer gửi: "partition X, từ offset N, tối đa M byte".
2. Broker tìm segment chứa N, tra **offset index** (sparse) để có vị trí byte gần nhất phía trước, rồi quét một đoạn ngắn. Xem [Storage](05-storage-segments-indexes.md).
3. Dữ liệu vừa ghi thường còn trong **page cache**, không phải đọc đĩa.
4. Không dùng TLS thì broker gửi thẳng từ page cache ra socket bằng `sendfile` (zero-copy). Có TLS thì phải copy lên user space để mã hoá.
5. Broker trả **nguyên batch** (vẫn nén). Consumer tự giải nén và bỏ các record có offset nhỏ hơn N.

Chi phí định vị một offset gần như không phụ thuộc kích thước log.

## 4. Các mốc offset và lag

```text
offset:   0 ....... 40 ........ 70 ........ 90 ....... 100
                     ^           ^           ^           ^
              committed      position        HW         LEO
              (đã lưu)     (sẽ fetch)   (đọc được tới)  (leader đã ghi)
```

| Mốc | Nghĩa | Nằm ở |
|---|---|---|
| **LEO** | Offset kế tiếp leader sẽ ghi | Broker |
| **HW** | Dưới mốc này mọi replica ISR đã có | Broker |
| **LSO** | Dưới mốc này không còn transaction nào đang mở | Broker |
| **position** | Offset consumer sẽ fetch tiếp | Bộ nhớ consumer |
| **committed** | Nơi bắt đầu lại sau restart hoặc rebalance | `__consumer_offsets` |

**Consumer lag** = mốc đọc được (HW, hoặc LSO với `read_committed`) trừ committed offset. Lag là tín hiệu "consumer không theo kịp", nên bắt đầu điều tra từ phía xử lý: thời gian xử lý, downstream, GC, phân bố partition. Vẫn phải loại trừ broker (đĩa, mạng, quota).

Không có committed offset (group mới, hoặc offset đã hết hạn sau `offsets.retention.minutes`, mặc định 7 ngày kể từ khi group rỗng) thì `auto.offset.reset` quyết định:

| Giá trị | Hành vi |
|---|---|
| `latest` (mặc định) | Chỉ đọc record mới. Partition vừa thêm có thể bị sót record ghi trước khi consumer nhận partition |
| `earliest` | Đọc từ offset cũ nhất còn giữ |
| `by_duration:PT1H` | Đọc từ 1 giờ trước (từ Kafka 4.0) |
| `none` | Báo lỗi |

## 5. Isolation level

Record của transaction được ghi vào log **trước khi** transaction kết thúc. Kết thúc bằng một **control record** (marker COMMIT hoặc ABORT) chiếm một offset.

| `isolation.level` | Consumer thấy | Đọc tới |
|---|---|---|
| `read_uncommitted` (mặc định Java) | Mọi record, kể cả của transaction sẽ abort | HW |
| `read_committed` | Record không transaction và record đã commit | LSO |

Cách lọc: broker chỉ trả dữ liệu dưới LSO, kèm **danh sách transaction đã abort** trong đoạn đó. Consumer client dùng danh sách này để bỏ record.

Hai hệ quả:

- Offset nhận được **không liên tục** (marker và record bị abort chiếm chỗ). Đừng viết code giả định `offset + 1`.
- Một transaction bị treo (mở lâu) **giữ LSO đứng yên**: mọi consumer `read_committed` của partition đó dừng lại, kể cả với record không thuộc transaction.

> [!warning] Mặc định khác nhau giữa các client
> librdkafka, do đó cả `@confluentinc/kafka-javascript`, mặc định `isolation.level=read_committed`. Java client và các CLI mặc định `read_uncommitted`. KafkaJS cũng mặc định chỉ đọc committed.

## 6. Crash ở đâu thì hậu quả gì

```mermaid
flowchart TD
    F["Fetch offset 100 đến 105"] --> A{"Commit trước hay sau xử lý"}
    A -- "xử lý rồi commit" --> B["Crash giữa hai bước: đọc lại từ 100, duplicate"]
    A -- "commit rồi xử lý" --> C["Crash giữa hai bước: đọc từ 106, mất 100 đến 105"]
```

| Thời điểm crash (xử lý trước, commit sau) | Sau restart | Hậu quả |
|---|---|---|
| Trước khi xử lý | Đọc từ 100 | Không sao |
| Xử lý một phần hoặc xong, chưa commit | Đọc từ 100 | Xử lý lại (at-least-once) |
| Đã commit 106 | Đọc từ 106 | Không sao |

Consumer không thể biết mình chết ở điểm nào: nó chỉ có committed offset. Vì vậy chọn **at-least-once** và làm cho xử lý **idempotent** là mặc định hợp lý.

> [!note] Mất thật và tưởng là mất
> "Mất thật": record không bao giờ được xử lý (commit sớm, hết retention trước khi đọc, unclean election). "Tưởng là mất": record đã xử lý hai lần và ghi đè kết quả, hoặc consumer `latest` mới bật nên không thấy dữ liệu cũ. Log vẫn còn record, kiểm tra bằng console consumer trước khi kết luận.

### Auto-commit

`enable.auto.commit=true` (mặc định), mỗi `auto.commit.interval.ms` = 5 giây. Với Java client, commit diễn ra **bên trong `poll()` và `close()`**, cho các offset của lần `poll()` trước. Nếu bạn xử lý xong hết rồi mới `poll()` tiếp trên cùng thread thì đó là at-least-once. Nếu đẩy record sang thread khác hoặc không chờ Promise, offset có thể được commit trước khi xử lý xong: **mất dữ liệu**.

Với client librdkafka, auto-commit chạy định kỳ ở nền trên các offset đã "store". Hãy `await` toàn bộ công việc trong handler.

## 7. Đọc từ follower

Mặc định consumer đọc từ leader, nhưng không bắt buộc. Từ Kafka 2.4 (KIP-392), consumer có thể đọc từ replica **cùng rack** để giảm phí truyền giữa các zone:

```properties
# broker
broker.rack=az-a
replica.selector.class=org.apache.kafka.common.replica.RackAwareReplicaSelector
# consumer
client.rack=az-a
```

Đổi lại, follower biết HW trễ hơn leader một chút nên latency cuối-đến-cuối có thể tăng nhẹ.

## 8. Cấu hình

| Config | Mặc định | Ảnh hưởng | Đặt sai thì |
|---|---|---|---|
| `fetch.min.bytes` | `1` | Broker chờ đủ dữ liệu mới trả | Cao trên topic vắng: mỗi fetch chờ hết `fetch.max.wait.ms` |
| `fetch.max.wait.ms` | `500` | Trần thời gian chờ ở broker | |
| `max.partition.fetch.bytes` | 1 MiB | Trần mỗi partition | Batch đầu lớn hơn vẫn được trả để consumer không kẹt |
| `fetch.max.bytes` | 50 MiB | Trần mỗi request | Quá nhỏ: nhiều round-trip |
| `max.poll.records` | `500` | Số record mỗi `poll()`, không đổi lượng fetch | Quá lớn: vượt `max.poll.interval.ms` |
| `max.poll.interval.ms` | 5 phút | Hạn giữa hai `poll()` | Vượt thì rời group |
| `enable.auto.commit` | `true` | Commit nền | Mất dữ liệu nếu xử lý bất đồng bộ |
| `isolation.level` | `read_uncommitted` (Java) | Có thấy dữ liệu chưa commit | Đọc dữ liệu của transaction bị abort |

## 9. Tự kiểm chứng

Đã chạy trên `cp-kafka:7.8.7`. Tạo một transaction mở dở bằng cách `kill` producer đang chạy, rồi đếm record:

```bash
kafka-console-consumer --bootstrap-server localhost:9092 --topic demo.tx --from-beginning --timeout-ms 6000 | wc -l
# 37   (read_uncommitted)
kafka-console-consumer --bootstrap-server localhost:9092 --topic demo.tx --from-beginning --timeout-ms 6000 \
  --isolation-level read_committed | wc -l
# 33   (4 record của transaction đang mở bị giữ lại)
```

Xem lag của một group:

```bash
kafka-consumer-groups --bootstrap-server localhost:9092 --describe --group demo.g1
# TOPIC  PARTITION  CURRENT-OFFSET  LOG-END-OFFSET  LAG
```

## 10. Ví dụ TypeScript

Mô phỏng thứ tự commit và xử lý. Chạy được bằng `node sim.ts`:

```ts
// mô phỏng: crash giữa xử lý và commit
type Strategy = 'process-then-commit' | 'commit-then-process';

function run(strategy: Strategy, crashAtOffset: number): number[] {
  const log = [0, 1, 2, 3, 4];
  let committed = 0;
  const processed: number[] = [];
  let crashed = false;

  const consume = (): void => {
    for (let offset = committed; offset < log.length; offset++) {
      if (strategy === 'commit-then-process') committed = offset + 1;
      else processed.push(offset);

      if (offset === crashAtOffset && !crashed) {
        crashed = true;
        return; // process chết giữa hai bước
      }

      if (strategy === 'commit-then-process') processed.push(offset);
      else committed = offset + 1;
    }
  };

  consume();
  consume(); // restart
  return processed;
}

console.log(run('process-then-commit', 2)); // [0, 1, 2, 2, 3, 4]  duplicate
console.log(run('commit-then-process', 2)); // [0, 1, 3, 4]        mất offset 2
```

Commit thủ công với `@confluentinc/kafka-javascript` (chưa chạy):

```ts
import { KafkaJS } from '@confluentinc/kafka-javascript';

const kafka = new KafkaJS.Kafka({ kafkaJS: { brokers: ['localhost:9092'] } });
const consumer = kafka.consumer({
  kafkaJS: { groupId: 'billing', autoCommit: false, fromBeginning: true },
});

declare function handleIdempotently(eventId: string, payload: string): Promise<void>;

await consumer.connect();
await consumer.subscribe({ topics: ['order-events'] });
await consumer.run({
  eachMessage: async ({ topic, partition, message }) => {
    const eventId = message.headers?.eventId?.toString() ?? `${topic}-${partition}-${message.offset}`;
    await handleIdempotently(eventId, message.value?.toString() ?? '');
    // commit offset KẾ TIẾP
    await consumer.commitOffsets([{ topic, partition, offset: (BigInt(message.offset) + 1n).toString() }]);
  },
});
```

Commit sau **mỗi** record đơn giản nhưng tốn một request mỗi record. Hệ tải cao nên commit theo lô.

## 11. Failure mode và cách debug

| Triệu chứng | Nguyên nhân hay gặp | Kiểm tra |
|---|---|---|
| Lag tăng đều | Xử lý hoặc downstream chậm | Đo thời gian xử lý mỗi record |
| Một partition lag, các partition khác không | Hot key | [Key design](../03-design-and-architecture/03-key-design.md) |
| Lag đứng yên, consumer không nhận gì dù LEO tăng | `read_committed` và có transaction treo | `kafka-transactions find-hanging`, `describe-producers` |
| Xử lý lại một đoạn sau mỗi deploy | Commit chưa kịp trước khi partition bị revoke | Commit trong callback revoke, xử lý idempotent |
| `OffsetOutOfRange` | Retention đã xoá offset đang cần | Tăng retention, hoặc chấp nhận và chọn `auto.offset.reset` |
| Consumer lag xa làm chậm cả broker | Đọc dữ liệu cũ từ đĩa, đẩy dữ liệu nóng ra khỏi page cache | Tách job replay, đặt quota |

## 12. Lỗi thường gặp

❌ Commit offset của record vừa xử lý (`message.offset`). Restart sẽ đọc lại record đó.

✅ Commit `offset + 1`.

❌ `eachMessage` không `await` công việc (fire-and-forget), giữ auto-commit.

✅ `await` hết, hoặc tự quản lý offset đã hoàn tất liên tục rồi mới commit.

❌ Lag tăng thì thêm consumer vượt quá số partition.

✅ Consumer group chỉ dùng tối đa số consumer bằng số partition. Muốn hơn thì tăng partition, xử lý song song theo key, hoặc dùng [share group](04-rebalancing.md).

## 13. Mini scenario

**Xử lý chậm.** Consumer gọi API ngoài trung bình 300 ms mỗi record, `max.poll.records=500`: một lô mất 150 giây, còn dưới hạn 5 phút. Khi API chậm lên 700 ms, lô mất 350 giây, vượt hạn: consumer rời group giữa chừng và lô được xử lý lại. Sửa: giảm `max.poll.records` xuống 100 (70 giây) và đặt timeout cho lời gọi API.

**Hai chiến lược commit.** Pipeline gom log dùng auto-commit: trùng vài dòng sau crash không sao. Pipeline thanh toán commit sau khi transaction database đã commit, và database có unique key theo `eventId` để lần xử lý lại không trừ tiền hai lần.

## 14. Câu hỏi phỏng vấn

> [!question]- Vì sao Kafka chọn pull?
> Consumer tự điều tiết tốc độ, gom batch theo sức của mình, và đọc lại được từ offset bất kỳ. Broker không phải theo dõi khả năng của từng consumer. Long polling tránh việc hỏi rỗng liên tục.

> [!question]- Offset đã commit nghĩa là dữ liệu đã xử lý an toàn?
> Không. Nó chỉ là con số client gửi lên. Ý nghĩa của nó phụ thuộc code commit trước hay sau khi side effect hoàn tất.

> [!question]- Vì sao consumer `read_committed` bị đứng dù producer thường vẫn ghi?
> Một transaction đang mở giữ LSO. Mọi record sau record đầu tiên của transaction đó chưa được trả, cho tới khi nó commit, abort hoặc hết `transaction.timeout.ms`.

## Tham khảo

- [Consumer configs](https://kafka.apache.org/44/configuration/consumer-configs/)
- [Kafka design: consumer, message delivery semantics](https://kafka.apache.org/44/design/design/)
- [librdkafka configuration](https://github.com/confluentinc/librdkafka/blob/master/CONFIGURATION.md)

---

Bài trước: [Write path](01-write-path.md) · Bài sau: [Replication, ISR, leader election](03-replication-isr-leader-election.md)
