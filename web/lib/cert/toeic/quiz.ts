// Câu hỏi luyện từng phần TOEIC, tự soạn. Phần nghe được chép thành lời thoại vì trang không có âm thanh.
import type { Question } from '../types';

// Đáp án đúng luôn viết đầu tiên, giao diện tự xáo thứ tự khi hiển thị.
export const q = (id: string, domain: number, stem: string, ...options: [text: string, why: string][]): Question => ({
  id: `toeic-${id}`, domain, stem, options: options.map((o) => o[0]), answer: [0], why: options.map((o) => o[1]),
});

const picture = (text: string) => `Tranh: ${text}\nCâu nào mô tả đúng?`;
const reply = (text: string) => `Bạn nghe: "${text}"\nChọn câu đáp lại hợp lý nhất.`;

const part1: Question[] = [
  q('p1-1', 1, picture('một người phụ nữ mặc áo khoác, đứng cạnh kệ sách, tay với lên lấy một cuốn ở kệ trên cùng.'),
    ['She\'s reaching for an item on a shelf.', 'Đúng. "reach for" là với tay lấy, "item" là từ khái quát cho cuốn sách.'],
    ['She\'s putting on a jacket.', 'Cô ấy đã mặc áo rồi. "putting on" là đang mặc vào, phải là "wearing".'],
    ['She\'s reading a book.', 'Có sách nhưng chưa đọc. Đúng vật, sai hành động.'],
    ['She\'s assembling a bookshelf.', 'Kệ đã có sẵn, không ai lắp ráp nó.']),
  q('p1-2', 1, picture('phòng họp trống, sáu chiếc ghế xếp quanh một bàn dài, trên tường có màn hình. Không có ai.'),
    ['Some chairs have been arranged around a table.', 'Đúng. "have been arranged" tả kết quả đã xong, không cần có người.'],
    ['Some chairs are being arranged around a table.', '"are being arranged" đòi hỏi có người đang xếp ghế.'],
    ['Some people are attending a meeting.', 'Tranh không có người.'],
    ['A screen is being mounted on the wall.', 'Màn hình đã gắn xong, không ai đang gắn.']),
  q('p1-3', 1, picture('hai người đàn ông đội mũ bảo hộ, cùng nhìn vào một bản vẽ trải trên bàn ở công trường.'),
    ['The men are examining a document.', 'Đúng. Bản vẽ được gọi khái quát là "document".'],
    ['The men are shaking hands.', 'Tay họ không bắt nhau.'],
    ['One of the men is climbing a ladder.', 'Công trường gợi tới cái thang, nhưng tranh không có.'],
    ['The men are removing their helmets.', 'Họ đang đội mũ, không tháo ra.']),
  q('p1-4', 1, picture('một xe tải mở thùng sau, một công nhân đang bê thùng hàng từ xe xuống.'),
    ['A worker is unloading a vehicle.', 'Đúng. "vehicle" là từ khái quát cho xe tải.'],
    ['A worker is driving a truck.', 'Xe đang đỗ, người này ở ngoài xe.'],
    ['Some boxes are stacked against a fence.', 'Tranh không nhắc tới hàng rào.'],
    ['A truck is being washed.', 'Không ai rửa xe.']),
  q('p1-5', 1, picture('quầy trái cây ngoài chợ, táo và cam xếp đầy các giỏ. Không có người.'),
    ['Some fruit is being displayed.', 'Đúng. "being displayed" là ngoại lệ: hàng đang được trưng bày, không cần có người.'],
    ['Some fruit is being weighed.', 'Cần có người đang cân.'],
    ['The baskets are empty.', 'Các giỏ đang đầy.'],
    ['A vendor is serving customers.', 'Không có người trong tranh.']),
  q('p1-6', 1, picture('một nhóm người ngồi trong quán cà phê. Một người đàn ông đứng, đang rót nước vào ly.'),
    ['A man is pouring a beverage.', 'Đúng. Chỉ một người rót, và "beverage" là đồ uống nói chung.'],
    ['They are all standing.', 'Chỉ một người đứng. Sai số lượng.'],
    ['Some people are ordering at a counter.', 'Họ đang ngồi, không ở quầy.'],
    ['A man is washing some glasses.', 'Có ly nhưng hành động là rót.']),
];

