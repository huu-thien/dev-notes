'use client';
// Mô hình 3D cho từng loại thành phần, ghép từ hình cơ bản (không cần tải file model).
// Gốc toạ độ đặt ở chân mô hình; chiều rộng khoảng 1 đơn vị, không quá 1.3.
import { RoundedBox } from '@react-three/drei';
import { useMemo } from 'react';
import { DoubleSide, Shape } from 'three';
import type { NodeKind } from '@/lib/cert/types';

export const COLOR: Record<NodeKind, string> = {
  region: '#5b86d6', vpc: '#8b5cf6', az: '#7c8aa5', 'subnet-public': '#22c55e', 'subnet-private': '#3b82f6',
  internet: '#0ea5e9', user: '#f472b6', onprem: '#c2853d', igw: '#f97316', nat: '#eab308', alb: '#a855f7',
  ec2: '#f59e0b', db: '#3b82f6', endpoint: '#14b8a6', service: '#22c55e', tgw: '#d946ef', route: '#64748b', guard: '#ef4444',
  role: '#6366f1', key: '#eab308', queue: '#ec4899', topic: '#f43f5e', function: '#f97316', container: '#0891b2',
  edge: '#8b5cf6', monitor: '#0d9488', files: '#16a34a', volume: '#84a11a', account: '#e11d8f', group: '#d97706',
};

interface Look { color: string; opacity: number }

/** Vật liệu chung: hơi bóng như nhựa đúc. */
function Mat({ color, opacity, glow = 0 }: Look & { glow?: number }) {
  return (
    <meshStandardMaterial color={color} roughness={0.38} metalness={0.12} emissive={color} emissiveIntensity={glow}
      transparent={opacity < 1} opacity={opacity} depthWrite={opacity > 0.6} />
  );
}

const DARK = '#2b3245';
const WHITE = '#f8fafc';

function Server({ color, opacity }: Look) {
  return (
    <group>
      <RoundedBox args={[0.86, 1.05, 0.72]} radius={0.09} position={[0, 0.53, 0]} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
      {[0.28, 0.54, 0.8].map((y) => (
        <group key={y} position={[0, y, 0.362]}>
          <mesh><boxGeometry args={[0.64, 0.17, 0.02]} /><Mat color={DARK} opacity={opacity} /></mesh>
          <mesh position={[0.22, 0, 0.02]}><sphereGeometry args={[0.035, 12, 12]} /><Mat color="#4ade80" opacity={opacity} glow={1.4} /></mesh>
          <mesh position={[-0.11, 0, 0.012]}><boxGeometry args={[0.32, 0.03, 0.01]} /><Mat color="#64748b" opacity={opacity} /></mesh>
        </group>
      ))}
    </group>
  );
}

function Database({ color, opacity }: Look) {
  return (
    <group>
      {[0.18, 0.5, 0.82].map((y) => (
        <group key={y} position={[0, y, 0]}>
          <mesh castShadow><cylinderGeometry args={[0.47, 0.47, 0.27, 40]} /><Mat color={color} opacity={opacity} /></mesh>
          <mesh position={[0, 0.142, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.43, 0.02, 8, 48]} /><Mat color={WHITE} opacity={opacity} /></mesh>
        </group>
      ))}
    </group>
  );
}

