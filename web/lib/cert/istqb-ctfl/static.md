=== static-basics | 1. Static testing và work product soát được
Static testing là kiểm work product **mà không chạy** nó. Gồm hai cách:

- **Review**: người đọc và đánh giá.
- **Static analysis**: công cụ phân tích.

Nó có thể bắt đầu ngay khi có bản nháp đầu tiên, trước khi có bất kỳ dòng code nào.

## Soát được gì

Gần như mọi thứ **đọc và hiểu được** đều review được: requirement, user story, acceptance criteria, thiết kế, code, test plan, test case, test charter, hợp đồng, kế hoạch dự án, mô hình.

Static analysis đòi hỏi work product có **cấu trúc** để công cụ kiểm: code, mô hình, văn bản theo cú pháp hình thức.

Không phù hợp: thứ con người khó diễn giải và công cụ không được phép phân tích, ví dụ file thực thi của bên thứ ba vì lý do pháp lý.

## Mỗi loại dùng ở đâu

| Cách | Ví dụ tìm được |
|---|---|
| Review user story | Thiếu trường hợp hết vé |
| Review thiết kế | Cấu trúc database sẽ chậm khi dữ liệu lớn |
| Static analysis code | Biến dùng khi chưa gán, code không bao giờ chạy tới, lỗ hổng SQL injection |
| Spell checker, công cụ đo độ khó đọc | Lỗi chính tả, câu khó hiểu trong spec |

Static analysis thường chạy tự động trong CI, và không chỉ tìm defect: nó còn đo độ phức tạp, khả năng bảo trì.

## Cách đọc requirement để hỏi

Một khung đơn giản để soát story là **5W1H**: ai dùng (who), làm gì (what), ở đâu (where), khi nào (when), để làm gì (why), bằng cách nào (how). Chỗ nào không trả lời được thì ghi thành câu hỏi (Q&A) gửi lại business. Ví dụ "Người dùng hủy được đơn": ai được hủy? hủy tới lúc nào? tiền hoàn về đâu?

## Dễ nhầm

Static testing **không phải** chỉ dành cho code, và review **không phải** là chạy thử.


=== static-vs-dynamic | 2. Giá trị, và so sánh với dynamic testing
## Static testing mang lại gì

- Bắt defect ở **giai đoạn sớm nhất** (early testing).
- Tìm được loại defect mà dynamic testing **không tìm được**: code không bao giờ chạy tới, thiết kế không theo mẫu chuẩn, lỗi trong thứ không thực thi được.
- Đánh giá chất lượng và xây niềm tin vào work product; stakeholder soát requirement để xác nhận nó đúng nhu cầu thật (validation sớm).
- Tạo **hiểu chung** giữa các bên, cải thiện giao tiếp.
- Tổng chi phí dự án thường **thấp hơn** vì tốn ít công sửa về sau.

## So với dynamic testing

| | Static | Dynamic |
|---|---|---|
| Cần chạy phần mềm | Không | Có |
| Tìm ra | **Defect** trực tiếp | **Failure**, rồi phải phân tích ra defect |
| Áp dụng cho | Cả work product không chạy được | Chỉ work product chạy được |
| Đo được | Chất lượng không phụ thuộc việc chạy (maintainability) | Chất lượng phụ thuộc việc chạy (performance efficiency) |
| Đường ít chạy | Soát được dễ dàng | Khó tạo đúng điều kiện |

Cả hai **bổ sung** cho nhau: cùng nhắm vào defect nhưng mỗi bên có loại tìm dễ hơn.

## Loại defect hợp với static testing

| Nơi | Ví dụ |
|---|---|
| Requirement | Mơ hồ, mâu thuẫn, thiếu, trùng lặp, không nhất quán |
| Thiết kế | Cấu trúc dữ liệu kém hiệu quả, module phụ thuộc chằng chịt |
| Code | Biến chưa khai báo, code chết, code lặp, độ phức tạp quá cao |
| Chuẩn | Sai quy tắc đặt tên, coding standard |
| Interface | Số lượng, kiểu, thứ tự tham số không khớp |
| Bảo mật | Tràn bộ đệm và các lỗ hổng |
| Traceability, coverage | Một acceptance criterion không có test case nào |

