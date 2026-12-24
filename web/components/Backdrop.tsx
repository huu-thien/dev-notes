'use client';
import { useEffect, useRef, type CSSProperties } from 'react';

interface Flake { x: number; y: number; r: number; speed: number; sway: number; phase: number; spin: number }

const AREA = 26_000; // cứ chừng này px² thì có một bông
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Toạ độ x, y tính theo tỉ lệ màn hình (0 tới 1) để đổi kích thước cửa sổ không phải tạo lại. */
const makeFlake = (): Flake => {
  const depth = Math.random(); // bông gần thì to và rơi nhanh hơn
  return {
    x: Math.random(), y: Math.random(), r: 2 + depth * 6, speed: 10 + depth * 16,
    sway: 8 + Math.random() * 16, phase: Math.random() * 6.28, spin: (Math.random() - 0.5) * 0.4,
  };
};

function draw(c: CanvasRenderingContext2D, f: Flake, x: number, y: number, t: number) {
  c.globalAlpha = 0.35 + (f.r / 8) * 0.4;
  c.beginPath();
  if (f.r < 4) {
    c.arc(x, y, f.r * 0.6, 0, 7);
    c.fill();
    return;
  }
  // Sáu cánh, mỗi cánh có hai nhánh nhỏ.
  for (let i = 0; i < 6; i++) {
    const a = f.phase + t * f.spin + (i * Math.PI) / 3;
    const at = (d: number, turn = 0): [number, number] => [Math.cos(a + turn) * d, Math.sin(a + turn) * d];
    const [tx, ty] = at(f.r);
    const [mx, my] = at(f.r * 0.55);
    c.moveTo(x, y);
    c.lineTo(x + tx, y + ty);
    for (const turn of [-0.9, 0.9]) {
      const [bx, by] = at(f.r * 0.36, turn);
      c.moveTo(x + mx, y + my);
      c.lineTo(x + mx + bx, y + my + by);
    }
  }
  c.stroke();
}

/** Nền: tuyết rơi thưa phía sau nội dung, mang màu nhạt của chủ đề đang mở. */
export default function Backdrop({ color, path }: { color: string; path: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef(path);

  // Tuyết hiện dần sau khi trang mới trượt xong.
  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    if (!calm()) canvas.current?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], 1300);
  }, [path]);

  useEffect(() => {
    const el = canvas.current!;
    const c = el.getContext('2d')!;
    const flakes: Flake[] = [];
    let w = 0, h = 0, frame = 0, before = 0, count = 0;

    const paint = (now: number) => {
      const t = now / 1000;
      const dt = Math.min(0.05, t - before); // quay lại tab thì tuyết không nhảy cóc
      before = t;
      if (count++ % 20 === 0) c.fillStyle = c.strokeStyle = getComputedStyle(el).color;
      c.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += (f.speed * dt) / h;
        if (f.y * h > h + 12) { f.y = -12 / h; f.x = Math.random(); }
        draw(c, f, f.x * w + Math.sin(t * 0.5 + f.phase) * f.sway, f.y * h, t);
      }
    };
    const resize = () => {
      const d = Math.min(2, devicePixelRatio || 1);
      w = innerWidth; h = innerHeight;
      el.width = w * d; el.height = h * d;
      c.setTransform(d, 0, 0, d, 0, 0);
      c.lineWidth = 1.1; c.lineCap = 'round';
      const want = Math.max(14, Math.min(80, Math.round((w * h) / AREA)));
      while (flakes.length < want) flakes.push(makeFlake());
      flakes.length = want;
      count = 0;
      paint(performance.now());
    };
    const loop = (now: number) => { paint(now); frame = requestAnimationFrame(loop); };

    resize();
    window.addEventListener('resize', resize);
    // Người chọn giảm chuyển động chỉ thấy tuyết đứng yên; đổi sáng tối hay đổi chủ đề thì vẽ lại cho đúng màu.
    const theme = new MutationObserver(() => { count = 0; if (calm()) paint(performance.now()); });
    theme.observe(document.documentElement, { attributeFilter: ['class'] });
    theme.observe(el.parentElement!, { attributeFilter: ['style'] });
    if (!calm()) frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize); theme.disconnect(); };
  }, []);

  return (
    <div className="backdrop" style={{ '--tc': color } as CSSProperties} aria-hidden>
      <canvas ref={canvas} />
    </div>
  );
}
