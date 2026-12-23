---
title: "Persistence và replication"
status: done
---

# Persistence và replication

> [!summary] Tóm tắt 30 giây
> - **RDB**: snapshot định kỳ, gọn, restart nhanh, mất dữ liệu từ snapshot cuối.
> - **AOF**: ghi log mọi lệnh ghi. `everysec` mất tối đa khoảng 1 giây (khi đĩa bình thường).
> - **Replication** bất đồng bộ: replica phục vụ HA và đọc, **không** thay backup.

## Mục lục

- [1. RDB](#1-rdb)
- [2. AOF](#2-aof)
- [3. Chọn cấu hình](#3-chọn-cấu-hình)
- [4. Replication](#4-replication)
- [5. Kiểm tra trạng thái](#5-kiểm-tra-trạng-thái)
- [6. Cấu hình replica](#6-cấu-hình-replica)
- [7. Quy trình khôi phục từ file RDB](#7-quy-trình-khôi-phục-từ-file-rdb)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [10. Tham khảo](#10-tham-khảo)
- [11. Ghi chú kiểm chứng](#11-ghi-chú-kiểm-chứng)

## 1. RDB

```text
save 3600 1 300 100 60 10000
```

Đọc là: sau 3600 giây nếu có ít nhất 1 thay đổi, sau 300 giây nếu có 100, sau 60 giây nếu có 10000. `save ""` để tắt. Tạo thủ công bằng `BGSAVE` (đừng dùng `SAVE`, nó chặn server).

```mermaid
flowchart LR
    M["Process chính"] -- fork --> C["Process con"]
    C --> T["Ghi file tạm"]
    T --> R["rename thành dump.rdb"]
    M -- "tiếp tục phục vụ, copy-on-write" --> M
```

`fork` cần thời gian tỉ lệ với bộ nhớ (có thể gây giật vài trăm ms với dataset lớn) và copy-on-write làm tăng RAM khi ghi nhiều. Tắt Transparent Huge Pages để giảm ảnh hưởng.

## 2. AOF

```text
appendonly yes
appendfsync everysec
```

| `appendfsync` | Mất dữ liệu khi mất điện | Hiệu năng |
|---|---|---|
| `always` | gần như không | chậm nhất |
| `everysec` (mặc định) | khoảng 1 giây (có thể tới 2 giây khi đĩa chậm) | tốt |
| `no` | tuỳ OS flush | nhanh nhất |

AOF phình dần nên được **rewrite** ở background (`auto-aof-rewrite-percentage 100`, hoặc `BGREWRITEAOF`). Từ Redis 7 AOF là **multi-part**: một file base, các file incremental và một manifest trong thư mục `appendonlydir`. `aof-use-rdb-preamble yes` (mặc định) làm base ở định dạng RDB nên nạp nhanh.

File AOF bị cắt cụt do crash: `redis-check-aof --fix` (sao lưu trước). Từ 8.4 có tuỳ chọn tự sửa phần đuôi hỏng.

## 3. Chọn cấu hình

| Nhu cầu | Cấu hình |
|---|---|
| Cache thuần | tắt persistence, hoặc RDB thưa để warm restart |
| Mất vài phút chấp nhận được | RDB |
| Mất tối đa ~1 giây | AOF `everysec` + RDB để backup |

> [!warning]
> Bật AOF trên server đang chạy bằng `CONFIG SET appendonly yes` rồi mới ghi vào `redis.conf`. Sửa file rồi restart ngay có thể làm Redis khởi động với AOF rỗng và **bỏ qua** RDB cũ.

Khi cả hai bật, Redis nạp AOF lúc khởi động. Backup: copy file RDB ra nơi khác định kỳ và **thử restore**. Primary tắt persistence + tự khởi động lại là nguy hiểm: nó lên với dataset rỗng và replica đồng bộ theo, mất sạch.

## 4. Replication

```text
REPLICAOF <host> 6379      # trên replica
REPLICAOF NO ONE           # tách ra thành primary
INFO replication
```

`SLAVEOF` là tên cũ. Thuật ngữ hiện tại là **primary / replica** (tên cũ master/slave còn trong một số lệnh và field).

```mermaid
sequenceDiagram
    participant R as Replica
    participant P as Primary
    R->>P: PSYNC replid offset
    alt offset còn trong backlog
        P-->>R: partial resync (phần thiếu)
    else không còn
        P-->>R: full resync (RDB) rồi các lệnh mới
    end
    P-->>R: stream lệnh ghi liên tục
```

- `repl-backlog-size` mặc định 1 MB, tăng lên nếu mạng hay đứt ngắn mà ghi nhiều.
- Replica mặc định read-only (`replica-read-only yes`).
- Đọc từ replica có thể thấy dữ liệu cũ.

### 4.1. Ghi có thể mất

Primary trả `OK` trước khi replica nhận. Failover lúc đó làm mất write đã xác nhận.

```text
SET k v
WAIT 1 100          # chờ ít nhất 1 replica nhận, tối đa 100 ms. Trả số replica đã nhận
WAITAOF 1 1 100     # từ 7.2: chờ fsync AOF ở primary và ở replica
```

`WAIT` giảm khả năng mất nhưng **không** biến Redis thành strongly consistent.

```text
min-replicas-to-write 1
min-replicas-max-lag 10
```

Primary ngừng nhận ghi khi không đủ replica theo kịp, hạn chế phần mất khi phân mảnh mạng. Mặc định `min-replicas-to-write 0`.

## 5. Kiểm tra trạng thái

```text
redis-cli INFO persistence | grep -E "rdb_last_bgsave_status|rdb_changes_since_last_save|aof_enabled|aof_last_write_status"
redis-cli INFO replication
redis-cli LASTSAVE
```

```text
> SET k v
OK
> WAIT 1 100
(integer) 0          # không có replica nào, trả sau 100 ms
> INFO replication
# Replication
role:master
connected_slaves:0
```

Tên field vẫn dùng `master`/`slave` dù tài liệu đã gọi là primary/replica.

## 6. Cấu hình replica

```text
replicaof 10.0.0.10 6379          # địa chỉ ví dụ
masteruser repl
masterauth <mật khẩu>
replica-read-only yes
replica-priority 100              # 0 = không bao giờ được promote
repl-backlog-size 64mb
```

`repl-diskless-sync yes` (mặc định từ 7.0) gửi RDB thẳng qua socket khi full sync, không ghi file trên primary.

## 7. Quy trình khôi phục từ file RDB

1. Dừng Redis (nếu không, khi tắt nó có thể ghi đè file).
2. Chép `dump.rdb` vào thư mục `dir`, đúng tên `dbfilename`, đúng quyền.
3. Nếu `appendonly yes`, Redis sẽ ưu tiên AOF: khởi động với `appendonly no`, kiểm tra dữ liệu, rồi bật lại bằng `CONFIG SET appendonly yes`.
4. Kiểm tra bằng `DBSIZE` và vài key mẫu.

```text
redis-check-rdb dump.rdb
```

Backup phải được đặt ngoài máy chạy Redis và được diễn tập khôi phục định kỳ.

## 8. Lỗi thường gặp

- ❌ Coi replica là backup: `FLUSHALL` được replicate ngay.
- ❌ Dataset chiếm gần hết RAM: `fork` thất bại hoặc bị OOM killer.
- ❌ Không giám sát `rdb_last_bgsave_status`, `aof_last_write_status`, `master_link_status`.
- ❌ Docker không mount volume `/data`: tạo lại container là mất dữ liệu.

## 9. Câu hỏi phỏng vấn

> [!question]- RDB và AOF khác nhau?
> RDB là ảnh chụp theo thời điểm (nhỏ, nạp nhanh, mất nhiều hơn). AOF là log lệnh ghi (mất ít, file lớn hơn, cần rewrite).

> [!question]- Ghi thành công rồi có thể mất không?
> Có: fsync chưa xảy ra, hoặc failover trước khi replicate.

> [!question]- Vì sao BGSAVE cần thêm RAM?
> Copy-on-write: trang bộ nhớ bị sửa trong lúc process con đang ghi được nhân đôi.

## 10. Tham khảo

- [Persistence](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)
- [Replication](https://redis.io/docs/latest/operate/oss_and_stack/management/replication/)
- [WAIT](https://redis.io/docs/latest/commands/wait/)

## 11. Ghi chú kiểm chứng

Giá trị mặc định được đọc bằng `CONFIG GET` trên Redis 7.4. Failover, resync, khôi phục AOF chưa được chạy thử.

---

← Bài trước: [Pipeline, transaction, Lua script và Functions](07-transactions-lua-functions.md) · Bài tiếp: [Sentinel và Redis Cluster](09-sentinel-cluster.md) →
