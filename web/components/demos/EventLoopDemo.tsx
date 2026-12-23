'use client';
import { useState } from 'react';

const CODE = [
  "console.log('1');",
  "setTimeout(() => console.log('2'), 0);",
  "Promise.resolve()",
  "  .then(() => console.log('3'))",
  "  .then(() => console.log('4'));",
  "console.log('5');",
];

type Step = { line: number; stack: string[]; micro: string[]; task: string[]; out: string; note: string };

const STEPS: Step[] = [
  { line: -1, stack: [], micro: [], task: [], out: '', note: 'Chưa chạy.' },
  { line: 0, stack: ['script', "log('1')"], micro: [], task: [], out: '1', note: 'Code đồng bộ chạy ngay trên call stack.' },
  { line: 1, stack: ['script', 'setTimeout'], micro: [], task: ['log 2'], out: '1', note: 'Đăng ký timer; hết hạn thì callback vào task queue.' },
  { line: 3, stack: ['script', 'then'], micro: ['log 3'], task: ['log 2'], out: '1', note: 'Promise đã resolve nên callback then vào thẳng microtask queue.' },
  { line: 5, stack: ['script', "log('5')"], micro: ['log 3'], task: ['log 2'], out: '1 5', note: 'Vẫn là code đồng bộ.' },
  { line: 3, stack: ["log('3')"], micro: ['log 4'], task: ['log 2'], out: '1 5 3', note: 'Stack rỗng: chạy microtask. then thứ nhất xong sinh ra microtask mới.' },
  { line: 4, stack: ["log('4')"], micro: [], task: ['log 2'], out: '1 5 3 4', note: 'Microtask mới cũng được chạy trước khi sang task.' },
  { line: 1, stack: ["log('2')"], micro: [], task: [], out: '1 5 3 4 2', note: 'Microtask rỗng: event loop lấy một task.' },
];

const Box = ({ title, items }: { title: string; items: string[] }) => (
  <div className="box">
    <h5>{title}</h5>
    {items.map((x, i) => <span className="chip" key={i}>{x}</span>)}
  </div>
);

export default function EventLoopDemo() {
  const [i, setI] = useState(0);
  const s = STEPS[i];
  return (
    <>
      <div className="demo-row">
        <button className="btn" onClick={() => setI(i - 1)} disabled={i === 0}>← Lùi</button>
        <button className="btn on" onClick={() => setI(i + 1)} disabled={i === STEPS.length - 1}>Bước tiếp →</button>
        <button className="btn" onClick={() => setI(0)}>Làm lại</button>
        <span>Bước {i}/{STEPS.length - 1}</span>
      </div>
      <pre><code>{CODE.map((c, n) => <span key={n} className={n === s.line ? 'line on' : 'line'}>{c}</span>)}</code></pre>
      <p><b>{s.note}</b></p>
      <div className="demo-grid">
        <Box title="CALL STACK (đáy → đỉnh)" items={s.stack} />
        <Box title="MICROTASK QUEUE" items={s.micro} />
        <Box title="TASK QUEUE" items={s.task} />
        <Box title="CONSOLE" items={s.out ? s.out.split(' ') : []} />
      </div>
    </>
  );
}
