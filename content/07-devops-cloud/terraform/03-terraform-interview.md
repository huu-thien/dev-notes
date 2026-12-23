---
title: "Phỏng vấn Terraform: câu hỏi và tình huống"
status: done
---

# Phỏng vấn Terraform: câu hỏi và tình huống

> [!summary] Tóm tắt 30 giây
> - Trọng tâm: state, lock, drift, module, `count`/`for_each`, secret, quy trình nhóm.
> - Câu tình huống luôn bắt đầu bằng "em **không** apply vội, em đọc plan".

## Mục lục

- [1. Câu hỏi nhanh](#1-câu-hỏi-nhanh)
- [2. Tình huống](#2-tình-huống)
- [3. Đọc ký hiệu plan](#3-đọc-ký-hiệu-plan)
- [4. Bài thiết kế](#4-bài-thiết-kế)
- [5. Lỗi trả lời thường gặp](#5-lỗi-trả-lời-thường-gặp)
- [Tham khảo](#tham-khảo)

## 1. Câu hỏi nhanh

> [!question]- Khai báo (declarative) khác mệnh lệnh (imperative)?
> Khai báo mô tả kết quả muốn có, công cụ tự tính bước. Mệnh lệnh liệt kê bước; chạy lại có thể tạo trùng.

> [!question]- Idempotent ở đây nghĩa là gì?
> Apply lại khi không có thay đổi thì không làm gì.

> [!question]- `terraform init` làm gì?
> Khởi tạo backend, tải provider theo lockfile, tải module.

> [!question]- `.terraform.lock.hcl` để làm gì?
> Ghim phiên bản và checksum provider. Cập nhật bằng `init -upgrade`. Nó không ghim module.

> [!question]- Khi nào dùng `depends_on`?
> Phụ thuộc ẩn, ví dụ app cần IAM policy đã gắn nhưng không tham chiếu thuộc tính nào của nó. Lạm dụng làm plan thận trọng quá mức.

> [!question]- Terraform và Ansible?
> Terraform mạnh về tạo hạ tầng và quản vòng đời. Ansible mạnh về cấu hình bên trong máy. Thường dùng cùng nhau, hoặc thay Ansible bằng image bất biến.

> [!question]- Vì sao OpenTofu ra đời?
> HashiCorp đổi license sang BSL 1.1 năm 2023; cộng đồng fork bản MPL cuối thành OpenTofu.

## 2. Tình huống

### 2.1. Plan báo sẽ replace database production

1. Dừng. Không apply.
2. Tìm thuộc tính có `# forces replacement`.
3. Xác định do đổi code, đổi provider, hay sửa tay (drift).
4. Cách xử lý: hoàn tác thuộc tính, `moved` nếu chỉ đổi tên, `ignore_changes` nếu hệ khác quản, hoặc kế hoạch migrate có snapshot.
5. Phòng: `prevent_destroy`, `deletion_protection`, chính sách chặn destroy trong CI, tách state dữ liệu.

### 2.2. Ai đó sửa security group trên console

```bash
terraform plan -refresh-only     # thấy drift
terraform plan                   # thấy Terraform sẽ đổi ngược lại
```

Quyết định: thay đổi đúng thì đưa vào code; sai thì apply để trả lại. Gốc rễ: thu hẹp quyền ghi trên console, cảnh báo drift.

### 2.3. Đưa hạ tầng có sẵn vào Terraform

```mermaid
flowchart LR
    I["Kiểm kê"] --> B["Viết khối import theo từng nhóm"]
    B --> G["generate-config-out"]
    G --> C["Dọn HCL"]
    C --> P{"plan không thay đổi?"}
    P -- "chưa" --> C
    P -- "rồi" --> N["Apply import, sang nhóm tiếp"]
```

### 2.4. `count` làm xoá nhầm subnet

Danh sách `["a","b","c"]` dùng `count`; bỏ `"b"` thì `[1]` đổi từ b sang c. Chuyển sang `for_each` và khai `moved` cho từng địa chỉ:

```hcl
moved {
  from = aws_subnet.private[0]
  to   = aws_subnet.private["a"]
}
```

### 2.5. State quá to, plan 20 phút

Tách state theo lĩnh vực và môi trường; chuyển resource giữa state bằng `removed` (destroy = false) ở nguồn và `import` ở đích. `-target` và `-refresh=false` chỉ là biện pháp tạm.

## 3. Đọc ký hiệu plan

| Ký hiệu | Nghĩa |
|---|---|
| `+` | tạo |
| `~` | sửa tại chỗ |
| `-` | xoá |
| `-/+` | xoá rồi tạo |
| `+/-` | tạo rồi xoá (`create_before_destroy`) |
| `<=` | đọc data source |
| `(known after apply)` | chỉ biết sau khi tạo |

## 4. Bài thiết kế

**Đề:** 3 môi trường, 2 đội, không đội nào phá được của đội kia.

- Repo hoặc thư mục theo đội; mỗi môi trường và lĩnh vực một state.
- Mỗi pipeline có role riêng, quyền chỉ trên tài nguyên và key state của mình.
- Module dùng chung có phiên bản.
- Plan trên PR, apply prod cần duyệt, không apply từ máy cá nhân.
- Policy chặn: public bucket, `0.0.0.0/0` vào port quản trị, thiếu tag.
- Drift check hằng ngày.

## 5. Lỗi trả lời thường gặp

❌ "`sensitive` giúp secret không vào state." ✅ Chỉ che hiển thị; dùng ephemeral/write-only.

❌ "Lock bằng DynamoDB là cách chuẩn cho S3." ✅ Đã deprecated, dùng `use_lockfile`.

❌ "Lỗi apply thì Terraform tự rollback." ✅ Không tự rollback; phần đã tạo vẫn còn, sửa rồi apply tiếp.

❌ "Dùng workspace để tách prod cho an toàn." ✅ Tách backend và quyền thật sự.

## Tham khảo

- [Import](https://developer.hashicorp.com/terraform/language/import)
- [Refactoring với moved](https://developer.hashicorp.com/terraform/language/modules/develop/refactoring)
- [Style guide](https://developer.hashicorp.com/terraform/language/style)
- [OpenTofu migration](https://opentofu.org/docs/intro/migration/)

---

← Bài trước: [Terraform: state, module và quy trình nhóm](02-state-modules-workflow.md) | Bài sau: [Monitoring và observability cho hạ tầng](../monitoring/01-monitoring.md) →
