"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Badge, Card, EmptyState, ErrorNote, Modal, PageHeader, Spinner, STATUS_TONE } from "@/components/ui";

type Meeting = {
  id: number; title: string; meeting_type: string; scheduled_at: string | null;
  duration_minutes: number;
  organizer: { id: number; name: string } | null;
  attendees: Array<{ id: number; name: string; title: string }>;
  agenda: string; minutes: string; status: string;
};

export default function MeetingsPage() {
  const [rows, setRows] = useState<Meeting[] | null>(null);
  const [err, setErr] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: "", agenda: "", scheduled_at: "", duration_minutes: 30 });
  const [minutesFor, setMinutesFor] = useState<Meeting | null>(null);
  const [minutesText, setMinutesText] = useState("");
  const [emps, setEmps] = useState<Array<{ id: number; name: string; title: string }>>([]);
  const [attendees, setAttendees] = useState<number[]>([]);

  const load = () => api.get<Meeting[]>("/api/meetings").then(setRows).catch((e) => setErr(String(e.message)));
  useEffect(() => {
    load();
    api.get<typeof emps>("/api/employees").then(setEmps).catch(() => {});
  }, []);

  async function create() {
    setErr("");
    try {
      await api.post("/api/meetings", {
        title: form.title, agenda: form.agenda,
        scheduled_at: form.scheduled_at ? new Date(form.scheduled_at).toISOString() : null,
        duration_minutes: Number(form.duration_minutes),
        attendee_employee_ids: attendees,
      });
      setCreating(false);
      setForm({ title: "", agenda: "", scheduled_at: "", duration_minutes: 30 });
      setAttendees([]);
      load();
    } catch (e) { setErr(e instanceof Error ? e.message : "failed"); }
  }

  async function saveMinutes() {
    if (!minutesFor) return;
    try {
      await api.post(`/api/meetings/${minutesFor.id}/minutes`, {
        minutes: minutesText, status: "done",
      });
      setMinutesFor(null);
      load();
    } catch (e) { setErr(e instanceof Error ? e.message : "failed"); }
  }

  return (
    <div>
      <PageHeader
        title="الاجتماعات"
        subtitle="اجتماعات الإدارة والفرق والفردية بأجنحتها ومحاضرها"
        actions={<button className="btn-primary" onClick={() => setCreating(true)}>+ جدولة</button>}
      />
      <ErrorNote msg={err} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows === null && <Spinner />}
        {rows?.map((m) => (
          <Card key={m.id}>
            <div className="flex items-start justify-between">
              <Badge tone={m.meeting_type === "board" ? "purple" : "blue"}>
                {{ board: "مجلس", team: "فريق", one_on_one: "فردي" }[m.meeting_type] ?? m.meeting_type}
              </Badge>
              <Badge tone={STATUS_TONE[m.status] === undefined ? "slate" : STATUS_TONE[m.status]}>
                {{ scheduled: "مجدولة", done: "منتهية", cancelled: "ملغاة" }[m.status] ?? m.status}
              </Badge>
            </div>
            <div className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-100">{m.title}</div>
            <div className="mt-0.5 text-xs text-slate-500">
              {m.scheduled_at
                ? `${new Date(m.scheduled_at + "Z").toLocaleString()} · ${m.duration_minutes}m`
                : "غير مجدولة"}
              {m.organizer && ` · ${m.organizer.name}`}
            </div>
            {m.agenda && (
              <p className="mt-2 rounded-lg bg-slate-50 px-2.5 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                📋 {m.agenda}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-1">
              {m.attendees.map((a) => (
                <span key={a.id} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  {a.name}
                </span>
              ))}
            </div>
            {m.minutes ? (
              <div className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">
                ✓ حُفظت المحاضر
              </div>
            ) : (
              <button className="mt-3 text-xs font-medium text-brand-500 hover:underline"
                      onClick={() => { setMinutesFor(m); setMinutesText(""); }}>
                إضافة محاضر ←
              </button>
            )}
          </Card>
        ))}
      </div>
      {rows?.length === 0 && <EmptyState title="لا اجتماعات مجدولة." />}

      <Modal open={creating} onClose={() => setCreating(false)} title="جدولة اجتماع">
        <div className="space-y-3">
          <div><label className="label">العنوان</label>
            <input className="input" value={form.title}
                   onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div><label className="label">جدول الأعمال</label>
            <textarea className="input" rows={3} value={form.agenda}
                      onChange={(e) => setForm({ ...form, agenda: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">الموعد</label>
              <input className="input" type="datetime-local" value={form.scheduled_at}
                     onChange={(e) => setForm({ ...form, scheduled_at: e.target.value })} /></div>
            <div><label className="label">المدة (دقيقة)</label>
              <input className="input" type="number" value={form.duration_minutes}
                     onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })} /></div>
          </div>
          <div>
            <label className="label">الحضور</label>
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700">
              {emps.map((e) => (
                <label key={e.id} className="flex items-center gap-2 text-xs">
                  <input type="checkbox"
                         checked={attendees.includes(e.id)}
                         onChange={(ev) =>
                           setAttendees((a) =>
                             ev.target.checked ? [...a, e.id] : a.filter((x) => x !== e.id))} />
                  {e.name} — {e.title}
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setCreating(false)}>إلغاء</button>
            <button className="btn-primary" onClick={create} disabled={form.title.length < 3}>
              جدولة
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={!!minutesFor} onClose={() => setMinutesFor(null)}
             title={`محاضر — ${minutesFor?.title ?? ""}`}>
        <textarea className="input" rows={8} value={minutesText}
                  placeholder="القرارات، بنود العمل، المسؤولون…"
                  onChange={(e) => setMinutesText(e.target.value)} />
        <div className="mt-3 flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => setMinutesFor(null)}>إلغاء</button>
          <button className="btn-primary" onClick={saveMinutes}>حفظ المحاضر</button>
        </div>
      </Modal>
    </div>
  );
}
