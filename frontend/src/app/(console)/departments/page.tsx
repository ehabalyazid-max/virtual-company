"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Badge, Card, PageHeader, Spinner, STATUS_TONE } from "@/components/ui";

type Dept = {
  id: number; code: string; name: string; floor: number;
  description: string; employee_count: number;
  employees: Array<{ id: number; code: string; name: string; title: string; status: string }>;
};

const FLOOR_NAMES = ["Ground Floor", "Floor 1", "Floor 2"];

export default function DepartmentsPage() {
  const [depts, setDepts] = useState<Dept[] | null>(null);
  useEffect(() => {
    api.get<Dept[]>("/api/departments").then(setDepts).catch(() => setDepts([]));
  }, []);
  if (!depts) return <Spinner />;

  return (
    <div>
      <PageHeader
        title="Departments"
        subtitle="9 departments across 3 floors — mirrors the 3D building"
      />
      {[0, 1, 2].map((floor) => (
        <div key={floor} className="mb-6">
          <div className="mb-2.5 flex items-center gap-3">
            <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">
              🏢 {FLOOR_NAMES[floor]}
            </h2>
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {depts.filter((d) => d.floor === floor).map((d) => (
              <Card key={d.id} className="flex flex-col">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-brand-500">
                      {d.code}
                    </div>
                    <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                      {d.name}
                    </div>
                  </div>
                  <Badge tone="indigo">{d.employee_count} staff</Badge>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {d.description}
                </p>
                <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                  {d.employees.map((e) => (
                    <div key={e.id} className="flex items-center justify-between text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-700 dark:text-slate-200">
                          {e.name}
                        </div>
                        <div className="truncate text-[10px] text-slate-400">{e.title}</div>
                      </div>
                      <Badge tone={STATUS_TONE[e.status] ?? "slate"}>
                        {e.status.replace("_", " ")}
                      </Badge>
                    </div>
                  ))}
                  {d.employees.length === 0 && (
                    <div className="text-[11px] text-slate-400">No employees assigned.</div>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
