---
title: "Sắp xếp và tìm kiếm"
status: done
---

# Sắp xếp và tìm kiếm

> [!summary] Tóm tắt
> - Trong dự án dùng `sort` / `toSorted` có sẵn và **luôn truyền hàm so sánh** cho số, vì mặc định so sánh theo chuỗi UTF-16.
> - `O(n²)`: bubble, selection, insertion. `O(n log n)`: merge, quick, heap. Quick sort nhanh nhờ partition, nhưng pivot chọn tệ thì suy biến thành `O(n²)`.
> - Mảng đã sắp xếp thì tìm bằng **binary search** `O(log n)`. Điều kiện duy nhất là mảng phải đã sắp xếp, và bẫy phổ biến là tràn chỉ số khi tính điểm giữa.
> - **Stable** nghĩa là hai phần tử bằng nhau giữ nguyên thứ tự ban đầu. `Array.prototype.sort` trong JavaScript là stable từ ES2019.

## 1. So sánh các thuật toán

| Thuật toán | Tốt nhất | Trung bình | Xấu nhất | Bộ nhớ | Ổn định |
|---|---|---|---|---|---|
| Bubble (có cờ dừng) | `O(n)` | `O(n²)` | `O(n²)` | `O(1)` | Có |
| Selection | `O(n²)` | `O(n²)` | `O(n²)` | `O(1)` | Không |
| Insertion | `O(n)` | `O(n²)` | `O(n²)` | `O(1)` | Có |
| Merge | `O(n log n)` | `O(n log n)` | `O(n log n)` | `O(n)` | Có |
| Quick (pivot ngẫu nhiên) | `O(n log n)` | `O(n log n)` | `O(n²)` | `O(log n)` kỳ vọng, `O(n)` xấu nhất | Không |
| Heap | `O(n log n)` | `O(n log n)` | `O(n log n)` | `O(1)` | Không |

**Ổn định (stable)**: hai phần tử bằng nhau giữ nguyên thứ tự ban đầu. Tính chất này không phải chi tiết thừa. Khi sắp xếp danh sách đơn hàng theo ngày rồi theo khách hàng, phải dùng stable sort để thứ tự ngày còn giữ nguyên trong từng khách. Bảng trên có thể gây hiểu nhầm rằng thuật toán `O(n²)` luôn chậm hơn `O(n log n)`. Thực tế với `n` nhỏ, hằng số của insertion sort rất thấp và nó thường nhanh hơn merge sort, mục 6 giải thích lý do.

Vì sao không có sắp xếp dựa trên so sánh nào nhanh hơn `O(n log n)` trong trường hợp xấu nhất? Mỗi phép so sánh chỉ chia tập các hoán vị còn khả năng thành hai phần. Có `n!` hoán vị đầu vào và cây quyết định phải có ít nhất `n!` lá, nên độ cao tối thiểu là `log₂(n!) ≈ n log₂ n`. Đây là cận dưới lý thuyết cho sắp xếp dựa trên so sánh, và merge sort hay heap sort đạt đúng bậc đó. Muốn nhanh hơn phải dùng thông tin ngoài phép so sánh, như counting sort khi khoá là số nguyên nhỏ.

## 2. Xem thuật toán chạy

```demo
sorting
```

## 3. Cài đặt và cách từng thuật toán hoạt động

### Bubble sort

Bubble sort đi qua mảng nhiều lượt. Mỗi lượt so từng cặp liền kề và đổi chỗ nếu cặp sai thứ tự, nên phần tử lớn nhất "nổi" lên cuối sau lượt đầu. Sau lượt thứ `k`, `k` phần tử cuối đã đúng vị trí và không cần xét lại. Cờ `swapped` cho phép dừng sớm: nếu một lượt không đổi chỗ nào thì mảng đã sắp xếp.

```ts
function bubbleSort(a: number[]): number[] {
  for (let end = a.length - 1; end > 0; end--) {
    let swapped = false;                       // khai báo TRONG vòng ngoài
    for (let i = 0; i < end; i++) {
      if (a[i] > a[i + 1]) {                   // '>' nghiêm ngặt: bằng nhau thì không đổi chỗ
        [a[i], a[i + 1]] = [a[i + 1], a[i]];
        swapped = true;                        // chỉ đặt khi có đổi chỗ
      }
    }
    if (!swapped) break;
  }
  return a;
}
console.log(bubbleSort([2, 5, 7, 9, 1, 4]).join()); // 1,2,4,5,7,9
```

