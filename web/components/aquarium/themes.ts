export type ThemeId = 'bonsai' | 'iwagumi' | 'jungle' | 'coral' | 'ruins' | 'blackwater';
export type RoomId = 'living' | 'cafe' | 'loft' | 'wood' | 'bedroom';
export type TimeId = 'morning' | 'noon' | 'evening' | 'night';
export type Counts = Record<string, number>;
type Rgb = [number, number, number];

type Theme = {
  name: string; note: string; sea?: boolean;
  top: Rgb; low: Rgb; far: Rgb; // màu nước: gần đèn, dưới đáy, phía xa (tuyến tính)
  sand: string; cut: string; fish: Counts;
};

export const THEMES: Record<ThemeId, Theme> = {
  bonsai: { name: 'Vườn bonsai', note: 'Cây lũa phủ rêu, đèn đá sáng lên ban đêm', top: [0.16, 0.46, 0.4], low: [0.006, 0.06, 0.075], far: [0.025, 0.13, 0.125],
    sand: '#b08d5c', cut: '#8d7450', fish: { neon: 16, guppy: 7, angel: 3, betta: 1, cory: 4, shrimp: 8 } },
  iwagumi: { name: 'Vườn đá', note: 'Năm hòn đá trên thảm cỏ, càng ít càng đẹp', top: [0.38, 0.64, 0.66], low: [0.07, 0.22, 0.26], far: [0.1, 0.24, 0.26],
    sand: '#5b4c3c', cut: '#4a3e33', fish: { rasbora: 18, neon: 10, shrimp: 8 } },
  jungle: { name: 'Rừng rậm', note: 'Cây mọc kín, cá phải lách qua tán lá', top: [0.32, 0.52, 0.2], low: [0.02, 0.09, 0.04], far: [0.045, 0.13, 0.05],
    sand: '#4c3d2f', cut: '#3d3127', fish: { discus: 4, danio: 12, rasbora: 8, swordtail: 5, cory: 4 } },
  coral: { name: 'Rạn san hô', note: 'Bể nước mặn, san hô phát sáng khi tắt đèn', sea: true, top: [0.1, 0.5, 0.85], low: [0.004, 0.07, 0.26], far: [0.01, 0.13, 0.32],
    sand: '#e6dcc6', cut: '#cfc3aa', fish: { clown: 5, tang: 3, yellow: 3, chromis: 14, gramma: 3, cleaner: 4 } },
  ruins: { name: 'Đền chìm', note: 'Cột đá đổ nát của một thành phố bị quên', top: [0.12, 0.5, 0.55], low: [0.01, 0.1, 0.16], far: [0.02, 0.15, 0.2],
    sand: '#cbb894', cut: '#a8977a', fish: { goldfish: 5, angel: 3, danio: 12, cory: 4 } },
  blackwater: { name: 'Suối đen', note: 'Nước màu trà, rễ cây và lá mục', top: [0.62, 0.32, 0.09], low: [0.12, 0.045, 0.01], far: [0.15, 0.065, 0.018],
    sand: '#a77f4f', cut: '#86653f', fish: { neon: 22, discus: 3, betta: 1, cory: 5 } },
};

/** pat: 0 tường trơn, 1 gạch men, 2 gạch thô, 3 nan gỗ, 4 ốp chân tường */
export const ROOMS: Record<RoomId, { name: string; wall: string; wood: string; pat: number }> = {
  living: { name: 'Phòng khách', wall: '#d9c2a4', wood: '#8a5a38', pat: 0 },
  cafe: { name: 'Quán cà phê', wall: '#4f7f6c', wood: '#5a3a26', pat: 1 },
  loft: { name: 'Gác gạch', wall: '#9c5b46', wood: '#3f3a37', pat: 2 },
  wood: { name: 'Phòng gỗ', wall: '#9c7855', wood: '#6b4a33', pat: 3 },
  bedroom: { name: 'Phòng ngủ', wall: '#6d88a8', wood: '#d8cdbd', pat: 4 },
};

/** room: ánh sáng trong phòng. sun: vệt nắng qua cửa sổ, [bên nào, mạnh bao nhiêu] */
export const TIMES: Record<TimeId, { name: string; room: number; tint: string; sun: [number, number] }> = {
  morning: { name: 'Sáng', room: 0.5, tint: '#ffe0c4', sun: [-1, 0.8] },
  noon: { name: 'Trưa', room: 0.72, tint: '#fff8ee', sun: [-1, 0] },
  evening: { name: 'Chiều', room: 0.36, tint: '#ffb27a', sun: [1, 1] },
  night: { name: 'Đêm', room: 0.09, tint: '#7f98ff', sun: [1, 0] },
};

export const clockTime = (h = new Date().getHours()): TimeId => (h < 5 ? 'night' : h < 10 ? 'morning' : h < 16 ? 'noon' : h < 19 ? 'evening' : 'night');

export const FOODS = {
  flake: { name: 'Vảy nổi', note: 'Nổi trên mặt rồi chìm từ từ' },
  pellet: { name: 'Viên chìm', note: 'Rơi nhanh xuống giữa bể' },
  wafer: { name: 'Bánh tảo', note: 'Nằm dưới đáy cho cá chuột và tép' },
} as const;
export type FoodId = keyof typeof FOODS;

export const MOMENTS = {
  heart: 'Xếp trái tim', parade: 'Nối đuôi rước', twister: 'Vòi rồng', ring: 'Lượn vòng tròn', hello: 'Ra kính chào',
} as const;
export type MomentId = keyof typeof MOMENTS;

export const CROWD = 60; // tối đa mỗi bể
