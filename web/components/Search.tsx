'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

type Doc = { t: string; s: string; b: string };
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

export default function Search() {
  const [query, setQuery] = useState('');
  const [docs, setDocs] = useState<(Doc & { ft: string; fb: string })[]>([]);
  const loading = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  const load = async () => {
    if (loading.current) return;
    loading.current = true;
    const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/search-index.json`);
    if (!res.ok) { loading.current = false; return; }
    const data: Doc[] = await res.json();
    setDocs(data.map((d) => ({ ...d, ft: fold(d.t), fb: fold(d.b) })));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); input.current?.focus(); }
      if (e.key === 'Escape') setQuery('');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const results = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return docs
      .map((d) => ({
        d,
        score: words.every((w) => d.ft.includes(w)) ? 2 : words.every((w) => d.ft.includes(w) || d.fb.includes(w)) ? 1 : 0,
      }))
      .filter((r) => r.score)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);
  }, [query, docs]);

  return (
    <div className="relative">
      <input
        ref={input}
        className="search"
        placeholder="Tìm kiếm (Ctrl+K)"
        value={query}
        onFocus={load}
        onChange={(e) => { load(); setQuery(e.target.value); }}
      />
      {query && (
        <div className="search-results">
          {results.map(({ d }) => (
            <Link key={d.s} href={`/notes/${d.s}/`} onClick={() => setQuery('')}>
              <b>{d.t}</b>
              <small>{d.s}</small>
            </Link>
          ))}
          {!results.length && <p>{docs.length ? 'Không tìm thấy' : 'Đang tải…'}</p>}
        </div>
      )}
    </div>
  );
}
