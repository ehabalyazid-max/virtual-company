"use client";

/**
 * The 3D company building: 3 floors, glass façade, department rooms with labels.
 * Layout mirrors backend data (departments.floor + employee desk_position).
 */
import { Html } from "@react-three/drei";

const W = 40;      // building width  (x: -20..20)
const D = 24;      // building depth  (z: -12..12)
const FH = 4;      // floor height
const SLAB = 0.3;

type Room = {
  floor: number;
  x: number; z: number; w: number; d: number;
  label: string;
  color: string;
};

const ROOMS: Room[] = [
  // ── Ground floor ──
  { floor: 0, x: 0, z: 7.5, w: 13, d: 8, label: "Reception", color: "#38bdf8" },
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
  { floor: 2, x: -10.5, z: 6.5, w: 11, d: 8, label: "Meeting Rooms", color: "#f472b6" },
  { floor: 2, x: 10.5, z: 6.5, w: 11, d: 8, label: "Board Room", color: "#facc15" },
];

const FLOOR_META = [
  { name: "Ground Floor", accent: "#38bdf8" },
  { name: "Floor 1", accent: "#34d399" },
  { name: "Floor 2 · Executive", accent: "#818cf8" },
];

function Room({ room, baseY }: { room: Room; baseY: number }) {
  const wallH = 2.6;
  const t = 0.12; // wall thickness
  const halfW = room.w / 2;
  const halfD = room.d / 2;
  return (
    <group position={[room.x, baseY, room.z]}>
      {/* floor tint */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <planeGeometry args={[room.w, room.d]} />
        <meshStandardMaterial color={room.color} transparent opacity={0.14} />
      </mesh>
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
            color="#e2e8f0"
            transparent
            opacity={0.35}
            roughness={0.4}
            metalness={0.05}
          />
        </mesh>
      ))}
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
        <meshStandardMaterial color={index === 0 ? "#334155" : "#cbd5e1"} />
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
            opacity={0.18}
            roughness={0.05}
            metalness={0.6}
          />
        </mesh>
      ))}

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

export function Building() {
  return (
    <group>
      {[0, 1, 2].map((i) => (
        <Floor key={i} index={i} />
      ))}

      {/* entrance canopy + sign */}
      <mesh position={[0, 2.6, D / 2 + 1.6]}>
        <boxGeometry args={[8, 0.25, 3.4]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
      <Html position={[0, 3.6, D / 2 + 1.7]} center distanceFactor={14}
            style={{ pointerEvents: "none" }}>
        <div style={{
          color: "#fff", fontWeight: 900, fontSize: 20, letterSpacing: 3,
          textShadow: "0 2px 10px rgba(79,70,229,.8)", whiteSpace: "nowrap",
        }}>
          VIRTUAL COMPANY
        </div>
      </Html>

      {/* ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[220, 220]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      {/* parking-lot stripes hint */}
      {[-14, -7, 7, 14].map((x) => (
        <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0, 16]}>
          <planeGeometry args={[0.18, 7]} />
          <meshBasicMaterial color="#334155" />
        </mesh>
      ))}
    </group>
  );
}
