'use client';
import { ContactShadows, Edges, Line, OrbitControls, RoundedBox } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Color, CurvePath, QuadraticBezierCurve3, Vector3, type Group, type Mesh } from 'three';
import type { OrbitControls as Controls } from 'three-stdlib';
import type { Flow, NodeKind, SceneNode } from '@/lib/cert/types';
import { COLOR, HEIGHT, Model } from './models';

export interface SceneProps {
  nodes: SceneNode[];
  visible: Set<string>;
  focus: string[];
  failed: string[];
  flow?: Flow;
  playing: boolean;
  selected?: string;
  onSelect: (id: string | undefined) => void;
}

// Vùng chứa là các bậc nền chồng lên nhau: [độ cao mặt trên, tỷ lệ pha màu với nền].
const SLAB: Partial<Record<NodeKind, [number, number]>> = {
  region: [0.12, 0.12], account: [0.3, 0.14], group: [0.51, 0.26], vpc: [0.3, 0.24], az: [0.42, 0.12], 'subnet-public': [0.6, 0.42], 'subnet-private': [0.6, 0.42],
};

interface Label { id: string; at: [number, number, number]; className: string; text: string; color?: string; rank: number }

/** Theo dõi giao diện sáng/tối để đổi màu sàn. */
function useDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const read = () => setDark(document.documentElement.classList.contains('dark'));
    read();
    const watch = new MutationObserver(read);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => watch.disconnect();
  }, []);
  return dark;
}

/** Chiếu vị trí 3D của nhãn lên khung hình, đẩy nhãn trùng nhau lên trên. */
function LabelSync({ labels, els }: { labels: Label[]; els: Map<string, HTMLElement> }) {
  const v = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    const taken: [number, number, number, number][] = [];
    for (const l of [...labels].sort((a, b) => b.rank - a.rank)) {
      const el = els.get(l.id);
      if (!el) continue;
      v.set(...l.at).project(camera);
      let x = ((v.x + 1) / 2) * size.width;
      let y = ((1 - v.y) / 2) * size.height;
      const text = el.firstElementChild as HTMLElement;
      const w = text.offsetWidth, h = text.offsetHeight;
      const zone = l.className.includes('zone');
      // Nhãn khối không để tràn khỏi mép khung.
      if (!zone) x = Math.min(Math.max(x, w / 2 + 4), size.width - w / 2 - 4);
      const hit = () => taken.some(([ax, ay, aw, ah]) =>
        (zone ? x : x - w / 2) < ax + aw && (zone ? x + w : x + w / 2) > ax && (zone ? y - h : y - h / 2) < ay + ah && (zone ? y : y + h / 2) > ay);
      let tries = 0;
      // Nhãn vùng không dời được thì ẩn; nhãn khối thì nhích lên từng nấc.
      if (!zone) while (tries < 4 && hit()) { y -= h + 2; tries++; }
      const hide = v.z >= 1 || (zone && hit());
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.style.visibility = hide ? 'hidden' : 'visible';
      if (!hide) taken.push([zone ? x : x - w / 2, zone ? y - h : y - h / 2, w, h]);
    }
  });
  return null;
}

/** Độ cao mặt sàn dưới một điểm: khối nhỏ đứng trên vùng chứa cao nhất bao nó. */
const floorAt = (nodes: SceneNode[], visible: Set<string>, [x, z]: [number, number]) =>
  nodes.reduce((top, n) => {
    const slab = SLAB[n.kind];
    if (!slab || !n.size || !visible.has(n.id)) return top;
    return Math.abs(x - n.at[0]) <= n.size[0] / 2 && Math.abs(z - n.at[1]) <= n.size[1] / 2 ? Math.max(top, slab[0]) : top;
  }, 0);

const ITEM_SCALE = 1.22;

const pointer = (on: boolean) => () => { document.body.style.cursor = on ? 'pointer' : ''; };

