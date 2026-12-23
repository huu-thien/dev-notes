---
title: "05 · Exam drills: kỹ năng làm bài SAA-C03"
status: done
---

# 05 · Exam drills: kỹ năng làm bài SAA-C03

> [!summary] Tóm tắt 30 giây
> - Chương này không dạy service mới. Nó rèn cách **đọc đề, loại đáp án sai và chọn trong hai đáp án đều chạy được**.
> - Đề hiện hành là **SAA-C03** (exam guide v1.1): 65 câu (50 tính điểm, 15 không tính điểm), 130 phút, đậu từ 720 trên thang 100 đến 1000.
> - Trọng số: Secure 30%, Resilient 26%, High-Performing 24%, Cost-Optimized 20%.
> - Đọc sau khi đã học chương 02, 03, 04.

## Danh sách bài

| # | Bài | Dùng để làm gì | Mức ưu tiên |
|---|---|---|---|
| 1 | [Các dạng câu hỏi](./01-common-question-patterns.md) | Nhận ra tiêu chí chấm của câu hỏi | Must know |
| 2 | [Exam traps](./02-exam-traps.md) | Phân biệt các cặp dễ nhầm và thông tin đã lỗi thời | Must know |
| 3 | [Decision trees](./03-decision-trees.md) | Chọn service theo từng bước | Important |
| 4 | [Ôn phút cuối](./04-last-minute-revision.md) | Rà soát 1-2 ngày trước khi thi | Must know |

## Luồng ôn tập

```mermaid
flowchart LR
    A["Học chương 02, 03, 04"] --> B["01 Dạng câu hỏi"]
    B --> C["02 Exam traps"]
    C --> D["03 Decision trees"]
    D --> E["06 Practice và mock exam"]
    E -- "còn sai" --> C
    E -- "ổn định" --> F["04 Ôn phút cuối"]
```

> [!tip]
> Sau mỗi câu làm sai, ghi lại **tiêu chí bạn đã bỏ sót** (cost, operational overhead, RPO...), không chỉ ghi đáp án đúng.

## Cách dùng hiệu quả

| Việc | ❌ Kém hiệu quả | ✅ Nên làm |
|---|---|---|
| Làm câu luyện | Đọc đáp án ngay | Tự chọn, tự nói vì sao 3 đáp án kia sai, rồi mới xem |
| Ôn trap | Học thuộc "keyword = service" | Học điều kiện khiến keyword đó đúng |
| Ôn số liệu | Nhớ mọi quota | Nhớ các mốc làm thay đổi lựa chọn thiết kế |

## Câu hỏi phỏng vấn

> [!question]- Khi hai thiết kế đều đáp ứng yêu cầu, bạn chọn thế nào?
> Nêu tiêu chí ưu tiên (chi phí, công vận hành, RTO/RPO, bảo mật) rồi so sánh theo đúng tiêu chí đó. Nói rõ trade-off của phương án không chọn.

> [!question]- Vì sao "serverless" không phải lúc nào cũng rẻ hơn?
> Serverless tính tiền theo lượng dùng. Với tải cao và đều suốt ngày, compute provisioned có Savings Plans hoặc Reserved Instances có thể rẻ hơn. Phải ước lượng theo traffic thật.

## Tham khảo

- [SAA-C03 Exam Guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)
- [Trang chứng chỉ SAA](https://aws.amazon.com/certification/certified-solutions-architect-associate/)

---

← [04 · Comparison guides](../04-comparison-guides/README.md) · [Các dạng câu hỏi](./01-common-question-patterns.md) →
