"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { Badge, EmptyState, ErrorNote, PageHeader, Spinner } from "@/components/ui";

type Msg = {
  id: number; role: string; content: string; author_employee_id: number | null;
  meta: Record<string, unknown>; created_at: string;
};
type Conv = {
  id: number; title: string; kind: string; status: string;
  updated_at: string; messages?: Msg[];
};

export default function ConversationsPage() {
  const profile = useAuth((s) => s.profile);
  const [convs, setConvs] = useState<Conv[] | null>(null);
  const [active, setActive] = useState<Conv | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [emps, setEmps] = useState<Array<{ id: number; name: string; title: string }>>([]);
  const [pickEmp, setPickEmp] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadList = () =>
    api.get<Conv[]>("/api/conversations").then(setConvs).catch((e) => setErr(e instanceof Error ? e.message : String(e)));

  useEffect(() => {
    loadList();
    api.get<typeof emps>("/api/employees").then(setEmps).catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [active?.messages?.length]);

  async function open(c: Conv) {
    try {
      const full = await api.get<Conv>(`/api/conversations/${c.id}`);
      setActive(full);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }

  async function create(kind: "owner_ceo" | "direct_employee") {
    setErr("");
    try {
      const c = await api.post<Conv>("/api/conversations", {
        kind,
        title: kind === "owner_ceo" ? "CEO — Instructions" : "Employee chat",
        employee_id: kind === "direct_employee" && pickEmp ? Number(pickEmp) : null,
      });
      await loadList();
      open(c);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }

  async function send() {
    if (!active || !input.trim() || busy) return;
    const text = input.trim();
    setInput("");
    setBusy(true);
    // optimistic user message
    setActive({
      ...active,
      messages: [
        ...(active.messages ?? []),
        { id: -Date.now(), role: "user", content: text,
          author_employee_id: null, meta: {}, created_at: new Date().toISOString() },
      ],
    });
    try {
      const r = await api.post<{ id: number; content: string; meta: Record<string, unknown> }>(
        `/api/conversations/${active.id}/messages`, { content: text });
      setActive((a) => a ? {
        ...a,
        messages: [
          ...(a.messages ?? []),
          { id: r.id, role: "assistant", content: r.content,
            author_employee_id: (r.meta?.agent_employee_id as number) ?? null,
            meta: r.meta, created_at: new Date().toISOString() },
        ],
      } : a);
      loadList();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "send failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="AI Conversations"
        subtitle="Talk to the CEO (work orders become real tasks) or any employee agent"
        actions={
          <div className="flex gap-2">
            <button className="btn-primary" onClick={() => create("owner_ceo")}>
              + CEO chat
            </button>
            <select className="input w-44" value={pickEmp}
                    onChange={(e) => setPickEmp(e.target.value)}>
              <option value="">Pick employee…</option>
              {emps.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
            <button className="btn-ghost" disabled={!pickEmp}
                    onClick={() => create("direct_employee")}>
              + Employee chat
            </button>
          </div>
        }
      />
      <ErrorNote msg={err} />

      <div className="grid gap-4 lg:grid-cols-[300px,1fr]">
        <div className="card max-h-[70vh] overflow-y-auto p-2">
          {convs === null && <Spinner />}
          {convs?.length === 0 && (
            <EmptyState title="No conversations yet." hint="Start a CEO chat to give instructions." />
          )}
          {convs?.map((c) => (
            <button key={c.id}
                    onClick={() => open(c)}
                    className={`mb-1 w-full rounded-lg px-3 py-2.5 text-left text-xs transition ${
                      active?.id === c.id
                        ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}>
              <div className="truncate font-semibold">{c.title}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                <Badge tone={c.kind === "owner_ceo" ? "indigo" : "blue"}>
                  {c.kind === "owner_ceo" ? "CEO" : "employee"}
                </Badge>
                {new Date(c.updated_at + "Z").toLocaleDateString()}
              </div>
            </button>
          ))}
        </div>

        <div className="card flex h-[70vh] flex-col p-0">
          {!active ? (
            <EmptyState
              title="Select or start a conversation"
              hint='Tip: ask the CEO — "Create a market research plan for Riyadh expansion"'
            />
          ) : (
            <>
              <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {active.title}
                </div>
                <div className="text-[10px] uppercase tracking-wide text-slate-400">
                  {active.kind === "owner_ceo"
                    ? "CEO agent — decomposes instructions into verified tasks"
                    : "Direct employee agent"}
                </div>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                {(active.messages ?? []).map((m) => (
                  <div key={m.id}
                       className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[80%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      m.role === "user"
                        ? "bg-brand-600 text-white"
                        : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    }`}>
                      {m.role !== "user" && (
                        <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-brand-500">
                          {m.author_employee_id
                            ? `Agent #${m.author_employee_id}`
                            : "CEO"}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{m.content}</div>
                      {m.meta?.orchestration ? (
                        <div className="mt-2 rounded-lg bg-black/10 px-2 py-1.5 font-mono text-[10px] text-slate-300 dark:bg-black/30">
                          {(m.meta.orchestration as Record<string, unknown>).subtasks_created
                            ? `⚙ ${(m.meta.orchestration as Record<string, unknown>).subtasks_created} subtasks created · engine ${
                                (m.meta.orchestration as Record<string, unknown>).engine ?? "?"
                              }`
                            : "⚙ orchestration meta"}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
                {busy && (
                  <div className="text-xs text-slate-400">Agent is thinking…</div>
                )}
                <div ref={bottomRef} />
              </div>
              <div className="border-t border-slate-200 p-3 dark:border-slate-800">
                <div className="flex gap-2">
                  <input className="input"
                         placeholder='Message the agent — e.g. "Create a market research plan…"'
                         value={input}
                         onChange={(e) => setInput(e.target.value)}
                         onKeyDown={(e) => e.key === "Enter" && send()} />
                  <button className="btn-primary" onClick={send} disabled={busy || !input.trim()}>
                    {busy ? "…" : "Send"}
                  </button>
                </div>
                <div className="mt-1.5 text-[10px] text-slate-400">
                  Signed in as {profile?.display_name} ({profile?.role}) · work orders trigger the
                  full CEO orchestration pipeline with verified execution logs.
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
