---
title: "Truyền file an toàn: FTPS và SFTP"
status: done
---

# Truyền file an toàn: FTPS và SFTP

> [!summary] Tóm tắt 30 giây
> - **FTP** gửi mật khẩu và dữ liệu dạng rõ. Không dùng nữa trên mạng không tin cậy.
> - **FTPS** = FTP + TLS. Dùng **hai** loại kết nối (control và data) nên khó cấu hình firewall/NAT.
> - **SFTP** là giao thức con của **SSH**, một kết nối, một port (22). Không liên quan tới FTP.
> - FTPS có **explicit** (port 21, lệnh `AUTH TLS`) và **implicit** (port 990, TLS ngay).
> - Hệ mới nên chọn SFTP hoặc HTTPS/object storage; chọn FTPS khi đối tác bắt buộc.

## Mục lục

- [1. Bức tranh chung](#1-bức-tranh-chung)
- [2. FTP hoạt động thế nào](#2-ftp-hoạt-động-thế-nào)
- [3. FTPS](#3-ftps)
- [4. SFTP](#4-sftp)
- [5. Tự động hoá trao đổi file đúng cách](#5-tự-động-hoá-trao-đổi-file-đúng-cách)
- [6. Chẩn đoán](#6-chẩn-đoán)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Bức tranh chung

| | FTP | FTPS | SFTP | SCP |
|---|---|---|---|---|
| Nền | TCP | FTP + TLS | SSH | SSH |
| Mã hoá | Không | Có (nếu bắt buộc) | Có | Có |
| Port | 21 + data | 21 hoặc 990, + dải data | 22 | 22 |
| Xác thực server | Không | Certificate X.509 | Host key | Host key |
| Xác thực client | Mật khẩu | Mật khẩu, client certificate | Public key, mật khẩu, certificate SSH | Như SSH |
| Qua firewall/NAT | Khó | Khó nhất | Dễ | Dễ |
| Thao tác file | Đầy đủ | Đầy đủ | Đầy đủ, có resume | Chỉ chép |

## 2. FTP hoạt động thế nào

FTP tách **control connection** (lệnh) và **data connection** (nội dung file, danh sách). Mỗi lần truyền mở một data connection mới.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    Note over C,S: Passive mode (nên dùng)
    C->>S: kết nối control tới port 21
    C->>S: PASV hoặc EPSV
    S-->>C: hãy nối tới port 50012
    C->>S: kết nối data tới port 50012
    C->>S: STOR report.csv
    S-->>C: 226 Transfer complete
```

| | Active | Passive |
|---|---|---|
| Ai mở data connection | **Server** nối về client (từ port 20) | **Client** nối tới server |
| Lệnh | `PORT`, `EPRT` | `PASV`, `EPSV` |
| Vấn đề | Client sau NAT/firewall thường chặn | Server phải mở một dải port |

## 3. FTPS

### 3.1. Explicit và implicit

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    Note over C,S: Explicit FTPS, port 21
    C->>S: AUTH TLS
    S-->>C: 234 sẵn sàng
    C->>S: bắt tay TLS trên control
    C->>S: PBSZ 0
    C->>S: PROT P (mã hoá cả data)
    C->>S: USER, PASS
    C->>S: PASV, mở data connection, bắt tay TLS
```

| | Explicit (FTPES) | Implicit |
|---|---|---|
| Port | 21 | 990 |
| TLS bắt đầu | Sau lệnh `AUTH TLS` | Ngay khi kết nối |
| Chuẩn | RFC 4217 | Không nằm trong chuẩn, giữ vì tương thích |
| Chọn | Ưu tiên | Khi đối tác yêu cầu |

> [!warning]
> `PROT C` để data **không mã hoá**. Server phải bắt buộc TLS cho cả đăng nhập và data (`PROT P`), nếu không client cấu hình sai sẽ gửi dạng rõ mà vẫn "chạy được".

### 3.2. Firewall và NAT

Vì control đã mã hoá, firewall **không đọc được** phản hồi `PASV` để mở port tự động (FTP thường thì nhờ helper conntrack). Phải làm tay:

1. Cấu hình dải passive cố định trên server.
2. Mở port 21 (hoặc 990) **và** cả dải passive.
3. Nếu server sau NAT, khai **địa chỉ public** để server trả đúng trong `PASV`.

### 3.3. Ví dụ server vsftpd

```ini
# /etc/vsftpd.conf
listen=YES
listen_ipv6=NO
anonymous_enable=NO
local_enable=YES
write_enable=YES
chroot_local_user=YES
allow_writeable_chroot=NO

ssl_enable=YES
force_local_logins_ssl=YES
force_local_data_ssl=YES
ssl_tlsv1=NO
ssl_sslv2=NO
ssl_sslv3=NO
rsa_cert_file=/etc/ssl/certs/ftp.example.com.fullchain.pem
rsa_private_key_file=/etc/ssl/private/ftp.example.com.key
require_ssl_reuse=YES

pasv_enable=YES
pasv_min_port=50000
pasv_max_port=50100
pasv_address=203.0.113.20
```

Tuỳ chọn bật TLS 1.2/1.3 khác nhau theo bản vsftpd và bản vá của distro, đọc `man vsftpd.conf` trên đúng máy. `chroot` mà thư mục gốc ghi được bị từ chối mặc định: để gốc chỉ đọc, tạo thư mục con `upload/` cho ghi.

`require_ssl_reuse=YES` yêu cầu data connection **tái sử dụng TLS session** của control, chống chiếm data connection. Client không hỗ trợ sẽ lỗi `522` hoặc `425`: ưu tiên đổi client hơn là tắt.

### 3.4. Client

```bash
# explicit: URL ftp:// + bắt buộc TLS
curl --ssl-reqd --user partner -T report.csv ftp://ftp.example.com/upload/
# implicit: URL ftps://, port 990
curl --user partner ftps://ftp.example.com/upload/
lftp -e 'set ftp:ssl-force true; set ftp:ssl-protect-data true' -u partner ftp.example.com
```

Không ghi mật khẩu trên dòng lệnh: `curl --user partner` sẽ hỏi; script dùng `--netrc-file` quyền `600` hoặc lấy từ secret manager. GUI phổ biến: FileZilla, WinSCP, Core FTP.

## 4. SFTP

SFTP chạy trên một kênh SSH đã mã hoá, nên mọi thứ về [SSH](../linux/04-ssh.md) áp dụng nguyên: host key, public key, `known_hosts`.

```bash
sftp -i ~/.ssh/partner_ed25519 partner@sftp.example.com
sftp> cd upload
sftp> put report.csv report.csv.part
sftp> rename report.csv.part report.csv
sftp> ls -l
sftp> reget big.iso          # tải tiếp

sftp -b batch.txt -o BatchMode=yes partner@sftp.example.com   # không hỏi gì, dùng trong cron/CI
```

### 4.1. Tài khoản chỉ SFTP, bị chroot

```text
# /etc/ssh/sshd_config.d/50-sftp.conf
Match Group sftponly
    ChrootDirectory /srv/sftp/%u
    ForceCommand internal-sftp -l INFO
    PasswordAuthentication no
    AllowTcpForwarding no
    AllowAgentForwarding no
    X11Forwarding no
    PermitTTY no
```

```bash
sudo groupadd sftponly
sudo useradd -m -G sftponly -s /usr/sbin/nologin partner1
sudo mkdir -p /srv/sftp/partner1/upload
sudo chown root:root /srv/sftp/partner1 && sudo chmod 755 /srv/sftp/partner1
sudo chown partner1:partner1 /srv/sftp/partner1/upload
sudo sshd -t && sudo systemctl reload ssh
```

`ChrootDirectory` và mọi thư mục cha phải thuộc root và không cho group/others ghi, nếu không đăng nhập bị ngắt ngay (`fatal: bad ownership or modes for chroot directory`).

## 5. Tự động hoá trao đổi file đúng cách

```mermaid
flowchart LR
    P["Tạo file"] --> U["Upload tên tạm .part"]
    U --> C["Kiểm size hoặc checksum"]
    C --> R["rename sang tên cuối"]
    R --> W["Bên nhận chỉ xử lý tên cuối"]
    W --> A["Chuyển vào archive"]
```

- Upload tên tạm rồi `rename` để bên nhận không đọc file dở.
- Kèm checksum (`.sha256`) hoặc file cờ `.done`.
- Xử lý idempotent: cùng file nhận hai lần không gây trùng dữ liệu.
- Giám sát "không có file đúng giờ", không chỉ giám sát lỗi.
- Ở cloud có dịch vụ quản lý (ví dụ AWS Transfer Family: SFTP, FTPS, FTP, AS2 đổ vào S3/EFS).

## 6. Chẩn đoán

| Triệu chứng | Nguyên nhân hay gặp |
|---|---|
| Đăng nhập được, `ls` treo | Dải passive bị chặn, hoặc server trả IP nội bộ trong `PASV` |
| `522`/`425` khi mở data | Yêu cầu TLS session reuse |
| `530 Non-anonymous sessions must use encryption` | Client chưa bật TLS |
| Lỗi certificate | Thiếu intermediate, sai tên, hết hạn |
| SFTP `Broken pipe` ngay sau đăng nhập | Quyền thư mục chroot sai |
| SFTP `Received message too long` | Shell của user in ra văn bản khi đăng nhập không tương tác |

```bash
openssl s_client -connect ftp.example.com:21 -starttls ftp -servername ftp.example.com
openssl s_client -connect ftp.example.com:990 -servername ftp.example.com
curl -v --ssl-reqd --user partner ftp://ftp.example.com/
sftp -vvv partner@sftp.example.com
```

## 7. Lỗi thường gặp

❌ Gọi SFTP là "FTP over SSH" và mở port 21 cho nó.

✅ SFTP chỉ cần port SSH.

❌ Tắt kiểm tra certificate (`-k`, "trust any certificate") trong job tự động.

✅ Cài đúng CA hoặc ghim fingerprint; theo dõi ngày hết hạn.

❌ Dùng chung một tài khoản cho nhiều đối tác.

✅ Mỗi đối tác một tài khoản, chroot riêng, key riêng, log riêng.

❌ Mở cả dải port 1024-65535 cho passive.

✅ Cố định dải hẹp, chỉ cho IP của đối tác.

## 8. Câu hỏi phỏng vấn

> [!question]- FTPS khác SFTP?
> FTPS là FTP bọc TLS, nhiều kết nối, xác thực bằng certificate X.509. SFTP là giao thức của SSH, một kết nối, xác thực bằng host key và public key.

> [!question]- Vì sao FTPS khó đi qua firewall hơn FTP?
> Firewall không đọc được port trong kênh control đã mã hoá, nên không tự mở data port.

> [!question]- Explicit và implicit FTPS?
> Explicit nối port 21 rồi nâng cấp bằng `AUTH TLS`; implicit bắt tay TLS ngay trên port 990.

> [!question]- Làm sao bên nhận không đọc file đang upload dở?
> Upload tên tạm rồi rename, hoặc file cờ kèm checksum.

## Tham khảo

- [RFC 959: FTP](https://www.rfc-editor.org/rfc/rfc959)
- [RFC 4217: Securing FTP with TLS](https://www.rfc-editor.org/rfc/rfc4217)
- [RFC 2428: FTP Extensions for IPv6 and NATs](https://www.rfc-editor.org/rfc/rfc2428)
- [sftp(1)](https://man.openbsd.org/sftp), [sftp-server(8)](https://man.openbsd.org/sftp-server)
- [vsftpd](https://security.appspot.com/vsftpd.html)
- [curl: FTP và TLS](https://curl.se/docs/manpage.html)

---

← Bài trước: [Phỏng vấn Nginx: câu hỏi và tình huống](../nginx/04-nginx-interview.md) | Bài sau: [CI/CD: khái niệm, pipeline và chiến lược deploy](../ci-cd/01-ci-cd.md) →
