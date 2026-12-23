---
title: "Stack, Queue và Linked List"
status: done
---

# Stack, Queue và Linked List

> [!summary] Tóm tắt 30 giây
> - **Stack** vào sau ra trước (LIFO): ngoặc, undo, call stack.
> - **Queue** vào trước ra trước (FIFO): hàng đợi công việc, BFS.
> - **Linked list** chèn/xoá `O(1)` khi đã đứng đúng nút, truy cập theo chỉ số `O(n)`.

## 1. Cài đặt

Stack trong JavaScript chính là mảng với `push` và `pop`. Queue thì `shift` là `O(n)`, nên dùng con trỏ đầu:

```ts
class Queue<T> {
  #items: T[] = [];
  #head = 0;

  enqueue(x: T) { this.#items.push(x); }

  dequeue(): T | undefined {
    if (this.#head >= this.#items.length) return undefined;
    const x = this.#items[this.#head++];
    if (this.#head * 2 > this.#items.length) {       // dọn phần đã lấy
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

## 2. Bài dùng stack

### Ngoặc hợp lệ

**Đề bài:** Chuỗi chỉ gồm ngoặc; mọi ngoặc mở phải được đóng đúng loại và đúng thứ tự.

**Ý tưởng:** Ngoặc mở gần nhất phải được đóng trước, đúng thứ tự LIFO. Gặp ngoặc đóng thì lấy đỉnh stack ra so.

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

> [!warning] Chỉ `pop` một lần
> Kiểm tra bằng `pop()` rồi `pop()` thêm lần nữa khi khớp là lỗi hay gặp: mất luôn ngoặc của tầng ngoài.

### Phím xoá lùi

**Đề bài:** Chuỗi gõ từ bàn phím, `#` nghĩa là xoá lùi một ký tự. Kết quả còn lại là gì.

**Ý tưởng:** Ký tự thường thì đẩy vào, `#` thì lấy ra ký tự vừa gõ.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n)`.

```ts
function type(s: string): string {
  const stack: string[] = [];
  for (const ch of s) ch === '#' ? stack.pop() : stack.push(ch);
  return stack.join('');
}
console.log(type('s#tea#k'), type('tepo##k')); // tek tek
```

### Xoá cặp ký tự trùng liền kề

**Đề bài:** Xoá liên tục các cặp ký tự giống nhau đứng cạnh nhau.

**Ý tưởng:** So ký tự mới với đỉnh stack: trùng thì cả hai biến mất, nhờ vậy cặp mới tạo ra cũng được phát hiện.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n)`.

```ts
function removeAdjacent(s: string): string {
  const stack: string[] = [];
  for (const ch of s) stack.at(-1) === ch ? stack.pop() : stack.push(ch);
  return stack.join('');
}
console.log(removeAdjacent('abbaca')); // ca
```

### Rút gọn đường dẫn Unix

**Đề bài:** Chuẩn hoá đường dẫn có `.`, `..` và `//`.

**Ý tưởng:** Tách theo `/`; tên thư mục thì đẩy vào, `..` thì lùi một cấp.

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

### Monotonic stack: bao nhiêu ngày nữa thì ấm hơn

Stack giữ **chỉ số** của những ngày chưa có đáp án, nhiệt độ giảm dần từ đáy lên đỉnh.

**Đề bài:** Với mỗi ngày, phải chờ bao nhiêu ngày mới có ngày ấm hơn (không có thì 0).

**Ý tưởng:** Khi gặp ngày ấm hơn đỉnh stack, ngày ở đỉnh đã có đáp án: hiệu hai chỉ số.

```ts
function dailyTemperatures(t: number[]): number[] {
  const answer = new Array<number>(t.length).fill(0);
  const stack: number[] = [];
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

Mỗi chỉ số vào và ra stack một lần: `O(n)`.

## 3. Bài dùng queue

### Sinh số nhị phân

**Đề bài:** Liệt kê `n` số nhị phân đầu tiên, bắt đầu từ 1.

**Ý tưởng:** Mỗi số `x` sinh ra `x0` và `x1`. Xử lý theo FIFO nên các số ra đúng thứ tự tăng dần.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n)` phần tử.

```ts
// Sinh số nhị phân từ 1 đến n theo thứ tự (BFS trên cây 0/1)
function binaries(n: number): string[] {
  const out: string[] = [];
  const queue = ['1'];
  for (let i = 0; i < n; i++) {
    const x = queue[i];
    out.push(x);
    queue.push(x + '0', x + '1');
  }
  return out;
}
console.log(binaries(5).join()); // 1,10,11,100,101
console.log((10).toString(2)); // 1010
```

### Đảo hàng đợi

**Đề bài:** Đảo thứ tự các phần tử của một queue.

**Ý tưởng:** Stack trả ra theo thứ tự ngược với lúc đưa vào.

**Độ phức tạp:** Thời gian và bộ nhớ `O(n)`.

```ts
// Đảo hàng đợi: dùng stack làm trung gian, O(n)
function reverseQueue<T>(queue: T[]): T[] {
  const stack = [...queue];
  const out: T[] = [];
  while (stack.length) out.push(stack.pop()!);
  return out;
}
console.log(reverseQueue([1, 2, 3, 4, 5]).join()); // 5,4,3,2,1
```

`unshift` trong vòng lặp cũng ra đúng nhưng là `O(n²)`.

## 4. Linked list

```mermaid
flowchart LR
    H["head"] --> A["1 | next"] --> B["2 | next"] --> C["3 | next"] --> N["null"]
```

| Thao tác | Mảng | Linked list |
|---|---|---|
| Truy cập chỉ số `i` | `O(1)` | `O(n)` |
| Chèn/xoá ở đầu | `O(n)` | `O(1)` |
| Chèn/xoá khi đã có nút | `O(n)` | `O(1)` (doubly list để xoá) |
| Bộ nhớ, cache CPU | Liền nhau, nhanh | Rải rác, thêm con trỏ |

```ts
class ListNode {
  val: number;
  next: ListNode | null;
  constructor(val: number, next: ListNode | null = null) { this.val = val; this.next = next; }
}

const fromArray = (a: number[]) => a.reduceRight<ListNode | null>((next, v) => new ListNode(v, next), null);
const toArray = (n: ListNode | null) => { const out: number[] = []; for (; n; n = n.next) out.push(n.val); return out; };

// Đảo danh sách: O(n), bộ nhớ O(1)
function reverseList(head: ListNode | null): ListNode | null {
  let prev: ListNode | null = null;
  while (head) {
    const next: ListNode | null = head.next;
    head.next = prev;
    prev = head;
    head = next;
  }
  return prev;
}
console.log(toArray(reverseList(fromArray([1, 2, 3]))).join()); // 3,2,1

// Phát hiện vòng lặp: con trỏ nhanh và chậm (Floyd)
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
list.next!.next!.next = list;
console.log(hasCycle(list)); // true
```

> [!tip]
> Thêm một **nút giả (dummy head)** khi code có thể thay đổi nút đầu, đỡ phải viết nhánh riêng.

## Câu hỏi phỏng vấn

> [!question]- Làm queue bằng hai stack?
> Đẩy vào stack A; khi lấy ra, nếu stack B rỗng thì đổ hết A sang B rồi `pop` B. Mỗi phần tử chuyển tối đa một lần nên amortized `O(1)`.

> [!question]- LRU cache cài đặt thế nào?
> Hash map + doubly linked list để `get` và `put` đều `O(1)`. Trong JavaScript có thể tận dụng việc `Map` giữ thứ tự chèn: xoá rồi `set` lại khi truy cập, loại phần tử đầu khi quá dung lượng.
