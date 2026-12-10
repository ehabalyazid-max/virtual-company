"use client";

/**
 * خريطة المقر — floor plan (owner decision: the3D rendering was removed to
 * save weight; this2D plan keeps every function: live employee positions,
 * status, current task, metrics and the per-employee appearance swap.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { Badge, EmptyState, ErrorNote, PageHeader, Spinner, STATUS_TONE } from "@/components/ui";

type WorldEmployee = {
  id: number; code: string; name: string; title: string;
  department: string | null; status: string;
  desk_position: { floor: number; x: number; z: number };
  avatar_variant?: string;
  current_task: { code: string; title: string; status: string; progress: number } | null;
  metrics: Record<string, number>;
};

type WorldData = {
  floors: Array<{ index: number; name: string }>;
  departments: Array<{ id: number; code: string; name: string; floor: number }>;
  employees: WorldEmployee[];
};

const STATUS_AR: Record<string, string> = {
  available: "متاح", busy: "مشغول", offline: "غير متصل",
  needs_intervention: "يحتاج تدخلًا",
};
const TASK_STATUS_AR: Record<string, string> = {
  Pending: "معلقة", Assigned: "مُسندة", "In Progress": "قيد التنفيذ",
  "Waiting for Approval": "بانتظار الموافقة", "Under Review": "قيد المراجعة",
  Completed: "مكتملة", Failed: "فاشلة", Cancelled: "ملغاة",
};

/**6 أشكال شخصيات — تُبدَّل من هنا وتُحفظ في قاعدة البيانات */
const CHAR_VARIANTS = [
  { id: "soldier", label: "رسمي", hint: "هيكل GLB متحرك" },
  { id: "executive", label: "مدير", hint: "بدلة داكنة" },
  { id: "engineer", label: "مهندس", hint: "هودي + سماعات" },
  { id: "casual", label: "عملي", hint: "تيشيرت + جينز" },
  { id: "formal", label: "كلاسيكي", hint: "قميص + ربطة عنق" },
  { id: "creative", label: "إبداعي", hint: "جاكيت ملون" },
];

// ── هندسة الطابق الواحد (إحداثيات عالمية: x −21..21 ، z −14..14) ──
const W = 42;
const D = 28;
type Room = { name: string; cx: number; cz: number; w: number; h: number; tone?: string };
const ROOMS: Room[] = [
  { name: "المدخل والاستقبال", cx: 0, cz: 10, w: 10, h: 5, tone: "sky" },
  { name: "مكتب المدير التنفيذي", cx: -13.5, cz: -7, w: 9, h: 8, tone: "indigo" },
  { name: "غرفة الاجتماعات", cx: -3.5, cz: 2.5, w: 6, h: 7, tone: "purple" },
  { name: "المالية", cx: -11.5, cz: 5.5, w: 7, h: 6, tone: "pink" },
  { name: "الهندسة والتقنية", cx: 1, cz: -9.5, w: 12, h: 5, tone: "amber" },
  { name: "خدمة العملاء", cx: 11.5, cz: -6, w: 8, h: 7, tone: "emerald" },
  { name: "التصميم والتسويق", cx: 11.5, cz: 5.5, w: 8, h: 6, tone: "orange" },
  { name: "غرفة الخوادم", cx: -15.5, cz: -11.5, w: 5, h: 4, tone: "slate" },
  { name: "صالة الاستراحة", cx: 16.5, cz: 5.5, w: 6, h: 6, tone: "teal" },
];

const TONES: Record<string, string> = {
  sky: "border-sky-300 bg-sky-50/80 text-sky-700 dark:border-sky-80 dark:bg-sky-950/40 dark:text-sky-300",
  indigo: "border-indigo-300 bg-indigo-50/80 text-indigo-700 dark:border-indigo-80 dark:bg-indigo-950/40 dark:text-indigo-300",
  purple: "border-purple-300 bg-purple-50/80 text-purple-700 dark:border-purple-80 dark:bg-purple-950/40 dark:text-purple-300",
  pink: "border-pink-300 bg-pink-50/80 text-pink-700 dark:border-pink-80 dark:bg-pink-950/40 dark:text-pink-300",
  amber: "border-amber-300 bg-amber-50/80 text-amber-700 dark:border-amber-80 dark:bg-amber-950/40 dark:text-amber-300",
  emerald: "border-emerald-300 bg-emerald-50/80 text-emerald-700 dark:border-emerald-80 dark:bg-emerald-950/40 dark:text-emerald-300",
  orange: "border-orange-300 bg-orange-50/80 text-orange-700 dark:border-orange-80 dark:bg-orange-950/40 dark:text-orange-300",
  slate: "border-slate-300 bg-slate-50/80 text-slate-600 dark:border-slate-70 dark:bg-slate-900/60 dark:text-slate-300",
  teal: "border-teal-300 bg-teal-50/80 text-teal-700 dark:border-teal-80 dark:bg-teal-950/40 dark:text-teal-300",
};

