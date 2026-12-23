'use client';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

const KEY = 'cert:split';
const MIN = 28;
const MAX = 75;
const DEFAULT = 53;

/** Hai cột có thanh kéo ở giữa (chỉ trên màn hình rộng, dưới đó xếp chồng). Kéo, dùng phím mũi tên, bấm đúp để về mặc định. */
export default function Splitter({ left, right }: { left: ReactNode; right: ReactNode }) {
  const grid = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(DEFAULT);
  const [dragging, setDragging] = useState(false);

  const clamp = (v: number) => Math.min(MAX, Math.max(MIN, v));
  const save = (v: number) => {
    const next = clamp(v);
    setSplit(next);
    try {
      localStorage.setItem(KEY, String(next));
    } catch {
      /* trình duyệt chặn lưu trữ: chỉ giữ trong phiên */
    }
  };

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(KEY));
      if (saved) setSplit(clamp(saved));
    } catch {
      /* dùng mặc định */
    }
  }, []);

  const move = (e: PointerEvent) => {
    const box = grid.current?.getBoundingClientRect();
    if (dragging && box) save(((e.clientX - box.left) / box.width) * 100);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    save(split + (e.key === 'ArrowLeft' ? -3 : 3));
  };

  return (
    <div ref={grid} className={dragging ? 'stage-grid dragging' : 'stage-grid'} style={{ '--split': `${split}fr`, '--rest': `${100 - split}fr` } as CSSProperties}>
      {left}
      <div className="splitter" role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Kéo để đổi độ rộng hai cột"
        aria-valuenow={Math.round(split)} aria-valuemin={MIN} aria-valuemax={MAX} title="Kéo để đổi độ rộng, bấm đúp để về mặc định"
        onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDragging(true); }}
        onPointerMove={move} onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)}
        onDoubleClick={() => save(DEFAULT)} onKeyDown={keys} />
      {right}
    </div>
  );
}
