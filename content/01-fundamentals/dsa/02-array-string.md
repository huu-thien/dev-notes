---
title: "Mảng và chuỗi: hai pointer, cửa sổ trượt, cộng dồn, hash map"
status: done
---

# Mảng và chuỗi: hai pointer, cửa sổ trượt, cộng dồn, hash map

> [!summary] Chọn kỹ thuật nào
> - **Two pointers**: input đã sắp xếp, cần so đối xứng, hoặc merge hai dãy. Mỗi pointer chỉ đi một chiều nên tổng công việc là `O(n)`.
> - **Sliding window**: cần đoạn **liên tiếp** thoả điều kiện, và điều kiện phải có tính monotonic khi mở rộng hoặc thu hẹp.
> - **Prefix sum**: input không đổi, có nhiều truy vấn tổng đoạn. Đổi `O(n)` preprocessing lấy `O(1)` mỗi truy vấn.
> - **Hash map / Set**: cần tra cứu theo giá trị, đếm, hoặc kiểm tra trùng. Đổi bộ nhớ lấy thời gian tra `O(1)` trung bình.

## 1. Mảng nằm trong bộ nhớ như thế nào

Mảng ở ngôn ngữ cấp thấp (C, Rust, Go) là một khối bộ nhớ liên tục: phần tử `i` nằm tại địa chỉ `base + i × kích_thước_phần_tử`. Vì vậy, để đọc `arr[i]`, CPU chỉ cần một phép nhân, một phép cộng và một lần đọc, bất kể `i` là 0 hay một tỷ. Đó là lý do truy cập theo chỉ số là `O(1)`. Mảng còn có một lợi ích phần cứng: các phần tử nằm sát nhau nên khi đọc một phần tử, cache line (thường 64 byte) kéo theo các phần tử kế bên, và các lần đọc tuần tự gần như không bị chờ bộ nhớ.

```text
Địa chỉ:   1000  1008  1016  1024  1032
Mảng:      [ 7 ] [ 2 ] [ 9 ] [ 4 ] [ 1 ]     index 0..4, mỗi số 8 byte
arr[3]  →  1000 + 3 × 8 = 1024  → đọc 4, một bước
```

JavaScript không có mảng thuần như vậy. `Array` là một object, và engine (V8) có thể lưu nó dưới dạng mảng liền nhau các số hoặc mảng các tham chiếu, tuỳ nội dung. Đây là chi tiết triển khai, và trong code thông thường ta không cần biết; điều cần nhớ là truy cập theo chỉ số vẫn là `O(1)` về mặt hành vi, và việc merge nhiều kiểu dữ liệu trong một mảng có thể làm engine chọn cách lưu chậm hơn.

Chèn vào giữa mảng là `O(n)` vì bộ nhớ liền nhau không có chỗ trống. Để chèn `x` vào vị trí `i`, các phần tử từ `i` đến cuối phải dời sang phải một ô, và ô `i` mới ghi `x`. Ví dụ chèn `9` vào vị trí 2 của `[7, 2, 4, 1]`: trạng thái trước là `[7, 2, 4, 1]`; dời `1` sang ô 4, dời `4` sang ô 3, ghi `9` vào ô 2, trạng thái sau là `[7, 2, 9, 4, 1]`. Số lần dời tỷ lệ với số phần tử phía sau, và trong trường hợp xấu nhất (chèn đầu) là `n`.

## 2. String immutable trong JavaScript và TypeScript

Chuỗi trong JavaScript là giá trị immutable. Một khi đã tạo, nội dung không đổi được. Lệnh `s[0] = 'X'` không sửa `s`: trong chế độ strict (mặc định của module ES và TypeScript khi build), nó ném `TypeError`; ở chế độ sloppy nó bị bỏ qua lặng lẽ. Cách sửa đúng là tạo chuỗi mới, và việc này khiến nhiều thuật toán thao tác chuỗi trở nên tốn bộ nhớ hơn mong đợi.

Hệ quả thứ nhất: để đảo chuỗi tại chỗ, ta phải chuyển sang mảng ký tự, đổi, rồi nối lại. Đó là lý do hàm `reverse` dưới đây có bộ nhớ `O(n)` dù thuật toán chỉ cần swap hai đầu. Hệ quả thứ hai: `s.slice(1)` và `s.substring(1)` đều tạo chuỗi mới, nên viết một vòng lặp bóc từng ký tự bằng `slice` là `O(n²)` về tổng số ký tự được sao chép. Hệ quả thứ ba là so sánh và hash chuỗi cần đọc toàn bộ nội dung, nên các bài toán tìm kiếm trên chuỗi dài nên dùng chỉ số thay vì tạo chuỗi con.

V8 có tối ưu nối chuỗi bằng cấu trúc "rope" (cons-string), làm `s += x` trong vòng lặp thường nhanh hơn dự kiến. Đây là chi tiết triển khai và không thuộc đặc tả; khi cần đảm bảo hiệu năng, ghi các phần tử vào mảng rồi `join` một lần là cách an toàn hơn.

Một chi tiết quan trọng khác là đơn vị của chuỗi. `s.length` và `s[i]` làm việc với UTF-16 code unit, không phải ký tự người đọc thấy. Emoji như `😀` chiếm hai code unit, còn `[...s]` tách theo code point và tách đúng emoji đơn, nhưng vẫn chưa đúng với grapheme cluster: chữ `e` cộng dấu sắc kết hợp (U+0065 U+0301) là hai code point và hiển thị là một chữ `é`. Để xử lý theo grapheme, dùng `Intl.Segmenter` (có từ ES2022 trong các runtime hiện đại).

## 3. Two pointers

Kỹ thuật two pointers dùng hai chỉ số cùng đi qua mảng, và điều làm nó nhanh là **mỗi pointer chỉ đi một chiều và không quay lại**. Nếu mỗi bước của vòng lặp ít nhất một pointer tiến lên, vòng lặp có tối đa `n` bước, cộng với số lần dịch của pointer kia, tổng vẫn là `O(n)`. Kỹ thuật này chỉ đúng khi quyết định "tiến pointer nào" có cơ sở logic: thường là tính sắp xếp của mảng, hoặc tính đối xứng của bài toán.

Có ba biến thể, và cơ chế khác nhau. Biến thể đầu là two pointers tiến từ hai đầu vào giữa, dùng cho bài đối xứng hoặc bài có mảng đã sắp xếp. Biến thể thứ hai là two pointers trên hai dãy khác nhau, dùng cho merge hai dãy đã sắp xếp. Biến thể thứ ba là một pointer đọc và một pointer ghi, dùng cho biến đổi tại chỗ.

### 3.1 Hai đầu tiến vào giữa

#### Đảo chuỗi

**Đề bài:** Cho chuỗi `s`, trả về chuỗi theo thứ tự ngược lại.

