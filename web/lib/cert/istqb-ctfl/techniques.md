=== overview | 1. Tổng quan kỹ thuật test
Không thể thử hết mọi trường hợp. Test technique là cách **chọn ra một tập nhỏ test case mà vẫn có cơ sở**: xác định coverage item, rồi thiết kế test phủ chúng.

| Nhóm | Dựa vào | Đặc điểm |
|---|---|---|
| **Black-box** (specification-based) | Hành vi đã đặc tả | Không cần biết code. Đổi cách cài đặt mà hành vi giữ nguyên thì test vẫn dùng được |
| **White-box** (structure-based) | Cấu trúc bên trong | Đo được code coverage. Thiết kế sau khi có thiết kế hoặc code |
| **Experience-based** | Kiến thức và kinh nghiệm của tester | Bắt được lỗi mà hai nhóm kia bỏ sót. Hiệu quả phụ thuộc người làm |

Các kỹ thuật cốt lõi: EP, BVA, decision table, state transition (black-box); statement, branch (white-box); error guessing, exploratory, checklist (experience). Tài liệu ôn còn nhắc use case testing và các coverage như condition, LCSAJ: biết tên để nhận diện, không đi sâu.

## Test case gồm gì

Precondition, input, các bước, **expected result**. Thiếu expected result thì không phải test case, chỉ là thao tác.

| | High-level test case | Low-level (chi tiết) test case |
|---|---|---|
| Có dữ liệu cụ thể, từng bước | Không | Có |
| Hợp khi | Giai đoạn đầu, requirement còn thiếu, tester nhiều kinh nghiệm | Requirement chi tiết, tester mới, cần chạy lại y hệt |
| Ví dụ | "Đặt vé với số lượng không hợp lệ thì bị từ chối" | "Đăng nhập u1, chọn chuyến VN12, nhập 0 vé, bấm Đặt → hiện 'Số vé phải từ 1'" |

## Valid và invalid

| Valid (positive, happy path) | Invalid (negative, unhappy path) |
|---|---|
| Hệ thống được dùng đúng và phải chạy | Dùng sai, hệ thống phải **từ chối đúng cách** |

Người mới thường chỉ viết nhóm valid. Lỗi thật hay nằm ở nhóm invalid.

## Ba tầng test thường gặp trong dự án

| | GUI | Function | Flow |
|---|---|---|---|
| Kiểm | Từng ô, từng nút: định dạng dữ liệu | Tổ hợp input, sự kiện, điều kiện trước | Luồng đầu cuối |
| Level | Integration | Integration | System, system integration, acceptance |
| Technique hợp | EP, BVA, checklist | Decision table, state transition, kinh nghiệm | Use case, kinh nghiệm |


=== equivalence-partitioning | 2. Equivalence Partitioning
Ý tưởng: chia dữ liệu thành các **partition** mà mọi phần tử trong đó được hệ thống **xử lý giống nhau**. Nếu một giá trị lộ lỗi thì giá trị khác cùng partition cũng sẽ lộ, nên chỉ cần **một đại diện mỗi partition**.

Luật của partition: không chồng nhau, không rỗng. Partition có thể liên tục hoặc rời rạc, hữu hạn hoặc vô hạn, và áp dụng cho input, output, cấu hình, thời gian, giá trị nội bộ.

- **Valid partition**: giá trị hệ thống chấp nhận và xử lý.
- **Invalid partition**: giá trị phải bị bỏ qua hoặc từ chối.

## Ví dụ: giá vé theo tuổi (số nguyên)

Dưới 0 là sai; 0–5 miễn phí; 6–17 nửa giá; 18–120 giá đầy đủ; trên 120 là sai.

| Partition | Loại | Đại diện | Kết quả mong đợi |
|---|---|---|---|
| < 0 | invalid | -3 | Báo lỗi |
| 0–5 | valid | 3 | Miễn phí |
| 6–17 | valid | 10 | Nửa giá |
| 18–120 | valid | 30 | Đầy giá |
| > 120 | invalid | 130 | Báo lỗi |
| không phải số | invalid | "abc" | Báo lỗi |

