'use client';
import { useEffect, useState } from 'react';

type Item = { id: string; text: string; level: number };

export default function Toc() {
  const [items, setItems] = useState<Item[]>([]);
  const [active, setActive] = useState('');

  useEffect(() => {
    const headings = [...document.querySelectorAll<HTMLElement>('.prose-note h2[id], .prose-note h3[id]')];
    setItems(headings.map((h) => ({
      id: h.id,
      text: (h.textContent ?? '').replace(/#$/, ''),
      level: h.tagName === 'H3' ? 3 : 2,
    })));
    const onScroll = () => {
      let current = headings[0]?.id ?? '';
      for (const h of headings) if (h.getBoundingClientRect().top < 120) current = h.id;
      setActive(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (items.length < 2) return null;
  return (
    <aside className="toc">
      <p>Trong bài này</p>
      <ul>
        {items.map((i) => (
          <li key={i.id}>
            <a href={`#${i.id}`} className={`lv${i.level}${i.id === active ? ' active' : ''}`}>{i.text}</a>
          </li>
        ))}
      </ul>
    </aside>
  );
}
