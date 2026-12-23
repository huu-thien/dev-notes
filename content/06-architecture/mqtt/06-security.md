---
title: "Bảo mật MQTT: TLS, xác thực và ACL"
status: done
---

# Bảo mật MQTT: TLS, xác thực và ACL

> [!summary] Tóm tắt 30 giây
> - MQTT không tự mã hoá: cổng 1883 gửi cả mật khẩu dạng rõ. Ra ngoài mạng tin cậy phải dùng **TLS** (8883).
> - Xác thực: username/password, **client certificate (mTLS)**, token, hoặc MQTT 5 Enhanced Authentication.
> - Phân quyền bằng **ACL theo topic**, mỗi thiết bị chỉ đụng được nhánh của mình.
> - Client ID **không phải** bằng chứng danh tính: ai cũng tự đặt được.

## Mục lục

- [1. Mô hình đe doạ](#1-mô-hình-đe-doạ)
- [2. TLS và mTLS](#2-tls-và-mtls)
- [3. Xác thực bằng mật khẩu](#3-xác-thực-bằng-mật-khẩu)
- [4. ACL](#4-acl)
- [5. Kiểm chứng phân quyền](#5-kiểm-chứng-phân-quyền)
- [6. Cách xác thực khác](#6-cách-xác-thực-khác)
- [7. Checklist production](#7-checklist-production)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Mô hình đe doạ

| Đe doạ | Biện pháp |
|---|---|
| Nghe lén, sửa dữ liệu trên đường | TLS 1.2 hoặc 1.3 |
| Broker giả mạo | Client kiểm tra certificate và hostname |
| Thiết bị giả mạo | mTLS hoặc credential riêng từng thiết bị |
| Một thiết bị bị chiếm tấn công cả hệ thống | ACL tối thiểu, thu hồi được từng thiết bị |
| Ngập message, hàng đợi phình | Giới hạn kết nối, packet size, rate limit |
| Đá kết nối của thiết bị khác bằng client ID trùng | Ràng buộc client ID với danh tính |

## 2. TLS và mTLS

```conf
# mosquitto.conf
listener 8883
cafile   /mosquitto/certs/ca.crt
certfile /mosquitto/certs/server.crt
keyfile  /mosquitto/certs/server.key
tls_version tlsv1.3

# Bật mTLS: bắt client xuất trình certificate do CA trên ký
require_certificate true
use_identity_as_username true     # lấy CN làm username cho ACL
```

```bash
mosquitto_pub -h broker.example.com -p 8883 \
  --cafile ca.crt --cert d9.crt --key d9.key \
  -t v1/acme/hn01/d9/telemetry/temp -m 26.7
```

> [!note]
> Phần TLS này viết theo tài liệu mosquitto.conf, **chưa chạy thử** (môi trường kiểm chứng không có công cụ tạo certificate).

| | TLS + password | mTLS |
|---|---|---|
| Thiết bị cần giữ | Mật khẩu + CA | Private key + certificate + CA |
| Lộ kho dữ liệu broker | Lộ hash mật khẩu | Không lộ private key |
| Vận hành | Đơn giản | Cần PKI: cấp, gia hạn, thu hồi (CRL) |
| Hợp với | Service nội bộ, số lượng nhỏ | Đội thiết bị lớn, yêu cầu cao |

Tuyệt đối không dùng `--insecure` (bỏ kiểm tra hostname) ngoài lúc debug cục bộ.

## 3. Xác thực bằng mật khẩu

Mosquitto 2.1 chuyển password file và ACL file sang **plugin**. Hai option cũ `password_file`, `acl_file` vẫn chạy nhưng **deprecated, sẽ bị bỏ ở 3.0**.

```bash
mosquitto_passwd -c passwd sensor01      # hỏi mật khẩu; -b để truyền trên dòng lệnh (lộ trong history)
mosquitto_passwd passwd dashboard
chown mosquitto:mosquitto passwd && chmod 600 passwd
```

```conf
listener 18830
listener_allow_anonymous false

plugin /usr/lib/mosquitto_password_file.so
plugin_opt_password_file /mosquitto/config/passwd

plugin /usr/lib/mosquitto_acl_file.so
plugin_opt_acl_file /mosquitto/config/acl
```

Broker hạ quyền xuống user `mosquitto` khi khởi động, nên file phải đọc được bởi user đó, nếu không sẽ dừng với `Unable to open pwfile`.

`per_listener_settings` cũng deprecated: thay bằng option theo listener như `listener_allow_anonymous`.

## 4. ACL

```text
# /mosquitto/config/acl
# Quyền của một user cụ thể
user dashboard
topic read plant/#

# Mẫu áp cho MỌI user: %u = username, %c = client ID
pattern write plant/%u/telemetry
pattern read  plant/%u/cmd/#
```

`read` là subscribe/nhận, `write` là publish, bỏ trống là `readwrite`, `deny` để cấm. Mặc định: đã bật ACL thì không được cấp là không được phép.

> [!warning]
> Dùng `%c` trong ACL chỉ an toàn khi client ID được ràng buộc với danh tính, vì client tự khai client ID. Ưu tiên `%u`.

## 5. Kiểm chứng phân quyền

Kết quả thật với cấu hình trên (Mosquitto 2.1.2, mật khẩu thử nghiệm tạo tạm):

| Thao tác | Kết quả |
|---|---|
| Kết nối ẩn danh | `Connection error: Not authorized` |
| Sai mật khẩu | `Connection error: Not authorized` |
| `sensor01` publish `plant/sensor01/telemetry` | `PUBACK RC:0`, dashboard nhận được |
| `sensor01` publish `plant/sensor02/telemetry` | `PUBACK RC:135` (Not authorized), lệnh vẫn thoát mã 0 |
| `sensor01` subscribe `plant/#` | **SUBACK thành công**, nhưng ACL được kiểm khi giao từng message |

Dòng cuối quan trọng: với plugin ACL file, "subscribe được" không có nghĩa là "đọc được". Muốn test quyền đọc phải publish thật và xem có nhận không. Broker khác (hoặc plugin khác) có thể từ chối ngay ở SUBACK.

```mermaid
sequenceDiagram
    participant S as sensor01
    participant B as Broker
    participant A as ACL plugin
    S->>B: CONNECT username=sensor01
    B->>A: kiểm mật khẩu
    B-->>S: CONNACK 0
    S->>B: PUBLISH plant/sensor02/telemetry
    B->>A: write được không
    A-->>B: không
    B-->>S: PUBACK 135
```

## 6. Cách xác thực khác

- **Dynamic Security plugin** của Mosquitto: quản lý user, group, role lúc đang chạy qua topic `$CONTROL/...` bằng `mosquitto_ctrl`, không cần reload file.
- **JWT**: thiết bị gửi token trong password, plugin hoặc broker (EMQX, HiveMQ…) kiểm chữ ký. Token hết hạn không tự ngắt kết nối đang mở trừ khi broker hỗ trợ.
- **Gọi HTTP/database ngoài**: broker hỏi dịch vụ xác thực. Cần cache và timeout.
- **Enhanced Authentication** (MQTT 5): gói `AUTH` cho phép challenge/response kiểu SCRAM, và xác thực lại trên kết nối đang mở. Hỗ trợ tuỳ broker và thư viện.

Nền tảng chung về token và secret xem [Authentication](../../04-backend/auth/01-authentication.md) và [Secrets management](../../04-backend/auth/14-secrets-management.md).

## 7. Checklist production

- [ ] Chỉ mở listener TLS ra ngoài, 1883 (nếu còn) chỉ ở mạng nội bộ
- [ ] `allow_anonymous` tắt
- [ ] Mỗi thiết bị một credential, thu hồi được
- [ ] ACL tối thiểu, không ai có `#` ngoài service thật cần
- [ ] Giới hạn: `max_connections`, `max_packet_size`, `max_queued_messages`
- [ ] Không đưa secret vào topic (topic hay bị log)
- [ ] Payload từ thiết bị là **input không tin cậy**: validate schema
- [ ] Lệnh điều khiển nguy hiểm có kiểm tra phía thiết bị, expiry và ID chống phát lại
- [ ] Theo dõi đăng nhập thất bại, kết nối bị đá, message bị từ chối
- [ ] Cập nhật broker

## 8. Lỗi thường gặp

```text
❌ Chung một username/password cho cả đội thiết bị
✅ Credential riêng, ACL theo %u

❌ "Client ID bí mật" thay cho xác thực
✅ Password hoặc certificate

❌ allow_anonymous true + listener ra Internet
✅ listener_allow_anonymous false

❌ Web app nhúng mật khẩu broker trong bundle JavaScript
✅ Cấp token ngắn hạn theo người dùng, ACL chỉ đọc nhánh của họ, hoặc đi qua backend
```

## 9. Câu hỏi phỏng vấn

> [!question]- TLS đã mã hoá rồi, có cần ACL không?
> Có. TLS bảo vệ đường truyền. ACL giới hạn một client hợp lệ (hoặc bị chiếm) được làm gì.

> [!question]- Một thiết bị bị lộ key, làm gì?
> Thu hồi riêng certificate/credential của nó (CRL hoặc xoá user), ngắt session đang mở, xoá session và retained do nó tạo, rà ACL để biết phạm vi ảnh hưởng. Nếu dùng chung credential thì phải xoay toàn bộ, đó là lý do không dùng chung.

> [!question]- Vì sao ứng dụng publish "thành công" mà không ai nhận được?
> Kiểm tra: ACL từ chối (MQTT 5 có reason code 135, 3.1.1 im lặng), sai topic/hoa thường, không có subscriber, message hết hạn.

## Tham khảo

- [mosquitto-tls(7)](https://mosquitto.org/man/mosquitto-tls-7.html)
- [Mosquitto: password file plugin](https://mosquitto.org/documentation/)
- [Mosquitto Dynamic Security](https://mosquitto.org/documentation/dynamic-security/)
- [Mosquitto 2.1.0 release](https://mosquitto.org/blog/2026/01/version-2-1-0-released/)

Bài trước: [Tính năng MQTT 5](./05-mqtt5-features.md) · Bài sau: [Broker, bridge và so sánh](./07-brokers-bridge-comparison.md)
