'use client';
import { Minus, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { portraits, SPECIES } from './fish';
import type { Saved } from './save';
import { CROWD, ROOMS, THEMES, TIMES, type Counts, type RoomId, type ThemeId, type TimeId } from './themes';

export type SheetId = 'design' | 'fish';
type Props = { open: SheetId; cfg: Saved; counts: Counts; onChange: (c: Partial<Saved>) => void; onCounts: (c: Counts | null) => void; onClose: () => void };

const ids = <T extends string>(o: Record<T, unknown>) => Object.keys(o) as T[];

export default function Sheet({ open, cfg, counts, onChange, onCounts, onClose }: Props) {
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { head.current?.focus(); }, [open]);
  return (
    <aside className="sheet" aria-labelledby="sheet-title">
      <header>
        <h2 id="sheet-title" ref={head} tabIndex={-1}>{open === 'design' ? 'Trang trí' : 'Đàn cá'}</h2>
        <button className="sheet-x" onClick={onClose} aria-label="Đóng"><X size={18} aria-hidden /></button>
      </header>
      <div className="sheet-body">{open === 'design' ? <Design cfg={cfg} onChange={onChange} /> : <Farm cfg={cfg} counts={counts} onCounts={onCounts} />}</div>
    </aside>
  );
}

function Design({ cfg, onChange }: Pick<Props, 'cfg' | 'onChange'>) {
  return (
    <>
      <h3>Kiểu bể</h3>
      <div className="themes">
        {ids<ThemeId>(THEMES).map((id) => (
          <button key={id} aria-pressed={cfg.theme === id} onClick={() => onChange({ theme: id })}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/aquarium/${id}.webp`} alt="" width={320} height={190} loading="lazy" />
            <b>{THEMES[id].name}</b><span>{THEMES[id].note}</span>
          </button>
        ))}
      </div>
      <h3>Căn phòng</h3>
      <div className="rooms">
        {ids<RoomId>(ROOMS).map((id) => (
          <button key={id} aria-pressed={cfg.room === id} onClick={() => onChange({ room: id })}>
            <i className={`wall wall-${ROOMS[id].pat}`} style={{ background: ROOMS[id].wall, borderBottomColor: ROOMS[id].wood }} />{ROOMS[id].name}
          </button>
        ))}
      </div>
      <h3>Giờ trong ngày</h3>
      <div className="times">
        <button aria-pressed={cfg.time === 'auto'} onClick={() => onChange({ time: 'auto' })}>Giờ thật</button>
        {ids<TimeId>(TIMES).map((id) => <button key={id} aria-pressed={cfg.time === id} onClick={() => onChange({ time: id })}>{TIMES[id].name}</button>)}
      </div>
      <h3><label htmlFor="bright">Độ sáng đèn bể</label></h3>
      <input id="bright" type="range" min={0.5} max={1.4} step={0.05} value={cfg.bright} disabled={!cfg.lamp} onChange={(e) => onChange({ bright: +e.target.value })} />
      {!cfg.lamp && <p className="sheet-note">Đèn đang tắt. Bật đèn để chỉnh độ sáng.</p>}
    </>
  );
}

function Farm({ cfg, counts, onCounts }: Pick<Props, 'cfg' | 'counts' | 'onCounts'>) {
  const [shots, setShots] = useState<Record<string, string>>({});
  useEffect(() => { const t = setTimeout(() => setShots(portraits()), 60); return () => clearTimeout(t); }, []);
  const sea = !!THEMES[cfg.theme].sea, total = Object.values(counts).reduce((a, b) => a + b, 0);
  const put = (id: string, n: number) => onCounts({ ...counts, [id]: Math.max(0, n) });
  return (
    <>
      <p className="sheet-note">{THEMES[cfg.theme].name} là bể nước {sea ? 'mặn' : 'ngọt'}, đang có {total}/{CROWD} con. Mỗi kiểu bể có đàn cá riêng.</p>
      <ul className="farm">
        {SPECIES.filter((s) => !!s.sea === sea).map((s) => {
          const n = counts[s.id] ?? 0;
          return (
            <li key={s.id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {shots[s.id] ? <img src={shots[s.id]} alt="" width={88} height={52} /> : <i />}
              <div><b>{s.name}</b><span>{s.about}</span></div>
              <div className="count">
                <button onClick={() => put(s.id, n - 1)} disabled={!n} aria-label={`Bớt ${s.name}`}><Minus size={15} aria-hidden /></button>
                <output aria-label={`Số ${s.name}`}>{n}</output>
                <button onClick={() => put(s.id, n + 1)} disabled={total >= CROWD} aria-label={`Thêm ${s.name}`}><Plus size={15} aria-hidden /></button>
              </div>
            </li>
          );
        })}
      </ul>
      {cfg.fish[cfg.theme] && <button className="sheet-reset" onClick={() => onCounts(null)}>Trả về đàn cá ban đầu</button>}
    </>
  );
}
