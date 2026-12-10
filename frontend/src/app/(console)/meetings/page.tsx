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
        title="Meetings"
        subtitle="Board, team and one-on-one sessions with agendas and minutes"
        actions={<button className="btn-primary" onClick={() => setCreating(true)}>+ Schedule</button>}
      />
      <ErrorNote msg={err} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows === null && <Spinner />}
        {rows?.map((m) => (
          <Card key={m.id}>
            <div className="flex items-start justify-between">
              <Badge tone={m.meeting_type === "board" ? "purple" : "blue"}>
                {m.meeting_type}
              </Badge>
              <Badge tone={STATUS_TONE[m.status] === undefined ? "slate" : STATUS_TONE[m.status]}>
                {m.status}
              </Badge>
            </div>
            <div className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-100">{m.title}</div>
            <div className="mt-0.5 text-xs text-slate-500">
              {m.scheduled_at
                ? `${new Date(m.scheduled_at + "Z").toLocaleString()} · ${m.duration_minutes}m`
                : "unscheduled"}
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
                ✓ minutes saved
              </div>
            ) : (
              <button className="mt-3 text-xs font-medium text-brand-500 hover:underline"
                      onClick={() => { setMinutesFor(m); setMinutesText(""); }}>
                Add minutes →
              </button>
            )}
          </Card>
        ))}
      </div>
      {rows?.length === 0 && <EmptyState title="No meetings scheduled." />}

      <Modal open={creating} onClose={() => setCreating(false)} title="Schedule meeting">
        <div className="space-y-3">
          <div><label className="label">Title</label>
            <input className="input" value={form.title}
                   onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div><label className="label">Agenda</label>
            <textarea className="input" rows={3} value={form.agenda}
                      onChange={(e) => setForm({ ...form, agenda: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">When</label>
              <input className="input" type="datetime-local" value={form.scheduled_at}
                     onChange={(e) => setForm({ ...form, scheduled_at: e.target.value })} /></div>
            <div><label className="label">Duration (min)</label>
              <input className="input" type="number" value={form.duration_minutes}
                     onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })} /></div>
          </div>
          <div>
            <label className="label">Attendees</label>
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
            <button className="btn-ghost" onClick={() => setCreating(false)}>Cancel</button>
            <button className="btn-primary" onClick={create} disabled={form.title.length < 3}>
              Schedule
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={!!minutesFor} onClose={() => setMinutesFor(null)}
             title={`Minutes — ${minutesFor?.title ?? ""}`}>
        <textarea className="input" rows={8} value={minutesText}
                  placeholder="Decisions, action items, owners…"
                  onChange={(e) => setMinutesText(e.target.value)} />
        <div className="mt-3 flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => setMinutesFor(null)}>Cancel</button>
          <button className="btn-primary" onClick={saveMinutes}>Save minutes</button>
        </div>
      </Modal>
    </div>
  );
}
