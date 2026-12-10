"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/stores/auth";

export default function Home() {
  const router = useRouter();
  const token = useAuth((s) => s.token);
  useEffect(() => {
    router.replace(token ? "/overview" : "/login");
  }, [token, router]);
  return (
    <div className="flex h-screen items-center justify-center text-slate-400">
      جارٍ التحميل…
    </div>
  );
}
