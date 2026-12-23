---
title: "ksqlDB"
status: done
---

# ksqlDB

> [!summary] Tóm tắt 30 giây
> - ksqlDB là **server chạy SQL trên nền Kafka Streams**, triển khai thành cluster riêng, không nằm trong broker.
> - **Persistent query** (`CREATE ... AS SELECT`) chạy liên tục và ghi ra topic thật.
> - **Push query** (`EMIT CHANGES`) đẩy kết quả khi có thay đổi. **Pull query** đọc giá trị hiện tại rồi kết thúc.
> - SQL giảm công viết, **không giảm công vận hành**: vẫn là state store, changelog, rebalance.

## Mục lục

- [1. ksqlDB là gì và đang ở đâu](#1-ksqldb-là-gì-và-đang-ở-đâu)
- [2. Stream và table](#2-stream-và-table)
- [3. Ba loại query](#3-ba-loại-query)
- [4. Ví dụ hoàn chỉnh](#4-ví-dụ-hoàn-chỉnh)
- [5. Triển khai và vận hành](#5-triển-khai-và-vận-hành)
- [6. Chọn công cụ](#6-chọn-công-cụ)
- [7. Lỗi thường gặp](#7-lỗi-thường-gặp)
- [8. Câu hỏi phỏng vấn](#8-câu-hỏi-phỏng-vấn)

## 1. ksqlDB là gì và đang ở đâu

Mỗi persistent query được dịch thành một topology [Kafka Streams](03-kafka-streams.md) chạy trên ksqlDB server.

```mermaid
flowchart LR
    CLI["CLI hoặc REST"] --> S["ksqlDB cluster"]
    T1["orders"] --> S
    S --> D1["big_orders (topic mới)"]
    S --> D2["revenue_by_customer (topic mới)"]
    S <--> ST["state store và changelog"]
```

ksqlDB do Confluent phát triển (Confluent Community License), không thuộc Apache Kafka. Nó **vẫn nằm trong Confluent Platform 8.4**. Với dự án SQL streaming mới, hãy so sánh cả Apache Flink SQL, hướng Confluent đang đầu tư nhiều tính năng mới.

## 2. Stream và table

| | STREAM | TABLE |
|---|---|---|
| Record | Sự kiện bất biến | Cập nhật giá trị theo `PRIMARY KEY` |
| Cùng key hai lần | Hai sự kiện | Giá trị sau thay giá trị trước |
| Value `null` | Record không có value | Xoá key (tombstone) |
| Ví dụ | `order_placed` | `customer_status` |

Join stream với stream bắt buộc có `WITHIN` (window thời gian). Join stream với table tra giá trị hiện tại của table. Hai phía cần **co-partitioning**, giống Streams.

## 3. Ba loại query

| Loại | Cú pháp | Vòng đời | Dùng để |
|---|---|---|---|
| Persistent | `CREATE STREAM/TABLE ... AS SELECT` | Chạy tới khi `TERMINATE` hoặc drop | Pipeline |
| Push | `SELECT ... EMIT CHANGES` | Tới khi client ngắt | Theo dõi, debug |
| Pull | `SELECT ... WHERE key = ...` | Trả một lần | Ứng dụng tra cứu |

Pull query nhanh nhất khi tra theo key trên table được vật chất hoá. Quét cả bảng phải bật `ksql.query.pull.table.scan.enabled`. Pull query không hỗ trợ `JOIN`, `GROUP BY`, `PARTITION BY`, `WINDOW`.

## 4. Ví dụ hoàn chỉnh

Cú pháp theo tài liệu hiện hành, **chưa chạy** (không có ksqlDB server).

```sql
CREATE STREAM orders (
  order_id VARCHAR KEY,
  customer_id VARCHAR,
  amount BIGINT
) WITH (KAFKA_TOPIC = 'orders', VALUE_FORMAT = 'JSON', PARTITIONS = 6);

CREATE STREAM big_orders AS
  SELECT * FROM orders WHERE amount > 1000000
  EMIT CHANGES;

CREATE TABLE revenue_by_customer AS
  SELECT customer_id, SUM(amount) AS total, COUNT(*) AS order_count
  FROM orders
  WINDOW TUMBLING (SIZE 1 HOUR, GRACE PERIOD 10 MINUTES)
  GROUP BY customer_id
  EMIT CHANGES;

SELECT * FROM revenue_by_customer WHERE customer_id = 'c-42';   -- pull
SELECT * FROM big_orders EMIT CHANGES;                          -- push
SHOW QUERIES;
```

`GROUP BY customer_id` khi key đang là `order_id` sẽ tạo repartition topic. `EMIT CHANGES` phát kết quả trung gian nhiều lần cho cùng window; `EMIT FINAL` chỉ phát khi window đóng.

Ứng dụng Node.js đọc kết quả bằng cách đơn giản nhất: consume topic output như mọi topic khác, hoặc gọi REST API của ksqlDB cho pull query.

## 5. Triển khai và vận hành

- Các server cùng `ksql.service.id` chia nhau công việc. Tách cluster theo nhóm nghiệp vụ để một query nặng không ảnh hưởng tất cả.
- **Interactive mode** cho phép gõ DDL trực tiếp. **Headless mode** chạy một file `.sql` cố định, REST không nhận thay đổi: hợp với production.
- Quản lý query bằng file trong git, có owner, có review.
- Exactly-once bật bằng `processing.guarantee=exactly_once_v2`, cùng giới hạn như Streams.
- Bật xác thực và phân quyền. Giữ bản vá mới: ví dụ CP 8.3.2 vá lỗi thiếu kiểm tra quyền theo user cho pull query qua `/query-stream`.
- Theo dõi: trạng thái query (`SHOW QUERIES`, `DESCRIBE ... EXTENDED`), consumer lag của query, processing log (record lỗi deserialize bị bỏ qua và chỉ thấy ở đó), dung lượng đĩa.
- Sửa query có state không phải lúc nào cũng làm tại chỗ được. Cách an toàn là tạo query phiên bản mới, chạy song song, chuyển consumer rồi bỏ query cũ.

## 6. Chọn công cụ

| Tiêu chí | ksqlDB | Kafka Streams | Flink SQL |
|---|---|---|---|
| Viết bằng | SQL | Java, Scala | SQL (và DataStream API) |
| Chạy ở | Cluster ksqlDB | Trong ứng dụng | Cluster Flink |
| Nguồn/đích ngoài Kafka | Qua Connect | Qua Connect | Nhiều connector sẵn |
| Test tự động | Hạn chế hơn | Tốt (`TopologyTestDriver`) | Được |
| Hợp với | Filter, aggregate, join đơn giản | Logic phức tạp, nhúng vào service | Phân tích lớn, nhiều nguồn |

Dấu hiệu nên rời ksqlDB: chuỗi nhiều query trung gian, cần xử lý lỗi theo nghiệp vụ, cần gọi hệ thống ngoài, cần unit test chặt.

## 7. Lỗi thường gặp

❌ Coi stream như bảng SQL rồi `JOIN` mong lấy giá trị mới nhất.
✅ Dữ liệu trạng thái khai báo là TABLE.

❌ Quên rằng derived topic là topic thật.
✅ Đặt tên, retention, owner như mọi topic. `DROP STREAM` mặc định không xoá topic, phải thêm `DELETE TOPIC`.

❌ Để query thử nghiệm chạy mãi trên cluster production.
✅ Rà `SHOW QUERIES` định kỳ, `TERMINATE` query không owner.

❌ Nghĩ viết bằng SQL thì không cần capacity planning.
✅ Tính state, changelog, repartition như Streams.

❌ Dùng ksqlDB làm database chính cho API.
✅ Pull query hợp cho tra cứu theo key. Truy vấn linh hoạt thì sink ra database qua Connect.

## 8. Câu hỏi phỏng vấn

> [!question]- ksqlDB có phải engine khác Kafka Streams?
> Không. Nó sinh topology Streams từ SQL, nên có cùng mô hình task, state, changelog. Khác ở cách khai báo và việc phải vận hành thêm cluster server.

> [!question]- Pull query khác push query thế nào?
> Pull đọc trạng thái hiện tại rồi kết thúc, như request/response. Push giữ kết nối và đẩy mỗi thay đổi.

> [!question]- Khi nào không dùng ksqlDB?
> Logic nhiều bước, cần kiểm soát lỗi và test chi tiết, cần gọi hệ thống ngoài, hoặc đội không muốn vận hành thêm cluster.

## Tham khảo

- [ksqlDB cho Confluent Platform](https://docs.confluent.io/platform/current/ksqldb/index.html)
- [Pull query](https://docs.confluent.io/platform/current/ksqldb/developer-guide/ksqldb-reference/select-pull-query.html)
- [Confluent Platform release notes](https://docs.confluent.io/platform/current/release-notes/index.html)

---

← [Kafka Streams](03-kafka-streams.md) · [Debezium và CDC](05-debezium-cdc.md) →