## Coverage

`số partition đã được test / tổng số partition`. Gồm cả invalid. Trong ví dụ, test 3, 10, 30 được 3/6 = 50%.

## Nhiều bộ partition cùng lúc

Form có *loại khách* (thường, VIP) và *kênh* (web, app, quầy). **Each Choice coverage**: mỗi partition của mỗi bộ xuất hiện ít nhất một lần. Ở đây chỉ cần 3 test (bằng bộ nhiều partition nhất), không phải 6. Each Choice **không** xét tổ hợp.

## Lưu ý khi thiết kế

Mỗi test chỉ nên chứa **một giá trị invalid**. Nhập cả tuổi sai lẫn ngày sai, hệ thống báo lỗi tuổi rồi dừng, lỗi xử lý ngày bị che (**fault masking**).


=== boundary-value-analysis | 3. Boundary Value Analysis
Lập trình viên hay sai ở **mép** khoảng: viết `<` thay vì `<=`, lệch một đơn vị. BVA tập trung vào đó.

BVA chỉ áp dụng cho partition **có thứ tự**. Biên là giá trị nhỏ nhất và lớn nhất của một partition.

| Phiên bản | Coverage item cho mỗi biên |
|---|---|
| **2-value BVA** | Giá trị biên và **hàng xóm gần nhất ở partition bên cạnh** |
| **3-value BVA** | Giá trị biên và **hai hàng xóm** hai bên |

Coverage = số coverage item đã test / tổng số.

> Tài liệu ôn ghi "two-point boundary là giá trị lớn nhất và nhỏ nhất". Cách hiểu của syllabus là bảng trên: 2-value gồm cả giá trị ngay bên kia biên.

## Ví dụ: số lượng đặt hàng 1–50 (số nguyên)

Partition: `≤0` | `1..50` | `≥51`.

| | Giá trị cần test |
|---|---|
| 2-value | 0, 1, 50, 51 |
| 3-value | 0, 1, 2, 49, 50, 51 |

## Vì sao 3-value chặt hơn

Yêu cầu `if (x <= 10)` nhưng code viết `if (x == 10)`. Bộ 2-value (10, 11) cho kết quả đúng cả hai, lỗi lọt. Bộ 3-value có thêm 9: code trả false, phát hiện ngay.

## Cách làm bài trong đề

1. Vẽ các partition lên trục số, chú ý "từ ... đến" và "trên/dưới" để biết biên thuộc bên nào.
2. Ghi giá trị nhỏ nhất, lớn nhất của từng partition.
3. Thêm hàng xóm theo phiên bản đề hỏi.
4. Loại trùng, đếm.

Kiểu dữ liệu quyết định bước nhảy: tiền có 2 số lẻ thì hàng xóm của 100.00 là 99.99 và 100.01.


=== decision-table | 4. Decision Table Testing
Dùng khi **nhiều điều kiện kết hợp** quyết định kết quả: luật nghiệp vụ, khuyến mãi, phân quyền.

Bảng có hàng **condition** và hàng **action**; mỗi cột là một **rule**: một tổ hợp điều kiện và kết quả của nó.

Ký hiệu: điều kiện `T`, `F`, `-` (không ảnh hưởng), `N/A` (không thể xảy ra). Action `X` (xảy ra) hoặc để trống. Bảng *limited-entry* chỉ dùng đúng/sai; *extended-entry* cho phép giá trị hoặc khoảng.

## Ví dụ: đăng nhập

Đủ tổ hợp của 3 điều kiện là 2³ = 8 cột:

| Điều kiện | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 |
|---|---|---|---|---|---|---|---|---|
| Username đúng | F | F | F | F | T | T | T | T |
| Password đúng | F | F | T | T | F | F | T | T |
| Còn dung lượng | F | T | F | T | F | T | F | T |
| Vào được | | | | | | | X | X |
| Bị giới hạn | | | | | | | X | |

Gộp các cột có cùng kết quả mà một điều kiện không ảnh hưởng:

