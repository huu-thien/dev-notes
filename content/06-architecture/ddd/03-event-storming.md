---
title: "Event Storming: khám phá nghiệp vụ cùng nhau"
status: done
---

# Event Storming: khám phá nghiệp vụ cùng nhau

> [!summary] Tóm tắt 30 giây
> - Workshop do **Alberto Brandolini** đưa ra: cả dev và business dán giấy note lên một bức tường dài.
> - Bắt đầu từ **domain event** (việc đã xảy ra, thì quá khứ), xếp theo thời gian.
> - Ba mức: **Big Picture** (toàn cảnh), **Process Modelling** (một quy trình), **Software Design** (tới aggregate).
> - Kết quả: thuật ngữ chung, điểm mơ hồ, gợi ý ranh giới context và aggregate.

## Mục lục

- [1. Vì sao bắt đầu từ event](#1-vì-sao-bắt-đầu-từ-event)
- [2. Ký hiệu màu](#2-ký-hiệu-màu)
- [3. Ba mức độ](#3-ba-mức-độ)
- [4. Chạy một buổi](#4-chạy-một-buổi)
- [5. Ví dụ: quy trình đặt sách](#5-ví-dụ-quy-trình-đặt-sách)
- [6. Từ giấy note sang code](#6-từ-giấy-note-sang-code)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Vì sao bắt đầu từ event

Hỏi "có những bảng nào?" thì chỉ dev trả lời được. Hỏi "**chuyện gì xảy ra** trong công việc của anh chị?" thì ai cũng kể được: *Đơn đã đặt*, *Thanh toán thất bại*, *Hàng đã rời kho*. Event có thứ tự thời gian nên lỗ hổng lộ ra ngay: "giữa *đã thanh toán* và *đã giao* có gì?".

## 2. Ký hiệu màu

Quy ước phổ biến (màu có thể khác nhau giữa các nhóm, quan trọng là thống nhất và có chú giải trên tường):

| Màu | Loại | Cách viết | Ví dụ |
|---|---|---|---|
| Cam | **Domain Event** | thì quá khứ | Đơn đã đặt |
| Xanh dương | **Command** | mệnh lệnh | Đặt đơn |
| Vàng nhỏ | **Actor** | vai trò | Khách, thủ kho |
| Tím (lilac) | **Policy** | "Mỗi khi… thì…" | Mỗi khi thanh toán thành công thì giữ hàng |
| Xanh lá | **Read model** | thông tin để quyết định | Giỏ hàng kèm tổng tiền |
| Hồng | **External system** | tên hệ thống | Cổng thanh toán |
| Vàng lớn | **Aggregate** (constraint) | danh từ | Order |
| Đỏ/hồng đậm | **Hotspot** | câu hỏi, tranh cãi | Huỷ sau khi đã đóng gói thì sao? |

```mermaid
flowchart LR
    R["Read model"] --> A["Actor"] --> C["Command"] --> G["Aggregate hoặc External system"] --> E["Domain Event"] --> P["Policy"] --> C2["Command tiếp theo"]
    E --> R2["Read model"]
```

Chuỗi này là "ngữ pháp" của bức tường: command không tự nảy ra, nó đến từ người (dựa trên read model) hoặc từ policy.

## 3. Ba mức độ

| Mức | Mục tiêu | Người tham gia | Đầu ra |
|---|---|---|---|
| **Big Picture** | Hiểu toàn bộ dòng nghiệp vụ, tìm điểm đau | Nhiều phòng ban | Timeline, hotspot, ứng viên bounded context |
| **Process Modelling** | Thiết kế một quy trình | Nhóm làm quy trình đó | Command, policy, read model |
| **Software Design** | Chuẩn bị viết code | Dev + expert | Aggregate, context, event chính thức |

## 4. Chạy một buổi

Chuẩn bị: tường dài (hoặc bảng online như Miro), nhiều giấy note, bút cùng cỡ, **domain expert có mặt**, một người điều phối.

1. **Chaotic exploration**: mỗi người tự viết domain event, chưa cần thứ tự.
2. **Enforce timeline**: xếp trái sang phải, gộp trùng, tranh luận tên. Đây là lúc ngôn ngữ chung hình thành.
3. **Pivotal events và swimlane**: đánh dấu event chia giai đoạn (*Đơn đã đặt*, *Hàng đã giao*), tách luồng song song.
4. **Actor, external system**.
5. **Hotspot**: chỗ cãi nhau quá lâu thì dán đỏ và đi tiếp.
6. **Walkthrough**: kể lại cả câu chuyện, thử kể **ngược** từ kết quả để tìm event còn thiếu.
7. Với mức thiết kế: thêm command, policy, read model, rồi gom thành aggregate.

## 5. Ví dụ: quy trình đặt sách

```mermaid
flowchart TB
    C1["Command: Đặt đơn"] --> E1["Đơn đã đặt"]
    E1 --> P1["Policy: khi đơn đã đặt thì giữ hàng"]
    P1 --> C2["Command: Giữ hàng"]
    C2 --> E2["Hàng đã được giữ"]
    C2 --> E2x["Giữ hàng thất bại"]
    E2 --> C3["Command: Thu tiền"]
    C3 --> X["Cổng thanh toán"]
    X --> E3["Thanh toán thành công"]
    X --> E3x["Thanh toán thất bại"]
    E3 --> P2["Policy: khi đã thu tiền thì tạo vận đơn"]
    E2x --> C4["Command: Huỷ đơn"]
    E3x --> C4
    C4 --> E4["Đơn đã huỷ"]
```

Hotspot nảy ra từ sơ đồ: *giữ hàng được bao lâu nếu khách không trả tiền?* Câu trả lời sinh thêm event *Chỗ giữ đã hết hạn* và một policy theo thời gian.

## 6. Từ giấy note sang code

| Trên tường | Trong code |
|---|---|
| Command | DTO lệnh + command handler (application service) |
| Aggregate | Aggregate root với một method cho mỗi command |
| Domain Event | Kiểu dữ liệu bất biến, tên thì quá khứ |
| Policy | Event handler, hoặc saga/process manager nếu nhiều bước |
| Read model | Query riêng |
| External system | Port + adapter (ACL) |
| Pivotal event | Ứng viên ranh giới bounded context |
| Hotspot | Ticket câu hỏi, hoặc [ADR](../application-architecture/05-adr-quality-attributes.md) khi đã chốt |

```ts
type Command = { type: 'PlaceOrder'; orderId: string } | { type: 'ReserveStock'; orderId: string };
type DomainEvent = { type: 'OrderPlaced'; orderId: string } | { type: 'StockReserved'; orderId: string };

// Policy "mỗi khi đơn đã đặt thì giữ hàng" là một hàm thuần: event vào, command ra
const reserveStockOnOrderPlaced = (event: DomainEvent): Command[] =>
  event.type === 'OrderPlaced' ? [{ type: 'ReserveStock', orderId: event.orderId }] : [];

console.log(reserveStockOnOrderPlaced({ type: 'OrderPlaced', orderId: 'o1' }));
// [ { type: 'ReserveStock', orderId: 'o1' } ]
```

## 7. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Chỉ dev ngồi với nhau | Có người làm nghiệp vụ thật |
| Event kiểu CRUD: "User đã cập nhật" | Nói lý do nghiệp vụ: "Địa chỉ giao đã đổi" |
| Bàn database, API ngay từ đầu | Để sau, giữ ngôn ngữ nghiệp vụ |
| Cố giải hết mọi hotspot trong buổi | Ghi lại, hẹn người trả lời |
| Chụp ảnh tường rồi quên | Chuyển thành glossary, context map, backlog |

## 8. Câu hỏi phỏng vấn

> [!question]- Event Storming là gì?
> Workshop mô hình hoá nghiệp vụ, xuất phát từ domain event trên timeline, có cả dev và domain expert. Dùng để thống nhất ngôn ngữ, phát hiện chỗ mơ hồ và tìm ranh giới context, aggregate.

> [!question]- Dùng Event Storming có bắt buộc phải làm event sourcing hay event-driven không?
> Không. Event ở đây là cách kể nghiệp vụ. Hệ thống cuối cùng có thể là CRUD đồng bộ.

> [!question]- Policy khác command thế nào?
> Command là yêu cầu làm một việc, có thể bị từ chối. Policy là quy tắc phản ứng: khi có event X thì phát command Y, do người hoặc code thực hiện.

## Tham khảo

- [eventstorming.com](https://www.eventstorming.com/)
- [DDD Crew: EventStorming glossary & cheat sheet](https://github.com/ddd-crew/eventstorming-glossary-cheat-sheet)

---

Bài trước: [Strategic design](02-strategic-design.md) · Bài sau: [Các khối tactical](04-tactical-building-blocks.md)
