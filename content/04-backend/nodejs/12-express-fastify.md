---
title: "Express 5 và Fastify 5"
status: done
---

# Express 5 và Fastify 5

> [!summary] Tóm tắt
> - **Middleware** là hàm `(req, res, next)` chạy theo thứ tự đăng ký. Không gọi `next()` và không trả response thì request **treo**.
> - **Express 5** tự chuyển promise bị reject tới error handler, đổi cú pháp path và bỏ nhiều API cũ.
> - Express thực chất là một **mảng layer** duyệt tuần tự, `next()` là lệnh "sang layer khớp kế tiếp".
> - **Fastify 5** có validate và serialize bằng JSON Schema, plugin có **encapsulation**, logger pino sẵn.
> - Kiến trúc nên tách `routes → controller → service → repository`.

Phiên bản áp dụng: Express 5.3.0, Fastify 5.12.10 (tra trên npm ngày 24/12/2026). Các ví dụ cần cài package **chưa được chạy thử** trong repo; riêng `mini-middleware.mjs` chỉ dùng `node:http` và đã chạy.

## Mục lục

- [1. Express tối thiểu](#1-express-tối-thiểu)
- [2. Middleware](#2-middleware)
- [3. Routing và Router](#3-routing-và-router)
- [4. Dữ liệu vào và ra](#4-dữ-liệu-vào-và-ra)
- [5. Xử lý lỗi](#5-xử-lý-lỗi)
- [6. CORS, Helmet, xác thực, upload](#6-cors-helmet-xác-thực-upload)
- [7. Template, static file, form, SSR](#7-template-static-file-form-ssr)
- [8. MVC và database](#8-mvc-và-database)
- [9. Chuyển từ Express 4 lên 5](#9-chuyển-từ-express-4-lên-5)
- [10. Fastify](#10-fastify)
- [11. Chọn framework](#11-chọn-framework)
- [12. Lỗi thường gặp](#12-lỗi-thường-gặp)
- [13. Câu hỏi phỏng vấn](#13-câu-hỏi-phỏng-vấn)

## 1. Express tối thiểu

**Express** là framework web nhỏ gọn trên `node:http`: routing, middleware và tiện ích cho `req` / `res`. Ưu điểm: đơn giản, ít ép buộc, hệ sinh thái middleware rất lớn.

```bash
npm i express
npm i -D @types/express
```

```js
import express from 'express';

const app = express();
app.get('/', (req, res) => res.send('Hello World!'));

app.listen(3000, (error) => {
  if (error) throw error;          // Express 5: lỗi như EADDRINUSE đi vào callback
  console.log('http://localhost:3000');
});
```

`app` thực chất là một function `(req, res)` được đưa cho `http.createServer`, nên mọi điều về timeout, keep-alive và shutdown ở [bài HTTP](11-http-fetch.md) áp dụng nguyên vẹn. `app.listen` trả về chính `http.Server` đó.

## 2. Middleware

Middleware đứng giữa request và response: **kiểm tra**, **cho qua**, **chặn lại**, hoặc **thêm / sửa** thông tin.

```mermaid
flowchart LR
    C["Client"] --> M1["logger"]
    M1 -- "next()" --> M2["auth"]
    M2 -- "next()" --> M3["validate"]
    M3 -- "next()" --> H["route handler"]
    H --> C
    M2 -- "401" --> C
    H -- "lỗi" --> E["error handler"]
    E --> C
```

| Loại | Cách gắn | Ví dụ |
|---|---|---|
| Application-level | `app.use`, `app.METHOD` | log, auth toàn app |
| Router-level | `router.use` | quyền cho `/admin` |
| Error-handling | Đúng **4 tham số** `(err, req, res, next)` | trả lỗi |
| Built-in | `express.json`, `express.urlencoded`, `express.static`, `express.raw`, `express.text` | parse body, file tĩnh |
| Third-party | `cors`, `helmet`, `multer`, `passport` | |

```js
function logRequest(req, res, next) {
  const start = performance.now();
  res.on('finish', () => {
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Math.round(performance.now() - start)}ms`);
  });
  next();                                     // chuyển sang middleware tiếp theo
}

const requireRole = (role) => (req, res, next) =>   // middleware có tham số
  req.user?.role === role ? next() : res.status(403).json({ error: 'Forbidden' });

app.use(logRequest);
app.delete('/users/:id', authenticate, requireRole('admin'), removeUser);
```

Ứng dụng điển hình: authentication, authorization, validation, logging, rate limit, gắn dữ liệu dùng chung cho view (`res.locals`).

**Thứ tự quan trọng**: middleware chỉ tác động lên route đăng ký **sau** nó. Lý do nằm ở cách dispatch: `app.use` và `app.get` chỉ đẩy một **layer** (path + function) vào mảng. Mỗi request đi từ đầu mảng, `next()` tìm layer khớp kế tiếp. Bản rút gọn (bỏ phần khớp path), chỉ dùng `node:http`:

```js
// mini-middleware.mjs
import { createServer } from 'node:http';

function createApp() {
  const stack = [];
  const app = (req, res) => {
    let i = 0;
    const next = (err) => {
      const fn = stack[i++];
      if (!fn) { res.statusCode = err ? 500 : 404; return res.end(); }
      const handlesError = fn.length === 4;            // phân loại theo số parameter
      if (Boolean(err) !== handlesError) return next(err);
      try {
        const out = err ? fn(err, req, res, next) : fn(req, res, next);
        out?.then?.(undefined, next);                  // cách Express 5 bắt promise bị reject
      } catch (e) { next(e); }
    };
    next();
  };
  app.use = (fn) => stack.push(fn);
  return app;
}

const app = createApp();
const trace = [];
app.use(async (req, res, next) => { trace.push('A vào'); next(); trace.push('A ra'); });
app.use(async () => { trace.push('B'); await null; throw new Error('hỏng'); });
app.use((req, res) => { trace.push('không chạy'); });
app.use((err, req, res, next) => { trace.push(`error: ${err.message}`); res.statusCode = 500; res.end(); });

const server = createServer(app).listen(0, async () => {
  const res = await fetch(`http://localhost:${server.address().port}/`);
  console.log(res.status, trace);  // 500 [ 'A vào', 'B', 'A ra', 'error: hỏng' ]
  server.close();
});
```

Trace cho thấy ba điều. `next()` là lời gọi function thường, không phải tín hiệu bất đồng bộ. Code sau `next()` ("A ra") chạy **trước khi** phần async của layer sau xong, vì `next` không trả promise: muốn đo thời gian request thì nghe `res.on('finish')`, đừng viết `await next()` như Koa. Error handler được nhận diện bằng số parameter, nên khai thiếu `next` là nó thành middleware thường và bị bỏ qua khi có lỗi.

Express thật còn khớp path và có `next('route')` (bỏ các handler còn lại của route hiện tại), `next('router')` (thoát khỏi router).

## 3. Routing và Router

Routing ánh xạ **method + path** tới handler. `Router` cho phép tách route theo tài nguyên:

```js
// routes/users.js
import { Router } from 'express';
export const users = Router();

users.get('/', listUsers);          // GET    /api/users
users.post('/', createUser);        // POST   /api/users
users.get('/:id', getUser);         // GET    /api/users/:id
users.put('/:id', replaceUser);     // PUT: thay toàn bộ tài nguyên
users.patch('/:id', updateUser);    // PATCH: sửa một phần
users.delete('/:id', removeUser);
```

```js
app.use('/api/users', users);
```

| Method | Dùng để | Thành công thường trả |
|---|---|---|
| GET | Đọc, không gửi body | 200 |
| POST | Tạo mới hoặc hành động | 201 (tạo mới) |
| PUT | Tạo hoặc **ghi đè** toàn bộ tại URL đó | 200, 201, 204 |
| PATCH | Cập nhật **một phần** | 200, 204 |
| DELETE | Xoá, ID nằm trên URL | 204, 200 |

Status code chia 5 nhóm: 1xx thông tin, 2xx thành công, 3xx chuyển hướng, 4xx lỗi phía client, 5xx lỗi phía server. Chi tiết và thiết kế REST ở [HTTP](../api-design/01-http.md).

## 4. Dữ liệu vào và ra

| Nguồn | Ví dụ | Cần |
|---|---|---|
| `req.params` | `/users/:id` → `req.params.id` | Khai báo tham số trong route |
| `req.query` | `/products?category=a&page=1` → `req.query.page` | Không cần khai báo route |
| `req.body` | Body của POST, PUT, PATCH | Middleware parse |
| `req.headers`, `req.get()` | `Authorization` | |

Mọi giá trị từ `params` và `query` là **string** (hoặc mảng, object): validate và ép kiểu. Query parameter dùng được với mọi method, nhưng thường đi với GET cho tìm kiếm, lọc, sắp xếp, phân trang. Dấu `?` mở đầu, `&` ngăn cách.

```js
app.use(express.json({ limit: '100kb' }));          // Content-Type: application/json
app.use(express.urlencoded({ extended: true }));    // form HTML

app.post('/users', (req, res) => {
  console.log(req.body);                            // undefined nếu không parser nào khớp
  res.status(201).json(req.body);
});
```

`body-parser` là thư viện nằm bên dưới `express.json()` / `express.urlencoded()`, không cần cài riêng. Parser chỉ đọc stream `req` khi `Content-Type` khớp, gom toàn bộ body vào RAM rồi gán `req.body`. Vượt `limit` thì chuyển lỗi 413 cho error handler. Stream chỉ đọc được một lần, nên route cần byte gốc (kiểm chữ ký webhook) phải dùng `express.raw` **trước** `express.json`.

| Response | Tác dụng |
|---|---|
| `res.send(x)` | String, Buffer, object |
| `res.json(x)` | JSON |
| `res.status(201)` / `res.sendStatus(204)` | Đặt status |
| `res.redirect(303, '/list')` | Chuyển hướng |
| `res.render('view', data)` | Template |
| `res.sendFile`, `res.download` | File |

## 5. Xử lý lỗi

```js
class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

app.get('/users/:id', async (req, res) => {
  const user = await userService.findById(req.params.id);  // reject → tự tới error handler
  if (!user) throw new AppError(404, 'Không tìm thấy user');
  res.json(user);
});

// 404: không route nào khớp
app.use((req, res) => res.status(404).json({ error: 'Not found' }));

// Error handler: đặt CUỐI, đủ 4 tham số
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status ?? 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Internal Server Error' : err.message });
});
```

Express 5 chỉ thấy lỗi đi qua hai đường: `throw` đồng bộ, hoặc **promise mà handler trả về** bị reject. Lỗi trong callback (`setTimeout`, event) nằm ngoài cả hai: phải gọi `next(err)`, nếu không nó thành `uncaughtException`. Promise không được `await` hay `return` cũng lọt ra ngoài, thành `unhandledRejection`. Ở Express 4, hàm `async` cần tự bọc `try/catch`.

Phải kiểm tra `res.headersSent` vì response đã đi một phần thì không đổi status được nữa; giao cho `next(err)` để handler mặc định của Express đóng connection, client biết dữ liệu bị cắt.

## 6. CORS, Helmet, xác thực, upload

**CORS** là cơ chế của **trình duyệt**: server khai báo origin nào được đọc response. Nó không thay cho xác thực (curl, server khác không bị CORS chặn).

```js
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';

app.use(helmet());                                        // header bảo mật
app.use(cors({
  origin: ['https://app.example.com'],                    // không dùng '*' khi có credentials
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  credentials: true,
}));

const upload = multer({ dest: 'uploads/', limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
app.post('/avatar', upload.single('file'), (req, res) => res.json({ name: req.file.originalname }));
```

Với request "không đơn giản" (ví dụ `Content-Type: application/json` hoặc header `Authorization`), trình duyệt gửi `OPTIONS` **preflight** trước. Preflight không mang credential, nên middleware `cors` phải đứng trước authentication, nếu không nó bị 401.

- **Upload file** đi bằng `multipart/form-data`. Lưu file ở object storage, database chỉ giữ đường dẫn (MongoDB có GridFS nếu buộc phải lưu trong DB).
- **Passport** là middleware xác thực với nhiều "strategy" (local, OAuth, JWT). Xem [Authentication](../auth/01-authentication.md).
- Rate limit: `express-rate-limit`, hoặc đặt ở gateway. Store mặc định nằm trong RAM của từng process, chạy nhiều replica thì cần store chung.
- Đứng sau reverse proxy thì khai `app.set('trust proxy', 1)` đúng số hop, nếu không `req.ip` là IP của proxy. Đặt `true` bừa thì client giả được IP qua `X-Forwarded-For`.

## 7. Template, static file, form, SSR

```js
import { engine } from 'express-handlebars';

app.engine('hbs', engine({ extname: '.hbs' }));
app.set('view engine', 'hbs');
app.set('views', './src/views');
app.use(express.static('public'));               // /css/app.css → public/css/app.css

app.get('/courses/:slug', async (req, res) => {
  const course = await Course.findOne({ slug: req.params.slug }).lean();
  res.render('course', { course });
});
```

Viết **SASS** thì biên dịch ra CSS trong `public/` (`sass --watch src/scss:public/css`).

Form HTML chỉ gửi được `GET` và `POST`:

- `action` chỉ định URL nhận. Muốn `PUT` / `DELETE` thì dùng `method-override` hoặc gọi bằng `fetch`.
- Reload trang kết quả của một `POST` sẽ **gửi lại** POST. Dùng mẫu **Post/Redirect/Get**: xử lý xong trả `res.redirect(303, ...)`.
- Form dùng cookie phải chống CSRF (`SameSite`, CSRF token).

```js
import methodOverride from 'method-override';
app.use(methodOverride('_method'));   // <form method="POST" action="/courses/1?_method=DELETE">
```

| | SSR (Server Side Rendering) | CSR (Client Side Rendering) |
|---|---|---|
| HTML tạo ở | Server | Browser |
| SEO, hiển thị đầu tiên | Tốt | Kém hơn |
| Tải server | Cao hơn | Thấp hơn |
| Tương tác sau tải | Cần JS / hydrate | Mượt |

Nhiều hệ thống lai: trang công khai SSR, phần quản trị CSR. Framework như Next.js làm sẵn việc này.

## 8. MVC và database

**MVC** tách ứng dụng thành **Model** (dữ liệu, quy tắc), **View** (hiển thị), **Controller** (nhận input, điều phối). View không nói chuyện trực tiếp với Model.

```mermaid
sequenceDiagram
    participant B as Browser
    participant R as Router
    participant C as Controller
    participant M as Model
    participant V as View
    B->>R: request
    R->>C: handler khớp
    C->>M: lấy hoặc ghi dữ liệu
    M-->>C: dữ liệu
    C->>V: dữ liệu để render
    V-->>B: HTML hoặc JSON
```

API JSON thì "view" chính là serializer, và nên thêm tầng **service** để controller mỏng. Xem [tổng quan backend](../general/01-backend-overview.md).

Express không kèm ORM. Lựa chọn phổ biến: **Mongoose** (MongoDB), **Prisma**, **Drizzle**, **TypeORM**, **Sequelize**, **Knex** (query builder). SQL hợp dữ liệu quan hệ chặt, NoSQL hợp schema linh hoạt.

Ghi chú thực hành với Mongoose 9:

```js
await mongoose.connect(process.env.MONGODB_URL);          // chỉ còn API promise, callback đã bị bỏ
const courses = await Course.find().lean();               // object thường, khỏi gọi toObject() từng cái
```

**Soft delete** (xoá mềm): không xoá thật mà đánh dấu `deletedAt`, mọi query phải lọc bỏ bản đã xoá. Nhờ vậy **restore** được, còn **force delete** mới xoá thật. Plugin `mongoose-delete` làm sẵn (kèm đếm số bản đã xoá). Thao tác hàng loạt (chọn tất cả) nên gửi danh sách ID và kiểm tra quyền trên từng bản ghi.

## 9. Chuyển từ Express 4 lên 5

Yêu cầu Node 18+. Có codemod: `npx codemod@latest @expressjs/v5-migration-recipe`.

| Express 4 | Express 5 |
|---|---|
| `'/*'` | `'/*splat'`, khớp cả `/` thì `'/{*splat}'` (giá trị là **mảng**) |
| `'/:file.:ext?'` | `'/:file{.:ext}'` |
| Regex trong chuỗi path | Mảng path |
| `req.body` mặc định `{}` | `undefined` |
| `req.query` parser `extended`, ghi được | `simple`, **chỉ đọc** |
| `express.urlencoded` `extended: true` | `false` |
| `app.del` | `app.delete` |
| `res.send(body, status)`, `res.send(200)` | `res.status(s).send(b)`, `res.sendStatus(200)` |
| `res.redirect('back')` | `res.redirect(req.get('Referrer') \|\| '/')` |
| `req.param()` | `req.params` / `req.body` / `req.query` |
| Lỗi async phải tự bắt | Tự chuyển tới error handler |

## 10. Fastify

```bash
npm i fastify
```

```ts
import Fastify from 'fastify';

const app = Fastify({ logger: true });

app.post<{ Body: { name: string } }>('/users', {
  schema: {
    body: {
      type: 'object',
      required: ['name'],
      additionalProperties: false,
      properties: { name: { type: 'string', minLength: 1 } },
    },
    response: {
      201: { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' } } },
    },
  },
}, async (request, reply) => {
  reply.code(201);
  return { id: 1, name: request.body.name, password: 'x' }; // password bị loại vì không có trong schema
});

await app.listen({ port: 3000, host: '0.0.0.0' });
```

Điểm khác biệt:

- **Schema**: request sai tự trả 400; schema response vừa serialize vừa lọc field. Trong Fastify 5 phải khai báo schema đầy đủ (có `type`, `properties`).
- **Plugin và encapsulation**: hook, decorator đăng ký trong một plugin chỉ có hiệu lực trong phạm vi đó và con của nó. Muốn chia sẻ ra ngoài thì bọc bằng `fastify-plugin`.
- **Hooks**: `onRequest → preParsing → preValidation → preHandler → handler → preSerialization → onSend → onResponse`.
- **Test** không cần mở cổng: `await app.inject({ method: 'GET', url: '/' })`.

Schema được biên dịch thành function lúc khởi động: request validate bằng Ajv, response serialize bằng `fast-json-stringify` (biết trước hình dạng nên không phải dò từng property, và chỉ ghi field có khai báo). Mặc định của Ajv trong Fastify hay gây bất ngờ:

| Option mặc định | Hành vi |
|---|---|
| `coerceTypes: 'array'` | `{ "name": 123 }` được đổi thành `"123"` thay vì trả 400; query `?page=2` thành số nếu schema là `integer` |
| `removeAdditional: true` | Với `additionalProperties: false`, field thừa bị **xoá** chứ request không bị từ chối |
| `useDefaults: true` | Điền giá trị `default` |

Cần từ chối chặt thì chỉnh `ajv.customOptions`.

**Encapsulation**: `register` tạo một instance con inherit từ instance cha. Decorator, hook, error handler thêm vào con không nhìn thấy từ cha hay từ plugin anh em. Nhờ vậy hook auth của `/admin` không áp nhầm lên route public. Plugin được nạp theo thứ tự đăng ký khi `await`, `ready()` hoặc `listen()`, không chạy ngay tại dòng `register`.

```ts
app.register(async function adminRoutes(admin) {
  admin.addHook('onRequest', async (request) => { await verifyAdmin(request); }); // chỉ cho /admin/*
  admin.get('/stats', async () => getStats());
}, { prefix: '/admin' });

app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
  request.log.error(error);
  const status = error.statusCode ?? 500;
  reply.code(status).send({ error: status >= 500 ? 'Internal Server Error' : error.message });
});
```

Mặc định đáng nhớ: `bodyLimit` 1 MiB, `keepAliveTimeout` 72 s, `requestTimeout` 0 (không giới hạn, nên đặt nếu không có proxy phía trước).

Shutdown: `await app.close()` chạy `preClose`, đóng connection rảnh (`forceCloseConnections: 'idle'`), trả 503 cho request mới tới trên connection cũ (`return503OnClosing`), chờ request dở rồi chạy `onClose` (chỗ đóng DB). Socket đã upgrade (WebSocket) không được theo dõi, hãy đóng trong `preClose`. Express không có tầng này, phải tự làm như [bài shutdown](15-error-handling-shutdown.md#5-graceful-shutdown).

## 11. Chọn framework

| | Express 5 | Fastify 5 | NestJS | Hono |
|---|---|---|---|---|
| Kiểu | Tối giản | Tối giản, hướng schema | Đầy đủ, DI, module | Tối giản, chuẩn web |
| Validate | Tự thêm | Có sẵn | Pipe | Middleware |
| TypeScript | Qua `@types` | Tốt | Gốc | Gốc |
| Chạy trên | Node | Node | Node (nền Express hoặc Fastify) | Node, edge, Deno, Bun |
| Hợp | Dự án nhỏ, code sẵn có | API cần hiệu năng và schema | Đội lớn, nghiệp vụ phức tạp | Edge, serverless |

Xem [NestJS](../nestjs/01-introduction.md). Testing: `node:test` hoặc Vitest, Jest, Mocha + Chai, kèm **Supertest** cho HTTP, xem [Testing](18-testing.md).

## 12. Lỗi thường gặp

| ❌ | ✅ |
|---|---|
| Quên `next()` và không trả response | Mỗi nhánh phải làm một trong hai |
| `res.json()` xong chạy tiếp rồi gửi lần nữa | `return res.json(...)` |
| Error handler 3 tham số | Phải đủ 4 |
| `express.json()` đăng ký sau route | Đăng ký trước |
| `await next()` như Koa | `next` không trả promise của layer sau; nghe `res.on('finish')` |
| `Model.create(req.body)` (mass assignment) | Chỉ lấy field cho phép, validate bằng schema |
| Logic nghiệp vụ trong controller | Đưa vào service |

## 13. Câu hỏi phỏng vấn

> [!question]- Middleware là gì, có những loại nào?
> Hàm chạy trong vòng đời request. Application, router, error-handling, built-in, third-party.

> [!question]- `req.params`, `req.query`, `req.body` khác gì?
> Phần động của path, chuỗi sau `?`, và nội dung request đã parse.

> [!question]- Express 5 xử lý lỗi async thế nào?
> Promise reject từ handler hoặc middleware được chuyển tới `next(err)`.

> [!question]- Vì sao Fastify thường nhanh hơn Express?
> Router dạng radix tree (tra theo path thay vì duyệt tuần tự các layer) và serialize theo schema đã biên dịch. Lợi thế rõ ở route nhẹ, mờ đi khi nút thắt là database.

## Tham khảo

- [Express: API 5.x](https://expressjs.com/en/5x/api.html)
- [Express: Migrating to 5](https://expressjs.com/en/guide/migrating-5.html)
- [Fastify: Reference](https://fastify.dev/docs/latest/Reference/)
- [Fastify: LTS](https://fastify.dev/docs/latest/Reference/LTS/)

---

- Trước đó: [HTTP và fetch](11-http-fetch.md)
- Tiếp theo: [child_process](13-child-process.md)
