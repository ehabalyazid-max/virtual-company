"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { Badge, Card, ErrorNote, PageHeader, Spinner, STATUS_TONE } from "@/components/ui";

type Dept = {
  id: number; code: string; name: string; floor: number;
  description: string; employee_count: number;
  employees: Array<{ id: number; code: string; name: string; title: string; status: string }>;
};

const STATUS_AR: Record<string, string> = {
  available: "متاح", busy: "مشغول", offline: "غير متصل",
  needs_intervention: "يحتاج تدخلًا",
};

export default function DepartmentsPage() {
  const profile = useAuth((s) => s.profile);
  const [depts, setDepts] = useState<Dept[] | null>(null);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);

  const canManage = profile?.role === "owner" || profile?.role === "manager";

  const load = () =>
    api.get<Dept[]>("/api/departments").then(setDepts).catch(() => setDepts([]));
  useEffect(() => { load(); }, []);

  async function createDept(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setOk(""); setBusy(true);
    try {
      await api.post("/api/departments", { name, code, description: desc, floor: 0 });
      setOk(`تم إنشاء قسم «${name}» بنجاح.`);
      setName(""); setCode(""); setDesc(""); setShowForm(false);
      load();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "فشل إنشاء القسم");
    } finally { setBusy(false); }
  }

  async function removeDept(d: Dept) {
    if (!window.confirm(`حذف القسم «${d.name}»؟`)) return;
    setErr(""); setOk("");
    try {
      await api.delete(`/api/departments/${d.id}`);
      setOk(`تم حذف القسم «${d.name}».`);
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "فشل الحذف — قد يحتوي القسم موظفين");
    }
  }

  if (!depts) return <Spinner />;

  return (
    <div>
      <PageHeader
        title="الأقسام"
        subtitle="المبنى طابق واحد — أنشئ أقسامك ونظّمها كما تريد (لا توجد بيانات جاهزة)"
        actions={
          canManage && (
            <button className="btn-primary" onClick={() => setShowForm((v) => !v)}>
              {showForm ? "إغلاق" : "+ إنشاء قسم"}
            </button>
          )
        }
      />
      <ErrorNote msg={err} />
      {ok && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          ✓ {ok}
        </div>
      )}

      {showForm && (
        <Card className="mb-5">
          <form onSubmit={createDept} className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="label">اسم القسم *</label>
              <input className="input" value={name} required
                     onChange={(e) => setName(e.target.value)}
                     placeholder="مثال: المبيعات" />
            </div>
            <div>
              <label className="label">الرمز (اختياري)</label>
              <input className="input" dir="ltr" value={code}
                     onChange={(e) => setCode(e.target.value)}
                     placeholder="SALES" />
            </div>
            <div>
              <label className="label">الوصف</label>
              <input className="input" value={desc}
                     onChange={(e) => setDesc(e.target.value)}
                     placeholder="مسؤوليات القسم…" />
            </div>
            <div className="md:col-span-3">
              <button className="btn-primary" disabled={busy}>
                {busy ? "جارٍ الإنشاء…" : "إنشاء القسم"}
              </button>
            </div>
          </form>
        </Card>
      )}

      <div className="mb-2.5 flex items-center gap-3">
        <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">
          🏢 الطابق الأرضي — المقر الرئيسي
        </h2>
        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
        <span className="text-[11px] text-slate-400">{depts.length} قسم</span>
      </div>

      {depts.length === 0 && (
        <Card>
          <div className="py-6 text-center text-sm text-slate-500">
            لا توجد أقسام بعد — اضغط «+ إنشاء قسم» لتبدأ بناء شركتك من الصفر.
          </div>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {depts.map((d) => (
          <Card key={d.id} className="flex flex-col">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-brand-500">
                  {d.code}
                </div>
                <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {d.name}
                </div>
              </div>
              <Badge tone="indigo">{d.employee_count} موظف</Badge>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {d.description || "—"}
            </p>
            <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              {d.employees.map((e) => (
                <div key={e.id} className="flex items-center justify-between text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-700 dark:text-slate-200">
                      {e.name}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">{e.title}</div>
                  </div>
                  <Badge tone={STATUS_TONE[e.status] ?? "slate"}>
                    {STATUS_AR[e.status] ?? e.status}
                  </Badge>
                </div>
              ))}
              {d.employees.length === 0 && (
                <div className="text-[11px] text-slate-400">لا موظفين معيّنين.</div>
              )}
            </div>
            {canManage && (
              <div className="mt-3 border-t border-slate-100 pt-2 dark:border-slate-800">
                <button
                  className="w-full rounded-lg px-2 py-1.5 text-[11px] font-medium text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  onClick={() => removeDept(d)}>
                  🗑 حذف القسم
                </button>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
