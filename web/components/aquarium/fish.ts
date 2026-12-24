import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Obstacle } from './scape';
import { CROWD, type Counts, type FoodId, type MomentId } from './themes';
import { D, SURFACE, wet } from './water';

type Paint = (t: number, v: number) => [string, number?]; // t: mũi 0 → đuôi 1, v: bụng -1 → lưng 1; số sau là độ rực
export type Species = {
  id: string; sea?: boolean; name: string; about: string; len: number; tall: number; thick: number; paint: Paint;
  fin: string; tail: [long: number, spread: number, fork: number]; dorsal: [from: number, to: number, high: number, sweep: number]; anal: [number, number, number, number];
  y: [number, number]; speed: number; school: number; floor?: boolean; tints?: string[]; names: string[];
};

export const SPECIES: Species[] = [
  { id: 'neon', name: 'Cá neon', about: 'đi đâu cũng rủ cả hội', len: 0.48, tall: 0.115, thick: 0.07,
    paint: (t, v) => (v > 0.02 && v < 0.62 && t > 0.08 && t < 0.86 ? ['#0094ff', 1.9] : v <= 0.02 && t > 0.42 ? ['#ff2a2a', 1.7] : v >= 0.62 ? ['#3b5a4c'] : ['#dfe8e2']),
    fin: '#cfe3df', tail: [0.2, 0.62, 0.55], dorsal: [0.42, 0.56, 0.1, 0.05], anal: [0.58, 0.78, 0.07, 0.05], y: [2.2, 3.6], speed: 0.75, school: 1,
    names: ['Bún', 'Phở', 'Miến', 'Hủ Tiếu', 'Bánh Canh', 'Mì Quảng', 'Cao Lầu', 'Bún Bò', 'Bún Chả', 'Bún Riêu', 'Bún Đậu', 'Mì Tôm', 'Nui', 'Bánh Đa', 'Bún Mắm', 'Bún Cá', 'Phở Cuốn', 'Phở Xào', 'Bánh Hỏi', 'Bún Ốc'] },
  { id: 'guppy', name: 'Cá bảy màu', about: 'chuyên khoe đuôi', len: 0.5, tall: 0.11, thick: 0.075,
    paint: (t, v) => (t > 0.5 + v * 0.08 ? ['#ffffff', 1.3] : v > 0.5 ? ['#9fae9a'] : ['#f1f4e8']),
    fin: '#ffffff', tail: [0.36, 0.95, 0.12], dorsal: [0.42, 0.58, 0.17, 0.16], anal: [0.55, 0.68, 0.06, 0.05], y: [3, 4.3], speed: 0.6, school: 0.35,
    tints: ['#ff4326', '#ff9a1f', '#4d8dff', '#ffd23e', '#c55cff'], names: ['Tít', 'Tèo', 'Tũn', 'Bông', 'Nơ', 'Kẹo', 'Mứt', 'Lụa', 'Hoa Hậu'] },
  { id: 'angel', name: 'Cá thần tiên', about: 'đi chậm cho sang', len: 0.8, tall: 0.27, thick: 0.075,
    paint: (t, v) => (Math.abs(t - 0.13) < 0.035 || Math.abs(t - 0.45) < 0.055 || Math.abs(t - 0.84) < 0.05 ? ['#23262a'] : v > 0.45 && t < 0.5 ? ['#e8b04a', 1.2] : ['#e9efec', 1.15]),
    fin: '#e2dcc4', tail: [0.26, 0.6, 0.2], dorsal: [0.34, 0.9, 0.46, 0.3], anal: [0.34, 0.9, 0.52, 0.36], y: [2, 3.6], speed: 0.38, school: 0.25, names: ['Bà Hoàng', 'Quý Cô', 'Thiếu Gia'] },
  { id: 'betta', name: 'Cá betta', about: 'nhận cả bể là của mình', len: 0.62, tall: 0.14, thick: 0.1,
    paint: (t, v) => [t < 0.2 ? '#3a1450' : v > 0.3 ? '#4a35e0' : '#7a2be8', 1.3],
    fin: '#d61f6d', tail: [0.62, 1.25, -0.1], dorsal: [0.4, 0.8, 0.36, 0.3], anal: [0.35, 0.95, 0.34, 0.26], y: [1.9, 3.8], speed: 0.42, school: 0, names: ['Sếp'] },
  { id: 'cory', name: 'Cá chuột', about: 'nhân viên dọn vệ sinh', len: 0.48, tall: 0.15, thick: 0.12,
    paint: (t, v) => (v > 0.35 && t > 0.2 ? ['#4a4036'] : t < 0.17 && t > 0.08 && v > -0.2 ? ['#3a332c'] : ['#e6cfae', 1.1]),
    fin: '#d9c8a8', tail: [0.22, 0.6, 0.35], dorsal: [0.3, 0.46, 0.18, 0.08], anal: [0.68, 0.8, 0.07, 0.06], y: [0, 0], speed: 0.4, school: 0.3, floor: true, names: ['Ca Sáng', 'Ca Chiều', 'Ca Đêm', 'Tăng Ca', 'Thực Tập'] },
  { id: 'shrimp', name: 'Tép đỏ', about: 'ăn cả ngày không ngẩng đầu', len: 0.27, tall: 0.11, thick: 0.08,
    paint: (t) => (Math.sin(t * 24) > 0.55 ? ['#ffe9dc', 1.1] : ['#f02d1c', 1.5]),
    fin: '#ff6a4d', tail: [0.18, 0.7, 0.1], dorsal: [0.3, 0.5, 0.01, 0], anal: [0.2, 0.85, 0.09, 0.03], y: [0, 0], speed: 0.13, school: 0, floor: true, names: ['Ớt', 'Tiêu', 'Tỏi', 'Hành', 'Sả', 'Gừng', 'Riềng', 'Nghệ', 'Mắm', 'Muối'] },
  { id: 'rasbora', name: 'Cá tam giác', about: 'mặc đồng phục cả đàn', len: 0.42, tall: 0.15, thick: 0.07,
    paint: (t, v) => (t > 0.46 && t < 0.93 && Math.abs(v + 0.02) < (0.95 - t) * 1.5 ? ['#1c2440'] : v < -0.55 ? ['#ffd9b0', 1.1] : ['#ff7a3a', 1.35]),
    fin: '#ff9a5a', tail: [0.22, 0.62, 0.5], dorsal: [0.38, 0.55, 0.13, 0.08], anal: [0.55, 0.75, 0.08, 0.06], y: [2, 3.9], speed: 0.62, school: 0.95,
    names: ['Tôm', 'Tép', 'Cua', 'Ghẹ', 'Ốc', 'Hến', 'Sò', 'Mực', 'Nghêu', 'Bạch Tuộc', 'Hàu', 'Sứa'] },
  { id: 'danio', name: 'Cá sọc ngựa', about: 'uống cà phê thay nước', len: 0.46, tall: 0.095, thick: 0.065,
    paint: (_, v) => (Math.sin(v * 11 + 0.6) > 0.1 ? ['#2747a8', 1.4] : ['#f4e6b0', 1.2]),
    fin: '#e6dba8', tail: [0.22, 0.6, 0.5], dorsal: [0.5, 0.64, 0.09, 0.06], anal: [0.52, 0.8, 0.08, 0.05], y: [2.6, 4.2], speed: 1, school: 0.8,
    names: ['Deadline', 'Hotfix', 'Sprint', 'Commit', 'Merge', 'Rebase', 'Deploy', 'Rollback', 'Standup', 'Retro', 'Backlog', 'Release'] },
  { id: 'swordtail', name: 'Cá kiếm', about: 'lúc nào cũng rút kiếm sẵn', len: 0.58, tall: 0.12, thick: 0.08,
    paint: (_, v) => (Math.abs(v - 0.05) < 0.1 ? ['#8f1c10'] : v < -0.6 ? ['#ffb08a', 1.1] : ['#f5411f', 1.45]),
    fin: '#ff6a33', tail: [0.38, 0.5, -0.5], dorsal: [0.36, 0.56, 0.17, 0.12], anal: [0.55, 0.7, 0.08, 0.06], y: [2.2, 4], speed: 0.6, school: 0.4, names: ['Lục Vân Tiên', 'Triệu Tử Long', 'Dế Mèn', 'Quan Công', 'Thạch Sanh', 'Zorro'] },
  { id: 'discus', name: 'Cá đĩa', about: 'tròn đều và biết mình đẹp', len: 1, tall: 0.3, thick: 0.075,
    paint: (t, v) => (Math.abs(t - 0.14) < 0.03 ? ['#5a2a1a'] : Math.sin(v * 16 + Math.sin(t * 14) * 1.6) > 0.15 ? ['#2fb8c8', 1.35] : ['#f0703a', 1.25]),
    fin: '#45b5c0', tail: [0.18, 0.6, 0], dorsal: [0.16, 0.92, 0.13, 0.1], anal: [0.3, 0.92, 0.13, 0.1], y: [1.9, 3.4], speed: 0.34, school: 0.45, names: ['Mâm Xôi', 'Bánh Tráng', 'Nón Lá', 'Trăng Rằm', 'Vinyl', 'Pizza'] },
  { id: 'goldfish', name: 'Cá vàng', about: 'quên bạn sau bảy giây', len: 0.85, tall: 0.19, thick: 0.15,
    paint: (t, v) => (v < -0.45 ? ['#ffc06a', 1.1] : Math.sin(t * 9 + v * 4) > 0.85 ? ['#fff2dc', 1.1] : ['#ff5a06', 1.35]),
    fin: '#ff7a1f', tail: [0.5, 1.05, 0.35], dorsal: [0.3, 0.68, 0.2, 0.14], anal: [0.66, 0.8, 0.14, 0.12], y: [1.6, 3.8], speed: 0.42, school: 0.2, names: ['Quên', 'Nhớ', 'Lại Quên', 'Ai Đấy', 'Vàng Bốn Số Chín', 'Gì Nhỉ'] },
  { id: 'clown', sea: true, name: 'Cá hề', about: 'đi đâu cũng nhớ nhà hải quỳ', len: 0.55, tall: 0.145, thick: 0.095,
    paint: (t) => { const d = Math.min(Math.abs(t - 0.24) - 0.045, Math.abs(t - 0.55) - 0.055, Math.abs(t - 0.9) - 0.03); return d < 0 ? ['#ffffff', 1.25] : d < 0.022 ? ['#15100e'] : ['#ff6a12', 1.55]; },
    fin: '#ff7f26', tail: [0.18, 0.7, -0.1], dorsal: [0.26, 0.82, 0.09, 0.05], anal: [0.55, 0.82, 0.09, 0.06], y: [1.3, 2.5], speed: 0.45, school: 0.45, names: ['Nem', 'Chả', 'Giò', 'Lụa', 'Ram', 'Chạo'] },
  { id: 'tang', sea: true, name: 'Cá đuôi gai xanh', about: 'hỏi đường ba lần vẫn lạc', len: 0.8, tall: 0.2, thick: 0.075,
    paint: (t, v) => (t > 0.86 ? ['#ffd21f', 1.4] : v > 0.12 && t > 0.2 && Math.abs(v - 0.42 - 0.2 * Math.sin(t * 6)) < 0.26 ? ['#0b1030'] : ['#1a5cff', 1.65]),
    fin: '#2a58d8', tail: [0.22, 0.7, 0.3], dorsal: [0.2, 0.92, 0.09, 0.04], anal: [0.42, 0.92, 0.09, 0.05], y: [2, 3.9], speed: 0.6, school: 0.3, names: ['Ô Tô', 'Rẽ Trái', 'Quay Đầu', 'Google Maps', 'Ngõ Cụt'] },
  { id: 'yellow', sea: true, name: 'Cá đuôi gai vàng', about: 'quả chanh biết bơi', len: 0.68, tall: 0.23, thick: 0.07,
    paint: (t) => (t > 0.9 ? ['#ffffff', 1.2] : ['#ffd80f', 1.5]),
    fin: '#ffdf2e', tail: [0.18, 0.6, 0.1], dorsal: [0.24, 0.92, 0.14, 0.08], anal: [0.42, 0.92, 0.13, 0.08], y: [1.8, 3.8], speed: 0.55, school: 0.35, names: ['Chanh', 'Bơ', 'Xoài', 'Mít', 'Chuối'] },
  { id: 'chromis', sea: true, name: 'Cá thia xanh', about: 'đông vui là chính', len: 0.42, tall: 0.13, thick: 0.065,
    paint: (_, v) => (v < -0.4 ? ['#c8fff0', 1.1] : ['#2fd0c8', 1.45]),
    fin: '#8af0e0', tail: [0.26, 0.6, 0.65], dorsal: [0.28, 0.78, 0.08, 0.05], anal: [0.55, 0.8, 0.07, 0.05], y: [2.4, 4.1], speed: 0.8, school: 1, names: ['Ngọc', 'Bích', 'Lam', 'Lục', 'Trúc', 'Mai', 'Lan', 'Cúc', 'Đào', 'Sen', 'Súng', 'Quỳnh'] },
  { id: 'gramma', sea: true, name: 'Cá hoàng gia', about: 'nửa tím nửa vàng, không chịu chọn phe', len: 0.44, tall: 0.12, thick: 0.075,
    paint: (t, v) => (t + v * 0.05 < 0.5 ? ['#8a1fd6', 1.6] : ['#ffc81f', 1.45]),
    fin: '#c98ae8', tail: [0.2, 0.62, 0.2], dorsal: [0.24, 0.8, 0.11, 0.06], anal: [0.55, 0.8, 0.09, 0.06], y: [1.4, 3], speed: 0.45, school: 0.15, names: ['Khoai', 'Môn', 'Ube', 'Nghệ', 'Tím'] },
  { id: 'cleaner', sea: true, name: 'Tôm bác sĩ', about: 'khám răng miễn phí', len: 0.36, tall: 0.1, thick: 0.08,
    paint: (_, v) => (v > 0.72 ? ['#ffffff', 1.3] : v > 0.25 ? ['#e8201c', 1.5] : ['#ffd9a8', 1.15]),
    fin: '#ffece0', tail: [0.18, 0.7, 0.1], dorsal: [0.02, 0.12, 0.2, -0.3], anal: [0.2, 0.85, 0.11, 0.03], y: [0, 0], speed: 0.16, school: 0, floor: true, names: ['Bác Sĩ Tôm', 'Nha Sĩ', 'Y Tá', 'Dược Sĩ', 'Lễ Tân'] },
];

