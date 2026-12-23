---
title: "Retention, archival và drop partition"
status: done
---

# Retention, archival và drop partition

> [!summary] Tóm tắt 30 giây
> - Bỏ cả partition là thao tác catalog: không quét dòng, không dead tuple, gần như không sinh WAL, trả lại đĩa ngay.
> - PostgreSQL không có lệnh `DROP PARTITION`. Bạn `DETACH PARTITION` rồi `DROP TABLE` (hoặc `DROP TABLE` thẳng partition).
> - `DROP`/`DETACH` thường cần `ACCESS EXCLUSIVE` trên **bảng cha**. Nhanh khi có được lock, nhưng lúc chờ lock nó chặn cả query mới. Luôn đặt `lock_timeout`.
> - `DETACH ... CONCURRENTLY` (từ 14) nhẹ lock hơn, có điều kiện đi kèm.
> - Tạo partition tương lai và bỏ partition cũ phải được tự động hóa và giám sát.

## Mục lục

- [1. Vòng đời dữ liệu](#1-vòng-đời-dữ-liệu)
- [2. DELETE so với bỏ partition](#2-delete-so-với-bỏ-partition)
- [3. Lock khi detach và drop](#3-lock-khi-detach-và-drop)
- [4. DETACH CONCURRENTLY](#4-detach-concurrently)
- [5. Foreign key trỏ vào bảng partitioned](#5-foreign-key-trỏ-vào-bảng-partitioned)
- [6. Archival](#6-archival)
- [7. Nạp và gắn partition](#7-nạp-và-gắn-partition)
- [8. Tự động hóa](#8-tự-động-hóa)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

Ví dụ tiếp tục dùng `events` và `event_payloads` ở [bài 3](03-partition-pruning-query-shape-and-index-strategy.md).

> [!note]
> `event_payloads` có foreign key vào `events`. Trước khi bỏ một partition tháng của `events` ở mục 2 đến 4, hãy bỏ partition payload cùng tháng (`DROP TABLE event_payloads_2026_02;` và tương tự). Mục 5 giải thích lý do.

## 1. Vòng đời dữ liệu

```mermaid
flowchart LR
    H["Hot: tháng hiện tại<br/>ghi và đọc liên tục"] --> W["Warm: vài tháng gần<br/>báo cáo"]
    W --> C["Cold: quá retention window"]
    C -->|được phép xóa| D["DETACH rồi DROP"]
    C -->|phải giữ| A["DETACH rồi chuyển schema<br/>hoặc export ra ngoài"]
```

Với range theo thời gian, mỗi partition là một "thế hệ" dữ liệu. Retention trở thành "bỏ partition cũ nhất", lặp đều đặn.

Ranh giới partition phải quyết định **cùng lúc** với retention window:

- Retention "24 tháng" → partition theo tháng.
- Retention "đúng 90 ngày" + partition theo tháng → hoặc chấp nhận giữ tối thiểu 90 ngày (dữ liệu sống 90-120 ngày), hoặc partition theo ngày/tuần. Đừng quay lại `DELETE` phần lẻ bên trong partition.

Nghĩ tới retention **sau khi** bảng đã hàng trăm triệu dòng thì phải dọn một lần rất lớn hoặc migrate, cả hai đều rủi ro.

## 2. DELETE so với bỏ partition

Đo trên bản sao không partition (136 MB, 1,2 triệu dòng), tắt autovacuum cho bảng để quan sát:

```sql
CREATE TABLE d_plain (LIKE events_plain);
INSERT INTO d_plain SELECT * FROM events_plain ORDER BY occurred_at;
ALTER TABLE d_plain ADD PRIMARY KEY (id);
CREATE INDEX ON d_plain (occurred_at);
ALTER TABLE d_plain SET (autovacuum_enabled = false);
VACUUM ANALYZE d_plain;
CHECKPOINT;

SELECT pg_current_wal_lsn() AS l0 \gset
DELETE FROM d_plain WHERE occurred_at < '2026-03-01';   -- 2 tháng đầu
SELECT pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), :'l0'));
```

Và bỏ một partition tháng (93 046 dòng, 16 MB):

```sql
ALTER TABLE events DETACH PARTITION events_2026_02;   -- sau khi đã bỏ payload tương ứng
DROP TABLE events_2026_02;
```

| Đo được | `DELETE` 196 061 dòng | `DETACH` + `DROP` 93 046 dòng |
|---|---|---|
| Thời gian | 393 ms | 86 ms + 11 ms |
| WAL | 24 MB | 139 kB |
| Dead tuple | 196 061 | 0 |
| Kích thước file sau đó | 136 MB, sau `VACUUM` **vẫn 136 MB** | Trả lại 16 MB ngay |

Hai dòng dữ liệu khác số lượng nên đừng chia tỷ lệ thời gian. Điểm chính là **hình dạng** chi phí: `DELETE` tăng theo số dòng, bỏ partition gần như không.

`VACUUM` thường chỉ đánh dấu chỗ trống để tái dùng, chỉ cắt được file khi phần trống nằm ở **cuối**. Muốn trả đĩa phải `VACUUM FULL` (hoặc `REPACK` từ PostgreSQL 19). Xem [bloat](../05-maintenance-and-bloat/02-table-bloat-and-index-bloat.md).

`DELETE` vẫn hợp lý khi số dòng nhỏ, hoặc điều kiện xóa không trùng ranh giới partition (ví dụ xóa dữ liệu của một người dùng theo yêu cầu). Khi đó xóa theo lô nhỏ.

## 3. Lock khi detach và drop

| Thao tác | Lock trên bảng cha |
|---|---|
| `CREATE TABLE ... PARTITION OF` | `ACCESS EXCLUSIVE` |
| `ALTER TABLE ... ATTACH PARTITION` | `SHARE UPDATE EXCLUSIVE` (không chặn đọc/ghi) |
| `DROP TABLE <partition>` | `ACCESS EXCLUSIVE` |
| `DETACH PARTITION` | `ACCESS EXCLUSIVE` |
| `DETACH PARTITION ... CONCURRENTLY` | `SHARE UPDATE EXCLUSIVE` |

Hàng chờ lock là chỗ gây sự cố. Ba session:

```sql
-- Session A: transaction đọc dài
BEGIN;
SELECT count(*) FROM events WHERE occurred_at >= '2026-12-01';
SELECT pg_sleep(8);
COMMIT;

-- Session B: bỏ một partition hoàn toàn không liên quan
ALTER TABLE events DETACH PARTITION events_2026_05;       -- treo

-- Session C: query bình thường, tới sau B
SET statement_timeout = '2s';
SELECT count(*) FROM events WHERE occurred_at >= '2026-12-01';
-- ERROR:  canceling statement due to statement timeout
```

```text
 pid  | wait_event_type | state  | blocked_by |                    q
------+-----------------+--------+------------+-----------------------------------------
 5986 | Timeout         | active | {}         | BEGIN; SELECT count(*) FROM events ...
 5989 | Lock            | active | {5986}     | ALTER TABLE events DETACH PARTITION ...
```

```mermaid
sequenceDiagram
    participant A as Session A đọc dài
    participant B as Session B DETACH
    participant C as Session C SELECT
    A->>A: giữ ACCESS SHARE trên events
    B->>B: xin ACCESS EXCLUSIVE, phải chờ A
    C->>C: xin ACCESS SHARE, xếp sau B
    Note over C: bị chặn dù không xung đột với A
    A-->>B: COMMIT
    B-->>C: DETACH xong
```

✅ Đặt `lock_timeout` ngắn và thử lại:

```sql
SET lock_timeout = '2s';
ALTER TABLE events DETACH PARTITION events_2026_06;
-- ERROR:  canceling statement due to lock timeout
```

Xem thêm [lock](../04-concurrency-and-locking/02-row-table-and-advisory-locks.md).

## 4. DETACH CONCURRENTLY

Chạy bằng hai transaction nội bộ: đánh dấu partition "đang detach", commit, chờ mọi transaction đang dùng bảng cha kết thúc, rồi hoàn tất. Đọc/ghi trên bảng cha không bị chặn.

```sql
BEGIN;
ALTER TABLE events DETACH PARTITION events_2026_03 CONCURRENTLY;
-- ERROR:  ALTER TABLE ... DETACH CONCURRENTLY cannot run inside a transaction block
ROLLBACK;

-- khi còn default partition
ALTER TABLE events DETACH PARTITION events_2026_03 CONCURRENTLY;
-- ERROR:  cannot detach partitions concurrently when a default partition exists
```

Chạy thành công, bảng tách ra được gắn thêm `CHECK` đúng bằng cận cũ, tiện để attach lại mà không phải quét:

```text
Check constraints:
    "events_2026_03_occurred_at_check" CHECK (occurred_at IS NOT NULL AND occurred_at >= '2026-03-01 00:00:00+00'::timestamp with time zone AND occurred_at < '2026-04-01 00:00:00+00'::timestamp with time zone)
```

Nếu lệnh bị hủy hoặc mất kết nối giữa chừng, partition ở trạng thái lơ lửng. Ở đây một transaction `REPEATABLE READ` đang mở và ta đặt `statement_timeout = '3s'`:

```sql
ALTER TABLE events DETACH PARTITION events_2026_06 CONCURRENTLY;
-- ERROR:  canceling statement due to statement timeout

SELECT inhrelid::regclass, inhdetachpending FROM pg_inherits
WHERE inhparent = 'events'::regclass AND inhdetachpending;
--  events_2026_06 | t

ALTER TABLE events DETACH PARTITION events_2026_07 CONCURRENTLY;
-- ERROR:  partition "events_2026_06" already pending detach in partitioned table "public.events"
-- HINT:  Use ALTER TABLE ... DETACH PARTITION ... FINALIZE to complete the pending detach operation.

ALTER TABLE events DETACH PARTITION events_2026_06 FINALIZE;
```

Mỗi bảng cha chỉ có tối đa một partition đang pending. Job retention nên kiểm tra `inhdetachpending` trước khi chạy.

## 5. Foreign key trỏ vào bảng partitioned

Khi `event_payloads` tham chiếu `events`, PostgreSQL không cho bỏ dữ liệu còn đang được tham chiếu:

```sql
ALTER TABLE events DETACH PARTITION events_2026_01;
-- ERROR:  removing partition "events_2026_01" violates foreign key constraint "event_payloads_event_id_occurred_at_fkey1"
-- DETAIL:  Key (event_id, occurred_at)=(1, 2026-01-01 00:00:26+00) is still referenced from table "event_payloads".

DROP TABLE events_2026_01;
-- ERROR:  cannot drop table events_2026_01 because other objects depend on it
-- HINT:  Use DROP ... CASCADE to drop the dependent objects too.
```

❌ **Đừng nghe theo HINT**: `CASCADE` xóa chính foreign key của `event_payloads`, không xóa dữ liệu mồ côi.

Phải bỏ phía tham chiếu trước. Lưu ý: chỉ detach partition bên con là chưa đủ, vì bảng đã tách **vẫn giữ** foreign key:

```sql
ALTER TABLE event_payloads DETACH PARTITION event_payloads_2026_01;
ALTER TABLE events DETACH PARTITION events_2026_01;
-- ERROR:  removing partition "events_2026_01" violates foreign key constraint "event_payloads_2026_01_event_id_occurred_at_fkey"

DROP TABLE event_payloads_2026_01;          -- hoặc DROP CONSTRAINT nếu cần giữ để archive
ALTER TABLE events DETACH PARTITION events_2026_01;   -- thành công
```

Thứ tự đúng luôn là **con trước, cha sau**. Partition các bảng liên quan cùng ranh giới để làm được việc này. Tên constraint do PostgreSQL sinh, trên hệ thống của bạn có thể khác.

## 6. Archival

| Cách | Hợp với | Được | Mất |
|---|---|---|---|
| Drop hẳn | Log debug, dữ liệu không cần giữ | Đơn giản nhất | Không khôi phục được ngoài backup |
| Detach, chuyển schema `archive` | Thỉnh thoảng còn tra cứu (báo cáo tài chính) | Vẫn SQL được, bảng chính gọn | Vẫn tốn đĩa và backup |
| Detach, chuyển tablespace rẻ | Giữ lâu, ít đọc | Rẻ hơn | `SET TABLESPACE` chép lại toàn bộ file và khóa bảng đó |
| Detach, export ra object storage | Giữ nhiều năm | Rẻ nhất, database nhỏ | Muốn truy vấn phải nạp lại |

```sql
CREATE SCHEMA archive;
ALTER TABLE events_2026_01 SET SCHEMA archive;

COPY archive.events_2026_01 TO '/tmp/events_2026_01.csv' (FORMAT csv, HEADER);
-- COPY 103015
DROP TABLE archive.events_2026_01;
```

`COPY ... TO 'file'` ghi trên **máy chủ** database và cần quyền cao (superuser hoặc `pg_write_server_files`). Từ máy client dùng `\copy`. Từ PostgreSQL 19, `COPY bang_cha TO` chạy trực tiếp được trên bảng partitioned.

Trước khi `DROP`: đối chiếu số dòng và checksum của file export, rồi thử nạp lại. `DROP TABLE` đã commit thì không undo được. Tách bước detach → export → kiểm tra → drop để còn dừng được giữa chừng.

## 7. Nạp và gắn partition

Chiều ngược lại cũng rất hữu ích: nạp dữ liệu vào một bảng rời, rồi gắn vào.

```sql
CREATE TABLE stage (LIKE events INCLUDING DEFAULTS INCLUDING CONSTRAINTS);
-- COPY dữ liệu vào stage, tạo PK và các index giống bảng cha
ALTER TABLE stage ADD CONSTRAINT stage_bound
    CHECK (occurred_at >= '2027-03-01' AND occurred_at < '2027-04-01');
ALTER TABLE events ATTACH PARTITION stage FOR VALUES FROM ('2027-03-01') TO ('2027-04-01');
ALTER TABLE stage DROP CONSTRAINT stage_bound;   -- đã thừa
```

`ATTACH` phải chứng minh mọi dòng nằm trong cận. Có `CHECK` hợp lệ phù hợp thì bỏ qua được việc quét. Với 1 triệu dòng đã có sẵn index, đo được:

| `ATTACH PARTITION` | Thời gian |
|---|---|
| Không có `CHECK` | 255 ms |
| Có `CHECK` khớp cận | 10 ms |

Nếu chạy tiếp mục 8 trên cùng database, hãy detach và drop `stage` trước.

Thời gian quét tăng theo kích thước, và trong lúc đó bảng đang attach bị `ACCESS EXCLUSIVE`. Nếu bảng cha có default partition, default cũng bị khóa và quét, trừ khi nó có `CHECK` loại trừ khoảng mới.

## 8. Tự động hóa

Hai việc định kỳ: **tạo trước** partition tương lai, và **bỏ** partition quá hạn.

```sql
CREATE OR REPLACE PROCEDURE ensure_monthly_partitions(
    p_parent regclass, p_months_ahead int, p_now timestamptz DEFAULT now())
LANGUAGE plpgsql AS $$
DECLARE m timestamptz; child text; base text;
BEGIN
  SELECT relname INTO base FROM pg_class WHERE oid = p_parent;
  FOR i IN 0..p_months_ahead LOOP
    m := date_trunc('month', p_now, 'UTC') + make_interval(months => i);
    child := base || '_' || to_char(m AT TIME ZONE 'UTC', 'YYYY_MM');
    IF to_regclass(child) IS NULL THEN
      EXECUTE format('CREATE TABLE %I PARTITION OF %s FOR VALUES FROM (%L) TO (%L)',
                     child, p_parent, m, m + interval '1 month');
      RAISE NOTICE 'created %', child;
    END IF;
  END LOOP;
END $$;

SET timezone = 'UTC';
CALL ensure_monthly_partitions('events', 3);
-- NOTICE:  created events_2027_02
-- NOTICE:  created events_2027_03
CALL ensure_monthly_partitions('events', 3);   -- chạy lại: không làm gì
```

(Chạy ngày 2026-12-22, `events_2027_01` đã có.) `date_trunc` ba tham số và `make_interval` cộng tháng theo `timezone` của session, nên giữ `UTC` khi gọi.

Tìm partition quá hạn từ chính cận của nó, không đoán từ tên:

```sql
SELECT c.relname
FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
WHERE i.inhparent = 'events'::regclass
  AND (regexp_match(pg_get_expr(c.relpartbound, c.oid), 'TO \(''([^'']+)'''))[1]::timestamptz
      <= timestamptz '2026-12-22' - interval '6 months'
ORDER BY 1;
--  events_2026_03, events_2026_04, events_2026_05
```

Lịch chạy: cron ngoài, scheduler của ứng dụng, hoặc extension `pg_cron`. Extension [pg_partman](https://github.com/pgpartman/pg_partman) (5.x) làm sẵn cả hai việc: `create_parent()` khai báo, `run_maintenance()` tạo trước và áp retention (cấu hình trong `part_config`, mặc định giữ lại bảng đã detach vì `retention_keep_table = true`), có background worker riêng.

Giám sát tối thiểu:

- Số partition tương lai còn lại (cảnh báo khi dưới ngưỡng).
- Số partition tổng: tăng mãi không giảm nghĩa là retention job đã chết.
- Số dòng trong default partition.
- Partition đang `inhdetachpending`.

## 9. Lỗi thường gặp

❌ Cron chạy `DELETE` hàng trăm triệu dòng mỗi tháng. → ✅ Range theo thời gian, bỏ cả partition.

❌ "Drop partition tức thời nên chạy lúc nào cũng được." → ✅ `lock_timeout`, retry, hoặc `CONCURRENTLY`.

❌ `DROP TABLE ... CASCADE` cho qua lỗi foreign key. → ✅ Bỏ dữ liệu tham chiếu trước.

❌ Partition theo ngày cho bảng ít dữ liệu, sau 1,5 năm có hơn 500 partition. → ✅ Chọn độ mịn theo retention và lượng dữ liệu.

❌ Tạo partition bằng tay mỗi tháng. → ✅ Tự động và có cảnh báo.

❌ Drop rồi mới nghĩ tới yêu cầu lưu trữ. → ✅ Chốt chính sách compliance trước. Nhớ rằng dữ liệu đã drop vẫn còn trong backup và WAL archive theo chính sách của chúng.

## 10. Câu hỏi phỏng vấn

> [!question]- Vì sao không chạy DELETE định kỳ bằng cron?
> `DELETE` phải tìm và đánh dấu từng dòng, sinh WAL theo số dòng, để lại dead tuple và bloat index, làm autovacuum và replica thêm việc, và thường không trả lại đĩa. Bỏ partition chỉ sửa catalog và xóa file.

> [!question]- Detach partition chỉ mất vài ms nhưng API timeout hàng loạt. Vì sao?
> Lệnh chờ `ACCESS EXCLUSIVE` phía sau một transaction dài, và mọi query đến sau xếp hàng sau nó. Dùng `lock_timeout` kèm retry, `DETACH ... CONCURRENTLY`, và xử lý transaction dài.

> [!question]- DETACH CONCURRENTLY có hạn chế gì?
> Không chạy trong transaction block, không dùng được khi có default partition, vẫn phải chờ các transaction cũ kết thúc, và nếu bị ngắt thì phải `FINALIZE`.

> [!question]- Vì sao DETACH trước rồi mới DROP, không DROP thẳng?
> Tách được hai rủi ro: detach đảo ngược được bằng attach lại, còn drop thì không. Ở giữa có thể export, kiểm tra, hoặc chờ vài ngày xem có ai còn cần.

## Tham khảo

- [ALTER TABLE: ATTACH và DETACH PARTITION](https://www.postgresql.org/docs/current/sql-altertable.html)
- [Partition Maintenance](https://www.postgresql.org/docs/current/ddl-partitioning.html#DDL-PARTITIONING-DECLARATIVE-MAINTENANCE)
- [Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- [pg_partman](https://github.com/pgpartman/pg_partman)

---

- Trước: [Pruning, query shape và index](03-partition-pruning-query-shape-and-index-strategy.md)
- Tiếp: [Anti-pattern và chi phí vận hành](05-partitioning-anti-patterns-and-operational-costs.md)
