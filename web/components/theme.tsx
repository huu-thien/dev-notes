'use client';
import { useSyncExternalStore } from 'react';

const subscribe = (cb: () => void) => {
  const observer = new MutationObserver(cb);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
};

export const useDarkMode = () =>
  useSyncExternalStore(subscribe, () => document.documentElement.classList.contains('dark'), () => false);

export function ThemeToggle() {
  const dark = useDarkMode();
  return (
    <button
      className="btn"
      aria-label="Đổi giao diện sáng/tối"
      onClick={() => {
        const next = !dark;
        document.documentElement.classList.toggle('dark', next);
        localStorage.setItem('theme', next ? 'dark' : 'light');
      }}
    >
      {dark ? '☀️' : '🌙'}
    </button>
  );
}
