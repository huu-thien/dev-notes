// Khu phố Việt Nam lúc nửa đêm, vẽ một lần ra canvas rồi đưa cho shader làm nhoè và khúc xạ.
type Ctx = CanvasRenderingContext2D;

/** Số ngẫu nhiên có hạt giống, để bản thường và bản có chớp ra cùng một thành phố. */
function seeded(seed: number) {
  let s = seed;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    chance: (p: number) => next() < p,
    range: (a: number, b: number) => a + next() * (b - a),
    pick: <T,>(list: T[]) => list[Math.floor(next() * list.length)],
  };
}

const NIGHT = {
  sky: ['#060a20', '#11153a', '#2a2454', '#573c69', '#8f5a66'],
  far: '#3d3566', mid: '#262349', flats: '#17183a', near: '#0b0d20', edge: '#2a2c52', fog: '104,78,128',
};
const STORM = {
  sky: ['#5d6bb8', '#8493dc', '#a9b0ee', '#c4b9ea', '#d3b6cf'],
  far: '#7f83c0', mid: '#4c5190', flats: '#2a2f62', near: '#12152f', edge: '#6d78b8', fog: '170,165,225',
};
const LIGHTS = ['#ffd083', '#ffbd68', '#ffe4b3', '#ffc778', '#a9caff', '#ff9d74'];

export function drawCity(w: number, h: number, storm = false) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  const c = storm ? STORM : NIGHT;
  const u = h / 700;
  const r = seeded(11);

  const glow = (x: number, y: number, size: number, rgb: string, a: number, flat = 1) => {
    g.save();
    g.translate(x, y);
    g.scale(1, flat);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, size);
    f.addColorStop(0, `rgba(${rgb},${a})`);
    f.addColorStop(0.45, `rgba(${rgb},${a * 0.32})`);
    f.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = f;
    g.fillRect(-size, -size, size * 2, size * 2);
    g.restore();
  };

  const sky = g.createLinearGradient(0, 0, 0, h * 0.8);
  c.sky.forEach((color, i) => sky.addColorStop([0, 0.28, 0.58, 0.82, 1][i], color));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 34; i++) {
    const y = r.range(-0.05, 0.42) * h;
    glow(r.range(-0.1, 1.1) * w, y, r.range(110, 280) * u, r.chance(0.5) ? (storm ? '225,228,255' : '92,84,150') : storm ? '110,120,190' : '9,12,38', 0.26, 0.32);
  }
  glow(w * 0.3, h * 0.68, 430 * u, '255,150,100', 0.32, 0.5);
  glow(w * 0.78, h * 0.62, 380 * u, '235,110,150', 0.26, 0.5);

  const fog = (y: number, a: number) => {
    const f = g.createLinearGradient(0, y - 210 * u, 0, y + 60 * u);
    f.addColorStop(0, `rgba(${c.fog},0)`);
    f.addColorStop(1, `rgba(${c.fog},${a})`);
    g.fillStyle = f;
    g.fillRect(0, y - 210 * u, w, h);
  };

  /** Một dãy cao ốc: càng xa thì ô cửa càng nhỏ và mờ. */
  const row = (color: string, tw: [number, number], top: [number, number], cell: number, lit: number, alpha: number) => {
    for (let x = -20 * u; x < w; ) {
      const bw = r.range(...tw) * u;
      const y = r.range(...top) * h;
      g.fillStyle = color;
      g.fillRect(x, y, bw, h);
      if (r.chance(0.45)) g.fillRect(x + bw * 0.2, y - 16 * u, bw * 0.55, 18 * u);
      if (r.chance(0.35)) {
        g.fillRect(x + bw * 0.5, y - r.range(35, 70) * u, 1.6 * u, 72 * u);
      }
      const cw = cell * u, rh = cell * 1.45 * u;
      const strip = r.chance(0.3);
      for (let ly = y + rh; ly < h * 0.95; ly += rh) {
        const rowLit = strip && r.chance(0.3);
        for (let lx = x + cw * 0.7; lx < x + bw - cw * 0.8; lx += cw) {
          if (!rowLit && !r.chance(lit)) continue;
          g.globalAlpha = alpha * r.range(0.4, 1);
          g.fillStyle = rowLit ? '#bcd3ff' : r.pick(LIGHTS);
          g.fillRect(lx, ly, cw * 0.5, rh * 0.45);
        }
      }
      g.globalAlpha = 1;
      x += bw + r.range(-4, 16) * u;
    }
  };

  row(c.far, [34, 84], [0.3, 0.52], 7, 0.16, 0.5);
  fog(h * 0.68, 0.55);

  row(c.mid, [56, 120], [0.36, 0.62], 10, 0.2, 0.8);
  // Toà tháp cao nhất, vát đỉnh, có đèn báo máy bay.
  {
    const x = w * 0.63, y = h * 0.17, tw = 82 * u;
    const body = g.createLinearGradient(x, 0, x + tw, 0);
    body.addColorStop(0, storm ? '#6970b4' : '#3a3468');
    body.addColorStop(1, c.mid);
    g.fillStyle = body;
    g.beginPath();
    g.moveTo(x, h);
    g.lineTo(x, y + 50 * u);
    g.lineTo(x + tw * 0.62, y);
    g.lineTo(x + tw, y + 24 * u);
    g.lineTo(x + tw, h);
    g.fill();
    g.fillRect(x + tw * 0.6, y - 58 * u, 2.2 * u, 64 * u);
    for (let ly = y + 66 * u; ly < h; ly += 13 * u)
      for (let lx = x + 8 * u; lx < x + tw - 10 * u; lx += 11 * u) {
        if (!r.chance(0.34)) continue;
        g.globalAlpha = r.range(0.4, 0.95);
        g.fillStyle = r.pick(LIGHTS);
        g.fillRect(lx, ly, 6 * u, 6 * u);
      }
    g.globalAlpha = 1;
    glow(x + tw * 0.6 + u, y - 58 * u, 26 * u, '255,60,70', 0.95);
  }
  fog(h * 0.8, 0.48);

  row(c.flats, [95, 170], [0.52, 0.7], 19, 0.26, 0.9);
  fog(h * 0.95, 0.3);

  near(g, w, h, u, c, r, glow);
  return canvas;
}

