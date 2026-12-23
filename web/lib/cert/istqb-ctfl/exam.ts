// Đề thi thử ISTQB CTFL v4.0.1: 40 câu tự soạn.
// Phân bổ chương 1..6 = 8, 6, 4, 11, 9, 2; K-level: 8 K1, 24 K2, 8 K3.
import type { Question } from '../types';

export const EXAM: Question[] = [
  // ----- Chương 1: e01-e08 -----
  {
    id: 'e01', // FL-1.1.1 K1
    domain: 1,
    stem: 'Trước ngày go-live, việc nào đội test làm là đang theo đuổi một test objective điển hình?',
    options: [
      'Cam kết với khách hàng rằng bản phát hành không còn lỗi',
      'Tối ưu lại câu truy vấn chậm mà test vừa phát hiện ra',
      'Kiểm xem sản phẩm có tuân thủ quy định về dữ liệu cá nhân',
      'Quyết định thay khách hàng ngày phát hành chính thức',
    ],
    answer: [2],
    why: [
      'Testing không chứng minh được là không còn defect.',
      'Sửa và tối ưu code là việc phát triển, debugging, không phải test objective.',
      'Xác minh tuân thủ yêu cầu pháp lý, quy định là một test objective điển hình.',
      'Testing cung cấp thông tin cho quyết định, không quyết định thay stakeholder.',
    ],
  },
  {
    id: 'e02', // FL-1.4.2 K2
    domain: 1,
    stem: 'Cùng một công ty, dự án phần mềm thiết bị y tế viết testware rất chi tiết, còn dự án trang quảng cáo ngắn hạn thì viết gọn. Điều này minh hoạ gì?',
    options: [
      'Test process được điều chỉnh theo context của từng dự án',
      'Một trong hai dự án đang áp dụng sai test process',
      'Test analysis chỉ cần cho dự án có ràng buộc pháp lý',
      'Độ chi tiết của testware chỉ do tool đang dùng quyết định',
    ],
    answer: [0],
    why: [
      'Business domain, mức độ quan trọng và quy định pháp lý ảnh hưởng tới độ chi tiết testware.',
      'Không có một test process đúng cho mọi nơi.',
      'Test analysis là nhóm hoạt động chung; mức độ làm mới thay đổi theo context.',
      'Tool chỉ là một trong nhiều yếu tố context.',
    ],
  },
  {
    id: 'e03', // FL-1.5.2 K1
    domain: 1,
    stem: 'Một đội áp dụng whole team approach. Điều nào là lợi thế họ có thể trông đợi?',
    options: [
      'Tester không còn phải trao đổi với đại diện business',
      'Kiến thức testing được lan sang các thành viên khác trong đội',
      'Không cần thống nhất test strategy với developer nữa',
      'Đạt mức độc lập kiểm thử cao nhất cho hệ thống safety-critical',
    ],
    answer: [1],
    why: [
      'Tester phối hợp với business để viết acceptance test phù hợp.',
      'Tester làm sát cả đội nên truyền được kiến thức testing.',
      'Tester vẫn cùng developer thống nhất test strategy.',
      'Ngược lại, khi cần độc lập cao thì whole team approach có thể không phù hợp.',
    ],
  },
  {
    id: 'e04', // FL-1.2.3 K2
    domain: 1,
    stem: 'Analyst chưa được đào tạo về nghiệp vụ thuế nên ghi nhầm thuế suất vào đặc tả. Code làm đúng theo đặc tả, và hoá đơn in sai số tiền. Đâu là root cause?',
    options: [
      'Hoá đơn in ra số tiền không đúng khi chạy',
      'Đoạn code tính thuế theo con số trong đặc tả',
      'Thuế suất sai được ghi trong tài liệu đặc tả',
      'Analyst thiếu đào tạo về nghiệp vụ thuế',
    ],
    answer: [3],
    why: [
      'Đây là failure.',
      'Code mang defect kế thừa, không phải nguyên nhân gốc.',
      'Đây là defect trong work product.',
      'Root cause là lý do cơ bản dẫn tới error.',
    ],
  },
  {
    id: 'e05', // FL-1.3.1 K2
    domain: 1,
    stem: 'Sau ba lần release, 2 trong 20 module chiếm phần lớn defect được báo. Theo các nguyên tắc kiểm thử, cách làm nào hợp lý?',
    options: [
      'Thử mọi tổ hợp đầu vào của hai module đó cho tới khi hết lỗi',
      'Ngừng test 18 module còn lại vì chúng đã chứng tỏ là không lỗi',
      'Chia effort test đều cho 20 module để không thiên lệch',
      'Dựa vào risk để dồn thêm effort test cho hai module đó',
    ],
    answer: [3],
    why: [
      'Exhaustive testing không khả thi.',
      'Testing không chứng minh được là không còn defect.',
      'Bỏ qua việc defect thường tụ cụm.',
      'Defects cluster together: cụm defect quan sát được là đầu vào cho risk-based testing.',
    ],
  },
  {
    id: 'e06', // FL-1.4.1 K2
    domain: 1,
    stem: 'Hoạt động nào thuộc test implementation?',
    options: [
      'Phân tích test basis để xác định các test condition',
      'Sắp test procedure thành suite và lập lịch thực thi',
      'Đánh giá lessons learned và lưu trữ testware',
      'So sánh actual result với expected result và ghi log',
    ],
    answer: [1],
    why: [
      'Thuộc test analysis.',
      'Test implementation tạo testware cần để thực thi và xếp lịch.',
      'Thuộc test completion.',
      'Thuộc test execution.',
    ],
  },
  {
    id: 'e07', // FL-1.4.4 K2
    domain: 1,
    stem: 'Chọn HAI lợi ích của việc giữ traceability giữa test basis và testware.',
    options: [
      'Loại bỏ nhu cầu chạy regression test sau mỗi thay đổi',
      'Đánh giá được coverage và residual risk từ kết quả test',
      'Đánh giá được tác động của một thay đổi requirement',
      'Ngăn developer tạo ra defect mới trong code',
      'Bảo đảm mọi test case được tự động hoá',
    ],
    answer: [1, 2],
    why: [
      'Traceability giúp chọn test, không loại bỏ regression test.',
      'Đây là công dụng cốt lõi của traceability.',
      'Traceability giúp xác định phần bị ảnh hưởng.',
      'Traceability không ngăn được lỗi khi viết code.',
      'Tự động hoá không liên quan.',
    ],
  },
  {
    id: 'e08', // FL-1.5.3 K2
    domain: 1,
    stem: 'Đâu là một nhược điểm có thể gặp khi giao việc test cho đội hoàn toàn độc lập?',
    options: [
      'Đội test có cùng cognitive bias với người viết code',
      'Đội test khó thách thức các giả định trong đặc tả',
      'Đội test chỉ tìm được đúng loại lỗi developer đã tìm',
      'Developer có thể lơ là trách nhiệm về chất lượng',
    ],
    answer: [3],
    why: [
      'Độc lập làm giảm việc trùng bias.',
      'Ngược lại, người độc lập dễ thách thức giả định hơn.',
      'Họ thường nhận ra loại lỗi khác.',
      'Đây là nhược điểm được nêu cho independence.',
    ],
  },
  // ----- Chương 2: e09-e14 -----
  {
    id: 'e09', // FL-2.1.1 K2
    domain: 2,
    stem: 'Một dự án chuyển từ waterfall sang phát triển theo increment hai tuần. Ảnh hưởng nào tới testing là hợp lý nhất?',
    options: [
      'Dynamic testing chỉ còn làm một lần ở cuối dự án',
      'Cần regression testing nhiều hơn và phản hồi nhanh hơn',
      'Không còn cần system testing cho từng increment',
      'Tài liệu test phải chi tiết hơn hẳn trước khi code',
    ],
    answer: [1],
    why: [
      'Đó là đặc điểm gần với mô hình tuần tự.',
      'Giao increment thường xuyên đòi hỏi feedback nhanh và regression rộng.',
      'Mọi test level đều có thể diễn ra trong mỗi iteration.',
      'Agile thiên về tài liệu gọn nhẹ.',
    ],
  },
  {
    id: 'e10', // FL-2.1.3 K1
    domain: 2,
    stem: 'Cách tiếp cận nào mô tả hành vi mong muốn bằng ngôn ngữ tự nhiên, thường theo dạng Given/When/Then?',
    options: [
      'Test-Driven Development (TDD)',
      'Feature-Driven Development (FDD)',
      'Domain-Driven Design (DDD)',
      'Behavior-Driven Development (BDD)',
    ],
    answer: [3],
    why: [
      'TDD dẫn việc viết code bằng test case ở mức code.',
      'FDD tổ chức phát triển theo feature.',
      'DDD là cách thiết kế xoay quanh domain, không phải test-first.',
      'BDD dùng ví dụ bằng ngôn ngữ đơn giản mà stakeholder hiểu được.',
    ],
  },
  {
    id: 'e11', // FL-2.1.5 K2
    domain: 2,
    stem: 'Đội muốn phát hiện defect ở giai đoạn sớm hơn trong SDLC (shift left). Thay đổi nào phù hợp?',
    options: [
      'Tăng số tester ở giai đoạn acceptance testing cuối dự án',
      'Chỉ viết test case sau khi mọi component đã tích hợp xong',
      'Hoãn performance test tới khi hệ thống đã lên production',
      'Chạy static analysis trên code trước khi dynamic testing',
    ],
    answer: [3],
    why: [
      'Thêm người ở cuối không làm test sớm hơn.',
      'Test nên được viết trước, không chờ tích hợp.',
      'Đẩy test về sau là ngược lại.',
      'Phát hiện defect sớm hơn trong SDLC.',
    ],
  },
  {
    id: 'e12', // FL-2.2.1 K2
    domain: 2,
    stem: 'Developer kiểm tra module giỏ hàng gọi module tính thuế đúng tham số, cả hai thuộc cùng một ứng dụng. Đây là test level nào?',
    options: [
      'System integration testing',
      'Component integration testing',
      'Component testing',
      'System testing',
    ],
    answer: [1],
    why: [
      'Level này kiểm interface với hệ thống khác và external service.',
      'Kiểm interface và tương tác giữa các component.',
      'Component testing kiểm từng component một cách cô lập.',
      'System testing kiểm hành vi và năng lực của toàn hệ thống.',
    ],
  },
  {
    id: 'e13', // FL-2.2.3 K2
    domain: 2,
    stem: 'Defect "không áp được mã giảm giá" đã được sửa. Việc nào là regression testing?',
    options: [
      'Thêm test mới cho đoạn logic mã giảm giá vừa được sửa',
      'Chạy đúng các bước từng gây lỗi để xác nhận mã đã áp được',
      'Chạy lại các test thanh toán, hoàn tiền để tìm ảnh hưởng phụ',
      'Phân tích log để tìm dòng code đã gây ra lỗi mã giảm giá',
    ],
    answer: [2],
    why: [
      'Test cho phần thay đổi để sửa defect thuộc confirmation testing.',
      'Đây là confirmation testing.',
      'Regression kiểm thay đổi không gây hậu quả xấu ở nơi khác.',
      'Đây là debugging.',
    ],
  },
  {
    id: 'e14', // FL-2.1.2 K1
    domain: 2,
    stem: 'Theo good testing practice áp dụng cho mọi SDLC, test analysis và test design của một test level nên bắt đầu khi nào?',
    options: [
      'Trong giai đoạn phát triển tương ứng với test level đó',
      'Ngay trước khi môi trường test được bàn giao cho đội',
      'Sau khi test level liền trước đã đạt đủ exit criteria',
      'Khi toàn bộ code của hệ thống đã được viết xong',
    ],
    answer: [0],
    why: [
      'Nhờ vậy testing bám được nguyên tắc early testing.',
      'Không gắn với giai đoạn phát triển tương ứng.',
      'Đó là điều kiện thực thi trong sequential model, không phải lúc bắt đầu phân tích và thiết kế.',
      'Quá muộn, trái nguyên tắc early testing.',
    ],
  },
  // ----- Chương 3: e15-e18 -----
  {
    id: 'e15', // FL-3.1.2 K2
    domain: 3,
    stem: 'Lợi ích nào là của static testing mà dynamic testing khó mang lại?',
    options: [
      'Xác nhận hệ thống chạy đúng trên thiết bị thật của người dùng cuối',
      'Đo thời gian phản hồi của hệ thống dưới tải cao',
      'Gây ra failure để quan sát hành vi lúc đang chạy',
      'Phát hiện điểm mâu thuẫn trong đặc tả trước khi viết code',
    ],
    answer: [3],
    why: [
      'Cần thực thi phần mềm.',
      'Cần thực thi phần mềm.',
      'Đây là đặc trưng của dynamic testing.',
      'Static testing kiểm được work product không chạy được, ngay từ đầu.',
    ],
  },
  {
    id: 'e16', // FL-3.2.2 K2
    domain: 3,
    stem: 'Trong review process, activity nào tạo defect report cho từng defect và chấp nhận work product khi đạt exit criteria?',
    options: [
      'Fixing and reporting',
      'Communication and analysis',
      'Review initiation',
      'Planning',
    ],
    answer: [0],
    why: [
      'Tạo defect report, theo dõi việc sửa, chấp nhận work product và báo cáo kết quả.',
      'Ở đây anomaly được phân tích và quyết định trạng thái, hành động.',
      'Initiation bảo đảm mọi người và mọi thứ sẵn sàng.',
      'Planning định phạm vi và đặt ra exit criteria.',
    ],
  },
  {
    id: 'e17', // FL-3.2.3 K1
    domain: 3,
    stem: 'Trong một review, ai quyết định cái gì được review và cấp nhân lực, thời gian?',
    options: [
      'Manager',
      'Moderator',
      'Scribe',
      'Review leader',
    ],
    answer: [0],
    why: [
      'Manager quyết định đối tượng review và cấp nguồn lực.',
      'Moderator điều hành cuộc họp.',
      'Scribe ghi lại anomaly và quyết định.',
      'Review leader chịu trách nhiệm tổ chức: ai tham gia, khi nào, ở đâu.',
    ],
  },
  {
    id: 'e18', // FL-3.2.5 K1
    domain: 3,
    stem: 'Trường hợp nào thể hiện đúng một success factor của review?',
    options: [
      'Người tham gia được đào tạo để biết cách làm đúng vai của mình',
      'Bỏ exit criteria để buổi họp review được linh hoạt hơn',
      'Manager dùng số anomaly để xếp hạng các author cuối quý',
      'Reviewer chỉ nhận tài liệu đúng lúc buổi họp review bắt đầu',
    ],
    answer: [0],
    why: [
      'Đào tạo đầy đủ cho người tham gia là một success factor.',
      'Cần mục tiêu rõ và exit criteria đo được.',
      'Đánh giá người tham gia không bao giờ là mục tiêu của review.',
      'Người tham gia cần đủ thời gian chuẩn bị.',
    ],
  },
  // ----- Chương 4: e19-e29 -----
  {
    id: 'e19', // FL-4.1.1 K2
    domain: 4,
    stem: 'Phát biểu nào đúng về black-box test technique?',
    options: [
      'Chỉ thiết kế được test case sau khi toàn bộ code đã được viết xong',
      'Test case được suy ra từ cấu trúc bên trong của code',
      'Test case vẫn dùng được khi đổi cài đặt mà giữ nguyên hành vi',
      'Test case chủ yếu dựa vào trực giác của từng tester',
    ],
    answer: [2],
    why: [
      'Có thể thiết kế ngay từ đặc tả.',
      'Đó là white-box.',
      'Black-box dựa trên hành vi đặc tả, không phụ thuộc cách cài đặt.',
      'Đó là experience-based.',
    ],
  },
  {
    id: 'e20', // FL-4.2.1 K3
    domain: 4,
    stem: 'Phí gửi hàng theo cân nặng (kg, số nguyên): 1-5 phí thấp, 6-20 phí vừa, 21-30 phí cao, còn lại (0 trở xuống, trên 30) bị từ chối. Hai vùng từ chối xử lý riêng. Test với 3, 12, 15, 40 đạt bao nhiêu equivalence partition coverage?',
    options: [
      '80%',
      '40%',
      '75%',
      '60%',
    ],
    answer: [3],
    why: [
      'Sai vì tính 12 và 15 là hai partition khác nhau.',
      'Sai vì chỉ tính hai partition.',
      'Sai vì chỉ đếm bốn partition, bỏ sót một vùng từ chối.',
      'Có 5 partition; phủ 1-5 (3), 6-20 (12, 15), trên 30 (40): 3/5 = 60%.',
    ],
  },
  {
    id: 'e21', // FL-4.2.2 K3
    domain: 4,
    stem: 'Ô "số lượng vé" nhận số nguyên từ 2 đến 8. Theo 3-value BVA, tập coverage item đầy đủ là gì?',
    options: [
      '1, 2, 8, 9',
      '0, 1, 2, 8, 9, 10',
      '1, 2, 3, 7, 8, 9',
      '0, 1, 2, 3, 7, 8, 9, 10',
    ],
    answer: [3],
    why: [
      'Đây là tập của 2-value BVA.',
      'Không có 3 và 7, bỏ sót hàng xóm bên trong của biên.',
      'Chỉ xét boundary 2 và 8, bỏ sót boundary 1 và 9 của hai partition ngoài miền.',
      'Ba partition (≤1, 2-8, ≥9) cho boundary value 1, 2, 8, 9; lấy mỗi giá trị cùng hai hàng xóm rồi bỏ trùng.',
    ],
  },
  {
    id: 'e22', // FL-4.2.3 K3
    domain: 4,
    stem: 'Rule giảm giá: thành viên VÀ đơn từ 500k → giảm 15%; thành viên nhưng đơn dưới 500k → giảm 5%; không phải thành viên và đơn từ 500k → giảm 5%; còn lại không giảm. Đã test: (thành viên, 700k) và (khách thường, 100k). Cần thêm ít nhất bao nhiêu test để đạt 100% decision table coverage?',
    options: [
      '3',
      '2',
      '4',
      '1',
    ],
    answer: [1],
    why: [
      'Ba test sẽ lặp lại một cột đã phủ.',
      'Có 4 cột (2 điều kiện); đã phủ TT và FF, còn TF và FT.',
      'Bốn là tổng số cột, không phải số cần thêm.',
      'Một test chỉ phủ thêm được một cột.',
    ],
  },
  {
    id: 'e23', // FL-4.2.4 K3
    domain: 4,
    stem: 'State transition của một đơn: Mới --thanh toán--> Đã trả; Mới --huỷ--> Đã huỷ; Đã trả --giao--> Đang giao; Đã trả --huỷ--> Đã huỷ; Đang giao --nhận--> Hoàn tất. Mỗi test bắt đầu từ Mới. Cần ít nhất bao nhiêu test case để đạt 100% valid transitions coverage?',
    options: [
      '5',
      '3',
      '4',
      '2',
    ],
    answer: [1],
    why: [
      'Năm là số transition; một test phủ được nhiều transition.',
      'T1: thanh toán, giao, nhận. T2: huỷ từ Mới. T3: thanh toán, huỷ.',
      'Test thứ tư không cần thiết.',
      'Có ba transition dẫn vào state kết thúc (hai lần huỷ và nhận), mỗi test chỉ đi qua được một.',
    ],
  },
  {
    id: 'e24', // FL-4.3.2 K2
    domain: 4,
    stem: 'Phát biểu nào đúng về quan hệ giữa statement coverage và branch coverage?',
    options: [
      '100% branch coverage chứng minh đoạn code không còn defect',
      '100% branch coverage kéo theo 100% statement coverage',
      '100% statement coverage luôn kéo theo 100% branch coverage',
      'Hai loại coverage luôn cho cùng một tỉ lệ trên mọi đoạn code',
    ],
    answer: [1],
    why: [
      'Vẫn có defect phụ thuộc dữ liệu hoặc đường đi.',
      'Branch coverage bao hàm (subsume) statement coverage.',
      'Sai, ví dụ if không có else.',
      'Tỉ lệ thường khác nhau.',
    ],
  },
  {
    id: 'e25', // FL-4.3.3 K2
    domain: 4,
    stem: 'Đâu là điểm yếu của white-box testing?',
    options: [
      'Không thể đo được mức độ code đã được thực thi qua test',
      'Không dùng được khi đặc tả mơ hồ hoặc đã lỗi thời',
      'Khó phát hiện requirement bị bỏ sót, chưa hề được cài đặt',
      'Chỉ áp dụng được khi code đã chạy được hoàn chỉnh',
    ],
    answer: [2],
    why: [
      'Đo coverage chính là thế mạnh.',
      'White-box vẫn hữu ích khi đặc tả yếu.',
      'Code không tồn tại thì không có gì để phủ (defect of omission).',
      'Có thể dùng trong static testing như dry run, pseudocode.',
    ],
  },
  {
    id: 'e26', // FL-4.4.2 K2
    domain: 4,
    stem: 'Tình huống nào phù hợp nhất với exploratory testing?',
    options: [
      'Đặc tả sơ sài và chỉ còn hai ngày để test',
      'Cần liệt kê mọi tổ hợp của một rule nghiệp vụ',
      'Quy định yêu cầu chứng minh 100% branch coverage',
      'Cần chạy lại y hệt 500 test sau mỗi lần build',
    ],
    answer: [0],
    why: [
      'Hữu ích khi thiếu đặc tả hoặc áp lực thời gian.',
      'Phù hợp với decision table testing.',
      'Cần white-box technique và coverage tool.',
      'Đây là việc của automated regression.',
    ],
  },
  {
    id: 'e27', // FL-4.4.3 K2
    domain: 4,
    stem: 'Chọn HAI thực hành đúng với checklist-based testing.',
    options: [
      'Viết mỗi mục sao cho kiểm được riêng và trực tiếp',
      'Gộp càng nhiều mục chung chung càng tốt để phủ rộng',
      'Đưa vào checklist cả những kiểm tra tool tự làm được',
      'Giữ checklist cố định để so sánh được qua nhiều năm',
      'Cập nhật checklist dựa trên phân tích defect',
    ],
    answer: [0, 4],
    why: [
      'Mỗi mục cần kiểm được độc lập.',
      'Mục quá chung chung không nên có.',
      'Thứ kiểm tự động được thì không nên đưa vào.',
      'Mục cũ mất dần hiệu quả nên phải cập nhật.',
      'Checklist nên được cập nhật theo phân tích defect.',
    ],
  },
  {
    id: 'e28', // FL-4.5.2 K2
    domain: 4,
    stem: 'Acceptance criteria viết là: "• Mật khẩu từ 10 ký tự • Có ít nhất một chữ số • Khoá tài khoản sau 5 lần sai". Đây là định dạng nào?',
    options: [
      'Scenario-oriented',
      'Định dạng Card trong 3 C',
      'Định dạng "As a..., I want..."',
      'Rule-oriented',
    ],
    answer: [3],
    why: [
      'Scenario-oriented thường dùng Given/When/Then.',
      'Card là phương tiện ghi user story.',
      'Đó là mẫu viết user story.',
      'Danh sách quy tắc dạng gạch đầu dòng là rule-oriented.',
    ],
  },
  {
    id: 'e29', // FL-4.5.3 K3
    domain: 4,
    stem: 'Story: chủ thẻ rút tiền tại ATM. Criteria: số tiền là bội của 50k; không vượt số dư; tối đa 5 triệu mỗi lần. Áp dụng ATDD, test case đầu tiên nên viết là gì?',
    options: [
      '1.000 người cùng rút tiền một lúc, mỗi giao dịch xong trong dưới 3 giây',
      'Số dư 2 triệu, rút 3 triệu, máy từ chối',
      'Số dư 8 triệu, rút 500k, nhận tiền và số dư còn 7,5 triệu',
      'Số dư 8 triệu, rút 70k, máy báo số tiền không hợp lệ',
    ],
    answer: [2],
    why: [
      'Non-functional thường xét sau cùng.',
      'Đây là negative test, viết sau positive.',
      'Bắt đầu bằng positive test theo luồng bình thường.',
      'Đây là negative test, viết sau positive.',
    ],
  },
  // ----- Chương 5: e30-e38 -----
  {
    id: 'e30', // FL-5.1.3 K2
    domain: 5,
    stem: 'Trong một đội Scrum, "Definition of Ready" tương ứng với khái niệm nào?',
    options: [
      'Exit criteria của một iteration',
      'Acceptance criteria của một story',
      'Entry criteria cho một user story',
      'Test objective của một release',
    ],
    answer: [2],
    why: [
      'Exit criteria trong Agile là Definition of Done.',
      'Acceptance criteria riêng cho từng story, mô tả điều được chấp nhận.',
      'Đó là điều kiện story phải đạt để bắt đầu phát triển hoặc test.',
      'Test objective là mục đích test, không phải điều kiện bắt đầu.',
    ],
  },
  {
    id: 'e31', // FL-5.1.4 K3
    domain: 5,
    stem: 'Đội dùng extrapolation: effort test của một sprint bằng trung bình ba sprint gần nhất. Sprint 1-4 lần lượt là 40, 52, 46, 58 giờ. Effort dự kiến cho sprint 6, nếu sprint 5 đúng như dự báo?',
    options: [
      '55 giờ',
      '52 giờ',
      '49 giờ',
      '58 giờ',
    ],
    answer: [1],
    why: [
      'Không theo cửa sổ ba sprint.',
      'Sprint 5 = (52 + 46 + 58)/3 = 52; sprint 6 = (46 + 58 + 52)/3 = 52.',
      'Đây là trung bình của cả bốn sprint đầu (196/4).',
      'Đây chỉ là giá trị sprint gần nhất đã đo.',
    ],
  },
  {
    id: 'e32', // FL-5.1.5 K3
    domain: 5,
    stem: 'Priority (1 cao nhất) và dependency: TC1 (3, không), TC2 (1, cần TC4), TC3 (2, không), TC4 (4, cần TC1), TC5 (5, không). Thứ tự chạy đúng nhất?',
    options: [
      'TC1, TC4, TC2, TC3, TC5',
      'TC1, TC3, TC4, TC5, TC2',
      'TC2, TC3, TC1, TC4, TC5',
      'TC3, TC1, TC4, TC2, TC5',
    ],
    answer: [0],
    why: [
      'Kéo chuỗi TC1, TC4 lên để chạy TC2 sớm nhất, rồi TC3, TC5.',
      'TC2 bị đẩy xuống cuối dù quan trọng nhất.',
      'TC2 chạy trước TC4, vi phạm dependency.',
      'Hợp lệ nhưng đẩy TC2 (cao nhất) xuống sau TC3 không cần thiết.',
    ],
  },
  {
    id: 'e33', // FL-5.2.2 K2
    domain: 5,
    stem: 'Rủi ro nào sau đây là product risk?',
    options: [
      'Tool quản lý test được đội đang dùng hỗ trợ rất kém',
      'Nhà cung cấp môi trường test có nguy cơ phá sản',
      'Phép tính lãi trả góp có thể cho kết quả sai',
      'Hai tester chủ chốt có thể nghỉ giữa dự án',
    ],
    answer: [2],
    why: [
      'Đây là project risk (technical).',
      'Đây là project risk (supplier).',
      'Liên quan đặc tính chất lượng của sản phẩm: functional correctness.',
      'Đây là project risk (people).',
    ],
  },
  {
    id: 'e34', // FL-5.2.1 K1
    domain: 5,
    stem: 'Risk level được xác định từ hai yếu tố nào?',
    options: [
      'Chi phí test và thời gian còn lại',
      'Severity và priority của defect',
      'Risk likelihood và risk impact',
      'Số test case và tỉ lệ test fail',
    ],
    answer: [2],
    why: [
      'Đây là ràng buộc dự án.',
      'Đây là thuộc tính trong defect report.',
      'Đây là hai thuộc tính của risk.',
      'Đây là metric tiến độ.',
    ],
  },
  {
    id: 'e35', // FL-5.2.4 K2
    domain: 5,
    stem: 'Đã xác định product risk "kẻ tấn công xem được đơn hàng của người khác". Biện pháp testing nào đáp ứng trực tiếp nhất?',
    options: [
      'Giao tester giỏi bảo mật làm security testing và review code phân quyền',
      'Tăng số tester chạy functional test trang chủ',
      'Ghi risk vào risk register rồi theo dõi, chờ tới khi có người dùng báo lỗi',
      'Đo thời gian tải trang danh sách đơn hàng khi đông người',
    ],
    answer: [0],
    why: [
      'Đúng người, đúng test type và có review.',
      'Không nhắm vào đặc tính bị ảnh hưởng.',
      'Không phải mitigation.',
      'Đó là performance, không phải security.',
    ],
  },
  {
    id: 'e36', // FL-5.3.2 K2
    domain: 5,
    stem: 'Nội dung nào đặc trưng cho test completion report hơn là test progress report?',
    options: [
      'Risk mới xuất hiện trong kỳ báo cáo',
      'Lessons learned liên quan tới việc test',
      'Việc test dự định làm trong kỳ kế tiếp',
      'Tiến độ test trong tuần này so với lịch',
    ],
    answer: [1],
    why: [
      'Risk mới hoặc thay đổi trong kỳ thuộc progress report.',
      'Completion report tổng kết và rút bài học cho lần sau.',
      'Đây là nội dung của progress report.',
      'Progress report theo dõi tiến độ từng kỳ.',
    ],
  },
  {
    id: 'e37', // FL-5.4.1 K2
    domain: 5,
    stem: 'Một test pass tuần trước nay fail, không ai rõ môi trường đã đổi gì. Thực hành nào giúp nhất?',
    options: [
      'Chạy lại test nhiều lần liên tiếp cho tới khi nó pass rồi ghi nhận kết quả',
      'Thêm test case mới cho chức năng đang fail',
      'Quản lý cấu hình môi trường theo baseline có version',
      'Đánh dấu defect là rejected vì từng pass',
    ],
    answer: [2],
    why: [
      'Che giấu vấn đề.',
      'Không cho biết điều gì đã thay đổi.',
      'CM ghi thay đổi giữa các baseline và cho phép quay lại để tái lập.',
      'Kết luận không có cơ sở.',
    ],
  },
  {
    id: 'e38', // FL-5.5.1 K3
    domain: 5,
    stem: 'Tester thấy nút "Lưu" trên app hồ sơ đôi khi không phản hồi. Phần mô tả nào giúp developer tái hiện tốt nhất?',
    options: [
      'Build 3.4, iOS 18; sửa ảnh đại diện, tắt mạng, bấm Lưu; không có thông báo, mong đợi báo lỗi mạng; kèm log',
      'Nút Lưu thỉnh thoảng bị hỏng, rất khó chịu cho người dùng, cần sửa gấp trước release',
      'Lỗi do hàm lưu hồ sơ viết sai, đề nghị developer phụ trách kiểm tra lại toàn bộ',
      'Đã test nhiều lần trên điện thoại cá nhân, có lần được có lần không, severity cao',
    ],
    answer: [0],
    why: [
      'Có version, environment, bước tái hiện, actual, expected và log.',
      'Chỉ nêu cảm nhận, không tái hiện được.',
      'Đoán nguyên nhân, không mô tả failure.',
      'Thiếu version, bước và expected result.',
    ],
  },
  // ----- Chương 6: e39-e40 -----
  {
    id: 'e39', // FL-6.1.1 K2
    domain: 6,
    stem: 'Đội muốn biết phần code nào chưa được bộ automated test chạm tới. Loại tool nào phù hợp nhất?',
    options: [
      'Test execution và coverage tool',
      'Test design và test implementation tool',
      'Collaboration tool',
      'Test management tool',
    ],
    answer: [0],
    why: [
      'Chạy test tự động và đo coverage.',
      'Hỗ trợ sinh test case và test data.',
      'Hỗ trợ giao tiếp.',
      'Quản lý requirement, test, defect; không đo code được thực thi.',
    ],
  },
  {
    id: 'e40', // FL-6.2.1 K1
    domain: 6,
    stem: 'Tình huống nào cho thấy một rủi ro của test automation đã xảy ra?',
    options: [
      'Dashboard tự tổng hợp tỷ lệ pass sau mỗi lần build',
      'Đội release chỉ vì tool báo xanh, không ai xem xét gì thêm',
      'Regression chạy xong sau 30 phút thay vì hai ngày như trước',
      'Test data được sinh một cách có hệ thống cho mỗi lần chạy',
    ],
    answer: [1],
    why: [
      'Dễ lấy thông tin cho report là lợi ích.',
      'Phụ thuộc quá mức vào tool, bỏ qua critical thinking.',
      'Giảm thời gian thực thi là lợi ích.',
      'Nhất quán và lặp lại được là lợi ích.',
    ],
  },
];
