---
title: "Recursion và toán cơ bản"
status: done
---

# Recursion và toán cơ bản

> [!summary] Tóm tắt
> - Mỗi lời gọi recursion tạo một **stack frame** trên **call stack**. Thiếu **base case** hoặc recursion quá sâu thì frame tích tụ đến khi runtime ném `RangeError`.
> - Bài con bị tính lặp thì **memoization** biến cây gọi lặp thành cây duy nhất: `fib` từ khoảng `φⁿ` lần gọi xuống `2n − 1`.
> - V8 (Node.js, Chrome) không tối ưu **tail call**, nên một recursion đuôi `n = 10⁶` vẫn tràn stack. Viết lại thành vòng lặp là cách an toàn.
> - Số nguyên trong `number` chính xác tới `2⁵³ − 1`. Phép nhân modulo và số Fibonacci lớn cần `BigInt`, và phải tách bước nhân rồi mới lấy modulo.

## 1. Call stack và frame: recursion thực sự chạy thế nào

Khi một hàm được gọi, runtime cấp một **stack frame** chứa tham số, biến cục bộ và địa chỉ quay về. Frame nằm trên **call stack**. Hàm đang chạy luôn là frame trên cùng, và khi nó `return`, frame bị gỡ khỏi đỉnh để frame bên dưới tiếp tục. Recursion không có gì ma thuật: `factorial(4)` gọi `factorial(3)`, frame của `factorial(4)` vẫn còn nằm trên stack và chờ kết quả để nhân với `4`.

Bảng dưới đây trace `factorial(4)` theo từng sự kiện. Cột stack viết từ đáy đến đỉnh, frame cuối là frame đang chạy.

| Bước | Sự kiện | Stack (đáy → đỉnh) | Ghi chú |
|---|---|---|---|
| 1 | gọi `factorial(4)` | `[f(4)]` | `n > 1`, phải chờ `f(3)` |
| 2 | `f(4)` gọi `f(3)` | `[f(4), f(3)]` | `f(4)` không trả về được |
| 3 | `f(3)` gọi `f(2)` | `[f(4), f(3), f(2)]` | |
| 4 | `f(2)` gọi `f(1)` | `[f(4), f(3), f(2), f(1)]` | `n <= 1`: **base case**, trả `1` |
| 5 | `f(2)` nhận `1`, trả `2 × 1 = 2` | `[f(4), f(3), f(2)]` | `f(1)` bị gỡ |
| 6 | `f(3)` nhận `2`, trả `3 × 2 = 6` | `[f(4), f(3)]` | `f(2)` bị gỡ |
| 7 | `f(4)` nhận `6`, trả `4 × 6 = 24` | `[f(4)]` → rỗng | stack rỗng, kết quả `24` |

Điểm cần nhớ từ bảng là **công việc được trì hoãn**. Phép nhân `4 × ...` chưa thực hiện ở bước 1 vì giá trị chưa có, và mọi thông tin đó được giữ trong frame. Vì vậy độ sâu recursion cũng chính là số frame đồng thời tồn tại, và tốn bộ nhớ tỉ lệ với độ sâu đó.

Code trước lời gọi recursion chạy khi đi xuống, code sau lời gọi chạy khi frame quay lên. Đoạn sau minh hoạ điều này:

```ts
const log: string[] = [];
function walk(n: number) {
  if (n > 3) return;
  log.push(`vào ${n}`);   // trước lời gọi: đi xuống
  walk(n + 1);
  log.push(`ra ${n}`);    // sau lời gọi: quay lên
}
walk(1);
console.log(log.join(', ')); // vào 1, vào 2, vào 3, ra 3, ra 2, ra 1
```

Đường đi xuống rồi quay lên này là lý do recursion phù hợp với cấu trúc cây: duyệt cây theo preorder, inorder hoặc postorder đều chỉ là đặt xử lý trước, giữa hoặc sau các lời gọi con.

## 2. Base case và stack overflow

