"use client";

/**
 * 3D Building page — full-screen world with floor switcher, walk mode (WASD),
 * employee selection panel and live task status from the backend.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { api } from "@/lib/api";
import { Badge, Spinner, STATUS_TONE } from "@/components/ui";
import { CHAR_VARIANTS } from "@/three/variants";

const WorldScene = dynamic(() => import("@/three/world").then((m) => m.WorldScene), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <Spinner label="جارٍ تحميل العالم ثلاثي الأبعاد…" />
    </div>
  ),
});

type WorldData = {
  floors: Array<{ index: number; name: string; labels: string[] }>;
  departments: Array<{ id: number; code: string; name: string; floor: number; description: string }>;
  employees: Array<{
    id: number; code: string; name: string; title: string;
    department: string | null; status: string;
    desk_position: { floor: number; x: number; z: number };
    avatar_variant: string;
    current_task: { code: string; title: string; status: string; progress: number } | null;
    metrics: Record<string, number>;
  }>;
};

const FLOOR_NAMES = ["الطابق الأرضي — المقر الرئيسي"];

export default function WorldPage() {
  const [data, setData] = useState<WorldData | null>(null);
  const [err, setErr] = useState("");
  const [floor, setFloor] = useState(0);
  const [floorToken, setFloorToken] = useState(0);
  const [walkMode, setWalkMode] = useState(false);
  const [locked, setLocked] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    api.get<WorldData>("/api/world").then(setData).catch((e) => setErr(String(e.message)));
    const t = setInterval(() => {
      api.get<WorldData>("/api/world").then(setData).catch(() => {});
    }, 20000);
    return () => clearInterval(t);
  }, []);

  const employees = useMemo(
    () => (data?.employees ?? []) as never[],
    [data],
  );

  const selected = data?.employees.find((e) => e.id === selectedId) ?? null;
  const [swapping, setSwapping] = useState(false);
  const [swapErr, setSwapErr] = useState("");

  // swap the 3D character variant of the selected employee (owner/manager API)
  const swapVariant = useCallback(async (variant: string) => {
    if (!selected || swapping) return;
    setSwapping(true);
    setSwapErr("");
    try {
      await api.put(`/api/employees/${selected.id}/appearance`, { variant });
      setData((d) =>
        d
          ? {
              ...d,
              employees: d.employees.map((e) =>
                e.id === selected.id ? { ...e, avatar_variant: variant } : e,
              ),
            }
          : d,
      );
    } catch (e) {
      setSwapErr(String((e as Error).message ?? e));
    } finally {
      setSwapping(false);
    }
  }, [selected, swapping]);

  const gotoFloor = useCallback((f: number) => {
    setFloor(f);
    setFloorToken((t) => t + 1);
  }, []);

  const toggleWalk = useCallback(() => {
    setWalkMode((w) => {
      const next = !w;
      if (!next && document.pointerLockElement) document.exitPointerLock();
      return next;
    });
  }, []);

  // ESC exits pointer lock (browser default) → sync state
  useEffect(() => {
    const onLock = () => setLocked(document.pointerLockElement !== null);
    document.addEventListener("pointerlockchange", onLock);
    return () => document.removeEventListener("pointerlockchange", onLock);
  }, []);

  if (err) {
    return <div className="text-sm text-rose-500">فشل تحميل العالم ثلاثي الأبعاد: {err}</div>;
  }

  return (
    <div className="relative h-[calc(100vh-7rem)] overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-b from-slate-800 to-slate-950 dark:border-slate-800">
      {!data && (
        <div className="absolute inset-0 z-10 flex items-center justify-center">
          <Spinner label="جارٍ جلب حالة العالم…" />
        </div>
      )}

      {data && (
        <WorldScene
          employees={employees}
          floor={floor}
          walkMode={walkMode}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onLockChange={setLocked}
          floorToken={floorToken}
        />
      )}

      {/* ── top toolbar ── */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-3 p-3">
        <div className="pointer-events-auto rounded-xl border border-white/10 bg-slate-950/75 p-3 backdrop-blur">
          <div className="mb-1.5 flex items-center gap-2">
            <span className="text-xs font-black tracking-widest text-white">
              🏢 المبنى ثلاثي الأبعاد
            </span>
            <span className="rounded bg-brand-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
              {FLOOR_NAMES[floor]}
            </span>
          </div>
          <div className="flex gap-1.5">
            <button
              onClick={() => gotoFloor(0)}
              className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-bold text-white"
              title="الطابق الوحيد"
            >
              ① الطابق الأرضي
            </button>
          </div>
          <div className="mt-2 flex gap-1.5">
            <button
              onClick={toggleWalk}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                walkMode
                  ? "bg-amber-500 text-slate-950"
                  : "bg-white/10 text-slate-300 hover:bg-white/20"
              }`}
              title="تجوّل بمفاتيح WASD والفأرة"
            >
              {walkMode ? "🚶 جارٍ التجوّل (Esc للخروج)" : "🚶 وضع التجوّل (WASD)"}
            </button>
            <button
              onClick={() => setSelectedId(null)}
              className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-white/20"
            >
              إلغاء التحديد
            </button>
          </div>
          <div className="mt-2 max-w-[260px] text-[9.5px] leading-relaxed text-slate-400">
            {walkMode
              ? locked
                ? "الفأرة تنظر حولك · WASD للحركة · Shift للركض · انقر شخصًا لتحديده"
                : "انقر المشهد لالتقاط المؤشر ثم WASD للحركة"
              : "اسحب للدوران · عجلة الفأرة للتكبير · انقر موظفًا لتحديده"}
          </div>
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="rounded-xl border border-white/10 bg-slate-950/75 p-2.5 backdrop-blur">
            <div className="mb-1.5 text-[9px] font-bold uppercase tracking-widest text-slate-400">
              الموظفون في الطابق
            </div>
            <div className="flex max-w-[320px] flex-wrap gap-1">
              {(data?.employees ?? [])
                .filter((e) => (e.desk_position?.floor ?? 0) === floor)
                .map((e) => (
                  <button
                    key={e.id}
                    onClick={() => setSelectedId(e.id)}
                    className={`rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                      selectedId === e.id
                        ? "bg-brand-500 text-white"
                        : "bg-white/10 text-slate-300 hover:bg-white/20"
                    }`}
                  >
                    {e.name.split(" ")[0]}
                    <span
                      className="ml-1 inline-block h-1.5 w-1.5 rounded-full align-middle"
                      style={{
                        background:
                          e.status === "available" ? "#22c55e"
                          : e.status === "busy" ? "#f59e0b"
                          : e.status === "needs_intervention" ? "#ef4444"
                          : "#94a3b8",
                      }}
                    />
                  </button>
                ))}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/75 px-2.5 py-1.5 text-[9.5px] text-slate-400 backdrop-blur">
           6 مظاهر · هيكل GLB <code className="text-brand-400">/models/Soldier.glb</code>{" "}
            +5 أنماط إجرائية — بدّلها لكل موظف من لوحته
          </div>
        </div>
      </div>

      {/* ── selected employee panel ── */}
      {selected && (
        <div className="absolute bottom-3 left-3 z-20 w-80 rounded-xl border border-white/10 bg-slate-950/90 p-4 text-slate-200 backdrop-blur">
          <div className="flex items-start justify-between">
            <div>
              <div className="font-mono text-[10px] text-brand-400">{selected.code}</div>
              <div className="text-sm font-bold text-white">{selected.name}</div>
              <div className="text-xs text-slate-400">
                {selected.title}
                {selected.department && ` · ${selected.department}`}
              </div>
            </div>
            <button
              className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-white"
              onClick={() => setSelectedId(null)}
            >
              ✕
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Badge tone={STATUS_TONE[selected.status] ?? "slate"}>
              {{ available: "متاح", busy: "مشغول", offline: "غير متصل", needs_intervention: "يحتاج تدخلًا" }[selected.status] ?? selected.status}
            </Badge>
            <span className="text-[10px] text-slate-500">
              مكتب {selected.desk_position?.floor === 0 ? "الأرضي" : selected.desk_position?.floor} · (
              {selected.desk_position?.x}, {selected.desk_position?.z})
            </span>
          </div>

          {selected.current_task ? (
            <div className="mt-3 rounded-lg border border-white/10 bg-white/5 p-2.5">
              <div className="text-[9px] font-bold uppercase tracking-widest text-slate-500">
                المهمة الحالية
              </div>
              <div className="mt-1 text-xs font-semibold text-slate-200">
                {selected.current_task.code} · {selected.current_task.title}
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-brand-500"
                    style={{ width: `${selected.current_task.progress}%` }}
                  />
                </div>
                <Badge tone={STATUS_TONE[selected.current_task.status] ?? "slate"}>
                  {{ Pending: "معلقة", Assigned: "مُسندة", "In Progress": "قيد التنفيذ", "Waiting for Approval": "بانتظار الموافقة", "Under Review": "قيد المراجعة", Completed: "مكتملة", Failed: "فاشلة", Cancelled: "ملغاة" }[selected.current_task.status] ?? selected.current_task.status}
                </Badge>
              </div>
            </div>
          ) : (
            <div className="mt-3 rounded-lg border border-dashed border-white/10 px-2.5 py-2 text-[10px] text-slate-500">
              لا مهمة نشطة — متاح للتكليفات.
            </div>
          )}

          <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
            <Stat label="منجزة" value={selected.metrics?.tasks_completed ?? 0} />
            <Stat label="فاشلة" value={selected.metrics?.tasks_failed ?? 0} />
            <Stat label="نجاح" value={`${selected.metrics?.success_rate ?? 100}%`} />
          </div>

          {/* ── appearance swap (3D character) ── */}
          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between">
              <div className="text-[9px] font-bold uppercase tracking-widest text-slate-500">
                المظهر ثلاثي الأبعاد
              </div>
              {swapErr && <div className="text-[9px] text-rose-400">{swapErr}</div>}
            </div>
            <div className="flex flex-wrap gap-1">
              {CHAR_VARIANTS.map((v) => {
                const active = (selected.avatar_variant ?? "soldier") === v.id;
                return (
                  <button
                    key={v.id}
                    disabled={swapping}
                    onClick={() => swapVariant(v.id)}
                    title={v.hint}
                    className={`rounded-md px-2 py-1 text-[10px] font-semibold transition disabled:opacity-50 ${
                      active
                        ? "bg-brand-500 text-white"
                        : "bg-white/10 text-slate-300 hover:bg-white/20"
                    }`}
                  >
                    {v.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-1 text-[9px] text-slate-600">
              يتغيّر حيًّا في المبنى · يُحفظ في قاعدة البيانات (المالك/المدير)
            </div>
          </div>

          <div className="mt-3 flex gap-2">
            <Link
              href={`/employees`}
              className="btn-ghost flex-1 justify-center px-2 py-1.5 text-[11px]"
            >
              الملف الكامل
            </Link>
            <Link
              href={`/conversations`}
              className="btn-primary flex-1 justify-center px-2 py-1.5 text-[11px]"
            >
              💬 محادثة الوكيل
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-md bg-white/5 px-1.5 py-1.5">
      <div className="text-[9px] text-slate-500">{label}</div>
      <div className="text-xs font-bold text-slate-200">{value}</div>
    </div>
  );
}
