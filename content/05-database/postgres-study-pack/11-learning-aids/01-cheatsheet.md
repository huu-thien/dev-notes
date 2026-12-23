---
title: "Cheatsheet: nạp dữ liệu thử, psql và truy vấn chẩn đoán"
status: done
---

# Cheatsheet: nạp dữ liệu thử, psql và truy vấn chẩn đoán

> [!summary] Tóm tắt 30 giây
> Trang tra nhanh khi làm lab hoặc đang có sự cố. Giải thích nằm ở bài được link, ở đây chỉ có lệnh.

## Mục lục

- [1. Nạp dữ liệu thử](#1-nạp-dữ-liệu-thử)
- [2. psql](#2-psql)
- [3. EXPLAIN](#3-explain)
- [4. Đang xảy ra gì](#4-đang-xảy-ra-gì)
- [5. Kích thước, bloat, vacuum](#5-kích-thước-bloat-vacuum)
- [6. Index](#6-index)
- [7. Replication và WAL](#7-replication-và-wal)
- [8. Cấu hình và timeout](#8-cấu-hình-và-timeout)
- [9. Lệnh an toàn cho production](#9-lệnh-an-toàn-cho-production)

## 1. Nạp dữ liệu thử

Sau khi tạo [schema chuẩn](../00-overview/02-postgres-core-mental-model.md#13-ba-schema-chuẩn-dùng-xuyên-suốt-pack):

```sql
INSERT INTO users (email, full_name, status)
SELECT 'user'||g||'@example.com', 'User '||g, CASE WHEN g % 10 = 0 THEN 'inactive' ELSE 'active' END
FROM generate_series(1, 10000) g;

INSERT INTO products (sku, name, price_cents, stock, metadata)
SELECT 'SKU-'||g, 'Product '||g, (g % 500 + 1) * 100, 1000,
       jsonb_build_object('brand', (ARRAY['acme','globex','initech'])[1 + g % 3])
FROM generate_series(1, 1000) g;

INSERT INTO orders (user_id, status, total_cents, created_at)
SELECT 1 + (g * 7919) % 10000,
       (ARRAY['pending','paid','shipped','completed','cancelled'])[1 + g % 5],
       (g % 1000) * 100,
       timestamptz '2026-01-01 00:00+00' + g * interval '150 seconds'
FROM generate_series(1, 200000) g;

INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents)
SELECT o.id, 1 + (o.id * 31 + i) % 1000, 1 + i % 3, 1000
FROM orders o CROSS JOIN generate_series(1, 2) i;

ANALYZE;
```

## 2. psql

| Lệnh | Việc |
|---|---|
| `\l`, `\c db` | Liệt kê, chuyển database |
| `\dt+`, `\d+ bảng` | Bảng, chi tiết cột, index, constraint |
| `\di+`, `\df`, `\dn`, `\du` | Index, function, schema, role |
| `\x auto` | Hiển thị dọc khi rộng |
| `\timing on` | Đo thời gian |
| `\watch 2` | Lặp lại câu vừa chạy mỗi 2 giây |
| `\gexec` | Chạy kết quả truy vấn như lệnh SQL |
| `\errverbose` | Chi tiết lỗi gần nhất, gồm SQLSTATE |

## 3. EXPLAIN

```sql
EXPLAIN SELECT ...;                                  -- chỉ kế hoạch
EXPLAIN (ANALYZE, BUFFERS, SETTINGS) SELECT ...;     -- chạy thật
BEGIN; EXPLAIN (ANALYZE, BUFFERS) UPDATE ...; ROLLBACK;
EXPLAIN (GENERIC_PLAN) SELECT ... WHERE id = $1;     -- PG16+
EXPLAIN (ANALYZE, WAL) INSERT ...;                   -- lượng WAL
```

## 4. Đang xảy ra gì

```sql
SELECT pid, usename, state, wait_event_type, wait_event,
       now() - xact_start AS xact_age, pg_blocking_pids(pid) AS blocked_by, left(query, 80)
FROM pg_stat_activity
WHERE backend_type = 'client backend' AND state <> 'idle'
ORDER BY xact_start NULLS LAST;

SELECT pg_cancel_backend(pid);
SELECT pg_terminate_backend(pid);

SELECT calls, total_exec_time, mean_exec_time, left(query, 80)
FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;
```

## 5. Kích thước, bloat, vacuum

```sql
SELECT relname,
       pg_size_pretty(pg_relation_size(relid))       AS heap,
       pg_size_pretty(pg_indexes_size(relid))        AS indexes,
       pg_size_pretty(pg_total_relation_size(relid)) AS total,
       n_live_tup, n_dead_tup, last_autovacuum, last_autoanalyze
FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 10;

SELECT relname, age(relfrozenxid) FROM pg_class
WHERE relkind IN ('r','m','t') ORDER BY 2 DESC LIMIT 5;

SELECT * FROM pg_stat_progress_vacuum;

CREATE EXTENSION IF NOT EXISTS pgstattuple;
SELECT * FROM pgstattuple_approx('orders');
SELECT avg_leaf_density FROM pgstatindex('orders_pkey');
```

## 6. Index

```sql
SELECT relname, indexrelname, idx_scan, pg_size_pretty(pg_relation_size(indexrelid))
FROM pg_stat_user_indexes ORDER BY idx_scan, pg_relation_size(indexrelid) DESC;

SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;

CREATE INDEX CONCURRENTLY idx_name ON tbl (col);
REINDEX INDEX CONCURRENTLY idx_name;
DROP INDEX CONCURRENTLY idx_name;
```

## 7. Replication và WAL

```sql
SELECT application_name, state, sync_state, replay_lag,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn)) AS behind
FROM pg_stat_replication;

SELECT slot_name, slot_type, active, wal_status,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained
FROM pg_replication_slots;

SELECT pg_is_in_recovery();
SELECT pg_size_pretty(sum(size)) FROM pg_ls_waldir();
SELECT * FROM pg_stat_archiver;
```

## 8. Cấu hình và timeout

```sql
SELECT name, setting, unit, source, pending_restart FROM pg_settings WHERE name LIKE '%timeout%';
SELECT pg_reload_conf();

ALTER ROLE app_user SET statement_timeout = '5s';
ALTER ROLE app_user SET lock_timeout = '2s';
ALTER ROLE app_user SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE app_user SET transaction_timeout = '60s';      -- PG17+
```

Giá trị trên là điểm khởi đầu cho OLTP, không phải chuẩn chung.

## 9. Lệnh an toàn cho production

```sql
SET lock_timeout = '2s';
ALTER TABLE orders ADD COLUMN note text;

ALTER TABLE orders ADD CONSTRAINT total_nonneg CHECK (total_cents >= 0) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT total_nonneg;
```

Trước `UPDATE`/`DELETE` tay: `BEGIN;`, chạy, đọc số dòng bị ảnh hưởng, rồi mới `COMMIT;`.

## Tham khảo

- [psql](https://www.postgresql.org/docs/current/app-psql.html)
- [Monitoring](https://www.postgresql.org/docs/current/monitoring.html)

---

⬅️ Trước: [Anti-pattern hay gặp](../10-troubleshooting-and-anti-patterns/07-common-postgres-anti-patterns.md) · ➡️ Sau: [Bảng quyết định](02-decision-guide.md)
