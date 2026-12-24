---
title: "Stack, Queue và Linked List"
status: done
---

# Stack, Queue và Linked List

> [!summary] Tóm tắt
> - **Stack** là LIFO: phần tử vào sau ra trước. Dùng cho ngoặc lồng nhau, undo, và call stack của runtime.
> - **Queue** là FIFO: phần tử vào trước ra trước. Dùng cho queue công việc và BFS.
> - **Linked list** chèn và xoá ở vị trí đã có node trong `O(1)`, nhưng truy cập theo chỉ số tốn `O(n)` vì phải đi từ head.
> - Trong JavaScript, `Array.prototype.push` và `pop` ở cuối mảng là lựa chọn mặc định cho stack; queue cần thiết kế riêng vì `shift` không đủ nhanh.

## 1. Cài đặt

### 1.1 Stack bằng mảng

Stack là một cấu trúc có hai thao tác chính: `push` đặt phần tử lên đỉnh, `pop` lấy phần tử đang ở đỉnh. Mảng của JavaScript đã làm đúng việc này nếu dùng cuối mảng làm đỉnh. `push` ghi vào ô `length`, và `pop` xoá ô cuối, cả hai đều không cần dời phần tử khác, nên chi phí là `O(1)` amortized (chi tiết ở mục 1.3).

Trace một chuỗi thao tác: stack rỗng `[]`. `push('a')` cho `['a']`. `push('b')` cho `['a', 'b']`. `pop()` trả `'b'`, mảng còn `['a']`. Đỉnh luôn là phần tử cuối của mảng, và mảng không có khái niệm chèn ở giữa, nên LIFO là hệ quả trực tiếp của cách dùng cuối mảng.

### 1.2 Queue bằng mảng và vì sao `shift` chậm

Queue cần lấy phần tử ở đầu. Cách dễ nhất là `arr.shift()`, nhưng `shift` phải dời mọi phần tử còn lại lên một ô, nên mỗi lần dequeue là `O(n)` trong mô hình chi phí cơ bản (xem chương Big O về việc V8 đôi khi tối ưu trường hợp này; không nên dựa vào tối ưu đó). Queue có `n` phần tử được tiêu thụ hết sẽ tốn `O(n²)` tổng cộng.

Giải pháp là giữ một pointer `head` chỉ phần tử đầu thật sự của queue, và không xoá ngay khi dequeue. Chỉ khi phần đã bỏ đi chiếm quá nửa mảng, ta mới cắt bỏ. Đoạn code dưới đây cài đặt đúng cơ chế đó:

```ts
class Queue<T> {
  #items: T[] = [];
  #head = 0;

  enqueue(x: T) { this.#items.push(x); }

  dequeue(): T | undefined {
    if (this.#head >= this.#items.length) return undefined;
    const x = this.#items[this.#head++];
    if (this.#head * 2 > this.#items.length) {       // quá nửa mảng đã bỏ đi: dọn
      this.#items = this.#items.slice(this.#head);
      this.#head = 0;
    }
    return x;
  }

  get size() { return this.#items.length - this.#head; }
}

const q = new Queue<number>();
q.enqueue(1); q.enqueue(2);
console.log(q.dequeue(), q.size); // 1 1
```

`#items` và `#head` là private field của class, cú pháp `#` có từ ES2022; TypeScript hỗ trợ từ 3.8 và tự hạ cấp khi target thấp hơn.

Trace đầy đủ với bốn phần tử. Trạng thái ban đầu: `items = [1, 2, 3, 4]`, `head = 0`. `dequeue()` lấy `1`, `head = 1`; kiểm tra `1 × 2 > 4` là sai nên giữ nguyên, `items` vẫn chứa `1` ở ô 0 nhưng bị bỏ qua. `dequeue()` lấy `2`, `head = 2`, `2 × 2 > 4` sai. `dequeue()` lấy `3`, `head = 3`, `3 × 2 = 6 > 4` đúng: `items = slice(3) = [4]`, `head = 0`. `dequeue()` lấy `4`, `head = 1`, `2 > 1` đúng: `items = []`, `head = 0`. Trạng thái cuối là queue rỗng và `size = 0`.

### 1.3 Amortized cost của dọn dẹp

