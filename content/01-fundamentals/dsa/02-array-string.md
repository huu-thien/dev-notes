---
title: "Mảng và chuỗi: hai con trỏ, cửa sổ trượt, cộng dồn, hash map"
status: done
---

# Mảng và chuỗi: hai con trỏ, cửa sổ trượt, cộng dồn, hash map

> [!summary] Chọn kỹ thuật nào
> - **Hai con trỏ**: mảng đã sắp xếp, so đối xứng, trộn hai dãy.
> - **Cửa sổ trượt**: đoạn **liên tiếp** thoả điều kiện.
> - **Cộng dồn**: hỏi tổng đoạn nhiều lần.
> - **Hash map**: đếm, tìm cặp, tra nhanh.

## 1. Hai con trỏ

### Hai đầu tiến vào giữa

#### Đảo chuỗi

**Đề bài:** Cho chuỗi `s`, trả về chuỗi theo thứ tự ngược lại.

**Ý tưởng:** Một con trỏ ở đầu, một ở cuối; đổi chỗ hai ký tự rồi cùng tiến vào giữa. Gặp nhau thì mọi cặp đã được đổi.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(n)` vì chuỗi JavaScript bất biến nên phải chép ra mảng.

```ts
// Đảo chuỗi: O(n)
function reverse(s: string): string {
  const a = [...s];                       // tách đúng cả emoji
  for (let l = 0, r = a.length - 1; l < r; l++, r--) [a[l], a[r]] = [a[r], a[l]];
  return a.join('');
}
console.log(reverse('abcdef')); // fedcba
```

#### Chuỗi đối xứng (palindrome)

**Đề bài:** Chuỗi đọc xuôi và đọc ngược có giống nhau không, khi bỏ qua hoa thường, dấu câu và khoảng trắng.

**Ý tưởng:** Chuẩn hoá chuỗi trước, sau đó so từng cặp đối xứng. Chỉ cần một cặp khác nhau là dừng.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(n)` cho chuỗi đã chuẩn hoá.

```ts
// Palindrome, bỏ qua ký tự không phải chữ/số
function isPalindrome(s: string): boolean {
  const t = s.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (let l = 0, r = t.length - 1; l < r; l++, r--) if (t[l] !== t[r]) return false;
  return true;
}
console.log(isPalindrome('A man, a plan, a canal: Panama')); // true
console.log(isPalindrome('race a car')); // false
```

#### Cặp số có tổng bằng target (mảng đã sắp xếp)

**Đề bài:** Tìm hai vị trí có tổng bằng `target`, không có thì trả `null`.

