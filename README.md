# Dev Notes

Kho kiến thức lập trình, xem dạng website (`web/`) hoặc mở trực tiếp bằng Obsidian.

## Cấu trúc

| Thư mục trong `content/` | Nội dung |
|---|---|
| `01-fundamentals` | Cấu trúc dữ liệu & giải thuật, OOP, Git |
| `02-languages` | JavaScript, TypeScript, Go |
| `03-frontend` | React, Next.js, Angular, CSS/HTML, state, RxJS, SEO |
| `04-backend` | Node.js, NestJS, authentication, streams |
| `05-database` | SQL, PostgreSQL, MongoDB, Redis |
| `06-architecture` | DDD, Kafka, MQTT, diagram |
| `07-devops-cloud` | Docker, Kubernetes, Nginx, AWS |

## Chạy website

```powershell
npm --prefix web install
```

```powershell
npm --prefix web run dev
```

Push lên `main` sẽ tự deploy lên GitHub Pages (cần bật một lần: Settings → Pages → Source: **GitHub Actions**).

## Quy ước viết bài

- Front matter: `title`, và `status: done` cho bài đã viết lại theo chuẩn mới.
- Khung bài: tóm tắt → khái niệm và cơ chế (sơ đồ) → ví dụ → lỗi thường gặp → câu hỏi phỏng vấn → tham khảo.
- Sơ đồ: code block `mermaid`. Demo tương tác: code block `demo` chứa tên demo (`web/components/demos/Demo.tsx`).
- Callout: `> [!summary]`, `[!note]`, `[!tip]`, `[!warning]`, `[!question]-` (thêm `-` để thu gọn).
