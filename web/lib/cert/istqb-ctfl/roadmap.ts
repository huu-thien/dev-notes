// Lộ trình theo sáu chương của syllabus CTFL v4.0.1.
import type { RoadmapItem } from '../types';

export const ROADMAP: RoadmapItem[] = [
  { id: 'fundamentals', title: '1. Fundamentals of Testing: nền tảng', summary: 'Testing là gì và vì sao cần, bảy nguyên tắc, hoạt động test, testware, vai trò, kỹ năng và whole team approach.', domains: [1], ready: true },
  { id: 'sdlc', title: '2. Testing trong vòng đời phát triển', summary: 'SDLC, shift left, DevOps, test level, test type, confirmation và regression testing, maintenance testing.', domains: [2], ready: true },
  { id: 'static', title: '3. Static Testing và review', summary: 'Static testing so với dynamic testing, feedback sớm, quy trình review, vai trò và loại review.', domains: [3], ready: true },
  { id: 'techniques', title: '4. Phân tích và thiết kế test', summary: 'EP, BVA, decision table, state transition, coverage, exploratory, checklist, acceptance criteria và ATDD.', domains: [4], ready: true },
  { id: 'management', title: '5. Quản lý hoạt động test', summary: 'Test plan, ước lượng, ưu tiên, test pyramid, risk, monitoring, report, configuration và defect management.', domains: [5], ready: true },
  { id: 'tools', title: '6. Công cụ test', summary: 'Nhóm công cụ hỗ trợ testing, lợi ích và rủi ro của test automation.', domains: [6], ready: true },
];
