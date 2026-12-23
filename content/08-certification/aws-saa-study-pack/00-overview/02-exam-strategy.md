---
title: "Exam strategy SAA-C03"
status: done
---

# Exam strategy SAA-C03

> [!summary] Tóm tắt 30 giây
> - 65 câu trong 130 phút (khoảng 2 phút/câu). Chỉ 50 câu tính điểm, 15 câu thử nghiệm không được đánh dấu.
> - Thang 100-1000, đậu từ **720**. Chấm bù trừ: không cần đậu từng domain.
> - Không trừ điểm khi đoán: **không bỏ trống câu nào**.
> - Đọc ràng buộc trước, chọn đáp án thoả **mọi** ràng buộc, rồi mới so "MOST / LEAST".

## Mục lục

- [1. Cấu trúc đề](#1-cấu-trúc-đề)
- [2. Cách đọc một câu](#2-cách-đọc-một-câu)
- [3. Từ khoá và hướng nghĩ](#3-từ-khoá-và-hướng-nghĩ)
- [4. Kỹ thuật loại trừ](#4-kỹ-thuật-loại-trừ)
- [5. Ví dụ giải một câu](#5-ví-dụ-giải-một-câu)
- [6. Câu multiple response](#6-câu-multiple-response)
- [7. Quản lý thời gian](#7-quản-lý-thời-gian)
- [8. Ngày thi và sau khi thi](#8-ngày-thi-và-sau-khi-thi)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Cấu trúc đề

| Mục | Giá trị |
|---|---|
| Mã đề | SAA-C03, exam guide bản 1.1 (29/10/2026) |
| Số câu | 65 (50 tính điểm, 15 không tính) |
| Thời gian | 130 phút |
| Dạng câu | Multiple choice (1 đúng trong 4). Multiple response (từ 2 đúng trong 5 phương án trở lên) |
| Điểm đậu | 720/1000 (scaled score) |
| Lệ phí | 150 USD, chưa gồm thuế và chênh tỷ giá |
| Hình thức | Trung tâm Pearson VUE hoặc online có giám thị |

720 **không** có nghĩa là đúng 72% số câu: scaled score cân độ khó giữa các bộ đề.

> [!tip] Thêm 30 phút cho người không bản ngữ tiếng Anh
> Xin accommodation **ESL +30 MINUTES** trong tài khoản AWS Certification **trước khi đăng ký thi**. Làm một lần, áp dụng cho các lần sau.

## 2. Cách đọc một câu

```mermaid
flowchart TD
    A["Đọc câu hỏi cuối đoạn trước"] --> B["Gạch ràng buộc: MOST, LEAST, without, must"]
    B --> C["Đọc tình huống, ghi số liệu: RTO, RPO, tần suất, dung lượng"]
    C --> D["Loại phương án vi phạm ràng buộc cứng"]
    D --> E{"Còn mấy phương án?"}
    E -->|"Một"| F["Chọn"]
    E -->|"Nhiều"| G["So theo tiêu chí MOST hoặc LEAST"]
    G --> F
```

## 3. Từ khoá và hướng nghĩ

Từ khoá chỉ **gợi ý**, ràng buộc còn lại mới quyết định.

| Trong đề | Nghĩ tới | Cẩn thận |
|---|---|---|
| least operational overhead | Managed, serverless | Không chọn serverless nếu job chạy quá giới hạn thời gian |
| most cost-effective | Spot, Savings Plans, lifecycle, gateway endpoint | Vẫn phải đạt yêu cầu HA và hiệu năng |
| highly available | Multi-AZ, ASG, load balancer | Khác với Multi-Region |
| disaster recovery, another Region | Cross-Region replica, Global Database, backup copy | Đọc RTO/RPO rồi mới chọn chiến lược |
| decouple, spikes, do not lose messages | SQS | SNS không giữ message cho consumer đến sau |
| fanout | SNS → nhiều SQS | |
| real-time streaming, replay | Kinesis Data Streams hoặc MSK | SQS không replay |
| SQL ad hoc trên S3 | Athena | Redshift cho warehouse dùng thường xuyên |
| static IP, UDP, global | Global Accelerator | CloudFront là CDN cho HTTP(S) |
| no code changes, lift and shift | MGN, FSx, RDS Proxy | Tránh phương án đòi viết lại |
| temporary credentials | IAM role, STS, Identity Center | Không bao giờ chọn access key dài hạn nhúng trong code |
| automatically rotate database password | Secrets Manager | |

## 4. Kỹ thuật loại trừ

1. **Không làm được**: dịch vụ không có tính năng đó (ví dụ NACL không tham chiếu security group).
2. **Làm được nhưng trái ràng buộc**: đòi sửa code khi đề cấm, hoặc một AZ khi đề đòi HA.
3. **Làm được nhưng thừa**: Multi-Region active-active khi RTO cho phép vài giờ.
4. **Tự chế**: script cron trên EC2 trong khi có tính năng sẵn.

## 5. Ví dụ giải một câu

**Đề:** Ứng dụng trên EC2 ở private subnet ghi nhiều dữ liệu vào S3 cùng Region qua NAT gateway. Cần giảm chi phí mà traffic không đi ra internet, ít vận hành nhất.

| Phương án | Đánh giá |
|---|---|
| Chuyển EC2 sang public subnet | ❌ Đi qua địa chỉ public, giảm bảo mật |
| NAT instance thay NAT gateway | ❌ Tự vận hành, vẫn đi đường internet |
| Gateway VPC endpoint cho S3 | ✅ Không tính phí endpoint, traffic ở trong mạng AWS, chỉ thêm route |
| Interface endpoint cho S3 | ❌ Dùng được nhưng tính phí theo giờ và GB |

## 6. Câu multiple response

- Đề ghi rõ số đáp án cần chọn. Chọn đủ đúng số đó.
- Coi như phải đúng toàn bộ: exam guide không công bố điểm từng phần.
- Hai đáp án thường bổ sung nhau (một cho bảo mật, một cho tính sẵn sàng), không trùng chức năng.

## 7. Quản lý thời gian

| Vòng | Thời gian | Việc |
|---|---|---|
| 1 | ~100 phút | Trả lời hết, câu quá 2-3 phút thì chọn tạm và **flag** |
| 2 | ~25 phút | Xem lại câu flag |
| 3 | ~5 phút | Kiểm tra không còn câu trống, đủ số đáp án |

Chỉ đổi đáp án khi tìm ra lý do cụ thể (đọc sót ràng buộc), không đổi vì cảm giác.

## 8. Ngày thi và sau khi thi

- Online: chạy system test trước, phòng kín, bàn trống, giấy tờ tuỳ thân đúng tên đăng ký. Test center: đến sớm.
- Kết quả có trong tài khoản AWS Certification trong tối đa 5 ngày làm việc.
- Trượt: chờ **14 ngày** mới được thi lại, đóng phí đầy đủ, không giới hạn số lần.
- Đậu: chứng chỉ hạn 3 năm. Tài khoản certification thường có voucher giảm 50% cho lần thi sau.
- Không chia sẻ nội dung đề: vi phạm thoả thuận thi.

## 9. Lỗi thường gặp

- ❌ Thấy tên dịch vụ quen là chọn. ✅ Kiểm tra từng ràng buộc.
- ❌ Thêm giả định đề không nói. ✅ Chỉ dùng dữ kiện trong đề.
- ❌ Dành 8 phút cho một câu. ✅ Flag và đi tiếp.
- ❌ Bỏ trống câu khó. ✅ Đoán sau khi đã loại trừ.

## 10. Câu hỏi phỏng vấn

Cách làm bài này cũng là cách trả lời câu thiết kế.

> [!question]- "Thiết kế hệ thống upload ảnh" thì bạn bắt đầu thế nào?
> Hỏi ràng buộc trước: lưu lượng, kích thước file, độ trễ, RTO/RPO, ngân sách, compliance. Sau đó mới đề xuất: client upload thẳng S3 bằng presigned URL, S3 event đưa vào SQS, worker xử lý, CloudFront phục vụ. Nêu trade-off của từng lựa chọn.

## Tham khảo

- [SAA-C03 exam guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [Trang chứng chỉ](https://aws.amazon.com/certification/certified-solutions-architect-associate/)
- [Chính sách trước khi thi](https://aws.amazon.com/certification/policies/before-testing/)
- [Chính sách sau khi thi](https://aws.amazon.com/certification/policies/after-testing/)

---

[← Cách dùng study pack](./01-how-to-use-this-pack.md) | [Domain và trọng tâm →](./03-domain-weight-and-focus.md)