const part2: Question[] = [
  q('p2-1', 2, reply('Who\'s going to book the flights to Osaka?'),
    ['Marcus said he\'d take care of it.', 'Đúng. Cho biết người làm.'],
    ['It\'s a very good book.', 'Lặp chữ "book" với nghĩa quyển sách.'],
    ['At eight thirty tomorrow.', 'Trả lời cho When.']),
  q('p2-2', 2, reply('When will the new menu be ready?'),
    ['The chef is still working on it.', 'Đúng. Gián tiếp: chưa có ngày vì chưa xong.'],
    ['I\'m ready to order.', 'Lặp "ready", và "menu" gợi tới gọi món.'],
    ['In the kitchen.', 'Trả lời cho Where.']),
  q('p2-3', 2, reply('Why was the staff meeting postponed?'),
    ['Didn\'t you get the e-mail?', 'Đúng. Hỏi lại, ý là lý do đã có trong email.'],
    ['Yes, it was a long meeting.', 'Câu hỏi Why không trả lời bằng Yes.'],
    ['In the main conference room.', 'Trả lời cho Where.']),
  q('p2-4', 2, reply('Would you mind closing the window?'),
    ['Not at all.', 'Đúng. "Không phiền", tức là đồng ý.'],
    ['Yes, it closes at six.', '"close" bị đổi sang nghĩa giờ đóng cửa.'],
    ['The one by the door.', 'Trả lời cho Which one.']),
  q('p2-5', 2, reply('Should we meet in your office or mine?'),
    ['Either is fine with me.', 'Đúng. Cái nào cũng được.'],
    ['Yes, we should.', 'Câu hỏi chọn A hoặc B không trả lời bằng Yes.'],
    ['It was nice to meet you, too.', 'Lặp "meet" với nghĩa làm quen.']),
  q('p2-6', 2, reply('The copier on the third floor isn\'t working again.'),
    ['I\'ll call the technician.', 'Đúng. Đưa ra cách xử lý cho sự cố.'],
    ['Two cups of coffee, please.', '"coffee" nghe gần giống "copier".'],
    ['He works on the fourth floor.', 'Lặp "work" và "floor", không có "he" nào trong câu nói.']),
  q('p2-7', 2, reply('You\'ve already submitted the expense report, haven\'t you?'),
    ['I\'m just waiting for one more receipt.', 'Đúng. Gián tiếp nói là chưa nộp.'],
    ['It was quite expensive.', '"expensive" nghe gần "expense".'],
    ['The reporter called earlier.', '"reporter" nghe gần "report".']),
  q('p2-8', 2, reply('How do I get to the train station from here?'),
    ['There\'s a map by the entrance.', 'Đúng. Gián tiếp: chỉ chỗ xem đường.'],
    ['The training starts at noon.', '"training" nghe gần "train".'],
    ['About two hundred people.', 'Trả lời cho How many.']),
  q('p2-9', 2, reply('Why don\'t we order lunch for the team?'),
    ['Great idea. I\'ll ask what they want.', 'Đúng. "Why don\'t we" là lời gợi ý.'],
    ['Because they weren\'t hungry.', 'Hiểu nhầm là câu hỏi lý do.'],
    ['The product launch went well.', '"launch" nghe gần "lunch".']),
  q('p2-10', 2, reply('Where did you put the signed contracts?'),
    ['Ms. Doyle has them.', 'Đúng. Hỏi nơi nhưng trả lời ai đang giữ, vẫn cho biết tìm ở đâu.'],
    ['Yes, I signed it.', 'Câu hỏi Where không trả lời bằng Yes.'],
    ['I\'ll contact them tomorrow.', '"contact" nghe gần "contracts".']),
  q('p2-11', 2, reply('Do you have this jacket in a larger size?'),
    ['Let me check the stockroom.', 'Đúng. Chưa biết, để đi xem.'],
    ['It\'s a large company.', 'Lặp "large" sai ngữ cảnh.'],
    ['Cash or credit card?', 'Khách chưa quyết định mua.']),
  q('p2-12', 2, reply('How was the marketing workshop?'),
    ['I learned quite a lot.', 'Đúng. "How was" hỏi cảm nhận.'],
    ['By bus, actually.', 'Trả lời cho "How did you get there".'],
    ['At the supermarket.', '"supermarket" nghe gần "marketing".']),
];

