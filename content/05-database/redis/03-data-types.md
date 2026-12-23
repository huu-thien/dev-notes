---
title: "Kiểu dữ liệu và lệnh Redis"
status: done
---

# Kiểu dữ liệu và lệnh Redis

> [!summary] Tóm tắt 30 giây
> - Chọn kiểu theo **thao tác cần làm**: đếm (String), object (Hash), hàng đợi (List/Stream), tập hợp (Set), xếp hạng (Sorted Set).
> - Sai kiểu trả lỗi `WRONGTYPE`. Collection rỗng thì key tự biến mất.
> - Để ý độ phức tạp: lệnh O(N) trên key lớn chặn cả server.
> - Output dưới đây chạy thật trên **Redis 7.4**. Phần ghi "từ 8.x" chưa chạy.

## Mục lục

- [1. Bảng tổng quan](#1-bảng-tổng-quan)
- [2. String](#2-string)
- [3. Hash](#3-hash)
- [4. List](#4-list)
- [5. Set](#5-set)
- [6. Sorted Set](#6-sorted-set)
- [7. Bitmap, HyperLogLog, Geo](#7-bitmap-hyperloglog-geo)
- [8. Array (từ 8.8, chưa chạy)](#8-array-từ-88-chưa-chạy)
- [9. Lệnh chung cho key](#9-lệnh-chung-cho-key)
- [10. Encoding bên trong](#10-encoding-bên-trong)
- [11. Lỗi thường gặp](#11-lỗi-thường-gặp)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)
- [13. Tham khảo](#13-tham-khảo)

## 1. Bảng tổng quan

| Kiểu | Bản chất | Lệnh tiêu biểu | Dùng cho |
|---|---|---|---|
| String | chuỗi byte, tối đa 512 MB | `SET GET INCR MGET` | cache, counter, lock, flag |
| Hash | map field → value | `HSET HGETALL HINCRBY` | object, session |
| List | danh sách theo thứ tự chèn | `LPUSH RPOP BLMOVE` | queue, log gần đây |
| Set | tập không trùng | `SADD SINTER SISMEMBER` | tag, quan hệ, dedupe |
| Sorted Set | set có score | `ZADD ZRANGE ZRANK` | leaderboard, priority queue, chỉ mục thời gian |
| Bitmap | thao tác bit trên String | `SETBIT BITCOUNT BITOP` | điểm danh, cờ theo user id |
| HyperLogLog | đếm gần đúng phần tử khác nhau | `PFADD PFCOUNT` | unique visitor |
| Geo | Sorted Set chứa geohash | `GEOADD GEOSEARCH` | tìm quanh đây |
| Stream | log append-only | `XADD XREADGROUP` | xem [06](06-pubsub-and-streams.md) |
| Bitfield | số nguyên nhiều bit trong String | `BITFIELD` | nhiều counter nhỏ gọn |
| JSON, Time Series, Bloom/Cuckoo/Count-min/Top-k/t-digest | tích hợp lõi **từ 8.0** (trước đó là module) | `JSON.SET`, `TS.ADD`, `BF.ADD` | |
| Vector Set | **từ 8.0** | `VADD`, `VSIM` | semantic search |
| Array | **từ 8.8** | `ARSET`, `ARGET` | mảng thưa theo chỉ số, ring buffer |

## 2. String

```text
> SET page:views 10
OK
> INCR page:views
(integer) 11
> INCRBY page:views 5
(integer) 16
> SET lock:job abc NX PX 30000
OK
> SET lock:job xyz NX PX 30000
(nil)
> SET token:1 old EX 100
OK
> SET token:1 new GET KEEPTTL
"old"
> TTL token:1
(integer) 99
> MSET a 1 b 2
OK
> MGET a b c
1) "1"
2) "2"
3) (nil)
> INCR user:1:name
(error) ERR value is not an integer or out of range
```

Tuỳ chọn của `SET`: `NX` (chỉ khi chưa có), `XX` (chỉ khi đã có), `EX|PX|EXAT|PXAT`, `KEEPTTL`, `GET`. **Từ 8.4** thêm `IFEQ`, `IFNE`, `IFDEQ`, `IFDNE` để compare-and-set:

```text
SET config:flag v2 IFEQ v1        # từ 8.4
DELEX lock:job IFEQ abc           # từ 8.4: xoá chỉ khi value khớp
```

**Từ 8.8**, `INCREX` tăng số kèm giới hạn và TTL trong một lệnh:

```text
INCREX rl:u1 BYINT 1 UBOUND 100 EX 60 ENX
```

trả `[giá trị mới, lượng đã tăng]`. Vượt `UBOUND` thì mặc định không tăng (`[giá trị hiện tại, 0]`).

## 3. Hash

```text
> HSET user:1 name An age 30 city Hanoi
(integer) 3
> HGETALL user:1
1) "name"
2) "An"
3) "age"
4) "30"
5) "city"
6) "Hanoi"
> HINCRBY user:1 age 1
(integer) 31
> HEXPIRE user:1 60 FIELDS 1 city
1) (integer) 1
> HTTL user:1 FIELDS 2 city name
1) (integer) 60
2) (integer) -1
```

`HEXPIRE` (từ 7.4) trả về mảng, mỗi field một mã: `1` đã đặt, `-2` field/key không tồn tại.

| Lưu object bằng | Ưu | Nhược |
|---|---|---|
| String chứa JSON | đơn giản, đọc/ghi nguyên khối | sửa một field phải ghi lại cả object |
| Hash | sửa từng field, `HINCRBY`, TTL theo field | chỉ một cấp, không lồng nhau |
| JSON (từ 8.0) | lồng nhau, sửa theo path | cú pháp riêng |

## 4. List

```text
> RPUSH queue j1 j2 j3
(integer) 3
> LPOP queue
"j1"
> LRANGE queue 0 -1
1) "j2"
2) "j3"
> LMOVE queue processing LEFT RIGHT
"j2"
> LRANGE processing 0 -1
1) "j2"
```

- Queue đơn giản: `LPUSH` + `BRPOP` (chờ tới khi có phần tử, thay cho polling).
- `BRPOP` lấy xong là mất: worker chết thì job mất. `BLMOVE source processing` giữ bản sao cho tới khi xử lý xong rồi `LREM`.
- Giữ N phần tử mới nhất: `LPUSH` rồi `LTRIM key 0 N-1`.
- Truy cập theo chỉ số ở giữa list là O(N).

## 5. Set

```text
> SADD tags:p1 redis db cache
(integer) 3
> SADD tags:p2 db sql
(integer) 2
> SINTER tags:p1 tags:p2
1) "db"
> SISMEMBER tags:p1 redis
(integer) 1
> SCARD tags:p1
(integer) 3
```

`SINTER`, `SUNION`, `SDIFF`, `SRANDMEMBER`, `SPOP`. **Từ 8.12** từng member có TTL riêng (`SEXPIRE`, `STTL`).

## 6. Sorted Set

```text
> ZADD board 1500 an 2300 binh 1800 chi
(integer) 3
> ZRANGE board 0 1 REV WITHSCORES
1) "binh"
2) "2300"
3) "chi"
4) "1800"
> ZINCRBY board 1000 an
"2500"
> ZREVRANK board an
(integer) 0
> ZRANGE board 2000 +inf BYSCORE WITHSCORES
1) "binh"
2) "2300"
3) "an"
4) "2500"
```

`ZRANGE ... REV/BYSCORE/BYLEX` (từ 6.2) thay cho `ZREVRANGE`, `ZRANGEBYSCORE` (đã deprecated nhưng vẫn chạy). Thêm/sửa là O(log N). Score là double 64-bit, số nguyên chính xác tới 2^53.

## 7. Bitmap, HyperLogLog, Geo

```text
> SETBIT active:2026-12-22 1001 1
(integer) 0
> SETBIT active:2026-12-22 1002 1
(integer) 0
> SETBIT active:2026-12-21 1002 1
(integer) 0
> BITCOUNT active:2026-12-22
(integer) 2
> BITOP AND both active:2026-12-22 active:2026-12-21
(integer) 126
> BITCOUNT both
(integer) 1
```

`BITOP` trả **độ dài (byte)** của key đích, không phải số bit bật. Bitmap tiết kiệm khi id dày. Một `SETBIT` offset rất lớn cấp phát ngay cả vùng nhớ tới đó.

```text
> PFADD uv:2026-12-22 u1 u2 u3 u1 u2
(integer) 1
> PFCOUNT uv:2026-12-22
(integer) 3
```

HyperLogLog dùng tối đa khoảng 12 KB mỗi key, sai số chuẩn 0.81%. Không lấy lại được danh sách phần tử.

```text
> GEOADD shops 105.8342 21.0278 hanoi 106.6297 10.8231 hcm 108.2022 16.0544 danang
(integer) 3
> GEODIST shops hanoi hcm km
"1138.2050"
> GEOSEARCH shops FROMLONLAT 105.8 21.0 BYRADIUS 800 km ASC WITHDIST
1) 1) "hanoi"
   2) "4.7084"
2) 1) "danang"
   2) "605.5708"
```

Thứ tự là **kinh độ trước, vĩ độ sau**.

## 8. Array (từ 8.8, chưa chạy)

```text
ARSET events:1 0 "login" "click" "purchase"
ARGET events:1 0
ARLEN events:1          # chỉ số lớn nhất + 1
ARCOUNT events:1        # số ô có giá trị
ARRING readings 3 "v0"  # ring buffer kích thước 3
```

Khác List ở chỗ truy cập thẳng theo chỉ số và cho phép "lỗ" (mảng thưa).

## 9. Lệnh chung cho key

```text
> TYPE board
zset
> EXISTS board nokey
(integer) 1
> DEL a b
(integer) 2
> UNLINK longstr
(integer) 1
> LPUSH s x
(error) WRONGTYPE Operation against a key holding the wrong kind of value
```

`UNLINK` gỡ key ngay và giải phóng bộ nhớ ở background, dùng cho big key.

## 10. Encoding bên trong

```text
> OBJECT ENCODING page:views
"int"
> OBJECT ENCODING user:1:name
"embstr"
> OBJECT ENCODING longstr
"raw"
> OBJECT ENCODING user:1
"listpack"
> OBJECT ENCODING ids
"intset"
```

Collection nhỏ được lưu dạng nén (`listpack`, `intset`), vượt ngưỡng (`hash-max-listpack-entries` = 512, `zset-max-listpack-entries` = 128 trên 7.4) thì chuyển sang `hashtable`/`skiplist`. Vì vậy nhiều Hash nhỏ tốn ít bộ nhớ hơn nhiều String rời.

| Lệnh | Độ phức tạp |
|---|---|
| `GET SET HGET HSET SADD SISMEMBER LPUSH` | O(1) mỗi phần tử |
| `ZADD ZRANK` | O(log N) |
| `ZRANGE` | O(log N + M) |
| `HGETALL SMEMBERS LRANGE 0 -1` | O(N) |
| `KEYS` | O(tổng số key) |

## 11. Lỗi thường gặp

- ❌ `GET` rồi cộng ở app rồi `SET` (mất cập nhật) → ✅ `INCR`, `HINCRBY`, `ZINCRBY`.
- ❌ Một Hash chứa hàng triệu user → ✅ chia bucket.
- ❌ Dùng `SMEMBERS` cho set lớn → ✅ `SSCAN`.
- ❌ Dùng Set để đếm unique hàng trăm triệu chỉ cần gần đúng → ✅ HyperLogLog.

## 12. Câu hỏi phỏng vấn

> [!question]- Làm leaderboard realtime thế nào?
> Sorted Set: `ZINCRBY` để cộng điểm, `ZRANGE ... REV` lấy top, `ZREVRANK` lấy hạng của một người. Điểm bằng nhau được sắp theo lexicographic của member.

> [!question]- Khi nào Hash tốt hơn String JSON?
> Khi thường đọc/sửa từng field, cần tăng số trong object, hoặc cần TTL theo field.

> [!question]- Đếm số user hoạt động mỗi ngày?
> Bitmap nếu id là số nguyên dày (đếm chính xác, AND/OR giữa các ngày), HyperLogLog nếu chỉ cần gần đúng, Set nếu cần danh sách.

## 13. Tham khảo

- [Redis data types](https://redis.io/docs/latest/develop/data-types/)
- [Command reference](https://redis.io/docs/latest/commands/)
- [Redis arrays](https://redis.io/docs/latest/develop/data-types/arrays/)

---

← Bài trước: [Redis: kiến trúc, phiên bản, license và Valkey](02-redis-overview.md) · Bài tiếp: [Expiration, eviction và bộ nhớ](04-expiration-eviction-memory.md) →