function Zone({ node, dark, dim, failed, selected, onSelect }: {
  node: SceneNode; dark: boolean; dim: boolean; failed: boolean; selected: boolean; onSelect: (id: string) => void;
}) {
  const [top, mix] = SLAB[node.kind]!;
  const [w, d] = node.size!;
  const base = failed ? '#ef4444' : COLOR[node.kind];
  const fill = useMemo(() => new Color(dark ? '#161a26' : '#ffffff').lerp(new Color(base), failed ? 0.45 : dim ? mix * 0.45 : mix), [base, dark, dim, failed, mix]);
  const height = node.kind === 'region' ? 0.24 : top;
  return (
    <group position={[node.at[0], top - height / 2, node.at[1]]}>
      <RoundedBox args={[w, height, d]} radius={Math.min(0.1, height / 2.2)} receiveShadow
        onClick={(e) => { e.stopPropagation(); onSelect(node.id); }} onPointerOver={pointer(true)} onPointerOut={pointer(false)}>
        <meshStandardMaterial color={fill} roughness={0.9} metalness={0} />
      </RoundedBox>
      {/* Viền mặt trên để phân biệt ranh giới. */}
      <mesh position={[0, height / 2 + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[w - 0.16, d - 0.16]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        <Edges color={selected ? '#f43f5e' : base} lineWidth={selected ? 3.5 : 1.4} />
      </mesh>
    </group>
  );
}

function Item({ node, floor, dim, failed, selected, onSelect }: {
  node: SceneNode; floor: number; dim: boolean; failed: boolean; selected: boolean; onSelect: (id: string) => void;
}) {
  const group = useRef<Group>(null);
  const born = useRef(0);
  const [over, setOver] = useState(false);
  // Khối mới xuất hiện thì phóng to dần; khối được chọn thì nhấp nhô.
  useFrame(({ clock }, delta) => {
    const g = group.current;
    if (!g) return;
    born.current = Math.min(1, born.current + delta * 2.2);
    const pop = 1 - (1 - born.current) ** 3;
    g.scale.setScalar(pop * ITEM_SCALE * (selected ? 1.18 : over ? 1.08 : 1));
    g.position.y = floor + (selected ? 0.18 + Math.sin(clock.elapsedTime * 3) * 0.08 : 0);
  });
  return (
    <group ref={group} position={[node.at[0], floor, node.at[1]]} scale={0}
      onClick={(e) => { e.stopPropagation(); onSelect(node.id); }}
      onPointerOver={(e) => { e.stopPropagation(); setOver(true); pointer(true)(); }}
      onPointerOut={() => { setOver(false); pointer(false)(); }}>
      <Model kind={node.kind} color={failed ? '#dc2626' : COLOR[node.kind]} opacity={dim ? 0.4 : failed ? 0.75 : 1} />
      {failed && (
        <group position={[0, (HEIGHT[node.kind] ?? 1) / 2, 0]} rotation={[0, 0, Math.PI / 4]}>
          {[0, Math.PI / 2].map((r) => (
            <mesh key={r} position={[0, 0, 0.55]} rotation={[0, 0, r]}><boxGeometry args={[1, 0.13, 0.08]} /><meshBasicMaterial color="#ef4444" /></mesh>
          ))}
        </group>
      )}
      {selected && (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.72, 0.86, 48]} /><meshBasicMaterial color="#f43f5e" /></mesh>
      )}
    </group>
  );
}

/** Đường cung nối các khối và các gói tin chạy trên đó. */
function Traffic({ points, ok, playing }: { points: Vector3[]; ok: boolean; playing: boolean }) {
  const balls = useRef<(Mesh | null)[]>([]);
  const time = useRef(0);
  const color = ok ? '#10b981' : '#ef4444';

  const { curve, line, length } = useMemo(() => {
    const path = new CurvePath<Vector3>();
    points.slice(1).forEach((end, i) => {
      const start = points[i];
      const mid = start.clone().add(end).multiplyScalar(0.5);
      mid.y = Math.max(start.y, end.y) + 0.5 + start.distanceTo(end) * 0.16;
      path.add(new QuadraticBezierCurve3(start, mid, end));
    });
    return { curve: path, line: path.curves.flatMap((c) => c.getPoints(32)), length: path.getLength() };
  }, [points]);

  useEffect(() => { time.current = 0; }, [curve]);

  useFrame((_, delta) => {
    if (playing) time.current += delta * 3.6;
    balls.current.forEach((ball, i) => {
      if (!ball) return;
      // Gói dẫn đầu kèm vài chấm đuôi; hết đường thì nghỉ một nhịp.
      const at = (time.current % (length + 3)) - i * 0.32;
      ball.visible = at >= 0 && at <= length;
      if (ball.visible) ball.position.copy(curve.getPointAt(at / length));
    });
  });

  return (
    <>
      <Line points={line} color={color} lineWidth={7} transparent opacity={0.18} />
      <Line points={line} color={color} lineWidth={2.4} dashed dashSize={0.28} gapSize={0.16} />
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} ref={(el) => { balls.current[i] = el; }} scale={1 - i * 0.22} visible={false}>
          <sphereGeometry args={[0.2, 20, 20]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} transparent opacity={1 - i * 0.22} />
        </mesh>
      ))}
    </>
  );
}

/** Đưa camera tới vừa khung những gì đang hiện; người dùng chạm vào thì dừng tự lái. */
function CameraRig({ nodes, visible }: { nodes: SceneNode[]; visible: Set<string> }) {
  const { camera, size } = useThree();
  const controls = useThree((s) => s.controls) as unknown as Controls | null;
  const goal = useRef<{ target: Vector3; position: Vector3 } | null>(null);

  useEffect(() => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const n of nodes) {
      if (!visible.has(n.id) || n.kind === 'region') continue;
      const [w, d] = n.size ?? [1.6, 1.6];
      x0 = Math.min(x0, n.at[0] - w / 2); x1 = Math.max(x1, n.at[0] + w / 2);
      z0 = Math.min(z0, n.at[1] - d / 2); z1 = Math.max(z1, n.at[1] + d / 2);
    }
    if (!Number.isFinite(x0)) return;
    const aspect = size.width / size.height;
    // Khoảng cách đủ để vừa cả chiều ngang lẫn chiều sâu (fov 32°).
    const distance = Math.max((x1 - x0 + 2.6) / (0.54 * aspect), (z1 - z0 + 2) / 0.56) * 0.97;
    const target = new Vector3((x0 + x1) / 2, 0.2, (z0 + z1) / 2 + 0.3);
    goal.current = { target, position: target.clone().add(new Vector3(0, 0.69, 0.72).multiplyScalar(distance)) };
  }, [nodes, visible, size.width, size.height]);

  useEffect(() => {
    if (!controls) return;
    const stop = () => { goal.current = null; };
    controls.addEventListener('start', stop);
    return () => controls.removeEventListener('start', stop);
  }, [controls]);

  useFrame((_, delta) => {
    if (!goal.current || !controls) return;
    const k = 1 - Math.exp(-delta * 4);
    camera.position.lerp(goal.current.position, k);
    controls.target.lerp(goal.current.target, k);
    controls.update();
    if (camera.position.distanceTo(goal.current.position) < 0.02) goal.current = null;
  });
  return null;
}

