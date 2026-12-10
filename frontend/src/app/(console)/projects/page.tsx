"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { Badge, Card, EmptyState, ErrorNote, Modal, PageHeader, Progress, Spinner, STATUS_TONE } from "@/components/ui";

type Project = {
  id: number; code: string; name: string; description: string; status: string;
  progress: number; due_date: string | null; budget_tokens: number; tokens_used: number;
  task_count: number | null;
};
type ProjectDetail = Project & {
  tasks: Array<{ id: number; code: string; title: string; status: string; priority: string; progress: number; assignee_employee_id: number | null }>;
};

export default function ProjectsPage() {
  const profile = useAuth((s) => s.profile);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [sel, setSel] = useState<ProjectDetail | null>(null);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState("");
  const [form, setForm] = useState({ name: "", description: "", due_date: "" });

  const load = () => api.get<Project[]>("/api/projects").then(setProjects).catch((e) => setErr(String(e.message)));
  useEffect(() => { load(); }, []);

  if (!projects) return <Spinner />;

  async function create() {
    setErr("");
    try {
      await api.post("/api/projects", {
        name: form.name, description: form.description,
        due_date: form.due_date ? new Date(form.due_date).toISOString() : null,
      });
      setCreating(false);
      setForm({ name: "", description: "", due_date: "" });
      load();
    } catch (e) { setErr(e instanceof Error ? e.message : "failed"); }
  }

  return (
    <div>
      <PageHeader
        title="Projects"
        subtitle="Company initiatives with budgets, leads and task rollups"
        actions={
          (profile?.role === "owner" || profile?.role === "manager") && (
            <button className="btn-primary" onClick={() => setCreating(true)}>+ New project</button>
          )
        }
      />
      <ErrorNote msg={err} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {projects.map((p) => (
          <Card key={p.id} className="cursor-pointer transition hover:shadow-md"
                onClick={() => api.get<ProjectDetail>(`/api/projects/${p.id}`).then(setSel).catch(() => {})}>
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[10px] font-mono font-bold text-brand-500">{p.code}</div>
                <div className="text-sm font-bold text-slate-800 dark:text-slate-100">{p.name}</div>
              </div>
              <Badge tone={STATUS_TONE[p.status] ?? "slate"}>{p.status.replace("_", " ")}</Badge>
            </div>
            <p className="mt-1.5 line-clamp-2 text-xs text-slate-500">{p.description || "—"}</p>
            <div className="mt-3">
              <div className="mb-1 flex justify-between text-[10px] text-slate-400">
                <span>Progress</span><span>{p.progress}%</span>
              </div>
              <Progress value={p.progress} />
            </div>
            <div className="mt-3 flex justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800">
              <span>Due: {p.due_date ? new Date(p.due_date).toLocaleDateString() : "—"}</span>
              <span>{p.budget_tokens.toLocaleString()} tok budget</span>
            </div>
          </Card>
        ))}
      </div>
      {projects.length === 0 && <EmptyState title="No projects yet." />}

      <Modal open={creating} onClose={() => setCreating(false)} title="New project">
        <div className="space-y-3">
          <div><label className="label">Name</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label">Description</label>
            <textarea className="input" rows={3} value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div><label className="label">Due date</label>
            <input className="input" type="date" value={form.due_date}
                   onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></div>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setCreating(false)}>Cancel</button>
            <button className="btn-primary" onClick={create} disabled={form.name.length < 3}>Create</button>
          </div>
        </div>
      </Modal>

      {sel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setSel(null)}>
          <div className="card max-h-[85vh] w-full max-w-2xl overflow-y-auto p-0" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div>
                <div className="text-[10px] font-mono text-brand-500">{sel.code}</div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{sel.name}</h3>
              </div>
              <button className="btn-ghost px-2 py-1" onClick={() => setSel(null)}>✕</button>
            </div>
            <div className="p-5">
              <p className="text-sm text-slate-600 dark:text-slate-300">{sel.description || "—"}</p>
              <div className="mt-3"><Progress value={sel.progress} /></div>
              <div className="mt-4 text-xs font-bold uppercase tracking-wide text-slate-400">
                Tasks ({sel.tasks.length})
              </div>
              <div className="mt-2 space-y-1.5">
                {sel.tasks.map((t) => (
                  <div key={t.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800">
                    <span className="font-medium text-slate-700 dark:text-slate-200">{t.code} · {t.title}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400">{t.priority}</span>
                      <Badge tone={STATUS_TONE[t.status] ?? "slate"}>{t.status}</Badge>
                    </div>
                  </div>
                ))}
                {sel.tasks.length === 0 && <div className="text-xs text-slate-400">No tasks in this project.</div>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