const c1 = `Woman: Hi, this is Elena from the sales department. I reserved the large meeting room for Thursday, but I just found out our clients can't come until Friday. Is it free then?
Man: Let me look. It's booked in the morning, but it's open from two o'clock on.
Woman: Two works for us. Oh, and the last time I was in there, the projector kept shutting off.
Man: We replaced it last week, so you shouldn't have any trouble. I'll send you a new confirmation right away.\n\n`;
const c2 = `Man: Excuse me. I bought this blender here on Monday, but the lid doesn't fit properly.
Woman: I'm sorry about that. Do you have your receipt?
Man: I'm afraid I threw it away. I paid with my store card, though.
Woman: Then I can find the purchase in our system. We're out of that model right now, but another shipment arrives tomorrow.
Man: I live an hour away.
Woman: In that case, why don't I have one delivered to your home? There won't be any charge.\n\n`;
const c3 = `Man: Nadia, how many people have signed up for Saturday's walking tour?
Woman: Twenty-two so far. I was going to use the small bus to take them to the starting point.
Man: That won't be enough seats. We'd better take the next size up.
Woman: You're right. I'll call the rental company now and change the booking.

Bảng giá thuê xe
Van: 12 chỗ
Minibus: 20 chỗ
Coach: 35 chỗ
Double-decker: 70 chỗ\n\n`;

const part3: Question[] = [
  q('p3-1', 3, `${c1}Why is the woman calling?`,
    ['To change a reservation', 'Đúng. Cô ấy đã đặt thứ Năm và muốn chuyển sang thứ Sáu.'],
    ['To cancel a client visit', 'Khách chỉ đến muộn hơn một ngày, không hủy.'],
    ['To order a projector', 'Máy chiếu chỉ được nhắc thêm ở giữa bài.'],
    ['To ask for directions', 'Không ai hỏi đường.']),
  q('p3-2', 3, `${c1}What problem does the woman mention?`,
    ['Some equipment did not work properly.', 'Đúng. "the projector kept shutting off" được nói khái quát thành thiết bị trục trặc.'],
    ['A room was too small.', 'Phòng lớn, không ai chê nhỏ.'],
    ['A colleague was late.', 'Khách mới là người đổi ngày.'],
    ['A door was locked.', 'Không nhắc tới.']),
  q('p3-3', 3, `${c1}What does the man say he will do?`,
    ['Send a confirmation', 'Đúng. Câu cuối: "I\'ll send you a new confirmation".'],
    ['Replace a projector', 'Đã thay tuần trước. Đúng việc, sai thời điểm.'],
    ['Contact some clients', 'Khách là của người nữ.'],
    ['Prepare a room', 'Anh ấy không nói sẽ chuẩn bị phòng.']),
  q('p3-4', 3, `${c2}Where most likely are the speakers?`,
    ['At an appliance store', 'Đúng. Máy xay, "I bought this here", "store card".'],
    ['At a restaurant', 'Máy xay gợi tới bếp, nhưng đây là việc mua bán.'],
    ['At a delivery company', 'Giao hàng chỉ là giải pháp ở cuối.'],
    ['At a repair shop', 'Hàng được đổi, không sửa.']),
  q('p3-5', 3, `${c2}Why does the man say, "I live an hour away"?`,
    ['To indicate that returning would be inconvenient', 'Đúng. Hàng ngày mai mới về, mà quay lại thì xa.'],
    ['To explain why he arrived late', 'Không có chuyện đến muộn.'],
    ['To ask for a ride home', 'Người nữ hiểu là cần giao hàng, không phải chở về.'],
    ['To recommend a different store', 'Không nhắc cửa hàng khác.']),
  q('p3-6', 3, `${c2}What does the woman offer to do?`,
    ['Have an item delivered for free', 'Đúng. "have one delivered... There won\'t be any charge".'],
    ['Give the man a refund', 'Không nói tới hoàn tiền.'],
    ['Print a new receipt', 'Cô ấy chỉ tìm giao dịch trong hệ thống.'],
    ['Repair the lid', 'Hàng được đổi mới.']),
  q('p3-7', 3, `${c3}What are the speakers preparing for?`,
    ['A tour', 'Đúng. "Saturday\'s walking tour".'],
    ['A job fair', 'Không nhắc tới.'],
    ['A company relocation', 'Thuê xe để đưa khách, không phải chuyển văn phòng.'],
    ['A sports competition', '"walking" ở đây là đi bộ tham quan.']),
  q('p3-8', 3, `${c3}Look at the graphic. Which vehicle will the speakers most likely use?`,
    ['Coach', 'Đúng. 22 người vượt 20 chỗ của minibus, cỡ kế tiếp là 35 chỗ.'],
    ['Minibus', 'Đây là "small bus" định dùng lúc đầu, nhưng thiếu chỗ.'],
    ['Van', 'Chỉ 12 chỗ.'],
    ['Double-decker', '"the next size up" là lớn hơn một cỡ, không phải lớn nhất.']),
  q('p3-9', 3, `${c3}What will the woman most likely do next?`,
    ['Make a phone call', 'Đúng. "I\'ll call the rental company now".'],
    ['Drive to a starting point', 'Đó là việc của thứ Bảy.'],
    ['Print a list of names', 'Không nhắc tới.'],
    ['Speak to a tour guide', 'Cô ấy gọi công ty cho thuê xe.']),
];

