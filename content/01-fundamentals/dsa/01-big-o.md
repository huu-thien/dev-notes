---
title: "Big O: đánh giá độ phức tạp"
status: done
---

# Big O: đánh giá độ phức tạp

> [!summary] Tóm tắt
> - Big O mô tả số phép tính (hoặc bộ nhớ) **tăng theo hàm nào** khi `n` tăng, không phải số giây trên một máy cụ thể.
> - Khi đếm, giữ số hạng tăng nhanh nhất và bỏ hằng số: `3n² + 10n + 5` là `O(n²)`.
> - Đa số lời giải nhanh hơn đều đến từ việc **bỏ bớt một vòng lặp lồng** bằng cấu trúc dữ liệu phù hợp, thường là `Map` hoặc `Set`.

## 1. Vì sao cần một thước đo không phụ thuộc máy

Giả sử bạn viết hai hàm tìm xem một phần tử có trong danh sách hay không. Hàm A chạy 0,8 giây trên laptop với `n = 10.000`. Hàm B chạy 0,3 giây. Bạn kết luận B tốt hơn. Nhưng nếu đem chạy trên máy khác, hoặc với `n = 1.000.000`, thứ tự có thể đảo ngược. Thời gian thực phụ thuộc CPU, cache, JIT, garbage collector và cả trạng thái máy lúc đo; những thứ đó không nói được gì về thuật toán.

Big O bỏ qua tất cả những thứ đó và chỉ đếm **số phép tính cơ bản** như một hàm của kích thước input `n`. Nếu một thuật toán thực hiện khoảng `n²` phép so sánh, thì khi `n` gấp 10 lần, công việc tăng khoảng 100 lần, bất kể máy nào. Đây là lý do Big O là ngôn ngữ chung để so hai cách làm: nó cho biết cách làm nào **còn sống được khi dữ liệu lớn lên**.

Bảng dưới đây cho thấy độ dốc của từng bậc. Con số là số phép tính xấp xỉ.

| Big O | Tên | n = 1.000 | n = 1.000.000 | Ví dụ điển hình |
|---|---|---|---|---|
| `O(1)` | Constant | 1 | 1 | Đọc `arr[i]`, `map.get(k)` |
| `O(log n)` | Logarithmic | ~10 | ~20 | Binary search |
| `O(n)` | Linear | 1.000 | 10⁶ | Duyệt một mảng một lần |
| `O(n log n)` | Linearithmic | ~10⁴ | ~2 × 10⁷ | Sort tốt nhất theo so sánh |
| `O(n²)` | Quadratic | 10⁶ | 10¹² | Hai vòng lặp lồng nhau |
| `O(2ⁿ)` | Exponential | ~10³⁰¹ | không thể chạy | Duyệt mọi tập con |
| `O(n!)` | Factorial | không thể chạy | không thể chạy | Duyệt mọi hoán vị |

Một quy tắc ước lượng hữu ích: một CPU hiện đại thực hiện khoảng 10⁸ phép đơn giản mỗi giây trong vòng lặp nóng. Với `n = 10⁵`, lời giải `O(n)` xong trong vài phần nghìn giây, còn `O(n²)` cần 10¹⁰ phép, tức khoảng 100 giây. Đây là lý do một bài có giới hạn `n = 10⁵` gần như chắc chắn cần `O(n log n)` hoặc tốt hơn. Quy tắc này chỉ là ước lượng bậc độ lớn, không phải đo đạc.

## 2. Cách đếm: cộng khi nối tiếp, nhân khi lồng nhau

Quy tắc cốt lõi là: các đoạn code chạy **nối tiếp** thì cộng độ phức tạp, các vòng lặp **lồng nhau** thì nhân. Ví dụ dưới đây có ba đoạn, và mỗi đoạn được đếm riêng.

```ts
function example(a: number[], b: number[]) {
  for (const x of a) console.log(x);          // O(n)
  for (const y of b) console.log(y);          // O(m)   nối tiếp: cộng
  for (const x of a)
    for (const y of b) console.log(x, y);     // O(n·m) lồng nhau: nhân
}
// Tổng: O(n + m + n·m). Khi n, m đều lớn, số hạng n·m thống trị nên O(n·m).
```

Chỗ hay nhầm là dùng một ký hiệu `n` cho hai input khác nhau. Nếu `a` có `n` phần tử và `b` có `m` phần tử, thì `O(n·m)` không thể rút gọn thành `O(n²)` được, vì `m` có thể lớn hơn hoặc nhỏ hơn `n` rất nhiều. Đây là lỗi phổ biến khi đánh giá các hàm nhận hai mảng.

Đếm vòng lặp chia đôi cho ra `O(log n)`. Hãy trace biến `n` qua từng bước:

```ts
// Mỗi bước chia đôi → số bước là log₂(n)
let steps = 0;
for (let n = 1024; n > 1; n = Math.floor(n / 2)) steps++;
console.log(steps); // 10
```

