---
title: "MongoDB: tổng quan và document model"
status: done
---

# MongoDB: tổng quan và document model

> [!summary] Tóm tắt 30 giây
> - MongoDB là database **document-oriented**: dữ liệu là **document BSON** (giống JSON, nhiều kiểu hơn) nằm trong **collection**.
> - Schema linh hoạt nhưng **không nên vô tổ chức**: thiết kế theo **cách ứng dụng đọc/ghi**.
> - Production chạy **replica set** (HA), dữ liệu lớn thì **sharding**.
> - Tại 12/2026, bản stable hiện hành là **MongoDB 9.0** (phát hành 28/09/2026, bản vá 9.0.10), 8.3 và 8.0 vẫn được vá.

## Mục lục

- [1. MongoDB là gì](#1-mongodb-là-gì)
- [2. Document và BSON](#2-document-và-bson)
- [3. Ưu và nhược điểm](#3-ưu-và-nhược-điểm)
- [4. Use case](#4-use-case)
- [5. Thành phần](#5-thành-phần)
- [6. Cài và kết nối](#6-cài-và-kết-nối)
- [7. Một phiên làm việc đầu tiên](#7-một-phiên-làm-việc-đầu-tiên)
- [8. Lịch phiên bản](#8-lịch-phiên-bản)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)
- [11. Tham khảo](#11-tham-khảo)

> [!note]
> Máy dùng để viết bài **không có MongoDB**, nên các lệnh và output trong chủ đề này **chưa được chạy**. Cú pháp đối chiếu với tài liệu chính thức, output là minh hoạ.

## 1. MongoDB là gì

- Phát hành lần đầu 2009 bởi công ty nay là MongoDB, Inc.
- Server viết bằng C++, storage engine mặc định **WiredTiger** (khoá ở mức document, nén dữ liệu, MVCC).
- License server: **SSPL** (source-available, không được OSI công nhận là open source). Có Community, Enterprise Advanced và dịch vụ **Atlas**.
- Lệnh và truy vấn viết bằng document: **MQL** (MongoDB Query Language).

```mermaid
flowchart TB
    D["Database: shop"] --> C1["Collection: users"]
    D --> C2["Collection: orders"]
    C1 --> U1["Document"]
    C1 --> U2["Document"]
    U1 --> F["Field: value, mảng, document lồng"]
```

| SQL | MongoDB |
|---|---|
| database | database |
| table | collection |
| row | document |
| column | field |
| primary key | `_id` |
| index | index |
| JOIN | embed, hoặc `$lookup` |
| GROUP BY | aggregation `$group` |
| transaction | session transaction |
| view | view, materialized view bằng `$merge` |

## 2. Document và BSON

```js
{
  _id: ObjectId("66a1f0c2a1b2c3d4e5f60718"),
  name: "Nguyễn Văn A",
  age: 30,
  skills: ["Node.js", "MongoDB"],
  address: { city: "Hà Nội", zip: "100000" },
  balance: Decimal128("1250000.50"),
  createdAt: ISODate("2026-12-22T03:00:00Z")
}
```

BSON là định dạng nhị phân có kiểu và độ dài, nhờ đó duyệt và bỏ qua field nhanh.

| Kiểu BSON | mongosh | Ghi chú |
|---|---|---|
| String | `"a"` | UTF-8 |
| Int32 / Int64 | `Int32(1)`, `Long("9007199254740993")` | trong driver Node, số JS thường lưu thành Int32 hoặc Double |
| Double | `1.5` | sai số dấu phẩy động |
| Decimal128 | `Decimal128("0.1")` | **dùng cho tiền** (hoặc số nguyên đơn vị nhỏ nhất) |
| Boolean, Null | `true`, `null` | |
| Date | `ISODate()` | mili giây UTC. Không lưu ngày dưới dạng chuỗi |
| ObjectId | `ObjectId()` | 12 byte |
| Object, Array | `{}`, `[]` | lồng tối đa 100 cấp |
| Binary | `UUID()` | UUID, file nhỏ, vector |
| Regex, Timestamp | | `Timestamp` chủ yếu dùng nội bộ (oplog) |

Giới hạn một document: **16 MiB**. File lớn hơn dùng **GridFS** hoặc (thường hợp lý hơn) object storage.

### 2.1. `_id` và ObjectId

- Bắt buộc, duy nhất trong collection, không đổi được, luôn có index unique.
- Không truyền thì driver/server tự sinh `ObjectId`: 4 byte timestamp (giây) + 5 byte giá trị ngẫu nhiên theo process + 3 byte counter.
- Tăng dần gần đúng theo thời gian, nhưng không đảm bảo thứ tự tuyệt đối giữa nhiều client.
- Có thể dùng `_id` riêng (mã đơn hàng, UUID, khoá ghép `{ userId, day }`).

```js
ObjectId("66a1f0c2a1b2c3d4e5f60718").getTimestamp()
```

❌ So `userId` lưu dạng ObjectId với chuỗi: không khớp. ✅ Ép kiểu `new ObjectId(id)` trước khi query.

## 3. Ưu và nhược điểm

| Ưu | Đi kèm điều kiện |
|---|---|
| Schema linh hoạt | cần validation để dữ liệu không "loạn" |
| Đọc một aggregate bằng một lần truy cập | khi embed đúng |
| Mảng, object lồng, truy vấn và index được vào bên trong | mảng không được lớn vô hạn |
| Scale ngang bằng sharding có sẵn | chọn shard key đúng |
| Hợp với JavaScript | driver vẫn phải xử lý ObjectId, Date, Decimal128 |

| Nhược | Cách giảm |
|---|---|
| Tên field lặp trong mỗi document, tốn chỗ | WiredTiger nén, tên gọn vừa phải |
| Dữ liệu nhiều quan hệ n-n, báo cáo join phức tạp kém tự nhiên | cân nhắc database quan hệ |
| Multi-document transaction có (từ 4.0, sharded từ 4.2) nhưng đắt | thiết kế để một document là đơn vị atomic |
| Denormalize gây dữ liệu trùng | chấp nhận và có quy trình cập nhật |

"Không cần schema" và "không hỗ trợ transaction" đều là quan niệm sai.

## 4. Use case

Catalog sản phẩm nhiều thuộc tính, CMS, hồ sơ người dùng, giỏ hàng và đơn hàng, chat, mạng xã hội, IoT và log (time series collection), ứng dụng cần search/vector cạnh dữ liệu vận hành. Cân nhắc kỹ với kế toán sổ cái hoặc phân tích ad-hoc nặng.

## 5. Thành phần

| Thành phần | Vai trò |
|---|---|
| `mongod` | database server |
| `mongos` | router cho sharded cluster |
| config server | lưu metadata của sharded cluster |
| `mongosh` | shell (shell cũ `mongo` đã bị gỡ từ 6.0) |
| Driver | thư viện cho Node.js, Java, Python, Go, C#... |
| Compass | GUI |
| Database Tools | `mongodump`, `mongorestore`, `mongoexport`, `mongoimport` |
| VS Code extension | MongoDB for VS Code |
| Atlas | dịch vụ managed trên AWS, Azure, GCP: tạo cluster nhanh, auto-scale, backup, giao diện web |

## 6. Cài và kết nối

```text
docker run -d --name mongo -p 127.0.0.1:27017:27017 mongo:8.0 --replSet rs0
docker exec -it mongo mongosh --eval "rs.initiate({_id:'rs0', members:[{_id:0, host:'localhost:27017'}]})"
docker exec -it mongo mongosh
```

(Chọn tag image theo bản bạn triển khai. Chạy `--replSet` một node để dùng được transaction và change stream khi dev.)

Connection string:

```text
mongodb://<user>:<password>@host1:27017,host2:27017,host3:27017/shop?replicaSet=rs0&authSource=admin
mongodb+srv://<user>:<password>@<cluster-host>/shop?retryWrites=true&w=majority
```

`mongodb+srv` lấy danh sách host qua DNS SRV và bật TLS mặc định. Ký tự đặc biệt trong mật khẩu phải URL-encode. `retryWrites=true` và `w=majority` hiện đã là mặc định. Không commit connection string vào git.

```js
show dbs
use shop
show collections
db.users.insertOne({ name: "An" })    // database và collection được tạo khi ghi lần đầu
db.stats()
```

## 7. Một phiên làm việc đầu tiên

```js
use shop
db.users.insertOne({ name: "An", tags: ["vip"], createdAt: new Date() })
db.users.find({ tags: "vip" })          // khớp khi mảng CHỨA "vip"
db.users.updateOne({ name: "An" }, { $set: { "address.city": "Huế" } })
db.users.createIndex({ name: 1 })
db.users.find({ name: "An" }).explain("executionStats")
db.users.deleteOne({ name: "An" })
db.users.drop()
```

Tên database phân biệt hoa thường và không chứa `/ \ . " $` hay khoảng trắng. Tên collection không bắt đầu bằng `system.`. Tên field nên tránh bắt đầu bằng `$` và tránh dấu chấm.

### 7.1. Một document đi qua server thế nào

```mermaid
flowchart LR
    D["Driver: object thành BSON"] --> M["mongod: parse, chọn plan"]
    M --> W["WiredTiger cache"]
    W --> J["Journal: ghi trước để khôi phục"]
    W --> F["Data file: checkpoint định kỳ"]
    M --> O["Oplog: cho replication"]
```

- **WiredTiger cache** mặc định khoảng 50% của (RAM − 1 GB), tối thiểu 256 MB. Phần RAM còn lại cho filesystem cache.
- **Journal** là write-ahead log. Crash thì khôi phục từ checkpoint cuối cộng journal.
- Trong container, kiểm tra server nhận đúng giới hạn RAM, hoặc đặt `--wiredTigerCacheSizeGB`.

## 8. Lịch phiên bản

| Loại | Ý nghĩa |
|---|---|
| Major (`8.0`, `9.0`) | tính năng lớn, có thể breaking, hỗ trợ 5 năm |
| Minor (`8.2`, `8.3`) | ra nhanh hơn, có minor mới thì minor cũ ngừng được vá |
| Patch (`9.0.10`) | sửa lỗi, luôn chạy bản mới nhất |
| Feature Update (`x.5`, từ 9.0) | minor hằng năm cho cả self-managed |

Self-managed nhận minor từ 8.2. Từ 9.0 chỉ nhận major và Feature Update, các minor khác dành cho Atlas.

## 9. Lỗi thường gặp

- ❌ Bê nguyên thiết kế chuẩn hoá của SQL sang, rồi `$lookup` khắp nơi.
- ❌ Mảng tăng vô hạn trong một document (comment, log).
- ❌ Lưu ngày, tiền bằng string/double.
- ❌ Chạy một node standalone ở production.
- ❌ Mở cổng 27017 ra internet không bật xác thực.

## 10. Câu hỏi phỏng vấn

> [!question]- Khi nào chọn MongoDB thay SQL?
> Dữ liệu dạng aggregate đọc cùng nhau, cấu trúc đa dạng hoặc đổi nhanh, cần scale ghi ngang. Chọn SQL khi quan hệ dày, ràng buộc toàn vẹn nhiều bảng, báo cáo ad-hoc.

> [!question]- BSON khác JSON thế nào?
> Nhị phân, có thêm Date, ObjectId, Int64, Decimal128, Binary, lưu độ dài nên duyệt nhanh. Không nhất thiết nhỏ hơn JSON.

> [!question]- ObjectId gồm gì?
> Timestamp 4 byte, random 5 byte, counter 3 byte.

## 11. Tham khảo

- [MongoDB Manual](https://www.mongodb.com/docs/manual/)
- [Release notes](https://www.mongodb.com/docs/manual/release-notes/)
- [Versioning](https://www.mongodb.com/docs/mongodb-versions/)
- [BSON types](https://www.mongodb.com/docs/manual/reference/bson-types/)
- [Limits](https://www.mongodb.com/docs/manual/reference/limits/)

---

Bài tiếp: [CRUD và query operator](02-crud-query-operators.md) →