| Điều kiện | C1 | C2 | C3 | C4 |
|---|---|---|---|---|
| Username đúng | F | T | T | T |
| Password đúng | - | F | T | T |
| Còn dung lượng | - | - | F | T |
| Vào được | | | X | X |
| Bị giới hạn | | | X | |

## Coverage

Coverage item là các **cột khả thi**. `số cột đã chạy / số cột khả thi`. Bảng gộp trên cần 4 test.

## Điểm mạnh và giới hạn

- Buộc nghĩ hết tổ hợp, nên lộ ra **chỗ spec thiếu hoặc mâu thuẫn**: cột nào không biết kết quả là một câu hỏi cho business.
- Số cột tăng theo lũy thừa. Nhiều điều kiện thì gộp cột, hoặc chọn theo rủi ro.

## Khi làm đề

Đếm cột: nhân số giá trị của từng điều kiện. Ba điều kiện boolean → 8; hai boolean và một điều kiện 3 giá trị → 12.


=== state-transition | 5. State Transition Testing
Dùng khi hệ thống **phản ứng khác nhau tùy đang ở trạng thái nào**: ATM, đơn hàng, phiên đăng nhập. Cùng một thao tác "nhập PIN sai" ở lần một và lần ba cho kết quả khác nhau.

## Bốn thành phần

**State**, **transition**, **event** (gây chuyển), **action** (hệ thống làm gì khi chuyển, có thể không có). Transition có thể kèm **guard condition**. Cách ghi: `event [guard] / action`.

## Ví dụ: ATM

```mermaid
flowchart TB
  A(["Start"]) -->|cắm thẻ| W["Chờ PIN"]
  W -->|sai| S1["Sai 1"] -->|sai| S2["Sai 2"] -->|sai| N["Nuốt thẻ"]
  W -->|đúng| V["Vào tài khoản"]
  S1 -->|đúng| V
  S2 -->|đúng| V
```

**State table** liệt kê mọi state theo mọi event, kể cả ô trống. Ô trống là **transition không hợp lệ**, chính là chỗ nên thử.

| State \ Event | Cắm thẻ | PIN đúng | PIN sai |
|---|---|---|---|
| Start | Chờ PIN | – | – |
| Chờ PIN | – | Vào TK | Sai 1 |
| Sai 1 | – | Vào TK | Sai 2 |
| Sai 2 | – | Vào TK | Nuốt thẻ |

## Ba tiêu chí coverage

| Tiêu chí | Phải đi qua | Độ mạnh |
|---|---|---|
| **All states** | Mọi state | Yếu nhất |
| **Valid transitions** (0-switch) | Mọi transition hợp lệ | Dùng phổ biến nhất |
| **All transitions** | Mọi transition hợp lệ, và **thử** mọi transition không hợp lệ | Mạnh nhất, cho hệ thống an toàn tới hạn |

100% valid transitions kéo theo 100% all states; 100% all transitions kéo theo cả hai. Chiều ngược lại không đúng.

Mỗi test chỉ thử **một** transition không hợp lệ, để tránh fault masking.

## Khi làm đề

"Cần tối thiểu bao nhiêu test để phủ mọi valid transition?": một test là một đường đi liên tục từ state đầu. Đi được càng nhiều transition chưa phủ trong một đường càng tốt; gặp state kết thúc thì phải mở test mới. Ở ATM trên, mỗi nhánh "đúng" kết thúc tại Vào TK nên cần 4 test.


=== statement-testing | 6. Statement testing và statement coverage
Coverage item là **câu lệnh thực thi được**. Dòng trống và comment không tính.

`statement coverage = số câu lệnh đã chạy / tổng số câu lệnh thực thi được`

## Ví dụ

```js
1  let fee = 10;
2  if (member) {
3    fee = 5;
4  }
5  if (total > 100) {
6    fee = 0;
7  }
8  charge(fee);
```

Câu lệnh: dòng 1, 2, 3, 5, 6, 8 (dấu ngoặc đóng không tính).

