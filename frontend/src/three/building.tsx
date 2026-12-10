"use client";

/**
 * Building — PREMIUM SINGLE-FLOOR HQ (owner decision: one organized floor).
 *
 * One ground floor (y = 0) holding every department as glass-walled rooms:
 * Reception · CEO office · Finance · Engineering · Sales · Service · Design ·
 * Meeting room · Server room · Lounge. Plaza outside with trees, benches,
 * cars and a fountain. Employees (world.tsx) stand at their desk slots.
 */
import { useMemo, type ReactNode } from "react";
import * as THREE from "three";

export type DeskData = {
  id: number;
  name: string;
  title: string;
  dept: string;
  floor: number;
  x: number;
  z: number;
};

/** Single floor — kept as an array for API/UI compatibility. */
export const FLOORS = [0];
export const FLOOR_NAMES = ["الطابق الأرضي — المقر الرئيسي"];

const W = 42; // building width  (x)
const D = 28; // building depth   (z)
const WALL_H = 4.4;

/** Desk slots per office zone — backend hires pick the first free slot. */
export const DESK_SLOTS: Array<[number, number]> = [
  // CEO / back-left office
  [-13, -8.5], [-13, -5.5], [-10, -8.5], [-10, -5.5],
  // Engineering / back-center
  [-5, -9], [-2, -9], [2, -9], [5, -9],
  // Service / back-right
  [10, -8.5], [13, -8.5], [10, -5.5], [13, -5.5],
  // Finance / left
  [-13, 3.5], [-13, 6.5], [-10, 3.5], [-10, 6.5],
  // Sales / front-left
  [-6, 5.5], [-3, 5.5],
  // Design / right
  [10, 3.5], [13, 3.5], [10, 6.5], [13, 6.5],
  // Sales / front-right
  [3, 5.5], [6, 5.5],
];

// ── materials ───────────────────────────────────────────────────────────────
function useMats() {
  return useMemo(() => {
    const wall = new THREE.MeshStandardMaterial({ color: "#f1efe8", roughness: 0.9 });
    const wallOut = new THREE.MeshStandardMaterial({ color: "#e7e4da", roughness: 0.85 });
    const glass = new THREE.MeshStandardMaterial({
      color: "#bfe6f7", transparent: true, opacity: 0.18,
      roughness: 0.06, metalness: 0.1, side: THREE.DoubleSide,
    });
    const frame = new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.5, metalness: 0.7 });
    const marble = new THREE.MeshStandardMaterial({ color: "#eceae4", roughness: 0.25, metalness: 0.08 });
    const rug = new THREE.MeshStandardMaterial({ color: "#3d4f66", roughness: 1 });
    const wood = new THREE.MeshStandardMaterial({ color: "#8a6f4e", roughness: 0.7 });
    const dark = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.6, metalness: 0.5 });
    const accent = new THREE.MeshStandardMaterial({
      color: "#0ea5e9", roughness: 0.3, metalness: 0.4,
      emissive: "#0ea5e9", emissiveIntensity: 0.35,
    });
    const leaf = new THREE.MeshStandardMaterial({ color: "#2f9e63", roughness: 0.9 });
    const trunk = new THREE.MeshStandardMaterial({ color: "#6b4f2a", roughness: 1 });
    const grass = new THREE.MeshStandardMaterial({ color: "#274132", roughness: 1 });
    const plaza = new THREE.MeshStandardMaterial({ color: "#9aa2ad", roughness: 0.95 });
    const water = new THREE.MeshStandardMaterial({
      color: "#38bdf8", roughness: 0.1, metalness: 0.3,
      transparent: true, opacity: 0.85,
    });
    const carBody = new THREE.MeshStandardMaterial({ color: "#7c3aed", roughness: 0.3, metalness: 0.6 });
    return { wall, wallOut, glass, frame, marble, rug, wood, dark, accent,
             leaf, trunk, grass, plaza, water, carBody };
  }, []);
}
type Mats = ReturnType<typeof useMats>;

function Box({ args, material, position, rotation, castShadow = true, receiveShadow = true }:
  { args: [number, number, number]; material: THREE.Material; position: [number, number, number];
    rotation?: [number, number, number]; castShadow?: boolean; receiveShadow?: boolean }) {
  return (
    <mesh position={position} rotation={rotation} material={material}
          castShadow={castShadow} receiveShadow={receiveShadow}>
      <boxGeometry args={args} />
    </mesh>
  );
}

