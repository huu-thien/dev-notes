---
title: "Go: map, string, rune và byte"
status: done
---

# Go: map, string, rune và byte

> [!summary] Tóm tắt 30 giây
> - `map` là hash table: key phải **comparable**, thứ tự duyệt **ngẫu nhiên**, **không an toàn** cho ghi đồng thời.
> - Đọc key không tồn tại trả zero value; dùng `v, ok := m[k]` để phân biệt. Ghi vào nil map thì panic.
> - `string` là **chuỗi byte bất biến**. `len` và `s[i]` tính theo **byte**.
> - `rune` là một Unicode code point; `range` trên string giải mã theo rune.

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
	fmt.Println(v, ok) // 0 false

	m["kiwi"]++        // key chưa có: bắt đầu từ 0
	delete(m, "apple") // xoá key không tồn tại cũng không sao
	fmt.Println(len(m), m) // 2 map[banana:5 kiwi:1]

	alias := m
	alias["banana"] = 0
	fmt.Println(m["banana"]) // 0

	clear(m)                   // xoá hết (1.21+)
	fmt.Println(len(alias))    // 0

	var nilMap map[string]int
	fmt.Println(nilMap["x"], len(nilMap)) // 0 0
	defer func() {
		fmt.Println("recover:", recover()) // recover: assignment to entry in nil map
	}()
	nilMap["x"] = 1
}
```

Tạo map: literal, `make(map[K]V)`, hoặc `make(map[K]V, hint)` để cấp sẵn chỗ. `fmt.Println` in map theo key đã sắp xếp (chỉ riêng việc in).

### Mẫu hay dùng

```go
package main

import (
	"fmt"
	"slices"
)

func main() {
	// Đếm
	count := map[rune]int{}
	for _, r := range "banana" {
		count[r]++
	}
	fmt.Println(count['a'], count['n']) // 3 2

	// Nhóm: append vào nil slice được nên không cần khởi tạo
	groups := map[int][]string{}
	for _, w := range []string{"go", "js", "c#", "rust"} {
		groups[len(w)] = append(groups[len(w)], w)
	}
	fmt.Println(groups) // map[2:[go js c#] 4:[rust]]

	// Set: struct{} chiếm 0 byte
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
	slices.Sort(keys)
	fmt.Println(keys) // [a b]
}
```

Với iterator (1.23+): `slices.Sorted(maps.Keys(m))`.

## 2. Kiểu key và value

Key phải dùng được `==`: số, chuỗi, bool, pointer, channel, interface, array và struct chỉ gồm các kiểu đó. **Không** dùng slice, map, func. Struct làm key ghép rất tiện:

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

> [!warning]
> - Key kiểu `any` chứa slice sẽ **panic lúc chạy**.
> - Value là struct thì không sửa trực tiếp được: `m[k].field = 1` là lỗi biên dịch, vì phần tử map không addressable (map có thể dời chỗ khi lớn lên). Lấy ra, sửa, gán lại; hoặc dùng `map[K]*T`.

## 3. Thứ tự duyệt

Thứ tự `range` trên map **không được đặc tả** và runtime cố ý xáo trộn để không ai lỡ phụ thuộc vào nó. Khác `Object`/`Map` của JavaScript (giữ thứ tự chèn). Cần thứ tự thì lấy key ra rồi sort.

Trong lúc duyệt: xoá key là an toàn; key **mới thêm** có thể xuất hiện hoặc không.

## 4. Đồng thời

Map không an toàn khi có ghi đồng thời. Runtime phát hiện được sẽ dừng cả chương trình bằng `fatal error: concurrent map writes`, **`recover` không cứu được**.

```go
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

Nhiều goroutine **chỉ đọc** thì không cần lock. `sync.Map` dành cho hai trường hợp đặc thù: key ghi một lần đọc nhiều lần, hoặc các goroutine làm việc trên tập key rời nhau.

## 5. Bên trong map

Từ Go 1.24, map được cài bằng **Swiss Table**: các slot chia thành nhóm 8, mỗi nhóm có một control word lưu 7 bit của hash cho từng slot, cho phép so khớp cả nhóm cùng lúc rồi mới so key. Bảng lớn được chia thành nhiều bảng con để việc giãn nở diễn ra từng phần. (Trước 1.24 là bucket 8 phần tử với overflow bucket.)

Hệ quả thực tế:

- Đọc, ghi, xoá trung bình **O(1)**.
- Map **không tự co lại** sau khi xoá nhiều phần tử. Muốn trả bộ nhớ thì tạo map mới và chép sang.
- Cấp `hint` khi biết trước kích thước để tránh giãn nhiều lần.

## 6. String là gì

`string` là header `(ptr, len)` trỏ tới vùng byte **chỉ đọc**. Gán và truyền string rất rẻ. Cắt `s[i:j]` không copy (nên cũng có thể giữ cả chuỗi lớn: dùng `strings.Clone`).

```go
package main

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

func main() {
	s := "Việt"
	fmt.Println(len(s))                    // 6
	fmt.Println(utf8.RuneCountInString(s)) // 4
	fmt.Println(s[0], string(s[0]))        // 86 V
	fmt.Println(s[:2])                     // Vi
	// s[0] = 'v'  // compile error: string bất biến

	b := []byte(s) // copy
	b[0] = 'v'
	fmt.Println(string(b), s) // việt Việt

	raw := `C:\path\n không xử lý escape`
	fmt.Println(raw) // C:\path\n không xử lý escape
	fmt.Println("a" < "b", "Go" == "go", strings.EqualFold("Go", "go")) // true false true
}
```

