---
title: "Go: scheduler GMP, bộ nhớ, escape analysis và GC"
status: done
---

# Go: scheduler GMP, bộ nhớ, escape analysis và GC

> [!summary] Tóm tắt
> - Scheduler ghép nhiều goroutine (**G**) lên ít OS thread (**M**), và mỗi M muốn chạy code Go phải giữ một **P** (processor logic). Số P bằng `GOMAXPROCS`, nên đó là số goroutine chạy Go song song tối đa.
> - Compiler quyết định một biến nằm trên **stack** hay **heap** qua **escape analysis**: biến thoát khỏi hàm (được trả về, lưu vào biến ngoài, được capture bởi closure sống lâu) thì lên heap. Không phải `new` hay `&` quyết định, mà là thời gian sống.
> - GC của Go là **concurrent tri-color mark-and-sweep**, không theo thế hệ, không compact (không dời object). Thời gian dừng toàn bộ chương trình (STW) ngắn; phần lớn công việc chạy song song với chương trình.
> - Chỉnh bằng `GOGC` (tỷ lệ tăng heap trước khi GC chạy) và `GOMEMLIMIT` (giới hạn mềm tổng bộ nhớ). Giảm cấp phát là cách giảm áp lực GC hiệu quả nhất, nhưng luôn đo trước khi sửa.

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

Vấn đề ban đầu: nếu mỗi goroutine là một OS thread, một chương trình có 100 nghìn kết nối sẽ cần 100 nghìn thread. Mỗi thread có stack riêng và việc chuyển đổi giữa chúng đi qua kernel, rất tốn. Ngược lại, nếu chỉ dùng một thread, một goroutine block sẽ kéo cả chương trình dừng. Mô hình GMP giải quyết bằng cách ghép nhiều goroutine lên ít thread, và chỉ cho phép đúng `GOMAXPROCS` thread chạy code Go tại một thời điểm.

| Ký hiệu | Là | Vai trò |
|---|---|---|
| **G** | Goroutine | stack, trạng thái, pointer lệnh đang dừng |
| **M** | Machine, một OS thread | thực thi máy; phải gắn với một P mới chạy được code Go |
| **P** | Processor, quyền chạy code Go | giữ run queue cục bộ; số lượng bằng `GOMAXPROCS` |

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

Vì sao P tách khỏi M? Vì M có thể bị kẹt trong syscall blocking, và khi đó nó không chạy code Go được. Nếu việc giữ run queue gắn với M, khi M kẹt thì các goroutine trong queue đó cũng kẹt theo. Tách P ra cho phép runtime chuyển P sang một M khác đang rảnh để tiếp tục chạy goroutine (mục 2).

Khi một P hết việc trong local queue, nó tìm việc theo thứ tự: global queue (kiểm tra định kỳ để tránh đói), netpoller (các goroutine đã sẵn sàng sau I/O), rồi **work stealing**: lấy một nửa queue của P khác. Local queue không cần khoá vì chỉ P sở hữu nó thao tác trên đầu này; chỉ lúc ăn trộm mới cần đồng bộ. Cơ chế này giữ các P bận đều nhau mà không phải có một queue toàn cục bị khoá liên tục.

Goroutine được tạo bằng `go` thường được đặt vào slot ưu tiên của P đang chạy. Nhờ đó, goroutine vừa tạo có cơ hội chạy sớm trên cùng P, giữ dữ liệu còn nóng trong cache của CPU.

## 2. Khi goroutine bị block

Không phải mọi block đều giống nhau. Runtime xử lý khác nhau tuỳ nguyên nhân, và chỉ syscall blocking mới thực sự tốn một thread.

| Block vì | Runtime làm gì | Tốn thread? |
|---|---|---|
| Channel, mutex, `time.Sleep` | park G (đặt sang trạng thái chờ), M chạy G khác trên cùng P | Không |
| I/O mạng | đăng ký fd với netpoller (epoll, kqueue, IOCP), park G | Không |
| Syscall blocking (đọc file) | M bị kẹt trong kernel; sysmon tách P khỏi M và giao P cho M khác | Có, một M |
| Gọi cgo | giống syscall | Có |