// ── furniture pieces ────────────────────────────────────────────────────────
function Plant({ m, position }: { m: Mats; position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh material={m.wood} castShadow position={[0, 0.22, 0]}>
        <cylinderGeometry args={[0.26, 0.2, 0.44, 10]} />
      </mesh>
      <mesh material={m.leaf} castShadow position={[0, 0.85, 0]}>
        <sphereGeometry args={[0.42, 14, 12]} />
      </mesh>
      <mesh material={m.leaf} castShadow position={[0.2, 1.1, 0.1]}>
        <sphereGeometry args={[0.26, 12, 10]} />
      </mesh>
    </group>
  );
}

function Sofa({ m, position, rotation = 0 }: { m: Mats; position: [number, number, number]; rotation?: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <Box args={[2.2, 0.5, 0.95]} material={m.rug} position={[0, 0.3, 0]} />
      <Box args={[2.2, 0.62, 0.22]} material={m.rug} position={[0, 0.62, -0.4]} />
      <Box args={[0.22, 0.6, 0.95]} material={m.rug} position={[-1.05, 0.5, 0]} />
      <Box args={[0.22, 0.6, 0.95]} material={m.rug} position={[1.05, 0.5, 0]} />
    </group>
  );
}

function MeetingTable({ m, position }: { m: Mats; position: [number, number, number] }) {
  const chairs: ReactNode[] = [];
  for (let i = 0; i < 3; i++) {
    chairs.push(
      <group key={`c1${i}`} position={[-1.7 + i * 1.7, 0, -1.4]}>
        <Box args={[0.5, 0.08, 0.5]} material={m.dark} position={[0, 0.48, 0]} />
        <Box args={[0.5, 0.5, 0.08]} material={m.dark} position={[0, 0.75, -0.24]} />
      </group>,
      <group key={`c2${i}`} position={[-1.7 + i * 1.7, 0, 1.4]}>
        <Box args={[0.5, 0.08, 0.5]} material={m.dark} position={[0, 0.48, 0]} />
        <Box args={[0.5, 0.5, 0.08]} material={m.dark} position={[0, 0.75, 0.24]} />,
      </group>,
    );
  }
  return (
    <group position={position}>
      <Box args={[5.6, 0.14, 2.1]} material={m.wood} position={[0, 0.78, 0]} />
      <Box args={[0.3, 0.72, 0.3]} material={m.dark} position={[-2.4, 0.36, 0]} />
      <Box args={[0.3, 0.72, 0.3]} material={m.dark} position={[2.4, 0.36, 0]} />
      {chairs}
    </group>
  );
}

function ServerRack({ m, position }: { m: Mats; position: [number, number, number] }) {
  return (
    <group position={position}>
      <Box args={[1.1, 2.2, 0.7]} material={m.dark} position={[0, 1.1, 0]} />
      <Box args={[0.9, 0.1, 0.05]} material={m.accent} position={[0, 1.8, 0.38]} />
      <Box args={[0.9, 0.1, 0.05]} material={m.accent} position={[0, 1.5, 0.38]} />
      <Box args={[0.9, 0.1, 0.05]} material={m.accent} position={[0, 1.2, 0.38]} />
      <Box args={[0.9, 0.1, 0.05]} material={m.accent} position={[0, 0.9, 0.38]} />
    </group>
  );
}

function ReceptionDesk({ m, position }: { m: Mats; position: [number, number, number] }) {
  return (
    <group position={position}>
      <Box args={[3.4, 1.05, 0.8]} material={m.wood} position={[0, 0.52, 0]} />
      <Box args={[3.5, 0.1, 0.95]} material={m.marble} position={[0, 1.1, 0]} />
      <Box args={[1.6, 0.5, 0.06]} material={m.accent} position={[0, 0.6, 0.43]} />
      {/* stool behind */}
      <mesh material={m.dark} castShadow position={[0, 0.3, -0.9]}>
        <cylinderGeometry args={[0.26, 0.26, 0.6, 10]} />
      </mesh>
    </group>
  );
}

