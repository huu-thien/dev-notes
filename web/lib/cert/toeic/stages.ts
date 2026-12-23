// Bảy chặng TOEIC, mỗi chặng là một phần của đề thi.
import { lessons } from '../lessons';
import type { Stage } from '../types';
import part1 from './part1.md';
import part2 from './part2.md';
import part3 from './part3.md';
import part4 from './part4.md';
import part5 from './part5.md';
import part6 from './part6.md';
import part7 from './part7.md';
import { TOEIC_QUIZ } from './quiz';

const stage = (id: keyof typeof TOEIC_QUIZ, title: string, summary: string, text: string): Stage =>
  ({ id, title, summary, lessons: lessons(text), scenarios: [], quiz: TOEIC_QUIZ[id] });

export const TOEIC_STAGES: Record<string, Stage> = {
  part1: stage('part1', 'Part 1: tranh mô tả', 'Nhìn tranh rồi chọn câu mô tả đúng.', part1),
  part2: stage('part2', 'Part 2: hỏi đáp', 'Nhận dạng loại câu hỏi và loại đáp án sai.', part2),
  part3: stage('part3', 'Part 3: hội thoại', 'Đọc trước câu hỏi, nghe theo thứ tự thông tin, nhận ra cách diễn đạt lại.', part3),
  part4: stage('part4', 'Part 4: bài nói ngắn', 'Biết loại bài nói thì đoán được bố cục và chỗ nằm của đáp án.', part4),
  part5: stage('part5', 'Part 5: điền vào câu', 'Nhìn đáp án để biết loại câu, rồi mới quyết định có cần dịch hay không.', part5),
  part6: stage('part6', 'Part 6: điền vào đoạn văn', 'Ngữ pháp và từ vựng như Part 5, nhưng manh mối hay nằm ở câu bên cạnh.', part6),
  part7: stage('part7', 'Part 7: đọc hiểu', 'Đọc có mục đích: biết cần tìm gì trước khi đọc, và giữ đủ thời gian cho các bài cuối.', part7),
};