**Cơ chế:** Pointer `l` bắt đầu ở đầu mảng ký tự, `r` ở cuối. Mỗi bước swap `a[l]` và `a[r]`, rồi `l` tiến và `r` lùi. Two pointers gặp nhau khi đã swap mọi cặp đối xứng. Trạng thái trước với `a = ['a','b','c','d']`, `l = 0`, `r = 3`: sau bước 1 là `['d','b','c','a']`, `l = 1`, `r = 2`; sau bước 2 là `['d','c','b','a']`, `l = 2`, `r = 1`, và vòng lặp dừng vì `l < r` không còn đúng.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(n)` cho mảng ký tự tạm.

```ts
// Đảo chuỗi: O(n) thời gian, O(n) bộ nhớ vì string immutable
function reverse(s: string): string {
  const a = [...s];                       // tách theo code point, đúng với emoji đơn
  for (let l = 0, r = a.length - 1; l < r; l++, r--) [a[l], a[r]] = [a[r], a[l]];
  return a.join('');
}
console.log(reverse('abcdef')); // fedcba
console.log(reverse('a😀b'));   // b😀a
```

Điều kiện `l < r` (không phải `l <= r`) đảm bảo phần tử ở giữa khi độ dài lẻ không tự swap với chính nó, mặc dù đổi với chính nó cũng vô hại. Edge case: chuỗi rỗng và chuỗi một ký tự đều trả về ngay vì vòng lặp không chạy. Bài này không xử lý được chữ có dấu kết hợp, vì `[...s]` tách theo code point; đảo ngược sẽ tách rời dấu khỏi chữ gốc.

#### Chuỗi đối xứng (palindrome)

**Đề bài:** Chuỗi đọc xuôi và đọc ngược có giống nhau không, khi bỏ qua hoa thường, dấu câu và khoảng trắng.

**Cơ chế:** Chuẩn hoá trước: đổi thành chữ thường và bỏ mọi ký tự không phải `a-z`, `0-9`. Sau đó so cặp `t[l]` và `t[r]`; chỉ cần một cặp khác nhau là kết luận ngay. Nếu mọi cặp đều khớp, mọi ký tự đối xứng nhau qua tâm.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(n)` cho chuỗi đã chuẩn hoá. Bước chuẩn hoá đã là `O(n)`, nên không thể làm tốt hơn bậc này khi phải đọc toàn bộ input.

```ts
// Palindrome, bỏ qua ký tự không phải chữ/số ASCII
function isPalindrome(s: string): boolean {
  const t = s.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (let l = 0, r = t.length - 1; l < r; l++, r--) if (t[l] !== t[r]) return false;
  return true;
}
console.log(isPalindrome('A man, a plan, a canal: Panama')); // true
console.log(isPalindrome('race a car')); // false
```

Trace `'race a car'`: chuẩn hoá thành `raceacar`, độ dài 8. Cặp `(0,7)` là `r` và `r`, khớp. Cặp `(1,6)` là `a` và `a`, khớp. Cặp `(2,5)` là `c` và `c`, khớp. Cặp `(3,4)` là `e` và `a`, lệch, trả về `false`. Edge case quan trọng: regex `[^a-z0-9]` xoá cả chữ có dấu tiếng Việt như `Đ` hay `ế`, nên `'Bế ế'` sẽ bị coi là chuỗi rỗng; với tiếng Việt cần đổi sang `\p{L}\p{N}` với cờ `u` và xử lý theo grapheme.

#### Cặp số có tổng bằng target (mảng đã sắp xếp)

**Đề bài:** Tìm hai vị trí có tổng bằng `target`, không có thì trả `null`.

**Cơ chế:** Vì mảng tăng dần, với `l` và `r` cố định, `a[l] + a[r]` là một hàm monotonic theo từng pointer. Nếu tổng nhỏ hơn `target`, tăng `l` là cách duy nhất làm tổng lớn lên, vì tăng `r` còn lớn hơn nữa và giảm `r` chỉ có thể làm tổng nhỏ đi. Vì vậy phần tử `a[l]` ở vị trí hiện tại không thể nằm trong cặp nào hợp lệ, và có thể bỏ. Ngược lại khi tổng lớn hơn `target`, `a[r]` bị loại. Mỗi bước loại được một phần tử, nên không có cặp nào bị bỏ sót.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`. Cách hai vòng lặp lồng nhau là `O(n²)`.

```ts
// Cặp có tổng bằng target trong mảng ĐÃ sắp xếp: O(n), O(1) bộ nhớ
function pairSum(a: number[], target: number): [number, number] | null {
  let l = 0, r = a.length - 1;
  while (l < r) {
    const sum = a[l] + a[r];
    if (sum === target) return [l, r];
    if (sum < target) l++;
    else r--;
  }
  return null;
}
console.log(JSON.stringify(pairSum([1, 2, 4, 6, 8, 9, 14, 15], 13))); // [2,5]
console.log(pairSum([1, 2, 3], 100)); // null
```

Trace với `[1, 2, 4, 6, 8, 9, 14, 15]`, `target = 13`: `(l, r) = (0, 7)`, tổng `16` lớn, `r → 6`; `(0, 6)` tổng `15`, `r → 5`; `(0, 5)` tổng `10` nhỏ, `l → 1`; `(1, 5)` tổng `11`, `l → 2`; `(2, 5)` tổng `13`, trả `[2, 5]`. Năm bước, không cần xét 28 cặp của vòng lặp lồng.

Bài này giả định mảng đã sắp xếp và có thể có số âm. Nếu mảng không sắp xếp, pointer không còn biết bỏ phần tử nào an toàn, và phải dùng hash map (xem mục 6). Nếu cần trả về tất cả cặp thay vì một cặp, khi tìm được cặp phải dịch cả two pointers và xử lý phần tử trùng.

#### Bình phương mảng đã sắp xếp

**Đề bài:** Mảng tăng dần có số âm; trả về bình phương của chúng, vẫn tăng dần.

**Cơ chế:** Bình phương làm các số âm có trị tuyệt đối lớn nhất nằm **ở hai đầu** mảng, vì mảng đã tăng dần nên số âm lớn nhất về trị tuyệt đối ở đầu trái, số dương lớn nhất ở đầu phải. Do đó bình phương lớn nhất luôn ở một trong hai đầu. Ta điền kết quả từ cuối về đầu: chọn đầu có trị tuyệt đối lớn hơn, ghi bình phương của nó vào vị trí lớn nhất còn trống, rồi dịch pointer của đầu đó.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(n)` cho mảng kết quả. Cách bình phương rồi sort là `O(n log n)`.

```ts
// Bình phương mảng đã sắp xếp (có số âm): O(n), không cần sort lại
function sortedSquares(a: number[]): number[] {
  const out = new Array<number>(a.length);
  let l = 0, r = a.length - 1;
  for (let i = a.length - 1; i >= 0; i--) {
    if (Math.abs(a[l]) > Math.abs(a[r])) { out[i] = a[l] ** 2; l++; }
    else { out[i] = a[r] ** 2; r--; }
  }
  return out;
}
console.log(sortedSquares([-4, -1, 0, 3, 10]).join()); // 0,1,9,16,100
```

Trace với `[-4, -1, 0, 3, 10]`: `i = 4`, so `|-4|` với `|10|`, lấy `10`, `out[4] = 100`, `r = 3`. `i = 3`, so `|-4|` với `|3|`, lấy `-4`, `out[3] = 16`, `l = 1`. `i = 2`, so `|-1|` với `|3|`, lấy `3`, `out[2] = 9`, `r = 2`. `i = 1`, so `|-1|` với `|0|`, lấy `-1`, `out[1] = 1`, `l = 2`. `i = 0`, `l = r = 2`, `|0| > |0|` sai, lấy `a[r] = 0`, `out[0] = 0`. Kết quả `[0, 1, 9, 16, 100]`. Edge case: khi `l` và `r` cùng trỏ vào một phần tử ở bước cuối, cả hai nhánh đều đúng vì bình phương bằng nhau.

### 3.2 Two pointers trên hai dãy

#### Merge hai mảng đã sắp xếp

**Đề bài:** Ghép hai mảng tăng dần thành một mảng tăng dần.

