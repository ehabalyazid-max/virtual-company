"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { Badge, Card, PageHeader, Spinner, StatCard, STATUS_TONE } from "@/components/ui";

type Overview = {
  employees: Record<string, number>;
  tasks: Record<string, number> & { by_status?: Record<string, number> };
  projects: { total: number; active: number };
  approvals_pending: number;
  reports_total: number;
  activity: Array<{
    id: number; action: string; actor: string; actor_type: string;
    entity_type: string; created_at: string; is_seed: boolean;
  }>;
};

const STATUS_AR: Record<string, string> = {
  Pending: "معلقة", Assigned: "مُسندة", "In Progress": "قيد التنفيذ",
  "Waiting for Approval": "بانتظار الموافقة", "Under Review": "قيد المراجعة",
  Completed: "مكتملة", Failed: "فاشلة", Cancelled: "ملغاة",
};

export default function OverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get<Overview>("/api/overview").then(setData).catch((e) => setErr(String(e.message)));
    const t = setInterval(() => {
      api.get<Overview>("/api/overview").then(setData).catch(() => {});
    }, 15000);
    return () => clearInterval(t);
  }, []);

  if (err) return <div className="text-sm text-rose-500">{err}</div>;
  if (!data) return <Spinner />;

  const t = data.tasks;
  const byStatus = t.by_status ?? {};
  const maxCount = Math.max(1, ...Object.values(byStatus));
  const totalTasks = Math.max(1, t.total);

  return (
    <div>
      <PageHeader
        title="نظرة عامة على الشركة"
        subtitle="الصورة التشغيلية الحية لشركة VIRTUAL COMPANY"
        actions={
          <Link href="/conversations" className="btn-primary">
            💬 إعطاء تعليمات للرئيس
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="الموظفون" value={data.employees.total}
                  hint={`${data.employees.available} متاح · ${data.employees.busy} مشغول`}
                  tone="indigo" />
        <StatCard label="يحتاج تدخلًا" value={data.employees.needs_intervention ?? 0}
                  tone="red" hint="وكلاء بحاجة لمساعدة بشرية" />
        <StatCard label="جديدة / مُسندة" value={(t.by_status?.Pending ?? 0) + (t.by_status?.Assigned ?? 0)}
                  tone="blue" hint="بانتظار البدء" />
        <StatCard label="قيد التنفيذ" value={t.in_progress} tone="purple" hint="وكلاء يعملون الآن" />
        <StatCard label="مكتملة" value={t.completed} tone="green"
                  hint={`${t.overdue} متأخرة · ${t.failed} فاشلة`} />
        <StatCard label="الموافقات" value={data.approvals_pending} tone="amber"
                  hint="بانتظار قرارك" onClick={() => (window.location.href = "/approvals")} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              مسار المهام
            </h2>
            <Link href="/tasks" className="text-xs font-medium text-brand-500 hover:underline">
              عرض الكل ←
            </Link>
          </div>
          <div className="space-y-2.5">
            {Object.entries(byStatus).map(([status, count]) => (
              <div key={status} className="flex items-center gap-3">
                <div className="w-40 shrink-0 text-xs">
                  <Badge tone={STATUS_TONE[status] ?? "slate"}>{(STATUS_AR as Record<string,string>)[status] ?? status}</Badge>
                </div>
                <div className="h-4 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded bg-brand-500/80 transition-all"
                    style={{ width: `${(count / maxCount) * 100}%` }}
                  />
                </div>
                <div className="w-8 text-right text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                  {count}
                </div>
              </div>
            ))}
            {Object.keys(byStatus).length === 0 && (
              <div className="text-sm text-slate-400">لا مهام بعد.</div>
            )}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-3 text-center dark:border-slate-800">
            <div>
              <div className="text-lg font-bold text-slate-800 dark:text-white">
                {data.projects.active}/{data.projects.total}
              </div>
              <div className="text-[10px] uppercase tracking-wide text-slate-400">
                مشاريع نشطة
              </div>
            </div>
            <div>
              <div className="text-lg font-bold text-slate-800 dark:text-white">
                {data.reports_total}
              </div>
              <div className="text-[10px] uppercase tracking-wide text-slate-400">تقارير</div>
            </div>
            <div>
              <div className="text-lg font-bold text-slate-800 dark:text-white">
                {Math.round(100 * (t.completed / totalTasks))}%
              </div>
              <div className="text-[10px] uppercase tracking-wide text-slate-400">
                نسبة الإنجاز
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              سجل النشاط
            </h2>
            <Link href="/audit-logs" className="text-xs font-medium text-brand-500 hover:underline">
              التدقيق ←
            </Link>
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {data.activity.map((a) => (
              <div key={a.id} className="flex items-start gap-2 text-xs">
                <span
                  className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                    a.actor_type === "agent" ? "bg-purple-400"
                      : a.actor_type === "user" ? "bg-brand-400" : "bg-slate-300"
                  }`}
                />
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-700 dark:text-slate-200">
                    {a.action}
                    {a.is_seed && (
                      <span className="ml-1 rounded bg-slate-200 px-1 text-[9px] text-slate-500 dark:bg-slate-700 dark:text-slate-400">
                        مُهيأ
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {a.actor} · {new Date(a.created_at + "Z").toLocaleTimeString()}
                  </div>
                </div>
              </div>
            ))}
            {data.activity.length === 0 && <div className="text-xs text-slate-400">لا نشاط.</div>}
          </div>
        </Card>
      </div>
    </div>
  );
}
