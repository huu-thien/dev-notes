---
title: "Anti-pattern partitioning và chi phí vận hành"
status: done
---

# Anti-pattern partitioning và chi phí vận hành

> [!summary] Tóm tắt 30 giây
> - Sai lầm gốc: chọn giải pháp trước khi xác nhận nguyên nhân.
> - Quá nhiều partition làm tăng thời gian lập plan, bộ nhớ mỗi session và số lock.
> - Autovacuum **không** `ANALYZE` bảng cha. Phải tự chạy.
> - Không có unique toàn cục, `ON CONFLICT` cần đúng constraint có partition key.
> - Migrate bảng đang chạy được bằng cách gắn chính nó làm một partition, chuẩn bị trước để bước khóa chỉ mất mili giây.

## Mục lục

- [1. Cây quyết định](#1-cây-quyết-định)
- [2. Chín anti-pattern](#2-chín-anti-pattern)
- [3. Chi phí khi quá nhiều partition](#3-chi-phí-khi-quá-nhiều-partition)
- [4. Chi phí ẩn khác](#4-chi-phí-ẩn-khác)
- [5. Migrate một bảng đang chạy](#5-migrate-một-bảng-đang-chạy)
- [6. Từ triệu chứng tới hướng xử lý](#6-từ-triệu-chứng-tới-hướng-xử-lý)
- [7. Ma trận chi phí](#7-ma-trận-chi-phí)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Cây quyết định

```mermaid
flowchart TD
    Q0{"Đã biết nguyên nhân gốc bằng EXPLAIN ANALYZE và số liệu?"} -->|Chưa| I["Điều tra trước"]
    Q0 -->|Rồi| Q1{"Là statistics, index hoặc query shape?"}
    Q1 -->|Có| F["Sửa trực tiếp"]
    Q1 -->|Không| Q2{"Là maintenance cấu hình sai?"}
    Q2 -->|Có| M["Sửa autovacuum, transaction dài"]
    Q2 -->|Không| Q3{"Có retention hoặc maintenance ở quy mô lớn theo một trục?"}
    Q3 -->|Không| N["Chưa cần partition"]
    Q3 -->|Có| Q4{"Query chính lọc theo trục đó?"}
    Q4 -->|Không| R["Đổi query trước, hoặc chọn key khác"]
    Q4 -->|Có| Y["Thiết kế key và retention cùng lúc"]
```

Hai trường hợp hay bị nhầm:

- **Thực ra là index/statistics/query**: Seq Scan trên điều kiện rất chọn lọc, ước lượng số dòng sai xa, cột bị bọc trong hàm. Partitioning không sửa được cái nào.
- **Thực ra là maintenance**: autovacuum không kịp, ngưỡng cấu hình không hợp, transaction treo giữ dead tuple. Partition nhỏ hơn thì vacuum từng cái nhanh hơn, nhưng cấu hình sai thì vẫn bloat cùng tỷ lệ, và transaction treo vẫn chặn vacuum ở mọi partition.

## 2. Chín anti-pattern

| # | Anti-pattern | Vì sao nghe hợp lý | Hậu quả | Dấu hiệu | Hướng sửa |
|---|---|---|---|---|---|
| 1 | Partition quá sớm "just in case" | Chuẩn bị cho tương lai | DDL, query, tooling phức tạp cho bảng có thể không bao giờ lớn | Vài nghìn dòng chia 12+ partition | Chỉ khi có dự báo và retention cụ thể |
| 2 | Sai partition key | Log thì theo thời gian | Query chính không được pruning | `Append` luôn đủ mọi partition | Khảo sát query thật trước |
| 3 | Over-partitioning (theo ngày/giờ) | Càng nhỏ càng nhanh | Planning, bộ nhớ, lock tăng | Số partition vượt xa nhu cầu retention | Gộp thành độ mịn thô hơn |
| 4 | Nghĩ partition thay index | Bảng nhỏ rồi | Seq Scan trong từng partition | `Seq Scan` trên partition dù đã pruning | Index khai báo ở bảng cha |
| 5 | Migrate mà không rà query | Chỉ đổi cách lưu | Query không lọc theo key chậm đi | Vài endpoint chậm ngay sau migrate | Kiểm kê query trước |
| 6 | Bỏ qua skew với list/hash | Chia theo tenant cho đều | Tenant lớn chiếm một partition | Partition chênh nhau hàng chục lần | Khảo sát phân bố, tách riêng tenant lớn (list) |
| 7 | Ranh giới không khớp retention | Theo tháng cho dễ | Job phải `DELETE` bên trong partition | Retention job có `DELETE` | Chốt retention window trước |
| 8 | Nhiều tầng subpartition | Tầng nào cũng có lý do | Không ai biết dữ liệu nằm đâu, DDL dễ sai | Phải tra tài liệu để tìm partition | Một tầng, thêm khi có bằng chứng mạnh |
| 9 | Partition khi chưa hiểu workload | Bảng lớn là lý do đủ | Vấn đề gốc còn nguyên, thêm độ phức tạp | Latency không đổi sau migrate | `EXPLAIN ANALYZE`, statistics, index trước |

Ba tình huống điển hình:

- Dashboard chậm, team partition `orders` theo `created_at` mà chưa xem plan. Sau đó vẫn chậm vì điều kiện chính là `status = 'pending'` và chưa từng có index cho nó.
- `processing_jobs` hash theo `tenant_id` để "scale ghi", một tenant chiếm 80%. Hotspot y như cũ. Và mọi partition vẫn chung một máy, một WAL: partitioning không tăng năng lực ghi của server.
- Retention "90 ngày" trên partition theo tháng dương lịch, job phải tính phần chồng lấn mỗi lần chạy.

## 3. Chi phí khi quá nhiều partition

So hai bảng rỗng cùng cấu trúc, cùng index `(tenant_id)`: `few` 33 partition theo tháng, `many` 1000 partition theo ngày.

```sql
CREATE TABLE many (id bigint, tenant_id int, d timestamptz NOT NULL) PARTITION BY RANGE (d);
SELECT format('CREATE TABLE many_%s PARTITION OF many FOR VALUES FROM (%L) TO (%L)',
              to_char(x, 'YYYYMMDD'), x, x + interval '1 day')
FROM generate_series(timestamptz '2024-01-01', '2026-09-26', '1 day') x \gexec
CREATE INDEX ON many (tenant_id);

EXPLAIN (SUMMARY) SELECT * FROM many WHERE tenant_id = 1;   -- xem Planning Time
```

Đo trong session mới, khoảng giá trị lấy từ hai lần đo:

| Query | Lần đầu trong session | Lần hai |
|---|---|---|
| `many`, prune còn 1 partition | khoảng 25-32 ms | 0,13 ms |
| `many`, không prune (1000 partition) | khoảng 264-302 ms | 23-29 ms |
| `few`, không prune (33 partition) | khoảng 10-11 ms | 0,5-0,7 ms |

Lần đầu đắt vì session phải nạp metadata của từng partition vào cache riêng. Pool ít tái dùng connection sẽ trả giá này liên tục, và bộ nhớ mỗi backend phình theo số partition đã chạm.

Lock:

```sql
BEGIN;
SELECT count(*) FROM many WHERE tenant_id = 1;
SELECT count(*) AS locks, count(*) FILTER (WHERE fastpath) AS fastpath
FROM pg_locks WHERE pid = pg_backend_pid();
COMMIT;
```

```text
 locks | fastpath
-------+----------
  2004 |       17
```

Mỗi partition bị lock cả bảng lẫn index. Cùng query có điều kiện ngày chỉ giữ 6 lock. Bảng lock dùng chung có dung lượng khoảng `max_locks_per_transaction × (max_connections + max_prepared_transactions)`. Vài transaction như trên chạy đồng thời có thể gây `ERROR: out of shared memory` kèm gợi ý tăng `max_locks_per_transaction` (cần restart). Ngoài ra lock không đi fast path gây tranh chấp lock manager.

- PostgreSQL 16 ở đây mặc định `max_locks_per_transaction = 64`.
- Từ 18, số khe fast-path tăng theo `max_locks_per_transaction` và khóa nhiều relation hiệu quả hơn.
- Từ 19, mặc định là 128. Cách cấp phát bảng lock cũng đổi, release notes ghi rằng giá trị cấu hình phải gấp đôi để có cùng sức chứa như bản cũ.

Docs chính thức: planner xử lý tốt tới **vài nghìn** partition, **với điều kiện** query điển hình prune còn rất ít. "Vài nghìn được" không có nghĩa là "nên".

## 4. Chi phí ẩn khác

### 4.1 Bảng cha không được auto-analyze

Autovacuum xử lý từng partition, nhưng bảng cha không chứa dòng nào nên không bao giờ tới ngưỡng. Statistics cấp bảng cha (dùng khi query quét nhiều partition, join, `GROUP BY`) không tự có:

```sql
CREATE TABLE st (k int, d date NOT NULL) PARTITION BY RANGE (d);
CREATE TABLE st_1 PARTITION OF st FOR VALUES FROM ('2026-01-01') TO ('2027-01-01');
INSERT INTO st SELECT g % 10, '2026-05-01' FROM generate_series(1, 100000) g;

ANALYZE st_1;   -- giống việc autovacuum làm
SELECT tablename, inherited, n_distinct FROM pg_stats WHERE tablename IN ('st','st_1') AND attname = 'k';
--  chỉ có st_1

ANALYZE st;
--  st   | t | 10
--  st_1 | f | 10
```

✅ Lên lịch `ANALYZE` cho bảng cha sau khi nạp lần đầu và khi phân bố đổi đáng kể. `ANALYZE bang_cha` xử lý cả các partition. Từ PostgreSQL 18, `ANALYZE ONLY bang_cha` chỉ làm statistics của cha.

### 4.2 Unique và ON CONFLICT

```sql
INSERT INTO events (id, tenant_id, event_type, source, occurred_at)
VALUES (1, 1, 'a', 's', '2026-12-02') ON CONFLICT (id) DO NOTHING;
-- ERROR:  there is no unique or exclusion constraint matching the ON CONFLICT specification
```

Chỉ còn `ON CONFLICT (id, occurred_at)`. Nếu ứng dụng retry với `occurred_at = now()` mới, chống trùng sẽ **im lặng thất bại**. Idempotency key phải giữ nguyên cả cột partition key, hoặc nằm ở một bảng riêng không partition.

### 4.3 UPDATE đổi partition

```sql
CREATE TABLE mv (id int, s text) PARTITION BY LIST (s);
CREATE TABLE mv_a PARTITION OF mv FOR VALUES IN ('a');
CREATE TABLE mv_b PARTITION OF mv FOR VALUES IN ('b');
INSERT INTO mv VALUES (1, 'a');
UPDATE mv SET s = 'b' WHERE id = 1;
SELECT tableoid::regclass, ctid, * FROM mv;
--  mv_b | (0,1) | 1 | b
```

Dòng được xóa ở `mv_a` và chèn mới vào `mv_b`: không thể HOT update, mọi index phải ghi lại. Partition theo `status` để "tách job đã xong" biến mỗi lần đổi trạng thái thành thao tác đắt như vậy. Có thể vẫn đáng (bảng nóng rất nhỏ), nhưng phải đo.

### 4.4 Vận hành chung

- Đổi schema ở bảng cha áp xuống mọi partition, lock và thời gian nhân theo số lượng.
- Backup logic (`pg_dump`), migration tool, ORM thấy thêm hàng trăm bảng.
- Quên tạo partition tương lai gây lỗi `no partition of relation ... found for row`.

## 5. Migrate một bảng đang chạy

Không có lệnh đổi tại chỗ. Cách ít downtime khi dữ liệu cũ có thể ở chung một partition: **gắn chính bảng cũ** làm partition lịch sử.

```sql
-- Bảng đang chạy: 1 triệu dòng, PK (id)
CREATE TABLE legacy (id bigint NOT NULL, created_at timestamptz NOT NULL, note text, PRIMARY KEY (id));
INSERT INTO legacy SELECT g, timestamptz '2025-01-01' + g * interval '30 seconds', 'x'
FROM generate_series(1, 1000000) g;

-- Chuẩn bị, không chặn đọc ghi
CREATE UNIQUE INDEX CONCURRENTLY legacy_id_created_uq ON legacy (id, created_at);
ALTER TABLE legacy ADD CONSTRAINT legacy_bound
    CHECK (created_at >= '2025-01-01' AND created_at < '2027-01-01') NOT VALID;
ALTER TABLE legacy VALIDATE CONSTRAINT legacy_bound;

-- Chuyển đổi, khóa ngắn
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE legacy DROP CONSTRAINT legacy_pkey;
ALTER TABLE legacy ADD CONSTRAINT legacy_pkey PRIMARY KEY USING INDEX legacy_id_created_uq;
ALTER TABLE legacy RENAME TO legacy_p0;
CREATE TABLE legacy (LIKE legacy_p0 INCLUDING DEFAULTS, PRIMARY KEY (id, created_at))
    PARTITION BY RANGE (created_at);
ALTER TABLE legacy ATTACH PARTITION legacy_p0 FOR VALUES FROM ('2025-01-01') TO ('2027-01-01');
CREATE TABLE legacy_2027_01 PARTITION OF legacy FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');
COMMIT;

ALTER TABLE legacy_p0 DROP CONSTRAINT legacy_bound;
```

Các lệnh trong transaction chuyển đổi tổng cộng chỉ mất vài chục ms (lâu nhất là tạo partition tương lai, 24 ms), không lệnh nào quét 1 triệu dòng: `CHECK` đã validate nên `ATTACH` bỏ qua quét, index PK có sẵn được gắn vào PK của cha.

Kịch bản này **chưa** xử lý, bạn phải tự làm trước khi dùng thật:

- Foreign key từ bảng khác trỏ vào `legacy (id)` (sẽ phải thêm `created_at`).
- Identity/sequence, quyền (`GRANT`), trigger, view, publication gắn với bảng cũ. View vẫn trỏ vào bảng đã đổi tên.
- `ADD CONSTRAINT ... CHECK` sai khoảng sẽ từ chối ghi của ứng dụng ngay cả khi `NOT VALID`.
- Tên index không tự đổi theo tên bảng, nên PK của bảng cha mới được đặt tên khác (ở đây `legacy_pkey1`).

Nếu dữ liệu cũ cần chia nhỏ, hoặc không chấp nhận được cửa sổ khóa: tạo bảng mới, dual-write (trigger hoặc logical replication), backfill theo lô, đối chiếu, rồi đổi tên.

## 6. Từ triệu chứng tới hướng xử lý

| Triệu chứng | Phản xạ sai | Lập luận đúng | Hướng an toàn |
|---|---|---|---|
| Query chậm trên bảng lớn | Partition ngay | Có thể chỉ thiếu index hoặc statistics cũ | `EXPLAIN (ANALYZE, BUFFERS)` trước |
| Bảng hàng trăm triệu dòng | Lớn thì phải partition | Workload ổn định và index tốt vẫn ổn | Đo tăng trưởng và query pattern |
| Cần xóa dữ liệu cũ định kỳ | Cron `DELETE` | Đúng use case của partition | Range khớp retention |
| Muốn scale ghi | Hash theo `user_id` | Cùng một server, cùng WAL. Chỉ giảm tranh chấp cục bộ trên index/heap | Đo điểm nghẽn, cân nhắc scale khác |
| Đã partition vẫn chậm | Partition mịn hơn | Kiểm tra predicate và index trước | [Bài 3](03-partition-pruning-query-shape-and-index-strategy.md) |
| `out of shared memory` | Chỉ tăng `max_locks_per_transaction` | Hỏi vì sao một query chạm hàng nghìn partition | Sửa pruning, giảm số partition |

## 7. Ma trận chi phí

| Chi phí | Thấp khi | Cao khi |
|---|---|---|
| DDL và vận hành | Một tầng, vài chục partition, tự động hóa | Nhiều tầng, tạo tay |
| Query | Hầu hết lọc theo key | Nhiều kiểu query không lọc theo key |
| Index | Khai báo ở bảng cha | Tạo lẻ từng partition |
| Skew | Range theo thời gian, ghi ổn định | List/hash trên cột lệch mạnh |
| Planning và lock | Prune còn vài partition | Hàng nghìn partition, query không prune |

Trước khi triển khai:

- [ ] Có triệu chứng cụ thể và số liệu.
- [ ] Đã liệt kê query chạm bảng, phần lớn lọc theo key.
- [ ] PK, unique, foreign key, `ON CONFLICT` đã thiết kế lại.
- [ ] Retention window đã chốt và khớp ranh giới.
- [ ] Có job tạo partition tương lai, cảnh báo, và `ANALYZE` bảng cha.
- [ ] Đã diễn tập migrate và rollback trên bản sao dữ liệu.

## 8. Câu hỏi phỏng vấn

> [!question]- Bảng 500 triệu dòng chạy chậm, bạn làm gì?
> Xác định query chậm, `EXPLAIN (ANALYZE, BUFFERS)`, kiểm tra index, statistics, query shape, bloat và lock. Chỉ nghĩ tới partition khi vấn đề là vòng đời hoặc maintenance ở quy mô lớn và query lọc theo một trục rõ.

> [!question]- Vì sao nhiều partition làm chậm cả query đã prune tốt?
> Session mới phải nạp metadata, planner tìm trong danh sách ranh giới, pruning muộn vẫn lock đủ partition. Phần lớn chi phí lớn xuất hiện khi còn nhiều partition sau pruning.

> [!question]- Plan trên bảng partitioned ước lượng sai dù autovacuum vẫn chạy. Vì sao?
> Autovacuum không analyze bảng cha. Statistics kế thừa thiếu hoặc cũ. Chạy `ANALYZE` trên bảng cha theo lịch.

> [!question]- Làm sao partition một bảng đang chạy mà ít downtime?
> Tạo trước unique index gồm partition key bằng `CONCURRENTLY`, thêm `CHECK ... NOT VALID` rồi `VALIDATE`, sau đó trong một transaction ngắn đổi tên, tạo bảng cha và `ATTACH` bảng cũ. Cần xử lý foreign key, quyền, view, sequence.

## Tham khảo

- [Partitioning best practices](https://www.postgresql.org/docs/current/ddl-partitioning.html#DDL-PARTITIONING-DECLARATIVE-BEST-PRACTICES)
- [Updating planner statistics](https://www.postgresql.org/docs/current/routine-vacuuming.html#VACUUM-FOR-STATISTICS)
- [Lock management parameters](https://www.postgresql.org/docs/current/runtime-config-locks.html)
- [PostgreSQL 18 release notes](https://www.postgresql.org/docs/18/release-18.html)
- [PostgreSQL 19 release notes](https://www.postgresql.org/docs/19/release-19.html)

---

- Trước: [Retention, archival và drop partition](04-retention-archival-and-drop-partition-patterns.md)
- Tiếp: [Streaming replication và WAL shipping](../07-replication-and-ha/01-streaming-replication-and-wal-shipping.md)
