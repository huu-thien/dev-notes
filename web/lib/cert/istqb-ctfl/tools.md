=== tool-types | 1. Các loại công cụ hỗ trợ test
Công cụ hỗ trợ một hoặc nhiều test activity. Bất cứ thứ gì giúp việc test đều là test tool, kể cả bảng tính.

| Nhóm | Hỗ trợ gì | Ví dụ |
|---|---|---|
| Management tool | Quản lý SDLC, requirement, test, defect, configuration | Jira, TestRail, Azure DevOps |
| Static testing tool | Review và static analysis | SonarQube, ESLint |
| Test design và implementation tool | Sinh test case, test data, test procedure | Công cụ model-based testing, bộ sinh dữ liệu |
| Test execution và coverage tool | Chạy test tự động, đo coverage | Selenium, Playwright, JUnit, JaCoCo |
| Non-functional testing tool | Việc khó hoặc không làm tay được | JMeter, k6 (tải), OWASP ZAP (bảo mật) |
| DevOps tool | Delivery pipeline, theo dõi workflow, build tự động, CI/CD | Jenkins, GitHub Actions |
| Collaboration tool | Giao tiếp | Slack, Teams, wiki |
| Scalability và deployment standardization | Chuẩn hóa, nhân bản môi trường | Docker, máy ảo |
| Khác | Bất kỳ thứ gì giúp test | Excel |

(Tên sản phẩm chỉ để dễ hình dung; đề thi không hỏi tên công cụ.)

## Cách làm bài K2

Đề mô tả một việc rồi hỏi thuộc nhóm nào. Bám vào **việc**, không bám vào tên tool:

- "Đo phần trăm branch đã chạy" → execution và coverage.
- "Phát hiện biến chưa dùng mà không chạy code" → static testing.
- "Giả lập 10.000 người truy cập" → non-functional.
- "Truy vết requirement – test case – defect" → management.
- "Build và chạy test mỗi lần commit" → DevOps.


=== automation-benefits | 2. Lợi ích của test automation
Mua công cụ **chưa** phải là thành công. Mỗi công cụ cần công đưa vào, bảo trì và đào tạo thì mới sinh lợi.

## Lợi ích tiềm năng

| Lợi ích | Cụ thể |
|---|---|
| Bớt việc tay lặp lại | Chạy regression, nhập lại dữ liệu, so kết quả, kiểm coding standard |
| Nhất quán, lặp lại được | Test chạy đúng thứ tự, đúng tần suất, ít lỗi do người |
| Đánh giá khách quan | Coverage và metric đo được, không cảm tính |
| Dễ lấy thông tin | Biểu đồ, tổng hợp kết quả, tỉ lệ defect, hiệu năng |
| Phản hồi nhanh hơn | Phát hiện defect sớm, ra thị trường nhanh |
| Tester có thời gian làm việc khó hơn | Thiết kế test mới, sâu hơn, explore |

## Tính thử hòa vốn

Regression tay mất 16 giờ. Viết automation mất 120 giờ, mỗi lần chạy còn 1 giờ công xem kết quả, bảo trì 2 giờ. Mỗi lần tiết kiệm 16 − 3 = 13 giờ → hòa vốn sau khoảng 10 lần chạy. Release mỗi tuần thì lãi sau hơn hai tháng; release mỗi năm một lần thì không đáng.

## Dễ nhầm

"Automation loại bỏ nhu cầu tester" và "automation bảo đảm tìm ra mọi lỗi" đều sai. Lợi ích là **tiềm năng**, không tự đến.


=== automation-risks | 3. Rủi ro của test automation
| Rủi ro | Biểu hiện |
|---|---|
| Kỳ vọng phi thực tế về lợi ích, tính năng, độ dễ dùng | "Mua tool là hết cần test tay" |
| Ước lượng sai thời gian, chi phí, công sức | Đưa vào, bảo trì script, đổi quy trình tốn hơn dự tính |
| Dùng tool khi test tay hợp hơn | Tự động hóa màn hình còn đổi mỗi ngày |
| Dựa quá nhiều vào tool | Bỏ tư duy phản biện: script xanh nhưng giao diện vỡ không ai thấy |
| Phụ thuộc vendor | Vendor phá sản, ngừng sản phẩm, đổi giá, hỗ trợ kém |
| Open source bị bỏ rơi | Không còn cập nhật, hoặc phải tự sửa |
| Tool không tương thích nền tảng phát triển | Không điều khiển được component của app |
| Chọn tool không đáp ứng quy định, tiêu chuẩn an toàn | Không được chứng nhận cho ngành y, hàng không |

## Giảm rủi ro (gợi ý thực hành)

- Làm thử (pilot) trên một phần nhỏ trước khi mở rộng.
- Tự động hóa chỗ **ổn định, chạy nhiều, rủi ro cao** trước; theo test pyramid.
- Coi script là code: review, quản lý phiên bản, refactor.
- Giữ lại manual và exploratory testing.

## Ví dụ

Đội viết 800 test UI trong một quý. Ba tháng sau đổi giao diện, 300 test đỏ; không ai rảnh sửa nên mọi người bỏ qua kết quả đỏ, và một lỗi thanh toán thật lọt qua. Sai ở đâu: dồn hết vào đỉnh pyramid, không tính chi phí bảo trì.