function LoadBalancer({ color, opacity }: Look) {
  return (
    <group>
      <mesh position={[0, 0.13, 0]} castShadow><cylinderGeometry args={[0.66, 0.72, 0.26, 40]} /><Mat color={color} opacity={opacity} /></mesh>
      <mesh position={[0, 0.56, -0.28]} castShadow><sphereGeometry args={[0.2, 24, 24]} /><Mat color={color} opacity={opacity} glow={0.25} /></mesh>
      {[-0.4, 0, 0.4].map((x) => (
        <group key={x}>
          <mesh position={[x, 0.38, 0.26]} castShadow><sphereGeometry args={[0.12, 20, 20]} /><Mat color={WHITE} opacity={opacity} /></mesh>
          <mesh position={[x / 2, 0.47, -0.01]} rotation={[Math.PI / 2 + 0.33, 0, -Math.atan2(x, 0.54)]}>
            <cylinderGeometry args={[0.028, 0.028, Math.hypot(x, 0.57), 8]} /><Mat color={WHITE} opacity={opacity} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Cổng vòm: internet gateway. */
function Gateway({ color, opacity }: Look) {
  return (
    <group>
      {[-0.46, 0.46].map((x) => (
        <RoundedBox key={x} args={[0.24, 0.75, 0.34]} radius={0.05} position={[x, 0.38, 0]} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
      ))}
      <mesh position={[0, 0.74, 0]} castShadow><torusGeometry args={[0.46, 0.12, 14, 32, Math.PI]} /><Mat color={color} opacity={opacity} /></mesh>
      <mesh position={[0, 0.5, 0]}><circleGeometry args={[0.33, 32]} /><meshBasicMaterial color={color} transparent opacity={0.3 * opacity} side={DoubleSide} depthWrite={false} /></mesh>
    </group>
  );
}

function Nat({ color, opacity }: Look) {
  return (
    <group>
      <mesh position={[0, 0.27, 0]} castShadow><cylinderGeometry args={[0.52, 0.56, 0.54, 6]} /><Mat color={color} opacity={opacity} /></mesh>
      <mesh position={[0, 0.73, 0]}><cylinderGeometry args={[0.1, 0.1, 0.36, 16]} /><Mat color={WHITE} opacity={opacity} /></mesh>
      <mesh position={[0, 1.04, 0]} castShadow><coneGeometry args={[0.27, 0.34, 24]} /><Mat color={WHITE} opacity={opacity} /></mesh>
    </group>
  );
}

function Globe({ color, opacity }: Look) {
  return (
    <group position={[0, 0.78, 0]}>
      <mesh castShadow><sphereGeometry args={[0.6, 32, 32]} /><Mat color={color} opacity={opacity} /></mesh>
      {[0, Math.PI / 3, (Math.PI * 2) / 3].map((r) => (
        <mesh key={r} rotation={[0, r, 0]}><torusGeometry args={[0.61, 0.016, 8, 64]} /><Mat color={WHITE} opacity={opacity} /></mesh>
      ))}
      <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.61, 0.016, 8, 64]} /><Mat color={WHITE} opacity={opacity} /></mesh>
      <mesh rotation={[Math.PI / 2.4, 0.4, 0]}><torusGeometry args={[0.86, 0.022, 8, 64]} /><Mat color={color} opacity={opacity * 0.6} /></mesh>
    </group>
  );
}

function User({ color, opacity }: Look) {
  return (
    <group>
      <mesh position={[0, 0.38, 0]} castShadow><capsuleGeometry args={[0.28, 0.22, 8, 20]} /><Mat color={color} opacity={opacity} /></mesh>
      <mesh position={[0, 0.98, 0]} castShadow><sphereGeometry args={[0.23, 24, 24]} /><Mat color="#fcd9b6" opacity={opacity} /></mesh>
      <RoundedBox args={[0.46, 0.3, 0.04]} radius={0.02} position={[0, 0.34, 0.34]} rotation={[-0.25, 0, 0]}><Mat color={DARK} opacity={opacity} /></RoundedBox>
    </group>
  );
}

function Building({ color, opacity }: Look) {
  return (
    <group>
      <RoundedBox args={[0.82, 1.35, 0.72]} radius={0.05} position={[-0.12, 0.68, 0]} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
      <RoundedBox args={[0.42, 0.78, 0.6]} radius={0.04} position={[0.48, 0.39, 0.04]} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
      <mesh position={[-0.12, 1.4, 0]}><boxGeometry args={[0.9, 0.1, 0.8]} /><Mat color={DARK} opacity={opacity} /></mesh>
      {[0.45, 0.75, 1.05].flatMap((y) => [-0.36, -0.12, 0.12].map((x) => (
        <mesh key={`${x}${y}`} position={[x, y, 0.366]}><boxGeometry args={[0.13, 0.15, 0.01]} /><Mat color="#fde68a" opacity={opacity} glow={0.5} /></mesh>
      )))}
    </group>
  );
}

/** Xô chứa: S3 và các managed service lưu trữ. */
function Bucket({ color, opacity }: Look) {
  return (
    <group>
      <mesh position={[0, 0.46, 0]} castShadow><cylinderGeometry args={[0.54, 0.4, 0.92, 36]} /><Mat color={color} opacity={opacity} /></mesh>
      <mesh position={[0, 0.93, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.54, 0.055, 10, 48]} /><Mat color={WHITE} opacity={opacity} /></mesh>
      <mesh position={[0, 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.485, 0.022, 8, 48]} /><Mat color={WHITE} opacity={opacity} /></mesh>
    </group>
  );
}

/** Vòng cổng: VPC endpoint. */
function Portal({ color, opacity }: Look) {
  return (
    <group>
      <mesh position={[0, 0.07, 0]} castShadow><cylinderGeometry args={[0.4, 0.46, 0.14, 32]} /><Mat color={color} opacity={opacity} /></mesh>
      <mesh position={[0, 0.6, 0]} castShadow><torusGeometry args={[0.38, 0.11, 16, 40]} /><Mat color={color} opacity={opacity} glow={0.3} /></mesh>
      <mesh position={[0, 0.6, 0]}><circleGeometry args={[0.3, 32]} /><meshBasicMaterial color={color} transparent opacity={0.35 * opacity} side={DoubleSide} depthWrite={false} /></mesh>
    </group>
  );
}

/** Trục trung tâm với các nan hoa: Transit Gateway. */
function Hub({ color, opacity }: Look) {
  return (
    <group>
      <mesh position={[0, 0.16, 0]} castShadow><cylinderGeometry args={[0.3, 0.38, 0.32, 24]} /><Mat color={color} opacity={opacity} /></mesh>
      <mesh position={[0, 0.58, 0]} castShadow><sphereGeometry args={[0.3, 28, 28]} /><Mat color={color} opacity={opacity} glow={0.25} /></mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <group key={i} position={[0, 0.58, 0]} rotation={[0, (i * Math.PI) / 3, 0]}>
          <mesh position={[0.45, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.03, 0.03, 0.4, 8]} /><Mat color={WHITE} opacity={opacity} /></mesh>
          <mesh position={[0.66, 0, 0]} castShadow><sphereGeometry args={[0.09, 16, 16]} /><Mat color={color} opacity={opacity} /></mesh>
        </group>
      ))}
    </group>
  );
}