Nhờ đó, code viết kiểu tuần tự vẫn phục vụ được rất nhiều kết nối: mỗi `conn.Read` không có dữ liệu chỉ park goroutine, không giữ thread.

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

Đường đi của I/O mạng cho thấy vì sao netpoller tồn tại: thay vì một thread chờ trên mỗi socket, một thread duy nhất hỏi kernel "fd nào đã sẵn sàng" qua epoll (Linux), kqueue (BSD/macOS) hoặc IOCP (Windows), rồi đánh thức đúng goroutine. Số thread vì vậy không tăng theo số kết nối. Giới hạn số M mặc định là 10000; đạt tới giới hạn này thường là dấu hiệu có quá nhiều syscall blocking hoặc cgo đồng thời.

## 3. Preemption và GOMAXPROCS

- Goroutine nhường CPU khi nó block, khi nó gọi vào runtime (ví dụ cấp phát bộ nhớ, gọi `runtime.Gosched`), hoặc khi bị preempt.
- Trước Go 1.14, một vòng lặp chặt không gọi hàm nào có thể giữ P mãi, làm goroutine khác không được chạy. Từ 1.14 có **asynchronous preemption**: runtime gửi tín hiệu cho thread chạy quá khoảng 10 ms, và goroutine đó bị ngắt kể cả khi đang ở giữa vòng lặp không gọi hàm.
- `GOMAXPROCS` là số P, tức số goroutine chạy Go **song song** tối đa. Nó không giới hạn số goroutine, và không giới hạn số thread kẹt trong syscall.
- Từ **Go 1.25**, trên Linux, mặc định `GOMAXPROCS` xét cả **CPU bandwidth limit** của cgroup (ví dụ `limits.cpu` của Kubernetes) và tự cập nhật khi giới hạn đổi. Trước đó, một container bị giới hạn 2 CPU trên node 64 core sẽ có `GOMAXPROCS=64`. Khi đó runtime tạo quá nhiều P, các thread tranh CPU trong hạn mức, và cgroup throttling làm latency tăng vọt theo từng đợt. Lưu ý: CPU request không được tính, chỉ limit mới có ảnh hưởng.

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
		wg.Go(func() { <-start }) // mỗi goroutine block trên channel: không giữ P
	}
	fmt.Println(runtime.NumGoroutine()) // 10001 (10000 + main)
	close(start)
	wg.Wait()
}
```

Ví dụ này cho thấy 10 000 goroutine đang block đồng thời không cần 10 000 thread. Chúng chỉ là các G nằm trong trạng thái chờ channel. `NumGoroutine` đếm cả goroutine `main`, nên kết quả là 10001.

Để xem scheduler hoạt động, dùng `GODEBUG=schedtrace=1000 ./app` (in trạng thái P, M, G mỗi 1000 ms), hoặc `go test -trace trace.out` rồi `go tool trace trace.out` để xem timeline chi tiết của từng goroutine.

## 4. Stack và heap

| | Stack | Heap |
|---|---|---|
| Sở hữu | riêng mỗi goroutine | chung cho mọi goroutine |
| Cấp phát | dịch pointer stack, gần như miễn phí | qua allocator, có khoá và tìm chỗ trống |
| Giải phóng | khi hàm return, tự động | do GC thu hồi khi không còn tham chiếu |

Stack của goroutine bắt đầu nhỏ, khoảng vài KB. Khi hàm lồng sâu hơn và stack không đủ, runtime cấp một vùng **lớn gấp đôi**, copy nội dung sang, rồi giải phóng vùng cũ. Đây là contiguous stack: stack luôn là một khối liền, nên việc kiểm tra và tăng kích thước đơn giản. Hệ quả là mọi pointer trỏ vào stack phải được cập nhật khi stack di chuyển, và đó là lý do compiler không cho phép bạn giữ địa chỉ stack theo cách runtime không kiểm soát được. Khi goroutine có stack lớn nhưng không dùng hết, GC có thể thu nhỏ nó lại.

Allocator của heap theo kiểu TCMalloc: **mcache** là vùng riêng của mỗi P nên cấp phát không cần khoá, khi hết thì lấy thêm từ **mcentral** (dùng chung theo size class), và cuối cùng từ **mheap**. Object được chia theo size class, tức các nhóm kích thước cố định. Nhờ đó, cấp phát nhỏ gần như chỉ là pop từ danh sách tự do của mcache.

## 5. Escape analysis

Biến **thoát** (escape) lên heap khi compiler không chứng minh được nó chết cùng hàm chứa nó. Vấn đề là stack của hàm bị giải phóng khi hàm return, nên pointer tới biến trên stack không được sống lâu hơn hàm đó.

```go
package main

