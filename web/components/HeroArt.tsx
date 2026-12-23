import Link from 'next/link';
import type { CSSProperties } from 'react';
import { TOPICS } from './topics';

// Cụm khối isometric: mỗi chủ đề một khối, bấm vào để mở. Thứ tự vẽ từ sau ra trước.
const SPOTS = [[0, 0], [1, 0], [0, 1], [2, 0], [1, 1], [0, 2], [2, 1], [1, 2]];
const LIFT = [26, 8, 18, 30, 40, 6, 14, 22];

export default function HeroArt({ items }: { items: { dir: string; title: string; href: string }[] }) {
  return (
    <svg className="hero-art" viewBox="0 0 400 320" role="group" aria-label="Các chủ đề">
      {items.slice(0, SPOTS.length).map((t, i) => {
        const [col, row] = SPOTS[i];
        const x = 200 + (col - row) * 68;
        const y = 70 + (col + row) * 42;
        const { icon: Icon, color } = TOPICS[t.dir];
        return (
          <g key={t.dir} transform={`translate(${x} ${y})`}>
            <ellipse cy={60} rx={40} ry={16} className="iso-shadow" />
            <Link href={t.href} aria-label={t.title}>
              <g className="iso" style={{ '--c': color, '--d': `${i * -0.7}s` } as CSSProperties}>
                <g transform={`translate(0 ${-LIFT[i]})`}>
                  <path className="iso-left" d="M-54 0 0 31v24L-54 24Z" />
                  <path className="iso-right" d="M54 0 0 31v24l54-31Z" />
                  <path className="iso-top" d="M0-31 54 0 0 31-54 0Z" />
                  <Icon x={-14} y={-15} width={28} height={28} color="#fff" strokeWidth={1.8} />
                  <title>{t.title}</title>
                </g>
              </g>
            </Link>
          </g>
        );
      })}
    </svg>
  );
}
