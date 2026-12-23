---
title: "Go: scheduler GMP, bộ nhớ, escape analysis và GC"
status: done
---

# Go: scheduler GMP, bộ nhớ, escape analysis và GC

> [!summary] Tóm tắt 30 giây
> - Scheduler ghép nhiều goroutine (**G**) lên ít OS thread (**M**) thông qua **P**; số P = `GOMAXPROCS`.
> - Compiler quyết định biến nằm trên **stack** hay **heap** bằng **escape analysis**, không phải bạn.
> - GC là **concurrent mark-sweep**, không theo thế hệ, không dời object; dừng toàn bộ chỉ rất ngắn.
> - Chỉnh bằng `GOGC` và `GOMEMLIMIT`. Giảm cấp phát là cách tối ưu GC hiệu quả nhất.

## Mục lục

- [1. Mô hình GMP](#1-mô-hình-gmp)
- [2. Khi goroutine bị block](#2-khi-goroutine-bị-block)
- [3. Preemption và GOMAXPROCS](#3-preemption-và-gomaxprocs)
- [4. Stack và heap](#4-stack-và-heap)
- [5. Escape analysis](#5-escape-analysis)
- [6. Garbage collector](#6-garbage-collector)
- [7. GOGC và GOMEMLIMIT](#7-gogc-và-gomemlimit)
- [8. Giảm cấp phát](#8-giảm-cấp-phát)
- [9. Profiling](#9-profiling)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Mô hình GMP

| Ký hiệu | Là | Ghi chú |
|---|---|---|
| **G** | Goroutine | Stack, trạng thái, con trỏ lệnh |
| **M** | Machine, một OS thread | Thực thi code |
| **P** | Processor, "quyền chạy code Go" | Giữ run queue cục bộ; số lượng = `GOMAXPROCS` |

```mermaid
flowchart TB
    GQ["Global run queue"]
    subgraph P1["P0"]
        LQ1["local queue: G G G"]
    end
    subgraph P2["P1"]
        LQ2["local queue: (trống)"]
    end
    NP["netpoller<br/>(G đang chờ I/O mạng)"]
    LQ1 --> M1["M0 → CPU"]
    LQ2 --> M2["M1 → CPU"]
    GQ -.-> P1
    P2 -. "work stealing: lấy nửa queue của P0" .-> P1
    NP -. "I/O sẵn sàng" .-> GQ
```

M phải gắn với một P mới chạy được code Go. Khi P hết việc, nó tìm ở: local queue, global queue (thỉnh thoảng được kiểm tra trước để công bằng), netpoller, rồi **ăn trộm** từ P khác.

## 2. Khi goroutine bị block

| Block vì | Runtime làm gì | Tốn thread? |
|---|---|---|
| Channel, mutex, `Sleep` | Park G, M chạy G khác | Không |
| I/O mạng | Đăng ký với netpoller (epoll/kqueue/IOCP), park G | Không |
| Syscall blocking (file I/O) | M bị kẹt trong kernel; **P được chuyển** sang M khác | Có, một M |
| Gọi cgo | Giống syscall | Có |

Nhờ vậy code viết kiểu tuần tự vẫn phục vụ được rất nhiều kết nối. Số M có giới hạn mặc định 10000.

```mermaid
sequenceDiagram
    participant G as Goroutine
    participant M as Thread M0 + P
    participant N as netpoller
    G->>M: conn.Read, chưa có dữ liệu
    M->>N: đăng ký fd, park G
    Note over M: M0 chạy goroutine khác
    N-->>M: fd sẵn sàng, G về run queue
    M->>G: chạy tiếp sau Read
```

## 3. Preemption và GOMAXPROCS

- Goroutine nhường CPU khi block, gọi runtime, hoặc bị preempt.
- Từ Go 1.14 có **asynchronous preemption**: goroutine chạy quá khoảng 10 ms bị ngắt kể cả đang ở vòng lặp chặt không gọi hàm.
- `GOMAXPROCS` = số P, tức số goroutine chạy Go **song song** tối đa. Không giới hạn số goroutine hay số thread bị kẹt trong syscall.
- Từ **Go 1.25**, trên Linux mặc định tính cả **CPU limit của cgroup** (Kubernetes `limits.cpu`) và tự cập nhật khi thay đổi. Trước đó container giới hạn 2 CPU trên node 64 core có `GOMAXPROCS=64`, gây CPU throttling.

```go
package main

import (
	"fmt"
	"runtime"
	"sync"
)

func main() {
	fmt.Println(runtime.GOMAXPROCS(0) >= 1, runtime.NumCPU() >= 1) // true true
	var wg sync.WaitGroup
	start := make(chan struct{})
	for range 10000 {
		wg.Go(func() { <-start })
	}
	fmt.Println(runtime.NumGoroutine()) // 10001
	close(start)
	wg.Wait()
}
```

Xem hoạt động: `GODEBUG=schedtrace=1000 ./app`, hoặc `go test -trace trace.out` rồi `go tool trace trace.out`.

## 4. Stack và heap

| | Stack | Heap |
|---|---|---|
| Sở hữu | Riêng mỗi goroutine | Chung |
| Cấp phát | Dịch con trỏ, gần như miễn phí | Qua allocator |
| Giải phóng | Khi hàm return | GC |

Stack goroutine khởi đầu nhỏ (khoảng vài KB, runtime có thể điều chỉnh theo lịch sử dùng), hết chỗ thì cấp vùng **lớn gấp đôi** và copy sang (contiguous stack); con trỏ trỏ vào stack được sửa lại. GC có thể thu nhỏ.

Allocator phân cấp kiểu TCMalloc: **mcache** (riêng mỗi P, không lock) → **mcentral** → **mheap**, chia object theo size class.

## 5. Escape analysis

Biến **thoát** (escape) lên heap khi compiler không chứng minh được nó chết cùng hàm.

```go
package main

import "fmt"

type User struct{ Name string }

func onStack() int {
	u := User{Name: "a"}
	return len(u.Name)
}

func onHeap() *User {
	u := User{Name: "b"}
	return &u // u sống lâu hơn hàm → heap
}

func main() {
	fmt.Println(onStack(), onHeap().Name) // 1 b
}
```

```bash
go build -gcflags="-m" ./...
# ./main.go:13:2: moved to heap: u
# ./main.go:18:13: ... argument does not escape
```

Nguyên nhân hay gặp:

| Nguyên nhân | Ví dụ |
|---|---|
| Trả hoặc lưu con trỏ ra ngoài hàm | `return &u`, `global = &u` |
| Closure sống lâu hơn hàm | goroutine, hàm được trả về |
| Đưa vào interface rồi truyền đi xa | `fmt.Println(x)` |
| Kích thước quá lớn hoặc không biết lúc biên dịch | `make([]byte, n)` (compiler mới hơn có thể dùng buffer nhỏ trên stack) |
| Gọi qua interface | compiler không biết bên trong giữ con trỏ không |

"Có `new` hay `&`" không quyết định heap; **thời gian sống** mới quyết định. Kết quả thay đổi theo phiên bản compiler: 1.25 và 1.26 đều cấp thêm nhiều slice trên stack.

## 6. Garbage collector

**Tri-color mark-and-sweep**, chạy đồng thời với chương trình:

- Trắng: chưa thăm. Xám: đã thăm, chưa quét con. Đen: đã quét xong.
- Bắt đầu từ **roots** (stack, biến global). Kết thúc mark, object còn trắng là rác.

```mermaid
flowchart LR
    A["STW ngắn:<br/>bật write barrier"] --> B["Concurrent mark<br/>(~25% CPU + mark assist)"]
    B --> C["STW ngắn:<br/>mark termination"]
    C --> D["Concurrent sweep"]
    D --> E["chờ heap đạt mục tiêu"]
    E --> A
```

- **Write barrier** ghi nhận thay đổi con trỏ trong lúc mark để không bỏ sót object.
- **Mark assist**: goroutine cấp phát nhanh bị buộc giúp mark, làm tăng latency của chính nó.
- **Không theo thế hệ** (khác .NET gen0/1/2 và V8), **không compact**: địa chỉ object không đổi; phân mảnh được hạn chế nhờ size class.
- **Green Tea GC**: cách mark/scan mới theo từng trang chứa object nhỏ, cải thiện locality. Thử nghiệm ở 1.25, **mặc định từ 1.26**, giảm khoảng 10–40% chi phí GC ở chương trình nặng GC.

Go vẫn có thể "leak bộ nhớ" khi tham chiếu còn tồn tại: goroutine kẹt, map/cache không xoá, slice nhỏ giữ array lớn, `time.Ticker` và kết nối không đóng, `resp.Body` không `Close`.

Công cụ liên quan: `runtime.AddCleanup` (1.24, thay `SetFinalizer`), package `weak` (1.24), package `unique` (1.23, intern giá trị).

## 7. GOGC và GOMEMLIMIT

`GOGC` (mặc định 100): GC chạy lại khi heap tăng thêm chừng đó phần trăm so với phần sống sau lần trước.

```
heap mục tiêu ≈ live heap + (live heap + GC roots) × GOGC / 100
```

| GOGC | Hiệu ứng |
|---|---|
| 50 | GC thường hơn, ít RAM, tốn CPU |
| 100 | mặc định |
| 200 | GC thưa hơn, nhiều RAM |
| `off` | tắt GC theo tỷ lệ |

`GOMEMLIMIT` (1.19+) là **giới hạn mềm** tổng bộ nhớ runtime: gần chạm thì GC chạy gắt hơn. Trong container, đặt khoảng 90% memory limit để tránh bị OOM kill.

```bash
GOGC=100 GOMEMLIMIT=900MiB ./app
GODEBUG=gctrace=1 ./app   # in thống kê mỗi chu kỳ GC
```

```go
debug.SetGCPercent(50)
debug.SetMemoryLimit(900 << 20)
```

Giới hạn mềm: nếu live heap vượt nó, chương trình vẫn chạy nhưng GC tốn nhiều CPU (runtime chặn GC ở khoảng 50% CPU).

## 8. Giảm cấp phát

```go
// Cấp sẵn kích thước
out := make([]Item, 0, len(rows))
index := make(map[string]int, len(rows))

// Builder thay vì +=
var sb strings.Builder
sb.Grow(n)

// Nối vào buffer có sẵn
buf = strconv.AppendInt(buf[:0], id, 10)

// Stream thay vì đọc hết vào RAM
json.NewDecoder(r.Body).Decode(&req)
```

Thêm: `sync.Pool` cho buffer tạm ở đường nóng; tránh con trỏ không cần thiết trong slice lớn (GC phải quét); tránh giữ tham chiếu dài hạn. **Đo trước, sửa sau.**

## 9. Profiling

```go
import _ "net/http/pprof" // đăng ký /debug/pprof trên DefaultServeMux

go func() { log.Println(http.ListenAndServe("localhost:6060", nil)) }()
```

```bash
go tool pprof http://localhost:6060/debug/pprof/profile?seconds=30  # CPU
go tool pprof http://localhost:6060/debug/pprof/heap                # bộ nhớ
go tool pprof http://localhost:6060/debug/pprof/goroutine           # goroutine
go test -bench=. -cpuprofile cpu.out -memprofile mem.out
go tool pprof -http=:8081 cpu.out                                   # flame graph
```

> [!warning]
> Không để `/debug/pprof` lộ ra internet: chỉ nghe `localhost` hoặc mạng nội bộ.

| Câu hỏi | Công cụ |
|---|---|
| CPU tốn ở đâu | CPU profile |
| Ai cấp phát nhiều | heap profile (`alloc_space` / `inuse_space`) |
| Kẹt ở lock/channel | mutex, block profile |
| Latency, lập lịch, GC pause | `go tool trace` |

PGO: đặt file CPU profile tên `default.pgo` cạnh package `main`, `go build` tự dùng để tối ưu.

## 10. Câu hỏi phỏng vấn

> [!question]- Giải thích G, M, P.
> G là goroutine, M là OS thread, P là tài nguyên cần có để chạy code Go, giữ local queue. Số P là `GOMAXPROCS`. Tách P khỏi M để khi M kẹt syscall, P chuyển sang M khác.

> [!question]- Biến nằm trên stack hay heap?
> Do escape analysis quyết định theo thời gian sống và kích thước. Kiểm tra bằng `-gcflags=-m`.

> [!question]- GC của Go khác GC .NET?
> Go: concurrent mark-sweep không thế hệ, không compact, ưu tiên pause ngắn. .NET: theo thế hệ, có compact.

> [!question]- Service Go bị OOM kill trong Kubernetes, làm gì?
> Đặt `GOMEMLIMIT` dưới memory limit, xem heap và goroutine profile tìm leak, giảm cấp phát, stream thay vì buffer.

> [!question]- 100k goroutine có sao không?
> Được, mỗi cái vài KB. Vấn đề thường là tài nguyên đằng sau chúng (kết nối DB, file descriptor) và goroutine leak.

## Tham khảo

- [A Guide to the Go Garbage Collector](https://go.dev/doc/gc-guide)
- [Go 1.26 release notes](https://go.dev/doc/go1.26)
- [Blog: Container-aware GOMAXPROCS](https://go.dev/blog/container-aware-gomaxprocs)
- [Diagnostics](https://go.dev/doc/diagnostics)
- [runtime/proc.go (mô tả scheduler)](https://go.dev/src/runtime/proc.go)

**Bài trước:** [sync và context](12-sync-context-patterns.md) · **Bài tiếp:** [Package và tổ chức dự án](14-packages-project-layout.md)
