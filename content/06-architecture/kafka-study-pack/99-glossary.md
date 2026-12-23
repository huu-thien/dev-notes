---
title: "Glossary Kafka"
status: done
---

# Glossary Kafka

> [!summary] Tóm tắt 30 giây
> Giữ nguyên thuật ngữ tiếng Anh, giải thích bằng tiếng Việt. Dòng **Quy tắc** nói cách dùng từ đúng trong bộ tài liệu.

## Mục lục

- [Kiến trúc và lưu trữ](#kiến-trúc-và-lưu-trữ)
- [Replication](#replication)
- [Producer](#producer)
- [Consumer](#consumer)
- [Delivery và transaction](#delivery-và-transaction)
- [Thiết kế](#thiết-kế)
- [Ecosystem](#ecosystem)
- [Vận hành và bảo mật](#vận-hành-và-bảo-mật)

## Kiến trúc và lưu trữ

| Thuật ngữ | Nghĩa |
|---|---|
| **broker** | Tiến trình Kafka server lưu partition và phục vụ đọc ghi |
| **cluster** | Nhóm broker và controller làm việc chung |
| **controller** | Node quản lý metadata cluster, chạy trong quorum |
| **KRaft** | Cơ chế đồng thuận dựa trên Raft của Kafka, thay ZooKeeper (bị xoá từ 4.0) |
| **node.id** | Định danh của node. `broker.id` deprecated từ 4.4 |
| **topic** | Tên logic của một luồng record |
| **partition** | Append-only log, đơn vị song song và ordering. **Quy tắc**: nói "ordering" phải kèm "trong một partition" |
| **record, message, event** | Một mục trong log: key, value, timestamp, headers. "Event" nhấn vào ý nghĩa sự kiện đã xảy ra |
| **offset** | Số thứ tự của record trong partition, không đổi. Có thể có khoảng trống (compaction, transaction marker) |
| **segment** | File vật lý chứa một đoạn log. Retention và compaction làm việc trên segment đã đóng |
| **sparse index** | Index offset và timestamp chỉ lưu một số mốc, tìm nhị phân rồi quét đoạn ngắn |
| **page cache** | Cache file của hệ điều hành mà Kafka dựa vào |
| **zero-copy** | Gửi dữ liệu từ page cache ra socket không qua user space |
| **retention** | Xoá dữ liệu theo tuổi hoặc dung lượng |
| **log compaction** | Giữ ít nhất bản mới nhất của mỗi key |
| **tombstone** | Record value `null`, đánh dấu xoá key |
| **tiered storage** | Chuyển segment cũ sang object storage. Không hỗ trợ topic compacted |

## Replication

| Thuật ngữ | Nghĩa |
|---|---|
| **replica** | Một bản của partition. **Quy tắc**: "replica" là tập hợp, "leader" và "follower" là vai trò |
| **leader** | Replica nhận ghi |
| **follower** | Replica chép từ leader, có thể phục vụ đọc nếu cấu hình rack-aware |
| **ISR** | Replica đang theo kịp leader trong `replica.lag.time.max.ms` |
| **ELR** | Eligible Leader Replicas: replica ngoài ISR nhưng vẫn an toàn để làm leader (KIP-966, từ 4.0) |
| **min.insync.replicas** | Số replica tối thiểu trong ISR để ghi `acks=all` thành công. **Quy tắc**: luôn nói kèm `acks=all` |
| **unclean leader election** | Bầu replica có thể thiếu dữ liệu: đổi độ bền lấy sẵn sàng |
| **under-replicated partition (URP)** | Partition có replica ngoài ISR |
| **log end offset (LEO)** | Offset kế tiếp sẽ ghi của một replica |
| **high watermark** | Ranh giới dữ liệu đã nhân bản đủ, consumer chỉ đọc tới đây |

## Producer

| Thuật ngữ | Nghĩa |
|---|---|
| **partitioner** | Logic chọn partition. Có key thì hash key |
| **sticky partitioning** | Không key: dồn record vào một partition cho đủ batch rồi đổi |
| **batch, linger** | Gom record trước khi gửi |
| **in-flight requests** | Request đã gửi chưa có response |
| **producer ID (PID), sequence number** | Cho phép broker nhận ra batch gửi lại trong một phiên producer |
| **idempotent producer** | Retry không tạo bản trùng trong log. **Quy tắc**: không gọi là "exactly-once" |

## Consumer

| Thuật ngữ | Nghĩa |
|---|---|
| **consumer group** | Consumer chia nhau partition, mỗi partition một consumer |
| **share group** | Nhiều consumer cùng lấy record từ một partition, ack từng record (KIP-932, production-ready 4.2) |
| **group coordinator** | Broker quản lý thành viên và offset của group |
| **position** | Offset sẽ fetch tiếp theo |
| **committed offset** | Offset của record **kế tiếp** cần xử lý, do group lưu. **Quy tắc**: luôn gắn với một group |
| **lag** | Khoảng cách giữa cuối log (phần đọc được) và committed offset |
| **rebalance** | Chia lại partition |
| **eager, cooperative rebalance** | Thu hồi tất cả rồi chia lại, so với chỉ chuyển phần thay đổi |
| **KIP-848 consumer protocol** | Giao thức group mới do broker tính assignment (`group.protocol=consumer`) |
| **static membership** | `group.instance.id` giữ danh tính qua restart ngắn |
| **member churn** | Member vào ra liên tục |
| **rebalance storm** | Chuỗi rebalance tự nuôi nhau |
| **isolation.level** | `read_committed` hoặc `read_uncommitted` (mặc định) |
| **backpressure** | Cơ chế kìm tốc độ nhận khi phía sau không kịp, ví dụ `pause()` |

## Delivery và transaction

| Thuật ngữ | Nghĩa |
|---|---|
| **at-most-once, at-least-once** | Có thể mất nhưng không trùng, so với không mất nhưng có thể trùng |
| **exactly-once semantics (EOS)** | Hiệu ứng đúng một lần trong phạm vi Kafka. **Quy tắc**: luôn nói rõ phạm vi |
| **transaction** | Ghi atomic nhiều partition cùng offset |
| **transaction marker** | Bản ghi COMMIT hoặc ABORT trong partition |
| **idempotency key** | Định danh do ứng dụng quản lý để không lặp side effect |
| **poison message** | Record lỗi dù retry bao nhiêu lần |
| **DLQ** | Nơi cô lập record không xử lý được. **Quy tắc**: phải có alert và cách replay |
| **retry topic** | Topic riêng để thử lại có trễ mà không chặn partition gốc |
| **actual loss, perceived loss** | Record không có trong log, so với có nhưng bị bỏ qua |

## Thiết kế

| Thuật ngữ | Nghĩa |
|---|---|
| **hot partition** | Partition nhận tải vượt trội |
| **hot key** | Một giá trị key chiếm phần lớn traffic. Tăng partition không chữa được |
| **composite key** | Ghép nhiều phần để rải tải, đổi lại thứ tự hẹp hơn |
| **throughput, latency** | Lượng xử lý trên đơn vị thời gian, thời gian cho một record |
| **integration event, command** | Sự thật đã xảy ra, so với yêu cầu làm gì đó |
| **event-carried state transfer** | Event mang đủ dữ liệu, consumer không gọi ngược |
| **dual write** | Ghi hai hệ thống không có transaction chung |
| **outbox** | Ghi event vào bảng cùng transaction rồi chuyển lên Kafka |
| **claim check** | Message mang tham chiếu tới payload lưu ngoài |
| **eventual consistency** | Các service tạm thời thấy trạng thái khác nhau |
| **choreography, orchestration** | Tự phản ứng theo event, so với một bộ điều phối trung tâm |

## Ecosystem

| Thuật ngữ | Nghĩa |
|---|---|
| **connector, task, worker** | Cấu hình, đơn vị chạy, tiến trình chứa task của Kafka Connect |
| **source, sink** | Connector đưa vào, đưa ra khỏi Kafka |
| **SMT** | Biến đổi từng record trong Connect |
| **converter** | Chuyển giữa dữ liệu Connect và bytes |
| **standalone, distributed** | Hai chế độ chạy Connect |
| **subject** | Phạm vi version và compatibility trong Schema Registry |
| **schema evolution** | Đổi schema theo thời gian |
| **backward, forward, full** | Reader mới đọc data cũ, reader cũ đọc data mới, cả hai |
| **topology** | Đồ thị xử lý của Kafka Streams |
| **KStream, KTable** | Chuỗi sự kiện, trạng thái mới nhất theo key |
| **state store, changelog** | State cục bộ và topic sao lưu nó |
| **CDC** | Bắt thay đổi database từ transaction log |
| **snapshot, streaming** | Đọc dữ liệu hiện có, rồi đọc tiếp log |
| **replication slot** | Vị trí PostgreSQL giữ cho consumer của WAL |

## Vận hành và bảo mật

| Thuật ngữ | Nghĩa |
|---|---|
| **rolling restart, rolling upgrade** | Làm từng node một |
| **canary** | Áp dụng cho một phần nhỏ trước |
| **version skew** | Client và broker chênh phiên bản |
| **metadata.version** | Mức tính năng của cluster KRaft, nâng bằng `kafka-features` |
| **MirrorMaker 2** | Chép dữ liệu giữa các cluster, chạy trên Connect |
| **TLS, mTLS** | Mã hoá đường truyền, kèm xác thực hai chiều bằng certificate |
| **SASL** | Khung xác thực (SCRAM, OAUTHBEARER, GSSAPI, PLAIN). **Quy tắc**: không tự mã hoá, cần TLS |
| **principal** | Danh tính đã xác thực |
| **ACL** | Quy tắc quyền theo principal, resource, operation |

---

← [Câu hỏi phỏng vấn](08-learning-aids/04-interview-style-questions.md) · [Mục lục bộ tài liệu](README.md) →
