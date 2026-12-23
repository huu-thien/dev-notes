---
title: "Ví dụ NestJS: domain đặt hàng từ đầu đến cuối"
status: done
---

# Ví dụ NestJS: domain đặt hàng từ đầu đến cuối

> [!summary] Tóm tắt 30 giây
> - Một bounded context **Ordering** với bốn lớp: domain, application, infrastructure, interface.
> - Domain và application là TypeScript thuần: **không import NestJS**, test bằng `node --test`.
> - NestJS chỉ xuất hiện ở controller, filter và module (**composition root**).
> - Lưu đơn kèm **outbox** trong một transaction, chống ghi đè bằng `version`.

## Mục lục

- [1. Yêu cầu nghiệp vụ](#1-yêu-cầu-nghiệp-vụ)
- [2. Cấu trúc thư mục](#2-cấu-trúc-thư-mục)
- [3. Domain](#3-domain)
- [4. Application](#4-application)
- [5. Infrastructure](#5-infrastructure)
- [6. Interface và wiring](#6-interface-và-wiring)
- [7. Test](#7-test)
- [8. Những gì còn thiếu cho production](#8-những-gì-còn-thiếu-cho-production)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

Code dùng **NestJS 12**, cấu hình ESM (`"type": "module"`, `module: nodenext`), vì vậy import tương đối có đuôi `.js`.

> [!note] Đã kiểm chứng tới đâu
> Domain, application, repository in-memory và 4 test đã chạy trên Node 26 (đổi đuôi import sang `.ts`). Phần dùng NestJS, `pg` và zod chỉ được type-check với khai báo kiểu rút gọn tự viết, **chưa chạy** với thư viện thật và database thật.

## 1. Yêu cầu nghiệp vụ

- Khách đặt đơn gồm nhiều dòng, mỗi sản phẩm một dòng, tối đa 50 dòng.
- Giá được **chốt** tại lúc đặt.
- Đơn rỗng không đặt được, tổng không vượt hạn mức của khách.
- Chỉ đơn nháp mới sửa được.
- Đặt xong phát `OrderPlaced` cho context khác (kho, thông báo).

## 2. Cấu trúc thư mục

```text
src/
├─ main.ts
├─ shared/result.ts
└─ ordering/
   ├─ ordering.module.ts          # composition root
   ├─ domain/                     # money, order, order-events, order.repository (port)
   ├─ application/                # place-order, ports
   ├─ infrastructure/             # pg và in-memory repository, adapter
   └─ interface/                  # controller, dto, filter
test/place-order.test.ts
```

```mermaid
flowchart LR
    Ctl["OrdersController"] --> UC["PlaceOrder"]
    UC --> Ord["Order, Money"]
    UC --> Port["OrderRepository, CatalogPort, CustomerPort"]
    Pg["PgOrderRepository"] -- implements --> Port
    Mem["InMemoryOrderRepository"] -- implements --> Port
    Mod["OrderingModule"] -. "lắp ráp" .-> UC
    Mod -. "chọn adapter" .-> Pg
```

## 3. Domain

Lỗi nghiệp vụ mang **mã**, không mang HTTP status: domain không biết mình được gọi qua HTTP.

```ts
// src/shared/result.ts
export class DomainError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}
```

```ts
// src/ordering/domain/money.ts
import { DomainError } from '../../shared/result.js';

export type Currency = 'VND' | 'USD';

// Value Object: bất biến, so sánh theo giá trị, tự bảo vệ luật của mình
export class Money {
  readonly amount: number; // đơn vị nhỏ nhất: đồng, cent
  readonly currency: Currency;

  private constructor(amount: number, currency: Currency) {
    this.amount = amount;
    this.currency = currency;
    Object.freeze(this);
  }

  static of(amount: number, currency: Currency): Money {
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new DomainError('MONEY_INVALID', `Số tiền không hợp lệ: ${amount}`);
    }
    return new Money(amount, currency);
  }

  static zero(currency: Currency): Money {
    return new Money(0, currency);
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return Money.of(this.amount + other.amount, this.currency);
  }

  times(quantity: number): Money {
    return Money.of(this.amount * quantity, this.currency);
  }

  isGreaterThan(other: Money): boolean {
    this.assertSameCurrency(other);
    return this.amount > other.amount;
  }

  equals(other: Money): boolean {
    return this.amount === other.amount && this.currency === other.currency;
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new DomainError('CURRENCY_MISMATCH', `${this.currency} khác ${other.currency}`);
    }
  }
}
```

```ts
// src/ordering/domain/order-events.ts
// Domain Event: sự việc ĐÃ xảy ra, đặt tên thì quá khứ, chỉ chứa dữ liệu thuần
export type OrderEvent =
  | { type: 'OrderPlaced'; orderId: string; customerId: string; total: number; currency: string; occurredAt: string }
  | { type: 'OrderCancelled'; orderId: string; reason: string; occurredAt: string };
```

```ts
// src/ordering/domain/order.ts
import { DomainError } from '../../shared/result.js';
import { Money, type Currency } from './money.js';
import type { OrderEvent } from './order-events.js';

export type OrderStatus = 'DRAFT' | 'PLACED' | 'CANCELLED';

export interface OrderLine {
  readonly productId: string;
  readonly unitPrice: Money; // giá CHỐT tại lúc thêm, không tra lại từ Catalog
  readonly quantity: number;
}

export interface OrderState {
  id: string;
  customerId: string;
  currency: Currency;
  status: OrderStatus;
  lines: OrderLine[];
  version: number;
}

const MAX_LINES = 50;

// Aggregate Root: cửa duy nhất để thay đổi Order và các OrderLine bên trong
export class Order {
  #state: OrderState;
  #events: OrderEvent[] = [];

  private constructor(state: OrderState) {
    this.#state = state;
  }

  // Tạo mới: đi qua luật
  static draft(id: string, customerId: string, currency: Currency): Order {
    return new Order({ id, customerId, currency, status: 'DRAFT', lines: [], version: 0 });
  }

  // Dựng lại từ database: không phát event, không chạy lại luật tạo mới
  static restore(state: OrderState): Order {
    return new Order({ ...state, lines: [...state.lines] });
  }

  get id(): string { return this.#state.id; }
  get status(): OrderStatus { return this.#state.status; }
  get version(): number { return this.#state.version; }
  get lines(): readonly OrderLine[] { return [...this.#state.lines]; }

  get total(): Money {
    return this.#state.lines.reduce(
      (sum, line) => sum.add(line.unitPrice.times(line.quantity)),
      Money.zero(this.#state.currency),
    );
  }

  addLine(productId: string, unitPrice: Money, quantity: number): void {
    this.#assertDraft();
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new DomainError('QUANTITY_INVALID', 'Số lượng phải là số nguyên dương');
    }
    if (unitPrice.currency !== this.#state.currency) {
      throw new DomainError('CURRENCY_MISMATCH', 'Đơn hàng chỉ dùng một loại tiền');
    }
    if (this.#state.lines.some((l) => l.productId === productId)) {
      throw new DomainError('DUPLICATE_LINE', 'Sản phẩm đã có trong đơn');
    }
    if (this.#state.lines.length >= MAX_LINES) {
      throw new DomainError('TOO_MANY_LINES', `Tối đa ${MAX_LINES} dòng`);
    }
    this.#state.lines.push({ productId, unitPrice, quantity });
  }

  place(creditLimit: Money, now: Date): void {
    this.#assertDraft();
    if (this.#state.lines.length === 0) {
      throw new DomainError('ORDER_EMPTY', 'Đơn hàng chưa có sản phẩm');
    }
    const total = this.total;
    if (total.isGreaterThan(creditLimit)) {
      throw new DomainError('CREDIT_EXCEEDED', 'Vượt hạn mức của khách');
    }
    this.#state.status = 'PLACED';
    this.#events.push({
      type: 'OrderPlaced',
      orderId: this.#state.id,
      customerId: this.#state.customerId,
      total: total.amount,
      currency: total.currency,
      occurredAt: now.toISOString(),
    });
  }

  cancel(reason: string, now: Date): void {
    if (this.#state.status === 'CANCELLED') return; // gọi lại không gây lỗi
    this.#state.status = 'CANCELLED';
    this.#events.push({ type: 'OrderCancelled', orderId: this.#state.id, reason, occurredAt: now.toISOString() });
  }

  snapshot(): OrderState {
    return { ...this.#state, lines: [...this.#state.lines] };
  }

  pullEvents(): OrderEvent[] {
    const events = this.#events;
    this.#events = [];
    return events;
  }

  #assertDraft(): void {
    if (this.#state.status !== 'DRAFT') {
      throw new DomainError('ORDER_NOT_DRAFT', `Đơn đang ở trạng thái ${this.#state.status}`);
    }
  }
}
```

```ts
// src/ordering/domain/order.repository.ts
import type { Order } from './order.js';

// Port: domain nói nó CẦN gì, không nói lưu bằng gì
export interface OrderRepository {
  findById(id: string): Promise<Order | null>;
  save(order: Order): Promise<void>;
}
```

Điểm đáng chú ý:

- `#state` là private thật của JavaScript, không sửa được từ ngoài kể cả khi bỏ qua type.
- `restore` không chạy luật tạo mới và không phát event.
- `place` nhận `creditLimit` và `now` làm tham số: domain không tự gọi database hay đồng hồ, nên test được dễ dàng.

> [!note] Hạn mức theo từng đơn
> Luật ở đây áp cho **một đơn**. Nếu là "tổng công nợ của khách", hai đơn đồng thời có thể cùng lọt: cần aggregate `CreditAccount` riêng có `version`, xem [bài 04](04-tactical-building-blocks.md#3-aggregate).

## 4. Application

```ts
// src/ordering/application/ports.ts
import type { Currency, Money } from '../domain/money.js';

export interface CatalogPort {
  priceOf(productId: string, currency: Currency): Promise<Money | null>;
}

export interface CustomerPort {
  creditLimitOf(customerId: string, currency: Currency): Promise<Money>;
}

export interface IdGenerator {
  next(): string;
}

export interface Clock {
  now(): Date;
}
```

```ts
// src/ordering/application/place-order.ts
import { DomainError } from '../../shared/result.js';
import type { Currency } from '../domain/money.js';
import { Order } from '../domain/order.js';
import type { OrderRepository } from '../domain/order.repository.js';
import type { CatalogPort, Clock, CustomerPort, IdGenerator } from './ports.js';

export interface PlaceOrderCommand {
  customerId: string;
  currency: Currency;
  items: { productId: string; quantity: number }[];
}

export interface PlaceOrderDeps {
  orders: OrderRepository;
  catalog: CatalogPort;
  customers: CustomerPort;
  ids: IdGenerator;
  clock: Clock;
}

// Application Service: điều phối. KHÔNG chứa luật nghiệp vụ
export class PlaceOrder {
  readonly #deps: PlaceOrderDeps;

  constructor(deps: PlaceOrderDeps) {
    this.#deps = deps;
  }

  async execute(command: PlaceOrderCommand): Promise<{ orderId: string; total: number }> {
    const { orders, catalog, customers, ids, clock } = this.#deps;
    const order = Order.draft(ids.next(), command.customerId, command.currency);

    for (const item of command.items) {
      const price = await catalog.priceOf(item.productId, command.currency);
      if (!price) throw new DomainError('PRODUCT_NOT_FOUND', `Không có sản phẩm ${item.productId}`);
      order.addLine(item.productId, price, item.quantity);
    }

    const limit = await customers.creditLimitOf(command.customerId, command.currency);
    order.place(limit, clock.now());
    await orders.save(order); // lưu aggregate + outbox trong một transaction
    return { orderId: order.id, total: order.total.amount };
  }
}
```

## 5. Infrastructure

Schema PostgreSQL:

```sql
CREATE TABLE orders (
  id          uuid PRIMARY KEY,
  customer_id text NOT NULL,
  currency    text NOT NULL,
  status      text NOT NULL,
  version     integer NOT NULL
);

CREATE TABLE order_lines (
  order_id   uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  product_id text NOT NULL,
  unit_price bigint NOT NULL CHECK (unit_price >= 0),
  quantity   integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (order_id, product_id)
);

CREATE TABLE outbox (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type         text NOT NULL,
  payload      jsonb NOT NULL,
  published_at timestamptz
);
```

```ts
// src/ordering/infrastructure/pg-order.repository.ts
import type { Pool } from 'pg';
import { DomainError } from '../../shared/result.js';
import { Money } from '../domain/money.js';
import { Order, type OrderState } from '../domain/order.js';
import type { OrderRepository } from '../domain/order.repository.js';

export class PgOrderRepository implements OrderRepository {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  async findById(id: string): Promise<Order | null> {
    // một câu lệnh = một snapshot: header và dòng đơn luôn khớp nhau
    const { rows } = await this.#pool.query(
      `SELECT o.id, o.customer_id, o.currency, o.status, o.version,
              l.product_id, l.unit_price, l.quantity
         FROM orders o LEFT JOIN order_lines l ON l.order_id = o.id
        WHERE o.id = $1`,
      [id],
    );
    const head = rows[0];
    if (!head) return null;
    const state: OrderState = {
      id: head.id,
      customerId: head.customer_id,
      currency: head.currency,
      status: head.status,
      version: head.version,
      lines: rows
        .filter((r) => r.product_id !== null)
        .map((r) => ({
          productId: r.product_id,
          unitPrice: Money.of(Number(r.unit_price), head.currency), // bigint của pg là string
          quantity: r.quantity,
        })),
    };
    return Order.restore(state);
  }

  async save(order: Order): Promise<void> {
    const s = order.snapshot();
    const events = order.pullEvents();
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const result =
        s.version === 0
          ? await client.query(
              `INSERT INTO orders (id, customer_id, currency, status, version)
               VALUES ($1, $2, $3, $4, 1)`,
              [s.id, s.customerId, s.currency, s.status],
            )
          : await client.query(
              `UPDATE orders SET status = $2, version = version + 1
                WHERE id = $1 AND version = $3`,
              [s.id, s.status, s.version],
            );
      if (result.rowCount !== 1) {
        throw new DomainError('CONCURRENT_UPDATE', 'Đơn hàng vừa bị người khác sửa');
      }

      await client.query('DELETE FROM order_lines WHERE order_id = $1', [s.id]);
      for (const line of s.lines) {
        await client.query(
          `INSERT INTO order_lines (order_id, product_id, unit_price, quantity)
           VALUES ($1, $2, $3, $4)`,
          [s.id, line.productId, line.unitPrice.amount, line.quantity],
        );
      }

      // Outbox: event được ghi CÙNG transaction với dữ liệu
      for (const event of events) {
        await client.query('INSERT INTO outbox (type, payload) VALUES ($1, $2)', [
          event.type,
          JSON.stringify(event),
        ]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
```

```ts
// src/ordering/infrastructure/in-memory-order.repository.ts
import { DomainError } from '../../shared/result.js';
import type { OrderEvent } from '../domain/order-events.js';
import { Order, type OrderState } from '../domain/order.js';
import type { OrderRepository } from '../domain/order.repository.js';

// Fake dùng cho test, giữ đúng hành vi optimistic locking của bản thật
export class InMemoryOrderRepository implements OrderRepository {
  readonly rows = new Map<string, OrderState>();
  readonly outbox: OrderEvent[] = [];

  async findById(id: string): Promise<Order | null> {
    const row = this.rows.get(id);
    return row ? Order.restore(row) : null;
  }

  async save(order: Order): Promise<void> {
    const state = order.snapshot();
    const current = this.rows.get(state.id);
    if (current && current.version !== state.version) {
      throw new DomainError('CONCURRENT_UPDATE', 'Đơn hàng vừa bị người khác sửa');
    }
    this.rows.set(state.id, { ...state, version: state.version + 1 });
    this.outbox.push(...order.pullEvents());
  }
}
```

```ts
// src/ordering/infrastructure/static-adapters.ts
import { Money, type Currency } from '../domain/money.js';
import type { CatalogPort, CustomerPort } from '../application/ports.js';

// Bản tạm: sau này thay bằng adapter gọi module Catalog / Customer
export class StaticCatalog implements CatalogPort {
  async priceOf(productId: string, currency: Currency): Promise<Money | null> {
    const prices: Record<string, number> = { book: 150_000, pen: 5_000 };
    const amount = prices[productId];
    return currency === 'VND' && amount !== undefined ? Money.of(amount, currency) : null;
  }
}

export class StaticCustomers implements CustomerPort {
  async creditLimitOf(_customerId: string, currency: Currency): Promise<Money> {
    return Money.of(10_000_000, currency);
  }
}
```

`save` xoá rồi chèn lại toàn bộ dòng đơn: đơn giản, chấp nhận được vì tối đa 50 dòng. Lưu ý `pullEvents()` lấy event ra khỏi aggregate, nên khi `save` thất bại hãy **nạp lại** aggregate rồi làm lại, không gọi `save` lần nữa trên object cũ. Cùng một object cũng không được `save` hai lần vì `version` trong nó không đổi.

## 6. Interface và wiring

NestJS 12 có `StandardSchemaValidationPipe`: truyền schema (zod, valibot, arktype…) vào `@Body({ schema })`. Phải **đăng ký pipe**, chỉ khai báo schema thì không có gì được kiểm tra. Cách dùng `class-validator` + `ValidationPipe` vẫn chạy được.

```ts
// src/ordering/interface/place-order.dto.ts
import { z } from 'zod';

// Kiểm tra HÌNH DẠNG dữ liệu ở biên. Luật nghiệp vụ vẫn nằm trong domain
export const placeOrderSchema = z.object({
  customerId: z.string().min(1),
  currency: z.enum(['VND', 'USD']),
  items: z.array(z.object({ productId: z.string().min(1), quantity: z.number().int().positive() })).min(1),
});

export type PlaceOrderDto = z.infer<typeof placeOrderSchema>;
```

```ts
// src/ordering/interface/orders.controller.ts
import { Body, Controller, Post } from '@nestjs/common';
import { PlaceOrder } from '../application/place-order.js';
import { placeOrderSchema, type PlaceOrderDto } from './place-order.dto.js';

@Controller('orders')
export class OrdersController {
  constructor(private readonly placeOrder: PlaceOrder) {}

  @Post()
  create(@Body({ schema: placeOrderSchema }) body: PlaceOrderDto) {
    return this.placeOrder.execute(body);
  }
}
```

```ts
// src/ordering/interface/domain-error.filter.ts
import { ArgumentsHost, Catch, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { DomainError } from '../../shared/result.js';

const STATUS: Record<string, number> = {
  PRODUCT_NOT_FOUND: 404,
  CONCURRENT_UPDATE: 409,
  ORDER_NOT_DRAFT: 409,
};

// Chỗ DUY NHẤT dịch lỗi domain sang HTTP
@Catch(DomainError)
export class DomainErrorFilter implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    response.status(STATUS[error.code] ?? 422).json({ code: error.code, message: error.message });
  }
}
```

```ts
// src/ordering/ordering.module.ts
import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { Pool } from 'pg';
import { PlaceOrder } from './application/place-order.js';
import { PgOrderRepository } from './infrastructure/pg-order.repository.js';
import { StaticCatalog, StaticCustomers } from './infrastructure/static-adapters.js';
import { OrdersController } from './interface/orders.controller.js';

@Module({
  controllers: [OrdersController],
  providers: [
    { provide: Pool, useFactory: () => new Pool({ connectionString: process.env.DATABASE_URL }) },
    {
      // Composition root: nơi duy nhất biết adapter cụ thể nào được dùng
      provide: PlaceOrder,
      inject: [Pool],
      useFactory: (pool: Pool) =>
        new PlaceOrder({
          orders: new PgOrderRepository(pool),
          catalog: new StaticCatalog(),
          customers: new StaticCustomers(),
          ids: { next: () => randomUUID() },
          clock: { now: () => new Date() },
        }),
    },
  ],
})
export class OrderingModule {}
```

```ts
// src/main.ts
import 'reflect-metadata';
import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DomainErrorFilter } from './ordering/interface/domain-error.filter.js';
import { OrderingModule } from './ordering/ordering.module.js';

@Module({ imports: [OrderingModule] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new StandardSchemaValidationPipe());
app.useGlobalFilters(new DomainErrorFilter());
app.enableShutdownHooks();
await app.listen(process.env.PORT ?? 3000);
```

Vì sao dùng `useFactory` thay cho `@Injectable()` trên `PlaceOrder`:

- Application không phụ thuộc NestJS.
- Interface TypeScript biến mất lúc chạy, không làm injection token được. Nếu muốn để Nest tự inject, khai báo token `Symbol` hoặc dùng abstract class.

```bash
curl -X POST localhost:3000/orders -H 'content-type: application/json' \
  -d '{"customerId":"c-1","currency":"VND","items":[{"productId":"book","quantity":2}]}'
```

## 7. Test

Không cần NestJS, không cần database: chỉ cần adapter giả.

```ts
// test/place-order.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlaceOrder } from '../src/ordering/application/place-order.js';
import { Money } from '../src/ordering/domain/money.js';
import { InMemoryOrderRepository } from '../src/ordering/infrastructure/in-memory-order.repository.js';

function setup(limit = 1_000_000) {
  const orders = new InMemoryOrderRepository();
  let n = 0;
  const useCase = new PlaceOrder({
    orders,
    catalog: { priceOf: async (id) => (id === 'book' ? Money.of(150_000, 'VND') : null) },
    customers: { creditLimitOf: async () => Money.of(limit, 'VND') },
    ids: { next: () => `ord-${++n}` },
    clock: { now: () => new Date('2026-01-01T00:00:00Z') },
  });
  return { orders, useCase };
}

const command = { customerId: 'c-1', currency: 'VND' as const, items: [{ productId: 'book', quantity: 2 }] };

test('đặt hàng: lưu aggregate và ghi OrderPlaced vào outbox', async () => {
  const { orders, useCase } = setup();
  assert.deepEqual(await useCase.execute(command), { orderId: 'ord-1', total: 300_000 });
  assert.equal(orders.rows.get('ord-1')?.status, 'PLACED');
  assert.deepEqual(orders.outbox.map((e) => e.type), ['OrderPlaced']);
});

test('vượt hạn mức: không lưu gì', async () => {
  const { orders, useCase } = setup(100_000);
  await assert.rejects(useCase.execute(command), { code: 'CREDIT_EXCEEDED' });
  assert.equal(orders.rows.size, 0);
  assert.equal(orders.outbox.length, 0);
});

test('đơn đã đặt thì không thêm dòng được', async () => {
  const { orders, useCase } = setup();
  await useCase.execute(command);
  const order = await orders.findById('ord-1');
  assert.throws(() => order!.addLine('pen', Money.of(1000, 'VND'), 1), { code: 'ORDER_NOT_DRAFT' });
});

test('hai bên cùng sửa: bên lưu sau bị từ chối', async () => {
  const { orders, useCase } = setup();
  await useCase.execute(command);
  const a = (await orders.findById('ord-1'))!;
  const b = (await orders.findById('ord-1'))!;
  a.cancel('khách đổi ý', new Date());
  await orders.save(a);
  b.cancel('hết hàng', new Date());
  await assert.rejects(orders.save(b), { code: 'CONCURRENT_UPDATE' });
});
```

```text
✔ đặt hàng: lưu aggregate và ghi OrderPlaced vào outbox
✔ vượt hạn mức: không lưu gì
✔ đơn đã đặt thì không thêm dòng được
✔ hai bên cùng sửa: bên lưu sau bị từ chối
```

Bộ test này **không** chứng minh SQL đúng. `PgOrderRepository` cần integration test với PostgreSQL thật (ví dụ Testcontainers), xem [test theo kiến trúc](../application-architecture/04-nestjs-structure-testing.md#4-test-theo-kiến-trúc).

## 8. Những gì còn thiếu cho production

| Việc | Ghi chú |
|---|---|
| Idempotency cho `POST /orders` | Client gửi `Idempotency-Key`, lưu cùng transaction |
| Xác thực, phân quyền | `customerId` phải lấy từ token, **không** tin từ body |
| Outbox relay | Tiến trình đọc outbox và publish |
| Migration | Quản lý schema bằng công cụ migration |
| Adapter thật cho Catalog/Customer | Gọi public API của module kia |
| Đóng pool khi shutdown | Provider có `onApplicationShutdown` gọi `pool.end()` |

## 9. Câu hỏi phỏng vấn

> [!question]- Vì sao domain không nên import NestJS hay ORM?
> Để luật nghiệp vụ test được nhanh, không bị framework áp ràng buộc, và đổi hạ tầng không sửa luật. Đổi lại phải viết mapper.

> [!question]- Composition root là gì?
> Nơi duy nhất lắp các implementation cụ thể vào port. Trong NestJS là module.

> [!question]- Sao giá được lưu trong OrderLine mà không tra từ Catalog khi hiển thị?
> Đơn là thoả thuận tại một thời điểm. Giá Catalog đổi không được làm đơn cũ đổi theo.

## Tham khảo

- [NestJS: Custom providers](https://docs.nestjs.com/fundamentals/custom-providers)
- [NestJS: Validation](https://docs.nestjs.com/application/validation)
- [NestJS 12: migration guide](https://docs.nestjs.com/migration-guide)
- [Standard Schema](https://standardschema.dev/)
- [node-postgres: Transactions](https://node-postgres.com/features/transactions)

---

Bài trước: [Repository và Application Service](05-repository-application-service.md) · Bài sau: [Anti-pattern](07-anti-patterns.md)
