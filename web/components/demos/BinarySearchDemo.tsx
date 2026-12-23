'use client';
import { useState } from 'react';

const DATA = [2, 5, 8, 12, 16, 23, 38, 45, 56, 72, 91];

function trace(x: number) {
  const steps: { l: number; r: number; m: number }[] = [];
  let l = 0, r = DATA.length - 1;
  while (l <= r) {
    const m = (l + r) >> 1;
    steps.push({ l, r, m });
    if (DATA[m] === x) break;
    if (DATA[m] < x) l = m + 1;
    else r = m - 1;
  }
  return steps;
}

export default function BinarySearchDemo() {
  const [target, setTarget] = useState(23);
  const [i, setI] = useState(0);
  const steps = trace(target);
  const s = steps[i];
  const found = DATA[s.m] === target;
  const done = i === steps.length - 1;

  return (
    <>
      <div className="demo-row">
        Tìm:
        {[23, 2, 91, 40].map((t) => (
          <button key={t} className={t === target ? 'btn on' : 'btn'} onClick={() => { setTarget(t); setI(0); }}>{t}</button>
        ))}
      </div>
      <div className="demo-row">
        {DATA.map((v, n) => (
          <span key={n} className={n === s.m ? 'cell mid' : n < s.l || n > s.r ? 'cell out' : 'cell'}>{v}</span>
        ))}
      </div>
      <p>
        <b>Bước {i + 1}:</b> l={s.l}, r={s.r}, m={s.m} → a[m]={DATA[s.m]}{' '}
        {found ? 'bằng đích, tìm thấy.' : DATA[s.m] < target ? 'nhỏ hơn đích, bỏ nửa trái.' : 'lớn hơn đích, bỏ nửa phải.'}
        {done && !found ? ' Hết khoảng tìm: không có.' : ''}
      </p>
      <div className="demo-row" style={{ marginBottom: 0 }}>
        <button className="btn on" onClick={() => setI(i + 1)} disabled={done}>Bước tiếp →</button>
        <button className="btn" onClick={() => setI(0)}>Làm lại</button>
      </div>
    </>
  );
}