**Cơ chế:** Two pointers `i`, `j` đứng ở đầu mỗi mảng. Luôn lấy phần tử nhỏ hơn trong hai phần tử đang đứng đầu, vì nó không thể có đối tác nhỏ hơn đứng sau trong dãy còn lại. Khi một mảng hết, phần còn lại của mảng kia đã tăng dần và có thể nối nguyên khối. Đây là bước `merge` của merge sort, và tính ổn định (stable) được giữ nếu khi bằng nhau ta ưu tiên mảng thứ nhất, vì code dùng `<=`.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n + m)`.

```ts
// Merge hai mảng đã sắp xếp: O(n + m), ổn định (stable) vì ưu tiên a khi bằng nhau
function mergeSorted(a: number[], b: number[]): number[] {
  const out: number[] = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) out.push(a[i] <= b[j] ? a[i++] : b[j++]);
  return out.concat(a.slice(i), b.slice(j));
}
console.log(mergeSorted([1, 3, 5, 8, 12], [2, 4, 6, 8]).join()); // 1,2,3,4,5,6,8,8,12
```

Trace bước cuối: `a = [8, 12]` đứng ở `i = 3`, `b = [8]` đứng ở `j = 3`. So `8 <= 8` đúng, lấy `a[3]`, `i = 4`. So `12` với `8`, lấy `b[3]`, `j = 4`. Hết `b`, phần còn lại của `a` là `[12]` được nối vào. Lưu ý `out.concat(a.slice(i), b.slice(j))` tạo thêm hai mảng tạm; với dữ liệu lớn có thể viết hai vòng lặp `push` để tránh cấp phát thừa.

#### Merge tại chỗ vào mảng thứ nhất

**Đề bài:** `nums1` có `m` phần tử thật và `n` ô trống ở cuối; merge `nums2` vào mà không tạo mảng mới.

**Cơ chế:** Nếu điền từ đầu, ta sẽ ghi đè phần tử của `nums1` chưa được đọc. Điền từ cuối, ô được ghi luôn là ô trống hoặc ô đã được xử lý, vì tổng số ô ghi đúng bằng số phần tử đã đọc cộng số phần tử còn lại, và vị trí ghi `k` luôn ≥ vị trí đọc `i`. Ba pointer: `i` đọc `nums1` từ `m - 1` xuống, `j` đọc `nums2` từ `n - 1` xuống, `k` ghi từ `m + n - 1` xuống.

**Độ phức tạp:** Thời gian `O(n + m)`, bộ nhớ `O(1)`.

```ts
// Merge tại chỗ vào nums1 (LeetCode 88): điền từ CUỐI để không đè dữ liệu chưa đọc
function mergeInPlace(nums1: number[], m: number, nums2: number[], n: number): void {
  for (let i = m - 1, j = n - 1, k = m + n - 1; j >= 0; k--) {
    nums1[k] = i >= 0 && nums1[i] > nums2[j] ? nums1[i--] : nums2[j--];
  }
}
const nums1 = [1, 2, 3, 0, 0, 0];
mergeInPlace(nums1, 3, [2, 5, 6], 3);
console.log(nums1.join()); // 1,2,2,3,5,6
```

Trace: trạng thái trước `i = 2, j = 2, k = 5`. So `nums1[2] = 3` với `nums2[2] = 6`: lấy `6` vào `k = 5`, `j = 1`. Tiếp, `3` với `5`: lấy `5` vào `k = 4`, `j = 0`. Tiếp, `3` với `2`: lấy `3` vào `k = 3`, `i = 1`. Cuối cùng `nums1[1] = 2` với `nums2[0] = 2`, điều kiện `>` sai nên lấy `nums2[0]` vào `k = 2`, `j = -1`. Vòng lặp dừng vì `j < 0`, và `nums1[0..1]` đã đúng sẵn. Lưu ý: khi `j` hết, phần còn lại của `nums1` không cần chép vì chúng đã nằm đúng chỗ. Điều kiện `>` (không phải `>=`) đảm bảo phần tử của `nums2` được lấy trước khi bằng nhau, nên thứ tự tương đối vẫn đúng với bài.

#### Kiểm tra dãy con

**Đề bài:** `sub` có xuất hiện trong `s` theo đúng thứ tự không, không cần liền nhau.

**Cơ chế:** Duyệt `s` một lần, pointer `i` trên `sub` chỉ tăng khi gặp đúng ký tự đang cần. Tham lam như vậy là đúng: gặp ký tự cần ngay khi có thể thì để lại nhiều không gian nhất cho các ký tự sau.

**Độ phức tạp:** Thời gian `O(|s|)`, bộ nhớ `O(1)`.

```ts
// Chuỗi con (subsequence): giữ thứ tự, không cần liên tiếp
function isSubsequence(sub: string, s: string): boolean {
  let i = 0;
  for (let j = 0; i < sub.length && j < s.length; j++) if (sub[i] === s[j]) i++;
  return i === sub.length;
}
console.log(isSubsequence('ace', 'abcde'), isSubsequence('aec', 'abcde')); // true false
```

Trace `'aec'` trong `'abcde'`: `a` khớp ở `j = 0`, `i = 1`; `e` không khớp với `b, c, d`, đến `j = 4` mới khớp, `i = 2`; `c` đã qua mất, hết `s`, `i = 2 ≠ 3`, trả `false`.

### 3.3 Read pointer và write pointer

Kỹ thuật này dùng để biến đổi mảng tại chỗ. Pointer đọc `r` duyệt mọi phần tử, còn pointer ghi `w` chỉ vị trí cuối của phần đã được giữ lại. Mỗi phần tử được giữ sẽ được ghi xuống `w`. Vì `w ≤ r` luôn đúng, không bao giờ ghi đè phần tử chưa đọc.

#### Bỏ phần tử trùng

**Đề bài:** Mảng đã sắp xếp; dồn các giá trị khác nhau lên đầu và trả về số lượng.

**Cơ chế:** `w` là chỉ số của giá trị khác biệt cuối cùng đã giữ. Vì mảng đã sắp xếp, các giá trị bằng nhau nằm liền nhau, nên chỉ cần so `a[r]` với `a[w]`: khác thì tăng `w` và ghi.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`.

```ts
// Bỏ trùng trong mảng đã sắp xếp, tại chỗ
function removeDuplicates(a: number[]): number {
  if (a.length === 0) return 0;
  let w = 0;
  for (let r = 1; r < a.length; r++) if (a[r] !== a[w]) a[++w] = a[r];
  return w + 1;
}
console.log(removeDuplicates([1, 1, 2, 2, 3])); // 3
```

Trace `[1, 1, 2, 2, 3]`: `w = 0`. `r = 1`: `1 = 1`, không làm gì. `r = 2`: `2 ≠ 1`, `w = 1`, `a[1] = 2`, mảng `[1, 2, 2, 2, 3]`. `r = 3`: `2 = 2`. `r = 4`: `3 ≠ 2`, `w = 2`, `a[2] = 3`, mảng `[1, 2, 3, 2, 3]`. Kết quả `w + 1 = 3`; hai ô cuối là rác và không được đọc.

Nếu mảng không sắp xếp, cách này sai: `[1, 2, 1]` sẽ giữ cả ba. Trường hợp đó cần `Set` để nhớ giá trị đã thấy, với bộ nhớ `O(k)`.

#### Xoá phần tử theo giá trị

**Đề bài:** Loại mọi phần tử bằng `val` ngay trong mảng, trả về độ dài còn lại.

