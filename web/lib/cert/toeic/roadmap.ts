// Lộ trình theo bảy phần của đề TOEIC Listening & Reading (phần 1 đến 4 nghe, 5 đến 7 đọc).
import type { RoadmapItem } from '../types';

export const TOEIC_ROADMAP: RoadmapItem[] = [
  { id: 'part1', title: '1. Part 1: tranh mô tả', summary: 'Nhìn tranh rồi chọn câu mô tả đúng. Loại đáp án nói sai hành động, sai vị trí, nhắc vật không có trong tranh.', domains: [1], ready: true },
  { id: 'part2', title: '2. Part 2: hỏi đáp', summary: 'Câu hỏi Wh-, Yes/No, lựa chọn, đề nghị và câu trần thuật. Nhận ra từ để hỏi, và loại đáp án lặp từ hoặc không đúng ngữ cảnh.', domains: [2], ready: true },
  { id: 'part3', title: '3. Part 3: hội thoại', summary: 'Hai hoặc ba người nói, 3 câu hỏi mỗi đoạn. Đọc trước câu hỏi, nghe theo thứ tự xuất hiện của thông tin.', domains: [3], ready: true },
  { id: 'part4', title: '4. Part 4: bài nói ngắn', summary: 'Thông báo, tin nhắn thoại, bài phát biểu. Câu hỏi về mục đích, người nói, và bảng biểu đi kèm.', domains: [4], ready: true },
  { id: 'part5', title: '5. Part 5: điền vào câu', summary: 'Chọn từ loại, ngữ pháp hoặc từ vựng cho chỗ trống trong một câu. Biết câu nào phải dịch, câu nào chỉ cần nhìn vị trí.', domains: [5], ready: true },
  { id: 'part6', title: '6. Part 6: điền vào đoạn văn', summary: 'Điền câu hoặc từ vào chỗ trống trong email, thông báo. Đọc câu trước và câu sau để chọn.', domains: [6], ready: true },
  { id: 'part7', title: '7. Part 7: đọc hiểu', summary: 'Đoạn đơn, đoạn đôi, đoạn ba. Các dạng chủ đề, chi tiết, suy luận, câu có NOT, điền câu và từ đồng nghĩa.', domains: [7], ready: true },
];
