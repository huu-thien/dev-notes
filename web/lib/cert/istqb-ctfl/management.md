=== test-plan | 1. Test plan: mục đích và nội dung
Test plan mô tả **mục tiêu, nguồn lực và quy trình** của một dự án test. Giá trị lớn nhất của việc viết nó là buộc phải nghĩ trước về rủi ro, lịch, người, công cụ, chi phí.

## Để làm gì

- Ghi lại phương tiện và lịch để đạt test objective.
- Giúp bảo đảm các activity đáp ứng tiêu chí đã đặt ra.
- Làm công cụ giao tiếp với đội và stakeholder.
- Cho thấy việc test tuân theo test policy và test strategy của tổ chức, hoặc giải thích vì sao lệch.

## Nội dung điển hình (ISO/IEC/IEEE 29119-3)

| Mục | Gồm |
|---|---|
| Context of testing | Scope, objective, ràng buộc, test basis |
| Assumption và constraint | Điều đang giả định, điều bị giới hạn |
| Stakeholder | Vai trò, trách nhiệm, liên quan thế nào, cần tuyển hay đào tạo |
| Communication | Hình thức, tần suất, mẫu tài liệu |
| Risk register | Product risk và project risk |
| Test approach | Test level, type, technique, deliverable, entry và exit criteria, mức độc lập, metric, yêu cầu test data và môi trường, chỗ lệch so với policy |
| Budget và schedule | |

## Ba tài liệu hay bị lẫn

| Tài liệu | Phạm vi | Trả lời |
|---|---|---|
| Test policy | Tổ chức | Vì sao công ty test |
| Test strategy | Tổ chức hoặc chương trình | Test theo cách chung nào |
| Test plan | Dự án, level, release | Lần này ai làm gì, khi nào |


=== release-iteration | 2. Tester trong release planning và iteration planning
SDLC lặp thường có hai cấp kế hoạch.

| | Release planning | Iteration planning |
|---|---|---|
| Nhìn tới | Ngày ra mắt sản phẩm | Hết một iteration |
| Làm việc với | Product backlog; tách story lớn thành story nhỏ | Iteration backlog |
| Tester làm gì | Viết user story và AC **kiểm thử được**; tham gia phân tích rủi ro dự án và chất lượng; ước lượng effort test theo story; chọn test approach và lập kế hoạch test cho release | Phân tích rủi ro **chi tiết** từng story; xác định story có testable không; **chia story thành task**, nhất là task test; ước lượng mọi task test; làm rõ phần functional và non-functional |

## Ví dụ

Release planning: tính năng "hoàn tiền" rủi ro cao vì động tới tiền, cần thêm một đợt test bảo mật trước release. Iteration planning: story "hủy đơn" được tách thành task dựng dữ liệu đơn đã thanh toán (3h), viết test API (4h), explore màn hình (2h); phát hiện AC chưa nói hoàn về ví hay về thẻ nên chưa testable.

## Dễ nhầm

"Chia story thành task" và "ước lượng task test" là **iteration** planning. "Test approach cho cả release", "tách epic" là **release** planning.


=== entry-exit | 3. Entry criteria và exit criteria
| | Entry criteria | Exit criteria |
|---|---|---|
| Định nghĩa | Điều kiện để **bắt đầu** một activity | Điều kiện để tuyên bố **đã xong** |
| Câu hỏi | Bắt đầu test level được chưa? | Dừng được chưa? Release được chưa? |

Bỏ qua entry criteria thì việc làm sẽ khó hơn, tốn hơn, rủi ro hơn: test trên môi trường chưa ổn thì một nửa bug là bug môi trường.

## Ví dụ

| Entry (đủ sẵn sàng) | Exit (đủ kỹ) |
|---|---|
| Có người, công cụ, môi trường, test data, ngân sách, thời gian | Đạt mức coverage, số defect còn mở, defect density, số test fail trong ngưỡng |
| Có testware: test basis, requirement testable, story, test case | Test theo kế hoạch đã chạy, static testing đã làm, mọi defect đã báo, regression đã tự động hóa |
| Test object đạt mức chất lượng ban đầu (**smoke test** pass) | |

