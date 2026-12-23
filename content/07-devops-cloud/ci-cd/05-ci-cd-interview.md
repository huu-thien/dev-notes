---
title: "Phỏng vấn CI/CD: câu hỏi và tình huống"
status: done
---

# Phỏng vấn CI/CD: câu hỏi và tình huống

> [!summary] Tóm tắt 30 giây
> - Trả lời bằng **trade-off**: tốc độ phản hồi, độ tin cậy, chi phí, bảo mật.
> - Chuẩn bị kể một pipeline bạn từng làm: các bước, thời gian chạy, sự cố, cải tiến.

## Mục lục

- [1. Câu hỏi nền tảng](#1-câu-hỏi-nền-tảng)
- [2. Tình huống](#2-tình-huống)
- [3. Thiết kế](#3-thiết-kế)
- [4. Ôn nhanh](#4-ôn-nhanh)
- [5. Lỗi trả lời thường gặp](#5-lỗi-trả-lời-thường-gặp)
- [Tham khảo](#tham-khảo)

## 1. Câu hỏi nền tảng

> [!question]- Pipeline tối thiểu của một service gồm gì?
> Lint/type check, test, build artifact bất biến, scan, push theo digest, deploy staging, smoke test, deploy production có health check và rollback.

> [!question]- Vì sao "build once, deploy many"?
> Build lại có thể kéo dependency khác, thứ đã test không còn là thứ chạy.

> [!question]- Artifact, cache, registry khác nhau ra sao?
> Cache để nhanh hơn và được phép mất. Artifact là kết quả của một lần chạy. Registry là kho phát hành có phiên bản, quyền truy cập và chính sách giữ.

> [!question]- Đánh version thế nào?
> SemVer cho thư viện; với service, commit SHA (kèm số build hoặc ngày) là đủ. Tag cho người đọc, digest cho máy.

## 2. Tình huống

### 2.1. Pipeline mất 40 phút

Đo từng job trước. Hướng cải thiện:

| Nghẽn | Cách |
|---|---|
| Cài dependency | Cache theo hash lockfile, image dựng sẵn |
| Build Docker | Thứ tự layer, cache BuildKit từ registry |
| Test tuần tự | Chia shard, chạy song song |
| Chờ stage | `needs` thành DAG |
| Monorepo build tất cả | Chỉ build phần bị ảnh hưởng (Nx, Turborepo, path filter) |
| E2E quá nhiều | Chuyển bớt xuống unit/integration |

```yaml
# chia test thành 4 shard (GitHub Actions + Vitest/Jest)
strategy:
  matrix:
    shard: [1, 2, 3, 4]
steps:
  - run: npx vitest run --shard=${{ matrix.shard }}/4
```

Lưu ý path filter với required check: job bị bỏ qua có thể làm PR treo chờ.

### 2.2. Test lúc đỏ lúc xanh

Nguyên nhân: phụ thuộc thứ tự, thời gian, múi giờ, port dùng chung, dữ liệu không dọn, gọi mạng ngoài, `sleep` thay cho chờ điều kiện. Xử lý: tái hiện bằng chạy lặp và xáo thứ tự, cách ly tạm có chủ và hạn, sửa gốc.

### 2.3. Deploy xong lỗi 500 tăng

```mermaid
flowchart TD
    A["Cảnh báo lỗi tăng sau deploy"] --> B["Rollback hoặc tắt flag NGAY"]
    B --> C["Xác nhận chỉ số về bình thường"]
    C --> D["Điều tra: diff, log, trace"]
    D --> E["Thêm test và gate canary tự động"]
```

Ưu tiên khôi phục trước, điều tra sau.

### 2.4. Hai người merge gần nhau, bản cũ đè bản mới

Thiếu khoá và thứ tự deploy: `concurrency` hoặc `resource_group`, bỏ qua deployment cũ, deploy theo digest của commit mới nhất. Dùng **merge queue** để mỗi thay đổi được test trên nền nhánh chính đã gồm các thay đổi trước.

### 2.5. Lỡ commit access key

1. Vô hiệu key ngay, cấp key mới nếu còn cần (tốt hơn: chuyển sang OIDC).
2. Xem audit log tìm việc dùng key.
3. Dọn lịch sử nếu cần, báo đội bảo mật.
4. Bật push protection, pre-commit secret scan.

❌ Chỉ tạo commit xoá key: key vẫn trong lịch sử.

## 3. Thiết kế

**Đề:** 10 microservice, 3 môi trường, cần audit và rollback nhanh.

```mermaid
flowchart LR
    R["Repo service"] --> CI["CI dùng template chung"]
    CI --> REG["Registry: digest, SBOM, chữ ký"]
    CI --> PR["PR cập nhật digest trong repo cấu hình"]
    PR --> GIT["Repo GitOps: dev, staging, prod"]
    GIT --> ARGO["Argo CD đồng bộ"]
    ARGO --> K8S["Cluster"]
```

- Template CI chung (reusable workflow hoặc component), có phiên bản.
- Promote bằng PR đổi digest: review, lịch sử, revert.
- Canary có phân tích metric cho service quan trọng.
- Secret qua external secrets, không trong Git dạng rõ.
- Contract test giữa service thay vì E2E toàn hệ thống cho mọi PR.

## 4. Ôn nhanh

| Câu | Một dòng |
|---|---|
| Idempotent deploy | Chạy lại cho cùng kết quả |
| Smoke test | Kiểm vài đường chính ngay sau deploy |
| Quality gate | Điều kiện chặn đi tiếp |
| Immutable infrastructure | Thay máy/container mới, không sửa tại chỗ |
| Shift left | Đưa kiểm tra về sớm, không phải dồn hết trách nhiệm cho dev |
| Feature flag | Tách deploy khỏi release |

## 5. Lỗi trả lời thường gặp

❌ "CI/CD là dùng Jenkins." ✅ Công cụ là phương tiện; nói về vòng phản hồi và độ tin cậy.

❌ "Em rollback database bằng down migration." ✅ Migration tương thích ngược, backup, roll forward.

❌ "Coverage 100% là an toàn." ✅ Coverage chỉ cho biết dòng đã chạy, không cho biết đã kiểm đúng.

## Tham khảo

- [DORA capabilities](https://dora.dev/capabilities/)
- [Google SRE Book: Release Engineering](https://sre.google/sre-book/release-engineering/)
- [GitHub merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)
- [Argo CD](https://argo-cd.readthedocs.io/)

---

← Bài trước: [Bảo mật supply chain trong CI/CD](04-supply-chain-security.md) | Bài sau: [Terraform và OpenTofu: Infrastructure as Code](../terraform/01-terraform.md) →
