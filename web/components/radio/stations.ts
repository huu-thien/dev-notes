import { CHANNELS, type Channel, type Mix } from './engine';

export const LABELS: Record<Channel, string> = { rain: 'Mưa', thunder: 'Sấm', music: 'Nhạc', purr: 'Mèo gừ', keys: 'Gõ phím', cafe: 'Quán khuya' };

export const STATIONS: { freq: number; name: string; mix: Mix }[] = [
  { freq: 89.5, name: 'Gác trọ', mix: { rain: 0.8, thunder: 0.5, music: 0.5, purr: 0, keys: 0, cafe: 0 } },
  { freq: 94.2, name: 'Chạy deadline', mix: { rain: 0.5, thunder: 0, music: 0.6, purr: 0.2, keys: 0.6, cafe: 0 } },
  { freq: 99.9, name: 'Quán góc phố', mix: { rain: 0.4, thunder: 0, music: 0.5, purr: 0, keys: 0, cafe: 0.8 } },
  { freq: 104, name: 'Ngủ với mèo', mix: { rain: 0.6, thunder: 0, music: 0, purr: 0.8, keys: 0, cafe: 0 } },
];

const [FROM, TO] = [87, 107];
export const TICKS = Array.from({ length: 101 }, (_, i) => FROM + i * 0.2);
/** Vị trí trên mặt đài, tính theo phần trăm. */
export const place = (freq: number) => ((freq - FROM) / (TO - FROM)) * 100;

/** Đài gần với mix hiện tại nhất. Tự chỉnh núm thì kim lệch khỏi đài một chút. */
export function tuned(mix: Mix) {
  const off = (s: (typeof STATIONS)[number]) => CHANNELS.reduce((sum, c) => sum + Math.abs(s.mix[c] - mix[c]), 0);
  const near = STATIONS.reduce((a, b) => (off(b) < off(a) ? b : a));
  const gap = off(near);
  return { station: gap < 0.001 ? near : null, freq: near.freq + Math.min(gap * 0.9, 1.9) };
}
