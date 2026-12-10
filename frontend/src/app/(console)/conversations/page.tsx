"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
type BrowserStatus = {
  available: boolean; open: boolean; url: string; title: string;
  last_action: string; shots: number; error: string;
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

  // ── live browser (screen-live) ──
  const [showBrowser, setShowBrowser] = useState(false);
  const [bstat, setBstat] = useState<BrowserStatus | null>(null);
  const [shot, setShot] = useState<string | null>(null);
  const shotUrl = useRef<string | null>(null);

  const refreshShot = useCallback(async () => {
    const token = useAuth.getState().token;
    if (!token) return;
    try {
      const r = await fetch(`${""}/api/browser/screenshot`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) return;
      const blob = await r.blob();
      if (shotUrl.current) URL.revokeObjectURL(shotUrl.current);
      shotUrl.current = URL.createObjectURL(blob);
      setShot(shotUrl.current);
    } catch { /* offline — keep last frame */ }
  }, []);

  const refreshBrowser = useCallback(async () => {
    try {
      const s = await api.get<BrowserStatus>("/api/browser/status");
      setBstat(s);
      if (s.shots > 0) refreshShot();
    } catch { /* browser api not ready */ }
  }, [refreshShot]);

  // poll browser status while the panel is open
  useEffect(() => {
    if (!showBrowser) return;
    refreshBrowser();
    // first open → make sure Chromium is installed (sync endpoint; serverless
    // background installs get frozen after the response otherwise)
    api.post("/api/browser/install").catch(() => {});
    const t = setInterval(refreshBrowser, 3000);
    return () => clearInterval(t);
  }, [showBrowser, refreshBrowser]);

  const loadList = () =>
    api.get<Conv[]>("/api/conversations").then(setConvs)
       .catch((e) => setErr(e instanceof Error ? e.message : String(e)));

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
      // opening a chat reveals the live screen if the browser already ran
      refreshBrowser();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }

  async function create(kind: "owner_ceo" | "direct_employee") {
    setErr("");
    try {
      const c = await api.post<Conv>("/api/conversations", {
        kind,
        title: kind === "owner_ceo" ? "محادثة مع الرئيس التنفيذي" : "محادثة موظف",
        employee_id: kind === "direct_employee" && pickEmp ? Number(pickEmp) : null,
      });
      await loadList();
      open(c);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }

  async function removeConv(c: Conv) {
    if (!window.confirm(`حذف المحادثة «${c.title}» نهائيًا؟`)) return;
    try {
      await api.delete(`/api/conversations/${c.id}`);
      if (active?.id === c.id) setActive(null);
      loadList();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }

  async function exportConv(c: Conv) {
    try {
      const data = await api.get<Record<string, unknown>>(
        `/api/conversations/${c.id}/export`);
      const blob = new Blob([JSON.stringify(data, null, 2)],
                            { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `chat-${c.id}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }

  async function send() {
    if (!active || !input.trim() || busy) return;
    const text = input.trim();
    setInput("");
    setBusy(true);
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
      // if the agent opened a link, wake the live screen automatically
      refreshBrowser();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "فشل الإرسال");
    } finally {
      setBusy(false);
    }
  }

  const gridCols = showBrowser
    ? "grid gap-4 lg:grid-cols-[260px,minmax(0,1fr)] xl:grid-cols-[260px,minmax(0,1fr),340px]"
    : "grid gap-4 lg:grid-cols-[300px,minmax(0,1fr)]";

  return (
    <div>
      <PageHeader
        title="محادثات الذكاء الاصطناعي"
        subtitle="كلّم الرئيس التنفيذي (يحوّل تعليماتك إلى مهام حقيقية) أو أي موظف — مع شاشة متصفح مباشرة"
        actions={
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" onClick={() => create("owner_ceo")}>
              + محادثة الرئيس
            </button>
            <select className="input w-40" value={pickEmp}
                    onChange={(e) => setPickEmp(e.target.value)}>
              <option value="">اختر موظفًا…</option>
              {emps.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
            <button className="btn-ghost" disabled={!pickEmp}
                    onClick={() => create("direct_employee")}>
              + محادثة موظف
            </button>
            <button className={`btn-ghost ${showBrowser ? "border-brand-400 text-brand-600" : ""}`}
                    onClick={() => setShowBrowser((v) => !v)}
                    title="عرض شاشة متصفح الوكيل مباشرة">
              🖥 شاشة مباشرة
            </button>
          </div>
        }
      />
      <ErrorNote msg={err} />

      <div className={gridCols}>
        {/* conversations list */}
        <div className="card max-h-[70vh] overflow-y-auto p-2">
          {convs === null && <Spinner />}
          {convs?.length === 0 && (
            <EmptyState title="لا محادثات بعد." hint="ابدأ محادثة مع الرئيس التنفيذي." />
          )}
          {convs?.map((c) => (
            <div key={c.id}
                 className={`group mb-1 flex items-stretch rounded-lg transition ${
                   active?.id === c.id
                     ? "bg-brand-50 dark:bg-brand-500/15"
                     : "hover:bg-slate-50 dark:hover:bg-slate-800"
                 }`}>
              <button onClick={() => open(c)}
                      className="min-w-0 flex-1 px-3 py-2.5 text-right text-xs">
                <div className="truncate font-semibold text-slate-700 dark:text-slate-200">
                  {c.title}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                  <Badge tone={c.kind === "owner_ceo" ? "indigo" : "blue"}>
                    {c.kind === "owner_ceo" ? "الرئيس" : "موظف"}
                  </Badge>
                  {new Date(c.updated_at + "Z").toLocaleDateString("ar-SA")}
                </div>
              </button>
              <div className="flex flex-col justify-center gap-1 px-1.5">
                <button onClick={() => exportConv(c)} title="تصدير المحادثة"
                        className="rounded p-1 text-[12px] text-slate-400 hover:bg-white hover:text-brand-600 dark:hover:bg-slate-700">
                  ⬇
                </button>
                <button onClick={() => removeConv(c)} title="حذف المحادثة"
                        className="rounded p-1 text-[12px] text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40">
                  🗑
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* chat */}
        <div className="card flex h-[70vh] flex-col p-0">
          {!active ? (
            <EmptyState
              title="اختر محادثة أو ابدأ واحدة جديدة"
              hint='جرّب: «افتح الرابط https://… واستخرج تقريرًا» — سترى شاشته مباشرة بزر 🖥'
            />
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <div>
                  <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    {active.title}
                  </div>
                  <div className="text-[10px] tracking-wide text-slate-400">
                    {active.kind === "owner_ceo"
                      ? "وكيل الرئيس التنفيذي — يفكك التعليمات إلى مهام مُتحققًا منها"
                      : "وكيل موظف مباشر"}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button onClick={() => exportConv(active)} title="تصدير"
                          className="btn-ghost px-2 py-1 text-xs">⬇ تصدير</button>
                  <button onClick={() => removeConv(active)} title="حذف"
                          className="btn-ghost px-2 py-1 text-xs text-rose-500">🗑 حذف</button>
                </div>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                {(active.messages ?? []).map((m) => (
                  <div key={m.id}
                       className={`flex ${m.role === "user" ? "justify-start" : "justify-end"}`}>
                    <div className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      m.role === "user"
                        ? "bg-brand-600 text-white"
                        : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    }`}>
                      {m.role !== "user" && (
                        <div className="mb-1 text-[10px] font-bold tracking-wide text-brand-500">
                          {m.author_employee_id
                            ? `وكيل موظف #${m.author_employee_id}`
                            : "الرئيس التنفيذي"}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{m.content}</div>
                      {m.meta?.orchestration ? (
                        <div className="mt-2 rounded-lg bg-black/10 px-2 py-1.5 font-mono text-[10px] text-slate-300 dark:bg-black/30">
                          ⚙ {(m.meta.orchestration as Record<string, unknown>).subtasks_created
                            ? `${(m.meta.orchestration as Record<string, unknown>).subtasks_created} مهمة فرعية · محرك ${
                                (m.meta.orchestration as Record<string, unknown>).engine ?? "?"
                              }`
                            : "بيانات التنفيذ"}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
                {busy && (
                  <div className="text-xs text-slate-400">الوكيل يفكر… يفتح الروابط وينفّذ…</div>
                )}
                <div ref={bottomRef} />
              </div>
              <div className="border-t border-slate-200 p-3 dark:border-slate-800">
                <div className="flex gap-2">
                  <input className="input"
                         placeholder='اكتب رسالة — مثال: «افتح الرابط https://… واعمل داخله»'
                         value={input}
                         onChange={(e) => setInput(e.target.value)}
                         onKeyDown={(e) => e.key === "Enter" && send()} />
                  <button className="btn-primary" onClick={send} disabled={busy || !input.trim()}>
                    {busy ? "…" : "إرسال"}
                  </button>
                </div>
                <div className="mt-1.5 text-[10px] text-slate-400">
                  مسجّل الدخول: {profile?.display_name} — الأوامر الحساسة تذهب لموافقة المالك.
                </div>
              </div>
            </>
          )}
        </div>

        {/* live browser screen */}
        {showBrowser && (
          <div className="card flex h-[70vh] flex-col overflow-hidden p-0">
            <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                🖥 شاشة المتصفح المباشر
              </div>
              <button className="btn-ghost px-2 py-1 text-[10px]" onClick={refreshBrowser}>
                تحديث
              </button>
            </div>
            <div className="border-b border-slate-100 bg-slate-50 px-3 py-2 text-[10px] text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
              {bstat?.open ? (
                <>
                  <div className="truncate font-mono" dir="ltr">{bstat.url}</div>
                  <div className="mt-0.5 truncate text-slate-400">{bstat.title}</div>
                </>
              ) : bstat?.available ? (
                <span>المتصفح جاهز — اطلب من الوكيل فتح رابط لبدء العرض المباشر.</span>
              ) : bstat ? (
                <span className="text-rose-500">{bstat.error || "المتصفح غير متاح"}</span>
              ) : (
                <span>جارٍ الاتصال…</span>
              )}
            </div>
            <div className="relative flex-1 overflow-hidden bg-slate-950">
              {shot ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shot} alt="لقطة حية من متصفح الوكيل"
                     className="h-full w-full object-contain object-top" />
              ) : (
                <div className="flex h-full items-center justify-center px-6 text-center text-[11px] text-slate-500">
                  لا لقطة بعد — افتح رابطًا من المحادثة لترى ما يعمل عليه الوكيل لحظة بلحظة.
                </div>
              )}
              {busy && (
                <div className="absolute bottom-2 left-2 rounded bg-black/70 px-2 py-1 text-[10px] text-emerald-400">
                  ● الوكيل يعمل على الصفحة…
                </div>
              )}
            </div>
            <div className="border-t border-slate-200 px-3 py-2 text-[10px] text-slate-400 dark:border-slate-800">
              إجراء أخير: {bstat?.last_action || "—"} · إطارات: {bstat?.shots ?? 0}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
