import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { THEMES, type ThemeId } from './themes';
import { D, SURFACE, SWAY, wet } from './water';

/** Ngẫu nhiên có hạt giống, để lần nào mở bể cũng cùng một bố cục. */
const seeded = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const bump = (x: number, y: number, z: number) =>
  Math.sin(x * 1.7 + y * 2.3) * Math.cos(z * 1.9 - y) * 0.5 + Math.sin(x * 4.1 - z * 3.7 + y * 3.1) * 0.27 + Math.sin(x * 9.7 + z * 8.3) * Math.cos(y * 9.1) * 0.12;

export type Obstacle = { x: number; y: number; z: number; r: number };

const mound = (x: number, z: number, cx: number, cz: number, sx: number, sz: number) => Math.exp(-(((x - cx) / sx) ** 2) - ((z - cz) / sz) ** 2);

/** Đá mỗi bể một kiểu: màu [h, s, l], màu lớp phủ phía trên, phủ nhiều ít, độ gồ ghề. */
const STONE: Record<ThemeId, { hsl: [number, number, number]; cover: string; much: number; ridge: number }> = {
  bonsai: { hsl: [0.42, 0.04, 0.5], cover: '#4e7a34', much: 0.75, ridge: 0 },
  iwagumi: { hsl: [0.57, 0.1, 0.34], cover: '#5d7d45', much: 0.18, ridge: 0.16 },
  jungle: { hsl: [0.3, 0.05, 0.36], cover: '#4c7a2c', much: 0.9, ridge: 0.04 },
  coral: { hsl: [0.93, 0.14, 0.44], cover: '#a8507f', much: 0.6, ridge: 0.1 },
  ruins: { hsl: [0.12, 0.09, 0.5], cover: '#557f45', much: 0.55, ridge: 0.02 },
  blackwater: { hsl: [0.08, 0.14, 0.34], cover: '#5a4326', much: 0.4, ridge: 0 },
};

