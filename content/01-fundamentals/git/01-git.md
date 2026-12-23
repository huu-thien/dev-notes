---
title: "Git: mô hình, lệnh thường dùng và cứu nguy"
status: done
---

# Git: mô hình, lệnh thường dùng và cứu nguy

> [!summary] Tóm tắt 30 giây
> - Commit là **ảnh chụp** toàn bộ dự án, trỏ về commit cha. Branch chỉ là **con trỏ** tới một commit.
> - Ba khu vực: **working tree** → `add` → **index (staging)** → `commit` → **repository**.
> - `merge` giữ lịch sử, `rebase` viết lại lịch sử. **Không rebase commit người khác đang dùng.**
> - Lỡ tay thì xem `git reflog`: commit hiếm khi mất ngay.

## Mục lục

- [1. Mô hình](#1-mô-hình)
- [2. Cài đặt và bắt đầu](#2-cài-đặt-và-bắt-đầu)
- [3. Branch](#3-branch)
- [4. Commit](#4-commit)
- [5. Đồng bộ với remote](#5-đồng-bộ-với-remote)
- [6. Merge và rebase](#6-merge-và-rebase)
- [7. Conflict](#7-conflict)
- [8. Hoàn tác](#8-hoàn-tác)
- [9. Sửa lịch sử](#9-sửa-lịch-sử)
- [10. Stash, cherry-pick, worktree](#10-stash-cherry-pick-worktree)
- [11. Tìm thủ phạm](#11-tìm-thủ-phạm)
- [12. Quy trình làm việc](#12-quy-trình-làm-việc)
- [13. Câu hỏi phỏng vấn](#13-câu-hỏi-phỏng-vấn)

## 1. Mô hình

```mermaid
flowchart LR
    W["Working tree<br/>file bạn đang sửa"] -- "git add" --> I["Index / staging"]
    I -- "git commit" --> L["Local repository"]
    L -- "git push" --> R["Remote (origin)"]
    R -- "git fetch" --> L
    L -- "git switch / restore" --> W
```

| Khái niệm | Ý nghĩa |
|---|---|
| **commit** | Snapshot + tác giả + message + commit cha; định danh bằng hash |
| **branch** | Con trỏ di chuyển theo commit mới |
| **tag** | Con trỏ cố định, thường đánh dấu bản phát hành |
| **HEAD** | Vị trí bạn đang đứng (thường trỏ vào một branch) |
| **origin/main** | Bản ghi nhớ của bạn về `main` trên remote tại lần `fetch` gần nhất |

Cách chỉ commit: `HEAD~1` (cha), `HEAD~3` (lùi 3), `HEAD^2` (cha thứ hai của merge commit).

## 2. Cài đặt và bắt đầu

```bash
git config --global user.name "Tên bạn"
git config --global user.email "you@example.com"
git config --global init.defaultBranch main
git config --global pull.rebase true          # pull không tạo merge commit thừa
git config --global rerere.enabled true       # nhớ cách đã giải conflict

git init                                      # repo mới
git clone <url>                               # lấy repo có sẵn
```

`.gitignore` chỉ có tác dụng với file **chưa được theo dõi**. Đã lỡ commit thì:

```bash
git rm --cached .env      # bỏ theo dõi, giữ file trên máy
```

> [!warning] Lỡ commit secret
> Xoá file ở commit sau **không đủ**, secret vẫn nằm trong lịch sử. Việc đầu tiên là **đổi (rotate) secret**, sau đó mới dọn lịch sử bằng `git filter-repo`.

## 3. Branch

```bash
git branch                      # nhánh local
git branch -a                   # cả nhánh remote
git switch -c feature/login     # tạo và chuyển sang
git switch main                 # chuyển nhánh
git switch -                    # quay lại nhánh vừa đứng
git branch -m ten-moi           # đổi tên nhánh hiện tại
git branch -m cu moi            # đổi tên nhánh khác
git branch -d feature/login     # xoá nếu đã merge
git branch -D feature/login     # xoá kể cả chưa merge
git push origin --delete feature/login   # xoá trên remote
git fetch --prune               # dọn origin/* đã bị xoá trên remote
```

> [!note]
> Đổi tên nhánh là `git branch -m`. `git checkout -m` là lệnh khác (merge khi chuyển nhánh).

## 4. Commit

```bash
git status                      # đang đổi gì
git diff                        # thay đổi chưa add
git diff --staged               # thay đổi sẽ vào commit
git add -p                      # chọn từng đoạn để add
git commit -m "fix: chặn đặt hàng khi giỏ rỗng"
git log --oneline --graph --all
```

Commit tốt: **một ý**, build được, message nói **vì sao**.

### Conventional Commits

```text
<type>(<scope>): <mô tả ngắn, thể mệnh lệnh>

<phần thân: vì sao, ảnh hưởng gì>
```

| type | Dùng cho |
|---|---|
| `feat` | Tính năng mới |
| `fix` | Sửa bug |
| `refactor` | Đổi cấu trúc, không đổi hành vi |
| `perf` | Cải thiện hiệu năng |
| `test` | Thêm, sửa test |
| `docs` | Tài liệu |
| `style` | Định dạng code (khoảng trắng, dấu chấm phẩy), không đổi logic |
| `build`, `ci` | Hệ thống build, pipeline |
| `chore` | Việc lặt vặt khác |

Thay đổi phá tương thích: `feat!: ...` hoặc dòng `BREAKING CHANGE:` ở cuối.

## 5. Đồng bộ với remote

```bash
git remote -v
git fetch                       # tải về, chưa đụng vào code của bạn
git pull                        # fetch + merge hoặc rebase
git push -u origin feature/login   # lần đầu: đặt upstream
git push                           # các lần sau
```

Push bị từ chối (`non-fast-forward`) nghĩa là remote có commit bạn chưa có: `git pull --rebase` rồi push lại.

## 6. Merge và rebase

Bắt đầu:

```mermaid
gitGraph
    commit id: "A"
    commit id: "B"
    branch feature
    commit id: "E"
    commit id: "F"
    checkout main
    commit id: "C"
    commit id: "D"
```

### Merge

```bash
git switch feature
git merge main
```

Tạo một **merge commit** có hai cha. Hash cũ giữ nguyên.

```mermaid
gitGraph
    commit id: "A"
    commit id: "B"
    branch feature
    commit id: "E"
    commit id: "F"
    checkout main
    commit id: "C"
    commit id: "D"
    checkout feature
    merge main id: "M"
```

### Rebase

```bash
git switch feature
git rebase main
git push --force-with-lease     # vì lịch sử đã đổi
```

Git **chép lại** E, F lên sau D thành E', F' (hash mới):

```mermaid
gitGraph
    commit id: "A"
    commit id: "B"
    commit id: "C"
    commit id: "D"
    branch feature
    commit id: "E'"
    commit id: "F'"
```

| | Merge | Rebase |
|---|---|---|
| Lịch sử | Giữ nguyên, có rẽ nhánh | Thẳng |
| Hash | Không đổi | Đổi |
| Conflict | Giải một lần | Có thể giải ở từng commit |
| Dùng khi | Nhánh chung | Dọn nhánh **của riêng bạn** trước khi review |

> [!warning] `--force-with-lease` thay cho `--force`
> Nó từ chối đẩy nếu remote đã có commit mà bạn chưa thấy, tránh đè mất việc của người khác.

## 7. Conflict

```text
<<<<<<< HEAD
const timeout = 3000;
=======
const timeout = 5000;
>>>>>>> feature/login
```

1. Sửa file thành nội dung đúng, xoá hết dấu `<<<<<<<`, `=======`, `>>>>>>>`.
2. Chạy test.
3. `git add <file>` rồi `git merge --continue` (hoặc `git rebase --continue`).

Bỏ cuộc: `git merge --abort`, `git rebase --abort`.

> [!note] "ours" và "theirs" đảo ngược khi rebase
> Khi **merge**, `ours` là nhánh bạn đang đứng. Khi **rebase**, `ours` là nhánh đích (`main`), còn `theirs` là commit của chính bạn đang được chép lại.

## 8. Hoàn tác

| Muốn | Lệnh | Mất dữ liệu? |
|---|---|---|
| Bỏ thay đổi chưa add của một file | `git restore file` | **Có**, không lấy lại được |
| Bỏ khỏi staging, giữ thay đổi | `git restore --staged file` | Không |
| Lấy file từ commit cũ | `git restore --source=<hash> file` | Ghi đè bản đang sửa |
| Sửa commit cuối (chưa push) | `git commit --amend` | Không |
| Bỏ commit, giữ thay đổi **đã staged** | `git reset --soft HEAD~1` | Không |
| Bỏ commit, giữ thay đổi **chưa staged** | `git reset HEAD~1` (mixed, mặc định) | Không |
| Bỏ commit và cả thay đổi | `git reset --hard HEAD~1` | **Có** |
| Đảo ngược commit đã push | `git revert <hash>` | Không |

```mermaid
flowchart TD
    Q{"Commit đã push<br/>lên nhánh chung?"} -- "rồi" --> V["git revert<br/>tạo commit đảo ngược"]
    Q -- "chưa" --> R{"Còn cần<br/>thay đổi đó?"}
    R -- "còn" --> S["git reset --soft / --mixed"]
    R -- "không" --> H["git reset --hard"]
```

Revert một merge commit phải chỉ cha được giữ làm gốc:

```bash
git revert -m 1 <merge-commit>
```

Sau đó nếu muốn merge lại nhánh đó, phải **revert chính commit revert**, vì Git coi các commit cũ đã được merge rồi.

### Cứu bằng reflog

```bash
git reflog
# a1b2c3d HEAD@{0}: reset: moving to HEAD~3
# 9f8e7d6 HEAD@{1}: commit: feat: thêm giỏ hàng
git switch -c cuu-ho 9f8e7d6
```

Reflog chỉ có ở máy bạn và bị dọn sau một thời gian (mặc định 90 ngày). Thay đổi **chưa từng commit hoặc add** thì reflog không cứu được.

## 9. Sửa lịch sử

```bash
git rebase -i HEAD~3
```

```text
pick   9bd70cc feat: form đăng nhập
squash 44fa9a0 sửa lỗi chính tả        ← gộp vào commit TRÊN nó
reword 8c6fb49 wip                     ← đổi message
```

| Lệnh | Tác dụng |
|---|---|
| `pick` | Giữ nguyên |
| `reword` | Đổi message |
| `edit` | Dừng lại để sửa nội dung |
| `squash` | Gộp, giữ cả hai message |
| `fixup` | Gộp, bỏ message |
| `drop` | Xoá commit |

Thứ tự trong danh sách là **cũ trước, mới sau**, ngược với `git log`.

Tự động gộp bản sửa: `git commit --fixup <hash>` rồi `git rebase -i --autosquash <hash>~1`.

## 10. Stash, cherry-pick, worktree

```bash
git stash push -u -m "dở form đăng ký"   # -u gồm cả file mới
git stash list
git stash show -p stash@{0}
git stash pop                            # áp lại và xoá khỏi danh sách
git stash apply stash@{0}                # áp lại, vẫn giữ
git stash drop stash@{0}

git cherry-pick <hash>                   # chép một commit sang nhánh hiện tại

git worktree add ../du-an-hotfix main    # thêm thư mục làm việc thứ hai, khỏi stash
git worktree remove ../du-an-hotfix
```

## 11. Tìm thủ phạm

```bash
git blame -L 10,20 src/app.ts        # ai sửa dòng nào
git log -p -S "calculateTax"         # commit nào thêm/bớt chuỗi này

git bisect start
git bisect bad                       # bản hiện tại lỗi
git bisect good v1.2.0               # bản này còn tốt
# Git checkout giữa chừng, bạn test rồi gõ good hoặc bad cho đến khi ra
git bisect reset
```

Tự động hoá: `git bisect run npm test`.

## 12. Quy trình làm việc

| Mô hình | Cách làm | Hợp với |
|---|---|---|
| **GitHub Flow** | `main` luôn deploy được; nhánh ngắn, PR, merge | Web, deploy liên tục |
| **Trunk-based** | Commit nhỏ vào `main` hằng ngày, che tính năng bằng feature flag | Team có test tự động tốt |
| **Git Flow** | `main`, `develop`, `feature/*`, `release/*`, `hotfix/*` | Phần mềm phát hành theo phiên bản |

```mermaid
gitGraph
    commit id: "init"
    branch develop
    commit id: "dev"
    branch feature/cart
    commit id: "cart"
    checkout develop
    merge feature/cart
    branch release/1.0
    commit id: "fix bug QA"
    checkout main
    merge release/1.0 tag: "v1.0"
    checkout develop
    merge release/1.0
    checkout main
    branch hotfix
    commit id: "hotfix"
    checkout main
    merge hotfix tag: "v1.0.1"
    checkout develop
    merge hotfix
```

Quy tắc chung: PR nhỏ, review trước khi merge, bật branch protection cho `main`, cập nhật nhánh thường xuyên để conflict nhỏ.

## 13. Câu hỏi phỏng vấn

> [!question]- `fetch` khác `pull`?
> `fetch` chỉ tải dữ liệu và cập nhật `origin/*`. `pull` là `fetch` rồi merge (hoặc rebase) vào nhánh đang đứng.

> [!question]- `reset` khác `revert`?
> `reset` dời con trỏ nhánh, làm commit biến khỏi lịch sử nhánh. `revert` tạo commit mới đảo ngược, an toàn cho nhánh chung.

> [!question]- Fast-forward merge là gì?
> Khi nhánh đích không có commit mới, Git chỉ cần dời con trỏ, không tạo merge commit. Muốn luôn có merge commit: `git merge --no-ff`.

> [!question]- Detached HEAD là gì?
> HEAD trỏ thẳng vào commit thay vì branch. Commit tạo lúc này dễ bị lạc; muốn giữ thì `git switch -c <tên-nhánh>`.

## Tham khảo

- [Pro Git book](https://git-scm.com/book/en/v2)
- [Conventional Commits](https://www.conventionalcommits.org/)
