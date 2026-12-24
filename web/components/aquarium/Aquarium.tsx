'use client';
import { ArrowLeft, Camera, Clapperboard, Cookie, Eye, EyeOff, Fish, Lamp, LampDesk, Maximize, Music, Palette, SprayCan, Volume2, VolumeX } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { drift, FRESH, load, store, type Saved } from './save';
import Sheet, { type SheetId } from './Sheet';
import { driftMusic, waterSound } from './sound';
import { createTank, type Tank } from './tank';
import { clockTime, FOODS, MOMENTS, THEMES, type Counts, type FoodId, type MomentId } from './themes';
import './aquarium.css';

const hunger = (fed: number) => (fed > 0.65 ? 'Cá no' : fed > 0.3 ? 'Cá hơi đói' : 'Cá đói');
const glass = (dirt: number) => (dirt < 0.25 ? 'Kính sạch' : dirt < 0.55 ? 'Kính bám rêu' : 'Kính mờ rêu');
const foods = Object.keys(FOODS) as FoodId[], moments = Object.keys(MOMENTS) as MomentId[];

export default function Aquarium() {
  const root = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), tag = useRef<HTMLDivElement>(null), sponge = useRef<HTMLDivElement>(null);
  const tank = useRef<Tank | null>(null);
  const care = useRef({ fed: FRESH.fed, dirt: FRESH.dirt });
  const off = useRef<{ water?: () => void; music?: () => void }>({});
  const [cfg, setCfg] = useState<Saved>(FRESH);
  const [ready, setReady] = useState(false);
  const [swap, setSwap] = useState(true); // đang che màn hình để đổi cảnh
  const [failed, setFailed] = useState(false);
  const [state, setState] = useState<{ fed: number; dirt: number }>(FRESH);
  const [picked, setPicked] = useState<{ name: string; about: string } | null>(null);
  const [sheet, setSheet] = useState<SheetId | null>(null);
  const [tray, setTray] = useState<'food' | 'moment' | null>(null);
  const [food, setFood] = useState<FoodId>('flake');
  const [sound, setSound] = useState({ water: false, music: false });
  const [bare, setBare] = useState(false);
  const [toast, setToast] = useState('');
  const [hour, setHour] = useState(12);

  const { theme, room, lamp, bright, auto } = cfg;
  const counts: Counts = cfg.fish[theme] ?? THEMES[theme].fish;
  const time = cfg.time === 'auto' ? clockTime(hour) : cfg.time;
  const change = useCallback((c: Partial<Saved>) => setCfg((s) => ({ ...s, ...c })), []);

  useEffect(() => {
    const covered = document.querySelectorAll('.topbar, .sidebar, .side-handle'), sounds = off.current;
    covered.forEach((el) => el.setAttribute('inert', ''));
    return () => {
      covered.forEach((el) => el.removeAttribute('inert'));
      sounds.water?.();
      sounds.music?.();
    };
  }, []);

  // Dựng bể một lần, sau khi đọc được dữ liệu đã lưu
  useEffect(() => {
    const s = load(), hourNow = new Date().getHours();
    Object.assign(care.current, { fed: s.fed, dirt: s.dirt });
    /* eslint-disable react-hooks/set-state-in-effect */
    setCfg(s);
    setHour(hourNow);
    setState({ fed: s.fed, dirt: s.dirt });
    try {
      tank.current = createTank(box.current!, { room: s.room, time: s.time === 'auto' ? clockTime(hourNow) : s.time, lamp: s.lamp, bright: s.bright }, {
        tag: tag.current!, sponge: sponge.current!, care: care.current, onPick: setPicked,
        onClean: () => { setState({ ...care.current }); setToast('Kính sạch rồi, nước trong hẳn'); },
      });
    } catch {
      setFailed(true);
      setSwap(false);
      return;
    }
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    return () => { tank.current?.dispose(); tank.current = null; };
  }, []);

  // Đổi kiểu bể: che màn hình, dựng cảnh mới, rồi mở ra
  const latest = useRef(counts), shown = useRef<string>('');
  useEffect(() => { latest.current = counts; });
  useEffect(() => {
    if (!ready) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSwap(true);
    const t = setTimeout(() => {
      shown.current = JSON.stringify(latest.current);
      tank.current?.setTheme(theme, latest.current);
      setSwap(false);
    }, 340);
    return () => clearTimeout(t);
  }, [ready, theme]);
  const fishKey = JSON.stringify(counts);
  useEffect(() => {
    if (!ready || !shown.current || shown.current === fishKey || swap) return;
    shown.current = fishKey;
    tank.current?.setCounts(latest.current);
  }, [ready, fishKey, swap]);
  useEffect(() => { if (ready) tank.current?.setLook({ room, time, lamp, bright }); }, [ready, room, time, lamp, bright]);
  useEffect(() => { tank.current?.setFood(food); }, [ready, food]);

  // Thời gian trôi: cá đói dần, rêu mọc dần, ghi lại để lần sau mở ra vẫn là bể này
  useEffect(() => {
    if (!ready) return;
    let last = Date.now();
    const save = () => {
      const now = Date.now();
      Object.assign(care.current, drift(care.current, now - last));
      last = now;
      store({ ...cfg, ...care.current, at: now });
    };
    save();
    const t = setInterval(() => { save(); setState({ ...care.current }); setHour(new Date().getHours()); }, 3000);
    addEventListener('pagehide', save);
    return () => { clearInterval(t); removeEventListener('pagehide', save); save(); };
  }, [ready, cfg]);

  useEffect(() => {
    if (!ready || !auto || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (!document.hidden) tank.current?.play(moments[Math.floor(Math.random() * moments.length)]); }, 150e3);
    return () => clearInterval(t);
  }, [ready, auto]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2600); return () => clearTimeout(t); }, [toast]);

  const toggle = (kind: 'water' | 'music') => {
    const on = off.current[kind];
    if (on) { on(); off.current[kind] = undefined; } else off.current[kind] = kind === 'water' ? waterSound() : driftMusic();
    setSound((s) => ({ ...s, [kind]: !on }));
  };
  const show = (id: SheetId) => { setTray(null); setSheet((s) => (s === id ? null : id)); };
  const lift = (id: 'food' | 'moment') => { setSheet(null); setTray((t) => (t === id ? null : id)); };
  const photo = async () => {
    const shot = await tank.current?.photo();
    if (!shot) return setToast('Chưa chụp được, thử lại nhé');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(shot);
    a.download = `be-ca-${theme}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setToast('Đã tải ảnh về máy');
  };
  const full = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.().catch(() => setToast('Trình duyệt không cho mở toàn màn hình')); };
  const play = (m: MomentId) => { setTray(null); tank.current?.play(m); };

  const keys: Record<string, () => void> = {
    f: () => tank.current?.feed(), b: () => tank.current?.clean(), t: () => show('design'), c: () => show('fish'), k: () => lift('moment'),
    l: () => change({ lamp: !lamp }), p: () => void photo(), m: () => toggle('music'), h: () => setBare((x) => !x),
    escape: () => { setBare(false); setSheet(null); setTray(null); },
  };
  const press = useRef(keys);
  useEffect(() => { press.current = keys; });
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || (e.target as HTMLElement).closest?.('input, textarea, [contenteditable]')) return;
      press.current[e.key.toLowerCase()]?.();
    };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, []);

  const age = ready ? Math.floor((cfg.at - cfg.born) / 864e5) + 1 : 1;
  return (
    <div ref={root} className={`tank-room${sheet ? ' with-sheet' : ''}${bare ? ' bare' : ''}`}>
      <h1 className="sr-only">Bể cá nhỏ</h1>
      <div className="tank-view" ref={box} role="img" aria-label={`Bể cá kiểu ${THEMES[theme].name}: ${THEMES[theme].note}`} />
      <div className="fish-tag" ref={tag} role="status">
        {picked && <p key={picked.name}><b>{picked.name}</b>{picked.about}</p>}
      </div>
      <div className="sponge" ref={sponge} hidden><i /></div>
      <div className={swap ? 'veil on' : 'veil'} aria-hidden>{THEMES[theme].name}</div>
      {failed && <p className="tank-failed">Trình duyệt này chưa bật WebGL nên bể cá không hiện được.</p>}

      <div className="tank-ui" inert={bare}>
        <div className="tank-top">
          <Link href="/" className="tank-back"><ArrowLeft size={16} aria-hidden /> Dev Notes</Link>
          <p className="tank-state"><b>Ngày {age}</b><span data-warn={state.fed <= 0.3 || undefined}>{hunger(state.fed)}</span><span data-warn={state.dirt >= 0.25 || undefined}>{glass(state.dirt)}</span></p>
        </div>
        <div className="tank-tools" role="group" aria-label="Tiện ích">
          <button onClick={() => toggle('music')} aria-pressed={sound.music} title="Nhạc nền (M)" aria-label="Nhạc nền"><Music size={18} aria-hidden /></button>
          <button onClick={() => toggle('water')} aria-pressed={sound.water} title="Tiếng nước" aria-label="Tiếng nước">{sound.water ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}</button>
          <button onClick={() => void photo()} title="Chụp ảnh (P)" aria-label="Chụp ảnh"><Camera size={18} aria-hidden /></button>
          <button onClick={full} title="Toàn màn hình" aria-label="Toàn màn hình"><Maximize size={18} aria-hidden /></button>
          <button onClick={() => { setBare(true); setSheet(null); setTray(null); }} title="Ẩn nút (H)" aria-label="Ẩn nút"><EyeOff size={18} aria-hidden /></button>
        </div>

        {tray === 'food' && (
          <div className="tray" role="group" aria-label="Chọn thức ăn">
            {foods.map((id) => <button key={id} aria-pressed={food === id} onClick={() => setFood(id)}><b>{FOODS[id].name}</b><span>{FOODS[id].note}</span></button>)}
            <button className="tray-go" onClick={() => tank.current?.feed()}>Rắc thức ăn</button>
            <p>Hoặc bấm thẳng vào mặt nước để rắc đúng chỗ.</p>
          </div>
        )}
        {tray === 'moment' && (
          <div className="tray tray-moment" role="group" aria-label="Khoảnh khắc">
            {moments.map((id) => <button key={id} onClick={() => play(id)}><b>{MOMENTS[id]}</b></button>)}
            <label><input type="checkbox" checked={auto} onChange={(e) => change({ auto: e.target.checked })} /> Thỉnh thoảng cá tự diễn</label>
          </div>
        )}
        {sheet && <Sheet open={sheet} cfg={cfg} counts={counts} onChange={change} onClose={() => setSheet(null)}
          onCounts={(c) => setCfg((s) => { const fish = { ...s.fish }; if (c) fish[s.theme] = c; else delete fish[s.theme]; return { ...s, fish }; })} />}

        <div className="tank-bar" role="group" aria-label="Chăm bể cá">
          <button onClick={() => lift('food')} aria-expanded={tray === 'food'}><Cookie size={20} aria-hidden /> Cho ăn</button>
          <button onClick={() => tank.current?.clean()} title="Lau kính, thay nước (B)"><SprayCan size={20} aria-hidden /> Dọn bể</button>
          <button onClick={() => show('fish')} aria-expanded={sheet === 'fish'}><Fish size={20} aria-hidden /> Đàn cá</button>
          <button onClick={() => show('design')} aria-expanded={sheet === 'design'}><Palette size={20} aria-hidden /> Trang trí</button>
          <button onClick={() => lift('moment')} aria-expanded={tray === 'moment'}><Clapperboard size={20} aria-hidden /> Diễn</button>
          <button onClick={() => change({ lamp: !lamp })} aria-pressed={lamp}>{lamp ? <LampDesk size={20} aria-hidden /> : <Lamp size={20} aria-hidden />} Đèn</button>
        </div>
      </div>
      {bare && <button className="tank-show" onClick={() => setBare(false)} aria-label="Hiện nút" title="Hiện nút (H)"><Eye size={18} aria-hidden /></button>}
      <p className="toast" role="status">{toast && <span key={toast}>{toast}</span>}</p>
    </div>
  );
}
