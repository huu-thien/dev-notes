=== what-is-testing | 1. Testing là gì và test objective
Phần mềm sai thì mất tiền, mất thời gian, mất uy tín, nặng hơn là gây hại cho người. Testing là cách ta **biết trước** phần mềm sai ở đâu và còn rủi ro gì, trước khi người dùng biết hộ.

Theo ISO/IEC/IEEE 29119-1, software testing là tập hợp các hoạt động nhằm **tìm defect** và **đánh giá chất lượng** của các work product. Thứ đem ra kiểm gọi là **test object**. Test object không nhất thiết là phần mềm đang chạy: một tài liệu requirement hay một bản thiết kế cũng là test object.

## Testing rộng hơn "chạy thử"

Người ngoài nghề hay nghĩ testing là bấm thử rồi xem kết quả. Đó mới là test execution, một mắt xích. Trước nó còn phải lên kế hoạch, phân tích xem cần kiểm cái gì, thiết kế test case, chuẩn bị dữ liệu và môi trường; sau nó còn báo cáo và đúc kết. Tất cả phải khớp với vòng đời phát triển của dự án.

Ngộ nhận thứ hai: testing chỉ để kiểm phần mềm đúng spec. Spec cũng do người viết và cũng có thể sai. Vì vậy testing gồm hai việc:

| | Verification | Validation |
|---|---|---|
| Câu hỏi | Làm **đúng cách** chưa (do it right)? | Làm **đúng thứ** cần làm chưa (do the right thing)? |
| Đối chiếu với | Requirement, tài liệu đã ghi | Nhu cầu và kỳ vọng thật của người dùng |
| Ví dụ | Màn đặt vé hiển thị giá bằng USD đúng như spec | Khách ở Việt Nam cần thấy giá VND mới quyết định mua được |

Ví dụ trên cho thấy có thể verification đạt mà validation trượt.

## Static và dynamic

- **Dynamic testing**: phải chạy phần mềm.
- **Static testing**: không chạy, gồm **review** (người đọc) và **static analysis** (công cụ phân tích).

Testing có dùng công cụ, nhưng phần chính vẫn là việc trí óc: phân tích, tư duy phản biện, nhìn cả hệ thống.

## Chín test objective

| Objective | Ví dụ | Hay gắn với |
|---|---|---|
| Đánh giá work product: requirement, user story, design, code | Đọc story trước sprint | Review |
| Gây failure và tìm defect | Nhập số âm vào ô số lượng | Mọi giai đoạn |
| Đảm bảo độ phủ cần thiết cho test object | Phủ hết các luồng thanh toán | Test execution |
| Giảm mức rủi ro do chất lượng kém | Test kỹ module tính lãi | Mọi giai đoạn |
| Verify requirement đã được đáp ứng | Đối chiếu từng AC | Mọi giai đoạn |
| Verify tuân thủ hợp đồng, luật, quy định | Kiểm yêu cầu bảo vệ dữ liệu cá nhân | Mọi giai đoạn |
| Cung cấp thông tin để stakeholder quyết định | Báo cáo trước ngày release | Smoke test, vòng test cuối |
| Xây dựng niềm tin vào chất lượng | Bộ test chính chạy xanh | Acceptance test |
| Validate sản phẩm đầy đủ và hoạt động như mong đợi | UAT với người dùng thật | Acceptance test |

Objective **thay đổi theo context**: đang test work product nào, ở test level nào, rủi ro gì, dùng SDLC nào, và yếu tố kinh doanh (cạnh tranh, time to market). Cùng một sản phẩm, component test nhắm vào tìm defect, còn acceptance test nhắm vào xác nhận sẵn sàng đưa vào dùng.

## Khi làm đề

Câu "đâu là test objective điển hình": loại ngay các lựa chọn **sửa lỗi** (đó là debugging), **chứng minh phần mềm không còn lỗi** (không làm được) và **cải tiến quy trình phát triển** (việc của QA).


=== testing-debugging | 2. Testing và debugging
Hai việc này hay do cùng một developer làm trong vài phút, nên dễ bị coi là một. Chúng khác nhau ở mục đích: **testing cho biết có vấn đề**, **debugging đi sửa vấn đề đó**.

- Dynamic testing **gây ra failure** (hành vi sai nhìn thấy được). Failure là triệu chứng của một defect nằm đâu đó.
- Static testing **nhìn thẳng vào defect** trong work product, không cần failure nào xảy ra.

## Debugging sau dynamic testing