export default function Scene3D({ nodes, visible, focus, failed, flow, playing, selected, onSelect }: SceneProps) {
  const dark = useDark();
  const els = useRef(new Map<string, HTMLElement>());
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const points = useMemo(() => {
    const list = (flow?.path ?? []).flatMap((id) => {
      const n = byId.get(id);
      return n ? [new Vector3(n.at[0], floorAt(nodes, visible, n.at) + (n.size ? 0.15 : 0.55), n.at[1])] : [];
    });
    return list.length > 1 ? list : [];
  }, [flow, byId, nodes, visible]);

  const inFocus = new Set([...focus, ...(flow?.path ?? [])]);
  const isDim = (id: string) => focus.length > 0 && !inFocus.has(id) && selected !== id;
  const shown = nodes.filter((n) => visible.has(n.id));

  const labels: Label[] = shown.flatMap((n): Label[] => {
    const bad = failed.includes(n.id);
    const text = bad ? `${n.label} ✕` : n.label;
    const color = bad ? '#dc2626' : COLOR[n.kind];
    const slab = SLAB[n.kind];
    if (slab && n.size) {
      const at: Label['at'] = [n.at[0] - n.size[0] / 2 + 0.2, slab[0], n.at[1] + n.size[1] / 2 - 0.12];
      return [{ id: n.id, at, text, color, rank: inFocus.has(n.id) ? 1 : 0, className: isDim(n.id) ? 'tag zone dim' : 'tag zone' }];
    }
    // Khối đang mờ thì bỏ nhãn cho đỡ rối; bấm vào khối vẫn xem được tên.
    if (isDim(n.id)) return [];
    const rank = selected === n.id ? 5 : flow?.path.includes(n.id) ? 4 : bad ? 3 : 2;
    return [{ id: n.id, at: [n.at[0], floorAt(nodes, visible, n.at) + (HEIGHT[n.kind] ?? 1) * ITEM_SCALE + 0.3, n.at[1]], text, color, rank, className: 'tag node' }];
  });
  if (points.length > 1 && !flow!.ok) {
    const end = points[points.length - 1];
    labels.push({ id: '__blocked', at: [end.x, end.y + 0.3, end.z], text: '✕', className: 'blocked', rank: 9 });
  }

  return (
    <>
      <Canvas flat shadows="soft" camera={{ fov: 32, position: [0, 20, 17] }} dpr={[1, 2]} onPointerMissed={() => onSelect(undefined)}>
        <CameraRig nodes={nodes} visible={visible} />
        <LabelSync labels={labels} els={els.current} />
        <hemisphereLight args={['#ffffff', dark ? '#1e2233' : '#c7d2fe', dark ? 1.1 : 1.5]} />
        <directionalLight position={[7, 14, 6]} intensity={1.7} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}>
          <orthographicCamera attach="shadow-camera" args={[-13, 13, 13, -13, 1, 40]} />
        </directionalLight>
        {shown.map((n) => SLAB[n.kind] && n.size
          ? <Zone key={n.id} node={n} dark={dark} dim={isDim(n.id)} failed={failed.includes(n.id)} selected={selected === n.id} onSelect={onSelect} />
          : <Item key={n.id} node={n} floor={floorAt(nodes, visible, n.at)} dim={isDim(n.id)} failed={failed.includes(n.id)} selected={selected === n.id} onSelect={onSelect} />)}
        <ContactShadows position={[0, -0.13, 0]} scale={34} blur={2.6} opacity={dark ? 0.6 : 0.3} far={5} frames={1} />
        {points.length > 1 && <Traffic points={points} ok={flow!.ok} playing={playing} />}
        <OrbitControls makeDefault enablePan minDistance={6} maxDistance={70} maxPolarAngle={Math.PI / 2.2} />
      </Canvas>
      <div className="labels" aria-hidden>
        {labels.map((l) => (
          <div key={l.id} className="label-pin" ref={(el) => { if (el) els.current.set(l.id, el); else els.current.delete(l.id); }}>
            <span className={l.className} style={l.className === 'blocked' ? undefined : l.className.includes('zone') ? { color: l.color } : { borderColor: l.color }}>{l.text}</span>
          </div>
        ))}
      </div>
    </>
  );
}
