import type { RoadmapItem } from '../types';

export const ROADMAP: RoadmapItem[] = [
  { id: 'foundations', title: 'Nền tảng: topic, partition, broker, KRaft', summary: 'Kiến trúc Kafka 4.x, offset, replication cơ bản và các lệnh CLI.', domains: [1, 2], ready: true },
  { id: 'storage', title: 'Lưu trữ và độ bền', summary: 'Log segment, retention, compaction, tiered storage, ISR, leader election, acks và min.insync.replicas.', domains: [1, 3], ready: true },
  { id: 'producer', title: 'Producer', summary: 'Partitioner, batching, compression, retry, idempotence, timeout và xử lý lỗi.', domains: [2], ready: true },
  { id: 'consumer', title: 'Consumer, consumer group và share group', summary: 'Poll loop, rebalance, KIP-848, offset commit, lag và share group.', domains: [2, 3], ready: true },
  { id: 'delivery', title: 'Đảm bảo giao nhận', summary: 'At-least-once, exactly-once, transaction, idempotent consumer, DLQ và thứ tự.', domains: [1, 2], ready: true },
  { id: 'schema', title: 'Serialization và Schema Registry', summary: 'Avro, Protobuf, JSON Schema, compatibility mode và subject naming.', domains: [1, 2], ready: true },
  { id: 'connect', title: 'Kafka Connect', summary: 'Worker, task, converter, SMT, REST API, offset và error handling.', domains: [1, 2, 3], ready: true },
  { id: 'streams', title: 'Kafka Streams và ksqlDB', summary: 'KStream, KTable, window, join, state store, xử lý stateful và ksqlDB.', domains: [1, 2], ready: true },
  { id: 'operations', title: 'Bảo mật, giám sát, tuning và triển khai', summary: 'TLS, SASL, ACL, quota, metric, chọn số partition, nâng cấp và test ứng dụng.', domains: [3], ready: true },
];
