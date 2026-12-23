# Style Guide (nội bộ)

> File này không phải bài học. Đây là chuẩn viết cho các bài trong thư mục `aws/`.

## Mục tiêu của một bài

Đọc xong, người đọc phải **đoán được** dịch vụ sẽ cư xử thế nào trong một tình huống chưa gặp, và biết tìm lỗi ở đâu. Liệt kê được tính năng thì chưa đủ.

## Mạch của một bài dịch vụ

1. Callout `> [!summary]` 2 tới 4 câu: ý chính nhất, không phải danh sách tính năng.
2. Cơ chế: bên trong xảy ra chuyện gì.
3. Hệ quả: giới hạn và hành vi suy ra từ cơ chế đó.
4. Một ví dụ có số, tính tới kết quả.
5. Gỡ lỗi: bảng triệu chứng và nguyên nhân.
6. `> [!question]-` câu hỏi phỏng vấn, trả lời kèm lý do.
7. Tham khảo: trang docs AWS đã dùng để kiểm chứng.

Đây là mạch, không phải khung điền. Mục nào không có gì đáng nói thì bỏ. Tên heading nói nội dung của mục ("Khi một Region chết"), không nói loại mục ("Common traps").

Bài kiến trúc và so sánh mở đầu bằng một tình huống cụ thể cho thấy khác biệt thật, sau đó mới tới bảng.

## Cách viết

- Tiếng Việt tự nhiên, giữ tiếng Anh cho tên dịch vụ, tính năng và thuật ngữ quen dùng.
- Giải thích bằng câu văn. Dùng bảng khi so sánh nhiều chiều, dùng list khi các ý thật sự ngang hàng.
- Mỗi khẳng định nên trả lời được "vì sao" hoặc "thì sao".
- Không viết câu khẩu hiệu, không tổng kết lại điều vừa nói, không khen dịch vụ.
- Không dùng các mục Must know, Nice to know, Key takeaways, checklist, cặp ❌/✅ trong bài kiến thức. Phần luyện thi (`05` tới `07`) được dùng dạng tra nhanh.

## Số liệu

- Mọi giới hạn, giá trị mặc định, tên tính năng phải đối chiếu với docs AWS lúc viết. Trang docs có bản markdown: đổi đuôi `.html` thành `.md`.
- Giá ghi rõ Region và là giá tham khảo.
- Số vừa thay đổi thì ghi cả số cũ nếu đề thi có thể còn dùng.
- Số tự ước lượng thì nói rõ là ước lượng hoặc minh hoạ.

## Markdown

- Một H1 mỗi file, có front matter `title` và `status`.
- Link nội bộ dùng đường dẫn tương đối.
- Không lặp nội dung giữa các bài: giải thích ở một nơi, chỗ khác link tới.
