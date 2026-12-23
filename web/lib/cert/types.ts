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
  focus: string[];
  /** Khối chỉ xuất hiện trên sa bàn ở bài này và các bài sau (id). */
  adds: string[];
  flows: Flow[];
}

export interface ScenarioStep {
  label: string;
  /** Khối bị hỏng hoặc bị gỡ ở trạng thái này. */
  failed: string[];
  flows: Flow[];
  explanation: string;
}

export interface Scenario {
  id: string;
  title: string;
  question: string;
  steps: ScenarioStep[];
}

export type Domain = 1 | 2 | 3 | 4;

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
  /** Toàn bộ khối của sa bàn. */
  nodes: SceneNode[];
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

export const DOMAINS: Record<Domain, { name: string; weight: number }> = {
  1: { name: 'Design Secure Architectures', weight: 30 },
  2: { name: 'Design Resilient Architectures', weight: 26 },
  3: { name: 'Design High-Performing Architectures', weight: 24 },
  4: { name: 'Design Cost-Optimized Architectures', weight: 20 },
};
