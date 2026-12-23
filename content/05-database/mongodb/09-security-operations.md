---
title: "Bảo mật và vận hành"
status: done
---

# Bảo mật và vận hành

> [!summary] Tóm tắt 30 giây
> - Bật **authentication + authorization**, giới hạn mạng, bật **TLS**, cấp quyền tối thiểu.
> - Chống **operator injection** bằng kiểm tra kiểu dữ liệu đầu vào.
> - Vá kịp thời (ví dụ **MongoBleed**, CVE-2025-14847).
> - Backup phải **thử restore** mới tính là có.

## Mục lục

- [1. Checklist](#1-checklist)
- [2. MongoBleed](#2-mongobleed)
- [3. Operator injection](#3-operator-injection)
- [4. Backup và khôi phục](#4-backup-và-khôi-phục)
- [5. Theo dõi](#5-theo-dõi)
- [6. Nâng cấp](#6-nâng-cấp)
- [7. Role có sẵn](#7-role-có-sẵn)
- [8. Bật xác thực và TLS](#8-bật-xác-thực-và-tls)
- [9. Lệnh backup cơ bản](#9-lệnh-backup-cơ-bản)
- [10. Xử lý sự cố nhanh](#10-xử-lý-sự-cố-nhanh)
- [11. Lỗi thường gặp](#11-lỗi-thường-gặp)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)
- [13. Tham khảo](#13-tham-khảo)

## 1. Checklist

| Việc | Cách |
|---|---|
| Xác thực | SCRAM (mặc định) hoặc X.509. Replica set dùng keyFile hoặc X.509 nội bộ |
| Phân quyền | role-based, mỗi ứng dụng một user |
| Mạng | `net.bindIp`, firewall/VPC, Atlas IP access list |
| Mã hoá đường truyền | TLS |
| Mã hoá khi lưu | encryption at rest (Enterprise/Atlas) hoặc mã hoá đĩa |
| Mã hoá field | Client-Side Field Level Encryption, **Queryable Encryption** (9.0 GA cho prefix/suffix/substring) |
| Scripting | tắt nếu không dùng (`--noscripting`) |
| Audit | Enterprise/Atlas |
| OS | chạy bằng user riêng, SELinux/AppArmor |

```js
use admin
db.createUser({ user: "admin", pwd: passwordPrompt(), roles: ["userAdminAnyDatabase"] })
db.createUser({ user: "shop_app", pwd: passwordPrompt(), roles: [{ role: "readWrite", db: "shop" }] })
```

LDAP cho database user đã deprecated từ 8.0.

## 2. MongoBleed

CVE-2025-14847 (công bố 12/2025, đã bị khai thác thật): kẻ tấn công **chưa xác thực** đọc được heap memory qua message nén zlib. Bản vá: 8.2.3, 8.0.17, 7.0.28, 6.0.27, 5.0.32, 4.4.30 trở lên. Nếu từng phơi ra mạng khi chưa vá, hãy đổi mật khẩu/token. Bài học: không mở port database ra internet và vá định kỳ.

## 3. Operator injection

```js
// req.body = { "email": "a@example.com", "password": { "$ne": null } }
users.findOne({ email: req.body.email, password: req.body.password }); // ❌ khớp mọi password
```

✅ Validate schema (zod, class-validator với `whitelist`), ép kiểu `String()`, so mật khẩu bằng hash (argon2/bcrypt) chứ không query theo mật khẩu. Mongoose có `sanitizeFilter`. Không đưa input vào `$where`, không dùng input làm regex mà không escape (ReDoS).

## 4. Backup và khôi phục

| Cách | Đặc điểm |
|---|---|
| `mongodump` / `mongorestore` | logic, hợp dataset nhỏ. Thêm `--oplog` cho ảnh nhất quán của replica set |
| Filesystem snapshot | nhanh, data và journal phải nhất quán |
| Atlas / Ops Manager backup | snapshot + point-in-time |
| Delayed secondary | cứu lỗi thao tác, không thay backup |

Định RPO/RTO và diễn tập restore.

## 5. Theo dõi

`db.serverStatus()`, `mongostat`, `mongotop`, profiler, `db.currentOp()`. Cảnh báo: replication lag, cửa sổ oplog, WiredTiger cache dirty/used, số connection, đĩa, query chậm, page fault.

## 6. Nâng cấp

- Nâng **binary** trước, **featureCompatibilityVersion (FCV)** sau, khi đã yên tâm.
- Self-managed không được nhảy cóc: đi qua các bản theo đúng đường nâng cấp trong docs.
- Đọc compatibility changes. Ở 9.0 ví dụ: JavaScript phía server tính ngày theo UTC, query có thể lỗi `QueryKilledError` khi field index đổi thành mảng lúc đang chạy, có trần bộ nhớ mỗi operation.

```js
db.adminCommand({ getParameter: 1, featureCompatibilityVersion: 1 })
```

## 7. Role có sẵn

| Role | Quyền |
|---|---|
| `read`, `readWrite` | đọc, đọc ghi một database |
| `dbAdmin` | index, stats, không đọc dữ liệu user |
| `userAdmin` | quản lý user của database (có thể tự cấp quyền cho mình) |
| `clusterMonitor` | cho công cụ giám sát |
| `backup`, `restore` | cho job backup |
| `root` | toàn quyền, không dùng cho ứng dụng |

```js
db.createRole({
  role: "orderReader",
  privileges: [ { resource: { db: "shop", collection: "orders" }, actions: ["find"] } ],
  roles: []
})
```

## 8. Bật xác thực và TLS

```yaml
# mongod.conf
net:
  bindIp: 127.0.0.1,10.0.0.5        # địa chỉ ví dụ
  tls:
    mode: requireTLS
    certificateKeyFile: /etc/ssl/mongo.pem
    CAFile: /etc/ssl/ca.pem
security:
  authorization: enabled
  keyFile: /etc/mongo/keyfile       # xác thực nội bộ giữa các member
replication:
  replSetName: rs0
```

```bash
openssl rand -base64 756 > keyfile && chmod 400 keyfile
```

## 9. Lệnh backup cơ bản

```bash
mongodump   --uri "$MONGODB_URI" --gzip --archive=shop.archive.gz
mongorestore --uri "$RESTORE_URI" --gzip --archive=shop.archive.gz --nsInclude 'shop.*'
```

`--drop` xoá collection đích trước khi nạp: kiểm tra kỹ URI đích.

## 10. Xử lý sự cố nhanh

| Triệu chứng | Xem |
|---|---|
| CPU cao | profiler, `currentOp`, query `COLLSCAN` |
| Chậm sau khi dữ liệu lớn | working set vượt RAM, index thừa |
| Connection quá nhiều | số instance × `maxPoolSize`, client tạo mỗi request |
| Replication lag | ghi dồn, đĩa secondary chậm, index build |
| Đĩa đầy | oplog, index, xoá dữ liệu không trả đĩa ngay (`compact`) |
| `E11000` | trùng unique index |
| `WriteConflict` | tranh chấp trên document nóng |

## 11. Lỗi thường gặp

- ❌ App dùng tài khoản `root`.
- ❌ `bindIp: 0.0.0.0` không firewall, không auth.
- ❌ Connection string nằm trong git.
- ❌ Backup chưa bao giờ restore thử.

## 12. Câu hỏi phỏng vấn

> [!question]- NoSQL injection là gì?
> Input dạng object chứa operator làm đổi ý nghĩa filter. Chặn bằng kiểm tra kiểu.

> [!question]- Triển khai MongoDB production tối thiểu cần gì?
> Replica set 3 node, auth + TLS, mạng riêng, backup, giám sát, chính sách vá.

## 13. Tham khảo

- [Security checklist](https://www.mongodb.com/docs/manual/administration/security-checklist/)
- [NVD: CVE-2025-14847](https://nvd.nist.gov/vuln/detail/CVE-2025-14847)
- [9.0 compatibility changes](https://www.mongodb.com/docs/manual/release-notes/9.0-compatibility/)

---

← Bài trước: [Change streams, Search và Vector Search](08-change-streams-search-vector.md) · Bài tiếp: [Node.js driver và Mongoose](10-nodejs-driver-mongoose.md) →
