"use client";

/**
 * Employee character: loads the GLB/GLTF rig ONCE at scene level (public/models/
 * Soldier.glb — swappable: drop any rigged GLB with an Idle clip and it is used),
 * clones it per employee via SkeletonUtils, with a procedural humanoid fallback
 * when the asset is unavailable. Includes status ring + DOM name label.
 */
import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";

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

/** Procedural low-poly humanoid — fallback when GLB missing. */
function ProceduralBody({ color }: { color: string }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.elapsedTime;
    ref.current.position.y = Math.sin(t * 2) * 0.02;
    ref.current.rotation.y = Math.sin(t * 0.6) * 0.08;
  });
  return (
    <group ref={ref}>
      <mesh position={[-0.11, 0.35, 0]}>
        <capsuleGeometry args={[0.09, 0.5, 4, 8]} />
        <meshStandardMaterial color="#1e293b" />
      </mesh>
      <mesh position={[0.11, 0.35, 0]}>
        <capsuleGeometry args={[0.09, 0.5, 4, 8]} />
        <meshStandardMaterial color="#1e293b" />
      </mesh>
      <mesh position={[0, 0.95, 0]}>
        <capsuleGeometry args={[0.2, 0.45, 4, 10]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[-0.28, 0.98, 0]} rotation={[0, 0, 0.25]}>
        <capsuleGeometry args={[0.06, 0.42, 4, 8]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[0.28, 0.98, 0]} rotation={[0, 0, -0.25]}>
        <capsuleGeometry args={[0.06, 0.42, 4, 8]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[0, 1.45, 0]}>
        <sphereGeometry args={[0.16, 16, 12]} />
        <meshStandardMaterial color="#e8c39e" />
      </mesh>
    </group>
  );
}

type Props = {
  name: string;
  title: string;
  status: CharStatus;
  deptColor: string;
  selected: boolean;
  source: GLTFSource | null;
  onClick: () => void;
  /** world position (floor slab top) */
  position: [number, number, number];
};

export function Character({
  name, title, status, deptColor, selected, source, onClick, position,
}: Props) {
  const modelRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const [ready, setReady] = useState(false);

  // build a private clone + mixer once
  useEffect(() => {
    if (!source || !modelRef.current) return;
    const root = skeletonClone(source.scene);
    root.scale.setScalar(1.0);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = false;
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
  }, [source, deptColor]);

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
      {(!source || !ready) && <ProceduralBody color={deptColor} />}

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
