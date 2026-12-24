'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, ViewTransition, type CSSProperties, type ReactNode } from 'react';
import { scrollToTop } from './scrollTop';
import { HOME_COLOR, TOPICS, topicOf } from './topics';

const GIVE_UP = 10_000; // trang không tải được thì tắt thanh chờ
const SLIDE = 500; // thời gian page-in trong globals.css
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const slash = (p: string) => (p.endsWith('/') ? p : `${p}/`);
const here = () => slash(location.pathname.slice(BASE.length));

/** Trang cũ lùi ra sau, trang mới trượt đè lên. Hoạt cảnh nằm trong globals.css. */
export function PageView({ path, children }: { path: string; children: ReactNode }) {
  return (
    <ViewTransition key={path} enter="page-in" exit="page-out" default="none">
      <main className="min-w-0">{children}</main>
    </ViewTransition>
  );
}

/** Ghi lại phần trang đang nhìn thấy, để trang dài vẫn thu nhỏ quanh giữa màn hình. */
function measure() {
  const box = document.querySelector('main')!.getBoundingClientRect();
  const header = document.querySelector('.topbar')!.getBoundingClientRect().height;
  const { style } = document.documentElement;
  style.setProperty('--view-top', `${Math.max(0, header - box.top)}px`);
  style.setProperty('--view-bottom', `${Math.max(0, box.bottom - innerHeight)}px`);
  style.setProperty('--view-middle', `${(header + innerHeight) / 2 - box.top}px`);
}

/** Trả về hàm `go` để mở trang bằng code, và thanh chờ khi trang tải lâu. */
export function usePageTransition() {
  const router = useRouter();
  const path = usePathname();
  const [waiting, setWaiting] = useState<{ to: string; from: string } | null>(null);

  // Mở trang mới thì đọc từ đầu. Nút lùi của trình duyệt và link tới một mục (#) giữ cách cuộn riêng.
  // Giữ chỗ cuộn của trang cũ (Next đã tự nhảy về 0 trước đó) để trượt lên từ đấy.
  const from = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (from.current !== null && !location.hash) scrollToTop(from.current, SLIDE);
    from.current = null;
  }, [path]);
  useEffect(() => {
    const onBack = () => { from.current = null; };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);

  const start = useCallback((to: string) => { measure(); from.current = window.scrollY; setWaiting({ to, from: here() }); }, []);
  const go = useCallback((href: string) => { start(href); router.push(href); }, [router, start]);

  // <Link> tự chuyển trang, ở đây chỉ cần biết lúc nào bắt đầu.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.('a');
      const href = a?.getAttribute('href');
      if (!a || !href || a.getAttribute('target') || a.hasAttribute('download')) return;
      const url = new URL(href, location.href);
      const to = url.pathname.slice(BASE.length) || '/';
      if (url.origin !== location.origin || !url.pathname.startsWith(BASE) || !/^\/($|notes\/|certification\/)/.test(to)) return;
      if (slash(url.pathname) !== slash(location.pathname)) start(to);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [start]);

  // Chỉ tắt khi đã rời trang xuất phát: effect của lần trước có thể tới muộn, sau khi lần sau đã bắt đầu.
  useEffect(() => setWaiting((w) => (w && w.from !== slash(path) ? null : w)), [path]);
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setWaiting(null), GIVE_UP);
    return () => clearTimeout(t);
  }, [waiting]);

  const topic = waiting && topicOf(waiting.to);
  const bar = waiting && (
    <div key={waiting.to} className="waiting" role="status" aria-label="Đang mở trang" style={{ '--c': topic ? TOPICS[topic].color : HOME_COLOR } as CSSProperties} />
  );
  return { go, bar };
}
