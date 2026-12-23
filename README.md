# Dev Notes

Kho kiến thức lập trình, xem dạng website (`web/`) hoặc mở trực tiếp bằng Obsidian.

## Cấu trúc

| Thư mục trong `content/` | Nội dung |
|---|---|
| `01-fundamentals` | Cấu trúc dữ liệu & giải thuật, OOP, Git |
| `02-languages` | JavaScript, TypeScript, Go, C# (.NET) |
| `03-frontend` | React, Next.js, Angular, CSS/HTML, state, RxJS, SEO |
| `04-backend` | Node.js, NestJS, authentication, streams |
| `05-database` | SQL, PostgreSQL, MongoDB, Redis |
| `06-architecture` | DDD, Kafka, MQTT, diagram |
| `07-devops-cloud` | Linux, networking, Docker, Kubernetes, Nginx, FTPS, CI/CD, Terraform, monitoring, AWS |
| `08-certification` | Ôn chứng chỉ (AWS SAA); khoá tương tác AWS SAA, ISTQB CTFL và Kafka CCDAK nằm trong `web/lib/cert` |

## Chạy website

```powershell
npm --prefix web install
```

```powershell
npm --prefix web run dev
```

Push lên `main` sẽ tự deploy lên GitHub Pages (cần bật một lần: Settings → Pages → Source: **GitHub Actions**).

## Quy ước đặt tên

Áp dụng cho **mọi** chủ đề trong `content/`.

| Đối tượng | Quy tắc | Ví dụ |
|---|---|---|
| Thư mục | `kebab-case`, tiếng Anh, không dấu, không khoảng trắng | `interview-sql`, `state-management` |
| Thư mục chủ đề, chương | Thêm số thứ tự `NN-` khi có thứ tự đọc | `05-database`, `01-foundation` |
| Bài viết | `NN-ten-bai.md`, số hai chữ số theo thứ tự đọc trong thư mục | `01-big-o.md`, `02-array-string.md` |
| Từ điển thuật ngữ | `99-glossary.md` | |
| File đặc biệt | Giữ nguyên chữ hoa | `README.md`, `STYLE-GUIDE.md` |
| Ảnh, file code đi kèm | `kebab-case`; ảnh đặt trong `attachments/` | `attachments/join-types.png` |

- Tên file dùng **tiếng Anh**; tiêu đề tiếng Việt đặt trong `title` ở front matter và H1.
- Thêm bài mới: lấy số kế tiếp trong thư mục. Chèn vào giữa thì đánh số lại và sửa link.
- `npm --prefix web run dev` in cảnh báo cho file đặt tên chưa đúng.

## Quy ước viết bài

- Front matter: `title`, và `status: done` cho bài đã viết lại theo chuẩn mới.
- Bài tập giải thuật: tiêu đề → **Đề bài** → **Ý tưởng** → **Độ phức tạp** → code TypeScript, kết quả ghi trong comment sau `console.log`.
- Khung bài: tóm tắt → khái niệm và cơ chế (sơ đồ) → ví dụ → lỗi thường gặp → câu hỏi phỏng vấn → tham khảo.
- Sơ đồ: code block `mermaid`. Demo tương tác: code block `demo` chứa tên demo (`web/components/demos/Demo.tsx`).
- Callout: `> [!summary]`, `[!note]`, `[!tip]`, `[!warning]`, `[!question]-` (thêm `-` để thu gọn).
