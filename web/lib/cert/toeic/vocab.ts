// Từ vựng TOEIC theo chủ đề, câu ví dụ tự soạn.
// Mỗi dòng: từ | loại từ | nghĩa | ví dụ, từ đang học đặt trong dấu * | bản dịch.
import type { VocabTopic, Word } from '../types';

const topic = (id: string, title: string, note: string, rows: string): VocabTopic => ({
  id, title, note,
  words: rows.trim().split('\n').map((row): Word => {
    const [en, pos, vi, example, translation] = row.split('|').map((s) => s.trim());
    return { en, pos, vi, example, translation };
  }),
});

export const TOEIC_VOCAB: VocabTopic[] = [
  topic('recruitment', 'Tuyển dụng', 'Tin tuyển người, hồ sơ, phỏng vấn. Gặp nhiều ở Part 5 và Part 7.', `
applicant | n | người nộp đơn | Every *applicant* must submit two references. | Mỗi người nộp đơn phải gửi hai thư giới thiệu.
candidate | n | ứng viên | We will interview three *candidates* on Monday. | Chúng tôi sẽ phỏng vấn ba ứng viên vào thứ Hai.
résumé | n | sơ yếu lý lịch | Please attach your *résumé* to the e-mail. | Vui lòng đính kèm sơ yếu lý lịch vào email.
cover letter | n | thư xin việc | Her *cover letter* explained why she wanted the job. | Thư xin việc của cô ấy nêu lý do muốn làm công việc này.
qualification | n | bằng cấp, năng lực phù hợp | A driver's license is a required *qualification*. | Bằng lái xe là một yêu cầu bắt buộc.
requirement | n | yêu cầu | Fluency in Spanish is a *requirement* for this position. | Thông thạo tiếng Tây Ban Nha là yêu cầu của vị trí này.
reference | n | thư giới thiệu, người giới thiệu | She listed her former manager as a *reference*. | Cô ấy ghi tên quản lý cũ làm người giới thiệu.
opening | n | vị trí đang tuyển | There is an *opening* in the accounting department. | Phòng kế toán đang tuyển một vị trí.
recruit | v | tuyển dụng | The hotel plans to *recruit* thirty seasonal workers. | Khách sạn định tuyển ba mươi nhân viên thời vụ.
hire | v | thuê, nhận vào làm | They decided to *hire* a second designer. | Họ quyết định nhận thêm một nhà thiết kế.
apply for | v | nộp đơn xin | You can *apply for* the job online. | Bạn có thể nộp đơn xin việc qua mạng.
qualified | adj | đủ năng lực, đủ điều kiện | Only *qualified* candidates will be contacted. | Chỉ ứng viên đủ điều kiện mới được liên hệ.
experienced | adj | có kinh nghiệm | We need an *experienced* electrician. | Chúng tôi cần một thợ điện có kinh nghiệm.
eligible | adj | đủ tư cách (cho quyền lợi) | Part-time staff are also *eligible* for the program. | Nhân viên bán thời gian cũng đủ tư cách tham gia chương trình.
proficient | adj | thành thạo | He is *proficient* in several design programs. | Anh ấy thành thạo nhiều phần mềm thiết kế.
prospective | adj | tiềm năng, tương lai | *Prospective* employees will tour the factory. | Các nhân viên tương lai sẽ tham quan nhà máy.
vacancy | n | chỗ trống, vị trí còn trống | The *vacancy* was filled within a week. | Vị trí trống đã có người trong vòng một tuần.
probation | n | thời gian thử việc | New staff are on *probation* for three months. | Nhân viên mới thử việc ba tháng.
submit | v | nộp, gửi | *Submit* your application by June 30. | Hãy nộp đơn trước ngày 30 tháng 6.
background | n | quá trình học tập, làm việc | She has a strong *background* in finance. | Cô ấy có nền tảng vững về tài chính.
`),
  topic('personnel', 'Nhân sự và phúc lợi', 'Lương, nghỉ phép, đánh giá, đào tạo. Hay nằm trong thông báo nội bộ.', `
promotion | n | sự thăng chức | Her *promotion* to manager was announced today. | Việc cô ấy lên chức quản lý được công bố hôm nay.
transfer | v | chuyển (nơi làm, bộ phận) | He asked to *transfer* to the Boston office. | Anh ấy xin chuyển sang văn phòng Boston.
retire | v | nghỉ hưu | Mr. Olsen will *retire* after thirty years with us. | Ông Olsen sẽ nghỉ hưu sau ba mươi năm làm ở đây.
resign | v | từ chức, xin thôi việc | The director *resigned* for personal reasons. | Giám đốc từ chức vì lý do cá nhân.
benefits | n | phúc lợi | Full-time staff receive health *benefits*. | Nhân viên toàn thời gian được hưởng phúc lợi y tế.
salary | n | lương (theo tháng, năm) | The *salary* depends on experience. | Mức lương tuỳ vào kinh nghiệm.
wage | n | tiền công (theo giờ, ngày) | The hourly *wage* will rise in January. | Tiền công theo giờ sẽ tăng vào tháng Một.
raise | n | sự tăng lương | All employees received a small *raise*. | Mọi nhân viên đều được tăng lương một chút.
bonus | n | tiền thưởng | The sales team earned a year-end *bonus*. | Đội bán hàng được thưởng cuối năm.
overtime | n | giờ làm thêm | Staff are paid extra for *overtime*. | Nhân viên được trả thêm tiền khi làm ngoài giờ.
paid leave | n | nghỉ phép có lương | You have twelve days of *paid leave* each year. | Mỗi năm bạn có mười hai ngày nghỉ phép có lương.
performance review | n | buổi đánh giá công việc | My *performance review* is scheduled for Friday. | Buổi đánh giá công việc của tôi là vào thứ Sáu.
supervisor | n | người giám sát, cấp trên | Ask your *supervisor* to sign the form. | Hãy nhờ cấp trên ký vào mẫu đơn.
colleague | n | đồng nghiệp | A *colleague* covered my shift yesterday. | Một đồng nghiệp đã làm thay ca cho tôi hôm qua.
orientation | n | buổi giới thiệu cho người mới | *Orientation* for new employees starts at nine. | Buổi giới thiệu cho nhân viên mới bắt đầu lúc chín giờ.
trainee | n | người đang được đào tạo | Each *trainee* works with a senior technician. | Mỗi người học việc làm cùng một kỹ thuật viên lâu năm.
attendance | n | sự có mặt, số người dự | *Attendance* at the workshop is mandatory. | Bắt buộc có mặt ở buổi tập huấn.
dedicated | adj | tận tâm | The award goes to our most *dedicated* employee. | Giải thưởng dành cho nhân viên tận tâm nhất.
reimburse | v | hoàn lại tiền đã chi | The company will *reimburse* your travel costs. | Công ty sẽ hoàn lại chi phí đi lại cho bạn.
shift | n | ca làm | The night *shift* begins at ten. | Ca đêm bắt đầu lúc mười giờ.
`),
  topic('office', 'Văn phòng', 'Đồ dùng, thiết bị, việc hằng ngày. Có mặt ở cả bảy part.', `
photocopier | n | máy photocopy | The *photocopier* is out of paper again. | Máy photocopy lại hết giấy.
stationery | n | văn phòng phẩm | We order *stationery* once a month. | Chúng tôi đặt văn phòng phẩm mỗi tháng một lần.
supplies | n | vật dụng, đồ tiếp tế | Cleaning *supplies* are kept in the closet. | Đồ dùng vệ sinh được cất trong tủ.
filing cabinet | n | tủ hồ sơ | The contracts are in the *filing cabinet*. | Các hợp đồng nằm trong tủ hồ sơ.
drawer | n | ngăn kéo | She is reaching into a *drawer*. | Cô ấy đang với tay vào ngăn kéo.
document | n | tài liệu | Please sign both copies of the *document*. | Vui lòng ký cả hai bản tài liệu.
deadline | n | hạn chót | We need two more days to meet the *deadline*. | Chúng tôi cần thêm hai ngày để kịp hạn.
memo | n | thông báo nội bộ | The *memo* explains the new parking rules. | Thông báo nội bộ giải thích quy định đỗ xe mới.
extension | n | số máy lẻ; sự gia hạn | Call me at *extension* 214. | Hãy gọi cho tôi theo số máy lẻ 214.
equipment | n | thiết bị (không đếm được) | The new office *equipment* arrives on Tuesday. | Thiết bị văn phòng mới sẽ về vào thứ Ba.
install | v | lắp đặt, cài đặt | A technician will *install* the software. | Kỹ thuật viên sẽ cài phần mềm.
replace | v | thay thế | Someone needs to *replace* the ink cartridge. | Cần có người thay hộp mực.
out of order | adj | bị hỏng (máy móc) | The elevator is *out of order* today. | Hôm nay thang máy bị hỏng.
maintenance | n | sự bảo trì | The server will be down for *maintenance*. | Máy chủ sẽ ngừng để bảo trì.
access | n | quyền vào, quyền dùng | You need a badge for *access* to the lab. | Bạn cần thẻ để vào phòng thí nghiệm.
assist | v | giúp đỡ | An intern will *assist* you with the files. | Một thực tập sinh sẽ giúp bạn việc hồ sơ.
organize | v | sắp xếp, tổ chức | He spent the morning *organizing* his desk. | Anh ấy dành cả buổi sáng để dọn bàn làm việc.
assign | v | giao (việc) | The manager *assigned* the task to Priya. | Quản lý giao việc đó cho Priya.
relocate | v | dời địa điểm | Our office will *relocate* to the fifth floor. | Văn phòng chúng tôi sẽ dời lên tầng năm.
workspace | n | chỗ làm việc | Keep your *workspace* clean and tidy. | Hãy giữ chỗ làm việc sạch sẽ, gọn gàng.
`),
  topic('meetings', 'Họp và sự kiện', 'Lên lịch, dời lịch, hội nghị. Bối cảnh hay gặp ở Part 3 và Part 4.', `
agenda | n | chương trình họp | The first item on the *agenda* is the budget. | Mục đầu tiên trong chương trình họp là ngân sách.
attend | v | tham dự | About two hundred people will *attend* the seminar. | Khoảng hai trăm người sẽ dự hội thảo.
attendee | n | người tham dự | Each *attendee* will receive a name tag. | Mỗi người tham dự sẽ nhận một thẻ tên.
postpone | v | hoãn lại | We had to *postpone* the meeting until Thursday. | Chúng tôi phải hoãn cuộc họp tới thứ Năm.
reschedule | v | dời lịch | Could we *reschedule* our appointment? | Mình dời lịch hẹn được không?
cancel | v | huỷ | The picnic was *canceled* because of rain. | Buổi dã ngoại bị huỷ vì mưa.
conference | n | hội nghị | The annual *conference* will be held in Lisbon. | Hội nghị thường niên sẽ tổ chức ở Lisbon.
venue | n | địa điểm tổ chức | The *venue* can hold five hundred guests. | Địa điểm này chứa được năm trăm khách.
presentation | n | bài thuyết trình | His *presentation* lasted twenty minutes. | Bài thuyết trình của anh ấy dài hai mươi phút.
keynote speaker | n | diễn giả chính | The *keynote speaker* is a well-known architect. | Diễn giả chính là một kiến trúc sư nổi tiếng.
register | v | đăng ký | Please *register* before the end of the month. | Vui lòng đăng ký trước cuối tháng.
participant | n | người tham gia | *Participants* will work in small groups. | Người tham gia sẽ làm việc theo nhóm nhỏ.
refreshments | n | đồ ăn nhẹ và nước uống | *Refreshments* will be served in the lobby. | Đồ ăn nhẹ sẽ được phục vụ ở sảnh.
handout | n | tài liệu phát tay | There is a *handout* on every chair. | Trên mỗi ghế có một tờ tài liệu.
minutes | n | biên bản họp | Who is taking the *minutes* today? | Hôm nay ai ghi biên bản họp?
banquet | n | tiệc lớn | The awards *banquet* begins at seven. | Tiệc trao giải bắt đầu lúc bảy giờ.
in advance | adv | trước | Tickets must be bought *in advance*. | Phải mua vé trước.
available | adj | rảnh; có sẵn | Are you *available* on Wednesday afternoon? | Chiều thứ Tư bạn có rảnh không?
conflict | n | sự trùng lịch | I have a scheduling *conflict* at three. | Lúc ba giờ tôi bị trùng lịch.
host | v | đứng ra tổ chức | Our city will *host* the trade fair this year. | Năm nay thành phố chúng tôi đăng cai hội chợ thương mại.
`),
  topic('finance', 'Tài chính và kế toán', 'Ngân sách, hoá đơn, báo cáo quý. Gặp nhiều ở Part 5 và Part 7.', `
budget | n | ngân sách | The *budget* for next year has been approved. | Ngân sách năm sau đã được duyệt.
revenue | n | doanh thu | *Revenue* grew by eight percent last quarter. | Doanh thu quý trước tăng tám phần trăm.
profit | n | lợi nhuận | The company made a *profit* for the first time. | Lần đầu tiên công ty có lãi.
expense | n | chi phí | Keep your receipts for all travel *expenses*. | Hãy giữ hoá đơn của mọi chi phí đi lại.
invoice | n | hoá đơn yêu cầu thanh toán | The *invoice* must be paid within thirty days. | Hoá đơn phải được thanh toán trong ba mươi ngày.
receipt | n | biên nhận, hoá đơn đã trả | You need the original *receipt* for a refund. | Bạn cần biên nhận gốc để được hoàn tiền.
balance | n | số dư; số tiền còn nợ | The remaining *balance* is due on May 1. | Số tiền còn lại phải trả vào ngày 1 tháng 5.
deposit | n | tiền đặt cọc; tiền gửi | A *deposit* is required to hold the room. | Cần đặt cọc để giữ phòng.
loan | n | khoản vay | The bank approved a *loan* for the new store. | Ngân hàng đã duyệt khoản vay cho cửa hàng mới.
interest rate | n | lãi suất | The *interest rate* on this account is low. | Lãi suất của tài khoản này thấp.
investment | n | khoản đầu tư | The solar panels proved a wise *investment*. | Các tấm pin mặt trời hoá ra là khoản đầu tư khôn ngoan.
quarter | n | quý (ba tháng) | Sales were strong in the third *quarter*. | Doanh số quý ba rất tốt.
fiscal year | n | năm tài chính | Our *fiscal year* ends in March. | Năm tài chính của chúng tôi kết thúc vào tháng Ba.
estimate | n | bản báo giá, con số ước tính | The contractor sent an *estimate* for the repairs. | Nhà thầu đã gửi báo giá sửa chữa.
audit | n | cuộc kiểm toán | An outside firm will carry out the *audit*. | Một công ty bên ngoài sẽ thực hiện kiểm toán.
overdue | adj | quá hạn | Your payment is two weeks *overdue*. | Khoản thanh toán của bạn đã quá hạn hai tuần.
exceed | v | vượt quá | Costs must not *exceed* the budget. | Chi phí không được vượt ngân sách.
allocate | v | phân bổ | We *allocated* more money for training. | Chúng tôi phân bổ thêm tiền cho đào tạo.
significant | adj | đáng kể | There was a *significant* drop in energy costs. | Chi phí năng lượng giảm đáng kể.
accountant | n | kế toán viên | Our *accountant* prepares the tax forms. | Kế toán của chúng tôi chuẩn bị hồ sơ thuế.
`),
  topic('marketing', 'Bán hàng và tiếp thị', 'Quảng cáo, khảo sát, ra mắt sản phẩm.', `
advertisement | n | quảng cáo | The *advertisement* will run in two magazines. | Quảng cáo sẽ đăng trên hai tạp chí.
campaign | n | chiến dịch | The *campaign* is aimed at young families. | Chiến dịch nhắm tới các gia đình trẻ.
launch | v | ra mắt | We will *launch* the new phone in September. | Chúng tôi sẽ ra mắt điện thoại mới vào tháng Chín.
brand | n | thương hiệu | It is the most trusted *brand* of baby food. | Đây là thương hiệu thức ăn trẻ em được tin dùng nhất.
competitor | n | đối thủ cạnh tranh | Our main *competitor* has lowered its prices. | Đối thủ chính của chúng tôi đã giảm giá.
market share | n | thị phần | The firm hopes to increase its *market share*. | Công ty hy vọng tăng thị phần.
survey | n | cuộc khảo sát | Most customers completed the *survey* online. | Phần lớn khách hàng làm khảo sát qua mạng.
feedback | n | góp ý, phản hồi | We received positive *feedback* on the design. | Chúng tôi nhận được phản hồi tốt về thiết kế.
demand | n | nhu cầu | *Demand* for electric bicycles keeps growing. | Nhu cầu xe đạp điện liên tục tăng.
promote | v | quảng bá; thăng chức | The author is traveling to *promote* her book. | Tác giả đang đi nhiều nơi để quảng bá sách.
brochure | n | tờ giới thiệu gấp | The *brochure* lists all our tours. | Tờ giới thiệu liệt kê mọi tour của chúng tôi.
sample | n | mẫu thử | Free *samples* are available at the counter. | Có mẫu thử miễn phí tại quầy.
target | v | nhắm tới | The ads *target* people who work from home. | Quảng cáo nhắm tới người làm việc tại nhà.
attract | v | thu hút | The new window display *attracts* more shoppers. | Tủ kính trưng bày mới thu hút nhiều khách hơn.
strategy | n | chiến lược | The team is planning a new sales *strategy*. | Nhóm đang lên chiến lược bán hàng mới.
representative | n | người đại diện | A sales *representative* will call you tomorrow. | Một đại diện bán hàng sẽ gọi cho bạn ngày mai.
reputation | n | danh tiếng | The bakery has a *reputation* for quality. | Tiệm bánh nổi tiếng về chất lượng.
innovative | adj | sáng tạo, mới mẻ | The judges praised the *innovative* packaging. | Ban giám khảo khen kiểu đóng gói sáng tạo.
exclusive | adj | độc quyền, dành riêng | Members receive *exclusive* offers by e-mail. | Thành viên nhận ưu đãi dành riêng qua email.
endorse | v | quảng bá, ủng hộ công khai | A famous chef *endorsed* the cookware. | Một đầu bếp nổi tiếng đã quảng bá bộ nồi này.
`),
  topic('shopping', 'Mua sắm và dịch vụ khách hàng', 'Giá, đổi trả, khiếu nại. Bối cảnh quen của Part 3 và email ở Part 7.', `
purchase | v | mua | Customers can *purchase* tickets at the door. | Khách có thể mua vé ngay tại cửa.
refund | n | tiền hoàn lại | She asked for a full *refund*. | Cô ấy yêu cầu hoàn tiền toàn bộ.
exchange | v | đổi | You may *exchange* the shirt for another size. | Bạn có thể đổi áo sang cỡ khác.
warranty | n | bảo hành | The laptop comes with a two-year *warranty*. | Máy tính xách tay được bảo hành hai năm.
defective | adj | bị lỗi | Return any *defective* items within ten days. | Hãy trả hàng bị lỗi trong vòng mười ngày.
discount | n | sự giảm giá | Students get a ten percent *discount*. | Sinh viên được giảm giá mười phần trăm.
coupon | n | phiếu giảm giá | This *coupon* expires at the end of the week. | Phiếu giảm giá này hết hạn cuối tuần.
complaint | n | lời khiếu nại | We respond to every *complaint* within a day. | Chúng tôi trả lời mọi khiếu nại trong một ngày.
inquiry | n | câu hỏi, yêu cầu thông tin | Thank you for your *inquiry* about our services. | Cảm ơn bạn đã hỏi về dịch vụ của chúng tôi.
in stock | adj | còn hàng | The blue model is not *in stock*. | Mẫu màu xanh hiện không còn hàng.
sold out | adj | hết hàng, hết vé | Tickets for Saturday are *sold out*. | Vé ngày thứ Bảy đã bán hết.
checkout counter | n | quầy tính tiền | People are waiting at the *checkout counter*. | Mọi người đang chờ ở quầy tính tiền.
merchandise | n | hàng hoá (không đếm được) | *Merchandise* is arranged on the shelves. | Hàng hoá được bày trên kệ.
clearance sale | n | đợt bán xả hàng | The *clearance sale* ends on Sunday. | Đợt xả hàng kết thúc vào Chủ nhật.
satisfaction | n | sự hài lòng | Customer *satisfaction* is our first priority. | Sự hài lòng của khách là ưu tiên hàng đầu.
apologize | v | xin lỗi | We *apologize* for the inconvenience. | Chúng tôi xin lỗi vì sự bất tiện.
affordable | adj | giá phải chăng | The store sells *affordable* furniture. | Cửa hàng bán đồ nội thất giá phải chăng.
loyal | adj | trung thành | The card rewards *loyal* customers. | Thẻ này tặng thưởng cho khách hàng trung thành.
retail | n | bán lẻ | He has worked in *retail* for ten years. | Anh ấy làm trong ngành bán lẻ mười năm.
voucher | n | phiếu quà tặng, phiếu đổi hàng | Guests received a *voucher* for a free meal. | Khách nhận được phiếu ăn miễn phí.
`),
  topic('travel', 'Du lịch và khách sạn', 'Sân bay, đặt phòng, lịch trình. Gặp nhiều trong thông báo ở Part 4.', `
itinerary | n | lịch trình chuyến đi | Your *itinerary* includes two days in Rome. | Lịch trình của bạn có hai ngày ở Rome.
reservation | n | việc đặt chỗ | I have a *reservation* under the name Chen. | Tôi đã đặt chỗ với tên Chen.
boarding pass | n | thẻ lên máy bay | Please have your *boarding pass* ready. | Vui lòng chuẩn bị sẵn thẻ lên máy bay.
departure | n | sự khởi hành | Arrive two hours before *departure*. | Hãy đến trước giờ khởi hành hai tiếng.
delay | n | sự chậm trễ | The *delay* was caused by heavy fog. | Việc chậm trễ là do sương mù dày.
connecting flight | n | chuyến bay nối | She missed her *connecting flight* in Dubai. | Cô ấy lỡ chuyến bay nối ở Dubai.
luggage | n | hành lý (không đếm được) | Do not leave your *luggage* unattended. | Đừng để hành lý không có người trông.
baggage claim | n | khu nhận hành lý | I'll meet you at the *baggage claim*. | Tôi sẽ gặp bạn ở khu nhận hành lý.
aisle seat | n | ghế cạnh lối đi | Would you prefer an *aisle seat*? | Bạn có muốn ghế cạnh lối đi không?
fare | n | tiền vé (tàu, xe, máy bay) | Bus *fares* will go up next month. | Giá vé xe buýt sẽ tăng vào tháng sau.
destination | n | điểm đến | The island is a popular tourist *destination*. | Hòn đảo là điểm đến du lịch được ưa chuộng.
accommodation | n | chỗ ở | The price includes *accommodation* and breakfast. | Giá đã gồm chỗ ở và bữa sáng.
front desk | n | quầy lễ tân | Leave your key at the *front desk*. | Hãy để chìa khoá ở quầy lễ tân.
amenities | n | tiện nghi | Hotel *amenities* include a pool and a gym. | Tiện nghi của khách sạn có hồ bơi và phòng tập.
complimentary | adj | miễn phí, tặng kèm | Guests enjoy a *complimentary* breakfast. | Khách được phục vụ bữa sáng miễn phí.
shuttle | n | xe đưa đón | A free *shuttle* runs to the airport every hour. | Xe đưa đón miễn phí ra sân bay mỗi giờ một chuyến.
sightseeing | n | việc tham quan | We left one afternoon free for *sightseeing*. | Chúng tôi để trống một buổi chiều để tham quan.
passenger | n | hành khách | *Passengers* are boarding the train. | Hành khách đang lên tàu.
customs | n | hải quan | It took an hour to go through *customs*. | Mất một tiếng để qua hải quan.
round-trip | adj | khứ hồi | A *round-trip* ticket costs ninety dollars. | Vé khứ hồi giá chín mươi đô la.
`),
  topic('shipping', 'Vận chuyển và kho', 'Giao hàng, tồn kho, nhà cung cấp.', `
shipment | n | lô hàng | The *shipment* should arrive by Friday. | Lô hàng sẽ tới trước thứ Sáu.
deliver | v | giao hàng | We *deliver* to all parts of the country. | Chúng tôi giao hàng khắp cả nước.
warehouse | n | nhà kho | The *warehouse* is near the highway. | Nhà kho nằm gần đường cao tốc.
inventory | n | hàng tồn kho; việc kiểm kê | We check our *inventory* every month. | Chúng tôi kiểm hàng tồn mỗi tháng.
package | n | gói hàng | A *package* was left at the reception desk. | Có một gói hàng để ở bàn tiếp tân.
courier | n | người, hãng chuyển phát | The *courier* needs a signature. | Người chuyển phát cần chữ ký.
track | v | theo dõi | You can *track* your order on our Web site. | Bạn có thể theo dõi đơn hàng trên trang web.
load | v | chất hàng lên | Workers are *loading* boxes onto a truck. | Công nhân đang chất thùng hàng lên xe tải.
unload | v | dỡ hàng xuống | It took two hours to *unload* the container. | Mất hai tiếng để dỡ hàng khỏi container.
fragile | adj | dễ vỡ | The glasses are marked *fragile*. | Những chiếc ly được ghi là hàng dễ vỡ.
supplier | n | nhà cung cấp | We found a new *supplier* of packing materials. | Chúng tôi tìm được nhà cung cấp vật liệu đóng gói mới.
bulk order | n | đơn hàng số lượng lớn | There is a discount on *bulk orders*. | Đơn hàng số lượng lớn được giảm giá.
freight | n | hàng chuyên chở, cước vận chuyển | Rail is the cheapest way to move *freight*. | Đường sắt là cách chở hàng rẻ nhất.
storage | n | việc lưu trữ, chỗ chứa | The basement is used for *storage*. | Tầng hầm được dùng làm chỗ chứa đồ.
expedite | v | đẩy nhanh | For a small fee, we can *expedite* your order. | Thêm một khoản phí nhỏ, chúng tôi có thể xử lý đơn nhanh hơn.
out of stock | adj | hết hàng (trong kho) | That part is *out of stock* until March. | Linh kiện đó hết hàng tới tháng Ba.
distribute | v | phân phối, phát | The company *distributes* medical products. | Công ty phân phối sản phẩm y tế.
label | n | nhãn | Check the address on the shipping *label*. | Hãy kiểm tra địa chỉ trên nhãn gửi hàng.
damaged | adj | bị hư hại | Two of the boxes were *damaged*. | Hai trong số các thùng bị hư hại.
on schedule | adv | đúng tiến độ | All deliveries are running *on schedule*. | Mọi chuyến giao hàng đều đúng tiến độ.
`),
  topic('manufacturing', 'Sản xuất và kỹ thuật', 'Nhà máy, máy móc, an toàn, chất lượng.', `
factory | n | nhà máy | The *factory* employs four hundred people. | Nhà máy có bốn trăm nhân viên.
assembly line | n | dây chuyền lắp ráp | The *assembly line* stopped for an hour. | Dây chuyền lắp ráp ngừng một tiếng.
manufacture | v | sản xuất (bằng máy) | The plant *manufactures* car parts. | Nhà máy sản xuất linh kiện ô tô.
machinery | n | máy móc (không đếm được) | Only trained staff may operate this *machinery*. | Chỉ người đã được đào tạo mới được vận hành máy móc này.
operate | v | vận hành | The man is *operating* a forklift. | Người đàn ông đang lái xe nâng.
quality control | n | kiểm soát chất lượng | Each unit passes through *quality control*. | Mỗi sản phẩm đều qua khâu kiểm soát chất lượng.
inspect | v | kiểm tra kỹ | Engineers *inspect* the bridge twice a year. | Kỹ sư kiểm tra cây cầu hai lần mỗi năm.
component | n | linh kiện, bộ phận | The *components* are made in Vietnam. | Các linh kiện được sản xuất ở Việt Nam.
raw material | n | nguyên liệu thô | The price of *raw materials* has fallen. | Giá nguyên liệu thô đã giảm.
output | n | sản lượng | Daily *output* has doubled since May. | Sản lượng mỗi ngày đã tăng gấp đôi từ tháng Năm.
capacity | n | công suất, sức chứa | The plant is running at full *capacity*. | Nhà máy đang chạy hết công suất.
efficient | adj | hiệu quả, ít tốn | The new ovens are more *efficient*. | Các lò mới ít tốn năng lượng hơn.
malfunction | n | sự trục trặc | A *malfunction* shut down the whole system. | Một trục trặc làm cả hệ thống ngừng chạy.
safety regulations | n | quy định an toàn | All visitors must follow *safety regulations*. | Mọi khách tham quan phải tuân theo quy định an toàn.
protective gear | n | đồ bảo hộ | *Protective gear* must be worn in this area. | Phải mặc đồ bảo hộ trong khu vực này.
prototype | n | mẫu thử nghiệm đầu tiên | The team tested the *prototype* outdoors. | Nhóm đã thử mẫu đầu tiên ở ngoài trời.
durable | adj | bền | The bags are made of *durable* fabric. | Những chiếc túi làm bằng vải bền.
upgrade | v | nâng cấp | We plan to *upgrade* our equipment this year. | Năm nay chúng tôi định nâng cấp thiết bị.
technician | n | kỹ thuật viên | A *technician* is on the way. | Kỹ thuật viên đang trên đường tới.
procedure | n | quy trình, thủ tục | Follow the *procedure* in the manual. | Hãy làm theo quy trình trong sách hướng dẫn.
`),
  topic('property', 'Nhà đất và xây dựng', 'Thuê nhà, sửa chữa, công trình. Có trong tranh Part 1 và tin rao ở Part 7.', `
lease | n | hợp đồng thuê | The *lease* runs for two years. | Hợp đồng thuê có thời hạn hai năm.
tenant | n | người thuê | The *tenant* pays for electricity. | Người thuê tự trả tiền điện.
landlord | n | chủ nhà cho thuê | The *landlord* agreed to paint the walls. | Chủ nhà đồng ý sơn lại tường.
property | n | bất động sản, tài sản | The *property* is close to a train station. | Bất động sản này gần một ga tàu.
real estate agent | n | người môi giới nhà đất | A *real estate agent* showed us three houses. | Người môi giới dẫn chúng tôi xem ba căn nhà.
renovation | n | sự cải tạo | The library is closed for *renovation*. | Thư viện đóng cửa để cải tạo.
construction | n | sự xây dựng | *Construction* of the stadium starts in April. | Việc xây sân vận động bắt đầu vào tháng Tư.
contractor | n | nhà thầu | The *contractor* finished the roof early. | Nhà thầu làm xong mái nhà sớm.
blueprint | n | bản vẽ thiết kế | They are looking at a *blueprint*. | Họ đang xem một bản vẽ.
furnished | adj | có sẵn nội thất | The apartment is fully *furnished*. | Căn hộ có đầy đủ nội thất.
spacious | adj | rộng rãi | It has a *spacious* kitchen. | Nhà có căn bếp rộng rãi.
utilities | n | điện, nước, gas | *Utilities* are included in the rent. | Tiền thuê đã gồm điện nước.
rent | n | tiền thuê | The *rent* is due on the first of the month. | Tiền thuê phải trả vào ngày đầu tháng.
residential | adj | thuộc khu dân cư | This is a quiet *residential* area. | Đây là khu dân cư yên tĩnh.
plumbing | n | hệ thống ống nước | The *plumbing* needs to be repaired. | Hệ thống ống nước cần sửa.
scaffolding | n | giàn giáo | *Scaffolding* has been set up beside the building. | Giàn giáo đã được dựng cạnh toà nhà.
ladder | n | cái thang | A *ladder* is leaning against the wall. | Một cái thang đang dựa vào tường.
pave | v | lát, trải nhựa đường | The crew is *paving* the road. | Đội thi công đang trải nhựa đường.
permit | n | giấy phép | You need a building *permit* for the garage. | Bạn cần giấy phép xây dựng cho nhà để xe.
convenient | adj | thuận tiện | The office is in a *convenient* location. | Văn phòng ở vị trí thuận tiện.
`),
  topic('health', 'Sức khoẻ và ăn uống', 'Phòng khám, nhà hàng, đặt tiệc.', `
appointment | n | cuộc hẹn (khám, gặp) | I'd like to make an *appointment* with Dr. Lee. | Tôi muốn đặt hẹn với bác sĩ Lee.
prescription | n | đơn thuốc | You can pick up your *prescription* after four. | Bạn có thể lấy thuốc theo đơn sau bốn giờ.
pharmacy | n | hiệu thuốc | The *pharmacy* is next to the clinic. | Hiệu thuốc ở cạnh phòng khám.
physician | n | bác sĩ | Ask your *physician* before taking this medicine. | Hãy hỏi bác sĩ trước khi dùng thuốc này.
patient | n | bệnh nhân | The *patient* is waiting in room two. | Bệnh nhân đang chờ ở phòng số hai.
checkup | n | buổi khám tổng quát | Employees can get a free annual *checkup*. | Nhân viên được khám sức khoẻ miễn phí hằng năm.
symptom | n | triệu chứng | Call us if the *symptoms* return. | Hãy gọi cho chúng tôi nếu triệu chứng quay lại.
treatment | n | sự điều trị | The *treatment* takes about six weeks. | Việc điều trị mất khoảng sáu tuần.
insurance | n | bảo hiểm | Does your *insurance* cover dental care? | Bảo hiểm của bạn có chi trả khám răng không?
medical history | n | tiền sử bệnh | Please fill out the *medical history* form. | Vui lòng điền vào mẫu tiền sử bệnh.
recover | v | hồi phục | He needs a week to *recover*. | Anh ấy cần một tuần để hồi phục.
caterer | n | bên phục vụ tiệc | The *caterer* will bring food for sixty people. | Bên phục vụ tiệc sẽ mang đồ ăn cho sáu mươi người.
cuisine | n | ẩm thực, món ăn của một vùng | The restaurant serves Thai *cuisine*. | Nhà hàng phục vụ món Thái.
ingredient | n | nguyên liệu nấu ăn | All *ingredients* come from local farms. | Mọi nguyên liệu đều từ nông trại trong vùng.
vegetarian | adj | chay | Is there a *vegetarian* option on the menu? | Thực đơn có món chay không?
beverage | n | đồ uống | Hot *beverages* are served until ten. | Đồ uống nóng được phục vụ tới mười giờ.
dietary | adj | thuộc chế độ ăn | Let us know about any *dietary* restrictions. | Hãy cho biết nếu bạn cần kiêng món nào.
pour | v | rót | A waiter is *pouring* water into a glass. | Người phục vụ đang rót nước vào ly.
specialty | n | món đặc sản, thế mạnh | Seafood soup is the chef's *specialty*. | Súp hải sản là món sở trường của đầu bếp.
reserve | v | đặt trước, giữ chỗ | I'd like to *reserve* a table for six. | Tôi muốn đặt bàn cho sáu người.
`),
];
