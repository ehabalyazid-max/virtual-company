"use client";

import { useEffect, useState } from "react";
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

const PROVIDER_DESC: Record<string, string> = {
  mock: "Deterministic offline engine — tests & demo without any API",
  ollama: "Local models via Ollama (e.g. llama3.1)",
  openai: "OpenAI API (key read from backend env only)",
  anthropic: "Anthropic Claude API (key read from backend env only)",
};

export default function SettingsPage() {
  const profile = useAuth((s) => s.profile);
  const [data, setData] = useState<SettingsResp | null>(null);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [model, setModel] = useState("");

  const load = () =>
    api.get<SettingsResp>("/api/settings").then((d) => {
      setData(d);
      setModel(d.ai.active_model);
    }).catch((e) => setErr(String(e.message)));

  useEffect(() => { load(); }, []);

  async function switchProvider(provider: string) {
    setErr(""); setOk("");
    try {
      await api.put("/api/settings/ai-provider", { provider, model });
      setOk(`Provider switched to ${provider} — effective immediately, no rebuild required.`);
      load();
    } catch (e) { setErr(e instanceof Error ? e.message : "failed"); }
  }

  if (!data) return <Spinner />;
  const isOwner = profile?.role === "owner";

  return (
    <div>
      <PageHeader title="Settings"
                   subtitle="AI provider, security posture and system configuration" />
      <ErrorNote msg={err} />
      {ok && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          ✓ {ok}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="mb-1 text-sm font-bold text-slate-800 dark:text-slate-100">
            AI Provider
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            Hot-swappable provider layer — the system never depends on a single AI vendor.
            API keys live only in backend environment variables.
          </p>
          <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2.5 text-xs dark:bg-slate-800/60">
            <div className="font-semibold text-slate-700 dark:text-slate-200">
              Active: <span className="text-brand-500">{data.ai.active_provider}</span>
              {data.ai.active_model && ` · ${data.ai.active_model}`}
            </div>
            <div className="mt-1 flex gap-3 text-[10px] text-slate-400">
              {Object.entries(data.ai.keys_configured).map(([k, v]) => (
                <span key={k}>{k} key: {v ? "✓ configured" : "✗ not set"}</span>
              ))}
            </div>
          </div>
          <input className="input mb-3" placeholder="Model name (e.g. llama3.1, gpt-4o…)"
                 value={model} onChange={(e) => setModel(e.target.value)}
                 disabled={!isOwner} />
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
                      {p} {isActive && <Badge tone="green">active</Badge>}
                    </div>
                    <div className="text-[10px] text-slate-400">{PROVIDER_DESC[p]}</div>
                  </div>
                  <button className="btn-ghost px-2.5 py-1 text-[11px]"
                          disabled={!isOwner || isActive}
                          onClick={() => switchProvider(p)}>
                    Switch
                  </button>
                </div>
              );
            })}
          </div>
          {!isOwner && (
            <div className="mt-2 text-[10px] text-slate-400">Owner-only control (RBAC).</div>
          )}
        </Card>

        <div className="space-y-5">
          <Card>
            <h2 className="mb-3 text-sm font-bold text-slate-800 dark:text-slate-100">
              Security posture
            </h2>
            <div className="space-y-2 text-xs">
              <Row label="Environment" value={data.security.environment} />
              <Row label="External tools mode"
                   value={
                     <Badge tone={data.security.tools_mode === "read_only" ? "green" : "amber"}>
                       {data.security.tools_mode}
                     </Badge>
                   }
                   hint="read_only: sensitive tools create approvals instead of executing" />
              <Row label="Queue backend" value={data.security.queue_backend}
                   hint="inproc = built-in runner (dev); celery = production (docker)" />
              <Row label="A2A hop limit" value={data.security.max_a2a_hops}
                   hint="anti-loop hard stop between agents" />
              <Row label="Task retry limit" value={data.security.max_task_retries} />
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 text-sm font-bold text-slate-800 dark:text-slate-100">
              Company policies (memory)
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
            </div>
            <p className="mt-2 text-[10px] text-slate-400">
              Policies are editable by the owner only — via Settings API / AI conversations.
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
