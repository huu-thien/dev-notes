/** Tiếng máy lọc rì rì và bọt nước, tổng hợp bằng Web Audio. Trả về hàm tắt. */
export function waterSound() {
  const ctx = new AudioContext();
  const out = ctx.createGain();
  out.gain.setValueAtTime(0, ctx.currentTime);
  out.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 1.2);
  out.connect(ctx.destination);

  const buf = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate), data = buf.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < data.length; i++) data[i] = (brown = (brown + (Math.random() * 2 - 1) * 0.05) * 0.985) * 1.6;
  const hum = ctx.createBufferSource(), low = ctx.createBiquadFilter(), level = ctx.createGain();
  hum.buffer = buf;
  hum.loop = true;
  low.type = 'lowpass';
  low.frequency.value = 420;
  level.gain.value = 0.5;
  hum.connect(low).connect(level).connect(out);
  hum.start();

  const blip = () => {
    const t = ctx.currentTime + Math.random() * 0.1, o = ctx.createOscillator(), g = ctx.createGain(), f = 350 + Math.random() * 650;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * (1.5 + Math.random()), t + 0.07);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.03 + Math.random() * 0.06, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.1);
  };
  const timer = setInterval(() => { if (Math.random() < 0.7) blip(); }, 110);
  return () => { clearInterval(timer); void ctx.close(); };
}

/** Nhạc nền tự chơi: hợp âm ngân dài và vài nốt chuông ngẫu nhiên trong thang ngũ cung, không lặp lại. */
export function driftMusic() {
  const ctx = new AudioContext();
  const out = ctx.createGain(), echo = ctx.createDelay(2), back = ctx.createGain(), soft = ctx.createBiquadFilter();
  out.gain.setValueAtTime(0, ctx.currentTime);
  out.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 2);
  echo.delayTime.value = 0.62;
  back.gain.value = 0.42;
  soft.type = 'lowpass';
  soft.frequency.value = 1900;
  soft.connect(out);
  soft.connect(echo).connect(back).connect(echo);
  back.connect(out);
  out.connect(ctx.destination);

  const note = (midi: number, at: number, long: number, loud: number, rise: number, type: OscillatorType) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    o.detune.value = (Math.random() - 0.5) * 8;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + rise);
    g.gain.exponentialRampToValueAtTime(0.0005, at + long);
    o.connect(g).connect(soft);
    o.start(at);
    o.stop(at + long + 0.05);
  };
  const CHORDS = [[48, 55, 64, 71], [45, 52, 60, 67], [41, 53, 60, 69], [43, 50, 59, 62]], BELLS = [72, 74, 76, 79, 81, 84, 86, 88];
  let bar = 0;
  const play = () => {
    const now = ctx.currentTime + 0.1;
    CHORDS[bar++ % CHORDS.length].forEach((n, i) => note(n, now + i * 0.25, 10.5, 0.14, 3, 'triangle'));
    for (let b = 0; b < 8; b++) if (Math.random() < 0.5) note(BELLS[Math.floor(Math.random() * BELLS.length)], now + b + Math.random() * 0.06, 3.2, 0.05 + Math.random() * 0.07, 0.01, 'sine');
  };
  play();
  const timer = setInterval(play, 8000);
  return () => { clearInterval(timer); void ctx.close(); };
}
