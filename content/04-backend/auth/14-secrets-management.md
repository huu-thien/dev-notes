---
title: "Quản lý secrets"
status: done
---

# Quản lý secrets

> [!summary] Tóm tắt 30 giây
> - **Secret** = thứ lộ ra là bị mạo danh: mật khẩu DB, khoá ký JWT, API key, client secret, private key.
> - Không nằm trong code, git, Docker image, log.
> - Lớn dần: biến môi trường → **secret manager** → **credential ngắn hạn / workload identity** (không còn secret tĩnh).
> - Đã commit thì coi như **đã lộ**: **xoay ngay**, xoá lịch sử là việc sau.

## Mục lục

- [1. Cấp độ](#1-cấp-độ)
- [2. Không để lọt vào git](#2-không-để-lọt-vào-git)
- [3. Đọc và kiểm tra lúc khởi động](#3-đọc-và-kiểm-tra-lúc-khởi-động)
- [4. Xoay vòng (rotation)](#4-xoay-vòng-rotation)
- [5. Mã hoá dữ liệu nhạy cảm](#5-mã-hoá-dữ-liệu-nhạy-cảm)
- [6. CI/CD không dùng secret dài hạn](#6-cicd-không-dùng-secret-dài-hạn)
- [7. Secret trong Docker build](#7-secret-trong-docker-build)
- [8. Khi secret bị lộ](#8-khi-secret-bị-lộ)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Cấp độ

| Cách | Ưu | Nhược |
|---|---|---|
| Hardcode | Không có | Lộ cho mọi người đọc repo |
| File `.env` | Tiện cho local | Dễ commit nhầm, nằm thô trên đĩa |
| Biến môi trường do nền tảng bơm | Đơn giản, chuẩn 12-factor | Lộ qua crash dump, process con kế thừa |
| File mount (Kubernetes/Docker secret) | Không vào env, cập nhật được | Kubernetes Secret mặc định chỉ base64 trong etcd, cần bật encryption at rest |
| Secret manager / Vault / KMS | Phân quyền, audit, xoay vòng | Thêm hạ tầng |
| Workload identity, OIDC cho CI | Không có secret dài hạn | Phụ thuộc nền tảng |

## 2. Không để lọt vào git

```gitignore
.env
.env.*
!.env.example
*.pem
*.key
```

Commit `.env.example` với giá trị giả. Bật **secret scanning và push protection**, chạy scanner (như gitleaks) ở pre-commit và CI.

## 3. Đọc và kiểm tra lúc khởi động

Node có sẵn việc nạp `.env`: `node --env-file=.env app.js` hoặc `process.loadEnvFile()`. Thiếu cấu hình thì **dừng ngay**, đừng dùng giá trị mặc định.

```ts
// chạy: node config.ts
function requireSecret(env: Record<string, string | undefined>, name: string, minLength = 32) {
  const value = env[name];
  if (!value) throw new Error(`Missing ${name}`);
  if (value.length < minLength) throw new Error(`${name} is too short`); // không in giá trị
  return value;
}

const attempt = (env: Record<string, string>) => {
  try {
    requireSecret(env, 'JWT_SECRET');
    return 'ok';
  } catch (e) {
    return (e as Error).message;
  }
};

console.log(attempt({})); // Missing JWT_SECRET
console.log(attempt({ JWT_SECRET: 'secret' })); // JWT_SECRET is too short
console.log(attempt({ JWT_SECRET: 'x'.repeat(32) })); // ok
```

Kiểm độ dài không đảm bảo độ ngẫu nhiên. Sinh bằng:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

```ts
// ❌ quên cấu hình là chạy với khoá ai cũng biết
const secret = process.env.JWT_SECRET || 'secret';
```

Trong NestJS dùng `ConfigModule` kèm schema validate, hoặc `getOrThrow`:

```ts
JwtModule.registerAsync({
  global: true,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({ secret: config.getOrThrow<string>('JWT_SECRET') }),
});
```

## 4. Xoay vòng (rotation)

```mermaid
flowchart LR
    A["Tạo secret mới"] --> B["Bên kiểm tra chấp nhận cả cũ và mới"]
    B --> C["Bên sử dụng chuyển sang mới"]
    C --> D["Theo dõi không còn ai dùng cũ"]
    D --> E["Thu hồi cũ"]
```

Thiết kế từ đầu cho việc này: khoá ký có `kid`, cho phép hai API key, ứng dụng nạp lại secret không cần build lại.

## 5. Mã hoá dữ liệu nhạy cảm

Dữ liệu cần đọc lại (token của bên thứ ba, secret TOTP) thì **mã hoá** bằng AEAD. **Envelope encryption**: dữ liệu mã hoá bằng data key, data key mã hoá bằng khoá chính nằm trong KMS.

```ts
// chạy: node encrypt.ts
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const key = randomBytes(32);

function seal(plain: string) {
  const iv = randomBytes(12); // KHÔNG được lặp với cùng một khoá
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

function open(box: Buffer) {
  const decipher = createDecipheriv('aes-256-gcm', key, box.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(box.subarray(12, 28));
  return Buffer.concat([decipher.update(box.subarray(28)), decipher.final()]).toString('utf8');
}

const box = seal('third-party-token-demo');
console.log(open(box)); // third-party-token-demo
box[box.length - 1] ^= 1;
try {
  open(box);
} catch {
  console.log('tampered'); // tampered
}
```

## 6. CI/CD không dùng secret dài hạn

Thay vì lưu access key của cloud trong CI, pipeline xin một **OIDC token** ngắn hạn của chính nó rồi đổi lấy quyền tạm thời. Cloud chỉ chấp nhận token đúng repo và nhánh.

```yaml
permissions:
  id-token: write # cho phép job xin OIDC token
  contents: read
steps:
  - uses: aws-actions/configure-aws-credentials@v5 # kiểm tra major mới nhất và nên pin theo commit SHA
    with:
      role-to-assume: arn:aws:iam::123456789012:role/deploy # ID giả
      aws-region: ap-southeast-1
```

Điều kiện tin cậy ở phía cloud phải ràng buộc claim `aud` và `sub` (repo, nhánh hoặc environment). Để wildcard rộng là repo khác cũng lấy được quyền.

## 7. Secret trong Docker build

```dockerfile
# syntax=docker/dockerfile:1
RUN --mount=type=secret,id=npm_token NPM_TOKEN="$(cat /run/secrets/npm_token)" npm ci
```

Secret mount chỉ tồn tại trong bước `RUN` đó, không nằm lại trong layer hay `docker history`. Xem thêm phần Docker trong thư mục DevOps.

## 8. Khi secret bị lộ

1. **Thu hồi/xoay** ngay.
2. Xem audit log: đã bị dùng chưa, làm gì.
3. Vá đường rò.
4. Dọn lịch sử git nếu cần (bản clone và fork vẫn còn).
5. Ghi lại sự cố, thông báo theo quy định.

## 9. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| `ARG`/`ENV` secret trong Dockerfile | Build secret, bơm lúc chạy |
| Biến `NEXT_PUBLIC_*`, `VITE_*` chứa secret | Chúng được đóng gói vào frontend |
| Cùng secret cho dev và prod | Tách theo môi trường |
| `console.log(process.env)` | [Redact](../logging/04-sensitive-data.md) |
| Gửi secret qua chat | Secret manager hoặc công cụ chia sẻ một lần |

## 10. Câu hỏi phỏng vấn

> [!question]- Lỡ commit API key thì làm gì trước?
> Thu hồi key đó. Xoá commit không đủ vì có thể đã bị clone hoặc quét trong vài phút.

> [!question]- Biến môi trường có an toàn không?
> Tốt hơn để trong code, nhưng ai đọc được process hay cấu hình triển khai đều thấy, không có audit và rotation. Hệ thống quan trọng nên dùng secret manager hoặc credential ngắn hạn.

## Tham khảo

- [OWASP Secrets Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)
- [GitHub secret scanning](https://docs.github.com/en/code-security/secret-scanning)
- [Node.js: --env-file](https://nodejs.org/api/cli.html#--env-filefile)

---

← [Bảo mật API: OWASP Top 10 và API Security Top 10](13-api-security.md) · [Câu hỏi phỏng vấn Authentication và Security](15-interview-questions.md) →
