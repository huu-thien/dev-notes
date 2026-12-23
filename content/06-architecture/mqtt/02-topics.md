---
title: "MQTT topic: cú pháp, wildcard và thiết kế"
status: done
---

# MQTT topic: cú pháp, wildcard và thiết kế

> [!summary] Tóm tắt 30 giây
> - Topic là chuỗi UTF-8 phân tầng bằng `/`, **phân biệt hoa thường**, không cần tạo trước.
> - `+` khớp đúng **một tầng**, `#` khớp **mọi tầng còn lại** (kể cả tầng cha) và chỉ đứng cuối. Wildcard chỉ dùng khi subscribe.
> - Topic bắt đầu bằng `$` không bị `#` hay `+` ở tầng đầu khớp.
> - Thiết kế topic là thiết kế **API và phân quyền**: ACL bám theo cây topic.

## Mục lục

- [1. Cú pháp](#1-cú-pháp)
- [2. Wildcard](#2-wildcard)
- [3. Thuật toán khớp topic](#3-thuật-toán-khớp-topic)
- [4. Topic hệ thống](#4-topic-hệ-thống)
- [5. Thiết kế cây topic](#5-thiết-kế-cây-topic)
- [6. Lỗi thường gặp](#6-lỗi-thường-gặp)
- [7. Câu hỏi phỏng vấn](#7-câu-hỏi-phỏng-vấn)

## 1. Cú pháp

- Ít nhất 1 ký tự, tối đa 65.535 byte UTF-8, không chứa ký tự null.
- `/` chia tầng. `a//b` có một tầng **rỗng** ở giữa, `/a` khác `a`, `a/` khác `a`.
- `Temp` và `temp` là hai topic khác nhau. Dấu cách hợp lệ nhưng nên tránh.
- Broker không có danh sách topic "đã tạo". Publish vào topic không ai nghe thì message bị bỏ (trừ khi retained).

## 2. Wildcard

```mermaid
flowchart TD
    R["plant"] --> A["a1"]
    R --> B["a2"]
    A --> T1["temp"]
    A --> F["fridge"]
    F --> T2["temp"]
    B --> T3["temp"]
```

| Filter | `plant` | `plant/a1/temp` | `plant/a1/fridge/temp` | `plant/a2/temp` |
|---|---|---|---|---|
| `plant/+/temp` | ✗ | ✓ | ✗ | ✓ |
| `plant/a1/#` | ✗ | ✓ | ✓ | ✗ |
| `plant/#` | ✓ | ✓ | ✓ | ✓ |
| `+` | ✓ | ✗ | ✗ | ✗ |
| `plant/+` | ✗ | ✗ | ✗ | ✗ |
| `#` | ✓ | ✓ | ✓ | ✓ |

Chạy thử (đã kiểm chứng với Mosquitto 2.1.2):

```bash
mosquitto_sub -V 5 -t 'arch/+/temp' -F '%t %p' -W 3 &
mosquitto_sub -V 5 -t 'arch/#'      -F '%t %p' -W 3 &
sleep 1
mosquitto_pub -V 5 -t arch/kitchen/temp        -m 25
mosquitto_pub -V 5 -t arch/kitchen/fridge/temp -m 4
mosquitto_pub -V 5 -t arch                     -m root
# filter arch/+/temp nhận: arch/kitchen/temp
# filter arch/#      nhận: cả ba, kể cả topic "arch"
```

Sai cú pháp thì client và broker từ chối:

```text
mosquitto_sub -t 'arch/#/x'   → Error: Invalid subscription topic
mosquitto_pub -t 'arch/+'     → Error: Invalid publish topic
```

`sensor+` cũng sai: wildcard phải chiếm trọn một tầng.

## 3. Thuật toán khớp topic

Viết lại bằng TypeScript giúp hiểu các trường hợp biên. Broker thật dùng cây (trie) để không phải so từng filter.

```ts
export function topicMatches(filter: string, topic: string): boolean {
  const f = filter.split('/');
  const t = topic.split('/');

  // Wildcard ở tầng đầu không khớp topic hệ thống ($SYS/...)
  if (topic.startsWith('$') && (f[0] === '+' || f[0] === '#')) return false;

  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return true;           // khớp phần còn lại, kể cả rỗng
    if (i >= t.length) return false;
    if (f[i] !== '+' && f[i] !== t[i]) return false;
  }
  return f.length === t.length;
}

console.log(topicMatches('plant/#', 'plant'));                 // true
console.log(topicMatches('plant/+', 'plant'));                 // false
console.log(topicMatches('plant/+', 'plant/'));                // true  (tầng rỗng)
console.log(topicMatches('+/+', '/finance'));                  // true
console.log(topicMatches('+', '/finance'));                    // false
console.log(topicMatches('plant/+/temp', 'plant/a1/temp'));    // true
console.log(topicMatches('plant/+/temp', 'plant/a1/x/temp'));  // false
console.log(topicMatches('#', '$SYS/broker/version'));         // false
console.log(topicMatches('$SYS/#', '$SYS/broker/version'));    // true
```

## 4. Topic hệ thống

Quy ước (không nằm hết trong chuẩn): topic bắt đầu bằng `$` dành cho broker. `$SYS/...` chứa số liệu, `$share/...` là cú pháp shared subscription.

```bash
mosquitto_sub -t '$SYS/broker/version' -C 1        # mosquitto version 2.1.2
mosquitto_sub -t '$SYS/broker/clients/connected'
```

Nhớ đặt trong nháy đơn để shell không hiểu `$SYS` là biến.

## 5. Thiết kế cây topic

Mẫu khuyến nghị: **từ rộng đến hẹp**, có phiên bản, có ID thiết bị ở vị trí cố định, tách chiều dữ liệu.

```text
v1/{tenant}/{site}/{deviceId}/telemetry/{metric}   thiết bị → cloud
v1/{tenant}/{site}/{deviceId}/status               online/offline (retained)
v1/{tenant}/{site}/{deviceId}/cmd/{name}           cloud → thiết bị
v1/{tenant}/{site}/{deviceId}/cmd/{name}/ack       kết quả thực thi
```

| Nguyên tắc | Vì sao |
|---|---|
| ID thiết bị nằm ở tầng cố định | ACL dùng mẫu `%u`/`%c`, subscriber dùng `+` |
| Tách `telemetry` và `cmd` | Thiết bị chỉ được **ghi** telemetry, chỉ được **đọc** cmd |
| Đưa thứ cần **lọc** vào topic, đưa thứ chỉ để đọc vào payload | Broker không lọc theo payload |
| Không đưa giá trị biến thiên liên tục vào topic (timestamp, request ID) | Cây phình ra, retained rác. Ngoại lệ: response topic theo client |
| Có `v1` | Đổi schema mà không phá client cũ |
| Không bắt đầu bằng `/` | Tạo thêm tầng rỗng vô ích |

> [!tip]
> Service backend nhận telemetry của hàng nghìn thiết bị nên subscribe bằng wildcard kết hợp [shared subscription](./05-mqtt5-features.md#3-shared-subscription): `$share/ingest/v1/+/+/+/telemetry/#`.

## 6. Lỗi thường gặp

```text
❌ Subscribe "#" trong service production để "cho chắc"
✅ Subscribe đúng nhánh cần. "#" nhận mọi thứ, tốn tài nguyên và lộ dữ liệu

❌ topic: temperature (chung cho mọi thiết bị, ID nằm trong payload)
✅ v1/acme/hn01/d9/telemetry/temperature

❌ Publisher viết "Plant/A1", subscriber nghe "plant/a1"
✅ Quy ước chữ thường, kiểm tra trong code
```

## 7. Câu hỏi phỏng vấn

> [!question]- `sport/#` có khớp topic `sport` không?
> Có. `#` khớp cả tầng cha. `sport/+` thì không khớp `sport`, nhưng khớp `sport/` (tầng rỗng).

> [!question]- Một client có hai subscription chồng nhau (`a/#` và `a/b`), message vào `a/b` đến mấy lần?
> Chuẩn cho phép broker gửi một lần (với QoS cao nhất trong các subscription khớp) hoặc mỗi subscription một lần. Consumer không nên giả định, hãy xử lý idempotent hoặc tránh chồng lấn. MQTT 5 có Subscription Identifier để biết message đến do subscription nào.

> [!question]- Vì sao không đưa toàn bộ thuộc tính vào topic?
> Topic lặp lại trên mỗi message (tốn băng thông), làm cây phình to, khó viết ACL. Chỉ đưa lên topic những chiều cần lọc và phân quyền.

## Tham khảo

- [MQTT 5.0, mục 4.7 Topic Names and Topic Filters](https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html#_Toc3901241)

Bài trước: [Tổng quan](./01-mqtt.md) · Bài sau: [QoS](./03-qos.md)
