// Đề thi thử TOEIC rút gọn, 30 câu tự soạn, chia theo tỷ lệ số câu của đề thật: 1, 4, 6, 5, 5, 2, 7.
import type { Question } from '../types';
import { q } from './quiz';

const reply = (text: string) => `Bạn nghe: "${text}"\nChọn câu đáp lại hợp lý nhất.`;

const c1 = `Man: Hi, Grace. Did the caterer get back to you about Friday's awards dinner?
Woman: Yes, just now. They can do the menu we chose, but they need the final number of guests by tomorrow.
Man: Tomorrow? Half the invitations haven't been answered.
Woman: I know. I could send everyone a reminder this afternoon.
Man: Good. And I'll phone the managers myself. They tend to ignore e-mail.\n\n`;
const c2 = `Woman: Welcome to Lakeside Rentals. How can I help you?
Man: I'd like to rent a bicycle for the day. Is there a map of the trails?
Woman: Right here. Most visitors take the Blue Trail, but part of it is flooded. If you'd like something flat, I'd go with the one that ends at the lighthouse.
Man: Sounds perfect. I'd like to get some photos there.
Woman: Great. I'll just need to see a photo ID before you go.

Bảng đường đi xe đạp
Blue Trail: kết thúc ở Pine Forest
Red Trail: kết thúc ở Lighthouse
Green Trail: kết thúc ở Old Mill
Yellow Trail: kết thúc ở Visitor Center\n\n`;
const t1 = `Attention, passengers on the 4:15 train to Milford. Due to a signal problem, this train will now depart at 4:50 from platform 7, not platform 3. If you have a connecting train in Milford, please speak to one of our staff members at the information desk, and they will help you change your ticket at no extra cost. We are sorry for the delay.\n\n`;
const t2 = `Thanks for joining today's sales meeting. The good news is that our new running shoe sold out in most cities. The bad news is that customers are writing to complain that they can't find their size. Our factory is already running day and night. So I've been talking with a second manufacturer, and their samples are on the table behind you. Please take a look at them during the break and write down what you think.\n\n`;
const e1 = `Dear Mr. Novak,

Thank you for speaking with us last week about the position of warehouse supervisor. We were impressed by your experience and would like to invite you to a second interview on April 18. ---(1)---. You will also have a chance to tour the building. If this date does not suit you, please contact me ---(2)--- so that we can arrange another time.\n\n`;
const r1 = `To: Priya Nair
From: Hugo Lindt, Lindt Interiors
Date: October 2
Subject: Your kitchen

Dear Ms. Nair,
Thank you for choosing us again. The cabinets you ordered came in this morning, a week ahead of schedule. Our crew could therefore begin on October 7 instead of October 14, if that suits you. The work should still take about four days. Please note that the water will be shut off on the first day, so you may want to plan your meals accordingly. The remaining balance is due when the job is complete.
Hugo Lindt\n\n`;
const r2 = `RIVERSIDE COMMUNITY CENTER - Fall evening classes
Monday: Watercolor Painting, instructor J. Marsh, $60
Tuesday: Basic Home Repair, instructor L. Cho, $75
Wednesday: Italian Cooking, instructor R. Bassi, $90
Thursday: Digital Photography, instructor A. Novak, $80
Members receive 10 percent off. Classes with fewer than eight students will be canceled and fees refunded.

E-mail
To: Riverside Community Center
From: Celia Ward
Date: September 9
I signed up for the class on fixing things around the house, but I have just learned that I must work that evening all season. Could I switch to the photography class? I understand there is a price difference and am happy to pay it. I have been a member since last year, so my discount should still apply.

E-mail
To: Celia Ward
From: Riverside Community Center
Date: September 10
I have made the change you requested. You are the eighth person to sign up, so the class will run. It starts on September 24. Please bring your own camera.\n\n`;