Recursion đúng cần hai thứ: một **base case** không gọi lại chính nó, và một bước thu nhỏ đưa bài toán tiến về base case. Nếu thiếu base case, frame không bao giờ được gỡ và call stack tăng mãi. Với hàm `function f(n) { return f(n - 1); }` không có điều kiện dừng, mỗi lời gọi đẩy thêm một frame, và khi đạt giới hạn runtime sẽ ném `RangeError: Maximum call stack size exceeded`.

Giới hạn này là kích thước vật lý của stack, không phải số đếm cố định. Trên Node.js v26.15.1 chạy trên Windows, tôi đo hai trường hợp. Hàm không tham số, chỉ gọi chính nó, đạt 12.505 frame trước khi tràn. Hàm có một tham số và sáu biến cục bộ chỉ đạt 6.947 frame, vì mỗi frame lớn hơn nên stack chứa được ít frame hơn. Hai con số này phụ thuộc hệ điều hành, phiên bản runtime và cờ `--stack-size`, nên chỉ nên dùng để hiểu tỉ lệ: **số frame tối đa tỉ lệ nghịch với kích thước một frame**. Trong cùng môi trường đó, `sumTail(10⁴)` ở mục 4 cũng đã tràn, nên đừng coi `10⁴` là an toàn cho mọi hàm recursion.

Hệ quả thực tế: `quickSort` và `DFS` trên đồ thị dài có thể tràn stack dù thuật toán đúng. Mục 4 thảo luận cách chuyển sang vòng lặp với stack tự quản.

## 3. Fibonacci: memoization thay đổi cây gọi thế nào

Định nghĩa `fib(n) = fib(n−1) + fib(n−2)` là recursion trực tiếp. Vấn đề nằm ở cây gọi: `fib(n−2)` xuất hiện hai lần, một lần trực tiếp và một lần bên trong `fib(n−1)`. Cây gọi không phải chuỗi mà là cây nhị phân, và các nhánh con trùng nhau lan rộng theo cấp số.

```ts
// ❌ Không memo: mỗi nhánh con được tính lại
const slow = (n: number): number => (n <= 1 ? n : slow(n - 1) + slow(n - 2));

// ✅ Memo từ trên xuống: mỗi n chỉ mở rộng một lần
function memo(n: number, cache = new Map<number, bigint>()): bigint {
  if (n <= 1) return BigInt(n);
  if (!cache.has(n)) cache.set(n, memo(n - 1, cache) + memo(n - 2, cache));
  return cache.get(n)!;
}

// ✅ Từ dưới lên: không recursion, không tốn stack
function fib(n: number): bigint {
  let a = 0n, b = 1n;
  for (let i = 0; i < n; i++) [a, b] = [b, a + b];
  return a;
}
console.log(slow(9), String(memo(9)), String(fib(90))); // 34 34 2880067194370816120
```

Số lần gọi của phiên bản không memo tuân theo công thức `calls(n) = 2·F(n+1) − 1`, trong đó `F` là dãy Fibonacci chuẩn với `F(1) = F(2) = 1`. Đo thực tế khớp với công thức: `fib(5)` gọi 15 lần, `fib(10)` gọi 177 lần, `fib(20)` gọi 21.891 lần. Số lần gọi tăng theo `φⁿ` với `φ ≈ 1,618`, và mức `O(2ⁿ)` thường được nêu là một cận trên lỏng. Con số chính xác đáng nhớ hơn là tỉ lệ tăng mỗi bước khoảng `1,618`.

Phiên bản memo chỉ mở rộng mỗi `n` đúng một lần. Với `fib(5)`, chuỗi gọi là `5, 4, 3, 2, 1, 0, 1, 2, 3`. Đi xuống `fib(5)` gọi `fib(4)`, rồi `fib(4)` gọi `fib(3)`, đến `fib(2)` tính được và ghi vào cache. Khi quay về `fib(3)` và `fib(4)` rồi `fib(5)` gọi `fib(3)`, lời gọi này trả về ngay từ cache mà không mở rộng cây con. Đếm lại đúng bằng `2n − 1` lần gọi: `fib(20)` có `39` lần gọi, khớp với đo đạc. Thời gian giảm từ `φⁿ` xuống `O(n)`, và bộ nhớ tăng lên `O(n)` vì cache và frame đều tỉ lệ với `n`.