**Cơ chế:** Giống bài trên, `w` là vị trí ghi tiếp theo. Mỗi phần tử không bằng `val` được chép xuống `w`. Các phần tử ở đuôi sau độ dài trả về không còn ý nghĩa.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`.

```ts
// Xoá mọi phần tử bằng val: O(n)
function removeElement(a: number[], val: number): number {
  let w = 0;
  for (const x of a) if (x !== val) a[w++] = x;
  return w;
}
console.log(removeElement([0, 1, 2, 2, 3, 0, 4, 2, 7], 2)); // 6
```

Điểm cần chú ý là lệnh `a[w++] = x` trong vòng lặp `for...of`: vòng lặp `for...of` lặp qua chính mảng `a` đang bị sửa. Điều này an toàn vì iterator của mảng đọc chỉ số `r` tăng dần, và `w ≤ r` luôn đúng, nên các phần tử chưa đọc không bị ghi đè trước khi được duyệt.

> [!warning]
> Dùng `indexOf` và `splice` trong vòng lặp cho kết quả đúng nhưng là `O(n²)`: mỗi `splice` dời các phần tử phía sau, và mỗi lần tìm là một lần quét tuyến tính.

## 4. Sliding window

Sliding window áp dụng cho bài toán hỏi về một đoạn **liên tiếp** `[left, right]` thoả một điều kiện. Ý tưởng là không tính lại từ đầu cho mỗi đoạn, mà giữ một window và cập nhật trạng thái khi nó trượt. Mẫu chung như sau:

```text
left = 0
for right in 0..n-1:
    thêm a[right] vào trạng thái window
    while window vi phạm điều kiện:
        bỏ a[left] khỏi trạng thái; left++
    cập nhật đáp án với window hiện tại
```

Chi phí là `O(n)` vì mỗi phần tử được thêm vào đúng một lần khi `right` đi qua nó, và được bỏ ra đúng một lần khi `left` đi qua nó. Điều kiện để mẫu này đúng là tính monotonic: nếu một window đã vi phạm, mọi window lớn hơn chứa nó cũng vi phạm (với bài tìm đoạn ngắn nhất thì ngược lại), nhờ vậy khi `left` tiến ta không bao giờ cần quay lại. Nếu tính chất này không đúng, ví dụ khi có số âm, window không còn monotonic và mẫu sai.

### 4.1 Kích thước thay đổi

#### Mảng con dài nhất có tổng ≤ k

**Đề bài:** Các số đều dương; tìm độ dài đoạn liên tiếp dài nhất có tổng không vượt `k`.

**Cơ chế:** Vì số dương, mở rộng window sang phải làm tổng tăng; khi tổng vượt `k` thì phải thu từ trái cho đến khi hợp lệ. Tính monotonic được đảm bảo bởi số dương: thêm phần tử thì tổng không giảm.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`.

```ts
// Mảng con dài nhất có tổng ≤ k (các số dương)
function longestAtMost(a: number[], k: number): number {
  let left = 0, sum = 0, best = 0;
  for (let right = 0; right < a.length; right++) {
    sum += a[right];
    while (sum > k) sum -= a[left++];
    best = Math.max(best, right - left + 1);
  }
  return best;
}
console.log(longestAtMost([3, 1, 2, 7, 4, 2, 1, 1, 5], 8)); // 4
```

Trace với `k = 8`, mỗi dòng là trạng thái sau bước `right`:

| right | a[right] | sum trước khi thu | left sau khi thu | sum | window | best |
|---|---|---|---|---|---|---|
| 0 | 3 | 3 | 0 | 3 | [3] | 1 |
| 1 | 1 | 4 | 0 | 4 | [3,1] | 2 |
| 2 | 2 | 6 | 0 | 6 | [3,1,2] | 3 |
| 3 | 7 | 13 | 3 | 7 | [7] | 3 |
| 4 | 4 | 11 | 4 | 4 | [4] | 3 |
| 5 | 2 | 6 | 4 | 6 | [4,2] | 3 |
| 6 | 1 | 7 | 4 | 7 | [4,2,1] | 3 |
| 7 | 1 | 8 | 4 | 8 | [4,2,1,1] | 4 |
| 8 | 5 | 13 | 6 | 7 | [1,1,5] | 4 |

Đáp án `4` đến từ window `[4, 2, 1, 1]`. Bảng cũng cho thấy số lần thu trái tổng cộng bằng số lần mở rộng, tức `O(n)`.

#### Đếm mảng con có tích < k

**Đề bài:** Các số nguyên dương; đếm số đoạn liên tiếp có tích nhỏ hơn `k`.

**Cơ chế:** Với mỗi `right`, các đoạn hợp lệ kết thúc tại `right` là các đoạn `[l, right]` với `l` từ `left` đến `right`, tức đúng `right - left + 1` đoạn. Lý do là nếu `[left, right]` hợp lệ thì mọi đoạn con nằm bên trong cũng hợp lệ, vì số nguyên dương làm tích không tăng khi bỏ phần tử. Prefix sum số đó cho mọi `right` cho ra tổng đúng. Vì phép thu dùng chia, dùng `while` (không phải `if`) để thu đến khi tích nhỏ hơn `k`.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`.

```ts
// Số mảng con có TÍCH < k (các số nguyên dương)
function countProductLessThan(a: number[], k: number): number {
  if (k <= 1) return 0;               // tích của số nguyên dương luôn ≥ 1
  let left = 0, product = 1, count = 0;
  for (let right = 0; right < a.length; right++) {
    product *= a[right];
    while (product >= k) product /= a[left++];   // while: có thể cần thu nhiều bước
    count += right - left + 1;
  }
  return count;
}
console.log(countProductLessThan([10, 5, 2, 6], 100)); // 8
```

Trace: `right = 0`, tích `10` < 100, `count += 1` → 1 (đoạn `[10]`). `right = 1`, tích `50`, `count += 2` → 3 (đoạn `[5]`, `[10,5]`). `right = 2`, tích `100` ≥ 100, chia `10`, `left = 1`, tích `10`; `count += 2` → 5 (`[5,2]`, `[2]`). `right = 3`, tích `60`, `count += 3` → 8 (`[6]`, `[2,6]`, `[5,2,6]`). Tổng 8.

Edge case là `k ≤ 1`: vì tích của các số nguyên dương ≥ 1, không đoạn nào có tích nhỏ hơn `k` nếu `k ≤ 1`, nên trả về `0` ngay. Nếu bỏ kiểm tra này, với `k = 1` vòng `while` thu `left` vượt qua `right` và tích không còn có nghĩa; thử `[10, 5, 2, 6]` với `k = 1` cho kết quả `-4`, một số đếm âm. Kiểm tra đầu hàm vì vậy là cần thiết.

#### Đoạn số 1 dài nhất khi được lật tối đa k số 0

**Đề bài:** Chuỗi nhị phân; được đổi tối đa `k` số `0` thành `1`.

**Cơ chế:** Đổi cách nhìn: tìm đoạn dài nhất chứa **không quá k số 0**, vì mọi số 0 trong đoạn đó được lật và đoạn trở thành toàn số 1. Window đếm số 0 bên trong; khi vượt `k`, thu trái cho đến khi số 0 về đúng `k`. Khi thu, chỉ cần trừ counter khi bỏ ký tự `'0'`.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`.

```ts
// Đoạn số 1 dài nhất khi được lật tối đa k số 0
function longestOnes(bits: string, k: number): number {
  let left = 0, zeros = 0, best = 0;
  for (let right = 0; right < bits.length; right++) {
    if (bits[right] === '0') zeros++;
    while (zeros > k) if (bits[left++] === '0') zeros--;
    best = Math.max(best, right - left + 1);
  }
  return best;
}
console.log(longestOnes('11100011110', 2)); // 6
```

Trace tóm tắt: các số 0 nằm ở vị trí 3, 4, 5 và 10. Với `k = 2`, window tối ưu là `[4, 9]`, chứa số 0 ở vị trí 4 và 5, độ dài 6. Khi `right = 5`, `zeros = 3`, thu trái: bỏ `bits[0..3]`, đến khi bỏ số 0 ở vị trí 3 thì `zeros = 2`, `left = 4`. Lưu ý điều kiện thu dùng `if` bên trong `while`, và `left++` ngay trong điều kiện để không bị lặp vô hạn.

