---
title: "Go: map, string, rune và byte"
status: done
---

# Go: map, string, rune và byte

> [!summary] Tóm tắt
> - `map` là hash table: key phải **comparable** (`==` được), thứ tự khi `range` là **không xác định** và được xáo trộn có chủ đích, và map **không an toàn** cho ghi đồng thời.
> - Đọc key không tồn tại trả về zero value. Dùng `v, ok := m[k]` để phân biệt "không có" với "có nhưng bằng zero". Ghi vào map nil thì panic.
> - `string` là **chuỗi byte bất biến**. `len` và `s[i]` tính theo **byte** (UTF-8), không phải số ký tự.
> - `rune` là một Unicode code point (`int32`). `range` trên string giải mã UTF-8 và trả về từng rune, với chỉ số là vị trí byte.

## Mục lục

- [1. Map cơ bản](#1-map-cơ-bản)
- [2. Kiểu key và value](#2-kiểu-key-và-value)
- [3. Thứ tự duyệt](#3-thứ-tự-duyệt)
- [4. Đồng thời](#4-đồng-thời)
- [5. Bên trong map](#5-bên-trong-map)
- [6. String là gì](#6-string-là-gì)
- [7. byte, rune và UTF-8](#7-byte-rune-và-utf-8)
- [8. Ghép chuỗi hiệu quả](#8-ghép-chuỗi-hiệu-quả)
- [9. Các package xử lý chuỗi](#9-các-package-xử-lý-chuỗi)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Map cơ bản

```go
package main

import "fmt"

func main() {
	m := map[string]int{
		"apple":  10,
		"banana": 5,
	}
	v, ok := m["apple"]
	fmt.Println(v, ok) // 10 true
	v, ok = m["kiwi"]
	fmt.Println(v, ok) // 0 false: không có key, nhận zero value

	m["kiwi"]++        // key chưa có: zero value 0 được tăng lên 1
	delete(m, "apple") // xoá key không tồn tại cũng không báo lỗi
	fmt.Println(len(m), m) // 2 map[banana:5 kiwi:1]

	alias := m // map là header trỏ tới bảng băm, gán chỉ copy header
	alias["banana"] = 0
	fmt.Println(m["banana"]) // 0: cả hai biến cùng bảng băm

	clear(m)                // xoá toàn bộ key, từ Go 1.21
	fmt.Println(len(alias)) // 0

	var nilMap map[string]int
	fmt.Println(nilMap["x"], len(nilMap)) // 0 0: đọc map nil được
	defer func() {
		fmt.Println("recover:", recover()) // recover: assignment to entry in nil map
	}()
	nilMap["x"] = 1 // ghi vào map nil: panic
}
```

Map là một header trỏ tới bảng băm, nên gán map cho biến khác chỉ copy header, và hai biến cùng bảng. Đây là cùng quy tắc với slice ([bài slice](05-arrays-slices.md)). Khác biệt là map không có `len` và `cap` riêng: header của map chỉ là pointer.

Map nil là trạng thái có header nhưng chưa có bảng băm. Đọc hay `len` trên nó đều an toàn vì runtime biết không có gì để tìm. Ghi thì cần cấp bảng, và thao tác đó panic với thông điệp `assignment to entry in nil map`. Đây là lý do `var m map[K]V` rồi ghi luôn là bug, và cần `make` hoặc literal trước.

Tạo map có ba cách: literal, `make(map[K]V)`, và `make(map[K]V, hint)`. Hint giúp cấp sẵn chỗ khi biết trước số phần tử, tránh giãn bảng nhiều lần. `fmt.Println` in map theo key đã sắp xếp, riêng việc in mới có thứ tự này. Đây không phải thứ tự của `range`.

### Mẫu hay dùng

```go
package main

import (
	"fmt"
	"slices"
)

func main() {
	// Đếm: zero value của int là 0, nên count[r]++ không cần kiểm tra key tồn tại
	count := map[rune]int{}
	for _, r := range "banana" {
		count[r]++
	}
	fmt.Println(count['a'], count['n']) // 3 2

	// Nhóm: append vào nil slice hợp lệ, nên không cần khởi tạo từng nhóm
	groups := map[int][]string{}
	for _, w := range []string{"go", "js", "c#", "rust"} {
		groups[len(w)] = append(groups[len(w)], w)
	}
	fmt.Println(groups) // map[2:[go js c#] 4:[rust]]

	// Set: struct{} có kích thước 0 byte, chỉ dùng làm giá trị đánh dấu
	seen := map[string]struct{}{}
	for _, x := range []string{"a", "b", "a"} {
		seen[x] = struct{}{}
	}
	_, has := seen["b"]
	fmt.Println(len(seen), has) // 2 true

	keys := make([]string, 0, len(seen))
	for k := range seen {
		keys = append(keys, k)
	}
	slices.Sort(keys) // sắp xếp để có output ổn định
	fmt.Println(keys) // [a b]
}
```

Mẫu đếm dựa vào zero value: `count[r]++` với key chưa có tương đương `count[r] = count[r] + 1` với `count[r]` là `0`. Mẫu nhóm dựa vào `append` trên nil slice. Set dùng `struct{}` vì nó không chiếm bộ nhớ cho giá trị, nên bảng chỉ tốn tiền cho key.

Với iterator (từ Go 1.23), `slices.Sorted(maps.Keys(m))` gom key đã sắp xếp trong một dòng, không cần khai báo slice trung gian.

## 2. Kiểu key và value

Key phải dùng được `==`: số, chuỗi, bool, pointer, channel, interface, array và struct chỉ gồm các kiểu đó. **Không** dùng được slice, map hay func làm key, vì ba kiểu này không so sánh được. Struct làm key ghép rất tiện:

```go
package main

import (
	"fmt"
	"math"
)

type Point struct{ X, Y int }

func main() {
	visited := map[Point]bool{{1, 2}: true}
	fmt.Println(visited[Point{1, 2}], visited[Point{2, 1}]) // true false

	weird := map[float64]int{}
	weird[math.NaN()] = 1
	weird[math.NaN()] = 2
	fmt.Println(len(weird), weird[math.NaN()]) // 2 0
}
```

Key là struct được so sánh theo từng field, nên `Point{1, 2}` tìm đúng entry. Đây là cách làm lưới, tọa độ, hay cặp (user, resource) làm key mà không cần nối chuỗi.

`NaN` cho thấy điều đặc biệt: vì `NaN != NaN`, mỗi lần ghi với key `NaN` tạo một entry mới và không ai đọc lại được. `len` tăng mỗi lần, còn `weird[math.NaN()]` luôn trả về `0`. Đây là lý do không nên dùng `float` làm key.

> [!warning]
> - Key kiểu `any` chứa một slice sẽ **panic lúc chạy** (`hash of unhashable type`), không phải lỗi biên dịch, vì kiểu tĩnh là `any` nên compiler không biết giá trị bên trong.
> - Value là struct thì không sửa trực tiếp được: `m[k].field = 1` là lỗi biên dịch, vì phần tử map không có địa chỉ ổn định. Bảng băm có thể dời phần tử khi giãn, nên không thể lấy `&m[k]`. Lấy ra, sửa, rồi gán lại. Hoặc dùng `map[K]*T` để giá trị là pointer.

## 3. Thứ tự duyệt

Thứ tự `range` trên map **không được đặc tả**, và runtime cố ý xáo trộn điểm bắt đầu mỗi lần duyệt để code không vô tình phụ thuộc vào nó. Đây là khác biệt lớn với `Map` của JavaScript (giữ thứ tự chèn) hay `Dictionary` của C# (cũng không đảm bảo thứ tự, nhưng thường ổn định trong thực tế).

Cần thứ tự thì lấy key ra, sort, rồi duyệt key đã sort, như mẫu `keys` ở mục 1.

Trong lúc duyệt, quy tắc rõ ràng: **xoá** key đang duyệt hoặc key chưa duyệt là an toàn. **Thêm** key mới có thể xuất hiện hoặc không trong lần duyệt đó, không xác định trước. Đừng dựa vào một trong hai.

## 4. Đồng thời

Map không an toàn khi có ghi đồng thời. Khi runtime phát hiện hai goroutine cùng ghi (hoặc một ghi và một đọc), nó dừng cả chương trình bằng `fatal error: concurrent map writes`. Đây là lỗi fatal, **`recover` không cứu được**, vì runtime không đưa lỗi này về panic thường.

Cách an toàn là bảo vệ map bằng lock:

```go
import "sync"

type SafeCounter struct {
	mu sync.RWMutex
	m  map[string]int
}

func (c *SafeCounter) Inc(k string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.m[k]++
}

func (c *SafeCounter) Get(k string) int {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.m[k]
}
```

`RWMutex` cho phép nhiều goroutine đọc cùng lúc, nhưng ghi thì độc quyền. Nếu chỉ có đọc sau khi map đã xây xong, không cần lock nào. `sync.Map` dành cho hai trường hợp đặc thù: key được ghi một lần rồi đọc rất nhiều lần, hoặc các goroutine làm việc trên tập key rời nhau. Trong các trường hợp khác, `map` cộng `RWMutex` thường nhanh hơn và dễ suy luận hơn.

Đoạn code trên không đầy đủ `import` (cần `sync`), vì là một phần của ví dụ.

## 5. Bên trong map

Từ Go 1.24, map được cài bằng **Swiss Table**. Các slot được chia thành nhóm 8. Mỗi nhóm có một **control word** lưu 7 bit thấp của hash cho từng slot. Khi tra cứu, runtime so khớp 7 bit đó với cả nhóm cùng lúc (bằng phép toán bit trên một từ), và chỉ so key đầy đủ với những slot có khả năng khớp. Đây là lý do tra cứu nhanh ngay cả khi key là chuỗi dài: phần lớn các slot không khớp bị loại mà không cần so chuỗi.

Bảng lớn được tách thành nhiều bảng con, mỗi bảng có kích thước giới hạn. Khi giãn, chỉ bảng con đầy được tách đôi, thay vì rehash toàn bộ bảng một lúc. Nhờ đó chi phí giãn được rải ra, không có một lần khựng dài. (Trước 1.24, map dùng bucket 8 phần tử kèm overflow bucket. Chi tiết này chỉ để hiểu khi đọc code cũ hoặc tài liệu cũ.)

Hệ quả thực tế:

- Đọc, ghi và xoá trung bình **O(1)**. Trường hợp xấu nhất vẫn tồn tại khi hash va chạm nhiều, nhưng với hash của runtime thì rất hiếm.
- Map **không tự co lại** sau khi xoá nhiều phần tử. Bộ nhớ đã cấp chỉ được trả khi tạo map mới và chép sang. Với map giữ lại nhiều key bị xoá theo thời gian, đây là nguồn rò rỉ bộ nhớ thường gặp.
- Cấp `hint` khi biết trước kích thước để tránh giãn nhiều lần, mỗi lần giãn đều phải chép phần tử.

## 6. String là gì

`string` là một header `(ptr, len)` trỏ tới vùng byte **chỉ đọc**. Vì vậy gán và truyền string rất rẻ, chỉ copy 16 byte. Cắt `s[i:j]` cũng không copy, nó tạo header mới trỏ vào cùng vùng byte.

Hệ quả của việc cắt không copy: một chuỗi nhỏ lấy từ chuỗi rất lớn sẽ giữ toàn bộ chuỗi lớn trong bộ nhớ, giống bẫy slice ở [bài slice](05-arrays-slices.md). Dùng `strings.Clone` để có bản copy độc lập.

```go
package main

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

func main() {
	s := "Việt"
	fmt.Println(len(s))                    // 6: ệ là 3 byte
	fmt.Println(utf8.RuneCountInString(s)) // 4: số code point
	fmt.Println(s[0], string(s[0]))        // 86 V: s[0] là một byte
	fmt.Println(s[:2])                     // Vi
	// s[0] = 'v'  // compile error: cannot assign to s[0]: string bất biến

	b := []byte(s) // copy ra vùng byte mới
	b[0] = 'v'
	fmt.Println(string(b), s) // việt Việt: s không đổi

	raw := `C:\path\n không xử lý escape`
	fmt.Println(raw)                                                          // C:\path\n không xử lý escape
	fmt.Println("a" < "b", "Go" == "go", strings.EqualFold("Go", "go")) // true false true
}
```

`len("Việt")` là 6 vì `V` và `i` mỗi cái 1 byte, `ệ` 3 byte, `t` 1 byte. Đây là đơn vị mà `len` và chỉ số `s[i]` luôn dùng. Muốn đếm ký tự người đọc thấy, đó là câu hỏi khác, và phải đi qua rune hoặc thư viện chuẩn hoá.

So sánh chuỗi bằng `==` và `<` so theo từng byte, nên `"Go" == "go"` là `false`. Phép so sánh không phân biệt hoa thường cần `strings.EqualFold`. JavaScript và C# đếm `length` theo đơn vị UTF-16 code unit, còn Go đếm `len` theo byte UTF-8. Phép `==` và `<` của Go luôn so theo byte, không phụ thuộc locale.

Raw string dùng dấu backtick không xử lý escape, nên hữu ích cho regex và đường dẫn Windows.

## 7. byte, rune và UTF-8

| Kiểu | Là | Literal |
|---|---|---|
| `byte` | `uint8`, một byte | `'a'` khi ngữ cảnh yêu cầu byte |
| `rune` | `int32`, một Unicode code point | `'ệ'`, `'\u1EC7'` |

UTF-8 mã hoá mỗi code point bằng 1 đến 4 byte. ASCII dùng 1 byte, `ê` dùng 2 byte, `ệ` dùng 3 byte, emoji thường dùng 4 byte. Vì độ dài thay đổi, không thể lấy ký tự thứ `i` bằng `s[i]` mà có ý nghĩa.

```go
package main

import (
	"fmt"
	"slices"
	"unicode"
	"unicode/utf8"
)

func main() {
	for i, r := range "aệ🙂" {
		fmt.Printf("%d:%c(%U,%d) ", i, r, r, utf8.RuneLen(r))
	}
	fmt.Println() // 0:a(U+0061,1) 1:ệ(U+1EC7,3) 4:🙂(U+1F642,4)

	r := []rune("Việt")       // giải mã UTF-8 thành slice code point
	slices.Reverse(r)
	fmt.Println(string(r), len(r)) // tệiV 4

	fmt.Println(string(unicode.ToUpper('ệ'))) // Ệ

	bad := "a\xffb" // \xff không phải UTF-8 hợp lệ
	fmt.Println(utf8.ValidString(bad)) // false
	for _, c := range bad {
		fmt.Print(c, " ")
	}
	fmt.Println() // 97 65533 98: byte lỗi được thay bằng U+FFFD

	// Cùng hiển thị "é" nhưng khác dãy code point
	nfc, nfd := "\u00e9", "e\u0301"
	fmt.Println(nfc == nfd, len(nfc), len(nfd)) // false 2 3
}
```

Vòng lặp đầu cho thấy `range` trả về chỉ số **byte** của rune. Chỉ số nhảy từ 0 sang 1, rồi sang 4, vì `ệ` chiếm 3 byte. Cách giải mã này xảy ra mỗi lần lặp, nên `range` trên string an toàn với mọi ký tự UTF-8 hợp lệ.

Khi byte không hợp lệ, `range` trả về `U+FFFD` (`65533`) cho mỗi byte lỗi và tiến 1 byte, nên không bao giờ panic vì dữ liệu sai. Đây là điều quan trọng khi đọc dữ liệu từ bên ngoài, vì không có gì bảo đảm dữ liệu đúng UTF-8.

Ví dụ cuối cho thấy cùng một chữ `é` có hai biểu diễn: dạng một code point (NFC) và dạng chữ `e` cộng dấu kết hợp (NFD). Chúng hiển thị giống nhau nhưng khác byte, nên so sánh bằng `==` cho `false`.

> [!warning] rune chưa phải "ký tự người dùng thấy"
> Một chữ hiển thị có thể gồm nhiều rune (chữ có dấu kết hợp, emoji ghép với modifier, cờ quốc gia). Vì vậy `utf8.RuneCountInString` không đếm đúng số ký tự người dùng thấy trong mọi trường hợp. So sánh chuỗi tiếng Việt từ nhiều nguồn khác nhau cần chuẩn hoá về NFC bằng `golang.org/x/text/unicode/norm` trước khi so sánh.

## 8. Ghép chuỗi hiệu quả

Vì string bất biến, `s += w` tạo ra một chuỗi mới và copy cả nội dung cũ mỗi lần. Với n lần ghép, tổng số byte copy là O(n²). Trong vòng lặp lớn, đây là lỗi hiệu năng rõ ràng.

```go
package main

import (
	"fmt"
	"strings"
)

func main() {
	words := []string{"a", "b", "c"}

	// ❌ trong vòng lặp lớn: mỗi lần tạo chuỗi mới và copy nội dung cũ, O(n²)
	s := ""
	for _, w := range words {
		s += w
	}
	fmt.Println(s) // abc

	// ✅ strings.Builder: một backing buffer, ghi nối thêm, copy tối đa một lần ở String()
	var sb strings.Builder
	sb.Grow(len(words) * 4) // ước lượng trước để giảm cấp phát
	for i, w := range words {
		if i > 0 {
			sb.WriteByte(',')
		}
		fmt.Fprintf(&sb, "%q", w)
	}
	fmt.Println(sb.String()) // "a","b","c"

	fmt.Println(strings.Join(words, "-")) // a-b-c: đã tính trước kích thước, một lần cấp phát
}
```

`strings.Builder` giữ một slice byte và `WriteString` nối vào đó, nên chi phí là O(1) amortized cho mỗi lần ghi, giống `append`. `String()` trả về chuỗi nhìn vào buffer đó mà không copy, nhờ Builder dùng `unsafe` nội bộ, nên không được ghi tiếp sau khi lấy chuỗi ra.

`strings.Builder` không được copy sau khi đã ghi. Lý do là bản copy sẽ giữ pointer tới buffer cũ, và runtime panic khi phát hiện điều này. Vì vậy Builder thường là biến cục bộ hoặc field pointer, không truyền theo giá trị.

Với các phần tử đã biết sẵn, `strings.Join` là lựa chọn gọn nhất, vì nó tính tổng kích thước trước rồi cấp đúng một lần.

## 9. Các package xử lý chuỗi

| Package | Dùng cho |
|---|---|
| `strings` | Tìm, cắt, thay thế, tách, ghép trên `string` |
| `strconv` | Chuyển đổi số và bool ↔ chuỗi, có trả về lỗi |
| `unicode`, `unicode/utf8` | Phân loại rune (chữ, số, hoa thường), mã hoá và giải mã UTF-8 |
| `bytes` | Bản tương đương `strings` cho `[]byte` |
| `regexp` | Regex theo RE2: thời gian tuyến tính, không có backreference và lookaround |

```go
package main

import (
	"fmt"
	"regexp"
	"strings"
)

var emailRe = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]+$`) // biên dịch một lần lúc khởi tạo

func main() {
	fmt.Println(strings.Split("a,b,,c", ","), len(strings.Split("", ","))) // [a b  c] 1
	fmt.Println(strings.Fields("  go   is  fun "))                         // [go is fun]
	k, v, found := strings.Cut("key=a=b", "=")                              // cắt tại lần xuất hiện đầu
	fmt.Println(k, v, found)                                                // key a=b true
	fmt.Println(strings.TrimPrefix("v1.2", "v"), strings.TrimSpace(" x ")) // 1.2 x
	fmt.Println(strings.Contains("golang", "lang"), strings.Index("golang", "z")) // true -1
	fmt.Println(strings.ReplaceAll("a.b.c", ".", "/"), strings.Repeat("=", 3))    // a/b/c ===
	fmt.Println(strings.Trim("xxhixx", "x"), strings.ToUpper("go"))               // hi GO
	for part := range strings.SplitSeq("x|y", "|") { // từ Go 1.24: iterator, không cấp slice
		fmt.Print(part)
	}
	fmt.Println()                              // xy
	fmt.Println(emailRe.MatchString("a@b.co")) // true
}
```

Hai điểm đáng chú ý. Thứ nhất, `strings.Split("", ",")` trả về `[""]` có một phần tử, không phải slice rỗng. Đây là bẫy khi parse danh sách rỗng: cần kiểm tra chuỗi rỗng trước. Thứ hai, `regexp.MustCompile` panic nếu biên dịch thất bại, nên được gọi ở biến cấp package để lỗi xuất hiện lúc khởi động, không phải lúc xử lý request. Quy ước tiền tố `Must` báo hiệu hàm panic khi lỗi.

`regexp` dùng RE2, nên thời gian chạy tuyến tính theo độ dài input, và không có backreference hay lookaround. Đổi lại, không có nguy cơ ReDoS như regex backtracking của JavaScript. Nếu cần lookaround, phải dùng thư viện khác và chấp nhận rủi ro thời gian chạy.

## 10. Câu hỏi phỏng vấn

> [!question]- Vì sao thứ tự duyệt map ngẫu nhiên?
> Spec không đảm bảo thứ tự. Runtime chọn điểm bắt đầu ngẫu nhiên để code không vô tình phụ thuộc vào cài đặt bảng băm, vì cài đặt đó có thể thay đổi giữa các phiên bản.

> [!question]- Vì sao không lấy được `&m[k]`?
> Khi map giãn hoặc dời phần tử, địa chỉ cũ sẽ trỏ vào vùng nhớ không còn chứa phần tử đó. Compiler cấm để tránh pointer treo.

> [!question]- `len("Việt")` bằng bao nhiêu? Đếm ký tự thế nào?
> 6 byte. `utf8.RuneCountInString` cho 4 code point khi chuỗi ở dạng NFC. Đếm ký tự người dùng thấy cần thư viện xử lý grapheme cluster, vì một ký tự có thể gồm nhiều code point.

> [!question]- Chuyển `[]byte` ↔ `string` có tốn không?
> Thường là có, vì chuyển đổi copy dữ liệu (string bất biến, slice có thể sửa). Compiler bỏ copy trong vài trường hợp đã biết an toàn, như `m[string(b)]` khi tra cứu map, so sánh `string(b) == "x"`, và `for range []byte(s)`.

## Tham khảo

- [Blog: Go maps in action](https://go.dev/blog/maps)
- [Blog: Faster Go maps with Swiss Tables](https://go.dev/blog/swisstable)
- [Blog: Strings, bytes, runes and characters in Go](https://go.dev/blog/strings)
- [Package strings](https://pkg.go.dev/strings)

**Bài trước:** [Array và slice](05-arrays-slices.md) · **Bài tiếp:** [Struct, pointer và method](07-structs-pointers-methods.md)
