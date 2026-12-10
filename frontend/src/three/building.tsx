"use client";

/**
 * The 3D company building: 3 floors, glass façade, department rooms with labels,
 * furniture (desks/chairs/meeting tables/plants/rugs), warm interior lighting
 * and an exterior plaza with trees + walkway. Layout mirrors backend data
 * (departments.floor + employee desk_position).
 */
import { Html } from "@react-three/drei";
import * as THREE from "three";

const W = 40;      // building width  (x: -20..20)
const D = 24;      // building depth  (z: -12..12)
const FH = 4;      // floor height
const SLAB = 0.3;

type Room = {
  floor: number;
  x: number; z: number; w: number; d: number;
  label: string;
  color: string;
  kind?: "reception" | "meeting" | "office";
};

const ROOMS: Room[] = [
  // ── Ground floor ──
  { floor: 0, x: 0, z: 7.5, w: 13, d: 8, label: "Reception", color: "#38bdf8", kind: "reception" },
  { floor: 0, x: -12, z: -0.5, w: 14, d: 11, label: "Customer Service", color: "#34d399" },
  { floor: 0, x: 12, z: -0.5, w: 14, d: 11, label: "Sales Department", color: "#fbbf24" },
  { floor: 0, x: 0, z: -7.5, w: 17, d: 7, label: "Operations Department", color: "#a78bfa" },
  // ── Floor 1 ──
  { floor: 1, x: -12, z: -4, w: 14, d: 12, label: "Accounting Department", color: "#f472b6" },
  { floor: 1, x: 12, z: -4, w: 14, d: 12, label: "Finance Department", color: "#2dd4bf" },
  { floor: 1, x: -12, z: 5.5, w: 14, d: 9, label: "Marketing Department", color: "#fb923c" },
  { floor: 1, x: 12, z: 6, w: 14, d: 8, label: "Human Resources", color: "#60a5fa" },
  // ── Floor 2 (Executive) ──
  { floor: 2, x: 0, z: -7.5, w: 9, d: 6, label: "CEO Office", color: "#818cf8" },
  { floor: 2, x: -7.5, z: -6.5, w: 7, d: 5, label: "COO Office", color: "#818cf8" },
  { floor: 2, x: 7.5, z: -6.5, w: 7, d: 5, label: "CFO Office", color: "#818cf8" },
  { floor: 2, x: 0, z: -1, w: 12, d: 5, label: "Executive Open Area", color: "#c084fc" },
  { floor: 2, x: -10.5, z: 6.5, w: 11, d: 8, label: "Meeting Rooms", color: "#f472b6", kind: "meeting" },
  { floor: 2, x: 10.5, z: 6.5, w: 11, d: 8, label: "Board Room", color: "#facc15", kind: "meeting" },
];

const FLOOR_META = [
  { name: "Ground Floor", accent: "#38bdf8" },
  { name: "Floor 1", accent: "#34d399" },
  { name: "Floor 2 · Executive", accent: "#818cf8" },
];

// ── furniture primitives ───────────────────────────────────────────────────

/** Employee workstation: desk + monitor + chair. Exported for world.tsx. */
export function Desk({ position, rotation = 0 }: {
  position: [number, number, number]; rotation?: number;
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* desk top + legs */}
      <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.7, 0.07, 0.85]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.55} />
      </mesh>
      {[-0.78, 0.78].map((x) => (
        <mesh key={x} position={[x, 0.37, 0]} castShadow>
          <boxGeometry args={[0.07, 0.74, 0.75]} />
          <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
      {/* monitor */}
      <mesh position={[0, 0.98, -0.28]} castShadow>
        <boxGeometry args={[0.08, 0.34, 0.5]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      <mesh position={[0.045, 0.98, -0.28]}>
        <planeGeometry args={[0.44, 0.28]} />
        <meshStandardMaterial
          color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.9}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 0.8, -0.28]}>
        <boxGeometry args={[0.05, 0.1, 0.05]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
      {/* keyboard */}
      <mesh position={[0, 0.79, 0.1]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.5, 0.18]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.9} />
      </mesh>
      {/* chair (behind desk) */}
      <group position={[0, 0, 0.85]}>
        <mesh position={[0, 0.45, 0]} castShadow>
          <boxGeometry args={[0.5, 0.08, 0.5]} />
          <meshStandardMaterial color="#1e293b" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.75, 0.24]} castShadow>
          <boxGeometry args={[0.5, 0.55, 0.07]} />
          <meshStandardMaterial color="#1e293b" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.22, 0]}>
          <cylinderGeometry args={[0.05, 0.05, 0.45, 10]} />
          <meshStandardMaterial color="#475569" metalness={0.7} />
        </mesh>
      </group>
    </group>
  );
}