/** Dựng một con cá dài 1 đơn vị, đầu hướng về +x. */
function shape(s: Species) {
  const high = (t: number) => Math.sin(Math.PI * 0.93 * t ** 0.6) ** 0.8;
  const px = (t: number) => 0.5 - t * 0.7;
  const c = new THREE.Color();
  const grid = (nu: number, nv: number, at: (u: number, v: number) => [number, number, number], tint: (u: number, v: number) => [string, number, number]) => {
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      pos.push(...at(i / nu, j / nv));
      const [hex, gain, alpha] = tint(i / nu, j / nv);
      c.set(hex).multiplyScalar(gain);
      col.push(c.r, c.g, c.b, alpha);
      if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  // Tia vây: vân mảnh chạy dọc, mép ngoài mỏng và trong hơn.
  const ray = (u: number, v: number): [string, number, number] => [s.fin, 0.75 + 0.45 * Math.abs(Math.sin(u * 28)) + v * 0.25, 0.92 - v * 0.45];
  const [long, wide, fork] = s.tail;
  const side = ([a, b, h, sweep]: Species['dorsal'], sign: number) =>
    grid(10, 4, (u, v) => {
      const t = a + (b - a) * (h > 0.4 ? u + (0.75 - u) * v ** 0.7 * 0.93 : u); // vây dài thì thuôn nhọn
      return [px(t) - v * v * sweep * (h > 0.4 ? 1 : 0.5 + u * 0.5), sign * (high(t) * s.tall * 0.9 + v * h * (h > 0.4 ? 0.8 + u * 0.2 : Math.sin(Math.PI * (0.18 + u * 0.72)) ** 0.8)), 0];
    }, ray);
  const pec = (sign: number) => grid(4, 3, (u, v) => [px(0.3) - v * 0.13 - u * 0.03, -s.tall * 0.3 - v * 0.05 + (u - 0.5) * 0.07 * (0.4 + v), sign * (s.thick * 0.85 + v * 0.07)], (u, v) => [s.fin, 1, 0.7 - v * 0.35]);
  const ball = (r: number, z: number, hex: string, x = 0) => {
    const g = new THREE.SphereGeometry(r, 10, 8).translate(px(0.12) + x, s.tall * 0.16, z);
    g.deleteAttribute('uv');
    c.set(hex);
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b, 1]).flat(), 4));
    return g;
  };
  const eye = s.thick * high(0.12) * 0.8, r = Math.min(s.tall, 0.15) * 0.19;
  return mergeGeometries([
    grid(26, 16, (t, a) => [px(t), Math.sin(a * Math.PI * 2) * high(t) * s.tall, Math.cos(a * Math.PI * 2) * high(t) * s.thick], (t, a) => {
      const v = Math.sin(a * Math.PI * 2), [hex, gain = 1] = s.paint(t, v);
      return [hex, gain * (0.92 + 0.16 * Math.sin(t * 60) * Math.sin(a * 50)), 1];
    }),
    ...[-1, 1].flatMap((z) => [ball(r, z * eye, '#f4efe0'), ball(r * 0.72, z * (eye + r * 0.42), '#08090c')]),
    grid(14, 6, (u, v) => {
      const k = u * 2 - 1, l = long * (1 - fork * (1 - Math.abs(k))) * v;
      return [px(0.98) - Math.cos(k * wide) * l, k * s.tall * 0.26 + Math.sin(k * wide) * l, 0];
    }, ray),
    side(s.dorsal, 1), side(s.anal, -1), pec(-1), pec(1),
  ]);
}

