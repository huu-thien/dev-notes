'use client';
import { Moon, Sun } from 'lucide-react';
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
      className="icon-btn"
      aria-label="Đổi giao diện sáng/tối"
      onClick={() => {
        const next = !dark;
        document.documentElement.classList.toggle('dark', next);
        localStorage.setItem('theme', next ? 'dark' : 'light');
      }}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