Trace `[5, 1, 4, 2, 8]`, đã tính bằng cách chạy thực tế:

```text
lượt end=4: [5,1,4,2,8] → [1,4,2,5,8]   3 lần đổi (5 nổi lên vị trí 3)
lượt end=3: [1,4,2,5,8] → [1,2,4,5,8]   1 lần đổi
lượt end=2: [1,2,4,5,8] không đổi      → dừng
tổng: 9 phép so sánh, 4 lần đổi
```

Trường hợp tốt nhất `O(n)` xảy ra khi mảng đã sắp xếp: một lượt duy nhất với `n − 1` so sánh rồi dừng nhờ cờ. Nếu bỏ cờ, bubble sort luôn tốn `n(n−1)/2` so sánh. Thuật toán ổn định vì chỉ đổi chỗ khi `a[i] > a[i+1]` nghiêm ngặt, nên hai phần tử bằng nhau không bao giờ bị hoán đổi vị trí tương đối. Trong thực tế bubble sort hiếm khi là lựa chọn đúng, nhưng nó minh họa rõ nguyên lý "đổi chỗ cặp sai thứ tự" mà nhiều thuật toán khác dựa vào.

### Selection sort

Selection sort tìm phần tử nhỏ nhất trong phần chưa sắp xếp rồi đổi nó với vị trí đầu của phần đó. Số phép so sánh luôn là `n(n−1)/2` vì không có cách nào biết mảng đã sắp xếp mà không so sánh hết. Ưu điểm là số lần đổi chỗ tối đa `n − 1`, hữu ích khi thao tác ghi đắt, ví dụ ghi vào flash.

```ts
function selectionSort(a: number[]): number[] {
  for (let i = 0; i < a.length - 1; i++) {
    let min = i;
    for (let j = i + 1; j < a.length; j++) if (a[j] < a[min]) min = j;  // '<' là tăng dần
    [a[i], a[min]] = [a[min], a[i]];
  }
  return a;
}
console.log(selectionSort([3, 1, 6, 9, 2, 7]).join()); // 1,2,3,6,7,9
```

Trace `[3, 1, 6, 9, 2, 7]`: `i=0` chọn `1` đổi với `3` được `[1,3,6,9,2,7]`; `i=1` chọn `2` được `[1,2,6,9,3,7]`; `i=2` chọn `3` được `[1,2,3,9,6,7]`; `i=3` chọn `6` được `[1,2,3,6,9,7]`; `i=4` chọn `7` được `[1,2,3,6,7,9]`.

Selection sort không ổn định vì một lần đổi chỗ có thể nhảy qua phần tử bằng nhau ở giữa. Lấy các bản ghi `[khoá, nhãn]` là `[2a, 1b, 2c, 1d, 2e]` và sắp theo khoá. Ở `i=0`, phần tử nhỏ nhất đầu tiên là `1b`, đổi với `2a` được `[1b, 2a, 2c, 1d, 2e]`. Ở `i=1`, phần tử nhỏ nhất là `1d` nằm ở vị trí `3`, đổi với `2a` được `[1b, 1d, 2c, 2a, 2e]`. Lần đổi này đưa `2a` vượt qua `2c`, nên thứ tự của ba bản ghi khoá `2` thành `c, a, e`. Kết quả là `bdcae`, còn stable sort cho `bdace`.

### Insertion sort

Insertion sort giữ phần đầu luôn đã sắp xếp và chèn từng phần tử mới vào đúng vị trí bằng cách đẩy các phần tử lớn hơn sang phải. Chi phí của nó tỉ lệ với số **inversion**, tức số cặp `(i, j)` với `i < j` nhưng `a[i] > a[j]`. Mỗi lần đẩy một phần tử sang phải là giảm một inversion, nên tổng số lần đẩy đúng bằng số inversion. Mảng gần sắp xếp có ít inversion, nên insertion sort đạt `O(n + số inversion)`.

```ts
function insertionSort(a: number[]): number[] {
  for (let i = 1; i < a.length; i++) {
    const key = a[i];
    let j = i - 1;
    for (; j >= 0 && a[j] > key; j--) a[j + 1] = a[j];   // '>' nghiêm ngặt giữ tính ổn định
    a[j + 1] = key;
  }
  return a;
}
console.log(insertionSort([4, 1, 2, 6, 8, 9, 3]).join()); // 1,2,3,4,6,8,9
```

