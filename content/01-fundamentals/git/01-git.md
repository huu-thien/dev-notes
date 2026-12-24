---
title: "Git: mô hình, lệnh thường dùng và cứu nguy"
status: done
---

# Git: mô hình, lệnh thường dùng và cứu nguy

> [!summary] Tóm tắt
> - Git lưu lịch sử dưới dạng **snapshot**, không phải chuỗi diff. Mỗi commit trỏ tới một **tree** (ảnh chụp thư mục), tree trỏ tới **blob** (nội dung file), và mọi object được đặt tên bằng hash của chính nội dung nó.
> - **Branch** chỉ là một file chứa hash của commit. Commit mới làm file đó được ghi đè. Không có gì khác đang "di chuyển".
> - Có ba nơi chứa thay đổi: **working directory**, **index** (staging area), **repository** (`.git/objects`). Mỗi lệnh `add`, `commit`, `reset`, `restore` chỉ copy dữ liệu giữa ba nơi này.
> - `merge` tạo commit có hai cha và giữ nguyên hash cũ. `rebase` tạo lại commit với hash mới. Vì vậy không rebase nhánh mà người khác đã lấy về.
> - Commit gần như không bao giờ mất ngay: `reset --hard` chỉ dời pointer, và **reflog** vẫn giữ hash cũ. Thứ thật sự mất là nội dung chưa từng được `add` hoặc `commit`.

## Mục lục

