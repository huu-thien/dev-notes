---
title: "Security: authentication, authorization, encryption"
status: done
---

# Security: authentication, authorization, encryption

> [!summary] Tóm tắt 30 giây
> - Ba câu hỏi khác nhau: **bạn là ai** (authn: mTLS hoặc SASL), **được làm gì** (authz: ACL), **ai đọc lén được**
>   (encryption: TLS).
> - Mặc định Kafka **không bật gì cả**: listener `PLAINTEXT`, không authorizer.
> - Mỗi service một principal, ACL theo least privilege, dùng pattern `Prefixed` theo naming convention.
> - SASL nào cũng nên chạy trên TLS (`SASL_SSL`).

## Mục lục

- [Ba lớp](#ba-lớp)
- [Listener và security protocol](#listener-và-security-protocol)
- [TLS và mTLS](#tls-và-mtls)
- [SASL](#sasl)
- [ACL](#acl)
- [Client NestJS](#client-nestjs)
- [Những thứ ACL không che](#những-thứ-acl-không-che)
- [Bật security trên cluster đang chạy](#bật-security-trên-cluster-đang-chạy)
- [Debug](#debug)
- [Lỗi thường gặp](#lỗi-thường-gặp)
- [Ba tình huống](#ba-tình-huống)
- [Câu hỏi phỏng vấn](#câu-hỏi-phỏng-vấn)

## Ba lớp

```mermaid
flowchart LR
    C["Client kết nối"] --> T["TLS handshake: mã hoá kênh"]
    T --> A["Authentication: SASL hoặc client certificate"]
    A --> Z["Mỗi request: authorizer kiểm tra ACL"]
    Z --> R["Broker xử lý"]
```

Ba lớp độc lập. TLS một chiều chỉ xác minh **broker** và mã hoá, broker vẫn không biết client là ai.

## Listener và security protocol

| `security.protocol` | Mã hoá | Xác thực client |
|---|---|---|
| `PLAINTEXT` | ❌ | ❌ |
| `SSL` | ✅ TLS | Chỉ khi bật mTLS |
| `SASL_PLAINTEXT` | ❌ | ✅ SASL |
| `SASL_SSL` | ✅ | ✅ |

Phải bảo vệ **cả ba đường**: client–broker, broker–broker, và broker–controller (KRaft controller listener). Che
client mà để controller `PLAINTEXT` là để hở quyền quản trị.

## TLS và mTLS

```properties
listeners=SSL://0.0.0.0:9093
ssl.keystore.location=/etc/kafka/certs/broker.keystore.p12
ssl.keystore.password=<lấy từ secret manager>
ssl.truststore.location=/etc/kafka/certs/truststore.p12
ssl.truststore.password=<lấy từ secret manager>
# mTLS: bắt buộc client có certificate
ssl.client.auth=required
# Đổi DN dài thành tên gọn: CN=order-service,OU=... -> User:order-service
ssl.principal.mapping.rules=RULE:^CN=([^,]+).*$/$1/,DEFAULT
```

- Client kiểm tra hostname trong certificate theo mặc định (`ssl.endpoint.identification.algorithm=https`). Đừng
  tắt để "cho chạy được": đó là mở cửa cho man-in-the-middle.
- TLS tốn CPU và làm mất zero-copy, đo trước và sau.
- Certificate **có hạn**. Alert trước hạn, tự động xoay vòng. Hết hạn đồng loạt là một kiểu outage rất phổ biến.

## SASL

| Mechanism | Cách xác thực | Dùng khi | Lưu ý |
|---|---|---|---|
| `PLAIN` | Username/password gửi nguyên | Có backend quản lý credential riêng | **Bắt buộc** TLS |
| `SCRAM-SHA-256/512` | Challenge-response, không gửi password | Lựa chọn đơn giản và tốt | Vẫn cần TLS. Credential lưu trong metadata log |
| `GSSAPI` | Kerberos | Tổ chức đã có Kerberos/AD | Vận hành phức tạp |
| `OAUTHBEARER` | JWT/OIDC | Đã có identity provider | Token ngắn hạn |

Tạo user SCRAM (đã chạy thử trên 3.8; password chỉ là ví dụ):

```bash
kafka-configs.sh --bootstrap-server localhost:9092 --alter --entity-type users --entity-name order-service \
  --add-config 'SCRAM-SHA-512=[iterations=8192,password=<mật-khẩu>]'
kafka-configs.sh --bootstrap-server localhost:9092 --describe --entity-type users --entity-name order-service
# SCRAM credential configs for user-principal 'order-service' are SCRAM-SHA-512=iterations=8192
```

User cho chính broker phải tạo **trước khi** broker chạy, bằng `kafka-storage.sh format ... --add-scram`. Lệnh có
password sẽ nằm trong shell history: dùng file cấu hình hoặc công cụ quản lý secret.

> [!note] OAUTHBEARER ở 4.x
> Từ 4.0 phải liệt kê URL được phép trong system property `org.apache.kafka.sasl.oauthbearer.allowed.urls`. Ở
> 4.4, khi broker dùng JWKS endpoint phải đặt `sasl.oauthbearer.expected.audience` và `expected.issuer`, nếu không
> broker không khởi động.

## ACL

Bật authorizer (KRaft):

```properties
authorizer.class.name=org.apache.kafka.metadata.authorizer.StandardAuthorizer
super.users=User:admin;User:broker
allow.everyone.if.no.acl.found=false
```

Chưa cấu hình authorizer thì lệnh ACL báo lỗi:

```text
SecurityDisabledException: No Authorizer is configured on the broker
```

Một ACL gồm: principal, Allow/Deny, operation, resource (pattern), host. **Deny thắng Allow.**

| Resource | Operation thường dùng |
|---|---|
| Topic | `Read`, `Write`, `Create`, `Delete`, `Describe`, `AlterConfigs` |
| Group | `Read`, `Describe`, `Delete` |
| TransactionalId | `Write`, `Describe` |
| Cluster | `Create`, `Alter`, `ClusterAction`, `IdempotentWrite` |

```bash
A="--bootstrap-server kafka:9093 --command-config admin.properties"

# Producer: chỉ ghi các topic bắt đầu bằng "orders."
kafka-acls.sh $A --add --allow-principal User:order-service \
  --producer --topic orders. --resource-pattern-type prefixed

# Consumer: đọc topic + dùng đúng group của mình
kafka-acls.sh $A --add --allow-principal User:billing-service \
  --consumer --topic orders. --resource-pattern-type prefixed --group billing

# Transactional producer cần thêm quyền trên transactional id
kafka-acls.sh $A --add --allow-principal User:order-service \
  --operation Write --operation Describe --transactional-id order-tx- --resource-pattern-type prefixed

kafka-acls.sh $A --list --topic orders.created --resource-pattern-type match
```

- `prefixed` là so **tiền tố** chuỗi, không phải regex: viết `orders.` chứ không `orders.*`.
- `--producer` và `--consumer` là shortcut gộp các operation cần thiết. Consumer **luôn cần quyền Group**.
- Host có thể là CIDR (`192.168.0.0/24`) **từ 4.4** (chưa chạy).
- `allow.everyone.if.no.acl.found=true` chỉ nên dùng khi rollout dần: resource chưa có ACL là mở cho tất cả.
- Quản lý ACL như code (GitOps), review định kỳ.

Topic đặt tên theo domain là điều kiện để ACL prefix có ý nghĩa — xem
[topic design](../03-design-and-architecture/01-topic-design.md).

## Client NestJS

```ts
import { readFileSync } from 'node:fs'
import { Transport, type MicroserviceOptions } from '@nestjs/microservices'

export const kafkaOptions: MicroserviceOptions = {
  transport: Transport.KAFKA,
  options: {
    client: {
      clientId: 'billing-service',
      brokers: process.env.KAFKA_BROKERS!.split(','),
      ssl: { ca: [readFileSync(process.env.KAFKA_CA_PATH!, 'utf8')] },
      sasl: {
        mechanism: 'scram-sha-512',
        username: process.env.KAFKA_USERNAME!,
        password: process.env.KAFKA_PASSWORD!,
      },
    },
    consumer: { groupId: 'billing' },
  },
}
```

Lưu ý: transport NestJS dùng KafkaJS và **tự thêm hậu tố** `-server` vào `groupId` và `clientId` (đổi bằng
`postfixId`), nên ACL Group phải khớp tên thật (`billing-server`) hoặc dùng pattern prefixed. Credential lấy từ
secret manager, không commit vào repo. Đoạn này chưa chạy thử.

## Những thứ ACL không che

- **Dữ liệu trên disk** không được Kafka mã hoá: dùng mã hoá volume. Dữ liệu nhạy cảm có thể mã hoá ở mức field
  trước khi produce (và khi đó xoá key mã hoá là một cách "crypto-shredding").
- **Schema Registry, Connect REST, UI quản trị** có cơ chế auth riêng. Connect REST hở nghĩa là ai cũng tạo được
  connector đọc/ghi dữ liệu.
- **Quota** bảo vệ availability giữa các tenant (xem
  [backpressure](04-backpressure-lag-and-throughput.md)).
- `auto.create.topics.enable` mặc định `true`: nên tắt ở production.

## Bật security trên cluster đang chạy

Làm theo giai đoạn, không chuyển một phát:

1. Thêm listener mới (`SASL_SSL`) **song song** listener cũ, rolling restart.
2. Chuyển dần client sang listener mới.
3. Chuyển inter-broker và controller sang listener bảo mật.
4. Bật authorizer với `allow.everyone.if.no.acl.found=true`, thêm ACL dần, xem log `kafka.authorizer.logger`.
5. Đổi về `false`, rồi đóng listener `PLAINTEXT`.

## Debug

Đi theo đúng thứ tự lớp:

| Lỗi | Lớp |
|---|---|
| Timeout, `SSLHandshakeException` | Sai port/protocol, CA, hostname, cert hết hạn |
| `SaslAuthenticationException` | Sai mechanism, user, password, token |
| `TopicAuthorizationException`, `GroupAuthorizationException` | Thiếu ACL đúng resource đó |
| `UnknownTopicOrPartition` dù topic có thật | Thường là thiếu quyền `Describe` |

## Lỗi thường gặp

- ❌ Không ACL vì "mạng nội bộ". ✅ Một service bị chiếm là mất cả cluster: defense in depth.
- ❌ Một principal admin dùng chung. ✅ Mỗi service một principal, audit và thu hồi được.
- ❌ "Bật sau khi ổn định". ✅ Bật từ đầu, migrate sau đau hơn nhiều.
- ❌ `rejectUnauthorized: false` để qua lỗi cert. ✅ Cấp đúng CA.
- ❌ Cấp quyền tạm để debug rồi quên. ✅ Review định kỳ.

## Ba tình huống

1. **Cluster nhiều team:** mỗi service một principal. Order ghi `orders.`, Marketing xin `Read` trên `orders.` và
   group của mình, không có `Write`.
2. **Đối tác ngoài công ty:** listener riêng, mTLS, chỉ `Read` đúng topic thoả thuận, host giới hạn theo IP, quota
   riêng.
3. **Môi trường compliance:** TLS mọi đường (kể cả nội bộ), principal riêng, log authorizer lưu lại, ACL thay đổi
   qua pull request.

## Câu hỏi phỏng vấn

> [!question]- TLS có đủ bảo mật Kafka không?
> Không. TLS một chiều chỉ mã hoá và xác minh broker. Cần mTLS hoặc SASL cho authn, ACL cho authz.

> [!question]- SCRAM an toàn hơn PLAIN, vậy bỏ TLS được không?
> Không. SCRAM không lộ password trực tiếp nhưng dữ liệu vẫn đi rõ, và trao đổi SCRAM không mã hoá có thể bị tấn
> công offline.

> [!question]- Consumer kết nối được, đọc topic được nhưng bị `GroupAuthorizationException`?
> Thiếu ACL `Read` trên resource Group.

## Tham khảo

- [Kafka — SSL](https://kafka.apache.org/44/security/encryption-and-authentication-using-ssl/)
- [Kafka — SASL](https://kafka.apache.org/44/security/authentication-using-sasl/)
- [Kafka — Authorization và ACLs](https://kafka.apache.org/44/security/authorization-and-acls/)
- [Kafka — Running cluster](https://kafka.apache.org/44/security/incorporating-security-features-in-a-running-cluster/)
- [NestJS — Kafka](https://docs.nestjs.com/microservices/kafka)

---

[← Failures](05-failures-and-recovery.md) · [Upgrades →](07-upgrades-and-compatibility.md)