| Test | Chạy | Coverage |
|---|---|---|
| member = false, total = 50 | 1, 2, 5, 8 | 4/6 = 67% |
| member = true, total = 200 | 1, 2, 3, 5, 6, 8 | 100% |

Chỉ **một** test đã đạt 100%.

## 100% nói được gì

- Mọi câu lệnh đã chạy ít nhất một lần, nên defect nằm ở câu lệnh đó **có cơ hội** gây failure.
- **Không** bảo đảm lộ ra defect phụ thuộc dữ liệu: `a / b` chạy với b = 2 không lộ lỗi chia cho 0.
- **Không** bảo đảm đã thử hết nhánh: test trên chưa bao giờ thử trường hợp `if` sai.
- Không phát hiện được thứ **chưa viết** (thiếu yêu cầu).

## Cách làm bài

Đánh số câu lệnh → đi theo từng test, khoanh dòng đã chạy → gộp lại → chia. Muốn số test tối thiểu đạt 100%: chọn input làm các `if` đúng để đi vào khối; chỗ nào có `if/else` thì cần ít nhất hai test.


=== branch-testing | 7. Branch testing và branch coverage
**Branch** là một đường chuyển điều khiển giữa hai nút trong control flow graph: nhánh đúng, nhánh sai của `if`, mỗi `case`, cả bước đi thẳng không điều kiện. Coverage item là branch.

`branch coverage = số branch đã chạy / tổng số branch`

Tài liệu ôn gọi là decision coverage: tỉ lệ kết quả True/False của các điểm quyết định đã được chạy.

## Ví dụ (cùng đoạn code bài trước)

Hai `if`, mỗi cái hai kết quả: T1, F1, T2, F2.

| Test | Phủ | Cộng dồn |
|---|---|---|
| member = true, total = 200 | T1, T2 | 50% |
| member = false, total = 50 | F1, F2 | 100% |

Statement coverage cần 1 test, branch coverage cần 2.

## Quan hệ then chốt

**100% branch coverage kéo theo 100% statement coverage. Chiều ngược lại thì không.** `if` không có `else` là trường hợp điển hình: chạy nhánh đúng là phủ hết statement, nhưng nhánh sai chưa ai thử.

```text
path coverage  ⊃  branch / decision coverage  ⊃  statement coverage
```

(Vòng ngoài chặt hơn. Path coverage thường bất khả thi khi có vòng lặp.)

## Điều kiện lồng nhau

`if (A) { if (B) x(); }` cần ba test cho 100% branch: A đúng B đúng, A đúng B sai, A sai.

## Giới hạn

Phủ hết branch vẫn có thể lọt lỗi chỉ xuất hiện trên một **tổ hợp đường đi** cụ thể, hoặc lỗi do một nửa của điều kiện ghép (`a || b`). Loại sau cần condition coverage, nằm ngoài đề v4.0.


=== white-box-value | 8. Giá trị của white-box testing
## Được gì

- Nhìn **toàn bộ** phần đã cài đặt, nên tìm được defect **kể cả khi spec mơ hồ, cũ hoặc thiếu**.
- Cho **số đo khách quan** về độ phủ, chỉ ra chỗ cần thêm test.
- Dùng được trong static testing: dry run code, đọc pseudocode, đọc control flow của code **chưa sẵn sàng chạy**.
- Lộ ra code thừa, code không tới được.

## Không được gì

Nếu yêu cầu bị **bỏ quên, không được code**, white-box không thể thấy: không có dòng nào để phủ. Đó là việc của black-box.

## Phối hợp

| Bước | Làm |
|---|---|
| 1 | Thiết kế test black-box từ yêu cầu |
| 2 | Chạy, đo code coverage |
| 3 | Xem phần chưa phủ: thiếu test, hay code thừa, hay yêu cầu chưa ai ghi? |
| 4 | Bổ sung test white-box cho phần quan trọng chưa phủ |

Ví dụ: chạy hết test nghiệp vụ, công cụ báo nhánh "tài khoản bị đóng băng" chưa bao giờ chạy. Hỏi ra mới biết có luật đóng băng mà tài liệu không ghi.