Trace `[4, 3, 1, 2]`. Với `i=1`, `key=3` đẩy `4` sang phải, được `[3,4,1,2]` với 1 lần đẩy. Với `i=2`, `key=1` đẩy `4` và `3`, được `[1,3,4,2]` với 2 lần đẩy. Với `i=3`, `key=2` đẩy `4` và `3`, được `[1,2,3,4]` với 2 lần đẩy. Tổng cộng 5 lần đẩy, đúng bằng 5 inversion của `[4,3,1,2]`: `(4,3)`, `(4,1)`, `(4,2)`, `(3,1)`, `(3,2)`.

Tính ổn định đến từ điều kiện `a[j] > key` nghiêm ngặt. Phần tử bằng `key` không bị đẩy qua `key`, nên phần tử đến trước giữ vị trí trước. Trường hợp tốt nhất `O(n)` khi mảng đã sắp xếp vì vòng trong không chạy lần nào. Vì overhead thấp và không cấp phát bộ nhớ, nhiều thư viện dùng insertion sort cho các đoạn con ngắn trong thuật toán lớn hơn.

### Merge sort

Merge sort chia mảng làm đôi cho đến khi mỗi đoạn có một phần tử, và một phần tử luôn đã sắp xếp. Sau đó nó trộn hai đoạn đã sắp xếp: so sánh đầu hai đoạn, lấy phần tử nhỏ hơn, lặp cho đến khi một đoạn hết. Với `n` phần tử, cây recursion có `⌈log₂ n⌉` tầng và mỗi tầng trộn tổng cộng `n` phần tử, nên thời gian là `O(n log n)` trong mọi trường hợp. Chính sự ổn định về thời gian này là điểm mạnh của merge sort so với quick sort.

```mermaid
flowchart TD
    A["[5,2,4,1]"] --> B["[5,2]"] & C["[4,1]"]
    B --> D["[5]"] & E["[2]"]
    C --> F["[4]"] & G["[1]"]
    D & E --> H["[2,5]"]
    F & G --> I["[1,4]"]
    H & I --> J["[1,2,4,5]"]
```

```ts
function mergeSort(a: number[]): number[] {
  if (a.length <= 1) return a;
  const mid = a.length >> 1;
  const l = mergeSort(a.slice(0, mid)), r = mergeSort(a.slice(mid));
  const out: number[] = [];
  let i = 0, j = 0;
  while (i < l.length && j < r.length) out.push(l[i] <= r[j] ? l[i++] : r[j++]);  // '<=' để ổn định
  return out.concat(l.slice(i), r.slice(j));
}
console.log(mergeSort([3, 6, -1, 8, 2, 4, 9, -4, 11]).join()); // -4,-1,2,3,4,6,8,9,11
```

Bước trộn trong mảng mẫu: trộn `[2,5]` với `[1,4]`. Ban đầu hai pointer ở `2` và `1`. Lấy `1` từ bên phải, còn `[1]`. Lấy `2` từ bên trái, còn `[1,2]`. Lấy `4` từ bên phải, còn `[1,2,4]`. Bên phải đã hết nên phần `[5]` còn lại của bên trái được nối vào, cho `[1,2,4,5]`.

Tính ổn định nằm ở `l[i] <= r[j]`: khi hai giá trị bằng nhau, phần tử bên trái, tức phần tử đến trước trong mảng gốc, được lấy trước. Đổi thành `<` sẽ phá tính ổn định mà không làm sai thứ tự giá trị.

Đoạn code trên dùng `slice` và `concat` để dễ đọc, nên mỗi tầng tạo mảng mới. Tổng bộ nhớ cấp phát tạm vẫn là `O(n log n)` theo thời gian nhưng chỉ `O(n)` tại một thời điểm cho các mảng đang sống. Bản tối ưu dùng một mảng phụ và trộn tại chỗ theo chỉ số, nên bộ nhớ phụ là `O(n)` rõ ràng hơn và ít áp lực GC.

### Quick sort

Quick sort chọn một **pivot**, sắp các phần tử nhỏ hơn pivot sang trái và lớn hơn sang phải, rồi đặt pivot vào đúng vị trí. Bước sắp này gọi là partition. Sau một partition, pivot đã đứng đúng chỗ, và hai bên được sắp xếp độc lập bằng recursion. Khác với merge sort, công việc nằm trong partition chứ không nằm trong bước trộn.

