---
title: "Debezium và Change Data Capture"
status: done
---

# Debezium và Change Data Capture

> [!summary] Tóm tắt 30 giây
> - **CDC** đọc **transaction log** của database (PostgreSQL WAL, MySQL binlog) thay vì query lại bảng, nên thấy cả delete và đúng thứ tự commit.
> - **Debezium** là bộ source connector chạy trên Kafka Connect. Mặc định: **snapshot** rồi **streaming**, giao nhận **at-least-once**.
> - PostgreSQL: **replication slot** giữ WAL lại cho tới khi connector xác nhận. Connector chết lâu là đĩa database đầy.
> - Cần event nghiệp vụ thì dùng **outbox pattern**, đừng coi row change là event nghiệp vụ.

## Mục lục

- [1. CDC so với polling và dual write](#1-cdc-so-với-polling-và-dual-write)
- [2. Kiến trúc và hai giai đoạn](#2-kiến-trúc-và-hai-giai-đoạn)
- [3. Change event](#3-change-event)
- [4. Cấu hình PostgreSQL](#4-cấu-hình-postgresql)
- [5. WAL, slot và failover](#5-wal-slot-và-failover)
- [6. Ordering, duplicate, idempotency](#6-ordering-duplicate-idempotency)
- [7. Schema thay đổi](#7-schema-thay-đổi)
- [8. Outbox pattern với NestJS](#8-outbox-pattern-với-nestjs)
- [9. Vận hành](#9-vận-hành)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. CDC so với polling và dual write

| Cách | Thấy delete | Thứ tự, đầy đủ | Tải lên DB | Độ trễ |
|---|---|---|---|---|
| Polling `WHERE updated_at > ?` | Không (trừ soft delete) | Mất trạng thái trung gian, dễ sót khi commit muộn | Query lặp | Theo chu kỳ |
| Ứng dụng tự ghi DB rồi gửi Kafka | Tuỳ code | **Dual write**: một trong hai có thể thất bại | | Thấp |
| CDC đọc log | Có | Mọi thay đổi đã commit, theo thứ tự commit | Thấp hơn, nhưng slot giữ WAL | Thấp |

## 2. Kiến trúc và hai giai đoạn

```mermaid
flowchart LR
    APP["Ứng dụng"] --> DB[("PostgreSQL")]
    DB -->|"logical decoding (WAL)"| DZ["Debezium connector trên Connect"]
    DZ --> T1["shop.public.orders"]
    DZ --> T2["shop.public.customers"]
    T1 --> C["Search, cache, data lake"]
```

Topic mặc định có tên `<topic.prefix>.<schema>.<table>`, message key là **primary key**.

```mermaid
flowchart LR
    A["Snapshot: đọc dữ liệu hiện có, op = r"] --> B["Streaming: đọc WAL từ vị trí ghi nhận lúc snapshot"]
```

| `snapshot.mode` | Hành vi |
|---|---|
| `initial` (mặc định) | Snapshot khi chưa có offset, sau đó streaming |
| `no_data` | Không snapshot dữ liệu, chỉ streaming |
| `when_needed` | Snapshot khi không có offset hoặc vị trí log cũ không còn |
| `initial_only` | Snapshot rồi dừng |
| `always` | Snapshot mỗi lần khởi động |

**Incremental snapshot** chụp bảng theo từng chunk (mặc định 1024 hàng) **song song với streaming**, dừng và tiếp được, kích hoạt bằng signal (bảng signaling hoặc topic Kafka). PostgreSQL có chế độ chỉ đọc (`read.only=true`). Dùng nó khi cần chụp lại một bảng lớn hoặc thêm bảng vào connector đang chạy. Lưu ý connector PostgreSQL không hỗ trợ đổi schema trong lúc incremental snapshot.

## 3. Change event

```json
{
  "before": { "id": 1001, "status": "NEW" },
  "after":  { "id": 1001, "status": "PAID" },
  "source": { "db": "shop", "schema": "public", "table": "orders", "lsn": 24023128, "txId": 556 },
  "op": "u",
  "ts_ms": 1766476800123
}
```

| `op` | Nghĩa | `before` | `after` |
|---|---|---|---|
| `c` | Insert | `null` | Hàng mới |
| `u` | Update | Phụ thuộc `REPLICA IDENTITY` | Hàng sau |
| `d` | Delete | Hàng cũ (ít nhất là key) | `null` |
| `r` | Đọc trong snapshot | `null` | Hàng |
| `t` | Truncate (mặc định bị bỏ qua) | | |

Sau event `d`, Debezium gửi thêm một **tombstone** (cùng key, value `null`) để [log compaction](../01-foundation/11-retention-compaction.md) xoá được key (`tombstones.on.delete`, mặc định `true`). Consumer phải xử lý được value `null`.

Hai bẫy của PostgreSQL:

- `REPLICA IDENTITY DEFAULT` (mặc định): `before` của update/delete không có đủ cột cũ. `ALTER TABLE orders REPLICA IDENTITY FULL` cho đủ, đổi lại WAL lớn hơn.
- Cột lớn lưu **TOAST** mà không đổi sẽ không có trong WAL, Debezium điền `__debezium_unavailable_value`. Ghi đè thẳng giá trị này xuống đích là làm hỏng dữ liệu.

## 4. Cấu hình PostgreSQL

Phiên bản ổn định tại thời điểm viết là **Debezium 3.8.0.Final** (17/12/2026), build trên Kafka Connect 4.4. Cấu hình dưới đây **chưa chạy**.

```properties
# postgresql.conf: wal_level=logical (cần restart), max_slot_wal_keep_size=50GB
connector.class=io.debezium.connector.postgresql.PostgresConnector
plugin.name=pgoutput
database.hostname=db.internal.example
database.port=5432
database.user=cdc_user
database.password=${file:/etc/connect/secrets.properties:db.password}
database.dbname=shop
topic.prefix=shop
table.include.list=public.orders,public.customers
slot.name=debezium_shop
publication.name=dbz_shop
publication.autocreate.mode=filtered
heartbeat.interval.ms=10000
```

`plugin.name` mặc định **không phải** `pgoutput`, nên đặt tường minh. User cần quyền `REPLICATION` và `SELECT` trên bảng được chụp. Mỗi connector dùng slot riêng. `topic.prefix` đổi sau khi chạy sẽ thành pipeline mới.

## 5. WAL, slot và failover

PostgreSQL giữ WAL từ vị trí mà slot đã xác nhận. Đĩa tăng khi:

- Connector dừng hoặc `FAILED` lâu.
- Bảng được theo dõi ít thay đổi trong khi database khác trên cùng instance ghi nhiều: connector không có gì để xác nhận. Khắc phục bằng `heartbeat.interval.ms` kèm `heartbeat.action.query` (ghi vào một bảng nhỏ nằm trong publication).

`max_slot_wal_keep_size` đặt trần: vượt trần thì slot bị vô hiệu, database sống nhưng phải snapshot lại. Bạn chọn rủi ro nào, và phải alert trước khi chạm trần:

```sql
SELECT slot_name, active,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained
FROM pg_replication_slots;
```

Bỏ connector thì phải `SELECT pg_drop_replication_slot('debezium_shop')`, không thì WAL giữ mãi.

Failover primary: với PostgreSQL 17 trở lên có thể đặt `slot.failover=true` và khai báo `synchronized_standby_slots` để slot được đồng bộ sang standby. Thiếu cấu hình này thì sau failover có thể mất thay đổi và phải snapshot lại.

## 6. Ordering, duplicate, idempotency

- **Ordering**: đảm bảo theo key trong một partition. Không đảm bảo giữa các bảng (các topic khác nhau). Một transaction sửa nhiều bảng đến consumer như các event rời. Đổi primary key sinh ra delete và create ở hai key, có thể khác partition.
- **Duplicate**: sau restart hoặc crash, connector đọc lại từ offset đã commit gần nhất. Kafka Connect có [exactly-once cho source](01-kafka-connect.md#8-delivery-semantics) mà Debezium hỗ trợ khi được bật, nhưng consumer vẫn nên idempotent vì còn reprocess và snapshot lại.

```ts
type Row = { id: number; status: string };
type Envelope = { op: 'c' | 'u' | 'd' | 'r'; before: Row | null; after: Row | null; source: { lsn: number } };

const view = new Map<number, { row: Row; lsn: number }>();
const deletedAt = new Map<number, number>(); // nhớ LSN đã xoá để event cũ không "hồi sinh" hàng

function apply(e: Envelope): 'applied' | 'skipped' {
  const id = (e.after ?? e.before)!.id;
  const seen = Math.max(view.get(id)?.lsn ?? -1, deletedAt.get(id) ?? -1);
  if (e.source.lsn <= seen) return 'skipped';
  if (e.op === 'd') { view.delete(id); deletedAt.set(id, e.source.lsn); }
  else view.set(id, { row: e.after!, lsn: e.source.lsn });
  return 'applied';
}

const create: Envelope = { op: 'c', before: null, after: { id: 1, status: 'NEW' }, source: { lsn: 10 } };
const update: Envelope = { op: 'u', before: null, after: { id: 1, status: 'PAID' }, source: { lsn: 20 } };
const remove: Envelope = { op: 'd', before: { id: 1, status: 'PAID' }, after: null, source: { lsn: 30 } };

console.log([create, update, update, remove, create].map(apply));
// [ 'applied', 'applied', 'skipped', 'applied', 'skipped' ]
console.log(view.size); // 0
```

So LSN chỉ có nghĩa trong cùng một database server; sau khi đổi server hoặc khôi phục từ backup cần cơ chế khác (version của hàng).

## 7. Schema thay đổi

DDL ở nguồn đi thẳng vào schema của change event, mà người đổi schema thường không biết ai đang consume. Quy ước an toàn (expand rồi contract):

1. Thêm cột nullable hoặc có default.
2. Consumer cập nhật để chịu được cả hai dạng.
3. Đổi tên hay đổi kiểu: thêm cột mới, ghi song song, chuyển consumer, mới xoá cột cũ.

Đặt kiểm tra compatibility ở [Schema Registry](02-schema-registry.md) và đưa review migration vào quy trình của đội CDC.

## 8. Outbox pattern với NestJS

Ghi dữ liệu nghiệp vụ và event vào bảng `outbox` **trong cùng transaction**; Debezium đọc bảng outbox rồi **Event Router** SMT định tuyến.

```sql
CREATE TABLE outbox (
  id            uuid PRIMARY KEY,
  aggregatetype varchar(255) NOT NULL,  -- quyết định topic
  aggregateid   varchar(255) NOT NULL,  -- message key, giữ ordering theo aggregate
  type          varchar(255) NOT NULL,
  payload       jsonb NOT NULL
);
```

```ts
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class OrdersService {
  constructor(private readonly db: DataSource) {}

  async place(customerId: string, amount: number): Promise<string> {
    const orderId = randomUUID();
    await this.db.transaction(async (tx) => {
      await tx.query('INSERT INTO orders (id, customer_id, amount) VALUES ($1, $2, $3)', [orderId, customerId, amount]);
      await tx.query(
        'INSERT INTO outbox (id, aggregatetype, aggregateid, type, payload) VALUES ($1, $2, $3, $4, $5)',
        [randomUUID(), 'order', orderId, 'OrderPlaced', JSON.stringify({ orderId, customerId, amount })],
      );
    });
    return orderId;
  }
}
```

```properties
table.include.list=public.outbox
transforms=outbox
transforms.outbox.type=io.debezium.transforms.outbox.EventRouter
transforms.outbox.table.fields.additional.placement=type:header:eventType
```

Mặc định topic là `outbox.event.<aggregatetype>`, key là `aggregateid`, `id` nằm trong header để consumer khử trùng lặp. Có thể `DELETE` hàng outbox ngay trong transaction: insert vẫn nằm trong WAL, còn bảng không phình.

| Cách | Ưu | Nhược |
|---|---|---|
| CDC bảng nghiệp vụ | Không sửa code | Lộ cấu trúc bảng thành API, không có ý nghĩa nghiệp vụ |
| Outbox + CDC | Event có chủ đích, không dual write | Sửa code, thêm bảng |
| Outbox + tự poll | Không cần Debezium | Tự lo thứ tự, khoá, tải |

## 9. Vận hành

| Theo dõi | Ý nghĩa |
|---|---|
| Trạng thái task | `FAILED` không tự chạy lại |
| `MilliSecondsBehindSource` (JMX streaming metrics) | Độ trễ từ commit tới connector |
| WAL do slot giữ | Nguy cơ đầy đĩa database |
| Tiến độ snapshot | Snapshot bảng lớn kéo dài và giữ WAL |
| Consumer lag phía sau | Khác với độ trễ của connector |

- Snapshot đầu trên bảng hàng trăm triệu hàng: lên lịch giờ thấp điểm, hoặc `no_data` rồi incremental snapshot.
- Record lớn hơn giới hạn của producer hay topic làm task dừng: xem [kích thước message](../03-design-and-architecture/05-message-size-throughput-latency.md).
- Nâng Debezium: đọc release notes. Ví dụ 3.8.0 đổi mapping cột `FLOAT4` có default của MySQL/MariaDB sang `FLOAT32`, có thể làm fail compatibility check.

## 10. Lỗi thường gặp

❌ Connector dừng qua cuối tuần, đĩa database đầy.
✅ Alert task và WAL retained, đặt `max_slot_wal_keep_size`.

❌ Consumer chỉ xử lý `after`, dữ liệu đã xoá vẫn còn ở search index.
✅ Xử lý `op = d` và tombstone.

❌ Coi `UPDATE orders SET status='PAID'` là event `OrderPaid`.
✅ Update có thể do sửa dữ liệu hay migration. Cần ý nghĩa nghiệp vụ thì outbox.

❌ Downstream chỉ append, tin CDC không trùng.
✅ Upsert theo primary key, so version.

❌ Xoá rồi tạo lại connector với tên khác mỗi lần lỗi.
✅ Hiểu offset gắn với tên connector và `topic.prefix`. Tên mới nghĩa là snapshot lại, slot cũ còn đó.

## 11. Câu hỏi phỏng vấn

> [!question]- CDC khác polling thế nào?
> Đọc log ghi nên thấy mọi thay đổi đã commit kể cả delete, đúng thứ tự, không query lặp. Đổi lại phụ thuộc cơ chế của từng database và phải quản lý log retention.

> [!question]- Outbox giải quyết vấn đề gì?
> Dual write. Ghi dữ liệu và event trong một transaction local, việc đưa lên Kafka do CDC làm lại được nhiều lần.

> [!question]- Outbox có cho exactly-once không?
> Không. Event có thể được gửi lại. Consumer khử trùng lặp bằng event id.

> [!question]- Database primary failover thì CDC ra sao?
> Slot nằm trên primary. Cần failover slot (PostgreSQL 17+, `slot.failover=true`), nếu không thì tạo slot mới và snapshot lại.

## Tham khảo

- [Debezium releases](https://debezium.io/releases/)
- [PostgreSQL connector](https://debezium.io/documentation/reference/stable/connectors/postgresql.html)
- [Outbox Event Router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html)

---

← [ksqlDB](04-ksqldb.md) · [Capacity planning](../05-operations/01-capacity-planning.md) →
