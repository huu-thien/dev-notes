---
title: "npm, package.json và khởi tạo dự án TypeScript"
status: done
---

# npm, package.json và khởi tạo dự án TypeScript

> [!summary] Tóm tắt 30 giây
> - `package.json` khai báo dependency và script, **lockfile** ghi đúng phiên bản đã cài. Commit cả hai.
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

## 2. Semver

`MAJOR.MINOR.PATCH`: major phá vỡ tương thích, minor thêm tính năng, patch sửa lỗi. Đây là **lời hứa của tác giả**, không phải bảo đảm.

| Khai báo | Chấp nhận |
|---|---|
| `1.2.3` | Đúng 1.2.3 |
| `~1.2.3` | `>=1.2.3 <1.3.0` |
| `^1.2.3` | `>=1.2.3 <2.0.0` |
| `^0.2.3` | `>=0.2.3 <0.3.0` (bản 0.x coi minor là phá vỡ) |
| `*`, `latest` | Bất kỳ, tránh dùng |

## 3. Lockfile và lệnh hằng ngày

`package-lock.json` ghi phiên bản, URL và **hash toàn vẹn** của toàn bộ cây dependency.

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

| | npm | pnpm | Yarn |
|---|---|---|---|
| Đi kèm Node | Có | Không | Không |
| `node_modules` | Phẳng (hoisting) | Store chung + symlink, chặt | Plug'n'Play hoặc phẳng |
| Dùng được package không khai báo | Có (nguy hiểm) | Mặc định không | Tuỳ chế độ |

Chọn một công cụ cho cả dự án, không trộn lockfile. **Corepack** không còn phát hành kèm từ Node 25, cần cài riêng nếu muốn dùng.

## 4. npm 12 và supply chain

Package độc hại chạy với **toàn quyền** của bạn, và script `postinstall` là đường tấn công phổ biến. npm 12 đổi mặc định:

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

Nên bật thêm:

```ini
# .npmrc
min-release-age=3
save-exact=true
engine-strict=true
```

`min-release-age` (tính theo **ngày**, có từ npm 11.10) bỏ qua bản vừa publish, tránh cài phải bản độc hại trước khi nó bị gỡ.

> [!warning] Không commit token
> Trong `.npmrc` của repo chỉ ghi tham chiếu biến môi trường: `//registry.npmjs.org/:_authToken=${NPM_TOKEN}`.

## 5. Script, npx, node --run

- Script chạy với `node_modules/.bin` trong `PATH`, nên gọi `tsc`, `eslint` trực tiếp.
- `pretest` / `posttest` tự chạy quanh `npm test`.
- Truyền tham số: `npm run test -- --watch`.
- `npx <pkg>` chạy binary local, chưa có thì tải về. Kiểm tra kỹ tên package (typosquatting).
- **`node --run <script>`** khởi động nhanh hơn `npm run` nhưng **không** chạy script `pre` / `post`. `node --run` không tham số sẽ liệt kê script (Node 26.9+).

## 6. Workspaces

```json
{ "private": true, "workspaces": ["apps/*", "packages/*"] }
```

```bash
npm install zod -w apps/api      # cài cho một workspace
npm run test --workspaces        # chạy ở tất cả
```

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
| Xoá lockfile khi gặp lỗi | Đọc lỗi, `npm explain`, dùng `overrides` |
| `--force`, `--legacy-peer-deps` cho qua | Sửa xung đột peer dependency |
| Cài `-g` công cụ của dự án | devDependency + script |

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
