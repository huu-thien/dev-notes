---
title: "Quản lý secrets"
status: done
---

# Quản lý secrets

> [!summary] Tóm tắt
> - **Secret** = thứ lộ ra là bị mạo danh: mật khẩu DB, signing key JWT, API key, client secret, private key.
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
| Biến môi trường do nền tảng bơm | Đơn giản, chuẩn 12-factor | Lộ qua crash dump, child process inherit |
| File mount (Kubernetes/Docker secret) | Không vào env, cập nhật được | Kubernetes Secret mặc định chỉ base64 trong etcd, cần bật encryption at rest |
| Secret manager / Vault / KMS | Phân quyền, audit, xoay vòng | Thêm hạ tầng |
| Workload identity, OIDC cho CI | Không có secret dài hạn | Phụ thuộc nền tảng |

Secret manager đặt ra câu hỏi: app chứng minh danh tính với nó bằng gì? Nếu lại bằng một token tĩnh trong biến môi trường thì chỉ dời bí mật sang chỗ khác. Vì vậy nó đi cùng workload identity (**secret zero** do nền tảng cấp). Khi app đọc secret lúc chạy, cache in-memory có thời hạn: gọi secret manager mỗi request thì vừa chậm, vừa biến nó thành điểm lỗi của mọi request; cache quá lâu thì không nhận được giá trị mới sau rotation.

Với file mount của Kubernetes, file được cập nhật sau một độ trễ (trừ khi mount bằng `subPath`), còn biến môi trường lấy từ Secret chỉ đổi khi container khởi động lại. App muốn nhận giá trị mới từ file cũng phải tự đọc lại.

## 2. Không để lọt vào git

```gitignore
.env
.env.*
!.env.example
*.pem
*.key
```

Commit `.env.example` với giá trị giả. Bật **secret scanning và push protection**, chạy scanner (như gitleaks) ở pre-commit và CI.

`.gitignore` chỉ tác động file **chưa được track**. File đã commit rồi mới thêm vào ignore vẫn tiếp tục được theo dõi; `git rm --cached` gỡ khỏi các commit sau, còn nội dung cũ vẫn nằm trong lịch sử.

## 3. Đọc và kiểm tra lúc khởi động

Node có sẵn việc nạp `.env`: `node --env-file=.env app.js` hoặc `process.loadEnvFile()`. Thiếu cấu hình thì **dừng ngay**, đừng dùng giá trị mặc định. Dừng lúc khởi động làm bản deploy hỏng lộ ra ngay ở health check; chạy tiếp thì lỗi xuất hiện ở request đầu tiên cần đến secret, hoặc tệ hơn là không bao giờ xuất hiện.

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
// ❌ quên cấu hình là chạy với key ai cũng biết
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

Rotation giới hạn thời gian một secret bị lộ còn dùng được, và đảm bảo rằng khi sự cố xảy ra bạn **đổi được thật**. Thứ tự quan trọng: nếu đổi bên sử dụng trước khi bên kiểm tra chấp nhận giá trị mới, mọi request trong khoảng giữa đều lỗi. Triển khai rolling còn khiến instance cũ và mới chạy song song.

Ví dụ xoay signing key HMAC, mỗi key có `kid`. Phía ký và phía verify nhận cấu hình qua các lần deploy:

| Lần deploy | Ký bằng | Chấp nhận verify |
|---|---|---|
| 0 | k1 | k1 |
| 1 | k1 | k1, k2 |
| 2 | k2 | k1, k2 |
| 3 (sau khi token k1 cuối cùng hết hạn) | k2 | k2 |

```ts
// chạy: node rotate.ts
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

type Ring = Map<string, Buffer>;
const k1 = randomBytes(32);
const k2 = randomBytes(32);

const mac = (data: string, key: Buffer) => createHmac('sha256', key).update(data).digest();
const sign = (data: string, kid: string, key: Buffer) => ({ data, kid, tag: mac(data, key) });

function verify(msg: ReturnType<typeof sign>, ring: Ring): boolean {
  const key = ring.get(msg.kid);
  return key !== undefined && timingSafeEqual(mac(msg.data, key), msg.tag);
}

const old = sign('user=an', 'k1', k1);
const fresh = sign('user=an', 'k2', k2);

console.log(verify(fresh, new Map([['k1', k1]]))); // false: đổi bên ký quá sớm
const both: Ring = new Map([['k1', k1], ['k2', k2]]);
console.log(verify(old, both), verify(fresh, both)); // true true
console.log(verify(old, new Map([['k2', k2]]))); // false: chỉ gỡ k1 khi token cũ đã hết hạn
```