Exit criteria gồm hai kiểu: **đo độ kỹ** (coverage, defect density) và **tiêu chí hoàn thành** (đúng/sai).

## Hết giờ, hết tiền

Hết thời gian hoặc ngân sách cũng là exit criteria chấp nhận được: kể cả khi tiêu chí khác chưa đạt, có thể dừng test **nếu stakeholder đã xem và chấp nhận rủi ro** đưa vào chạy.

## Tên trong Agile

- Exit criteria → **Definition of Done**: tiêu chí khách quan để một hạng mục phát hành được.
- Entry criteria của story → **Definition of Ready**.


=== estimation | 4. Ước lượng test effort
Đoán lượng công cần để đạt mục tiêu test. Nên nói rõ với stakeholder rằng đó là ước lượng dựa trên giả định và có sai số. Việc nhỏ ước lượng chính xác hơn việc lớn, nên hãy chia nhỏ.

| Kỹ thuật | Loại | Cách làm |
|---|---|---|
| **Estimation based on ratios** | Metrics-based | Lấy tỉ lệ từ dự án cũ tương tự |
| **Extrapolation** | Metrics-based | Đo sớm trên chính dự án này rồi ngoại suy |
| **Wideband Delphi** | Expert-based | Chuyên gia ước lượng độc lập, bàn chỗ lệch, ước lại tới khi đồng thuận. **Planning Poker** là một biến thể |
| **Three-point** | Expert-based | Ba con số: lạc quan a, khả dĩ nhất m, bi quan b |

## Ratios

Dự án cũ có tỉ lệ dev : test = 3 : 2. Dự án mới dev ước 600 người-ngày → test = 600 × 2/3 = **400**.

## Extrapolation

Ba sprint gần nhất test tốn 30, 34, 32 người-ngày → sprint tới ≈ trung bình **32**. Hợp với SDLC lặp.

## Three-point

`E = (a + 4m + b) / 6`, `SD = (b − a) / 6`

a = 6, m = 9, b = 18 → E = (6 + 36 + 18)/6 = **10**, SD = 2. Kết quả: **10 ± 2** người-giờ, tức 8 đến 12.

## Wideband Delphi

Mỗi người ước lượng **riêng** (tránh bị người nói to dẫn dắt) → gom kết quả → nếu lệch quá ngưỡng thì người cao nhất và thấp nhất giải thích → ước lại → lặp.


=== prioritization | 5. Ưu tiên test case
Test case và procedure gom thành test suite, rồi xếp vào **test execution schedule** quy định thứ tự chạy. Thứ tự quan trọng vì thời gian thường không đủ.

| Chiến lược | Chạy trước cái gì |
|---|---|
| **Risk-based** | Test phủ rủi ro quan trọng nhất |
| **Coverage-based** | Test đạt coverage cao nhất. Biến thể *additional coverage*: test sau được chọn theo lượng coverage **mới** nó thêm vào |
| **Requirement-based** | Test truy về requirement ưu tiên cao nhất |

## Ví dụ additional coverage

TC1 phủ {A, B, C, D}; TC2 phủ {A, B, C}; TC3 phủ {E, F}.

Chạy TC1 trước (4). Sau đó TC3 thêm 2 cái mới, TC2 thêm 0 → thứ tự **TC1, TC3, TC2**.

## Hai ràng buộc thắng priority

1. **Dependency**: test hủy đơn cần đơn đã tạo. Nếu TC "tạo đơn" ưu tiên thấp mà TC "hủy đơn" ưu tiên cao, vẫn phải chạy tạo trước.
2. **Nguồn lực**: môi trường, công cụ, người chỉ có trong một khung giờ.

## Cách giải câu K3

Xếp theo priority → duyệt từ trên xuống → nếu test được chọn phụ thuộc một test chưa chạy thì chèn test đó (và các phụ thuộc của nó) lên trước.