Phiên bản từ dưới lên đạt `O(n)` thời gian và `O(1)` bộ nhớ vì chỉ giữ hai giá trị gần nhất. Nó không recursion nên không tốn stack, là lựa chọn mặc định khi chỉ cần một giá trị. Memo vẫn hữu ích khi bài toán có nhiều tham số hoặc các trạng thái không tuần tự, nơi việc xác định thứ tự bottom-up khó hơn.

> [!warning] Số lớn
> `number` chỉ biểu diễn chính xác các số nguyên trong khoảng `[−(2⁵³−1), 2⁵³−1]`. Chạy `fib` bằng `number` thì `F(79) = 14472334024676221` là số đầu tiên không biểu diễn chính xác, và giá trị lưu thực tế là `14472334024676220`. Vì vậy code ở trên dùng `BigInt`. Mục 7 giải thích chi tiết.

## 4. Tail recursion và runtime JavaScript

Một lời gọi là **tail call** khi nó là thao tác cuối cùng của hàm, và kết quả của nó được trả về nguyên vẹn. Với recursion đuôi, frame hiện tại không còn cần thiết sau khi gọi, nên một engine có **proper tail calls** (PTC) có thể tái sử dụng frame và giữ stack có kích thước `O(1)`. Ví dụ dưới đây là tail call vì `return` chỉ trả về kết quả của `sumTail(...)`:

```ts
function sumTail(n: number, acc = 0): number {
  return n === 0 ? acc : sumTail(n - 1, acc + n);   // lời gọi cuối cùng
}

// Cùng logic bằng vòng lặp: stack chỉ có một frame
function sumLoop(n: number): number {
  let acc = 0;
  for (; n > 0; n--) acc += n;
  return acc;
}
console.log(sumLoop(1_000_000)); // 500000500000
```

ECMAScript định nghĩa PTC trong đặc tả (mục tail call trong ECMA-262), nhưng không phải mọi engine đều triển khai. Trên Node.js v26.15.1 (V8), tôi đã chạy `sumTail(1_000_000)` và nó ném `RangeError`, nên V8 hiện không tối ưu tail call. Trong phiên kiểm chứng này `sumTail(10_000)` cũng tràn, nên ngay cả chiều sâu vừa phải đã vượt giới hạn. Theo tài liệu của WebKit, JavaScriptCore (Safari) có hỗ trợ PTC ở strict mode, nhưng phần này tôi chưa kiểm chứng lại trong phiên này. Vì sự khác biệt giữa engine, đừng viết code phụ thuộc vào PTC: hãy viết lại thành vòng lặp khi độ sâu có thể lớn.

## 5. Recursion và vòng lặp

| | Recursion | Vòng lặp |
|---|---|---|
| Hợp với | Cây, đồ thị, chia để trị, backtracking | Duyệt tuyến tính, tích luỹ |
| Bộ nhớ | Tốn call stack, `O(độ sâu)` | Thường `O(1)` thêm |
| Rủi ro | `RangeError` khi quá sâu | Lặp vô hạn nếu điều kiện dừng sai |
| Đọc hiểu | Gần với định nghĩa toán học | Trạng thái nằm rõ trong biến |

Mọi recursion đều chuyển được thành vòng lặp bằng cách thay call stack bằng một mảng tự quản: push trạng thái trước khi đi xuống, pop khi quay lên. Đây là cách DFS không recursion hoạt động. Ngược lại, khi cấu trúc dữ liệu là cây, recursion thường ngắn gọn hơn vì mỗi frame chính là một nút; chuyển sang stack tự quản chỉ đáng khi độ sâu có thể vượt vài nghìn.

## 6. Backtracking: recursion có hoàn tác