/** Bảng chỉ đường: route table, peering. */
function Signpost({ color, opacity }: Look) {
  return (
    <group>
      <mesh position={[0, 0.45, 0]} castShadow><cylinderGeometry args={[0.055, 0.07, 0.9, 12]} /><Mat color={DARK} opacity={opacity} /></mesh>
      <RoundedBox args={[0.66, 0.2, 0.08]} radius={0.03} position={[0.16, 0.82, 0]} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
      <RoundedBox args={[0.56, 0.2, 0.08]} radius={0.03} position={[-0.14, 0.55, 0]} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
      <mesh position={[0, 0.03, 0]}><cylinderGeometry args={[0.28, 0.3, 0.06, 24]} /><Mat color={color} opacity={opacity} /></mesh>
    </group>
  );
}

/** Tấm khiên: security group, NACL. */
function Shield({ color, opacity }: Look) {
  const shape = useMemo(() => {
    const s = new Shape();
    s.moveTo(0, 0.46);
    s.quadraticCurveTo(0.2, 0.36, 0.42, 0.36);
    s.quadraticCurveTo(0.44, -0.22, 0, -0.5);
    s.quadraticCurveTo(-0.44, -0.22, -0.42, 0.36);
    s.quadraticCurveTo(-0.2, 0.36, 0, 0.46);
    return s;
  }, []);
  return (
    <group position={[0, 0.56, 0]}>
      <mesh castShadow position={[0, 0, -0.09]}>
        <extrudeGeometry args={[shape, { depth: 0.18, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }]} />
        <Mat color={color} opacity={opacity} />
      </mesh>
      <mesh position={[-0.08, -0.04, 0.13]} rotation={[0, 0, 0.75]}><boxGeometry args={[0.07, 0.2, 0.02]} /><Mat color={WHITE} opacity={opacity} /></mesh>
      <mesh position={[0.08, 0.02, 0.13]} rotation={[0, 0, -0.65]}><boxGeometry args={[0.07, 0.36, 0.02]} /><Mat color={WHITE} opacity={opacity} /></mesh>
    </group>
  );
}

/** Thẻ định danh: IAM user, role, identity. */
function Badge({ color, opacity }: Look) {
  return (
    <group>
      <RoundedBox args={[0.8, 1, 0.12]} radius={0.06} position={[0, 0.58, 0]} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
      <mesh position={[0, 0.74, 0.08]}><sphereGeometry args={[0.15, 20, 20]} /><Mat color={WHITE} opacity={opacity} /></mesh>
      {[0.44, 0.28].map((y, i) => (
        <mesh key={y} position={[0, y, 0.07]}><boxGeometry args={[0.52 - i * 0.14, 0.07, 0.02]} /><Mat color={WHITE} opacity={opacity} /></mesh>
      ))}
    </group>
  );
}

