"use client";

/**
 * WorldScene: camera rig (Orbit mode + Walk mode with WASD/pointer-lock),
 * floor switching, employee entities, crosshair/click selection.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, PointerLockControls } from "@react-three/drei";
import * as THREE from "three";
import { Building } from "./building";
import { Character, useGLTFSource, type CharStatus } from "./character";

export type WorldEmployee = {
  id: number;
  code: string;
  name: string;
  title: string;
  department: string | null;
  status: CharStatus;
  desk_position: { floor: number; x: number; z: number };
  current_task: { code: string; title: string; status: string; progress: number } | null;
};

const DEPT_COLORS: Record<string, string> = {
  "Reception": "#38bdf8",
  "Customer Service": "#34d399",
  "Sales Department": "#fbbf24",
  "Operations Department": "#a78bfa",
  "Accounting Department": "#f472b6",
  "Finance Department": "#2dd4bf",
  "Marketing Department": "#fb923c",
  "Human Resources": "#60a5fa",
  "Executive": "#818cf8",
};

const FLOOR_HEIGHT = 4;

type SceneProps = {
  employees: WorldEmployee[];
  floor: number;
  walkMode: boolean;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  onLockChange: (locked: boolean) => void;
  floorToken: number; // increments when floor changes → reposition camera
};

function Player({
  walkMode,
  floor,
  floorToken,
  onLockChange,
  selectedId,
  onSelect,
}: Omit<SceneProps, "employees">) {
  const { camera, gl, scene } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const velocity = useRef(new THREE.Vector3());
  const dir = useRef(new THREE.Vector3());
  const orbitRef = useRef<any>(null);
  const lockRef = useRef<any>(null);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);

  // keyboard state
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      keys.current[e.code] = true;
      if (["KeyW", "KeyA", "KeyS", "KeyD", "Space"].includes(e.code)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => (keys.current[e.code] = false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // reposition when floor changes
  useEffect(() => {
    const y = floor * FLOOR_HEIGHT;
    if (walkMode) {
      camera.position.set(0, y + 1.7, 9);
    } else {
      camera.position.set(16, y + 9, 22);
      orbitRef.current?.target?.set?.(0, y + 1.5, 0);
      orbitRef.current?.update?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floorToken, walkMode]);

  // pointer-lock change notifications
  useEffect(() => {
    const handler = () => onLockChange(document.pointerLockElement === gl.domElement);
    document.addEventListener("pointerlockchange", handler);
    return () => document.removeEventListener("pointerlockchange", handler);
  }, [gl, onLockChange]);

  // walk-mode crosshair selection on click
  useEffect(() => {
    if (!walkMode) return;
    const el = gl.domElement;
    const onClick = () => {
      if (document.pointerLockElement !== el) return;
      raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
      const hits = raycaster.intersectObjects(scene.children, true);
      let found: number | null = null;
      for (const hit of hits) {
        let o: THREE.Object3D | null = hit.object;
        while (o && !o.userData.employeeId) o = o.parent;
        if (o?.userData.employeeId) {
          found = o.userData.employeeId as number;
          break;
        }
      }
      onSelect(found);
    };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, [walkMode, camera, raycaster, onSelect, gl]);

  useFrame((_, delta) => {
    if (!walkMode) return;
    const d = delta;
    const speed = keys.current["ShiftLeft"] ? 9 : 5;
    dir.current.set(0, 0, 0);
    if (keys.current["KeyW"]) dir.current.z -= 1;
    if (keys.current["KeyS"]) dir.current.z += 1;
    if (keys.current["KeyA"]) dir.current.x -= 1;
    if (keys.current["KeyD"]) dir.current.x += 1;
    if (dir.current.lengthSq() > 0) {
      dir.current.normalize().applyQuaternion(camera.quaternion);
      dir.current.y = 0;
      dir.current.normalize();
      velocity.current.lerp(dir.current.multiplyScalar(speed), 0.18);
    } else {
      velocity.current.lerp(new THREE.Vector3(), 0.12);
    }
    camera.position.addScaledVector(velocity.current, d);

    // clamp to building bounds + keep eye height on current floor
    const yFloor = floor * FLOOR_HEIGHT;
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -19, 19);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, -11, 11);
    camera.position.y = yFloor + 1.7;
  });

  return (
    <>
      {walkMode ? (
        <PointerLockControls ref={lockRef} />
      ) : (
        <OrbitControls
          ref={orbitRef}
          enableDamping
          dampingFactor={0.08}
          minDistance={4}
          maxDistance={70}
          maxPolarAngle={Math.PI / 2.05}
          target={[0, floor * FLOOR_HEIGHT + 1.5, 0]}
        />
      )}
    </>
  );
}

function EmployeeEntities({
  employees,
  floor,
  selectedId,
  onSelect,
  walkMode,
}: {
  employees: WorldEmployee[];
  floor: number;
  selectedId: number | null;
  onSelect: (id: number) => void;
  walkMode: boolean;
}) {
  const source = useGLTFSource();
  return (
    <>
      {employees
        .filter((e) => (e.desk_position?.floor ?? 0) === floor)
        .map((e) => {
          const baseY = floor * FLOOR_HEIGHT;
          const pos: [number, number, number] = [
            e.desk_position?.x ?? 0,
            baseY,
            e.desk_position?.z ?? 0,
          ];
          return (
            <group
              key={e.id}
              position={pos}
              userData={{ employeeId: e.id }}
              name={`emp-${e.id}`}
              onClick={(ev) => {
                ev.stopPropagation();
                onSelect(e.id);
              }}
            >
              {/* invisible-but-raycastable hitbox for crosshair selection */}
              <mesh position={[0, 1.1, 0]}>
                <boxGeometry args={[1.2, 2.3, 1.2]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
              </mesh>
              <Character
                name={e.name}
                title={e.title}
                status={e.status}
                deptColor={DEPT_COLORS[e.department ?? ""] ?? "#94a3b8"}
                selected={selectedId === e.id}
                source={source}
                position={[0, 0, 0]}
                onClick={() => onSelect(e.id)}
              />
            </group>
          );
        })}
    </>
  );
}

export function WorldScene(props: SceneProps) {
  const { floor, walkMode } = props;
  const yBase = floor * FLOOR_HEIGHT;

  return (
    <Canvas
      dpr={[1, 1.75]}
      shadows={false}
      camera={{ position: [16, yBase + 9, 22], fov: 50, near: 0.1, far: 400 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onPointerMissed={() => props.onSelect(null)}
      style={{ background: "transparent" }}
    >
      {/* lighting */}
      <ambientLight intensity={0.75} />
      <directionalLight position={[30, 40, 20]} intensity={1.15} />
      <directionalLight position={[-25, 20, -15]} intensity={0.35} color="#93c5fd" />
      <hemisphereLight args={["#dbeafe", "#0f172a", 0.35]} />
      <fog attach="fog" args={["#0b1220", 60, 190]} />

      {/* building + employees on visible floor (all floors rendered for exterior view) */}
      <Building />
      {[0, 1, 2].map((f) => (
        <group key={f}>
          <EmployeeEntities
            employees={props.employees}
            floor={f}
            selectedId={props.selectedId}
            onSelect={props.onSelect}
            walkMode={walkMode}
          />
        </group>
      ))}

      <Player
        walkMode={walkMode}
        floor={floor}
        floorToken={props.floorToken}
        onLockChange={props.onLockChange}
        selectedId={props.selectedId}
        onSelect={(id) => props.onSelect(id)}
      />
    </Canvas>
  );
}