**Ý tưởng:** Vì mảng tăng dần: tổng nhỏ quá thì chỉ có tăng `l` mới làm tổng lớn lên; lớn quá thì giảm `r`. Mỗi bước loại hẳn một phần tử.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`. So với hai vòng lặp `O(n²)`.

```ts
// Cặp có tổng bằng target trong mảng ĐÃ sắp xếp: O(n)
function pairSum(a: number[], target: number): [number, number] | null {
  let l = 0, r = a.length - 1;
  while (l < r) {                         // l < r: không tìm thấy thì dừng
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

#### Bình phương mảng đã sắp xếp

**Đề bài:** Mảng tăng dần có thể chứa số âm; trả về bình phương của chúng, vẫn tăng dần.

**Ý tưởng:** Bình phương lớn nhất luôn nằm ở một trong hai đầu. So hai đầu, lấy cái lớn hơn và điền kết quả từ cuối về đầu.

**Độ phức tạp:** Thời gian `O(n)`, tốt hơn cách bình phương rồi sort `O(n log n)`.

```ts
// Bình phương mảng đã sắp xếp (có số âm): O(n), không cần sort lại
function sortedSquares(a: number[]): number[] {
  const out = new Array<number>(a.length);
  let l = 0, r = a.length - 1;
  for (let i = a.length - 1; i >= 0; i--) {
    out[i] = Math.abs(a[l]) > Math.abs(a[r]) ? a[l] ** 2 : a[r] ** 2;
    if (Math.abs(a[l]) > Math.abs(a[r])) l++;
    else r--;
  }
  return out;
}
console.log(sortedSquares([-4, -1, 0, 3, 10]).join()); // 0,1,9,16,100
```

### Hai con trỏ trên hai dãy

#### Trộn hai mảng đã sắp xếp

**Đề bài:** Ghép hai mảng tăng dần thành một mảng tăng dần.

**Ý tưởng:** Luôn lấy phần tử nhỏ hơn trong hai phần tử đang đứng đầu; hết một mảng thì nối phần còn lại của mảng kia.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n + m)`. Đây cũng là bước "merge" của merge sort.

```ts
// Trộn hai mảng đã sắp xếp: O(n + m)
function mergeSorted(a: number[], b: number[]): number[] {
  const out: number[] = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) out.push(a[i] <= b[j] ? a[i++] : b[j++]);
  return out.concat(a.slice(i), b.slice(j));
}
console.log(mergeSorted([1, 3, 5, 8, 12], [2, 4, 6, 8]).join()); // 1,2,3,4,5,6,8,8,12
```

#### Trộn tại chỗ vào mảng thứ nhất

**Đề bài:** `nums1` có `m` phần tử thật và `n` ô trống ở cuối; trộn `nums2` vào mà không tạo mảng mới.

**Ý tưởng:** Nếu điền từ đầu sẽ đè lên phần tử chưa đọc. Điền phần tử **lớn nhất** từ cuối thì luôn ghi vào chỗ trống.

**Độ phức tạp:** Thời gian `O(n + m)`, bộ nhớ `O(1)`.

```ts
// Trộn tại chỗ vào nums1 (LeetCode 88): điền từ CUỐI để không đè dữ liệu
function mergeInPlace(nums1: number[], m: number, nums2: number[], n: number) {
  for (let i = m - 1, j = n - 1, k = m + n - 1; j >= 0; k--) {
    nums1[k] = i >= 0 && nums1[i] > nums2[j] ? nums1[i--] : nums2[j--];
  }
}
const nums1 = [1, 2, 3, 0, 0, 0];
mergeInPlace(nums1, 3, [2, 5, 6], 3);
console.log(nums1.join()); // 1,2,2,3,5,6
```

#### Kiểm tra dãy con

**Đề bài:** `sub` có xuất hiện trong `s` theo đúng thứ tự không (không cần liền nhau).

**Ý tưởng:** Duyệt `s`, mỗi khi gặp đúng ký tự đang cần thì tiến con trỏ của `sub`. Đi hết `sub` nghĩa là tìm đủ.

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

### Con trỏ đọc và con trỏ ghi

#### Bỏ phần tử trùng

**Đề bài:** Mảng đã sắp xếp; dồn các giá trị khác nhau lên đầu và trả về số lượng.

**Ý tưởng:** `r` đọc từng phần tử, `w` đánh dấu phần tử khác biệt cuối cùng đã giữ. Gặp giá trị mới thì ghi vào `w + 1`.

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

#### Xoá phần tử theo giá trị

**Đề bài:** Loại mọi phần tử bằng `val` ngay trong mảng, trả về độ dài còn lại.

**Ý tưởng:** Chép các phần tử cần giữ dồn về đầu. Phần đuôi sau độ dài trả về coi như bỏ.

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

> [!warning]
> Dùng `indexOf` + `splice` trong vòng lặp cho kết quả đúng nhưng là `O(n²)`.

## 2. Cửa sổ trượt

```text
left = 0
for right in 0..n-1:
    thêm a[right] vào cửa sổ
    while cửa sổ vi phạm điều kiện:
        bỏ a[left]; left++
    cập nhật đáp án
```

Mỗi phần tử vào và ra cửa sổ nhiều nhất một lần nên tổng là `O(n)`.

### Kích thước thay đổi

#### Mảng con dài nhất có tổng ≤ k

**Đề bài:** Các số đều dương; tìm độ dài đoạn liên tiếp dài nhất có tổng không vượt `k`.

**Ý tưởng:** Mở rộng cửa sổ sang phải; khi tổng vượt `k` thì thu từ bên trái đến khi hợp lệ lại.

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

#### Đếm mảng con có tích < k

**Đề bài:** Các số nguyên dương; đếm số đoạn liên tiếp có tích nhỏ hơn `k`.

**Ý tưởng:** Khi cửa sổ `[left, right]` hợp lệ, có đúng `right - left + 1` đoạn hợp lệ kết thúc tại `right`. Cộng dồn số đó.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`.

```ts
// Số mảng con có TÍCH < k (các số nguyên dương)
function countProductLessThan(a: number[], k: number): number {
  if (k <= 1) return 0;
  let left = 0, product = 1, count = 0;
  for (let right = 0; right < a.length; right++) {
    product *= a[right];
    while (product >= k) product /= a[left++];   // phải là while, không phải if
    count += right - left + 1;
  }
  return count;
}
console.log(countProductLessThan([10, 5, 2, 6], 100)); // 8
```

#### Đoạn số 1 dài nhất sau khi lật k bit