export function buildScape(scene: THREE.Object3D, w: number, id: ThemeId) {
  const theme = THEMES[id], look = STONE[id];
  const rnd = seeded(20), rand = (a: number, b: number) => a + rnd() * (b - a);
  const k = w / 10; // bể hẹp trên điện thoại thì dồn bố cục lại
  const treeX = -1.35 * k, lampX = 2.55 * k;
  const ground = (x: number, z: number) => {
    const back = (D / 2 - z) / D;
    const lump = bump(x * 0.6, 0, z * 0.6) * 0.07;
    switch (id) {
      case 'bonsai': return 0.34 + back * 0.5 + mound(x, z, treeX, -0.35, 2.1 * k + 0.2, 1.25) * 0.75 + lump;
      case 'iwagumi': return 0.36 + back * 0.55 + mound(x, z, 1.1 * k, -0.6, 2.6 * k, 1.5) * 0.6 + mound(x, z, -3.4 * k, -0.8, 1.5 * k, 1.2) * 0.3 + lump;
      case 'jungle': return 0.36 + back * 0.75 + mound(x, z, -0.4 * k, -0.4, 2 * k, 1.2) * 0.4 + lump;
      case 'coral': return 0.3 + back * 0.3 + mound(x, z, -2.9 * k, -0.7, 1.7 * k, 1.2) * 0.6 + mound(x, z, 2.7 * k, -0.6, 1.8 * k, 1.2) * 0.7 + lump;
      case 'ruins': return 0.34 + back * 0.4 + mound(x, z, 1.5 * k, -0.7, 2.4 * k, 1.4) * 0.3 + lump;
      case 'blackwater': return 0.3 + back * 0.35 + mound(x, z, -2.6 * k, -0.8, 1.8 * k, 1.2) * 0.3 + lump * 1.3;
    }
  };
  const cast = (m: THREE.Mesh) => { m.castShadow = m.receiveShadow = true; scene.add(m); return m; };

  // ---------- nền ----------
  const nx = 120, nz = 48;
  const sand = new THREE.PlaneGeometry(w, D, nx, nz).rotateX(-Math.PI / 2);
  const sp = sand.attributes.position;
  for (let i = 0; i < sp.count; i++) sp.setY(i, ground(sp.getX(i), sp.getZ(i)));
  sand.computeVertexNormals();
  const soil = wet(new THREE.MeshStandardMaterial({ color: theme.sand, roughness: 0.95 }), { grain: [26, 26, 26, 0.75], caustic: 1.1 });
  scene.add(Object.assign(new THREE.Mesh(sand, soil), { receiveShadow: true }));
  const cut = new THREE.PlaneGeometry(w, 1, nx, 1); // mặt cắt nền nhìn qua kính trước
  const cp = cut.attributes.position;
  for (let i = 0; i < cp.count; i++) cp.setXYZ(i, cp.getX(i), cp.getY(i) > 0 ? ground(cp.getX(i), D / 2) : 0, D / 2 - 0.01);
  scene.add(new THREE.Mesh(cut, wet(new THREE.MeshStandardMaterial({ color: theme.cut, roughness: 1 }), { grain: [22, 30, 22, 0.8], caustic: 0.2 })));

  // ---------- đá cuội ----------
  const stone = wet(new THREE.MeshStandardMaterial({ color: '#8f9a96', roughness: 0.8, vertexColors: true }), { grain: [3.2, 5, 3.2, 0.7] });
  const cover = new THREE.Color(look.cover);
  const obstacles: Obstacle[] = [], stones: THREE.BufferGeometry[] = [];
  const rock = (x: number, z: number, r: number, tone = 1, flat = 0.72) => {
    const g = new THREE.IcosahedronGeometry(1, r > 0.25 ? 11 : 2);
    const p = g.attributes.position, s = rnd() * 50, colors: number[] = [], c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      const d = 1 + bump(v.x * 1.3 + s, v.y * 1.3, v.z * 1.3) * 0.26 + bump(v.x * 5 + s, v.y * 5, v.z * 5) * 0.045
        - look.ridge * Math.abs(Math.sin(v.y * 5 + v.x * 3.4 + bump(v.x * 2 + s, v.y, v.z * 2) * 3));
      v.multiplyScalar(d * r);
      p.setXYZ(i, v.x * 1.15, v.y * flat, v.z);
      c.setHSL(look.hsl[0], look.hsl[1], look.hsl[2] * tone).lerp(cover, THREE.MathUtils.smoothstep(v.y / r + bump(v.x * 4 + s, v.y, v.z * 4) * 0.7, 0.35, 0.95) * look.much);
      colors.push(c.r * 2, c.g * 2, c.b * 2);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    const y = ground(x, z) + r * flat * 0.3;
    g.rotateZ(rand(-0.2, 0.2)).rotateY(rand(0, 6)).translate(x, y, z);
    const round = mergeVertices(g); // gộp đỉnh để pháp tuyến mượt, không lộ mặt tam giác
    round.computeVertexNormals();
    stones.push(round);
    if (r > 0.3) obstacles.push({ x, y, z, r: r * 1.15 });
    return new THREE.Vector3(x, y + r * flat * 0.85, z);
  };
  const pebbles = (n: number, place: () => [x: number, z: number], big = 0.12) => { for (let i = 0; i < n; i++) rock(...place(), rand(0.035, big), rand(0.7, 1.3), 0.6); };
  const layStones = () => cast(new THREE.Mesh(mergeGeometries(stones), stone));
  // ---------- gỗ lũa ----------
  const limbs: THREE.BufferGeometry[] = [];
  const limb = (pts: number[][], r0: number, r1: number, ring = 14, fine = 14) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const seg = fine * pts.length;
    const g = new THREE.TubeGeometry(curve, seg, 1, ring);
    const p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i <= seg; i++) {
      curve.getPointAt(i / seg, c);
      const r = THREE.MathUtils.lerp(r0, r1, (i / seg) ** 0.8);
      for (let j = 0; j <= ring; j++) {
        const n = i * (ring + 1) + j, a = (j / ring) * Math.PI * 2;
        const twist = 1 + 0.2 * Math.sin(a * 3 + i * 0.32) + 0.09 * Math.sin(a * 7 - i * 0.5) + 0.1 * Math.sin(i * 0.9);
        v.fromBufferAttribute(p, n).sub(c).multiplyScalar(r * twist).add(c);
        p.setXYZ(n, v.x, v.y, v.z);
      }
    }
    g.computeVertexNormals();
    limbs.push(g);
    return (t: number) => curve.getPointAt(t).toArray();
  };
  const timber = (hue: string) => cast(new THREE.Mesh(mergeGeometries(limbs), wet(new THREE.MeshStandardMaterial({ color: hue, roughness: 0.85 }), { grain: [9, 2.6, 9, 0.85] })));

  // ---------- cây ----------
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  const plant = (geo: THREE.BufferGeometry, n: number, place: (i: number) => THREE.ColorRepresentation | null, shadow = true, sway = SWAY, night = 0) => {
    const mat = wet(new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide, vertexColors: true }), { world: sway, caustic: 0.75, glow: night });
    if (!night) mat.emissive.set('#3a7a22').multiplyScalar(0.048);
    const m = new THREE.InstancedMesh(geo, mat, n);
    let used = 0;
    for (let i = 0; i < n; i++) {
      dummy.rotation.set(0, 0, 0, 'XYZ');
      dummy.scale.setScalar(1);
      const tint = place(i);
      if (tint === null) continue;
      dummy.updateMatrix();
      m.setMatrixAt(used, dummy.matrix);
      m.setColorAt(used++, color.set(tint));
    }
    m.count = used;
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    scene.add(m);
  };
  /** Một chiếc lá: hẹp ở gốc và ngọn, cong ra trước, gốc tối hơn ngọn. */
  const leaf = (len: number, wide: number, curl: number, seg: number, fold = 0.25) => {
    const g = new THREE.PlaneGeometry(1, 1, fold ? 2 : 1, seg).translate(0, 0.5, 0);
    const p = g.attributes.position, c: number[] = [];
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i), side = p.getX(i), half = Math.sin(Math.PI * Math.min(t * 0.86 + 0.12, 1)) ** 0.8 * wide;
      p.setXYZ(i, side * 2 * half, Math.cos(t * curl) * t * len, Math.sin(t * curl) * t * len + Math.abs(side) * half * fold * 2);
      const v = 0.42 + 0.72 * t;
      c.push(v, v, v);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.computeVertexNormals();
    return g;
  };
  const tuft = (n: number, geo: () => THREE.BufferGeometry, tilt: number) =>
    mergeGeometries(Array.from({ length: n }, (_, i) => geo().rotateX(rand(tilt * 0.3, tilt)).rotateY((i / n) * Math.PI * 2 + rand(-0.4, 0.4))));

  /** Thảm cỏ. bare: chỗ nào để trống. */
  const lawn = (n: number, bare: (x: number, z: number) => boolean, size = 1, hue = 0.26) => plant(tuft(6, () => leaf(rand(0.13, 0.24), 0.008, rand(0.2, 0.6), 2, 0), 0.55), Math.round(n * k + 1200), () => {
    const x = rand(-w / 2 + 0.04, w / 2 - 0.04), z = rand(-1.6, 1.94);
    if (bare(x, z)) return null;
    dummy.position.set(x, ground(x, z) - 0.015, z);
    dummy.rotation.set(rand(-0.15, 0.15), rnd() * 6.3, rand(-0.15, 0.15));
    dummy.scale.setScalar(rand(0.65, 1.25) * size * (1 + 0.25 * bump(x, 1, z)));
    return color.setHSL(rand(hue - 0.03, hue + 0.03), rand(0.72, 0.9), rand(0.2, 0.31)).getHex();
  }, false);

  /** Cây cắt cắm: từng thân, mỗi đốt một vòng lá, ngọn đổi màu dần. */
  const stemBed = (stems: { x: number; z: number; h: number; red: boolean }[]) => {
    const nodes = stems.flatMap((s) => Array.from({ length: Math.ceil(s.h / 0.105) }, (_, j) => ({ ...s, y: j * 0.105, t: (j * 0.105) / s.h })));
    plant(tuft(5, () => leaf(rand(0.17, 0.22), 0.036, 0.5, 4), 1.15), nodes.length, (i) => {
      const n = nodes[i];
      dummy.position.set(n.x + Math.sin(n.y * 1.8 + n.x * 9) * 0.05, ground(n.x, n.z) + n.y, n.z);
      dummy.rotation.set(rand(-0.15, 0.15), i * 2.4, rand(-0.15, 0.15));
      dummy.scale.setScalar((0.65 + 0.5 * Math.sin(n.t * 2.4)) * rand(0.85, 1.1));
      return color.set(n.red ? '#7f9a35' : '#4c9a32').lerp(new THREE.Color(n.red ? '#e2503f' : '#a5d84c'), n.t ** 1.5 * 0.9).getHex();
    });
  };

  /** Rong lá dài, chạm mặt nước thì nằm rạp theo dòng. */
  const reeds = (n: number, x0: number, x1: number, low = 2.2, hue = 0.27) => plant(leaf(1, 0.03, 0.35, 16, 0.1), Math.round(n * Math.max(k, 0.6)), () => {
    const x = rand(x0, x1), z = rand(-1.8, -0.7);
    dummy.position.set(x, ground(x, z) - 0.03, z);
    dummy.rotation.set(rand(-0.12, 0.05), rand(-0.9, 0.9), rand(-0.08, 0.12));
    const h = rand(low, SURFACE - 1.1);
    dummy.scale.set(rand(1.1, 1.9), h, h * 0.8);
    return color.setHSL(rand(hue - 0.03, hue + 0.03), 0.6, rand(0.25, 0.36)).getHex();
  });

  /** Bụi lá tròn mọc quanh các điểm cho trước; có y thì bám trên gỗ, đá. */
  const bushes = (n: number, spots: number[][], size = 1) => plant(leaf(0.36, 0.1, 0.95, 7, 0.3), n, (i) => {
    const [sx, sz, sy] = spots[i % spots.length], a = rnd() * 6.3;
    const x = sx + Math.cos(a) * 0.1, z = sz + Math.sin(a) * 0.1;
    dummy.position.set(x, (sy ?? ground(x, z)) + rand(0, 0.12), z);
    dummy.rotation.set(rand(0.25, 0.95), a, 0, 'YXZ');
    dummy.scale.setScalar(rand(0.6, 1.15) * size);
    return color.setHSL(rand(0.3, 0.35), 0.55, rand(0.2, 0.3)).getHex();
  });

  /** Bèo nổi trên mặt nước. */
  const floaters = (n: number, x0: number, x1: number) => plant(tuft(7, () => leaf(rand(0.13, 0.2), 0.05, 0.3, 3, 0.1), 1.5), n, () => {
    dummy.position.set(rand(x0, x1), SURFACE - 0.02, rand(-1.7, 1.5));
    dummy.rotation.set(0, rnd() * 6.3, 0);
    dummy.scale.setScalar(rand(0.7, 1.3));
    return color.setHSL(rand(0.23, 0.3), 0.65, rand(0.28, 0.4)).getHex();
  }, true, '');

  // Khối đặc có màu theo từng đỉnh (san hô, cột đá)
  type Tint = (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color;
  const solids: THREE.BufferGeometry[] = [];
  const solid = (g: THREE.BufferGeometry, tint: Tint) => {
    g.deleteAttribute('uv');
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); // gộp khối đòi khối nào cũng có index
    g.computeVertexNormals();
    const p = new THREE.Vector3(), n = new THREE.Vector3(), out: number[] = [];
    for (let i = 0; i < g.attributes.position.count; i++) {
      const c = tint(p.fromBufferAttribute(g.attributes.position, i), n.fromBufferAttribute(g.attributes.normal, i));
      out.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(out, 3));
    solids.push(g);
  };
  const setSolids = (glow: number, rough: number) =>
    cast(new THREE.Mesh(mergeGeometries(solids), wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, side: THREE.DoubleSide }), { grain: [12, 12, 12, 0.35], glow })));
  const turned = (pts: number[][], sides: number) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), sides);

  const glow = new THREE.PointLight('#ff9a3d', 0, 4.5, 1.6); // bể nào cũng đúng một đèn, đổi bể không phải biên dịch lại shader
  let shine = 0;
  let flame: THREE.MeshBasicMaterial | null = null;
  const lampAt = (hue: string, power: number, x: number, y: number, z: number, parent = scene) => { glow.color.set(hue); shine = power; glow.position.set(x, y, z); parent.add(glow); };

  const bonsai = () => {
    rock(treeX - 1.35 * k, 0.35, 0.62, 0.9); rock(treeX + 1.25 * k, 0.15, 0.5); rock(treeX - 0.55 * k, 0.95, 0.34, 1.1); rock(treeX + 1.9 * k, 0.75, 0.27, 0.8);
    rock(lampX + 1.05 * k, -0.35, 0.72, 0.85, 0.9); rock(lampX + 0.95 * k, 0.75, 0.3, 1.1); rock(-w * 0.42, -0.6, 0.55, 0.8);
    pebbles(46, () => [rnd() < 0.6 ? treeX + rand(-2.3, 2.6) * k : lampX + rand(-1, 1.7) * k, rand(0.7, 1.75)]);
    layStones();

    const pads: THREE.Vector4[] = [];
    const trunk = limb([[-0.35, -0.3, 0.1], [-0.12, 0.35, 0.05], [0.3, 0.85, 0], [0.18, 1.4, -0.1], [-0.2, 1.85, -0.1], [-0.1, 2.35, -0.05]], 0.36, 0.09);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.4, l = rand(0.6, 1.05);
      limb([[-0.28, 0.15, 0.08], [Math.cos(a) * l * 0.5 - 0.25, 0.02, Math.sin(a) * l * 0.4], [Math.cos(a) * l * 1.1 - 0.2, -0.38, Math.sin(a) * l * 0.8]], 0.17, 0.03);
    }
    const branch = (t: number, dx: number, dy: number, dz: number, size: number) => {
      const [x, y, z] = trunk(t);
      const at = limb([[x, y, z], [x + dx * 0.35, y + dy * 0.1 + 0.07, z + dz * 0.4], [x + dx * 0.7, y + dy * 0.75, z + dz * 0.75], [x + dx, y + dy, z + dz]], 0.12 - t * 0.04, 0.025);
      pads.push(new THREE.Vector4(x + dx, y + dy + 0.08, z + dz, size), new THREE.Vector4(...(at(0.66) as [number, number, number]), size * 0.62));
      for (const s of [-1, 1]) {
        const [bx, by, bz] = at(0.6), ex = bx + dx * 0.22, ez = bz + s * 0.42;
        limb([[bx, by, bz], [bx + dx * 0.1, by + 0.05, bz + s * 0.22], [ex, by + 0.14, ez]], 0.045, 0.014);
        pads.push(new THREE.Vector4(ex, by + 0.2, ez, size * 0.7));
      }
    };
    const spread = Math.max(k, 0.6);
    branch(0.42, 1.55 * spread, 0.12, 0.25, 0.62); branch(0.58, -1.45 * spread, 0.18, 0.1, 0.6);
    branch(0.72, 1.05 * spread, 0.34, -0.3, 0.5); branch(0.82, -0.85 * spread, 0.36, 0.25, 0.46);
    pads.push(new THREE.Vector4(...(trunk(1) as [number, number, number]), 0.52), new THREE.Vector4(0.15, 2.3, 0.2, 0.36));
    const tree = new THREE.Vector3(treeX, ground(treeX, -0.35), -0.35);
    timber('#7d5233').position.copy(tree);
    obstacles.push({ x: tree.x, y: tree.y + 0.6, z: tree.z, r: 0.55 }, ...pads.map((p) => ({ x: tree.x + p.x, y: tree.y + p.y, z: tree.z + p.z, r: p.w * 0.85 })));

    // Tán rêu
    const moss = tuft(5, () => leaf(rand(0.07, 0.12), 0.013, 0.7, 2, 0), 1.25);
    const greens = ['#3f8a1f', '#5aa626', '#2f7826', '#7dbb30'];
    plant(moss, 6500, () => {
      const p = pads[Math.floor(rnd() ** 1.15 * pads.length)];
      const a = rnd() * Math.PI * 2, u = rnd() * 1.55 - 0.55, r = Math.sqrt(Math.max(1 - Math.min(u, 1) ** 2, 0));
      const lump = p.w * (0.82 + 0.25 * bump(a * 2, u * 3, p.x * 5));
      const n = new THREE.Vector3(Math.cos(a) * r, Math.min(u, 1), Math.sin(a) * r);
      dummy.position.set(p.x + n.x * lump, p.y + n.y * lump * 0.5, p.z + n.z * lump * 0.85).add(tree);
      dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.clone().setY(n.y + 0.5).normalize());
      dummy.scale.setScalar(rand(0.75, 1.45));
      return color.set(greens[Math.floor(rnd() * 4)]).multiplyScalar(0.55 + 0.6 * Math.max(n.y, 0)).getHex();
    });

    // Chừa một lối cát dẫn tới đèn đá
    const path = (x: number, z: number) => Math.abs(x - (0.95 * k + Math.sin(z * 1.4 + 0.6) * 0.45 * k + (z < 0 ? -z * 0.7 * k : 0)));
    lawn(7600, (x, z) => path(x, z) < (0.42 + 0.12 * bump(x * 3, 0, z * 4)) * Math.max(k, 0.7) || Math.hypot(x - lampX, z - 0.35) < 0.3);
    stemBed(Array.from({ length: Math.ceil(90 * Math.max(k, 0.6)) }, () => {
      const left = rnd() < 0.5, x = left ? rand(-w / 2 + 0.15, -w * 0.22) : rand(w * 0.13, w * 0.33);
      const edge = left ? (-x - w * 0.22) / (w * 0.28) : 1 - Math.abs(x - w * 0.23) / (w * 0.1);
      return { x, z: rand(-1.85, -0.95), h: (0.9 + edge * 1.7) * rand(0.8, 1.12), red: left ? x < -w * 0.37 : true };
    }));
    reeds(70, w * 0.35, w / 2 - 0.12);
    bushes(130, [[treeX - 0.75 * k, 0.35], [treeX + 0.72 * k, 0.25], [treeX - 1.7 * k, -0.2], [lampX + 0.65 * k, -0.15], [treeX + 0.1, 0.5]]);

    // ---------- đèn đá ----------
    const gran = wet(new THREE.MeshStandardMaterial({ color: '#a9aca4', roughness: 0.9 }), { grain: [14, 14, 14, 0.55] });
    const lathe = (pts: number[][], sides: number, y: number) => new THREE.LatheGeometry(pts.map(([x, py]) => new THREE.Vector2(x, py)), sides).toNonIndexed().rotateY(Math.PI / sides).translate(0, y, 0);
    const parts = [
      lathe([[0, 0], [0.24, 0], [0.24, 0.07], [0.15, 0.13], [0, 0.13]], 6, 0),
      lathe([[0.085, 0], [0.075, 0.2], [0.085, 0.4]], 10, 0.12),
      lathe([[0, 0], [0.1, 0], [0.21, 0.08], [0.21, 0.13], [0, 0.13]], 6, 0.5),
      lathe([[0, 0], [0.33, 0], [0.34, 0.035], [0.2, 0.1], [0.08, 0.2], [0, 0.21]], 6, 0.89),
      lathe([[0, 0], [0.05, 0.02], [0.055, 0.06], [0, 0.13]], 10, 1.08),
      ...Array.from({ length: 6 }, (_, i) => new THREE.BoxGeometry(0.035, 0.27, 0.035).toNonIndexed().translate(0.155, 0.76, 0).rotateY((i / 6) * Math.PI * 2)),
    ];
    parts.forEach((g) => g.computeVertexNormals());
    const lantern = cast(new THREE.Mesh(mergeGeometries(parts), gran));
    lantern.position.set(lampX, ground(lampX, 0.35) - 0.03, 0.35);
    lantern.scale.setScalar(1.15);
    flame = new THREE.MeshBasicMaterial({ color: '#ffb455' });
    lantern.add(new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.25, 6), flame).translateY(0.76));
    lampAt('#ff9a3d', 7, 0, 0.8, 0.35, lantern);
    obstacles.push({ x: lampX, y: lantern.position.y + 0.7, z: 0.35, r: 0.4 });
  };

  const iwagumi = () => {
    rock(1.15 * k, -0.45, 1.05, 1, 1.45); rock(-0.35 * k, -0.1, 0.66, 0.92, 1.05); rock(2.55 * k, 0.1, 0.55, 1.08, 0.95);
    rock(-3.3 * k, -0.55, 0.62, 0.95, 1.15); rock(-2.55 * k, 0.3, 0.32, 1.1, 0.8); rock(0.55 * k, 0.75, 0.28, 0.9, 0.8);
    pebbles(40, () => [rand(-0.9, 3.2) * k, rand(0.3, 1.3)], 0.1);
    layStones();
    lawn(13500, (x, z) => bump(x * 1.3, 2, z) > 0.62, 0.8, 0.24);
    reeds(26, -w / 2 + 0.15, -w * 0.4, 1.1, 0.25);
    lampAt('#9fd8ff', 3, 1.1 * k, 3.4, 0.8);
  };

  const jungle = () => {
    rock(-1.7 * k, 0.5, 0.42, 0.9); rock(1.2 * k, 0.6, 0.36, 1.1); rock(0.2 * k, 0.95, 0.24);
    pebbles(40, () => [rand(-3, 3) * k, rand(0.7, 1.7)]);
    layStones();
    const perch: number[][] = [], sx = Math.max(k, 0.6);
    for (const [x0, dx, top, z, r] of [[-0.6, -2.6, 3.7, -0.5, 0.24], [-0.4, -1.1, 4.2, -0.9, 0.2], [0, 1.5, 4, -0.7, 0.24], [0.2, 2.9, 3, -0.2, 0.2], [0, 0.5, 3.1, 0.1, 0.15]]) {
      const x = x0 * k, y = ground(x, z);
      const at = limb([[x, y - 0.3, z], [x + dx * 0.2 * sx, y + top * 0.22, z + 0.12], [x + dx * 0.6 * sx, y + top * 0.42, z - 0.1], [x + dx * sx, top, z + 0.15]], r, 0.05);
      for (const t of [0.4, 0.6, 0.8]) {
        const [bx, by, bz] = at(t), s = rnd() < 0.5 ? -1 : 1;
        limb([[bx, by, bz], [bx + s * 0.25, by + 0.3, bz + 0.15], [bx + s * 0.4, by + 0.8, bz + 0.3]], 0.07, 0.018, 10);
        perch.push([bx, bz + 0.1, by], [bx + s * 0.3, bz + 0.2, by + 0.4]);
        obstacles.push({ x: bx, y: by, z: bz, r: 0.3 });
      }
    }
    timber('#5f412b');
    bushes(330, perch, 1.05);
    bushes(120, [[-1.7 * k, 0.75], [1.2 * k, 0.85], [-3.6 * k, 0.4], [3.4 * k, 0.5], [0.2 * k, 0.7]], 1.35);
    lawn(5200, (x, z) => bump(x * 1.1, 0, z * 1.4) < 0 || z < -0.3, 1.1, 0.28);
    stemBed(Array.from({ length: Math.ceil(170 * Math.max(k, 0.6)) }, () => {
      const x = rand(-w / 2 + 0.12, w / 2 - 0.12), edge = Math.abs(x) / (w / 2);
      return { x, z: rand(-1.85, -0.9), h: (0.8 + edge * 2.2) * rand(0.75, 1.15), red: Math.sin(x * 2.1) > 0.55 };
    }));
    reeds(60, -w / 2 + 0.12, -w * 0.33); reeds(60, w * 0.33, w / 2 - 0.12);
    floaters(70, -w / 2 + 0.2, w * 0.1);
    lampAt('#a8ff9a', 3, 0, 3, 0.8);
  };

  const coral = () => {
    const tops = [
      rock(-3.3 * k, -0.7, 1.0, 1, 0.95), rock(-2.2 * k, -0.2, 0.7, 0.9, 0.85), rock(-3.9 * k, 0.5, 0.5, 1.1),
      rock(3.1 * k, -0.6, 1.1, 0.95, 1.05), rock(1.9 * k, -0.3, 0.72, 1.05, 0.9), rock(3.9 * k, 0.55, 0.52, 0.9), rock(0.2 * k, -1.1, 0.6, 0.8, 0.8),
    ];
    pebbles(60, () => [rand(-4.6, 4.6) * k, rand(0.4, 1.8)], 0.09);
    layStones();
    const up = new THREE.Vector3(0, 1, 0), base = new THREE.Color(), tip = new THREE.Color();
    const stick = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, t0: number, t1: number, hue: string, end: string) => {
      const dir = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, dir.length() * 1.04, 7, 1);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      const long = dir.lengthSq();
      solid(g, (p) => { const u = THREE.MathUtils.clamp(p.clone().sub(a).dot(dir) / long, 0, 1); return base.set(hue).lerp(tip.set(end), (t0 + (t1 - t0) * u) ** 2); });
    };
    /** San hô cành: mỗi nhánh tách ra vài nhánh nhỏ hơn. flat: xoè một mặt phẳng như cái quạt. */
    const grow = (at: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, left: number, all: number, kids: number, wide: number, flat: boolean, hue: string, end: string) => {
      const to = at.clone().addScaledVector(dir, len);
      stick(at, to, r, r * 0.72, 1 - left / all, 1 - (left - 1) / all, hue, end);
      if (left <= 1) return;
      for (let i = 0; i < kids; i++) {
        const a = flat ? 0 : (i / kids) * Math.PI * 2 + rand(-0.5, 0.5);
        const d = flat ? new THREE.Vector3(dir.x + (i - (kids - 1) / 2) * wide * rand(0.7, 1.2), dir.y, dir.z) : new THREE.Vector3(dir.x + Math.cos(a) * wide, dir.y * 0.9 + 0.12, dir.z + Math.sin(a) * wide);
        grow(to, d.normalize(), len * rand(0.72, 0.92), r * 0.72, left - 1, all, kids, wide, flat, hue, end);
      }
    };
    const bush = (p: THREE.Vector3, size: number, hue: string, end: string) => { for (let i = 0; i < 4; i++) grow(p.clone(), new THREE.Vector3(rand(-0.6, 0.6), 1, rand(-0.4, 0.6)).normalize(), size * 0.34, size * 0.075, 4, 4, 3, 0.62, false, hue, end); };
    const fan = (p: THREE.Vector3, size: number, hue: string, end: string) => grow(p, new THREE.Vector3(0, 1, 0.08).normalize(), size * 0.24, size * 0.035, 8, 8, 2, 0.62, true, hue, end);
    const sink = (i: number, dx: number, dz: number, dy = 0) => tops[i].clone().add(new THREE.Vector3(dx, dy - 0.08, dz));
    bush(sink(0, -0.2, 0.2), 1.05, '#7a2f8f', '#ff9ae0'); bush(sink(3, 0.35, 0.2), 1.15, '#c2411c', '#ffd27a'); bush(sink(4, -0.1, 0.25), 0.8, '#1f6f8f', '#8ff2e2'); bush(sink(2, 0, 0.1), 0.6, '#b8860b', '#fff08a');
    fan(sink(1, 0.25, -0.35, -0.2), 1.5, '#8c1d4f', '#ff5f8f'); fan(sink(3, -0.55, -0.1, -0.15), 1.7, '#5a2a9c', '#c08bff');
    /** San hô não: khối tròn có rãnh ngoằn ngoèo. */
    const brain = (p: THREE.Vector3, r: number, hue: string, groove: string) => {
      const g = new THREE.IcosahedronGeometry(1, 22);
      g.deleteAttribute('uv'); g.deleteAttribute('normal');
      const round = mergeVertices(g), a = round.attributes.position, q = new THREE.Vector3();
      const maze = (v: THREE.Vector3) => Math.abs(Math.sin(v.x * 9 + Math.sin(v.y * 7 + v.z * 5) * 2.2));
      const deep: number[] = [];
      for (let i = 0; i < a.count; i++) { q.fromBufferAttribute(a, i); const m = maze(q); deep.push(m); q.multiplyScalar(r * (0.93 + 0.09 * m)); a.setXYZ(i, q.x + p.x, q.y * 0.75 + p.y, q.z + p.z); }
      let i = 0;
      solid(round, () => base.set(groove).lerp(tip.set(hue), deep[i++] ** 0.7));
    };
    brain(sink(1, -0.2, 0.45, -0.05), 0.36, '#8fd14f', '#2f6b2a'); brain(sink(5, 0.1, 0.1), 0.34, '#ff8f5a', '#8f2f3f'); brain(new THREE.Vector3(0.9 * k, ground(0.9 * k, 0.5) + 0.1, 0.5), 0.3, '#4fd1c0', '#1c5a6f');
    const table = (p: THREE.Vector3, r: number, hue: string, rim: string) => {
      const g = turned([[0.001, 0], [0.12, 0], [0.09, 0.3], [0.5, 0.42], [0.98, 0.46], [1, 0.5], [0.5, 0.49], [0.001, 0.47]], 40).scale(r, r, r * 0.8).rotateX(0.32).translate(p.x, p.y, p.z);
      solid(g, (q) => base.set(hue).lerp(tip.set(rim), THREE.MathUtils.clamp(Math.hypot(q.x - p.x, (q.z - p.z) / 0.8) / r, 0, 1) ** 4));
    };
    table(sink(6, 0, 0.2), 0.7, '#3f7fd1', '#c9f0ff'); table(sink(4, 0.6, 0, -0.1), 0.55, '#d16a9a', '#ffe0ef');
    for (const [i, dx, hue] of [[0, 0.75, '#f2c230'], [3, 0.95, '#f27a30'], [6, -0.75, '#b05ae0']] as [number, number, string][]) for (let j = 0; j < 6; j++) {
      const h = rand(0.35, 0.95), p = sink(i, dx + rand(-0.22, 0.22), rand(0.1, 0.5), -0.35);
      solid(turned([[0.06, 0], [0.085, h * 0.6], [0.095, h], [0.06, h + 0.01], [0.045, h * 0.4]], 14).rotateZ(rand(-0.22, 0.22)).translate(p.x, p.y, p.z), (q) => base.set(hue).multiplyScalar(0.45 + 0.7 * THREE.MathUtils.clamp((q.y - p.y) / h, 0, 1)));
    }
    setSolids(0.5, 0.72);
    // Hải quỳ: xúc tu mềm đưa theo dòng
    const nests = [sink(1, 0.05, 0.1), new THREE.Vector3(-0.8 * k, ground(-0.8 * k, 0.55), 0.55), sink(5, -0.45, 0.2, -0.15)];
    plant(leaf(0.42, 0.028, 0.5, 6, 0.6), 270, (i) => {
      const p = nests[i % 3], a = rnd() * 6.3, r = Math.sqrt(rnd());
      dummy.position.set(p.x + Math.cos(a) * r * 0.3, p.y + 0.05, p.z + Math.sin(a) * r * 0.22);
      dummy.rotation.set(r * 0.95, Math.PI / 2 - a, 0, 'YXZ');
      dummy.scale.setScalar(rand(0.8, 1.2));
      return i % 3 === 1 ? '#ff8fb8' : i % 3 === 2 ? '#8ff0b0' : '#f0b0ff';
    }, true, 'wp.x += sin(uTime * 1.4 + wp.y * 3. + wp.z * 5.) * .28 * position.y; wp.z += cos(uTime * 1.1 + wp.x * 4.) * .16 * position.y;', 0.6);
    reeds(16, -0.6 * k, 1.1 * k, 1.2, 0.2);
    lampAt('#7a5cff', 6, 0, 2.4, 0.9);
  };

  const ruins = () => {
    const pale = new THREE.Color(), green = new THREE.Color('#4d7a38');
    const weather: Tint = (p, n) => pale.setHSL(0.1, 0.2, 0.34 + 0.13 * bump(p.x * 2, p.y * 2, p.z * 2)).lerp(green, THREE.MathUtils.smoothstep(n.y * 0.8 + bump(p.x * 2.6, p.y * 2.2, p.z * 2.6) * 0.9 + (1.4 - p.y) * 0.2, 0.3, 0.95) * 0.9);
    const chip = (g: THREE.BufferGeometry, much: number) => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x + bump(x * 3, y * 4, z * 3) * much, y + bump(z * 4, x * 3, y * 3) * much, z + bump(y * 3, z * 4, x * 3) * much); }
      return g;
    };
    const block = (x: number, y: number, z: number, a: number, b: number, c: number) => solid(chip(new THREE.BoxGeometry(a, b, c, Math.ceil(a * 7), Math.max(2, Math.ceil(b * 7)), Math.ceil(c * 7)).translate(x, y, z), 0.022), weather);
    /** Cột có rãnh dọc. snap: gãy ngang, đỉnh nham nhở. */
    const column = (h: number, r: number, snap: boolean, put: (g: THREE.BufferGeometry) => THREE.BufferGeometry) => {
      const g = new THREE.CylinderGeometry(r * 0.84, r, h, 60, 14).translate(0, h / 2, 0), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), far = Math.hypot(x, z) || 1, dent = 1 - 0.09 * Math.abs(Math.sin(Math.atan2(z, x) * 10)) * Math.min(1, far / r);
        p.setXYZ(i, x * dent, snap && y > h * 0.93 ? y + bump(x * 9, 0, z * 9) * 0.3 - 0.08 : y, z * dent);
      }
      solid(put(chip(g, 0.012)), weather);
      solid(put(new THREE.CylinderGeometry(r * 1.2, r * 1.3, 0.1, 30, 1).translate(0, 0.05, 0)), weather);
      if (!snap) { solid(put(new THREE.CylinderGeometry(r * 1.35, r * 0.88, 0.13, 30, 1).translate(0, h + 0.05, 0)), weather); solid(put(new THREE.BoxGeometry(r * 2.9, 0.09, r * 2.9, 4, 1, 4).translate(0, h + 0.15, 0)), weather); }
    };
    // Ngôi đền
    const s = Math.max(k, 0.62), tx = 1.55 * k, tz = -0.75, floor = ground(tx, tz) - 0.12, long = 2.9 * s;
    for (let i = 0; i < 3; i++) block(tx, floor + 0.08 + i * 0.15, tz + 0.1, long + 0.75 - i * 0.24, 0.16, 1.85 - i * 0.24);
    const deck = floor + 0.46, tall = 1.75;
    for (let i = 0; i < 4; i++) for (const z of [0.5, -0.45]) {
      const x = tx + (i / 3 - 0.5) * (long - 0.3), gone = i === 3 && z > 0;
      column(gone ? 0.8 : tall, 0.16, gone, (g) => g.translate(x, deck, tz + z));
      if (z > 0) obstacles.push({ x, y: deck + 0.4, z: tz + z, r: 0.24 }, { x, y: deck + 1.2, z: tz + z, r: gone ? 0.01 : 0.24 });
    }
    block(tx - 0.12, deck + tall + 0.32, tz, long + 0.05, 0.26, 1.35);
    const roof = new THREE.Shape([new THREE.Vector2(-long / 2 - 0.12, 0), new THREE.Vector2(long / 2 - 0.35, 0), new THREE.Vector2(long / 2 - 0.55, 0.22), new THREE.Vector2(0.35, 0.5), new THREE.Vector2(0, 0.62)]);
    solid(chip(new THREE.ExtrudeGeometry(roof, { depth: 1.3, bevelEnabled: false }).translate(tx - 0.12, deck + tall + 0.45, tz - 0.65), 0.02), weather);
    obstacles.push({ x: tx, y: deck + tall + 0.4, z: tz, r: 0.75 }, { x: tx - long * 0.35, y: deck + tall + 0.3, z: tz, r: 0.5 }, { x: tx + long * 0.35, y: deck + tall + 0.3, z: tz, r: 0.5 });
    // Cột lẻ bên trái: còn đứng, gãy và đổ nằm
    for (const [x, z, h, r, lean] of [[-3.6, -0.9, 2.7, 0.24, 0.05], [-2.4, -1.2, 1.5, 0.24, -0.08], [-1.35, -0.7, 0.75, 0.22, 0.12]]) {
      column(h, r, h < 2, (g) => g.rotateZ(lean).translate(x * k, ground(x * k, z) - 0.06, z));
      for (let y = 0.4; y < h; y += 0.7) obstacles.push({ x: x * k, y: ground(x * k, z) + y, z, r: r + 0.12 });
    }
    column(1.7, 0.21, true, (g) => g.rotateZ(-Math.PI / 2 + 0.05).rotateY(0.35).translate(-3.1 * k, ground(-2.4 * k, 0.5) + 0.12, 0.65));
    // Vò gốm nằm nghiêng trên cát
    const clay = new THREE.Color();
    solid(turned([[0.001, 0], [0.09, 0.02], [0.24, 0.3], [0.22, 0.5], [0.09, 0.64], [0.085, 0.76], [0.13, 0.8], [0.1, 0.79], [0.06, 0.7]], 30).rotateZ(1.25).rotateY(-0.4).translate(-0.15 * k, ground(-0.4 * k, 1) + 0.17, 1), (p) => clay.set(Math.sin(p.x * 26) > 0.7 ? '#3f2a22' : '#b8623a'));
    setSolids(0, 0.92);
    rock(-4.3 * k, 0.2, 0.5, 0.9); rock(3.9 * k, 0.3, 0.55, 1); rock(0.1 * k, -0.9, 0.36, 1); rock(-1 * k, 0.4, 0.2, 1.1);
    pebbles(70, () => [rand(-4.6, 4.6) * k, rand(0.2, 1.8)], 0.14);
    layStones();
    lawn(5200, (x, z) => bump(x * 0.9, 1, z * 1.1) < 0.12, 0.95, 0.27);
    reeds(42, -w / 2 + 0.12, -w * 0.4, 1.6, 0.3); reeds(46, w * 0.38, w / 2 - 0.12, 1.8, 0.3);
    bushes(110, [[-3.6 * k, -0.55], [-1.3 * k, -0.4], [3.4 * k, 0.4], [-4.1 * k, 0.6], [tx - long * 0.5, tz + 1.25]], 1.1);
    lampAt('#5ff0d8', 8, tx, deck + 0.8, tz + 0.1);
  };

  const blackwater = () => {
    rock(3.3 * k, 0.4, 0.42, 1); rock(-0.6 * k, 0.8, 0.26, 0.9);
    pebbles(50, () => [rand(-4.6, 4.6) * k, rand(0.2, 1.8)], 0.1);
    layStones();
    const perch: number[][] = [];
    // Rễ cây từ trên bờ thả xuống, càng gần đáy càng toả rộng
    for (const [cx, n, wide] of [[-2.7, 11, 2.3], [3.4, 6, 1.4]]) for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.2, 0.2), x0 = cx * k + Math.cos(a) * 0.28, z0 = -0.9 + Math.sin(a) * 0.25, far = wide * Math.max(k, 0.55) * rand(0.6, 1.1);
      const x1 = THREE.MathUtils.clamp(cx * k + Math.cos(a) * far, -w / 2 + 0.15, w / 2 - 0.15), z1 = THREE.MathUtils.clamp(-0.6 + Math.sin(a) * 1.7, -1.8, 1.4), bed = ground(x1, z1);
      const at = limb([[x0, SURFACE + 0.12, z0], [x0 + (x1 - x0) * 0.12, 3.5, z0 + (z1 - z0) * 0.1], [x0 + (x1 - x0) * 0.4 + rand(-0.2, 0.2), 2.1, z0 + (z1 - z0) * 0.4], [x0 + (x1 - x0) * 0.78, bed + 0.65, z0 + (z1 - z0) * 0.8], [x1, bed - 0.12, z1]], rand(0.13, 0.22), 0.04, 12);
      for (const t of [0.35, 0.6, 0.8]) {
        const [x, y, z] = at(t);
        obstacles.push({ x, y, z, r: 0.22 });
        if (rnd() < 0.6) perch.push([x, z + 0.08, y]);
        const s = rnd() < 0.5 ? -1 : 1;
        limb([[x, y, z], [x + s * 0.22, y - 0.35, z + 0.15], [x + s * rand(0.2, 0.55), y - rand(0.7, 1.1), z + 0.3]], 0.045, 0.01, 8, 8);
      }
    }
    timber('#6b4226');
    // Lá mục phủ đáy
    const browns = ['#8a4a1c', '#b06a28', '#6a3517', '#c98a3a', '#7d2f16'];
    plant(leaf(0.4, 0.09, 0.45, 6, 0.35), Math.round(520 * Math.max(k, 0.6)), () => {
      const x = rand(-w / 2 + 0.15, w / 2 - 0.15), z = rand(-1.6, 1.75);
      dummy.position.set(x, ground(x, z) + rand(0.015, 0.07), z);
      dummy.rotation.set(rand(1.25, 1.65), rnd() * 6.3, 0, 'YXZ');
      dummy.scale.setScalar(rand(0.6, 1.25));
      return browns[Math.floor(rnd() * 5)];
    }, true, '');
    bushes(150, perch.slice(0, 16), 0.9);
    reeds(34, -0.4 * k, 1.5 * k, 1.5, 0.22);
    floaters(110, -w / 2 + 0.2, w * 0.05);
    lampAt('#ff8a3a', 5, 0.4 * k, 3, 0.8);
  };

  ({ bonsai, iwagumi, jungle, coral, ruins, blackwater })[id]();

  return {
    ground, obstacles,
    setNight: (night: number) => {
      glow.intensity = night * shine;
      flame?.color.set('#ffb455').multiplyScalar(0.25 + night * 2.2);
    },
  };
}