## Đừng chạy theo con số

Coverage là thước đo test **đã đi qua đâu**, không đo test **kiểm tra kỹ tới đâu**. Test không có assert vẫn làm coverage tăng. Mục tiêu (ví dụ 80% branch) nên đặt theo rủi ro của từng phần.


=== error-guessing | 9. Error guessing
Đoán trước lỗi nào có khả năng xảy ra rồi thiết kế test nhắm vào đó, dựa trên hiểu biết của tester:

- Ứng dụng này trước đây từng hỏng thế nào.
- Developer hay mắc loại error gì.
- Ứng dụng tương tự từng lỗi ra sao.

## Danh sách gợi ý để đoán

| Nhóm | Thử gì |
|---|---|
| Input | Rỗng, khoảng trắng, rất dài, emoji, dấu nháy, số âm, số 0 |
| Output | Sai định dạng tiền, ngày, làm tròn |
| Logic | Thiếu trường hợp, sai toán tử, lệch một đơn vị |
| Tính toán | Chia cho 0, tràn số, sai số dấu phẩy động |
| Giao diện giữa thành phần | Sai kiểu, sai thứ tự tham số, timeout |
| Dữ liệu | Khởi tạo sai, sai múi giờ, ngày 29/2 |
| Thao tác | Bấm hai lần, back giữa chừng, mất mạng khi đang gửi, hai người sửa cùng lúc |

## Fault attack

Cách làm có hệ thống hơn: **lập danh sách** các error, defect, failure có thể có (từ kinh nghiệm, dữ liệu lỗi, hiểu biết chung), rồi thiết kế test để làm chúng lộ ra hoặc gây ra chúng.

## Khi nào phát huy

Bổ sung cho technique chính thức, không thay thế. Hiệu quả phụ thuộc mạnh vào kinh nghiệm người làm, và khó đo coverage nếu không có danh sách.


=== exploratory-checklist | 10. Exploratory testing và checklist-based testing
## Exploratory testing

Thiết kế, chạy và đánh giá test **cùng lúc**, trong khi đang tìm hiểu test object. Kết quả của test này gợi ra test tiếp theo.

Hợp khi: spec ít hoặc kém, áp lực thời gian lớn, hoặc muốn bổ sung cho test chính thức. Hiệu quả hơn khi tester có kinh nghiệm, hiểu nghiệp vụ, tư duy phân tích tốt.

**Session-based testing** giúp nó có kỷ luật:

- Làm trong **time-box** cố định (ví dụ 60–90 phút).
- Có **test charter** nêu mục tiêu: *"Khám phá màn hoàn tiền với các đơn đã dùng mã giảm giá, tìm sai lệch số tiền"*.
- Ghi **session sheet**: đã làm gì, thấy gì.
- **Debrief** sau phiên với người quan tâm kết quả.

Exploratory testing có thể dùng kèm các technique khác (BVA, EP).

> Đừng đồng nhất với "monkey test" hay "random test" như cách gọi dân dã: exploratory testing có mục tiêu và có suy nghĩ, không phải bấm lung tung.

## Checklist-based testing

Test theo danh sách các **điều kiện cần kiểm**, rút từ kinh nghiệm, điều người dùng coi trọng, tiêu chuẩn, lỗi thường gặp.

Mục trong checklist nên viết dạng câu hỏi, kiểm được riêng từng mục: *"Ô bắt buộc để trống thì có báo lỗi ngay cạnh ô không?"* Không đưa vào đó thứ công cụ kiểm tự động được, thứ nên là entry/exit criteria, hay câu quá chung chung.

Checklist phải **bảo trì**: developer đã hết mắc một loại lỗi thì bỏ, lỗi mới nổi thì thêm. Nhưng đừng để dài quá.

## Đánh đổi

Checklist ở mức cao cho phép mỗi người làm một kiểu: **phủ rộng hơn** nhưng **khó lặp lại y hệt**.