Backtracking là recursion trên cây quyết định: mỗi tầng quyết định một phần tử, đi xuống với lựa chọn đó, rồi **hoàn tác** lựa chọn để thử nhánh khác. Hàm dưới đây sinh tập con của `[1, 2, 3]`. Với mỗi phần tử có hai nhánh, không chọn và chọn, nên cây có `2ⁿ` lá và đó cũng là số tập con.

```ts
function subsets(a: number[]): number[][] {
  const out: number[][] = [];
  const path: number[] = [];
  (function go(i: number) {
    if (i === a.length) { out.push([...path]); return; }  // base case: đã quyết định hết
    go(i + 1);                 // nhánh không chọn a[i]
    path.push(a[i]);
    go(i + 1);                 // nhánh chọn a[i]
    path.pop();                // hoàn tác để trả trạng thái về như trước lời gọi
  })(0);
  return out;
}
console.log(subsets([1, 2, 3]).length); // 8
```

Chi tiết quan trọng là `out.push([...path])` sao chép mảng. Nếu đẩy `path` trực tiếp, mọi phần tử của `out` sẽ cùng trỏ tới một mảng và cuối cùng đều bằng trạng thái rỗng sau khi `pop` hết. Thời gian của thuật toán là `O(n · 2ⁿ)` vì có `2ⁿ` kết quả và mỗi kết quả cần `O(n)` để sao chép.

## 7. Toán học: modular arithmetic, GCD, lũy thừa nhanh

### Modular arithmetic và tràn số

Phép toán modulo `m` thoả mãn `(a + b) mod m = ((a mod m) + (b mod m)) mod m` và `(a · b) mod m = ((a mod m) · (b mod m)) mod m`. Hai đẳng thức này cho phép giữ số trung gian nhỏ, nhưng chúng không tự động an toàn trong JavaScript. Với `m = 10⁹ + 7`, tích `a · b` với `a` gần `m` có khoảng `10¹⁸`, vượt `2⁵³`. Khi đó `number` đã làm tròn trước khi lấy modulo. Thử với `a = 10⁹ + 6`:

```ts
const M = 1_000_000_007;
const a = 1_000_000_006;
console.log((a * a) % M);                              // 999999972  ❌ sai
console.log(Number((BigInt(a) * BigInt(a)) % BigInt(M))); // 1          ✅ đúng
```

Giá trị đúng là `1`, vì `a ≡ −1 (mod M)` nên `a² ≡ 1`. Phiên bản `number` sai vì `a · a = 1000000012000000000` không biểu diễn chính xác, và việc làm tròn làm mất cấu trúc modulo. Quy tắc thực hành: nếu tích có thể vượt `2⁵³`, nhân bằng `BigInt` rồi lấy modulo, hoặc dùng kỹ thuật nhân Montgomery/nhân tách nếu cần tốc độ.

### Luỹ thừa nhanh

Tính `nᵏ` bằng vòng lặp cần `k` phép nhân. Lũy thừa nhanh dựa trên đẳng thức `n^k = (n^(k/2))²` khi `k` chẵn và `n · (n^((k−1)/2))²` khi `k` lẻ. Mỗi lời gọi giảm `k` đi một nửa, nên độ sâu là `⌊log₂ k⌋` và mỗi tầng dùng một đến hai phép nhân.

```ts
// Lũy thừa nhanh: O(log k) phép nhân
function power(n: number, k: number): number {
  if (k === 0) return 1;                 // 0^0 quy ước là 1
  const half = power(n, Math.floor(k / 2));
  return k % 2 === 0 ? half * half : half * half * n;
}
console.log(power(5, 2), power(2, 10), power(0, 3), power(3, 13)); // 25 1024 0 1594323

// Lũy thừa modulo, dùng BigInt để tích không tràn
function modPow(base: bigint, e: bigint, m: bigint): bigint {
  if (e === 0n) return 1n % m;
  const half = modPow(base, e / 2n, m);
  const sq = (half * half) % m;
  return e % 2n === 0n ? sq : (sq * base) % m;
}
console.log(modPow(2n, 10n, 1000n)); // 24n  (2^10 = 1024)
```

