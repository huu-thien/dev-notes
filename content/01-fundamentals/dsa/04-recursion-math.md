---
title: "Đệ quy và toán cơ bản"
status: done
---

# Đệ quy và toán cơ bản

> [!summary] Tóm tắt 30 giây
> - Đệ quy cần **điều kiện dừng** và **bước thu nhỏ** tiến về điều kiện đó.
> - Bài con bị tính lặp thì **ghi nhớ** (memo) hoặc tính từ dưới lên.
> - JavaScript thực tế không tối ưu tail call: đệ quy quá sâu sẽ tràn stack.

## 1. Cấu trúc một hàm đệ quy

```ts
function factorial(n: number): number {
  if (n <= 1) return 1;                 // điều kiện dừng
  return n * factorial(n - 1);          // thu nhỏ
}
console.log(factorial(7)); // 5040
```

```mermaid
flowchart TD
    A["factorial(3)"] --> B["3 × factorial(2)"] --> C["2 × factorial(1)"] --> D["1"]
```

Code **trước** lời gọi đệ quy chạy lúc đi xuống, code **sau** chạy lúc quay lên:

```ts
const log: string[] = [];
function walk(n: number) {
  if (n > 3) return;
  log.push(`vào ${n}`);
  walk(n + 1);
  log.push(`ra ${n}`);
}
walk(1);
console.log(log.join(', ')); // vào 1, vào 2, vào 3, ra 3, ra 2, ra 1
```

## 2. Fibonacci: từ O(2ⁿ) xuống O(n)

```ts
// ❌ O(2ⁿ): fib(n-2) bị tính lại nhiều lần
const slow = (n: number): number => (n <= 1 ? n : slow(n - 1) + slow(n - 2));

// ✅ memo: O(n) thời gian, O(n) bộ nhớ
function memo(n: number, cache = new Map<number, bigint>()): bigint {
  if (n <= 1) return BigInt(n);
  if (!cache.has(n)) cache.set(n, memo(n - 1, cache) + memo(n - 2, cache));
  return cache.get(n)!;
}

// ✅ từ dưới lên: O(n) thời gian, O(1) bộ nhớ
function fib(n: number): bigint {
  let a = 0n, b = 1n;
  for (let i = 0; i < n; i++) [a, b] = [b, a + b];
  return a;
}
console.log(slow(9), String(memo(9)), String(fib(90))); // 34 34 2880067194370816120
```

> [!warning] Số lớn
> `number` chỉ chính xác tới `2^53 − 1`. Fibonacci từ `n = 79` phải dùng `BigInt`.

## 3. Luỹ thừa nhanh

```ts
// O(log k) thay vì O(k)
function power(n: number, k: number): number {
  if (k === 0) return 1;                 // 0^0 quy ước là 1
  const half = power(n, Math.floor(k / 2));
  return k % 2 === 0 ? half * half : half * half * n;
}
console.log(power(5, 2), power(2, 10), power(0, 3)); // 25 1024 0
```

## 4. Đệ quy và vòng lặp

| | Đệ quy | Vòng lặp |
|---|---|---|
| Hợp với | Cây, đồ thị, chia để trị, backtracking | Duyệt tuyến tính |
| Bộ nhớ | Tốn call stack | Thường `O(1)` |
| Rủi ro | `RangeError` khi quá sâu | Lặp vô hạn |

Mọi đệ quy đều chuyển được thành vòng lặp với một stack tự quản.

## 5. Backtracking

```ts
function subsets(a: number[]): number[][] {
  const out: number[][] = [];
  const path: number[] = [];
  (function go(i: number) {
    if (i === a.length) { out.push([...path]); return; }
    go(i + 1);                 // không chọn a[i]
    path.push(a[i]);
    go(i + 1);                 // chọn a[i]
    path.pop();                // hoàn tác
  })(0);
  return out;
}
console.log(subsets([1, 2, 3]).length); // 8
```

## 6. Số nguyên tố

### Kiểm tra số nguyên tố và sàng

**Đề bài:** `isPrime` kiểm tra một số; `sieve` liệt kê mọi số nguyên tố đến `n`.

**Ý tưởng:** Nếu `n` có ước thì có ước ≤ √n. Sàng: từ mỗi số nguyên tố, gạch các bội của nó, bắt đầu từ `i²`.

**Độ phức tạp:** `isPrime` `O(√n)`; sàng `O(n log log n)` thời gian, `O(n)` bộ nhớ.

```ts
function isPrime(n: number): boolean {
  if (n < 2) return false;
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
  return true;
}
console.log(isPrime(2), isPrime(16), isPrime(97)); // true false true

// Sàng Eratosthenes: mọi số nguyên tố ≤ n, O(n log log n)
function sieve(n: number): number[] {
  const composite = new Array<boolean>(n + 1).fill(false);
  const primes: number[] = [];
  for (let i = 2; i <= n; i++) {
    if (composite[i]) continue;
    primes.push(i);
    for (let j = i * i; j <= n; j += i) composite[j] = true;
  }
  return primes;
}
console.log(sieve(30).join()); // 2,3,5,7,11,13,17,19,23,29
```

## 7. Ước chung, tổ hợp

