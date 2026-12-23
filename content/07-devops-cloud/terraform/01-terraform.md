---
title: "Terraform và OpenTofu: Infrastructure as Code"
status: done
---

# Terraform và OpenTofu: Infrastructure as Code

> [!summary] Tóm tắt 30 giây
> - Khai **trạng thái mong muốn** bằng HCL; công cụ so với **state** và thực tế rồi lập **plan**.
> - Vòng lặp: `init → plan → apply`. Đọc plan trước khi apply, đặc biệt dòng **destroy/replace**.
> - **Provider** dịch resource thành lời gọi API. Ghim phiên bản, commit `.terraform.lock.hcl`.
> - Dùng `for_each` cho tập có khoá ổn định; `count` cho bật/tắt đơn giản.
> - 12/2026: Terraform **1.17** (license BSL 1.1), OpenTofu (fork mã nguồn mở MPL 2.0, thuộc Linux Foundation/CNCF).

## Mục lục

- [1. Vì sao Infrastructure as Code](#1-vì-sao-infrastructure-as-code)
- [2. Cách hoạt động](#2-cách-hoạt-động)
- [3. Dự án tối thiểu](#3-dự-án-tối-thiểu)
- [4. Ngôn ngữ HCL](#4-ngôn-ngữ-hcl)
- [5. count và for_each](#5-count-và-for_each)
- [6. lifecycle](#6-lifecycle)
- [7. Terraform và OpenTofu](#7-terraform-và-opentofu)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

> [!note]
> Cấu hình trong chủ đề này đối chiếu với tài liệu, **chưa chạy** `terraform`/`tofu`.

## 1. Vì sao Infrastructure as Code

| Bấm tay trên console | IaC |
|---|---|
| Không lặp lại được | Dựng môi trường giống nhau |
| Không biết ai đổi gì | Lịch sử Git, review PR |
| Khôi phục bằng trí nhớ | Apply lại từ code |

| | Terraform/OpenTofu | CloudFormation / CDK | Pulumi | Ansible |
|---|---|---|---|---|
| Kiểu | Khai báo (HCL) | Khai báo / sinh từ code | Code tổng quát | Chủ yếu cấu hình máy |
| Đa nền tảng | Có | AWS | Có | Có |
| State | Tự quản (backend) | AWS giữ | Backend | Không |

## 2. Cách hoạt động

```mermaid
flowchart LR
    C["File .tf"] --> P["plan"]
    S["State"] --> P
    R["Hạ tầng thật (API)"] -- "refresh" --> P
    P --> D["Diff: create, update, replace, destroy"]
    D --> A["apply theo đồ thị phụ thuộc"]
    A --> R
    A --> S
```

Công cụ dựng **đồ thị phụ thuộc** từ các tham chiếu (`aws_vpc.main.id`) và tạo song song những nhánh độc lập. Chỉ dùng `depends_on` khi phụ thuộc không thể hiện qua tham chiếu.

## 3. Dự án tối thiểu

```hcl
# versions.tf
terraform {
  required_version = "~> 1.16"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  backend "s3" {
    bucket       = "example-tf-state"
    key          = "network/terraform.tfstate"
    region       = "ap-southeast-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = var.region
  default_tags {
    tags = { Project = var.project, ManagedBy = "terraform" }
  }
}
```

```hcl
# variables.tf
variable "region" {
  type    = string
  default = "ap-southeast-1"
}

variable "project" {
  type = string
}

variable "environment" {
  type = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "environment phải là dev, staging hoặc prod."
  }
}

variable "private_subnets" {
  type = map(object({ cidr = string, az = string }))
}
```

```hcl
# main.tf
locals {
  name = "${var.project}-${var.environment}"
}

resource "aws_vpc" "main" {
  cidr_block           = "10.20.0.0/16"
  enable_dns_hostnames = true
  tags                 = { Name = local.name }
}

resource "aws_subnet" "private" {
  for_each          = var.private_subnets
  vpc_id            = aws_vpc.main.id
  cidr_block        = each.value.cidr
  availability_zone = each.value.az
  tags              = { Name = "${local.name}-${each.key}" }
}
```

```hcl
# outputs.tf
output "private_subnet_ids" {
  value = { for k, s in aws_subnet.private : k => s.id }
}
```

```hcl
# dev.tfvars (không chứa secret)
project     = "example"
environment = "dev"
private_subnets = {
  a = { cidr = "10.20.16.0/20", az = "ap-southeast-1a" }
  b = { cidr = "10.20.32.0/20", az = "ap-southeast-1b" }
}
```

```bash
terraform init                                  # tải provider, module, cấu hình backend
terraform fmt -check -recursive
terraform validate
terraform plan -var-file=dev.tfvars -out=tfplan
terraform apply tfplan                          # apply đúng cái đã review
terraform destroy -var-file=dev.tfvars          # cẩn thận
```

OpenTofu dùng cùng cú pháp với lệnh `tofu`.

## 4. Ngôn ngữ HCL

| Khối | Vai trò |
|---|---|
| `resource` | Thứ được quản lý vòng đời |
| `data` | Đọc thứ đã tồn tại |
| `variable` / `output` / `locals` | Đầu vào / đầu ra / giá trị tính |
| `module` | Gọi nhóm resource tái sử dụng |
| `provider`, `terraform` | Cấu hình công cụ |

```hcl
data "aws_ami" "al2023" {
  most_recent = true
  owners      = ["amazon"]
  filter {
    name   = "name"
    values = ["al2023-ami-2023.*-x86_64"]
  }
}

resource "aws_security_group" "web" {
  name   = "${local.name}-web"
  vpc_id = aws_vpc.main.id

  dynamic "ingress" {
    for_each = toset([80, 443])
    content {
      from_port   = ingress.value
      to_port     = ingress.value
      protocol    = "tcp"
      cidr_blocks = ["0.0.0.0/0"]
    }
  }
}
```

Thứ tự ưu tiên giá trị biến (sau thắng trước): `default` → biến môi trường `TF_VAR_x` → `terraform.tfvars` → `*.auto.tfvars` → `-var`, `-var-file` theo thứ tự trên dòng lệnh.

`most_recent = true` làm AMI đổi theo thời gian và có thể replace máy: production nên ghim ID.

## 5. count và for_each

```hcl
resource "aws_cloudwatch_log_group" "debug" {
  count = var.environment == "dev" ? 1 : 0
  name  = "/${local.name}/debug"
}
```

| | `count` | `for_each` |
|---|---|---|
| Địa chỉ | `x[0]`, `x[1]` | `x["a"]`, `x["b"]` |
| Xoá phần tử giữa | Các phần tử sau **đổi chỉ số**, dễ bị replace | Chỉ phần tử đó |
| Khoá | số | phải biết được lúc plan, không nhạy cảm |

## 6. lifecycle

```hcl
resource "aws_db_instance" "main" {
  # ... cấu hình khác
  deletion_protection = true

  lifecycle {
    prevent_destroy       = true
    create_before_destroy = false
    ignore_changes        = [engine_version]
  }
}
```

| Tuỳ chọn | Dùng |
|---|---|
| `create_before_destroy` | Tạo cái mới trước khi xoá cũ (tên phải không trùng) |
| `prevent_destroy` | Plan lỗi nếu định xoá; **mất tác dụng khi bạn xoá cả khối resource** |
| `ignore_changes` | Bỏ qua thuộc tính do hệ khác quản lý |
| `replace_triggered_by` | Replace khi thứ khác đổi |
| `precondition` / `postcondition` | Kiểm giả định |

Tránh `provisioner` (chạy script lúc tạo): không idempotent, không hiện trong plan. Ưu tiên user data, image dựng sẵn, công cụ cấu hình.

## 7. Terraform và OpenTofu

| | Terraform | OpenTofu |
|---|---|---|
| License | BSL 1.1 từ 08/2023 (bản sau 1.5) | MPL 2.0 |
| Chủ quản | HashiCorp (IBM) | Linux Foundation, CNCF |
| Lệnh | `terraform` | `tofu` |
| Riêng nổi bật | Stacks, actions, HCP Terraform | Mã hoá state/plan phía client, provider `for_each` |
| Chung (mức cơ bản) | HCL, state, module, `import`, `moved`, `removed`, ephemeral, S3 lockfile | |

Hai bên ngày càng khác nhau ở tính năng mới. Chuyển đổi thì đọc hướng dẫn migrate theo đúng phiên bản, sao lưu state, và không dùng xen kẽ hai công cụ trên một state.

Mới gần đây:

| Phiên bản | Đáng chú ý |
|---|---|
| Terraform 1.15 | Biến và local dùng được trong `source`/`version` của module; `deprecated` cho variable/output |
| Terraform 1.16 | `import` trong module; `lifecycle { destroy = false }`; `terraform graph -format=mermaid` |
| Terraform 1.17 | Terraform Policy GA; `-minimal-refresh` |
| OpenTofu 1.12 | `prevent_destroy` tham chiếu biến; `destroy = false`; khai `const` cho biến |
| OpenTofu 1.13 (mới nhất 1.13.x) | Hàm `convert`; Symbol Libraries và `-lint` còn thử nghiệm; Windows ARM64 chính thức |

## 8. Lỗi thường gặp

❌ `terraform apply -auto-approve` thẳng lên production từ máy cá nhân.

✅ Plan trên PR, review, CI apply file plan.

❌ Không ghim provider, bỏ `.terraform.lock.hcl` khỏi Git.

✅ Ghim `~>` và commit lockfile.

❌ Viết access key trong `provider`.

✅ Dùng role, OIDC, profile ngoài code.

❌ Sửa tay trên console rồi quên.

✅ Phát hiện drift bằng `plan` định kỳ, đưa thay đổi về code.

## 9. Câu hỏi phỏng vấn

> [!question]- `plan` làm gì?
> Đọc cấu hình và state, hỏi provider trạng thái thật, tính các hành động để thực tế khớp cấu hình. Không thay đổi hạ tầng.

> [!question]- `resource` khác `data`?
> Resource được tạo, sửa, xoá bởi cấu hình này. Data source chỉ đọc.

> [!question]- `-/+` trong plan nghĩa là gì?
> Xoá rồi tạo lại (replace). Với database hoặc volume là mất dữ liệu nếu không có backup; phải dừng lại xem thuộc tính nào gây ra (`# forces replacement`).

## Tham khảo

- [Terraform language](https://developer.hashicorp.com/terraform/language)
- [Terraform CHANGELOG](https://github.com/hashicorp/terraform/releases)
- [OpenTofu docs](https://opentofu.org/docs/)
- [HashiCorp BSL](https://www.hashicorp.com/en/bsl)
- [AWS provider](https://registry.terraform.io/providers/hashicorp/aws/latest/docs)

---

← Bài trước: [Phỏng vấn CI/CD: câu hỏi và tình huống](../ci-cd/05-ci-cd-interview.md) | Bài sau: [Terraform: state, module và quy trình nhóm](02-state-modules-workflow.md) →
