// Chương 3 của ISTQB CTFL v4.0.1: Static Testing.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'static',
  title: 'Kiểm thử tĩnh (Static Testing)',
  summary: 'Tìm defect mà không cần chạy phần mềm: static analysis, review process, các vai trò và loại review.',
  nodes: [
    { id: 'flow', kind: 'group', label: 'Review process', at: [0, 1], size: [15, 2.4], info: 'Quy trình review tổng quát theo ISO/IEC 20246, điều chỉnh theo độ trang trọng cần thiết.' },
    { id: 'req', kind: 'files', label: 'Requirement', at: [-7, -6], info: 'User story, specification, acceptance criteria.' },
    { id: 'code', kind: 'files', label: 'Source code', at: [-3, -6], info: 'Code có cú pháp hình thức nên static analysis được.' },
    { id: 'tool', kind: 'monitor', label: 'Static analysis tool', at: [1, -6], info: 'Công cụ kiểm work product có cấu trúc mà không chạy nó.' },
    { id: 'run', kind: 'ec2', label: 'Dynamic testing', at: [6, -6], info: 'Cần chạy phần mềm để quan sát failure.' },
    { id: 'stake', kind: 'user', label: 'Stakeholder', at: [-8.5, -2.5], info: 'Khách hàng, product owner, người dùng...' },
    { id: 'log', kind: 'queue', label: 'Anomaly log', at: [1.5, -2], info: 'Danh sách anomaly, khuyến nghị, câu hỏi.' },
    { id: 'plan', kind: 'function', label: 'Planning', at: [-6, 1], info: 'Xác định phạm vi review và exit criteria.' },
    { id: 'init', kind: 'function', label: 'Review initiation', at: [-3, 1], info: 'Bảo đảm mọi người và mọi thứ sẵn sàng.' },
    { id: 'indiv', kind: 'function', label: 'Individual review', at: [0, 1], info: 'Mỗi reviewer tự soát.' },
    { id: 'comm', kind: 'guard', label: 'Comm & analysis', at: [3, 1], info: 'Communication and analysis: bàn từng anomaly và quyết định.' },
    { id: 'fix', kind: 'function', label: 'Fixing & reporting', at: [6, 1], info: 'Tạo defect report, sửa, báo cáo kết quả.' },
    { id: 'manager', kind: 'role', label: 'Manager', at: [-7, 4.5], info: 'Quyết định review cái gì, cấp nguồn lực.' },
    { id: 'leader', kind: 'role', label: 'Review leader', at: [-4.5, 4.5], info: 'Chịu trách nhiệm chung về cuộc review.' },
    { id: 'author', kind: 'role', label: 'Author', at: [-2, 4.5], info: 'Tạo và sửa work product.' },
    { id: 'reviewer', kind: 'role', label: 'Reviewer', at: [0.5, 4.5], info: 'Thực hiện review.' },
    { id: 'moderator', kind: 'role', label: 'Moderator', at: [3, 4.5], info: 'Điều phối buổi họp (facilitator).' },
    { id: 'scribe', kind: 'role', label: 'Scribe', at: [5.5, 4.5], info: 'Ghi chép anomaly và quyết định.' },
  ],
  lessons: [
    {
      id: 'static-basics',
      title: '1. Static testing và work product soát được',
      body: `
## Static testing là gì
Đánh giá work product **mà không thực thi phần mềm**: bằng người đọc (**review**) hoặc bằng công cụ (**static analysis**). Mục tiêu: cải thiện chất lượng, phát hiện defect, đánh giá readability, completeness, correctness, testability, consistency. Dùng được cho cả **verification** lẫn **validation**.

## Trong Agile
Tester, đại diện business (Product Owner, business analyst) và developer cùng làm **example mapping**, viết user story, **backlog refinement** để story đạt tiêu chí đã định, ví dụ **Definition of Ready**. Tester đặt câu hỏi để thách thức và làm rõ story.

Ví dụ story "Người dùng đặt lại mật khẩu". Câu hỏi của tester: link sống bao lâu? Dùng lại được không? Email không tồn tại thì báo gì? Câu trả lời trở thành acceptance criteria test được.

## Static analysis
- Tìm vấn đề **trước dynamic testing**, thường tốn ít công hơn vì **không cần test case**.
- Thường chạy bằng tool và đưa vào **CI**.
- Chủ yếu bắt defect code, còn dùng để đánh giá **maintainability** và **security**.
- Công cụ kiểm chính tả, độ dễ đọc cũng là static analysis.

## Soát được gì
Gần như mọi work product: requirement specification, source code, test plan, test case, product backlog item, test charter, tài liệu dự án, hợp đồng, model.

| Loại | Điều kiện |
|---|---|
| Review | Bất cứ thứ gì **người đọc và hiểu được** |
| Static analysis | Cần **cấu trúc** để đối chiếu: model, code, văn bản có cú pháp hình thức |

**Không phù hợp**: thứ con người khó diễn giải và cũng không nên đem tool phân tích, ví dụ **mã thực thi của bên thứ ba** vì lý do pháp lý.

## Ví dụ phân loại
| Work product | Review | Static analysis |
|---|---|---|
| Source code | Có | Có |
| Biên bản hợp đồng viết tự do | Có | Hạn chế (chỉ chính tả, độ dễ đọc) |
| Model có cú pháp chuẩn | Có | Có |
| Thư viện nhị phân mua ngoài, cấm phân tích | Không phù hợp | Không |

## Mẹo đề thi
Hỏi "đâu **không** soát được bằng static testing": tìm thứ bị ràng buộc pháp lý hoặc không đọc hiểu được.

## Dễ nhầm
Static testing không chỉ dành cho code; test case và test plan cũng review được.

*LO: FL-3.1.1 (K1)*
`,
      focus: ['req', 'code', 'tool'],
      adds: ['req', 'code', 'tool'],
      flows: [
        { label: 'Tool phân tích code', path: ['code', 'tool'], ok: true, note: 'Không cần test case, không chạy code.' },
        { label: 'Thư viện nhị phân bị cấm phân tích', path: ['code', 'tool'], ok: false, note: 'Ví dụ mã thực thi bên thứ ba: ràng buộc pháp lý.' },
      ],
    },
    {
      id: 'static-vs-dynamic',
      title: '2. Giá trị, và so sánh với dynamic testing',
      body: `
## Giá trị của static testing
- Phát hiện defect ở **giai đoạn sớm nhất** (early testing).
- Tìm được defect mà dynamic testing **không tìm được**: unreachable code, design pattern cài đặt sai ý định, defect trong work product không chạy được.
- Đánh giá chất lượng và tạo niềm tin vào work product.
- Stakeholder kiểm được requirement ghi ra có đúng **nhu cầu thật** không.
- Tạo **hiểu biết chung**, cải thiện giao tiếp; nên mời **nhiều loại stakeholder**.
- Review tốn công, nhưng **tổng chi phí dự án thường thấp hơn** vì ít phải sửa muộn.
- Static analysis bắt một số defect code hiệu quả hơn dynamic testing.

## So sánh
| | Static | Dynamic |
|---|---|---|
| Chạy phần mềm | Không | Có |
| Phát hiện | **Defect trực tiếp** | **Failure**, rồi phân tích ra defect |
| Áp dụng cho | Cả work product **không chạy được** | Chỉ work product chạy được |
| Đường code hiếm chạy, khó tới | Dễ soát hơn | Khó |
| Đặc tính đo được | Không phụ thuộc thực thi (maintainability) | Phụ thuộc thực thi (performance efficiency) |

Hai cách **bổ sung** nhau, mục tiêu tương tự; có loại defect chỉ một trong hai bắt được.

## Defect dễ hoặc rẻ hơn khi tìm bằng static testing
| Nhóm | Ví dụ |
|---|---|
| Requirement | Mơ hồ, mâu thuẫn, thiếu, sai, trùng |
| Design | Cấu trúc database kém hiệu quả, module hoá tệ |
| Code | Biến không có giá trị, biến chưa khai báo, code không tới được hoặc trùng lặp, độ phức tạp quá cao |
| Lệch chuẩn | Không theo quy ước đặt tên |
| Interface specification | Sai số lượng, kiểu, thứ tự tham số |
| Security | Buffer overflow |
| Coverage của test basis | Acceptance criterion chưa có test |

## Ví dụ
Hàm có nhánh xử lý nằm sau lệnh return: không test case nào chạy tới được, nhưng tool báo ngay **unreachable code**. Ngược lại, trang tải mất 12 giây khi đông người chỉ lộ ra khi **chạy** tải thật.

## Mẹo đề thi
"Response time, memory, throughput" → dynamic. "Naming convention, maintainability, mâu thuẫn trong tài liệu" → static.

## Dễ nhầm
Static testing **không gây failure**, nên không có "failure do review tìm thấy".

*LO: FL-3.1.2 (K2), FL-3.1.3 (K2)*
`,
      focus: ['code', 'tool', 'run', 'req'],
      adds: ['run'],
      flows: [
        { label: 'Static: thấy defect trực tiếp', path: ['code', 'tool'], ok: true, note: 'Chỉ ra đúng vị trí sai.' },
        { label: 'Dynamic: thấy failure rồi truy ngược', path: ['code', 'run'], ok: true, note: 'Cần phân tích thêm để tìm defect.' },
        { label: 'Chạy tài liệu requirement', path: ['req', 'run'], ok: false, note: 'Work product không thực thi được thì không dynamic test được.' },
      ],
    },
    {
      id: 'feedback-process',
      title: '3. Phản hồi sớm và quy trình review',
      body: `
## Phản hồi sớm và thường xuyên từ stakeholder
- Nêu vấn đề chất lượng sớm.
- Tránh hiểu lầm requirement; thay đổi được hiểu và làm sớm hơn.
- Team hiểu rõ mình đang xây gì, tập trung vào tính năng **giá trị nhất** và tác động tốt nhất tới rủi ro.

Thiếu sự tham gia, sản phẩm có thể lệch tầm nhìn của stakeholder: làm lại tốn kém, trễ hạn, đổ lỗi, thậm chí dự án thất bại.

## Năm activity của review process
Theo khung ISO/IEC 20246. Review càng trang trọng càng làm nhiều task.

| Activity | Việc chính |
|---|---|
| 1. Planning | Định phạm vi: mục đích, work product, đặc tính cần đánh giá, chỗ cần chú ý, **exit criteria**, chuẩn tham chiếu, công sức, thời gian |
| 2. Review initiation | Ai cũng truy cập được work product, hiểu vai trò, có đủ thứ cần |
| 3. Individual review | Từng reviewer tự soát, dùng kỹ thuật (checklist-based, scenario-based), **ghi** anomaly, khuyến nghị, câu hỏi |
| 4. Communication and analysis | Anomaly **chưa chắc là defect**: bàn, quyết định trạng thái, người phụ trách, hành động; đánh giá chất lượng; có thể cần follow-up review |
| 5. Fixing and reporting | Tạo **defect report** cho mỗi defect, chấp nhận work product khi đạt exit criteria, báo cáo kết quả |

Work product lớn thì chạy quy trình **nhiều lần**, mỗi lần một phần.

## Ví dụ: review spec 60 trang
1. Planning: chia 4 đợt, mỗi đợt 15 trang; exit criteria: không còn defect nghiêm trọng mở.
2. Initiation: gửi tài liệu và checklist, phân vai.
3. Individual: mỗi người soát trước, ghi 23 anomaly.
4. Họp: 14 là defect, 6 là câu hỏi đã giải đáp, 3 bị loại.
5. Sửa 14 defect, có defect report, xác nhận đạt exit criteria, báo cáo.

## Mẹo đề thi
- "Định exit criteria" → **planning**.
- "Phát tài liệu, giải thích vai trò" → **initiation**.
- "Quyết định anomaly nào là defect" → **communication and analysis**.

## Dễ nhầm
Individual review diễn ra **trước** buổi họp, không phải trong buổi họp.

*LO: FL-3.2.1 (K1), FL-3.2.2 (K2)*
`,
      focus: ['flow', 'plan', 'init', 'indiv', 'comm', 'fix', 'log', 'stake'],
      adds: ['flow', 'plan', 'init', 'indiv', 'comm', 'fix', 'log', 'stake'],
      flows: [
        { label: 'Đi đủ năm activity', path: ['plan', 'init', 'indiv', 'comm', 'fix'], ok: true, note: 'Work product lớn thì lặp lại.' },
        { label: 'Anomaly được ghi và phân tích', path: ['indiv', 'log', 'comm'], ok: true, note: 'Không phải anomaly nào cũng là defect.' },
        { label: 'Chưa đạt exit criteria', path: ['fix', 'comm'], ok: false, note: 'Cần sửa tiếp hoặc follow-up review.' },
      ],
    },
    {
      id: 'roles-types',
      title: '4. Vai trò và các loại review',
      body: `
## Vai trò chính
| Vai trò | Trách nhiệm |
|---|---|
| Manager | Quyết định **review cái gì**, cấp nguồn lực (người, thời gian) |
| Author | Tạo và **sửa** work product |
| Moderator (facilitator) | Bảo đảm **buổi họp** hiệu quả: hoà giải, giữ giờ, môi trường an toàn để ai cũng nói được |
| Scribe (recorder) | Gom anomaly từ reviewer, ghi quyết định và anomaly mới trong họp |
| Reviewer | Thực hiện review; có thể là người trong dự án, chuyên gia, stakeholder |
| Review leader | Trách nhiệm **chung**: chọn ai tham gia, tổ chức khi nào, ở đâu |

## Loại review, từ nhẹ đến trang trọng
| Loại | Ai dẫn | Đặc điểm | Mục tiêu chính |
|---|---|---|---|
| Informal review | | Không theo quy trình định sẵn, không cần tài liệu đầu ra | Phát hiện anomaly |
| Walkthrough | **Author** | Individual review trước đó là tuỳ chọn | Nhiều mục tiêu: đào tạo reviewer, đồng thuận, ý tưởng mới, đánh giá chất lượng, tìm anomaly |
| Technical review | **Moderator** | Reviewer **đủ chuyên môn kỹ thuật** | Đồng thuận và **quyết định vấn đề kỹ thuật**, tìm anomaly, đánh giá chất lượng |
| Inspection | | Trang trọng nhất, đủ toàn bộ quy trình, **thu thập metric** để cải tiến | **Tìm nhiều anomaly nhất có thể** |

Trong inspection, **author không được làm review leader hoặc scribe**.

Độ trang trọng phụ thuộc SDLC, độ trưởng thành của quy trình, độ quan trọng và phức tạp của work product, yêu cầu pháp lý, nhu cầu audit trail. Một work product có thể review nhiều loại, ví dụ informal trước, trang trọng sau.

## Ví dụ chọn
| Tình huống | Chọn |
|---|---|
| Nhờ đồng nghiệp ngó nhanh pull request | Informal |
| Tác giả dẫn team mới đi qua thiết kế | Walkthrough |
| Chuyên gia chốt chọn kiến trúc lưu trữ | Technical review |
| Phần mềm thiết bị y tế, cần hồ sơ và số liệu | Inspection |

## Mẹo đề thi
- "Author dẫn" → walkthrough. "Metric, formal nhất" → inspection. "Quyết định kỹ thuật" → technical review.

## Dễ nhầm
Manager (cấp nguồn lực) khác review leader (tổ chức cuộc review); moderator (điều phối họp) khác cả hai.

*LO: FL-3.2.3 (K1), FL-3.2.4 (K2)*
`,
      focus: ['manager', 'leader', 'author', 'reviewer', 'moderator', 'scribe'],
      adds: ['manager', 'leader', 'author', 'reviewer', 'moderator', 'scribe'],
      flows: [
        { label: 'Chuẩn bị cuộc review', path: ['manager', 'leader', 'plan'], ok: true, note: 'Manager cấp nguồn lực, review leader tổ chức.' },
        { label: 'Ghi nhận trong họp', path: ['reviewer', 'comm', 'scribe'], ok: true, note: 'Moderator điều phối, scribe ghi lại.' },
        { label: 'Author tự dẫn inspection', path: ['author', 'leader'], ok: false, note: 'Trong inspection, author không được làm review leader hay scribe.' },
      ],
    },
    {
      id: 'success-factors',
      title: '5. Yếu tố làm review thành công',
      body: `
## Các yếu tố
| Yếu tố | Vì sao | Vi phạm trông thế nào |
|---|---|---|
| Mục tiêu rõ, **exit criteria đo được** | Biết khi nào xong | Họp xong không ai biết tài liệu đã đạt chưa |
| **Không** bao giờ lấy review để đánh giá người tham gia | Người ta mới dám nói và nhận lỗi | Đếm defect của author để chấm KPI |
| Chọn đúng loại review | Hợp mục tiêu, work product, người, context | Inspection đầy đủ cho một thay đổi nhỏ |
| Review **từng phần nhỏ** | Reviewer không mất tập trung | Gửi 200 trang cho một buổi họp |
| Phản hồi cho stakeholder và author | Cải thiện sản phẩm và cách làm | Lỗi ghi xong để đó |
| Đủ thời gian chuẩn bị | Individual review có chất lượng | Gửi tài liệu trước họp 10 phút |
| Quản lý **ủng hộ** | Có nguồn lực | Review bị cắt khi trễ tiến độ |
| Đưa review vào **văn hoá** tổ chức | Thúc đẩy học hỏi, cải tiến | Coi review là thủ tục |
| **Đào tạo** người tham gia | Biết làm đúng vai | Scribe không biết phải ghi gì |
| Điều phối buổi họp | Đi đúng trọng tâm | Họp thành buổi cãi nhau về cách sửa |

## Ví dụ: review thất bại và cách sửa
Team gửi spec 80 trang tối hôm trước, họp 3 tiếng, manager ngồi ghi tên người viết sai nhiều.

| Vấn đề | Sửa |
|---|---|
| Khối lượng quá lớn | Chia nhiều đợt nhỏ |
| Không đủ chuẩn bị | Gửi trước vài ngày, dành thời gian trong kế hoạch sprint |
| Đánh giá cá nhân | Bỏ hẳn; thống kê chỉ về work product và quy trình |
| Họp lan man | Có moderator, có exit criteria |

## Mẹo đề thi
- Phương án nào nhắc tới **đánh giá năng lực người tham gia** là yếu tố **sai**.
- "Chia nhỏ", "đủ thời gian", "quản lý ủng hộ", "đào tạo" là đáp án đúng quen thuộc.

## Dễ nhầm
- Manager ủng hộ review không có nghĩa manager dùng kết quả để chấm điểm.
- Review nhiều hơn không tự động tốt hơn: phải **đúng loại** với đúng mục tiêu.

## Tổng kết chương
Static testing tìm defect trực tiếp và sớm; review cho con người, static analysis cho công cụ; mức trang trọng chọn theo context.

*LO: FL-3.2.5 (K1)*
`,
      focus: ['manager', 'leader', 'reviewer', 'moderator', 'author'],
      adds: [],
      flows: [
        { label: 'Phản hồi về tới author và stakeholder', path: ['comm', 'fix', 'author'], ok: true, note: 'Kết quả được dùng để cải tiến.' },
        { label: 'Lấy kết quả để chấm điểm author', path: ['log', 'manager'], ok: false, note: 'Đánh giá người tham gia không bao giờ là mục tiêu.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'ambiguous-story',
      title: 'Story lọt vào sprint khi còn mơ hồ',
      question: 'Story "xuất báo cáo nhanh" không nói định dạng hay thời gian. Bắt lỗi ở đâu rẻ nhất?',
      steps: [
        { label: 'Chỉ test sau khi code', failed: ['flow', 'plan', 'init', 'indiv', 'comm', 'fix'], flows: [{ label: 'Code rồi mới test', path: ['req', 'code', 'run'], ok: true, note: 'Bất đồng về "nhanh" lộ ra khi đã xong.' }], explanation: 'Defect trong requirement đã lan vào code; sửa phải làm lại.' },
        { label: 'Review story trước', failed: [], flows: [{ label: 'Hỏi stakeholder', path: ['stake', 'indiv', 'log'], ok: true, note: 'Ghi câu hỏi về định dạng và thời gian.' }, { label: 'Chốt trong họp', path: ['log', 'comm', 'fix'], ok: true, note: 'Thêm acceptance criteria đo được.' }], explanation: 'Static testing tìm trực tiếp defect trong requirement trước khi có code.' },
      ],
    },
    {
      id: 'tool-vs-run',
      title: 'Tool báo cáo, test vẫn xanh',
      question: 'Toàn bộ test pass nhưng static analysis báo có đoạn code không bao giờ tới được. Ai đúng?',
      steps: [
        { label: 'Chỉ có dynamic testing', failed: ['tool'], flows: [{ label: 'Test chạy xanh', path: ['code', 'run'], ok: true, note: 'Không test nào chạm đoạn chết.' }], explanation: 'Dynamic testing không tìm được unreachable code qua failure.' },
        { label: 'Thêm static analysis', failed: [], flows: [{ label: 'Tool chỉ ra đoạn chết', path: ['code', 'tool'], ok: true, note: 'Thấy defect trực tiếp.' }, { label: 'Đo thời gian đáp ứng', path: ['code', 'run'], ok: true, note: 'Việc này vẫn cần chạy.' }], explanation: 'Cả hai đúng phần mình: hai cách bổ sung cho nhau.' },
      ],
    },
    {
      id: 'broken-meeting',
      title: 'Buổi review thành buổi cãi nhau',
      question: 'Reviewer chỉ trích tác giả, không ai ghi chép, hết giờ mà chưa xong. Thiếu gì?',
      steps: [
        { label: 'Thiếu moderator và scribe', failed: ['moderator', 'scribe'], flows: [{ label: 'Tranh luận lan man', path: ['reviewer', 'author'], ok: false, note: 'Không ai giữ giờ, không môi trường an toàn.' }], explanation: 'Thiếu điều phối và ghi chép nên anomaly bị rơi.' },
        { label: 'Phân vai đầy đủ', failed: [], flows: [{ label: 'Điều phối và ghi lại', path: ['moderator', 'comm', 'scribe'], ok: true, note: 'Bàn về sản phẩm, có quyết định.' }, { label: 'Tác giả sửa', path: ['comm', 'fix', 'author'], ok: true, note: 'Theo dõi qua defect report.' }], explanation: 'Vai trò rõ và đào tạo đúng vai là yếu tố thành công.' },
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
