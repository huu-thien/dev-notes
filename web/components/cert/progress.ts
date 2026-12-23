'use client';
import { useCallback, useEffect, useState } from 'react';

export interface ExamResult { at: string; correct: number; total: number; byDomain: Record<string, [number, number]> }
export interface ExamDraft { answers: Record<string, number[]>; flags: string[]; endsAt: number }

export interface Progress {
  lessons: string[];
  quiz: Record<string, { correct: number; total: number }>;
  exams: ExamResult[];
  draft?: ExamDraft;
}

const KEY = 'cert:aws-saa';
const EMPTY: Progress = { lessons: [], quiz: {}, exams: [] };

const read = (): Progress => {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return EMPTY;
  }
};

/** Tiến độ học, lưu trong localStorage. `ready` = false cho tới khi đọc xong ở client. */
export function useProgress() {
  const [progress, setProgress] = useState<Progress>(EMPTY);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setProgress(read());
    setReady(true);
  }, []);

  const update = useCallback((fn: (p: Progress) => Progress) => {
    const next = fn(read());
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* trình duyệt chặn lưu trữ: vẫn giữ trong phiên */
    }
    setProgress(next);
  }, []);

  return { progress, ready, update };
}

export const isCorrect = (answer: number[], picked: number[] = []) =>
  answer.length === picked.length && answer.every((a) => picked.includes(a));