Chi phí của một lần `dequeue` không đồng đều. Phần lớn lần chỉ tăng `head`, tức `O(1)`. Lần dọn dẹp sinh ra `slice`, chép `L - h` phần tử còn lại, với `L` là độ dài mảng và `h` là `head` lúc đó. Điều kiện kích hoạt là `2h > L`, nên `L - h < h`: số phần tử phải chép luôn nhỏ hơn số lần dequeue đã làm kể từ lần dọn trước, vì `h` được đặt lại về 0 sau mỗi lần dọn. Mỗi lần dequeue được "trả" cho tối đa một phần tử chép, nên tổng chi phí cho `n` thao tác là `O(n)`, tức `O(1)` amortized mỗi thao tác.

Đây là một đánh đổi về bộ nhớ. Giữa các lần dọn, các phần tử đã dequeue vẫn được reference bởi mảng, nên tối đa gần một nửa mảng là dữ liệu "đã chết" vẫn sống. Nếu phần tử là object lớn, điều này có thể giữ bộ nhớ lâu hơn mong muốn. Với queue thời gian dài, cần cân nhắc dọn theo ngưỡng tuyệt đối hoặc dùng linked list.

Một phương án khác là queue bằng linked list với two pointers `head` và `tail`: enqueue thêm vào `tail`, dequeue lấy từ `head`, mỗi thao tác đều `O(1)` worst case, không cần dọn. Đổi lại, mỗi phần tử tốn thêm một pointer và các node nằm rải rác trên heap, nên cache CPU kém hơn mảng.

## 2. Bài dùng stack

Stack phù hợp khi bài toán có tính chất "phần tử mới nhất được xử lý trước": ngoặc mở gần nhất phải được đóng trước, và thao tác undo đảo ngược thao tác vừa làm. Call stack của runtime cũng là một stack, mỗi lời gọi hàm đẩy một frame và `return` lấy frame ra, và mục 4 của chương Big O đã minh hoạ điều này.

### Ngoặc hợp lệ

**Đề bài:** Chuỗi chỉ gồm ngoặc; mọi ngoặc mở phải được đóng đúng loại và đúng thứ tự.

