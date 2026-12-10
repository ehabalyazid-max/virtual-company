"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Badge, Card, EmptyState, ErrorNote, PageHeader, Spinner } from "@/components/ui";

type Report = {
  id: number; title: string; kind: string; summary: string;
  content: Record<string, unknown>; generated_by: string; created_at: string;
};

export default function ReportsPage() {
  const [rows, setRows] = useState<Report[] | null>(null);
  const [err, setErr] = useState("");
  const [kind, setKind] = useState("tasks");
  const [title, setTitle] = useState("");
  const [open, setOpen] = useState<Report | null>(null);

  const load = () =>
    api.get<Report[]>("/api/reports").then(setRows).catch((e) => setErr(String(e.message)));
  useEffect(() => { load(); }, []);

  async function generate() {
    setErr("");
    try {
      await api.post("/api/reports", { kind, title });
      setTitle("");
      load();
    } catch (e) { setErr(e instanceof Error ? e.message : "failed"); }
  }

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="Aggregated from real system data — no fabricated numbers"
        actions={
          <div className="flex gap-2">
            <select className="input w-36" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="tasks">Tasks report</option>
              <option value="department">Department report</option>
              <option value="project">Project report</option>
            </select>
            <input className="input w-44" placeholder="Report title (optional)"
                   value={title} onChange={(e) => setTitle(e.target.value)} />
            <button className="btn-primary" onClick={generate}>⚡ Generate</button>
          </div>
        }
      />
      <ErrorNote msg={err} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows === null && <Spinner />}
        {rows?.map((r) => (
          <Card key={r.id} className="cursor-pointer transition hover:shadow-md"
                onClick={() => setOpen(r)}>
            <div className="flex items-start justify-between">
              <Badge tone="indigo">{r.kind}</Badge>
              <span className="text-[10px] text-slate-400">
                {new Date(r.created_at + "Z").toLocaleString()}
              </span>
            </div>
            <div className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-100">
              {r.title}
            </div>
            <p className="mt-1 line-clamp-3 whitespace-pre-line text-xs text-slate-500">
              {r.summary}
            </p>
            <div className="mt-2 text-[10px] text-slate-400">by {r.generated_by}</div>
          </Card>
        ))}
      </div>
      {rows?.length === 0 && <EmptyState title="No reports yet." />}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
             onClick={() => setOpen(null)}>
          <div className="card max-h-[85vh] w-full max-w-2xl overflow-y-auto p-0"
               onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{open.title}</h3>
              <button className="btn-ghost px-2 py-1" onClick={() => setOpen(null)}>✕</button>
            </div>
            <div className="p-5">
              <div className="whitespace-pre-line text-sm text-slate-600 dark:text-slate-300">
                {open.summary}
              </div>
              <pre className="mt-4 overflow-x-auto rounded-xl bg-slate-50 p-4 text-[11px] leading-relaxed text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                {JSON.stringify(open.content, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
