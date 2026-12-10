"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/stores/auth";
import { useTheme } from "@/stores/theme";
import { api } from "@/lib/api";

const NAV = [
  { section: "القيادة", items: [
    { href: "/overview", label: "نظرة عامة", icon: "◈" },
    { href: "/world", label: "المبنى ثلاثي الأبعاد", icon: "🏢" },
    { href: "/conversations", label: "محادثات الذكاء الاصطناعي", icon: "💬" },
  ]},
  { section: "المؤسسة", items: [
    { href: "/departments", label: "الأقسام", icon: "🗂" },
    { href: "/employees", label: "الموظفون", icon: "👥" },
    { href: "/projects", label: "المشاريع", icon: "🎯" },
    { href: "/tasks", label: "المهام", icon: "✓" },
    { href: "/meetings", label: "الاجتماعات", icon: "📅" },
  ]},
  { section: "الحوكمة", items: [
    { href: "/reports", label: "التقارير", icon: "📊" },
    { href: "/approvals", label: "الموافقات", icon: "⚖" },
    { href: "/settings", label: "الإعدادات", icon: "⚙" },
    { href: "/audit-logs", label: "سجل التدقيق", icon: "🔒" },
  ]},
];

const ROLE_AR: Record<string, string> = {
  owner: "المالك",
  manager: "مدير",
  employee: "موظف",
};

export default function ConsoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { token, profile, setProfile, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const [pending, setPending] = useState<number | null>(null);
  const [mobileNav, setMobileNav] = useState(false);

  useEffect(() => {
    if (!token) {
      router.replace("/login");
      return;
    }
    api
      .get<NonNullable<typeof profile>>("/api/auth/me")
      .then(setProfile)
      .catch(() => {});
    api
      .get<{ approvals_pending: number }>("/api/overview")
      .then((o) => setPending(o.approvals_pending))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (!token) return null;

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Sidebar (RTL → right side) */}
      <aside
        className={`${mobileNav ? "flex" : "hidden"} fixed inset-y-0 right-0 z-40 w-60 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex lg:static`}
      >
        <div className="border-b border-slate-200 px-4 py-4 dark:border-slate-800">
          <Link href="/overview" className="block">
            <div className="text-sm font-black tracking-tight text-slate-900 dark:text-white">
              VIRTUAL COMPANY
            </div>
            <div className="text-[10px] tracking-widest text-brand-500">
              محاكاة الشركات بالذكاء الاصطناعي
            </div>
          </Link>
        </div>
        <nav className="flex-1 overflow-y-auto px-2.5 py-3">
          {NAV.map((g) => (
            <div key={g.section} className="mb-4">
              <div className="px-2 pb-1 text-[10px] font-bold tracking-wider text-slate-400">
                {g.section}
              </div>
              {g.items.map((it) => {
                const active = pathname === it.href;
                return (
                  <Link
                    key={it.href}
                    href={it.href}
                    onClick={() => setMobileNav(false)}
                    className={`mb-0.5 flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium transition ${
                      active
                        ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                        : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span className="w-4 text-center text-sm">{it.icon}</span>
                    <span className="truncate">{it.label}</span>
                    {it.href === "/approvals" && pending != null && pending > 0 && (
                      <span className="ms-auto rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {pending}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-3 text-[11px] dark:border-slate-800">
          <div className="truncate font-semibold text-slate-700 dark:text-slate-200">
            {profile?.display_name || "…"}
          </div>
          <div className="text-slate-400">{ROLE_AR[profile?.role ?? ""] ?? profile?.role}</div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900">
          <button
            className="btn-ghost px-2 py-1 lg:hidden"
            onClick={() => setMobileNav((v) => !v)}
            aria-label="فتح القائمة"
          >
            ☰
          </button>
          <div className="text-xs text-slate-400">
            {new Date().toLocaleDateString("ar-SA", {
              weekday: "long", year: "numeric", month: "long", day: "numeric",
            })}
          </div>
          <div className="ms-auto flex items-center gap-2">
            <button className="btn-ghost px-2.5 py-1.5" onClick={toggle}
                    title="تبديل المظهر">
              {theme === "dark" ? "☀️" : "🌙"}
            </button>
            <Link href="/world" className="btn-primary px-3 py-1.5 text-xs">
              🏢 دخول المبنى
            </Link>
            <button
              className="btn-ghost px-3 py-1.5 text-xs"
              onClick={() => {
                logout();
                router.replace("/login");
              }}
            >
              تسجيل الخروج
            </button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
      </div>

      {mobileNav && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMobileNav(false)}
        />
      )}
    </div>
  );
}
