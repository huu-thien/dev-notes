=== sdlc-impact | 1. SDLC tác động thế nào đến testing
SDLC model mô tả các hoạt động phát triển diễn ra theo thứ tự nào và nối với nhau ra sao. Testing không sống riêng: muốn hiệu quả thì phải **thích nghi** theo model đang dùng.

| Loại model | Ví dụ | Testing diễn ra thế nào |
|---|---|---|
| Tuần tự | Waterfall, V-model | Mỗi giai đoạn xong mới sang giai đoạn sau. Dynamic testing chỉ bắt đầu khi đã có code, nên thường dồn về cuối |
| Lặp (iterative) | Spiral, prototyping | Mỗi vòng có đủ phân tích, làm, test |
| Tăng trưởng (incremental) | Unified Process | Sản phẩm giao từng phần, mỗi phần mới phải kiểm không làm hỏng phần cũ |
| Agile | Scrum, Kanban, XP | Iteration ngắn, thay đổi liên tục, tài liệu gọn, automation nhiều để chạy regression |

## SDLC quyết định những gì

- **Phạm vi và thời điểm** của test activity (test level, test type nào, lúc nào).
- **Độ chi tiết** của tài liệu test.
- **Lựa chọn** test technique và test approach.
- **Mức tự động hóa**.
- **Vai trò và trách nhiệm** của tester.

## Bốn thói quen tốt đúng với mọi SDLC

1. Mỗi hoạt động phát triển có một hoạt động test **tương ứng**, để mọi thứ làm ra đều được kiểm.
2. Mỗi test level có **objective riêng**, khác nhau, để không test trùng mà vẫn đủ.
3. Test analysis và design cho một level bắt đầu **ngay trong giai đoạn phát triển tương ứng**, không đợi code xong.
4. Tester **review work product ngay từ bản nháp**.

## V-model làm ví dụ

```mermaid
flowchart LR
  R["Requirement"] ---> AT["Acceptance test"]
  S["Thiết kế hệ thống"] ---> ST["System (integration) test"]
  K["Thiết kế kiến trúc"] ---> CI["Component integration test"]
  D["Thiết kế chi tiết"] --> C["Code"] --> CT["Component test"]
```

Nhánh trái viết tài liệu thì đồng thời **thiết kế test** cho mức đối ứng ở nhánh phải. Nhờ vậy lỗi requirement lộ ra lúc viết acceptance test, sớm hơn nhiều so với lúc chạy.

## Dễ nhầm

"Waterfall thì không cần review sớm" là sai: thói quen 3 và 4 áp dụng cho cả model tuần tự.


=== test-first-devops | 2. Test-first (TDD, ATDD, BDD) và DevOps
TDD, ATDD, BDD cùng một ý: **viết test trước, để test dẫn đường cho code**. Cả ba đều là early testing và shift left, dùng được trong model tuần tự lẫn lặp, và test viết ra sống tiếp làm regression test.

| | TDD | ATDD | BDD |
|---|---|---|---|
| Test xuất phát từ | Ý tưởng thiết kế ở mức code | Acceptance criteria | Hành vi mong muốn của ứng dụng |
| Ai tham gia | Developer | Khách hàng, developer, tester | Khách hàng, developer, tester |
| Dạng test | Unit test | Test case (nhiều định dạng) | Ngôn ngữ tự nhiên Given/When/Then, tự động chuyển thành test chạy được |

## Vòng lặp TDD

Viết một test fail → viết code vừa đủ cho test pass → **refactor** cả code lẫn test → lặp lại.

## Given / When / Then

```gherkin
Feature: Đăng nhập
  Scenario: Đăng nhập thành công
    Given người dùng đang ở trang đăng nhập
    When họ nhập đúng username và password rồi bấm Đăng nhập
    Then họ được chuyển tới Dashboard
```

*Given* là bối cảnh, *When* là hành động, *Then* là kết quả quan sát được. Công cụ như Cucumber ánh xạ từng câu sang một hàm code, nên tài liệu nghiệp vụ cũng chính là test tự động.

## DevOps

Là cách tổ chức để **development (gồm testing) và operations** cùng đạt mục tiêu chung: đội tự chủ, phản hồi nhanh, chuỗi công cụ liền mạch, thực hành CI (tích hợp liên tục) và CD (phân phối liên tục).

| Lợi ích cho testing | Rủi ro, thách thức |
|---|---|
| Biết nhanh code mới có làm hỏng code cũ | Phải định nghĩa và dựng delivery pipeline |
| CI thúc developer nộp code kèm component test và static analysis | Phải đưa công cụ CI/CD vào và duy trì |
| Môi trường test ổn định nhờ tự động hóa | Test automation tốn nguồn lực, khó dựng và giữ |
| Nhìn rõ hơn chất lượng phi chức năng (performance, reliability) | |
| Giảm manual testing lặp đi lặp lại | |
| Rủi ro regression thấp nhờ lượng lớn test tự động | |