1. **Reproduction**: tái hiện failure một cách ổn định.
2. **Diagnosis**: tìm ra defect gây ra nó (lần theo log, đặt breakpoint, thu hẹp dần).
3. **Fixing**: sửa hoặc loại bỏ nguyên nhân.

Sau đó testing quay lại:

| Loại test | Trả lời câu hỏi | Ví dụ |
|---|---|---|
| Confirmation testing | Lỗi đó đã hết chưa? | Chạy lại đúng test case vừa fail |
| Regression testing | Bản sửa có làm hỏng chỗ khác không? | Chạy bộ test của các chức năng liên quan |

Confirmation testing nên do chính người đã phát hiện lỗi thực hiện.

## Debugging sau static testing

Reviewer đã chỉ đúng defect (dòng code, câu requirement), nên **không cần tái hiện, không cần chẩn đoán**: chỉ việc sửa. Đây là một trong những lý do static testing rẻ.

## Một vòng đầy đủ

Tester đặt 0 vé thì hệ thống vẫn tạo đơn → ghi defect report → developer tái hiện, thấy điều kiện kiểm tra viết là `qty >= 0` → sửa thành `qty > 0` → tester chạy lại test "0 vé" (confirmation) → chạy tiếp các test đặt 1 vé, nhiều vé, hủy đơn (regression).

## Khi làm đề

Gặp các động từ *reproduce, diagnose, fix* thì đó là **debugging**. Gặp *trigger failure, evaluate, verify* thì đó là **testing**.


=== why-testing-qa | 3. Vì sao cần testing; testing và QA
## Testing đóng góp gì cho thành công

- **Chất lượng cao hơn một cách gián tiếp**: testing tìm ra defect với chi phí chấp nhận được, defect được sửa thì test object tốt lên. Bản thân việc test không làm phần mềm tốt lên.
- **Cơ sở để quyết định**: có nên sang giai đoạn sau, có nên release.
- **Đại diện cho người dùng** trong dự án: người dùng không ngồi cùng đội, tester là người soi sản phẩm bằng con mắt của họ.
- **Đáp ứng yêu cầu bắt buộc**: hợp đồng, pháp lý, tiêu chuẩn ngành.

## Chi phí sửa lỗi theo thời điểm

Một chỗ hiểu sai requirement, nếu bắt được khi đang viết story thì chỉ sửa vài câu chữ. Nếu để tới khi code xong thì phải sửa thiết kế, code, test. Lọt tới production thì thêm dữ liệu sai cần dọn, khách hàng cần xin lỗi, bản vá khẩn. Đường chi phí **tăng rất nhanh** theo thứ tự requirement → design → coding → test → vận hành.

## QA khác testing

| | Quality Assurance (QA) | Testing (một dạng Quality Control) |
|---|---|---|
| Hướng tới | **Quy trình** | **Sản phẩm** |
| Tính chất | **Phòng ngừa** | **Sửa chữa** (corrective) |
| Việc làm | Xây và tuân theo quy trình tốt, đào tạo, đo lường, cải tiến | Review, thiết kế và chạy test |
| Giả định | Quy trình tốt và được theo đúng thì sinh ra sản phẩm tốt | Sản phẩm vẫn có thể lỗi, phải kiểm |

Cả hai đều nằm trong quality management. QA là việc của **mọi người** trong dự án, không phải tên gọi khác của đội tester (dù nhiều công ty đặt chức danh như vậy).

Kết quả test được cả hai dùng: testing dùng để sửa sản phẩm, QA dùng làm phản hồi về quy trình (ví dụ: lỗi tính tiền tăng liên tục thì quy trình phân tích requirement có vấn đề).

## Phân loại nhanh

| Tình huống | Là gì |
|---|---|
| Tổ chức đào tạo secure coding cho team | QA |
| Chạy test tìm lỗi đăng nhập | Testing |
| Retrospective đổi cách viết acceptance criteria | QA |
| Review đoạn code tìm lỗi chia cho 0 | Testing (static) |


=== error-defect-failure | 4. Error, defect, failure và root cause
Ba từ này tiếng Việt hay dịch chung là "lỗi", nhưng đề thi phân biệt rất chặt.

```mermaid
flowchart LR
  R["Root cause"] --> E["ERROR (mistake)<br/>con người làm sai"] --> D["DEFECT (bug, fault)<br/>chỗ sai trong tài liệu, code"] -->|code được thực thi| F["FAILURE<br/>hệ thống chạy sai"]
```

