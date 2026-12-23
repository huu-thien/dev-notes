---
title: "Pipeline, transaction, Lua script và Functions"
status: done
---

# Pipeline, transaction, Lua script và Functions

> [!summary] Tóm tắt 30 giây
> - **Pipeline**: gửi nhiều lệnh một lượt để tiết kiệm round trip. **Không** atomic.
> - **MULTI/EXEC**: các lệnh chạy liền nhau, không bị chen ngang. **Không rollback**.
> - **WATCH**: optimistic lock, key đổi thì `EXEC` trả `nil`.
> - **Lua / Functions**: logic "đọc rồi quyết định rồi ghi" atomic trên server. Script dài chặn cả server.

## Mục lục

- [1. Pipeline](#1-pipeline)
- [2. MULTI / EXEC](#2-multi--exec)
- [3. Lua script](#3-lua-script)
- [4. Functions (từ 7.0)](#4-functions-từ-70)
- [5. Chọn công cụ](#5-chọn-công-cụ)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)
- [8. Tham khảo](#8-tham-khảo)

## 1. Pipeline

```mermaid
sequenceDiagram
    participant C as Client
    participant R as Redis
    C->>R: SET a, SET b, SET c (một gói)
    R-->>C: OK, OK, OK (một gói)
```

100 lệnh tuần tự qua mạng có RTT 1 ms tốn ít nhất 100 ms, pipeline tốn khoảng 1 RTT cộng thời gian xử lý. Server phải buffer reply, nên chia lô vừa phải.

```js
const results = await redis.multi().set('a', '1').incr('a').get('a').execAsPipeline();
// node-redis cũng tự pipeline các lệnh phát ra trong cùng một tick:
await Promise.all([redis.set('x', '1'), redis.set('y', '2')]);
```

## 2. MULTI / EXEC

```text
> SET acct:a 100
OK
> MULTI
OK
> DECRBY acct:a 30
QUEUED
> INCRBY acct:b 30
QUEUED
> EXEC
1) (integer) 70
2) (integer) 30
```

### 2.1. Lỗi khi xếp hàng và lỗi khi chạy

Lỗi cú pháp lúc xếp hàng làm huỷ cả transaction:

```text
> MULTI
OK
> SET k3 v
QUEUED
> SETX a b
(error) ERR unknown command 'SETX', with args beginning with: 'a' 'b'
> EXEC
(error) EXECABORT Transaction discarded because of previous errors.
> EXISTS k3
(integer) 0
```

Lỗi lúc chạy **không** huỷ các lệnh khác:

```text
> SET k abc
OK
> MULTI
OK
> INCR k
QUEUED
> SET k2 v
QUEUED
> EXEC
1) (error) ERR value is not an integer or out of range
2) OK
> GET k2
"v"
```

Redis không có rollback. `DISCARD` chỉ bỏ hàng đợi trước khi `EXEC`.

### 2.2. WATCH

```text
> SET stock 5
OK
> WATCH stock
OK
> GET stock
"5"
          (client khác: SET stock 100)
> MULTI
OK
> DECR stock
QUEUED
> EXEC
(nil)
> GET stock
"100"
```

`EXEC` trả `nil` thì đọc lại và thử lại. `WATCH` gắn với **kết nối**: không dùng chung kết nối giữa các request đồng thời.

```js
import { WatchError } from 'redis';

async function reserve(pool, key) {
  for (let i = 0; i < 5; i++) {
    try {
      return await pool.execute(async (client) => {   // kết nối riêng
        await client.watch(key);
        const stock = Number(await client.get(key));
        if (stock <= 0) { await client.unwatch(); return false; }
        await client.multi().decr(key).exec();
        return true;
      });
    } catch (e) {
      if (!(e instanceof WatchError)) throw e;
    }
  }
  throw new Error('quá nhiều xung đột');
}
// const pool = await createClientPool().connect();
```

## 3. Lua script

```text
EVAL "<script>" <numkeys> key1 key2 ... arg1 arg2 ...
```

- `KEYS[i]` cho key, `ARGV[i]` cho tham số, chỉ số bắt đầu từ 1. Cluster định tuyến dựa vào `KEYS`, nên khai báo đủ mọi key truy cập.
- `redis.call` ném lỗi ra ngoài, `redis.pcall` trả lỗi dạng table để tự xử lý.
- Script chạy atomic: không lệnh nào khác xen vào.

```text
> SCRIPT LOAD "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end"
"<sha1>"
> EVALSHA <sha1> 1 lock:o1 tokenA
```

Cache script **mất khi restart hoặc failover**: `EVALSHA` trả `NOSCRIPT` thì gọi lại `EVAL`.

### 3.1. Chuyển kiểu Lua ↔ Redis

| Lua | Redis |
|---|---|
| number | integer (**phần thập phân bị cắt**) |
| string | bulk string |
| `true` / `false` | `1` / `nil` (RESP2) |
| table | array, dừng ở phần tử `nil` đầu tiên |

Muốn trả số thực thì dùng `tostring`.

### 3.2. Script chạy quá lâu

Sau `busy-reply-threshold` (5000 ms, tên cũ `lua-time-limit`) server trả `BUSY` cho lệnh khác. `SCRIPT KILL` chỉ dừng được script **chưa ghi gì**. Đã ghi thì chỉ còn `SHUTDOWN NOSAVE`.

## 4. Functions (từ 7.0)

Function là code được **nạp và lưu trong server** (được replicate và persist), gọi theo tên.

```lua
#!lua name=dnlib
redis.register_function("dn_hincr_cap", function(keys, args)
  local v = tonumber(redis.call("GET", keys[1]) or "0")
  if v >= tonumber(args[1]) then return v end
  return redis.call("INCR", keys[1])
end)
```

```text
$ cat mylib.lua | redis-cli -x FUNCTION LOAD REPLACE
"dnlib"
> FCALL dn_hincr_cap 1 capped 2
(integer) 1
> FCALL dn_hincr_cap 1 capped 2
(integer) 2
> FCALL dn_hincr_cap 1 capped 2
(integer) 2
> FUNCTION DELETE dnlib
OK
```

| | `EVAL` | `FUNCTION` |
|---|---|---|
| Code sống ở | ứng dụng | server |
| Sau restart | mất cache script | còn (nếu có persistence) |
| Quản lý | theo SHA | theo tên thư viện, `FUNCTION LIST`, triển khai như một phần schema |

Trong Cluster, function phải được nạp lên **mọi primary**.

## 5. Chọn công cụ

| Nhu cầu | Dùng |
|---|---|
| Giảm round trip | pipeline |
| Nhóm ghi liền nhau, không cần đọc giữa chừng | `MULTI/EXEC` |
| Đọc rồi ghi, xung đột hiếm | `WATCH` |
| Đọc rồi ghi, tranh chấp cao | Lua / Function |
| Có sẵn lệnh đơn (`INCR`, `SET NX`, `INCREX`, `SET IFEQ`) | dùng lệnh đơn |

## 6. Lỗi thường gặp

- ❌ Nghĩ `MULTI` rollback khi lỗi.
- ❌ Dùng kết quả lệnh trước trong cùng `MULTI` (chưa có, chỉ `QUEUED`) → ✅ Lua.
- ❌ Ghép giá trị vào chuỗi script (vừa injection vừa làm phình script cache) → ✅ `ARGV`.
- ❌ Vòng lặp lớn trong script → ✅ chia lô.
- ❌ Transaction đa key ở Cluster khác slot → lỗi `CROSSSLOT` ✅ dùng hash tag.

## 7. Câu hỏi phỏng vấn

> [!question]- Transaction Redis có ACID không?
> Có tính cô lập và chạy liền khối. Không có rollback. Durability tuỳ cấu hình persistence.

> [!question]- Pipeline khác MULTI?
> Pipeline là tối ưu mạng phía client, lệnh của client khác có thể xen vào. `MULTI` đảm bảo chạy liền nhau ở server.

> [!question]- Khi nào dùng Lua thay WATCH?
> Khi nhiều client tranh cùng key: `WATCH` phải retry liên tục, Lua thành công ngay một lần.

## 8. Tham khảo

- [Pipelining](https://redis.io/docs/latest/develop/using-commands/pipelining/)
- [Transactions](https://redis.io/docs/latest/develop/using-commands/transactions/)
- [Scripting with Lua](https://redis.io/docs/latest/develop/programmability/eval-intro/)
- [Redis Functions](https://redis.io/docs/latest/develop/programmability/functions-intro/)

---

← Bài trước: [Pub/Sub và Streams](06-pubsub-and-streams.md) · Bài tiếp: [Persistence và replication](08-persistence-replication.md) →
