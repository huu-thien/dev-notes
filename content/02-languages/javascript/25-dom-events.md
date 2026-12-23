---
title: "DOM và sự kiện trong browser"
status: done
---

# DOM và sự kiện trong browser

> [!summary] Tóm tắt 30 giây
> - **DOM** là cây object biểu diễn tài liệu, là **Web API** chứ không thuộc ngôn ngữ JavaScript.
> - Cây gồm **node**: element, text, comment; element có attribute.
> - Sự kiện đi 3 pha: capture → target → bubble.
> - ❌ `innerHTML` với dữ liệu người dùng là lỗ hổng **XSS**; dùng `textContent`.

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

| Hàm | Tác dụng |
|---|---|
| `alert(msg)` | Hộp thoại thông báo |
| `confirm(msg)` | Hỏi xác nhận, trả boolean |
| `prompt(msg)` | Nhập giá trị, trả chuỗi hoặc `null` |
| `console.log` | In ra tab Console |
| `setTimeout(fn, ms)` | Chạy **một lần** sau ít nhất `ms` mili giây |
| `setInterval(fn, ms)` | Lặp lại mỗi `ms` |

`alert`/`confirm`/`prompt` **chặn** trang; chỉ dùng khi thử nhanh, UI thật dùng `<dialog>`. Hủy timer bằng `clearTimeout`/`clearInterval`.

## 2. Cây DOM

```mermaid
flowchart TD
    D["document"] --> H["html"] --> B["body"]
    B --> H1["h1"] --> T["#text: Xin chào"]
    B --> P["p class='box'"]
```

`Node` → `Element` → `HTMLElement` → `HTMLInputElement`... Mỗi tầng thêm API.

## 3. Chọn element

| Method | Trả về | Cập nhật theo DOM |
|---|---|---|
| `getElementById('x')` | Element hoặc `null` | |
| `querySelector('.a > b')` | Element đầu tiên hoặc `null` | |
| `querySelectorAll('li')` | `NodeList` | **Tĩnh** |
| `getElementsByTagName('li')` | `HTMLCollection` | **Sống** |
| `getElementsByClassName('a')` | `HTMLCollection` | **Sống** |

Ngoài ra có `document.forms`, `document.images`, `document.links`. `el.closest(sel)` tìm ngược lên cha, `el.matches(sel)` kiểm tra selector.

```js
const items = [...document.querySelectorAll('li')];   // thành mảng thật
document.querySelector('#save')?.focus();
```

`document.write` đã lỗi thời: gọi sau khi trang nạp xong sẽ **xóa** cả tài liệu.

Script chạy trước khi element tồn tại sẽ nhận `null`: dùng `<script defer>`, `type="module"` hoặc sự kiện `DOMContentLoaded`.

## 4. Nội dung: textContent, innerText, innerHTML

| Thuộc tính | Đọc | Ghi |
|---|---|---|
| `textContent` | Toàn bộ text gốc, kể cả phần ẩn | Chuỗi thành text node |
| `innerText` | Text **như hiển thị** (theo CSS), tốn layout | Chuỗi thành text |
| `innerHTML` | HTML bên trong | **Parse HTML** thay nội dung con |
| `outerHTML` | HTML gồm cả element | **Thay thế** chính element |

```js
const box = document.querySelector('.box');
box.textContent = '<b>không in đậm</b>';   // hiện đúng chuỗi
box.innerHTML = '<h1>Đây là heading</h1>';  // thêm h1 bên trong box
box.outerHTML = '<h1>Đây là heading</h1>';  // box bị thay; biến box trỏ tới node đã rời trang
```

```js
// ❌ XSS: <img src=x onerror=...> sẽ chạy
el.innerHTML = userInput;
// ✅
el.textContent = userInput;
```

Buộc phải chèn HTML lạ thì sanitize (ví dụ DOMPurify) và bật Content Security Policy.

Tạo và chèn node:

```js
const li = document.createElement('li');
li.textContent = 'mới';
list.append(li);          // cuối
list.prepend(li);         // đầu (chuyển node, không nhân đôi)
li.before('x');
li.remove();
```

## 5. Attribute, class và style

```js
input.setAttribute('data-id', '5');
input.getAttribute('data-id');   // '5'
input.hasAttribute('disabled');
input.removeAttribute('data-id');
input.dataset.userId = '7';      // ↔ data-user-id
```