Đoạn code dưới đây dùng partition Lomuto. Pivot được đưa về cuối, pointer `store` đánh dấu vị trí tiếp theo dành cho phần tử nhỏ hơn pivot, và mỗi phần tử nhỏ hơn pivot được hoán vị về phía `store`. Cuối cùng pivot được đổi với `a[store]`.

```ts
function quickSort(a: number[], lo = 0, hi = a.length - 1): number[] {
  if (lo >= hi) return a;
  const p = lo + Math.floor(Math.random() * (hi - lo + 1));   // pivot ngẫu nhiên tránh O(n²) trên đầu vào đặc biệt
  [a[p], a[hi]] = [a[hi], a[p]];
  let store = lo;
  for (let i = lo; i < hi; i++) if (a[i] < a[hi]) { [a[i], a[store]] = [a[store], a[i]]; store++; }
  [a[store], a[hi]] = [a[hi], a[store]];
  quickSort(a, lo, store - 1);
  quickSort(a, store + 1, hi);
  return a;
}
console.log(quickSort([3, 6, -1, 8, 2, 4]).join()); // -1,2,3,4,6,8
```

Để trace có thể lặp lại, ví dụ dưới đây dùng pivot là phần tử cuối thay vì ngẫu nhiên, còn phần partition giữ nguyên. Với `[3, 6, -1, 8, 2, 4]`, pivot ban đầu là `4`. Quét qua các phần tử nhỏ hơn `4` là `3`, `-1`, `2` và đưa chúng về đầu, `store` dừng ở vị trí `3`. Đổi pivot với `a[3] = 8` cho `[3, -1, 2, 4, 6, 8]`, với `4` ở đúng vị trí cuối cùng. Bên trái `[3, -1, 2]` có pivot `2`, sau partition thành `[-1, 2, 3]`. Bên phải `[6, 8]` có pivot `8`, và `6` nhỏ hơn nên `store` dừng ở vị trí `5`, kết quả không đổi. Mảng cuối cùng là `[-1, 2, 3, 4, 6, 8]`.

Thời gian của quick sort phụ thuộc hoàn toàn vào vị trí pivot sau partition. Nếu pivot chia đôi mảng, cây recursion có `log n` tầng và tổng là `O(n log n)`. Nếu pivot luôn là phần tử nhỏ nhất hoặc lớn nhất, một bên rỗng và bên kia có `n − 1` phần tử, nên mỗi tầng chỉ loại một phần tử và tổng là `n + (n−1) + ... = O(n²)`.

Đây chính là lý do pivot đầu hoặc pivot cuối thất bại trên mảng đã sắp xếp. Với mảng `0..n−1` và pivot cuối, pivot luôn là phần tử lớn nhất nên mọi phần tử đều nhỏ hơn và đứng bên trái, bên phải rỗng. Phép đo trong môi trường này với `n = 1000`:

| Chiến lược pivot | Số phép so sánh | Độ sâu recursion |
|---|---|---|
| Đầu hoặc cuối, mảng đã sắp xếp | 499.500 (= n(n−1)/2) | 1000 |
| Giữa, mảng đã sắp xếp | 7.987 | 10 |
| Ngẫu nhiên, mảng ngẫu nhiên (một lần chạy) | 10.979 | 20 |
| Cuối, mảng toàn phần tử bằng nhau | 499.500 | 1000 |

Hai hàng cuối cho thấy một bẫy khác của partition Lomuto với so sánh nghiêm ngặt `<`. Khi mọi phần tử bằng nhau, không có phần tử nào được coi là nhỏ hơn pivot, nên bên trái luôn rỗng và độ phức tạp là `O(n²)`. Cách khắc phục thường dùng là partition ba chiều (Dutch national flag), gom các phần tử bằng pivot vào giữa và không recursion vào chúng. Thêm một hệ quả là độ sâu recursion có thể bằng `n`. Với mảng đã sắp xếp `n = 20.000`, cấu hình pivot đầu trong môi trường đo đã tràn call stack, đúng với cơ chế ở bài recursion. Nên recursion vào đoạn nhỏ hơn trước và lặp đoạn lớn hơn để giới hạn độ sâu ở `O(log n)`.

Quick sort không ổn định vì partition hoán đổi các phần tử ở xa nhau. Với cùng bản ghi `[2a, 1b, 2c, 1d, 2e]` và partition Lomuto dùng pivot cuối, kết quả là `dbeca`. Hai bản ghi khoá `1` đảo thứ tự từ `b, d` thành `d, b`, và ba bản ghi khoá `2` đảo từ `a, c, e` thành `e, c, a`. Nguyên nhân là phần tử đến trước có thể bị hoán đổi sang phía bên kia pivot rồi cách xa phần tử bằng nó.

