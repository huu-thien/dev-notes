---
title: "DOM và sự kiện trong browser"
status: done
---

# DOM và sự kiện trong browser

> [!summary] Tóm tắt
> - **DOM** là cây object biểu diễn tài liệu. Đây là **Web API** do browser cung cấp, không thuộc ngôn ngữ JavaScript; `document` không tồn tại trong Node.
> - Cây gồm **node**: element, text, comment. Mỗi element có attribute (giá trị trong HTML) và property (trạng thái hiện tại trong object).
> - Sự kiện đi qua 3 pha: capture (từ window xuống target), target, bubble (từ target lên window). Listener của cùng một node chạy theo thứ tự đăng ký.
> - `innerHTML` với dữ liệu người dùng là lỗ hổng **XSS**; dùng `textContent`.

## Mục lục

- [1. Hàm tiện ích của browser](#1-hàm-tiện-ích-của-browser)
- [2. Cây DOM](#2-cây-dom)
- [3. Chọn element](#3-chọn-element)
- [4. Nội dung: textContent, innerText, innerHTML](#4-nội-dung-textcontent-innertext-innerhtml)
- [5. Attribute, class và style](#5-attribute-class-và-style)
- [6. Gắn sự kiện](#6-gắn-sự-kiện)
- [7. Lan truyền và delegation](#7-lan-truyền-và-delegation)
- [8. Hiệu năng](#8-hiệu-năng)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Hàm tiện ích của browser

Browser cung cấp vài hàm tương tác với người dùng và thời gian. Chúng không phải phần của ECMAScript, nên Node không có `alert`, và `setTimeout` của Node không đi qua cùng hệ thống timer của trình duyệt.

| Hàm | Tác dụng |
|---|---|
| `alert(msg)` | Hộp thoại thông báo |
| `confirm(msg)` | Hỏi xác nhận, trả boolean |
| `prompt(msg)` | Nhập giá trị, trả chuỗi hoặc `null` |
| `console.log` | In ra tab Console |
| `setTimeout(fn, ms)` | Chạy **một lần** sau ít nhất `ms` mili giây |
| `setInterval(fn, ms)` | Lặp lại, mỗi lần cách nhau ít nhất `ms` |

`alert`, `confirm`, `prompt` **chặn** trang: đứng yên cho tới khi người dùng đóng hộp thoại, nên không dùng trong UI thật; dùng `<dialog>`. `setTimeout` không đảm bảo chạy đúng mốc: callback chỉ được gọi khi call stack rỗng và event loop lấy được task đó, nên nếu main thread đang bận, callback trễ hơn `ms`. Hủy timer bằng `clearTimeout`/`clearInterval` với id nhận được lúc tạo.

## 2. Cây DOM

Khi browser nhận HTML, nó parse thành cây node. Mỗi thẻ là một element node, mỗi đoạn chữ là một text node. Cây này là thứ được render; JavaScript thay đổi cây, và browser vẽ lại phần thay đổi.

```mermaid
flowchart TD
    D["document"] --> H["html"] --> B["body"]
    B --> H1["h1"] --> T["#text: Xin chào"]
    B --> P["p class='box'"]
```

Các lớp inheritance: `Node` là lớp gốc cho mọi thứ trong cây; `Element` thêm attribute và selector; `HTMLElement` thêm các thuộc tính đặc thù HTML như `style`, `dataset`; `HTMLInputElement` thêm `value`, `checked`. Vì vậy `input.value` có đó, còn `p.value` không có. Biết tầng nào cung cấp API nào giúp tra cứu nhanh.

## 3. Chọn element

| Method | Trả về | Cập nhật theo DOM |
|---|---|---|
| `getElementById('x')` | Element hoặc `null` | |
| `querySelector('.a > b')` | Element đầu tiên hoặc `null` | |
| `querySelectorAll('li')` | `NodeList` | **Tĩnh**: ảnh chụp tại thời điểm gọi |
| `getElementsByTagName('li')` | `HTMLCollection` | **Sống**: tự cập nhật khi cây đổi |
| `getElementsByClassName('a')` | `HTMLCollection` | **Sống** |

Sự khác biệt tĩnh/sống gây bug thật. Nếu lặp qua `getElementsByTagName('li')` và `append` thêm `li` trong vòng lặp, collection cứ dài thêm và vòng không bao giờ dừng. Với `querySelectorAll`, danh sách không đổi nên vòng lặp kết thúc.

Ngoài ra có `document.forms`, `document.images`, `document.links`. `el.closest(sel)` tìm ngược lên tổ tiên gần nhất khớp selector, và `el.matches(sel)` kiểm tra chính element đó.

```js
const items = [...document.querySelectorAll('li')];   // thành mảng thật
document.querySelector('#save')?.focus();
```

`document.write` đã lỗi thời. Gọi nó sau khi trang nạp xong sẽ **xóa** cả tài liệu, vì không còn parser đang chạy để chèn nội dung vào vị trí hiện tại.

Script chạy trước khi element tồn tại sẽ nhận `null`, vì parser chưa đọc tới thẻ đó. Có ba cách tránh: `<script defer>` (chạy sau khi parse xong, theo thứ tự), `type="module"` (mặc định defer), hoặc lắng nghe `DOMContentLoaded`.

## 4. Nội dung: textContent, innerText, innerHTML

| Thuộc tính | Đọc | Ghi |
|---|---|---|
| `textContent` | Toàn bộ text trong cây, kể cả phần bị ẩn bằng CSS | Chuỗi thành một text node, không parse |
| `innerText` | Text **như hiển thị** (theo CSS), phải tính layout | Chuỗi thành text, xử lý `\n` thành xuống dòng |
| `innerHTML` | HTML bên trong element | **Parse HTML** và thay nội dung con |
| `outerHTML` | HTML gồm cả chính element | **Thay thế** chính element trong cây |

```js
const box = document.querySelector('.box');
box.textContent = '<b>không in đậm</b>';   // hiện đúng chuỗi, không tạo thẻ b
box.innerHTML = '<h1>Đây là heading</h1>';  // thêm h1 bên trong box
box.outerHTML = '<h1>Đây là heading</h1>';  // box bị thay; biến box trỏ tới node đã rời trang
```

Điểm dễ nhầm nhất là `outerHTML`. Sau dòng cuối, biến `box` vẫn trỏ tới element cũ, nhưng element đó đã bị gỡ khỏi trang. Sửa nó không có tác dụng hiển thị.

Nguy cơ XSS nằm ở `innerHTML`: nó parse chuỗi như HTML, nên thẻ như `<img src=x onerror=...>` tự chạy script.

```js
// ❌ XSS: <img src=x onerror=...> sẽ chạy
el.innerHTML = userInput;
// ✅ dữ liệu được xem là text, không bao giờ parse thành HTML
el.textContent = userInput;
```

Khi bắt buộc phải chèn HTML không tin cậy (ví dụ nội dung rich text từ người dùng), sanitize trước bằng thư viện như DOMPurify, và bật Content Security Policy để giới hạn script chạy được ngay cả khi lọc sót.

Tạo và chèn node:

```js
const li = document.createElement('li');
li.textContent = 'mới';
list.append(li);          // cuối
list.prepend(li);         // đầu (chuyển node, không nhân đôi)
li.before('x');
li.remove();
```

Một node chỉ có một vị trí trong cây. `append` một node đã có sẵn sẽ **chuyển** nó, không tạo bản sao; muốn bản sao, dùng `cloneNode(true)`.

## 5. Attribute, class và style

```js
input.setAttribute('data-id', '5');
input.getAttribute('data-id');   // '5'
input.hasAttribute('disabled');
input.removeAttribute('data-id');
input.dataset.userId = '7';      // ↔ data-user-id
```

**Attribute** là giá trị được viết trong HTML. **Property** là trạng thái hiện tại của object JavaScript. Hai thứ này đồng bộ một chiều lúc đầu rồi tách ra: `input.value` (property) đổi khi người dùng gõ, còn `getAttribute('value')` vẫn là giá trị ban đầu trong HTML. Nếu cần biết người dùng đang nhập gì, đọc property; nếu cần biết giá trị khởi tạo, đọc attribute.

```js
box.classList.add('red', 'blue');
box.classList.contains('red');   // true
box.classList.remove('blue');
box.classList.toggle('active');  // có thì xóa, không thì thêm

box.style.width = '100px';                       // cách 1
Object.assign(box.style, { height: '200px', backgroundColor: 'green' }); // cách 2
getComputedStyle(box).backgroundColor;           // đọc style đã tính
```

`element.style` chỉ phản ánh inline style, tức là style gắn trực tiếp trên element. `getComputedStyle` trả về giá trị sau khi áp dụng mọi nguồn CSS, nhưng là giá trị đọc, không sửa được. Ưu tiên đổi **class** để giữ CSS trong file CSS, và để trình duyệt áp dụng theo cascade và media query.

## 6. Gắn sự kiện

| Cách | Ví dụ | Nhược điểm |
|---|---|---|
| Attribute trong HTML | `<button onclick="save()">` | Trộn HTML và JS, cần hàm global, bị CSP chặn mặc định |
| Property | `btn.onclick = fn` | Chỉ **một** handler, gán sau sẽ ghi đè |
| `addEventListener` | `btn.addEventListener('click', fn)` | Viết dài hơn chút |

`addEventListener` được khuyến nghị vì nó cho nhiều listener cùng loại trên một node, có tùy chọn, và gỡ được. Property `onclick` chỉ giữ một hàm: gọi `btn.onclick = fn2` sẽ xóa `fn1`.

```js
const target = new EventTarget();
const a = () => console.log('A');
target.addEventListener('click', a);
target.addEventListener('click', a);                 // trùng: bị bỏ qua
target.addEventListener('click', () => console.log('B'));
target.dispatchEvent(new Event('click'));
target.removeEventListener('click', a);
target.addEventListener('click', () => console.log('một lần'), { once: true });
target.dispatchEvent(new Event('click'));
target.dispatchEvent(new Event('click'));
// in ra: A | B | B | một lần | B
```

Ví dụ này đã chạy đúng trên Node 26.15.1 với `EventTarget` có sẵn; đây là `EventTarget` của Node, không có cây DOM, nên chỉ kiểm chứng được phần đăng ký và dispatch chứ không kiểm chứng lan truyền qua cây. Đăng ký `a` hai lần chỉ có một listener vì cặp (type, hàm, capture) là khóa: trùng thì bỏ qua. Vì vậy `removeEventListener` cần **đúng reference** hàm đã đăng ký: arrow viết tại chỗ tạo hàm mới mỗi lần, không gỡ được. Đó là lý do cần giữ reference trong biến, hoặc dùng `AbortController` qua tùy chọn `signal`.

Các tùy chọn quan trọng: `once` (tự gỡ sau lần đầu), `capture` (chạy ở pha capture thay vì bubble), `passive` (hứa không gọi `preventDefault`, nhờ đó browser cuộn mượt mà không chờ listener), `signal` (gỡ khi `abort()`).

## 7. Lan truyền và delegation

Khi người dùng click vào một element, browser không gọi listener ngay tại element đó theo kiểu đơn giản. Sự kiện đi qua cây theo ba pha, theo DOM Standard:

```mermaid
flowchart TD
    W["window"] -->|"1. capture"| P["ul"] -->|"2. capture"| C["li (target)"]
    C -->|"3. target và bubble"| P -->|"4. bubble"| W
```

Pha **capture** đi từ `window` xuống tới phần tử cha của target. Pha **target** chạy listener ở chính target. Pha **bubble** đi ngược từ target lên `window`. Hầu hết code chỉ dùng bubble (mặc định); capture hữu ích khi cần chặn sự kiện trước khi nó tới con.

Ví dụ dưới đây là thứ tự theo đặc tả. Đoạn này cần chạy trong console của một trang có `<ul id="list"><li id="item">` để kiểm chứng; chưa chạy trong trình duyệt trong phiên viết bài này.

```js
const list = document.querySelector('#list');
const item = document.querySelector('#item');
window.addEventListener('click', () => console.log('1 window capture'), true);
list.addEventListener('click', () => console.log('2 ul capture'), true);
item.addEventListener('click', () => console.log('3 li target, capture'), true);
item.addEventListener('click', () => console.log('4 li target, bubble'));
list.addEventListener('click', () => console.log('5 ul bubble'));
window.addEventListener('click', () => console.log('6 window bubble'));
item.click();
// theo DOM Standard hiện hành: 1 | 2 | 3 | 4 | 5 | 6
```

Hai chi tiết cần nhớ. Thứ nhất, ở pha target, listener capture chạy trước listener bubble trên cùng node; các trình duyệt cũ hơn (trước Chrome 89) theo thứ tự đăng ký cho cả hai, nên kết quả có thể khác với bản cũ. Thứ hai, `stopPropagation()` gọi trong listener capture của `ul` (số 2) sẽ chặn mọi thứ phía sau: 3 đến 6 không chạy. `stopImmediatePropagation()` còn chặn cả các listener khác đăng ký sau trên cùng node.

| | Ý nghĩa |
|---|---|
| `event.target` | Node phát sinh sự kiện (nơi người dùng thật sự click) |
| `event.currentTarget` | Node đang chạy listener; thay đổi theo từng bước lan truyền |
| `event.eventPhase` | Pha hiện tại: capture, target hoặc bubble |
| `preventDefault()` | Bỏ hành vi mặc định của browser (submit form, theo link), không ảnh hưởng lan truyền |
| `stopPropagation()` | Không cho sự kiện lan sang node khác |
| `stopImmediatePropagation()` | Chặn cả listener khác trên cùng node |

`preventDefault` và `stopPropagation` là hai việc khác nhau. Một cái chặn hành vi mặc định của browser; một cái chặn lan truyền trong cây. Chỉ có `preventDefault` có tác dụng với sự kiện `cancelable`.

```js
const e = new Event('submit', { cancelable: true });
const form = new EventTarget();
form.addEventListener('submit', (ev) => ev.preventDefault());
console.log(form.dispatchEvent(e), e.defaultPrevented); // false true
```

`dispatchEvent` trả về `false` khi listener gọi `preventDefault` trên sự kiện cancelable; đó là cách code biết hành vi mặc định đã bị hủy.

**Event delegation**: thay vì gắn listener cho từng con, gắn một listener ở cha. Khi con được click, sự kiện bubble lên cha, và cha dùng `event.target` để biết con nào. Con thêm sau cũng được xử lý, vì listener nằm ở cha từ đầu.

```js
list.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-id]');
  if (!btn || !list.contains(btn)) return;
  remove(btn.dataset.id);
});
```

`closest` quan trọng vì `e.target` có thể là con của nút (ví dụ icon bên trong nút). `list.contains(btn)` đảm bảo nút tìm được nằm trong list, không phải nút ở chỗ khác cùng cây.

Một số sự kiện không bubble: `focus`, `blur`, `mouseenter`, `mouseleave`. Với các sự kiện này, delegation dùng bản bubble tương ứng: `focusin`, `focusout`, `mouseover`, `mouseout`.

## 8. Hiệu năng

Browser vẽ trang theo chu kỳ, và việc tính layout (vị trí, kích thước) là bước tốn kém. Ghi style làm layout bị đánh dấu là cũ (dirty). Khi code đọc một thuộc tính layout ngay sau khi ghi style, browser phải tính lại layout đồng bộ để trả giá trị đúng. Lặp lại kiểu này trong vòng lặp gây **forced reflow** nhiều lần, tức layout thrashing.

```js
// ❌ mỗi vòng ghi rồi đọc: layout tính lại N lần
for (const el of els) {
  el.style.width = el.parentElement.offsetWidth + 'px';
}
// ✅ đọc hết trước, ghi sau: layout tính một lần
const widths = els.map((el) => el.parentElement.offsetWidth);
els.forEach((el, i) => { el.style.width = widths[i] + 'px'; });
```

Chèn nhiều node: gom bằng `DocumentFragment` hoặc truyền nhiều node vào một lần `append(...nodes)`, để browser chỉ cập nhật cây một lần thay vì mỗi node. Animation dùng `requestAnimationFrame` để đồng bộ với chu kỳ vẽ, và chỉ đổi `transform` và `opacity` vì hai thuộc tính này được compositor xử lý mà không cần tính lại layout.

Theo dõi hiển thị hoặc kích thước: `IntersectionObserver` và `ResizeObserver` báo khi element vào khung nhìn hoặc đổi kích thước, thay vì nghe `scroll` và đọc layout liên tục. Với `input` và `resize`, dùng debounce hoặc throttle ([Closure](06-closures.md#5-debounce-và-throttle)).

## 9. Câu hỏi phỏng vấn

> [!question]- Các cách thêm sự kiện cho element?
> Attribute HTML, property `onclick`, `addEventListener`. Nên dùng `addEventListener`: nhiều listener cùng lúc, có tùy chọn `once`, `signal`, `passive`, và gỡ được bằng reference hoặc `AbortController`.

> [!question]- Event delegation là gì, vì sao hiệu quả?
> Gắn listener ở tổ tiên và dựa vào bubbling: sự kiện từ con lan lên cha, cha xác định con qua `event.target.closest(...)`. Chỉ một listener cho danh sách lớn hoặc danh sách động, và không phải gắn lại khi thêm con mới.

> [!question]- Thứ tự gọi listener khi click vào một phần tử lồng trong cha?
> Pha capture đi từ `window` xuống tới cha của target, rồi target, rồi bubble đi lên `window`. Với `<ul><li>` và click vào `li`: capture trên `ul` chạy trước listener trên `li`, rồi bubble trên `li`, rồi bubble trên `ul`. Listener cùng node chạy theo thứ tự đăng ký (capture trước bubble ở target theo spec hiện hành).

> [!question]- `innerText` khác `textContent` ở đâu?
> `innerText` chỉ trả text đang hiển thị (theo CSS, ẩn thì không có) và phải tính layout, nên chậm hơn. `textContent` lấy toàn bộ text trong cây, kể cả phần ẩn, và không cần layout.

> [!question]- `preventDefault` khác `stopPropagation` thế nào?
> `preventDefault` chặn hành vi mặc định của browser (submit form, điều hướng link). `stopPropagation` chặn sự kiện lan sang node khác trong cây. Gọi cái này không tự động gọi cái kia.

## Tham khảo

- [MDN: Introduction to the DOM](https://developer.mozilla.org/en-US/docs/Web/API/Document_Object_Model/Introduction)
- [MDN: EventTarget.addEventListener](https://developer.mozilla.org/en-US/docs/Web/API/EventTarget/addEventListener)
- [DOM Standard](https://dom.spec.whatwg.org/)

---

- Trước đó: [Tính năng theo phiên bản](24-es2015-es2026.md)
- Tiếp theo: [Web Storage và cookie](26-web-storage-cookies.md)
