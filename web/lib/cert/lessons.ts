// Bài học của các khoá không có sa bàn 3D được viết trong file markdown, mỗi bài mở đầu bằng "=== id | tiêu đề".
import type { Lesson } from './types';

export function lessons(text: string): Lesson[] {
  const parts = text.replace(/\r\n/g, '\n').split(/^=== (\S+) \| (.+)$/m);
  const out: Lesson[] = [];
  for (let i = 1; i < parts.length; i += 3) out.push({ id: parts[i], title: parts[i + 1].trim(), body: parts[i + 2].trim() });
  return out;
}