> [!warning]
> Window theo tổng chỉ đúng khi mở rộng làm tổng không giảm, tức các số không âm. Nếu có số âm, thêm phần tử có thể làm tổng giảm, và việc thu trái có thể bỏ lỡ đoạn tốt hơn. Trường hợp đó dùng prefix sum và hash map (mục 5).

### 4.2 Kích thước cố định

#### Tổng lớn nhất của k phần tử liên tiếp

**Đề bài:** Tìm đoạn dài đúng `k` có tổng lớn nhất.

**Cơ chế:** Kích thước window cố định, nên mỗi bước trượt chỉ có một phần tử vào (`a[i]`) và một phần tử ra (`a[i - k]`). Tổng mới bằng tổng cũ cộng `a[i]` trừ `a[i - k]`. Không cần cộng lại `k` phần tử, nên mỗi bước là `O(1)`, thay vì `O(k)` nếu tính lại.

**Độ phức tạp:** Thời gian `O(n)` thay vì `O(n·k)`, bộ nhớ `O(1)`.

```ts
// Tổng lớn nhất của k phần tử liên tiếp (trung bình lớn nhất = tổng / k)
function maxSumK(a: number[], k: number): number {
  let sum = 0;
  for (let i = 0; i < k; i++) sum += a[i];
  let best = sum;
  for (let i = k; i < a.length; i++) {
    sum += a[i] - a[i - k];           // vào a[i], ra a[i-k]
    best = Math.max(best, sum);
  }
  return best;
}
console.log(maxSumK([1, 12, -5, -6, 50, 3], 4) / 4); // 12.75
```

Trace với `k = 4`: tổng đầu `1 + 12 - 5 - 6 = 2`. Bước `i = 4`: vào `50`, ra `1`, tổng `2 + 50 - 1 = 51`. Bước `i = 5`: vào `3`, ra `12`, tổng `51 + 3 - 12 = 42`. Lớn nhất là `51`, và `51 / 4 = 12.75`. Số âm không ảnh hưởng ở đây vì kích thước cố định, không có việc thu window.

## 5. Prefix sum

Prefix sum là một kiểu preprocessing. Ta đổi mảng `a` thành mảng `p` với `p[i]` là tổng `i` phần tử đầu, và `p[0] = 0`. Khi đó tổng đoạn `[l, r]` (gồm cả hai đầu) bằng `p[r + 1] - p[l]`, vì `p[r + 1]` chứa các phần tử từ 0 đến `r` còn `p[l]` chứa các phần tử từ 0 đến `l - 1`, hiệu là phần giữa. Việc thêm `0` ở đầu giúp đoạn bắt đầu từ `0` không cần xử lý riêng.

Trade-off nằm ở điều kiện: mảng không được đổi giữa các truy vấn. Nếu có cập nhật `a[i]`, mọi `p[j]` với `j > i` phải sửa, và đó là `O(n)` mỗi lần; khi có cả cập nhật lẫn truy vấn, cần cấu trúc khác như Fenwick tree hoặc segment tree, nằm ngoài phạm vi bài này.

#### Trả lời nhiều truy vấn tổng đoạn

**Đề bài:** Với mỗi `[l, r]`, tổng đoạn đó có nhỏ hơn `limit` không.

**Cơ chế:** Tính `p` một lần trong `O(n)`. Mỗi truy vấn là một phép trừ và một phép so sánh, nên `q` truy vấn tốn `O(n + q)` thay vì `O(n·q)` nếu tính lại từng đoạn.

**Độ phức tạp:** Chuẩn bị `O(n)`, mỗi truy vấn `O(1)`, bộ nhớ `O(n)`.

```ts
function prefixSums(a: number[]): number[] {
  const p = [0];
  for (const x of a) p.push(p[p.length - 1] + x);
  return p;
}

function answerQueries(a: number[], queries: [number, number][], limit: number): boolean[] {
  const p = prefixSums(a);
  return queries.map(([l, r]) => p[r + 1] - p[l] < limit);
}
console.log(answerQueries([1, 6, 3, 2, 7, 2], [[0, 3], [2, 5], [2, 4]], 13).join()); // true,false,true
```

Trace: `p = [0, 1, 7, 10, 12, 19, 21]`. Truy vấn `[0, 3]` có `p[4] - p[0] = 12 < 13`, đúng. `[2, 5]` có `p[6] - p[2] = 21 - 7 = 14`, sai. `[2, 4]` có `p[5] - p[2] = 12`, đúng.

#### Số cách cắt mảng

**Đề bài:** Cắt mảng thành hai phần không rỗng sao cho tổng phần trái ≥ tổng phần phải.

**Cơ chế:** Tổng phần phải bằng tổng cả mảng trừ tổng phần trái, nên không cần mảng prefix sum: chỉ cần giữ tổng trái đang chạy và biết tổng toàn mảng từ đầu. Mỗi vị trí cắt `i` (từ 0 đến `n - 2`) là một cách.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`.

```ts
// Số cách cắt mảng sao cho tổng trái ≥ tổng phải (mỗi bên ≥ 1 phần tử)
function waysToSplit(a: number[]): number {
  const total = a.reduce((s, x) => s + x, 0);
  let left = 0, count = 0;
  for (let i = 0; i < a.length - 1; i++) {
    left += a[i];
    if (left >= total - left) count++;
  }
  return count;
}
console.log(waysToSplit([10, 4, -8, 7])); // 2
```

Trace: `total = 13`. Cắt sau `i = 0`: trái `10`, phải `3`, đủ điều kiện. Cắt sau `i = 1`: trái `14`, phải `-1`, đủ. Cắt sau `i = 2`: trái `6`, phải `7`, không đủ. Kết quả `2`. Số âm vẫn đúng vì ta chỉ so sánh tổng, không dựa vào tính monotonic.

#### Giá trị khởi đầu nhỏ nhất

**Đề bài:** Chọn số dương `start` nhỏ nhất sao cho khi cộng lần lượt các phần tử, tổng luôn ≥ 1.

**Cơ chế:** Running sum là `start + p[i]` với `p` là prefix sum. Điều kiện là `start + min(p) ≥ 1`, với `min(p)` là điểm thấp nhất của tổng prefix sum (kể cả `p[0] = 0`). Do đó `start = 1 - min(p)`, nếu `min(p) ≤ 0`. Vì `min` được lấy cùng `0`, `start` luôn ≥ 1.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`; không phải thử từng giá trị `start`.

```ts
// startValue dương nhỏ nhất để running sum không bao giờ < 1: O(n)
function minStartValue(a: number[]): number {
  let sum = 0, min = 0;
  for (const x of a) {
    sum += x;
    min = Math.min(min, sum);
  }
  return 1 - min;
}
console.log(minStartValue([-3, 2, -3, 4, 2])); // 5
```

Trace: running sum `-3, -1, -4, 0, 2`. Điểm thấp nhất `-4`, nên `start = 1 - (-4) = 5`. Kiểm tra: `5 - 3 = 2`, `+2 = 4`, `-3 = 1`, `+4 = 5`, `+2 = 7`; không có giá trị nào dưới 1.

## 6. Hash map và hash set

Hash map cho tra cứu trung bình `O(1)`. Cơ chế là hash key thành chỉ số của một bucket, rồi tìm trong bucket đó. Khi số phần tử tăng, bảng được mở rộng và rehash, nên một thao tác riêng lẻ có thể là `O(n)`, nhưng trung bình vẫn `O(1)`. Trong JavaScript, `Map` so sánh key bằng SameValueZero: `NaN` bằng `NaN`, `0` bằng `-0`, và object được so theo tham chiếu, không theo nội dung. Điều này giải thích vì sao `new Map().set([1], 'x').get([1])` trả `undefined`: mảng `[1]` thứ hai là object khác.

