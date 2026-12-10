"use client";

/**
 * Employee character: loads the GLB/GLTF rig ONCE at scene level (public/models/
 * Soldier.glb — swappable: drop any rigged GLB with an Idle clip and it is used),
 * clones it per employee via SkeletonUtils, with improved procedural humanoids
 * for every registered variant (see three/variants.ts). Includes status ring +
 * DOM name label.
 */
import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { DEFAULT_VARIANT, type CharVariantId } from "./variants";

export type CharStatus = "available" | "busy" | "offline" | "needs_intervention";

const STATUS_COLOR: Record<CharStatus, string> = {
  available: "#22c55e",
  busy: "#f59e0b",
  offline: "#94a3b8",
  needs_intervention: "#ef4444",
};

export const GLB_URL = "/models/Soldier.glb";

export type GLTFSource = {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
};

/** Load the character GLB exactly once for the whole scene. */
export function useGLTFSource(): GLTFSource | null {
  const [src, setSrc] = useState<GLTFSource | null>(null);
  useEffect(() => {
    let alive = true;
    new GLTFLoader().load(
      GLB_URL,
      (g) => { if (alive) setSrc({ scene: g.scene, clips: g.animations }); },
      undefined,
      () => { if (alive) setSrc(null); }, // missing asset → procedural fallback
    );
    return () => { alive = false; };
  }, []);
  return src;
}

// ── procedural style palettes ──────────────────────────────────────────────
type Palette = {
  jacket: string; shirt?: string; tie?: string;
  legs: string; hair: string; accent?: string; hood?: boolean; phones?: boolean;
};

function palette(variant: string, dept: string): Palette {
  switch (variant) {
    case "executive":
      return { jacket: "#1e293b", shirt: "#f8fafc", tie: dept,
               legs: "#0f172a", hair: "#1e293b" };
    case "engineer":
      return { jacket: dept, legs: "#334155", hair: "#0f172a",
               hood: true, phones: true };
    case "casual":
      return { jacket: "#f1f5f9", legs: "#2563eb", hair: "#78350f",
               accent: dept };
    case "formal":
      return { jacket: "#e2e8f0", shirt: "#f8fafc", tie: "#334155",
               legs: "#1e293b", hair: "#3f2a16" };
    case "creative":
      return { jacket: dept, shirt: "#0f172a", legs: "#475569",
               hair: "#9a3412", accent: "#fbbf24" };
    default: // soldier-fallback look
      return { jacket: dept, legs: "#1e293b", hair: "#0f172a" };
  }
}

const SKIN = "#e8c39e";

