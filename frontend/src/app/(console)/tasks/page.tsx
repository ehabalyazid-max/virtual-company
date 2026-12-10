"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { Badge, Card, EmptyState, ErrorNote, Modal, PageHeader, Progress, Spinner, STATUS_TONE } from "@/components/ui";

type Task = {
  id: number; code: string; title: string; description: string;
  status: string; priority: string; progress: number;
  assignee: { id: number; name: string; title: string; code: string; status: string } | null;
  due_date: string | null; requires_approval: boolean; depends_on: number[];
  result_summary: string; tokens_used: number; budget_tokens: number;
  attempts: number; max_retries: number;
};
type TaskDetail = Task & {
  comments: Array<{ id: number; body: string; author: string; created_at: string }>;
  events: Array<{ id: number; event_type: string; actor: string; payload: Record<string, unknown>; created_at: string }>;
};

const STATUSES = ["Pending", "Assigned", "In Progress", "Waiting for Approval",
                  "Under Review", "Completed", "Failed", "Cancelled"];
const PRIORITIES = ["low", "medium", "high", "critical"];
const STATUS_AR: Record<string, string> = {
  Pending: "معلقة", Assigned: "مُسندة", "In Progress": "قيد التنفيذ",
  "Waiting for Approval": "بانتظار الموافقة", "Under Review": "قيد المراجعة",
  Completed: "مكتملة", Failed: "فاشلة", Cancelled: "ملغاة",
};
const PRIORITY_AR: Record<string, string> = {
  low: "منخفضة", medium: "متوسطة", high: "عالية", critical: "حرجة",
};

