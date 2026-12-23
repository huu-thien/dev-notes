// Chương 6 của ISTQB CTFL v4.0.1: Test Tools.
// Nội dung diễn đạt lại theo syllabus chính thức v4.0.1; ví dụ và câu hỏi tự soạn.
import { lessons } from '../lessons';
import text from './tools.md';
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'tools',
  title: 'Công cụ hỗ trợ test (Test Tools)',
  summary: 'Các loại công cụ hỗ trợ hoạt động test, cùng lợi ích và rủi ro khi tự động hoá.',
  lessons: lessons(text),
  scenarios: [
    {
      id: 'ui-redesign',
      title: 'Đổi giao diện',
      question: 'Sản phẩm thiết kế lại giao diện. Bộ test tự động sẽ ra sao?',
      steps: [
        {
          label: 'Trước khi đổi',
          explanation: 'Lợi ích thể hiện rõ khi sản phẩm ổn định.',
        },
        {
          label: 'UI mới, script cũ',
          explanation: 'Công sức bảo trì script là chi phí thật; không tính trước là rủi ro ước lượng sai.',
        },
      ],
    },
    {
      id: 'vendor-gone',
      title: 'Vendor khai tử công cụ',
      question: 'Công cụ chạy test ngừng được hỗ trợ. Điều gì bị ảnh hưởng?',
      steps: [
        {
          label: 'Đang hỗ trợ',
          explanation: 'Team phụ thuộc công cụ ở mức chấp nhận được khi nó còn được cập nhật.',
        },
        {
          label: 'Bị khai tử',
          explanation: 'Đây là rủi ro phụ thuộc vendor. Nên đánh giá độ bền của công cụ, kể cả open source, trước khi chọn.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'tools-q1',
      domain: 6,
      stem: 'Team muốn phát hiện biến chưa dùng và vi phạm coding standard trước khi chạy chương trình. Nên dùng loại công cụ nào?',
      options: [
        'Công cụ đo coverage',
        'Công cụ static testing',
        'Công cụ non-functional testing',
        'Công cụ test management',
      ],
      answer: [1],
      why: [
        'Coverage cần thực thi code.',
        'Static analysis kiểm code mà không chạy.',
        'Loại này dành cho đặc tính phi chức năng.',
        'Quản lý thông tin test, không phân tích code.',
      ],
    },
    {
      id: 'tools-q2',
      domain: 6,
      stem: 'Cần kiểm tra hệ thống đặt vé chịu được 20.000 người truy cập đồng thời. Công cụ nào phù hợp?',
      options: [
        'Công cụ collaboration',
        'Công cụ test design',
        'Công cụ static analysis',
        'Công cụ non-functional testing',
      ],
      answer: [3],
      why: [
        'Phục vụ giao tiếp.',
        'Giúp sinh test case và dữ liệu, không tạo tải.',
        'Không chạy hệ thống nên không đo được tải.',
        'Tải lớn là việc khó hoặc không thể làm tay.',
      ],
    },
    {
      id: 'tools-q3',
      domain: 6,
      stem: 'Tester dùng bảng tính để quản lý test data và theo dõi test case đã chạy. Theo syllabus, bảng tính ở đây là gì?',
      options: [
        'Một test tool, vì nó hỗ trợ việc test',
        'Công cụ static testing do không thực thi code',
        'Không phải test tool vì không dành riêng cho test',
        'Chỉ là test tool khi được nối vào pipeline CI/CD',
      ],
      answer: [0],
      why: [
        'Bất kỳ công cụ nào giúp việc test đều được coi là test tool.',
        'Nó không phân tích code.',
        'Syllabus nêu chính bảng tính làm ví dụ.',
        'Không có điều kiện này.',
      ],
    },
    {
      id: 'tools-q4',
      domain: 6,
      stem: 'Công cụ nào giúp mỗi lần chạy test đều có môi trường giống nhau và nhân bản được nhanh?',
      options: [
        'Công cụ container hoá',
        'Công cụ đo coverage',
        'Công cụ quản lý defect',
        'Công cụ sinh test data',
      ],
      answer: [0],
      why: [
        'Thuộc nhóm hỗ trợ mở rộng và chuẩn hoá triển khai.',
        'Đo phần đã thực thi.',
        'Theo dõi defect, không dựng môi trường.',
        'Tạo dữ liệu chứ không tạo môi trường.',
      ],
    },
    {
      id: 'tools-q5',
      domain: 6,
      stem: 'Chọn HAI lợi ích tiềm năng của test automation.',
      options: [
        'Không còn cần tư duy phản biện của tester',
        'Cung cấp số đo khách quan, ví dụ coverage, khó tính bằng tay',
        'Test được chạy nhất quán, lặp lại được nên ít lỗi đơn giản của con người',
        'Loại bỏ mọi chi phí bảo trì testware',
        'Đảm bảo công cụ luôn tương thích với mọi nền tảng',
      ],
      answer: [1, 2],
      why: [
        'Bỏ qua tư duy phản biện là rủi ro phụ thuộc quá mức.',
        'Đánh giá khách quan là lợi ích.',
        'Nhất quán và lặp lại là lợi ích nêu trong syllabus.',
        'Script luôn cần bảo trì.',
        'Không tương thích là một rủi ro.',
      ],
    },
    {
      id: 'tools-q6',
      domain: 6,
      stem: 'Đâu là một rủi ro của test automation?',
      options: [
        'Phản hồi nhanh hơn cho developer',
        'Ước lượng thiếu công sức bảo trì test script',
        'Số liệu tiến độ test dễ lấy hơn',
        'Tester có thêm thời gian thiết kế test',
      ],
      answer: [1],
      why: [
        'Đây là lợi ích.',
        'Ước lượng sai thời gian, chi phí, công sức là rủi ro điển hình.',
        'Đây là lợi ích.',
        'Đây là lợi ích.',
      ],
    },
    {
      id: 'tools-q7',
      domain: 6,
      stem: 'Chọn HAI rủi ro khi chọn và dùng công cụ tự động hoá.',
      options: [
        'Công cụ không đáp ứng yêu cầu pháp lý hoặc chuẩn an toàn',
        'Phát hiện defect sớm hơn trong pipeline',
        'Giảm thời gian chạy regression',
        'Test data được tạo một cách có hệ thống',
        'Dự án open source bị bỏ rơi, không còn cập nhật',
      ],
      answer: [0, 4],
      why: [
        'Chọn công cụ không phù hợp quy định là rủi ro.',
        'Lợi ích.',
        'Lợi ích.',
        'Lợi ích.',
        'Rủi ro được syllabus nêu cho phần mềm open source.',
      ],
    },
    {
      id: 'tools-q8',
      domain: 6,
      stem: 'Quản lý vừa mua công cụ và tuyên bố: "Từ tháng sau không cần công sức gì thêm, lợi ích sẽ tự đến". Nhận xét đúng nhất?',
      options: [
        'Sai, vì test automation chỉ dùng được ở component testing',
        'Đúng, vì tự động hoá thay thế hoàn toàn việc bảo trì',
        'Sai, cần đầu tư cho triển khai, bảo trì và đào tạo',
        'Đúng, nếu công cụ là sản phẩm thương mại được hỗ trợ',
      ],
      answer: [2],
      why: [
        'Tự động hoá dùng được ở nhiều test level.',
        'Testware tự động cần bảo trì thường xuyên.',
        'Lợi ích thật và lâu dài đòi hỏi nỗ lực, rủi ro cần được quản lý.',
        'Công cụ thương mại vẫn cần công sức và có rủi ro vendor.',
      ],
    },
  ],
};