### Heap sort

Heap sort dựa trên **binary heap**: một cây nhị phân gần đầy được lưu trong mảng, mỗi nút lớn hơn hoặc bằng các con. Trong mảng 0-based, con trái của `i` là `2i + 1`, con phải là `2i + 2`, và cha là `⌊(i − 1)/2⌋`. Thuật toán gồm hai pha. Pha đầu dựng max-heap từ dưới lên bằng cách gọi `siftDown` cho mọi nút không phải lá, từ nút cha cuối cùng về gốc. Pha sau lặp: đổi gốc (phần tử lớn nhất) với phần tử cuối vùng chưa sắp xếp, thu nhỏ heap đi một, rồi `siftDown` gốc mới.

```ts
function heapSort(a: number[]): number[] {
  const siftDown = (i: number, size: number) => {
    for (;;) {
      let big = i;
      const l = 2 * i + 1, r = l + 1;
      if (l < size && a[l] > a[big]) big = l;
      if (r < size && a[r] > a[big]) big = r;
      if (big === i) return;
      [a[i], a[big]] = [a[big], a[i]];
      i = big;
    }
  };
  for (let i = (a.length >> 1) - 1; i >= 0; i--) siftDown(i, a.length);  // dựng heap: O(n)
  for (let end = a.length - 1; end > 0; end--) {
    [a[0], a[end]] = [a[end], a[0]];                                       // max về vị trí đã sắp
    siftDown(0, end);
  }
  return a;
}
console.log(heapSort([3, 6, -1, 8, 2, 4]).join()); // -1,2,3,4,6,8
```

Trace pha dựng heap với `[3, 1, 6, 5, 2, 4]`. Ban đầu mảng chưa phải heap. Nút cha cuối là chỉ số `2`, giá trị `6` đã lớn hơn con `4`, không đổi. Nút `1` có giá trị `1`, con là `5` và `2`, đổi với `5` được `[3,5,6,1,2,4]`, rồi `1` xuống làm lá. Nút gốc `3` có con `5` và `6`, đổi với `6` được `[6,5,3,1,2,4]`, rồi `3` đi xuống vị trí `2` có con `4`, đổi tiếp được `[6,5,4,1,2,3]`. Đây là max-heap hợp lệ.

Sau khi dựng heap, một trình tự khác lặp lại `n − 1` lần. Mỗi lần gốc và phần tử cuối đổi chỗ, rồi sift giảm đi `log n`. Tổng thời gian là `O(n log n)` cả trong trường hợp xấu nhất, và dựng heap chỉ tốn `O(n)` vì phần lớn nút nằm gần lá, nên đi xuống ngắn. Heap sort chỉ dùng `O(1)` bộ nhớ phụ và không recursion, nhưng không ổn định vì đổi chỗ gốc với cuối có thể đưa một phần tử bằng nhau ra sau phần tử đến sau nó. Các truy cập `a[2i+1]` và `a[2i+2]` nhảy khắp mảng khi sift, nên thường được cho là ít thân thiện với cache hơn merge sort và quick sort với mảng lớn. Điểm này chưa đo trong phiên viết bài, nên hãy xem là nhận định để kiểm chứng thêm.

## 4. Sort có sẵn của JavaScript

```ts
console.log([10, 9, 1].toSorted().join());                 // 1,10,9
console.log([10, 9, 1].toSorted((a, b) => a - b).join());  // 1,9,10

const names = ['Đạt', 'An', 'Dũng'];
console.log(names.toSorted((a, b) => a.localeCompare(b, 'vi')).join()); // An,Dũng,Đạt
```

Mặc định `sort` chuyển mọi phần tử thành chuỗi rồi so sánh theo thứ tự đơn vị mã UTF-16. Vì vậy `10` đứng trước `9` vì ký tự `'1'` nhỏ hơn `'9'`. Đây là lỗi thường gặp nhất khi sắp xếp số, và hàm so sánh `(a, b) => a - b` là cách sửa. Với chuỗi tiếng Việt, so sánh UTF-16 đặt `'Đạt'` sau `'Dũng'` vì `'Đ'` có mã lớn hơn `'D'`, nhưng thứ tự từ điển tiếng Việt thì `Đ` đứng sau `D` và trước `E`, nên kết quả đúng hơn đến từ `localeCompare` với locale `'vi'`. Phép này dựa vào dữ liệu locale của ICU trong runtime, nên kết quả có thể khác nếu runtime không có đầy đủ ICU.

