// Mọi âm thanh đều tổng hợp bằng Web Audio, không dùng file nào.
export const CHANNELS = ['rain', 'thunder', 'music', 'purr', 'keys', 'cafe'] as const;
export type Channel = (typeof CHANNELS)[number];
export type Mix = Record<Channel, number>;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);
// Cmaj9, Am9, Fmaj9, G13
const CHORDS = [[48, 52, 55, 59, 62], [45, 48, 52, 55, 59], [41, 45, 48, 52, 55], [43, 47, 50, 53, 57]];

export class Engine {
  private ctx = new AudioContext();
  private master = this.ctx.createGain();
  private bus = {} as Record<Channel, GainNode>;
  private white = this.noise('white');
  private brown = this.noise('brown');
  private timer: ReturnType<typeof setInterval>;
  private next = { drop: 0, key: 0, clink: 0, thunder: 0, chord: 0, voice: 0 };
  private chord = 0;
  private sleepTimeout?: ReturnType<typeof setTimeout>;

  constructor(private mix: Mix, private onLightning: () => void) {
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    for (const c of CHANNELS) {
      this.bus[c] = this.ctx.createGain();
      this.bus[c].gain.value = mix[c];
      this.bus[c].connect(this.master);
    }
    const now = this.ctx.currentTime;
    this.next = { drop: now, key: now, clink: now + 3, thunder: now + 6, chord: now, voice: now };
    this.buildRain();
    this.buildPurr();
    this.buildCafe();
    this.timer = setInterval(() => this.schedule(), 200);
    this.schedule();
  }

  set(c: Channel, v: number) {
    this.mix[c] = v;
    this.bus[c].gain.setTargetAtTime(v, this.ctx.currentTime, 0.15);
  }

  /** Nhỏ dần rồi tắt sau `minutes` phút, 0 là bỏ hẹn giờ. */
  sleep(minutes: number, onDone: () => void) {
    clearTimeout(this.sleepTimeout);
    const g = this.master.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setValueAtTime(0.9, this.ctx.currentTime);
    if (!minutes) return;
    const end = this.ctx.currentTime + minutes * 60;
    g.setValueAtTime(0.9, end - 30);
    g.linearRampToValueAtTime(0, end);
    this.sleepTimeout = setTimeout(onDone, minutes * 60_000);
  }

  close() {
    clearInterval(this.timer);
    clearTimeout(this.sleepTimeout);
    void this.ctx.close();
  }

  /** Tiếng rè khi dò đài. */
  tune() {
    this.burst(this.master, this.ctx.currentTime, 0.45, 'bandpass', 1800, 0.12, 700);
  }