/** Procedural low-poly humanoid — distinct look per variant. */
function ProceduralBody({ variant, deptColor }: { variant: string; deptColor: string }) {
  const p = palette(variant, deptColor);
  const ref = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Mesh>(null);
  const armR = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (ref.current) {
      ref.current.position.y = Math.sin(t * 2) * 0.02;
      ref.current.rotation.y = Math.sin(t * 0.6) * 0.08;
    }
    const swing = Math.sin(t * 2) * 0.12;
    if (armL.current) armL.current.rotation.x = swing;
    if (armR.current) armR.current.rotation.x = -swing;
  });
  const trouser = (
    <>
      <mesh position={[-0.11, 0.32, 0]} castShadow>
        <capsuleGeometry args={[0.085, 0.46, 4, 8]} />
        <meshStandardMaterial color={p.legs} roughness={0.85} />
      </mesh>
      <mesh position={[0.11, 0.32, 0]} castShadow>
        <capsuleGeometry args={[0.085, 0.46, 4, 8]} />
        <meshStandardMaterial color={p.legs} roughness={0.85} />
      </mesh>
    </>
  );
  return (
    <group ref={ref}>
      {trouser}
      {/* torso */}
      <mesh position={[0, 0.95, 0]} castShadow>
        <capsuleGeometry args={[0.19, 0.42, 4, 10]} />
        <meshStandardMaterial color={p.jacket} roughness={0.75} />
      </mesh>
      {/* shirt strip / zipper accent */}
      {p.shirt && (
        <mesh position={[0, 0.98, 0.155]}>
          <boxGeometry args={[0.1, 0.4, 0.05]} />
          <meshStandardMaterial color={p.shirt} roughness={0.7} />
        </mesh>
      )}
      {p.tie && (
        <mesh position={[0, 0.95, 0.185]} rotation={[0, 0, 0.06]}>
          <boxGeometry args={[0.05, 0.3, 0.02]} />
          <meshStandardMaterial color={p.tie} roughness={0.5} />
        </mesh>
      )}
      {p.accent && !p.shirt && (
        <mesh position={[0, 0.8, 0.17]}>
          <boxGeometry args={[0.3, 0.07, 0.03]} />
          <meshStandardMaterial color={p.accent} />
        </mesh>
      )}
      {/* arms */}
      <mesh ref={armL} position={[-0.27, 0.97, 0]} rotation={[0, 0, 0.24]} castShadow>
        <capsuleGeometry args={[0.058, 0.4, 4, 8]} />
        <meshStandardMaterial color={p.jacket} roughness={0.8} />
      </mesh>
      <mesh ref={armR} position={[0.27, 0.97, 0]} rotation={[0, 0, -0.24]} castShadow>
        <capsuleGeometry args={[0.058, 0.4, 4, 8]} />
        <meshStandardMaterial color={p.jacket} roughness={0.8} />
      </mesh>
      {/* head + hair */}
      <mesh position={[0, 1.42, 0]} castShadow>
        <sphereGeometry args={[0.155, 16, 14]} />
        <meshStandardMaterial color={SKIN} roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.47, -0.03]} scale={[1.04, 0.72, 1.04]} castShadow>
        <sphereGeometry args={[0.155, 14, 12]} />
        <meshStandardMaterial color={p.hair} roughness={0.95} />
      </mesh>
      {/* engineer extras: hood + headphones */}
      {p.hood && (
        <mesh position={[0, 1.2, -0.1]}>
          <sphereGeometry args={[0.17, 12, 10]} />
          <meshStandardMaterial color={p.jacket} roughness={0.9} />
        </mesh>
      )}
      {p.phones && (
        <group position={[0, 1.44, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <torusGeometry args={[0.17, 0.02, 8, 20, Math.PI]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.165, -0.02, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.05, 0.05, 0.04, 12]} />
              <meshStandardMaterial color="#334155" />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}

type Props = {
  name: string;
  title: string;
  status: CharStatus;
  deptColor: string;
  variant?: string;
  selected: boolean;
  source: GLTFSource | null;
  onClick: () => void;
  /** world position (floor slab top) */
  position: [number, number, number];
};

export function Character({
  name, title, status, deptColor, variant = DEFAULT_VARIANT, selected, source,
  onClick, position,
}: Props) {
  const modelRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const [ready, setReady] = useState(false);
  const useGlb = variant === "soldier" && !!source;

  // build a private clone + mixer once (GLB variant only)
  useEffect(() => {
    if (!useGlb || !source || !modelRef.current) return;
    const root = skeletonClone(source.scene);
    root.scale.setScalar(1.0);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = false;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat && mat.color) {
          const c = mat.clone();
          c.color.lerp(new THREE.Color(deptColor), 0.22);
          m.material = c;
        }
      }
    });
    modelRef.current.add(root);
    const mixer = new THREE.AnimationMixer(root);
    const idle =
      source.clips.find((c) => /idle/i.test(c.name)) ?? source.clips[0];
    if (idle) mixer.clipAction(idle).play();
    mixerRef.current = mixer;
    setReady(true);
    return () => {
      mixer.stopAllAction();
      modelRef.current?.remove(root);
      mixerRef.current = null;
      setReady(false);
    };
  }, [source, deptColor, useGlb]);

  useFrame((_, delta) => mixerRef.current?.update(delta));

  const ring = STATUS_COLOR[status];
  const labelY = 2.1;

  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {/* status ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[0.4, selected ? 0.62 : 0.5, 36]} />
        <meshBasicMaterial
          color={selected ? "#6366f1" : ring}
          transparent
          opacity={selected ? 0.95 : 0.75}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* model or fallback */}
      <group ref={modelRef} />
      {useGlb && ready ? null : (
        <ProceduralBody variant={variant} deptColor={deptColor} />
      )}

      {/* name label (DOM — works offline) */}
      <Html
        position={[0, labelY, 0]}
        center
        distanceFactor={9}
        zIndexRange={[30, 0]}
        style={{ pointerEvents: "none", userSelect: "none" }}
      >
        <div
          style={{
            transform: "translateY(-6px)",
            background: "rgba(15,23,42,0.88)",
            color: "#f8fafc",
            padding: "3px 8px",
            borderRadius: 8,
            fontSize: 11,
            lineHeight: 1.3,
            whiteSpace: "nowrap",
            textAlign: "center",
            border: `1px solid ${selected ? "#818cf8" : "rgba(148,163,184,.35)"}`,
            boxShadow: "0 2px 8px rgba(0,0,0,.4)",
          }}
        >
          <b>{name}</b>
          <span style={{ opacity: 0.65, fontSize: 9.5, display: "block" }}>{title}</span>
          <span
            style={{
              display: "inline-block",
              marginTop: 2,
              fontSize: 8.5,
              padding: "0 5px",
              borderRadius: 999,
              background: ring,
              color: "#0f172a",
              fontWeight: 700,
            }}
          >
            {status.replace("_", " ")}
          </span>
        </div>
      </Html>
    </group>
  );
}