- `sort` thay đổi mảng gốc và trả về chính mảng đó. `toSorted` (ES2023) trả về bản sao, không thay đổi đầu vào.
- Từ ES2019, `Array.prototype.sort` được đặc tả là stable. Trước đó, mỗi engine tự quyết định.
- Thuật toán thực thi trong V8 (Node.js, Chrome) đã đổi. Trước V8 7.0 (Chrome 70), V8 dùng quick sort cho mảng dài và insertion sort cho mảng ngắn, nên sort không ổn định. Từ V8 7.0 V8 chuyển sang **TimSort**, một biến thể của merge sort kết hợp chạy đã sắp xếp sẵn (run) và galloping mode, và được đảm bảo stable. Căn cứ là bài blog của nhóm V8 công bố năm 2018 khi V8 7.0 ra mắt, theo trí nhớ của tôi; phiên viết bài này không mở lại trang nguồn để đối chiếu, nên chi tiết như kích thước run tối thiểu cần kiểm tra thêm trước khi trích dẫn.

## 5. Tìm kiếm

```ts
function linearSearch<T>(a: T[], x: T): number {          // O(n), không cần sắp xếp
  for (let i = 0; i < a.length; i++) if (a[i] === x) return i;
  return -1;
}
console.log(linearSearch([1, 2, 3], 6)); // -1
```

Linear search là lựa chọn đúng khi mảng không sắp xếp, hoặc khi chỉ tìm một lần rồi thôi. Nếu tìm nhiều lần trên cùng dữ liệu, chi phí sắp xếp `O(n log n)` một lần được khấu hao bằng `O(log n)` cho mỗi lần tìm, hoặc dùng `Map` / `Set` cho tra cứu `O(1)` trung bình.

### Binary search

```demo
binary-search
```

Binary search chỉ đúng khi mảng đã sắp xếp theo đúng thứ tự so sánh được dùng để tìm. Lý do là mỗi bước so sánh `a[m]` với `x` và loại bỏ nửa mảng mà `x` không thể nằm trong đó, và việc loại bỏ chỉ hợp lệ khi thứ tự toàn cục giữ đúng. Với mảng không sắp xếp, một phần tử có thể nằm ở nửa bị loại. Ví dụ `[1, 5, 2, 6, 3]` tìm `3`: `m = 2` có `a[2] = 2 < 3`, nên hàm bỏ nửa trái và chỉ còn `[6, 3]`. Tại `m = 3`, `a[3] = 6 > 3` nên bỏ nửa phải và kết thúc với `-1`, dù `3` nằm ở vị trí `4`. Đây là lỗi dạng "không báo lỗi", vì hàm trả về một giá trị hợp lệ về kiểu nhưng sai về nội dung.

```ts
function binarySearch(a: number[], x: number): number {
  let l = 0, r = a.length - 1;
  while (l <= r) {
    const m = l + ((r - l) >> 1);
    if (a[m] === x) return m;
    if (a[m] < x) l = m + 1;
    else r = m - 1;
  }
  return -1;
}
console.log(binarySearch([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 7)); // 6
```

Trace `[1, 3, 5, 7, 9, 11, 13, 15]` tìm `10`, không có trong mảng. Khoảng `[0, 7]` có `m = 3`, `a[3] = 7 < 10`, nên `l = 4`. Khoảng `[4, 7]` có `m = 5`, `a[5] = 11 > 10`, nên `r = 4`. Khoảng `[4, 4]` có `m = 4`, `a[4] = 9 < 10`, nên `l = 5`. Lúc này `l > r` và hàm trả về `-1`, sau ba lần thăm. Tìm `11` thì chỉ cần hai lần: `m = 3` rồi `m = 5` trúng.