  meow() {
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(rand(480, 560), t);
    o.frequency.linearRampToValueAtTime(rand(760, 880), t + 0.15);
    o.frequency.exponentialRampToValueAtTime(rand(380, 450), t + 0.6);
    f.type = 'bandpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(900, t);
    f.frequency.linearRampToValueAtTime(1600, t + 0.2);
    f.frequency.linearRampToValueAtTime(800, t + 0.6);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.35, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    o.connect(f).connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.7);
  }

  private noise(kind: 'white' | 'brown') {
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 4, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      // brown noise: cộng dồn white noise, trầm và êm hơn
      last = (last + 0.02 * w) / 1.02;
      d[i] = kind === 'white' ? w : last * 3.5;
    }
    return buf;
  }

  private loop(buffer: AudioBuffer, type: BiquadFilterType, freq: number, gain: number, out: AudioNode) {
    const src = this.ctx.createBufferSource();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    f.type = type;
    f.frequency.value = freq;
    g.gain.value = gain;
    src.connect(f).connect(g).connect(out);
    src.start(0, rand(0, 3));
    return g;
  }

  private lfo(freq: number, depth: number, target: AudioParam) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.value = freq;
    g.gain.value = depth;
    o.connect(g).connect(target);
    o.start();
  }

  private burst(out: AudioNode, t: number, dur: number, type: BiquadFilterType, freq: number, peak: number, endFreq = freq, buffer = this.white) {
    const src = this.ctx.createBufferSource();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    src.buffer = buffer;
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.01, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, rand(0, 1), dur);
  }

  private tone(out: AudioNode, t: number, freq: number, peak: number, attack: number, dur: number, type: OscillatorType = 'sine') {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private buildRain() {
    this.loop(this.white, 'highpass', 900, 0.09, this.bus.rain);
    const body = this.loop(this.brown, 'lowpass', 900, 0.3, this.bus.rain);
    this.lfo(0.13, 0.08, body.gain);
  }

  private buildPurr() {
    const g = this.loop(this.brown, 'lowpass', 260, 0.55, this.bus.purr);
    this.lfo(25, 0.45, g.gain); // rung 25 lần mỗi giây
    const breath = this.ctx.createGain();
    breath.gain.value = 0.7;
    g.disconnect();
    g.connect(breath).connect(this.bus.purr);
    this.lfo(0.4, 0.3, breath.gain); // nhịp thở
  }

  private buildCafe() {
    for (const [freq, speed] of [[320, 0.7], [520, 1.1], [760, 1.7]]) {
      const g = this.loop(this.brown, 'bandpass', freq, 0.35, this.bus.cafe);
      this.lfo(speed, 0.16, g.gain);
      this.lfo(speed * 2.7, 0.1, g.gain);
    }
  }

  // Đặt trước các âm rời rạc trong 1,5 giây tới, đủ xa để tab chạy nền không bị hụt.
  private schedule() {
    const now = this.ctx.currentTime;
    const until = now + 1.5;
    const n = this.next;
    for (const k of Object.keys(n) as (keyof typeof n)[]) n[k] = Math.max(n[k], now);

    for (; n.drop < until; n.drop += rand(0.03, 0.14)) {
      if (this.mix.rain) this.tone(this.bus.rain, n.drop, rand(900, 3200), rand(0.004, 0.035), 0.002, rand(0.02, 0.07));
    }
    for (; n.key < until; n.key += Math.random() < 0.08 ? rand(0.5, 1.8) : rand(0.08, 0.19)) {
      if (this.mix.keys) this.burst(this.bus.keys, n.key, rand(0.025, 0.05), 'bandpass', rand(1800, 3800), rand(0.25, 0.6));
    }
    for (; n.clink < until; n.clink += rand(2.5, 7)) {
      if (!this.mix.cafe) continue;
      const f = rand(1900, 2600);
      this.tone(this.bus.cafe, n.clink, f, 0.05, 0.003, 0.35);
      this.tone(this.bus.cafe, n.clink, f * 1.51, 0.025, 0.003, 0.25);
    }
    for (; n.thunder < until; n.thunder += rand(18, 45)) {
      if (!this.mix.thunder) continue;
      const delay = rand(0.3, 1.4); // chớp trước, sấm sau
      setTimeout(this.onLightning, Math.max(0, (n.thunder - now) * 1000));
      this.burst(this.bus.thunder, n.thunder + delay, rand(2.5, 3.8), 'lowpass', 420, 1.6, 60, this.brown);
      this.burst(this.bus.thunder, n.thunder + delay + 0.6, 2.2, 'lowpass', 200, 1, 50, this.brown);
    }
    for (; n.chord < until; n.chord += 4.8) {
      const notes = CHORDS[this.chord++ % CHORDS.length];
      if (!this.mix.music) continue;
      this.tone(this.bus.music, n.chord, midi(notes[0] - 12), 0.14, 0.05, 4.4);
      notes.forEach((note, i) => this.tone(this.bus.music, n.chord + i * 0.07, midi(note + 12), 0.05, 0.12, 4.6, 'triangle'));
      for (let beat = 1; beat < 8; beat++) {
        if (Math.random() < 0.35) this.tone(this.bus.music, n.chord + beat * 0.6, midi(notes[Math.floor(rand(0, notes.length))] + 24), 0.04, 0.01, 1.2);
      }
    }
  }
}
