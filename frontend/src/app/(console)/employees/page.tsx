"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { Badge, Card, EmptyState, ErrorNote, PageHeader, Spinner, STATUS_TONE } from "@/components/ui";

type Emp = {
  id: number; employee_code: string; name: string; title: string;
  department: string; department_code: string; floor: number;
  manager: { id: number; name: string; title: string } | null;
  job_description: string; skills: string[]; allowed_tools: string[];
  permissions: string[]; status: string; current_task_id: number | null;
  performance_metrics: Record<string, number>;
  desk_position: { floor: number; x: number; z: number } | null;
  is_active: boolean; has_login: boolean;
};

type EmpDetail = Emp & {
  recent_tasks: Array<{ id: number; code: string; title: string; status: string; priority: string; progress: number }>;
  direct_reports: Array<{ id: number; name: string; title: string; status: string }>;
};

const STATUS_AR: Record<string, string> = {
  available: "متاح", busy: "مشغول", offline: "غير متصل",
  needs_intervention: "يحتاج تدخلًا",
};

const ALL_PERMISSIONS = [
  "read:all", "write:tasks", "write:reports", "write:memory",
  "write:meetings", "request:approval",
];

export default function EmployeesPage() {
  const profile = useAuth((s) => s.profile);
  const [emps, setEmps] = useState<Emp[] | null>(null);
  const [depts, setDepts] = useState<Array<{ id: number; name: string }>>([]);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<EmpDetail | null>(null);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [showHire, setShowHire] = useState(false);
  const [busy, setBusy] = useState(false);
  // hire form
  const [hName, setHName] = useState("");
  const [hTitle, setHTitle] = useState("");
  const [hDept, setHDept] = useState("");
  const [hSkills, setHSkills] = useState("");
  const [hUser, setHUser] = useState("");
  const [hPass, setHPass] = useState("");

  const canManage = profile?.role === "owner" || profile?.role === "manager";

  const load = () =>
    api.get<Emp[]>("/api/employees").then(setEmps).catch((e) => setErr(String(e.message)));
  useEffect(() => {
    load();
    api.get<Array<{ id: number; name: string }>>("/api/departments")
       .then(setDepts).catch(() => {});
  }, []);

  async function hire(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setOk(""); setBusy(true);
    try {
      const created = await api.post<Emp>("/api/employees", {
        name: hName,
        title: hName ? hTitle || "أخصائي" : "",
        department_id: Number(hDept),
        skills: hSkills.split(",").map((s) => s.trim()).filter(Boolean),
        username: hUser || null,
        password: hPass || null,
      });
      setOk(`تم توظيف ${created.name} (${created.employee_code}) — وكلاء بصلاحية كاملة يحددها المالك لاحقًا.`);
      setHName(""); setHTitle(""); setHSkills(""); setHUser(""); setHPass("");
      setShowHire(false);
      load();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "فشل التوظيف");
    } finally { setBusy(false); }
  }

  async function fire(emp: Emp) {
    if (!window.confirm(`فصل الموظف «${emp.name}»؟ سيتم حذف حسابه وكل مراجعه.`)) return;
    setErr(""); setOk("");
    try {
      await api.delete(`/api/employees/${emp.id}`);
      setOk(`تم فصل ${emp.name}.`);
      setSel(null);
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "فشل الفصل");
    }
  }

  async function savePermissions(emp: EmpDetail, perms: string[], tools: string[]) {
    setErr(""); setOk("");
    try {
      await api.patch(`/api/employees/${emp.id}`, {
        permissions: perms, allowed_tools: tools,
      });
      setOk(`تم تحديث صلاحيات ${emp.name}.`);
      const full = await api.get<EmpDetail>(`/api/employees/${emp.id}`);
      setSel(full);
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "فشل الحفظ");
    }
  }

  if (!emps) return err ? <div className="text-sm text-rose-500">{err}</div> : <Spinner />;

  const filtered = emps.filter(
    (e) =>
      !q ||
      e.name.toLowerCase().includes(q.toLowerCase()) ||
      e.title.toLowerCase().includes(q.toLowerCase()) ||
      e.employee_code.toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <div>
      <PageHeader
        title="الموظفون"
        subtitle="وظّف وكلاء، افصلهم، وحدّد صلاحياتهم وأدواتهم — أنت من يقرر (لا بيانات جاهزة)"
        actions={
          <div className="flex gap-2">
            <input
              className="input w-52"
              placeholder="بحث بالاسم / المسمى / الرمز…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {canManage && (
              <button className="btn-primary" onClick={() => setShowHire((v) => !v)}>
                {showHire ? "إغلاق" : "+ توظيف موظف"}
              </button>
            )}
          </div>
        }
      />
      <ErrorNote msg={err} />
      {ok && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          ✓ {ok}
        </div>
      )}

      {showHire && (
        <Card className="mb-5">
          <div className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">
            توظيف موظف جديد
          </div>
          {depts.length === 0 ? (
            <div className="text-xs text-rose-500">
              لا يوجد أقسام بعد — <Link href="/departments" className="underline">أنشئ قسمًا أولًا</Link>.
            </div>
          ) : (
            <form onSubmit={hire} className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="label">الاسم *</label>
                <input className="input" value={hName} required
                       onChange={(e) => setHName(e.target.value)} placeholder="اسم الموظف" />
              </div>
              <div>
                <label className="label">المسمى الوظيفي</label>
                <input className="input" value={hTitle}
                       onChange={(e) => setHTitle(e.target.value)} placeholder="مثال: محلل بيانات" />
              </div>
              <div>
                <label className="label">القسم *</label>
                <select className="input" value={hDept} required
                        onChange={(e) => setHDept(e.target.value)}>
                  <option value="">اختر قسمًا…</option>
                  {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label">المهارات (مفصولة بفواصل)</label>
                <input className="input" value={hSkills}
                       onChange={(e) => setHSkills(e.target.value)} placeholder="python, تحليل, تقارير" />
              </div>
              <div>
                <label className="label">اسم مستخدم للدخول (اختياري)</label>
                <input className="input" dir="ltr" value={hUser}
                       onChange={(e) => setHUser(e.target.value)} placeholder="username" />
              </div>
              <div>
                <label className="label">كلمة المرور (مع اسم المستخدم)</label>
                <input className="input" dir="ltr" type="password" value={hPass}
                       onChange={(e) => setHPass(e.target.value)} placeholder="••••••" />
              </div>
              <div className="md:col-span-3">
                <button className="btn-primary" disabled={busy}>
                  {busy ? "جارٍ التوظيف…" : "توظيف (صلاحية كاملة افتراضيًا)"}
                </button>
              </div>
            </form>
          )}
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="tbl">
          <thead>
            <tr>
              <th>الرمز</th><th>الاسم</th><th>المسمى</th><th>القسم</th>
              <th>المدير</th><th>الحالة</th><th>المهارات</th><th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((e) => (
              <tr key={e.id}>
                <td className="font-mono text-xs text-slate-500" dir="ltr">{e.employee_code}</td>
                <td className="font-medium text-slate-800 dark:text-slate-100">{e.name}</td>
                <td className="text-slate-600 dark:text-slate-300">{e.title}</td>
                <td className="text-slate-500">{e.department || "—"}</td>
                <td className="text-slate-500">{e.manager?.name ?? "—"}</td>
                <td>
                  <Badge tone={STATUS_TONE[e.status] ?? "slate"}>
                    {STATUS_AR[e.status] ?? e.status}
                  </Badge>
                </td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    {e.skills.slice(0, 3).map((s) => (
                      <span key={s} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">{s}</span>
                    ))}
                  </div>
                </td>
                <td>
                  <button
                    className="text-xs font-medium text-brand-500 hover:underline"
                    onClick={() =>
                      api.get<EmpDetail>(`/api/employees/${e.id}`).then(setSel).catch(() => {})
                    }
                  >
                    عرض ←
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <EmptyState title="لا موظفين — وظّف أول موظف لك." />}
      </Card>

      {sel && (
        <EmployeeDrawer
          sel={sel} isOwner={profile?.role === "owner"} canManage={canManage}
          onClose={() => setSel(null)}
          onFire={() => fire(sel)}
          onSave={(perms, tools) => savePermissions(sel, perms, tools)}
          onStatus={async (status) => {
            try {
              await api.patch(`/api/employees/${sel.id}/status`, { status });
              setSel({ ...sel, status });
              load();
            } catch (e) { setErr(e instanceof Error ? e.message : "فشل"); }
          }}
        />
      )}
    </div>
  );
}

function EmployeeDrawer({
  sel, isOwner, canManage, onClose, onFire, onSave, onStatus,
}: {
  sel: EmpDetail;
  isOwner: boolean;
  canManage: boolean;
  onClose: () => void;
  onFire: () => void;
  onSave: (perms: string[], tools: string[]) => void;
  onStatus: (status: string) => void;
}) {
  const [perms, setPerms] = useState<string[]>(sel.permissions);
  const [tools, setTools] = useState<string[]>(sel.allowed_tools);
  const [tab, setTab] = useState<"info" | "access">("info");

  const toggle = (list: string[], set: (v: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div
        className="h-full w-full max-w-md overflow-y-auto border-l border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs font-mono text-brand-500" dir="ltr">{sel.employee_code}</div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{sel.name}</h2>
            <div className="text-sm text-slate-500">{sel.title} · {sel.department || "—"}</div>
          </div>
          <button className="btn-ghost px-2 py-1" onClick={onClose}>✕</button>
        </div>

        <div className="mt-3 flex gap-1 rounded-lg bg-slate-100 p-1 text-xs dark:bg-slate-800">
          <button onClick={() => setTab("info")}
                  className={`flex-1 rounded-md px-2 py-1.5 font-medium ${tab === "info" ? "bg-white shadow dark:bg-slate-700" : "text-slate-500"}`}>
            معلومات
          </button>
          <button onClick={() => setTab("access")}
                  className={`flex-1 rounded-md px-2 py-1.5 font-medium ${tab === "access" ? "bg-white shadow dark:bg-slate-700" : "text-slate-500"}`}>
            الصلاحيات والأدوات
          </button>
        </div>

        {tab === "info" ? (
          <>
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge tone={STATUS_TONE[sel.status] ?? "slate"}>{STATUS_AR[sel.status] ?? sel.status}</Badge>
              <Badge tone="slate">مكتب {sel.desk_position?.floor === 0 ? "الأرضي" : sel.desk_position?.floor ?? "—"}</Badge>
              {sel.has_login && <Badge tone="indigo">له حساب دخول</Badge>}
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {sel.job_description || "—"}
            </p>

            {canManage && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-amber-600">
                  تحكم المالك
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {["available", "busy", "offline", "needs_intervention"].map((s) => (
                    <button key={s} className="btn-ghost px-2 py-1 text-[11px]"
                            onClick={() => onStatus(s)} disabled={sel.status === s}>
                      {STATUS_AR[s]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Section title="المدير">
              {sel.manager ? `${sel.manager.name} — ${sel.manager.title}` : "— (مستوى أعلى)"}
            </Section>
            <Section title="المهارات">
              <div className="flex flex-wrap gap-1.5">
                {sel.skills.length ? sel.skills.map((s) => <Badge key={s} tone="blue">{s}</Badge>) : "—"}
              </div>
            </Section>
            <Section title="الأداء">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <Metric label="منجزة" value={sel.performance_metrics.tasks_completed} />
                <Metric label="فشلت" value={sel.performance_metrics.tasks_failed} />
                <Metric label="نسبة النجاح" value={`${sel.performance_metrics.success_rate}%`} />
                <Metric label="الرموز المستهلكة" value={sel.performance_metrics.tokens_used} />
              </div>
            </Section>
            {sel.direct_reports.length > 0 && (
              <Section title="مرؤوسون مباشرون">
                <div className="space-y-1 text-xs">
                  {sel.direct_reports.map((r) => (
                    <div key={r.id} className="flex justify-between">
                      <span>{r.name} — {r.title}</span>
                      <Badge tone={STATUS_TONE[r.status] ?? "slate"}>{STATUS_AR[r.status] ?? r.status}</Badge>
                    </div>
                  ))}
                </div>
              </Section>
            )}
            {sel.recent_tasks.length > 0 && (
              <Section title="أحدث المهام">
                <div className="space-y-1.5">
                  {sel.recent_tasks.map((t) => (
                    <Link key={t.id} href={`/tasks?id=${t.id}`}
                          className="flex items-center justify-between rounded-lg border border-slate-100 px-2.5 py-1.5 text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50">
                      <span className="truncate font-medium">{t.code} · {t.title}</span>
                      <Badge tone={STATUS_TONE[t.status] ?? "slate"}>{t.status}</Badge>
                    </Link>
                  ))}
                </div>
              </Section>
            )}
          </>
        ) : (
          <div className="mt-4 space-y-4">
            <div>
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                الصلاحيات ({perms.length})
              </div>
              <div className="space-y-1.5">
                {ALL_PERMISSIONS.map((p) => (
                  <label key={p}
                         className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700">
                    <input type="checkbox" checked={perms.includes(p)}
                           onChange={() => toggle(perms, setPerms, p)} />
                    <span className="font-mono" dir="ltr">{p}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                الأدوات ({tools.length})
              </div>
              <div className="mb-2 flex flex-wrap gap-1.5">
                <button className="btn-ghost px-2 py-1 text-[10px]"
                        onClick={() => setTools(["*"])}>"كل الأدوات"</button>
                <button className="btn-ghost px-2 py-1 text-[10px]"
                        onClick={() => setTools(sel.allowed_tools.filter((t) => t.startsWith("read:") || t.startsWith("browser:")))}>
                  قراءة + متصفح فقط
                </button>
              </div>
              <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg bg-slate-50 p-2 dark:bg-slate-800/50">
                {sel.allowed_tools.length === 0 && (
                  <div className="text-[11px] text-slate-400">لا أدوات — أضف من الحقول أعلاه.</div>
                )}
                {Array.from(new Set([...tools, ...sel.allowed_tools])).sort().map((t) => (
                  <label key={t}
                         className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[11px]">
                    <input type="checkbox" checked={tools.includes(t)}
                           onChange={() => toggle(tools, setTools, t)} />
                    <span className="font-mono text-slate-600 dark:text-slate-300" dir="ltr">{t}</span>
                  </label>
                ))}
              </div>
            </div>
            {canManage && (
              <div className="flex gap-2">
                <button className="btn-primary flex-1" onClick={() => onSave(perms, tools)}>
                  حفظ الصلاحيات
                </button>
              </div>
            )}
          </div>
        )}

        {canManage && (
          <div className="mt-5 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              className="w-full rounded-lg border border-rose-200 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/30"
              onClick={onFire}>
              🗑 فصل الموظف (حذف نهائي)
            </button>
            {isOwner && (
              <div className="mt-1.5 text-[10px] text-slate-400">
                المالك يتحكم في التوظيف والفصل والصلاحيات — وكلاء بلا صلاحيات مقصورة.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
      <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
        {title}
      </div>
      <div className="text-xs text-slate-600 dark:text-slate-300">{children}</div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-800/60">
      <div className="text-[10px] text-slate-400">{label}</div>
      <div className="font-bold text-slate-700 dark:text-slate-200">{value ?? 0}</div>
    </div>
  );
}