=== pyramid-quadrants | 6. Test pyramid và testing quadrants
## Test pyramid

Mô hình cho thấy test có **độ mịn** khác nhau, giúp chia công sức và automation.

```text
        ╱ UI / end-to-end ╲     ít, chậm, mỗi test phủ rộng
      ╱  service / integration ╲
    ╱     unit / component      ╲   nhiều, nhanh, cô lập, mỗi test phủ hẹp
```

Lên cao thì độ mịn, độ cô lập và tốc độ đều giảm. Số tầng và tên tầng có thể khác nhau: bản gốc (Cohn 2009) là unit, service, UI.

## Testing quadrants (Brian Marick)

Hai trục: test **hướng nghiệp vụ** hay **hướng công nghệ**; **hỗ trợ đội** (dẫn đường phát triển) hay **phê bình sản phẩm** (đo so với mong đợi).

| | Hỗ trợ đội | Phê bình sản phẩm |
|---|---|---|
| **Hướng nghiệp vụ** | **Q2**: functional test, ví dụ, user story test, prototype UX, API test, simulation. Thủ công hoặc tự động | **Q3**: exploratory, usability, UAT. Thường thủ công |
| **Hướng công nghệ** | **Q1**: component và component integration test. Tự động, chạy trong CI | **Q4**: smoke test, non-functional (trừ usability). Thường tự động |

Số Q **không phải thứ tự làm**. Mô hình để không bỏ sót loại test và để giải thích cho stakeholder.

## Mẹo nhớ

Q1 code, Q2 yêu cầu chạy đúng, Q3 con người cảm nhận, Q4 chịu tải và an toàn. Usability nằm ở Q3 dù là non-functional.


=== risk-basics | 7. Risk level, project risk và product risk
**Risk** là sự kiện, mối đe dọa hoặc tình huống **có thể** xảy ra và gây hậu quả xấu. Hai thuộc tính:

- **Likelihood**: xác suất xảy ra (lớn hơn 0 và nhỏ hơn 1; đã chắc chắn xảy ra thì gọi là vấn đề, không còn là rủi ro).
- **Impact**: hậu quả nếu xảy ra.

`Risk level = likelihood × impact` khi đo định lượng; định tính thì tra ma trận cao/trung bình/thấp.

## Hai loại

| | Project risk | Product risk (quality risk) |
|---|---|---|
| Liên quan | Quản lý và kiểm soát **dự án** | **Đặc tính chất lượng** sản phẩm |
| Hậu quả | Trễ lịch, vượt ngân sách, thu hẹp phạm vi | Người dùng bất mãn, mất doanh thu và uy tín, hại bên thứ ba, chi phí bảo trì cao, quá tải helpdesk, phạt, nặng nhất là thương vong |
| Ví dụ | Tổ chức: giao trễ, thiếu người. Con người: thiếu kỹ năng, xung đột. Kỹ thuật: scope creep, công cụ kém. Nhà cung cấp: bên thứ ba phá sản | Thiếu hoặc sai chức năng, tính sai, lỗi runtime, kiến trúc kém, thuật toán chậm, phản hồi lâu, UX tệ, lỗ hổng bảo mật |
| Ai xử lý | PM, test manager: giảm thiểu | Tester tham gia phân tích và kiểm soát |

Chất lượng SRS, code, test document kém thì gây rủi ro cho cả hai phía.

## Khi làm đề

"Developer chính nghỉ việc" → project. "Phép tính lãi có thể sai" → product. Hỏi: hậu quả rơi vào **kế hoạch** hay vào **người dùng sản phẩm**?


=== risk-analysis-control | 8. Product risk analysis và risk control
Quản lý rủi ro (ISO 31000) gồm hai nhóm việc:

```mermaid
flowchart LR
  subgraph RA["Risk analysis"]
    direction LR
    I["identification"] --> A["assessment"]
  end
  subgraph RC["Risk control"]
    direction LR
    M["mitigation"] --> O["monitoring"]
  end
  A --> M
  O -->|rủi ro mới| I
```

