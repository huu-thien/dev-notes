# Quality Checklist (nội bộ)

> Dùng trước khi coi một bài trong `aws/` là xong. Chuẩn viết ở [STYLE-GUIDE.md](./STYLE-GUIDE.md).

## Nội dung

- [ ] Giải thích được cơ chế, không chỉ nêu tính năng
- [ ] Có ít nhất một ví dụ có số hoặc một tình huống hỏng cụ thể
- [ ] Giới hạn và giá trị mặc định đã đối chiếu docs AWS, có link ở mục Tham khảo
- [ ] Giá ghi Region và ghi là tham khảo
- [ ] Không lặp nội dung đã có ở bài khác, chỉ link

## Cách viết

- [ ] Bỏ được câu nào mà không mất thông tin thì đã bỏ
- [ ] Không có mục khung mẫu (Must know, Key takeaways, checklist) trong bài kiến thức
- [ ] Heading nói nội dung của mục
- [ ] Thuật ngữ đúng theo [99-glossary.md](./99-glossary.md)

## Kỹ thuật

- [ ] Một H1, có `title` và `status`
- [ ] Link và anchor nội bộ không gãy
- [ ] `npm --prefix web run build` chạy qua
- [ ] README của thư mục cha có link tới bài