Hàm `power` với `number` chỉ đúng khi kết quả nằm trong `2⁵³`. Với `3¹³` kết quả `1594323` vẫn đủ nhỏ. Với `k` lớn, kết quả vượt ngưỡng và `power` sẽ sai âm thầm. `modPow` là dạng cần dùng trong thực tế, vì nó lấy modulo sau mỗi bước và dùng `BigInt` để tích không mất chính xác. Kiểm tra số nguyên tố Miller–Rabin dựa trên đúng phép lũy thừa modulo này.

### GCD bằng thuật toán Euclid

Đẳng thức `gcd(a, b) = gcd(b, a mod b)` là nền của thuật toán Euclid. Lý do đúng là mọi ước chung của `a` và `b` cũng là ước của `a mod b = a − ⌊a/b⌋·b`, và ngược lại. Vì vậy hai cặp có cùng tập ước chung, và cặp `(b, a mod b)` nhỏ hơn. Trace `gcd(252, 105)`:

```text
252 mod 105 = 42    →  gcd(105, 42)
105 mod 42  = 21    →  gcd(42, 21)
42  mod 21  = 0     →  gcd(21, 0) = 21
```

Số bước của Euclid không đếm theo `a` mà theo `log` của số nhỏ hơn: mỗi hai bước, số dư ít nhất giảm một nửa. Đây là lý do thời gian `O(log min(a, b))`, và cũng là lý do Euclid nhanh ngay cả với số lớn.

```ts
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));   // O(log n)
// lcm chia trước khi nhân để giảm nguy cơ tràn
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;
console.log(gcd(252, 105), lcm(4, 6)); // 21 12
```

Lưu ý `lcm` chia `a` cho `gcd` trước khi nhân với `b`. Viết `(a * b) / gcd(a, b)` sẽ tràn sớm hơn vì `a · b` có thể vượt `2⁵³` dù kết quả cuối vẫn nhỏ.

### Ước chung lớn thứ k và tổ hợp

Ước chung của `a` và `b` chính là ước của `gcd(a, b)`, nên đếm và liệt kê ước chung chỉ cần duyệt đến `gcd`. Tổ hợp `C(n, k)` không nên tính bằng giai thừa vì `n!` tràn nhanh. Công thức nhân dần `C(n, i) = C(n, i−1) · (n − k + i) / i` cho kết quả nguyên ở mọi bước, vì sau bước `i` giá trị chính là `C(n−k+i, i)`. Phép chia vì thế luôn chính xác.

```ts
function kthCommonDivisor(a: number, b: number, k: number): number {
  const g = gcd(a, b);
  for (let i = 1, seen = 0; i <= g; i++) if (g % i === 0 && ++seen === k) return i;
  return -1;
}
console.log(kthCommonDivisor(20, 24, 3)); // 4   (ước chung là 1, 2, 4)

function choose(n: number, k: number): number {
  let result = 1;
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i;
  return Math.round(result);
}
console.log(choose(12, 6), choose(50, 25)); // 924 126410606437752
```

`choose(50, 25)` vẫn nằm trong `2⁵³`, nhưng tích trung gian `result · (n − k + i)` có thể vượt ngưỡng trước khi chia. Vì vậy công thức này an toàn cho `C(n, k)` nhỏ và cần `BigInt` khi kết quả lớn.

## 8. Số nguyên: number, safe integer và BigInt

`number` là số dấu phẩy động IEEE 754 double, 53 bit cho phần định trị. Mọi số nguyên trong khoảng `[−(2⁵³−1), 2⁵³−1]` đều biểu diễn chính xác, và `Number.MAX_SAFE_INTEGER` chính là `9007199254740991`. Ngoài khoảng đó, hai số nguyên khác nhau có thể trùng nhau:

```ts
console.log(2 ** 53 + 1);                    // 9007199254740992: số +1 bị làm tròn mất
console.log(2 ** 53 + 1 === 2 ** 53);        // true
console.log(Number.isSafeInteger(2 ** 53));  // false
```

