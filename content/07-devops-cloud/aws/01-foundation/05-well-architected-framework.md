---
title: "Well-Architected và Shared Responsibility: cách cân nhắc một thiết kế"
status: done
---

# Well-Architected và Shared Responsibility: cách cân nhắc một thiết kế

> [!summary]
> Sáu pillar không phải sáu mục để tích cho đủ. Chúng là sáu câu hỏi thường **mâu thuẫn nhau**, và công việc của người thiết kế là chọn hy sinh cái nào, rồi nói rõ vì sao. Shared Responsibility trả lời một câu khác: khi có chuyện, phần nào là lỗi của bạn.

## Mục lục

- [Sáu pillar](#sáu-pillar)
- [Chọn cái nào để hy sinh](#chọn-cái-nào-để-hy-sinh)
- [Shared Responsibility](#shared-responsibility)
- [Thiết kế để chịu hỏng](#thiết-kế-để-chịu-hỏng)
- [Đọc đề thi](#đọc-đề-thi)
- [Review một hệ thống thật](#review-một-hệ-thống-thật)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## Sáu pillar

| Pillar | Câu hỏi cốt lõi | Nguyên tắc tiêu biểu | Dịch vụ hay gặp |
|---|---|---|---|
| **Operational Excellence** | Vận hành và cải tiến thế nào? | Operations as code, thay đổi nhỏ và đảo ngược được, học từ sự cố | CloudFormation, Systems Manager, CloudWatch |
| **Security** | Bảo vệ dữ liệu, hệ thống ra sao? | Danh tính mạnh, truy vết được, bảo vệ mọi lớp, mã hoá, hạn chế người chạm vào dữ liệu | IAM, KMS, GuardDuty, WAF |
| **Reliability** | Lỗi thì phục hồi thế nào? | Tự phục hồi, test khôi phục, scale ngang, ngừng đoán capacity | Multi-AZ, Auto Scaling, AWS Backup, Route 53 |
| **Performance Efficiency** | Dùng đúng loại tài nguyên chưa? | Dùng managed service, serverless, thử nghiệm thường xuyên | CloudFront, ElastiCache, instance phù hợp |
| **Cost Optimization** | Có trả thừa không? | Đo và quy trách nhiệm chi phí, mô hình tiêu thụ, rightsizing | Cost Explorer, Savings Plans, lifecycle |
| **Sustainability** | Giảm tác động môi trường? | Tăng mức sử dụng, giảm tài nguyên thừa, chọn phần cứng hiệu quả | Graviton, serverless, lifecycle |

Giá trị thực của framework nằm ở bộ câu hỏi trong Well-Architected Tool (miễn phí). Nó bắt cả đội trả lời những thứ hay bị lảng tránh: "lần cuối restore thử là khi nào", "ai biết khi chi phí tăng gấp đôi". Kết quả nên là vài việc có người nhận và có hạn, không phải một bản báo cáo.

## Chọn cái nào để hy sinh

| Lựa chọn | Được | Mất |
|---|---|---|
| Multi-Region active-active | RTO, RPO thấp, độ trễ tốt | Chi phí, phức tạp về nhất quán dữ liệu |
| Serverless | Ít vận hành, scale theo tải | Giới hạn thời gian chạy, cold start, khó tối ưu ở tải rất lớn và đều |
| Spot | Rẻ | Phải xử lý bị ngắt |
| Cache | Nhanh, giảm tải DB | Phải quản lý vô hiệu hoá cache |

Lập luận bằng số thì dễ thống nhất hơn bằng tính từ:

| Mức sẵn sàng | Ngừng tối đa mỗi năm | Thường cần |
|---|---|---|
| 99% | 3,65 ngày | Một máy, có backup |
| 99,9% | 8,8 giờ | Multi-AZ, tự phục hồi |
| 99,99% | 53 phút | Multi-AZ làm kỹ, deploy không downtime, không có bước thủ công |
| 99,999% | 5,3 phút | Thường phải Multi-Region, không còn chỗ cho con người phản ứng |

Mỗi số 9 tăng chi phí lên nhiều lần. Hệ thống nội bộ dùng giờ hành chính không cần 99,99%. Trang bán hàng mất 20.000 USD mỗi giờ thì phép tính khác hẳn. Hỏi thiệt hại mỗi giờ ngừng rồi mới chọn mức.

Các mắt xích nối tiếp thì **nhân** với nhau: năm dịch vụ 99,9% gọi đồng bộ cho khoảng 99,5%. Tách một dịch vụ ra khỏi luồng đồng bộ thường hiệu quả hơn làm nó tin cậy hơn.

## Shared Responsibility

AWS lo cho hạ tầng hoạt động và an toàn. Bạn lo cho cách mình dùng nó. Hầu hết vụ lộ dữ liệu trên AWS nằm ở phía thứ hai: bucket mở, key lộ, quyền quá rộng.

| AWS (security **of** the cloud) | Khách hàng (security **in** the cloud) |
|---|---|
| Data center, phần cứng, mạng vật lý, hypervisor | Dữ liệu, phân loại, mã hoá và quản lý key |
| Phần mềm chạy dịch vụ managed | IAM, cấu hình Security Group, bucket policy |
| Huỷ thiết bị lưu trữ | Code ứng dụng và thư viện phụ thuộc |

Ranh giới dịch theo mức managed:

| Việc | EC2 | RDS | Lambda | S3 |
|---|---|---|---|---|
| Vá OS | Bạn | AWS (bạn chọn cửa sổ) | AWS | AWS |
| Vá runtime | Bạn | Engine: AWS thực hiện, bạn lên lịch | AWS vá managed runtime, bạn nâng version runtime | Không áp dụng |
| Firewall | Bạn | Bạn (Security Group) | Bạn (nếu gắn VPC) | Không áp dụng |
| Phân quyền, mã hoá dữ liệu | Bạn | Bạn | Bạn | Bạn |

Dòng cuối không bao giờ chuyển sang AWS. Dùng Lambda không phải vá OS, nhưng thư viện có lỗ hổng trong package vẫn là việc của bạn. Aurora tự sao lưu, nhưng retention và việc thử restore thì không ai làm hộ.

## Thiết kế để chịu hỏng

- **Design for failure**: mọi thứ sẽ hỏng, loại single point of failure.
- **Loose coupling**: hàng đợi giữa các tầng để lỗi không lan.
- **Elasticity**: scale theo nhu cầu, stateless ở tầng app (session ra ElastiCache hoặc DynamoDB).
- **Automate**: hạ tầng là code, thay server thay vì sửa tay (immutable infrastructure).
- **Retry có backoff và jitter**, kèm **idempotency** để retry không gây trùng.

AWS SDK đã có retry sẵn, đừng chồng thêm nhiều lớp retry làm nhân số request.

### Timeout, retry, jitter

Ba thứ này đi cùng nhau, thiếu một cái là có sự cố.

**Timeout.** Không đặt thì một dịch vụ chậm giữ hết thread của mọi dịch vụ gọi nó. Đặt theo p99,9 của bên được gọi, và timeout của tầng ngoài phải dài hơn tầng trong.

**Retry** giúp với lỗi thoáng qua, và làm hại khi lỗi do quá tải. Ba tầng, mỗi tầng thử 3 lần, thì một request của người dùng thành 27 lần xuống database, đúng lúc nó yếu nhất. Chỉ retry ở *một* tầng, giới hạn số lần, và chỉ khi thao tác idempotent.

**Jitter.** Một nghìn client cùng lỗi lúc 10:00:00 sẽ cùng quay lại lúc 10:00:01, rồi 10:00:03. Cộng thời gian ngẫu nhiên để trải đều chúng ra.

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

AWS SDK đã có retry sẵn. Bọc thêm một lớp nữa là vô tình nhân số request.

## Đọc đề thi

| Cụm từ | Hướng nghĩ |
|---|---|
| "MOST cost-effective" | Rẻ nhất **trong số đáp án đạt yêu cầu** |
| "LEAST operational overhead" | Managed, serverless hơn tự dựng trên EC2 |
| "MOST secure" | Role, private, mã hoá, không lộ ra Internet |
| "highly available" | Multi-AZ, không single point of failure |
| "decouple", "buffer spikes" | SQS, SNS, EventBridge |
| "without changing the application" | Giải pháp ở hạ tầng: RDS Proxy, FSx, Transfer Family… |
| "near real-time" khác "real-time" | Firehose khác Kinesis Data Streams |

Mọi phương án trong đề thường đều *chạy được*. Gạch những phương án vi phạm một ràng buộc cứng trước, rồi mới so theo tiêu chí viết hoa (MOST, LEAST).

> Hệ thống đặt hàng: web gọi thẳng service thanh toán. Đợt sale service quá tải, mất đơn. Cần giải pháp ít vận hành nhất.

| Đáp án | Đánh giá |
|---|---|
| Tăng kích thước instance thanh toán | Vẫn một điểm nghẽn, vẫn mất đơn khi vượt |
| Tự dựng RabbitMQ trên EC2 | Giải được nhưng tăng vận hành |
| **SQS giữa web và worker, Auto Scaling theo độ dài queue** | Đạt: không mất đơn, scale, managed |

Pillar chính là Reliability, ràng buộc là vận hành thấp.

## Review một hệ thống thật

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

## Câu hỏi phỏng vấn

> [!question]- Cho một ví dụ hai pillar mâu thuẫn nhau.
> Reliability và cost: ba AZ dư công suất để chịu mất một AZ thì trả thêm 50% máy. Quyết định dựa vào thiệt hại mỗi giờ ngừng, không dựa vào nguyên tắc chung.

> [!question]- Dùng RDS thì backup là trách nhiệm của ai?
> AWS cung cấp cơ chế và chạy nó. Bạn chọn retention, quyền truy cập, bản sao ở account hoặc Region khác, và phải thử restore.

> [!question]- Khi nào retry làm sự cố nặng thêm?
> Khi bên kia quá tải và nhiều tầng cùng retry. Tải nhân lên theo cấp số nhân đúng lúc nó cần giảm. Dùng backoff có jitter, trần số lần, circuit breaker.

> [!question]- Có cần 99,99% cho mọi hệ thống không?
> Không. Từ 99,9 lên 99,99% là từ 8,8 giờ xuống 53 phút mỗi năm, và đòi loại bỏ hầu hết thao tác thủ công. Chỉ đáng khi thiệt hại do ngừng lớn hơn chi phí đó.

## Tham khảo

- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html)
- [Shared Responsibility Model](https://aws.amazon.com/compliance/shared-responsibility-model/)
- [AWS Well-Architected Tool](https://docs.aws.amazon.com/wellarchitected/latest/userguide/intro.html)
- [SAA-C03 exam guide](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-associate-03/solutions-architect-associate-03.html)

---

[← Pricing và billing](./04-pricing-and-billing-basics.md) | [EC2 →](../02-core-services/01-ec2.md)
- [Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)

---

[← Pricing và billing](./04-pricing-and-billing-basics.md) | [EC2 →](../02-core-services/01-ec2.md)