function ExecutiveSuite({ m, position }: { m: Mats; position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* big CEO desk */}
      <Box args={[3.2, 0.14, 1.4]} material={m.wood} position={[0, 0.8, 0]} />
      <Box args={[3.0, 0.72, 0.16]} material={m.wood} position={[0, 0.4, -0.6]} />
      <Box args={[0.16, 0.72, 1.3]} material={m.wood} position={[-1.5, 0.4, 0]} />
      <Box args={[0.16, 0.72, 1.3]} material={m.wood} position={[1.5, 0.4, 0]} />
      {/* monitor */}
      <Box args={[1.1, 0.62, 0.07]} material={m.dark} position={[0, 1.24, -0.3]} />
      <Box args={[1.0, 0.5, 0.02]} material={m.accent} position={[0, 1.24, -0.25]} />
      {/* executive chair */}
      <mesh material={m.dark} castShadow position={[0, 0.32, -1.3]}>
        <cylinderGeometry args={[0.3, 0.3, 0.64, 12]} />
      </mesh>
      <Box args={[0.7, 0.9, 0.14]} material={m.dark} position={[0, 0.95, -1.6]} />
      {/* flag */}
      <mesh material={m.frame} castShadow position={[2.6, 1.1, -0.6]}>
        <cylinderGeometry args={[0.04, 0.04, 2.2, 8]} />
      </mesh>
      <Box args={[0.9, 0.55, 0.03]} material={m.accent} position={[2.6, 1.85, -0.3]} />
    </group>
  );
}

function Car({ m, position, rotation = 0, color }: { m: Mats; position: [number, number, number];
  rotation?: number; color?: THREE.Material }) {
  const body = color ?? m.carBody;
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <Box args={[2.4, 0.55, 1.15]} material={body} position={[0, 0.5, 0]} />
      <Box args={[1.3, 0.5, 1.05]} material={m.glass} position={[-0.1, 0.98, 0]} />
      {[[-0.8, 0.55], [0.8, 0.55], [-0.8, -0.55], [0.8, -0.55]].map(([x, z], i) => (
        <mesh key={i} material={m.dark} castShadow position={[x, 0.26, z]}
              rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.26, 0.26, 0.18, 12]} />
        </mesh>
      ))}
    </group>
  );
}

function Tree({ m, position, scale = 1 }: { m: Mats; position: [number, number, number]; scale?: number }) {
  return (
    <group position={position} scale={scale}>
      <mesh material={m.trunk} castShadow position={[0, 0.9, 0]}>
        <cylinderGeometry args={[0.16, 0.24, 1.8, 8]} />
      </mesh>
      <mesh material={m.leaf} castShadow position={[0, 2.4, 0]}>
        <sphereGeometry args={[1.0, 14, 12]} />
      </mesh>
      <mesh material={m.leaf} castShadow position={[0.5, 2.0, 0.3]}>
        <sphereGeometry args={[0.6, 12, 10]} />
      </mesh>
    </group>
  );
}

function Bench({ m, position, rotation = 0 }: { m: Mats; position: [number, number, number]; rotation?: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <Box args={[1.8, 0.1, 0.5]} material={m.wood} position={[0, 0.45, 0]} />
      <Box args={[1.8, 0.4, 0.08]} material={m.wood} position={[0, 0.7, -0.24]} />
      <Box args={[0.1, 0.45, 0.5]} material={m.frame} position={[-0.8, 0.22, 0]} />
      <Box args={[0.1, 0.45, 0.5]} material={m.frame} position={[0.8, 0.22, 0]} />
    </group>
  );
}

function Fountain({ m, position }: { m: Mats; position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh material={m.plaza} castShadow receiveShadow position={[0, 0.3, 0]}>
        <cylinderGeometry args={[2.2, 2.4, 0.6, 24]} />
      </mesh>
      <mesh material={m.water} position={[0, 0.62, 0]}>
        <cylinderGeometry args={[1.95, 1.95, 0.1, 24]} />
      </mesh>
      <mesh material={m.marble} castShadow position={[0, 1.0, 0]}>
        <cylinderGeometry args={[0.25, 0.35, 1.0, 12]} />
      </mesh>
      <mesh material={m.water} position={[0, 1.7, 0]}>
        <sphereGeometry args={[0.3, 12, 10]} />
      </mesh>
    </group>
  );
}

