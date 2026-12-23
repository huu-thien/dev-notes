---
title: "Angular: Dependency Injection"
status: done
---

# Angular: Dependency Injection

> [!summary] Tóm tắt 30 giây
> - Class **khai báo** thứ nó cần, **injector** tạo và cung cấp.
> - `@Service()` (v22) cho service singleton, `@Injectable` khi cần cấu hình nâng cao. Lấy bằng `inject()`.
> - Injector phân cấp: element trước, rồi environment. Khai ở component thì mỗi instance một bản.

## Mục lục

- [1. Vì sao DI](#1-vì-sao-di)
- [2. @Service và @Injectable](#2-service-và-injectable)
- [3. inject và injection context](#3-inject-và-injection-context)
- [4. Provider](#4-provider)
- [5. InjectionToken](#5-injectiontoken)
- [6. Injector phân cấp](#6-injector-phân-cấp)
- [7. providers và viewProviders](#7-providers-và-viewproviders)
- [8. Tải service lười với injectAsync](#8-tải-service-lười-với-injectasync)
- [9. Lỗi thường gặp](#9-lỗi-thường-gặp)
- [10. Câu hỏi phỏng vấn](#10-câu-hỏi-phỏng-vấn)

## 1. Vì sao DI

Component không tự `new` service nên có thể thay implementation (test, môi trường, tính năng) mà không sửa code, và chia sẻ một instance.

## 2. @Service và @Injectable

```ts
import { Service, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';

@Service()
export class CartStore {
  private readonly http = inject(HttpClient);
  private readonly _items = signal<string[]>([]);
  readonly items = this._items.asReadonly();

  add(sku: string) { this._items.update((list) => [...list, sku]); }
}
```

| | `@Service` (v22) | `@Injectable` |
|---|---|---|
| Singleton ở root | ngầm định | cần `providedIn: 'root'` |
| `inject()` | có | có |
| Constructor injection | **không** | có |
| `useClass`, `useExisting`… | chỉ có `factory` | đầy đủ |
| Scope `platform`… | không | có |
| Tự cung cấp thủ công | `autoProvided: false` | bỏ `providedIn` |

```ts
@Service({ factory: () => (inject(ANALYTICS_ENABLED) ? new GoogleAnalytics() : new Analytics()) })
export class Analytics {}

@Service({ autoProvided: false }) // phải khai trong providers
export class WizardState {}
```

`@Injectable` **không** bị deprecated.

## 3. inject và injection context

`inject()` hợp lệ trong: field initializer, constructor, `factory`/`useFactory`, functional guard/resolver/interceptor, và `runInInjectionContext`.

```ts
export class Page {
  private readonly router = inject(Router);      // ✅ field initializer
  private readonly injector = inject(Injector);

  onClick() {
    // inject(Router);                           // ❌ NG0203
    runInInjectionContext(this.injector, () => inject(Router)); // ✅
  }
}
```

So với constructor: kiểu suy luận tốt, gom được logic thành hàm tái sử dụng (`injectQueryParam()`), không phải truyền `super(...)` khi kế thừa.

```ts
export function injectParam(name: string) {
  const route = inject(ActivatedRoute);
  return toSignal(route.paramMap.pipe(map((p) => p.get(name))), { requireSync: true });
}
```

Modifier: `inject(X, { optional: true, self: true, skipSelf: true, host: true })`.

## 4. Provider

Provider là công thức "khi ai đó xin token T thì đưa cái gì".

```ts
providers: [
  Logger,                                             // viết tắt useClass
  { provide: Logger, useClass: ConsoleLogger },
  { provide: API_URL, useValue: 'https://api.example.com' },
  { provide: OldLogger, useExisting: Logger },        // alias, cùng instance
  { provide: Storage, useFactory: () => inject(PLATFORM_ID) === 'browser' ? localStorage : new MemoryStorage() },
  { provide: VALIDATORS_LIST, useClass: Required, multi: true }, // gom thành mảng
]
```

`useClass` tạo instance **mới** cho token đó, `useExisting` trỏ tới instance có sẵn.

## 5. InjectionToken

Interface bị xóa lúc biên dịch nên không làm token được.

```ts
export interface AppConfig { apiUrl: string }
export const APP_CONFIG = new InjectionToken<AppConfig>('app.config');

export const appConfig: ApplicationConfig = {
  providers: [{ provide: APP_CONFIG, useValue: { apiUrl: '/api' } }],
};

export class ApiClient {
  private readonly config = inject(APP_CONFIG); // kiểu AppConfig
}
```

Token có thể tự cung cấp: `new InjectionToken('x', { providedIn: 'root', factory: () => ... })`.

## 6. Injector phân cấp

```mermaid
flowchart TD
    P["Platform injector"] --> R["Root environment injector"]
    R --> L["Environment injector của route"]
    R -.-> E1["Element injector: App"]
    E1 --> E2["Element injector: Page"]
    E2 --> E3["Element injector: Widget"]
```

Thứ tự tìm: chuỗi **element injector** từ vị trí hiện tại lên trên, sau đó chuỗi **environment injector**, không thấy thì ném `NG0201` (trừ `optional`). Gặp provider đầu tiên thì dừng.

| Khai ở đâu | Phạm vi và vòng đời |
|---|---|
| `@Service()` / `providedIn: 'root'` | một instance toàn app, tree-shake được |
| `ApplicationConfig.providers` | một instance toàn app |
| `Route.providers` | chung cho route đó và con |
| `@Component.providers` | **mỗi instance component một bản**, hủy cùng component |

```ts
@Component({
  selector: 'app-wizard',
  providers: [WizardState], // hai wizard trên trang không giẫm nhau
  template: `<app-step-one /><app-step-two />`,
})
export class Wizard {}
```

## 7. providers và viewProviders

`providers` thấy được bởi component, con trong view **và** nội dung được project. `viewProviders` chỉ thấy bởi view của chính component: nội dung project không thấy.

## 8. Tải service lười với injectAsync

Stable từ v22. Code của service tách thành chunk riêng.

```ts
export class ReportPage {
  private readonly pdf = injectAsync(() => import('./pdf-exporter').then((m) => m.PdfExporter), {
    prefetch: onIdle,
  });

  async export() {
    (await this.pdf()).export();
  }
}
```

Service phải được auto-provide (`@Service()` hoặc `providedIn: 'root'`), và không được import tĩnh ở nơi khác (nếu không chunk không tách).

## 9. Lỗi thường gặp

| Lỗi | Nguyên nhân | Sửa |
|---|---|---|
| `NG0201 No provider` | chưa cung cấp token | thêm provider hoặc `@Service()` |
| `NG0203` | `inject()` ngoài context | chuyển lên field/constructor |
| `NG0200` circular | A cần B, B cần A | tách phần chung ra service thứ ba |
| State "tự reset" | khai `providers` ở component | bỏ, để root |
| State dùng chung ngoài ý muốn | singleton root | khai ở component/route |

## 10. Câu hỏi phỏng vấn

> [!question]- DI giải quyết gì?
> Đảo ngược phụ thuộc: dễ test, dễ thay, quản lý vòng đời tập trung.

> [!question]- Hai component có chia sẻ một service instance không?
> Tùy nơi khai provider: root thì có, khai ở mỗi component thì không.

> [!question]- Thứ tự phân giải?
> Element injector trước, environment injector sau.

> [!question]- InjectionToken dùng khi nào?
> Giá trị không phải class: config, interface, hàm.

## Tham khảo

- [Services](https://angular.dev/guide/di/creating-and-using-services)
- [Hierarchical DI](https://angular.dev/guide/di/hierarchical-dependency-injection)
- [injectAsync](https://angular.dev/api/core/injectAsync)

---

Bài trước: [Resource](./05-resources.md) · Bài sau: [Directive và pipe](./07-directives-and-pipes.md)