import "fmt"

type User struct{ Name string }

func onStack() int {
	u := User{Name: "a"}
	return len(u.Name) // u không rời hàm: nằm trên stack
}

func onHeap() *User {
	u := User{Name: "b"}
	return &u // u phải sống sau khi hàm return: lên heap
}

func viaIface() {
	x := 42
	fmt.Println(x) // x được chuyển thành interface, thường thoát lên heap
}

func main() {
	fmt.Println(onStack(), onHeap().Name) // 1 b
	viaIface()
}
```

Kiểm tra quyết định của compiler bằng `-gcflags`:

```bash
go build -gcflags="-m" .
```

Đầu ra thực tế trên Go 1.25.4 cho chương trình trên:

```
./main.go:13:2: moved to heap: u
./main.go:19:13: ... argument does not escape
./main.go:19:14: 42 escapes to heap
```

Dòng đầu cho thấy `u` trong `onHeap` lên heap vì được trả về qua pointer. Dòng thứ hai: slice tham số `...any` của `Println` không thoát. Dòng thứ ba: giá trị `42` thoát, vì phải đóng gói vào interface và `fmt` giữ nó qua lời gọi. `onStack` không xuất hiện trong danh sách heap, vì nó được inline vào `main` và `u` không còn là biến cần cấp phát.

Đây là chỗ dễ hiểu sai: **inlining thay đổi kết quả escape analysis**. Một hàm nhỏ được inline thì biến của nó trở thành biến của hàm gọi, và có thể không thoát nữa. Vì vậy, khi đọc kết quả `-m`, đừng suy luận từ một hàm đơn lẻ; xem nó trong ngữ cảnh gọi thực tế.

Các nguyên nhân hay gặp:

| Nguyên nhân | Ví dụ |
|---|---|
| Trả về hoặc lưu pointer ra ngoài hàm | `return &u`, `global = &u` |
| Closure sống lâu hơn hàm tạo ra nó | closure chạy trong goroutine, hoặc được trả về |
| Đưa vào interface rồi truyền đi xa | `fmt.Println(x)`, lưu vào `[]any` |
| Kích thước quá lớn hoặc không biết lúc biên dịch | `make([]byte, n)` với `n` là biến |
| Gọi qua interface hoặc hàm không biết trước | compiler không biết bên trong có giữ pointer không |

"Có `new` hay `&`" không quyết định heap. Quyết định là **thời gian sống**: `&u` không gây heap nếu pointer chỉ dùng trong hàm và không rời đi. Kết quả cũng thay đổi theo phiên bản compiler. Go 1.25 mở rộng việc cấp phát backing store của slice trên stack trong nhiều trường hợp hơn, nên một đoạn code có thể bớt cấp phát khi nâng phiên bản mà không cần sửa gì.

## 6. Garbage collector

GC của Go là **tri-color mark-and-sweep** chạy đồng thời với chương trình. Ba màu là trạng thái đánh dấu của object trong quá trình mark:

- **Trắng**: chưa được thăm. Khi mark kết thúc, object còn trắng là không còn ai tham chiếu, tức rác.
- **Xám**: đã thăm, nhưng các pointer bên trong chưa được quét.
- **Đen**: đã thăm và đã quét hết pointer bên trong.

GC bắt đầu từ **roots**: stack của mọi goroutine, biến global và thanh ghi. Từ đó, nó đi qua các pointer, tô xám rồi tô đen. Vấn đề là chương trình vẫn đang chạy và thay đổi pointer trong khi GC đi. Nếu chương trình chuyển một pointer từ object chưa quét sang một object đã đen mà không báo, GC có thể bỏ sót object còn sống. Để tránh điều này, runtime dùng **write barrier**: mỗi lần ghi pointer trong lúc mark, một đoạn code nhỏ ghi nhận thay đổi để GC thăm object đó.

```mermaid
flowchart LR
    A["STW ngắn:<br/>bật write barrier"] --> B["Concurrent mark<br/>(GC chiếm khoảng 25% CPU + mark assist)"]
    B --> C["STW ngắn:<br/>mark termination"]
    C --> D["Concurrent sweep"]
    D --> E["chờ heap đạt mục tiêu"]
    E --> A