/** Chìa khoá: KMS, secret. */
function Key({ color, opacity }: Look) {
  return (
    <group position={[0, 0.62, 0]} rotation={[0, 0, 0.35]}>
      <mesh position={[-0.3, 0, 0]} castShadow><torusGeometry args={[0.25, 0.09, 14, 32]} /><Mat color={color} opacity={opacity} glow={0.15} /></mesh>
      <mesh position={[0.25, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.07, 0.07, 0.65, 14]} /><Mat color={color} opacity={opacity} /></mesh>
      {[0.36, 0.52].map((x) => (
        <mesh key={x} position={[x, -0.16, 0]}><boxGeometry args={[0.09, 0.22, 0.09]} /><Mat color={color} opacity={opacity} /></mesh>
      ))}
    </group>
  );
}

/** Ống chứa các thông điệp xếp hàng: SQS, stream. */
function Queue({ color, opacity }: Look) {
  return (
    <group position={[0, 0.42, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.36, 0.36, 1.25, 28, 1, true]} /><meshStandardMaterial color={color} transparent opacity={0.35 * opacity} side={DoubleSide} depthWrite={false} /></mesh>
      {[-0.62, 0.62].map((x) => (
        <mesh key={x} position={[x, 0, 0]} rotation={[0, Math.PI / 2, 0]} castShadow><torusGeometry args={[0.36, 0.05, 10, 32]} /><Mat color={color} opacity={opacity} /></mesh>
      ))}
      {[-0.34, 0, 0.34].map((x) => (
        <RoundedBox key={x} args={[0.24, 0.3, 0.3]} radius={0.04} position={[x, -0.1, 0]} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
      ))}
    </group>
  );
}

/** Loa phát tới nhiều nơi: SNS, EventBridge. */
function Topic({ color, opacity }: Look) {
  return (
    <group position={[0, 0.55, 0]}>
      <mesh position={[0, -0.33, 0]}><cylinderGeometry args={[0.07, 0.24, 0.4, 16]} /><Mat color={DARK} opacity={opacity} /></mesh>
      <mesh rotation={[0, 0, -Math.PI / 2]} castShadow><coneGeometry args={[0.4, 0.62, 28]} /><Mat color={color} opacity={opacity} /></mesh>
      {[0.2, 0.36].map((r, i) => (
        <mesh key={r} position={[0.36 + i * 0.13, 0, 0]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[r, 0.028, 8, 32]} /><Mat color={color} opacity={opacity} glow={0.3} /></mesh>
      ))}
    </group>
  );
}