const t1 = `Hello, this is a message for Mr. Alvarez. It's Joan calling from Brightwater Dental. I'm calling about your cleaning on Wednesday at ten. Unfortunately, Dr. Shah will be away at a conference that day. She has openings on Thursday afternoon and Friday morning. Please call us back at 555-0142 to let us know which you prefer. And since it's your first visit, please fill out the patient form on our website before you come in.\n\n`;
const t2 = `Good morning, everyone. Before we open the doors, I have a quick update. As you know, our outdoor furniture hasn't been selling as well as we'd hoped. So starting today, all patio tables and chairs are thirty percent off. I need two people to move the displays to the front entrance. It's a big job, and we open in forty minutes. Once that's done, Karim will hand out the new price tags.\n\n`;
const t3 = `You're listening to City Radio. In local news, the Harbor Bridge will close for repairs this Monday and is expected to reopen in six weeks. The city is encouraging commuters to take the ferry, which will run every fifteen minutes and will be free for the entire period. For schedules, visit the city's website. Up next, we'll talk with chef Lena Ortiz about her new restaurant downtown. Stay with us.\n\n`;

const part4: Question[] = [
  q('p4-1', 4, `${t1}What is the purpose of the message?`,
    ['To reschedule an appointment', 'Đúng. Bác sĩ vắng nên phải đổi ngày.'],
    ['To confirm an appointment', 'Lịch cũ không còn giữ được.'],
    ['To advertise a service', 'Tin gửi riêng cho một bệnh nhân.'],
    ['To announce a conference', 'Hội nghị chỉ là lý do bác sĩ vắng.']),
  q('p4-2', 4, `${t1}What is suggested about Mr. Alvarez?`,
    ['He is a new patient.', 'Đúng. "it\'s your first visit".'],
    ['He works at a clinic.', 'Joan mới là người làm ở phòng khám.'],
    ['He will attend a conference.', 'Bác sĩ Shah đi hội nghị.'],
    ['He called on Wednesday.', 'Thứ Tư là ngày hẹn cũ.']),
  q('p4-3', 4, `${t1}What is Mr. Alvarez asked to do before his visit?`,
    ['Complete a form', 'Đúng. "fill out the patient form".'],
    ['Pay a bill', 'Không nhắc tới.'],
    ['Visit the clinic in person', 'Mẫu đơn điền trên trang web.'],
    ['Bring identification', 'Không nhắc tới.']),
  q('p4-4', 4, `${t2}Who most likely are the listeners?`,
    ['Store employees', 'Đúng. Họ nghe trước giờ mở cửa và được giao việc.'],
    ['Customers', 'Khách chưa vào, cửa chưa mở.'],
    ['Furniture designers', 'Đồ nội thất là hàng bán.'],
    ['Delivery drivers', 'Không nhắc giao hàng.']),
  q('p4-5', 4, `${t2}What does the speaker imply when she says, "we open in forty minutes"?`,
    ['A task must be done quickly.', 'Đúng. Câu trước là "It\'s a big job", nên cần làm nhanh.'],
    ['The store will open later than usual.', 'Không có so sánh với giờ thường lệ.'],
    ['Employees may take a break.', 'Ngược lại, đang gấp.'],
    ['Customers have been complaining.', 'Không nhắc tới.']),
  q('p4-6', 4, `${t2}What will Karim do?`,
    ['Distribute some price tags', 'Đúng. "hand out" = "distribute".'],
    ['Move some furniture', 'Việc của hai người khác.'],
    ['Unlock the entrance', '"entrance" chỉ là nơi đặt hàng.'],
    ['Update a website', 'Không nhắc tới.']),
  q('p4-7', 4, `${t3}What is the news report mainly about?`,
    ['A bridge closure', 'Đúng. Tin chính nêu ngay sau lời chào.'],
    ['A new ferry terminal', 'Phà là phương án thay thế, không có bến mới.'],
    ['A restaurant opening', 'Đó là mục tiếp theo của chương trình.'],
    ['A change in bus fares', 'Không nhắc xe buýt.']),
  q('p4-8', 4, `${t3}What does the speaker say about the ferry?`,
    ['It will be free of charge.', 'Đúng. "will be free for the entire period".'],
    ['It will run once an hour.', 'Mười lăm phút một chuyến.'],
    ['It is being repaired.', 'Cây cầu mới phải sửa.'],
    ['It requires a reservation.', 'Trang web chỉ để xem lịch.']),
  q('p4-9', 4, `${t3}What will listeners most likely hear next?`,
    ['An interview', 'Đúng. "Up next, we\'ll talk with chef Lena Ortiz".'],
    ['A weather forecast', 'Không nhắc tới.'],
    ['A traffic update', 'Tin giao thông vừa nói xong.'],
    ['A cooking lesson', 'Có đầu bếp, nhưng cuộc nói chuyện là về nhà hàng.']),
];

