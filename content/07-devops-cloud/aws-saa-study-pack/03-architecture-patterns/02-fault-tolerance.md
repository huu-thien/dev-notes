---
title: "Fault Tolerance"
status: done
---

# Fault Tolerance

> [!summary] Tóm tắt 30 giây
> - **Fault Tolerance (FT)** là hệ thống **vẫn chạy đúng, người dùng không nhận ra** khi một thành phần lỗi. Yêu cầu cao hơn HA và đắt hơn.
> - Ý chính: **static stability** (đủ capacity chạy sẵn, không phải dựng thêm lúc đang cháy), dự phòng active-active, cô lập lỗi.
> - Khi không thể làm mọi thứ đồng bộ: đặt queue ở giữa, retry có backoff, **idempotency**, dead-letter queue, suy giảm mềm (graceful degradation).
> - Queue không tự làm hệ thống fault tolerant. Nó chỉ giữ việc chưa làm, bạn vẫn phải xử lý trùng lặp và backlog.

## Mục lục

- [Mục tiêu học](#mục-tiêu-học)
- [Practical understanding](#practical-understanding)
- [Trade-offs](#trade-offs)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Exam focus](#exam-focus)
- [Common traps](#common-traps)
- [Mini scenario](#mini-scenario)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)
- [Key takeaways](#key-takeaways)
- [Checklist tự ôn](#checklist-tự-ôn)
- [Tham khảo](#tham-khảo)
- [Xem tiếp / Liên kết liên quan](#xem-tiếp--liên-kết-liên-quan)

## Mục tiêu học

- Phân biệt FT với HA bằng cách tính capacity.
- Dùng decoupling để lỗi không lan truyền.
- Cấu hình retry, DLQ, idempotency đúng.
- Thiết kế suy giảm mềm cho tính năng phụ.

## Practical understanding

### HA và FT khác nhau ở đâu

| | High Availability | Fault Tolerance |
|---|---|---|
| Khi một thành phần lỗi | Gián đoạn ngắn rồi tự phục hồi | Không gián đoạn đáng kể |
| Kiểu dự phòng | Có thể chờ (standby) hoặc dựng thêm | Chạy sẵn, đang nhận tải (active-active) |
| Ví dụ | RDS Multi-AZ failover | Nhiều target sau ALB đủ tải khi mất một AZ |
| Chi phí | Vừa | Cao |

Ranh giới trong thực tế là một dải liên tục. Kể cả active-active, request đang xử lý trên máy vừa chết vẫn hỏng, nên client cần retry.

### Static stability

**Static stability** nghĩa là khi sự cố xảy ra, hệ thống tiếp tục chạy bằng những gì **đã có**, không cần tạo tài nguyên mới. Tạo instance là thao tác **control plane**, đúng lúc sự cố lớn nó có thể chậm hoặc lỗi, và mọi người khác cũng đang xin capacity.

Cần 4 instance để chịu tải đỉnh, muốn mất một AZ vẫn đủ 4:

| Số AZ | Instance mỗi AZ | Tổng chạy sẵn | Dư so với nhu cầu |
|---|---|---|---|
| 2 | 4 | 8 | 100% |
| 3 | 2 | 6 | 50% |
| 4 (nếu Region có) | 2 (làm tròn lên) | 8 | 100% |

Công thức: mỗi AZ cần `ceil(nhu cầu / (số AZ - 1))`. Ba AZ thường là điểm cân bằng tốt. Nếu đề viết "minimum 4 instances must be running even if one AZ fails, with 3 AZs", đáp án là 2 instance mỗi AZ, tổng 6.

```mermaid
flowchart LR
    subgraph Before["Bình thường"]
        A1["AZ a: 2"]
        B1["AZ b: 2"]
        C1["AZ c: 2"]
    end
    subgraph After["AZ a lỗi, chưa cần scale"]
        B2["AZ b: 2"]
        C2["AZ c: 2"]
    end
    Before -->|"mất AZ a"| After
```

### Redundancy ở từng tầng

| Tầng | Cách dự phòng |
|---|---|
| Compute | Nhiều target ở nhiều AZ, đủ capacity sẵn |
| Database quan hệ | Aurora với replica (storage 6 bản trên 3 AZ) |
| NoSQL | DynamoDB, nhiều AZ tự động |
| Object | S3 lưu trên ít nhất 3 AZ (trừ One Zone) |
| Liên Region | DynamoDB global tables, Aurora Global Database |
| Kết nối on-premises | Nhiều Direct Connect ở nhiều location, VPN dự phòng |

Aurora vẫn có một writer (dạng single-writer thông thường): writer chết thì có vài chục giây không ghi được. Muốn ghi liên tục qua sự cố, cân nhắc DynamoDB, hoặc Aurora DSQL (database SQL phân tán, serverless), đổi lại phải xét giới hạn tính năng của nó.

### Decoupling để lỗi không lan

Gọi đồng bộ A → B → C nghĩa là C chậm thì A cũng chậm. Đặt **SQS** ở giữa thì A vẫn nhận request khi B đang chết.

```mermaid
flowchart LR
    API["API đơn hàng"] --> SNS["SNS topic OrderPlaced"]
    SNS --> Q1["SQS thanh toán"]
    SNS --> Q2["SQS email"]
    SNS --> Q3["SQS phân tích"]
    Q1 --> W1["Worker thanh toán"]
    Q2 --> W2["Worker email"]
    Q3 --> W3["Worker phân tích"]
    Q1 -.-> D1["DLQ"]
    Q2 -.-> D2["DLQ"]
```

SNS fanout sang nhiều queue: mỗi consumer có backlog riêng, worker email chết không ảnh hưởng thanh toán.

Thông số SQS cần biết:

- Message tối đa **1 MiB** (trước đây là 256 KB). Payload lớn hơn: lưu S3, gửi tham chiếu.
- Retention từ 60 giây tới 14 ngày, mặc định 4 ngày.
- Visibility timeout mặc định 30 giây, tối đa 12 giờ. Đặt dài hơn thời gian xử lý, nếu không message bị giao lại khi đang làm dở.
- Standard queue giao **at-least-once**, có thể trùng và không giữ thứ tự. FIFO queue giữ thứ tự theo message group và chống trùng trong cửa sổ 5 phút.

### Retry, backoff, jitter

Retry ngay lập tức từ hàng nghìn client làm dịch vụ đang yếu sập hẳn (retry storm).

```js
// Exponential backoff + full jitter, có giới hạn số lần
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function withRetry(fn, { attempts = 4, baseMs = 100, capMs = 2000 } = {}) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i === attempts - 1 || !err.retryable) throw err;
      await sleep(Math.random() * Math.min(capMs, baseMs * 2 ** i));
    }
  }
}
```

Đi cùng retry:

- **Timeout** cho mọi lời gọi ra ngoài. Không có timeout thì không có retry, chỉ có treo.
- **Circuit breaker**: lỗi liên tục thì ngừng gọi một lúc, trả fallback.
- Chỉ retry ở **một tầng**. Ba tầng mỗi tầng 3 lần là tới 27 lần gọi.
- AWS SDK đã có retry sẵn cho lỗi tạm thời và throttling.

### Idempotency

Retry và at-least-once nghĩa là cùng một việc có thể tới hai lần. Consumer phải cho cùng kết quả.

```js
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, UpdateCommand, DeleteCommand }
  from "@aws-sdk/lib-dynamodb";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TableName = process.env.IDEMPOTENCY_TABLE;

export async function once(key, work) {
  const now = Math.floor(Date.now() / 1000);
  try {
    // Chỉ một consumer giành được khóa. Khóa hết hạn thì được giành lại
    await db.send(new PutCommand({
      TableName,
      Item: { pk: key, state: "IN_PROGRESS", expiresAt: now + 120 },
      ConditionExpression: "attribute_not_exists(pk) OR expiresAt < :now",
      ExpressionAttributeValues: { ":now": now },
    }));
  } catch (err) {
    if (err.name !== "ConditionalCheckFailedException") throw err;
    const e = new Error("duplicate or in progress");
    e.duplicate = true;
    throw e; // caller đọc lại state để quyết định bỏ qua hay chờ giao lại
  }

  try {
    await work();
  } catch (err) {
    await db.send(new DeleteCommand({ TableName, Key: { pk: key } }));
    throw err;
  }

  await db.send(new UpdateCommand({
    TableName,
    Key: { pk: key },
    UpdateExpression: "SET #s = :done, expiresAt = :exp",
    ExpressionAttributeNames: { "#s": "state" },
    ExpressionAttributeValues: { ":done": "DONE", ":exp": now + 86400 },
  }));
}
```

Đoạn trên minh họa ý tưởng. Nếu `state` là `IN_PROGRESS` thì **đừng xóa message**, để nó được giao lại sau. Nếu là `DONE` thì xóa. Khi process chết giữa chừng, khóa hết hạn và việc được làm lại, nên bản thân `work()` cũng nên idempotent (ví dụ gửi idempotency key cho cổng thanh toán). Trong production, **Powertools for AWS Lambda** có sẵn module idempotency.

### Dead-letter queue và partial batch

- **Redrive policy** của SQS: sau `maxReceiveCount` lần nhận không xóa, message chuyển sang DLQ. Đặt alarm trên số message của DLQ, và dùng redrive để đẩy lại sau khi sửa lỗi.
- Lambda đọc SQS theo batch. Một message lỗi mặc định làm **cả batch** được giao lại. Bật `ReportBatchItemFailures` để chỉ trả lại message lỗi.

```js
export const handler = async (event) => {
  const batchItemFailures = [];
  for (const record of event.Records) {
    try {
      await handle(JSON.parse(record.body));
    } catch (err) {
      console.error(record.messageId, err);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
};
```

- Lambda gọi **bất đồng bộ** tự retry 2 lần với lỗi function. Cấu hình on-failure destination hoặc DLQ để không mất event.

### Cô lập lỗi

| Kỹ thuật | Ý tưởng |
|---|---|
| Bulkhead | Tách pool connection, concurrency, queue cho từng loại việc |
| Lambda reserved concurrency | Giới hạn một function để nó không ăn hết quota chung |
| Cell-based architecture | Chia hệ thống thành nhiều bản độc lập, mỗi bản phục vụ một nhóm khách |
| Shuffle sharding | Mỗi khách dùng một tổ hợp tài nguyên khác nhau, một khách "độc" ít ảnh hưởng khách khác |
| Tách account, Region | Giới hạn phạm vi ảnh hưởng (blast radius) |

### Graceful degradation

Tính năng phụ lỗi thì ẩn hoặc trả dữ liệu cũ, không làm hỏng luồng chính.

```js
async function productPage(id) {
  const product = await getProduct(id); // bắt buộc, lỗi thì trả lỗi

  const recommendations = await fetch(`${RECO_URL}/items/${id}`, {
    signal: AbortSignal.timeout(300), // tính năng phụ, chờ tối đa 300 ms
  })
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => []);

  return { product, recommendations };
}
```

## Trade-offs

| Yếu tố | Đánh đổi |
|---|---|
| Static stability | Trả tiền cho capacity nhàn rỗi |
| Bất đồng bộ qua queue | Eventual consistency, khó debug hơn, cần theo dõi backlog |
| Active-active đa Region | Phải giải quyết xung đột ghi, chi phí cao |
| Suy giảm mềm | Thêm nhánh code phải test |

## Lỗi thường gặp

❌ "Có ASG là zero downtime."
✅ ASG cần thời gian phát hiện và khởi động. Zero downtime cần capacity đã chạy sẵn.

❌ Visibility timeout 30 giây cho job chạy 5 phút.
✅ Đặt timeout dài hơn thời gian xử lý, hoặc gia hạn bằng `ChangeMessageVisibility`. Với Lambda, AWS khuyến nghị visibility timeout ít nhất gấp 6 lần function timeout.

❌ Queue không có DLQ, message hỏng quay vòng tới khi hết retention.
✅ DLQ + alarm + quy trình redrive.

❌ Một NAT gateway, một worker cron, một secret hết hạn không ai theo dõi.
✅ Soát single point of failure ở cả những thành phần "phụ".

## Exam focus

### Must know for exam

- FT cao hơn HA: không gián đoạn, thường cần dư capacity sẵn.
- Đủ N instance khi mất 1 AZ: tính theo `ceil(N / (số AZ - 1))`.
- SQS để decouple và đệm spike, DLQ cho message hỏng, SNS để fanout.
- Standard queue có thể trùng, consumer phải idempotent. FIFO khi cần thứ tự và chống trùng.

### Important

- Visibility timeout, long polling, `ReportBatchItemFailures`.
- Step Functions cho workflow nhiều bước có retry và bù trừ (compensation).
- Multi-Region active-active là mức chịu lỗi cao nhất, xem [07-disaster-recovery.md](./07-disaster-recovery.md).

### Nice to know

- Cell-based architecture, shuffle sharding.
- Chaos testing bằng AWS Fault Injection Service.

> Cần verify lại theo AWS official docs mới nhất: giới hạn SQS và Lambda đã thay đổi trong thời gian gần đây.

### Decision framework

1. "Không gián đoạn" hay "tự phục hồi"?
2. Phụ thuộc nào bắt buộc đồng bộ, phụ thuộc nào đưa ra sau queue được?
3. Nếu message tới hai lần thì sao? Nếu không bao giờ xử lý được thì đi đâu?
4. Khi mất một AZ, capacity còn lại có đủ không, mà không cần tạo mới?

## Common traps

### Trap: decoupling là xong

Queue giữ message nhưng nếu consumer chết quá retention thì vẫn mất. Cần alarm trên `ApproximateAgeOfOldestMessage`.

### Trap: FIFO là exactly-once toàn hệ thống

FIFO chống gửi trùng trong cửa sổ 5 phút và giữ thứ tự. Consumer xử lý xong nhưng chết trước khi xóa message thì message vẫn được giao lại.

### Trap: multi-AZ database là fault tolerant tuyệt đối

Failover vẫn có vài chục giây không ghi được. App phải retry hoặc đệm ghi qua queue.

## Mini scenario

**Tình huống:** Cần tối thiểu 6 instance phục vụ ngay cả khi một AZ lỗi, Region dùng 3 AZ, chi phí thấp nhất.
**Đáp án đúng:** Mỗi AZ 3 instance, tổng 9.
**Vì sao:** Mất một AZ còn 6. Dùng 2 AZ sẽ phải chạy 12.

**Tình huống:** API nhận đơn hàng gọi đồng bộ sang hệ thống kho. Kho bảo trì thì khách không đặt được hàng.
**Đáp án đúng:** Ghi đơn rồi đẩy message vào SQS, worker đồng bộ sang kho. DLQ cho đơn lỗi.
**Vì sao:** Kho chết chỉ làm backlog tăng, không làm đứt luồng đặt hàng.

**Tình huống:** Lambda xử lý thanh toán từ SQS Standard, thỉnh thoảng khách bị trừ tiền hai lần.
**Đáp án đúng:** Làm consumer idempotent (lưu khóa giao dịch bằng conditional write), xét FIFO nếu cần thứ tự.
**Vì sao:** At-least-once là hành vi đúng của Standard queue, sửa ở consumer mới bền.

## Câu hỏi phỏng vấn

> [!question]- Static stability là gì, cho ví dụ?
> Hệ thống chịu lỗi mà không cần thay đổi cấu hình hay tạo tài nguyên lúc sự cố. Ví dụ chạy sẵn 150% capacity trên 3 AZ, mất một AZ vẫn đủ 100%. Đổi lại trả tiền cho phần dư.

> [!question]- Exactly-once có đạt được không?
> Ở tầng giao message trong hệ phân tán thì không nên giả định. Thực tế dùng at-least-once cộng xử lý idempotent để đạt hiệu ứng "đúng một lần": khóa idempotency, unique constraint, conditional write.

> [!question]- Khi nào không nên retry?
> Lỗi do dữ liệu sai (4xx trừ 429), thao tác không idempotent mà không có idempotency key, hoặc khi hạ nguồn đang quá tải và bạn đã hết retry budget.

> [!question]- Circuit breaker khác retry thế nào?
> Retry hy vọng lần sau được. Circuit breaker thừa nhận đang hỏng, ngừng gọi một thời gian để fail nhanh và cho dịch vụ kia thở.

## Key takeaways

- FT đòi dự phòng đang chạy, không chỉ dự phòng có thể dựng.
- Ba AZ rẻ hơn hai AZ khi cần giữ đủ capacity sau lỗi.
- Bất đồng bộ cắt lan truyền lỗi, đổi lại phải lo trùng lặp và backlog.
- Timeout, backoff có jitter, idempotency, DLQ đi thành một bộ.
- Tính năng phụ được phép hỏng, luồng chính thì không.

## Checklist tự ôn

- [ ] Tôi tính được số instance mỗi AZ cho yêu cầu chịu mất một AZ.
- [ ] Tôi giải thích được static stability và control plane.
- [ ] Tôi biết khi nào message vào DLQ.
- [ ] Tôi viết được consumer idempotent ở mức ý tưởng.
- [ ] Tôi nêu được ví dụ graceful degradation.

## Tham khảo

- [Static stability using Availability Zones](https://aws.amazon.com/builders-library/static-stability-using-availability-zones/)
- [Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)
- [Amazon SQS dead-letter queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html)
- [Using Lambda with Amazon SQS](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html)
- [Well-Architected: Reliability Pillar](https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/welcome.html)

## Xem tiếp / Liên kết liên quan

- **Bài trước:** [01-high-availability.md](./01-high-availability.md) · **Bài sau:** [03-scalability.md](./03-scalability.md)
- [SQS, SNS, EventBridge](../02-core-services/11-sqs-sns-eventbridge.md)
- [So sánh SQS, SNS, EventBridge](../04-comparison-guides/03-sqs-vs-sns-vs-eventbridge.md)
- [07-disaster-recovery.md](./07-disaster-recovery.md)
