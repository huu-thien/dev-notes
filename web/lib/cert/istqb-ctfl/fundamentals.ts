// Chương 1 của ISTQB CTFL v4.0.1: Fundamentals of Testing.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'fundamentals',
  title: 'Nền tảng kiểm thử (Fundamentals of Testing)',
  summary: 'Testing là gì, vì sao cần, bảy nguyên tắc, quy trình test, testware, vai trò và kỹ năng của tester.',
  nodes: [
    { id: 'process', kind: 'group', label: 'Test process', at: [2.25, 3], size: [15, 2.4], info: 'Các nhóm test activity. Vẽ thành hàng cho dễ nhìn, thực tế thường **lặp** hoặc chạy **song song**.' },
    { id: 'stake', kind: 'user', label: 'Stakeholder', at: [-7, -7], info: 'Khách hàng, người dùng, product owner... những bên có lợi ích liên quan tới sản phẩm.' },
    { id: 'indep', kind: 'role', label: 'Tester độc lập', at: [2, -7], info: 'Người kiểm thử không phải tác giả: đồng nghiệp, test team riêng hoặc bên ngoài tổ chức.' },
    { id: 'prod', kind: 'service', label: 'Vận hành thật', at: [7, -3], info: 'Môi trường người dùng đang dùng. Failure lọt tới đây là đắt nhất.' },
    { id: 'basis', kind: 'files', label: 'Test basis', at: [-4, -4], info: 'Thứ dùng làm căn cứ để suy ra test: requirement, user story, thiết kế...' },
    { id: 'code', kind: 'container', label: 'Test object', at: [0, -4], info: 'Work product đang được kiểm thử: code, một component, cả hệ thống, hoặc tài liệu.' },
    { id: 'dev', kind: 'role', label: 'Developer', at: [-7, -2], info: 'Viết code và thường là người debug.' },
    { id: 'debug', kind: 'function', label: 'Debugging', at: [-3.5, -1], info: 'Tái hiện failure, chẩn đoán defect, sửa. **Không** phải là testing.' },
    { id: 'defects', kind: 'queue', label: 'Defect report', at: [1, -0.5], info: 'Nơi ghi lại anomaly và defect để theo dõi đến khi xử lý xong.' },
    { id: 'qa', kind: 'guard', label: 'QA (quy trình)', at: [7, 0.5], info: 'Quality assurance: hướng **quy trình**, mang tính **phòng ngừa**.' },
    { id: 'tester', kind: 'role', label: 'Tester', at: [-7, 3], info: 'Testing role: phân tích, thiết kế, implement và execute test.' },
    { id: 'plan', kind: 'monitor', label: 'Test planning', at: [-4, 3], info: 'Xác định test objective và chọn cách tiếp cận trong các ràng buộc.' },
    { id: 'analysis', kind: 'function', label: 'Test analysis', at: [-1.5, 3], info: 'Trả lời câu hỏi **test cái gì**: ra test condition.' },
    { id: 'design', kind: 'function', label: 'Test design', at: [1, 3], info: 'Trả lời câu hỏi **test thế nào**: ra test case, coverage item.' },
    { id: 'impl', kind: 'function', label: 'Implementation', at: [3.5, 3], info: 'Chuẩn bị test procedure, script, data, lịch chạy, môi trường.' },
    { id: 'exec', kind: 'ec2', label: 'Test execution', at: [6, 3], info: 'Chạy test, so actual result với expected result, ghi log.' },
    { id: 'completion', kind: 'files', label: 'Test completion', at: [8.5, 3], info: 'Đóng gói testware, bài học, test completion report.' },
    { id: 'monitor', kind: 'monitor', label: 'Monitoring & control', at: [-4, 6.5], info: 'Monitoring so tiến độ với kế hoạch; control đưa ra hành động điều chỉnh.' },
    { id: 'testware', kind: 'db', label: 'Testware', at: [1, 6.5], info: 'Mọi work product sinh ra từ test activity, được quản lý cấu hình.' },
  ],
  lessons: [
    {
      id: 'what-is-testing',
      title: '1. Testing là gì và test objective',
      body: `
## Định nghĩa cần nắm
**Software testing** là tập hợp các hoạt động nhằm **phát hiện defect** và **đánh giá chất lượng** của software work product. Thứ được đem ra kiểm gọi là **test object**. Testing giúp đánh giá chất lượng và giảm rủi ro phần mềm hỏng khi vận hành.

## Hai ngộ nhận hay gặp
| Ngộ nhận | Thực tế |
|---|---|
| Testing chỉ là chạy phần mềm rồi xem kết quả | Còn có lập kế hoạch, phân tích, thiết kế, quản lý... và phải khớp với SDLC |
| Testing chỉ để kiểm đúng spec | Gồm cả **verification** và **validation** |

- **Verification**: hệ thống có đáp ứng **requirement đã ghi** không?
- **Validation**: hệ thống có đáp ứng **nhu cầu thật** của user và stakeholder trong môi trường vận hành không?

Ví dụ: spec yêu cầu màn hình đặt vé hiển thị giá bằng USD và code làm đúng (verification đạt). Nhưng khách ở Việt Nam cần thấy tiền VND để quyết định mua (validation không đạt).

## Static và dynamic
**Dynamic testing** phải chạy phần mềm. **Static testing** thì không: gồm **review** và **static analysis**. Testing dùng công cụ nhưng chủ yếu vẫn là việc **trí óc**: phân tích, critical thinking, systems thinking.

## Test objective điển hình
| Objective | Ví dụ |
|---|---|
| Đánh giá work product | Review user story, design, code |
| Gây failure và tìm defect | Nhập số âm vào ô số lượng |
| Đảm bảo coverage yêu cầu | Phủ mọi requirement thanh toán |
| Giảm rủi ro chất lượng kém | Test kỹ module tính lãi |
| Verify requirement đã thoả | Đối chiếu với spec |
| Verify tuân thủ hợp đồng, luật, quy định | Kiểm yêu cầu bảo vệ dữ liệu cá nhân |
| Cung cấp thông tin để stakeholder quyết định | Báo cáo trước ngày release |
| Xây dựng niềm tin vào chất lượng | Bộ test chính chạy xanh |
| Validate đầy đủ, đúng kỳ vọng | UAT với người dùng thật |

Objective **thay đổi theo context**: work product, test level, rủi ro, SDLC, yếu tố kinh doanh (cơ cấu công ty, cạnh tranh, time to market).

## Mẹo đề thi
- Câu hỏi "đâu là test objective điển hình": loại ngay các đáp án **sửa lỗi**, **chứng minh không còn lỗi**, **cải tiến quy trình phát triển**.

## Dễ nhầm
Tìm defect là việc của testing; **loại bỏ** defect là debugging.

*LO: FL-1.1.1 (K1)*
`,
      focus: ['basis', 'code', 'tester', 'stake'],
      adds: ['stake', 'basis', 'code', 'tester'],
      flows: [
        { label: 'Verification: đối chiếu với spec', path: ['tester', 'basis', 'code'], ok: true, note: 'Kiểm test object theo requirement đã ghi.' },
        { label: 'Validation: đối chiếu nhu cầu thật', path: ['stake', 'code'], ok: true, note: 'Stakeholder xem sản phẩm có giải quyết đúng việc họ cần.' },
      ],
    },
    {
      id: 'testing-debugging',
      title: '2. Testing và debugging',
      body: `
## Hai việc khác nhau
**Testing** gây ra failure (dynamic testing) hoặc tìm trực tiếp defect (static testing). **Debugging** đi tìm nguyên nhân, phân tích và **loại bỏ** nó.

## Debugging sau dynamic testing
1. **Reproduction**: tái hiện failure.
2. **Diagnosis**: tìm ra defect.
3. **Fix**: sửa defect.

Sau đó testing quay lại:
- **Confirmation testing**: bản sửa đã giải quyết vấn đề chưa. Tốt nhất do **chính người chạy test ban đầu** thực hiện.
- **Regression testing**: bản sửa có làm hỏng chỗ khác không.

## Debugging sau static testing
Static testing tìm ra **defect trực tiếp**, không gây failure. Vì vậy debugging **không cần tái hiện, không cần chẩn đoán**, chỉ cần loại bỏ defect.

| Tiêu chí | Testing | Debugging |
|---|---|---|
| Mục đích | Phát hiện failure, defect, đánh giá chất lượng | Tìm nguyên nhân và sửa |
| Người làm thường gặp | Tester (và cả developer) | Developer |
| Kết quả | Defect report, thông tin chất lượng | Code hoặc tài liệu đã sửa |

## Ví dụ từng bước
Tester đặt 3 vé và áp mã giảm 10%, tổng tiền ra số âm.

| Bước | Hoạt động | Thuộc về |
|---|---|---|
| 1 | Ghi nhận tổng tiền âm và báo lỗi | Testing |
| 2 | Developer dựng lại đúng giỏ hàng đó | Debugging (reproduction) |
| 3 | Đọc log, thấy giảm giá bị áp hai lần | Debugging (diagnosis) |
| 4 | Sửa hàm tính tiền | Debugging (fix) |
| 5 | Chạy lại ca 3 vé | Confirmation testing |
| 6 | Chạy lại các ca hoàn tiền, xuất hoá đơn | Regression testing |

## Mẹo đề thi
- Đề liệt kê một chuỗi hành động và hỏi đâu là debugging: tìm các từ **reproduce, diagnose, fix**.
- "Kiểm lại sau khi sửa" là **testing** (confirmation), không phải debugging, kể cả khi developer là người làm.

## Dễ nhầm
- Nghĩ tester bắt buộc không được debug: syllabus phân biệt **hoạt động**, không cấm một người làm cả hai.
- Nghĩ mọi defect đều cần tái hiện failure: với defect do review tìm ra thì không.

*LO: FL-1.1.2 (K2)*
`,
      focus: ['code', 'debug', 'defects', 'dev'],
      adds: ['dev', 'debug', 'defects'],
      flows: [
        { label: 'Failure → debug → sửa', path: ['tester', 'defects', 'dev', 'debug', 'code'], ok: true, note: 'Testing phát hiện, debugging loại bỏ.' },
        { label: 'Confirmation testing', path: ['tester', 'code'], ok: true, note: 'Chạy lại test đã fail trên bản đã sửa.' },
      ],
    },
    {
      id: 'why-testing-qa',
      title: '3. Vì sao cần testing; testing và QA',
      body: `
## Đóng góp của testing vào thành công
Testing là một dạng **quality control**, giúp đạt test objective đã thống nhất trong phạm vi, thời gian, chất lượng và ngân sách. Không chỉ test team: **bất kỳ stakeholder nào** cũng có thể dùng kỹ năng testing để giúp dự án.

| Đóng góp | Ví dụ |
|---|---|
| Phát hiện defect với chi phí hợp lý | Tìm ra lỗi làm tròn tiền trước khi release; sau đó debugging loại bỏ, nhờ vậy chất lượng tăng **gián tiếp** |
| Đánh giá trực tiếp chất lượng ở nhiều giai đoạn | Số liệu test giúp quyết định chuyển phase, quyết định release |
| Đại diện gián tiếp cho người dùng | Tester nhắc nhu cầu người dùng suốt vòng đời, vì mời nhiều user thật tham gia thường quá đắt |
| Đáp ứng yêu cầu hợp đồng, pháp lý, tiêu chuẩn | Phần mềm y tế cần bằng chứng kiểm thử |

## Testing và quality assurance
Hai từ hay bị dùng lẫn nhưng **không giống nhau**.

| | Testing (quality control) | QA |
|---|---|---|
| Hướng vào | **Sản phẩm** | **Quy trình** |
| Tính chất | **Corrective** (tìm để sửa) | **Preventive** (phòng ngừa) |
| Ý tưởng | Kiểm xem sản phẩm đạt mức chất lượng chưa | Quy trình tốt và làm đúng thì ra sản phẩm tốt |
| Ai chịu trách nhiệm | Người thực hiện test activity | **Mọi người** trong dự án |

- QA áp dụng cho **cả quy trình phát triển lẫn quy trình test**.
- Testing là một dạng quality control chính; các dạng khác gồm formal method (model checking, proof of correctness), simulation, prototyping.
- **Cùng một test result** được hai bên dùng khác nhau: testing dùng để sửa defect, QA dùng làm phản hồi xem quy trình chạy tốt tới đâu.

## Ví dụ phân loại
| Hoạt động | Loại |
|---|---|
| Chạy test hồi quy trên bản build | Testing |
| Chuẩn hoá checklist review cho cả công ty | QA |
| Phân tích vì sao sprint nào cũng lọt lỗi cùng loại để đổi quy trình | QA |
| Review một tài liệu thiết kế cụ thể tìm defect | Testing (static) |

## Mẹo đề thi
Từ khoá **process, preventive** → QA. Từ khoá **product, corrective** → testing.

## Dễ nhầm
"Testing làm tăng chất lượng trực tiếp": sai. Testing chỉ **phát hiện**; chất lượng tăng khi defect được sửa.

*LO: FL-1.2.1 (K2), FL-1.2.2 (K1)*
`,
      focus: ['qa', 'tester', 'prod', 'stake'],
      adds: ['qa', 'prod'],
      flows: [
        { label: 'Kết quả test phản hồi cho QA', path: ['tester', 'defects', 'qa'], ok: true, note: 'QA dùng dữ liệu defect để cải tiến quy trình.' },
        { label: 'Release sau khi có thông tin chất lượng', path: ['code', 'tester', 'stake', 'prod'], ok: true, note: 'Stakeholder quyết định release dựa trên kết quả test.' },
      ],
    },
    {
      id: 'error-defect-failure',
      title: '4. Error, defect, failure và root cause',
      body: `
## Chuỗi nhân quả
**Error** (mistake, con người làm sai) → tạo ra **defect** (fault, bug, trong work product) → có thể dẫn tới **failure** (hệ thống làm sai khi chạy).

| Thuật ngữ | Là gì | Ví dụ |
|---|---|---|
| Root cause | Lý do căn bản khiến vấn đề xảy ra | Team không có bước làm rõ quy định tính phí |
| Error | Hành động sai của con người | Developer hiểu "từ 18 tuổi" thành "trên 18 tuổi" |
| Defect | Chỗ sai trong work product | Điều kiện viết age > 18 thay vì age >= 18 |
| Failure | Hành vi sai quan sát được khi chạy | Khách đúng 18 tuổi bị từ chối đăng ký |

## Vì sao con người mắc error
Áp lực thời gian; độ phức tạp của work product, quy trình, hạ tầng, tương tác; mệt mỏi; thiếu đào tạo.

## Defect nằm ở đâu
Không chỉ trong code: trong **requirement**, test script, build file... Defect ở work product sớm nếu không bị phát hiện thường sinh ra defect ở work product sau đó.

## Không phải defect nào cũng thành failure
- Có defect **luôn** gây failure khi được thực thi.
- Có defect chỉ gây failure **trong hoàn cảnh cụ thể** (ví dụ chỉ ngày 29/2).
- Có defect **không bao giờ** gây failure.

Ngược lại, failure **không chỉ** do error và defect: **điều kiện môi trường** (bức xạ, trường điện từ làm hỏng firmware) cũng gây failure.

## Root cause analysis
Thường làm **khi có failure hoặc phát hiện defect**. Xử lý root cause (ví dụ loại bỏ nó) được cho là giúp **ngăn hoặc giảm** các defect, failure tương tự về sau.

## Cách làm câu hỏi phân loại
Tự hỏi theo thứ tự:
1. Đây có phải việc **con người làm sai** không? → error.
2. Đây có phải **chỗ sai nằm trong tài liệu hay code** không? → defect.
3. Đây có phải **hiện tượng người dùng thấy khi chạy** không? → failure.
4. Đây có phải **lý do sâu xa** khiến người ta làm sai không? → root cause.

## Ví dụ thêm
Đội QA phát hiện báo cáo doanh thu lệch. Truy ra: hàm cộng bỏ sót đơn hoàn tiền (defect); người viết không biết có loại đơn này (error); vì người mới không được đào tạo nghiệp vụ (root cause); báo cáo hiện số sai (failure).

## Dễ nhầm
"Bug" là **defect**, không phải failure. Defect tồn tại dù chưa ai chạy tới dòng code đó.

*LO: FL-1.2.3 (K2)*
`,
      focus: ['dev', 'code', 'prod'],
      adds: [],
      flows: [
        { label: 'Error → defect → failure', path: ['dev', 'code', 'prod'], ok: false, note: 'Developer mắc error, để lại defect trong code, người dùng gặp failure khi vận hành.' },
        { label: 'Chặn sớm: tìm defect trước khi vận hành', path: ['dev', 'code', 'tester', 'defects'], ok: true, note: 'Defect được ghi nhận trước khi thành failure ngoài thực tế.' },
      ],
    },
    {
      id: 'seven-principles',
      title: '5. Bảy nguyên tắc kiểm thử',
      body: `
## Bảng 7 nguyên tắc
| # | Nguyên tắc | Ý chính |
|---|---|---|
| 1 | Testing shows the presence, not the absence of defects | Test chỉ cho thấy **có** defect, không chứng minh được là **không còn** |
| 2 | Exhaustive testing is impossible | Không thể test hết mọi tổ hợp, trừ trường hợp tầm thường |
| 3 | Early testing saves time and money | Loại defect sớm, tránh lây sang work product sau |
| 4 | Defects cluster together | Một số ít component chứa phần lớn defect (Pareto) |
| 5 | Tests wear out | Lặp mãi cùng test thì khó tìm thêm defect mới |
| 6 | Testing is context dependent | Không có một cách test đúng cho mọi nơi |
| 7 | Absence-of-defects fallacy | Sửa hết lỗi theo spec chưa chắc sản phẩm thành công |

## Hệ quả thực hành
- Nguyên tắc 2 → dùng **test technique**, **prioritization**, **risk-based testing** để tập trung công sức.
- Nguyên tắc 3 → bắt đầu static và dynamic testing càng sớm càng tốt.
- Nguyên tắc 4 → cụm defect dự đoán và quan sát được là đầu vào cho risk-based testing.
- Nguyên tắc 5 → sửa test, sửa test data, viết test mới. Nhưng lặp lại test **có ích** trong một số trường hợp, ví dụ **automated regression testing**.
- Nguyên tắc 7 → ngoài verification phải làm **validation**.

## Ví dụ tính nhanh cho nguyên tắc 2
Một form có 5 ô, mỗi ô chỉ cần thử 100 giá trị: số tổ hợp là 100^5 = 10.000.000.000. Mỗi test 1 giây thì mất hơn 300 năm.

## Nhận diện trong tình huống
| Tình huống | Nguyên tắc |
|---|---|
| "Chạy 500 test đều pass nên phần mềm hết lỗi" | Vi phạm số 1 |
| "Module thanh toán chiếm 70% lỗi, dồn thêm test vào đó" | Số 4 |
| "Bộ regression chạy 2 năm không tìm ra gì mới" | Số 5 |
| "App game và máy trợ thở test khác hẳn nhau" | Số 6 |
| "Đúng spec, không lỗi, nhưng khách không dùng" | Số 7 |
| "Review requirement tìm ra mâu thuẫn trước khi code" | Số 3 |

## Mẹo đề thi
Đọc đúng **chiều** của câu: nguyên tắc 1 nói về **khả năng chứng minh**, nguyên tắc 7 nói về **thành công của hệ thống**.

## Dễ nhầm
- Số 1 và số 7: "không chứng minh được hết lỗi" khác với "hết lỗi vẫn chưa chắc hữu ích".
- Số 4 (defect tụ cụm) khác số 2 (không test hết được).

*LO: FL-1.3.1 (K2)*
`,
      focus: ['code', 'tester', 'defects'],
      adds: [],
      flows: [
        { label: 'Dồn công sức vào cụm defect', path: ['defects', 'tester', 'code'], ok: true, note: 'Dữ liệu defect chỉ ra component cần test kỹ hơn.' },
        { label: 'Thử test hết mọi tổ hợp', path: ['tester', 'code'], ok: false, note: 'Exhaustive testing không khả thi; phải chọn lọc theo kỹ thuật và rủi ro.' },
      ],
    },
    {
      id: 'activities-testware',
      title: '6. Test activity và testware',
      body: `
## Test process
Các nhóm hoạt động thường **lặp** hoặc **song song**, và được điều chỉnh theo dự án.

| Activity | Việc chính | Testware đầu ra |
|---|---|---|
| Test planning | Xác định objective, chọn cách tiếp cận | Test plan, test schedule, risk register, entry và exit criteria |
| Test monitoring & control | So tiến độ với kế hoạch; hành động để đạt objective | Test progress report, control directive, thông tin rủi ro |
| Test analysis | Phân tích test basis: **test cái gì**? | Test condition (đã ưu tiên), defect report về test basis |
| Test design | Biến condition thành test case: **test thế nào**? | Test case, test charter, coverage item, yêu cầu test data và environment |
| Test implementation | Tạo thứ cần để chạy | Test procedure, script, test suite, test data, execution schedule, stub, driver, simulator, service virtualization |
| Test execution | Chạy, so actual với expected, ghi log, phân tích anomaly | Test log, defect report |
| Test completion | Khép lại ở milestone | Test completion report, action item, lessons learned, change request |

## Chi tiết hay bị hỏi
- **Test analysis**: xác định tính năng test được, định nghĩa và ưu tiên test condition theo rủi ro, đánh giá **testability** và tìm defect trong test basis.
- **Test design**: còn gồm thiết kế test environment, xác định hạ tầng và tool.
- **Test implementation**: ghép test case thành procedure, gom thành suite, **dựng và xác minh** môi trường.
- **Test completion**: tạo change request hoặc backlog item cho defect chưa giải quyết, lưu hoặc bàn giao testware, đóng môi trường về trạng thái thống nhất, rút bài học.

## Ví dụ xuyên suốt: chức năng đăng nhập
| Bước | Sản phẩm |
|---|---|
| Analysis | "Khoá tài khoản sau 5 lần sai" là một test condition |
| Design | Test case: sai 4 lần rồi đúng; sai 5 lần rồi đúng |
| Implementation | Script tự động, tài khoản mẫu, lịch chạy |
| Execution | Lần thứ 5 không khoá → ghi log, viết defect report |

## Mẹo đề thi
- "What to test" → analysis; "how to test" → design.
- Thấy **test procedure, script, execution schedule** → implementation, không phải design.

## Dễ nhầm
Test data **requirement** thuộc design, còn test **data** cụ thể thuộc implementation.

*LO: FL-1.4.1 (K2), FL-1.4.3 (K2)*
`,
      focus: ['process', 'plan', 'analysis', 'design', 'impl', 'exec', 'completion', 'monitor', 'testware'],
      adds: ['process', 'plan', 'analysis', 'design', 'impl', 'exec', 'completion', 'monitor', 'testware'],
      flows: [
        { label: 'Từ kế hoạch tới hoàn tất', path: ['plan', 'analysis', 'design', 'impl', 'exec', 'completion'], ok: true, note: 'Trình tự logic; thực tế có thể chồng lấn.' },
        { label: 'Điều chỉnh khi trễ tiến độ', path: ['exec', 'monitor', 'plan'], ok: true, note: 'Monitoring phát hiện lệch, control ra quyết định.' },
        { label: 'Test design đẻ ra testware', path: ['design', 'testware'], ok: true, note: 'Testware được quản lý cấu hình.' },
      ],
    },
    {
      id: 'context-trace-roles',
      title: '7. Context, traceability và vai trò',
      body: `
## Context ảnh hưởng test process
| Yếu tố | Ví dụ |
|---|---|
| Stakeholder | Nhu cầu, kỳ vọng, mức sẵn sàng hợp tác |
| Team member | Kỹ năng, kinh nghiệm, nhu cầu đào tạo |
| Business domain | Mức độ quan trọng, rủi ro, quy định ngành |
| Technical factor | Loại phần mềm, kiến trúc, công nghệ |
| Project constraint | Scope, thời gian, ngân sách, nguồn lực |
| Organizational factor | Cơ cấu, chính sách, cách làm sẵn có |
| SDLC | Phương pháp phát triển, engineering practice |
| Tool | Có sẵn không, dễ dùng không, có tuân thủ không |

Chúng tác động tới test strategy, kỹ thuật test, mức tự động hoá, coverage yêu cầu, độ chi tiết testware, cách báo cáo.

## Traceability
Liên kết giữa **test basis**, testware (condition, risk, test case), **test result** và **defect**.

Lợi ích:
- Đánh giá **coverage** (test case ↔ requirement).
- Đánh giá **residual risk** (test result ↔ risk).
- **Phân tích ảnh hưởng** khi có thay đổi.
- Hỗ trợ **audit** và IT governance.
- Báo cáo dễ hiểu hơn với stakeholder.

Ví dụ coverage: 40 requirement, 34 cái có ít nhất một test case → requirement coverage = 34/40 = **85%**. 6 requirement còn lại hiện ra ngay nhờ traceability.

## Hai vai trò
| | Test management role | Testing role |
|---|---|---|
| Trách nhiệm | Toàn bộ test process, test team, dẫn dắt | Phần **kỹ thuật** của testing |
| Tập trung | Planning, monitoring, control, completion | Analysis, design, implementation, execution |

- Đây là **vai trò**, không phải chức danh: team leader, test manager, development manager đều có thể giữ vai quản lý.
- Một người có thể giữ **cả hai** vai.
- Trong Agile, một phần việc quản lý có thể do **Agile team** đảm nhận; việc trải nhiều team hoặc toàn tổ chức có thể do test manager bên ngoài team.

## Mẹo đề thi
Hỏi "lợi ích của traceability": chọn coverage, impact analysis, audit. Loại "làm test chạy nhanh hơn" hay "giảm số test case".

## Dễ nhầm
Coverage 85% requirement **không** có nghĩa là 85% defect đã tìm ra.

*LO: FL-1.4.2 (K2), FL-1.4.4 (K2), FL-1.4.5 (K2)*
`,
      focus: ['basis', 'testware', 'defects', 'plan', 'tester'],
      adds: [],
      flows: [
        { label: 'Lần vết requirement → defect', path: ['basis', 'testware', 'exec', 'defects'], ok: true, note: 'Từ một defect truy ngược được về requirement bị ảnh hưởng.' },
        { label: 'Requirement đổi, tìm test bị ảnh hưởng', path: ['stake', 'basis', 'testware'], ok: true, note: 'Impact analysis nhờ traceability.' },
      ],
    },
    {
      id: 'skills-independence',
      title: '8. Kỹ năng, whole team và tính độc lập',
      body: `
## Kỹ năng chung của tester
| Kỹ năng | Để làm gì |
|---|---|
| Kiến thức testing | Test hiệu quả hơn (dùng test technique) |
| Cẩn thận, tò mò, chú ý chi tiết, có phương pháp | Tìm defect khó thấy |
| Giao tiếp, lắng nghe chủ động, làm việc nhóm | Truyền đạt, thảo luận defect |
| Analytical và critical thinking, sáng tạo | Tăng hiệu quả |
| Kiến thức kỹ thuật | Dùng tool, tăng hiệu suất |
| Domain knowledge | Hiểu và nói chuyện được với người dùng nghiệp vụ |

Tester hay là người **báo tin xấu**. **Confirmation bias** khiến người ta khó chấp nhận thông tin trái với điều mình tin. Vì vậy nên báo defect, failure theo cách **xây dựng**, nói về sản phẩm, không công kích tác giả.

Ví dụ: thay vì "Anh code sai rồi", viết "Đơn 0 đồng vẫn tạo được hoá đơn; kỳ vọng theo story là bị từ chối; đây là các bước tái hiện".

## Whole team approach
Xuất phát từ **Extreme Programming**: ai có đủ kỹ năng đều làm được mọi việc, **mọi người cùng chịu trách nhiệm chất lượng**, dùng chung không gian làm việc (thật hoặc ảo). Lợi ích: tăng giao tiếp và hợp tác, tận dụng bộ kỹ năng đa dạng, tạo hiệu ứng cộng hưởng. Tester giúp business viết acceptance test, thống nhất test strategy với developer, lan truyền kiến thức testing.

**Không phải lúc nào cũng phù hợp**: ví dụ hệ thống safety-critical có thể cần mức độc lập cao.

## Independence of testing
| Người test | Mức độc lập |
|---|---|
| Chính tác giả | Không |
| Đồng nghiệp cùng team | Một phần |
| Tester ngoài team, trong tổ chức | Cao |
| Tester ngoài tổ chức | Rất cao |

Thường nên kết hợp **nhiều mức**: developer làm component và component integration testing, test team làm system và system integration testing, đại diện business làm acceptance testing.

| Lợi ích | Nhược điểm |
|---|---|
| Thấy loại failure, defect khác nhờ góc nhìn, bias khác | Bị tách khỏi team, khó hợp tác, có thể đối đầu |
| Thách thức, kiểm chứng giả định của stakeholder | Developer mất ý thức trách nhiệm chất lượng |
| | Bị coi là nút thắt, bị đổ lỗi trễ release |

## Mẹo đề thi và dễ nhầm
Độc lập **không thay thế** sự quen thuộc: developer vẫn tìm được nhiều defect trong code của mình.

*LO: FL-1.5.1 (K2), FL-1.5.2 (K1), FL-1.5.3 (K2)*
`,
      focus: ['dev', 'tester', 'indep', 'stake'],
      adds: ['indep'],
      flows: [
        { label: 'Nhiều mức độc lập nối tiếp', path: ['dev', 'code', 'indep', 'stake'], ok: true, note: 'Tác giả test trước, người độc lập test tiếp, business chấp nhận.' },
        { label: 'Ném qua tường cho test team', path: ['dev', 'indep'], ok: false, note: 'Developer coi chất lượng là việc của người khác: nhược điểm của độc lập.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'late-requirement',
      title: 'Requirement mơ hồ lọt tới vận hành',
      question: 'Story ghi "giảm giá cho khách lâu năm" nhưng không nói bao lâu là lâu năm. Chuyện gì xảy ra nếu không ai soát?',
      steps: [
        { label: 'Không soát story', failed: [], flows: [{ label: 'Mỗi người hiểu một kiểu', path: ['basis', 'dev', 'code', 'prod'], ok: false, note: 'Developer tự chọn 1 năm, khách hàng mong 3 năm.' }], explanation: 'Defect bắt đầu từ test basis và lan sang code. Test dựa trên cùng cách hiểu vẫn pass.' },
        { label: 'Test analysis soát basis', failed: [], flows: [{ label: 'Hỏi lại stakeholder', path: ['tester', 'basis', 'stake'], ok: true, note: 'Lộ ra chỗ mơ hồ trước khi viết code.' }], explanation: 'Test analysis đánh giá cả test basis: đây là nguyên tắc early testing.' },
      ],
    },
    {
      id: 'green-suite',
      title: 'Bộ test luôn xanh',
      question: 'Bộ regression chạy xanh nhiều tháng nhưng khách vẫn báo lỗi mới. Nên nghĩ gì?',
      steps: [
        { label: 'Chỉ lặp test cũ', failed: ['testware'], flows: [{ label: 'Chạy lại như cũ', path: ['exec', 'code'], ok: true, note: 'Pass, nhưng không chạm tới hành vi mới.' }], explanation: 'Tests wear out. Test cũ vẫn có giá trị hồi quy nhưng khó tìm thêm defect.' },
        { label: 'Bổ sung test theo cụm lỗi', failed: [], flows: [{ label: 'Defect → test mới', path: ['defects', 'analysis', 'design', 'testware'], ok: true, note: 'Dùng dữ liệu defect để chọn chỗ viết thêm.' }], explanation: 'Sửa test data, viết test mới ở vùng defect tụ cụm. Pass hết vẫn không chứng minh được là hết lỗi.' },
      ],
    },
    {
      id: 'isolated-team',
      title: 'Test team bị cô lập',
      question: 'Công ty lập test team riêng. Developer bắt đầu nói "lỗi là việc của QA". Xử lý sao?',
      steps: [
        { label: 'Độc lập nhưng tách rời', failed: [], flows: [{ label: 'Bàn giao một chiều', path: ['dev', 'code', 'indep', 'defects'], ok: true, note: 'Tìm được lỗi khác loại nhưng phản hồi chậm.' }, { label: 'Trao đổi trực tiếp', path: ['indep', 'dev'], ok: false, note: 'Quan hệ đối đầu, test bị coi là nút thắt.' }], explanation: 'Đây là các nhược điểm của independence.' },
        { label: 'Kết hợp whole team', failed: [], flows: [{ label: 'Developer tự test, tester cùng thảo luận', path: ['dev', 'code', 'tester', 'dev'], ok: true, note: 'Cả team chịu trách nhiệm chất lượng.' }, { label: 'Vẫn giữ lớp kiểm độc lập', path: ['code', 'indep', 'stake'], ok: true, note: 'Nhiều mức độc lập.' }], explanation: 'Không phải chọn một trong hai: kết hợp mức độ theo context.' },
      ],
    },
  ],
  quiz: [
    {
      id: 'fundamentals-q1',
      domain: 1,
      stem: 'Đâu là một test objective điển hình?',
      options: ['Cung cấp thông tin để stakeholder ra quyết định', 'Cải tiến quy trình phát triển của cả tổ chức', 'Sửa defect mà developer để lại trong code', 'Chứng minh phần mềm không còn defect nào'],
      answer: [0],
      why: ['Đúng: thông tin cho quyết định là objective điển hình.', 'Cải tiến quy trình thuộc QA.', 'Sửa defect là debugging.', 'Testing không chứng minh được sự vắng mặt của defect.'],
    },
    {
      id: 'fundamentals-q2',
      domain: 1,
      stem: 'Hoạt động nào là debugging?',
      options: ['Review requirement và ghi nhận một chỗ mâu thuẫn', 'Tái hiện failure, lần ra dòng code sai rồi sửa nó', 'Chạy bộ test hồi quy sau khi bản sửa được merge', 'Chạy lại test đã fail trên bản build mới để xác nhận'],
      answer: [1],
      why: ['Đây là static testing.', 'Đúng: reproduction, diagnosis, fix.', 'Đây là regression testing.', 'Đây là confirmation testing.'],
    },
    {
      id: 'fundamentals-q3',
      domain: 1,
      stem: 'Nhận định nào phân biệt đúng testing và QA?',
      options: ['QA là việc riêng của tester, testing là việc của cả dự án', 'Testing mang tính phòng ngừa, QA mang tính sửa chữa', 'Testing và QA là hai tên gọi của cùng một công việc', 'Testing hướng vào sản phẩm, QA hướng vào quy trình'],
      answer: [3],
      why: ['QA là trách nhiệm của mọi người trong dự án.', 'Bị đảo ngược.', 'Hai khái niệm khác nhau.', 'Đúng: product-oriented và corrective so với process-oriented và preventive.'],
    },
    {
      id: 'fundamentals-q4',
      domain: 1,
      stem: 'Máy ATM trả thiếu tiền cho khách do công thức làm tròn viết sai trong code. Việc trả thiếu tiền là gì?',
      options: ['Defect', 'Error', 'Failure', 'Root cause'],
      answer: [2],
      why: ['Defect là công thức sai nằm trong code.', 'Error là hành động sai của con người.', 'Đúng: hành vi sai quan sát được khi hệ thống chạy.', 'Root cause là lý do sâu xa khiến người viết sai.'],
    },
    {
      id: 'fundamentals-q5',
      domain: 1,
      stem: 'Chọn HAI phát biểu đúng về defect và failure.',
      options: ['Failure luôn do một error của developer gây ra', 'Mọi defect khi được thực thi đều gây ra failure', 'Có defect chỉ gây failure trong hoàn cảnh cụ thể', 'Defect chỉ tồn tại trong source code của hệ thống', 'Điều kiện môi trường cũng có thể gây ra failure'],
      answer: [2, 4],
      why: ['Error có thể của bất kỳ ai, và môi trường cũng gây failure.', 'Một số defect không bao giờ gây failure.', 'Đúng.', 'Defect có thể nằm trong tài liệu, test script, build file.', 'Đúng: ví dụ bức xạ, trường điện từ.'],
    },
    {
      id: 'fundamentals-q6',
      domain: 1,
      stem: 'Một team chạy đúng một bộ test suốt một năm, số defect mới tìm được giảm về gần 0 dù người dùng vẫn gặp lỗi. Nguyên tắc nào giải thích rõ nhất?',
      options: ['Exhaustive testing is impossible', 'Defects cluster together', 'Testing is context dependent', 'Tests wear out'],
      answer: [3],
      why: ['Nói về việc không thể thử mọi tổ hợp.', 'Nói về phân bố defect theo component.', 'Nói về cách test khác nhau theo context.', 'Đúng: test lặp lại dần mất khả năng tìm defect mới.'],
    },
    {
      id: 'fundamentals-q7',
      domain: 1,
      stem: 'Sản phẩm đáp ứng mọi requirement và mọi defect đã sửa, nhưng người dùng bỏ sang đối thủ vì thao tác quá rườm rà. Nguyên tắc nào liên quan?',
      options: ['Tests wear out', 'Early testing saves time and money', 'Absence-of-defects fallacy', 'Testing shows the presence, not the absence of defects'],
      answer: [2],
      why: ['Nói về việc lặp test.', 'Nói về thời điểm test.', 'Đúng: hết lỗi theo spec chưa chắc đáp ứng nhu cầu.', 'Nói về giới hạn chứng minh của testing.'],
    },
    {
      id: 'fundamentals-q8',
      domain: 1,
      stem: 'Xác định và ưu tiên test condition từ test basis thuộc hoạt động nào?',
      options: ['Test analysis', 'Test design', 'Test planning', 'Test implementation'],
      answer: [0],
      why: ['Đúng: analysis trả lời "test cái gì".', 'Design biến condition thành test case.', 'Planning xác định objective và cách tiếp cận.', 'Implementation chuẩn bị procedure, script, data.'],
    },
    {
      id: 'fundamentals-q9',
      domain: 1,
      stem: 'Testware nào là đầu ra của test implementation?',
      options: ['Risk register và entry criteria', 'Test procedure và test execution schedule', 'Test completion report và lessons learned', 'Test charter và coverage item'],
      answer: [1],
      why: ['Thuộc test planning.', 'Đúng.', 'Thuộc test completion.', 'Thuộc test design.'],
    },
    {
      id: 'fundamentals-q10',
      domain: 1,
      stem: 'Lợi ích nào có được nhờ traceability giữa test basis và testware?',
      options: ['Rút ngắn thời gian thực thi từng test case', 'Xác định được test nào bị ảnh hưởng khi requirement đổi', 'Bảo đảm test case không chứa bất kỳ defect nào', 'Loại bỏ nhu cầu lập test plan cho bản phát hành'],
      answer: [1],
      why: ['Traceability không làm test chạy nhanh hơn.', 'Đúng: hỗ trợ impact analysis.', 'Không bảo đảm chất lượng của test case.', 'Test plan vẫn cần.'],
    },
    {
      id: 'fundamentals-q11',
      domain: 1,
      stem: 'Công việc nào chủ yếu thuộc test management role?',
      options: ['Thiết kế test case bằng boundary value analysis', 'Chạy test và ghi nhận actual result vào log', 'Viết automated test script cho API đặt hàng', 'Theo dõi tiến độ test và điều chỉnh kế hoạch'],
      answer: [3],
      why: ['Thuộc testing role (design).', 'Thuộc testing role (execution).', 'Thuộc testing role (implementation).', 'Đúng: monitoring và control.'],
    },
    {
      id: 'fundamentals-q12',
      domain: 1,
      stem: 'Tester cần báo một lỗi nghiêm trọng cho developer đang bảo vệ thiết kế của mình. Cách nào phù hợp nhất?',
      options: ['Nêu hành vi quan sát, kỳ vọng và cách tái hiện một cách trung lập', 'Gửi cho quản lý trước để tạo áp lực buộc developer sửa', 'Chờ tới cuối sprint để tránh xung đột giữa hai người', 'Chỉ ghi "chức năng sai" để developer tự tìm hiểu'],
      answer: [0],
      why: ['Đúng: giao tiếp mang tính xây dựng.', 'Gây đối đầu.', 'Làm phản hồi chậm, trái early testing.', 'Thiếu thông tin để xử lý.'],
    },
    {
      id: 'fundamentals-q13',
      domain: 1,
      stem: 'Đâu là ưu điểm của whole team approach?',
      options: ['Không còn ai phải chịu trách nhiệm về chất lượng', 'Mỗi thành viên chỉ làm đúng một chuyên môn hẹp', 'Tận dụng được kỹ năng đa dạng và tăng hợp tác', 'Tester hoàn toàn độc lập với developer'],
      answer: [2],
      why: ['Mọi người đều chịu trách nhiệm.', 'Ai đủ kỹ năng đều làm được.', 'Đúng.', 'Ngược lại, tester làm sát cùng developer.'],
    },
    {
      id: 'fundamentals-q14',
      domain: 1,
      stem: 'Chọn HAI nhược điểm có thể có của independence of testing.',
      options: ['Tester có góc nhìn và bias khác developer', 'Tester độc lập có thể bị xem là nút thắt làm trễ release', 'Giả định trong specification bị đem ra kiểm chứng', 'Developer có thể giảm ý thức trách nhiệm về chất lượng', 'Phát hiện được những loại failure khác với developer'],
      answer: [1, 3],
      why: ['Đây là ưu điểm.', 'Đúng.', 'Đây là ưu điểm.', 'Đúng.', 'Đây là ưu điểm.'],
    },
  ],
};
