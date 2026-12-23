---
title: "Sắp xếp và tìm kiếm"
status: done
---

# Sắp xếp và tìm kiếm

> [!summary] Tóm tắt 30 giây
> - Trong dự án dùng `sort` / `toSorted` có sẵn và **luôn truyền hàm so sánh** cho số.
> - `O(n²)`: bubble, selection, insertion. `O(n log n)`: merge, quick, heap.
> - Mảng đã sắp xếp thì tìm bằng **binary search** `O(log n)`.

## 1. So sánh các thuật toán

| Thuật toán | Tốt nhất | Trung bình | Xấu nhất | Bộ nhớ | Ổn định |
|---|---|---|---|---|---|
| Bubble (có cờ dừng) | `O(n)` | `O(n²)` | `O(n²)` | `O(1)` | Có |
| Selection | `O(n²)` | `O(n²)` | `O(n²)` | `O(1)` | Không |
| Insertion | `O(n)` | `O(n²)` | `O(n²)` | `O(1)` | Có |
| Merge | `O(n log n)` | `O(n log n)` | `O(n log n)` | `O(n)` | Có |
| Quick | `O(n log n)` | `O(n log n)` | `O(n²)` | `O(log n)` trung bình | Không |
| Heap | `O(n log n)` | `O(n log n)` | `O(n log n)` | `O(1)` | Không |

**Ổn định (stable)**: hai phần tử bằng nhau giữ nguyên thứ tự ban đầu.

## 2. Xem thuật toán chạy

```demo
sorting
```

## 3. Cài đặt (tăng dần)

### Bubble sort

Đẩy phần tử lớn nhất về cuối sau mỗi lượt.

```ts
function bubbleSort(a: number[]): number[] {
  for (let end = a.length - 1; end > 0; end--) {
    let swapped = false;                       // khai báo TRONG vòng ngoài
    for (let i = 0; i < end; i++) {
      if (a[i] > a[i + 1]) {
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

### Selection sort

Chọn phần tử nhỏ nhất của phần còn lại đưa lên đầu.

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

### Insertion sort

Chèn từng phần tử vào đúng chỗ trong phần đã sắp. Rất nhanh với mảng nhỏ hoặc gần sắp xong.

```ts
function insertionSort(a: number[]): number[] {
  for (let i = 1; i < a.length; i++) {
    const key = a[i];
    let j = i - 1;
    for (; j >= 0 && a[j] > key; j--) a[j + 1] = a[j];
    a[j + 1] = key;
  }
  return a;
}
console.log(insertionSort([4, 1, 2, 6, 8, 9, 3]).join()); // 1,2,3,4,6,8,9
```

### Merge sort

Chia đôi cho đến khi còn một phần tử (đã coi là sắp xếp), rồi trộn từng cặp mảng con đã sắp xếp lại với nhau. Có `log n` tầng, mỗi tầng trộn tốn `O(n)`.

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

### Quick sort

Chọn một **pivot**, dồn các phần tử nhỏ hơn sang trái, đặt pivot vào giữa, rồi đệ quy hai bên. Pivot được đặt đúng chỗ ngay sau mỗi lượt; chọn pivot tệ liên tục thì suy biến thành `O(n²)`.

```ts
function quickSort(a: number[], lo = 0, hi = a.length - 1): number[] {
  if (lo >= hi) return a;
  const p = lo + Math.floor(Math.random() * (hi - lo + 1));   // pivot ngẫu nhiên tránh O(n²)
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

## 4. Sort có sẵn của JavaScript

```ts
console.log([10, 9, 1].toSorted().join()); // 1,10,9
console.log([10, 9, 1].toSorted((a, b) => a - b).join()); // 1,9,10

const names = ['Đạt', 'An', 'Dũng'];
console.log(names.toSorted((a, b) => a.localeCompare(b, 'vi')).join()); // An,Dũng,Đạt
```

- Mặc định so sánh theo **chuỗi**.
- `sort` đổi mảng gốc; `toSorted` trả bản mới.
- Từ ES2019, `sort` được đảm bảo ổn định.

## 5. Tìm kiếm

```ts
function linearSearch<T>(a: T[], x: T): number {          // O(n), không cần sắp xếp
  for (let i = 0; i < a.length; i++) if (a[i] === x) return i;
  return -1;
}
console.log(linearSearch([1, 2, 3], 6)); // -1
```

### Binary search

```demo
binary-search
```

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

### Lower bound: vị trí đầu tiên ≥ x

Biến thể hữu ích nhất: dùng cho vị trí chèn, đếm phần tử trùng.

```ts
function lowerBound(a: number[], x: number): number {
  let l = 0, r = a.length;               // r = length, không phải length - 1
  while (l < r) {
    const m = (l + r) >> 1;
    if (a[m] < x) l = m + 1;
    else r = m;
  }
  return l;
}
console.log(lowerBound([1, 3, 5, 6], 7), lowerBound([1, 3, 5, 6], 5)); // 4 2
console.log(lowerBound([1, 2, 2, 2, 3], 3) - lowerBound([1, 2, 2, 2, 3], 2)); // 3
```

## 6. Phần tử lớn thứ k

| Cách | Thời gian | Khi nào |
|---|---|---|
| Sort rồi lấy | `O(n log n)` | Đơn giản, thường là đủ |
| Min-heap kích thước k | `O(n log k)` | Dữ liệu đến dạng stream |
| Quickselect | `O(n)` trung bình | Cần nhanh, được sửa mảng |

```ts
const kthLargest = (a: number[], k: number) => a.toSorted((x, y) => y - x)[k - 1];
console.log(kthLargest([8, 4, 1, -3, 9, 10, 42, 6, 12], 3)); // 10
```

## Câu hỏi phỏng vấn

> [!question]- Khi nào insertion sort tốt hơn merge sort?
> Mảng nhỏ hoặc gần như đã sắp xếp: chi phí hằng số thấp, không cấp thêm bộ nhớ. Nhiều thư viện dùng nó cho đoạn con ngắn.

> [!question]- Binary search còn dùng ở đâu ngoài mảng?
> "Tìm trên đáp án": khi có hàm kiểm tra đơn điệu (sai, sai, đúng, đúng), ví dụ tìm sức chứa nhỏ nhất đủ chở hết hàng trong k ngày. `git bisect` cũng là binary search.
