// Chương 2 của ISTQB CTFL v4.0.1: Testing Throughout the Software Development Lifecycle.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'sdlc',
  title: 'Kiểm thử trong vòng đời phát triển (SDLC)',
  summary: 'SDLC định hình cách test ra sao; năm test level, bốn test type, confirmation/regression testing và maintenance testing.',
  nodes: [
    { id: 'lv1', kind: 'group', label: 'Component', at: [-4, 1], size: [2.6, 3], info: 'Test level **component testing** (unit testing): kiểm component một cách cô lập.' },
    { id: 'lv2', kind: 'group', label: 'Component integration', at: [-1, 1], size: [2.6, 3], info: 'Test level kiểm **interface và tương tác giữa các component**.' },
    { id: 'lv3', kind: 'group', label: 'System', at: [2, 1], size: [2.6, 3], info: 'Test level kiểm hành vi và năng lực của **toàn hệ thống**.' },
    { id: 'lv4', kind: 'group', label: 'System integration', at: [5, 1], size: [2.6, 3], info: 'Test level kiểm interface với **hệ thống khác và external service**.' },
    { id: 'lv5', kind: 'group', label: 'Acceptance', at: [8, 1], size: [2.6, 3], info: 'Test level tập trung **validation** và mức sẵn sàng triển khai.' },
    { id: 'req', kind: 'files', label: 'Specification', at: [-8, -6], info: 'Requirement, user story, acceptance criteria.' },
    { id: 'repo', kind: 'db', label: 'Code repository', at: [-5, -7], info: 'Nơi developer đẩy code lên.' },
    { id: 'ci', kind: 'function', label: 'CI/CD pipeline', at: [-5, -3.5], info: 'Tự động build, chạy static analysis, component test và các test khác.' },
    { id: 'dev', kind: 'role', label: 'Developer', at: [-8, -1], info: 'Thường làm component và component integration testing.' },
    { id: 'tester', kind: 'role', label: 'Tester', at: [-8, 3], info: 'Vai trò đổi theo SDLC.' },
    { id: 'c1', kind: 'container', label: 'Một component', at: [-4, 1], info: 'Chạy với test harness hoặc unit test framework.' },
    { id: 'c2', kind: 'container', label: 'Nhiều component', at: [-1, 1], info: 'Phụ thuộc chiến lược tích hợp: bottom-up, top-down, big-bang.' },
    { id: 'c3', kind: 'ec2', label: 'Toàn hệ thống', at: [2, 1], info: 'Môi trường đại diện để test end-to-end và non-functional.' },
    { id: 'c4', kind: 'ec2', label: 'Hệ thống + giao tiếp', at: [5, 1], info: 'Môi trường càng giống vận hành càng tốt.' },
    { id: 'c5', kind: 'ec2', label: 'Môi trường UAT', at: [8, 1], info: 'Người dùng dự kiến kiểm nghiệp vụ.' },
    { id: 'ext', kind: 'service', label: 'Hệ thống bên ngoài', at: [5, -3], info: 'Cổng thanh toán, hệ thống đối tác...' },
    { id: 'user', kind: 'user', label: 'Người dùng', at: [8, 4.5], info: 'Người dùng dự kiến, lý tưởng là người làm acceptance testing.' },
    { id: 'prod', kind: 'service', label: 'Production', at: [8, -6], info: 'Hệ thống đang vận hành.' },
    { id: 'retro', kind: 'topic', label: 'Retrospective', at: [-4, 6], info: 'Họp nhìn lại để cải tiến.' },
    { id: 'regress', kind: 'files', label: 'Regression suite', at: [0, 6], info: 'Bộ test chạy lại nhiều lần, ứng viên hàng đầu để tự động hoá.' },
    { id: 'maint', kind: 'queue', label: 'Yêu cầu thay đổi', at: [4, 6], info: 'Enhancement, sửa lỗi, hot fix, migration, retirement.' },
    { id: 'impact', kind: 'route', label: 'Impact analysis', at: [2, -6], info: 'Xác định phần nào của hệ thống có thể bị ảnh hưởng.' },
  ],
  lessons: [
    {
      id: 'sdlc-impact',
      title: '1. SDLC tác động thế nào đến testing',
      body: `
## SDLC model
Mô hình trừu tượng mô tả các giai đoạn và hoạt động phát triển liên hệ với nhau ra sao.

| Nhóm | Ví dụ |
|---|---|
| Sequential | Waterfall, V-model |
| Iterative | Spiral, prototyping |
| Incremental | Unified Process |

Ngoài ra còn các phương pháp, Agile practice: Scrum, Kanban, XP, TDD, BDD, ATDD, DDD, FDD, Lean IT.

## SDLC ảnh hưởng tới gì
- Phạm vi và thời điểm test activity (test level, test type nào).
- Độ chi tiết của test documentation.
- Lựa chọn test technique và test approach.
- Mức độ test automation.
- Vai trò, trách nhiệm của tester.

## So sánh
| | Sequential | Iterative / incremental | Agile |
|---|---|---|---|
| Việc đầu dự án của tester | Review requirement, test analysis, test design | Test theo từng iteration | Tham gia liên tục |
| Dynamic testing | Thường **không làm sớm được** vì code có ở giai đoạn sau | Mỗi iteration có thể có cả static và dynamic ở mọi level | Có ngay từ sớm |
| Regression | Thường dồn về sau | Cần **nhiều**, vì giao increment thường xuyên | Tự động hoá rộng |
| Tài liệu | Chi tiết hơn | Tuỳ | **Nhẹ**, vì thay đổi có thể xảy ra bất kỳ lúc nào |

Trong Agile, phần lớn manual testing hay dùng **experience-based technique**, không đòi hỏi phân tích và thiết kế trước nhiều.

## Good practice đúng với mọi SDLC
1. Mỗi hoạt động phát triển có một **hoạt động test tương ứng**.
2. Mỗi test level có **test objective riêng**, để vừa đủ vừa không trùng lặp.
3. Test analysis và design của một level **bắt đầu ngay trong giai đoạn phát triển tương ứng**.
4. Tester **review work product ngay khi có bản nháp**.

## Ví dụ V-model
Đang viết requirement thì đã thiết kế acceptance test; đang thiết kế kiến trúc thì đã chuẩn bị integration test. Khi viết test, lỗi trong tài liệu lộ ra sớm.

## Mẹo đề thi
"Good practice dù dùng SDLC nào" → chọn đáp án nói về test tương ứng, test sớm, review bản nháp. Loại đáp án gắn riêng một mô hình như "phải tự động hoá toàn bộ".

## Dễ nhầm
Sequential **không** có nghĩa là tester chỉ làm việc cuối dự án: review và test design vẫn bắt đầu sớm.

*LO: FL-2.1.1 (K2), FL-2.1.2 (K1)*
`,
      focus: ['req', 'dev', 'tester'],
      adds: ['req', 'dev', 'tester'],
      flows: [
        { label: 'Review bản nháp ngay', path: ['tester', 'req'], ok: true, note: 'Không chờ tới khi có code.' },
        { label: 'Đợi code xong mới xem spec', path: ['req', 'dev', 'tester'], ok: false, note: 'Lỗi trong spec đã nằm trong code khi tester nhìn thấy.' },
      ],
    },
    {
      id: 'test-first-devops',
      title: '2. Test-first (TDD, ATDD, BDD) và DevOps',
      body: `
## Test dẫn đường cho phát triển
Cả ba đều định nghĩa test **trước khi viết code**, thể hiện **early testing** và **shift left**, hỗ trợ mô hình iterative.

| | TDD | ATDD | BDD |
|---|---|---|---|
| Test dựa trên | Test case dẫn việc coding | **Acceptance criteria**, trong lúc thiết kế hệ thống | **Hành vi mong muốn** |
| Viết bằng | Code test | Test trước khi phát triển phần tương ứng | Ngôn ngữ tự nhiên đơn giản, thường dạng Given/When/Then |
| Đặc trưng | Viết test → viết code cho pass → **refactor** | Test được suy ra từ tiêu chí nghiệm thu | Tự động chuyển thành test chạy được |

Ví dụ BDD:
- Given tài khoản còn 100.000 đồng
- When khách rút 200.000 đồng
- Then giao dịch bị từ chối và số dư giữ nguyên

Ví dụ TDD: viết test "phí ship của đơn 500.000 đồng là 0" (đỏ), viết code cho pass (xanh), dọn code rồi chạy lại.

Test tạo ra có thể **giữ lại làm automated test** để bảo vệ chất lượng khi sửa, refactor sau này.

## DevOps
Cách tiếp cận ở **mức tổ chức**: development (gồm testing) và operations cùng hướng tới mục tiêu chung. Cần **đổi văn hoá**; đề cao team autonomy, fast feedback, toolchain tích hợp, **CI** và **CD**.

| Lợi ích cho testing | Rủi ro, thách thức |
|---|---|
| Phản hồi nhanh về chất lượng code | Phải định nghĩa, thiết lập delivery pipeline |
| CI đẩy **shift left** (component test, static analysis đi kèm code) | Phải đưa vào và **duy trì** tool CI/CD |
| Test environment ổn định hơn nhờ tự động hoá | Test automation cần thêm nguồn lực, khó dựng và bảo trì |
| Thấy rõ hơn chất lượng non-functional | |
| Bớt manual testing lặp lại | |
| Giảm rủi ro hồi quy nhờ automated regression rộng | |

DevOps tự động hoá nhiều nhưng **vẫn cần manual testing**, nhất là từ góc nhìn người dùng.

## Mẹo đề thi
- "Given/When/Then, stakeholder đọc được" → BDD.
- "Từ acceptance criteria" → ATDD.
- "Test, code, refactor" → TDD.

## Dễ nhầm
DevOps không phải một tool hay một test level, và không loại bỏ tester.

*LO: FL-2.1.3 (K1), FL-2.1.4 (K2)*
`,
      focus: ['req', 'repo', 'ci', 'dev'],
      adds: ['repo', 'ci', 'c1', 'lv1'],
      flows: [
        { label: 'Commit → pipeline → component test', path: ['dev', 'repo', 'ci', 'c1'], ok: true, note: 'Developer nhận phản hồi trong vài phút.' },
        { label: 'Code không đạt bị pipeline chặn', path: ['dev', 'repo', 'ci'], ok: false, note: 'Test fail nên thay đổi không được đi tiếp.' },
      ],
    },
    {
      id: 'shift-left-retro',
      title: '3. Shift left và retrospective',
      body: `
## Shift left
Một cách gọi khác của **early testing**: làm testing **sớm hơn** trong SDLC, không đợi code xong hay component tích hợp xong. Nó **không** có nghĩa bỏ testing ở giai đoạn sau.

Cách thực hiện:
| Cách làm | Ví dụ |
|---|---|
| Review specification dưới góc nhìn tester | Bắt chỗ mơ hồ, thiếu, mâu thuẫn |
| Viết test case trước code, chạy code trong test harness | Test phí ship có trước hàm tính |
| Dùng CI, tốt hơn là CD | Component test chạy khi commit |
| Static analysis **trước** dynamic testing hoặc trong pipeline | Bắt biến chưa khởi tạo |
| Non-functional testing **từ component level** khi có thể | Đo thời gian chạy của hàm tìm kiếm |

Shift left có thể **tốn thêm** đào tạo, công sức, chi phí ở giai đoạn đầu, nhưng được kỳ vọng tiết kiệm về sau. Cần **stakeholder ủng hộ**.

## Retrospective
Thường tổ chức cuối dự án, cuối iteration, ở mốc release, hoặc khi cần; thời điểm và cách làm tuỳ SDLC. Người tham gia không chỉ tester mà cả developer, architect, product owner, business analyst.

Ba câu hỏi:
1. Điều gì **thành công**, nên giữ?
2. Điều gì **chưa tốt**, có thể cải thiện?
3. Làm sao **đưa cải tiến** vào và giữ cái hay?

Kết quả được ghi lại, thường nằm trong **test completion report**. Đề xuất phải được **theo dõi thực hiện** thì cải tiến liên tục mới có tác dụng.

Lợi ích điển hình cho testing:
- Test hiệu quả và hiệu suất hơn.
- Testware chất lượng hơn.
- Gắn kết và học hỏi trong team.
- Test basis tốt hơn (ví dụ sửa được cách viết requirement).
- Dev và test hợp tác tốt hơn.

## Ví dụ
Retro cuối sprint: lỗi về múi giờ lặp lại 3 sprint. Hành động: thêm mục múi giờ vào checklist review story, giao một người theo dõi, sprint sau đo lại.

## Mẹo đề thi
Câu hỏi "ví dụ nào là shift left": chọn hoạt động xảy ra **trước** so với thông lệ, như review spec, static analysis, performance test ở component.

## Dễ nhầm
Retrospective là để cải tiến, **không** phải để đánh giá hay đổ lỗi cá nhân.

*LO: FL-2.1.5 (K2), FL-2.1.6 (K2)*
`,
      focus: ['req', 'ci', 'c1', 'retro'],
      adds: ['retro'],
      flows: [
        { label: 'Static analysis trước dynamic test', path: ['repo', 'ci', 'c1'], ok: true, note: 'Lỗi rẻ được bắt trước khi chạy.' },
        { label: 'Retro đưa cải tiến vào spec', path: ['dev', 'retro', 'req'], ok: true, note: 'Bài học của sprint cải thiện test basis sprint sau.' },
      ],
    },
    {
      id: 'test-levels',
      title: '4. Năm test level',
      body: `
## Test level là gì
Nhóm test activity được **tổ chức và quản lý cùng nhau**; mỗi level là một instance của test process ở một giai đoạn phát triển. Trong sequential model, **exit criteria của level này thường thuộc entry criteria của level sau**; trong iterative model có thể không, các level có thể chồng thời gian.

## Bảng 5 level
| Level | Tập trung | Ai thường làm | Ghi nhớ |
|---|---|---|---|
| Component (unit) | Component **cô lập** | Developer, trên môi trường phát triển | Cần test harness, unit test framework |
| Component integration | Interface, tương tác giữa component | | Phụ thuộc chiến lược: bottom-up, top-down, big-bang |
| System | Hành vi, năng lực toàn hệ thống: end-to-end, non-functional | Có thể là test team độc lập | Dựa trên specification của hệ thống; một số non-functional (usability) nên test trên hệ thống đầy đủ; có thể mô phỏng subsystem |
| System integration | Interface với hệ thống khác, external service | | Môi trường nên giống vận hành |
| Acceptance | **Validation**, sẵn sàng triển khai, đáp ứng nhu cầu kinh doanh | Lý tưởng là người dùng dự kiến | UAT, operational, contractual, regulatory, alpha, beta |

## Thuộc tính phân biệt các level
**Test object, test objective, test basis, defect và failure điển hình, approach và trách nhiệm.** Phân biệt để tránh test trùng lặp.

## Ví dụ: web đặt vé
| Kiểm gì | Level |
|---|---|
| Hàm tính thuế với các mức giá | Component |
| Module giỏ hàng truyền đúng tổng tiền cho module hoá đơn | Component integration |
| Đặt vé từ tìm kiếm tới nhận mail trên bản build đầy đủ | System |
| Kết nối với cổng thanh toán của ngân hàng | System integration |
| Nhân viên quầy vé dùng thử theo quy trình thật | Acceptance (UAT) |
| Đội vận hành kiểm backup và khôi phục | Operational acceptance |

## Mẹo đề thi
- "Giữa các component" → component integration. "Với hệ thống hoặc service **bên ngoài**" → system integration.
- "Sẵn sàng triển khai, nhu cầu người dùng" → acceptance.

## Dễ nhầm
- System testing (đúng theo spec của hệ thống) khác acceptance testing (validation nhu cầu).
- Big-bang là **chiến lược tích hợp**, không phải test level.

*LO: FL-2.2.1 (K2)*
`,
      focus: ['lv1', 'lv2', 'lv3', 'lv4', 'lv5'],
      adds: ['lv2', 'lv3', 'lv4', 'lv5', 'c2', 'c3', 'c4', 'c5', 'ext', 'user'],
      flows: [
        { label: 'Đi qua các level', path: ['c1', 'c2', 'c3', 'c4', 'c5'], ok: true, note: 'Phạm vi lớn dần; thực tế có thể chồng thời gian.' },
        { label: 'System integration với bên ngoài', path: ['c4', 'ext'], ok: true, note: 'Kiểm interface với external service.' },
        { label: 'Người dùng nghiệm thu', path: ['user', 'c5'], ok: true, note: 'Validation trước khi triển khai.' },
      ],
    },
    {
      id: 'types-confirm-regress',
      title: '5. Test type, confirmation và regression testing',
      body: `
## Test type
Nhóm test activity gắn với **đặc tính chất lượng** nhất định; phần lớn làm được ở **mọi test level**.

| Type | Câu hỏi | Mục tiêu chính |
|---|---|---|
| Functional | Hệ thống **làm gì**? | Functional completeness, correctness, appropriateness |
| Non-functional | Làm **tốt tới đâu**? | Đặc tính phi chức năng |
| Black-box | Đúng theo **specification** không? | Dựa trên tài liệu, không dựa cấu trúc bên trong |
| White-box | **Cấu trúc bên trong** được phủ chưa? | Code, architecture, workflow, data flow |

Đặc tính non-functional theo ISO/IEC 25010: performance efficiency, compatibility, usability (interaction capability), reliability, security, maintainability, portability (flexibility), safety.

Non-functional test thường tái dùng functional test và kiểm thêm ràng buộc, ví dụ "đặt hàng thành công **và** dưới 2 giây". Nên bắt đầu sớm, vì phát hiện muộn rất nguy hiểm; đôi khi cần môi trường riêng (usability lab).

## Confirmation và regression testing
| | Confirmation | Regression |
|---|---|---|
| Hỏi | Defect gốc đã **được sửa** chưa? | Thay đổi có gây **hại ngoài ý muốn** không? |
| Chạy gì | Các test đã fail vì defect đó, hoặc thêm test mới cho phần sửa | Test ở phần thay đổi, component khác, hệ thống liên kết, môi trường |
| Khi thiếu thời gian | Có thể chỉ chạy lại các bước tái hiện failure | Dùng **impact analysis** để chọn phạm vi |

- Regression suite chạy nhiều lần và ngày càng lớn → **ứng viên mạnh để tự động hoá**, nên bắt đầu sớm và đưa vào CI.
- Cả hai cần ở **mọi test level** khi có sửa hoặc thay đổi.

## Ví dụ
Sửa lỗi mã giảm giá áp hai lần:
1. Chạy lại ca từng fail → confirmation.
2. Impact analysis: hàm giá còn được hoá đơn và hoàn tiền dùng.
3. Chạy test hoá đơn, hoàn tiền → regression.

## Mẹo đề thi
Phân biệt **level** (ở đâu, phạm vi nào) với **type** (kiểm đặc tính gì). "Performance test cho một hàm" là non-functional type ở component level.

## Dễ nhầm
Regression testing không chỉ sau sửa lỗi: thêm tính năng, đổi môi trường cũng cần.

*LO: FL-2.2.2 (K2), FL-2.2.3 (K2)*
`,
      focus: ['regress', 'ci', 'c3', 'c1'],
      adds: ['regress'],
      flows: [
        { label: 'Confirmation trên component đã sửa', path: ['dev', 'c1'], ok: true, note: 'Chạy lại test từng fail.' },
        { label: 'Regression trên toàn hệ thống', path: ['regress', 'ci', 'c3'], ok: true, note: 'Tự động chạy sau mỗi thay đổi.' },
      ],
    },
    {
      id: 'maintenance',
      title: '6. Maintenance testing',
      body: `
## Bảo trì gồm gì
Bảo trì có thể để **sửa lỗi** (corrective), **thích nghi** với môi trường thay đổi, hoặc **cải thiện** performance, maintainability. Có cả release theo kế hoạch lẫn ngoài kế hoạch (**hot fix**).

Test thay đổi trên hệ thống đang vận hành gồm hai phần:
1. Đánh giá thay đổi đã được **thực hiện đúng** chưa.
2. Kiểm **regression** ở các phần không đổi (thường là phần lớn hệ thống).

**Impact analysis** có thể làm **trước khi thay đổi**, để quyết định có nên đổi hay không.

## Phạm vi phụ thuộc
- **Mức rủi ro** của thay đổi.
- **Kích thước hệ thống** hiện có.
- **Kích thước thay đổi**.

## Ba nhóm trigger
| Trigger | Ví dụ | Test cần lưu ý |
|---|---|---|
| Modification | Enhancement theo release, corrective change, hot fix | Thay đổi và regression |
| Upgrade hoặc migration môi trường | Đổi nền tảng, nâng hệ điều hành, chuyển dữ liệu từ ứng dụng khác | Test trên môi trường mới, **data conversion** |
| Retirement | Ứng dụng hết vòng đời | **Archiving** dữ liệu; nếu lưu lâu thì test cả **restore và retrieval** |

## Ví dụ 1: migration
Chuyển 2 triệu hồ sơ khách từ hệ thống cũ sang mới: kiểm số bản ghi, định dạng ngày, ký tự có dấu, và các chức năng chính chạy trên nền mới.

## Ví dụ 2: retirement
Tắt hệ thống kế toán cũ nhưng luật yêu cầu giữ chứng từ nhiều năm: test việc lưu trữ và thử **lấy lại** một chứng từ từ kho lưu.

## Ví dụ 3: hot fix
Lỗi chặn thanh toán lúc nửa đêm. Impact analysis cho thấy chỉ module thẻ bị chạm: chạy confirmation test cho lỗi, cộng regression tập trung quanh thanh toán, hoàn tiền; phần còn lại chạy bằng bộ tự động.

## Mẹo đề thi
- Đề hỏi "đâu **không** phải trigger của maintenance testing": phát triển mới một hệ thống từ đầu chưa vận hành không phải maintenance.
- "Tắt hệ thống" vẫn là maintenance testing.

## Dễ nhầm
Maintenance testing **không** phải một test level: nó có thể làm ở nhiều level, với nhiều test type.

*LO: FL-2.3.1 (K2)*
`,
      focus: ['maint', 'impact', 'prod', 'regress'],
      adds: ['prod', 'maint', 'impact'],
      flows: [
        { label: 'Thay đổi → phân tích → test → phát hành', path: ['maint', 'impact', 'c3', 'prod'], ok: true, note: 'Phạm vi test chọn theo kết quả impact analysis.' },
        { label: 'Thay đổi rủi ro quá lớn bị từ chối', path: ['maint', 'impact'], ok: false, note: 'Impact analysis giúp quyết định không thực hiện.' },
        { label: 'Regression phần không đổi', path: ['regress', 'c3'], ok: true, note: 'Bảo vệ phần lớn hệ thống còn lại.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'hot-fix',
      title: 'Hot fix lúc nửa đêm',
      question: 'Production lỗi thanh toán. Vá xong cần test gì trước khi đẩy lên?',
      steps: [
        { label: 'Chỉ thử lại lỗi', failed: ['regress'], flows: [{ label: 'Confirmation rồi đẩy thẳng', path: ['dev', 'c1', 'prod'], ok: true, note: 'Lỗi gốc hết nhưng không biết có hỏng gì khác.' }], explanation: 'Thiếu regression testing: rủi ro chỗ khác dùng chung code bị hỏng.' },
        { label: 'Có impact analysis', failed: [], flows: [{ label: 'Phân tích rồi chọn test', path: ['maint', 'impact', 'c3'], ok: true, note: 'Biết phần nào bị chạm.' }, { label: 'Regression tự động rồi phát hành', path: ['regress', 'c3', 'prod'], ok: true, note: 'Nhanh mà vẫn có lưới an toàn.' }], explanation: 'Phạm vi maintenance testing theo rủi ro và kích thước của thay đổi và hệ thống.' },
      ],
    },
    {
      id: 'late-integration',
      title: 'Lỗi interface phát hiện muộn',
      question: 'Đội chỉ có unit test rồi nhảy thẳng sang UAT. Lỗi gì sẽ lọt?',
      steps: [
        { label: 'Bỏ các level ở giữa', failed: ['lv2', 'c2', 'lv3', 'c3', 'lv4', 'c4'], flows: [{ label: 'Từ component tới nghiệm thu', path: ['c1', 'c5'], ok: true, note: 'Từng phần đúng riêng lẻ.' }, { label: 'Người dùng gặp lỗi ghép nối', path: ['user', 'c5'], ok: false, note: 'Hai component hiểu khác nhau về định dạng ngày.' }], explanation: 'Mỗi level có objective riêng; bỏ level để lại khoảng trống.' },
        { label: 'Đủ các level', failed: [], flows: [{ label: 'Lỗi bắt ở component integration', path: ['c1', 'c2'], ok: false, note: 'Interface sai được phát hiện sớm, sửa rẻ.' }, { label: 'Kiểm với bên ngoài', path: ['c4', 'ext'], ok: true, note: 'System integration testing.' }], explanation: 'Khoảng trống được lấp và lỗi phát hiện sớm hơn.' },
      ],
    },
    {
      id: 'devops-pipeline',
      title: 'Đưa test vào pipeline',
      question: 'Team muốn release mỗi ngày. Kiểm thử thủ công toàn bộ có còn kham nổi?',
      steps: [
        { label: 'Tất cả thủ công', failed: ['ci'], flows: [{ label: 'Tester chạy lại toàn bộ', path: ['tester', 'c3'], ok: true, note: 'Mỗi lần mất nhiều ngày.' }], explanation: 'Regression ngày càng lớn, thủ công không theo kịp nhịp release.' },
        { label: 'CI/CD kèm automated test', failed: [], flows: [{ label: 'Commit được kiểm tự động', path: ['dev', 'repo', 'ci', 'c1'], ok: true, note: 'Phản hồi nhanh.' }, { label: 'Tester tập trung góc nhìn người dùng', path: ['tester', 'c3'], ok: true, note: 'Manual testing vẫn cần.' }], explanation: 'DevOps giảm manual testing lặp lại nhưng đòi công sức dựng và bảo trì pipeline.' },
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