`Map` giữ thứ tự chèn, và đây là tính chất được dùng trong bài LRU ở chương stack/queue. Object thường (`{}`) có hành vi khác với key là chuỗi số và thứ tự phức tạp hơn, nên với counter hay key tuỳ ý nên dùng `Map`.

#### Two Sum (mảng chưa sắp xếp)

**Đề bài:** Tìm chỉ số của hai phần tử có tổng bằng `target`.

**Cơ chế:** Với mỗi `a[i]`, số cần ghép là `target - a[i]`. Nếu số đó đã xuất hiện trước đó, ta có cặp. Map lưu `giá trị → chỉ số`, nên tra được ngay thay vì quét lại. Thứ tự quan trọng: kiểm tra trước, rồi mới thêm `a[i]` vào map, để một phần tử không tự ghép với chính nó.

**Độ phức tạp:** Thời gian `O(n)` trung bình, bộ nhớ `O(n)`.

```ts
// Two Sum (mảng chưa sắp xếp): O(n)
function twoSum(a: number[], target: number): [number, number] | null {
  const seen = new Map<number, number>();
  for (let i = 0; i < a.length; i++) {
    const j = seen.get(target - a[i]);
    if (j !== undefined) return [j, i];
    seen.set(a[i], i);
  }
  return null;
}
console.log(JSON.stringify(twoSum([3, 3], 6))); // [0,1]
```

Trace `[3, 3]`, `target = 6`: `i = 0`, cần `3`, map rỗng, không tìm thấy; lưu `3 → 0`. `i = 1`, cần `3`, map có `3 → 0`, trả `[0, 1]`. Nếu đảo thứ tự (lưu trước rồi tra), `i = 0` sẽ tìm thấy chính nó và trả `[0, 0]` khi `target = 2 * a[0]`, là lỗi.

#### Đếm tần suất ký tự

**Đề bài:** Mỗi ký tự xuất hiện bao nhiêu lần.

**Cơ chế:** `m.get(ch)` trả `undefined` cho lần gặp đầu, nên `?? 0` đưa về 0 trước khi cộng. Mỗi ký tự khác nhau chiếm một mục trong map.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(k)` với `k` là số ký tự khác nhau.

```ts
function frequency(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const ch of s) m.set(ch, (m.get(ch) ?? 0) + 1);
  return m;
}
console.log(frequency('banana').get('a')); // 3
```

Trace `'banana'`: `b → 1`; `a → 1`; `n → 1`; `a` đã có, `1 → 2`; `n → 2`; `a → 3`. Kết quả `a` bằng 3.

#### Giao của hai mảng

**Đề bài:** Các giá trị có mặt ở cả hai mảng, mỗi giá trị một lần.

**Cơ chế:** Đưa `b` vào `Set` để tra `O(1)`, sau đó lọc `a` theo `set.has`. Set của `a` cuối cùng loại trùng, vì `filter` giữ mọi lần xuất hiện của phần tử khớp.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n + m)`.

```ts
function intersection(a: number[], b: number[]): number[] {
  const set = new Set(b);
  return [...new Set(a.filter((x) => set.has(x)))];
}
console.log(intersection([4, 9, 5], [9, 4, 9, 8, 4]).join()); // 4,9
```

#### Dãy số liên tiếp dài nhất

**Đề bài:** Mảng không theo thứ tự; tìm độ dài dãy giá trị liên tiếp dài nhất (1, 2, 3, 4…).

**Cơ chế:** Nếu đếm từ mọi số, một dãy dài `L` sẽ bị đếm `L` lần, tổng có thể là `O(n²)`. Thay vào đó chỉ bắt đầu đếm từ số `x` mà `x - 1` không có trong set, tức là điểm đầu của dãy. Mỗi dãy chỉ được đếm đúng một lần từ đầu, và các số trong dãy chỉ được đi qua thêm lần nữa trong vòng `while`. Vì thế tổng công việc là `O(n)`.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(n)`.

```ts
// Dãy số liên tiếp dài nhất: O(n), chỉ đếm từ điểm bắt đầu dãy
function longestConsecutive(a: number[]): number {
  const set = new Set(a);
  let best = 0;
  for (const x of set) {
    if (set.has(x - 1)) continue;     // không phải điểm đầu, bỏ qua
    let len = 1;
    while (set.has(x + len)) len++;
    best = Math.max(best, len);
  }
  return best;
}
console.log(longestConsecutive([100, 4, 200, 1, 3, 2])); // 4
```

Trace: set `{100, 4, 200, 1, 3, 2}`. `100`: có `99`? không, bắt đầu; `101` không, dài 1. `4`: có `3`, bỏ. `200`: bắt đầu, dài 1. `1`: không có `0`, bắt đầu; `2, 3, 4` có, `5` không, dài 4. `3`, `2`: bỏ. Kết quả 4.

## 7. Các bài chuỗi và mảng khác

Các bài dưới đây không thuộc một kỹ thuật chung, nhưng mỗi bài vẫn có cơ chế cụ thể và edge case đáng nhớ.

#### Nén chuỗi (run-length encoding)

**Đề bài:** Thay mỗi cụm ký tự giống nhau liên tiếp bằng ký tự kèm số lần lặp.

**Cơ chế:** Giữ `count` là độ dài cụm hiện tại. Khi `s[i]` khác `s[i - 1]` (hoặc đã hết chuỗi), ghi cụm cũ và đặt lại `count = 1`. Vòng lặp chạy đến `i = s.length` để `s[s.length]` là `undefined`, buộc cụm cuối được ghi ra.

**Độ phức tạp:** Thời gian `O(n)`. Bộ nhớ `O(n)` cho chuỗi kết quả trong trường hợp xấu nhất, khi không có ký tự nào lặp liên tiếp.

```ts
function encode(s: string): string {
  let out = '', count = 1;
  for (let i = 1; i <= s.length; i++) {
    if (s[i] === s[i - 1]) count++;
    else { out += s[i - 1] + count; count = 1; }
  }
  return out;
}
console.log(encode('aaabbbaaaacca')); // a3b3a4c2a1
console.log(encode(''));              // chuỗi rỗng
```

Trace đoạn đầu `aaab`: `i = 1` trùng, `count = 2`; `i = 2` trùng, `count = 3`; `i = 3` (`b`) khác `a`, ghi `a3`, `count = 1`. Chuỗi rỗng không vào vòng lặp và trả `''`.

#### Xử lý khoảng trắng và tách từ

**Đề bài:** Ba việc thường gặp: gom khoảng trắng thừa, lấy độ dài từ cuối, tách chuỗi camelCase thành câu.

**Cơ chế:** `trim` bỏ khoảng trắng hai đầu, `split(/\s+/)` tách theo một hoặc nhiều khoảng trắng, nên các khoảng trắng liên tiếp trở thành một dấu tách. Với từ cuối, `trimEnd` là cần thiết vì nếu có khoảng trắng cuối, `split(' ')` sẽ tạo phần tử rỗng cuối. Với camelCase, regex `(?<!^)[A-Z]` khớp mọi chữ hoa không đứng đầu chuỗi (lookbehind `(?<!^)` yêu cầu vị trí đó không phải đầu chuỗi; lookbehind có từ ES2018).

**Độ phức tạp:** Đều `O(n)`.

```ts
const squeeze = (s: string) => s.trim().split(/\s+/).join(' ');
console.log(squeeze(' abc   a aa  a a ')); // abc a aa a a