Điều nguy hiểm là lỗi không báo. Phép cộng trả về giá trị gần đúng và code tiếp tục chạy. `BigInt` giải quyết bằng số nguyên độ dài tuỳ ý, với cú pháp `123n`. Đổi giữa hai kiểu cần chủ động: `BigInt(x)` từ `number` phải là số nguyên, và `1n + 1` ném `TypeError` vì không cho phép trộn hai kiểu trong phép toán số học. `BigInt` không hỗ trợ `Math.sqrt`, không dùng với `Math.floor` và có phép chia nguyên cắt bỏ phần thập phân.

Chọn kiểu theo nguyên tắc: dùng `number` khi biết giá trị luôn nằm trong `2⁵³` (chỉ số mảng, đếm, toạ độ nhỏ), dùng `BigInt` khi giá trị có thể lớn (Fibonacci, giai thừa, modulo của tích, số trong mật mã). Tính toán bằng `BigInt` chậm hơn nhiều lần, vì nó cấp phát bộ nhớ cho từng số, nên không nên dùng cho vòng lặp nóng khi không cần thiết.

## 9. Số nguyên tố

**Đề bài:** `isPrime` kiểm tra một số; `sieve` liệt kê mọi số nguyên tố đến `n`.

**Ý tưởng:** Nếu `n` là hợp số thì có ước `d` với `2 ≤ d ≤ √n`, vì nếu `n = d · e` với cả `d` và `e` đều lớn hơn `√n` thì tích vượt `n`. Chỉ cần thử đến `√n`. Sàng Eratosthenes đảo chiều: thay vì kiểm tra từng số, nó đánh dấu mọi bội của mỗi số nguyên tố. Bắt đầu từ `i²` vì mọi bội nhỏ hơn `i²` của `i` đã bị đánh dấu bởi một ước nguyên tố nhỏ hơn `i`.

**Độ phức tạp:** `isPrime` `O(√n)`. Sàng `O(n log log n)` thời gian và `O(n)` bộ nhớ.

```ts
function isPrime(n: number): boolean {
  if (n < 2) return false;
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
  return true;
}
console.log(isPrime(2), isPrime(16), isPrime(97)); // true false true

// Sàng Eratosthenes: mọi số nguyên tố ≤ n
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

Trong `sieve`, mảng `composite` tốn bộ nhớ `O(n)` dù chỉ cần ghi nhận số nguyên tố. Mảng JavaScript lưu mỗi phần tử dưới dạng giá trị tagged chứ không phải một bit, nên với `n` cỡ `10⁸` bộ nhớ có thể lên hàng trăm MB; con số đó chưa đo trong phiên này. Khi cần `n` lớn hơn, dùng sàng dạng bit (`Uint8Array`) hoặc sàng đoạn (segmented sieve).

## 10. Các bài số học khác

### Số Armstrong

**Đề bài:** Số bằng tổng luỹ thừa bậc `d` của các chữ số, với `d` là số chữ số. Ví dụ `153 = 1³ + 5³ + 3³`.

**Ý tưởng:** Đổi sang chuỗi để lấy từng chữ số và đếm `d` bằng độ dài chuỗi. Với bài này chuỗi tiện hơn tách chữ số bằng `% 10`, vì không cần biết `d` trước.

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

**Ý tưởng:** Đảo dần các chữ số cuối và đưa vào `half`, dừng khi `half` đã bằng hoặc lớn hơn phần còn lại của `x`. Khi đó `half` chứa nửa sau đã đảo, và `x` chứa nửa đầu. Số có độ dài lẻ thì chữ số giữa nằm trong `half`, nên so sánh `x === Math.floor(half / 10)`. Số âm, và số có chữ số cuối bằng `0` trừ số `0`, không thể đối xứng vì chữ số đầu sẽ là `0`.

**Độ phức tạp:** `O(d)`, chỉ dùng `O(1)` bộ nhớ.

```ts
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