Test approach chọn, ưu tiên và quản lý activity dựa trên phân tích và kiểm soát rủi ro gọi là **risk-based testing**.

## Analysis

- **Identification**: liệt kê rủi ro bằng brainstorming, workshop, phỏng vấn, sơ đồ nhân quả.
- **Assessment**: phân loại, xác định likelihood, impact, level; ưu tiên; đề xuất cách xử lý.

Nên làm **càng sớm càng tốt**. Kết quả quyết định: phạm vi test, level, type, technique, coverage cần đạt, effort, thứ tự ưu tiên, và cả việc nào **ngoài testing** có thể giảm rủi ro.

## Control

- **Mitigation**: thực hiện hành động giảm mức rủi ro.
- **Monitoring**: kiểm hành động có hiệu quả không, thu thêm thông tin, phát hiện rủi ro mới.

Cách ứng phó: giảm thiểu bằng test, **chấp nhận**, **chuyển giao** (mua bảo hiểm, thuê ngoài), hoặc có **kế hoạch dự phòng**.

## Giảm product risk bằng testing

- Chọn tester có kỹ năng hợp loại rủi ro.
- Áp dụng mức độc lập phù hợp.
- Review và static analysis.
- Chọn test technique và mức coverage phù hợp.
- Chọn test type đúng đặc tính bị đe dọa.
- Dynamic testing, gồm regression.

## Ví dụ

| Rủi ro | Level | Hành động |
|---|---|---|
| Trừ tiền hai lần | Cao × nghiêm trọng | Decision table, test đồng thời, người làm thanh toán review code |
| Sai chính tả trang giới thiệu | Cao × nhỏ | Checklist nhanh |
| Sập khi mở bán vé Tết | Trung bình × nghiêm trọng | Load test sớm từ mức component |


=== monitoring-metrics | 9. Monitoring, control, completion và test metric
| Activity | Làm gì |
|---|---|
| **Test monitoring** | Thu thập thông tin, đánh giá tiến độ, đo xem exit criteria đạt chưa |
| **Test control** | Dựa vào monitoring, đưa ra **control directive** để test hiệu quả hơn |
| **Test completion** | Thu dữ liệu từ activity đã xong để gom kinh nghiệm, testware, thông tin |

Ví dụ control directive: sắp lại ưu tiên test khi một rủi ro thành sự thật; đánh giá lại entry/exit criteria; điều chỉnh lịch khi môi trường giao trễ; thêm nguồn lực.

## Metric

Để thấy **tiến độ** so với lịch và ngân sách, **chất lượng** hiện tại của test object, và **hiệu quả** của việc test.

| Nhóm | Ví dụ |
|---|---|
| Project progress | Task xong, effort đã dùng |
| Test progress | Test case đã viết, đã chạy, pass/fail, môi trường sẵn sàng |
| Product quality | Availability, thời gian phản hồi, MTTF |
| Defect | Số và mức nghiêm trọng, defect density, tỉ lệ phát hiện |
| Risk | Mức rủi ro còn lại |
| Coverage | Requirement coverage, code coverage |
| Cost | Chi phí test, chi phí chất lượng |

## Đọc số cho đúng

200 test, chạy 150, pass 135. Tiến độ chạy = 75%; pass rate = 135/150 = 90%, **không phải** 135/200. Pass rate cao mà 50 test chưa chạy lại thuộc phần rủi ro nhất thì chất lượng vẫn chưa biết.


=== reports-communication | 10. Test report và truyền đạt trạng thái test
Test reporting tóm tắt và truyền đạt thông tin test **trong** và **sau** khi test.

| | Test progress report | Test completion report |
|---|---|---|
| Khi nào | Định kỳ (ngày, tuần) để hỗ trợ control | Khi xong dự án, level, type |
| Nội dung | Kỳ test; tiến độ và sai lệch đáng chú ý; trở ngại và cách lách; metric; rủi ro mới hoặc đổi; kế hoạch kỳ tới | Tóm tắt; đánh giá test và chất lượng so với test plan (objective, exit criteria); sai lệch so với kế hoạch; trở ngại; metric; rủi ro chưa giảm và defect chưa sửa; bài học |

