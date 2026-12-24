---
title: "Authorization: RBAC, ABAC, ReBAC"
status: done
---

# Authorization: RBAC, ABAC, ReBAC

> [!summary] Tóm tắt
> - Câu hỏi của authorization: **subject** có được làm **action** trên **resource** trong **context** này không.
> - **RBAC** theo vai trò, **ABAC** theo thuộc tính, **ReBAC** theo quan hệ. Hệ thống thật thường kết hợp.
> - Kiểm ở **server**, **mặc định từ chối**, và kiểm trên **từng object** (lỗi số 1 của API là BOLA).

## Mục lục

- [1. Ba mô hình](#1-ba-mô-hình)
- [2. RBAC](#2-rbac)
- [3. ABAC và kiểm quyền theo object](#3-abac-và-kiểm-quyền-theo-object)
- [4. ReBAC](#4-rebac)
- [5. BOLA / IDOR: lỗi phổ biến nhất](#5-bola--idor-lỗi-phổ-biến-nhất)
- [6. Trong NestJS](#6-trong-nestjs)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. Ba mô hình

Authentication cho biết request là của An; nó không nói An được sửa hoá đơn số 7 hay không. Ba mô hình dưới đây khác nhau ở **dữ liệu nào được dùng để trả lời**.

| | RBAC | ABAC | ReBAC |
|---|---|---|---|
| Quyết định theo | Role của user | Thuộc tính user, resource, môi trường | Quan hệ giữa user và object |
| Ví dụ | `admin` được xoá | Cùng phòng ban, trong giờ làm, số tiền < hạn mức | Editor của folder thì sửa được file bên trong |
| Mạnh | Đơn giản, dễ audit | Linh hoạt | Chia sẻ, phân cấp (kiểu Google Drive) |
| Yếu | **Role explosion** | Khó trả lời "ai xem được cái này" | Cần hạ tầng quan hệ |
| Công cụ | Tự viết, CASL | Cedar, OPA | OpenFGA, SpiceDB (theo mô hình Zanzibar) |

```mermaid
flowchart LR
    S["Subject"] --> P["Policy decision"]
    A["Action"] --> P
    R["Resource"] --> P
    C["Context"] --> P
    P --> D{"allow hay deny"}
```

Tách **PDP** (nơi quyết định) khỏi **PEP** (nơi thi hành: guard, service) giúp đổi luật mà không sửa khắp nơi.

## 2. RBAC

Gán quyền trực tiếp cho từng user thì 500 nhân viên × 40 quyền là thứ không ai rà soát được. RBAC chèn một tầng ở giữa: user → role → permission. Dữ liệu mẫu:

| `user_roles` | | `role_permissions` | |
|---|---|---|---|
| **user** | **role** | **role** | **permission** |
| an | editor | viewer | `post:read` |
| binh | viewer | editor | `post:read`, `post:write` |
| chi | admin | admin | `post:read`, `post:write`, `post:delete` |

"An có được xoá không?" là phép nối: `an` → `editor` → không có `post:delete` → từ chối.

```ts
// chạy: node rbac.ts
const ROLE_PERMISSIONS = {
  viewer: ['post:read'],
  editor: ['post:read', 'post:write'],
  admin: ['post:read', 'post:write', 'post:delete'],
} as const;

type Role = keyof typeof ROLE_PERMISSIONS;
type Permission = (typeof ROLE_PERMISSIONS)[Role][number];

const can = (roles: Role[], permission: Permission) =>
  roles.some((role) => (ROLE_PERMISSIONS[role] as readonly string[]).includes(permission));

console.log(can(['viewer'], 'post:write')); // false
console.log(can(['viewer', 'editor'], 'post:write')); // true
console.log(can([], 'post:read')); // false
```

Code nên hỏi **permission** (`post:delete`), không hỏi role (`role === 'admin'`): thêm role mới không phải sửa code.

**Role explosion** xảy ra khi quyền phụ thuộc phạm vi. "Sửa bài của phòng mình" với 20 phòng ban và 3 mức thành 60 role (`editor_sales`, `editor_hr`…). Lối ra là gán role **theo phạm vi** (`an` là `editor` *trong* project 5), hoặc đưa điều kiện sang ABAC/ReBAC. Với đa tenant, role luôn gắn với tenant: admin của công ty A không phải admin ở công ty B.

## 3. ABAC và kiểm quyền theo object

ABAC viết luật trên thuộc tính đọc được **tại thời điểm kiểm tra**. Ví dụ dữ liệu:

| | `id` | `tenantId` | khác |
|---|---|---|---|
| user an | `a` | `t1` | roles: `[]` |
| user boss | `b` | `t2` | roles: `[accountant]` |
| invoice 7 | `7` | `t1` | ownerId `a`, status `draft` |

An sửa được (cùng tenant, còn draft, là chủ). Boss không (khác tenant, dù là accountant). Sau khi invoice chuyển `paid`, chính An cũng không sửa được, mà không cần đổi role của ai.

```ts
// chạy: node abac.ts
type User = { id: string; tenantId: string; roles: string[] };
type Invoice = { ownerId: string; tenantId: string; status: 'draft' | 'paid' };

function canUpdateInvoice(user: User, invoice: Invoice): boolean {
  if (user.tenantId !== invoice.tenantId) return false; // cách ly tenant luôn đứng đầu
  if (invoice.status !== 'draft') return false;
  return invoice.ownerId === user.id || user.roles.includes('accountant');
}

const alice = { id: 'a', tenantId: 't1', roles: [] };
const boss = { id: 'b', tenantId: 't2', roles: ['accountant'] };
const invoice = { ownerId: 'a', tenantId: 't1', status: 'draft' as const };

console.log(canUpdateInvoice(alice, invoice)); // true
console.log(canUpdateInvoice(boss, invoice)); // false
console.log(canUpdateInvoice(alice, { ...invoice, status: 'paid' })); // false
```

Có một khe hở khi đồng thời: kiểm thấy `draft`, trước khi `UPDATE` thì request khác đã chuyển sang `paid` (**TOCTOU**). Đưa điều kiện vào chính câu ghi, `UPDATE invoices SET ... WHERE id = ? AND tenant_id = ? AND status = 'draft'`, hoặc lock dòng trong transaction.

Điểm yếu "ai xem được cái này": luật là code, muốn liệt kê phải chạy nó trên mọi user. Muốn liệt kê "An xem được những gì" thì luật phải dịch được thành điều kiện `WHERE`, không thể tải cả bảng rồi lọc trong app.

## 4. ReBAC

Dữ liệu là các bộ quan hệ `(object, relation, subject)`. Quyền được **suy ra** bằng cách đi theo quan hệ.

```txt
folder:reports#editor@user:an      An là editor của folder reports
doc:q4#parent@folder:reports       doc q4 nằm trong folder reports
doc:q4#viewer@user:binh            Bình được chia sẻ xem riêng doc q4
```

Câu hỏi "An sửa được `doc:q4` không?": không có tuple trực tiếp → `doc:q4` có parent `folder:reports` → An là editor của folder đó → được. Chia sẻ thêm cho một người là thêm **một dòng dữ liệu**; chuyển doc sang folder khác là đổi một dòng và quyền thay đổi theo, không phải cập nhật từng file.

```ts
// chạy: node rebac.ts
const tuples = [
  'folder:reports#editor@user:an',
  'doc:q4#parent@folder:reports',
  'doc:q4#viewer@user:binh',
];
const has = (t: string) => tuples.includes(t);
const parents = (object: string) =>
  tuples.filter((t) => t.startsWith(`${object}#parent@`)).map((t) => t.split('@')[1]);

function canEdit(object: string, user: string): boolean {
  return has(`${object}#editor@${user}`) || parents(object).some((p) => canEdit(p, user));
}
const canView = (object: string, user: string) =>
  has(`${object}#viewer@${user}`) || canEdit(object, user);

console.log(canEdit('doc:q4', 'user:an')); // true
console.log(canEdit('doc:q4', 'user:binh')); // false
console.log(canView('doc:q4', 'user:binh')); // true
```

Bản mô phỏng này bỏ qua những thứ khiến ReBAC cần hạ tầng riêng: quan hệ vòng (A là parent của B, B là parent của A) làm recursion không dừng, cây sâu cần nhiều lần tra, và cache có thể trả quyền cũ ngay sau khi gỡ chia sẻ. Zanzibar xử lý điểm cuối bằng token đánh dấu version dữ liệu (zookie). Dùng engine ngoài còn phải giữ tuple đồng bộ với database nghiệp vụ; ghi hai nơi không chung transaction cần [outbox](../../06-architecture/microservices/08-outbox-inbox-idempotency.md) hoặc cơ chế tương tự.

## 5. BOLA / IDOR: lỗi phổ biến nhất

**IDOR** (Insecure Direct Object Reference) và **BOLA** (Broken Object Level Authorization) chỉ cùng một lỗi: server dùng ID do client đưa để lấy object mà không kiểm người gọi có quyền với **object đó**. Bảng `orders`:

| `id` | `owner_id` | `total` |
|---|---|---|
| 1001 | an | 250 |
| 1002 | binh | 990 |

An đăng nhập hợp lệ, gọi `GET /orders/1001`, rồi đổi thành `1002`. Token đúng, role `user` đúng, endpoint được phép gọi, mọi guard đều qua. Không gì ngăn được nếu truy vấn chỉ có `WHERE id = 1002`.

```ts
// ❌ đổi id trên URL là đọc được đơn của người khác
findOne(id: string) {
  return this.orders.findOneBy({ id });
}

// ✅ điều kiện sở hữu nằm ngay trong truy vấn
async findOne(id: string, user: User) {
  const order = await this.orders.findOneBy({ id, ownerId: user.id });
  if (!order) throw new NotFoundException();
  return order;
}
```

Với bản sửa, An xin `1002` nhận `404`: trả `403` sẽ xác nhận đơn đó tồn tại. Lỗi cũng nằm ở ghi và ở ID lồng nhau: `PATCH /orders/1002`, `GET /projects/5/files/99` (kiểm quyền project 5 nhưng quên kiểm file 99 thuộc project 5), hay `ownerId` lấy từ body.

ID ngẫu nhiên (UUID) làm khó đoán nhưng **không thay** kiểm quyền, vì ID lộ qua link chia sẻ, log, lịch sử trình duyệt. Áp dụng cả cho endpoint danh sách, export, tìm kiếm, file download, WebSocket và job chạy nền.

Database hỗ trợ Row-Level Security làm lớp phòng thủ thêm cho đa tenant. Ví dụ PostgreSQL:

```sql
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON orders
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

BEGIN;
SELECT set_config('app.tenant_id', '7b1e2c9a-0000-4000-8000-000000000001', true);  -- true: chỉ trong transaction này
SELECT * FROM orders;
COMMIT;
```

Đặt giá trị theo transaction là quan trọng khi dùng connection pool, nếu không request sau thừa hưởng tenant của request trước. Table owner, superuser và role có `BYPASSRLS` bỏ qua policy (owner có thể bị ép bằng `FORCE ROW LEVEL SECURITY`), nên app phải kết nối bằng role khác.

Test chặn hồi quy: tạo hai user, mỗi người một object, gọi mọi endpoint bằng token của user A với ID của user B, mong `404`/`403` và dữ liệu không đổi.

## 6. Trong NestJS

**Guard theo role tự viết:**

```ts
export const Roles = Reflector.createDecorator<string[]>();

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride(Roles, [context.getHandler(), context.getClass()]);
    if (!required) return true; // muốn "mặc định từ chối" thì trả false và đánh dấu route mở
    const { user } = context.switchToHttp().getRequest();
    return required.some((role) => user?.roles?.includes(role));
  }
}
```

Guard chạy trước khi có ai tải object, nên chỉ trả lời được câu hỏi thô ("role này gọi được route này không"), không trả lời được BOLA.

**`@nestjs/authorization` 1.0.0** (rút từ tài liệu, chưa chạy): quyền viết thành **policy**, guard toàn cục **từ chối** route không khai báo kiểm tra.

```ts
@Policy()
export class ProductPolicy {
  create(user: User) {
    return user.roles.includes('staff'); // chỉ đúng literal true mới cho phép
  }
}

@Controller('products')
export class ProductsController {
  @Post()
  @Can(ProductPolicy, 'create')
  create(@Body() input: CreateProductDto) {}
}
```

Đăng ký `AuthorizationModule.forRoot()` **sau** `AuthenticationModule`. Kiểm theo object đặt trong service, sau khi tải record; policy nhận record làm tham số thứ hai:

```ts
@Policy()
export class OrderPolicy {
  view(user: User, order: Order) {
    return order.ownerId === user.id || user.roles.includes('staff');
  }
}

// trong OrdersService, inject AuthorizationService
await this.authorizationService.authorize(OrderPolicy, 'view', user, order); // bị từ chối thì ném lỗi
```

Đặt ở service nên controller, resolver và queue worker cùng đi qua một luật. Route dựa vào kiểm tra trong service vẫn phải khai báo `@Can.Anyone()` để qua guard toàn cục; khai báo đó không kiểm gì, service quên gọi `authorize` là hở.

**CASL** (`@casl/ability` 7.x) cho luật có điều kiện, dùng chung được cho frontend:

```ts
const { can, build } = new AbilityBuilder(createMongoAbility);
can('read', 'Article');
can('update', 'Article', { authorId: user.id });
const ability = build();

ability.can('update', subject('Article', article));
```

Hỏi `ability.can('update', 'Article')` (không kèm object) trả `true` nếu **có thể** sửa bài nào đó, không có nghĩa sửa được bài này. Frontend chỉ dùng kết quả để ẩn/hiện nút.

## 7. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Chỉ ẩn nút ở UI | Server kiểm tra |
| Kiểm ở controller, service khác gọi thẳng thì bỏ qua | Kiểm ở tầng service/truy vấn |
| Cho client gửi `role` trong body | DTO allowlist field |
| Nhét toàn bộ quyền vào JWT | Token phình và cũ; tra ở server |
| Không test trường hợp bị từ chối | Test "user B truy cập đồ của user A" |

Khi điều tra "sao tôi bị từ chối" hoặc "sao người này xem được", cần log quyết định gồm subject, action, resource ID, kết quả và **luật nào** quyết định.

## 8. Câu hỏi phỏng vấn

> [!question]- Khi nào RBAC không đủ?
> Khi quyền phụ thuộc vào từng object hay điều kiện (chủ sở hữu, phòng ban, chia sẻ riêng). Cố biểu diễn bằng role sẽ sinh ra vô số role.

> [!question]- Đặt kiểm tra quyền ở đâu?
> Guard cho kiểm tra thô (đăng nhập, role). Service hoặc truy vấn cho kiểm tra theo object vì ở đó mới có dữ liệu resource.

## Tham khảo

- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)
- [NestJS: Authorization](https://docs.nestjs.com/security/authorization)
- [PostgreSQL: Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [OpenFGA](https://openfga.dev/docs), [CASL](https://casl.js.org/)

---

← [API key và xác thực máy với máy](11-api-keys-and-machine-auth.md) · [Bảo mật API: OWASP Top 10 và API Security Top 10](13-api-security.md) →
