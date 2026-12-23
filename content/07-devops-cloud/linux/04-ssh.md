---
title: "SSH: kết nối, khoá và tunnel"
status: done
---

# SSH: kết nối, khoá và tunnel

> [!summary] Tóm tắt 30 giây
> - SSH mã hoá kênh truyền, **xác thực server** bằng host key và **xác thực người dùng** bằng public key (hoặc certificate).
> - Private key không rời máy bạn. Server chỉ giữ public key trong `~/.ssh/authorized_keys`.
> - Dùng `ed25519`, đặt passphrase, nạp vào `ssh-agent`. Tắt đăng nhập bằng mật khẩu trên server.
> - Tunnel `-L` đưa dịch vụ từ xa về máy mình, `-R` làm chiều ngược lại, `-J` đi qua bastion.
> - OpenSSH từ 10.0 mặc định dùng trao đổi khoá lai hậu lượng tử `mlkem768x25519-sha256` và đã bỏ DSA.

## Mục lục

- [1. Một phiên SSH diễn ra thế nào](#1-một-phiên-ssh-diễn-ra-thế-nào)
- [2. Tạo và dùng khoá](#2-tạo-và-dùng-khoá)
- [3. File cấu hình client](#3-file-cấu-hình-client)
- [4. Port forwarding](#4-port-forwarding)
- [5. Chép file](#5-chép-file)
- [6. Harden sshd](#6-harden-sshd)
- [7. Quản lý khoá ở quy mô lớn](#7-quản-lý-khoá-ở-quy-mô-lớn)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Một phiên SSH diễn ra thế nào

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server (sshd)
    C->>S: TCP tới port 22, trao đổi phiên bản và thuật toán
    C->>S: Trao đổi khoá (ECDH hoặc lai ML-KEM)
    S-->>C: Host key và chữ ký
    C->>C: So host key với known_hosts
    Note over C,S: Từ đây kênh đã mã hoá
    C->>S: Xin đăng nhập với public key
    S-->>C: Key này được chấp nhận
    C->>S: Chữ ký bằng private key
    S-->>C: Đăng nhập thành công, mở channel
```

**Host key** chống man-in-the-middle. Lần đầu kết nối, client hỏi có tin fingerprint không (**TOFU**, trust on first use). Phải đối chiếu fingerprint qua một kênh khác, ví dụ console của nhà cung cấp.

Nếu gặp cảnh báo `REMOTE HOST IDENTIFICATION HAS CHANGED`: đừng xoá `known_hosts` theo phản xạ. Xác nhận server có được cài lại không, rồi mới `ssh-keygen -R host`.

## 2. Tạo và dùng khoá

```bash
ssh-keygen -t ed25519 -C "laptop-2026"          # hỏi passphrase, nên đặt
ssh-keygen -lf ~/.ssh/id_ed25519.pub            # xem fingerprint
ssh-copy-id -i ~/.ssh/id_ed25519.pub deploy@server.example.com
eval "$(ssh-agent -s)"; ssh-add ~/.ssh/id_ed25519
```

| Loại khoá | Nhận xét |
|---|---|
| `ed25519` | Mặc định nên chọn: ngắn, nhanh, an toàn |
| `ed25519-sk`, `ecdsa-sk` | Khoá gắn với security key FIDO2, cần chạm để ký |
| `rsa` 3072+ | Chỉ khi hệ thống cũ bắt buộc; thuật toán chữ ký `ssh-rsa` dùng SHA-1 đã bị tắt mặc định, dùng `rsa-sha2-256/512` |
| `dsa` | Đã bị gỡ khỏi OpenSSH 10.0 |

Quyền file phải chặt, nếu không `ssh`/`sshd` từ chối:

| Đường dẫn | Quyền |
|---|---|
| `~/.ssh` | `700` |
| private key | `600` |
| `authorized_keys` | `600` |
| thư mục home | không cho group/others ghi |

`authorized_keys` giới hạn được từng khoá:

```text
restrict,command="/usr/local/bin/deploy.sh",from="203.0.113.0/24" ssh-ed25519 AAAA... ci
```

`restrict` tắt forwarding và PTY, `command=` ép chỉ chạy đúng một lệnh.

## 3. File cấu hình client

```text
# ~/.ssh/config
Host bastion
    HostName bastion.example.com
    User ops
    IdentityFile ~/.ssh/id_ed25519
    IdentitiesOnly yes

Host app-*
    User deploy
    ProxyJump bastion
    ServerAliveInterval 30
    ServerAliveCountMax 3

Host app-1
    HostName 10.0.1.11
```

Giá trị **đầu tiên khớp** được dùng, nên đặt mục cụ thể trước mục chung (và `Host *` ở cuối). `ssh -G app-1` in cấu hình cuối cùng sau khi gộp.

```bash
ssh app-1                          # tự đi qua bastion
ssh -J ops@bastion deploy@10.0.1.11
ssh app-1 'systemctl is-active myapp'
ssh -vvv app-1                     # debug bắt tay và xác thực
```

`ProxyJump` tạo kết nối end-to-end từ máy bạn tới đích, bastion chỉ chuyển tiếp TCP. Private key không cần nằm trên bastion, tốt hơn `ForwardAgent yes` (root trên máy trung gian có thể dùng agent của bạn trong lúc phiên còn mở).

## 4. Port forwarding

```mermaid
flowchart LR
    subgraph L["Máy của bạn"]
        A["psql tới localhost:15432"]
    end
    subgraph B["Bastion"]
        S["sshd"]
    end
    subgraph P["Mạng riêng"]
        DB["db.internal:5432"]
    end
    A -- "-L 15432:db.internal:5432 (mã hoá)" --> S
    S -- "TCP thường" --> DB
```

| Kiểu | Lệnh | Ý nghĩa |
|---|---|---|
| Local | `ssh -N -L 15432:db.internal:5432 bastion` | Port local trỏ tới dịch vụ phía server |
| Remote | `ssh -N -R 8080:localhost:3000 server` | Port trên server trỏ về máy bạn |
| Dynamic | `ssh -N -D 1080 bastion` | SOCKS proxy |

`-N` không chạy lệnh, `-f` đưa vào nền. Mặc định `-R` chỉ nghe trên loopback của server; mở ra ngoài cần `GatewayPorts` trong `sshd_config`.

## 5. Chép file

```bash
scp -r ./dist deploy@server:/opt/app/         # OpenSSH 9+ dùng giao thức SFTP bên dưới
sftp deploy@server
rsync -az --delete --partial -e ssh ./dist/ deploy@server:/opt/app/dist/
rsync -az --delete --dry-run ./dist/ deploy@server:/opt/app/dist/   # xem trước
```

Dấu `/` cuối nguồn trong `rsync` nghĩa là "nội dung bên trong". `--delete` xoá file thừa ở đích: luôn `--dry-run` trước. Chi tiết SFTP: [SFTP và FTPS](../ftps/01-ftps.md).

## 6. Harden sshd

```text
# /etc/ssh/sshd_config.d/10-hardening.conf
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AllowGroups ssh-users
MaxAuthTries 3
X11Forwarding no
AllowAgentForwarding no
ClientAliveInterval 300
ClientAliveCountMax 2
```

```bash
sudo sshd -t                        # kiểm tra cú pháp
sudo sshd -T | grep -i password     # giá trị thực sự đang áp dụng
sudo systemctl reload ssh           # Debian/Ubuntu; RHEL: sshd
```

`sshd` cũng lấy giá trị **đầu tiên** gặp được. Một file trong `sshd_config.d/` có số nhỏ hơn (ví dụ do cloud-init tạo) có thể thắng file của bạn, nên kiểm bằng `sshd -T`.

> [!warning] Đừng tự khoá mình ngoài cửa
> Giữ một phiên SSH đang mở, reload, rồi thử đăng nhập bằng phiên thứ hai trước khi đóng phiên cũ.

## 7. Quản lý khoá ở quy mô lớn

| Cách | Ưu | Nhược |
|---|---|---|
| Chép public key vào `authorized_keys` | Đơn giản | Khó thu hồi, khoá tồn tại mãi |
| **SSH certificate** do CA nội bộ ký, hạn ngắn | Server chỉ cần tin CA, hết hạn tự mất quyền | Cần vận hành CA |
| Truy cập qua dịch vụ cloud (AWS SSM Session Manager, IAP...) | Không mở port 22, có audit | Phụ thuộc nhà cung cấp |

```bash
# ký khoá user bằng CA, hạn 8 giờ, đăng nhập được với tên deploy
ssh-keygen -s ca_key -I alice -n deploy -V +8h alice.pub
# trên server: TrustedUserCAKeys /etc/ssh/ca.pub
```

## 8. Lỗi thường gặp

| Thông báo | Nguyên nhân hay gặp |
|---|---|
| `Permission denied (publickey)` | Sai user, sai key, quyền file lỏng, key chưa vào `authorized_keys` |
| `Too many authentication failures` | Agent thử quá nhiều key: đặt `IdentitiesOnly yes` |
| `Connection refused` | sshd không chạy hoặc sai port |
| `Connection timed out` | Firewall, security group, sai IP, không có route |
| `Broken pipe` sau khi để yên | NAT cắt kết nối rỗi: đặt `ServerAliveInterval` |

❌ Commit private key hoặc dùng chung một key cho cả nhóm.

✅ Mỗi người, mỗi máy, mỗi pipeline một key riêng; CI ưu tiên OIDC hoặc certificate ngắn hạn.

❌ `StrictHostKeyChecking no` trong script CI.

✅ Ghi sẵn host key vào `known_hosts` của CI.

## 9. Câu hỏi phỏng vấn

> [!question]- Server xác thực bạn bằng public key như thế nào?
> Client ký dữ liệu gắn với phiên hiện tại (gồm session identifier) bằng private key. Server kiểm chữ ký bằng public key trong `authorized_keys`. Private key không được gửi đi, và chữ ký không phát lại được ở phiên khác.

> [!question]- Đổi port 22 có phải là bảo mật?
> Chỉ giảm nhiễu từ bot. Biện pháp thật là tắt mật khẩu, giới hạn nguồn truy cập, cập nhật, và giới hạn user.

> [!question]- Kết nối tới DB trong mạng riêng mà không mở DB ra Internet?
> Local forward qua bastion (`-L`), hoặc VPN, hoặc dịch vụ port forwarding của cloud.

## Tham khảo

- [OpenSSH manual pages](https://www.openssh.org/manual.html)
- [OpenSSH release notes](https://www.openssh.org/releasenotes.html)
- [ssh_config(5)](https://man.openbsd.org/ssh_config)
- [sshd_config(5)](https://man.openbsd.org/sshd_config)
- [RFC 4251: SSH Protocol Architecture](https://www.rfc-editor.org/rfc/rfc4251)

---

← Bài trước: [Shell script, log và công cụ chẩn đoán](03-shell-logs-diagnostics.md) | Bài sau: [Phỏng vấn Linux: câu hỏi và tình huống](05-linux-interview.md) →