/** Glass partition wall with a door gap (two segments). */
function Partition({ m, from, to, gapAt = 0.5, gapW = 1.6, h = 3.2 }: {
  m: Mats; from: [number, number]; to: [number, number];
  gapAt?: number; gapW?: number; h?: number;
}) {
  const [x1, z1] = from;
  const [x2, z2] = to;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz); // rotation about Y for a Z-aligned box
  const ux = dx / len;
  const uz = dz / len;
  const cx = (x1 + x2) / 2;
  const cz = (z1 + z2) / 2;
  // gap centre in world space
  const gx = x1 + ux * len * gapAt;
  const gz = z1 + uz * len * gapAt;
  const seg1 = len * gapAt - gapW / 2;
  const seg2 = len - len * gapAt - gapW / 2;
  const seg = (dist: number, mid: number, key: string) => {
    if (dist <= 0.05) return null;
    const mx = x1 + ux * mid;
    const mz = z1 + uz * mid;
    return (
      <group key={key} position={[mx, h / 2, mz]} rotation={[0, angle, 0]}>
        <Box args={[0.1, h, dist]} material={m.glass} position={[0, 0, 0]}
             castShadow={false} />
        <Box args={[0.16, 0.12, dist]} material={m.frame} position={[0, h / 2, 0]} castShadow={false} />
        <Box args={[0.16, 0.12, dist]} material={m.frame} position={[0, -h / 2, 0]} castShadow={false} />
      </group>
    );
  };
  void cx;
  void cz;
  return (
    <>
      {seg(seg1, seg1 / 2, "a")}
      {seg(seg2, len * gapAt + gapW / 2 + seg2 / 2, "b")}
    </>
  );
}

