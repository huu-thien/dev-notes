---
title: "Upgrades và compatibility"
status: done
---

# Upgrades và compatibility

> [!summary] Tóm tắt 30 giây
> - Kafka 4.x chỉ chạy **KRaft**. Lên 4.4 cần đang ở KRaft với version và `metadata.version` ≥ **3.3**, còn
>   ZooKeeper phải migrate qua **3.9** trước.
> - Rolling upgrade từng broker, sau đó mới **finalize** bằng `kafka-features.sh upgrade --release-version 4.4`.
> - Finalize 4.4 là điểm khó quay lại: metadata đã đổi thì không downgrade được.
> - Client cần ≥ 2.1. Java: broker/Connect/tools Java 17+, client và Streams Java 11+.

## Mục lục

- [Ba trục tương thích](#ba-trục-tương-thích)
- [Đường nâng cấp lên 4.4](#đường-nâng-cấp-lên-44)
- [Quy trình rolling upgrade](#quy-trình-rolling-upgrade)
- [metadata.version và rollback](#metadataversion-và-rollback)
- [Những thay đổi cần soát](#những-thay-đổi-cần-soát)
- [Nâng cấp client](#nâng-cấp-client)
- [Bảng loại thay đổi](#bảng-loại-thay-đổi)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Ba tình huống](#ba-tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Ba trục tương thích

| Trục | Đảm bảo | Kiểm tra bằng |
|---|---|---|
| Broker ↔ broker, controller | Chạy lẫn version trong lúc rolling | Upgrade notes, `metadata.version` |
| Client ↔ broker | Hiểu nhau ở wire protocol | Compatibility matrix |
| Producer ↔ consumer (schema) | Đọc đúng **nội dung** | [Schema Registry](../04-ecosystem/02-schema-registry.md) |

Upgrade broker thành công không nói gì về schema, và ngược lại.

## Đường nâng cấp lên 4.4

```mermaid
flowchart LR
    Z["Cluster ZooKeeper"] -->|"migrate trên 3.9"| K39["KRaft 3.9"]
    OLD["KRaft cũ hơn 3.3"] --> K39
    K39 --> K44["4.4"]
    K3X["KRaft 3.3 tới 4.3"] --> K44
```

Bản mới nhất tại thời điểm viết là **4.4.0** (2026-10), còn được hỗ trợ: 4.3.x và 4.2.x.

## Quy trình rolling upgrade

**Chuẩn bị**

1. Đọc *Upgrading* và *Notable changes* của **mọi** bản giữa bản hiện tại và đích.
2. Kiểm kê client: ngôn ngữ, thư viện, version. Metric broker `client-software-name/version` giúp tìm service bị
   quên.
3. Chạy thử trên staging với dữ liệu và tải giống thật.
4. Cluster phải khoẻ: under-replicated = 0, offline = 0, không có reassignment đang chạy, disk còn chỗ.

```bash
kafka-features.sh --bootstrap-server localhost:9092 describe
kafka-topics.sh --bootstrap-server localhost:9092 --describe --under-replicated-partitions
kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --list
```

Ví dụ `describe` trên cluster 3.8:

```text
Feature: metadata.version  SupportedMinVersion: 3.0-IV1  SupportedMaxVersion: 3.8-IV0  FinalizedVersionLevel: 3.8-IV0
```

**Thực hiện**

5. Upgrade **từng node một**: dừng, cập nhật binary/image, khởi động. Thứ tự thường dùng: controller trước (node
   không active trước), rồi broker.
6. Sau mỗi node, chờ nó vào lại ISR (under-replicated = 0) và quorum đủ follower rồi mới sang node kế.
7. Broker đầu tiên là **canary**: quan sát latency, error rate đủ lâu.

**Finalize**

8. Chạy vài ngày ở trạng thái binary mới, `metadata.version` cũ.
9. Khi đã yên tâm:

```bash
kafka-features.sh --bootstrap-server localhost:9092 upgrade --release-version 4.4
```

Điều kiện an toàn để rolling không gián đoạn ghi: `RF=3`, `min.insync.replicas=2`, controlled shutdown bật.
Topic RF=1 sẽ **mất hẳn** trong lúc broker chứa nó restart.

## metadata.version và rollback

Thời ZooKeeper người ta giữ `inter.broker.protocol.version` rồi nâng sau. Với KRaft, vai trò đó thuộc về
**`metadata.version`** (và các feature flag khác như `group.version`, `share.version`,
`eligible.leader.replicas.version`).

| Giai đoạn | Rollback |
|---|---|
| Đang rolling, chưa finalize | Được: hạ binary từng node |
| Đã finalize, giữa hai version **không** đổi metadata | Được hạ bằng `kafka-features.sh downgrade` |
| Đã finalize 4.4 (có đổi metadata) | **Không** downgrade được |

Kết luận: xác định "điểm không quay lại" trước khi bắt đầu, và chỉ finalize khi đã ổn định. Đừng để trạng thái
chưa finalize quá lâu: tính năng mới chưa dùng được và lần upgrade sau sẽ phức tạp hơn.

## Những thay đổi cần soát

**Lên 4.0** (nếu đang ở 3.x):

- ZooKeeper bị xoá. MirrorMaker 1 bị xoá. Logging chuyển sang log4j2.
- `message.format.version` và `log.message.format.version` bị xoá, API protocol rất cũ bị gỡ (client < 2.1).
- `linger.ms` mặc định đổi từ 0 sang **5**.
- KIP-848 (consumer rebalance protocol mới) GA phía server, nhưng client mặc định vẫn `group.protocol=classic`.
- File cấu hình KRaft không còn nằm riêng ở `config/kraft/`.

**Lên 4.1 – 4.4**:

- ELR bật mặc định cho cluster mới (4.1). `min.insync.replicas` phải đặt mức cluster/topic khi ELR bật.
- 4.2: share groups và Streams rebalance protocol production-ready. CLI đổi tên cờ: `--command-config`,
  `--command-property`, `--formatter-property`, `--reader-property` (cờ cũ deprecated, sẽ bỏ ở 5.0).
- 4.3: `kafka-streams-scala` deprecated.
- 4.4: `broker.id` deprecated, dùng **`node.id`**. `kafka-broker-api-versions.sh` deprecated, dùng
  `kafka-cluster.sh api-versions`. ACL host hỗ trợ CIDR (cần `metadata.version` đã lên 4.4).

Cập nhật luôn script, runbook, dashboard đang dùng tên cũ.

## Nâng cấp client

- Thường **broker trước, client sau**. Kafka hỗ trợ tương thích hai chiều trong phạm vi compatibility matrix,
  nhưng tính năng mới chỉ có khi **cả hai** hỗ trợ.
- So default giữa hai version thư viện (ví dụ `linger.ms`, assignor, idempotence).
- Chuyển `group.protocol=classic` → `consumer`: rolling từng instance được (group tự convert), nếu assignor cũ
  không nhúng metadata riêng. Khi đó `session.timeout.ms`, `heartbeat.interval.ms`,
  `partition.assignment.strategy` phía client **không dùng được**, chuyển sang cấu hình broker. Kế hoạch: 5.0 sẽ
  lấy `consumer` làm mặc định.
- Đổi assignor classic sang cooperative cần rolling **hai lượt** (thêm cooperative vào danh sách, rồi bỏ eager).
  Xem [rebalancing](../02-core-internals/04-rebalancing.md).

**Node.js:** NestJS Kafka transport dùng **KafkaJS**, mà KafkaJS phát hành gần nhất từ đầu 2023 (2.2.4) và không
hỗ trợ KIP-848. Cho dự án mới, cân nhắc `@confluentinc/kafka-javascript` (librdkafka, có API tương thích KafkaJS),
nhưng khác biệt cần rà khi migrate:

| Điểm | KafkaJS | confluent-kafka-javascript (chế độ `kafkaJS`) |
|---|---|---|
| Cấu hình consumer | `consumer({ groupId })`, `autoCommit` ở `run()` | `consumer({ kafkaJS: { groupId, autoCommit } })` |
| `fromBeginning` | Ở `subscribe()` | Ở cấu hình consumer |
| Assignor mặc định | Round robin | Round robin, không hỗ trợ custom assignor |
| Heartbeat thủ công | Cần khi xử lý lâu | Không cần |

## Bảng loại thay đổi

| Thay đổi | Rủi ro chính | Verify |
|---|---|---|
| Rolling restart cùng version | Leader failover, ISR co | Under-replicated = 0 giữa các node |
| Patch/minor broker | Đổi default, đổi hành vi | Release notes, canary |
| Major broker | API bị xoá, metadata đổi | Client matrix, điểm không quay lại |
| Thư viện client | Default đổi, rebalance khác | Staging với tải thật |
| Trộn version trong một group | Assignor/protocol không khớp | Theo dõi rebalance |
| Đổi security | Client cũ bị từ chối | Listener song song, chuyển dần |

## Lỗi thường gặp

- ❌ Restart nhiều broker cùng lúc. ✅ Từng node, có điểm kiểm tra.
- ❌ Finalize ngay sau broker cuối. ✅ Chờ quan sát.
- ❌ Upgrade broker, client, schema trong một đợt. ✅ Tách ra để biết lỗi do đâu.
- ❌ Tin "Kafka luôn tương thích ngược". ✅ 4.0 đã gỡ API cũ.
- ❌ Không biết có những client nào. ✅ Kiểm kê trước.

## Ba tình huống

1. **Cluster 6 broker 3.9 → 4.4:** canary 1 broker, theo dõi, rolling phần còn lại, chạy 1 tuần, rồi finalize.
2. **Group trộn hai thư viện client** trong vài tuần: xác nhận cả hai dùng được chung assignor trước rollout, đặt
   hạn dọn.
3. **Vá bảo mật khẩn giờ cao điểm:** bản patch cùng minor, kiểm tra ISR khoẻ, nghỉ lâu hơn giữa các node, sẵn
   sàng dừng.

## Câu hỏi phỏng vấn

> [!question]- Upgrade cluster production không downtime thế nào?
> Tiền điều kiện RF=3, min ISR=2, cluster khoẻ. Rolling từng node, chờ ISR, canary. Tách bước finalize, có kế
> hoạch rollback và biết điểm không quay lại.

> [!question]- Vì sao phải finalize riêng?
> Để binary mới chạy thử trong khi metadata vẫn ở format cũ, còn hạ binary được.

> [!question]- Cluster còn ZooKeeper thì lên 4.x thế nào?
> Không nhảy thẳng. Lên 3.9, migrate sang KRaft, rồi mới lên 4.x.

## Tham khảo

- [Kafka — Upgrading](https://kafka.apache.org/44/getting-started/upgrade/)
- [Kafka — Compatibility](https://kafka.apache.org/44/getting-started/compatibility/)
- [Kafka — Consumer rebalance protocol](https://kafka.apache.org/44/operations/consumer-rebalance-protocol/)
- [confluent-kafka-javascript — Migration](https://github.com/confluentinc/confluent-kafka-javascript/blob/master/MIGRATION.md)

---

[← Security](06-security-authentication-authorization-encryption.md) ·
[High consumer lag →](../06-troubleshooting/01-high-consumer-lag.md)