type Fish = { s: Species; name: string; i: number; p: THREE.Vector3; v: THREE.Vector3; goal: THREE.Vector3; wait: number; yaw: number; pitch: number; turn: number; swim: number; size: number; fright: number };
type Scape = { ground: (x: number, z: number) => number; obstacles: Obstacle[] };
export type Picked = { name: string; about: string; at: THREE.Vector3 };

export function buildFish(scene: THREE.Object3D, w: number, { ground, obstacles }: Scape, sea: boolean, eat: (much: number) => void) {
  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  const X = w / 2 - 0.35, Z = D / 2 - 0.35;
  const pickGoal = (s: Species, out: THREE.Vector3) => {
    out.set(rand(-X, X), rand(s.y[0], s.y[1]), rand(-0.6, Z));
    if (s.floor) out.y = ground(out.x, out.z);
    return out;
  };
  let fish: Fish[] = [];
  const groups = SPECIES.filter((s) => !!s.sea === sea).map((s) => {
    const geo = shape(s);
    const swim = new THREE.InstancedBufferAttribute(new Float32Array(CROWD * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aSwim', swim);
    const mat = wet(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, roughness: 0.38, metalness: 0.15 }), {
      caustic: 0.55, decl: 'attribute vec3 aSwim;', glow: sea ? 0.1 : 0,
      begin: 'float k = .5 - position.x; transformed.z += sin(aSwim.x - k * 4.2) * aSwim.y * k * k + aSwim.z * k * k;',
    });
    const mesh = new THREE.InstancedMesh(geo, mat, CROWD);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    for (let i = 0; i < CROWD; i++) mesh.setColorAt(i, new THREE.Color(s.tints ? s.tints[i % s.tints.length] : '#ffffff'));
    scene.add(mesh);
    return { s, own: [] as Fish[], mesh, swim, den: pickGoal(s, new THREE.Vector3()) };
  });
  /** Thêm hoặc bớt cho đủ số. drop: cá mới được thả từ mặt nước xuống. */
  const setCounts = (counts: Counts, drop = false) => {
    for (const { s, own, mesh, den } of groups) {
      const n = Math.min(CROWD, counts[s.id] ?? 0);
      own.length = Math.min(own.length, n);
      for (let i = own.length; i < n; i++) {
        const p = s.school > 0.5 ? den.clone().add(new THREE.Vector3(rand(-0.9, 0.9), rand(-0.4, 0.4), rand(-0.5, 0.5))) : pickGoal(s, new THREE.Vector3());
        if (drop) { p.x = rand(-X, X) * 0.6; if (!s.floor) p.y = SURFACE - 0.15; }
        const dir = Math.random() < 0.5 ? -1 : 1, lap = Math.floor(i / s.names.length);
        own.push({ s, name: s.names[i % s.names.length] + (lap ? ` ${lap + 1}` : ''), i, p, v: new THREE.Vector3(dir * s.speed * 0.5, 0, 0), goal: pickGoal(s, new THREE.Vector3()), wait: rand(2, 9), yaw: dir > 0 ? 0 : Math.PI, pitch: 0, turn: 0, swim: rand(0, 6), size: s.len * rand(0.85, 1.15), fright: 0 });
      }
      mesh.count = own.length;
    }
    fish = groups.flatMap((g) => g.own);
  };

  // Khoảnh khắc: mỗi con nhận một chỗ trong đội hình, đội hình chuyển động theo thời gian
  let act: MomentId | null = null, actFor = 0;
  const spot = (j: number, m: number, t: number, out: THREE.Vector3) => {
    const a = (j / m + t * 0.035) * Math.PI * 2, wide = Math.min(1, w / 10);
    switch (act) {
      case 'heart': return out.set(1.75 * wide * Math.sin(a) ** 3, 2.75 + (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * 0.098 * wide, 1.35);
      case 'ring': return out.set(Math.cos(a * 1) * X * 0.62, 2.9 + Math.sin(a) * 1.05, 1.1 + Math.sin(a * 2) * 0.35);
      case 'parade': { const u = t * 0.32 - j * 0.12; return out.set(Math.sin(u) * X * 0.88, 2.9 + Math.sin(u * 2) * 0.95, 0.75 + Math.cos(u) * 0.7); }
      case 'twister': { const h = j / m, b = t * 1.15 + h * 15; return out.set(Math.cos(b) * (0.35 + h * 0.75) * wide, 1.7 + h * 2.6, 0.75 + Math.sin(b) * (0.25 + h * 0.6)); }
      default: { const col = Math.ceil(Math.sqrt(m * 2.6)); return out.set(((j % col) / Math.max(1, col - 1) - 0.5) * Math.min(X * 1.5, 6), 2 + Math.floor(j / col) * 0.42 + Math.sin(t * 2 + j) * 0.06, Z); }
    }
  };

  // Thức ăn
  type Flake = { p: THREE.Vector3; age: number; spin: number; kind: FoodId; left: number };
  const KIND = { flake: { life: 24, float: 1.2, fall: 0.26, n: 12, size: 1, hue: '#e08a3a' }, pellet: { life: 26, float: 0, fall: 0.75, n: 9, size: 1.25, hue: '#8f4a22' }, wafer: { life: 60, float: 0, fall: 1.1, n: 2, size: 4.2, hue: '#4f6b2a' } };
  const MAX = 60;
  let flakes: Flake[] = [];
  const food = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.032, 0).scale(1.3, 0.4, 1), wet(new THREE.MeshStandardMaterial({ roughness: 0.8 })), MAX);
  food.setColorAt(0, new THREE.Color());
  food.frustumCulled = false;
  scene.add(food);

  const dummy = new THREE.Object3D(), acc = new THREE.Vector3(), d = new THREE.Vector3(), mid = new THREE.Vector3(), flow = new THREE.Vector3(), hue = new THREE.Color();
  dummy.rotation.order = 'YZX';

  const move = (f: Fish, own: Fish[], dt: number, calm: number, seat: THREE.Vector3 | null) => {
    const { s, p, v } = f;
    acc.set(0, 0, 0);
    f.fright = Math.max(0, f.fright - dt);
    f.wait -= dt;
    // Loài đi đàn dùng chung đích của con đầu đàn.
    if (s.school > 0.5) f.goal.copy(own[0].goal);
    if ((f.wait < 0 || p.distanceTo(f.goal) < 0.45) && (s.school <= 0.5 || f.i === 0)) { pickGoal(s, f.goal); f.wait = rand(5, 14); }

    let meal: Flake | null = null, near = s.floor ? 2.2 : 3.4;
    if (f.fright <= 0 && !seat) for (const k of flakes) {
      const far = k.p.distanceTo(p);
      if (far < near && (!s.floor || k.p.y < ground(k.p.x, k.p.z) + 0.5)) { near = far; meal = k; }
    }
    if (meal) {
      acc.addScaledVector(d.copy(meal.p).sub(p).normalize(), 3.2);
      if (near < 0.1 + f.size * 0.4) {
        // Vảy và viên thì nuốt luôn, bánh tảo thì gặm dần.
        const bite = meal.kind === 'wafer' ? dt * 0.12 : 1;
        meal.left -= bite;
        eat(bite);
        if (meal.left <= 0) flakes.splice(flakes.indexOf(meal), 1);
      }
    } else if (seat) {
      d.copy(seat).sub(p).multiplyScalar(1.7);
      acc.addScaledVector(d.clampLength(0, 2.2).sub(v), 3.4);
    } else acc.addScaledVector(d.copy(f.goal).sub(p).normalize(), 0.55);

    mid.set(0, 0, 0); flow.set(0, 0, 0);
    let n = 0;
    for (const o of fish) {
      if (o === f) continue;
      d.copy(p).sub(o.p);
      const far = d.length() || 0.01, room = (f.size + o.size) * (seat ? 0.28 : 0.55);
      if (far < room) acc.addScaledVector(d, (1.6 * (room - far)) / room / far);
      if (o.s === s && far < 1.7) { mid.add(o.p); flow.add(o.v); n++; }
    }
    if (n && s.school && !seat) {
      acc.addScaledVector(mid.divideScalar(n).sub(p), 0.7 * s.school);
      acc.addScaledVector(flow.divideScalar(n).sub(v), 1.1 * s.school);
    }
    if (!seat) for (const o of obstacles) {
      d.set(p.x - o.x, s.floor ? 0 : p.y - o.y, p.z - o.z);
      if (s.floor && o.y > ground(o.x, o.z) + 0.75) continue;
      const far = d.length() || 0.01, room = o.r + 0.12 + f.size * 0.5;
      if (far < room) acc.addScaledVector(d, (4.5 * (room - far)) / room / far);
    }
    // Sắp chạm kính thì quay đầu.
    acc.x -= Math.max(0, Math.abs(p.x) - X + 0.5) * 5 * Math.sign(p.x);
    acc.z -= Math.max(0, Math.abs(p.z) - Z + 0.3) * 5 * Math.sign(p.z);
    const low = s.floor ? 0 : ground(p.x, p.z) + 0.45;
    if (!s.floor) acc.y += Math.max(0, low - p.y) * 5 - Math.max(0, p.y - SURFACE + 0.3) * 5;
    acc.z *= 0.75;

    v.addScaledVector(acc, dt * (seat ? 1.4 : 0.6 + s.speed) * (f.fright > 0 ? 1.5 : 1));
    // Tép và cá chuột đi vài bước lại dừng bới cát.
    const pause = s.floor && !meal && f.fright <= 0 ? THREE.MathUtils.smoothstep(Math.sin(f.wait * 1.1 + f.i * 2), -0.2, 0.5) : 1;
    const top = seat ? 1.9 : s.speed * calm * (f.fright > 0 ? 3.4 : meal ? 1.9 : 1) * pause;
    const now = v.length();
    if (now > top) v.multiplyScalar(THREE.MathUtils.lerp(1, top / now, Math.min(1, dt * 4)));
    else if (!seat && now < top * 0.45 && now > 0.001) v.multiplyScalar(1 + dt * 2);
    if (s.floor) v.y = 0; else v.y *= 1 - Math.min(1, dt * 0.8);

    p.addScaledVector(v, dt);
    p.x = THREE.MathUtils.clamp(p.x, -X - 0.1, X + 0.1);
    p.z = THREE.MathUtils.clamp(p.z, -Z, Z);
    p.y = s.floor ? ground(p.x, p.z) + f.size * s.tall * 1.05 : THREE.MathUtils.clamp(p.y, low - 0.2, SURFACE - 0.12);

    const flat = Math.hypot(v.x, v.z), greet = seat && act === 'hello' && p.distanceTo(seat) < 0.5;
    if (flat > 0.02 || greet) {
      const want = greet ? -Math.PI / 2 + Math.sin(f.swim * 0.2 + f.i) * 0.35 : Math.atan2(-v.z, v.x);
      const gap = Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw));
      const step = gap * Math.min(1, dt * (f.fright > 0 ? 9 : 3.2));
      f.yaw += step;
      f.turn += (THREE.MathUtils.clamp(gap, -1, 1) * 0.35 - f.turn) * Math.min(1, dt * 5);
      f.pitch += (THREE.MathUtils.clamp(Math.atan2(v.y, flat), -0.5, 0.5) - (s.floor ? 0.12 : 0) - f.pitch) * Math.min(1, dt * 4);
    }
    f.swim += dt * (3 + (v.length() / f.size) * 5.5);
  };

  const place = () => {
    for (const { own, mesh, swim, s } of groups) {
      for (const f of own) {
        dummy.position.copy(f.p);
        dummy.rotation.set(0, f.yaw, f.pitch);
        dummy.scale.setScalar(f.size);
        dummy.updateMatrix();
        mesh.setMatrixAt(f.i, dummy.matrix);
        swim.setXYZ(f.i, f.swim, (s.tall > 0.3 ? 0.07 : 0.11) + Math.min(f.v.length() * 0.09, 0.12), f.turn);
      }
      mesh.instanceMatrix.needsUpdate = swim.needsUpdate = true;
    }
    flakes.forEach((k, i) => {
      dummy.position.copy(k.p);
      dummy.rotation.set(k.spin + k.age, k.spin * 2, k.age * 0.7);
      dummy.scale.setScalar(KIND[k.kind].size * Math.min(1, (KIND[k.kind].life - k.age) / 2) * (0.4 + 0.6 * k.left));
      if (k.kind === 'wafer') dummy.rotation.set(0, k.spin, 0);
      dummy.updateMatrix();
      food.setMatrixAt(i, dummy.matrix);
      food.setColorAt(i, hue.set(KIND[k.kind].hue));
    });
    food.count = flakes.length;
    food.instanceMatrix.needsUpdate = food.instanceColor!.needsUpdate = true;
  };
  const seat = new THREE.Vector3();

  return {
    setCounts: (counts: Counts, drop?: boolean) => { setCounts(counts, drop); place(); },
    play(id: MomentId) { act = id; actFor = 18; },
    get busy() { return flakes.length > 0 || !!act || fish.some((f) => f.fright > 0); },
    update(dt: number, night: number) {
      flakes = flakes.filter((k) => (k.age += dt) < KIND[k.kind].life);
      for (const k of flakes) {
        const bed = ground(k.p.x, k.p.z) + 0.03;
        if (k.p.y > bed) {
          // Nổi trên mặt một lúc rồi mới chìm.
          k.p.y = Math.max(bed, k.p.y - dt * (k.age < KIND[k.kind].float ? 0.03 : KIND[k.kind].fall));
          k.p.x += Math.sin(k.age * 2 + k.spin) * dt * 0.09;
        }
      }
      if (act && (actFor -= dt) < 0) act = null;
      const cast = act ? fish.reduce((n, f) => n + (f.s.floor ? 0 : 1), 0) : 0;
      let j = 0;
      for (const { own } of groups) for (const f of own) move(f, own, dt, 1 - night * 0.55, act && !f.s.floor ? spot(j++, cast, 18 - actFor, seat) : null);
      place();
    },
    feed(x: number, kind: FoodId = 'flake') {
      const at = THREE.MathUtils.clamp(x, -X, X);
      for (let i = 0; i < KIND[kind].n && flakes.length < MAX; i++) flakes.push({ p: new THREE.Vector3(THREE.MathUtils.clamp(at + rand(-0.45, 0.45), -X, X), SURFACE - 0.04, rand(-0.5, 1.2)), age: rand(0, 0.8), spin: rand(0, 6), kind, left: 1 });
    },
    /** Gõ vào kính ở (x, y): con nào ở gần thì giật mình phóng đi. */
    knock(x: number, y: number) {
      for (const f of fish) {
        d.set(f.p.x - x, f.p.y - y, (f.p.z - D / 2) * 0.35);
        const far = d.length();
        if (far > 2.3 || f.s.id === 'betta') continue; // Sếp không sợ ai
        f.fright = rand(0.5, 1.1);
        f.wait = -1;
        f.v.addScaledVector(d.normalize(), (2.3 - far) * 1.1 + 0.4);
      }
    },
    /** Con cá gần điểm bấm nhất, tính theo pixel trên màn hình. */
    pick(px: number, py: number, vw: number, vh: number, camera: THREE.Camera): Picked | null {
      let best: Fish | null = null, near = 1;
      for (const f of fish) {
        d.copy(f.p).project(camera);
        const far = Math.hypot(((d.x + 1) / 2) * vw - px, ((1 - d.y) / 2) * vh - py) / Math.max(20, (f.size * vh) / 11);
        if (far < near) { near = far; best = f; }
      }
      return best && { name: best.name, about: `${best.s.name}, ${best.s.about}`, at: best.p };
    },
  };
}

