// Chặng loose coupling, serverless, container của SAA-C03. Số liệu tra từ docs.aws.amazon.com và trang giá ngày 2026-12-23.
import type { Stage } from '../types';

export const STAGE: Stage = {
  id: 'decoupling',
  title: 'Kiến trúc loose coupling, serverless và container',
  summary: 'Tách một hệ thống đặt hàng thành các phần độc lập bằng queue, event, workflow, function và container.',
  nodes: [
    { id: 'user', kind: 'user', label: 'Khách đặt hàng', at: [-9, -3], info: 'Web hoặc mobile gọi API đặt hàng.' },
    { id: 'apigw', kind: 'endpoint', label: 'API Gateway', at: [-6.5, -3], info: 'Cửa vào API: xác thực, throttle, chuyển tới backend.' },
    { id: 'fn-api', kind: 'function', label: 'Lambda nhận đơn', at: [-4, -3], info: 'Kiểm tra đơn, ghi nhận rồi trả lời ngay.' },
    { id: 'queue', kind: 'queue', label: 'SQS đơn hàng', at: [-1, -3], info: 'Bộ đệm giữa nơi nhận và nơi xử lý.' },
    { id: 'fn-worker', kind: 'function', label: 'Lambda xử lý', at: [2, -3], info: 'Đọc message từ queue theo batch.' },
    { id: 'dlq', kind: 'queue', label: 'Dead-letter queue', at: [-1, -6], info: 'Nơi chứa message xử lý thất bại nhiều lần.' },
    { id: 'ddb', kind: 'db', label: 'DynamoDB', at: [5, -3], info: 'Lưu trạng thái đơn.' },
    { id: 'sns', kind: 'topic', label: 'SNS topic đơn mới', at: [-1, 0.5], info: 'Phát một thông báo tới nhiều subscriber.' },
    { id: 'q-email', kind: 'queue', label: 'SQS email', at: [2, 0], info: 'Queue riêng của dịch vụ gửi email.' },
    { id: 'q-kho', kind: 'queue', label: 'SQS kho', at: [2, 2.5], info: 'Queue riêng của dịch vụ kho.' },
    { id: 'fn-email', kind: 'function', label: 'Gửi email', at: [5, 0], info: 'Consumer của queue email.' },
    { id: 'bus', kind: 'topic', label: 'EventBridge bus', at: [-4.5, 2.5], info: 'Định tuyến event theo nội dung tới nhiều đích.' },
    { id: 'sfn', kind: 'service', label: 'Step Functions', at: [-4.5, 6], info: 'Điều phối các bước có trạng thái, retry và rẽ nhánh.' },
    { id: 'fn-pay', kind: 'function', label: 'Thanh toán', at: [-1.5, 6], info: 'Một bước trong workflow.' },
    { id: 'ecs', kind: 'group', label: 'ECS service (Fargate)', at: [6, 6], size: [7, 4], info: 'Nhóm task chạy container, tự scale.' },
    { id: 'task-a', kind: 'container', label: 'Task kho A', at: [4.5, 6], info: 'Container xử lý kho.' },
    { id: 'task-b', kind: 'container', label: 'Task kho B', at: [7.5, 6], info: 'Bản sao để chịu tải và chịu lỗi.' },
    { id: 's3', kind: 'service', label: 'S3 hoá đơn', at: [-6.5, 0.5], info: 'Lưu file; có thể phát event khi có object mới.' },
    { id: 'eb', kind: 'service', label: 'Elastic Beanstalk', at: [2, -6.5], info: 'Nhận mã nguồn rồi tự dựng và quản lý môi trường chạy web.' },
    { id: 'eb-alb', kind: 'alb', label: 'ALB môi trường', at: [5, -6.5], info: 'Load balancer do Beanstalk tạo cho môi trường web.' },
    { id: 'eb-ec2', kind: 'ec2', label: 'EC2 Beanstalk', at: [8, -6.5], info: 'Instance trong Auto Scaling group của môi trường, vẫn nằm trong account của bạn.' },
    { id: 'ecs-cp', kind: 'service', label: 'ECS control plane', at: [-4.5, 8.7], info: 'Phần điều phối của ECS, chạy trong Region.' },
    { id: 'ecs-ext', kind: 'container', label: 'ECS Anywhere', at: [-7.5, 8.3], info: 'External instance: máy của bạn đã đăng ký vào ECS cluster.' },
    { id: 'onprem', kind: 'onprem', label: 'Data center', at: [-9, 6], info: 'Hạ tầng của chính bạn, ngoài AWS Region.' },
    { id: 'eks-any', kind: 'container', label: 'EKS Anywhere', at: [-8.5, 3.8], info: 'Cluster Kubernetes chạy trọn tại chỗ, bạn tự vận hành.' },
  ],
  lessons: [
    {
      id: 'loose-coupling',
      title: '1. Loose coupling và Amazon SQS',
      body: `
## Vấn đề của gọi đồng bộ
Nếu API gọi thẳng dịch vụ xử lý và chờ, thì dịch vụ chậm kéo API chậm, dịch vụ chết làm mất đơn, và tải đột biến đổ thẳng xuống database.

**Loose coupling**: các phần nói chuyện qua một bên trung gian, không cần cùng sống cùng lúc, scale độc lập.

| Kiểu | Trung gian | AWS |
|---|---|---|
| Đồng bộ | Load balancer, API | ALB, API Gateway |
| Hàng đợi (pull) | Queue | **SQS** |
| Pub/sub (push) | Topic, event bus | **SNS**, **EventBridge** |
| Điều phối | Workflow | **Step Functions** |

## SQS cơ bản
Producer gửi message, consumer **kéo** về, xử lý, rồi **xoá**. Chưa xoá thì message sẽ xuất hiện lại.

| Thuộc tính | Giá trị |
|---|---|
| Kích thước message | Tới **1 MiB** (đề cũ có thể ghi 256 KB) |
| Retention | Mặc định 4 ngày, từ 1 phút tới **14 ngày** |
| Visibility timeout | Mặc định **30 giây**, tối đa 12 giờ |
| Delay | Tối đa 15 phút |
| Long polling | Chờ tối đa **20 giây** |
| Batch | Tối đa 10 message |

Lớn hơn 1 MiB: dùng Extended Client Library, để payload ở S3 (tới 2 GB) và gửi tham chiếu.

## Short polling và long polling
Short polling trả về ngay, hay rỗng, tốn request. **Long polling** chờ tới khi có message: ít request rỗng, rẻ hơn, nhận nhanh hơn.

## Ví dụ số
Đỉnh 1.000 đơn/giây trong 2 phút, worker chỉ xử lý 200 đơn/giây. Queue dồn (1.000 - 200) × 120 = 96.000 message, rồi được xử lý hết sau 480 giây. Không đơn nào mất, database không bị dội.

## Delay và message timer
**Delay queue** giữ mọi message mới ẩn một khoảng trước khi consumer thấy; **message timer** đặt riêng cho từng message (standard queue). Khác visibility timeout: delay áp **trước** lần nhận đầu tiên, visibility timeout áp **sau** khi đã nhận.

## Mẹo đề thi
- "Đỉnh tải làm mất request", "consumer chậm hơn producer" → SQS làm buffer.
- "Giảm số lần gọi API rỗng" → long polling.
- "Message phải sống 10 ngày khi consumer bảo trì" → tăng retention.

## Bẫy thường gặp
- Nghĩ SQS đẩy message tới consumer: consumer phải poll (Lambda event source mapping poll hộ bạn).
- Đọc xong không xoá: message được xử lý lại.
`,
      focus: ['fn-api', 'queue', 'fn-worker'],
      adds: ['user', 'apigw', 'fn-api', 'queue', 'fn-worker', 'ddb'],
      flows: [
        { label: 'Đơn đi qua queue', path: ['user', 'apigw', 'fn-api', 'queue', 'fn-worker', 'ddb'], ok: true, note: 'API trả lời ngay sau khi message nằm an toàn trong queue.' },
      ],
    },
    {
      id: 'sqs-deep',
      title: '2. Visibility timeout, DLQ, FIFO',
      body: `
## Visibility timeout
Khi consumer nhận message, nó bị **ẩn** trong khoảng timeout. Xử lý xong và xoá: hết chuyện. Quá thời gian mà chưa xoá: consumer khác nhận lại.

- Timeout ngắn hơn thời gian xử lý → xử lý trùng.
- Công việc dài không đoán được → gọi ChangeMessageVisibility để gia hạn.
- Với Lambda, AWS khuyến nghị visibility timeout ít nhất **6 lần** timeout của function.

## Dead-letter queue
**Redrive policy** đặt maxReceiveCount. Message nhận quá số lần đó được chuyển sang DLQ. Đặt retention của DLQ dài hơn, đặt CloudWatch alarm trên số message, sửa lỗi rồi **redrive** về queue gốc. DLQ của FIFO queue phải là FIFO.

## Standard và FIFO
| | Standard | FIFO |
|---|---|---|
| Thứ tự | Cố gắng, không đảm bảo | Đúng thứ tự **trong một message group** |
| Trùng | Có thể (at-least-once) | Khử trùng trong cửa sổ 5 phút |
| Throughput | Gần như không giới hạn | 300 lệnh/giây mỗi partition (3.000 message/giây khi batch 10); **high throughput mode** tới 70.000 lệnh/giây ở một số Region |
| Tên | Tuỳ ý | Kết thúc bằng .fifo |

**MessageGroupId** = mã khách hàng: đơn của một khách đi tuần tự, các khách khác nhau chạy song song. Dùng chung một group cho tất cả sẽ biến queue thành một làn.

**Fair queues**: trên standard queue, thêm MessageGroupId giúp một tenant gửi ồ ạt không làm các tenant khác bị trễ.

## Scale consumer theo backlog
Số message chờ (ApproximateNumberOfMessagesVisible) không đủ; dùng **backlog trên mỗi instance**. Ví dụ chấp nhận trễ 60 giây, mỗi message 0,5 giây: mỗi instance gánh 120 message. Backlog 3.600 → cần 30 instance.

## Idempotency
At-least-once nghĩa là consumer phải chịu được xử lý lặp: ghi có điều kiện vào DynamoDB theo mã đơn trước khi trừ tiền.

## Bảo mật
Queue mã hoá bằng SSE-SQS hoặc SSE-KMS; quyền cấp bằng IAM và **queue policy** (cần cho cross-account hoặc cho SNS, S3 gửi vào). Consumer ở private subnet gọi SQS qua interface endpoint, không cần NAT.

## Mẹo đề thi
- "Đúng thứ tự, không trùng" → FIFO.
- "Message lỗi chặn hàng và lặp mãi" → DLQ.
- "Message bị xử lý hai lần dù consumer không lỗi" → tăng visibility timeout.

## Bẫy thường gặp
- Đổi standard thành FIFO: không đổi được, phải tạo queue mới.
- Dựa vào FIFO để khỏi viết idempotent: bên ngoài queue vẫn có thể lặp.
`,
      focus: ['queue', 'dlq', 'fn-worker'],
      adds: ['dlq'],
      flows: [
        { label: 'Message lỗi vào DLQ', path: ['queue', 'fn-worker', 'queue', 'dlq'], ok: true, note: 'Sau maxReceiveCount lần thất bại.' },
        { label: 'Message hỏng không xử lý được', path: ['queue', 'fn-worker'], ok: false, note: 'Function ném lỗi, message quay lại queue.' },
      ],
    },
    {
      id: 'sns-fanout',
      title: '3. SNS và fan-out',
      body: `
## SNS
**Pub/sub đẩy**: publisher gửi vào topic, SNS đẩy tới mọi subscriber. Subscriber: SQS, Lambda, HTTP/S, Data Firehose, email, SMS, mobile push.

SNS không lưu message cho người đến sau như một queue. Vì vậy mẫu kinh điển là **SNS → nhiều SQS**.

## Fan-out
| Không fan-out | Fan-out |
|---|---|
| Publisher gọi từng dịch vụ | Publisher publish một lần |
| Thêm dịch vụ phải sửa code | Thêm subscription |
| Một dịch vụ chết ảnh hưởng publisher | Message chờ trong queue riêng |

## Message filtering
Mỗi subscription có **filter policy** (theo attribute hoặc body). Ví dụ kho chỉ nhận đơn có loai = vat_ly, email nhận tất cả. Consumer khỏi phải nhận rồi vứt.

## SNS FIFO
Thứ tự và khử trùng theo message group, thường ghép với **SQS FIFO**. Dùng khi vừa cần fan-out vừa cần thứ tự.

## Retry và DLQ
Gắn DLQ (một SQS queue) cho **subscription** để giữ message gửi không được.

## Quyền cần có
Queue policy phải cho sns.amazonaws.com gọi sqs:SendMessage, kèm điều kiện aws:SourceArn của topic. Queue mã hoá bằng KMS thì key policy cũng phải cho SNS dùng key.

## S3 event
S3 có thể gửi thông báo tới SQS, SNS, Lambda hoặc EventBridge. Mỗi cấu hình chỉ một đích cho cùng một bộ lọc; muốn nhiều đích thì qua SNS hoặc EventBridge.

## Ví dụ
Một đơn mới cần: gửi email, trừ kho, cập nhật báo cáo. Một topic, ba queue, ba team tự deploy. Báo cáo dừng 3 giờ để nâng cấp: queue giữ message, xong chạy bù.

## Publisher không biết consumer
Khi thêm hệ thống chống gian lận, bạn chỉ tạo queue mới và subscribe vào topic. Code đặt hàng không đổi, không deploy lại. Đó chính là dấu hiệu của loose coupling mà đề muốn bạn nhận ra.

## Mẹo đề thi
- "Một event, nhiều hệ thống xử lý độc lập, không mất" → SNS + SQS fan-out.
- "Gửi email/SMS cảnh báo" → SNS.
- "Ứng dụng tại chỗ dùng JMS, AMQP, MQTT, không muốn sửa code" → **Amazon MQ** (ActiveMQ, RabbitMQ), không phải SQS/SNS.

## Bẫy thường gặp
- Nhiều dịch vụ cùng đọc **một** queue: mỗi message chỉ tới một trong số đó.
- Quên queue policy nên topic publish thành công mà queue trống.
`,
      focus: ['sns', 'q-email', 'q-kho', 'fn-email'],
      adds: ['sns', 'q-email', 'q-kho', 'fn-email'],
      flows: [
        { label: 'Một publish, hai queue', path: ['fn-api', 'sns', 'q-email', 'fn-email'], ok: true, note: 'Queue kho nhận bản sao riêng.' },
        { label: 'Bản sao cho kho', path: ['fn-api', 'sns', 'q-kho'], ok: true, note: 'Filter policy có thể loại đơn hàng số.' },
      ],
    },
    {
      id: 'eventbridge',
      title: '4. Amazon EventBridge',
      body: `
## Event bus định tuyến theo nội dung
Producer gửi **event** (JSON) vào bus; **rule** so khớp mẫu rồi chuyển tới target.

Nguồn: AWS service (EC2 đổi trạng thái, S3, CodePipeline...), ứng dụng của bạn, đối tác SaaS.

## Khái niệm
| | Ý nghĩa |
|---|---|
| Default bus | Nhận event của AWS service |
| Custom / partner bus | Event của bạn hoặc SaaS |
| Rule + event pattern | Lọc theo trường bất kỳ |
| Target | Lambda, SQS, SNS, Step Functions, API destination, bus khác... |
| Archive và replay | Lưu lại event để phát lại |
| Schema registry | Mô tả cấu trúc event |

Trên mô hình bus kinh điển: mỗi rule tối đa **5 target**, mặc định 300 rule mỗi bus. AWS đã giới thiệu thêm kiểu **Custom Event Bus** mới dùng subscriber (bus cũ được gọi là Classic); đề thi vẫn xoay quanh rule và target.

## Hai tiện ích
- **EventBridge Scheduler**: chạy theo cron hoặc một lần vào thời điểm định trước, hàng triệu lịch, không cần server cron.
- **EventBridge Pipes**: nối thẳng một nguồn (SQS, Kinesis, DynamoDB Streams...) tới một đích, có lọc và làm giàu, khỏi viết Lambda trung gian.

## SNS hay EventBridge
| | SNS | EventBridge |
|---|---|---|
| Lọc | Attribute hoặc body | Mẫu JSON rất chi tiết |
| Nguồn AWS/SaaS | Hạn chế | Rất nhiều |
| Thông lượng, độ trễ | Rất cao, thấp | Vừa phải hơn |
| Subscriber | Hàng triệu, có SMS, email | Rule và target |
| Archive/replay | Chỉ FIFO topic | Có |

## Ví dụ
"Khi có EC2 bị terminate thì tạo ticket" → rule trên default bus khớp source aws.ec2 và state terminated, target là Lambda. Không cần polling.

## Đi nhiều account
Event bus có **resource policy**, nên account khác gửi event vào được: thường dùng một bus trung tâm cho cả tổ chức để gom sự kiện bảo mật hoặc vận hành.

## Mẹo đề thi
- "Phản ứng với thay đổi trạng thái resource AWS" → EventBridge.
- "Tích hợp SaaS bên thứ ba" → partner event bus.
- "Chạy function mỗi đêm, không quản server" → EventBridge Scheduler.

## Bẫy thường gặp
- Event pattern không khớp thì event **bị bỏ qua im lặng**: kiểm bằng test pattern, gắn DLQ cho target.
- Chọn EventBridge khi đề nói cần thứ tự nghiêm ngặt: dùng FIFO hoặc Kinesis.
`,
      focus: ['bus', 's3'],
      adds: ['bus', 's3'],
      flows: [
        { label: 'File mới phát event', path: ['s3', 'bus', 'fn-email'], ok: true, note: 'Rule khớp sự kiện Object Created.' },
        { label: 'Event không khớp rule nào', path: ['s3', 'bus'], ok: false, note: 'Bị bỏ, không có lỗi nào báo về.' },
      ],
    },
    {
      id: 'lambda',
      title: '5. AWS Lambda',
      body: `
## Mô hình
Bạn đưa code, AWS chạy theo event, tính tiền theo request và **GB-giây**.

| Giới hạn | Giá trị hiện hành |
|---|---|
| Timeout | **30 phút** (đề thi và tài liệu cũ ghi 15 phút) |
| Bộ nhớ | 128 MB - 10.240 MB; CPU tỉ lệ theo bộ nhớ, 1.769 MB ≈ 1 vCPU |
| /tmp | 512 MB - 10.240 MB |
| Payload | 6 MB đồng bộ, **1 MB** bất đồng bộ, 200 MB khi stream response |
| Gói code | 50 MB zip, 250 MB giải nén; container image 10 GB |
| Concurrency | Mặc định **1.000** mỗi Region (tăng được) |
| Tốc độ scale | Thêm 1.000 execution environment mỗi 10 giây cho mỗi function |

## Ba kiểu gọi
| Kiểu | Ví dụ | Lỗi |
|---|---|---|
| Đồng bộ | API Gateway, ALB | Caller tự retry |
| Bất đồng bộ | S3, SNS, EventBridge | Lambda retry 2 lần, rồi DLQ hoặc on-failure destination |
| Event source mapping | SQS, Kinesis, DynamoDB Streams | Lambda poll và xử lý theo batch |

## Concurrency
- Concurrency ≈ request/giây × thời gian chạy. 500 req/s × 0,4 s = 200.
- **Reserved concurrency**: dành riêng và cũng là trần, bảo vệ database phía sau.
- **Provisioned concurrency**: khởi tạo sẵn, giảm cold start, tính phí thêm.
- **SnapStart**: chụp trạng thái đã khởi tạo để khởi động nhanh.

## Mạng và database
Gắn VPC để tới resource private; muốn ra internet thì cần NAT. Nhiều function mở kết nối tới RDS → **RDS Proxy**.

## Durable functions
Viết workflow nhiều bước ngay trong code, checkpoint và chờ tới **1 năm** mà không tính compute khi đang chờ. Từng lần gọi vẫn theo giới hạn của Lambda.

## Giá
0,20 USD mỗi triệu request và 0,0000166667 USD mỗi GB-giây (x86); miễn phí 1 triệu request và 400.000 GB-giây mỗi tháng. Ví dụ 3 triệu lần, 512 MB, 200 ms: 300.000 GB-giây nằm trong free tier, chỉ trả 2 triệu request ≈ 0,40 USD.

## Triển khai an toàn
**Version** là bản bất biến, **alias** trỏ tới version và chia được tỷ trọng giữa hai version để canary. Secret lấy từ Secrets Manager hoặc Parameter Store, quyền cấp qua **execution role**.

## Serverless Application Repository
**AWS Serverless Application Repository** là kho ứng dụng serverless đóng gói bằng **AWS SAM template**: bạn tìm, điền tham số rồi deploy vào account của mình, hoặc publish để người khác dùng. Mặc định ứng dụng là **private**; có thể chia sẻ cho account cụ thể, cho cả AWS Organization, hoặc công khai. Đề chọn nó khi "chia sẻ và tái sử dụng ứng dụng Lambda giữa các team/account". Đừng nhầm với **Service Catalog** (danh mục sản phẩm hạ tầng được phê duyệt, có kiểm soát quyền) và **Amazon ECR** (kho container image).

## Mẹo đề thi
- "Theo event, ngắn, không muốn quản server" → Lambda.
- "Job chạy vài giờ" → Fargate, AWS Batch hoặc EC2.

## Bẫy thường gặp
- Lưu trạng thái trong biến toàn cục và tin là còn đó.
- Để một function ngốn hết 1.000 concurrency làm function khác bị throttle.
`,
      focus: ['fn-api', 'fn-worker', 'ddb'],
      adds: [],
      flows: [
        { label: 'Lambda đọc batch từ SQS', path: ['queue', 'fn-worker', 'ddb'], ok: true, note: 'Event source mapping tự poll và xoá khi thành công.' },
        { label: 'Đồng bộ qua API', path: ['user', 'apigw', 'fn-api'], ok: true, note: 'Client chờ kết quả.' },
      ],
    },
    {
      id: 'api-gateway',
      title: '6. Amazon API Gateway',
      body: `
## Ba loại API
| | REST API | HTTP API | WebSocket API |
|---|---|---|---|
| Đặc điểm | Đầy đủ tính năng | Gọn, rẻ hơn | Kết nối hai chiều |
| API key, usage plan | Có | **Không** | Một phần |
| Caching | **Có** | Không | Không |
| AWS WAF | **Có** | Không | Không |
| Request validation, resource policy | Có | Không | - |
| Private API | **Có** | Không | Không |
| JWT authorizer | Có | Có | - |

## Endpoint của REST API
- **Edge-optimized**: đi qua mạng CloudFront, cho client toàn cầu.
- **Regional**: client cùng Region, hoặc tự đặt CloudFront phía trước.
- **Private**: chỉ gọi từ VPC qua interface endpoint.

## Giới hạn
| | Giá trị |
|---|---|
| Throttle mặc định | **10.000 request/giây**, burst 5.000, mỗi account mỗi Region (một số Region thấp hơn) |
| Payload | 10 MB |
| Integration timeout | **29 giây** mặc định; tăng được với Regional và private REST API (có thể phải giảm throttle), không tăng được với edge-optimized |
| Cache TTL | Mặc định 300 giây, tối đa 3.600 |

Vượt throttle trả **429**. REST API còn hỗ trợ **response streaming**.

## Xác thực
IAM (SigV4), Cognito, JWT, **Lambda authorizer** cho logic tuỳ biến.

## Việc dài hơn timeout
Đừng giữ request mở. Ghi vào SQS hoặc khởi động Step Functions, trả **202** kèm mã công việc, client hỏi lại sau. API Gateway tích hợp thẳng SQS được, khỏi cần Lambda trung gian.

## ALB hay API Gateway cho Lambda
| | ALB | API Gateway |
|---|---|---|
| Tính phí | Giờ + LCU | Theo request |
| Throttle, API key | Không | Có |
| Hợp với | Lưu lượng cao đều, web | API công khai, lưu lượng thất thường |

## Stage và triển khai
Mỗi API triển khai ra các **stage** (dev, prod), REST API hỗ trợ canary trên stage. Domain riêng dùng chứng chỉ ACM.

## Mẹo đề thi
- "Giới hạn mỗi khách một quota" → REST API với usage plan và API key.
- "Rẻ nhất cho proxy Lambda đơn giản" → HTTP API.
- "Giảm tải backend cho GET lặp lại" → bật API caching.

## Bẫy thường gặp
- Dùng API key làm cơ chế xác thực: nó dành cho đo đếm và quota.
- Upload file 1 GB qua API Gateway: quá 10 MB, hãy cấp **S3 presigned URL**.
`,
      focus: ['apigw', 'fn-api', 'queue'],
      adds: [],
      flows: [
        { label: 'API ghi thẳng vào queue', path: ['user', 'apigw', 'queue'], ok: true, note: 'Không cần function trung gian.' },
        { label: 'Vượt throttle', path: ['user', 'apigw'], ok: false, note: 'Trả 429 Too Many Requests.' },
      ],
    },
    {
      id: 'step-functions',
      title: '7. AWS Step Functions',
      body: `
## Khi nào cần điều phối
Đặt hàng gồm: giữ kho → thanh toán → giao hàng; bước nào lỗi phải bù lại. Nối Lambda gọi Lambda làm code rối và khó lần lỗi. **Step Functions** mô tả workflow thành state machine: tuần tự, rẽ nhánh, song song, retry, catch, chờ.

## Standard và Express
| | Standard | Express |
|---|---|---|
| Thời gian tối đa | **1 năm** | **5 phút** |
| Đảm bảo | Exactly-once | At-least-once (async), at-most-once (sync) |
| Tính phí | Theo state transition | Theo số lần chạy, thời gian, bộ nhớ |
| Lịch sử | Xem qua API tới 90 ngày | Qua CloudWatch Logs |
| Chờ callback, job .sync | Có | **Không** |
| Hợp với | Đơn hàng, thanh toán, phê duyệt | IoT, xử lý stream lượng lớn |

Không đổi loại được sau khi tạo.

## Mẫu hay ra đề
- **Chờ người duyệt**: task token (.waitForTaskToken), workflow dừng tới khi có phản hồi.
- **Saga**: mỗi bước có bước bù (hoàn tiền, trả kho) trong Catch.
- **Map / Distributed Map**: xử lý song song hàng triệu item trong S3 (Standard).
- Gọi thẳng AWS service (DynamoDB, SQS, ECS...) không cần Lambda.

## Ví dụ chọn loại
1 triệu sự kiện mỗi ngày, mỗi cái 3 bước trong 2 giây, lặp lại không sao → Express. Quy trình hoàn tiền chờ kế toán duyệt 3 ngày → Standard.

## So với các lựa chọn khác
| Nhu cầu | Dùng |
|---|---|
| Chỉ cần đệm tải | SQS |
| Phát event cho ai quan tâm | SNS, EventBridge |
| Biết rõ thứ tự, trạng thái, bù lỗi | Step Functions |
| Workflow viết trong code Lambda | Lambda durable functions |

Đề thi còn có thể nhắc Amazon MWAA (Apache Airflow) khi công ty đã dùng Airflow.

## Xử lý lỗi khai báo sẵn
**Retry** đặt số lần thử, khoảng chờ và hệ số backoff cho từng loại lỗi; **Catch** chuyển sang nhánh khác khi hết lượt. Bạn không phải viết vòng lặp retry trong code, và console cho thấy đúng state nào đã hỏng cùng dữ liệu vào ra.

## Mẹo đề thi
- "Nhiều Lambda nối tiếp, cần retry, theo dõi trực quan" → Step Functions.
- "Phê duyệt thủ công, chờ nhiều ngày" → Standard.

## Bẫy thường gặp
- Chọn Express cho thao tác không idempotent như trừ tiền.
- Dùng Lambda sleep để chờ: trả tiền cho thời gian ngủ và đụng timeout.
`,
      focus: ['sfn', 'fn-pay', 'bus'],
      adds: ['sfn', 'fn-pay'],
      flows: [
        { label: 'Event khởi động workflow', path: ['bus', 'sfn', 'fn-pay'], ok: true, note: 'Retry và Catch khai báo ngay trong state.' },
        { label: 'Thanh toán lỗi, chạy bước bù', path: ['sfn', 'fn-pay'], ok: false, note: 'Catch chuyển sang nhánh hoàn kho.' },
      ],
    },
    {
      id: 'containers',
      title: '8. Container: ECS, EKS, Fargate',
      body: `
## Ba quyết định
| Câu hỏi | Lựa chọn |
|---|---|
| Điều phối bằng gì | **ECS** (của AWS, đơn giản) hay **EKS** (Kubernetes) |
| Chạy trên gì | **Fargate** (serverless), EC2 (tự quản node), EKS Auto Mode, ECS Managed Instances |
| Image ở đâu | **Amazon ECR** |

## ECS
**Task definition** (image, CPU, RAM, IAM role) → **task** → **service** giữ số task mong muốn, gắn load balancer, auto scaling.

| Role | Dùng cho |
|---|---|
| Task role | Code trong container gọi AWS |
| Task execution role | ECS kéo image, ghi log, lấy secret |

**ECS Express Mode**: đưa một image và hai role, AWS dựng sẵn service Fargate, ALB, auto scaling; không phí riêng. **App Runner** đã đóng với khách hàng mới, AWS khuyên dùng ECS Express Mode.

## Fargate và EC2
| | Fargate | EC2 |
|---|---|---|
| Quản server | Không | Vá AMI, scale node |
| Tính tiền | vCPU và RAM của task | Instance |
| Cần GPU, truy cập host, tối ưu tải đều rất lớn | Hạn chế | Phù hợp |
| Giảm giá | Fargate Spot, Compute Savings Plans | Spot, Savings Plans, RI |

## EKS
Chọn khi đã dùng Kubernetes hoặc cần hệ sinh thái K8s, chạy đa môi trường. **EKS Auto Mode** để AWS quản cả node, scaling, load balancing, storage; node được thay mới tối đa sau 21 ngày.

## Lưu trữ
Ổ tạm mất theo task. Dữ liệu chia sẻ giữa các task: **EFS**.

## Lambda, Fargate hay EC2
| Workload | Chọn |
|---|---|
| Ngắn, theo event, thất thường | Lambda |
| Container chạy dài, không muốn quản server | Fargate |
| Cần kiểm soát OS, GPU đặc thù, license | EC2 |

## Auto scaling
ECS service scale theo CPU, memory, số request trên mỗi target của ALB, hoặc backlog SQS trên mỗi task. Trên EC2, **capacity provider** scale luôn cả số instance của cluster.

## Mẹo đề thi
- "Container, least operational overhead" → ECS trên Fargate.
- "Giữ nguyên manifest Kubernetes" → EKS.
- "Batch job chịu gián đoạn, rẻ nhất" → Fargate Spot hoặc EC2 Spot (AWS Batch).

## Bẫy thường gặp
- Cấp quyền S3 cho execution role thay vì task role.
- Chọn EKS cho team chưa biết Kubernetes và chỉ có vài container.
`,
      focus: ['ecs', 'task-a', 'task-b', 'q-kho'],
      adds: ['ecs', 'task-a', 'task-b'],
      flows: [
        { label: 'Task kéo việc từ queue', path: ['q-kho', 'task-a'], ok: true, note: 'Service scale theo backlog trên mỗi task.' },
        { label: 'Task thứ hai chia tải', path: ['q-kho', 'task-b', 'ddb'], ok: true, note: 'Mỗi message chỉ một task xử lý tại một thời điểm.' },
      ],
    },
    {
      id: 'patterns',
      title: '9. Ghép mẫu kiến trúc và chọn dịch vụ',
      body: `
## Bảng chọn nhanh
| Đề mô tả | Đáp án |
|---|---|
| Đệm tải, không mất việc | SQS |
| Một sự kiện, nhiều nơi nhận | SNS fan-out vào SQS |
| Định tuyến theo nội dung, nguồn AWS/SaaS | EventBridge |
| Dữ liệu dòng liên tục, nhiều consumer đọc lại | Kinesis Data Streams |
| Nhiều bước, trạng thái, bù lỗi | Step Functions |
| API serverless | API Gateway + Lambda |
| Giữ giao thức broker cũ | Amazon MQ |
| GraphQL, đồng bộ thời gian thực | AWS AppSync |

## SQS và Kinesis
| | SQS | Kinesis Data Streams |
|---|---|---|
| Sau khi đọc | Xoá | Giữ theo retention, đọc lại được |
| Nhiều consumer cùng dữ liệu | Không | Có |
| Thứ tự | FIFO theo group | Theo shard |

## Kiến trúc web serverless mẫu
CloudFront → S3 (trang tĩnh) và API Gateway → Lambda → DynamoDB, đăng nhập bằng Cognito, việc nặng đẩy vào SQS. Không có server để vá, scale theo tải, trả theo dùng.

## Đưa monolith sang loose coupling
1. Tách việc không cần trả kết quả ngay (email, báo cáo) qua queue.
2. Đưa session ra ElastiCache hoặc DynamoDB để scale ngang.
3. Phát domain event thay vì gọi chéo.
4. Tách dần từng dịch vụ, mỗi dịch vụ sở hữu dữ liệu của nó.

## Tính chịu lỗi
- Retry với **exponential backoff và jitter**.
- **Idempotency key** cho mọi thao tác ghi.
- DLQ ở mọi đường bất đồng bộ.
- Đặt trần (reserved concurrency, max concurrency của event source mapping) để tầng sau không bị dội.

## Ví dụ tính trần
Database chịu 100 kết nối, mỗi Lambda giữ 1 kết nối: đặt max concurrency cho nguồn SQS ở khoảng 80, hoặc đặt RDS Proxy phía trước.

## Ví dụ chọn nhanh
"Ảnh tải lên S3, cần tạo thumbnail, lúc cao điểm hàng nghìn ảnh mỗi phút, không được mất ảnh nào": S3 event → SQS → Lambda, kèm DLQ. Queue đệm đỉnh, Lambda tự scale, ảnh lỗi nằm lại để xử lý.

## Mẹo đề thi
- "Decouple" gần như luôn kéo theo SQS hoặc SNS.
- "Least operational overhead" ưu tiên dịch vụ managed, serverless.
- Đọc kỹ: thứ tự, trùng lặp, thời gian chạy, số consumer.

## Bẫy thường gặp
- Đặt ALB giữa hai tầng rồi cho là đã decouple: vẫn đồng bộ.
- Poll database liên tục thay vì phát event.
`,
      focus: [],
      adds: [],
      flows: [
        { label: 'Toàn luồng đặt hàng', path: ['user', 'apigw', 'fn-api', 'sns', 'q-kho', 'task-a', 'ddb'], ok: true, note: 'Mỗi mắt xích scale và lỗi độc lập.' },
      ],
    },
    {
      id: 'beanstalk',
      title: '10. AWS Elastic Beanstalk',
      body: `

## Đưa code, nhận môi trường chạy
Bạn tải lên mã nguồn hoặc container, **Elastic Beanstalk** tự dựng EC2, Auto Scaling, load balancer và theo dõi health trong account của bạn. Không có phí riêng cho Beanstalk, chỉ trả tài nguyên bên dưới.

Nền tảng hỗ trợ: Go, Java, .NET, Node.js, PHP, Python, Ruby và Docker. Chế độ **Standard** chạy trên EC2; chế độ **Cluster** chạy trên Amazon EKS. Đề thi chủ yếu nói tới kiểu Standard.

## Hai loại môi trường
| Môi trường | Việc | Cách nhận việc |
|---|---|---|
| Web server | Phục vụ HTTP | Qua load balancer |
| Worker | Việc chạy lâu (xử lý ảnh, gửi email) | Một daemon đọc **SQS** rồi POST vào app; có cron.yaml cho việc định kỳ |

Web đẩy việc vào queue, worker xử lý: đó là loose coupling có sẵn trong Beanstalk.

## Chính sách deploy
| Policy | Cách làm | Đánh đổi |
|---|---|---|
| All at once | Mọi máy cùng lúc | Nhanh nhất, **có gián đoạn** |
| Rolling | Từng batch | Giảm công suất khi deploy |
| Rolling with additional batch | Thêm một batch trước | Giữ đủ công suất, tốn thêm chút |
| Immutable | Bộ máy mới trong ASG mới | Lỗi thì bỏ máy mới, máy cũ nguyên vẹn |
| Traffic splitting | Máy mới nhận một phần traffic | Canary, **cần ALB** |

## Blue/green
Dựng môi trường thứ hai, deploy và thử, rồi **Swap environment URLs** (đổi CNAME). Database phải nằm **ngoài** vòng đời môi trường (RDS quản riêng), nếu không sẽ gắn chặt với một phía. Vì đổi qua DNS, đừng xoá môi trường cũ ngay khi client còn cache.

## Dễ nhầm với gì
| Nếu đề muốn | Chọn |
|---|---|
| Developer chỉ lo code web, vẫn chỉnh được EC2 bên dưới | Elastic Beanstalk |
| Mô tả mọi resource bằng template | CloudFormation |
| Code ngắn theo event, không có máy | Lambda |
| Container, điều phối chi tiết | ECS, EKS |

## AWS Proton
**AWS Proton** từng cho đội platform phát template hạ tầng chuẩn để developer tự triển khai. AWS đã **ngừng hỗ trợ dịch vụ này từ 07/10/2026** (đóng với khách mới từ 07/10/2025), dù danh sách dịch vụ của đề vẫn còn ghi tên. Đừng chọn nó cho thiết kế mới.

## Mẹo đề thi
- "Deploy web app nhanh, ít phải quản hạ tầng, không đổi code" → Beanstalk.
- "Không gián đoạn và rollback an toàn nhất" → immutable hoặc blue/green.
- "Thử bản mới trên 10% traffic" → traffic splitting.

## Bẫy thường gặp
- Chọn All at once khi đề yêu cầu không gián đoạn.
- Chạy việc 10 phút ngay trong request web thay vì worker environment.
`,
      focus: ['eb', 'eb-alb', 'eb-ec2'],
      adds: ['eb', 'eb-alb', 'eb-ec2'],
      flows: [
        { label: 'Người dùng vào môi trường web', path: ['user', 'eb-alb', 'eb-ec2'], ok: true, note: 'ALB và Auto Scaling do Beanstalk cấu hình.' },
        { label: 'Beanstalk deploy bản mới', path: ['eb', 'eb-ec2'], ok: true, note: 'Cách thay máy tuỳ deployment policy.' },
      ],
    },
    {
      id: 'containers-anywhere',
      title: '11. Container ngoài AWS: ECS Anywhere, EKS Anywhere, EKS Distro',
      body: `

## Vì sao cần
Có workload buộc phải chạy tại data center của bạn: dữ liệu không được ra ngoài, độ trễ tới thiết bị tại chỗ, hoặc đã đầu tư phần cứng. Câu hỏi then chốt: **control plane ở đâu** và **ai vận hành nó**.

## ECS Anywhere
Đăng ký server hoặc VM của bạn làm **external instance** trong ECS cluster (launch type EXTERNAL). Control plane vẫn là ECS **trong Region**; máy tại chỗ cần SSM Agent, ECS agent, một IAM role và đường mạng ra các endpoint của AWS.

Giới hạn đáng nhớ:
- **Không** có service load balancing và service discovery.
- Network mode chỉ bridge, host, none (**không** awsvpc).
- Không dùng capacity provider, không gắn EFS volume.

Vì vậy nó hợp với việc **xử lý dữ liệu, gọi ra ngoài**, kém hợp với web nhận traffic vào.

## Các lựa chọn Kubernetes
| | Control plane | Ai quản | Khi nào |
|---|---|---|---|
| Amazon EKS | Region | AWS | Chạy trên AWS |
| EKS Hybrid Nodes | Region | AWS | Node là máy của bạn, có kết nối ổn định về Region |
| EKS trên Outposts | Region hoặc Outposts | AWS | Muốn phần cứng do AWS quản đặt tại chỗ |
| **EKS Anywhere** | **Tại chỗ** | **Bạn** | Chạy được cả môi trường **air-gapped** |
| **EKS Distro** | Ở bất cứ đâu | Bạn, công cụ tuỳ chọn | Chỉ lấy bộ thành phần Kubernetes mà EKS dùng |

**EKS Anywhere** hỗ trợ VMware vSphere, bare metal, Nutanix, CloudStack, Snow; vòng đời cluster là việc của bạn, muốn được AWS hỗ trợ thì mua Enterprise Subscription.

**EKS Distro** là bản phân phối (etcd, API server, scheduler, CoreDNS...), không phải dịch vụ quản lý; triển khai bằng nó **không nằm trong AWS Support plan**.

## Ví dụ
Nhà máy không có internet, cần Kubernetes → EKS Anywhere. Công ty muốn chạy batch container trên server sẵn có, quản chung với ECS trên AWS, mạng tới AWS ổn định → ECS Anywhere.

## Mẹo đề thi
- "Cùng API và công cụ ECS cho máy on-premises" → ECS Anywhere.
- "Kubernetes on-premises, ngắt kết nối hoàn toàn" → EKS Anywhere.
- "Tự dựng cluster đúng phiên bản thành phần như EKS" → EKS Distro.

## Bẫy thường gặp
- Chọn ECS Anywhere cho môi trường air-gapped: control plane vẫn ở Region.
- Tưởng EKS Anywhere được AWS vận hành hộ như EKS.
- Đặt ELB trước task ECS Anywhere theo kiểu service load balancing.
`,
      focus: ['ecs-cp', 'ecs-ext', 'onprem', 'eks-any'],
      adds: ['ecs-cp', 'ecs-ext', 'onprem', 'eks-any'],
      flows: [
        { label: 'ECS điều phối máy tại chỗ', path: ['ecs-cp', 'ecs-ext'], ok: true, note: 'Agent trên external instance nhận task từ control plane trong Region.' },
        { label: 'EKS Anywhere chạy tại chỗ', path: ['onprem', 'eks-any'], ok: true, note: 'Cả control plane lẫn node đều ở data center.' },
        { label: 'Đặt service load balancer cho task', path: ['user', 'ecs-ext'], ok: false, note: 'ECS Anywhere không hỗ trợ service load balancing.' },
      ],
    },
  ],
  scenarios: [
    {
      id: 'worker-down',
      title: 'Dịch vụ xử lý đơn bị sập',
      question: 'Lambda xử lý đơn bị lỗi 2 giờ. Đơn có mất không?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [{ label: 'Xử lý ngay', path: ['user', 'apigw', 'fn-api', 'queue', 'fn-worker', 'ddb'], ok: true, note: 'Queue gần như rỗng.' }],
          explanation: 'Queue đóng vai trò bộ đệm.',
        },
        {
          label: 'Worker chết',
          failed: ['fn-worker'],
          flows: [
            { label: 'Vẫn nhận đơn', path: ['user', 'apigw', 'fn-api', 'queue'], ok: true, note: 'Message tích lại, giữ tối đa theo retention.' },
            { label: 'Chưa xử lý được', path: ['queue', 'fn-worker'], ok: false, note: 'Message trở lại queue.' },
          ],
          explanation: 'Khách vẫn đặt được. Cần alarm trên ApproximateAgeOfOldestMessage. Nếu lỗi làm mỗi message bị nhận quá maxReceiveCount thì nó sang DLQ, nhớ redrive sau khi sửa.',
        },
        {
          label: 'Nếu gọi đồng bộ, không có queue',
          failed: ['fn-worker', 'queue'],
          flows: [{ label: 'Đơn lỗi ngay', path: ['user', 'apigw', 'fn-api'], ok: false, note: 'API nhận được nhưng không có nơi giữ việc, khách nhận lỗi.' }],
          explanation: 'Không có bộ đệm thì lỗi của tầng sau thành lỗi của khách, và đơn mất nếu client không thử lại.',
        },
      ],
    },
    {
      id: 'short-visibility',
      title: 'Email bị gửi hai lần',
      question: 'Visibility timeout 30 giây nhưng xử lý mất 45 giây. Chuyện gì xảy ra?',
      steps: [
        {
          label: 'Consumer nhận message',
          failed: [],
          flows: [{ label: 'Lần nhận 1', path: ['q-email', 'fn-email'], ok: true, note: 'Message bị ẩn 30 giây.' }],
          explanation: 'Consumer đang làm việc.',
        },
        {
          label: 'Quá 30 giây',
          failed: [],
          flows: [{ label: 'Lần nhận 2 cùng message', path: ['q-email', 'fn-email'], ok: true, note: 'Một consumer khác gửi email lần nữa.' }],
          explanation: 'Sửa: tăng visibility timeout (với Lambda: ít nhất 6 lần function timeout) và làm consumer idempotent.',
        },
      ],
    },
    {
      id: 'one-subscriber-down',
      title: 'Một consumer trong fan-out bảo trì',
      question: 'Dịch vụ email tắt 3 giờ. Kho có bị ảnh hưởng không?',
      steps: [
        {
          label: 'Bình thường',
          failed: [],
          flows: [
            { label: 'Email', path: ['fn-api', 'sns', 'q-email', 'fn-email'], ok: true, note: 'Gửi ngay.' },
            { label: 'Kho', path: ['fn-api', 'sns', 'q-kho', 'task-a'], ok: true, note: 'Trừ kho.' },
          ],
          explanation: 'Mỗi consumer có queue riêng.',
        },
        {
          label: 'Email bảo trì',
          failed: ['fn-email'],
          flows: [
            { label: 'Message chờ trong queue', path: ['fn-api', 'sns', 'q-email'], ok: true, note: 'Không mất.' },
            { label: 'Kho vẫn chạy', path: ['fn-api', 'sns', 'q-kho', 'task-b'], ok: true, note: 'Không liên quan.' },
          ],
          explanation: 'Bật lại thì email được gửi bù. Nếu SNS đẩy thẳng vào dịch vụ email thì phải trông vào retry của SNS.',
        },
      ],
    },
  ],
  quiz: [
    {
      id: 'dec-q01',
      domain: 2,
      stem: 'Web tier gọi thẳng tầng xử lý ảnh; lúc cao điểm nhiều yêu cầu bị mất. Cần sửa ít vận hành nhất và không mất việc.',
      options: [
        'Đặt ALB trước tầng xử lý ảnh và tăng timeout của web tier',
        'Đưa công việc vào SQS và cho tầng xử lý scale theo backlog',
        'Tăng kích thước instance xử lý ảnh lên loại lớn nhất có thể',
        'Ghi công việc vào đĩa cục bộ của web server rồi đọc dần',
      ],
      answer: [1],
      why: [
        'Vẫn đồng bộ, quá tải vẫn rớt.',
        'Queue đệm đỉnh tải và giữ việc tới khi xử lý xong.',
        'Vẫn có trần và đắt.',
        'Instance chết là mất việc.',
      ],
    },
    {
      id: 'dec-q02',
      domain: 2,
      stem: 'Giao dịch của cùng một tài khoản phải xử lý đúng thứ tự và không trùng; nhiều tài khoản chạy song song được.',
      options: [
        'SQS FIFO với một MessageGroupId chung cho toàn hệ thống',
        'SQS standard với visibility timeout đặt ở mức tối đa',
        'SNS standard đẩy trực tiếp vào nhiều Lambda song song',
        'SQS FIFO với MessageGroupId là mã tài khoản khách hàng',
      ],
      answer: [3],
      why: [
        'Đúng thứ tự nhưng mất hết song song.',
        'Không đảm bảo thứ tự.',
        'Không đảm bảo thứ tự lẫn chống trùng.',
        'Thứ tự trong từng tài khoản, song song giữa các tài khoản.',
      ],
    },
    {
      id: 'dec-q03',
      domain: 2,
      stem: 'Một sự kiện đơn hàng phải tới ba hệ thống, mỗi hệ thống xử lý theo tốc độ riêng và không mất khi tạm dừng.',
      options: [
        'SNS topic với ba SQS queue đăng ký nhận cùng sự kiện',
        'Một SQS queue dùng chung cho cả ba hệ thống cùng đọc',
        'SNS topic gửi HTTP trực tiếp tới ba hệ thống tiêu thụ',
        'Producer gọi lần lượt API đồng bộ của từng hệ thống',
      ],
      answer: [0],
      why: [
        'Fan-out kèm bộ đệm riêng cho từng consumer.',
        'Mỗi message chỉ được một consumer lấy.',
        'Retry có hạn, hệ thống dừng lâu có thể mất.',
        'Gắn chặt producer với mọi consumer.',
      ],
    },
    {
      id: 'dec-q04',
      domain: 2,
      stem: 'Một số message hỏng được nhận lại liên tục, làm consumer tốn tài nguyên. Nên làm gì?',
      options: [
        'Tăng retention của queue lên 14 ngày để có thời gian xử lý',
        'Chuyển sang long polling để giảm số lần nhận message',
        'Cấu hình redrive policy đưa message lỗi vào dead-letter queue',
        'Giảm visibility timeout để message lỗi được thử lại nhanh hơn',
      ],
      answer: [2],
      why: [
        'Chỉ kéo dài vòng lặp.',
        'Không liên quan message hỏng.',
        'Sau maxReceiveCount message rời đường chính để điều tra.',
        'Làm lặp nhiều hơn.',
      ],
    },
    {
      id: 'dec-q05',
      domain: 3,
      stem: 'Mỗi file tải lên cần xử lý video mất 3 giờ CPU liên tục. Kiến trúc nào phù hợp nhất?',
      options: [
        'Lambda được gọi bởi S3 event, tăng memory lên 10.240 MB',
        'Gửi việc vào SQS, chạy task trên ECS Fargate để xử lý',
        'Step Functions Express gọi một chuỗi Lambda nối tiếp nhau',
        'API Gateway nhận file và xử lý trong integration timeout',
      ],
      answer: [1],
      why: [
        'Vượt xa timeout tối đa của một lần gọi Lambda.',
        'Container chạy lâu tuỳ ý, scale theo queue.',
        'Express giới hạn 5 phút.',
        'Timeout rất ngắn và payload nhỏ.',
      ],
    },
    {
      id: 'dec-q06',
      domain: 3,
      stem: 'Function phục vụ API đồng bộ bị cold start làm trễ vào giờ cao điểm đã biết trước. Cách xử lý?',
      options: [
        'Đặt provisioned concurrency theo lịch trước giờ cao điểm',
        'Đặt reserved concurrency bằng 0 rồi mở lại vào giờ cao điểm',
        'Tăng timeout của function lên mức tối đa được phép',
        'Chuyển lời gọi sang bất đồng bộ để client không phải chờ',
      ],
      answer: [0],
      why: [
        'Môi trường được khởi tạo sẵn, scale theo lịch được.',
        'Đặt 0 là chặn function.',
        'Timeout không ảnh hưởng cold start.',
        'API cần kết quả ngay.',
      ],
    },
    {
      id: 'dec-q07',
      domain: 2,
      stem: 'Hàng trăm Lambda đồng thời làm cạn kết nối Amazon Aurora. Giải pháp ít sửa code nhất?',
      options: [
        'Tăng memory của function để mỗi lần chạy ngắn hơn',
        'Mở kết nối mới ở mỗi lần gọi rồi đóng ngay sau đó',
        'Chuyển database sang một instance class lớn hơn nhiều',
        'Đặt Amazon RDS Proxy giữa Lambda và Aurora cluster',
      ],
      answer: [3],
      why: [
        'Không giới hạn số kết nối.',
        'Tăng chi phí thiết lập kết nối, vẫn cạn.',
        'Tốn kém và chỉ lùi trần.',
        'Proxy gộp và tái dùng kết nối, chỉ cần đổi endpoint.',
      ],
    },
    {
      id: 'dec-q08',
      domain: 3,
      stem: 'API công khai cần cấp quota khác nhau cho từng đối tác. Chọn gì?',
      options: [
        'HTTP API với JWT authorizer cho từng đối tác riêng biệt',
        'ALB trước Lambda cùng security group theo IP đối tác',
        'REST API với usage plan và API key cho từng đối tác',
        'CloudFront với geo restriction theo quốc gia đối tác',
      ],
      answer: [2],
      why: [
        'HTTP API không có usage plan.',
        'Không có quota theo khách.',
        'Usage plan đặt rate và quota cho mỗi key.',
        'Không phân biệt đối tác.',
      ],
    },
    {
      id: 'dec-q09',
      domain: 2,
      stem: 'Quy trình hoàn tiền nhiều bước, có chờ quản lý duyệt tới 5 ngày, cần xem lại lịch sử từng lần chạy.',
      options: [
        'Step Functions Express với một bước Wait dài 5 ngày',
        'Step Functions Standard dùng task token để chờ duyệt',
        'Một Lambda function ngủ và kiểm tra trạng thái định kỳ',
        'SQS với delay queue đặt 5 ngày cho message chờ duyệt',
      ],
      answer: [1],
      why: [
        'Express tối đa 5 phút.',
        'Chạy tới 1 năm, chờ callback và có lịch sử thực thi.',
        'Tốn tiền và vượt timeout.',
        'Delay tối đa 15 phút.',
      ],
    },
    {
      id: 'dec-q10',
      domain: 3,
      stem: 'Team muốn chạy container web mà không quản server, không có kinh nghiệm Kubernetes.',
      options: [
        'Amazon ECS chạy task trên AWS Fargate sau một ALB',
        'Amazon EKS với self-managed node group trên EC2',
        'Docker cài tay trên các EC2 trong Auto Scaling group',
        'AWS Lambda với một gói zip chứa toàn bộ Docker daemon',
      ],
      answer: [0],
      why: [
        'Serverless cho container và đơn giản nhất.',
        'Phải học Kubernetes và quản node.',
        'Vận hành nhiều nhất.',
        'Không chạy Docker daemon trong Lambda.',
      ],
    },
    {
      id: 'dec-q11',
      domain: 1,
      stem: 'Code trong ECS task cần đọc một bucket S3 với quyền tối thiểu. Gán quyền vào đâu?',
      options: [
        'Task execution role dùng chung cho mọi service trong cluster',
        'Instance profile của host EC2 đang chạy các task đó',
        'Access key lưu trong biến môi trường của task definition',
        'Task role khai báo trong task definition của service đó',
      ],
      answer: [3],
      why: [
        'Role này để ECS kéo image và ghi log.',
        'Mọi task trên host được hưởng chung, và Fargate không có host của bạn.',
        'Lộ bí mật và khó xoay vòng.',
        'Task role cấp credential tạm đúng cho code của task.',
      ],
    },
    {
      id: 'dec-q12',
      domain: 2,
      stem: 'Chọn HAI cách giúp consumer SQS tránh tác dụng phụ do xử lý trùng.',
      options: [
        'Ghi mã đơn bằng conditional write trước khi thực hiện tác vụ',
        'Bật long polling để mỗi message chỉ được trả về một lần',
        'Đặt visibility timeout dài hơn thời gian xử lý thực tế',
        'Giảm retention xuống 1 phút để message cũ tự biến mất',
        'Tăng số consumer để message được lấy đi thật nhanh',
      ],
      answer: [0, 2],
      why: [
        'Idempotency chặn thực hiện lại.',
        'Long polling không chống trùng.',
        'Tránh message hiện lại khi đang xử lý.',
        'Gây mất message.',
        'Không liên quan đến trùng lặp.',
      ],
    },
    {
      id: 'dec-q13',
      domain: 3,
      stem: 'Ứng dụng on-premises dùng broker qua AMQP và JMS. Cần chuyển lên AWS, không sửa code.',
      options: [
        'Viết lại sang Amazon SQS standard queue bằng AWS SDK',
        'Dùng Amazon SNS topic làm lớp thay thế cho broker cũ',
        'Dùng Amazon MQ với engine tương thích broker hiện tại',
        'Dùng EventBridge custom bus và rule cho từng hàng đợi',
      ],
      answer: [2],
      why: [
        'Phải đổi API.',
        'Không nói AMQP/JMS.',
        'Amazon MQ giữ giao thức chuẩn của broker.',
        'Phải đổi code.',
      ],
    },
    {
      id: 'dec-q14',
      domain: 2,
      stem: 'Môi trường web trên Elastic Beanstalk có ALB. Bản mới phải được thử bằng một phần nhỏ traffic thật và tự quay lại nếu health xấu. Chọn gì?',
      options: [
        'Deployment policy All at once rồi theo dõi health',
        'Deployment policy Traffic splitting',
        'Deployment policy Rolling với batch size 10%',
        'Deployment policy Immutable rồi xem log sau đó',
      ],
      answer: [1],
      why: [
        'Sai: mọi máy đổi cùng lúc, có gián đoạn.',
        'Đúng: máy mới nhận một tỷ lệ traffic, không khoẻ thì chuyển traffic về.',
        'Sai: batch là phần máy được thay, không cho đặt tỷ lệ traffic và thời gian đánh giá.',
        'Sai: toàn bộ traffic chuyển sang máy mới sau khi qua health check, không có canary.',
      ],
    },
    {
      id: 'dec-q15',
      domain: 2,
      stem: 'Nhà máy không có kết nối internet cần chạy Kubernetes tại chỗ trên VMware, dùng bản phân phối giống EKS và có thể mua hỗ trợ từ AWS. Chọn gì?',
      options: [
        'ECS Anywhere với external instance',
        'EKS Hybrid Nodes nối về control plane trong Region',
        'Amazon EKS Anywhere',
        'Amazon EKS Distro tự cài bằng công cụ riêng',
      ],
      answer: [2],
      why: [
        'Sai: cần control plane trong Region và không phải Kubernetes.',
        'Sai: cần kết nối ổn định tới Region.',
        'Đúng: chạy air-gapped trên vSphere, có Enterprise Subscription.',
        'Sai: tự dựng được nhưng không nằm trong AWS Support plan.',
      ],
    },
    {
      id: 'dec-q16',
      domain: 2,
      stem: 'Công ty muốn chạy task xử lý dữ liệu trên server đang có ở data center và quản chung bằng ECS. Máy kết nối ổn định tới AWS. Chọn gì?',
      options: [
        'AWS Fargate chạy trong data center của công ty',
        'Amazon EKS Distro trên các server đó',
        'AWS Elastic Beanstalk worker environment',
        'Amazon ECS Anywhere',
      ],
      answer: [3],
      why: [
        'Sai: Fargate chỉ chạy trên hạ tầng AWS.',
        'Sai: là Kubernetes tự quản, không quản bằng ECS.',
        'Sai: Beanstalk dựng tài nguyên trên AWS.',
        'Đúng: đăng ký server làm external instance của cluster.',
      ],
    },
    {
      id: 'dec-q17',
      domain: 2,
      stem: 'Một team muốn đóng gói ứng dụng Lambda bằng SAM template để các account khác trong organization tìm và deploy lại. Dùng gì?',
      options: [
        'AWS Serverless Application Repository',
        'Amazon ECR repository chia sẻ cho cả organization',
        'Lambda layer chứa toàn bộ template của ứng dụng',
        'Elastic Beanstalk application version dùng chung',
      ],
      answer: [0],
      why: [
        'Đúng: publish một lần rồi chia sẻ private cho organization.',
        'Sai: ECR chứa container image, không deploy cả ứng dụng serverless.',
        'Sai: layer chỉ chia sẻ thư viện và runtime cho function.',
        'Sai: dành cho ứng dụng chạy trong môi trường Beanstalk.',
      ],
    },
  ],
};