```

- **Write barrier** là chi phí nhỏ nhưng có mặt trong mọi lần ghi pointer khi GC đang chạy.
- **Mark assist**: một goroutine cấp phát nhanh hơn tốc độ GC thu hồi sẽ bị buộc giúp mark trước khi được cấp thêm bộ nhớ. Đây là cơ chế giữ heap không tăng vô hạn, nhưng nó làm tăng latency của chính goroutine đó. Khi thấy p99 tăng đột ngột ở service cấp phát nhiều, mark assist là một trong những nguyên nhân cần kiểm tra.
- **Không theo thế hệ**, khác với .NET (gen0/1/2) và V8: GC không phân biệt object mới và cũ. Lý do là đơn giản hoá và tránh write barrier phức tạp hơn. Đổi lại, mỗi chu kỳ phải quét toàn bộ live heap.
- **Không compact**: object không bị dời đi, nên địa chỉ không đổi, và pointer không cần cập nhật. Phân mảnh được hạn chế nhờ size class, nhưng không bị loại bỏ hoàn toàn.
- **Green Tea GC**: cách mark và scan mới, xử lý theo trang chứa các object nhỏ để cải thiện locality của cache. Được thử nghiệm ở Go 1.25 qua `GOEXPERIMENT=greenteagc`, và **bật mặc định từ Go 1.26** (đã xác minh trong release notes 1.26). Con số cải thiện chi phí GC mà một số nguồn nêu cho workload nặng GC chưa được xác minh trên trang chính thức, nên đo trên workload của bạn trước khi kết luận.

Go vẫn có thể "leak bộ nhớ" khi tham chiếu còn tồn tại, dù GC hoạt động đúng. Các trường hợp hay gặp: goroutine kẹt (giữ stack và biến nó tham chiếu), map hoặc cache không xoá entry cũ, slice nhỏ giữ một backing array rất lớn (ví dụ `small := big[:2]` giữ cả mảng `big`), `time.Ticker` không gọi `Stop`, và kết nối hoặc `resp.Body` không đóng.

Công cụ liên quan: `runtime.AddCleanup` (Go 1.24, thay thế `SetFinalizer` trong nhiều trường hợp), package `weak` (1.24, pointer yếu để cache không giữ object sống), package `unique` (1.23, intern giá trị để so sánh nhanh và tiết kiệm bộ nhớ).

## 7. GOGC và GOMEMLIMIT

`GOGC` (mặc định 100) quyết định khi nào GC chạy lại: heap được phép tăng thêm chừng đó phần trăm so với lượng dữ liệu còn sống sau lần GC trước. Công thức mục tiêu heap (từ GC guide của Go) là:

```
heap mục tiêu ≈ live heap + (live heap + GC roots) × GOGC / 100
```

Ví dụ: live heap sau GC là 100 MB, không tính roots, với `GOGC=100` thì mục tiêu là khoảng 200 MB. Live heap 100 MB và `GOGC=50` cho mục tiêu khoảng 150 MB: GC chạy thường hơn, RAM ít hơn, nhưng tốn CPU hơn.

| GOGC | Hiệu ứng |
|---|---|
| 50 | GC thường xuyên hơn, dùng ít RAM hơn, tốn thêm CPU |
| 100 | mặc định |
| 200 | GC thưa hơn, dùng nhiều RAM hơn |
| `off` | tắt GC theo tỷ lệ; heap chỉ bị giới hạn bởi `GOMEMLIMIT` |

`GOMEMLIMIT` (từ Go 1.19) là **giới hạn mềm** của tổng bộ nhớ runtime quản lý. Khi tổng bộ nhớ tiến gần giới hạn, GC chạy gắt hơn để giữ dưới ngưỡng. Trong container, nên đặt khoảng 90% memory limit để có chỗ cho phần bộ nhớ runtime không tính vào (stack, thread, code), tránh bị OOM kill.

```bash
GOGC=100 GOMEMLIMIT=900MiB ./app
GODEBUG=gctrace=1 ./app   # in thống kê mỗi chu kỳ GC
```

```go
import "runtime/debug"