function Plant({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.22, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.17, 0.44, 12]} />
        <meshStandardMaterial color="#9a3412" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.75, 0]} castShadow>
        <sphereGeometry args={[0.34, 12, 10]} />
        <meshStandardMaterial color="#16a34a" roughness={0.95} />
      </mesh>
      <mesh position={[0.18, 1.0, 0.1]} castShadow>
        <sphereGeometry args={[0.2, 10, 8]} />
        <meshStandardMaterial color="#22c55e" roughness={0.95} />
      </mesh>
    </group>
  );
}

function MeetingTable({ x, z, w, d }: { x: number; z: number; w: number; d: number }) {
  const chairs: [number, number, number, number][] = [];
  const n = Math.max(3, Math.round(w / 1.4));
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + (i + 0.5) * (w / n);
    chairs.push([cx, 0, -d / 2 - 0.55, 0]);
    chairs.push([cx, 0, d / 2 + 0.55, Math.PI]);
  }
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, 0.09, d]} />
        <meshStandardMaterial color="#78350f" roughness={0.5} />
      </mesh>
      {[-w / 2 + 0.3, w / 2 - 0.3].map((px) => (
        <mesh key={px} position={[px, 0.37, 0]} castShadow>
          <boxGeometry args={[0.14, 0.74, d - 0.3]} />
          <meshStandardMaterial color="#451a03" />
        </mesh>
      ))}
      {chairs.map(([cx, , cz, rot], i) => (
        <group key={i} position={[cx, 0, cz]} rotation={[0, rot, 0]}>
          <mesh position={[0, 0.45, 0]} castShadow>
            <boxGeometry args={[0.46, 0.08, 0.46]} />
            <meshStandardMaterial color="#334155" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.76, 0.2]} castShadow>
            <boxGeometry args={[0.46, 0.55, 0.07]} />
            <meshStandardMaterial color="#334155" roughness={0.9} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function ReceptionDesk({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.4, 1.1, 0.9]} />
        <meshStandardMaterial color="#0ea5e9" roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.13, 0]} castShadow>
        <boxGeometry args={[3.6, 0.07, 1.1]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.4} />
      </mesh>
      {/* monitor behind counter */}
      <mesh position={[0.7, 1.4, -0.3]} rotation={[0, Math.PI, 0]} castShadow>
        <boxGeometry args={[0.55, 0.36, 0.06]} />
        <meshStandardMaterial color="#0f172a" emissive="#1e3a8a" emissiveIntensity={0.4} />
      </mesh>
    </group>
  );
}

function CeilingLight({ y }: { y: number }) {
  return (
    <mesh position={[0, y - 0.04, 0]} rotation={[Math.PI / 2, 0, 0]}>
      <planeGeometry args={[2.4, 1.1]} />
      <meshStandardMaterial
        color="#fff7d6" emissive="#fde68a" emissiveIntensity={1.4}
        toneMapped={false} side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function Room({ room, baseY }: { room: Room; baseY: number }) {
  const wallH = 2.6;
  const t = 0.12; // wall thickness
  const halfW = room.w / 2;
  const halfD = room.d / 2;
  const isMeeting = room.kind === "meeting";
  return (
    <group position={[room.x, baseY, room.z]}>
      {/* floor tint + rug */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <planeGeometry args={[room.w, room.d]} />
        <meshStandardMaterial color={room.color} transparent opacity={0.14} />
      </mesh>
      {!isMeeting && room.w > 8 && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, 0]}>
          <planeGeometry args={[room.w * 0.55, room.d * 0.5]} />
          <meshStandardMaterial color={room.color} transparent opacity={0.32} roughness={0.95} />
        </mesh>
      )}
      {/* 4 partition walls (low, open-top) */}
      {[
        [0, -halfD, room.w, t],
        [0, halfD, room.w, t],
        [-halfW, 0, t, room.d],
        [halfW, 0, t, room.d],
      ].map(([x, z, ww, dd], i) => (
        <mesh key={i} position={[x as number, wallH / 2, z as number]} castShadow={false}>
          <boxGeometry args={[ww as number, wallH, dd as number]} />
          <meshStandardMaterial
            color="#f1f5f9"
            transparent
            opacity={0.42}
            roughness={0.4}
            metalness={0.05}
          />
        </mesh>
      ))}

      {/* room-type furniture */}
      {isMeeting && <MeetingTable x={0} z={0} w={Math.min(room.w - 3, 5)} d={1.6} />}
      {room.kind === "reception" && <ReceptionDesk x={0} z={-1.4} />}
      {/* plants in two corners */}
      <Plant position={[-halfW + 0.7, 0, -halfD + 0.7]} />
      <Plant position={[halfW - 0.7, 0, halfD - 0.7]} />
      {/* ceiling light */}
      <CeilingLight y={FH - SLAB} />

      {/* label */}
      <Html position={[0, wallH + 0.55, 0]} center distanceFactor={13}
            style={{ pointerEvents: "none", userSelect: "none" }}>
        <div
          style={{
            background: "rgba(15,23,42,0.82)",
            color: room.color,
            padding: "3px 10px",
            borderRadius: 999,
            fontSize: 13,
            fontWeight: 700,
            letterSpacing: 0.4,
            whiteSpace: "nowrap",
            border: `1px solid ${room.color}55`,
          }}
        >
          {room.label}
        </div>
      </Html>
    </group>
  );
}

