'use client';
import EventLoopDemo from './EventLoopDemo';
import SqlJoinDemo from './SqlJoinDemo';
import KafkaDemo from './KafkaDemo';

const DEMOS: Record<string, () => React.ReactNode> = {
  'event-loop': EventLoopDemo,
  'sql-join': SqlJoinDemo,
  'kafka-partition': KafkaDemo,
};

export default function Demo({ name }: { name: string }) {
  const Component = DEMOS[name];
  return Component ? <div className="demo"><Component /></div> : <p>Chưa có demo “{name}”.</p>;
}