**Manual testing vẫn cần**, nhất là nhìn từ góc người dùng. Đáp án "DevOps loại bỏ manual testing" là sai.


=== shift-left-retro | 3. Shift left và retrospective
## Shift left

Vẽ SDLC từ trái sang phải thì shift left là **đẩy testing về bên trái**: làm sớm hơn. Nó không có nghĩa bỏ test ở bên phải.

Cách làm cụ thể:

- Review specification dưới góc nhìn test: tìm chỗ mơ hồ, thiếu, mâu thuẫn.
- Viết test case **trước khi code**, chạy code trong test harness ngay lúc đang viết.
- Dùng CI, tốt hơn nữa là CD: commit là có phản hồi từ component test.
- Chạy static analysis trước dynamic testing, hoặc nhúng vào pipeline.
- Làm non-functional testing từ mức component khi có thể.

Cái giá: tốn thêm công, thêm đào tạo, thêm chi phí **lúc đầu**, đổi lại tiết kiệm về sau. Muốn làm được thì stakeholder phải đồng ý.

## Retrospective

Họp nhìn lại, thường cuối iteration hoặc cuối dự án (còn gọi post-project meeting). Cả đội cùng bàn:

- Cái gì tốt, cần giữ?
- Cái gì chưa tốt, cải thiện được?
- Làm sao đưa cải tiến vào lần sau và giữ được cái đang tốt?

Kết quả được ghi lại, thường là một phần của test completion report. Điều quan trọng nhất là **theo dõi các hành động cải tiến**; họp xong để đó thì vô nghĩa.

Lợi ích cho testing: hiệu quả và hiệu suất test tăng, testware tốt hơn, đội gắn kết và học được, test basis tốt hơn, dev và test hợp tác tốt hơn.

## Ví dụ

Retro nhận thấy 6 trong 10 bug đến từ story thiếu trường hợp lỗi. Hành động: từ sprint sau mỗi story phải có ít nhất một AC cho luồng lỗi trước khi vào sprint. Hai sprint sau xem lại số bug loại này.


=== test-levels | 4. Năm test level
Test level là một nhóm test activity được tổ chức và quản lý cùng nhau, ứng với một giai đoạn phát triển.

| Level | Tập trung vào | Ai thường làm | Môi trường, lỗi hay gặp |
|---|---|---|---|
| **Component** (unit) | Từng component tách riêng | Developer | Máy phát triển, unit test framework, test harness. Lỗi logic |
| **Component integration** | Giao diện và tương tác **giữa các component** | Developer | Có thể dùng stub, driver, mock |
| **System** | Hành vi và khả năng của **cả hệ thống**, luồng end-to-end, chất lượng phi chức năng | Đội test độc lập | Môi trường test đại diện cho hệ thống hoàn chỉnh |
| **System integration** | Giao diện với **hệ thống khác** và dịch vụ bên ngoài | Đội test | Giống môi trường vận hành |
| **Acceptance** | **Validation** và chứng minh sẵn sàng triển khai | Người dùng dự kiến | Gần như thật |

## Chiến lược integration

- **Big-bang**: ghép tất cả một lần rồi test. Đơn giản nhưng khó khoanh vùng lỗi.
- **Incremental**: ghép dần. *Top-down* cần **stub** (giả lập module được gọi). *Bottom-up* cần **driver** (giả lập module gọi).

## Bốn dạng acceptance testing

| Dạng | Kiểm gì |
|---|---|
| User acceptance testing (UAT) | Người dùng làm được việc của họ không |
| Operational acceptance testing | Vận hành được không: backup, restore, cài đặt, giám sát |
| Contractual và regulatory | Đúng hợp đồng, đúng luật |
| Alpha và beta | Alpha: người dùng thử tại chỗ bên phát triển. Beta: người dùng thử tại môi trường của họ |

## Thuộc tính phân biệt các level

Test object, test objective, test basis, loại defect và failure, cách tiếp cận và trách nhiệm. Component test **không tìm được lỗi vận hành**, vì không có môi trường vận hành.

## Môi trường đi theo level

```mermaid
flowchart LR
  D["Development<br/>framework, debug tool"] --> I["Integration<br/>mock object, database sạch"] --> S["System / system integration<br/>công cụ performance, network, API thật,<br/>database import"] --> P["Production"]
```

## Ví dụ: web đặt vé

