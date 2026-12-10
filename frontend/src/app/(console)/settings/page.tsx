"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { Badge, Card, ErrorNote, PageHeader, Spinner } from "@/components/ui";

type SettingsResp = {
  settings: Record<string, Record<string, unknown>>;
  ai: {
    active_provider: string; active_model: string;
    available_providers: string[];
    providers: Array<{ provider: string; base_url: string; model: string; is_active: boolean }>;
    keys_configured: Record<string, boolean>;
  };
  security: {
    tools_mode: string; environment: string; queue_backend: string;
    max_a2a_hops: number; max_task_retries: number;
  };
};

const PWD_KEY = "vc-settings-pwd";

const PROVIDER_DESC: Record<string, string> = {
  mock: "محرك محلي بدون إنترنت — للاختبارات والتجربة",
  ollama: "نماذج محلية عبر Ollama (مثل llama3.1)",
  openai: "OpenAI API — المفتاح في بيئات الخادم فقط",
  anthropic: "Anthropic Claude API — المفتاح في بيئات الخادم فقط",
  arena: "بوابة Arena — عشرات النماذج (claude-sonnet-5 وغيره) — المفتاح في الخادم فقط",
};

export default function SettingsPage() {
  const profile = useAuth((s) => s.profile);
  const [pwd, setPwd] = useState<string>(() =>
    typeof window !== "undefined" ? localStorage.getItem(PWD_KEY) ?? "" : "");
  const [pwdInput, setPwdInput] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [checking, setChecking] = useState(false);
  const [data, setData] = useState<SettingsResp | null>(null);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [model, setModel] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const H = useCallback(
    () => ({ "X-Settings-Password": localStorage.getItem(PWD_KEY) ?? "" }),
    [],
  );

  const load = useCallback((header: string) =>
    api.get<SettingsResp>("/api/settings", { headers: { "X-Settings-Password": header } })
      .then((d) => { setData(d); setModel(d.ai.active_model); setUnlocked(true); })
      .catch((e) => { setUnlocked(false); setErr(String(e.message)); }), []);

  useEffect(() => {
    const stored = localStorage.getItem(PWD_KEY) ?? "";
    if (stored) load(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    setChecking(true); setErr("");
    try {
      await api.get<SettingsResp>("/api/settings", {
        headers: { "X-Settings-Password": pwdInput },
      });
      localStorage.setItem(PWD_KEY, pwdInput);
      setPwd(pwdInput);
      load(pwdInput);
    } catch {
      setErr("كلمة مرور الإعدادات غير صحيحة");
    } finally {
      setChecking(false);
    }
  }

  async function switchProvider(provider: string) {
    setErr(""); setOk("");
    try {
      await api.put("/api/settings/ai-provider", { provider, model }, {
        headers: H(),
      });
      setOk(`تم التبديل إلى ${provider} — فوري بدون إعادة تشغيل.`);
      load(pwd);
    } catch (e) { setErr(e instanceof Error ? e.message : "فشل"); }
  }

  async function exportCompany() {
    setErr(""); setOk("");
    try {
      const exp = await api.get<Record<string, unknown>>("/api/admin/export", {
        headers: H(),
      });
      const blob = new Blob([JSON.stringify(exp, null, 2)],
                            { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `virtual-company-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setOk("تم تصدير كل بيانات الشركة بنجاح (ملف JSON).");
    } catch (e) { setErr(String((e as Error).message)); }
  }

  async function importCompany(f: File) {
    setErr(""); setOk("");
    try {
      const text = await f.text();
      const parsed = JSON.parse(text);
      const body = parsed.data ?? parsed;
      const res = await api.post<{ tables_restored: Record<string, number> }>(
        "/api/admin/import", { data: body }, { headers: H() });
      setOk(`تم الاستيراد: ${Object.entries(res.tables_restored)
        .map(([k, v]) => `${k}=${v}`).join("، ")}`);
    } catch (e) { setErr(`استيراد فشل: ${String((e as Error).message)}`); }
  }

  if (!unlocked) {
    return (
      <div>
        <PageHeader title="الإعدادات"
                     subtitle="منطقة محمية — أدخل كلمة مرور الإعدادات للمتابعة" />
        <ErrorNote msg={err} />
        <Card>
          <form onSubmit={unlock} className="flex max-w-md flex-col gap-3">
            <label className="label">كلمة مرور الإعدادات</label>
            <input className="input" type="password" dir="ltr"
                   value={pwdInput} onChange={(e) => setPwdInput(e.target.value)} />
            <button className="btn-primary" disabled={checking}>
              {checking ? "جارٍ التحقق…" : "فتح الإعدادات"}
            </button>
          </form>
        </Card>
      </div>
    );
  }

  if (!data) return <Spinner />;
  const isOwner = profile?.role === "owner";

  return (
    <div>
      <PageHeader title="الإعدادات"
                   subtitle="مزوّد الذكاء الاصطناعي · الأمان · تصدير واستيراد بيانات الشركة" />
      <ErrorNote msg={err} />
      {ok && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          ✓ {ok}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="mb-1 text-sm font-bold text-slate-800 dark:text-slate-100">
            مزوّد الذكاء الاصطناعي
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            الطبقة قابلة للتبديل الساخن — لا تعتمد الشركة على مزوّد واحد.
            مفاتيح API في خادم الخلفية فقط، لا تظهر للمتصفح أبدًا.
          </p>
          <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2.5 text-xs dark:bg-slate-800/60">
            <div className="font-semibold text-slate-700 dark:text-slate-200">
              النشط الآن: <span className="text-brand-500">{data.ai.active_provider}</span>
              {data.ai.active_model && ` · ${data.ai.active_model}`}
            </div>
            <div className="mt-1 flex flex-wrap gap-3 text-[10px] text-slate-400">
              {Object.entries(data.ai.keys_configured).map(([k, v]) => (
                <span key={k}>{k}: {v ? "✓ مُعد" : "✗ غير مضبوط"}</span>
              ))}
            </div>
          </div>
          <div className="mb-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] leading-relaxed text-sky-800 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-300">
            <b>هل يوجد مزوّدون غير arena·claude-sonnet-5؟</b> نعم: mock / ollama /
            openai / anthropic / arena (عشرات النماذج مثل claude-sonnet-5).
            <br />
            <b>تبديل تلقائي؟</b> لا — التبديل يدوي من المالك هنا، وبدون تبديل
            تلقائي عند الفشل، لكن <b>الروابط وأدوات المتصفح تعمل مع أي مزوّد</b>.
          </div>
          <input className="input mb-3" placeholder="اسم النموذج (مثال: claude-sonnet-5)"
                 value={model} onChange={(e) => setModel(e.target.value)}
                 disabled={!isOwner} dir="ltr" />
          <div className="space-y-2">
            {data.ai.available_providers.map((p) => {
              const isActive = p === data.ai.active_provider;
              return (
                <div key={p}
                     className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-xs ${
                       isActive
                         ? "border-brand-400 bg-brand-50 dark:border-brand-600 dark:bg-brand-500/10"
                         : "border-slate-200 dark:border-slate-700"
                     }`}>
                  <div>
                    <div className="font-bold text-slate-700 dark:text-slate-200">
                      {p} {isActive && <Badge tone="green">نشط</Badge>}
                    </div>
                    <div className="text-[10px] text-slate-400">{PROVIDER_DESC[p]}</div>
                  </div>
                  <button className="btn-ghost px-2.5 py-1 text-[11px]"
                          disabled={!isOwner || isActive}
                          onClick={() => switchProvider(p)}>
                    تبديل
                  </button>
                </div>
              );
            })}
          </div>
          {!isOwner && (
            <div className="mt-2 text-[10px] text-slate-400">تحكم المالك فقط (RBAC).</div>
          )}
        </Card>

        <div className="space-y-5">
          <Card>
            <h2 className="mb-3 text-sm font-bold text-slate-800 dark:text-slate-100">
              وضع الأمان
            </h2>
            <div className="space-y-2 text-xs">
              <Row label="البيئة" value={data.security.environment} />
              <Row label="وضع الأدوات الخارجية"
                   value={
                     <Badge tone={data.security.tools_mode === "read_only" ? "green" : "amber"}>
                       {data.security.tools_mode}
                     </Badge>
                   }
                   hint="read_only: العمليات الحساسة تنشئ موافقة بدل التنفيذ" />
              <Row label="الطابور" value={data.security.queue_backend}
                   hint="inproc للتطوير · celery للإنتاج (docker)" />
              <Row label="حد تكرار الاتصال بين الوكلاء (A2A)"
                   value={data.security.max_a2a_hops} hint="منع اللانهاية" />
              <Row label="حد إعادة محاولة المهمة" value={data.security.max_task_retries} />
            </div>
          </Card>

          <Card>
            <h2 className="mb-1 text-sm font-bold text-slate-800 dark:text-slate-100">
              تصدير / استيراد بيانات الشركة
            </h2>
            <p className="mb-3 text-xs text-slate-500">
              نسخة كاملة (أقسام، موظفون، مهام، محادثات، موافقات، تقارير، سياسات،
              سجل تدقيق…) — تحفظ كل شيء وتستعيده عند الحاجة.
            </p>
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary px-3 py-2 text-xs" onClick={exportCompany}
                      disabled={!isOwner}>
                ⬇ تصدير كل شيء (JSON)
              </button>
              <button className="btn-ghost px-3 py-2 text-xs" disabled={!isOwner}
                      onClick={() => fileRef.current?.click()}>
                ⬆ استيراد ملف
              </button>
              <input ref={fileRef} type="file" accept="application/json" className="hidden"
                     onChange={(e) => {
                       const f = e.target.files?.[0];
                       if (f) importCompany(f);
                       e.target.value = "";
                     }} />
            </div>
            <p className="mt-2 text-[10px] text-slate-400">
              الاستيراد يستبدل بيانات الشركة الحالية بملف النسخة (المالك فقط).
            </p>
          </Card>

          <Card>
            <h2 className="mb-3 text-sm font-bold text-slate-800 dark:text-slate-100">
              إعدادات الشركة والسياسات (ذاكرة)
            </h2>
            <div className="space-y-1.5">
              {(data.settings ? Object.keys(data.settings) : []).map((k) => (
                <div key={k} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60">
                  <span className="font-mono text-slate-600 dark:text-slate-300">{k}</span>
                  <span className="text-slate-400">
                    {JSON.stringify(data.settings[k]).slice(0, 60)}
                  </span>
                </div>
              ))}
              {Object.keys(data.settings ?? {}).length === 0 && (
                <div className="text-xs text-slate-400">لا إعدادات بعد.</div>
              )}
            </div>
            <p className="mt-2 text-[10px] text-slate-400">
              تعديل السياسات: عبر المالك في API الإعدادات أو محادثات الذكاء الاصطناعي.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="flex items-start justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
      <div>
        <div className="font-medium text-slate-600 dark:text-slate-300">{label}</div>
        {hint && <div className="text-[10px] text-slate-400">{hint}</div>}
      </div>
      <div className="font-semibold text-slate-800 dark:text-slate-100">{value}</div>
    </div>
  );
}