## Ví dụ

Spec mục 3 ghi "tài khoản khóa sau 3 lần sai", mục 7 ghi "5 lần". Dynamic testing chỉ thấy code làm một trong hai và không biết cái nào đúng. Review hai mục cạnh nhau là thấy ngay, sửa bằng một câu.


=== feedback-process | 3. Phản hồi sớm và quy trình review
## Phản hồi sớm và thường xuyên

Đưa cho stakeholder xem sớm và nhiều lần thì hiểu nhầm lộ ra khi còn rẻ. Thiếu phản hồi, sản phẩm dễ lệch khỏi tầm nhìn của họ, dẫn tới làm lại, trễ hạn, đổ lỗi cho nhau, thậm chí dự án thất bại. Phản hồi thường xuyên còn giúp đội tập trung vào tính năng đáng tiền nhất.

## Quy trình review (ISO/IEC 20246)

Quy trình chung, áp dụng nặng nhẹ tùy bối cảnh. Work product quá lớn thì chia nhỏ, chạy quy trình nhiều lần.

| Bước | Làm gì |
|---|---|
| 1. **Planning** | Xác định phạm vi: mục đích, work product nào, đặc tính chất lượng nào cần soi, chỗ cần tập trung, exit criteria, chuẩn tham chiếu, công sức, thời hạn |
| 2. **Review initiation** | Đảm bảo mọi người sẵn sàng: được phát tài liệu, hiểu vai trò, biết cần làm gì |
| 3. **Individual review** | Mỗi người tự đọc bằng một review technique, ghi lại anomaly, khuyến nghị, câu hỏi |
| 4. **Communication and analysis** | Phân tích từng anomaly (nó chưa chắc là defect): trạng thái, người chịu trách nhiệm, hành động. Thường trong một buổi review meeting; cũng tại đây quyết định work product đạt tới mức nào và cần làm gì tiếp |
| 5. **Fixing and reporting** | Lập defect report để theo dõi việc sửa; đạt exit criteria thì chấp nhận work product; báo cáo kết quả |

## Ví dụ: review spec 60 trang

Planning: chỉ soát chương thanh toán trước, tìm mơ hồ và mâu thuẫn, xong khi không còn lỗi nghiêm trọng mở. Initiation: gửi tài liệu trước ba ngày, giao một người soát từ góc bảo mật, một người từ góc vận hành. Individual: mỗi người ghi 5 đến 15 điểm. Meeting: 40 điểm, gộp trùng còn 25, loại 6 điểm hiểu nhầm. Fixing: tác giả sửa 19, moderator kiểm lại.

## Dễ nhầm

- Thứ tự năm bước hay bị hỏi: **planning → initiation → individual → communication/analysis → fixing/reporting**.
- Phần lớn lỗi được tìm ở **individual review**, không phải trong buổi họp.


=== roles-types | 4. Vai trò và các loại review
## Vai trò

| Vai trò | Làm gì |
|---|---|
| **Manager** | Quyết định review cái gì, cấp người và thời gian |
| **Author** | Tạo và sửa work product |
| **Moderator** (facilitator) | Điều hành buổi họp: hòa giải, giữ giờ, tạo không khí an toàn để mọi người nói thật |
| **Scribe** (recorder) | Gom anomaly, ghi quyết định và phát hiện mới trong họp |
| **Reviewer** | Soát work product: thành viên dự án, chuyên gia, stakeholder |
| **Review leader** | Chịu trách nhiệm chung: ai tham gia, khi nào, ở đâu |

## Bốn loại review, từ nhẹ tới trang trọng

