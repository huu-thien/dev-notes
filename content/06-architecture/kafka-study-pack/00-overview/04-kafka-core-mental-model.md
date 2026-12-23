---
title: "Mental model tổng thể của Kafka"
status: done
---

# Mental model tổng thể của Kafka

> [!summary] Tóm tắt 30 giây
> - Producer ghi vào **một partition** của topic. Partition là log, đơn vị của thứ tự và song song.
> - Mỗi partition có một **leader** và các **follower**. Follower theo kịp thì nằm trong **ISR**.
> - **Consumer group** chia partition cho các thành viên. Các group độc lập với nhau.
> - **Offset** là vị trí đọc của từng group. **Retention** quyết định replay được tới đâu.
> - **KRaft controller** giữ metadata và bầu leader.

## Mục lục

- [1. Ba lớp của bức tranh](#1-ba-lớp-của-bức-tranh)
- [2. Chuỗi nhân quả](#2-chuỗi-nhân-quả)
- [3. Mô phỏng bằng TypeScript](#3-mô-phỏng-bằng-typescript)
- [4. Kafka đảm bảo gì và không đảm bảo gì](#4-kafka-đảm-bảo-gì-và-không-đảm-bảo-gì)
- [5. Năm điều cần nhớ](#5-năm-điều-cần-nhớ)
- [6. Mental model sai](#6-mental-model-sai)
- [7. Mini scenario](#7-mini-scenario)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Ba lớp của bức tranh

Học rời từng định nghĩa thì trả lời được "partition là gì" nhưng không suy ra được "tăng partition thì thứ tự ra sao". Bài này nối các khái niệm với nhau.

### 1.1 Dữ liệu đi từ đâu tới đâu

```mermaid
flowchart LR
    P["Producer"] -- "chọn partition theo key" --> PART["Partition (log)"]
    PART -- "đọc theo offset" --> CG["Consumer group"]
    PART -. "giữ theo retention" .-> RP["Replay"]
```

Phóng to một partition:

```text
offset:   0    1    2    3    4    5    6    7
         [m0] [m1] [m2] [m3] [m4] [m5] [m6] [m7]
          ▲                        ▲     ▲      ▲
   log start offset        committed     HW    LEO = 8
   (dữ liệu cũ hơn đã xoá) của billing
```

| Mốc | Thuộc về | Nghĩa |
|---|---|---|
| **Log start offset** | Partition | Offset nhỏ nhất còn đọc được |
| **LEO** (log end offset) | Mỗi replica | Offset sẽ cấp cho record kế tiếp |
| **High watermark (HW)** | Partition | Consumer chỉ đọc được record **dưới** mốc này (đã đủ replica) |
| **Committed offset** | Từng group | Offset của record **tiếp theo** group sẽ đọc |

Một partition có một HW nhưng nhiều committed offset, mỗi group một cái.

### 1.2 Consumer group

```mermaid
flowchart LR
  subgraph T["Topic orders"]
    P0["Partition 0"]
    P1["Partition 1"]
    P2["Partition 2"]
  end
  subgraph G["Group order-service"]
    C1["Consumer 1"]
    C2["Consumer 2"]
    C3["Consumer 3"]
    C4["Consumer 4<br/>không có partition, đứng chờ"]
  end
  P0 --> C1
  P1 --> C2
  P2 --> C3
```

Với consumer group, số consumer **có việc làm** tối đa bằng số partition. Việc gán không cố định: thành viên vào ra thì rebalance. Share group (4.2+) không bị giới hạn này nhưng cũng không giữ thứ tự xử lý như vậy.

### 1.3 Replication và controller

```mermaid
flowchart TB
    C["KRaft controller quorum"]
    subgraph B1["Broker 1"]
        L["P2 leader"]
    end
    subgraph B2["Broker 2"]
        F1["P2 follower trong ISR"]
    end
    subgraph B3["Broker 3"]
        F2["P2 follower trong ISR"]
    end
    F1 -- "fetch" --> L
    F2 -- "fetch" --> L
    C -. "metadata, bầu leader" .-> B1
```

- Follower **kéo** dữ liệu từ leader, leader không đẩy.
- Mọi lệnh ghi đi qua leader. Đọc mặc định cũng ở leader. Có thể cho consumer đọc từ follower cùng rack (`client.rack` kèm `replica.selector.class`, từ 2.4) để giảm chi phí mạng liên zone.
- Replication để **chịu lỗi**, không để tăng khả năng ghi.

## 2. Chuỗi nhân quả

1. **Producer → partition.** Code gửi vào topic, nhưng client phải chọn một partition. Có key: `murmur2(key) mod số partition` (client Java). Không có key: gom một lượng dữ liệu vào một partition rồi mới đổi (sticky), không phải round-robin từng record. Vì vậy **thiết kế key quyết định thứ tự**.

   > [!warning]
   > Client dựa trên librdkafka mặc định dùng hàm băm khác (CRC32). Trộn client Java và librdkafka trên cùng topic thì phải cấu hình `partitioner` cho giống nhau. `@confluentinc/kafka-javascript` ở chế độ API KafkaJS đã mặc định `murmur2_random`.

2. **Partition → leader.** Mỗi partition có một leader trên một broker. Leader chết thì phải bầu leader mới rồi mới ghi đọc tiếp được.
3. **Leader → ISR → HW.** Follower theo kịp (trong `replica.lag.time.max.ms`, mặc định 30 s) thuộc ISR. HW chỉ tiến khi các replica trong ISR đã có record. Leader mới được chọn từ ISR, từ 4.x còn có **ELR** (Eligible Leader Replicas, bật mặc định cho cluster mới từ 4.1).
4. **`acks` và `min.insync.replicas`.** `acks=all` (mặc định) chờ mọi replica trong ISR. `min.insync.replicas` là số ISR tối thiểu để còn nhận ghi. Cấu hình phổ biến: RF=3, `min.insync.replicas=2`.
5. **Partition → consumer.** Trong một group, mỗi partition một consumer.
6. **Partition → nhiều group.** Mỗi group có offset riêng.
7. **Offset + retention → replay.** Offset là con trỏ, dữ liệu vẫn trên đĩa tới khi retention xoá hoặc compaction nén. Offset đã commit của group không còn hoạt động cũng hết hạn (`offsets.retention.minutes`, mặc định 7 ngày).
8. **Thứ tự** là hệ quả: chỉ có trong một partition. Cần thứ tự giữa các event của một entity thì dùng ID của entity làm key.

## 3. Mô phỏng bằng TypeScript

Đoạn này **không phải Kafka**, chỉ là mô hình trong bộ nhớ để thấy log, key và offset theo group hoạt động cùng nhau. Chạy được bằng Node 24+.

```ts
type Rec = { key: string; value: string };

function murmur2(data: Buffer): number {
  const m = 0x5bd1e995;
  let h = (0x9747b28c ^ data.length) | 0;
  let i = 0;
  for (; i + 4 <= data.length; i += 4) {
    let k = Math.imul(data.readInt32LE(i), m);
    k = Math.imul(k ^ (k >>> 24), m);
    h = Math.imul(h, m) ^ k;
  }
  const rest = data.length - i;
  if (rest === 3) h ^= data[i + 2] << 16;
  if (rest >= 2) h ^= data[i + 1] << 8;
  if (rest >= 1) h = Math.imul(h ^ data[i], m);
  h = Math.imul(h ^ (h >>> 13), m);
  return h ^ (h >>> 15);
}

const partitionFor = (key: string, n: number) => (murmur2(Buffer.from(key)) & 0x7fffffff) % n;

class Topic {
  logs: Rec[][];
  private offsets = new Map<string, number>(); // "group/partition" -> offset kế tiếp

  constructor(partitions: number) {
    this.logs = Array.from({ length: partitions }, () => []);
  }
  send(rec: Rec) {
    const p = partitionFor(rec.key, this.logs.length);
    this.logs[p].push(rec); // chỉ nối vào cuối
    return p;
  }
  poll(group: string): string[] {
    return this.logs.flatMap((log, p) => {
      const from = this.offsets.get(`${group}/${p}`) ?? 0;
      this.offsets.set(`${group}/${p}`, log.length); // "commit"
      return log.slice(from).map((r) => `p${p} ${r.key} ${r.value}`);
    });
  }
  reset(group: string) {
    this.logs.forEach((_, p) => this.offsets.delete(`${group}/${p}`));
  }
}

const t = new Topic(3);
for (const [key, value] of [['order-1', 'Created'], ['order-2', 'Created'], ['order-1', 'Paid']]) {
  t.send({ key, value });
}
console.log(t.poll('billing'));   // [ 'p0 order-2 Created', 'p1 order-1 Created', 'p1 order-1 Paid' ]
console.log(t.poll('billing'));   // []
console.log(t.poll('analytics').length); // 3
t.reset('billing');
console.log(t.poll('billing').length);   // 3
console.log(partitionFor('order-1', 3), partitionFor('order-1', 4)); // 1 2
```

Dòng cuối là lý do không nên tuỳ tiện tăng partition: cùng key `order-1` đổi chỗ từ partition 1 sang 2. Hàm băm này cho cùng kết quả với console producer của Kafka 3.8 trên các key đã thử.

## 4. Kafka đảm bảo gì và không đảm bảo gì

| Đảm bảo | Điều kiện |
|---|---|
| Thứ tự ghi được giữ trong một partition | Idempotent producer (mặc định) để retry không đảo thứ tự |
| Record đã commit không mất khi broker hỏng | Còn ít nhất một replica đủ điều kiện, không bật unclean leader election |
| Retry của producer không tạo bản trùng | Trong phạm vi một phiên producer. Ứng dụng tự gọi `send` lại thì vẫn trùng |
| Ghi atomic nhiều partition kèm offset | Dùng transaction |

| Không đảm bảo | Ai phải lo |
|---|---|
| Thứ tự toàn topic | Thiết kế key, hoặc một partition |
| Consumer xử lý đúng một lần với hệ thống ngoài | Ứng dụng: idempotency |
| Dữ liệu tồn tại mãi | Cấu hình retention |
| Đã fsync xuống đĩa khi trả ack | Kafka dựa vào replication, không fsync từng record |

## 5. Năm điều cần nhớ

1. **Kafka là log, không phải queue.** Đọc không xoá.
2. **Partition, không phải topic, là đơn vị thứ tự và song song.**
3. **Offset thuộc về consumer group**, không phải thuộc về message.
4. **Replication để chịu lỗi**, không phải để scale.
5. **Trong một group thì chia nhau, giữa các group thì độc lập.**

## 6. Mental model sai

| ❌ Sai | Vì sao trông hợp lý | ✅ Đúng |
|---|---|---|
| Cả topic có thứ tự | Demo một partition thì đúng | Chỉ trong partition |
| Đọc xong là xoá | Thói quen từ queue | Còn theo retention |
| Thêm replica thì nhanh hơn | "Nhiều bản sao, nhiều nguồn đọc" | Replica để chịu lỗi, ghi còn chậm hơn một chút |
| `group.id` chỉ là cái tên | Nó chỉ là một dòng cấu hình | Quyết định chia việc hay nhận bản sao riêng |
| Tăng partition lúc nào cũng an toàn | Lệnh chạy được ngay | Đổi ánh xạ key, và không giảm lại được |
| Leader nhận là an toàn | Send không lỗi | Phụ thuộc `acks`, ISR, `min.insync.replicas` |

## 7. Mini scenario

**Scale consumer.** `payment-events` 6 partition, 2 instance, mỗi cái 3 partition. Mùa sale scale lên 6 instance, mỗi cái 1 partition. Scale lên 8 thì 2 cái đứng không. Muốn hơn phải tăng partition (cân nhắc thứ tự) hoặc xử lý song song theo key bên trong consumer.

**Replay.** Logic tính điểm thưởng sai suốt 2 tuần, retention 30 ngày: sửa code, dừng consumer, reset offset về mốc 2 tuần trước (`--to-datetime`), chạy lại. Việc cộng điểm phải idempotent, nếu không sẽ cộng hai lần. Retention chỉ 3 ngày thì không làm được.

**Thứ tự và throughput.** Dùng `order_id` làm key thì `Created → Paid → Shipped` đúng thứ tự. Nhưng một đơn bị lỗi gửi lặp hàng nghìn event sẽ dồn vào một partition, các partition khác rảnh cũng không giúp được.

## 8. Câu hỏi phỏng vấn

> [!question]- Offset là gì, ai quản lý?
> Số thứ tự của record trong một partition. Tiến độ đọc được lưu **theo từng group** (topic `__consumer_offsets`), committed offset là offset của record kế tiếp. Cùng một record có thể "đã đọc" với group này và "chưa đọc" với group khác.

> [!question]- Tăng partition của topic đang chạy thì sao?
> Record mới có cùng key có thể sang partition khác record cũ, nên thứ tự theo key bị đứt ở thời điểm đó. Consumer bị rebalance. Không giảm lại được. Cách an toàn khi cần giữ thứ tự: chờ consumer đọc hết rồi mới đổi, hoặc tạo topic mới và chuyển sang.

> [!question]- High watermark khác log end offset thế nào?
> LEO là vị trí ghi của một replica. HW là mốc mà dữ liệu bên dưới đã có ở các replica trong ISR, consumer chỉ đọc tới đó. Nhờ vậy consumer không đọc phải record có thể biến mất khi đổi leader.

> [!question]- Một broker chết thì consumer có mất dữ liệu không?
> Với RF=3, `min.insync.replicas=2`, `acks=all`: không. Controller bầu leader mới từ ISR, client tự cập nhật metadata và tiếp tục. Với RF=1 thì partition đó ngừng phục vụ tới khi broker trở lại, mất đĩa là mất dữ liệu.

## Tham khảo

- [Kafka Design: Replication](https://kafka.apache.org/documentation/#replication)
- [Kafka Design: The Consumer](https://kafka.apache.org/documentation/#theconsumer)
- [Eligible Leader Replicas](https://kafka.apache.org/44/operations/eligible-leader-replicas/)

---

← [Khi nào không nên dùng](03-when-not-to-use-kafka.md) | Bài sau: [Events và event streaming](../01-foundation/01-events-and-event-streaming.md) →