const part5: Question[] = [
  q('p5-1', 5, 'The marketing team made a ------- to delay the campaign until spring.',
    ['decision', 'Đúng. Sau "a" cần danh từ.'], ['decide', 'Động từ.'], ['decisive', 'Tính từ, phía sau không có danh từ.'], ['decisively', 'Trạng từ.']),
  q('p5-2', 5, 'Please review the attached contract ------- before signing it.',
    ['carefully', 'Đúng. Câu đã đủ thành phần, cần trạng từ bổ nghĩa cho "review".'], ['careful', 'Tính từ, không bổ nghĩa cho động từ.'], ['care', 'Danh từ hoặc động từ.'], ['caring', 'Tính từ, nghĩa là chu đáo.']),
  q('p5-3', 5, 'All repair requests must be ------- through the online system.',
    ['submitted', 'Đúng. "must be + V3", yêu cầu được gửi đi.'], ['submit', 'Sau "be" không dùng động từ nguyên mẫu.'], ['submitting', 'Chủ động, mà yêu cầu không tự gửi.'], ['submission', 'Danh từ, không hợp nghĩa.']),
  q('p5-4', 5, 'Ms. Ito ------- as regional manager since 2019.',
    ['has served', 'Đúng. "since 2019" đi với hiện tại hoàn thành.'], ['serves', 'Hiện tại đơn không đi với "since" + mốc.'], ['will serve', 'Tương lai.'], ['is serving', 'Hiện tại tiếp diễn không đi với "since" + mốc.']),
  q('p5-5', 5, '------- the heavy rain, the outdoor concert went ahead as planned.',
    ['Despite', 'Đúng. Sau chỗ trống là danh từ, và hai ý trái ngược.'], ['Although', 'Liên từ, cần mệnh đề.'], ['Because of', 'Đúng ngữ pháp nhưng ngược nghĩa.'], ['However', 'Trạng từ nối, không đứng trước danh từ.']),
  q('p5-6', 5, 'The store will remain open ------- 9 P.M. during the holiday season.',
    ['until', 'Đúng. Việc mở cửa kéo dài đến 9 giờ.'], ['by', 'Dùng cho hạn chót của việc hoàn tất.'], ['within', 'Cần một khoảng thời gian.'], ['since', 'Cần mốc bắt đầu và thì hoàn thành.']),
  q('p5-7', 5, 'We look forward to ------- with your company again.',
    ['working', 'Đúng. "to" ở đây là giới từ nên theo sau là V-ing.'], ['work', 'Nhầm "to" với dấu hiệu nguyên mẫu.'], ['worked', 'V2/V3 không đứng sau giới từ.'], ['be worked', 'Bị động và sai dạng.']),
  q('p5-8', 5, 'Employees ------- wish to attend the seminar should register by Friday.',
    ['who', 'Đúng. Thay cho người và làm chủ ngữ của "wish".'], ['whose', 'Theo sau phải là danh từ.'], ['which', 'Dùng cho vật.'], ['whom', 'Làm tân ngữ, mà "wish" đang thiếu chủ ngữ.']),
  q('p5-9', 5, 'The number of online orders ------- significantly last quarter.',
    ['increased', 'Đúng. "last quarter" cần quá khứ đơn.'], ['increase', 'Sai thì, và "the number" là số ít.'], ['has increased', '"last quarter" là mốc đã qua, không dùng hoàn thành.'], ['increasing', 'Không làm động từ chính được.']),
  q('p5-10', 5, 'The new software is ------- easier to use than the previous version.',
    ['much', 'Đúng. "much" nhấn mạnh cho so sánh hơn.'], ['very', 'Không đi với so sánh hơn.'], ['more', '"more easier" là so sánh hai lần.'], ['most', 'Dùng cho so sánh nhất.']),
  q('p5-11', 5, 'All visitors must comply ------- the safety regulations.',
    ['with', 'Đúng. Cụm cố định "comply with".'], ['to', 'Không đi với "comply".'], ['for', 'Không đi với "comply".'], ['by', '"abide by" mới dùng "by".']),
  q('p5-12', 5, 'The technician will arrive ------- to fix the elevator, so please wait in the lobby.',
    ['shortly', 'Đúng. "sắp tới ngay", hợp với lời mời chờ.'], ['previously', 'Trước đây, trái với "will".'], ['exclusively', 'Chỉ dành riêng.'], ['respectively', 'Theo thứ tự tương ứng, cần một danh sách.']),
  q('p5-13', 5, 'Employees will be ------- for travel expenses within ten business days.',
    ['reimbursed', 'Đúng. "được hoàn tiền" cho chi phí đi lại.'], ['refrained', 'Kiềm chế, không dùng bị động như vậy.'], ['resolved', 'Giải quyết, dùng cho vấn đề.'], ['reserved', 'Đặt chỗ.']),
  q('p5-14', 5, 'When ------- the application, be sure to include two references.',
    ['submitting', 'Đúng. Rút gọn chủ động: người đọc là người nộp.'], ['submitted', 'Bị động: người đọc không bị nộp.'], ['submit', 'Sau "when" cần chủ ngữ hoặc dạng rút gọn.'], ['submission', 'Danh từ không nhận tân ngữ "the application".']),
  q('p5-15', 5, 'The warehouse has enough ------- to fill all orders this month.',
    ['inventory', 'Đúng. Hàng tồn kho.'], ['itinerary', 'Lịch trình đi lại, hình dạng gần giống.'], ['invoice', 'Hóa đơn, và là danh từ đếm được.'], ['inquiry', 'Câu hỏi, yêu cầu thông tin.']),
];

