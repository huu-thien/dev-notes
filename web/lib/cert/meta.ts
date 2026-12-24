// Thông tin chung của từng khoá. Tách khỏi nội dung để component ở client dùng được mà không kéo theo cả bài học.

export interface CourseMeta {
  /** Khoá không có sa bàn 3D, chỉ có phần đọc và câu hỏi. */
  flat?: boolean;
  id: string;
  /** Tên ngắn dùng trong breadcrumb và nút. */
  short: string;
  code: string;
  title: string;
  /** Phần được tô màu cuối tiêu đề. */
  accent: string;
  lead: string;
  /** Một câu giới thiệu trên card ở trang chủ. */
  blurb: string;
  /** Cách gọi nhóm câu hỏi của đề. */
  domainLabel: string;
  domainPrefix: string;
  domains: Record<number, { name: string; weight: number }>;
  /** Thi thử tính giờ. Khoá không có đề thì bỏ trống. */
  examInfo?: { minutes: number; intro: string; note: string };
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
  blurb: 'Từ IAM, VPC tới lưu trữ, mở rộng và chịu lỗi. Xem kiến trúc trên sa bàn 3D rồi thử cho nó hỏng.',
  lead: 'Lộ trình SAA-C03: học theo từng part, nhìn kiến trúc bằng sa bàn 3D, thử tình huống hỏng hóc rồi làm câu hỏi.',
  domainLabel: 'Domain',
  domainPrefix: 'D',
  domains: {
    1: { name: 'Design Secure Architectures', weight: 30 },
    2: { name: 'Design Resilient Architectures', weight: 26 },
    3: { name: 'Design High-Performing Architectures', weight: 24 },
    4: { name: 'Design Cost-Optimized Architectures', weight: 20 },
  },
  examInfo: {
    minutes: 130,
    intro: 'đúng tỷ trọng 4 domain',
    note: 'Đề thật chấm theo thang 100–1000, đậu từ 720. Điểm ở đây là tỷ lệ câu đúng, không quy đổi sang thang đó.',
  },
  reading: { rel: '07-devops-cloud/aws/README.md', label: 'Tài liệu đọc thêm (bộ ghi chú AWS)' },
};

export const ISTQB_CTFL_META: CourseMeta = {
  id: 'istqb-ctfl',
  short: 'ISTQB CTFL',
  code: 'CTFL v4.0.1',
  title: 'ISTQB Certified Tester',
  accent: 'Foundation Level',
  flat: true,
  blurb: 'Sáu chương bám syllabus, hiểu qua tình huống đi làm thay vì học thuộc định nghĩa.',
  lead: 'Lộ trình theo syllabus CTFL v4.0.1: sáu chương, mỗi chương gồm bài đọc, tình huống thực tế và câu hỏi.',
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
  examInfo: {
    minutes: 60,
    intro: 'phân bổ theo 6 chương. Thi thật bằng tiếng Anh không phải tiếng mẹ đẻ được cộng 25% thời gian',
    note: 'Đề thật 40 câu, đậu từ 26 câu đúng (65%). Đề ở đây tự soạn, không phải đề của ISTQB.',
  },
  credit: 'Biên soạn theo Certified Tester Foundation Level Syllabus v4.0.1, bản quyền thuộc các tác giả và International Software Testing Qualifications Board (ISTQB®). Đây không phải tài liệu chính thức hay được ISTQB công nhận.',
};

export const KAFKA_CCDAK_META: CourseMeta = {
  id: 'kafka-ccdak',
  short: 'Kafka CCDAK',
  code: 'CCDAK',
  title: 'Apache Kafka',
  accent: 'Developer',
  blurb: 'Theo một message từ producer tới consumer, sao cho không mất, không trùng.',
  lead: 'Lộ trình Kafka 4.x theo hướng chứng chỉ Confluent Certified Developer: xem message chạy qua broker và partition trên sa bàn 3D, thử tình huống hỏng hóc rồi làm câu hỏi.',
  domainLabel: 'Domain',
  domainPrefix: 'D',
  // Tỷ trọng theo blueprint 2020: bản công khai duy nhất tra được.
  domains: {
    1: { name: 'Application Design', weight: 40 },
    2: { name: 'Development', weight: 30 },
    3: { name: 'Deployment, Testing, Monitoring', weight: 30 },
  },
  examInfo: {
    minutes: 90,
    intro: 'chia theo ba domain của blueprint 2020',
    note: 'Đề tự soạn, không phải đề của Confluent. Điểm đậu chưa tra được: xem trang chứng chỉ chính thức.',
  },
  reading: { rel: '06-architecture/kafka-study-pack/README.md', label: 'Tài liệu đọc thêm (bộ ghi chú Kafka)' },
  credit: 'Tỷ trọng domain lấy từ blueprint CCDAK năm 2020 và có thể đã cũ: hãy kiểm lại trên trang chứng chỉ của Confluent trước khi thi. Đây không phải tài liệu chính thức của Confluent hay Apache Software Foundation.',
};

export const TOEIC_META: CourseMeta = {
  id: 'toeic',
  flat: true,
  short: 'TOEIC',
  code: 'TOEIC L&R',
  title: 'TOEIC Listening & Reading',
  accent: '',
  blurb: 'Bảy part, mỗi part một cách làm: nhận ra dạng câu, tránh bẫy, nhớ từ vựng hay gặp.',
  lead: 'Bảy phần của đề TOEIC Listening & Reading: cách nhận dạng từng dạng câu, mẹo làm bài, ngữ pháp, rồi làm câu hỏi và học từ vựng theo chủ đề.',
  domainLabel: 'Phần',
  domainPrefix: 'P',
  // Tỷ trọng theo số câu của đề thật: 100 câu nghe và 100 câu đọc.
  domains: {
    1: { name: 'Tranh mô tả', weight: 3 },
    2: { name: 'Hỏi đáp', weight: 12.5 },
    3: { name: 'Hội thoại', weight: 19.5 },
    4: { name: 'Bài nói ngắn', weight: 15 },
    5: { name: 'Điền vào câu', weight: 15 },
    6: { name: 'Điền vào đoạn văn', weight: 8 },
    7: { name: 'Đọc hiểu', weight: 27 },
  },
  credit: 'Nội dung biên soạn từ tài liệu luyện TOEIC của trung tâm Study4 và ghi chú cá nhân. Đây không phải tài liệu chính thức của ETS hay TOEIC Program.',
};

export const META: Record<string, CourseMeta> = Object.fromEntries([AWS_SAA_META, ISTQB_CTFL_META, KAFKA_CCDAK_META, TOEIC_META].map((m) => [m.id, m]));

/** Tên part bỏ số thứ tự ở đầu. */
export const partName = (title: string) => title.replace(/^\d+\.\s*/, '');

/** Tên kèm số part. TOEIC có sẵn "Part 5: ..." trong tên nên không thêm lần nữa. */
export const partLabel = (index: number, title: string) =>
  /^Part \d/.test(partName(title)) ? partName(title) : `Part ${index + 1}: ${partName(title)}`;
