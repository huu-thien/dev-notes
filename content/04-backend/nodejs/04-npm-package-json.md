---
title: "npm, package.json và khởi tạo dự án TypeScript"
status: done
---

# npm, package.json và khởi tạo dự án TypeScript

> [!summary] Tóm tắt
> - `package.json` khai báo **khoảng** phiên bản chấp nhận và script, **lockfile** ghi đúng cây đã cài. Commit cả hai.
> - CI dùng **`npm ci`**, không dùng `npm install`.
> - `^1.2.3` nhận minor và patch mới, `~1.2.3` chỉ nhận patch.
> - **npm 12** (07/2026) chặn install script của dependency theo mặc định. Node 26 đi kèm npm 11, muốn npm 12 phải nâng riêng.

Phiên bản áp dụng: npm 11.21 (kèm Node 26.15), npm 12.2.

## Mục lục

- [1. package.json](#1-packagejson)
- [2. Semver](#2-semver)
- [3. Lockfile và lệnh hằng ngày](#3-lockfile-và-lệnh-hằng-ngày)
- [4. npm 12 và supply chain](#4-npm-12-và-supply-chain)
- [5. Script, npx, node --run](#5-script-npx-node---run)
- [6. Workspaces](#6-workspaces)
- [7. Dựng dự án TypeScript](#7-dựng-dự-án-typescript)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. package.json

```bash
mkdir my-api && cd my-api
npm init -y
```

```json
{
  "name": "my-api",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=26" },
  "imports": { "#*": "./src/*" },
  "scripts": {
    "dev": "node --watch --env-file-if-exists=.env src/index.ts",
    "typecheck": "tsc --noEmit",
    "test": "node --test"
  },
  "dependencies": { "fastify": "^5.12.10" },
  "devDependencies": { "typescript": "^6.0.0", "@types/node": "^26.0.0" }
}
```

| Trường | Ý nghĩa |
|---|---|
| `private: true` | Chặn publish nhầm |
| `type` | `module` hoặc `commonjs`, xem [Module](03-modules-typescript.md) |
| `engines` | Phiên bản Node yêu cầu. Chỉ cảnh báo, trừ khi đặt `engine-strict=true` |
| `files` | Danh sách **được phép** đưa vào gói publish |
| `bin` | Lệnh CLI package cung cấp |
| `exports`, `imports` | Cổng vào và alias |
| `overrides` | Ép phiên bản dependency gián tiếp (vá lỗ hổng) |
| `devEngines`, `packageManager` | Công cụ mong đợi khi phát triển |

| Loại dependency | Khi nào | `npm ci --omit=dev` có cài |
|---|---|---|
| `dependencies` | Cần lúc chạy | Có |
| `devDependencies` | Build, test, lint | Không |
| `peerDependencies` | Plugin yêu cầu app cung cấp | Có (npm 7+ tự cài) |
| `optionalDependencies` | Cài lỗi vẫn được | Có |

Vì sao có **peerDependencies**: một plugin của Fastify phải dùng **đúng instance** Fastify mà app đang dùng. Nếu plugin khai nó trong `dependencies`, npm có thể cài thêm một bản thứ hai lồng bên trong plugin, và khi đó hai bên có hai class, hai registry khác nhau.

Phân loại sai chỉ lộ ở production: package cần lúc chạy nhưng nằm trong `devDependencies` thì máy dev chạy tốt, image cài `--omit=dev` chết với `ERR_MODULE_NOT_FOUND`.

## 2. Semver

`MAJOR.MINOR.PATCH`: major phá vỡ tương thích, minor thêm tính năng, patch sửa lỗi. Đây là **lời hứa của tác giả**, không phải bảo đảm.

| Khai báo | Chấp nhận |
|---|---|
| `1.2.3` | Đúng 1.2.3 |
| `~1.2.3` | `>=1.2.3 <1.3.0` |
| `^1.2.3` | `>=1.2.3 <2.0.0` |
| `^0.2.3` | `>=0.2.3 <0.3.0` (bản 0.x coi minor là phá vỡ) |
| `^0.0.3` | Chỉ 0.0.3 |
| `*`, `latest` | Bất kỳ, tránh dùng |

Trong các bản khớp range, npm thường chọn bản **cao nhất** (ưu tiên tag `latest` nếu nó khớp). Kiểm tra bằng chính thư viện `semver` mà npm dùng:

```text
maxSatisfying(['1.2.3','1.2.9','1.9.0','2.0.0'], '^1.2.3')  -> 1.9.0
maxSatisfying(['1.2.3','1.2.9','1.9.0','2.0.0'], '~1.2.3')  -> 1.2.9
satisfies('1.3.0-beta.1', '^1.2.3')                         -> false
satisfies('1.2.4-beta.1', '^1.2.4-beta.0')                  -> true
```

Bản **prerelease** không lọt vào range thường; chỉ được nhận khi range cũng ghi prerelease của cùng `MAJOR.MINOR.PATCH`.

## 3. Lockfile và lệnh hằng ngày

`package.json` nói "`^5.12.10`". Hôm nay và tháng sau, câu đó cho ra hai cây khác nhau, chưa kể hàng trăm dependency gián tiếp. `package-lock.json` chốt lại: mỗi package trong cây có `version`, `resolved` (URL tarball) và `integrity` (**hash SHA-512**). Tải về mà hash lệch thì cài thất bại, nên registry hay proxy không tráo được nội dung.

npm xếp cây **phẳng** (hoisting): package được đưa lên `node_modules` gốc khi có thể, bản xung đột phiên bản nằm lồng bên trong package cần nó.

```text
app cần A và B; A cần C@^1, B cần C@^2

node_modules/
├─ A/
├─ C/                 <- C@1 được hoist
└─ B/
   └─ node_modules/C/ <- C@2 lồng riêng
```

Node tìm `node_modules` từ gần đến xa (xem [thuật toán tìm module](03-modules-typescript.md#3-thuật-toán-tìm-module)) nên A thấy C@1, B thấy C@2. Mặt trái: app có thể `import 'C'` dù không khai báo, và sẽ vỡ khi A đổi dependency (**phantom dependency**).

| Lệnh | Tác dụng |
|---|---|
| `npm install <pkg>` | Thêm dependency, cập nhật lockfile |
| `npm install -D <pkg>` | Thêm vào devDependencies |
| `npm ci` | Xoá `node_modules`, cài **đúng** lockfile, lỗi nếu lệch `package.json` |
| `npm outdated`, `npm update` | Xem và cập nhật trong phạm vi semver |
| `npm ls <pkg>`, `npm explain <pkg>` | Ai kéo package này vào |
| `npm audit`, `npm audit fix` | Lỗ hổng đã biết |
| `npm view <pkg> version` | Bản mới nhất trên registry |
| `npm publish --dry-run` | Xem file nào sẽ bị publish |

`npm install` không tự nâng mọi thứ: khi lockfile còn thoả `package.json`, nó giữ phiên bản đã khoá. Nó chỉ **được phép sửa** lockfile, còn `npm ci` thì không. Trong Docker, copy `package.json` và lockfile rồi `npm ci` **trước** khi copy source, để layer cài đặt được cache cho tới khi dependency đổi.

Merge conflict trong lockfile: giải quyết conflict ở `package.json` trước, rồi chạy `npm install` để npm dựng lại lockfile; đừng sửa tay.

| | npm | pnpm | Yarn |
|---|---|---|---|
| Đi kèm Node | Có | Không | Không |
| `node_modules` | Phẳng (hoisting) | Store chung + symlink, chặt | Plug'n'Play hoặc phẳng |
| Dùng được package không khai báo | Có (nguy hiểm) | Mặc định không | Tuỳ chế độ |

Chọn một công cụ cho cả dự án, không trộn lockfile. **Corepack** không còn phát hành kèm từ Node 25, cần cài riêng nếu muốn dùng.

## 4. npm 12 và supply chain

Package độc hại chạy với **toàn quyền** của bạn, và script `postinstall` là đường tấn công phổ biến: nó chạy ngay khi cài, trên máy dev và trên CI (nơi có token), trước khi bạn import dòng nào. npm 12 đổi mặc định:

| Thay đổi ở npm 12 | Chi tiết |
|---|---|
| Install script của dependency bị **chặn** | Kể cả build `node-gyp` ngầm. Duyệt bằng `npm install-scripts approve <pkg>`, ghi vào `allowScripts` trong `package.json` |
| Dependency từ git hoặc URL tarball | `allow-git`, `allow-remote` mặc định `none` |
| Bỏ `npm-shrinkwrap.json` | Đổi tên thành `package-lock.json` |
| Flag CLI lạ hoặc viết tắt | Báo lỗi thay vì cảnh báo |
| Yêu cầu Node | `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0` |

```bash
npm install
npm install-scripts ls              # package nào có script chưa được duyệt
npm install-scripts approve sharp   # duyệt, ghi allowScripts
npm rebuild                          # chạy script vừa duyệt
```

Triệu chứng khi quên duyệt: cài không lỗi, nhưng addon native (ví dụ `sharp`, `bcrypt`) lỗi lúc chạy vì binary chưa được build hoặc tải. Chặn script cũng **không** bảo vệ khỏi code độc chạy lúc bạn `import` package.

Nên bật thêm:

```ini
# .npmrc
min-release-age=3
save-exact=true
engine-strict=true
```

`min-release-age` (tính theo **ngày**, có từ npm 11.10) bỏ qua bản vừa publish, tránh cài phải bản độc hại trước khi nó bị gỡ. Đổi lại, bản vá bảo mật khẩn cũng đến muộn, khi đó phải nới riêng.

> [!warning] Không commit token
> Trong `.npmrc` của repo chỉ ghi tham chiếu biến môi trường: `//registry.npmjs.org/:_authToken=${NPM_TOKEN}`.

## 5. Script, npx, node --run

- Script chạy trong shell (`sh` trên Linux, mặc định `cmd.exe` trên Windows) với `node_modules/.bin` trong `PATH`, nên gọi `tsc`, `eslint` trực tiếp. Cú pháp kiểu `FOO=1 node x` vì vậy không chạy trên Windows.
- `pretest` / `posttest` tự chạy quanh `npm test`.
- Truyền tham số: `npm run test -- --watch`.
- `npx <pkg>` chạy binary local, chưa có thì tải về. Kiểm tra kỹ tên package (typosquatting).
- **`node --run <script>`** khởi động nhanh hơn `npm run` (không phải nạp npm) nhưng **không** chạy script `pre` / `post`. `node --run` không tham số sẽ liệt kê script (Node 26.9+).

Trong container, đặt `CMD ["node", "dist/index.js"]` thay vì `npm start`, để `SIGTERM` tới thẳng process Node (xem [graceful shutdown](15-error-handling-shutdown.md)).

## 6. Workspaces

Nhiều package trong một repo, một lockfile, một lần cài:

```json
{ "private": true, "workspaces": ["apps/*", "packages/*"] }
```

```bash
npm install zod -w apps/api      # cài cho một workspace
npm run test --workspaces        # chạy ở tất cả
```

npm tạo **symlink** `node_modules/<tên package>` trỏ vào thư mục workspace, nên app import package nội bộ theo tên và thấy thay đổi ngay. Symlink được đổi về đường dẫn thật, nằm ngoài `node_modules`, nên type stripping vẫn áp dụng cho file `.ts` trong đó. Image Docker chỉ copy một app phải nhớ copy cả package nội bộ nó trỏ tới.

## 7. Dựng dự án TypeScript

```bash
npm i fastify
npm i -D typescript@6 @types/node@26 eslint @eslint/js typescript-eslint prettier
```

> [!warning] Vì sao `typescript@6` mà chưa phải 7
> TypeScript 7 (bản viết bằng Go) đã phát hành và `tsc` nhanh hơn nhiều, nhưng `typescript-eslint` 8.77 mới khai báo hỗ trợ `typescript <6.1.0`. Kiểm tra lại peer dependency trước khi nâng.

Cấu trúc theo tầng (dự án lớn nên tổ chức theo **feature**):

```text
my-api/
├─ src/
│  ├─ constants/      # hằng số, mã lỗi, message
│  ├─ routes/         # khai báo route
│  ├─ controllers/    # nhận request, gọi service, trả response
│  ├─ services/       # nghiệp vụ
│  ├─ repositories/   # truy cập database
│  ├─ models/         # kiểu dữ liệu, schema
│  ├─ middlewares/    # auth, validate, xử lý lỗi, upload file
│  ├─ utils/          # crypto, email, file, jwt
│  └─ index.ts
├─ test/
├─ .env.example
├─ .editorconfig
├─ .gitignore
├─ eslint.config.js
├─ .prettierrc
├─ package.json
└─ tsconfig.json
```

`tsconfig.json` xem [bài Module](03-modules-typescript.md#tsconfig-khớp-với-node). ESLint dùng **flat config** (`.eslintrc`, `.eslintignore` đã bị bỏ từ ESLint 10):

```js
// eslint.config.js
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import { defineConfig } from 'eslint/config';

export default defineConfig(
  { ignores: ['dist/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
);
```

ESLint lo **chất lượng code**, Prettier lo **format**. Chạy Prettier riêng (`prettier --check .`) thay vì nhét vào rule ESLint. Cài extension ESLint, Prettier, EditorConfig cho editor.

```json
{ "semi": false, "singleQuote": true, "trailingComma": "none", "printWidth": 120, "tabWidth": 2, "endOfLine": "auto" }
```

```ini
# .editorconfig
root = true
[*]
indent_style = space
indent_size = 2
```

```text
# .gitignore
node_modules/
dist/
.env
*.log
```

Lint và format lúc commit bằng **husky** + **lint-staged**:

```bash
npm i -D husky lint-staged
npx husky init          # tạo .husky/pre-commit và script prepare
```

```json
{ "lint-staged": { "*.{ts,js}": ["eslint --fix", "prettier --write"] } }
```

Hook chạy trên máy dev và bỏ qua được bằng `git commit --no-verify`, nên CI vẫn phải chạy lại lint, typecheck, test.

| Trước đây | Nay |
|---|---|
| `nodemon` | `node --watch` (nodemon vẫn dùng được khi cần cấu hình watch phức tạp) |
| `ts-node` + `tsconfig-paths` | `node file.ts` + subpath imports, hoặc `tsx` |
| `tsc-alias` | Subpath imports |
| `rimraf dist` | `node -e "fs.rmSync('dist',{recursive:true,force:true})"` |
| `dotenv` | `--env-file`, `process.loadEnvFile()` |
| `"baseUrl": "."` | Bỏ: deprecated ở TS 6, bị gỡ ở TS 7 |

**Có cần build không?** Service không dùng cú pháp đặc biệt chạy thẳng `.ts` được. Vẫn build ra JavaScript khi: dùng decorator, publish thư viện, cần bundle/minify (serverless), hoặc runtime đích không hỗ trợ TypeScript. Thư viện không kèm type thì cài `@types/<tên>`, ví dụ `npm i -D @types/express`.

## 8. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| `npm install` trong CI/Docker | `npm ci` (thêm `--omit=dev` cho image chạy) |
| Không commit lockfile | Commit |
| Xoá lockfile khi gặp lỗi (nâng cả cây một lúc) | Đọc lỗi, `npm explain`, dùng `overrides` |
| `--force`, `--legacy-peer-deps` cho qua | Sửa xung đột peer dependency |
| Cài `-g` công cụ của dự án | devDependency + script |
| Copy `node_modules` từ máy dev vào image | Cài trong image (addon native theo OS và kiến trúc) |

## 9. Câu hỏi phỏng vấn

> [!question]- `npm ci` khác `npm install`?
> `ci` cài đúng theo lockfile, xoá `node_modules` trước, không sửa file, lỗi nếu lệch. `install` phân giải và có thể cập nhật lockfile.

> [!question]- `dependencies`, `devDependencies`, `peerDependencies`?
> Cần lúc chạy, cần lúc phát triển, và thứ package yêu cầu **bên dùng** cung cấp để tránh hai bản.

> [!question]- Giảm rủi ro supply chain thế nào?
> Lockfile + `npm ci`, chặn install script, `min-release-age`, ít dependency, quét lỗ hổng trong CI, publish bằng trusted publishing / provenance.

## Tham khảo

- [npm: package.json](https://docs.npmjs.com/cli/v12/configuring-npm/package-json)
- [npm: changelog v12](https://docs.npmjs.com/cli/v12/using-npm/changelog)
- [npm: install-scripts](https://docs.npmjs.com/cli/v12/commands/npm-install-scripts)
- [typescript-eslint](https://typescript-eslint.io/getting-started)

---

- Trước đó: [Module và TypeScript](03-modules-typescript.md)
- Tiếp theo: [process, config và env](05-process-config-env.md)
