---
title: "Scaling"
status: done
---

# Scaling: broker, partition, consumer

> [!summary] Tóm tắt 30 giây
> - **Thêm broker** tăng hạ tầng, nhưng broker mới **rỗng** cho tới khi bạn reassign partition.
> - **Thêm consumer** chỉ có tác dụng khi số instance < số partition (với consumer group).
> - **Thêm partition** tăng trần song song, nhưng đổi ánh xạ key → partition và **không giảm lại được**.
> - Hot partition thì cả ba chiều đều không chữa được.

## Mục lục

- [Ba chiều scale](#ba-chiều-scale)
- [Scale consumer](#scale-consumer)
- [Scale partition](#scale-partition)
- [Scale broker và reassignment](#scale-broker-và-reassignment)
- [Gỡ broker](#gỡ-broker)
- [Controller quorum](#controller-quorum)
- [Autoscaling consumer](#autoscaling-consumer)
- [Triệu chứng nên scale gì](#triệu-chứng-nên-scale-gì)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Ba chiều scale

```mermaid
flowchart TB
    P["Triệu chứng"] --> Q1{"Disk, network hoặc CPU broker bão hoà?"}
    Q1 -->|Có| Q4{"Toàn cluster hay vài broker?"}
    Q4 -->|Vài broker| R["Reassign partition hoặc leader"]
    Q4 -->|Toàn cluster| B["Thêm broker rồi reassign"]
    Q1 -->|Không| S{"Lag lệch về vài partition?"}
    S -->|Có| H["Hot partition: xem lại key"]
    S -->|Không| Q2{"Số consumer < số partition?"}
    Q2 -->|Có| C["Thêm consumer"]
    Q2 -->|Không| Q3{"Tăng tốc xử lý mỗi record được không?"}
    Q3 -->|Được| O["Tối ưu xử lý: batch, concurrency"]
    Q3 -->|Không| PT["Tăng partition, chấp nhận đổi ánh xạ key"]
```

| | Giải quyết | Hoàn tác | Chi phí chính |
|---|---|---|---|
| Consumer | Thiếu công suất xử lý | Dễ | Rebalance |
| Partition | Trần song song thấp | **Không** | Đổi ánh xạ key, rebalance, thêm overhead |
| Broker | Thiếu disk, network, CPU | Được, tốn công | Copy dữ liệu khi reassign |

## Scale consumer

Trong một consumer group, mỗi partition được gán cho **đúng một** member tại một thời điểm. Có 8 partition mà
chạy 12 instance thì 4 instance idle (chỉ còn tác dụng làm dự phòng).

```bash
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group billing --members --verbose
```

Trước khi thêm instance, thử các cách rẻ hơn: ghi DB theo batch, xử lý song song giữa các partition
(`partitionsConsumedConcurrently` ở KafkaJS và confluent-kafka-javascript), bỏ lời gọi mạng thừa.

> [!note] Share groups phá trần này, với đánh đổi khác
> Share group (KIP-932, production-ready từ **4.2**) cho nhiều consumer hơn số partition cùng nhận record, ack
> từng record. Đổi lại **không còn thứ tự theo partition**. Hợp cho job queue, không hợp cho luồng cần ordering.
> Chưa chạy thử ở bài này.

## Scale partition

```bash
kafka-topics.sh --bootstrap-server localhost:9092 --alter --topic orders --partitions 8
```

Giảm partition bị từ chối (đã chạy thử trên 3.8):

```text
The topic ops-orders currently has 8 partition(s); 4 would not be an increase.
```

Hệ quả khi tăng:

1. **Đổi ánh xạ key.** Partitioner mặc định là `hash(key) % số_partition`, nên cùng key có thể sang partition
   khác. Record cũ và mới của một key nằm ở hai nơi, có thể bị xử lý song song → mất thứ tự. Kafka Streams state
   và các topic cần co-partition cũng bị ảnh hưởng.
2. **Dữ liệu cũ không di chuyển.** Partition mới bắt đầu rỗng.
3. **Consumer group rebalance.** Consumer phát hiện partition mới sau tối đa `metadata.max.age.ms` (5 phút).
   Với `auto.offset.reset=latest`, record ghi vào partition mới **trước khi được phát hiện** có thể bị bỏ qua.
4. **Producer khác ngôn ngữ có hash khác nhau.** librdkafka mặc định dùng CRC32 (`consistent_random`), Java dùng
   murmur2. Phải cấu hình thống nhất nếu cần cùng key về cùng partition.

Khi bắt buộc giữ thứ tự: tạm dừng producer → chờ consumer xả hết lag → tăng partition → mở lại producer. Hoặc tạo
topic mới với partition đủ lớn và migrate.

## Scale broker và reassignment

Broker mới chỉ nhận partition của topic **tạo sau đó**. Dữ liệu cũ phải di chuyển bằng reassignment:

```bash
cat > topics.json <<'EOF'
{"version":1,"topics":[{"topic":"orders"}]}
EOF

# 1. Sinh kế hoạch. Lưu lại "Current partition replica assignment" để rollback
kafka-reassign-partitions.sh --bootstrap-server localhost:9092 \
  --topics-to-move-json-file topics.json --broker-list "1,2,3,4" --generate

# 2. Chạy, có throttle (byte/s)
kafka-reassign-partitions.sh --bootstrap-server localhost:9092 \
  --reassignment-json-file plan.json --execute --throttle 50000000

# 3. Gọi lặp lại tới khi xong. Lệnh này cũng GỠ throttle
kafka-reassign-partitions.sh --bootstrap-server localhost:9092 \
  --reassignment-json-file plan.json --verify
```

Điều phải nhớ (chính công cụ cũng cảnh báo: *You must run --verify periodically ... to ensure the throttle is
removed*):

- **Quên `--verify` thì throttle còn nguyên**, sau này replica có thể không theo kịp và rơi khỏi ISR.
- Throttle phải **lớn hơn tốc độ ghi vào** partition đang chuyển, nếu không reassignment không bao giờ xong. Tăng
  throttle giữa chừng bằng `--execute --additional --throttle <mức mới>`.
- Chia nhỏ kế hoạch theo từng đợt, chạy ngoài giờ cao điểm, kiểm tra disk broker đích đủ chỗ (trong lúc copy có
  tạm thời nhiều bản hơn).
- `--list` xem reassignment đang chạy, `--cancel` để huỷ.
- Đổi replication factor cũng làm bằng file JSON này (thêm broker vào mảng `replicas`).
- Nhiều team dùng Cruise Control để sinh kế hoạch cân bằng theo tải thật.

**Leader** cũng phải cân: sau restart, broker quay lại chỉ là follower. `auto.leader.rebalance.enable=true` (mặc
định) định kỳ trả leader về *preferred replica*. Chạy tay:

```bash
kafka-leader-election.sh --bootstrap-server localhost:9092 --election-type preferred --all-topic-partitions
```

## Gỡ broker

1. Cordon broker để không nhận replica mới (**từ 4.3**, KIP-1066, chưa chạy):

   ```bash
   kafka-configs.sh --bootstrap-server localhost:9092 --alter \
     --add-config cordoned.log.dirs="*" --entity-type brokers --entity-name 4
   ```

2. Reassign mọi partition trên broker đó sang broker khác. `--generate` chỉ sinh được theo danh sách topic, nên
   phải liệt kê đủ topic (kể cả `__consumer_offsets`).
3. Tắt broker, rồi xoá đăng ký: `kafka-cluster.sh unregister --bootstrap-server localhost:9092 --id 4`.

## Controller quorum

Thêm broker không đụng tới quorum. Kiểm tra quorum:

```bash
kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --status
kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --replication
```

Quorum động cho phép `add-controller` / `remove-controller` (từ 3.9). Thêm controller không tăng throughput, chỉ
tăng khả năng chịu lỗi.

## Autoscaling consumer

Autoscale theo lag (ví dụ KEDA scaler cho Kafka) hữu ích nhưng dễ phản tác dụng:

- Trần `maxReplicas` = số partition.
- Mỗi lần thêm/bớt member là một lần rebalance. Cần cooldown và cửa sổ đánh giá đủ dài.
- Dùng cooperative assignor hoặc KIP-848 để rebalance không dừng cả group — xem
  [rebalance storms](../06-troubleshooting/05-rebalance-storms.md).
- Nếu nút thắt là downstream (DB), thêm consumer chỉ dồn thêm tải vào chỗ đang nghẽn.

## Triệu chứng nên scale gì

| Triệu chứng | Nghi ngờ đầu tiên | Hành động |
|---|---|---|
| Lag tăng đều, còn partition chưa đủ consumer | Thiếu công suất xử lý | Thêm consumer |
| Lag tăng đều, đã đủ 1 consumer/partition | Chạm trần | Tối ưu xử lý, rồi mới tăng partition |
| Một partition lag riêng | Hot key | Sửa key, không scale |
| Disk/network toàn cluster gần ngưỡng | Hạ tầng | Thêm broker + reassign |
| Một broker nóng | Phân bổ replica/leader lệch | Reassign, preferred election |
| Latency tệ dù còn dư công suất | Batching, GC, disk, downstream | Chẩn đoán trước, xem [bài 04](04-backpressure-lag-and-throughput.md) |

## Lỗi thường gặp

- ❌ Lag tăng là thêm consumer. ✅ Xem lag theo partition và tỷ lệ instance/partition trước.
- ❌ Thêm broker rồi chờ cluster tự cân. ✅ Reassign.
- ❌ Reassign không throttle giữa giờ cao điểm. ✅ Throttle, chia đợt, `--verify`.
- ❌ Tăng partition "cho chắc" trên topic có key. ✅ Đánh giá tác động ordering, báo trước cho mọi team tiêu thụ.
- ❌ Tạo 200 partition khi chỉ cần 12. ✅ Chừa dư vừa phải. Quá nhiều làm tăng overhead và thời gian phục hồi.

> [!example] Under-partitioned
> `payments` có 3 partition nhưng cần ít nhất 8 worker song song. Thêm consumer chỉ cho tối đa 3 instance làm
> việc. Đây là lý do chính đáng để tăng partition, theo quy trình giữ thứ tự ở trên.

## Câu hỏi phỏng vấn

> [!question]- Thêm broker mới mà tải không giảm, vì sao?
> Kafka không tự di chuyển partition cũ. Phải reassignment (có throttle), và cân lại leader.

> [!question]- Tăng partition có an toàn không?
> Không phải lúc nào cũng. Ánh xạ key đổi, mất thứ tự giữa record cũ và mới, rebalance mọi group, và không giảm
> lại được. Topic không có key thì ít rủi ro hơn nhiều.

> [!question]- Có hot partition, tăng từ 6 lên 24 partition có giúp không?
> Không. Một giá trị key vẫn rơi vào đúng một partition. Phải đổi cách chọn key.

## Tham khảo

- [Kafka — Basic operations](https://kafka.apache.org/44/operations/basic-kafka-operations/)
- [Kafka — KRaft](https://kafka.apache.org/44/operations/kraft/)
- [Partition strategy](../03-design-and-architecture/02-partition-strategy.md)

---

[← Capacity planning](01-capacity-planning.md) · [Monitoring và alerting →](03-monitoring-and-alerting.md)
