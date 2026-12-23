---
title: "Node.js driver và Mongoose"
status: done
---

# Node.js driver và Mongoose

> [!summary] Tóm tắt 30 giây
> - Driver chính thức `mongodb` (dòng **7.x**, 12/2026 là 7.10) và ODM **Mongoose** (dòng **9.x**). Cả hai cần **Node ≥ 20.19**.
> - Tạo **một** `MongoClient` cho cả ứng dụng, nó tự quản connection pool.
> - Mongoose thêm schema, validation, middleware, populate. Dùng `lean()` cho đường đọc.
> - Code trong bài **chưa chạy**.

## Mục lục

- [1. Driver](#1-driver)
- [2. Mongoose](#2-mongoose)
- [3. NestJS](#3-nestjs)
- [4. Driver hay Mongoose](#4-driver-hay-mongoose)
- [5. Xử lý lỗi](#5-xử-lý-lỗi)
- [6. Model hoá thêm với Mongoose](#6-model-hoá-thêm-với-mongoose)
- [7. Transaction với Mongoose](#7-transaction-với-mongoose)
- [8. Test](#8-test)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [11. Tham khảo](#11-tham-khảo)

## 1. Driver

```text
npm install mongodb
```

```js
import { MongoClient, ObjectId } from 'mongodb';

const client = new MongoClient(process.env.MONGODB_URI, {
  maxPoolSize: 20,                 // mặc định 100
  serverSelectionTimeoutMS: 5000,  // mặc định 30000
});
await client.connect();
const users = client.db('shop').collection('users');

const { insertedId } = await users.insertOne({ name: 'An', createdAt: new Date() });
const one = await users.findOne({ _id: new ObjectId(insertedId) });
for await (const u of users.find({}, { projection: { name: 1 } }).batchSize(500)) {
  console.log(u.name);
}
process.on('SIGTERM', async () => { await client.close(); process.exit(0); });
```

- Dùng `for await` cho tập lớn thay vì `toArray()`.
- TypeScript: `db.collection<User>('users')`.
- Số kết nối tối đa tới server ≈ số instance × `maxPoolSize`.
- Serverless: khởi tạo client ngoài handler để tái sử dụng.

## 2. Mongoose

```js
import mongoose from 'mongoose';
const { Schema, model } = mongoose;

const userSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, maxlength: 100 },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  teamId: { type: Schema.Types.ObjectId, ref: 'Team', index: true },
}, { timestamps: true, optimisticConcurrency: true });

userSchema.pre('save', async function () {   // Mongoose 9: không còn next()
  if (!this.isModified('email')) return;
});

export const User = model('User', userSchema);
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
```

- `unique` là khai báo **index**, không phải validator. Trùng thì lỗi `E11000`.
- `autoIndex: false` ở production, tạo index bằng migration hoặc `syncIndexes()` có kiểm soát (nó **xoá** index không khai báo trong schema).

```js
await User.create({ email: 'an@example.com', name: 'An' });
const list = await User.find({ role: 'user' }).select('name email').limit(20).lean();
await User.findByIdAndUpdate(id, { $set: { name: 'B' } }, { returnDocument: 'after', runValidators: true });
const withTeam = await User.findById(id).populate('teamId', 'name');
```

| Điểm | Ghi chú |
|---|---|
| `lean()` | trả object thường, nhanh hơn, không có method, `save`, getter |
| `runValidators` | update **không** chạy validator nếu không bật |
| Middleware | `save` hook không chạy với `updateOne`/`findOneAndUpdate` (dùng query middleware) |
| `populate` | thêm query (không phải join server): coi chừng N+1 |
| `strict` (mặc định) | bỏ field ngoài schema khi ghi |
| `sanitizeFilter` | chống operator injection trong filter |

### 2.1. Thay đổi ở Mongoose 9

- Pre middleware không nhận `next`: dùng async.
- Update bằng pipeline tắt mặc định, bật bằng `updatePipeline: true`.
- `new`/`returnOriginal` deprecated (từ 9.2) → `returnDocument: 'after' | 'before'`.
- TypeScript: `FilterQuery` đổi tên `QueryFilter`.
- Bỏ tuỳ chọn index `background`.

## 3. NestJS

```ts
@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (c: ConfigService) => ({ uri: c.getOrThrow('MONGODB_URI'), autoIndex: false }),
    }),
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
  ],
})
export class UsersModule {}

// trong service
constructor(@InjectModel(User.name) private readonly users: Model<User>) {}
```

## 4. Driver hay Mongoose

| | Driver | Mongoose | Prisma (MongoDB) |
|---|---|---|---|
| Schema/validation ở app | tự làm | có | qua schema Prisma |
| Overhead | thấp nhất | có (hydrate) | có |
| Aggregation | đầy đủ | đầy đủ | hạn chế, raw |

Kiểm tra phiên bản Prisma hỗ trợ MongoDB trước khi chọn.

## 5. Xử lý lỗi

```js
import { MongoServerError } from 'mongodb';

try {
  await users.insertOne({ email });
} catch (e) {
  if (e instanceof MongoServerError && e.code === 11000) throw new ConflictException('email đã tồn tại');
  throw e;
}
```

| Lỗi | Nghĩa |
|---|---|
| `MongoServerSelectionError` | không tìm được server phù hợp: sai host, firewall, IP chưa được phép |
| `MongoNetworkError` | đứt kết nối |
| `code 11000` | trùng unique |
| `ValidationError` (Mongoose) | schema validation |
| `CastError` (Mongoose) | ép kiểu thất bại, thường do id sai định dạng |

Kiểm tra id trước khi query: `mongoose.isValidObjectId(id)` hoặc `ObjectId.isValid(id)`.

## 6. Model hoá thêm với Mongoose

```js
const itemSchema = new Schema({ sku: String, qty: { type: Number, min: 1 } }, { _id: false });

const orderSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  items: { type: [itemSchema], validate: v => v.length > 0 },
  total: Schema.Types.Decimal128,
  deletedAt: Date,
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  statics: { findByUser(userId) { return this.find({ userId }).sort({ createdAt: -1 }); } },
});

orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.virtual('itemCount').get(function () { return this.items.length; });
orderSchema.pre(/^find/, function () { this.where({ deletedAt: null }); });   // soft delete
```

Query middleware không áp dụng cho aggregation: `aggregate` cần `$match` riêng.

## 7. Transaction với Mongoose

```js
await mongoose.connection.transaction(async (session) => {
  await Order.create([{ userId, items }], { session });     // create trong session phải truyền mảng
  await Product.updateOne({ sku }, { $inc: { stock: -1 } }, { session });
});
```

## 8. Test

Dùng MongoDB thật chạy trong container (Testcontainers) hoặc `mongodb-memory-server` với replica set nếu test transaction. Mock Model chỉ kiểm tra được lời gọi, không kiểm tra được query và index.

## 9. Lỗi thường gặp

- ❌ `new MongoClient` mỗi request.
- ❌ Quên `await`, promise không được xử lý.
- ❌ So `doc._id === id` (ObjectId là object) → ✅ `.equals()` hoặc `String()`.
- ❌ `Model.find()` không `limit`, không `lean` cho API danh sách.
- ❌ Sửa mảng/Mixed mà Mongoose không phát hiện → `markModified`.

## 10. Câu hỏi phỏng vấn

> [!question]- `populate` khác `$lookup`?
> `populate` chạy thêm query phía client rồi ghép. `$lookup` join ở server trong aggregation.

> [!question]- `lean()` làm gì?
> Bỏ bước tạo Mongoose Document, nhanh và ít RAM, mất các tính năng document.

> [!question]- Connection pool cấu hình thế nào?
> `maxPoolSize` theo mức đồng thời và số instance. Query chậm giữ kết nối lâu làm pool cạn: sửa query trước khi tăng pool.

## 11. Tham khảo

- [Node.js driver](https://www.mongodb.com/docs/drivers/node/current/)
- [Driver release notes](https://www.mongodb.com/docs/drivers/node/current/reference/release-notes/)
- [Mongoose](https://mongoosejs.com/docs/) và [migrating to 9](https://mongoosejs.com/docs/migrating_to_9.html)

---

← Bài trước: [Bảo mật và vận hành](09-security-operations.md)
