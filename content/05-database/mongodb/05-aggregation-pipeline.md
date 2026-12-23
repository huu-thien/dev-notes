---
title: "Aggregation pipeline"
status: done
---

# Aggregation pipeline

> [!summary] Tóm tắt 30 giây
> - Document đi qua một chuỗi **stage**, đầu ra stage trước là đầu vào stage sau.
> - Đặt `$match` và `$sort` **sớm** để dùng được index.
> - Mỗi stage có giới hạn bộ nhớ 100 MB, vượt thì ghi tạm ra đĩa (`allowDiskUse`). Kết quả mỗi document vẫn ≤ 16 MiB.

## Mục lục

- [1. Mô hình](#1-mô-hình)
- [2. Ví dụ: doanh thu theo sản phẩm](#2-ví-dụ-doanh-thu-theo-sản-phẩm)
- [3. $lookup](#3-lookup)
- [4. $facet: danh sách kèm tổng](#4-facet-danh-sách-kèm-tổng)
- [5. Window function và materialized view](#5-window-function-và-materialized-view)
- [6. Biểu thức hay dùng](#6-biểu-thức-hay-dùng)
- [7. Hiệu năng](#7-hiệu-năng)
- [8. Ví dụ: top 3 sản phẩm mỗi danh mục](#8-ví-dụ-top-3-sản-phẩm-mỗi-danh-mục)
- [9. Nhiều chỉ số trong một lượt](#9-nhiều-chỉ-số-trong-một-lượt)
- [10. Đọc explain của pipeline](#10-đọc-explain-của-pipeline)
- [11. Lỗi thường gặp](#11-lỗi-thường-gặp)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)
- [13. Tham khảo](#13-tham-khảo)

## 1. Mô hình

```mermaid
flowchart LR
    C["orders"] --> M["$match"] --> U["$unwind"] --> G["$group"] --> S["$sort"] --> L["$limit"] --> R["kết quả"]
```

| Stage | Tương tự SQL | Ghi chú |
|---|---|---|
| `$match` | `WHERE` / `HAVING` | dùng index nếu ở đầu |
| `$project`, `$addFields`/`$set`, `$unset` | `SELECT` | |
| `$group` | `GROUP BY` | `$sum $avg $min $max $first $last $push $addToSet $top $topN` |
| `$sort`, `$limit`, `$skip` | `ORDER BY`, `LIMIT` | `$sort` + `$limit` chỉ giữ top N trong bộ nhớ |
| `$unwind` | | tách mảng thành nhiều document |
| `$lookup` | `LEFT JOIN` | |
| `$facet` | nhiều query một lần | sub-pipeline không dùng index |
| `$count`, `$bucket`, `$bucketAuto`, `$sortByCount` | | |
| `$setWindowFields` | window function | từ 5.0 |
| `$unionWith` | `UNION ALL` | |
| `$graphLookup` | recursive CTE | |
| `$densify`, `$fill` | lấp khoảng trống | |
| `$merge`, `$out` | `INSERT ... SELECT` | stage cuối |

## 2. Ví dụ: doanh thu theo sản phẩm

Dữ liệu:

```js
db.orders.insertMany([
  { status: "paid", createdAt: ISODate("2026-12-01"), items: [{ sku: "A1", qty: 2, price: 100 }, { sku: "A2", qty: 1, price: 50 }] },
  { status: "paid", createdAt: ISODate("2026-12-02"), items: [{ sku: "A1", qty: 1, price: 100 }] },
  { status: "cancelled", createdAt: ISODate("2026-12-02"), items: [{ sku: "A2", qty: 9, price: 50 }] }
])
```

```js
db.orders.aggregate([
  { $match: { status: "paid", createdAt: { $gte: ISODate("2026-12-01") } } },
  { $unwind: "$items" },
  { $group: {
      _id: "$items.sku",
      qty: { $sum: "$items.qty" },
      revenue: { $sum: { $multiply: ["$items.qty", "$items.price"] } }
  } },
  { $sort: { revenue: -1 } }
])
```

Kết quả tính tay từ dữ liệu trên (chưa chạy trên server):

```js
{ _id: "A1", qty: 3, revenue: 300 }
{ _id: "A2", qty: 1, revenue: 50 }
```

Index phục vụ `$match`: `{ status: 1, createdAt: 1 }`.

## 3. $lookup

```js
db.orders.aggregate([
  { $match: { status: "paid" } },
  { $lookup: { from: "users", localField: "userId", foreignField: "_id", as: "user" } },
  { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } }   // giữ đơn không tìm thấy user
])

// có sub-pipeline
{ $lookup: {
    from: "comments", localField: "_id", foreignField: "postId",
    pipeline: [ { $sort: { at: -1 } }, { $limit: 3 } ],
    as: "latest" } }
```

`foreignField` phải có index, nếu không mỗi document cha quét collection con. Lọc và `$limit` **trước** `$lookup`.

## 4. $facet: danh sách kèm tổng

```js
db.products.aggregate([
  { $match: { category: "pc" } },
  { $facet: {
      items: [ { $sort: { price: 1 } }, { $skip: 0 }, { $limit: 20 } ],
      total: [ { $count: "n" } ]
  } }
])
```

Kết quả nằm trong một document, chịu giới hạn 16 MiB.

## 5. Window function và materialized view

```js
db.sales.aggregate([
  { $setWindowFields: {
      partitionBy: "$store", sortBy: { day: 1 },
      output: {
        running: { $sum: "$amount", window: { documents: ["unbounded", "current"] } },
        rank: { $denseRank: {} }
      }
  } }
])

db.orders.aggregate([
  { $match: { status: "paid" } },
  { $group: { _id: { $dateTrunc: { date: "$createdAt", unit: "day", timezone: "Asia/Ho_Chi_Minh" } }, n: { $sum: 1 } } },
  { $merge: { into: "daily_stats", on: "_id", whenMatched: "replace", whenNotMatched: "insert" } }
])
```

Báo cáo theo ngày luôn chỉ định `timezone`.

## 6. Biểu thức hay dùng

`$cond`, `$switch`, `$ifNull`, `$map`, `$filter`, `$reduce`, `$size`, `$concat`, `$dateTrunc`, `$dateDiff`, `$toString`, `$convert`, `$mergeObjects`.

```js
{ $set: {
    tier: { $switch: { branches: [ { case: { $gte: ["$total", 1000] }, then: "gold" } ], default: "normal" } },
    bigItems: { $filter: { input: "$items", as: "i", cond: { $gt: ["$$i.qty", 1] } } }
} }
```

## 7. Hiệu năng

- Server tự tối ưu một phần (đẩy `$match` lên trước, gộp `$sort`+`$limit`), nhưng đừng dựa hẳn vào đó.
- `$group`, `$sort` không index phải gom toàn bộ input.
- Giới hạn 100 MB mỗi stage. `allowDiskUseByDefault` (từ 6.0) cho ghi đĩa. **Từ 9.0** còn có trần bộ nhớ theo từng operation (mặc định lớn hơn trong 1 GB hoặc 20% RAM).
- Trên sharded cluster, `$match` theo shard key chỉ chạy ở shard liên quan.
- `db.orders.explain("executionStats").aggregate([...])`.
- Báo cáo nặng: đọc từ secondary riêng hoặc đẩy sang kho phân tích.

`mapReduce` đã deprecated: dùng aggregation.

## 8. Ví dụ: top 3 sản phẩm mỗi danh mục

```js
db.sales.aggregate([
  { $group: { _id: { cat: "$category", sku: "$sku" }, revenue: { $sum: "$amount" } } },
  { $group: {
      _id: "$_id.cat",
      top: { $topN: { n: 3, sortBy: { revenue: -1 }, output: { sku: "$_id.sku", revenue: "$revenue" } } }
  } }
])
```

`$topN` (từ 5.2) chỉ giữ N phần tử mỗi nhóm, rẻ hơn `$sort` rồi `$push` rồi `$slice`.

## 9. Nhiều chỉ số trong một lượt

```js
db.orders.aggregate([
  { $match: { createdAt: { $gte: ISODate("2026-12-01"), $lt: ISODate("2027-01-01") } } },
  { $group: {
      _id: null,
      total: { $sum: 1 },
      paid: { $sum: { $cond: [{ $eq: ["$status", "paid"] }, 1, 0] } },
      revenue: { $sum: { $cond: [{ $eq: ["$status", "paid"] }, "$total", 0] } }
  } },
  { $set: { paidRate: { $cond: [{ $eq: ["$total", 0] }, 0, { $divide: ["$paid", "$total"] }] } } }
])
```

Input rỗng thì `$group` với `_id: null` **không trả document nào**: ứng dụng phải tự coi là 0.

## 10. Đọc explain của pipeline

```js
db.orders.explain("executionStats").aggregate([ { $match: { status: "paid" } }, { $group: { _id: "$userId" } } ])
```

- `$cursor` (hoặc `queryPlanner` khi pipeline được tối ưu toàn bộ) cho biết phần đọc dữ liệu có dùng `IXSCAN` không.
- `$sort` theo field có index, đứng trước `$group` dùng `$first`, có thể được tối ưu thành `DISTINCT_SCAN`.
- Sharded: xem phần nào chạy ở shard, phần nào gộp ở `mongos` hoặc một shard.

## 11. Lỗi thường gặp

- ❌ `$unwind` rồi mới `$match` trên field cấp cha.
- ❌ `$project` sớm chỉ để "giảm field": optimizer đã làm, lại dễ bỏ mất field cần.
- ❌ `$push` gom mọi document vào một nhóm → vượt 16 MiB.
- ❌ `$out` vào collection đang dùng (nó thay thế toàn bộ).

## 12. Câu hỏi phỏng vấn

> [!question]- Tối ưu pipeline chậm thế nào?
> `$match`/`$sort` đầu pipeline có index, giảm dữ liệu trước `$unwind`/`$lookup`/`$group`, index `foreignField`, tính sẵn bằng `$merge`.

> [!question]- `$match` trước và sau `$group` khác gì?
> Trước là lọc document (`WHERE`, dùng index), sau là lọc nhóm (`HAVING`).

## 13. Tham khảo

- [Aggregation pipeline](https://www.mongodb.com/docs/manual/core/aggregation-pipeline/)
- [Aggregation stages](https://www.mongodb.com/docs/manual/reference/mql/aggregation-stages/)
- [Pipeline optimization](https://www.mongodb.com/docs/manual/core/aggregation-pipeline-optimization/)

---

← Bài trước: [Index và explain](04-indexes-explain.md) · Bài tiếp: [Transaction, read concern, write concern](06-transactions-consistency.md) →