// ── building ────────────────────────────────────────────────────────────────
export function Building({ floorHeight = WALL_H }: { floorHeight?: number }) {
  const m = useMats();
  const H = floorHeight;

  // perimeter walls with a south entrance gap (entrance centered at x=0, z=+D/2)
  const walls: Array<{ pos: [number, number, number]; args: [number, number, number] }> = [
    // north (back) solid
    { pos: [0, H / 2, -D / 2], args: [W, H, 0.3] },
    // west / east solid lower parts… full glass sides:
    { pos: [-W / 2, H / 2, -D / 4 - 1], args: [0.3, H, D / 2 - 2] },
    { pos: [-W / 2, H / 2, D / 4 + 1], args: [0.3, H, D / 2 - 2] },
    { pos: [W / 2, H / 2, -D / 4 - 1], args: [0.3, H, D / 2 - 2] },
    { pos: [W / 2, H / 2, D / 4 + 1], args: [0.3, H, D / 2 - 2] },
    // south (front) — two segments leaving a 4m entrance
    { pos: [-W / 4 - 1, H / 2, D / 2], args: [W / 2 - 2, H, 0.3] },
    { pos: [W / 4 + 1, H / 2, D / 2], args: [W / 2 - 2, H, 0.3] },
    // entrance header
    { pos: [0, H - 0.35, D / 2], args: [4.4, 0.7, 0.34] },
  ];

  return (
    <group>
      {/* ground + plaza */}
      <mesh material={m.grass} receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]}>
        <planeGeometry args={[170, 170]} />
      </mesh>
      <mesh material={m.plaza} receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 24]}>
        <planeGeometry args={[W + 6, 22]} />
      </mesh>
      {/* driveway to entrance */}
      <mesh material={m.plaza} receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 44]}>
        <planeGeometry args={[8, 40]} />
      </mesh>

      {/* building floor slab (marble) + base trim */}
      <Box args={[W, 0.28, D]} material={m.marble} position={[0, 0.14, 0]} />
      <Box args={[W + 0.5, 0.5, D + 0.5]} material={m.wallOut} position={[0, 0.1, 0]} />
      {/* subtle area rugs defining zones */}
      <Box args={[9, 0.03, 8]} material={m.rug} position={[-11, 0.3, -6.5]} castShadow={false} />
      <Box args={[9, 0.03, 8]} material={m.rug} position={[11, 0.3, -6.5]} castShadow={false} />
      <Box args={[7.5, 0.03, 6]} material={m.rug} position={[-11, 0.3, 5]} castShadow={false} />
      <Box args={[7.5, 0.03, 6]} material={m.rug} position={[11, 0.3, 5]} castShadow={false} />

      {/* outer walls (glass-heavy) */}
      {walls.map((w, i) => (
        <Box key={i} args={w.args} material={i === 0 || i >= 5 ? m.wall : m.glass}
             position={w.pos} />
      ))}
      {/* entrance glass doors */}
      <Box args={[1.9, 3.4, 0.12]} material={m.glass} position={[-1.05, 1.9, D / 2]} castShadow={false} />
      <Box args={[1.9, 3.4, 0.12]} material={m.glass} position={[1.05, 1.9, D / 2]} castShadow={false} />
      {/* door frames */}
      <Box args={[0.14, 3.6, 0.2]} material={m.frame} position={[-2.05, 1.9, D / 2]} />
      <Box args={[0.14, 3.6, 0.2]} material={m.frame} position={[0, 1.9, D / 2]} />
      <Box args={[0.14, 3.6, 0.2]} material={m.frame} position={[2.05, 1.9, D / 2]} />

      {/* roof frame (open top — full view of the floor plan) */}
      <Box args={[W + 0.6, 0.35, 0.5]} material={m.frame} position={[0, H + 0.1, -D / 2]} />
      <Box args={[W + 0.6, 0.35, 0.5]} material={m.frame} position={[0, H + 0.1, D / 2]} />
      <Box args={[0.5, 0.35, D + 0.6]} material={m.frame} position={[-W / 2, H + 0.1, 0]} />
      <Box args={[0.5, 0.35, D + 0.6]} material={m.frame} position={[W / 2, H + 0.1, 0]} />
      {/* accent band above entrance */}
      <Box args={[7, 0.5, 0.25]} material={m.accent} position={[0, H - 0.1, D / 2 + 0.18]} />

      {/* ── interior glass partitions (rooms with door gaps) ── */}
      {/* CEO office : back-left */}
      <Partition m={m} from={[-7, -D / 2 + 0.3]} to={[-7, -2]} gapAt={0.72} />
      <Partition m={m} from={[-W / 2 + 0.3, -2]} to={[-7, -2]} gapAt={0.35} />
      {/* Service : back-right */}
      <Partition m={m} from={[7, -D / 2 + 0.3]} to={[7, -2]} gapAt={0.72} />
      <Partition m={m} from={[7, -2]} to={[W / 2 - 0.3, -2]} gapAt={0.65} />
      {/* Finance : left-middle */}
      <Partition m={m} from={[-W / 2 + 0.3, 1]} to={[-7, 1]} gapAt={0.6} />
      <Partition m={m} from={[-7, 1]} to={[-7, D / 2 - 0.3]} gapAt={0.3} />
      {/* Design : right-middle */}
      <Partition m={m} from={[7, 1]} to={[W / 2 - 0.3, 1]} gapAt={0.4} />
      <Partition m={m} from={[7, 1]} to={[7, D / 2 - 0.3]} gapAt={0.7} />
      {/* meeting room : center-left block */}
      <Partition m={m} from={[-6.5, -1.5]} to={[-6.5, 6.5]} gapAt={0.5} />
      <Partition m={m} from={[-6.5, -1.5]} to={[-0.5, -1.5]} gapAt={0.5} />
      <Partition m={m} from={[-6.5, 6.5]} to={[-0.5, 6.5]} gapAt={0.5} />
      {/* server room : back-center-left corner */}
      <Partition m={m} from={[-14.5, -D / 2 + 0.3]} to={[-14.5, -9.5]} gapAt={0.7} />
      <Partition m={m} from={[-14.5, -9.5]} to={[-7, -9.5]} gapAt={0.5} />

      {/* ── room furniture ── */}
      <ReceptionDesk m={m} position={[0, 0.3, 9]} />
      <ExecutiveSuite m={m} position={[-13.5, 0.3, -7]} />
      <MeetingTable m={m} position={[-3.5, 0.3, 2.5]} />
      <ServerRack m={m} position={[-16.5, 0.3, -12]} />
      <ServerRack m={m} position={[-15.2, 0.3, -12]} />
      <Sofa m={m} position={[16.5, 0.3, 6]} rotation={-Math.PI / 2} />
      <Sofa m={m} position={[16.5, 0.3, 2.5]} rotation={-Math.PI / 2} />
      <Box args={[1.2, 0.4, 0.8]} material={m.wood} position={[14.8, 0.5, 4.2]} /> {/* coffee table */}
      {/* bookshelf in CEO office */}
      <Box args={[2.4, 2.2, 0.5]} material={m.wood} position={[-17.5, 1.4, -7]} />
      <Box args={[2.2, 0.1, 0.55]} material={m.accent} position={[-17.5, 1.9, -7]} />

      {/* plants scattered */}
      {[[-19, -11], [-19, 10], [19, -11], [19, 10], [-5.5, 10.5], [5.5, 10.5],
        [-7.5, -1.2], [7.5, 0.2], [-14, 0.5], [13.5, 8.5], [0, -12]].map(([x, z], i) => (
        <Plant key={i} m={m} position={[x, 0.3, z]} />
      ))}

      {/* ── plaza: trees, benches, cars, fountain ── */}
      <Fountain m={m} position={[13, 0, 30]} />
      <Tree m={m} position={[-16, 0, 30]} scale={1.2} />
      <Tree m={m} position={[-24, 0, 20]} scale={1} />
      <Tree m={m} position={[24, 0, 20]} scale={1.1} />
      <Tree m={m} position={[-26, 0, 34]} scale={0.9} />
      <Tree m={m} position={[26, 0, 36]} scale={1} />
      <Tree m={m} position={[-30, 0, 6]} scale={1.1} />
      <Tree m={m} position={[30, 0, 4]} scale={1} />
      <Bench m={m} position={[-8, 0, 26]} rotation={0.3} />
      <Bench m={m} position={[4, 0, 26]} rotation={-0.3} />
      <Bench m={m} position={[-14, 0, 18]} rotation={Math.PI / 2} />
      <Car m={m} position={[-6, 0, 40]} rotation={0.15} />
      <Car m={m} position={[1, 0, 42]} rotation={-0.1} color={m.accent} />
      <Car m={m} position={[7, 0, 39]} rotation={0.35} color={m.wall} />
      <Car m={m} position={[-12, 0, 44]} rotation={Math.PI / 2 + 0.1} color={m.dark} />

      {/* entry walkway bollards */}
      {[-3.5, 3.5].map((x) =>
        [20, 26, 32].map((z) => (
          <mesh key={`${x}-${z}`} material={m.frame} castShadow position={[x, 0.35, z]}>
            <cylinderGeometry args={[0.12, 0.14, 0.7, 8]} />
          </mesh>
        )),
      )}
    </group>
  );
}

