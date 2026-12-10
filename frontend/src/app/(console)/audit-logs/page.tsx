"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { Badge, Card, EmptyState, ErrorNote, PageHeader, Spinner } from "@/components/ui";

type Entry = {
  id: number; actor_type: string; actor_name: string; action: string;
  entity_type: string; entity_id: string; detail: Record<string, unknown>;
  created_at: string; is_seed: boolean;
};

export default function AuditLogsPage() {
  const profile = useAuth((s) => s.profile);
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [action, setAction] = useState("");
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<Entry | null>(null);

  useEffect(() => {
    api.get<Entry[]>(`/api/audit?limit=300${action ? `&action=${action}` : ""}`)
      .then(setRows)
      .catch((e) => setErr(String(e.message)));
  }, [action]);

  const allowed = profile?.role === "owner" || profile?.role === "manager";
  if (!allowed) {
    return (
      <Card>
        <EmptyState title="Access denied"
                    hint="Audit logs require manager or owner role (RBAC)." />
      </Card>
    );
  }

  return (
    <div>
      <PageHeader
        title="Audit Logs"
        subtitle="Append-only record — immutable by design, even for the owner"
        actions={
          <input className="input w-56" placeholder="Filter by action…"
                 value={action} onChange={(e) => setAction(e.target.value)} />
        }
      />
      <ErrorNote msg={err} />
      <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        🔒 UPDATE/DELETE on audit records is blocked at the database level
        (SQLAlchemy events) and all mutating endpoints return 405.
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="tbl">
          <thead>
            <tr>
              <th>#</th><th>Time</th><th>Actor</th><th>Action</th>
              <th>Entity</th><th></th>
            </tr>
          </thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id}>
                <td className="text-xs tabular-nums text-slate-400">{r.id}</td>
                <td className="whitespace-nowrap text-xs text-slate-500">
                  {new Date(r.created_at + "Z").toLocaleString()}
                </td>
                <td>
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    {r.actor_name}
                  </div>
                  <Badge tone={r.actor_type === "agent" ? "purple" : r.actor_type === "user" ? "indigo" : "slate"}>
                    {r.actor_type}
                  </Badge>
                </td>
                <td className="font-mono text-xs text-brand-600 dark:text-brand-400">
                  {r.action}
                  {r.is_seed && (
                    <span className="ml-1.5 rounded bg-slate-200 px-1 text-[9px] text-slate-500 dark:bg-slate-700 dark:text-slate-400">
                      SEED
                    </span>
                  )}
                </td>
                <td className="text-xs text-slate-500">
                  {r.entity_type}{r.entity_id ? ` #${r.entity_id}` : ""}
                </td>
                <td>
                  <button className="text-xs font-medium text-brand-500 hover:underline"
                          onClick={() => setOpen(r)}>
                    detail →
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows?.length === 0 && <EmptyState title="No audit entries." />}
        {rows === null && <Spinner />}
      </Card>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
             onClick={() => setOpen(null)}>
          <div className="card w-full max-w-lg p-0" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-bold">Audit #{open.id}</h3>
              <button className="btn-ghost px-2 py-1" onClick={() => setOpen(null)}>✕</button>
            </div>
            <pre className="overflow-x-auto p-5 text-[11px] text-slate-600 dark:text-slate-300">
              {JSON.stringify(open, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
