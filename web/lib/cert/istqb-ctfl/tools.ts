// Chương 6 của ISTQB CTFL v4.0.1: Test Tools.
// Nội dung diễn đạt lại theo syllabus chính thức v4.0.1; ví dụ và câu hỏi tự soạn.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'tools',
  title: 'Công cụ hỗ trợ test (Test Tools)',
  summary: 'Các loại công cụ hỗ trợ hoạt động test, cùng lợi ích và rủi ro khi tự động hoá.',
  nodes: [
    { id: 'zone-pipe', kind: 'group', label: 'Delivery pipeline', at: [0, 5.5], size: [16, 5], info: 'Chuỗi build, test, deploy mà các công cụ DevOps hỗ trợ.' },
    { id: 'tester', kind: 'user', label: 'Tester', at: [0, -1], info: 'Người dùng công cụ. Công cụ hỗ trợ chứ không thay thế tư duy phản biện.' },
    { id: 'mgmt', kind: 'monitor', label: 'Test management', at: [-6, -6], info: 'Quản lý SDLC, requirement, test, defect, configuration.' },
    { id: 'static', kind: 'guard', label: 'Static testing tool', at: [-2, -6], info: 'Hỗ trợ review và static analysis.' },
    { id: 'design', kind: 'function', label: 'Test design tool', at: [2, -6], info: 'Sinh test case, test data, test procedure.' },
    { id: 'collab', kind: 'topic', label: 'Collaboration tool', at: [6, -6], info: 'Giúp trao đổi giữa các bên.' },
    { id: 'sheet', kind: 'files', label: 'Spreadsheet', at: [-6, -1], info: 'Cũng là test tool nếu nó hỗ trợ việc test.' },
    { id: 'exec', kind: 'function', label: 'Execution & coverage', at: [6, -1], info: 'Chạy test tự động và đo coverage.' },
    { id: 'nonfunc', kind: 'monitor', label: 'Non-functional tool', at: [6, 2], info: 'Làm những kiểm tra phi chức năng khó hoặc không thể làm tay.' },
    { id: 'ci', kind: 'queue', label: 'DevOps / CI/CD', at: [-5, 5.5], info: 'Build tự động, pipeline, theo dõi workflow.' },
    { id: 'vm', kind: 'container', label: 'VM / container', at: [0, 5.5], info: 'Công cụ giúp mở rộng và chuẩn hoá triển khai môi trường.' },
    { id: 'sut', kind: 'ec2', label: 'Test object', at: [5, 5.5], info: 'Sản phẩm đang được test.' },
    { id: 'report', kind: 'monitor', label: 'Báo cáo, số liệu', at: [-2, 2], info: 'Thống kê tiến độ, tỷ lệ failure, thời gian chạy.' },
    { id: 'vendor', kind: 'onprem', label: 'Nhà cung cấp tool', at: [-8.5, 2], info: 'Có thể ngừng kinh doanh, khai tử sản phẩm hoặc hỗ trợ kém.' },
    { id: 'scripts', kind: 'files', label: 'Test script', at: [2, 2], info: 'Testware tự động: cần công sức để viết và bảo trì.' },
  ],
  lessons: [
    {
      id: 'tool-types',
      title: '1. Các loại công cụ hỗ trợ test',
      body: `
## Công cụ hỗ trợ cái gì
Test tool hỗ trợ và tạo điều kiện cho nhiều **test activity**. Danh sách dưới đây là ví dụ, không đầy đủ.

| Loại | Hỗ trợ test thế nào | Ví dụ việc làm |
|---|---|---|
| Test management | Tăng hiệu quả quy trình nhờ quản lý SDLC, requirement, test, defect, configuration | Truy vết requirement tới test và defect |
| Static testing | Hỗ trợ tester review và **static analysis** | Quét code tìm biến chưa khởi tạo mà không chạy |
| Test design và implementation | Giúp sinh test case, test data, test procedure | Tạo 10.000 khách hàng giả để test |
| Test execution và coverage | Chạy test tự động, đo coverage | Chạy lại regression mỗi đêm, báo branch coverage |
| Non-functional testing | Làm test phi chức năng khó hoặc không thể làm tay | Giả lập 5.000 người dùng cùng lúc |
| DevOps | Hỗ trợ delivery pipeline, theo dõi workflow, build tự động, CI/CD | Tự build và test mỗi lần push |
| Collaboration | Tạo điều kiện giao tiếp | Bảng chung, chat, bình luận trên tài liệu |
| Scalability và chuẩn hoá triển khai | Dựng môi trường giống nhau, mở rộng được | Virtual machine, container |
| Công cụ khác | Bất cứ gì giúp việc test | **Spreadsheet** dùng quản lý test data cũng là test tool |

## Cách làm bài K2
Đề mô tả **một nhu cầu**, bạn chọn loại công cụ. Hỏi "công cụ này làm **hoạt động nào** dễ hơn?":
- Không chạy code mà tìm lỗi → static testing.
- Tạo dữ liệu, sinh test case → test design và implementation.
- Chạy script, đo coverage → execution và coverage.
- Tải, hiệu năng → non-functional.

## Mẹo đề thi
Một đáp án kiểu "spreadsheet không phải test tool" là **sai** theo syllabus.

## Dễ nhầm
- **Coverage tool** đo cái đã chạy; **static analysis tool** đọc code mà không chạy.
- **Test management** quản lý thông tin; nó không tự chạy test.
- Container giúp môi trường **nhất quán**, không phải công cụ thiết kế test.

**LO:** FL-6.1.1 (K2) giải thích các loại công cụ hỗ trợ test thế nào.
`,
      focus: ['mgmt', 'static', 'design', 'exec', 'nonfunc', 'ci', 'collab', 'vm', 'sheet'],
      adds: ['zone-pipe', 'tester', 'mgmt', 'static', 'design', 'collab', 'sheet', 'exec', 'nonfunc', 'ci', 'vm', 'sut'],
      flows: [
        { label: 'CI chạy test trong container', path: ['ci', 'vm', 'sut'], ok: true, note: 'Môi trường được dựng giống nhau cho mỗi lần chạy.' },
        { label: 'Đo coverage khi chạy test', path: ['tester', 'exec', 'sut'], ok: true, note: 'Công cụ vừa chạy test vừa thu số liệu.' },
      ],
    },
    {
      id: 'automation-benefits',
      title: '2. Lợi ích của test automation',
      body: `
## Mua tool chưa phải là thành công
Chỉ sở hữu công cụ **không đảm bảo** gì. Mỗi công cụ mới cần công sức để **đưa vào sử dụng, bảo trì và đào tạo** thì mới có lợi ích thật và lâu dài. Rủi ro cũng phải được phân tích và giảm thiểu.

## Sáu lợi ích tiềm năng
| Lợi ích | Ví dụ |
|---|---|
| Tiết kiệm thời gian nhờ giảm việc tay lặp lại | Chạy regression, nhập lại test data, so expected với actual, kiểm coding standard |
| Ít lỗi đơn giản của con người nhờ **nhất quán và lặp lại được** | Test chạy cùng thứ tự, cùng tần suất; test data tạo có hệ thống |
| Đánh giá **khách quan** hơn, có số đo con người khó tự tính | Coverage |
| Dễ lấy thông tin cho test management và test reporting | Thống kê, biểu đồ, tỷ lệ failure, thời lượng chạy |
| Chạy nhanh hơn | Phát hiện defect sớm, phản hồi nhanh, ra thị trường sớm |
| Tester có thêm thời gian | Thiết kế test mới, sâu và hiệu quả hơn |

## Ví dụ có số
Bộ regression 300 test, chạy tay mỗi test 5 phút = **25 giờ** mỗi lần. Tự động hoá: chạy 40 phút, viết script tốn 120 giờ và bảo trì 3 giờ mỗi lần chạy.

Mỗi lần tiết kiệm khoảng 25 - 3 = 22 giờ công (máy chạy không tính công người). Sau **6 lần** chạy (6 × 22 = 132 giờ) thì bù được 120 giờ đầu tư.

Nếu bộ test chỉ chạy 2 lần rồi bỏ, tự động hoá **lỗ**.

*(Con số chỉ để minh hoạ, syllabus không yêu cầu tính.)*

## Mẹo đề thi
FL-6.2.1 là **K1**: chỉ cần nhận ra đâu là lợi ích. Lợi ích luôn là "**có thể**": giảm, hỗ trợ, nhanh hơn.

## Dễ nhầm
Đáp án tuyệt đối đều sai: "loại bỏ hoàn toàn test tay", "không cần tester", "không cần bảo trì", "đảm bảo không còn defect".

**LO:** FL-6.2.1 (K1) nhớ lại lợi ích của test automation (phần rủi ro ở bài 3).
`,
      focus: ['exec', 'report', 'tester', 'scripts'],
      adds: ['report', 'scripts'],
      flows: [
        { label: 'Regression tự động ra báo cáo', path: ['scripts', 'exec', 'sut', 'report'], ok: true, note: 'Số liệu được gom tự động cho việc báo cáo.' },
        { label: 'Tester rảnh tay thiết kế test', path: ['report', 'tester', 'design'], ok: true, note: 'Thời gian tiết kiệm được dùng cho test sâu hơn.' },
      ],
    },
    {
      id: 'automation-risks',
      title: '3. Rủi ro của test automation',
      body: `
## Các rủi ro cần nhớ
| Rủi ro | Biểu hiện |
|---|---|
| **Kỳ vọng phi thực tế** về lợi ích (cả tính năng lẫn độ dễ dùng) | "Mua tool là tuần sau bỏ được test tay" |
| **Ước lượng sai** thời gian, chi phí, công sức đưa tool vào, bảo trì script, đổi quy trình test tay | Kế hoạch không tính giờ sửa script khi UI đổi |
| Dùng tool khi **test tay hợp hơn** | Tự động hoá việc đánh giá cảm nhận thẩm mỹ |
| **Phụ thuộc quá mức** vào tool | Báo cáo xanh là release, bỏ qua suy xét của con người |
| **Phụ thuộc vendor** | Vendor phá sản, khai tử sản phẩm, bán cho bên khác, hỗ trợ kém |
| Tool **open source** bị bỏ rơi | Không còn cập nhật, hoặc thành phần bên trong phải cập nhật liên tục |
| Tool **không tương thích** nền tảng phát triển | Không điều khiển được framework UI đang dùng |
| Tool **không phù hợp** quy định hoặc chuẩn an toàn | Dự án y tế dùng tool không đáp ứng yêu cầu pháp lý |

## Ví dụ
Team tự động hoá 200 test giao diện. Sau đợt thiết kế lại, 150 test đỏ dù sản phẩm chạy đúng. Sửa mất hai tuần: đây là rủi ro **ước lượng sai công bảo trì**.

## Giảm thiểu (gợi ý thực hành)
- Thử trên phạm vi nhỏ trước khi mở rộng.
- Tính chi phí bảo trì và đào tạo ngay từ đầu.
- Chọn việc **lặp lại, ổn định** để tự động hoá trước.
- Kiểm tương thích và yêu cầu pháp lý khi chọn tool.

*(Phần giảm thiểu là gợi ý; syllabus nói rủi ro cần được phân tích và giảm thiểu nhưng không liệt kê cách.)*

## Mẹo đề thi
Phân biệt hai chiều: "nhất quán, nhanh, khách quan" là **lợi ích**; "phụ thuộc, ước lượng sai, không tương thích" là **rủi ro**.

## Dễ nhầm
- Open source **không** tự động hết rủi ro: vẫn có thể bị bỏ rơi.
- "Giảm thời gian chạy" là lợi ích, còn "tưởng sẽ giảm mọi chi phí" là kỳ vọng phi thực tế.

**LO:** FL-6.2.1 (K1) nhớ lại rủi ro của test automation.
`,
      focus: ['scripts', 'vendor', 'exec', 'tester'],
      adds: ['vendor'],
      flows: [
        { label: 'Script cũ gãy khi UI đổi', path: ['scripts', 'exec', 'sut'], ok: false, note: 'Test đỏ vì script lỗi thời, tốn công bảo trì.' },
        { label: 'Vendor ngừng hỗ trợ', path: ['vendor', 'exec'], ok: false, note: 'Không còn bản vá cho công cụ đang phụ thuộc.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'ui-redesign',
      title: 'Đổi giao diện',
      question: 'Sản phẩm thiết kế lại giao diện. Bộ test tự động sẽ ra sao?',
      steps: [
        {
          label: 'Trước khi đổi',
          failed: [],
          flows: [{ label: 'Chạy regression', path: ['scripts', 'exec', 'sut', 'report'], ok: true, note: 'Nhanh và lặp lại được.' }],
          explanation: 'Lợi ích thể hiện rõ khi sản phẩm ổn định.',
        },
        {
          label: 'UI mới, script cũ',
          failed: ['scripts'],
          flows: [{ label: 'Tester kiểm bằng tay', path: ['tester', 'sut'], ok: true, note: 'Tạm thời dựa vào con người trong lúc sửa script.' }],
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
          failed: [],
          flows: [{ label: 'Chạy test tự động', path: ['ci', 'vm', 'sut'], ok: true, note: 'Pipeline hoạt động bình thường.' }],
          explanation: 'Team phụ thuộc công cụ ở mức chấp nhận được khi nó còn được cập nhật.',
        },
        {
          label: 'Bị khai tử',
          failed: ['vendor', 'exec'],
          flows: [{ label: 'Chỉ còn test tay', path: ['tester', 'sut'], ok: true, note: 'Chậm hơn cho tới khi chuyển sang công cụ khác.' }],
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
