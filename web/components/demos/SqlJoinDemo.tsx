'use client';
import { useState } from 'react';

const customers = [{ id: 1, name: 'An' }, { id: 2, name: 'Bình' }, { id: 3, name: 'Chi' }];
const orders = [
  { id: 101, customer_id: 1, total: 500 }, { id: 102, customer_id: 1, total: 300 },
  { id: 103, customer_id: 2, total: 200 }, { id: 104, customer_id: null, total: 900 },
];
const TYPES = ['INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS'] as const;
type Type = (typeof TYPES)[number];
type Row = { c?: (typeof customers)[number]; o?: (typeof orders)[number] };

function join(type: Type): Row[] {
  if (type === 'CROSS') return customers.flatMap((c) => orders.map((o) => ({ c, o })));
  const rows: Row[] = customers.flatMap((c) => orders.filter((o) => o.customer_id === c.id).map((o) => ({ c, o })));
  if (type === 'LEFT' || type === 'FULL')
    rows.push(...customers.filter((c) => !orders.some((o) => o.customer_id === c.id)).map((c) => ({ c })));
  if (type === 'RIGHT' || type === 'FULL')
    rows.push(...orders.filter((o) => !customers.some((c) => c.id === o.customer_id)).map((o) => ({ o })));
  return rows;
}

const Cell = ({ v }: { v: React.ReactNode }) => <td>{v ?? <span className="null">NULL</span>}</td>;

function Table({ title, head, rows }: { title: string; head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="box">
      <h5>{title}</h5>
      <div className="table-wrap">
        <table>
          <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <Cell key={j} v={v} />)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

export default function SqlJoinDemo() {
  const [type, setType] = useState<Type>('INNER');
  const rows = join(type);
  return (
    <>
      <div className="demo-row">
        {TYPES.map((t) => (
          <button key={t} className={t === type ? 'btn on' : 'btn'} onClick={() => setType(t)}>{t} JOIN</button>
        ))}
      </div>
      <div className="demo-grid">
        <Table title="customers" head={['id', 'name']} rows={customers.map((c) => [c.id, c.name])} />
        <Table title="orders" head={['id', 'customer_id', 'total']} rows={orders.map((o) => [o.id, o.customer_id, o.total])} />
      </div>
      <pre><code>{`SELECT c.name, o.id, o.total\nFROM customers c\n${type} JOIN orders o${type === 'CROSS' ? '' : ' ON o.customer_id = c.id'};`}</code></pre>
      <Table title={`KẾT QUẢ: ${rows.length} dòng`} head={['c.name', 'o.id', 'o.total']} rows={rows.map((r) => [r.c?.name, r.o?.id, r.o?.total])} />
    </>
  );
}