So với JavaScript và C#: ở đó `length` đếm đơn vị UTF-16; Go đếm byte UTF-8.

## 7. byte, rune và UTF-8

| Kiểu | Là | Literal |
|---|---|---|
| `byte` | `uint8` | `'a'` (khi ngữ cảnh yêu cầu byte) |
| `rune` | `int32`, một code point | `'ệ'`, `'\u1EC7'` |

UTF-8 dùng 1–4 byte mỗi code point: ASCII 1 byte, `ê` 2 byte, `ệ` 3 byte, emoji 4 byte.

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

	r := []rune("Việt")
	slices.Reverse(r)
	fmt.Println(string(r), len(r)) // tệiV 4

	fmt.Println(string(unicode.ToUpper('ệ'))) // Ệ

	bad := "a\xffb"
	fmt.Println(utf8.ValidString(bad)) // false
	for _, c := range bad {
		fmt.Print(c, " ")
	}
	fmt.Println() // 97 65533 98

	// Cùng hiển thị "é" nhưng khác dãy code point
	nfc, nfd := "\u00e9", "e\u0301"
	fmt.Println(nfc == nfd, len(nfc), len(nfd)) // false 2 3
}
```

> [!warning] rune chưa phải "ký tự người dùng thấy"
> Chữ có dấu tổ hợp hoặc emoji ghép gồm nhiều rune. So sánh tiếng Việt từ nhiều nguồn cần chuẩn hoá NFC bằng `golang.org/x/text/unicode/norm`.

## 8. Ghép chuỗi hiệu quả

```go
package main

import (
	"fmt"
	"strings"
)

func main() {
	words := []string{"a", "b", "c"}

	// ❌ trong vòng lặp lớn: mỗi lần tạo chuỗi mới, O(n²)
	s := ""
	for _, w := range words {
		s += w
	}
	fmt.Println(s) // abc

	// ✅ strings.Builder
	var sb strings.Builder
	sb.Grow(len(words))
	for i, w := range words {
		if i > 0 {
			sb.WriteByte(',')
		}
		fmt.Fprintf(&sb, "%q", w)
	}
	fmt.Println(sb.String()) // "a","b","c"

	fmt.Println(strings.Join(words, "-")) // a-b-c
}
```

`strings.Builder` không được copy sau khi đã ghi (sẽ panic).

## 9. Các package xử lý chuỗi

| Package | Dùng cho |
|---|---|
| `strings` | Tìm, cắt, thay thế, tách, ghép |
| `strconv` | Chuyển đổi số ↔ chuỗi |
| `unicode`, `unicode/utf8` | Phân loại rune, mã hoá UTF-8 |
| `bytes` | Bản tương đương `strings` cho `[]byte` |
| `regexp` | Regex RE2: thời gian tuyến tính, không có backreference/lookaround |

```go
package main

import (
	"fmt"
	"regexp"
	"strings"
)

var emailRe = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]+$`) // biên dịch một lần

func main() {
	fmt.Println(strings.Split("a,b,,c", ","), len(strings.Split("", ","))) // [a b  c] 1
	fmt.Println(strings.Fields("  go   is  fun "))                       // [go is fun]
	k, v, found := strings.Cut("key=a=b", "=")
	fmt.Println(k, v, found)                                        // key a=b true
	fmt.Println(strings.TrimPrefix("v1.2", "v"), strings.TrimSpace(" x ")) // 1.2 x
	fmt.Println(strings.Contains("golang", "lang"), strings.Index("golang", "z")) // true -1
	fmt.Println(strings.ReplaceAll("a.b.c", ".", "/"), strings.Repeat("=", 3))    // a/b/c ===
	fmt.Println(strings.Trim("xxhixx", "x"), strings.ToUpper("go"))               // hi GO
	for part := range strings.SplitSeq("x|y", "|") { // 1.24+, không cấp slice
		fmt.Print(part)
	}
	fmt.Println()                              // xy
	fmt.Println(emailRe.MatchString("a@b.co")) // true
}
```

## 10. Câu hỏi phỏng vấn

> [!question]- Vì sao thứ tự duyệt map ngẫu nhiên?
> Spec không đảm bảo thứ tự; runtime chủ động chọn điểm bắt đầu ngẫu nhiên để code không vô tình phụ thuộc vào cài đặt.

> [!question]- Vì sao không lấy được `&m[k]`?
> Khi map giãn, phần tử bị dời, con trỏ sẽ trỏ sai chỗ. Compiler cấm.

> [!question]- `len("Việt")` bằng bao nhiêu? Đếm ký tự thế nào?
> 6 byte. `utf8.RuneCountInString` cho 4 code point (ở dạng NFC).

> [!question]- Chuyển `[]byte` ↔ `string` có tốn không?
> Thường là copy (vì string bất biến). Compiler tối ưu bỏ copy trong vài trường hợp, ví dụ `m[string(b)]`, so sánh `string(b) == "x"`, `for range []byte(s)`.

## Tham khảo

- [Blog: Go maps in action](https://go.dev/blog/maps)
- [Blog: Faster Go maps with Swiss Tables](https://go.dev/blog/swisstable)
- [Blog: Strings, bytes, runes and characters in Go](https://go.dev/blog/strings)
- [Package strings](https://pkg.go.dev/strings)

**Bài trước:** [Array và slice](05-arrays-slices.md) · **Bài tiếp:** [Struct, pointer và method](07-structs-pointers-methods.md)
