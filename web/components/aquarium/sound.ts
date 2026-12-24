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
