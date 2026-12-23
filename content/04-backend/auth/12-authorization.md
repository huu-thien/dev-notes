---
title: "Authorization: RBAC, ABAC, ReBAC"
status: done
---

# Authorization: RBAC, ABAC, ReBAC

> [!summary] Tóm tắt 30 giây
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

## 3. ABAC và kiểm quyền theo object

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

## 4. ReBAC

Dữ liệu là các bộ quan hệ `(object, relation, subject)`. Quyền được **suy ra** bằng cách đi theo quan hệ.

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

## 5. BOLA / IDOR: lỗi phổ biến nhất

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

ID ngẫu nhiên (UUID) làm khó đoán nhưng **không thay** kiểm quyền. Áp dụng cả cho endpoint danh sách, export, tìm kiếm, file download, WebSocket và job chạy nền. Database hỗ trợ Row-Level Security làm lớp phòng thủ thêm cho đa tenant.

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

Đăng ký `AuthorizationModule.forRoot()` **sau** `AuthenticationModule`.

**CASL** (`@casl/ability` 7.x) cho luật có điều kiện, dùng chung được cho frontend:

```ts
const { can, build } = new AbilityBuilder(createMongoAbility);
can('read', 'Article');
can('update', 'Article', { authorId: user.id });
const ability = build();

ability.can('update', subject('Article', article));
```

## 7. Lỗi thường gặp

| ❌ Sai | ✅ Đúng |
|---|---|
| Chỉ ẩn nút ở UI | Server kiểm tra |
| Kiểm ở controller, service khác gọi thẳng thì bỏ qua | Kiểm ở tầng service/truy vấn |
| Cho client gửi `role` trong body | DTO allowlist field |
| Nhét toàn bộ quyền vào JWT | Token phình và cũ; tra ở server |
| Không test trường hợp bị từ chối | Test "user B truy cập đồ của user A" |

## 8. Câu hỏi phỏng vấn

> [!question]- Khi nào RBAC không đủ?
> Khi quyền phụ thuộc vào từng object hay điều kiện (chủ sở hữu, phòng ban, chia sẻ riêng). Cố biểu diễn bằng role sẽ sinh ra vô số role.

> [!question]- Đặt kiểm tra quyền ở đâu?
> Guard cho kiểm tra thô (đăng nhập, role). Service hoặc truy vấn cho kiểm tra theo object vì ở đó mới có dữ liệu resource.

## Tham khảo

- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)
- [NestJS: Authorization](https://docs.nestjs.com/security/authorization)
- [OpenFGA](https://openfga.dev/docs), [CASL](https://casl.js.org/)

---

← [API key và xác thực máy với máy](11-api-keys-and-machine-auth.md) · [Bảo mật API: OWASP Top 10 và API Security Top 10](13-api-security.md) →
