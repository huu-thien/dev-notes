---
title: "Phỏng vấn Linux: câu hỏi và tình huống"
status: done
---

# Phỏng vấn Linux: câu hỏi và tình huống

> [!summary] Tóm tắt 30 giây
> - Người phỏng vấn muốn nghe **quy trình điều tra**, không chỉ tên lệnh.
> - Trả lời theo khung: quan sát triệu chứng → giả thuyết → lệnh kiểm chứng → khắc phục → phòng ngừa.
> - Nắm chắc: quyền file, inode, process/signal, systemd, log, SSH.

## Mục lục

- [1. Khung trả lời tình huống](#1-khung-trả-lời-tình-huống)
- [2. Câu hỏi khái niệm](#2-câu-hỏi-khái-niệm)
- [3. Tình huống](#3-tình-huống)
- [4. Bài tay nghề ngắn](#4-bài-tay-nghề-ngắn)
- [5. Bảng ôn nhanh](#5-bảng-ôn-nhanh)
- [Tham khảo](#tham-khảo)

## 1. Khung trả lời tình huống

```mermaid
flowchart LR
    A["Triệu chứng và phạm vi"] --> B["Thay đổi gần đây"]
    B --> C["Giả thuyết"]
    C --> D["Đo để loại trừ"]
    D --> E["Giảm thiểu"]
    E --> F["Nguyên nhân gốc và phòng ngừa"]
```

| Câu trả lời yếu | Câu trả lời tốt |
|---|---|
| "Em restart server" | "Em thu thập log, `top`, `df` trước, rồi mới restart nếu cần khôi phục gấp" |
| "Em chmod 777" | "Em xem process chạy bằng user nào và `namei -l` đường dẫn" |
| "Em kill -9" | "Em gửi SIGTERM, chờ, xem trạng thái `D` hay không" |

## 2. Câu hỏi khái niệm

> [!question]- Khi gõ `ls -l` và Enter, chuyện gì xảy ra?
> Shell đọc dòng lệnh, khai triển alias, biến, glob. Tìm `ls` trong `PATH`. `fork` tạo con, con `execve` file thực thi, dynamic linker nạp thư viện. `ls` gọi `openat`, `getdents64`, `statx`, ghi kết quả ra fd 1. Con `exit`, shell `waitpid` và lưu `$?`.

> [!question]- Process khác thread?
> Process có không gian địa chỉ riêng. Thread trong cùng process chia sẻ bộ nhớ và file descriptor. Trên Linux cả hai tạo bằng `clone`, khác ở cờ chia sẻ.

> [!question]- Virtual memory, RSS, page cache là gì?
> Virtual size là vùng địa chỉ đã xin, chưa chắc có RAM. RSS là phần đang nằm trong RAM (gồm cả trang chia sẻ). Page cache là RAM giữ nội dung file để đọc nhanh, lấy lại được khi cần.

> [!question]- File descriptor là gì?
> Số nguyên trỏ tới một mục trong bảng file đang mở của process: file, socket, pipe, thiết bị. 0, 1, 2 là stdin, stdout, stderr.

> [!question]- Hard link và symlink?
> Hard link là thêm một tên cho cùng inode. Symlink là file riêng chứa đường dẫn, có thể hỏng khi đích mất. Xem [filesystem](01-linux-basics.md).

> [!question]- `chmod 4755` nghĩa là gì, rủi ro gì?
> setuid cộng `rwxr-xr-x`: chương trình chạy với quyền owner. Nếu owner là root và chương trình có lỗi thì người dùng thường leo quyền được.

## 3. Tình huống

### 3.1. Đĩa đầy lúc 3 giờ sáng

```bash
df -h; df -i
du -xh --max-depth=1 / 2>/dev/null | sort -h | tail
lsof +L1
journalctl --disk-usage
docker system df          # nếu máy chạy Docker
```

Giảm thiểu: xoá artifact hoặc cache có thể tạo lại, `journalctl --vacuum-size=500M`, truncate log đang mở. Phòng ngừa: logrotate, cảnh báo theo **tốc độ đầy** (dự báo vài giờ tới) chứ không chỉ theo ngưỡng, tách phân vùng dữ liệu.

❌ `docker system prune -a --volumes` trên máy production mà không xem nội dung: volume có thể chứa dữ liệu thật.

### 3.2. Service không khởi động sau khi deploy

```bash
systemctl status myapp
journalctl -u myapp -n 100 --no-pager
systemctl cat myapp
sudo -u myapp /usr/bin/node /opt/myapp/current/server.js   # tái hiện đúng user
ss -lntp | grep 3000                                       # port bị chiếm?
namei -l /opt/myapp/current/server.js
```

| Dấu hiệu | Nguyên nhân |
|---|---|
| `status=203/EXEC` | Sai đường dẫn `ExecStart` hoặc thiếu quyền chạy |
| `status=217/USER` | User trong unit không tồn tại |
| `EADDRINUSE` | Port đã bị process khác giữ |
| `EACCES` khi ghi | `ProtectSystem=strict` hoặc quyền thư mục |
| `start-limit-hit` | Crash lặp; sửa lỗi rồi `systemctl reset-failed` |

### 3.3. CPU 100%

`top` để tìm PID, `top -H -p PID` để tìm thread. Với Node.js một thread 100% nghĩa là event loop bị chặn: lấy CPU profile (xem [event loop](../../02-languages/javascript/20-event-loop.md)). Nếu `%sy` cao: nhiều system call hoặc context switch. Nếu `%st` cao: máy ảo bị hypervisor giành CPU.

### 3.4. Không SSH được vào server

1. `ping`/`nc -vz host 22` từ nhiều nguồn: mạng hay dịch vụ?
2. Kiểm firewall, security group, route.
3. `ssh -vvv` xem dừng ở bước nào: TCP, host key, hay xác thực.
4. Vào bằng console của nhà cung cấp: đĩa đầy, OOM, `sshd -t` lỗi, quyền home bị đổi.

### 3.5. Memory tăng dần

Vẽ RSS theo thời gian. Phân biệt **leak** (tăng mãi, GC không lấy lại) với cache hợp lệ (đi ngang). Đặt `MemoryMax` để giới hạn vùng ảnh hưởng, lấy heap snapshot, sửa nguyên nhân. Restart định kỳ chỉ là giảm đau.

## 4. Bài tay nghề ngắn

Đếm 5 IP gọi nhiều nhất trong access log dạng combined:

```bash
awk '{print $1}' access.log | sort | uniq -c | sort -rn | head -5
```

Tỷ lệ lỗi 5xx (cột 9 là status):

```bash
awk '{t++} $9 ~ /^5/ {e++} END {if (t) printf "%.2f%%\n", e*100/t}' access.log
```

Nén log cũ hơn 7 ngày, an toàn với tên có dấu cách:

```bash
find /var/log/myapp -type f -name '*.log' -mtime +7 -exec gzip -- {} +
```

Chờ một port mở, tối đa 30 giây, không cần `nc`:

```bash
timeout 30 bash -c 'until (exec 3<>/dev/tcp/127.0.0.1/5432) 2>/dev/null; do sleep 1; done'
```

## 5. Bảng ôn nhanh

| Cần biết | Lệnh |
|---|---|
| Ai đang nghe port | `ss -lntp` |
| Process mở file nào | `lsof -p PID` |
| Giới hạn của process | `cat /proc/PID/limits` |
| Log service | `journalctl -u NAME -f` |
| Vì sao bị OOM | `journalctl -k`, `memory.events` |
| Quyền cả đường dẫn | `namei -l PATH` |
| Cấu hình sshd thật | `sshd -T` |
| Đổi nguyên tử | `mv` trong cùng file system |

## Tham khảo

- [Linux man-pages](https://man7.org/linux/man-pages/)
- [The Linux kernel documentation](https://docs.kernel.org/)
- [Google SRE Book: Effective Troubleshooting](https://sre.google/sre-book/effective-troubleshooting/)

---

← Bài trước: [SSH: kết nối, khoá và tunnel](04-ssh.md) | Bài sau: [Mạng cho DevOps: TCP/IP, port và subnet](../networking/01-networking.md) →