Completion report dùng dữ liệu từ các progress report.

## Người đọc quyết định hình thức

Đội dev cần chi tiết, thường xuyên, không cần trang trọng. Ban lãnh đạo cần vài dòng: chất lượng thế nào, rủi ro gì, có release được không. Dự án bị kiểm toán cần bản chính thức đầy đủ.

## Các cách truyền đạt

Nói trực tiếp; dashboard (CI/CD, task board, burndown chart); email, chat; tài liệu online; report chính thức. Đội ngồi chung dùng nói trực tiếp và bảng; đội lệch múi giờ cần văn bản.

## Ví dụ một báo cáo tuần đủ dùng

> Tuần 12: chạy 140/180 (chậm 2 ngày do môi trường thanh toán hỏng thứ Ba, đã chuyển sang mock). 3 defect nghiêm trọng đang mở, đều ở hoàn tiền. Rủi ro mới: nhà cung cấp đổi API. Tuần tới: phủ nốt hoàn tiền, regression. **Đề xuất: chưa release.**


=== cm-defect | 11. Configuration management và defect management
## Configuration management (CM)

Cách **định danh, kiểm soát và theo dõi** work product (test plan, strategy, condition, case, script, result, log, report) như các **configuration item**.

CM bảo đảm:

- Mọi configuration item, gồm cả từng phần của test object, có **ID duy nhất, có phiên bản, theo dõi thay đổi**, và liên kết với item khác để giữ traceability.
- Mọi tài liệu và phần mềm được **tham chiếu rõ ràng** trong tài liệu test.

Nhờ đó trả lời được "bug này thấy ở build nào, chạy bằng script phiên bản nào" và dựng lại đúng môi trường. Một bộ đã chốt gọi là **baseline**. Trong DevOps, CM thường tự động hóa trong pipeline.

## Defect management

Anomaly có thể được báo ở **bất kỳ giai đoạn** nào. Nó chưa chắc là defect: có thể là false positive hay change request.

Quy trình tối thiểu: ghi nhận → phân tích, phân loại → quyết định (sửa hay giữ nguyên) → đóng. Tất cả stakeholder liên quan phải theo cùng quy trình; defect từ static testing cũng nên xử lý tương tự.

## Defect report để làm gì

- Cho người xử lý đủ thông tin để giải quyết.
- Theo dõi chất lượng work product.
- Gợi ý cải tiến quy trình phát triển và test.

## Nội dung (dynamic testing)

| Trường | Ghi chú |
|---|---|
| ID duy nhất | |
| Title | Tóm tắt anomaly |
| Ngày, tổ chức, tác giả và vai trò | |
| Test object và test environment | Build nào, trình duyệt nào |
| Context | Test case, activity, giai đoạn SDLC, technique, data |
| Mô tả failure | Các bước tái hiện, log, ảnh |
| Expected và actual result | |
| **Severity** | Mức độ hại |
| **Priority** | Cần sửa gấp tới đâu |
| Status | Open, deferred, duplicate, chờ fix, chờ confirmation, reopened, closed, rejected |
| Reference | Tới test case, requirement |

Severity và priority độc lập: lỗi chính tả tên công ty ở trang chủ có severity thấp nhưng priority cao; lỗi sập chỉ xảy ra trên một trình duyệt đã ngừng hỗ trợ thì ngược lại.

## Một report viết tốt

> **[Hoàn tiền] Hủy đơn đã dùng mã giảm giá hoàn dư 10%**
> Build 2.4.1, staging, Chrome. Bước: đặt 1 vé 1.000.000đ, áp SALE10, trả 900.000đ, hủy đơn. Mong đợi: hoàn 900.000đ. Thực tế: hoàn 1.000.000đ. Lặp lại 3/3 lần. Severity: cao. Priority: cao.