debug.SetGCPercent(50)
debug.SetMemoryLimit(900 << 20)
```

Giới hạn mềm có một giới hạn quan trọng: nếu live heap thực sự vượt `GOMEMLIMIT`, chương trình không bị dừng, nhưng GC chạy liên tục. Runtime có cơ chế giới hạn CPU của GC (khoảng 50%) để tránh chương trình chỉ còn làm GC. Lúc đó bạn sẽ thấy latency tăng mạnh mà không có lỗi nào. Đó là dấu hiệu cần giảm live heap hoặc tăng limit, không phải chỉnh GOGC.

## 8. Giảm cấp phát

Cấp phát ít hơn nghĩa là ít việc cho GC và ít việc cho allocator. Các kỹ thuật thường dùng:

```go
// Cấp sẵn kích thước khi biết trước
out := make([]Item, 0, len(rows))
index := make(map[string]int, len(rows))

// Dùng Builder thay vì cộng chuỗi trong vòng lặp
var sb strings.Builder
sb.Grow(n)

// Nối vào buffer có sẵn, không tạo string trung gian
buf = strconv.AppendInt(buf[:0], id, 10)

// Stream thay vì đọc hết body vào RAM
json.NewDecoder(r.Body).Decode(&req)
```

Mỗi ví dụ tránh một loại cấp phát cụ thể. `make` với capacity tránh các lần `append` phải cấp lại backing array và copy. `strings.Builder` tránh tạo một string mới ở mỗi lần `+=`, vì string trong Go là bất biến. `strconv.AppendInt` ghi vào buffer có sẵn thay vì tạo string rồi copy. `Decoder` đọc từng phần thay vì giữ toàn bộ body trong bộ nhớ.

Ngoài ra: `sync.Pool` cho buffer tạm ở đường nóng; tránh pointer không cần thiết trong slice lớn, vì GC phải quét từng pointer; và tránh giữ tham chiếu dài hạn tới dữ liệu chỉ cần trong một request. **Đo trước, sửa sau:** nếu không có profile, bạn không biết cấp phát đang nằm ở đâu, và tối ưu sai chỗ là lãng phí công sức.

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
> Không để `/debug/pprof` lộ ra internet: nó cho thấy cấu trúc chương trình và có thể làm chương trình chậm khi bị gọi liên tục. Chỉ nghe trên `localhost` hoặc mạng nội bộ.

| Câu hỏi | Công cụ |
|---|---|
| CPU tốn ở đâu | CPU profile |
| Ai cấp phát nhiều | heap profile (`alloc_space` để xem tổng cấp phát, `inuse_space` để xem đang giữ) |
| Kẹt ở lock hoặc channel | mutex profile, block profile |
| Latency, lập lịch, GC pause | `go tool trace` |
| Goroutine bị leak | goroutine profile, và goroutineleak profile (chính thức từ Go 1.27) |

Heap profile có hai chế độ đo khác nhau. `alloc_space` cho biết ai cấp phát nhiều nhất trong toàn bộ thời gian chạy, hữu ích để giảm áp lực GC. `inuse_space` cho biết ai đang giữ bộ nhớ tại thời điểm chụp, hữu ích để tìm leak. Một hàm có `alloc_space` cao nhưng `inuse_space` thấp không phải leak, mà là cấp phát nhiều nhưng sống ngắn.

PGO (profile-guided optimization): đặt file CPU profile tên `default.pgo` cạnh package `main`, `go build` tự dùng nó để tối ưu. Từ Go 1.21, PGO là chính thức và `-pgo=auto` là mặc định, nên chỉ cần đặt file đúng tên.

## 10. Câu hỏi phỏng vấn

> [!question]- Giải thích G, M, P.
> G là goroutine, gồm stack và trạng thái. M là OS thread thực thi code. P là quyền chạy code Go, giữ local run queue, và số P bằng `GOMAXPROCS`. M phải gắn với một P mới chạy được goroutine. Tách P khỏi M để khi M kẹt trong syscall, P được giao cho M khác và các goroutine trong queue vẫn chạy được.

> [!question]- Biến nằm trên stack hay heap?
> Do escape analysis quyết định, theo thời gian sống của biến. Biến được trả về qua pointer, lưu vào biến ngoài, hoặc được closure sống lâu capture thì lên heap. Kiểm tra bằng `go build -gcflags=-m`, và nhớ rằng inlining có thể đổi kết quả.

> [!question]- GC của Go khác GC của .NET như thế nào?
> Go dùng concurrent mark-and-sweep không theo thế hệ và không compact, ưu tiên pause ngắn. .NET có GC theo thế hệ và có compact, nên nó tối ưu cho việc cấp phát nhiều object ngắn hạn và giảm phân mảnh. Đổi lại, Go đơn giản hơn ở write barrier và địa chỉ object không đổi.

> [!question]- Service Go bị OOM kill trong Kubernetes thì làm gì?
> Đặt `GOMEMLIMIT` thấp hơn memory limit của container, khoảng 90%. Lấy heap profile và goroutine profile để tìm leak. Giảm cấp phát ở đường nóng, và stream dữ liệu thay vì đọc hết vào bộ nhớ. Kiểm tra cả goroutine và kết nối không đóng.

> [!question]- 100 nghìn goroutine có sao không?
> Thường không sao về bộ nhớ, vì mỗi goroutine chỉ vài KB stack ban đầu. Vấn đề thật thường nằm ở tài nguyên phía sau chúng: connection pool bị cạn, file descriptor, hoặc goroutine leak làm số lượng tăng mãi mà không ai giảm.

## Tham khảo

- [A Guide to the Go Garbage Collector](https://go.dev/doc/gc-guide)
- [Go 1.26 release notes](https://go.dev/doc/go1.26) (Green Tea GC mặc định)
- [Go 1.25 release notes](https://go.dev/doc/go1.25) (GOMAXPROCS theo cgroup)
- [Blog: Container-aware GOMAXPROCS](https://go.dev/blog/container-aware-gomaxprocs)
- [Diagnostics](https://go.dev/doc/diagnostics)
- [runtime/proc.go (mô tả scheduler)](https://go.dev/src/runtime/proc.go)

**Bài trước:** [sync và context](12-sync-context-patterns.md) · **Bài tiếp:** [Package và tổ chức dự án](14-packages-project-layout.md)
