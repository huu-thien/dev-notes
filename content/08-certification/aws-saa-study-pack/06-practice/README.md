---
title: 06 — Practice
status: done
---

# 06 — Practice

> [!summary] Tóm tắt 30 giây
> - 139 câu tự soạn (không phải đề thi thật), trong đó 13 câu chọn 2 trong 5.
> - Thứ tự: scenario → topic → 3 mini mock exam.
> - Đề thật SAA-C03: 65 câu (50 tính điểm), 130 phút, đỗ 720/1000, không trừ điểm khi đoán sai.

## Mục lục

- [Danh sách file](#danh-sách-file)
- [Lộ trình luyện](#lộ-trình-luyện)
- [Phân bổ domain](#phân-bổ-domain)
- [Cách làm một câu](#cách-làm-một-câu)
- [Đã sửa so với bộ câu cũ](#đã-sửa-so-với-bộ-câu-cũ)
- [Tham khảo](#tham-khảo)

## Danh sách file

| File | Nội dung | Đáp án |
|---|---|---|
| [01-scenario-based-questions.md](./01-scenario-based-questions.md) | 35 câu tình huống | Callout dưới câu |
| [02-topic-based-questions.md](./02-topic-based-questions.md) | 39 câu ngắn theo cặp dễ nhầm | Callout dưới câu |
| [03-mini-mock-exam-1.md](./03-mini-mock-exam-1.md) | 20 câu core services | File 05 |
| [04-mini-mock-exam-2.md](./04-mini-mock-exam-2.md) | 20 câu architecture | File 05 |
| [05-answer-explanations.md](./05-answer-explanations.md) | Giải thích mock 1 và 2 | — |
| [06-mini-mock-exam-3.md](./06-mini-mock-exam-3.md) | 25 câu chủ đề bổ sung | Callout dưới câu |

## Lộ trình luyện

Nên xong [exam drills](../05-exam-drills/02-exam-traps.md) trước.

```mermaid
flowchart TD
    A["Ôn 05-exam-drills"] --> B["01 Scenario"]
    B --> C["02 Topic"]
    C --> D["03 và 04 Mock"]
    D --> E["05 Giải thích"]
    E --> F["06 Mock 3"]
    F --> G{"Đúng từ 80 phần trăm?"}
    G -- "Chưa" --> H["Đọc lại file được dẫn trong câu sai"]
    H --> B
    G -- "Rồi" --> I["07-cheatsheets"]
```

Mốc 80% là mốc tự đặt để luyện, không quy đổi được sang thang điểm 100-1000 của đề thật.

## Phân bổ domain

Toàn bộ 139 câu:

| Domain | Số câu | Tỷ lệ | Trọng số đề thi |
|---|---|---|---|
| Domain 1 · Secure | 39 | 28% | 30% |
| Domain 2 · Resilient | 36 | 26% | 26% |
| Domain 3 · High-Performing | 37 | 27% | 24% |
| Domain 4 · Cost-Optimized | 27 | 19% | 20% |

## Cách làm một câu

1. Đọc câu hỏi cuối trước, tìm từ khóa tiêu chí: MOST cost-effective, LEAST operational overhead, highly available.
2. Liệt kê ràng buộc bắt buộc, loại phương án vi phạm.
3. Câu chọn 2: hai đáp án thường bổ sung cho nhau, không phải hai cách làm cùng một việc.
4. Không bỏ trống: đoán sai không bị trừ điểm.

- ❌ Chọn phương án "làm được". ✅ Chọn phương án đáp ứng đủ ràng buộc với ít thừa nhất.
- ❌ Thấy "disaster" là chọn Multi-site Active/Active. ✅ Đối chiếu RTO, RPO và ngân sách.
- ❌ Chọn dịch vụ đã đóng với khách mới (ví dụ Snowball Edge) cho thiết kế mới. ✅ Nhận biết vì đề soạn trước thay đổi vẫn có thể nhắc tới.

> [!note] Đề thi và tài liệu có thể lệch nhau
> Giới hạn dịch vụ thay đổi nhanh hơn ngân hàng đề. Lambda nay tối đa 30 phút, đề soạn trước đó có thể vẫn lấy 15 phút làm mốc. Các câu ở đây tránh phụ thuộc vào con số đang chuyển tiếp.

## Đã sửa so với bộ câu cũ

| Chỗ cũ | Sửa thành |
|---|---|
| Lambda tối đa 15 phút | 30 phút; câu batch dùng tác vụ 3 giờ |
| Snowball Edge là đáp án đúng | DataSync hoặc Data Transfer Terminal |
| Instance không public IP vẫn bị internet truy cập qua IGW | Không xảy ra; đề đổi thành instance có public IP |
| Warm Standby cho RTO 30-45 phút | Pilot Light đủ và rẻ hơn |
| Active/Active đương nhiên có RPO bằng 0 | Chỉ khi replicate đồng bộ, ví dụ global tables MRSC |
| FIFO tự đảm bảo xử lý đúng một lần | Vẫn cần consumer idempotent và quản lý visibility timeout |
| Stateless tier không mất request đang xử lý | Request dở vẫn lỗi, client phải retry |
| DynamoDB không có transaction ACID | Có transaction, nhưng không có JOIN |
| Failover DNS, Global Accelerator bị coi là kém phù hợp | Cả hai failover được; đề nêu rõ yêu cầu DNS |
| Giải thích mock bị lệch chữ cái ở vài câu | Sinh lại và đối chiếu bằng script |

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [Trang chứng chỉ (thời gian thi, lệ phí)](https://aws.amazon.com/certification/certified-solutions-architect-associate/)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [Snowball Edge availability change](https://docs.aws.amazon.com/snowball/latest/developer-guide/snowball-edge-availability-change.html)
- [DR options in the cloud (whitepaper)](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html)

---

← Bài trước: [Last-Minute Revision](../05-exam-drills/04-last-minute-revision.md) · Bài sau: [Scenario-Based Questions](./01-scenario-based-questions.md) →
