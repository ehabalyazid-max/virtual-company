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

export default function EmployeesPage() {
  const profile = useAuth((s) => s.profile);
  const [emps, setEmps] = useState<Emp[] | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<EmpDetail | null>(null);
  const [err, setErr] = useState("");

  const load = () =>
    api.get<Emp[]>("/api/employees").then(setEmps).catch((e) => setErr(String(e.message)));
  useEffect(() => { load(); }, []);

  if (!emps) return err ? <div className="text-sm text-rose-500">{err}</div> : <Spinner />;

  const filtered = emps.filter(
    (e) =>
      !q ||
      e.name.toLowerCase().includes(q.toLowerCase()) ||
      e.title.toLowerCase().includes(q.toLowerCase()) ||
      e.employee_code.toLowerCase().includes(q.toLowerCase()),
  );

  async function setStatus(id: number, status: string) {
    try {
      await api.patch(`/api/employees/${id}/status`, { status });
      await load();
      setSel((s) => (s ? { ...s, status } : s));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "failed");
    }
  }

  return (
    <div>
      <PageHeader
        title="Employees"
        subtitle="15 AI agent employees — full agent configuration per employee"
        actions={
          <input
            className="input w-56"
            placeholder="Search name / title / code…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        }
      />
      <ErrorNote msg={err} />
      <Card className="overflow-x-auto p-0">
        <table className="tbl">
          <thead>
            <tr>
              <th>Code</th><th>Name</th><th>Title</th><th>Department</th>
              <th>Manager</th><th>Status</th><th>Skills</th><th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((e) => (
              <tr key={e.id}>
                <td className="font-mono text-xs text-slate-500">{e.employee_code}</td>
                <td className="font-medium text-slate-800 dark:text-slate-100">{e.name}</td>
                <td className="text-slate-600 dark:text-slate-300">{e.title}</td>
                <td className="text-slate-500">{e.department}</td>
                <td className="text-slate-500">{e.manager?.name ?? "—"}</td>
                <td><Badge tone={STATUS_TONE[e.status] ?? "slate"}>{e.status.replace("_", " ")}</Badge></td>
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
                    View →
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <EmptyState title="No employees match." />}
      </Card>

      {sel && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setSel(null)}>
          <div
            className="h-full w-full max-w-md overflow-y-auto border-l border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-mono text-brand-500">{sel.employee_code}</div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">{sel.name}</h2>
                <div className="text-sm text-slate-500">{sel.title} · {sel.department}</div>
              </div>
              <button className="btn-ghost px-2 py-1" onClick={() => setSel(null)}>✕</button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Badge tone={STATUS_TONE[sel.status] ?? "slate"}>{sel.status.replace("_", " ")}</Badge>
              <Badge tone="slate">Floor {sel.desk_position?.floor ?? "—"}</Badge>
              {sel.has_login && <Badge tone="indigo">has login</Badge>}
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {sel.job_description}
            </p>

            {profile?.role === "owner" && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-amber-600">
                  Owner controls
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {["available", "busy", "offline", "needs_intervention"].map((s) => (
                    <button key={s} className="btn-ghost px-2 py-1 text-[11px]"
                            onClick={() => setStatus(sel.id, s)} disabled={sel.status === s}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Section title="Manager">
              {sel.manager ? `${sel.manager.name} — ${sel.manager.title}` : "— (top level)"}
            </Section>
            <Section title="Skills">
              <div className="flex flex-wrap gap-1.5">
                {sel.skills.map((s) => <Badge key={s} tone="blue">{s}</Badge>)}
              </div>
            </Section>
            <Section title="Performance">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <Metric label="Completed" value={sel.performance_metrics.tasks_completed} />
                <Metric label="Failed" value={sel.performance_metrics.tasks_failed} />
                <Metric label="Success rate" value={`${sel.performance_metrics.success_rate}%`} />
                <Metric label="Tokens used" value={sel.performance_metrics.tokens_used} />
              </div>
            </Section>
            <Section title={`Allowed tools (${sel.allowed_tools.length})`}>
              <div className="flex flex-wrap gap-1">
                {sel.allowed_tools.map((t) => (
                  <span key={t} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">{t}</span>
                ))}
              </div>
            </Section>
            <Section title={`Permissions (${sel.permissions.length})`}>
              <div className="flex flex-wrap gap-1">
                {sel.permissions.map((p) => (
                  <span key={p} className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300">{p}</span>
                ))}
              </div>
            </Section>
            {sel.direct_reports.length > 0 && (
              <Section title="Direct reports">
                <div className="space-y-1 text-xs">
                  {sel.direct_reports.map((r) => (
                    <div key={r.id} className="flex justify-between">
                      <span>{r.name} — {r.title}</span>
                      <Badge tone={STATUS_TONE[r.status] ?? "slate"}>{r.status}</Badge>
                    </div>
                  ))}
                </div>
              </Section>
            )}
            {sel.recent_tasks.length > 0 && (
              <Section title="Recent tasks">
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
          </div>
        </div>
      )}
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
