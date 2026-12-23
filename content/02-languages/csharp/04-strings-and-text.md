---
title: String, StringBuilder, Regex và Encoding
status: done
---

# String, StringBuilder, Regex và Encoding

> [!summary] Tóm tắt 30 giây
> - `string` là **reference type immutable**: mọi phép "sửa" đều tạo string mới.
> - `==` so sánh **nội dung**, phân biệt hoa thường. So sánh có ý đồ rõ ràng thì truyền `StringComparison`.
> - Nối trong vòng lặp dùng `StringBuilder`.
> - `char` là một đơn vị UTF-16 (2 byte), **không** phải một ký tự người dùng nhìn thấy.

## Mục lục

- [1. Cách viết chuỗi](#1-cách-viết-chuỗi)
- [2. Immutable và interning](#2-immutable-và-interning)
- [3. Thao tác thường dùng](#3-thao-tác-thường-dùng)
- [4. So sánh chuỗi](#4-so-sánh-chuỗi)
- [5. StringBuilder](#5-stringbuilder)
- [6. Format và interpolation](#6-format-và-interpolation)
- [7. Regex](#7-regex)
- [8. Unicode và encoding](#8-unicode-và-encoding)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Cách viết chuỗi

```csharp
var escaped = "C:\\temp\\a.txt";
var verbatim = @"C:\temp\a.txt";           // \ là ký tự thường
var quote = @"Nói ""xin chào""";           // "" bên trong @ cho ra một dấu "
Console.WriteLine(escaped == verbatim);    // True
Console.WriteLine(quote);                  // Nói "xin chào"

var name = "An";
Console.WriteLine($"Chào {name}, {1 + 2}"); // Chào An, 3
```

**Raw string literal** (C# 11): mở và đóng bằng ít nhất ba dấu `"`, không cần escape; thụt lề được cắt theo dòng đóng.

```csharp
var id = 7;
var json = $$"""
    {
      "id": {{id}},
      "path": "C:\temp"
    }
    """;
```

Với `$$`, biểu thức nội suy viết trong `{{ }}`, còn `{ }` đơn là ký tự thường. Chuỗi UTF-8: `"abc"u8` cho `ReadOnlySpan<byte>`.

## 2. Immutable và interning

```csharp
var a = "hello";
var b = a;
b += " world";
Console.WriteLine(a); // hello
Console.WriteLine(b); // hello world
```

Vì immutable nên string an toàn khi chia sẻ giữa các thread và làm key của dictionary.

Các literal giống nhau được **intern** (dùng chung một object):

```csharp
var x = "abc";
var y = "abc";
var z = new string(['a', 'b', 'c']);
Console.WriteLine(ReferenceEquals(x, y)); // True
Console.WriteLine(ReferenceEquals(x, z)); // False
Console.WriteLine(x == z);                // True
```

## 3. Thao tác thường dùng

```csharp
var s = "  Hello, World  ";
var t = s.Trim();                              // còn TrimStart, TrimEnd
Console.WriteLine(t.Length);                   // 12
Console.WriteLine(t.ToUpper());                // HELLO, WORLD
Console.WriteLine(t.ToLower());                // hello, world
Console.WriteLine(t.IndexOf('o'));             // 4
Console.WriteLine(t.LastIndexOf('o'));         // 8
Console.WriteLine(t.Contains("World"));        // True
Console.WriteLine(t.StartsWith("He"));         // True
Console.WriteLine(t.Substring(7));             // World
Console.WriteLine(t[..5]);                     // Hello
Console.WriteLine(t[^5..]);                    // World
Console.WriteLine(t.Replace("World", "C#"));   // Hello, C#
Console.WriteLine(t.Insert(5, "!"));           // Hello!, World
Console.WriteLine(t.Remove(5));                // Hello
Console.WriteLine("7".PadLeft(3, '0'));        // 007
Console.WriteLine("7".PadRight(3, '.'));       // 7..

var parts = "a, b,,c".Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
Console.WriteLine(parts.Length);               // 3
Console.WriteLine(string.Join("-", parts));    // a-b-c
Console.WriteLine(string.Concat("a", "b"));    // ab

Console.WriteLine(string.IsNullOrEmpty(""));        // True
Console.WriteLine(string.IsNullOrWhiteSpace("  ")); // True
```

## 4. So sánh chuỗi

| `StringComparison` | Dùng khi |
|---|---|
| `Ordinal` | Key, id, đường dẫn kỹ thuật, protocol |
| `OrdinalIgnoreCase` | Email, header HTTP, tên file trên Windows |
| `CurrentCulture` | Sắp xếp để hiển thị cho người dùng |
| `InvariantCulture` | Dữ liệu ngôn ngữ cần ổn định giữa các máy |

```csharp
Console.WriteLine("abc" == "ABC");                                       // False
Console.WriteLine(string.Equals("abc", "ABC", StringComparison.OrdinalIgnoreCase)); // True
Console.WriteLine(string.Compare("a", "b", StringComparison.Ordinal) < 0);          // True
```

> [!warning]
> ❌ `a.ToLower() == b.ToLower()`: tốn hai string tạm và phụ thuộc culture (ví dụ chữ `I` trong tiếng Thổ Nhĩ Kỳ). ✅ `string.Equals(a, b, StringComparison.OrdinalIgnoreCase)`.

Dictionary không phân biệt hoa thường: `new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase)`.

## 5. StringBuilder

Nối n chuỗi bằng `+=` trong vòng lặp copy lại toàn bộ mỗi lần, tổng chi phí O(n²). `StringBuilder` giữ buffer thay đổi được.

```csharp
using System.Text;

var sb = new StringBuilder();
for (var i = 1; i <= 3; i++) sb.Append(i).Append(';');
Console.WriteLine(sb.ToString());   // 1;2;3;

sb.Insert(0, "[").Append(']');
sb.Replace(";", ",");
sb.Remove(sb.Length - 2, 1);        // bỏ dấu phẩy cuối
Console.WriteLine(sb);              // [1,2,3]

sb.Clear();
sb.AppendFormat("{0}-{1}", "a", 2);
Console.WriteLine(sb);              // a-2
```

Nối vài chuỗi cố định trong một biểu thức thì cứ dùng `+` hoặc interpolation, compiler đã tối ưu.

## 6. Format và interpolation

Cú pháp: `{biểu_thức,độ_rộng:định_dạng}`. Độ rộng dương căn phải, âm căn trái.

```csharp
var i = 42;
Console.WriteLine($"[{i,6}]");     // [    42]
Console.WriteLine($"[{i,-6}]");    // [42    ]
Console.WriteLine($"{i:D5}");      // 00042
Console.WriteLine($"{i:X}");       // 2A
Console.WriteLine(string.Format("{0} + {1} = {2}", 1, 2, 3)); // 1 + 2 = 3
```

Định dạng số thực, tiền (`N2`, `C`) và ngày tháng phụ thuộc culture:

```csharp
using System.Globalization;

var price = 1234.5m;
Console.WriteLine(price.ToString("N2", CultureInfo.InvariantCulture));        // 1,234.50
Console.WriteLine(new DateOnly(2026, 12, 22).ToString("yyyy-MM-dd"));          // 2026-12-22
```

> [!tip]
> Logging thì **không** dùng interpolation; dùng message template để giữ dữ liệu có cấu trúc. Xem [cấu hình và logging](25-aspnetcore-config-logging.md).

## 7. Regex

```csharp
using System.Text.RegularExpressions;

var m = Regex.Match("Mã: AB-1234", @"(?<prefix>[A-Z]{2})-(?<num>\d{4})");
Console.WriteLine(m.Success);              // True
Console.WriteLine(m.Groups["num"].Value);  // 1234

Console.WriteLine(Regex.Replace("a1b22", @"\d+", "#"));  // a#b#
Console.WriteLine(Regex.IsMatch("user@example.com", @"^[^@\s]+@[^@\s]+\.[^@\s]+$")); // True
```

Với pattern cố định, dùng **source generator** (nhanh hơn, hợp Native AOT):

```csharp
public partial class Validators
{
    [GeneratedRegex(@"^[^@\s]+@[^@\s]+\.[^@\s]+$", RegexOptions.IgnoreCase)]
    public static partial Regex Email();
}
```

> [!warning]
> Pattern có lặp lồng nhau như `^(a+)+$` gặp input xấu sẽ **backtracking** bùng nổ (ReDoS). Với input từ người dùng: đặt `matchTimeout` hoặc `RegexOptions.NonBacktracking`.

Kiểm tra email bằng regex chỉ lọc thô; muốn chắc thì gửi mail xác nhận.

## 8. Unicode và encoding

```csharp
Console.WriteLine("é".Length);    // 1 (ký tự dựng sẵn U+00E9)
Console.WriteLine("😀".Length);   // 2 (surrogate pair)

var bytes = System.Text.Encoding.UTF8.GetBytes("Aế");
Console.WriteLine(bytes.Length);  // 4 (A: 1 byte, ế: 3 byte)
```

| Encoding | Kích thước mỗi code point |
|---|---|
| UTF-8 | 1–4 byte |
| UTF-16 | 2 hoặc 4 byte |
| UTF-32 | 4 byte |

- Duyệt đúng code point: `foreach (var rune in s.EnumerateRunes())`. Đúng "ký tự nhìn thấy" (grapheme): `StringInfo.GetTextElementEnumerator`.
- Tiếng Việt có thể ở dạng dựng sẵn (NFC) hoặc tổ hợp (NFD): hai chuỗi nhìn giống nhau nhưng `Ordinal` cho là khác. Chuẩn hóa bằng `s.Normalize()`.
- Trên .NET (Core), `Encoding.Default` là UTF-8.

## 9. Lỗi thường gặp

- ❌ `s.Trim();` rồi mong `s` đổi. ✅ `s = s.Trim();`
- ❌ Cắt chuỗi theo `Length` làm vỡ emoji. ✅ Cắt theo rune hoặc grapheme.
- ❌ Ghép SQL, HTML bằng nối chuỗi. ✅ Tham số hóa, encode.
- ❌ Ghi mật khẩu vào `string` rồi log ra. ✅ Không log dữ liệu nhạy cảm.

## 10. Câu hỏi phỏng vấn

> [!question]- Vì sao string immutable?
> An toàn khi chia sẻ giữa thread, làm key hash ổn định, cho phép interning, tránh bị sửa sau khi đã kiểm tra.

> [!question]- Khi nào dùng StringBuilder?
> Khi số lần nối không biết trước hoặc nằm trong vòng lặp.

> [!question]- String có phải value type không?
> Không, là reference type với value equality.

## Tham khảo

- [Strings](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/strings/)
- [Best practices so sánh chuỗi](https://learn.microsoft.com/en-us/dotnet/standard/base-types/best-practices-strings)
- [Regular expressions](https://learn.microsoft.com/en-us/dotnet/standard/base-types/regular-expressions)
- [Character encoding](https://learn.microsoft.com/en-us/dotnet/standard/base-types/character-encoding-introduction)

---

[← Null safety](03-null-safety.md) · [Control flow và pattern matching →](05-control-flow-pattern-matching.md)