let album: Record<string, string> | null = null;
/** Ảnh chân dung từng loài cho trại cá, chụp một lần từ chính mô hình 3D. */
export function portraits() {
  if (album) return album;
  const shots: Record<string, string> = {};
  try {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(176, 104, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(), key = new THREE.DirectionalLight('#ffffff', 2.4);
    key.position.set(1, 3, 4);
    scene.add(key, new THREE.HemisphereLight('#ffffff', '#8fa8a0', 1.6));
    for (const s of SPECIES) {
      const geo = shape(s), mat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, roughness: 0.45, color: s.tints?.[0] ?? '#ffffff' });
      geo.computeBoundingBox();
      const { min, max } = geo.boundingBox!, mesh = new THREE.Mesh(geo, mat);
      const half = Math.max((max.x - min.x) / 2, ((max.y - min.y) / 2) * (176 / 104)) * 1.08, cx = (min.x + max.x) / 2, cy = (min.y + max.y) / 2;
      Object.assign(camera, { left: -half, right: half, top: (half * 104) / 176, bottom: (-half * 104) / 176, near: 0.1, far: 10 });
      camera.position.set(cx, cy, 5);
      camera.updateProjectionMatrix();
      scene.add(mesh);
      renderer.render(scene, camera);
      shots[s.id] = renderer.domElement.toDataURL('image/webp', 0.9);
      scene.remove(mesh);
      geo.dispose();
      mat.dispose();
    }
    renderer.dispose();
    renderer.forceContextLoss();
  } catch { /* không có WebGL thì danh sách chỉ hiện tên */ }
  return (album = shots);
}
