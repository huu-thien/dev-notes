---
title: "Redis: kiến trúc, phiên bản, license và Valkey"
status: done
---

# Redis: kiến trúc, phiên bản, license và Valkey

> [!summary] Tóm tắt 30 giây
> - **Redis** là server lưu dữ liệu **trong RAM** theo mô hình key → cấu trúc dữ liệu (không chỉ chuỗi).
> - Lệnh được thực thi **lần lượt trên một thread chính**, nên mỗi lệnh là atomic, và một lệnh chậm làm mọi client chờ.
> - Tại 12/2026: Redis Open Source **8.12** (bản vá 8.12.2), license ba lựa chọn **RSALv2 / SSPLv1 / AGPLv3** từ bản 8.0.
> - **Valkey** là fork BSD-3 từ Redis 7.2.4 do Linux Foundation bảo trợ, bản mới nhất dòng **9.2**.

## Mục lục

- [1. Redis dùng để làm gì](#1-redis-dùng-để-làm-gì)
- [2. Vì sao nhanh](#2-vì-sao-nhanh)
- [3. Phiên bản và license](#3-phiên-bản-và-license)
- [4. Chạy và dùng redis-cli](#4-chạy-và-dùng-redis-cli)
- [5. Key và database](#5-key-và-database)
- [6. Cấu hình hay gặp](#6-cấu-hình-hay-gặp)
- [7. Bảo mật tối thiểu](#7-bảo-mật-tối-thiểu)
- [8. RESP: client và server nói gì](#8-resp-client-và-server-nói-gì)
- [9. ACL thử nhanh](#9-acl-thử-nhanh)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)
- [12. Tham khảo](#12-tham-khảo)

## 1. Redis dùng để làm gì

| Use case | Cấu trúc dữ liệu chính |
|---|---|
| Cache | String, Hash, JSON |
| Session store | String, Hash (kèm TTL) |
| Counter, thống kê real-time | String (`INCR`), HyperLogLog, Bitmap |
| Rate limiting | String, Sorted Set, Hash + Lua |
| Leaderboard | Sorted Set |
| Hàng đợi, xử lý bất đồng bộ | List, Stream |
| Pub/Sub, thông báo tức thời | Pub/Sub, Stream |
| Distributed lock | String (`SET NX PX`) |
| Vị trí địa lý | Geo |
| Vector search, cấu hình, dữ liệu người dùng | Vector Set, Query Engine, JSON |

Không hợp khi: dữ liệu lớn hơn RAM nhiều, cần query quan hệ phức tạp, hoặc cần durability mạnh cho mỗi lần ghi.

## 2. Vì sao nhanh

- Dữ liệu nằm trong RAM, cấu trúc dữ liệu chuyên dụng.
- Một thread thực thi lệnh: không tốn lock cho cấu trúc dữ liệu.
- I/O multiplexing (epoll, kqueue): một thread phục vụ hàng nghìn kết nối.
- Protocol **RESP** đơn giản. RESP3 (từ Redis 6) có thêm kiểu map, set, double, push message.

"Single-threaded" chỉ đúng với việc **thực thi lệnh**. Redis còn có I/O threads (`io-threads`, mặc định tắt) để đọc/ghi socket, background thread cho `UNLINK`/flush AOF, và process con (`fork`) khi tạo RDB hoặc rewrite AOF. Riêng Redis Query Engine có worker thread cho truy vấn search.

```mermaid
flowchart LR
    C1["Client 1"] --> Q["Socket buffers"]
    C2["Client 2"] --> Q
    C3["Client 3"] --> Q
    Q --> E["Thread chính: thực thi từng lệnh"]
    E --> M["Dataset trong RAM"]
    E -.fork.-> P["Process con: RDB, AOF rewrite"]
```

Hệ quả thực tế: `KEYS *`, `SMEMBERS` trên set khổng lồ, script Lua lặp lâu, `DEL` một key hàng triệu phần tử đều làm cả server đứng lại.

## 3. Phiên bản và license

| Phiên bản | Phát hành | License |
|---|---|---|
| tới 7.2 | trước 2024 | BSD-3-Clause |
| 7.4 (Community Edition) | 07/2024 | RSALv2 hoặc SSPLv1 (không phải open source theo OSI) |
| 8.0 (Redis Open Source) | 05/2025 | RSALv2, SSPLv1 hoặc **AGPLv3** (chọn một) |
| 8.2 | 08/2025 | như 8.0 |
| 8.4 | 11/2025 | như 8.0 |
| 8.6 | 02/2026 | như 8.0 |
| 8.8 | 05/2026 | như 8.0 |
| 8.10 | 07/2026 | như 8.0 |
| 8.12 | 11/2026 | như 8.0 |

Điểm mới đáng nhớ (kiểm tra lại release notes trước khi dùng):

| Từ bản | Nội dung |
|---|---|
| 7.4 | TTL cho **từng field của Hash** (`HEXPIRE`, `HTTL`...) |
| 8.0 | gộp Redis Stack vào lõi (JSON, Search, Time Series, Bloom...), **Vector Set**, `HGETEX`/`HSETEX`/`HGETDEL` |
| 8.2 | `XACKDEL`, `XDELEX`, `BITOP DIFF/ANDOR/ONE` |
| 8.4 | `SET ... IFEQ`, `DELEX`, `DIGEST`, `MSETEX`, `XREADGROUP ... CLAIM`, atomic slot migration, `FT.HYBRID` |
| 8.6 | `XADD` idempotent (`IDMP`), eviction `*-lrm`, lệnh `HOTKEYS` |
| 8.8 | kiểu dữ liệu **Array**, `INCREX` (counter có bound + TTL), `XNACK` |
| 8.10 | compact hash + `HIMPORT`, `LMOVEM`, `SUNIONCARD`, `SDIFFCARD`, `BACKUP` |
| 8.12 | TTL cho từng member của Set (`SEXPIRE`...), `BLESS` (cấm evict), `ZMOVE` |

> [!warning] Bảo mật
> Trong 2026 Redis có nhiều bản vá lỗi nghiêm trọng (một số dẫn tới remote code execution qua `RESTORE`, Lua, stream). Chạy bản vá mới nhất của nhánh đang dùng và không bao giờ mở Redis ra internet.

### 3.1. Valkey

**Valkey** được fork từ Redis OSS 7.2.4 sau khi Redis đổi license (2024), giữ BSD-3, thuộc Linux Foundation. Nhiều dịch vụ cloud cung cấp Valkey.

| | Redis Open Source 8.x | Valkey 9.x |
|---|---|---|
| License | RSALv2 / SSPLv1 / AGPLv3 | BSD-3-Clause |
| Protocol, lệnh cơ bản | RESP2/RESP3 | tương thích với Redis OSS 7.2 |
| Tính năng sau khi tách | Vector Set, Array, `INCREX`, Query Engine tích hợp... | hướng riêng (ví dụ 9.2 có snapshot không fork) |
| Di chuyển dữ liệu | | Từ Redis OSS ≤ 7.2 được. File RDB của Redis ≥ 7.4 **không** nạp được vào Valkey |

Hai bên càng ngày càng khác nhau: đừng giả định một lệnh mới của bên này có ở bên kia.

## 4. Chạy và dùng redis-cli

```text
docker run -d --name redis -p 127.0.0.1:6379:6379 redis:8
docker exec -it redis redis-cli
```

```text
redis-cli -h host -p 6379 --user app --askpass --tls   # kết nối có xác thực
redis-cli -n 2                                         # chọn database số 2
redis-cli --scan --pattern 'user:*'                    # duyệt key an toàn
redis-cli --bigkeys | --memkeys | --latency
```

| Lệnh quản trị | Ý nghĩa |
|---|---|
| `INFO [section]` | số liệu server, memory, stats, replication |
| `CONFIG GET/SET` | đọc/đổi cấu hình lúc chạy (`CONFIG REWRITE` để lưu) |
| `SLOWLOG GET` | các lệnh chạy quá `slowlog-log-slower-than` |
| `CLIENT LIST` | các kết nối |
| `MONITOR` | in mọi lệnh đang tới (chỉ debug, tốn hiệu năng và lộ dữ liệu) |
| `MEMORY USAGE key` | bytes một key chiếm |

## 5. Key và database

- Key là chuỗi binary-safe, tối đa 512 MB. Nên ngắn và có quy ước: `shop:order:1001:items`.
- Database đánh số `0..15` (cấu hình `databases`) chỉ là không gian tên, **không** cách ly tài nguyên. Cluster chỉ có database 0 (Valkey 9 cho phép nhiều database trong cluster).

```text
> SCAN 0 MATCH user:* COUNT 1000
1) "0"
2) 1) "user:1:name"
   2) "user:1"
```

`SCAN` trả cursor mới và một phần kết quả, lặp tới khi cursor về `"0"`. `COUNT` chỉ là gợi ý, kết quả có thể lặp lại, key thêm/xoá trong lúc duyệt có thể thấy hoặc không. `KEYS` duyệt toàn bộ trong một lần và chặn server.

## 6. Cấu hình hay gặp

| Tham số | Mặc định (kiểm tra trên 7.4) | Ý nghĩa |
|---|---|---|
| `maxmemory` | `0` (không giới hạn, bản 64-bit) | trần bộ nhớ |
| `maxmemory-policy` | `noeviction` | cách giải phóng khi đầy |
| `save` | `3600 1 300 100 60 10000` | điều kiện chụp RDB |
| `appendonly` | `no` | bật AOF |
| `appendfsync` | `everysec` | tần suất fsync AOF |
| `maxclients` | 10000 | số kết nối tối đa |

Image Docker chính thức và bản cài từ gói có thể có file cấu hình khác. Luôn `CONFIG GET` để biết giá trị thật.

## 7. Bảo mật tối thiểu

- Chỉ `bind` vào mạng nội bộ, chặn bằng firewall, giữ `protected-mode yes`.
- Dùng **ACL** (từ 6) thay cho `requirepass` dùng chung:

```text
ACL SETUSER app on >S3cret-demo-only ~shop:* +@read +@write -@dangerous
```

- Bật TLS khi đi qua mạng không tin cậy.
- Không ghép input người dùng vào script Lua, truyền qua `ARGV`.

## 8. RESP: client và server nói gì

```text
*3\r\n$3\r\nSET\r\n$1\r\nk\r\n$1\r\nv\r\n      # client gửi mảng 3 chuỗi: SET k v
+OK\r\n                                          # server trả simple string
```

| Ký tự đầu | Kiểu |
|---|---|
| `+` | simple string |
| `-` | error |
| `:` | integer |
| `$` | bulk string |
| `*` | array |
| `%`, `~`, `>`, `,` | map, set, push, double (RESP3) |

Chuyển sang RESP3 bằng `HELLO 3`.

## 9. ACL thử nhanh

```text
> ACL SETUSER dn_demo on >demo-only-pass ~shop:* +@read +@write -@dangerous
OK
> ACL DRYRUN dn_demo GET shop:1
OK
> ACL DRYRUN dn_demo GET other:1
"User dn_demo has no permissions to access the 'other:1' key"
> ACL DRYRUN dn_demo FLUSHALL
"User dn_demo has no permissions to run the 'flushall' command"
> ACL DELUSER dn_demo
(integer) 1
```

`ACL DRYRUN` (từ 7.0) kiểm tra quyền mà không chạy lệnh. `ACL GETUSER` chỉ hiện hash SHA-256 của mật khẩu.

## 10. Lỗi thường gặp

- ❌ Dùng `KEYS` trong code production → ✅ `SCAN`, hoặc tự giữ một Set làm index.
- ❌ Coi database số là cách tách môi trường → ✅ tách instance.
- ❌ Redis không mật khẩu, mở cổng 6379 ra internet → ✅ ACL + mạng riêng.
- ❌ Tin rằng "ở trong RAM nên nhanh" với lệnh O(N) trên collection lớn.

## 11. Câu hỏi phỏng vấn

> [!question]- Redis single-threaded thì sao chịu được nhiều client?
> Phần lớn thời gian là chờ network. I/O multiplexing cho một thread phục vụ nhiều socket, còn mỗi lệnh chỉ tốn micro giây. Muốn dùng nhiều core thì chạy nhiều shard (Cluster) hoặc bật I/O threads.

> [!question]- Redis khác Memcached thế nào?
> Redis có nhiều cấu trúc dữ liệu, persistence, replication, Pub/Sub, Stream, scripting. Memcached đơn giản hơn, chỉ key-value, đa luồng.

> [!question]- Vì sao có Valkey?
> Redis bỏ BSD từ bản 7.4. Cộng đồng fork 7.2.4 thành Valkey. Từ 8.0 Redis thêm lại lựa chọn AGPLv3.

## 12. Tham khảo

- [Redis Open Source release notes](https://redis.io/docs/latest/operate/oss_and_stack/stack-with-enterprise/release-notes/redisce/)
- [Redis licenses](https://redis.io/legal/licenses/)
- [Valkey](https://valkey.io/) và [hướng dẫn migration](https://valkey.io/topics/migration/)
- [Redis ACL](https://redis.io/docs/latest/operate/oss_and_stack/management/security/acl/)

---

← Bài trước: [Caching với Redis: chiến lược, invalidation và các sự cố](01-cache.md) · Bài tiếp: [Kiểu dữ liệu và lệnh Redis](03-data-types.md) →
