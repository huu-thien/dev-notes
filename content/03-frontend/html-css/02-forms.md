---
title: "Forms: input, label, validation và gửi dữ liệu"
status: done
---

# Forms: input, label, validation và gửi dữ liệu

> [!summary] Tóm tắt 30 giây
> - `<form>` hoạt động **không cần JavaScript**: browser gom các control có `name` rồi gửi theo `action` + `method`.
> - Mỗi control cần một `<label>`. Placeholder không phải label.
> - Constraint Validation (`required`, `type`, `pattern`…) miễn phí ở client, nhưng **server vẫn phải validate**.
> - `:user-invalid` (Widely) chỉ báo lỗi sau khi người dùng đã tương tác.

## Mục lục

- [1. Form gửi dữ liệu thế nào](#1-form-gửi-dữ-liệu-thế-nào)
- [2. Label](#2-label)
- [3. Chọn đúng type, autocomplete, inputmode](#3-chọn-đúng-type-autocomplete-inputmode)
- [4. Validation](#4-validation)
- [5. Gửi bằng JavaScript](#5-gửi-bằng-javascript)
- [6. Style control: radio, checkbox, select](#6-style-control-radio-checkbox-select)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)

## 1. Form gửi dữ liệu thế nào

```html
<form action="/search" method="get">
  <label for="q">Từ khoá</label>
  <input id="q" name="q" type="search" required>
  <button type="submit">Tìm</button>
</form>
```

| Thuộc tính | Ý nghĩa |
|---|---|
| `action` | URL nhận dữ liệu. Bỏ trống thì gửi về URL hiện tại |
| `method` | `get` (mặc định), `post`, hoặc `dialog` (đóng `<dialog>`) |
| `enctype` | Chỉ với `post`: `application/x-www-form-urlencoded` (mặc định), `multipart/form-data` (**bắt buộc khi upload file**), `text/plain` |
| `target` | `_self` (mặc định), `_blank`, `_parent`, `_top` |
| `novalidate` | Tắt validation có sẵn |

| | GET | POST |
|---|---|---|
| Dữ liệu ở đâu | Query string | Request body |
| Bookmark, share, cache | Được | Không |
| Ngữ nghĩa | Đọc, không đổi dữ liệu | Thay đổi dữ liệu |
| Dữ liệu lớn, file | Không | Được |
| Lộ trong log, history | Có | Ít hơn |

> [!warning] POST không mã hoá gì cả
> "POST an toàn cho dữ liệu nhạy cảm" chỉ đúng ở chỗ dữ liệu không nằm trên URL. Bảo mật trên đường truyền là việc của **HTTPS**, và form POST đổi dữ liệu còn cần chống CSRF (SameSite cookie, token).

Chỉ control **có `name`**, không `disabled`, mới được gửi. Checkbox/radio chỉ gửi khi được chọn.

| Thuộc tính | Gửi giá trị | Focus được | Người dùng sửa được |
|---|---|---|---|
| `disabled` | Không | Không | Không |
| `readonly` | Có | Có | Không |

Khi nhấn Enter trong một ô text, browser kích hoạt **nút submit đầu tiên** của form (implicit submission). Nút không ghi `type` trong form mặc định là `submit`, nên nút phụ phải ghi `type="button"`.

## 2. Label

`<label>` gắn mô tả với control: screen reader đọc tên ô, và bấm vào chữ sẽ focus/toggle control (vùng bấm lớn hơn).

```html
<!-- Cách 1: for trỏ tới id -->
<label for="email">Email</label>
<input id="email" name="email" type="email">

<!-- Cách 2: bọc control -->
<label>
  <input type="checkbox" name="agree" required>
  Tôi đồng ý điều khoản
</label>
```

Nhóm radio/checkbox dùng `fieldset` + `legend`:

```html
<fieldset>
  <legend>Hình thức nhận hàng</legend>
  <label><input type="radio" name="ship" value="home" checked> Giao tận nhà</label>
  <label><input type="radio" name="ship" value="store"> Nhận tại cửa hàng</label>
</fieldset>
```

Gợi ý và lỗi liên kết bằng `aria-describedby`:

```html
<label for="pw">Mật khẩu</label>
<input id="pw" name="password" type="password" minlength="12"
       autocomplete="new-password" aria-describedby="pw-hint">
<p id="pw-hint">Ít nhất 12 ký tự.</p>
```

## 3. Chọn đúng type, autocomplete, inputmode

| Nhu cầu | Khai báo | Được gì |
|---|---|---|
| Email | `type="email"` | Bàn phím có `@`, validate định dạng |
| Số điện thoại | `type="tel" autocomplete="tel"` | Bàn phím số, không ép định dạng |
| Mã OTP | `type="text" inputmode="numeric" autocomplete="one-time-code"` | Gợi ý mã từ SMS |
| Mã số (CCCD, mã bưu điện) | `inputmode="numeric"`, **không** `type="number"` | Giữ số 0 đầu, không có nút tăng giảm |
| Số lượng | `type="number" min="1" step="1"` | Đúng nghĩa "con số" |
| Mật khẩu | `current-password` / `new-password` | Password manager hoạt động đúng |
| Ngày | `type="date"` | Picker native, `value` luôn dạng `YYYY-MM-DD` |
| Tìm kiếm | `type="search"` | Nút xoá, phím "Search" |

`autocomplete` dùng token chuẩn (`name`, `email`, `street-address`, `cc-number`…). WCAG 1.3.5 yêu cầu khai báo mục đích ô nhập thông tin cá nhân.

Textarea tự cao theo nội dung không cần JS:

```css
textarea { field-sizing: content; min-block-size: 3lh; } /* Baseline Newly 06/2026 */
```

## 4. Validation

```html
<input name="username" required minlength="3" maxlength="20"
       pattern="[a-z0-9_]+" title="Chữ thường, số, gạch dưới">
```

`pattern` được biên dịch với flag `v` và phải khớp **toàn bộ** giá trị, không cần `^…$`. Trong flag `v`, một số ký tự trong `[]` (như `-`, `(`, `)`, `/`) phải escape.

| API | Tác dụng |
|---|---|
| `input.validity` | `valueMissing`, `typeMismatch`, `patternMismatch`, `tooShort`, `rangeUnderflow`, `customError`… |
| `input.setCustomValidity(msg)` | Đặt lỗi riêng. Chuỗi rỗng là hợp lệ |
| `form.checkValidity()` | Trả boolean, bắn event `invalid` |
| `form.reportValidity()` | Như trên và hiện bong bóng lỗi |
| `form.requestSubmit()` | Submit **có** validate và bắn `submit`. `form.submit()` thì bỏ qua cả hai |

```css
/* ❌ :invalid đỏ ngay khi trang vừa mở */
input:invalid { border-color: crimson; }

/* ✅ chỉ sau khi người dùng đã tương tác hoặc đã submit */
input:user-invalid { border-color: crimson; }
input:user-valid { border-color: seagreen; }
```

Ràng buộc giữa nhiều ô:

```html
<form id="signup">
  <label>Mật khẩu <input type="password" name="password" required minlength="12"></label>
  <label>Nhập lại <input type="password" name="confirm" required></label>
  <button>Đăng ký</button>
</form>
<script type="module">
  const form = document.querySelector('#signup');
  const { password, confirm } = form.elements;
  form.addEventListener('input', () => {
    confirm.setCustomValidity(confirm.value === password.value ? '' : 'Mật khẩu không khớp');
  });
</script>
```

## 5. Gửi bằng JavaScript

Giữ `action`/`method` thật rồi "nâng cấp" (progressive enhancement):

```html
<form id="contact" action="/api/contact" method="post">
  <label>Email <input type="email" name="email" required></label>
  <label>Nội dung <textarea name="message" required></textarea></label>
  <button>Gửi</button>
  <output aria-live="polite"></output>
</form>

<script type="module">
  const form = document.querySelector('#contact');
  const out = form.querySelector('output');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.submitter;
    const data = new FormData(form, button);
    button.disabled = true; // chặn double submit, server vẫn nên idempotent
    try {
      const res = await fetch(form.action, { method: form.method, body: data });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      out.textContent = 'Đã gửi.';
      form.reset();
    } catch {
      out.textContent = 'Gửi thất bại, hãy thử lại.';
    } finally {
      button.disabled = false;
    }
  });
</script>
```

- `body: formData` tự đặt `Content-Type: multipart/form-data; boundary=…`. **Đừng tự set header này.**
- Muốn urlencoded: `body: new URLSearchParams(formData)`.
- `Object.fromEntries(formData)` mất giá trị lặp (nhiều checkbox cùng tên), dùng `formData.getAll('tag')`.
- Chi tiết fetch và lỗi bất đồng bộ: [JavaScript](../../02-languages/javascript/20-event-loop.md). Trong React 19 có `<form action={fn}>`, `useActionState`, `useFormStatus`, xem [Form và Actions trong React](../react/06-forms-and-actions.md).

## 6. Style control: radio, checkbox, select

### Đổi màu nhanh

```css
:root { accent-color: rebeccapurple; }
```

`accent-color` đổi màu checkbox, radio, range, progress. Nó **chưa Baseline** đầy đủ theo dữ liệu web-features (hỗ trợ một phần), nhưng là progressive enhancement an toàn: không hỗ trợ thì dùng màu mặc định.

### Vẽ lại radio hoàn toàn

`appearance: none` (Widely) bỏ giao diện native, sau đó style theo pseudo-class `:checked`:

```css
input[type="radio"] {
  appearance: none;
  margin: 0;
  inline-size: 1.25rem;
  block-size: 1.25rem;
  border: 2px solid #64748b;
  border-radius: 50%;
  display: inline-grid;
  place-content: center;
}
input[type="radio"]::before {
  content: "";
  inline-size: .625rem;
  block-size: .625rem;
  border-radius: 50%;
  scale: 0;
  transition: scale .15s;
  background: #2563eb;
}
input[type="radio"]:checked { border-color: #2563eb; }
input[type="radio"]:checked::before { scale: 1; }
input[type="radio"]:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; }
input[type="radio"]:disabled { opacity: .5; }

@media (forced-colors: active) {
  input[type="radio"]:checked::before { background: CanvasText; }
}
```

Giữ nguyên phần tử `input` nên vẫn có bàn phím và screen reader. Đừng `display: none` nó rồi vẽ `<span>` giả. `-webkit-appearance` chỉ còn cần cho browser rất cũ.

### select và option

| Cách | Tuỳ biến được | Hỗ trợ (12/2026) |
|---|---|---|
| CSS thường | Font, màu, border, padding của ô đóng. Danh sách `option` phần lớn do hệ điều hành vẽ | Mọi browser |
| `appearance: none` + mũi tên tự vẽ | Ô đóng giống design, danh sách vẫn native | Mọi browser |
| **Customizable select** `appearance: base-select` | Cả nút, picker, option, icon check, chèn HTML trong option | **Limited**: Chrome/Edge 135+, Safari 27. Firefox chưa |
| Thư viện headless (Radix, React Aria…) | Toàn quyền | Tốn JS, phải giữ đúng ARIA |

```css
/* Progressive enhancement: browser không hỗ trợ vẫn có select native */
select, select::picker(select) { appearance: base-select; }
select::picker(select) { border-radius: .5rem; padding: .25rem; }
option:checked { background: #dbeafe; }
option::checkmark { color: #2563eb; }
```

```html
<select name="fruit">
  <button><selectedcontent></selectedcontent></button>
  <option value="apple"><span aria-hidden="true">🍎</span> Táo</option>
  <option value="mango"><span aria-hidden="true">🥭</span> Xoài</option>
</select>
```

## 7. Lỗi thường gặp

```html
<!-- ❌ placeholder thay label: biến mất khi gõ, tương phản kém -->
<input placeholder="Email">

<!-- ❌ nút phụ vô tình submit form -->
<button onclick="togglePassword()">Hiện</button>
<!-- ✅ -->
<button type="button">Hiện</button>

<!-- ❌ upload file mà quên enctype: server chỉ nhận tên file -->
<form method="post"><input type="file" name="avatar"></form>
<!-- ✅ -->
<form method="post" enctype="multipart/form-data">…</form>
```

- Chặn paste vào ô mật khẩu/OTP: phá password manager, vi phạm WCAG 3.3.8.
- Disable nút submit cho tới khi form hợp lệ: người dùng không biết thiếu gì. Nên cho bấm rồi chỉ ra lỗi.
- Chỉ validate ở client.

## Câu hỏi phỏng vấn

> [!question]- Thẻ form dùng để làm gì?
> Gom các control thành một đơn vị gửi dữ liệu: `action` là nơi nhận, `method` là GET hoặc POST (hoặc `dialog`), `enctype` cách mã hoá, `target` nơi hiển thị kết quả. Ngoài ra cho implicit submission bằng Enter, validation có sẵn, `FormData`.

> [!question]- Radio có style giống design được không, đổi màu khi chọn bằng gì?
> Được: `appearance: none` rồi vẽ lại, đổi màu theo pseudo-class `:checked` (kèm `:focus-visible`, `:disabled`). Cách nhẹ hơn là `accent-color`.

> [!question]- select/option có style giống design được không?
> Ô đóng thì được. Danh sách option chỉ tuỳ biến hạn chế với CSS thường. `appearance: base-select` cho tuỳ biến toàn bộ nhưng chưa đủ browser (thiếu Firefox), nên dùng như progressive enhancement hoặc dùng thư viện headless.

## Tham khảo

- [HTML Standard: Forms](https://html.spec.whatwg.org/multipage/forms.html)
- [MDN: Client-side form validation](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Form_validation)
- [web.dev: Learn Forms](https://web.dev/learn/forms)

---

[← Document và semantic](01-html-document-and-semantics.md) · [Accessibility →](03-accessibility.md)