const e1 = `To: All employees
From: Facilities Department
Date: March 4
Subject: Parking area

The north parking area ---(1)--- from March 11 to March 15 while new lights are installed. ---(2)---, employees should park in the south area during that week. ---(3)---. We ---(4)--- your patience and expect the new lighting to make the area much safer.\n\n`;
const e2 = `Dear Ms. Farrow,

Thank you for your recent order. We are sorry to report that the oak bookcase you selected is ---(1)--- out of stock. Our supplier expects to send more in three weeks. ---(2)---. If so, we will ship it as soon as it arrives. ---(3)---, we can offer you the same model in walnut, which is available now. Please let us know ---(4)--- preference by replying to this e-mail.\n\n`;

const part6: Question[] = [
  q('p6-1', 6, `${e1}Chỗ trống (1)`,
    ['will be closed', 'Đúng. Email ngày 4/3 nói về 11/3, và bãi xe được đóng.'], ['was closed', 'Ngày 11/3 chưa tới.'], ['has closed', 'Hiện tại hoàn thành không hợp với khoảng ngày tương lai.'], ['closing', 'Không làm động từ chính được.']),
  q('p6-2', 6, `${e1}Chỗ trống (2)`,
    ['Therefore', 'Đúng. Bãi bắc đóng nên phải sang bãi nam.'], ['However', 'Hai câu không trái ngược.'], ['For example', 'Câu sau không phải ví dụ.'], ['Similarly', 'Không có sự so sánh.']),
  q('p6-3', 6, `${e1}Chỗ trống (3): câu nào phù hợp nhất?`,
    ['Extra spaces will also be available on Mill Street.', 'Đúng. Tiếp nối việc chỉ chỗ đậu xe thay thế.'],
    ['The lights in the lobby were replaced last year.', 'Có "lights" nhưng không liên quan tới việc đậu xe tuần này.'],
    ['These forms must be signed by a manager.', '"These forms" nhưng phía trước không nhắc mẫu đơn nào.'],
    ['The south area will be closed that week.', 'Mâu thuẫn với câu ngay trước.']),
  q('p6-4', 6, `${e1}Chỗ trống (4)`,
    ['appreciate', 'Đúng. "We appreciate your patience" là cụm quen thuộc.'], ['apologize', 'Phải là "apologize for".'], ['approve', 'Phê duyệt, không hợp nghĩa.'], ['apply', 'Áp dụng, nộp đơn.']),
  q('p6-5', 6, `${e2}Chỗ trống (1)`,
    ['temporarily', 'Đúng. Ba tuần nữa có hàng, nên chỉ tạm hết.'], ['permanently', 'Trái với câu sau.'], ['accidentally', 'Tình cờ, không hợp.'], ['formerly', 'Trước đây, không đi với "is".']),
  q('p6-6', 6, `${e2}Chỗ trống (2): câu nào phù hợp nhất?`,
    ['You may choose to wait for this item.', 'Đúng. Câu sau "If so, we will ship it" nối vào lựa chọn chờ.'],
    ['Your payment has been refunded in full.', 'Đã hoàn tiền thì không còn giao hàng.'],
    ['We hope you enjoyed your visit to our store.', 'Không liên quan tới "If so".'],
    ['The bookcase was delivered this morning.', 'Trái với việc hết hàng.']),
  q('p6-7', 6, `${e2}Chỗ trống (3)`,
    ['Alternatively', 'Đúng. Đưa ra lựa chọn thứ hai.'], ['As a result', 'Mẫu gỗ óc chó không phải hệ quả của việc chờ.'], ['In fact', 'Không phải nhấn mạnh ý trước.'], ['Afterward', 'Không phải trình tự thời gian.']),
  q('p6-8', 6, `${e2}Chỗ trống (4)`,
    ['your', 'Đúng. Sở thích của người nhận thư.'], ['our', 'Người viết không phải người chọn.'], ['their', 'Không có nhóm nào khác được nhắc.'], ['its', 'Không thay cho vật nào.']),
];

