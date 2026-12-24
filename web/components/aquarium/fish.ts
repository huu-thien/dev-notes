import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Obstacle } from './scape';
import { D, SURFACE, wet } from './water';

type Paint = (t: number, v: number) => [string, number?]; // t: mũi 0 → đuôi 1, v: bụng -1 → lưng 1; số sau là độ rực
type Species = {
  name: string; about: string; n: number; len: number; tall: number; thick: number; paint: Paint;
  fin: string; tail: [long: number, spread: number, fork: number]; dorsal: [from: number, to: number, high: number, sweep: number]; anal: [number, number, number, number];
  y: [number, number]; speed: number; school: number; floor?: boolean; tints?: string[]; names: string[];
};

const SPECIES: Species[] = [
  { name: 'Cá neon', about: 'đi đâu cũng rủ cả hội', n: 20, len: 0.48, tall: 0.115, thick: 0.07,
    paint: (t, v) => (v > 0.02 && v < 0.62 && t > 0.08 && t < 0.86 ? ['#0094ff', 1.9] : v <= 0.02 && t > 0.42 ? ['#ff2a2a', 1.7] : v >= 0.62 ? ['#3b5a4c'] : ['#dfe8e2']),
    fin: '#cfe3df', tail: [0.2, 0.62, 0.55], dorsal: [0.42, 0.56, 0.1, 0.05], anal: [0.58, 0.78, 0.07, 0.05], y: [2.2, 3.6], speed: 0.75, school: 1,
    names: ['Bún', 'Phở', 'Miến', 'Hủ Tiếu', 'Bánh Canh', 'Mì Quảng', 'Cao Lầu', 'Bún Bò', 'Bún Chả', 'Bún Riêu', 'Bún Đậu', 'Mì Tôm', 'Nui', 'Bánh Đa', 'Bún Mắm', 'Bún Cá', 'Phở Cuốn', 'Phở Xào', 'Bánh Hỏi', 'Bún Ốc'] },
  { name: 'Cá bảy màu', about: 'chuyên khoe đuôi', n: 9, len: 0.5, tall: 0.11, thick: 0.075,
    paint: (t, v) => (t > 0.5 + v * 0.08 ? ['#ffffff', 1.3] : v > 0.5 ? ['#9fae9a'] : ['#f1f4e8']),
    fin: '#ffffff', tail: [0.36, 0.95, 0.12], dorsal: [0.42, 0.58, 0.17, 0.16], anal: [0.55, 0.68, 0.06, 0.05], y: [3, 4.3], speed: 0.6, school: 0.35,
    tints: ['#ff4326', '#ff9a1f', '#4d8dff', '#ffd23e', '#c55cff'], names: ['Tít', 'Tèo', 'Tũn', 'Bông', 'Nơ', 'Kẹo', 'Mứt', 'Lụa', 'Hoa Hậu'] },
  { name: 'Cá thần tiên', about: 'đi chậm cho sang', n: 3, len: 0.8, tall: 0.27, thick: 0.075,
    paint: (t, v) => (Math.abs(t - 0.13) < 0.035 || Math.abs(t - 0.45) < 0.055 || Math.abs(t - 0.84) < 0.05 ? ['#23262a'] : v > 0.45 && t < 0.5 ? ['#e8b04a', 1.2] : ['#e9efec', 1.15]),
    fin: '#e2dcc4', tail: [0.26, 0.6, 0.2], dorsal: [0.34, 0.9, 0.46, 0.3], anal: [0.34, 0.9, 0.52, 0.36], y: [2, 3.6], speed: 0.38, school: 0.25, names: ['Bà Hoàng', 'Quý Cô', 'Thiếu Gia'] },
  { name: 'Cá betta', about: 'nhận cả bể là của mình', n: 1, len: 0.62, tall: 0.14, thick: 0.1,
    paint: (t, v) => [t < 0.2 ? '#3a1450' : v > 0.3 ? '#4a35e0' : '#7a2be8', 1.3],
    fin: '#d61f6d', tail: [0.62, 1.25, -0.1], dorsal: [0.4, 0.8, 0.36, 0.3], anal: [0.35, 0.95, 0.34, 0.26], y: [1.9, 3.8], speed: 0.42, school: 0, names: ['Sếp'] },
  { name: 'Cá chuột', about: 'nhân viên dọn vệ sinh', n: 5, len: 0.48, tall: 0.15, thick: 0.12,
    paint: (t, v) => (v > 0.35 && t > 0.2 ? ['#4a4036'] : t < 0.17 && t > 0.08 && v > -0.2 ? ['#3a332c'] : ['#e6cfae', 1.1]),
    fin: '#d9c8a8', tail: [0.22, 0.6, 0.35], dorsal: [0.3, 0.46, 0.18, 0.08], anal: [0.68, 0.8, 0.07, 0.06], y: [0, 0], speed: 0.4, school: 0.3, floor: true, names: ['Ca Sáng', 'Ca Chiều', 'Ca Đêm', 'Tăng Ca', 'Thực Tập'] },
  { name: 'Tép đỏ', about: 'ăn cả ngày không ngẩng đầu', n: 10, len: 0.27, tall: 0.11, thick: 0.08,
    paint: (t) => (Math.sin(t * 24) > 0.55 ? ['#ffe9dc', 1.1] : ['#f02d1c', 1.5]),
    fin: '#ff6a4d', tail: [0.18, 0.7, 0.1], dorsal: [0.3, 0.5, 0.01, 0], anal: [0.2, 0.85, 0.09, 0.03], y: [0, 0], speed: 0.13, school: 0, floor: true, names: ['Ớt', 'Tiêu', 'Tỏi', 'Hành', 'Sả', 'Gừng', 'Riềng', 'Nghệ', 'Mắm', 'Muối'] },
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
export type Picked = { name: string; about: string; at: THREE.Vector3 };

export function buildFish(scene: THREE.Scene, w: number, ground: (x: number, z: number) => number, obstacles: Obstacle[]) {
  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  const X = w / 2 - 0.35, Z = D / 2 - 0.35;
  const pickGoal = (s: Species, out: THREE.Vector3) => {
    out.set(rand(-X, X), rand(s.y[0], s.y[1]), rand(-0.6, Z));
    if (s.floor) out.y = ground(out.x, out.z);
    return out;
  };
  const fish: Fish[] = [];
  const crowd = w < 8 ? 0.6 : 1;
  const groups = SPECIES.map((s) => {
    const n = Math.ceil(s.n * crowd);
    const geo = shape(s);
    const swim = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aSwim', swim);
    const mat = wet(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, roughness: 0.38, metalness: 0.15 }), {
      caustic: 0.55, decl: 'attribute vec3 aSwim;',
      begin: 'float k = .5 - position.x; transformed.z += sin(aSwim.x - k * 4.2) * aSwim.y * k * k + aSwim.z * k * k;',
    });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    const den = pickGoal(s, new THREE.Vector3());
    const own: Fish[] = Array.from({ length: n }, (_, i) => {
      const p = s.school > 0.5 ? den.clone().add(new THREE.Vector3(rand(-0.9, 0.9), rand(-0.4, 0.4), rand(-0.5, 0.5))) : pickGoal(s, new THREE.Vector3());
      const dir = Math.random() < 0.5 ? -1 : 1;
      mesh.setColorAt(i, new THREE.Color(s.tints ? s.tints[i % s.tints.length] : '#ffffff'));
      return { s, name: s.names[i], i, p, v: new THREE.Vector3(dir * s.speed * 0.5, 0, 0), goal: pickGoal(s, new THREE.Vector3()), wait: rand(2, 9), yaw: dir > 0 ? 0 : Math.PI, pitch: 0, turn: 0, swim: rand(0, 6), size: s.len * rand(0.85, 1.15), fright: 0 };
    });
    fish.push(...own);
    return { s, own, mesh, swim };
  });

  // Thức ăn
  type Flake = { p: THREE.Vector3; age: number; spin: number };
  const MAX = 60;
  let flakes: Flake[] = [];
  const food = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.032, 0).scale(1.3, 0.4, 1), wet(new THREE.MeshStandardMaterial({ color: '#e08a3a', roughness: 0.8 })), MAX);
  food.frustumCulled = false;
  scene.add(food);

  const dummy = new THREE.Object3D(), acc = new THREE.Vector3(), d = new THREE.Vector3(), mid = new THREE.Vector3(), flow = new THREE.Vector3();
  dummy.rotation.order = 'YZX';

  const move = (f: Fish, own: Fish[], dt: number, calm: number) => {
    const { s, p, v } = f;
    acc.set(0, 0, 0);
    f.fright = Math.max(0, f.fright - dt);
    f.wait -= dt;
    // Loài đi đàn dùng chung đích của con đầu đàn.
    if (s.school > 0.5) f.goal.copy(own[0].goal);
    if ((f.wait < 0 || p.distanceTo(f.goal) < 0.45) && (s.school <= 0.5 || f.i === 0)) { pickGoal(s, f.goal); f.wait = rand(5, 14); }

    let meal: Flake | null = null, near = s.floor ? 2.2 : 3.4;
    if (f.fright <= 0) for (const k of flakes) {
      const far = k.p.distanceTo(p);
      if (far < near && (!s.floor || k.p.y < ground(k.p.x, k.p.z) + 0.5)) { near = far; meal = k; }
    }
    if (meal) {
      acc.addScaledVector(d.copy(meal.p).sub(p).normalize(), 3.2);
      if (near < 0.1 + f.size * 0.4) flakes.splice(flakes.indexOf(meal), 1);
    } else acc.addScaledVector(d.copy(f.goal).sub(p).normalize(), 0.55);

    mid.set(0, 0, 0); flow.set(0, 0, 0);
    let n = 0;
    for (const o of fish) {
      if (o === f) continue;
      d.copy(p).sub(o.p);
      const far = d.length() || 0.01, room = (f.size + o.size) * 0.55;
      if (far < room) acc.addScaledVector(d, (1.6 * (room - far)) / room / far);
      if (o.s === s && far < 1.7) { mid.add(o.p); flow.add(o.v); n++; }
    }
    if (n && s.school) {
      acc.addScaledVector(mid.divideScalar(n).sub(p), 0.7 * s.school);
      acc.addScaledVector(flow.divideScalar(n).sub(v), 1.1 * s.school);
    }
    for (const o of obstacles) {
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

    v.addScaledVector(acc, dt * (0.6 + s.speed) * (f.fright > 0 ? 1.5 : 1));
    // Tép và cá chuột đi vài bước lại dừng bới cát.
    const pause = s.floor && !meal && f.fright <= 0 ? THREE.MathUtils.smoothstep(Math.sin(f.wait * 1.1 + f.i * 2), -0.2, 0.5) : 1;
    const top = s.speed * calm * (f.fright > 0 ? 3.4 : meal ? 1.9 : 1) * pause;
    const now = v.length();
    if (now > top) v.multiplyScalar(THREE.MathUtils.lerp(1, top / now, Math.min(1, dt * 4)));
    else if (now < top * 0.45 && now > 0.001) v.multiplyScalar(1 + dt * 2);
    if (s.floor) v.y = 0; else v.y *= 1 - Math.min(1, dt * 0.8);

    p.addScaledVector(v, dt);
    p.x = THREE.MathUtils.clamp(p.x, -X - 0.1, X + 0.1);
    p.z = THREE.MathUtils.clamp(p.z, -Z, Z);
    p.y = s.floor ? ground(p.x, p.z) + f.size * s.tall * 1.05 : THREE.MathUtils.clamp(p.y, low - 0.2, SURFACE - 0.12);

    const flat = Math.hypot(v.x, v.z);
    if (flat > 0.02) {
      const want = Math.atan2(-v.z, v.x);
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
      dummy.scale.setScalar(Math.min(1, (24 - k.age) / 2));
      dummy.updateMatrix();
      food.setMatrixAt(i, dummy.matrix);
    });
    food.count = flakes.length;
    food.instanceMatrix.needsUpdate = true;
  };
  place();

  return {
    get hungry() { return flakes.length > 0 || fish.some((f) => f.fright > 0); },
    update(dt: number, night: number) {
      flakes = flakes.filter((k) => (k.age += dt) < 24);
      for (const k of flakes) {
        const bed = ground(k.p.x, k.p.z) + 0.03;
        if (k.p.y > bed) {
          // Nổi trên mặt một lúc rồi mới chìm.
          k.p.y = Math.max(bed, k.p.y - dt * (k.age < 1.2 ? 0.03 : 0.26));
          k.p.x += Math.sin(k.age * 2 + k.spin) * dt * 0.09;
        }
      }
      for (const { own } of groups) for (const f of own) move(f, own, dt, 1 - night * 0.55);
      place();
    },
    feed(x: number) {
      const at = THREE.MathUtils.clamp(x, -X, X);
      for (let i = 0; i < 12 && flakes.length < MAX; i++) flakes.push({ p: new THREE.Vector3(THREE.MathUtils.clamp(at + rand(-0.45, 0.45), -X, X), SURFACE - 0.04, rand(-0.5, 1.2)), age: rand(0, 0.8), spin: rand(0, 6) });
    },
    /** Gõ vào kính ở (x, y): con nào ở gần thì giật mình phóng đi. */
    knock(x: number, y: number) {
      for (const f of fish) {
        d.set(f.p.x - x, f.p.y - y, (f.p.z - D / 2) * 0.35);
        const far = d.length();
        if (far > 2.3 || f.s.name === 'Cá betta') continue; // Sếp không sợ ai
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
