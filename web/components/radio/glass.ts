// Nước trên mặt kính. Kênh R, G của canvas giữ độ nghiêng mặt giọt nước, alpha giữ hình giọt;
// shader đọc hai thứ đó để bẻ cong ảnh thành phố.
const rand = (a: number, b: number) => a + Math.random() * (b - a);
type Drop = { x: number; y: number; r: number; v: number; next: number };

function sprite() {
  const s = 64;
  const el = document.createElement('canvas');
  el.width = el.height = s;
  const g = el.getContext('2d')!;
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      const nx = (x + 0.5) / s * 2 - 1, ny = (y + 0.5) / s * 2 - 1;
      const d = Math.hypot(nx, ny);
      img.data.set([(nx * 0.5 + 0.5) * 255, (ny * 0.5 + 0.5) * 255, 0, Math.max(0, Math.min(1, (1 - d) * 2.2)) * 255], (y * s + x) * 4);
    }
  g.putImageData(img, 0, 0);
  return el;
}

const layer = (w: number, h: number) => {
  const el = document.createElement('canvas');
  el.width = Math.max(1, Math.round(w));
  el.height = Math.max(1, Math.round(h));
  return el.getContext('2d')!;
};

export class Glass {
  private dot = sprite();
  private beads: CanvasRenderingContext2D; // hạt li ti đọng lại
  private out: CanvasRenderingContext2D;
  private wiped: CanvasRenderingContext2D; // vệt đã sạch hơi nước
  private drops: Drop[] = [];
  private dry = 0;

  constructor(private w: number, private h: number, rain: number) {
    this.beads = layer(w, h);
    this.out = layer(w, h);
    this.wiped = layer(w / 3, h / 3);
    this.wiped.fillRect(0, 0, w, h);
    this.wiped.lineCap = 'round';
    this.wiped.strokeStyle = '#fff';
    const area = (w * h) / 1000;
    for (let i = 0; i < area * 2 * rain; i++) this.bead(rand(0, w), rand(0, h), rand(0.9, 2.6));
    for (let i = 0; i < this.limit(rain); i++) this.drops.push(this.fresh(rand(0, h)));
    // Cho nước chảy sẵn một đoạn để vừa mở trang đã có vệt trên kính.
    if (rain) for (let i = 0; i < 240; i++) this.move(1 / 30, rain);
    this.compose();
  }

  get water() { return this.out.canvas; }
  get clear() { return this.wiped.canvas; }

  step(dt: number, rain: number) {
    const spawn = (this.w * this.h) / 1000 * 0.13 * rain * dt;
    for (let i = 0; i < Math.floor(spawn + Math.random()); i++) this.bead(rand(0, this.w), rand(0, this.h), rand(1.1, 3.2));
    this.move(dt, rain);
    this.compose();
  }

  /** Lau kính bằng con trỏ. */
  wipe(x0: number, y0: number, x1: number, y1: number) {
    this.line(x0, y0, x1, y1, 26, 0.9);
  }

  private limit(rain: number) { return Math.min(110, (this.w * this.h) / 6500) * rain; }
  private fresh(y: number): Drop { return { x: rand(0, this.w), y, r: rand(2.4, 5.6) * (Math.random() < 0.15 ? 1.4 : 1), v: 0, next: rand(8, 26) }; }

  private bead(x: number, y: number, r: number) {
    this.beads.drawImage(this.dot, x - r * 1.3, y - r * 1.3, r * 2.6, r * 2.6);
  }

  private line(x0: number, y0: number, x1: number, y1: number, width: number, alpha: number) {
    const g = this.wiped;
    g.globalAlpha = alpha;
    g.lineWidth = width / 3;
    g.beginPath();
    g.moveTo(x0 / 3, y0 / 3);
    g.lineTo(x1 / 3, y1 / 3);
    g.stroke();
    g.globalAlpha = 1;
  }

  private move(dt: number, rain: number) {
    this.dry += dt;
    if (this.dry > 0.8) {
      this.dry = 0;
      // hạt nhỏ khô dần, hơi nước phủ lại dần
      this.beads.globalCompositeOperation = 'destination-out';
      this.beads.fillStyle = 'rgba(0,0,0,.05)';
      this.beads.fillRect(0, 0, this.w, this.h);
      this.beads.globalCompositeOperation = 'source-over';
      this.wiped.fillStyle = 'rgba(0,0,0,.07)';
      this.wiped.fillRect(0, 0, this.w, this.h);
    }
    if (this.drops.length < this.limit(rain) && Math.random() < 0.4) this.drops.push({ ...this.fresh(rand(-10, this.h * 0.8)), r: 1.6 });

    for (const d of this.drops) {
      // Giọt lớn dần, đủ nặng thì trượt, vướng kính lại dừng.
      if (!d.v) {
        d.r += dt * rand(0, 0.12) * rain;
        if (Math.random() < dt * 0.012 * d.r * d.r * (0.3 + rain) * 0.35) d.v = rand(30, 120);
        continue;
      }
      const x0 = d.x, y0 = d.y;
      d.y += d.v * dt;
      d.x += Math.sin(d.y * 0.045 + d.r * 9) * d.v * dt * 0.13;
      d.v += rand(-1, 1.05) * 160 * dt;
      if (d.v < 12 || Math.random() < dt * 0.35) d.v = 0;
      this.line(x0, y0, d.x, d.y, d.r * 2.1, 0.75);
      this.beads.globalCompositeOperation = 'destination-out';
      this.beads.beginPath();
      this.beads.arc(d.x, d.y, d.r * 1.25, 0, 7);
      this.beads.fillStyle = '#000';
      this.beads.fill();
      this.beads.globalCompositeOperation = 'source-over';
      d.next -= d.y - y0;
      if (d.next < 0) {
        d.next = rand(7, 30);
        this.bead(d.x + rand(-1, 1), d.y - d.r * 1.8, d.r * rand(0.25, 0.5));
        d.r = Math.max(2, d.r * 0.985);
      }
    }
    this.drops = this.drops.filter((d) => d.y < this.h + 12 && d.r < 9);
  }

  private compose() {
    const g = this.out;
    g.clearRect(0, 0, this.w, this.h);
    g.drawImage(this.beads.canvas, 0, 0);
    for (const d of this.drops) {
      const rw = d.r * 1.3, rh = rw * (1.12 + Math.min(d.v, 140) / 260);
      g.drawImage(this.dot, d.x - rw, d.y - rh * 1.15, rw * 2, rh * 2);
      if (d.v) g.drawImage(this.dot, d.x - rw * 0.62, d.y - rh * 1.9, rw * 1.24, rh * 1.9); // đuôi thon
    }
  }
}