| Thuật ngữ | Nằm ở đâu | Ví dụ |
|---|---|---|
| Error | Đầu người làm | Developer tưởng "dưới 18" bao gồm cả 18 |
| Defect | Work product | Code viết `age <= 18` |
| Failure | Lúc chạy | Khách 18 tuổi bị từ chối mua vé người lớn |
| Root cause | Lý do sâu khiến error xảy ra | Story không nêu rõ biên tuổi, không ai review |

## Vì sao người ta mắc error

Áp lực thời gian, thiếu đào tạo hoặc thiếu kinh nghiệm, mệt mỏi, công nghệ lạ, hệ thống và tương tác quá phức tạp, truyền đạt không rõ.

## Ba điều hay bị gài trong đề

- Defect có thể nằm trong **tài liệu** (requirement, design), trong **test script**, trong **build file**, không riêng code. Defect ở giai đoạn sớm nếu không bắt được sẽ sinh defect ở giai đoạn sau.
- **Không phải defect nào cũng gây failure**. Có defect chỉ lộ ra với một dữ liệu hiếm, có defect không bao giờ lộ.
- **Không phải failure nào cũng do defect**: điều kiện môi trường (bức xạ, từ trường làm sai firmware, hạ tầng hỏng) cũng gây failure.

## Root cause analysis

Root cause là lý do nền tảng khiến vấn đề xảy ra, tìm được bằng cách phân tích khi có failure hoặc defect. Ích lợi: xử lý được root cause thì **ngăn cả một loạt** defect tương tự, không chỉ sửa một con.

Ví dụ hỏi "vì sao" liên tiếp: tiền lãi sai → công thức thiếu năm nhuận → developer không biết quy tắc → requirement chỉ ghi "tính theo năm" → **không có bước review requirement với người làm nghiệp vụ**. Sửa dòng cuối thì các hiểu nhầm nghiệp vụ khác cũng giảm.

## Cách làm câu phân loại

Hỏi lần lượt: *Đây là việc con người làm?* → error. *Đây là chỗ sai đang nằm trong một sản phẩm?* → defect. *Đây là hành vi sai nhìn thấy khi chạy?* → failure.


=== seven-principles | 5. Bảy nguyên tắc kiểm thử
| # | Nguyên tắc | Ý chính |
|---|---|---|
| 1 | Testing shows the presence, not the absence of defects | Chứng minh được là **có** lỗi, không chứng minh được là **hết** lỗi |
| 2 | Exhaustive testing is impossible | Không thể thử mọi tổ hợp input và precondition, trừ bài toán tầm thường |
| 3 | Early testing saves time and money | Bắt đầu static và dynamic testing càng sớm càng tốt |
| 4 | Defects cluster together | Phần lớn lỗi nằm trong một số ít module |
| 5 | Tests wear out | Chạy mãi bộ test cũ thì không tìm ra lỗi mới |
| 6 | Testing is context dependent | Không có một cách test đúng cho mọi nơi |
| 7 | Absence-of-defects fallacy | Hết lỗi không có nghĩa là sản phẩm dùng được |

## Từng nguyên tắc dẫn tới việc gì

**1. Chỉ thấy được sự hiện diện.** Test làm giảm xác suất còn defect ẩn, nhưng không tìm thấy lỗi không phải là bằng chứng phần mềm đúng. Trong báo cáo đừng viết "hệ thống không còn lỗi".

**2. Không thể test hết.** Một form có 10 ô, mỗi ô 10 giá trị đã là 10 tỷ tổ hợp. Phải chọn: dùng test technique, ưu tiên theo rủi ro.

**3. Test sớm.** Lỗi bị bắt sớm không kịp sinh ra lỗi con ở bước sau. Đây là gốc của shift left.

**4. Lỗi tụ cụm.** Một vài module (thường là chỗ phức tạp, đổi nhiều, viết gấp) chứa đa số lỗi, giống biểu đồ Pareto. Dùng các cụm dự đoán hoặc quan sát được để làm risk-based testing.

**5. Test bị mòn.** Lặp lại mãi thì hết tác dụng phát hiện lỗi mới. Cách xử lý: sửa test, đổi test data, viết thêm test. Ngoại lệ cần nhớ: trong **automated regression testing**, chạy lặp lại chính là giá trị, vì mục đích là phát hiện thứ vừa bị làm hỏng.

**6. Phụ thuộc ngữ cảnh.** Phần mềm điều khiển thiết bị y tế cần tài liệu, độ phủ, truy vết chặt; một trang sự kiện dùng một tuần thì không.

**7. Ngộ nhận "hết lỗi là xong".** Kiểm đủ mọi requirement và sửa hết lỗi vẫn có thể ra một sản phẩm không đáp ứng nhu cầu người dùng, khó dùng, thua đối thủ. Cần cả validation.

