// Thông tin chung của từng khoá. Tách khỏi nội dung để component ở client dùng được mà không kéo theo cả bài học.

export interface CourseMeta {
  id: string;
  /** Tên ngắn dùng trong breadcrumb và nút. */
  short: string;
  code: string;
  title: string;
  /** Phần được tô màu cuối tiêu đề. */
  accent: string;
  lead: string;
  /** Cách gọi nhóm câu hỏi của đề. */
  domainLabel: string;
  domainPrefix: string;
  domains: Record<number, { name: string; weight: number }>;
  minutes: number;
  examIntro: string;
  examNote: string;
  /** Trang ghi chú đọc thêm (đường dẫn trong content/). */
  reading?: { rel: string; label: string };
  /** Ghi công nguồn. */
  credit?: string;
}

export const AWS_SAA_META: CourseMeta = {
  id: 'aws-saa',
  short: 'AWS SAA',
  code: 'SAA-C03',
  title: 'AWS Solutions Architect',
  accent: 'Associate',
  lead: 'Lộ trình SAA-C03: học theo chặng, nhìn kiến trúc bằng sa bàn 3D, thử tình huống hỏng hóc rồi làm câu hỏi.',
  domainLabel: 'Domain',
  domainPrefix: 'D',
  domains: {
    1: { name: 'Design Secure Architectures', weight: 30 },
    2: { name: 'Design Resilient Architectures', weight: 26 },
    3: { name: 'Design High-Performing Architectures', weight: 24 },
    4: { name: 'Design Cost-Optimized Architectures', weight: 20 },
  },
  minutes: 130,
  examIntro: 'đúng tỷ trọng 4 domain',
  examNote: 'Đề thật chấm theo thang 100–1000, đậu từ 720. Điểm ở đây là tỷ lệ câu đúng, không quy đổi sang thang đó.',
  reading: { rel: '08-certification/aws-saa-study-pack/README.md', label: 'Tài liệu đọc thêm (bộ ghi chú AWS SAA)' },
};

export const ISTQB_CTFL_META: CourseMeta = {
  id: 'istqb-ctfl',
  short: 'ISTQB CTFL',
  code: 'CTFL v4.0.1',
  title: 'ISTQB Certified Tester',
  accent: 'Foundation Level',
  lead: 'Lộ trình theo syllabus CTFL v4.0.1: sáu chương, sa bàn 3D cho từng khái niệm, tình huống và câu hỏi.',
  domainLabel: 'Chương',
  domainPrefix: 'C',
  domains: {
    1: { name: 'Fundamentals of Testing', weight: 20 },
    2: { name: 'Testing Throughout the SDLC', weight: 15 },
    3: { name: 'Static Testing', weight: 10 },
    4: { name: 'Test Analysis and Design', weight: 27.5 },
    5: { name: 'Managing the Test Activities', weight: 22.5 },
    6: { name: 'Test Tools', weight: 5 },
  },
  minutes: 60,
  examIntro: 'phân bổ theo 6 chương. Thi thật bằng tiếng Anh không phải tiếng mẹ đẻ được cộng 25% thời gian',
  examNote: 'Đề thật 40 câu, đậu từ 26 câu đúng (65%). Đề ở đây tự soạn, không phải đề của ISTQB.',
  credit: 'Biên soạn theo Certified Tester Foundation Level Syllabus v4.0.1, bản quyền thuộc các tác giả và International Software Testing Qualifications Board (ISTQB®). Đây không phải tài liệu chính thức hay được ISTQB công nhận.',
};

export const KAFKA_CCDAK_META: CourseMeta = {
  id: 'kafka-ccdak',
  short: 'Kafka CCDAK',
  code: 'CCDAK',
  title: 'Apache Kafka',
  accent: 'Developer',
  lead: 'Lộ trình Kafka 4.x theo hướng chứng chỉ Confluent Certified Developer: xem message chạy qua broker và partition trên sa bàn 3D, thử tình huống hỏng hóc rồi làm câu hỏi.',
  domainLabel: 'Domain',
  domainPrefix: 'D',
  // Tỷ trọng theo blueprint 2020: bản công khai duy nhất tra được.
  domains: {
    1: { name: 'Application Design', weight: 40 },
    2: { name: 'Development', weight: 30 },
    3: { name: 'Deployment, Testing, Monitoring', weight: 30 },
  },
  minutes: 90,
  examIntro: 'chia theo ba domain của blueprint 2020',
  examNote: 'Đề tự soạn, không phải đề của Confluent. Điểm đậu chưa tra được: xem trang chứng chỉ chính thức.',
  reading: { rel: '06-architecture/kafka-study-pack/README.md', label: 'Tài liệu đọc thêm (bộ ghi chú Kafka)' },
  credit: 'Tỷ trọng domain lấy từ blueprint CCDAK năm 2020 và có thể đã cũ: hãy kiểm lại trên trang chứng chỉ của Confluent trước khi thi. Đây không phải tài liệu chính thức của Confluent hay Apache Software Foundation.',
};

export const META: Record<string, CourseMeta> = Object.fromEntries([AWS_SAA_META, ISTQB_CTFL_META, KAFKA_CCDAK_META].map((m) => [m.id, m]));