=== user-story-ac | 11. User story và acceptance criteria
Ba nhóm trên tập trung **tìm** defect. Collaboration-based approach tập trung **tránh** defect bằng cách cùng viết yêu cầu.

## User story và 3 C

Một tính năng có giá trị với người dùng hoặc người mua.

- **Card**: tấm thẻ ghi story.
- **Conversation**: trao đổi để hiểu phần mềm sẽ được dùng ra sao (nói hoặc viết).
- **Confirmation**: acceptance criteria.

Mẫu: *"As a [vai trò], I want [mục tiêu], so that [giá trị]."*

Ba góc nhìn cùng viết: business (cần gì), development (làm thế nào), testing (hỏng thế nào).

## INVEST

| | Nghĩa |
|---|---|
| Independent | Ít phụ thuộc story khác |
| Negotiable | Còn bàn được, không phải hợp đồng |
| Valuable | Có giá trị cho ai đó |
| Estimable | Ước lượng được |
| Small | Đủ nhỏ để xong trong một iteration |
| **Testable** | Kiểm được |

Story không testable thường vì mơ hồ ("hệ thống phải nhanh"), hoặc người viết chưa biết mình muốn gì.

## Acceptance criteria

Điều kiện mà bản cài đặt phải đạt để stakeholder chấp nhận. Có thể coi là **test condition**. Dùng để: khoanh phạm vi story, đạt đồng thuận, mô tả cả trường hợp đúng lẫn sai, làm căn cứ acceptance test, ước lượng chính xác hơn.

| Dạng | Ví dụ |
|---|---|
| Scenario-oriented | *Given* giỏ có 2 vé, *When* áp mã SALE10, *Then* tổng giảm 10% |
| Rule-oriented | • Mỗi đơn một mã • Mã hết hạn bị từ chối kèm lý do |
| Bảng input–output | Liệt kê hạng khách và mức giảm tương ứng |

Định dạng nào cũng được, miễn rõ và không mơ hồ.


=== atdd | 12. Acceptance test-driven development (ATDD)
ATDD là test-first: test case được viết **trước khi cài đặt** user story, bởi nhiều góc nhìn: khách hàng, developer, tester.

## Các bước

1. **Specification workshop**: phân tích, thảo luận, viết user story và acceptance criteria; gỡ chỗ thiếu, mơ hồ ngay tại đây.
2. **Tạo test case** từ acceptance criteria. Test là ví dụ cho thấy phần mềm chạy đúng thế nào.
3. **Cài đặt**, lấy test làm đích. Test tự động hóa được thì thành **executable requirement**.

## Thứ tự viết test

1. **Positive** trước: hành vi đúng, không ngoại lệ, đi đủ chuỗi thao tác.
2. **Negative**: sai dữ liệu, thiếu điều kiện.
3. **Non-functional**: hiệu năng, khả dụng.

Test viết bằng ngôn ngữ stakeholder hiểu được. Chúng phải phủ **mọi đặc điểm** của story, **không vượt ra ngoài** story, và hai test không nên mô tả cùng một thứ.

## Ví dụ

Story: *"Là khách hàng, tôi muốn hủy đơn để được hoàn tiền."* AC: hủy trước giờ khởi hành từ 24h thì hoàn 100%; dưới 24h hoàn 50%; đã khởi hành thì không hủy được.

| # | Loại | Given | When | Then |
|---|---|---|---|---|
| 1 | positive | Đơn đã trả, còn 48h | Bấm hủy | Hoàn 100%, đơn "Đã hủy" |
| 2 | biên | Còn đúng 24h | Bấm hủy | Hoàn 100% |
| 3 | positive | Còn 23h | Bấm hủy | Hoàn 50% |
| 4 | negative | Đã khởi hành | Bấm hủy | Từ chối, đơn giữ nguyên |
| 5 | negative | Đơn đã hủy | Hủy lần nữa | Từ chối, không hoàn thêm |

Viết được dòng 2 và 5 thường làm lộ câu chưa ai quyết: "đúng 24h tính bên nào?".
