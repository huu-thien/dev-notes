---
title: "Chọn loại sơ đồ nào, khi nào"
status: done
---

# Chọn loại sơ đồ nào, khi nào

> [!summary] Tóm tắt 30 giây
> - Bắt đầu từ **câu hỏi** người đọc cần trả lời, rồi mới chọn loại sơ đồ.
> - Một sơ đồ trả lời một câu hỏi ở một mức chi tiết.
> - Công cụ chọn theo nơi sơ đồ được đọc: Markdown thì Mermaid, UML sâu thì PlantUML, kiến trúc nhiều view thì Structurizr.

## Mục lục

- [1. Cây quyết định](#1-cây-quyết-định)
- [2. Bảng tra](#2-bảng-tra)
- [3. Chọn công cụ](#3-chọn-công-cụ)
- [4. Bộ sơ đồ tối thiểu cho một dự án](#4-bộ-sơ-đồ-tối-thiểu-cho-một-dự-án)
- [5. Lỗi thường gặp](#5-lỗi-thường-gặp)
- [6. Câu hỏi phỏng vấn](#6-câu-hỏi-phỏng-vấn)

## 1. Cây quyết định

```mermaid
flowchart TD
    Q{"Cần trả lời điều gì?"}
    Q -- "hệ thống gồm gì, nối với ai" --> C4["C4 context và container"]
    Q -- "một kịch bản chạy thế nào" --> SEQ["Sequence"]
    Q -- "một đối tượng đổi trạng thái ra sao" --> ST["State machine"]
    Q -- "dữ liệu quan hệ thế nào" --> ERD["ERD"]
    Q -- "class và interface liên hệ ra sao" --> CL["Class"]
    Q -- "quy trình có nhánh" --> FL["Flowchart hoặc activity"]
    Q -- "chạy ở đâu" --> DEP["Deployment"]
```

## 2. Bảng tra

| Sơ đồ | Trả lời | Khi vẽ | Không hợp để |
|---|---|---|---|
| [C4](./03-c4-model.md) | Cấu trúc theo mức | Onboarding, thiết kế hệ thống | Thứ tự thời gian |
| [Sequence](./04-uml-sequence-class-state.md#1-sequence-diagram) | Ai gọi ai, khi nào | API flow, auth, saga, sự cố | Cấu trúc tổng thể |
| [Class](./04-uml-sequence-class-state.md#2-class-diagram) | Kiểu và quan hệ | Thiết kế domain, pattern | Cả codebase |
| [State](./04-uml-sequence-class-state.md#3-state-machine-diagram) | Vòng đời | Đơn hàng, thanh toán, job | Luồng nhiều đối tượng |
| Flowchart / activity | Các bước và nhánh | Thuật toán, quy trình nghiệp vụ | Nhiều bên trao đổi |
| [ERD](./05-erd.md) | Dữ liệu | Thiết kế schema | Hành vi |
| Use case | Ai làm được gì | Chốt phạm vi yêu cầu | Chi tiết luồng |
| Gantt / timeline | Lịch | Kế hoạch | Kiến trúc |

## 3. Chọn công cụ

| Nhu cầu | Công cụ |
|---|---|
| README, PR, wiki render ngay | [Mermaid](./02-mermaid.md) |
| UML đầy đủ, tuỳ biến | [PlantUML](./01-plantuml-guide.md) |
| Mô hình kiến trúc, nhiều view | Structurizr |
| Phác thảo khi họp | Excalidraw, bảng trắng |
| Hình trình bày cần bố cục đẹp | draw.io, Figma |

## 4. Bộ sơ đồ tối thiểu cho một dự án

1. C4 context.
2. C4 container.
3. ERD của dữ liệu lõi.
4. Sequence cho 2–3 luồng quan trọng hoặc dễ sai (đăng nhập, thanh toán).
5. State cho thực thể có vòng đời phức tạp.
6. Deployment nếu hạ tầng không hiển nhiên.

Đặt trong `docs/` cạnh code, kèm ADR, render trong CI.

## 5. Lỗi thường gặp

```text
❌ Một sơ đồ "toàn bộ hệ thống" chứa mọi thứ
✅ Nhiều sơ đồ, mỗi cái một câu hỏi

❌ Mũi tên không nhãn, không rõ là gọi hay dữ liệu chảy
✅ Nhãn động từ, thống nhất nghĩa hướng mũi tên

❌ Vẽ rồi bỏ đó
✅ Sửa trong cùng PR, xoá sơ đồ không còn ai duy trì

❌ Dùng màu làm kênh thông tin duy nhất
✅ Thêm nhãn hoặc kiểu nét
```

## 6. Câu hỏi phỏng vấn

> [!question]- Bạn tài liệu hoá một hệ thống mới tiếp nhận thế nào?
> Context trước (ai, hệ thống ngoài), container, lần theo vài request thật để vẽ sequence, ERD từ database, ghi ADR cho điều phát hiện. Đối chiếu với người đang vận hành.

> [!question]- Sơ đồ nào hữu ích nhất khi điều tra sự cố?
> Sequence của luồng lỗi và container để biết phụ thuộc, cùng trace thật từ [observability](../microservices/12-observability.md).

## Tham khảo

- [c4model.com](https://c4model.com/)
- [Mermaid](https://mermaid.js.org/)
- [PlantUML](https://plantuml.com/)

Bài trước: [ERD](./05-erd.md) · Bắt đầu lại: [PlantUML](./01-plantuml-guide.md)
