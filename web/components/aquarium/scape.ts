import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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

export function buildScape(scene: THREE.Scene, w: number) {
  const rnd = seeded(20), rand = (a: number, b: number) => a + rnd() * (b - a);
  const k = w / 10; // bể hẹp trên điện thoại thì dồn bố cục lại
  const treeX = -1.35 * k, lampX = 2.55 * k;
  const ground = (x: number, z: number) => {
    const back = (D / 2 - z) / D;
    const hill = Math.exp(-(((x - treeX) / (2.1 * k + 0.2)) ** 2) - ((z + 0.35) / 1.25) ** 2);
    return 0.34 + back * 0.5 + hill * 0.75 + bump(x * 0.6, 0, z * 0.6) * 0.07;
  };
  const cast = (m: THREE.Mesh) => { m.castShadow = m.receiveShadow = true; scene.add(m); return m; };

  // ---------- nền ----------
  const nx = 120, nz = 48;
  const sand = new THREE.PlaneGeometry(w, D, nx, nz).rotateX(-Math.PI / 2);
  const sp = sand.attributes.position;
  for (let i = 0; i < sp.count; i++) sp.setY(i, ground(sp.getX(i), sp.getZ(i)));
  sand.computeVertexNormals();
  const soil = wet(new THREE.MeshStandardMaterial({ color: '#b08d5c', roughness: 0.95 }), { grain: [26, 26, 26, 0.75], caustic: 1.1 });
  scene.add(Object.assign(new THREE.Mesh(sand, soil), { receiveShadow: true }));
  const cut = new THREE.PlaneGeometry(w, 1, nx, 1); // mặt cắt nền nhìn qua kính trước
  const cp = cut.attributes.position;
  for (let i = 0; i < cp.count; i++) cp.setXYZ(i, cp.getX(i), cp.getY(i) > 0 ? ground(cp.getX(i), D / 2) : 0, D / 2 - 0.01);
  scene.add(new THREE.Mesh(cut, wet(new THREE.MeshStandardMaterial({ color: '#8d7450', roughness: 1 }), { grain: [22, 30, 22, 0.8], caustic: 0.2 })));

  // ---------- đá cuội ----------
  const stone = wet(new THREE.MeshStandardMaterial({ color: '#8f9a96', roughness: 0.8, vertexColors: true }), { grain: [3.2, 5, 3.2, 0.7] });
  const obstacles: Obstacle[] = [], stones: THREE.BufferGeometry[] = [];
  const rock = (x: number, z: number, r: number, tone = 1, flat = 0.72) => {
    const g = new THREE.IcosahedronGeometry(1, r > 0.25 ? 11 : 2);
    const p = g.attributes.position, s = rnd() * 50, colors: number[] = [], c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      const d = 1 + bump(v.x * 1.3 + s, v.y * 1.3, v.z * 1.3) * 0.26 + bump(v.x * 5 + s, v.y * 5, v.z * 5) * 0.045;
      v.multiplyScalar(d * r);
      p.setXYZ(i, v.x * 1.15, v.y * flat, v.z);
      c.setHSL(0.42, 0.04, 0.5 * tone).lerp(new THREE.Color('#4e7a34'), THREE.MathUtils.smoothstep(v.y / r + bump(v.x * 4 + s, v.y, v.z * 4) * 0.7, 0.35, 0.95) * 0.75);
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
  };
  rock(treeX - 1.35 * k, 0.35, 0.62, 0.9); rock(treeX + 1.25 * k, 0.15, 0.5); rock(treeX - 0.55 * k, 0.95, 0.34, 1.1); rock(treeX + 1.9 * k, 0.75, 0.27, 0.8);
  rock(lampX + 1.05 * k, -0.35, 0.72, 0.85, 0.9); rock(lampX + 0.95 * k, 0.75, 0.3, 1.1); rock(-w * 0.42, -0.6, 0.55, 0.8);
  for (let i = 0; i < 46; i++) {
    const near = rnd() < 0.6 ? treeX + rand(-2.3, 2.6) * k : lampX + rand(-1, 1.7) * k;
    rock(near, rand(0.7, 1.75), rand(0.035, 0.12), rand(0.7, 1.3), 0.6);
  }
  cast(new THREE.Mesh(mergeGeometries(stones), stone));

  // ---------- bonsai lũa ----------
  const limbs: THREE.BufferGeometry[] = [], pads: THREE.Vector4[] = [];
  const limb = (pts: number[][], r0: number, r1: number) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const seg = 14 * pts.length, ring = 14;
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
  const wood = cast(new THREE.Mesh(mergeGeometries(limbs), wet(new THREE.MeshStandardMaterial({ color: '#7d5233', roughness: 0.85 }), { grain: [9, 2.6, 9, 0.85] })));
  wood.position.copy(tree);
  obstacles.push({ x: tree.x, y: tree.y + 0.6, z: tree.z, r: 0.55 }, ...pads.map((p) => ({ x: tree.x + p.x, y: tree.y + p.y, z: tree.z + p.z, r: p.w * 0.85 })));

  // ---------- cây ----------
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  const plant = (geo: THREE.BufferGeometry, n: number, place: (i: number) => THREE.ColorRepresentation | null, shadow = true, glow = 0.16) => {
    const mat = wet(new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide, vertexColors: true }), { world: SWAY, caustic: 0.75 });
    mat.emissive.set('#3a7a22').multiplyScalar(glow * 0.3);
    const m = new THREE.InstancedMesh(geo, mat, n);
    let used = 0;
    for (let i = 0; i < n; i++) {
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

  // Thảm cỏ, chừa một lối cát dẫn tới đèn đá
  const path = (x: number, z: number) => Math.abs(x - (0.95 * k + Math.sin(z * 1.4 + 0.6) * 0.45 * k + (z < 0 ? -z * 0.7 * k : 0)));
  const grass = tuft(6, () => leaf(rand(0.13, 0.24), 0.008, rand(0.2, 0.6), 2, 0), 0.55);
  plant(grass, Math.round(7600 * k + 1200), () => {
    const x = rand(-w / 2 + 0.04, w / 2 - 0.04), z = rand(-1.6, 1.94);
    if (path(x, z) < (0.42 + 0.12 * bump(x * 3, 0, z * 4)) * Math.max(k, 0.7) || Math.hypot(x - lampX, z - 0.35) < 0.3) return null;
    dummy.position.set(x, ground(x, z) - 0.015, z);
    dummy.rotation.set(rand(-0.15, 0.15), rnd() * 6.3, rand(-0.15, 0.15));
    dummy.scale.setScalar(rand(0.65, 1.25) * (1 + 0.25 * bump(x, 1, z)));
    return color.setHSL(rand(0.23, 0.29), rand(0.72, 0.9), rand(0.2, 0.31)).getHex();
  }, false);

  // Cây cắt cắm phía sau: từng thân, mỗi đốt một vòng lá, ngọn đỏ dần
  const whorl = tuft(5, () => leaf(rand(0.17, 0.22), 0.036, 0.5, 4), 1.15);
  const stems: { x: number; z: number; h: number; red: boolean }[] = [];
  for (let i = 0; i < 90 * Math.max(k, 0.6); i++) {
    const left = rnd() < 0.5, x = left ? rand(-w / 2 + 0.15, -w * 0.22) : rand(w * 0.13, w * 0.33);
    const edge = left ? (-x - w * 0.22) / (w * 0.28) : 1 - Math.abs(x - w * 0.23) / (w * 0.1);
    stems.push({ x, z: rand(-1.85, -0.95), h: (0.9 + edge * 1.7) * rand(0.8, 1.12), red: left ? x < -w * 0.37 : true });
  }
  const nodes = stems.flatMap((s) => Array.from({ length: Math.ceil(s.h / 0.105) }, (_, j) => ({ ...s, y: j * 0.105, t: (j * 0.105) / s.h })));
  plant(whorl, nodes.length, (i) => {
    const n = nodes[i];
    dummy.position.set(n.x + Math.sin(n.y * 1.8 + n.x * 9) * 0.05, ground(n.x, n.z) + n.y, n.z);
    dummy.rotation.set(rand(-0.15, 0.15), i * 2.4, rand(-0.15, 0.15));
    dummy.scale.setScalar((0.65 + 0.5 * Math.sin(n.t * 2.4)) * rand(0.85, 1.1));
    return color.set(n.red ? '#7f9a35' : '#4c9a32').lerp(new THREE.Color(n.red ? '#e2503f' : '#a5d84c'), n.t ** 1.5 * 0.9).getHex();
  });

  // Rong lá dài, chạm mặt nước thì nằm rạp theo dòng
  const ribbon = leaf(1, 0.03, 0.35, 16, 0.1);
  plant(ribbon, Math.round(70 * Math.max(k, 0.6)), () => {
    const x = rand(w * 0.35, w / 2 - 0.12), z = rand(-1.8, -0.7);
    dummy.position.set(x, ground(x, z) - 0.03, z);
    dummy.rotation.set(rand(-0.12, 0.05), rand(-0.9, 0.9), rand(-0.08, 0.12));
    const h = rand(2.2, SURFACE - 1.1);
    dummy.scale.set(rand(1.1, 1.9), h, h * 0.8);
    return color.setHSL(rand(0.24, 0.3), 0.6, rand(0.25, 0.36)).getHex();
  });

  // Ráy lá tròn bám quanh gốc cây và đá
  const broad = leaf(0.36, 0.1, 0.95, 7, 0.3);
  plant(broad, 130, (i) => {
    const spots = [[treeX - 0.75 * k, 0.35], [treeX + 0.72 * k, 0.25], [treeX - 1.7 * k, -0.2], [lampX + 0.65 * k, -0.15], [treeX + 0.1, 0.5]];
    const [sx, sz] = spots[i % spots.length], a = rnd() * 6.3;
    const x = sx + Math.cos(a) * 0.1, z = sz + Math.sin(a) * 0.1;
    dummy.position.set(x, ground(x, z) + rand(0, 0.12), z);
    dummy.rotation.set(rand(0.25, 0.95), a, 0, 'YXZ');
    dummy.scale.setScalar(rand(0.6, 1.15));
    return color.setHSL(rand(0.3, 0.35), 0.55, rand(0.2, 0.3)).getHex();
  });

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
  const flame = new THREE.MeshBasicMaterial({ color: '#ffb455' });
  lantern.add(new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.25, 6), flame).translateY(0.76));
  const light = new THREE.PointLight('#ff9a3d', 0, 4.5, 1.6);
  light.position.set(0, 0.8, 0.35);
  lantern.add(light);
  obstacles.push({ x: lampX, y: lantern.position.y + 0.7, z: 0.35, r: 0.4 });

  return {
    ground, obstacles,
    setNight: (night: number) => {
      light.intensity = night * 7;
      flame.color.set('#ffb455').multiplyScalar(0.25 + night * 2.2);
    },
  };
}
