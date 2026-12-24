'use client';
import { useCallback, useEffect, useState } from 'react';

export interface ExamResult { at: string; correct: number; total: number; byDomain: Record<string, [number, number]> }
export interface ExamDraft { answers: Record<string, number[]>; flags: string[]; endsAt: number }

export interface Progress {
  lessons: string[];
  quiz: Record<string, { correct: number; total: number }>;
  exams: ExamResult[];
  /** Từ vựng đã thuộc. */
  words: string[];
  draft?: ExamDraft;
}

const EMPTY: Progress = { lessons: [], quiz: {}, exams: [], words: [] };

const read = (key: string): Progress => {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
  } catch {
    return EMPTY;
  }
};

/** Tiến độ học, lưu trong localStorage. `ready` = false cho tới khi đọc xong ở client. */
export function useProgress(courseId: string) {
  const key = `cert:${courseId}`;
  const [progress, setProgress] = useState<Progress>(EMPTY);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setProgress(read(key));
    setReady(true);
  }, [key]);

  const update = useCallback((fn: (p: Progress) => Progress) => {
    const next = fn(read(key));
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* trình duyệt chặn lưu trữ: vẫn giữ trong phiên */
    }
    setProgress(next);
  }, [key]);

  return { progress, ready, update };
}

export const isCorrect = (answer: number[], picked: number[] = []) =>
  answer.length === picked.length && answer.every((a) => picked.includes(a));
