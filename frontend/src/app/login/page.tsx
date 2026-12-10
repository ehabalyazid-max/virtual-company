"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useAuth } from "@/stores/auth";

type TokenResp = {
  access_token: string;
  role: string;
  display_name: string;
  employee_id: number | null;
};

export default function LoginPage() {
  const router = useRouter();
  const setSession = useAuth((s) => s.setSession);
  const [identifier, setIdentifier] = useState("ehabmgalyazid");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const t = await api.post<TokenResp>("/api/auth/login", {
        email: identifier,
        password,
      });
      setSession(t.access_token);
      router.replace("/overview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل تسجيل الدخول");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-brand-100 p-4 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      <div className="card w-full max-w-md overflow-hidden p-0">
        <div className="border-b border-slate-200 bg-gradient-to-r from-brand-700 to-brand-500 px-6 py-5 text-white dark:border-slate-800">
          <div className="text-lg font-black tracking-tight">VIRTUAL COMPANY</div>
          <div className="text-xs text-brand-100">
            محاكاة الشركة الذكية · لوحة تحكم المالك
          </div>
        </div>
        <form onSubmit={submit} className="space-y-4 p-6">
          {error && (
            <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-400">
              {error}
            </div>
          )}
          <div>
            <label className="label">اسم المستخدم</label>
            <input
              className="input"
              dir="ltr"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              autoComplete="username"
              placeholder="ehabmgalyazid"
            />
          </div>
          <div>
            <label className="label">كلمة المرور</label>
            <input
              className="input"
              type="password"
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? "جارٍ الدخول…" : "تسجيل الدخول"}
          </button>
          <div className="rounded-lg bg-slate-50 p-3 text-center text-[11px] text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
            الدخول باسم المستخدم <b dir="ltr">ehabmgalyazid</b> — لا توجد بيانات تجريبية.
          </div>
        </form>
      </div>
    </div>
  );
}