- [1. Mô hình dữ liệu](#1-mô-hình-dữ-liệu)
- [2. Ba khu vực và cách chúng di chuyển](#2-ba-khu-vực-và-cách-chúng-di-chuyển)
- [3. Branch, HEAD và tag](#3-branch-head-và-tag)
- [4. Merge, rebase và conflict](#4-merge-rebase-và-conflict)
- [5. Hoàn tác và reflog](#5-hoàn-tác-và-reflog)
- [6. Remote: fetch, pull, push](#6-remote-fetch-pull-push)
- [7. Sửa lịch sử](#7-sửa-lịch-sử)
- [8. Stash, cherry-pick, worktree](#8-stash-cherry-pick-worktree)
- [9. Tìm thủ phạm](#9-tìm-thủ-phạm)
- [10. Cài đặt, .gitignore và secret](#10-cài-đặt-gitignore-và-secret)
- [11. Quy trình làm việc và trade-off](#11-quy-trình-làm-việc-và-trade-off)
- [12. Câu hỏi phỏng vấn](#12-câu-hỏi-phỏng-vấn)

## 1. Mô hình dữ liệu

Git không lưu "file đã thay đổi thế nào". Git lưu **toàn bộ trạng thái** của dự án tại mỗi commit, nhưng dùng cách đặt tên và chia sẻ dữ liệu để không tốn bộ nhớ cho phần không đổi. Muốn hiểu được điều này cần biết bốn loại object trong `.git/objects`.

**Blob** là nội dung của một file, không chứa tên file, quyền truy cập hay đường dẫn. Hai file khác tên nhưng nội dung giống hệt nhau sẽ trỏ về cùng một blob.

**Tree** là một thư mục. Nó là danh sách các dòng gồm (quyền, loại, hash, tên), trong đó hash có thể trỏ tới blob (file) hoặc tree khác (thư mục con). Tên file nằm ở tree, không nằm ở blob. Đây là lý do đổi tên file không tạo blob mới.

**Commit** chứa ba thứ: hash của tree gốc (ảnh chụp toàn dự án), hash của commit cha (một hoặc nhiều), và metadata gồm tác giả, người commit, thời gian, message.

**Tag** (annotated) là object chứa một hash trỏ tới commit, kèm tên và message. Tag nhẹ (lightweight) không phải object, chỉ là một ref.

Có thể xem trực tiếp bằng `git cat-file -p <hash>`. Mỗi object được lưu tại `.git/objects/<hai ký tự đầu>/<phần còn lại>` và được nén zlib. Hash là SHA-1 của chuỗi `<loại> <kích thước>\0<nội dung>`. Vì nội dung quyết định hash, hai object có cùng hash thì chắc chắn có cùng nội dung, và Git tận dụng điều đó để không lưu trùng.

**Vì sao là snapshot chứ không phải diff?** Nếu lưu diff, muốn xem trạng thái tại commit thứ 500 phải cộng dồn 500 diff, và phép so sánh hai nhánh cần tái tạo cả hai. Với snapshot, mỗi commit đã có đầy đủ cây thư mục, nên checkout chỉ cần đọc một tree. Phần không đổi được chia sẻ bằng cách trỏ đến cùng hash. Diff vẫn được tính khi cần (`git diff`, `git show`) bằng cách so sánh hai tree, không cần lưu sẵn.

### Trace một ví dụ cụ thể

Giả sử tạo repo mới, tạo file `a.txt` có nội dung `hello`, chạy `git add a.txt` rồi `git commit -m "c1"`.

Bước `add` tính hash của nội dung `hello\n` và ghi blob `ce01362...` vào `.git/objects`. Index lúc này ghi nhận: đường dẫn `a.txt` trỏ tới blob `ce01362`. Chưa có tree hay commit nào được tạo.

Bước `commit` tạo tree với một dòng `100644 blob ce01362 a.txt`, hash tree đó là `2e81171...`. Sau đó tạo commit trỏ tới tree `2e81171`, không có cha vì đây là commit đầu tiên. Hash của commit là `c974696...`. Cuối cùng, ref `refs/heads/main` được ghi giá trị `c974696`, và HEAD vẫn là `ref: refs/heads/main`.

Bây giờ sửa `a.txt` thành `hello\nworld\n`, rồi `add` và `commit -m "c2"`. Blob mới có hash khác (ví dụ `d3b1...`), blob cũ `ce01362` vẫn nằm nguyên trong object store vì commit c1 vẫn cần nó. Tree mới chứa `100644 blob d3b1... a.txt`, và vì nội dung tree đổi nên hash tree đổi, ví dụ `d4e01ed...`. Commit mới có `tree d4e01ed` và `parent c974696`, nên hash commit cũng đổi. Hash đổi lan lên trên theo đúng đường dẫn từ blob tới ref: blob, tree, commit, ref. Các object không nằm trên đường đó (những file không sửa) giữ nguyên hash.

Đây là lý do một thay đổi nhỏ trong một file sâu làm đổi hash của mọi tree tổ tiên và commit, nhưng không cần sao chép toàn bộ các file không đổi.

### Hash SHA-1 và lộ trình sang SHA-256

Git mặc định dùng SHA-1 cho object name. Năm 2017, nhóm nghiên cứu công bố tấn công SHAttered tạo hai file PDF khác nhau có cùng SHA-1. Từ Git 2.13.0, Git dùng bản SHA-1 có kiểm tra va chạm (hardened SHA-1), nên tấn công kiểu này bị phát hiện và từ chối. Tài liệu chính thức vẫn coi SHA-1 là hàm băm yếu về mặt lý thuyết và đã chọn SHA-256 làm hàm băm kế nhiệm từ cuối 2018.

Repo SHA-256 được tạo bằng `git init --object-format=sha256` (có từ Git 2.29, đã kiểm tra trên Git 2.47 cho ra hash 64 ký tự). Trong repo SHA-256, mọi object name, kể cả hash bên trong tree và commit, đều là SHA-256. Hai repo khác định dạng không trao đổi object trực tiếp được.

Để chuyển tiếp, tài liệu thiết kế `hash-function-transition` mô tả hai extension trong `.git/config`: `objectFormat` (định dạng lưu trữ) và `compatObjectFormat` (định dạng phụ, giữ bảng ánh xạ hai chiều SHA-1 ↔ SHA-256 cục bộ, để fetch từ server SHA-1 và push ngược lại). Tài liệu chỉ mô tả thiết kế và các giai đoạn; nó không nói rõ phiên bản Git nào hoàn thiện từng phần. Trên thực tế, hầu hết hosting vẫn dùng SHA-1, nên với một repo đơn lẻ hôm nay, SHA-1 vẫn là lựa chọn an toàn và tương thích nhất. (Chưa xác minh: trạng thái triển khai `compatObjectFormat` trên các phiên bản Git hiện hành.)

## 2. Ba khu vực và cách chúng di chuyển

Mỗi file tồn tại ở ba nơi cùng lúc, và mỗi lệnh là một phép copy có chọn lọc giữa các nơi đó.

**Working directory** là các file bạn thấy và sửa trên đĩa. **Index** (staging area) là file `.git/index`, một danh sách phẳng gồm đường dẫn, quyền và hash blob, đại diện cho snapshot của commit kế tiếp. **Repository** là `.git/objects` cùng các ref trong `.git/refs`, lưu toàn bộ lịch sử.

Lệnh `git add a.txt` đọc file trên đĩa, ghi blob vào object store và cập nhật entry của `a.txt` trong index. Working directory không đổi, repository không đổi. Lệnh `git commit` tạo tree từ index (không đọc lại đĩa), tạo commit, rồi cho nhánh hiện tại trỏ tới commit đó. Sau commit, index và HEAD khớp nhau, và `git status` báo sạch nếu đĩa cũng khớp.

```mermaid
flowchart LR
    W["Working tree<br/>file bạn đang sửa"] -- "git add" --> I["Index / staging"]
    I -- "git commit" --> L["Local repository"]
    L -- "git push" --> R["Remote (origin)"]
    R -- "git fetch" --> L
    L -- "git switch / restore" --> W
```

`git status` so sánh ba nơi và báo hai trạng thái riêng: giữa HEAD và index (dòng đầu, "Changes to be committed"), và giữa index và đĩa (dòng hai, "Changes not staged"). Một file có thể nằm trong cả hai nhóm nếu bạn `add` rồi sửa tiếp.

### Trạng thái từng nơi qua các lệnh chính

| Lệnh | Working directory | Index | HEAD / branch | Ghi chú |
|---|---|---|---|---|
| `git add f` | Không đổi | Entry của `f` = nội dung đĩa | Không đổi | Tạo blob |
| `git commit` | Không đổi | Không đổi | Trỏ tới commit mới | Index được giữ, tree lấy từ index |
| `git restore f` | `f` = nội dung index | Không đổi | Không đổi | Mất thay đổi chưa add của `f` |
| `git restore --staged f` | Không đổi | `f` = nội dung HEAD | Không đổi | Chỉ bỏ khỏi index |
| `git restore --source=<h> f` | `f` = nội dung commit `<h>` | Không đổi | Không đổi | Ghi đè bản đang sửa |
| `git switch <nhánh>` | File đổi theo tree của nhánh đích | Đổi theo nhánh đích | HEAD trỏ tới nhánh đích | Từ chối nếu thay đổi sẽ bị ghi đè |
| `git checkout <nhánh>` | Giống `switch` | Giống `switch` | Giống `switch` | Lệnh cũ, làm được cả việc `restore` |

`git switch` chỉ dành cho việc chuyển nhánh. `git restore` chỉ dành cho việc khôi phục file. `checkout` làm được cả hai nên dễ gây nhầm, và đó là lý do nên dùng hai lệnh mới.

### Ba dạng reset: cái gì đổi, cái gì không

`git reset` luôn di chuyển ref của nhánh hiện tại (và HEAD đi theo) đến commit đích. Khác biệt giữa ba dạng nằm ở việc có chạm vào index và working directory hay không.

| Lệnh | Ref nhánh | Index | Working directory | Dữ liệu mất? |
|---|---|---|---|---|
| `git reset --soft HEAD~1` | Đổi | Không đổi | Không đổi | Không |
| `git reset --mixed HEAD~1` (mặc định) | Đổi | Đổi theo HEAD~1 | Không đổi | Không, nhưng thay đổi thành "chưa staged" |
| `git reset --hard HEAD~1` | Đổi | Đổi theo HEAD~1 | Đổi theo HEAD~1 | Có, thay đổi chưa commit bị xoá |

Đã kiểm chứng bằng repo thử. Sau một commit `c3`, chạy `reset --soft HEAD~1` cho ra `git status` báo `M  a` (đã staged), tức là nội dung vẫn nằm trong index để commit lại ngay. Chạy `reset --mixed HEAD~1` cho ra ` M a` (chưa staged), nội dung vẫn trên đĩa nhưng không còn trong index. Chạy `reset --hard HEAD~1` khi đã có một file `b` đã staged với nội dung khác: file `b` bị đưa về nội dung của commit đích, và thay đổi đó không còn cách nào lấy lại từ index hay từ commit. Chỉ reflog còn giữ được commit cũ (xem mục 5).

Tóm lại, khi dùng `reset`, câu hỏi cần trả lời là: bạn muốn giữ thay đổi ở đâu. Giữ trong index thì `--soft`. Giữ trên đĩa nhưng chưa staged thì mặc định. Không cần giữ thì `--hard`, và trước khi chạy cần chắc chắn không còn thứ gì cần cứu.

### Revert khác reset ở điểm nào

`git revert <hash>` không dời ref. Nó tạo một commit mới có nội dung là đảo ngược của commit đã cho, nên lịch sử chỉ dài thêm. Vì vậy `revert` an toàn trên nhánh đã push: người khác đã có commit cũ, và commit mới chỉ là thêm một bước. `reset` cần cả quyền và sự phối hợp để không làm đứt lịch sử của người khác.

Revert một merge commit cần chỉ định cha nào được giữ làm gốc, vì merge commit có nhiều cha:

```bash
git revert -m 1 <merge-commit>
```

Sau đó, nếu muốn merge lại nhánh đó, phải revert chính commit revert. Lý do là Git xác định phần đã merge dựa trên merge base, và commit revert vẫn nằm trong lịch sử, nên không revert thì Git coi các commit cũ đã được merge và bỏ qua chúng.

## 3. Branch, HEAD và tag

Một **branch** là một file trong `.git/refs/heads/` chứa đúng một hash commit. Tạo branch chỉ là ghi một file 41 ký tự (SHA-1). Commit mới trên branch làm file đó được ghi lại với hash mới, còn commit cũ vẫn nằm đó. Vì vậy branch rất rẻ: không sao chép file, không tạo object mới.

**HEAD** là một file khác, `.git/HEAD`, thường chứa `ref: refs/heads/main`, tức là một pointer gián tiếp. Khi HEAD trỏ vào branch, commit mới làm branch đi tới, HEAD đi theo. Khi HEAD chứa trực tiếp một hash (gọi là **detached HEAD**), commit mới không thuộc branch nào và sẽ bị lạc khi bạn chuyển đi, trừ khi tạo branch từ đó (`git switch -c <tên>`).

**Tag** là ref cố định. Tag annotated là object có tên và message, tag nhẹ là ref trỏ thẳng vào commit. Tag không di chuyển khi có commit mới, nên dùng để đánh dấu bản phát hành.

Lệnh thường dùng:

```bash
git branch                              # nhánh local
git branch -a                           # cả nhánh remote-tracking
git switch -c feature/login             # tạo và chuyển sang
git switch -                            # quay lại nhánh vừa đứng
git branch -m ten-moi                   # đổi tên nhánh hiện tại
git branch -m cu moi                    # đổi tên nhánh khác
git branch -d feature/login             # xoá nếu đã merge vào nhánh hiện tại
git branch -D feature/login             # xoá kể cả chưa merge
git push origin --delete feature/login  # xoá trên remote
git fetch --prune                       # xoá origin/* đã mất trên remote
```

`git branch -d` từ chối xoá nếu nhánh chưa được merge vào nhánh đang đứng hoặc upstream của nó. Đó là lý do `-D` cần cẩn thận: commit trên nhánh đó vẫn còn trong reflog khoảng 30 ngày nếu chưa bị gc, nhưng không có ref nào giữ nó sống.

> [!note]
> Đổi tên nhánh là `git branch -m`. `git checkout -m` là lệnh khác (merge khi chuyển nhánh).

## 4. Merge, rebase và conflict

Để hiểu merge và rebase, cần biết hai khái niệm: **merge base** và **fast-forward**.

**Merge base** là tổ tiên chung gần nhất của hai commit, tức là commit mà từ đó hai nhánh rẽ ra. Git tìm nó bằng cách đi ngược đồ thị commit. Nếu hai nhánh từ commit `B` rẽ ra, `B` là merge base và đó là điểm Git coi là "trạng thái ban đầu" của cả hai bên. Có thể kiểm tra bằng `git merge-base main feature`.

**Fast-forward** xảy ra khi nhánh đích (ví dụ `main`) là tổ tiên trực tiếp của nhánh nguồn (`feature`), tức là `main` không có commit nào mà `feature` thiếu. Khi đó merge chỉ cần dời pointer `main` lên đầu `feature`, không tạo commit mới. Đã kiểm chứng: sau `git merge feature`, `main` nhảy từ `3687089` lên `7cb1c3e`, và lịch sử vẫn là một đường thẳng.

Trạng thái ban đầu của hai nhánh rẽ từ `B`:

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

Khi cả hai nhánh có commit riêng, Git làm **three-way merge**: so sánh merge base với đỉnh của hai nhánh. Với mỗi file, nếu chỉ một bên đổi so với merge base thì lấy bên đó. Nếu cả hai đổi cùng vùng, Git không đoán và báo conflict. Kết quả là một **merge commit** có hai cha. Đã kiểm chứng: merge `main` vào `feature` tạo commit `56a7aa2` với `parent 63a6b78` (nhánh feature) và `parent e952a2f` (nhánh main). Hash của hai nhánh không đổi:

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

```bash
git switch feature
git merge main          # three-way merge, tạo merge commit nếu có commit riêng
git merge --no-ff feature   # luôn tạo merge commit, kể cả khi có thể fast-forward
```

### Rebase viết lại commit như thế nào

`git rebase main` khi đang ở `feature` làm ba việc. Đầu tiên, Git tìm merge base giữa `feature` và `main`. Tiếp theo, Git lưu các commit của `feature` nằm sau merge base ra một danh sách tạm. Cuối cùng, Git đặt `feature` về `main` và chạy lại từng commit trong danh sách, mỗi lần áp dụng diff của commit đó lên đỉnh mới, rồi tạo commit mới có cùng message, cùng tác giả nhưng cha mới và hash mới.

Trước rebase, `feature` là `E` (cha `B`). Sau rebase, `E` được chép thành `E'` trên `C`, `D` của `main`. Đã kiểm chứng: commit `E` có hash `63c9201` trước rebase và `d5e8540` sau rebase, cùng message. Nội dung diff vẫn giống nhau, chỉ cha và hash đổi.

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

Vì hash đổi, nếu nhánh `feature` đã được push và người khác đã lấy về, lịch sử của họ và của bạn bị rẽ thành hai nhánh không khớp. Khi bạn push lại, họ phải rebase hoặc reset theo, và nếu họ đã có commit riêng dựa trên `E` cũ, họ sẽ phải giải quyết cùng một thay đổi hai lần. Đây là lý do quy tắc "không rebase nhánh người khác đang dùng" tồn tại: rebase không sai về kỹ thuật, nhưng nó phá giả định rằng commit đã công bố là bất biến.

| | Merge | Rebase |
|---|---|---|
| Cấu trúc lịch sử | Giữ nguyên, có rẽ nhánh và merge commit | Thẳng hàng, không có merge commit |
| Hash commit cũ | Không đổi | Đổi, commit được chép lại |
| Conflict | Giải một lần cho toàn bộ thay đổi | Có thể phải giải ở từng commit được chép |
| Rủi ro với người khác | Không phá lịch sử đã công bố | Phá nếu nhánh đã được người khác dùng |
| Phù hợp | Nhánh chung, merge từ `main` vào nhánh dài ngày | Dọn commit cục bộ trước khi tạo PR |

Trade-off ở đây không phải "rebase sạch hơn, merge tốt hơn". Merge giữ bằng chứng về thời điểm và cách hai nhánh được kết hợp, đổi lại lịch sử có nhiều nhánh rẽ khó đọc khi repo lớn. Rebase cho lịch sử đọc tuyến tính và dễ `git bisect`, đổi lại mất thông tin về việc commit đã được áp dụng lên nền nào khi nào.

> [!warning] `--force-with-lease` thay cho `--force`
> Sau rebase, push thường bị từ chối vì remote không còn là tổ tiên của bạn. Khi đó cần `git push --force-with-lease`. Cơ chế: lệnh chỉ ghi đè nếu giá trị hiện tại của `origin/feature` (remote-tracking branch trên máy bạn) đúng bằng giá trị remote thực sự đang giữ. Nếu có người push thêm commit mà bạn chưa `fetch`, hai giá trị không khớp và lệnh bị từ chối. `--force` không kiểm tra gì và ghi đè luôn. Hạn chế của `--force-with-lease`: nó chỉ so sánh với remote-tracking branch trên máy bạn, nên nếu bạn chưa bao giờ `fetch` thì nó không bảo vệ được gì. Vì vậy luôn `git fetch` trước.

### Conflict xảy ra khi nào và vì sao

Conflict xuất hiện khi hai bên cùng đổi một vùng của cùng một file so với merge base, và Git không thể xác định một cách an toàn. Git đánh dấu cả hai phiên bản trong file:

```text
<<<<<<< HEAD
const timeout = 4000;
=======
const timeout = 5000;
>>>>>>> feature
```

Đoạn giữa `<<<<<<< HEAD` và `=======` là bản ở nhánh đang đứng, đoạn sau là bản của nhánh đến. Đã kiểm chứng: `git status` báo `UU cfg` (unmerged). Theo tài liệu Pro Git, index lúc này giữ ba stage cho file đó (stage 1 là base, 2 là ours, 3 là theirs), nhờ đó công cụ merge có đủ dữ liệu để hiển thị cả ba bên. (Chưa xác minh bằng `git ls-files -s` trong lúc conflict còn tồn tại.)

Conflict không xảy ra nếu hai bên đổi hai dòng khác nhau của cùng file, vì Git coi hai vùng đó độc lập. Git cũng không kiểm tra logic: hai thay đổi có thể không conflict về text nhưng vẫn làm code lỗi. Vì vậy sau khi giải conflict cần chạy test.

Quy trình giải:

1. Sửa file thành nội dung đúng, xoá các dòng marker.
2. Chạy test và build.
3. `git add <file>` để đánh dấu đã giải, rồi `git merge --continue` (hoặc `git rebase --continue`).

Huỷ bỏ: `git merge --abort` hoặc `git rebase --abort`, đưa nhánh về trạng thái trước khi bắt đầu.

Khi rebase, có một điểm dễ nhầm: `ours` và `theirs` đảo ngược so với merge. Khi merge, `ours` là nhánh đang đứng và `theirs` là nhánh được merge vào. Khi rebase, `ours` là nhánh đích đang được rebase lên (ví dụ `main`), vì đó là nền Git đang xây trên, còn `theirs` là commit của chính bạn đang được chép lại. Đây là hệ quả trực tiếp của cách rebase chạy: nó "checkout nền rồi áp dụng commit".

`git rerere` (cấu hình `rerere.enabled true`) ghi lại cách bạn đã giải một conflict và tự áp dụng lại khi gặp conflict giống hệt, hữu ích khi rebase nhiều commit có cùng vùng xung đột.

## 5. Hoàn tác và reflog

Chọn lệnh hoàn tác phụ thuộc vào câu hỏi: thay đổi đã nằm ở đâu và đã được công bố chưa.

| Muốn | Lệnh | Mất dữ liệu? |
|---|---|---|
| Bỏ thay đổi chưa add của một file | `git restore file` | **Có**, không lấy lại được (chưa từng vào object store) |
| Bỏ khỏi index, giữ thay đổi trên đĩa | `git restore --staged file` | Không |
| Lấy file từ commit cũ | `git restore --source=<hash> file` | Ghi đè bản đang sửa |
| Sửa commit cuối (chưa push) | `git commit --amend` | Không, commit cũ vẫn trong reflog |
| Bỏ commit cuối, giữ thay đổi đã staged | `git reset --soft HEAD~1` | Không |
| Bỏ commit cuối, giữ thay đổi chưa staged | `git reset HEAD~1` (mixed) | Không |
| Bỏ commit và cả thay đổi | `git reset --hard HEAD~1` | **Có**, nhưng commit vẫn cứu được qua reflog |
| Đảo ngược commit đã push | `git revert <hash>` | Không |

```mermaid
flowchart TD
    Q{"Commit đã push<br/>lên nhánh chung?"} -- "rồi" --> V["git revert<br/>tạo commit đảo ngược"]
    Q -- "chưa" --> R{"Còn cần<br/>thay đổi đó?"}
    R -- "còn" --> S["git reset --soft / --mixed"]
    R -- "không" --> H["git reset --hard"]
```

Cần phân biệt hai loại "mất". Nội dung chưa từng được `add` hay `commit` chỉ tồn tại trên đĩa, nên `restore` hoặc `reset --hard` xoá nó thật sự và không có gì để cứu. Nội dung đã được `add` đã có blob trong `.git/objects`, và commit đã có tree và commit object. Chỉ cần biết hash là có thể lấy lại, và reflog là nơi giữ hash đó.

### Reflog là gì

**Reflog** là nhật ký mọi lần HEAD và các branch ref thay đổi trên máy bạn: commit, checkout, reset, rebase, merge, pull. Nó lưu hash cũ và mới, kèm lý do. Reflog không phải một phần của repo được push; nó chỉ tồn tại cục bộ trong `.git/logs`.

Ví dụ cụ thể: bạn có ba commit trên `main`, `c1`, `c2`, `c3`. Bạn gõ nhầm `git reset --hard HEAD~3` và mất `c2` và `c3`. Cách cứu:

```bash
git reflog
# 4548e6c HEAD@{0}: reset: moving to HEAD~3
# 1f0a9b2 HEAD@{1}: commit: c3
# bb7ffba HEAD@{2}: commit: c2
git switch -c cuu-ho 1f0a9b2     # hoặc: git reset --hard HEAD@{1}
```

`HEAD@{1}` là vị trí HEAD trước thao tác gần nhất. Đã kiểm chứng: sau một `reset --hard` làm mất commit `c3c`, `git reset --hard HEAD@{1}` đưa `main` về đúng `c3c` với nội dung file đầy đủ. Nên tạo một nhánh mới khi cứu, để không ghi đè thêm lên trạng thái hiện tại nếu chọn sai hash.

Reflog có giới hạn. Mặc định `gc.reflogExpire` là 90 ngày cho entry còn reachable, và `gc.reflogExpireUnreachable` là 30 ngày cho entry không còn được ref nào trỏ tới. Lệnh `git gc` chạy định kỳ sẽ dọn các entry đã quá hạn. Ngoài ra, reflog chỉ có trên máy đã thực hiện thao tác. Clone mới không có reflog cũ của người khác. Với thứ đã push, một bản sao còn sống trên remote là nguồn cứu tốt nhất.

## 6. Remote: fetch, pull, push

Remote là một repo khác (thường là `origin`) mà bạn trao đổi object và ref với nó.

Khi `fetch`, Git tải các object mới từ remote về `.git/objects` và cập nhật **remote-tracking branch** như `origin/main`. Đây là ref cục bộ, ghi lại giá trị `main` trên remote tại lần fetch gần nhất. Nó không phải là bản sao của nhánh bạn đang làm, và không tự di chuyển khi bạn commit. `fetch` không đụng tới working directory hay branch của bạn, nên an toàn.

`git pull` là `fetch` cộng với một bước tích hợp: merge `origin/<nhánh>` vào nhánh đang đứng, hoặc rebase nếu được cấu hình. Đây là lý do `pull` có thể tạo merge commit ngoài ý muốn. Khi bạn có commit local và remote cũng có commit mới (lịch sử đã rẽ nhánh), `pull` mặc định phải merge, và nếu bạn không để ý, một merge commit tự động xuất hiện trong lịch sử. Cấu hình `pull.rebase true` buộc `pull` rebase thay vì merge, khiến commit local được đặt lên trên commit remote.

`git push` gửi commit mà remote chưa có. Nếu remote đã có commit bạn không có, Git từ chối với `non-fast-forward`. Lý do: remote sẽ phải bỏ một số commit để nhận của bạn, và Git không làm việc đó mặc định. Cách xử lý thông thường là `git pull --rebase` (hoặc fetch rồi rebase), sau đó push lại.

```bash
git remote -v
git fetch                              # tải về, chưa đụng code của bạn
git pull --rebase                      # fetch + rebase lên origin/<nhánh>
git push -u origin feature/login       # lần đầu: đặt upstream
git push                               # các lần sau
```

`--force` và `--force-with-lease` đã được giải thích ở mục 4: `--force` ghi đè không điều kiện, còn `--force-with-lease` chỉ ghi đè khi remote-tracking branch trên máy bạn khớp với remote thật.

## 7. Sửa lịch sử

Trước khi tạo PR, thường cần gộp các commit nhỏ như "wip" hay "sửa lỗi chính tả" thành các commit có ý nghĩa. Đó là việc của interactive rebase.

```bash
git rebase -i HEAD~3
```

```text
pick   9bd70cc feat: form đăng nhập
squash 44fa9a0 sửa lỗi chính tả        ← gộp vào commit TRÊN nó
reword 8c6fb49 wip                     ← đổi message
```

Danh sách hiển thị commit theo thứ tự **cũ trước, mới sau**, ngược với `git log`. Mỗi dòng là một bước rebase. Lệnh `pick` giữ commit, `reword` đổi message, `edit` dừng lại để bạn sửa nội dung rồi `git rebase --continue`, `squash` gộp commit vào commit đứng trước nó trong danh sách và giữ cả hai message, `fixup` gộp và bỏ message, `drop` xoá commit.

Gộp bản sửa tự động: `git commit --fixup <hash>` tạo một commit có message `fixup! <tiêu đề>`, sau đó `git rebase -i --autosquash <hash>~1` tự sắp xếp các dòng fixup nằm ngay sau commit gốc và đổi lệnh thành `fixup`.

Mọi thao tác trên đều viết lại commit từ điểm đầu tiên bị thay đổi, nên chỉ nên dùng trên nhánh cục bộ chưa push, hoặc nhánh feature chỉ mình bạn làm, theo quy tắc ở mục 4.

## 8. Stash, cherry-pick, worktree

**Stash** là nơi tạm lưu thay đổi chưa commit. Về cơ chế, `git stash` tạo hai commit đặc biệt (một cho index, một cho working directory) và lưu chúng trong `refs/stash`, rồi reset working directory về HEAD. Vì vậy stash cũng là commit thật, có thể xem bằng `git show stash@{0}`.

```bash
git stash push -u -m "dở form đăng ký"   # -u gồm cả file mới chưa được track
git stash list
git stash show -p stash@{0}
git stash pop                            # áp lại và xoá khỏi danh sách
git stash apply stash@{0}                # áp lại, vẫn giữ trong danh sách
git stash drop stash@{0}
```

`pop` áp lại thay đổi và xoá entry, còn `apply` áp lại và giữ entry. Nếu `pop` gặp conflict, entry không bị xoá, nên không mất dữ liệu.

**Cherry-pick** lấy diff của một commit và áp dụng lên nhánh hiện tại thành một commit mới, hash mới. Đây là cơ chế tương tự rebase, nhưng chỉ cho một commit. Nó hữu ích để đưa một bản sửa lỗi từ nhánh này sang nhánh khác mà không merge cả nhánh.

**Worktree** là thư mục làm việc thứ hai gắn với cùng một repo. Mỗi worktree có index và HEAD riêng, nhưng dùng chung object store. Thay vì stash để sửa khẩn cấp, bạn tạo worktree riêng:

```bash
git worktree add ../du-an-hotfix main
git worktree remove ../du-an-hotfix
```

Hai thư mục không thể cùng checkout một nhánh, vì Git không cho hai HEAD cùng trỏ vào một branch ref.

## 9. Tìm thủ phạm

Khi có lỗi mới, có ba câu hỏi để tìm nguyên nhân: dòng này do commit nào viết, chuỗi này được thêm hay bớt ở đâu, và bản nào bắt đầu lỗi.

`git blame` đi ngược lịch sử từng dòng của file hiện tại và trả về commit cuối cùng sửa dòng đó. Nó không cho biết vì sao, chỉ cho biết ai và ở đâu.

```bash
git blame -L 10,20 src/app.ts       # commit và tác giả của từng dòng 10 đến 20
git log -p -S "calculateTax"        # commit nào thêm hoặc bớt chuỗi này
```

`-S` (pickaxe) so sánh số lần xuất hiện của chuỗi giữa các commit, nên tìm được commit đã thêm hoặc xoá code dù file có bị đổi tên.

`git bisect` áp dụng tìm kiếm nhị phân lên lịch sử. Với N commit giữa bản lỗi và bản tốt, nó cần khoảng log₂(N) bước để tìm commit đầu tiên gây lỗi:

```bash
git bisect start
git bisect bad                     # bản hiện tại lỗi
git bisect good v1.2.0             # bản này còn tốt
# Git checkout một commit ở giữa, bạn test rồi gõ good hoặc bad, lặp lại
git bisect reset
```

Với 1024 commit giữa bản tốt và bản lỗi, bisect cần khoảng 10 bước. Điều kiện để bisect đúng là lỗi phải có tính đơn điệu: từ một điểm trở đi thì luôn lỗi. Nếu lỗi chập chờn (flaky) thì kết quả có thể sai, và bisect chỉ đáng tin khi test tái lập được.

Tự động hoá bằng script: `git bisect run npm test`. Git chạy lệnh ở mỗi bước, exit code 0 là good, 1 đến 127 (trừ 125) là bad, 125 là skip commit đó.

## 10. Cài đặt, .gitignore và secret

```bash
git config --global user.name "Tên bạn"
git config --global user.email "you@example.com"
git config --global init.defaultBranch main
git config --global pull.rebase true          # pull không tạo merge commit thừa
git config --global rerere.enabled true       # nhớ cách đã giải conflict

git init                                      # repo mới
git clone <url>                               # lấy repo có sẵn
```

**`.gitignore`** là danh sách mẫu để Git bỏ qua file chưa được track khi chạy `git add .` hay `git status`. Nó không có tác dụng với file đã được track. Đó là lý do một file đã commit (ví dụ `.env`) vẫn tiếp tục được theo dõi dù bạn thêm nó vào `.gitignore`. Để bỏ theo dõi nhưng giữ file trên máy:

```bash
git rm --cached .env
```

Lệnh này tạo một commit xoá file khỏi index. Các commit cũ vẫn chứa file đó.

> [!warning] Lỡ commit secret
> Xoá file ở commit sau **không đủ**, vì mọi commit cũ vẫn chứa blob của secret và có thể lấy về bằng `git show <hash>:.env`. Nếu repo đã được push, clone và fork của người khác cũng có bản đó, và một số nền tảng lưu cache. Thứ tự xử lý đúng:
>
> 1. **Rotate secret ngay**: tạo key mới, vô hiệu hoá key cũ, cập nhật hệ thống đang dùng. Đây là bước duy nhất làm secret cũ vô hại, vì mọi bản sao trong lịch sử đều đã lộ.
> 2. Kiểm tra log truy cập của dịch vụ để biết key cũ đã bị dùng chưa.
> 3. Dọn lịch sử bằng `git filter-repo --path .env --invert-paths` (công cụ khuyến nghị thay cho `filter-branch` đã cũ). Lệnh này viết lại toàn bộ lịch sử, nên mọi hash đổi, và cần force push tất cả nhánh và tag.
> 4. Thông báo cho người cùng repo `fetch` và tạo lại clone, vì clone cũ vẫn giữ bản có secret.
>
> Bước 1 quan trọng hơn bước 3. Xoá lịch sử không thu hồi được secret đã lộ.

## 11. Quy trình làm việc và trade-off

Cách tổ chức branch quyết định tần suất merge, mức độ conflict và độ rủi ro khi release. Không có mô hình đúng tuyệt đối; mỗi mô hình là một cách đánh đổi.

| Mô hình | Cách làm | Điều kiện phù hợp | Đánh đổi |
|---|---|---|---|
| **GitHub Flow** | `main` luôn deploy được, nhánh ngắn, PR, merge | Deploy liên tục, team nhỏ đến vừa | Cần CI và review nhanh, không hợp với sản phẩm có nhiều phiên bản đang hỗ trợ |
| **Trunk-based** | Commit nhỏ vào `main` hằng ngày, tính năng chưa xong được che bằng feature flag | Có test tự động đáng tin, team kỷ luật về commit nhỏ | Feature flag thêm code phải dọn sau; lỗi được đưa lên `main` nhanh hơn |
| **Git Flow** | `main`, `develop`, `feature/*`, `release/*`, `hotfix/*` | Phần mềm phát hành theo phiên bản, cần giữ nhiều bản song song | Nhiều nhánh sống lâu, merge và conflict nhiều hơn, chậm đưa thay đổi vào production |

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

Điều kiện quyết định là tần suất release và số bản đang hỗ trợ. Nếu chỉ có một bản production và deploy nhiều lần mỗi ngày, `develop` là thêm một bước để chờ, không đem lại gì. Nếu có khách hàng đang chạy version 1.x, 2.x và cần vá lỗi cho cả hai, nhánh `release/*` và `hotfix/*` mới có ích, vì `main` không còn đại diện cho một bản duy nhất.

**Monorepo hay nhiều repo.** Monorepo cho phép một commit thay đổi đồng thời API và các client dùng nó, và có một lịch sử duy nhất để tìm lỗi qua nhiều service. Đổi lại, repo lớn làm `git status` và `clone` chậm, cần công cụ build chỉ chạy những gì bị ảnh hưởng, và quyền truy cập khó tách theo team. Nhiều repo thì mỗi repo nhẹ và quyền rõ ràng, nhưng thay đổi xuyên service cần nhiều PR theo thứ tự, và phiên bản các phụ thuộc dễ lệch nhau. Không có lựa chọn đúng cho mọi tổ chức; monorepo có lợi khi các thành phần thay đổi cùng nhau thường xuyên, nhiều repo có lợi khi các thành phần có vòng đời và quyền truy cập khác hẳn nhau.

Quy tắc vận hành chung cho mọi mô hình: PR nhỏ để review kỹ, bật branch protection cho `main` (cấm push trực tiếp, bắt buộc CI và review), cập nhật nhánh dài ngày bằng cách merge hoặc rebase từ `main` thường xuyên để conflict nhỏ và dễ giải.

## 12. Câu hỏi phỏng vấn

> [!question]- `fetch` khác `pull` ở điểm nào?
> `fetch` chỉ tải object mới về và cập nhật `origin/*`, không đụng tới branch hay working directory. `pull` là `fetch` rồi merge hoặc rebase `origin/<nhánh>` vào nhánh đang đứng, nên có thể sinh merge commit hoặc conflict.

> [!question]- `reset` khác `revert` ở điểm nào?
> `reset` dời ref của nhánh về một commit khác, làm các commit sau đó không còn nằm trên nhánh (vẫn còn trong reflog). `revert` giữ nguyên lịch sử và thêm một commit đảo ngược, nên an toàn trên nhánh đã push.

> [!question]- Fast-forward merge là gì và khi nào xảy ra?
> Khi nhánh đích là tổ tiên trực tiếp của nhánh nguồn, tức là không có commit nào trên nhánh đích mà nhánh nguồn thiếu, Git chỉ dời pointer nhánh đích lên đầu nhánh nguồn. Không có merge commit mới. Muốn luôn có merge commit để ghi nhận việc merge, dùng `git merge --no-ff`.

> [!question]- Detached HEAD là gì và nguy hiểm ở đâu?
> HEAD chứa trực tiếp một hash commit thay vì `ref: refs/heads/<nhánh>`. Commit tạo lúc này không được ref nào giữ, nên khi chuyển đi, chúng chỉ còn trong reflog. Muốn giữ thì tạo nhánh bằng `git switch -c <tên-nhánh>`.

> [!question]- Vì sao `git rm --cached` không xoá secret khỏi lịch sử?
> Lệnh chỉ tạo một commit xoá file khỏi index. Các commit trước đó vẫn trỏ tới tree và blob chứa secret, nên `git show <hash>:<file>` vẫn đọc được. Phải rotate secret, rồi viết lại lịch sử bằng `git filter-repo` và force push.

## Tham khảo

- [Pro Git book, chương Git Internals](https://git-scm.com/book/en/v2/Git-Internals-Git-Objects)
- [git-scm.com/docs: git-reset](https://git-scm.com/docs/git-reset), [git-rebase](https://git-scm.com/docs/git-rebase), [git-reflog](https://git-scm.com/docs/git-reflog)
- [git-scm.com/docs: hash-function-transition](https://git-scm.com/docs/hash-function-transition)
- [Conventional Commits](https://www.conventionalcommits.org/)