**Cơ chế:** Mỗi ngoặc mở được đẩy vào stack. Khi gặp ngoặc đóng, ngoặc mở gần nhất phải là ngoặc cùng loại, và nó chính là đỉnh stack. Nếu đỉnh không khớp, chuỗi sai ngay tại vị trí đó. Cuối cùng stack phải rỗng, vì ngoặc mở còn sót sẽ nằm lại trên stack.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n)`.

```ts
function isValid(s: string): boolean {
  const open: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  const stack: string[] = [];
  for (const ch of s) {
    if (ch === '(' || ch === '[' || ch === '{') stack.push(ch);
    else if (stack.pop() !== open[ch]) return false;
  }
  return stack.length === 0;
}
console.log(isValid('[()]{}{[()()]()}'), isValid('(])')); // true false
```

Trace `'(])'`: `(` được đẩy, stack `['(']`. `]` cần ngoặc mở là `[`; `pop()` trả `'('`, khác `'['`, hàm trả `false` ngay. Trace `'[()]'`: `[` đẩy, `(` đẩy, `)` pop `(` khớp, `]` pop `[` khớp, stack rỗng, trả `true`. Với `')'` đơn lẻ, `pop()` trên stack rỗng trả `undefined`, không khớp với `'('`, trả `false`.

> [!warning] Chỉ `pop` một lần
> Gọi `pop()` thêm một lần nữa sau khi đã khớp là lỗi hay gặp: lần `pop` thứ hai không được kiểm tra, nó lấy đi ngoặc của tầng ngoài, và stack không còn phản ánh đúng các ngoặc chưa đóng.

### Phím xoá lùi

**Đề bài:** Chuỗi gõ từ bàn phím, `#` nghĩa là xoá lùi một ký tự. Kết quả còn lại là gì.

**Cơ chế:** Ký tự thường được đẩy vào stack, và `#` lấy phần tử đỉnh ra. Vì phần tử bị xoá luôn là ký tự gõ gần nhất còn tồn tại, đó đúng là LIFO. Khi stack rỗng, `pop` là không làm gì (trả `undefined`), đúng với hành vi của bàn phím khi đã xoá hết.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n)`.

```ts
function type(s: string): string {
  const stack: string[] = [];
  for (const ch of s) ch === '#' ? stack.pop() : stack.push(ch);
  return stack.join('');
}
console.log(type('s#tea#k'), type('tepo##k')); // tek tek
```

Trace `'s#tea#k'`: `s` đẩy → `[s]`; `#` pop → `[]`; `t, e, a` đẩy → `[t, e, a]`; `#` pop `a` → `[t, e]`; `k` đẩy → `[t, e, k]`. Kết quả `tek`. Ví dụ `'##a'` cho `'a'`: hai `#` đầu pop trên stack rỗng, không gây lỗi.

### Xoá cặp ký tự trùng liền kề

**Đề bài:** Xoá liên tục các cặp ký tự giống nhau đứng cạnh nhau.

**Cơ chế:** So ký tự mới với đỉnh stack. Nếu trùng, đỉnh và ký tự mới cùng biến mất, tức là không đẩy và pop đỉnh. Nếu không trùng, đẩy vào. Cơ chế này xử lý đúng các cặp xuất hiện sau khi cặp bên trong bị xoá, ví dụ `abba`: `b` và `b` xoá nhau, rồi `a` mới ngay trên đáy được so với `a` kế tiếp, và cũng bị xoá. Nếu chỉ so với ký tự liền trước trong chuỗi gốc, cặp `aa` mới hình thành sau khi xoá sẽ bị bỏ sót.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n)`.

```ts
function removeAdjacent(s: string): string {
  const stack: string[] = [];
  for (const ch of s) stack.at(-1) === ch ? stack.pop() : stack.push(ch);
  return stack.join('');
}
console.log(removeAdjacent('abbaca')); // ca
```

Trace `'abbaca'`: `a` đẩy → `[a]`; `b` đẩy → `[a, b]`; `b` trùng đỉnh, pop → `[a]`; `a` trùng đỉnh, pop → `[]`; `c` đẩy → `[c]`; `a` đẩy → `[c, a]`. Kết quả `ca`. `stack.at(-1)` là `ES2022`, có trong Node 16.6 trở lên và trình duyệt hiện đại; với target cũ có thể dùng `stack[stack.length - 1]`.

### Rút gọn đường dẫn Unix

**Đề bài:** Chuẩn hoá đường dẫn có `.`, `..` và `//`.

**Cơ chế:** Tách theo `/` để xử lý từng đoạn, không xử lý từng ký tự. Đoạn rỗng (do `//`) và `.` bị bỏ qua. `..` pop một thư mục, còn tên thư mục khác được đẩy. Ở thư mục gốc, `..` không có gì để pop, nên không đi lên quá gốc, đúng với hành vi của đường dẫn tuyệt đối.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n)`.

```ts
function simplifyPath(path: string): string {
  const stack: string[] = [];
  for (const part of path.split('/')) {          // xử lý theo từng ĐOẠN, không theo ký tự
    if (part === '' || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return '/' + stack.join('/');
}
console.log(simplifyPath('/home//foo/../.config/')); // /home/.config
```

Trace: `split('/')` cho `['', 'home', '', 'foo', '..', '.config', '']`. `''` bỏ, `home` đẩy `[home]`, `''` bỏ, `foo` đẩy `[home, foo]`, `..` pop `[home]`, `.config` đẩy `[home, .config]`, `''` bỏ. Kết quả `/home/.config`. Lưu ý `.config` là tên hợp lệ, không phải `.`, nên không bị bỏ.

### Monotonic stack: bao nhiêu ngày nữa thì ấm hơn

Một monotonic stack giữ các chỉ số của những phần tử chưa có đáp án. Với bài này, stack giữ chỉ số các ngày mà chưa gặp ngày nào ấm hơn sau nó. Vì một ngày chỉ được giữ khi chưa có ngày ấm hơn, các nhiệt độ trong stack từ đáy lên đỉnh không tăng dần, tức là giảm hoặc bằng nhau.

**Đề bài:** Với mỗi ngày, phải chờ bao nhiêu ngày mới có ngày ấm hơn (không có thì 0).

**Cơ chế:** Khi xét ngày `i`, mọi ngày trên đỉnh stack có nhiệt độ thấp hơn `t[i]` đã tìm được ngày ấm hơn đầu tiên, chính là `i`. Các ngày đó được pop và nhận đáp án `i - j`. Sau đó `i` được đẩy vào để chờ ngày sau. Vì mọi phần tử vào và ra stack đúng một lần, cả thuật toán là `O(n)`, dù có vòng `while` bên trong.

```ts
function dailyTemperatures(t: number[]): number[] {
  const answer = new Array<number>(t.length).fill(0);
  const stack: number[] = [];                       // chỉ số các ngày đang chờ
  for (let i = 0; i < t.length; i++) {
    while (stack.length && t[stack.at(-1)!] < t[i]) {
      const j = stack.pop()!;
      answer[j] = i - j;
    }
    stack.push(i);
  }
  return answer;
}
console.log(dailyTemperatures([26, 15, 17, 13, 30, 37]).join()); // 4,1,2,1,1,0
```

Trace `[26, 15, 17, 13, 30, 37]`: `i = 0` đẩy → stack `[0]`. `i = 1` (15): `t[0] = 26` không `< 15`, đẩy → `[0, 1]`. `i = 2` (17): `t[1] = 15 < 17`, pop 1, `answer[1] = 1`; `t[0] = 26` không `< 17`; đẩy → `[0, 2]`. `i = 3` (13): đẩy → `[0, 2, 3]`. `i = 4` (30): pop 3 với `answer[3] = 1`; pop 2 với `answer[2] = 2`; `26 < 30` pop 0 với `answer[0] = 4`; đẩy → `[4]`. `i = 5` (37): pop 4 với `answer[4] = 1`; đẩy → `[5]`. Ngày `5` không có đáp án nên giữ 0. Kết quả `4,1,2,1,1,0`.

Điểm cần chú ý là ta lưu chỉ số, không lưu nhiệt độ, vì đáp án cần khoảng cách `i - j`. Lưu nhiệt độ vẫn so sánh được nhưng không tính được khoảng cách.

## 3. Bài dùng queue

Queue phù hợp khi thứ tự xử lý phải đúng thứ tự đến. BFS là ví dụ điển hình: mọi node ở độ sâu `d` được xử lý trước mọi node ở độ sâu `d + 1`, vì chúng vào queue trước.

### Sinh số nhị phân

**Đề bài:** Liệt kê `n` số nhị phân đầu tiên, bắt đầu từ 1.

**Cơ chế:** Coi việc sinh số như một cây: gốc là `1`, mỗi số `x` có hai con là `x0` và `x1`. Duyệt cây theo BFS, tức là dùng queue, sẽ liệt kê các số theo từng độ dài tăng dần, và trong cùng độ dài theo thứ tự từ điển, vì mỗi cặp con được đẩy theo thứ tự `0` rồi `1`. Đây là lý do queue ra đúng thứ tự tăng dần.

**Độ phức tạp:** Thời gian `O(n)`; bộ nhớ là `O(n)` phần tử trong queue.

```ts
// Sinh số nhị phân từ 1 đến n theo thứ tự (BFS trên cây 0/1)
function binaries(n: number): string[] {
  const out: string[] = [];
  const queue = ['1'];
  for (let i = 0; i < n; i++) {
    const x = queue[i];                  // đọc theo chỉ số: đây chính là queue với head = i
    out.push(x);
    queue.push(x + '0', x + '1');
  }
  return out;
}
console.log(binaries(5).join()); // 1,10,11,100,101
console.log((10).toString(2));   // 1010
```

Trace với `n = 3`: trạng thái ban đầu `queue = ['1']`, `i = 0`. Lấy `'1'` ra kết quả, thêm `'10'`, `'11'` → `['1', '10', '11']`. `i = 1`: lấy `'10'`, thêm `'100'`, `'101'`. `i = 2`: lấy `'11'`, thêm `'110'`, `'111'`. Kết quả `1, 10, 11`. Queue vẫn dài hơn `n` vì nó chứa các số chưa được lấy ra, và chiều dài tăng gấp đôi mỗi vòng, nên bộ nhớ là `O(n)` phần tử.

Cách viết này dùng `queue[i]` thay vì `shift`, tức là giữ head bằng biến `i`, đúng ý tưởng của mục 1.2. Số `x` được nối chuỗi nên mỗi phần tử là một chuỗi ngắn; với `n` rất lớn, độ dài chuỗi tăng theo log₂ của giá trị, nên chi phí nối cũng không đáng kể so với số phần tử.

### Đảo queue

**Đề bài:** Đảo thứ tự các phần tử của một queue.

**Cơ chế:** Đưa mọi phần tử vào stack theo thứ tự ra khỏi queue. Stack trả ra theo LIFO nên thứ tự đảo ngược. Đây là phép chuyển đổi hai cấu trúc: queue có thứ tự FIFO, stack có thứ tự LIFO, và chúng là hai mặt của cùng một dãy.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n)`.

```ts
function reverseQueue<T>(queue: T[]): T[] {
  const stack = [...queue];                    // phần tử đầu queue nằm ở đáy stack
  const out: T[] = [];
  while (stack.length) out.push(stack.pop()!);
  return out;
}
console.log(reverseQueue([1, 2, 3, 4, 5]).join()); // 5,4,3,2,1
```

Trace `[1, 2, 3, 4, 5]`: stack `[1, 2, 3, 4, 5]`, pop lấy `5`, `4`, `3`, `2`, `1` theo thứ tự. Kết quả `5,4,3,2,1`. Cách `unshift` trong vòng lặp cũng cho kết quả đúng nhưng mỗi lần `unshift` dời toàn bộ mảng, nên tổng là `O(n²)`.

## 4. Linked list

Một linked list là chuỗi các node, mỗi node chứa giá trị và một reference tới node kế tiếp. Node cuối trỏ tới `null`, và reference tới node đầu gọi là head.

```mermaid
flowchart LR
    H["head"] --> A["1 | next"] --> B["2 | next"] --> C["3 | next"] --> N["null"]
```

Khác biệt cốt lõi với mảng nằm ở bộ nhớ. Mảng là một khối liền nhau nên truy cập theo chỉ số là phép tính địa chỉ `O(1)`. Linked list không có địa chỉ tính được: để đến node thứ `i`, phải đi qua `i` reference, tức `O(i)`. Đổi lại, node không cần liền nhau, nên chèn hoặc xoá không phải dời phần tử khác, chỉ cần đổi vài reference.

| Thao tác | Mảng | Linked list |
|---|---|---|
| Truy cập chỉ số `i` | `O(1)` | `O(n)` |
| Chèn hoặc xoá ở đầu | `O(n)` với `unshift`/`shift` | `O(1)` |
| Chèn sau node đã có | `O(n)` phải dời phần tử | `O(1)` |
| Xoá node đã có | `O(n)` phải dời phần tử | `O(1)` nếu là doubly list; singly list cần node trước, nên tìm tốn `O(n)` |
| Bộ nhớ và cache CPU | Liền nhau, đọc tuần tự nhanh vì cache line | Rải rác trên heap, mỗi node thêm một reference, cache miss nhiều hơn |

Bảng cho thấy linked list không phải lúc nào cũng nhanh hơn. Chèn `O(1)` chỉ đúng khi đã có reference tới node đứng ngay trước vị trí chèn. Trong thực tế, mảng thường thắng linked list ngay cả với thao tác có về lý thuyết `O(1)`, vì CPU đọc mảng nhanh hơn nhiều so với đuổi pointer qua các node rải rác.

Đoạn code dưới đây định nghĩa node và ba thao tác cơ bản: đảo danh sách, phát hiện vòng lặp, và chuyển đổi qua lại với mảng để dễ kiểm tra.

```ts
class ListNode {
  val: number;
  next: ListNode | null;
  constructor(val: number, next: ListNode | null = null) { this.val = val; this.next = next; }
}

// Dựng từ phải sang trái để node đầu tiên của mảng thành head
const fromArray = (a: number[]) => a.reduceRight<ListNode | null>((next, v) => new ListNode(v, next), null);
const toArray = (n: ListNode | null) => { const out: number[] = []; for (; n; n = n.next) out.push(n.val); return out; };

// Đảo danh sách: O(n) thời gian, O(1) bộ nhớ
function reverseList(head: ListNode | null): ListNode | null {
  let prev: ListNode | null = null;
  while (head) {
    const next: ListNode | null = head.next;   // lưu trước khi làm đứt reference
    head.next = prev;
    prev = head;
    head = next;
  }
  return prev;
}
console.log(toArray(reverseList(fromArray([1, 2, 3]))).join()); // 3,2,1
```

Trace `reverseList` với `1 → 2 → 3 → null`. Trạng thái trước: `prev = null`, `head = 1`. Bước 1: `next = 2`, `1.next = null`, `prev = 1`, `head = 2`; danh sách đang là `null ← 1` và `2 → 3 → null`. Bước 2: `next = 3`, `2.next = 1`, `prev = 2`, `head = 3`. Bước 3: `next = null`, `3.next = 2`, `prev = 3`, `head = null`. Vòng lặp dừng, trả `prev = 3`, và chuỗi là `3 → 2 → 1 → null`. Dòng `const next = head.next` phải đặt trước khi sửa `head.next`; nếu đảo thứ tự, phần đuôi bị mất vì không còn reference tới nó.

Đảo danh sách là `O(1)` bộ nhớ vì chỉ dùng ba biến cục bộ, không tạo node mới. Đây là lý do thuật toán này được dùng trong nhiều bài yêu cầu không tốn thêm bộ nhớ.

### Phát hiện vòng lặp (Floyd)

Nếu một node trong danh sách trỏ ngược về node trước đó, tạo thành vòng. Two pointers được dùng: `fast` đi hai bước mỗi lần, `slow` đi một bước. Nếu không có vòng, `fast` đến `null` trước. Nếu có vòng, `fast` vào vòng trước, và sau đó nó đuổi theo `slow` với khoảng cách giảm đi một mỗi bước. Two pointers đi cùng tốc độ trên vòng có độ dài `L` nên chúng gặp nhau trong tối đa `L` bước. Vì vậy thuật toán dừng sau `O(n)` bước với bộ nhớ `O(1)`.

```ts
function hasCycle(head: ListNode | null): boolean {
  let slow = head, fast = head;
  while (fast?.next) {
    slow = slow!.next;
    fast = fast.next.next;
    if (slow === fast) return true;
  }
  return false;
}
const list = fromArray([1, 2, 3])!;
console.log(hasCycle(list)); // false
list.next!.next!.next = list;   // node 3 trỏ ngược về node 1: tạo vòng
console.log(hasCycle(list)); // true
```

Trace với vòng: `1 → 2 → 3 → 1 → …`. Bước 1: `slow = 2`, `fast = 3`. Bước 2: `slow = 3`, `fast = 2` (đi từ `3` qua `1` rồi tới `2`). Bước 3: `slow = 1`, `fast = 2.next.next = 1`; khớp, trả `true`. Thứ tự trong vòng lặp là kiểm tra `fast?.next` trước, nên khi `fast` đã là `null` hoặc node cuối thì không truy cập `.next` của `null`.

> [!tip]
> Khi code có thể thay đổi node đầu, thêm một **dummy head** (node giả đứng trước head thật) giúp không phải viết nhánh riêng cho việc xoá hoặc chèn ở đầu. Kết quả trả về là `dummy.next`.

## Câu hỏi phỏng vấn

> [!question]- Làm queue bằng hai stack?
> Đẩy vào stack A khi enqueue. Khi dequeue, nếu stack B rỗng thì pop hết A và đẩy sang B, lúc này thứ tự ngược lại nên đỉnh B là phần tử vào sớm nhất; sau đó pop B. Nếu B còn phần tử thì pop B luôn, không chuyển gì. Mỗi phần tử chuyển từ A sang B đúng một lần trong đời của nó, nên tổng chi phí `n` thao tác là `O(n)` và mỗi thao tác amortized `O(1)`. Một dequeue riêng lẻ có thể là `O(n)` khi phải chuyển cả stack.

> [!question]- LRU cache cài đặt thế nào?
> Cách chuẩn là hash map kết hợp doubly linked list: map cho `get` tìm node trong `O(1)`, danh sách giữ thứ tự dùng gần đây, node vừa dùng được chuyển lên đầu, node cuối bị loại khi quá dung lượng. Trong JavaScript có thể tận dụng việc `Map` giữ thứ tự chèn: khi truy cập một key, xoá rồi `set` lại để đưa nó xuống cuối; khi cần loại, lấy key đầu tiên bằng `map.keys().next().value` và xoá. Cách này dựa vào tính chất thứ tự chèn của `Map`, được đặc tả trong ES2015, nên là hợp lệ và đơn giản hơn.
