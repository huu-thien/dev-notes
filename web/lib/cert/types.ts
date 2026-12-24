// Cấu trúc dữ liệu cho phần học chứng chỉ (lộ trình, khối 3D, kịch bản, câu hỏi).

export type NodeKind =
  | 'region' | 'vpc' | 'az' | 'subnet-public' | 'subnet-private'
  | 'internet' | 'user' | 'onprem' | 'igw' | 'nat' | 'alb' | 'ec2' | 'db' | 'endpoint' | 'service' | 'tgw' | 'route' | 'guard'
  | 'role' | 'key' | 'queue' | 'topic' | 'function' | 'container' | 'edge' | 'monitor' | 'files' | 'volume'
  /* vùng chứa thêm: account (AWS account/OU), group (nhóm logic: ASG, cluster...) */
  | 'account' | 'group';

/** Một khối trên sa bàn. Toạ độ: x sang phải, z về phía người xem. Đơn vị tuỳ ý (sa bàn khoảng -10..10). */
export interface SceneNode {
  id: string;
  kind: NodeKind;
  label: string;
  /** Tâm khối trên mặt sàn [x, z]. */
  at: [number, number];
  /** Kích thước mặt đáy [rộng, sâu]. Bắt buộc với vùng chứa (region, vpc, az, subnet). */
  size?: [number, number];
  /** Giải thích hiện khi người học bấm vào khối (markdown ngắn). */
  info: string;
}

/** Một luồng gói tin chạy qua các khối. */
export interface Flow {
  label: string;
  /** Danh sách id khối theo thứ tự đi qua. */
  path: string[];
  /** false: gói tin bị chặn tại khối cuối của path. */
  ok: boolean;
  note: string;
}

export interface Lesson {
  id: string;
  title: string;
  /** Markdown, hỗ trợ bảng GFM. */
  body: string;
  /** Khối được làm nổi trong bài này (rỗng = tất cả). */
  focus?: string[];
  /** Khối chỉ xuất hiện trên sa bàn ở bài này và các bài sau (id). */
  adds?: string[];
  flows?: Flow[];
}

export interface ScenarioStep {
  label: string;
  /** Khối bị hỏng hoặc bị gỡ ở trạng thái này. */
  failed?: string[];
  flows?: Flow[];
  explanation: string;
}

export interface Scenario {
  id: string;
  title: string;
  question: string;
  steps: ScenarioStep[];
}

/** Số domain (AWS) hoặc số chương (ISTQB); tên và trọng số nằm trong meta của khoá. */
export type Domain = number;

export interface Question {
  id: string;
  domain: Domain;
  stem: string;
  options: string[];
  /** Chỉ số (từ 0) của các đáp án đúng. */
  answer: number[];
  /** Giải thích cho từng lựa chọn, cùng thứ tự với options. */
  why: string[];
}

export interface Stage {
  id: string;
  title: string;
  summary: string;
  /** Toàn bộ khối của sa bàn. Bỏ trống: khoá không có 3D, trang chỉ gồm phần đọc. */
  nodes?: SceneNode[];
  lessons: Lesson[];
  scenarios: Scenario[];
  quiz: Question[];
}

export interface RoadmapItem {
  id: string;
  title: string;
  summary: string;
  domains: Domain[];
  ready: boolean;
}

/** Một từ vựng. `example` đặt từ đang học trong dấu *. */
export interface Word { en: string; pos: string; vi: string; example: string; translation: string }

export interface VocabTopic { id: string; title: string; note: string; words: Word[] }
