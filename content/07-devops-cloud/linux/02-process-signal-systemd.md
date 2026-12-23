---
title: "Process, signal và systemd"
status: done
---

# Process, signal và systemd

> [!summary] Tóm tắt 30 giây
> - Process được tạo bằng `fork` rồi `execve`. Cha phải `wait` con, nếu không con thành **zombie**.
> - **Signal** là thông báo bất đồng bộ. `SIGTERM` xin dừng (bắt được), `SIGKILL` và `SIGSTOP` không bắt được.
> - Exit code `0` là thành công. Bị signal `n` giết thì shell báo `128 + n` (`137` = SIGKILL, `143` = SIGTERM).
> - **PID 1** (đặc biệt trong container) không nhận hành vi mặc định của signal: phải tự đăng ký handler.
> - **systemd** quản lý service: khởi động, restart, giới hạn tài nguyên, log. Viết unit file thay vì `nohup ... &`.

## Mục lục

- [1. Vòng đời process](#1-vòng-đời-process)
- [2. Signal](#2-signal)
- [3. Job control và chạy nền](#3-job-control-và-chạy-nền)
- [4. systemd](#4-systemd)
- [5. cgroup và OOM killer](#5-cgroup-và-oom-killer)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Vòng đời process

```mermaid
sequenceDiagram
    participant Sh as Shell (cha)
    participant Ch as Process con
    participant K as Kernel
    Sh->>K: fork()
    K-->>Ch: bản sao của cha (copy-on-write)
    Ch->>K: execve("/usr/bin/node")
    Note over Ch: cùng PID, mã chương trình mới
    Ch->>K: exit(code)
    Note over Ch: trạng thái Z cho đến khi cha wait
    Sh->>K: waitpid()
    K-->>Sh: exit status
```

| Trạng thái (cột `STAT`) | Nghĩa |
|---|---|
| `R` | Đang chạy hoặc sẵn sàng chạy |
| `S` | Ngủ, đánh thức được bằng signal |
| `D` | Ngủ **không ngắt được**, thường chờ đĩa hoặc NFS. `kill -9` chưa có tác dụng cho đến khi I/O xong |
| `T` | Bị dừng (`SIGSTOP`, `Ctrl+Z`) |
| `Z` | Zombie: đã chết, chờ cha đọc exit status |

```bash
ps -eo pid,ppid,user,stat,%cpu,%mem,rss,etime,cmd --sort=-%cpu | head
ps -ef --forest          # cây process
pgrep -af node           # tìm theo tên, kèm dòng lệnh
top                      # hoặc htop
```

**Zombie** không tốn CPU hay RAM đáng kể, chỉ giữ một mục trong bảng PID. Không kill được zombie: phải để cha gọi `wait`, hoặc kết thúc process cha. **Orphan** là con có cha chết trước, được PID 1 (hoặc subreaper) nhận nuôi và reap.

## 2. Signal

| Signal | Số | Mặc định | Dùng khi |
|---|---|---|---|
| `SIGHUP` | 1 | Kết thúc | Mất terminal; nhiều daemon dùng để **reload** cấu hình |
| `SIGINT` | 2 | Kết thúc | `Ctrl+C` |
| `SIGQUIT` | 3 | Core dump | `Ctrl+\`; nginx dùng để shutdown êm |
| `SIGKILL` | 9 | Kết thúc ngay | Phương án cuối, không bắt được |
| `SIGTERM` | 15 | Kết thúc | Yêu cầu dừng bình thường (mặc định của `kill`) |
| `SIGSTOP` / `SIGCONT` | 19 / 18 | Dừng / chạy tiếp | Tạm dừng, không bắt được `SIGSTOP` |
| `SIGPIPE` | 13 | Kết thúc | Ghi vào pipe không còn ai đọc |
| `SIGCHLD` | 17 | Bỏ qua | Con đổi trạng thái |

Số trên áp dụng cho x86-64 và ARM64. Dùng **tên** trong script cho chắc.

```bash
kill 1234            # SIGTERM
kill -HUP 1234       # reload
kill -KILL 1234      # ép chết
kill -0 1234         # chỉ kiểm tra process tồn tại và mình có quyền gửi signal
kill -- -1234        # gửi cho cả process group 1234
pkill -f 'node server.js'
```

### 2.1. Exit code

| Code | Nghĩa |
|---|---|
| `0` | Thành công |
| `1`-`125` | Lỗi do chương trình quy định |
| `124` | `timeout` hết giờ |
| `126` | Tìm thấy file nhưng không chạy được (thiếu quyền `x`) |
| `127` | Không tìm thấy lệnh |
| `137` | `128 + 9`: bị SIGKILL (hay gặp khi OOM hoặc quá thời gian dừng) |
| `143` | `128 + 15`: bị SIGTERM |

Kết quả chạy thử trên Debian 12 (bash 5.2):

```text
$ sleep 30 & p=$!; kill -9 $p; wait $p; echo $?
137
$ sleep 30 & p=$!; kill $p; wait $p; echo $?
143
$ timeout 1 sleep 5; echo $?
124
```

### 2.2. Graceful shutdown

```js
// server.js
import http from 'node:http';

const server = http.createServer((req, res) => res.end('ok'));
server.listen(3000);

let stopping = false;
function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`nhận ${signal}, ngừng nhận kết nối mới`);
  server.close(() => process.exit(0));          // chờ request đang chạy xong
  server.closeIdleConnections();
  setTimeout(() => process.exit(1), 10_000).unref();   // chặn trên
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
```

Orchestrator gửi `SIGTERM`, đợi một khoảng (Docker mặc định 10 giây, Kubernetes 30 giây, systemd `DefaultTimeoutStopSec` thường 90 giây), rồi `SIGKILL`. Thời gian tự giới hạn của app phải **ngắn hơn** khoảng đó.

### 2.3. PID 1 trong container

Kernel bỏ qua signal có hành vi mặc định nếu gửi tới PID 1 của namespace từ bên trong. Chạy thử trong container `node:24`, script là PID 1:

```text
pid=1
survived TERM as PID 1
survived KILL too
```

Hệ quả: app là PID 1 mà không bắt `SIGTERM` thì `docker stop` phải chờ hết thời gian rồi giết. Cách xử lý:

❌ `CMD npm start` (shell form: `sh` là PID 1, có thể không chuyển tiếp signal).

✅ `CMD ["node", "server.js"]` và đăng ký handler, hoặc chạy với `docker run --init` để có một init nhỏ làm PID 1, chuyển tiếp signal và reap zombie.

Script entrypoint nên kết thúc bằng `exec "$@"` để chương trình chính thay thế shell:

```bash
#!/bin/sh
set -e
: "${DATABASE_URL:?thiếu DATABASE_URL}"
exec "$@"
```

## 3. Job control và chạy nền

```bash
long_task &                 # chạy nền trong shell hiện tại
jobs; fg %1; bg %1          # Ctrl+Z rồi bg để tiếp tục ở nền
nohup long_task > out.log 2>&1 &    # bỏ qua SIGHUP khi đóng terminal
tmux new -s deploy          # phiên terminal sống qua lần mất SSH; tmux attach -t deploy
```

`nohup` và `tmux` hợp cho việc làm tay một lần. Service chạy lâu dài phải dùng systemd (hoặc container runtime).

## 4. systemd

systemd là PID 1 trên hầu hết distro phổ biến. Nó đọc các **unit**: `.service`, `.timer`, `.socket`, `.mount`, `.target`...

| Vị trí unit | Ai tạo | Độ ưu tiên |
|---|---|---|
| `/etc/systemd/system/` | Quản trị viên | Cao nhất |
| `/run/systemd/system/` | Sinh lúc chạy | Giữa |
| `/usr/lib/systemd/system/` | Gói của distro | Thấp nhất |

### 4.1. Một unit hoàn chỉnh

```ini
# /etc/systemd/system/myapp.service
[Unit]
Description=My API
After=network-online.target postgresql.service
Wants=network-online.target
StartLimitIntervalSec=60
StartLimitBurst=5

[Service]
Type=exec
User=myapp
Group=myapp
WorkingDirectory=/opt/myapp/current
EnvironmentFile=/etc/myapp/env
ExecStart=/usr/bin/node server.js
ExecReload=/bin/kill -HUP $MAINPID
Restart=on-failure
RestartSec=2
TimeoutStopSec=20

# Giới hạn tài nguyên (cgroup v2)
MemoryMax=512M
CPUQuota=80%
TasksMax=200
LimitNOFILE=65536

# Hardening
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
StateDirectory=myapp

[Install]
WantedBy=multi-user.target
```

| Khoá | Ý nghĩa |
|---|---|
| `After=` | Chỉ quy định **thứ tự**, không kéo unit kia lên |
| `Wants=` / `Requires=` | Kéo unit kia lên (yếu / mạnh), không quy định thứ tự |
| `Type=exec` | Coi là đã khởi động khi `execve` thành công, bắt được lỗi thiếu file/user |
| `Type=notify` | App tự báo sẵn sàng qua `sd_notify` |
| `Restart=on-failure` | Restart khi exit code khác 0, bị signal bất thường, timeout |
| `ProtectSystem=strict` | Cả hệ thống file chỉ đọc; thư mục ghi khai báo qua `StateDirectory=` hoặc `ReadWritePaths=` |

```bash
sudo systemctl daemon-reload              # sau khi sửa unit file
sudo systemctl enable --now myapp         # bật khi boot và chạy ngay
systemctl status myapp
sudo systemctl restart myapp
sudo systemctl edit myapp                 # tạo drop-in override, không sửa file gốc
systemctl cat myapp                       # xem unit sau khi gộp override
systemctl list-units --failed
journalctl -u myapp -f
systemd-analyze security myapp            # chấm điểm hardening
```

`enable` chỉ tạo liên kết để chạy khi boot, `start` chạy ngay. Hai việc độc lập.

### 4.2. Timer thay cho cron

```ini
# /etc/systemd/system/backup.service
[Service]
Type=oneshot
ExecStart=/usr/local/bin/backup.sh

# /etc/systemd/system/backup.timer
[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true
RandomizedDelaySec=10m

[Install]
WantedBy=timers.target
```

| | cron | systemd timer |
|---|---|---|
| Log | Mail hoặc tự chuyển hướng | Vào journal |
| Máy tắt đúng giờ chạy | Bỏ lỡ | `Persistent=true` chạy bù |
| Chạy chồng | Có thể | Không: unit đang chạy thì không khởi động thêm |
| Giới hạn tài nguyên | Không | Có, như mọi service |

Cú pháp cron: `phút giờ ngày tháng thứ lệnh`, ví dụ `30 2 * * * /usr/local/bin/backup.sh`. Cron có `PATH` rất ngắn: dùng đường dẫn tuyệt đối.

### 4.3. Thay đổi đáng chú ý ở bản mới

**systemd 258** đã gỡ hỗ trợ **cgroup v1**, **systemd 260** đã gỡ hỗ trợ **script SysV** (`/etc/init.d`). Bản mới nhất là 263 (12/2026), còn distro LTS thường dùng bản cũ hơn (`systemctl --version`). Khi nâng distro, kiểm tra còn phần mềm nào dựa vào hai thứ này không.

## 5. cgroup và OOM killer

**cgroup** giới hạn và đo tài nguyên của một nhóm process. systemd và container đều dựng trên nó.

Khi hết bộ nhớ (toàn máy hoặc trong cgroup), kernel chọn process để giết:

```bash
journalctl -k | grep -i -E 'out of memory|oom-kill'
cat /sys/fs/cgroup/system.slice/myapp.service/memory.events   # oom_kill N
```

Giới hạn CPU khác giới hạn RAM: vượt CPU thì bị **throttle** (chậm lại), vượt RAM thì bị **giết**.

## 6. Lỗi thường gặp

❌ `kill -9` ngay từ đầu: mất dữ liệu trong buffer, lock file và kết nối bị bỏ lại.

✅ `kill` (SIGTERM), chờ, rồi mới `kill -9`.

❌ `Restart=always` không giới hạn, app lỗi cấu hình khởi động lại liên tục làm ngập log.

✅ Đặt `RestartSec`, `StartLimitIntervalSec`, `StartLimitBurst` và cảnh báo khi unit `failed`.

❌ Để secret trong `Environment=` của unit file (mọi user đọc được bằng `systemctl show`).

✅ Dùng `EnvironmentFile=` quyền `600`, hoặc tốt hơn là `LoadCredential=` / secret manager.

❌ Sửa unit rồi `restart` mà quên `daemon-reload`.

## 7. Câu hỏi phỏng vấn

> [!question]- `SIGTERM` và `SIGKILL` khác nhau thế nào?
> `SIGTERM` chuyển tới process, app bắt được để đóng kết nối, ghi dữ liệu. `SIGKILL` do kernel thực hiện, app không được chạy thêm dòng nào.

> [!question]- Container exit code 137 nghĩa là gì?
> `128 + 9`: bị SIGKILL. Hai nguyên nhân hay gặp: vượt giới hạn memory (xem `OOMKilled` trong `docker inspect` hoặc `kubectl describe pod`), hoặc không thoát kịp sau `SIGTERM`.

> [!question]- Zombie khác orphan?
> Zombie đã chết nhưng cha chưa `wait`. Orphan còn sống nhưng cha đã chết, được init nhận nuôi.

> [!question]- Load average 8 trên máy 4 core có chắc là thiếu CPU?
> Không. Load của Linux đếm cả process ở trạng thái `D` (chờ I/O). Cần xem thêm `%wa`, `vmstat`, pressure stall (`/proc/pressure/*`).

## Tham khảo

- [man 7 signal](https://man7.org/linux/man-pages/man7/signal.7.html)
- [man 2 fork](https://man7.org/linux/man-pages/man2/fork.2.html)
- [systemd.service](https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html)
- [systemd.exec (hardening)](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html)
- [systemd.timer](https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html)
- [systemd NEWS](https://github.com/systemd/systemd/blob/main/NEWS)
- [Control Group v2](https://docs.kernel.org/admin-guide/cgroup-v2.html)

---

← Bài trước: [Linux cơ bản: filesystem, user và quyền](01-linux-basics.md) | Bài sau: [Shell script, log và công cụ chẩn đoán](03-shell-logs-diagnostics.md) →