**Đề bài:** Chuỗi nhị phân; được đổi tối đa `k` số `0` thành `1`.

**Ý tưởng:** Đổi cách nhìn: tìm đoạn dài nhất chứa **không quá k số 0**. Đếm số 0 trong cửa sổ, vượt `k` thì thu bên trái.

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

> [!warning]
> Cửa sổ trượt theo tổng chỉ đúng khi mở rộng cửa sổ làm tổng **không giảm**. Có số âm thì dùng cộng dồn + hash map.

### Kích thước cố định

#### Tổng lớn nhất của k phần tử liên tiếp

**Đề bài:** Tìm đoạn dài đúng `k` có tổng lớn nhất.

**Ý tưởng:** Tính tổng `k` phần tử đầu, sau đó mỗi bước cộng phần tử mới vào và trừ phần tử vừa rời cửa sổ, không tính lại từ đầu.

**Độ phức tạp:** Thời gian `O(n)` thay vì `O(n·k)`, bộ nhớ `O(1)`.

```ts
// Tổng lớn nhất của k phần tử liên tiếp (trung bình lớn nhất = tổng / k)
function maxSumK(a: number[], k: number): number {
  let sum = 0;
  for (let i = 0; i < k; i++) sum += a[i];
  let best = sum;
  for (let i = k; i < a.length; i++) {
    sum += a[i] - a[i - k];
    best = Math.max(best, sum);
  }
  return best;
}
console.log(maxSumK([1, 12, -5, -6, 50, 3], 4) / 4); // 12.75
```

## 3. Mảng cộng dồn (prefix sum)

`prefix[i]` là tổng `i` phần tử đầu, nên tổng đoạn `[l, r]` = `prefix[r+1] - prefix[l]`. Thêm số 0 ở đầu giúp khỏi xử lý riêng `l = 0`.

#### Trả lời nhiều truy vấn tổng đoạn

**Đề bài:** Với mỗi `[l, r]`, tổng đoạn đó có nhỏ hơn `limit` không.

**Ý tưởng:** Tính mảng cộng dồn một lần, mỗi truy vấn chỉ còn một phép trừ.

**Độ phức tạp:** Chuẩn bị `O(n)`, mỗi truy vấn `O(1)`; bộ nhớ `O(n)`.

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

#### Số cách cắt mảng

**Đề bài:** Cắt mảng thành hai phần không rỗng sao cho tổng phần trái ≥ tổng phần phải.

**Ý tưởng:** Giữ tổng trái đang chạy; tổng phải bằng tổng cả mảng trừ tổng trái. Không cần lưu cả mảng cộng dồn.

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

#### Giá trị khởi đầu nhỏ nhất

**Đề bài:** Chọn số dương `start` sao cho khi cộng lần lượt các phần tử, tổng không bao giờ nhỏ hơn 1.

**Ý tưởng:** Tìm điểm thấp nhất `min` của tổng cộng dồn. Cần `start + min ≥ 1`, nên `start = 1 - min`.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`; không phải thử từng giá trị.

```ts
// startValue dương nhỏ nhất để tổng chạy không bao giờ < 1: O(n)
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

## 4. Hash map và hash set

#### Two Sum (mảng chưa sắp xếp)

**Đề bài:** Tìm chỉ số của hai phần tử có tổng bằng `target`.

**Ý tưởng:** Với mỗi `a[i]`, số cần ghép là `target - a[i]`. Tra trong `Map` các số đã đi qua.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(n)`.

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

#### Đếm tần suất ký tự

**Đề bài:** Mỗi ký tự xuất hiện bao nhiêu lần.

**Ý tưởng:** Dùng `Map` làm bộ đếm; `?? 0` xử lý lần gặp đầu tiên.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(k)` với `k` là số ký tự khác nhau.

```ts
// Tần suất ký tự
function frequency(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const ch of s) m.set(ch, (m.get(ch) ?? 0) + 1);
  return m;
}
console.log(frequency('banana').get('a')); // 3
```

#### Giao của hai mảng

**Đề bài:** Các giá trị có mặt ở cả hai mảng, mỗi giá trị một lần.

**Ý tưởng:** Đưa một mảng vào `Set` để tra `O(1)`, lọc mảng còn lại rồi bỏ trùng.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n + m)`.

```ts
// Giao hai mảng, không trùng: O(n + m)
function intersection(a: number[], b: number[]): number[] {
  const set = new Set(b);
  return [...new Set(a.filter((x) => set.has(x)))];
}
console.log(intersection([4, 9, 5], [9, 4, 9, 8, 4]).join()); // 4,9
```

#### Dãy số liên tiếp dài nhất

**Đề bài:** Mảng không theo thứ tự; tìm độ dài dãy giá trị liên tiếp dài nhất (1, 2, 3, 4…).

**Ý tưởng:** Chỉ bắt đầu đếm từ số **không có** số liền trước trong tập, nên mỗi số được đi qua tối đa hai lần.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(n)`.