Hàm tính giá vé → component. Service đặt vé gọi service giá → component integration. Khách đặt, trả tiền, nhận email → system. Kết nối cổng thanh toán thật → system integration. Nhân viên đại lý dùng thử trước khi mở bán → acceptance.


=== types-confirm-regress | 5. Test type, confirmation và regression testing
Test level trả lời *đang test ở tầng nào*. Test type trả lời *đang kiểm thuộc tính gì*. Mọi type đều làm được ở mọi level.

| Type | Câu hỏi | Ghi chú |
|---|---|---|
| Functional | Hệ thống **làm gì**? | Kiểm completeness, correctness, appropriateness |
| Non-functional | Hệ thống làm **tốt tới đâu**? | Theo ISO/IEC 25010, bảng dưới |
| Black-box | Đúng như đặc tả bên ngoài không? | Thiết kế từ tài liệu |
| White-box | Cấu trúc bên trong đã được phủ chưa? | Thiết kế từ code, kiến trúc |

## Đặc tính chất lượng phi chức năng

| Đặc tính | Ví dụ test |
|---|---|
| Performance efficiency | Thời gian phản hồi, load test, stress test, volume test |
| Compatibility | Chạy chung và trao đổi dữ liệu với hệ thống khác |
| Usability | Người mới có tự đặt được vé không |
| Reliability | Chạy lâu không sập, phục hồi sau sự cố |
| Security | Phân quyền, chống truy cập trái phép |
| Maintainability | Sửa đổi có dễ không |
| Portability | Cài đặt, chuyển môi trường |
| Safety | Không gây hại cho người (thêm trong ISO 25010:2023) |

Non-functional test nên làm **sớm**: phát hiện kiến trúc không chịu nổi tải ngay trước ngày release thì quá muộn.

## Confirmation và regression

| | Confirmation testing | Regression testing |
|---|---|---|
| Xác nhận | Defect gốc **đã sửa xong** | Thay đổi **không gây hậu quả xấu** nơi khác |
| Chạy gì | Các test đã fail vì defect đó, thêm test mới cho phần sửa | Bộ test của phần không đổi nhưng có thể bị ảnh hưởng |
| Khi nào | Sau khi fix | Sau mọi thay đổi: fix, tính năng mới, đổi môi trường |

Regression không chỉ về test object: đổi phiên bản database hay hệ điều hành cũng cần regression. Làm **impact analysis** trước để chọn phạm vi. Bộ regression được chạy rất nhiều lần và lớn dần sau mỗi iteration, nên là **ứng viên số một cho automation** trong CI.

## Ví dụ

Sửa lỗi mã giảm giá trừ hai lần. Nhập lại mã đó và thấy trừ một lần: confirmation. Chạy lại đặt vé không mã, hoàn tiền, xuất hóa đơn: regression.


=== maintenance | 6. Maintenance testing
Phần mềm đã chạy thật vẫn tiếp tục thay đổi. Test cho các thay đổi đó là maintenance testing, gồm hai việc:

1. Kiểm thay đổi được thực hiện đúng.
2. Kiểm phần **không đổi** không bị hỏng theo (regression).

Bảo trì có thể có kế hoạch (release định kỳ) hoặc khẩn (hot fix).

## Ba nhóm trigger

| Trigger | Ví dụ | Cần để ý |
|---|---|---|
| **Modification** | Tính năng cải tiến theo release, sửa lỗi, hot fix | Regression phần liên quan |
| **Upgrade hoặc migration** môi trường | Đổi nền tảng, nâng database, chuyển dữ liệu từ app cũ sang | Test chuyển đổi dữ liệu, test trên nền tảng mới |
| **Retirement** | Ứng dụng hết vòng đời | Test lưu trữ dữ liệu nếu phải giữ lâu; test cả việc **khôi phục và truy xuất** lại |

## Phạm vi phụ thuộc vào

- Mức **rủi ro** của thay đổi.
- **Kích thước** hệ thống hiện có.
- **Kích thước** của thay đổi.

Cả ba cùng nhìn: thay đổi một dòng trong module tính tiền của hệ thống lớn vẫn có thể cần regression rộng.

## Impact analysis

Làm **trước khi** thay đổi, để biết sẽ đụng tới đâu và có nên làm không. Khó khi tài liệu cũ, không có traceability, người viết đã nghỉ, hoặc hệ thống không được thiết kế để bảo trì. Đó là lý do đầu tư traceability sớm có lãi.

## Ví dụ ngừng hệ thống

Công ty tắt phần mềm kế toán cũ nhưng luật yêu cầu giữ chứng từ 10 năm. Cần test: dữ liệu archive đủ và đúng, và **mở lại được** khi kiểm toán hỏi. Chỉ test archive mà không test restore là thiếu.