Mật khẩu database theo cùng ý tưởng với **hai user**: app đang dùng `app_a`; đặt mật khẩu mới cho `app_b` (cùng quyền), đổi cấu hình app sang `app_b`, chờ connection cũ đóng, rồi mới đổi mật khẩu `app_a`. Connection đã mở thường không bị kiểm lại mật khẩu, nên việc "mọi thứ vẫn chạy" ngay sau khi đổi chưa chứng minh gì: lỗi chỉ xuất hiện khi pool mở connection mới.

Thiết kế từ đầu cho việc này: signing key có `kid`, cho phép hai API key, ứng dụng nạp lại secret không cần build lại. Bước D cần dữ liệu: log hoặc metric theo `kid`/`keyId` để biết giá trị cũ còn ai dùng. Khi secret **đã lộ**, thứ tự đổi ưu tiên khác: thu hồi ngay và chấp nhận gián đoạn thường rẻ hơn để kẻ tấn công tiếp tục dùng.

## 5. Mã hoá dữ liệu nhạy cảm

Dữ liệu cần đọc lại (token của bên thứ ba, secret TOTP) thì **mã hoá** bằng AEAD, loại mã hoá vừa giấu nội dung vừa phát hiện dữ liệu bị sửa. **Envelope encryption**: dữ liệu mã hoá bằng data key, data key mã hoá bằng master key nằm trong KMS.

```ts
// chạy: node encrypt.ts
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const key = randomBytes(32);

function seal(plain: string) {
  const iv = randomBytes(12); // KHÔNG được lặp với cùng một key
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

Database lưu `ciphertext` cùng **data key đã mã hoá**. Đọc dữ liệu: gửi data key đã mã hoá cho KMS, nhận bản rõ, giải mã tại chỗ. Lợi ích: dữ liệu lớn không phải gửi tới KMS, mọi lần mở khoá có audit, và đổi master key thường không phải mã hoá lại toàn bộ dữ liệu (nhiều KMS giữ version cũ để giải mã; muốn bỏ hẳn version cũ thì phải bọc lại data key). Ai chiếm được app thì vẫn gọi được KMS bằng quyền của app: mã hoá chủ yếu bảo vệ trường hợp lộ dump hay backup.

## 6. CI/CD không dùng secret dài hạn

Thay vì lưu access key của cloud trong CI, pipeline xin một **OIDC token** ngắn hạn của chính nó rồi đổi lấy quyền tạm thời. Cloud verify chữ ký của token bằng public key của CI provider, chỉ chấp nhận token đúng repo và nhánh.

```yaml
permissions:
  id-token: write # cho phép job xin OIDC token
  contents: read
steps:
  - uses: aws-actions/configure-aws-credentials@v6 # nên pin theo commit SHA
    with:
      role-to-assume: arn:aws:iam::123456789012:role/deploy # ID giả
      aws-region: ap-southeast-1
```

Điều kiện tin cậy ở phía cloud phải ràng buộc claim `aud` và `sub` (repo, nhánh hoặc environment):

```json
"Condition": {
  "StringEquals": {
    "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
    "token.actions.githubusercontent.com:sub": "repo:example-org/shop:ref:refs/heads/main"
  }
}
```

Để wildcard rộng là repo khác cũng lấy được quyền. Định dạng `sub` thay đổi theo ngữ cảnh job (environment, pull request) và cấu hình của GitHub, nên so với token thật khi nhận lỗi từ chối `AssumeRoleWithWebIdentity`.

## 7. Secret trong Docker build

```dockerfile
# syntax=docker/dockerfile:1
RUN --mount=type=secret,id=npm_token NPM_TOKEN="$(cat /run/secrets/npm_token)" npm ci
```

```bash
docker build --secret id=npm_token,env=NPM_TOKEN .
```

Secret mount chỉ tồn tại trong bước `RUN` đó, không nằm lại trong layer hay `docker history`. `ARG` và `ENV` thì có: giá trị đọc được từ metadata của image, và xoá file ở layer sau không xoá nó khỏi layer trước. Secret mount không cứu được nếu chính lệnh đó ghi token ra file trong image. Xem thêm phần Docker trong thư mục DevOps.

## 8. Khi secret bị lộ

1. **Thu hồi/xoay** ngay.
2. Xem audit log: đã bị dùng chưa, làm gì.
3. Vá đường rò.
4. Dọn lịch sử git nếu cần (bản clone và fork vẫn còn).
5. Ghi lại sự cố, thông báo theo quy định.

Phạm vi của bước 1 rộng hơn chính giá trị bị lộ: lộ signing key JWT thì mọi token ký bằng nó đều không còn đáng tin; lộ secret có quyền tạo credential khác thì phải rà cả những credential được tạo ra từ đó.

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
- [Docker: Build secrets](https://docs.docker.com/build/building/secrets/)

---

← [Bảo mật API: OWASP Top 10 và API Security Top 10](13-api-security.md) · [Câu hỏi phỏng vấn Authentication và Security](15-interview-questions.md) →
