// Chương 2 của ISTQB CTFL v4.0.1: Testing Throughout the Software Development Lifecycle.
import { lessons } from '../lessons';
import text from './sdlc.md';
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'sdlc',
  title: 'Kiểm thử trong vòng đời phát triển (SDLC)',
  summary: 'SDLC định hình cách test ra sao; năm test level, bốn test type, confirmation/regression testing và maintenance testing.',
  lessons: lessons(text),
  scenarios: [
    {
      id: 'hot-fix',
      title: 'Hot fix lúc nửa đêm',
      question: 'Production lỗi thanh toán. Vá xong cần test gì trước khi đẩy lên?',
      steps: [
        { label: 'Chỉ thử lại lỗi', explanation: 'Thiếu regression testing: rủi ro chỗ khác dùng chung code bị hỏng.' },
        { label: 'Có impact analysis', explanation: 'Phạm vi maintenance testing theo rủi ro và kích thước của thay đổi và hệ thống.' },
      ],
    },
    {
      id: 'late-integration',
      title: 'Lỗi interface phát hiện muộn',
      question: 'Đội chỉ có unit test rồi nhảy thẳng sang UAT. Lỗi gì sẽ lọt?',
      steps: [
        { label: 'Bỏ các level ở giữa', explanation: 'Mỗi level có objective riêng; bỏ level để lại khoảng trống.' },
        { label: 'Đủ các level', explanation: 'Khoảng trống được lấp và lỗi phát hiện sớm hơn.' },
      ],
    },
    {
      id: 'devops-pipeline',
      title: 'Đưa test vào pipeline',
      question: 'Team muốn release mỗi ngày. Kiểm thử thủ công toàn bộ có còn kham nổi?',
      steps: [
        { label: 'Tất cả thủ công', explanation: 'Regression ngày càng lớn, thủ công không theo kịp nhịp release.' },
        { label: 'CI/CD kèm automated test', explanation: 'DevOps giảm manual testing lặp lại nhưng đòi công sức dựng và bảo trì pipeline.' },
      ],
    },
  ],
  quiz: [
    {
      id: 'sdlc-q1',
      domain: 2,
      stem: 'Trong sequential development model, điều nào thường đúng với tester ở giai đoạn đầu?',
      options: ['Tham gia review requirement, test analysis và test design', 'Thực thi phần lớn dynamic test trên code chạy được', 'Chỉ chờ bản build hoàn chỉnh rồi mới bắt đầu công việc', 'Dành phần lớn thời gian để tự động hoá toàn bộ regression suite'],
      answer: [0],
      why: ['Đúng.', 'Code chạy được thường chỉ có ở giai đoạn sau.', 'Trái early testing.', 'Chưa có gì để hồi quy ở đầu dự án.'],
    },
    {
      id: 'sdlc-q2',
      domain: 2,
      stem: 'Chọn HAI good testing practice áp dụng được cho mọi SDLC.',
      options: ['Tất cả test case phải được tự động hoá từ đầu', 'Mọi hoạt động phát triển có hoạt động test tương ứng', 'Test analysis bắt đầu sau khi toàn bộ code hoàn thành', 'Tester review work product ngay khi có bản nháp', 'Chỉ test level cuối mới cần test objective riêng'],
      answer: [1, 3],
      why: ['Mức tự động hoá tuỳ context.', 'Đúng.', 'Phải bắt đầu trong giai đoạn phát triển tương ứng.', 'Đúng: hỗ trợ shift left.', 'Mỗi level đều có objective riêng.'],
    },
    {
      id: 'sdlc-q3',
      domain: 2,
      stem: 'Team viết kịch bản dạng Given/When/Then để stakeholder đọc hiểu, rồi chuyển thành test chạy được. Đây là cách tiếp cận nào?',
      options: ['Feature-Driven Development', 'Test-Driven Development', 'Behavior-Driven Development', 'Acceptance Test-Driven Development'],
      answer: [2],
      why: ['FDD tổ chức theo tính năng.', 'TDD dùng test case dẫn việc code theo vòng test, code, refactor.', 'Đúng.', 'ATDD suy test từ acceptance criteria; dấu hiệu Given/When/Then là của BDD.'],
    },
    {
      id: 'sdlc-q4',
      domain: 2,
      stem: 'Đâu là một thách thức của DevOps đối với testing?',
      options: ['Pipeline và tool CI/CD phải được thiết lập và duy trì', 'Chất lượng non-functional của sản phẩm được nhìn thấy rõ ràng hơn trước', 'Các bước manual testing lặp lại giảm đi đáng kể', 'Phản hồi về chất lượng code đến nhanh hơn trước'],
      answer: [0],
      why: ['Đúng.', 'Đây là lợi ích.', 'Đây là lợi ích.', 'Đây là lợi ích.'],
    },
    {
      id: 'sdlc-q5',
      domain: 2,
      stem: 'Việc nào là ví dụ của shift left?',
      options: ['Dời toàn bộ regression test sang sau khi release', 'Đo hiệu năng của component ngay ở component testing', 'Bỏ acceptance testing vì đã có đủ unit test', 'Chờ cả hệ thống tích hợp xong rồi mới bắt đầu review requirement'],
      answer: [1],
      why: ['Đẩy test về muộn hơn.', 'Đúng: non-functional testing làm sớm.', 'Shift left không bỏ test giai đoạn sau.', 'Ngược với shift left.'],
    },
    {
      id: 'sdlc-q6',
      domain: 2,
      stem: 'Vì sao retrospective giúp cải tiến việc test?',
      options: ['Nó chấm điểm từng tester trong team dựa trên số defect họ đã tìm được', 'Nó ghi nhận điều cần cải thiện và theo dõi việc thực hiện', 'Nó bảo đảm sprint sau sẽ không còn phát sinh defect', 'Nó thay thế cho test completion report của dự án'],
      answer: [1],
      why: ['Retro không để đánh giá cá nhân.', 'Đúng.', 'Không thể bảo đảm.', 'Kết quả thường nằm trong report, không thay thế nó.'],
    },
    {
      id: 'sdlc-q7',
      domain: 2,
      stem: 'Kiểm tra dữ liệu đơn hàng được gửi đúng định dạng từ hệ thống bán hàng sang hệ thống kế toán của đối tác thuộc test level nào?',
      options: ['Component testing', 'Acceptance testing', 'System integration testing', 'Component integration testing'],
      answer: [2],
      why: ['Component testing kiểm component cô lập.', 'Acceptance tập trung validation nhu cầu người dùng.', 'Đúng: interface với hệ thống khác.', 'Level này kiểm giữa các component trong hệ thống.'],
    },
    {
      id: 'sdlc-q8',
      domain: 2,
      stem: 'Test nào thuộc non-functional testing?',
      options: ['Kiểm tra phí ship bằng 0 khi đơn hàng đạt ngưỡng', 'Đo thời gian phản hồi khi 1.000 người cùng đặt hàng', 'Phủ mọi nhánh điều kiện trong hàm tính phí ship', 'Chạy lại những test từng fail sau khi developer báo đã sửa xong lỗi đó'],
      answer: [1],
      why: ['Functional testing.', 'Đúng: performance efficiency.', 'White-box testing.', 'Confirmation testing.'],
    },
    {
      id: 'sdlc-q9',
      domain: 2,
      stem: 'Tester thiết kế test từ mã nguồn để đạt mức phủ các nhánh. Đây là test type nào?',
      options: ['Acceptance testing', 'Black-box testing', 'Functional testing', 'White-box testing'],
      answer: [3],
      why: ['Đây là test level, không phải type.', 'Black-box dựa trên specification.', 'Functional nói về đặc tính được kiểm; ở đây tiêu chí là cấu trúc.', 'Đúng: dựa trên cấu trúc bên trong.'],
    },
    {
      id: 'sdlc-q10',
      domain: 2,
      stem: 'Developer đã sửa một defect ở module đăng nhập. Hoạt động nào là regression testing?',
      options: ['Chạy test chức năng đổi mật khẩu dùng chung đoạn code đó', 'Lặp lại đúng các bước từng gây ra failure đăng nhập', 'Đọc kỹ phần code vừa sửa để tìm xem còn lỗi cú pháp hay quy ước nào không', 'Phân tích log để tìm dòng code gây ra failure'],
      answer: [0],
      why: ['Đúng: tìm hậu quả ngoài ý muốn ở chỗ khác.', 'Đó là confirmation testing.', 'Đây là static testing.', 'Đây là debugging.'],
    },
    {
      id: 'sdlc-q11',
      domain: 2,
      stem: 'Tình huống nào là trigger của maintenance testing?',
      options: ['Lập test plan cho bản phát hành đầu tiên của một sản phẩm chưa vận hành', 'Tổ chức retrospective ở cuối một iteration bình thường', 'Viết requirement cho một sản phẩm chưa phát triển', 'Chuyển hệ thống đang chạy sang nền tảng hệ điều hành mới'],
      answer: [3],
      why: ['Đây là phát triển mới.', 'Retro không phải thay đổi hệ thống.', 'Chưa có hệ thống để bảo trì.', 'Đúng: migration môi trường.'],
    },
    {
      id: 'sdlc-q12',
      domain: 2,
      stem: 'Một ứng dụng sắp ngừng dùng nhưng dữ liệu phải giữ 10 năm. Maintenance testing nên chú ý gì?',
      options: ['Component testing cho mọi hàm của ứng dụng cũ', 'Kiểm thử hiệu năng khi số người dùng tăng gấp đôi', 'Kiểm việc lưu trữ và khôi phục, truy xuất dữ liệu', 'Kiểm thử usability của màn hình nhập liệu hiện tại'],
      answer: [2],
      why: ['Không cần test lại toàn bộ hàm.', 'Không liên quan khi sắp ngừng.', 'Đúng: archiving, restore và retrieval.', 'Không còn ai nhập mới.'],
    },
  ],
};