// .at(-1) là ES2022; Node 16.6+ và các trình duyệt hiện đại đều hỗ trợ
const lastWordLength = (s: string) => s.trimEnd().split(' ').at(-1)!.length;
console.log(lastWordLength('  fly me   to   the moon  ')); // 4

const splitCamel = (s: string) => s.replace(/(?<!^)[A-Z]/g, (c) => ' ' + c.toLowerCase());
console.log(splitCamel('HelloWorldAgain')); // Hello world again
```

Edge case của `squeeze`: chuỗi toàn khoảng trắng cho `trim` ra `''`, và `''.split(/\s+/)` trả `['']`, nên kết quả là `''` và không lỗi. Với `lastWordLength` chuỗi rỗng sẽ lỗi vì `split` trả `['']` và `.at(-1)!` vẫn là `''`, độ dài `0` là đúng; tuy nhiên dấu `!` che đi khả năng `undefined` nếu đổi cách tách, nên nên kiểm tra rõ khi dùng ở chỗ khác.

#### Common prefix dài nhất

**Đề bài:** Đoạn đầu giống nhau của mọi từ trong danh sách.

**Cơ chế:** Lấy từ đầu làm ứng viên prefix, rồi với mỗi từ, nếu không bắt đầu bằng prefix hiện tại thì cắt bớt một ký tự cuối, lặp lại đến khi khớp. Prefix chỉ co lại, không bao giờ dài thêm, nên tổng số lần cắt bị chặn bởi độ dài từ đầu.

**Độ phức tạp:** Xấu nhất `O(S·L)` với `S` là tổng số ký tự và `L` là độ dài từ đầu, vì mỗi lần `startsWith` có thể tốn `O(L)`.

```ts
function commonPrefix(words: string[]): string {
  if (words.length === 0) return '';
  let prefix = words[0];
  for (const w of words) while (!w.startsWith(prefix)) prefix = prefix.slice(0, -1);
  return prefix;
}
console.log(commonPrefix(['flower', 'flow', 'flight'])); // fl
```

Trace: `prefix = 'flower'`. `'flow'` không bắt đầu bằng `'flower'`, cắt thành `'flowe'`, `'flow'`, khớp. `'flight'` không bắt đầu bằng `'flow'`, cắt `'flo'`, `'fl'`, khớp. Kết quả `'fl'`. Nếu có từ rỗng, prefix co về `''` và vòng lặp dừng vì mọi chuỗi đều bắt đầu bằng `''`; không có vòng lặp vô hạn.

#### Kiểm tra mật khẩu và username

**Đề bài:** Kiểm tra chuỗi theo một bộ quy tắc.

**Cơ chế:** Mỗi quy tắc một regex, rồi nối bằng `&&`. Đây dễ đọc và dễ sửa hơn một regex khổng lồ. `^` và `$` buộc khớp toàn chuỗi; thiếu chúng, regex khớp một phần và kết quả sai.

**Độ phức tạp:** Đều `O(n)`.

```ts
// Mật khẩu: >6 ký tự, có số, chữ thường, chữ hoa, ký tự đặc biệt.
// '-' đặt cuối lớp ký tự để không bị hiểu là khoảng giữa hai ký tự.
const isStrong = (p: string) =>
  p.length > 6 && /\d/.test(p) && /[a-z]/.test(p) && /[A-Z]/.test(p) && /[!@#$%^&*()+-]/.test(p);
console.log(isStrong('Abc123@'), isStrong('abc12345')); // true false

// Username: 4–25 ký tự, bắt đầu bằng chữ, không kết thúc bằng _
const isUsername = (s: string) => /^[A-Za-z]\w{2,23}[A-Za-z0-9]$/.test(s);
console.log(isUsername('u__hello_world123'), isUsername('_abc')); // true false
```

Edge case: `\w` khớp `_`, nên `isUsername('abc_')` là `false` vì ký tự cuối phải là chữ hoặc số, nhưng `'ab_c'` là `true`. Với mật khẩu, `/\d/` và các regex khác không kiểm tra ký tự Unicode như `ế`; nếu hệ thống chấp nhận chữ Việt, nên quyết định rõ có tính chữ có dấu là "chữ" hay không.

#### Dấu hỏi giữa hai số

**Đề bài:** Mọi cặp chữ số liên tiếp có tổng 10 phải cách nhau bởi đúng 3 dấu `?`, và phải có ít nhất một cặp như vậy.

**Cơ chế:** Duyệt một lần, nhớ chữ số gần nhất (`prev`) và số dấu `?` đếm được kể từ nó (`marks`). Chữ cái bỏ qua, không reset. Khi gặp chữ số mới, nếu nó cộng với `prev` bằng 10 thì kiểm tra `marks`, rồi reset `marks = 0` và cập nhật `prev`.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`.

```ts
function questionMarks(s: string): boolean {
  let prev = -1, marks = 0, found = false;
  for (const ch of s) {
    if (ch === '?') marks++;
    else if (ch >= '0' && ch <= '9') {
      const d = Number(ch);
      if (prev >= 0 && prev + d === 10) {
        if (marks !== 3) return false;
        found = true;
      }
      prev = d;
      marks = 0;
    }
  }
  return found;
}
console.log(questionMarks('arrb6???4xxbl5???eee5')); // true
```

Trace: `6` đầu tiên, `prev = 6`. Ba dấu `?`, `marks = 3`. `4`: `6 + 4 = 10`, `marks = 3` đúng, `found = true`, `prev = 4`, `marks = 0`. `5`: `4 + 5 = 9`, không kiểm tra, `prev = 5`. Ba dấu `?`, `5`: `5 + 5 = 10`, `marks = 3`, đúng. Kết quả `true`. Chú ý `marks` không reset khi gặp chữ cái, vì đề chỉ đếm dấu giữa hai chữ số.

#### Ma trận chuyển vị

**Đề bài:** Đổi hàng thành cột.

**Cơ chế:** Phần tử ở `[r][c]` chuyển sang `[c][r]`. Mỗi cột cũ trở thành một hàng mới, nên `map` theo cột `col` lấy `row[col]` từ mọi hàng.

**Độ phức tạp:** Thời gian và bộ nhớ `O(rows × cols)`.

```ts
const transpose = (m: number[][]) => m[0].map((_, col) => m.map((row) => row[col]));
console.log(JSON.stringify(transpose([[2, 3], [1, 2], [3, 4]]))); // [[2,1,3],[3,2,4]]
```

Edge case: ma trận rỗng `[]` làm `m[0]` là `undefined` và hàm lỗi. Nếu input có thể rỗng, kiểm tra `m.length === 0` trước.

#### Arithmetic sequence và dãy monotonic

**Đề bài:** Cấp số cộng: hiệu hai phần tử liền nhau không đổi. Monotonic: không giảm hoặc không tăng suốt dãy.

**Cơ chế:** Cấp số cộng cần so mọi hiệu với hiệu đầu tiên `a[1] - a[0]`. Monotonic cần hoặc mọi cặp liền nhau đều không giảm, hoặc mọi cặp đều không tăng. Hai điều kiện này là "hoặc", không phải "và": dãy `[1, 2, 2]` là monotonic, nhưng dãy `[1, 2, 1]` thì không. `every` dừng ngay khi có phần tử vi phạm.

**Độ phức tạp:** Thời gian `O(n)`.

```ts
const isArithmetic = (a: number[]) => a.every((x, i) => i < 2 || x - a[i - 1] === a[1] - a[0]);
const isMonotonic = (a: number[]) =>
  a.every((x, i) => i === 0 || x >= a[i - 1]) || a.every((x, i) => i === 0 || x <= a[i - 1]);
console.log(isArithmetic([2, 4, 6, 8]), isMonotonic([1, 2, 4, 3])); // true false
```

Lưu ý `isArithmetic` với mảng dưới hai phần tử luôn trả `true`, vì không có hiệu nào để so. Điều này hợp lý về mặt toán học, nhưng nên làm rõ nếu đề yêu cầu ít nhất ba phần tử.

#### Tìm các đỉnh

**Đề bài:** Chỉ số các phần tử lớn hơn cả hàng xóm hai bên.

**Cơ chế:** Hàng xóm ngoài biên được coi là `-Infinity`, nên phần tử đầu và cuối được xét như các đỉnh bình thường khi lớn hơn hàng xóm trong. `??` thay `undefined` từ `a[i - 1]` (khi `i = 0`) bằng `-Infinity`. So sánh là nghiêm ngặt (`>`), nên một đoạn bằng nhau như `[5, 5, 5]` không có đỉnh.

**Độ phức tạp:** Thời gian `O(n)`.

```ts
const peaks = (a: number[]) =>
  a.flatMap((x, i) => (x > (a[i - 1] ?? -Infinity) && x > (a[i + 1] ?? -Infinity) ? [i] : []));
console.log(peaks([30, 10, 20, 15, 2, 23, 90, 67, 70]).join()); // 0,2,6,8
```

Trace: `i = 0` (30), hàng xóm trái là `-Infinity`, phải là `10`, đỉnh. `i = 2` (20) lớn hơn `10` và `15`, đỉnh. `i = 5` (23) nhỏ hơn `90`, không. `i = 6` (90) lớn hơn `23` và `67`, đỉnh. `i = 8` (70) có phải là `-Infinity` bên phải, đỉnh. Kết quả `0,2,6,8`.

#### Mua bán cổ phiếu một lần

**Đề bài:** Cho giá theo ngày; lãi lớn nhất khi mua trước, bán sau.

**Cơ chế:** Với mỗi ngày làm ngày bán, lãi tốt nhất là giá hôm nay trừ giá thấp nhất trước đó. Ta đi qua một lần, giữ `min` là giá thấp nhất đã thấy (kể cả hôm nay) và `best` là lãi lớn nhất. Thứ tự cập nhật: cập nhật `min` trước, rồi tính lãi, để lãi bằng 0 khi giá giảm liên tục thay vì âm.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`.

```ts
function maxProfit(prices: number[]): number {
  let min = Infinity, best = 0;
  for (const p of prices) {
    min = Math.min(min, p);
    best = Math.max(best, p - min);
  }
  return best;
}
console.log(maxProfit([7, 1, 5, 3, 6, 4])); // 5
```

Trace: `p = 7`, `min = 7`, `best = 0`. `p = 1`, `min = 1`, `best 0`. `p = 5`, lãi `4`, `best = 4`. `p = 3`, lãi `2`. `p = 6`, lãi `5`, `best = 5`. `p = 4`, lãi `3`. Kết quả 5. Nếu giá giảm liên tục như `[5, 4, 3]`, `best` vẫn là 0, vì được phép không giao dịch.

#### Cộng một vào số dạng mảng

**Đề bài:** Số rất lớn được cho dưới dạng mảng chữ số; cộng thêm 1.

**Cơ chế:** Đi từ hàng đơn vị. Chữ số nhỏ hơn 9 thì tăng một và dừng, vì không có nhớ. Chữ số bằng 9 thì thành 0 và nhớ sang trái. Nếu nhớ đến hết mảng, phải thêm chữ số `1` ở đầu. Không đổi sang `number` vì số có hơn khoảng 16 chữ số thập phân sẽ mất chính xác, và đó là lý do bài này được giải bằng mảng.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(n)` cho bản sao.

```ts
function plusOne(d: number[]): number[] {
  const out = [...d];
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i] < 9) { out[i]++; return out; }
    out[i] = 0;
  }
  return [1, ...out];
}
console.log(plusOne([1, 9, 9]).join()); // 2,0,0
console.log(plusOne([9, 9]).join());    // 1,0,0
```

Trace `[1, 9, 9]`: `out[2] = 9` thành `0`, nhớ; `out[1] = 9` thành `0`, nhớ; `out[0] = 1 < 9`, thành `2`, dừng. Kết quả `[2, 0, 0]`. Trường hợp `[9, 9]` đi hết vòng, không có chữ số nào `< 9`, nên thêm `1` ở đầu.

#### Mã hoá Affine

**Đề bài:** Mã hoá mỗi chữ cái bằng `(a·x + b) mod 26` và giải mã lại.

**Cơ chế:** Mã hoá là hàm `E(x) = (a·x + b) mod 26`. Để giải mã, cần tìm `x` từ `y`: `y - b ≡ a·x (mod 26)`, nên `x ≡ a⁻¹·(y − b) (mod 26)`. Nghịch đảo `a⁻¹` tồn tại khi và chỉ khi `gcd(a, 26) = 1`, tức `a` là số lẻ và không chia hết cho 13. Các giá trị hợp lệ thường gặp là 1, 3, 5, 7, 9, 11, 15, 17, 19, 21, 23, 25. Chọn `a = 2` sẽ làm hàm mã hoá không injective: `x` và `x + 13` cho cùng kết quả, không thể giải mã.

**Độ phức tạp:** Thời gian `O(n)` cho chuỗi; tìm modular inverse `O(26)`.

```ts
const A = 65; // mã ASCII của 'A'
const affine = (s: string, f: (x: number) => number) =>
  s.toUpperCase().replace(/[A-Z]/g, (c) => String.fromCharCode(A + ((f(c.charCodeAt(0) - A) % 26) + 26) % 26));

function inverseMod26(a: number): number {
  for (let x = 1; x < 26; x++) if ((a * x) % 26 === 1) return x;
  throw new Error('a phải nguyên tố cùng nhau với 26');
}
const encrypt = (s: string, a: number, b: number) => affine(s, (x) => a * x + b);
const decrypt = (s: string, a: number, b: number) => affine(s, (y) => inverseMod26(a) * (y - b));

console.log(decrypt(encrypt('It is nice today', 7, 3), 7, 3)); // IT IS NICE TODAY
```

Trace một chữ: `I` có `x = 8`. Mã hoá với `a = 7, b = 3`: `7 · 8 + 3 = 59`, `59 mod 26 = 7`, tức `H`. Giải mã: `inverseMod26(7) = 15` vì `7 · 15 = 105 = 4 · 26 + 1`. Với `y = 7`: `15 · (7 − 3) = 60`, `60 mod 26 = 8`, tức `I`. Biểu thức `((f(x) % 26) + 26) % 26` xử lý số âm, vì `f` của giải mã có thể âm khi `y < b`; toán tử `%` của JavaScript giữ dấu của số bị chia.

Hàm `affine` chỉ biến đổi chữ cái, còn dấu cách và dấu câu được giữ nguyên, và đầu ra luôn là chữ hoa vì `toUpperCase` được áp dụng trước. Đây là hệ quả cần ghi nhớ khi so sánh kết quả với input gốc có chữ thường.

## Key takeaways

Các kỹ thuật ở đây đều dựa trên một quan sát: nếu trạng thái của thuật toán chỉ cần lưu vài pointer hoặc một counter, và mỗi phần tử chỉ được thêm hoặc bỏ một lần, tổng chi phí là `O(n)`. Điều quyết định chúng có đúng hay không là tính chất của input, như mảng đã sắp xếp, số không âm, hoặc phép toán có tính monotonic. Khi gặp bài mới, việc đầu tiên là xác định tính chất đó, rồi trace một ví dụ có số âm hoặc mảng rỗng để chắc rằng nó vẫn đúng.
