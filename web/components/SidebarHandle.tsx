'use client';
import { useEffect, useState, type KeyboardEvent, type PointerEvent } from 'react';

export const SIDEBAR_KEY = 'sidebar:width';
const MIN = 220;
const MAX = 480;
const DEFAULT = 296;

const clamp = (v: number) => Math.round(Math.min(MAX, Math.max(MIN, v)));

/** Thanh kéo ở mép sidebar. Kéo, dùng phím mũi tên, bấm đúp để về mặc định. Độ rộng đã lưu được gắn sẵn trong <head>. */
export default function SidebarHandle() {
  const [width, setWidth] = useState(DEFAULT);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const now = parseInt(document.documentElement.style.getPropertyValue('--side'), 10);
    if (now) setWidth(clamp(now));
  }, []);

  const save = (v: number) => {
    const next = clamp(v);
    setWidth(next);
    document.documentElement.style.setProperty('--side', `${next}px`);
    try { localStorage.setItem(SIDEBAR_KEY, String(next)); } catch { /* trình duyệt chặn lưu trữ: chỉ giữ trong phiên */ }
  };
  const move = (e: PointerEvent) => { if (dragging) save(e.clientX); };
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    save(width + (e.key === 'ArrowLeft' ? -16 : 16));
  };

  return (
    <div className={dragging ? 'side-handle on' : 'side-handle'} role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Kéo để đổi độ rộng mục lục"
      aria-valuenow={width} aria-valuemin={MIN} aria-valuemax={MAX} title="Kéo để đổi độ rộng, bấm đúp để về mặc định"
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDragging(true); }}
      onPointerMove={move} onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)}
      onDoubleClick={() => save(DEFAULT)} onKeyDown={keys} />
  );
}
