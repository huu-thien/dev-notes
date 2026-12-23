---
title: "Linux cơ bản: filesystem, user và quyền"
status: done
---

# Linux cơ bản: filesystem, user và quyền

> [!summary] Tóm tắt 30 giây
> - Mọi thứ nằm trong **một cây thư mục** bắt đầu từ `/`. Đĩa, thiết bị, thông tin kernel đều được **mount** vào cây đó.
> - Tên file chỉ là một mục trong thư mục trỏ tới **inode**. Metadata và quyền nằm ở inode, không nằm ở tên.
> - Mỗi process chạy với một **UID/GID**. Kernel so với owner, group, others của file rồi mới cho `r`, `w`, `x`.
> - Trên thư mục, `x` là quyền **đi qua**, `w` + `x` là quyền tạo và xoá file bên trong.
> - Không chạy service bằng root và không `chmod 777`: cấp đúng user, đúng group, đúng quyền tối thiểu.

## Mục lục

- [1. Kernel, shell và distro](#1-kernel-shell-và-distro)
- [2. Cây thư mục (FHS)](#2-cây-thư-mục-fhs)
- [3. File, inode và link](#3-file-inode-và-link)
- [4. User, group và sudo](#4-user-group-và-sudo)
- [5. Quyền rwx](#5-quyền-rwx)
- [6. Ngoài rwx: ACL, capability và MAC](#6-ngoài-rwx-acl-capability-và-mac)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Kernel, shell và distro

```mermaid
flowchart TB
    U["Người dùng"] --> SH["Shell: bash, zsh, sh"]
    SH --> P["Chương trình: coreutils, nginx, node"]
    P -- "system call: open, read, fork, execve" --> K["Linux kernel"]
    K --> HW["CPU, RAM, đĩa, card mạng"]
```

- **Kernel** quản lý process, bộ nhớ, file system, mạng và thiết bị. Chương trình chỉ chạm tới phần cứng qua **system call**.
- **Shell** là một chương trình bình thường: đọc lệnh, khai triển (expand), rồi tạo process.
- **Distro** là kernel cộng bộ công cụ, trình quản lý gói và chính sách cập nhật.

| Họ distro | Ví dụ | Gói | Lệnh cài | Ghi chú |
|---|---|---|---|---|
| Debian | Debian, Ubuntu | `.deb` | `apt install` | Phổ biến cho server và image container |
| Red Hat | RHEL, Fedora, Rocky, Alma | `.rpm` | `dnf install` | Có SELinux bật sẵn |
| Alpine | Alpine | `.apk` | `apk add` | Rất nhỏ, dùng **musl** thay cho glibc, dùng BusyBox |

> [!warning]
> Image Alpine nhỏ nhưng khác glibc. Module native (ví dụ addon Node.js biên dịch sẵn) có thể không chạy. Thấy lỗi lạ thì thử bản `-slim` của Debian trước.

## 2. Cây thư mục (FHS)

| Thư mục | Chứa gì |
|---|---|
| `/etc` | Cấu hình hệ thống và service |
| `/var` | Dữ liệu thay đổi: log (`/var/log`), cache, hàng đợi, database |
| `/usr` | Chương trình và thư viện cài từ distro; `/usr/local` cho phần tự cài |
| `/opt` | Phần mềm bên thứ ba đóng gói nguyên khối |
| `/home`, `/root` | Thư mục cá nhân |
| `/tmp` | File tạm, ai cũng ghi được, có thể bị xoá khi reboot |
| `/run` | Dữ liệu runtime (PID file, socket), nằm trong RAM |
| `/proc`, `/sys` | File system ảo: kernel phơi thông tin process và thiết bị |
| `/dev` | Thiết bị: `/dev/null`, `/dev/sda` |

Trên nhiều distro hiện đại `/bin`, `/sbin`, `/lib` là symlink vào `/usr` (merged `/usr`).

```bash
cat /proc/meminfo          # thông tin RAM do kernel sinh ra lúc đọc
cat /proc/$$/status        # trạng thái chính shell đang chạy
ls -l /proc/$$/fd          # các file descriptor đang mở
df -hT                     # dung lượng theo file system
df -i                      # số inode còn trống
du -xh --max-depth=1 /var | sort -h   # thư mục nào chiếm chỗ
```

## 3. File, inode và link

Một **inode** lưu: loại file, quyền, owner, group, kích thước, thời gian, vị trí dữ liệu và **số link**. Thư mục là bảng ánh xạ `tên → số inode`.

```mermaid
flowchart LR
    D["Thư mục /tmp"] --> N1["tên f"]
    D --> N2["tên hard"]
    D --> N3["tên soft"]
    N1 --> I["inode 1774682: quyền, owner, dữ liệu"]
    N2 --> I
    N3 --> I2["inode 1774689: chứa chuỗi đường dẫn f"]
    I2 -. "phân giải theo tên" .-> N1
```

```bash
touch f
ln f hard       # hard link: thêm một tên cho cùng inode
ln -s f soft    # symbolic link: file riêng, nội dung là đường dẫn
ls -li f hard soft
rm f
cat hard        # vẫn đọc được: inode còn link
cat soft        # lỗi: No such file or directory (dangling link)
```

| | Hard link | Symbolic link |
|---|---|---|
| Trỏ tới | inode | đường dẫn |
| Xoá file gốc | Dữ liệu còn | Link hỏng |
| Khác file system | Không | Được |
| Trỏ tới thư mục | Không (trừ `.` và `..`) | Được |

Hệ quả thực tế: **`rm` chỉ gỡ tên**. Dữ liệu được giải phóng khi số link bằng 0 **và** không còn process nào mở file. Xoá một file log 20 GB mà service vẫn đang ghi thì `df` không giảm:

```bash
ls -l /proc/1234/fd        # thấy: 3 -> /var/log/app.log (deleted)
lsof +L1                   # liệt kê file đã xoá nhưng còn mở (nếu có lsof)
truncate -s 0 app.log      # cắt file tại chỗ thay vì xoá
```

Đổi tên trong cùng file system (`mv`) là thao tác **atomic**: nơi đọc thấy bản cũ hoặc bản mới, không thấy bản ghi dở. Đây là cách deploy file và ghi file cấu hình an toàn:

```bash
tmp=$(mktemp /etc/myapp/.config.XXXXXX)   # cùng file system với đích
generate_config > "$tmp"
chmod 0640 "$tmp"
mv -f "$tmp" /etc/myapp/config.yaml
```

## 4. User, group và sudo

| File | Nội dung |
|---|---|
| `/etc/passwd` | user, UID, GID chính, home, shell (không chứa mật khẩu) |
| `/etc/shadow` | hash mật khẩu, chỉ root đọc |
| `/etc/group` | group và thành viên |
| `/etc/sudoers`, `/etc/sudoers.d/` | ai được chạy gì bằng quyền của ai; sửa bằng `visudo` |

```bash
id                                            # UID, GID, group hiện tại
sudo useradd --system --no-create-home --shell /usr/sbin/nologin myapp
sudo usermod -aG docker "$USER"               # -a: THÊM, thiếu -a sẽ thay toàn bộ group phụ
```

- UID `0` là **root**: bỏ qua phần lớn kiểm tra quyền.
- Thay đổi group chỉ có hiệu lực với phiên đăng nhập mới.
- Thành viên group `docker` điều khiển được Docker daemon chạy bằng root, nên tương đương root trên máy đó.

Cấp `sudo` hẹp thay vì toàn quyền:

```text
# /etc/sudoers.d/deploy  (mở bằng: visudo -f /etc/sudoers.d/deploy)
deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart myapp.service
```

## 5. Quyền rwx

```mermaid
flowchart LR
  T["-<br/>loại: file"] --- U["rwx<br/>u: owner"] --- G["r-x<br/>g: group"] --- O["---<br/>o: others"]
```

Dòng đầy đủ của `ls -l`: `-rwxr-x---  1  myapp  web  4096  app.sh`. Ký tự đầu là loại: `-` file, `d` thư mục, `l` symlink.

| Bit | Trên file | Trên thư mục |
|---|---|---|
| `r` (4) | Đọc nội dung | Liệt kê tên bên trong |
| `w` (2) | Sửa nội dung | Tạo, xoá, đổi tên mục bên trong (cần thêm `x`) |
| `x` (1) | Chạy như chương trình | Đi qua, truy cập mục khi đã biết tên |

Kernel kiểm tra **một lớp duy nhất**: nếu bạn là owner thì chỉ xét quyền owner, kể cả khi group được nhiều hơn.

```mermaid
flowchart TD
    A["Process muốn mở file"] --> R{"UID = 0?"}
    R -- "có" --> OK["Cho phép (vẫn chịu SELinux, AppArmor, mount ro)"]
    R -- "không" --> O{"UID là owner?"}
    O -- "có" --> PO["Xét bit của u"]
    O -- "không" --> G{"Thuộc group của file?"}
    G -- "có" --> PG["Xét bit của g"]
    G -- "không" --> PT["Xét bit của o"]
```

```bash
chmod 640 config.yaml        # u=rw, g=r, o=không
chmod u+x deploy.sh          # thêm quyền chạy cho owner
chmod -R u=rwX,g=rX,o= app/  # X: chỉ thêm x cho thư mục và file vốn đã chạy được
chown -R myapp:web /opt/myapp
namei -l /var/www/site/index.html   # xem quyền của TỪNG cấp thư mục trên đường dẫn
```

`403` từ web server thường do **một thư mục cha** thiếu `x`, không phải do file. `namei -l` chỉ ra ngay.

### 5.1. umask

`umask` là các bit **bị gỡ** khỏi quyền mặc định (file xin `666`, thư mục xin `777`).

| umask | File mới | Thư mục mới |
|---|---|---|
| `022` | `644` | `755` |
| `027` | `640` | `750` |
| `077` | `600` | `700` |

### 5.2. setuid, setgid, sticky

| Bit | Số | Trên file | Trên thư mục |
|---|---|---|---|
| setuid | 4000 | Chạy với quyền owner của file (ví dụ `passwd`) | Không tác dụng trên Linux |
| setgid | 2000 | Chạy với quyền group của file | File mới kế thừa group của thư mục |
| sticky | 1000 | (bỏ qua) | Chỉ owner file (hoặc owner thư mục, root) được xoá; ví dụ `/tmp` là `1777` |

`ls -l` hiện `S` hoặc `T` viết hoa khi bit đặc biệt được bật nhưng thiếu `x`, thường là cấu hình nhầm.

```bash
sudo chmod 2775 /srv/shared          # thư mục làm chung: file mới thuộc group của thư mục
find / -xdev -perm -4000 -type f     # rà soát chương trình setuid
```

## 6. Ngoài rwx: ACL, capability và MAC

| Cơ chế | Giải quyết | Lệnh |
|---|---|---|
| **ACL** | Cấp quyền cho thêm một user/group cụ thể | `setfacl -m u:ci:rX dir`, `getfacl dir` |
| **Capabilities** | Chia quyền root thành mảnh nhỏ | `setcap cap_net_bind_service=+ep /usr/local/bin/app` |
| **SELinux / AppArmor** | Chính sách bắt buộc, chặn cả root | `getenforce`, `ls -Z`, `aa-status` |
| **Mount option** | `ro`, `noexec`, `nosuid` trên cả file system | `findmnt` |

Port dưới 1024 mặc định cần capability `CAP_NET_BIND_SERVICE` (ngưỡng chỉnh được bằng sysctl `net.ipv4.ip_unprivileged_port_start`). Vì thế không cần chạy cả app bằng root chỉ để nghe port 80: đặt reverse proxy phía trước, hoặc cấp riêng capability.

## 7. Lỗi thường gặp

❌ `chmod -R 777 /var/www` để hết lỗi 403. Mọi user và process bị chiếm đều sửa được mã nguồn.

✅ Xác định user của web server, rồi cấp đúng quyền đọc:

```bash
sudo chown -R deploy:www-data /var/www/site
sudo find /var/www/site -type d -exec chmod 750 {} +
sudo find /var/www/site -type f -exec chmod 640 {} +
```

❌ `usermod -G docker deploy` (mất hết group phụ, có thể mất quyền `sudo`).

✅ `usermod -aG docker deploy`.

❌ `rm -rf "$DIR"/*` khi `DIR` rỗng sẽ thành `rm -rf /*`.

✅ `rm -rf -- "${DIR:?DIR chưa đặt}"/*`.

❌ Xoá file log đang được ghi để giải phóng đĩa.

✅ Xoay log bằng `logrotate` hoặc `truncate`, rồi yêu cầu service mở lại file.

## 8. Câu hỏi phỏng vấn

> [!question]- Xoá file rồi mà `df` vẫn báo đầy, vì sao?
> Một process còn mở file đó. `rm` chỉ gỡ tên, inode và dữ liệu còn đến khi file descriptor cuối đóng. Tìm bằng `lsof +L1` hoặc `ls -l /proc/*/fd`, rồi restart/reload process hoặc truncate qua `/proc/PID/fd/N`.

> [!question]- `df` còn trống mà báo "No space left on device"?
> Hết **inode** (`df -i`), thường do hàng triệu file nhỏ. Cũng có thể do quota, do phần block dành riêng cho root, hoặc đang ghi vào một mount khác với mount bạn kiểm tra.

> [!question]- User có quyền `644` trên file nhưng thư mục cha là `700` của người khác, đọc được không?
> Không. Cần quyền `x` trên **mọi** thư mục trong đường dẫn.

> [!question]- File `-r--r--r--` thuộc user khác, nằm trong thư mục bạn có `wx`. Xoá được không?
> Được. Xoá là sửa **thư mục**, không phải sửa file. Ngoại lệ: thư mục có sticky bit.

> [!question]- Vì sao không nên chạy app trong container bằng root?
> Mặc định UID 0 trong container chính là UID 0 của host (trừ khi dùng user namespace hoặc rootless). Lỗ hổng thoát container hoặc mount nhầm thư mục host sẽ gây thiệt hại ở mức root.

## Tham khảo

- [Filesystem Hierarchy Standard 3.0](https://refspecs.linuxfoundation.org/FHS_3.0/fhs/index.html)
- [man 7 inode](https://man7.org/linux/man-pages/man7/inode.7.html)
- [man 7 path_resolution](https://man7.org/linux/man-pages/man7/path_resolution.7.html)
- [man 7 capabilities](https://man7.org/linux/man-pages/man7/capabilities.7.html)
- [GNU Coreutils manual](https://www.gnu.org/software/coreutils/manual/coreutils.html)

---

Bài sau: [Process, signal và systemd](02-process-signal-systemd.md) →