## Nhận diện trong tình huống

| Câu trong đề | Nguyên tắc |
|---|---|
| "Bộ regression xanh mãi mà khách vẫn gặp lỗi mới" | Tests wear out |
| "Giao đúng hạn, pass 100%, người dùng không chịu dùng" | Absence-of-defects fallacy |
| "Sếp yêu cầu test mọi tổ hợp trước khi release" | Exhaustive testing is impossible |
| "80% bug nằm ở module thanh toán" | Defects cluster together |
| "Test ngân hàng khác test game" | Context dependent |

## Một mẹo chọn đáp án

Đáp án chứa từ tuyệt đối (*all, only, must, prove, full*) thường sai; đáp án mềm (*can, may, should*) thường đúng hơn. Chỉ dùng khi đã hết cách suy luận.


=== activities-testware | 6. Test activity và testware
Test process là tập các nhóm activity. Vẽ thành chuỗi cho dễ nhớ, nhưng thực tế chúng **lặp lại** hoặc **chạy song song**, nhất là khi phát triển theo sprint.

```mermaid
flowchart TB
  subgraph MC["monitoring & control (suốt quá trình)"]
    direction TB
    subgraph R1["Chuẩn bị"]
      direction LR
      P["planning"] --> A["analysis"] --> D["design"]
    end
    subgraph R2["Thực hiện"]
      direction LR
      I["implementation"] --> E["execution"] --> C["completion"]
    end
    R1 --> R2
  end
```

| Activity | Làm gì | Testware sinh ra |
|---|---|---|
| **Test planning** | Xác định scope, objective, cách tiếp cận, lịch, entry/exit criteria | Test plan, test schedule, risk register, entry và exit criteria |
| **Test monitoring** | So thực tế với kế hoạch, đo tiến độ và chất lượng | Test progress report, thông tin rủi ro |
| **Test control** | Ra hành động điều chỉnh để đạt objective | Control directive |
| **Test analysis** | **Test cái gì?** Phân tích test basis, xác định và ưu tiên test condition, đánh giá rủi ro | Test condition (ví dụ acceptance criteria), defect report về test basis |
| **Test design** | **Test thế nào?** Biến condition thành test case; xác định yêu cầu dữ liệu, môi trường, công cụ | Test case, test charter, coverage item, yêu cầu test data và môi trường |
| **Test implementation** | Chuẩn bị mọi thứ để chạy được: procedure, script, suite, data, lịch, môi trường | Test procedure, automated script, test suite, test data, lịch chạy, stub, driver, simulator |
| **Test execution** | Chạy test, so actual với expected, ghi log, phân tích anomaly, báo defect | Test log, defect report |
| **Test completion** | Ở mốc quan trọng (release, hết iteration): tạo change request cho lỗi chưa sửa, bàn giao testware, rút bài học, cải tiến | Test completion report, action item, lessons learned, change request |

## Ví dụ xuyên suốt: đăng nhập

1. *Planning*: đăng nhập là chức năng rủi ro cao, cần test cả bảo mật.
2. *Analysis*: test condition "khóa tài khoản sau 5 lần sai".
3. *Design*: test case "nhập sai 5 lần liên tiếp → lần 6 bị khóa dù đúng mật khẩu", cần một tài khoản test.
4. *Implementation*: viết script, tạo tài khoản, sắp vào suite smoke.
5. *Execution*: chạy, thấy lần 6 vẫn vào được → defect report.
6. *Completion*: báo cáo, giữ script cho regression.

## Chỗ hay nhầm

- **Analysis ra condition, design ra case, implementation ra procedure**. Đề hay tráo ba cái này.
- Phát hiện requirement mơ hồ là việc của **analysis**.
- Tạo test data và dựng môi trường thuộc **implementation**; *xác định cần dữ liệu gì* thuộc **design**.


=== context-trace-roles | 7. Context, traceability và vai trò
## Test process phụ thuộc bối cảnh

Testing là một phần của phát triển, do stakeholder bỏ tiền, nên cách làm phụ thuộc vào:

| Yếu tố | Ví dụ |
|---|---|
| Stakeholder | Nhu cầu, kỳ vọng, mức độ sẵn lòng hợp tác |
| Thành viên đội | Kỹ năng, kinh nghiệm, có rảnh không, cần đào tạo gì |
| Lĩnh vực kinh doanh | Mức nghiêm trọng, rủi ro, quy định pháp lý |
| Kỹ thuật | Loại sản phẩm, kiến trúc, công nghệ |
| Ràng buộc dự án | Phạm vi, thời gian, ngân sách |
| Tổ chức | Cơ cấu, chính sách, thói quen |
| SDLC | Waterfall, Agile, DevOps |
| Công cụ | Có gì dùng được |