function TasksInner() {
  const params = useSearchParams();
  const profile = useAuth((s) => s.profile);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<TaskDetail | null>(null);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState("");
  const [comment, setComment] = useState("");
  const [form, setForm] = useState({
    title: "", description: "", priority: "medium", due_date: "",
    assignee_employee_id: "", requires_approval: false,
  });
  const [emps, setEmps] = useState<Array<{ id: number; name: string; title: string }>>([]);

  const load = () => {
    const qs = new URLSearchParams();
    if (status) qs.set("status", status);
    if (priority) qs.set("priority", priority);
    if (q) qs.set("q", q);
    api.get<Task[]>(`/api/tasks?${qs}`).then(setTasks).catch((e) => setErr(String(e.message)));
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [status, priority, q]);
  useEffect(() => {
    api.get<Array<{ id: number; name: string; title: string }>>("/api/employees")
      .then(setEmps).catch(() => {});
    const id = params.get("id");
    if (id) openTask(Number(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openTask(id: number) {
    try { setSel(await api.get<TaskDetail>(`/api/tasks/${id}`)); } catch {}
  }

  async function create() {
    setErr("");
    try {
      const t = await api.post<Task>("/api/tasks", {
        title: form.title, description: form.description, priority: form.priority,
        due_date: form.due_date ? new Date(form.due_date).toISOString() : null,
        assignee_employee_id: form.assignee_employee_id ? Number(form.assignee_employee_id) : null,
        requires_approval: form.requires_approval,
      });
      setCreating(false);
      setForm({ title: "", description: "", priority: "medium", due_date: "",
                assignee_employee_id: "", requires_approval: false });
      load();
      openTask(t.id);
    } catch (e) { setErr(e instanceof Error ? e.message : "failed"); }
  }

  async function patch(body: Record<string, unknown>) {
    if (!sel) return;
    setErr("");
    try {
      await api.patch(`/api/tasks/${sel.id}`, body);
      await openTask(sel.id);
      load();
    } catch (e) { setErr(e instanceof Error ? e.message : "failed"); }
  }

  async function addComment() {
    if (!sel || !comment.trim()) return;
    try {
      await api.post(`/api/tasks/${sel.id}/comments`, { body: comment });
      setComment("");
      await openTask(sel.id);
    } catch (e) { setErr(e instanceof Error ? e.message : "failed"); }
  }

  if (!tasks) return <Spinner />;

  return (
    <div>
      <PageHeader
        title="المهام"
        subtitle="دورة الحياة: معلقة → مُسندة → قيد التنفيذ → موافقة → مراجعة → مكتملة"
        actions={<button className="btn-primary" onClick={() => setCreating(true)}>+ مهمة جديدة</button>}
      />
      <ErrorNote msg={err} />
      <div className="mb-3 flex flex-wrap gap-2">
        <input className="input w-48" placeholder="بحث…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">كل الحالات</option>
          {STATUSES.map((s) => <option key={s}>{STATUS_AR[s] ?? s}</option>)}
        </select>
        <select className="input w-36" value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="">كل الأولويات</option>
          {PRIORITIES.map((p) => <option key={p}>{PRIORITY_AR[p] ?? p}</option>)}
        </select>
        <button className="btn-ghost" onClick={() => { setStatus(""); setPriority(""); setQ(""); }}>
          إعادة تعيين
        </button>
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="tbl">
          <thead>
            <tr>
              <th>الرمز</th><th>العنوان</th><th>المسؤول</th><th>الأولوية</th>
              <th>الحالة</th><th>التقدم</th><th>الاستحقاق</th><th>الرموز</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
              <tr key={t.id} className="cursor-pointer" onClick={() => openTask(t.id)}>
                <td className="font-mono text-xs text-brand-500">{t.code}</td>
                <td className="font-medium text-slate-800 dark:text-slate-100">
                  {t.title}
                  {t.requires_approval && <span className="ml-1.5 text-amber-500" title="يتطلب موافقة">⚖</span>}
                </td>
                <td className="text-slate-500">{t.assignee?.name ?? "—"}</td>
                <td>
                  <Badge tone={t.priority === "critical" ? "red" : t.priority === "high" ? "amber" : "slate"}>
                    {PRIORITY_AR[t.priority] ?? t.priority}
                  </Badge>
                </td>
                <td><Badge tone={STATUS_TONE[t.status] ?? "slate"}>{STATUS_AR[t.status] ?? t.status}</Badge></td>
                <td className="w-28"><Progress value={t.progress} /></td>
                <td className="text-xs text-slate-500">
                  {t.due_date ? new Date(t.due_date).toLocaleDateString() : "—"}
                </td>
                <td className="text-xs tabular-nums text-slate-400">
                  {t.tokens_used}/{t.budget_tokens}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {tasks.length === 0 && <EmptyState title="لا مهام مطابقة للفلاتر." />}
      </Card>

      {/* create modal */}
      <Modal open={creating} onClose={() => setCreating(false)} title="مهمة جديدة">
        <div className="space-y-3">
          <div><label className="label">العنوان</label>
            <input className="input" value={form.title}
                   onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div><label className="label">الوصف</label>
            <textarea className="input" rows={3} value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">الأولوية</label>
              <select className="input" value={form.priority}
                      onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                {PRIORITIES.map((p) => <option key={p}>{PRIORITY_AR[p] ?? p}</option>)}
              </select></div>
            <div><label className="label">تاريخ الاستحقاق</label>
              <input className="input" type="date" value={form.due_date}
                     onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></div>
          </div>
          <div><label className="label">المسؤول</label>
            <select className="input" value={form.assignee_employee_id}
                    onChange={(e) => setForm({ ...form, assignee_employee_id: e.target.value })}>
              <option value="">— غير مُسندة (معلقة) —</option>
              {emps.map((e) => <option key={e.id} value={e.id}>{e.name} — {e.title}</option>)}
            </select></div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={form.requires_approval}
                   onChange={(e) => setForm({ ...form, requires_approval: e.target.checked })} />
            يتطلب موافقة المالك قبل الإنجاز
          </label>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setCreating(false)}>إلغاء</button>
            <button className="btn-primary" onClick={create} disabled={form.title.length < 3}>إنشاء</button>
          </div>
        </div>
      </Modal>

      {/* detail drawer */}
      {sel && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setSel(null)}>
          <div className="h-full w-full max-w-xl overflow-y-auto border-l border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
               onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <div className="font-mono text-xs text-brand-500">{sel.code}</div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">{sel.title}</h2>
              </div>
              <button className="btn-ghost px-2 py-1" onClick={() => setSel(null)}>✕</button>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <Badge tone={STATUS_TONE[sel.status] ?? "slate"}>{STATUS_AR[sel.status] ?? sel.status}</Badge>
              <Badge tone={sel.priority === "critical" ? "red" : "slate"}>{PRIORITY_AR[sel.priority] ?? sel.priority}</Badge>
              {sel.requires_approval && <Badge tone="amber">يتطلب موافقة</Badge>}
              {sel.assignee && <Badge tone="indigo">👤 {sel.assignee.name}</Badge>}
            </div>

            {err && <div className="mt-3"><ErrorNote msg={err} /></div>}

            {/* status actions */}
            <div className="mt-4 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <div className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                تحديث الحالة
              </div>
              <div className="flex flex-wrap gap-1.5">
                {STATUSES.filter((s) => s !== sel.status).map((s) => (
                  <button key={s} className="btn-ghost px-2 py-1 text-[11px]"
                          onClick={() => patch({ status: s })}>
                    {STATUS_AR[s] ?? s}
                  </button>
                ))}
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <input type="range" min={0} max={100} value={sel.progress}
                       onChange={(e) => setSel({ ...sel, progress: Number(e.target.value) })}
                       onMouseUp={(e) => patch({ progress: Number((e.target as HTMLInputElement).value) })}
                       className="flex-1" />
                <span className="w-9 text-right text-xs font-bold">{sel.progress}%</span>
              </div>
            </div>

            <p className="mt-4 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">
              {sel.description || "بلا وصف."}
            </p>

            {sel.result_summary && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
                <b>نتيجة مُتحقق منها:</b> {sel.result_summary}
              </div>
            )}

            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800">
                <div className="font-bold text-slate-700 dark:text-slate-200">{sel.tokens_used}/{sel.budget_tokens}</div>
                <div className="text-slate-400">ميزانية الرموز</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800">
                <div className="font-bold text-slate-700 dark:text-slate-200">{sel.attempts}/{sel.max_retries}</div>
                <div className="text-slate-400">محاولات</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800">
                <div className="font-bold text-slate-700 dark:text-slate-200">{sel.depends_on.length}</div>
                <div className="text-slate-400">تبعيات</div>
              </div>
            </div>

            {/* comments */}
            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                تعليقات ({sel.comments.length})
              </div>
              <div className="space-y-2">
                {sel.comments.map((c) => (
                  <div key={c.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60">
                    <div className="mb-0.5 font-semibold text-slate-600 dark:text-slate-300">
                      {c.author} <span className="font-normal text-slate-400">
                        · {new Date(c.created_at + "Z").toLocaleString()}</span>
                    </div>
                    {c.body}
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <input className="input" placeholder="أضف تعليقًا…" value={comment}
                       onChange={(e) => setComment(e.target.value)}
                       onKeyDown={(e) => e.key === "Enter" && addComment()} />
                <button className="btn-primary" onClick={addComment}>إرسال</button>
              </div>
            </div>

            {/* events */}
            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                سجل التنفيذ
              </div>
              <div className="space-y-1.5">
                {sel.events.map((ev) => (
                  <div key={ev.id} className="flex items-start gap-2 text-[11px]">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                    <div>
                      <span className="font-medium text-slate-600 dark:text-slate-300">{ev.event_type}</span>
                      <span className="text-slate-400"> — {ev.actor}</span>
                      <div className="text-[10px] text-slate-400">
                        {new Date(ev.created_at + "Z").toLocaleString()}
                        {ev.payload?.reason ? ` · ${ev.payload.reason}` : ""}
                      </div>
                    </div>
                  </div>
                ))}
                {sel.events.length === 0 && <div className="text-xs text-slate-400">لا أحداث.</div>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TasksPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <TasksInner />
    </Suspense>
  );
}