Trạng thái đi qua các bước là `1024 → 512 → 256 → … → 2 → 1`. Có 10 lần chia đôi từ 1024 xuống 1, và `2¹⁰ = 1024`. Tổng quát, `n` giảm còn một nửa mỗi bước nên số bước là `log₂ n`. Đây là lý do binary search trên `n` phần tử chỉ cần khoảng `log₂ n` lần so sánh: sau mỗi lần so sánh, một nửa khoảng tìm kiếm bị loại bỏ.

## 3. Chi phí ẩn của các hàm có sẵn

Một lệnh trông ngắn không có nghĩa là chi phí thấp. `arr.includes(x)` là một vòng lặp bên trong, nên nó là `O(n)`. `arr.shift()` phải dời mọi phần tử còn lại lên một ô, nên là `O(n)`. Bảng dưới liệt kê những hàm hay gặp, kèm lý do.

| Thao tác | Độ phức tạp | Lý do |
|---|---|---|
| `push`, `pop` (cuối mảng) | `O(1)` amortized | Ghi vào ô kế tiếp; thỉnh thoảng phải cấp phát lại, xem mục 5 |
| `shift`, `unshift` | `O(n)` | Dời toàn bộ phần tử để lấp hoặc mở ô đầu |
| `includes`, `indexOf`, `find` | `O(n)` | Duyệt tuần tự đến khi gặp |
| `splice` ở giữa | `O(n)` | Dời phần tử phía sau |
| `slice`, spread `[...a]`, `concat` | `O(n)` | Sao chép mọi phần tử được lấy ra |
| `sort` | `O(n log n)` | Thuật toán so sánh tốt nhất; engine hiện đại dùng biến thể của merge sort (Timsort) |
| `Map` / `Set`: `get`, `has`, `set`, `add` | `O(1)` trung bình | Hash key để tìm bucket, xem chương hash map |

Với `shift`, cần ghi chú về V8 (engine của Node và Chrome). Đặc tả ECMAScript không yêu cầu `shift` phải `O(n)`, và V8 có tối ưu "left-trimming" làm cho `shift` trên nhiều mảng thực tế nhanh hơn dự kiến. Đây là chi tiết triển khai, không phải hợp đồng của ngôn ngữ, nên không nên dựa vào nó khi thiết kế. Trong các bài toán queue, cách an toàn là dùng pointer đầu, như ở chương stack/queue.

Đoạn code dưới đây cho thấy cùng một bài toán, giao hai mảng, đổi từ `O(n·m)` sang `O(n + m)` bằng cách thay vòng lặp `includes` bằng tra `Set`.

```ts
// ❌ O(n·m): includes nằm trong vòng lặp, mỗi x quét lại toàn bộ b
const slow = (a: number[], b: number[]) => a.filter((x) => b.includes(x));

// ✅ O(n + m): dựng Set một lần (O(m)), rồi mỗi x tra O(1)
const fast = (a: number[], b: number[]) => {
  const set = new Set(b);
  return a.filter((x) => set.has(x));
};
console.log(fast([4, 9, 5], [9, 4, 9, 8]).join()); // 4,9
```

Trace `fast([4, 9, 5], [9, 4, 9, 8])`: `Set` được dựng thành `{9, 4, 8}`, tức là 3 phần tử (chữ `9` thứ hai bị gộp). Sau đó `filter` xét `4` (có trong set, giữ), `9` (có, giữ), `5` (không, bỏ). Kết quả `[4, 9]`. Chi phí là `O(m)` để dựng set cộng `O(n)` để lọc, tổng `O(n + m)`. Bản `slow` làm đúng cùng kết quả nhưng với `n = m = 10⁵` thì phải làm khoảng 10¹⁰ phép so sánh.

## 4. Độ phức tạp bộ nhớ

Big O cho bộ nhớ chỉ tính phần **cấp phát thêm** trong quá trình chạy, không tính input. Điều hay bị bỏ sót là call stack của recursion: mỗi lời gọi đang chờ giữ một frame trên call stack, nên recursion sâu `n` tầng tốn `O(n)` bộ nhớ dù không có mảng nào được tạo.

| Cách làm | Thời gian | Bộ nhớ thêm |
|---|---|---|
| Đảo mảng tại chỗ bằng two pointers | `O(n)` | `O(1)` |
| `[...arr].reverse()` | `O(n)` | `O(n)` vì tạo bản sao |
| Recursion đếm xuống `n` tầng | `O(n)` | `O(n)` trên call stack |

Lấy ví dụ `sumTo(n) = n + sumTo(n-1)`, với `sumTo(3)`: trạng thái ban đầu có một frame `sumTo(3)`. Frame này gọi `sumTo(2)`, khi đó có ba frame đang tồn tại: `sumTo(3)` đang chờ, `sumTo(2)` đang chờ, và `sumTo(1)` đang chạy. Khi `sumTo(1)` trả về `1`, frame của nó bị pop, `sumTo(2)` nhận kết quả và tính `2 + 1 = 3`, rồi bị pop, và cuối cùng `sumTo(3)` trả về `6`. Tại đỉnh của chuỗi, có `n` frame cùng tồn tại. Đó là lý do recursion sâu có thể gây `RangeError: Maximum call stack size exceeded` trong JavaScript; giới hạn số frame phụ thuộc kích thước mỗi frame và cấu hình engine, không cố định, nên không nên dựa vào một con số cụ thể.