```ts
// Dãy số liên tiếp dài nhất: O(n), chỉ đếm từ điểm bắt đầu dãy
function longestConsecutive(a: number[]): number {
  const set = new Set(a);
  let best = 0;
  for (const x of set) {
    if (set.has(x - 1)) continue;
    let len = 1;
    while (set.has(x + len)) len++;
    best = Math.max(best, len);
  }
  return best;
}
console.log(longestConsecutive([100, 4, 200, 1, 3, 2])); // 4
```

## 5. Các bài chuỗi và mảng khác

#### Nén chuỗi (run-length encoding)

**Đề bài:** Thay mỗi cụm ký tự giống nhau bằng ký tự kèm số lần lặp.

**Ý tưởng:** Đếm độ dài cụm hiện tại; khi ký tự đổi (hoặc hết chuỗi) thì ghi ra và đếm lại.

**Độ phức tạp:** Thời gian `O(n)`.

```ts
// Nén chuỗi (run-length encoding)
function encode(s: string): string {
  let out = '', count = 1;
  for (let i = 1; i <= s.length; i++) {
    if (s[i] === s[i - 1]) count++;
    else { out += s[i - 1] + count; count = 1; }
  }
  return out;
}
console.log(encode('aaabbbaaaacca')); // a3b3a4c2a1
```

#### Xử lý khoảng trắng và tách từ

**Đề bài:** Ba việc hay gặp: gom khoảng trắng thừa, lấy độ dài từ cuối, tách chuỗi camelCase thành câu.

**Ý tưởng:** `trim` + regex `\s+` cho khoảng trắng; `(?<!^)[A-Z]` bắt mọi chữ hoa trừ chữ đầu.

**Độ phức tạp:** Đều `O(n)`.

```ts
// Gọn khoảng trắng
const squeeze = (s: string) => s.trim().split(/\s+/).join(' ');
console.log(squeeze(' abc   a aa  a a ')); // abc a aa a a

// Độ dài từ cuối
const lastWordLength = (s: string) => s.trimEnd().split(' ').at(-1)!.length;
console.log(lastWordLength('  fly me   to   the moon  ')); // 4

// Tách camelCase
const splitCamel = (s: string) => s.replace(/(?<!^)[A-Z]/g, (c) => ' ' + c.toLowerCase());
console.log(splitCamel('HelloWorldAgain')); // Hello world again
```

#### Tiền tố chung dài nhất

**Đề bài:** Đoạn đầu giống nhau của mọi từ trong danh sách.

**Ý tưởng:** Giả sử tiền tố là cả từ đầu tiên, rồi cắt bớt từ cuối cho tới khi từ đang xét bắt đầu bằng nó.

**Độ phức tạp:** Xấu nhất `O(S·L)` với `S` là tổng số ký tự, `L` là độ dài từ đầu.

```ts
// Tiền tố chung dài nhất
function commonPrefix(words: string[]): string {
  if (words.length === 0) return '';
  let prefix = words[0];
  for (const w of words) while (!w.startsWith(prefix)) prefix = prefix.slice(0, -1);
  return prefix;
}
console.log(commonPrefix(['flower', 'flow', 'flight'])); // fl
```

#### Kiểm tra mật khẩu và username

**Đề bài:** Kiểm tra chuỗi theo một bộ quy tắc.

**Ý tưởng:** Mỗi quy tắc một regex, dễ đọc và dễ sửa hơn một regex khổng lồ. `^` và `$` buộc khớp toàn chuỗi.

**Độ phức tạp:** Đều `O(n)`.

```ts
// Mật khẩu mạnh: đặt '-' cuối lớp ký tự để không bị hiểu là khoảng
const isStrong = (p: string) =>
  p.length > 6 && /\d/.test(p) && /[a-z]/.test(p) && /[A-Z]/.test(p) && /[!@#$%^&*()+-]/.test(p);
console.log(isStrong('Abc123@'), isStrong('abc12345')); // true false

// Username: 4–25 ký tự, bắt đầu bằng chữ, không kết thúc bằng _
const isUsername = (s: string) => /^[A-Za-z]\w{2,23}[A-Za-z0-9]$/.test(s);
console.log(isUsername('u__hello_world123'), isUsername('_abc')); // true false
```

