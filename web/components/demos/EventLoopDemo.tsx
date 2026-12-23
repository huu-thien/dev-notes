'use client';
import { useState } from 'react';

const BASIC_CODE = [
  "console.log('1');",
  "setTimeout(() => console.log('2'), 0);",
  "Promise.resolve()",
  "  .then(() => console.log('3'))",
  "  .then(() => console.log('4'));",
  "console.log('5');",
];

type Step = { line: number; stack: string[]; micro: string[]; task: string[]; out: string; note: string };

const BASIC_STEPS: Step[] = [
  { line: -1, stack: [], micro: [], task: [], out: '', note: 'Chưa chạy.' },
  { line: 0, stack: ['script', "log('1')"], micro: [], task: [], out: '1', note: 'Code đồng bộ chạy ngay trên call stack.' },
  { line: 1, stack: ['script', 'setTimeout'], micro: [], task: ['log 2'], out: '1', note: 'Đăng ký timer; hết hạn thì callback vào task queue.' },
  { line: 3, stack: ['script', 'then'], micro: ['log 3'], task: ['log 2'], out: '1', note: 'Promise đã resolve nên callback then vào thẳng microtask queue.' },
  { line: 5, stack: ['script', "log('5')"], micro: ['log 3'], task: ['log 2'], out: '1 5', note: 'Vẫn là code đồng bộ.' },
  { line: 3, stack: ["log('3')"], micro: ['log 4'], task: ['log 2'], out: '1 5 3', note: 'Stack rỗng: chạy microtask. then thứ nhất xong sinh ra microtask mới.' },
  { line: 4, stack: ["log('4')"], micro: [], task: ['log 2'], out: '1 5 3 4', note: 'Microtask mới cũng được chạy trước khi sang task.' },
  { line: 1, stack: ["log('2')"], micro: [], task: [], out: '1 5 3 4 2', note: 'Microtask rỗng: event loop lấy một task.' },
];

const AWAIT_CODE = [
  "async function load() {",
  "  console.log('A');",
  "  await null;",
  "  console.log('C');",
  "}",
  "setTimeout(() => console.log('D'), 0);",
  "load();",
  "console.log('B');",
];

const AWAIT_STEPS: Step[] = [
  { line: -1, stack: [], micro: [], task: [], out: '', note: 'Chưa chạy.' },
  { line: 5, stack: ['script', 'setTimeout'], micro: [], task: ['log D'], out: '', note: 'Đăng ký timer trước.' },
  { line: 1, stack: ['script', 'load', "log('A')"], micro: [], task: ['log D'], out: 'A', note: 'Phần trước await chạy đồng bộ.' },
  { line: 2, stack: ['script', 'load'], micro: ['load (tiếp)'], task: ['log D'], out: 'A', note: 'await tạm dừng load; phần còn lại thành microtask.' },
  { line: 7, stack: ['script', "log('B')"], micro: ['load (tiếp)'], task: ['log D'], out: 'A B', note: 'load đã rời stack, script chạy tiếp.' },
  { line: 3, stack: ['load', "log('C')"], micro: [], task: ['log D'], out: 'A B C', note: 'Stack rỗng: load được khôi phục từ microtask.' },
  { line: 5, stack: ["log('D')"], micro: [], task: [], out: 'A B C D', note: 'Cuối cùng mới đến timer.' },
];

const NODE_CODE = [
  "fs.readFile(__filename, () => {",
  "  setTimeout(() => console.log('timeout'), 0);",
  "  setImmediate(() => console.log('immediate'));",
  "  process.nextTick(() => console.log('tick'));",
  "  Promise.resolve().then(() => console.log('promise'));",
  "});",
];

const NODE_STEPS: Step[] = [
  { line: -1, stack: [], micro: [], task: [], out: '', note: 'Chưa chạy.' },
  { line: 0, stack: ['script', 'readFile'], micro: [], task: [], out: '', note: 'libuv đọc file trên thread pool.' },
  { line: 0, stack: ['callback I/O'], micro: [], task: [], out: '', note: 'Phase poll: file đọc xong, callback chạy.' },
  { line: 1, stack: ['callback I/O'], micro: [], task: ['timers: timeout'], out: '', note: 'Timer chờ phase timers của vòng sau.' },
  { line: 2, stack: ['callback I/O'], micro: [], task: ['check: immediate', 'timers: timeout'], out: '', note: 'setImmediate vào queue của phase check.' },
  { line: 4, stack: ['callback I/O'], micro: ['nextTick: tick', 'promise'], task: ['check: immediate', 'timers: timeout'], out: '', note: 'nextTick và promise có queue riêng, chạy ngay sau callback.' },
  { line: 3, stack: ["log('tick')"], micro: ['promise'], task: ['check: immediate', 'timers: timeout'], out: 'tick', note: 'nextTick chạy trước.' },
  { line: 4, stack: ["log('promise')"], micro: [], task: ['check: immediate', 'timers: timeout'], out: 'tick promise', note: 'Rồi đến promise.' },
  { line: 2, stack: ["log('immediate')"], micro: [], task: ['timers: timeout'], out: 'tick promise immediate', note: 'Sau poll là check.' },
  { line: 1, stack: ["log('timeout')"], micro: [], task: [], out: 'tick promise immediate timeout', note: 'Vòng mới: phase timers.' },
];

const SCENARIOS = [
  { name: 'Promise và setTimeout', code: BASIC_CODE, steps: BASIC_STEPS },
  { name: 'async / await', code: AWAIT_CODE, steps: AWAIT_STEPS },
  { name: 'Node.js: callback I/O', code: NODE_CODE, steps: NODE_STEPS },
];

const Box = ({ title, items }: { title: string; items: string[] }) => (
  <div className="box">
    <h5>{title}</h5>
    {items.map((x, i) => <span className="chip" key={i}>{x}</span>)}
  </div>
);

export default function EventLoopDemo() {
  const [which, setWhich] = useState(0);
  const [i, setI] = useState(0);
  const { code, steps } = SCENARIOS[which];
  const s = steps[i];
  return (
    <>
      <div className="demo-row">
        {SCENARIOS.map((x, n) => (
          <button key={x.name} className={n === which ? 'btn on' : 'btn'} onClick={() => { setWhich(n); setI(0); }}>{x.name}</button>
        ))}
      </div>
      <div className="demo-row">
        <button className="btn" onClick={() => setI(i - 1)} disabled={i === 0}>← Lùi</button>
        <button className="btn on" onClick={() => setI(i + 1)} disabled={i === steps.length - 1}>Bước tiếp →</button>
        <button className="btn" onClick={() => setI(0)}>Làm lại</button>
        <span>Bước {i}/{steps.length - 1}</span>
      </div>
      <pre><code>{code.map((c, n) => <span key={n} className={n === s.line ? 'line on' : 'line'}>{c}</span>)}</code></pre>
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
