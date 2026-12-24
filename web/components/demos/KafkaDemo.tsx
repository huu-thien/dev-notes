'use client';
import { useState } from 'react';
import { partitionFor } from '@/lib/murmur2';

const KEYS = ['order-1', 'order-2', 'order-3', 'order-4', 'order-5'];

export default function KafkaDemo() {
  const [partitions, setPartitions] = useState(3);
  const [consumers, setConsumers] = useState(2);
  const [sent, setSent] = useState<string[]>([]);
  const [custom, setCustom] = useState('');

  const send = (key: string) => key && setSent((s) => [...s, key]);
  const logs = Array.from({ length: partitions }, () => [] as string[]);
  sent.forEach((k) => logs[partitionFor(k, partitions)].push(k));
  // Chia partition theo kiểu range cho một topic.
  const owned = Array.from({ length: consumers }, () => [] as number[]);
  const base = Math.floor(partitions / consumers), extra = partitions % consumers;
  let next = 0;
  owned.forEach((list, i) => {
    for (let n = 0; n < base + (i < extra ? 1 : 0); n++) list.push(next++);
  });

  const stepper = (label: string, value: number, set: (n: number) => void) => (
    <span className="demo-row" style={{ margin: 0 }}>
      {label}
      <button className="btn" onClick={() => set(value - 1)} disabled={value <= 1}>−</button>
      <b>{value}</b>
      <button className="btn" onClick={() => set(value + 1)} disabled={value >= 8}>+</button>
    </span>
  );

  return (
    <>
      <div className="demo-row">
        {stepper('Partition', partitions, setPartitions)}
        {stepper('Consumer', consumers, setConsumers)}
      </div>
      <div className="demo-row">
        Gửi:
        {KEYS.map((k) => <button key={k} className="btn" onClick={() => send(k)}>{k}</button>)}
        <form className="demo-row" style={{ margin: 0 }} onSubmit={(e) => { e.preventDefault(); send(custom.trim()); }}>
          <input className="search" placeholder="key khác" value={custom} onChange={(e) => setCustom(e.target.value)} />
          <button className="btn">Gửi</button>
        </form>
        <button className="btn" onClick={() => setSent([])}>Xoá</button>
      </div>
      <div className="demo-grid">
        {logs.map((log, p) => (
          <div className="box" key={p}>
            <h5>PARTITION {p}</h5>
            {log.map((k, offset) => <span className="chip" key={offset}>{offset}: {k}</span>)}
          </div>
        ))}
      </div>
      <h5 style={{ marginTop: '.75rem' }}><b>Consumer group</b></h5>
      <div className="demo-grid">
        {owned.map((list, i) => (
          <div className="box" key={i}>
            <h5>CONSUMER {i + 1}</h5>
            {list.length ? list.map((p) => <span className="chip" key={p}>P{p}</span>) : <span className="null">ngồi không</span>}
          </div>
        ))}
      </div>
      <p>Đổi số partition để thấy record được phân lại (mô phỏng như thể gửi lại từ đầu; Kafka thật không di chuyển record cũ).</p>
    </>
  );
}