/** Dãy nhà ống trước mặt: tum, bồn nước, ăng ten, ban công, biển hiệu và dây điện. */
function near(
  g: Ctx, w: number, h: number, u: number, c: typeof NIGHT, r: ReturnType<typeof seeded>,
  glow: (x: number, y: number, size: number, rgb: string, a: number, flat?: number) => void,
) {
  const signs: { x: number; y: number; text: string; color: string; rgb: string }[] = [];
  let n = 0;
  for (let x = -30 * u; x < w; n++) {
    const bw = r.range(88, 138) * u;
    const y = r.range(0.53, 0.7) * h;
    const wall = g.createLinearGradient(x, 0, x + bw, 0);
    wall.addColorStop(0, c.edge);
    wall.addColorStop(0.07, c.near);
    wall.addColorStop(1, c.near);
    g.fillStyle = wall;
    g.fillRect(x, y, bw, h);
    g.fillStyle = c.edge;
    g.fillRect(x - 3 * u, y, bw + 6 * u, 3 * u);

    g.fillStyle = c.near;
    if (n % 3 === 0) {
      // mái tôn
      g.beginPath();
      g.moveTo(x - 5 * u, y);
      g.lineTo(x + bw * 0.55, y - 34 * u);
      g.lineTo(x + bw + 5 * u, y);
      g.fill();
      g.strokeStyle = c.edge;
      g.lineWidth = 1.4 * u;
      g.beginPath();
      g.moveTo(x - 5 * u, y);
      g.lineTo(x + bw * 0.55, y - 34 * u);
      g.stroke();
    } else {
      // tum và bồn nước inox nằm ngang
      const tw = bw * 0.38;
      g.fillRect(x + 6 * u, y - 36 * u, tw, 38 * u);
      const tx = x + bw * 0.55, ty = y - 40 * u;
      const steel = g.createLinearGradient(0, ty, 0, ty + 21 * u);
      steel.addColorStop(0, '#4d5382');
      steel.addColorStop(0.3, '#8f96c0');
      steel.addColorStop(0.55, '#3b406b');
      steel.addColorStop(1, '#23264a');
      g.fillStyle = steel;
      g.beginPath();
      g.roundRect(tx, ty, 42 * u, 21 * u, 8 * u);
      g.fill();
      g.strokeStyle = c.near;
      g.lineWidth = 2.4 * u;
      g.beginPath();
      for (const lx of [7, 35]) { g.moveTo(tx + lx * u, ty + 20 * u); g.lineTo(tx + lx * u, y); }
      g.stroke();
    }
    if (n % 2) {
      // ăng ten xương cá
      const ax = x + bw * 0.24, ay = y - 92 * u;
      g.strokeStyle = c.near;
      g.lineWidth = 1.8 * u;
      g.beginPath();
      g.moveTo(ax, y - 30 * u);
      g.lineTo(ax, ay);
      g.moveTo(ax - 20 * u, ay + 5 * u);
      g.lineTo(ax + 20 * u, ay - 5 * u);
      for (let i = -2; i <= 2; i++) { g.moveTo(ax + i * 8 * u, ay - 9 * u - i * 2 * u); g.lineTo(ax + i * 8 * u, ay + 9 * u - i * 2 * u); }
      g.stroke();
    }

    for (let fy = y + 20 * u; fy < h; fy += 62 * u) {
      for (const wx of [0.14, 0.56]) {
        const px = x + bw * wx, pw = bw * 0.29, ph = 33 * u;
        const on = r.chance(0.5);
        if (on) {
          const color = r.pick(['255,190,105', '255,205,135', '255,170,90', '170,205,255']);
          glow(px + pw / 2, fy + ph / 2, 60 * u, color, 0.36);
          const f = g.createLinearGradient(0, fy, 0, fy + ph);
          f.addColorStop(0, `rgb(${color})`);
          f.addColorStop(1, `rgba(${color},.55)`);
          g.fillStyle = f;
        } else g.fillStyle = 'rgba(70,74,130,.35)';
        g.fillRect(px, fy, pw, ph);
        g.fillStyle = c.near;
        g.fillRect(px + pw / 2 - u, fy, 2 * u, ph);
        g.fillRect(px, fy + ph * 0.32, pw, 1.6 * u);
        if (on && r.chance(0.5)) g.fillRect(px, fy, pw * 0.3, ph); // rèm kéo một bên
      }
      // ban công và mấy chậu cây
      g.strokeStyle = c.edge;
      g.lineWidth = 1.2 * u;
      g.beginPath();
      g.moveTo(x + 6 * u, fy + 37 * u);
      g.lineTo(x + bw - 6 * u, fy + 37 * u);
      for (let bx = x + 8 * u; bx < x + bw - 6 * u; bx += 6 * u) { g.moveTo(bx, fy + 37 * u); g.lineTo(bx, fy + 50 * u); }
      g.stroke();
      g.fillStyle = '#101c2a';
      for (let i = 0; i < 6; i++) {
        g.beginPath();
        g.arc(x + bw * r.range(0.08, 0.5), fy + r.range(30, 38) * u, r.range(3, 7) * u, 0, 7);
        g.fill();
      }
    }
    if (n % 3 === 1) signs.push({ x: x + bw - 6 * u, y: y + 14 * u, ...[
      { text: 'PHỞ', color: '#ff7a5c', rgb: '255,80,60' },
      { text: 'NHÀ TRỌ', color: '#7df0e0', rgb: '60,220,210' },
      { text: 'CÀ PHÊ', color: '#ff9ad0', rgb: '255,80,170' },
    ][Math.floor(n / 3) % 3] });
    x += bw + r.range(0, 8) * u;
  }

  // cột điện, đèn đường và dây chằng chịt
  const px = w * 0.2, top = h * 0.5;
  g.strokeStyle = '#080a18';
  g.lineWidth = 1.5 * u;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const y = top + i * 6 * u;
    g.moveTo(-5, y - r.range(20, 50) * u);
    g.quadraticCurveTo(px * 0.55, y + r.range(8, 34) * u, px, y);
    g.quadraticCurveTo(w * 0.58, y + r.range(50, 110) * u, w + 5, y - r.range(0, 60) * u);
  }
  g.stroke();
  g.lineWidth = 7 * u;
  g.beginPath();
  g.moveTo(px, top - 24 * u);
  g.lineTo(px, h);
  g.stroke();
  g.lineWidth = 4 * u;
  g.beginPath();
  g.moveTo(px - 24 * u, top); g.lineTo(px + 24 * u, top);
  g.moveTo(px, top + 24 * u); g.quadraticCurveTo(px + 30 * u, top + 4 * u, px + 56 * u, top + 12 * u);
  g.stroke();
  glow(px + 60 * u, top + 17 * u, 150 * u, '255,176,86', 0.6);
  glow(px + 60 * u, top + 17 * u, 20 * u, '255,240,205', 1, 0.6);

  g.textAlign = 'center';
  g.textBaseline = 'top';
  g.font = `800 ${19 * u}px system-ui, sans-serif`;
  for (const s of signs) {
    const letters = [...s.text];
    const sh = letters.length * 21 * u + 12 * u;
    glow(s.x, s.y + sh / 2, sh * 1.15, s.rgb, 0.42);
    g.fillStyle = '#120d22';
    g.fillRect(s.x - 14 * u, s.y, 28 * u, sh);
    g.strokeStyle = s.color;
    g.lineWidth = 1.6 * u;
    g.strokeRect(s.x - 14 * u, s.y, 28 * u, sh);
    g.shadowColor = s.color;
    g.shadowBlur = 12 * u;
    g.fillStyle = s.color;
    letters.forEach((ch, i) => g.fillText(ch, s.x, s.y + (8 + i * 21) * u));
    g.shadowBlur = 0;
  }
}

/** Tia sét, mỗi lần một dáng. */
export function drawBolt(g: Ctx, w: number, h: number) {
  const branch = (x: number, y: number, len: number, width: number, lean: number) => {
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x, y);
    const steps = Math.ceil(len / (h * 0.025));
    for (let i = 0; i < steps; i++) {
      x += (Math.random() - 0.5 + lean) * h * 0.035;
      y += h * 0.025;
      g.lineTo(x, y);
      if (width > 1.5 && Math.random() < 0.16) {
        g.stroke();
        branch(x, y, len * 0.35, width * 0.45, Math.random() < 0.5 ? -0.7 : 0.7);
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(x, y);
      }
    }
    g.stroke();
  };
  g.save();
  g.strokeStyle = '#fff';
  g.shadowColor = '#c9ccff';
  g.shadowBlur = h * 0.04;
  g.lineJoin = 'round';
  branch(w * (0.12 + Math.random() * 0.76), -5, h * (0.35 + Math.random() * 0.12), h / 220, (Math.random() - 0.5) * 0.4);
  g.restore();
}
