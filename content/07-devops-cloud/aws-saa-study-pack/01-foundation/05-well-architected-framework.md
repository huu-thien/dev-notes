---
title: "Well-Architected Framework và Shared Responsibility"
status: done
---

# Well-Architected Framework và Shared Responsibility

> [!summary] Tóm tắt 30 giây
> - **6 pillar**: Operational Excellence, Security, Reliability, Performance Efficiency, Cost Optimization, Sustainability.
> - Bốn domain của SAA-C03 (Secure, Resilient, High-Performing, Cost-Optimized) bám theo bốn pillar trong số đó.
> - Đáp án đúng là đáp án **thoả mọi ràng buộc** rồi tối ưu đúng pillar đề nhấn mạnh.
> - **Shared Responsibility**: AWS lo an toàn **của** cloud, bạn lo an toàn **trong** cloud.

## Mục lục

- [1. Sáu pillar](#1-sáu-pillar)
- [2. Trade-off giữa các pillar](#2-trade-off-giữa-các-pillar)
- [3. Đọc từ khoá trong đề](#3-đọc-từ-khoá-trong-đề)
- [4. Shared Responsibility Model](#4-shared-responsibility-model)
- [5. Nguyên tắc thiết kế hay dùng](#5-nguyên-tắc-thiết-kế-hay-dùng)
- [6. Ví dụ áp dụng](#6-ví-dụ-áp-dụng)
- [7. Ví dụ tự review một workload](#7-ví-dụ-tự-review-một-workload)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Sáu pillar

| Pillar | Câu hỏi cốt lõi | Nguyên tắc tiêu biểu | Dịch vụ hay gặp |
|---|---|---|---|
| **Operational Excellence** | Vận hành và cải tiến thế nào? | Operations as code, thay đổi nhỏ và đảo ngược được, học từ sự cố | CloudFormation, Systems Manager, CloudWatch |
| **Security** | Bảo vệ dữ liệu, hệ thống ra sao? | Danh tính mạnh, truy vết được, bảo vệ mọi lớp, mã hoá, hạn chế người chạm vào dữ liệu | IAM, KMS, GuardDuty, WAF |
| **Reliability** | Lỗi thì phục hồi thế nào? | Tự phục hồi, test khôi phục, scale ngang, ngừng đoán capacity | Multi-AZ, Auto Scaling, AWS Backup, Route 53 |
| **Performance Efficiency** | Dùng đúng loại tài nguyên chưa? | Dùng managed service, serverless, thử nghiệm thường xuyên | CloudFront, ElastiCache, instance phù hợp |
| **Cost Optimization** | Có trả thừa không? | Đo và quy trách nhiệm chi phí, mô hình tiêu thụ, rightsizing | Cost Explorer, Savings Plans, lifecycle |
| **Sustainability** | Giảm tác động môi trường? | Tăng mức sử dụng, giảm tài nguyên thừa, chọn phần cứng hiệu quả | Graviton, serverless, lifecycle |

**AWS Well-Architected Tool** (miễn phí) cho bạn tự review workload theo bộ câu hỏi và nhận danh sách rủi ro. **Lens** bổ sung câu hỏi cho từng lĩnh vực (serverless, SaaS, generative AI…).

## 2. Trade-off giữa các pillar

```mermaid
flowchart LR
    R["Reliability"] <-->|"Multi-AZ, Multi-Region tốn thêm"| C["Cost"]
    P["Performance"] <-->|"cache: nhanh nhưng dữ liệu cũ"| R
    S["Security"] <-->|"kiểm soát chặt tăng công vận hành"| O["Operations"]
```

| Lựa chọn | Được | Mất |
|---|---|---|
| Multi-Region active-active | RTO, RPO thấp, độ trễ tốt | Chi phí, phức tạp về nhất quán dữ liệu |
| Serverless | Ít vận hành, scale theo tải | Giới hạn thời gian chạy, cold start, khó tối ưu ở tải rất lớn và đều |
| Spot | Rẻ | Phải xử lý bị ngắt |
| Cache | Nhanh, giảm tải DB | Phải quản lý vô hiệu hoá cache |

## 3. Đọc từ khoá trong đề

| Cụm từ | Hướng nghĩ |
|---|---|
| "MOST cost-effective" | Rẻ nhất **trong số đáp án đạt yêu cầu** |
| "LEAST operational overhead" | Managed, serverless hơn tự dựng trên EC2 |
| "MOST secure" | Role, private, mã hoá, không lộ ra Internet |
| "highly available" | Multi-AZ, không single point of failure |
| "decouple", "buffer spikes" | SQS, SNS, EventBridge |
| "without changing the application" | Giải pháp ở hạ tầng: RDS Proxy, FSx, Transfer Family… |
| "near real-time" khác "real-time" | Firehose khác Kinesis Data Streams |

## 4. Shared Responsibility Model

| AWS (security **of** the cloud) | Khách hàng (security **in** the cloud) |
|---|---|
| Data center, phần cứng, mạng vật lý, hypervisor | Dữ liệu, phân loại, mã hoá và quản lý key |
| Phần mềm chạy dịch vụ managed | IAM, cấu hình Security Group, bucket policy |
| Huỷ thiết bị lưu trữ | Code ứng dụng và thư viện phụ thuộc |

Ranh giới **dịch chuyển theo mức managed**:

| Việc | EC2 | RDS | Lambda | S3 |
|---|---|---|---|---|
| Vá OS | Bạn | AWS (bạn chọn cửa sổ) | AWS | AWS |
| Vá runtime | Bạn | Engine: AWS thực hiện, bạn lên lịch | AWS vá managed runtime, bạn nâng version runtime | Không áp dụng |
| Firewall | Bạn | Bạn (Security Group) | Bạn (nếu gắn VPC) | Không áp dụng |
| Phân quyền, mã hoá dữ liệu | Bạn | Bạn | Bạn | Bạn |

## 5. Nguyên tắc thiết kế hay dùng

- **Design for failure**: mọi thứ sẽ hỏng, loại single point of failure.
- **Loose coupling**: hàng đợi giữa các tầng để lỗi không lan.
- **Elasticity**: scale theo nhu cầu, stateless ở tầng app (session ra ElastiCache hoặc DynamoDB).
- **Automate**: hạ tầng là code, thay server thay vì sửa tay (immutable infrastructure).
- **Retry có backoff và jitter**, kèm **idempotency** để retry không gây trùng.

```js
// Exponential backoff với full jitter
async function retry(fn, { attempts = 5, base = 100, cap = 5000 } = {}) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= attempts - 1) throw err;
      const delay = Math.random() * Math.min(cap, base * 2 ** i);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}
```

AWS SDK đã có retry sẵn, đừng chồng thêm nhiều lớp retry làm nhân số request.

## 6. Ví dụ áp dụng

> Hệ thống đặt hàng: web gọi thẳng service thanh toán. Đợt sale service quá tải, mất đơn. Cần giải pháp ít vận hành nhất.

| Đáp án | Đánh giá |
|---|---|
| Tăng kích thước instance thanh toán | Vẫn một điểm nghẽn, vẫn mất đơn khi vượt |
| Tự dựng RabbitMQ trên EC2 | Giải được nhưng tăng vận hành |
| **SQS giữa web và worker, Auto Scaling theo độ dài queue** | Đạt: không mất đơn, scale, managed |

Pillar chính là Reliability, ràng buộc là vận hành thấp.

## 7. Ví dụ tự review một workload

Web app: một EC2 chạy cả app lẫn MySQL, key S3 nằm trong file cấu hình, không backup.

| Rủi ro | Pillar | Cách sửa |
|---|---|---|
| Một máy chết là sập cả hệ | Reliability | ALB + Auto Scaling 2 AZ, RDS Multi-AZ |
| Key trong file | Security | IAM role, xoá và xoay key cũ |
| Không backup | Reliability | RDS automated backup, AWS Backup, **restore thử** |
| Deploy bằng SSH tay | Operational Excellence | Hạ tầng bằng code, pipeline, Session Manager |
| File tĩnh phục vụ từ app | Performance | S3 + CloudFront |
| Máy chạy CPU 5% | Cost, Sustainability | Rightsize, Graviton |

```mermaid
flowchart LR
    CF["CloudFront"] --> S3["S3 static"]
    CF --> ALB["ALB"]
    ALB --> A1["App AZ-a"]
    ALB --> A2["App AZ-b"]
    A1 --> DB["RDS Multi-AZ"]
    A2 --> DB
```

Thứ tự ưu tiên khi sửa: lỗ hổng bảo mật và nguy cơ mất dữ liệu trước, rồi availability, rồi hiệu năng và chi phí.

## 8. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Chọn kiến trúc "xịn" nhất | Chọn cái vừa đủ yêu cầu |
| Nhầm Reliability với Performance | Multi-AZ giải reliability, không tự làm nhanh hơn |
| AWS lo bảo mật bucket của bạn | Cấu hình là trách nhiệm của bạn |
| Backup là xong | Chưa restore thử thì chưa biết có dùng được |

## 9. Câu hỏi phỏng vấn

> [!question]- Kể 6 pillar và một ví dụ trade-off.
> Xem bảng mục 1. Ví dụ Multi-Region tăng Reliability nhưng tăng Cost và độ phức tạp.

> [!question]- Với RDS, ai chịu trách nhiệm backup?
> AWS cung cấp cơ chế backup tự động, bạn chịu trách nhiệm bật, đặt retention, kiểm tra restore và phân quyền.

> [!question]- Vì sao retry cần jitter?
> Không có jitter, các client lỗi cùng lúc sẽ retry cùng lúc, tạo đợt tải đồng bộ làm hệ thống khó hồi phục.

## Tham khảo

- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html)
- [Shared Responsibility Model](https://aws.amazon.com/compliance/shared-responsibility-model/)
- [AWS Well-Architected Tool](https://docs.aws.amazon.com/wellarchitected/latest/userguide/intro.html)
- [SAA-C03 exam guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)

---

[← Pricing và billing](./04-pricing-and-billing-basics.md) | [EC2 →](../02-core-services/01-ec2.md)
