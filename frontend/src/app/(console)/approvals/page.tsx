"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { Badge, Card, EmptyState, ErrorNote, PageHeader, Spinner, STATUS_TONE } from "@/components/ui";

type Approval = {
  id: number; entity_type: string; entity_id: number | null; title: string;
  description: string; payload: Record<string, unknown>; status: string;
  requested_by: string; decided_by: string | null; decision_note: string;
  created_at: string; decided_at: string | null;
};

export default function ApprovalsPage() {
  const profile = useAuth((s) => s.profile);
  const [rows, setRows] = useState<Approval[] | null>(null);
  const [filter, setFilter] = useState("pending");
  const [err, setErr] = useState("");
  const [notes, setNotes] = useState<Record<number, string>>({});

  const load = () =>
    api.get<Approval[]>(`/api/approvals${filter ? `?status=${filter}` : ""}`)
      .then(setRows).catch((e) => setErr(String(e.message)));

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [filter]);

  async function decide(id: number, decision: "approved" | "rejected") {
    setErr("");
    try {
      await api.post(`/api/approvals/${id}/decision`, {
        decision, note: notes[id] ?? "",
      });
      load();
    } catch (e) { setErr(e instanceof Error ? e.message : "failed"); }
  }

  const isOwner = profile?.role === "owner";

  return (
    <div>
      <PageHeader
        title="الموافقات"
        subtitle="العمليات الحساسة تنتظر هنا — المال، الرسائل الخارجية، السياسات، الحذف"
        actions={
          <select className="input w-40" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="pending">معلقة</option>
            <option value="approved">مقبولة</option>
            <option value="rejected">مرفوضة</option>
            <option value="">الكل</option>
          </select>
        }
      />
      <ErrorNote msg={err} />
      {!isOwner && (
        <div className="mb-4 rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-700 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-300">
          يمكنك مشاهدة طلبات الموافقة، لكن <b>المالك</b> وحده من يقررها (RBAC).
        </div>
      )}
      <div className="space-y-3">
        {rows === null && <Spinner />}
        {rows?.length === 0 && <EmptyState title="لا شيء بانتظار الموافقة." />}
        {rows?.map((a) => (
          <Card key={a.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Badge tone={STATUS_TONE[a.status] ?? "slate"}>{{ pending: "معلقة", approved: "مقبولة", rejected: "مرفوضة" }[a.status] ?? a.status}</Badge>
                  <Badge tone={a.entity_type === "financial" ? "red" : "purple"}>
                    {a.entity_type}
                  </Badge>
                  {a.entity_id != null && (
                    <span className="text-[10px] text-slate-400">سجل #{a.entity_id}</span>
                  )}
                </div>
                <div className="mt-1.5 text-sm font-bold text-slate-800 dark:text-slate-100">
                  {a.title}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{a.description}</p>
                {Object.keys(a.payload || {}).length > 0 && (
                  <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-50 p-2 text-[10px] text-slate-500 dark:bg-slate-800/60">
                    {JSON.stringify(a.payload, null, 2)}
                  </pre>
                )}
                <div className="mt-1.5 text-[10px] text-slate-400">
                  طلبها {a.requested_by} · {new Date(a.created_at + "Z").toLocaleString()}
                  {a.decided_by && ` · قرره ${a.decided_by}`}
                  {a.decision_note && ` — “${a.decision_note}”`}
                </div>
              </div>
              {a.status === "pending" && isOwner && (
                <div className="w-56 shrink-0 space-y-2">
                  <input className="input" placeholder="ملاحظة القرار…"
                         value={notes[a.id] ?? ""}
                         onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />
                  <div className="flex gap-2">
                    <button className="btn-primary flex-1" onClick={() => decide(a.id, "approved")}>
                      ✓ قبول
                    </button>
                    <button className="btn-danger flex-1" onClick={() => decide(a.id, "rejected")}>
                      ✕ رفض
                    </button>
                  </div>
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
