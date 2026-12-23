---
title: "Index và explain"
status: done
---

# Index và explain

> [!summary] Tóm tắt 30 giây
> - Index là B-tree giúp khỏi quét cả collection. Đổi lại: ghi chậm hơn, tốn RAM và đĩa.
> - Index ghép theo quy tắc **ESR**: Equality → Sort → Range.
> - Kiểm tra bằng `explain("executionStats")`: so `nReturned` với `totalKeysExamined`, `totalDocsExamined`.

## Mục lục

- [1. Loại index](#1-loại-index)
- [2. Index ghép, prefix và ESR](#2-index-ghép-prefix-và-esr)
- [3. Covered query](#3-covered-query)
- [4. explain](#4-explain)
- [5. Tìm query chậm](#5-tìm-query-chậm)
- [6. Ví dụ tối ưu từng bước](#6-ví-dụ-tối-ưu-từng-bước)
- [7. `$or`, `$ne` và index](#7-or-ne-và-index)
- [8. Quản lý index an toàn](#8-quản-lý-index-an-toàn)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [11. Tham khảo](#11-tham-khảo)

## 1. Loại index

| Loại | Ví dụ | Ghi chú |
|---|---|---|
| Single field | `{ email: 1 }` | `_id` có sẵn |
| Compound | `{ userId: 1, createdAt: -1 }` | tối đa 32 field |
| Multikey | index trên field mảng | một entry mỗi phần tử. Tối đa một field mảng trong index ghép cho mỗi document |
| Text | `{ title: "text" }` | một text index mỗi collection. Search nâng cao dùng `$search` |
| Geospatial | `2dsphere` | |
| Hashed | `{ userId: "hashed" }` | cho hashed sharding, không hỗ trợ range |
| Wildcard | `{ "attrs.$**": 1 }` | field động |
| Clustered | khi tạo collection | theo `_id` |
| Search / Vector | `createSearchIndex` | do tiến trình `mongot` quản lý |

| Thuộc tính | Tác dụng |
|---|---|
| `unique: true` | chặn trùng |
| `partialFilterExpression` | chỉ index document thoả điều kiện |
| `sparse: true` | bỏ document thiếu field (partial linh hoạt hơn) |
| `expireAfterSeconds` | **TTL index** tự xoá |
| `hidden: true` | ẩn khỏi planner để thử trước khi xoá |
| `collation` | so sánh theo ngôn ngữ, không phân biệt hoa thường |

Tối đa 64 index mỗi collection.

```js
db.users.createIndex({ email: 1 }, { unique: true, collation: { locale: "en", strength: 2 } })
db.orders.createIndex({ userId: 1, createdAt: -1 }, { partialFilterExpression: { status: "open" } })
db.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
db.users.getIndexes()
db.users.hideIndex("email_1")
db.users.dropIndex("email_1")
```

TTL: field phải là Date (hoặc mảng Date). Monitor chạy định kỳ (khoảng 60 giây) nên xoá không đúng từng giây.

Query muốn dùng partial index phải chứa điều kiện bao hàm điều kiện của index. Muốn dùng collation index thì query phải chỉ định cùng collation.

Từ 4.2 tuỳ chọn `background` không còn tác dụng: build index chỉ khoá độc quyền lúc đầu và cuối. Build trên collection lớn vẫn tốn tài nguyên, chọn giờ thấp điểm.

## 2. Index ghép, prefix và ESR

Index `{ a: 1, b: 1, c: 1 }` phục vụ query trên `a`, `a,b`, `a,b,c` (prefix). Query chỉ có `b` thường không tận dụng được.

```js
db.movies.find({ directors: "David Lynch", runtime: { $lt: 130 } }).sort({ year: 1 })
db.movies.createIndex({ directors: 1, year: 1, runtime: 1 })   // E, S, R
```

- **E**quality trước, **S**ort, rồi **R**ange. Nếu range rất chọn lọc, đặt R trước S (ERS) để sort ít bản ghi.
- `$ne`, `$nin`, `$regex` tính là range.
- `$in` đi cùng sort: dưới 201 phần tử được coi như equality (merge sort), từ 201 trở lên như range (ngưỡng nội bộ, có thể đổi).
- Sort ngược hoàn toàn vẫn dùng được index (`{a:1,b:-1}` phục vụ `{a:-1,b:1}`), nhưng không phục vụ `{a:1,b:1}`.

## 3. Covered query

```js
db.users.createIndex({ email: 1, name: 1 })
db.users.find({ email: "a@example.com" }, { _id: 0, email: 1, name: 1 })
```

Mọi field cần đều ở index nên không phải đọc document: trong explain có `IXSCAN` mà **không** có `FETCH` phía trên, `totalDocsExamined: 0`.

## 4. explain

```js
db.orders.find({ userId: 42 }).sort({ createdAt: -1 }).limit(10).explain("executionStats")
```

Ba mức: `queryPlanner` (mặc định), `executionStats`, `allPlansExecution`.

Minh hoạ rút gọn (không phải output thật):

```js
{
  queryPlanner: { winningPlan: { stage: "LIMIT", inputStage: {
      stage: "FETCH", inputStage: { stage: "IXSCAN", keyPattern: { userId: 1, createdAt: -1 } } } },
    rejectedPlans: [] },
  executionStats: { nReturned: 10, totalKeysExamined: 10, totalDocsExamined: 10, executionTimeMillis: 0 }
}
```

| Stage | Nghĩa |
|---|---|
| `COLLSCAN` | quét cả collection |
| `IXSCAN` | quét index |
| `FETCH` | lấy document |
| `SORT` | sort trong bộ nhớ (index không cung cấp thứ tự) |
| `EXPRESS_IXSCAN`... | đường tắt cho truy vấn đơn giản (từ 8.0) |
| `SHARD_MERGE`, `SHARDING_FILTER` | gộp kết quả shard, lọc orphan |

Với slot-based engine (SBE), cây plan nằm dưới `winningPlan.queryPlan`.

| Dấu hiệu | Chẩn đoán |
|---|---|
| `COLLSCAN` trên collection lớn | thiếu index |
| `totalDocsExamined` ≫ `nReturned` | index kém chọn lọc hoặc sai thứ tự field |
| `totalKeysExamined` ≫ `nReturned` | range đặt trước equality |
| có `SORT` | thêm field sort vào index |

`db.collection.find().hint({...})` ép index để so sánh. Query planner chọn plan bằng cách chạy thử các ứng viên rồi cache lại.

## 5. Tìm query chậm

```js
db.setProfilingLevel(1, { slowms: 100 })
db.system.profile.find().sort({ ts: -1 }).limit(5)
db.currentOp({ secs_running: { $gt: 5 } })
db.killOp(opid)
db.orders.aggregate([{ $indexStats: {} }])     // index nào không được dùng
```

Atlas có Query Profiler và Performance Advisor. MongoDB 8.0+ có **query settings** để gắn index hint hoặc chặn một query shape ở server, 9.0 cho đặt thêm `maxTimeMS` theo shape.

Index và working set nên nằm vừa trong RAM (WiredTiger cache).

## 6. Ví dụ tối ưu từng bước

Query: đơn đã thanh toán của một user trong tháng, mới nhất trước.

```js
db.orders.find({ userId: 42, status: "paid", total: { $gte: 100 } })
  .sort({ createdAt: -1 }).limit(20)
```

| Index thử | Plan dự kiến | Vấn đề |
|---|---|---|
| không có | `COLLSCAN` + `SORT` | đọc cả collection |
| `{ userId: 1 }` | `IXSCAN` + `FETCH` + `SORT` | đọc mọi đơn của user rồi lọc và sort |
| `{ userId: 1, total: 1, createdAt: -1 }` | `IXSCAN` + `SORT` | range trước sort nên phải sort lại |
| `{ userId: 1, status: 1, createdAt: -1, total: 1 }` | `IXSCAN` + `FETCH`, không `SORT` | đúng ESR |

Nếu mọi query đều chỉ quan tâm `status: "paid"`, partial index nhỏ hơn:

```js
db.orders.createIndex({ userId: 1, createdAt: -1 }, { partialFilterExpression: { status: "paid" } })
```

## 7. `$or`, `$ne` và index

- `$or`: **mỗi nhánh** cần index riêng, chỉ một nhánh thiếu là `COLLSCAN`.
- `$ne`, `$nin`, `$exists: false` thường chọn lọc kém, index giúp ít.
- `$in` trên một field thường tốt hơn `$or` nhiều nhánh cùng field.
- Planner có thể giao hai index (index intersection) nhưng một compound index đúng gần như luôn tốt hơn.

## 8. Quản lý index an toàn

1. Xem `$indexStats` trên **mọi node** (số liệu riêng từng node, reset khi restart).
2. `hideIndex` index nghi thừa, theo dõi vài ngày.
3. Không có vấn đề thì `dropIndex`, có vấn đề thì `unhideIndex` (tức thì).

```js
db.orders.aggregate([{ $indexStats: {} }])
db.orders.stats().indexSizes
db.currentOp({ "command.createIndexes": { $exists: true } })   // theo dõi index đang build
```

## 9. Lỗi thường gặp

- ❌ Index mọi field "cho chắc".
- ❌ Giữ cả `{a:1}` lẫn `{a:1,b:1}` (index đầu thừa).
- ❌ Đặt range trước equality.
- ❌ Regex không neo đầu hoặc `/i` rồi mong dùng index tốt.
- ❌ Kiểm tra trên dữ liệu dev vài chục bản ghi.

## 10. Câu hỏi phỏng vấn

> [!question]- ESR là gì?
> Thứ tự field trong index ghép: equality, sort, range. Giúp thu hẹp nhanh và khỏi sort trong bộ nhớ.

> [!question]- Query chậm thì làm gì?
> Profiler/slow log tìm query, `explain("executionStats")`, so số examined với returned, chỉnh index hoặc query hoặc schema, đo lại.

> [!question]- Multikey index là gì?
> Index trên mảng, mỗi phần tử một entry. Mảng lớn làm index phình.

## 11. Tham khảo

- [Indexes](https://www.mongodb.com/docs/manual/indexes/)
- [ESR guideline](https://www.mongodb.com/docs/manual/tutorial/equality-sort-range-guideline/)
- [Explain results](https://www.mongodb.com/docs/manual/reference/explain-results/)

---

← Bài trước: [Schema design: embed, reference và pattern](03-schema-design.md) · Bài tiếp: [Aggregation pipeline](05-aggregation-pipeline.md) →
