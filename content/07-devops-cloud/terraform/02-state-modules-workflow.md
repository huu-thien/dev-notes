---
title: "Terraform: state, module và quy trình nhóm"
status: done
---

# Terraform: state, module và quy trình nhóm

> [!summary] Tóm tắt 30 giây
> - **State** ánh xạ địa chỉ trong code với tài nguyên thật; chứa cả dữ liệu nhạy cảm.
> - Nhóm phải dùng **remote backend** có mã hoá, versioning và **lock**. S3: `use_lockfile = true`, DynamoDB lock đã deprecated.
> - Đổi tên bằng `moved`, nhập tài nguyên có sẵn bằng `import`, thôi quản lý bằng `removed`.
> - Giữ secret khỏi state bằng **ephemeral** (1.10+) và **write-only argument** (1.11+).
> - Chia state nhỏ theo môi trường và lĩnh vực để giảm vùng ảnh hưởng.

## Mục lục

- [1. State](#1-state)
- [2. Thao tác trên state](#2-thao-tác-trên-state)
- [3. Secret](#3-secret)
- [4. Module](#4-module)
- [5. Tách môi trường](#5-tách-môi-trường)
- [6. Quy trình nhóm](#6-quy-trình-nhóm)
- [7. Test và kiểm tra](#7-test-và-kiểm-tra)
- [8. Sự cố thường gặp](#8-sự-cố-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. State

State (JSON) lưu: địa chỉ resource, ID thật, thuộc tính, phụ thuộc. Mất state thì công cụ tưởng chưa có gì và tạo trùng.

| | Local | Remote |
|---|---|---|
| Chia sẻ | Không | Có |
| Lock | Cơ bản | Theo backend |
| Lịch sử | File `.backup` | Versioning của bucket |

```hcl
terraform {
  backend "s3" {
    bucket       = "example-tf-state"
    key          = "prod/app/terraform.tfstate"
    region       = "ap-southeast-1"
    encrypt      = true
    use_lockfile = true          # file <key>.tflock trên S3
  }
}
```

`use_lockfile` cần quyền `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject` trên file lock. `dynamodb_table` đã deprecated; có thể bật cả hai trong lúc chuyển đổi để bản cũ vẫn thấy lock. Bật **versioning** cho bucket, chặn public, giới hạn IAM: ai đọc được state là đọc được secret trong đó.

```mermaid
sequenceDiagram
    participant A as Người A
    participant B as Người B
    participant S as S3
    A->>S: tạo .tflock
    B->>S: tạo .tflock
    S-->>B: đã tồn tại, báo lỗi lock
    A->>S: đọc và ghi state
    A->>S: xoá .tflock
```

`terraform force-unlock <ID>` chỉ khi chắc chắn không còn ai đang apply.

## 2. Thao tác trên state

```bash
terraform state list
terraform state show 'aws_subnet.private["a"]'
terraform plan -refresh-only          # xem drift, chỉ cập nhật state nếu apply
terraform apply -replace='aws_instance.web'   # thay lệnh "taint" cũ
```

Ưu tiên khối khai báo trong code (review được) hơn `state mv`/`state rm` bằng tay:

```hcl
# đổi tên mà không tạo lại
moved {
  from = aws_subnet.app
  to   = aws_subnet.private["a"]
}

# đưa tài nguyên có sẵn vào quản lý
import {
  to = aws_s3_bucket.assets
  id = "example-assets"
}

# thôi quản lý nhưng KHÔNG xoá tài nguyên thật
removed {
  from = aws_s3_bucket.legacy
  lifecycle {
    destroy = false
  }
}
```

`terraform plan -generate-config-out=generated.tf` sinh HCL nháp cho khối `import`; phải đọc và dọn lại.

## 3. Secret

`sensitive = true` chỉ **che hiển thị**; giá trị vẫn nằm trong state và plan.

```hcl
# 1.11+: mật khẩu không vào state
ephemeral "random_password" "db" {
  length = 32
}

resource "aws_db_instance" "main" {
  # ... cấu hình khác
  username            = "app"
  password_wo         = ephemeral.random_password.db.result
  password_wo_version = 1          # tăng để đổi mật khẩu
}
```

Mật khẩu vẫn phải được lưu ở nơi app đọc được (ví dụ ghi vào secret manager bằng tham số write-only tương ứng), hoặc dùng tính năng để dịch vụ tự quản (`manage_master_user_password` của RDS). Provider quyết định tham số nào hỗ trợ write-only.

OpenTofu thêm lựa chọn mã hoá state và plan phía client (từ 1.7).

## 4. Module

```text
modules/network/
  main.tf  variables.tf  outputs.tf  versions.tf
envs/
  dev/   main.tf  backend.tf  dev.tfvars
  prod/  main.tf  backend.tf  prod.tfvars
```

```hcl
module "network" {
  source = "../../modules/network"

  name            = "example-prod"
  cidr            = "10.20.0.0/16"
  private_subnets = var.private_subnets
}

module "vpc_registry" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 6.0"
  # ...
}
```

| Nguồn | Ghim bằng |
|---|---|
| Đường dẫn local | Theo repo |
| Registry | `version` |
| Git | `?ref=v1.4.0` hoặc commit SHA |

Module tốt: giải quyết một việc, đầu vào ít và có validation, có output, không khai `provider` bên trong. Đừng bọc một resource duy nhất thành module chỉ để "gọn".

## 5. Tách môi trường

| Cách | Ưu | Nhược |
|---|---|---|
| **Thư mục riêng** mỗi môi trường | State, backend, quyền tách rõ | Lặp một ít code |
| **Workspace** | Nhanh | Chung backend và code, dễ apply nhầm |
| Terragrunt | Giảm lặp | Thêm công cụ |

Workspace của CLI hợp cho bản nháp ngắn hạn, không thay cho tách prod. Nên tách thêm theo lĩnh vực (network, data, app): apply app không thể phá database. Đọc output giữa các state bằng data source thật hoặc parameter store, hạn chế `terraform_remote_state` vì cần quyền đọc cả state.

## 6. Quy trình nhóm

```mermaid
flowchart LR
    PR["PR đổi .tf"] --> CK["fmt, validate, tflint, scan"]
    CK --> PL["plan, đăng kết quả lên PR"]
    PL --> RV["Review plan"]
    RV --> M["Merge"]
    M --> AP["apply qua environment có duyệt"]
    CRON["Lịch hằng ngày"] --> DR["plan phát hiện drift"]
```

```yaml
# trích GitHub Actions
permissions: { contents: read, id-token: write }
steps:
  - uses: actions/checkout@v7
  - uses: hashicorp/setup-terraform@v4
  - run: terraform init -input=false
  - run: terraform plan -input=false -out=tfplan
```

`plan -detailed-exitcode` trả `0` không đổi, `1` lỗi, `2` có thay đổi: dùng cho job drift.

File plan chứa cả secret: coi là artifact nhạy cảm. Plan chạy code của provider và data source `external`, nên chạy plan cho PR từ người lạ cũng nguy hiểm.

## 7. Test và kiểm tra

```hcl
# tests/network.tftest.hcl
run "subnet_count" {
  command = plan
  variables {
    project     = "t"
    environment = "dev"
    private_subnets = { a = { cidr = "10.20.16.0/20", az = "ap-southeast-1a" } }
  }
  assert {
    condition     = length(aws_subnet.private) == 1
    error_message = "phải có đúng 1 subnet"
  }
}
```

| Công cụ | Kiểm |
|---|---|
| `validate` | Cú pháp, kiểu |
| `terraform test` | Hành vi module |
| `tflint` | Lỗi theo provider, quy ước |
| Trivy, Checkov | Cấu hình không an toàn |
| Policy (OPA/Conftest, Sentinel, Terraform Policy) | Quy định tổ chức |

## 8. Sự cố thường gặp

| Triệu chứng | Xử lý |
|---|---|
| `Error acquiring the state lock` | Xác định ai đang chạy; chỉ `force-unlock` khi chắc job đã chết |
| Apply dở dang | Chạy lại `plan`: phần đã tạo đã nằm trong state |
| `already exists` | Tài nguyên tạo ngoài Terraform: `import` |
| Plan muốn replace bất ngờ | Tìm `forces replacement`, xem có đổi tên, AMI, provider version |
| `Invalid for_each argument` | Khoá phụ thuộc giá trị chỉ biết sau apply: dùng khoá tĩnh |
| State hỏng hoặc mất | Khôi phục phiên bản trước trên bucket, rồi `plan` |

❌ Sửa state bằng trình soạn thảo. ✅ Dùng khối `moved`/`import`/`removed` hoặc lệnh `state`, sau khi sao lưu (`terraform state pull > backup.tfstate`, giữ file đó an toàn).

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao cần state, không hỏi thẳng API?
> Cần biết tài nguyên nào do cấu hình này quản, ánh xạ tên trong code với ID, nhớ phụ thuộc để xoá đúng thứ tự.

> [!question]- Hai người apply cùng lúc thì sao?
> Backend có lock chặn người thứ hai. Không lock thì state ghi đè, sinh tài nguyên mồ côi.

> [!question]- Refactor đổi tên resource mà không xoá tạo lại?
> Khối `moved`, kiểm plan chỉ báo "moved".

## Tham khảo

- [State](https://developer.hashicorp.com/terraform/language/state)
- [S3 backend](https://developer.hashicorp.com/terraform/language/backend/s3)
- [Sensitive data](https://developer.hashicorp.com/terraform/language/manage-sensitive-data)
- [Modules](https://developer.hashicorp.com/terraform/language/modules)
- [Tests](https://developer.hashicorp.com/terraform/language/tests)
- [OpenTofu state encryption](https://opentofu.org/docs/language/state/encryption/)

---

← Bài trước: [Terraform và OpenTofu: Infrastructure as Code](01-terraform.md) | Bài sau: [Phỏng vấn Terraform: câu hỏi và tình huống](03-terraform-interview.md) →