**Attribute** là giá trị trong HTML; **property** là trạng thái hiện tại của object. `input.value` (property) đổi khi người dùng gõ, `getAttribute('value')` vẫn là giá trị ban đầu.

```js
box.classList.add('red', 'blue');
box.classList.contains('red');   // true
box.classList.remove('blue');
box.classList.toggle('active');  // có thì xóa, không thì thêm

box.style.width = '100px';                       // cách 1
Object.assign(box.style, { height: '200px', backgroundColor: 'green' }); // cách 2
getComputedStyle(box).backgroundColor;           // đọc style đã tính
```

`element.style` chỉ là inline style. Ưu tiên đổi **class** để giữ CSS trong file CSS.

## 6. Gắn sự kiện

| Cách | Ví dụ | Nhược điểm |
|---|---|---|
| Attribute trong HTML | `<button onclick="save()">` | Trộn HTML và JS, cần hàm global, bị CSP chặn mặc định |
| Property | `btn.onclick = fn` | Chỉ **một** handler, gán sau ghi đè |
| `addEventListener` | `btn.addEventListener('click', fn)` | Viết dài hơn chút |

`addEventListener` được khuyến nghị: nhiều listener, có tùy chọn, gỡ được.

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

`removeEventListener` cần **đúng reference** hàm; arrow viết tại chỗ không gỡ được. Tùy chọn: `once`, `capture`, `passive` (hứa không `preventDefault`, giúp scroll mượt), `signal`.

## 7. Lan truyền và delegation

```mermaid
flowchart TD
    W["window"] -->|"1. capture"| P["ul"] -->|"capture"| C["li (target)"]
    C -->|"3. bubble"| P -->|"bubble"| W
```

| | Ý nghĩa |
|---|---|
| `event.target` | Node phát sinh sự kiện |
| `event.currentTarget` | Node đang chạy listener |
| `preventDefault()` | Bỏ hành vi mặc định (submit, theo link) |
| `stopPropagation()` | Không lan tiếp |
| `stopImmediatePropagation()` | Chặn cả listener khác trên cùng node |

```js
const e = new Event('submit', { cancelable: true });
const form = new EventTarget();
form.addEventListener('submit', (ev) => ev.preventDefault());
console.log(form.dispatchEvent(e), e.defaultPrevented); // false true
```

**Event delegation**: một listener ở cha xử lý cho mọi con, kể cả con thêm sau.

```js
list.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-id]');
  if (!btn || !list.contains(btn)) return;
  remove(btn.dataset.id);
});
```

Một số sự kiện không bubble (`focus`, `blur`, `mouseenter`); dùng `focusin`, `focusout`, `mouseover`.

## 8. Hiệu năng

- Đọc layout (`offsetHeight`, `getBoundingClientRect`) xen ghi style gây **forced reflow** lặp lại (layout thrashing). Đọc hết rồi ghi.
- Chèn nhiều node: gom bằng `DocumentFragment` hoặc `append(...nodes)`.
- Animation dùng `requestAnimationFrame` hoặc CSS `transform`/`opacity`.
- Theo dõi hiển thị/kích thước: `IntersectionObserver`, `ResizeObserver` thay vì nghe `scroll`.
- Debounce/throttle cho `input`, `resize` ([Closure](06-closures.md#5-debounce-và-throttle)).

## 9. Câu hỏi phỏng vấn

> [!question]- Các cách thêm sự kiện cho element?
> Attribute HTML, property `onclick`, `addEventListener`. Nên dùng cách cuối.

> [!question]- Event delegation là gì?
> Gắn listener ở tổ tiên, dựa vào bubbling và `event.target`; ít listener, hỗ trợ phần tử động.

> [!question]- `innerText` khác `textContent`?
> `innerText` theo hiển thị CSS và cần tính layout; `textContent` lấy nguyên text trong cây.

> [!question]- `preventDefault` khác `stopPropagation`?
> Một cái chặn hành vi mặc định của browser, một cái chặn sự kiện lan sang node khác.

## Tham khảo

- [MDN: Introduction to the DOM](https://developer.mozilla.org/en-US/docs/Web/API/Document_Object_Model/Introduction)
- [MDN: EventTarget.addEventListener](https://developer.mozilla.org/en-US/docs/Web/API/EventTarget/addEventListener)
- [DOM Standard](https://dom.spec.whatwg.org/)

---

- Trước đó: [Tính năng theo phiên bản](24-es2015-es2026.md)
- Tiếp theo: [Web Storage và cookie](26-web-storage-cookies.md)
