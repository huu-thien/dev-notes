---
title: "Big O: đánh giá độ phức tạp"
status: done
---

# Big O: đánh giá độ phức tạp

> [!summary] Tóm tắt 30 giây
> - Big O mô tả thời gian hoặc bộ nhớ **tăng thế nào** khi input lớn lên.
> - Bỏ hằng số và số hạng nhỏ: `3n² + 10n + 5` là `O(n²)`.
> - Đổi bộ nhớ lấy tốc độ bằng `Map`/`Set` là cách tối ưu hay gặp nhất.

## 1. Các bậc thường gặp

| Big O | Tên | n = 1.000 | n = 1.000.000 | Ví dụ |
|---|---|---|---|---|
| `O(1)` | Hằng số | 1 | 1 | Đọc `arr[i]`, `map.get` |
| `O(log n)` | Logarit | ~10 | ~20 | Binary search |
| `O(n)` | Tuyến tính | 1.000 | 10⁶ | Duyệt mảng |
| `O(n log n)` | | ~10.000 | ~2 × 10⁷ | Merge sort |
| `O(n²)` | Bình phương | 10⁶ | 10¹² | Hai vòng lặp lồng nhau |
| `O(2ⁿ)` | Mũ | ~10³⁰⁰ | không tưởng | Duyệt mọi tập con |
| `O(n!)` | Giai thừa | | | Mọi hoán vị |

Quy ước ước lượng: máy làm khoảng 10⁸ phép đơn giản mỗi giây. Với `n = 10⁵`, lời giải `O(n²)` (10¹⁰ phép) là quá chậm.

## 2. Cách đếm

```ts
function example(a: number[], b: number[]) {
  for (const x of a) console.log(x);          // O(n)
  for (const y of b) console.log(y);          // O(m)   → nối tiếp thì CỘNG
  for (const x of a)
    for (const y of b) console.log(x, y);     // O(n·m) → lồng nhau thì NHÂN
}
// Tổng: O(n·m). Hai input khác nhau thì dùng hai biến khác nhau.
```

```ts
// Mỗi bước chia đôi → O(log n)
let steps = 0;
for (let n = 1024; n > 1; n = Math.floor(n / 2)) steps++;
console.log(steps); // 10
```

## 3. Chi phí ẩn của hàm có sẵn

| Lệnh | Độ phức tạp |
|---|---|
| `push`, `pop` | `O(1)` amortized |
| `shift`, `unshift` | `O(n)` vì phải dời mọi phần tử |
| `includes`, `indexOf`, `find` | `O(n)` |
| `splice` | `O(n)` |
| `slice`, spread `[...a]`, `concat` | `O(n)` |
| `sort` | `O(n log n)` |
| `Map`/`Set`: `get`, `has`, `set` | Trung bình `O(1)` |

```ts
// ❌ O(n·m): includes nằm trong vòng lặp
const slow = (a: number[], b: number[]) => a.filter((x) => b.includes(x));

// ✅ O(n + m)
const fast = (a: number[], b: number[]) => {
  const set = new Set(b);
  return a.filter((x) => set.has(x));
};
console.log(fast([4, 9, 5], [9, 4, 9, 8]).join()); // 4,9
```

## 4. Độ phức tạp bộ nhớ

Chỉ tính phần **cấp thêm**, kể cả call stack của đệ quy.

| Cách làm | Thời gian | Bộ nhớ |
|---|---|---|
| Đảo mảng tại chỗ bằng hai con trỏ | `O(n)` | `O(1)` |
| `[...arr].reverse()` | `O(n)` | `O(n)` |
| Đệ quy sâu `n` tầng | `O(n)` | `O(n)` stack |

## 5. Best, average, worst và amortized

- **Worst case** là thứ thường được nói tới khi không nêu gì thêm.
- **Amortized**: `push` thỉnh thoảng phải cấp mảng lớn hơn và chép sang, nhưng tính trung bình trên nhiều lần vẫn là `O(1)`.

## 6. Quy trình giải một bài

1. Hỏi lại đề: kích thước input, có số âm không, có trùng không, mảng đã sắp xếp chưa.
2. Viết ví dụ và trường hợp biên: rỗng, một phần tử, toàn giống nhau.
3. Nói lời giải thô trước và độ phức tạp của nó.
4. Tìm phần việc bị lặp: dùng `Map`, hai con trỏ, cửa sổ trượt, sắp xếp trước…
5. Code, rồi tự chạy tay với ví dụ.

| Thấy trong đề | Nghĩ tới |
|---|---|
| Mảng đã sắp xếp | Binary search, hai con trỏ |
| Đoạn liên tiếp dài nhất/ngắn nhất | Cửa sổ trượt |
| Tổng đoạn `[l, r]` nhiều lần | Mảng cộng dồn |
| Đếm, tìm trùng, tìm cặp | `Map` / `Set` |
| Ghép cặp ngoặc, "phần tử lớn hơn kế tiếp" | Stack |
| Chia bài toán thành bài con giống nhau | Đệ quy, quy hoạch động |
