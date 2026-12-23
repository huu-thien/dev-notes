'use client';
import { FileText, Search as SearchIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type Doc = { t: string; s: string; b: string };
type Indexed = Doc & { ft: string; fb: string };
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

export default function Search() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState(0);
  const [docs, setDocs] = useState<Indexed[]>([]);
  const loading = useRef(false);

  const show = async () => {
    setOpen(true);
    if (loading.current) return;
    loading.current = true;
    const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/search-index.json`);
    if (!res.ok) { loading.current = false; return; }
    const data: Doc[] = await res.json();
    setDocs(data.map((d) => ({ ...d, ft: fold(d.t), fb: fold(d.b) })));
  };

  const close = () => { setOpen(false); setQuery(''); setPicked(0); };
  const go = (slug: string) => { close(); router.push(`/notes/${slug}/`); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); show(); }
      if (e.key === 'Escape') close();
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
      .slice(0, 20);
  }, [query, docs]);

  return (
    <>
      <button className="search-trigger" onClick={show}>
        <SearchIcon size={15} /> <span>Tìm kiếm…</span> <kbd>Ctrl K</kbd>
      </button>
      {/* portal ra body: header có backdrop-filter nên sẽ nhốt phần tử fixed bên trong nó */}
      {open && createPortal(
        <div className="overlay search-overlay" onClick={close}>
          <div className="palette" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Tìm kiếm">
            <label>
              <SearchIcon size={18} />
              <input
                autoFocus
                placeholder="Tìm theo tiêu đề hoặc nội dung…"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPicked(0); }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setPicked((i) => Math.min(i + 1, results.length - 1)); }
                  if (e.key === 'ArrowUp') { e.preventDefault(); setPicked((i) => Math.max(i - 1, 0)); }
                  if (e.key === 'Enter' && results[picked]) go(results[picked].d.s);
                }}
              />
              <kbd>Esc</kbd>
            </label>
            <div className="palette-list">
              {results.map(({ d }, i) => (
                <button
                  key={d.s}
                  className={i === picked ? 'picked' : ''}
                  ref={i === picked ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                  onMouseMove={() => setPicked(i)}
                  onClick={() => go(d.s)}
                >
                  <FileText size={16} />
                  <span><b>{d.t}</b><small>{d.s.replace(/\//g, ' › ')}</small></span>
                </button>
              ))}
              {!results.length && <p>{!query ? 'Gõ để tìm trong toàn bộ ghi chú.' : docs.length ? 'Không tìm thấy.' : 'Đang tải…'}</p>}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