| | Informal review | Walkthrough | Technical review | Inspection |
|---|---|---|---|---|
| Ai dẫn | Không quy định | **Tác giả** | **Moderator** | **Moderator được đào tạo** |
| Mục đích chính | Phát hiện anomaly, rẻ | Đánh giá chất lượng, tạo niềm tin, đào tạo người soát, gợi ý ý tưởng, đạt đồng thuận | **Đạt đồng thuận và quyết định** về một vấn đề kỹ thuật | **Tìm tối đa anomaly** |
| Quy trình | Không có, không cần tài liệu đầu ra | Theo quy trình, chuẩn bị cá nhân không bắt buộc | Theo quy trình | Trang trọng nhất: theo luật, vai trò, checklist; **thu thập metric**; dùng để cải tiến SDLC |
| Ví dụ | Nhờ đồng nghiệp xem pull request | Tác giả dẫn cả đội đi qua thiết kế mới | Các senior chọn giữa hai kiến trúc | Soát tài liệu an toàn của thiết bị y tế |

Trong inspection, **author không được làm review leader hay scribe**.

Chọn loại nào tùy SDLC, độ chín của quy trình, mức nghiêm trọng và phức tạp của work product, yêu cầu pháp lý, nhu cầu lưu vết. Cùng một tài liệu có thể qua nhiều loại.

## Kỹ thuật đọc trong individual review

Tài liệu ôn có bốn kỹ thuật dưới đây. Tài liệu ôn gọi tên các kỹ thuật này; nên nhớ để nhận diện.

| Kỹ thuật | Cách làm |
|---|---|
| Ad hoc | Đọc tự do, phụ thuộc hoàn toàn vào kỹ năng người đọc |
| Scenarios và dry run | Đi theo kịch bản sử dụng, chạy thử bằng đầu |
| Role-based, perspective-based | Đọc từ góc người dùng cuối, quản trị, tester... |
| Checklist-based | Soát theo danh sách câu hỏi rút từ lỗi cũ và tiêu chuẩn |

## Mẹo

"Tác giả dẫn" → walkthrough. "Cần ra quyết định kỹ thuật" → technical review. "Metric, entry/exit, trang trọng nhất" → inspection.


=== success-factors | 5. Yếu tố làm review thành công
| Yếu tố | Vì sao |
|---|---|
| Mục tiêu rõ và **exit criteria đo được**; không bao giờ lấy việc đánh giá người làm mục tiêu | Người ta sẽ giấu lỗi nếu lỗi bị tính vào đánh giá cá nhân |
| Chọn loại review hợp với mục tiêu, work product, người tham gia | Inspection cho một ghi chú nội bộ là phí |
| Soát **từng khối nhỏ** | Đọc dài thì mất tập trung, lỗi lọt |
| Có phản hồi cho stakeholder và tác giả | Để họ cải thiện sản phẩm và cách làm |
| Đủ **thời gian** chuẩn bị, báo trước đủ sớm | Đọc vội trong phòng họp thì không tìm ra gì |
| **Quản lý ủng hộ** | Không có giờ thì không có review |
| Review thành một phần **văn hóa** tổ chức | Học và cải tiến, không phải kiểm điểm |
| Đào tạo đầy đủ cho người tham gia | Biết vai trò của mình |
| Họp được **điều phối** tốt | Không sa đà, không cãi nhau |

## Một buổi review thất bại và cách sửa

Triệu chứng: gửi tài liệu 80 trang trước 30 phút, họp 3 tiếng, trưởng nhóm bắt lỗi tác giả trước mặt mọi người, không ai ghi biên bản.

| Sai | Sửa |
|---|---|
| Quá dài, báo gấp | Chia 4 phần, gửi trước 3 ngày |
| Họp kiểm điểm | Moderator không phải cấp trên trực tiếp; nói về tài liệu, không nói về người |
| Không ghi chép | Có scribe, có danh sách hành động và người nhận |
| Không biết khi nào xong | Exit criteria: không còn lỗi mức nghiêm trọng đang mở |

## Tổng kết chương

Static testing = review + static analysis. Tìm defect trực tiếp, sớm, rẻ. Quy trình năm bước. Bốn loại review xếp theo độ trang trọng. Con người quyết định thành bại nhiều hơn quy trình.