## 5. Best, average, worst và amortized

Khi không nói gì thêm, Big O được hiểu là **worst case**, tức trường hợp xấu nhất cho input kích thước `n`. Linear search có best case `O(1)` (phần tử đứng đầu), average `O(n/2)` nếu phần tử đều có khả năng xuất hiện, và worst case `O(n)`. Chỉ nêu best case là một kiểu nói dối có chọn lọc, vì input thực tế thường không đẹp như vậy.

Amortized là khái niệm khác: nó không phải là xác suất, mà là **chi phí trung bình trên một chuỗi thao tác** có đảm bảo. Mảng động có ví dụ điển hình. Giả sử dung lượng ban đầu là 4 ô và mảng đang đầy. Trạng thái trước khi push phần tử thứ 5: `[1, 2, 3, 4]`, dung lượng 4. Push `5` buộc engine cấp một vùng nhớ mới lớn hơn, chép 4 phần tử sang, rồi ghi `5`: trạng thái sau là `[1, 2, 3, 4, 5, _, _, _]`, dung lượng 8. Lần này tốn 4 lần chép. Các push tiếp theo đến `8` không cần cấp phát. Push thứ 9 lại chép 8 phần tử và lên dung lượng 16.

Nếu sau `n` push, tổng số lần chép là `1 + 2 + 4 + … < 2n`, thì trung bình mỗi push chép không quá 2 lần, tức `O(1)` amortized. Một push riêng lẻ có thể là `O(n)`, nhưng chúng không xảy ra thường xuyên. Chi tiết hệ số tăng dung lượng (V8 tăng khoảng 1,5 lần cộng hằng số, theo hiểu biết hiện tại và có thể thay đổi giữa các phiên bản) không ảnh hưởng đến kết luận, vì bất kỳ hệ số hình học lớn hơn 1 nào đều cho kết quả tương tự.

## 6. Edge case và trade-off của Big O

Big O bỏ qua hằng số, nên nó không trả lời được câu hỏi "với `n = 50` cái nào nhanh hơn". Với `n` nhỏ, một mảng `includes` có thể nhanh hơn `Set` vì không phải trả chi phí hash và cấp phát bảng hash, và dữ liệu nằm liền nhau trong bộ nhớ nên cache CPU hoạt động tốt hơn. Big O là công cụ để quyết định cách tiếp cận khi `n` lớn; nó không thay thế việc đo đạc khi `n` nhỏ.

Trade-off phổ biến nhất là đổi bộ nhớ lấy thời gian. `Set` trong ví dụ trên tốn thêm `O(m)` bộ nhớ để giảm thời gian từ `O(n·m)` xuống `O(n + m)`. Nếu `b` rất lớn và bộ nhớ bị giới hạn, cách đánh đổi này có thể không chấp nhận được. Ngược lại, khi input chỉ có vài phần tử, dựng `Set` không đáng công.

Edge case cần kiểm tra trước khi viết code: mảng rỗng, mảng một phần tử, mảng toàn phần tử giống nhau, số âm, và giá trị trùng lặp. Với mảng đã sắp xếp, một số bài có thể dùng binary search hoặc two pointers thay vì sort lại, và điều kiện đó cần được xác nhận trong đề bài.

## 7. Quy trình giải một bài

Quy trình thực hành bắt đầu bằng việc làm rõ input: kích thước `n` tối đa là bao nhiêu, có số âm không, có trùng không, mảng đã sắp xếp chưa. Từ giới hạn `n` có thể suy ra ngân sách: nếu `n = 10⁵`, ngân sách khoảng `O(n log n)`; nếu `n = 10³`, `O(n²)` vẫn chấp nhận được.

Sau đó viết một lời giải thô trước, dù nó là `O(n²)` hay `O(n³)`, để có mốc so sánh. Tiếp theo tìm phần việc bị lặp trong lời giải thô: mỗi lần duyệt có đang tìm lại thứ đã biết không? Nếu có, đó là chỗ để dùng `Map`, two pointers, sliding window hoặc sort trước. Cuối cùng code và chạy tay một ví dụ có trạng thái trung gian ghi ra, vì nhiều lỗi chỉ lộ ra khi theo dõi biến qua từng bước.

| Dấu hiệu trong đề | Nghĩ tới |
|---|---|
| Mảng đã sắp xếp | Binary search, two pointers |
| Đoạn liên tiếp dài nhất hoặc ngắn nhất | Sliding window |
| Tổng đoạn `[l, r]` được hỏi nhiều lần | Mảng prefix sum |
| Đếm, tìm trùng, tìm cặp | `Map` / `Set` |
| Ngoặc lồng nhau, "phần tử lớn hơn kế tiếp" | Stack |
| Bài toán chia thành bài con giống nhau | Recursion, dynamic programming |

Các bảng và quy tắc trên chỉ là điểm xuất phát. Mỗi bài cụ thể vẫn phải được kiểm chứng bằng cách trace với input có thật.