function Floor({ index }: { index: number }) {
  const baseY = index * FH;
  const meta = FLOOR_META[index];
  return (
    <group>
      {/* structural slab */}
      <mesh position={[0, baseY - SLAB / 2, 0]} receiveShadow>
        <boxGeometry args={[W, SLAB, D]} />
        <meshStandardMaterial color={index === 0 ? "#1e293b" : "#cbd5e1"} roughness={0.85} />
      </mesh>
      {/* ceiling (underside of next floor / roof) */}
      <mesh position={[0, baseY + FH - SLAB / 2, 0]}>
        <boxGeometry args={[W, SLAB, D]} />
        <meshStandardMaterial color="#e2e8f0" />
      </mesh>

      {/* glass façade — front has entrance gap on ground floor */}
      {[
        // back wall
        { pos: [0, baseY + FH / 2, -D / 2] as [number, number, number], size: [W, FH, 0.12] as [number, number, number] },
        // left / right
        { pos: [-W / 2, baseY + FH / 2, 0] as [number, number, number], size: [0.12, FH, D] as [number, number, number] },
        { pos: [W / 2, baseY + FH / 2, 0] as [number, number, number], size: [0.12, FH, D] as [number, number, number] },
        // front (split for entrance on ground)
        ...(index === 0
          ? [
              { pos: [-W / 4 - 2, baseY + FH / 2, D / 2] as [number, number, number], size: [W / 2 - 4, FH, 0.12] as [number, number, number] },
              { pos: [W / 4 + 2, baseY + FH / 2, D / 2] as [number, number, number], size: [W / 2 - 4, FH, 0.12] as [number, number, number] },
              { pos: [0, baseY + FH - 0.5, D / 2] as [number, number, number], size: [4, 1, 0.12] as [number, number, number] },
            ]
          : [
              { pos: [0, baseY + FH / 2, D / 2] as [number, number, number], size: [W, FH, 0.12] as [number, number, number] },
            ]),
      ].map((g, i) => (
        <mesh key={i} position={g.pos}>
          <boxGeometry args={g.size} />
          <meshStandardMaterial
            color="#7dd3fc"
            transparent
            opacity={0.16}
            roughness={0.05}
            metalness={0.7}
          />
        </mesh>
      ))}

      {/* entrance sliding doors (ground) */}
      {index === 0 && (
        <>
          {[-1.05, 1.05].map((x) => (
            <mesh key={x} position={[x, 1.25, D / 2]}>
              <boxGeometry args={[1.95, 2.5, 0.08]} />
              <meshStandardMaterial
                color="#bae6fd" transparent opacity={0.4} metalness={0.8} roughness={0.05}
              />
            </mesh>
          ))}
        </>
      )}

      {/* mullions for depth */}
      {Array.from({ length: 9 }).map((_, i) => (
        <mesh key={`m${i}`} position={[-W / 2 + (i * W) / 8, baseY + FH / 2, D / 2]}>
          <boxGeometry args={[0.08, FH, 0.16]} />
          <meshStandardMaterial color="#475569" />
        </mesh>
      ))}

      {/* floor plate marking */}
      <Html position={[-W / 2 + 3.2, baseY + 0.15, D / 2 - 1.2]} center distanceFactor={16}
            style={{ pointerEvents: "none" }}>
        <div style={{
          color: meta.accent, fontWeight: 800, fontSize: 15, letterSpacing: 2,
          textShadow: "0 1px 6px rgba(0,0,0,.6)", whiteSpace: "nowrap",
        }}>
          ▲ {meta.name}
        </div>
      </Html>

      {ROOMS.filter((r) => r.floor === index).map((r) => (
        <Room key={r.label} room={r} baseY={baseY} />
      ))}
    </group>
  );
}

