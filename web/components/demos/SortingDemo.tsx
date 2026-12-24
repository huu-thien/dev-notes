'use client';
import { useEffect, useMemo, useState } from 'react';

type Frame = { a: number[]; on: number[] };
const START = [38, 27, 43, 3, 9, 82, 10, 55, 21];

const ALGOS: Record<string, (a: number[], snap: (...on: number[]) => void) => void> = {
  Bubble(a, snap) {
    for (let end = a.length - 1; end > 0; end--)
      for (let i = 0; i < end; i++) {
        snap(i, i + 1);
        if (a[i] > a[i + 1]) { [a[i], a[i + 1]] = [a[i + 1], a[i]]; snap(i, i + 1); }
      }
  },
  Selection(a, snap) {
    for (let i = 0; i < a.length - 1; i++) {
      let min = i;
      for (let j = i + 1; j < a.length; j++) { snap(min, j); if (a[j] < a[min]) min = j; }
      [a[i], a[min]] = [a[min], a[i]];
      snap(i, min);
    }
  },
  Insertion(a, snap) {
    for (let i = 1; i < a.length; i++)
      for (let j = i; j > 0 && a[j - 1] > a[j]; j--) { [a[j - 1], a[j]] = [a[j], a[j - 1]]; snap(j - 1, j); }
  },
};

function frames(name: string): Frame[] {
  const a = [...START];
  const out: Frame[] = [{ a: [...a], on: [] }];
  ALGOS[name](a, (...on) => out.push({ a: [...a], on }));
  out.push({ a: [...a], on: [] });
  return out;
}

export default function SortingDemo() {
  const [name, setName] = useState('Bubble');
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const all = useMemo(() => frames(name), [name]);
  const last = all.length - 1;

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setI((x) => Math.min(x + 1, last)), 220);
    return () => clearInterval(timer);
  }, [playing, last]);
  useEffect(() => { if (i >= last) setPlaying(false); }, [i, last]);

  const { a, on } = all[i];
  return (
    <>
      <div className="demo-row">
        {Object.keys(ALGOS).map((n) => (
          <button key={n} className={n === name ? 'btn on' : 'btn'} onClick={() => { setName(n); setI(0); setPlaying(false); }}>{n}</button>
        ))}
      </div>
      <div className="demo-row">
        <button className="btn" onClick={() => { if (i >= last) setI(0); setPlaying(!playing); }}>{playing ? 'Dừng' : 'Chạy'}</button>
        <button className="btn" onClick={() => setI(i + 1)} disabled={playing || i >= last}>Bước tiếp</button>
        <button className="btn" onClick={() => { setI(0); setPlaying(false); }}>Làm lại</button>
        <span>Bước {i}/{last}</span>
      </div>
      <div className="bars">
        {a.map((v, n) => (
          <div key={n} className={on.includes(n) ? 'bar on' : 'bar'} style={{ height: `${(v / 82) * 100}%` }}>
            <span>{v}</span>
          </div>
        ))}
      </div>
    </>
  );
}