export const TOEIC_EXAM: Question[] = [
  q('x1', 1, 'Tranh: một người đàn ông đang quỳ gối, vặn ốc bánh xe đạp. Hộp dụng cụ mở ở bên cạnh.\nCâu nào mô tả đúng?',
    ['A man is repairing a bicycle.', 'Đúng hành động và đúng vật.'], ['A man is riding a bicycle.', 'Đúng vật, sai hành động.'], ['Some tools are being put away.', 'Dụng cụ đang được dùng, không ai cất đi.'], ['A bicycle is leaning against a wall.', 'Tranh không nhắc tới bức tường.']),

  q('x2', 2, reply('Who\'s leading the training session this afternoon?'),
    ['It\'s been moved to next week.', 'Đúng. Gián tiếp: chiều nay không có buổi nào.'], ['The train leaves at three.', '"train" nghe gần "training".'], ['Yes, it was very helpful.', 'Câu hỏi Who không trả lời bằng Yes.']),
  q('x3', 2, reply('Would you like a paper receipt or an e-mailed one?'),
    ['An e-mail is fine.', 'Đúng. Chọn một trong hai.'], ['Yes, I would.', 'Câu lựa chọn không trả lời bằng Yes.'], ['I read it in the paper.', '"paper" ở đây là tờ báo.']),
  q('x4', 2, reply('I can\'t open the file you sent me.'),
    ['I\'ll send it again in another format.', 'Đúng. Đưa ra cách xử lý.'], ['We open at ten.', '"open" bị đổi sang nghĩa mở cửa hàng.'], ['It\'s in the top drawer.', 'Tập tin gửi qua mạng, không nằm trong ngăn kéo.']),
  q('x5', 2, reply('When is the deadline for the budget proposal?'),
    ['Didn\'t Karen tell you?', 'Đúng. Hỏi lại, ý là Karen đã được báo.'], ['About two million dollars.', 'Trả lời cho How much.'], ['The line was very long.', '"line" nghe gần "deadline".']),

  q('x6', 3, `${c1}What are the speakers discussing?`,
    ['Plans for a dinner', 'Đúng. "Friday\'s awards dinner".'], ['A restaurant review', 'Có đồ ăn nhưng không ai đánh giá nhà hàng.'], ['A job applicant', 'Không nhắc tới.'], ['A change in a menu', 'Thực đơn đã chọn được giữ nguyên.']),
  q('x7', 3, `${c1}Why does the man say, "Half the invitations haven't been answered"?`,
    ['To express concern about a deadline', 'Đúng. Hạn là ngày mai mà chưa biết số khách.'], ['To suggest canceling an event', 'Họ vẫn tiếp tục chuẩn bị.'], ['To criticize a caterer', 'Bên nấu ăn không làm gì sai.'], ['To request more invitations', 'Thiệp đã gửi, chỉ thiếu trả lời.']),
  q('x8', 3, `${c1}What does the man say he will do?`,
    ['Call some colleagues', 'Đúng. "I\'ll phone the managers myself".'], ['Send a reminder', 'Việc của người nữ.'], ['Choose a menu', 'Đã chọn xong.'], ['Meet with a caterer', 'Không nhắc tới.']),
  q('x9', 3, `${c2}Who most likely is the woman?`,
    ['A rental shop employee', 'Đúng. "Welcome to Lakeside Rentals".'], ['A photographer', 'Người nam mới muốn chụp ảnh.'], ['A park ranger', 'Có đường mòn, nhưng cô ấy làm ở tiệm cho thuê.'], ['A bus driver', 'Không nhắc tới.']),
  q('x10', 3, `${c2}Look at the graphic. Which trail does the woman recommend?`,
    ['Red Trail', 'Đúng. "the one that ends at the lighthouse", tra bảng ra Red.'], ['Blue Trail', 'Đường này đang bị ngập một đoạn.'], ['Green Trail', 'Kết thúc ở Old Mill.'], ['Yellow Trail', 'Kết thúc ở Visitor Center.']),
  q('x11', 3, `${c2}What does the woman ask the man to do?`,
    ['Show some identification', 'Đúng. "I\'ll just need to see a photo ID".'], ['Take a photograph', '"photo" xuất hiện trong "photo ID".'], ['Pay a deposit', 'Không nhắc tới.'], ['Return a map', 'Không nhắc tới.']),

  q('x12', 4, `${t1}What is the announcement mainly about?`,
    ['A delayed departure', 'Đúng. 4:15 lùi sang 4:50.'], ['A canceled train', 'Tàu vẫn chạy.'], ['A new train route', 'Không có tuyến mới.'], ['An increase in ticket prices', 'Đổi vé không mất thêm tiền.']),
  q('x13', 4, `${t1}Why should some passengers go to the information desk?`,
    ['To change a ticket', 'Đúng. Dành cho người phải nối chuyến ở Milford.'], ['To request a refund', 'Chỉ nói đổi vé.'], ['To pick up luggage', 'Không nhắc tới.'], ['To find platform 7', 'Số sân ga đã được thông báo.']),
  q('x14', 4, `${t2}What problem does the speaker mention?`,
    ['A product is hard to find.', 'Đúng. "they can\'t find their size", hàng đã hết.'], ['A product is of poor quality.', 'Khách không chê chất lượng.'], ['A factory has closed.', 'Nhà máy đang chạy ngày đêm.'], ['Sales have fallen.', 'Ngược lại, bán hết hàng.']),
  q('x15', 4, `${t2}What does the speaker imply when he says, "Our factory is already running day and night"?`,
    ['It cannot produce any more.', 'Đúng. Vì vậy phải tìm nhà sản xuất thứ hai.'], ['Its workers should be paid more.', 'Không nhắc lương.'], ['It is noisy at night.', 'Hiểu theo nghĩa đen.'], ['It will soon be renovated.', 'Không nhắc tới.']),
  q('x16', 4, `${t2}What are the listeners asked to do during the break?`,
    ['Give their opinions of some samples', 'Đúng. "take a look... and write down what you think".'], ['Call some customers', 'Khách đã viết thư, không ai được bảo gọi.'], ['Move a table', 'Bàn chỉ là chỗ để hàng mẫu.'], ['Try on some uniforms', 'Hàng mẫu là giày.']),

  q('x17', 5, 'The ------- of the new branch has created more than forty jobs.',
    ['opening', 'Đúng. Giữa "the" và "of" cần danh từ.'], ['open', 'Tính từ hoặc động từ.'], ['opened', 'V2/V3.'], ['openly', 'Trạng từ.']),
  q('x18', 5, 'Customers may return any item ------- they have the original receipt.',
    ['as long as', 'Đúng. Theo sau là mệnh đề, nghĩa là miễn là.'], ['in case of', 'Theo sau phải là danh từ.'], ['due to', 'Theo sau phải là danh từ.'], ['unless', 'Đúng ngữ pháp nhưng ngược nghĩa.']),
  q('x19', 5, 'Mr. Reyes completed the entire report by -------.',
    ['himself', 'Đúng. "by himself" là tự mình.'], ['him', 'Không dùng để chỉ lại chính chủ ngữ.'], ['his', 'Cần danh từ phía sau, hoặc sai nghĩa.'], ['he', 'Không đứng sau giới từ.']),
  q('x20', 5, 'The conference room should ------- at least one day in advance.',
    ['be reserved', 'Đúng. Phòng được đặt, nên là bị động sau "should".'], ['reserve', 'Chủ động, mà phòng không tự đặt.'], ['reserving', 'Sau "should" cần động từ nguyên mẫu.'], ['have reserved', 'Chủ động và chỉ quá khứ.']),
  q('x21', 5, 'Because of its ------- location near the station, the hotel is popular with business travelers.',
    ['convenient', 'Đúng. Gần nhà ga nên thuận tiện.'], ['considerate', 'Chu đáo, dùng cho người.'], ['confidential', 'Bảo mật, dùng cho thông tin.'], ['consecutive', 'Liên tiếp, dùng cho thời gian.']),

  q('x22', 6, `${e1}Chỗ trống (1): câu nào phù hợp nhất?`,
    ['During this visit, you will meet the rest of the team.', 'Đúng. "this visit" chỉ buổi phỏng vấn vừa nhắc, và câu sau "also" thêm một hoạt động nữa.'],
    ['Unfortunately, the position has been filled.', 'Trái với lời mời.'],
    ['We hope you enjoyed the tour.', 'Buổi tham quan chưa diễn ra.'],
    ['Your order will be shipped on that date.', 'Đây không phải thư đặt hàng.']),
  q('x23', 6, `${e1}Chỗ trống (2)`,
    ['promptly', 'Đúng. Báo sớm để còn sắp xếp.'], ['rarely', 'Hiếm khi, trái nghĩa cần.'], ['formerly', 'Trước đây.'], ['nearly', 'Gần như.']),

  q('x24', 7, `${r1}Why did Mr. Lindt write the e-mail?`,
    ['To propose an earlier start date', 'Đúng. Tủ về sớm nên đề nghị ngày 7 thay vì 14.'], ['To apologize for a delay', 'Hàng tới sớm một tuần.'], ['To request a deposit', 'Chỉ nói phần còn lại trả khi xong việc.'], ['To recommend a plumber', 'Cắt nước chỉ là lưu ý.']),
  q('x25', 7, `${r1}What is suggested about Ms. Nair?`,
    ['She has been a customer before.', 'Đúng. Bằng chứng: "Thank you for choosing us again".'], ['She will be away in October.', 'Không nhắc tới.'], ['She has paid in full.', 'Vẫn còn "remaining balance".'], ['She designs kitchens.', 'Cô ấy là khách hàng.']),
  q('x26', 7, `${r1}The word "suits" in the message is closest in meaning to`,
    ['is convenient for', 'Đúng. "nếu ngày đó tiện cho bạn".'], ['dresses', 'Nghĩa liên quan quần áo, không hợp.'], ['matches the color of', 'Không nói về màu.'], ['takes legal action against', 'Nhầm với "sues".']),
  q('x27', 7, `${r2}On what day was Ms. Ward's original class?`,
    ['Tuesday', 'Đúng. "fixing things around the house" = Basic Home Repair, tra lịch ra thứ Ba.'], ['Monday', 'Lớp vẽ.'], ['Wednesday', 'Lớp nấu ăn.'], ['Thursday', 'Đây là lớp mới của cô ấy.']),
  q('x28', 7, `${r2}How much will Ms. Ward's new class cost her in total?`,
    ['$72', 'Đúng. Lớp chụp ảnh 80 đô la, hội viên giảm 10%.'], ['$80', 'Quên phần giảm cho hội viên.'], ['$75', 'Giá lớp sửa nhà.'], ['$67.50', 'Giá lớp cũ sau khi giảm.']),
  q('x29', 7, `${r2}What is indicated about the photography class?`,
    ['It would have been canceled without Ms. Ward.', 'Đúng. Cô ấy là người thứ tám, mà lớp dưới tám người sẽ bị hủy. Phải ghép lịch với email cuối.'], ['It is taught by Ms. Cho.', 'L. Cho dạy lớp sửa nhà.'], ['It provides cameras to students.', 'Học viên phải tự mang máy.'], ['It is the most expensive class.', 'Lớp nấu ăn 90 đô la.']),
  q('x30', 7, `${r2}Why does Ms. Ward want to change classes?`,
    ['Her work schedule conflicts with the class.', 'Đúng. "I must work that evening all season".'], ['Her class was canceled.', 'Lớp cũ không bị hủy.'], ['She finds the class too expensive.', 'Cô ấy sẵn sàng trả thêm.'], ['She already knows the subject.', 'Không nhắc tới.']),
];
