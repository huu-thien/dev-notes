---
title: "CRUD và query operator"
status: done
---

# CRUD và query operator

> [!summary] Tóm tắt 30 giây
> - `insertOne/Many`, `find/findOne`, `updateOne/Many`, `replaceOne`, `deleteOne/Many`, `bulkWrite`.
> - Ghi trên **một document là atomic**, kể cả nhiều field và mảng lồng.
> - Update dùng operator (`$set`, `$inc`, `$push`). Muốn kiểm tra điều kiện an toàn thì đưa điều kiện **vào filter**.

## Mục lục

- [1. Create](#1-create)
- [2. Read](#2-read)
- [3. Query operator](#3-query-operator)
- [4. Update](#4-update)
- [5. Delete và soft delete](#5-delete-và-soft-delete)
- [6. bulkWrite](#6-bulkwrite)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [9. Tham khảo](#9-tham-khảo)

Lệnh viết cho `mongosh`, chưa chạy.

## 1. Create

```js
db.products.insertOne({ sku: "A1", name: "Bàn phím", price: 450000, stock: 20, tags: ["pc"] })
// { acknowledged: true, insertedId: ObjectId("...") }

db.products.insertMany(
  [{ sku: "A2", name: "Chuột", price: 200000, stock: 0 },
   { sku: "A3", name: "Màn hình", price: 3200000, stock: 5 }],
  { ordered: false }
)
```

`ordered: true` (mặc định) dừng ở lỗi đầu tiên. `ordered: false` chèn tiếp các document còn lại. Trùng unique index trả lỗi `E11000`.

## 2. Read

```js
db.products.find({ price: { $gte: 300000 } }, { name: 1, price: 1, _id: 0 })
  .sort({ price: -1, _id: 1 })
  .skip(0)
  .limit(20)

db.products.findOne({ sku: "A1" })
db.products.countDocuments({ stock: { $gt: 0 } })   // đếm chính xác theo filter
db.products.estimatedDocumentCount()                // nhanh, theo metadata
db.products.distinct("tags")
```

- **Projection**: `1` là lấy, `0` là bỏ, không trộn (trừ `_id`).
- `find` trả **cursor**, lấy theo lô (lô đầu 101 document, sau đó `getMore`).
- Không `sort` thì thứ tự **không được đảm bảo**.

### 2.1. Phân trang

```js
// offset: skip(n) vẫn phải đi qua n bản ghi, trang càng sâu càng chậm
db.posts.find().sort({ createdAt: -1 }).skip(100000).limit(20)

// keyset (cursor-based): cần index { createdAt: -1, _id: -1 }
db.posts.find({
  $or: [
    { createdAt: { $lt: lastCreatedAt } },
    { createdAt: lastCreatedAt, _id: { $lt: lastId } }
  ]
}).sort({ createdAt: -1, _id: -1 }).limit(20)
```

## 3. Query operator

| Nhóm | Operator |
|---|---|
| So sánh | `$eq $ne $gt $gte $lt $lte $in $nin` |
| Logic | `$and $or $nor $not` |
| Element | `$exists $type` |
| Evaluation | `$expr $regex $mod $jsonSchema $text $where` |
| Array | `$all $elemMatch $size` |
| Geo | `$near $geoWithin $geoIntersects` |

```js
db.products.find({ price: { $gte: 100000, $lte: 500000 } })
db.products.find({ sku: { $in: ["A1", "A2"] } })
db.products.find({ $or: [{ stock: 0 }, { price: { $gt: 1000000 } }] })
db.users.find({ "address.city": "Hà Nội" })            // field lồng: dot notation
db.users.find({ deletedAt: { $exists: false } })
db.orders.find({ $expr: { $gt: ["$paid", "$total"] } }) // so hai field
```

`{ field: null }` khớp cả document **không có** field. Cần phân biệt thì dùng `$exists` hoặc `$type: "null"`.

`$where` và `$function` chạy JavaScript phía server: chậm, rủi ro. MongoDB 9.0 bỏ trạng thái deprecated của chúng và chạy trong sandbox WebAssembly, nhưng vẫn nên ưu tiên operator gốc và tắt scripting nếu không dùng.

### 3.1. Mảng

```js
// order: { items: [ {sku:"A1", qty:5}, {sku:"A2", qty:1} ] }
db.orders.find({ "items.sku": "A1", "items.qty": 1 })
// khớp dù hai điều kiện thuộc HAI phần tử khác nhau

db.orders.find({ items: { $elemMatch: { sku: "A1", qty: 1 } } })
// cùng MỘT phần tử: không khớp document trên

db.products.find({ tags: { $all: ["pc", "usb"] } })
db.products.find({ tags: { $size: 2 } })
```

### 3.2. Regex và text

```js
db.users.find({ email: /^an\./ })          // neo đầu, phân biệt hoa thường: dùng index hiệu quả
db.users.find({ name: /an/i })             // phải quét rộng
```

So không phân biệt hoa thường thì dùng **collation** trên index. Full-text nghiêm túc dùng MongoDB Search (`$search`).

## 4. Update

```js
db.products.updateOne(
  { sku: "A1" },
  { $set: { price: 420000 }, $inc: { stock: -1 }, $currentDate: { updatedAt: true } }
)
// { acknowledged: true, matchedCount: 1, modifiedCount: 1 }
```

| Operator | Tác dụng |
|---|---|
| `$set`, `$unset` | đặt, xoá field |
| `$inc`, `$mul` | cộng, nhân |
| `$min`, `$max` | chỉ cập nhật nếu nhỏ/lớn hơn |
| `$rename` | đổi tên field |
| `$setOnInsert` | chỉ áp dụng khi upsert tạo mới |
| `$push`, `$addToSet` | thêm vào mảng (không trùng) |
| `$pull`, `$pop` | xoá khỏi mảng |

```js
db.posts.updateOne({ _id: id }, {
  $push: { recentComments: { $each: [c], $sort: { at: -1 }, $slice: 10 } }  // giữ 10 mới nhất
})

db.orders.updateOne(
  { _id: id },
  { $set: { "items.$[i].status": "shipped" } },
  { arrayFilters: [{ "i.sku": "A1" }] }
)
```

`items.$` sửa phần tử **đầu tiên** khớp filter, `items.$[]` mọi phần tử, `items.$[id]` theo `arrayFilters`.

### 4.1. Điều kiện trong filter để tránh race

```js
// ❌ đọc stock, kiểm tra ở app, rồi ghi: hai request cùng trừ
// ✅ một thao tác atomic
const r = db.products.updateOne({ sku: "A1", stock: { $gte: 2 } }, { $inc: { stock: -2 } })
// r.modifiedCount === 0 nghĩa là hết hàng
```

**Optimistic locking**: filter `{ _id, version: 3 }` và `$inc: { version: 1 }`.

### 4.2. Upsert, findOneAndUpdate, pipeline update

```js
db.counters.findOneAndUpdate(
  { _id: "invoice" },
  { $inc: { seq: 1 } },
  { upsert: true, returnDocument: "after" }
)

// update bằng pipeline: tính từ field khác
db.orders.updateMany({}, [
  { $set: { total: { $sum: { $map: { input: "$items", as: "i", in: { $multiply: ["$$i.qty", "$$i.price"] } } } } } }
])
```

Upsert đồng thời có thể tạo trùng nếu filter không được **unique index** bảo vệ.

`replaceOne` thay **toàn bộ** document (trừ `_id`): field không truyền sẽ mất.

## 5. Delete và soft delete

```js
db.sessions.deleteMany({ expiresAt: { $lt: new Date() } })
db.users.updateOne({ _id: id }, { $set: { deletedAt: new Date() } })
```

Tự xoá theo thời gian thì dùng TTL index. Xoá hàng loạt nên chia lô để tránh dồn oplog.

## 6. bulkWrite

```js
db.products.bulkWrite([
  { updateOne: { filter: { sku: "A1" }, update: { $inc: { stock: 10 } } } },
  { insertOne: { document: { sku: "A9", stock: 1 } } },
  { deleteOne: { filter: { sku: "A2" } } }
], { ordered: false })
```

Giảm round trip. Không tự atomic cả lô (muốn vậy phải dùng transaction).

## 7. Lỗi thường gặp

- ❌ `updateOne({sku}, { price: 1 })` không có operator: driver báo lỗi ✅ dùng `$set`.
- ❌ `deleteMany({})` do filter rỗng vì biến `undefined` → ✅ validate trước.
- ❌ Truyền thẳng body request vào filter (`{ password: { $ne: null } }` bypass đăng nhập) → ✅ validate kiểu.
- ❌ Lọc ở app sau khi `find` cả collection.

## 8. Câu hỏi phỏng vấn

> [!question]- Update một document có atomic không?
> Có, toàn bộ thay đổi trên một document là atomic. `updateMany` thì atomic từng document, không phải cả tập.

> [!question]- `$elemMatch` để làm gì?
> Bắt nhiều điều kiện cùng thoả trên một phần tử mảng.

> [!question]- Vì sao skip lớn chậm?
> Server phải duyệt qua rồi bỏ từng bản ghi. Dùng keyset pagination.

## 9. Tham khảo

- [CRUD operations](https://www.mongodb.com/docs/manual/crud/)
- [Query operators](https://www.mongodb.com/docs/manual/reference/mql/query-predicates/)
- [Update operators](https://www.mongodb.com/docs/manual/reference/mql/update/)

---

← Bài trước: [MongoDB: tổng quan và document model](01-mongodb-basic.md) · Bài tiếp: [Schema design: embed, reference và pattern](03-schema-design.md) →