/** Khối sét: Lambda. */
function Func({ color, opacity }: Look) {
  const shape = useMemo(() => {
    const s = new Shape();
    [[0.06, 0.34], [-0.2, -0.04], [0, -0.04], [-0.08, -0.34], [0.22, 0.08], [0.02, 0.08]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    return s;
  }, []);
  return (
    <group position={[0, 0.5, 0]}>
      <RoundedBox args={[0.86, 0.86, 0.5]} radius={0.16} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
      <mesh position={[0, 0, 0.255]}><extrudeGeometry args={[shape, { depth: 0.04, bevelEnabled: false }]} /><Mat color={WHITE} opacity={opacity} glow={0.35} /></mesh>
    </group>
  );
}

/** Ba thùng hàng: ECS, EKS, container. */
function Crates({ color, opacity }: Look) {
  return (
    <group>
      {([[-0.32, 0.22], [0.32, 0.22], [0, 0.66]] as const).map(([x, y]) => (
        <group key={`${x}${y}`} position={[x, y, 0]}>
          <RoundedBox args={[0.6, 0.42, 0.55]} radius={0.03} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
          {[-0.17, 0, 0.17].map((dx) => (
            <mesh key={dx} position={[dx, 0, 0.278]}><boxGeometry args={[0.05, 0.32, 0.01]} /><Mat color={WHITE} opacity={opacity} /></mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** Trạm phát: CloudFront edge, Route 53, Global Accelerator. */
function Tower({ color, opacity }: Look) {
  return (
    <group>
      <mesh position={[0, 0.5, 0]} castShadow><cylinderGeometry args={[0.07, 0.34, 1, 6]} /><Mat color={color} opacity={opacity} /></mesh>
      <mesh position={[0, 1.07, 0]} castShadow><sphereGeometry args={[0.15, 20, 20]} /><Mat color={color} opacity={opacity} glow={0.5} /></mesh>
      {[0.32, 0.5].map((r) => (
        <mesh key={r} position={[0, 1.07, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[r, 0.022, 8, 48]} /><Mat color={color} opacity={opacity * 0.75} /></mesh>
      ))}
    </group>
  );
}

/** Màn hình biểu đồ: CloudWatch, CloudTrail, Config, analytics. */
function Screen({ color, opacity }: Look) {
  return (
    <group>
      <mesh position={[0, 0.04, 0]}><cylinderGeometry args={[0.28, 0.32, 0.08, 24]} /><Mat color={DARK} opacity={opacity} /></mesh>
      <mesh position={[0, 0.2, 0]}><boxGeometry args={[0.1, 0.28, 0.08]} /><Mat color={DARK} opacity={opacity} /></mesh>
      <RoundedBox args={[1.08, 0.74, 0.1]} radius={0.05} position={[0, 0.68, 0]} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
      {[0.18, 0.34, 0.25, 0.46].map((h, i) => (
        <mesh key={i} position={[-0.3 + i * 0.2, 0.42 + h / 2, 0.062]}><boxGeometry args={[0.11, h, 0.02]} /><Mat color={WHITE} opacity={opacity} glow={0.2} /></mesh>
      ))}
    </group>
  );
}

/** Thư mục dùng chung: EFS, FSx. */
function Folder({ color, opacity }: Look) {
  return (
    <group>
      <RoundedBox args={[0.46, 0.2, 0.2]} radius={0.04} position={[-0.27, 0.86, -0.06]}><Mat color={color} opacity={opacity} /></RoundedBox>
      <RoundedBox args={[1.05, 0.72, 0.2]} radius={0.05} position={[0, 0.45, -0.08]} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
      <RoundedBox args={[0.86, 0.55, 0.04]} radius={0.01} position={[0.03, 0.55, 0.05]}><Mat color={WHITE} opacity={opacity} /></RoundedBox>
      <RoundedBox args={[1.05, 0.55, 0.12]} radius={0.05} position={[0, 0.36, 0.13]} rotation={[0.16, 0, 0]} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
    </group>
  );
}

/** Ổ đĩa: EBS, instance store. */
function Disk({ color, opacity }: Look) {
  return (
    <group>
      <RoundedBox args={[0.9, 0.34, 0.9]} radius={0.08} position={[0, 0.2, 0]} castShadow><Mat color={color} opacity={opacity} /></RoundedBox>
      <mesh position={[0, 0.39, 0]}><cylinderGeometry args={[0.33, 0.33, 0.04, 36]} /><Mat color={WHITE} opacity={opacity} /></mesh>
      <mesh position={[0, 0.42, 0]}><cylinderGeometry args={[0.08, 0.08, 0.04, 20]} /><Mat color={DARK} opacity={opacity} /></mesh>
      <mesh position={[0.3, 0.2, 0.455]}><sphereGeometry args={[0.04, 10, 10]} /><Mat color="#4ade80" opacity={opacity} glow={1.4} /></mesh>
    </group>
  );
}

const MODELS: Partial<Record<NodeKind, (look: Look) => React.ReactNode>> = {
  ec2: Server, db: Database, alb: LoadBalancer, igw: Gateway, nat: Nat, internet: Globe, user: User, onprem: Building,
  service: Bucket, endpoint: Portal, tgw: Hub, route: Signpost, guard: Shield,
  role: Badge, key: Key, queue: Queue, topic: Topic, function: Func, container: Crates, edge: Tower, monitor: Screen, files: Folder, volume: Disk,
};

/** Chiều cao xấp xỉ của mô hình, để đặt nhãn phía trên. */
export const HEIGHT: Partial<Record<NodeKind, number>> = {
  ec2: 1.15, db: 1.05, alb: 0.85, igw: 1.35, nat: 1.25, internet: 1.6, user: 1.25, onprem: 1.5,
  service: 1.05, endpoint: 1.1, tgw: 0.95, route: 1, guard: 1.1,
  role: 1.15, key: 1.05, queue: 0.8, topic: 1, function: 0.95, container: 0.9, edge: 1.3, monitor: 1.1, files: 1, volume: 0.5,
};

export function Model({ kind, color, opacity }: Look & { kind: NodeKind }) {
  const Part = MODELS[kind];
  return Part ? <Part color={color} opacity={opacity} /> : null;
}