#### Dấu hỏi giữa hai số

**Đề bài:** Mọi cặp chữ số liên tiếp có tổng 10 phải cách nhau bởi đúng 3 dấu `?`, và phải có ít nhất một cặp như vậy.

**Ý tưởng:** Duyệt một lần, nhớ chữ số trước đó và đếm dấu `?` kể từ nó; chữ cái thì bỏ qua.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`.

```ts
// Giữa mỗi cặp chữ số có tổng 10 phải có đúng 3 dấu '?'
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

#### Ma trận chuyển vị

**Đề bài:** Đổi hàng thành cột.

**Ý tưởng:** Phần tử `[r][c]` chuyển sang `[c][r]`: mỗi cột cũ tạo thành một hàng mới.

**Độ phức tạp:** Thời gian và bộ nhớ `O(rows × cols)`.

```ts
// Ma trận chuyển vị
const transpose = (m: number[][]) => m[0].map((_, col) => m.map((row) => row[col]));
console.log(JSON.stringify(transpose([[2, 3], [1, 2], [3, 4]]))); // [[2,1,3],[3,2,4]]
```

#### Cấp số cộng và dãy đơn điệu

**Đề bài:** Cấp số cộng: hiệu hai phần tử liền nhau không đổi. Đơn điệu: không tăng hoặc không giảm suốt dãy.

**Ý tưởng:** So từng phần tử với phần tử trước; `every` dừng ngay khi gặp vi phạm.

**Độ phức tạp:** Thời gian `O(n)`.

```ts
// Cấp số cộng và đơn điệu
const isArithmetic = (a: number[]) => a.every((x, i) => i < 2 || x - a[i - 1] === a[1] - a[0]);
const isMonotonic = (a: number[]) =>
  a.every((x, i) => i === 0 || x >= a[i - 1]) || a.every((x, i) => i === 0 || x <= a[i - 1]);
console.log(isArithmetic([2, 4, 6, 8]), isMonotonic([1, 2, 4, 3])); // true false
```

#### Tìm các đỉnh

**Đề bài:** Chỉ số các phần tử lớn hơn cả hàng xóm hai bên.

**Ý tưởng:** Coi phần tử ngoài biên là `-Infinity` để hai đầu mảng không cần xử lý riêng.

**Độ phức tạp:** Thời gian `O(n)`.

```ts
// Chỉ số các đỉnh (lớn hơn hàng xóm), kể cả hai đầu
const peaks = (a: number[]) =>
  a.flatMap((x, i) => (x > (a[i - 1] ?? -Infinity) && x > (a[i + 1] ?? -Infinity) ? [i] : []));
console.log(peaks([30, 10, 20, 15, 2, 23, 90, 67, 70]).join()); // 0,2,6,8
```

#### Mua bán cổ phiếu một lần

**Đề bài:** Cho giá theo ngày; lãi lớn nhất khi mua trước, bán sau.

**Ý tưởng:** Tại mỗi ngày, lãi tốt nhất nếu bán hôm nay là giá hôm nay trừ giá thấp nhất từ trước đến giờ.

**Độ phức tạp:** Thời gian `O(n)`, bộ nhớ `O(1)`.

```ts
// Lãi lớn nhất khi mua một lần, bán một lần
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

#### Cộng một vào số dạng mảng

**Đề bài:** Số rất lớn được cho dưới dạng mảng chữ số; cộng thêm 1.

**Ý tưởng:** Đi từ hàng đơn vị: chữ số nhỏ hơn 9 thì tăng và dừng; bằng 9 thì thành 0 và nhớ sang trái.

**Độ phức tạp:** Thời gian `O(n)`.

```ts
// Cộng 1 vào số biểu diễn bằng mảng chữ số (không đổi sang number vì tràn)
function plusOne(d: number[]): number[] {
  const out = [...d];
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i] < 9) { out[i]++; return out; }
    out[i] = 0;
  }
  return [1, ...out];
}
console.log(plusOne([1, 9, 9]).join()); // 2,0,0
```

#### Mã hoá Affine

**Đề bài:** Mã hoá mỗi chữ cái bằng `(a·x + b) mod 26` và giải mã lại.

**Ý tưởng:** Giải mã là `a⁻¹·(y − b) mod 26`. Nghịch đảo `a⁻¹` chỉ tồn tại khi `a` nguyên tố cùng nhau với 26.

**Độ phức tạp:** Thời gian `O(n)`.

```ts
// Mã Affine: E(x) = (a·x + b) mod 26, giải mã cần nghịch đảo của a
const A = 65;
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
