---
title: "Shell script, log và công cụ chẩn đoán"
status: done
---

# Shell script, log và công cụ chẩn đoán

> [!summary] Tóm tắt 30 giây
> - Mọi process có `stdin` (0), `stdout` (1), `stderr` (2). Pipe nối stdout của lệnh trước vào stdin lệnh sau.
> - Script nghiêm túc: `set -Eeuo pipefail`, luôn **quote biến**, dọn dẹp bằng `trap ... EXIT`.
> - `set -e` có nhiều ngoại lệ, không thay được việc kiểm tra lỗi ở chỗ quan trọng.
> - Log hệ thống nằm trong **journal** (`journalctl`) và `/var/log`, phải có xoay vòng.
> - Máy chậm thì soi lần lượt bốn tài nguyên: **CPU, memory, disk, network**.

## Mục lục

- [1. Stream, redirect và pipe](#1-stream-redirect-và-pipe)
- [2. Quoting và khai triển](#2-quoting-và-khai-triển)
- [3. Script an toàn](#3-script-an-toàn)
- [4. Xử lý văn bản](#4-xử-lý-văn-bản)
- [5. Log](#5-log)
- [6. Chẩn đoán máy chậm](#6-chẩn-đoán-máy-chậm)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)
- [Tham khảo](#tham-khảo)

## 1. Stream, redirect và pipe

| Cú pháp | Tác dụng |
|---|---|
| `cmd > f` / `cmd >> f` | stdout ghi đè / nối thêm vào file |
| `cmd 2> f` | stderr vào file |
| `cmd > f 2>&1` | cả hai vào file (thứ tự quan trọng) |
| `cmd &> f` | như trên, riêng bash |
| `cmd < f` | stdin từ file |
| `a \| b` | stdout của `a` thành stdin của `b` |
| `diff <(a) <(b)` | process substitution (bash) |
| `cat <<'EOF'` | heredoc; quote `'EOF'` để không khai triển biến |

❌ `cmd 2>&1 > f`: stderr được nối vào **terminal** (nơi stdout đang trỏ lúc đó), sau đó chỉ stdout vào file.

✅ `cmd > f 2>&1`.

## 2. Quoting và khai triển

```bash
file="bao cao thang 1.txt"
rm $file        # ❌ tách thành 4 tham số (word splitting)
rm -- "$file"   # ✅ một tham số; -- chặn tên bắt đầu bằng dấu -
```

| Cú pháp | Nghĩa |
|---|---|
| `"$x"` | Giá trị của x, không tách từ, không glob |
| `'$x'` | Chuỗi nguyên văn `$x` |
| `"$(cmd)"` | Kết quả lệnh |
| `"$@"` | Từng tham số giữ nguyên ranh giới |
| `${x:-def}` | Dùng `def` nếu x rỗng hoặc chưa đặt |
| `${x:?thông báo}` | Dừng với lỗi nếu x rỗng hoặc chưa đặt |
| `${path##*/}` | Tên file (bỏ phần thư mục) |
| `${name%.log}` | Bỏ đuôi `.log` |
| `$(( a + 1 ))` | Số học |

## 3. Script an toàn

```bash
#!/usr/bin/env bash
# deploy.sh <artifact.tar.gz>
set -Eeuo pipefail

readonly APP_DIR=/opt/myapp
artifact=${1:?dùng: deploy.sh <artifact.tar.gz>}

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" >&2; }

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
trap 'log "lỗi ở dòng $LINENO: $BASH_COMMAND"' ERR

# Chỉ một bản deploy chạy tại một thời điểm
exec 9>/run/lock/myapp-deploy.lock
flock -n 9 || { log "đang có deploy khác"; exit 1; }

release="$APP_DIR/releases/$(date -u +%Y%m%d%H%M%S)"
mkdir -p "$release"
tar -xzf "$artifact" -C "$release"

previous=$(readlink -f "$APP_DIR/current" || true)

switch_to() {
  ln -sfn "$1" "$APP_DIR/current.new"
  mv -T "$APP_DIR/current.new" "$APP_DIR/current"   # đổi symlink một cách atomic
  sudo systemctl restart myapp
}

switch_to "$release"

if ! curl -fsS --retry 10 --retry-delay 1 --retry-all-errors http://127.0.0.1:3000/health >/dev/null; then
  log "health check thất bại, rollback"
  [[ -n "$previous" ]] && switch_to "$previous"
  exit 1
fi
log "deploy xong: $release"
```

| Tuỳ chọn | Tác dụng |
|---|---|
| `-e` | Thoát khi một lệnh đơn trả lỗi |
| `-u` | Lỗi khi dùng biến chưa đặt |
| `-o pipefail` | Pipeline lỗi nếu **bất kỳ** đoạn nào lỗi |
| `-E` | `trap ERR` được kế thừa vào hàm và subshell |

### 3.1. Những chỗ `set -e` không như bạn nghĩ

Đã chạy thử trên bash 5.2:

```bash
false | true; echo $?          # 0
set -o pipefail
false | true; echo $?          # 1

set -e
f() { false; echo "still ran"; }
f && echo yes                  # in "still ran" rồi "yes": set -e bị tắt trong vế của &&

g() { local v=$(false); echo "rc=$?"; }
g                              # rc=0: exit status của "local" che lỗi của $(false)
```

✅ Tách khai báo và gán: `local v; v=$(cmd)`.

Vòng `while` sau pipe chạy trong **subshell** nên biến mất khi ra ngoài:

```bash
n=0; printf 'a\nb\n' | while read -r l; do n=$((n+1)); done; echo $n     # 0
n=0; while read -r l; do n=$((n+1)); done < <(printf 'a\nb\n'); echo $n  # 2
```

Chạy `shellcheck script.sh` trong CI để bắt các lỗi quoting.

`bash` khác `sh`: trên Debian/Ubuntu `/bin/sh` là **dash**, không có `[[ ]]`, mảng, `<( )`, và bản cũ không có `pipefail`. Script dùng tính năng bash thì shebang phải là bash.

## 4. Xử lý văn bản

Với file `a.log`:

```text
10.0.0.1 GET /a 200
10.0.0.2 GET /b 500
10.0.0.1 GET /b 500
```

```bash
awk '{print $1}' a.log | sort | uniq -c | sort -rn   # request theo IP
#       2 10.0.0.1
#       1 10.0.0.2
awk '$4>=500 {c[$3]++} END {for (k in c) print k, c[k]}' a.log   # lỗi 5xx theo path
# /b 2
grep -rn --include='*.conf' 'listen' /etc/nginx
sed -n '10,20p' file                     # in dòng 10-20
find /var/log -name '*.log' -mtime +7 -size +100M -print
find . -name '*.tmp' -print0 | xargs -0 -r rm --    # an toàn với tên có dấu cách
jq -r '.items[] | select(.status=="failed") | .id' result.json
```

## 5. Log

```mermaid
flowchart LR
    A["Service ghi stdout, stderr"] --> J["journald"]
    B["syslog(), kernel"] --> J
    J --> R["rsyslog (nếu có)"] --> F["/var/log/*.log"]
    J --> AG["Agent: Alloy, Fluent Bit"] --> C["Kho log tập trung"]
    F --> LR["logrotate"]
```

```bash
journalctl -u myapp -f                       # theo dõi
journalctl -u myapp --since "1 hour ago" -p err
journalctl -b -1                             # lần boot trước
journalctl -k                                # log kernel
journalctl -u myapp -o json-pretty -n 1
journalctl --disk-usage
tail -F /var/log/nginx/error.log             # -F theo tên, sống qua lần xoay file
less +F file.log
```

Journal có thể chỉ nằm trong RAM (`/run/log/journal`) tuỳ distro. Muốn giữ qua reboot, đặt `Storage=persistent` trong `journald.conf` và giới hạn `SystemMaxUse=`.

```text
# /etc/logrotate.d/myapp
/var/log/myapp/*.log {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    create 0640 myapp adm
    postrotate
        systemctl kill -s HUP myapp.service
    endscript
}
```

App phải mở lại file khi nhận `HUP`. Nếu app không hỗ trợ, dùng `copytruncate` (có thể mất vài dòng lúc copy). Trong container, ghi ra stdout và để runtime xoay log. Cách ghi log có cấu trúc trong ứng dụng: xem [logging ở backend](../../04-backend/logging/01-logging.md).

## 6. Chẩn đoán máy chậm

```mermaid
flowchart TD
    A["Triệu chứng: chậm hoặc lỗi"] --> B["uptime, dmesg, systemctl --failed"]
    B --> C{"Tài nguyên nào bão hoà?"}
    C -- "CPU" --> D["top, pidstat, perf top"]
    C -- "Memory" --> E["free -h, vmstat, OOM trong journal"]
    C -- "Disk" --> F["df -h, df -i, iostat -xz"]
    C -- "Network" --> G["ss -s, ss -ti, sar -n DEV"]
    C -- "Không cái nào" --> H["Chờ phụ thuộc ngoài: strace, log app, trace"]
```

| Lệnh | Xem gì |
|---|---|
| `uptime` | Load 1, 5, 15 phút; so với `nproc` |
| `free -h` | Nhìn cột **available**, không phải `free`: Linux dùng RAM trống làm page cache |
| `vmstat 1 5` | `r` (chờ CPU), `si/so` (swap), `wa` (chờ I/O), `st` (bị hypervisor lấy) |
| `cat /proc/pressure/cpu` (`io`, `memory`) | PSI: tỷ lệ thời gian task phải chờ tài nguyên |
| `iostat -xz 1` | `%util`, `await` theo đĩa (gói `sysstat`) |
| `ss -lntp` | Port đang lắng nghe và process |
| `ss -s` | Tổng số socket theo trạng thái |
| `lsof -p PID` | File, socket process đang mở |
| `strace -f -tt -T -p PID` | System call và thời gian từng lệnh (làm chậm process, cẩn thận trên production) |
| `dmesg -T` | Lỗi phần cứng, OOM, file system |

Image tối giản thường **không có** các công cụ này. Trong container `node:24` đã thử: có `ps`, `top`, `free`, `vmstat`, `curl`, `ssh`, `openssl`; không có `ss`, `ip`, `lsof`, `strace`, `dig`, `ping`. Khi đó đọc thẳng `/proc`, hoặc dùng container debug riêng (`docker debug`, `kubectl debug`) thay vì cài thêm vào image production.

### 6.1. "Too many open files"

```bash
ulimit -n                          # giới hạn của shell hiện tại
cat /proc/1234/limits              # giới hạn thật của process đang chạy
ls /proc/1234/fd | wc -l           # đang mở bao nhiêu
```

Với service, đặt `LimitNOFILE=` trong unit. Sửa `/etc/security/limits.conf` không tác động tới service do systemd chạy. Số fd tăng mãi không giảm là dấu hiệu leak kết nối.

## 7. Lỗi thường gặp

❌ `for f in $(ls *.log)`: vỡ khi tên có dấu cách.

✅ `for f in ./*.log; do [ -e "$f" ] || continue; ...; done`.

❌ `curl http://x/install.sh | bash` từ nguồn không kiểm soát.

✅ Tải về, đọc, kiểm checksum hoặc chữ ký, rồi mới chạy.

❌ In secret bằng `set -x` trong CI.

✅ Tắt trace quanh đoạn dùng secret và dùng cơ chế mask của CI.

❌ Thấy `free` gần 0 rồi kết luận thiếu RAM.

✅ Xem `available`, swap activity và OOM log.

## 8. Câu hỏi phỏng vấn

> [!question]- `2>&1 >file` và `>file 2>&1` khác gì?
> Redirect xử lý từ trái sang phải và `2>&1` sao chép **đích hiện tại** của fd 1. Cách đầu đưa stderr ra terminal, cách sau đưa cả hai vào file.

> [!question]- `"$@"` khác `"$*"`?
> `"$@"` thành nhiều chuỗi, mỗi tham số một chuỗi. `"$*"` gộp thành một chuỗi, nối bằng ký tự đầu của `IFS`.

> [!question]- Server báo CPU thấp nhưng request chậm, tìm gì?
> Chờ I/O hoặc chờ bên ngoài: `vmstat` cột `wa`, `iostat`, số kết nối DB, pool hết chỗ, DNS chậm, giới hạn CPU của cgroup (`cpu.stat` có `nr_throttled`).

## Tham khảo

- [Bash Reference Manual](https://www.gnu.org/software/bash/manual/bash.html)
- [ShellCheck](https://www.shellcheck.net/)
- [journalctl](https://www.freedesktop.org/software/systemd/man/latest/journalctl.html)
- [logrotate(8)](https://man7.org/linux/man-pages/man8/logrotate.8.html)
- [PSI - Pressure Stall Information](https://docs.kernel.org/accounting/psi.html)
- [Brendan Gregg: Linux Performance](https://www.brendangregg.com/linuxperf.html)

---

← Bài trước: [Process, signal và systemd](02-process-signal-systemd.md) | Bài sau: [SSH: kết nối, khoá và tunnel](04-ssh.md) →