const r1 = `NOTICE TO RESIDENTS
The fitness room on the first floor will be closed from May 6 to May 10 so that new flooring can be put in. During this time, residents may use the gym at the Alder Street building at no cost. Simply show your resident card at the front desk. The swimming pool will stay open as usual. We regret any inconvenience.
Hillcrest Property Management\n\n`;
const r2 = `Rosa Lind (9:12 A.M.): Hi, Tom. The printer just told me that the brochures won't be ready until Friday.
Tom Baines (9:14 A.M.): The trade show opens Thursday.
Rosa Lind (9:15 A.M.): I know. I could ask the shop on Fifth Street. They did our business cards in one day.
Tom Baines (9:16 A.M.): Go for it. I'll send you the file again so you have the latest version.\n\n`;
const r3 = `Corner Bakery Expands
(June 2) After ten years on Hale Street, Corner Bakery will open a second shop in September. —[1]— Owner Ines Prado says the new location, near Central Station, will serve commuters who want a quick breakfast. —[2]— The original shop will keep its full menu and seating area. —[3]— Ms. Prado plans to hire twelve people by August. —[4]— Applications are available at both the bakery and its website.\n\n`;
const r4 = `INVOICE - Fenwick Office Supply
Customer: Dale Accounting    Order date: August 3
Item A: Desk lamp, 4 units, $100
Item B: Office chair, 2 units, $300
Item C: Paper, 10 boxes, $250
Item D: Whiteboard, 1 unit, $80
Orders over $500 qualify for free delivery.

E-mail
To: support@fenwick.example
From: Owen Dale
Date: August 9
Our order arrived yesterday, and most of it is in good condition. However, one of the two seats has a broken wheel. I would like a replacement rather than a refund, as we have a new employee starting on August 16.\n\n`;