/** Lightweight workstation (rendered per employee by the world). */
export function Desk({ position = [0, 0, 0] }: { position?: [number, number, number] }) {
  const m = useMats();
  return (
    <group position={position}>
      <Box args={[1.7, 0.1, 0.85]} material={m.wood} position={[0, 0.74, 0]} />
      <Box args={[0.1, 0.72, 0.8]} material={m.frame} position={[-0.78, 0.37, 0]} />
      <Box args={[0.1, 0.72, 0.8]} material={m.frame} position={[0.78, 0.37, 0]} />
      {/* monitor */}
      <Box args={[0.85, 0.5, 0.06]} material={m.dark} position={[0, 1.1, -0.28]} />
      <Box args={[0.76, 0.4, 0.02]} material={m.accent} position={[0, 1.1, -0.24]} />
      <Box args={[0.12, 0.1, 0.12]} material={m.dark} position={[0, 0.84, -0.28]} />
      {/* keyboard + chair */}
      <Box args={[0.5, 0.03, 0.18]} material={m.dark} position={[0, 0.81, 0.1]} />
      <mesh material={m.dark} castShadow position={[0, 0.3, 0.75]}>
        <cylinderGeometry args={[0.26, 0.26, 0.6, 10]} />
      </mesh>
      <Box args={[0.55, 0.6, 0.1]} material={m.dark} position={[0, 0.75, 1.0]} />
    </group>
  );
}

/** Which room (Arabic name) a desk slot belongs to — used for the legend. */
export const ROOMS: Array<{ name: string; x: number; z: number }> = [
  { name: "الاستقبال", x: 0, z: 9 },
  { name: "مكتب المدير التنفيذي", x: -13, z: -7 },
  { name: "غرفة الاجتماعات", x: -3.5, z: 2.5 },
  { name: "المالية", x: -11, z: 5 },
  { name: "الهندسة والتقنية", x: 0, z: -9 },
  { name: "خدمة العملاء", x: 11, z: -6 },
  { name: "التصميم والتسويق", x: 11, z: 5 },
  { name: "غرفة الخوادم", x: -15, z: -11 },
  { name: "صالة الاستراحة", x: 16, z: 5 },
];
