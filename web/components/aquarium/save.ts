import { ROOMS, THEMES, type Counts, type RoomId, type ThemeId, type TimeId } from './themes';

/** time = 'auto': theo đồng hồ máy. fish chỉ ghi những bể đã được chỉnh đàn cá. */
export type Saved = {
  theme: ThemeId; room: RoomId; time: TimeId | 'auto'; lamp: boolean; bright: number;
  fish: Partial<Record<ThemeId, Counts>>; auto: boolean; fed: number; dirt: number; at: number; born: number;
};

export const FRESH: Saved = { theme: 'bonsai', room: 'living', time: 'auto', lamp: true, bright: 1, fish: {}, auto: true, fed: 0.5, dirt: 0.42, at: 0, born: 0 };
const KEY = 'aquarium', HOUR = 3600e3;

/** Đọc bể đã lưu, tính luôn khoảng thời gian vắng mặt: cá đói sau khoảng một ngày, kính bám rêu sau vài ngày. Cá không bao giờ chết. */
export function load(): Saved {
  const now = Date.now();
  let s: Saved = { ...FRESH };
  try { s = { ...s, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* dữ liệu hỏng thì dùng bể mới */ }
  if (!(s.theme in THEMES)) s.theme = FRESH.theme;
  if (!(s.room in ROOMS)) s.room = FRESH.room;
  return { ...s, ...drift(s, s.at ? Math.max(0, now - s.at) : 0), at: now, born: s.born || now };
}
export const drift = ({ fed, dirt }: { fed: number; dirt: number }, ms: number) => ({ fed: Math.max(0, fed - ms / (22 * HOUR)), dirt: Math.min(0.85, dirt + ms / (110 * HOUR)) });
export const store = (s: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* chế độ riêng tư */ } };