### Ước chung, bội chung, tổ hợp

**Đề bài:** Tính UCLN, BCNN, ước chung thứ k và tổ hợp `C(n, k)`.

**Ý tưởng:** Euclid: `gcd(a, b) = gcd(b, a mod b)`. Ước chung của a, b chính là các ước của UCLN. Tổ hợp nhân và chia xen kẽ để số không phình to.

**Độ phức tạp:** `gcd` `O(log n)`, ước thứ k `O(gcd)`, tổ hợp `O(k)`.

```ts
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));   // Euclid: O(log n)
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;
console.log(gcd(20, 24), lcm(4, 6)); // 4 12

// Ước chung lớn thứ k (tính từ nhỏ đến lớn) của a và b
function kthCommonDivisor(a: number, b: number, k: number): number {
  const g = gcd(a, b);
  for (let i = 1, seen = 0; i <= g; i++) if (g % i === 0 && ++seen === k) return i;
  return -1;
}
console.log(kthCommonDivisor(20, 24, 3)); // 4

// C(n, k) không tính giai thừa lớn
function choose(n: number, k: number): number {
  let result = 1;
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i;
  return Math.round(result);
}
console.log(choose(12, 6)); // 924
```

## 8. Các bài số học khác

### Số Armstrong

**Đề bài:** Số bằng tổng các chữ số của nó, mỗi chữ số luỹ thừa bậc bằng số chữ số (153 = 1³ + 5³ + 3³).

**Ý tưởng:** Đổi sang chuỗi để lấy từng chữ số và đếm số chữ số.

**Độ phức tạp:** `O(d)` với `d` là số chữ số.

```ts
// Số Armstrong (narcissistic): tổng luỹ thừa các chữ số bằng chính nó
const isNarcissistic = (n: number) => {
  const d = String(n);
  return [...d].reduce((s, c) => s + Number(c) ** d.length, 0) === n;
};
console.log([153, 370, 371, 407].every(isNarcissistic), isNarcissistic(100)); // true false
```

### Số đối xứng

**Đề bài:** Số đọc xuôi và ngược như nhau, không đổi sang chuỗi.

**Ý tưởng:** Chỉ đảo **nửa sau** rồi so với nửa đầu, tránh tràn số. Số âm và số tận cùng bằng 0 (trừ 0) không đối xứng.

**Độ phức tạp:** `O(d)`.

```ts
// Số đối xứng, không đổi sang chuỗi: đảo một nửa
function isPalindromeNumber(x: number): boolean {
  if (x < 0 || (x % 10 === 0 && x !== 0)) return false;
  let half = 0;
  while (x > half) {
    half = half * 10 + (x % 10);
    x = Math.floor(x / 10);
  }
  return x === half || x === Math.floor(half / 10);
}
console.log(isPalindromeNumber(12321), isPalindromeNumber(12343215)); // true false
```

### Căn bậc hai nguyên

**Đề bài:** Số nguyên lớn nhất có bình phương không vượt `x`.

**Ý tưởng:** Điều kiện `m² ≤ x` đơn điệu (đúng rồi mới sai) nên binary search được.

**Độ phức tạp:** `O(log x)`.

```ts
// Căn bậc hai nguyên bằng binary search
function intSqrt(x: number): number {
  let l = 0, r = x;
  while (l <= r) {
    const m = Math.floor((l + r) / 2);
    if (m * m <= x) l = m + 1;
    else r = m - 1;
  }
  return r;
}
console.log(intSqrt(49), intSqrt(50)); // 7 7
```

### Tổng thừa số nguyên tố lặp lại

**Đề bài:** Thay `n` bằng tổng các thừa số nguyên tố của nó cho đến khi không đổi.

**Ý tưởng:** Phân tích thừa số bằng cách chia thử; phần còn lại lớn hơn 1 cũng là một thừa số.

**Độ phức tạp:** Mỗi vòng `O(√n)`.

```ts
// Lặp "tổng các thừa số nguyên tố" tới khi không đổi
function sumOfFactors(n: number): number {
  let sum = 0;
  for (let p = 2; p * p <= n; p++) while (n % p === 0) { sum += p; n /= p; }
  return n > 1 ? sum + n : sum;
}
function factorSum(n: number): number {
  let next = sumOfFactors(n);
  while (next !== n) { n = next; next = sumOfFactors(n); }
  return n;
}
console.log(factorSum(315)); // 5
```

### Chữ số khác 0 cuối cùng của n!

**Đề bài:** Ví dụ 6! = 720, đáp án là 2.

**Ý tưởng:** Tính đúng `n!` bằng `BigInt` rồi bỏ các số 0 ở cuối. Đơn giản và chính xác với `n` vừa phải.

**Độ phức tạp:** `O(n)` phép nhân, số ngày càng dài.

```ts
// Chữ số khác 0 cuối cùng của n!
function lastNonZeroDigit(n: number): number {
  let f = 1n;
  for (let i = 2n; i <= BigInt(n); i++) f *= i;
  while (f % 10n === 0n) f /= 10n;
  return Number(f % 10n);
}
console.log(lastNonZeroDigit(6), lastNonZeroDigit(25)); // 2 4
```
