'use client';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { CHANNELS, Engine, type Mix } from './engine';
import { CatArt, CoffeeArt, LampArt, ShelfArt } from './props';
import RadioSet from './RadioSet';
import RainWindow from './RainWindow';
import { STATIONS } from './stations';
import './radio.css';

const SLEEP = [0, 15, 30, 60];

const loadMix = (): Mix => {
  try {
    return { ...STATIONS[0].mix, ...JSON.parse(localStorage.getItem('radio:mix') ?? '{}') };
  } catch {
    return { ...STATIONS[0].mix };
  }
};

export default function RainRadio() {
  const [mix, setMix] = useState<Mix>(STATIONS[0].mix);
  const [on, setOn] = useState(false);
  const [sleep, setSleep] = useState(0);
  const [lamp, setLamp] = useState(true);
  const [awake, setAwake] = useState(false);
  const engine = useRef<Engine | null>(null);
  const flash = useRef(0);
  const catTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    // localStorage chỉ có ở trình duyệt, đọc sau khi hydrate để HTML tĩnh không lệch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMix(loadMix());
    // Căn phòng phủ kín màn hình, nên phím Tab không được lạc vào header và mục lục nằm bên dưới.
    const covered = document.querySelectorAll('.topbar, .sidebar, .side-handle');
    covered.forEach((el) => el.setAttribute('inert', ''));
    return () => {
      covered.forEach((el) => el.removeAttribute('inert'));
      engine.current?.close();
      engine.current = null;
      clearTimeout(catTimer.current);
    };
  }, []);

  const stop = () => {
    engine.current?.close();
    engine.current = null;
    setOn(false);
    setSleep(0);
  };

  const power = () => {
    if (on) return stop();
    engine.current = new Engine({ ...mix }, () => (flash.current = 1));
    setOn(true);
  };

  const apply = (next: Mix) => {
    setMix(next);
    localStorage.setItem('radio:mix', JSON.stringify(next));
    for (const c of CHANNELS) engine.current?.set(c, next[c]);
  };

  const tune = (next: Mix) => {
    engine.current?.tune();
    apply({ ...next });
  };

  const timer = () => {
    const next = SLEEP[(SLEEP.indexOf(sleep) + 1) % SLEEP.length];
    setSleep(next);
    engine.current?.sleep(next, stop);
  };

  const pet = () => {
    engine.current?.meow();
    setAwake(true);
    clearTimeout(catTimer.current);
    catTimer.current = setTimeout(() => setAwake(false), 2200);
  };

  return (
    <div className={`radio-room${lamp ? ' lit' : ''}${on ? ' on' : ''}`}>
      <h1 className="sr-only">Đài radio đêm mưa</h1>
      <div className="stage">
        <div className="wall" aria-hidden />
        <div className="opening">
          <span className="shutter left" aria-hidden /><span className="shutter right" aria-hidden />
          <div className="window">
            <RainWindow amount={mix.rain} lamp={lamp} flash={flash} />
            <span className="mullions" aria-hidden />
          </div>
          <span className="sill" aria-hidden />
        </div>
        <div className="glow" aria-hidden />
        <div className="desk" aria-hidden />

        <button className="lamp" onClick={() => setLamp(!lamp)} aria-label={lamp ? 'Tắt đèn' : 'Bật đèn'} aria-pressed={lamp}><LampArt /></button>
        <div className="shelf" aria-hidden><ShelfArt /></div>

        <div className="set">
          <button className={awake ? 'cat awake' : 'cat'} onClick={pet} aria-label="Vuốt con mèo">
            <CatArt />
            {awake ? <span className="meo" aria-hidden>meo!</span> : <span className="zzz" aria-hidden><i>z</i><i>z</i><i>z</i></span>}
          </button>
          <RadioSet mix={mix} on={on} sleep={sleep} onPower={power} onSleep={timer} onTune={tune} onMix={apply} />
        </div>

        <div className="coffee" aria-hidden><CoffeeArt /></div>
        <div className="thunderlight" aria-hidden />
      </div>
      <Link href="/" className="radio-back"><ArrowLeft size={16} aria-hidden /> Dev Notes</Link>
    </div>
  );
}