Mỗi bước giảm khoảng tìm kiếm còn một nửa, nên tối đa `⌊log₂ n⌋ + 1` lần thăm. Tôi chọn `m = l + ((r − l) >> 1)` thay cho `⌊(l + r) / 2⌋` vì một lý do cụ thể. Trong JavaScript, `l + r` là số double và không tràn như `int32` ở Java hay C, nên bẫy tràn cổ điển không xảy ra với số phần tử dưới `2⁵³`. Nhưng toán tử `>>` chuyển toàn bộ toán hạng thành `int32`, và đây mới là bẫy thật sự của JavaScript. Ví dụ `(2³¹ − 2 + 2³¹ + 4) >> 1`, với tổng `2³² + 2`, cho `1` thay vì `2147483649`, vì phép dịch bit cắt số về 32 bit có dấu. Dạng `l + ((r − l) >> 1)` chỉ dịch `r − l`, luôn nhỏ hơn `2³¹` với mảng hợp lệ, nên an toàn.

Với chỉ số từ `2³⁰` trở lên, `(l + r) >> 1` đã có thể sai, vì tổng vượt `2³¹` và bị cắt. Mảng JavaScript có thể dài tới `2³²−1` theo đặc tả, nhưng bộ nhớ thực tế khiến trường hợp này hiếm. Dạng `l + ((r − l) >> 1)` không tốn thêm gì nên nên dùng nhất quán.

### Lower bound: vị trí đầu tiên ≥ x

Biến thể hữu ích nhất là lower bound: trả về vị trí đầu tiên có giá trị `≥ x`, hoặc `a.length` nếu không có. Đây là vị trí chèn để giữ mảng sắp xếp, và cũng là nền của đếm phần tử trùng. Điều kiện `a[m] < x` đẩy `l` lên, còn khi `a[m] ≥ x` thì `m` vẫn là ứng viên nên `r = m`, không phải `m − 1`. Khoảng nửa mở `[l, r)` nên khởi tạo `r = a.length`, và vòng lặp dừng khi `l === r`.

```ts
function lowerBound(a: number[], x: number): number {
  let l = 0, r = a.length;                       // r = length: khoảng nửa mở [l, r)
  while (l < r) {
    const m = l + ((r - l) >> 1);
    if (a[m] < x) l = m + 1;
    else r = m;                                  // a[m] >= x: m vẫn có thể là đáp án
  }
  return l;
}
console.log(lowerBound([1, 3, 5, 6], 7), lowerBound([1, 3, 5, 6], 5)); // 4 2
```

Trace `lowerBound([1, 3, 5, 6], 5)`: `[0, 4)` có `m = 2`, `a[2] = 5` không nhỏ hơn `5`, nên `r = 2`. `[0, 2)` có `m = 1`, `a[1] = 3 < 5`, nên `l = 2`. Khi `l = r = 2`, kết quả là `2`.

Upper bound là biến thể với `a[m] <= x`, trả về vị trí đầu tiên có giá trị `> x`. Hiệu `upperBound − lowerBound` là số phần tử bằng `x`, dùng được để đếm trong `O(log n)` mà không cần duyệt.

```ts
function upperBound(a: number[], x: number): number {
  let l = 0, r = a.length;
  while (l < r) {
    const m = l + ((r - l) >> 1);
    if (a[m] <= x) l = m + 1;
    else r = m;
  }
  return l;
}
console.log(upperBound([1, 2, 2, 2, 3], 2) - lowerBound([1, 2, 2, 2, 3], 2)); // 3
```

### Binary search trên đáp án

Ý tưởng mạnh hơn là dùng binary search không trên chỉ số mảng mà trên **không gian đáp án**, khi có một hàm kiểm tra đơn điệu: nếu `x` đủ thì mọi `x' > x` cũng đủ. Ví dụ: cần chia các kiện hàng theo thứ tự cho trước thành đúng `days` chuyến, mỗi chuyến không vượt quá `cap` kg. Tìm `cap` nhỏ nhất. Đáp án nằm trong `[max(w), sum(w)]`, và hàm `canShip(cap)` đơn điệu. Ta binary search trên `cap` rồi dùng kiểm tra tham lam để xác nhận.

```ts
function canShip(w: number[], days: number, cap: number): boolean {
  let d = 1, cur = 0;
  for (const x of w) {
    if (cur + x > cap) { d++; cur = 0; }
    cur += x;
  }
  return d <= days;
}
function minCap(w: number[], days: number): number {
  let lo = Math.max(...w), hi = w.reduce((s, x) => s + x, 0);
  while (lo < hi) {
    const m = lo + Math.floor((hi - lo) / 2);   // tổng trọng lượng có thể vượt int32, không dùng >>

    if (canShip(w, days, m)) hi = m;
    else lo = m + 1;
  }
  return lo;
}
console.log(minCap([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5)); // 15
```