const px = (x: number) => ((x + W / 2) / W) * 100;   // world x → %
const pz = (z: number) => ((z + D / 2) / D) * 100;   // world z → %

export default function WorldPage() {
  const [data, setData] = useState<WorldData | null>(null);
  const [err, setErr] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [swapErr, setSwapErr] = useState("");

  useEffect(() => {
    api.get<WorldData>("/api/world").then(setData).catch((e) => setErr(String(e.message)));
    const t = setInterval(() => {
      api.get<WorldData>("/api/world").then(setData).catch(() => {});
    }, 20000);
    return () => clearInterval(t);
  }, []);

  const employees = useMemo(() => data?.employees ?? [], [data]);
  const selected = employees.find((e) => e.id === selectedId) ?? null;

  const swapVariant = useCallback(async (variant: string) => {
    if (!selected || swapping) return;
    setSwapping(true);
    setSwapErr("");
    try {
      await api.put(`/api/employees/${selected.id}/appearance`, { variant });
      setData((d) =>
        d
          ? { ...d, employees: d.employees.map((e) =>
              e.id === selected.id ? { ...e, avatar_variant: variant } : e) }
          : d,
      );
    } catch (e) {
      setSwapErr(String((e as Error).message ?? e));
    } finally {
      setSwapping(false);
    }
  }, [selected, swapping]);

  if (err) return <div className="text-sm text-rose-500">فشل تحميل الخريطة: {err}</div>;
  if (!data) return <Spinner label="جارٍ تحميل خريطة المقر…" />;

  return (
    <div>
      <PageHeader
        title="خريطة المقر — الطابق الأرضي"
        subtitle="مخطط حي للمكاتب والموظفين (بديل خفيف عن الرسم ثلاثي الأبعاد) — انقر موظفًا لعرضه وتبديل مظهره"
        actions={
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500" /> متاح</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-amber-500" /> مشغول</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-rose-500" /> يحتاج تدخلًا</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-slate-400" /> غير متصل</span>
          </div>
        }
      />
      <ErrorNote msg={swapErr} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr),340px]">
        {/* ── المخطط ── */}
        <div className="card overflow-hidden p-3">
          <div
            className="relative w-full overflow-hidden rounded-xl border-2 border-slate-300 bg-slate-100 dark:border-slate-600 dark:bg-slate-900"
            style={{ aspectRatio: `${W} / ${D}` }}
          >
            {/* البلازا الخارجية (أسفل = الجنوب / المدخل) */}
            <div className="absolute inset-x-0 bottom-0 flex h-[13%] items-center justify-center gap-6 border-t border-dashed border-slate-300 bg-gradient-to-t from-emerald-50 to-transparent text-[10px] text-slate-400 dark:border-slate-600">
              <span>🌳 ساحة</span>
              <span className="font-bold text-slate-500">↑ المدخل الرئيسي</span>
              <span>🅿️ مواقف</span>
            </div>

            {/* الغرف */}
            {ROOMS.map((r) => (
              <div
                key={r.name}
                className={`absolute flex items-start justify-center rounded-lg border-2 px-1 pt-1 text-center text-[9px] font-bold leading-tight shadow-sm sm:text-[10px] ${TONES[r.tone ?? "slate"]}`}
                style={{
                  left: `${px(r.cx - r.w / 2)}%`,
                  top: `${pz(r.cz - r.h / 2)}%`,
                  width: `${(r.w / W) * 100}%`,
                  height: `${(r.h / D) * 100}%`,
                }}
              >
                <span className="truncate">{r.name}</span>
              </div>
            ))}

            {/* الموظفون على مكاتبهم */}
            {employees.map((e) => {
              const x = e.desk_position?.x ?? 0;
              const z = e.desk_position?.z ?? 0;
              const active = selectedId === e.id;
              const dot =
                e.status === "available" ? "bg-emerald-500"
                : e.status === "busy" ? "bg-amber-500"
                : e.status === "needs_intervention" ? "bg-rose-500"
                : "bg-slate-400";
              return (
                <button
                  key={e.id}
                  onClick={() => setSelectedId(e.id)}
                  title={`${e.name} — ${e.title} (${STATUS_AR[e.status] ?? e.status})`}
                  className="absolute z-10 -translate-x-1/2 -translate-y-1/2 group"
                  style={{ left: `${px(x)}%`, top: `${pz(z)}%` }}
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full border-2 text-[9px] font-black text-white shadow-md transition sm:h-6 sm:w-6 ${
                      active ? "scale-125 border-slate-900 dark:border-white" : "border-white"
                    } ${dot}`}
                  >
                    {e.name.trim().charAt(0)}
                  </span>
                  <span className="pointer-events-none absolute left-1/2 top-full mt-0.5 hidden -translate-x-1/2 whitespace-nowrap rounded bg-slate-900/90 px-1.5 py-0.5 text-[9px] text-white group-hover:block">
                    {e.name}
                  </span>
                </button>
              );
            })}

            {employees.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="max-w-sm rounded-lg bg-white/90 px-4 py-3 text-center text-xs text-slate-500 shadow dark:bg-slate-900/90">
                  لا موظفين بعد —{" "}
                  <Link href="/departments" className="font-bold text-brand-500 underline">أنشئ قسمًا</Link>{" "}
                  ثم{" "}
                  <Link href="/employees" className="font-bold text-brand-500 underline">وظّف موظفك الأول</Link>{" "}
                  ليظهر على الخريطة.
                </div>
              </div>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
            <span>🏢 طابق واحد · {data.departments.length} قسم · {employees.length} موظف</span>
            <span>الإحداثيات: مكتب (x, z) من قاعدة البيانات</span>
          </div>
        </div>

        {/* ── لوحة الموظف المحدد ── */}
        <div className="card min-h-[320px] p-4">
          {!selected ? (
            <EmptyState title="اختر موظفًا من الخريطة"
                        hint="انقر أي دائرة ملونة لعرض حالته ومهامه وتبديل مظهره ثلاثي الأبعاد." />
          ) : (
            <div>
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono text-[11px] text-brand-500" dir="ltr">{selected.code}</div>
                  <div className="text-base font-bold text-slate-800 dark:text-slate-100">{selected.name}</div>
                  <div className="text-xs text-slate-500">
                    {selected.title}{selected.department ? ` · ${selected.department}` : ""}
                  </div>
                </div>
                <button className="btn-ghost px-2 py-1" onClick={() => setSelectedId(null)}>✕</button>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <Badge tone={STATUS_TONE[selected.status] ?? "slate"}>
                  {STATUS_AR[selected.status] ?? selected.status}
                </Badge>
                <Badge tone="slate">
                  مكتب ({selected.desk_position?.x ?? 0}, {selected.desk_position?.z ?? 0})
                </Badge>
              </div>

              {selected.current_task ? (
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/60">
                  <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">المهمة الحالية</div>
                  <div className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {selected.current_task.code} · {selected.current_task.title}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                      <div className="h-full rounded-full bg-brand-500"
                           style={{ width: `${selected.current_task.progress}%` }} />
                    </div>
                    <Badge tone={STATUS_TONE[selected.current_task.status] ?? "slate"}>
                      {TASK_STATUS_AR[selected.current_task.status] ?? selected.current_task.status}
                    </Badge>
                  </div>
                </div>
              ) : (
                <div className="mt-3 rounded-lg border border-dashed border-slate-200 px-2.5 py-2 text-[10px] text-slate-400 dark:border-slate-700">
                  لا مهمة نشطة — متاح للتكليفات.
                </div>
              )}

              <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
                <Stat label="منجزة" value={selected.metrics?.tasks_completed ?? 0} />
                <Stat label="فاشلة" value={selected.metrics?.tasks_failed ?? 0} />
                <Stat label="نجاح" value={`${selected.metrics?.success_rate ?? 100}%`} />
              </div>

              {/* تبديل المظهر */}
              <div className="mt-4">
                <div className="mb-1.5 text-[9px] font-bold uppercase tracking-widest text-slate-400">
                  المظهر (6 أشكال)
                </div>
                <div className="flex flex-wrap gap-1">
                  {CHAR_VARIANTS.map((v) => {
                    const active = (selected.avatar_variant ?? "soldier") === v.id;
                    return (
                      <button key={v.id} disabled={swapping} title={v.hint}
                              onClick={() => swapVariant(v.id)}
                              className={`rounded-md px-2 py-1 text-[10px] font-semibold transition disabled:opacity-50 ${
                                active
                                  ? "bg-brand-500 text-white"
                                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                              }`}>
                        {v.label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1 text-[9px] text-slate-400">
                  يُحفظ التغيير في قاعدة البيانات (المالك/المدير).
                </div>
              </div>

              <div className="mt-4 flex gap-2">
                <Link href="/employees" className="btn-ghost flex-1 justify-center px-2 py-1.5 text-[11px]">
                  الملف الكامل
                </Link>
                <Link href="/conversations" className="btn-primary flex-1 justify-center px-2 py-1.5 text-[11px]">
                  💬 محادثة الوكيل
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-slate-50 px-1.5 py-2 dark:bg-slate-800/60">
      <div className="text-[9px] text-slate-400">{label}</div>
      <div className="text-xs font-bold text-slate-700 dark:text-slate-200">{value}</div>
    </div>
  );
}
