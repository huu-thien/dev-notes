---
title: "Change streams, Search và Vector Search"
status: done
---

# Change streams, Search và Vector Search

> [!summary] Tóm tắt 30 giây
> - **Change stream**: đăng ký nhận thay đổi theo thời gian thực, dựa trên oplog, có **resume token**.
> - **`$search`**: full-text kiểu Lucene. **`$vectorSearch`**: tìm theo embedding.
> - Search chạy ở tiến trình **`mongot`**: có trên Atlas và, theo công bố GA 06/2026, cả bản self-managed (kể cả Community).

## Mục lục

- [1. Change streams](#1-change-streams)
- [2. MongoDB Search (`$search`)](#2-mongodb-search-search)
- [3. Vector Search](#3-vector-search)
- [4. Hybrid search](#4-hybrid-search)
- [5. Sự kiện trông thế nào](#5-sự-kiện-trông-thế-nào)
- [6. Consumer chịu lỗi](#6-consumer-chịu-lỗi)
- [7. Vector search và RAG](#7-vector-search-và-rag)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)
- [10. Tham khảo](#10-tham-khảo)

## 1. Change streams

Cần replica set hoặc sharded cluster. Không hỗ trợ time series collection.

```js
const stream = client.db('shop').collection('orders').watch(
  [{ $match: { operationType: { $in: ['insert', 'update'] } } }],
  { fullDocument: 'updateLookup', resumeAfter: await loadToken() },
);

for await (const change of stream) {
  await handle(change);                 // idempotent
  await saveToken(change._id);          // lưu SAU khi xử lý xong
}
```

```mermaid
flowchart LR
    W["Ghi"] --> O["oplog"] --> CS["change stream"] --> C["consumer"] --> X["cache, search, queue"]
```

| Tuỳ chọn | Ý nghĩa |
|---|---|
| `resumeAfter` | tiếp tục sau một sự kiện (không dùng được sau `invalidate`) |
| `startAfter` | bắt đầu lại kể cả sau `invalidate` (drop, rename) |
| `startAtOperationTime` | từ một thời điểm |
| `fullDocument: 'updateLookup'` | đọc document hiện tại (có thể mới hơn sự kiện, hoặc đã bị xoá) |
| `fullDocumentBeforeChange` | ảnh trước khi sửa, cần bật pre/post image |

```js
db.runCommand({ collMod: "orders", changeStreamPreAndPostImages: { enabled: true } })
```

- Chỉ phát sự kiện đã được **majority** commit.
- Token cũ hơn cửa sổ oplog thì **không resume được**: phải đồng bộ lại toàn bộ.
- Giữ nguyên pipeline khi resume. Không xoá `_id` trong pipeline.
- Sự kiện lớn hơn 16 MiB gây lỗi: xem stage `$changeStreamSplitLargeEvent`.
- Từ 9.0, stream có read preference `primary`/`secondary` trả lỗi resumable `InterruptedDueToReplStateChange` khi node đổi vai trò, driver tự resume.
- Đảm bảo at-least-once phía consumer. Nhiều instance cùng watch sẽ nhận trùng: cần phân chia hoặc chỉ một consumer.

Dùng cho: invalidate cache, đồng bộ search, outbox, realtime UI, audit.

## 2. MongoDB Search (`$search`)

```js
db.movies.createSearchIndex("default", { mappings: { dynamic: true } })

db.movies.aggregate([
  { $search: { index: "default", text: { query: "space adventure", path: ["title", "plot"], fuzzy: { maxEdits: 1 } } } },
  { $limit: 10 },
  { $project: { title: 1, score: { $meta: "searchScore" } } }
])
```

`$search` phải là stage đầu. Hỗ trợ analyzer theo ngôn ngữ, autocomplete, facet (`$searchMeta`), highlight. Index được cập nhật **bất đồng bộ** nên kết quả trễ nhẹ. Khác `$text` cũ (text index), vốn hạn chế hơn nhiều.

## 3. Vector Search

```js
db.movies.createSearchIndex("vector_index", "vectorSearch", {
  fields: [
    { type: "vector", path: "embedding", numDimensions: 1024, similarity: "cosine", quantization: "scalar" },
    { type: "filter", path: "year" }
  ]
})

db.movies.aggregate([
  { $vectorSearch: {
      index: "vector_index",
      path: "embedding",
      queryVector: queryEmbedding,       // sinh bằng cùng model với dữ liệu
      numCandidates: 200,
      limit: 10,
      filter: { year: { $gte: 2000 } }
  } },
  { $project: { title: 1, score: { $meta: "vectorSearchScore" } } }
])
```

| Tham số | Ghi chú |
|---|---|
| `numDimensions` | tối đa 8192, đúng bằng model |
| `similarity` | `cosine`, `dotProduct`, `euclidean` |
| `quantization` | `none` (mặc định), `scalar`, `binary`: tiết kiệm RAM, giảm chính xác |
| `numCandidates` | lớn hơn thì recall tốt hơn, chậm hơn, phải ≥ `limit` |
| `exact: true` | ENN: so với tất cả, chính xác nhưng chậm |
| `filter` | pre-filter, field phải khai báo `type: "filter"` |

ANN dùng HNSW. Có thể tạo embedding tự động (`autoEmbed`), trạng thái GA/preview tuỳ môi trường: kiểm tra docs trước khi dùng.

## 4. Hybrid search

`$rankFusion` (từ 8.0) gộp nhiều pipeline bằng reciprocal rank fusion. `$scoreFusion` (từ 8.3) gộp theo điểm đã chuẩn hoá.

```js
db.movies.aggregate([
  { $rankFusion: {
      input: { pipelines: {
        vector: [ { $vectorSearch: { index: "vector_index", path: "embedding", queryVector: q, numCandidates: 100, limit: 20 } } ],
        text:   [ { $search: { index: "default", text: { query: "space", path: "plot" } } }, { $limit: 20 } ]
      } },
      combination: { weights: { vector: 0.6, text: 0.4 } }
  } },
  { $limit: 10 }
])
```

## 5. Sự kiện trông thế nào

Minh hoạ một sự kiện `update`:

```js
{
  _id: { _data: "8266..." },                 // resume token
  operationType: "update",
  clusterTime: Timestamp(1797912000, 1),
  ns: { db: "shop", coll: "orders" },
  documentKey: { _id: ObjectId("66a1f0c2a1b2c3d4e5f60718") },
  updateDescription: { updatedFields: { status: "paid" }, removedFields: [], truncatedArrays: [] }
}
```

`operationType` gồm `insert`, `update`, `replace`, `delete`, `drop`, `rename`, `dropDatabase`, `invalidate`. Có thể watch ở mức collection, database (`db.watch()`) hoặc cả cluster (`client.watch()`).

## 6. Consumer chịu lỗi

```js
async function run() {
  for (;;) {
    const token = await tokens.findOne({ _id: 'orders-sync' });
    const stream = orders.watch([], token ? { resumeAfter: token.value } : {});
    try {
      for await (const ev of stream) {
        await apply(ev);
        await tokens.updateOne({ _id: 'orders-sync' }, { $set: { value: ev._id } }, { upsert: true });
      }
    } catch (err) {
      console.error(err);
      if (err.codeName === 'ChangeStreamHistoryLost') { await fullResync(); await tokens.deleteOne({ _id: 'orders-sync' }); }
      await new Promise(r => setTimeout(r, 1000));
    } finally {
      await stream.close();
    }
  }
}
```

`fullResync` phải ghi lại thời điểm bắt đầu (`startAtOperationTime`) để không lọt thay đổi xảy ra trong lúc sao chép.

## 7. Vector search và RAG

```mermaid
flowchart LR
    D["Tài liệu"] --> C["chia chunk"] --> E["embedding"] --> M[("collection + vector index")]
    Q["Câu hỏi"] --> E2["embedding cùng model"] --> S["$vectorSearch + filter quyền"]
    M --> S --> L["LLM trả lời từ context"]
```

- Lưu kèm `text`, `sourceId`, `tenantId`, tên model embedding.
- Phân quyền đặt trong `filter` của `$vectorSearch`, không lọc sau.
- Đo recall bằng cách so ANN với `exact: true` trên một tập câu hỏi mẫu rồi chỉnh `numCandidates`.

## 8. Lỗi thường gặp

- ❌ Lưu resume token trước khi xử lý: mất sự kiện khi crash.
- ❌ Oplog quá nhỏ so với thời gian downtime của consumer.
- ❌ Đổi embedding model mà không tạo lại toàn bộ vector và index.
- ❌ Lọc bằng `$match` sau `$vectorSearch` rồi nhận quá ít kết quả → ✅ dùng `filter`.

## 9. Câu hỏi phỏng vấn

> [!question]- Đồng bộ MongoDB sang cache/search đảm bảo không mất?
> Change stream + lưu resume token sau xử lý + consumer idempotent + phương án resync khi token hết hạn.

> [!question]- ANN khác ENN?
> ANN duyệt đồ thị HNSW, nhanh và gần đúng. ENN so mọi vector, chính xác và tốn.

## 10. Tham khảo

- [Change streams](https://www.mongodb.com/docs/manual/changeStreams/)
- [MongoDB Search](https://www.mongodb.com/docs/search/)
- [Vector Search stage](https://www.mongodb.com/docs/vector-search/query/aggregation-stages/vector-search-stage/)
- [Hybrid search](https://www.mongodb.com/docs/vector-search/hybrid-search/hybrid-search-overview/)

---

← Bài trước: [Replica set và sharding](07-replica-set-sharding.md) · Bài tiếp: [Bảo mật và vận hành](09-security-operations.md) →
