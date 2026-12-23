---
title: "Schema design: embed, reference và pattern"
status: done
---

# Schema design: embed, reference và pattern

> [!summary] Tóm tắt 30 giây
> - Thiết kế theo **truy vấn**: dữ liệu đọc cùng nhau thì nằm cùng nhau.
> - **Embed** khi quan hệ 1-1, 1-ít, đọc cùng cha. **Reference** khi tập con lớn, tăng vô hạn, dùng chung hoặc truy vấn độc lập.
> - Tránh **unbounded array** và document khổng lồ.
> - Dùng **schema validation** để giữ dữ liệu sạch.

## Mục lục

- [1. Quy trình](#1-quy-trình)
- [2. Embed hay reference](#2-embed-hay-reference)
- [3. Pattern hay dùng](#3-pattern-hay-dùng)
- [4. Schema validation](#4-schema-validation)
- [5. Toàn vẹn tham chiếu](#5-toàn-vẹn-tham-chiếu)
- [6. Ví dụ trọn vẹn: cửa hàng online](#6-ví-dụ-trọn-vẹn-cửa-hàng-online)
- [7. Đổi schema không downtime](#7-đổi-schema-không-downtime)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [10. Tham khảo](#10-tham-khảo)

## 1. Quy trình

1. Liệt kê các thao tác: đọc gì, ghi gì, tần suất, độ trễ cần.
2. Ước lượng số lượng và tốc độ tăng của mỗi quan hệ.
3. Chọn embed/reference, rồi chọn index.
4. Đo bằng `explain` với dữ liệu đủ lớn.

## 2. Embed hay reference

```js
// embed
{ _id: 1, customer: "An",
  items: [{ sku: "A1", name: "Bàn phím", price: 450000, qty: 1 }],
  shippingAddress: { city: "Đà Nẵng" } }

// reference
{ _id: 10, title: "Bài viết" }                    // posts
{ _id: 900, postId: 10, text: "...", at: ... }    // comments (index postId + at)
```

| Tiêu chí | Embed | Reference |
|---|---|---|
| Đọc | một lần | nhiều query hoặc `$lookup` |
| Ghi nhất quán | atomic trong một document | cần transaction nếu phải cùng lúc |
| Tập con lớn/tăng mãi | không hợp (16 MiB, ghi và đọc nặng) | hợp |
| Dữ liệu dùng chung nhiều nơi | trùng lặp | một nguồn |

```mermaid
flowchart TD
    Q{"Quan hệ bao nhiêu phần tử?"}
    Q -- "1-1 hoặc 1-ít" --> E["Embed"]
    Q -- "1-nhiều có giới hạn, đọc cùng cha" --> E
    Q -- "1-rất nhiều hoặc tăng mãi" --> R["Reference: con giữ id cha"]
    Q -- "n-n" --> N["Mảng id ở một phía, hoặc collection liên kết"]
```

Dữ liệu trong đơn hàng như giá và tên lúc mua **nên** copy vào đơn: đó là lịch sử, không phải trùng lặp thừa.

## 3. Pattern hay dùng

| Pattern | Vấn đề | Cách làm |
|---|---|---|
| **Extended reference** | `$lookup` chỉ để lấy vài field | copy vài field hay đọc (`customer: {_id, name}`) |
| **Subset** | mảng lớn nhưng chỉ cần phần mới nhất | giữ N phần tử trong cha, đầy đủ ở collection khác |
| **Computed** | tính lại tổng mỗi lần đọc | lưu `reviewCount`, `ratingSum`, cập nhật khi ghi |
| **Bucket** | hàng triệu bản ghi nhỏ (IoT, log) | gom theo thiết bị + khoảng thời gian, hoặc dùng time series collection |
| **Outlier** | vài document vượt xa mức thường | cờ `hasOverflow`, phần dư ra collection khác |
| **Attribute** | nhiều thuộc tính thưa cần index | `attrs: [{k, v}]` + index `{ "attrs.k": 1, "attrs.v": 1 }` |
| **Polymorphic** | nhiều loại chung collection | field `type` phân biệt, index partial theo loại |
| **Schema versioning** | đổi cấu trúc không downtime | field `schemaVersion`, app đọc được cả cũ lẫn mới, migrate dần |
| **Archive** | dữ liệu cũ làm nặng index | chuyển sang collection/storage lạnh |
| **Tree** | phân cấp | parent reference, hoặc mảng `ancestors`, hoặc materialized path |
| **Single collection** | nhiều loại liên quan đọc cùng nhau | chung collection, liên kết bằng reference |

```js
// computed + subset
db.products.updateOne({ _id: pid }, {
  $inc: { reviewCount: 1, ratingSum: 5 },
  $push: { latestReviews: { $each: [review], $slice: -5 } }
})
```

```js
// bucket
db.readings.updateOne(
  { sensorId: "s1", day: ISODate("2026-12-22"), count: { $lt: 500 } },
  { $push: { values: { t: new Date(), v: 25.4 } }, $inc: { count: 1 } },
  { upsert: true }
)
```

### 3.1. Time series collection

```js
db.createCollection("weather", {
  timeseries: { timeField: "ts", metaField: "sensor", granularity: "minutes" },
  expireAfterSeconds: 60 * 60 * 24 * 90
})
```

Server tự gom bucket và nén. Có hạn chế riêng (ví dụ không hỗ trợ change stream), kiểm tra trước khi dùng.

### 3.2. Các loại collection khác

- **Capped collection**: kích thước cố định, ghi đè bản cũ.
- **Clustered collection**: lưu theo thứ tự `_id`, bớt một index.
- **View** và on-demand materialized view (`$merge`).

## 4. Schema validation

```js
db.createCollection("users", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["email", "createdAt"],
      properties: {
        email: { bsonType: "string", pattern: "^.+@.+$" },
        age:   { bsonType: ["int", "long"], minimum: 0 },
        role:  { enum: ["admin", "user"] },
        createdAt: { bsonType: "date" }
      }
    }
  },
  validationLevel: "strict",
  validationAction: "error"
})
db.runCommand({ collMod: "users", validator: { /* ... */ }, validationLevel: "moderate" })
```

- `validationLevel`: `strict` (mọi insert/update), `moderate` (bỏ qua document cũ vốn không hợp lệ), `off`. **Từ 9.0** có thêm `constraint`, đảm bảo mọi document hiện có đều hợp lệ.
- `validationAction`: `error`, `warn`.
- Trong mongosh, số nguyên nhỏ có thể lưu thành double tuỳ cách nhập: khai báo `bsonType` cho đúng.

Validation ở DB và ở ứng dụng (Mongoose, class-validator) bổ sung nhau, không thay nhau.

## 5. Toàn vẹn tham chiếu

MongoDB **không có foreign key**. Ứng dụng phải tự: kiểm tra khi ghi, xử lý cascade (transaction hoặc job), và job đối soát. Khi cập nhật field đã copy (extended reference), dùng `updateMany` hoặc change stream, chấp nhận trễ.

## 6. Ví dụ trọn vẹn: cửa hàng online

Truy vấn cần phục vụ:

| Truy vấn | Tần suất | Cần |
|---|---|---|
| Xem trang sản phẩm | rất cao | thông tin, điểm trung bình, 5 review mới |
| Xem toàn bộ review | thấp | phân trang |
| Đặt hàng | vừa | trừ kho an toàn |
| Lịch sử đơn của tôi | vừa | đơn mới nhất trước |

```js
// products
{ _id: "A1", name: "Bàn phím", price: Decimal128("450000"), stock: 20,
  attrs: [ { k: "switch", v: "brown" }, { k: "layout", v: "75%" } ],
  reviewCount: 2, ratingSum: 9,
  latestReviews: [ { user: "An", rating: 5, at: ISODate("2026-12-20") } ],
  schemaVersion: 1 }

// reviews
{ _id: ObjectId(), productId: "A1", userId: ObjectId(), rating: 5, text: "Ổn", at: ISODate() }

// orders
{ _id: ObjectId(), userId: ObjectId(), status: "paid",
  items: [ { productId: "A1", name: "Bàn phím", price: Decimal128("450000"), qty: 1 } ],
  total: Decimal128("450000"), createdAt: ISODate() }
```

```js
db.reviews.createIndex({ productId: 1, at: -1 })
db.orders.createIndex({ userId: 1, createdAt: -1 })
db.products.createIndex({ "attrs.k": 1, "attrs.v": 1 })
```

Lý do:

- Trang sản phẩm đọc **một document**.
- `reviews` tách riêng vì tăng không giới hạn.
- `items` embed và **chụp lại giá**, đơn cũ không đổi khi giá đổi.
- Trừ kho dùng update có điều kiện `{ stock: { $gte: qty } }`, nhiều sản phẩm thì transaction.

### 6.1. Quan hệ n-n

```js
// students: { _id, name, courseIds: [ ... ] }      số khóa mỗi người có giới hạn
db.students.find({ courseIds: courseId })            // cần index { courseIds: 1 }
db.courses.find({ _id: { $in: student.courseIds } })

// quan hệ có thuộc tính riêng (điểm, ngày ghi danh): collection enrollments
db.enrollments.createIndex({ studentId: 1, courseId: 1 }, { unique: true })
```

Đặt mảng id ở **phía có số lượng nhỏ và bị chặn**. Một khóa học có 100.000 học viên thì không giữ `studentIds` trong course.

## 7. Đổi schema không downtime

1. Code mới **đọc được cả hai** dạng.
2. Code mới **ghi dạng mới** (kèm `schemaVersion`).
3. Backfill theo lô ở nền.
4. Siết validator, gỡ code đọc dạng cũ.

```js
db.users.updateMany(
  { schemaVersion: { $exists: false } },
  [ { $set: { fullName: { $concat: ["$firstName", " ", "$lastName"] }, schemaVersion: 2 } },
    { $unset: ["firstName", "lastName"] } ]
)
```

Lệnh trên chạy một lượt. Collection lớn thì chia lô theo dải `_id` và theo dõi replication lag.

## 8. Lỗi thường gặp

- ❌ Mỗi bảng SQL thành một collection rồi join.
- ❌ Embed tất cả vào user (orders, logs...).
- ❌ Đặt dữ liệu làm tên field (`{ "2026-12-22": 5 }`): không index được. ✅ `[{ date, value }]`.
- ❌ Một database cho hàng chục nghìn collection (một collection mỗi user).
- ❌ Không có kế hoạch migrate khi đổi schema.

## 9. Câu hỏi phỏng vấn

> [!question]- Thiết kế comment cho blog thế nào?
> Collection `comments` riêng với `postId`, index `{ postId: 1, createdAt: -1 }`. Trong post giữ `commentCount` và vài comment mới nhất nếu trang danh sách cần.

> [!question]- Denormalize thì cập nhật ra sao?
> Chỉ copy field ít đổi. Khi đổi thì cập nhật nền (job hoặc change stream), chấp nhận eventual consistency, hoặc transaction nếu phải đồng bộ ngay.

> [!question]- Khi document gần 16 MiB?
> Đó là dấu hiệu sai thiết kế: tách mảng sang collection khác.

## 10. Tham khảo

- [Data modeling](https://www.mongodb.com/docs/manual/data-modeling/)
- [Design patterns](https://www.mongodb.com/docs/manual/data-modeling/design-patterns/)
- [Schema validation](https://www.mongodb.com/docs/manual/core/schema-validation/)

---

← Bài trước: [CRUD và query operator](02-crud-query-operators.md) · Bài tiếp: [Index và explain](04-indexes-explain.md) →