Với `days = 5` và tổng là `55`, `minCap` tìm được `15`: chuyến đầu `1+2+3+4+5 = 15`, chuyến hai `6+7 = 13`, chuyến ba `8`, chuyến bốn `9`, chuyến năm `10`. Kiểm tra tham lam đúng vì hàng phải đi theo thứ tự cho trước: với `cap` cố định, cắt chuyến càng muộn càng tốt cho ra số chuyến ít nhất, vì mỗi chuyến chỉ mang sang chuyến sau phần còn lại của dãy. Độ phức tạp là `O(n log(Σw))`. Mẫu này lặp lại nhiều trong bài toán tối ưu, khi bài toán hỏi "giá trị nhỏ nhất thoả điều kiện" và điều kiện đó đơn điệu. Câu hỏi phỏng vấn bên dưới có ví dụ khác.

## 6. Lý do chọn thuật toán theo dữ liệu

Không có thuật toán nào tốt nhất cho mọi trường hợp, và việc chọn thường dựa trên bốn yếu tố. Kích thước quyết định nhiều nhất: với `n` vài chục, insertion sort thường thắng vì hằng số nhỏ và không có overhead recursion hay cấp phát, trong khi với `n` hàng triệu, `O(n log n)` mới có ý nghĩa. Tính gần sắp xếp cũng quan trọng vì insertion sort đạt `O(n + inversion)`, và TimSort trong V8 khai thác các đoạn đã sắp sẵn. Yêu cầu stable quyết định việc loại trừ selection, heap và quick sort khi cần giữ thứ tự tương đối, ví dụ sắp xếp đa cấp theo nhiều khoá. Cuối cùng là tài nguyên: merge sort cần `O(n)` bộ nhớ phụ, heap sort và insertion sort không cần. Nếu dữ liệu không nằm vừa trong bộ nhớ, bài toán chuyển sang external sort với chi phí đọc đĩa chi phối, không còn là so sánh phần tử.

## 7. Phần tử lớn thứ k

| Cách | Thời gian | Khi nào |
|---|---|---|
| Sort rồi lấy | `O(n log n)` | Đơn giản, thường là đủ |
| Min-heap kích thước k | `O(n log k)` | Dữ liệu đến dạng stream |
| Quickselect | `O(n)` trung bình | Cần nhanh, được sửa mảng |

Quickselect dùng đúng partition của quick sort nhưng chỉ recursion vào một bên, bên chứa vị trí `k` sau khi pivot đã đứng đúng chỗ. Vì chỉ một bên được xử lý, tổng công việc là `n + n/2 + n/4 + ...`, tức `O(n)` kỳ vọng. Trường hợp xấu nhất vẫn là `O(n²)` với pivot tệ, nên cần pivot ngẫu nhiên khi dữ liệu không tin cậy.

```ts
const kthLargest = (a: number[], k: number) => a.toSorted((x, y) => y - x)[k - 1];
console.log(kthLargest([8, 4, 1, -3, 9, 10, 42, 6, 12], 3)); // 10
```

Với mảng `[8, 4, 1, -3, 9, 10, 42, 6, 12]` sắp giảm dần là `[42, 12, 10, 9, 8, 6, 4, 1, -3]`, phần tử thứ ba là `10`. Phiên bản sort này tốn `O(n log n)` nhưng là chuẩn để so sánh với hai cách còn lại.

## Câu hỏi phỏng vấn

> [!question]- Khi nào insertion sort tốt hơn merge sort?
> Khi mảng nhỏ hoặc gần như đã sắp xếp. Insertion sort không cấp phát bộ nhớ phụ, mỗi bước chỉ là vài phép so sánh và dịch chuyển liền kề nên hiệu quả với cache, còn merge sort cấp và sao chép mảng ở mỗi tầng. Với mảng đã sắp xếp, insertion sort chỉ mất `n − 1` so sánh, trong khi merge sort vẫn tốn `O(n log n)` vì luôn chia đôi.

> [!question]- Binary search còn dùng ở đâu ngoài mảng?
> "Tìm trên đáp án": khi có hàm kiểm tra đơn điệu (sai, sai, đúng, đúng), ví dụ tìm sức chứa nhỏ nhất đủ chở hết hàng trong k ngày như mục 5. `git bisect` cũng là binary search trên lịch sử commit, với giả định mọi commit trước điểm lỗi đều tốt và mọi commit từ điểm lỗi trở đi đều lỗi.