/** Outdoor tree (used around the plaza). */
function Tree({ position, scale = 1 }: { position: [number, number, number]; scale?: number }) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.9, 0]} castShadow>
        <cylinderGeometry args={[0.18, 0.26, 1.8, 8]} />
        <meshStandardMaterial color="#78350f" roughness={0.95} />
      </mesh>
      <mesh position={[0, 2.3, 0]} castShadow>
        <sphereGeometry args={[1.1, 10, 8]} />
        <meshStandardMaterial color="#15803d" roughness={0.95} />
      </mesh>
      <mesh position={[0.7, 1.9, 0.3]} castShadow>
        <sphereGeometry args={[0.7, 9, 7]} />
        <meshStandardMaterial color="#16a34a" roughness={0.95} />
      </mesh>
    </group>
  );
}

function LampPost({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 1.6, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.1, 3.2, 8]} />
        <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.4} />
      </mesh>
      <mesh position={[0, 3.3, 0]}>
        <sphereGeometry args={[0.22, 10, 8]} />
        <meshStandardMaterial
          color="#fde68a" emissive="#fbbf24" emissiveIntensity={1.6} toneMapped={false}
        />
      </mesh>
    </group>
  );
}

export function Building() {
  return (
    <group>
      {[0, 1, 2].map((i) => (
        <Floor key={i} index={i} />
      ))}

      {/* entrance canopy + sign */}
      <mesh position={[0, 2.6, D / 2 + 1.6]} castShadow>
        <boxGeometry args={[8, 0.25, 3.4]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
      {/* canopy downlights */}
      {[-2.4, 0, 2.4].map((x) => (
        <mesh key={x} position={[x, 2.46, D / 2 + 1.6]} rotation={[Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.18, 16]} />
          <meshStandardMaterial color="#fde68a" emissive="#fcd34d"
                                 emissiveIntensity={1.8} toneMapped={false} />
        </mesh>
      ))}
      <Html position={[0, 3.6, D / 2 + 1.7]} center distanceFactor={14}
            style={{ pointerEvents: "none" }}>
        <div style={{
          color: "#fff", fontWeight: 900, fontSize: 20, letterSpacing: 3,
          textShadow: "0 2px 10px rgba(79,70,229,.8)", whiteSpace: "nowrap",
        }}>
          VIRTUAL COMPANY
        </div>
      </Html>

      {/* ── exterior plaza ── */}
      {/* main ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[220, 220]} />
        <meshStandardMaterial color="#0f172a" roughness={0.95} />
      </mesh>
      {/* plaza tiles in front of building */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 16]} receiveShadow>
        <planeGeometry args={[34, 16]} />
        <meshStandardMaterial color="#1e293b" roughness={0.9} />
      </mesh>
      {/* walkway to entrance */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 24]} receiveShadow>
        <planeGeometry args={[5, 34]} />
        <meshStandardMaterial color="#334155" roughness={0.85} />
      </mesh>
      {/* walkway centre dashes */}
      {Array.from({ length: 6 }).map((_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 12 + i * 5]}>
          <planeGeometry args={[0.3, 2.2]} />
          <meshBasicMaterial color="#64748b" />
        </mesh>
      ))}
      {/* parking-lot stripes hint */}
      {[-14, -7, 7, 14].map((x) => (
        <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0, 16]}>
          <planeGeometry args={[0.18, 7]} />
          <meshBasicMaterial color="#334155" />
        </mesh>
      ))}
      {/* trees + lamps around the plaza */}
      <Tree position={[-24, 0, 14]} scale={1.15} />
      <Tree position={[24, 0, 14]} scale={1.15} />
      <Tree position={[-26, 0, 28]} scale={0.95} />
      <Tree position={[26, 0, 28]} scale={0.95} />
      <Tree position={[-30, 0, -8]} scale={1.3} />
      <Tree position={[30, 0, -8]} scale={1.3} />
      <LampPost position={[-4, 0, 22]} />
      <LampPost position={[4, 0, 22]} />
      <LampPost position={[-4, 0, 34]} />
      <LampPost position={[4, 0, 34]} />
    </group>
  );
}