Các yếu tố này quyết định test strategy, test technique, mức tự động hóa, độ phủ cần đạt, độ chi tiết của tài liệu và cách báo cáo.

## Traceability

Là sợi dây nối **test basis ↔ testware ↔ test result ↔ defect**. Phải giữ nó suốt dự án.

| Nối cái gì | Trả lời được gì |
|---|---|
| Test case ↔ requirement | Requirement nào chưa có test (coverage) |
| Test result ↔ risk | Rủi ro còn lại bao nhiêu |
| Defect ↔ test case ↔ requirement | Lỗi này ảnh hưởng chức năng nào |
| Requirement ↔ mọi thứ bên dưới | Đổi requirement thì phải sửa gì (impact analysis) |

Ngoài ra traceability giúp **audit**, đáp ứng tiêu chí quản trị IT, và làm báo cáo dễ hiểu với người không rành kỹ thuật.

Ví dụ: REQ-12 có TC-31, TC-32. TC-32 fail, gắn DEF-9. Nhìn một lần là biết REQ-12 chưa đạt và DEF-9 chặn nó.

## Hai vai trò

| Test management role | Testing role |
|---|---|
| Chịu trách nhiệm chung về test process, đội test, dẫn dắt activity | Chịu trách nhiệm về phần kỹ thuật của testing |
| Tập trung: planning, monitoring, control, completion | Tập trung: analysis, design, implementation, execution |

Đây là **vai trò**, không phải chức danh. Một người có thể đóng cả hai; trong Agile, việc quản lý test có thể do cả đội đảm nhận.


=== skills-independence | 8. Kỹ năng, whole team và tính độc lập
## Kỹ năng chung của tester

| Kỹ năng | Dùng vào đâu |
|---|---|
| Kiến thức testing | Chọn đúng technique, test hiệu quả hơn |
| Cẩn thận, tò mò, chú ý chi tiết, có phương pháp | Tìm ra lỗi khó thấy |
| Giao tiếp, lắng nghe, tinh thần đội | Báo lỗi mà không biến thành cãi nhau |
| Tư duy phân tích, phản biện, sáng tạo | Hỏi "nếu người dùng không làm như mình nghĩ thì sao" |
| Kiến thức kỹ thuật | Dùng công cụ, đọc log, hiểu hệ thống |
| Kiến thức nghiệp vụ | Hiểu người dùng và nói chuyện được với họ |

Tester thường là người mang tin xấu, và ai cũng có **confirmation bias** (chỉ muốn thấy điều mình tin). Vì vậy defect và failure nên được trình bày **khách quan, mang tính xây dựng**: nói về hiện tượng và bằng chứng, không nói về người làm sai.

## Whole team approach

Lấy từ Extreme Programming. Ý chính:

- Ai có kỹ năng phù hợp đều làm được bất kỳ việc nào.
- **Mọi người cùng chịu trách nhiệm về chất lượng**.
- Đội ngồi chung (thật hoặc ảo) để trao đổi nhanh.

Tester trong mô hình này làm việc cùng business để viết acceptance test, cùng developer để thống nhất test strategy và automation, chia sẻ kiến thức testing cho cả đội. Không phải lúc nào cũng hợp: hệ thống an toàn tới hạn có thể **bắt buộc** đội test độc lập.

## Independence of testing

Tác giả khó thấy lỗi của chính mình vì họ đọc theo điều họ định viết. Người khác, có góc nhìn khác, dễ thấy hơn.

Mức độc lập tăng dần: **tác giả tự test** → **đồng nghiệp trong cùng đội** → **đội test riêng trong tổ chức** → **người bên ngoài tổ chức**.

| Lợi ích | Hạn chế |
|---|---|
| Nhận ra loại lỗi khác do thiên kiến khác | Bị cô lập với đội phát triển, giao tiếp kém đi |
| Kiểm chứng, chất vấn giả định của stakeholder khi viết spec và khi code | Developer có thể buông trách nhiệm về chất lượng |
| | Dễ bị coi là nút cổ chai, bị đổ lỗi khi trễ release |

Với đa số dự án, tốt nhất là **nhiều mức cùng lúc**: developer làm component test, đội test làm system test, người dùng nghiệp vụ làm acceptance test. Độc lập cao hơn không thay được sự quen thuộc: developer vẫn tìm được rất nhiều lỗi trong code của mình.
