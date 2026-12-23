---
title: Collections và độ phức tạp
status: done
---

# Collections và độ phức tạp

> [!summary] Tóm tắt 30 giây
> - Mặc định: **`List<T>`** cho dãy, **`Dictionary<K,V>`** cho tra cứu theo key, **`HashSet<T>`** cho tập không trùng.
> - `List.Contains` là O(n); `HashSet.Contains` trung bình O(1).
> - `Dictionary` và `HashSet` **không đảm bảo thứ tự** và không truy cập theo vị trí.
> - Nhận tham số bằng interface hẹp nhất đủ dùng (`IReadOnlyList<T>`, `IEnumerable<T>`).

## Mục lục

- [1. Interface nền](#1-interface-nền)
- [2. Bảng độ phức tạp](#2-bảng-độ-phức-tạp)
- [3. List](#3-list)
- [4. Sắp xếp và so sánh](#4-sắp-xếp-và-so-sánh)
- [5. Dictionary](#5-dictionary)
- [6. HashSet và SortedSet](#6-hashset-và-sortedset)
- [7. Queue, Stack, PriorityQueue, LinkedList](#7-queue-stack-priorityqueue-linkedlist)
- [8. Chỉ đọc, bất biến, frozen, quan sát được](#8-chỉ-đọc-bất-biến-frozen-quan-sát-được)
- [9. Tự viết collection với yield](#9-tự-viết-collection-với-yield)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)

## 1. Interface nền

```mermaid
classDiagram
    IEnumerable <|-- ICollection
    ICollection <|-- IList
    ICollection <|-- ISet
    ICollection <|-- IDictionary
    IEnumerable <|-- IReadOnlyCollection
    IReadOnlyCollection <|-- IReadOnlyList
```

| Interface | Cho phép |
|---|---|
| `IEnumerable<T>` | Duyệt |
| `IReadOnlyCollection<T>` | Duyệt + `Count` |
| `IReadOnlyList<T>` | + truy cập theo index |
| `ICollection<T>` | `Add`, `Remove`, `Contains`, `Count` |
| `IList<T>` | + index, `Insert` |
| `ISet<T>` | Phép toán tập hợp |
| `IDictionary<K,V>` | Key → value |
| `ILookup<K,V>` | Key → nhiều value, chỉ đọc (`ToLookup`) |

Namespace: `System.Collections.Generic` (dùng hằng ngày), `System.Collections.Concurrent`, `System.Collections.Immutable`, `System.Collections.Frozen`. Namespace `System.Collections` (không generic: `ArrayList`, `Hashtable`) là đồ cũ, tránh dùng.

## 2. Bảng độ phức tạp

| Cấu trúc | Truy cập | Tìm | Thêm | Xóa | Bên trong |
|---|---|---|---|---|---|
| `T[]` | O(1) | O(n) | cố định | cố định | Mảng |
| `List<T>` | O(1) | O(n) | cuối O(1)*, giữa O(n) | O(n) | Mảng động |
| `LinkedList<T>` | O(n) | O(n) | O(1) khi có node | O(1) khi có node | Danh sách liên kết đôi |
| `Dictionary<K,V>` | theo key O(1) | O(1) | O(1)* | O(1) | Hash table |
| `HashSet<T>` | | O(1) | O(1)* | O(1) | Hash table |
| `SortedDictionary<K,V>` | O(log n) | O(log n) | O(log n) | O(log n) | Cây cân bằng |
| `SortedList<K,V>` | index O(1) | O(log n) | O(n) | O(n) | Hai mảng |
| `SortedSet<T>` | | O(log n) | O(log n) | O(log n) | Cây đỏ đen |
| `Queue<T>` / `Stack<T>` | đầu/đỉnh O(1) | O(n) | O(1)* | O(1) | Mảng |
| `PriorityQueue<E,P>` | xem nhỏ nhất O(1) | | O(log n) | O(log n) | Heap |

\* amortized. O(1) của hash table là trung bình; hash tệ có thể xuống O(n).

## 3. List

`List<T>` giữ một mảng; đầy thì cấp mảng lớn gấp đôi rồi copy. Biết trước kích thước thì truyền capacity.

```csharp
var list = new List<int>(capacity: 10) { 3, 1 };
list.Add(4);                        // [3,1,4]
list.AddRange([1, 5]);              // [3,1,4,1,5]
list.Insert(0, 9);                  // [9,3,1,4,1,5]
list.InsertRange(1, [8, 8]);        // [9,8,8,3,1,4,1,5]
list.Remove(8);                     // xóa phần tử 8 đầu tiên
list.RemoveAt(0);                   // [8,3,1,4,1,5]
list.RemoveRange(0, 1);             // [3,1,4,1,5]
list.RemoveAll(x => x == 1);        // [3,4,5]

Console.WriteLine(list.Count);                    // 3
Console.WriteLine(list[^1]);                      // 5
Console.WriteLine(list.IndexOf(4));               // 1
Console.WriteLine(list.Contains(7));              // False
Console.WriteLine(list.Find(x => x > 3));         // 4
Console.WriteLine(list.FindLast(x => x > 3));     // 5
Console.WriteLine(list.FindIndex(x => x > 4));    // 2
Console.WriteLine(list.FindAll(x => x > 3).Count);// 2
list.Reverse();                                   // [5,4,3]
int[] arr = list.ToArray();
list.Clear();
```

`Find` không tìm thấy trả `default` (`0` với `int`), dễ nhầm với giá trị thật.

## 4. Sắp xếp và so sánh

`CompareTo(other)`: **âm** → this đứng trước, **0** → ngang, **dương** → đứng sau.

```csharp
var people = new List<Person> { new("Bo", 30), new("An", 25), new("Cy", 30) };

people.Sort();                                              // theo IComparable<Person>
Console.WriteLine(people[0].Name);                          // An

people.Sort((a, b) => b.Age.CompareTo(a.Age));              // Comparison<T>: tuổi giảm dần
Console.WriteLine(people[^1].Name);                         // An

var byName = people.OrderByDescending(p => p.Age).ThenBy(p => p.Name);
Console.WriteLine(string.Join(",", byName.Select(p => p.Name)));  // Bo,Cy,An

record Person(string Name, int Age) : IComparable<Person>
{
    public int CompareTo(Person? other) => Age.CompareTo(other?.Age);
}
```

- `List.Sort` sửa tại chỗ và **không ổn định** (phần tử bằng nhau có thể đổi chỗ). LINQ `OrderBy` ổn định và tạo dãy mới.
- `IComparer<T>`: tiêu chí sắp xếp tách rời. `IEqualityComparer<T>`: cách so bằng và hash cho Dictionary/HashSet.
- `IFormattable`: cho phép `ToString(format, provider)`.

## 5. Dictionary

```csharp
var stock = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase)
{
    ["apple"] = 5,
};

stock["banana"] = 3;                       // thêm hoặc ghi đè
Console.WriteLine(stock.TryAdd("Apple", 9));         // False
// stock.Add("apple", 1);                  // ArgumentException: trùng key
Console.WriteLine(stock.TryGetValue("APPLE", out var n) ? n : 0);  // 5
Console.WriteLine(stock.ContainsKey("kiwi"));        // False
Console.WriteLine(stock.ContainsValue(3));           // True  (O(n))
Console.WriteLine(stock.GetValueOrDefault("kiwi"));  // 0
stock.Remove("banana");
Console.WriteLine(stock.Count);                      // 1

foreach (var (key, value) in stock) Console.WriteLine($"{key}={value}"); // apple=5
// var x = stock["kiwi"];                  // KeyNotFoundException
```

Đếm tần suất:

```csharp
var counts = new Dictionary<char, int>();
foreach (var c in "banana")
    counts[c] = counts.GetValueOrDefault(c) + 1;
Console.WriteLine(counts['a']);   // 3
```

`SortedDictionary` và `SortedList` duyệt theo key tăng dần. `SortedList` tốn ít bộ nhớ hơn, truy cập theo index được, nhanh khi nạp dữ liệu đã sắp xếp; `SortedDictionary` thêm xóa dữ liệu lộn xộn nhanh hơn. `OrderedDictionary<K,V>` (.NET 9) giữ thứ tự chèn và truy cập được theo index.

## 6. HashSet và SortedSet

```csharp
var a = new HashSet<int> { 1, 2, 3 };
Console.WriteLine(a.Add(3));        // False (đã có)
Console.WriteLine(a.Contains(2));   // True

var b = new HashSet<int> { 3, 4 };
a.UnionWith(b);                     // {1,2,3,4}
Console.WriteLine(a.Count);         // 4
a.IntersectWith([2, 3, 9]);         // {2,3}
a.ExceptWith([3]);                  // {2}
Console.WriteLine(a.IsSubsetOf([1, 2]));     // True
Console.WriteLine(a.IsSupersetOf([2]));      // True

var sorted = new SortedSet<int> { 5, 1, 3 };
Console.WriteLine(string.Join(",", sorted));                 // 1,3,5
Console.WriteLine($"{sorted.Min} {sorted.Max}");             // 1 5
Console.WriteLine(sorted.GetViewBetween(2, 5).Count);        // 2
```

Các phép `UnionWith`... **sửa** tập hiện tại.

## 7. Queue, Stack, PriorityQueue, LinkedList

```csharp
var q = new Queue<string>();        // FIFO
q.Enqueue("a"); q.Enqueue("b");
Console.WriteLine(q.Peek());        // a
Console.WriteLine(q.Dequeue());     // a
Console.WriteLine(q.Count);         // 1

var s = new Stack<string>();        // LIFO
s.Push("a"); s.Push("b");
Console.WriteLine(s.Peek());        // b
Console.WriteLine(s.Pop());         // b
Console.WriteLine(s.TryPop(out var top) ? top : "-");  // a

var pq = new PriorityQueue<string, int>();  // priority nhỏ ra trước
pq.Enqueue("thấp", 3); pq.Enqueue("cao", 1);
Console.WriteLine(pq.Dequeue());    // cao

var ll = new LinkedList<int>();
var two = ll.AddLast(2);
ll.AddFirst(1);
ll.AddAfter(two, 3);
ll.AddBefore(two, 0);
Console.WriteLine(string.Join(",", ll));   // 1,0,2,3
ll.Remove(0);
Console.WriteLine(ll.Find(2)?.Next?.Value); // 3
```

## 8. Chỉ đọc, bất biến, frozen, quan sát được

| Loại | Ý nghĩa |
|---|---|
| `IReadOnlyList<T>`, `AsReadOnly()` | **View** không cho ghi; bản gốc đổi thì view đổi |
| `ImmutableList<T>`, `ImmutableDictionary` | Không đổi được; "sửa" trả về bản mới |
| `FrozenDictionary`, `FrozenSet` | Tạo một lần, tối ưu đọc (cấu hình, bảng tra) |

```csharp
using System.Collections.Immutable;

var v1 = ImmutableList.Create(1, 2);
var v2 = v1.Add(3);
Console.WriteLine($"{v1.Count} {v2.Count}");   // 2 3
```

`ObservableCollection<T>` phát `CollectionChanged` (action `Add`, `Remove`, `Replace`, `Move`, `Reset`) để UI như WPF tự cập nhật. Đổi **property của phần tử** thì phần tử phải implement `INotifyPropertyChanged`.

```csharp
using System.Collections.ObjectModel;

var items = new ObservableCollection<string>();
items.CollectionChanged += (_, e) => Console.WriteLine(e.Action);
items.Add("a");       // Add
items[0] = "b";       // Replace
items.RemoveAt(0);    // Remove
items.Clear();        // Reset
```

**Collection expression** (C# 12) dùng một cú pháp cho nhiều loại; C# 15 cho truyền tham số constructor:

```csharp
List<int> a = [1, 2];
int[] b = [.. a, 3];               // spread
Span<int> c = [4, 5];
HashSet<string> set = [with(StringComparer.OrdinalIgnoreCase), "Hi", "HI"];  // C# 15
Console.WriteLine(set.Count);      // 1
```

Collection dùng đa luồng xem [concurrency](18-threading-concurrency.md#5-concurrent-collections).

## 9. Tự viết collection với yield

```csharp
var list = new Playlist { "a", "b" };
Console.WriteLine(string.Join(",", list));   // a,b

public class Playlist : IEnumerable<string>
{
    private readonly List<string> _songs = [];
    public void Add(string s) => _songs.Add(s);   // có Add → dùng được initializer

    public IEnumerator<string> GetEnumerator()
    {
        foreach (var s in _songs) yield return s;
    }

    System.Collections.IEnumerator System.Collections.IEnumerable.GetEnumerator() => GetEnumerator();
}
```

`yield return` bảo compiler sinh state machine `Current` / `MoveNext` thay cho bạn.

## 10. Lỗi thường gặp

- ❌ `Contains` trên `List` bên trong vòng lặp → O(n²). ✅ Đổi sang `HashSet`.
- ❌ Key là object mutable, đổi field sau khi thêm → không tìm lại được.
- ❌ Dựa vào thứ tự duyệt của `Dictionary`.
- ❌ `ContainsKey` rồi `[key]` (tra hai lần). ✅ `TryGetValue`.
- ❌ `for (var i = 1; i < list.Count - 1; i++)` bỏ sót đầu và cuối.

## 11. Câu hỏi phỏng vấn

> [!question]- Dictionary hoạt động thế nào?
> Băm key thành bucket, xử lý va chạm bằng chuỗi; cần `Equals` và `GetHashCode` nhất quán. Đầy thì resize và băm lại.

> [!question]- List và LinkedList?
> `List` là mảng liên tục: index O(1), thân thiện cache. `LinkedList` chèn xóa O(1) khi đã có node nhưng tìm O(n) và tốn cấp phát.

> [!question]- Array và List?
> Array cố định kích thước; List co giãn.

> [!question]- IReadOnlyList có đảm bảo bất biến?
> Không, chỉ là giao diện chỉ đọc.

## Tham khảo

- [Collections](https://learn.microsoft.com/en-us/dotnet/standard/collections/)
- [Độ phức tạp của collection](https://learn.microsoft.com/en-us/dotnet/standard/collections/selecting-a-collection-class)
- [Collection expressions](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/collection-expressions)

---

[← Extension members](12-extension-members.md) · [LINQ →](14-linq.md)
