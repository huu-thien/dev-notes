// Chương 5 của ISTQB CTFL v4.0.1: Managing the Test Activities.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'management',
  title: 'Quản lý hoạt động kiểm thử (Managing the Test Activities)',
  summary: 'Lập kế hoạch, ước lượng, ưu tiên, quản lý risk, theo dõi và báo cáo, quản lý cấu hình và defect. Chương nhiều nội dung thứ hai, có ba kỹ năng K3.',
  nodes: [
    { id: 'plan-zone', kind: 'group', label: 'Lập kế hoạch', at: [-5.5, -4.5], size: [8, 6], info: '**Test planning**: xác định mục tiêu, nguồn lực, cách tiếp cận và lịch.' },
    { id: 'risk-zone', kind: 'group', label: 'Quản lý risk', at: [4.5, -4.5], size: [9, 6], info: '**Risk management**: risk analysis rồi risk control.' },
    { id: 'exec-zone', kind: 'group', label: 'Thực thi và giám sát', at: [0, 3.5], size: [18, 7], info: 'Nơi test chạy, được theo dõi, điều chỉnh và tổng kết.' },
    { id: 'manager', kind: 'role', label: 'Test manager', at: [-8, -3], info: 'Vai trò **test management**: planning, monitoring, control, completion.' },
    { id: 'plan', kind: 'files', label: 'Test plan', at: [-5.5, -3], info: 'Mô tả mục tiêu, nguồn lực và quy trình của một dự án test.' },
    { id: 'stake', kind: 'user', label: 'Stakeholder', at: [-8, -8.8], info: 'Người cần thông tin test để ra quyết định: PO, khách hàng, quản lý.' },
    { id: 'backlog', kind: 'queue', label: 'Backlog', at: [-8, -6], info: 'Product backlog (cho release) và iteration backlog (cho một iteration).' },
    { id: 'tester', kind: 'role', label: 'Tester', at: [-5.5, -6], info: 'Tham gia planning, phân tích risk, ước lượng, viết defect report.' },
    { id: 'criteria', kind: 'guard', label: 'Entry/exit criteria', at: [-3, -3], info: 'Cổng vào và cổng ra của một hoạt động test.' },
    { id: 'estimate', kind: 'function', label: 'Ước lượng effort', at: [-3, -6], info: 'Ratios, extrapolation, Wideband Delphi, three-point.' },
    { id: 'riskan', kind: 'function', label: 'Phân tích risk', at: [2, -6], info: '**Risk identification** và **risk assessment**.' },
    { id: 'matrix', kind: 'route', label: 'Risk matrix', at: [5, -6], info: 'Cách định tính xác định risk level từ likelihood và impact.' },
    { id: 'riskreg', kind: 'db', label: 'Risk register', at: [2, -3], info: 'Danh sách risk kèm likelihood, impact và biện pháp giảm thiểu.' },
    { id: 'mitig', kind: 'guard', label: 'Mitigation', at: [5, -3], info: 'Hành động làm giảm risk level, ví dụ bằng testing.' },
    { id: 'suite', kind: 'queue', label: 'Lịch thực thi', at: [-7, 1.8], info: 'Test execution schedule: thứ tự chạy các test suite.' },
    { id: 'env', kind: 'ec2', label: 'Test environment', at: [-4, 1.8], info: 'Môi trường chạy test, cũng là một configuration item phức hợp.' },
    { id: 'pyramid', kind: 'container', label: 'Test pyramid', at: [-7, 4.8], info: 'Mô hình về độ mịn (granularity) của test.' },
    { id: 'dash', kind: 'monitor', label: 'Dashboard', at: [0, 1.8], info: 'Số liệu tiến độ, chất lượng, coverage, defect, risk.' },
    { id: 'report', kind: 'files', label: 'Test report', at: [3, 1.8], info: 'Test progress report và test completion report.' },
    { id: 'cm', kind: 'db', label: 'Configuration mgmt', at: [-1, 5], info: 'Nhận diện, kiểm soát và theo vết các configuration item.' },
    { id: 'defect', kind: 'queue', label: 'Defect tracker', at: [3, 5], info: 'Workflow của defect report từ lúc phát hiện tới lúc đóng.' },
    { id: 'dev', kind: 'user', label: 'Developer', at: [6.5, 5], info: 'Người phân tích và sửa defect.' },
  ],
  lessons: [
    {
      id: 'test-plan',
      title: '1. Test plan: mục đích và nội dung',
      body: `
## Test plan để làm gì
**Test plan** mô tả mục tiêu test, nguồn lực và quy trình của một dự án test. Bốn công dụng:

- Ghi lại **cách làm và lịch** để đạt test objective.
- Giúp bảo đảm hoạt động test đã làm **đáp ứng các tiêu chí** đặt ra.
- Là **phương tiện giao tiếp** với team và stakeholder.
- Cho thấy việc test **tuân theo test policy và test strategy** của tổ chức, hoặc giải thích vì sao đi lệch.

Ngoài tài liệu, **quá trình lập kế hoạch** cũng có giá trị: nó buộc tester nghĩ trước về risk, lịch, con người, tool, chi phí và effort.

## Nội dung điển hình
| Mục | Ví dụ với app đặt vé xem phim |
|---|---|
| Context of testing | Scope: đặt vé, thanh toán; ngoài scope: trang quản trị rạp. Test objective, test basis là user story |
| Assumptions và constraints | Cổng thanh toán có sandbox; phải xong trước ngày công chiếu |
| Stakeholders | Vai trò, trách nhiệm, nhu cầu tuyển thêm và đào tạo |
| Communication | Họp ngắn hằng ngày, report hằng tuần, mẫu tài liệu |
| Risk register | Đặt trùng ghế; tester thanh toán nghỉ giữa chừng |
| Test approach | Test level, test type, kỹ thuật, deliverable, entry/exit criteria, mức độc lập, metric, test data, môi trường, điểm lệch so với policy/strategy |
| Budget và schedule | Ngân sách và các mốc thời gian |

Chuẩn **ISO/IEC/IEEE 29119-3** có mô tả chi tiết và mẫu.

## Test plan khác test policy, test strategy
| Tài liệu | Phạm vi |
|---|---|
| Test policy, test strategy | Cấp tổ chức, dùng cho nhiều dự án |
| Test plan | Một dự án (hoặc một release, một test level) |

## Mẹo đề thi
- Câu hỏi "mục nào **thuộc** test plan?": scope, risk register, test approach, budget, schedule.
- Thứ **không** nằm trong plan là kết quả thực tế sau khi chạy: danh sách defect đã tìm, log chạy test, đánh giá chất lượng cuối cùng (chúng thuộc report và log).

## Dễ nhầm
- **Entry/exit criteria**, mức độ **independence**, metric cần thu thập đều nằm trong phần **test approach**.
- Test plan không phải viết một lần rồi để đó: test control có thể dẫn tới điều chỉnh plan.

*LO: FL-5.1.1 (K2)*
`,
      focus: ['manager', 'plan', 'stake'],
      adds: ['plan-zone', 'manager', 'plan', 'stake'],
      flows: [
        { label: 'Plan làm cầu nối giao tiếp', path: ['manager', 'plan', 'stake'], ok: true, note: 'Stakeholder đọc plan để biết sẽ test gì, khi nào, bằng nguồn lực nào.' },
      ],
    },
    {
      id: 'release-iteration',
      title: '2. Tester trong release planning và iteration planning',
      body: `
## Hai cấp kế hoạch trong SDLC lặp
| | **Release planning** | **Iteration planning** |
|---|---|---|
| Nhìn tới | Lần phát hành sản phẩm | Hết một iteration |
| Làm việc với | **Product backlog** | **Iteration backlog** |
| Kết quả | Cơ sở cho test approach và test plan của mọi iteration | Task cụ thể cho iteration này |

Release planning định nghĩa và định nghĩa lại product backlog, có thể **chẻ user story lớn** thành nhiều story nhỏ.

## Tester đóng góp gì
| Trong release planning | Trong iteration planning |
|---|---|
| Viết user story **testable** và acceptance criteria | Phân tích **risk chi tiết** của từng user story |
| Tham gia phân tích project risk và quality risk | Xác định **testability** của story |
| Ước lượng test effort cho user story | Chẻ story thành **task** (nhất là testing task) |
| Xác định test approach | Ước lượng effort cho mọi testing task |
| Lập kế hoạch test cho release | Nhận diện và làm rõ khía cạnh functional và non-functional của test object |

## Ví dụ
Release quý này có story lớn "Khách quản lý vé đã mua".

- Ở **release planning**, tester đề nghị tách thành "xem vé", "đổi suất", "huỷ vé", và nêu risk hoàn tiền sai.
- Ở **iteration planning** của sprint làm "huỷ vé", tester hỏi: huỷ sát giờ chiếu thì sao, hoàn bao nhiêu phần trăm, phản hồi trong mấy giây? Sau đó tạo task: viết test case, chuẩn bị dữ liệu vé đã thanh toán, chạy regression thanh toán.

## Mẹo đề thi
Đề thường đưa một hoạt động và hỏi nó thuộc release hay iteration planning. Tìm từ khoá:

- "**toàn release**, test approach, chẻ story lớn" → release planning.
- "**task**, chi tiết của từng story, testability, sprint tới" → iteration planning.

## Dễ nhầm
- Cả hai cấp đều có **ước lượng effort** và **phân tích risk**; khác nhau ở độ chi tiết.
- Tester không chỉ nhận story đã viết xong rồi mới test: tester tham gia **viết** story và acceptance criteria.

*LO: FL-5.1.2 (K1)*
`,
      focus: ['backlog', 'tester', 'plan'],
      adds: ['backlog', 'tester'],
      flows: [
        { label: 'Story được làm rõ trước khi vào plan', path: ['backlog', 'tester', 'plan'], ok: true, note: 'Tester góp acceptance criteria, risk và estimate.' },
      ],
    },
    {
      id: 'entry-exit',
      title: '3. Entry criteria và exit criteria',
      body: `
## Định nghĩa
- **Entry criteria**: điều kiện **cần có trước khi bắt đầu** một hoạt động. Bỏ qua chúng thì hoạt động thường khó hơn, lâu hơn, tốn hơn và rủi ro hơn.
- **Exit criteria**: điều phải đạt để **tuyên bố hoạt động đã xong**.

Nên định nghĩa cho **từng test level**; chúng khác nhau tuỳ test objective.

## Ví dụ điển hình
| Entry criteria | Exit criteria |
|---|---|
| Nguồn lực sẵn sàng: người, tool, môi trường, test data, ngân sách, thời gian | Đạt mức coverage (đo độ kỹ lưỡng) |
| Testware sẵn sàng: test basis, requirement testable, user story, test case | Số defect chưa giải quyết, defect density, số test case fail ở dưới ngưỡng |
| Chất lượng ban đầu của test object: ví dụ **mọi smoke test đã pass** | Tiêu chí có/không: test đã lên kế hoạch đều chạy, static testing đã làm, mọi defect đã report, mọi regression test đã tự động hoá |

## Hết giờ, hết tiền
Hết **thời gian hoặc ngân sách** cũng có thể là exit criteria hợp lệ, kể cả khi tiêu chí khác chưa đạt, **với điều kiện** stakeholder đã xem xét và **chấp nhận risk** khi go-live mà không test thêm.

## Tên gọi trong Agile
| Thuật ngữ | Tương ứng |
|---|---|
| **Definition of Done** | Exit criteria: số đo khách quan của một item có thể release |
| **Definition of Ready** | Entry criteria của user story để bắt đầu phát triển và/hoặc test |

## Ví dụ
System testing của app đặt vé:

- Entry: build đã triển khai lên môi trường test, smoke test pass 100%, có dữ liệu phim và suất chiếu.
- Exit: 100% acceptance criteria có test đã chạy, không còn defect critical mở.

Nếu smoke test fail 3/10, đội **trả build về** thay vì cố chạy bộ test đầy đủ.

## Mẹo đề thi
Hỏi "tiêu chí nào là **exit**?" → chọn thứ chỉ đo được **sau khi** test: coverage đạt được, số defect còn mở. "Tiêu chí nào là **entry**?" → sự **sẵn sàng**: môi trường, test data, tester, smoke test.

## Dễ nhầm
"Test case đã viết xong" là entry của **test execution**, không phải exit của nó. Cùng một điều kiện có thể là exit của hoạt động trước và entry của hoạt động sau.

*LO: FL-5.1.3 (K2)*
`,
      focus: ['criteria', 'env', 'plan'],
      adds: ['criteria', 'env'],
      flows: [
        { label: 'Đủ entry criteria thì vào test', path: ['plan', 'criteria', 'env'], ok: true, note: 'Môi trường, dữ liệu, smoke test đều đạt.' },
        { label: 'Smoke test fail, chặn ở cổng', path: ['tester', 'criteria'], ok: false, note: 'Chất lượng ban đầu chưa đạt nên chưa bắt đầu system testing.' },
      ],
    },
    {
      id: 'estimation',
      title: '4. Ước lượng test effort',
      body: `
## Nguyên tắc chung
Estimate là **dự đoán** lượng công việc test, luôn dựa trên giả định và **luôn có sai số**; phải nói rõ với stakeholder. Việc nhỏ ước lượng chính xác hơn việc lớn, nên **chẻ nhỏ** rồi cộng lại.

## Bốn kỹ thuật
| Kỹ thuật | Dựa trên | Ý chính |
|---|---|---|
| **Ratios** | Metric | Tỉ lệ từ dự án cũ (tốt nhất là của chính tổ chức) |
| **Extrapolation** | Metric | Đo sớm trong dự án hiện tại rồi ngoại suy; hợp SDLC lặp |
| **Wideband Delphi** | Chuyên gia | Ước lượng độc lập, thảo luận chỗ lệch, lặp đến đồng thuận |
| **Three-point** | Chuyên gia | Trung bình có trọng số của lạc quan, khả dĩ, bi quan |

**Planning Poker** là biến thể của Wideband Delphi, hay dùng trong Agile.

## Tính từng bước: ratios
Dự án trước development : test = **5 : 2**. Dự án mới dự kiến 300 person-days development.

1. Test = 300 × 2 / 5.
2. Kết quả: **120 person-days**.

## Tính từng bước: extrapolation
Test effort 3 sprint gần nhất: 30, 36, 33 person-days.

1. Tổng = 99.
2. Trung bình = 99 / 3 = **33 person-days** cho sprint tới.

## Tính từng bước: three-point
Công thức phổ biến: **E = (a + 4m + b) / 6** và **SD = (b − a) / 6**.

Cho a = 4, m = 7, b = 16 (person-hours):

1. E = (4 + 28 + 16) / 6 = 48 / 6 = **8**.
2. SD = (16 − 4) / 6 = **2**.
3. Kết luận: 8 ± 2, tức từ **6 đến 10** person-hours.

## Mẹo đề thi
- Đọc kỹ tỉ lệ viết theo thứ tự nào: development : test hay ngược lại.
- Đề cho tỉ lệ 3 test phase và tổng effort → chia theo phần rồi lấy phần cần hỏi.
- "Các chuyên gia tranh luận vì số lệch nhau rồi ước lượng lại" → Wideband Delphi.

## Dễ nhầm
- Trọng số **4** là của giá trị khả dĩ nhất (m), chia cho **6**, không chia cho 3.
- E không nhất thiết bằng m: phía bi quan xa hơn kéo E lên.

*LO: FL-5.1.4 (K3)*
`,
      focus: ['estimate', 'tester', 'backlog'],
      adds: ['estimate'],
      flows: [
        { label: 'Đội ước lượng story', path: ['backlog', 'estimate', 'plan'], ok: true, note: 'Estimate đi vào budget và schedule của test plan.' },
      ],
    },
    {
      id: 'prioritization',
      title: '5. Ưu tiên test case',
      body: `
## Từ test case tới lịch chạy
Test case và test procedure được gom thành test suite, rồi xếp vào **test execution schedule** quy định thứ tự chạy.

## Ba chiến lược hay dùng
| Chiến lược | Chạy trước cái gì |
|---|---|
| **Risk-based** | Test phủ các risk quan trọng nhất |
| **Coverage-based** | Test đạt coverage cao nhất |
| **Requirements-based** | Test của requirement ưu tiên cao nhất (stakeholder xếp, theo traceability) |

## Additional coverage
Biến thể: chạy test coverage cao nhất trước, sau đó mỗi lần chọn test **thêm được nhiều coverage mới nhất**.

| Test | Statement phủ |
|---|---|
| T1 | 1, 2, 3, 4 |
| T2 | 1, 2, 5 |
| T3 | 5, 6, 7 |
| T4 | 4, 6 |

- Theo **coverage thường** (tổng số): T1 (4), rồi T2 và T3 (3), cuối là T4 (2).
- Theo **additional coverage**: T1 trước (phủ 1-4). Phần chưa phủ là 5, 6, 7: T2 thêm 1, T3 thêm **3**, T4 thêm 1 → chọn T3. Lúc này đã phủ 7/7; T2 và T4 không thêm gì.

## Hai ràng buộc thắng priority
1. **Dependency**: test ưu tiên cao phụ thuộc test ưu tiên thấp thì test thấp **phải chạy trước**.
2. **Resource**: môi trường, tool hoặc người chỉ có trong khung giờ nhất định.

Ví dụ: "Thanh toán" (cao) cần "Đăng ký tài khoản" (thấp) chạy trước. Thứ tự đúng: đăng ký → thanh toán.

## Cách giải câu K3
1. Xếp theo priority đề cho.
2. Đi từng test: nếu còn dependency chưa chạy, **chèn dependency lên ngay trước**, đệ quy nếu cần.
3. Kiểm lại ràng buộc tài nguyên.

## Dễ nhầm
- Dependency không làm test phụ thuộc "được bỏ qua"; nó chỉ đổi thứ tự.
- Chỉ kéo lên **đúng** những test cần thiết, không chạy hết nhóm ưu tiên thấp trước.
- **Requirements-based** dựa trên priority của requirement, còn **risk-based** dựa trên kết quả risk analysis: đọc kỹ đề cho loại thông tin nào.

*LO: FL-5.1.5 (K3)*
`,
      focus: ['suite', 'env'],
      adds: ['exec-zone', 'suite'],
      flows: [
        { label: 'Suite xếp lịch rồi chạy', path: ['plan', 'suite', 'env'], ok: true, note: 'Thứ tự theo priority, có xét dependency và tài nguyên.' },
      ],
    },
    {
      id: 'pyramid-quadrants',
      title: '6. Test pyramid và testing quadrants',
      body: `
## Test pyramid
Mô hình cho thấy test có **độ mịn (granularity)** khác nhau, giúp đội quyết định tự động hoá và phân bổ effort. Càng lên cao:

| Thuộc tính | Tầng đáy | Tầng đỉnh |
|---|---|---|
| Granularity | Mịn, kiểm mảnh chức năng nhỏ | Thô, kiểm mảng chức năng lớn |
| Isolation | Cao | Thấp (phụ thuộc nhiều thành phần) |
| Thời gian chạy | Nhanh | Chậm |
| Số lượng | **Nhiều** | **Ít** |

Số tầng và tên tầng **thay đổi theo mô hình**:

- Mô hình gốc (Cohn): unit tests, service tests, UI tests.
- Mô hình khác: unit (component), integration (component integration), end-to-end.

## Testing quadrants (Brian Marick)
Hai trục: **business facing / technology facing** và **support the team** (dẫn đường phát triển) / **critique the product** (đánh giá hành vi so với kỳ vọng).

| Quadrant | Hướng | Gồm |
|---|---|---|
| **Q1** | Technology, support team | Component test, component integration test; tự động, chạy trong CI |
| **Q2** | Business, support team | Functional test, example, user story test, UX prototype, API testing, simulation; kiểm acceptance criteria, tay hoặc tự động |
| **Q3** | Business, critique | Exploratory testing, usability testing, user acceptance testing; hướng người dùng, thường làm tay |
| **Q4** | Technology, critique | Smoke test, non-functional test (**trừ usability**); thường tự động |

Mô hình giúp nhìn thấy đã có đủ test type và test level chưa, và **giải thích** cho developer, tester, business.

## Ví dụ
- Test hàm tính tiền vé → đáy pyramid, Q1.
- Given/When/Then "huỷ vé được hoàn tiền" → Q2.
- Cho khán giả thật thử đặt vé trên điện thoại → Q3.
- Đo 2.000 người đặt cùng lúc → Q4.

## Mẹo nhớ
Q1, Q2 **hỗ trợ** đội; Q3, Q4 **phản biện** sản phẩm. Q1, Q4 là **technology**; Q2, Q3 là **business**.

## Dễ nhầm
- Usability là non-functional nhưng nằm ở **Q3**, không phải Q4.
- Số thứ tự Q không phải trình tự thực hiện.
- Test pyramid nói về **độ mịn và số lượng** test; quadrants nói về **mục đích và đối tượng** của test. Hai mô hình bổ sung cho nhau.

*LO: FL-5.1.6 (K1), FL-5.1.7 (K2)*
`,
      focus: ['pyramid', 'suite'],
      adds: ['pyramid'],
      flows: [
        { label: 'Đáy pyramid chạy nhiều, nhanh', path: ['pyramid', 'env'], ok: true, note: 'Component test cô lập, phản hồi trong vài phút.' },
      ],
    },
    {
      id: 'risk-basics',
      title: '7. Risk level, project risk và product risk',
      body: `
## Risk là gì
**Risk** là sự kiện, mối nguy hoặc tình huống **có thể xảy ra** và gây tác động xấu. Hai thuộc tính:

- **Risk likelihood**: xác suất xảy ra (lớn hơn 0 và nhỏ hơn 1).
- **Risk impact**: hậu quả khi nó xảy ra.

Hai yếu tố cho ra **risk level**; level càng cao càng cần xử lý.

## Hai cách tính
| Cách | Làm thế nào | Ví dụ |
|---|---|---|
| Quantitative | likelihood × impact | 0,2 × 50.000 USD = 10.000 USD |
| Qualitative | Tra **risk matrix** | likelihood cao + impact trung bình → level cao |

Có thể kết hợp cả hai.

## Project risk và product risk
**Project risk** liên quan tới quản lý, điều hành dự án; xảy ra thì ảnh hưởng **lịch, ngân sách, scope**.

| Nhóm project risk | Ví dụ |
|---|---|
| Organizational | Giao work product trễ, estimate sai, cắt chi phí |
| People | Thiếu kỹ năng, xung đột, giao tiếp kém, thiếu người |
| Technical | Scope creep, tool hỗ trợ kém |
| Supplier | Bên thứ ba không giao được, nhà cung cấp phá sản |

**Product risk** liên quan tới **đặc tính chất lượng** của sản phẩm (ví dụ theo ISO 25010): thiếu hoặc sai chức năng, tính toán sai, lỗi runtime, kiến trúc kém, thuật toán chậm, phản hồi chậm, UX kém, lỗ hổng bảo mật.

Hậu quả của product risk: người dùng không hài lòng, mất doanh thu và uy tín, thiệt hại cho bên thứ ba, chi phí bảo trì cao và help desk quá tải, chế tài hình sự, nặng nhất là thương tích hoặc chết người.

## Mẹo đề thi
Tự hỏi: "Chuyện này là về **cách làm dự án** hay về **sản phẩm chạy thế nào**?"

- "Môi trường test bàn giao trễ" → project risk.
- "Ứng dụng tính sai phí đổi vé" → product risk.

## Dễ nhầm
- "Tool test hỗ trợ kém" là **project** risk (technical), dù nghe kỹ thuật.
- Risk là điều **chưa** xảy ra. Khi đã xảy ra nó là một **issue**.

*LO: FL-5.2.1 (K1), FL-5.2.2 (K2)*
`,
      focus: ['riskan', 'matrix'],
      adds: ['risk-zone', 'riskan', 'matrix'],
      flows: [
        { label: 'Likelihood và impact ra risk level', path: ['riskan', 'matrix'], ok: true, note: 'Ma trận cho ra mức ưu tiên xử lý.' },
      ],
    },
    {
      id: 'risk-analysis-control',
      title: '8. Product risk analysis và risk control',
      body: `
## Sơ đồ risk management
| Hoạt động | Gồm |
|---|---|
| **Risk analysis** | Risk identification + risk assessment |
| **Risk control** | Risk mitigation + risk monitoring |

Chọn, ưu tiên và quản lý hoạt động test dựa trên hai việc này gọi là **risk-based testing**.

## Risk analysis
Mục tiêu: biết product risk ở đâu để dồn effort, **giảm residual risk** tối đa. Nên bắt đầu **sớm**.

- **Identification**: liệt kê risk qua brainstorming, workshop, phỏng vấn, cause-effect diagram.
- **Assessment**: phân loại, xác định likelihood, impact, level, ưu tiên, đề xuất cách xử lý. Phân loại giúp gán biện pháp vì risk cùng nhóm thường xử lý giống nhau.

## Ảnh hưởng tới độ kỹ và phạm vi test
Kết quả analysis dùng để quyết định: **scope**; test level và test type; test technique và coverage; effort mỗi task; thứ tự ưu tiên để tìm defect nghiêm trọng sớm; và có cần hoạt động **ngoài testing** để giảm risk không.

## Risk control
- **Mitigation**: thực hiện hành động đã đề xuất để hạ risk level.
- **Monitoring**: kiểm xem biện pháp có hiệu quả, lấy thêm thông tin, phát hiện risk mới.

Các cách phản ứng: **mitigation bằng testing**, **risk acceptance**, **risk transfer**, **contingency plan**.

## Giảm product risk bằng testing
| Hành động | Ví dụ |
|---|---|
| Chọn tester đúng kinh nghiệm, kỹ năng | Người rành bảo mật test đăng nhập |
| Mức independence phù hợp | Đội độc lập test phần thanh toán |
| Review và static analysis | Review rule hoàn tiền |
| Kỹ thuật và coverage phù hợp | 3-value BVA cho ngưỡng phí |
| Test type đúng đặc tính bị ảnh hưởng | Performance test cho giờ mở bán |
| Dynamic testing gồm regression | Chạy lại bộ test sau mỗi fix |

## Mẹo đề thi
- "Mua bảo hiểm, thuê bên thứ ba chịu" → transfer. "Biết risk, quyết không làm gì" → acceptance. "Chuẩn bị phương án khi xảy ra" → contingency plan.

## Dễ nhầm
Risk analysis **không** chỉ làm một lần đầu dự án: monitoring liên tục đưa thông tin mới quay lại.

*LO: FL-5.2.3 (K2), FL-5.2.4 (K2)*
`,
      focus: ['riskan', 'riskreg', 'mitig'],
      adds: ['riskreg', 'mitig'],
      flows: [
        { label: 'Từ phân tích tới giảm thiểu', path: ['riskan', 'riskreg', 'mitig', 'suite'], ok: true, note: 'Risk cao được test trước và kỹ hơn.' },
        { label: 'Risk không được nhận diện', path: ['tester', 'riskan'], ok: false, note: 'Không vào register thì không ai lên biện pháp; monitoring cần bắt được risk mới.' },
      ],
    },
    {
      id: 'monitoring-metrics',
      title: '9. Monitoring, control, completion và test metric',
      body: `
## Ba hoạt động
| Hoạt động | Làm gì |
|---|---|
| **Test monitoring** | Thu thập thông tin test, đánh giá tiến độ, đo exit criteria đã đạt chưa |
| **Test control** | Dùng thông tin đó để đưa ra **control directive** và hành động sửa |
| **Test completion** | Gom dữ liệu, kinh nghiệm, testware từ hoạt động đã xong |

Ví dụ **control directive**:

- Ưu tiên lại test khi một risk đã thành issue.
- Đánh giá lại test item còn đạt entry/exit criteria không sau khi rework.
- Đổi lịch vì môi trường test giao trễ.
- Bổ sung nguồn lực đúng chỗ, đúng lúc.

**Test completion** diễn ra ở các mốc: xong một test level, một iteration, một dự án test (kể cả bị huỷ), một lần release, một maintenance release.

## Test metric
Đo để so tiến độ với lịch và ngân sách, đo chất lượng hiện tại của test object và hiệu quả hoạt động test.

| Nhóm | Ví dụ |
|---|---|
| Project progress | Task hoàn thành, resource usage, test effort |
| Test progress | Tiến độ viết test case, chuẩn bị môi trường, số test run/chưa run, pass/fail, thời gian chạy |
| Product quality | Availability, response time, mean time to failure |
| Defect | Số và priority defect tìm/sửa, **defect density**, **defect detection percentage** |
| Risk | Residual risk level |
| Coverage | Requirements coverage, code coverage |
| Cost | Cost of testing, cost of quality của tổ chức |

## Ví dụ tính
200 test case, đã chạy 150, pass 135.

- Tiến độ thực thi = 150 / 200 = 75%.
- Pass rate trên số đã chạy = 135 / 150 = 90%.
- Còn 50 chưa chạy, 15 fail.

## Mẹo đề thi
- Đề đưa một metric và hỏi **thuộc nhóm nào**: "response time" → product quality; "residual risk" → risk; "số test fail" → test progress.
- "Đọc số" = monitoring; "**hành động** dựa trên số" = control.

## Dễ nhầm
Pass rate cao không có nghĩa chất lượng tốt nếu coverage thấp hoặc risk lớn chưa được test.

*LO: FL-5.3.1 (K1)*
`,
      focus: ['dash', 'manager', 'env'],
      adds: ['dash'],
      flows: [
        { label: 'Monitoring rồi control', path: ['env', 'dash', 'manager', 'suite'], ok: true, note: 'Số liệu dẫn tới quyết định xếp lại lịch chạy.' },
      ],
    },
    {
      id: 'reports-communication',
      title: '10. Test report và truyền đạt trạng thái test',
      body: `
## Hai loại report
| | **Test progress report** | **Test completion report** |
|---|---|---|
| Khi nào | Định kỳ trong lúc test (ngày, tuần) | Khi xong dự án, test level, test type, iteration |
| Mục đích | Hỗ trợ **test control** đang diễn ra | Tổng kết, cung cấp thông tin cho lần test sau |

## Nội dung
| Progress report | Completion report |
|---|---|
| Kỳ test | Test summary |
| Tiến độ (sớm/trễ), sai lệch đáng chú ý | Đánh giá việc test và chất lượng sản phẩm **so với plan gốc** (objective, exit criteria) |
| Trở ngại và cách né | Sai lệch so với plan (lịch, thời lượng, effort) |
| Metric | Trở ngại và workaround |
| Risk mới hoặc thay đổi | Metric tổng hợp từ progress report |
| Kế hoạch kỳ tới | Risk chưa mitigate, defect chưa sửa |
| | **Lessons learned** |

ISO/IEC/IEEE 29119-3 có mẫu; progress report được gọi là test status report.

## Người đọc quyết định hình thức
Mỗi đối tượng cần thông tin khác nhau, ảnh hưởng tới **độ trang trọng** và **tần suất**. Báo cho đồng đội: thường xuyên, không trang trọng. Completion report: theo mẫu, **một lần**.

## Các cách truyền đạt trạng thái
- Nói trực tiếp.
- **Dashboard**: CI/CD dashboard, task board, burn-down chart.
- Kênh điện tử: email, chat.
- Tài liệu online.
- Test report chính thức.

Chọn theo mối quan tâm của quản lý test, test strategy, quy định pháp lý, hoặc do team tự tổ chức quyết. Đội **phân tán** khác múi giờ thường cần hình thức trang trọng hơn.

## Ví dụ
- Team cùng phòng: task board và trao đổi miệng buổi sáng.
- Ban giám đốc trước go-live: completion report một trang nêu risk còn lại.
- Đơn vị kiểm toán: report theo mẫu, có traceability.

## Mẹo đề thi
"Kế hoạch kỳ tới" chỉ có ở **progress** report. "Lessons learned", "defect không sửa", "đánh giá so với exit criteria" đặc trưng cho **completion** report.

## Dễ nhầm
Completion report lý tưởng là viết khi exit criteria đã đạt, nhưng dự án bị huỷ vẫn cần completion.

*LO: FL-5.3.2 (K2), FL-5.3.3 (K2)*
`,
      focus: ['report', 'dash', 'stake'],
      adds: ['report'],
      flows: [
        { label: 'Report đến stakeholder', path: ['dash', 'report', 'stake'], ok: true, note: 'Nội dung và độ trang trọng tuỳ người đọc.' },
      ],
    },
    {
      id: 'cm-defect',
      title: '11. Configuration management và defect management',
      body: `
## Configuration management (CM)
CM **nhận diện, kiểm soát và theo vết** các work product (test plan, strategy, test condition, test case, script, result, log, report) như **configuration item**.

- Item phức hợp (ví dụ test environment): CM ghi các thành phần, quan hệ và phiên bản.
- Item được duyệt để test thành **baseline**, chỉ đổi qua **change control** chính thức.
- Có thể **quay về baseline cũ** để tái lập kết quả.
- Item, kể cả **test item**, có ID duy nhất, version, lịch sử thay đổi, liên kết để giữ **traceability**; testware tham chiếu không mơ hồ.

Trong DevOps, CM tự động thường nằm trong pipeline CI/CD.

## Defect management
Anomaly được báo có thể là defect thật, **false positive** hoặc **change request**; xử lý report mới làm rõ. Tối thiểu cần **workflow** (ghi nhận, phân tích, phân loại, quyết định sửa hay giữ, đóng) và **quy tắc phân loại**, mọi bên tuân theo. Defect từ static testing nên xử lý tương tự.

Mục tiêu của report: đủ thông tin để **giải quyết**; **theo dõi chất lượng**; gợi ý **cải tiến quy trình**.

## Nội dung defect report (dynamic testing)
| Trường | Ví dụ |
|---|---|
| ID, title | BUG-214: Huỷ vé sát giờ vẫn hoàn 100% |
| Ngày, tổ chức, tác giả và vai trò | 12/03, đội QA, tester |
| Test object, environment | App 2.3 (build 88), Android 14, server staging |
| Context | TC-57, kỹ thuật BVA, test data vé V-09 |
| Mô tả và bước tái hiện, log, ảnh | 1. Mua vé; 2. Huỷ khi còn 10 phút... |
| Expected / actual | Hoàn 0% / hoàn 100% |
| **Severity** | Mức tác động: cao |
| **Priority** | Mức gấp phải sửa: cao |
| Status | open, deferred, duplicate, chờ sửa, chờ confirmation testing, re-opened, closed, rejected |
| References | TC-57, story US-31 |

Tool có thể tự điền ID, ngày, tác giả, status ban đầu.

## Mẹo đề thi
Câu K3 thường hỏi "thiếu thông tin gì quan trọng nhất để developer xử lý?" → thường là **bước tái hiện**, **expected result**, **environment/version**.

## Dễ nhầm
- Severity khác priority: logo sai chính tả trước ngày ra mắt có severity thấp nhưng priority cao.
- Report cần khách quan, không đổ lỗi, không đoán nguyên nhân thay cho phân tích.

*LO: FL-5.4.1 (K2), FL-5.5.1 (K3)*
`,
      focus: ['cm', 'defect', 'dev', 'tester'],
      adds: ['cm', 'defect', 'dev'],
      flows: [
        { label: 'Defect từ tester tới developer', path: ['env', 'defect', 'dev'], ok: true, note: 'Report đủ bước tái hiện, version và expected/actual.' },
        { label: 'Build lấy từ baseline', path: ['cm', 'env'], ok: true, note: 'Biết chính xác phiên bản nào đã được test.' },
        { label: 'Report thiếu thông tin bị trả lại', path: ['tester', 'defect'], ok: false, note: 'Không tái hiện được nên developer không xử lý được.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'env-late',
      title: 'Môi trường test giao trễ',
      question: 'Môi trường test trễ một tuần. Monitoring và control làm gì?',
      steps: [
        {
          label: 'Phát hiện qua monitoring',
          failed: ['env'],
          flows: [
            { label: 'Dashboard thấy test không chạy', path: ['suite', 'dash', 'manager'], ok: true, note: 'Tiến độ thực thi đứng ở 0%.' },
            { label: 'Không chạy được suite', path: ['suite', 'env'], ok: false, note: 'Entry criteria về môi trường chưa đạt.' },
          ],
          explanation: 'Đây là **project risk** đã thành issue. Monitoring cung cấp dữ liệu, chưa thay đổi gì.',
        },
        {
          label: 'Test control',
          failed: ['env'],
          flows: [{ label: 'Đổi lịch và báo cáo', path: ['manager', 'plan', 'report', 'stake'], ok: true, note: 'Control directive: dời lịch, làm việc không cần môi trường trước.' }],
          explanation: 'Điều chỉnh lịch, chuyển sang review và chuẩn bị test data, ghi trở ngại và workaround vào progress report.',
        },
        {
          label: 'Môi trường sẵn sàng',
          failed: [],
          flows: [{ label: 'Chạy theo lịch mới', path: ['plan', 'suite', 'env', 'dash'], ok: true, note: 'Risk cao chạy trước vì thời gian đã ngắn lại.' }],
          explanation: 'Thời gian bị nén nên ưu tiên theo risk; phần không kịp test phải nêu rõ là residual risk.',
        },
      ],
    },
    {
      id: 'bad-report',
      title: 'Defect report không tái hiện được',
      question: 'Developer trả lại report "app bị lỗi khi huỷ vé". Vì sao, sửa thế nào?',
      steps: [
        {
          label: 'Report sơ sài',
          failed: [],
          flows: [{ label: 'Bị trả lại', path: ['tester', 'defect', 'dev'], ok: true, note: 'Developer nhận nhưng không biết bắt đầu từ đâu.' }],
          explanation: 'Thiếu version, environment, bước tái hiện, expected và actual result.',
        },
        {
          label: 'Bổ sung và sửa',
          failed: [],
          flows: [
            { label: 'Report đầy đủ', path: ['tester', 'defect', 'dev'], ok: true, note: 'Tái hiện được ngay.' },
            { label: 'Bản sửa vào baseline', path: ['dev', 'cm', 'env'], ok: true, note: 'Chờ confirmation testing trên đúng build.' },
          ],
          explanation: 'CM cho biết build nào chứa bản sửa; status chuyển sang chờ confirmation testing, pass thì đóng, fail thì re-open.',
        },
      ],
    },
    {
      id: 'risk-shift',
      title: 'Risk mới xuất hiện giữa chừng',
      question: 'Đổi sang cổng thanh toán mới ở sprint 4. Test phải đổi gì?',
      steps: [
        {
          label: 'Theo risk cũ',
          failed: [],
          flows: [{ label: 'Kế hoạch hiện tại', path: ['riskreg', 'mitig', 'suite', 'env'], ok: true, note: 'Thanh toán đang ở mức risk thấp.' }],
          explanation: 'Cổng cũ ổn định nhiều năm nên chỉ test hồi quy cơ bản.',
        },
        {
          label: 'Phân tích lại',
          failed: [],
          flows: [{ label: 'Cập nhật register', path: ['tester', 'riskan', 'matrix', 'riskreg'], ok: true, note: 'Likelihood tăng, impact vẫn rất cao.' }],
          explanation: 'Risk monitoring phát hiện thay đổi và đưa trở lại risk analysis.',
        },
        {
          label: 'Điều chỉnh test',
          failed: [],
          flows: [{ label: 'Test kỹ và sớm hơn', path: ['riskreg', 'mitig', 'suite', 'env', 'dash'], ok: true, note: 'Thêm kỹ thuật, coverage và test type security.' }],
          explanation: 'Risk level quyết định scope, technique, coverage, effort và thứ tự chạy.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'management-q1',
      domain: 5,
      stem: 'Mục nào thường KHÔNG nằm trong test plan?',
      options: [
        'Danh sách defect đã tìm thấy trong đợt chạy',
        'Risk register gồm product risk và project risk',
        'Phạm vi test và các test objective',
        'Lịch, ngân sách và các ràng buộc của dự án',
      ],
      answer: [0],
      why: [
        'Đây là kết quả thực thi, nằm ở defect report và test report, không phải thứ lập trước.',
        'Risk register là nội dung điển hình của test plan.',
        'Thuộc phần context of testing của plan.',
        'Budget, schedule và constraints đều là nội dung điển hình.',
      ],
    },
    {
      id: 'management-q2',
      domain: 5,
      stem: 'Hoạt động nào của tester thuộc iteration planning hơn là release planning?',
      options: [
        'Chẻ user story của iteration thành các testing task và ước lượng chúng',
        'Chẻ một user story rất lớn trong product backlog thành nhiều story',
        'Lập kế hoạch test cho toàn bộ lần phát hành sắp tới',
        'Xác định test approach chung cho mọi iteration của release',
      ],
      answer: [0],
      why: [
        'Iteration planning làm việc với iteration backlog ở mức task.',
        'Tinh chỉnh product backlog là việc của release planning.',
        'Đây chính là release planning.',
        'Test approach cho cả release thuộc release planning.',
      ],
    },
    {
      id: 'management-q3',
      domain: 5,
      stem: 'Điều nào là exit criterion của system testing?',
      options: [
        'Toàn bộ smoke test trên build mới đã pass',
        'Các user story đã có acceptance criteria testable',
        'Mọi test đã lên kế hoạch đã được thực thi',
        'Môi trường test đã cài đặt và được xác nhận',
      ],
      answer: [2],
      why: [
        'Chất lượng ban đầu của test object là entry criterion.',
        'Testware và test basis sẵn sàng là entry criterion.',
        'Tiêu chí có/không này cho biết hoạt động đã hoàn tất.',
        'Sẵn sàng môi trường là entry criterion.',
      ],
    },
    {
      id: 'management-q4',
      domain: 5,
      stem: 'Dự án trước có tỉ lệ effort development : test = 4 : 3. Dự án mới tương tự dự kiến 240 person-days development. Theo estimation based on ratios, test effort là bao nhiêu?',
      options: [
        '103 person-days',
        '180 person-days',
        '140 person-days',
        '320 person-days',
      ],
      answer: [1],
      why: [
        'Sai vì lấy 240 × 3 / 7, coi 240 là tổng effort.',
        '240 × 3 / 4 = 180.',
        'Không khớp phép tính theo tỉ lệ nào của đề.',
        'Đảo ngược tỉ lệ (240 × 4 / 3).',
      ],
    },
    {
      id: 'management-q5',
      domain: 5,
      stem: 'Ước lượng ba điểm cho một gói test: lạc quan 9, khả dĩ nhất 12, bi quan 27 (person-hours). Kết quả E ± SD là gì?',
      options: [
        '16 ± 3',
        '14 ± 3',
        '12 ± 3',
        '14 ± 6',
      ],
      answer: [1],
      why: [
        '16 là trung bình cộng thường của ba số, không có trọng số.',
        'E = (9 + 48 + 27) / 6 = 14; SD = (27 − 9) / 6 = 3.',
        'E không phải bằng giá trị khả dĩ nhất.',
        'SD phải chia cho 6, không phải cho 3.',
      ],
    },
    {
      id: 'management-q6',
      domain: 5,
      stem: 'Priority (1 là cao nhất): A = 1, B = 2, C = 3, D = 4. A phụ thuộc D; C phụ thuộc B. Thứ tự chạy đúng nhất là gì?',
      options: [
        'A, B, C, D',
        'D, A, B, C',
        'D, C, B, A',
        'B, C, D, A',
      ],
      answer: [1],
      why: [
        'A chạy trước D, vi phạm dependency.',
        'D đi trước vì A cần nó, sau đó A, B, rồi C.',
        'C chạy trước B, vi phạm dependency.',
        'Hợp lệ về dependency nhưng đẩy A (quan trọng nhất) xuống cuối.',
      ],
    },
    {
      id: 'management-q7',
      domain: 5,
      stem: 'Bốn test phủ requirement: T1 {R1, R2, R3}, T2 {R2, R3, R4}, T3 {R5, R6}, T4 {R1}. Theo additional coverage prioritization, bắt đầu bằng T1, test nào chạy tiếp theo?',
      options: [
        'T2, vì nó phủ tổng cộng ba requirement',
        'T2 hoặc T4, vì cả hai đều chung requirement với T1',
        'T4, vì nó nhỏ nên chạy nhanh nhất trong số còn lại',
        'T3, vì nó thêm hai requirement chưa được phủ',
      ],
      answer: [3],
      why: [
        'T2 chỉ thêm R4 (một requirement mới).',
        'Trùng lặp làm giảm coverage thêm được.',
        'T4 không thêm requirement nào, và thời gian chạy không phải tiêu chí.',
        'T3 thêm R5, R6: nhiều coverage mới nhất.',
      ],
    },
    {
      id: 'management-q8',
      domain: 5,
      stem: 'Phát biểu nào đúng về test pyramid?',
      options: [
        'Tầng đáy gồm test end-to-end đi qua toàn hệ thống',
        'Pyramid luôn có đúng ba tầng với tên gọi cố định',
        'Test ở tầng cao cần số lượng lớn nhất để đạt coverage hợp lý',
        'Test ở tầng cao thường chậm hơn và ít cô lập hơn test ở tầng đáy',
      ],
      answer: [3],
      why: [
        'End-to-end nằm ở đỉnh.',
        'Số tầng và tên tầng khác nhau giữa các mô hình.',
        'Ngược lại, tầng đáy cần nhiều test nhất.',
        'Càng lên cao: granularity và isolation giảm, thời gian chạy tăng.',
      ],
    },
    {
      id: 'management-q9',
      domain: 5,
      stem: 'Theo testing quadrants, performance testing nằm ở quadrant nào?',
      options: [
        'Q2: business facing, hỗ trợ team',
        'Q3: business facing, phản biện sản phẩm',
        'Q1: technology facing, hỗ trợ team',
        'Q4: technology facing, phản biện sản phẩm',
      ],
      answer: [3],
      why: [
        'Q2 kiểm acceptance criteria bằng functional test, example, prototype.',
        'Q3 là exploratory, usability, UAT.',
        'Q1 là component và component integration test.',
        'Q4 gồm smoke test và non-functional test trừ usability.',
      ],
    },
    {
      id: 'management-q10',
      domain: 5,
      stem: 'Chọn HAI ví dụ là project risk.',
      options: [
        'Đội thiếu người có kỹ năng viết automation',
        'Mật khẩu người dùng bị lộ do lỗ hổng bảo mật',
        'Trang chọn ghế phản hồi quá chậm lúc mở bán',
        'Phí đổi vé bị tính sai khi áp mã giảm giá',
        'Nhà cung cấp SDK thanh toán giao trễ một tháng',
      ],
      answer: [0, 4],
      why: [
        'People issue: project risk.',
        'Product risk về security.',
        'Product risk về performance efficiency.',
        'Product risk về functional correctness.',
        'Supplier issue: project risk, ảnh hưởng lịch.',
      ],
    },
    {
      id: 'management-q11',
      domain: 5,
      stem: 'Kết quả product risk analysis cho thấy module hoàn tiền có risk level rất cao. Hệ quả hợp lý nhất?',
      options: [
        'Lùi test module này về cuối để developer có thêm thời gian',
        'Bỏ regression test ở các module khác để tiết kiệm hoàn toàn effort',
        'Dùng kỹ thuật test chặt hơn, coverage cao hơn và test nó sớm',
        'Chuyển module này ra ngoài scope vì nó quá nhiều rủi ro',
      ],
      answer: [2],
      why: [
        'Trái mục tiêu tìm defect nghiêm trọng càng sớm càng tốt.',
        'Risk thấp không có nghĩa là không cần test.',
        'Risk analysis quyết định kỹ thuật, coverage, effort và thứ tự ưu tiên.',
        'Risk cao là lý do phải test kỹ hơn, không phải bỏ.',
      ],
    },
    {
      id: 'management-q12',
      domain: 5,
      stem: 'Công ty mua bảo hiểm để bù thiệt hại nếu hệ thống làm mất dữ liệu khách hàng. Đây là kiểu phản ứng risk nào?',
      options: [
        'Contingency plan',
        'Risk acceptance',
        'Risk transfer',
        'Risk mitigation bằng testing',
      ],
      answer: [2],
      why: [
        'Contingency plan là kế hoạch hành động khi risk xảy ra.',
        'Acceptance là chấp nhận và tự chịu hậu quả.',
        'Chuyển gánh hậu quả sang bên khác.',
        'Bảo hiểm không làm giảm khả năng hay tìm ra defect.',
      ],
    },
    {
      id: 'management-q13',
      domain: 5,
      stem: 'Chỉ số nào thuộc nhóm defect metric?',
      options: [
        'Residual risk level',
        'Requirements coverage',
        'Mean time to failure',
        'Defect density',
      ],
      answer: [3],
      why: [
        'Đây là risk metric.',
        'Đây là coverage metric.',
        'Đây là product quality metric.',
        'Defect density là metric về defect.',
      ],
    },
    {
      id: 'management-q14',
      domain: 5,
      stem: 'Chọn HAI nội dung điển hình của test progress report (không phải đặc trưng của completion report).',
      options: [
        'Trở ngại trong kỳ và cách đang né',
        'Kế hoạch test cho kỳ tiếp theo',
        'Danh sách defect sẽ không sửa sau khi release',
        'Lessons learned của cả dự án',
        'Đánh giá cuối cùng chất lượng sản phẩm so với plan gốc',
      ],
      answer: [0, 1],
      why: [
        'Impediment và workaround được báo trong kỳ.',
        'Progress report nêu việc dự định làm kỳ tới.',
        'Defect không sửa và risk chưa mitigate thuộc completion report.',
        'Thuộc completion report.',
        'Thuộc completion report.',
      ],
    },
    {
      id: 'management-q15',
      domain: 5,
      stem: 'Đội làm việc ở ba múi giờ, ít khi gặp nhau. Cách truyền đạt trạng thái test nào phù hợp nhất?',
      options: [
        'Dashboard online kèm report viết gửi định kỳ',
        'Ghi lên bảng trắng tại văn phòng chính',
        'Chờ tới cuối dự án rồi gửi một completion report duy nhất',
        'Chỉ thông báo miệng trong buổi họp đứng của từng nhóm',
      ],
      answer: [0],
      why: [
        'Đội phân tán cần hình thức trang trọng, không đồng thời.',
        'Chỉ một địa điểm nhìn thấy.',
        'Không hỗ trợ được test control trong lúc đang test.',
        'Người ở múi giờ khác sẽ không nhận được.',
      ],
    },
    {
      id: 'management-q16',
      domain: 5,
      stem: 'Configuration management giúp testing thế nào?',
      options: [
        'Cho biết chính xác phiên bản của test item và testware để tái lập kết quả',
        'Quyết định defect nào cần sửa trước dựa trên severity',
        'Tự sinh test case từ requirement cho mỗi phiên bản',
        'Đo tỉ lệ statement đã được thực thi trong lúc chạy test',
      ],
      answer: [0],
      why: [
        'ID duy nhất, version và baseline cho phép truy vết và quay lại.',
        'Đó là việc của defect management.',
        'Đó là test design tool.',
        'Đó là coverage tool.',
      ],
    },
    {
      id: 'management-q17',
      domain: 5,
      stem: 'Defect report ghi: "Title: lỗi xuất hoá đơn. Bước: mở đơn DH-12, bấm Xuất PDF. Actual: file trống. Severity: cao. Build 5.1, Chrome, staging." Thiếu thông tin nào quan trọng nhất để xử lý?',
      options: [
        'Tên developer được cho là đã gây ra lỗi này',
        'Ước tính số giờ developer cần để sửa',
        'Expected result: file PDF đúng ra phải chứa gì',
        'Số defect đã tìm được trong cùng sprint',
      ],
      answer: [2],
      why: [
        'Report không dùng để quy trách nhiệm.',
        'Effort sửa được đánh giá sau khi phân tích.',
        'Không có expected result thì không xác định được thế nào là sửa đúng.',
        'Là metric, không giúp xử lý defect này.',
      ],
    },
    {
      id: 'management-q18',
      domain: 5,
      stem: 'Trang chủ hiển thị sai tên công ty, một ngày trước lễ ra mắt. Không chức năng nào bị ảnh hưởng. Phân loại hợp lý nhất?',
      options: [
        'Severity cao, priority cao',
        'Severity thấp, priority cao',
        'Severity thấp, priority thấp',
        'Severity cao, priority thấp',
      ],
      answer: [1],
      why: [
        'Không hỏng chức năng nào nên severity không cao.',
        'Tác động kỹ thuật nhỏ nhưng phải sửa gấp vì lý do kinh doanh.',
        'Sát ngày ra mắt nên không thể để sau.',
        'Ngược với tình huống.',
      ],
    },
  ],
};
