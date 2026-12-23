---
title: "CI/CD: khái niệm, pipeline và chiến lược deploy"
status: done
---

# CI/CD: khái niệm, pipeline và chiến lược deploy

> [!summary] Tóm tắt 30 giây
> - **CI**: gộp code thường xuyên, mỗi thay đổi được build và test tự động.
> - **Continuous Delivery**: lúc nào cũng có bản sẵn sàng phát hành, bấm là lên. **Continuous Deployment**: tự lên production.
> - **Build một lần, deploy cùng một artifact** qua các môi trường; khác nhau chỉ ở cấu hình.
> - Deploy an toàn cần: health check, rollout từng phần, **rollback nhanh**, migration tương thích ngược.
> - Đo bằng DORA metrics, không đo bằng số pipeline.

## Mục lục

- [1. Ba khái niệm](#1-ba-khái-niệm)
- [2. Một pipeline tốt](#2-một-pipeline-tốt)
- [3. Chiến lược deploy](#3-chiến-lược-deploy)
- [4. Database migration không downtime](#4-database-migration-không-downtime)
- [5. Rollback](#5-rollback)
- [6. GitOps](#6-gitops)
- [7. Đo hiệu quả (DORA)](#7-đo-hiệu-quả-dora)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Ba khái niệm

```mermaid
flowchart TB
    C["Commit"] --> CI["CI: build, test, scan"]
    CI --> A["Artifact bất biến"]
    A --> S["Staging"]
    S --> G{"Duyệt tay?"}
    G -- "Delivery: có" --> P["Production"]
    G -- "Deployment: không" --> P
    P --> O["Quan sát"]
    O -. "lỗi" .-> RB["Rollback"]
```

| | Continuous Integration | Continuous Delivery | Continuous Deployment |
|---|---|---|---|
| Tự động đến | Build và test | Sẵn sàng release | Production |
| Con người | Review | Quyết định thời điểm | Không can thiệp mỗi lần |
| Điều kiện | Test tin được, nhánh ngắn | Thêm artifact, môi trường giống thật | Thêm giám sát, rollback tự động |

CI không chỉ là "có server chạy test": nhánh sống nhiều tuần thì chưa tích hợp liên tục. **Trunk-based development** (nhánh ngắn, gộp hằng ngày, dùng feature flag) là cách làm phù hợp nhất.

## 2. Một pipeline tốt

```mermaid
flowchart TB
    subgraph T["Kiểm tra"]
        direction LR
        L["Lint, type check"] --> U["Unit test"] --> I["Integration test"]
    end
    subgraph P["Đóng gói"]
        direction LR
        B["Build image, SBOM"] --> SC["Scan"] --> PU["Push registry theo digest"]
    end
    subgraph D["Triển khai"]
        direction LR
        DS["Deploy staging"] --> E["Smoke, E2E"] --> DP["Deploy production"]
    end
    T --> P --> D
```

| Nguyên tắc | Vì sao |
|---|---|
| Kiểm tra rẻ, nhanh chạy trước | Phản hồi sớm |
| Phản hồi PR trong khoảng 10 phút | Lâu hơn thì người ta gộp nhiều thay đổi |
| Build **một lần** | Thứ đã test chính là thứ chạy production |
| Định danh bằng commit SHA và image digest | `latest` không cho biết đang chạy gì |
| Dùng lockfile (`npm ci`) | Build lặp lại được |
| Runner dùng một lần | Không bị nhiễm từ lần chạy trước |
| Test chập chờn phải sửa hoặc cách ly | Retry mù quáng làm mất niềm tin vào CI |

**Cache** là để nhanh hơn, mất cache vẫn phải đúng. **Artifact** là kết quả phải giữ và truyền giữa các bước.

### 2.1. Cấu hình và secret

- Cấu hình theo môi trường đưa vào lúc **chạy** (biến môi trường, config service), không bake vào image.
- Frontend tĩnh nhúng biến lúc build là ngoại lệ hay gây lỗi: nếu cần một artifact cho mọi môi trường, nạp `config.json` lúc chạy.
- Secret nằm trong secret store của CI hoặc secret manager; ưu tiên **OIDC** lấy token ngắn hạn, xem [supply chain](04-supply-chain-security.md).

## 3. Chiến lược deploy

| Chiến lược | Cách làm | Downtime | Rollback | Chi phí | Rủi ro chính |
|---|---|---|---|---|---|
| **Recreate** | Tắt cũ, bật mới | Có | Deploy lại | Thấp | Gián đoạn |
| **Rolling** | Thay từng phần | Không | Rolling ngược, vài phút | Thấp | Hai phiên bản cùng chạy |
| **Blue/Green** | Dựng môi trường mới, chuyển traffic | Không | Chuyển lại, rất nhanh | Gấp đôi tạm thời | DB dùng chung |
| **Canary** | Cho 1% → 10% → 50% → 100% | Không | Đưa traffic về 0 | Vừa | Cần metric và đủ traffic |
| **Shadow** | Sao traffic thật tới bản mới, bỏ response | Không | Không ảnh hưởng | Cao | Tác dụng phụ (gửi mail, ghi DB) |

```mermaid
flowchart TB
    LB["Load balancer"] -- "95%" --> V1["v1 ổn định"]
    LB -- "5%" --> V2["v2 canary"]
    V2 --> M{"Lỗi và latency trong ngưỡng?"}
    M -- "có" --> UP["Tăng tỷ lệ"]
    M -- "không" --> BACK["Trả 100% về v1"]
```

**Tách deploy khỏi release** bằng feature flag: code đã lên nhưng tính năng tắt; bật cho nội bộ, rồi theo phần trăm; tắt ngay khi lỗi mà không cần deploy. Flag cũ phải dọn, nếu không thành nợ kỹ thuật.

Kubernetes mặc định rolling update; canary và blue/green cần công cụ thêm (Argo Rollouts, Flagger) hoặc Gateway API chia trọng số. Xem [Kubernetes](../kubernetes/01-k8s.md).

## 4. Database migration không downtime

Trong lúc rollout, code cũ và mới cùng đọc một schema. Dùng **expand / migrate / contract**:

```mermaid
flowchart LR
    E["1. Expand: thêm cột mới, nullable"] --> W["2. Code ghi cả cũ và mới"]
    W --> BF["3. Backfill theo lô"]
    BF --> R["4. Code đọc cột mới"]
    R --> C["5. Contract: xoá cột cũ ở release sau"]
```

❌ `ALTER TABLE users RENAME COLUMN name TO full_name` cùng lúc deploy code mới: pod cũ lỗi ngay, rollback code không được.

✅ Thêm `full_name`, ghi song song, chuyển đọc, rồi mới xoá.

Migration nên chạy thành bước riêng, một lần, có lock timeout; không chạy trong lúc khởi động của mọi replica.

## 5. Rollback

| Cách | Khi dùng |
|---|---|
| Deploy lại artifact trước | Lỗi code, schema tương thích |
| Chuyển traffic về môi trường cũ | Blue/green |
| Tắt feature flag | Lỗi trong tính năng mới |
| Roll forward (sửa rồi deploy) | Đã ghi dữ liệu theo định dạng mới |

Rollback chưa từng tập thì coi như không có.

## 6. GitOps

Git chứa **trạng thái mong muốn**, một agent trong cụm (Argo CD, Flux) liên tục kéo và so với thực tế.

| | Push (CI gọi `kubectl apply`) | Pull (GitOps) |
|---|---|---|
| CI giữ quyền vào cluster | Có | Không |
| Phát hiện lệch (drift) | Không | Có |
| Audit | Log CI | Lịch sử Git |

## 7. Đo hiệu quả (DORA)

| Metric | Đo |
|---|---|
| Deployment frequency | Deploy production bao lâu một lần |
| Change lead time | Từ commit tới chạy production |
| Change fail rate | Tỷ lệ deploy gây sự cố |
| Failed deployment recovery time | Thời gian khôi phục khi deploy hỏng |
| Deployment rework rate | Tỷ lệ deploy ngoài kế hoạch để sửa lỗi |

Dùng để tìm điểm nghẽn của **một** hệ thống theo thời gian, không để xếp hạng cá nhân.

## 8. Lỗi thường gặp

❌ Build lại image cho từng môi trường.

✅ Promote cùng digest.

❌ SSH vào server rồi `git pull && npm install && pm2 restart`.

✅ Pipeline tạo artifact, deploy tự động, có health check và rollback.

❌ Pipeline đỏ để vài ngày.

✅ Sửa hoặc revert ngay: nhánh chính luôn xanh.

❌ Hai lần deploy chạy đè nhau.

✅ Khoá theo môi trường (`concurrency`, `resource_group`).

## 9. Câu hỏi phỏng vấn

> [!question]- Continuous Delivery khác Continuous Deployment?
> Delivery còn một bước quyết định của con người; Deployment tự động hoàn toàn.

> [!question]- Canary khác Blue/Green?
> Canary chia traffic tăng dần giữa hai bản và quyết định theo metric. Blue/green chuyển toàn bộ traffic một lần giữa hai môi trường đầy đủ.

> [!question]- Deploy có đổi schema thì rollback thế nào?
> Thiết kế migration tương thích ngược để chỉ cần rollback code; không dựa vào down migration trên dữ liệu thật.

## Tham khảo

- [Martin Fowler: Continuous Integration](https://martinfowler.com/articles/continuousIntegration.html)
- [DORA metrics](https://dora.dev/guides/dora-metrics/)
- [Trunk Based Development](https://trunkbaseddevelopment.com/)
- [Parallel Change (expand/contract)](https://martinfowler.com/bliki/ParallelChange.html)
- [OpenGitOps principles](https://opengitops.dev/)

---

← Bài trước: [Truyền file an toàn: FTPS và SFTP](../ftps/01-ftps.md) | Bài sau: [GitHub Actions](02-github-actions.md) →
