---
title: "Range, list và hash partitioning"
status: done
---

# Range, list và hash partitioning

> [!summary] Tóm tắt 30 giây
> - **Range**: khoảng liên tục, cận dưới lấy, cận trên bỏ. Hợp dữ liệu thời gian cần retention.
> - **List**: tập giá trị rời rạc, hữu hạn, ổn định.
> - **Hash**: chia theo modulus/remainder. Chia đều **số giá trị key**, không chia đều số dòng, và không hỗ trợ retention.
> - Dòng không thuộc partition nào thì `INSERT` lỗi, trừ khi có default partition. Default partition có cái giá riêng.
> - `PRIMARY KEY`/`UNIQUE` phải chứa mọi cột của partition key.

## Mục lục

- [1. Chọn kiểu nào](#1-chọn-kiểu-nào)
- [2. Range partitioning](#2-range-partitioning)
- [3. Default partition](#3-default-partition)
- [4. List partitioning](#4-list-partitioning)
- [5. Hash partitioning](#5-hash-partitioning)
- [6. Subpartitioning](#6-subpartitioning)
- [7. Primary key, unique và foreign key](#7-primary-key-unique-và-foreign-key)
- [8. Chọn partition key và số partition](#8-chọn-partition-key-và-số-partition)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

Ví dụ dùng bảng `events` tạo ở [bài 1](01-when-partitioning-helps-and-when-it-does-not.md#3-dữ-liệu-mẫu-để-chạy-thử).

## 1. Chọn kiểu nào

```mermaid
flowchart TD
    Q1{"Có trục thời gian hoặc thứ tự cần retention?"} -->|Có| RANGE["Range"]
    Q1 -->|Không| Q2{"Tập giá trị rời rạc, hữu hạn, ổn định?"}
    Q2 -->|Có| LIST["List"]
    Q2 -->|Không| Q3{"Chỉ cần chia nhỏ theo key, không cần vòng đời?"}
    Q3 -->|Có| HASH["Hash"]
    Q3 -->|Không| R["Xem lại có cần partition không"]
```

| Kiểu | Hợp với | Không hợp | Vận hành | Bẫy |
|---|---|---|---|---|
| Range | `events.occurred_at`, `orders.created_at` | Dữ liệu không có thứ tự ý nghĩa | Tạo partition mới định kỳ | Quên tạo partition tương lai, `INSERT` lỗi |
| List | `region`, nhóm trạng thái cố định | Giá trị tăng mãi (`tenant_id` khi liên tục có khách mới) | Mỗi giá trị mới phải khai báo | Số partition phình không kiểm soát |
| Hash | Chia nhỏ theo `tenant_id`, `id` | Retention theo thời gian | Modulus định sẵn, đổi là phải chuyển dữ liệu | Nghĩ rằng số dòng sẽ đều |

## 2. Range partitioning

```sql
CREATE TABLE events_2026_01 PARTITION OF events
    FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');
```

Cận `FROM` **bao gồm**, cận `TO` **loại trừ**. Vì vậy `TO` của tháng này đúng bằng `FROM` của tháng sau, không hở, không chồng:

```sql
INSERT INTO events VALUES (9000002, 1, 'x', 's', '2026-02-01 00:00:00+00')
RETURNING tableoid::regclass;
--     tableoid
-- ----------------
--  events_2026_02
```

`tableoid::regclass` cho biết dòng nằm ở partition nào. Hai lỗi bạn sẽ gặp:

```sql
INSERT INTO events VALUES (9000001, 1, 'x', 's', '2027-01-05');
-- ERROR:  no partition of relation "events" found for row
-- DETAIL:  Partition key of the failing row contains (occurred_at) = (2027-01-05 00:00:00+00).

CREATE TABLE events_bad PARTITION OF events
    FOR VALUES FROM ('2026-06-15') TO ('2026-07-15');
-- ERROR:  partition "events_bad" would overlap partition "events_2026_06"
```

### Bẫy timezone với timestamptz

Cận viết không kèm offset được hiểu theo `timezone` của session **lúc tạo partition**:

```sql
SET timezone = 'Asia/Ho_Chi_Minh';
CREATE TABLE tz_demo (t timestamptz NOT NULL) PARTITION BY RANGE (t);
CREATE TABLE tz_demo_2026_01 PARTITION OF tz_demo FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');

SET timezone = 'UTC';
SELECT pg_get_expr(relpartbound, oid) FROM pg_class WHERE relname = 'tz_demo_2026_01';
--  FOR VALUES FROM ('2025-12-31 17:00:00+00') TO ('2026-01-31 17:00:00+00')
```

Nếu script tạo partition chạy với timezone khác nhau giữa các lần, bạn sẽ gặp khoảng hở hoặc lỗi chồng lấn. ✅ Viết offset tường minh (`'2026-01-01+00'`) hoặc `SET timezone` trong script.

Partition key có thể gồm nhiều cột (`PARTITION BY RANGE (a, b)`). Cận được so sánh theo kiểu **bộ giá trị**: khoảng `FROM (1, 0) TO (2, 10)` nhận cả `(1, 999)`. Nó không phải là hai khoảng độc lập cho từng cột.

## 3. Default partition

Default partition nhận mọi dòng không thuộc khoảng nào:

```sql
CREATE TABLE events_default PARTITION OF events DEFAULT;
INSERT INTO events VALUES (9000001, 1, 'x', 's', '2027-01-05') RETURNING tableoid::regclass;
--  events_default
```

Nhưng một khi default đã chứa dữ liệu của tháng 01/2027 thì không tạo được partition tháng đó nữa:

```sql
CREATE TABLE events_2027_01 PARTITION OF events FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');
-- ERROR:  updated partition constraint for default partition "events_default" would be violated by some row
```

Cách gỡ: chuyển dữ liệu trong một transaction (có lock mạnh, làm ngoài giờ cao điểm nếu default lớn):

```sql
BEGIN;
ALTER TABLE events DETACH PARTITION events_default;
CREATE TABLE events_2027_01 PARTITION OF events FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');
WITH moved AS (
    DELETE FROM events_default
    WHERE occurred_at >= '2027-01-01' AND occurred_at < '2027-02-01'
    RETURNING *
)
INSERT INTO events SELECT * FROM moved;
ALTER TABLE events ATTACH PARTITION events_default DEFAULT;
COMMIT;
```

| Có default partition | Không có |
|---|---|
| `INSERT` không lỗi khi thiếu partition | Lỗi ngay, dễ phát hiện |
| Thêm partition phải quét default để kiểm tra | Thêm partition không tốn chi phí đó |
| **Không** dùng được `DETACH ... CONCURRENTLY` | Dùng được |

Nếu vẫn dùng default, đặt cảnh báo khi nó có dòng.

## 4. List partitioning

```sql
CREATE TABLE orders_by_region (
    id bigint NOT NULL, region text NOT NULL, total_cents bigint NOT NULL
) PARTITION BY LIST (region);

CREATE TABLE orders_apac  PARTITION OF orders_by_region FOR VALUES IN ('VN', 'SG', 'JP');
CREATE TABLE orders_emea  PARTITION OF orders_by_region FOR VALUES IN ('DE', 'FR');
CREATE TABLE orders_other PARTITION OF orders_by_region DEFAULT;

INSERT INTO orders_by_region VALUES (1,'VN',100), (2,'DE',200), (3,'BR',300), (4,'JP',400);

SELECT tableoid::regclass, string_agg(region, ',' ORDER BY region)
FROM orders_by_region GROUP BY 1 ORDER BY 1::text;
```

```text
   tableoid   | string_agg
--------------+------------
 orders_apac  | JP,VN
 orders_emea  | DE
 orders_other | BR
```

`WHERE region IN ('VN','SG')` chỉ quét `orders_apac`. List phù hợp khi số giá trị nhỏ và ổn định. Dùng list cho `tenant_id` trong hệ thống liên tục thêm khách hàng nghĩa là mỗi khách mới cần một lệnh DDL, và số partition không có trần.

## 5. Hash partitioning

PostgreSQL băm giá trị key rồi lấy dư theo `MODULUS`. Các dòng cùng key luôn vào cùng partition.

```sql
CREATE TABLE activity_logs (
    id         bigint GENERATED ALWAYS AS IDENTITY,
    tenant_id  bigint NOT NULL,
    action     text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
) PARTITION BY HASH (tenant_id);

SELECT format('CREATE TABLE activity_logs_h%s PARTITION OF activity_logs FOR VALUES WITH (MODULUS 4, REMAINDER %s)', r, r)
FROM generate_series(0, 3) r \gexec

-- 70% số dòng thuộc tenant 1, còn lại rải cho 199 tenant
INSERT INTO activity_logs (tenant_id, action)
SELECT CASE WHEN g % 10 < 7 THEN 1 ELSE 2 + (g % 199) END, 'updated'
FROM generate_series(1, 200000) g;

SELECT tableoid::regclass AS part, count(*), count(DISTINCT tenant_id) AS tenants,
       round(100.0 * count(*) / sum(count(*)) OVER (), 1) AS pct
FROM activity_logs GROUP BY 1 ORDER BY 1::text;
```

```text
       part       | count  | tenants | pct
------------------+--------+---------+------
 activity_logs_h0 | 156886 |      57 | 78.4
 activity_logs_h1 |  15377 |      51 |  7.7
 activity_logs_h2 |  16883 |      56 |  8.4
 activity_logs_h3 |  10854 |      36 |  5.4
```

Một tenant lớn làm lệch hẳn một partition. Hash không chữa được hotspot.

Pruning của hash chỉ làm việc với **đẳng thức** trên key (`=`, `IN`):

```sql
EXPLAIN (COSTS OFF) SELECT * FROM activity_logs WHERE tenant_id = 42;  -- 1 partition
EXPLAIN (COSTS OFF) SELECT * FROM activity_logs WHERE tenant_id > 42;  -- cả 4 partition
```

Hai giới hạn nữa:

- **Retention**: mỗi partition trộn dữ liệu của mọi thời điểm, không có partition "toàn dữ liệu cũ" để bỏ.
- **Đổi modulus**: không thêm một partition thứ năm được. Có thể tách từng phần (modulus mới phải là bội của modulus cũ): detach `REMAINDER 0` của modulus 4, tạo hai partition `(8, 0)` và `(8, 4)`, rồi chuyển dữ liệu. Trong lúc chưa chuyển xong, dữ liệu của phần đã detach không nhìn thấy qua bảng cha, nên phải làm trong transaction hoặc có downtime.

## 6. Subpartitioning

Một partition có thể tiếp tục được partition:

```sql
CREATE TABLE audit_logs (id bigint NOT NULL, tenant_id bigint NOT NULL, created_at timestamptz NOT NULL)
    PARTITION BY RANGE (created_at);
CREATE TABLE audit_logs_2026_12 PARTITION OF audit_logs
    FOR VALUES FROM ('2026-12-01') TO ('2027-01-01') PARTITION BY HASH (tenant_id);
CREATE TABLE audit_logs_2026_12_h0 PARTITION OF audit_logs_2026_12 FOR VALUES WITH (MODULUS 2, REMAINDER 0);
CREATE TABLE audit_logs_2026_12_h1 PARTITION OF audit_logs_2026_12 FOR VALUES WITH (MODULUS 2, REMAINDER 1);

SELECT * FROM pg_partition_tree('audit_logs');
```

```text
         relid         |    parentrelid     | isleaf | level
-----------------------+--------------------+--------+-------
 audit_logs            |                    | f      |     0
 audit_logs_2026_12    | audit_logs         | f      |     1
 audit_logs_2026_12_h0 | audit_logs_2026_12 | t      |     2
 audit_logs_2026_12_h1 | audit_logs_2026_12 | t      |     2
```

Chỉ dùng khi **cả hai** nhu cầu tồn tại thật (retention theo thời gian **và** mỗi tháng quá lớn cần chia theo tenant). "Để linh hoạt" không phải lý do: số bảng lá là tích của các tầng.

## 7. Primary key, unique và foreign key

Index trên bảng partitioned thực chất là một index **riêng cho mỗi partition**, nên chỉ bảo đảm duy nhất trong từng partition. PostgreSQL vì vậy bắt buộc constraint phải chứa partition key:

```sql
CREATE TABLE pk_demo (id bigint PRIMARY KEY, occurred_at timestamptz NOT NULL)
    PARTITION BY RANGE (occurred_at);
-- ERROR:  unique constraint on partitioned table must include all partitioning columns
-- DETAIL:  PRIMARY KEY constraint on table "pk_demo" lacks column "occurred_at" which is part of the partition key.
```

`PRIMARY KEY (id, occurred_at)` hợp lệ, nhưng **không** còn đảm bảo `id` duy nhất:

```sql
INSERT INTO events VALUES (500000, 1, 'dup', 's', '2026-12-02');   -- id đã có ở tháng 05
SELECT id, tableoid::regclass FROM events WHERE id = 500000;
```

```text
   id   |    tableoid
--------+----------------
 500000 | events_2026_05
 500000 | events_2026_12
```

Cách xử lý:

- Sinh `id` từ sequence/identity (không trùng nếu ứng dụng không tự gán).
- Dùng UUID ngẫu nhiên hoặc UUIDv7.
- Nếu bắt buộc unique toàn cục cho một business key, giữ một bảng **không** partition chỉ chứa key đó.

Hệ quả với foreign key: bảng con muốn tham chiếu `events` phải mang đủ `(id, occurred_at)`. Trong schema pack, `event_payloads` cần thêm cột `occurred_at` ([bài 3](03-partition-pruning-query-shape-and-index-strategy.md#8-join-giữa-hai-bảng-partitioned)). Exclusion constraint cũng phải so sánh bằng trên mọi cột partition key (hỗ trợ từ PostgreSQL 17).

## 8. Chọn partition key và số partition

Hỏi theo thứ tự:

1. **Vòng đời**: dữ liệu hết hạn theo trục nào? Nếu là thời gian, ưu tiên range.
2. **Access pattern**: phần lớn query lọc theo cột nào? Key không nằm trong `WHERE` thì pruning vô nghĩa.
3. **Cardinality**: ít và ổn định thì list, tăng mãi thì range hoặc hash.
4. **Ràng buộc**: chấp nhận được việc PK/unique phải chứa key không?

Số partition không chọn theo số tròn. Quá ít thì mỗi phần vẫn quá lớn. Quá nhiều thì tốn thời gian lập plan, bộ nhớ mỗi session và lock ([số đo ở bài 5](05-partitioning-anti-patterns-and-operational-costs.md#3-chi-phí-khi-quá-nhiều-partition)). Tính từ thực tế: retention 24 tháng theo tháng là khoảng 24-30 partition, theo ngày là hơn 700.

## 9. Lỗi thường gặp

❌ List partition theo `tenant_id` tăng mãi. → ✅ Hash với modulus vừa phải, hoặc chỉ dùng index.

❌ Chọn hash rồi mong xóa dữ liệu cũ bằng drop partition. → ✅ Cần retention thì dùng range theo thời gian.

❌ Script tạo partition không kiểm soát timezone. → ✅ Ghi offset trong cận.

❌ Thêm default partition rồi quên. → ✅ Giám sát `SELECT count(*)` của nó, hoặc không dùng và tạo sẵn vài partition tương lai.

❌ Tin `PRIMARY KEY (id, created_at)` giữ `id` duy nhất. → ✅ Đảm bảo duy nhất ở nơi sinh id.

## 10. Câu hỏi phỏng vấn

> [!question]- Bảng log 1 tỷ dòng mỗi tháng, hash hay range?
> Phụ thuộc retention. Nếu giữ N tháng rồi bỏ thì range theo thời gian, vì bỏ được cả partition. Hash trộn mọi thời điểm vào mỗi partition. Nếu mỗi tháng còn quá lớn thì cân nhắc partition theo tuần/ngày hoặc thêm một tầng hash.

> [!question]- Vì sao primary key phải chứa partition key?
> PostgreSQL không có global index. Mỗi index chỉ kiểm tra trong partition của nó, nên cấu trúc partition phải tự đảm bảo hai giá trị trùng key không thể nằm ở hai partition khác nhau.

> [!question]- Dòng đổi giá trị partition key thì sao?
> Từ PostgreSQL 11, `UPDATE` chuyển dòng sang partition mới (bên trong là delete cộng insert). Transaction khác đang chờ cập nhật đúng dòng đó có thể nhận lỗi serialization và phải thử lại. Nên chọn key không thay đổi, như thời điểm tạo.

> [!question]- Default partition có nên dùng không?
> Nó tránh lỗi insert nhưng che việc thiếu partition, làm thêm partition phải quét nó, và chặn `DETACH CONCURRENTLY`. Đa số hệ thống range theo thời gian nên tạo trước partition tương lai và cảnh báo khi sắp hết.

## Tham khảo

- [Declarative Partitioning](https://www.postgresql.org/docs/current/ddl-partitioning.html#DDL-PARTITIONING-DECLARATIVE)
- [CREATE TABLE: partition bound](https://www.postgresql.org/docs/current/sql-createtable.html)

---

- Trước: [Khi nào partitioning giúp](01-when-partitioning-helps-and-when-it-does-not.md)
- Tiếp: [Pruning, query shape và index](03-partition-pruning-query-shape-and-index-strategy.md)
