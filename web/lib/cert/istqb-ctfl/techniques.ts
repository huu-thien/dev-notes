// Chương 4 của ISTQB CTFL v4.0.1: Test Analysis and Design.
// Nội dung diễn đạt lại theo syllabus chính thức v4.0.1; ví dụ và câu hỏi tự soạn.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'techniques',
  title: 'Phân tích và thiết kế test (Test Analysis and Design)',
  summary: 'Chọn đúng kỹ thuật test và tính coverage: black-box, white-box, dựa trên kinh nghiệm và hướng cộng tác.',
  nodes: [
    { id: 'zone-bb', kind: 'group', label: 'Black-box', at: [-6, -2], size: [7.6, 11], info: '**Black-box** (specification-based): suy ra test từ hành vi được đặc tả, không nhìn cấu trúc bên trong.' },
    { id: 'zone-wb', kind: 'group', label: 'White-box', at: [6, -2], size: [7.6, 11], info: '**White-box** (structure-based): suy ra test từ cấu trúc bên trong của test object.' },
    { id: 'zone-exp', kind: 'group', label: 'Experience-based', at: [0, -7], size: [3.8, 5], info: '**Experience-based**: dựa vào kiến thức và kinh nghiệm của tester.' },
    { id: 'zone-collab', kind: 'group', label: 'Cộng tác', at: [0, 7.1], size: [16, 5.4], info: '**Collaboration-based**: business, development và testing cùng làm rõ yêu cầu để **tránh** defect.' },
    { id: 'spec', kind: 'files', label: 'Đặc tả', at: [-8.5, -6], info: 'Đặc tả hành vi mong đợi: nguồn đầu vào của kỹ thuật black-box.' },
    { id: 'code', kind: 'files', label: 'Source code', at: [8.5, -6], info: 'Cấu trúc bên trong: nguồn đầu vào của kỹ thuật white-box.' },
    { id: 'tester', kind: 'user', label: 'Tester', at: [0, -6.2], info: 'Người chọn kỹ thuật, thiết kế và chạy test.' },
    { id: 'sut', kind: 'ec2', label: 'Test object', at: [0, -1], info: 'Sản phẩm đang được test.' },
    { id: 'ep', kind: 'function', label: 'EP', at: [-7.5, -3], info: '**Equivalence Partitioning**: chia dữ liệu thành các nhóm được xử lý như nhau.' },
    { id: 'bva', kind: 'function', label: 'BVA', at: [-4.5, -3], info: '**Boundary Value Analysis**: test tại biên của các partition có thứ tự.' },
    { id: 'dtable', kind: 'route', label: 'Decision table', at: [-7.5, 0], info: 'Bảng tổ hợp **condition** và **action**.' },
    { id: 'state', kind: 'route', label: 'State transition', at: [-4.5, 0], info: 'Mô hình **trạng thái** và **chuyển trạng thái** theo event.' },
    { id: 'stmt', kind: 'function', label: 'Statement testing', at: [4.5, -3], info: 'Coverage item là các câu lệnh thực thi được.' },
    { id: 'branch', kind: 'route', label: 'Branch testing', at: [7.5, -3], info: 'Coverage item là các branch (đường chuyển điều khiển).' },
    { id: 'cov', kind: 'monitor', label: 'Coverage report', at: [6, 0.5], info: 'Số liệu cho biết đã thực thi được bao nhiêu phần trăm coverage item.' },
    { id: 'deflist', kind: 'db', label: 'Dữ liệu lỗi cũ', at: [1, -8.4], info: 'Defect và failure từng gặp: nguyên liệu cho error guessing.' },
    { id: 'checklist', kind: 'files', label: 'Checklist', at: [-1, -8.4], info: 'Danh sách test condition cần kiểm, thường viết dạng câu hỏi.' },
    { id: 'po', kind: 'role', label: 'Business / PO', at: [-6, 6], info: 'Góc nhìn **business**: cần gì, để làm gì.' },
    { id: 'dev', kind: 'role', label: 'Developer', at: [-6, 8.5], info: 'Góc nhìn **development**: làm thế nào, khả thi không.' },
    { id: 'story', kind: 'files', label: 'User story', at: [-2.5, 7], info: 'Mô tả một tính năng có giá trị cho người dùng hoặc người mua.' },
    { id: 'ac', kind: 'guard', label: 'Acceptance criteria', at: [1.5, 7], info: 'Điều kiện phải đạt để stakeholder chấp nhận story.' },
    { id: 'atdd', kind: 'files', label: 'Acceptance tests', at: [5, 7], info: 'Test case viết **trước** khi implement, theo ATDD.' },
  ],
  lessons: [
    {
      id: 'overview',
      title: '1. Tổng quan kỹ thuật test',
      body: `
## Kỹ thuật test để làm gì
Test technique giúp tester trong **test analysis** (test cái gì) và **test design** (test thế nào). Mục tiêu là có một bộ test **tương đối nhỏ nhưng đủ**, được tạo một cách có hệ thống. Kỹ thuật test giúp xác định ba thứ: **test condition**, **coverage item** và **test data**.

## Ba nhóm kỹ thuật
| Nhóm | Tên khác | Dựa trên | Khi nào tạo được test |
|---|---|---|---|
| Black-box | specification-based | Hành vi được đặc tả, **không** xét cấu trúc bên trong | Ngay khi có đặc tả |
| White-box | structure-based | Cấu trúc và cách xử lý bên trong | Sau khi đã có design hoặc code |
| Experience-based | (không có) | Kiến thức, kinh nghiệm của tester | Bất cứ lúc nào tester đủ hiểu biết |

## Hệ quả cần nhớ
- **Black-box**: test case độc lập với cách cài đặt. Refactor code mà hành vi yêu cầu giữ nguyên thì test **vẫn dùng được**.
- **White-box**: test case phụ thuộc thiết kế. Đổi cấu trúc code có thể phải viết lại test.
- **Experience-based**: hiệu quả phụ thuộc nhiều vào tay nghề tester. Nó tìm được defect mà hai nhóm kia có thể bỏ sót, nên đóng vai trò **bổ sung**, không thay thế.

## Ví dụ: màn hình đăng nhập
| Cách nghĩ | Nhóm |
|---|---|
| "Đặc tả nói sai mật khẩu 5 lần thì khoá, mình test lần 4, 5, 6" | Black-box |
| "Hàm xác thực có nhánh xử lý khi server LDAP lỗi, mình cần một test đi qua nhánh đó" | White-box |
| "Hay có lỗi khi dán mật khẩu có khoảng trắng ở cuối, thử xem" | Experience-based |

## Mẹo đề thi
Câu hỏi thường mô tả một tester và hỏi đang dùng nhóm nào. Tìm **nguồn gốc của test**: tài liệu yêu cầu (black-box), code hoặc kiến trúc (white-box), trí nhớ và kinh nghiệm (experience-based).

## Dễ nhầm
- "Black-box" không có nghĩa là chỉ dùng ở system testing: kỹ thuật này dùng được ở mọi test level.
- White-box không chỉ là code: cấu trúc nói chung (ví dụ thiết kế xử lý) cũng tính.

**LO:** FL-4.1.1 (K2) phân biệt kỹ thuật black-box, white-box và experience-based.
`,
      focus: ['zone-bb', 'zone-wb', 'zone-exp', 'sut'],
      adds: ['zone-bb', 'zone-wb', 'zone-exp', 'spec', 'code', 'tester', 'sut'],
      flows: [
        { label: 'Black-box: đi từ đặc tả', path: ['spec', 'tester', 'sut'], ok: true, note: 'Test được suy ra từ hành vi mong đợi, không cần mở code.' },
        { label: 'White-box: đi từ cấu trúc', path: ['code', 'tester', 'sut'], ok: true, note: 'Chỉ làm được khi đã có design hoặc code.' },
      ],
    },
    {
      id: 'equivalence-partitioning',
      title: '2. Equivalence Partitioning',
      body: `
## Ý tưởng
**EP** chia dữ liệu thành các **equivalence partition**: mọi giá trị trong một partition được kỳ vọng xử lý **giống nhau**. Nếu một giá trị phát hiện ra defect thì giá trị khác cùng partition cũng sẽ phát hiện, nên **một test cho mỗi partition** là đủ.

Partition có thể lập cho input, output, cấu hình, giá trị nội bộ, giá trị theo thời gian, tham số interface. Chúng có thể liên tục hoặc rời rạc, có thứ tự hoặc không, hữu hạn hoặc vô hạn. Bắt buộc: **không chồng nhau** và **không rỗng**.

## Valid và invalid
Valid partition chứa giá trị hợp lệ (được xử lý); invalid partition chứa giá trị bị bỏ qua, từ chối hoặc không được đặc tả. Định nghĩa cụ thể có thể khác nhau giữa các team.

## Coverage
**Coverage item = partition.** Coverage = số partition được ít nhất một test chạm tới / tổng số partition. Muốn 100% phải chạm **cả invalid partition**.

## Ví dụ K3: giá vé theo tuổi (số nguyên)
Đặc tả: 0-5 miễn phí, 6-17 vé trẻ em, 18-59 vé thường, 60-120 vé người cao tuổi, ngoài khoảng thì báo lỗi.

| Partition | Loại | Giá trị đại diện |
|---|---|---|
| ≤ -1 | invalid | -4 |
| 0-5 | valid | 3 |
| 6-17 | valid | 10 |
| 18-59 | valid | 35 |
| 60-120 | valid | 70 |
| ≥ 121 | invalid | 200 |

- Bộ {-4, 3, 35, 70}: 4/6 = **66,7%**.
- Thêm 10 và 200: 6/6 = **100%**.
- Bộ {20, 30, 40, 50}: bốn test nhưng chỉ 1/6 ≈ **16,7%**.

## Nhiều bộ partition: Each Choice
Thêm tham số thanh toán: tiền mặt, thẻ, ví (3 partition). **Each Choice coverage** yêu cầu mỗi partition của **mỗi** bộ xuất hiện ít nhất một lần, không xét tổ hợp. Chỉ tính 4 partition tuổi hợp lệ: cần tối thiểu **max(4, 3) = 4** test, không phải 4 × 3 = 12.

## Mẹo đề thi
- Số test tối thiểu cho Each Choice = số partition của bộ **lớn nhất** (khi ghép tự do được).
- Mỗi test chỉ nên chứa **một** giá trị invalid, tránh lỗi này che lỗi kia.

## Dễ nhầm
- Hai giá trị cùng partition không tăng coverage.
- Quên partition invalid hoặc loại "không phải số" khi đặc tả có nêu.

**LO:** FL-4.2.1 (K3) dùng equivalence partitioning để suy ra test case.
`,
      focus: ['spec', 'ep', 'sut'],
      adds: ['ep'],
      flows: [
        { label: 'Một đại diện mỗi partition', path: ['spec', 'ep', 'sut'], ok: true, note: 'Sáu partition tuổi thì sáu giá trị là đủ 100%.' },
        { label: 'Giá trị invalid bị từ chối', path: ['ep', 'sut'], ok: false, note: 'Tuổi 200 bị chặn đúng như đặc tả: partition invalid cũng phải được test.' },
      ],
    },
    {
      id: 'boundary-value-analysis',
      title: '3. Boundary Value Analysis',
      body: `
## Ý tưởng
**BVA** test ở **biên** của partition, vì developer hay đặt biên lệch lên, lệch xuống hoặc quên hẳn. Chỉ dùng được cho partition **có thứ tự**. **Boundary value** là giá trị nhỏ nhất và lớn nhất của một partition.

## Hai phiên bản
| | 2-value BVA | 3-value BVA |
|---|---|---|
| Với mỗi boundary value lấy | Chính nó + láng giềng gần nhất **bên partition kề** | Chính nó + **cả hai** láng giềng |
| Coverage | boundary value đã test / tổng boundary value | (boundary value và láng giềng đã test) / tổng |
| Độ chặt | Thấp hơn | Chặt hơn |

## Ví dụ K3: số lượng đặt hàng 1-50 (số nguyên)
Ba partition: ≤ 0, 1-50, ≥ 51. Boundary value: **0, 1, 50, 51**.

**2-value:** coverage item = {0, 1, 50, 51}, 4 item.

**3-value:**

| Boundary | Lấy |
|---|---|
| 0 | -1, 0, 1 |
| 1 | 0, 1, 2 |
| 50 | 49, 50, 51 |
| 51 | 50, 51, 52 |

Gộp bỏ trùng: {-1, 0, 1, 2, 49, 50, 51, 52}, 8 item.

Bộ test {1, 50, 51}:
- 2-value: 3/4 = **75%**.
- 3-value: 3/8 = **37,5%**.

## Vì sao 3-value chặt hơn
Đặc tả: cho phép nếu tuổi ≥ 18. Code viết nhầm thành **tuổi == 18**.

| Giá trị | Mong đợi | Code lỗi | Phát hiện? |
|---|---|---|---|
| 17 | chặn | chặn | Không |
| 18 | cho phép | cho phép | Không |
| 19 | cho phép | chặn | **Có** |

2-value chỉ có 17 và 18 nên bỏ sót; 3-value có thêm 19.

## Mẹo đề thi
1. Vẽ trục số, kẻ partition trước.
2. Ghi boundary value của **từng** partition.
3. Với 3-value, liệt kê rồi **xoá trùng** trước khi đếm.
4. Để ý đơn vị nhỏ nhất: tiền lẻ 0,01 thì láng giềng của 100 là 99,99 và 100,01.

## Dễ nhầm
- "< 100" với số nguyên thì biên hợp lệ lớn nhất là **99**.
- BVA không áp dụng cho danh sách không thứ tự (màu sắc, phương thức thanh toán).

**LO:** FL-4.2.2 (K3) dùng boundary value analysis để suy ra test case.
`,
      focus: ['spec', 'bva', 'sut'],
      adds: ['bva'],
      flows: [
        { label: 'Đúng biên hợp lệ 1 và 50', path: ['spec', 'bva', 'sut'], ok: true, note: 'Hệ thống chấp nhận đúng như đặc tả.' },
        { label: 'Vượt biên: 51 bị từ chối', path: ['spec', 'bva', 'sut'], ok: false, note: 'Đây là hành vi đúng. Nếu 51 lọt qua thì biên bị đặt lệch.' },
      ],
    },
    {
      id: 'decision-table',
      title: '4. Decision Table Testing',
      body: `
## Khi nào dùng
Yêu cầu nói rằng **tổ hợp điều kiện** khác nhau cho **kết quả** khác nhau (business rule). Hàng là **condition** và **action**, mỗi cột là một **decision rule**.

| Ký hiệu | Nghĩa |
|---|---|
| T / F | Điều kiện đúng / sai |
| – | Không ảnh hưởng tới kết quả |
| N/A | Tổ hợp không thể xảy ra |
| X / ô trống | Action xảy ra / không xảy ra |

**Limited-entry**: mọi giá trị là đúng/sai. **Extended-entry**: ô có thể mang nhiều giá trị (khoảng số, hạng thành viên...).

## Ví dụ K3
Miễn ship nếu là thành viên **hoặc** đơn ≥ 500k. Mã giảm giá chỉ áp cho thành viên có nhập mã. 3 điều kiện → full table 2³ = **8 cột**.

| | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 |
|---|---|---|---|---|---|---|---|---|
| Thành viên | T | T | T | T | F | F | F | F |
| Đơn ≥ 500k | T | T | F | F | T | T | F | F |
| Có mã | T | F | T | F | T | F | T | F |
| Miễn ship | X | X | X | X | X | X | | |
| Áp mã | X | | X | | | | | |

**Rút gọn** (gộp cột mà một điều kiện không đổi kết quả):

| | M1 | M2 | M3 | M4 |
|---|---|---|---|---|
| Thành viên | T | T | F | F |
| Đơn ≥ 500k | – | – | T | F |
| Có mã | T | F | – | – |
| Miễn ship | X | X | X | |
| Áp mã | X | | | |

## Coverage
**Coverage item = cột khả thi.** Coverage = cột đã chạy / tổng cột khả thi.
Chạy R1, R2, R7: trên full table 3/8 = **37,5%**; trên bảng rút gọn (M1, M2, M4) 3/4 = **75%**.

## Điểm mạnh và giới hạn
Buộc bạn xét mọi tổ hợp, lộ ra **thiếu sót** và **mâu thuẫn** trong yêu cầu. Số cột tăng theo **hàm mũ** (5 điều kiện = 32 cột) → dùng bảng rút gọn hoặc chọn theo rủi ro. Thuật toán rút gọn nằm ngoài syllabus.

## Mẹo đề thi và dễ nhầm
- Đề hỏi "cột nào còn thiếu / mâu thuẫn": bung cột có dấu – ra các tổ hợp con rồi đối chiếu.
- Coverage tính trên cột **khả thi**: cột N/A không nằm trong mẫu số.

**LO:** FL-4.2.3 (K3) dùng decision table testing để suy ra test case.
`,
      focus: ['spec', 'dtable', 'sut'],
      adds: ['dtable'],
      flows: [
        { label: 'Mỗi cột thành ít nhất một test', path: ['spec', 'dtable', 'sut'], ok: true, note: 'Bảng rút gọn 4 cột thì tối thiểu 4 test.' },
        { label: 'Không thành viên nhập mã', path: ['dtable', 'sut'], ok: false, note: 'Mã không được áp dụng: đúng theo rule.' },
      ],
    },
    {
      id: 'state-transition',
      title: '5. State Transition Testing',
      body: `
## Mô hình
**State diagram** mô tả các trạng thái và chuyển trạng thái hợp lệ. Nhãn: **event [guard condition] / action**. **State table** tương đương: hàng là state, cột là event, ô ghi state đích; **ô trống là transition không hợp lệ** (diagram không thể hiện chúng).

## Ví dụ K3: đơn hàng

| State \\ Event | pay | ship | cancel |
|---|---|---|---|
| Mới | Đã trả tiền | | Đã huỷ |
| Đã trả tiền | | Đã giao | Đã huỷ / hoàn tiền |
| Đã giao | | | |
| Đã huỷ | | | |

4 state, 3 event: 12 ô, gồm **4 transition hợp lệ** và **8 không hợp lệ**.

## Ba tiêu chí coverage
| Tiêu chí | Coverage item | Mẫu số ở ví dụ |
|---|---|---|
| All states | Mỗi state | 4 |
| Valid transitions (0-switch) | Mỗi transition hợp lệ | 4 |
| All transitions | Mọi ô trong state table, hợp lệ lẫn không | 12 |

Một test case là **chuỗi event**, thường phủ nhiều transition.

Chạy một test "pay, ship": qua Mới, Đã trả tiền, Đã giao.
- All states: 3/4 = **75%**
- Valid transitions: 2/4 = **50%**
- All transitions: 2/12 ≈ **16,7%**

Số test tối thiểu từ state Mới:
- 100% all states: **2** ("pay, ship" và "cancel").
- 100% valid transitions: **3** ("pay, ship"; "cancel"; "pay, cancel"), vì ba transition đi vào state cuối, mà mỗi test chỉ đi qua được một trong số đó.

## Quan hệ giữa các tiêu chí
- All states **yếu nhất**: đạt được mà chưa chạy hết transition.
- Valid transitions là tiêu chí **dùng nhiều nhất**; đạt 100% thì cũng đạt 100% all states.
- All transitions đạt 100% thì đạt cả hai cái kia; nên là mức tối thiểu cho phần mềm mission-critical và safety-critical.

## Mẹo đề thi và dễ nhầm
- Với transition không hợp lệ: **mỗi test chỉ thử một**, tránh **defect masking** (lỗi này che lỗi kia).
- Đếm ô trống = (số state × số event) - số transition hợp lệ, khi không có guard.
- Test chuỗi phải bắt đầu từ state khởi đầu nếu đề không nói khác.

**LO:** FL-4.2.4 (K3) dùng state transition testing để suy ra test case.
`,
      focus: ['spec', 'state', 'sut'],
      adds: ['state'],
      flows: [
        { label: 'Chuỗi pay rồi ship', path: ['tester', 'state', 'sut'], ok: true, note: 'Một test phủ hai transition hợp lệ.' },
        { label: 'ship khi đơn còn Mới', path: ['tester', 'state', 'sut'], ok: false, note: 'Transition không hợp lệ: hệ thống phải từ chối.' },
      ],
    },
    {
      id: 'statement-testing',
      title: '6. Statement testing và statement coverage',
      body: `
## Định nghĩa
Coverage item là **câu lệnh thực thi được** (executable statement). Mục tiêu là thiết kế test chạy qua các câu lệnh tới khi đạt mức coverage chấp nhận được.

**Statement coverage = số câu lệnh đã chạy / tổng số câu lệnh thực thi được × 100%.**

## Ví dụ

    1  total = price * qty
    2  if total > 1000:
    3      total = total - 100
    4  print(total)

Coi 4 dòng là 4 câu lệnh.

| Test | Dòng chạy | Coverage |
|---|---|---|
| total = 500 | 1, 2, 4 | 3/4 = **75%** |
| total = 1500 | 1, 2, 3, 4 | 4/4 = **100%** |

Một test total = 1500 là đủ 100% statement coverage.

## 100% nói được gì và không nói được gì
Được:
- Mọi câu lệnh đã chạy ít nhất một lần, nên câu lệnh có defect **đã được thực thi** và **có thể** gây failure.

Không được:
- Chạy qua chưa chắc lộ lỗi. Lỗi phụ thuộc dữ liệu vẫn lọt: phép chia chỉ hỏng khi mẫu số bằng 0.

      5  rate = revenue / visitors

  Test visitors = 10 cho 100% dòng này nhưng không phát hiện gì về visitors = 0.
- Không đảm bảo mọi **logic rẽ nhánh** đã được test. Ở ví dụ trên, total = 1500 chưa bao giờ đi đường "không giảm giá".

## Cách làm bài K2
1. Gạch dòng nào chạy với từng test.
2. Hợp các dòng lại (không cộng trùng).
3. Chia cho tổng.

Muốn tìm số test tối thiểu: các nhánh **loại trừ nhau** (if và else) cần test riêng; các khối if **nối tiếp** có thể được phủ chung bởi một test.

## Mẹo đề thi
"Đạt 100% statement coverage nghĩa là gì?" → chọn "mọi câu lệnh thực thi đã chạy ít nhất một lần", loại mọi đáp án kiểu "không còn defect" hay "mọi nhánh đã được test".

## Dễ nhầm
- if không có else: statement coverage 100% chỉ cần đi nhánh đúng.
- Dòng chú thích, dòng trống không phải câu lệnh thực thi.

**LO:** FL-4.3.1 (K2) giải thích statement testing.
`,
      focus: ['code', 'stmt', 'cov'],
      adds: ['stmt', 'cov'],
      flows: [
        { label: 'total = 1500 chạy đủ 4 dòng', path: ['code', 'stmt', 'sut', 'cov'], ok: true, note: 'Báo cáo coverage ghi nhận 100% statement.' },
      ],
    },
    {
      id: 'branch-testing',
      title: '7. Branch testing và branch coverage',
      body: `
## Branch là gì
**Branch** là một lần chuyển điều khiển giữa hai nút trong **control flow graph**. Nó có thể **vô điều kiện** (code chạy thẳng) hoặc **có điều kiện** (kết quả của if, một case của switch, quyết định thoát hay lặp tiếp của vòng lặp).

**Branch coverage = số branch đã chạy / tổng số branch × 100%.**

## Ví dụ

    1  total = price * qty
    2  if total > 1000:
    3      total = total - 100
    4  print(total)

Các branch: 1→2 (vô điều kiện), 2→3 (True), 2→4 (False), 3→4 (vô điều kiện). Tổng **4**.

| Test | Branch đi qua | Branch coverage | Statement coverage |
|---|---|---|---|
| total = 1500 | 1→2, 2→3, 3→4 | 3/4 = 75% | 100% |
| total = 500 | 1→2, 2→4 | 2/4 = 50% | 75% |
| Cả hai | đủ 4 | **100%** | 100% |

## Quan hệ then chốt
**Branch coverage bao hàm (subsumes) statement coverage**: bộ test đạt 100% branch thì chắc chắn đạt 100% statement. **Chiều ngược lại không đúng**, ví dụ total = 1500 ở trên.

## Điều kiện lồng nhau

    if x > 0:
        if y > 0:
            z = 1
    print(z)

- 100% statement: **1** test (x > 0, y > 0).
- 100% branch: **3** test: x ≤ 0; x > 0 và y ≤ 0; x > 0 và y > 0.

## Giới hạn
100% branch coverage vẫn không đảm bảo tìm hết lỗi: có defect chỉ lộ khi đi đúng **một path** cụ thể (tổ hợp nhiều nhánh liên tiếp). Ngoài ra còn các kỹ thuật chặt hơn cho hệ thống an toàn, không thuộc syllabus Foundation.

## Mẹo đề thi
- Tìm số test tối thiểu cho branch: mỗi if phải có cả **True** và **False**, kể cả if không có else.
- Vòng lặp: cần ít nhất một lần vào thân và một lần thoát; một test thường làm được cả hai.

## Dễ nhầm
- "100% statement nên 100% branch" là **sai**.
- Branch coverage không phải path coverage: 2 if nối tiếp có 4 path nhưng 2 test đã có thể phủ hết branch.

**LO:** FL-4.3.2 (K2) giải thích branch testing.
`,
      focus: ['code', 'branch', 'cov'],
      adds: ['branch'],
      flows: [
        { label: 'Đi nhánh True', path: ['code', 'branch', 'sut', 'cov'], ok: true, note: 'Một mình nhánh này cho 100% statement nhưng mới 75% branch.' },
        { label: 'Đi nhánh False', path: ['code', 'branch', 'sut', 'cov'], ok: true, note: 'Thêm test này thì đủ 100% branch.' },
      ],
    },
    {
      id: 'white-box-value',
      title: '8. Giá trị của white-box testing',
      body: `
## Điểm mạnh
White-box xét **toàn bộ phần cài đặt**, nên vẫn tìm được defect ngay cả khi đặc tả **mơ hồ, lỗi thời hoặc thiếu**.

## Điểm yếu
Nếu phần mềm **không cài đặt** một yêu cầu nào đó thì không có code để phủ, nên white-box có thể không phát hiện **defect of omission** (lỗi bỏ sót).

## Dùng cả khi chưa chạy code
Kỹ thuật white-box dùng được trong **static testing**: dry run code, review code chưa sẵn sàng để thực thi, pseudocode, hay logic cấp cao mô hình hoá được bằng control flow graph.

## Đo lường khách quan
Chỉ làm black-box thì **không biết** đã chạy qua bao nhiêu code. White-box coverage cho con số khách quan và chỉ ra chỗ cần thêm test để tăng coverage, qua đó tăng niềm tin vào code.

## Ví dụ: phối hợp hai phía
Yêu cầu: giảm 10% cho sinh viên; giảm 20% cho người trên 65 tuổi. Developer quên quy tắc thứ hai.

| Cách test | Kết quả |
|---|---|
| Chỉ white-box, 100% branch | Mọi nhánh đang có đều chạy đúng, **không thấy** quy tắc bị thiếu |
| Black-box theo yêu cầu | Test người 70 tuổi, không được giảm → **lộ lỗi** |

Trường hợp ngược lại: developer thêm một nhánh ẩn "mã TEST thì miễn phí" không có trong đặc tả. Black-box khó nghĩ ra; branch coverage sẽ chỉ ra có một nhánh chưa ai chạy, buộc team phải xem lại.

## Quy trình thực tế
1. Thiết kế test black-box từ yêu cầu.
2. Chạy kèm công cụ đo coverage.
3. Xem phần code chưa phủ.
4. Bổ sung test, hoặc phát hiện code thừa và câu hỏi còn bỏ ngỏ trong đặc tả.

## Mẹo đề thi
- "Lợi ích của white-box" → phát hiện được khi đặc tả kém; đo coverage khách quan.
- "Hạn chế" → bỏ sót yêu cầu chưa được cài đặt.

## Dễ nhầm
- Coverage cao không đồng nghĩa chất lượng cao: nó nói về **cái đã chạy**, không nói kết quả mong đợi có được kiểm đúng không.
- White-box bổ sung cho black-box, không thay thế.

**LO:** FL-4.3.3 (K2) giải thích giá trị của white-box testing.
`,
      focus: ['code', 'cov', 'spec'],
      adds: [],
      flows: [
        { label: 'Coverage chỉ ra chỗ chưa chạy', path: ['sut', 'cov', 'tester'], ok: true, note: 'Tester bổ sung test cho phần chưa phủ.' },
        { label: 'Tìm yêu cầu bị bỏ sót qua code', path: ['spec', 'code'], ok: false, note: 'Yêu cầu không được cài đặt thì không có dòng code nào để phủ.' },
      ],
    },
    {
      id: 'error-guessing',
      title: '9. Error guessing',
      body: `
## Định nghĩa
**Error guessing** là kỹ thuật **dự đoán** error, defect, failure dựa trên hiểu biết của tester:
- Ứng dụng này từng hoạt động (và hỏng) ra sao.
- Developer hay mắc loại error nào, sinh ra loại defect gì.
- Ứng dụng tương tự đã gặp failure gì.

## Sáu nhóm gợi ý
| Nhóm | Ví dụ tự đặt |
|---|---|
| Input | Họ tên có dấu bị từ chối; thiếu tham số bắt buộc |
| Output | Ngày in ra sai định dạng; tổng tiền sai |
| Logic | Quên trường hợp giỏ hàng rỗng; dùng nhầm toán tử |
| Computation | Làm tròn sai khi tính thuế; lấy nhầm toán hạng |
| Interfaces | Bên gửi đơn vị gram, bên nhận hiểu là kg |
| Data | Biến chưa khởi tạo; sai kiểu dữ liệu |

## Fault attack
Một cách **làm error guessing có phương pháp**:
1. Lập danh sách các error, defect, failure có thể xảy ra (từ kinh nghiệm, dữ liệu defect/failure, hoặc kiến thức chung về cách phần mềm hỏng).
2. Thiết kế test **nhắm thẳng** vào từng mục: phát hiện defect liên quan, phơi bày defect hoặc gây ra failure.

Ví dụ danh sách cho màn hình upload file:

| Khả năng lỗi | Test tấn công |
|---|---|
| Không kiểm dung lượng | Upload file 2 GB |
| Tin vào phần mở rộng | Đổi tên .exe thành .jpg |
| Tên file đặc biệt | Tên dài 300 ký tự, có emoji |
| Bấm hai lần | Nhấn Upload liên tiếp |

## Khi nào phát huy
Bổ sung sau EP, BVA, decision table để tìm những lỗi mà đặc tả không gợi ra. Hiệu quả tỷ lệ với kinh nghiệm của người làm.

## Mẹo đề thi
- Từ khoá: "dựa trên kinh nghiệm về lỗi trước đây", "lập danh sách lỗi có thể rồi viết test" → **error guessing / fault attack**.

## Dễ nhầm
| | Error guessing | Checklist-based |
|---|---|---|
| Danh sách chứa | Lỗi có thể xảy ra | Điều kiện cần kiểm tra |
| Câu điển hình | "Chia cho 0 khi giỏ rỗng?" | "Trường bắt buộc có đánh dấu?" |

**LO:** FL-4.4.1 (K2) giải thích error guessing.
`,
      focus: ['deflist', 'tester', 'sut'],
      adds: ['deflist'],
      flows: [
        { label: 'Fault attack từ lỗi cũ', path: ['deflist', 'tester', 'sut'], ok: true, note: 'Danh sách lỗi cũ định hướng các test tấn công.' },
      ],
    },
    {
      id: 'exploratory-checklist',
      title: '10. Exploratory testing và checklist-based testing',
      body: `
## Exploratory testing
Test được **thiết kế, chạy và đánh giá đồng thời** trong khi tester đang **tìm hiểu** test object. Vừa học, vừa đào sâu, vừa tạo test cho vùng chưa được test.

**Session-based testing** tạo khung cho nó:
| Thành phần | Vai trò |
|---|---|
| Time box | Giới hạn thời gian phiên |
| Test charter | Mục tiêu test, định hướng phiên (có thể coi như test condition cấp cao) |
| Session sheet | Ghi các bước đã làm và phát hiện |
| Debriefing | Trao đổi với stakeholder sau phiên |

Ví dụ charter: "Khám phá chức năng hoàn tiền khi mạng chập chờn, trong 60 phút, để tìm lỗi hoàn hai lần".

**Phù hợp khi** đặc tả ít hoặc kém, áp lực thời gian lớn, hoặc muốn bổ sung cho kỹ thuật hình thức. Hiệu quả hơn khi tester có kinh nghiệm, domain knowledge, óc phân tích, tò mò và sáng tạo. Vẫn **dùng được** EP, BVA... trong phiên.

## Checklist-based testing
Tester thiết kế và chạy test để phủ các test condition trong một **checklist**, xây từ kinh nghiệm, từ điều người dùng quan tâm, hoặc hiểu biết về cách phần mềm hỏng.

**Không nên đưa vào checklist:**
- Mục kiểm tự động được.
- Mục thuộc về **entry criteria** hoặc **exit criteria**.
- Mục quá chung chung ("giao diện ổn chưa?").

Mục nên viết dạng **câu hỏi**, kiểm được **riêng rẽ và trực tiếp**. Checklist hỗ trợ cả functional lẫn non-functional testing.

## Bảo trì checklist
Mục cũ dần kém hiệu quả vì developer đã học cách tránh. Phải **cập nhật định kỳ** theo phân tích defect, thêm mục cho defect nghiêm trọng mới, nhưng tránh để quá dài.

## Đánh đổi
Checklist cấp cao cho phép mỗi người test khác nhau một chút: **coverage rộng hơn** nhưng **khả năng lặp lại kém hơn**.

## Mẹo đề thi và dễ nhầm
- Exploratory **không phải** test tuỳ tiện: có charter, time box, ghi chép.
- "Đặc tả thiếu, sắp deadline" → exploratory.
- "Cần sự nhất quán khi không có test case chi tiết" → checklist-based.

**LO:** FL-4.4.2 (K2) giải thích exploratory testing; FL-4.4.3 (K2) giải thích checklist-based testing.
`,
      focus: ['tester', 'checklist', 'sut'],
      adds: ['checklist'],
      flows: [
        { label: 'Phiên exploratory', path: ['tester', 'sut', 'tester'], ok: true, note: 'Quan sát kết quả rồi quyết định ngay test tiếp theo.' },
        { label: 'Test theo checklist', path: ['checklist', 'tester', 'sut'], ok: true, note: 'Checklist giữ cho việc kiểm tra nhất quán.' },
      ],
    },
    {
      id: 'user-story-ac',
      title: '11. User story và acceptance criteria',
      body: `
## Cộng tác để tránh defect
Các kỹ thuật trước tập trung **phát hiện** defect. Cách tiếp cận cộng tác còn nhắm tới **tránh** defect nhờ trao đổi.

## User story và 3 C
| C | Nghĩa |
|---|---|
| Card | Vật mang story (thẻ giấy, mục trên bảng điện tử) |
| Conversation | Giải thích phần mềm sẽ được dùng thế nào (ghi lại hoặc nói miệng) |
| Confirmation | Acceptance criteria |

Mẫu phổ biến: "Là **[vai trò]**, tôi muốn **[mục tiêu]**, để **[giá trị]**", kèm acceptance criteria.

Viết chung bằng brainstorming, mind mapping... với **ba góc nhìn: business, development, testing** để cả team hiểu giống nhau.

## INVEST
**I**ndependent, **N**egotiable, **V**aluable, **E**stimable, **S**mall, **T**estable. Stakeholder không biết test story thế nào thì có thể story chưa rõ, không thực sự có giá trị với họ, hoặc họ cần được giúp cách test.

## Acceptance criteria
Điều kiện mà phần cài đặt phải thoả để stakeholder chấp nhận; có thể coi là **test condition**. Thường là kết quả của Conversation. Dùng để:
- Xác định phạm vi story.
- Đạt đồng thuận.
- Mô tả cả tình huống **positive và negative**.
- Làm cơ sở cho acceptance testing.
- Lập kế hoạch và ước lượng chính xác.

## Hai định dạng phổ biến
**Scenario-oriented** (Given/When/Then của BDD):

    Given tài khoản còn 100k
    When khách rút 150k
    Then giao dịch bị từ chối và số dư vẫn là 100k

**Rule-oriented** (gạch đầu dòng hoặc bảng input-output):

| Số dư | Số rút | Kết quả |
|---|---|---|
| 100k | 50k | Thành công, còn 50k |
| 100k | 150k | Từ chối |

Định dạng tự chế cũng được, miễn **rõ ràng, không mơ hồ**.

## Mẹo đề thi và dễ nhầm
- Given/When/Then → scenario-oriented. Danh sách kiểm → rule-oriented.
- "Testable" yếu khi tiêu chí viết kiểu "tải nhanh", "dễ dùng" mà không đo được.
- Acceptance criteria không chỉ do tester viết.

**LO:** FL-4.5.1 (K2) giải thích cách viết user story cùng developer và đại diện business; FL-4.5.2 (K2) phân loại cách viết acceptance criteria.
`,
      focus: ['po', 'dev', 'tester', 'story', 'ac'],
      adds: ['zone-collab', 'po', 'dev', 'story', 'ac'],
      flows: [
        { label: 'Business kể nhu cầu', path: ['po', 'story', 'ac'], ok: true, note: 'Card rồi Conversation dẫn tới Confirmation.' },
        { label: 'Dev và tester cùng làm rõ', path: ['dev', 'story', 'tester'], ok: true, note: 'Ba góc nhìn thống nhất trước khi code.' },
        { label: 'Story không test được', path: ['story', 'ac'], ok: false, note: 'Tiêu chí mơ hồ: quay lại trao đổi.' },
      ],
    },
    {
      id: 'atdd',
      title: '12. Acceptance test-driven development (ATDD)',
      body: `
## Định nghĩa
**ATDD** là cách tiếp cận **test-first**: test case được tạo **trước khi** implement user story, bởi những người có góc nhìn khác nhau (khách hàng, developer, tester). Test chạy tay hoặc tự động đều được.

## Các bước
1. **Specification workshop**: team phân tích, thảo luận, viết user story và acceptance criteria; giải quyết chỗ thiếu, mơ hồ, sai.
2. **Tạo test case** (cả team hoặc riêng tester) dựa trên acceptance criteria. Chúng là **ví dụ** về cách phần mềm hoạt động, giúp team làm đúng.
3. Developer implement; nếu test ở định dạng framework hỗ trợ, viết code phụ trợ để tự động hoá. Test trở thành **executable requirement**.

Khi thiết kế, vẫn dùng được các kỹ thuật EP, BVA, decision table, experience-based...

## Thứ tự viết test
| Thứ tự | Loại | Ví dụ "chuyển tiền tối đa 10 triệu/ngày" |
|---|---|---|
| 1 | Positive (đúng luồng, không lỗi) | Chuyển 2 triệu thành công |
| 2 | Negative | Chuyển khi số dư không đủ; chuyển vượt hạn mức |
| 3 | Non-functional | Xử lý xong dưới 3 giây |

## Ví dụ K3: từ tiêu chí ra test
Tiêu chí: số tiền mỗi ngày cộng dồn không quá 10.000.000; số dư phải đủ. Giả sử số dư 50 triệu.

| Test | Tiền điều kiện | Input | Kết quả mong đợi |
|---|---|---|---|
| T1 | Hôm nay chưa chuyển | 2.000.000 | Thành công |
| T2 | Đã chuyển 9.000.000 | 1.000.000 | Thành công (đúng hạn mức) |
| T3 | Đã chuyển 9.000.000 | 1.000.001 | Từ chối |
| T4 | Số dư 100.000 | 200.000 | Từ chối |

## Chất lượng bộ test
- Diễn đạt bằng ngôn ngữ stakeholder hiểu, gồm precondition (nếu có), input, postcondition.
- Phủ **hết** đặc điểm của story, **không vượt** ra ngoài story (acceptance criteria được phép chi tiết hoá).
- **Không** có hai test mô tả cùng một đặc điểm.

## Mẹo đề thi
- Câu hỏi "test nào hợp lệ theo ATDD": loại test kiểm tính năng **không có trong story**.
- Positive trước, rồi negative, rồi non-functional.

## Dễ nhầm
TDD bắt đầu từ unit test của developer; ATDD bắt đầu từ **acceptance criteria** và có cả business tham gia.

**LO:** FL-4.5.3 (K3) dùng ATDD để suy ra test case.
`,
      focus: ['ac', 'atdd', 'sut'],
      adds: ['atdd'],
      flows: [
        { label: 'Tiêu chí thành test trước code', path: ['story', 'ac', 'atdd'], ok: true, note: 'Test có trước khi developer implement.' },
        { label: 'Test tự động chạy trên sản phẩm', path: ['atdd', 'sut'], ok: true, note: 'Ví dụ trở thành executable requirement.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'boundary-bug',
      title: 'Lỗi lệch biên',
      question: 'Đặc tả: đủ 18 tuổi thì được mở tài khoản. Code viết "tuổi > 18". Kỹ thuật nào bắt được?',
      steps: [
        {
          label: 'Chỉ dùng EP',
          failed: [],
          flows: [{ label: 'Thử 10 và 30', path: ['spec', 'ep', 'sut'], ok: true, note: 'Cả hai đều cho kết quả đúng.' }],
          explanation: 'EP đạt 100% với một đại diện mỗi partition mà vẫn không thấy lỗi, vì đại diện nằm giữa partition.',
        },
        {
          label: 'Thêm BVA 2-value',
          failed: [],
          flows: [{ label: 'Thử 18', path: ['spec', 'bva', 'sut'], ok: false, note: 'Mong đợi được mở, thực tế bị chặn: lộ defect.' }],
          explanation: 'Boundary value là 17 và 18. Giá trị 18 cho kết quả sai nên defect lộ ra ngay.',
        },
      ],
    },
    {
      id: 'statement-vs-branch',
      title: '100% statement nhưng chưa đủ',
      question: 'Khối if giảm giá không có else. Đạt 100% statement coverage rồi, còn gì chưa test?',
      steps: [
        {
          label: 'Một test đi nhánh True',
          failed: [],
          flows: [{ label: 'total = 1500', path: ['code', 'stmt', 'sut', 'cov'], ok: true, note: 'Statement 100%, branch 75%.' }],
          explanation: 'Đường bỏ qua khối if chưa bao giờ chạy.',
        },
        {
          label: 'Thêm test đi nhánh False',
          failed: [],
          flows: [{ label: 'total = 500', path: ['code', 'branch', 'sut', 'cov'], ok: true, note: 'Branch đạt 100%.' }],
          explanation: 'Branch coverage bao hàm statement coverage, chiều ngược lại thì không.',
        },
      ],
    },
    {
      id: 'no-spec',
      title: 'Không có đặc tả',
      question: 'Tiếp nhận một tính năng cũ, tài liệu đã mất, mai phải release. Test thế nào?',
      steps: [
        {
          label: 'Có đặc tả',
          failed: [],
          flows: [{ label: 'Black-box bình thường', path: ['spec', 'ep', 'sut'], ok: true, note: 'Suy partition từ đặc tả.' }],
          explanation: 'Đặc tả cho biết kết quả mong đợi.',
        },
        {
          label: 'Mất đặc tả',
          failed: ['spec'],
          flows: [
            { label: 'Phiên exploratory', path: ['tester', 'sut', 'tester'], ok: true, note: 'Học hệ thống trong khi test, theo charter và time box.' },
            { label: 'Fault attack', path: ['deflist', 'tester', 'sut'], ok: true, note: 'Nhắm vào các lỗi từng gặp.' },
          ],
          explanation: 'Experience-based test phát huy khi đặc tả kém và thời gian gấp. White-box cũng giúp xem phần nào chưa được chạy.',
        },
      ],
    },
    {
      id: 'invalid-transition',
      title: 'Transition không hợp lệ',
      question: 'Đã đạt 100% valid transitions coverage mà khách vẫn nhận được hàng dù chưa trả tiền. Vì sao?',
      steps: [
        {
          label: 'Valid transitions',
          failed: [],
          flows: [{ label: 'pay rồi ship', path: ['tester', 'state', 'sut'], ok: true, note: 'Mọi đường hợp lệ đều đúng.' }],
          explanation: 'Tiêu chí này không bao giờ thử event sai trạng thái.',
        },
        {
          label: 'All transitions',
          failed: [],
          flows: [{ label: 'ship khi còn Mới', path: ['tester', 'state', 'sut'], ok: false, note: 'Phải bị từ chối; nếu hệ thống vẫn giao thì đó là defect.' }],
          explanation: 'All transitions coverage buộc thử cả ô trống trong state table, mỗi test một transition không hợp lệ.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'techniques-q1',
      domain: 4,
      stem: 'Một tester thiết kế test bằng cách đọc control flow của một hàm tính phí để đảm bảo mọi nhánh được chạy. Phát biểu nào đúng về kỹ thuật đang dùng?',
      options: [
        'White-box, và test vẫn nguyên giá trị khi cấu trúc code thay đổi hoàn toàn',
        'Black-box, vì tester chỉ quan sát kết quả đầu ra',
        'White-box, và test chỉ tạo được sau khi có design hoặc code',
        'Experience-based, vì cần hiểu cách developer làm việc',
      ],
      answer: [2],
      why: [
        'Đặc điểm "không phụ thuộc cài đặt" là của black-box.',
        'Tester dựa vào cấu trúc bên trong, không chỉ hành vi đặc tả.',
        'Kỹ thuật dựa trên cấu trúc nên phải có design hoặc code trước.',
        'Nguồn của test là control flow, không phải kinh nghiệm.',
      ],
    },
    {
      id: 'techniques-q2',
      domain: 4,
      stem: 'Phí gửi xe theo số giờ (số nguyên): 1-2 giờ giá A, 3-8 giờ giá B, 9-24 giờ giá C; dưới 1 hoặc trên 24 giờ báo lỗi. Bộ test {1, 2, 5, 30} đạt bao nhiêu EP coverage?',
      options: [
        '60%',
        '100%',
        '75%',
        '80%',
      ],
      answer: [0],
      why: [
        'Có 5 partition (≤0, 1-2, 3-8, 9-24, ≥25); phủ được 1-2, 3-8, ≥25: 3/5.',
        'Chưa phủ 9-24 và ≤0.',
        '75% ứng với mẫu số 4, bỏ sót một partition invalid.',
        'Sẽ là 80% nếu phủ 4 partition, nhưng 1 và 2 cùng một partition.',
      ],
    },
    {
      id: 'techniques-q3',
      domain: 4,
      stem: 'Form đặt bàn có hai tham số: khu vực (trong nhà, sân vườn, phòng riêng) và loại đặt (bữa trưa, bữa tối, tiệc sinh nhật, họp, khác). Mọi tổ hợp đều hợp lệ. Cần tối thiểu bao nhiêu test case để đạt 100% Each Choice coverage?',
      options: [
        '3',
        '5',
        '15',
        '8',
      ],
      answer: [1],
      why: [
        '3 chỉ đủ cho khu vực, còn 2 loại đặt chưa được phủ.',
        'Lấy bộ lớn nhất: 5 test, mỗi test một loại đặt và ghép luân phiên khu vực.',
        '3 × 5 = 15 là phủ mọi tổ hợp, Each Choice không yêu cầu.',
        '3 + 5 = 8 là khi mỗi test chỉ phủ một partition, trong khi một test phủ được cả hai tham số.',
      ],
    },
    {
      id: 'techniques-q4',
      domain: 4,
      stem: 'Ô "số hành khách" nhận số nguyên từ 2 đến 9, còn lại bị từ chối. Bộ giá trị nào đạt 100% coverage với 2-value BVA bằng ít giá trị nhất?',
      options: [
        '2, 9',
        '0, 5, 12',
        '1, 2, 9, 10',
        '1, 2, 3, 8, 9, 10',
      ],
      answer: [2],
      why: [
        'Thiếu boundary value của hai partition invalid: chỉ 50%.',
        'Không có giá trị nào là biên.',
        'Boundary value là 1, 2, 9, 10: đúng bốn coverage item.',
        'Đủ nhưng thừa 3 và 8, đó là phần thêm của 3-value.',
      ],
    },
    {
      id: 'techniques-q5',
      domain: 4,
      stem: 'Điểm thi là số nguyên 0-100; từ 50 trở lên là đạt; ngoài 0-100 bị từ chối. Theo 3-value BVA có bao nhiêu coverage item?',
      options: [
        '12',
        '18',
        '6',
        '10',
      ],
      answer: [0],
      why: [
        'Sáu biên -1, 0, 49, 50, 100, 101 và láng giềng gộp lại: {-2,-1,0,1}, {48,49,50,51}, {99,100,101,102} = 12.',
        '18 là 6 × 3 mà chưa loại giá trị trùng.',
        '6 là số item của 2-value BVA (-1, 0, 49, 50, 100, 101).',
        'Đếm thiếu: ba cụm biên mỗi cụm có 4 giá trị.',
      ],
    },
    {
      id: 'techniques-q6',
      domain: 4,
      stem: 'Giảm giá áp dụng cho đơn từ 200 đến 999 (đơn vị nghìn, số nguyên). Đã chạy các giá trị 199, 200, 500, 999. Coverage theo 2-value BVA là bao nhiêu?',
      options: [
        '100%',
        '60%',
        '75%',
        '50%',
      ],
      answer: [2],
      why: [
        'Còn thiếu 1000.',
        '3/5 là tính nhầm 500 vào tổng số item.',
        'Biên là 199, 200, 999, 1000; đã chạm 3 (500 không phải biên): 3/4.',
        '50% sẽ đúng nếu chỉ chạm 2 trong 4 biên.',
      ],
    },
    {
      id: 'techniques-q7',
      domain: 4,
      stem: 'Bảng quyết định vay tiền. R1: có việc làm = T, nợ xấu = F → duyệt. R2: có việc làm = T, nợ xấu = T → từ chối. R3: có việc làm = F, nợ xấu = – → từ chối. Bộ test nào đạt 100% decision table coverage trên bảng này?',
      options: [
        '(có việc, không nợ), (có việc, nợ xấu)',
        '(có việc, không nợ), (có việc, nợ xấu), (không việc, nợ xấu)',
        '(có việc, nợ xấu), (không việc, nợ xấu), (không việc, không nợ)',
        '(có việc, không nợ), (không việc, không nợ), (không việc, nợ xấu)',
      ],
      answer: [1],
      why: [
        'Thiếu R3.',
        'Mỗi cột R1, R2, R3 có một test.',
        'Phủ R2 và R3, thiếu R1.',
        'Phủ R1 và R3 hai lần, thiếu R2.',
      ],
    },
    {
      id: 'techniques-q8',
      domain: 4,
      stem: 'Ba điều kiện boolean: "đã đăng nhập", "là hội viên vàng", "giỏ > 1 triệu". Hội viên vàng bắt buộc phải đăng nhập. Sau khi xoá các cột không khả thi (chưa rút gọn), còn bao nhiêu cột?',
      options: [
        '4',
        '8',
        '6',
        '5',
      ],
      answer: [2],
      why: [
        '4 là số tổ hợp khi bỏ hẳn một điều kiện.',
        '8 là bảng đầy đủ, chưa loại cột không khả thi.',
        '8 cột trừ 2 cột (chưa đăng nhập, là hội viên vàng, với giỏ T hoặc F).',
        'Cột không khả thi đi theo cặp do điều kiện thứ ba, nên bỏ đúng 2.',
      ],
    },
    {
      id: 'techniques-q9',
      domain: 4,
      stem: 'Tiếp bảng 6 cột khả thi ở tình huống: điều kiện "đã đăng nhập", "hội viên vàng" (đòi hỏi đăng nhập), "giỏ > 1 triệu". Đã test: (T,T,T), (T,F,F), (F,F,F). Coverage là bao nhiêu?',
      options: [
        '37,5%',
        '50%',
        '33,3%',
        '100%',
      ],
      answer: [1],
      why: [
        '3/8 dùng mẫu số gồm cả cột không khả thi.',
        '3 cột đã chạy trên 6 cột khả thi.',
        '2/6 là đếm thiếu một test.',
        'Còn (T,T,F), (T,F,T), (F,F,T) chưa chạy.',
      ],
    },
    {
      id: 'techniques-q10',
      domain: 4,
      stem: 'Cửa tự động: Đóng --cảm biến--> Đang mở; Đang mở --mở hết--> Mở; Mở --hết giờ--> Đang đóng; Đang đóng --đóng hết--> Đóng; Đang đóng --cảm biến--> Đang mở. Bắt đầu ở Đóng, chuỗi ngắn nhất đạt 100% valid transitions coverage có bao nhiêu event?',
      options: [
        '7',
        '4',
        '10',
        '5',
      ],
      answer: [0],
      why: [
        'cảm biến, mở hết, hết giờ, cảm biến (đảo chiều), mở hết, hết giờ, đóng hết = 7.',
        '4 event chỉ đi hết một vòng, bỏ transition đảo chiều.',
        '10 thừa; 7 đã phủ đủ 5 transition.',
        '5 transition nhưng không đi được cả hai đường rời "Đang đóng" trong một vòng.',
      ],
    },
    {
      id: 'techniques-q11',
      domain: 4,
      stem: 'State table có 3 state, 4 event, trong đó 5 ô là transition hợp lệ (không có guard). Test đã chạy 4 transition hợp lệ và thử 2 transition không hợp lệ. All transitions coverage là?',
      options: [
        '28,6%',
        '80%',
        '33,3%',
        '50%',
      ],
      answer: [3],
      why: [
        '2/7 chỉ tính transition không hợp lệ.',
        '4/5 là valid transitions coverage.',
        '4/12 quên 2 lần thử transition không hợp lệ.',
        'Tổng 3 × 4 = 12 ô; đã chạy hoặc thử 6: 6/12.',
      ],
    },
    {
      id: 'techniques-q12',
      domain: 4,
      stem: 'Chọn HAI phát biểu đúng về các tiêu chí coverage của state transition testing.',
      options: [
        'Nên thử mỗi transition không hợp lệ trong một test riêng để tránh defect masking',
        'Một test case chỉ được phủ đúng một transition hợp lệ',
        'Đạt 100% valid transitions thì chắc chắn đạt 100% all states',
        'Đạt 100% all states thì chắc chắn đạt 100% valid transitions',
        'State diagram thể hiện transition không hợp lệ rõ hơn state table',
      ],
      answer: [0, 2],
      why: [
        'Tránh việc một lỗi che mất lỗi khác.',
        'Một test case thường phủ nhiều transition.',
        'Chạy hết transition hợp lệ thì đã đi qua mọi state.',
        'All states yếu hơn, thường đạt được mà chưa chạy hết transition.',
        'Ngược lại: state table có ô trống cho transition không hợp lệ.',
      ],
    },
    {
      id: 'techniques-q13',
      domain: 4,
      stem: 'Đoạn code (5 dòng đều là câu lệnh thực thi): 1) s = 0; 2) if age >= 60:; 3) s = 30 (trong if); 4) log("senior") (trong if); 5) print(s). Chỉ chạy test age = 25. Statement coverage là?',
      options: [
        '40%',
        '60%',
        '100%',
        '50%',
      ],
      answer: [1],
      why: [
        'Dòng if cũng được thực thi, nên có 3 dòng chứ không phải 2.',
        'Chạy dòng 1, 2, 5: 3/5.',
        'Dòng 3 và 4 không chạy.',
        '50% là con số của nhánh if, không phải tỷ lệ câu lệnh.',
      ],
    },
    {
      id: 'techniques-q14',
      domain: 4,
      stem: 'Code: "if a > 0: if b > 0: c = 1", sau đó "print(c)" nằm ngoài cả hai if. Số test tối thiểu cho 100% statement coverage và 100% branch coverage lần lượt là?',
      options: [
        '2 và 3',
        '1 và 2',
        '3 và 3',
        '1 và 3',
      ],
      answer: [3],
      why: [
        'Một test đã đủ cho statement.',
        'Hai test không thể vừa đi True/True, a False và b False.',
        'Statement không cần tới 3 test.',
        'Một test a>0, b>0 chạy mọi lệnh; branch cần thêm a≤0 và (a>0, b≤0).',
      ],
    },
    {
      id: 'techniques-q15',
      domain: 4,
      stem: 'Hàm đạt 100% branch coverage. Kết luận nào chắc chắn đúng?',
      options: [
        'Mọi path qua hàm đã được thực thi',
        'Mọi yêu cầu của hàm đã được cài đặt đúng',
        'Hàm không còn defect nào nữa',
        'Mọi câu lệnh thực thi trong hàm đã chạy',
      ],
      answer: [3],
      why: [
        'Phủ branch không đồng nghĩa phủ mọi tổ hợp nhánh (path).',
        'Yêu cầu bị bỏ sót không có code để phủ.',
        'Lỗi phụ thuộc dữ liệu vẫn có thể lọt.',
        'Branch coverage bao hàm statement coverage.',
      ],
    },
    {
      id: 'techniques-q16',
      domain: 4,
      stem: 'Đặc tả của một module đã lỗi thời và thiếu nhiều chỗ. Lợi ích nào của white-box testing đáng kể nhất ở đây?',
      options: [
        'Không cần biết gì về cấu trúc bên trong của module',
        'Thay thế hoàn toàn các kỹ thuật black-box về sau',
        'Dựa trên chính phần cài đặt nên vẫn tìm được defect',
        'Phát hiện chắc chắn các yêu cầu chưa được cài đặt',
      ],
      answer: [2],
      why: [
        'White-box cần cấu trúc bên trong.',
        'Hai nhóm bổ sung cho nhau.',
        'White-box xét toàn bộ cài đặt, không phụ thuộc chất lượng đặc tả.',
        'Đây chính là điểm yếu của white-box.',
      ],
    },
    {
      id: 'techniques-q17',
      domain: 4,
      stem: 'Tester gom các defect từng gặp ở những màn hình thanh toán trước đây thành danh sách, rồi viết test nhắm vào từng mục. Đây là gì?',
      options: [
        'Fault attack, một dạng error guessing',
        'Exploratory testing theo phiên',
        'Acceptance test-driven development',
        'Equivalence partitioning',
      ],
      answer: [0],
      why: [
        'Lập danh sách lỗi có thể rồi thiết kế test để phơi bày chúng.',
        'Exploratory thiết kế và chạy đồng thời, không nhất thiết có danh sách lỗi trước.',
        'ATDD đi từ acceptance criteria trước khi code.',
        'EP chia dữ liệu thành partition.',
      ],
    },
    {
      id: 'techniques-q18',
      domain: 4,
      stem: 'Chọn HAI đặc điểm của exploratory testing thực hiện theo session-based testing.',
      options: [
        'Mọi test case chi tiết phải được duyệt trước khi phiên bắt đầu',
        'Phiên được giới hạn thời gian và định hướng bằng test charter',
        'Không được dùng kỹ thuật khác như equivalence partitioning',
        'Sau phiên thường có debriefing với các stakeholder quan tâm',
        'Chỉ phù hợp khi đã có đặc tả đầy đủ và chi tiết',
      ],
      answer: [1, 3],
      why: [
        'Test được thiết kế ngay trong lúc chạy.',
        'Time box và charter là khung của session-based testing.',
        'Vẫn có thể kết hợp các kỹ thuật khác.',
        'Debriefing để trao đổi kết quả phiên.',
        'Ngược lại, rất hữu ích khi đặc tả ít hoặc kém.',
      ],
    },
    {
      id: 'techniques-q19',
      domain: 4,
      stem: 'Mục nào phù hợp nhất để đưa vào checklist của checklist-based testing?',
      options: [
        'Code có đúng quy ước đặt tên mà linter đang kiểm không?',
        'Thông báo lỗi có cho người dùng biết cách sửa không?',
        'Giao diện nhìn chung có ổn không?',
        'Build đã được bàn giao đủ để bắt đầu test chưa?',
      ],
      answer: [1],
      why: [
        'Việc kiểm tự động được thì không nên nằm trong checklist.',
        'Cụ thể, kiểm riêng được và cần con người đánh giá.',
        'Quá chung chung, không kiểm trực tiếp được.',
        'Đây là entry criteria.',
      ],
    },
    {
      id: 'techniques-q20',
      domain: 4,
      stem: 'Trong mô hình 3 C của user story, buổi trao đổi để thống nhất cách tính năng được dùng và các acceptance criteria lần lượt ứng với?',
      options: [
        'Confirmation và Card',
        'Conversation và Card',
        'Card và Conversation',
        'Conversation và Confirmation',
      ],
      answer: [3],
      why: [
        'Đảo ngược ý nghĩa.',
        'Card không phải acceptance criteria.',
        'Card là vật mang story, không phải buổi trao đổi.',
        'Conversation là trao đổi; Confirmation là acceptance criteria.',
      ],
    },
    {
      id: 'techniques-q21',
      domain: 4,
      stem: 'Chọn HAI cách viết acceptance criteria thuộc định dạng rule-oriented.',
      options: [
        'Card ghi "Là khách, tôi muốn thanh toán để nhận hàng"',
        'Danh sách gạch đầu dòng các quy tắc cần kiểm của tính năng',
        'Kịch bản kể từng bước theo ngữ cảnh, hành động, kết quả',
        'Given giỏ trống, When bấm thanh toán, Then hiện cảnh báo',
        'Bảng ánh xạ từng giá trị input sang output mong đợi',
      ],
      answer: [1, 4],
      why: [
        'Đây là phần mô tả user story, không phải tiêu chí.',
        'Danh sách quy tắc là rule-oriented.',
        'Đây là scenario-oriented.',
        'Given/When/Then là scenario-oriented.',
        'Bảng input-output là rule-oriented.',
      ],
    },
    {
      id: 'techniques-q22',
      domain: 4,
      stem: 'User story: "Là độc giả, tôi muốn gia hạn sách online". Tiêu chí: gia hạn tối đa 2 lần; không gia hạn sách đã có người đặt trước. Theo ATDD, test nào KHÔNG nên nằm trong bộ test của story này?',
      options: [
        'Thủ thư nhập thêm một đầu sách mới vào danh mục',
        'Gia hạn lần thứ ba cho cùng một cuốn thì bị từ chối',
        'Gia hạn cuốn đang có người đặt trước thì bị từ chối',
        'Gia hạn lần đầu một cuốn không ai đặt trước thì thành công',
      ],
      answer: [0],
      why: [
        'Vượt ra ngoài phạm vi user story.',
        'Test negative bám đúng tiêu chí số lần.',
        'Test negative bám đúng tiêu chí đặt trước.',
        'Đây là test positive cơ bản, nên viết đầu tiên.',
      ],
    },
  ],
};