const part7: Question[] = [
  q('p7-1', 7, `${r1}What is the purpose of the notice?`,
    ['To announce a temporary closure', 'Đúng. Phòng tập đóng từ 6 đến 10/5.'], ['To advertise a new gym', 'Phòng ở Alder Street chỉ là chỗ dùng tạm.'], ['To explain a fee increase', 'Bài nói miễn phí.'], ['To invite residents to an event', 'Không có sự kiện nào.']),
  q('p7-2', 7, `${r1}What must residents do to use the Alder Street gym?`,
    ['Present a card', 'Đúng. "show your resident card".'], ['Pay a small fee', '"at no cost" là miễn phí.'], ['Register online', 'Không nhắc tới.'], ['Call the property manager', 'Không nhắc tới.']),
  q('p7-3', 7, `${r2}At 9:14 A.M., what does Mr. Baines most likely mean when he writes, "The trade show opens Thursday"?`,
    ['The brochures will arrive too late.', 'Đúng. Thứ Sáu mới xong mà thứ Năm đã cần.'], ['He will be away on Friday.', 'Không nói tới lịch của anh ấy.'], ['The schedule has been changed.', 'Không có thay đổi nào.'], ['He has already packed the brochures.', 'Tờ quảng cáo còn chưa in.']),
  q('p7-4', 7, `${r2}What will Ms. Lind most likely do next?`,
    ['Contact a different printing shop', 'Đúng. "Go for it" là đồng ý với đề xuất hỏi tiệm ở Fifth Street.'], ['Order more business cards', 'Danh thiếp chỉ là ví dụ về tốc độ của tiệm.'], ['Revise a file', 'Anh Baines gửi lại file bản mới nhất.'], ['Cancel a trade show booth', 'Họ vẫn tham gia.']),
  q('p7-5', 7, `${r3}What is suggested about Corner Bakery?`,
    ['It has been in business for about a decade.', 'Đúng. "After ten years on Hale Street".'], ['It is moving to a new building.', 'Tiệm cũ vẫn mở, đây là tiệm thứ hai.'], ['It serves only breakfast.', 'Đáp án quá đà: chỉ nói tiệm mới phục vụ bữa sáng nhanh.'], ['It was sold to a new owner.', 'Không nhắc tới.']),
  q('p7-6', 7, `${r3}In which of the positions marked [1], [2], [3], and [4] does the following sentence best belong?\n"For that reason, it will offer mainly coffee and items to go."`,
    ['[2]', 'Đúng. "That reason" là khách đi làm cần ăn nhanh, "it" là địa điểm mới.'], ['[1]', 'Chưa có lý do nào để bán đồ mang đi.'], ['[3]', 'Câu trước nói về tiệm cũ có chỗ ngồi, trái với ý này.'], ['[4]', 'Câu trước nói về tuyển người.']),
  q('p7-7', 7, `${r3}The word "serve" in the second sentence is closest in meaning to`,
    ['meet the needs of', 'Đúng. Phục vụ nhu cầu của người đi làm.'], ['deliver', 'Tiệm không giao hàng cho họ.'], ['work as', 'Nghĩa khác của "serve" (serve as).'], ['last for', 'Nghĩa chỉ thời hạn, không hợp.']),
  q('p7-8', 7, `${r4}Which item does Mr. Dale want replaced?`,
    ['Item B', 'Đúng. "one of the two seats" ứng với ghế văn phòng, số lượng 2. Phải ghép email với hóa đơn.'], ['Item A', 'Đèn bàn có 4 chiếc.'], ['Item C', 'Giấy không có bánh xe.'], ['Item D', 'Chỉ có một bảng trắng.']),
  q('p7-9', 7, `${r4}What is indicated about the order?`,
    ['It was delivered free of charge.', 'Đúng. Tổng 730 đô la, vượt mức 500 để được giao miễn phí.'], ['It arrived on August 3.', 'Đó là ngày đặt. Hàng tới ngày 8/8.'], ['It was missing one item.', 'Có một món hỏng, không thiếu.'], ['It was paid for in cash.', 'Không nhắc cách trả tiền.']),
  q('p7-10', 7, `${r4}What is NOT stated in the e-mail?`,
    ['The name of a new employee', 'Đúng. Email chỉ nói có nhân viên mới, không nêu tên.'], ['When the order arrived', 'Có: hôm qua, tức 8/8.'], ['What is wrong with an item', 'Có: bánh xe bị gãy.'], ['How the customer wants the problem solved', 'Có: đổi hàng, không hoàn tiền.']),
];

export const TOEIC_QUIZ = { part1, part2, part3, part4, part5, part6, part7 };
