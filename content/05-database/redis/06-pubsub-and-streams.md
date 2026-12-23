---
title: "Pub/Sub và Streams"
status: done
---

# Pub/Sub và Streams

> [!summary] Tóm tắt 30 giây
> - **Pub/Sub**: phát tin tức thời, **không lưu**. Không ai nghe thì tin mất (at-most-once).
> - **Stream**: log append-only có lưu, có **consumer group**, ack và nhận lại tin chưa xử lý (at-least-once).
> - Consumer của Stream phải **idempotent**.

## Mục lục

- [1. Chọn cơ chế nào](#1-chọn-cơ-chế-nào)
- [2. Pub/Sub](#2-pubsub)
- [3. Stream](#3-stream)
- [4. Lỗi thường gặp](#4-lỗi-thường-gặp)
- [5. Câu hỏi phỏng vấn](#5-câu-hỏi-phỏng-vấn)
- [6. Tham khảo](#6-tham-khảo)

## 1. Chọn cơ chế nào

| | Pub/Sub | List | Stream | Kafka |
|---|---|---|---|---|
| Lưu tin | không | tới khi pop | có, tới khi trim | có, theo retention |
| Nhiều nhóm đọc độc lập | có (broadcast) | không | có | có |
| Ack, giao lại | không | tự làm (`BLMOVE`) | có | offset |
| Đọc lại lịch sử | không | không | có | có |
| Hợp với | thông báo realtime, invalidate cache | job đơn giản | event/job cần tin cậy vừa phải | throughput lớn, lưu lâu |

## 2. Pub/Sub

```text
# terminal 1
> SUBSCRIBE news
1) "subscribe"
2) "news"
3) (integer) 1
1) "message"
2) "news"
3) "hello"

# terminal 2
> PUBLISH news hello
(integer) 1
> PUBSUB CHANNELS
1) "news"
> PUBSUB NUMSUB news
1) "news"
2) (integer) 1

# sau khi subscriber thoát
> PUBLISH news lost
(integer) 0
```

- `PUBLISH` trả số subscriber nhận được.
- `PSUBSCRIBE news.*` đăng ký theo pattern.
- Trong RESP2, kết nối đang subscribe chỉ được chạy nhóm lệnh subscribe: cần kết nối riêng.
- Subscriber chậm làm đầy output buffer và bị ngắt (`client-output-buffer-limit pubsub`).
- Trong Cluster, `PUBLISH` thường được lan tới mọi node. **Sharded Pub/Sub** (`SSUBSCRIBE`, `SPUBLISH`, từ 7.0) giới hạn trong shard sở hữu slot của channel.

```js
const sub = redis.duplicate();
await sub.connect();
await sub.subscribe('news', (message) => console.log(message));
await redis.publish('news', 'hello');
```

## 3. Stream

Mỗi entry có ID `ms-sequence` và các cặp field/value. `*` để server tự sinh ID (các ví dụ dùng ID cố định cho dễ đọc).

```text
> XADD orders 1-1 orderId 1001 total 50
"1-1"
> XADD orders 2-1 orderId 1002 total 70
"2-1"
> XADD orders 3-1 orderId 1003 total 20
"3-1"
> XLEN orders
(integer) 3
> XRANGE orders - + COUNT 2
1) 1) "1-1"
   2) 1) "orderId"
      2) "1001"
      3) "total"
      4) "50"
2) 1) "2-1"
   2) 1) "orderId"
      2) "1002"
      3) "total"
      4) "70"
```

Đọc không dùng group: `XREAD BLOCK 5000 STREAMS orders $` (chỉ tin mới). Sau tin đầu nên truyền ID cuối đã nhận thay cho `$` để không lọt tin.

### 3.1. Consumer group

```mermaid
flowchart LR
    P["Producer: XADD"] --> S[("Stream orders")]
    S --> G1["Group billing"]
    S --> G2["Group email"]
    G1 --> C1["consumer c1"]
    G1 --> C2["consumer c2"]
    G2 --> C3["consumer e1"]
```

Mỗi group nhận đủ mọi tin, trong một group mỗi tin chỉ giao cho một consumer.

```text
> XGROUP CREATE orders billing 0
OK
> XREADGROUP GROUP billing c1 COUNT 2 STREAMS orders >
   -> 1-1, 2-1
> XREADGROUP GROUP billing c2 COUNT 2 STREAMS orders >
   -> 3-1
> XACK orders billing 1-1
(integer) 1
> XPENDING orders billing
1) (integer) 2
2) "2-1"
3) "3-1"
4) 1) 1) "c1"
      2) "1"
   2) 1) "c2"
      2) "1"
```

- `0` khi tạo group: đọc từ đầu. `$`: chỉ tin mới. Thêm `MKSTREAM` nếu stream chưa có.
- `>` nghĩa là "tin chưa giao cho ai trong group". Truyền `0` thay vì `>` thì đọc lại **pending của chính consumer đó** (dùng sau khi restart).
- Tin đã giao nhưng chưa `XACK` nằm trong **PEL** (pending entries list).

### 3.2. Nhận lại tin bị bỏ dở

```text
> XPENDING orders billing - + 10
1) 1) "2-1"
   2) "c1"
   3) (integer) 15       # ms kể từ lần giao cuối
   4) (integer) 1        # số lần đã giao
...
> XAUTOCLAIM orders billing c2 500 0
1) "0-0"                 # cursor tiếp theo, 0-0 là đã hết
2) 1) 1) "2-1"
      ...
   2) 1) "3-1"
      ...
3) (empty array)         # ID trong PEL mà entry đã bị xoá
> XINFO GROUPS orders
    "consumers" 2, "pending" 2, "last-delivered-id" "3-1", "entries-read" 3, "lag" 0
```

Số lần giao vượt ngưỡng thì chuyển sang stream "dead letter" rồi `XACK`.

Từ 8.4: `XREADGROUP ... CLAIM <min-idle-ms>` vừa nhận lại tin treo vừa đọc tin mới. Từ 8.8: `XNACK` chủ động trả tin về (chưa chạy).

### 3.3. Giới hạn kích thước

`XACK` **không xoá** entry. Phải trim:

```text
> XADD orders MAXLEN = 2 4-1 orderId 1004 total 5
"4-1"
> XLEN orders
(integer) 2
```

`MAXLEN ~ 100000` (xấp xỉ) rẻ hơn `=`. `MINID` trim theo ID. Trim có thể xoá cả entry chưa xử lý. Từ 8.2 có `KEEPREF | DELREF | ACKED` và lệnh `XACKDEL` để kiểm soát quan hệ với các group.

Từ 8.6, `XADD` có `IDMP <producer-id> <iid>` / `IDMPAUTO <producer-id>` để producer retry không tạo tin trùng.

### 3.4. Worker hoàn chỉnh (node-redis)

```js
try { await redis.xGroupCreate('orders', 'billing', '0', { MKSTREAM: true }); }
catch (e) { if (!e.message.includes('BUSYGROUP')) throw e; }

const reader = redis.duplicate();          // lệnh BLOCK chiếm kết nối
await reader.connect();

while (running) {
  const res = await reader.xReadGroup('billing', 'worker-1',
    { key: 'orders', id: '>' }, { COUNT: 10, BLOCK: 3000 });
  if (!res) continue;
  for (const { id, message } of res[0].messages) {
    try {
      await handleOnce(id, message);       // idempotent
      await redis.xAck('orders', 'billing', id);
    } catch (err) {
      console.error(id, err);              // để lại PEL, sẽ được claim lại
    }
  }
}
```

Node-redis 6 mặc định `commandTimeout` 5 giây: giữ `BLOCK` nhỏ hơn hoặc chỉnh timeout cho kết nối đọc.

## 4. Lỗi thường gặp

- ❌ Dùng Pub/Sub cho đơn hàng → ✅ Stream hoặc message broker.
- ❌ Quên `XACK`: PEL phình, restart xử lý lại.
- ❌ Không trim: stream ăn hết RAM.
- ❌ Không có vòng claim tin treo: consumer chết thì tin nằm mãi.
- ❌ Coi Stream là durable tuyệt đối: nó chịu cùng giới hạn persistence và replication của Redis.

## 5. Câu hỏi phỏng vấn

> [!question]- Đảm bảo exactly-once với Stream được không?
> Không ở tầng giao nhận. Đạt "hiệu ứng một lần" bằng consumer idempotent (unique key ở DB, hoặc ghi nhận id đã xử lý trong cùng transaction).

> [!question]- Stream khác Kafka ở đâu?
> Stream là một key trên một shard, nằm trong RAM. Muốn chia partition phải tự dùng nhiều key. Kafka lưu trên đĩa, partition sẵn, giữ lâu, throughput lớn hơn.

> [!question]- Scale WebSocket server nhiều instance thế nào?
> Mỗi instance subscribe Redis. Ai nhận sự kiện thì `PUBLISH`, instance đang giữ socket của user sẽ đẩy xuống. Cần lưu tin thì thêm Stream hoặc DB.

## 6. Tham khảo

- [Pub/Sub](https://redis.io/docs/latest/develop/pubsub/)
- [Streams](https://redis.io/docs/latest/develop/data-types/streams/)
- [XADD](https://redis.io/docs/latest/commands/xadd/)

---

← Bài trước: [Distributed lock và rate limiting](05-distributed-lock-rate-limit.md) · Bài tiếp: [Pipeline, transaction, Lua script và Functions](07-transactions-lua-functions.md) →
