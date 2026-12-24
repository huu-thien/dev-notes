'use client';
import type { CSSProperties } from 'react';
import { CHANNELS, type Mix } from './engine';
import { LABELS, STATIONS, TICKS, place, tuned } from './stations';

const vars = (v: Record<string, string | number>) => v as CSSProperties;

type Props = {
  mix: Mix; on: boolean; sleep: number;
  onPower: () => void; onSleep: () => void; onTune: (mix: Mix) => void; onMix: (mix: Mix) => void;
};

/** Chiếc radio gỗ, cũng là bảng điều khiển. */
export default function RadioSet({ mix, on, sleep, onPower, onSleep, onTune, onMix }: Props) {
  const { station, freq } = tuned(mix);
  const name = station?.name ?? 'Tự pha';
  return (
    <section className="radio" aria-label="Bảng điều khiển radio">
      <div className="cabinet" aria-hidden />
      <div className="grille" aria-hidden><span className="badge">Đêm Mưa</span></div>

      <div className="dial">
        <div className="readout">
          <span className="eye" aria-hidden key={freq}><i /></span>
          <p role="status"><b>{freq.toFixed(1)}</b><small>MHz</small><span>{on ? name : 'Đang tắt'}</span></p>
        </div>
        <div className="scale">
          <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden>
            {TICKS.map((f, i) => <path key={i} d={`M${place(f)} ${i % 10 ? (i % 5 ? 7 : 5) : 2}V10`} />)}
          </svg>
          {[88, 92, 96, 100, 104].map((f) => <span key={f} className="digits" style={vars({ left: `${place(f)}%` })} aria-hidden>{f}</span>)}
          <div role="group" aria-label="Chọn đài">
            {STATIONS.map((s) => (
              <button key={s.freq} className="station" style={vars({ left: `${place(s.freq)}%` })} aria-pressed={s === station} aria-label={`${s.name}, ${s.freq.toFixed(1)} MHz`} onClick={() => onTune(s.mix)}>
                {s.name}
              </button>
            ))}
          </div>
          <span className="needle" style={vars({ left: `${place(freq)}%` })} aria-hidden />
        </div>
      </div>

      <div className="knobs">
        <button className="knob big" onClick={onPower} aria-pressed={on} aria-label={on ? 'Tắt đài' : 'Bật đài'}>
          <span className="cap" style={vars({ '--turn': on ? '40deg' : '-40deg' })}><i /></span>
          <span className="name"><em className="jewel" aria-hidden />{on ? 'Tắt đài' : 'Bật đài'}</span>
        </button>
        <div className="mixer" role="group" aria-label="Âm lượng từng tiếng">
          {CHANNELS.map((c) => (
            <label key={c} className="knob" style={vars({ '--v': mix[c] })}>
              <span className="cap"><i /></span>
              <span className="name">{LABELS[c]}</span>
              <input type="range" min="0" max="1" step="0.05" value={mix[c]} aria-valuetext={`${Math.round(mix[c] * 100)}%`} onChange={(e) => onMix({ ...mix, [c]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
        <button className="knob big" onClick={onSleep} disabled={!on} aria-label={sleep ? `Hẹn giờ: tắt sau ${sleep} phút. Bấm để đổi` : 'Hẹn giờ tắt'}>
          <span className="cap" style={vars({ '--turn': `${[0, 15, 30, 60].indexOf(sleep) * 60 - 90}deg` })}><i /></span>
          <span className="name">{sleep ? `Tắt sau ${sleep}′` : 'Hẹn giờ'}</span>
        </button>
      </div>
    </section>
  );
}