**Đề bài:** Số nguyên lớn nhất `m` có `m² ≤ x`.

**Ý tưởng:** Hàm `m ↦ [m² ≤ x]` có dạng đúng rồi sai khi `m` tăng, nên tìm ranh giới bằng binary search. Khi thoát vòng lặp, `r` là giá trị cuối cùng thoả `r² ≤ x`, còn `l = r + 1` thoả `l² > x`.

**Độ phức tạp:** `O(log x)`.

```ts
function intSqrt(x: number): number {
  let l = 0, r = x;
  while (l <= r) {
    const m = Math.floor((l + r) / 2);
    if (m * m <= x) l = m + 1;
    else r = m - 1;
  }
  return r;
}
console.log(intSqrt(49), intSqrt(50), intSqrt(2 ** 52)); // 7 7 67108864
```

Phép `m · m` an toàn vì `m ≈ √x`, nên với `x ≤ 2⁵³−1` thì `m ≤ 94906265` và `m² ≤ 2⁵³`. Điểm cần cẩn thận nằm ở `l + r`: khi `r = x` lớn, tổng này có thể vượt `2⁵³` và bị làm tròn, làm điểm giữa lệch. Tôi đã chạy đúng hai biên: `intSqrt(2⁵²) = 67108864` và `intSqrt(2⁵³ − 1) = 94906265`, cả hai đều thoả `s² ≤ x < (s+1)²`. Để đảm bảo tổng quát hơn, nên đặt `r = Math.min(x, 94906265)` vì không có căn bậc hai nguyên nào của số `≤ 2⁵³−1` vượt quá giá trị này.

### Tổng thừa số nguyên tố lặp lại

**Đề bài:** Thay `n` bằng tổng các thừa số nguyên tố của nó (có lặp) cho đến khi không đổi. Ví dụ `315 = 3 · 3 · 5 · 7`, tổng `3 + 3 + 5 + 7 = 18`, rồi `18 = 2 · 3 · 3` có tổng `8`, rồi `8 = 2 · 2 · 2` có tổng `6`, rồi `6` có tổng `5`, rồi `5` là số nguyên tố nên tổng vẫn là `5`.

**Ý tưởng:** Phân tích thừa số bằng chia thử đến `√n`. Sau khi chia hết mọi `p ≤ √n`, phần còn lại `n > 1` là một thừa số nguyên tố lớn hơn `√n`. Vòng lặp ngoài chỉ dừng khi giá trị không đổi, và giá trị đó chỉ có thể là số nguyên tố hoặc `1`.

**Độ phức tạp:** Mỗi lượt phân tích `O(√n)`, số lượt rất nhỏ trong thực tế.

```ts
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

**Đề bài:** Với `6! = 720`, chữ số khác `0` cuối cùng là `2`.

**Ý tưởng:** Mỗi cặp `2 · 5` tạo ra một chữ số `0` ở cuối. Ở đây đơn giản nhất là tính đúng `n!` bằng `BigInt` rồi bỏ các chữ số `0` ở cuối. Cách này chính xác và đủ nhanh cho `n` vừa phải, nhưng số bit của `n!` tăng gần như `n log n`, nên với `n` lớn cần cách đếm số thừa số `2` và `5` thay vì tính toàn bộ.

**Độ phức tạp:** `O(n)` phép nhân `BigInt`, kích thước số tăng dần.

```ts
function lastNonZeroDigit(n: number): number {
  let f = 1n;
  for (let i = 2n; i <= BigInt(n); i++) f *= i;
  while (f % 10n === 0n) f /= 10n;
  return Number(f % 10n);
}
console.log(lastNonZeroDigit(6), lastNonZeroDigit(10), lastNonZeroDigit(25)); // 2 8 4
```

## Tham khảo

- ECMAScript Language Specification, mục về tail call (ECMA-262). Phần PTC được nêu trong đặc tả, không phải mọi engine đều triển khai.
- Tài liệu WebKit về tail call trong JavaScriptCore. Chưa mở lại trong phiên viết bài này.
