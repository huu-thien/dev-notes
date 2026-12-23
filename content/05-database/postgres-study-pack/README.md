---
title: "PostgreSQL Advanced Study Pack"
status: done
---

# PostgreSQL Advanced Study Pack

> [!summary] Tóm tắt 30 giây
> - Bộ bài PostgreSQL **nâng cao** cho backend engineer: cơ chế bên trong, đọc plan, index, locking, vận hành.
> - Cả 12 chương (00-11) đã có nội dung.
> - Kiến thức cập nhật tới **PostgreSQL 19** (bản hỗ trợ hiện tại: 19.0, 18.7, 17.12, 16.16, 15.20; bản 14 đã hết hỗ trợ từ tháng 11/2026).
> - Đa số ví dụ được chạy thật trên PostgreSQL 16. Tính năng của 17, 18, 19 được ghi rõ "từ bản N".
> - Chưa vững `SELECT`, `JOIN`, `GROUP BY` thì học [phần SQL](../sql/01-overview.md) trước.

## Mục lục

- [1. Pack này dùng để làm gì](#1-pack-này-dùng-để-làm-gì)
- [2. Lộ trình](#2-lộ-trình)
- [3. Đi thẳng theo nhu cầu](#3-đi-thẳng-theo-nhu-cầu)
- [4. Ba schema dùng chung](#4-ba-schema-dùng-chung)
- [5. Chạy thử ví dụ](#5-chạy-thử-ví-dụ)
- [6. Tài liệu đi kèm](#6-tài-liệu-đi-kèm)

## 1. Pack này dùng để làm gì

- Hiểu storage, MVCC, planner, lock, vacuum, chứ không chỉ viết được SQL.
- Đọc `EXPLAIN ANALYZE` và giải thích được **vì sao** planner chọn plan đó.
- Debug sự cố: query chậm, index không dùng, lock, bloat, replication lag, cạn connection.
- Thiết kế index, partition, pooling, replication theo đánh đổi.
- Trả lời phỏng vấn bằng cơ chế, không học thuộc.

Nguyên tắc: có schema cụ thể, query thật, plan thật, và anti-pattern kèm cách sửa.

## 2. Lộ trình

| Chương | Nội dung |
|---|---|
| [00. Overview](00-overview/README.md) | Mô hình tư duy, khi nào PostgreSQL đủ |
| [01. Storage và MVCC](01-storage-and-mvcc/README.md) | Page, tuple, visibility, WAL, snapshot |
| [02. Planner và execution](02-query-planner-and-execution/README.md) | `EXPLAIN`, ước lượng, join, sort |
| [03. Indexing](03-indexing/README.md) | B-tree, composite, partial, GIN/GiST/BRIN |
| [04. Concurrency và locking](04-concurrency-and-locking/README.md) | Isolation, lock, deadlock, race condition |
| [05. Maintenance và bloat](05-maintenance-and-bloat/README.md) | Vacuum, statistics, HOT, thao tác an toàn |
| [06. Partitioning](06-partitioning-and-large-tables/README.md) | Range/list/hash, pruning, retention |
| [07. Replication và HA](07-replication-and-ha/README.md) | Streaming, lag, failover, backup, PITR |
| [08. Connection management](08-connection-management/README.md) | PgBouncer, pool sizing, timeout |
| [09. Advanced SQL patterns](09-advanced-sql-patterns/README.md) | LATERAL, JSONB, window, upsert, pagination, mảng |
| [10. Troubleshooting](10-troubleshooting-and-anti-patterns/README.md) | Playbook sự cố và anti-pattern |
| [11. Learning aids](11-learning-aids/README.md) | Cheatsheet, bảng quyết định, phỏng vấn |

```mermaid
flowchart LR
    A["00-01 Nền tảng"] --> B["02-03 Planner và index"]
    B --> C["04-05 Concurrency và maintenance"]
    C --> D["06-08 Mở rộng và vận hành"]
    D --> E["09-11 Pattern, sự cố, ôn tập"]
```

## 3. Đi thẳng theo nhu cầu

| Bạn đang | Đọc |
|---|---|
| Gặp query chậm | [Điều tra slow query](10-troubleshooting-and-anti-patterns/01-slow-query-investigation.md) |
| Gặp lock hoặc site đứng | [Lock contention](10-troubleshooting-and-anti-patterns/03-lock-contention.md) |
| Thiết kế index | [Chương 03](03-indexing/README.md) |
| Chuẩn bị phỏng vấn | [Câu hỏi phỏng vấn](11-learning-aids/04-interview-style-questions.md) |
| Tra lệnh nhanh | [Cheatsheet](11-learning-aids/01-cheatsheet.md) |

## 4. Ba schema dùng chung

| Schema | Bảng | Minh hoạ |
|---|---|---|
| E-commerce | `users`, `orders`, `order_items`, `products`, `payments`, `shipments` | Join, pagination, upsert, tồn kho |
| Multi-tenant SaaS | `tenants`, `accounts`, `projects`, `tasks`, `activity_logs` | Index có `tenant_id`, partitioning, bloat |
| Event/log | `events`, `event_payloads`, `audit_logs`, `processing_jobs` | JSONB, retention, BRIN, hàng đợi |

DDL đầy đủ: [ba schema chuẩn](00-overview/02-postgres-core-mental-model.md#13-ba-schema-chuẩn-dùng-xuyên-suốt-pack).

## 5. Chạy thử ví dụ

```bash
docker run --name pg-lab -e POSTGRES_PASSWORD=dev-only-password -p 127.0.0.1:5432:5432 -d postgres:19
docker exec -it pg-lab psql -U postgres
```

Tạo database riêng, chạy DDL ở trên, rồi nạp dữ liệu mẫu theo [bài lab](11-learning-aids/01-cheatsheet.md#1-nạp-dữ-liệu-thử). Mật khẩu trên chỉ dành cho máy cá nhân.

## 6. Tài liệu đi kèm

- [Glossary](99-glossary.md): thuật ngữ.
- [Style guide](STYLE-GUIDE.md), [kế hoạch sinh nội dung](GENERATION-PLAN.md), [checklist review](QUALITY-CHECKLIST.md): tài liệu dành cho người viết bài. Kế hoạch là bản lịch sử, trạng thái hiện tại xem bảng ở mục 2.
- [Tài liệu chính thức PostgreSQL](https://www.postgresql.org/docs/current/) · [Chính sách phiên bản](https://www.postgresql.org/support/versioning/)
