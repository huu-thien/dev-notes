// Chương 3 của ISTQB CTFL v4.0.1: Static Testing.
import { lessons } from '../lessons';
import text from './static.md';
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'static',
  title: 'Kiểm thử tĩnh (Static Testing)',
  summary: 'Tìm defect mà không cần chạy phần mềm: static analysis, review process, các vai trò và loại review.',
  lessons: lessons(text),
  scenarios: [
    {
      id: 'ambiguous-story',
      title: 'Story lọt vào sprint khi còn mơ hồ',
      question: 'Story "xuất báo cáo nhanh" không nói định dạng hay thời gian. Bắt lỗi ở đâu rẻ nhất?',
      steps: [
        { label: 'Chỉ test sau khi code', explanation: 'Defect trong requirement đã lan vào code; sửa phải làm lại.' },
        { label: 'Review story trước', explanation: 'Static testing tìm trực tiếp defect trong requirement trước khi có code.' },
      ],
    },
    {
      id: 'tool-vs-run',
      title: 'Tool báo cáo, test vẫn xanh',
      question: 'Toàn bộ test pass nhưng static analysis báo có đoạn code không bao giờ tới được. Ai đúng?',
      steps: [
        { label: 'Chỉ có dynamic testing', explanation: 'Dynamic testing không tìm được unreachable code qua failure.' },
        { label: 'Thêm static analysis', explanation: 'Cả hai đúng phần mình: hai cách bổ sung cho nhau.' },
      ],
    },
    {
      id: 'broken-meeting',
      title: 'Buổi review thành buổi cãi nhau',
      question: 'Reviewer chỉ trích tác giả, không ai ghi chép, hết giờ mà chưa xong. Thiếu gì?',
      steps: [
        { label: 'Thiếu moderator và scribe', explanation: 'Thiếu điều phối và ghi chép nên anomaly bị rơi.' },
        { label: 'Phân vai đầy đủ', explanation: 'Vai trò rõ và đào tạo đúng vai là yếu tố thành công.' },
      ],
    },
  ],
  quiz: [
    {
      id: 'static-q1',
      domain: 3,
      stem: 'Work product nào KHÔNG phù hợp để static testing?',
      options: ['Product backlog item chưa được ước lượng', 'Mã thực thi của bên thứ ba bị cấm phân tích', 'Test plan của bản phát hành sắp tới', 'Model hoá quy trình nghiệp vụ theo cú pháp chuẩn'],
      answer: [1],
      why: ['Review được.', 'Đúng: khó diễn giải và bị ràng buộc pháp lý.', 'Review được.', 'Review và static analysis đều được.'],
    },
    {
      id: 'static-q2',
      domain: 3,
      stem: 'Phát biểu nào đúng về khác biệt giữa static testing và dynamic testing?',
      options: ['Static testing gây ra failure, dynamic testing tìm defect trực tiếp', 'Static testing tìm defect trực tiếp, dynamic testing gây ra failure', 'Dynamic testing tìm được tất cả những loại defect mà static testing có thể tìm được', 'Static testing chỉ áp dụng được cho source code của hệ thống'],
      answer: [1],
      why: ['Bị đảo ngược.', 'Đúng.', 'Có loại defect chỉ static testing tìm được.', 'Áp dụng cho nhiều loại work product.'],
    },
    {
      id: 'static-q3',
      domain: 3,
      stem: 'Chọn HAI vấn đề dễ tìm bằng static testing hơn dynamic testing.',
      options: ['Biến được dùng nhưng chưa bao giờ khai báo', 'Máy chủ cạn dung lượng đĩa khi chạy thực tế', 'Thời gian phản hồi chậm khi có nhiều người dùng', 'Rò rỉ bộ nhớ chỉ xuất hiện sau nhiều giờ chạy', 'Acceptance criterion chưa có test nào phủ'],
      answer: [0, 4],
      why: ['Đúng: defect code bắt được khi phân tích.', 'Phụ thuộc thực thi và môi trường.', 'Phụ thuộc thực thi.', 'Cần chạy lâu mới lộ.', 'Đúng: lỗ hổng coverage của test basis.'],
    },
    {
      id: 'static-q4',
      domain: 3,
      stem: 'Lợi ích nào của phản hồi sớm và thường xuyên từ stakeholder?',
      options: ['Cho phép bỏ qua bước lập kế hoạch cho review', 'Loại bỏ hoàn toàn nhu cầu thực hiện dynamic testing', 'Tránh hiểu sai requirement và giảm việc phải làm lại', 'Khiến requirement không còn thay đổi trong dự án'],
      answer: [2],
      why: ['Không liên quan.', 'Vẫn cần dynamic testing.', 'Đúng.', 'Requirement vẫn có thể đổi; phản hồi giúp hiểu và làm sớm.'],
    },
    {
      id: 'static-q5',
      domain: 3,
      stem: 'Ở activity nào người tham gia quyết định một anomaly có phải defect hay không và ai xử lý?',
      options: ['Review initiation', 'Individual review', 'Communication and analysis', 'Planning'],
      answer: [2],
      why: ['Initiation chuẩn bị người và tài liệu.', 'Individual review mới ghi nhận anomaly.', 'Đúng.', 'Planning định phạm vi và exit criteria.'],
    },
    {
      id: 'static-q6',
      domain: 3,
      stem: 'Việc nào thuộc planning của review process?',
      options: ['Lập defect report cho từng defect đã xác nhận', 'Ghi lại anomaly mà mỗi reviewer phát hiện được', 'Xác nhận mọi người tham gia đều truy cập được work product cần review', 'Xác định phạm vi, exit criteria và khung thời gian'],
      answer: [3],
      why: ['Fixing and reporting.', 'Individual review.', 'Review initiation.', 'Đúng.'],
    },
    {
      id: 'static-q7',
      domain: 3,
      stem: 'Vai trò nào chịu trách nhiệm để buổi họp review diễn ra hiệu quả, ai cũng dám phát biểu?',
      options: ['Moderator', 'Scribe', 'Manager', 'Author'],
      answer: [0],
      why: ['Đúng: facilitator lo điều phối, giữ giờ, hoà giải.', 'Scribe ghi chép.', 'Manager quyết định review gì và cấp nguồn lực.', 'Author tạo và sửa work product.'],
    },
    {
      id: 'static-q8',
      domain: 3,
      stem: 'Tác giả dẫn cả team đi qua tài liệu thiết kế để mọi người hiểu, góp ý và đồng thuận. Đây là loại review nào?',
      options: ['Walkthrough', 'Informal review', 'Inspection', 'Technical review'],
      answer: [0],
      why: ['Đúng: walkthrough do author dẫn.', 'Informal không theo quy trình.', 'Inspection trang trọng nhất, author không làm review leader.', 'Technical review do moderator dẫn, reviewer có chuyên môn.'],
    },
    {
      id: 'static-q9',
      domain: 3,
      stem: 'Phát biểu nào đúng về inspection?',
      options: ['Mục tiêu chính là đào tạo thành viên mới của team', 'Author thường đảm nhiệm luôn vai trò scribe', 'Không cần tài liệu đầu ra hay quy trình xác định', 'Theo đủ quy trình và thu thập metric để cải tiến'],
      answer: [3],
      why: ['Mục tiêu chính là tìm nhiều anomaly nhất.', 'Author không được làm scribe hay review leader.', 'Đó là informal review.', 'Đúng.'],
    },
    {
      id: 'static-q10',
      domain: 3,
      stem: 'Yếu tố nào góp phần làm review thành công?',
      options: ['Chia work product thành phần nhỏ để soát', 'Soát toàn bộ tài liệu lớn trong đúng một buổi họp', 'Luôn chọn inspection bất kể work product là gì', 'Dùng số defect để đánh giá năng lực của author'],
      answer: [0],
      why: ['Đúng.', 'Reviewer mất tập trung.', 'Loại review phải hợp mục tiêu và context.', 'Đánh giá người tham gia không bao giờ là mục tiêu.'],
    },
  ],
};
