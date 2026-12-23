---
title: "Transaction, read concern, write concern"
status: done
---

# Transaction, read concern, write concern

> [!summary] Tóm tắt 30 giây
> - Một document đã atomic. **Transaction** cần khi phải sửa nhiều document cùng lúc, chạy trên replica set hoặc sharded cluster.
> - **Write concern**: bao nhiêu node xác nhận ghi. Mặc định `w: "majority"`.
> - **Read concern**: độ "bền" của dữ liệu đọc. Mặc định `local`.
> - **Read preference**: đọc ở node nào. Mặc định `primary`.

## Mục lục

- [1. Write concern](#1-write-concern)
- [2. Read concern](#2-read-concern)
- [3. Read preference](#3-read-preference)
- [4. Transaction](#4-transaction)
- [5. Atomic mà không cần transaction](#5-atomic-mà-không-cần-transaction)
- [6. Retryable writes và idempotency](#6-retryable-writes-và-idempotency)
- [7. Kịch bản dễ hiểu sai](#7-kịch-bản-dễ-hiểu-sai)
- [8. Chống ghi trùng bằng idempotency key](#8-chống-ghi-trùng-bằng-idempotency-key)
- [9. Optimistic concurrency](#9-optimistic-concurrency)
- [10. Lỗi thường gặp](#10-lỗi-thường-gặp)
- [11. Câu hỏi phỏng vấn](#11-câu-hỏi-phỏng-vấn)
- [12. Tham khảo](#12-tham-khảo)

## 1. Write concern

| Giá trị | Ý nghĩa |
|---|---|
| `w: 0` | không chờ xác nhận |
| `w: 1` | primary đã nhận, **có thể rollback** khi failover |
| `w: "majority"` | đa số node data-bearing đã ghi bền |
| `w: <n>` hoặc tag | n node / quy tắc theo tag |
| `j: true` | đã ghi journal |
| `wtimeout` | quá thời gian thì báo lỗi, **không** hoàn tác phần đã ghi |

Mặc định là `{ w: "majority" }`, trừ replica set có arbiter mà số node data-bearing không vượt đa số (ví dụ PSA): khi đó là `{ w: 1 }`.

```js
db.orders.insertOne({ total: 100 }, { writeConcern: { w: "majority", j: true, wtimeout: 5000 } })
db.adminCommand({ setDefaultRWConcern: 1, defaultWriteConcern: { w: "majority" } })
```

`wtimeout` không có nghĩa là ghi thất bại: ứng dụng phải coi là "chưa biết" và xử lý idempotent.

## 2. Read concern

| Mức | Đọc được | Ghi chú |
|---|---|---|
| `local` (mặc định) | dữ liệu mới nhất của node, có thể bị rollback | |
| `available` | như local, trên sharded có thể thấy orphan | nhanh nhất |
| `majority` | dữ liệu đã được đa số xác nhận | |
| `linearizable` | phản ánh mọi ghi majority trước đó, chỉ trên primary, đơn document | chậm, đặt `maxTimeMS` |
| `snapshot` | ảnh chụp nhất quán tại một thời điểm | transaction |

**Read-your-own-writes** trên nhiều node: dùng causally consistent session với read `majority` và write `majority`.

## 3. Read preference

`primary` (mặc định), `primaryPreferred`, `secondary`, `secondaryPreferred`, `nearest`. Mọi mode khác `primary` có thể đọc dữ liệu cũ. `maxStalenessSeconds` giới hạn độ trễ chấp nhận (không dùng cùng `primary`). Đừng đẩy đọc sang secondary chỉ để "scale đọc" nếu nghiệp vụ cần dữ liệu mới.

## 4. Transaction

```mermaid
sequenceDiagram
    participant App
    participant P as Primary
    App->>P: startTransaction
    App->>P: trừ tài khoản A
    App->>P: cộng tài khoản B
    App->>P: commitTransaction
    alt lỗi tạm thời
        P-->>App: TransientTransactionError
        App->>P: chạy lại cả transaction
    end
```

```js
const session = client.startSession();
try {
  await session.withTransaction(async () => {
    const accounts = client.db('bank').collection('accounts');
    const r = await accounts.updateOne(
      { _id: from, balance: { $gte: amount } },
      { $inc: { balance: -amount } },
      { session },                       // BẮT BUỘC truyền session
    );
    if (r.modifiedCount !== 1) throw new Error('insufficient funds');
    await accounts.updateOne({ _id: to }, { $inc: { balance: amount } }, { session });
  }, {
    readConcern: { level: 'snapshot' },
    writeConcern: { w: 'majority' },
    readPreference: 'primary',
  });
} finally {
  await session.endSession();
}
```

`withTransaction` tự retry khi gặp `TransientTransactionError` và retry commit khi `UnknownTransactionCommitResult`. Callback có thể chạy nhiều lần: **không** đặt side effect (gửi email, gọi API) bên trong. Trong một transaction, không chạy các thao tác song song trên cùng session (`Promise.all`).

### 4.1. Giới hạn

| Điểm | Giá trị |
|---|---|
| Thời gian sống mặc định | `transactionLifetimeLimitSeconds` = 60 |
| Chờ lock | `maxTransactionLockRequestTimeoutMillis` = 5 ms, hết thì abort |
| Kích thước | không còn trần 16 MB tổng, mỗi oplog entry vẫn ≤ 16 MiB |
| Standalone | không hỗ trợ |
| 9.0 | `maxConcurrentMultiDocumentTransactions` mặc định 10000 |

Hai transaction sửa cùng document gây **write conflict**: cái đến sau bị abort và retry. Giữ transaction ngắn, ít document, có index cho mọi filter.

## 5. Atomic mà không cần transaction

- Đặt dữ liệu liên quan trong một document.
- `findOneAndUpdate` với điều kiện.
- Unique index để chống trùng.
- Outbox: ghi trạng thái và sự kiện trong cùng một document, worker đọc change stream.

## 6. Retryable writes và idempotency

`retryWrites` và `retryReads` bật mặc định: driver thử lại một lần khi lỗi mạng hoặc failover. `updateMany`/`deleteMany` không thuộc retryable write. Retry ở tầng ứng dụng cần idempotency key (unique index).

## 7. Kịch bản dễ hiểu sai

| Cấu hình | Chuyện có thể xảy ra |
|---|---|
| ghi `w:1`, primary chết ngay | dữ liệu biến mất sau failover |
| ghi `majority`, đọc ở secondary | chưa thấy bản vừa ghi vì secondary chưa áp dụng |
| đọc `local` trên primary bị cô lập | đọc dữ liệu sắp bị rollback |
| `wtimeout` hết hạn | ghi vẫn nằm ở primary, có thể được sao chép sau đó |

### 7.1. Causal consistency

```js
await client.withSession({ causalConsistency: true }, async (session) => {
  const orders = client.db('shop').collection('orders', {
    readConcern: { level: 'majority' }, writeConcern: { w: 'majority' },
  });
  await orders.insertOne({ _id: 'o1', total: 100 }, { session });
  const found = await orders.findOne({ _id: 'o1' }, { session, readPreference: 'secondary' });
});
```

Trong cùng session, lần đọc sau được đảm bảo thấy lần ghi trước, kể cả khi đọc ở secondary.

## 8. Chống ghi trùng bằng idempotency key

```js
await payments.createIndex({ idempotencyKey: 1 }, { unique: true });

try {
  await payments.insertOne({ idempotencyKey: key, amount, status: 'pending' });
} catch (e) {
  if (e.code === 11000) return payments.findOne({ idempotencyKey: key });   // đã xử lý
  throw e;
}
```

## 9. Optimistic concurrency

```js
const doc = await col.findOne({ _id });
const r = await col.updateOne(
  { _id, version: doc.version },
  { $set: { name: newName }, $inc: { version: 1 } },
);
if (r.matchedCount === 0) throw new ConflictError();   // người khác đã sửa
```

Không cần transaction và không giữ lock trong lúc người dùng đang chỉnh form. Mongoose có `optimisticConcurrency: true`.

## 10. Lỗi thường gặp

- ❌ Quên `{ session }`: thao tác chạy **ngoài** transaction.
- ❌ Gọi API ngoài trong transaction.
- ❌ Dùng transaction cho mọi thứ do schema chuẩn hoá quá mức.
- ❌ `w: 1` cho dữ liệu tiền.

## 11. Câu hỏi phỏng vấn

> [!question]- MongoDB có ACID không?
> Có ở mức một document. Multi-document transaction cung cấp ACID trên replica set và sharded cluster, chi phí cao hơn.

> [!question]- `w: majority` bảo vệ khỏi gì?
> Ghi đã xác nhận không bị rollback khi primary mới được bầu.

> [!question]- Phân biệt read concern và read preference?
> Concern là mức đảm bảo của dữ liệu, preference là chọn node để đọc.

## 12. Tham khảo

- [Transactions](https://www.mongodb.com/docs/manual/core/transactions/)
- [Production considerations](https://www.mongodb.com/docs/manual/core/transactions-production-consideration/)
- [Write concern](https://www.mongodb.com/docs/manual/reference/write-concern/)
- [Default read/write concerns](https://www.mongodb.com/docs/manual/reference/mongodb-defaults/)

---

← Bài trước: [Aggregation pipeline](05-aggregation-pipeline.md) · Bài tiếp: [Replica set và sharding](07-replica-set-sharding.md) →
